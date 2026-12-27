// Where captions come from. Every source calls the same three functions:
// add(id, text, start, you), change(id, text, end) and finish().
import { joinTokens, parseCaptions, phraseLines, splitLines, timeScript, tokens, wordCount } from '../core/captions.js';

/** Plays timed lines word by word, like live captions. It cannot be paused. */
class Timed {
  constructor(lines, { clock, add, change, slide, finish }) { Object.assign(this, { lines, clock, add, change, slide, finish }); this.i = 0; this.open = null; }
  tick() {
    const t = this.clock();
    if (t === null) return;
    for (;;) {
      if (this.open) {
        const { line, id, words } = this.open;
        const share = (t - line.start) / Math.max(1, line.end - line.start);
        const n = Math.min(words.length, Math.max(1, Math.ceil(share * words.length)));
        const done = t >= line.end;
        if (n !== this.open.shown || done) { this.open.shown = n; this.change(id, joinTokens(words.slice(0, done ? words.length : n)), done ? line.end : null); }
        if (!done) return;
        this.open = null;
      }
      const line = this.lines[this.i];
      if (!line) { if (!this.over) { this.over = true; this.finish(); } return; }
      if (t < line.start) return;
      const words = tokens(line.text), id = `t${this.i++}`;
      if (line.slide !== undefined) this.slide?.(line.slide);
      this.add(id, words[0], line.start, !!line.you);
      this.open = { line, id, words, shown: 1 };
    }
  }
}

export class PracticeTalk {
  constructor(hooks, script) {
    this.title = script.title; this.t0 = null; this.look = 'screen'; this.youTalking = false;
    this.plan = script.plan || null;
    this.lines = this.plan ? this.plan.lines : timeScript(script.paragraphs);
    this.cues = this.plan ? this.plan.cues.map((c) => ({ ...c, played: false })) : [];
    this.clips = new Map();
    this.length = this.plan ? this.plan.length : this.lines.at(-1).end;
    this.timed = new Timed(this.lines, { ...hooks, add: (i, x, s, you) => hooks.add(i, x, this.t0 + s, you), change: (i, x, e) => hooks.change(i, x, e === null ? null : this.t0 + e), clock: () => (this.t0 === null ? null : performance.now() - this.t0) });
  }
  async start() {
    this.t0 = performance.now();
    for (const c of this.cues) if (c.file && !this.clips.has(c.file)) this.clips.set(c.file, new Audio(`audio/${c.file}`));
  }
  tick() {
    this.timed.tick();
    if (this.t0 === null) return;
    const t = performance.now() - this.t0;
    for (const c of this.cues) {
      if (!c.played && t >= c.at) {
        c.played = true; this.look = c.look; this.youTalking = !!c.you;
        if (c.file) this.clips.get(c.file)?.play().catch(() => {});
      }
      if (c.played && c.you && t >= c.at + c.duration) this.youTalking = false;
    }
  }
  stop() { for (const a of this.clips.values()) { a.pause(); a.src = ''; } this.clips.clear(); }
}

export class CaptionedVideo {
  constructor(hooks, { video, captionText, title }) {
    this.title = title; this.video = video;
    this.lines = parseCaptions(captionText).flatMap((cue) => {
      const parts = phraseLines(cue.text), total = wordCount(cue.text) || 1;
      let t = cue.start;
      return parts.map((text) => { const d = ((cue.end - cue.start) * wordCount(text)) / total; const l = { start: t, end: t + d, text }; t += d; return l; });
    });
    if (!this.lines.length) throw new Error('no-captions');
    const base = () => performance.now() - video.currentTime * 1000;
    this.timed = new Timed(this.lines, { ...hooks, add: (i, x, s) => hooks.add(i, x, base() + s), change: (i, x, e) => hooks.change(i, x, e === null ? null : base() + e), clock: () => (this.on ? video.currentTime * 1000 : null) });
  }
  async start() { this.video.currentTime = 0; await this.video.play(); this.on = true; }
  tick() { this.timed.tick(); }
  stop() { this.video.pause(); }
}

/** Microphone to text, on this computer only. */
export class LiveMicrophone {
  constructor({ add, change, onDelay, onError }, lang = 'en') { Object.assign(this, { add, change, onDelay, onError, lang }); this.title = 'Live microphone'; this.count = 0; this.known = new Map(); }
  async start() {
    const ready = await window.desktop.startSpeech(this.lang);
    if (!ready.ok) throw Object.assign(new Error(ready.code), { code: ready.code });
    window.desktop.onSpeech((m) => this.#heard(m));
    if (!(await window.desktop.askMedia('microphone'))) throw Object.assign(new Error('mic-blocked'), { code: 'mic-blocked' });
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true }, video: false });
    } catch { throw Object.assign(new Error('mic-blocked'), { code: 'mic-blocked' }); }
    this.ctx = new AudioContext({ sampleRate: 16000 });
    await this.ctx.audioWorklet.addModule('mic-worklet.js');
    this.node = new AudioWorkletNode(this.ctx, 'mic', { numberOfInputs: 1, numberOfOutputs: 0 });
    this.node.port.onmessage = ({ data }) => window.desktop.sendAudio(++this.count, data);
    this.ctx.createMediaStreamSource(this.stream).connect(this.node);
  }
  #heard(m) {
    if (m.kind === 'heard') { this.onDelay((this.count - m.id) * 100); return; }
    if (m.kind === 'error') { this.onError(m.code); return; }
    if (m.kind !== 'text') return;
    const now = performance.now(), parts = splitLines(m.text);
    parts.forEach((text, i) => {
      const id = `s${m.segment}-${i}`, closed = i < parts.length - 1 || m.final, old = this.known.get(id);
      if (!old) this.add(id, text, now);
      if (!old || old.text !== text || (closed && !old.closed)) this.change(id, text, closed ? now : null);
      this.known.set(id, { text, closed });
    });
    if (m.final) this.known.clear();
  }
  tick() {}
  stop() {
    window.desktop.onSpeech(() => {}); window.desktop.stopSpeech();
    this.node?.disconnect(); this.ctx?.close(); this.stream?.getTracks().forEach((t) => t.stop());
  }
}
