import { z } from 'zod';
import { PartialWriteError, type ToolJetClient } from '../tooljetClient.js';
import { ok, fail, type ToolDef } from './types.js';
import {
  QUERY_FOLDERS_MIN_TOOLJET,
  applyMoves,
  buildLayout,
  describeLayout,
  folderNameProblem,
  layoutFolders,
  layoutMatches,
  queryFolderError,
  reorderItems,
  resolveFolder,
  type FolderMove,
  type LayoutItem,
} from '../queryFolders.js';

const VERSION_NOTE =
  `Query folders need ToolJet ${QUERY_FOLDERS_MIN_TOOLJET} or later (Enterprise or Cloud for changes); ` +
  'an older or Community server gets a clear error and nothing changes.';

/** The version's query panel tree; folder API errors say what an older or Community server means. */
async function readLayout(client: ToolJetClient, versionId: string): Promise<LayoutItem[]> {
  try {
    const [raw, queries] = await Promise.all([client.listQueryFolders(versionId), client.getQueries(versionId)]);
    return buildLayout(raw, queries);
  } catch (error) {
    throw queryFolderError(error);
  }
}

async function folderWrite<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    throw queryFolderError(error);
  }
}

export function listQueryFoldersTool(client: ToolJetClient): ToolDef {
  return {
    name: 'list_query_folders',
    title: 'List Query Folders',
    strictInput: true,
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    description:
      "List an app version's query folders and which queries are in each, in the order the editor's query panel " +
      'shows them. Returns {version_id, items, folder_count, query_count, top_level_query_count}: items is the top ' +
      'level in panel order, each {type:"folder", id, name, queries:[{type:"query", id, name}]} or ' +
      '{type:"query", id, name} (a query in no folder). A position is the index in items, or in a folder\'s queries. ' +
      'Folders hold queries only; they do not nest. ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe('The app version whose queries to list.'),
    },
    async handler(args: { version_id: string }) {
      try {
        return ok(describeLayout(args.version_id, await readLayout(client, args.version_id)));
      } catch (error) {
        return fail(error);
      }
    },
  };
}

export function createQueryFoldersTool(client: ToolJetClient): ToolDef {
  return {
    name: 'create_query_folders',
    title: 'Create Query Folders',
    strictInput: true,
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    description:
      "Create one or more query folders in an app version's query panel. Names use letters, digits and spaces " +
      '(ToolJet\'s rule) and are unique per version: a name that already exists is returned with created:false ' +
      'instead of failing, so a retry is safe. New folders appear at the top of the panel in the order given. ' +
      'Returns {version_id, folders:[{id, name, created}]}. Then place queries with move_queries, or pass folder_id ' +
      'per query to add_queries. ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe('The app version to add the folders to.'),
      names: z.array(z.string()).min(1).max(20).describe('Folder names, in the order they should appear.'),
    },
    async handler(args: { version_id: string; names: string[] }) {
      try {
        const names = args.names.map((name) => name.trim());
        const problems = names.map((name, index) => folderNameProblem(name) ?? (names.indexOf(name) !== index
          ? `Query folder name "${name}" is given twice.` : undefined)).filter(Boolean);
        if (problems.length) throw new Error(`${problems.join(' ')} Nothing was created.`);

        const existing = new Map(layoutFolders(await readLayout(client, args.version_id)).map((folder) => [folder.name, folder.id]));
        const created = new Map<string, string>();
        // ToolJet puts each new folder at the top, so creating the last name first leaves them in the given order.
        for (const name of [...names].reverse()) {
          if (existing.has(name)) continue;
          try {
            const folder = await folderWrite(() => client.createQueryFolder(args.version_id, name));
            created.set(name, folder.id);
          } catch (error) {
            if (!created.size) throw error;
            throw new PartialWriteError(
              'createQueryFolders',
              [...created].map(([folderName, id]) => ({ id, name: folderName })),
              [`${name}: ${error instanceof Error ? error.message : String(error)}`],
              error
            );
          }
        }
        return ok({
          version_id: args.version_id,
          folders: names.map((name) => ({ id: created.get(name) ?? existing.get(name)!, name, created: created.has(name) })),
        });
      } catch (error) {
        return fail(error);
      }
    },
  };
}

const moveSchema = z.object({
  query_id: z.string().optional().describe('A query to move: its id or exact name.'),
  folder_id: z.string().optional().describe('Instead of query_id: a folder to reposition at the top level (id or exact name).'),
  to_folder_id: z.string().optional().describe('The folder the query goes into: its id or exact name.'),
  to_top_level: z.boolean().optional().describe('true moves the query out of its folder to the top level.'),
  position: z.number().int().min(0).optional().describe('0-based position in the destination; omit for the end.'),
}).strict();

