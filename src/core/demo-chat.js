// Demo conversation for the recording script. Two voices, timed to the audio clips.
// `look` is where the pretend listener should face: the screen, or Maya beside it.
import { phraseLines } from './captions.js';

export const DEMO_CHAT = {
  title: 'Demo chat with Maya',
  who: 'Maya',
  demo: true,
  paragraphs: [
    { text: 'Hello! It is lovely to see you. How was your journey?', look: 'screen', audio: 'them-1.mp3', duration: 6672, pause: 700 },
    { you: true, text: 'It was fine, thank you. I like your jumper.', look: 'screen', audio: 'you-1.mp3', duration: 5088, pause: 900 },
    { text: 'Thank you. I wanted to tell you, I have started a new painting class.', look: 'them', audio: 'them-2.mp3', duration: 6840, pause: 500 },
    { text: 'It is on Tuesday evenings, and last week we painted a lighthouse.', look: 'them', audio: 'them-3.mp3', duration: 5520, pause: 500 },
    { text: 'Would you like to come with me next week?', look: 'them', audio: 'them-4.mp3', duration: 3240, pause: 0 },
    { look: 'them', pause: 3000 },
    { look: 'screen', pause: 5000 },
    { you: true, text: 'Yes, I would love to come.', look: 'screen', audio: 'you-2.mp3', duration: 3000, pause: 1400 },
  ],
};

/** Turn the demo script into caption lines and audio/look cues, times in ms. */
export function planDemo(script = DEMO_CHAT) {
  const lines = [], cues = [];
  let t = 800, look = 'screen';
  for (const p of script.paragraphs) {
    if (p.look) look = p.look;
    if (!p.text) {
      cues.push({ at: t, look, you: false, duration: p.pause ?? 0 });
      t += p.pause ?? 0;
      continue;
    }
    const phrases = phraseLines(p.text);
    const words = phrases.reduce((n, x) => n + x.split(' ').length, 0) || 1;
    const dur = p.duration ?? Math.max(800, (words / 150) * 60000);
    cues.push({ at: t, file: p.audio, look, you: !!p.you, duration: dur });
    let u = t;
    for (const text of phrases) {
      const share = (text.split(' ').length / words) * dur;
      lines.push({ start: u, end: u + share, text, you: !!p.you, look });
      u += share;
    }
    t += dur + (p.pause ?? 700);
  }
  return { lines, cues, length: t };
}
