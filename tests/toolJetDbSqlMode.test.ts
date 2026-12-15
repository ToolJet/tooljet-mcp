import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isToolJetDbSqlQuery, normalizeToolJetDbSqlMode } from '../src/toolJetDbSqlMode.js';
import { normalizeQueryOptions, validateQueryOptions } from '../src/queryValidation.js';
import { prepareQueryOptionsForWrite } from '../src/queryPersistence.js';
import { restatedQueryNames } from '../src/restatedQueries.js';
import { createClient, type ToolJetClient } from '../src/tooljetClient.js';
import { addQueriesTool } from '../src/tools/addQueries.js';
import { addQueryTool } from '../src/tools/addQuery.js';
import { updateQueryTool } from '../src/tools/updateQuery.js';
import { lintAppSpecTool } from '../src/tools/lintAppSpec.js';
import { clearAppPlansForTests } from '../src/appPlanStore.js';
import type { Auth } from '../src/auth.js';
import type { Config } from '../src/config.js';
import { validatePersistedAppSummary } from '../src/appValidation.js';
import { lint as lintWorkflow, apply as applyWorkflow } from '../src/workflows/planner.js';
import { definition, specSchema } from '../src/workflows/graph.js';
import { createWorkflowClient, type WorkflowClient, type WorkflowSnapshot } from '../src/workflowClient.js';
import type { QuerySummary } from '../src/tooljetClient.js';
import { applyAppPhaseTool } from '../src/tools/applyAppPhase.js';
import { codeAppDataTool } from '../src/tools/codeAppData.js';
import { toolJetDbSqlBindingIssues } from '../src/queryValidation.js';
import { runQueryTool, toolJetDbSqlDisabledHint } from '../src/tools/runQuery.js';

// ToolJet's editor shows a ToolJet DB query's Mode from options.activeTab ("SQL mode" | "GUI mode", GUI when absent),
// while the server runs options.operation. MCP wrote SQL queries as { operation: "sql_execution", sql_execution } with no
// activeTab: they ran, but every one opened in GUI mode with an empty table and operation, and its SQL showed only after
// switching the Mode dropdown by hand.
const STATEMENT = 'SELECT id, title FROM requests ORDER BY id DESC LIMIT 20';
const contract = (extra: Record<string, unknown> = {}) => ({ operation: 'sql_execution', sql_execution: { sqlQuery: STATEMENT }, ...extra });
const native = (extra: Record<string, unknown> = {}) => contract({ activeTab: 'SQL mode', ...extra });

describe('normalizeToolJetDbSqlMode', () => {
  it('saves the contract shape with activeTab "SQL mode", silently', () => {
    expect(normalizeToolJetDbSqlMode(contract())).toEqual({ options: native(), notes: [] });
  });

  it('leaves a query the editor wrote, and every GUI query without a tab, as the same object', () => {
    const editor = native({ prev_operation_selected: 'list_rows', organization_id: 'org-1', runOnPageLoad: true });
    expect(normalizeToolJetDbSqlMode(editor).options).toBe(editor);
    const gui = { operation: 'list_rows', table_id: 't1', list_rows: { limit: 25 } };
    expect(normalizeToolJetDbSqlMode(gui).options).toBe(gui);
    const guiTab = { ...gui, activeTab: 'GUI mode', prev_operation_selected: 'sql_execution', sql_execution: { sqlQuery: 'SELECT 1' } };
    expect(normalizeToolJetDbSqlMode(guiTab).options).toBe(guiTab);
  });

  it('is idempotent', () => {
    for (const input of [contract(), { mode: 'sql', query: STATEMENT }, { operation: 'list_rows', activeTab: 'SQL mode', table_id: 't' }]) {
      const once = normalizeToolJetDbSqlMode(input).options;
      const twice = normalizeToolJetDbSqlMode(once);
      expect(twice.options).toBe(once);
      expect(twice.notes).toEqual([]);
    }
  });

  it.each([
    ['the PostgreSQL shape', { mode: 'sql', query: STATEMENT }],
    ['the editor tab with no operation', { activeTab: 'SQL mode', sql_execution: { sqlQuery: STATEMENT } }],
    ['the statement as a string', { operation: 'sql_execution', sql_execution: STATEMENT }],
    ['the statement under sql_execution.query', { operation: 'sql_execution', sql_execution: { query: STATEMENT } }],
    ['the statement as top-level query', { operation: 'sql_execution', query: STATEMENT }],
    ['the statement as top-level sql', { operation: 'sql_execution', sql: STATEMENT }],
    ['the statement as top-level sqlQuery', { operation: 'sql_execution', sqlQuery: STATEMENT }],
    ['an empty sqlQuery beside sql_execution.query', { operation: 'sql_execution', sql_execution: { sqlQuery: '', query: STATEMENT } }],
    ['operation "sql"', { operation: 'sql', query: STATEMENT }],
    ['operation "SQL mode"', { operation: 'SQL mode', sql_execution: { sqlQuery: STATEMENT } }],
    ['operation with stray case and spaces', { operation: ' SQL_EXECUTION ', sql_execution: { sqlQuery: STATEMENT } }],
  ])('accepts %s as a SQL query and says what it rewrote', (_label, input) => {
    const { options, notes } = normalizeToolJetDbSqlMode(input as Record<string, unknown>);
    expect(options).toEqual(native());
    expect(notes.length).toBeGreaterThan(0);
  });

  it('keeps the other options beside a moved statement', () => {
    const { options } = normalizeToolJetDbSqlMode({ mode: 'sql', query: STATEMENT, runOnPageLoad: true, transformationLanguage: 'javascript' });
    expect(options).toEqual(native({ runOnPageLoad: true, transformationLanguage: 'javascript' }));
  });

  it('a tab that contradicts the operation follows the operation, which is what runs', () => {
    const sql = normalizeToolJetDbSqlMode(contract({ activeTab: 'GUI mode' }));
    expect(sql.options.activeTab).toBe('SQL mode');
    expect(sql.notes.join(' ')).toMatch(/GUI mode/);
    const gui = normalizeToolJetDbSqlMode({ operation: 'list_rows', table_id: 't', activeTab: 'SQL mode' });
    expect(gui.options).toEqual({ operation: 'list_rows', table_id: 't', activeTab: 'GUI mode' });
    expect(gui.notes.join(' ')).toMatch(/set operation "sql_execution"/);
  });

  it('a query with no operation is not made SQL by a leftover sql_execution: only an explicit SQL mode does that', () => {
    // The editor leaves sql_execution behind when a query is switched back to GUI mode; running it would be a surprise.
    for (const left of [
      { operation: '', activeTab: 'GUI mode', sql_execution: { sqlQuery: STATEMENT } },
      { operation: '', sql_execution: { sqlQuery: STATEMENT }, runOnPageLoad: true },
      { sql_execution: { sqlQuery: STATEMENT } },
      { sqlQuery: STATEMENT },
    ]) expect(normalizeToolJetDbSqlMode(left as Record<string, unknown>).options).toBe(left);
  });

  it('a whole-value binding for sql_execution stays where it is: it may resolve to the { sqlQuery } object', () => {
    const bound = { operation: 'sql_execution', sql_execution: '{{variables.requestOptions}}' };
    const { options, notes } = normalizeToolJetDbSqlMode(bound);
    expect(options).toEqual({ ...bound, activeTab: 'SQL mode' });
    expect(notes).toEqual([]);
  });

  it('without aliases only the mode follows a native operation', () => {
    for (const other of [{ mode: 'sql', query: STATEMENT }, { operation: 'sql', query: STATEMENT }, { operation: 'sql_execution', query: STATEMENT }]) {
      const { options } = normalizeToolJetDbSqlMode(other, { aliases: false });
      expect(options.query).toBe(STATEMENT);
      expect(options.sql_execution).toBeUndefined();
    }
    // Nothing is removed or renamed without aliases, and a GUI query is left alone; tidy evens out the editor keys only.
    expect(normalizeToolJetDbSqlMode(contract({ mode: 'sql' }), { aliases: false }).options).toEqual(native({ mode: 'sql' }));
    expect(normalizeToolJetDbSqlMode(contract({ mode: 'sql' }), { aliases: false, tidy: true }).options).toEqual(native());
    const gui = { operation: 'list_rows', table_id: 't', activeTab: 'SQL mode' };
    expect(normalizeToolJetDbSqlMode(gui, { aliases: false }).options).toBe(gui);
    expect(normalizeToolJetDbSqlMode(gui, { aliases: false, tidy: true }).options.activeTab).toBe('GUI mode');
    expect(normalizeToolJetDbSqlMode({ operation: 'sql', sql_execution: { sqlQuery: STATEMENT } }, { aliases: false, tidy: true }).options)
      .toEqual({ operation: 'sql', sql_execution: { sqlQuery: STATEMENT } });
  });

  it('a mode key beside leftover SQL does not start SQL; the PostgreSQL shape with its statement still does', () => {
    const stale = { operation: '', mode: 'sql', table_id: 't', list_rows: { limit: 5 }, sql_execution: { sqlQuery: 'SELECT 1' }, runOnPageLoad: true };
    expect(normalizeToolJetDbSqlMode(stale).options).toBe(stale);
    expect(prepareQueryOptionsForWrite('tooljetdb', stale).errors.join(' ')).toMatch(/needs an operation/);
    expect(normalizeToolJetDbSqlMode({ mode: 'sql', query: STATEMENT }).options).toEqual(native());
  });

  it('only one {{...}} and nothing else is a whole-value binding', () => {
    const spliced = '{{variables.baseSql}} LIMIT {{variables.limit}}';
    expect(normalizeToolJetDbSqlMode({ operation: 'sql_execution', sql_execution: spliced }).options)
      .toEqual(native({ sql_execution: { sqlQuery: spliced } }));
    const whole = { operation: 'sql_execution', sql_execution: '{{variables.requestOptions}}', activeTab: 'SQL mode' };
    expect(normalizeToolJetDbSqlMode(whole).options).toBe(whole);
  });

  it('a GUI query keeps a tab that does not name SQL mode, null included', () => {
    for (const activeTab of [null, 'gui', 'Visual']) {
      const gui = { operation: 'list_rows', table_id: 't', activeTab };
      expect(normalizeToolJetDbSqlMode(gui).options).toBe(gui);
    }
  });

  it('leaves a dynamic operation and non-SQL options alone', () => {
    const dynamic = { operation: '{{variables.op}}', activeTab: 'SQL mode' };
    expect(normalizeToolJetDbSqlMode(dynamic).options).toBe(dynamic);
    const postgresLike = { mode: 'gui', query: STATEMENT };
    expect(normalizeToolJetDbSqlMode(postgresLike).options).toBe(postgresLike);
  });

  it('isToolJetDbSqlQuery sees the native and the accepted shapes', () => {
    expect(isToolJetDbSqlQuery(contract())).toBe(true);
    expect(isToolJetDbSqlQuery({ mode: 'sql', query: STATEMENT })).toBe(true);
    expect(isToolJetDbSqlQuery({ operation: 'list_rows', table_id: 't' })).toBe(false);
  });
});

