import { spawn } from 'node:child_process';
import electron from 'electron';
import { buildApp, root } from './build.mjs';
await buildApp();
const child = spawn(electron, [root, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, ELECTRON_ENABLE_LOGGING: '1' } });
child.on('exit', (code) => process.exit(code ?? 0));
