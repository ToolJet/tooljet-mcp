import { z } from 'zod';
import { PartialWriteError, type ToolJetClient } from '../tooljetClient.js';
import { ok, fail, type ToolDef } from './types.js';
import {
  QUERY_FOLDERS_MIN_TOOLJET,
  QueryFolderCapabilityError,
  applyMoves,
  buildLayout,
  canonicalId,
  definiteRejection,
  describeChangedLists,
  describeFolder,
  describeLayout,
  folderNameProblem,
  folderVersionRefusal,
  idProblem,
  isNameConflict,
  itemKey,
  layoutFolders,
  layoutMatches,
  layoutQueries,
  moveShapeProblem,
  queryFolderError,
  reorderItems,
  resolveFolder,
  sameLayout,
  savedChildren,
  type FolderMove,
  type FolderVersionState,
  type Layout,
  type LayoutFolder,
  type MovePlan,
} from '../queryFolders.js';

const VERSION_NOTE =
  `Query folders need ToolJet ${QUERY_FOLDERS_MIN_TOOLJET} or later (Enterprise or Cloud for changes); ` +
  'an older or Community server gets a clear error and nothing changes.';

const WRITE_NOTE =
  'Only a draft version that is not released can change: the version is read right before each write (pass ' +
  'app_id to skip looking the app up). ToolJet 4.0.11-lts and later also refuse it themselves; on earlier ' +
  'releases a version released in the moment between that read and the write is not caught.';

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

/**
 * The version's query panel tree; folder API errors say what an older or Community server means. The folder read
 * decides first: on a server without the folder API, its missing route is the answer even when the query read fails.
 */
async function readLayout(client: ToolJetClient, versionId: string): Promise<Layout> {
  const [raw, queries] = await Promise.allSettled([client.listQueryFolders(versionId), client.getQueries(versionId)]);
  if (raw.status === 'rejected') throw queryFolderError(raw.reason);
  if (queries.status === 'rejected') throw queries.reason;
  return buildLayout(raw.value, queries.value);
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
    if (error instanceof QueryFolderCapabilityError) throw error;
    throw new Error(`${sentence(error)} ${notWritten}`);
  }
}

/** An error's text with no claim about what was written (for a call that may already have written something). */
function bareText(error: unknown): string {
  return error instanceof QueryFolderCapabilityError ? error.bare : errorText(error);
}

/** The read-back after a write ToolJet may have saved: a failure here must not read as "nothing was changed". */
async function readBack<T>(read: () => Promise<T>, accepted: string): Promise<T> {
  try {
    return await read();
  } catch (error) {
    throw new Error(
      `${accepted}, but reading the folders back failed (${bareText(error)}). ` +
        'The change may have been saved: check with list_query_folders before trying again.'
    );
  }
}

/**
 * Sends one folder write. A definite refusal (a 4xx, or a server without folders) means nothing was saved, and the
 * error says so. Any other failure (a 5xx, a dropped connection) may come after ToolJet committed: it is returned, so
 * the caller reads the folders back to find out and says the change may have been saved.
 */
async function folderWrite(
  write: () => Promise<unknown>,
  notWritten: string,
  refusal?: (error: unknown) => string | undefined
): Promise<unknown | undefined> {
  try {
    await write();
    return undefined;
  } catch (error) {
    const mapped = queryFolderError(error);
    if (!definiteRejection(mapped)) return mapped;
    if (mapped instanceof QueryFolderCapabilityError) throw mapped;
    throw new Error(refusal?.(mapped) ?? `${sentence(mapped)} ${notWritten}`);
  }
}

/** The text for a write whose answer failed: the read-back decides, and either way the outcome was not certain. */
function uncertainWrite(operation: string, error: unknown): string {
  return `${operation}: ToolJet's answer to the write failed (${bareText(error)})`;
}

/**
 * The version as the editor opens it. Reading it also proves the caller may open the version, so it runs before
 * any folder detail is returned. A failed read refuses: an unknown version is not one that may change.
 */
async function versionState(
  client: Pick<ToolJetClient, 'getVersionEditState'>,
  versionId: string,
  appId: string | undefined,
  notWritten: string
): Promise<FolderVersionState> {
  try {
    return await client.getVersionEditState(versionId, appId);
  } catch (error) {
    throw new Error(
      `Could not confirm that version ${versionId} is a draft that may change (${errorText(error)}). ${notWritten}`
    );
  }
}

