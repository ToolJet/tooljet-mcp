// An app with several drafts: ToolJet's default editing version (GET /api/apps/:id) is the most recently updated
// draft, not the one the caller is writing. Tools that take a version_id used to check their write against the
// default draft, so a write to any other draft failed ("Page ... does not exist") or was reported as a version
// mismatch. Every tool that takes a version_id must read that version.
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { withBranchContext } from '../src/config.js';
import { createClient, VersionMismatchError, type ToolJetClient } from '../src/tooljetClient.js';
import { getAppSummaryTool } from '../src/tools/getAppSummary.js';
import { addComponentBatchesTool } from '../src/tools/addComponentBatches.js';
import { addComponentsTool } from '../src/tools/addComponents.js';
import { addEventsTool } from '../src/tools/addEvents.js';
import { addQueryLifecyclesTool } from '../src/tools/addQueryLifecycles.js';
import { applyAppPhaseTool } from '../src/tools/applyAppPhase.js';
import { codeAppDataTool } from '../src/tools/codeAppData.js';
import { deleteComponentsTool } from '../src/tools/deleteComponents.js';
import { deletePageTool } from '../src/tools/deletePage.js';
import { deleteQueryTool } from '../src/tools/deleteQuery.js';
import { lintAppSpecTool } from '../src/tools/lintAppSpec.js';
import { updateComponentsTool } from '../src/tools/updateComponents.js';
import { updateEventsTool } from '../src/tools/updateEvents.js';
import { updateLayoutTool } from '../src/tools/updateLayout.js';

const APP = '0a0a0a0a-0000-4000-8000-00000000000a';
const PINNED = '0b0b0b0b-0000-4000-8000-00000000000b';
const DEFAULT = '0c0c0c0c-0000-4000-8000-00000000000c';
const own = (versionId: string, id: string) => `${id}-${versionId}`;

function summaryFor(versionId: string) {
  return {
    app_id: APP, name: 'Ledger', version_id: versionId, build_mode: 'visual',
    component_library: { library: 'ui1', source: 'saved' }, component_libraries: [],
    pages: [{ id: own(versionId, 'overview'), name: 'Overview', handle: 'overview', components: [
      { id: own(versionId, 'summary'), name: 'summaryText', type: 'Text', properties: { text: { value: 'Totals' } }, layouts: {} },
      { id: own(versionId, 'panel'), name: 'detailPanel', type: 'Container', properties: {}, layouts: {} },
    ] }],
    queries: [{ id: own(versionId, 'rows'), name: 'loadRows', kind: 'runjs', options: { code: 'return [];' } }],
    events: [{ id: own(versionId, 'evt'), name: 'onPageLoad', sourceId: own(versionId, 'overview'), target: 'page',
      event: { eventId: 'onPageLoad', actionId: 'run-query', queryName: 'loadRows' } }],
  };
}

/** Any client method resolves; getAppSummary answers like ToolJet: the default draft unless a version is named. */
function multiDraftClient() {
  const getAppSummary = vi.fn(async (_appId: string, versionId?: string) => summaryFor(versionId || DEFAULT));
  const methods: Record<string, any> = {
    getAppSummary,
    listTables: vi.fn(async () => []),
    listDatasources: vi.fn(async () => []),
    createComponents: vi.fn(async (params: { components: unknown[] }) => params.components.map((_, i) => ({ component_id: `new-${i}` }))),
  };
  const client = new Proxy(methods, { get: (target, key: string) => (target[key] ??= vi.fn(async () => ({}))) });
  return { client: client as unknown as ToolJetClient, getAppSummary, methods };
}

