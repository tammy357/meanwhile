// Runs speech recognition in its own process, on this computer only.
// Audio arrives in memory, is turned into text, and is dropped.
const { files, isReady } = require('./models.cjs');

function createRecognizer(modelsDir, lang) {
  if (!isReady(modelsDir, lang)) throw Object.assign(new Error('model-missing'), { code: 'model-missing' });
  const { tokens, ...transducer } = files(modelsDir, lang);
  const sherpa = require('sherpa-onnx-node');
  return new sherpa.OnlineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: { transducer, tokens, numThreads: 2, provider: 'cpu', debug: 0 },
    decodingMethod: 'greedy_search',
    enableEndpoint: true, rule1MinTrailingSilence: 2.4, rule2MinTrailingSilence: 1.0, rule3MinUtteranceLength: 60,
  });
}

/** Feed audio, get { segment, text, final } whenever the text changes. */
class Listener {
  constructor(modelsDir, onText, lang = 'en') {
    this.rec = createRecognizer(modelsDir, lang);
    this.stream = this.rec.createStream();
    this.onText = onText; this.segment = 0; this.last = '';
  }
  accept(samples) {
    this.stream.acceptWaveform({ samples, sampleRate: 16000 });
    while (this.rec.isReady(this.stream)) this.rec.decode(this.stream);
    const text = this.rec.getResult(this.stream).text.trim();
    const final = this.rec.isEndpoint(this.stream);
    if (text && (text !== this.last || final)) this.onText({ segment: this.segment, text, final });
    this.last = text;
    if (final) { this.rec.reset(this.stream); if (text) this.segment++; this.last = ''; }
  }
}
module.exports = { Listener };

if (process.parentPort) {
  let listener = null;
  process.parentPort.on('message', ({ data }) => {
    try {
      if (data.kind === 'start') {
        listener = new Listener(data.modelsDir, (r) => process.parentPort.postMessage({ kind: 'text', ...r }), data.lang);
        process.parentPort.postMessage({ kind: 'ready' });
      } else if (data.kind === 'audio' && listener) {
        listener.accept(new Float32Array(data.samples));
        process.parentPort.postMessage({ kind: 'heard', id: data.id });
      }
    } catch (e) {
      process.parentPort.postMessage({ kind: 'error', code: e.code || 'speech-failed', message: String(e.message || e) });
    }
  });
}