/** Refuses a version ToolJet would not let change; `outcome` ends the message (what was or was not written). */
function refuseUneditable(state: FolderVersionState, versionId: string, outcome: string): void {
  const refusal = folderVersionRefusal(state, versionId, outcome);
  if (refusal) throw new Error(refusal);
}

/**
 * Reads the version and refuses one ToolJet would not let change, right before a write: ToolJet 4.0.11-lts and
 * later refuse a saved or released version themselves, earlier releases do not. Between this read and the write
 * another editor can still release the version; only ToolJet's own guard (4.0.11-lts on) closes that window.
 */
export async function assertVersionEditable(
  client: Pick<ToolJetClient, 'getVersionEditState'>,
  versionId: string,
  appId: string | undefined,
  notWritten: string
): Promise<void> {
  refuseUneditable(await versionState(client, versionId, appId, notWritten), versionId, notWritten);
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
      'query_count, top_level_query_count}: items is the top level, where queries with no saved place come first, then ' +
      'the folders and queries saved at the top level in their saved order, each {type:"folder", id, name, ' +
      'queries:[{type:"query", id, name}]} or {type:"query", id, name}. A position is the index in items, or in a ' +
      "folder's queries. A folder made through the API can hold a folder; the editor only nests one level. " +
      'unplaced_folders lists folders the panel does not show (in_loop: saved inside each other), hidden_queries the ' +
      'queries saved in such a loop. Past 150 queries each folder shows query_count and its nested folders instead of ' +
      "its queries (compact:true); pass folder_id for one folder's queries. On Community Edition the list has no " +
      'folders, only the queries. ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe('The app version whose queries to list.'),
      folder_id: z.string().optional().describe("Only this folder's contents: its id or exact name."),
    },
    async handler(args: { version_id: string; folder_id?: string }) {
      try {
        checkIds({ version_id: args.version_id }, 'Nothing was read.');
        if (args.folder_id !== undefined && !args.folder_id.trim()) {
          throw new Error('folder_id is empty: pass a query folder id or exact name, or leave it out to list every folder.');
        }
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
      "Create one or more query folders in an app version's query panel. Names are trimmed, use letters, digits and " +
      "spaces (ToolJet's rule) and are unique per version: a name that already exists is returned with " +
      'created:false instead of failing, so a retry is safe. New folders go to the top of the saved order, keeping ' +
      'the order of names among themselves (queries with no saved place still show first). Every folder is read ' +
      'back. Returns {version_id, folders:[{id, name, created}], warnings?}. Then place queries with move_queries, ' +
      'or pass folder_id per query to add_queries. ' + WRITE_NOTE + ' ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe('The app version to add the folders to.'),
      app_id: appIdInput,
      names: z.array(z.string()).min(1).max(20).describe('Folder names, in the order they should appear.'),
    },
    async handler(args: { version_id: string; app_id?: string; names: string[] }) {
      try {
        const appId = args.app_id?.trim() || undefined;
        checkIds({ version_id: args.version_id, app_id: appId }, 'Nothing was created.');
        const names = args.names.map((name) => name.trim());
        const problems = names.map((name, index) => folderNameProblem(name) ?? (names.indexOf(name) !== index
          ? `Query folder name "${name}" is given twice.` : undefined)).filter(Boolean);
        if (problems.length) throw new Error(`${problems.join(' ')} Nothing was created.`);

        const layout = await beforeWrite(readFolders(client, args.version_id), 'Nothing was created.');
        // Before any folder detail is returned: the caller may open this version.
        let state = await versionState(client, args.version_id, appId, 'Nothing was created.');
        const folders = [...layoutFolders(layout.items), ...layout.unplaced];
        const ambiguous = names.map((name) => folders.filter((folder) => folder.name === name))
          .filter((matches) => matches.length > 1)
          .map((matches) => `${matches.length} query folders are already named "${matches[0]!.name}" (${matches.map((folder) => folder.id).join(', ')}).`);
        if (ambiguous.length) throw new Error(`${ambiguous.join(' ')} Rename all but one first. Nothing was created.`);
        const existing = new Map(folders.map((folder) => [folder.name, folder.id]));
        const missing = names.filter((name) => !existing.has(name));

        const created = new Map<string, string>();
        // ToolJet puts each new folder at the top, so creating the last name first leaves them in the given order.
        const order = [...missing].reverse();
        for (const [step, name] of order.entries()) {
          const rest = order.slice(step + 1);
          // Checked right before each write: another editor can release the version between two of them.
          if (step > 0) {
            try {
              state = await client.getVersionEditState(args.version_id, appId);
            } catch (error) {
              throw await createFailure(client, args.version_id, created, undefined, [name, ...rest],
                `Could not confirm that version ${args.version_id} is still a draft (${errorText(error)})`);
            }
          }
          const refusal = folderVersionRefusal(state, args.version_id, step ? '' : 'Nothing was created.');
          if (refusal) {
            if (!step) throw new Error(refusal);
            throw await createFailure(client, args.version_id, created, undefined, [name, ...rest], refusal);
          }
          let folder: { id: string };
          try {
            folder = await client.createQueryFolder(args.version_id, name);
          } catch (raw) {
            const error = queryFolderError(raw);
            // Someone else made a folder of this name since the read: it exists, which is what was asked.
            if (isNameConflict(error)) {
              const now = await readFolders(client, args.version_id).catch(() => undefined);
              const match = now && [...layoutFolders(now.items), ...now.unplaced].filter((candidate) => candidate.name === name);
              if (match?.length === 1) {
                existing.set(name, match[0]!.id);
                continue;
              }
            }
            if (!created.size && definiteRejection(error)) {
              if (error instanceof QueryFolderCapabilityError) throw error;
              const skipped = rest.length ? ` Not attempted: ${rest.map((other) => `"${other}"`).join(', ')}.` : '';
              throw new Error(`${name}: ${sentence(error)}${skipped} Nothing was created.`);
            }
            throw await createFailure(client, args.version_id, created, { name, error }, rest);
          }
          created.set(name, folder.id);
        }

        const after = await readBack(() => readFolders(client, args.version_id),
          created.size
            ? `create_query_folders: ToolJet created ${[...created.keys()].map((name) => `"${name}"`).join(', ')}`
            : 'create_query_folders: every folder already existed');
        const shown = new Set(layoutFolders(after.items).map(({ id }) => id));
        const all = new Map([...layoutFolders(after.items), ...after.unplaced].map((folder) => [folder.id, folder]));
        const outcome = names.map((name) => {
          const id = created.get(name) ?? existing.get(name)!;
          const now = all.get(id);
          return { id, name, created: created.has(name), now: now ? (now.name === name ? 'present' : `renamed to "${now.name}"`) : 'missing' };
        });
        const wrong = outcome.filter(({ now }) => now !== 'present');
        if (wrong.length) {
          throw new Error(
            `create_query_folders: reading the folders back does not show every folder as expected ` +
              `(${wrong.map(({ id, name, now }) => `"${name}" (${id}) is ${now}`).join('; ')}). Each folder: ` +
              `${JSON.stringify(outcome)}. Check with list_query_folders before creating again.`
          );
        }
        const warnings: string[] = [];
        for (const [name, id] of created) {
          if (!shown.has(id)) warnings.push(`Folder "${name}" (${id}) has no place in the query panel; place it with move_queries {version_id, moves: [{folder_id, position}]}.`);
        }
        // The new folders, in the order they read back, against the order they were given.
        const top = after.items.map(({ id }) => id);
        const newIds = names.filter((name) => created.has(name)).map((name) => created.get(name)!);
        const readOrder = [...newIds].filter((id) => top.includes(id)).sort((a, b) => top.indexOf(a) - top.indexOf(b));
        if (readOrder.join() !== newIds.filter((id) => top.includes(id)).join()) {
          warnings.push(
            'The new folders read back in a different order than given (another change may have landed at the same ' +
              'time); reorder them with move_queries if the order matters.'
          );
        }
        warnings.push(...duplicateNames(after, created.keys()));
        return ok({
          version_id: args.version_id,
          folders: outcome.map(({ id, name, created: made }) => ({ id, name, created: made })),
          ...(warnings.length ? { warnings } : {}),
        });
      } catch (error) {
        return fail(error);
      }
    },
  };
}

