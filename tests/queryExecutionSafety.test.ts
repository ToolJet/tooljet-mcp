import { describe, expect, it } from 'vitest';
import {
  LARGE_READ_ROW_THRESHOLD,
  assessQueryRead,
  extractRowCount,
  resolvedReadRefusal,
  sameReadSource,
} from '../src/queryExecutionSafety.js';
import { batchSafeRead } from '../src/tools/runQueries.js';

describe('query execution safety', () => {
  it('allows bounded explicit-column SQL and refuses SELECT star even with a limit', () => {
    expect(assessQueryRead({
      id: 'bounded', kind: 'postgresql',
      options: { mode: 'sql', query: 'SELECT id, status FROM orders LIMIT 100' },
    })).toMatchObject({ provenRead: true, directSafe: true, selectStar: false, maxRows: 100 });

    const star = assessQueryRead({
      id: 'star', kind: 'postgresql',
      options: { mode: 'sql', query: 'SELECT orders.* FROM orders LIMIT 25' },
    });
    expect(star).toMatchObject({ provenRead: true, directSafe: false, selectStar: true });
    expect(star.reason).toMatch(/SELECT \* is refused.*schema.*required columns/i);
  });

  it('recognizes MSSQL TOP and Oracle FETCH FIRST as static bounds', () => {
    expect(assessQueryRead({
      id: 'mssql', kind: 'mssql',
      options: { mode: 'sql', query: 'SELECT TOP (25) [id], [name] FROM [dbo].[users]' },
    })).toMatchObject({ provenRead: true, directSafe: true, maxRows: 25, requiresCountPreflight: false });
    expect(assessQueryRead({
      id: 'oracle', kind: 'oracledb',
      options: { mode: 'sql', query: 'SELECT "ID", "NAME" FROM "USERS" FETCH FIRST 25 ROWS ONLY' },
    })).toMatchObject({ provenRead: true, directSafe: true, maxRows: 25, requiresCountPreflight: false });
    expect(assessQueryRead({
      id: 'mssql-star', kind: 'mssql', options: { mode: 'sql', query: 'SELECT TOP 25 * FROM [dbo].[users]' },
    })).toMatchObject({ provenRead: true, directSafe: false, selectStar: true });
  });

  it('requires a count preflight for unbounded or oversized row reads', () => {
    expect(assessQueryRead({
      id: 'unbounded', kind: 'postgresql',
      options: { mode: 'sql', query: 'SELECT id, status FROM public.orders' },
    })).toMatchObject({
      provenRead: true,
      directSafe: false,
      requiresCountPreflight: true,
      source: { kind: 'sql_table', value: 'public.orders' },
    });
    expect(assessQueryRead({
      id: 'oversized', kind: 'postgresql',
      options: { mode: 'sql', query: `SELECT id FROM orders LIMIT ${LARGE_READ_ROW_THRESHOLD + 1}` },
    })).toMatchObject({ directSafe: false, requiresCountPreflight: true });
  });

  it('recognizes same-source SQL and ToolJet DB count-only queries', () => {
    const sqlTarget = assessQueryRead({
      id: 'target', kind: 'postgresql', data_source_id: 'pg-main', options: { query: 'SELECT id FROM orders' },
    });
    const sqlCount = assessQueryRead({
      id: 'count', kind: 'postgresql', data_source_id: 'pg-main', options: { query: 'SELECT COUNT(*) AS total FROM orders' },
    });
    expect(sqlCount).toMatchObject({ directSafe: true, countOnly: true, fullSourceCount: true, maxRows: 1 });
    expect(sameReadSource(sqlTarget, sqlCount)).toBe(true);

    const tjCount = assessQueryRead({
      id: 'tj-count', kind: 'tooljetdb', options: {
        operation: 'list_rows', table_id: 'table-1',
        list_rows: { aggregates: { count: { column: 'id', aggFx: 'count' } } },
      },
    });
    expect(tjCount).toMatchObject({ directSafe: true, countOnly: true, fullSourceCount: true, maxRows: 1 });
  });

  it('does not let filtered, joined, or cross-datasource counts unlock a target read', () => {
    const target = assessQueryRead({
      id: 'target', kind: 'postgresql', data_source_id: 'pg-main',
      options: { query: 'SELECT id FROM orders WHERE status = \'open\'' },
    });
    const filtered = assessQueryRead({
      id: 'filtered', kind: 'postgresql', data_source_id: 'pg-main',
      options: { query: 'SELECT COUNT(*) FROM orders WHERE id = -1' },
    });
    const dynamic = assessQueryRead({
      id: 'dynamic', kind: 'supabase', data_source_id: 'sb1',
      options: { operation: 'count_rows', count_table_name: 'deployments', count_filters: '{{variables.filters}}' },
    });
    const otherDatasource = assessQueryRead({
      id: 'other', kind: 'postgresql', data_source_id: 'pg-replica',
      options: { query: 'SELECT COUNT(*) FROM orders' },
    });
    const joinedTarget = assessQueryRead({
      id: 'joined', kind: 'postgresql', data_source_id: 'pg-main',
      options: { query: 'SELECT o.id FROM orders o JOIN items i ON i.order_id = o.id' },
    });
    const fullCount = assessQueryRead({
      id: 'count', kind: 'postgresql', data_source_id: 'pg-main',
      options: { query: 'SELECT COUNT(*) FROM orders' },
    });

    expect(filtered.fullSourceCount).toBe(false);
    expect(sameReadSource(target, filtered)).toBe(false);
    expect(dynamic.fullSourceCount).toBe(false);
    expect(sameReadSource(target, dynamic)).toBe(false);
    expect(sameReadSource(target, otherDatasource)).toBe(false);
    expect(sameReadSource(joinedTarget, fullCount)).toBe(false);
  });

  it('rejects SQL statements with write, lock, or unproven function side effects', () => {
    expect(assessQueryRead({
      id: 'into', kind: 'postgresql',
      options: { query: 'SELECT id INTO archived_orders FROM orders LIMIT 10' },
    })).toMatchObject({ provenRead: false, directSafe: false });
    expect(assessQueryRead({
      id: 'lock', kind: 'postgresql',
      options: { query: 'SELECT id FROM orders LIMIT 10 FOR UPDATE' },
    })).toMatchObject({ provenRead: false, directSafe: false });
    expect(assessQueryRead({
      id: 'function', kind: 'postgresql', options: { query: 'SELECT rotate_secrets()' },
    })).toMatchObject({ provenRead: false, directSafe: false });
  });

  it('requires explicit confirmation for warehouse reads even when row-limited', () => {
    expect(assessQueryRead({
      id: 'bq', kind: 'bigquery', data_source_id: 'warehouse',
      options: { mode: 'sql', query: 'SELECT id FROM dataset.orders LIMIT 10' },
    })).toMatchObject({
      provenRead: true,
      directSafe: false,
      requiresCountPreflight: false,
      requiresBillableReadConfirmation: true,
    });
  });

  it('classifies only static REST GET requests as confirmable remote reads', () => {
    expect(assessQueryRead({
      id: 'rest-get', kind: 'restapi', data_source_id: 'github',
      options: { method: 'get', url: '/repos/facebook/react/releases/latest', url_params: [['per_page', '3']] },
    })).toMatchObject({
      provenRead: true,
      directSafe: false,
      requiresRemoteReadConfirmation: true,
      source: { kind: 'remote_endpoint', value: '/repos/facebook/react/releases/latest' },
    });
    expect(assessQueryRead({
      id: 'rest-post', kind: 'restapi', options: { method: 'post', url: '/issues' },
    })).toMatchObject({ provenRead: false, directSafe: false });
    expect(assessQueryRead({
      id: 'rest-dynamic', kind: 'restapi', options: { method: 'get', url: '/repos/{{components.repo.value}}' },
    })).toMatchObject({ provenRead: false, directSafe: false });
  });

  it('classifies bounded Supabase row reads without treating writes as reads', () => {
    expect(assessQueryRead({
      id: 'sb-read', kind: 'supabase', data_source_id: 'sb1',
      options: { operation: 'get_rows', get_table_name: 'deployments', get_limit: 25 },
    })).toMatchObject({ provenRead: true, requiresRemoteReadConfirmation: true, maxRows: 25 });
    expect(assessQueryRead({
      id: 'sb-write', kind: 'supabase', options: { operation: 'insert_row', insert_table_name: 'deployments' },
    })).toMatchObject({ provenRead: false });
    expect(assessQueryRead({
      id: 'sb-dynamic', kind: 'supabase',
      options: { operation: 'get_rows', get_table_name: '{{components.table.value}}', get_limit: 25 },
    })).toMatchObject({ provenRead: false });
  });

  it('judges Supabase Run SQL by its statement, like any other SQL', () => {
    const run = (query: string) => assessQueryRead({ id: 'sb-sql', kind: 'supabase', options: { operation: 'sql_query', query } });
    expect(run('SELECT id, status FROM orders LIMIT 25')).toMatchObject({ provenRead: true, directSafe: true, maxRows: 25 });
    expect(run('SELECT * FROM orders LIMIT 25')).toMatchObject({ directSafe: false, selectStar: true });
    expect(run('DELETE FROM orders')).toMatchObject({ provenRead: false });
    expect(run('SELECT id FROM orders LIMIT 5; DELETE FROM orders')).toMatchObject({ provenRead: false });
  });

  it('refuses a resolved Supabase SQL binding that carries a statement separator', () => {
    const query = { id: 'sb-sql', kind: 'supabase', options: { operation: 'sql_query', query: "SELECT id FROM orders WHERE status = '{{variables.s}}' LIMIT 5" } };
    expect(resolvedReadRefusal(query, assessQueryRead(query), { '{{variables.s}}': "x'; DELETE FROM orders" })).toMatch(/statement separator/);
  });

  it('accepts only unfiltered Supabase counts as a full-source preflight', () => {
    const target = assessQueryRead({
      id: 'target', kind: 'supabase', data_source_id: 'sb1',
      options: { operation: 'get_rows', get_table_name: 'deployments' },
    });
    const full = assessQueryRead({
      id: 'count', kind: 'supabase', data_source_id: 'sb1',
      options: { operation: 'count_rows', count_table_name: 'deployments', count_filters: [] },
    });
    const filtered = assessQueryRead({
      id: 'filtered', kind: 'supabase', data_source_id: 'sb1',
      options: { operation: 'count_rows', count_table_name: 'deployments', count_filters: [{ key: 'status' }] },
    });
    expect(full.fullSourceCount).toBe(true);
    expect(sameReadSource(target, full)).toBe(true);
    expect(filtered.fullSourceCount).toBe(false);
    expect(sameReadSource(target, filtered)).toBe(false);
  });

  it('extracts only an unambiguous one-row numeric count', () => {
    expect(extractRowCount({ status: 'ok', data: [{ total: '2400' }] })).toBe(2400);
    expect(extractRowCount({ status: 'ok', data: [{ total: 20, other: 2 }] })).toBeUndefined();
    expect(extractRowCount({ status: 'failed', data: [{ total: 20 }] })).toBeUndefined();
  });
});

