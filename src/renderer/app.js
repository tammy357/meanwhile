import { featuresFrom } from '../core/features.js';
import { calibrate, LookAwayTracker, MIN_SAMPLES, MIN_SEPARATION } from '../core/detector.js';
import { PlaceKeeper, REASONS } from '../core/keeper.js';
import { toText, toVtt } from '../core/captions.js';
import { chatPlan, scoreTrials, shuffledTrials, trialsMarkdown, TRIAL_PLAN } from '../core/trials.js';
import { TALK } from '../core/talk.js';
import { CHAT } from '../core/chat.js';
import { DEMO_CHAT, planDemo } from '../core/demo-chat.js';
import { CameraSense, CODE_HINTS, SimulatedSense, FaceFeed, cameraPresent } from './sense.js';
import { CaptionedVideo, LiveMicrophone, PracticeTalk } from './sources.js';
import { slideMarkup } from './slides.js';
import { samMarkup } from './sam.js';
import { mayaMarkup } from './maya.js';
import { pip, speak } from './guide.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const say = (text) => { $('live').textContent = text; };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const secs = (ms) => { const s = Math.max(1, Math.round(ms / 1000)); return s < 60 ? plural(s, 'second') : `${Math.floor(s / 60)} min ${s % 60} s`; };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- settings: the only thing kept between sessions ----
const SIZES = { normal: [26, 1], large: [34, 1.12], huge: [42, 1.25] }; // caption pixels, everything else
const settings = { text: 'large', size: 34, highlight: 'yellow', voice: false, lang: 'en', theme: 'light', wpm: 220, marking: true, smile: false, coached: false };
try {
  const old = JSON.parse(localStorage.getItem('meanwhile-settings') || '{}');
  if (!old.text) delete old.size; // from before text sizes existed
  Object.assign(settings, old);
} catch { /* first run */ }
function applySettings() {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.dataset.highlight = settings.highlight;
  window.desktop.zoom((SIZES[settings.text] || SIZES.large)[1]);
  document.querySelectorAll('.sizes button[data-size]').forEach((b) => { b.ariaPressed = String(b.dataset.size === settings.text); });
  $('b-voice').ariaPressed = String(settings.voice); $('b-voice').textContent = settings.voice ? 'On' : 'Off';
  const v = $('settings').querySelectorAll('.tick input')[2]; if (v) v.checked = settings.voice;
  document.documentElement.style.setProperty('--cap', `${settings.size}px`);
  if (S) S.keeper.wpm = settings.wpm;
  try { localStorage.setItem('meanwhile-settings', JSON.stringify(settings)); } catch { /* fine without */ }
}

function setTextSize(name) {
  settings.text = name; settings.size = SIZES[name][0];
  const r = $('settings').querySelector('input[type=range]');
  if (r) { r.value = settings.size; r.parentElement.querySelector('small').textContent = `${settings.size} pixels`; }
  applySettings();
}
document.querySelectorAll('.sizes button[data-size]').forEach((b) => { b.onclick = () => setTextSize(b.dataset.size); });
$('b-voice').onclick = () => { settings.voice = !settings.voice; applySettings(); speak(settings.voice ? 'I will read the instructions aloud.' : '', settings.voice); };
const voiceOk = () => settings.voice && S?.kind !== 'mic';
document.querySelector('.intro .who').innerHTML = pip('hello');
$('coach').firstChild.innerHTML = pip('try');
$('b-show').onclick = async () => { await open('chat-practice', 'keyboard', null); S.demo = true; };
$('b-demo').onclick = async () => {
  info = await window.desktop.info();
  apiKey = info.apiKey || apiKey;
  // The key stays in the local .env file. The demo starts SmartSpectra with it.
  if (apiKey) return open('chat-demo', 'camera', null);
  return open('chat-demo', 'simulated', null);
};
if (window.desktop.demo) setTimeout(() => $('b-demo').click(), 900);
window.desktop.info().then((got) => {
  info = got;
  apiKey = got.apiKey || '';
  const note = document.querySelector('.hero .actions span');
  if (note) note.textContent = apiKey ? 'Two voices. SmartSpectra watches the face.' : 'Voices, a pretend head, no camera.';
});

let S = null; // the running session
// In a conversation, the other person has a name, or is simply "they".
const them = () => S?.who || 'them';
const they = (s = S) => s?.who || 'They';
const whileAway = (reason, s = S) => (s?.chat && (reason === 'side' || reason === 'manual') ? `while you were with ${s.who || 'them'}` : REASONS[reason]);
const needsMic = (source) => source === 'mic' || source === 'chat';
let apiKey = '', info = { apiKey: '', languages: [] };

const show = (id) => { for (const s of ['home', 'session', 'summary']) $(s).hidden = s !== id; };

// ================= setting up =================
const setup = $('setup');
setup.addEventListener('change', () => { $('files').hidden = setup.source.value !== 'video'; $('person').hidden = setup.source.value !== 'chat'; showLanguages(); $('setup-error').textContent = ''; });
// Live captions: pick a language and fetch its speech model once.
let fetching = false;
async function showLanguages() {
  $('language').hidden = !needsMic(setup.source.value);
  if (!$('language').hidden) setup.querySelector('input[name=source]:checked').closest('label').after(...(setup.source.value === 'chat' ? [$('person'), $('language')] : [$('language')]));
  if ($('language').hidden) return;
  info = await window.desktop.info();
  $('lang').replaceChildren(...info.languages.map((l) => el('option', { value: l.code, textContent: l.name, selected: l.code === settings.lang })));
  const l = info.languages.find((x) => x.code === $('lang').value);
  $('lang').disabled = fetching; $('lang-get').hidden = l.ready;
  if (!fetching) { $('b-lang').disabled = false; $('b-lang').textContent = `Download ${l.name} (${l.mb} MB, once)`; }
}
$('lang').onchange = (e) => { e.stopPropagation(); settings.lang = e.target.value; applySettings(); $('setup-error').textContent = ''; showLanguages(); };
$('b-lang').onclick = async () => {
  const bar = $('lang-get').querySelector('.progress'), name = $('lang').selectedOptions[0].textContent;
  fetching = true; $('setup-error').textContent = ''; $('lang').disabled = $('b-lang').disabled = true; bar.hidden = false;
  $('b-lang').textContent = `Downloading ${name}`;
  window.desktop.onLanguageProgress((p) => { bar.firstChild.style.width = `${p * 100}%`; if (p >= 1) $('b-lang').textContent = 'Unpacking'; });
  const r = await window.desktop.getLanguage($('lang').value);
  fetching = false; bar.hidden = true; bar.firstChild.style.width = 0;
  if (!r.ok) $('setup-error').textContent = `${r.message} Check your internet connection and try again.`;
  else say(`${name} is ready.`);
  showLanguages();
};
setup.addEventListener('submit', async (e) => {
  e.preventDefault();
  const source = setup.source.value, sensor = setup.sensor.value, fail = (t) => { $('setup-error').textContent = t; };
  fail('');
  info = await window.desktop.info();
  if (needsMic(source) && !info.languages.find((l) => l.code === settings.lang)?.ready) return fail('Press the Download button first. You only need to do it once for each language.');
  let files = null;
  if (source === 'video') {
    const v = $('f-video').files[0], c = $('f-captions').files[0];
    if (!v || !c) return fail('Choose a video file and its caption file.');
    files = { video: v, captions: await c.text() };
  }
  if (needsMic(source) && !(await askMic())) return;
  if (sensor === 'camera') { if (!(await askConsent())) return open(source, 'keyboard', files); }
  return open(source, sensor, files);
});