/**
 * The error for a create that stopped after at least one folder was created (or whose failed write may have
 * landed), from a fresh read. A folder this call created is confirmed by its id and name. A folder of the failed name
 * that now exists is an observation, never attributed to this call: another editor may have made it.
 */
async function createFailure(
  client: ToolJetClient,
  versionId: string,
  created: Map<string, string>,
  failed: { name: string; error: unknown } | undefined,
  unattempted: string[],
  stopped?: string
): Promise<Error> {
  let now: Layout | undefined;
  try {
    now = await readFolders(client, versionId);
  } catch {
    now = undefined;
  }
  const all = now ? [...layoutFolders(now.items), ...now.unplaced] : [];
  const skipped = unattempted.length ? ` Not attempted: ${unattempted.map((name) => `"${name}"`).join(', ')}.` : '';
  const completed = [...created].map(([name, id]) => ({
    id,
    name,
    confirmed: now ? all.some((folder) => folder.id === id && folder.name === name) : 'unverified: the read-back failed',
  }));
  const failures: string[] = [];
  if (failed) {
    const definite = definiteRejection(failed.error);
    const seen = all.filter((folder) => folder.name === failed.name).map(({ id }) => id);
    const observed = seen.length ? ` A folder of that name now exists (${seen.join(', ')}), maybe made by someone else.` : '';
    const outcome = definite ? ' ToolJet refused it.' : ' It may have been created: check with list_query_folders.';
    failures.push(`${failed.name}: ${bareText(failed.error)}.${outcome}${observed}`);
  }
  if (stopped) failures.push(`${stopped}.`);
  if (skipped) failures.push(skipped.trim());
  const cause = failed?.error ?? new Error(stopped);
  // Nothing created by this call: either nothing was sent, or the one write sent may have landed (its text says so).
  if (!created.size) return new Error(failed ? failures.join(' ') : `${failures.join(' ')} Nothing was created.`);
  return new PartialWriteError('createQueryFolders', completed, failures, cause);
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
      'level with {folder_id, position}, with what is saved in it. Moves apply in order, each seeing the ones before ' +
      'it. The tree is read again right before writing and the moves are planned on that read (refused if a name now ' +
      'means a different query or folder); only the positions that change are written, in one ToolJet transaction, ' +
      'then read back. Moving to the end of a list keeps every other saved position; a move to a set position rewrites ' +
      "that list's positions, so a change another editor makes to that list in the moment between the read and the " +
      'write is overwritten. Only placement changes: no query is edited or run. Returns {changed, ' +
      'positions_written (when changed), replanned?, warnings?, changed_lists:[{folder_id (null for the top level), ' +
      'name, items}], folder_count, query_count, top_level_query_count}; changed:false when nothing moved. ' +
      WRITE_NOTE + ' ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe('The app version whose queries to move.'),
      app_id: appIdInput,
      moves: z.array(moveSchema).min(1).max(200),
    },
    async handler(args: { version_id: string; app_id?: string; moves: FolderMove[] }) {
      try {
        const appId = args.app_id?.trim() || undefined;
        checkIds({ version_id: args.version_id, app_id: appId }, 'Nothing was moved.');
        const problems = args.moves.map(moveShapeProblem).filter(Boolean);
        if (problems.length) throw new Error(`${problems.join(' ')} Nothing was moved.`);
        const plan = (layout: Layout): MovePlan => {
          try {
            return applyMoves(layout, args.moves, args.version_id);
          } catch (error) {
            throw new Error(`${sentence(error)} Nothing was moved.`);
          }
        };
        // The version read also proves the caller may open it, before any folder detail is returned.
        const [first, firstState] = await layoutAndState(client, args.version_id, appId, 'Nothing was moved.');
        const firstPlan = plan(first);
        if (!firstPlan.changedParents.size) {
          return ok({ changed: false, ...describeChangedLists(args.version_id, first, new Set()) });
        }
        refuseUneditable(firstState, args.version_id, 'Nothing was moved.');
        // Read again right before writing, with the version: the write starts from what is saved now.
        const [current, state] = await layoutAndState(client, args.version_id, appId, 'Nothing was moved.');
        refuseUneditable(state, args.version_id, 'Nothing was moved.');
        const replanned = !sameLayout(first, current);
        const final = replanned ? plan(current) : firstPlan;
        const retargeted = final.targets.findIndex((target, index) => target !== firstPlan.targets[index]);
        if (retargeted >= 0) {
          throw new Error(
            `moves[${retargeted}] names a different query, folder or destination than it did a moment ago (renamed ` +
              'or moved by someone else meanwhile). Nothing was moved. Read the panel with list_query_folders and ' +
              'pass ids.'
          );
        }
        const writes = reorderItems(final);
        if (!final.changedParents.size || !writes.length) {
          return ok({ changed: false, ...(replanned ? { replanned } : {}), ...describeChangedLists(args.version_id, current, new Set()) });
        }
        const uncertain = await folderWrite(() => client.reorderQueryFolderItems(writes), 'Nothing was moved.');
        const after = await readBack(() => readLayout(client, args.version_id), uncertain
          ? uncertainWrite('move_queries', uncertain)
          : `move_queries: ToolJet accepted the move (${writes.length} positions)`);
        const saved = writes.every((write) =>
          (after.saved.get(`${write.childType}:${write.childId}`)?.parentId ?? null) === write.parentId);
        if (!saved || !layoutMatches(final.layout.items, after.items, final.changedParents)) {
          const now = JSON.stringify(describeChangedLists(args.version_id, after, final.changedParents).changed_lists);
          throw new Error(uncertain
            ? `${uncertainWrite('move_queries', uncertain)}, and reading the folders back does not show the planned ` +
                `order, so the move may have been saved or not. Read it with list_query_folders before moving again. Now: ${now}`
            : 'move_queries: ToolJet accepted the move but reading the folders back shows a different order (another ' +
                'change may have landed at the same time). Read it with list_query_folders before moving again. Now: ' + now);
        }
        return ok({
          changed: true,
          positions_written: writes.length,
          ...(replanned ? { replanned: true, note: 'The query panel changed after the first read; the moves were planned on the newer one.' } : {}),
          ...(uncertain ? { warnings: [`ToolJet's answer to the write failed (${bareText(uncertain)}), but reading back shows the move saved.`] } : {}),
          ...describeChangedLists(args.version_id, after, final.changedParents),
        });
      } catch (error) {
        return fail(error);
      }
    },
  };
}

