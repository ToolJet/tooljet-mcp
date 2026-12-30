import { runpyReturnError } from './runpyReturn.js';
import { resolveWorkflowReference } from './workflowReference.js';
import { componentRef, indexComponentReferences } from './componentReferences.js';
import { assertAiDatasource, isSampleDatasource } from './datasourcePolicy.js';
import { componentLibraryChoices, resolveComponentLibrary, type ResolvedComponentLibrary } from './componentLibrary.js';
import { createAppVersionLifecycle } from './appVersionLifecycle.js';
import { createWorkflowClient, type WorkflowClient } from './workflowClient.js';
import { assertWorkflowQueryOptions, normalizeWorkflowQueryOptions, workflowMappingMatches } from './workflowQueryOptions.js';
import { TableQuotaError, tableQuotaError } from './tableQuotaError.js';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { assertPageIcon } from './pageIcons.js';
import type { Auth, Workspace, ViewerSession } from './auth.js';
import { branchIdFor, type Config } from './config.js';
import { APP_UUID, sameVersionId, VersionMismatchError, versionBranchMismatch, versionIdentityOf } from './versionIdentity.js';
import { isMisplacedStyleKey } from './lint.js';
import { packDefaultDefinition } from './packDefaults.js';
import { downgradeFlexForLibrary, libraryTypeOf, missingLibraryPins, toLibraryComponent } from './libraryPack.js';
import { assertPersistableQueryToggles } from './queryToggles.js';
import { normalizeToolJetDbSqlMode } from './toolJetDbSqlMode.js';
import { hasNonEmptyDefinition } from './strictEntry.js';
import { decodeComponentParent, encodeComponentParent, isPackContainerType, type ComponentSlotName } from './componentParent.js';
import { resolvePackSlot } from './packSlots.js';
import {
  appendedChildOrders,
  batchChildOrders,
  childOrderProperty,
  flexBodyParentId,
  isFlexContainerType,
  type FlexPageComponent,
} from './flexContainer.js';
import { ownIdColumnError, ownIdColumnWithoutPrimaryKey, tableCreationLevels, TOOLJET_DB_RESERVED_COLUMN_NAMES } from './tableValidation.js';
import { booleanBindingValue, isCanonicalStaticBooleanBinding, staticBooleanBinding } from './bindings.js';
import { invalidSeedTimestamps } from './seedTimestampValidation.js';
import { z } from 'zod';
import { isCodeModeApp } from './serverUserBindings.js';
import type { FolderReorderItem, FolderVersionState, QueryFoldersResponse } from './queryFolders.js';

export interface CreateAppResult {
  branch_id?: string;
  /** "code" for a Code mode app (React, built with the code_app_* tools); "visual" otherwise. */
  build_mode?: 'visual' | 'code';
  app_id: string;
  version_id: string;
  home_page_id: string;
  /** Backward-compatible alias for editor_url. */
  app_url: string;
  editor_url: string;
  viewer_url: string;
  datasources_url: string;
}

export interface AppVersionResult {
  app_id: string;
  version_id: string;
  version_name: string;
  status?: string;
  source_version_id?: string;
  current_environment_id?: string;
  description?: string | null;
}

export interface SwitchAppVersionResult {
  app_id: string;
  version_id: string;
  version_name: string;
  status?: string;
  current_environment_id?: string;
  selected: true;
}

export interface CreateAppVersionParams {
  appId: string;
  versionName: string;
  versionFromId: string;
  versionDescription?: string;
}

export interface ReleaseAppResult {
  app_id: string;
  version_id: string;
  released: true;
  current_version_id: string;
  current_environment_id?: string;
  published_for_release: boolean;
  promoted_to_environments: string[];
}

export interface Datasource {
  id: string;
  name: string;
  kind: string;
  settings_url: string;
}

export interface AppTheme {
  id: string;
  name: string;
  definition: Record<string, unknown>;
  isDefault?: boolean;
  isBasic?: boolean;
  isDisabled?: boolean;
  [key: string]: unknown;
}

export interface CreateAppThemeParams {
  name: string;
  definition: Record<string, unknown>;
  isDefault?: boolean;
}

export type AppPermissionResourceType = 'page' | 'query' | 'component';
export type AppPermissionAccessType = 'users' | 'groups';

export interface AppPermissionSubjects {
  users: Array<{ id: string; name?: string; email?: string }>;
  groups: Array<{ id: string; name?: string; count?: number }>;
}

export interface SetAppPermissionParams {
  appId: string;
  resourceType: AppPermissionResourceType;
  resourceId: string;
  accessType: AppPermissionAccessType;
  subjectIds: string[];
}

export type WorkspaceUserStatus = 'active' | 'archived' | 'invited';
export type WorkspaceUserRole = 'admin' | 'builder' | 'end-user';

export interface WorkspaceFolder {
  id: string;
  name: string;
  app_count: number;
}

export interface WorkspaceFoldersPage {
  folders: WorkspaceFolder[];
  meta: { total_count: number };
}

const workspaceFoldersResponse = z.object({
  folders: z.array(z.object({
    id: z.string().min(1),
    name: z.string(),
    folder_apps: z.array(z.object({ app_id: z.string().min(1) })),
  })),
});

// GET /api/data-query-folders (queryFolders.ts). Only the fields the tree needs; extra fields are ignored.
const queryFoldersResponse = z.object({
  folders: z.array(z.object({ id: z.string().min(1), name: z.string() }).loose()),
  folderMappings: z.array(z.object({
    parentId: z.string().nullable().optional(),
    childId: z.string().min(1),
    childType: z.string(),
    index: z.number(),
  }).loose()),
}).loose();

const workspaceAppsResponse = z.object({
  apps: z.array(z.object({ id: z.string().min(1) }).loose()),
  meta: z.object({ folder_count: z.number().int().nonnegative() }).loose(),
}).loose();

export interface WorkspaceUser {
  id: string;
  user_id?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  name?: string;
  role?: WorkspaceUserRole;
  status?: WorkspaceUserStatus;
  groups?: Array<{ id: string; name: string }>;
  user_metadata?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export const WORKSPACE_PERMISSION_KEYS = [
  'appCreate', 'appDelete', 'moduleCreate', 'moduleDelete', 'workflowCreate', 'workflowDelete',
  'folderCRUD', 'orgConstantCRUD', 'tjdbCRUD', 'dataSourceCreate', 'dataSourceDelete', 'appPromote', 'appRelease',
] as const;
export const WORKSPACE_ACCESS_KEYS = [
  'canEdit', 'canView', 'hideFromDashboard', 'canAccessDevelopment', 'canAccessStaging',
  'canAccessProduction', 'canAccessReleased', 'canConfigure', 'canUse',
] as const;
export type WorkspaceResourceType = 'app' | 'module' | 'workflow' | 'data_source';
export function workspaceAccessKeys(type: WorkspaceResourceType): readonly string[] {
  if (type === 'data_source') return ['canConfigure', 'canUse'];
  if (type === 'module') return ['canEdit', 'canView', 'hideFromDashboard'];
  if (type === 'workflow') return ['canEdit', 'canView'];
  return WORKSPACE_ACCESS_KEYS.filter(key => !['canConfigure', 'canUse'].includes(key));
}
export interface WorkspaceAccessRule {
  id?: string;
  read_only?: boolean;
  read_only_reason?: string;
  name: string;
  type: WorkspaceResourceType;
  is_all: boolean;
  actions: Record<string, boolean>;
  resources: Array<{ id: string; name: string; membership_id: string }>;
}

export interface WorkspaceGroup {
  id: string;
  name: string;
  type: 'default' | 'custom';
  disabled?: boolean;
  permissions?: Record<string, boolean>;
}

export interface WorkspaceGroupMember {
  group_user_id: string;
  user_id: string;
  email?: string;
  first_name?: string;
  last_name?: string;
}

export interface WorkspaceUsersPage {
  meta: { total_pages: number; total_count: number; current_page: number };
  users: WorkspaceUser[];
}

export interface InviteWorkspaceUserParams {
  email: string;
  role: WorkspaceUserRole;
  firstName?: string;
  lastName?: string;
  groupIds?: string[];
}

export interface UpdateWorkspaceUserParams {
  firstName?: string;
  lastName?: string;
  role?: WorkspaceUserRole;
  addGroupIds?: string[];
  userMetadata?: Record<string, unknown>;
}

export interface AppSettingsSnapshot {
  app_id: string;
  version_id: string;
  global_settings: Record<string, unknown>;
  page_settings: Record<string, unknown>;
}

export interface UpdateAppSettingsParams {
  appId: string;
  versionId: string;
  globalSettings?: Record<string, unknown>;
  pageSettings?: Record<string, unknown>;
  showViewerNavigation?: boolean;
}

export interface CreateQueryParams {
  versionId: string;
  dataSourceId: string;
  name: string;
  options: Record<string, unknown>;
  /** Query kind = the datasource's kind (tooljetdb/postgresql/runjs/servicenow/…). Resolved from the datasource if omitted. */
  kind?: string;
  /** Existing query folder id (ToolJet 3.20.146-lts / 3.21.23-beta and later): ToolJet saves the query at the top of it. */
  folderId?: string;
}

export interface CreateQueryResult {
  query_id: string;
  name: string;
  /** What the client changed in the options before sending them (a ToolJet DB SQL query's editor tab). */
  warnings?: string[];
}

/** Most dashboard pages an app lookup by version reads per app type (servers that ignore all=true page by 9). */
const APP_LOOKUP_PAGE_LIMIT = 50;

/** A multi-request batch persisted some items before an upstream failure. Callers must report
 * completed items and must not retry the whole batch or auto-delete user resources. */
export class PartialWriteError<T> extends Error {
  readonly completed: T[];
  readonly failures: string[];

