// Measures how well the camera works for you, so the numbers you publish are real.
export const TRIAL_PLAN = [
  { kind: 'notes', title: 'Look down at your notes', until: 'Look back up when this window flashes', should: true, ms: 4000, count: 10 },
  { kind: 'side', title: 'Look to the side', until: 'Look back when this window flashes', should: true, ms: 4000, count: 5 },
  { kind: 'closed', title: 'Close your eyes', until: 'Keep them shut until you hear "look back" or count slowly to four', should: true, ms: 4000, count: 5 },
  { kind: 'glance', title: 'Glance down, then straight back up', until: 'As quick as you can', should: false, ms: 3000, count: 5 },
  { kind: 'read', title: 'Read this text and keep reading', until: 'Do not look away', should: false, ms: 60000, count: 1 },
];

/** For a conversation, the look that matters most is at the other person. */
export const chatPlan = (name) => [
  { ...TRIAL_PLAN[1], title: `Look at ${name}`, count: 10 },
  { ...TRIAL_PLAN[0], title: 'Look down at the table', count: 5 },
  { ...TRIAL_PLAN[3], title: `Glance at ${name}, then straight back` },
  TRIAL_PLAN[4],
];

export function shuffledTrials(plan = TRIAL_PLAN, rand = Math.random) {
  const all = plan.filter((p) => p.kind !== 'read').flatMap((p) => Array.from({ length: p.count }, () => p));
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return [...all, ...plan.filter((p) => p.kind === 'read')];
}

const pct = (xs, q) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), i = (s.length - 1) * q, lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
};

/** trials: [{ kind, should, ms, triggers, noticedMs, returnedMs }] */
export function scoreTrials(all) {
  // A prompt shown while the camera could not see you tests the camera, not the detector.
  const trials = all.filter((t) => !t.skipped);
  const by = {};
  for (const t of trials) {
    const k = (by[t.kind] ||= { total: 0, triggered: 0 });
    k.total++; if (t.triggers > 0) k.triggered++;
  }
  const should = trials.filter((t) => t.should);
  const caught = should.filter((t) => t.triggers > 0).length;
  const wrong = trials.filter((t) => !t.should).reduce((a, t) => a + t.triggers, 0);
  const read = trials.filter((t) => t.kind === 'read');
  const readMin = read.reduce((a, t) => a + t.ms, 0) / 60000;
  const noticed = should.map((t) => t.noticedMs).filter((x) => x != null);
  const returned = should.map((t) => t.returnedMs).filter((x) => x != null);
  return {
    by, caught, total: should.length, skipped: all.length - trials.length,
    recall: should.length ? caught / should.length : null,
    precision: caught + wrong ? caught / (caught + wrong) : null,
    falsePerMinute: readMin ? read.reduce((a, t) => a + t.triggers, 0) / readMin : null,
    noticed: { median: pct(noticed, 0.5), p90: pct(noticed, 0.9) },
    returned: { median: pct(returned, 0.5), p90: pct(returned, 0.9) },
  };
}

export function trialsMarkdown(r, chat = false) {
  const row = (label, k, good) => (r.by[k] ? `| ${label} | ${good ? r.by[k].triggered : r.by[k].total - r.by[k].triggered} / ${r.by[k].total} |\n` : '');
  const s = (x) => (x == null ? 'n/a' : `${(x / 1000).toFixed(1)} s`), p = (x) => (x == null ? 'n/a' : `${Math.round(x * 100)}%`);
  return '| Test | Correct |\n|---|---|\n' +
    row(chat ? 'Looked down: noticed' : 'Looked down at notes: noticed', 'notes', true) + row(chat ? 'Looked at the person: noticed' : 'Looked to the side: noticed', 'side', true) +
    row('Eyes closed: noticed', 'closed', true) + row('Quick glance: correctly ignored', 'glance', false) +
    `\n- Recall ${p(r.recall)}, precision ${p(r.precision)}\n` +
    `- False alarms while reading: ${r.falsePerMinute == null ? 'n/a' : r.falsePerMinute.toFixed(1)} per minute\n` +
    `- Prompt to noticed: median ${s(r.noticed.median)}, 90th percentile ${s(r.noticed.p90)} (includes reaction time)\n` +
    `- Prompt to back: median ${s(r.returned.median)}, 90th percentile ${s(r.returned.p90)} (includes reaction time)\n` +
    (r.skipped ? `- Left out: ${r.skipped} prompts where the camera could not see me first\n` : '');
}
