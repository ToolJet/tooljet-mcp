import { z } from 'zod';
import { PartialWriteError, type ToolJetClient } from '../tooljetClient.js';
import { ok, fail, type ToolDef } from './types.js';
import {
  QUERY_FOLDERS_MIN_TOOLJET,
  applyMoves,
  buildLayout,
  describeChangedLists,
  describeFolder,
  describeLayout,
  folderNameProblem,
  folderVersionRefusal,
  idProblem,
  isNameConflict,
  layoutFolders,
  layoutMatches,
  moveShapeProblem,
  queryFolderError,
  reorderItems,
  resolveFolder,
  sameLayout,
  type FolderMove,
  type Layout,
  type LayoutFolder,
} from '../queryFolders.js';

const VERSION_NOTE =
  `Query folders need ToolJet ${QUERY_FOLDERS_MIN_TOOLJET} or later (Enterprise or Cloud for changes); ` +
  'an older or Community server gets a clear error and nothing changes.';

const WRITE_NOTE =
  'Only a draft version that is not released can change: the version is checked with one read before writing ' +
  '(pass app_id to skip looking the app up).';

const appIdInput = z.string().optional().describe(
  "The version's app id (from get_app_summary). Optional: without it the app is looked up from the version."
);

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** An error's text ending in a full stop, so a sentence can follow it. */
function sentence(error: unknown): string {
  const text = errorText(error).trim();
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** Ids ToolJet checks as UUIDs, refused before any request. */
function checkIds(fields: Record<string, string | undefined>, notWritten: string): void {
  const problems = Object.entries(fields).map(([field, value]) => idProblem(field, value)).filter(Boolean);
  if (problems.length) throw new Error(`${problems.join(' ')} ${notWritten}`);
}

/** The version's query panel tree; folder API errors say what an older or Community server means. */
async function readLayout(client: ToolJetClient, versionId: string): Promise<Layout> {
  try {
    const [raw, queries] = await Promise.all([client.listQueryFolders(versionId), client.getQueries(versionId)]);
    return buildLayout(raw, queries);
  } catch (error) {
    throw queryFolderError(error);
  }
}

/** The version's folders only (create, rename and add_queries need no query list). */
async function readFolders(client: Pick<ToolJetClient, 'listQueryFolders'>, versionId: string): Promise<Layout> {
  try {
    return buildLayout(await client.listQueryFolders(versionId), []);
  } catch (error) {
    throw queryFolderError(error);
  }
}

/** A read before any write: its failure leaves the folders as they were, and the error says so. */
async function beforeWrite<T>(read: Promise<T>, notWritten: string): Promise<T> {
  try {
    return await read;
  } catch (error) {
    if (/Nothing was \w+\./.test(errorText(error))) throw error;
    throw new Error(`${sentence(error)} ${notWritten}`);
  }
}

/** The read-back after a write ToolJet accepted: a failure here must not read as "nothing was changed". */
async function readBack<T>(read: () => Promise<T>, accepted: string): Promise<T> {
  try {
    return await read();
  } catch (error) {
    throw new Error(
      `${accepted}, but reading the folders back failed (${errorText(error)}). ` +
        'The change may have been saved: check with list_query_folders before trying again.'
    );
  }
}

async function folderWrite<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    throw queryFolderError(error);
  }
}

/**
 * Refuses a version ToolJet would not let change. ToolJet 4.0.11-lts and later refuse a saved or released
 * version themselves; earlier releases do not, so this read runs before every folder write.
 */
async function assertVersionEditable(
  client: ToolJetClient,
  versionId: string,
  appId: string | undefined,
  notWritten: string
): Promise<void> {
  let state;
  try {
    state = await client.getVersionEditState(versionId, appId);
  } catch (error) {
    throw new Error(
      `Could not confirm that version ${versionId} is a draft that may change (${errorText(error)}). ${notWritten}`
    );
  }
  const refusal = folderVersionRefusal(state, versionId);
  if (refusal) throw new Error(refusal);
}

/** Folders that share a name after a write: ToolJet's name lock (an Enterprise service detail) is not everywhere. */
function duplicateNames(layout: Layout, names: Iterable<string>): string[] {
  const all = [...layoutFolders(layout.items), ...layout.unplaced];
  return [...new Set(names)].flatMap((name) => {
    const matches = all.filter((folder) => folder.name === name);
    return matches.length > 1
      ? [`${matches.length} query folders are now named "${name}" (${matches.map(({ id }) => id).join(', ')}); rename all but one.`]
      : [];
  });
}