describe('every MCP write path', () => {
  it('normalizeQueryOptions (the workflow planner, and the shared preparation) adds the tab', () => {
    expect(normalizeQueryOptions('tooljetdb', contract())).toEqual(native());
    // Other kinds are untouched, PostgreSQL's own { mode: "sql", query } included.
    const pg = { mode: 'sql', query: STATEMENT };
    expect(normalizeQueryOptions('postgresql', pg)).toBe(pg);
    // The create_row column-map repair still runs after it.
    expect(normalizeQueryOptions('tooljetdb', { operation: 'create_row', table_id: 't', create_row: { title: 'x' } }).create_row)
      .toEqual({ 0: { column: 'title', value: 'x' } });
  });

  it('prepareQueryOptionsForWrite saves the contract shape in SQL mode with no warning', () => {
    const prepared = prepareQueryOptionsForWrite('tooljetdb', contract({ runOnPageLoad: true }), 'Query "q"');
    expect(prepared.errors).toEqual([]);
    expect(prepared.warnings).toEqual([]);
    expect(prepared.options).toEqual(native({ runOnPageLoad: true }));
  });

  it('prepareQueryOptionsForWrite accepts a SQL query sent in another shape, with one note and no column-map warning', () => {
    const prepared = prepareQueryOptionsForWrite('tooljetdb', { mode: 'sql', query: STATEMENT }, 'Query "q"');
    expect(prepared.errors).toEqual([]);
    expect(prepared.options).toEqual(native());
    expect(prepared.warnings).toHaveLength(1);
    expect(prepared.warnings[0]).toMatch(/^Query "q": ToolJet DB query: .*sql_execution\.sqlQuery/);
    expect(prepared.warnings.join(' ')).not.toMatch(/column map/);
  });

  it('a GUI write that drops a SQL tab says so, as a ToolJet DB query', () => {
    const prepared = prepareQueryOptionsForWrite('tooljetdb', { operation: 'list_rows', table_id: 't', list_rows: { limit: 5 }, activeTab: 'SQL mode' }, 'Query "q"');
    expect(prepared.options.activeTab).toBe('GUI mode');
    expect(prepared.warnings.join(' ')).toMatch(/Query "q": ToolJet DB query: activeTab "SQL mode" saved as "GUI mode"/);
  });

  it('the binding warnings skip comments, literals and safe expressions, and catch the near misses', () => {
    const codes = (sql: string) => toolJetDbSqlBindingIssues(sql).map((issue) => issue.code);
    // Not reported: in a comment, a literal, a never-empty fallback, every quote doubled, one numeric call.
    expect(codes('SELECT 1 -- comparison = {{variables.example}}\nFROM tasks')).toEqual([]);
    expect(codes("SELECT id /* owner's note */ FROM tasks WHERE id = {{Number(variables.id) || 0}}")).toEqual([]);
    expect(codes('SELECT id FROM tasks WHERE id = {{42}} LIMIT 5')).toEqual([]);
    expect(codes(`SELECT id FROM tasks WHERE title = '{{variables.q.replaceAll("'", "''")}}'`)).toEqual([]);
    expect(codes("SELECT id FROM tasks WHERE id = '{{Number(variables.id) || 0}}'")).toEqual([]);
    expect(codes('SELECT id FROM "o\'neil" WHERE id = {{variables.id || 0}}')).toEqual([]);
    // Reported: an apostrophe in a comment no longer hides the next binding, and the near misses.
    expect(codes("SELECT id /* owner's note */ FROM tasks WHERE id = {{variables.id}}")).toEqual(['unquoted_tooljetdb_sql_binding']);
    expect(codes('SELECT id FROM tasks LIMIT {{variables.limit}}')).toEqual(['unquoted_tooljetdb_sql_binding']);
    expect(codes('SELECT id FROM tasks WHERE id = {{variables.id ?? 0}}')).toEqual(['unquoted_tooljetdb_sql_binding']);
    expect(codes(`SELECT id FROM tasks WHERE title = '{{variables.q.replace("'", "''")}}'`)).toEqual(['interpolated_tooljetdb_sql_binding']);
    expect(codes("SELECT id FROM tasks WHERE code = '{{Number(variables.id) + variables.suffix}}'")).toEqual(['interpolated_tooljetdb_sql_binding']);
    // The remedy says which fallback fits which value: a number gets a number, text gets quotes.
    expect(toolJetDbSqlBindingIssues('SELECT id FROM tasks WHERE id = {{variables.id}}')[0]!.message)
      .toMatch(/give a number a fallback .*put text in quotes/);
  });

  it('a top-level query beside native ToolJet DB SQL is not checked as the SQL that runs', () => {
    const prepared = prepareQueryOptionsForWrite('tooljetdb', contract({ query: 'SELECT id WHERE id = {{variables.id}}' }));
    expect(prepared.errors).toEqual([]);
    expect(prepared.warnings.join(' ')).not.toMatch(/query_params/);
  });

  it('ToolJet DB SQL bindings get warnings with ToolJet DB remedies, in the native shape and a moved one alike', () => {
    const codes = (sqlQuery: string) => prepareQueryOptionsForWrite('tooljetdb', contract({ sql_execution: { sqlQuery } })).validation!.warnings
      .map((w) => w.code).filter((code) => /tooljetdb_sql_binding/.test(code));
    expect(codes('SELECT id FROM tasks WHERE status = {{components.status.value}} LIMIT 10')).toEqual(['unquoted_tooljetdb_sql_binding']);
    expect(codes("SELECT id FROM tasks WHERE title ILIKE '%{{components.search.value}}%' LIMIT 10")).toEqual(['interpolated_tooljetdb_sql_binding']);
    expect(codes("SELECT id FROM tasks WHERE status = '{{components.status.value}}' LIMIT 10")).toEqual(['interpolated_tooljetdb_sql_binding']);
    // Never empty, quotes doubled, or a number: nothing to report. So is a binding that is not a value position.
    expect(codes('SELECT id FROM requests WHERE id = {{Number(globals.urlparams.id) || 0}} LIMIT 1')).toEqual([]);
    expect(codes(`SELECT id FROM tasks WHERE title = '{{String(components.q.value ?? '').replace(/'/g, "''")}}' LIMIT 5`)).toEqual([]);
    expect(codes("SELECT id FROM tasks WHERE id = '{{Number(components.id.value)}}' LIMIT 5")).toEqual([]);
    expect(codes('SELECT id FROM tasks ORDER BY id LIMIT 5')).toEqual([]);
    // Warnings only: a query that runs today is never refused for it.
    const prepared = prepareQueryOptionsForWrite('tooljetdb', { operation: 'sql_execution', query: 'SELECT id FROM tasks WHERE status = {{variables.status}} LIMIT 10' }, 'Query "q"');
    expect(prepared.errors).toEqual([]);
    expect(prepared.warnings.join(' ')).toMatch(/Query "q": ToolJet DB SQL uses an unquoted binding.*no query parameters/);
    expect(prepared.warnings.join(' ')).not.toMatch(/query_params/);
  });

  it('a kind only the caller vouches for leaves the SQL mode to the client, which learns the saved kind', () => {
    const guarded = prepareQueryOptionsForWrite('tooljetdb', { mode: 'sql', query: STATEMENT }, undefined, { kindVerified: false });
    expect(guarded.options).toEqual({ mode: 'sql', query: STATEMENT });
    expect(guarded.errors.join(' ')).toMatch(/needs an operation/);
    // A PostgreSQL query carrying stray ToolJet DB keys keeps all four, mode included: PostgreSQL runs on mode.
    const mixed = { mode: 'sql', query: 'SELECT 2', operation: 'sql_execution', sql_execution: { sqlQuery: 'SELECT 1' } };
    expect(prepareQueryOptionsForWrite('tooljetdb', mixed, undefined, { kindVerified: false }).options).toEqual(mixed);
    const untabbed = prepareQueryOptionsForWrite('tooljetdb', contract(), undefined, { kindVerified: false });
    expect(untabbed.options).toEqual(contract());
    expect(untabbed.warnings.join(' ')).not.toMatch(/activeTab/);
  });

  it("the editor's own keys are not reported as unknown", () => {
    const prepared = prepareQueryOptionsForWrite('tooljetdb', native({ prev_operation_selected: 'list_rows', organization_id: 'org-1' }), 'Query "q"');
    expect(prepared.warnings).toEqual([]);
    const gui = prepareQueryOptionsForWrite('tooljetdb', { operation: 'list_rows', table_id: 't', list_rows: { limit: 5 }, activeTab: 'GUI mode' });
    expect(gui.warnings.join(' ')).not.toMatch(/activeTab/);
  });

  it('a write column map is still repaired and reported', () => {
    const prepared = prepareQueryOptionsForWrite('tooljetdb', { operation: 'create_row', table_id: 't', create_row: { title: 'x' } }, 'Query "q"');
    expect(prepared.warnings.join(' ')).toMatch(/rewrote the create_row column map/);
    expect(prepared.options.activeTab).toBeUndefined();
  });

  it('validate_app flags a saved SQL query the editor would open in GUI mode', () => {
    const saved = validateQueryOptions('tooljetdb', contract());
    expect(saved.errors).toEqual([]);
    expect(saved.warnings.map((w) => w.code)).toContain('tooljetdb_sql_mode_tab');
    expect(validateQueryOptions('tooljetdb', native()).warnings.map((w) => w.code)).not.toContain('tooljetdb_sql_mode_tab');
    // Through validate_app's own check of the saved app.
    const app = (options: Record<string, unknown>) => validatePersistedAppSummary({ app_id: 'app', version_id: 'v1', pages: [], events: [],
      queries: [{ id: 'q1', name: 'recent', kind: 'tooljetdb', data_source_id: 'db', options }] } as never);
    expect(app(contract()).warnings.join(' ')).toMatch(/Query "recent": ToolJet DB SQL query that has no activeTab: .*GUI mode/);
    expect(app(contract({ activeTab: 'GUI mode' })).warnings.join(' ')).toMatch(/has activeTab "GUI mode": .*opens it in GUI mode/);
    expect(app(contract({ activeTab: 'sql' })).warnings.join(' ')).toMatch(/has activeTab "sql", which the editor does not recognize: .*neither/);
    expect(app(native()).warnings.join(' ')).not.toMatch(/activeTab/);
    expect(app(native()).ok).toBe(true);
  });

  function toolClient(stored: Record<string, unknown> = contract()) {
    const client = {
      getApp: vi.fn().mockResolvedValue({ id: 'app-1', build_mode: 'visual', pages: [] }),
      listDatasources: vi.fn().mockResolvedValue([{ id: 'db', name: 'tooljetdb', kind: 'tooljetdb' }]),
      listTables: vi.fn().mockResolvedValue([]),
      getQueries: vi.fn().mockResolvedValue([]),
      getAppSummary: vi.fn().mockResolvedValue({
        app_id: 'app-1', pages: [], events: [],
        queries: [{ id: 'q1', name: 'recent', kind: 'tooljetdb', data_source_id: 'db', options: stored }],
      }),
      createQueries: vi.fn().mockImplementation(async (params: { queries: Array<{ name: string }> }) =>
        params.queries.map((query, index) => ({ query_id: `q-${index}`, name: query.name }))),
      updateQuery: vi.fn().mockResolvedValue({ query_id: 'q1' }),
    };
    return client as unknown as ToolJetClient & Record<string, ReturnType<typeof vi.fn>>;
  }

  it('add_query creates a SQL query that opens in SQL mode', async () => {
    const client = toolClient();
    (client as unknown as { createQuery: ReturnType<typeof vi.fn> }).createQuery = vi.fn().mockResolvedValue({ query_id: 'q9', name: 'recent' });
    const result = await addQueryTool(client).handler({ version_id: 'v1', datasource_id: 'db', name: 'recent', options: contract() } as never);
    expect(result.isError).toBeFalsy();
    expect((client as unknown as { createQuery: ReturnType<typeof vi.fn> }).createQuery.mock.calls[0]![0].options).toEqual(native());
  });

  it('add_queries creates a SQL query that opens in SQL mode', async () => {
    const client = toolClient();
    const result = await addQueriesTool(client).handler({ version_id: 'v1', queries: [{ datasource_id: 'db', name: 'recent', options: contract() }] });
    expect(result.isError).toBeFalsy();
    expect(client.createQueries.mock.calls[0]![0].queries[0].options).toEqual(native());
  });

  it('update_query saves a SQL query in SQL mode, and repairs one saved without the tab', async () => {
    const client = toolClient();
    const result = await updateQueryTool(client).handler({ query_id: 'recent', version_id: 'v1', app_id: 'app-1', options: contract() });
    expect(result.isError).toBeFalsy();
    expect(client.updateQuery.mock.calls[0]![0].options).toEqual(native());
  });

  it("update_query with only the caller's kind does not rewrite another kind's SQL shape", async () => {
    // The saved query may be PostgreSQL, whose own SQL form is { mode: "sql", query }: refused as before, not converted.
    const client = toolClient();
    const refused = await updateQueryTool(client).handler({ query_id: 'q1', version_id: 'v1', kind: 'tooljetdb', options: { mode: 'sql', query: STATEMENT } });
    expect(refused.isError).toBe(true);
    expect(client.updateQuery).not.toHaveBeenCalled();
    // Nothing is rewritten before the client learns the saved kind: a PostgreSQL query keeps its mode.
    const mixed = { mode: 'sql', query: 'SELECT 2', operation: 'sql_execution', sql_execution: { sqlQuery: 'SELECT 1' } };
    const kept = await updateQueryTool(client).handler({ query_id: 'q1', version_id: 'v1', kind: 'tooljetdb', options: mixed });
    expect(kept.isError, String(kept.content[0]!.text)).toBeFalsy();
    expect(client.updateQuery.mock.calls[0]![0].options).toEqual(mixed);
  });
});

