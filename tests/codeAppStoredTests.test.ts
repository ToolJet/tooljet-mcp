import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
