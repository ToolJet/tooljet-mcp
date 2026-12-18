import { ToolJetHttpError } from './tooljetClient.js';
import { resolveRef } from './refResolution.js';

/**
 * Query folders: the folders an app version's queries are grouped in, in the editor's query panel.
 *
 * ToolJet stores them as folders plus mappings (parent, child, child type, index) and serves them on
 * /api/data-query-folders. The first releases with the API and its Enterprise implementation are 3.20.146-lts
 * and 3.21.23-beta (3.21.21-beta has the routes without it); older servers answer 404, and Community Edition
 * lists no folders and refuses writes (451). The editor lets a user nest one level (folders at the top level,
 * queries in them), but it shows whatever the mappings say, so this reads any depth the API wrote.
 */
export const QUERY_FOLDERS_MIN_TOOLJET = '3.20.146-lts or 3.21.23-beta';

/** What ToolJet's folder-name validation accepts (CreateFolderDto / RenameFolderDto). */
const FOLDER_NAME = /^[a-zA-Z0-9 ]+$/;

/** ToolJet's id check (class-validator isUUID, any version): its folder guard answers 400 "Invalid id" otherwise. */
const UUID =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;

/** An id as PostgreSQL returns it (lower case), so an upper-case id compares equal; anything else unchanged. */
export function canonicalId(value: string): string {
  return UUID.test(value) ? value.toLowerCase() : value;
}

export interface RawQueryFolder {
  id: string;
  name: string;
}

export interface RawFolderMapping {
  parentId?: string | null;
  childId: string;
  childType: string;
  index: number;
}

/** GET /api/data-query-folders?appVersionId=... */
export interface QueryFoldersResponse {
  folders: RawQueryFolder[];
  folderMappings: RawFolderMapping[];
}

/** One item of PATCH /api/data-query-folders/batch-reorder. */
export interface FolderReorderItem {
  childId: string;
  childType: 'query' | 'folder';
  index: number;
  parentId: string | null;
}

export interface LayoutQuery {
  type: 'query';
  id: string;
  name?: string;
}

export interface LayoutFolder {
  type: 'folder';
  id: string;
  name: string;
  /** The folder's contents in order: queries, and (only when written through the API) folders nested in it. */
  queries: LayoutItem[];
}

export type LayoutItem = LayoutFolder | LayoutQuery;

/** Where a mapped item is saved: its parent folder (null for the top level) and its index. */
export interface SavedPlace {
  parentId: string | null;
  index: number;
}

/**
 * The panel's tree, plus what the editor does not show: folders with no mapping (`unplaced`), and folders and queries
 * mapped under each other in a loop (`hidden`, also listed in `unplaced` for the folders). `saved` is where each
 * mapped item is saved (key `type:id`), which can differ from where it shows: an item whose parent is not shown sits
 * at the top level.
 */
export interface Layout {
  items: LayoutItem[];
  unplaced: LayoutFolder[];
  hidden: LayoutItem[];
  saved: Map<string, SavedPlace>;
}

/** A list in the tree: '' is the top level, otherwise the folder holding it. */
const TOP = '';

export function itemKey(item: { type: string; id: string }): string {
  return `${item.type}:${item.id}`;
}

/**
 * The query panel's tree in the editor's Custom order (QueryFolderTree buildFlatItems and the sortable tree's
 * buildTree, before any Name/Type sort or search filter): queries with no mapping first, then every mapped item by
 * index (ties keep the API's order) under its parent. As in the editor:
 * - an item whose parent is not shown (a folder with no mapping, or a missing one) sits at the top level at its index;
 * - a folder with no mapping is not shown (returned in `unplaced`);
 * - items mapped under each other in a loop never reach the top level, so neither they nor what they hold is shown
 *   (returned in `hidden`, the folders also in `unplaced`).
 */