  constructor(operation: string, completed: T[], failures: string[], cause?: unknown) {
    super(
      `ToolJet ${operation} partially failed. Persisted before failure: ${JSON.stringify(completed)}. ` +
        `Failed: ${failures.join(' | ')}. Persisted resources were not deleted automatically.`,
      { cause }
    );
    this.name = 'PartialWriteError';
    this.completed = completed;
    this.failures = failures;
  }
}

export function completedPartialWrites<T>(error: unknown): T[] {
  return error instanceof PartialWriteError ? error.completed as T[] : [];
}

export interface ComponentLayout {
  top?: number;
  left?: number;
  width?: number;
  height?: number;
  /** FlexContainer child only: fill the remaining main-axis width (ToolJet's default) or use widthPx. */
  fillWidth?: boolean;
  /** FlexContainer child only: fixed width in pixels, used when fillWidth is false. */
  widthPx?: number;
  /** FlexContainer row child only: share of the free width among fill children (default 1). */
  grow?: number;
  /** FlexContainer row child only: narrowest width before a wrapping row moves the child down. */
  minWidthPx?: number;
}

export interface CreateComponentParams {
  appId: string;
  versionId: string;
  pageId: string;
  /** Component name — REQUIRED by ToolJet (NOT NULL); a missing name returns 422 "name is required". */
  name: string;
  type: string;
  properties: Record<string, unknown>;
  styles?: Record<string, unknown>;
  validation?: Record<string, unknown>;
  others?: Record<string, unknown>;
  layout?: ComponentLayout;
  layouts?: { desktop?: ComponentLayout; mobile?: ComponentLayout };
}

export interface CreateComponentResult {
  component_id: string;
}

/** One component in a batch (no app/version/page — those are shared across the batch). */
export interface ComponentSpec {
  name: string;
  type: string;
  properties: Record<string, unknown>;
  /** Native styling (textSize, fontWeight, textColor, backgroundColor, …). Read by ToolJet's
   *  renderer from `definition.styles` — putting these under `properties` is silently ignored. */
  styles?: Record<string, unknown>;
  validation?: Record<string, unknown>;
  /** e.g. `{ showOnMobile: {...}, showOnDesktop: {...} }`. */
  others?: Record<string, unknown>;
  /** Convenience: one rectangle applied to both resolutions. */
  layout?: ComponentLayout;
  /** Explicit per-resolution layout; takes precedence over `layout` for the resolution it sets. */
  layouts?: { desktop?: ComponentLayout; mobile?: ComponentLayout };
  /** Create the component under this id instead of a new one: a page replace recreates a changed component under
   *  the id it had, so events and bindings that hold the id stay valid (pageReplaceInPlace.ts). */
  id?: string;
  /** Caller-stable reference; defaults to name when omitted. */
  clientRef?: string;
  /** Parent another component in the same batch by its clientRef, or name when it has no clientRef. */
  parentRef?: string;
  /** The parent's type when it is not in this batch: a pack widget stores even its body slot suffixed. */
  parentType?: string;
  /** Parent an already-existing component by its ToolJet component id. */
  parent?: string;
  /** Logical parent slot. ToolJet stores header/footer as suffixed parent ids; the client translates it. */
  slotName?: ComponentSlotName;
}


export interface CreateComponentsParams {
  appId: string;
  versionId: string;
  pageId: string;
  components: ComponentSpec[];
  /** The page's components as already read, used to append new children to an existing FlexContainer's
   *  childOrder. Read from ToolJet when omitted and a component targets an existing parent. */
  pageComponents?: FlexPageComponent[];
}

/** One query in a batch (versionId is shared across the batch). */
export interface QuerySpec {
  dataSourceId: string;
  name: string;
  options: Record<string, unknown>;
  kind?: string;
  /** Existing query folder id; see CreateQueryParams.folderId. */
  folderId?: string;
}

export interface CreateQueriesParams {
  versionId: string;
  queries: QuerySpec[];
  /** Called with each saved query and its index in `queries`, also for those saved before the batch failed. */
  onCreated?: (index: number, query: CreateQueryResult) => void;
}

/** A column when creating a ToolJet-DB table. */
export interface TableColumn {
  name: string;
  /** tjdb data type. Common: "character varying", "integer", "bigint", "double precision", "boolean", "timestamp with time zone", "jsonb", "serial". Friendly aliases (string/number/bool/…) are normalized. */
  type: string;
  primaryKey?: boolean;
  notNull?: boolean;
  unique?: boolean;
  /** Database default. False, 0, and empty strings are preserved. */
  defaultValue?: unknown;
  /** Type-specific ToolJet DB metadata, for example a timestamp timezone. */
  configurations?: Record<string, unknown>;
}

function assertAllowedToolJetDbColumnNames(operation: 'createTable' | 'addTableColumn', columns: TableColumn[]): void {
  const reserved = columns
    .map((column) => column.name)
    .filter((name) => TOOLJET_DB_RESERVED_COLUMN_NAMES.has(name.toLowerCase()));
  if (reserved.length) {
    throw new Error(
      `ToolJet ${operation} failed: reserved column name${reserved.length === 1 ? '' : 's'}: ${reserved.join(', ')}. ` +
        'Use a descriptive name such as step_action, result_comment, or item_condition.'
    );
  }
}

export type ForeignKeyAction = 'RESTRICT' | 'NO ACTION' | 'CASCADE' | 'SET NULL' | 'SET DEFAULT';

export interface TableForeignKey {
  columns: string[];
  referencedTable: string;
  referencedColumns: string[];
  onDelete?: ForeignKeyAction;
  onUpdate?: ForeignKeyAction;
}

export interface CreateTableParams {
  tableName: string;
  columns: TableColumn[];
  foreignKeys?: TableForeignKey[];
}

export interface CreateTableResult {
  table_id: string;
  table_name: string;
}

export interface CreateTablesParams {
  tables: CreateTableParams[];
}

/** Give every row the keys any row has, as null, for columns with no default (see insertRows). */
export function alignSeedRowKeys(schema: SchemaColumn[], rows: Record<string, unknown>[]): void {
  const noDefault = new Set(schema.filter((column) => column.defaultValue === undefined || column.defaultValue === null).map((column) => column.name));
  const keys = new Set(rows.flatMap((row) => Object.keys(row)));
  for (const key of keys) {
    if (!noDefault.has(key)) continue;
    for (const row of rows) if (!(key in row)) row[key] = null;
  }
}

/** The rows from `start` that share the first row's keys, up to `limit`, so they can go up as one list. */
export function sameKeysRun(rows: Record<string, unknown>[], start: number, limit: number): Record<string, unknown>[] {
  const keysOf = (row: Record<string, unknown>) => Object.keys(row).sort().join('\0');
  const keys = keysOf(rows[start]);
  let end = start + 1;
  while (end < rows.length && end - start < limit && keysOf(rows[end]) === keys) end++;
  return rows.slice(start, end);
}

export interface SchemaColumn {
  name: string;
  type: string;
  isPrimaryKey: boolean;
  isNotNull: boolean;
  isUnique: boolean;
  defaultValue?: unknown;
  configurations?: Record<string, unknown>;
  foreignKeys: TableForeignKey[];
}

export interface InsertRowsParams {
  tableName: string;
  rows: Array<Record<string, unknown>>;
}

export interface InsertRowsBatchParams {
  tables: InsertRowsParams[];
}

export interface InsertRowsBatchResult {
  table_name: string;
  processed_rows: number;
}

export interface CreatePageParams {
  appId: string;
  versionId: string;
  name: string;
  /** Exact Tabler export, e.g. "IconLayoutDashboard". ToolJet renders a generic fallback if omitted. */
  icon?: string;
  /** Hide the page from the auto-generated sidebar nav (still reachable via switch-page). For detail/sub-pages. */
  hidden?: boolean;
}

export interface CreatePageResult {
  page_id: string;
  name: string;
  index: number;
  icon?: string;
  hidden?: boolean;
}

export { sameVersionId, VersionMismatchError } from './versionIdentity.js';

export interface CreatePagesParams {
  appId: string;
  versionId: string;
  pages: Array<{ name: string; icon?: string; hidden?: boolean }>;
}

export interface UpdatePageSpec {
  pageId: string;
  name?: string;
  icon?: string;
  hidden?: boolean;
}

export interface DeletePageParams {
  appId: string;
  versionId: string;
  pageId: string;
  deleteAssociatedPages?: boolean;
}

export interface UpdatePagesParams {
  appId: string;
  versionId: string;
  updates?: UpdatePageSpec[];
  /** Complete ordered list of the app's current page ids. */
  order?: string[];
}

export interface UpdatePagesResult {
  updated_fields: number;
  reordered: boolean;
  pages: Array<{
    page_id: string;
    name?: string;
    handle?: string;
    icon?: string;
    hidden: boolean;
    index?: number;
  }>;
}

export interface AddTableColumnParams {
  tableName: string;
  column: TableColumn;
  foreignKeys?: TableForeignKey[];
}

export interface InvokeDatasourceMethodParams {
  dataSourceId: string;
  method: string;
  environmentId?: string;
  args?: Record<string, unknown>;
}

/** A saved datasource's stored connection configuration, as ToolJet holds it for one environment.
 *
 *  `options` values carry `credential_id` references for secrets rather than plaintext — ToolJet
 *  dereferences them server-side. Nothing here is ever shown to the model. */
export interface DatasourceConnectionDetails {
  kind: string;
  /** Present only for marketplace plugins; core datasources have none and must omit it. */
  pluginId?: string;
  options: Record<string, unknown>;
}

export interface TestDatasourceConnectionParams {
  dataSourceId: string;
  kind: string;
  pluginId?: string;
  options: Record<string, unknown>;
  environmentId?: string;
}

/** ToolJet's own test-connection verdict. Unsupported plugins preserve the existing `failed`
 *  status for compatibility and add a structured `category`. */
export interface ConnectionTestResult {
  status: string;
  category?: string;
  supported?: boolean;
  message?: string;
  [key: string]: unknown;
}

export type EventSourceType = 'component' | 'data_query' | 'page' | 'table_column' | 'table_action';

/** One event handler: a trigger on a component, query, page, or component sub-element + an action. */
export interface EventSpec {
  /** The component, data query, or page id the event is attached to. Table sub-elements use the Table id. */
  sourceId: string;
  /** Source kind. Modern Table row buttons use table_column; table_action is legacy/deprecated. */
  sourceType: EventSourceType;
  /** Sub-element reference: Table Button columns use `<column key or name>::<button id>`; Navigation onClick uses a non-group menu item id. */
  ref?: string;
  /** The trigger event id, e.g. onClick, onDataQuerySuccess, onDataQueryFailure, onPageLoad. */
  trigger: string;
  /** The action: { actionId, ...params }, e.g. { actionId: 'run-query', queryId, queryName }. */
  action: Record<string, unknown>;
  /** Optional readable event name. A deterministic name is generated when omitted. */
  name?: string;
}

export interface CreateEventsParams {
  appId: string;
  versionId: string;
  events: EventSpec[];
  /** Persisted events from a fresh app summary, used to append deterministic indices. */
  existingEvents: AppSummary['events'];
}

/** Compact projection of one placed component — actual bound values only, no widget schema. */
export interface ComponentSummary {
  id: string;
  name?: string;
  type?: string;
  layouts?: unknown;
  /** Bound property values, e.g. { text: { value: 'Hello' } }. */
  properties?: Record<string, unknown>;
  styles?: Record<string, unknown>;
  /** Actual native input validation, not the widget's editor schema. */
  validation?: Record<string, unknown>;
  others?: Record<string, unknown>;
  parent?: string;
  /** Present for persisted header/footer children. Body children use the plain parent id. */
  slot_name?: ComponentSlotName;
}

/** Compact projection of a whole app — what an authoring agent needs, without the ~10× schema bloat
 *  that the raw GET /api/apps/:id carries (each component embeds its full widget property schema). */
export interface AppSummary {
  build_mode?: 'code' | 'visual';
  app_id: string;
  name?: string;
  version_id?: string;
  /** ToolJet's should_freeze_editor: a promoted (or git-locked) version, where writes are refused. */
  editor_frozen?: boolean;
  /** The page this version opens on. Not always named Home, and ToolJet checks it only on its default draft. */
  home_page_id?: string;
  /** The git branch the version belongs to, when ToolJet reports it. */
  branch_id?: string;
  /** "version" for a default-branch version, "branch" for a feature-branch one. */
  version_type?: string;
  /** A git placeholder version ToolJet has not loaded yet. */
  is_stub?: boolean;
  /** The editing version's environment (development, staging, production). */
  environment?: string;
  /** The library the app is built in (ToolJet UI 1.0 or 2.0): its saved setting, else inferred from its widgets. */
  component_library?: ResolvedComponentLibrary;
  component_libraries?: ReturnType<typeof componentLibraryChoices>;
  pages: Array<{
    id: string;
    name?: string;
    handle?: string;
    icon?: string;
    hidden?: boolean;
    index?: number;
    is_page_group?: boolean;
    page_group_id?: string;
    components: ComponentSummary[];
  }>;
  queries: Array<{ id: string; name?: string; kind?: string; data_source_id?: string; options?: unknown }>;
  events: Array<{ id: string; name?: string; sourceId?: string; target?: string; event?: unknown; index?: number }>;
}

export interface QuerySummary {
  id: string;
  name?: string;
  kind?: string;
  data_source_id?: string;
  datasource_settings_url?: string;
  options?: unknown;
}

/* There is deliberately no setAppPublic here. Publishing an app makes it world-readable, and nothing
   this server does is worth that: the render audit used to flip it to reach a private page and flip it
   back, which left the app public whenever the restore failed — a best-effort call with nobody watching.
   An app's visibility belongs to its owner, changed by them, in the product. Do not add it back. */
export interface ToolJetClient {
  branchId?: string;
  appVersions: ReturnType<typeof createAppVersionLifecycle>;
  workflows: WorkflowClient;
  assertWorkflowQueryTarget(options: Record<string, unknown>, consumerVersionId?: string): Promise<void>;
  listWorkspaces(): Promise<Workspace[]>;
  useWorkspace(workspaceId: string): Promise<Workspace>;
  listWorkspaceApps(params?: { page?: number; searchText?: string; folderId?: string }): Promise<Record<string, unknown>>;
  listWorkspaceFolders(params?: { searchText?: string }): Promise<WorkspaceFoldersPage>;
  listWorkspaceUsers(params?: {
    page?: number;
    searchText?: string;
    status?: WorkspaceUserStatus;
  }): Promise<WorkspaceUsersPage>;
  listWorkspaceGroups(): Promise<WorkspaceGroup[]>;
  getWorkspaceGroup(groupId: string): Promise<WorkspaceGroup>;
  listWorkspaceGroupMembers(groupId: string): Promise<WorkspaceGroupMember[]>;
  createWorkspaceGroup(name: string): Promise<WorkspaceGroup>;
  renameWorkspaceGroup(groupId: string, name: string): Promise<void>;
  deleteWorkspaceGroup(groupId: string): Promise<void>;
  removeWorkspaceGroupMember(groupUserId: string): Promise<void>;
  updateWorkspaceGroupPermissions(groupId: string, permissions: Record<string, boolean>, allowRoleChange?: boolean): Promise<void>;
  duplicateWorkspaceGroup(groupId: string, options: Record<string, boolean>): Promise<WorkspaceGroup>;
  listWorkspaceGroupAccess(groupId: string): Promise<WorkspaceAccessRule[]>;
  listWorkspaceGroupResources(type: WorkspaceResourceType): Promise<Array<{ id: string; name: string }>>;
  writeWorkspaceGroupAccess(method: 'POST' | 'PUT' | 'DELETE', groupId: string, type: WorkspaceResourceType,
    ruleId?: string, body?: Record<string, unknown>): Promise<void>;
  inviteWorkspaceUser(params: InviteWorkspaceUserParams): Promise<void>;
  updateWorkspaceUser(organizationUserId: string, params: UpdateWorkspaceUserParams): Promise<{ user: WorkspaceUser; updated: boolean }>;
  setWorkspaceUserArchived(organizationUserId: string, archived: boolean): Promise<void>;
  createApp(name: string, options?: { buildMode?: 'visual' | 'code' }): Promise<CreateAppResult>;
  listWorkspaceBranches(): Promise<Record<string, unknown>>;
  createAppVersion(params: CreateAppVersionParams): Promise<AppVersionResult>;
  switchAppVersion(appId: string, versionId: string): Promise<SwitchAppVersionResult>;
  releaseApp(appId: string, versionId: string): Promise<ReleaseAppResult>;
  renameApp(appId: string, versionId: string, name: string): Promise<void>;
  getQueryAppSummary(versionId: string, appId?: string): Promise<AppSummary>;
  codeAppsRefuseScripts(): Promise<boolean>;
  getApp(appId: string): Promise<any>;
  /**
   * What ToolJet's Code source API lets the caller do with the app's code (its own answer, public apps included): read
   * for editors and for builders who can view the app, write for editors. Both false for an end user or no access.
   */
  codeSourceAccess(appId: string, versionId: string): Promise<{ read: boolean; write: boolean }>;
  appTestsInPlan(appId: string, versionId: string): Promise<boolean>;
  /** The app version's stored Code mode source files, or null when it has none (a visual app, or no Code mode here). */
  codeSourceFiles?(appId: string, versionId: string): Promise<Array<{ path: string; content: string }> | null>;
  getAppSummary(appId: string, versionId?: string): Promise<AppSummary>;
  listAppPermissionSubjects(appId: string): Promise<AppPermissionSubjects>;
  /** The workspace's license features (GET /api/license/access): serverSideGlobalResolve, appPermissionQuery, ... */
  getLicenseFeatureAccess(): Promise<Record<string, unknown>>;
  getAppPermission(
    appId: string,
    resourceType: AppPermissionResourceType,
    resourceId: string
  ): Promise<Array<Record<string, unknown>>>;
  setAppPermission(params: SetAppPermissionParams): Promise<Array<Record<string, unknown>>>;
  clearAppPermission(
    appId: string,
    resourceType: AppPermissionResourceType,
    resourceId: string
  ): Promise<void>;
  getAppSettings(appId: string, versionId: string): Promise<AppSettingsSnapshot>;
  listAppThemes(): Promise<AppTheme[]>;
  createAppTheme(params: CreateAppThemeParams): Promise<AppTheme>;
  setDefaultAppTheme(themeId: string, isDefault: boolean): Promise<void>;
  updateAppThemeDefinition(themeId: string, definition: Record<string, unknown>): Promise<void>;
  renameAppTheme(themeId: string, name: string): Promise<void>;
  deleteAppTheme(themeId: string): Promise<void>;
  updateAppSettings(params: UpdateAppSettingsParams): Promise<void>;
  getComponent(appId: string, componentId: string): Promise<ComponentSummary & { page_id: string }>;
  createPage(params: CreatePageParams): Promise<CreatePageResult>;
  createPages(params: CreatePagesParams): Promise<CreatePageResult[]>;
  updatePages(params: UpdatePagesParams): Promise<UpdatePagesResult>;
  deletePage(params: DeletePageParams): Promise<{ deleted: boolean }>;
  createEvents(params: CreateEventsParams): Promise<{ created: number }>;
  getDevelopmentEnvironmentId(): Promise<string>;
  listDatasources(versionId: string): Promise<Datasource[]>;
  listTables(): Promise<Array<{ id: string; table_name: string }>>;
  createTable(params: CreateTableParams): Promise<CreateTableResult>;
  createTables(params: CreateTablesParams): Promise<CreateTableResult[]>;
  addTableColumn(params: AddTableColumnParams): Promise<{ added: boolean }>;
  dropTableColumn(params: { tableName: string; columnName: string }): Promise<{ dropped: boolean }>;
  dropTable(params: { tableName: string }): Promise<{ dropped: boolean }>;
  getTableSchema(tableName: string): Promise<SchemaColumn[]>;
  insertRows(params: InsertRowsParams): Promise<{ processed_rows: number }>;
  insertRowsBatch(params: InsertRowsBatchParams): Promise<InsertRowsBatchResult[]>;
  createQuery(params: CreateQueryParams): Promise<CreateQueryResult>;
  createQueries(params: CreateQueriesParams): Promise<CreateQueryResult[]>;
  createComponent(params: CreateComponentParams): Promise<CreateComponentResult>;
  createComponents(params: CreateComponentsParams): Promise<Array<CreateComponentResult & { name: string }>>;
  updateComponents(params: UpdateComponentsParams): Promise<{ updated: number }>;
  deleteComponents(params: DeleteComponentsParams): Promise<{ deleted: number }>;
  /** The workspace's custom-component libraries with their latest manifests (component packs, packCatalog.ts). */
  listComponentLibraries(): Promise<import('./packCatalog.js').InstalledLibrary[]>;
  /** The packs this ToolJet ships (GET /api/builtin-packs) with their manifests; null when the server has no
   *  builtin-packs module (it then serves packs as custom-component libraries). */
  listBuiltinPacks(): Promise<Array<{
    info: import('./packCatalog.js').BuiltinPackInfo;
    manifest: import('./packCatalog.js').InstalledLibrary['manifest'];
  }> | null>;
  updateLayouts(params: UpdateLayoutsParams): Promise<{ updated: number }>;
  /** warnings: what was changed on the way, such as a ToolJet DB SQL query's editor mode. */
  updateQuery(params: UpdateQueryParams): Promise<{ query_id: string; warnings?: string[] }>;
  updateQueryDatasource(params: { queryId: string; versionId: string; dataSourceId: string }): Promise<void>;
  deleteQuery(params: { queryId: string; versionId: string }): Promise<{ deleted: boolean }>;
  getQueries(versionId: string): Promise<QuerySummary[]>;
  getQuery(queryId: string, versionId: string): Promise<QuerySummary>;
  /** The version's query folders and their mappings (GET /api/data-query-folders); see queryFolders.ts. */
  listQueryFolders(versionId: string): Promise<QueryFoldersResponse>;
  /** Whether a version may change, from one GET of it (the folder writes check before writing). */
  getVersionEditState(versionId: string, appId?: string): Promise<FolderVersionState>;
  createQueryFolder(versionId: string, name: string): Promise<{ id: string; name: string }>;
  renameQueryFolder(folderId: string, name: string): Promise<void>;
  /** Deletes the folder only: ToolJet moves its queries to the top level (mode folder_only), never deletes them. */
  deleteQueryFolder(folderId: string): Promise<void>;
  /** Writes exact positions in one ToolJet transaction (PATCH /api/data-query-folders/batch-reorder). */
  reorderQueryFolderItems(items: FolderReorderItem[]): Promise<void>;
  runQuery(params: { queryId: string; versionId: string; environmentId?: string; resolvedOptions?: Record<string, unknown> }): Promise<RunQueryResult>;
  assertDatasourceAllowed(dataSourceId: string, versionId?: string, environmentId?: string): Promise<void>;
  invokeDatasourceMethod(params: InvokeDatasourceMethodParams): Promise<RunQueryResult>;
  getDatasourceConnectionDetails(dataSourceId: string, environmentId?: string): Promise<DatasourceConnectionDetails>;
  /** A workspace datasource's kind without a version: the identity already listed, else its own record. */
  datasourceKind?(dataSourceId: string): Promise<string | undefined>;
  getPluginSpec(pluginKind: string, specName: string): Promise<string>;
  /** Which ToolJet server and workspace this client reads plugin specs from, for a cache shared across clients.
   *  Undefined when it cannot be established; such a client's specs are not cached. */
  specCacheScope?(): Promise<string | undefined>;
  testDatasourceConnection(params: TestDatasourceConnectionParams): Promise<ConnectionTestResult>;
  listEvents(params: { appId: string; versionId: string; sourceId?: string }): Promise<EventSummary[]>;
  updateEvents(params: UpdateEventsParams): Promise<{ updated: number }>;
  deleteEvent(params: { appId: string; versionId: string; eventId: string }): Promise<{ deleted: boolean }>;
  /** Whether a ToolJet DB table has at least one row; undefined when it cannot be read. */
  hasRows?(tableId: string): Promise<boolean | undefined>;
  /** Whether the instance has a Google Maps API key in its public config (the Map component needs it); undefined when unknown. */
  hasGoogleMapsKey?(): Promise<boolean | undefined>;
  /** The builder's session token, for the render audit's browser. */
  viewerSession?(appId?: string): Promise<ViewerSession | undefined>;
  /** OAuth viewer credentials are pinned to the configured deployment, never a tool-supplied origin. */
  browserRenderOrigin?: string;
  renderAuditGrant?: string;
  /** The name of the version being edited (the preview's version= parameter). */
  editingVersionName?(appId: string): Promise<string | undefined>;
}

/** A single component definition-or-rename update. Set EITHER `definition` (property/style edits,
 *  deep-merged; array values like Table columns / DropdownV2 options are REPLACED) OR name/parent — not
 *  both in one entry (ToolJet applies only one path). */
export interface UpdateComponentSpec {
  componentId: string;
  definition?: {
    properties?: Record<string, unknown>;
    styles?: Record<string, unknown>;
    validation?: Record<string, unknown>;
    general?: Record<string, unknown>;
    general_styles?: Record<string, unknown>;
    others?: Record<string, unknown>;
  };
  name?: string;
  parent?: string;
  slotName?: ComponentSlotName;
  /** The new parent's type: a pack widget's slots, body included, are suffixed (componentParent.ts). */
  parentType?: string;
}
export interface UpdateComponentsParams {
  appId: string;
  versionId: string;
  pageId: string;
  updates: UpdateComponentSpec[];
}
export interface DeleteComponentsParams {
  appId: string;
  versionId: string;
  pageId: string;
  componentIds: string[];
}
export interface UpdateLayoutsParams {
  appId: string;
  versionId: string;
  pageId: string;
  layouts: Array<{
    componentId: string;
    desktop?: ComponentLayout;
    mobile?: ComponentLayout;
    parent?: string;
    slotName?: ComponentSlotName;
    /** The new parent's type: a pack widget's slots, body included, are suffixed (componentParent.ts). */
    parentType?: string;
  }>;
}
export interface UpdateQueryParams {
  queryId: string;
  versionId: string;
  /** REPLACES the stored options wholesale — send the full options object, not a partial. */
  options: Record<string, unknown>;
  name?: string;
}
/** Run/preview result — `status` is 'ok' or 'failed' (HTTP is 200 either way); rows under `data`. */
export interface RunQueryResult {
  status: string;
  /** Structured by ToolJet's plugin boundary; never inferred from human-readable error text. */
  category?:
    | 'authentication'
    | 'connection'
    | 'schema_name'
    | 'timeout'
    | 'rate_limit'
    | 'transient'
    | 'query'
    | 'unknown';
  data?: unknown;
  message?: string;
  [k: string]: unknown;
}
export interface EventSummary {
  id: string;
  name?: string;
  index?: number;
  event?: unknown;
  sourceId?: string;
  target?: string;
}
export interface UpdateEventsParams {
  appId: string;
  versionId: string;
  /** For 'update': name + event required (name becomes null if omitted). For 'reorder': index used. */
  events: Array<{ eventId: string; name?: string; event?: Record<string, unknown>; index?: number }>;
  updateType?: 'update' | 'reorder';
}

/** An HTML error page (Cloudflare's 524 "A timeout occurred", an nginx 502) says nothing useful past
 *  its title, and a production build once carried 12 KB of Cloudflare markup into the model's context
 *  for every failed seed row. Keep the title, drop the markup, and cap plain bodies too. */
export function condenseErrorBody(detail: string, limit = 600): string {
  const text = String(detail ?? '');
  if (/<!doctype html|<html[\s>]/i.test(text)) {
    const title = /<title>([^<]*)<\/title>/i.exec(text)?.[1]?.trim();
    return `${title || 'HTML error page'} (HTML error page from the proxy, markup omitted)`;
  }
  return text.length > limit ? `${text.slice(0, limit)} …[${text.length - limit} more chars]` : text;
}

export class ReleaseScanTimeout extends Error {
  constructor(public readonly environment: string) {
    super(`The version was saved in ${environment}. The release stopped while waiting for the security scan. Once the Security panel shows it passed, retry the release with this saved version.`);
  }
}

export class ToolJetHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly method: string,
    public readonly detail: string
  ) {
    super(`ToolJet ${method} failed (${status}): ${condenseErrorBody(detail)}`);
    this.name = 'ToolJetHttpError';
  }
}

function isPageHidden(page: any): boolean {
  return booleanBindingValue(page?.hidden?.value) === true;
}

function pageHiddenNeedsUpdate(page: any, expected: boolean): boolean {
  if (page?.hidden === undefined || page?.hidden === null) return expected;
  return booleanBindingValue(page.hidden?.value) !== expected ||
    !isCanonicalStaticBooleanBinding(page.hidden, expected);
}

async function assertOk(res: Response, method: string): Promise<void> {
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    if (method === 'createTable' && res.status === 451) throw new TableQuotaError();
    throw new ToolJetHttpError(res.status, method, detail);
  }
}

// Friendly aliases → tjdb data types, so callers can say "string"/"number"/"bool".
export const TYPE_ALIASES: Record<string, string> = {
  string: 'character varying',
  text: 'character varying',
  varchar: 'character varying',
  int: 'integer',
  integer: 'integer',
  number: 'double precision',
  float: 'double precision',
  decimal: 'double precision',
  double: 'double precision',
  bigint: 'bigint',
  bool: 'boolean',
  boolean: 'boolean',
  timestamp: 'timestamp with time zone',
  datetime: 'timestamp with time zone',
  date: 'timestamp with time zone',
  json: 'jsonb',
  jsonb: 'jsonb',
  serial: 'serial',
};
export const normalizeType = (t: string): string => TYPE_ALIASES[t.trim().toLowerCase()] ?? t.trim().toLowerCase();
/** The data types ToolJet DB's create-table API accepts (server `TJDB` enum); anything else is a 400. */
export const TOOLJET_DB_DATA_TYPES = new Set([
  'character varying', 'integer', 'bigint', 'serial', 'double precision', 'boolean', 'timestamp with time zone', 'jsonb',
]);

/**
 * A boolean column's true/false default goes as "true"/"false". ToolJet DB answers a JSON boolean default with a 500
 * since its sanitize-html 2.18 upgrade, and older servers silently stored true as false. The string works on both.
 */
function columnDefaultDto(dataType: string, defaultValue: unknown): unknown {
  return dataType === 'boolean' && typeof defaultValue === 'boolean' ? String(defaultValue) : defaultValue;
}

function tableColumnDto(column: TableColumn): Record<string, unknown> {
  const dataType = normalizeType(column.type);
  return {
    column_name: column.name,
    data_type: dataType,
    constraints_type: {
      is_not_null: !!column.notNull || !!column.primaryKey,
      is_primary_key: !!column.primaryKey,
      is_unique: !!column.unique || !!column.primaryKey,
    },
    ...(column.defaultValue !== undefined ? { column_default: columnDefaultDto(dataType, column.defaultValue) } : {}),
    ...(column.configurations ? { configurations: column.configurations } : {}),
  };
}

function tableForeignKeyDto(foreignKey: TableForeignKey): Record<string, unknown> {
  return {
    column_names: foreignKey.columns,
    referenced_table_name: foreignKey.referencedTable,
    referenced_column_names: foreignKey.referencedColumns,
    ...(foreignKey.onDelete ? { on_delete: foreignKey.onDelete } : {}),
    ...(foreignKey.onUpdate ? { on_update: foreignKey.onUpdate } : {}),
  };
}

