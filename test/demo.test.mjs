import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_CHAT, planDemo } from '../src/core/demo-chat.js';

test('the demo chat looks at Maya before her question, then looks back', () => {
  const { lines, cues, length } = planDemo();
  assert.equal(DEMO_CHAT.who, 'Maya');
  assert.ok(lines.some((l) => /How was your journey\?/.test(l.text)));
  assert.ok(lines.some((l) => /It's lovely to see you/.test(l.text)));
  assert.ok(lines.some((l) => /Would you like to come with me next week\?/.test(l.text)));
  const question = cues.find((c) => c.file === 'them-4.mp3');
  const answer = cues.find((c) => c.file === 'you-2.mp3');
  assert.equal(question.look, 'them');
  assert.equal(answer.look, 'screen');
  assert.ok(answer.at - (question.at + question.duration) >= 7500, 'count to three, then five quiet seconds');
  assert.ok(length > 25000 && length < 45000);
});