export function buildLayout(raw: QueryFoldersResponse, queries: ReadonlyArray<{ id: string; name?: string }>): Layout {
  const folders = new Map(raw.folders.map((folder) => [folder.id, folder]));
  const queryById = new Map(queries.map((query) => [query.id, query]));
  const sorted = raw.folderMappings
    .map((mapping, order) => ({ mapping, order }))
    .sort((a, b) => a.mapping.index - b.mapping.index || a.order - b.order)
    .map(({ mapping }) => mapping);

  const entries: Array<{ item: LayoutItem; parentId: string | null }> = [];
  const folderItems = new Map<string, LayoutFolder>();
  const mappedQueries = new Set<string>();
  const saved = new Map<string, SavedPlace>();
  for (const mapping of sorted) {
    let item: LayoutItem | undefined;
    if (mapping.childType === 'folder') {
      const folder = folders.get(mapping.childId);
      if (!folder || folderItems.has(folder.id)) continue;
      item = { type: 'folder', id: folder.id, name: folder.name, queries: [] };
      folderItems.set(folder.id, item);
    } else if (mapping.childType === 'query') {
      const query = queryById.get(mapping.childId);
      if (!query || mappedQueries.has(query.id)) continue;
      mappedQueries.add(query.id);
      item = queryItem(query);
    }
    if (!item) continue;
    entries.push({ item, parentId: mapping.parentId ?? null });
    saved.set(itemKey(item), { parentId: mapping.parentId ?? null, index: mapping.index });
  }

  const roots: LayoutItem[] = queries.filter((query) => !mappedQueries.has(query.id)).map(queryItem);
  for (const { item, parentId } of entries) {
    const parent = parentId ? folderItems.get(parentId) : undefined;
    if (parent) parent.queries.push(item);
    else roots.push(item);
  }
  // Only what hangs from the top level is shown; a loop (a folder under itself, directly or not) hangs from nothing.
  const shown = new Set<string>();
  const mark = (list: LayoutItem[]) => {
    for (const item of list) {
      if (shown.has(itemKey(item))) continue;
      shown.add(itemKey(item));
      if (item.type === 'folder') mark(item.queries);
    }
  };
  mark(roots);
  const hidden = entries.map(({ item }) => item).filter((item) => !shown.has(itemKey(item)));
  const hiddenFolders = hidden.filter((item): item is LayoutFolder => item.type === 'folder');
  const unplaced = [
    ...raw.folders
      .filter((folder) => !folderItems.has(folder.id))
      .map((folder): LayoutFolder => ({ type: 'folder', id: folder.id, name: folder.name, queries: [] })),
    // A folder in a loop: its saved contents are kept out of the tree, so a write never re-saves the loop.
    ...hiddenFolders.map((folder): LayoutFolder => ({ ...folder, queries: [] })),
  ];
  return { items: roots, unplaced, hidden, saved };
}

function queryItem(query: { id: string; name?: string }): LayoutQuery {
  return { type: 'query', id: query.id, ...(query.name !== undefined ? { name: query.name } : {}) };
}

/** The saved children of a folder, in saved order (whether or not the editor shows them there). */
export function savedChildren(layout: Layout, folderId: string): Array<{ type: string; id: string }> {
  return [...layout.saved]
    .filter(([, place]) => place.parentId === folderId)
    .sort((a, b) => a[1].index - b[1].index)
    .map(([key]) => {
      const at = key.indexOf(':');
      return { type: key.slice(0, at), id: key.slice(at + 1) };
    });
}

/** Every list of the tree, keyed by its parent ('' for the top level), each folder's after the list holding it. */
function lists(items: LayoutItem[]): Map<string, LayoutItem[]> {
  const result = new Map<string, LayoutItem[]>([[TOP, items]]);
  const visit = (list: LayoutItem[]) => {
    for (const item of list) {
      if (item.type !== 'folder') continue;
      result.set(item.id, item.queries);
      visit(item.queries);
    }
  };
  visit(items);
  return result;
}

/** Every folder in the tree, at any depth. */
export function layoutFolders(items: LayoutItem[]): LayoutFolder[] {
  return items.flatMap((item) => (item.type === 'folder' ? [item, ...layoutFolders(item.queries)] : []));
}

/** Every query in the tree, at any depth. */
export function layoutQueries(items: LayoutItem[]): LayoutQuery[] {
  return items.flatMap((item) => (item.type === 'folder' ? layoutQueries(item.queries) : [item]));
}

