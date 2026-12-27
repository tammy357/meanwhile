import test from 'node:test';
import assert from 'node:assert/strict';
import { featuresFrom } from '../src/core/features.js';
import { facePoints, POSES } from '../src/core/simface.js';
import { calibrate, classify, LookAwayTracker, MIN_SEPARATION } from '../src/core/detector.js';

const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const FPS = 20;
function setup({ noise = 1.2, seed = 7 } = {}) {
  const rand = rng(seed);
  const read = (pose) => featuresFrom(facePoints(pose, { noise, rand }));
  const many = (pose, n = 60) => Array.from({ length: n }, () => read(pose));
  const cal = calibrate({ watch: many(POSES.captions), notes: many(POSES.notes), side: many(POSES.side) });
  return { read, many, cal, rand };
}
/** Play [pose, ms] steps through a tracker and collect timed events. */
function play(tracker, read, steps, start = 0) {
  const out = []; let t = start;
  for (const [pose, ms] of steps) for (let i = 0; i < (ms / 1000) * FPS; i++) {
    t += 1000 / FPS;
    out.push(...(pose ? tracker.frame(t, read(pose)) : tracker.check(t)).map((e) => ({ ...e, t })));
  }
  return out;
}
const kinds = (ev) => ev.filter((e) => e.type === 'away' || e.type === 'back').map((e) => e.type);

test('tilting the head sideways is not looking away', () => {
  const { cal } = setup();
  const tilt = (12 * Math.PI) / 180;
  const pts = facePoints(POSES.captions).map((p) => ({ x: p.x * Math.cos(tilt) - p.y * Math.sin(tilt), y: p.x * Math.sin(tilt) + p.y * Math.cos(tilt) }));
  assert.equal(classify(featuresFrom(pts), cal).away, false);
});

test('notices notes, side and closed eyes, with the right label', () => {
  for (const [name, reason] of [['notes', 'notes'], ['side', 'side'], ['closed', 'closed']]) {
    const { cal, read } = setup();
    const ev = play(new LookAwayTracker(cal), read, [[POSES.captions, 2000], [POSES[name], 4000], [POSES.captions, 2000]]);
    assert.deepEqual(kinds(ev), ['away', 'back'], name);
    assert.equal(ev[0].reason, reason);
    assert.ok(Math.abs(ev[0].at - 2050) <= 100, 'the start is backdated to the real look-away');
  }
});

test('ignores blinks and quick glances', () => {
  const { cal, read } = setup();
  const steps = [];
  for (let i = 0; i < 20; i++) steps.push([POSES.captions, 1500], [POSES.closed, 150], [POSES.captions, 1500], [POSES.notes, 500]);
  assert.deepEqual(kinds(play(new LookAwayTracker(cal), read, steps)), []);
});

test('a blink-length look up does not count as coming back', () => {
  const { cal, read } = setup();
  const ev = play(new LookAwayTracker(cal), read, [[POSES.captions, 1000], [POSES.notes, 2000], [POSES.captions, 150], [POSES.notes, 2000], [POSES.captions, 1000]]);
  assert.deepEqual(kinds(ev), ['away', 'back']);
});

test('losing the face counts as away, and becomes "left" after 20 s', () => {
  const { cal, read } = setup();
  const ev = play(new LookAwayTracker(cal), read, [[POSES.captions, 1000], [null, 25000], [POSES.captions, 1000]]);
  assert.deepEqual(kinds(ev), ['away', 'back']);
  assert.ok(ev.some((e) => e.type === 'reason' && e.reason === 'left'));
});

test('frozen face points are treated as a missing face', () => {
  const { cal, read } = setup();
  const tr = new LookAwayTracker(cal), same = read(POSES.captions);
  let away = false;
  for (let t = 0; t < 4000; t += 50) away ||= tr.frame(t, same).some((e) => e.type === 'away');
  assert.ok(away);
});

test('a bowed head that loses the face keeps the "notes" label', () => {
  const { cal, read } = setup();
  const ev = play(new LookAwayTracker(cal), read, [[POSES.captions, 1000], [POSES.notes, 300], [null, 4000], [POSES.captions, 1000]]);
  assert.equal(ev.find((e) => e.type === 'away').reason, 'notes');
});