const config: Config = { apiUrl: 'http://localhost:3000', appUrl: 'http://localhost:8082', email: 'user@example.test', password: 'pw' };
const response = (json: unknown, status = 200) => ({
  status, ok: status < 300, json: async () => json, text: async () => '', clone: () => response(json, status),
}) as unknown as Response;

describe('the client, for callers that skip the shared preparation', () => {
  let auth: Auth & { authedFetch: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    auth = { authedFetch: vi.fn(), getOrganizationId: vi.fn().mockResolvedValue('org1'), getOrganizationSlug: vi.fn() } as never;
  });
  const sources = [{ id: 'db', name: 'tooljetdb', kind: 'tooljetdb' }, { id: 'js', name: 'runjs', kind: 'runjs' },
    { id: 'pg', name: 'warehouse', kind: 'postgresql' }];
  async function primed() {
    const client = createClient(auth, config);
    auth.authedFetch
      .mockResolvedValueOnce(response({ environments: [{ id: 'env-dev', name: 'development' }] }))
      .mockResolvedValueOnce(response({ data_sources: sources }));
    await client.listDatasources('v1');
    auth.authedFetch.mockClear();
    return client;
  }

  it('createQuery sends a ToolJet DB SQL query with activeTab "SQL mode"', async () => {
    const client = await primed();
    auth.authedFetch.mockResolvedValueOnce(response({ id: 'q9', name: 'recent' }, 201));
    const created = await client.createQuery({ versionId: 'v1', dataSourceId: 'db', kind: 'tooljetdb', name: 'recent', options: contract() });
    expect(JSON.parse(auth.authedFetch.mock.calls[0]![1].body).options).toEqual(native());
    expect(created.warnings).toBeUndefined();
  });

  it('createQuery reports a tab it changed, and trusts the datasource over a supplied kind', async () => {
    const client = await primed();
    auth.authedFetch.mockResolvedValueOnce(response({ id: 'q9', name: 'recent' }, 201));
    const flipped = await client.createQuery({ versionId: 'v1', dataSourceId: 'db', kind: 'tooljetdb', name: 'recent', options: contract({ activeTab: 'GUI mode' }) });
    expect(JSON.parse(auth.authedFetch.mock.calls[0]![1].body).options).toEqual(native());
    expect(flipped.warnings?.join(' ')).toMatch(/activeTab "GUI mode" saved as "SQL mode"/);
    // A PostgreSQL datasource with the caller's kind "tooljetdb": its options are sent as given, as before.
    auth.authedFetch.mockClear();
    auth.authedFetch.mockResolvedValueOnce(response({ id: 'q10', name: 'warehouse' }, 201));
    const mixed = { mode: 'sql', query: 'SELECT 2', operation: 'sql_execution', sql_execution: { sqlQuery: 'SELECT 1' }, activeTab: 'GUI mode' };
    const sent = await client.createQuery({ versionId: 'v1', dataSourceId: 'pg', kind: 'tooljetdb', name: 'warehouse', options: mixed });
    expect(JSON.parse(auth.authedFetch.mock.calls[0]![1].body).options).toEqual(mixed);
    expect(sent.warnings).toBeUndefined();
  });

  it('a bare-id updateQuery sends other SQL shapes and leftover SQL as given', async () => {
    const client = await primed();
    for (const options of [{ mode: 'sql', query: STATEMENT }, { operation: '', sql_execution: { sqlQuery: STATEMENT }, runOnPageLoad: true },
      { operation: 'sql_execution', sql_execution: '{{variables.requestOptions}}', activeTab: 'SQL mode' }]) {
      auth.authedFetch.mockClear();
      auth.authedFetch
        .mockResolvedValueOnce(response({ data_queries: [{ id: 'q1', data_source_id: 'db', kind: 'tooljetdb' }] }))
        .mockResolvedValueOnce(response({}));
      await client.updateQuery({ queryId: 'q1', versionId: 'v1', options });
      expect(JSON.parse(auth.authedFetch.mock.calls[1]![1].body).options).toEqual(options);
    }
  });

  it('a bare-id updateQuery learns the kind and sends the tab; other kinds are sent as given', async () => {
    const client = await primed();
    auth.authedFetch
      .mockResolvedValueOnce(response({ data_queries: [{ id: 'q1', data_source_id: 'db', kind: 'tooljetdb' }] }))
      .mockResolvedValueOnce(response({}));
    await client.updateQuery({ queryId: 'q1', versionId: 'v1', options: contract() });
    expect(JSON.parse(auth.authedFetch.mock.calls[1]![1].body).options).toEqual(native());

    auth.authedFetch.mockClear();
    auth.authedFetch
      .mockResolvedValueOnce(response({ data_queries: [{ id: 'q2', data_source_id: 'js', kind: 'runjs' }] }))
      .mockResolvedValueOnce(response({}));
    await client.updateQuery({ queryId: 'q2', versionId: 'v1', options: { code: 'return 1', activeTab: 'SQL mode' } });
    expect(JSON.parse(auth.authedFetch.mock.calls[1]![1].body).options).toEqual({ code: 'return 1', activeTab: 'SQL mode' });
  });

  async function savedAs(client: ToolJetClient, kind: string, dataSourceId: string, options: Record<string, unknown>) {
    auth.authedFetch.mockClear();
    auth.authedFetch
      .mockResolvedValueOnce(response({ data_queries: [{ id: 'q1', data_source_id: dataSourceId, kind }] }))
      .mockResolvedValueOnce(response({}));
    const result = await client.updateQuery({ queryId: 'q1', versionId: 'v1', options });
    return { result, sent: JSON.parse(auth.authedFetch.mock.calls[1]![1].body).options };
  }

  it('a bare-id updateQuery removes nothing: a PostgreSQL query keeps its mode, a GUI query its tab', async () => {
    const client = await primed();
    const mixed = { mode: 'sql', query: 'SELECT 2', operation: 'sql_execution', sql_execution: { sqlQuery: 'SELECT 1' } };
    expect((await savedAs(client, 'postgresql', 'pg', mixed)).sent).toEqual(mixed);
    expect((await savedAs(client, 'tooljetdb', 'db', mixed)).sent).toEqual({ ...mixed, activeTab: 'SQL mode' });
    const gui = { operation: 'list_rows', table_id: 't', activeTab: 'SQL mode' };
    expect((await savedAs(client, 'tooljetdb', 'db', gui)).sent).toEqual(gui);
  });

  it('a bare-id updateQuery reports a tab it changed', async () => {
    const client = await primed();
    const { result, sent } = await savedAs(client, 'tooljetdb', 'db', contract({ activeTab: 'GUI mode' }));
    expect(sent).toEqual(native());
    expect(result.warnings?.join(' ')).toMatch(/activeTab "GUI mode" saved as "SQL mode"/);
    expect((await savedAs(client, 'tooljetdb', 'db', contract())).result.warnings).toBeUndefined();
  });

  it('update_query reports what the client changed on a bare-id update', async () => {
    const client = await primed();
    auth.authedFetch.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (url === '/api/data-queries/v1') return response({ data_queries: [{ id: 'q1', data_source_id: 'db', kind: 'tooljetdb' }] });
      if (init?.method === 'PATCH') return response({});
      throw new Error(`unexpected request ${init?.method ?? 'GET'} ${url}`);
    });
    const out = await updateQueryTool(client).handler({ query_id: 'q1', version_id: 'v1', options: contract({ activeTab: 'GUI mode' }) });
    expect(out.isError, String(out.content[0]!.text)).toBeFalsy();
    const patch = auth.authedFetch.mock.calls.find((call) => call[1]?.method === 'PATCH')!;
    expect(JSON.parse(patch[1].body).options).toEqual(native());
    expect(JSON.parse(String(out.content[0]!.text)).warnings.join(' ')).toMatch(/activeTab "GUI mode" saved as "SQL mode"/);
  });

  it('a failed ToolJet DB run says when the server runs no SQL', () => {
    const refused = { status: 'failed', message: 'SQL execution is disabled', description: 'Contact Admin to enable SQL execution' };
    expect(toolJetDbSqlDisabledHint({ kind: 'tooljetdb' }, refused)).toMatch(/ToolJet Cloud .*GUI operation/);
    expect(toolJetDbSqlDisabledHint({ kind: 'postgresql' }, refused)).toBeUndefined();
    expect(toolJetDbSqlDisabledHint({ kind: 'tooljetdb' }, { status: 'failed', message: 'relation "x" does not exist' })).toBeUndefined();
  });
});

