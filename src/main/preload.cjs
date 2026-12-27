require('@smartspectra/node-sdk/preload');
const { contextBridge, ipcRenderer, webFrame } = require('electron');
let onAsr = null, onProgress = null;
ipcRenderer.on('language-progress', (_e, p) => { if (onProgress) onProgress(p); });
ipcRenderer.on('asr', (_e, m) => { if (onAsr) onAsr(m); });
contextBridge.exposeInMainWorld('desktop', {
  info: () => ipcRenderer.invoke('info'),
  askMedia: (kind) => ipcRenderer.invoke('ask-media', kind),
  openKeyPage: () => ipcRenderer.invoke('open-key-page'),
  save: (name, text) => ipcRenderer.invoke('save', { name, text }),
  startSpeech: (lang) => ipcRenderer.invoke('asr-start', lang),
  getLanguage: (lang) => ipcRenderer.invoke('get-language', lang),
  onLanguageProgress: (fn) => { onProgress = fn; },
  stopSpeech: () => ipcRenderer.invoke('asr-stop'),
  sendAudio: (id, samples) => ipcRenderer.send('asr-audio', { id, samples }),
  zoom: (f) => webFrame.setZoomFactor(Math.min(2, Math.max(1, Number(f) || 1))),
  onSpeech: (fn) => { onAsr = fn; },
  demo: process.argv.includes('--meanwhile-demo'),
  mark: (name) => ipcRenderer.send('demo-mark', String(name)),
});
