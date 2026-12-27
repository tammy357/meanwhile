// Replays a saved accuracy file (meanwhile-accuracy.json) through the current
// detector, so a change can be checked against a real person's test.
// Usage: node scripts/replay.mjs path/to/meanwhile-accuracy.json
import { readFileSync } from 'node:fs';
import { LookAwayTracker } from '../src/core/detector.js';
import { scoreTrials, trialsMarkdown } from '../src/core/trials.js';

const d = JSON.parse(readFileSync(process.argv[2], 'utf8'));
if (!d.trace) { console.error('This file has no recording. Save one from version 2 of the accuracy test.'); process.exit(1); }
const frames = d.trace.filter((r) => typeof r[1] !== 'string');
const cal = { ...d.calibration, directions: d.calibration.directions.map((x) => ({ ...x, len2: x.separation ** 2 })) };
const tracker = new LookAwayTracker(cal, { interpreter: process.argv.includes('--interpreter') }), events = [];
let i = 0, code = 0;
for (let t = 0; t <= frames.at(-1)[0] + 3000; t += 20) {
  while (i < frames.length && frames[i][0] <= t) {
    const r = frames[i++];
    if (r[5] !== code) { code = r[5]; tracker.setCode(code); }
    events.push(...tracker.frame(r[0], { pitch: r[1], yaw: r[2], open: r[3], gaze: r[4] }).map((e) => ({ ...e, t: r[0] })));
  }
  events.push(...tracker.check(t).map((e) => ({ ...e, t })));
}
const trials = d.results.map((r) => {
  const stop = r.at + r.ms + (r.should ? 900 : 0) + 1800;
  return { ...r, triggers: events.filter((e) => e.type === 'away' && e.t >= r.at && e.t < stop).length, noticedMs: null, returnedMs: null };
});
console.log(trialsMarkdown(scoreTrials(trials)).split('\n').filter((l) => !l.includes('Prompt to')).join('\n'));