/**
 * The tree and the version, read together. A server without the folder API answers that first; otherwise a
 * version that cannot be read refuses before any folder detail is returned.
 */
async function layoutAndState(
  client: ToolJetClient,
  versionId: string,
  appId: string | undefined,
  notWritten: string
): Promise<[Layout, FolderVersionState]> {
  const [layout, state] = await Promise.allSettled([
    beforeWrite(readLayout(client, versionId), notWritten),
    versionState(client, versionId, appId, notWritten),
  ]);
  if (layout.status === 'rejected' && layout.reason instanceof QueryFolderCapabilityError) throw layout.reason;
  if (state.status === 'rejected') throw state.reason;
  if (layout.status === 'rejected') throw layout.reason;
  return [layout.value, state.value];
}

/** A folder_id given as an empty string: refused before any request. */
function blankFolder(ref: string, notWritten: string): void {
  if (!ref.trim()) throw new Error(`folder_id is empty: pass a query folder id or exact name. ${notWritten}`);
}

export function renameQueryFolderTool(client: ToolJetClient): ToolDef {
  return {
    name: 'rename_query_folder',
    title: 'Rename Query Folder',
    strictInput: true,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    description:
      'Rename one query folder. The new name is trimmed, uses letters, digits and spaces and must not be taken by ' +
      'another folder of the version. Queries stay where they are. The name is read back. Returns {folder_id, ' +
      'old_name, name, renamed, warnings?}. ' + WRITE_NOTE + ' ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe("The folder's app version."),
      app_id: appIdInput,
      folder_id: z.string().describe('The folder: its id or exact name.'),
      name: z.string().describe('The new name.'),
    },
    async handler(args: { version_id: string; app_id?: string; folder_id: string; name: string }) {
      try {
        const appId = args.app_id?.trim() || undefined;
        checkIds({ version_id: args.version_id, app_id: appId }, 'Nothing was renamed.');
        blankFolder(args.folder_id, 'Nothing was renamed.');
        const name = args.name.trim();
        const problem = folderNameProblem(name);
        if (problem) throw new Error(`${problem} Nothing was renamed.`);
        const layout = await beforeWrite(readFolders(client, args.version_id), 'Nothing was renamed.');
        // Right before the write, and before any folder detail is returned: the caller may open the version.
        const state = await versionState(client, args.version_id, appId, 'Nothing was renamed.');
        let folder: LayoutFolder;
        try {
          folder = resolveFolder(layout, args.folder_id, args.version_id);
        } catch (error) {
          throw new Error(`${sentence(error)} Nothing was renamed.`);
        }
        if (folder.name === name) return ok({ folder_id: folder.id, old_name: folder.name, name, renamed: false });
        const taken = [...layoutFolders(layout.items), ...layout.unplaced].find((candidate) => candidate.name === name);
        if (taken) throw new Error(`Another query folder is already named "${name}" (${taken.id}). Nothing was renamed.`);
        refuseUneditable(state, args.version_id, 'Nothing was renamed.');
        const uncertain = await folderWrite(() => client.renameQueryFolder(folder.id, name), 'Nothing was renamed.',
          (error) => (isNameConflict(error) ? `Another query folder is already named "${name}". Nothing was renamed.` : undefined));
        const after = await readBack(() => readFolders(client, args.version_id), uncertain
          ? uncertainWrite('rename_query_folder', uncertain)
          : `rename_query_folder: ToolJet accepted renaming ${folder.id} to "${name}"`);
        const saved = [...layoutFolders(after.items), ...after.unplaced].find(({ id }) => id === folder.id);
        if (saved?.name !== name) {
          const now = saved ? `"${saved.name}"` : 'missing';
          throw new Error(uncertain
            ? `${uncertainWrite('rename_query_folder', uncertain)}, and folder ${folder.id} reads back as ${now}, so ` +
                'the rename may have been saved or not. Check with list_query_folders before renaming again.'
            : `rename_query_folder: ToolJet accepted the rename but folder ${folder.id} reads back as ${now}. Check ` +
                'with list_query_folders before renaming again.');
        }
        const warnings = [
          ...(uncertain ? [`ToolJet's answer to the write failed (${bareText(uncertain)}), but reading back shows the rename saved.`] : []),
          ...duplicateNames(after, [name]),
        ];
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
      'folders_moved_to_top_level?, warnings?}: what the folder held at the read just before the delete and is at the ' +
      'top level after it (ToolJet does not return the set it moved). ' + WRITE_NOTE + ' ' + VERSION_NOTE,
    inputSchema: {
      version_id: z.string().describe("The folder's app version."),
      app_id: appIdInput,
      folder_id: z.string().describe('The folder: its id or exact name.'),
      confirm: z.literal(true),
    },
    async handler(args: { version_id: string; app_id?: string; folder_id: string; confirm: true }) {
      try {
        const appId = args.app_id?.trim() || undefined;
        checkIds({ version_id: args.version_id, app_id: appId }, 'Nothing was deleted.');
        blankFolder(args.folder_id, 'Nothing was deleted.');
        const [layout, state] = await layoutAndState(client, args.version_id, appId, 'Nothing was deleted.');
        let folder: LayoutFolder;
        try {
          folder = resolveFolder(layout, args.folder_id, args.version_id);
        } catch (error) {
          throw new Error(`${sentence(error)} Nothing was deleted.`);
        }
        refuseUneditable(state, args.version_id, 'Nothing was deleted.');
        // What the folder holds as saved (also for a folder the panel does not show), from the closest read.
        const children = savedChildren(layout, folder.id);
        const uncertain = await folderWrite(() => client.deleteQueryFolder(folder.id), 'Nothing was deleted.');
        const after = await readBack(() => readLayout(client, args.version_id), uncertain
          ? uncertainWrite('delete_query_folder', uncertain)
          : `delete_query_folder: ToolJet accepted deleting folder ${folder.id}`);
        if ([...layoutFolders(after.items), ...after.unplaced, ...after.hidden].some((candidate) => candidate.id === folder.id)) {
          throw new Error(uncertain
            ? `${uncertainWrite('delete_query_folder', uncertain)}, and folder ${folder.id} still exists, so the ` +
                'delete may have been saved or not yet. Check with list_query_folders before deleting again.'
            : `delete_query_folder: ToolJet returned success but folder ${folder.id} still exists.`);
        }
        const names = new Map([...itemNames(layout), ...itemNames(after)]);
        const atTop = children.filter((child) => after.saved.get(itemKey(child))?.parentId === null);
        const describe = (type: string) => atTop.filter((child) => child.type === type)
          .map(({ id }) => ({ id, name: names.get(`${type}:${id}`) }));
        const movedFolders = describe('folder');
        return ok({
          deleted: true,
          folder_id: folder.id,
          name: folder.name,
          queries_moved_to_top_level: describe('query'),
          ...(movedFolders.length ? { folders_moved_to_top_level: movedFolders } : {}),
          ...(uncertain ? { warnings: [`ToolJet's answer to the delete failed (${bareText(uncertain)}), but reading back shows the folder gone.`] } : {}),
        });
      } catch (error) {
        return fail(error);
      }
    },
  };
}

/** Every folder's and query's name in a read, by `type:id`, including those the panel does not show. */
function itemNames(layout: Layout): Map<string, string | undefined> {
  const all = [...layoutFolders(layout.items), ...layoutQueries(layout.items), ...layout.unplaced, ...layout.hidden];
  return new Map(all.map((item) => [itemKey(item), item.name]));
}

/**
 * The folder each query of an add_queries batch goes into (its own folder_id, else the batch default), resolved
 * before any query is written. With any folder named, the version is checked too: a query saved into a folder is a
 * folder write. With none, nothing is read, so a call without folder_id is unchanged on every ToolJet.
 */
export async function resolveQueryFolderIds(
  client: Pick<ToolJetClient, 'listQueryFolders' | 'getVersionEditState'>,
  target: { versionId: string; appId?: string },
  perQuery: Array<string | undefined>,
  batchDefault?: string
): Promise<Array<string | undefined>> {
  const refs = perQuery.map((ref) => ref ?? batchDefault);
  if (refs.every((ref) => ref === undefined)) return refs;
  const blank = [
    ...perQuery.flatMap((ref, index) => (ref !== undefined && !ref.trim() ? [`queries[${index}].folder_id`] : [])),
    ...(batchDefault !== undefined && !batchDefault.trim() && perQuery.some((ref) => ref === undefined) ? ['folder_id'] : []),
  ];
  if (blank.length) {
    throw new Error(`${blank.join(', ')} is empty: pass a query folder id or exact name, or leave it out. No query was written.`);
  }
  const { versionId } = target;
  const notWritten = 'No query was written.';
  // The version read also proves the caller may open it, before any folder detail is returned.
  const [read, state] = await Promise.allSettled([
    readFolders(client, versionId),
    versionState(client, versionId, target.appId?.trim() || undefined, notWritten),
  ]);
  if (read.status === 'rejected' && read.reason instanceof QueryFolderCapabilityError) {
    throw new Error(`${read.reason.bare} ${notWritten}`);
  }
  if (state.status === 'rejected') throw state.reason;
  refuseUneditable(state.value, versionId, notWritten);
  if (read.status === 'rejected') throw new Error(`${sentence(read.reason)} ${notWritten}`);
  const layout = read.value;
  return refs.map((ref) => {
    if (ref === undefined) return undefined;
    let folder: LayoutFolder;
    try {
      folder = resolveFolder(layout, ref, versionId);
    } catch (error) {
      const advice = /is ambiguous/.test(errorText(error)) ? '' : ' Create it with create_query_folders first.';
      throw new Error(`${sentence(error)}${advice} ${notWritten}`);
    }
    if (layout.unplaced.includes(folder)) {
      throw new Error(
        `Query folder "${folder.name}" (${folder.id}) has no place in the query panel, so a query saved in it would ` +
          `not show there. Place it with move_queries {version_id, moves: [{folder_id, position}]} first. ${notWritten}`
      );
    }
    return folder.id;
  });
}

/**
 * After add_queries saved queries into folders: the ones not in their folder as the panel shows it (a server that
 * ignores folder_id on create, a folder deleted or moved meanwhile), as warnings that say what reads back. A failed
 * read is a warning too, never an error: the queries are saved.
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
    return [`Could not read the query folders back to confirm placement (${bareText(queryFolderError(error))}); check with list_query_folders.`];
  }
  const layout = buildLayout(raw, []);
  const shown = new Map(layoutFolders(layout.items).map((folder) => [folder.id, folder]));
  const exists = new Set(raw.folders.map(({ id }) => id));
  const parents = new Map(raw.folderMappings.filter((mapping) => mapping.childType === 'query')
    .map((mapping) => [canonicalId(mapping.childId), mapping.parentId ?? null]));
  return placed.flatMap(({ query_id, name, folder_id }) => {
    const parent = parents.get(canonicalId(query_id));
    if (parent === folder_id && shown.has(folder_id)) return [];
    const observed = !exists.has(folder_id) ? `folder ${folder_id} no longer exists`
      : !shown.has(folder_id) ? `folder ${folder_id} has no place in the query panel`
        : parent === undefined ? 'it has no saved place (it shows first, at the top level)'
          : parent === null ? 'it is at the top level' : `it is in folder ${parent}`;
    return [`Query "${name}" (${query_id}) was saved, but not in folder ${folder_id}: ${observed}. Place it with move_queries.`];
  });
}