test('a bad picture pauses detection instead of guessing', () => {
  const { cal, read } = setup();
  const tr = new LookAwayTracker(cal);
  play(tr, read, [[POSES.captions, 1000]]);
  tr.setCode(5);
  const ev = play(tr, read, [[POSES.notes, 3000]], 1000);
  assert.deepEqual(ev.map((e) => e.type), ['unsure']);
});

test('a slow slump over ten minutes is not a look-away, a real one still is', () => {
  const { cal, read } = setup();
  const tr = new LookAwayTracker(cal), steps = [];
  for (let i = 0; i <= 60; i++) steps.push([{ pitch: i / 6, yaw: 0, open: 1 }, 10000]);
  assert.deepEqual(kinds(play(tr, read, steps)), []);
  const ev = play(tr, read, [[{ pitch: 36, yaw: 6, open: 0.5 }, 3000]], 610000);
  assert.deepEqual(kinds(ev), ['away']);
});

test('calibration admits when two poses look the same', () => {
  const { many } = setup();
  const cal = calibrate({ watch: many(POSES.captions), notes: many({ pitch: 1, yaw: 0, open: 1 }) });
  assert.ok(cal.directions[0].separation < MIN_SEPARATION);
});

test('pressing Space teaches the current pose', () => {
  const { cal, read } = setup();
  const tr = new LookAwayTracker(cal), odd = { pitch: 17, yaw: 0, open: 0.9 };
  assert.deepEqual(kinds(play(tr, read, [[odd, 2000]])), ['away']);
  tr.recentre();
  assert.deepEqual(kinds(play(tr, read, [[odd, 3000]], 2000)), []);
});

// What went wrong on a real face: reading down a long page lowers the eyes,
// which looked like glancing at notes after a short, still calibration.
// Eyelids dropping to 45% on the bottom lines reproduced about 7 false alarms a minute.
const readingPage = (t) => { const p = (t % 8000) / 8000; return { pitch: 0, yaw: 0, open: 1 - 0.55 * p }; };
function playFn(tracker, read, poseAt, ms, start = 0) {
  const out = [];
  for (let t = start; t < start + ms; t += 1000 / FPS) out.push(...tracker.frame(t, read(poseAt(t))).filter((e) => e.type === 'away'));
  return out.length;
}

test('reading down a whole page is not a look-away once calibration includes it', () => {
  const { read, many } = setup();
  const watch = Array.from({ length: 240 }, (_, i) => read(readingPage(i * 50)));
  const cal = calibrate({ watch, notes: many(POSES.notes) });
  assert.equal(playFn(new LookAwayTracker(cal), read, readingPage, 60000), 0);
  const ev = play(new LookAwayTracker(cal), read, [[readingPage(0), 1000], [POSES.notes, 4000], [readingPage(0), 2000]]);
  assert.deepEqual(kinds(ev), ['away', 'back']);
});

test('a one-second glance is ignored', () => {
  const { cal, read } = setup();
  assert.deepEqual(kinds(play(new LookAwayTracker(cal), read, [[POSES.captions, 2000], [POSES.notes, 1000], [POSES.captions, 2000]])), []);
});

test('watching an interpreter is not looking away, but notes and the other side are', () => {
  const { cal, read } = setup();
  const tr = new LookAwayTracker(cal, { interpreter: true });
  assert.deepEqual(kinds(play(tr, read, [[POSES.captions, 1000], [POSES.side, 20000]])), []);
  assert.ok(tr.withInterpreter);
  assert.deepEqual(kinds(play(tr, read, [[null, 1500], [POSES.side, 3000]], 21000)), [], 'a short loss of the face is forgiven');
  assert.deepEqual(kinds(play(tr, read, [[POSES.notes, 4000], [POSES.side, 2000]], 26000)), ['away', 'back']);
  assert.deepEqual(kinds(play(tr, read, [[{ pitch: 0, yaw: -32, open: 1 }, 3000]], 33000)), ['away']);
});
