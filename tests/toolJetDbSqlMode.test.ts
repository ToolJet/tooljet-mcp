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
    expect(normalizeToolJetDbSqlMode(contract({ mode: 'sql' }), { aliases: false }).options).toEqual(native());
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

  it('a statement moved from another key keeps the SQL binding checks that key had', () => {
    const unquoted = { operation: 'sql_execution', query: 'SELECT id FROM tasks WHERE status = {{variables.status}} LIMIT 10' };
    const prepared = prepareQueryOptionsForWrite('tooljetdb', unquoted, 'Query "q"');
    expect(prepared.errors.length).toBeGreaterThan(0);
    expect(prepared.errors.join(' ')).toEqual(validateQueryOptions('postgresql', { mode: 'sql', query: unquoted.query }).errors
      .filter((issue) => /binding|quote/i.test(issue.message)).map((issue) => `Query "q": ${issue.message}`).join(' '));
  });

  it('a kind only the caller vouches for gets the mode, not the rewrites', () => {
    const guarded = prepareQueryOptionsForWrite('tooljetdb', { mode: 'sql', query: STATEMENT }, undefined, { kindVerified: false });
    expect(guarded.options).toEqual({ mode: 'sql', query: STATEMENT });
    expect(guarded.errors.join(' ')).toMatch(/needs an operation/);
    expect(prepareQueryOptionsForWrite('tooljetdb', contract(), undefined, { kindVerified: false }).options).toEqual(native());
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
    const native_ = await updateQueryTool(client).handler({ query_id: 'q1', version_id: 'v1', kind: 'tooljetdb', options: contract() });
    expect(native_.isError).toBeFalsy();
    expect(client.updateQuery.mock.calls[0]![0].options).toEqual(native());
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
  const sources = [{ id: 'db', name: 'tooljetdb', kind: 'tooljetdb' }, { id: 'js', name: 'runjs', kind: 'runjs' }];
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
    await client.createQuery({ versionId: 'v1', dataSourceId: 'db', kind: 'tooljetdb', name: 'recent', options: contract() });
    expect(JSON.parse(auth.authedFetch.mock.calls[0]![1].body).options).toEqual(native());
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