function askMic() {
  const d = $('mic');
  d.showModal();
  return new Promise((resolve) => {
    const done = (v) => { d.oncancel = null; d.close(); resolve(v); };
    $('b-mic-yes').onclick = () => done(true);
    $('b-mic-no').onclick = () => done(false);
    d.oncancel = (e) => { e.preventDefault(); done(false); };
  });
}
$('b-privacy').onclick = () => $('privacy').showModal();

function askConsent() {
  const d = $('consent');
  $('consent-error').textContent = '';
  $('key-row').hidden = !!(info.apiKey || apiKey);
  d.showModal();
  return new Promise((resolve) => {
    const done = (v) => { $('b-agree').onclick = $('b-decline').onclick = d.oncancel = null; d.close(); resolve(v); };
    $('b-agree').onclick = async () => {
      if (!$('adult').checked) { $('consent-error').textContent = 'The camera is only for people aged 18 or older. You can use the Space bar instead.'; $('adult').focus(); return; }
      const key = info.apiKey || apiKey || $('key').value.trim();
      if (!key) { $('consent-error').textContent = 'Paste your SmartSpectra API key first.'; $('key').focus(); return; }
      if (!(await window.desktop.askMedia('camera'))) { $('consent-error').textContent = 'This computer is blocking the camera. Allow it in your system privacy settings.'; return; }
      apiKey = key; $('key').value = '';
      done(true);
    };
    $('b-decline').onclick = () => done(false);
    d.oncancel = (e) => { e.preventDefault(); done(false); };
  });
}
$('b-getkey').onclick = () => window.desktop.openKeyPage();

/** Live microphone mode has no talk panel, so give the captions the room. */
function arrange() {
  const mic = S.kind === 'mic', noSide = mic && S.sensor === 'keyboard';
  document.querySelector('.side').hidden = noSide;
  document.querySelector('.panels').style.gridTemplateColumns = noSide ? '1fr' : mic ? 'minmax(0, 340px) minmax(0, 1fr)' : '';
}

async function open(choice, sensor, files) {
  // A conversation uses the same engine as a talk. What changes is who you look at and how it is shown.
  const chat = choice.startsWith('chat'), source = { chat: 'mic', 'chat-practice': 'practice', 'chat-demo': 'practice' }[choice] || choice;
  const who = !chat ? '' : choice === 'chat-practice' ? CHAT.who : choice === 'chat-demo' ? DEMO_CHAT.who : $('who').value.trim();
  $('session').toggleAttribute('data-chat', chat); $('cap-title').textContent = chat ? 'Your conversation' : 'Captions';
  S = {
    chat, who,
    keeper: new PlaceKeeper({ wpm: settings.wpm }), source: null, kind: source, sense: null, sensor, tracker: null, cal: null,
    running: false, began: null, nodes: new Map(), boxes: new Map(), follow: 'live', code: 0, unsure: false,
    talking: false, talkFrom: null, smileFrom: null, smileArmed: true, rate: [], listeners: new Set(), ended: false, manual: false,
    demoAuto: choice === 'chat-demo',
  };
  $('lines').replaceChildren(); $('now').textContent = ''; $('stage').replaceChildren(); banner('');
  $('stage').hidden = source === 'mic'; $('sensor').hidden = sensor === 'keyboard'; $('b-camera').hidden = sensor === 'keyboard';
  arrange();

  const hooks = {
    add: addLine, change: changeLine,
    slide: (i) => { $('stage').innerHTML = slideMarkup(TALK.slides[i]); },
    finish: () => { S.ended = true; if (S.demoAuto) window.desktop.mark?.('done'); banner(S.chat ? 'That is the end of the practice chat. Catch up on anything you missed, then press End.' : 'The talk has finished. Catch up on anything you missed, then press End.'); },
    onDelay: (ms) => { if (ms > 2500) banner(`Captions are running ${secs(ms)} late.`, 'delay'); else clearBanner('delay'); },
    onError: () => banner('Speech recognition stopped. End this session and start again.'),
  };
  try {
    if (source === 'practice') {
      const script = choice === 'chat-demo' ? { ...DEMO_CHAT, plan: planDemo() } : chat ? CHAT : TALK;
      S.source = new PracticeTalk(hooks, script);
      $('stage').innerHTML = choice === 'chat-demo' ? mayaMarkup() : chat ? samMarkup() : slideMarkup(TALK.slides[0]);
    }
    else if (source === 'video') {
      const video = el('video', { src: URL.createObjectURL(files.video), playsInline: true });
      $('stage').append(video); S.source = new CaptionedVideo(hooks, { video, captionText: files.captions, title: files.video.name });
    } else S.source = new LiveMicrophone(hooks, settings.lang);
    $('lines').lang = $('now').lang = source === 'mic' ? settings.lang : source === 'practice' ? 'en' : '';
  } catch { S = null; $('setup-error').textContent = 'No captions were found in that file. It should be a .vtt or .srt file.'; return; }
  $('title').textContent = choice === 'chat' ? (who ? `Talking with ${who}` : 'Conversation') : S.source.title;
  show('session'); status(); loop();
  if (sensor === 'keyboard') return begin();
  await startSense();
}

// ================= the camera =================
async function startSense() {
  const me = S, hooks = { onFrame: (f) => S === me && frame(f), onCode: (c) => S === me && code(c), onError: (t) => S === me && senseFailed(t) };
  const sim = S.sensor === 'simulated';
  const preview = $('preview');
  preview.hidden = sim;
  $('face').hidden = false;
  // No webcam on this machine: the demo feeds SmartSpectra a recorded face.
  const useFeed = !sim && S.demoAuto && !(await cameraPresent());
  S.feed = useFeed ? new FaceFeed(preview) : null;
  $('sensor-title').textContent = sim ? 'Simulated face, not a camera' : useFeed ? 'SmartSpectra, recorded face' : 'What the camera sees';
  $('sensor-note').textContent = sim ? 'Move it with these buttons.' : useFeed ? 'No webcam here. Spectra is reading this face as she looks at the screen and turns toward Maya.' : 'Only these points. No picture is kept.';
  $('sim').hidden = !sim;
  if (sim) {
    S.sense = new SimulatedSense(hooks);
    simButtons();
  } else {
    if (!apiKey) {
      S.sense = { simulated: false, stop: async () => {} };
      senseFailed('SmartSpectra needs an API key.');
      return;
    }
    let stream = null;
    if (S.feed) stream = await S.feed.start();
    S.sense = new CameraSense({ apiKey, stream, preview: S.feed ? null : preview, ...hooks });
    if (S.feed) S.sense.set = (pose) => S.feed.set(pose);
  }
  $('check').hidden = false;
  $('check').replaceChildren(el('h2', { textContent: sim ? 'Starting the pretend face' : 'Starting SmartSpectra' }), el('p', { textContent: sim ? 'The dots will look at the screen, then turn toward Maya.' : 'The first time can take up to a minute, while SmartSpectra fetches its models.' }), skipButton());
  try { await S.sense.start(); } catch (e) { if (S === me && S.sense) senseFailed(e?.name === 'NotAllowedError' ? 'The camera is blocked. Allow it in your system privacy settings.' : e?.message || 'The camera could not start.'); return; }
  if (S === me && S.sense) { if (S.demoAuto) await runDemoReady(); else cameraCheck(); }
}

