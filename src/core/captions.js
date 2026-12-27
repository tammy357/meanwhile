// Reading, splitting and writing caption text.
const CJK = '\u3000-\u303f\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef';
const isCjk = (s) => new RegExp(`[${CJK}]`).test(s);
const TOKEN = new RegExp(`[${CJK}]|[^\\s${CJK}]+`, 'g');
/** Words, or single characters in Chinese, which has no spaces between words. */
export const tokens = (text) => text.match(TOKEN) || [];
export const joinTokens = (list) => list.reduce((out, w, i) => out + (i && !isCjk(w) && !isCjk(list[i - 1]) ? ' ' : '') + w, '');
/** Length in words. A Chinese character counts as 0.6 of a word. */
export const wordCount = (text) => tokens(text).reduce((n, w) => n + (isCjk(w) ? (/[\u3000-\u303f\uff00-\uffef]/.test(w) ? 0 : 0.6) : 1), 0);

const stamp = (s) => {
  const p = s.trim().replace(',', '.').split(':').map(Number);
  return p.reduce((a, x) => a * 60 + x, 0) * 1000;
};

/** Parse WebVTT or SRT into [{ start, end, text }], times in ms. */
export function parseCaptions(raw) {
  const cues = [];
  for (const block of raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const rows = block.split('\n');
    const i = rows.findIndex((r) => r.includes('-->'));
    if (i < 0) continue;
    const m = rows[i].match(/((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)/);
    if (!m) continue;
    const text = rows.slice(i + 1).join(' ').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ').trim();
    if (text) cues.push({ start: stamp(m[1]), end: stamp(m[2]), text });
  }
  return cues.sort((a, b) => a.start - b.start);
}

/**
 * Break running text into caption lines, always from the left, so lines that
 * are already on screen do not change when more words arrive.
 */
export function splitLines(text, { soft = 6, hard = 10 } = {}) {
  const out = [];
  let line = [], n = 0;
  const list = tokens(text);
  for (const [i, w] of list.entries()) {
    line.push(w); n += wordCount(w);
    const pauseNext = /^[，。！？；：、]/.test(list[i + 1] || ''); // never start a line with a comma
    if (!pauseNext && (n >= hard || (n >= soft && /[.,!?;:，。！？；：]["')»]?$/.test(w)))) { out.push(joinTokens(line)); line = []; n = 0; }
  }
  if (line.length) out.push(joinTokens(line));
  return out;
}

const SMALL = new Set('a an the of to and or but in on at by for from is are was be that this than with as it its you your we'.split(' '));
/** Break finished text into even lines that end where a phrase ends. */
export function phraseLines(text, { max = 10, ideal = 8 } = {}) {
  if (isCjk(text)) return splitLines(text);
  const w = text.trim().split(/\s+/).filter(Boolean), best = [0], from = [0];
  for (let i = 1; i <= w.length; i++) {
    best[i] = Infinity;
    for (let j = Math.max(0, i - max); j < i; j++) {
      const n = i - j, last = w[i - 1];
      let cost = best[j] + (n - ideal) ** 2;
      if (n < 3 && w.length > 2) cost += 60;
      if (/[.!?]["')]?$/.test(last)) cost -= 14; else if (/[,;:]$/.test(last)) cost -= 8;
      else if (i < w.length) cost += SMALL.has(last.toLowerCase()) ? 16 : 4;
      if (cost < best[i]) { best[i] = cost; from[i] = j; }
    }
  }
  const out = [];
  for (let i = w.length; i > 0; i = from[i]) out.unshift(w.slice(from[i], i).join(' '));
  return out;
}

/** Give a written script realistic speaking times. */
export function timeScript(paragraphs, { wpm = 150, pause = 900 } = {}) {
  const lines = [];
  let t = 1200;
  for (const p of paragraphs) {
    for (const text of phraseLines(p.text)) {
      const n = text.split(' ').length, dur = (n / wpm) * 60000;
      lines.push({ start: t, end: t + dur, text, slide: p.slide, you: p.you });
      t += dur + (/[.!?]$/.test(text) ? 350 : 60);
    }
    t += p.pause ?? pause;
  }
  return lines;
}

const clock = (ms, dot = '.') => {
  const x = Math.max(0, Math.round(ms));
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(Math.floor(x / 3600000))}:${p(Math.floor(x / 60000) % 60)}:${p(Math.floor(x / 1000) % 60)}${dot}${p(x % 1000, 3)}`;
};
export function toVtt(lines, origin = 0) {
  return 'WEBVTT\n\n' + lines.map((l) =>
    `${clock(l.start - origin)} --> ${clock((l.end ?? l.start + 2000) - origin)}\n${l.text}\n`).join('\n');
}
export function toText(lines, origin = 0) {
  return lines.map((l) => `[${clock(l.start - origin).slice(0, 8)}] ${l.bookmarked ? '* ' : ''}${l.own ? 'You (probably): ' : ''}${l.text}`).join('\n') + '\n';
}