describe('plans', () => {
  beforeEach(() => clearAppPlansForTests());

  it('a page restating a SQL query saved before the tab was written still uses it, as before', () => {
    const summary = { app_id: 'app', version_id: 'v1', pages: [], events: [],
      queries: [{ id: 'q1', name: 'recent', kind: 'tooljetdb', data_source_id: 'db', options: contract() }] };
    const restated = restatedQueryNames(summary as never, [{ name: 'recent', datasource_id: 'db', options: contract() }], [],
      [{ id: 'db', name: 'tooljetdb', kind: 'tooljetdb' }]);
    expect(restated).toEqual(['recent']);
    // So is one saved with a tab or mode key that did not match its operation.
    for (const saved of [contract({ activeTab: 'GUI mode' }), native({ mode: 'sql' })]) {
      const held = { ...summary, queries: [{ ...summary.queries[0]!, options: saved }] };
      expect(restatedQueryNames(held as never, [{ name: 'recent', datasource_id: 'db', options: saved }], [],
        [{ id: 'db', name: 'tooljetdb', kind: 'tooljetdb' }])).toEqual(['recent']);
    }
    // Marked update: true, it is compared as saved, so the update that adds the tab is kept and repairs the query.
    for (const options of [contract(), native()]) {
      expect(restatedQueryNames(summary as never, [{ name: 'recent', datasource_id: 'db', update: true, options }], [],
        [{ id: 'db', name: 'tooljetdb', kind: 'tooljetdb' }])).toEqual([]);
    }
    // A different statement is still a different query.
    expect(restatedQueryNames(summary as never, [{ name: 'recent', datasource_id: 'db', options: { ...contract(), sql_execution: { sqlQuery: 'SELECT 1' } } }], [],
      [{ id: 'db', name: 'tooljetdb', kind: 'tooljetdb' }])).toEqual([]);
  });

  it('the collision guard counts only ToolJet DB SQL: not a GUI query with leftover SQL, not another kind', async () => {
    const lintWith = async (query: Record<string, unknown>) => {
      const client = {
        listTables: vi.fn().mockResolvedValue([{ id: 'existing-jobs', table_name: 'jobs' }]),
        listDatasources: vi.fn().mockResolvedValue([{ id: 'db', name: 'ToolJet DB', kind: 'tooljetdb' }, { id: 'pg', name: 'Warehouse', kind: 'postgresql' }]),
        hasRows: vi.fn().mockResolvedValue(true),
        getAppSummary: vi.fn(),
      };
      const out = await lintAppSpecTool(client as unknown as ToolJetClient).handler({
        version_id: 'v1', tables: [{ table_name: 'jobs', columns: [{ name: 'sku', type: 'string', primaryKey: true }] }], queries: [query],
      } as never);
      return JSON.stringify(JSON.parse(String(out.content[0]!.text)));
    };
    const sql = /already exists and this plan contains SQL queries/;
    expect(await lintWith({ name: 'jobs', datasource_id: 'db', table_ref: 'jobs',
      options: { operation: 'list_rows', list_rows: { limit: 5 }, activeTab: 'GUI mode', sql_execution: { sqlQuery: 'select sku from jobs' } } })).not.toMatch(sql);
    expect(await lintWith({ name: 'jobs', datasource_id: 'pg', options: { mode: 'sql', query: 'select sku from jobs limit 5' } })).not.toMatch(sql);
    // Another kind's options that also carry ToolJet DB SQL keys are still that kind's.
    expect(await lintWith({ name: 'jobs', datasource_id: 'pg', options: { mode: 'sql', query: 'select sku from jobs limit 5',
      operation: 'sql_execution', sql_execution: { sqlQuery: 'select sku from jobs' } } })).not.toMatch(sql);
    expect(await lintWith({ name: 'jobs', datasource_id: 'db', options: contract() })).toMatch(sql);
  });

  it.each([
    ['SELECT 1', false],
    ['SELECT id FROM jobs LIMIT 5', true],
    ['SELECT id FROM "Jobs" LIMIT 5', true],
    ['SELECT id FROM jobs_archive LIMIT 5', false],
    ['SELECT id FROM {{variables.table}} LIMIT 5', true],
  ])('a SQL query restated word for word leaves the plan; it still counts for a planned table it may name: %s', async (sqlQuery, guarded) => {
    const client = {
      listTables: vi.fn().mockResolvedValue([{ id: 'existing-jobs', table_name: 'jobs' }]),
      listDatasources: vi.fn().mockResolvedValue([{ id: 'db', name: 'ToolJet DB', kind: 'tooljetdb' }]),
      hasRows: vi.fn().mockResolvedValue(true),
      getApp: vi.fn().mockResolvedValue({ id: 'app-1', build_mode: 'visual', pages: [] }),
      getAppSummary: vi.fn().mockResolvedValue({ app_id: 'app-1', version_id: 'v1', pages: [], events: [],
        queries: [{ id: 'q1', name: 'recent', kind: 'tooljetdb', data_source_id: 'db', options: native({ sql_execution: { sqlQuery } }) }] }),
    };
    const out = await lintAppSpecTool(client as unknown as ToolJetClient).handler({ app_id: 'app-1', version_id: 'v1',
      tables: [{ table_name: 'jobs', columns: [{ name: 'sku', type: 'string', primaryKey: true }] }],
      seed_data: [{ table_name: 'jobs', rows: [{ sku: 'A-1' }] }],
      queries: [{ name: 'recent', datasource_id: 'db', options: contract({ sql_execution: { sqlQuery } }) }] } as never);
    const text = String(out.content[0]!.text);
    expect(text).toMatch(/already in the app exactly as written/);
    // Otherwise the plan renames the planned table and seeds the new name while the saved query reads the old one.
    if (guarded) expect(text).toMatch(/already exists and this plan contains SQL queries/);
    else expect(text).not.toMatch(/already exists and this plan contains SQL queries/);
  });

  it('a planned table colliding with an existing one is refused when a SQL query uses another accepted shape', async () => {
    const client = {
      listTables: vi.fn().mockResolvedValue([{ id: 'existing-jobs', table_name: 'jobs' }]),
      listDatasources: vi.fn().mockResolvedValue([{ id: 'db', name: 'ToolJet DB', kind: 'tooljetdb' }]),
      hasRows: vi.fn().mockResolvedValue(true),
      getAppSummary: vi.fn(),
    };
    const out = await lintAppSpecTool(client as unknown as ToolJetClient).handler({
      version_id: 'v1', tables: [{ table_name: 'jobs', columns: [{ name: 'sku', type: 'string', primaryKey: true }] }],
      queries: [{ name: 'allJobs', datasource_id: 'db', options: { mode: 'sql', query: 'select * from jobs limit 5' } }],
    } as never);
    const body = JSON.parse(String(out.content[0]!.text));
    expect(body.ok).toBe(false);
    expect(body.errors.join(' ')).toContain('already exists and this plan contains SQL queries');
  });
});

