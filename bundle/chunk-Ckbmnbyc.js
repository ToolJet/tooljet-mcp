import { createRequire } from "node:module";
import { b3 as external_exports, bf as ok, bd as fail, be as resolveRef } from "./chunk-CRwDtra2.js";
import { P as PartialWriteError, f as ToolJetHttpError } from "./chunk-DLTuZ6cr.js";
createRequire(import.meta.url);
var QUERY_FOLDERS_MIN_TOOLJET = "3.20.146-lts or 3.21.23-beta";
var FOLDER_NAME = /^[a-zA-Z0-9 ]+$/;
var UUID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;
function canonicalId(value) {
  return UUID.test(value) ? value.toLowerCase() : value;
}
var TOP = "";
function itemKey(item) {
  return `${item.type}:${item.id}`;
}
function buildLayout(raw, queries) {
  const folders = new Map(raw.folders.map((folder) => [folder.id, folder]));
  const queryById = new Map(queries.map((query) => [query.id, query]));
  const sorted = raw.folderMappings.map((mapping, order) => ({ mapping, order })).sort((a, b) => a.mapping.index - b.mapping.index || a.order - b.order).map(({ mapping }) => mapping);
  const entries = [];
  const folderItems = /* @__PURE__ */ new Map();
  const mappedQueries = /* @__PURE__ */ new Set();
  const saved = /* @__PURE__ */ new Map();
  for (const mapping of sorted) {
    let item;
    if (mapping.childType === "folder") {
      const folder = folders.get(mapping.childId);
      if (!folder || folderItems.has(folder.id))
        continue;
      item = { type: "folder", id: folder.id, name: folder.name, queries: [] };
      folderItems.set(folder.id, item);
    } else if (mapping.childType === "query") {
      const query = queryById.get(mapping.childId);
      if (!query || mappedQueries.has(query.id))
        continue;
      mappedQueries.add(query.id);
      item = queryItem(query);
    }
    if (!item)
      continue;
    entries.push({ item, parentId: mapping.parentId ?? null });
    saved.set(itemKey(item), { parentId: mapping.parentId ?? null, index: mapping.index });
  }
  const roots = queries.filter((query) => !mappedQueries.has(query.id)).map(queryItem);
  for (const { item, parentId } of entries) {
    const parent = parentId ? folderItems.get(parentId) : void 0;
    if (parent)
      parent.queries.push(item);
    else
      roots.push(item);
  }
  const shown = /* @__PURE__ */ new Set();
  const mark = (list) => {
    for (const item of list) {
      if (shown.has(itemKey(item)))
        continue;
      shown.add(itemKey(item));
      if (item.type === "folder")
        mark(item.queries);
    }
  };
  mark(roots);
  const hidden = entries.map(({ item }) => item).filter((item) => !shown.has(itemKey(item)));
  const hiddenFolders = hidden.filter((item) => item.type === "folder");
  const unplaced = [
    ...raw.folders.filter((folder) => !folderItems.has(folder.id)).map((folder) => ({ type: "folder", id: folder.id, name: folder.name, queries: [] })),
    // A folder in a loop: its saved contents are kept out of the tree, so a write never re-saves the loop.
    ...hiddenFolders.map((folder) => ({ ...folder, queries: [] }))
  ];
  return { items: roots, unplaced, hidden, saved };
}
function queryItem(query) {
  return { type: "query", id: query.id, ...query.name !== void 0 ? { name: query.name } : {} };
}
function savedChildren(layout, folderId) {
  return [...layout.saved].filter(([, place]) => place.parentId === folderId).sort((a, b) => a[1].index - b[1].index).map(([key]) => {
    const at = key.indexOf(":");
    return { type: key.slice(0, at), id: key.slice(at + 1) };
  });
}
function lists(items) {
  const result = /* @__PURE__ */ new Map([[TOP, items]]);
  const visit = (list) => {
    for (const item of list) {
      if (item.type !== "folder")
        continue;
      result.set(item.id, item.queries);
      visit(item.queries);
    }
  };
  visit(items);
  return result;
}
function layoutFolders(items) {
  return items.flatMap((item) => item.type === "folder" ? [item, ...layoutFolders(item.queries)] : []);
}
function layoutQueries(items) {
  return items.flatMap((item) => item.type === "folder" ? layoutQueries(item.queries) : [item]);
}
var LIST_QUERY_LIMIT = 150;
function compactFolder(folder) {
  const nested = folder.queries.filter((item) => item.type === "folder");
  return {
    type: "folder",
    id: folder.id,
    name: folder.name,
    query_count: layoutQueries(folder.queries).length,
    ...nested.length ? { folders: nested.map(compactFolder) } : {}
  };
}
function describeLayout(versionId, layout, options = {}) {
  const queryCount = layoutQueries(layout.items).length;
  const compact = options.compact ?? queryCount > LIST_QUERY_LIMIT;
  return {
    version_id: versionId,
    items: compact ? layout.items.map((item) => item.type === "folder" ? compactFolder(item) : item) : layout.items,
    folder_count: layoutFolders(layout.items).length,
    query_count: queryCount,
    top_level_query_count: layout.items.filter((item) => item.type === "query").length,
    ...layout.unplaced.length ? {
      unplaced_folders: layout.unplaced.map(({ id, name }) => ({
        id,
        name,
        ...layout.hidden.some((item) => item.type === "folder" && item.id === id) ? { in_loop: true } : {}
      })),
      unplaced_note: "These folders exist but have no place in the query panel, so the editor does not show them (in_loop: saved inside each other in a loop). Place one at the top level with move_queries {version_id, moves: [{folder_id, position}]}, or delete it with delete_query_folder."
    } : {},
    ...layout.hidden.some((item) => item.type === "query") ? {
      hidden_queries: layout.hidden.filter((item) => item.type === "query"),
      hidden_note: "These queries are saved in a folder loop, so the panel does not show them; placing a folder of the loop shows its contents again."
    } : {},
    ...compact ? {
      compact: true,
      compact_note: `More than ${LIST_QUERY_LIMIT} queries: each folder shows its query_count only. Pass folder_id to list one folder's queries.`
    } : {}
  };
}
function describeFolder(versionId, layout, folder) {
  const placed = layoutFolders(layout.items).includes(folder);
  return {
    version_id: versionId,
    folder: { type: "folder", id: folder.id, name: folder.name },
    placed,
    items: folder.queries,
    query_count: layoutQueries(folder.queries).length
  };
}
function describeChangedLists(versionId, layout, changedParents) {
  const all = lists(layout.items);
  const folders = new Map(layoutFolders(layout.items).map((folder) => [folder.id, folder]));
  return {
    version_id: versionId,
    changed_lists: [...changedParents].filter((parent) => all.has(parent)).map((parent) => ({
      folder_id: parent === TOP ? null : parent,
      ...parent === TOP ? { top_level: true } : { name: folders.get(parent).name },
      items: parent === TOP ? all.get(TOP).map((item) => item.type === "folder" ? { type: "folder", id: item.id, name: item.name } : item) : all.get(parent)
    })),
    folder_count: layoutFolders(layout.items).length,
    query_count: layoutQueries(layout.items).length,
    top_level_query_count: layout.items.filter((item) => item.type === "query").length
  };
}
function resolveFolder(layout, ref, versionId) {
  const candidates = [...layoutFolders(layout.items), ...layout.unplaced];
  const resolution = resolveRef(candidates, canonicalId(ref.trim()), "Query folder", `in version "${versionId}"`);
  if (!resolution.ok) {
    throw new Error(candidates.length ? resolution.error : `${resolution.error} This version has no query folders. A Community Edition ToolJet always lists none (query folders need Enterprise or Cloud); otherwise create one with create_query_folders.`);
  }
  return resolution.target;
}
function resolveQuery(layout, ref, versionId) {
  const resolution = resolveRef(layoutQueries(layout.items), canonicalId(ref.trim()), "Query", `in version "${versionId}"`);
  if (!resolution.ok)
    throw new Error(resolution.error);
  return resolution.target;
}
function folderNameProblem(name) {
  if (!name.trim())
    return "Query folder names cannot be empty.";
  if (!FOLDER_NAME.test(name)) {
    return `Query folder name "${name}" is not allowed: ToolJet accepts letters, digits and spaces only.`;
  }
  return void 0;
}
function idProblem(field, value) {
  if (value === void 0 || UUID.test(value))
    return void 0;
  return `${field} "${value}" is not a ToolJet id (a UUID). Pass the id from get_app_summary or list_app_versions.`;
}
function moveShapeProblem(move, index) {
  const label = `moves[${index}]`;
  if (move.query_id === void 0 === (move.folder_id === void 0)) {
    return `${label}: name exactly one of query_id (a query to move) or folder_id (a folder to reposition).`;
  }
  for (const key of ["query_id", "folder_id", "to_folder_id"]) {
    if (move[key] !== void 0 && !move[key].trim())
      return `${label}: ${key} is empty; pass an id or exact name, or leave it out.`;
  }
  if (move.to_folder_id !== void 0 && move.to_top_level) {
    return `${label}: give to_folder_id (into a folder) or to_top_level:true (out of any folder), not both.`;
  }
  if (move.folder_id !== void 0 && move.to_folder_id !== void 0) {
    return `${label}: a folder cannot move into another folder ("${move.to_folder_id}"): the editor nests one level.`;
  }
  return void 0;
}
function cloneItems(items) {
  return items.map((item) => item.type === "folder" ? { ...item, queries: cloneItems(item.queries) } : item);
}
function holder(items, target) {
  for (const [parent, list] of lists(items)) {
    if (list.some((item) => item.type === target.type && item.id === target.id))
      return { parent, list };
  }
  return void 0;
}
function applyMoves(layout, moves, versionId) {
  const next = {
    items: cloneItems(layout.items),
    unplaced: layout.unplaced.map((folder) => ({ ...folder, queries: [] })),
    hidden: layout.hidden,
    saved: layout.saved
  };
  const before = lists(layout.items);
  const targets = [];
  const detached = /* @__PURE__ */ new Set();
  for (const [index, move] of moves.entries()) {
    const problem = moveShapeProblem(move, index);
    if (problem)
      throw new Error(problem);
    const label = `moves[${index}]`;
    const item = move.folder_id !== void 0 ? resolveFolder(next, move.folder_id, versionId) : resolveQuery(next, move.query_id, versionId);
    const from = holder(next.items, item);
    let destination;
    let destinationKey = TOP;
    if (move.to_top_level || !from) {
      destination = next.items;
    } else if (move.to_folder_id !== void 0) {
      const folder = resolveFolder(next, move.to_folder_id, versionId);
      if (next.unplaced.includes(folder)) {
        throw new Error(`${label}: query folder "${folder.name}" (${folder.id}) has no place in the query panel, so the editor does not show it. Place it first with {folder_id: "${folder.id}", position}, then move queries into it.`);
      }
      destination = folder.queries;
      destinationKey = folder.id;
    } else {
      destination = from.list;
      destinationKey = from.parent;
    }
    targets.push(`${itemKey(item)}>${move.to_top_level ? "top" : move.to_folder_id !== void 0 ? destinationKey : "same"}`);
    if (from) {
      from.list.splice(from.list.indexOf(item), 1);
    } else {
      const folder = item;
      next.unplaced.splice(next.unplaced.indexOf(folder), 1);
      const children = savedChildren(layout, folder.id);
      const shownHere = new Map(next.items.map((entry) => [itemKey(entry), entry]));
      folder.queries = children.flatMap((child) => {
        const entry = shownHere.get(itemKey(child));
        if (entry)
          next.items.splice(next.items.indexOf(entry), 1);
        return entry ? [entry] : [];
      });
      before.set(folder.id, [...folder.queries]);
    }
    if ((move.to_top_level || !from) && (layout.saved.get(itemKey(item))?.parentId ?? null) !== null)
      detached.add(itemKey(item));
    insertAt(destination, item, move.position);
  }
  const changedParents = /* @__PURE__ */ new Set();
  for (const [parent, list] of lists(next.items)) {
    if (!sameOrder(before.get(parent) ?? [], list))
      changedParents.add(parent);
  }
  if (detached.size)
    changedParents.add(TOP);
  return { layout: next, changedParents, targets, before, detached };
}
function insertAt(list, item, position) {
  const at = position === void 0 ? list.length : Math.max(0, Math.min(position, list.length));
  list.splice(at, 0, item);
}
function sameOrder(a, b) {
  return a.length === b.length && a.every((item, index) => item.type === b[index].type && item.id === b[index].id);
}
function sameLayout(a, b) {
  const left = lists(a.items);
  const right = lists(b.items);
  if (left.size !== right.size)
    return false;
  for (const [parent, list] of left) {
    const other = right.get(parent);
    if (!other || !sameOrder(list, other))
      return false;
  }
  const names = (layout) => new Map([...layoutFolders(layout.items), ...layoutQueries(layout.items), ...layout.unplaced].map((item) => [itemKey(item), item.name]));
  const leftNames = names(a);
  const rightNames = names(b);
  if (leftNames.size !== rightNames.size)
    return false;
  for (const [key, name] of leftNames) {
    if (rightNames.get(key) !== name)
      return false;
  }
  return sameOrder(a.unplaced, b.unplaced);
}
function reorderItems(plan) {
  const { layout, changedParents, before, detached } = plan;
  const folderIds = new Set([...layoutFolders(layout.items), ...layout.unplaced].map(({ id }) => id));
  const parentFor = (item, parent) => {
    if (parent !== TOP)
      return parent;
    const savedParent = layout.saved.get(itemKey(item))?.parentId ?? null;
    return savedParent && !detached.has(itemKey(item)) && folderIds.has(savedParent) ? savedParent : null;
  };
  const result = [];
  for (const [parent, list] of lists(layout.items)) {
    if (!changedParents.has(parent))
      continue;
    const old = before.get(parent) ?? [];
    const oldKeys = new Set(old.map(itemKey));
    const kept = list.filter((item) => oldKeys.has(itemKey(item)));
    const keptInOrder = sameOrder(kept, old.filter((item) => kept.some((entry) => itemKey(entry) === itemKey(item))));
    const addedAtEnd = list.slice(kept.length).every((item) => !oldKeys.has(itemKey(item)));
    const savedHere = kept.every((item) => {
      const place = layout.saved.get(itemKey(item));
      return place ? place.parentId === parentFor(item, parent) : parent === TOP && item.type === "query";
    });
    if (keptInOrder && addedAtEnd && savedHere) {
      let next = Math.max(-1, ...kept.map((item) => layout.saved.get(itemKey(item))?.index ?? -1)) + 1;
      for (const item of list.slice(kept.length)) {
        result.push({ childId: item.id, childType: item.type, index: next++, parentId: parentFor(item, parent) });
      }
      continue;
    }
    list.forEach((item, index) => result.push({ childId: item.id, childType: item.type, index, parentId: parentFor(item, parent) }));
  }
  return result;
}
function layoutMatches(expected, actual, changedParents) {
  const want = lists(expected);
  const got = lists(actual);
  return [...changedParents].every((parent) => sameOrder(want.get(parent) ?? [], got.get(parent) ?? []));
}
function folderVersionRefusal(state, versionId, outcome = "Nothing was changed.") {
  const tail = outcome ? ` ${outcome}` : "";
  if (state.released) {
    return `Version ${versionId} is the released version of the app, so its query folders cannot change.${tail} Create or switch to a draft version and try again.`;
  }
  if (state.status !== "DRAFT") {
    const what = state.status === null ? "has no draft status" : `is saved (${state.status}), not a draft`;
    return `Version ${versionId} ${what}, so its query folders cannot change.${tail} Create a new version to make changes.`;
  }
  if (state.frozen) {
    const where = state.environment ? ` in the ${state.environment} environment` : "";
    return `Version ${versionId}${where} is read-only in ToolJet (the editor is frozen).${tail} Create a new version in development and try again.`;
  }
  return void 0;
}
var QueryFolderCapabilityError = class extends Error {
  kind;
  bare;
  constructor(kind, bare) {
    super(bare.replace(/(\)\.) /, "$1 Nothing was changed. "));
    this.kind = kind;
    this.bare = bare;
    this.name = "QueryFolderCapabilityError";
  }
};
function queryFolderError(err) {
  if (!(err instanceof ToolJetHttpError))
    return err;
  const tail = "Its queries stay ungrouped, and every other query tool works as before.";
  if (err.status === 404 && missingFolderRoute(err.method, err.detail)) {
    return new QueryFolderCapabilityError("version", `Query folders need ToolJet ${QUERY_FOLDERS_MIN_TOOLJET}, or a later release: this ToolJet server has no query-folder API (${err.method} answered 404). ${tail}`);
  }
  if (!FOLDER_METHODS.has(err.method))
    return err;
  if (err.status >= 500 && /not implemented/i.test(err.detail)) {
    return new QueryFolderCapabilityError("version", `Query folders need ToolJet ${QUERY_FOLDERS_MIN_TOOLJET}, or a later release: this ToolJet server has the query-folder routes without their implementation (${err.method} answered ${err.status}). ${tail}`);
  }
  if (err.status === 451) {
    return new QueryFolderCapabilityError("edition", `Query folders are not available on this ToolJet edition or plan (${err.method} answered 451). ${tail}`);
  }
  return err;
}
function isNameConflict(err) {
  return err instanceof ToolJetHttpError && err.status === 409 && /already exists|duplicate|unique/i.test(err.detail);
}
function definiteRejection(err) {
  return err instanceof QueryFolderCapabilityError || err instanceof ToolJetHttpError && err.status >= 400 && err.status < 500;
}
var FOLDER_METHODS = /* @__PURE__ */ new Set([
  "listQueryFolders",
  "createQueryFolder",
  "renameQueryFolder",
  "deleteQueryFolder",
  "reorderQueryFolderItems"
]);
function missingFolderRoute(method, detail) {
  if (/Cannot (GET|POST|PATCH|PUT|DELETE) \/api\/data-query-folders/i.test(detail))
    return true;
  if (!FOLDER_METHODS.has(method))
    return false;
  try {
    const body = JSON.parse(detail);
    return !(body && typeof body === "object" && "statusCode" in body);
  } catch {
    return true;
  }
}
var VERSION_NOTE = `Query folders need ToolJet ${QUERY_FOLDERS_MIN_TOOLJET} or later (Enterprise or Cloud for changes); an older or Community server gets a clear error and nothing changes.`;
var WRITE_NOTE = "Only a draft version that is not released can change: the version is read right before each write (pass app_id to skip looking the app up). ToolJet 4.0.11-lts and later also refuse it themselves; on earlier releases a version released in the moment between that read and the write is not caught.";
var appIdInput = external_exports.string().optional().describe("The version's app id (from get_app_summary). Optional: without it the app is looked up from the version.");
function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}
function sentence(error) {
  const text = errorText(error).trim();
  return /[.!?]$/.test(text) ? text : `${text}.`;
}
function checkIds(fields, notWritten) {
  const problems = Object.entries(fields).map(([field, value]) => idProblem(field, value)).filter(Boolean);
  if (problems.length)
    throw new Error(`${problems.join(" ")} ${notWritten}`);
}
async function readLayout(client, versionId) {
  const [raw, queries] = await Promise.allSettled([client.listQueryFolders(versionId), client.getQueries(versionId)]);
  if (raw.status === "rejected")
    throw queryFolderError(raw.reason);
  if (queries.status === "rejected")
    throw queries.reason;
  return buildLayout(raw.value, queries.value);
}
async function readFolders(client, versionId) {
  try {
    return buildLayout(await client.listQueryFolders(versionId), []);
  } catch (error) {
    throw queryFolderError(error);
  }
}
async function beforeWrite(read, notWritten) {
  try {
    return await read;
  } catch (error) {
    if (error instanceof QueryFolderCapabilityError)
      throw error;
    throw new Error(`${sentence(error)} ${notWritten}`);
  }
}
function bareText(error) {
  return error instanceof QueryFolderCapabilityError ? error.bare : errorText(error);
}
async function readBack(read, accepted) {
  try {
    return await read();
  } catch (error) {
    throw new Error(`${accepted}, but reading the folders back failed (${bareText(error)}). The change may have been saved: check with list_query_folders before trying again.`);
  }
}
async function folderWrite(write, notWritten, refusal) {
  try {
    await write();
    return void 0;
  } catch (error) {
    const mapped = queryFolderError(error);
    if (!definiteRejection(mapped))
      return mapped;
    if (mapped instanceof QueryFolderCapabilityError)
      throw mapped;
    throw new Error(refusal?.(mapped) ?? `${sentence(mapped)} ${notWritten}`);
  }
}
function uncertainWrite(operation, error) {
  return `${operation}: ToolJet's answer to the write failed (${bareText(error)})`;
}
async function versionState(client, versionId, appId, notWritten) {
  try {
    return await client.getVersionEditState(versionId, appId);
  } catch (error) {
    throw new Error(`Could not confirm that version ${versionId} is a draft that may change (${errorText(error)}). ${notWritten}`);
  }
}
function refuseUneditable(state, versionId, outcome) {
  const refusal = folderVersionRefusal(state, versionId, outcome);
  if (refusal)
    throw new Error(refusal);
}
function duplicateNames(layout, names) {
  const all = [...layoutFolders(layout.items), ...layout.unplaced];
  return [...new Set(names)].flatMap((name) => {
    const matches = all.filter((folder) => folder.name === name);
    return matches.length > 1 ? [`${matches.length} query folders are now named "${name}" (${matches.map(({ id }) => id).join(", ")}); rename all but one.`] : [];
  });
}
function listQueryFoldersTool(client) {
  return {
    name: "list_query_folders",
    title: "List Query Folders",
    strictInput: true,
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    description: `List an app version's query folders and which queries are in each, in the query panel's Custom order (as saved, before the panel sorts by name or type or filters a search). Returns {version_id, items, folder_count, query_count, top_level_query_count}: items is the top level, where queries with no saved place come first, then the folders and queries saved at the top level in their saved order, each {type:"folder", id, name, queries:[{type:"query", id, name}]} or {type:"query", id, name}. A position is the index in items, or in a folder's queries. A folder made through the API can hold a folder; the editor only nests one level. unplaced_folders lists folders the panel does not show (in_loop: saved inside each other), hidden_queries the queries saved in such a loop. Past 150 queries each folder shows query_count and its nested folders instead of its queries (compact:true); pass folder_id for one folder's queries. On Community Edition the list has no folders, only the queries. ` + VERSION_NOTE,
    inputSchema: {
      version_id: external_exports.string().describe("The app version whose queries to list."),
      folder_id: external_exports.string().optional().describe("Only this folder's contents: its id or exact name.")
    },
    async handler(args) {
      try {
        checkIds({ version_id: args.version_id }, "Nothing was read.");
        if (args.folder_id !== void 0 && !args.folder_id.trim()) {
          throw new Error("folder_id is empty: pass a query folder id or exact name, or leave it out to list every folder.");
        }
        const layout = await readLayout(client, args.version_id);
        if (args.folder_id === void 0)
          return ok(describeLayout(args.version_id, layout));
        return ok(describeFolder(args.version_id, layout, resolveFolder(layout, args.folder_id, args.version_id)));
      } catch (error) {
        return fail(error);
      }
    }
  };
}
function createQueryFoldersTool(client) {
  return {
    name: "create_query_folders",
    title: "Create Query Folders",
    strictInput: true,
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    description: "Create one or more query folders in an app version's query panel. Names are trimmed, use letters, digits and spaces (ToolJet's rule) and are unique per version: a name that already exists is returned with created:false instead of failing, so a retry is safe. New folders go to the top of the saved order, keeping the order of names among themselves (queries with no saved place still show first). Every folder is read back. Returns {version_id, folders:[{id, name, created}], warnings?}. Then place queries with move_queries, or pass folder_id per query to add_queries. " + WRITE_NOTE + " " + VERSION_NOTE,
    inputSchema: {
      version_id: external_exports.string().describe("The app version to add the folders to."),
      app_id: appIdInput,
      names: external_exports.array(external_exports.string()).min(1).max(20).describe("Folder names, in the order they should appear.")
    },
    async handler(args) {
      try {
        const appId = args.app_id?.trim() || void 0;
        checkIds({ version_id: args.version_id, app_id: appId }, "Nothing was created.");
        const names = args.names.map((name) => name.trim());
        const problems = names.map((name, index) => folderNameProblem(name) ?? (names.indexOf(name) !== index ? `Query folder name "${name}" is given twice.` : void 0)).filter(Boolean);
        if (problems.length)
          throw new Error(`${problems.join(" ")} Nothing was created.`);
        const layout = await beforeWrite(readFolders(client, args.version_id), "Nothing was created.");
        let state = await versionState(client, args.version_id, appId, "Nothing was created.");
        const folders = [...layoutFolders(layout.items), ...layout.unplaced];
        const ambiguous = names.map((name) => folders.filter((folder) => folder.name === name)).filter((matches) => matches.length > 1).map((matches) => `${matches.length} query folders are already named "${matches[0].name}" (${matches.map((folder) => folder.id).join(", ")}).`);
        if (ambiguous.length)
          throw new Error(`${ambiguous.join(" ")} Rename all but one first. Nothing was created.`);
        const existing = new Map(folders.map((folder) => [folder.name, folder.id]));
        const missing = names.filter((name) => !existing.has(name));
        const created = /* @__PURE__ */ new Map();
        const order = [...missing].reverse();
        for (const [step, name] of order.entries()) {
          const rest = order.slice(step + 1);
          if (step > 0) {
            try {
              state = await client.getVersionEditState(args.version_id, appId);
            } catch (error) {
              throw await createFailure(client, args.version_id, created, void 0, [name, ...rest], `Could not confirm that version ${args.version_id} is still a draft (${errorText(error)})`);
            }
          }
          const refusal = folderVersionRefusal(state, args.version_id, step ? "" : "Nothing was created.");
          if (refusal) {
            if (!step)
              throw new Error(refusal);
            throw await createFailure(client, args.version_id, created, void 0, [name, ...rest], refusal);
          }
          let folder;
          try {
            folder = await client.createQueryFolder(args.version_id, name);
          } catch (raw) {
            const error = queryFolderError(raw);
            if (isNameConflict(error)) {
              const now = await readFolders(client, args.version_id).catch(() => void 0);
              const match = now && [...layoutFolders(now.items), ...now.unplaced].filter((candidate) => candidate.name === name);
              if (match?.length === 1) {
                existing.set(name, match[0].id);
                continue;
              }
            }
            if (!created.size && definiteRejection(error)) {
              if (error instanceof QueryFolderCapabilityError)
                throw error;
              const skipped = rest.length ? ` Not attempted: ${rest.map((other) => `"${other}"`).join(", ")}.` : "";
              throw new Error(`${name}: ${sentence(error)}${skipped} Nothing was created.`);
            }
            throw await createFailure(client, args.version_id, created, { name, error }, rest);
          }
          created.set(name, folder.id);
        }
        const after = await readBack(() => readFolders(client, args.version_id), created.size ? `create_query_folders: ToolJet created ${[...created.keys()].map((name) => `"${name}"`).join(", ")}` : "create_query_folders: every folder already existed");
        const shown = new Set(layoutFolders(after.items).map(({ id }) => id));
        const all = new Map([...layoutFolders(after.items), ...after.unplaced].map((folder) => [folder.id, folder]));
        const outcome = names.map((name) => {
          const id = created.get(name) ?? existing.get(name);
          const now = all.get(id);
          return { id, name, created: created.has(name), now: now ? now.name === name ? "present" : `renamed to "${now.name}"` : "missing" };
        });
        const wrong = outcome.filter(({ now }) => now !== "present");
        if (wrong.length) {
          throw new Error(`create_query_folders: reading the folders back does not show every folder as expected (${wrong.map(({ id, name, now }) => `"${name}" (${id}) is ${now}`).join("; ")}). Each folder: ${JSON.stringify(outcome)}. Check with list_query_folders before creating again.`);
        }
        const warnings = [];
        for (const [name, id] of created) {
          if (!shown.has(id))
            warnings.push(`Folder "${name}" (${id}) has no place in the query panel; place it with move_queries {version_id, moves: [{folder_id, position}]}.`);
        }
        const top = after.items.map(({ id }) => id);
        const newIds = names.filter((name) => created.has(name)).map((name) => created.get(name));
        const readOrder = [...newIds].filter((id) => top.includes(id)).sort((a, b) => top.indexOf(a) - top.indexOf(b));
        if (readOrder.join() !== newIds.filter((id) => top.includes(id)).join()) {
          warnings.push("The new folders read back in a different order than given (another change may have landed at the same time); reorder them with move_queries if the order matters.");
        }
        warnings.push(...duplicateNames(after, created.keys()));
        return ok({
          version_id: args.version_id,
          folders: outcome.map(({ id, name, created: made }) => ({ id, name, created: made })),
          ...warnings.length ? { warnings } : {}
        });
      } catch (error) {
        return fail(error);
      }
    }
  };
}
async function createFailure(client, versionId, created, failed, unattempted, stopped) {
  let now;
  try {
    now = await readFolders(client, versionId);
  } catch {
    now = void 0;
  }
  const all = now ? [...layoutFolders(now.items), ...now.unplaced] : [];
  const skipped = unattempted.length ? ` Not attempted: ${unattempted.map((name) => `"${name}"`).join(", ")}.` : "";
  const completed = [...created].map(([name, id]) => ({
    id,
    name,
    confirmed: now ? all.some((folder) => folder.id === id && folder.name === name) : "unverified: the read-back failed"
  }));
  const failures = [];
  if (failed) {
    const definite = definiteRejection(failed.error);
    const seen = all.filter((folder) => folder.name === failed.name).map(({ id }) => id);
    const observed = seen.length ? ` A folder of that name now exists (${seen.join(", ")}), maybe made by someone else.` : "";
    const outcome = definite ? " ToolJet refused it." : " It may have been created: check with list_query_folders.";
    failures.push(`${failed.name}: ${bareText(failed.error)}.${outcome}${observed}`);
  }
  if (stopped)
    failures.push(`${stopped}.`);
  if (skipped)
    failures.push(skipped.trim());
  const cause = failed?.error ?? new Error(stopped);
  if (!created.size)
    return new Error(failed ? failures.join(" ") : `${failures.join(" ")} Nothing was created.`);
  return new PartialWriteError("createQueryFolders", completed, failures, cause);
}
var moveSchema = external_exports.object({
  query_id: external_exports.string().optional().describe("A query to move: its id or exact name."),
  folder_id: external_exports.string().optional().describe("Instead of query_id: a folder to reposition (id or exact name)."),
  to_folder_id: external_exports.string().optional().describe("The folder the query goes into: its id or exact name. Not for a folder."),
  to_top_level: external_exports.boolean().optional().describe("true moves the item out of its folder to the top level."),
  position: external_exports.number().int().min(0).optional().describe("0-based position in the destination; omitted or past the end means the end.")
}).strict();
function moveQueriesTool(client) {
  return {
    name: "move_queries",
    title: "Move Queries Between Query Folders",
    strictInput: true,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    description: "Move queries into a query folder, between folders, or back out to the top level, and reorder queries and folders in the query panel's saved (Custom) order. Each move names query_id (or folder_id, to reposition a folder), then to_folder_id (into that folder) or to_top_level:true (out of any folder), or neither to stay in the current folder or top level, and an optional 0-based position there (omitted, or past the end, means the end; to keep an item where it is, leave it out of moves). A folder in unplaced_folders is placed at the top level with {folder_id, position}, with what is saved in it. Moves apply in order, each seeing the ones before it. The tree is read again right before writing and the moves are planned on that read (refused if a name now means a different query or folder); only the positions that change are written, in one ToolJet transaction, then read back. Moving to the end of a list keeps every other saved position; a move to a set position rewrites that list's positions, so a change another editor makes to that list in the moment between the read and the write is overwritten. Only placement changes: no query is edited or run. Returns {changed, positions_written (when changed), replanned?, warnings?, changed_lists:[{folder_id (null for the top level), name, items}], folder_count, query_count, top_level_query_count}; changed:false when nothing moved. " + WRITE_NOTE + " " + VERSION_NOTE,
    inputSchema: {
      version_id: external_exports.string().describe("The app version whose queries to move."),
      app_id: appIdInput,
      moves: external_exports.array(moveSchema).min(1).max(200)
    },
    async handler(args) {
      try {
        const appId = args.app_id?.trim() || void 0;
        checkIds({ version_id: args.version_id, app_id: appId }, "Nothing was moved.");
        const problems = args.moves.map(moveShapeProblem).filter(Boolean);
        if (problems.length)
          throw new Error(`${problems.join(" ")} Nothing was moved.`);
        const plan = (layout) => {
          try {
            return applyMoves(layout, args.moves, args.version_id);
          } catch (error) {
            throw new Error(`${sentence(error)} Nothing was moved.`);
          }
        };
        const [first, firstState] = await layoutAndState(client, args.version_id, appId, "Nothing was moved.");
        const firstPlan = plan(first);
        if (!firstPlan.changedParents.size) {
          return ok({ changed: false, ...describeChangedLists(args.version_id, first, /* @__PURE__ */ new Set()) });
        }
        refuseUneditable(firstState, args.version_id, "Nothing was moved.");
        const [current, state] = await layoutAndState(client, args.version_id, appId, "Nothing was moved.");
        refuseUneditable(state, args.version_id, "Nothing was moved.");
        const replanned = !sameLayout(first, current);
        const final = replanned ? plan(current) : firstPlan;
        const retargeted = final.targets.findIndex((target, index) => target !== firstPlan.targets[index]);
        if (retargeted >= 0) {
          throw new Error(`moves[${retargeted}] names a different query, folder or destination than it did a moment ago (renamed or moved by someone else meanwhile). Nothing was moved. Read the panel with list_query_folders and pass ids.`);
        }
        const writes = reorderItems(final);
        if (!final.changedParents.size || !writes.length) {
          return ok({ changed: false, ...replanned ? { replanned } : {}, ...describeChangedLists(args.version_id, current, /* @__PURE__ */ new Set()) });
        }
        const uncertain = await folderWrite(() => client.reorderQueryFolderItems(writes), "Nothing was moved.");
        const after = await readBack(() => readLayout(client, args.version_id), uncertain ? uncertainWrite("move_queries", uncertain) : `move_queries: ToolJet accepted the move (${writes.length} positions)`);
        const saved = writes.every((write) => (after.saved.get(`${write.childType}:${write.childId}`)?.parentId ?? null) === write.parentId);
        if (!saved || !layoutMatches(final.layout.items, after.items, final.changedParents)) {
          const now = JSON.stringify(describeChangedLists(args.version_id, after, final.changedParents).changed_lists);
          throw new Error(uncertain ? `${uncertainWrite("move_queries", uncertain)}, and reading the folders back does not show the planned order, so the move may have been saved or not. Read it with list_query_folders before moving again. Now: ${now}` : "move_queries: ToolJet accepted the move but reading the folders back shows a different order (another change may have landed at the same time). Read it with list_query_folders before moving again. Now: " + now);
        }
        return ok({
          changed: true,
          positions_written: writes.length,
          ...replanned ? { replanned: true, note: "The query panel changed after the first read; the moves were planned on the newer one." } : {},
          ...uncertain ? { warnings: [`ToolJet's answer to the write failed (${bareText(uncertain)}), but reading back shows the move saved.`] } : {},
          ...describeChangedLists(args.version_id, after, final.changedParents)
        });
      } catch (error) {
        return fail(error);
      }
    }
  };
}
async function layoutAndState(client, versionId, appId, notWritten) {
  const [layout, state] = await Promise.allSettled([
    beforeWrite(readLayout(client, versionId), notWritten),
    versionState(client, versionId, appId, notWritten)
  ]);
  if (layout.status === "rejected" && layout.reason instanceof QueryFolderCapabilityError)
    throw layout.reason;
  if (state.status === "rejected")
    throw state.reason;
  if (layout.status === "rejected")
    throw layout.reason;
  return [layout.value, state.value];
}
function blankFolder(ref, notWritten) {
  if (!ref.trim())
    throw new Error(`folder_id is empty: pass a query folder id or exact name. ${notWritten}`);
}
function renameQueryFolderTool(client) {
  return {
    name: "rename_query_folder",
    title: "Rename Query Folder",
    strictInput: true,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    description: "Rename one query folder. The new name is trimmed, uses letters, digits and spaces and must not be taken by another folder of the version. Queries stay where they are. The name is read back. Returns {folder_id, old_name, name, renamed, warnings?}. " + WRITE_NOTE + " " + VERSION_NOTE,
    inputSchema: {
      version_id: external_exports.string().describe("The folder's app version."),
      app_id: appIdInput,
      folder_id: external_exports.string().describe("The folder: its id or exact name."),
      name: external_exports.string().describe("The new name.")
    },
    async handler(args) {
      try {
        const appId = args.app_id?.trim() || void 0;
        checkIds({ version_id: args.version_id, app_id: appId }, "Nothing was renamed.");
        blankFolder(args.folder_id, "Nothing was renamed.");
        const name = args.name.trim();
        const problem = folderNameProblem(name);
        if (problem)
          throw new Error(`${problem} Nothing was renamed.`);
        const layout = await beforeWrite(readFolders(client, args.version_id), "Nothing was renamed.");
        const state = await versionState(client, args.version_id, appId, "Nothing was renamed.");
        let folder;
        try {
          folder = resolveFolder(layout, args.folder_id, args.version_id);
        } catch (error) {
          throw new Error(`${sentence(error)} Nothing was renamed.`);
        }
        if (folder.name === name)
          return ok({ folder_id: folder.id, old_name: folder.name, name, renamed: false });
        const taken = [...layoutFolders(layout.items), ...layout.unplaced].find((candidate) => candidate.name === name);
        if (taken)
          throw new Error(`Another query folder is already named "${name}" (${taken.id}). Nothing was renamed.`);
        refuseUneditable(state, args.version_id, "Nothing was renamed.");
        const uncertain = await folderWrite(() => client.renameQueryFolder(folder.id, name), "Nothing was renamed.", (error) => isNameConflict(error) ? `Another query folder is already named "${name}". Nothing was renamed.` : void 0);
        const after = await readBack(() => readFolders(client, args.version_id), uncertain ? uncertainWrite("rename_query_folder", uncertain) : `rename_query_folder: ToolJet accepted renaming ${folder.id} to "${name}"`);
        const saved = [...layoutFolders(after.items), ...after.unplaced].find(({ id }) => id === folder.id);
        if (saved?.name !== name) {
          const now = saved ? `"${saved.name}"` : "missing";
          throw new Error(uncertain ? `${uncertainWrite("rename_query_folder", uncertain)}, and folder ${folder.id} reads back as ${now}, so the rename may have been saved or not. Check with list_query_folders before renaming again.` : `rename_query_folder: ToolJet accepted the rename but folder ${folder.id} reads back as ${now}. Check with list_query_folders before renaming again.`);
        }
        const warnings = [
          ...uncertain ? [`ToolJet's answer to the write failed (${bareText(uncertain)}), but reading back shows the rename saved.`] : [],
          ...duplicateNames(after, [name])
        ];
        return ok({ folder_id: folder.id, old_name: folder.name, name, renamed: true, ...warnings.length ? { warnings } : {} });
      } catch (error) {
        return fail(error);
      }
    }
  };
}
function deleteQueryFolderTool(client) {
  return {
    name: "delete_query_folder",
    title: "Delete Query Folder",
    strictInput: true,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    description: "Delete one query folder after the user approves; pass confirm:true. Only the folder goes: what it holds moves to the top level of the query panel, and no query is ever deleted (delete a query with delete_query). The deletion is read back. Returns {deleted, folder_id, name, queries_moved_to_top_level, folders_moved_to_top_level?, warnings?}: what the folder held at the read just before the delete and is at the top level after it (ToolJet does not return the set it moved). " + WRITE_NOTE + " " + VERSION_NOTE,
    inputSchema: {
      version_id: external_exports.string().describe("The folder's app version."),
      app_id: appIdInput,
      folder_id: external_exports.string().describe("The folder: its id or exact name."),
      confirm: external_exports.literal(true)
    },
    async handler(args) {
      try {
        const appId = args.app_id?.trim() || void 0;
        checkIds({ version_id: args.version_id, app_id: appId }, "Nothing was deleted.");
        blankFolder(args.folder_id, "Nothing was deleted.");
        const [layout, state] = await layoutAndState(client, args.version_id, appId, "Nothing was deleted.");
        let folder;
        try {
          folder = resolveFolder(layout, args.folder_id, args.version_id);
        } catch (error) {
          throw new Error(`${sentence(error)} Nothing was deleted.`);
        }
        refuseUneditable(state, args.version_id, "Nothing was deleted.");
        const children = savedChildren(layout, folder.id);
        const uncertain = await folderWrite(() => client.deleteQueryFolder(folder.id), "Nothing was deleted.");
        const after = await readBack(() => readLayout(client, args.version_id), uncertain ? uncertainWrite("delete_query_folder", uncertain) : `delete_query_folder: ToolJet accepted deleting folder ${folder.id}`);
        if ([...layoutFolders(after.items), ...after.unplaced, ...after.hidden].some((candidate) => candidate.id === folder.id)) {
          throw new Error(uncertain ? `${uncertainWrite("delete_query_folder", uncertain)}, and folder ${folder.id} still exists, so the delete may have been saved or not yet. Check with list_query_folders before deleting again.` : `delete_query_folder: ToolJet returned success but folder ${folder.id} still exists.`);
        }
        const names = new Map([...itemNames(layout), ...itemNames(after)]);
        const atTop = children.filter((child) => after.saved.get(itemKey(child))?.parentId === null);
        const describe = (type) => atTop.filter((child) => child.type === type).map(({ id }) => ({ id, name: names.get(`${type}:${id}`) }));
        const movedFolders = describe("folder");
        return ok({
          deleted: true,
          folder_id: folder.id,
          name: folder.name,
          queries_moved_to_top_level: describe("query"),
          ...movedFolders.length ? { folders_moved_to_top_level: movedFolders } : {},
          ...uncertain ? { warnings: [`ToolJet's answer to the delete failed (${bareText(uncertain)}), but reading back shows the folder gone.`] } : {}
        });
      } catch (error) {
        return fail(error);
      }
    }
  };
}
function itemNames(layout) {
  const all = [...layoutFolders(layout.items), ...layoutQueries(layout.items), ...layout.unplaced, ...layout.hidden];
  return new Map(all.map((item) => [itemKey(item), item.name]));
}
async function resolveQueryFolderIds(client, target, perQuery, batchDefault) {
  const refs = perQuery.map((ref) => ref ?? batchDefault);
  if (refs.every((ref) => ref === void 0))
    return refs;
  const blank = [
    ...perQuery.flatMap((ref, index) => ref !== void 0 && !ref.trim() ? [`queries[${index}].folder_id`] : []),
    ...batchDefault !== void 0 && !batchDefault.trim() && perQuery.some((ref) => ref === void 0) ? ["folder_id"] : []
  ];
  if (blank.length) {
    throw new Error(`${blank.join(", ")} is empty: pass a query folder id or exact name, or leave it out. No query was written.`);
  }
  const { versionId } = target;
  const notWritten = "No query was written.";
  const [read, state] = await Promise.allSettled([
    readFolders(client, versionId),
    versionState(client, versionId, target.appId?.trim() || void 0, notWritten)
  ]);
  if (read.status === "rejected" && read.reason instanceof QueryFolderCapabilityError) {
    throw new Error(`${read.reason.bare} ${notWritten}`);
  }
  if (state.status === "rejected")
    throw state.reason;
  refuseUneditable(state.value, versionId, notWritten);
  if (read.status === "rejected")
    throw new Error(`${sentence(read.reason)} ${notWritten}`);
  const layout = read.value;
  return refs.map((ref) => {
    if (ref === void 0)
      return void 0;
    let folder;
    try {
      folder = resolveFolder(layout, ref, versionId);
    } catch (error) {
      const advice = /is ambiguous/.test(errorText(error)) ? "" : " Create it with create_query_folders first.";
      throw new Error(`${sentence(error)}${advice} ${notWritten}`);
    }
    if (layout.unplaced.includes(folder)) {
      throw new Error(`Query folder "${folder.name}" (${folder.id}) has no place in the query panel, so a query saved in it would not show there. Place it with move_queries {version_id, moves: [{folder_id, position}]} first. ${notWritten}`);
    }
    return folder.id;
  });
}
async function queryPlacementWarnings(client, versionId, placed) {
  if (!placed.length)
    return [];
  let raw;
  try {
    raw = await client.listQueryFolders(versionId);
  } catch (error) {
    return [`Could not read the query folders back to confirm placement (${bareText(queryFolderError(error))}); check with list_query_folders.`];
  }
  const layout = buildLayout(raw, []);
  const shown = new Map(layoutFolders(layout.items).map((folder) => [folder.id, folder]));
  const exists = new Set(raw.folders.map(({ id }) => id));
  const parents = new Map(raw.folderMappings.filter((mapping) => mapping.childType === "query").map((mapping) => [canonicalId(mapping.childId), mapping.parentId ?? null]));
  return placed.flatMap(({ query_id, name, folder_id }) => {
    const parent = parents.get(canonicalId(query_id));
    if (parent === folder_id && shown.has(folder_id))
      return [];
    const observed = !exists.has(folder_id) ? `folder ${folder_id} no longer exists` : !shown.has(folder_id) ? `folder ${folder_id} has no place in the query panel` : parent === void 0 ? "it has no saved place (it shows first, at the top level)" : parent === null ? "it is at the top level" : `it is in folder ${parent}`;
    return [`Query "${name}" (${query_id}) was saved, but not in folder ${folder_id}: ${observed}. Place it with move_queries.`];
  });
}
export {
  resolveQueryFolderIds as a,
  createQueryFoldersTool as c,
  deleteQueryFolderTool as d,
  listQueryFoldersTool as l,
  moveQueriesTool as m,
  queryPlacementWarnings as q,
  renameQueryFolderTool as r
};
