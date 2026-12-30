#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAppTests, type TestSelection } from './appTestRunner.js';

/*
  Runs a Code mode project's tests and prints the TestRun as one JSON line on stdout. The build service runs this in its
  microVM for a kind=test job, after `tooljet app install --frozen`:

    node bundle/app-test-cli.mjs <projectDir> [--filter '[{"file":"frontend/src/a.test.tsx","name":"..."}]']

  The microVM is the sandbox, so the per-file workers run without nsjail (still under Node's permission model). It needs
  app-test-runtime/ next to bundle/ with jsdom, esbuild and Testing Library resolvable from it
  (scripts/install-app-test-runtime.mjs). Exits 0 when a run was printed, whatever its status; 2 on bad arguments.
*/

export function parseArgs(argv: string[]): { projectDir: string; filter?: TestSelection[] } | { error: string } {
  const [projectDir, ...rest] = argv;
  if (!projectDir || projectDir.startsWith('--')) return { error: 'usage: app-test-cli <projectDir> [--filter <json>]' };
  if (!rest.length) return { projectDir: resolve(projectDir) };
  if (rest[0] !== '--filter' || rest.length !== 2) return { error: `unexpected arguments: ${rest.join(' ')}` };
  let filter: unknown;
  try {
    filter = JSON.parse(rest[1]!);
  } catch {
    return { error: '--filter is not JSON' };
  }
  const valid =
    Array.isArray(filter) &&
    filter.every((s) => s && typeof s === 'object' && typeof s.file === 'string' && (s.name === undefined || typeof s.name === 'string'));
  if (!valid) return { error: '--filter must be an array of { file, name? }' };
  return { projectDir: resolve(projectDir), filter: filter as TestSelection[] };
}

export async function main(argv: string[]): Promise<number> {
  const args = parseArgs(argv);
  if ('error' in args) {
    process.stderr.write(`${args.error}\n`);
    return 2;
  }
  // Leaves a minute of the service's test-job deadline (5 minutes) for the install, so a slow run still reports what ran.
  const timeoutMs = Number(process.env.MCP_APP_TEST_TIMEOUT_MS ?? 4 * 60_000);
  const run = await runAppTests(args.projectDir, { filter: args.filter, timeoutMs, unsandboxed: true });
  process.stdout.write(`${JSON.stringify(run)}\n`);
  return 0;
}

const invokedDirectly = (): boolean => {
  try {
    return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};

if (invokedDirectly()) process.exitCode = await main(process.argv.slice(2));