const startLabel = () => (S.chat ? 'Start the conversation' : S.kind === 'mic' ? 'Start captions' : 'Start the talk');
function skipButton() { return el('button', { type: 'button', textContent: 'Skip and use the Space bar', onclick: () => stopCamera() }); }

function senseFailed(text) {
  if (!S.sense) return;
  stopCamera(`${text} Captions carry on. Press Space when you look away.`);
}
async function stopCamera(message = 'Camera off. Press Space when you look away and when you are back.') {
  if (!S?.sense) return;
  const s = S.sense, me = S;
  S.sense = null; S.tracker = null; S.unsure = false; S.listeners.clear(); S.stopCheck?.();
  S.feed?.stop(); S.feed = null;
  $('preview').hidden = true; $('preview').srcObject = null;
  $('signal').classList.remove('on'); $('check').hidden = true; $('b-camera').hidden = true; $('sensor').hidden = true;
  S.sensor = 'keyboard'; arrange(); status();
  if (me.running) banner(message, 'camera');
  else {
    // Never start without you: say what happened and wait.
    step(el('h2', { textContent: 'The camera is off' }), el('p', { textContent: message }), el('p', { textContent: 'Everything else works the same.' }),
      el('div', { className: 'actions' }, el('button', { type: 'button', className: 'primary', textContent: startLabel(), onclick: () => { $('check').hidden = true; begin(); } })));
  }
  await s.stop();
}
$('b-camera').onclick = () => stopCamera();

function code(c) {
  if (S.code === c) return;
  S.code = c; S.tracker?.setCode(c);
  S.listeners.forEach((fn) => fn({ code: c }));
}

function frame({ points, talking, smile }) {
  const t = performance.now();
  heardTalking(t, talking); sawSmile(t, smile);
  if (!points) return;
  S.rate.push(t); while (S.rate[0] < t - 1000) S.rate.shift();
  S.points = points;
  if (S.demoAuto && !S.sawFace) { S.sawFace = true; window.desktop.mark?.('face'); }
  const f = featuresFrom(points);
  if (!f) return;
  S.listeners.forEach((fn) => fn({ features: f, code: S.code }));
  if (S.tracker) act(S.tracker.frame(t, f));
}

function act(events) {
  for (const e of events) {
    S.listeners.forEach((fn) => fn({ event: e }));
    if (e.type === 'unsure') { S.unsure = true; banner(`${CODE_HINTS[e.code] || 'The picture is not clear enough'}. Detection is paused. Press Space when you look away.`, 'unsure'); }
    if (e.type === 'sure') { S.unsure = false; clearBanner('unsure'); }
    if (S.running && settings.marking && !S.manual) {
      if (e.type === 'away') lookAway(e.at, e.reason);
      if (e.type === 'reason') { S.keeper.setReason(e.reason); paint(); }
      if (e.type === 'back') lookBack(e.at);
    }
    status();
  }
}

// TALKING marks your own words in live captions. Text shows up roughly this
// long after it was spoken, so lip movement is shifted by the same amount.
const CAPTION_LAG = 900;
function heardTalking(t, talking) {
  if (S.running && S.kind === 'mic' && talking && S.lastTalkAt && t - S.lastTalkAt < 400) {
    const changed = S.keeper.talk(S.lastTalkAt + CAPTION_LAG, t + CAPTION_LAG);
    if (changed.length) paint();
  }
  if (talking) S.lastTalkAt = t; else S.lastTalkAt = null;
  S.talking = talking;
}
function sawSmile(t, smile) {
  if (!settings.smile || !S.running) return;
  if (smile < 40) { S.smileFrom = null; S.smileArmed = true; return; }
  if (smile < 70 || !S.smileArmed) { if (smile < 70) S.smileFrom = null; return; }
  S.smileFrom ??= t;
  if (t - S.smileFrom >= 1000) { S.smileArmed = false; S.smileFrom = null; bookmark(true); }
}

const POSE_NAMES = { captions: 'Look at captions', notes: 'Look down', side: 'Look aside', closed: 'Close eyes', gone: 'Leave' };
function simButtons() {
  const names = S.chat ? { ...POSE_NAMES, captions: 'Look at the screen', side: `Look at ${them()}` } : POSE_NAMES;
  $('sim').replaceChildren(...Object.entries(names).map(([pose, name]) => el('button', {
    type: 'button', textContent: name, ariaPressed: String(pose === 'captions'), onclick: () => setPose(pose),
  })), el('button', { type: 'button', textContent: 'Smile', ariaPressed: 'false', onclick: (e) => { S.sense.smile = S.sense.smile ? 0 : 90; e.target.ariaPressed = String(!!S.sense.smile); } }),
  el('button', { type: 'button', textContent: 'Talk', ariaPressed: 'false', onclick: (e) => { S.sense.talking = !S.sense.talking; e.target.ariaPressed = String(S.sense.talking); } }));
}
function setPose(pose) {
  if (!S?.sense?.set) return;
  const done = S.sense.set(pose);
  [...$('sim').children].forEach((b, i) => { if (i < 5) b.ariaPressed = String(Object.keys(POSE_NAMES)[i] === pose); });
  return done;
}

// ================= camera check =================
// It sits exactly where the captions will be, so "look here" is the real pose.
const READ_THIS = 'Read this at your normal pace, from the top line to the bottom, the way you will read captions. Ignore the camera. ' + TALK.paragraphs.slice(2, 7).map((p) => p.text).join(' ');

function flash(on) { $('signal').classList.toggle('on', on); }
async function signalBack() { flash(true); speak('Look back now.', settings.voice); await sleep(900); flash(false); }

/** Collect face readings for a while. Rejects if the check is stopped. */
function collect(ms, onProgress) {
  const me = S, got = [], codes = [], t0 = performance.now();
  return new Promise((resolve, reject) => {
    const fn = ({ features, code: c }) => { if (features) { got.push(features); codes.push(c); } };
    S.listeners.add(fn);
    const timer = setInterval(() => {
      if (S !== me || !S.sense) { clearInterval(timer); reject(new Error('stopped')); return; }
      const p = (performance.now() - t0) / ms;
      onProgress?.(Math.min(1, p));
      if (p >= 1) { clearInterval(timer); S.listeners.delete(fn); resolve({ got, codes }); }
    }, 50);
  });
}
function step(...kids) {
  const guide = el('div', { className: 'who' }); guide.innerHTML = pip('hello');
  $('check').hidden = false; $('check').replaceChildren(guide, ...kids);
  speak(kids.filter((k) => k.matches?.('h2, p:not(.read)')).map((k) => k.textContent).join('. '), settings.voice); $('check').querySelector('button')?.focus({ preventScroll: true });
}
function press(label, extra = []) {
  return new Promise((resolve, reject) => {
    S.stopCheck = () => reject(new Error('stopped'));
    const b = el('button', { type: 'button', className: 'primary', textContent: label, onclick: () => resolve('go') });
    const others = extra.map(([text, value]) => el('button', { type: 'button', textContent: text, onclick: () => resolve(value) }));
    $('check').append(el('div', { className: 'actions' }, b, ...others, skipButton()));
    b.focus({ preventScroll: true });
  });
}
function bar() { const i = el('i'); return [el('div', { className: 'progress' }, i), (p) => { i.style.width = `${p * 100}%`; }]; }

