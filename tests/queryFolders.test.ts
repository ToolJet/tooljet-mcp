import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createClient, ToolJetHttpError, type ToolJetClient } from '../src/tooljetClient.js';
import type { Auth } from '../src/auth.js';
import { withBranchContext, type Config } from '../src/config.js';
import { registerTools } from '../src/tools/index.js';
import { addQueriesTool } from '../src/tools/addQueries.js';
import {
  createQueryFoldersTool,
  deleteQueryFolderTool,
  listQueryFoldersTool,
  moveQueriesTool,
  renameQueryFolderTool,
} from '../src/tools/queryFolders.js';
import { buildLayout, describeLayout, LIST_QUERY_LIMIT, sameLayout } from '../src/queryFolders.js';

const VERSION = 'a1000000-0000-4000-8000-000000000001';
const APP = 'c1000000-0000-4000-8000-000000000001';
const UUID = (n: number) => `b1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

type Mapping = { id: string; parentId: string | null; childId: string; childType: 'query' | 'folder'; index: number };

/**
 * An in-memory ToolJet with the EE folder routes (server/ee data-query-folders): GET lists folders and every
 * mapping of the version, POST adds a folder at index 0 of the top level, batch-reorder upserts exact positions,
 * PATCH /:id renames (409 on a taken name), DELETE /:id with folder_only moves the children to the top.
 * mode "old" answers like a server without the module; "community" like the CE stub behind the license guard.
 * Like ToolJet before 4.0.11-lts, the folder routes accept any version: the version's own state is served on
 * GET /api/v2/apps/:id/versions/:id (status, released, frozen) for the tools to check first.
 */
function fakeToolJet(mode: 'ee' | 'old' | 'community' = 'ee') {
  const version = { identity: {}, status: 'DRAFT' as string | null, released: false, frozen: false };
  let next = 100;
  const queries = [
    { id: UUID(1), name: 'listOrders' },
    { id: UUID(2), name: 'updateOrder' },
    { id: UUID(3), name: 'listCustomers' },
    { id: UUID(4), name: 'legacyReport' },
  ];
  const folders: Array<{ id: string; name: string; appVersionId: string }> = [{ id: UUID(10), name: 'Orders', appVersionId: VERSION }];
  // legacyReport has no mapping (created before folders): the panel shows it first.
  const mappings: Mapping[] = [
    { id: UUID(20), parentId: null, childId: UUID(10), childType: 'folder', index: 0 },
    { id: UUID(21), parentId: UUID(10), childId: UUID(2), childType: 'query', index: 1 },
    { id: UUID(22), parentId: UUID(10), childId: UUID(1), childType: 'query', index: 0 },
    { id: UUID(23), parentId: null, childId: UUID(3), childType: 'query', index: 1 },
  ];
  const writes: Array<{ path: string; method: string; body: any }> = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const noRoute = (method: string, path: string) => json({ statusCode: 404, message: `Cannot ${method} ${path}`, path }, 404);
  const taken = (name: string) => `A folder named "${name}" already exists in this app version`;

  const authedFetch = vi.fn(async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (method !== 'GET') writes.push({ path, method, body });
    if (path === `/api/data-queries/${VERSION}`) return json({ data_queries: queries });
    if (path === `/api/v2/apps/${APP}/versions/${VERSION}?mode=edit`) {
      return json({
        id: APP, current_version_id: version.released ? VERSION : null, should_freeze_editor: version.frozen,
        editing_version: { id: VERSION, status: version.status, ...version.identity },
        editorEnvironment: { name: version.frozen ? 'production' : 'development' },
      });
    }
    if (path.startsWith('/api/apps?all=true&type=')) {
      return json({ apps: path.endsWith('front-end') ? [{ id: APP, editing_version: { id: VERSION } }] : [] });
    }
    if (!path.startsWith('/api/data-query-folders')) throw new Error(`Unexpected route: ${method} ${path}`);
    if (mode === 'old') return noRoute(method, path);
    if (path === `/api/data-query-folders?appVersionId=${VERSION}`) {
      return mode === 'community' ? json({ folders: [], folderMappings: [] }) : json({ folders, folderMappings: mappings });
    }
    if (mode === 'community') {
      return json({ statusCode: 451, message: "Oops! Your current plan doesn't have access to this feature." }, 451);
    }
    if (path === '/api/data-query-folders' && method === 'POST') {
      if (folders.some((folder) => folder.name === body.name)) return json({ statusCode: 409, message: taken(body.name) }, 409);
      const folder = { id: UUID(next++), name: body.name, appVersionId: body.appVersionId };
      folders.push(folder);
      for (const mapping of mappings) if (mapping.parentId === null) mapping.index += 1;
      const mapping: Mapping = { id: UUID(next++), parentId: null, childId: folder.id, childType: 'folder', index: 0 };
      mappings.push(mapping);
      return json({ folder, mapping }, 201);
    }
    if (path === '/api/data-query-folders/batch-reorder' && method === 'PATCH') {
      for (const item of body.items) {
        const existing = mappings.find((m) => m.childId === item.childId && m.childType === item.childType);
        if (existing) Object.assign(existing, { parentId: item.parentId ?? null, index: item.index });
        else mappings.push({ id: UUID(next++), ...item, parentId: item.parentId ?? null });
      }
      return json({});
    }
    const id = path.slice('/api/data-query-folders/'.length);
    const folder = folders.find((candidate) => candidate.id === id);
    if (!folder) return json({ statusCode: 404, message: 'Not Found' }, 404);
    if (method === 'PATCH') {
      if (folders.some((candidate) => candidate.name === body.name && candidate.id !== id)) return json({ statusCode: 409, message: taken(body.name) }, 409);
      folder.name = body.name;
      return json(folder);
    }
    if (method === 'DELETE' && body.mode === 'folder_only') {
      // As ToolJet does: shift the top level down by the child count, then move the children up keeping their index.
      const children = mappings.filter((m) => m.parentId === id);
      if (children.length) for (const mapping of mappings) if (mapping.parentId === null) mapping.index += children.length;
      for (const mapping of children) mapping.parentId = null;
      folders.splice(folders.indexOf(folder), 1);
      // A folder the panel does not show has no mapping of its own: nothing else is removed.
      const own = mappings.findIndex((m) => m.childId === id && m.childType === 'folder');
      if (own >= 0) mappings.splice(own, 1);
      return json({});
    }
    throw new Error(`Unexpected route: ${method} ${path}`);
  });
  const auth = { authedFetch, getOrganizationSlug: vi.fn().mockResolvedValue('workspace') } as unknown as Auth;
  return { client: createClient(auth, {} as Config), authedFetch, writes, folders, mappings, queries, version };
}

const body = (result: { content: Array<{ text: string }> }) => JSON.parse(result.content[0]!.text);
const names = (items: any[]) => items.map((item) => item.type === 'folder' ? { [item.name]: item.queries.map((q: any) => q.name) } : item.name);

describe('list_query_folders', () => {
  it('returns the panel tree: unmapped queries first, then by index, folder children by index', async () => {
    const { client } = fakeToolJet();
    const result = await listQueryFoldersTool(client).handler({ version_id: VERSION });
    expect(result.isError).toBeFalsy();
    const listed = body(result);
    expect(names(listed.items)).toEqual(['legacyReport', { Orders: ['listOrders', 'updateOrder'] }, 'listCustomers']);
    expect(listed).toMatchObject({ version_id: VERSION, folder_count: 1, query_count: 4, top_level_query_count: 2 });
  });

  it('keeps a query under a missing or unplaced folder at its top-level index, as the editor does', () => {
    const layout = buildLayout(
      {
        folders: [{ id: 'f1', name: 'Loose' }, { id: 'f2', name: 'Mapped' }],
        folderMappings: [
          { parentId: null, childId: 'f2', childType: 'folder', index: 1 },
          { parentId: 'gone', childId: 'q1', childType: 'query', index: 0 },
          { parentId: 'f1', childId: 'q2', childType: 'query', index: 2 },
        ],
      },
      [{ id: 'q1', name: 'orphan' }, { id: 'q2', name: 'inLoose' }]
    );
    // f1 has no mapping: the editor does not show it, and its query sits at the top level.
    expect(layout).toMatchObject({
      items: [
        { type: 'query', id: 'q1', name: 'orphan' },
        { type: 'folder', id: 'f2', name: 'Mapped', queries: [] },
        { type: 'query', id: 'q2', name: 'inLoose' },
      ],
      unplaced: [{ type: 'folder', id: 'f1', name: 'Loose', queries: [] }],
      hidden: [],
    });
    // Where each item is saved, which for q2 is not where it shows.
    expect(layout.saved.get('query:q2')).toEqual({ parentId: 'f1', index: 2 });
    expect(describeLayout(VERSION, layout)).toMatchObject({ folder_count: 1, unplaced_folders: [{ id: 'f1', name: 'Loose' }] });
  });

  it('nests a folder the API put inside another, and hides folders mapped in a loop as the editor does', () => {
    const nested = buildLayout(
      {
        folders: [{ id: 'f1', name: 'Outer' }, { id: 'f2', name: 'Inner' }],
        folderMappings: [
          { parentId: null, childId: 'f1', childType: 'folder', index: 0 },
          { parentId: 'f1', childId: 'q1', childType: 'query', index: 0 },
          { parentId: 'f1', childId: 'f2', childType: 'folder', index: 1 },
          { parentId: 'f2', childId: 'q2', childType: 'query', index: 0 },
        ],
      },
      [{ id: 'q1', name: 'a' }, { id: 'q2', name: 'b' }]
    );
    expect(nested.items).toEqual([{ type: 'folder', id: 'f1', name: 'Outer', queries: [
      { type: 'query', id: 'q1', name: 'a' },
      { type: 'folder', id: 'f2', name: 'Inner', queries: [{ type: 'query', id: 'q2', name: 'b' }] },
    ] }]);
    const loop = buildLayout(
      {
        folders: [{ id: 'f1', name: 'A' }, { id: 'f2', name: 'B' }],
        folderMappings: [
          { parentId: 'f2', childId: 'f1', childType: 'folder', index: 0 },
          { parentId: 'f1', childId: 'f2', childType: 'folder', index: 0 },
          { parentId: 'f1', childId: 'q1', childType: 'query', index: 1 },
          { parentId: null, childId: 'q2', childType: 'query', index: 0 },
        ],
      },
      [{ id: 'q1', name: 'inLoop' }, { id: 'q2', name: 'shown' }]
    );
    // The editor hangs the tree from the top level; a loop hangs from nothing, so it and what it holds never show.
    expect(loop.items).toEqual([{ type: 'query', id: 'q2', name: 'shown' }]);
    expect(describeLayout(VERSION, loop)).toMatchObject({
      folder_count: 0,
      unplaced_folders: [{ id: 'f1', name: 'A', in_loop: true }, { id: 'f2', name: 'B', in_loop: true }],
      hidden_queries: [{ type: 'query', id: 'q1', name: 'inLoop' }],
    });
  });

  it('lists one folder with folder_id, and counts instead of listing folder contents past the limit', async () => {
    const tj = fakeToolJet();
    const one = body(await listQueryFoldersTool(tj.client).handler({ version_id: VERSION, folder_id: 'Orders' }));
    expect(one).toMatchObject({ folder: { id: UUID(10), name: 'Orders' }, placed: true, query_count: 2 });
    expect(one.items.map((item: any) => item.name)).toEqual(['listOrders', 'updateOrder']);
    for (let n = 0; n <= LIST_QUERY_LIMIT; n++) {
      tj.queries.push({ id: UUID(1000 + n), name: `extra${n}` });
      tj.mappings.push({ id: UUID(5000 + n), parentId: UUID(10), childId: UUID(1000 + n), childType: 'query', index: n + 2 });
    }
    const listed = body(await listQueryFoldersTool(tj.client).handler({ version_id: VERSION }));
    expect(listed).toMatchObject({ compact: true, query_count: LIST_QUERY_LIMIT + 5 });
    expect(listed.items.find((item: any) => item.type === 'folder')).toEqual({
      type: 'folder', id: UUID(10), name: 'Orders', query_count: LIST_QUERY_LIMIT + 3,
    });
  });

  it('refuses a version_id that is not an id before any request', async () => {
    const tj = fakeToolJet();
    const result = await listQueryFoldersTool(tj.client).handler({ version_id: 'v1' });
    expect(result.content[0]!.text).toMatch(/version_id "v1" is not a ToolJet id/);
    expect(tj.authedFetch).not.toHaveBeenCalled();
  });
});

describe('create_query_folders', () => {
  it('creates new names in the given order and returns an existing name instead of failing', async () => {
    const tj = fakeToolJet();
    const result = await createQueryFoldersTool(tj.client).handler({ version_id: VERSION, names: ['Customers', ' Orders ', 'Reports'] });
    expect(result.isError).toBeFalsy();
    expect(body(result).folders).toEqual([
      { id: expect.any(String), name: 'Customers', created: true },
      { id: UUID(10), name: 'Orders', created: false },
      { id: expect.any(String), name: 'Reports', created: true },
    ]);
    // ToolJet puts each new folder on top; created last-first, they read in the order given.
    expect(tj.writes.map((write) => write.body.name)).toEqual(['Reports', 'Customers']);
    const listed = body(await listQueryFoldersTool(tj.client).handler({ version_id: VERSION }));
    expect(listed.items.filter((item: any) => item.type === 'folder').map((item: any) => item.name)).toEqual(['Customers', 'Reports', 'Orders']);
  });

  it('refuses a name ToolJet would reject, or one given twice, before any write', async () => {
    const tj = fakeToolJet();
    for (const bad of [['Sales/EU'], ['  '], ['Ops', 'Ops']]) {
      const result = await createQueryFoldersTool(tj.client).handler({ version_id: VERSION, names: bad });
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toMatch(/Nothing was created/);
    }
    expect(tj.authedFetch).not.toHaveBeenCalled();
  });

  it('reads only the folders, and refuses a name two existing folders share instead of picking one', async () => {
    const tj = fakeToolJet();
    tj.folders.push({ id: UUID(11), name: 'Orders', appVersionId: VERSION });
    const result = await createQueryFoldersTool(tj.client).handler({ version_id: VERSION, app_id: APP, names: ['Reports', 'Orders'] });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(new RegExp(`2 query folders are already named "Orders" \\(${UUID(10)}, ${UUID(11)}\\).*Nothing was created`));
    expect(tj.writes).toEqual([]);
    // The version read comes before any folder detail is returned: it proves the caller may open the version.
    expect(tj.authedFetch.mock.calls.map(([path]) => path)).toEqual([
      `/api/data-query-folders?appVersionId=${VERSION}`, `/api/v2/apps/${APP}/versions/${VERSION}?mode=edit`,
    ]);
  });
});

describe('create_query_folders when a write fails or races', () => {
  const failingCreate = (tj: ReturnType<typeof fakeToolJet>, failOn: number, error = 'ToolJet createQueryFolder failed (500): boom') => {
    let calls = 0;
    return vi.fn(async (versionId: string, name: string) => {
      if (++calls === failOn) throw new Error(error);
      return tj.client.createQueryFolder(versionId, name);
    });
  };

  it('takes a folder another writer created meanwhile (409) as existing', async () => {
    const tj = fakeToolJet();
    const createQueryFolder = vi.fn(async (versionId: string, name: string) => {
      await tj.client.createQueryFolder(versionId, name); // someone else, first
      return tj.client.createQueryFolder(versionId, name); // ours: 409
    });
    const client = { ...tj.client, createQueryFolder } as ToolJetClient;
    const result = body(await createQueryFoldersTool(client).handler({ version_id: VERSION, app_id: APP, names: ['Reports'] }));
    expect(result.folders).toEqual([{ id: tj.folders.find((f) => f.name === 'Reports')!.id, name: 'Reports', created: false }]);
  });

  it('names what was saved, what failed and what was not attempted after a failure part-way', async () => {
    const tj = fakeToolJet();
    const client = { ...tj.client, createQueryFolder: failingCreate(tj, 2) } as ToolJetClient;
    const result = await createQueryFoldersTool(client).handler({ version_id: VERSION, app_id: APP, names: ['A', 'B', 'C'] });
    const text = result.content[0]!.text;
    // Created last-first: C landed, B failed, A was never tried.
    expect(text).toMatch(/Persisted before failure: \[\{"id":"[^"]+","name":"C","confirmed":true\}\]/);
    expect(text).toMatch(/Failed: B: .*boom\. It may have been created: check with list_query_folders\. \| Not attempted: "A"\./);
    expect(text).not.toMatch(/Nothing was created/);
  });

  it('says nothing was created only for a definite refusal, never from a read after an unknown outcome', async () => {
    const tj = fakeToolJet();
    const refusing = vi.fn(async () => { throw new ToolJetHttpError(400, 'createQueryFolder', '{"statusCode":400,"message":"Invalid name"}'); });
    const refused = await createQueryFoldersTool({ ...tj.client, createQueryFolder: refusing } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, names: ['A', 'B'] });
    expect(refused.content[0]!.text).toMatch(/^Error: B: .*Invalid name.*\. Not attempted: "A"\. Nothing was created\.$/);

    // A 500 can come after ToolJet saved the folder: even a read that shows none does not prove it was not.
    const unknown = await createQueryFoldersTool({ ...tj.client, createQueryFolder: failingCreate(tj, 1) } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, names: ['A'] });
    expect(unknown.content[0]!.text).toMatch(/A: .*boom\. It may have been created: check with list_query_folders\./);
    expect(unknown.content[0]!.text).not.toMatch(/Nothing was created/);
    expect(tj.folders.map((folder) => folder.name)).toEqual(['Orders']);
  });

  it('reports every folder of the failed name as seen, without claiming it as created', async () => {
    const tj = fakeToolJet();
    let calls = 0;
    const createQueryFolder = vi.fn(async (versionId: string, name: string) => {
      if (++calls === 1) return tj.client.createQueryFolder(versionId, name);
      tj.folders.push({ id: UUID(97), name, appVersionId: VERSION }, { id: UUID(98), name, appVersionId: VERSION });
      throw new Error('ToolJet createQueryFolder failed (502): Bad Gateway');
    });
    const result = await createQueryFoldersTool({ ...tj.client, createQueryFolder } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, names: ['A', 'B'] });
    const text = result.content[0]!.text;
    expect(text).toMatch(/Persisted before failure: \[\{"id":"[^"]+","name":"B","confirmed":true\}\]/);
    expect(text).toMatch(new RegExp(`A: .*Bad Gateway\\. It may have been created.*now exists \\(${UUID(97)}, ${UUID(98)}\\), maybe made by someone else`));
  });

  it('checks the version right before each write, and stops when it is released part-way', async () => {
    const tj = fakeToolJet();
    const createQueryFolder = vi.fn(async (versionId: string, name: string) => {
      const created = await tj.client.createQueryFolder(versionId, name);
      tj.version.released = true; // another editor releases the version after the first folder
      return created;
    });
    const result = await createQueryFoldersTool({ ...tj.client, createQueryFolder } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, names: ['A', 'B'] });
    const text = result.content[0]!.text;
    expect(text).toMatch(/Persisted before failure: \[\{"id":"[^"]+","name":"B","confirmed":true\}\]/);
    expect(text).toMatch(/is the released version of the app, so its query folders cannot change\. Create or switch/);
    expect(text).toMatch(/Not attempted: "A"\./);
    expect(text).not.toMatch(/Nothing was/);
    expect(createQueryFolder).toHaveBeenCalledTimes(1);
  });

  it('does not claim nothing changed when a later folder meets a server without folder writes', async () => {
    const tj = fakeToolJet();
    let calls = 0;
    const createQueryFolder = vi.fn(async (versionId: string, name: string) => {
      if (++calls === 1) return tj.client.createQueryFolder(versionId, name);
      throw new ToolJetHttpError(451, 'createQueryFolder', '{"statusCode":451}');
    });
    const result = await createQueryFoldersTool({ ...tj.client, createQueryFolder } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, names: ['A', 'B'] });
    expect(result.content[0]!.text).toMatch(/Persisted before failure.*not available on this ToolJet edition or plan \(createQueryFolder answered 451\)\. Its queries/);
    expect(result.content[0]!.text).not.toMatch(/Nothing was changed/);
  });

  it('reads every folder back, including one that already existed, and names each outcome when one is gone', async () => {
    const tj = fakeToolJet();
    const createQueryFolder = vi.fn(async (versionId: string, name: string) => {
      const created = await tj.client.createQueryFolder(versionId, name);
      tj.folders.find((folder) => folder.name === 'Orders')!.name = 'Sales'; // renamed by someone else meanwhile
      return created;
    });
    const result = await createQueryFoldersTool({ ...tj.client, createQueryFolder } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, names: ['Orders', 'Reports'] });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(new RegExp(`"Orders" \\(${UUID(10)}\\) is renamed to "Sales"`));
    expect(result.content[0]!.text).toMatch(/"name":"Reports","created":true,"now":"present"/);
  });

  it('warns when the new folders read back in another order than given', async () => {
    const tj = fakeToolJet();
    let calls = 0;
    const createQueryFolder = vi.fn(async (versionId: string, name: string) => {
      const created = await tj.client.createQueryFolder(versionId, name);
      // Someone moves the first name's folder below the others meanwhile.
      if (++calls === 2) {
        const moved = tj.folders.find((folder) => folder.name === 'A')!.id;
        tj.mappings.find((m) => m.childType === 'folder' && m.childId === moved)!.index = 50;
      }
      return created;
    });
    const result = body(await createQueryFoldersTool({ ...tj.client, createQueryFolder } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, names: ['A', 'B'] }));
    expect(result.warnings).toContainEqual(expect.stringMatching(/read back in a different order than given/));
  });

  it('says nothing was written when a read before any write fails', async () => {
    const tj = fakeToolJet();
    const down = {
      ...tj.client,
      listQueryFolders: vi.fn(async () => { throw new Error('ToolJet listQueryFolders failed (502): Bad Gateway'); }),
    } as ToolJetClient;
    const results = [
      await createQueryFoldersTool(down).handler({ version_id: VERSION, app_id: APP, names: ['New'] }),
      await moveQueriesTool(down).handler({ version_id: VERSION, app_id: APP, moves: [{ query_id: 'listOrders', to_top_level: true }] }),
      await renameQueryFolderTool(down).handler({ version_id: VERSION, app_id: APP, folder_id: 'Orders', name: 'Sales' }),
      await deleteQueryFolderTool(down).handler({ version_id: VERSION, app_id: APP, folder_id: 'Orders', confirm: true }),
    ];
    expect(results.map((result) => result.content[0]!.text.match(/Bad Gateway\. (Nothing was \w+\.)$/)?.[1])).toEqual([
      'Nothing was created.', 'Nothing was moved.', 'Nothing was renamed.', 'Nothing was deleted.',
    ]);
    expect(tj.writes).toEqual([]);
  });

  it('warns when the read-back shows two folders of a name it created', async () => {
    const tj = fakeToolJet();
    const createQueryFolder = vi.fn(async (versionId: string, name: string) => {
      const created = await tj.client.createQueryFolder(versionId, name);
      tj.folders.push({ id: UUID(99), name, appVersionId: VERSION }); // a server without the name lock
      return created;
    });
    const client = { ...tj.client, createQueryFolder } as ToolJetClient;
    const result = body(await createQueryFoldersTool(client).handler({ version_id: VERSION, app_id: APP, names: ['Reports'] }));
    expect(result.warnings).toContainEqual(expect.stringMatching(/2 query folders are now named "Reports"/));
  });
});

describe('move_queries', () => {
  it('moves into a folder, between folders, back to the top and reorders, in one batch write', async () => {
    const tj = fakeToolJet();
    await createQueryFoldersTool(tj.client).handler({ version_id: VERSION, names: ['Customers'] });
    tj.writes.length = 0;
    const result = await moveQueriesTool(tj.client).handler({
      version_id: VERSION,
      moves: [
        { query_id: 'listCustomers', to_folder_id: 'Customers' },
        { query_id: UUID(2), to_folder_id: 'Customers', position: 0 },
        { query_id: 'listOrders', to_top_level: true, position: 0 },
        { folder_id: 'Orders', position: 0 },
      ],
    });
    expect(result.isError).toBeFalsy();
    const moved = body(result);
    expect(moved.changed).toBe(true);
    // Only the lists that changed come back; the whole tree is list_query_folders'.
    expect(moved.changed_lists.map((list: any) => [list.folder_id === null ? 'top' : list.name, list.items.map((item: any) => item.name)])).toEqual([
      ['top', ['Orders', 'listOrders', 'legacyReport', 'Customers']],
      ['Orders', []],
      ['Customers', ['updateOrder', 'listCustomers']],
    ]);
    const listed = body(await listQueryFoldersTool(tj.client).handler({ version_id: VERSION }));
    expect(names(listed.items)).toEqual([{ Orders: [] }, 'listOrders', 'legacyReport', { Customers: ['updateOrder', 'listCustomers'] }]);
    expect(tj.writes).toHaveLength(1);
    expect(tj.writes[0]!.path).toBe('/api/data-query-folders/batch-reorder');
    // Only the changed lists, with dense positions; the unmapped legacyReport gets its mapping.
    expect(tj.writes[0]!.body.items).toEqual([
      { childId: UUID(10), childType: 'folder', index: 0, parentId: null },
      { childId: UUID(1), childType: 'query', index: 1, parentId: null },
      { childId: UUID(4), childType: 'query', index: 2, parentId: null },
      { childId: expect.any(String), childType: 'folder', index: 3, parentId: null },
      { childId: UUID(2), childType: 'query', index: 0, parentId: expect.any(String) },
      { childId: UUID(3), childType: 'query', index: 1, parentId: expect.any(String) },
    ]);
  });

  it('reorders inside a folder when to_folder_id is omitted, and writes nothing for a no-op', async () => {
    const tj = fakeToolJet();
    const reordered = body(await moveQueriesTool(tj.client).handler({ version_id: VERSION, moves: [{ query_id: 'updateOrder', position: 0 }] }));
    expect(reordered.changed_lists).toEqual([{ folder_id: UUID(10), name: 'Orders', items: [
      { type: 'query', id: UUID(2), name: 'updateOrder' }, { type: 'query', id: UUID(1), name: 'listOrders' },
    ] }]);
    expect(tj.writes[0]!.body.items).toEqual([
      { childId: UUID(2), childType: 'query', index: 0, parentId: UUID(10) },
      { childId: UUID(1), childType: 'query', index: 1, parentId: UUID(10) },
    ]);
    tj.writes.length = 0;
    tj.authedFetch.mockClear();
    const same = body(await moveQueriesTool(tj.client).handler({ version_id: VERSION, moves: [{ query_id: 'updateOrder', to_folder_id: 'Orders', position: 0 }] }));
    expect(same.changed).toBe(false);
    expect(tj.writes).toEqual([]);
    // A no-op reads the version once (the caller may open it) and writes nothing.
    expect(tj.authedFetch.mock.calls.filter(([path]) => String(path).startsWith('/api/v2/apps/'))).toHaveLength(1);
  });

  it('refuses unknown targets, a folder into a folder, and a move naming both or neither, before any write', async () => {
    const tj = fakeToolJet();
    const cases = [
      [{ query_id: 'nope', to_folder_id: 'Orders' }, /No query with id or name "nope"/],
      [{ query_id: 'listOrders', to_folder_id: 'Nowhere' }, /No query folder with id or name "Nowhere"/],
      [{ folder_id: 'Orders', to_folder_id: 'Orders' }, /cannot move into another folder/],
      [{ query_id: 'listOrders', folder_id: 'Orders' }, /exactly one of query_id/],
      [{ position: 0 }, /exactly one of query_id/],
      [{ query_id: 'listOrders', to_folder_id: 'Orders', to_top_level: true }, /not both/],
      [{ query_id: ' ' }, /query_id is empty/],
    ] as const;
    for (const [move, message] of cases) {
      const result = await moveQueriesTool(tj.client).handler({ version_id: VERSION, moves: [move] });
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toMatch(message);
      expect(result.content[0]!.text).toMatch(/Nothing was moved/);
    }
    expect(tj.writes).toEqual([]);
  });

  it('refuses a malformed move before reading anything', async () => {
    const tj = fakeToolJet();
    const result = await moveQueriesTool(tj.client).handler({ version_id: VERSION, moves: [{ query_id: 'listOrders' }, { position: 1 }] });
    expect(result.content[0]!.text).toMatch(/moves\[1\]: name exactly one of query_id.*Nothing was moved/);
    expect(tj.authedFetch).not.toHaveBeenCalled();
  });

  it('says a move ToolJet accepted may have been saved when reading it back fails', async () => {
    const tj = fakeToolJet();
    let reads = 0;
    const listQueryFolders = vi.fn(async (versionId: string) => {
      // The first read plans, the second is taken right before writing, the third reads the write back.
      if (++reads > 2) throw new Error('ToolJet listQueryFolders failed (502): Bad Gateway');
      return tj.client.listQueryFolders(versionId);
    });
    const client = { ...tj.client, listQueryFolders } as ToolJetClient;
    const result = await moveQueriesTool(client).handler({ version_id: VERSION, moves: [{ query_id: 'listCustomers', to_folder_id: 'Orders' }] });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/ToolJet accepted the move \(\d+ positions\), but reading the folders back failed.*502.*may have been saved/);
    expect(result.content[0]!.text).not.toMatch(/Nothing was changed/);
    expect(tj.writes).toHaveLength(1);
  });

  it('reports a read-back that does not match instead of claiming success', async () => {
    const tj = fakeToolJet();
    const client = { ...tj.client, reorderQueryFolderItems: vi.fn().mockResolvedValue(undefined) } as ToolJetClient;
    const result = await moveQueriesTool(client).handler({ version_id: VERSION, moves: [{ query_id: 'listCustomers', to_folder_id: 'Orders' }] });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/reading the folders back shows a different order/);
  });

  it('plans again on the read taken right before writing, so a change made meanwhile is not overwritten', async () => {
    const tj = fakeToolJet();
    let reads = 0;
    const listQueryFolders = vi.fn(async (versionId: string) => {
      const listed = await tj.client.listQueryFolders(versionId);
      // After the first read, someone else moves listCustomers into Orders.
      if (++reads === 1) Object.assign(tj.mappings.find((m) => m.childId === UUID(3))!, { parentId: UUID(10), index: 2 });
      return listed;
    });
    const client = { ...tj.client, listQueryFolders } as ToolJetClient;
    const result = body(await moveQueriesTool(client).handler({ version_id: VERSION, moves: [{ query_id: 'updateOrder', position: 0 }] }));
    expect(result).toMatchObject({ changed: true, replanned: true });
    expect(tj.writes[0]!.body.items).toEqual([
      { childId: UUID(2), childType: 'query', index: 0, parentId: UUID(10) },
      { childId: UUID(1), childType: 'query', index: 1, parentId: UUID(10) },
      { childId: UUID(3), childType: 'query', index: 2, parentId: UUID(10) },
    ]);
  });

  it('places an unplaced folder with {folder_id, position}, and refuses a query into it before that', async () => {
    const tj = fakeToolJet();
    tj.folders.push({ id: UUID(11), name: 'Hidden', appVersionId: VERSION });
    const refused = await moveQueriesTool(tj.client).handler({ version_id: VERSION, moves: [{ query_id: 'listCustomers', to_folder_id: 'Hidden' }] });
    expect(refused.content[0]!.text).toMatch(/"Hidden" .* has no place in the query panel.*Nothing was moved/);
    const placed = body(await moveQueriesTool(tj.client).handler({ version_id: VERSION, moves: [
      { folder_id: 'Hidden', position: 1 }, { query_id: 'listCustomers', to_folder_id: 'Hidden' },
    ] }));
    expect(placed.changed).toBe(true);
    const listed = body(await listQueryFoldersTool(tj.client).handler({ version_id: VERSION }));
    expect(names(listed.items)).toEqual(['legacyReport', { Hidden: ['listCustomers'] }, { Orders: ['listOrders', 'updateOrder'] }]);
    expect(listed).not.toHaveProperty('unplaced_folders');
  });

  it('moves a query inside a nested folder and keeps the nested folder in its parent list', async () => {
    const tj = fakeToolJet();
    tj.folders.push({ id: UUID(11), name: 'Inner', appVersionId: VERSION });
    tj.mappings.push({ id: UUID(30), parentId: UUID(10), childId: UUID(11), childType: 'folder', index: 2 });
    await moveQueriesTool(tj.client).handler({ version_id: VERSION, moves: [{ query_id: 'listOrders', to_folder_id: 'Inner' }] });
    // Orders only lost listOrders, so its other saved positions are left as they are: one position is written.
    expect(tj.writes[0]!.body.items).toEqual([{ childId: UUID(1), childType: 'query', index: 0, parentId: UUID(11) }]);
    const listed = body(await listQueryFoldersTool(tj.client).handler({ version_id: VERSION }));
    expect(names(listed.items)).toEqual(['legacyReport', { Orders: ['updateOrder', 'Inner'] }, 'listCustomers']);
    expect(body(await listQueryFoldersTool(tj.client).handler({ version_id: VERSION, folder_id: 'Inner' })).items)
      .toEqual([{ type: 'query', id: UUID(1), name: 'listOrders' }]);
  });
});

describe('the version check before a folder write', () => {
  const writes = {
    create_query_folders: (client: ToolJetClient, app_id?: string) => createQueryFoldersTool(client).handler({ version_id: VERSION, app_id, names: ['Reports'] }),
    move_queries: (client: ToolJetClient, app_id?: string) => moveQueriesTool(client).handler({ version_id: VERSION, app_id, moves: [{ query_id: 'listCustomers', to_folder_id: 'Orders' }] }),
    rename_query_folder: (client: ToolJetClient, app_id?: string) => renameQueryFolderTool(client).handler({ version_id: VERSION, app_id, folder_id: 'Orders', name: 'Sales' }),
    delete_query_folder: (client: ToolJetClient, app_id?: string) => deleteQueryFolderTool(client).handler({ version_id: VERSION, app_id, folder_id: 'Orders', confirm: true }),
  };

  it.each(Object.entries(writes))('%s checks the branch of the requested draft before writing', async (_name, call) => {
    for (const [identity, active, message] of [
      [{ branch_id: UUID(7) }, UUID(8), /belongs to branch/],
      [{ branchId: UUID(7), versionType: 'branch' }, undefined, /feature branch/],
      [{ is_stub: true }, UUID(7), /placeholder/],
    ] as const) {
      const tj = fakeToolJet();
      tj.version.identity = identity;
      const result = await withBranchContext(active, () => call(tj.client, APP));
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toMatch(message);
      expect(tj.writes).toEqual([]);
    }
    const tj = fakeToolJet();
    tj.version.identity = { branchId: UUID(7), versionType: 'branch' };
    const result = await withBranchContext(UUID(7).toUpperCase(), () => call(tj.client));
    expect(result.isError).toBeFalsy();
    expect(tj.writes).toHaveLength(1);
  });

  it.each(Object.entries(writes))('%s refuses a released, saved or frozen version that an older ToolJet would accept', async (_name, call) => {
    for (const [state, message] of [
      [{ released: true }, /is the released version of the app.*Nothing was \w+\./],
      [{ status: 'PUBLISHED' }, /is saved \(PUBLISHED\), not a draft.*Nothing was \w+\./],
      [{ status: null }, /has no draft status.*Nothing was \w+\./],
      [{ frozen: true }, /in the production environment is read-only.*Nothing was \w+\./],
    ] as const) {
      const tj = fakeToolJet();
      Object.assign(tj.version, state);
      const result = await call(tj.client, APP);
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toMatch(message);
      expect(tj.writes).toEqual([]);
    }
  });

  it.each(Object.entries(writes))('%s checks with one read when app_id is given, and finds the app when it is not', async (_name, call) => {
    const withApp = fakeToolJet();
    expect((await call(withApp.client, APP)).isError).toBeFalsy();
    const paths = withApp.authedFetch.mock.calls.map(([path]) => String(path));
    // A move reads the version with each of its two tree reads, the last right before writing.
    const reads = _name === 'move_queries' ? 2 : 1;
    expect(paths.filter((path) => path.startsWith('/api/v2/apps/'))).toEqual(Array(reads).fill(`/api/v2/apps/${APP}/versions/${VERSION}?mode=edit`));
    expect(paths.some((path) => path.startsWith('/api/apps?'))).toBe(false);
    const without = fakeToolJet();
    expect((await call(without.client)).isError).toBeFalsy();
    expect(without.authedFetch.mock.calls.some(([path]) => String(path).startsWith('/api/apps?all=true'))).toBe(true);
  });

  it('writes nothing when the version cannot be read, and refuses an app_id that is not an id', async () => {
    const tj = fakeToolJet();
    const client = { ...tj.client, getVersionEditState: vi.fn().mockRejectedValue(new Error('ToolJet getVersionEditState failed (403): Forbidden')) } as ToolJetClient;
    const result = await moveQueriesTool(client).handler({ version_id: VERSION, app_id: APP, moves: [{ query_id: 'listCustomers', to_folder_id: 'Orders' }] });
    expect(result.content[0]!.text).toMatch(/Could not confirm that version .* is a draft.*403.*Nothing was moved/);
    expect(tj.writes).toEqual([]);
    const bad = await renameQueryFolderTool(tj.client).handler({ version_id: VERSION, app_id: 'my-app', folder_id: 'Orders', name: 'Sales' });
    expect(bad.content[0]!.text).toMatch(/app_id "my-app" is not a ToolJet id.*Nothing was renamed/);
  });
});

describe('rename_query_folder and delete_query_folder', () => {
  it('renames by name, refuses a taken name before writing, and is a no-op for the same name', async () => {
    const tj = fakeToolJet();
    await createQueryFoldersTool(tj.client).handler({ version_id: VERSION, names: ['Customers'] });
    tj.writes.length = 0;
    const taken = await renameQueryFolderTool(tj.client).handler({ version_id: VERSION, folder_id: 'Orders', name: 'Customers' });
    expect(taken.content[0]!.text).toMatch(/already named "Customers"/);
    expect(body(await renameQueryFolderTool(tj.client).handler({ version_id: VERSION, folder_id: 'Orders', name: 'Orders' })).renamed).toBe(false);
    expect(tj.writes).toEqual([]);
    const renamed = body(await renameQueryFolderTool(tj.client).handler({ version_id: VERSION, folder_id: 'Orders', name: 'Sales Orders' }));
    expect(renamed).toEqual({ folder_id: UUID(10), old_name: 'Orders', name: 'Sales Orders', renamed: true });
    expect(tj.writes).toEqual([{ path: `/api/data-query-folders/${UUID(10)}`, method: 'PATCH', body: { name: 'Sales Orders' } }]);
  });

  it('deletes only the folder (folder_only), its queries move to the top level', async () => {
    const tj = fakeToolJet();
    const result = body(await deleteQueryFolderTool(tj.client).handler({ version_id: VERSION, folder_id: 'Orders', confirm: true }));
    expect(result).toEqual({
      deleted: true, folder_id: UUID(10), name: 'Orders',
      queries_moved_to_top_level: [{ id: UUID(1), name: 'listOrders' }, { id: UUID(2), name: 'updateOrder' }],
    });
    expect(tj.writes).toEqual([{ path: `/api/data-query-folders/${UUID(10)}`, method: 'DELETE', body: { mode: 'folder_only' } }]);
    const listed = body(await listQueryFoldersTool(tj.client).handler({ version_id: VERSION }));
    expect(listed.folder_count).toBe(0);
    // ToolJet puts the folder's queries at the top, ahead of the rest of the top level.
    expect(names(listed.items)).toEqual(['legacyReport', 'listOrders', 'updateOrder', 'listCustomers']);
  });

  it('reports only the queries the read-back shows at the top level', async () => {
    const tj = fakeToolJet();
    const deleteQueryFolder = vi.fn(async (folderId: string) => {
      await tj.client.deleteQueryFolder(folderId);
      // Someone else moved updateOrder into another folder meanwhile.
      tj.folders.push({ id: UUID(12), name: 'Archive', appVersionId: VERSION });
      tj.mappings.push({ id: UUID(13), parentId: null, childId: UUID(12), childType: 'folder', index: 9 });
      Object.assign(tj.mappings.find((m) => m.childId === UUID(2))!, { parentId: UUID(12), index: 0 });
    });
    const client = { ...tj.client, deleteQueryFolder } as ToolJetClient;
    const result = body(await deleteQueryFolderTool(client).handler({ version_id: VERSION, folder_id: 'Orders', confirm: true }));
    expect(result.queries_moved_to_top_level).toEqual([{ id: UUID(1), name: 'listOrders' }]);
  });

  it('refuses a name another writer took meanwhile (409), and a rename that does not read back', async () => {
    const tj = fakeToolJet();
    const renameQueryFolder = vi.fn(async (folderId: string, name: string) => {
      tj.folders.push({ id: UUID(11), name, appVersionId: VERSION });
      return tj.client.renameQueryFolder(folderId, name);
    });
    const raced = await renameQueryFolderTool({ ...tj.client, renameQueryFolder } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, folder_id: 'Orders', name: 'Sales' });
    expect(raced.content[0]!.text).toMatch(/Another query folder is already named "Sales"\. Nothing was renamed\./);

    const fresh = fakeToolJet();
    const ignored = { ...fresh.client, renameQueryFolder: vi.fn().mockResolvedValue(undefined) } as ToolJetClient;
    const result = await renameQueryFolderTool(ignored).handler({ version_id: VERSION, app_id: APP, folder_id: 'Orders', name: 'Sales' });
    expect(result.content[0]!.text).toMatch(/accepted the rename but folder .* reads back as "Orders"/);
  });

  it('reports a nested folder moved to the top level when its parent is deleted', async () => {
    const tj = fakeToolJet();
    tj.folders.push({ id: UUID(11), name: 'Inner', appVersionId: VERSION });
    tj.mappings.push({ id: UUID(30), parentId: UUID(10), childId: UUID(11), childType: 'folder', index: 2 });
    const result = body(await deleteQueryFolderTool(tj.client).handler({ version_id: VERSION, app_id: APP, folder_id: 'Orders', confirm: true }));
    expect(result.folders_moved_to_top_level).toEqual([{ id: UUID(11), name: 'Inner' }]);
    expect(result.queries_moved_to_top_level).toHaveLength(2);
  });

  it('needs confirm:true through the MCP transport', async () => {
    const tj = fakeToolJet();
    const server = new McpServer({ name: 'query-folder-test', version: '1' });
    registerTools(server, tj.client);
    const mcp = new Client({ name: 'query-folder-client', version: '1' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(serverTransport); await mcp.connect(clientTransport);
      const refused = await mcp.callTool({ name: 'delete_query_folder', arguments: { version_id: VERSION, folder_id: 'Orders' } });
      expect(refused.isError).toBe(true);
      const unknown = await mcp.callTool({ name: 'move_queries', arguments: { version_id: VERSION, moves: [{ query_id: 'listOrders', folder: 'Orders' }] } });
      expect(unknown.isError).toBe(true);
      expect(tj.writes).toEqual([]);
    } finally {
      await mcp.close(); await server.close();
    }
  });
});

describe('a ToolJet without query folders', () => {
  const calls = {
    list_query_folders: (client: ToolJetClient) => listQueryFoldersTool(client).handler({ version_id: VERSION }),
    create_query_folders: (client: ToolJetClient) => createQueryFoldersTool(client).handler({ version_id: VERSION, names: ['Reports'] }),
    move_queries: (client: ToolJetClient) => moveQueriesTool(client).handler({ version_id: VERSION, moves: [{ query_id: 'listOrders', position: 0 }] }),
    rename_query_folder: (client: ToolJetClient) => renameQueryFolderTool(client).handler({ version_id: VERSION, folder_id: 'Orders', name: 'Sales' }),
    delete_query_folder: (client: ToolJetClient) => deleteQueryFolderTool(client).handler({ version_id: VERSION, folder_id: 'Orders', confirm: true }),
  };

  it.each(Object.entries(calls))('%s on an older ToolJet says which version it needs and writes nothing', async (_name, call) => {
    const tj = fakeToolJet('old');
    const result = await call(tj.client);
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/Query folders need ToolJet 3\.20\.146-lts or 3\.21\.23-beta, or a later release/);
    expect(result.content[0]!.text).toMatch(/Nothing was changed/);
    expect(tj.writes).toEqual([]);
  });

  it('Community Edition lists every query at the top level and refuses a write with an edition message', async () => {
    const tj = fakeToolJet('community');
    const listed = body(await listQueryFoldersTool(tj.client).handler({ version_id: VERSION }));
    expect(listed).toMatchObject({ folder_count: 0, query_count: 4, top_level_query_count: 4 });
    const result = await createQueryFoldersTool(tj.client).handler({ version_id: VERSION, names: ['Reports'] });
    expect(result.content[0]!.text).toMatch(/not available on this ToolJet edition or plan \(createQueryFolder answered 451\)/);
  });

  it('Community Edition: a move is refused for the edition, and a folder by name says why none exist', async () => {
    const tj = fakeToolJet('community');
    const moved = await moveQueriesTool(tj.client).handler({ version_id: VERSION, app_id: APP, moves: [{ query_id: 'legacyReport', position: 0 }] });
    expect(moved.content[0]!.text).toMatch(/not available on this ToolJet edition or plan \(reorderQueryFolderItems answered 451\)/);
    for (const result of [
      await renameQueryFolderTool(tj.client).handler({ version_id: VERSION, app_id: APP, folder_id: 'Orders', name: 'Sales' }),
      await deleteQueryFolderTool(tj.client).handler({ version_id: VERSION, app_id: APP, folder_id: 'Orders', confirm: true }),
    ]) {
      expect(result.content[0]!.text).toMatch(/This version has no query folders\. A Community Edition ToolJet always lists none/);
      expect(result.content[0]!.text).toMatch(/Nothing was (renamed|deleted)/);
    }
    expect(tj.writes.map((write) => write.path)).toEqual(['/api/data-query-folders/batch-reorder']);
  });

  it("passes ToolJet's own 404 (an id outside the workspace) through unchanged", async () => {
    const tj = fakeToolJet();
    tj.folders.length = 0;
    tj.authedFetch.mockImplementationOnce(async () => new Response(JSON.stringify({ statusCode: 404, message: 'App version not found' }), { status: 404 }));
    const result = await listQueryFoldersTool(tj.client).handler({ version_id: VERSION });
    expect(result.content[0]!.text).toMatch(/listQueryFolders failed \(404\).*App version not found/);
    expect(result.content[0]!.text).not.toMatch(/need ToolJet/);
  });

  it('does not blame the folder API for a plain 404 from the query list', async () => {
    const tj = fakeToolJet();
    const client = { ...tj.client, getQueries: vi.fn(async () => tj.client.getQueries('missing-version')) } as ToolJetClient;
    tj.authedFetch.mockImplementation(async (path: string) =>
      path === '/api/data-queries/missing-version'
        ? new Response('Not Found', { status: 404 })
        : new Response(JSON.stringify({ folders: [], folderMappings: [] }), { status: 200 }));
    const result = await listQueryFoldersTool(client).handler({ version_id: VERSION });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).not.toMatch(/need ToolJet/);
  });
});

describe('add_queries folder_id', () => {
  function addClient(listQueryFolders: ToolJetClient['listQueryFolders']) {
    return {
      listDatasources: vi.fn().mockResolvedValue([{ id: 'js', name: 'runjsdefault', kind: 'runjs' }]),
      listTables: vi.fn().mockResolvedValue([]),
      getQueries: vi.fn().mockResolvedValue([]),
      getQueryAppSummary: vi.fn().mockResolvedValue({ build_mode: 'visual' }),
      listQueryFolders: vi.fn(listQueryFolders),
      getVersionEditState: vi.fn().mockResolvedValue({ appId: APP, status: 'DRAFT', released: false, frozen: false }),
      createQueries: vi.fn().mockImplementation(async (params: {
        queries: Array<{ name: string }>; onCreated?: (index: number, query: { query_id: string; name: string }) => void;
      }) => params.queries.map((query, index) => {
        const created = { query_id: `q-${index}`, name: query.name };
        params.onCreated?.(index, created);
        return created;
      })),
    };
  }
  const folderMapping = { parentId: null, childId: UUID(10), childType: 'folder', index: 0 };
  const folders = async () => ({ folders: [{ id: UUID(10), name: 'Orders' }], folderMappings: [folderMapping] });
  // What ToolJet reads back once it placed the created queries (q-0, q-1) in their folder.
  const placedIn = (...ids: string[]) => async () => ({
    folders: [{ id: UUID(10), name: 'Orders' }],
    folderMappings: [folderMapping, ...ids.map((id, index) => ({ parentId: UUID(10), childId: id, childType: 'query', index }))],
  });

  it('resolves a folder name to its id for that query only', async () => {
    const client = addClient(placedIn('q-0'));
    const result = await addQueriesTool(client as unknown as ToolJetClient).handler({
      version_id: VERSION,
      queries: [
        { datasource_id: 'js', name: 'inFolder', options: { code: 'return 1;' }, folder_id: 'Orders' },
        { datasource_id: 'js', name: 'atTop', options: { code: 'return 2;' } },
      ],
    });
    expect(result.isError).toBeFalsy();
    const [{ queries }] = client.createQueries.mock.calls[0] as [{ queries: Array<Record<string, unknown>> }];
    expect(queries[0]).toMatchObject({ name: 'inFolder', folderId: UUID(10) });
    expect(queries[1]).not.toHaveProperty('folderId');
  });

  it('applies a batch folder_id to every query without its own, and reads the placement back', async () => {
    const client = addClient(placedIn('q-0'));
    const result = await addQueriesTool(client as unknown as ToolJetClient).handler({
      version_id: VERSION, folder_id: 'Orders',
      queries: [
        { datasource_id: 'js', name: 'first', options: { code: 'return 1;' } },
        { datasource_id: 'js', name: 'second', options: { code: 'return 2;' } },
      ],
    });
    const [{ queries }] = client.createQueries.mock.calls[0] as [{ queries: Array<Record<string, unknown>> }];
    expect(queries.map((query) => query.folderId)).toEqual([UUID(10), UUID(10)]);
    // q-1 is not in the folder on the read-back: a server that ignored folder_id. The queries are saved: a warning.
    expect(result.isError).toBeFalsy();
    expect(body(result).warnings).toEqual([
      expect.stringMatching(/Query "second" \(q-1\) was saved, but not in folder .*: it has no saved place .*move_queries/),
    ]);
  });

  it('refuses a folder the panel does not show before writing', async () => {
    const client = addClient(async () => ({ folders: [{ id: UUID(10), name: 'Orders' }], folderMappings: [] }));
    const result = await addQueriesTool(client as unknown as ToolJetClient).handler({
      version_id: VERSION, queries: [{ datasource_id: 'js', name: 'q', options: { code: 'return 1;' }, folder_id: 'Orders' }],
    });
    expect(result.content[0]!.text).toMatch(/has no place in the query panel.*No query was written/);
    expect(client.createQueries).not.toHaveBeenCalled();
  });

  it('never reads folders when no query names one (unchanged on every ToolJet)', async () => {
    const client = addClient(folders);
    await addQueriesTool(client as unknown as ToolJetClient).handler({
      version_id: VERSION, queries: [{ datasource_id: 'js', name: 'atTop', options: { code: 'return 2;' } }],
    });
    expect(client.listQueryFolders).not.toHaveBeenCalled();
    expect(client.createQueries.mock.calls[0]![0].queries[0]).not.toHaveProperty('folderId');
  });

  it('refuses an empty folder_id instead of saving the query at the top level', async () => {
    const client = addClient(folders);
    const result = await addQueriesTool(client as unknown as ToolJetClient).handler({
      version_id: VERSION, queries: [{ datasource_id: 'js', name: 'q', options: { code: 'return 1;' }, folder_id: ' ' }],
    });
    expect(result.content[0]!.text).toMatch(/queries\[0\]\.folder_id is empty.*No query was written/);
    expect(client.listQueryFolders).not.toHaveBeenCalled();
    expect(client.createQueries).not.toHaveBeenCalled();
  });

  it('fails before any write for an unknown folder or an older ToolJet', async () => {
    const unknown = addClient(folders);
    const missing = await addQueriesTool(unknown as unknown as ToolJetClient).handler({
      version_id: VERSION, queries: [{ datasource_id: 'js', name: 'q', options: { code: 'return 1;' }, folder_id: 'Reports' }],
    });
    expect(missing.content[0]!.text).toMatch(/No query folder with id or name "Reports".*create_query_folders first\. No query was written/);
    expect(unknown.createQueries).not.toHaveBeenCalled();

    const old = fakeToolJet('old');
    const older = addClient(old.client.listQueryFolders);
    const refused = await addQueriesTool(older as unknown as ToolJetClient).handler({
      version_id: VERSION, queries: [{ datasource_id: 'js', name: 'q', options: { code: 'return 1;' }, folder_id: 'Orders' }],
    });
    expect(refused.content[0]!.text).toMatch(/Query folders need ToolJet/);
    expect(older.createQueries).not.toHaveBeenCalled();
  });

  it('sends folder_id in the create body only when a folder is given', async () => {
    const authedFetch = vi.fn(async (path: string, init: RequestInit = {}) => {
      if (path === '/api/app-environments') return Response.json({ environments: [{ id: 'env-dev', name: 'development' }] });
      if (path.startsWith('/api/data-sources/')) return Response.json({ data_sources: [{ id: 'ds1', name: 'Workshop', kind: 'runjs' }] });
      if (path.startsWith('/api/data-queries/data-sources/')) {
        const sent = JSON.parse(String(init.body));
        return Response.json({ id: `id-${sent.name}`, name: sent.name }, { status: 201 });
      }
      throw new Error(`Unexpected route: ${path}`);
    });
    const auth = { authedFetch, getOrganizationId: vi.fn().mockResolvedValue('org1'), getOrganizationSlug: vi.fn().mockResolvedValue('workspace') } as unknown as Auth;
    const client = createClient(auth, {} as Config);
    await client.createQueries({ versionId: VERSION, queries: [
      { dataSourceId: 'ds1', name: 'inFolder', options: { code: 'return 1;' }, kind: 'runjs', folderId: UUID(10) },
      { dataSourceId: 'ds1', name: 'atTop', options: { code: 'return 1;' }, kind: 'runjs' },
    ] });
    const bodies = authedFetch.mock.calls
      .filter(([path]) => String(path).startsWith('/api/data-queries/data-sources/'))
      .map(([, init]) => JSON.parse(String(init!.body)));
    expect(bodies).toEqual([
      { kind: 'runjs', name: 'inFolder', options: { code: 'return 1;' }, folder_id: UUID(10) },
      { kind: 'runjs', name: 'atTop', options: { code: 'return 1;' } },
    ]);
  });
});

describe('query folder version checks, layout changes and write failures', () => {
  it('treats an empty app_id as omitted, as every query tool did before', async () => {
    const tj = fakeToolJet();
    const state = await tj.client.getVersionEditState(VERSION, '');
    expect(state).toMatchObject({ appId: APP, status: 'DRAFT', released: false });
    expect(tj.authedFetch.mock.calls.some(([path]) => String(path).startsWith('/api/apps?all=true'))).toBe(true);
    expect(tj.authedFetch.mock.calls.some(([path]) => String(path).includes('/apps//'))).toBe(false);
    const created = await createQueryFoldersTool(fakeToolJet().client).handler({ version_id: VERSION, app_id: '', names: ['Reports'] });
    expect(created.isError).toBeFalsy();
  });

  it('refuses a version read that lacks the draft status, the release pointer or the freeze flag', async () => {
    for (const drop of ['status', 'current_version_id', 'should_freeze_editor']) {
      const tj = fakeToolJet();
      const plain = tj.authedFetch.getMockImplementation()!;
      tj.authedFetch.mockImplementation(async (path: string, init?: RequestInit) => {
        const response = await plain(path, init);
        if (!path.startsWith('/api/v2/apps/')) return response;
        const read = await response.json();
        if (drop === 'status') delete read.editing_version.status;
        else delete read[drop];
        return new Response(JSON.stringify(read), { status: 200 });
      });
      const result = await renameQueryFolderTool(tj.client).handler({ version_id: VERSION, app_id: APP, folder_id: 'Orders', name: 'Sales' });
      expect(result.content[0]!.text).toMatch(/Could not confirm that version .* is a draft.*has no .*Nothing was renamed\./);
      expect(tj.writes).toEqual([]);
    }
  });

  it('finds the app on a later dashboard page when the server ignores all=true', async () => {
    const tj = fakeToolJet();
    const plain = tj.authedFetch.getMockImplementation()!;
    tj.authedFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      if (!path.startsWith('/api/apps?all=true&type=')) return plain(path, init);
      const page = Number(new URL(path, 'http://x').searchParams.get('page') ?? '1');
      const apps = path.includes('front-end') && page === 2 ? [{ id: APP, editing_version: { id: VERSION } }] : [];
      return new Response(JSON.stringify({ apps, meta: { total_pages: 2 } }), { status: 200 });
    });
    const result = await renameQueryFolderTool(tj.client).handler({ version_id: VERSION, folder_id: 'Orders', name: 'Sales' });
    expect(result.isError).toBeFalsy();
    expect(tj.authedFetch.mock.calls.map(([path]) => String(path))).toContain('/api/apps?all=true&type=front-end&page=2');
  });

  it('keeps the legacy lookup order: the first page and its versions lists before any later page', async () => {
    const tj = fakeToolJet();
    const plain = tj.authedFetch.getMockImplementation()!;
    tj.authedFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.startsWith('/api/apps?all=true&type=')) {
        if (path.includes('page=2')) return new Response('unavailable', { status: 503 });
        const apps = path.includes('front-end') ? [{ id: APP, editing_version: { id: 'other-draft' } }] : [];
        return new Response(JSON.stringify({ apps, meta: { total_pages: 2 } }), { status: 200 });
      }
      if (path === `/api/apps/${APP}/versions?includeDefaultBranchVersions=true`) {
        return new Response(JSON.stringify({ versions: [{ id: VERSION }] }), { status: 200 });
      }
      return plain(path, init);
    });
    const result = await renameQueryFolderTool(tj.client).handler({ version_id: VERSION, folder_id: 'Orders', name: 'Sales' });
    expect(result.isError).toBeFalsy();
    expect(tj.authedFetch.mock.calls.map(([path]) => String(path))).not.toContain('/api/apps?all=true&type=front-end&page=2');
  });

  it('refuses a move whose name means another query after the read right before writing', async () => {
    const tj = fakeToolJet();
    let reads = 0;
    const listQueryFolders = vi.fn(async (versionId: string) => {
      const listed = await tj.client.listQueryFolders(versionId);
      if (++reads === 1) {
        // Someone renames listCustomers and gives its old name to legacyReport.
        tj.queries.find((query) => query.id === UUID(3))!.name = 'customersV2';
        tj.queries.find((query) => query.id === UUID(4))!.name = 'listCustomers';
      }
      return listed;
    });
    const result = await moveQueriesTool({ ...tj.client, listQueryFolders } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, moves: [{ query_id: 'listCustomers', to_folder_id: 'Orders' }] });
    expect(result.content[0]!.text).toMatch(/moves\[0\] names a different query, folder or destination.*Nothing was moved/);
    expect(tj.writes).toEqual([]);
  });

  it('places an unplaced folder with what is saved in it, and writes an explicit move out of it', async () => {
    const tj = fakeToolJet();
    tj.folders.push({ id: UUID(11), name: 'Hidden', appVersionId: VERSION });
    // listCustomers is saved in Hidden, which has no place: the editor shows it at the top level.
    Object.assign(tj.mappings.find((m) => m.childId === UUID(3))!, { parentId: UUID(11), index: 0 });
    const placed = body(await moveQueriesTool(tj.client).handler({ version_id: VERSION, app_id: APP, moves: [{ folder_id: 'Hidden' }] }));
    expect(placed.changed).toBe(true);
    expect(tj.mappings.find((m) => m.childId === UUID(3))).toMatchObject({ parentId: UUID(11) });
    const listed = body(await listQueryFoldersTool(tj.client).handler({ version_id: VERSION }));
    expect(names(listed.items)).toEqual(['legacyReport', { Orders: ['listOrders', 'updateOrder'] }, { Hidden: ['listCustomers'] }]);

    const other = fakeToolJet();
    other.folders.push({ id: UUID(11), name: 'Hidden', appVersionId: VERSION });
    Object.assign(other.mappings.find((m) => m.childId === UUID(3))!, { parentId: UUID(11), index: 5 });
    // Shown at the end of the top level already, but saved in Hidden: moving it out on purpose writes no parent.
    const out = body(await moveQueriesTool(other.client).handler({ version_id: VERSION, app_id: APP, moves: [{ query_id: 'listCustomers', to_top_level: true }] }));
    expect(out.changed).toBe(true);
    expect(other.mappings.find((m) => m.childId === UUID(3))).toMatchObject({ parentId: null });
    // An unrelated reorder of the top level keeps listCustomers saved in Hidden.
    const kept = fakeToolJet();
    kept.folders.push({ id: UUID(11), name: 'Hidden', appVersionId: VERSION });
    Object.assign(kept.mappings.find((m) => m.childId === UUID(3))!, { parentId: UUID(11), index: 5 });
    await moveQueriesTool(kept.client).handler({ version_id: VERSION, app_id: APP, moves: [{ folder_id: 'Orders', position: 0 }] });
    expect(kept.mappings.find((m) => m.childId === UUID(3))).toMatchObject({ parentId: UUID(11) });
  });

  it('deletes a folder the panel does not show and reports what was saved in it', async () => {
    const tj = fakeToolJet();
    tj.folders.push({ id: UUID(11), name: 'Hidden', appVersionId: VERSION });
    Object.assign(tj.mappings.find((m) => m.childId === UUID(3))!, { parentId: UUID(11), index: 0 });
    const result = body(await deleteQueryFolderTool(tj.client).handler({ version_id: VERSION, app_id: APP, folder_id: 'Hidden', confirm: true }));
    expect(result.queries_moved_to_top_level).toEqual([{ id: UUID(3), name: 'listCustomers' }]);
    // Nothing else lost its place.
    expect(tj.mappings.map((m) => m.childId)).toEqual(expect.arrayContaining([UUID(10), UUID(1), UUID(2), UUID(3)]));
  });

  it('reads back after a write whose answer failed: saved means success with a warning, unsaved means it may have been', async () => {
    const landed = fakeToolJet();
    const reorder = vi.fn(async (items: any) => {
      await landed.client.reorderQueryFolderItems(items);
      throw new Error('ToolJet reorderQueryFolderItems failed (502): Bad Gateway');
    });
    const ok502 = body(await moveQueriesTool({ ...landed.client, reorderQueryFolderItems: reorder } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, moves: [{ query_id: 'listCustomers', to_folder_id: 'Orders' }] }));
    expect(ok502).toMatchObject({ changed: true, warnings: [expect.stringMatching(/answer to the write failed .*502.*shows the move saved/)] });

    const lost = fakeToolJet();
    const dropped = vi.fn(async () => { throw new Error('ToolJet renameQueryFolder failed (502): Bad Gateway'); });
    const renamed = await renameQueryFolderTool({ ...lost.client, renameQueryFolder: dropped } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, folder_id: 'Orders', name: 'Sales' });
    expect(renamed.content[0]!.text).toMatch(/answer to the write failed .*502.*reads back as "Orders", so the rename may have been saved or not/);
    expect(renamed.content[0]!.text).not.toMatch(/Nothing was/);

    const gone = fakeToolJet();
    const deleteQueryFolder = vi.fn(async (id: string) => {
      await gone.client.deleteQueryFolder(id);
      throw new Error('fetch failed');
    });
    const deleted = body(await deleteQueryFolderTool({ ...gone.client, deleteQueryFolder } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, folder_id: 'Orders', confirm: true }));
    expect(deleted).toMatchObject({ deleted: true, warnings: [expect.stringMatching(/shows the folder gone/)] });
  });

  it('maps errors by operation: a beta without the implementation, a 409 that is not a name, a 451 from the query list', async () => {
    const beta = fakeToolJet();
    const notImplemented = vi.fn(async () => { throw new ToolJetHttpError(500, 'createQueryFolder', '{"statusCode":500,"message":"Method not implemented."}'); });
    const stub = await createQueryFoldersTool({ ...beta.client, createQueryFolder: notImplemented } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, names: ['Reports'] });
    expect(stub.content[0]!.text).toMatch(/Query folders need ToolJet 3\.20\.146-lts or 3\.21\.23-beta, or a later release: .*routes without their implementation.*Nothing was changed/);

    const conflict = fakeToolJet();
    const locked = vi.fn(async () => { throw new ToolJetHttpError(409, 'renameQueryFolder', '{"statusCode":409,"message":"Version is locked by a git pull"}'); });
    const refused = await renameQueryFolderTool({ ...conflict.client, renameQueryFolder: locked } as ToolJetClient)
      .handler({ version_id: VERSION, app_id: APP, folder_id: 'Orders', name: 'Sales' });
    expect(refused.content[0]!.text).toMatch(/locked by a git pull.*Nothing was renamed/);
    expect(refused.content[0]!.text).not.toMatch(/already named/);

    const plan = fakeToolJet();
    const queries451 = vi.fn(async () => { throw new ToolJetHttpError(451, 'getQueries', '{"statusCode":451}'); });
    const listed = await listQueryFoldersTool({ ...plan.client, getQueries: queries451 } as ToolJetClient).handler({ version_id: VERSION });
    expect(listed.content[0]!.text).toMatch(/getQueries failed \(451\)/);
    expect(listed.content[0]!.text).not.toMatch(/edition or plan/);
  });

  it('lets the folder route answer first when the query list fails on an older ToolJet', async () => {
    const tj = fakeToolJet('old');
    const getQueries = vi.fn(async () => { throw new Error('ToolJet getQueries failed (500): boom'); });
    const result = await listQueryFoldersTool({ ...tj.client, getQueries } as ToolJetClient).handler({ version_id: VERSION });
    expect(result.content[0]!.text).toMatch(/Query folders need ToolJet/);
  });

  it("checks ids as ToolJet does, compares them in any case, and refuses blank or ambiguous folders with the right advice", async () => {
    const tj = fakeToolJet();
    const bad = await listQueryFoldersTool(tj.client).handler({ version_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' });
    expect(bad.content[0]!.text).toMatch(/is not a ToolJet id/);
    const upper = body(await renameQueryFolderTool(tj.client).handler({ version_id: VERSION, app_id: APP, folder_id: UUID(10).toUpperCase(), name: 'Sales' }));
    expect(upper).toMatchObject({ folder_id: UUID(10), renamed: true });
    tj.authedFetch.mockClear();
    for (const result of [
      await listQueryFoldersTool(tj.client).handler({ version_id: VERSION, folder_id: ' ' }),
      await renameQueryFolderTool(tj.client).handler({ version_id: VERSION, folder_id: '', name: 'X' }),
      await deleteQueryFolderTool(tj.client).handler({ version_id: VERSION, folder_id: ' ', confirm: true }),
    ]) expect(result.content[0]!.text).toMatch(/folder_id is empty/);
    expect(tj.authedFetch).not.toHaveBeenCalled();
  });
});

describe('add_queries folder placement and partial saves', () => {
  const folders = async () => ({
    folders: [{ id: UUID(10), name: 'Orders' }, { id: UUID(11), name: 'Twin' }, { id: UUID(12), name: 'Twin' }],
    folderMappings: [10, 11, 12].map((n, index) => ({ parentId: null, childId: UUID(n), childType: 'folder', index })),
  });
  function addClient(overrides: Record<string, unknown> = {}) {
    const client = {
      listDatasources: vi.fn().mockResolvedValue([{ id: 'js', name: 'runjsdefault', kind: 'runjs' }]),
      listTables: vi.fn().mockResolvedValue([]),
      getQueries: vi.fn().mockResolvedValue([]),
      getQueryAppSummary: vi.fn().mockResolvedValue({ build_mode: 'visual' }),
      listQueryFolders: vi.fn(folders),
      getVersionEditState: vi.fn().mockResolvedValue({ appId: APP, status: 'DRAFT', released: false, frozen: false }),
      createQueries: vi.fn().mockImplementation(async (params: {
        queries: Array<{ name: string }>; onCreated?: (index: number, query: { query_id: string; name: string }) => void;
      }) => params.queries.map((query, index) => {
        const created = { query_id: `q-${index}`, name: query.name };
        params.onCreated?.(index, created);
        return created;
      })),
      ...overrides,
    };
    return client;
  }
  const query = (name: string, extra: Record<string, unknown> = {}) => ({ datasource_id: 'js', name, options: { code: 'return 1;' }, ...extra });

  it('refuses a released version before saving any query into a folder, and checks nothing without one', async () => {
    const released = addClient({ getVersionEditState: vi.fn().mockResolvedValue({ appId: APP, status: 'DRAFT', released: true, frozen: false }) });
    const result = await addQueriesTool(released as unknown as ToolJetClient).handler({ version_id: VERSION, queries: [query('q', { folder_id: 'Orders' })] });
    expect(result.content[0]!.text).toMatch(/is the released version.*No query was written\./);
    expect(released.createQueries).not.toHaveBeenCalled();
    const plain = addClient();
    await addQueriesTool(plain as unknown as ToolJetClient).handler({ version_id: VERSION, queries: [query('q')] });
    expect(plain.getVersionEditState).not.toHaveBeenCalled();
    expect(plain.listQueryFolders).not.toHaveBeenCalled();
    expect(plain.createQueries.mock.calls[0]![0]).not.toHaveProperty('onCreated');
  });

  it('names the batch folder_id when it is blank, and gives no create advice for an ambiguous name', async () => {
    const client = addClient();
    const blank = await addQueriesTool(client as unknown as ToolJetClient).handler({ version_id: VERSION, folder_id: ' ', queries: [query('q')] });
    expect(blank.content[0]!.text).toMatch(/^Error: folder_id is empty/);
    const twin = await addQueriesTool(client as unknown as ToolJetClient).handler({ version_id: VERSION, queries: [query('q', { folder_id: 'Twin' })] });
    expect(twin.content[0]!.text).toMatch(/ambiguous.*No query was written/);
    expect(twin.content[0]!.text).not.toMatch(/create_query_folders/);
  });

  it('checks placement by position in the batch, so two queries of one name are each checked against their own folder', async () => {
    const readBack = vi.fn()
      .mockImplementationOnce(folders)
      .mockImplementationOnce(async () => ({
        folders: [{ id: UUID(10), name: 'Orders' }, { id: UUID(11), name: 'Twin' }],
        folderMappings: [
          { parentId: null, childId: UUID(10), childType: 'folder', index: 0 },
          { parentId: null, childId: UUID(11), childType: 'folder', index: 1 },
          { parentId: UUID(10), childId: 'q-0', childType: 'query', index: 0 },
          { parentId: UUID(10), childId: 'q-1', childType: 'query', index: 1 },
        ],
      }));
    const client = addClient({ listQueryFolders: readBack });
    const result = body(await addQueriesTool(client as unknown as ToolJetClient).handler({
      version_id: VERSION, queries: [query('same', { folder_id: 'Orders' }), query('same', { folder_id: UUID(11) })],
    }));
    expect(result.warnings).toEqual([expect.stringMatching(/Query "same" \(q-1\) was saved, but not in folder .*: it is in folder/)]);
  });

  it('says when the folder is gone by the read-back, and checks the queries saved before a failed batch', async () => {
    const gone = addClient({
      listQueryFolders: vi.fn().mockImplementationOnce(folders).mockImplementationOnce(async () => ({
        folders: [], folderMappings: [{ parentId: UUID(10), childId: 'q-0', childType: 'query', index: 0 }],
      })),
    });
    const result = body(await addQueriesTool(gone as unknown as ToolJetClient).handler({ version_id: VERSION, queries: [query('q', { folder_id: 'Orders' })] }));
    expect(result.warnings).toEqual([expect.stringMatching(/folder .* no longer exists/)]);

    const partial = addClient({
      listQueryFolders: vi.fn().mockImplementationOnce(folders).mockImplementationOnce(async () => ({ folders: [{ id: UUID(10), name: 'Orders' }], folderMappings: [] })),
      createQueries: vi.fn(async (params: { onCreated?: (index: number, query: { query_id: string; name: string }) => void }) => {
        params.onCreated?.(0, { query_id: 'q-0', name: 'saved' });
        throw Object.assign(new Error('ToolJet createQueries partially failed. Persisted before failure: [{"query_id":"q-0","name":"saved"}]. Failed: later: boom.'), {});
      }),
    });
    const failed = await addQueriesTool(partial as unknown as ToolJetClient).handler({
      version_id: VERSION, queries: [query('saved', { folder_id: 'Orders' }), query('later', { folder_id: 'Orders' })],
    });
    expect(failed.content[0]!.text).toMatch(/Persisted before failure.*Placement: Query "saved" \(q-0\) was saved, but not in folder/);
  });

  it('still strips unknown query keys as before, so an older payload saves unchanged', async () => {
    const tj = fakeToolJet();
    const server = new McpServer({ name: 'query-folder-test', version: '1' });
    registerTools(server, tj.client);
    const mcp = new Client({ name: 'query-folder-client', version: '1' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(serverTransport); await mcp.connect(clientTransport);
      const result = await mcp.callTool({ name: 'add_queries', arguments: { version_id: VERSION, queries: [query('q', { parentId: 'legacy-metadata' })] } });
      // The payload passes validation and reaches the handler (this fake has no query backend, as on origin/main).
      expect(JSON.stringify(result.content)).not.toMatch(/parentId|validation|Invalid arguments/i);
      const parsed = z.object(addQueriesTool(tj.client).inputSchema).parse({ version_id: VERSION, queries: [query('q', { parentId: 'legacy-metadata' })] });
      expect(parsed.queries[0]).not.toHaveProperty('parentId');
      expect(tj.writes).toEqual([]);
      const tools = await mcp.listTools();
      const items = (tools.tools.find((tool) => tool.name === 'add_queries')!.inputSchema.properties as any).queries.items;
      expect(items.properties).toHaveProperty('folder_id');
      expect(items.properties).not.toHaveProperty('parentId');
    } finally {
      await mcp.close(); await server.close();
    }
  });
});

describe('sameLayout', () => {
  it('compares order, names and unplaced folders', () => {
    const raw = { folders: [{ id: 'f1', name: 'A' }], folderMappings: [{ parentId: null, childId: 'f1', childType: 'folder', index: 0 }] };
    const a = buildLayout(raw, [{ id: 'q1', name: 'one' }]);
    expect(sameLayout(a, buildLayout(raw, [{ id: 'q1', name: 'one' }]))).toBe(true);
    expect(sameLayout(a, buildLayout(raw, [{ id: 'q1', name: 'renamed' }]))).toBe(false);
    expect(sameLayout(a, buildLayout({ ...raw, folders: [{ id: 'f1', name: 'B' }] }, [{ id: 'q1', name: 'one' }]))).toBe(false);
  });
});
