// Installs what the app test runner loads from app-test-runtime/ (jsdom, esbuild, Testing Library) into
// <dir>/node_modules, at the versions in package-lock.json. Images that ship app-test-runtime/ next to the bundle
// (ToolJet EE, the build service's microVM) run this so the runner resolves them from there.
//
//   node scripts/install-app-test-runtime.mjs [dir]     (default: app-test-runtime)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(process.argv[2] ?? resolve(root, 'app-test-runtime'));
const PACKAGES = ['jsdom', 'esbuild', '@testing-library/dom', '@testing-library/react', '@testing-library/user-event'];

const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'));
const specs = PACKAGES.map((name) => {
  const version = lock.packages?.[`node_modules/${name}`]?.version;
  if (!version) throw new Error(`install-app-test-runtime: ${name} is not in package-lock.json`);
  return `${name}@${version}`;
});

// React comes from each app's own install, so peers are not installed here.
execFileSync(
  'npm',
  ['install', '--prefix', target, '--no-save', '--no-package-lock', '--omit=dev', '--legacy-peer-deps', '--no-audit', '--no-fund', ...specs],
  { stdio: 'inherit' }
);
console.log(`✓ app test runtime packages in ${target}/node_modules: ${specs.join(', ')}`);