async function cameraCheck() {
  try {
    const hint = el('p', { textContent: '' });
    step(el('h2', { textContent: 'Can the camera see you?' }), el('p', { textContent: 'Sit the way you normally would, with light in front of you. The dots on the left should follow your face.' }), el('p', { textContent: 'Your face should be in the middle of the camera picture, with room below your chin. If not, tilt the screen back a little or sit up.' }), el('p', { className: 'stress', textContent: 'You never need to look at the camera. From now on, look at this panel, where the captions will be.' }), hint);
    const update = () => { hint.textContent = CODE_HINTS[S.code] || (S.points ? 'Looks good.' : 'Waiting for the first reading.'); };
    update(); S.listeners.add(update);
    let watch;
    for (;;) {
      await press('Continue');
      S.listeners.delete(update);
      const [b1, p1] = bar();
      step(el('h2', { textContent: 'Read all of this. Not the camera, this text.' }), b1, el('p', { className: 'read', textContent: READ_THIS }));
      // Long enough to read down the whole pane, so eyes moving down a page count as reading.
      watch = await collect(12000, p1);
      const perSecond = watch.got.length / 12;
      if (watch.got.length >= MIN_SAMPLES && perSecond >= 8) break;
      if (watch.got.length >= MIN_SAMPLES) {
        step(el('h2', { textContent: 'The camera can hardly see you' }), el('p', { textContent: `It saw your face ${Math.round(perSecond)} times a second. It needs about 15. Put a light in front of you, and keep your face in the middle of the picture.` }));
        if ((await press('Try again', [['Carry on anyway', 'go-anyway']])) === 'go-anyway') break;
        continue;
      }
      step(el('h2', { textContent: 'The camera lost your face' }), hint); S.listeners.add(update); update();
    }
    const poses = {}; S.interpreter = false;
    for (const [key, title, text, no] of S.chat ? [
      ['side', `Now look at ${them()}`, S.kind === 'practice' ? 'Pretend Sam is sitting next to the screen. Press the button, then look at where his face would be until the whole window flashes.' : `Press the button, then look at ${S.who ? `${S.who}'s` : 'their'} face, the way you do when they talk. Keep looking until the whole window flashes.`, null],
    ] : [
      ['notes', 'Now look at your notes', 'Press the button, then look down as if you were writing. Stay there until the whole window flashes.', null],
      ['side', 'Do you look anywhere else?', 'If you follow a sign language interpreter, choose that. Watching them will not count as looking away. Another screen or the speaker will. Press a button, then look there until the window flashes.', 'Skip this'],
    ]) {
      step(el('h2', { textContent: title }), el('p', { textContent: text }));
      const pick = await press(no ? 'Another screen or the speaker' : 'I am ready', no ? [['My interpreter', 'interpreter'], [no, 'no']] : []);
      if (pick === 'no') continue;
      S.interpreter = pick === 'interpreter';
      const [b2, p2] = bar();
      step(el('h2', { textContent: title }), el('p', { textContent: 'Keep looking there.' }), b2);
      if (S.sense.simulated) setPose(key);
      await collect(1300);
      poses[key] = (await collect(3500, p2)).got;
      if (S.sense.simulated) setPose('captions');
      await signalBack();
    }
    S.cal = calibrate({ watch: watch.got, notes: poses.notes, side: poses.side, watchCodes: watch.codes });
    const list = el('ul', { className: 'quality' });
    const sideOk = (S.cal.directions.find((x) => x.label === 'side')?.separation ?? 0) >= MIN_SEPARATION;
    const wanted = S.interpreter; S.interpreter = wanted && sideOk;
    for (const [key, name] of [['notes', 'Looking at your notes'], ['side', S.chat ? `Looking at ${them()}` : 'Looking elsewhere']]) {
      if (!(key in poses)) continue;
      if (key === 'side' && wanted) {
        list.append(el('li', {}, el('b', { textContent: 'Your interpreter: ' }), sideOk ? 'clear. Watching them will not count as looking away.' : 'the camera cannot tell when you are watching them. Put them just beside the captions, not far to the side, and do the check again.'));
        continue;
      }
      const d = S.cal.directions.find((x) => x.label === key);
      const text = !d ? 'the camera loses your face there, which also counts as looking away.' : d.separation >= MIN_SEPARATION ? 'clear.' : S.chat ? `looks too much like reading the screen. Move the screen a little further from ${them()}, or press Space instead.` : 'looks too much like reading the captions. Move your notes lower or further to the side, or use Space for this one.';
      list.append(el('li', {}, el('b', { textContent: `${name}: ` }), text));
    }
    step(el('h2', { textContent: 'Ready' }), list, el('p', { textContent: 'If it ever gets it wrong, press Space. It learns from that.' }));
    const next = await press(startLabel(), [['Do the check again', 'again'], ['Measure accuracy', 'trials']]);
    if (next === 'again') return cameraCheck();
    S.tracker = new LookAwayTracker(S.cal, { interpreter: S.interpreter }); S.tracker.setCode(S.code);
    if (next === 'trials') return runTrials();
    $('check').hidden = true;
    begin();
  } catch (e) { if (e.message !== 'stopped') throw e; }
}

// ================= measuring accuracy =================
async function runTrials() {
  const me = S, plan = shuffledTrials(S.chat ? chatPlan(them()) : TRIAL_PLAN.filter((p) => !(S.interpreter && p.kind === 'side'))), results = [], trace = [], T0 = performance.now();
  // Numbers only: head angle, eye opening, eye position and the detector's decision. No picture.
  const r4 = (x) => Math.round(x * 10000) / 10000, ms = () => Math.round(performance.now() - T0);
  const recorder = ({ features, code: c, event }) => {
    if (features) trace.push([ms(), r4(features.pitch), r4(features.yaw), r4(features.open), r4(features.gaze), c ?? 0, S.tracker?.away ? 1 : 0]);
    if (event && event.type !== 'unsure' && event.type !== 'sure') trace.push([ms(), event.type, event.reason ?? null]);
  };
  S.listeners.add(recorder);
  try {
    step(el('h2', { textContent: 'How well does it work for you?' }),
      el('p', { textContent: `${plan.length} short prompts, about four minutes. Do what each one says. When the window flashes, look back here. Nothing is saved unless you choose to.` }));
    await press('Start');
    for (const [i, trial] of plan.entries()) {
      if (S.sense.simulated) setPose('captions');
      const hint = el('p', { className: 'stress' });
      step(el('h2', { textContent: `Look at this panel. ${i + 1} of ${plan.length}` }), hint);
      let seen = 0, waited = 0;
      while (seen < 1200 && waited < 10000) {
        await collect(100); waited += 100;
        const fresh = S.rate.length && performance.now() - S.rate.at(-1) < 300;
        seen = fresh && S.tracker && !S.tracker.away ? seen + 100 : 0;
        hint.textContent = waited > 2500 && !seen ? `Waiting for the camera to see you. ${CODE_HINTS[S.code] || 'Look at this panel'}.` : '';
      }
      const skipped = seen < 1200;
      const [b, p] = trial.kind === 'read' ? bar() : [el('span'), null];
      step(el('h2', { textContent: trial.title }), el('p', { textContent: trial.until }), ...(trial.kind === 'read' ? [el('p', { className: 'read', textContent: TALK.paragraphs.map((x) => x.text).join(' ').slice(0, 1150) })] : []), b);
      const t0 = performance.now(), r = { at: ms(), skipped, kind: trial.kind, should: trial.should, ms: trial.ms, triggers: 0, noticedMs: null, returnedMs: null };
      let backFrom = null;
      const fn = ({ event }) => {
        const t = performance.now();
        if (event?.type === 'away') { r.triggers++; r.noticedMs ??= t - t0; }
        if (event?.type === 'back' && backFrom && r.returnedMs === null) r.returnedMs = t - backFrom;
      };
      S.listeners.add(fn);
      const sim = S.sense.simulated && trial.kind !== 'read';
      if (sim) { setPose(trial.kind === 'glance' ? (S.chat ? 'side' : 'notes') : trial.kind); if (trial.kind === 'glance') setTimeout(() => S === me && setPose('captions'), 350); }
      await collect(trial.ms, p);
      backFrom = performance.now();
      if (sim) setPose('captions');
      if (trial.should) await signalBack();
      await collect(1800);
      S.listeners.delete(fn); results.push(r);
    }
    S.listeners.delete(recorder);
    const score = scoreTrials(results), md = trialsMarkdown(score, S.chat), simulated = S.sense.simulated;
    const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r4(v)]));
    S.lastScore = { version: 2, simulated, score, results, calibration: { center: round(S.cal.center), noise: round(S.cal.noise), directions: S.cal.directions.map((d) => ({ label: d.label, v: round(d.v), separation: r4(d.separation) })), normalCodes: S.cal.normalCodes }, trace };
    const table = el('table'), pct = (x) => (x == null ? 'n/a' : `${Math.round(x * 100)}%`), sec = (x) => (x == null ? 'n/a' : `${(x / 1000).toFixed(1)} s`);
    for (const [k, v] of [...(score.skipped ? [['Left out, camera could not see you', `${score.skipped}`]] : []), ['Look-aways noticed', `${score.caught} of ${score.total}`], ['Alerts that were right', pct(score.precision)],
      ['Quick glances ignored', score.by.glance ? `${score.by.glance.total - score.by.glance.triggered} of ${score.by.glance.total}` : 'n/a'],
      ['False alarms while reading', `${score.falsePerMinute?.toFixed(1)} a minute`], ['Prompt to noticed, median', sec(score.noticed.median)], ['Prompt to back, median', sec(score.returned.median)]]) table.append(el('tr', {}, el('th', { textContent: k }), el('td', { textContent: v })));
    const copied = el('button', { type: 'button', textContent: 'Copy as a table', onclick: async () => { await navigator.clipboard.writeText((simulated ? 'SIMULATED FACE, not a real camera test.\n\n' : '') + md); copied.textContent = 'Copied'; } });
    step(el('h2', { textContent: simulated ? 'Results with the simulated face' : 'Your results' }), ...(simulated ? [el('p', { textContent: 'These numbers only show that the app works. Do not publish them as a camera test.' })] : []), table, el('p', { textContent: 'Times include how long you took to react. The saved file holds these results and the head-angle and eye-opening numbers from the test. No picture.' }),
      el('div', { className: 'actions' }, copied, el('button', { type: 'button', textContent: 'Save the numbers', onclick: () => window.desktop.save('meanwhile-accuracy.json', JSON.stringify(S.lastScore, null, 2)) })));
    await press(startLabel());
    $('check').hidden = true;
    begin();
  } catch (e) { if (e.message !== 'stopped') throw e; }
}

