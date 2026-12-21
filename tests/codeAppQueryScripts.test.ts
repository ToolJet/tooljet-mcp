import { describe, expect, it, vi } from 'vitest';
import { checkQueryScripts } from '../src/codeAppQueryScripts.js';
import { createClient, type ToolJetClient } from '../src/tooljetClient.js';
import type { Auth } from '../src/auth.js';
import { addQueriesTool } from '../src/tools/addQueries.js';
import { addQueryTool } from '../src/tools/addQuery.js';
import { updateQueryTool } from '../src/tools/updateQuery.js';
import { lintAppSpecTool } from '../src/tools/lintAppSpec.js';
import { applyAppPhaseTool } from '../src/tools/applyAppPhase.js';
import { storeAppPlan } from '../src/appPlanStore.js';

const version = 'version-a';
const app = 'app-a';
const script = { datasource_id: 'calc', name: 'estimate', options: { code: 'return 3;' } };
const draft = { app_id: app, version_id: version, build_mode: 'code', queries: [], pages: [], events: [] };

function fixture() {
  const mock = {
    getAppSummary: vi.fn().mockResolvedValue(draft),
    getQueryAppSummary: vi.fn().mockResolvedValue(draft),
    codeAppsRefuseScripts: vi.fn().mockResolvedValue(true),
    listDatasources: vi.fn().mockResolvedValue([
      { id: 'calc', kind: 'runjs', name: 'Calculator' }, { id: 'feed', kind: 'restapi', name: 'Observations' },
    ]),
    listTables: vi.fn().mockResolvedValue([]),
    getQuery: vi.fn().mockResolvedValue({ id: 'saved', data_source_id: 'feed', options: {} }),
    renameApp: vi.fn(), createQuery: vi.fn(), createQueries: vi.fn(), updateQuery: vi.fn(), updateQueryDatasource: vi.fn(),
  };
  return { mock, client: mock as unknown as ToolJetClient };
}

