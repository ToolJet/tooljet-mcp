// Installs what the app test runner loads from app-test-runtime/ (jsdom, esbuild, Testing Library) into
// <dir>/node_modules with `npm ci`, from app-test-runtime/package-lock.json, so every package down the tree is the
// locked version. Images that ship app-test-runtime/ next to the bundle (ToolJet EE, the build service's microVM) run
// this so the runner resolves them from there.
//
//   node scripts/install-app-test-runtime.mjs [dir]     (default: app-test-runtime)
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'app-test-runtime');
const target = resolve(process.argv[2] ?? source);

if (target !== source) {
  mkdirSync(target, { recursive: true });
  for (const file of ['package.json', 'package-lock.json']) copyFileSync(resolve(source, file), resolve(target, file));
}

// React comes from each app's own install, so peers are not installed here.
execFileSync(
  'npm',
  ['ci', '--prefix', target, '--omit=dev', '--legacy-peer-deps', '--ignore-scripts', '--no-audit', '--no-fund'],
  { stdio: 'inherit' }
);
console.log(`✓ app test runtime packages in ${target}/node_modules, from app-test-runtime/package-lock.json`);