// ================= running =================
async function waitForFace(ms) {
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    if (S?.points) return true;
    await sleep(120);
  }
  return false;
}

async function runDemoReady() {
  const me = S;
  try {
    const camera = !S.sense.simulated;
    step(el('h2', { textContent: camera ? 'Demo: SmartSpectra is watching' : 'Demo: a pretend face' }), el('p', { textContent: camera ? 'SmartSpectra is reading the face. It will look at the screen, then turn toward Maya.' : 'This is not a camera. The dots will look at the screen, then turn toward Maya, the way a person would.' }));
    window.desktop.mark?.('check');
    if (camera && !(await waitForFace(75000))) {
      senseFailed('SmartSpectra did not see a face.');
      return;
    }
    await setPose('captions');
    await sleep(camera ? 900 : 700);
    if (S !== me) return;
    const watch = await collect(camera ? 4200 : 2800);
    await setPose('side');
    await sleep(camera ? 500 : 700);
    if (S !== me) return;
    const side = await collect(camera ? 4200 : 2800);
    await setPose('captions');
    await signalBack();
    if (S !== me) return;
    if (watch.got.length < MIN_SAMPLES) {
      senseFailed('SmartSpectra did not get enough readings of the face looking at the screen.');
      return;
    }
    S.cal = calibrate({ watch: watch.got, side: side.got, watchCodes: watch.codes });
    S.tracker = new LookAwayTracker(S.cal); S.tracker.setCode(S.code);
    $('check').hidden = true;
    begin();
  } catch (e) { if (e.message !== 'stopped') throw e; }
}

async function begin() {
  const me = S;
  if (S.running) return;
  S.running = true; S.began = performance.now(); S.coach = S.demoAuto ? null : settings.marking && (S.kind === 'practice' || !settings.coached) ? 'try' : null; status();
  if (S.demoAuto) window.desktop.mark?.('talking');
  try { await S.source.start(); } catch (e) {
    if (S !== me) return;
    banner({ 'mic-blocked': 'The microphone is blocked. Allow it in your system privacy settings, then start again.', 'model-missing': 'The speech model is missing. Press End, then download it on the first screen.' }[e.code] || 'This could not be started. Press End and try again.');
  }
}

function addLine(id, text, start, you = false) {
  const line = S.keeper.addLine({ id, text, start, canBeOwn: S.kind === 'mic', own: you });
  if (S.sense?.simulated && S.chat && S.kind === 'practice') S.sense.talking = you;
  const li = el('li', { className: 'line' });
  const own = el('button', { type: 'button', className: 'own', textContent: 'You (probably)', title: 'Wrong person? Press to correct it.', hidden: true, onclick: () => { S.keeper.toggleOwn(id); paint(); } });
  const span = el('span', { textContent: text });
  const star = el('button', { type: 'button', className: 'star', textContent: '★', ariaLabel: 'Bookmark this line', ariaPressed: 'false', onclick: () => { S.keeper.toggleBookmark(id); paint(); } });
  li.append(own, span, star); $('lines').append(li);
  S.nodes.set(id, { li, own, span, star, line });
  paint(); follow();
}
function changeLine(id, text, end) {
  S.keeper.updateLine(id, { text, end: end ?? undefined, at: performance.now() });
  const n = S.nodes.get(id);
  if (n.span.textContent !== text) { n.span.textContent = text; showNow(); follow(); }
}

function lookAway(at, reason) {
  S.keeper.goAway(at, reason, performance.now()); paint(); status();
}
function lookBack(at) {
  const ep = S.keeper.comeBack(at);
  S.manual = false;
  if (ep) { S.follow = 'missed'; const n = S.chat ? `${they()} said ${plural(S.keeper.linesOf(ep.id).length, 'line')} ${whileAway(ep.reason)}.` : `You missed ${plural(S.keeper.linesOf(ep.id).length, 'line')} ${REASONS[ep.reason]}.`; say(n); speak(n, voiceOk()); paint(); scrollToMissed(); }
  else { paint(); follow(); }
  status();
}