const pinned = { app_id: APP, version_id: PINNED };
const page = own(PINNED, 'overview');
const text = (name: string, parent?: string) => ({
  name, type: 'Text', ...(parent ? { parent } : {}), properties: { text: 'Balance' }, layout: { top: 0, left: 0, width: 10, height: 4 },
});
type ToolFactory = (client: ToolJetClient) => { inputSchema: Record<string, z.ZodTypeAny>; handler: (args: any) => Promise<unknown> };
const cases: Array<[string, ToolFactory, Record<string, unknown>]> = [
  ['update_components', updateComponentsTool as ToolFactory, { ...pinned, page_id: page, updates: [{ component_id: own(PINNED, 'summary'), definition: { properties: { text: { value: 'Balances' } } } }] }],
  ['update_layout', updateLayoutTool as ToolFactory, { ...pinned, page_id: page, layouts: [{ component_id: own(PINNED, 'summary'), desktop: { top: 12, left: 0, width: 10, height: 4 } }] }],
  ['delete_components', deleteComponentsTool as ToolFactory, { ...pinned, page_id: page, component_ids: [own(PINNED, 'summary')], confirm: true }],
  ['delete_page', deletePageTool as ToolFactory, { ...pinned, page_id: page, confirm: true }],
  ['delete_query', deleteQueryTool as ToolFactory, { ...pinned, query_id: own(PINNED, 'rows'), confirm: true }],
  ['add_components', addComponentsTool as ToolFactory, { ...pinned, page_id: page, components: [text('noteText', 'detailPanel')] }],
  ['add_component_batches', addComponentBatchesTool as ToolFactory, { ...pinned, pages: [page, 'second-page'].map((page_id, i) => ({ page_id, components: [text(`note${i}`, 'detailPanel')] })) }],
  ['add_events', addEventsTool as ToolFactory, { ...pinned, events: [{ source_id: page, source_type: 'page', trigger: 'onPageLoad', action: { actionId: 'run-query', queryId: own(PINNED, 'rows'), queryName: 'loadRows' } }] }],
  ['update_events', updateEventsTool as ToolFactory, { ...pinned, events: [{ event_id: own(PINNED, 'evt'), name: 'onPageLoad', event: { eventId: 'onPageLoad', actionId: 'run-query', queryId: own(PINNED, 'rows'), queryName: 'loadRows', debounce: 100 } }] }],
  ['add_query_lifecycles', addQueryLifecyclesTool as ToolFactory, { ...pinned, lifecycles: [{ query_id: own(PINNED, 'rows'), success_alert: { message: 'Loaded', alert_type: 'info' } }] }],
  ['code_app_data', codeAppDataTool as ToolFactory, { ...pinned, queries: [{ name: 'countRows', table_ref: 'ledger_rows', options: { operation: 'list_rows' } }] }],
  ['lint_app_spec', lintAppSpecTool as ToolFactory, { ...pinned, pages: [{ name: 'Overview', icon: 'IconHome', components: [] }] }],
];