/** Past this many queries, list_query_folders leaves the queries inside folders out unless one folder is asked for. */
export const LIST_QUERY_LIMIT = 150;

function compactFolder(folder: LayoutFolder): Record<string, unknown> {
  const nested = folder.queries.filter((item): item is LayoutFolder => item.type === 'folder');
  return {
    type: 'folder',
    id: folder.id,
    name: folder.name,
    query_count: layoutQueries(folder.queries).length,
    ...(nested.length ? { folders: nested.map(compactFolder) } : {}),
  };
}

/** The tool result: the tree plus counts, so a caller needs no arithmetic. A large tree lists folder contents as counts. */
export function describeLayout(versionId: string, layout: Layout, options: { compact?: boolean } = {}) {
  const queryCount = layoutQueries(layout.items).length;
  const compact = options.compact ?? queryCount > LIST_QUERY_LIMIT;
  return {
    version_id: versionId,
    items: compact
      ? layout.items.map((item) => (item.type === 'folder' ? compactFolder(item) : item))
      : layout.items,
    folder_count: layoutFolders(layout.items).length,
    query_count: queryCount,
    top_level_query_count: layout.items.filter((item) => item.type === 'query').length,
    ...(layout.unplaced.length
      ? {
          unplaced_folders: layout.unplaced.map(({ id, name }) => ({
            id,
            name,
            ...(layout.hidden.some((item) => item.type === 'folder' && item.id === id) ? { in_loop: true } : {}),
          })),
          unplaced_note:
            'These folders exist but have no place in the query panel, so the editor does not show them (in_loop: ' +
            'saved inside each other in a loop). Place one at the top level with move_queries {version_id, moves: ' +
            '[{folder_id, position}]}, or delete it with delete_query_folder.',
        }
      : {}),
    ...(layout.hidden.some((item) => item.type === 'query')
      ? {
          hidden_queries: layout.hidden.filter((item) => item.type === 'query'),
          hidden_note: 'These queries are saved in a folder loop, so the panel does not show them; placing a folder of ' +
            'the loop shows its contents again.',
        }
      : {}),
    ...(compact
      ? {
          compact: true,
          compact_note:
            `More than ${LIST_QUERY_LIMIT} queries: each folder shows its query_count only. Pass folder_id to list one ` +
            "folder's queries.",
        }
      : {}),
  };
}

/** One folder's contents, for list_query_folders folder_id. */
export function describeFolder(versionId: string, layout: Layout, folder: LayoutFolder) {
  const placed = layoutFolders(layout.items).includes(folder);
  return {
    version_id: versionId,
    folder: { type: 'folder', id: folder.id, name: folder.name },
    placed,
    items: folder.queries,
    query_count: layoutQueries(folder.queries).length,
  };
}

/** The lists a move changed, in their new order: what move_queries returns instead of the whole tree. */
export function describeChangedLists(versionId: string, layout: Layout, changedParents: Set<string>) {
  const all = lists(layout.items);
  const folders = new Map(layoutFolders(layout.items).map((folder) => [folder.id, folder]));
  return {
    version_id: versionId,
    changed_lists: [...changedParents].filter((parent) => all.has(parent)).map((parent) => ({
      folder_id: parent === TOP ? null : parent,
      ...(parent === TOP ? { top_level: true } : { name: folders.get(parent)!.name }),
      items: parent === TOP
        ? all.get(TOP)!.map((item) => (item.type === 'folder' ? { type: 'folder', id: item.id, name: item.name } : item))
        : all.get(parent)!,
    })),
    folder_count: layoutFolders(layout.items).length,
    query_count: layoutQueries(layout.items).length,
    top_level_query_count: layout.items.filter((item) => item.type === 'query').length,
  };
}