function toggleManual() {
  if (!S?.running) return;
  clearBanner('camera');
  const t = performance.now();
  if (S.keeper.away) { S.tracker?.recentre(); lookBack(t); }
  else { S.manual = true; lookAway(t, 'manual'); }
}
// With the camera on, pressing Space to go away is ended by looking back,
// or by pressing Space again, whichever comes first.
function manualWatch(t) {
  if (!S.manual || !S.tracker || !S.keeper.away) return;
  if (S.tracker.away) S.manualSawAway = true;
  else if (S.manualSawAway) { S.manualSawAway = false; lookBack(t); }
}

function bookmark(bySmile = false) {
  // Right after a smile bookmark, B takes back that same line.
  const undo = !bySmile && S?.smiled && performance.now() - S.smiled.at < 3500 ? S.smiled.line : null;
  const line = undo || S?.keeper.reading() || S?.keeper.current();
  if (!line) return;
  if (bySmile && line.bookmarked) return;
  S.keeper.toggleBookmark(line.id); paint();
  S.smiled = bySmile ? { line, at: performance.now() } : null;
  const text = line.bookmarked ? `Bookmarked${bySmile ? ' because you smiled. Press B to undo' : ''}.` : 'Bookmark removed.';
  banner(text, 'mark'); say(text); setTimeout(() => clearBanner('mark'), 3500);
}

/** Bring the page in line with what the keeper knows. */
function paint() {
  const k = S.keeper, missed = k.missedLeft(), first = new Map();
  for (const l of k.lines) if (l.episode && !l.own && !first.has(l.episode)) first.set(l.episode, l.id);
  let before = null; // the line above, so one person's words join into one shape
  for (const [id, n] of S.nodes) {
    const l = n.line, li = n.li;
    const state = l.state === 'missed' ? 'missed' : 'plain';
    if (li.dataset.state !== state) li.dataset.state = state;
    li.toggleAttribute('data-missed', !!l.episode && !l.own); li.toggleAttribute('data-own', l.own); li.toggleAttribute('data-read', !!l.episode && !l.own && l.state === 'read');
    if (l.state === 'missed') li.style.setProperty('--p', calm.matches ? 0 : (l.seen / l.need).toFixed(2));
    if (S.chat) {
      const joins = !!before && before.own === l.own && (l.own || before.episode === l.episode);
      li.toggleAttribute('data-join', joins); n.own.hidden = joins;
      const name = l.own ? 'You' : they(); if (n.own.textContent !== name) n.own.textContent = name;
      before = l;
    } else n.own.hidden = !l.own;
    if (n.star.ariaPressed !== String(l.bookmarked)) n.star.ariaPressed = String(l.bookmarked);
    const isFirst = first.get(l.episode) === id;
    let box = S.boxes.get(l.episode);
    if (isFirst) {
      const ep = k.episodes.find((e) => e.id === l.episode);
      if (!box) { box = el('li', { className: 'box' }, el('b', { textContent: S.chat ? `Meanwhile, ${S.who || 'they'} said` : 'Meanwhile…' }), el('span')); S.boxes.set(l.episode, box); }
      if (box.nextSibling !== li) $('lines').insertBefore(box, li);
      const all = k.linesOf(ep.id), left = all.filter((x) => x.state === 'missed').length;
      const text = ep === k.away ? `${plural(all.length, 'line')} so far`
        : left ? `${plural(all.length, 'line')} in ${secs(ep.to - ep.from)}${S.chat ? '' : `, ${whileAway(ep.reason)}`}` : `caught up on ${plural(all.length, 'line')}`;
      if (box.lastChild.textContent !== text) box.lastChild.textContent = text;
      box.toggleAttribute('data-done', !left && ep !== k.away);
    }
  }
  for (const [ep, box] of S.boxes) if (!first.has(ep)) { box.remove(); S.boxes.delete(ep); }
  showNow(); showAsked();
  const n = missed.length, back = !k.away;
  $('left').hidden = !n; $('left').textContent = k.away ? `${plural(n, 'line')} ${S.chat ? 'kept' : 'so far'}` : `${plural(n, S.chat ? 'line' : 'missed line')} ${S.chat ? 'to catch up on' : 'left'}`;
  $('b-read').hidden = !(n && back); $('b-jump').hidden = !(n && back && S.follow !== 'missed');
}

/** A question is the one thing that cannot wait, because someone is waiting for you. */
function showAsked() {
  const q = S.chat ? S.keeper.openQuestion() : null, text = q ? q.text : '';
  $('asked').hidden = !q;
  if (q && $('asked').lastChild.textContent !== text) { $('asked').firstChild.textContent = `${they()} asked you`; $('asked').lastChild.textContent = text; }
}

/** The newest words, always in view, so catching up never hides what is being said. */
function showNow() {
  const caughtUp = S.follow === 'live' && !S.keeper.away, text = caughtUp ? 'You are up to date.' : S.keeper.current()?.text ?? '';
  if ($('now').textContent !== text) $('now').textContent = text;
  $('now').toggleAttribute('data-quiet', caughtUp);
}

// ---- scrolling ----
const pane = $('scroll');
let ourScroll = 0;
function scrollTo(top) { ourScroll = performance.now(); pane.scrollTo({ top, behavior: calm.matches ? 'instant' : 'smooth' }); }
function scrollToMissed() {
  const l = S.keeper.missedLeft()[0];
  if (!l) return;
  S.follow = 'missed';
  const box = S.boxes.get(l.episode), node = S.nodes.get(l.id).li;
  const top = box && box.nextSibling === node ? box : node;
  scrollTo(top.offsetTop - pane.offsetTop - 12); paint();
}
function follow() {
  if (S.follow === 'live' || S.keeper.away) { if (S.follow !== 'free') pane.scrollTop = pane.scrollHeight; return; }
  if (S.follow !== 'missed') return;
  const l = S.keeper.missedLeft()[0];
  if (!l) { S.follow = 'live'; scrollTo(pane.scrollHeight); return; }
  // Keep the line being read in the upper part of the pane.
  const li = S.nodes.get(l.id).li, y = li.offsetTop - pane.offsetTop - pane.scrollTop;
  if ((y > pane.clientHeight * 0.55 || y < 0) && performance.now() - ourScroll > 700) scrollTo(li.offsetTop - pane.offsetTop - 70);
}
const letGo = () => { if (S && S.follow !== 'free') { S.follow = 'free'; paint(); } };
pane.addEventListener('wheel', (e) => { if (e.deltaY < 0) letGo(); }, { passive: true });
pane.addEventListener('pointerdown', (e) => { if (e.target === pane) letGo(); });
pane.addEventListener('scroll', () => {
  if (S?.follow === 'free' && !S.keeper.missedLeft().length && pane.scrollHeight - pane.scrollTop - pane.clientHeight < 24) S.follow = 'live';
});
$('b-jump').onclick = () => scrollToMissed();
$('b-read').onclick = () => skipToNow();
function skipToNow() { S.keeper.markAllRead(); S.follow = 'live'; paint(); follow(); say('Caught up.'); }

