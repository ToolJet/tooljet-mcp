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

/** ToolJet ids are UUIDs; its folder guard answers 400 "Invalid id" for anything else. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

/** The panel's tree, plus folders that exist but have no place in it (no mapping), which the editor does not show. */
export interface Layout {
  items: LayoutItem[];
  unplaced: LayoutFolder[];
}

/** A list in the tree: '' is the top level, otherwise the folder holding it. */
const TOP = '';

/**
 * The query panel's tree in the editor's Custom order (QueryFolderTree buildFlatItems and the sortable tree's
 * buildTree, before any Name/Type sort or search filter): queries with no mapping first, then every mapped item by
 * index (ties keep the API's order) under its parent. An item whose parent is not shown (a deleted or unplaced
 * folder) sits at the top level at its index, as in the editor. A folder with no mapping is not shown: it is
 * returned in `unplaced`, and the queries mapped into it show at the top level.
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
  for (const mapping of sorted) {
    if (mapping.childType === 'folder') {
      const folder = folders.get(mapping.childId);
      if (!folder || folderItems.has(folder.id)) continue;
      const item: LayoutFolder = { type: 'folder', id: folder.id, name: folder.name, queries: [] };
      folderItems.set(folder.id, item);
      entries.push({ item, parentId: mapping.parentId ?? null });
    } else if (mapping.childType === 'query') {
      const query = queryById.get(mapping.childId);
      if (!query || mappedQueries.has(query.id)) continue;
      mappedQueries.add(query.id);
      entries.push({ item: queryItem(query), parentId: mapping.parentId ?? null });
    }
  }

  const items: LayoutItem[] = queries.filter((query) => !mappedQueries.has(query.id)).map(queryItem);
  const parentOf = new Map<string, string>();
  for (const { item, parentId } of entries) {
    const parent = parentId && parentId !== item.id ? folderItems.get(parentId) : undefined;
    if (parent) {
      parent.queries.push(item);
      if (item.type === 'folder') parentOf.set(item.id, parent.id);
    } else {
      items.push(item);
    }
  }
  // Folders mapped under each other in a loop never reach the top level; show them there rather than lose them.
  for (const folder of folderItems.values()) {
    if (!inLoop(folder.id, parentOf)) continue;
    const parent = folderItems.get(parentOf.get(folder.id)!)!;
    parent.queries.splice(parent.queries.indexOf(folder), 1);
    parentOf.delete(folder.id);
    items.push(folder);
  }
  const unplaced = raw.folders
    .filter((folder) => !folderItems.has(folder.id))
    .map((folder): LayoutFolder => ({ type: 'folder', id: folder.id, name: folder.name, queries: [] }));
  return { items, unplaced };
}

function queryItem(query: { id: string; name?: string }): LayoutQuery {
  return { type: 'query', id: query.id, ...(query.name !== undefined ? { name: query.name } : {}) };
}

function inLoop(folderId: string, parentOf: Map<string, string>): boolean {
  const seen = new Set<string>();
  for (let at: string | undefined = folderId; at !== undefined; at = parentOf.get(at)) {
    if (seen.has(at)) return true;
    seen.add(at);
  }
  return false;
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
  return {
    type: 'folder',
    id: folder.id,
    name: folder.name,
    query_count: layoutQueries(folder.queries).length,
    folders: layoutFolders(folder.queries).map(({ id, name }) => ({ id, name })),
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
          unplaced_folders: layout.unplaced.map(({ id, name }) => ({ id, name })),
          unplaced_note:
            'These folders exist but have no place in the query panel, so the editor does not show them. Place one with ' +
            'move_queries {folder_id, position}, or delete it with delete_query_folder.',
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
  const resolution = resolveRef(candidates, ref, 'Query folder', `in version "${versionId}"`);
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
  const resolution = resolveRef(layoutQueries(layout.items), ref, 'Query', `in version "${versionId}"`);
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

/**
 * Applies moves in order to a copy of the tree; each move sees the result of the ones before it.
 * Returns the new tree and the lists ('' is the top level, otherwise a folder id) whose order changed.
 * A folder with no place in the panel can be placed at the top level ({folder_id, position}); a query
 * cannot go into it until it is placed.
 */
