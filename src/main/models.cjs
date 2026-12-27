// The speech models: one per language, downloaded once, run on this computer.
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { spawn } = require('child_process');

const kroko = (l) => `sherpa-onnx-streaming-zipformer-${l}-kroko-2025-08-06`;
const MODELS = {
  en: { name: 'English', dir: kroko('en'), mb: 57, sha: 'c8676e5ff9ac2a85296e53ee0fd4d5fb1db6770e7a7647166eeafe349ade6834' },
  es: { name: 'Spanish', dir: kroko('es'), mb: 124, sha: '31b2230a95d23290b308b393da930015a4b2105cb3abb9367aed35f7fcf29cf1' },
  de: { name: 'German', dir: kroko('de'), mb: 58, sha: '9e27b783c20e67b0d0f13a258c1861fce199917c969d9176a438bee38df64962' },
  fr: { name: 'French', dir: kroko('fr'), mb: 57, sha: 'e6ffd3dc43725cd6c8137b05c739f15607d0df946b9b90eb141e10059efca024' },
  zh: { name: 'Mandarin Chinese', dir: 'sherpa-onnx-streaming-zipformer-zh-int8-2025-06-30', mb: 133, sha: '5a2832047ea1f97dd0dc595b816c230c4bafad65cfc0341fa57517cadc50afd0', int8: true },
};

function files(root, lang) {
  const m = MODELS[lang];
  if (!m) return null;
  const f = (n) => path.join(root, m.dir, n), q = m.int8 ? '.int8' : '';
  return { encoder: f(`encoder${q}.onnx`), decoder: f('decoder.onnx'), joiner: f(`joiner${q}.onnx`), tokens: f('tokens.txt') };
}
const isReady = (root, lang) => { const f = files(root, lang); return !!f && Object.values(f).every((p) => fs.existsSync(p)); };
const list = (root) => Object.entries(MODELS).map(([code, m]) => ({ code, name: m.name, mb: m.mb, ready: isReady(root, code) }));

async function download(root, lang, onProgress = () => {}) {
  const m = MODELS[lang];
  if (!m) throw new Error('Unknown language.');
  if (isReady(root, lang)) return;
  fs.mkdirSync(root, { recursive: true });
  const res = await fetch(`https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${m.dir}.tar.bz2`);
  if (!res.ok) throw new Error(`The download failed (${res.status}).`);
  const total = Number(res.headers.get('content-length')) || m.mb * 1e6, hash = createHash('sha256');
  const file = path.join(root, `${lang}.download`), out = fs.openSync(file, 'w');
  try {
    let got = 0;
    for await (const chunk of res.body) { fs.writeSync(out, chunk); hash.update(chunk); got += chunk.length; onProgress(Math.min(1, got / total)); }
  } catch (e) { fs.closeSync(out); fs.rmSync(file, { force: true }); throw new Error('The download was interrupted.'); }
  fs.closeSync(out);
  try {
    if (hash.digest('hex') !== m.sha) throw new Error('The download was damaged or changed, so it was deleted.');
    await new Promise((ok, no) => {
      const p = spawn('tar', ['-xjf', path.basename(file)], { cwd: root });
      p.on('error', () => no(new Error('Could not unpack it.'))); p.on('exit', (c) => (c === 0 ? ok() : no(new Error('Could not unpack it.'))));
    });
  } finally { fs.rmSync(file, { force: true }); }
}
module.exports = { MODELS, files, isReady, list, download };