describe('repairing a saved SQL query through lint and apply, and Code mode', () => {
  beforeEach(() => clearAppPlansForTests());
  const APP = '6f1c2a3e-0000-4000-8000-000000000001';
  function fakeApp(saved: Record<string, unknown>) {
    const state = { queries: [{ id: 'q1', name: 'recent', kind: 'tooljetdb', data_source_id: 'db', options: saved }] };
    const client = {
      getApp: vi.fn(async () => ({ id: APP, build_mode: 'visual', pages: [] })),
      getAppSummary: vi.fn(async () => ({ app_id: APP, version_id: 'v1', name: 'App', pages: [], events: [], queries: structuredClone(state.queries) })),
      listDatasources: vi.fn(async () => [{ id: 'db', name: 'tooljetdb', kind: 'tooljetdb' }]),
      listTables: vi.fn(async () => []),
      getQueries: vi.fn(async () => structuredClone(state.queries)),
      createQueries: vi.fn(),
      updateQuery: vi.fn(async ({ queryId, options }: { queryId: string; options: Record<string, unknown> }) => {
        state.queries.find((query) => query.id === queryId)!.options = options; return { query_id: queryId };
      }),
      updateQueryDatasource: vi.fn(),
      getDevelopmentEnvironmentId: vi.fn(async () => 'env'),
      runQuery: vi.fn(async () => ({ status: 'ok', data: { results: [] } })),
    };
    return { client, state };
  }
  const body = (result: { content: Array<{ text?: string }> }) => JSON.parse(String(result.content[0]!.text));

  it('lint_app_spec + apply_app_phase: update: true saves it in SQL mode; restated without it, it is used as it is', async () => {
    const { client, state } = fakeApp(contract());
    const restated = body(await lintAppSpecTool(client as never).handler({ app_id: APP, version_id: 'v1',
      queries: [{ name: 'recent', datasource_id: 'db', options: contract() }] } as never));
    expect(restated.ok, JSON.stringify(restated)).toBe(true);
    expect(restated.warnings.join(' ')).toMatch(/already in the app exactly as written/);

    const repair = body(await lintAppSpecTool(client as never).handler({ app_id: APP, version_id: 'v1',
      queries: [{ name: 'recent', update: true, datasource_id: 'db', options: contract() }] } as never));
    expect(repair.ok, JSON.stringify(repair)).toBe(true);
    const applied = await applyAppPhaseTool(client as never).handler({ app_id: APP, version_id: 'v1', plan_token: repair.plan_token } as never);
    expect(applied.isError, String(applied.content[0]!.text)).toBeFalsy();
    expect(state.queries[0]!.options).toEqual(native());
  });

  it('a GUI query the editor wrote, leftover SQL and all, is saved as it is', async () => {
    const editorGui = { operation: 'list_rows', table_id: 't1', list_rows: { limit: 5 }, activeTab: 'GUI mode',
      prev_operation_selected: 'sql_execution', organization_id: 'org-1', sql_execution: { sqlQuery: 'SELECT 1' } };
    const { client, state } = fakeApp(editorGui);
    client.listTables.mockResolvedValue([{ id: 't1', table_name: 'tasks' }]);
    const plan = body(await lintAppSpecTool(client as never).handler({ app_id: APP, version_id: 'v1',
      queries: [{ name: 'recent', update: true, datasource_id: 'db', options: { ...editorGui, list_rows: { limit: 10 } } }] } as never));
    expect(plan.ok, JSON.stringify(plan)).toBe(true);
    const applied = await applyAppPhaseTool(client as never).handler({ app_id: APP, version_id: 'v1', plan_token: plan.plan_token } as never);
    expect(applied.isError, String(applied.content[0]!.text)).toBeFalsy();
    expect(state.queries[0]!.options).toEqual({ ...editorGui, list_rows: { limit: 10 } });
  });

  it('code_app_data: update: true saves it in SQL mode', async () => {
    const { client, state } = fakeApp(contract());
    client.getApp.mockResolvedValue({ id: APP, build_mode: 'code', pages: [] });
    Object.assign(client, { codeAppsRefuseScripts: vi.fn(async () => false) });
    const result = await codeAppDataTool(client as never).handler({ app_id: APP, version_id: 'v1',
      queries: [{ name: 'recent', update: true, options: contract() }] });
    expect(result.isError, String(result.content[0]!.text)).toBeFalsy();
    expect(body(result).applied).toMatchObject({ queries_updated: 1 });
    expect(state.queries[0]!.options).toEqual(native());
  });
});

