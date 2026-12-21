import { createRequire } from "node:module";
import { p as pagesUsingQuery, l as lintPlannedApp, a as prepareQueryOptionsForWrite, m as matchPlannedPage, e as expandQueryLifecycles, v as validateEvents, n as navigationReorders, b as persistedEventSpecs, c as normalizePlannedLayouts, d as materializeRequiredDefaultChildren, f as polishFlexRows } from "./chunk-CQPgSsZs.js";
import { F as FLEX_MIN_WIDTH_PX_DESCRIPTION, C as FLEX_GROW_DESCRIPTION, D as FLEX_WIDTH_PX_DESCRIPTION, E as FLEX_FILL_WIDTH_DESCRIPTION, r as readVersionForWrite, G as mapKeyRefusal, H as literalCanvasColor, s as sameVersionId, i as isFlexContainerType, a as batchChildOrders, c as childOrderProperty } from "./chunk-B3kH3ld-.js";
import { C as COMPONENT_FX_GUIDANCE, p as plannedCurrency, n as normalizeComponentSpec } from "./chunk-BFO6IWWa.js";
import { a as autoReadPreflight, N as NOT_CHECKED_AUTOMATICALLY } from "./chunk-DeAmDNcw.js";
import { au as external_exports, av as fail, ax as ok, ay as tableQuotaError, aw as resolveRef } from "./chunk-DFROtuTj.js";
import { b as TOOLJET_DB_DATA_TYPES, n as normalizeType, d as invalidSeedTimestamps, c as componentRef, e as completedPartialWrites, i as indexComponentReferences, P as PartialWriteError, T as ToolJetHttpError } from "./chunk-D_ELp21B.js";
import { t as componentNameSchema, c as componentSlotSchema, F as pageIconSchema, B as validateAppStructure, G as lintPackItemSlots, A as lintComponents, d as decodeComponentParent, e as encodeComponentParent, H as namespaceReads } from "./chunk-Dl4aQ0Qc.js";
import { y as resolveComponentLibrary, A as componentLibraryWarnings, z as suggestedHtmlHeight } from "./chunk-CT0RDQsB.js";
import { aN as emptyLibraryHostError, b1 as unpinnedLibraries, aV as currentBranchId } from "./chunk-C_H7AB5S.js";
import { g as isToolJetDbSqlQuery, n as normalizeToolJetDbSqlMode, h as arithmeticWriteWarning, v as validateQueryOptions, i as issueMessages, b as bindingSpans } from "./chunk-BgnlQnay.js";
import { L as LARGE_READ_ROW_THRESHOLD, a as assessQueryRead, b as resolveStaticBindings, r as resolvedReadRefusal, e as sameReadSource, f as extractRowCount, g as emptyViewerOnlyParams, h as emptyParamsNote, u as unresolvedNote, i as declaredParameterDefaults } from "./chunk-W619mM9r.js";
import { g as getDatasourceQuerySchema } from "./chunk-Cfg7K0J-.js";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
createRequire(import.meta.url);
function transformationFlag(options) {
  return options?.enableTransformation;
}
function enablesTransformation(options) {
  return Boolean(transformationFlag(options));
}
async function checkQueryScripts(client, versionId, appId, writes, summary) {
  const additions = writes.filter(({ kind, options, dataSourceId, stored }) => (kind === "runjs" || kind === "runpy") && (!stored || dataSourceId !== stored.data_source_id) || enablesTransformation(options) && (!enablesTransformation(stored?.options) || options.enableTransformation === true && transformationFlag(stored?.options) !== true));
  if (!additions.length)
    return [];
  const target = summary?.version_id === versionId ? summary : await client.getQueryAppSummary(versionId, appId);
  if (target.build_mode !== "code" || !await client.codeAppsRefuseScripts())
    return [];
  return additions.map(({ name, kind, options, stored, dataSourceId }) => {
    const repoint = (kind === "runjs" || kind === "runpy") && dataSourceId !== stored?.data_source_id;
    if (!repoint && options.enableTransformation === true && enablesTransformation(stored?.options)) {
      return `Query "${name}": keep the stored enableTransformation value or set it to false when editing this existing transformation.`;
    }
    return `Query "${name}": React builder apps can't run JavaScript or Python queries or query transformations on the page. Move this logic into the app's code.`;
  });
}
function frozenAppRefusal(summary) {
  if (!summary?.editor_frozen)
    return void 0;
  const where = summary.environment ? ` is in the ${summary.environment} environment and` : "";
  return `Not executed: this app's version${where} is read-only in ToolJet (the editor is frozen, and ToolJet refuses changes to a promoted version). Nothing was changed. Tell the user to create a new version in development (version menu, Create version) and ask again; do not create tables or try other tools.`;
}
var PLAN_TTL_MS = 30 * 60 * 1e3;
var MAX_PLANS = 20;
var plans = /* @__PURE__ */ new Map();
function prune(now = Date.now()) {
  for (const [token, plan] of plans)
    if (plan.expiresAt <= now)
      plans.delete(token);
  while (plans.size >= MAX_PLANS)
    plans.delete(plans.keys().next().value);
}
function storeAppPlan(spec, lint, replaceFingerprint2) {
  prune();
  const planToken = randomUUID();
  plans.set(planToken, {
    branchId: currentBranchId(),
    spec: structuredClone(spec),
    lint: structuredClone(lint),
    expiresAt: Date.now() + PLAN_TTL_MS,
    ...replaceFingerprint2 ? { replaceFingerprint: replaceFingerprint2 } : {}
  });
  return { plan_token: planToken, expires_in_seconds: PLAN_TTL_MS / 1e3 };
}
function peekAppPlan(planToken) {
  prune();
  return plans.get(planToken);
}
function consumeAppPlan(planToken) {
  prune();
  const plan = plans.get(planToken);
  if (!plan)
    throw new Error("Unknown or expired plan_token. Run lint_app_spec again.");
  if (plan.branchId !== currentBranchId())
    throw new Error("The plan belongs to a different branch. Use the branch_id supplied to lint_app_spec.");
  plans.delete(planToken);
  return plan;
}
function clearAppPlans() {
  plans.clear();
}
var dbColumnTypeSchema = external_exports.string().describe("ToolJet DB types: string, integer, bigint, serial, number (double precision), boolean, timestamp, jsonb. Existing aliases text/varchar/int/float/decimal/double/bool/datetime/date/json and canonical API type names are accepted. numeric is unsupported; number/decimal are floating-point, not exact decimal. For money consider integer minor units.").refine((value) => TOOLJET_DB_DATA_TYPES.has(normalizeType(value)), {
  message: "Unsupported ToolJet DB type. Use string, integer, bigint, serial, number (double precision), boolean, timestamp or jsonb. numeric is not supported. For money choose on purpose: integer cents where sums must be exact, or number shown with a currency format for prices; never swap one in silently."
});
var layoutSchema = external_exports.object({
  top: external_exports.number(),
  left: external_exports.number().describe("Columns in the immediate parent canvas, which has its own 43-column grid."),
  width: external_exports.number().describe("Columns out of 43 in the immediate parent canvas, independent of the parent outer width. Full width is 43. Container/Form/modal inset full rows use left 2, width 39; grid-mode Listview full rows use left 0, width 43."),
  height: external_exports.number(),
  fillWidth: external_exports.boolean().optional().describe(FLEX_FILL_WIDTH_DESCRIPTION),
  widthPx: external_exports.number().positive().optional().describe(FLEX_WIDTH_PX_DESCRIPTION),
  grow: external_exports.number().positive().optional().describe(FLEX_GROW_DESCRIPTION),
  minWidthPx: external_exports.number().nonnegative().optional().describe(FLEX_MIN_WIDTH_PX_DESCRIPTION)
});
var componentInputSchema = external_exports.object({
  name: componentNameSchema,
  type: external_exports.string(),
  properties: external_exports.record(external_exports.string(), external_exports.any()),
  styles: external_exports.record(external_exports.string(), external_exports.any()).optional(),
  validation: external_exports.record(external_exports.string(), external_exports.any()).optional(),
  others: external_exports.record(external_exports.string(), external_exports.any()).optional(),
  layout: layoutSchema.optional(),
  layouts: external_exports.object({ desktop: layoutSchema.optional(), mobile: layoutSchema.optional() }).optional(),
  client_ref: external_exports.string().optional(),
  parent_ref: external_exports.string().optional(),
  parent: external_exports.string().optional(),
  slot_name: componentSlotSchema.optional()
});
function containsListItemBinding(value) {
  if (typeof value === "string")
    return /\blistItem\b/.test(value);
  if (Array.isArray(value))
    return value.some(containsListItemBinding);
  if (value && typeof value === "object") {
    return Object.values(value).some(containsListItemBinding);
  }
  return false;
}
function prepareComponentBatch(inputs, options = {}) {
  const requested = inputs.map(({ client_ref, parent_ref, slot_name, ...component }) => ({
    ...component,
    clientRef: client_ref,
    parentRef: parent_ref,
    slotName: slot_name
  }));
  const currency = plannedCurrency(requested);
  const normalized = requested.map((component) => {
    const definition = normalizeComponentSpec(component, { stripUnknownKeys: true, currency });
    const geometry = normalizePlannedLayouts(definition.component);
    return { ...definition, component: geometry.component, warnings: [...definition.warnings, ...geometry.warnings] };
  });
  const heightFixes = [];
  for (const result of normalized) {
    const component = result.component;
    const fix = suggestedHtmlHeight(component);
    if (!fix)
      continue;
    for (const rect of [component.layout, component.layouts?.desktop])
      if (rect && typeof rect.height === "number")
        rect.height = fix.to;
    heightFixes.push(`Html "${component.name ?? "?"}" needed about ${fix.needed}px for its markup but was ${fix.from}px; saved at ${fix.to}px. Anything placed within ${fix.to - fix.from}px below it now overlaps; move it down.`);
  }
  const materialized = materializeRequiredDefaultChildren(normalized.map((result) => result.component));
  const polished = polishFlexRows(materialized.components);
  const expanded = { components: polished.components, warnings: [...materialized.warnings, ...polished.warnings] };
  const references = indexComponentReferences(expanded.components, options.existingComponents);
  const lint = lintComponents(references.components, options);
  const lateListviewChildWarnings = requested.flatMap((component) => component.parent && containsListItemBinding({
    properties: component.properties,
    styles: component.styles,
    validation: component.validation,
    others: component.others
  }) ? [
    `Component "${component.name}" is being added under an existing parent and reads listItem. ToolJet can mount late-added Listview children with empty repeated values. Create the Listview and all listItem-bound children atomically in one component batch using client_ref/parent_ref.`
  ] : []);
  return {
    components: references.components,
    errors: [...references.errors, ...lint.errors],
    warnings: [
      ...normalized.flatMap((item) => item.warnings),
      ...expanded.warnings,
      ...lint.warnings,
      ...heightFixes,
      ...lateListviewChildWarnings
    ]
  };
}
var foreignKeyAction = external_exports.enum(["RESTRICT", "NO ACTION", "CASCADE", "SET NULL", "SET DEFAULT"]);
var foreignKeySchema = external_exports.object({
  columns: external_exports.array(external_exports.string()).min(1),
  referencedTable: external_exports.string(),
  referencedColumns: external_exports.array(external_exports.string()).min(1),
  onDelete: foreignKeyAction.optional(),
  onUpdate: foreignKeyAction.optional()
});
var columnSchema = external_exports.object({
  name: external_exports.string(),
  type: dbColumnTypeSchema,
  primaryKey: external_exports.boolean().optional(),
  notNull: external_exports.boolean().optional(),
  unique: external_exports.boolean().optional(),
  defaultValue: external_exports.any().optional(),
  configurations: external_exports.record(external_exports.string(), external_exports.any()).optional()
});
var plannedTableSchema = external_exports.object({
  table_name: external_exports.string(),
  columns: external_exports.array(columnSchema).min(1),
  foreign_keys: external_exports.array(foreignKeySchema).optional()
});
var plannedSeedSchema = external_exports.object({
  table_name: external_exports.string(),
  rows: external_exports.array(external_exports.record(external_exports.string(), external_exports.any())).min(1).max(40)
});
var plannedQuerySchema = external_exports.object({
  client_ref: external_exports.string().optional(),
  datasource_id: external_exports.string().optional().describe("Exact id returned by list_datasources(version_id). Provide this OR datasource_name, not both."),
  datasource_name: external_exports.string().optional().describe("Exact, case-sensitive unique name returned by list_datasources(version_id). Alternative to datasource_id; resolved and pinned to that id at lint time."),
  name: external_exports.string(),
  kind: external_exports.string().optional(),
  /** Resolve this planned/existing ToolJet DB table name into options.table_id during lint/apply. */
  table_ref: external_exports.string().optional().describe("Actual table_name of a planned or existing ToolJet DB table, not a client_ref, alias, or UUID."),
  options: external_exports.record(external_exports.string(), external_exports.any()),
  /** The app's query of this name is updated in place with this definition: see pageReplace.ts. */
  update: external_exports.boolean().optional().describe("true: when the app already has a query of this name, it is updated in place with this definition, keeping its id and the events that run it, for every page that reads it (needs app_id). Without it, defining an existing name again is refused unless the definition is identical (then the existing query is used) or a replaced page owns it.")
});
var plannedPageSchema = external_exports.object({
  client_ref: external_exports.string().optional(),
  name: external_exports.string(),
  icon: pageIconSchema,
  hidden: external_exports.boolean().optional(),
  /** The existing page of this name is replaced whole: see pageReplace.ts. */
  replace: external_exports.boolean().optional().describe("true: the existing page of this name ends up holding exactly this plan's components and the events on them (needs app_id). It is written as a difference: a component the plan leaves as it is is not rewritten, one that only moved is moved, and one that changed keeps its id. Queries of that page the plan defines again are updated in place, keeping their ids. Refused when another page, event or query reads a component the plan drops. Not atomic: use it on draft or otherwise recoverable pages."),
  archetype: external_exports.string().optional().describe("The page's archetype: catalog (records with a face: photo cards, search, detail sheet), personal-overview (one person's period at a glance: hero, figures, progress, recent), register (a filtered table of records with a detail sheet), queue-board (work to act on: counts, needs-attention list, queue) or other. Lint checks the page against it."),
  components: external_exports.array(componentInputSchema).optional()
});
var plannedEventSchema = external_exports.object({
  source_ref: external_exports.string(),
  source_type: external_exports.enum(["component", "data_query", "page", "table_column", "table_action"]),
  ref: external_exports.string().optional(),
  trigger: external_exports.string(),
  action: external_exports.record(external_exports.string(), external_exports.any()),
  name: external_exports.string().optional()
});
var alertSchema = external_exports.object({
  message: external_exports.string().min(1),
  alert_type: external_exports.enum(["success", "info", "warning", "error"]).optional()
});
var plannedLifecycleSchema = external_exports.object({
  query_ref: external_exports.string(),
  before_refresh_actions: external_exports.array(external_exports.record(external_exports.string(), external_exports.any())).optional(),
  refresh_query_refs: external_exports.array(external_exports.string()).optional(),
  clear_component_refs: external_exports.array(external_exports.string()).optional(),
  close_modal_ref: external_exports.string().optional(),
  success_alert: alertSchema.optional(),
  failure_alert: alertSchema.optional(),
  success_actions: external_exports.array(external_exports.record(external_exports.string(), external_exports.any())).optional(),
  failure_actions: external_exports.array(external_exports.record(external_exports.string(), external_exports.any())).optional()
});
var appPlanSchema = external_exports.object({
  /** Existing app context for repair phases. Lets lint/apply resolve persisted refs safely. */
  app_id: external_exports.string().optional(),
  version_id: external_exports.string().optional(),
  /** Rename the target app as part of the same governed phase. */
  app_name: external_exports.string().trim().min(1).max(100).optional(),
  /** The user's words asking for the other component library than the app's: see componentLibrary.ts. */
  component_library_request: external_exports.string().trim().min(1).max(300).optional().describe('Only when the user asked in this request for the other component library than the app is built in (for example "use UI 2.0" or "use the new components" in a UI 1.0 app): their words. Without it, lint warns when the plan adds widgets from the other library.'),
  tables: external_exports.array(plannedTableSchema).max(50).optional(),
  seed_data: external_exports.array(plannedSeedSchema).max(50).optional(),
  queries: external_exports.array(plannedQuerySchema).max(200).optional(),
  pages: external_exports.array(plannedPageSchema).max(50).optional(),
  events: external_exports.array(plannedEventSchema).max(1e3).optional(),
  lifecycles: external_exports.array(plannedLifecycleSchema).max(200).optional()
});
var valueOf = (prop) => prop && typeof prop === "object" && "value" in prop ? prop.value : prop;
function htmlFedTextColumns(table, queries) {
  if (table.type !== "Table")
    return [];
  const columns = valueOf(table.properties?.columns);
  if (!Array.isArray(columns))
    return [];
  const data = String(valueOf(table.properties?.data) ?? "");
  const read = new Set([...data.matchAll(/queries\.(\w+)/g)].map((m) => m[1]));
  const code = queries.filter((q) => q.kind === "runjs" && read.has(String(q.name))).map((q) => String(q.options?.code ?? "")).join("\n");
  if (!code)
    return [];
  return columns.filter((col) => {
    if ((col.columnType ?? "string") !== "string" || typeof col.key !== "string" || !col.key)
      return false;
    const key = col.key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${key}\\s*:[^,;{}]*?['"\`]\\s*<[a-zA-Z]`).test(code))
      return true;
    const idents = [...code.matchAll(new RegExp(`\\b${key}\\s*:\\s*([A-Za-z_$][\\w$]*)\\s*[,}]`, "g"))].map((m) => m[1]);
    return idents.some((id) => new RegExp(`\\b${id}\\s*=(?!=)[^;]*?['"\`]\\s*<[a-zA-Z]`).test(code));
  });
}
var SCRATCH_NAME = /^(debug|diag|diagnostic|probe|tmp|temp|scratch|dummy|sample_test|testonly)[_-]|^hidden[A-Z]|[_-](probe|scratch)$/i;
function scratchArtifactWarnings(summary) {
  const warnings = [];
  for (const query of summary.queries ?? []) {
    const name = typeof query.name === "string" ? query.name : "";
    if (name && SCRATCH_NAME.test(name)) {
      warnings.push(`Query "${name}" looks like a leftover diagnostic, not part of the app. Delete it before finishing, or rename it if it is genuinely part of what the user asked for.`);
    }
  }
  for (const page of summary.pages ?? []) {
    for (const component of page.components ?? []) {
      const name = typeof component.name === "string" ? component.name : "";
      if (name && SCRATCH_NAME.test(name)) {
        warnings.push(`Component "${name}" on page "${page.name}" looks like a leftover scratch component. Delete it before finishing, or rename it if it is genuinely part of the app.`);
      }
    }
  }
  return warnings;
}
function libraryPinErrors(summary, pins) {
  const components = (summary.pages ?? []).flatMap((page) => page.components ?? []);
  return unpinnedLibraries(components, pins).map(({ library, components: names }) => `Library "${library}" is not pinned on this version, so ${names.length} of its components show an empty "Slot" placeholder (${names.slice(0, 5).join(", ")}${names.length > 5 ? ", ..." : ""}). Adding one of its components with add_components pins it.`);
}
function validatePersistedAppSummary(summary, options = {}) {
  const structural = validateAppStructure(summary, options);
  const errors = [...structural.errors];
  const warnings = [...structural.warnings];
  warnings.push(...scratchArtifactWarnings(summary));
  const eventValidation = validateEvents(summary, persistedEventSpecs(summary), { includePersistedChains: false });
  errors.push(...eventValidation.errors);
  warnings.push(...eventValidation.warnings);
  for (const page of summary.pages ?? []) {
    errors.push(...lintPackItemSlots(page.components ?? [], { persisted: true }));
    for (const component of page.components ?? []) {
      const error = emptyLibraryHostError(component, { persisted: true });
      if (error)
        errors.push(error);
    }
    for (const component of page.components ?? []) {
      for (const col of htmlFedTextColumns(component, summary.queries)) {
        warnings.push(`Table "${String(component.name)}" column "${String(col.key)}" is typed as text but its query returns HTML for it, so it renders as raw text (<span ...>). Set that column's columnType "html", or return plain text.`);
      }
    }
  }
  for (const query of summary.queries) {
    const label = `Query "${query.name ?? query.id}"`;
    if (!query.kind || !query.options || typeof query.options !== "object" || Array.isArray(query.options)) {
      warnings.push(`${label}: kind/options are unavailable, so its datasource contract was not validated.`);
      continue;
    }
    const validation = validateQueryOptions(query.kind, query.options);
    errors.push(...issueMessages(validation.errors, label));
    warnings.push(...issueMessages(validation.warnings, label));
  }
  return {
    ok: errors.length === 0,
    scope: "structural_and_contract",
    checked: [
      "persisted references and bindings",
      "component render traps",
      "event source/trigger compatibility",
      "saved datasource option contracts",
      "leftover diagnostic queries and scratch components"
    ],
    not_checked: [
      "query execution or external API success",
      "mutating/billable query behavior",
      "browser event delivery",
      "visual rendering"
    ],
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)]
  };
}
var escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var idPattern = (ids) => new RegExp(`(?<![\\w-])(?:${[...ids].sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")})(?![\\w-])`, "g");
function mentionsId(text, id) {
  return idPattern([id]).test(text);
}
function replaceIds(text, newIds) {
  const ids = [...newIds.keys()];
  if (!ids.length)
    return { text, missing: [] };
  const missing = /* @__PURE__ */ new Set();
  const replaced = text.replace(idPattern(ids), (id) => {
    const next = newIds.get(id);
    if (next)
      return next;
    missing.add(id);
    return id;
  });
  return { text: replaced, missing: [...missing] };
}
var readsQuery = (text, name) => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`queries\\s*(?:\\?\\.|\\.)\\s*${escaped}(?![\\w$])|queries\\s*\\[\\s*['"]${escaped}['"]\\s*\\]`).test(text);
};
function replaceView(summary, plan) {
  const replacedNames = new Set((plan.pages ?? []).filter((page) => page.replace).map((page) => page.name));
  const plannedNames = new Set((plan.pages ?? []).map((page) => page.name));
  const matched = /* @__PURE__ */ new Set();
  const plannedNameById = /* @__PURE__ */ new Map();
  for (const name of replacedNames) {
    const page = matchPlannedPage(summary.pages, name, plannedNames, matched);
    if (page)
      matched.add(page.id);
    if (page)
      plannedNameById.set(page.id, name);
  }
  const replacedPages = summary.pages.filter((page) => matched.has(page.id));
  const replacedPageIds = replacedPages.map((page) => page.id);
  const componentsToDelete = replacedPages.map((page) => ({ pageId: page.id, componentIds: page.components.map((component) => component.id) })).filter((entry) => entry.componentIds.length);
  const replacedComponentIds = componentsToDelete.flatMap((entry) => entry.componentIds);
  const removedSources = /* @__PURE__ */ new Set([...replacedPageIds, ...replacedComponentIds]);
  const planQueryNames = new Set((plan.queries ?? []).map((query) => query.name));
  const replacedComponents = replacedPages.flatMap((page) => page.components);
  const otherComponents = summary.pages.filter((page) => !matched.has(page.id)).flatMap((page) => page.components);
  const componentText = (component) => JSON.stringify([component.properties ?? {}, component.styles ?? {}]);
  const runsQuery = (event, id) => JSON.stringify(event.event ?? {}).includes(`"${id}"`);
  const planQueryIds = new Set(summary.queries.filter((query) => query.name && planQueryNames.has(query.name)).map((query) => query.id));
  const pageOwns = (query) => replacedComponents.some((component) => readsQuery(componentText(component), query.name)) || summary.events.some((event) => event.sourceId && removedSources.has(event.sourceId) && runsQuery(event, query.id));
  const usedElsewhere = (query) => otherComponents.some((component) => readsQuery(componentText(component), query.name)) || summary.events.some((event) => event.sourceId !== query.id && !(event.sourceId && removedSources.has(event.sourceId)) && !(event.sourceId && planQueryIds.has(event.sourceId)) && runsQuery(event, query.id)) || summary.queries.some((other) => other.id !== query.id && !planQueryIds.has(other.id) && readsQuery(JSON.stringify(other.options ?? {}), query.name));
  const readsOf = (text) => summary.queries.filter((q) => q.name && readsQuery(text, q.name)).map((q) => q.id);
  const reachedElsewhere = /* @__PURE__ */ new Set([
    ...otherComponents.flatMap((component) => readsOf(componentText(component))),
    ...summary.events.filter((event) => !(event.sourceId && (removedSources.has(event.sourceId) || summary.queries.some((q) => q.id === event.sourceId)))).flatMap((event) => summary.queries.filter((q) => runsQuery(event, q.id)).map((q) => q.id))
  ]);
  for (let frontier = [...reachedElsewhere]; frontier.length; ) {
    const next = frontier.flatMap((id) => {
      const query = summary.queries.find((q) => q.id === id);
      return readsOf(JSON.stringify(query?.options ?? {}));
    }).filter((id) => !reachedElsewhere.has(id));
    next.forEach((id) => reachedElsewhere.add(id));
    frontier = next;
  }
  const owned = new Set(summary.queries.filter((query) => query.name && !reachedElsewhere.has(query.id) && pageOwns(query)).map((query) => query.id));
  for (let grew = true; grew; ) {
    grew = false;
    for (const query of summary.queries) {
      if (!query.name || owned.has(query.id) || reachedElsewhere.has(query.id))
        continue;
      const readByOwned = summary.queries.some((other) => owned.has(other.id) && readsQuery(JSON.stringify(other.options ?? {}), query.name));
      const chainedByOwned = summary.events.some((event) => !!event.sourceId && owned.has(event.sourceId) && runsQuery(event, query.id));
      if (readByOwned || chainedByOwned) {
        owned.add(query.id);
        grew = true;
      }
    }
  }
  const explicitUpdates = new Set((plan.queries ?? []).filter((query) => query.update).map((query) => query.name));
  const implicit = replacedNames.size ? summary.queries.filter((query) => query.name && planQueryNames.has(query.name) && !reachedElsewhere.has(query.id) && (owned.has(query.id) || !usedElsewhere(query))) : [];
  const explicit = summary.queries.filter((query) => query.name && explicitUpdates.has(query.name));
  const queriesToUpdate = new Map([...implicit, ...explicit].map((query) => [query.name, query.id]));
  if (!replacedPages.length && !explicit.length && (!replacedNames.size || !queriesToUpdate.size))
    return void 0;
  const redefinedIds = new Set(queriesToUpdate.values());
  const queryNameById = new Map(summary.queries.map((query) => [query.id, query.name ?? ""]));
  const pageNameById = new Map(summary.pages.map((page) => [page.id, page.name ?? ""]));
  const queryRefName = new Map((plan.queries ?? []).flatMap((query) => [[query.name, query.name], ...query.client_ref ? [[query.client_ref, query.name]] : []]));
  const pageRefName = new Map((plan.pages ?? []).flatMap((page) => [[page.name, page.name], ...page.client_ref ? [[page.client_ref, page.name]] : []]));
  const nameOfQuery = (ref) => typeof ref === "string" ? queryRefName.get(ref) ?? queryNameById.get(ref) ?? ref : "";
  const nameOfPage = (ref) => typeof ref === "string" ? pageRefName.get(ref) ?? pageNameById.get(ref) ?? ref : "";
  const actionKey = (action) => {
    const id = action.actionId;
    if (id === "run-query")
      return `run-query:${nameOfQuery(action.target_ref ?? action.queryName ?? action.queryId)}`;
    if (id === "switch-page")
      return `switch-page:${nameOfPage(action.target_ref ?? action.pageId)}`;
    if (id === "set-custom-variable" || id === "set-page-variable")
      return `${id}:${String(action.key ?? "")}`;
    return void 0;
  };
  const planned = /* @__PURE__ */ new Set();
  const plan_ = (source, trigger, action) => {
    const key = action && actionKey(action);
    if (key)
      planned.add(`${source}|${trigger ?? ""}|${key}`);
  };
  for (const event of plan.events ?? []) {
    if (event.source_type === "data_query")
      plan_(`q:${nameOfQuery(event.source_ref)}`, event.trigger, event.action);
    if (event.source_type === "page")
      plan_(`p:${nameOfPage(event.source_ref)}`, event.trigger, event.action);
  }
  for (const lc of plan.lifecycles ?? []) {
    const source = `q:${nameOfQuery(lc.query_ref)}`;
    for (const ref of lc.refresh_query_refs ?? [])
      plan_(source, "onDataQuerySuccess", { actionId: "run-query", queryId: ref });
    for (const action of [...lc.before_refresh_actions ?? [], ...lc.success_actions ?? []])
      plan_(source, "onDataQuerySuccess", action);
    for (const action of lc.failure_actions ?? [])
      plan_(source, "onDataQueryFailure", action);
  }
  const replannedFrom = (source, action) => {
    const key = actionKey(action);
    return !!key && planned.has(`${source}|${String(action.eventId ?? "")}|${key}`);
  };
  const alertedQueries = /* @__PURE__ */ new Set([
    ...(plan.lifecycles ?? []).filter((lc) => lc.success_alert || lc.failure_alert).map((lc) => nameOfQuery(lc.query_ref)),
    ...(plan.events ?? []).filter((event) => event.source_type === "data_query" && event.action?.actionId === "show-alert").map((event) => nameOfQuery(event.source_ref))
  ]);
  const eventsToDelete = summary.events.filter((event) => {
    const action = event.event ?? {};
    if (event.sourceId && replacedComponentIds.includes(event.sourceId))
      return true;
    if (event.sourceId && replacedPageIds.includes(event.sourceId)) {
      if (replannedFrom(`p:${plannedNameById.get(event.sourceId)}`, action))
        return true;
      return action.actionId === "run-query" && typeof action.queryId === "string" && redefinedIds.has(action.queryId);
    }
    if (!event.sourceId || !redefinedIds.has(event.sourceId))
      return false;
    const text = JSON.stringify(action);
    if (replacedComponentIds.some((id) => mentionsId(text, id)))
      return true;
    if (replannedFrom(`q:${queryNameById.get(event.sourceId)}`, action))
      return true;
    if (action.actionId === "run-query")
      return typeof action.queryId === "string" && redefinedIds.has(action.queryId);
    if (action.actionId === "show-alert")
      return alertedQueries.has(queryNameById.get(event.sourceId) ?? "");
    return false;
  }).map((event) => event.id);
  const deleted = new Set(eventsToDelete);
  const replacedComponentNames = new Map(replacedPages.flatMap((page) => page.components).filter((component) => component.name).map((component) => [component.id, component.name]));
  const eventsToRetarget = summary.events.filter((event) => {
    if (deleted.has(event.id))
      return false;
    const text = JSON.stringify(event.event ?? {});
    return [...replacedComponentNames.keys()].some((id) => mentionsId(text, id));
  });
  const retargeted = new Set(eventsToRetarget.map((event) => event.id));
  return {
    summary: {
      ...summary,
      pages: summary.pages.map((page) => replacedPageIds.includes(page.id) ? { ...page, components: [] } : page),
      // A redefined query stays under a placeholder name: its name is free for the plan's new definition, and
      // events that run it by id (from other pages) still resolve. Dropping it would orphan them.
      queries: summary.queries.map((query) => redefinedIds.has(query.id) ? { ...query, name: `${query.name} (being replaced)` } : query),
      events: summary.events.filter((event) => !deleted.has(event.id) && !retargeted.has(event.id))
    },
    replacedPageIds,
    componentsToDelete,
    eventsToDelete,
    queriesToUpdate,
    eventsToRetarget,
    replacedComponentNames,
    replacedPageNames: replacedPages.map((page) => page.name ?? page.id)
  };
}
function danglingAfterReplace(summary, view, plan) {
  const kept = new Set((plan.pages ?? []).filter((page) => page.replace).flatMap((page) => (page.components ?? []).map((c) => c.name ?? "")));
  const dropped = [...new Set(view.replacedComponentNames.values())].filter((name) => !kept.has(name));
  if (!dropped.length)
    return [];
  const errors = [];
  const reads = (text, name) => new RegExp(`components\\s*(?:\\?\\.|\\.)\\s*${name.replace(/[$]/g, "\\$")}\\b|components\\s*\\[\\s*['"]${name.replace(/[$]/g, "\\$")}['"]\\s*\\]`).test(text);
  for (const page of summary.pages.filter((p) => !view.replacedPageIds.includes(p.id))) {
    for (const component of page.components) {
      const text = JSON.stringify([component.properties ?? {}, component.styles ?? {}]);
      for (const name of dropped) {
        if (reads(text, name))
          errors.push(`Page "${page.name}": "${component.name ?? component.id}" reads components.${name}, which the replace of "${view.replacedPageNames.join('", "')}" drops. Keep ${name} in that page's plan, or change "${page.name}" first.`);
      }
    }
  }
  const droppedIds = [...view.replacedComponentNames].filter(([, name]) => dropped.includes(name));
  const sourceName = new Map(summary.pages.flatMap((p) => p.components.map((c) => [c.id, `${c.name ?? c.id}" on page "${p.name}`])));
  for (const event of view.eventsToRetarget) {
    const text = JSON.stringify(event.event ?? {});
    for (const [id, name] of droppedIds) {
      if (!mentionsId(text, id))
        continue;
      const source = event.sourceId ? sourceName.get(event.sourceId) ?? event.sourceId : "the app";
      errors.push(`"${source}" has an event that acts on ${name}, which the replace of "${view.replacedPageNames.join('", "')}" drops. Keep ${name} in that page's plan, or change that event first.`);
    }
  }
  const redefined = new Set(view.queriesToUpdate.values());
  for (const query of summary.queries.filter((q) => !redefined.has(q.id))) {
    const text = JSON.stringify(query.options ?? {});
    for (const name of dropped) {
      if (reads(text, name))
        errors.push(`Query "${query.name}" reads components.${name}, which the replace of "${view.replacedPageNames.join('", "')}" drops. Keep ${name} in that page's plan, or redefine "${query.name}" in this same plan without it (in page markup: write the whole <Query name="${query.name}" ...> in the same document as the page).`);
    }
  }
  return errors;
}
function canonical(value) {
  return JSON.stringify(value, (_key, item) => item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item);
}
function replaceFingerprint(summary, view) {
  const pageIds = new Set(view.replacedPageIds);
  const replacedPages = summary.pages.filter((page) => pageIds.has(page.id));
  const pages = replacedPages.map((page) => ({
    id: page.id,
    name: page.name ?? null,
    handle: page.handle ?? null,
    icon: page.icon ?? null,
    hidden: page.hidden ?? false,
    components: [...page.components].sort((a, b) => a.id.localeCompare(b.id)).map((component) => ({
      id: component.id,
      name: component.name ?? null,
      type: component.type ?? null,
      parent: component.parent ?? null,
      slot_name: component.slot_name ?? null,
      properties: component.properties ?? {},
      styles: component.styles ?? {},
      layouts: component.layouts ?? {},
      validation: component.validation ?? {},
      others: component.others ?? {}
    }))
  })).sort((a, b) => a.id.localeCompare(b.id));
  const redefined = new Set(view.queriesToUpdate.values());
  const queries = summary.queries.filter((query) => redefined.has(query.id)).map((query) => ({
    id: query.id,
    name: query.name ?? null,
    kind: query.kind ?? null,
    data_source_id: query.data_source_id ?? null,
    options: query.options ?? {}
  })).sort((a, b) => a.id.localeCompare(b.id));
  const touched = [...pageIds, ...replacedPages.flatMap((page) => page.components.map((component) => component.id)), ...redefined];
  const touchedIds = new Set(touched);
  const names = touched.length ? new RegExp(idPattern(touched).source) : void 0;
  const events = summary.events.filter((event) => event.sourceId && touchedIds.has(event.sourceId) || !!names?.test(JSON.stringify(event.event ?? {}))).map((event) => ({
    id: event.id,
    name: event.name ?? null,
    sourceId: event.sourceId ?? null,
    target: event.target ?? null,
    index: event.index ?? null,
    event: event.event ?? {}
  })).sort((a, b) => a.id.localeCompare(b.id));
  return canonical({ pages, queries, events });
}
var SECTIONS = ["properties", "styles", "validation", "others"];
var bundled;
function bundledDefinitions() {
  if (!bundled) {
    const path = resolve(dirname(fileURLToPath(import.meta.url)), "../data/component-default-definitions.json");
    try {
      bundled = JSON.parse(readFileSync(path, "utf8")).definitions;
    } catch {
      bundled = {};
    }
  }
  return bundled;
}
var isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
var WHOLE_ARRAY_TYPES = /* @__PURE__ */ new Set([
  "Table",
  "DropdownV2",
  "MultiselectV2",
  "PopoverMenu",
  "Steps",
  "Tabs",
  "RadioButtonV2",
  "Tags",
  "TagsInput",
  "TreeSelect",
  "Cascader",
  "Navigation",
  "ButtonGroupV2"
]);
function mergeLikeServer(target, source, wholeArrays) {
  if (wholeArrays && Array.isArray(target)) {
    if (source === void 0)
      return target;
    if (Array.isArray(source))
      return source;
    return isPlainObject(source) ? Object.values(source) : source;
  }
  if (Array.isArray(source)) {
    const base = Array.isArray(target) ? [...target] : [];
    source.forEach((item, index) => {
      const merged = mergeLikeServer(base[index], item, wholeArrays);
      if (merged !== void 0 || !(index in base))
        base[index] = merged;
    });
    return base;
  }
  if (isPlainObject(source)) {
    const base = isPlainObject(target) ? { ...target } : {};
    for (const [key, value] of Object.entries(source)) {
      const merged = mergeLikeServer(base[key], value, wholeArrays);
      if (merged !== void 0 || !(key in base))
        base[key] = merged;
    }
    return base;
  }
  return source === void 0 ? target : source;
}
var stable = (value) => JSON.stringify(value, (_key, inner) => isPlainObject(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : inner);
function sectionAsRead(type, section, stored, definitions = bundledDefinitions()) {
  const wholeArrays = section === "properties" && WHOLE_ARRAY_TYPES.has(type);
  return mergeLikeServer(definitions[type]?.[section] ?? {}, stored ?? {}, wholeArrays);
}
function differingKey(type, section, planned, stored, definitions) {
  const asRead = sectionAsRead(type, section, planned, definitions);
  const have = stored ?? {};
  for (const key of /* @__PURE__ */ new Set([...Object.keys(asRead), ...Object.keys(have)])) {
    if (stable(asRead[key]) !== stable(have[key]))
      return key;
  }
  return void 0;
}
var RECT_KEYS = ["top", "left", "width", "height"];
var FLEX_LAYOUT_KEYS = ["fillWidth", "widthPx", "grow", "minWidthPx"];
var sameRect = (planned, stored) => {
  if (!planned)
    return true;
  if (!stored || typeof stored !== "object")
    return false;
  const held = stored;
  return RECT_KEYS.every((key) => Number(held[key]) === Number(planned[key])) && FLEX_LAYOUT_KEYS.every((key) => planned[key] === void 0 || held[key] === planned[key]);
};
function diffPageInPlace(stored, planned, definitions = bundledDefinitions(), newId = randomUUID) {
  const references = indexComponentReferences(planned);
  if (references.errors.length)
    throw new Error(references.errors.join(" "));
  const storedByName = new Map(stored.filter((component) => component.name).map((component) => [component.name, component]));
  const ids = /* @__PURE__ */ new Map();
  const idOf = /* @__PURE__ */ new Map();
  for (const spec of planned) {
    const id = storedByName.get(spec.name)?.id ?? newId();
    idOf.set(spec, id);
    ids.set(componentRef(spec), id);
  }
  const plannedParentId = (spec) => {
    const parent = spec.parentRef ? ids.get(spec.parentRef) : spec.parent;
    if (!parent)
      return void 0;
    const slot = spec.slotName ?? decodeComponentParent(parent).slotName;
    return slot === "body" ? decodeComponentParent(parent).parentId : void 0;
  };
  const explicitOrders = new Map(planned.flatMap((spec) => {
    if (!isFlexContainerType(spec.type) || spec.properties?.childOrder === void 0)
      return [];
    const raw = spec.properties.childOrder;
    const value = Array.isArray(raw) ? raw : raw?.value;
    return [[idOf.get(spec), Array.isArray(value) ? value : []]];
  }));
  const childOrders = batchChildOrders(planned.map((spec) => ({ id: idOf.get(spec), type: spec.type, parentId: plannedParentId(spec) })), explicitOrders, (ref) => ids.get(ref));
  const diff = { ids, keep: [], relayout: [], create: [], recreated: [], deleteIds: [], why: {} };
  const plannedNames = new Set(planned.map((spec) => spec.name));
  for (const component of stored)
    if (!component.name || !plannedNames.has(component.name))
      diff.deleteIds.push(component.id);
  for (const spec of planned) {
    const id = idOf.get(spec);
    const parent = spec.parentRef ? ids.get(spec.parentRef) : spec.parent;
    const submit = spec.type === "Form" ? spec.properties?.buttonToSubmit : void 0;
    const submitId = submit && typeof submit.value === "string" ? ids.get(submit.value) : void 0;
    let properties = submit && submitId ? { ...spec.properties, buttonToSubmit: { ...submit, value: submitId } } : spec.properties;
    const childOrder = childOrders.get(id);
    if (childOrder)
      properties = { ...properties, childOrder: childOrderProperty(childOrder) };
    const { clientRef: _clientRef, parentRef: _parentRef, ...rest } = spec;
    const parentType = parent ? planned.find((other) => idOf.get(other) === decodeComponentParent(parent).parentId)?.type : void 0;
    const resolved = { ...rest, properties, id, ...parent ? { parent } : {}, ...parentType ? { parentType } : {} };
    if (!parent)
      delete resolved.parent;
    const existing = storedByName.get(spec.name);
    if (!existing) {
      diff.create.push(resolved);
      continue;
    }
    let why;
    if (existing.type !== spec.type)
      why = `type ${existing.type} -> ${spec.type}`;
    else if ((existing.parent ?? void 0) !== (parent ? encodeComponentParent(parent, spec.slotName, parentType) : void 0))
      why = "parent";
    else if (!definitions[spec.type])
      why = "no default definition for this widget";
    else {
      for (const section of SECTIONS) {
        const key = differingKey(spec.type, section, section === "properties" ? properties : spec[section], existing[section], definitions);
        if (key !== void 0) {
          why = `${section}.${key}`;
          break;
        }
      }
    }
    if (why) {
      diff.deleteIds.push(existing.id);
      diff.create.push(resolved);
      diff.recreated.push(spec.name);
      diff.why[spec.name] = why;
      continue;
    }
    const layouts = existing.layouts ?? {};
    const desktop = spec.layouts?.desktop ?? spec.layout;
    const mobile = spec.layouts?.mobile ?? spec.layout;
    if (sameRect(desktop, layouts.desktop) && sameRect(mobile, layouts.mobile))
      diff.keep.push(spec.name);
    else
      diff.relayout.push({ componentId: existing.id, ...desktop ? { desktop } : {}, ...mobile ? { mobile } : {} });
  }
  return diff;
}
var positive = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};
var unattendedTimeoutMs = () => positive("MCP_UNATTENDED_READ_TIMEOUT_MS", 3e4);
var maxRows = () => positive("MCP_UNATTENDED_READ_MAX_ROWS", 200);
var maxBytes = () => positive("MCP_UNATTENDED_READ_MAX_BYTES", 256 * 1024);
async function runUnattended(client, params) {
  const timeout = unattendedTimeoutMs();
  let timer;
  const late = new Promise((resolve2) => {
    timer = setTimeout(() => resolve2({
      status: "failed",
      timed_out: true,
      message: `The automatic check stopped waiting after ${Math.round(timeout / 1e3)} s, so this query was not checked. Make it cheaper (an index, a narrower filter, a smaller LIMIT) or run it once with run_query.`
    }), timeout);
  });
  try {
    return await Promise.race([client.runQuery(params), late]);
  } finally {
    clearTimeout(timer);
  }
}
var rowsOf = (result) => {
  const data = result.data;
  if (Array.isArray(data))
    return { rows: data, nested: false };
  const results = data?.results;
  return Array.isArray(results) ? { rows: results, nested: true } : void 0;
};
function capUnattendedOutput(result) {
  const found = rowsOf(result);
  const size = (value) => {
    try {
      return JSON.stringify(value)?.length ?? 0;
    } catch {
      return Infinity;
    }
  };
  if (!found) {
    if (size(result.data) <= maxBytes())
      return result;
    return { ...result, data: void 0, truncated: { note: `The result was larger than ${maxBytes()} characters and is not shown.` } };
  }
  let shown = found.rows.slice(0, maxRows());
  while (shown.length > 1 && size(shown) > maxBytes())
    shown = shown.slice(0, Math.floor(shown.length / 2));
  if (shown.length === 1 && size(shown) > maxBytes())
    shown = [];
  if (shown.length === found.rows.length)
    return result;
  const data = found.nested ? { ...result.data, results: shown } : shown;
  return { ...result, data, truncated: { row_count: found.rows.length, rows_shown: shown.length } };
}
var REDACTED = "[redacted]";
var SECRET_NAME = /(^|[-_.\s])(auth|authorization|bearer|token|access[-_]?token|refresh[-_]?token|id[-_]?token|secret|client[-_]?secret|password|passwd|pwd|api[-_]?key|apikey|key|private[-_]?key|access[-_]?key|signature|sig|session|cookie|set[-_]?cookie|credential|credentials|connection[-_]?string|dsn)([-_.\s]|$)|^x-api-|token$|secret$|password$|apikey$|api_key$/i;
var RESPONSE_HEADERS = /* @__PURE__ */ new Set([
  "content-type",
  "content-length",
  "content-range",
  "content-encoding",
  "link",
  "etag",
  "last-modified",
  "date",
  "cache-control",
  "retry-after",
  "x-total-count",
  "x-total",
  "x-total-pages",
  "x-page",
  "x-per-page",
  "x-next-page",
  "x-request-id",
  "x-ratelimit-limit",
  "x-ratelimit-remaining",
  "x-ratelimit-reset",
  "ratelimit-limit",
  "ratelimit-remaining",
  "ratelimit-reset"
]);
var isSecretName = (name) => SECRET_NAME.test(name);
function redactUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return redactQueryText(value);
  }
  if (url.username || url.password) {
    url.username = "";
    url.password = "";
  }
  for (const name of [...url.searchParams.keys()])
    if (isSecretName(name))
      url.searchParams.set(name, REDACTED);
  return url.toString();
}
function redactQueryText(text) {
  return text.replace(/([?&;]([A-Za-z0-9_.\-[\]]+)=)([^&\s"'<>#]+)/g, (match, prefix, name) => isSecretName(name) ? `${prefix}${REDACTED}` : match).replace(/(\b[a-z][a-z0-9+.-]*:\/\/)([^/\s:@"']+):([^/\s@"']+)@/gi, `$1${REDACTED}@`).replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/g, `$1 ${REDACTED}`);
}
var isRecord = (value) => !!value && typeof value === "object" && !Array.isArray(value);
function scrub(value, depth = 0) {
  if (depth > 8)
    return REDACTED;
  if (typeof value === "string")
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? redactUrl(value) : redactQueryText(value);
  if (Array.isArray(value)) {
    if (value.length === 2 && typeof value[0] === "string" && isSecretName(value[0]))
      return [value[0], REDACTED];
    return value.map((item) => scrub(item, depth + 1));
  }
  if (!isRecord(value))
    return value;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (isSecretName(key) && child !== null && child !== void 0 && child !== "")
      out[key] = REDACTED;
    else
      out[key] = scrub(child, depth + 1);
  }
  return out;
}
function responseHeaders(headers) {
  if (!isRecord(headers))
    return void 0;
  return Object.fromEntries(Object.entries(headers).filter(([name]) => RESPONSE_HEADERS.has(name.toLowerCase())));
}
var REQUEST_KEYS = ["method", "url", "requestUrl", "params", "requestParams", "statusCode"];
function request(value) {
  if (!isRecord(value))
    return typeof value === "string" ? redactUrl(value) : void 0;
  const out = {};
  for (const key of REQUEST_KEYS)
    if (value[key] !== void 0)
      out[key] = scrub(value[key]);
  return out;
}
function response(value) {
  if (!isRecord(value))
    return void 0;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (/^(headers|responseHeaders)$/i.test(key))
      out[key] = responseHeaders(child);
    else
      out[key] = scrub(child);
  }
  return out;
}
function metadata(value) {
  if (!isRecord(value))
    return value;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === "request")
      out[key] = request(child);
    else if (key === "response")
      out[key] = response(child);
    else if (key === "queryDefinition")
      out[key] = typeof child === "string" && /^[a-z][a-z0-9+.-]*:\/\//i.test(child) ? redactUrl(child) : void 0;
    else
      out[key] = scrub(child);
  }
  return out;
}
function failureParts(value) {
  const out = { ...value };
  if ("requestObject" in out)
    out.requestObject = request(out.requestObject);
  if ("responseObject" in out)
    out.responseObject = response(out.responseObject);
  if ("responseHeaders" in out)
    out.responseHeaders = responseHeaders(out.responseHeaders);
  for (const key of ["options", "connection", "connectionOptions", "sourceOptions"])
    if (key in out)
      delete out[key];
  return out;
}
function redactRunResult(result) {
  if (!isRecord(result))
    return result;
  const out = failureParts(result);
  if ("metadata" in out)
    out.metadata = metadata(out.metadata);
  for (const key of ["message", "description", "errorMessage"])
    if (typeof out[key] === "string")
      out[key] = redactQueryText(out[key]);
  if (isRecord(out.data))
    out.data = failureParts(out.data);
  return out;
}
var REMOTE_RESULT_MAX_JSON_CHARS = 3e4;
function queryResultBindingHint(query, result) {
  const data = result.data;
  const options = query.options;
  if (result.status !== "ok" || query.kind !== "tooljetdb" || options?.operation !== "sql_execution" || !data || !Array.isArray(data.results))
    return void 0;
  return {
    rows_path: "data.results",
    row_count: data.results.length,
    guidance: "This ToolJet DB SQL read returned an object containing results. Bind row consumers to queries.<name>.data.results (or data?.results ?? []), not data.map/filter or data[0]. Other operations can return different shapes; preserve the actual returned contract."
  };
}
function truncateRemoteResult(result) {
  if (!Object.prototype.hasOwnProperty.call(result, "data"))
    return { result };
  let serialized;
  try {
    serialized = JSON.stringify(result.data);
  } catch {
    return {
      result: { ...result, data: { mcp_truncated: true, preview_json: "<unserializable response>" } },
      warning: "The REST response data could not be serialized for MCP output; inspect it in ToolJet."
    };
  }
  if (typeof serialized !== "string")
    return { result };
  if (serialized.length <= REMOTE_RESULT_MAX_JSON_CHARS)
    return { result };
  return {
    result: {
      ...result,
      data: {
        mcp_truncated: true,
        original_json_characters: serialized.length,
        preview_json: serialized.slice(0, REMOTE_RESULT_MAX_JSON_CHARS)
      }
    },
    warning: `REST response data exceeded ${REMOTE_RESULT_MAX_JSON_CHARS} JSON characters and was truncated in MCP output. The remote request already completed; add API-specific pagination or a smaller limit before another run.`
  };
}
function containsComponentBinding(value) {
  if (typeof value === "string")
    return /\bcomponents\s*\./.test(value);
  if (Array.isArray(value))
    return value.some(containsComponentBinding);
  if (value && typeof value === "object")
    return Object.values(value).some(containsComponentBinding);
  return false;
}
function datasourceRecovery(query) {
  if (!query.datasource_settings_url)
    return void 0;
  return {
    action: "open_datasource_settings",
    url: query.datasource_settings_url,
    instruction: "Ask the user to repair or test the connection in ToolJet. If an in-app browser is available, open this URL; do not enter credentials, authorize OAuth, test, or save settings for the user. Retry only after they confirm the repair."
  };
}
var CONNECTION_SQLSTATE_PREFIXES = ["08", "28", "53", "57P0", "3D000"];
var SCHEMA_NAME_SQLSTATES = /* @__PURE__ */ new Set(["42P01", "42703", "3F000", "42P02", "42704"]);
var LEGACY_CONNECTION_CODES = /* @__PURE__ */ new Set([
  "ELOGIN",
  "ESOCKET",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "ER_ACCESS_DENIED_ERROR",
  "ER_DBACCESS_DENIED_ERROR",
  "ER_BAD_DB_ERROR",
  "PROTOCOL_CONNECTION_LOST"
]);
var LEGACY_SCHEMA_CODES = /* @__PURE__ */ new Set(["ER_BAD_FIELD_ERROR", "ER_BAD_TABLE_ERROR", "ER_NO_SUCH_TABLE"]);
function classifyQueryFailure(result) {
  if (!result)
    return "unknown";
  const details = result.data;
  if (details?.name === "SyntaxError" && typeof result.description === "string" && result.description.startsWith("JSON5:"))
    return "query";
  const category = result.category;
  if (category === "authentication" || category === "connection")
    return "connection";
  if (category === "schema_name")
    return "schema_name";
  if (category === "unknown")
    return "unknown";
  if (["timeout", "rate_limit", "transient", "query"].includes(String(category)))
    return "query";
  if (typeof category === "string")
    return "unknown";
  const data = result.data;
  const codes = data && typeof data === "object" ? [data.code, data.sqlState, data.sqlstate].map((value) => String(value ?? "").toUpperCase()).filter(Boolean) : [];
  if (codes.some((code) => CONNECTION_SQLSTATE_PREFIXES.some((prefix) => code.startsWith(prefix))) || codes.some((code) => LEGACY_CONNECTION_CODES.has(code)))
    return "connection";
  if (codes.some((code) => SCHEMA_NAME_SQLSTATES.has(code) || LEGACY_SCHEMA_CODES.has(code)))
    return "schema_name";
  return codes.length ? "query" : "unknown";
}
function failureRecovery(query, result) {
  return classifyQueryFailure(result) === "connection" ? datasourceRecovery(query) : void 0;
}
function toolJetDbSqlDisabledHint(query, result) {
  if (query.kind !== "tooljetdb" || result.status !== "failed")
    return void 0;
  const text = [result.message, result.description].filter((part) => typeof part === "string").join(" ");
  if (!/SQL execution is disabled/i.test(text))
    return void 0;
  return "This ToolJet runs no ToolJet DB SQL: SQL mode is off on ToolJet Cloud and where TJDB_SQL_MODE_DISABLE is set. Rewrite the query with a GUI operation (list_rows, join_tables, create_row, update_rows, delete_rows) through update_query; the editor then opens it in GUI mode.";
}
function failureVerification(query, result) {
  if (!query.data_source_id || classifyQueryFailure(result) !== "unknown")
    return void 0;
  return {
    action: "test_datasource_connection",
    datasource_id: query.data_source_id,
    instruction: "Test this same saved datasource before diagnosing the failure. If testing is unsupported or inconclusive, ask the user before one bounded read. Never substitute another datasource from an unknown failure."
  };
}
function introspectedNames(result) {
  const data = result?.data;
  if (!Array.isArray(data))
    return [];
  return data.map((row) => typeof row === "string" ? row : row?.value ?? row?.label ?? row?.name).filter((value) => typeof value === "string" && value.length > 0);
}
async function availableTableNames(client, query) {
  if (!query.data_source_id || !query.kind)
    return void 0;
  const methods = getDatasourceQuerySchema(query.kind)?.introspectionMethods ?? [];
  const tableMethod = ["listTables", "list_tables", "getTables", "tables"].find((m) => methods.includes(m));
  if (!tableMethod)
    return void 0;
  let methodArgs;
  if (methods.includes("listSchemas")) {
    const schemas = introspectedNames(await client.invokeDatasourceMethod({ dataSourceId: query.data_source_id, method: "listSchemas" }));
    const schema = schemas.includes("public") ? "public" : schemas[0];
    if (schema)
      methodArgs = { schema };
  }
  const tableResult = await client.invokeDatasourceMethod({
    dataSourceId: query.data_source_id,
    method: tableMethod,
    ...methodArgs ? { args: methodArgs } : {}
  });
  const names = introspectedNames(tableResult);
  return names.length ? names : void 0;
}
async function schemaNameHint(client, query, result) {
  if (classifyQueryFailure(result) !== "schema_name")
    return void 0;
  const data = result.data;
  const code = data && typeof data === "object" ? String(data.code ?? "") : "";
  const hint = {
    kind: "schema_name_error",
    detail: String(result.description ?? result.message ?? "a table or column named in the query does not exist"),
    ...code ? { sqlstate: code } : {},
    guidance: "This is a schema/name error, NOT a connection problem \u2014 the datasource is reachable, so do NOT ask the user to repair or test the connection. A table or column named in the SQL does not exist. Call inspect_datasource_schema (listTables, then listColumns for the target table) to get the EXACT names, correct the query, and retry. Never guess table or column names."
  };
  try {
    const tables = await availableTableNames(client, query);
    if (tables?.length)
      hint.available_tables = tables.slice(0, 50);
  } catch {
  }
  return hint;
}
function runQueryTool(client) {
  return {
    name: "run_query",
    title: "Run Query",
    // Conservative execution labels; the handler additionally enforces proven-read preflight.
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: true
    },
    description: `Execute only a saved query that passes the server's proven-read checks. Mutations, arbitrary RunJS, unknown datasource kinds, and SELECT * are refused before execution. No operation or query-options payload can be supplied to this tool; it reads the selected saved definition and applies its safety checks. Run an already-created query and return its REAL result \u2014 the browser-free way to see actual data. Use it to (a) verify a query works before binding UI to it, and (b) inspect real column values / distinct values (statuses, categories) before writing chart series, dropdown options, or filters. The query must already exist (create it with add_query first). Returns { status: "ok"|"failed", data: <datasource result>, ... }; data may be an array or an object (ToolJet DB SQL uses data.results). Inspect the actual shape before binding components. HTTP is 200 even on failure, so CHECK \`status\` and read \`message\` on failure. Runs the SAVED query as-is; it does not mutate it. SELECT * is always refused. Reads with no static limit at or below ${LARGE_READ_ROW_THRESHOLD} rows require an unfiltered, same-datasource count_query_id first; if the observed count is larger, retry only after explicit user approval with user_confirmed_large_read:true. BigQuery, Snowflake, and Redshift reads also require explicit cost approval with user_confirmed_billable_read:true, even when row-limited. Never set confirmation flags from inferred consent. A static remote read (including REST GET and Supabase rows) requires separate approval with user_confirmed_remote_read:true because it may expose sensitive data or consume quota; remote writes are refused. If saved options reference \`components.*\`, the result includes a warning because browser-free execution cannot prove the component-resolved pagination/filter behavior.`,
    inputSchema: {
      query_id: external_exports.string(),
      version_id: external_exports.string(),
      environment_id: external_exports.string().optional(),
      count_query_id: external_exports.string().optional(),
      user_confirmed_large_read: external_exports.boolean().optional(),
      user_confirmed_billable_read: external_exports.boolean().optional(),
      user_confirmed_remote_read: external_exports.boolean().optional()
    },
    async handler(args) {
      try {
        const warnings = [];
        const query = await client.getQuery(args.query_id, args.version_id).catch(async (error) => {
          const saved = await client.getQueries(args.version_id);
          const resolution = resolveRef(saved, args.query_id, "Query", `on version "${args.version_id}"`);
          if (!resolution.ok)
            throw new Error(resolution.error, { cause: error });
          return resolution.target;
        });
        const assessment = assessQueryRead(query);
        if (!assessment.provenRead || assessment.selectStar) {
          return fail(new Error(`run_query refused query "${query.name ?? query.id}" before execution: ${assessment.reason ?? "not a proven read"}`));
        }
        const staticBindings = resolveStaticBindings(query.options);
        const bindingRefusal = resolvedReadRefusal(query, assessment, staticBindings.resolved);
        if (bindingRefusal) {
          return fail(new Error(`run_query refused query "${query.name ?? query.id}" before execution: ${bindingRefusal}`));
        }
        if (containsComponentBinding(query.options)) {
          warnings.push('Saved query options reference components.*. Browser-free run_query cannot resolve live component state. A missing/undefined filter parameter here is not proof the saved SQL is wrong. Verify in the viewer before rewriting the query; preserve output aliases and every consumer when a real repair is needed. Even status:"ok" does not prove live filter or pagination behavior.');
        }
        if (assessment.requiresRemoteReadConfirmation && !args.user_confirmed_remote_read) {
          return fail(new Error(`run_query refused remote read "${query.name ?? query.id}" before execution: remote reads can expose sensitive data, consume API quota, and return an unbounded payload. Tell the user which saved query will run and ask explicitly; retry with user_confirmed_remote_read:true only after they approve that request.`));
        }
        if (assessment.requiresRemoteReadConfirmation) {
          warnings.push(assessment.datasourceKind === "restapi" ? "User-confirmed REST GET: the remote API controls response size and quota. Inspect metadata.response (status and paging headers), and add API-specific pagination before another run when needed." : "User-confirmed remote read: the datasource controls response size and quota.");
        }
        if (assessment.requiresBillableReadConfirmation && !args.user_confirmed_billable_read) {
          return fail(new Error(`run_query refused query "${query.name ?? query.id}" before execution: ${query.kind} reads can incur warehouse/scan charges even with a row LIMIT. Explain that cost to the user and retry with user_confirmed_billable_read:true only after explicit approval.`));
        }
        let preflight;
        if (assessment.requiresCountPreflight) {
          if (!args.count_query_id) {
            return fail(new Error(`run_query refused query "${query.name ?? query.id}" before execution: ${assessment.reason ?? "result size is not bounded"} Create a same-source COUNT(*)/ToolJet DB count-aggregate query and retry with count_query_id. Use server-side pagination when the count exceeds ${LARGE_READ_ROW_THRESHOLD}.`));
          }
          if (args.count_query_id === args.query_id || args.count_query_id === query.id) {
            return fail(new Error("count_query_id must be a separate count-only query."));
          }
          const countQuery = await client.getQuery(args.count_query_id, args.version_id);
          const countAssessment = assessQueryRead(countQuery);
          const countCanRun = countAssessment.directSafe || countAssessment.requiresBillableReadConfirmation === true && args.user_confirmed_billable_read === true || countAssessment.requiresRemoteReadConfirmation === true && args.user_confirmed_remote_read === true;
          if (!countAssessment.countOnly || !countCanRun || countAssessment.requiresCountPreflight || !sameReadSource(assessment, countAssessment)) {
            return fail(new Error(`run_query refused the count preflight: "${countQuery.name ?? countQuery.id}" must be an unfiltered COUNT(*) (or ToolJet DB count of the generated id) against the same datasource and simple table as the target query.`));
          }
          const countResult = await client.runQuery({
            queryId: countQuery.id,
            versionId: args.version_id,
            environmentId: args.environment_id
          });
          const rowCount2 = extractRowCount(countResult);
          if (rowCount2 === void 0) {
            return fail(new Error(`Count preflight "${countQuery.name ?? countQuery.id}" did not return one row with exactly one numeric count; target query was not run.`));
          }
          preflight = { count_query_id: countQuery.id, row_count: rowCount2, threshold: LARGE_READ_ROW_THRESHOLD };
          if (rowCount2 > LARGE_READ_ROW_THRESHOLD && !args.user_confirmed_large_read) {
            return fail(new Error(`Target query was not run: count preflight found ${rowCount2} rows, above the ${LARGE_READ_ROW_THRESHOLD}-row threshold. Recommend server-side pagination. If a full read is still necessary, tell the user the observed count and ask explicitly; retry with user_confirmed_large_read:true only after they approve.`));
          }
          if (rowCount2 > LARGE_READ_ROW_THRESHOLD) {
            warnings.push(`User-confirmed large read: count preflight found ${rowCount2} rows. Server-side pagination remains recommended.`);
          }
        }
        let result;
        try {
          const bindings = staticBindings;
          const emptied = emptyViewerOnlyParams(query.options, bindings);
          if (emptied.length)
            warnings.push(emptyParamsNote(emptied));
          const liveOnly = bindings.unresolved.filter((b) => !/components\./.test(b));
          if (liveOnly.length)
            warnings.push(unresolvedNote(liveOnly));
          result = await client.runQuery({
            queryId: query.id,
            versionId: args.version_id,
            environmentId: args.environment_id,
            resolvedOptions: bindings.resolved
          });
        } catch (error) {
          return ok({
            status: "failed",
            message: redactQueryText(error instanceof Error ? error.message : String(error)),
            ...preflight ? { preflight } : {},
            ...warnings.length ? { warnings } : {}
          });
        }
        const failed = result.status === "failed";
        const bindingHint = queryResultBindingHint(query, result);
        const sqlDisabled = failed ? toolJetDbSqlDisabledHint(query, result) : void 0;
        if (sqlDisabled)
          warnings.push(sqlDisabled);
        const generic = failed && !sqlDisabled;
        const recovery = generic ? failureRecovery(query, result) : void 0;
        const verification = generic ? failureVerification(query, result) : void 0;
        const schemaHint = generic ? await schemaNameHint(client, query, result) : void 0;
        const output = assessment.requiresRemoteReadConfirmation ? truncateRemoteResult(result) : { result };
        if (output.warning)
          warnings.push(output.warning);
        return ok({
          // Credentials around the rows (request headers, URL secrets, cookies) never reach the model (resultRedaction.ts).
          ...redactRunResult(output.result),
          // Trusted execution evidence, separate from datasource-supplied data. No credentials,
          // URLs or row contents are needed for the agent's early migration/readiness checkpoint.
          // What let it run, not a claim about its effects: the read classifier is a static check (CM-37).
          execution: { query_id: query.id, datasource_kind: query.kind, preflight: "explicit_read" },
          ...bindingHint ? { binding_hint: bindingHint } : {},
          ...preflight ? { preflight } : {},
          ...warnings.length ? { warnings } : {},
          ...recovery ? { recovery } : {},
          ...verification ? { verification } : {},
          ...schemaHint ? { schema_hint: schemaHint } : {}
        });
      } catch (err) {
        return fail(err);
      }
    }
  };
}
var MAX_READS = 10;
var CLOCK_SKEW = /JWT issued at future/i;
var CLOCK_SKEW_RETRY_MS = 1500;
var REASON_CHARS = 160;
var PARAMETER_BINDING = /^\{\{\s*parameters\.([A-Za-z_$][\w$]*)\s*\}\}$/;
var SQL_EQUALS_PARAMETER = /=\s*\{\{\s*parameters\.([A-Za-z_$][\w$]*)\s*\}\}/g;
var SQL_EQUALS_PLACEHOLDER = /=\s*:([A-Za-z_]\w*)/g;
function parametersWithoutValue(options) {
  const defaults = declaredParameterDefaults(options);
  const bound = /* @__PURE__ */ new Set();
  const sqlPlaceholders = /* @__PURE__ */ new Set();
  const visit = (value) => {
    if (typeof value === "string") {
      for (const m of value.matchAll(SQL_EQUALS_PARAMETER))
        bound.add(m[1]);
      for (const m of value.matchAll(SQL_EQUALS_PLACEHOLDER))
        sqlPlaceholders.add(m[1]);
    } else if (Array.isArray(value))
      value.forEach(visit);
    else if (value && typeof value === "object") {
      const clause = value;
      const m = clause.operator === "eq" && typeof clause.value === "string" ? clause.value.trim().match(PARAMETER_BINDING) : null;
      if (m)
        bound.add(m[1]);
      Object.values(value).forEach(visit);
    }
  };
  visit(options);
  const params = options && typeof options === "object" ? options.query_params : void 0;
  for (const pair of Array.isArray(params) ? params : []) {
    const m = Array.isArray(pair) && typeof pair[1] === "string" ? pair[1].trim().match(PARAMETER_BINDING) : null;
    if (m && sqlPlaceholders.has(String(pair[0])))
      bound.add(m[1]);
  }
  return [...bound].filter((name) => {
    const value = defaults[name];
    return value === void 0 || value === null || typeof value === "string" && !value.trim();
  });
}
var rowCount = (result) => {
  const data = result.data;
  if (Array.isArray(data))
    return data.length;
  return void 0;
};
async function checkPlanReads(client, params) {
  const wanted = [...new Set(params.queryIds)];
  if (!wanted.length)
    return void 0;
  const saved = await client.getQueries(params.versionId);
  const byId = new Map(saved.map((query) => [query.id, query]));
  const check = { ran: 0, rows: {}, failed: [], inconclusive: [], not_run: [], queries: [] };
  const entries = /* @__PURE__ */ new Map();
  const runnable = [];
  let missing = [];
  for (const id of wanted) {
    const query = byId.get(id);
    if (!query)
      continue;
    const name = query.name ?? id;
    const verdict = autoReadPreflight(query);
    if (!verdict.run) {
      const reason = verdict.reason.startsWith(NOT_CHECKED_AUTOMATICALLY) ? verdict.reason : verdict.reason.slice(0, REASON_CHARS);
      check.not_run.push({ name, reason });
      entries.set(id, { name, status: "refused", reason });
    } else if ((missing = parametersWithoutValue(query.options)).length) {
      const reason = `not checked: needs a value for ${missing.map((p) => `parameters.${p}`).join(", ")}, which ${missing.length > 1 ? "have" : "has"} no default (a record's detail runs with the id the screen passes). Neither passed nor failed: open a record in the app to check it.`;
      check.not_run.push({ name, reason });
      entries.set(id, { name, status: "skipped", reason });
    } else if (runnable.length >= MAX_READS) {
      const reason = `only the first ${MAX_READS} reads of a phase are checked; run this one with run_queries`;
      check.not_run.push({ name, reason });
      entries.set(id, { name, status: "skipped", reason });
    } else {
      runnable.push(id);
    }
  }
  const ledger = () => {
    check.queries = wanted.flatMap((id) => entries.get(id) ?? []);
    return check;
  };
  if (!runnable.length)
    return ledger();
  const environmentId = params.environmentId ?? await client.getDevelopmentEnvironmentId();
  await Promise.all(runnable.map(async (id) => {
    const query = byId.get(id);
    const name = query.name ?? id;
    const needsViewer = containsComponentBinding(query.options);
    const run = async () => {
      try {
        const bindings = resolveStaticBindings(query.options);
        emptyViewerOnlyParams(query.options, bindings);
        return await runUnattended(client, { queryId: id, versionId: params.versionId, environmentId, resolvedOptions: bindings.resolved });
      } catch (error) {
        return { status: "failed", message: error instanceof Error ? error.message : String(error) };
      }
    };
    let result = await run();
    if (result.status === "failed" && CLOCK_SKEW.test(String(result.message ?? result.description ?? ""))) {
      await new Promise((resolve2) => setTimeout(resolve2, params.retryDelayMs ?? CLOCK_SKEW_RETRY_MS));
      result = await run();
    }
    if (result.timed_out === true) {
      const reason = String(result.message);
      check.not_run.push({ name, reason });
      entries.set(id, { name, status: "skipped", reason });
      return;
    }
    check.ran += 1;
    if (result.status !== "failed") {
      const rows = rowCount(result);
      if (rows !== void 0)
        check.rows[name] = rows;
      entries.set(id, { name, status: "checked", outcome: "passed" });
      return;
    }
    const message = String(result.message ?? result.description ?? "the query failed").slice(0, 600);
    if (needsViewer) {
      check.inconclusive.push({
        name,
        message,
        note: "This query reads components.*, which a browser-free run leaves empty: the failure may be about the missing value. Check that the query also works when that input is empty, or give the input a default."
      });
      entries.set(id, { name, status: "checked", outcome: "inconclusive" });
      return;
    }
    const schemaHint = await schemaNameHint(client, query, result).catch(() => void 0);
    check.failed.push({ name, message, ...schemaHint ? { schema_hint: schemaHint } : {} });
    entries.set(id, { name, status: "checked", outcome: "failed" });
  }));
  return ledger();
}
var BUILT_IN_DB = /^tool\s*jet\s*(db|data\s*base)$/i;
function matchDatasourceByName(sources, name) {
  if (!name)
    return null;
  const exact = sources.filter((s) => s.name === name);
  if (exact.length === 1)
    return { id: exact[0].id, note: null };
  if (BUILT_IN_DB.test(name.trim())) {
    const db = sources.filter((s) => s.kind === "tooljetdb");
    if (db.length === 1)
      return { id: db[0].id, note: `datasource_name "${name}" is ToolJet's built-in database, "${db[0].name}" in this version.` };
  }
  return null;
}
function missingCreateRowColumns(options, columns) {
  if (options.operation !== "create_row")
    return;
  const map = options.create_row;
  if (!map || typeof map !== "object" || Array.isArray(map))
    return;
  const entries = Object.values(map);
  if (entries.some((entry) => !entry || typeof entry !== "object" || typeof entry.column !== "string" || !entry.column || entry.column.includes("{{")))
    return;
  const supplied = new Set(entries.filter((entry) => entry.value !== void 0 && entry.value !== null).map((entry) => entry.column));
  return columns.filter((column) => (column.primaryKey || column.notNull) && column.defaultValue == null && !/^(smallserial|serial|bigserial|serial2|serial4|serial8)$/i.test(column.type) && !supplied.has(column.name)).map((column) => column.name);
}
function bulkPrimaryKeyWarning(kind, options, tableName, columns) {
  if (kind !== "tooljetdb" || options.operation !== "bulk_upsert_with_primary_key" || !columns?.length)
    return;
  const config = options.bulk_upsert_with_primary_key;
  const keys = config?.primary_key;
  if (!Array.isArray(keys) || !keys.length || keys.some((key) => typeof key !== "string" || key.includes("{{")))
    return;
  const invalid = keys.filter((key) => !columns.some((column) => column.name === key && column.primaryKey));
  if (!invalid.length)
    return;
  return `bulk_upsert_with_primary_key for "${tableName}" targets non-primary-key column(s) ${invalid.map((key) => JSON.stringify(key)).join(", ")}. This operation requires actual PRIMARY KEY columns; a UNIQUE business reference is not sufficient. Use the real primary key, or a supported conditional SQL upsert that preserves the intended matching and concurrency rules. Do not recreate an existing table or change its primary key merely to repair this query.`;
}
function updateRowsCompatibilityWarning(kind, options, tableName, columns) {
  if (kind !== "tooljetdb" || options.operation !== "update_rows" || !columns?.length)
    return;
  if (columns.includes("id"))
    return;
  return `Table "${tableName}" has no id column, but this query uses update_rows. ToolJet deployments that append order=id to the PATCH will fail even when the filter uses the correct custom primary key. For a new schema, prefer the automatically generated serial id and keep the business reference as a separate unique column. For an existing schema, inspect the primary key and the bulk_update_with_primary_key contract. Use that operation only if it preserves the requested targeting: never drop expected-state, ownership, tenant, or other where_filters to convert the query. If extra predicates are required, use a supported conditional-write operation or report the capability gap. Do not recreate existing tables or execute a mutation just to test compatibility.`;
}
async function inspectUpdateCompatibility(client, queries) {
  const targets = queries.filter((query) => query.kind === "tooljetdb" && ["update_rows", "create_row", "bulk_upsert_with_primary_key"].includes(String(query.options.operation)));
  if (!targets.length)
    return [];
  let tables;
  try {
    tables = await client.listTables();
  } catch {
    return ["Structured-write schema compatibility was not checked: table metadata could not be read."];
  }
  const schemas = /* @__PURE__ */ new Map();
  return (await Promise.all(targets.map(async (query) => {
    const tableId = query.options.table_id;
    if (typeof tableId !== "string" || tableId.includes("{{")) {
      return `Query "${query.name}": structured-write schema compatibility was not checked for a dynamic or missing table_id.`;
    }
    const table = tables.find((item) => item.id === tableId);
    if (!table)
      return `Query "${query.name}": structured-write schema compatibility was not checked: table_id was not found in workspace metadata.`;
    if (!schemas.has(tableId))
      schemas.set(tableId, Promise.resolve().then(() => client.getTableSchema(table.table_name)).catch(() => void 0));
    const schema = await schemas.get(tableId);
    if (!schema?.length)
      return `Query "${query.name}": structured-write schema compatibility was not checked because the schema for "${table.table_name}" was unavailable or empty.`;
    const missing = missingCreateRowColumns(query.options, schema.map((column) => ({
      name: column.name,
      type: column.type,
      primaryKey: column.isPrimaryKey,
      notNull: column.isNotNull,
      defaultValue: column.defaultValue
    })));
    const warning = missing?.length ? `create_row for "${table.table_name}" omits required non-generated column(s) ${missing.map((name) => JSON.stringify(name)).join(", ")}. Seed records do not supply values for future inserts. Supply required values or verify an existing database trigger; metadata does not verify triggers. Do not recreate tables to repair this query.` : bulkPrimaryKeyWarning("tooljetdb", query.options, table.table_name, schema.map((column) => ({ name: column.name, primaryKey: column.isPrimaryKey }))) ?? updateRowsCompatibilityWarning("tooljetdb", query.options, table.table_name, schema.map((column) => column.name));
    const arithmetic = arithmeticWriteWarning(query.kind, query.options);
    const combined = [warning, arithmetic].filter(Boolean).join(" ");
    return combined ? `Query "${query.name}": ${combined}` : void 0;
  }))).filter((warning) => !!warning);
}
function normalizePlanBindingAliases(plan, existing, datasourceKinds = /* @__PURE__ */ new Map(), datasourceNames = /* @__PURE__ */ new Map()) {
  const components = (plan.pages ?? []).flatMap((page) => page.components ?? []);
  const aliases = (items, savedNames) => {
    const counts = /* @__PURE__ */ new Map();
    for (const name of [...savedNames, ...items.map((item) => item.name)])
      counts.set(name, (counts.get(name) ?? 0) + 1);
    const candidates = /* @__PURE__ */ new Map();
    for (const item of items)
      if (item.client_ref && item.client_ref !== item.name) {
        candidates.set(item.client_ref, [...candidates.get(item.client_ref) ?? [], item.name]);
      }
    return new Map([...candidates].flatMap(([alias, names]) => names.length === 1 && !counts.has(alias) && counts.get(names[0]) === 1 ? [[alias, names[0]]] : []));
  };
  const maps = {
    components: aliases(components, (existing?.pages ?? []).flatMap((page) => page.components.flatMap((c) => c.name ? [c.name] : []))),
    queries: aliases(plan.queries ?? [], (existing?.queries ?? []).flatMap((q) => q.name ? [q.name] : []))
  };
  const changed = /* @__PURE__ */ new Set();
  const rewrite = (code) => {
    const edits = ["components", "queries"].flatMap((namespace) => namespaceReads(code, namespace).flatMap((read) => {
      const target = maps[namespace].get(read.name);
      if (!target)
        return [];
      changed.add(`${namespace}[${JSON.stringify(read.name)}] \u2192 ${namespace}[${JSON.stringify(target)}]`);
      return [{ ...read, text: `${namespace}${read.optional ? "?." : ""}[${JSON.stringify(target)}]` }];
    }));
    for (const edit of edits.sort((a, b) => b.start - a.start))
      code = code.slice(0, edit.start) + edit.text + code.slice(edit.end);
    return code;
  };
  const values = (value) => {
    if (typeof value === "string") {
      let result = value;
      for (const span of bindingSpans(value).reverse()) {
        const source = `(${span.body})`;
        const normalized = rewrite(source);
        if (source !== normalized)
          result = result.slice(0, span.start) + `{{${normalized.slice(1, -1)}}}` + result.slice(span.end);
      }
      return result;
    }
    if (Array.isArray(value))
      return value.map(values);
    if (value && typeof value === "object")
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, values(child)]));
    return value;
  };
  for (const component of components) {
    for (const section of ["properties", "styles", "validation", "others"]) {
      if (component[section])
        component[section] = values(component[section]);
    }
  }
  for (const query of plan.queries ?? []) {
    const kind = datasourceKinds.get(query.datasource_id ?? "") ?? datasourceNames.get(query.datasource_name ?? "") ?? query.kind;
    const originalCode = query.options.code;
    const hasCode = Object.hasOwn(query.options, "code");
    const { code: _code, ...otherOptions } = query.options;
    query.options = values(kind === "runjs" ? otherOptions : query.options);
    if (kind === "runjs" && hasCode) {
      query.options.code = typeof originalCode === "string" ? rewrite(originalCode) : originalCode;
    }
  }
  for (const event of plan.events ?? [])
    event.action = values(event.action);
  for (const lifecycle of plan.lifecycles ?? []) {
    for (const key of ["before_refresh_actions", "success_actions", "failure_actions"]) {
      if (lifecycle[key])
        lifecycle[key] = values(lifecycle[key]);
    }
    for (const key of ["success_alert", "failure_alert"]) {
      if (lifecycle[key])
        lifecycle[key] = values(lifecycle[key]);
    }
  }
  return [...changed].map((change) => `Resolved explicit binding alias ${change}; the submitted definitions now use the runtime name. No inferred names were rewritten.`);
}
var stable2 = (value) => JSON.stringify(value, (_key, inner) => inner && typeof inner === "object" && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : inner);
function restatedQueryNames(summary, queries, tables, datasources) {
  const restated = [];
  for (const query of queries) {
    const held = summary.queries.filter((existing2) => existing2.name === query.name);
    if (held.length !== 1)
      continue;
    const existing = held[0];
    const matched = query.datasource_id === void 0 ? matchDatasourceByName(datasources, query.datasource_name) : null;
    const datasource = query.datasource_id !== void 0 ? datasources.find((source) => source.id === query.datasource_id) : matched ? datasources.find((source) => source.id === matched.id) : void 0;
    if (!datasource || datasource.id !== existing.data_source_id)
      continue;
    const options = structuredClone(query.options ?? {});
    if (query.table_ref) {
      const table = tables.find((candidate) => candidate.table_name.toLowerCase() === query.table_ref.toLowerCase());
      if (!table)
        continue;
      options.table_id = table.id;
    }
    const prepared = prepareQueryOptionsForWrite(datasource.kind, options, `Query "${query.name}"`);
    if (prepared.errors.length)
      continue;
    const stored = existing.options ?? {};
    const comparable = datasource.kind === "tooljetdb" && !query.update ? normalizeToolJetDbSqlMode(stored, { aliases: false, tidy: true }).options : stored;
    if (stable2(prepared.options) === stable2(comparable))
      restated.push(query.name);
  }
  return restated;
}
var TABLE_NAME_MAX = 31;
function unique(values) {
  return [...new Set(values)];
}
function lintAppSpecTool(client) {
  return {
    name: "lint_app_spec",
    title: "Lint App Spec (Dry Run)",
    // The dry run half of the governed phase: it never mutates ToolJet.
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false
    },
    description: "Validate a proposed app definition and return diagnostics plus a temporary plan token. Reads existing app/schema metadata only; does not apply the proposal, execute embedded SQL/code, invoke datasource operations, or call the mutations described by the proposal. Dry-run an exact app phase before any writes. It validates optional ToolJet DB tables/seed_data, datasource queries, pages/components, events, and concise query lifecycles together. Give pages, queries, and components stable client_ref values; events use source_ref and targeted actions use target_ref. A query can use table_ref to resolve a planned/existing ToolJet DB table by its actual table_name into options.table_id (not a client_ref or alias). For each query use either the exact datasource_id or the exact unique datasource_name from list_datasources(version_id); names are pinned to IDs during this preflight, never guessed from kind. Set app_name when the target app should be renamed in the same governed phase. For repair/continuation phases, pass app_id so persisted page/component/query refs are included and can be targeted without redeclaring them. To rebuild an existing page whole, mark its plan page replace: true (with app_id): the plan is checked against the app with that page emptied, the page's own queries may be defined again (updated in place on apply), and a component another page, event or query still reads must be kept under its name. A Form submits through a Button inside it: set the Form's properties.buttonToSubmit to that Button's client_ref in the same plan (resolved to its id on apply). On success it returns a one-time 30-minute plan_token for apply_app_phase. Treat this call as an awaited barrier; it never mutates ToolJet. " + COMPONENT_FX_GUIDANCE,
    inputSchema: appPlanSchema.shape,
    async handler(args) {
      try {
        if (!args.app_name && ![args.tables, args.seed_data, args.queries, args.pages, args.events, args.lifecycles].some((items) => items?.length)) {
          return fail(new Error("lint_app_spec needs at least one table, seed_data batch, query, page, event, or lifecycle."));
        }
        const columnless = (args.tables ?? []).filter((table) => !Array.isArray(table.columns));
        if (columnless.length) {
          return fail(new Error(`tables: ${columnless.map((t) => `"${t.table_name ?? "?"}"`).join(", ")} has no columns. List only new tables here, each with its columns; an existing table needs no entry (queries reach it by table_ref).`));
        }
        const preflightErrors = [];
        const preflightWarnings = [];
        const replacePages = (args.pages ?? []).filter((page) => page.replace).map((page) => `"${page.name}"`);
        if (replacePages.length && !args.app_id) {
          preflightErrors.push(`pages ${replacePages.join(", ")}: replace needs app_id, so the plan is checked against the page it replaces.`);
        }
        const needsTables = Boolean(args.tables?.length || args.seed_data?.length || args.queries?.some((query) => query.table_ref || typeof query.options?.table_id === "string"));
        const [existingTables, fetchedSummary] = await Promise.all([
          needsTables ? client.listTables() : Promise.resolve([]),
          args.app_id ? readVersionForWrite(client, args.app_id, args.version_id) : Promise.resolve(void 0)
        ]);
        const frozen = frozenAppRefusal(fetchedSummary);
        if (frozen)
          return fail(new Error(frozen));
        const appLibrary = fetchedSummary ? fetchedSummary.component_library ?? resolveComponentLibrary(void 0, fetchedSummary.pages.flatMap((page) => page.components.map((c) => c.type))) : { library: "ui2", source: "new" };
        preflightWarnings.push(...componentLibraryWarnings(appLibrary, args.pages, args.component_library_request));
        const mapRefusal = await mapKeyRefusal(client, (args.pages ?? []).flatMap((page) => (page.components ?? []).map((c) => String(c.type))), appLibrary.library);
        if (mapRefusal)
          preflightErrors.push(mapRefusal);
        const plannedNames = /* @__PURE__ */ new Map();
        for (const table of args.tables ?? []) {
          const key = table.table_name.toLowerCase();
          if (plannedNames.has(key))
            return fail(new Error(`Ambiguous planned table name "${table.table_name}": table names must be unique ignoring case.`));
          plannedNames.set(key, table.table_name);
        }
        const existingNames = /* @__PURE__ */ new Map();
        const ambiguousNames = /* @__PURE__ */ new Set();
        for (const table of existingTables) {
          const key = table.table_name.toLowerCase();
          if (existingNames.has(key))
            ambiguousNames.add(key);
          existingNames.set(key, table.table_name);
        }
        const existingExact = new Set(existingTables.map((table) => table.table_name));
        const canonicalTableName = (name) => {
          const key = name.toLowerCase();
          if (ambiguousNames.has(key) && !existingExact.has(name))
            throw new Error(`Ambiguous existing table name "${name}": multiple workspace tables match ignoring case. No plan token was issued.`);
          return plannedNames.get(key) ?? (existingExact.has(name) ? name : existingNames.get(key)) ?? name;
        };
        for (const name of plannedNames.values())
          canonicalTableName(name);
        for (const seed of args.seed_data ?? [])
          seed.table_name = canonicalTableName(seed.table_name);
        for (const query of args.queries ?? [])
          if (query.table_ref)
            query.table_ref = canonicalTableName(query.table_ref);
        for (const table of args.tables ?? []) {
          for (const fk of table.foreign_keys ?? []) {
            const ref = fk;
            for (const field of ["referencedTable", "referenced_table", "references_table"]) {
              if (typeof ref[field] === "string")
                ref[field] = canonicalTableName(ref[field]);
            }
          }
        }
        const datasources = args.queries?.length && args.version_id ? await client.listDatasources(args.version_id) : [];
        let restatedQueries = [];
        if (fetchedSummary && args.queries?.length) {
          const restated = restatedQueryNames(fetchedSummary, args.queries.filter((query) => !query.table_ref || !plannedNames.has(query.table_ref.toLowerCase())), existingTables, datasources);
          if (restated.length) {
            restatedQueries = args.queries.filter((query) => restated.includes(query.name));
            args.queries = args.queries.filter((query) => !restated.includes(query.name));
            preflightWarnings.push(`${restated.map((name) => `"${name}"`).join(", ")}: already in the app exactly as written here, so the plan uses the existing quer` + (restated.length > 1 ? "ies" : "y") + " and defines nothing again.");
          }
          const planPages = new Set((args.pages ?? []).map((page) => page.name));
          for (const query of args.queries.filter((candidate) => candidate.update)) {
            const users = pagesUsingQuery(fetchedSummary, query.name, planPages);
            if (users.length) {
              preflightWarnings.push(`Query "${query.name}" is updated in place, and page${users.length > 1 ? "s" : ""} ${users.map((user) => `"${user}"`).join(", ")} also read${users.length > 1 ? "" : "s"} it: keep the fields they use.`);
            }
          }
        }
        const isToolJetDbSql = (query) => {
          const sourceId = query.datasource_id ?? matchDatasourceByName(datasources, query.datasource_name)?.id;
          const kind = datasources.find((source) => source.id === sourceId)?.kind ?? query.kind;
          return (kind === void 0 || kind === "tooljetdb") && isToolJetDbSqlQuery(query.options);
        };
        const hasSql = args.queries?.some(isToolJetDbSql);
        const restatedSql = restatedQueries.filter(isToolJetDbSql).map((query) => {
          const execution = normalizeToolJetDbSqlMode(query.options ?? {}).options.sql_execution;
          return typeof execution?.sqlQuery === "string" ? execution.sqlQuery : void 0;
        });
        const restatedSqlNames = (table) => restatedSql.some((sql) => sql === void 0 || sql.includes("{{") || new RegExp(`(^|[^A-Za-z0-9_$])${table.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^A-Za-z0-9_$])`, "i").test(sql));
        const view = fetchedSummary ? replaceView(fetchedSummary, args) : void 0;
        const existingSummary = view?.summary ?? fetchedSummary;
        if (view && fetchedSummary)
          preflightErrors.push(...danglingAfterReplace(fetchedSummary, view, args));
        const tableIds = new Map(existingTables.map((table) => [table.table_name.toLowerCase(), table.id]));
        const reservedTableNames = new Map([...tableIds, ...plannedNames]);
        const plannedNew = new Set((args.tables ?? []).map((table) => table.table_name.toLowerCase()));
        const seededExisting = [...new Set((args.seed_data ?? []).map((seed) => seed.table_name))].filter((name) => tableIds.has(name.toLowerCase()) && !plannedNew.has(name.toLowerCase()));
        const withRows = await Promise.all(seededExisting.map(async (name) => await client.hasRows?.(tableIds.get(name.toLowerCase())).catch(() => void 0) === true ? name : void 0));
        for (const name of withRows.filter(Boolean)) {
          preflightErrors.push(`Seed data targets "${name}", which already has rows (seeded earlier), so they would be inserted again: leave that table out of seed_data. To add more rows to it, call insert_rows_batch with only the new rows.`);
        }
        for (const table of args.tables ?? []) {
          const key = table.table_name.toLowerCase();
          if (tableIds.has(key)) {
            if (hasSql || restatedSqlNames(table.table_name)) {
              preflightErrors.push(`Planned table "${table.table_name}" already exists and this plan contains SQL queries. Rename the planned table and update all SQL references, seed data, table_ref and foreign keys together, then lint again. To reuse the existing table, remove it from tables instead.`);
              continue;
            }
            const oldName = table.table_name;
            const newName = nextTableName(oldName, reservedTableNames);
            reservedTableNames.set(newName.toLowerCase(), newName);
            table.table_name = newName;
            for (const seed of args.seed_data ?? [])
              if (seed.table_name === oldName)
                seed.table_name = newName;
            for (const query of args.queries ?? [])
              if (query.table_ref === oldName)
                query.table_ref = newName;
            for (const other of args.tables ?? []) {
              for (const fk of other.foreign_keys ?? []) {
                const ref = fk;
                for (const field of ["referencedTable", "referenced_table", "references_table"]) {
                  if (ref[field] === oldName)
                    ref[field] = newName;
                }
              }
            }
            preflightWarnings.push(`Planned table "${oldName}" already exists in this workspace, so it is created as "${newName}"; seed data, table_ref and foreign keys were updated to match. To reuse the existing table instead, drop it from tables and point queries at it with table_ref.`);
            tableIds.set(newName.toLowerCase(), `planned-table:${newName}`);
          } else
            tableIds.set(key, `planned-table:${table.table_name}`);
        }
        preflightWarnings.push(...autoFitHtmlHeights(args));
        if (existingSummary) {
          const plannedNames2 = new Set((args.pages ?? []).map((page) => page.name.toLowerCase()));
          const createsPages = (args.pages ?? []).some((page) => !existingSummary.pages.some((existing) => existing.name?.toLowerCase() === page.name.toLowerCase() || page.name === "Home" && existing.handle === "home"));
          const abandoned = existingSummary.pages.filter((page) => page.components.length === 0 && page.handle !== "home" && page.name && !plannedNames2.has(page.name.toLowerCase()));
          if (createsPages && abandoned.length) {
            preflightErrors.push(`App already has ${abandoned.length} empty page(s) this plan does not touch: ${abandoned.map((page) => `"${page.name}"`).join(", ")}. Build on them (use the exact existing name in pages[]) or delete them with delete_page before creating new pages, so the app does not end up with duplicates.`);
          }
        }
        const plannedTables = new Map((args.tables ?? []).map((table) => [table.table_name.toLowerCase(), table]));
        for (const seed of args.seed_data ?? []) {
          if (!tableIds.has(seed.table_name.toLowerCase())) {
            preflightErrors.push(`Seed data targets unknown planned/existing table "${seed.table_name}".`);
          }
          const plannedTable = plannedTables.get(seed.table_name.toLowerCase());
          if (plannedTable) {
            preflightErrors.push(...invalidSeedTimestamps(plannedTable.columns, seed.rows).map((error) => `Seed data for planned table "${seed.table_name}": ${error}`));
            const requiredColumns = plannedTable.columns.filter((column) => (column.primaryKey || column.notNull) && column.defaultValue === void 0 && !/serial/i.test(column.type));
            for (const column of requiredColumns) {
              const missingRows = seed.rows.reduce((indexes, row, index) => {
                if (!(column.name in row) || row[column.name] === null || row[column.name] === void 0) {
                  indexes.push(index + 1);
                }
                return indexes;
              }, []);
              if (!missingRows.length)
                continue;
              if (column.primaryKey && /^(integer|bigint|int|int4|int8)$/i.test(column.type) && (args.seed_data ?? []).filter((batch) => batch.table_name.toLowerCase() === seed.table_name.toLowerCase()).every((batch) => batch.rows.every((row) => !(column.name in row)))) {
                const originalType = column.type;
                column.type = "serial";
                preflightWarnings.push(`Planned table "${seed.table_name}": primary key "${column.name}" was declared ${JSON.stringify(originalType)} with no value in any seed row, so it is created as "serial" (auto-generated). Omit it from inserts.`);
                continue;
              }
              const nullRows = missingRows.filter((n) => column.name in seed.rows[n - 1]);
              const absentRows = missingRows.filter((n) => !nullRows.includes(n));
              if (nullRows.length) {
                preflightErrors.push(`Seed data for planned table "${seed.table_name}": required column "${column.name}" is null in row(s) ${nullRows.join(", ")}. Give each of those rows a real value (seed rows are literal values, not formulas), or add a defaultValue.`);
              }
              if (absentRows.length) {
                preflightErrors.push(`Seed data for planned table "${seed.table_name}" omits required non-generated column "${column.name}" in row(s) ${absentRows.join(", ")}. Use type "serial" for a generated key, add a defaultValue, or provide explicit values.`);
              }
            }
          }
        }
        if (args.queries?.length && !args.version_id) {
          preflightErrors.push("version_id is required when a plan contains queries.");
        }
        const datasourceKinds = new Map(datasources.map((datasource) => [datasource.id, datasource.kind]));
        const uniqueDatasourceNames = new Map(datasources.filter((source) => datasources.filter((other) => other.name === source.name).length === 1).map((source) => [source.name, source.kind]));
        preflightWarnings.push(...normalizePlanBindingAliases(args, existingSummary, datasourceKinds, uniqueDatasourceNames));
        const resolvedQueryIds = /* @__PURE__ */ new Map();
        const queries = (args.queries ?? []).map((query, index) => {
          let datasourceId = query.datasource_id;
          const hasId = query.datasource_id !== void 0;
          const hasName = query.datasource_name !== void 0;
          if (hasId === hasName) {
            preflightErrors.push(`Query "${query.name}" must provide exactly one of datasource_id or datasource_name.`);
          } else if (hasName) {
            const matches = datasources.filter((source) => source.name === query.datasource_name);
            const matched = matchDatasourceByName(datasources, query.datasource_name);
            if (!matched) {
              preflightErrors.push(`Query "${query.name}" datasource_name "${query.datasource_name}" must match exactly one source in this version (found ${matches.length}). Use the exact name or id returned by list_datasources(version_id).`);
            } else {
              datasourceId = matched.id;
              if (matched.note)
                preflightWarnings.push(`Query "${query.name}": ${matched.note}`);
            }
          }
          const datasourceKind = datasourceKinds.get(datasourceId ?? "");
          if (args.version_id && !datasourceKind) {
            preflightErrors.push(`Query "${query.name}" datasource "${datasourceId ?? query.datasource_name ?? ""}" is not available.`);
          }
          if (datasourceId && datasourceKind)
            resolvedQueryIds.set(index, datasourceId);
          if (query.kind && datasourceKind && query.kind !== datasourceKind) {
            preflightErrors.push(`Query "${query.name}" kind "${query.kind}" does not match datasource kind "${datasourceKind}".`);
          }
          const options = structuredClone(query.options);
          if (query.table_ref) {
            const tableId = tableIds.get(query.table_ref.toLowerCase());
            if (!tableId)
              preflightErrors.push(`Query "${query.name}" has unknown table_ref "${query.table_ref}". Use the actual table_name from tables[] or list_tables, not a client_ref, alias, or UUID.`);
            else
              options.table_id = tableId;
          } else if ((datasourceKind ?? query.kind) === "tooljetdb" && typeof options.table_id === "string") {
            const known = new Set(existingTables.map((table) => table.id));
            if (!known.has(options.table_id)) {
              const prefix = options.table_id.slice(0, 8);
              const nearest = existingTables.filter((table) => table.id.startsWith(prefix)).map((table) => `${table.table_name} (${table.id})`);
              preflightErrors.push(`Query "${query.name}": table_id "${options.table_id}" is not a table in this workspace` + (nearest.length ? `; the closest id is ${nearest.join(", ")}` : "") + ". Use table_ref with the table name and let the server resolve the id instead of copying UUIDs.");
            }
          }
          return {
            clientRef: query.client_ref,
            datasourceId: datasourceId ?? "",
            name: query.name,
            kind: datasourceKind ?? query.kind,
            options
          };
        });
        if (args.version_id) {
          try {
            const scriptErrors = await checkQueryScripts(client, args.version_id, args.app_id, queries.flatMap((query, index) => resolvedQueryIds.has(index) ? [{
              ...query,
              dataSourceId: query.datasourceId,
              stored: fetchedSummary?.queries.find((saved) => saved.id === view?.queriesToUpdate.get(query.name))
            }] : []), fetchedSummary);
            preflightErrors.push(...scriptErrors);
          } catch (error) {
            preflightErrors.push(error instanceof Error ? error.message : String(error));
          }
        }
        const schemas = /* @__PURE__ */ new Map();
        const insertSchemas = /* @__PURE__ */ new Map();
        for (const table of args.tables ?? []) {
          const columns = table.columns.map((column) => column.name);
          if (!table.columns.some((column) => column.primaryKey))
            columns.push("id");
          schemas.set(`planned-table:${table.table_name}`, columns);
          insertSchemas.set(`planned-table:${table.table_name}`, table.columns.some((column) => column.primaryKey) ? table.columns : [...table.columns, { name: "id", type: "serial", primaryKey: true }]);
        }
        const updateTableIds = new Set(queries.filter((query) => query.kind === "tooljetdb" && ["update_rows", "create_row", "bulk_upsert_with_primary_key"].includes(String(query.options.operation)) && typeof query.options.table_id === "string").map((query) => query.options.table_id));
        await Promise.all([...updateTableIds].map(async (tableId) => {
          if (schemas.has(tableId))
            return;
          const table = existingTables.find((item) => item.id === tableId);
          if (!table)
            return;
          try {
            const schema = await client.getTableSchema(table.table_name);
            schemas.set(tableId, schema.map((column) => column.name));
            insertSchemas.set(tableId, schema.map((column) => ({
              name: column.name,
              type: column.type,
              primaryKey: column.isPrimaryKey,
              notNull: column.isNotNull,
              defaultValue: column.defaultValue
            })));
          } catch {
            preflightWarnings.push(`Could not inspect write target "${table.table_name}"; required insert columns were not checked and update_rows primary-key compatibility was not checked. Inspect its schema before relying on the save workflow.`);
          }
        }));
        for (const query of queries) {
          const tableId = query.options.table_id;
          const tableName = existingTables.find((table) => table.id === tableId)?.table_name ?? (args.tables ?? []).find((table) => `planned-table:${table.table_name}` === tableId)?.table_name ?? tableId;
          const warning = updateRowsCompatibilityWarning(query.kind, query.options, tableName, schemas.get(tableId));
          if (warning)
            preflightWarnings.push(`Query "${query.name}": ${warning}`);
          const arithmetic = arithmeticWriteWarning(query.kind, query.options);
          if (arithmetic)
            preflightWarnings.push(`Query "${query.name}": ${arithmetic}`);
          const bulkWarning = bulkPrimaryKeyWarning(query.kind, query.options, tableName, insertSchemas.get(tableId));
          if (bulkWarning)
            (tableId.startsWith("planned-table:") ? preflightErrors : preflightWarnings).push(`Query "${query.name}": ${bulkWarning}`);
          if (query.kind === "tooljetdb" && insertSchemas.has(tableId)) {
            const missing = missingCreateRowColumns(query.options, insertSchemas.get(tableId));
            if (missing?.length) {
              const message = `Query "${query.name}": create_row for "${tableName}" omits required non-generated column(s) ${missing.map((name) => JSON.stringify(name)).join(", ")}. Seed rows do not supply values for future user-created records. Include the required values in this insert, or use a generated/defaulted key when designing a new table. Never recreate an existing table or change its key merely to fix this query.`;
              if (tableId.startsWith("planned-table:"))
                preflightErrors.push(message);
              else
                preflightWarnings.push(message + " Metadata does not verify database triggers; if an existing trigger supplies these fields, confirm that contract instead.");
            }
          }
        }
        const canvasColor = args.app_id ? await literalCanvasColor(client, args.app_id, existingSummary?.version_id ?? args.version_id) : void 0;
        const lint = lintPlannedApp({
          tables: args.tables?.map((table) => ({
            tableName: table.table_name,
            columns: table.columns,
            foreignKeys: table.foreign_keys
          })),
          seedData: args.seed_data?.map((seed) => ({ tableName: seed.table_name, rows: seed.rows })),
          queries,
          pages: args.pages?.map((page) => ({
            clientRef: page.client_ref,
            name: page.name,
            icon: page.icon,
            hidden: page.hidden,
            archetype: page.archetype,
            components: page.components?.map((component) => ({
              name: component.name,
              type: component.type,
              properties: component.properties,
              styles: component.styles,
              validation: component.validation,
              others: component.others,
              layout: component.layout,
              layouts: component.layouts,
              clientRef: component.client_ref,
              parentRef: component.parent_ref,
              parent: component.parent,
              slotName: component.slot_name
            }))
          })),
          events: args.events?.map((event) => ({
            sourceRef: event.source_ref,
            sourceType: event.source_type,
            ref: event.ref,
            trigger: event.trigger,
            action: event.action,
            name: event.name
          })),
          lifecycles: args.lifecycles?.map((lifecycle) => ({
            queryRef: lifecycle.query_ref,
            beforeRefreshActions: lifecycle.before_refresh_actions,
            refreshQueryRefs: lifecycle.refresh_query_refs,
            clearComponentRefs: lifecycle.clear_component_refs,
            closeModalRef: lifecycle.close_modal_ref,
            successAlert: lifecycle.success_alert ? { message: lifecycle.success_alert.message, alertType: lifecycle.success_alert.alert_type } : void 0,
            failureAlert: lifecycle.failure_alert ? { message: lifecycle.failure_alert.message, alertType: lifecycle.failure_alert.alert_type } : void 0,
            successActions: lifecycle.success_actions,
            failureActions: lifecycle.failure_actions
          }))
        }, existingSummary, { canvasColor });
        const result = {
          ...lint,
          ok: lint.ok && preflightErrors.length === 0,
          errors: unique([...preflightErrors, ...lint.errors]),
          warnings: unique([...preflightWarnings, ...lint.warnings])
        };
        if (!result.ok)
          return ok(result);
        const resolvedSpec = { ...args, version_id: args.version_id || fetchedSummary?.version_id, queries: args.queries?.map((query, index) => {
          const { datasource_name: _name, ...rest } = query;
          return { ...rest, datasource_id: resolvedQueryIds.get(index) };
        }) };
        const stored = storeAppPlan(resolvedSpec, result, view && fetchedSummary ? replaceFingerprint(fetchedSummary, view) : void 0);
        return ok({ ...result, ...stored });
      } catch (error) {
        return fail(error);
      }
    }
  };
}
function nextTableName(name, taken) {
  for (let n = 2; n < 100; n++) {
    const suffix = `_${n}`;
    const candidate = `${name.slice(0, Math.max(1, TABLE_NAME_MAX - suffix.length))}${suffix}`;
    if (!taken.has(candidate.toLowerCase()))
      return candidate;
  }
  return `${name.slice(0, TABLE_NAME_MAX - 7)}_${Date.now().toString(36).slice(-6)}`;
}
function autoFitHtmlHeights(args) {
  const warnings = [];
  for (const page of args.pages ?? []) {
    const components = page.components ?? [];
    for (const component of components) {
      if (component.type !== "Html")
        continue;
      const rect = component.layouts?.desktop ?? component.layout;
      if (!rect || typeof rect.height !== "number" || typeof rect.top !== "number")
        continue;
      const fix = suggestedHtmlHeight(component);
      if (!fix)
        continue;
      const delta = fix.to - fix.from;
      const oldBottom = rect.top + fix.from;
      const parentOf = (c) => c.parent_ref ?? c.parent ?? "";
      const moved = [];
      for (const sibling of components) {
        if (sibling === component || parentOf(sibling) !== parentOf(component))
          continue;
        for (const r of [sibling.layout, sibling.layouts?.desktop, sibling.layouts?.mobile]) {
          if (r && typeof r.top === "number" && r.top >= oldBottom - 4)
            r.top += delta;
        }
        const r0 = sibling.layouts?.desktop ?? sibling.layout;
        if (r0 && typeof r0.top === "number" && r0.top - delta >= oldBottom - 4)
          moved.push(sibling.name ?? sibling.client_ref ?? "?");
      }
      for (const r of [component.layout, component.layouts?.desktop])
        if (r && typeof r.height === "number")
          r.height = fix.to;
      warnings.push(`Page "${page.name}": Html "${component.name ?? component.client_ref ?? "?"}" needed about ${fix.needed}px for its markup but was ${fix.from}px, so its height is now ${fix.to}px` + (moved.length ? ` and ${moved.length} component(s) below it moved down ${delta}px (${[...new Set(moved)].join(", ")})` : "") + ". The plan was applied with these values.");
    }
  }
  return warnings;
}
var renameAppInput = external_exports.object({ app_id: external_exports.string().min(1), version_id: external_exports.string().min(1), name: appPlanSchema.shape.app_name.unwrap() }).strict();
function renameAppTool(client) {
  const lint = lintAppSpecTool(client).handler;
  const apply = applyAppPhaseTool(client).handler;
  return {
    name: "rename_app",
    title: "Rename App",
    description: "Rename one existing app through its editable version. Uses the same preflight, name-collision handling, scoped one-use plan, and readback as apply_app_phase, with no table, page, query, component, or event edits. Returns the persisted app result; does not execute queries.",
    strictInput: true,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    inputSchema: renameAppInput.shape,
    async handler(input) {
      try {
        const args = renameAppInput.parse(input);
        const result = await lint({ app_id: args.app_id, version_id: args.version_id, app_name: args.name });
        if (result.isError)
          return result;
        const planned = JSON.parse(result.content[0].text);
        if (!planned.plan_token)
          return { ...result, isError: true };
        return await apply({ app_id: args.app_id, version_id: args.version_id, plan_token: planned.plan_token, check_reads: false });
      } catch (error) {
        return fail(error);
      }
    }
  };
}
function logicalRef(value) {
  return value.client_ref ?? value.name;
}
function sourceTarget(sourceType, ref, pages, queries, components) {
  if (sourceType === "page")
    return pages.get(ref);
  if (sourceType === "data_query")
    return queries.get(ref);
  return components.get(ref);
}
function resolveAction(raw, pages, queries, components) {
  const { target_ref: explicitRef, ...action } = raw;
  const targetRef = explicitRef ?? (action.actionId === "run-query" ? action.queryId ?? action.queryName : void 0);
  if (targetRef === void 0)
    return action;
  if (typeof targetRef !== "string")
    throw new Error("Event action target_ref must be a string.");
  const actionId = String(action.actionId);
  const target = actionId === "run-query" ? queries.get(targetRef) : actionId === "switch-page" ? pages.get(targetRef) : ["show-modal", "close-modal", "control-component", "set-table-page", "scroll-component-into-view"].includes(actionId) ? components.get(targetRef) : void 0;
  if (!target)
    throw new Error(`Action "${actionId}" has unknown or unsupported target_ref "${targetRef}".`);
  if (actionId === "run-query")
    return { ...action, queryId: target.id, queryName: target.name };
  if (actionId === "switch-page")
    return { ...action, pageId: target.id };
  if (actionId === "show-modal" || actionId === "close-modal")
    return { ...action, modal: target.id };
  if (actionId === "control-component" || actionId === "scroll-component-into-view") {
    return { ...action, componentId: target.id };
  }
  if (actionId === "set-table-page")
    return { ...action, table: target.id };
  return action;
}
function refs(values, targets, label) {
  return values?.map((ref) => {
    const target = targets.get(ref);
    if (!target)
      throw new Error(`${label} ref "${ref}" does not exist.`);
    return target.id;
  });
}
function oneRef(value, targets, label) {
  if (!value)
    return void 0;
  const target = targets.get(value);
  if (!target)
    throw new Error(`${label} ref "${value}" does not exist.`);
  return target.id;
}
function appliedSummary(applied) {
  return Object.entries(applied).map(([key, value]) => `${key}=${value}`).join(", ");
}
var TABLE_READY_DELAYS_MS = [100, 200, 400, 800, 1e3];
async function waitForCreatedTables(client, tableNames) {
  await Promise.all(tableNames.map(async (tableName) => {
    let lastError;
    for (let attempt = 0; attempt <= TABLE_READY_DELAYS_MS.length; attempt += 1) {
      try {
        const [tables, schema] = await Promise.all([client.listTables(), client.getTableSchema(tableName)]);
        if (!tables.some((table) => table.table_name === tableName)) {
          throw new Error(`table is not visible in list_tables yet`);
        }
        if (!schema.length)
          throw new Error("schema has no columns yet");
        return;
      } catch (error) {
        lastError = error;
        const delay = TABLE_READY_DELAYS_MS[attempt];
        if (delay === void 0)
          break;
        await new Promise((resolve2) => setTimeout(resolve2, delay));
      }
    }
    throw new Error(`Created table "${tableName}" did not become readable before seeding: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
  }));
}
function applyAppPhaseTool(client) {
  return {
    name: "apply_app_phase",
    title: "Apply App Phase",
    // Creates, and amends page metadata or the app name when the approved plan says to. It drops no table and deletes
    // no row; the one delete path is a plan page marked replace, whose old components and events it removes.
    annotations: {
      readOnlyHint: false,
      // A plan page marked replace has its components and their events deleted before the plan's are created.
      destructiveHint: true,
      openWorldHint: false
    },
    description: "Apply one app-authoring plan, whose operations are also exposed as rename_app, create_tables, insert_rows_batch, add_pages/update_pages/delete_page, add_queries/update_query, add_components/update_components/delete_components, update_layout, add_events/update_events/delete_event, and add_query_lifecycles. Saving a query or event definition does not execute it. The optional read check described below is the only query execution in this tool. Consume one successful lint_app_spec plan_token and apply that exact phase once. The tool resolves logical refs, creates tables/pages/queries in dependency order, seeds rows, creates independent page component batches concurrently, combines ordinary events and mutation lifecycles into one bulk write, then returns persisted structural/contract validation. It then runs the proven read queries the phase created or updated once and reports them in read_check (failed: fix the query; inconclusive: the read takes a component value a browser-free run leaves empty; not_run: writes, remote or paid calls, RunJS and reads the automatic check cannot prove, which are never run here; queries: each one checked, refused or skipped, and only checked with outcome passed is a pass). A failing read does not fail the phase. ToolJet has no cross-resource transaction: a rare upstream partial failure reports the completed stage/counts and never auto-deletes user data, except for a plan page marked replace: that page ends up holding exactly the plan's components. It is written as a difference: a component the plan leaves as it is is not rewritten, one that only moved is moved, one that changed is created again under its own id, and one the plan drops is deleted, with the events on the page's components replaced by the plan's (page events and query events only where the plan declares them again); queries the plan defines again are updated in place keeping their ids. A replace is refused before any write if the page changed since lint (any component, redefined query or related event edited), and every component and event ref is prepared before the first write. A replace is not atomic: a failure midway leaves the page to be repaired (the result says what was removed; there is no rollback), so use replace on draft or otherwise recoverable pages. The one-time token prevents an accidental retry from duplicating objects.",
    inputSchema: {
      app_id: external_exports.string(),
      version_id: external_exports.string().optional().describe("Defaults to the version the plan was linted for."),
      plan_token: external_exports.string(),
      check_reads: external_exports.boolean().optional().describe("Default true: after the phase is written, the proven read queries it created or updated are run once and the result carries read_check {ran, rows, failed, inconclusive, not_run, queries}. Writes, remote or paid calls, RunJS and reads the automatic check cannot prove are never run. false skips the check.")
    },
    async handler(input) {
      const peeked = peekAppPlan(input.plan_token);
      if (peeked) {
        const planVersion = peeked.spec.version_id;
        const mismatch = peeked.spec.app_id && peeked.spec.app_id !== input.app_id ? `Plan app_id "${peeked.spec.app_id}" does not match "${input.app_id}".` : input.version_id && planVersion && !sameVersionId(planVersion, input.version_id) ? `Plan version_id "${planVersion}" does not match "${input.version_id}". Omit version_id to use the plan's.` : void 0;
        if (mismatch)
          return { content: [{ type: "text", text: `Error: ${mismatch} The plan_token is still valid.` }], isError: true };
      }
      const version = input.version_id || peeked?.spec.version_id;
      if (!version) {
        return { content: [{ type: "text", text: "Error: apply_app_phase needs version_id: neither the call nor the plan names one." }], isError: true };
      }
      const args = { ...input, version_id: version };
      const applied = {
        app_metadata: 0,
        tables: 0,
        seed_rows: 0,
        pages: 0,
        queries: 0,
        components: 0,
        events: 0,
        queries_updated: 0,
        events_removed: 0,
        components_removed: 0,
        components_kept: 0,
        components_moved: 0
      };
      let stage = "consume plan";
      let createdPageIds = [];
      let replacedPageNames = [];
      let retargetPending = [];
      let notRetargeted;
      try {
        const stored = consumeAppPlan(args.plan_token);
        const spec = stored.spec;
        if (spec.app_id && spec.app_id !== args.app_id) {
          throw new Error(`Plan app_id "${spec.app_id}" does not match "${args.app_id}".`);
        }
        if (spec.version_id && !sameVersionId(spec.version_id, args.version_id)) {
          throw new Error(`Plan version_id "${spec.version_id}" does not match "${args.version_id}".`);
        }
        stage = "read current app context";
        const [initialSummary, existingTables, datasources] = await Promise.all([
          readVersionForWrite(client, args.app_id, args.version_id),
          client.listTables(),
          spec.queries?.length ? client.listDatasources(args.version_id) : Promise.resolve([])
        ]);
        const frozen = frozenAppRefusal(initialSummary);
        if (frozen)
          return fail(new Error(frozen));
        const replacing = replaceView(initialSummary, spec);
        if (replacing && replaceFingerprint(initialSummary, replacing) !== stored.replaceFingerprint) {
          const pages = replacing.replacedPageNames.length ? `"${replacing.replacedPageNames.join('", "')}"` : "The queries this plan redefines";
          return fail(new Error(`apply_app_phase refused before any write: ${pages} changed since this plan was linted (a component, event or query was edited, or the plan was linted without app_id). Run lint_app_spec with app_id again so the plan sees the current state.`));
        }
        if (replacing) {
          const dangling = danglingAfterReplace(initialSummary, replacing, spec);
          if (dangling.length)
            return fail(new Error(`apply_app_phase refused before any write: ${dangling.join(" ")}`));
        }
        const planSummary = replacing?.summary ?? initialSummary;
        replacedPageNames = replacing?.replacedPageNames ?? [];
        retargetPending = (replacing?.eventsToRetarget ?? []).map((event) => `"${event.name ?? event.id}"`);
        stage = "prepare queries";
        const datasourceKinds = new Map(datasources.map((datasource) => [datasource.id, datasource.kind]));
        const preparedQueryOptions = (spec.queries ?? []).map((query) => {
          if (!query.datasource_id)
            throw new Error(`Query "${query.name}" has no pinned datasource_id. Lint the phase again.`);
          const kind = datasourceKinds.get(query.datasource_id);
          if (!kind)
            throw new Error(`Query "${query.name}" datasource "${query.datasource_id}" is unavailable.`);
          const options = structuredClone(query.options);
          if (query.table_ref)
            options.table_id = `planned-table:${query.table_ref}`;
          const prepared = prepareQueryOptionsForWrite(kind, options, `Query "${query.name}"`);
          if (prepared.errors.length)
            throw new Error(`${prepared.errors.join(" ")} Nothing was written; lint the phase again.`);
          return { kind, options: prepared.options };
        });
        const scriptErrors = await checkQueryScripts(client, args.version_id, args.app_id, (spec.queries ?? []).map((query, index) => ({
          ...preparedQueryOptions[index],
          name: query.name,
          dataSourceId: query.datasource_id,
          stored: initialSummary.queries.find((saved) => saved.id === replacing?.queriesToUpdate.get(query.name))
        })), initialSummary);
        if (scriptErrors.length)
          throw new Error(scriptErrors.join(" "));
        for (const query of preparedQueryOptions) {
          if (query.kind === "workflows")
            await client.assertWorkflowQueryTarget(query.options, args.version_id);
        }
        const plannedPageMatches = /* @__PURE__ */ new Map();
        const claimedPageIds = /* @__PURE__ */ new Set();
        const reusableHome = initialSummary.pages.length === 1 && initialSummary.pages[0]?.handle === "home" && initialSummary.pages[0].components.length === 0 ? initialSummary.pages[0] : void 0;
        const plannedPageNames = new Set((spec.pages ?? []).map((page) => page.name));
        for (const page of spec.pages ?? []) {
          let match = matchPlannedPage(planSummary.pages, page.name, plannedPageNames, claimedPageIds);
          if (!match && reusableHome && !claimedPageIds.has(reusableHome.id))
            match = reusableHome;
          if (match)
            plannedPageMatches.set(logicalRef(page), match);
          if (match)
            claimedPageIds.add(match.id);
          const existingNames = new Set((match?.components ?? []).map((component) => component.name).filter(Boolean));
          const collision = (page.components ?? []).find((component) => existingNames.has(component.name));
          if (collision) {
            throw new Error(`Page "${page.name}" already has a component named "${collision.name}".`);
          }
        }
        const existingQueryNames = new Set(planSummary.queries.map((query) => query.name).filter(Boolean));
        const queryCollision = (spec.queries ?? []).find((query) => existingQueryNames.has(query.name));
        if (queryCollision)
          throw new Error(`App already has a query named "${queryCollision.name}".`);
        const existingTableIds = new Map(existingTables.map((table) => [table.table_name.toLowerCase(), table.id]));
        const resolvePlannedEvents = (pageTargets2, queryTargets2, targets) => {
          const ordinaryEvents2 = (spec.events ?? []).map((event) => {
            const source = sourceTarget(event.source_type, event.source_ref, pageTargets2, queryTargets2, targets);
            if (!source)
              throw new Error(`Event has unknown ${event.source_type} source_ref "${event.source_ref}".`);
            return {
              sourceId: source.id,
              sourceType: event.source_type,
              ref: event.ref,
              trigger: event.trigger,
              action: resolveAction(event.action, pageTargets2, queryTargets2, targets),
              name: event.name
            };
          });
          const lifecycleSpecs2 = (spec.lifecycles ?? []).map((lifecycle) => ({
            queryId: oneRef(lifecycle.query_ref, queryTargets2, "Lifecycle query"),
            beforeRefreshActions: lifecycle.before_refresh_actions?.map((action) => resolveAction(action, pageTargets2, queryTargets2, targets)),
            refreshQueryIds: refs(lifecycle.refresh_query_refs, queryTargets2, "Lifecycle refresh query"),
            clearComponentIds: refs(lifecycle.clear_component_refs, targets, "Lifecycle clear component"),
            closeModalId: oneRef(lifecycle.close_modal_ref, targets, "Lifecycle modal"),
            successAlert: lifecycle.success_alert ? { message: lifecycle.success_alert.message, alertType: lifecycle.success_alert.alert_type } : void 0,
            failureAlert: lifecycle.failure_alert ? { message: lifecycle.failure_alert.message, alertType: lifecycle.failure_alert.alert_type } : void 0,
            successActions: lifecycle.success_actions?.map((action) => resolveAction(action, pageTargets2, queryTargets2, targets)),
            failureActions: lifecycle.failure_actions?.map((action) => resolveAction(action, pageTargets2, queryTargets2, targets))
          }));
          return { ordinaryEvents: ordinaryEvents2, lifecycleSpecs: lifecycleSpecs2 };
        };
        stage = "prepare page components";
        const canvasColor = await literalCanvasColor(client, args.app_id, initialSummary.version_id ?? args.version_id);
        const preparedBatches = /* @__PURE__ */ new Map();
        for (const page of spec.pages ?? []) {
          if (!page.components?.length)
            continue;
          const prepared = prepareComponentBatch(page.components, {
            canvasColor,
            existingComponents: plannedPageMatches.get(logicalRef(page))?.components
          });
          if (prepared.errors.length)
            throw new Error(`Page "${page.name}": ${prepared.errors.join(" ")}`);
          preparedBatches.set(logicalRef(page), prepared);
        }
        stage = "resolve event refs";
        {
          const pages = persistedTargets(initialSummary.pages.map((page) => ({ id: page.id, name: page.name ?? page.id, aliases: [page.handle] })));
          for (const page of spec.pages ?? []) {
            const id = plannedPageMatches.get(logicalRef(page))?.id ?? `planned-page:${logicalRef(page)}`;
            pages.set(logicalRef(page), { id, name: page.name });
          }
          const queries = persistedTargets(planSummary.queries.map((query) => ({ id: query.id, name: query.name ?? query.id })));
          for (const query of spec.queries ?? []) {
            const target = { id: replacing?.queriesToUpdate.get(query.name) ?? `planned-query:${query.name}`, name: query.name };
            queries.set(logicalRef(query), target);
            queries.set(query.name, target);
          }
          const components = persistedTargets(planSummary.pages.flatMap((page) => page.components).map((component) => ({
            id: component.id,
            name: component.name ?? component.id,
            type: component.type
          })));
          for (const prepared of preparedBatches.values()) {
            for (const component of prepared.components) {
              const ref = componentRef(component);
              if (components.has(ref))
                throw new Error(`Duplicate component client_ref/name "${ref}" in planned app.`);
              components.set(ref, { id: `planned:${ref}`, name: component.name, type: component.type });
            }
          }
          resolvePlannedEvents(pages, queries, components);
        }
        let renameWarning;
        if (spec.app_name && spec.app_name !== initialSummary.name) {
          stage = "rename target app";
          try {
            await client.renameApp(args.app_id, args.version_id, spec.app_name);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (!/exist|unique|duplicate|taken|conflict|409|422/i.test(message))
              throw error;
            const fallback = `${spec.app_name} ${Math.random().toString(36).slice(2, 5)}`;
            await client.renameApp(args.app_id, args.version_id, fallback);
            renameWarning = `App name "${spec.app_name}" is already used in this workspace; the app was named "${fallback}" instead.`;
          }
          applied.app_metadata = 1;
        }
        stage = "create tables and pages";
        const newPages = (spec.pages ?? []).filter((page) => !plannedPageMatches.has(logicalRef(page)));
        const [tableWrite, pageWrite] = await Promise.allSettled([
          spec.tables?.length ? client.createTables({
            tables: spec.tables.map((table) => ({
              tableName: table.table_name,
              columns: table.columns,
              foreignKeys: table.foreign_keys
            }))
          }) : Promise.resolve([]),
          newPages.length ? client.createPages({
            appId: args.app_id,
            versionId: args.version_id,
            pages: newPages.map((page) => ({ name: page.name, icon: page.icon, hidden: page.hidden }))
          }) : Promise.resolve([])
        ]);
        const createdTables = tableWrite.status === "fulfilled" ? tableWrite.value : completedPartialWrites(tableWrite.reason);
        const createdPages = pageWrite.status === "fulfilled" ? pageWrite.value : completedPartialWrites(pageWrite.reason);
        applied.tables = createdTables.length;
        applied.pages = createdPages.length;
        createdPageIds = createdPages.map((page) => page.page_id);
        const foundationFailures = [
          ...tableWrite.status === "rejected" ? [`tables: ${tableWrite.reason instanceof Error ? tableWrite.reason.message : String(tableWrite.reason)}`] : [],
          ...pageWrite.status === "rejected" ? [`pages: ${pageWrite.reason instanceof Error ? pageWrite.reason.message : String(pageWrite.reason)}`] : []
        ];
        if (foundationFailures.length)
          throw new Error(foundationFailures.join(" | "), {
            cause: tableWrite.status === "rejected" ? tableQuotaError(tableWrite.reason) : void 0
          });
        const tableIds = new Map(existingTableIds);
        for (const table of createdTables)
          tableIds.set(table.table_name.toLowerCase(), table.table_id);
        const newlyCreatedSeedTables = createdTables.map((table) => table.table_name).filter((tableName) => spec.seed_data?.some((seed) => seed.table_name === tableName));
        if (newlyCreatedSeedTables.length) {
          stage = "wait for created table schemas";
          await waitForCreatedTables(client, newlyCreatedSeedTables);
        }
        const pageTargets = persistedTargets(initialSummary.pages.map((page) => ({ id: page.id, name: page.name ?? page.id, aliases: [page.handle] })));
        for (const page of spec.pages ?? []) {
          const ref = logicalRef(page);
          const existing = plannedPageMatches.get(ref);
          const created = createdPages.find((candidate) => candidate.name === page.name);
          const id = existing?.id ?? created?.page_id;
          if (!id)
            throw new Error(`Could not resolve page "${page.name}" after creation.`);
          pageTargets.set(ref, { id, name: page.name });
        }
        const pageUpdates = (spec.pages ?? []).flatMap((page) => {
          const existing = plannedPageMatches.get(logicalRef(page));
          if (!existing)
            return [];
          const update = {
            pageId: existing.id,
            ...existing.name !== page.name ? { name: page.name } : {},
            ...existing.icon !== page.icon ? { icon: page.icon } : {},
            ...page.hidden !== void 0 && Boolean(existing.hidden) !== page.hidden ? { hidden: page.hidden } : {}
          };
          return Object.keys(update).length > 1 ? [update] : [];
        });
        if (pageUpdates.length) {
          await client.updatePages({ appId: args.app_id, versionId: args.version_id, updates: pageUpdates });
        }
        stage = "seed data and create queries";
        const queryInputs = (spec.queries ?? []).map((query, index) => {
          const { kind, options } = preparedQueryOptions[index];
          if (query.table_ref) {
            const tableId = tableIds.get(query.table_ref.toLowerCase());
            if (!tableId)
              throw new Error(`Query "${query.name}" has unknown table_ref "${query.table_ref}".`);
            options.table_id = tableId;
          }
          return { dataSourceId: query.datasource_id, name: query.name, options, kind };
        });
        const updateInputs = queryInputs.filter((query) => replacing?.queriesToUpdate.has(query.name));
        const createInputs = queryInputs.filter((query) => !replacing?.queriesToUpdate.has(query.name));
        const [seedWrite, queryWrite] = await Promise.allSettled([
          spec.seed_data?.length ? client.insertRowsBatch({
            tables: spec.seed_data.map((seed) => ({ tableName: seed.table_name, rows: seed.rows }))
          }) : Promise.resolve([]),
          createInputs.length ? client.createQueries({ versionId: args.version_id, queries: createInputs }) : Promise.resolve([])
        ]);
        const seedResults = seedWrite.status === "fulfilled" ? seedWrite.value : completedPartialWrites(seedWrite.reason);
        const createdQueries = queryWrite.status === "fulfilled" ? queryWrite.value : completedPartialWrites(queryWrite.reason);
        applied.seed_rows = seedResults.reduce((total, result) => total + result.processed_rows, 0);
        applied.queries = createdQueries.length;
        const dataFailures = [
          ...seedWrite.status === "rejected" ? [`seed_data: ${seedWrite.reason instanceof Error ? seedWrite.reason.message : String(seedWrite.reason)}`] : [],
          ...queryWrite.status === "rejected" ? [`queries: ${queryWrite.reason instanceof Error ? queryWrite.reason.message : String(queryWrite.reason)}`] : []
        ];
        if (dataFailures.length)
          throw new Error(dataFailures.join(" | "));
        for (const query of updateInputs) {
          const queryId = replacing.queriesToUpdate.get(query.name);
          const current = initialSummary.queries.find((candidate) => candidate.id === queryId);
          if (current && query.dataSourceId && current.data_source_id !== query.dataSourceId) {
            await client.updateQueryDatasource({ queryId, versionId: args.version_id, dataSourceId: query.dataSourceId });
          }
          try {
            await client.updateQuery({ queryId, versionId: args.version_id, options: query.options });
            applied.queries_updated += 1;
          } catch (error) {
            applied.queries_updated += completedPartialWrites(error).length;
            throw error;
          }
        }
        const queryTargets = persistedTargets(planSummary.queries.map((query) => ({ id: query.id, name: query.name ?? query.id })));
        let createdIndex = 0;
        (spec.queries ?? []).forEach((query) => {
          const updatedId = replacing?.queriesToUpdate.get(query.name);
          const target = updatedId ? { query_id: updatedId, name: query.name } : createdQueries[createdIndex++];
          if (!target)
            throw new Error(`Could not resolve query "${query.name}" after creation.`);
          queryTargets.set(logicalRef(query), { id: target.query_id, name: target.name });
          queryTargets.set(query.name, { id: target.query_id, name: target.name });
        });
        const preparedPages = (spec.pages ?? []).flatMap((page) => {
          const prepared = preparedBatches.get(logicalRef(page));
          if (!prepared)
            return [];
          const target = pageTargets.get(logicalRef(page));
          if (!target)
            throw new Error(`Could not resolve component page "${page.name}".`);
          return [{ page, pageId: target.id, prepared }];
        });
        const inPlace = /* @__PURE__ */ new Map();
        if (replacing) {
          for (const page of preparedPages) {
            if (!replacing.replacedPageIds.includes(page.pageId))
              continue;
            const held = initialSummary.pages.find((existing) => existing.id === page.pageId)?.components ?? [];
            inPlace.set(page.pageId, diffPageInPlace(held, page.prepared.components));
          }
        }
        if (replacing) {
          stage = "remove the replaced page's components and events";
          for (const eventId of replacing.eventsToDelete) {
            await client.deleteEvent({ appId: args.app_id, versionId: args.version_id, eventId });
            applied.events_removed += 1;
          }
          for (const { pageId, componentIds } of replacing.componentsToDelete) {
            const ids = inPlace.get(pageId)?.deleteIds ?? componentIds;
            if (!ids.length)
              continue;
            const removed = await client.deleteComponents({ appId: args.app_id, versionId: args.version_id, pageId, componentIds: ids });
            applied.components_removed += removed.deleted ?? ids.length;
          }
        }
        stage = "create page components";
        const componentWrites = await Promise.allSettled(preparedPages.map(async (page) => {
          const diff = inPlace.get(page.pageId);
          if (!diff) {
            const created2 = await client.createComponents({
              appId: args.app_id,
              versionId: args.version_id,
              pageId: page.pageId,
              components: page.prepared.components
            });
            return { ...page, created: created2, written: created2.length };
          }
          if (diff.create.length) {
            await client.createComponents({ appId: args.app_id, versionId: args.version_id, pageId: page.pageId, components: diff.create });
          }
          if (diff.relayout.length) {
            await client.updateLayouts({ appId: args.app_id, versionId: args.version_id, pageId: page.pageId, layouts: diff.relayout });
          }
          applied.components_kept += diff.keep.length;
          applied.components_moved += diff.relayout.length;
          const created = page.prepared.components.map((component) => ({
            component_id: diff.ids.get(componentRef(component)),
            name: component.name
          }));
          return { ...page, created, written: diff.create.length };
        }));
        const componentResults = componentWrites.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
        const componentFailures = componentWrites.flatMap((result, index) => result.status === "rejected" ? [`page ${preparedPages[index].page.name}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`] : []);
        const componentTargets = persistedTargets(planSummary.pages.flatMap((page) => page.components).map((component) => ({
          id: component.id,
          name: component.name ?? component.id,
          type: component.type
        })));
        const warnings = [];
        if (renameWarning)
          warnings.push(renameWarning);
        for (const page of componentResults) {
          applied.components += page.written;
          warnings.push(...page.prepared.warnings.map((warning) => `Page ${page.page.name}: ${warning}`));
          page.prepared.components.forEach((component, index) => {
            const created = page.created[index];
            if (!created)
              throw new Error(`Could not resolve component "${component.name}" after creation.`);
            componentTargets.set(componentRef(component), {
              id: created.component_id,
              name: created.name,
              type: component.type
            });
          });
        }
        if (replacing?.eventsToRetarget.length) {
          stage = "point other events at the recreated components";
          const newIdByName = new Map(componentResults.flatMap((page) => page.prepared.components.map((component, index) => [component.name, page.created[index]?.component_id])));
          const updates = [];
          const missingTargets = [];
          for (const event of replacing.eventsToRetarget) {
            const newIds = new Map([...replacing.replacedComponentNames].map(([oldId, name]) => [oldId, newIdByName.get(name)]));
            const original = JSON.stringify(event.event ?? {});
            const swapped = replaceIds(original, newIds);
            const text = swapped.text;
            const missing = swapped.missing.map((id) => replacing.replacedComponentNames.get(id) ?? id);
            if (missing.length) {
              missingTargets.push(`"${event.name ?? event.id}" (${missing.join(", ")})`);
              warnings.push(`Event "${event.name ?? event.id}" targets ${missing.map((n) => `"${n}"`).join(", ")}, which the replaced page no longer has; it was left as it was.`);
            } else if (text !== original) {
              updates.push({ eventId: event.id, ...event.name ? { name: event.name } : {}, event: JSON.parse(text) });
            }
          }
          if (updates.length)
            await client.updateEvents({ appId: args.app_id, versionId: args.version_id, events: updates });
          notRetargeted = missingTargets;
        }
        if (componentFailures.length)
          throw new Error(componentFailures.join(" | "));
        stage = "create events and lifecycles";
        const summaryBeforeEvents = await client.getAppSummary(args.app_id, args.version_id);
        const { ordinaryEvents, lifecycleSpecs } = resolvePlannedEvents(pageTargets, queryTargets, componentTargets);
        const expanded = expandQueryLifecycles(summaryBeforeEvents, lifecycleSpecs);
        warnings.push(...expanded.warnings);
        const allEvents = [...ordinaryEvents, ...expanded.events];
        const eventValidation = validateEvents(summaryBeforeEvents, allEvents, { navigationMovedLast: true });
        if (eventValidation.errors.length)
          throw new Error(eventValidation.errors.join(" "));
        warnings.push(...eventValidation.warnings);
        const newEvents = withoutExistingEvents(allEvents, summaryBeforeEvents.events);
        if (newEvents.length) {
          await client.createEvents({
            appId: args.app_id,
            versionId: args.version_id,
            events: newEvents,
            existingEvents: summaryBeforeEvents.events
          });
          applied.events = newEvents.length;
          const reorders = navigationReorders(await client.getAppSummary(args.app_id, args.version_id), newEvents, warnings);
          if (reorders.length) {
            await client.updateEvents({ appId: args.app_id, versionId: args.version_id, events: reorders, updateType: "reorder" });
            warnings.push(`Moved ${reorders.length} page switch${reorders.length > 1 ? "es" : ""} behind the handlers this phase added, so they still run.`);
          }
        }
        stage = "validate persisted phase";
        const persisted = await client.getAppSummary(args.app_id, args.version_id);
        const validation = validatePersistedAppSummary(persisted, { canvasColor: await literalCanvasColor(client, args.app_id, persisted.version_id) });
        warnings.push(...validation.warnings);
        const relevantTableNames = /* @__PURE__ */ new Set([
          ...(spec.tables ?? []).map((table) => table.table_name),
          ...(spec.seed_data ?? []).map((seed) => seed.table_name),
          ...(spec.queries ?? []).flatMap((query) => query.table_ref ? [query.table_ref] : [])
        ]);
        let readCheck;
        if (input.check_reads !== false) {
          stage = "check the phase's reads";
          try {
            const written = (spec.queries ?? []).flatMap((query) => {
              const target = queryTargets.get(logicalRef(query));
              return target ? [target.id] : [];
            });
            readCheck = await checkPlanReads(client, { versionId: args.version_id, queryIds: written });
          } catch (error) {
            readCheck = { error: `The phase applied; its reads could not be checked (${error instanceof Error ? error.message : String(error)}). Run them with run_queries.` };
          }
        }
        return ok({
          applied,
          ...readCheck ? { read_check: readCheck } : {},
          refs: {
            tables: Object.fromEntries([...relevantTableNames].map((name) => [name, tableIds.get(name.toLowerCase())])),
            pages: selectedRefs(pageTargets, (spec.pages ?? []).map(logicalRef)),
            queries: selectedRefs(queryTargets, (spec.queries ?? []).map(logicalRef)),
            components: selectedRefs(componentTargets, (spec.pages ?? []).flatMap((page) => (page.components ?? []).map(logicalRef)))
          },
          warnings: [...new Set(warnings)],
          validation
        });
      } catch (error) {
        let recovery = "";
        const onlyFoundation = applied.components === 0 && applied.queries === 0 && applied.queries_updated === 0 && applied.events === 0;
        if (onlyFoundation && createdPageIds.length) {
          const removed = [];
          for (const pageId of createdPageIds) {
            try {
              await client.deletePage({ appId: args.app_id, versionId: args.version_id, pageId });
              removed.push(pageId);
            } catch {
            }
          }
          if (removed.length) {
            applied.pages -= removed.length;
            recovery += ` Removed the ${removed.length} empty page(s) this phase had created, so the next plan can recreate them under the same names.`;
          }
        }
        if (Object.values(applied).some((count) => count > 0)) {
          try {
            const current = await client.getAppSummary(args.app_id, args.version_id);
            recovery = " Persisted resources for targeted repair (do not recreate): " + JSON.stringify({
              pages: current.pages.map((page) => ({
                id: page.id,
                name: page.name,
                components: page.components.map((c) => ({ id: c.id, name: c.name }))
              })),
              queries: current.queries.map((q) => ({ id: q.id, name: q.name }))
            }).slice(0, 12e3);
          } catch {
          }
        }
        const removedNote = applied.components_removed || applied.events_removed ? `The replace had already removed the old content of ${replacedPageNames.map((name) => `"${name}"`).join(", ")} (${applied.components_removed} component(s), ${applied.events_removed} event(s)); that page now holds only what this phase created (listed below). Repair it by linting the whole page again with replace: true and applying that plan. ` + (notRetargeted === void 0 && retargetPending.length ? `Events on other pages that pointed at its old components were not re-pointed: ${retargetPending.join(", ")}; they still hold the removed ids, so point them at the recreated components with update_events. ` : notRetargeted?.length ? `Events on other pages still point at components that were not recreated: ${notRetargeted.join(", ")}; recreate those or change the events with update_events. ` : "") : "nothing with content on it was auto-deleted. ";
        return fail(new Error(`apply_app_phase failed during ${stage}. Applied before failure: ${appliedSummary(applied)}. The one-time plan token is consumed; ${removedNote}${error instanceof Error ? error.message : String(error)}` + recovery, { cause: error }));
      }
    }
  };
}
function persistedTargets(values) {
  const targets = /* @__PURE__ */ new Map();
  const nameCounts = /* @__PURE__ */ new Map();
  values.forEach((value) => nameCounts.set(value.name, (nameCounts.get(value.name) ?? 0) + 1));
  for (const { aliases, ...value } of values) {
    targets.set(value.id, value);
    if (nameCounts.get(value.name) === 1)
      targets.set(value.name, value);
    for (const alias of aliases ?? [])
      if (alias && !targets.has(alias))
        targets.set(alias, value);
  }
  return targets;
}
function selectedRefs(targets, refs2) {
  return Object.fromEntries(refs2.flatMap((ref) => {
    const target = targets.get(ref);
    return target ? [[ref, target.id]] : [];
  }));
}
function withoutExistingEvents(planned, existing) {
  const key = (sourceType, sourceId, payload) => JSON.stringify([sourceType, sourceId, Object.keys(payload).sort().map((k) => [k, payload[k]])]);
  const have = new Set(existing.flatMap((e) => {
    const raw = e.event && typeof e.event === "object" && !Array.isArray(e.event) ? e.event : void 0;
    if (!raw)
      return [];
    const { index: _index, name: _name, ...payload } = raw;
    return [key(e.target, e.sourceId, payload)];
  }));
  return planned.filter((e) => !have.has(key(e.sourceType, e.sourceId, { eventId: e.trigger, ...e.ref ? { ref: e.ref } : {}, ...e.action })));
}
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
  const refs2 = perQuery.map((ref) => ref ?? batchDefault);
  if (refs2.every((ref) => ref === void 0))
    return refs2;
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
  return refs2.map((ref) => {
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
  schemaNameHint as A,
  redactRunResult as B,
  capUnattendedOutput as C,
  redactQueryText as D,
  prepareComponentBatch as E,
  applyAppPhaseTool as a,
  listQueryFoldersTool as b,
  componentInputSchema as c,
  dbColumnTypeSchema as d,
  createQueryFoldersTool as e,
  deleteQueryFolderTool as f,
  runQueryTool as g,
  renameAppTool as h,
  clearAppPlans as i,
  libraryPinErrors as j,
  checkQueryScripts as k,
  lintAppSpecTool as l,
  moveQueriesTool as m,
  inspectUpdateCompatibility as n,
  normalizePlanBindingAliases as o,
  plannedTableSchema as p,
  resolveQueryFolderIds as q,
  renameQueryFolderTool as r,
  queryPlacementWarnings as s,
  enablesTransformation as t,
  containsComponentBinding as u,
  validatePersistedAppSummary as v,
  runUnattended as w,
  queryResultBindingHint as x,
  failureRecovery as y,
  failureVerification as z
};
