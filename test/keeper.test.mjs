import test from 'node:test';
import assert from 'node:assert/strict';
import { PlaceKeeper } from '../src/core/keeper.js';
import { parseCaptions, phraseLines, splitLines, timeScript, toVtt } from '../src/core/captions.js';
import { TALK } from '../src/core/talk.js';
import { scoreTrials } from '../src/core/trials.js';

const T = 'one two three four five six seven eight';
/** Play lines through a keeper with look-aways [[from, to]], noticed `late` ms after they start. */
function run(lines, aways, { until, late = 800 } = {}) {
  const k = new PlaceKeeper(), q = [...lines]; let away = null;
  for (let t = 0; t <= until; t += 50) {
    while (q.length && q[0].start <= t) { const l = q.shift(); k.addLine({ id: l.id, text: l.text, start: l.start, end: l.end }); }
    const a = aways.find(([f, b]) => t >= f + late && t < b);
    if (a && !away) { away = a; k.goAway(a[0], 'notes', t); }
    if (!a && away) { k.comeBack(t); away = null; }
    k.tick(t);
  }
  return k;
}
const lines = Array.from({ length: 12 }, (_, i) => ({ id: `l${i}`, text: T, start: i * 3000, end: i * 3000 + 2900 }));

test('marks exactly the lines that were spoken while away', () => {
  const k = run(lines, [[9000, 17900]], { until: 17900 });
  assert.deepEqual(k.missedLeft().map((l) => l.id), ['l3', 'l4', 'l5']);
});

test('a line you were halfway through when you looked down counts as missed', () => {
  const k = run(lines, [[9700, 14000]], { until: 14000 });
  assert.ok(k.byId.get('l3').episode);
  assert.equal(k.byId.get('l2').episode, null);
});

test('missed lines clear one at a time, oldest first, at reading speed', () => {
  const k = run(lines.slice(0, 6), [[9000, 18000]], { until: 18000 });
  const before = k.missedLeft().map((l) => l.id);
  for (let t = 18050; t < 18000 + 2300; t += 50) k.tick(t);
  assert.deepEqual(k.missedLeft().map((l) => l.id), before.slice(1));
  for (let t = 20300; t < 40000; t += 50) k.tick(t);
  assert.equal(k.missedLeft().length, 0);
});

test('nothing clears while you are away', () => {
  const k = run(lines, [[9000, 60000]], { until: 50000 });
  assert.equal(k.missedLeft().length, 9);
});

test('looking away again keeps the older missed lines', () => {
  const k = run(lines, [[6000, 15000], [16000, 27000]], { until: 27000 });
  assert.equal(new Set(k.missedLeft().map((l) => l.episode)).size, 2);
});

test('looking away in silence leaves no empty box', () => {
  const k = run(lines.slice(0, 2), [[12000, 15000]], { until: 16000 });
  assert.equal(k.episodes.length, 0);
});

test('your own words are not counted as missed, and you can correct the guess', () => {
  const k = new PlaceKeeper();
  k.goAway(0, 'notes');
  k.addLine({ id: 'a', text: T, start: 100, end: 3000, canBeOwn: true });
  k.addLine({ id: 'b', text: T, start: 3100, end: 6000, canBeOwn: true });
  k.talk(3000, 6200);
  assert.deepEqual(k.missedLeft().map((l) => l.id), ['a']);
  k.toggleOwn('b');
  assert.deepEqual(k.missedLeft().map((l) => l.id), ['a', 'b']);
  k.talk(6200, 6400);
  assert.equal(k.byId.get('b').own, false, 'your correction wins');
});

test('mark all as read empties the list', () => {
  const k = run(lines, [[9000, 18000]], { until: 18000 });
  k.markAllRead();
  assert.equal(k.missedLeft().length, 0);
});

test('reads VTT and SRT, and writes VTT that reads back the same', () => {
  const vtt = 'WEBVTT\n\n1\n00:01.000 --> 00:02.500 align:start\n<v Ann>Hello &amp; welcome\nback\n\nNOTE x\n\n01:00:00.000 --> 01:00:01.000\nBye\n';
  const cues = parseCaptions(vtt);
  assert.deepEqual(cues, [{ start: 1000, end: 2500, text: 'Hello & welcome back' }, { start: 3600000, end: 3601000, text: 'Bye' }]);
  assert.equal(parseCaptions('1\r\n00:00:01,000 --> 00:00:02,000\r\nHi\r\n')[0].text, 'Hi');
  assert.deepEqual(parseCaptions(toVtt(cues)), cues);
});

test('lines on screen never change when more words arrive', () => {
  const w = TALK.paragraphs.map((p) => p.text).join(' ').split(' ');
  for (let i = 1; i < 120; i++) {
    const a = splitLines(w.slice(0, i).join(' ')), b = splitLines(w.slice(0, i + 1).join(' '));
    assert.deepEqual(b.slice(0, a.length - 1), a.slice(0, -1));
  }
});