export function applyMoves(
  layout: Layout,
  moves: FolderMove[],
  versionId: string
): { layout: Layout; changedParents: Set<string> } {
  const next: Layout = { items: cloneItems(layout.items), unplaced: layout.unplaced.map((folder) => ({ ...folder, queries: [] })) };
  for (const [index, move] of moves.entries()) {
    const problem = moveShapeProblem(move, index);
    if (problem) throw new Error(problem);
    const label = `moves[${index}]`;
    const item: LayoutItem = move.folder_id !== undefined
      ? resolveFolder(next, move.folder_id, versionId)
      : resolveQuery(next, move.query_id!, versionId);
    const from = holder(next.items, item);
    let destination: LayoutItem[];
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
    } else {
      destination = from.list;
    }
    if (from) from.list.splice(from.list.indexOf(item), 1);
    else next.unplaced.splice(next.unplaced.indexOf(item as LayoutFolder), 1);
    insertAt(destination, item, move.position);
  }
  const before = lists(layout.items);
  const placedBefore = new Set(layoutFolders(layout.items).map((folder) => folder.id));
  const changedParents = new Set<string>();
  for (const [parent, list] of lists(next.items)) {
    // A folder placed by this call has no saved list: it needs a write only when a later move put something in it.
    if (parent !== TOP && !placedBefore.has(parent)) {
      if (list.length) changedParents.add(parent);
      continue;
    }
    if (!sameOrder(before.get(parent) ?? [], list)) changedParents.add(parent);
  }
  return { layout: next, changedParents };
}

function insertAt<T>(list: T[], item: T, position: number | undefined): void {
  const at = position === undefined ? list.length : Math.max(0, Math.min(position, list.length));
  list.splice(at, 0, item);
}

function sameOrder(a: ReadonlyArray<{ type: string; id: string }>, b: ReadonlyArray<{ type: string; id: string }>): boolean {
  return a.length === b.length && a.every((item, index) => item.type === b[index]!.type && item.id === b[index]!.id);
}

/** Whether two reads show the same tree: every list in the same order, and the same unplaced folders. */
export function sameLayout(a: Layout, b: Layout): boolean {
  const left = lists(a.items);
  const right = lists(b.items);
  if (left.size !== right.size) return false;
  for (const [parent, list] of left) {
    const other = right.get(parent);
    if (!other || !sameOrder(list, other)) return false;
  }
  for (const folder of layoutFolders(a.items)) {
    if (layoutFolders(b.items).find(({ id }) => id === folder.id)?.name !== folder.name) return false;
  }
  return sameOrder(a.unplaced, b.unplaced);
}

/** Dense positions for every child of each changed list: what batch-reorder must write. */
export function reorderItems(items: LayoutItem[], changedParents: Set<string>): FolderReorderItem[] {
  const result: FolderReorderItem[] = [];
  for (const [parent, list] of lists(items)) {
    if (!changedParents.has(parent)) continue;
    list.forEach((item, index) =>
      result.push({ childId: item.id, childType: item.type, index, parentId: parent === TOP ? null : parent }));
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
  status?: string;
  released: boolean;
  frozen: boolean;
  environment?: string;
}

/**
 * Why a folder write must not touch this version, or undefined when it may. ToolJet's folder guard (from
 * 4.0.11-lts) refuses a saved (non-draft) or released version; earlier releases accept both, so this checks
 * first. A frozen editor (a promoted version, or a git-synced app that disallows editing) is refused as the
 * editor and every other write tool refuse it.
 */
export function folderVersionRefusal(state: FolderVersionState, versionId: string): string | undefined {
  if (state.released) {
    return `Version ${versionId} is the released version of the app, so its query folders cannot change. Nothing was ` +
      'changed. Create or switch to a draft version and try again.';
  }
  if (state.status !== undefined && state.status !== 'DRAFT') {
    return `Version ${versionId} is saved (${state.status}), not a draft, so its query folders cannot change. Nothing ` +
      'was changed. Create a new version to make changes.';
  }
  if (state.frozen) {
    const where = state.environment ? ` in the ${state.environment} environment` : '';
    return `Version ${versionId}${where} is read-only in ToolJet (the editor is frozen). Nothing was changed. Create ` +
      'a new version in development and try again.';
  }
  return undefined;
}

/**
 * Says what an older or Community ToolJet means, instead of a bare status: a server without the folder API
 * answers 404 with no route ("Cannot GET /api/data-query-folders..."), Community Edition refuses writes with 451.
 * Other errors (a released version, a duplicate name, no edit permission) pass through unchanged.
 */
export function queryFolderError(err: unknown): unknown {
  if (!(err instanceof ToolJetHttpError)) return err;
  if (err.status === 404 && missingFolderRoute(err.method, err.detail)) {
    return new Error(
      `Query folders need ToolJet ${QUERY_FOLDERS_MIN_TOOLJET}, or a later release: this ToolJet server has no ` +
        `query-folder API (${err.method} answered 404). Nothing was changed. Its queries stay ungrouped, and ` +
        'every other query tool works as before.'
    );
  }
  if (err.status === 451 || (err.status >= 500 && /not implemented/i.test(err.detail))) {
    return new Error(
      `Query folders are not available on this ToolJet edition or plan (${err.method} answered ${err.status}). ` +
        'Nothing was changed. Its queries stay ungrouped, and every other query tool works as before.'
    );
  }
  return err;
}

/** A 409 from a folder write: ToolJet already has a folder of that name in the version. */
export function isNameConflict(err: unknown): boolean {
  return err instanceof ToolJetHttpError && err.status === 409;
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