export function listQueryFoldersTool(client: ToolJetClient): ToolDef {
  return {
    name: 'list_query_folders',
    title: 'List Query Folders',
    strictInput: true,
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    description:
      "List an app version's query folders and which queries are in each, in the query panel's Custom order (as " +
      'saved, before the panel sorts by name or type or filters a search). Returns {version_id, items, folder_count, ' +
      'query_count, top_level_query_count}: items is the top level, where queries in no folder come first and folders ' +
      'and the other top-level queries follow in their saved order, each {type:"folder", id, name, ' +
      'queries:[{type:"query", id, name}]} or {type:"query", id, name}. A position is the index in items, or in a ' +
      "folder's queries. A folder made through the API can hold a folder; the editor only nests one level. " +
      'unplaced_folders lists folders the panel does not show. Past 150 queries each folder shows query_count instead ' +
      "of its queries (compact:true); pass folder_id for one folder's queries. " + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe('The app version whose queries to list.'),
      folder_id: z.string().optional().describe("Only this folder's contents: its id or exact name."),
    },
    async handler(args: { version_id: string; folder_id?: string }) {
      try {
        checkIds({ version_id: args.version_id }, 'Nothing was read.');
        const layout = await readLayout(client, args.version_id);
        if (args.folder_id === undefined) return ok(describeLayout(args.version_id, layout));
        return ok(describeFolder(args.version_id, layout, resolveFolder(layout, args.folder_id, args.version_id)));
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
      'instead of failing, so a retry is safe. New folders go to the top of the saved order, keeping the order of ' +
      'names among themselves (queries in no folder still show first). The folders are read back. ' +
      'Returns {version_id, folders:[{id, name, created}], warnings?}. Then place queries with move_queries, or ' +
      'pass folder_id per query to add_queries. ' + WRITE_NOTE + ' ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe('The app version to add the folders to.'),
      app_id: appIdInput,
      names: z.array(z.string()).min(1).max(20).describe('Folder names, in the order they should appear.'),
    },
    async handler(args: { version_id: string; app_id?: string; names: string[] }) {
      try {
        checkIds({ version_id: args.version_id, app_id: args.app_id }, 'Nothing was created.');
        const names = args.names.map((name) => name.trim());
        const problems = names.map((name, index) => folderNameProblem(name) ?? (names.indexOf(name) !== index
          ? `Query folder name "${name}" is given twice.` : undefined)).filter(Boolean);
        if (problems.length) throw new Error(`${problems.join(' ')} Nothing was created.`);

        const layout = await beforeWrite(readFolders(client, args.version_id), 'Nothing was created.');
        const folders = [...layoutFolders(layout.items), ...layout.unplaced];
        const ambiguous = names.map((name) => folders.filter((folder) => folder.name === name))
          .filter((matches) => matches.length > 1)
          .map((matches) => `${matches.length} query folders are already named "${matches[0]!.name}" (${matches.map((folder) => folder.id).join(', ')}).`);
        if (ambiguous.length) throw new Error(`${ambiguous.join(' ')} Rename all but one first. Nothing was created.`);
        const existing = new Map(folders.map((folder) => [folder.name, folder.id]));
        const missing = names.filter((name) => !existing.has(name));
        if (missing.length) await assertVersionEditable(client, args.version_id, args.app_id, 'Nothing was created.');

        const created = new Map<string, string>();
        // ToolJet puts each new folder at the top, so creating the last name first leaves them in the given order.
        const order = [...missing].reverse();
        for (const [step, name] of order.entries()) {
          try {
            const folder = await folderWrite(() => client.createQueryFolder(args.version_id, name));
            created.set(name, folder.id);
          } catch (error) {
            // Someone else made a folder of this name since the read: it exists, which is what was asked.
            if (isNameConflict(error)) {
              const now = await readFolders(client, args.version_id).catch(() => undefined);
              const match = now && [...layoutFolders(now.items), ...now.unplaced].filter((folder) => folder.name === name);
              if (match?.length === 1) {
                existing.set(name, match[0]!.id);
                continue;
              }
            }
            throw await createFailure(client, args.version_id, created, name, order.slice(step + 1), error);
          }
        }

        const warnings: string[] = [];
        if (created.size) {
          const after = await readBack(() => readFolders(client, args.version_id),
            `create_query_folders: ToolJet created ${[...created.keys()].map((name) => `"${name}"`).join(', ')}`);
          const shown = new Set(layoutFolders(after.items).map(({ id }) => id));
          const all = new Map([...layoutFolders(after.items), ...after.unplaced].map((folder) => [folder.id, folder]));
          for (const [name, id] of created) {
            if (all.get(id)?.name !== name) {
              throw new Error(
                `create_query_folders: ToolJet accepted folder "${name}" (${id}) but reading the folders back does not ` +
                  'show it. Check with list_query_folders before creating it again.'
              );
            }
            if (!shown.has(id)) warnings.push(`Folder "${name}" (${id}) has no place in the query panel; place it with move_queries {folder_id, position}.`);
          }
          warnings.push(...duplicateNames(after, created.keys()));
        }
        return ok({
          version_id: args.version_id,
          folders: names.map((name) => ({ id: created.get(name) ?? existing.get(name)!, name, created: created.has(name) })),
          ...(warnings.length ? { warnings } : {}),
        });
      } catch (error) {
        return fail(error);
      }
    },
  };
}

