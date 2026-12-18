import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const tscBin = path.resolve('node_modules/typescript/bin/tsc');

fs.mkdirSync('dist/cjs', { recursive: true });
fs.writeFileSync('dist/cjs/package.json', JSON.stringify({ type: 'commonjs' }, null, 2));

const watchers = [
  spawn(process.execPath, [tscBin, '-p', 'tsconfig.esm.json', '--watch', '--preserveWatchOutput'], {
    stdio: 'inherit',
  }),
  spawn(process.execPath, [tscBin, '-p', 'tsconfig.cjs.json', '--watch', '--preserveWatchOutput'], {
    stdio: 'inherit',
  }),
];

const shutdown = () => {
  for (const proc of watchers) {
    proc.kill();
  }

  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