/** A shown or unplaced folder by id or exact name. With no folders at all, says what that can mean. */
export function resolveFolder(layout: Layout, ref: string, versionId: string): LayoutFolder {
  const candidates = [...layoutFolders(layout.items), ...layout.unplaced];
  const resolution = resolveRef(candidates, canonicalId(ref.trim()), 'Query folder', `in version "${versionId}"`);
  if (!resolution.ok) {
    throw new Error(
      candidates.length
        ? resolution.error
        : `${resolution.error} This version has no query folders. A Community Edition ToolJet always lists none ` +
            '(query folders need Enterprise or Cloud); otherwise create one with create_query_folders.'
    );
  }
  return resolution.target;
}

export function resolveQuery(layout: Layout, ref: string, versionId: string): LayoutQuery {
  const resolution = resolveRef(layoutQueries(layout.items), canonicalId(ref.trim()), 'Query', `in version "${versionId}"`);
  if (!resolution.ok) throw new Error(resolution.error);
  return resolution.target;
}

/** A folder name ToolJet will accept, or the reason it will not. */
export function folderNameProblem(name: string): string | undefined {
  if (!name.trim()) return 'Query folder names cannot be empty.';
  if (!FOLDER_NAME.test(name)) {
    return `Query folder name "${name}" is not allowed: ToolJet accepts letters, digits and spaces only.`;
  }
  return undefined;
}

/** What is wrong with an id argument ToolJet will check as a UUID; undefined when it is one. */
export function idProblem(field: string, value: string | undefined): string | undefined {
  if (value === undefined || UUID.test(value)) return undefined;
  return `${field} "${value}" is not a ToolJet id (a UUID). Pass the id from get_app_summary or list_app_versions.`;
}

export interface FolderMove {
  /** The query to move: its id or exact name. */
  query_id?: string;
  /** A folder to reposition: its id or exact name. */
  folder_id?: string;
  /** The destination folder (id or exact name). With neither this nor to_top_level, the item stays in its list. */
  to_folder_id?: string;
  /** true: out of any folder, to the top level. */
  to_top_level?: boolean;
  /** 0-based position in the destination; omitted for the end. */
  position?: number;
}

/** What is wrong with a move's shape, before anything is read; undefined when it is well formed. */
export function moveShapeProblem(move: FolderMove, index: number): string | undefined {
  const label = `moves[${index}]`;
  if ((move.query_id === undefined) === (move.folder_id === undefined)) {
    return `${label}: name exactly one of query_id (a query to move) or folder_id (a folder to reposition).`;
  }
  for (const key of ['query_id', 'folder_id', 'to_folder_id'] as const) {
    if (move[key] !== undefined && !move[key]!.trim()) return `${label}: ${key} is empty; pass an id or exact name, or leave it out.`;
  }
  if (move.to_folder_id !== undefined && move.to_top_level) {
    return `${label}: give to_folder_id (into a folder) or to_top_level:true (out of any folder), not both.`;
  }
  if (move.folder_id !== undefined && move.to_folder_id !== undefined) {
    return `${label}: a folder cannot move into another folder ("${move.to_folder_id}"): the editor nests one level.`;
  }
  return undefined;
}

function cloneItems(items: LayoutItem[]): LayoutItem[] {
  return items.map((item) => (item.type === 'folder' ? { ...item, queries: cloneItems(item.queries) } : item));
}

/** The list holding an item, and its parent key. */
function holder(items: LayoutItem[], target: LayoutItem): { parent: string; list: LayoutItem[] } | undefined {
  for (const [parent, list] of lists(items)) {
    if (list.some((item) => item.type === target.type && item.id === target.id)) return { parent, list };
  }
  return undefined;
}

/** A planned move: the new tree, the lists whose order changed, and what each move resolved to (for a re-plan). */
export interface MovePlan {
  layout: Layout;
  changedParents: Set<string>;
  /** Per move, the item and destination its references resolved to, so a re-plan can tell a renamed target. */
  targets: string[];
  /** The order each changed list had before (a placed folder's is what it holds saved). */
  before: Map<string, LayoutItem[]>;
  /** Items moved to the top level on purpose whose saved parent is a folder: written with no parent. */
  detached: Set<string>;
}

/**
 * Applies moves in order to a copy of the tree; each move sees the result of the ones before it.
 * Returns the new tree and the lists ('' is the top level, otherwise a folder id) whose order changed.
 * A folder with no place in the panel can be placed at the top level ({folder_id, position}): what is saved in it
 * goes with it, as the editor will show it there. A query cannot go into it until it is placed.
 */
