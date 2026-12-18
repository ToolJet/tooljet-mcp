import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBranchContext } from '../src/config.js';
import { codeContext, DEPLOYMENT, WORKSPACE } from './codeContext.js';
import {
  codeAppAddDependencyTool,
  codeAppInstallTool,
  codeAppReadFilesTool,
  codeAppWriteFilesTool,
  resetCodeSessionForTests,
} from '../src/tools/codeApp.js';

/*
  Git sync keeps one draft per workspace branch. With no version in app.json the CLI works on the caller's last-used
  workspace branch, so an edit asked from the editor on feature branch A went into branch B's draft, the branch the
  person had last switched to on the dashboard. Each call now pins its own branch's draft, and a folder that holds
  another branch's code takes this branch's code before anything is written or installed.
*/
const FAKE_CLI = fileURLToPath(new URL('./fixtures/fake-branch-cli.cjs', import.meta.url));
const APP = '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a';
const BRANCH_A = '0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0a';
const BRANCH_B = '0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d0b';
const BRANCH_MAIN = '0d0d0d0d-0d0d-4d0d-8d0d-0d0d0d0d0d00';
const DRAFT_A = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0a';
const DRAFT_B = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b';
const DRAFT_MAIN = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b00';
// Without git sync: an older draft open in the editor, and the released version.
const DRAFT_V2 = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b02';
const RELEASED = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b01';

// ToolJet's answer to GET /api/apps/:id with the request's branch: that branch's draft.
const drafts: Record<string, { id: string; version_type: string; name: string; display_name?: string }> = {
  [BRANCH_A]: { id: DRAFT_A, version_type: 'branch', name: 'a-head', display_name: 'feature-a' },
  [BRANCH_B]: { id: DRAFT_B, version_type: 'branch', name: 'b-head', display_name: 'feature-b' },
  [BRANCH_MAIN]: { id: DRAFT_MAIN, version_type: 'version', name: 'v1' },
};
// ToolJet's answer to the versioned read of each version (getAppSummary with a version_id).
const summaries: Record<string, Record<string, unknown>> = {
  [DRAFT_A]: { version_id: DRAFT_A, branch_id: BRANCH_A, version_type: 'branch' },
  [DRAFT_B]: { version_id: DRAFT_B, branch_id: BRANCH_B, version_type: 'branch' },
  [DRAFT_MAIN]: { version_id: DRAFT_MAIN, version_type: 'version' },
  [DRAFT_V2]: { version_id: DRAFT_V2, version_type: 'version' },
  [RELEASED]: { version_id: RELEASED, version_type: 'version', editor_frozen: true },
};
let appReads: Array<string | undefined>;
let branchOf: () => string | undefined;
const context = () =>
  codeContext({
    client: {
      getApp: async () => {
        const branch = branchOf();
        appReads.push(branch);
        return { organizationId: WORKSPACE, editing_version: drafts[branch ?? BRANCH_MAIN] };
      },
      getAppSummary: async (appId: string, versionId: string) => {
        const summary = summaries[versionId];
        if (!summary) throw new Error(`ToolJet getAppSummary failed (404): version ${versionId} not found`);
        return { app_id: appId, is_stub: false, ...summary };
      },
    } as any,
  });