describe('a ToolJet DB SQL workflow node', () => {
  // serverHolds: the options the server reads back, whatever was written, so readback proves what the planner meant to save.
  function fixture(serverHolds?: Record<string, unknown>) {
    let graph = definition({});
    const queries: QuerySummary[] = [];
    const client = {
      planScope: async () => 'scope',
      get: vi.fn(async () => ({ workflow_id: 'w', version_id: 'v', workspace_id: 'org', environment_id: 'env', editable: true, enabled: true,
        editor_url: 'url', definition: structuredClone(graph) }) as WorkflowSnapshot),
      listDatasources: vi.fn(async () => [{ id: 'db', kind: 'tooljetdb', name: 'tooljetdb', settings_url: '' }]),
      getQueries: vi.fn(async () => structuredClone(queries)),
      createWorkflowQuery: vi.fn(async (p: { name: string; kind: string; dataSourceId?: string; options: Record<string, unknown> }) => {
        const id = crypto.randomUUID();
        queries.push({ id, name: p.name, kind: p.kind, data_source_id: p.dataSourceId, options: structuredClone(serverHolds ?? p.options) });
        return { query_id: id, name: p.name };
      }),
      updateQuery: vi.fn(async (p: { queryId: string; name: string; options: Record<string, unknown> }) => {
        Object.assign(queries.find((q) => q.id === p.queryId)!, { name: p.name, options: p.options }); return { query_id: p.queryId };
      }),
      deleteQuery: vi.fn(),
      save: vi.fn(async (_snapshot: unknown, value: unknown) => { graph = structuredClone(value) as typeof graph; }),
    } as unknown as WorkflowClient;
    return { client, queries };
  }
  const nodes = (options: Record<string, unknown>, ids: { start?: string; read?: string } = {}) => specSchema.parse({
    nodes: [{ ref: 'start', type: 'start', ...(ids.start ? { existing_id: ids.start } : {}) },
      { ref: 'read', type: 'query', name: 'readRecent', datasource_id: 'db', options, ...(ids.read ? { existing_id: ids.read } : {}) }],
    edges: [{ ref: 'e1', from: 'start', to: 'read', port: 'default' }],
  });
  async function lintAndApply(client: WorkflowClient, spec: ReturnType<typeof nodes>) {
    const linted = await lintWorkflow(client, 'w', 'v', spec) as { plan_token?: string };
    expect(linted.plan_token, JSON.stringify(linted)).toEqual(expect.any(String));
    const applied = await applyWorkflow(client, linted.plan_token!);
    expect(applied).not.toHaveProperty('failed');
  }

  it('is created and updated in SQL mode, and the readback check holds both times', async () => {
    const { client, queries } = fixture();
    await lintAndApply(client, nodes(contract()));
    expect(queries).toHaveLength(1);
    expect(queries[0]!.options).toEqual(native());

    const saved = (await client.get('w', 'v')).definition.nodes;
    const ids = { start: saved.find((n) => n.type === 'input')!.id, read: saved.find((n) => n.type === 'query')!.id };
    await lintAndApply(client, nodes(contract({ sql_execution: { sqlQuery: 'SELECT id FROM requests LIMIT 5' } }), ids));
    expect(client.updateQuery).toHaveBeenCalledOnce();
    expect(queries[0]!.options).toEqual(native({ sql_execution: { sqlQuery: 'SELECT id FROM requests LIMIT 5' } }));
  });

  it('readback against the tabbed shape the server holds passes; against the untabbed one it fails', async () => {
    const tabbed = fixture(native());
    await lintAndApply(tabbed.client, nodes(contract()));
    const untabbed = fixture(contract());
    const linted = await lintWorkflow(untabbed.client, 'w', 'v', nodes(contract())) as { plan_token: string };
    expect(await applyWorkflow(untabbed.client, linted.plan_token)).toMatchObject({ failed: true, phase: 'readback' });
  });

  it('workflow lint reports what it rewrote, and an editor-written GUI node is saved as it is', async () => {
    const { client, queries } = fixture();
    const aliased = await lintWorkflow(client, 'w', 'v', nodes({ mode: 'sql', query: 'SELECT id FROM requests LIMIT 5' })) as { query_warnings: string[] };
    expect(aliased.query_warnings.join(' ')).toMatch(/node read: ToolJet DB query: .*sql_execution\.sqlQuery/);
    const flipped = await lintWorkflow(client, 'w', 'v', nodes({ operation: 'list_rows', table_id: 't', list_rows: { limit: 5 }, activeTab: 'SQL mode' })) as { query_warnings: string[] };
    expect(flipped.query_warnings.join(' ')).toMatch(/activeTab "SQL mode" saved as "GUI mode"/);

    const editorGui = { operation: 'list_rows', table_id: 't', list_rows: { limit: 5 }, activeTab: 'GUI mode',
      prev_operation_selected: 'sql_execution', organization_id: 'org-1', sql_execution: { sqlQuery: 'SELECT 1' } };
    const quiet = await lintWorkflow(client, 'w', 'v', nodes(editorGui)) as { query_warnings: string[] };
    expect(quiet.query_warnings.join(' ')).not.toMatch(/ToolJet DB query/);
    await lintAndApply(client, nodes(editorGui));
    expect(queries[0]!.options).toEqual(editorGui);
  });

  it('the workflow-node create route sends the tab for any caller, once the datasource is ToolJet DB', async () => {
    const fetcher = vi.fn(async () => Response.json({ id: 'q1', name: 'readRecent' }));
    const auth = { authedFetch: fetcher, getOrganizationId: async () => 'org', getOrganizationSlug: async () => 'workspace' } as unknown as Auth;
    const workflows = createWorkflowClient(auth, { apiUrl: 'http://localhost:3000', appUrl: 'http://localhost:3000', sessionToken: 'synthetic', workspaceId: 'org' },
      { assertDatasourceAllowed: vi.fn().mockResolvedValue(undefined), listDatasources: vi.fn().mockResolvedValue([
        { id: 'db', name: 'tooljetdb', kind: 'tooljetdb' }, { id: 'pg', name: 'warehouse', kind: 'postgresql' }]) } as never);
    const sent = () => JSON.parse((fetcher.mock.calls.at(-1) as unknown as [string, { body: string }])[1].body).options;
    const created = await workflows.createWorkflowQuery({ workflowId: 'w', versionId: 'v', name: 'readRecent', kind: 'tooljetdb', dataSourceId: 'db', options: contract() });
    expect(sent()).toEqual(native());
    expect(created.warnings).toBeUndefined();
    // An explicit tab it changes is reported.
    const flipped = await workflows.createWorkflowQuery({ workflowId: 'w', versionId: 'v', name: 'readRecent', kind: 'tooljetdb', dataSourceId: 'db',
      options: contract({ activeTab: 'GUI mode' }) });
    expect(flipped.warnings?.join(' ')).toMatch(/activeTab "GUI mode" saved as "SQL mode"/);
    // A kind the datasource does not have is the caller's word: the options go as given.
    const mixed = { mode: 'sql', query: 'SELECT 2', operation: 'sql_execution', sql_execution: { sqlQuery: 'SELECT 1' }, activeTab: 'GUI mode' };
    await workflows.createWorkflowQuery({ workflowId: 'w', versionId: 'v', name: 'readRecent', kind: 'tooljetdb', dataSourceId: 'pg', options: mixed });
    expect(sent()).toEqual(mixed);
  });
});