export function applyMoves(layout: Layout, moves: FolderMove[], versionId: string): MovePlan {
  const next: Layout = {
    items: cloneItems(layout.items),
    unplaced: layout.unplaced.map((folder) => ({ ...folder, queries: [] })),
    hidden: layout.hidden,
    saved: layout.saved,
  };
  const before = lists(layout.items);
  const targets: string[] = [];
  const detached = new Set<string>();
  for (const [index, move] of moves.entries()) {
    const problem = moveShapeProblem(move, index);
    if (problem) throw new Error(problem);
    const label = `moves[${index}]`;
    const item: LayoutItem = move.folder_id !== undefined
      ? resolveFolder(next, move.folder_id, versionId)
      : resolveQuery(next, move.query_id!, versionId);
    const from = holder(next.items, item);
    let destination: LayoutItem[];
    let destinationKey = TOP;
    if (move.to_top_level || !from) {
      destination = next.items;
    } else if (move.to_folder_id !== undefined) {
      const folder = resolveFolder(next, move.to_folder_id, versionId);
      if (next.unplaced.includes(folder)) {
        throw new Error(
          `${label}: query folder "${folder.name}" (${folder.id}) has no place in the query panel, so the editor does ` +
            `not show it. Place it first with {folder_id: "${folder.id}", position}, then move queries into it.`
        );
      }
      destination = folder.queries;
      destinationKey = folder.id;
    } else {
      destination = from.list;
      destinationKey = from.parent;
    }
    // What the move's names resolved to; a move that names no destination stays wherever its item is.
    targets.push(`${itemKey(item)}>${move.to_top_level ? 'top' : move.to_folder_id !== undefined ? destinationKey : 'same'}`);
    if (from) {
      from.list.splice(from.list.indexOf(item), 1);
    } else {
      // Placing a folder the panel does not show: what is saved in it and now shows at the top level goes with it.
      const folder = item as LayoutFolder;
      next.unplaced.splice(next.unplaced.indexOf(folder), 1);
      const children = savedChildren(layout, folder.id);
      const shownHere = new Map(next.items.map((entry) => [itemKey(entry), entry]));
      folder.queries = children.flatMap((child) => {
        const entry = shownHere.get(itemKey(child));
        if (entry) next.items.splice(next.items.indexOf(entry), 1);
        return entry ? [entry] : [];
      });
      before.set(folder.id, [...folder.queries]);
    }
    // Out to the top level on purpose (or placing a folder the panel does not show): no saved parent stays.
    if ((move.to_top_level || !from) && (layout.saved.get(itemKey(item))?.parentId ?? null) !== null) detached.add(itemKey(item));
    insertAt(destination, item, move.position);
  }
  const changedParents = new Set<string>();
  for (const [parent, list] of lists(next.items)) {
    if (!sameOrder(before.get(parent) ?? [], list)) changedParents.add(parent);
  }
  if (detached.size) changedParents.add(TOP);
  return { layout: next, changedParents, targets, before, detached };
}

function insertAt<T>(list: T[], item: T, position: number | undefined): void {
  const at = position === undefined ? list.length : Math.max(0, Math.min(position, list.length));
  list.splice(at, 0, item);
}

function sameOrder(a: ReadonlyArray<{ type: string; id: string }>, b: ReadonlyArray<{ type: string; id: string }>): boolean {
  return a.length === b.length && a.every((item, index) => item.type === b[index]!.type && item.id === b[index]!.id);
}

/** Whether two reads show the same tree: every list in the same order, the same names, the same unplaced folders. */
export function sameLayout(a: Layout, b: Layout): boolean {
  const left = lists(a.items);
  const right = lists(b.items);
  if (left.size !== right.size) return false;
  for (const [parent, list] of left) {
    const other = right.get(parent);
    if (!other || !sameOrder(list, other)) return false;
  }
  const names = (layout: Layout) => new Map(
    [...layoutFolders(layout.items), ...layoutQueries(layout.items), ...layout.unplaced].map((item) => [itemKey(item), item.name])
  );
  const leftNames = names(a);
  const rightNames = names(b);
  if (leftNames.size !== rightNames.size) return false;
  for (const [key, name] of leftNames) {
    if (rightNames.get(key) !== name) return false;
  }
  return sameOrder(a.unplaced, b.unplaced);
}

