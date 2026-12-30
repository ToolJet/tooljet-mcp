import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeContext, DEPLOYMENT, WORKSPACE } from './codeContext.js';
import { codeAppReadFilesTool, codeAppWriteFilesTool, resetCodeSessionForTests, runAppTestsTool } from '../src/tools/codeApp.js';
import { testedCodeHash } from '../src/appTestRunner.js';

/*
  ToolJet's own test runs (MCP_APP_TEST_STORED_CODE=1) test the stored code in a temporary copy, and leave the project
  as it is: a build's uninstalled writes, and local edits a pull would not undo because ToolJet has nothing newer.
*/
const FAKE_CLI = fileURLToPath(new URL('./fixtures/fake-source-cli.cjs', import.meta.url));

let base: string;
const project = () => join(base, 'apps', DEPLOYMENT, WORKSPACE, 'desk');
const store = () => join(base, 'store');
const json = (r: any) => JSON.parse(r.content[0].text as string);
const marker = () => join(project(), '.tooljet', 'agent-writes.json');
const runTests = () => runAppTestsTool(codeContext()).handler({ name: 'desk' } as any);
const storedCopies = () => readdirSync(tmpdir()).filter((name) => name.startsWith('tj-stored-tests-'));

/** The tested-code hash of a project holding exactly the stored files. */
const storedHash = (): string => {
  const at = mkdtempSync(join(base, 'expected-'));
  mkdirSync(join(at, 'frontend'), { recursive: true });
  for (const rel of ['App/index.tsx', '__tests__/App.test.tsx']) {
    mkdirSync(join(at, 'frontend', 'src', rel, '..'), { recursive: true });
    writeFileSync(join(at, 'frontend', 'src', rel), readFileSync(join(store(), 'src', rel), 'utf8'));
  }
  return testedCodeHash(at);
};

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'code-app-stored-tests-'));
  for (const root of [join(project(), 'frontend', 'src'), join(store(), 'src')]) {
    mkdirSync(join(root, 'App'), { recursive: true });
    mkdirSync(join(root, '__tests__'), { recursive: true });
    writeFileSync(join(root, 'App', 'index.tsx'), 'export const App = 1;\n');
    writeFileSync(join(root, '__tests__', 'App.test.tsx'), "test('stored', () => {});\n");
  }
  writeFileSync(join(project(), 'app.json'), JSON.stringify({ appId: 'app-1' }));
  writeFileSync(join(store(), 'store.json'), JSON.stringify({ revision: 2, contentHash: 'stored-2' }));
  mkdirSync(join(project(), '.tooljet'), { recursive: true });
  writeFileSync(join(project(), '.tooljet', 'source.json'), JSON.stringify({ revision: 2, owner: 'platform', contentHash: 'stored-2' }));
  writeFileSync(join(base, 'cli.log'), '');
  Object.assign(process.env, {
    TOOLJET_CLI: FAKE_CLI,
    TOOLJET_CODE_APP_ROOT: join(base, 'apps'),
    FAKE_CLI_LOG: join(base, 'cli.log'),
    FAKE_STORE: store(),
    MCP_CODE_APP_SCAN_PREFETCH: '0',
  });
  resetCodeSessionForTests();
});
afterEach(() => {
  rmSync(base, { recursive: true, force: true });
  for (const k of ['TOOLJET_CLI', 'TOOLJET_CODE_APP_ROOT', 'FAKE_CLI_LOG', 'FAKE_STORE', 'MCP_CODE_APP_SCAN_PREFETCH', 'MCP_APP_TEST_STORED_CODE']) {
    delete process.env[k];
  }
  resetCodeSessionForTests();
});

/** A build that edited a file and added a test file, then stopped before installing. */
const interruptedBuild = async () => {
  await codeAppReadFilesTool(codeContext()).handler({ name: 'desk', paths: ['frontend/src/App/index.tsx'] } as any);
  const w = await codeAppWriteFilesTool(codeContext()).handler({
    name: 'desk',
    files: [{ path: 'frontend/src/__tests__/Clear.test.tsx', content: "test('agent', () => {});\n" }],
    edits: [{ path: 'frontend/src/App/index.tsx', find: 'App = 1', replace: 'App = 2' }],
  } as any);
  expect(w.isError).toBeFalsy();
  expect(existsSync(marker())).toBe(true);
  resetCodeSessionForTests();
};

