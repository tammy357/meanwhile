// Pip, a speech bubble who holds on to words for you. Pip "talks" in writing,
// because this app is for people who read. Reading aloud is optional.
export const pip = (mood = 'hello') => `<svg class="pip" data-mood="${mood}" viewBox="0 0 140 140" aria-hidden="true">
  <path class="arm" d="M20 74 Q4 82 6 100"/><path class="arm wave" d="M120 70 Q136 60 133 40"/>
  <path class="body" d="M46 18 H94 A32 32 0 0 1 126 50 V68 A32 32 0 0 1 94 100 H74 L48 126 L50 100 H46 A32 32 0 0 1 14 68 V50 A32 32 0 0 1 46 18 Z"/>
  <g class="open"><ellipse cx="54" cy="52" rx="8" ry="10"/><ellipse cx="86" cy="52" rx="8" ry="10"/><g class="glint"><circle cx="57" cy="48" r="3"/><circle cx="89" cy="48" r="3"/></g></g>
  <path class="shut" d="M44 54 Q54 44 64 54 M76 54 Q86 44 96 54"/>
  <path class="mouth" d="M56 72 Q70 86 84 72"/></svg>`;
const voices = () => speechSynthesis.getVoices().filter((v) => v.localService && v.lang.startsWith('en'));
let said = '';
/** Reads a tip aloud with a voice installed on this computer. It can never break the app. */
export function speak(text, on) {
  try {
    if (!on || !text) { if (said) speechSynthesis.cancel(); said = ''; return; }
    if (text === said) return;
    said = text; speechSynthesis.cancel();
    const voice = voices()[0];
    if (!voice) return; // never fall back to a voice that runs on someone else's server
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice; u.rate = 0.92;
    speechSynthesis.speak(u);
  } catch { /* no voice: the words are on screen anyway */ }
}
