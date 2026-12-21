import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeComponentSpec } from '../src/componentNormalization.js';
import { prepareComponentBatch } from '../src/componentBatch.js';
import { inPackSet, newPackSet } from '../src/packScope.js';
import { supportsTableSchemaLock, tableSchemaLockAvailable } from '../src/tableSchema.js';
import { updateComponentsTool } from '../src/tools/updateComponents.js';
import type { ToolJetClient } from '../src/tooljetClient.js';

const props = {
  columns: { value: [{ id: 'room', name: 'Room', key: 'room', columnType: 'string' }] },
  dataSourceSelector: { value: 'rawJson' },
  data: { value: '{{queries.floors.data}}' },
};
const grid = { name: 'rooms', type: 'Table', layout: { top: 0, left: 0, width: 24, height: 500 } };
const withLock = <T>(work: () => T) => inPackSet({ ...newPackSet(), tableSchemaLock: true }, work);

describe('Table compatibility', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['3.20.214-ee-lts', false], ['3.20.215-ee-lts', true], ['v3.21.66-beta', false],
    ['3.21.67-beta-cloud', true], ['4.0.6-ce-lts', true], ['3.19.999', false], ['unknown', false],
  ] as const)('detects %s', (version, expected) => {
    expect(supportsTableSchemaLock(version)).toBe(expected);
  });

  it('coalesces requests per API base and uses the installed version on legacy health responses', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ works: 'yeah' }))
      .mockResolvedValueOnce(Response.json({ installed_version: '3.20.215-lts' }))
      .mockResolvedValueOnce(Response.json({ version: '3.20.214-lts' }));
    vi.stubGlobal('fetch', fetch);
    const probe = () => tableSchemaLockAvailable('https://example.test/first');
    expect(await Promise.all([probe(), probe()])).toEqual([true, true]);
    expect(await tableSchemaLockAvailable('https://example.test/second')).toBe(false);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'https://example.test/first/api/health', 'https://example.test/first/api/metadata', 'https://example.test/second/api/health',
    ]);
    expect(fetch.mock.calls[0]![1]).toMatchObject({ redirect: 'error' });
  });

  it('falls back when the server cannot be identified', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await tableSchemaLockAvailable('https://unreachable.test')).toBe(false);
  });

  it('accepts direct data on new static tables and retains the legacy projection check', () => {
    const batch = () => prepareComponentBatch([{ ...grid, properties: props }]);
    const locked = withLock(batch);
    expect(locked.errors).toEqual([]);
    expect(locked.components[0]?.properties).toMatchObject({ autogenerateColumns: { value: false }, data: props.data });
    expect(batch().errors.join(' ')).toMatch(/Project the Table data binding/);
  });

  it('respects explicit autogeneration, dynamic columns and empty schemas', () => withLock(() => {
    const normalize = (patch: Record<string, unknown>) =>
      normalizeComponentSpec({ ...grid, properties: { ...props, ...patch } }).patch.properties?.autogenerateColumns;
    expect(normalize({ autogenerateColumns: true })).toEqual({ value: true });
    expect(normalize({ useDynamicColumn: true })).toBeUndefined();
    expect(normalize({ columns: [] })).toEqual({ value: true });
  }));

  async function update(locked: boolean, patch: Record<string, unknown>) {
    const properties = { ...props, autogenerateColumns: { value: !locked },
      data: { value: '{{queries.floors.data.map(r => ({room:r.room}))}}' } };
    const client = {
      getAppSummary: async () => ({
        app_id: 'app', pages: [{ id: 'page', components: [{ ...grid, id: 'grid', properties }] }], queries: [], events: [],
      }),
      updateComponents: vi.fn().mockResolvedValue({ updated: 1 }),
    };
    const result = await updateComponentsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app', version_id: 'v', page_id: 'page',
      updates: [{ component_id: 'grid', definition: { properties: patch } }],
    });
    expect(result.isError, result.content[0]!.text).not.toBe(true);
    return client.updateComponents.mock.calls[0]![0].updates[0].definition.properties;
  }

  it('locks and simplifies the binding in the same write', async () => {
    const patch = { autogenerateColumns: { value: false }, data: props.data };
    expect(await withLock(() => update(false, patch))).toMatchObject(patch);
  });

  it('preserves a saved lock on data and unrelated edits, even when the version lookup fails', async () => {
    expect((await update(true, { data: props.data })).autogenerateColumns).toBeUndefined();
    expect((await withLock(() => update(true, { rowsPerPage: { value: 12 } }))).autogenerateColumns).toBeUndefined();
  });
});