test('finished text is split into even lines, with no stray words left over', () => {
  for (const p of TALK.paragraphs) {
    const l = phraseLines(p.text);
    assert.equal(l.join(' '), p.text);
    assert.ok(l.every((x) => x.split(' ').length >= 3 && x.split(' ').length <= 10), l.join(' | '));
  }
  assert.deepEqual(phraseLines('Yes.'), ['Yes.']);
});

test('the practice talk is between two and five minutes and in order', () => {
  const l = timeScript(TALK.paragraphs), end = l.at(-1).end;
  assert.ok(end > 120000 && end < 300000, String(end));
  assert.ok(l.every((x, i) => !i || x.start >= l[i - 1].end));
});

test('trial scoring', () => {
  const r = scoreTrials([
    { kind: 'notes', should: true, ms: 4000, triggers: 1, noticedMs: 1000, returnedMs: 500 },
    { kind: 'notes', should: true, ms: 4000, triggers: 0 },
    { kind: 'glance', should: false, ms: 3000, triggers: 1 },
    { kind: 'read', should: false, ms: 60000, triggers: 2 },
  ]);
  assert.equal(r.recall, 0.5); assert.equal(r.precision, 0.25); assert.equal(r.falsePerMinute, 2);
});

test('with an interpreter, only lines during notes are missed, and they wait for you', () => {
  const k = new PlaceKeeper(); k.elsewhere = true;
  for (let i = 0; i < 6; i++) {
    const t = i * 3000;
    k.addLine({ id: `l${i}`, text: T, start: t, end: t + 2900 }); k.tick(t + 50);
    if (i === 2) k.goAway(t + 2950, 'notes', t + 2990);
    if (i === 4) k.comeBack(t + 2950);
  }
  assert.deepEqual(k.missedLeft().map((l) => l.id), ['l3', 'l4']);
  for (let t = 18000; t < 60000; t += 50) k.tick(t);
  assert.equal(k.missedLeft().length, 2, 'nothing clears while you watch the interpreter');
  k.elsewhere = false;
  for (let t = 60000; t < 70000; t += 50) k.tick(t);
  assert.equal(k.missedLeft().length, 0);
});

test('Chinese is split by length, without spaces, and keeps its text', () => {
  const zh = '今天我们来看看天空的颜色，为什么中午是蓝色的，而日落的时候是红色的呢。请把这两个数字写下来';
  const l = splitLines(zh);
  assert.equal(l.join(''), zh);
  assert.ok(l.length >= 3 && l.every((x) => x.length <= 19 && !/^[，。]/.test(x)), l.join(' | '));
  assert.deepEqual(splitLines('我用 Node.js 写 code 很快'), ['我用Node.js写code很快']);
});

test('a missed question is found whole, even across lines, until you read or answer it', () => {
  const k = new PlaceKeeper();
  k.goAway(0, 'side', 0);
  k.addLine({ id: 'a', text: 'She is making soup. Are you', start: 100, end: 900 });
  k.addLine({ id: 'b', text: 'free for lunch at one?', start: 1000, end: 1900 });
  k.addLine({ id: 'c', text: 'Take your time.', start: 3000, end: 3900 });
  assert.equal(k.openQuestion().text, 'Are you free for lunch at one?');
  k.comeBack(4000);
  for (let t = 4000; t < 12000; t += 50) k.tick(t);
  assert.equal(k.openQuestion(), null);
});

test('answering a question clears it', () => {
  const k = new PlaceKeeper();
  k.goAway(0, 'side', 0);
  k.addLine({ id: 'a', text: 'Do you still have it?', start: 100, end: 900 });
  assert.ok(k.openQuestion());
  k.addLine({ id: 'b', text: 'Yes, upstairs.', start: 2000, end: 2900, own: true });
  assert.equal(k.openQuestion(), null);
  assert.equal(k.missedLeft().length, 1);
});

test('your own words are never counted as missed', () => {
  const k = new PlaceKeeper();
  k.goAway(0, 'side', 0);
  k.addLine({ id: 'a', text: 'Sit down and tell me yours.', start: 100, end: 900, own: true });
  assert.equal(k.missedLeft().length, 0);
});

test('looking away in a silence does not un-read the last live line', () => {
  const k = new PlaceKeeper();
  k.addLine({ id: 'a', text: 'I had', start: 0 });
  k.updateLine('a', { text: 'I had a very long journey', at: 1000 });
  for (let t = 0; t <= 6000; t += 50) k.tick(t);
  k.updateLine('a', { text: 'I had a very long journey.', at: 6100 }); // only a full stop
  k.goAway(6500, 'side', 7700);
  assert.equal(k.missedLeft().length, 0);
  k.updateLine('a', { text: 'I had a very long journey. The train was late', at: 9000 });
  assert.equal(k.missedLeft().length, 1);
});

test('your own live words are recognised even with a long silence after them', () => {
  const k = new PlaceKeeper();
  k.addLine({ id: 'a', text: 'Come', start: 1000, canBeOwn: true });
  k.talk(1000, 3000);
  k.updateLine('a', { text: 'Come in and sit down', at: 3000 });
  assert.equal(k.byId.get('a').own, true);
  k.updateLine('a', { end: 9000, at: 9000 });
  assert.equal(k.byId.get('a').own, true);
});
