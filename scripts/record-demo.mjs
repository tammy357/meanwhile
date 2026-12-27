// Records the auto demo and the voiceover, then writes MP4 files with sound.
// Usage: node scripts/record-demo.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOICEOVER, VOICEOVER_GAP } from '../src/core/voiceover.js';
import { DEMO_CHAT, planDemo } from '../src/core/demo-chat.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'demo');
const audioDir = join(root, 'src/renderer/audio');
mkdirSync(outDir, { recursive: true });

const run = (cmd, args, opts = {}) => new Promise((resolve, reject) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  p.stdout.on('data', (d) => { if (opts.echo) process.stdout.write(d); });
  p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} failed (${code})\n${err.slice(-2000)}`))));
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function findWindow() {
  for (let i = 0; i < 40; i++) {
    const ids = await new Promise((resolve) => {
      const p = spawn('xdotool', ['search', '--name', 'Meanwhile'], { env: { ...process.env, DISPLAY: process.env.DISPLAY || ':1' } });
      let out = '';
      p.stdout.on('data', (d) => { out += d; });
      p.on('exit', () => resolve(out.trim().split('\n').filter(Boolean)));
    });
    if (ids[0]) return ids[0];
    await sleep(250);
  }
  throw new Error('Meanwhile window did not appear');
}

async function recordChat() {
  const display = process.env.DISPLAY || ':1';
  const raw = join(outDir, 'chat-raw.mp4');
  const app = spawn(process.execPath, [join(root, 'scripts/start.mjs'), '--demo'], {
    cwd: root, env: { ...process.env, DISPLAY: display }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let marks = {};
  const t0 = Date.now();
  app.stdout.on('data', (d) => {
    process.stdout.write(d);
    for (const line of String(d).split('\n')) {
      const m = line.match(/^MARK (\w+)/);
      if (m) marks[m[1]] = Date.now();
    }
  });
  app.stderr.on('data', (d) => process.stderr.write(d));

  const wid = await findWindow();
  spawn('xdotool', ['windowmove', wid, '0', '0'], { env: { ...process.env, DISPLAY: display } });
  spawn('xdotool', ['windowsize', wid, '1400', '900'], { env: { ...process.env, DISPLAY: display } });
  spawn('xdotool', ['windowraise', wid], { env: { ...process.env, DISPLAY: display } });
  spawn('xdotool', ['mousemove', '1910', '1190'], { env: { ...process.env, DISPLAY: display } });
  await sleep(500);
  const geo = await new Promise((resolve) => {
    const p = spawn('xdotool', ['getwindowgeometry', '--shell', wid], { env: { ...process.env, DISPLAY: display } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('exit', () => resolve(Object.fromEntries(out.trim().split('\n').map((l) => l.split('=')))));
  });
  const width = Number(geo.WIDTH) || 1400, height = Number(geo.HEIGHT) || 900;
  const x = Number(geo.X) || 0, y = Number(geo.Y) || 0;
  const even = (n) => n - (n % 2);

  const rec = spawn('ffmpeg', ['-y', '-f', 'x11grab', '-framerate', '25', '-video_size', `${even(width)}x${even(height)}`, '-i', `${display}+${x},${y}`, '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', raw], { stdio: ['ignore', 'ignore', 'pipe'] });
  const recStart = Date.now();

  const deadline = Date.now() + 180000;
  while (!marks.done && Date.now() < deadline) await sleep(200);
  await sleep(1800);
  rec.kill('SIGINT');
  await new Promise((r) => rec.on('exit', r));
  app.kill('SIGTERM');
  await sleep(400);
  try { process.kill(app.pid, 'SIGKILL'); } catch { /* already gone */ }

  if (!marks.talking) throw new Error(`Demo never started talking. Marks: ${JSON.stringify(marks)}`);
  if (!existsSync(raw)) throw new Error('Screen recording missing');

  const plan = planDemo(DEMO_CHAT);
  const talkAt = Math.max(0, (marks.talking - recStart) / 1000);
  const inputs = ['-i', raw];
  const filters = [];
  const mix = ['[0:a]'];
  // silent base so amix has a timeline even before the first clip
  let n = 1;
  for (const cue of plan.cues) {
    if (!cue.file) continue;
    inputs.push('-i', join(audioDir, cue.file));
    const delay = Math.round((talkAt + cue.at / 1000) * 1000);
    filters.push(`[${n}:a]adelay=${delay}|${delay},aformat=sample_fmts=fltp:channel_layouts=stereo[a${n}]`);
    mix.push(`[a${n}]`);
    n++;
  }
  const mixed = join(outDir, 'meanwhile-chat-demo.mp4');
  if (n === 1) throw new Error('No demo audio clips');
  const clipLabels = [];
  for (let i = 1; i < n; i++) clipLabels.push(`[a${i}]`);
  filters.push(`anullsrc=r=44100:cl=stereo,atrim=0:${Math.ceil((Date.now() - t0) / 1000) + 1}[silent]`);
  filters.push(`[silent]${clipLabels.join('')}amix=inputs=${n}:dropout_transition=0:normalize=0[aout]`);
  await run('ffmpeg', ['-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', mixed]);
  return { mixed, talkAt, marks };
}

async function recordVoiceover() {
  const wavs = [];
  let t = 0.4;
  const parts = [];
  for (const [i, line] of VOICEOVER.entries()) {
    const src = join(audioDir, line.file);
    parts.push({ ...line, at: t });
    t += line.duration / 1000 + VOICEOVER_GAP / 1000;
    wavs.push(src);
  }
  const total = t + 0.6;
  const inputs = [];
  const filters = [];
  parts.forEach((p, i) => {
    inputs.push('-i', join(audioDir, p.file));
    const delay = Math.round(p.at * 1000);
    filters.push(`[${i + 1}:a]adelay=${delay}|${delay},aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`);
  });
  filters.push(`anullsrc=r=44100:cl=stereo,atrim=0:${total.toFixed(2)}[silent]`);
  filters.push(`[silent]${parts.map((_, i) => `[a${i}]`).join('')}amix=inputs=${parts.length + 1}:dropout_transition=0:normalize=0[aout]`);

  const font = existsSync('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf') ? '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf' : '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf';
  const draws = [
    `drawtext=fontfile=${font}:text='Meanwhile':fontsize=42:fontcolor=0x0a2e33:x=80:y=70`,
    `drawtext=fontfile=${font}:text='Look at the person, not the captions.':fontsize=28:fontcolor=0x40605f:x=80:y=130`,
  ];
  const wrap = (text, width = 38) => {
    const words = text.split(' '), rows = [];
    let row = '';
    for (const w of words) {
      if ((row + ' ' + w).trim().length > width) { rows.push(row); row = w; }
      else row = (row + ' ' + w).trim();
    }
    if (row) rows.push(row);
    return rows;
  };
  parts.forEach((p, i) => {
    const start = p.at.toFixed(2), end = (p.at + p.duration / 1000 + 0.35).toFixed(2);
    wrap(p.text).forEach((row, r) => {
      const safe = row.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/:/g, '\\:');
      draws.push(`drawtext=fontfile=${font}:text='${safe}':fontsize=36:fontcolor=0x0a2e33:x=80:y=${280 + r * 52}:enable='between(t,${start},${end})'`);
    });
    draws.push(`drawtext=fontfile=${font}:text='${i + 1} / ${parts.length}':fontsize=22:fontcolor=0x40605f:x=80:y=820:enable='between(t,${start},${end})'`);
  });

  const voice = join(outDir, 'meanwhile-voiceover.mp4');
  await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `color=c=0xc5e3da:s=1280x900:d=${total.toFixed(2)}`, ...inputs, '-filter_complex', `${filters.join(';')};[0:v]${draws.join(',')}[vout]`, '-map', '[vout]', '-map', '[aout]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest', voice]);
  writeFileSync(join(outDir, 'voiceover-lines.json'), JSON.stringify(parts, null, 2));
  return voice;
}

async function combine(chat, voice) {
  const combined = join(outDir, 'meanwhile-demo.mp4');
  await run('ffmpeg', ['-y', '-i', chat, '-i', voice, '-filter_complex', '[0:v]scale=1280:900:force_original_aspect_ratio=decrease,pad=1280:900:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25[v0];[1:v]scale=1280:900:force_original_aspect_ratio=decrease,pad=1280:900:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25[v1];[0:a]aformat=sample_fmts=fltp:channel_layouts=stereo[a0];[1:a]aformat=sample_fmts=fltp:channel_layouts=stereo[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]', '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', combined]);
  return combined;
}

const chat = await recordChat();
const voice = await recordVoiceover();
const combined = await combine(chat.mixed, voice);
console.log(JSON.stringify({ chat: chat.mixed, voice, combined, talkAt: chat.talkAt, marks: chat.marks }, null, 2));