describe('openapi read classification', () => {
  const q = (options: Record<string, unknown>) =>
    assessQueryRead({ id: 'q1', name: 'q', kind: 'openapi', options } as any);

  it('treats a static GET as a proven remote read needing confirmation', () => {
    const a = q({ host: 'https://httpbin.org', path: '/json', operation: 'get', params: {} });
    expect(a.provenRead).toBe(true);
    expect(a.directSafe).toBe(false);
    expect(a.requiresRemoteReadConfirmation).toBe(true);
    expect(a.source).toEqual({ kind: 'remote_endpoint', value: 'https://httpbin.org/json' });
  });

  it('refuses every non-GET method', () => {
    for (const operation of ['post', 'put', 'patch', 'delete']) {
      expect(q({ host: 'https://x.com', path: '/a', operation }).provenRead).toBe(false);
    }
  });

  it('refuses a missing or dynamic path, and dynamic params', () => {
    expect(q({ host: 'https://x.com', operation: 'get' }).provenRead).toBe(false);
    expect(q({ host: 'https://x.com', path: '/a/{{v}}', operation: 'get' }).provenRead).toBe(false);
    expect(q({ host: 'https://x.com', path: '/a', operation: 'get',
               params: { query: { s: '{{textinput1.value}}' } } }).provenRead).toBe(false);
  });
});

describe('batch refusal messages point at the tool that can run the query', () => {
  const query = (kind: string, options: Record<string, unknown>) =>
    ({ id: 'q1', name: 'q', kind, options }) as any;

  it('tells the caller to use singular run_query for a confirmable remote read', () => {
    for (const q of [
      query('openapi', { host: 'https://httpbin.org', path: '/json', operation: 'get', params: {} }),
      query('restapi', { method: 'get', url: 'https://api.example.com/things' }),
      query('servicenow', { operation: 'list_records', table: 'incident' }),
    ]) {
      const verdict = batchSafeRead(q);
      expect(verdict.safe).toBe(false);
      expect(verdict.reason).toContain('run_query');
      expect(verdict.reason).toContain('user_confirmed_remote_read:true');
    }
  });

  it('does not offer that path for something that is not a read at all', () => {
    const verdict = batchSafeRead(query('openapi', { host: 'https://x.com', path: '/a', operation: 'post' }));
    expect(verdict.safe).toBe(false);
    expect(verdict.reason).not.toContain('user_confirmed_remote_read');
  });
});
