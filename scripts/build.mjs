import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export async function buildApp() {
  const out = join(root, 'dist');
  rmSync(out, { recursive: true, force: true }); mkdirSync(out);
  await build({ entryPoints: [join(root, 'src/renderer/app.js')], outfile: join(out, 'app.js'), bundle: true, format: 'iife', platform: 'browser', target: 'chrome130', logLevel: 'warning' });
  await build({ entryPoints: [join(root, 'src/main/preload.cjs')], outfile: join(out, 'preload.cjs'), bundle: true, format: 'cjs', platform: 'node', external: ['electron'], logLevel: 'warning' });
  for (const f of ['index.html', 'style.css', 'mic-worklet.js']) cpSync(join(root, 'src/renderer', f), join(out, f));
  cpSync(join(root, 'src/renderer/audio'), join(out, 'audio'), { recursive: true });
  cpSync(join(root, 'src/renderer/camera'), join(out, 'camera'), { recursive: true });
  const fonts = join(root, 'node_modules/@fontsource/lexend/files');
  for (const w of ['400', '600', '700']) cpSync(join(fonts, `lexend-latin-${w}-normal.woff2`), join(out, `font-${w}.woff2`));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildApp();