describe('review round 3', () => {
  it.each(['sql', 'SQL', 'sql_query', 'sqlquery', 'raw_sql', 'execute_sql', 'run_sql', 'sql_mode', 'sql mode', 'SQL mode', 'Sql_Execution'])(
    'operation alias "%s" is saved as the native operation, with a note', (operation) => {
      const { options, notes } = normalizeToolJetDbSqlMode({ operation, sql_execution: { sqlQuery: STATEMENT } });
      expect(options).toEqual(native());
      expect(notes.join(' ')).toMatch(/saved as "sql_execution"/);
    });

  it('the PostgreSQL shape names the SQL that runs: a different statement in sql_execution is refused, as before', () => {
    const conflict = { operation: '', mode: 'sql', query: 'SELECT 2', sql_execution: { sqlQuery: 'SELECT 1' } };
    expect(normalizeToolJetDbSqlMode(conflict).options).toBe(conflict);
    expect(prepareQueryOptionsForWrite('tooljetdb', conflict).errors.join(' ')).toMatch(/needs an operation/);
    // The same statement in both, or none in sql_execution: the PostgreSQL statement is the one saved.
    expect(normalizeToolJetDbSqlMode({ mode: 'sql', query: STATEMENT, sql_execution: { sqlQuery: ` ${STATEMENT}` } }).options)
      .toEqual({ query: STATEMENT, ...native({ sql_execution: { sqlQuery: ` ${STATEMENT}` } }) });
    expect(normalizeToolJetDbSqlMode({ mode: 'sql', query: STATEMENT, sql_execution: { sqlQuery: '' } }).options).toEqual(native());
  });

  it('the native operation keeps its own sqlQuery, blank or not, over a statement left outside sql_execution', () => {
    const saved = { operation: 'sql_execution', sql_execution: { sqlQuery: '   ' }, query: 'SELECT id FROM tasks', runOnPageLoad: true };
    const prepared = prepareQueryOptionsForWrite('tooljetdb', saved);
    expect(prepared.errors).toEqual([]);
    expect(prepared.options).toEqual({ ...saved, activeTab: 'SQL mode' });
    // Without a sqlQuery of its own, the statement still moves in.
    expect(normalizeToolJetDbSqlMode({ operation: 'sql_execution', query: STATEMENT }).options).toEqual(native());
  });

  it.each([
    ['a triple-brace object', '{{{ sqlQuery: variables.statement }}}'],
    ['a triple-brace object without spaces', '{{{sqlQuery: variables.statement}}}'],
    ['an object literal with nested braces', '{{ { sqlQuery: variables.statement, meta: { a: 1 }} }}'],
  ])('%s for sql_execution stays where it is', (_label, binding) => {
    const bound = { operation: 'sql_execution', sql_execution: binding };
    const { options, notes } = normalizeToolJetDbSqlMode(bound);
    expect(options).toEqual({ ...bound, activeTab: 'SQL mode' });
    expect(notes).toEqual([]);
  });

  it('explicit values it changes are reported; an omitted tab is set quietly', () => {
    const { options, notes } = normalizeToolJetDbSqlMode(contract({ mode: 'sql', activeTab: 'sql' }));
    expect(options).toEqual(native());
    expect(notes.join(' ')).toMatch(/dropped mode "sql"/);
    expect(notes.join(' ')).toMatch(/activeTab "sql" saved as "SQL mode"/);
    for (const activeTab of [null, '', false]) {
      expect(normalizeToolJetDbSqlMode(contract({ activeTab })).notes.join(' ')).toMatch(/saved as "SQL mode"/);
    }
    expect(normalizeToolJetDbSqlMode(contract()).notes).toEqual([]);
    // Without tidy (the client), mode stays and nothing is said about it.
    expect(normalizeToolJetDbSqlMode(contract({ mode: 'sql' }), { aliases: false }).notes).toEqual([]);
  });

  it("a kind only the caller vouches for keeps the SQL plugins' check of a top-level query", async () => {
    const client = {
      getQueries: vi.fn().mockResolvedValue([]),
      updateQuery: vi.fn().mockResolvedValue({ query_id: 'q1' }),
    };
    const options = { mode: 'sql', query: 'SELECT id FROM tasks WHERE id = {{variables.id}} LIMIT 5', operation: 'sql_execution',
      sql_execution: { sqlQuery: 'SELECT 1' } };
    const refused = await updateQueryTool(client as unknown as ToolJetClient).handler({ query_id: 'q1', version_id: 'v1', kind: 'tooljetdb', options });
    expect(refused.isError).toBe(true);
    expect(client.updateQuery).not.toHaveBeenCalled();
    // With the kind verified, the top-level query is a leftover ToolJet DB never runs.
    expect(prepareQueryOptionsForWrite('tooljetdb', options).errors).toEqual([]);
  });

  it('the tab warning describes what the editor shows for a falsy tab, and a query without SQL', () => {
    const tab = (options: Record<string, unknown>) =>
      validateQueryOptions('tooljetdb', options).warnings.find((w) => w.code === 'tooljetdb_sql_mode_tab')?.message ?? '';
    for (const activeTab of [false, 0, null, '']) {
      expect(tab(contract({ activeTab }))).toMatch(/has no activeTab: it runs its SQL, .*GUI mode/);
    }
    expect(tab({ operation: 'sql_execution' })).toMatch(/has no activeTab: it runs as SQL,/);
    expect(tab(contract({ activeTab: true }))).toMatch(/does not recognize/);
  });

  it.each(['OFFSET', 'BETWEEN', 'AND', 'OR', 'LIMIT', 'IN ('])('an unquoted binding after %s is reported', (keyword) => {
    const sql = `SELECT id FROM tasks WHERE id > 0 ${keyword} {{variables.value}}`;
    expect(toolJetDbSqlBindingIssues(sql).map((issue) => issue.code)).toEqual(['unquoted_tooljetdb_sql_binding']);
  });

  it('constants are never empty, and blank fallbacks, comments before a binding and quotes in a literal are caught', () => {
    const codes = (sql: string) => toolJetDbSqlBindingIssues(sql).map((issue) => issue.code);
    expect(codes('SELECT id FROM tasks LIMIT {{1 + 4}} OFFSET {{(2 * 10)}}')).toEqual([]);
    expect(codes('SELECT id FROM tasks WHERE id = {{variables.id || ""}}')).toEqual(['unquoted_tooljetdb_sql_binding']);
    expect(codes("SELECT id FROM tasks WHERE id = {{variables.id || ' '}}")).toEqual(['unquoted_tooljetdb_sql_binding']);
    expect(codes("SELECT id FROM tasks WHERE id = {{variables.id || 'none'}}")).toEqual([]);
    expect(codes('SELECT id FROM tasks WHERE id = /* input */ {{variables.id}}')).toEqual(['unquoted_tooljetdb_sql_binding']);
    expect(codes('SELECT id FROM tasks WHERE id = -- input\n {{variables.id}}')).toEqual(['unquoted_tooljetdb_sql_binding']);
    expect(codes(`SELECT id FROM tasks WHERE title = '{{"O'Neil"}}'`)).toEqual(['interpolated_tooljetdb_sql_binding']);
    expect(codes(`SELECT id FROM tasks WHERE title = '{{"Neil"}}'`)).toEqual([]);
    // A word that only ends like a keyword is not one: JOIN is not IN.
    expect(codes('SELECT id FROM tasks JOIN {{variables.other}} ON true LIMIT 5')).toEqual([]);
  });

  it('scans a statement once: thousands of bindings cost about as much as their text', () => {
    const list = (n: number) => `SELECT id FROM tasks WHERE id IN (${Array.from({ length: n }, (_, i) => `{{Number(variables.ids[${i}]) || 0}}`).join(', ')})`;
    const time = (sql: string) => { const start = performance.now(); toolJetDbSqlBindingIssues(sql); return performance.now() - start; };
    expect(toolJetDbSqlBindingIssues(list(20_000))).toEqual([]);
    time(list(2_000));
    // Ten times the bindings: far less than the hundred times a rescan of the prefix per binding would take.
    expect(time(list(20_000)) / Math.max(time(list(2_000)), 0.5)).toBeLessThan(40);
  });

  it('run_query names SQL mode switched off, without the generic connection advice', async () => {
    const query = { id: 'q1', name: 'recent', kind: 'tooljetdb', data_source_id: 'db',
      options: native({ sql_execution: { sqlQuery: 'SELECT id FROM tasks ORDER BY id LIMIT 5' } }) };
    const client = {
      getQuery: vi.fn().mockResolvedValue(query),
      runQuery: vi.fn().mockResolvedValue({ status: 'failed', message: 'SQL execution is disabled',
        description: 'Contact Admin to enable SQL execution', data: {} }),
      getDataSourceSchema: vi.fn().mockResolvedValue(undefined),
    };
    const out = await runQueryTool(client as unknown as ToolJetClient).handler({ query_id: 'q1', version_id: 'v1' } as never);
    const body = JSON.parse(String(out.content[0]!.text));
    expect(body.warnings.join(' ')).toMatch(/runs no ToolJet DB SQL/);
    expect(body.verification).toBeUndefined();
    expect(body.recovery).toBeUndefined();
    expect(JSON.stringify(body)).not.toMatch(/test_datasource_connection/);
  });
});
