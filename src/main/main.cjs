const { app, BrowserWindow, ipcMain, dialog, session, shell, systemPreferences, utilityProcess } = require('electron');
const { bindSmartSpectraIpc } = require('@smartspectra/node-sdk/main');
const fs = require('fs');
const path = require('path');
const models = require('./models.cjs');

const root = path.join(__dirname, '..', '..');
const modelsDir = path.join(root, 'models');

// Read the API key from the environment or a local .env file. It is never logged.
function readApiKey() {
  if (process.env.SMARTSPECTRA_API_KEY) return process.env.SMARTSPECTRA_API_KEY.trim();
  try {
    const m = fs.readFileSync(path.join(root, '.env'), 'utf8').match(/^\s*SMARTSPECTRA_API_KEY\s*=\s*(.*)$/m);
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
  } catch { return ''; }
}

// Chromium would otherwise fetch updates and a spelling dictionary from Google.
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const demoMode = process.argv.includes('--demo');

let win = null, asr = null;
const stopAsr = () => { if (asr) { asr.kill(); asr = null; } };

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 840, minWidth: 820, minHeight: 600, backgroundColor: '#E6EAF0', title: 'Meanwhile',
    webPreferences: { preload: path.join(root, 'dist', 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false, additionalArguments: demoMode ? ['--meanwhile-demo'] : [] },
  });
  win.setMenuBarVisibility(false);
  bindSmartSpectraIpc(win);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('render-process-gone', stopAsr);
  win.on('closed', () => { stopAsr(); win = null; });
  win.loadFile(path.join(root, 'dist', 'index.html'));
}

app.whenReady().then(() => {
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setSpellCheckerDictionaryDownloadURL('file:///none/'); // never fetch a dictionary
  // Only our own page may use the camera or microphone, and only after it asks.
  const ours = (url) => typeof url === 'string' && url.startsWith('file://');
  session.defaultSession.setPermissionRequestHandler((wc, permission, done, details) => done(permission === 'media' && ours(details.requestingUrl || wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => permission === 'media' && ours(origin));
  createWindow();
  app.on('activate', () => { if (!win) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

ipcMain.handle('info', () => ({ apiKey: readApiKey(), languages: models.list(modelsDir) }));
ipcMain.handle('get-language', async (e, lang) => {
  try { await models.download(modelsDir, lang, (p) => { if (!e.sender.isDestroyed()) e.sender.send('language-progress', p); }); return { ok: true }; }
  catch (err) { return { ok: false, message: err.cause ? 'The download could not start.' : err.message }; }
});
ipcMain.handle('ask-media', async (_e, kind) => {
  if (process.platform !== 'darwin' || !['camera', 'microphone'].includes(kind)) return true;
  return systemPreferences.askForMediaAccess(kind);
});
ipcMain.handle('open-key-page', () => shell.openExternal('https://physiology.presagetech.com/auth/login'));

ipcMain.handle('save', async (_e, { name, text }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.basename(String(name)) });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, String(text), 'utf8');
  return true;
});

ipcMain.handle('asr-start', (_e, lang) => new Promise((resolve) => {
  stopAsr();
  const child = asr = utilityProcess.fork(path.join(__dirname, 'asr.cjs'), [], { serviceName: 'Meanwhile speech recognition' });
  let settled = false;
  const settle = (v) => { if (!settled) { settled = true; resolve(v); } };
  child.on('message', (m) => {
    if (m.kind === 'ready') settle({ ok: true });
    else if (m.kind === 'error' && !settled) settle({ ok: false, code: m.code, message: m.message });
    else if (win) win.webContents.send('asr', m);
  });
  child.on('exit', () => {
    settle({ ok: false, code: 'speech-failed' });
    if (asr === child) { asr = null; if (win) win.webContents.send('asr', { kind: 'error', code: 'speech-stopped' }); }
  });
  child.postMessage({ kind: 'start', modelsDir, lang });
}));
ipcMain.on('asr-audio', (_e, { id, samples }) => { if (asr) asr.postMessage({ kind: 'audio', id, samples }); });
ipcMain.handle('asr-stop', () => { stopAsr(); });
ipcMain.on('demo-mark', (_e, name) => { if (demoMode) console.log(`MARK ${name}`); });
