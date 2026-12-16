import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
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

  it('reports runner_unavailable without esbuild', async () => {
    const dir = project({ 'frontend/src/a.test.tsx': '', 'frontend/node_modules/react/package.json': '{}' });
    const run = await runAppTests(dir, { loadEsbuild: async () => null });
    expect(run.status).toBe('runner_unavailable');
    expect(run.error).toMatch(/esbuild/);
  });

  it('refuses to run tests in jsdom without a sandbox', async () => {
    const dir = project({ 'frontend/src/a.test.tsx': '', 'frontend/node_modules/react/package.json': '{}' });
    const saved = { nsjail: process.env.MCP_APP_TEST_NSJAIL, allow: process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED };
    delete process.env.MCP_APP_TEST_NSJAIL;
    delete process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED;
    try {
      const run = await runAppTests(dir, { loadEsbuild: async () => ({}) });
      expect(run.status).toBe('runner_unavailable');
      expect(run.error).toMatch(/sandbox/);
    } finally {
      if (saved.nsjail !== undefined) process.env.MCP_APP_TEST_NSJAIL = saved.nsjail;
      if (saved.allow !== undefined) process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED = saved.allow;
    }
  });

  describe('in jsdom (unsandboxed, as in the build service microVM)', () => {
    /** A project whose React is the MCP's own install, as an app's would be after `tooljet app install`. */
    const app = (tests: Record<string, string>): string => {
      const dir = project(Object.fromEntries(Object.entries(tests).map(([name, code]) => [`frontend/src/${name}`, code])));
      mkdirSync(join(dir, 'frontend/node_modules'), { recursive: true });
      for (const name of ['react', 'react-dom']) symlinkSync(resolve('node_modules', name), join(dir, 'frontend/node_modules', name));
      return dir;
    };

    it('runs tests and reports each result', async () => {
      const dir = app({
        'math.test.ts': `import { test, expect } from '@tooljet/app-test';
test('adds', () => { expect(1 + 1).toBe(2); });
test('subtracts', () => { expect(2 - 1).toBe(2); });`,
      });
      const run = await runAppTests(dir, { unsandboxed: true });
      expect(run.status).toBe('failed');
      expect(run.tests.map((t) => [t.name, t.status])).toEqual([['adds', 'passed'], ['subtracts', 'failed']]);
    }, 30_000);

    it('keeps every result when a failure message is very large', async () => {
      const dir = app({
        'big.test.ts': `import { test, expect } from '@tooljet/app-test';
test('huge message', () => { expect('y'.repeat(1000000)).toBe('z'); });
test('fine', () => { expect(1).toBe(1); });`,
      });
      const run = await runAppTests(dir, { unsandboxed: true });
      expect(run.tests.map((t) => [t.name, t.status])).toEqual([['huge message', 'failed'], ['fine', 'passed']]);
      expect(run.tests[0].error!.message.length).toBeLessThan(5000);
    }, 30_000);

    it('blocks network requests and reports them', async () => {
      const dir = app({
        'net.test.ts': `import { test, expect } from '@tooljet/app-test';
test('fetch fails', async () => { let failed = false; try { await fetch('https://example.com/x'); } catch { failed = true; } expect(failed).toBe(true); });`,
      });
      const run = await runAppTests(dir, { unsandboxed: true });
      expect(run.status).toBe('passed');
      expect(run.blockedRequests).toEqual(['https://example.com/x']);
    }, 30_000);

    it('fails a file that never finishes, and still runs the other files', async () => {
      const dir = app({
        'a-loop.test.ts': `import { test } from '@tooljet/app-test';
test('spins', () => { for (;;) {} });`,
        'b-ok.test.ts': `import { test, expect } from '@tooljet/app-test';
test('ok', () => { expect(true).toBe(true); });`,
      });
      const run = await runAppTests(dir, { unsandboxed: true, fileTimeoutMs: 3000 });
      expect(run.status).toBe('failed');
      expect(run.error).toBeUndefined();
      expect(run.tests).toEqual([
        expect.objectContaining({ file: 'frontend/src/a-loop.test.ts', name: '(file timed out)', status: 'failed' }),
        expect.objectContaining({ file: 'frontend/src/b-ok.test.ts', name: 'ok', status: 'passed' }),
      ]);
      expect(run.tests[0]!.error!.message).toMatch(/did not finish in 3s/);
    }, 30_000);

    it('labels a file that runs out of memory', async () => {
      const dir = app({
        'hog.test.ts': `import { test } from '@tooljet/app-test';
test('hoards', () => { const kept: number[][] = []; for (;;) kept.push(new Array(1e6).fill(1)); });`,
      });
      const run = await runAppTests(dir, { unsandboxed: true, fileTimeoutMs: 20_000 });
      expect(run.status).toBe('failed');
      expect(run.tests).toEqual([
        expect.objectContaining({ file: 'frontend/src/hog.test.ts', name: '(file ran out of memory)', status: 'failed' }),
      ]);
    }, 30_000);

    it('keeps timeout for the whole-run limit', async () => {
      const dir = app({
        'loop.test.ts': `import { test } from '@tooljet/app-test';
test('spins', () => { for (;;) {} });`,
      });
      const run = await runAppTests(dir, { unsandboxed: true, fileTimeoutMs: 10_000, timeoutMs: 1500 });
      expect(run.status).toBe('timeout');
      expect(run.error).toMatch(/did not finish in 2s/);
    }, 30_000);
  });
});