let base: string;
const project = () => join(base, 'apps', DEPLOYMENT, WORKSPACE, 'desk');
const store = (version: string) => join(base, 'store', version);
const text = (r: any) => r.content[0].text as string;
const json = (r: any) => JSON.parse(text(r));
const calls = () => readFileSync(join(base, 'cli.log'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as string[]);
const appJson = () => JSON.parse(readFileSync(join(project(), 'app.json'), 'utf8'));
const marker = () => join(project(), '.tooljet', 'version-pin.json');
const stored = (version: string, rel: string) =>
  existsSync(join(store(version), 'src', rel)) ? readFileSync(join(store(version), 'src', rel), 'utf8') : undefined;
const local = (rel: string) => readFileSync(join(project(), 'frontend', 'src', rel), 'utf8');

// Each call runs as the tool router runs it: inside the request's branch.
const onBranch = <T>(branch: string | undefined, work: () => Promise<T>): Promise<T> => {
  branchOf = () => branch;
  return withBranchContext(branch, work);
};
const read = (branch: string | undefined, paths?: string[]) =>
  onBranch(branch, () => codeAppReadFilesTool(context()).handler({ name: 'desk', ...(paths ? { paths } : {}) } as any));
const write = (branch: string | undefined, args: Record<string, unknown>) =>
  onBranch(branch, () => codeAppWriteFilesTool(context()).handler({ name: 'desk', ...args } as any));
const install = (branch: string | undefined) => onBranch(branch, () => codeAppInstallTool(context()).handler({ name: 'desk' } as any));
const editTitle = (branch: string | undefined, from: string, to: string) =>
  write(branch, { edits: [{ path: 'frontend/src/App/index.tsx', find: from, replace: to }] });

const seed = (version: string, content: string) => {
  mkdirSync(join(store(version), 'src', 'App'), { recursive: true });
  writeFileSync(join(store(version), 'src', 'App', 'index.tsx'), content);
  writeFileSync(join(store(version), 'store.json'), JSON.stringify({ revision: 2 }));
};
/** The draft the CLI works on when app.json pins none: the caller's last-used workspace branch's. */
const lastUsed = (version: string) => writeFileSync(join(base, 'store', 'last-used'), version);
/** The folder as the last pull of `version` left it. */
const checkedOut = (version: string, content: string, pin?: string) => {
  writeFileSync(join(project(), 'app.json'), JSON.stringify({ appId: APP, ...(pin ? { version: { id: pin, name: pin } } : {}) }));
  writeFileSync(join(project(), 'frontend', 'src', 'App', 'index.tsx'), content);
  writeFileSync(join(project(), '.tooljet', 'source.json'), JSON.stringify({ revision: 2, owner: 'platform', versionId: version }));
};

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'code-app-branch-pin-'));
  mkdirSync(join(project(), 'frontend', 'src', 'App'), { recursive: true });
  mkdirSync(join(project(), '.tooljet'), { recursive: true });
  seed(DRAFT_A, 'export const Title = "A";\n');
  seed(DRAFT_B, 'export const Title = "B";\n');
  seed(DRAFT_MAIN, 'export const Title = "main";\n');
  // The person last switched to branch B on the dashboard, and the folder holds B's code.
  lastUsed(DRAFT_B);
  checkedOut(DRAFT_B, 'export const Title = "B";\n');
  writeFileSync(join(base, 'cli.log'), '');
  appReads = [];
  branchOf = () => undefined;
  Object.assign(process.env, {
    TOOLJET_CLI: FAKE_CLI,
    TOOLJET_CODE_APP_ROOT: join(base, 'apps'),
    FAKE_CLI_LOG: join(base, 'cli.log'),
    FAKE_STORE: join(base, 'store'),
    FAKE_FAIL: join(base, 'fail-next-pull'),
    MCP_CODE_APP_SCAN_PREFETCH: '0',
  });
  resetCodeSessionForTests();
});
afterEach(() => {
  rmSync(base, { recursive: true, force: true });
  for (const k of ['TOOLJET_CLI', 'TOOLJET_CODE_APP_ROOT', 'FAKE_CLI_LOG', 'FAKE_STORE', 'FAKE_FAIL', 'MCP_CODE_APP_SCAN_PREFETCH'])
    delete process.env[k];
  resetCodeSessionForTests();
});

