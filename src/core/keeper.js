// Keeps your place in captions that never stop.
// Each line knows how long it needs to be read. Reading time is only spent
// while you are looking, and it is spent on the oldest missed line first.

import { wordCount as words } from './captions.js';

const ENDS = /[.!?。！？]["')»]?\s*$/, ENDS_ASKING = /[?？]["')»]?\s*$/;

export const REASONS = {
  notes: 'while you looked down',
  side: 'while you looked to the side',
  closed: 'while your eyes were closed',
  away: 'while you looked away',
  left: 'while you were away from the screen',
  manual: 'since you pressed Space',
};

export class PlaceKeeper {
  constructor({ wpm = 220 } = {}) {
    this.wpm = wpm;
    this.clear();
  }

  clear() {
    this.lines = []; this.byId = new Map(); this.episodes = [];
    this.elsewhere = false; // following the talk another way, for example an interpreter
    this.away = null; this.lastTick = null; this.talks = []; this.nextEpisode = 1;
  }

  needFor(text) { return Math.max(500, (words(text) / this.wpm) * 60000); }

  addLine({ id, text, start, end = null, canBeOwn = false, own = false }) {
    const line = {
      id, text, start, end, need: this.needFor(text), seen: 0,
      state: 'new', episode: null, own: false, ownLocked: false, grew: null, canBeOwn, bookmarked: false,
    };
    this.lines.push(line); this.byId.set(id, line);
    if (own) { line.own = true; line.state = 'read'; return line; }
    if (this.away) this.#miss(line);
    this.#judgeOwn(line);
    return line;
  }

  /** `at` is when the update arrived. Live lines stay open through a silence, so we note when words last came. */
  updateLine(id, { text, end, at = null }) {
    const line = this.byId.get(id);
    if (!line) return null;
    if (text !== undefined && text !== line.text) {
      const more = words(text) > words(line.text);
      if (more && at !== null) line.grew = at;
      line.text = text; line.need = this.needFor(text);
      // More words arrived in a line you had already caught up with.
      if (line.state === 'read' && line.seen < line.need && !line.own) line.state = line.episode ? 'missed' : 'new';
      if (more && this.away && at !== null && !line.own && line.state !== 'missed') this.#miss(line);
    }
    if (end !== undefined) line.end = end;
    this.#judgeOwn(line);
    return line;
  }

  #miss(line) {
    line.state = 'missed'; line.episode = this.away.id; line.seen = 0;
  }

  /** `at` is when you really looked away, which is a little before `now`. */
  goAway(at, reason = 'away', now = at) {
    if (this.away) return this.away;
    this.away = { id: this.nextEpisode++, from: at, to: null, reason };
    this.episodes.push(this.away);
    let credit = now - at; // reading time wrongly given before we were certain
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i];
      if (l.start < at - 15000) break;
      if (l.state === 'missed' || l.own) continue;
      if (l.start >= at) { this.#miss(l); continue; }
      if (l.followed && l.end !== null && l.end <= at) continue;
      const stillGoing = l.end !== null ? l.end > at : l.grew === null || l.grew > at - 1000;
      if (!stillGoing && l.state === 'read' && l.readAt <= at) continue; // finished before you looked up
      const back = Math.min(credit, l.seen);
      credit -= back;
      l.followed = false;
      if (stillGoing || l.seen - back < 0.6 * l.need) this.#miss(l);
    }
    return this.away;
  }

  setReason(reason) { if (this.away) this.away.reason = reason; }

  comeBack(at) {
    if (!this.away) return null;
    const ep = this.away;
    ep.to = at; this.away = null; this.lastTick = at;
    if (!this.linesOf(ep.id).length) {
      this.episodes = this.episodes.filter((e) => e !== ep);
      return null;
    }
    return ep;
  }

  linesOf(episodeId) { return this.lines.filter((l) => l.episode === episodeId && !l.own); }
  missedLeft() { return this.lines.filter((l) => l.state === 'missed'); }
  current() { return this.lines[this.lines.length - 1] || null; }

  /** A question you missed and have not read yet. Your own words after it mean you have dealt with it. */
  openQuestion() {
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i];
      if (l.own) return null;
      if (l.state !== 'missed' || !ENDS_ASKING.test(l.text)) continue;
      // A question can be spread over several caption lines, so walk back to where it starts.
      const parts = [l.text];
      for (let j = i - 1; j >= 0 && !this.lines[j].own && !ENDS.test(this.lines[j].text) && parts.length < 4; j--) parts.unshift(this.lines[j].text);
      const joined = parts.join(' '), cut = joined.slice(0, -1).search(/[.!?。！？]["')»]?\s+(?=[^.!?。！？]*$)/);
      return { id: l.id, text: cut < 0 ? joined : joined.slice(cut + 1).replace(/^["')»]?\s+/, '') };
    }
    return null;
  }

  /** The line you are most likely reading now. */
  reading() {
    if (this.away) return null;
    return this.lines.find((l) => l.state === 'missed') || this.lines.find((l) => l.state === 'new') || null;
  }

  /** Spend the time since the last tick on reading. Returns ids whose state changed. */
  tick(now) {
    const dt = this.lastTick === null ? 0 : Math.min(500, Math.max(0, now - this.lastTick));
    this.lastTick = now;
    if (this.away) return [];
    const changed = [];
    if (this.elsewhere) {
      // You are getting these words from your interpreter, so they are not missed.
      // Lines you did miss wait until you look at the captions.
      for (const l of this.lines) if (l.state === 'new') { l.seen = l.need; l.state = 'read'; l.followed = true; changed.push(l.id); }
      return changed;
    }
    let left = dt;
    for (let l = this.reading(); l && left > 0; l = this.reading()) {
      const spend = Math.min(left, l.need - l.seen);
      l.seen += spend; left -= spend;
      if (l.seen >= l.need - 1e-6) { l.state = 'read'; l.readAt = now; changed.push(l.id); } else break;
    }
    return changed;
  }

  markAllRead() {
    const ids = this.missedLeft().map((l) => l.id);
    for (const l of this.lines) if (l.state === 'missed') { l.seen = l.need; l.state = 'read'; }
    return ids;
  }

  toggleBookmark(id) {
    const l = this.byId.get(id);
    if (l) l.bookmarked = !l.bookmarked;
    return l || null;
  }

  // ---- your own words (live microphone only) ----
  talk(from, to) {
    const last = this.talks[this.talks.length - 1];
    if (last && from - last[1] < 400) last[1] = Math.max(last[1], to);
    else this.talks.push([from, to]);
    return this.lines.slice(-8).filter((l) => this.#judgeOwn(l)).map((l) => l.id);
  }

  #judgeOwn(line) {
    const until = line.grew ?? line.end; // not the silence after the words
    if (!line.canBeOwn || line.ownLocked || until === null || until <= line.start) return false;
    let overlap = 0;
    for (const [a, b] of this.talks) overlap += Math.max(0, Math.min(b, until) - Math.max(a, line.start));
    const own = overlap / (until - line.start) >= 0.6;
    if (own === line.own) return false;
    this.#setOwn(line, own);
    return true;
  }
  #setOwn(line, own) {
    line.own = own;
    if (own) line.state = 'read';
    else if (line.episode && line.seen < line.need) line.state = 'missed';
  }
  /** The camera's guess can be wrong, so you can always correct it. */
  toggleOwn(id) {
    const l = this.byId.get(id);
    if (!l) return null;
    l.ownLocked = true; this.#setOwn(l, !l.own);
    return l;
  }
}