/**
 * The error for a create that failed part-way, from a fresh read: which folders are confirmed saved, whether the
 * failed one landed anyway, and which were not attempted. "Nothing was created." only when the read confirms it.
 */
async function createFailure(
  client: ToolJetClient,
  versionId: string,
  created: Map<string, string>,
  failedName: string,
  unattempted: string[],
  error: unknown
): Promise<Error> {
  let now: Layout | undefined;
  try {
    now = await readFolders(client, versionId);
  } catch {
    now = undefined;
  }
  const all = now ? [...layoutFolders(now.items), ...now.unplaced] : [];
  const landed = now ? all.find((folder) => folder.name === failedName) : undefined;
  const skipped = unattempted.length ? ` Not attempted: ${unattempted.map((name) => `"${name}"`).join(', ')}.` : '';
  if (!created.size && now && !landed) return new Error(`${sentence(error)}${skipped} Nothing was created.`);
  if (!created.size && !now) {
    return new Error(
      `${sentence(error)}${skipped} Reading the folders back failed, so folder "${failedName}" may have been created: ` +
        'check with list_query_folders before trying again.'
    );
  }
  const completed = [...created].map(([name, id]) => ({
    id,
    name,
    confirmed: now ? all.some((folder) => folder.id === id) : 'unverified: the read-back failed',
  }));
  if (landed) completed.push({ id: landed.id, name: failedName, confirmed: true });
  const failure = landed
    ? `${failedName}: ${errorText(error)} (yet a folder of that name now exists: ${landed.id})`
    : `${failedName}: ${errorText(error)}${now ? '' : ' (may have landed: the read-back failed)'}`;
  return new PartialWriteError('createQueryFolders', completed, [`${failure}.${skipped}`], error);
}

const moveSchema = z.object({
  query_id: z.string().optional().describe('A query to move: its id or exact name.'),
  folder_id: z.string().optional().describe('Instead of query_id: a folder to reposition (id or exact name).'),
  to_folder_id: z.string().optional().describe('The folder the query goes into: its id or exact name. Not for a folder.'),
  to_top_level: z.boolean().optional().describe('true moves the item out of its folder to the top level.'),
  position: z.number().int().min(0).optional().describe('0-based position in the destination; omitted or past the end means the end.'),
}).strict();

