import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findTestFiles, runAppTests } from '../src/appTestRunner.js';

const project = (files: Record<string, string>): string => {
  const dir = mkdtempSync(join(tmpdir(), 'tj-app-test-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
};

describe('appTestRunner', () => {
  it('finds only *.test files under frontend/src, skipping node_modules', () => {
    const dir = project({
      'frontend/src/App/index.tsx': '',
      'frontend/src/__tests__/a.test.tsx': '',
      'frontend/src/lib/b.test.ts': '',
      'frontend/src/node_modules/x/c.test.ts': '',
      'frontend/styles/d.test.ts': '',
    });
    expect(findTestFiles(dir).map((f) => f.slice(dir.length + 1))).toEqual(['frontend/src/__tests__/a.test.tsx', 'frontend/src/lib/b.test.ts']);
  });

  it('reports no_tests when the app has none', async () => {
    const run = await runAppTests(project({ 'frontend/src/App/index.tsx': '' }));
    expect(run.status).toBe('no_tests');
  });

  it('reports an error when dependencies are not installed', async () => {
    const run = await runAppTests(project({ 'frontend/src/a.test.tsx': '' }));
    expect(run.status).toBe('error');
    expect(run.error).toMatch(/not installed/);
  });

  it('reports runner_unavailable without a browser driver', async () => {
    const dir = project({ 'frontend/src/a.test.tsx': '', 'frontend/node_modules/react/package.json': '{}' });
    const run = await runAppTests(dir, { loadEsbuild: async () => ({}), loadPlaywright: async () => null });
    expect(run.status).toBe('runner_unavailable');
    expect(run.error).toMatch(/playwright-core/);
  });

  it('reports runner_unavailable when Chrome cannot start', async () => {
    const dir = project({ 'frontend/src/a.test.tsx': '', 'frontend/node_modules/react/package.json': '{}' });
    const pw = { chromium: { launch: async () => { throw new Error('no chrome'); } } };
    const run = await runAppTests(dir, { loadEsbuild: async () => ({}), loadPlaywright: async () => pw });
    expect(run.status).toBe('runner_unavailable');
    expect(run.error).toMatch(/no chrome/);
  });

  it('times out a run that never finishes', async () => {
    const dir = project({ 'frontend/src/a.test.tsx': '', 'frontend/node_modules/react/package.json': '{}' });
    const pw = { chromium: { launch: () => new Promise(() => {}) } };
    const run = await runAppTests(dir, { timeoutMs: 50, loadEsbuild: async () => ({}), loadPlaywright: async () => pw });
    expect(run.status).toBe('timeout');
  });
});