/**
 * What batch-reorder must write for a plan. A list that only lost items, or only gained items at its end, keeps
 * every other item's saved index: only the added items are written, after the list's highest index, so a change
 * someone else made to the rest of the list meanwhile is not written over. Any other changed list is written whole,
 * with dense indices. An item that shows at the top level only because its saved folder is not shown keeps that
 * folder as its parent (the editor keeps showing it at the top level), unless it was moved to the top level on purpose.
 */
export function reorderItems(plan: Pick<MovePlan, 'layout' | 'changedParents' | 'before' | 'detached'>): FolderReorderItem[] {
  const { layout, changedParents, before, detached } = plan;
  const folderIds = new Set([...layoutFolders(layout.items), ...layout.unplaced].map(({ id }) => id));
  const parentFor = (item: LayoutItem, parent: string): string | null => {
    if (parent !== TOP) return parent;
    const savedParent = layout.saved.get(itemKey(item))?.parentId ?? null;
    return savedParent && !detached.has(itemKey(item)) && folderIds.has(savedParent) ? savedParent : null;
  };
  const result: FolderReorderItem[] = [];
  for (const [parent, list] of lists(layout.items)) {
    if (!changedParents.has(parent)) continue;
    const old = before.get(parent) ?? [];
    const oldKeys = new Set(old.map(itemKey));
    const kept = list.filter((item) => oldKeys.has(itemKey(item)));
    const keptInOrder = sameOrder(kept, old.filter((item) => kept.some((entry) => itemKey(entry) === itemKey(item))));
    const addedAtEnd = list.slice(kept.length).every((item) => !oldKeys.has(itemKey(item)));
    // Kept items must already be saved where they will stay; a query with no mapping shows first at the top level.
    const savedHere = kept.every((item) => {
      const place = layout.saved.get(itemKey(item));
      return place ? place.parentId === parentFor(item, parent) : parent === TOP && item.type === 'query';
    });
    if (keptInOrder && addedAtEnd && savedHere) {
      let next = Math.max(-1, ...kept.map((item) => layout.saved.get(itemKey(item))?.index ?? -1)) + 1;
      for (const item of list.slice(kept.length)) {
        result.push({ childId: item.id, childType: item.type, index: next++, parentId: parentFor(item, parent) });
      }
      continue;
    }
    list.forEach((item, index) =>
      result.push({ childId: item.id, childType: item.type, index, parentId: parentFor(item, parent) }));
  }
  return result;
}

/** Whether the read-back tree has every changed list in the expected order. */
export function layoutMatches(expected: LayoutItem[], actual: LayoutItem[], changedParents: Set<string>): boolean {
  const want = lists(expected);
  const got = lists(actual);
  return [...changedParents].every((parent) => sameOrder(want.get(parent) ?? [], got.get(parent) ?? []));
}

/** Version state the folder writes need: ToolJet 4.0.11-lts and later refuse the same versions themselves. */
export interface FolderVersionState {
  appId: string;
  /** The version's draft status; null when ToolJet saved none. */
  status: string | null;
  released: boolean;
  frozen: boolean;
  environment?: string;
}

/**
 * Why a folder write must not touch this version, or undefined when it may. ToolJet's folder guard (from
 * 4.0.11-lts) refuses anything but a draft (a saved or released version, or one with no status) and a released
 * version; earlier releases accept them, so this checks first. A frozen editor (a promoted version, or a git-synced
 * app that disallows editing) is refused as the editor and every other write tool refuse it. `outcome` ends the
 * message ("Nothing was changed." unless the caller knows better).
 */