describe('Code mode works on the draft of the branch the request came from', () => {
  it("an edit asked on branch A lands in A's draft, not in the last-used branch B's", async () => {
    const r = await read(BRANCH_A, ['frontend/src/App/index.tsx']);
    expect(r.isError).toBeFalsy();
    expect(json(r).files['frontend/src/App/index.tsx']).toBe('export const Title = "A";\n');
    expect((await editTitle(BRANCH_A, '"A"', '"Hello world"')).isError).toBeFalsy();
    expect((await install(BRANCH_A)).isError).toBeFalsy();

    expect(stored(DRAFT_A, 'App/index.tsx')).toBe('export const Title = "Hello world";\n');
    expect(stored(DRAFT_B, 'App/index.tsx')).toBe('export const Title = "B";\n');
    expect(appJson().version).toEqual({ id: DRAFT_A, name: 'feature-a' });
    // Every CLI call worked on A's draft, and the pin never reached the stored code's app.json.
    expect(calls().every((c) => c.at(-1) === `@${DRAFT_A}`)).toBe(true);
    expect(appReads.every((b) => b === BRANCH_A)).toBe(true);
  });

  it("the next request from branch B moves the folder back to B's draft and takes B's code first", async () => {
    await read(BRANCH_A, ['frontend/src/App/index.tsx']);
    expect((await editTitle(BRANCH_A, '"A"', '"A2"')).isError).toBeFalsy();
    expect((await install(BRANCH_A)).isError).toBeFalsy();
    resetCodeSessionForTests(); // the next build: a new MCP process

    const r = await read(BRANCH_B, ['frontend/src/App/index.tsx']);
    expect(json(r).files['frontend/src/App/index.tsx']).toBe('export const Title = "B";\n');
    expect((await editTitle(BRANCH_B, '"B"', '"B2"')).isError).toBeFalsy();
    expect((await install(BRANCH_B)).isError).toBeFalsy();
    expect(stored(DRAFT_B, 'App/index.tsx')).toBe('export const Title = "B2";\n');
    expect(stored(DRAFT_A, 'App/index.tsx')).toBe('export const Title = "A2";\n');
    expect(appJson().version.id).toBe(DRAFT_B);
  });

  it("one build's uninstalled writes on branch A are not installed into branch B", async () => {
    await read(BRANCH_A);
    const w = await write(BRANCH_A, { files: [{ path: 'frontend/src/App/Reports.tsx', content: 'export const Reports = "A only";\n' }] });
    expect(w.isError).toBeFalsy();
    resetCodeSessionForTests(); // build A stopped before its install; build B starts

    const r = await read(BRANCH_B, ['frontend/src/App/index.tsx']);
    expect(r.isError).toBeFalsy();
    expect(json(r).before_pull_copy).toMatch(/\.tooljet\/before-pull/);
    expect((await editTitle(BRANCH_B, '"B"', '"B2"')).isError).toBeFalsy();
    expect((await install(BRANCH_B)).isError).toBeFalsy();
    expect(stored(DRAFT_B, 'App/Reports.tsx')).toBeUndefined();
    expect(stored(DRAFT_B, 'App/index.tsx')).toBe('export const Title = "B2";\n');
    // A's work is kept beside the project, never thrown away.
    const kept = readdirSync(join(project(), '.tooljet', 'before-pull'));
    expect(kept.some((k) => existsSync(join(project(), '.tooljet', 'before-pull', k, 'frontend/src/App/Reports.tsx')))).toBe(true);
  });

  it("changes nothing when the other branch's code cannot be loaded after a switch", async () => {
    checkedOut(DRAFT_A, 'export const Title = "A local";\n', DRAFT_A);
    writeFileSync(marker(), JSON.stringify({ versionId: DRAFT_A }));
    writeFileSync(join(base, 'fail-next-pull'), '1');
    const w = await editTitle(BRANCH_B, '"A local"', '"B2"');
    expect(w.isError).toBe(true);
    expect(text(w)).toMatch(/branch draft could not be loaded into the project, so nothing was changed/);
    expect(local('App/index.tsx')).toBe('export const Title = "A local";\n');
    expect(calls().some((c) => c[1] === 'dev')).toBe(false);
    // The next calls load B's code before anything is written.
    expect(json(await read(BRANCH_B, ['frontend/src/App/index.tsx'])).files['frontend/src/App/index.tsx']).toBe('export const Title = "B";\n');
    const again = await editTitle(BRANCH_B, '"B"', '"B2"');
    expect(again.isError).toBeFalsy();
    expect(local('App/index.tsx')).toBe('export const Title = "B2";\n');
  });

  it('refuses when the branch draft has no stored code and the folder holds another branch\'s code', async () => {
    rmSync(join(store(DRAFT_A), 'store.json'));
    const w = await editTitle(BRANCH_A, '"B"', '"A2"');
    expect(w.isError).toBe(true);
    expect(text(w)).toMatch(/has no stored code, and the project holds another branch's code/);
    expect(local('App/index.tsx')).toBe('export const Title = "B";\n');
  });

  it("adds a dependency to the request's branch draft, after loading its code", async () => {
    await onBranch(BRANCH_A, () => codeAppAddDependencyTool(context()).handler({ name: 'desk', packages: [], remove: ['left-pad'] } as any));
    // Before the package step, the folder pins A's draft and holds A's code.
    expect(appJson().version.id).toBe(DRAFT_A);
    expect(local('App/index.tsx')).toBe('export const Title = "A";\n');
    expect(calls()[0]).toEqual(['app', 'source-pull', `@${DRAFT_A}`]);
  });
});

describe('default-branch and git-off requests keep the CLI choosing, as before', () => {
  it('pins nothing for a default-branch draft', async () => {
    checkedOut(DRAFT_MAIN, 'export const Title = "main";\n');
    lastUsed(DRAFT_MAIN);
    const r = await read(BRANCH_MAIN, ['frontend/src/App/index.tsx']);
    expect(r.isError).toBeFalsy();
    expect(json(r).sync_warning).toBeUndefined();
    expect(appJson().version).toBeUndefined();
    expect(existsSync(marker())).toBe(false);
    expect(calls().every((c) => c.at(-1) === `@${DRAFT_MAIN}`)).toBe(true);
  });

  it('asks ToolJet nothing more for a request with no branch and no pin of its own', async () => {
    checkedOut(DRAFT_MAIN, 'export const Title = "main";\n');
    lastUsed(DRAFT_MAIN);
    const reads = appReads.length;
    const r = await read(undefined);
    expect(r.isError).toBeFalsy();
    expect(json(r).sync_warning).toBeUndefined();
    expect(appReads.length - reads).toBe(1); // the permission check only
    expect(appJson().version).toBeUndefined();
  });

  it('leaves a version someone checked out alone', async () => {
    checkedOut(DRAFT_MAIN, 'export const Title = "main";\n', DRAFT_MAIN);
    expect((await read(BRANCH_MAIN)).isError).toBeFalsy();
    expect(appJson().version).toEqual({ id: DRAFT_MAIN, name: DRAFT_MAIN });
  });

  it("takes away this server's own pin when a request comes from the default branch", async () => {
    checkedOut(DRAFT_A, 'export const Title = "A";\n', DRAFT_A);
    writeFileSync(marker(), JSON.stringify({ versionId: DRAFT_A }));
    lastUsed(DRAFT_MAIN);
    const r = await read(BRANCH_MAIN, ['frontend/src/App/index.tsx']);
    expect(r.isError).toBeFalsy();
    expect(json(r).sync_warning).toBeUndefined();
    expect(appJson().version).toBeUndefined();
    expect(existsSync(marker())).toBe(false);
    expect(json(r).files['frontend/src/App/index.tsx']).toBe('export const Title = "main";\n');
  });
});

describe('a call that names its version works on that version (several drafts, no git sync)', () => {
  // The CLI's own choice is the app's editing version: the most recently changed draft, not the one open in the editor.
  beforeEach(() => {
    seed(DRAFT_V2, 'export const Title = "v2";\n');
    seed(RELEASED, 'export const Title = "released";\n');
    lastUsed(DRAFT_MAIN);
    checkedOut(DRAFT_MAIN, 'export const Title = "main";\n');
  });
  const readV = (versionId: string) =>
    onBranch(undefined, () => codeAppReadFilesTool(context()).handler({ name: 'desk', version_id: versionId, paths: ['frontend/src/App/index.tsx'] } as any));
  const editV = (versionId: string, from: string, to: string) =>
    onBranch(undefined, () =>
      codeAppWriteFilesTool(context()).handler({ name: 'desk', version_id: versionId, edits: [{ path: 'frontend/src/App/index.tsx', find: from, replace: to }] } as any)
    );
  const installV = (versionId: string) => onBranch(undefined, () => codeAppInstallTool(context()).handler({ name: 'desk', version_id: versionId } as any));

  it('an edit asked on the older draft open in the editor lands in it, not in the newest draft', async () => {
    const r = await readV(DRAFT_V2);
    expect(r.isError).toBeFalsy();
    expect(json(r).files['frontend/src/App/index.tsx']).toBe('export const Title = "v2";\n');
    expect((await editV(DRAFT_V2, '"v2"', '"Hello"')).isError).toBeFalsy();
    expect((await installV(DRAFT_V2)).isError).toBeFalsy();

    expect(stored(DRAFT_V2, 'App/index.tsx')).toBe('export const Title = "Hello";\n');
    expect(stored(DRAFT_MAIN, 'App/index.tsx')).toBe('export const Title = "main";\n');
    expect(appJson().version.id).toBe(DRAFT_V2);
    expect(calls().every((c) => c.at(-1) === `@${DRAFT_V2}`)).toBe(true);
    // The named version is the one to work on: no move to "the app's draft".
    expect(calls().some((c) => c[1] === 'checkout')).toBe(false);
  });

  it('checks source access for each requested draft even when the default draft is cached', async () => {
    const caller = context();
    caller.client.codeSourceAccess = async (_app, id) => ({ read: id === DRAFT_MAIN, write: false });
    const reader = codeAppReadFilesTool(caller);
    await onBranch(undefined, async () => {
      expect((await reader.handler({ name: 'desk', version_id: DRAFT_MAIN })).isError).toBeFalsy();
      const denied = await reader.handler({ name: 'desk', version_id: DRAFT_V2 });
      expect(denied.isError).toBe(true);
      expect(appJson().version.id).toBe(DRAFT_MAIN);
    });
  });

  it('does not reuse another caller’s version lookup when ToolJet denies the requested draft', async () => {
    expect((await readV(DRAFT_V2)).isError).toBeFalsy();
    const caller = context();
    caller.credential = { sessionToken: 'review-session' };
    caller.client.getAppSummary = async () => { throw new Error('Draft unavailable'); };
    const denied = await onBranch(undefined, () => codeAppReadFilesTool(caller).handler({
      name: 'desk', version_id: DRAFT_V2, paths: ['frontend/src/App/index.tsx'],
    }));
    expect(denied.isError).toBe(true);
    expect(text(denied)).toMatch(/Draft unavailable/);
  });

  it('reads a released version but refuses to change it', async () => {
    expect(json(await readV(RELEASED)).files['frontend/src/App/index.tsx']).toBe('export const Title = "released";\n');
    const w = await editV(RELEASED, '"released"', '"x"');
    expect(w.isError).toBe(true);
    expect(text(w)).toMatch(/is released or locked, so its code cannot be changed/);
    expect(local('App/index.tsx')).toBe('export const Title = "released";\n');
    expect(calls().some((c) => c[1] === 'dev')).toBe(false);
  });

  it("refuses another branch's version, and a version ToolJet does not serve, before touching the folder", async () => {
    const other = await onBranch(BRANCH_A, () =>
      codeAppWriteFilesTool(context()).handler({ name: 'desk', version_id: DRAFT_B, files: [{ path: 'frontend/src/App/x.tsx', content: 'x' }] } as any)
    );
    expect(other.isError).toBe(true);
    expect(text(other)).toMatch(/branch/i);
    const unknown = await editV('0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0bff', '"main"', '"x"');
    expect(unknown.isError).toBe(true);
    expect(appJson().version).toBeUndefined();
    expect(calls()).toEqual([]);
  });

  it('a later call that names no version goes back to the CLI choosing', async () => {
    expect((await readV(DRAFT_V2)).isError).toBeFalsy();
    expect(appJson().version.id).toBe(DRAFT_V2);
    const r = await read(undefined, ['frontend/src/App/index.tsx']);
    expect(r.isError).toBeFalsy();
    expect(appJson().version).toBeUndefined();
    expect(existsSync(marker())).toBe(false);
    expect(json(r).files['frontend/src/App/index.tsx']).toBe('export const Title = "main";\n');
  });
});
