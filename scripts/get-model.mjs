// Downloads a speech model from the command line. The app can also do this itself.
// Usage: npm run get-model -- es   (en, es, de, fr or zh; English if left out)
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { MODELS, download } = createRequire(import.meta.url)('../src/main/models.cjs');
const lang = process.argv[2] || 'en';
if (!MODELS[lang]) { console.error(`Choose one of: ${Object.keys(MODELS).join(', ')}`); process.exit(1); }
console.log(`Getting the ${MODELS[lang].name} speech model (${MODELS[lang].mb} MB)...`);
try { await download(join(dirname(fileURLToPath(import.meta.url)), '..', 'models'), lang); console.log('Ready.'); }
catch (e) { console.error(`${e.message} Check your connection and try again.`); process.exit(1); }