describe('script writes to code apps', () => {
  it.each(['runjs', 'runpy'])('rejects a new %s query', async kind => {
    const { client } = fixture();
    expect(await checkQueryScripts(client, version, app, [{ name: 'summary', kind, options: {} }])).toHaveLength(1);
  });

  it('rejects a single create and the whole mixed batch using the resolved datasource kind', async () => {
    const { mock, client } = fixture();
    const disguised = { ...script, kind: 'restapi' };
    const single = await addQueryTool(client).handler({ ...disguised, version_id: version });
    const batch = await addQueriesTool(client).handler({ version_id: version, queries: [
      { name: 'observations', datasource_id: 'feed', options: { method: 'get', url: 'https://example.org/observations' } },
      disguised,
    ] });
    for (const result of [single, batch]) expect(result.content[0]?.text).toContain('Move this logic');
    expect(mock.createQuery).not.toHaveBeenCalled();
    expect(mock.createQueries).not.toHaveBeenCalled();
  });

  it('rejects a repoint before either write and a version-only update enabling a transformation', async () => {
    const { mock, client } = fixture();
    mock.getAppSummary.mockResolvedValue({ ...draft, queries: [{ id: 'saved', name: 'weekly', data_source_id: 'feed' }] });
    const update = updateQueryTool(client);
    const move = await update.handler({ app_id: app, version_id: version, query_id: 'saved', datasource_id: 'calc', options: script.options });
    expect(move.content[0]?.text).toContain('Move this logic');
    const enable = await update.handler({ version_id: version, query_id: 'saved', options: { enableTransformation: 'true' } });
    expect(enable.content[0]?.text).toContain('Move this logic');
    expect(mock.updateQueryDatasource).not.toHaveBeenCalled();
    expect(mock.updateQuery).not.toHaveBeenCalled();
  });

  it('preserves existing scripts and permits disabling transformations without a policy lookup', async () => {
    const { mock, client } = fixture();
    const stored = { id: 'saved', kind: 'runjs', data_source_id: 'calc', options: { enableTransformation: true } };
    for (const options of [{ enableTransformation: true }, { enableTransformation: false }, {}]) {
      expect(await checkQueryScripts(client, version, app, [{ name: 'weekly', kind: 'runjs', dataSourceId: 'calc', stored, options }])).toEqual([]);
    }
    expect(mock.getQueryAppSummary).not.toHaveBeenCalled();
    expect(mock.codeAppsRefuseScripts).not.toHaveBeenCalled();
  });

  it('refuses a restricted plan at lint and rechecks an older token before renaming the app', async () => {
    const { mock, client } = fixture();
    const spec = { app_id: app, version_id: version, app_name: 'Field journal', queries: [script] };
    const lint = await lintAppSpecTool(client).handler(spec);
    expect(JSON.parse(lint.content[0]!.text)).toMatchObject({ ok: false, errors: [expect.stringContaining('Move this logic')] });
    const { plan_token } = storeAppPlan(spec, { ok: true, errors: [], warnings: [], checked: [] } as never);
    const result = await applyAppPhaseTool(client).handler({ app_id: app, version_id: version, plan_token });
    expect(result.content[0]?.text).toContain('Move this logic');
    expect(mock.renameApp).not.toHaveBeenCalled();
    expect(mock.createQueries).not.toHaveBeenCalled();
  });

  it('updates legacy query code and options in place through update_query', async () => {
    const { mock, client } = fixture();
    mock.getAppSummary.mockResolvedValue({ ...draft, queries: [
      { id: 'saved', kind: 'runjs', data_source_id: 'calc', options: { enableTransformation: true } },
    ] });
    const result = await updateQueryTool(client).handler({ app_id: app, version_id: version, query_id: 'saved',
      options: { code: 'return 8;', enableTransformation: true } });
    expect(result.isError, result.content[0]?.text).toBeFalsy();
    expect(mock.updateQuery).toHaveBeenCalledOnce();
    expect(mock.codeAppsRefuseScripts).not.toHaveBeenCalled();
  });

  it('collects script errors alongside other plan errors', async () => {
    const { client } = fixture();
    const result = await lintAppSpecTool(client).handler({ app_id: app, version_id: version, queries: [
      script, { name: 'absent', datasource_id: 'unknown', options: {} },
    ] });
    const { errors, plan_token } = JSON.parse(result.content[0]!.text);
    expect(errors.join(' ')).toContain('is not available');
    expect(errors.join(' ')).toContain('Move this logic');
    expect(plan_token).toBeUndefined();
  });

  it('resolves a non-dashboard visual draft without app_id', async () => {
    const auth = { authedFetch: async (path: string) => {
      if (path === '/api/apps?all=true&type=front-end') return Response.json({ apps: [{ id: app, editing_version: { id: 'other' } }] });
      if (path.startsWith('/api/apps?')) return Response.json({ apps: [] });
      if (path === `/api/apps/${app}/versions?includeDefaultBranchVersions=true`) return Response.json({ versions: [{ id: version }] });
      if (path === `/api/v2/apps/${app}/versions/${version}?mode=edit`) return Response.json({ id: app, build_mode: 'visual', editing_version: { id: version } });
      throw new Error(path);
    } } as Auth;
    const client = createClient(auth, { apiUrl: 'https://example.org', appUrl: 'https://example.org' });
    expect(await checkQueryScripts(client, version, undefined, [{ name: 'forecast', kind: 'runjs', options: {} }])).toEqual([]);
  });

  it.each([
    ['code', 'on', 'true', true], ['code', 'viewer', 'true', true], ['code', 'off', 'true', false],
    ['code', undefined, undefined, true], ['code', 'OFF', false, true],
    ['code', 'on', 'false', false], ['visual', 'on', 'true', false],
  ] as const)('uses the target version and resolved instance config (%s, %s, %s)', async (mode, isolation, strict, blocked) => {
    const reads: string[] = [];
    const auth = { authedFetch: async (path: string) => {
      reads.push(path);
      if (path === '/api/apps?all=true&type=front-end') return Response.json({ apps: [{ id: app, editing_version: { id: version } }] });
      if (path === `/api/v2/apps/${app}/versions/${version}?mode=edit`) return Response.json({ id: app, buildMode: mode, editing_version: { id: version } });
      if (path === '/api/config') return Response.json({ CODE_MODE_ISOLATION: isolation, CODE_MODE_STRICT_BINDINGS: strict });
      throw new Error(path);
    } } as Auth;
    const client = createClient(auth, { apiUrl: 'https://example.org', appUrl: 'https://example.org' });
    const errors = await checkQueryScripts(client, version, undefined, [{ name: 'sample', kind: 'runpy', options: {} }]);
    expect(errors.length).toBe(blocked ? 1 : 0);
    expect(reads.includes('/api/config')).toBe(mode === 'code');
  });
});
