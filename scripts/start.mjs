import { spawn } from 'node:child_process';
import electron from 'electron';
import { buildApp, root } from './build.mjs';
await buildApp();
const child = spawn(electron, [root, ...process.argv.slice(2)], { stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));