export function moveQueriesTool(client: ToolJetClient): ToolDef {
  return {
    name: 'move_queries',
    title: 'Move Queries Between Query Folders',
    strictInput: true,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    description:
      "Move queries into a query folder, between folders, or back out to the top level, and reorder queries and " +
      'folders in the query panel. Each move names query_id (or folder_id, to reposition a folder at the top level), ' +
      'then to_folder_id (into that folder) or to_top_level:true (out of any folder), or neither to keep the current ' +
      'place, and an optional 0-based position (omitted appends). Moves apply in order, each seeing the ones before it, and are ' +
      'written in one ToolJet transaction, then read back. Only placement changes: no query is edited or run. ' +
      'Returns the new tree as list_query_folders does, with changed:false when nothing moved. ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe('The app version whose queries to move.'),
      moves: z.array(moveSchema).min(1).max(200),
    },
    async handler(args: { version_id: string; moves: FolderMove[] }) {
      try {
        const before = await readLayout(client, args.version_id);
        const { items, changedParents } = applyMoves(before, args.moves, args.version_id);
        if (!changedParents.size) return ok({ changed: false, ...describeLayout(args.version_id, before) });
        const writes = reorderItems(items, changedParents);
        await folderWrite(() => client.reorderQueryFolderItems(writes));
        const after = await readLayout(client, args.version_id);
        if (!layoutMatches(items, after, changedParents)) {
          throw new Error(
            'move_queries: ToolJet accepted the move but reading the folders back shows a different order. ' +
              `Read it with list_query_folders before moving again. Now: ${JSON.stringify(describeLayout(args.version_id, after).items)}`
          );
        }
        return ok({ changed: true, positions_written: writes.length, ...describeLayout(args.version_id, after) });
      } catch (error) {
        return fail(error);
      }
    },
  };
}

export function renameQueryFolderTool(client: ToolJetClient): ToolDef {
  return {
    name: 'rename_query_folder',
    title: 'Rename Query Folder',
    strictInput: true,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    description:
      'Rename one query folder. The new name uses letters, digits and spaces and must not be taken by another ' +
      'folder of the version. Queries stay where they are. Returns {folder_id, old_name, name, renamed}. ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe("The folder's app version."),
      folder_id: z.string().describe('The folder: its id or exact name.'),
      name: z.string().describe('The new name.'),
    },
    async handler(args: { version_id: string; folder_id: string; name: string }) {
      try {
        const name = args.name.trim();
        const problem = folderNameProblem(name);
        if (problem) throw new Error(`${problem} Nothing was renamed.`);
        const items = await readLayout(client, args.version_id);
        const folder = resolveFolder(items, args.folder_id, args.version_id);
        if (folder.name === name) return ok({ folder_id: folder.id, old_name: folder.name, name, renamed: false });
        const taken = layoutFolders(items).find((candidate) => candidate.name === name);
        if (taken) throw new Error(`Another query folder is already named "${name}" (${taken.id}). Nothing was renamed.`);
        await folderWrite(() => client.renameQueryFolder(folder.id, name));
        return ok({ folder_id: folder.id, old_name: folder.name, name, renamed: true });
      } catch (error) {
        return fail(error);
      }
    },
  };
}

export function deleteQueryFolderTool(client: ToolJetClient): ToolDef {
  return {
    name: 'delete_query_folder',
    title: 'Delete Query Folder',
    strictInput: true,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    description:
      'Delete one query folder after the user approves; pass confirm:true. Only the folder goes: its queries move to ' +
      'the top level of the query panel and are never deleted (delete a query with delete_query). The deletion is ' +
      'read back. Returns {deleted, folder_id, name, queries_moved_to_top_level}. ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe("The folder's app version."),
      folder_id: z.string().describe('The folder: its id or exact name.'),
      confirm: z.literal(true),
    },
    async handler(args: { version_id: string; folder_id: string; confirm: true }) {
      try {
        const folder = resolveFolder(await readLayout(client, args.version_id), args.folder_id, args.version_id);
        await folderWrite(() => client.deleteQueryFolder(folder.id));
        const after = await readLayout(client, args.version_id);
        if (layoutFolders(after).some((candidate) => candidate.id === folder.id)) {
          throw new Error(`delete_query_folder: ToolJet returned success but folder ${folder.id} still exists.`);
        }
        return ok({
          deleted: true,
          folder_id: folder.id,
          name: folder.name,
          queries_moved_to_top_level: folder.queries.map(({ id, name }) => ({ id, name })),
        });
      } catch (error) {
        return fail(error);
      }
    },
  };
}

/** Folder ids (or exact names) given per query to add_queries, resolved before any query is written. */
export async function resolveQueryFolderIds(
  client: Pick<ToolJetClient, 'listQueryFolders'>,
  versionId: string,
  refs: Array<string | undefined>
): Promise<Array<string | undefined>> {
  if (!refs.some(Boolean)) return refs;
  let folders: Array<{ type: 'folder'; id: string; name: string; queries: [] }>;
  try {
    folders = (await client.listQueryFolders(versionId)).folders.map(({ id, name }) => ({ type: 'folder', id, name, queries: [] }));
  } catch (error) {
    throw queryFolderError(error);
  }
  return refs.map((ref) => {
    if (!ref) return undefined;
    try {
      return resolveFolder(folders, ref, versionId).id;
    } catch (error) {
      throw new Error(
        `${error instanceof Error ? error.message : String(error)} Create it with create_query_folders first. No query was written.`
      );
    }
  });
}