export function createClient(auth: Auth, config: Config): ToolJetClient {
  let developmentEnvironmentIdPromise: Promise<string> | undefined;
  const datasourceManagementUrl = (workspaceSlug: string, datasourceId?: string) =>
    `${config.appUrl}/${encodeURIComponent(workspaceSlug)}/data-sources` +
    (datasourceId ? `/${encodeURIComponent(datasourceId)}` : '');

  async function getWorkspaceFolders() {
    const res = await auth.authedFetch('/api/folder-apps?type=front-end');
    await assertOk(res, 'listWorkspaceFolders');
    const parsed = workspaceFoldersResponse.safeParse(await res.json());
    if (!parsed.success) throw new Error('Unexpected workspace folders response.');
    // The backend filters folder_apps through the current user's app permissions.
    // Keep the membership index internal; do not return raw folder/entity metadata.
    return parsed.data.folders.map(folder => {
      const appIds = new Set(folder.folder_apps.map(membership => membership.app_id));
      return { summary: { id: folder.id, name: folder.name, app_count: appIds.size }, appIds };
    });
  }

  async function listWorkspaceFolders(params: { searchText?: string } = {}): Promise<WorkspaceFoldersPage> {
    const search = params.searchText?.trim().toLowerCase() ?? '';
    // The API's searchKey filters APP names, so folder-name search belongs here.
    const folders = (await getWorkspaceFolders())
      .map(folder => folder.summary)
      .filter(folder => folder.name.toLowerCase().includes(search));
    return { folders, meta: { total_count: folders.length } };
  }

  async function listWorkspaceApps(
    params: { page?: number; searchText?: string; folderId?: string } = {}
  ): Promise<Record<string, unknown>> {
    const folders = await getWorkspaceFolders();
    const selectedFolder = folders.find(folder => folder.summary.id === params.folderId);
    // Resolve only against the current workspace, before sending a folder ID to /apps.
    if (params.folderId !== undefined && !selectedFolder) {
      throw new Error('Folder not found or not accessible in the current workspace. Use list_workspace_folders to find an accessible folder_id.');
    }
    const query = new URLSearchParams({ page: String(params.page ?? 1), type: 'front-end' });
    if (params.searchText) query.set('searchKey', params.searchText);
    if (params.folderId) query.set('folder', params.folderId);
    const res = await auth.authedFetch(`/api/apps?${query}`);
    await assertOk(res, 'listWorkspaceApps');
    const parsed = workspaceAppsResponse.safeParse(await res.json());
    if (!parsed.success) throw new Error('Unexpected workspace apps response.');
    const data = parsed.data;
    const { folder_count: folderAppCount, ...meta } = data.meta;
    return {
      ...data,
      apps: data.apps.map(app => ({
        ...app,
        folders: folders.filter(folder => folder.appIds.has(app.id))
          .map(({ summary: { id, name } }) => ({ id, name })),
      })),
      folder: selectedFolder?.summary ?? null,
      meta: {
        ...meta,
        folder_app_count: selectedFolder ? folderAppCount : null,
        workspace_folder_count: folders.length,
      },
    };
  }

  async function listWorkspaceUsers(
    params: { page?: number; searchText?: string; status?: WorkspaceUserStatus } = {}
  ): Promise<WorkspaceUsersPage> {
    const query = new URLSearchParams({ page: String(params.page ?? 1) });
    if (params.searchText) query.set('searchText', params.searchText);
    if (params.status) query.set('status', params.status);
    const res = await auth.authedFetch(`/api/organization-users?${query}`);
    await assertOk(res, 'listWorkspaceUsers');
    const data = await res.json();
    if (!Array.isArray(data?.users) || !Number.isInteger(data?.meta?.total_pages) || data.meta.total_pages < 0) {
      throw new Error('Unexpected workspace users response.');
    }
    // The API also returns invitation/account-setup tokens. Never send those credentials to a model.
    const fields = ['id', 'user_id', 'email', 'first_name', 'last_name', 'name', 'status', 'groups', 'user_metadata'];
    return { meta: data.meta, users: data.users.map((user: WorkspaceUser) => {
      if (!user || typeof user.id !== 'string') throw new Error('Unexpected workspace user response.');
      const result = Object.fromEntries(fields.filter(key => Object.hasOwn(user, key)).map(key => [key, user[key]])) as WorkspaceUser;
      // The API's legacy role column stays "all-users" even after a role change.
      // Default-group membership is the authoritative role, as in the ToolJet UI.
      const roles = user.role_group;
      if (Array.isArray(roles) && roles.length === 1 && ['admin', 'builder', 'end-user'].includes(roles[0]?.name)) {
        result.role = roles[0].name;
      }
      return result;
    }) };
  }

  const groupPath = '/api/v2/group-permissions';

  function workspaceGroup(value: any): WorkspaceGroup {
    if (!value || typeof value.id !== 'string' || typeof value.name !== 'string' ||
        !['default', 'custom'].includes(value.type)) {
      throw new Error('Unexpected workspace group response.');
    }
    const permissions = booleanFields(value, WORKSPACE_PERMISSION_KEYS);
    return { id: value.id, name: value.name, type: value.type,
      ...(typeof value.disabled === 'boolean' ? { disabled: value.disabled } : {}),
      ...(Object.keys(permissions).length ? { permissions } : {}) };

  }

  function booleanFields(value: any, keys: readonly string[]): Record<string, boolean> {
    return Object.fromEntries(keys.filter(key => typeof value?.[key] === 'boolean').map(key => [key, value[key]]));
  }

  async function updateWorkspaceGroupPermissions(groupId: string, permissions: Record<string, boolean>, allowRoleChange = false) {
    const res = await auth.authedFetch(`${groupPath}/${groupId}`, { method: 'PUT',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...permissions, allowRoleChange }) });
    await assertOk(res, 'updateWorkspaceGroupPermissions');
  }

  async function duplicateWorkspaceGroup(groupId: string, options: Record<string, boolean>): Promise<WorkspaceGroup> {
    const res = await auth.authedFetch(`${groupPath}/${groupId}/duplicate`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(options) });
    await assertOk(res, 'duplicateWorkspaceGroup');
    const created = await res.json();
    if (typeof created?.id !== 'string') throw new Error('Unexpected duplicated group response.');
    return getWorkspaceGroup(created.id);
  }

  async function listWorkspaceGroupResources(type: WorkspaceResourceType): Promise<Array<{ id: string; name: string }>> {
    const res = await auth.authedFetch(`${groupPath}/granular-permissions/addable-${type === 'data_source' ? 'data-sources' : 'apps'}`);
    await assertOk(res, 'listWorkspaceGroupResources');
    const items = await res.json();
    if (!Array.isArray(items)) throw new Error('Unexpected group resources response.');
    const appType = { app: 'front-end', module: 'module', workflow: 'workflow' };
    return items.filter(item => type === 'data_source' || item.type === appType[type])
      .map(item => {
        if (typeof item.id !== 'string' || typeof item.name !== 'string') throw new Error('Unexpected group resource.');
        return { id: item.id, name: item.name };
      });
  }

  async function listWorkspaceGroupAccess(groupId: string): Promise<WorkspaceAccessRule[]> {
    const res = await auth.authedFetch(`${groupPath}/${groupId}/granular-permissions`);
    await assertOk(res, 'listWorkspaceGroupAccess');
    const items = await res.json();
    if (!Array.isArray(items)) throw new Error('Unexpected granular permissions response.');
    return items.map(item => {
      if (!item || (item.id != null && typeof item.id !== 'string') || typeof item.name !== 'string' || typeof item.isAll !== 'boolean' ||
          !['app', 'module', 'workflow', 'data_source'].includes(item.type)) throw new Error('Unexpected granular permission.');
      // Restricted plans return synthetic, all-resource rules without persisted IDs.
      // Expose their effective permissions, but never invent an ID usable for a mutation.
      const synthetic = item.id == null;
      if (synthetic && !item.isAll) throw new Error('Unexpected granular permission without a persisted ID.');
      const ds = item.type === 'data_source';
      const detail = ds ? item.dataSourcesGroupPermission : item.appsGroupPermissions;
      return { ...(synthetic ? { read_only: true,
          read_only_reason: 'These effective permissions are supplied by the current license/plan and cannot be edited.' } : { id: item.id }),
        name: item.name, type: item.type, is_all: item.isAll,
        actions: booleanFields(detail, workspaceAccessKeys(item.type)),
        resources: (detail?.[ds ? 'groupDataSources' : 'groupApps'] ?? []).map((link: any) => {
          const resource = link[ds ? 'dataSource' : 'app'];
          if (!resource || typeof resource.id !== 'string' || typeof resource.name !== 'string' || typeof link.id !== 'string') {
            throw new Error('Unexpected granular permission resource.');
          }
          return { id: resource.id, name: resource.name, membership_id: link.id };
        }) };
    });
  }

  async function writeWorkspaceGroupAccess(method: 'POST' | 'PUT' | 'DELETE', groupId: string,
    type: WorkspaceResourceType, ruleId?: string, body?: Record<string, unknown>): Promise<void> {
    // The UI routes workflow/module payloads through the data-source endpoint as well.
    const route = type === 'app' ? 'app' : 'data-source';
    const path = method === 'POST' ? `${groupId}/granular-permissions/${route}` : `granular-permissions/${route}/${ruleId}`;
    const res = await auth.authedFetch(`${groupPath}/${path}`, { method,
      ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    await assertOk(res, 'writeWorkspaceGroupAccess');
  }

  async function listWorkspaceGroups(): Promise<WorkspaceGroup[]> {
    const res = await auth.authedFetch(groupPath);
    await assertOk(res, 'listWorkspaceGroups');
    const data = await res.json();
    if (!Array.isArray(data.groupPermissions)) throw new Error('Unexpected workspace groups response.');
    return data.groupPermissions.map(workspaceGroup);
  }

  async function getWorkspaceGroup(groupId: string): Promise<WorkspaceGroup> {
    const res = await auth.authedFetch(`${groupPath}/${encodeURIComponent(groupId)}`);
    await assertOk(res, 'getWorkspaceGroup');
    return workspaceGroup((await res.json()).group);
  }

  async function listWorkspaceGroupMembers(groupId: string): Promise<WorkspaceGroupMember[]> {
    const res = await auth.authedFetch(`${groupPath}/${encodeURIComponent(groupId)}/users`);
    await assertOk(res, 'listWorkspaceGroupMembers');
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Unexpected workspace group members response.');
    return data.map((entry: any) => {
      if (typeof entry?.id !== 'string' || typeof entry?.userId !== 'string') {
        throw new Error('Unexpected workspace group member response.');
      }
      return { group_user_id: entry.id, user_id: entry.userId,
        email: entry.user?.email, first_name: entry.user?.firstName, last_name: entry.user?.lastName };
    });
  }

  async function createWorkspaceGroup(name: string): Promise<WorkspaceGroup> {
    const res = await auth.authedFetch(groupPath, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
    });
    await assertOk(res, 'createWorkspaceGroup');
    // TypeORM's insert response omits the database-default group type. Read the persisted entity.
    const created = await res.json();
    if (typeof created?.id !== 'string') throw new Error('Create group response did not include an id.');
    return getWorkspaceGroup(created.id);
  }

  async function renameWorkspaceGroup(groupId: string, name: string): Promise<void> {
    const res = await auth.authedFetch(`${groupPath}/${encodeURIComponent(groupId)}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
    });
    await assertOk(res, 'renameWorkspaceGroup');
  }

  async function deleteWorkspaceGroup(groupId: string): Promise<void> {
    const res = await auth.authedFetch(`${groupPath}/${encodeURIComponent(groupId)}`, { method: 'DELETE' });
    await assertOk(res, 'deleteWorkspaceGroup');
  }

  async function removeWorkspaceGroupMember(groupUserId: string): Promise<void> {
    const res = await auth.authedFetch(`${groupPath}/users/${encodeURIComponent(groupUserId)}`, { method: 'DELETE' });
    await assertOk(res, 'removeWorkspaceGroupMember');
  }

  async function inviteWorkspaceUser(params: InviteWorkspaceUserParams): Promise<void> {
    const res = await auth.authedFetch('/api/organization-users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: params.email,
        role: params.role,
        ...(params.firstName !== undefined ? { firstName: params.firstName } : {}),
        ...(params.lastName !== undefined ? { lastName: params.lastName } : {}),
        ...(params.groupIds !== undefined ? { groups: params.groupIds } : {}),
      }),
    });
    await assertOk(res, 'inviteWorkspaceUser');
  }

  async function updateWorkspaceUser(
    organizationUserId: string,
    params: UpdateWorkspaceUserParams
  ): Promise<{ user: WorkspaceUser; updated: boolean }> {
    // Workspace PATs cannot read the caller's instance/Super Admin status. The existing
    // user API silently ignores unauthorized names but still replaces group memberships.
    // Refuse the entire request rather than making a partial, unrelated change.
    if (params.firstName !== undefined || params.lastName !== undefined) {
      throw new Error('Name changes require a Super Admin and are not supported by this workspace-scoped tool. No changes were made. Ask a Super Admin to edit the name in ToolJet.');
    }
    if (params.role === undefined && !params.addGroupIds?.length && params.userMetadata === undefined) {
      throw new Error('update requires a role, non-empty group_ids, or user_metadata change. An empty group_ids list never removes memberships.');
    }
    async function readUser(): Promise<WorkspaceUser> {
      for (let page = 1; ; page++) {
        const result = await listWorkspaceUsers({ page });
        const user = result.users.find(item => item.id === organizationUserId);
        if (user) return user;
        if (page >= result.meta.total_pages) throw new Error('User not found in this workspace. List workspace users again.');
      }
    }
    const before = await readUser();
    if (before.status === 'archived') throw new Error('This workspace user is archived. Unarchive them explicitly before updating them.');
    if (!before.role) throw new Error('Cannot verify the current workspace role from its default group. No changes were made.');
    if (!Array.isArray(before.groups) || before.groups.some(group => typeof group?.id !== 'string')) {
      throw new Error('Cannot verify existing group memberships. No changes were made.');
    }
    const groups = await listWorkspaceGroups();
    // On restricted plans the user listing hides custom memberships. An empty list is
    // not proof that the user has none, and sending it would destroy hidden memberships.
    if (groups.some(group => group.type === 'custom' && group.disabled)) {
      throw new Error('Custom groups are disabled under the current plan; existing memberships cannot be safely preserved. No changes were made.');
    }
    const groupIds = [...new Set([...before.groups.map(group => group.id), ...(params.addGroupIds ?? [])])];
    if (groupIds.some(id => !groups.some(group => group.id === id && group.type === 'custom' && !group.disabled))) {
      throw new Error('Every group must be an existing, enabled custom group in this workspace. No changes were made.');
    }
    let metadata: Record<string, unknown> | undefined;
    if (params.userMetadata !== undefined) {
      if (!Object.hasOwn(before, 'user_metadata') ||
          (before.user_metadata != null && (typeof before.user_metadata !== 'object' || Array.isArray(before.user_metadata)))) {
        throw new Error('Cannot read existing user metadata safely. No changes were made.');
      }
      metadata = { ...before.user_metadata, ...params.userMetadata };
    }
    // Do not churn membership records when the requested state already exists.
    if (groupIds.length === before.groups.length &&
        (params.role === undefined || params.role === before.role) &&
        (metadata === undefined || isDeepStrictEqual(metadata, before.user_metadata))) return { user: before, updated: false };
    const res = await auth.authedFetch(`/api/organization-users/${encodeURIComponent(organizationUserId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(params.role !== undefined ? { role: params.role } : {}),
        // Despite its name, addGroups REPLACES every custom membership in one transaction.
        // The additive group endpoint is not permitted by existing workspace PAT scopes.
        addGroups: groupIds,
        ...(metadata !== undefined ? { userMetadata: metadata } : {}),
      }),
    });
    await assertOk(res, 'updateWorkspaceUser');
    try {
      const after = await readUser();
      const actualIds = after.groups?.map(group => group.id);
      if (!actualIds || actualIds.length !== groupIds.length || groupIds.some(id => !actualIds.includes(id)) ||
          after.role !== (params.role ?? before.role) || after.first_name !== before.first_name ||
          after.last_name !== before.last_name || after.status !== before.status ||
          !isDeepStrictEqual(after.user_metadata, metadata ?? before.user_metadata)) {
        throw new Error('Saved user state does not match the requested changes and preserved fields.');
      }
      return { user: after, updated: true };
    } catch (error) {
      throw new Error(`The update was accepted, but its final state could not be verified. Read the user again before retrying: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function setWorkspaceUserArchived(organizationUserId: string, archived: boolean): Promise<void> {
    const action = archived ? 'archive' : 'unarchive';
    const res = await auth.authedFetch(
      `/api/organization-users/${encodeURIComponent(organizationUserId)}/${action}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }
    );
    await assertOk(res, `${action}WorkspaceUser`);
  }

  // Version ownership is immutable. Cache only the last IDs; each lookup still reads the
  // version with the current identity and fetches fresh policy when needed.
  let lastAppVersion: { appId: string; versionId: string } | undefined;
  async function getQueryAppSummary(versionId: string, appId?: string): Promise<AppSummary> {
    if (!appId && lastAppVersion?.versionId === versionId) appId = lastAppVersion.appId;
    return getAppSummary(appId || await findAppForVersion(versionId), versionId);
  }

  async function findAppForVersion(versionId: string): Promise<string> {
    // Legacy calls only have a version. The dashboard returns editing and released IDs;
    // a different draft can still belong to any of the apps the caller is allowed to edit.
    type DashboardApp = {
      id: string; editing_version?: { id: string }; current_version_id?: string; app_versions?: { id: string }[];
    };
    const owns = (app: DashboardApp) => app.editing_version?.id === versionId || app.current_version_id === versionId ||
      Boolean(app.app_versions?.some(version => version.id === versionId));
    const inVersions = async (ids: Iterable<string>, tolerant: boolean): Promise<string | undefined> => {
      for (const id of ids) {
        const res = await auth.authedFetch(`/api/apps/${encodeURIComponent(id)}/versions?includeDefaultBranchVersions=true`);
        if (res.status === 403 || res.status === 404 || (tolerant && !res.ok)) continue;
        await assertOk(res, 'find target app version');
        const { versions } = await res.json() as { versions: Array<{ id: string }> };
        if (versions.some(version => version.id === versionId)) return id;
      }
      return undefined;
    };
    const candidates = new Set<string>();
    const morePages = new Map<string, number>();
    for (const type of ['front-end', 'module', 'workflow']) {
      const res = await auth.authedFetch(`/api/apps?all=true&type=${type}`);
      if (res.status === 403) continue;
      await assertOk(res, 'find app for script query');
      const { apps, meta } = await res.json() as { apps: DashboardApp[]; meta?: { total_pages?: unknown } };
      for (const app of apps) {
        if (owns(app)) return app.id;
        candidates.add(app.id);
      }
      if (typeof meta?.total_pages === 'number' && meta.total_pages > 1) morePages.set(type, meta.total_pages);
    }
    const found = await inVersions(candidates, false);
    if (found) return found;
    // Only where the lookup above found nothing: a dashboard that ignores all=true answers one page at a time, so the
    // later pages are read too (capped). A failure there ends the search instead of failing it.
    const later = new Set<string>();
    for (const [type, pages] of morePages) {
      for (let page = 2; page <= Math.min(pages, APP_LOOKUP_PAGE_LIMIT); page++) {
        const res = await auth.authedFetch(`/api/apps?all=true&type=${type}&page=${page}`).catch(() => undefined);
        if (!res?.ok) break;
        const { apps } = await res.json().catch(() => ({ apps: [] })) as { apps: DashboardApp[] };
        for (const app of apps ?? []) {
          if (owns(app)) return app.id;
          if (!candidates.has(app.id)) later.add(app.id);
        }
      }
    }
    const paged = await inVersions(later, true);
    if (paged) return paged;
    throw new Error('Cannot find the target version in your accessible apps. Pass its app_id to check it directly.');
  }

  /**
   * One read of the version as the editor opens it: whether ToolJet would let it change (query folder writes). It
   * also proves the caller may open the version. A response without the draft status, the release pointer or the
   * freeze flag is refused: unknown is not editable.
   */
  async function getVersionEditState(versionId: string, appId?: string): Promise<FolderVersionState> {
    if (!appId && lastAppVersion?.versionId === versionId) appId = lastAppVersion.appId;
    const owner = appId || await findAppForVersion(versionId);
    const full = await getAppVersion(owner, versionId, 'getVersionEditState', { write: true });
    const editing = full.editing_version ?? full.editingVersion;
    const releasePointer = 'current_version_id' in full ? full.current_version_id
      : 'currentVersionId' in full ? full.currentVersionId : undefined;
    const missing = [
      !('status' in editing) || (editing.status !== null && typeof editing.status !== 'string') ? 'draft status' : '',
      releasePointer === undefined ? 'release pointer' : '',
      typeof full.should_freeze_editor !== 'boolean' ? 'editor freeze flag' : '',
    ].filter(Boolean);
    if (missing.length) {
      throw new Error(`ToolJet's version read for ${versionId} has no ${missing.join(', ')}`);
    }
    if (full.id) lastAppVersion = { appId: full.id, versionId };
    return {
      appId: full.id ?? owner,
      status: editing.status as string | null,
      released: String(releasePointer ?? '').toLowerCase() === versionId.toLowerCase(),
      frozen: full.should_freeze_editor === true,
      ...(typeof full.editorEnvironment?.name === 'string' ? { environment: full.editorEnvironment.name } : {}),
    };
  }

  async function codeAppsRefuseScripts(): Promise<boolean> {
    const res = await auth.authedFetch('/api/config');
    await assertOk(res, 'get code-mode isolation settings');
    const settings = await res.json();
    // The server publishes normalized effective values. The released viewer defaults to strict
    // for missing or unknown values and recognizes only these two explicit opt-outs.
    return settings.CODE_MODE_ISOLATION !== 'off' && settings.CODE_MODE_STRICT_BINDINGS !== 'false';
  }

  async function getApp(appId: string): Promise<any> {
    const res = await auth.authedFetch(`/api/apps/${appId}`);
    await assertOk(res, 'getApp');
    return res.json();
  }

  /*
    GET /api/code-mode-source/:id/versions/:versionId (no content) is authorized by the Code source module's GET_SOURCE
    feature, which is checked on public apps too (shouldNotSkipPublicApp): editors and builders who can view the app get
    200, with canWrite from WRITE_SOURCE (editors only); an end user gets 403, and an app outside the caller's workspace
    or a backend without Code mode 404. The apps module's UPDATE check (GET /api/apps/:id/tables, used before) passes
    for any workspace member on a public app, so it never said whether the caller may edit.
  */
  async function codeSourceAccess(appId: string, versionId: string): Promise<{ read: boolean; write: boolean }> {
    const res = await auth.authedFetch(
      `/api/code-mode-source/${encodeURIComponent(appId)}/versions/${encodeURIComponent(versionId)}`
    );
    if (res.status === 403 || res.status === 404) return { read: false, write: false };
    await assertOk(res, 'codeSourceAccess');
    const body = (await res.json().catch(() => null)) as { canWrite?: unknown } | null;
    if (!body || typeof body !== 'object') throw new Error('codeSourceAccess: ToolJet sent no answer');
    return { read: true, write: body.canWrite === true };
  }

  /** Whether the app's workspace plan includes App Tests, from GET /api/code-mode-source/:id/versions/:versionId/tests. */
  async function appTestsInPlan(appId: string, versionId: string): Promise<boolean> {
    const res = await auth.authedFetch(
      `/api/code-mode-source/${encodeURIComponent(appId)}/versions/${encodeURIComponent(versionId)}/tests`
    );
    await assertOk(res, 'appTestsInPlan');
    const body = (await res.json().catch(() => null)) as { inPlan?: unknown } | null;
    return body?.inPlan === true;
  }

  /** GET /api/code-mode-source/:id/versions/:versionId?content=1: the stored files, or null when there are none. */
  async function codeSourceFiles(appId: string, versionId: string): Promise<Array<{ path: string; content: string }> | null> {
    const res = await auth.authedFetch(
      `/api/code-mode-source/${encodeURIComponent(appId)}/versions/${encodeURIComponent(versionId)}?content=1`
    );
    if (res.status === 404) return null;
    await assertOk(res, 'codeSourceFiles');
    const body = (await res.json().catch(() => null)) as { exists?: boolean; files?: Array<{ path?: unknown; content?: unknown }> } | null;
    if (!body || body.exists === false || !Array.isArray(body.files)) return null;
    return body.files.flatMap((file) =>
      typeof file.path === 'string' && typeof file.content === 'string' ? [{ path: file.path, content: file.content }] : []);
  }

  // In GET /api/apps/:id, each placed component lives at pages[].components[<id>] as
  // { component: { name, component: <type>, definition: { properties, styles, others } }, layouts }.
  // `component.definition` holds the ACTUAL bound values; `component.properties`/`styles` is the full
  // widget schema (the bulk). Project to values-only.
  function projectComponent(id: string, entry: any): ComponentSummary {
    const c = entry?.component ?? {};
    const def = c.definition ?? {};
    const persistedParent = typeof c.parent === 'string' ? c.parent : undefined;
    const decodedParent = persistedParent ? decodeComponentParent(persistedParent) : undefined;
    return {
      id,
      name: c.name,
      // A component of the published library reads back as its Lib_* type, so the catalogue checks its events,
      // actions and properties (libraryPack.ts).
      type: libraryTypeOf({ type: c.component, properties: def.properties }) ?? c.component,
      layouts: entry?.layouts,
      properties: def.properties,
      styles: def.styles,
      ...(def.validation !== undefined ? { validation: def.validation } : {}),
      others: def.others,
      ...(persistedParent ? { parent: persistedParent } : {}),
      ...(decodedParent && decodedParent.slotName !== 'body' ? { slot_name: decodedParent.slotName } : {}),
    };
  }

  /**
   * The app as one version holds it. GET /api/apps/:id answers with ToolJet's default editing version, which is the
   * most recently updated draft, not the one the caller named: with three drafts, a write to the second was checked
   * against the third one's pages and failed with "Page ... does not exist" (2026-12-10).
   */
  async function getAppVersion(appId: string, versionId: string, action: string, options: { write?: boolean } = {}): Promise<any> {
    const read = async (id: string): Promise<{ full?: any; served?: string; res: Response }> => {
      const res = await auth.authedFetch(
        `/api/v2/apps/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}?mode=edit`
      );
      if (!res.ok) return { res };
      const full = await res.json();
      return { full, served: full.editing_version?.id ?? full.editingVersion?.id, res };
    };
    let result = await read(appId);
    // The versioned endpoint does not resolve an app slug the way GET /api/apps/:id does: it fails, or serves another
    // version. Retry once with the app's id.
    if (!APP_UUID.test(appId) && (!result.full || !sameVersionId(result.served, versionId))) {
      const resolved = (await getApp(appId).catch(() => undefined))?.id;
      if (typeof resolved === 'string' && resolved !== appId) result = await read(resolved);
    }
    await assertOk(result.res, action);
    if (!sameVersionId(result.served, versionId)) {
      throw new VersionMismatchError(
        `ToolJet ${action} failed: requested version ${versionId}, ` +
          `but the response identified ${String(result.served)}.`
      );
    }
    if (options.write) {
      const mismatch = versionBranchMismatch(versionIdentityOf(result.full), versionId);
      if (mismatch) throw new VersionMismatchError(`ToolJet ${action} refused: ${mismatch}`);
    }
    return result.full;
  }

  async function getAppSummary(appId: string, versionId?: string): Promise<AppSummary> {
    const full: any = versionId ? await getAppVersion(appId, versionId, 'getAppSummary.version') : await getApp(appId);
    const editingId = full.editing_version?.id ?? full.editingVersion?.id;
    const homePageId = full.editing_version?.home_page_id ?? full.editing_version?.homePageId ?? full.editingVersion?.homePageId;
    // ToolJet refuses writes to the released version, even one still marked DRAFT that the editor does not freeze.
    const released = full.current_version_id ?? full.currentVersionId;
    const frozen = full.should_freeze_editor === true || (typeof editingId === 'string' && sameVersionId(released, editingId));
    if (editingId && full.id) lastAppVersion = { appId: full.id, versionId: editingId };
    const pages = (full.pages ?? []).map((p: any) => ({
      id: p.id,
      name: p.name,
      handle: p.handle,
      icon: p.icon,
      hidden: isPageHidden(p),
      ...(typeof pageOrderIndex(p) === 'number' ? { index: pageOrderIndex(p) } : {}),
      ...(typeof p.isPageGroup === 'boolean' ? { is_page_group: p.isPageGroup } : {}),
      ...(typeof p.pageGroupId === 'string' ? { page_group_id: p.pageGroupId } : {}),
      components: Object.entries(p.components ?? {}).map(([id, entry]) => projectComponent(id, entry)),
    }));
    const queries = (full.data_queries ?? []).map((q: any) => ({
      id: q.id,
      name: q.name,
      kind: q.kind,
      data_source_id: q.data_source_id,
      options: q.options,
    }));
    const events = (full.events ?? []).map((e: any) => ({
      id: e.id,
      name: e.name,
      sourceId: e.sourceId,
      target: e.target,
      event: e.event,
      ...(typeof e.index === 'number' ? { index: e.index } : {}),
    }));
    const globalSettings = full.editing_version?.global_settings ?? full.editing_version?.globalSettings
      ?? full.editingVersion?.globalSettings ?? full.global_settings ?? full.globalSettings;
    const componentLibrary = resolveComponentLibrary(
      globalSettings,
      pages.flatMap((page: { components: ComponentSummary[] }) => page.components.map((component) => component.type)),
    );
    return {
      app_id: full.id, name: full.name, version_id: editingId,
      build_mode: full.build_mode ?? full.buildMode ?? (isCodeModeApp(full) ? 'code' : 'visual'),
      component_library: componentLibrary,
      component_libraries: componentLibraryChoices(),
      ...(frozen ? { editor_frozen: true } : {}),
      ...(typeof homePageId === 'string' && homePageId ? { home_page_id: homePageId } : {}),
      ...versionIdentityOf(full),
      ...(typeof full.editorEnvironment?.name === 'string' ? { environment: full.editorEnvironment.name } : {}),
      pages, queries, events,
    };
  }

  function appPermissionPath(
    appId: string,
    resourceType: AppPermissionResourceType,
    resourceId: string
  ): string {
    const segment =
      resourceType === 'page' ? 'pages' : resourceType === 'query' ? 'queries' : 'components';
    return `/api/app-permissions/${encodeURIComponent(appId)}/${segment}/${encodeURIComponent(resourceId)}`;
  }

  async function listAppPermissionSubjects(appId: string): Promise<AppPermissionSubjects> {
    const app = encodeURIComponent(appId);
    const [usersResponse, groupsResponse] = await Promise.all([
      auth.authedFetch(`/api/app-permissions/${app}/pages/users`),
      auth.authedFetch(`/api/app-permissions/${app}/pages/user-groups`),
    ]);
    await assertOk(usersResponse, 'listAppPermissionSubjects users');
    await assertOk(groupsResponse, 'listAppPermissionSubjects groups');
    const users = await usersResponse.json();
    const groups = await groupsResponse.json();
    if (!Array.isArray(users) || !Array.isArray(groups)) {
      throw new Error('ToolJet listAppPermissionSubjects failed: expected array responses.');
    }
    return {
      users: users.map((user: any) => ({
        id: user.id,
        name: [user.firstName, user.lastName].filter(Boolean).join(' ') || undefined,
        email: user.email,
      })),
      groups: groups.map((group: any) => ({
        id: group.id,
        name: group.name,
        ...(typeof group.count === 'number' ? { count: group.count } : {}),
      })),
    };
  }

  async function getLicenseFeatureAccess(): Promise<Record<string, unknown>> {
    const res = await auth.authedFetch('/api/license/access');
    await assertOk(res, 'getLicenseFeatureAccess');
    const body = await res.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new Error('ToolJet getLicenseFeatureAccess failed: expected an object response.');
    }
    return body as Record<string, unknown>;
  }

  async function getAppPermission(
    appId: string,
    resourceType: AppPermissionResourceType,
    resourceId: string
  ): Promise<Array<Record<string, unknown>>> {
    const res = await auth.authedFetch(appPermissionPath(appId, resourceType, resourceId));
    await assertOk(res, 'getAppPermission');
    const body = await res.json();
    if (!Array.isArray(body)) {
      throw new Error('ToolJet getAppPermission failed: expected an array response.');
    }
    return body as Array<Record<string, unknown>>;
  }

  async function setAppPermission(
    params: SetAppPermissionParams
  ): Promise<Array<Record<string, unknown>>> {
    const path = appPermissionPath(params.appId, params.resourceType, params.resourceId);
    const existing = await getAppPermission(params.appId, params.resourceType, params.resourceId);
    const body =
      params.accessType === 'users'
        ? { type: 'SINGLE', users: params.subjectIds }
        : { type: 'GROUP', groups: params.subjectIds };
    const res = await auth.authedFetch(path, {
      method: existing.length ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    await assertOk(res, 'setAppPermission');
    return getAppPermission(params.appId, params.resourceType, params.resourceId);
  }

  async function clearAppPermission(
    appId: string,
    resourceType: AppPermissionResourceType,
    resourceId: string
  ): Promise<void> {
    const existing = await getAppPermission(appId, resourceType, resourceId);
    if (!existing.length) return;
    const res = await auth.authedFetch(appPermissionPath(appId, resourceType, resourceId), {
      method: 'DELETE',
    });
    await assertOk(res, 'clearAppPermission');
  }

  async function getAppSettings(appId: string, versionId: string): Promise<AppSettingsSnapshot> {
    // GET /api/apps/:id deep-snake-cases free-form settings keys (for example disableMenu becomes
    // disable_menu), which makes a successful settings write look absent during readback. The native
    // version endpoint preserves the page/global settings blobs in the camelCase shape ToolJet's
    // settings editor and update endpoint use.
    const res = await auth.authedFetch(
      `/api/v2/apps/${encodeURIComponent(appId)}/versions/${encodeURIComponent(versionId)}`
    );
    await assertOk(res, 'getAppSettings');
    const app = await res.json();
    const editingVersion = app.editing_version ?? app.editingVersion;
    if (!editingVersion || editingVersion.id !== versionId) {
      throw new Error(
        `ToolJet getAppSettings failed: version "${versionId}" is not the current editing version for app "${appId}".`
      );
    }
    return {
      app_id: appId,
      version_id: versionId,
      global_settings: editingVersion.global_settings ?? editingVersion.globalSettings ?? {},
      page_settings: editingVersion.page_settings ?? editingVersion.pageSettings ?? {},
    };
  }

  async function listAppThemes(): Promise<AppTheme[]> {
    const res = await auth.authedFetch('/api/themes');
    await assertOk(res, 'listAppThemes');
    const body = await res.json();
    if (!Array.isArray(body)) throw new Error('ToolJet listAppThemes failed: expected an array response.');
    return body as AppTheme[];
  }

  async function createAppTheme(params: CreateAppThemeParams): Promise<AppTheme> {
    const res = await auth.authedFetch('/api/themes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: params.name,
        organizationId: await auth.getOrganizationId(),
        definition: params.definition,
        isDefault: params.isDefault ?? false,
      }),
    });
    await assertOk(res, 'createAppTheme');
    return (await res.json()) as AppTheme;
  }

  async function updateAppTheme(
    themeId: string,
    field: 'default' | 'definition' | 'name',
    body: Record<string, unknown>,
    operation: string
  ): Promise<void> {
    const res = await auth.authedFetch(`/api/themes/${encodeURIComponent(themeId)}/${field}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    await assertOk(res, operation);
  }

  async function setDefaultAppTheme(themeId: string, isDefault: boolean): Promise<void> {
    await updateAppTheme(themeId, 'default', { isDefault }, 'setDefaultAppTheme');
  }

  async function updateAppThemeDefinition(themeId: string, definition: Record<string, unknown>): Promise<void> {
    await updateAppTheme(themeId, 'definition', { definition }, 'updateAppThemeDefinition');
  }

  async function renameAppTheme(themeId: string, name: string): Promise<void> {
    await updateAppTheme(themeId, 'name', { name }, 'renameAppTheme');
  }

  async function deleteAppTheme(themeId: string): Promise<void> {
    const res = await auth.authedFetch(`/api/themes/${encodeURIComponent(themeId)}`, { method: 'DELETE' });
    await assertOk(res, 'deleteAppTheme');
  }

  async function updateAppSettings(params: UpdateAppSettingsParams): Promise<void> {
    const body: Record<string, unknown> = {
      ...(params.globalSettings ? { globalSettings: params.globalSettings } : {}),
      ...(params.pageSettings ? { pageSettings: params.pageSettings } : {}),
      ...(params.showViewerNavigation !== undefined
        ? { showViewerNavigation: params.showViewerNavigation }
        : {}),
    };
    if (!Object.keys(body).length) {
      throw new Error('ToolJet updateAppSettings failed: provide at least one setting.');
    }
    const res = await auth.authedFetch(
      `/api/v2/apps/${params.appId}/versions/${params.versionId}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }
    );
    await assertOk(res, 'updateAppSettings');
  }

  async function getComponent(
    appId: string,
    componentId: string
  ): Promise<ComponentSummary & { page_id: string }> {
    const full = await getApp(appId);
    for (const p of full.pages ?? []) {
      const entry = (p.components ?? {})[componentId];
      if (entry) return { ...projectComponent(componentId, entry), page_id: p.id };
    }
    throw new Error(
      `ToolJet getComponent failed: component ${componentId} not found in app ${appId}`
    );
  }

  async function listWorkspaces(): Promise<Workspace[]> {
    return auth.listWorkspaces();
  }

  async function useWorkspace(workspaceId: string): Promise<Workspace> {
    return auth.switchWorkspace(workspaceId);
  }

  async function createApp(name: string, options: { buildMode?: 'visual' | 'code' } = {}): Promise<CreateAppResult> {
    const wantsCode = options.buildMode === 'code';
    const branchId = branchIdFor(config);
    // A taken name is a 409 that used to bounce back to the model, which then spent a turn (and at
    // max reasoning effort, a minute) inventing "… 2026" or "… A9". Every build in a shared workspace
    // paid it twice. Append a counter ourselves; the model sees the name it got in the result.
    let createRes: Response | undefined;
    let finalName = name;
    for (let attempt = 1; attempt <= 6; attempt++) {
      finalName = attempt === 1 ? name : `${name} ${attempt}`;
      createRes = await auth.authedFetch('/api/apps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: finalName,
          type: 'front-end',
          ...(branchId ? { branchId } : {}),
          // The build mode is set when the app is created, as the dashboard does: ToolJet has no call that changes it later.
          ...(wantsCode ? { buildMode: 'code' } : {}),
        }),
      });
      if (createRes.status !== 409) break;
    }
    await assertOk(createRes!, 'createApp');
    const created = (await createRes!.json()) as { id: string; slug?: string };

    const app = await getApp(created.id);
    const buildMode = app?.build_mode ?? app?.buildMode;
    if (wantsCode && buildMode !== 'code') {
      // A ToolJet without Code mode drops the unknown field and makes a visual app. Remove it, so nothing gets built on
      // an app that can never hold code; a failed delete is named so the app can be removed by hand.
      const removed = await auth
        .authedFetch(`/api/apps/${created.id}`, { method: 'DELETE' })
        .then((res) => res.ok)
        .catch(() => false);
      throw new Error(
        'This ToolJet server does not support Code mode apps: it created a visual app instead. ' +
          (removed ? 'That app was deleted. ' : `Delete app ${created.id} ("${finalName}"); it could not be removed here. `) +
          'Build a visual app (create_app without build_mode), or connect to a ToolJet version with Code mode.'
      );
    }
    const versionId: string = app.editing_version.id;
    const versionName: string = app.editing_version.name ?? 'v1';
    const pages: Array<{ id: string; name: string; handle?: string }> = app.pages ?? [];
    const homePage = pages.find((p) => p.name === 'Home') ?? pages[0];
    if (!homePage) {
      throw new Error('ToolJet createApp failed: app has no pages');
    }

    // Editor URL is /<workspace-slug>/apps/<app-slug> — the workspace segment is required.
    const orgSlug = await auth.getOrganizationSlug();
    const appSlug = created.slug ?? created.id;

    const branchName = app.editing_version.branch?.name;
    const branchQuery = typeof branchName === 'string' ? `branch=${encodeURIComponent(branchName)}` : '';
    const editorUrl = `${config.appUrl}/${orgSlug}/apps/${appSlug}${branchQuery ? `?${branchQuery}` : ''}`;
    const homeHandle = homePage.handle ?? 'home';
    const viewerUrl =
      `${config.appUrl}/applications/${created.id}/${encodeURIComponent(homeHandle)}` +
      `?env=development&version=${encodeURIComponent(versionName)}${branchQuery ? `&${branchQuery}` : ''}`;

    return {
      app_id: created.id,
      ...(branchId ? { branch_id: branchId } : {}),
      build_mode: buildMode === 'code' ? 'code' : 'visual',
      version_id: versionId,
      home_page_id: homePage.id,
      app_url: editorUrl,
      editor_url: editorUrl,
      viewer_url: viewerUrl,
      datasources_url: datasourceManagementUrl(orgSlug),
    };
  }

  async function createAppVersion(params: CreateAppVersionParams): Promise<AppVersionResult> {
    const inventory = await auth.authedFetch(`/api/apps/${encodeURIComponent(params.appId)}/versions`);
    await assertOk(inventory, 'createAppVersion.readSource');
    const body = (await inventory.json()) as { versions?: Array<Record<string, unknown>> };
    const source = body.versions?.find(version => version.id === params.versionFromId);
    if (!source) {
      throw new Error(`ToolJet createAppVersion failed: version ${params.versionFromId} was not found in app ${params.appId}.`);
    }
    // Feature branches allow one branch head, not a second named draft. Native Save
    // creates a published snapshot on the default branch, which is a different operation.
    if (String(source.version_type ?? source.versionType).toLowerCase() === 'branch') {
      throw new Error('Cannot clone a branch head into a named draft. Save a named version in ToolJet, then use its version_id as the clone source. No version was created or published.');
    }
    const sourceBranchId = source.branch_id ?? source.branchId;
    const selectedBranchId = branchIdFor(config);
    if (selectedBranchId && typeof sourceBranchId === 'string' && sourceBranchId !== selectedBranchId) {
      throw new Error('Cannot create a named draft on a different branch from its source. Select the source version\'s branch before cloning. No version was created.');
    }
    const res = await auth.authedFetch(`/api/apps/${encodeURIComponent(params.appId)}/versions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        versionName: params.versionName,
        versionFromId: params.versionFromId,
        ...(params.versionDescription !== undefined
          ? { versionDescription: params.versionDescription }
          : {}),
      }),
    });
    // The backend has no operation idempotency key. A same-name draft, even with the
    // same source/description, is not evidence that this request created it. Fail
    // closed on conflicts and uncertain retries instead of adopting someone else's work.
    if (res.status === 409 || (res.status === 422 && /already exists/i.test(await res.clone().text()))) {
      throw new Error(
        `ToolJet createAppVersion failed (${res.status}): version name already exists. ` +
          'No existing draft was adopted. Inspect the versions and ask the user whether to use ' +
          'an existing version or create a version with a different name; do not edit or release ' +
          'a matching draft as a recovered clone.'
      );
    }
    await assertOk(res, 'createAppVersion');
    const created = (await res.json()) as Record<string, unknown>;
    if (typeof created.id !== 'string' || typeof created.name !== 'string') {
      throw new Error('ToolJet createAppVersion failed: response did not include the new version id and name.');
    }
    return {
      app_id: params.appId,
      version_id: created.id,
      version_name: created.name,
      source_version_id: params.versionFromId,
      ...(typeof created.status === 'string' ? { status: created.status } : {}),
      ...(typeof created.current_environment_id === 'string'
        ? { current_environment_id: created.current_environment_id }
        : {}),
      ...(created.description === null || typeof created.description === 'string'
        ? { description: created.description as string | null }
        : {}),
    };
  }

  async function switchAppVersion(appId: string, versionId: string): Promise<SwitchAppVersionResult> {
    const versionsRes = await auth.authedFetch(`/api/apps/${encodeURIComponent(appId)}/versions`);
    await assertOk(versionsRes, 'switchAppVersion.listVersions');
    const body = (await versionsRes.json()) as { versions?: Array<Record<string, unknown>> };
    const version = body.versions?.find((candidate) => candidate.id === versionId);
    if (!version || typeof version.name !== 'string') {
      throw new Error(`ToolJet switchAppVersion failed: version ${versionId} was not found in app ${appId}.`);
    }
    return {
      app_id: appId,
      version_id: versionId,
      version_name: version.name,
      ...(typeof version.status === 'string' ? { status: version.status } : {}),
      ...(typeof version.current_environment_id === 'string'
        ? { current_environment_id: version.current_environment_id }
        : typeof version.currentEnvironmentId === 'string'
          ? { current_environment_id: version.currentEnvironmentId }
          : {}),
      selected: true,
    };
  }

  async function releaseApp(appId: string, versionId: string): Promise<ReleaseAppResult> {
    const appPath = `/api/apps/${encodeURIComponent(appId)}`;
    const versionPath = `/api/v2/apps/${encodeURIComponent(appId)}/versions/${encodeURIComponent(versionId)}`;
    async function readVersion(preflight = false, signal?: AbortSignal) {
      const query = preflight ? `?releasePreflightFor=${encodeURIComponent(versionId)}` : '';
      const response = await auth.authedFetch(`${appPath}/versions${query}`, { signal });
      await assertReleaseResponse(response, preflight ? 'releaseApp.checkPermissions' : 'releaseApp.readVersion');
      const body = await response.json();
      const row = body.versions?.find((v: Record<string, unknown>) => v.id === versionId);
      if (!row) throw new Error(`Version ${versionId} was not found in app ${appId}.`);
      if (String(row.version_type ?? row.versionType).toLowerCase() === 'branch') {
        throw new Error('Cannot release a branch head. Save a named version in ToolJet, then select it for release.');
      }
      if (row.status !== 'PUBLISHED' && row.status !== 'DRAFT') {
        throw new Error('Cannot verify whether the selected version is saved.');
      }
      return {
        status: row.status as 'PUBLISHED' | 'DRAFT',
        environmentId: row.current_environment_id ?? row.currentEnvironmentId,
        plan: body.release_preflight,
      };
    }
    // Only this explicit preflight reason may wait. A rejected write is never replayed.
    class SavedBuildScanRequired extends Error {}
    async function assertReleaseResponse(response: Response, action: string) {
      if (response.status === 403) {
        const refusal = await response.clone().json().catch(() => null);
        if (refusal?.reason === 'saved_build_scan_required' && action === 'releaseApp.checkPermissions') {
          throw new SavedBuildScanRequired('The saved build needs a completed security scan. Check the Security panel.');
        }
        if (refusal?.reason === 'security_gate' && typeof refusal.message === 'string' && refusal.message.trim()) {
          throw new Error(refusal.message);
        }
      }
      await assertOk(response, action);
    }
    async function readPlan(signal?: AbortSignal) {
      const version = await readVersion(true, signal);
      const plan = z.object({
        version_id: z.literal(versionId),
        environment_path: z.array(z.object({ id: z.string().min(1), name: z.string().min(1) })).min(1),
      }).safeParse(version.plan);
      if (!plan.success) {
        throw new Error('ToolJet could not confirm release permissions. Use the version menu or update the ToolJet server to a version with release preflight support.');
      }
      const path = plan.data.environment_path;
      if (path[0].id !== version.environmentId || new Set(path.map(env => env.id)).size !== path.length) {
        throw new Error('Cannot verify the release path from the selected environment.');
      }
      return { ...version, path };
    }
    async function readPlanAfterSave() {
      const controller = new AbortController();
      let timeoutError: Error = new Error('Timed out checking the saved release plan.');
      let timer: ReturnType<typeof setTimeout>;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort(timeoutError);
          reject(timeoutError);
        }, 30_000);
      });
      try {
        for (;;) {
          controller.signal.throwIfAborted();
          try {
            return await Promise.race([readPlan(controller.signal), timeout]);
          } catch (error) {
            controller.signal.throwIfAborted();
            if (!(error instanceof SavedBuildScanRequired)) throw error;
            timeoutError = error;
            await Promise.race([new Promise(resolve => setTimeout(resolve, 2_000)), timeout]);
          }
        }
      } finally {
        clearTimeout(timer!);
      }
    }
    const initial = await readPlan();
    const path = initial.path;
    const destination = path[path.length - 1];
    const publish = initial.status === 'DRAFT';
    const promoted: string[] = [];
    let releasing = false;
    const result = (): ReleaseAppResult => ({
      app_id: appId, version_id: versionId, current_version_id: versionId, released: true,
      current_environment_id: destination.id, published_for_release: publish, promoted_to_environments: promoted,
    });
    async function put(url: string, body: Record<string, string>, action: string) {
      const response = await auth.authedFetch(url, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      await assertReleaseResponse(response, action);
    }
    try {
      if (publish) {
        await put(versionPath, { status: 'PUBLISHED' }, 'releaseApp.save');
        const saved = await readPlanAfterSave();
        if (saved.path.length !== path.length || saved.path.some((env, i) => env.id !== path[i].id)) {
          throw new Error('The release path changed after saving. Check the version menu before retrying.');
        }
        if (saved.status !== 'PUBLISHED' || saved.environmentId !== initial.environmentId) {
          throw new Error('Could not verify the saved version in its original environment.');
        }
      }
      for (let i = 1; i < path.length; i++) {
        await put(`${versionPath}/promote`, { currentEnvironmentId: path[i - 1].id }, `releaseApp.promote to ${path[i].name}`);
        const saved = await readVersion();
        if (saved.environmentId !== path[i].id || saved.status !== 'PUBLISHED') {
          throw new Error(`Could not verify promotion to ${path[i].name}.`);
        }
        promoted.push(path[i].name);
      }
      releasing = true;
      await put(`${appPath}/release`, { versionToBeReleased: versionId }, 'releaseApp.release');
    } catch (error) {
      // A timed-out write can already have committed. Reconcile without repeating or undoing it.
      const lostResponse = error instanceof TypeError ||
        (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError'));
      if (releasing && lostResponse) {
        const app = await getApp(appId).catch(() => undefined);
        if ((app?.current_version_id ?? app?.currentVersionId) === versionId) return result();
        if (!app || !('current_version_id' in app || 'currentVersionId' in app)) {
          throw new Error(`${String(error)}. Could not verify which version is live. Check the version menu before retrying.`);
        }
      }
      const observed = await readVersion(false, AbortSignal.timeout(10_000)).catch(() => undefined);
      const env = path.find(env => env.id === observed?.environmentId);
      if (!observed || !env) {
        throw new Error(`${String(error)}. Could not verify the version's current state. Check the version menu before retrying.`);
      }
      if (error instanceof SavedBuildScanRequired && observed.status === 'PUBLISHED') {
        throw new ReleaseScanTimeout(env.name);
      }
      const nextAction = env.id === destination.id ? 'release' : 'promote';
      let guidance = 'You can continue editing this draft.';
      if (observed.status === 'PUBLISHED') {
        const retry = lostResponse ? 'Retry release_app' : 'Resolve the reported issue, then retry release_app';
        guidance = `${retry} from ${env.name}, or use the version menu to ${nextAction} it manually. Create a new draft to chat or edit.`;
      }
      throw new Error(`${String(error)}. The version is ${observed.status === 'DRAFT' ? 'a draft' : 'saved'} in ${env.name}. ${guidance}`);
    }
    const app = await getApp(appId).catch(() => undefined);
    if ((app?.current_version_id ?? app?.currentVersionId) !== versionId) {
      throw new Error(`Could not verify that version ${versionId} is live. Check the version menu before retrying.`);
    }
    return result();
  }

  async function renameApp(appId: string, versionId: string, name: string): Promise<void> {
    const res = await auth.authedFetch(`/api/apps/${appId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app: { name, editingVersionId: versionId } }),
    });
    await assertOk(res, 'renameApp');
    const refreshed = await getApp(appId);
    if (refreshed.name !== name) {
      throw new Error(`ToolJet renameApp failed: expected name "${name}", received "${String(refreshed.name)}".`);
    }
  }

  async function listTables(): Promise<Array<{ id: string; table_name: string }>> {
    const orgId = await auth.getOrganizationId();
    const res = await auth.authedFetch(`/api/tooljet-db/organizations/${orgId}/tables`);
    await assertOk(res, 'listTables');
    const body = (await res.json()) as { result: Array<{ id: string; table_name: string }> };
    return body.result ?? [];
  }

  async function createPages(params: CreatePagesParams): Promise<CreatePageResult[]> {
    // Validate every supplied icon before reads/writes: direct/hybrid callers can bypass Zod.
    for (const page of params.pages) {
      if (page.icon !== undefined) assertPageIcon(page.icon, `Page "${page.name}"`);
    }
    // Page order = append after existing pages. Precompute ids/indexes and create the batch concurrently.
    const app = await getAppVersion(params.appId, params.versionId, 'createPages.read', { write: true });
    const existingPages = app.pages ?? [];
    const highestPersistedIndex = existingPages.reduce(
      (highest: number, page: any) => {
        const index = pageOrderIndex(page);
        return typeof index === 'number' && Number.isFinite(index) ? Math.max(highest, index) : highest;
      },
      0
    );
    // ToolJet's initial Home page starts at index 1. Older payloads can omit index, so fall back
    // to the current page count instead of reusing an occupied index.
    const startIndex = Math.max(highestPersistedIndex, existingPages.length) + 1;
    const handleOf = (name: string): string =>
      name
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 50) || 'page';
    const existingNames = new Set((app.pages ?? []).map((page: any) => String(page.name).toLowerCase()));
    const existingHandles = new Set((app.pages ?? []).map((page: any) => String(page.handle).toLowerCase()));
    const seenNames = new Set<string>();
    const seenHandles = new Set<string>();
    const entries = params.pages.map((page, offset) => {
      const nameKey = page.name.toLowerCase();
      if (existingNames.has(nameKey) || seenNames.has(nameKey)) {
        throw new Error(`ToolJet createPages failed: duplicate page name "${page.name}".`);
      }
      const base = handleOf(page.name);
      let handle = base;
      for (let suffix = 2; existingHandles.has(handle) || seenHandles.has(handle); suffix++) {
        const tail = `-${suffix}`;
        handle = `${base.slice(0, 50 - tail.length)}${tail}`;
      }
      seenNames.add(nameKey);
      seenHandles.add(handle);
      return { ...page, id: randomUUID(), handle, index: startIndex + offset };
    });

    const createSettled = await Promise.allSettled(entries.map(async (page) => {
      const res = await auth.authedFetch(`/api/v2/apps/${params.appId}/versions/${params.versionId}/pages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: page.id,
          name: page.name,
          handle: page.handle,
          index: page.index,
          ...(page.icon ? { icon: page.icon } : {}),
        }),
      });
      await assertOk(res, `createPages "${page.name}"`);
      return page;
    }));
    const createdEntries = createSettled.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
    const failures = createSettled.flatMap((result, index) => result.status === 'rejected'
      ? [`${entries[index]!.name}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`]
      : []);

    // ToolJet's create-page service ignores `icon` and `hidden`, even though the DTO accepts them.
    // Persist them via the update route — which applies a single-field diff (a diff with >1 key throws
    // "Can not update multiple pages"), so send ONE field per call. Boolean bindable fields use ToolJet's
    // canonical expression wrapper even when fxActive is false. Read back so a silent drop cannot look successful.
    const metadataTasks = createdEntries.flatMap((page) => [
      ...(page.icon
        ? [{ page, field: 'icon', promise: persistFieldForPage(page.id, 'icon', page.icon, `createPages "${page.name}" icon update`) }]
        : []),
      ...(page.hidden
        ? [{ page, field: 'hidden', promise: persistFieldForPage(page.id, 'hidden', staticBooleanBinding(true), `createPages "${page.name}" hidden update`) }]
        : []),
    ]);
    const metadataSettled = await Promise.allSettled(metadataTasks.map((task) => task.promise));
    failures.push(...metadataSettled.flatMap((result, index) => result.status === 'rejected'
      ? [`${metadataTasks[index]!.page.name} ${metadataTasks[index]!.field}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`]
      : []));

    let persistedById = new Map<string, any>();
    if (createdEntries.some((page) => page.icon || page.hidden)) {
      try {
        const refreshed = await getAppVersion(params.appId, params.versionId, 'createPages.readback');
        persistedById = new Map((refreshed.pages ?? []).map((page: any) => [page.id, page]));
        for (const entry of createdEntries) {
          const page = persistedById.get(entry.id);
          if (entry.icon && page?.icon !== entry.icon) {
            failures.push(`page "${entry.name}" exists, but sidebar icon "${entry.icon}" did not persist`);
          }
          if (entry.hidden && !isPageHidden(page)) {
            failures.push(`page "${entry.name}" exists, but hidden-from-sidebar did not persist`);
          }
        }
      } catch (error) {
        failures.push(`page metadata readback: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    const completed = createdEntries.map((page) => ({
      page_id: page.id,
      name: page.name,
      index: page.index,
      ...(persistedById.get(page.id)?.icon ? { icon: persistedById.get(page.id).icon as string } : {}),
      ...(isPageHidden(persistedById.get(page.id)) ? { hidden: true } : {}),
    }));
    if (failures.length) throw new PartialWriteError('createPages', completed, failures);
    return completed;

    async function persistFieldForPage(pageId: string, field: string, value: unknown, label: string): Promise<void> {
      const r = await auth.authedFetch(`/api/v2/apps/${params.appId}/versions/${params.versionId}/pages`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pageId, diff: { [field]: value } }),
      });
      await assertOk(r, label);
    }
  }

  async function createPage(params: CreatePageParams): Promise<CreatePageResult> {
    const [page] = await createPages({
      appId: params.appId,
      versionId: params.versionId,
      pages: [{ name: params.name, icon: params.icon, hidden: params.hidden }],
    });
    return page;
  }

  async function updatePages(params: UpdatePagesParams): Promise<UpdatePagesResult> {
    const updates = params.updates ?? [];
    for (const update of updates) {
      if (update.icon !== undefined) assertPageIcon(update.icon, `Page "${update.pageId}"`);
    }
    const order = params.order;
    if (!updates.length && !order) {
      throw new Error('ToolJet updatePages failed: provide at least one page update or a complete page order.');
    }

    const app = await getAppVersion(params.appId, params.versionId, 'updatePages.read', { write: true });
    const pages: any[] = app.pages ?? [];
    const pagesById = new Map(pages.map((page) => [String(page.id), page]));
    const editingVersion = app.editing_version ?? app.editingVersion ?? {};
    const homePageId = String(
      editingVersion.home_page_id ?? editingVersion.homePageId ?? app.home_page_id ?? app.homePageId ?? ''
    );
    const seenUpdateIds = new Set<string>();
    for (const update of updates) {
      if (!pagesById.has(update.pageId)) {
        throw new Error(`ToolJet updatePages failed: page "${update.pageId}" does not exist.`);
      }
      if (seenUpdateIds.has(update.pageId)) {
        throw new Error(`ToolJet updatePages failed: page "${update.pageId}" is updated more than once.`);
      }
      seenUpdateIds.add(update.pageId);
      if (update.name === undefined && update.icon === undefined && update.hidden === undefined) {
        throw new Error(`ToolJet updatePages failed: page "${update.pageId}" has no changed fields.`);
      }
      if (update.name !== undefined && !update.name.trim()) {
        throw new Error(`ToolJet updatePages failed: page "${update.pageId}" has an empty name.`);
      }
      if (update.icon !== undefined && !update.icon.trim()) {
        throw new Error(`ToolJet updatePages failed: page "${update.pageId}" has an empty icon.`);
      }
      const current = pagesById.get(update.pageId);
      if (update.hidden === true && (update.pageId === homePageId || (!homePageId && current?.handle === 'home'))) {
        throw new Error('ToolJet updatePages failed: the Home page cannot be hidden from navigation.');
      }
    }

    const requestedNames = new Map(updates.map((update) => [update.pageId, update.name]));
    const finalNames = pages.map((page) => {
      const kind = page.isPageGroup === true ? 'group' : 'page';
      const name = String(requestedNames.get(String(page.id)) ?? page.name ?? '').trim().toLowerCase();
      return `${kind}:${name}`;
    });
    if (new Set(finalNames).size !== finalNames.length) {
      throw new Error('ToolJet updatePages failed: page names must remain unique.');
    }

    if (order) {
      const orderedIds = new Set(order);
      if (order.length !== pages.length || orderedIds.size !== order.length) {
        throw new Error('ToolJet updatePages failed: order must contain every current page id exactly once.');
      }
      const missing = pages.filter((page) => !orderedIds.has(String(page.id))).map((page) => page.id);
      if (missing.length || order.some((pageId) => !pagesById.has(pageId))) {
        throw new Error('ToolJet updatePages failed: order must contain every current page id exactly once.');
      }
    }

    const fieldUpdates: Array<{ pageId: string; field: string; value: unknown }> = [];
    for (const update of updates) {
      const current = pagesById.get(update.pageId);
      if (update.name !== undefined && update.name !== current.name) {
        fieldUpdates.push({ pageId: update.pageId, field: 'name', value: update.name });
      }
      if (update.icon !== undefined && update.icon !== current.icon) {
        fieldUpdates.push({ pageId: update.pageId, field: 'icon', value: update.icon });
      }
      if (update.hidden !== undefined && pageHiddenNeedsUpdate(current, update.hidden)) {
        fieldUpdates.push({ pageId: update.pageId, field: 'hidden', value: staticBooleanBinding(update.hidden) });
      }
    }

    // ToolJet's page update service accepts one changed field per request.
    await Promise.all(fieldUpdates.map(async ({ pageId, field, value }) => {
      const response = await auth.authedFetch(
        `/api/v2/apps/${params.appId}/versions/${params.versionId}/pages`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pageId, diff: { [field]: value } }),
        }
      );
      await assertOk(response, `updatePages ${pageId}.${field}`);
    }));

    if (order) {
      const diff = Object.fromEntries(order.map((pageId, index) => [pageId, { index }]));
      const response = await auth.authedFetch(
        `/api/v2/apps/${params.appId}/versions/${params.versionId}/pages/reorder`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ diff }),
        }
      );
      await assertOk(response, 'updatePages reorder');
    }

    const refreshed = await getAppVersion(params.appId, params.versionId, 'updatePages.readback');
    const refreshedPages: any[] = refreshed.pages ?? [];
    const refreshedById = new Map(refreshedPages.map((page) => [String(page.id), page]));
    for (const update of updates) {
      const page = refreshedById.get(update.pageId);
      if (update.name !== undefined && page?.name !== update.name) {
        throw new Error(`ToolJet updatePages failed: page "${update.pageId}" name did not persist.`);
      }
      if (update.icon !== undefined && page?.icon !== update.icon) {
        throw new Error(`ToolJet updatePages failed: page "${update.pageId}" icon did not persist.`);
      }
      if (update.hidden !== undefined && isPageHidden(page) !== update.hidden) {
        throw new Error(`ToolJet updatePages failed: page "${update.pageId}" hidden state did not persist.`);
      }
    }
    if (order) {
      for (const [index, pageId] of order.entries()) {
        if (pageOrderIndex(refreshedById.get(pageId)) !== index) {
          throw new Error(`ToolJet updatePages failed: page order did not persist at index ${index}.`);
        }
      }
    }

    return {
      updated_fields: fieldUpdates.length,
      reordered: order !== undefined,
      pages: refreshedPages
        .slice()
        .sort((left, right) => (pageOrderIndex(left) ?? 0) - (pageOrderIndex(right) ?? 0))
        .map((page) => ({
          page_id: page.id,
          name: page.name,
          handle: page.handle,
          icon: page.icon,
          hidden: isPageHidden(page),
          ...(typeof pageOrderIndex(page) === 'number' ? { index: pageOrderIndex(page) } : {}),
        })),
    };
  }

  async function createEvents(params: CreateEventsParams): Promise<{ created: number }> {
    // Each event → { event: { eventId: <trigger>, ref?, ...action }, eventType, attachedTo, index }.
    // index is ordered independently for each source; component sub-elements also scope it by ref,
    // matching EventManager's per-button ordering for Table column buttons.
    const indexBySource: Record<string, number> = {};
    for (const existing of params.existingEvents) {
      if (!existing.sourceId || !existing.target || typeof existing.index !== 'number') continue;
      const raw = existing.event && typeof existing.event === 'object' && !Array.isArray(existing.event)
        ? existing.event as Record<string, unknown>
        : undefined;
      const ref = typeof raw?.ref === 'string' ? raw.ref : '';
      const sourceKey = `${existing.target}:${existing.sourceId}:${ref}`;
      indexBySource[sourceKey] = Math.max(indexBySource[sourceKey] ?? 0, existing.index + 1);
    }
    const events = params.events.map((e) => {
      const sourceKey = `${e.sourceType}:${e.sourceId}:${e.ref ?? ''}`;
      const index = indexBySource[sourceKey] ?? 0;
      indexBySource[sourceKey] = index + 1;
      const action =
        e.action.actionId === 'control-component' && e.action.componentSpecificActionParams === undefined
          ? { ...e.action, componentSpecificActionParams: [] }
          : e.action;
      return {
        // name is NOT NULL server-side (the DTO marks it optional but the column requires it).
        name: e.name ?? `${e.trigger} → ${(e.action.actionId as string) ?? 'action'}`,
        event: { eventId: e.trigger, ...(e.ref ? { ref: e.ref } : {}), ...action },
        eventType: e.sourceType,
        attachedTo: e.sourceId,
        index,
      };
    });
    const res = await auth.authedFetch(`/api/v2/apps/${params.appId}/versions/${params.versionId}/events/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events }),
    });
    await assertOk(res, 'createEvents');
    return { created: events.length };
  }

  let mapsKeyPromise: Promise<boolean | undefined> | undefined;
  async function hasGoogleMapsKey(): Promise<boolean | undefined> {
    mapsKeyPromise ??= (async () => {
      try {
        const res = await auth.authedFetch('/api/config');
        if (!res.ok) return undefined;
        const body = await res.json() as Record<string, unknown>;
        return typeof body.GOOGLE_MAPS_API_KEY === 'string' && body.GOOGLE_MAPS_API_KEY.trim() !== '';
      } catch { return undefined; }
    })();
    return mapsKeyPromise;
  }

  async function getDevelopmentEnvironmentId(): Promise<string> {
    if (!developmentEnvironmentIdPromise) {
      developmentEnvironmentIdPromise = (async () => {
        const res = await auth.authedFetch('/api/app-environments');
        await assertOk(res, 'getDevelopmentEnvironmentId');
        const body = await res.json();
        const envs: Array<{ id: string; name: string }> = Array.isArray(body) ? body : body.environments;
        const dev = envs.find((e) => e.name === 'development');
        if (!dev) {
          throw new Error('ToolJet getDevelopmentEnvironmentId failed: no development environment found');
        }
        return dev.id;
      })().catch((error) => {
        developmentEnvironmentIdPromise = undefined;
        throw error;
      });
    }
    return developmentEnvironmentIdPromise;
  }

  // Identity only, scoped to the authenticated workspace. Never retain connection options here.
  const datasourceIdentities = new Map<string, { name: string; kind: string; type?: unknown }>();
  async function assertDatasourceAllowed(dataSourceId: string, versionId?: string, environmentId?: string): Promise<void> {
    const key = `${await auth.getOrganizationId()}:${dataSourceId}`;
    // App users can run a saved query without permission to inspect connection settings.
    // Prefer the version inventory, which also includes sources already used by the app.
    if (!datasourceIdentities.has(key) && versionId) await listDatasources(versionId);
    const known = datasourceIdentities.get(key);
    if (known) return assertAiDatasource(known);
    // Legacy app-local sources may be absent from the global inventory. Verify their actual
    // identity instead of treating every missing source as Sample.
    await getDatasourceConnectionDetails(dataSourceId, environmentId);
  }

  async function assertQueryDatasourceAllowed(queryId: string, versionId: string, environmentId?: string): Promise<QuerySummary> {
    const query = await getQuery(queryId, versionId);
    if (!query.data_source_id) throw new Error('Cannot verify the saved query datasource; refusing AI access.');
    await assertDatasourceAllowed(query.data_source_id, versionId, environmentId);
    return query;
  }

  async function listDatasources(versionId: string): Promise<Datasource[]> {
    const [orgId, orgSlug, envId] = await Promise.all([
      auth.getOrganizationId(),
      auth.getOrganizationSlug(),
      getDevelopmentEnvironmentId(),
    ]);
    // The route retains versionId for API compatibility, but ToolJet resolves workspace/global sources
    // available to this user + environment; a new app does not need a per-app datasource-link operation.
    const res = await auth.authedFetch(
      `/api/data-sources/${orgId}/environments/${envId}/versions/${versionId}`
    );
    await assertOk(res, 'listDatasources');
    // The API returns fully-hydrated datasource objects (options, plugin, scope, …) — ~22KB in a
    // typical app. The agent only needs identity + a repair URL; strip the rest at runtime (the TS type does
    // NOT strip fields on its own).
    const body = (await res.json()) as { data_sources: Array<Datasource & Record<string, unknown>> };
    for (const source of body.data_sources) {
      datasourceIdentities.set(`${orgId}:${source.id}`, { name: source.name, kind: source.kind, type: source.type });
    }
    return body.data_sources.filter((source) => !isSampleDatasource(source)).map((d) => ({
      id: d.id,
      name: d.name,
      kind: d.kind,
      settings_url: datasourceManagementUrl(orgSlug, d.id),
    }));
  }

  async function createTable(params: CreateTableParams): Promise<CreateTableResult> {
    assertAllowedToolJetDbColumnNames('createTable', params.columns);
    const columnNames = new Set(params.columns.map((column) => column.name));
    for (const foreignKey of params.foreignKeys ?? []) {
      if (foreignKey.columns.length !== foreignKey.referencedColumns.length) {
        throw new Error(
          `ToolJet createTable failed: foreign key columns and referencedColumns must have the same length.`
        );
      }
      const missing = foreignKey.columns.filter((column) => !columnNames.has(column));
      if (missing.length) {
        throw new Error(`ToolJet createTable failed: foreign key references missing local columns: ${missing.join(', ')}`);
      }
    }
    const ownIdError = ownIdColumnError(params.tableName, params.columns);
    if (ownIdError) throw new Error(`ToolJet createTable failed: ${ownIdError}`);
    // With no primary key declared, the caller's own serial `id` IS the generated key the lint assumes: key the table
    // on it instead of prepending a second serial `id` (Postgres refuses that with 42P07 on `<table>_id_seq`).
    const ownId = ownIdColumnWithoutPrimaryKey(params.columns);
    const orgId = await auth.getOrganizationId();
    let cols = params.columns.map((column) => tableColumnDto(column === ownId ? { ...column, primaryKey: true } : column));
    // Every tjdb table needs a primary key; if none was specified, prepend a serial `id`. A table keyed on a business
    // column (item_id, plate) still gets a serial id beside it: some deployments append order=id to update_rows, and
    // held-out reorder and fleet each spent three calls adding it by hand after the compatibility warning.
    if (params.columns.some((column) => column.primaryKey) && !params.columns.some((column) => column.name.toLowerCase() === 'id')) {
      cols = [...cols, { column_name: 'id', data_type: 'serial', constraints_type: { is_not_null: true, is_primary_key: false, is_unique: true } }];
    }
    if (!params.columns.some((column) => column.primaryKey) && !ownId) {
      cols = [
        {
          column_name: 'id',
          data_type: 'serial',
          constraints_type: { is_not_null: true, is_primary_key: true, is_unique: true },
        },
        ...cols,
      ];
    }
    const res = await auth.authedFetch(`/api/tooljet-db/organizations/${orgId}/table`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        table_name: params.tableName,
        columns: cols,
        ...(params.foreignKeys?.length
          ? {
              foreign_keys: params.foreignKeys.map(tableForeignKeyDto),
            }
          : {}),
      }),
    });
    await assertOk(res, 'createTable');
    const body = (await res.json()) as { result: { id: string; table_name: string } };
    return { table_id: body.result.id, table_name: body.result.table_name };
  }

  async function createTables(params: CreateTablesParams): Promise<CreateTableResult[]> {
    const levels = tableCreationLevels(params.tables);
    const created: CreateTableResult[] = [];
    for (const level of levels) {
      // Bound in-flight writes and stop scheduling after a failed batch. Already-started
      // requests must settle so every persisted table remains available for recovery.
      for (let start = 0; start < level.length; start += 4) {
        const batch = level.slice(start, start + 4);
        const settled = await Promise.allSettled(batch.map((table) => createTable(table)));
        const failures: string[] = [];
        let quota: TableQuotaError | undefined;
        settled.forEach((result, index) => {
          if (result.status === 'fulfilled') created.push(result.value);
          else {
            quota ??= tableQuotaError(result.reason);
            failures.push(`${batch[index].tableName}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`);
          }
        });
        if (failures.length) throw new PartialWriteError('createTables', created, failures, quota);
      }
    }
    const byName = new Map(created.map((table) => [table.table_name.toLowerCase(), table]));
    return params.tables.map((table) => byName.get(table.tableName.toLowerCase())!);
  }

  async function addTableColumn(params: AddTableColumnParams): Promise<{ added: boolean }> {
    assertAllowedToolJetDbColumnNames('addTableColumn', [params.column]);
    for (const foreignKey of params.foreignKeys ?? []) {
      if (!foreignKey.columns.includes(params.column.name)) {
        throw new Error(
          `ToolJet addTableColumn failed: foreign key must include the new column "${params.column.name}".`
        );
      }
      if (foreignKey.columns.length !== foreignKey.referencedColumns.length) {
        throw new Error(
          'ToolJet addTableColumn failed: foreign key columns and referencedColumns must have the same length.'
        );
      }
    }
    const orgId = await auth.getOrganizationId();
    const res = await auth.authedFetch(
      `/api/tooljet-db/organizations/${orgId}/table/${encodeURIComponent(params.tableName)}/column`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          column: tableColumnDto(params.column),
          foreign_keys: (params.foreignKeys ?? []).map(tableForeignKeyDto),
        }),
      }
    );
    await assertOk(res, 'addTableColumn');
    return { added: true };
  }

  async function dropTableColumn(params: {
    tableName: string;
    columnName: string;
  }): Promise<{ dropped: boolean }> {
    const orgId = await auth.getOrganizationId();
    const res = await auth.authedFetch(
      `/api/tooljet-db/organizations/${orgId}/table/${encodeURIComponent(params.tableName)}/column/${encodeURIComponent(params.columnName)}`,
      { method: 'DELETE' }
    );
    await assertOk(res, 'dropTableColumn');
    return { dropped: true };
  }

  async function dropTable(params: { tableName: string }): Promise<{ dropped: boolean }> {
    const orgId = await auth.getOrganizationId();
    const res = await auth.authedFetch(
      `/api/tooljet-db/organizations/${orgId}/table/${encodeURIComponent(params.tableName)}`,
      { method: 'DELETE' }
    );
    await assertOk(res, 'dropTable');
    return { dropped: true };
  }

  async function getTableSchema(tableName: string): Promise<SchemaColumn[]> {
    const orgId = await auth.getOrganizationId();
    const res = await auth.authedFetch(
      `/api/tooljet-db/organizations/${orgId}/table/${encodeURIComponent(tableName)}`
    );
    await assertOk(res, 'getTableSchema');
    const body = (await res.json()) as {
      result: {
        columns: Array<{
          column_name: string;
          data_type: string;
          column_default?: unknown;
          configurations?: Record<string, unknown>;
          constraints_type?: { is_primary_key?: boolean; is_not_null?: boolean; is_unique?: boolean };
        }>;
        foreign_keys?: Array<{
          column_names: string[];
          referenced_table_name: string;
          referenced_column_names: string[];
          on_delete?: ForeignKeyAction;
          on_update?: ForeignKeyAction;
        }>;
        configurations?: {
          columns?: {
            column_names?: Record<string, string>;
            configurations?: Record<string, Record<string, unknown>>;
          };
        };
      };
    };
    return body.result.columns.map((c) => {
      const columnUuid = body.result.configurations?.columns?.column_names?.[c.column_name];
      const configurations =
        c.configurations ??
        (columnUuid ? body.result.configurations?.columns?.configurations?.[columnUuid] : undefined);
      return {
        name: c.column_name,
        type: c.data_type,
        isPrimaryKey: !!c.constraints_type?.is_primary_key,
        isNotNull: !!c.constraints_type?.is_not_null,
        isUnique: !!c.constraints_type?.is_unique,
        ...(c.column_default !== undefined ? { defaultValue: c.column_default } : {}),
        ...(configurations ? { configurations } : {}),
        foreignKeys: (body.result.foreign_keys ?? [])
          .filter((foreignKey) => foreignKey.column_names.includes(c.column_name))
          .map((foreignKey) => ({
            columns: foreignKey.column_names,
            referencedTable: foreignKey.referenced_table_name,
            referencedColumns: foreignKey.referenced_column_names,
            ...(foreignKey.on_delete ? { onDelete: foreignKey.on_delete } : {}),
            ...(foreignKey.on_update ? { onUpdate: foreignKey.on_update } : {}),
          })),
      };
    });
  }

  // After a table is created, PostgREST's schema cache can lag behind the DDL, so the first proxy write
  // returns PGRST205 ("Could not find the table ... in the schema cache") — a transient infra race, not
  // an app error. Retry with backoff so seeding waits the cache out instead of failing the phase and
  // handing an unfixable error to the model. Once the cache refreshes, later rows succeed on attempt 0.
  const SCHEMA_CACHE_RETRY_DELAYS_MS = [300, 600, 1200, 2400, 4000];
  // A timed-out POST may already have committed. Bound the wait, but never replay an insert after
  // a transport failure or uncertain server response without server-side idempotency.
  const INSERT_ATTEMPT_TIMEOUT_MS = 45_000;
  const BULK_INSERT_ROWS = 500;
  const UNKNOWN_INSERT_OUTCOME = 'Insert outcome unknown: the row may already have been inserted. ' +
    'Verify persisted rows before retrying; do not replay the whole batch.';

  async function hasRows(tableId: string): Promise<boolean | undefined> {
    try {
      const res = await auth.authedFetch(`/api/tooljet-db/proxy/${encodeURIComponent(tableId)}?limit=1`, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return undefined;
      const body = await res.json();
      return Array.isArray(body) ? body.length > 0 : undefined;
    } catch {
      return undefined;
    }
  }

  async function insertRowViaProxy(tableId: string, row: Record<string, unknown> | Record<string, unknown>[]): Promise<Response> {
    let schemaWaits = 0;
    for (;;) {
      let res: Response;
      try {
        res = await auth.authedFetch(`/api/tooljet-db/proxy/${encodeURIComponent(tableId)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(row),
          signal: AbortSignal.timeout(INSERT_ATTEMPT_TIMEOUT_MS),
        });
      } catch (error) {
        throw new Error(`ToolJet insertRows request failed (${error instanceof Error ? error.name : 'transport error'}). ${UNKNOWN_INSERT_OUTCOME}`);
      }
      if (res.ok) return res;
      if (res.status === 408 || res.status >= 500) {
        const body = await res.text().catch(() => 'Response body unavailable');
        const error = new ToolJetHttpError(res.status, 'insertRows', body);
        error.message += ` ${UNKNOWN_INSERT_OUTCOME}`;
        throw error;
      }
      // Only retry explicit schema-cache rejections, where PostgREST did not execute the insert.
      // The BODY is the discriminator, not the status: ToolJet's proxy wraps PGRST205 as a 409, so
      // gating on 400/404 meant this retry never ran for the case it was written for. Measured
      // 2026-09-14: six partial applies across two models, every one "failed during seed data and
      // create queries" with the table created and zero rows seeded, all carrying PGRST205 in a 409.
      // A 409 is normally a real conflict (duplicate key), which is why the body check stays: only a
      // response that actually names the schema cache is retried.
      if (schemaWaits >= SCHEMA_CACHE_RETRY_DELAYS_MS.length) return res;
      const body = await res.clone().text().catch(() => '');
      if (!/PGRST205|schema cache/i.test(body)) return res; // a real error — let assertOk surface it
      // A server without the proxy fix turns a list into column "0", which PostgREST also words as a schema-cache miss;
      // waiting would not help (insertRows falls back to one row per request).
      if (Array.isArray(row) && /['"]0['"] column|column ['"]0['"]/i.test(body)) return res;
      await new Promise((resolve) => setTimeout(resolve, SCHEMA_CACHE_RETRY_DELAYS_MS[schemaWaits]));
      schemaWaits += 1;
    }
  }

  // Whether this server takes a list of rows in one insert (see insertRows); false after its first rejection.
  let bulkInsertAccepted = true;

  async function insertRows(params: InsertRowsParams): Promise<{ processed_rows: number }> {
    if (!params.rows.length) return { processed_rows: 0 };
    const schema = await getTableSchema(params.tableName);
    const rows = params.rows.map((r) => ({ ...r }));
    const timestampErrors = invalidSeedTimestamps(schema, rows);
    if (timestampErrors.length) throw new Error(`insertRows preflight for "${params.tableName}": ${timestampErrors.join(' ')} No rows in this table batch were inserted.`);
    const generatedPrimaryKey = schema.find(
      (column) => column.isPrimaryKey && (
        /serial/i.test(column.type) || /^nextval\(/i.test(String(column.defaultValue ?? ''))
      )
    );
    if (generatedPrimaryKey && rows.some((row) => generatedPrimaryKey.name in row)) {
      throw new Error(
        `insertRows: omit generated primary key "${generatedPrimaryKey.name}" for table "${params.tableName}". ` +
          'ToolJet will allocate it from the real table sequence; explicit generated ids can collide or desynchronize future inserts.'
      );
    }

    const table = (await listTables()).find((candidate) => candidate.table_name === params.tableName);
    if (!table) throw new Error(`insertRows: ToolJet DB table "${params.tableName}" was not found in the active workspace.`);

    // Rows go up to BULK_INSERT_ROWS per request, in order, so omitted serial keys still take the table's sequence
    // in seed order. Unlike bulk-upload, this path does not upsert on primary-key conflicts. ToolJet's PostgREST proxy
    // used to object-spread POST bodies while validating JSONB values, turning a list of rows into columns "0", "1",
    // ...; a server without that fix rejects the list, PostgREST writes nothing for a rejected statement, and the
    // rows then go one per request as before (one ~180 ms request a row was most of an apply, 2026-10-22).
    //
    // PostgREST rejects a list whose rows have different keys, which sent any batch with an optional column left out of
    // some rows one row per request (7 of 46 seed calls and 188 s in 10 builds, 2026-11-03). So a key a row leaves out
    // goes in as null when the column has no default, which is what leaving it out means. A column with a default keeps
    // its default: rows that differ there go in separate lists, in order.
    alignSeedRowKeys(schema, rows);
    let processedRows = 0;
    while (bulkInsertAccepted && rows.length - processedRows >= 2) {
      const chunk = sameKeysRun(rows, processedRows, BULK_INSERT_ROWS);
      let res: Response;
      try {
        res = await insertRowViaProxy(table.id, chunk);
      } catch (error) {
        if (!processedRows) throw error;
        throw new PartialWriteError('insertRows', [{ processed_rows: processedRows }], [
          `rows ${processedRows + 1}-${processedRows + chunk.length}/${rows.length}: ${error instanceof Error ? error.message : String(error)}`,
        ]);
      }
      if (res.ok) {
        processedRows += chunk.length;
        continue;
      }
      // A rejected statement wrote nothing (a timeout or 5xx, whose outcome is unknown, threw above and is never retried
      // row by row). The rest go one per request, which also names the row at fault. A server without the proxy fix
      // rejects every list, so lists stop for this session.
      if (/['"]0['"] column|column ['"]0['"]/i.test(await res.clone().text().catch(() => ''))) bulkInsertAccepted = false;
      break;
    }
    for (const [index, row] of rows.entries()) {
      if (index < processedRows) continue;
      try {
        const res = await insertRowViaProxy(table.id, row);
        await assertOk(res, 'insertRows');
        processedRows += 1;
      } catch (error) {
        if (!processedRows) throw error;
        throw new PartialWriteError('insertRows', [{ processed_rows: processedRows }], [
          `row ${index + 1}/${rows.length}: ${error instanceof Error ? error.message : String(error)}`,
        ]);
      }
    }
    return { processed_rows: processedRows };
  }

  async function insertRowsBatch(params: InsertRowsBatchParams): Promise<InsertRowsBatchResult[]> {
    const results: InsertRowsBatchResult[] = [];
    for (const table of params.tables) {
      try {
        const result = await insertRows(table);
        results.push({ table_name: table.tableName, processed_rows: result.processed_rows });
      } catch (error) {
        const partialRows = completedPartialWrites<{ processed_rows: number }>(error)
          .reduce((total, result) => total + result.processed_rows, 0);
        if (partialRows) results.push({ table_name: table.tableName, processed_rows: partialRows });
        throw new PartialWriteError('insertRowsBatch', results, [
          `${table.tableName}: ${error instanceof Error ? error.message : String(error)}`,
        ]);
      }
    }
    return results;
  }

  // The query's kind must match its datasource's kind. Resolve it from the datasource list
  // when the caller didn't pass one (so it works for any datasource, not just ToolJet DB).
  async function resolveDatasourceKind(versionId: string, dataSourceId: string): Promise<string> {
    const ds = (await listDatasources(versionId)).find((d) => d.id === dataSourceId);
    if (!ds) throw new Error(`ToolJet createQuery failed: datasource ${dataSourceId} not found for this app version`);
    return ds.kind;
  }

  // Query creates contend on version-scoped backend locks. Keep one in flight per version
  // in this client, including overlapping single/batch calls. Other versions remain independent.
  // This is not a distributed lock; separate MCP processes can still contend.
  const queryCreateTails = new Map<string, Promise<void>>();
  async function createQuery(params: CreateQueryParams, batchCheck?: Promise<{ error: unknown } | undefined>): Promise<CreateQueryResult> {
    const previous = queryCreateTails.get(params.versionId);
    let release!: () => void;
    const tail = new Promise<void>(resolve => { release = resolve; });
    queryCreateTails.set(params.versionId, tail);
    await previous;
    try {
      const failedPreflight = await batchCheck;
      if (failedPreflight) throw failedPreflight.error;
      return await createQueryUnqueued(params);
    } finally {
      release();
      if (queryCreateTails.get(params.versionId) === tail) queryCreateTails.delete(params.versionId);
    }
  }

  async function createQueryUnqueued(params: CreateQueryParams): Promise<CreateQueryResult> {
    assertPersistableQueryToggles(params.options, `ToolJet createQuery refused query "${params.name}"`);
    const kind = params.kind ?? (await resolveDatasourceKind(params.versionId, params.dataSourceId));
    if (kind === 'workflows') {
      params = { ...params, options: normalizeWorkflowQueryOptions(params.options) };
      params = { ...params, options: (await resolveWorkflowReference(auth, params.options, params.versionId)).options };
    }
    await assertDatasourceAllowed(params.dataSourceId, params.versionId);
    // The tools prepare this already (prepareQueryOptionsForWrite); here the editor mode follows a native operation for
    // every caller. Only on a datasource that is ToolJet DB (the check above learned its kind): a supplied kind is the
    // caller's word, and another kind's options are sent as given. Other SQL shapes are not rewritten.
    let warnings: string[] | undefined;
    const sourceKind = datasourceIdentities.get(`${await auth.getOrganizationId()}:${params.dataSourceId}`)?.kind;
    if (kind === 'tooljetdb' && sourceKind === 'tooljetdb') {
      const { options, notes } = normalizeToolJetDbSqlMode(params.options, { aliases: false });
      params = { ...params, options };
      if (notes.length) warnings = [`ToolJet DB query: ${notes.join('; ')}.`];
    }
    const res = await auth.authedFetch(
      `/api/data-queries/data-sources/${params.dataSourceId}/versions/${params.versionId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // folder_id only when asked: a server older than query folders may refuse a property it does not know.
        body: JSON.stringify({ kind, name: params.name, options: params.options, ...(params.folderId ? { folder_id: params.folderId } : {}) }),
      }
    );
    await assertOk(res, 'createQuery');
    const body = (await res.json()) as { id: string; name: string };
    if (kind === 'workflows') {
      try {
        await verifyWorkflowMapping(body.id, params.versionId, params.options);
      } catch (error) {
        throw new PartialWriteError('createQuery', [{ query_id: body.id, name: body.name }], [String(error)]);
      }
    }
    return { query_id: body.id, name: body.name, ...(warnings ? { warnings } : {}) };
  }

  // One model call, N ordered HTTP writes. Preserve partial-write reporting without replaying
  // successful or uncertain writes; serial execution avoids this client's own lock contention.
  async function createQueries(params: CreateQueriesParams): Promise<CreateQueryResult[]> {
    // Reserve the queues immediately, but verify the entire batch before its first write.
    const batchCheck = (async () => {
      const datasources = await listDatasources(params.versionId);
      for (const query of params.queries) {
        if (datasources.find(source => source.id === query.dataSourceId)?.kind === 'workflows') await assertWorkflowQueryTarget(query.options, params.versionId);
      }
      await Promise.all(params.queries.map(q => assertDatasourceAllowed(q.dataSourceId)));
      return undefined;
    })().catch(error => ({ error })); // Handle rejection immediately, even while an earlier write holds the queue.
    const settled = await Promise.allSettled(
      params.queries.map((q) =>
        createQuery({
          versionId: params.versionId,
          dataSourceId: q.dataSourceId,
          name: q.name,
          options: q.options,
          kind: q.kind,
          ...(q.folderId ? { folderId: q.folderId } : {}),
        }, batchCheck)
      )
    );
    const saved = settled.map((result) => result.status === 'fulfilled' ? [result.value] :
      result.reason instanceof PartialWriteError ? result.reason.completed as CreateQueryResult[] : []);
    if (params.onCreated) saved.forEach((queries, index) => queries.forEach((query) => params.onCreated!(index, query)));
    const completed = saved.flat();
    const failures = settled.flatMap((result, index) => result.status === 'rejected'
      ? [`${params.queries[index]!.name}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`]
      : []);
    if (failures.length) throw new PartialWriteError('createQueries', completed, failures);
    return completed;
  }

  function buildComponentDto(spec: ComponentSpec): Record<string, unknown> {
    // Guard: styling nested under `properties` is silently discarded by ToolJet (its renderer
    // reads styles from `definition.styles`). Reject early with an actionable message.
    const misplaced = Object.keys(spec.properties ?? {}).filter((k) => isMisplacedStyleKey(spec.type, k));
    if (misplaced.length) {
      throw new Error(
        `Component "${spec.name}": style keys ${JSON.stringify(misplaced)} were placed under \`properties\`, ` +
          `where ToolJet silently ignores them. Move them to the top-level \`styles\` object instead.`
      );
    }
    // A component-pack widget is stored with its full default definition, the caller's entries winning: the server
    // merges no defaults over pack types, so an omitted property would stay unset (and read as off in the inspector).
    const pack = packDefaultDefinition(spec.type);
    if (pack) {
      // Sample content (array or object literals such as a Table's sample columns) only fills a component given no
      // data of its own: beside the caller's data it would describe someone else's rows.
      const ownData = spec.properties?.data !== undefined;
      const sample = (entry: unknown) => {
        const value = (entry as { value?: unknown } | undefined)?.value;
        return typeof value === 'string' && /^\{\{\s*[[{]/.test(value);
      };
      // A chart's field-name defaults name the sample rows' fields (month, revenue, type, value): beside the caller's
      // data they plot nothing (a bar chart kept "revenue" against rows with "amount", 2026-10-10).
      const sampleField = (key: string) =>
        /Chart$|^ShadSparkline$/.test(spec.type) && [
          'xField',
          'yFields',
          'categoryField',
          'valueField',
          'nameField',
          'barFields',
          'lineFields',
          'rightAxisFields',
          'yField',
          'sizeField',
          'groupField',
          'stageField',
          'xLabel',
          'yLabel',
          'seriesLabels',
        ].includes(key);
      const packProperties = Object.fromEntries(
        Object.entries(pack.properties ?? {}).filter(([key, entry]) => !(ownData && (sample(entry) || sampleField(key))))
      );
      spec = {
        ...spec,
        properties: { ...packProperties, ...(spec.properties ?? {}) },
        styles: { ...(pack.styles ?? {}), ...(spec.styles ?? {}) },
        others: { ...(pack.others ?? {}), ...(spec.others ?? {}) },
      };
    }
    // A component of the published library (Lib_*): stored as LibraryComponent with the library named (libraryPack.ts).
    spec = downgradeFlexForLibrary(toLibraryComponent(spec));
    const dto: Record<string, unknown> = {
      name: spec.name,
      type: spec.type,
      // A FlexContainer grows with its children unless the author fixes its height: with dynamic height off, a row or
      // card whose children grew scrolled inside or clipped them (Air India fleet build, 2026-10-09).
      // ToolJet gives a FlexContainer the UI 2.0 layout only when it carries layoutVersion '2', and the server adds no
      // defaults on create, so the MCP writes it, with Equal heights on, as the widget's default definition does.
      properties:
        spec.type === 'FlexContainer'
          ? {
              dynamicHeight: { value: '{{true}}' },
              layoutVersion: { value: '2' },
              equalHeights: { value: '{{true}}' },
              ...(spec.properties ?? {}),
            }
          : spec.properties,
      // A FlexContainer is layout: invisible unless the author gives it a surface (cardStyle 'shadcnCard', or a
      // background or border). ToolJet's own default draws every row and column as a bordered box.
      styles:
        spec.type === 'FlexContainer'
          ? { backgroundColor: { value: 'transparent' }, borderColor: { value: 'transparent' }, ...(spec.styles ?? {}) }
          : spec.styles ?? {},
      validation: spec.validation ?? {},
      // Device visibility defaults, as a drag and drop sets them. The server fills these for its own widget types but
      // not for types it has no defaults for, which then count as hidden on desktop.
      others: { showOnDesktop: { value: '{{true}}' }, showOnMobile: { value: '{{false}}' }, ...(spec.others ?? {}) },
      // The editor always sends these two sections. For a widget type the server has no defaults for (for example
      // the UI 2.0 widgets) an omitted section is stored as null, and one null section stops the page loading.
      general: {},
      generalStyles: { boxShadow: { value: '0px 0px 0px 0px #00000040' } },
    };
    // layouts are keyed by resolution type (desktop/mobile) — a flat {top,left,...} returns 422
    // "invalid input value for enum layout_type". Explicit per-resolution `layouts` wins; otherwise
    // the flat `layout` convenience is applied to both.
    const desktop = spec.layouts?.desktop ?? spec.layout;
    const mobile = spec.layouts?.mobile ?? spec.layout;
    if (desktop || mobile) {
      dto.layouts = { ...(desktop ? { desktop } : {}), ...(mobile ? { mobile } : {}) };
    }
    return dto;
  }

  // Batch: create many components on one page in a SINGLE request. ToolJet's create endpoint
  // takes a diff MAP keyed by component id, so N components = one HTTP call.
  async function createComponents(
    params: CreateComponentsParams
  ): Promise<Array<CreateComponentResult & { name: string }>> {
    const references = indexComponentReferences(params.components);
    if (references.errors.length) throw new Error(`createComponents: ${references.errors.join(' ')}`);
    const entries = params.components.map((spec) => ({ id: spec.id ?? randomUUID(), spec }));
    const refToId = new Map(entries.map((entry) => [componentRef(entry.spec), entry.id]));
    const diff: Record<string, unknown> = {};
    // A pack widget's slots are stored suffixed, so a child needs its parent's type: from this batch, else from the
    // page as already read (a child added to a pack card that is already there: review, 2026-11-11, its text was saved
    // on the bare id and never shown), else as the caller passed it (an in-place page replace knows every type).
    // add_components and add_component_batches pass the page they read; apply_app_phase passes parentType.
    const typeById = new Map<string, string | undefined>(
      (params.pageComponents ?? []).map((component) => [component.id, component.type] as [string, string | undefined])
    );
    for (const e of entries) typeById.set(e.id, e.spec.type);
    // A child of a pack widget goes in a slot the widget draws (packSlots.ts), checked against the widget as this batch
    // or the page has it; a parent known only by its type keeps its item slots open.
    const parentFacts = new Map<string, { name?: string; properties?: unknown }>(
      (params.pageComponents ?? []).map((component) => [
        component.id,
        { name: (component as { name?: string }).name, properties: component.properties },
      ])
    );
    for (const e of entries) parentFacts.set(e.id, { name: e.spec.name, properties: e.spec.properties });
    const slotErrors: string[] = [];
    for (const e of entries) {
      if (e.spec.parent && e.spec.parentRef) {
        throw new Error(`createComponents "${e.spec.name}": set EITHER parent or parentRef, not both.`);
      }
      const dto = buildComponentDto(e.spec);
      const resolvedParent = e.spec.parentRef ? refToId.get(e.spec.parentRef) : e.spec.parent;
      if (e.spec.parentRef && !resolvedParent) {
        throw new Error(
          `createComponents "${e.spec.name}": parentRef "${e.spec.parentRef}" does not match a clientRef in this batch.`
        );
      }
      if (e.spec.slotName && !resolvedParent) {
        throw new Error(`createComponents "${e.spec.name}": slotName requires parent or parentRef.`);
      }
      if (resolvedParent) {
        const decoded = decodeComponentParent(resolvedParent);
        const parentType = typeById.get(decoded.parentId) ?? e.spec.parentType;
        let slotName = e.spec.slotName;
        if (isPackContainerType(parentType)) {
          // A parent given as one of its canvases ("<id>-panel_a") names that slot.
          const named = slotName ?? (resolvedParent !== decoded.parentId ? decoded.slotName : undefined);
          const facts = parentFacts.get(decoded.parentId);
          const slot = resolvePackSlot(
            { id: decoded.parentId, name: facts?.name, type: parentType, properties: facts?.properties },
            named,
            e.spec.name,
            { propertiesKnown: !!facts }
          );
          if (!slot.ok) {
            slotErrors.push(slot.error);
            continue;
          }
          slotName = slot.slotName;
        }
        dto.parent = encodeComponentParent(resolvedParent, slotName, parentType);
      }
      // A Form submits when the Button whose component id is buttonToSubmit is clicked (Form.jsx); a plan names that
      // Button by its client ref (or its name when it has none), as lint checks, and ids are made here.
      const submit = e.spec.type === 'Form' ? (dto.properties as Record<string, { value?: unknown }> | undefined)?.buttonToSubmit : undefined;
      const submitId = submit && typeof submit.value === 'string'
        ? refToId.get(submit.value)
        : undefined;
      if (submit && submitId) {
        dto.properties = { ...(dto.properties as Record<string, unknown>), buttonToSubmit: { ...submit, value: submitId } };
      }
      diff[e.id] = dto;
    }
    if (slotErrors.length) {
      throw new Error(`createComponents: ${slotErrors.join(' ')} (Nothing was saved: refused before any write.)`);
    }

    // FlexContainer renders its children in properties.childOrder order (ids), not by grid position. A container
    // created here gets its children in request order, after any order the caller set; a child added under a
    // container that already exists is appended to that container's stored order (a second write, below).
    const batchIds = new Set(entries.map((e) => e.id));
    const flexEntries = entries.map((e) => ({
      id: e.id,
      type: e.spec.type,
      parentId: flexBodyParentId((diff[e.id] as { parent?: string }).parent),
    }));
    const explicitOrders = new Map(entries
      .filter((e) => isFlexContainerType(e.spec.type) && e.spec.properties?.childOrder !== undefined)
      .map((e) => {
        const raw = e.spec.properties.childOrder as { value?: unknown } | unknown[];
        const value = Array.isArray(raw) ? raw : raw?.value;
        return [e.id, Array.isArray(value) ? value : []] as const;
      }));
    const nameToId = new Map(entries.map((e) => [e.spec.name, e.id]));
    const orders = batchChildOrders(flexEntries, explicitOrders, (ref) => refToId.get(ref) ?? nameToId.get(ref));
    for (const [id, order] of orders) {
      const dto = diff[id] as { properties?: Record<string, unknown> };
      dto.properties = { ...(dto.properties ?? {}), childOrder: childOrderProperty(order) };
    }
    const additions = flexEntries.flatMap((e) =>
      e.parentId && !batchIds.has(e.parentId) ? [{ parentId: e.parentId, childId: e.id }] : []);

    const res = await auth.authedFetch(`/api/v2/apps/${params.appId}/versions/${params.versionId}/components`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_user_switched_version: false, pageId: params.pageId, diff }),
    });
    await assertOk(res, 'createComponents');
    const created = entries.map((e) => ({ component_id: e.id, name: e.spec.name }));
    await pinWrittenLibraries(params.appId, params.versionId, Object.values(diff) as Array<{ properties?: unknown }>);
    // Read after the create, so the page read never holds up or precedes the write.
    let pageComponents = params.pageComponents;
    if (additions.length && !pageComponents) {
      // Only FlexContainer parents need their stored order; when the page cannot be read, no order is appended.
      const summary = await getAppSummary(params.appId, params.versionId).catch(() => undefined);
      pageComponents = summary?.pages.find((page) => page.id === params.pageId)?.components ?? [];
    }
    const appended = additions.length ? appendedChildOrders(pageComponents ?? [], additions) : new Map<string, string[]>();
    if (appended.size) {
      try {
        await writeFlexChildOrders(params.appId, params.versionId, params.pageId, appended);
      } catch (err) {
        throw new PartialWriteError('createComponents', created, [
          `FlexContainer child order (${[...appended.keys()].join(', ')}): ${err instanceof Error ? err.message : String(err)}. ` +
            'The components exist; set the container\'s childOrder with update_components.',
        ], err);
      }
    }
    return created;
  }

  /** A library component draws only while its version pins the library, and only create_app used to write the pin, so
   *  an app that started elsewhere drew empty Slots. Each version and library is checked once per client. A failure
   *  never fails the write: the components exist, and validate_app reports the missing pin. */
  const pinChecks = new Map<string, Promise<void>>();
  function pinWrittenLibraries(appId: string, versionId: string, components: Array<{ properties?: unknown }>): Promise<unknown> {
    const wanted = missingLibraryPins(components, {});
    if (!wanted) return Promise.resolve();
    const fresh = Object.keys(wanted).filter((id) => !pinChecks.has(`${versionId}:${id}`));
    const check = fresh.length
      ? (async () => {
          const settings = await getAppSettings(appId, versionId);
          const stored = settings.global_settings.customComponentLibraries;
          const pins = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
          const missing = missingLibraryPins(components, pins);
          if (missing) {
            await updateAppSettings({ appId, versionId, globalSettings: { customComponentLibraries: { ...pins, ...missing } } });
          }
        })().catch(() => { for (const id of fresh) pinChecks.delete(`${versionId}:${id}`); })
      : Promise.resolve();
    for (const id of fresh) pinChecks.set(`${versionId}:${id}`, check);
    return Promise.all(Object.keys(wanted).map((id) => pinChecks.get(`${versionId}:${id}`)));
  }

  /** Persist FlexContainer child orders. The server merges arrays index by index for this widget, which is safe:
   *  ToolJet's renderer drops unknown and repeated ids from childOrder, so a shorter order cannot reorder. */
  async function writeFlexChildOrders(appId: string, versionId: string, pageId: string, orders: Map<string, string[]>): Promise<void> {
    const diff = Object.fromEntries([...orders].map(([id, order]) => [
      id, { component: { definition: { properties: { childOrder: childOrderProperty(order) } } } },
    ]));
    const res = await auth.authedFetch(`/api/v2/apps/${appId}/versions/${versionId}/components`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_user_switched_version: false, pageId, diff }),
    });
    await assertOk(res, 'writeFlexChildOrders');
  }

  async function createComponent(params: CreateComponentParams): Promise<CreateComponentResult> {
    const [r] = await createComponents({
      appId: params.appId,
      versionId: params.versionId,
      pageId: params.pageId,
      components: [
        {
          name: params.name,
          type: params.type,
          properties: params.properties,
          styles: params.styles,
          validation: params.validation,
          others: params.others,
          layout: params.layout,
          layouts: params.layouts,
        },
      ],
    });
    return { component_id: r.component_id };
  }

  // Update = PUT /components. The diff value is wrapped in `component` (NOT the flat create shape) and
  // partial: send only changed leaves under `definition`. Server deep-merges, except arrays (Table
  // columns / dropdown options) which it REPLACES. Renames/reparents go as raw column changes with no
  // `definition` key. pageId is required by the DTO even though the update handler ignores it.
  async function updateComponents(params: UpdateComponentsParams): Promise<{ updated: number }> {
    const diff: Record<string, unknown> = {};
    for (const u of params.updates) {
      const hasDef = hasNonEmptyDefinition(u.definition);
      const hasRaw = u.name !== undefined || u.parent !== undefined || u.slotName !== undefined;
      if (!hasDef && !hasRaw) {
        // Never PUT an empty diff: ToolJet answers 200 without writing and the caller would report
        // it as updated. Observed live when a patch was sent outside `definition` and stripped.
        throw new Error(
          `updateComponents "${u.componentId}": nothing to update. Provide a non-empty definition ` +
            '(properties/styles/validation/others) or a name/parent change.'
        );
      }
      if (hasDef && hasRaw) {
        throw new Error(
          `updateComponents "${u.componentId}": set EITHER definition (properties/styles/…) OR name/parent/slotName ` +
            `in one entry — ToolJet applies only one path. Split into two update calls.`
        );
      }
      if (u.slotName !== undefined && u.parent === undefined) {
        throw new Error(`updateComponents "${u.componentId}": slotName requires parent.`);
      }
      if (hasDef) {
        // An update carries no type: only FlexContainer has these keys (libraryPack.ts downgradeFlexForLibrary).
        const definition = u.definition as { properties?: Record<string, unknown> } | undefined;
        const properties = definition?.properties
          ? downgradeFlexForLibrary({ type: 'FlexContainer', properties: definition.properties as Record<string, unknown> }).properties
          : undefined;
        diff[u.componentId] = { component: { definition: properties ? { ...definition, properties } : u.definition } };
      } else {
        diff[u.componentId] = {
          component: {
            ...(u.name !== undefined ? { name: u.name } : {}),
            ...(u.parent !== undefined ? { parent: encodeComponentParent(u.parent, u.slotName, u.parentType) } : {}),
          },
        };
      }
    }
    const res = await auth.authedFetch(
      `/api/v2/apps/${params.appId}/versions/${params.versionId}/components`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_user_switched_version: false, pageId: params.pageId, diff }),
      }
    );
    await assertOk(res, 'updateComponents');
    return { updated: params.updates.length };
  }

  // Delete = DELETE /components with a JSON body whose `diff` is a bare array of component ids.
  async function listComponentLibraries() {
    const res = await auth.authedFetch('/api/custom-component-libraries');
    await assertOk(res, 'listComponentLibraries');
    const body = (await res.json()) as unknown;
    return (Array.isArray(body) ? body : ((body as { libraries?: unknown[] })?.libraries ?? [])) as import('./packCatalog.js').InstalledLibrary[];
  }

  async function listBuiltinPacks() {
    const res = await auth.authedFetch('/api/builtin-packs');
    // An older server has no such route (404): its packs are custom-component libraries.
    if (!res.ok) return null;
    const body = (await res.json()) as unknown;
    if (!Array.isArray(body)) return null;
    const packs = body as import('./packCatalog.js').BuiltinPackInfo[];
    return Promise.all(
      packs.map(async (info) => {
        const file = await auth.authedFetch(
          `/api/builtin-packs/${encodeURIComponent(info.pack)}/${encodeURIComponent(info.hash)}/manifest.json`,
        );
        const manifest = file.ok ? ((await file.json()) as import('./packCatalog.js').InstalledLibrary['manifest']) : null;
        return { info, manifest };
      }),
    );
  }

  async function deleteComponents(params: DeleteComponentsParams): Promise<{ deleted: number }> {
    const res = await auth.authedFetch(
      `/api/v2/apps/${params.appId}/versions/${params.versionId}/components`,
      {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          is_user_switched_version: false,
          pageId: params.pageId,
          diff: params.componentIds,
        }),
      }
    );
    await assertOk(res, 'deleteComponents');
    return { deleted: params.componentIds.length };
  }

  // Move/resize = PUT /components/layout; diff keyed by id → { layouts:{desktop?,mobile?}, component?:{parent} }.
  async function updateLayouts(params: UpdateLayoutsParams): Promise<{ updated: number }> {
    const diff: Record<string, unknown> = {};
    for (const l of params.layouts) {
      if (!l.desktop && !l.mobile && l.parent === undefined) {
        throw new Error(
          `updateLayouts "${l.componentId}": nothing to update. Provide desktop and/or mobile rects, or a parent change.`
        );
      }
      const entry: Record<string, unknown> = {
        layouts: {
          ...(l.desktop ? { desktop: l.desktop } : {}),
          ...(l.mobile ? { mobile: l.mobile } : {}),
        },
      };
      if (l.slotName !== undefined && l.parent === undefined) {
        throw new Error(`updateLayouts "${l.componentId}": slotName requires parent.`);
      }
      if (l.parent !== undefined) entry.component = { parent: encodeComponentParent(l.parent, l.slotName, l.parentType) };
      diff[l.componentId] = entry;
    }
    const res = await auth.authedFetch(
      `/api/v2/apps/${params.appId}/versions/${params.versionId}/components/layout`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_user_switched_version: false, pageId: params.pageId, diff }),
      }
    );
    await assertOk(res, 'updateLayouts');
    return { updated: params.layouts.length };
  }

  // Update query = PATCH /:id/versions/:versionId. `options` REPLACES the stored options wholesale.
  async function updateQuery(params: UpdateQueryParams): Promise<{ query_id: string; warnings?: string[] }> {
    assertPersistableQueryToggles(params.options, `ToolJet updateQuery refused query "${params.queryId}"`);
    const query = await assertQueryDatasourceAllowed(params.queryId, params.versionId);
    // A bare-ID update only learns the saved kind at this point.
    // ToolJet DB: a SQL query saved without activeTab "SQL mode" opens in the editor in GUI mode (toolJetDbSqlMode.ts).
    // Only activeTab is set (aliases off): nothing is removed or renamed, and GUI queries are left as they are.
    const modeNotes: string[] = [];
    if (query.kind === 'tooljetdb') {
      const sqlMode = normalizeToolJetDbSqlMode(params.options, { aliases: false });
      params = { ...params, options: sqlMode.options };
      modeNotes.push(...sqlMode.notes);
    }
    if (query.kind === 'runpy') {
      const message = runpyReturnError(params.options.code);
      if (message) throw new Error(message);
    }
    if (query.kind === 'workflows') {
      params = { ...params, options: normalizeWorkflowQueryOptions(params.options) };
      params = { ...params, options: (await resolveWorkflowReference(auth, params.options, params.versionId)).options };
    }
    const body: Record<string, unknown> = { options: params.options };
    if (params.name !== undefined) body.name = params.name;
    const res = await auth.authedFetch(
      `/api/data-queries/${params.queryId}/versions/${params.versionId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }
    );
    await assertOk(res, 'updateQuery');
    if (query.kind === 'workflows') {
      try { await verifyWorkflowMapping(params.queryId, params.versionId, params.options); }
      catch (error) { throw new PartialWriteError('updateQuery', [{ query_id: params.queryId, datasource_id: query.data_source_id }], [String(error)]); }
    }
    return { query_id: params.queryId, ...(modeNotes.length ? { warnings: [`ToolJet DB query: ${modeNotes.join('; ')}.`] } : {}) };
  }

  async function verifyWorkflowMapping(queryId: string, versionId: string, options: Record<string, unknown>): Promise<void> {
    try {
      const saved = await getQuery(queryId, versionId);
      if (saved.kind !== 'workflows' || !workflowMappingMatches(options, saved.options)) {
        throw new Error('Saved workflow target differs from the requested mapping.');
      }
    } catch (error) {
      throw new Error(`Query ${queryId} was written, but its workflow mapping could not be verified. ` +
        `Inspect this query and repair it in place; do not recreate it. ${String(error)}`);
    }
  }


  async function assertWorkflowQueryTarget(raw: Record<string, unknown>, consumerVersionId?: string): Promise<void> {
    await resolveWorkflowReference(auth, raw, consumerVersionId);
  }

  async function updateQueryDatasource(params: {
    queryId: string;
    versionId: string;
    dataSourceId: string;
  }): Promise<void> {
    // Repointing away from a sample source remains possible; only the destination is authorized.
    await assertDatasourceAllowed(params.dataSourceId, params.versionId);
    const res = await auth.authedFetch(
      `/api/data-queries/${params.queryId}/versions/${params.versionId}/data-source`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data_source_id: params.dataSourceId }),
      }
    );
    await assertOk(res, 'updateQueryDatasource');
  }

  async function deleteQuery(params: { queryId: string; versionId: string }): Promise<{ deleted: boolean }> {
    const res = await auth.authedFetch(
      `/api/data-queries/${params.queryId}/versions/${params.versionId}`,
      { method: 'DELETE' }
    );
    await assertOk(res, 'deleteQuery');
    return { deleted: true };
  }

  async function deletePage(params: DeletePageParams): Promise<{ deleted: boolean }> {
    const res = await auth.authedFetch(
      `/api/v2/apps/${params.appId}/versions/${params.versionId}/pages`,
      {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pageId: params.pageId,
          deleteAssociatedPages: params.deleteAssociatedPages ?? false,
        }),
      }
    );
    await assertOk(res, 'deletePage');
    return { deleted: true };
  }

  async function getQueries(versionId: string): Promise<QuerySummary[]> {
    const res = await auth.authedFetch(`/api/data-queries/${versionId}`);
    await assertOk(res, 'getQueries');
    const body = (await res.json()) as { data_queries?: QuerySummary[] };
    const orgSlug = await auth.getOrganizationSlug();
    return (body.data_queries ?? []).map((query) => ({
      ...query,
      ...(query.data_source_id
        ? { datasource_settings_url: datasourceManagementUrl(orgSlug, query.data_source_id) }
        : {}),
    }));
  }

  async function listQueryFolders(versionId: string): Promise<QueryFoldersResponse> {
    const res = await auth.authedFetch(`/api/data-query-folders?appVersionId=${encodeURIComponent(versionId)}`);
    await assertOk(res, 'listQueryFolders');
    const parsed = queryFoldersResponse.safeParse(await res.json());
    if (!parsed.success) throw new Error('Unexpected query folders response from ToolJet.');
    return parsed.data;
  }

  async function createQueryFolder(versionId: string, name: string): Promise<{ id: string; name: string }> {
    const res = await auth.authedFetch('/api/data-query-folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, appVersionId: versionId }),
    });
    await assertOk(res, 'createQueryFolder');
    const body = (await res.json()) as { folder?: { id?: unknown; name?: unknown } };
    if (typeof body.folder?.id !== 'string') throw new Error('Unexpected create query folder response from ToolJet.');
    return { id: body.folder.id, name: typeof body.folder.name === 'string' ? body.folder.name : name };
  }

  async function renameQueryFolder(folderId: string, name: string): Promise<void> {
    const res = await auth.authedFetch(`/api/data-query-folders/${encodeURIComponent(folderId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    await assertOk(res, 'renameQueryFolder');
  }

  async function deleteQueryFolder(folderId: string): Promise<void> {
    const res = await auth.authedFetch(`/api/data-query-folders/${encodeURIComponent(folderId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      // folder_and_queries would delete the queries without delete_query's reference checks: never sent.
      body: JSON.stringify({ mode: 'folder_only' }),
    });
    await assertOk(res, 'deleteQueryFolder');
  }

  async function reorderQueryFolderItems(items: FolderReorderItem[]): Promise<void> {
    const res = await auth.authedFetch('/api/data-query-folders/batch-reorder', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    await assertOk(res, 'reorderQueryFolderItems');
  }

  async function getQuery(queryId: string, versionId: string): Promise<QuerySummary> {
    const query = (await getQueries(versionId)).find((candidate) => candidate.id === queryId);
    if (!query) throw new Error(`ToolJet getQuery failed: query ${queryId} not found in version ${versionId}`);
    return query;
  }

  // Run a SAVED query and return its result — the browser-free way to see real rows. Executes the query
  // as stored in the DB; `options:{}` avoids persisting anything back. Response { status:'ok', data:[…] }
  // on success, { status:'failed', message } on error — HTTP is 200 either way, so callers inspect status.
  async function runQuery(params: {
    queryId: string;
    versionId: string;
    environmentId?: string;
    /** Values for the query's {{ }} bindings, keyed as ToolJet looks them up (see staticBindings.ts). */
    resolvedOptions?: Record<string, unknown>;
  }): Promise<RunQueryResult> {
    await assertQueryDatasourceAllowed(params.queryId, params.versionId, params.environmentId);
    const envId = params.environmentId ?? (await getDevelopmentEnvironmentId());
    const res = await auth.authedFetch(
      `/api/data-queries/${params.queryId}/versions/${params.versionId}/run/${envId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolvedOptions: params.resolvedOptions ?? {}, options: {} }),
      }
    );
    await assertOk(res, 'runQuery');
    return (await res.json()) as RunQueryResult;
  }

  async function invokeDatasourceMethod(params: InvokeDatasourceMethodParams): Promise<RunQueryResult> {
    await assertDatasourceAllowed(params.dataSourceId, undefined, params.environmentId);
    const environmentId = params.environmentId ?? (await getDevelopmentEnvironmentId());
    const res = await auth.authedFetch(`/api/data-sources/${params.dataSourceId}/invoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        method: params.method,
        environmentId,
        ...(params.args ? { args: params.args } : {}),
      }),
    });
    await assertOk(res, 'invokeDatasourceMethod');
    return (await res.json()) as RunQueryResult;
  }

  /** Read installed plugin API metadata through the authenticated spec route. */
  async function getPluginSpec(pluginKind: string, specName: string): Promise<string> {
    const res = await auth.authedFetch(`/api/plugins/specs/${encodeURIComponent(pluginKind)}/${encodeURIComponent(specName)}`);
    await assertOk(res, 'getPluginSpec');
    return res.text();
  }

  async function specCacheScope(): Promise<string | undefined> {
    let workspace: string;
    try {
      workspace = await auth.getOrganizationId();
    } catch {
      return undefined;
    }
    if (!workspace) return undefined;
    let server: string;
    try {
      const url = new URL(config.apiUrl);
      server = url.origin + (url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, ''));
    } catch {
      return undefined;
    }
    return JSON.stringify([server, workspace]);
  }

  /** Read one saved datasource's stored connection configuration for an environment.
   *
   *  Deliberately NOT taken from listDatasources: that response passes through ToolJet's
   *  decamelizeKeys, which rewrites option KEYS as well as envelope fields — `apiKey` becomes
   *  `api_key` for the 18 kinds whose manifests use camelCase (openai, mssql `instanceName`,
   *  cosmosdb `endPoint`, …). Posting those back would test a config the plugin cannot read and
   *  report a healthy source as broken. This route returns the entity unmodified. */
  async function getDatasourceConnectionDetails(
    dataSourceId: string,
    environmentId?: string
  ): Promise<DatasourceConnectionDetails> {
    const envId = environmentId ?? (await getDevelopmentEnvironmentId());
    const res = await auth.authedFetch(
      `/api/data-sources/${encodeURIComponent(dataSourceId)}/environment/${encodeURIComponent(envId)}`
    );
    await assertOk(res, 'getDatasourceConnectionDetails');
    const body = (await res.json()) as Record<string, any>;
    assertAiDatasource(body);
    if (body.id !== dataSourceId || typeof body.name !== 'string' || typeof body.kind !== 'string') {
      throw new Error('Cannot verify datasource identity; refusing AI access.');
    }
    datasourceIdentities.set(`${await auth.getOrganizationId()}:${dataSourceId}`, {
      name: body.name, kind: body.kind, type: body.type,
    });
    const pluginId = body.pluginId ?? body.plugin_id ?? undefined;
    return {
      kind: body.kind,
      ...(pluginId ? { pluginId } : {}),
      options: (body.options ?? {}) as Record<string, unknown>,
    };
  }

  async function datasourceKind(dataSourceId: string): Promise<string | undefined> {
    const known = datasourceIdentities.get(`${await auth.getOrganizationId()}:${dataSourceId}`);
    return known?.kind ?? (await getDatasourceConnectionDetails(dataSourceId)).kind;
  }

  /** Run ToolJet's own connection test for a saved datasource — the same call the datasource
   *  settings page makes. Options are the stored ones; a caller never supplies its own, so no
   *  credential passes through this process. */
  async function testDatasourceConnection(
    params: TestDatasourceConnectionParams
  ): Promise<ConnectionTestResult> {
    await assertDatasourceAllowed(params.dataSourceId, undefined, params.environmentId);
    const environmentId = params.environmentId ?? (await getDevelopmentEnvironmentId());
    const res = await auth.authedFetch(
      `/api/data-sources/${encodeURIComponent(params.dataSourceId)}/test-connection`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: params.kind,
          options: params.options,
          environment_id: environmentId,
          // ToolJet validates plugin_id as a UUID; core datasources have none, so it must be
          // omitted rather than sent as null.
          ...(params.pluginId ? { plugin_id: params.pluginId } : {}),
        }),
      }
    );
    await assertOk(res, 'testDatasourceConnection');
    return (await res.json()) as ConnectionTestResult;
  }

  async function listEvents(params: {
    appId: string;
    versionId: string;
    sourceId?: string;
  }): Promise<EventSummary[]> {
    const qs = params.sourceId ? `?sourceId=${encodeURIComponent(params.sourceId)}` : '';
    const res = await auth.authedFetch(
      `/api/v2/apps/${params.appId}/versions/${params.versionId}/events${qs}`
    );
    await assertOk(res, 'listEvents');
    const body = (await res.json()) as any[];
    return (Array.isArray(body) ? body : []).map((e) => ({
      id: e.id,
      name: e.name,
      index: e.index,
      event: e.event,
      sourceId: e.sourceId,
      target: e.target,
    }));
  }

  // Update = PUT /events, body { events:[{event_id, diff}], updateType }. For 'update' the server reads
  // diff.name + diff.event (name becomes null if omitted); for 'reorder' it reads diff.index.
  async function updateEvents(params: UpdateEventsParams): Promise<{ updated: number }> {
    const updateType = params.updateType ?? 'update';
    const events = params.events.map((e) =>
      updateType === 'reorder'
        ? { event_id: e.eventId, diff: { index: e.index } }
        : {
            event_id: e.eventId,
            diff: {
              name: e.name,
              event: e.event,
              ...(e.index !== undefined ? { index: e.index } : {}),
            },
          }
    );
    const res = await auth.authedFetch(
      `/api/v2/apps/${params.appId}/versions/${params.versionId}/events`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ events, updateType }),
      }
    );
    await assertOk(res, 'updateEvents');
    return { updated: params.events.length };
  }

  async function deleteEvent(params: {
    appId: string;
    versionId: string;
    eventId: string;
  }): Promise<{ deleted: boolean }> {
    const app = await getAppVersion(params.appId, params.versionId, 'deleteEvent.read', { write: true });
    // The DELETE endpoint can return success even when no handler matched this draft.
    if (Array.isArray(app.events) && !app.events.some((event: { id: string }) => sameVersionId(event.id, params.eventId))) {
      throw new Error(`No event "${params.eventId}" in version "${params.versionId}". Nothing was deleted.`);
    }
    const res = await auth.authedFetch(
      `/api/v2/apps/${params.appId}/versions/${params.versionId}/events/${params.eventId}`,
      { method: 'DELETE' }
    );
    await assertOk(res, 'deleteEvent');
    return { deleted: true };
  }

  return {
    appVersions: createAppVersionLifecycle(auth, getApp),
    assertWorkflowQueryTarget,
    workflows: createWorkflowClient(auth, config, { assertDatasourceAllowed, getQueries, listDatasources, createQuery, updateQuery, deleteQuery, getDevelopmentEnvironmentId }),
    listWorkspaces,
    useWorkspace,
    listWorkspaceApps,
    listWorkspaceFolders,
    listWorkspaceUsers,
    listWorkspaceGroups,
    getWorkspaceGroup,
    listWorkspaceGroupMembers,
    createWorkspaceGroup,
    renameWorkspaceGroup,
    deleteWorkspaceGroup,
    removeWorkspaceGroupMember,
    updateWorkspaceGroupPermissions,
    duplicateWorkspaceGroup,
    listWorkspaceGroupAccess,
    listWorkspaceGroupResources,
    writeWorkspaceGroupAccess,
    inviteWorkspaceUser,
    updateWorkspaceUser,
    setWorkspaceUserArchived,
    branchId: config.branchId,
    createApp,
    async listWorkspaceBranches() {
      const res = await auth.authedFetch('/api/workspace-branches');
      if (res.status === 404) return { branches: [], is_multi_branching_enabled: false };
      await assertOk(res, 'listWorkspaceBranches');
      const body = await res.json();
      return {
        branches: body.branches.map((branch: any) => ({ id: branch.id, name: branch.name, is_default: branch.isDefault })),
        active_branch_id: branchIdFor(config) ?? body.activeBranchId,
        is_multi_branching_enabled: body.isMultiBranchingEnabled,
      };
    },
    createAppVersion,
    switchAppVersion,
    releaseApp,
    renameApp,
    getApp,
    codeSourceAccess,
    appTestsInPlan,
    codeSourceFiles,
    getAppSummary,
    getQueryAppSummary,
    codeAppsRefuseScripts,
    listAppPermissionSubjects,
    getLicenseFeatureAccess,
    getAppPermission,
    setAppPermission,
    clearAppPermission,
    getAppSettings,
    listAppThemes,
    createAppTheme,
    setDefaultAppTheme,
    updateAppThemeDefinition,
    renameAppTheme,
    deleteAppTheme,
    updateAppSettings,
    getComponent,
    createPage,
    createPages,
    updatePages,
    deletePage,
    createEvents,
    hasGoogleMapsKey,
    viewerSession: (appId?: string) => auth.viewerSession?.(appId) ?? Promise.resolve(undefined),
    renderAuditGrant: config.isOAuthDelegation ? `${config.apiUrl}\0${config.oauthGrantId}` : undefined,
    browserRenderOrigin: config.isOAuthDelegation ? new URL(config.viewerUrl || config.appUrl).origin : undefined,
    editingVersionName: async (appId: string) => ((await getApp(appId))?.editing_version?.name as string | undefined) ?? undefined,
    getDevelopmentEnvironmentId,
    listDatasources,
    listTables,
    createTable,
    createTables,
    addTableColumn,
    dropTableColumn,
    dropTable,
    getTableSchema,
    insertRows,
    insertRowsBatch,
    createQuery,
    createQueries,
    createComponent,
    createComponents,
    updateComponents,
    deleteComponents,
    listComponentLibraries,
    listBuiltinPacks,
    updateLayouts,
    updateQuery,
    updateQueryDatasource,
    deleteQuery,
    getQueries,
    listQueryFolders,
    getVersionEditState,
    createQueryFolder,
    renameQueryFolder,
    deleteQueryFolder,
    reorderQueryFolderItems,
    getQuery,
    hasRows,
    runQuery,
    assertDatasourceAllowed,
    invokeDatasourceMethod,
    getDatasourceConnectionDetails,
    datasourceKind,
    getPluginSpec,
    specCacheScope,
    testDatasourceConnection,
    listEvents,
    updateEvents,
    deleteEvent,
  };
}

// ToolJet EE with the page-groups licence keeps a page's position in pageGroupIndex and writes
// index = 999 on create as a placeholder; without the licence pageGroupIndex is null and index is
// the position. Reporting the placeholder made builds "reorder" pages that were already in order.
export function pageOrderIndex(page: any): number | undefined {
  if (typeof page?.pageGroupIndex === 'number' && Number.isFinite(page.pageGroupIndex)) return page.pageGroupIndex;
  return typeof page?.index === 'number' ? page.index : undefined;
}