export function folderVersionRefusal(
  state: FolderVersionState,
  versionId: string,
  outcome = 'Nothing was changed.'
): string | undefined {
  const tail = outcome ? ` ${outcome}` : '';
  if (state.released) {
    return `Version ${versionId} is the released version of the app, so its query folders cannot change.${tail} ` +
      'Create or switch to a draft version and try again.';
  }
  if (state.status !== 'DRAFT') {
    const what = state.status === null ? 'has no draft status' : `is saved (${state.status}), not a draft`;
    return `Version ${versionId} ${what}, so its query folders cannot change.${tail} Create a new version to make changes.`;
  }
  if (state.frozen) {
    const where = state.environment ? ` in the ${state.environment} environment` : '';
    return `Version ${versionId}${where} is read-only in ToolJet (the editor is frozen).${tail} Create ` +
      'a new version in development and try again.';
  }
  return undefined;
}

/**
 * What an older or Community ToolJet means, instead of a bare status: a server without the folder API answers 404
 * with no route ("Cannot GET /api/data-query-folders..."), Community Edition refuses writes with 451, and an
 * Enterprise build with the routes but without their implementation (3.21.21-beta) answers 500 "Method not
 * implemented". `message` says nothing was changed (true when the call wrote nothing); `bare` makes no claim, for a
 * call that had already written something.
 */
export class QueryFolderCapabilityError extends Error {
  constructor(readonly kind: 'version' | 'edition', readonly bare: string) {
    super(bare.replace(/(\)\.) /, '$1 Nothing was changed. '));
    this.name = 'QueryFolderCapabilityError';
  }
}

/** Maps a folder-route error to what it means; any other error (a released version, a conflict) passes through. */
export function queryFolderError(err: unknown): unknown {
  if (!(err instanceof ToolJetHttpError)) return err;
  const tail = 'Its queries stay ungrouped, and every other query tool works as before.';
  if (err.status === 404 && missingFolderRoute(err.method, err.detail)) {
    return new QueryFolderCapabilityError('version',
      `Query folders need ToolJet ${QUERY_FOLDERS_MIN_TOOLJET}, or a later release: this ToolJet server has no ` +
        `query-folder API (${err.method} answered 404). ${tail}`);
  }
  if (!FOLDER_METHODS.has(err.method)) return err;
  if (err.status >= 500 && /not implemented/i.test(err.detail)) {
    return new QueryFolderCapabilityError('version',
      `Query folders need ToolJet ${QUERY_FOLDERS_MIN_TOOLJET}, or a later release: this ToolJet server has the ` +
        `query-folder routes without their implementation (${err.method} answered ${err.status}). ${tail}`);
  }
  if (err.status === 451) {
    return new QueryFolderCapabilityError('edition',
      `Query folders are not available on this ToolJet edition or plan (${err.method} answered 451). ${tail}`);
  }
  return err;
}

/** ToolJet's 409 for a folder name taken in the version ("A folder named ... already exists in this app version"). */
export function isNameConflict(err: unknown): boolean {
  return err instanceof ToolJetHttpError && err.status === 409 && /already exists|duplicate|unique/i.test(err.detail);
}

/** A write ToolJet answered with a definite refusal (4xx): nothing of it was saved. Anything else may have landed. */
export function definiteRejection(err: unknown): boolean {
  return err instanceof QueryFolderCapabilityError ||
    (err instanceof ToolJetHttpError && err.status >= 400 && err.status < 500);
}

/** The client methods that call /api/data-query-folders: only their 404s can mean the API is missing. */
const FOLDER_METHODS = new Set([
  'listQueryFolders', 'createQueryFolder', 'renameQueryFolder', 'deleteQueryFolder', 'reorderQueryFolderItems',
]);

function missingFolderRoute(method: string, detail: string): boolean {
  if (/Cannot (GET|POST|PATCH|PUT|DELETE) \/api\/data-query-folders/i.test(detail)) return true;
  if (!FOLDER_METHODS.has(method)) return false;
  // ToolJet's own 404s (an id outside the workspace) are JSON with a statusCode; a proxy's page is not.
  try {
    const body = JSON.parse(detail) as unknown;
    return !(body && typeof body === 'object' && 'statusCode' in body);
  } catch {
    return true;
  }
}
