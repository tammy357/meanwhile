// Decides one thing only: are you looking at the captions, or not?
// It never needs to know why you looked away. The reason is a label for you.
import { FEATURES } from './features.js';

// Smallest noise we believe, per feature. Stops an unusually still
// calibration from making the detector twitchy.
const FLOOR = { pitch: 0.012, yaw: 0.03, open: 0.02, gaze: 0.025 };
// Limits used in directions you did not calibrate.
// Pitch 0.17 halved wrong alerts when replaying a real 4-minute test, with no lost catches.
const LIMIT = { pitch: 0.17, yaw: 0.5 };

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0;
};
const summary = (samples) => {
  const mid = {}, noise = {};
  for (const k of FEATURES) {
    const xs = samples.map((s) => s[k]);
    mid[k] = median(xs);
    noise[k] = Math.max(FLOOR[k], 1.48 * median(xs.map((x) => Math.abs(x - mid[k]))));
  }
  return { mid, noise };
};

export const MIN_SAMPLES = 15;

/** Learn your own "looking at the captions" pose, and optionally your notes and second screen. */
export function calibrate({ watch, notes, side, watchCodes = [] }) {
  if (!watch || watch.length < MIN_SAMPLES) throw new Error('not-enough-samples');
  const { mid: center, noise } = summary(watch);
  const directions = [];
  for (const [label, samples] of [['notes', notes], ['side', side]]) {
    if (!samples || samples.length < MIN_SAMPLES) continue;
    const target = summary(samples).mid;
    const v = {};
    let len2 = 0;
    for (const k of FEATURES) { v[k] = target[k] - center[k]; len2 += (v[k] / noise[k]) ** 2; }
    directions.push({ label, v, len2, separation: Math.sqrt(len2) });
  }
  // A code that was already present while you read (for example "face too low",
  // because of how you sit) is normal for you and must not count as evidence.
  const n = watchCodes.length || 1, counts = {};
  for (const c of watchCodes) counts[c] = (counts[c] || 0) + 1;
  const normalCodes = Object.keys(counts).filter((c) => counts[c] / n > 0.2).map(Number);
  return { center, noise, directions, normalCodes };
}

/** Below this, the camera cannot reliably tell the two poses apart. */
export const MIN_SEPARATION = 5;

const REASON_FOR_CODE = { 1: 'away', 16: 'notes', 17: 'side' }; // NoFaceFound, FaceTooLow, FaceNotForward
const UNSURE_CODES = new Set([2, 5, 6, 11]); // several faces, too dark, too bright, low frame rate

export function classify(f, cal, { wasAway = false } = {}) {
  // Slightly easier to stay in the current state than to leave it.
  const edge = wasAway ? 0.42 : 0.5, slack = wasAway ? 0.85 : 1;
  const d = {};
  for (const k of FEATURES) d[k] = f[k] - cal.center[k];

  let best = null, toward = 0;
  for (const dir of cal.directions) {
    let dot = 0, poseDot = 0, poseLen = 0;
    for (const k of FEATURES) dot += (d[k] * dir.v[k]) / cal.noise[k] ** 2;
    for (const k of ['pitch', 'yaw']) {
      poseDot += (d[k] * dir.v[k]) / cal.noise[k] ** 2;
      poseLen += (dir.v[k] / cal.noise[k]) ** 2;
    }
    const share = dot / (dir.len2 || 1);
    const poseShare = poseLen ? poseDot / poseLen : 0;
    if (dir.separation >= MIN_SEPARATION && share > toward) { toward = share; best = { ...dir, poseShare }; }
  }
  const openness = cal.center.open > 0 ? f.open / cal.center.open : 1;
  const base = { toward, openness };

  if (openness < 0.4 * (wasAway ? 1.1 : 1) && Math.abs(d.pitch) < LIMIT.pitch * 0.5 && !(best && best.poseShare > edge)) {
    return { away: true, reason: 'closed', ...base };
  }
  if (best && toward > edge) return { away: true, reason: best.label, ...base };
  if (Math.abs(d.yaw) > LIMIT.yaw * slack) return { away: true, reason: 'side', ...base };
  if (d.pitch > LIMIT.pitch * slack) return { away: true, reason: 'notes', ...base };
  if (d.pitch < -LIMIT.pitch * slack) return { away: true, reason: 'away', ...base };
  if (openness < (wasAway ? 0.66 : 0.6)) return { away: true, reason: 'away', ...base };
  return { away: false, reason: null, ...base };
}

const DEFAULTS = {
  // The start of a look-away is backdated once we are sure, so a longer hold
  // only filters out glances. It does not move the marker.
  awayHold: 1200,  // ignore glances shorter than this
  backHold: 450,   // how long you must be back before we believe it
  forgive: 200,    // tolerated blips inside a look-away
  staleAfter: 700, // no new face points for this long means the face is gone
  leftAfter: 20000,
};

/**
 * Feed it one reading at a time with `frame()` and call `check()` on a timer.
 * It emits { type: 'away', at, reason }, { type: 'reason', reason },
 * { type: 'back', at }, { type: 'unsure', code } and { type: 'sure' }.
 * `at` is when the look-away really began, not when we became certain of it.
 */