export function moveQueriesTool(client: ToolJetClient): ToolDef {
  return {
    name: 'move_queries',
    title: 'Move Queries Between Query Folders',
    strictInput: true,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    description:
      "Move queries into a query folder, between folders, or back out to the top level, and reorder queries and " +
      "folders in the query panel's saved (Custom) order. Each move names query_id (or folder_id, to reposition a " +
      'folder), then to_folder_id (into that folder) or to_top_level:true (out of any folder), or neither to stay in ' +
      'the current folder or top level, and an optional 0-based position there (omitted, or past the end, means the ' +
      'end; to keep an item where it is, leave it out of moves). A folder in unplaced_folders is placed at the top ' +
      'level with {folder_id, position}. Moves apply in order, each seeing the ones before it. The tree is read again ' +
      'right before writing and the moves are planned on that read; they are written in one ToolJet transaction, then ' +
      'read back. Only placement changes: no query is edited or run. Returns {changed, positions_written, ' +
      'changed_lists:[{folder_id (null for the top level), name, items}], folder_count, query_count, ' +
      'top_level_query_count}; changed:false when nothing moved. ' + WRITE_NOTE + ' ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe('The app version whose queries to move.'),
      app_id: appIdInput,
      moves: z.array(moveSchema).min(1).max(200),
    },
    async handler(args: { version_id: string; app_id?: string; moves: FolderMove[] }) {
      try {
        checkIds({ version_id: args.version_id, app_id: args.app_id }, 'Nothing was moved.');
        const problems = args.moves.map(moveShapeProblem).filter(Boolean);
        if (problems.length) throw new Error(`${problems.join(' ')} Nothing was moved.`);
        const plan = (layout: Layout) => {
          try {
            return applyMoves(layout, args.moves, args.version_id);
          } catch (error) {
            throw new Error(`${sentence(error)} Nothing was moved.`);
          }
        };
        const first = await beforeWrite(readLayout(client, args.version_id), 'Nothing was moved.');
        const firstPlan = plan(first);
        if (!firstPlan.changedParents.size) {
          return ok({ changed: false, ...describeChangedLists(args.version_id, first, new Set()) });
        }
        await assertVersionEditable(client, args.version_id, args.app_id, 'Nothing was moved.');
        // Read again right before writing: the write sets whole lists, so it must start from what is saved now.
        const current = await beforeWrite(readLayout(client, args.version_id), 'Nothing was moved.');
        const replanned = !sameLayout(first, current);
        const { layout, changedParents } = replanned ? plan(current) : firstPlan;
        if (!changedParents.size) {
          return ok({ changed: false, replanned, ...describeChangedLists(args.version_id, current, new Set()) });
        }
        const writes = reorderItems(layout.items, changedParents);
        await folderWrite(() => client.reorderQueryFolderItems(writes));
        const after = await readBack(() => readLayout(client, args.version_id),
          `move_queries: ToolJet accepted the move (${writes.length} positions)`);
        if (!layoutMatches(layout.items, after.items, changedParents)) {
          throw new Error(
            'move_queries: ToolJet accepted the move but reading the folders back shows a different order (another ' +
              'change may have landed at the same time). Read it with list_query_folders before moving again. Now: ' +
              JSON.stringify(describeChangedLists(args.version_id, after, changedParents).changed_lists)
          );
        }
        return ok({
          changed: true,
          positions_written: writes.length,
          ...(replanned ? { replanned: true, note: 'The query panel changed after the first read; the moves were planned on the newer one.' } : {}),
          ...describeChangedLists(args.version_id, after, changedParents),
        });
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
      'folder of the version. Queries stay where they are. The name is read back. Returns {folder_id, old_name, name, ' +
      'renamed, warnings?}. ' + WRITE_NOTE + ' ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe("The folder's app version."),
      app_id: appIdInput,
      folder_id: z.string().describe('The folder: its id or exact name.'),
      name: z.string().describe('The new name.'),
    },
    async handler(args: { version_id: string; app_id?: string; folder_id: string; name: string }) {
      try {
        checkIds({ version_id: args.version_id, app_id: args.app_id }, 'Nothing was renamed.');
        const name = args.name.trim();
        const problem = folderNameProblem(name);
        if (problem) throw new Error(`${problem} Nothing was renamed.`);
        const layout = await beforeWrite(readFolders(client, args.version_id), 'Nothing was renamed.');
        let folder: LayoutFolder;
        try {
          folder = resolveFolder(layout, args.folder_id, args.version_id);
        } catch (error) {
          throw new Error(`${sentence(error)} Nothing was renamed.`);
        }
        if (folder.name === name) return ok({ folder_id: folder.id, old_name: folder.name, name, renamed: false });
        const taken = [...layoutFolders(layout.items), ...layout.unplaced].find((candidate) => candidate.name === name);
        if (taken) throw new Error(`Another query folder is already named "${name}" (${taken.id}). Nothing was renamed.`);
        await assertVersionEditable(client, args.version_id, args.app_id, 'Nothing was renamed.');
        try {
          await folderWrite(() => client.renameQueryFolder(folder.id, name));
        } catch (error) {
          if (isNameConflict(error)) throw new Error(`Another query folder is already named "${name}". Nothing was renamed.`);
          throw error;
        }
        const after = await readBack(() => readFolders(client, args.version_id),
          `rename_query_folder: ToolJet accepted renaming ${folder.id} to "${name}"`);
        const saved = [...layoutFolders(after.items), ...after.unplaced].find(({ id }) => id === folder.id);
        if (saved?.name !== name) {
          throw new Error(
            `rename_query_folder: ToolJet accepted the rename but folder ${folder.id} reads back as ` +
              `${saved ? `"${saved.name}"` : 'missing'}. Check with list_query_folders before renaming again.`
          );
        }
        const warnings = duplicateNames(after, [name]);
        return ok({ folder_id: folder.id, old_name: folder.name, name, renamed: true, ...(warnings.length ? { warnings } : {}) });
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
      'Delete one query folder after the user approves; pass confirm:true. Only the folder goes: what it holds moves ' +
      'to the top level of the query panel, and no query is ever deleted (delete a query with delete_query). The ' +
      'deletion is read back. Returns {deleted, folder_id, name, queries_moved_to_top_level, ' +
      'folders_moved_to_top_level?} (what the folder held, now at the top level). ' + WRITE_NOTE + ' ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe("The folder's app version."),
      app_id: appIdInput,
      folder_id: z.string().describe('The folder: its id or exact name.'),
      confirm: z.literal(true),
    },
    async handler(args: { version_id: string; app_id?: string; folder_id: string; confirm: true }) {
      try {
        checkIds({ version_id: args.version_id, app_id: args.app_id }, 'Nothing was deleted.');
        const layout = await beforeWrite(readLayout(client, args.version_id), 'Nothing was deleted.');
        let folder: LayoutFolder;
        try {
          folder = resolveFolder(layout, args.folder_id, args.version_id);
        } catch (error) {
          throw new Error(`${sentence(error)} Nothing was deleted.`);
        }
        await assertVersionEditable(client, args.version_id, args.app_id, 'Nothing was deleted.');
        await folderWrite(() => client.deleteQueryFolder(folder.id));
        const after = await readBack(() => readLayout(client, args.version_id),
          `delete_query_folder: ToolJet accepted deleting folder ${folder.id}`);
        if ([...layoutFolders(after.items), ...after.unplaced].some((candidate) => candidate.id === folder.id)) {
          throw new Error(`delete_query_folder: ToolJet returned success but folder ${folder.id} still exists.`);
        }
        // From the tree read back, so an item someone else moved meanwhile is not reported as moved here.
        const topLevel = new Set(after.items.map((item) => `${item.type}:${item.id}`));
        const moved = folder.queries.filter((item) => topLevel.has(`${item.type}:${item.id}`));
        const movedFolders = moved.filter((item) => item.type === 'folder');
        return ok({
          deleted: true,
          folder_id: folder.id,
          name: folder.name,
          queries_moved_to_top_level: moved.filter((item) => item.type === 'query').map(({ id, name }) => ({ id, name })),
          ...(movedFolders.length ? { folders_moved_to_top_level: movedFolders.map(({ id, name }) => ({ id, name })) } : {}),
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
  if (refs.every((ref) => ref === undefined)) return refs;
  const blank = refs.flatMap((ref, index) => (ref !== undefined && !ref.trim() ? [`queries[${index}].folder_id`] : []));
  if (blank.length) {
    throw new Error(`${blank.join(', ')} is empty: pass a query folder id or exact name, or leave it out. No query was written.`);
  }
  const layout = await readFolders(client, versionId);
  return refs.map((ref) => {
    if (ref === undefined) return undefined;
    let folder: LayoutFolder;
    try {
      folder = resolveFolder(layout, ref, versionId);
    } catch (error) {
      throw new Error(`${sentence(error)} Create it with create_query_folders first. No query was written.`);
    }
    if (layout.unplaced.includes(folder)) {
      throw new Error(
        `Query folder "${folder.name}" (${folder.id}) has no place in the query panel, so a query saved in it would ` +
          'not show there. Place it with move_queries {folder_id, position} first. No query was written.'
      );
    }
    return folder.id;
  });
}

/**
 * After add_queries saved queries into folders: the ones ToolJet did not place there (a server that ignores
 * folder_id on create), as warnings. A failed read is a warning too, never an error: the queries are saved.
 */
export async function queryPlacementWarnings(
  client: Pick<ToolJetClient, 'listQueryFolders'>,
  versionId: string,
  placed: Array<{ query_id: string; name: string; folder_id: string }>
): Promise<string[]> {
  if (!placed.length) return [];
  let raw;
  try {
    raw = await client.listQueryFolders(versionId);
  } catch (error) {
    return [`Could not read the query folders back to confirm placement (${errorText(error)}); check with list_query_folders.`];
  }
  return placed.flatMap(({ query_id, name, folder_id }) => {
    const mapping = raw.folderMappings.find((candidate) => candidate.childType === 'query' && candidate.childId === query_id);
    if (mapping?.parentId === folder_id) return [];
    return [
      `Query "${name}" (${query_id}) was saved but is not in folder ${folder_id} (this ToolJet ignored folder_id). ` +
        'Place it with move_queries.',
    ];
  });
}