describe('tools read the version they were asked to work on', () => {
  it.each(cases)('%s takes a schema-valid input and reads the app at version_id, never the default draft', async (_name, make, args) => {
    const { client, getAppSummary } = multiDraftClient();
    const tool = make(client);
    const parsed = z.object(tool.inputSchema).safeParse(args);
    expect(parsed.success, parsed.success ? '' : parsed.error.message).toBe(true);
    await tool.handler(args).catch(() => undefined);
    expect(getAppSummary).toHaveBeenCalled();
    for (const call of getAppSummary.mock.calls) expect(call).toEqual([APP, PINNED]);
  });

  it.each([
    ['update_components', 'updateComponents'],
    ['add_events', 'createEvents'],
    ['update_events', 'updateEvents'],
  ])('%s writes the pinned draft while another draft is the default', async (name, method) => {
    const { client, methods } = multiDraftClient();
    const [, make, args] = cases.find(([tool]) => tool === name)!;
    const result = await make(client).handler(args);
    expect(JSON.stringify(result)).not.toMatch(/does not exist|not found|different editing version/i);
    expect(methods[method]).toHaveBeenCalledWith(expect.objectContaining({ versionId: PINNED }));
  });

  it('lint_app_spec does not report the default draft as a version mismatch', async () => {
    const { client } = multiDraftClient();
    const result = await lintAppSpecTool(client).handler(cases.at(-1)![2] as never);
    expect(JSON.stringify(result)).not.toMatch(/editing version is/);
  });

  it('a plan linted without version_id is bound to the draft it was checked against', async () => {
    const { client, methods } = multiDraftClient();
    const linted = await lintAppSpecTool(client).handler({ app_id: APP, pages: [{ name: 'Archive', icon: 'IconArchive', components: [] }] } as never);
    const token = JSON.parse((linted as { content: Array<{ text: string }> }).content[0]!.text).plan_token as string;
    expect(token).toBeTruthy();
    const applied = await applyAppPhaseTool(client).handler({ app_id: APP, version_id: PINNED, plan_token: token });
    expect(JSON.stringify(applied)).toMatch(new RegExp(`Plan version_id \\\\"${DEFAULT}\\\\" does not match \\\\"${PINNED}\\\\"`));
    expect(methods.createPages).toBeUndefined();
  });

  it('delete_page refuses the pinned draft\'s home page even when it is not named Home', async () => {
    const { client, getAppSummary, methods } = multiDraftClient();
    getAppSummary.mockImplementation(async (_appId: string, versionId?: string) => ({ ...summaryFor(versionId || DEFAULT), home_page_id: page }));
    const result = await deletePageTool(client).handler({ ...pinned, page_id: page, confirm: true }) as { isError?: boolean; content: Array<{ text: string }> };
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/this version's home page/);
    expect(methods.deletePage).toBeUndefined();
  });

  it.each([undefined, ''])('a plan linted with version_id %j is bound to the default draft it was checked against', async (version) => {
    const { client } = multiDraftClient();
    const linted = await lintAppSpecTool(client).handler({ app_id: APP, version_id: version, pages: [{ name: 'Archive', icon: 'IconArchive', components: [] }] } as never);
    const token = JSON.parse((linted as { content: Array<{ text: string }> }).content[0]!.text).plan_token as string;
    const applied = await applyAppPhaseTool(client).handler({ app_id: APP, version_id: PINNED, plan_token: token });
    expect(JSON.stringify(applied)).toContain(`does not match`);
  });

  it('a plan linted with an uppercase version id applies to the same draft spelled in lowercase', async () => {
    const { client } = multiDraftClient();
    const linted = await lintAppSpecTool(client).handler({ app_id: APP, version_id: PINNED.toUpperCase(), pages: [{ name: 'Archive', icon: 'IconArchive', components: [] }] } as never);
    const token = JSON.parse((linted as { content: Array<{ text: string }> }).content[0]!.text).plan_token as string;
    const applied = await applyAppPhaseTool(client).handler({ app_id: APP, version_id: PINNED, plan_token: token });
    expect(JSON.stringify(applied)).not.toContain('does not match');
  });

  it('refuses a version from another branch before any write', async () => {
    const { client, getAppSummary, methods } = multiDraftClient();
    getAppSummary.mockImplementation(async (_appId: string, versionId?: string) => ({ ...summaryFor(versionId || DEFAULT), branch_id: 'branch-other' }));
    const plan = { app_id: APP, version_id: PINNED, app_name: 'Ledger two', pages: [{ name: 'Archive', icon: 'IconArchive', components: [] }] };
    await withBranchContext('branch-active', async () => {
      const linted = await lintAppSpecTool(client).handler(plan as never) as { isError?: boolean; content: Array<{ text: string }> };
      expect(linted.isError).toBe(true);
      expect(linted.content[0]!.text).toMatch(/belongs to branch "branch-other", not the active branch "branch-active"/);
    });
    const token = await withBranchContext('branch-active', async () => {
      getAppSummary.mockImplementation(async (_appId: string, versionId?: string) => summaryFor(versionId || DEFAULT));
      const linted = await lintAppSpecTool(client).handler(plan as never);
      return JSON.parse((linted as { content: Array<{ text: string }> }).content[0]!.text).plan_token as string;
    });
    getAppSummary.mockImplementation(async (_appId: string, versionId?: string) => ({ ...summaryFor(versionId || DEFAULT), branch_id: 'branch-other' }));
    const applied = await withBranchContext('branch-active', () => applyAppPhaseTool(client).handler({ app_id: APP, version_id: PINNED, plan_token: token }));
    expect(JSON.stringify(applied)).toMatch(/belongs to branch/);
    expect(methods.renameApp).toBeUndefined();
    expect(methods.createPages).toBeUndefined();
  });

  it.each(cases.filter(([name]) => name !== 'lint_app_spec'))('%s refuses a version from another branch before writing', async (_name, make, args) => {
    const { client, getAppSummary, methods } = multiDraftClient();
    getAppSummary.mockImplementation(async (_appId: string, versionId?: string) => ({ ...summaryFor(versionId || DEFAULT), branch_id: 'branch-other' }));
    const result = await withBranchContext('branch-active', () => make(client).handler(args)) as { isError?: boolean; content: Array<{ text: string }> };
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/belongs to branch "branch-other"/);
    const writes = Object.keys(methods).filter((key) => !['getAppSummary', 'listTables', 'listDatasources'].includes(key) && methods[key].mock.calls.length);
    expect(writes).toEqual([]);
  });

  it('compares branch ids without regard to case', async () => {
    const { client, getAppSummary, methods } = multiDraftClient();
    getAppSummary.mockImplementation(async (_appId: string, versionId?: string) => ({ ...summaryFor(versionId || DEFAULT), branch_id: 'abcdef01-0000-4000-8000-000000000001' }));
    const [, make, args] = cases[0]!;
    const result = await withBranchContext('ABCDEF01-0000-4000-8000-000000000001', () => make(client).handler(args));
    expect(JSON.stringify(result)).not.toMatch(/belongs to branch/);
    expect(methods.updateComponents).toHaveBeenCalled();
  });

  it('with no branch named, a write to a feature-branch version is refused; with its branch named it goes ahead', async () => {
    const { client, getAppSummary } = multiDraftClient();
    getAppSummary.mockImplementation(async (_appId: string, versionId?: string) => ({ ...summaryFor(versionId || DEFAULT), branch_id: 'branch-feature', version_type: 'branch' }));
    const lint = () => lintAppSpecTool(client).handler({ ...pinned, pages: [{ name: 'Archive', icon: 'IconArchive', components: [] }] } as never) as Promise<{ isError?: boolean; content: Array<{ text: string }> }>;
    const unnamed = await lint();
    expect(unnamed.isError).toBe(true);
    expect(unnamed.content[0]!.text).toMatch(/feature branch: pass its branch_id/);
    expect((await withBranchContext('branch-feature', lint)).isError).not.toBe(true);
  });

  it('refuses to write a git placeholder version ToolJet has not loaded', async () => {
    const { client, getAppSummary, methods } = multiDraftClient();
    getAppSummary.mockImplementation(async (_appId: string, versionId?: string) => ({ ...summaryFor(versionId || DEFAULT), is_stub: true }));
    const [, make, args] = cases[0]!;
    const result = await make(client).handler(args) as { isError?: boolean; content: Array<{ text: string }> };
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/git placeholder/);
    expect(methods.updateComponents).toBeUndefined();
  });

  it('get_app_summary reports the version\'s home page by default', async () => {
    const { client, getAppSummary } = multiDraftClient();
    getAppSummary.mockImplementation(async (_appId: string, versionId?: string) => ({ ...summaryFor(versionId || DEFAULT), home_page_id: page }));
    const result = await getAppSummaryTool(client).handler({ ...pinned, sections: ['pages'], include_components: false } as never) as { content: Array<{ text: string }> };
    expect(JSON.parse(result.content[0]!.text)).toMatchObject({ home_page_id: page });
  });

  it.each([
    ['add_components', addComponentsTool as ToolFactory],
    ['add_component_batches', addComponentBatchesTool as ToolFactory],
  ])('%s refuses to write when ToolJet serves another draft', async (name, make) => {
    const { client, getAppSummary, methods } = multiDraftClient();
    getAppSummary.mockRejectedValue(new VersionMismatchError(`requested version ${PINNED}, but the response identified ${DEFAULT}.`));
    const result = await make(client).handler(cases.find(([tool]) => tool === name)![2]) as { isError?: boolean };
    expect(result.isError).toBe(true);
    expect(methods.createComponents).not.toHaveBeenCalled();
  });
});

