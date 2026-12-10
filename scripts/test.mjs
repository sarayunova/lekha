import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dirname, '..');

function findSpecFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist_electron' ||
      entry.name === '.git'
    ) {
      continue;
    }

    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      findSpecFiles(fullPath, out);
    } else if (entry.isFile() && entry.name.endsWith('.spec.ts')) {
      out.push(fullPath);
    }
  }
  return out;
}

const args = process.argv.slice(2);
const specs = args.length
  ? args.map((p) => path.resolve(root, p))
  : findSpecFiles(root);

const electronPath = require('electron');
const tapeBin = path.join(root, 'node_modules', 'tape', 'bin', 'tape');
const tapSpecBin = path.join(root, 'node_modules', 'tap-spec', 'bin', 'cmd.js');

const testEnv = {
  ...process.env,
  ELECTRON_RUN_AS_NODE: 'true',
  IS_TEST: 'true',
  TS_NODE_COMPILER_OPTIONS: '{"module":"commonjs"}',
};

const tapeProc = spawn(
  electronPath,
  ['--require', 'ts-node/register', '--require', 'tsconfig-paths/register', tapeBin, ...specs],
  {
    cwd: root,
    env: testEnv,
    stdio: ['ignore', 'pipe', 'inherit'],
  }
);

const specProc = spawn(process.execPath, [tapSpecBin], {
  cwd: root,
  stdio: ['pipe', 'inherit', 'inherit'],
});

tapeProc.stdout.pipe(specProc.stdin);

tapeProc.on('exit', (code) => {
  if (code !== 0) {
    process.exitCode = code ?? 1;
  }
  specProc.stdin.end();
});

specProc.on('exit', (code) => {
  process.exit(process.exitCode || code || 0);
});
