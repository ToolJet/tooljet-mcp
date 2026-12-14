import { ToolJetHttpError } from './tooljetClient.js';
import { resolveRef } from './refResolution.js';

/**
 * Query folders: the folders an app version's queries are grouped in, in the editor's query panel.
 *
 * ToolJet stores them as folders plus mappings (parent, child, child type, index) and serves them on
 * /api/data-query-folders. The first releases with the API and its Enterprise implementation are 3.20.146-lts
 * and 3.21.23-beta (3.21.21-beta has the routes without it); older servers answer 404, and Community Edition
 * lists no folders and refuses writes (451). The editor nests one level only (folders sit at the top level,
 * queries inside them or at the top level), so this does too.
 */
export const QUERY_FOLDERS_MIN_TOOLJET = '3.20.146-lts or 3.21.23-beta';

/** What ToolJet's folder-name validation accepts (CreateFolderDto / RenameFolderDto). */
const FOLDER_NAME = /^[a-zA-Z0-9 ]+$/;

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
  queries: LayoutQuery[];
}

export type LayoutItem = LayoutFolder | LayoutQuery;

/**
 * The query panel's tree in the editor's Custom order (QueryFolderTree buildFlatItems + buildTree, before any
 * Name/Type sort or search filter): queries with no mapping first (the panel puts them on top), then the
 * top-level folders and queries by index; each folder's queries by index. A query under a folder that no longer
 * exists stays at the top level at its index, as in the editor. A folder mapped under another folder is shown at
 * the top level: the editor nests one level only.
 */
export function buildLayout(raw: QueryFoldersResponse, queries: ReadonlyArray<{ id: string; name?: string }>): LayoutItem[] {
  const folders = new Map(raw.folders.map((folder) => [folder.id, folder]));
  const queryById = new Map(queries.map((query) => [query.id, query]));
  const sorted = raw.folderMappings
    .map((mapping, order) => ({ mapping, order }))
    .sort((a, b) => a.mapping.index - b.mapping.index || a.order - b.order)
    .map(({ mapping }) => mapping);

  const folderItems = new Map<string, LayoutFolder>();
  const mappedQueries = new Set<string>();
  const top: LayoutItem[] = [];
  const pendingChildren: Array<{ parentId: string; item: LayoutQuery }> = [];

  for (const mapping of sorted) {
    if (mapping.childType === 'folder') {
      const folder = folders.get(mapping.childId);
      if (!folder || folderItems.has(folder.id)) continue;
      const item: LayoutFolder = { type: 'folder', id: folder.id, name: folder.name, queries: [] };
      folderItems.set(folder.id, item);
      top.push(item);
    } else if (mapping.childType === 'query') {
      const query = queryById.get(mapping.childId);
      if (!query || mappedQueries.has(query.id)) continue;
      mappedQueries.add(query.id);
      const item: LayoutQuery = { type: 'query', id: query.id, ...(query.name !== undefined ? { name: query.name } : {}) };
      if (mapping.parentId && folders.has(mapping.parentId)) pendingChildren.push({ parentId: mapping.parentId, item });
      else top.push(item);
    }
  }
  // A folder without a mapping is invisible in the editor; list it last so it can be found and placed.
  for (const folder of raw.folders) {
    if (folderItems.has(folder.id)) continue;
    const item: LayoutFolder = { type: 'folder', id: folder.id, name: folder.name, queries: [] };
    folderItems.set(folder.id, item);
    top.push(item);
  }
  for (const { parentId, item } of pendingChildren) folderItems.get(parentId)!.queries.push(item);
  const unmapped: LayoutQuery[] = queries
    .filter((query) => !mappedQueries.has(query.id))
    .map((query) => ({ type: 'query', id: query.id, ...(query.name !== undefined ? { name: query.name } : {}) }));
  return [...unmapped, ...top];
}

export function layoutFolders(items: LayoutItem[]): LayoutFolder[] {
  return items.filter((item): item is LayoutFolder => item.type === 'folder');
}

export function layoutQueries(items: LayoutItem[]): LayoutQuery[] {
  return items.flatMap((item) => (item.type === 'folder' ? item.queries : [item]));
}

/** The tool result: the tree plus counts, so a caller needs no arithmetic. */
export function describeLayout(versionId: string, items: LayoutItem[]) {
  const folders = layoutFolders(items);
  return {
    version_id: versionId,
    items,
    folder_count: folders.length,
    query_count: layoutQueries(items).length,
    top_level_query_count: items.filter((item) => item.type === 'query').length,
  };
}