export class LookAwayTracker {
  constructor(cal, options = {}) {
    this.cal = cal;
    this.o = { ...DEFAULTS, ...options };
    this.away = false;
    this.unsure = null;
    this.code = 0;
    this.lastFreshAt = null;
    this.lastKey = null;
    this.awaySince = null; this.watchSince = null; this.awayAt = null;
    this.reason = null; this.last = null; this.lastAdapt = null;
    this.withInterpreter = false; this.sideAt = -Infinity;
  }

  setCode(code) { this.code = code; }

  frame(t, features) {
    const key = features && FEATURES.map((k) => features[k].toFixed(6)).join();
    // The SDK can keep repeating the last face points after you have left.
    if (features && key !== this.lastKey) { this.lastKey = key; this.lastFreshAt = t; }
    if (this.lastFreshAt === null) this.lastFreshAt = t;
    return this.#step(t, features);
  }

  check(t) {
    return this.lastFreshAt !== null && t - this.lastFreshAt > this.o.staleAfter ? this.#step(t, null) : [];
  }

  /** You told us you are looking at the captions right now, so learn this pose. */
  recentre() {
    if (this.last) this.cal = { ...this.cal, center: { ...this.last } };
    this.away = false; this.awaySince = this.watchSince = this.awayAt = null; this.reason = null;
  }

  #step(t, features) {
    const events = [];
    if (UNSURE_CODES.has(this.code)) {
      // Never guess from a bad picture. Hold still and say so.
      if (this.unsure !== this.code) { this.unsure = this.code; events.push({ type: 'unsure', code: this.code }); }
      this.awaySince = this.away ? this.awaySince : null;
      return events;
    }
    if (this.unsure !== null) { this.unsure = null; events.push({ type: 'sure' }); }

    const gone = !features || t - this.lastFreshAt > this.o.staleAfter || this.code === 1;
    let verdict;
    if (gone) verdict = { away: true, reason: 'away', gone: true };
    else {
      this.last = features;
      verdict = classify(features, this.cal, { wasAway: this.away });
      if (!verdict.away && this.code === 17 && !this.cal.normalCodes.includes(17)) {
        verdict = { ...verdict, away: true, reason: REASON_FOR_CODE[17] };
      }
    }
    // An interpreter is somewhere to look, not a look-away. If a turned face drops
    // out for a moment, assume you are still watching them.
    const side = this.o.interpreter && this.cal.directions.find((x) => x.label === 'side');
    if (side) {
      const toward = !gone && verdict.reason === 'side' && Math.sign(features.yaw - this.cal.center.yaw) === Math.sign(side.v.yaw);
      if (toward) this.sideAt = t;
      if (toward || (gone && this.withInterpreter && t - this.sideAt < 3000)) verdict = { ...verdict, away: false, reason: null, interpreter: true };
    }
    this.verdict = verdict;

    if (verdict.away) {
      this.watchSince = null;
      if (this.awaySince === null) { this.awaySince = t; this.reason = verdict.reason; }
      // A bowed head often loses the face altogether. Keep the better reason.
      if (this.reason === 'away' && verdict.reason !== 'away') {
        this.reason = verdict.reason;
        if (this.away) events.push({ type: 'reason', reason: this.reason });
      }
      if (!this.away && t - this.awaySince >= this.o.awayHold) {
        this.away = true; this.withInterpreter = false; this.awayAt = this.awaySince;
        events.push({ type: 'away', at: this.awaySince, reason: this.reason });
      }
      if (this.away && verdict.gone && this.reason !== 'left' && t - this.lastFreshAt > this.o.leftAfter) {
        this.reason = 'left';
        events.push({ type: 'reason', reason: 'left' });
      }
    } else {
      this.withInterpreter = !!verdict.interpreter;
      if (this.watchSince === null) this.watchSince = t;
      const steady = t - this.watchSince;
      if (this.away) {
        if (steady >= this.o.backHold) {
          this.away = false;
          events.push({ type: 'back', at: this.watchSince, reason: this.reason });
          this.awaySince = null; this.awayAt = null; this.reason = null;
        }
      } else {
        if (steady >= this.o.forgive) { this.awaySince = null; this.reason = null; }
        this.#followPosture(t, features, verdict);
      }
    }
    return events;
  }

  // People slowly slump or shift over an hour. Follow that, but only while
  // clearly reading, and slowly enough that a look-away cannot be learned.
  #followPosture(t, f, verdict) {
    const dt = this.lastAdapt === null ? 0 : Math.min(200, t - this.lastAdapt);
    this.lastAdapt = t;
    if (verdict.interpreter || verdict.toward > 0.25 || verdict.openness < 0.8) return;
    const rate = 1 - Math.exp(-dt / 90000), center = { ...this.cal.center };
    for (const k of FEATURES) center[k] += (f[k] - center[k]) * rate;
    this.cal = { ...this.cal, center };
  }
}