describe("ToolJet's test runs and a build's uninstalled writes", () => {
  it('test a copy of the stored code and leave the build\'s writes in place', async () => {
    await interruptedBuild();
    process.env.MCP_APP_TEST_STORED_CODE = '1';

    const r = json(await runTests());

    expect(r.project_dir).toBe(project());
    expect(r.codeHash).toBe(storedHash());
    expect(readFileSync(join(project(), 'frontend', 'src', 'App', 'index.tsx'), 'utf8')).toBe('export const App = 2;\n');
    expect(existsSync(join(project(), 'frontend', 'src', '__tests__', 'Clear.test.tsx'))).toBe(true);
    expect(existsSync(marker())).toBe(true);
    expect(storedCopies()).toEqual([]);
  });

  it("the agent's own runs still test its uninstalled writes", async () => {
    await interruptedBuild();

    const r = json(await runTests());

    expect(r.codeHash).toBe(testedCodeHash(project()));
    expect(r.codeHash).not.toBe(storedHash());
  });

  it('with no uninstalled writes, ToolJet\'s run still tests the stored code, not a local edit the pull keeps', async () => {
    writeFileSync(join(project(), 'frontend', 'src', 'App', 'index.tsx'), 'export const App = "local";\n');
    process.env.MCP_APP_TEST_STORED_CODE = '1';

    const r = json(await runTests());

    expect(r.codeHash).toBe(storedHash());
    expect(readFileSync(join(project(), 'frontend', 'src', 'App', 'index.tsx'), 'utf8')).toBe('export const App = "local";\n');
    expect(storedCopies()).toEqual([]);
  });
});

describe('hosted test runs and the App Tests plan', () => {
  const hosted = async (appTestsInPlan?: () => Promise<boolean>) => {
    process.env.MCP_CODE_BUILD_WORKER_URL = 'http://build.test';
    const fetchMock = vi.fn(async () => new Response('{}', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const client = { codeSourceAccess: async () => ({ read: true, write: false }), ...(appTestsInPlan ? { appTestsInPlan } : {}) };
      const r = await runAppTestsTool(codeContext({ client } as any)).handler({ name: 'desk' } as any);
      return { r, jobCalls: fetchMock.mock.calls.filter(([url]) => String(url).startsWith('http://build.test')) };
    } finally {
      vi.unstubAllGlobals();
      delete process.env.MCP_CODE_BUILD_WORKER_URL;
    }
  };

  it('refuses a reader on a plan without App Tests and creates no build-service job', async () => {
    const { r, jobCalls } = await hosted(async () => false);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/App Tests/);
    expect(jobCalls).toEqual([]);
  });

  it('refuses when ToolJet cannot confirm the plan', async () => {
    const { r, jobCalls } = await hosted(async () => {
      throw new Error('down');
    });
    expect(r.isError).toBe(true);
    expect(jobCalls).toEqual([]);
  });

  it('dispatches the job when the plan includes App Tests', async () => {
    const { jobCalls } = await hosted(async () => true);
    expect(jobCalls.length).toBeGreaterThan(0);
  });
});

describe('a test run for a named version', () => {
  const V1 = '11111111-1111-4111-8111-111111111111';
  const v1Store = () => join(store(), 'versions', V1);

  it("tests the saved version's stored code, not the editing draft's", async () => {
    mkdirSync(join(v1Store(), 'src', 'App'), { recursive: true });
    mkdirSync(join(v1Store(), 'src', '__tests__'), { recursive: true });
    writeFileSync(join(v1Store(), 'src', 'App', 'index.tsx'), 'export const App = "v1";\n');
    writeFileSync(join(v1Store(), 'src', '__tests__', 'App.test.tsx'), "test('v1', () => {});\n");
    writeFileSync(join(v1Store(), 'store.json'), JSON.stringify({ revision: 1, contentHash: 'stored-v1' }));
    process.env.MCP_APP_TEST_STORED_CODE = '1';
    const at = mkdtempSync(join(base, 'expected-v1-'));
    cpSync(join(v1Store(), 'src'), join(at, 'frontend', 'src'), { recursive: true });

    const getAppSummary = vi.fn(async (_app: string, version?: string) => ({ app_id: 'app-1', version_id: version, pages: [], queries: [] }));
    const r = json(await runAppTestsTool(codeContext({ client: { getAppSummary } } as any)).handler({ name: 'desk', version_id: V1 } as any));

    expect(getAppSummary).toHaveBeenCalledWith('app-1', V1);
    expect(r.codeHash).toBe(testedCodeHash(at));
    expect(r.codeHash).not.toBe(storedHash());
  });
});
