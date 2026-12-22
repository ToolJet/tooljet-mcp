import { afterEach, describe, expect, it } from 'vitest';
import { cpSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { findTestFiles, hostTestRefusal, runAppTests } from '../src/appTestRunner.js';
import { MAX_RESULTS_PER_FILE, readFileRun } from '../src/appTestResult.js';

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
    /**
     * A project with React installed in its own node_modules, as an app's is after `tooljet app install`. Copied, not
     * linked: a link into the MCP's node_modules leaves the project and is refused once app-test-runtime is installed.
     */
    const app = (tests: Record<string, string>): string => {
      const dir = project(Object.fromEntries(Object.entries(tests).map(([name, code]) => [`frontend/src/${name}`, code])));
      mkdirSync(join(dir, 'frontend/node_modules'), { recursive: true });
      for (const name of ['react', 'react-dom', 'scheduler']) {
        cpSync(resolve('node_modules', name), join(dir, 'frontend/node_modules', name), { recursive: true, dereference: true });
      }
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

    it('fails a file that throws while loading, without passing the tests it registered first', async () => {
      const dir = app({
        'load.test.ts': `import { test, expect } from '@tooljet/app-test';
test('registered first', () => { expect(1).toBe(1); });
throw new Error('boom');`,
      });
      const run = await runAppTests(dir, { unsandboxed: true });
      expect(run.status).toBe('failed');
      expect(run.tests).toEqual([expect.objectContaining({ name: '(file did not load)', status: 'failed' })]);
      expect(run.tests[0]!.error!.message).toMatch(/boom/);
    }, 30_000);

    it('fails a passing test whose afterEach throws', async () => {
      const dir = app({
        'teardown.test.ts': `import { test, expect, afterEach } from '@tooljet/app-test';
afterEach(() => { throw new Error('teardown'); });
test('passes', () => { expect(1).toBe(1); });`,
      });
      const run = await runAppTests(dir, { unsandboxed: true });
      expect(run.tests).toEqual([expect.objectContaining({ name: 'passes', status: 'failed' })]);
      expect(run.tests[0]!.error!.message).toBe('teardown');
    }, 30_000);

    it("reports the test's own failure when afterEach also throws", async () => {
      const dir = app({
        'both.test.ts': `import { test, expect, afterEach } from '@tooljet/app-test';
afterEach(() => { throw new Error('teardown'); });
test('fails', () => { expect(1).toBe(2); });`,
      });
      const run = await runAppTests(dir, { unsandboxed: true });
      expect(run.tests).toEqual([expect.objectContaining({ name: 'fails', status: 'failed' })]);
      expect(run.tests[0]!.error!.message).not.toMatch(/teardown/);
      expect(run.tests[0]!.error!.message).toMatch(/2/);
    }, 30_000);

    it('keeps a failure in a second file when the first file fills the result limit', async () => {
      const dir = app({
        'a.test.ts': `import { test, expect } from '@tooljet/app-test';
for (let i = 0; i < 1000; i++) test('p' + i, () => { expect(1).toBe(1); });`,
        'b.test.ts': `import { test, expect } from '@tooljet/app-test';
test('breaks', () => { expect(1).toBe(2); });`,
      });
      const run = await runAppTests(dir, { unsandboxed: true });
      expect(run.tests).toHaveLength(1000);
      expect(run.tests[0]).toMatchObject({ file: expect.stringContaining('b.test.ts'), name: 'breaks', status: 'failed' });
      expect(run).toMatchObject({ status: 'failed', truncated: true, totals: { passed: 1000, failed: 1, skipped: 0 } });
    }, 60_000);

    it('renders the error of a run-on-load query that fails, without failing the file', async () => {
      const dir = app({
        'onload.test.tsx': `import React from 'react';
import { ToolJet } from '@tooljet/custom-component-sdk';
const { useQuery } = ToolJet;
import { test, expect, render, screen, waitFor, mockQuery } from '@tooljet/app-test';
const Orders = () => { const q = useQuery('orders'); return <p>{q.error ? 'Error: ' + q.error.message : 'ok'}</p>; };
test('shows the error', async () => {
  mockQuery('orders', { error: 'db down', runOnLoad: true });
  render(<Orders />);
  await waitFor(() => expect(screen.getByText('Error: db down')).toBeTruthy());
});
test('explicit run still rejects', async () => {
  mockQuery('orders', { error: 'db down' });
  let ran;
  const Btn = () => { ran = useQuery('orders').run; return null; };
  render(<Btn />);
  let caught;
  try { await ran(); } catch (e) { caught = e; }
  expect(caught && caught.message).toBe('db down');
});`,
      });
      const run = await runAppTests(dir, { unsandboxed: true });
      expect(run.error ?? '').not.toMatch(/did not load/);
      expect(run.tests).toEqual([
        expect.objectContaining({ name: 'shows the error', status: 'passed' }),
        expect.objectContaining({ name: 'explicit run still rejects', status: 'passed' }),
      ]);
    }, 30_000);

    it('fails a test whose click handler throws', async () => {
      const dir = app({
        'click.test.tsx': `import React from 'react';
import { test, expect, render, screen, fireEvent } from '@tooljet/app-test';
const Btn = () => <button onClick={() => { throw new Error('handler blew up'); }}>Go</button>;
test('clicks', () => { render(<Btn />); fireEvent.click(screen.getByText('Go')); expect(1).toBe(1); });
test('after', () => { expect(1).toBe(1); });`,
      });
      const run = await runAppTests(dir, { unsandboxed: true });
      expect(run.tests.map((t) => [t.name, t.status])).toEqual([['clicks', 'failed'], ['after', 'passed']]);
      expect(run.tests[0]!.error!.message).toMatch(/handler blew up/);
    }, 30_000);

    it('scopes beforeEach and afterEach to their describe block', async () => {
      const dir = app({
        'hooks.test.ts': `import { test, expect, describe, beforeEach, afterEach } from '@tooljet/app-test';
const log: string[] = [];
beforeEach(() => { log.push('b:root'); });
afterEach(() => { log.push('a:root'); });
describe('A', () => {
  beforeEach(() => { log.push('b:A'); });
  afterEach(() => { log.push('a:A'); });
  describe('inner', () => {
    beforeEach(() => { log.push('b:inner'); });
    afterEach(() => { log.push('a:inner'); });
    test('nested', () => { log.push('t'); });
  });
});
describe('B', () => {
  test('sibling', () => { expect(log.slice(7)).toEqual(['b:root']); log.push('t'); });
});
test('report', () => { expect(log).toEqual(['b:root', 'b:A', 'b:inner', 't', 'a:inner', 'a:A', 'a:root', 'b:root', 't', 'a:root', 'b:root']); });`,
      });
      const run = await runAppTests(dir, { unsandboxed: true });
      expect(run.tests.map((t) => [t.name, t.status, t.error?.message])).toEqual([
        ['A › inner › nested', 'passed', undefined],
        ['B › sibling', 'passed', undefined],
        ['report', 'passed', undefined],
      ]);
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

    it('stops a worker that prints past the output cap and fails its file', async () => {
      const dir = app({
        'flood.test.ts': `import { test, expect } from '@tooljet/app-test';
test('x'.repeat(200000), () => { expect(1).toBe(1); });`,
      });
      process.env.MCP_APP_TEST_MAX_OUTPUT_BYTES = String(64 * 1024);
      try {
        const run = await runAppTests(dir, { unsandboxed: true });
        expect(run.status).toBe('failed');
        expect(run.tests).toEqual([expect.objectContaining({ name: '(file did not load)', status: 'failed' })]);
        expect(run.tests[0]!.error!.message).toMatch(/printed more than 64 KB/);
      } finally {
        delete process.env.MCP_APP_TEST_MAX_OUTPUT_BYTES;
      }
    }, 30_000);

    describe('reads only the project and its installed packages while bundling', () => {
      const SECRET = 'HOST_SECRET_7f3a';
      const outside = () => {
        const root = mkdtempSync(join(tmpdir(), 'tj-outside-'));
        writeFileSync(join(root, 'secret.ts'), `export default '${SECRET}';`);
        writeFileSync(join(root, 'secret.json'), `{ "${SECRET}": 1 `);
        return root;
      };
      const refused = async (dir: string, root: string) => {
        const run = await runAppTests(dir, { unsandboxed: true });
        expect(JSON.stringify(run)).not.toContain(basename(root));
        expect(run.status).toBe('failed');
        expect(run.tests[0]).toMatchObject({ name: '(file did not compile)', status: 'failed' });
        expect(run.tests[0]!.error!.message).toMatch(/Refused/);
        expect(JSON.stringify(run)).not.toContain(SECRET);
      };
      const body = `import { test, expect } from '@tooljet/app-test';\ntest('t', () => { expect(String(x)).toBe('?'); });`;

      it('refuses an absolute import', async () => {
        const root = outside();
        await refused(app({ 'a.test.ts': `import x from '${join(root, 'secret.ts')}';\n${body}` }), root);
      }, 30_000);

      it('refuses a ../ import out of the project', async () => {
        const root = outside();
        const dir = app({ 'a.test.ts': '' });
        writeFileSync(join(dir, 'frontend/src/a.test.ts'), `import x from '${relative(join(dir, 'frontend/src'), join(root, 'secret.ts'))}';\n${body}`);
        await refused(dir, root);
      }, 30_000);

      it("refuses an import with { type: 'bytes' }", async () => {
        const root = outside();
        await refused(app({ 'a.test.ts': `import x from '${join(root, 'secret.ts')}' with { type: 'bytes' };\n${body}` }), root);
      }, 30_000);

      it('refuses a require', async () => {
        const root = outside();
        await refused(app({ 'a.test.ts': `const x = require('${join(root, 'secret.ts')}');\n${body}` }), root);
      }, 30_000);

      it('refuses a pattern import that reaches out of the project', async () => {
        const root = outside();
        const dir = app({ 'a.test.ts': '' });
        const rel = relative(join(dir, 'frontend/src'), root);
        writeFileSync(join(dir, 'frontend/src/a.test.ts'), `const name = 'secret';\nconst x = require('${rel}/' + name + '.ts');\n${body}`);
        await refused(dir, root);
      }, 30_000);

      it('refuses a template import of a folder out of the project without naming its files', async () => {
        const root = outside();
        writeFileSync(join(root, 'other-file.ts'), 'export default 1;');
        const dir = app({ 'a.test.ts': '' });
        const rel = relative(join(dir, 'frontend/src'), root);
        writeFileSync(join(dir, 'frontend/src/a.test.ts'), `const n = 'secret';\nconst x = await import(\`${rel}/\${n}\`);\n${body}`);
        await refused(dir, root);
      }, 30_000);

      it('refuses a symlink inside the project that points out of it', async () => {
        const root = outside();
        const dir = app({ 'a.test.ts': `import x from './linked';\n${body}` });
        symlinkSync(join(root, 'secret.ts'), join(dir, 'frontend/src/linked.ts'));
        await refused(dir, root);
      }, 30_000);

      it('refuses a tsconfig that extends a file out of the project, without reading it', async () => {
        const root = outside();
        const dir = app({ 'a.test.ts': `import { test, expect } from '@tooljet/app-test';\ntest('t', () => { expect(1).toBe(1); });` });
        writeFileSync(join(dir, 'frontend/tsconfig.json'), JSON.stringify({ extends: relative(join(dir, 'frontend'), join(root, 'secret.json')) }));
        await refused(dir, root);
      }, 30_000);

      it('refuses tsconfig paths that point out of the project', async () => {
        const root = outside();
        const dir = app({ 'a.test.ts': `import x from '@host/secret';\n${body}` });
        writeFileSync(join(dir, 'frontend/tsconfig.json'), `{ // comments are fine\n "compilerOptions": { "baseUrl": ".", "paths": { "@host/*": ["${root}/*"] }, } }`);
        await refused(dir, root);
      }, 30_000);

      it('still resolves tsconfig paths inside the project', async () => {
        const dir = app({
          'a.test.ts': `import { test, expect } from '@tooljet/app-test';\nimport v from '@lib/value';\ntest('t', () => { expect(v).toBe(3); });`,
          'lib/value.ts': 'export default 3;',
        });
        writeFileSync(join(dir, 'frontend/tsconfig.base.json'), JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@lib/*': ['src/lib/*'] } } }));
        writeFileSync(join(dir, 'frontend/tsconfig.json'), JSON.stringify({ extends: './tsconfig.base.json' }));
        const run = await runAppTests(dir, { unsandboxed: true });
        expect(run.status).toBe('passed');
      }, 30_000);
    });
  });

  describe('where tests may run', () => {
    const saved = { ...process.env };
    afterEach(() => {
      for (const name of ['MCP_APP_TEST_REQUIRE_SERVICE', 'MCP_APP_TEST_ALLOW_UNSANDBOXED']) {
        if (saved[name] === undefined) delete process.env[name];
        else process.env[name] = saved[name];
      }
    });

    it('runs nothing on this host when MCP_APP_TEST_REQUIRE_SERVICE=1, even with the unsandboxed switch', async () => {
      process.env.MCP_APP_TEST_REQUIRE_SERVICE = '1';
      process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED = '1';
      const dir = project({ 'frontend/src/a.test.tsx': '', 'frontend/node_modules/react/package.json': '{}' });
      const run = await runAppTests(dir, { loadEsbuild: async () => ({}) });
      expect(run).toMatchObject({ status: 'runner_unavailable', error: expect.stringMatching(/build service/) });
    });

    it('lets the build service sandbox run them (unsandboxed: the caller is the sandbox)', () => {
      process.env.MCP_APP_TEST_REQUIRE_SERVICE = '1';
      expect(hostTestRefusal()).toBeDefined();
    });

    it('leaves a local MCP as it is', () => {
      delete process.env.MCP_APP_TEST_REQUIRE_SERVICE;
      expect(hostTestRefusal()).toBeUndefined();
    });
  });

  it('refuses to run tests on a self-hosted MCP with neither nsjail nor the unsandboxed switch', async () => {
    const saved = { nsjail: process.env.MCP_APP_TEST_NSJAIL, allow: process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED, req: process.env.MCP_APP_TEST_REQUIRE_SERVICE };
    delete process.env.MCP_APP_TEST_NSJAIL;
    delete process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED;
    delete process.env.MCP_APP_TEST_REQUIRE_SERVICE;
    try {
      const dir = project({ 'frontend/src/a.test.tsx': '', 'frontend/node_modules/react/package.json': '{}' });
      const run = await runAppTests(dir, { loadEsbuild: async () => ({}) });
      expect(run).toMatchObject({ status: 'runner_unavailable', error: expect.stringMatching(/MCP_APP_TEST_NSJAIL/) });
    } finally {
      for (const [name, value] of [['MCP_APP_TEST_NSJAIL', saved.nsjail], ['MCP_APP_TEST_ALLOW_UNSANDBOXED', saved.allow], ['MCP_APP_TEST_REQUIRE_SERVICE', saved.req]] as const) {
        if (value !== undefined) process.env[name] = value;
      }
    }
  });

  describe('readFileRun | a worker result line', () => {
    it('accepts a well-formed result', () => {
      expect(readFileRun({ results: [{ name: 'a', status: 'passed', durationMs: 1 }], blockedRequests: [] })).toEqual({
        results: [{ name: 'a', status: 'passed', durationMs: 1 }],
        blockedRequests: [],
      });
    });

    it.each([
      ['null', null],
      ['a number', 7],
      ['an array', []],
      ['no results', { blockedRequests: [] }],
      ['a result with an unknown status', { results: [{ name: 'a', status: 'ok' }] }],
      ['a result without a name', { results: [{ status: 'passed' }] }],
    ])('refuses %s', (_label, value) => {
      expect(readFileRun(value)).toBeUndefined();
    });

    it('refuses more results than a file can declare, rather than trimming them to a pass', () => {
      const forged = Array.from({ length: 20_000 }, (_, i) => ({ name: `t${i}`, status: 'passed', durationMs: 0 }));
      expect(readFileRun({ results: forged, blockedRequests: [] })).toBeUndefined();
      expect(readFileRun({ results: forged.slice(0, MAX_RESULTS_PER_FILE), blockedRequests: [] })).toBeDefined();
    });
  });
});