export function resolveFolder(items: LayoutItem[], ref: string, versionId: string): LayoutFolder {
  const resolution = resolveRef(layoutFolders(items), ref, 'Query folder', `in version "${versionId}"`);
  if (!resolution.ok) throw new Error(resolution.error);
  return resolution.target;
}

export function resolveQuery(items: LayoutItem[], ref: string, versionId: string): LayoutQuery {
  const resolution = resolveRef(layoutQueries(items), ref, 'Query', `in version "${versionId}"`);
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

export interface FolderMove {
  /** The query to move: its id or exact name. */
  query_id?: string;
  /** A folder to reposition at the top level: its id or exact name. */
  folder_id?: string;
  /** The destination folder (id or exact name). With neither this nor to_top_level, the item stays in its place. */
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
    return `${label}: folders stay at the top level (the editor nests one level), so a folder cannot move into "${move.to_folder_id}".`;
  }
  return undefined;
}

/**
 * Applies moves in order to a copy of the tree; each move sees the result of the ones before it.
 * Returns the new tree and the parents ("" is the top level) whose order changed.
 */
export function applyMoves(
  items: LayoutItem[],
  moves: FolderMove[],
  versionId: string
): { items: LayoutItem[]; changedParents: Set<string> } {
  const next: LayoutItem[] = items.map((item) => (item.type === 'folder' ? { ...item, queries: [...item.queries] } : item));
  for (const [index, move] of moves.entries()) {
    const problem = moveShapeProblem(move, index);
    if (problem) throw new Error(problem);
    if (move.folder_id !== undefined) {
      const folder = resolveFolder(next, move.folder_id, versionId);
      next.splice(next.indexOf(folder), 1);
      insertAt(next, folder, move.position);
      continue;
    }
    const query = resolveQuery(next, move.query_id!, versionId);
    const from = next.includes(query)
      ? null
      : layoutFolders(next).find((folder) => folder.queries.includes(query))!;
    const destination = move.to_top_level
      ? null
      : move.to_folder_id === undefined
        ? from
        : resolveFolder(next, move.to_folder_id, versionId);
    if (from) from.queries.splice(from.queries.indexOf(query), 1);
    else next.splice(next.indexOf(query), 1);
    if (destination) insertAt(destination.queries, query, move.position);
    else insertAt(next, query, move.position);
  }
  const changedParents = new Set<string>();
  if (!sameOrder(items, next)) changedParents.add('');
  const before = new Map(layoutFolders(items).map((folder) => [folder.id, folder.queries]));
  for (const folder of layoutFolders(next)) {
    if (!sameOrder(before.get(folder.id) ?? [], folder.queries)) changedParents.add(folder.id);
  }
  return { items: next, changedParents };
}

function insertAt<T>(list: T[], item: T, position: number | undefined): void {
  const at = position === undefined ? list.length : Math.max(0, Math.min(position, list.length));
  list.splice(at, 0, item);
}

function sameOrder(a: ReadonlyArray<{ type: string; id: string }>, b: ReadonlyArray<{ type: string; id: string }>): boolean {
  return a.length === b.length && a.every((item, index) => item.type === b[index]!.type && item.id === b[index]!.id);
}

/** Dense positions for every child of each changed parent: what batch-reorder must write. */
export function reorderItems(items: LayoutItem[], changedParents: Set<string>): FolderReorderItem[] {
  const result: FolderReorderItem[] = [];
  if (changedParents.has('')) {
    items.forEach((item, index) => result.push({ childId: item.id, childType: item.type, index, parentId: null }));
  }
  for (const folder of layoutFolders(items)) {
    if (!changedParents.has(folder.id)) continue;
    folder.queries.forEach((query, index) =>
      result.push({ childId: query.id, childType: 'query', index, parentId: folder.id }));
  }
  return result;
}

/** Whether the read-back tree has every changed parent in the expected order. */
export function layoutMatches(expected: LayoutItem[], actual: LayoutItem[], changedParents: Set<string>): boolean {
  if (changedParents.has('') && !sameOrder(expected, actual)) return false;
  const actualFolders = new Map(layoutFolders(actual).map((folder) => [folder.id, folder.queries]));
  return layoutFolders(expected).every((folder) =>
    !changedParents.has(folder.id) || sameOrder(folder.queries, actualFolders.get(folder.id) ?? []));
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