// ---- first-time tips: do it once, with words that follow what you do ----
function coach(t) {
  const k = S.keeper, missed = k.missedLeft().length;
  if (S.coach === 'try' && k.away) S.coach = 'away';
  else if (S.coach === 'away' && !k.away) S.coach = missed ? 'read' : 'try';
  else if (S.coach === 'read' && k.away) S.coach = 'away';
  else if (S.coach === 'read' && !missed) { S.coach = 'done'; S.coachUntil = S.demo ? Infinity : t + 8000; settings.coached = true; applySettings(); }
  else if (S.coach === 'done' && t > S.coachUntil) S.coach = null;
  const how = {
    camera: S.chat ? [`Go on, look at ${S.kind === 'practice' ? 'where Sam would sit' : them()}. Read this screen whenever you like.`, `Take your time with ${them()}. I'm holding on to the words.`] : ['Your turn. Look down at your desk, count to five, then look back here.', "I'm keeping your place. Look back when you are ready."],
    simulated: S.chat ? [`Press "Look at ${them()}" on the left and wait a few seconds.`, 'I\'m holding on to the words. Now press "Look at the screen".'] : ['Your turn. Press "Look down" on the left and wait five seconds.', 'The captions keep going. Now press "Look at captions".'],
    keyboard: S.chat ? [`Press the Space bar or the dark button, then look at ${them()} for a while.`, `Take your time with ${them()}. Press Space or the button when you are back.`] : ['Your turn. Press the Space bar or the black button. Then look down and count to five.', "I'm keeping your place. Press Space or the button when you are back."],
  }[S.sensor];
  const text = { try: how[0], away: how[1], read: S.chat ? `Here is what ${S.who || 'they'} said. Striped lines are new to you. Each gets a tick once you have had time to read it.` : 'You missed the striped lines. Read them now. Each one gets a tick.', done: S.demo ? "That's all there is to it. Now set it up for yourself." : S.chat ? `That's all there is to it. Look at ${them()} as much as you like.` : "That's all there is to it. Look away whenever you like." }[S.coach] || '';
  const [who, bubble, button] = $('coach').children;
  if (bubble.textContent !== text) { bubble.firstChild.textContent = text; if (S.coach) who.firstChild.dataset.mood = S.coach; }
  $('coach').hidden = !text;
  button.textContent = S.demo && S.coach === 'done' ? 'Set it up' : 'Hide tips';
  // In live microphone mode a spoken tip would end up in the captions.
  if (!S.keeper.away || !voiceOk()) speak(text, voiceOk());
  const manual = S.sensor === 'keyboard' && S.running;
  $('b-away').hidden = !manual;
  if (manual) $('b-away').textContent = k.away ? "I'm back" : S.chat ? `I'm looking at ${them()}` : "I'm looking away";
}
$('b-away').onclick = () => toggleManual();
$('b-help').onclick = () => $('help').showModal();
$('b-coach').onclick = async () => {
  if (S.demo && S.coach === 'done') { await end(); $('summary').querySelector('.primary').click(); $('home').scrollTop = document.querySelector('.ready').offsetTop - 20; return; }
  S.coach = null; settings.coached = true; applySettings();
};

// ---- status, banner ----
function status() {
  const away = !!S.keeper.away, node = $('status');
  let state = 'off', text = 'Space bar only';
  if (S.sensor === 'keyboard') { if (away) [state, text] = ['away', 'Away. Press Space when you are back']; }
  else {
    const what = S.sensor === 'simulated' ? 'Simulated face' : 'Camera on';
    if (!settings.marking) text = `${what}, marking off`;
    else if (S.unsure) text = `${what}, paused`;
    else if (away || S.tracker?.away) [state, text] = ['away', 'Away. Keeping your place'];
    else if (S.running && S.tracker?.withInterpreter) [state, text] = ['watching', 'Watching your interpreter'];
    else if (S.running) [state, text] = ['watching', `${what}, watching`];
    else text = what;
  }
  if (S.chat && S.running && settings.marking && !S.unsure) {
    if (state === 'away') text = !S.keeper.away || ['side', 'manual'].includes(S.keeper.away.reason) ? `You're with ${them()}. Keeping the words` : 'Keeping the words for you';
    else if (state === 'watching') text = 'Reading along';
    else text = `Press Space, then look at ${them()}`;
  }
  $('session').toggleAttribute('data-away', !!S.keeper.away);
  if (node.dataset.state !== state) node.dataset.state = state;
  if (node.lastChild.textContent !== text) node.lastChild.textContent = text;
}
let bannerKind = null;
function banner(text, kind = 'note') { bannerKind = text ? kind : null; $('banner').hidden = !text; if ($('banner').textContent !== text) $('banner').textContent = text; }
function clearBanner(kind) { if (bannerKind === kind) banner(''); }

// ---- tell people when the camera loses them for a while ----
function framing(t) {
  if (!S.sense || !S.running) return;
  const poor = !S.tracker?.withInterpreter && !(S.rate.length >= 5 && t - S.rate.at(-1) < 700) || S.code === 16 || S.code === 1;
  if (poor) S.poorSince ??= t; else S.poorSince = null;
  if (S.poorSince !== null && t - S.poorSince > 10000) banner(`The camera has not seen you clearly for a while. If you are looking at the screen, ${S.code === 16 ? 'sit up a little or tilt the screen back' : 'check the light and that your face is in view'}. Lines are being kept as missed until it sees you.`, 'framing');
  else if (S.poorSince === null) clearBanner('framing');
}

// ---- the loop ----
let looping = false, lastDraw = 0;
function loop() {
  if (looping) return;
  looping = true;
  const run = () => {
    if (!S) { looping = false; return; }
    const t = performance.now();
    S.source?.tick();
    if (S.chat && S.kind === 'practice') { const l = S.keeper.current(); $('stage').toggleAttribute('data-talking', !!l && !l.own && l.end === null); }
    if (S.demoAuto && S.sense?.set && S.running && S.source) {
      setPose(S.source.look === 'them' ? 'side' : 'captions');
      if (S.sense.simulated) S.sense.talking = !!S.source.youTalking;
    }
    if (S.tracker) act(S.tracker.check(t));
    manualWatch(t);
    // A blink on the way can hide where you were heading. Once you are clearly facing them, say so.
    if (S.chat && S.keeper.away && S.tracker?.verdict?.reason === 'side') S.keeper.setReason('side');
    framing(t);
    S.keeper.elsewhere = !!S.tracker?.withInterpreter;
    if (S.running) { S.keeper.tick(t); paint(); if (S.follow === 'missed') follow(); }
    coach(t);
    status();
    if (t - lastDraw > 60) { lastDraw = t; drawFace(t); }
    setTimeout(run, 50);
  };
  run();
}

const ctx = $('face').getContext('2d');
function drawFace(t) {
  if (!S.sense) return;
  const c = ctx.canvas, fresh = S.rate.length && t - S.rate.at(-1) < 700;
  ctx.fillStyle = '#10151f'; ctx.fillRect(0, 0, c.width, c.height);
  if (fresh && S.points) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of S.points) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const k = 0.86 * Math.min(c.width / (x1 - x0), c.height / (y1 - y0)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    ctx.fillStyle = S.tracker?.away ? getComputedStyle(document.documentElement).getPropertyValue('--box') : '#fff';
    // Mirrored, so it moves the way you expect.
    for (const p of S.points) ctx.fillRect(c.width / 2 - (p.x - cx) * k - 1, c.height / 2 + (p.y - cy) * k - 1, 2, 2);
  } else { ctx.fillStyle = '#fff'; ctx.font = '700 18px Lexend'; ctx.textAlign = 'center'; ctx.fillText('No face in view', c.width / 2, c.height / 2); }
  const v = S.tracker?.verdict;
  $('m-toward').value = !fresh ? 1 : v ? Math.min(1, Math.max(0, v.toward ?? 1)) : 0;
  $('m-open').value = fresh && v ? Math.min(1, v.openness ?? 0) : 0;
  $('m-talk').textContent = S.talking ? 'Yes' : 'No';
  $('m-rate').textContent = `${fresh ? S.rate.length : 0} a second`;
  $('m-pos').textContent = !fresh ? 'Not in view' : S.code && CODE_HINTS[S.code] ? CODE_HINTS[S.code] : 'Good';
}