describe('page writes read the pages of the version they write', () => {
  const config = { tooljetUrl: 'https://tj.example', appUrl: 'https://tj.example' } as never;
  const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body), headers: new Headers() });
  const authWith = (authedFetch: ReturnType<typeof vi.fn>) =>
    ({ authedFetch, getOrganizationId: vi.fn(async () => 'org1'), getOrganizationSlug: vi.fn(async () => 'ws') });

  it('add_pages appends after the pinned draft\'s pages', async () => {
    const authedFetch = vi.fn()
      .mockResolvedValueOnce(json({ id: APP, editing_version: { id: PINNED }, pages: [{ id: 'home', name: 'Home', index: 1 }, { id: 'overview', name: 'Overview', index: 2 }] }))
      .mockResolvedValueOnce(json({}, 201));
    const [created] = await createClient(authWith(authedFetch) as never, config).createPages({ appId: APP, versionId: PINNED, pages: [{ name: 'Archive' }] });
    expect(authedFetch.mock.calls[0]![0]).toBe(`/api/v2/apps/${APP}/versions/${PINNED}?mode=edit`);
    expect(created).toMatchObject({ index: 3 });
  });

  it('accepts the version ToolJet serves when only the UUID casing differs', async () => {
    const authedFetch = vi.fn().mockResolvedValueOnce(json({ id: APP, editing_version: { id: PINNED, homePageId: 'landing' }, pages: [] }));
    const summary = await createClient(authWith(authedFetch) as never, config).getAppSummary(APP, PINNED.toUpperCase());
    expect(summary).toMatchObject({ version_id: PINNED, home_page_id: 'landing' });
  });

  it('resolves an app slug before the versioned read', async () => {
    const authedFetch = vi.fn()
      .mockResolvedValueOnce(json({ message: 'Internal server error' }, 500))
      .mockResolvedValueOnce(json({ id: APP, editing_version: { id: DEFAULT }, pages: [] }))
      .mockResolvedValueOnce(json({ id: APP, editing_version: { id: PINNED }, pages: [] }));
    const summary = await createClient(authWith(authedFetch) as never, config).getAppSummary('ledger-app', PINNED);
    expect(authedFetch.mock.calls.map(([path]) => path)).toEqual([
      `/api/v2/apps/ledger-app/versions/${PINNED}?mode=edit`, '/api/apps/ledger-app', `/api/v2/apps/${APP}/versions/${PINNED}?mode=edit`,
    ]);
    expect(summary.version_id).toBe(PINNED);
  });

  it('retries a slug with the app id when the versioned endpoint serves another version', async () => {
    const authedFetch = vi.fn()
      .mockResolvedValueOnce(json({ id: APP, editing_version: { id: DEFAULT }, pages: [] }))
      .mockResolvedValueOnce(json({ id: APP, editing_version: { id: DEFAULT }, pages: [] }))
      .mockResolvedValueOnce(json({ id: APP, editing_version: { id: PINNED }, pages: [] }));
    const summary = await createClient(authWith(authedFetch) as never, config).getAppSummary('ledger-app', PINNED);
    expect(authedFetch.mock.calls.map(([path]) => path)).toEqual([
      `/api/v2/apps/ledger-app/versions/${PINNED}?mode=edit`, '/api/apps/ledger-app', `/api/v2/apps/${APP}/versions/${PINNED}?mode=edit`,
    ]);
    expect(summary.version_id).toBe(PINNED);
  });

  it('marks the released version read-only even when ToolJet does not freeze the editor', async () => {
    const authedFetch = vi.fn().mockResolvedValueOnce(json({ id: APP, currentVersionId: PINNED, should_freeze_editor: false, editing_version: { id: PINNED }, pages: [] }));
    const summary = await createClient(authWith(authedFetch) as never, config).getAppSummary(APP, PINNED);
    expect(summary.editor_frozen).toBe(true);
  });

  it('add_pages refuses a git placeholder version before any write', async () => {
    const authedFetch = vi.fn().mockResolvedValueOnce(json({ id: APP, editing_version: { id: PINNED, isStub: true }, pages: [] }));
    await expect(createClient(authWith(authedFetch) as never, config).createPages({ appId: APP, versionId: PINNED, pages: [{ name: 'Archive' }] }))
      .rejects.toThrow(/git placeholder/);
    expect(authedFetch).toHaveBeenCalledTimes(1);
  });

  it('update_pages refuses a version from another branch before any write', async () => {
    const authedFetch = vi.fn().mockResolvedValueOnce(json({ id: APP, editing_version: { id: PINNED, branchId: 'branch-other' }, pages: [{ id: 'p', name: 'Overview', index: 1 }] }));
    await expect(withBranchContext('branch-active', () => createClient(authWith(authedFetch) as never, config)
      .updatePages({ appId: APP, versionId: PINNED, updates: [{ pageId: 'p', name: 'Summary' }] })))
      .rejects.toThrow(/belongs to branch "branch-other", not the active branch "branch-active"/);
    expect(authedFetch).toHaveBeenCalledTimes(1);
  });

  it('update_pages refuses when ToolJet serves a different version than the one named', async () => {
    const authedFetch = vi.fn().mockResolvedValueOnce(json({ id: APP, editing_version: { id: DEFAULT }, pages: [] }));
    await expect(createClient(authWith(authedFetch) as never, config).updatePages({ appId: APP, versionId: PINNED, updates: [{ pageId: 'p', name: 'X' }] }))
      .rejects.toThrow(VersionMismatchError);
    expect(authedFetch.mock.calls[0]![0]).toBe(`/api/v2/apps/${APP}/versions/${PINNED}?mode=edit`);
  });
});