// ================= keys =================
document.addEventListener('keydown', (e) => {
  if (!S || $('session').hidden || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
  const onControl = e.target.closest?.('button, input, select'), checking = !$('check').hidden;
  if (e.key === 'Escape') { if (!$('settings').hidden) { toggleSettings(false); return; } stopCamera(); return; }
  if (e.key === '?') { $('help').showModal(); return; }
  if (checking || onControl) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); if (!e.repeat) toggleManual(); }
  else if (k === 'j') scrollToMissed();
  else if (k === 'enter') { if (S.keeper.missedLeft().length && !S.keeper.away) skipToNow(); }
  else if (k === 'b') bookmark();
  else if (['arrowup', 'pageup', 'home'].includes(k)) letGo();
});
// After a mouse click, give the keyboard back, so Space marks your place
// instead of pressing the same button again.
document.addEventListener('click', (e) => { const b = e.target.closest?.('#session button'); if (b && e.detail > 0 && $('check').hidden) b.blur(); });

// ================= settings =================
function toggleSettings(on = $('settings').hidden) { $('settings').hidden = !on; $('b-settings').ariaExpanded = String(on); if (on) $('settings').querySelector('input').focus(); }
$('b-settings').onclick = () => toggleSettings();
(function buildSettings() {
  const range = (label, key, min, max, stepBy, unit) => {
    const out = el('small', { textContent: `${settings[key]} ${unit}` });
    return el('label', {}, label, el('input', { type: 'range', min, max, step: stepBy, value: settings[key], oninput: (e) => { settings[key] = +e.target.value; out.textContent = `${settings[key]} ${unit}`; applySettings(); } }), out);
  };
  const tick = (label, note, key) => el('label', { className: 'tick' }, el('input', { type: 'checkbox', checked: settings[key], onchange: (e) => {
    settings[key] = e.target.checked; applySettings();
    if (key === 'marking' && !settings.marking && S?.keeper.away) lookBack(performance.now());
  } }), el('span', { textContent: label }), el('small', { textContent: note }));
  const theme = el('select', { onchange: (e) => { settings.theme = e.target.value; applySettings(); } }, ...[['light', 'Light'], ['dark', 'Dark'], ['contrast', 'High contrast']].map(([value, textContent]) => el('option', { value, textContent, selected: settings.theme === value })));
  const highlight = el('select', { onchange: (e) => { settings.highlight = e.target.value; applySettings(); } }, ...[['yellow', 'Yellow'], ['blue', 'Blue'], ['plain', 'No colour, stripes only']].map(([value, textContent]) => el('option', { value, textContent, selected: settings.highlight === value })));
  $('settings').append(el('h2', { textContent: 'Settings' }), range('Caption size', 'size', 18, 48, 1, 'pixels'), range('Your reading speed', 'wpm', 100, 400, 10, 'words a minute'),
    el('label', {}, 'Colours', theme), el('label', {}, 'Highlight for missed lines', highlight), tick('Read tips aloud', 'Uses a voice on this computer. Off in live microphone mode.', 'voice'), tick('Mark missed lines', 'Turn off to compare with ordinary captions.', 'marking'),
    tick('Smile to bookmark', 'Hold a smile for one second. A joke may set it off.', 'smile'),
    el('button', { type: 'button', onclick: () => { toggleSettings(false); $('help').showModal(); } }, 'Keys ', el('kbd', { textContent: '?' })));
}());

// ================= ending =================
$('b-end').onclick = () => end();
async function end() {
  const me = S, k = S.keeper;
  if (k.away) k.comeBack(performance.now());
  const sense = S.sense; S.sense = null; S.tracker = null; S.stopCheck?.(); S.source.stop();
  flash(false); $('check').hidden = true; toggleSettings(false);
  S = null; speak('', false); show('summary'); summary(me);
  await sense?.stop();
}
function summary(s) {
  const k = s.keeper, origin = s.began ?? 0, at = (t) => { const x = Math.max(0, Math.floor((t - origin) / 1000)); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };
  const root = $('summary'), marks = k.lines.filter((l) => l.bookmarked), saved = el('p', { role: 'status' });
  const save = (name, text) => async () => { if (await window.desktop.save(name, text)) saved.textContent = 'Saved.'; };
  const forget = () => { k.clear(); s.nodes.clear(); $('lines').replaceChildren(); root.replaceChildren(); document.querySelectorAll('#stage video').forEach((v) => URL.revokeObjectURL(v.src)); $('stage').replaceChildren(); show('home'); };
  const unread = k.missedLeft().length;
  root.replaceChildren(el('h1', { textContent: s.chat ? (s.who ? `Your chat with ${s.who}` : 'Your conversation') : 'That session' }),
    el('p', { textContent: s.chat ? (!k.lines.length ? 'No words were heard.' : unread ? `There ${unread === 1 ? 'is' : 'are'} ${plural(unread, 'line')} you have not read yet.` : 'You caught up on everything.') : k.episodes.length ? `You looked away ${k.episodes.length === 1 ? 'once' : `${k.episodes.length} times`} while someone was talking.${unread ? ` ${plural(unread, 'line')} still unread.` : ' You caught up on everything.'}` : k.lines.length ? 'You did not miss any lines.' : 'There were no captions.' }));
  if (marks.length) root.append(el('h2', { textContent: 'Bookmarked' }), el('div', { className: 'panel' }, ...marks.flatMap((l) => [el('p', { className: 'when', textContent: at(l.start) }), el('p', { textContent: l.text })])));
  if (k.episodes.length) root.append(el('h2', { textContent: s.chat ? `Meanwhile, ${s.who || 'they'} said` : 'What was said meanwhile' }), ...k.episodes.map((ep) => el('div', { className: 'panel' },
    el('p', { className: 'when', textContent: `${at(ep.from)}, ${secs(ep.to - ep.from)}${s.chat ? '' : `, ${whileAway(ep.reason, s)}`}` }), el('p', { textContent: k.linesOf(ep.id).map((l) => l.text).join(' ') }))));
  root.append(el('h2', { textContent: 'Keep or forget' }), el('p', { textContent: 'Nothing has been saved. Saving puts the words in a file you choose, without any record of when you looked away.' }),
    el('div', { className: 'actions' }, ...(k.lines.length ? [el('button', { type: 'button', textContent: 'Save as text', onclick: save('captions.txt', toText(k.lines, origin)) }), el('button', { type: 'button', textContent: 'Save as captions (.vtt)', onclick: save('captions.vtt', toVtt(k.lines, origin)) })] : []),
      el('button', { type: 'button', className: 'primary', textContent: 'Forget this session', onclick: forget })), saved);
  root.scrollTop = 0;
}

applySettings();
window.__meanwhile = { get session() { return S; } }; // read-only peek for the end-to-end test
