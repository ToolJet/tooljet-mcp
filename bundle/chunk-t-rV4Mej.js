import { createRequire } from "node:module";
import { b3 as external_exports, bd as fail, be as resolveRef, bf as ok, bg as activePackSet, bh as registerComponentSchemas, bi as registerLibraryPacks, bj as componentLibraryChoices, b7 as getCatalog, b5 as internalComponentTypeNote, b0 as getComponentSchema, ba as getLegacyComponentReplacement } from "./chunk-Dz3lem1Y.js";
import { d as decodeComponentParent, c as componentSlotSchema, r as resolveParentRef, a as applyResolvedParent, i as isPackContainerType, e as encodeComponentParent, b as introducedLintFindings, l as lintComponentSlots, f as lintComponentSpec, g as lintUnusableTextGeometry, h as lintNestedContainerWidths, j as lintStandardSingleLineInputHeight, k as lintTextGeometry, m as lintRenderedGeometry } from "./chunk-BfiE0R2n.js";
import { h as resolvePackSlot, v as packSlotsFromManifest, w as describePackSlots } from "./chunk-D3RNxCc-.js";
import { readFileSync, mkdtempSync, rmSync, existsSync, mkdirSync, writeFileSync, statSync, readdirSync, renameSync, lstatSync, cpSync, symlinkSync, realpathSync, utimesSync, openSync, closeSync } from "node:fs";
import { resolve, dirname, join, relative, sep, basename, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFile, spawn, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { tmpdir, homedir } from "node:os";
import { Script } from "node:vm";
createRequire(import.meta.url);
function strictEntry(shape, describeUnknown) {
  return external_exports.strictObject(shape, {
    error: (issue) => issue.code === "unrecognized_keys" ? issue.keys.map(describeUnknown).join(" ") : void 0
  });
}
function hasNonEmptyDefinition(definition2) {
  if (!definition2)
    return false;
  return Object.values(definition2).some((section) => section !== null && typeof section === "object" && Object.keys(section).length > 0);
}
var FLEX_CONTAINER_TYPE = "FlexContainer";
var FLEX_FILL_WIDTH_DESCRIPTION = "FlexContainer child only: true (the default) fills the free main-axis width; false uses widthPx. Ignored elsewhere.";
var FLEX_WIDTH_PX_DESCRIPTION = "FlexContainer child only: fixed width in pixels, applied when fillWidth is false. Ignored elsewhere.";
var FLEX_GROW_DESCRIPTION = "FlexContainer row child only: share of the free width among fill children (default 1; 2 beside 1 takes two thirds). Ignored elsewhere.";
var FLEX_MIN_WIDTH_PX_DESCRIPTION = "FlexContainer row child only: narrowest a fill child may get, in pixels; in a wrapping row a narrower child moves to the next line. Ignored elsewhere.";
function isFlexContainerType(type) {
  return type === FLEX_CONTAINER_TYPE;
}
function storedChildOrder(properties) {
  const entry = properties?.childOrder;
  const value = Array.isArray(entry) ? entry : entry?.value;
  return Array.isArray(value) ? value.filter((id) => typeof id === "string" && id.length > 0) : [];
}
function normalizeChildOrder(childOrder, actualChildIds) {
  const actual = new Set(actualChildIds);
  const seen = /* @__PURE__ */ new Set();
  const normalized = [];
  for (const id of [...childOrder.filter((id2) => actual.has(id2)), ...actualChildIds]) {
    if (seen.has(id))
      continue;
    seen.add(id);
    normalized.push(id);
  }
  return normalized;
}
function desktopRect(component) {
  const desktop = component.layouts?.desktop;
  return {
    top: typeof desktop?.top === "number" ? desktop.top : 0,
    left: typeof desktop?.left === "number" ? desktop.left : 0
  };
}
function bodyParentId(parent) {
  if (!parent)
    return void 0;
  const decoded = decodeComponentParent(parent);
  return decoded.slotName === "body" ? decoded.parentId : void 0;
}
function currentChildOrder(container, page) {
  const children = page.filter((component) => bodyParentId(component.parent) === container.id);
  const stored = storedChildOrder(container.properties);
  const storedSet = new Set(stored);
  const unordered = children.filter((child) => !storedSet.has(child.id)).sort((a, b) => {
    const ra = desktopRect(a), rb = desktopRect(b);
    return ra.top - rb.top || ra.left - rb.left;
  }).map((child) => child.id);
  return normalizeChildOrder(stored, [...children.map((child) => child.id).filter((id) => storedSet.has(id)), ...unordered]);
}
function appendedChildOrders(page, additions) {
  const byId = new Map(page.map((component) => [component.id, component]));
  const added = /* @__PURE__ */ new Map();
  for (const { parentId, childId } of additions) {
    const container = byId.get(parentId);
    if (!container || !isFlexContainerType(container.type))
      continue;
    const ids = added.get(parentId) ?? [];
    if (!ids.includes(childId))
      ids.push(childId);
    added.set(parentId, ids);
  }
  const orders = /* @__PURE__ */ new Map();
  for (const [parentId, newIds] of added) {
    const container = byId.get(parentId);
    const newSet = new Set(newIds);
    const existing = currentChildOrder(container, page.filter((component) => !newSet.has(component.id)));
    const stored = storedChildOrder(container.properties);
    const next = normalizeChildOrder(stored, [...existing, ...newIds]);
    if (next.length !== stored.length || next.some((id, index) => stored[index] !== id))
      orders.set(parentId, next);
  }
  return orders;
}
function batchChildOrders(entries, explicit = /* @__PURE__ */ new Map(), resolveRef2 = () => void 0) {
  const orders = /* @__PURE__ */ new Map();
  for (const container of entries) {
    if (!isFlexContainerType(container.type))
      continue;
    const children = entries.filter((entry) => entry.parentId === container.id).map((entry) => entry.id);
    const authored = (explicit.get(container.id) ?? []).flatMap((ref2) => typeof ref2 === "string" ? [resolveRef2(ref2) ?? ref2] : []);
    orders.set(container.id, [.../* @__PURE__ */ new Set([...authored, ...children])]);
  }
  return orders;
}
function childOrderProperty(order) {
  return { value: order };
}
function reparentAdditions(page, moves) {
  const byId = new Map(page.map((component) => [component.id, component]));
  return moves.flatMap(({ componentId, parent }) => {
    if (parent === void 0)
      return [];
    const nextParent = bodyParentId(parent);
    if (!nextParent || nextParent === bodyParentId(byId.get(componentId)?.parent))
      return [];
    return [{ parentId: nextParent, childId: componentId }];
  });
}
function resolveAuthoredChildOrder(container, page, authored) {
  const children = page.filter((component) => bodyParentId(component.parent) === container.id);
  const unknown = [];
  const ids = authored.flatMap((item) => {
    const ref2 = typeof item === "string" ? item : String(item);
    const child = children.find((candidate) => candidate.id === ref2) ?? children.find((candidate) => candidate.name === ref2);
    if (!child) {
      unknown.push(ref2);
      return [];
    }
    return [child.id];
  });
  return { order: normalizeChildOrder(ids, [...ids, ...currentChildOrder(container, page)]), unknown };
}
createRequire(import.meta.url);
var rect = external_exports.object({
  top: external_exports.number(),
  left: external_exports.number(),
  width: external_exports.number(),
  height: external_exports.number(),
  fillWidth: external_exports.boolean().optional().describe(FLEX_FILL_WIDTH_DESCRIPTION),
  widthPx: external_exports.number().positive().optional().describe(FLEX_WIDTH_PX_DESCRIPTION),
  grow: external_exports.number().positive().optional().describe(FLEX_GROW_DESCRIPTION),
  minWidthPx: external_exports.number().nonnegative().optional().describe(FLEX_MIN_WIDTH_PX_DESCRIPTION)
});
var RECT_KEYS = /* @__PURE__ */ new Set(["top", "left", "width", "height"]);
var layoutEntrySchema = strictEntry({
  component_id: external_exports.string(),
  desktop: rect.optional(),
  mobile: rect.optional(),
  parent: external_exports.string().optional(),
  slot_name: componentSlotSchema.optional()
}, (key) => {
  if (RECT_KEYS.has(key)) {
    return `Layout entry key "${key}" must be nested under desktop and/or mobile (e.g. { component_id, desktop: { top, left, width, height } }).`;
  }
  if (key === "layout" || key === "layouts") {
    return `Layout entry key "${key}" is not accepted; put the rect directly under desktop and/or mobile on the entry.`;
  }
  if (key === "definition" || key === "properties" || key === "styles") {
    return `Layout entry key "${key}" is not accepted by update_layout; edit component values with update_components.`;
  }
  return `Unknown layout entry key "${key}"; accepted keys are component_id, desktop, mobile, parent, slot_name.`;
});
function updateLayoutTool(client) {
  return {
    name: "update_layout",
    title: "Update Layout",
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false
    },
    description: "Move / resize existing components (batch) without touching their properties. `left`/`width` are in the immediate parent canvas's own 43-column grid, including nested containers; `top`/`height` are pixels. Full rows use width 43, independent of the parent outer width. Container/Form/modal insets may use left 2, width 39; grid-mode Listview full rows use left 0, width 43. Provide desktop and/or mobile per component. Use this to fix overlaps or reflow a page. Set `parent` to reparent; use `slot_name` (header/body/footer) for native ModalV2/Form/Container regions or modal for Kanban card-click content. `slot_name` alone keeps the current parent. A FlexContainer child takes its width from fillWidth/widthPx, not width/left; a component reparented into a FlexContainer is appended to its childOrder.",
    inputSchema: {
      app_id: external_exports.string(),
      version_id: external_exports.string(),
      page_id: external_exports.string(),
      layouts: external_exports.array(layoutEntrySchema).min(1)
    },
    async handler(args) {
      try {
        const summary = await client.getAppSummary(args.app_id);
        const page = summary.pages.find((candidate) => candidate.id === args.page_id);
        if (!page)
          return fail(new Error(`Page "${args.page_id}" does not exist in app "${args.app_id}".`));
        const components = new Map(page.components.map((component) => [component.id, component]));
        const layoutWarnings = [];
        const resolveErrors = [];
        const resolvedIds = /* @__PURE__ */ new Map();
        for (const layout of args.layouts) {
          if (!layout.desktop && !layout.mobile && layout.parent === void 0 && layout.slot_name === void 0) {
            resolveErrors.push(`Component "${layout.component_id}": nothing to update. Provide desktop and/or mobile rects, or a parent/slot_name change.`);
            continue;
          }
          if (resolvedIds.has(layout.component_id))
            continue;
          const resolution = resolveRef(page.components, layout.component_id, "Component", `on page "${args.page_id}"`);
          if (!resolution.ok) {
            resolveErrors.push(resolution.error);
            continue;
          }
          resolvedIds.set(layout.component_id, resolution.target.id);
          if (resolution.warning)
            layoutWarnings.push(resolution.warning);
        }
        if (resolveErrors.length)
          return fail(new Error(resolveErrors.join(" ")));
        args = {
          ...args,
          layouts: args.layouts.map((layout) => ({
            ...layout,
            component_id: resolvedIds.get(layout.component_id) ?? layout.component_id
          }))
        };
        const rootSlotWarnings = [];
        const parentErrors = [];
        const resolvedLayouts = args.layouts.map((layout) => {
          const current2 = components.get(layout.component_id);
          let parent = layout.parent;
          let slot_name = layout.slot_name;
          let parentType;
          if (typeof parent === "string" && parent) {
            const resolvedParent = resolveParentRef(page.components, parent);
            const entry = { parent, slot_name };
            const parentError = resolvedParent.ok ? applyResolvedParent(entry, resolvedParent) : resolvedParent.error;
            if (parentError) {
              parentErrors.push(`Component "${layout.component_id}": ${parentError}`);
              return { ...layout, parentType };
            }
            parent = entry.parent;
            slot_name = entry.slot_name;
          }
          if (slot_name !== void 0) {
            parent ??= current2.parent ? decodeComponentParent(current2.parent).parentId : void 0;
            if (!parent) {
              if (slot_name === "body") {
                rootSlotWarnings.push(`Component "${layout.component_id}": slot_name:"body" ignored on a root component (it has no parent slots).`);
                slot_name = void 0;
              } else {
                throw new Error(`Component "${layout.component_id}": slot_name:"${slot_name}" requires an existing or explicit parent.`);
              }
            }
          }
          if (parent) {
            const decoded = decodeComponentParent(parent);
            const parentComponent = components.get(decoded.parentId);
            if (parentComponent && isPackContainerType(parentComponent.type)) {
              const named = slot_name ?? (parent !== decoded.parentId ? decoded.slotName : void 0);
              const slot = resolvePackSlot(parentComponent, named, current2.name ?? current2.id);
              if (!slot.ok)
                parentErrors.push(slot.error);
              else {
                parent = decoded.parentId;
                slot_name = slot.slotName;
                parentType = parentComponent.type;
              }
            }
          }
          return { ...layout, parent, slot_name, parentType };
        });
        if (parentErrors.length) {
          return fail(new Error(`${parentErrors.join(" ")} (Nothing was saved: refused before any write.)`));
        }
        const changes = new Map(resolvedLayouts.map((layout) => [layout.component_id, layout]));
        const projected = page.components.map((component) => {
          const change = changes.get(component.id);
          if (!change)
            return component;
          const currentLayouts = component.layouts ?? {};
          return {
            ...component,
            layouts: {
              ...currentLayouts,
              desktop: change.desktop ?? currentLayouts?.desktop,
              mobile: change.mobile ?? currentLayouts?.mobile
            },
            parent: change.parent !== void 0 ? encodeComponentParent(change.parent, change.slot_name, change.parentType) : component.parent,
            slotName: change.slot_name
          };
        });
        const changedIds = new Set(resolvedLayouts.map((layout) => layout.component_id));
        const changed = projected.filter((component) => component.id && changedIds.has(component.id));
        const introducedForChanged = (lint) => changed.flatMap((component) => introducedLintFindings(lint([components.get(component.id)]), lint([component])));
        const errors = [
          ...introducedLintFindings(lintComponentSlots(page.components), lintComponentSlots(projected)),
          ...introducedForChanged((items) => items.flatMap((component) => lintComponentSpec(component).errors)),
          ...introducedForChanged(lintUnusableTextGeometry)
        ];
        if (errors.length)
          return fail(new Error(`${errors.join(" ")} (Nothing was saved: refused before any write.)`));
        const nestedWidths = new Set(lintNestedContainerWidths(projected));
        const warnings = [.../* @__PURE__ */ new Set([
          ...layoutWarnings,
          ...rootSlotWarnings,
          ...introducedForChanged((items) => items.flatMap((component) => lintComponentSpec(component).warnings)),
          ...introducedForChanged((items) => items.flatMap(lintStandardSingleLineInputHeight)),
          ...introducedForChanged(lintTextGeometry),
          ...lintRenderedGeometry(projected).filter((warning) => !nestedWidths.has(warning)),
          ...introducedLintFindings(lintNestedContainerWidths(page.components), [...nestedWidths])
        ])];
        const result = await client.updateLayouts({
          appId: args.app_id,
          versionId: args.version_id,
          pageId: args.page_id,
          layouts: resolvedLayouts.map((l) => ({
            componentId: l.component_id,
            desktop: l.desktop,
            mobile: l.mobile,
            parent: l.parent,
            slotName: l.slot_name,
            parentType: l.parentType
          }))
        });
        const appended = appendedChildOrders(page.components, reparentAdditions(page.components, resolvedLayouts.map((layout) => ({
          componentId: layout.component_id,
          parent: layout.parent !== void 0 ? encodeComponentParent(layout.parent, layout.slot_name, layout.parentType) : void 0
        }))));
        if (appended.size) {
          await client.updateComponents({
            appId: args.app_id,
            versionId: args.version_id,
            pageId: args.page_id,
            updates: [...appended].map(([componentId, order]) => ({
              componentId,
              definition: { properties: { childOrder: childOrderProperty(order) } }
            }))
          });
        }
        return ok({ ...result, warnings });
      } catch (err) {
        return fail(err);
      }
    }
  };
}
createRequire(import.meta.url);
var cached;
var SAMPLE_BLANKS = {
  ShadHero: { eyebrow: "", subtitle: "", meta: "{{[]}}", actionLabel: "" },
  ShadCardGrid: { badgeField: "", descriptionField: "", metaFields: "" },
  ShadRecordList: { metaFields: "", valueField: "", valueFormat: "auto" },
  // The sample's budget fields (spent, budget, note, status) are not a build's data: the config's own names stand.
  ShadProgressList: {
    labelField: "label",
    valueField: "value",
    targetField: "target",
    captionField: "",
    statusField: "",
    valueFormat: "auto"
  },
  ShadSchedule: { resourceField: "resource", resourceTitle: "" },
  // The sample's delivery stops (customer, address, eta, driver) are not a build's data: no rows, generic fields.
  ShadMap: { data: "{{[]}}", titleField: "name", subtitleField: "", popupFields: "" },
  // 'auto' reads money from a figure's label; the 'currency' default showed counts of rooms as dollars.
  ShadSummaryStrip: { valueFormat: "auto" },
  ShadTags: { tags: "{{[]}}", tagColors: "{{{}}}" },
  ShadAvatar: { names: "" },
  ShadLink: { linkTarget: "" },
  ShadCombobox: { searchPlaceholder: "Search..." },
  ShadMultiselect: { searchPlaceholder: "Search..." },
  ShadTagsInput: { suggestions: "{{[]}}" },
  // The sample greeting talks about orders, invoices and deliveries; a build's chat starts from its own history.
  ShadChat: { initialChat: "{{[]}}" },
  // The sample's 'set up your workspace' line is not a build's; completeTitle alone reads fine.
  ShadQuestionnaire: { completeText: "" }
};
var PACK_SAMPLE_TEXT = ["label", "title", "resourceTitle", "subTitle", "message"];
function registerPackDefinitions(extra) {
  packDefaultDefinition("");
  const defs = extra;
  for (const def of Object.values(defs)) {
    for (const key of PACK_SAMPLE_TEXT) {
      const entry = def?.properties?.[key];
      if (entry && typeof entry.value === "string" && entry.value && !entry.value.trim().startsWith("{{"))
        def.properties[key] = { ...entry, value: "" };
    }
  }
  Object.assign(activePackSet().definitions, defs);
}
function packDefaultDefinition(type) {
  if (!cached) {
    try {
      const path = resolve(dirname(fileURLToPath(import.meta.url)), "../data/pack-default-definitions.json");
      cached = JSON.parse(readFileSync(path, "utf8")).definitions ?? {};
      for (const [type2, blanks] of Object.entries(SAMPLE_BLANKS)) {
        const def = cached[type2];
        if (!def?.properties)
          continue;
        for (const [key, value] of Object.entries(blanks)) {
          if (key in def.properties)
            def.properties[key] = { ...def.properties[key], value };
        }
      }
    } catch {
      cached = {};
    }
  }
  return activePackSet().definitions[type] ?? cached[type];
}
createRequire(import.meta.url);
var words = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
var eventLabel = (s) => words(s).replace(/ (\w)/g, (_, c) => ` ${c.toLowerCase()}`);
var VALUE_TYPE = { string: "string", number: "number", boolean: "boolean", array: "array", object: "object", enumeration: "string" };
var stamp = (p) => {
  if (p.default === void 0)
    return p.type === "boolean" ? "{{false}}" : "";
  if (p.type === "boolean")
    return `{{${p.default}}}`;
  if (p.type === "enumeration" || p.type === "string")
    return String(p.default);
  return `{{${JSON.stringify(p.default)}}}`;
};
var SAMPLE_TEXT = /^(eyebrow|subtitle|description|meta|actionLabel|secondaryActionLabel|asideValue|asideLabel|changeLabel|change)$/;
var SAMPLE_LABELS = /* @__PURE__ */ new Set(["label", "title", "resourceTitle", "subTitle", "message"]);
var NEUTRAL_TEXT = /* @__PURE__ */ new Set(["Empty.description", "ListView.actionLabel"]);
var sampleBlank = (component, p) => {
  if (p.type === "boolean" || NEUTRAL_TEXT.has(`${component}.${p.name}`))
    return void 0;
  if (SAMPLE_TEXT.test(p.name))
    return p.type === "array" ? "{{[]}}" : "";
  const literal = typeof p.default === "string" && p.default !== "" && !p.default.trim().startsWith("{{");
  return SAMPLE_LABELS.has(p.name) && literal ? "" : void 0;
};
function legacyPackId(lib) {
  const name2 = lib.manifest?.manifestVersion === 2 ? lib.manifest.pack || lib.name : "";
  return typeof name2 === "string" ? name2.toLowerCase().replace(/[^a-z0-9]+/g, "") : "";
}
function packFromLibrary(lib, occupied = /* @__PURE__ */ new Set()) {
  const manifest = lib.manifest;
  if (lib.codeMode || !lib.revisions?.[0]?.version || !manifest?.components || !Object.keys(manifest.components).length)
    return null;
  if (manifest.manifestVersion !== void 0 && manifest.manifestVersion !== 2)
    return null;
  const legacy = legacyPackId(lib);
  const packId = legacy && !occupied.has(legacy) ? legacy : `lib${lib.id.replace(/-/g, "")}`;
  return packFromManifest(packId, lib.name, lib.revisions[0].version, manifest, {
    kind: "library",
    libraryId: lib.id,
    correlationId: lib.correlationId
  });
}
function packFromBuiltin(info, manifest) {
  if (!manifest?.components)
    return null;
  const packId = info.pack.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return packFromManifest(packId, info.displayName || info.pack, info.version ?? "", manifest, {
    kind: "builtin",
    libraryId: "",
    correlationId: "",
    serverPack: info.pack
  });
}
function packFromManifest(packId, libraryName, version, manifest, identity) {
  const { serverPack, ...packIdentity } = identity;
  if (!manifest.components)
    return null;
  const lib = { name: libraryName };
  const prefix = `Lib_${packId}_`;
  const schemas = {};
  const definitions = {};
  const components = {};
  const manifestListsSlots = Object.values(manifest.components).some((entry) => entry.slots !== void 0);
  for (const [name2, entry] of Object.entries(manifest.components)) {
    const type = `${prefix}${name2}`;
    const allProps = entry.props ?? [];
    const runtimeValue = (p) => p.name === "value" && p.inspector === "hidden" && allProps.some((q) => q.name === "defaultValue");
    const props = allProps.filter((p) => !runtimeValue(p));
    const fits = entry.fit === true;
    const slotInfo = packSlotsFromManifest(entry.slots ?? (manifestListsSlots ? [] : void 0), allProps);
    components[name2] = {
      type,
      props: props.map((p) => p.name),
      events: (entry.events ?? []).map((e) => e.name),
      styles: (entry.styles ?? []).map((s) => s.name),
      actions: (entry.actions ?? []).map((a) => a.name),
      fit: fits,
      ...entry.role ? { role: entry.role } : {},
      ...entry.roleProps ? { roleProps: entry.roleProps } : {},
      ...entry.roleEvents ? { roleEvents: entry.roleEvents } : {},
      ...entry.roleActions ? { roleActions: entry.roleActions } : {},
      // Preserve whether this manifest supplies slot metadata, including explicit empty lists.
      slotsKnown: manifestListsSlots,
      // The canvases a child may go on (lint.ts lintPackItemSlots), as the offline catalog lists them.
      ...entry.slots?.length ? { slots: entry.slots } : {}
    };
    schemas[type] = {
      type,
      name: type,
      // Read by the AI compiler, which plans in roles and resolves a role to this pack's component (libSwap.ts).
      pack: {
        id: packId,
        component: name2,
        ...entry.role ? { role: entry.role } : {},
        ...entry.roleProps ? { roleProps: entry.roleProps } : {},
        ...entry.roleEvents ? { roleEvents: entry.roleEvents } : {},
        ...entry.roleActions ? { roleActions: entry.roleActions } : {},
        ...entry.roleValues ? { roleValues: entry.roleValues } : {},
        ...entry.labelCase ? { labelCase: entry.labelCase } : {},
        slots: entry.slots ?? [],
        ...slotInfo ? { slotInfo } : {},
        ...manifest.surface ? { surface: manifest.surface } : {},
        ...manifest.themeMode ? { themeMode: manifest.themeMode } : {}
      },
      description: [
        `${entry.displayName ?? words(name2)} from the ${lib.name} pack.`,
        entry.usage,
        describePackSlots(slotInfo),
        fits ? "Sizes to its content in the app (Dynamic height on)." : "Drawn at the height you give it."
      ].filter(Boolean).join(" "),
      defaultSize: { width: entry.defaultWidth ?? 6, height: (entry.defaultHeight ?? 4) * 10 },
      properties: [
        ...props.map((p) => ({
          key: p.name,
          label: p.label ?? words(p.name),
          valueType: VALUE_TYPE[p.type] ?? "string",
          ...p.default !== void 0 ? { default: stamp(p) } : {},
          ...p.enumValues ? { allowedValues: p.enumValues } : {},
          ...p.description ? { description: p.description } : {}
        })),
        { key: "visibility", label: "Visibility", valueType: "boolean", default: "{{true}}" },
        // ToolJet's PackComponent saves it on every pack component; the host frees a hidden one's space with it.
        { key: "collapseWhenHidden", label: "Collapse when hidden", valueType: "boolean", default: "{{false}}" },
        { key: "loadingState", label: "Loading state", valueType: "boolean", default: "{{false}}" },
        { key: "disabledState", label: "Disable", valueType: "boolean", default: "{{false}}" },
        { key: "dynamicHeight", label: "Dynamic height", valueType: "boolean", default: fits ? "{{true}}" : "{{false}}" }
      ],
      styles: [
        ...(entry.styles ?? []).map((s) => ({ key: s.name, label: s.label ?? words(s.name), valueType: VALUE_TYPE[s.type] ?? "string" })),
        { key: "boxShadow", label: "Box shadow", valueType: "string" }
      ],
      events: (entry.events ?? []).map((e) => ({ id: e.name, label: e.displayName ?? eventLabel(e.name) })),
      actions: [
        ...(entry.actions ?? []).map((a) => ({
          handle: a.name,
          displayName: a.displayName ?? words(a.name),
          ...a.params?.length ? { params: a.params.map((p) => ({ handle: p.handle, displayName: p.displayName ?? words(p.handle) })) } : {}
        })),
        { handle: "setVisibility", displayName: "Set visibility", params: [{ handle: "visibility", displayName: "Value", defaultValue: "{{false}}" }] },
        { handle: "setLoading", displayName: "Set loading", params: [{ handle: "loading", displayName: "Value", defaultValue: "{{false}}" }] },
        { handle: "setDisable", displayName: "Set disable", params: [{ handle: "disable", displayName: "Value", defaultValue: "{{false}}" }] }
      ],
      exposedVariables: [
        // The default an agent-built component starts with: a blanked sample is advertised blank, as it is saved.
        ...allProps.map((p) => {
          const blank = p.default !== void 0 ? sampleBlank(name2, p) : void 0;
          const advertised = blank === void 0 ? p.default : blank === "{{[]}}" ? [] : "";
          return { name: p.name, ...advertised !== void 0 ? { default: advertised } : {} };
        }),
        { name: "isVisible", default: true },
        { name: "isLoading", default: false },
        { name: "isDisabled", default: false },
        ...entry.validation ? [{ name: "isValid", default: true }, { name: "isMandatory", default: false }] : []
      ]
    };
    definitions[type] = {
      properties: {
        ...Object.fromEntries(props.map((p) => [p.name, { value: sampleBlank(name2, p) ?? stamp(p) }])),
        visibility: { value: "{{true}}" },
        collapseWhenHidden: { value: "{{false}}" },
        loadingState: { value: "{{false}}" },
        disabledState: { value: "{{false}}" },
        dynamicHeight: { value: fits ? "{{true}}" : "{{false}}" }
      },
      styles: { boxShadow: { value: "0px 0px 0px 0px #00000040" } },
      others: { showOnDesktop: { value: "{{true}}" }, showOnMobile: { value: "{{false}}" } }
    };
  }
  return {
    pack: { pack: serverPack ?? packId, prefix, ...packIdentity, libraryName, version, components },
    schemas,
    definitions
  };
}
async function loadInstalledPacks(listLibraries, listBuiltin) {
  const builtin = await listBuiltin?.().catch(() => null);
  const libraries = await listLibraries().catch(() => []);
  const packs = (builtin ?? []).map((b) => packFromBuiltin(b.info, b.manifest)).filter((p) => !!p);
  const occupied = new Set(packs.map((p) => p.pack.prefix.slice(4, -1)));
  const nameCounts = /* @__PURE__ */ new Map();
  for (const lib of libraries) {
    occupied.add(`lib${lib.id.replace(/-/g, "")}`);
    if (lib.codeMode || !lib.revisions?.[0]?.version)
      continue;
    const name2 = legacyPackId(lib);
    nameCounts.set(name2, (nameCounts.get(name2) ?? 0) + 1);
  }
  for (const [name2, count] of nameCounts)
    if (count > 1)
      occupied.add(name2);
  for (const lib of libraries) {
    try {
      const built = packFromLibrary(lib, occupied);
      if (built)
        packs.push(built);
    } catch {
      console.error(`tooljet-mcp: skipped invalid component manifest for library ${lib.id}`);
    }
  }
  if (!packs.length)
    return [];
  registerComponentSchemas(Object.assign({}, ...packs.map((p) => p.schemas)));
  registerPackDefinitions(Object.assign({}, ...packs.map((p) => p.definitions)));
  registerLibraryPacks(packs.map((p) => p.pack));
  return packs.map((p) => `${p.pack.libraryName} ${p.pack.version}`);
}
createRequire(import.meta.url);
async function mapKeyRefusal(client, componentTypes, library) {
  if (![...componentTypes].includes("Map") || typeof client?.hasGoogleMapsKey !== "function")
    return void 0;
  let hasKey;
  try {
    hasKey = await client.hasGoogleMapsKey();
  } catch {
    return void 0;
  }
  if (hasKey !== false)
    return void 0;
  const noKey = "This ToolJet instance has no Google Maps API key (GOOGLE_MAPS_API_KEY), so a Map component shows a Google error instead of a map.";
  const ui2Map = "Use ShadMap, the ToolJet UI 2.0 Map: OpenStreetMap tiles, no key, one marker per data row read through latField, lngField and idField, with onMarkerClick and selectedMarker.";
  if (library === "ui2")
    return `${noKey} ${ui2Map}`;
  return `${noKey} In a ToolJet UI 2.0 app: ${ui2Map} In a UI 1.0 app, show the locations in a Table (a link column to https://www.google.com/maps?q=<lat>,<lng> opens each one), and tell the user in your reply that an in-app map needs the Google Maps API key on the instance.`;
}
createRequire(import.meta.url);
var CATALOG_SECTIONS = [
  "overview",
  "properties",
  "styles",
  "events",
  "actions",
  "exposedVariables",
  "defaultChildren",
  "renderingHints",
  "authoringHints"
];
var DEFAULT_TYPED_SECTIONS = [
  "overview",
  "properties",
  "events",
  "actions"
];
var CATALOG_TYPE_ALIASES = /* @__PURE__ */ new Map([
  ["gridview", {
    type: "Listview",
    note: 'ToolJet grid view is Listview with mode:"grid" (properties.mode.value); use type:"Listview" when creating it.'
  }]
]);
function resolveCatalogType(requestedType) {
  const alias = CATALOG_TYPE_ALIASES.get(requestedType.replace(/[\s_-]+/g, "").toLowerCase());
  if (alias)
    return { type: alias.type, alias: { requested_type: requestedType, note: alias.note } };
  if (getComponentSchema(requestedType))
    return { type: requestedType };
  const wanted = requestedType.replace(/[\s_-]+/g, "").toLowerCase();
  const types = getCatalog().map((entry) => entry.type);
  const near = types.find((type) => type.toLowerCase() === wanted) ?? types.find((type) => type.toLowerCase().replace(/v\d+$/, "") === wanted);
  return near ? { type: near, alias: { requested_type: requestedType, note: `There is no "${requestedType}"; this is ${near}. Use type "${near}".` } } : { type: requestedType };
}
var PACK_CONCEPTS = [
  [/table|grid|datatable/i, ["ShadTable"]],
  [/metric|stat|kpi/i, ["ShadStat", "ShadSparkline", "ShadSummaryStrip"]],
  [/summary|figures|totals|strip|headline/i, ["ShadSummaryStrip"]],
  [/recent|activity|feed|records?|orders|people|contacts|inbox/i, ["ShadRecordList"]],
  [/card|panel|surface/i, ['FlexContainer (cardStyle "shadcnCard")', "ShadCardGrid"]],
  [/gallery|tiles?|catalog|products?|cards|grid/i, ["ShadCardGrid"]],
  [/hero|header|masthead|jumbotron|cover|welcome/i, ["ShadHero"]],
  [/modal|dialog|sheet|drawer/i, ["ShadDialog"]],
  [/dropdown|menu/i, ["ShadDropdownMenu", "ShadSelect", "ShadCombobox"]],
  [/list/i, ["ShadListView", "ShadRecordList", "ShadKeyValue"]],
  [/chat|message|assistant|conversation|copilot|bot|thread/i, ["ShadChat"]],
  [/question|survey|quiz|onboarding|intake|wizard|poll|triage|form/i, ["ShadQuestionnaire"]],
  [/chart|graph/i, ["ShadBarChart", "ShadLineChart", "ShadAreaChart", "ShadPieChart", "ShadComboChart", "ShadScatterChart", "ShadFunnelChart", "ShadHeatmapChart"]],
  [/funnel|conversion/i, ["ShadFunnelChart"]],
  [/scatter|bubble|correlation/i, ["ShadScatterChart"]],
  [/heat|matrix|grid|calendar/i, ["ShadHeatmapChart"]],
  [/board|kanban|pipeline|stage|trello|dispatch|grouped by/i, ["ShadKanban"]],
  [/combo|composed|mixed|dual/i, ["ShadComboChart"]],
  [/label|title|typography/i, ["ShadHeading", "ShadText"]],
  [/date/i, ["ShadDatePicker", "ShadDateTimePicker", "ShadCalendar"]],
  [/toast|notification|banner/i, ["ShadAlert"]],
  [/divider/i, ["ShadSeparator"]],
  [/schedule|scheduler|booking|reservation|roster|rota|shift|on.?call|resource|timeline.?view|gantt|availability|rooms?/i, ["ShadSchedule"]],
  [/progress|goal|budget|quota|target|onboarding|checklist|capacity|completion/i, ["ShadProgressList", "ShadProgress"]],
  [/map|geo|location|pins?$|markers?|route|locator|spatial|leaflet|places|zones?$|territor|geofence|dispatch|fleet/i, ["ShadMap"]]
];
function packSuggestions(requestedType) {
  if (!/^Shad[A-Z]/.test(requestedType))
    return [];
  const rest = requestedType.slice(4);
  return [...new Set(PACK_CONCEPTS.filter(([pattern]) => pattern.test(rest)).flatMap(([, types]) => types))];
}
function nearbyTypes(requestedType) {
  const words2 = requestedType.split(/(?=[A-Z])|[\s_-]+/).map((word) => word.toLowerCase()).filter((word) => word.length >= 4);
  return getCatalog().map((entry) => entry.type).filter((type) => words2.some((word) => type.toLowerCase().includes(word))).slice(0, 6);
}
function selectEntries(entries, keys, detail) {
  const selected = keys?.length ? entries.filter((entry) => keys.includes(entry.key)) : entries;
  if (detail === "full" || keys?.length)
    return selected;
  return selected.map(({ key, valueType, valueTypes, allowedValues, requires, mutuallyExclusiveWith }) => ({
    key,
    ...valueType !== void 0 ? { valueType } : {},
    ...valueTypes !== void 0 ? { valueTypes } : {},
    ...allowedValues !== void 0 ? { allowedValues } : {},
    ...requires !== void 0 ? { requires } : {},
    ...mutuallyExclusiveWith !== void 0 ? { mutuallyExclusiveWith } : {}
  }));
}
function selectSchema(schema, args) {
  const detail = args.detail ?? "compact";
  const sections = new Set(args.sections ?? DEFAULT_TYPED_SECTIONS);
  const result = { type: schema.type };
  if (sections.has("overview")) {
    if (schema.name !== void 0)
      result.name = schema.name;
    if (schema.description !== void 0)
      result.description = schema.description;
    if (schema.defaultSize !== void 0)
      result.defaultSize = schema.defaultSize;
  }
  if (sections.has("properties")) {
    result.properties = selectEntries(schema.properties, args.property_keys, detail);
  }
  if (sections.has("styles")) {
    result.styles = selectEntries(schema.styles, args.style_keys, detail);
  }
  if (sections.has("events") && schema.events !== void 0)
    result.events = schema.events;
  if (sections.has("actions") && schema.actions !== void 0)
    result.actions = schema.actions;
  if (sections.has("exposedVariables") && schema.exposedVariables !== void 0) {
    result.exposedVariables = schema.exposedVariables;
  }
  if (sections.has("defaultChildren") && schema.defaultChildren !== void 0) {
    result.defaultChildren = schema.defaultChildren;
  }
  if (sections.has("renderingHints") && schema.renderingHints !== void 0) {
    result.renderingHints = schema.renderingHints;
  }
  if (sections.has("authoringHints") && schema.authoringHints !== void 0) {
    result.authoringHints = schema.authoringHints;
  }
  return result;
}
function legacyNotice(type) {
  const replacement = getLegacyComponentReplacement(type);
  return replacement ? {
    deprecated: true,
    replacement,
    deprecation_note: `"${type}" remains available only for inspecting or repairing existing apps. Use "${replacement}" for new components.`
  } : {};
}
async function instanceNote(client, type) {
  const refusal = type === "Map" ? await mapKeyRefusal(client, ["Map"]) : void 0;
  return refusal ? { instance_note: refusal } : {};
}
function getComponentCatalogTool(client) {
  return {
    name: "get_component_catalog",
    title: "Get Component Catalog",
    // Served from the bundled catalog in data/; never reaches the ToolJet instance.
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false
    },
    description: 'Discover ToolJet components. With no type(s), returns the lightweight palette. Use type for one component or types for a batch needed in the current page/phase. Typed reads default to detail:"compact" and the overview/properties/events/actions sections; compact property/style lists omit labels and defaults. Use detail:"full" or exact property_keys/style_keys only when those values are needed. Request renderingHints/authoringHints for layout-sensitive or nested components. Use requests when different types need different sections/keys in one call; top-level detail/sections/keys apply as defaults to every requested type, and the type/types/requests selectors may be combined. sections selects only overview, properties, styles, events, actions, exposedVariables, defaultChildren, renderingHints, and/or authoringHints; property_keys/style_keys narrow those arrays further. A batch returns {components,unknown_types}. GridView is a lookup alias for Listview mode:"grid"; component writes must still use type:"Listview". authoringHints covers nested contracts such as ModalV2 native slots, Table row-action Button columns, and Form JSON-schema field types. Fetch complex/unfamiliar contracts once and reuse them; never guess property/event/action ids.',
    inputSchema: {
      list_libraries: external_exports.boolean().optional().describe("List available shipped packs and published workspace libraries with their exact picker values and catalog prefixes."),
      type: external_exports.string().optional(),
      types: external_exports.array(external_exports.string()).min(1).max(25).optional(),
      requests: external_exports.array(external_exports.object({
        type: external_exports.string(),
        detail: external_exports.enum(["compact", "full"]).optional(),
        sections: external_exports.array(external_exports.enum(CATALOG_SECTIONS)).min(1).optional(),
        property_keys: external_exports.array(external_exports.string()).min(1).optional(),
        style_keys: external_exports.array(external_exports.string()).min(1).optional()
      })).min(1).max(25).optional(),
      detail: external_exports.enum(["compact", "full"]).optional(),
      sections: external_exports.array(external_exports.enum(CATALOG_SECTIONS)).min(1).optional(),
      property_keys: external_exports.array(external_exports.string()).min(1).optional(),
      style_keys: external_exports.array(external_exports.string()).min(1).optional()
    },
    async handler(args) {
      try {
        if (args?.list_libraries)
          return ok({ component_libraries: componentLibraryChoices() });
        const singleType = args?.type;
        const typesList = args?.types ?? [];
        const batch = args?.requests ?? [];
        const hasSelector = !!singleType || typesList.length > 0 || batch.length > 0;
        if (!hasSelector) {
          if (args.detail || args.sections || args.property_keys || args.style_keys) {
            return fail(new Error("Catalog detail/sections/key filters require `type`, `types`, or `requests`."));
          }
          return ok(getCatalog());
        }
        if (singleType && typesList.length === 0 && batch.length === 0) {
          const internal = internalComponentTypeNote(singleType);
          if (internal)
            return fail(new Error(`"${singleType}" ${internal}`));
          const resolved = resolveCatalogType(singleType);
          const schema = getComponentSchema(resolved.type);
          if (!schema) {
            const near = nearbyTypes(singleType);
            const suggested = [.../* @__PURE__ */ new Set([...packSuggestions(singleType), ...near])].slice(0, 6);
            const packTypes = /^Shad[A-Z]/.test(singleType) ? getCatalog().map((entry) => entry.type).filter((type) => /^Shad[A-Z]/.test(type)) : [];
            return ok({
              error: `Unknown component type "${singleType}". Call with no argument to list valid types.`,
              ...suggested.length ? { did_you_mean: suggested } : {},
              ...packTypes.length ? { pack_types: packTypes } : {}
            });
          }
          return ok({
            ...selectSchema(schema, args),
            ...legacyNotice(schema.type),
            ...resolved.alias ? { alias: resolved.alias } : {},
            ...await instanceNote(client, schema.type)
          });
        }
        const withDefaults = (type, over) => ({
          type,
          detail: over?.detail ?? args.detail,
          sections: over?.sections ?? args.sections,
          property_keys: over?.property_keys ?? args.property_keys,
          style_keys: over?.style_keys ?? args.style_keys
        });
        const ordered = [
          ...batch.map((r) => withDefaults(r.type, r)),
          ...typesList.map((t) => withDefaults(t)),
          ...singleType ? [withDefaults(singleType)] : []
        ];
        const components = [];
        const unknownTypes = [];
        const componentByResolvedType = /* @__PURE__ */ new Map();
        const seenUnknown = /* @__PURE__ */ new Set();
        for (const request of ordered) {
          if (!request.type)
            continue;
          const resolved = resolveCatalogType(request.type);
          const schema = internalComponentTypeNote(request.type) ? null : getComponentSchema(resolved.type);
          if (!schema) {
            if (!seenUnknown.has(request.type)) {
              seenUnknown.add(request.type);
              unknownTypes.push(request.type);
            }
            continue;
          }
          const existing = componentByResolvedType.get(resolved.type);
          if (existing) {
            if (resolved.alias) {
              const requestedAliases = Array.isArray(existing.requested_aliases) ? existing.requested_aliases : [];
              if (!requestedAliases.includes(request.type)) {
                existing.requested_aliases = [...requestedAliases, request.type];
              }
            }
            continue;
          }
          const component = {
            ...selectSchema(schema, request),
            ...legacyNotice(schema.type),
            ...resolved.alias ? { alias: resolved.alias } : {},
            ...resolved.alias ? { requested_aliases: [request.type] } : {},
            ...await instanceNote(client, schema.type)
          };
          components.push(component);
          componentByResolvedType.set(resolved.type, component);
        }
        const suggestions = Object.fromEntries(unknownTypes.map((type) => [type, [.../* @__PURE__ */ new Set([...packSuggestions(type), ...nearbyTypes(type)])].slice(0, 6)]).filter(([, near]) => near.length));
        const guessedPack = unknownTypes.some((type) => /^Shad[A-Z]/.test(type));
        return ok({
          components,
          unknown_types: unknownTypes,
          ...Object.keys(suggestions).length ? { suggestions } : {},
          ...guessedPack ? { pack_types: getCatalog().map((entry) => entry.type).filter((type) => /^Shad[A-Z]/.test(type)) } : {}
        });
      } catch (err) {
        return fail(err);
      }
    }
  };
}
createRequire(import.meta.url);
var BROWSER_USER = /\{\{[^}]*?\bglobals\s*\.\s*currentUser\b/;
function browserUserBindings(options, path = []) {
  if (typeof options === "string")
    return BROWSER_USER.test(options) ? [path.join(".") || "options"] : [];
  if (Array.isArray(options))
    return options.flatMap((value, index) => browserUserBindings(value, [...path, String(index)]));
  if (options && typeof options === "object") {
    return Object.entries(options).flatMap(([key, value]) => browserUserBindings(value, [...path, key]));
  }
  return [];
}
function browserUserMessage(queryName, paths) {
  return `Query "${queryName}": ${paths.join(", ")} ${paths.length > 1 ? "read" : "reads"} {{globals.currentUser.*}}, which the viewer's browser resolves and sends with the run, so anyone can send another user's email. In a Code mode app use {{globals.server.currentUser.*}} (email, id, firstName, groups), which ToolJet resolves on the server, for own-row filters and every "who" column (requester, approver, actor).`;
}
var CODE_PAGE_TRUE = /* @__PURE__ */ new Set([true, "true", "{{true}}"]);
function isCodeModeApp(app) {
  if (app?.build_mode === "code" || app?.buildMode === "code")
    return true;
  for (const page of Array.isArray(app?.pages) ? app.pages : []) {
    for (const entry of Object.values(page?.components ?? {})) {
      if (CODE_PAGE_TRUE.has(entry?.component?.definition?.properties?.codePage?.value))
        return true;
    }
  }
  return false;
}
function browserUserQueryProblems(app) {
  const queries = Array.isArray(app?.data_queries) ? app.data_queries : [];
  return queries.flatMap((query2) => {
    const paths = browserUserBindings(query2?.options ?? {});
    return paths.length ? [browserUserMessage(String(query2?.name ?? query2?.id ?? "query"), paths)] : [];
  });
}
createRequire(import.meta.url);
var positive = (name2, fallback) => {
  const value = Number(process.env[name2]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};
var MAX_SLOT_AGE_MS = 10 * 6e4;
var POLL_MS = 250;
var alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
};
var stale = (file) => {
  try {
    if (Date.now() - statSync(file).mtimeMs > MAX_SLOT_AGE_MS)
      return true;
    return !alive(Number(readFileSync(file, "utf8")));
  } catch {
    return false;
  }
};
var take = (dir, prefix, limit) => {
  for (let i = 0; i < limit; i++) {
    const file = join(dir, `${prefix}-${i}`);
    if (existsSync(file) && stale(file))
      rmSync(file, { force: true });
    try {
      const fd = openSync(file, "wx");
      writeFileSync(fd, String(process.pid));
      closeSync(fd);
      return file;
    } catch {
    }
  }
  return void 0;
};
var BuildCapacityError = class extends Error {
};
async function withBuildSlot(root2, workspaceId, work) {
  const dir = join(root2, ".slots");
  mkdirSync(dir, { recursive: true });
  const globalLimit = positive("MCP_CODE_BUILD_MAX_GLOBAL", 6);
  const workspaceLimit = positive("MCP_CODE_BUILD_MAX_WORKSPACE", 3);
  const deadline = Date.now() + positive("MCP_CODE_BUILD_WAIT_MS", 18e4);
  const release = [];
  try {
    for (; ; ) {
      const mine = take(dir, `ws-${workspaceId}`, workspaceLimit);
      const shared = mine && take(dir, "global", globalLimit);
      if (mine && shared) {
        release.push(mine, shared);
        break;
      }
      if (mine)
        rmSync(mine, { force: true });
      if (Date.now() >= deadline)
        throw new BuildCapacityError("Too many builds are running on this server right now. Try again in a minute.");
      await new Promise((resolve5) => setTimeout(resolve5, POLL_MS));
    }
    return await work();
  } finally {
    for (const file of release)
      rmSync(file, { force: true });
  }
}
async function withTestSlot(root2, work) {
  const dir = join(root2, ".slots");
  mkdirSync(dir, { recursive: true });
  const slot = take(dir, "test", positive("MCP_APP_TEST_MAX_LOCAL_RUNS", 2));
  if (!slot)
    return void 0;
  try {
    return await work();
  } finally {
    rmSync(slot, { force: true });
  }
}
async function withServiceTestSlot(root2, workspaceId, work) {
  const dir = join(root2, ".slots");
  mkdirSync(dir, { recursive: true });
  const mine = take(dir, `service-test-ws-${workspaceId}`, positive("MCP_APP_TEST_MAX_SERVICE_WORKSPACE", 3));
  if (!mine)
    return void 0;
  const shared = take(dir, "service-test", positive("MCP_APP_TEST_MAX_SERVICE_GLOBAL", 10));
  if (!shared) {
    rmSync(mine, { force: true });
    return void 0;
  }
  try {
    return await work();
  } finally {
    rmSync(mine, { force: true });
    rmSync(shared, { force: true });
  }
}
var LAST_USED = ".tooljet-last-used";
var CLEAN_MARKER = ".last-cleanup";
var HOME_PREFIX = "tj-code-home-";
function touchProject(dir) {
  const file = join(dir, LAST_USED);
  const now = /* @__PURE__ */ new Date();
  try {
    utimesSync(file, now, now);
  } catch {
    try {
      writeFileSync(file, "");
    } catch {
    }
  }
}
var lastUsed = (dir) => {
  for (const name2 of [LAST_USED, "app.json"]) {
    try {
      return statSync(join(dir, name2)).mtimeMs;
    } catch {
    }
  }
  return statSync(dir).mtimeMs;
};
function cleanOldProjects(root2) {
  const days = Number(process.env.MCP_CODE_PROJECT_TTL_DAYS ?? 14);
  if (!(days > 0) || !existsSync(root2))
    return;
  const marker = join(root2, CLEAN_MARKER);
  try {
    if (Date.now() - statSync(marker).mtimeMs < 36e5)
      return;
  } catch {
  }
  writeFileSync(marker, "");
  const oldest = Date.now() - days * 864e5;
  const isProject = (dir) => existsSync(join(dir, "app.json"));
  const projects = (dir, depth) => {
    if (isProject(dir))
      return [dir];
    if (depth === 0)
      return [];
    return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).flatMap((e) => projects(join(dir, e.name), depth - 1));
  };
  for (const entry of readdirSync(root2, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("."))
      continue;
    const dir = join(root2, entry.name);
    for (const project of projects(dir, entry.name.startsWith("d_") ? 2 : 1)) {
      if (lastUsed(project) < oldest)
        rmSync(project, { recursive: true, force: true });
    }
  }
  for (const entry of readdirSync(tmpdir(), { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith(HOME_PREFIX))
      continue;
    const dir = join(tmpdir(), entry.name);
    if (Date.now() - statSync(dir).mtimeMs > 864e5)
      rmSync(dir, { recursive: true, force: true });
  }
}
var CLI_HOME_PREFIX = HOME_PREFIX;
var TS_LINE = /^(\S+?):(\d+):(\d+) - error (TS\d+): (.*)$/;
var ESBUILD_LINE = /^(\S+?):(\d+):(\d+): ERROR: (.*)$/;
var CSS_IN_PLUGIN = /^\[plugin: [\w-]+\] (?:.*\/frontend\/)?(\S+?\.css):(\d+):(\d+): (.*)$/;
var MAX_MESSAGE = 300;
var clipText = (text2, max) => text2.length > max ? `${text2.slice(0, max)}...` : text2;
var inFrontend = (file) => file.startsWith("frontend/") ? file : `frontend/${file}`;
function fixFor(code, message) {
  if (/custom-component-sdk/.test(message) && /Cannot find module|Could not resolve/.test(message))
    return "the SDK's types are missing on this server, not in the code: never declare the module yourself; build again";
  if (/Cannot find module '\.{1,2}\/|Could not resolve "\.{1,2}\//.test(message))
    return "no such file: write it (files: [{ path, content }]) or correct the path";
  if (/Could not resolve "@tooljet\//.test(message))
    return "no such package: the SDK is @tooljet/custom-component-sdk, and data comes from ../tooljet.gen (useAppQuery)";
  if (/has no exported member|No matching export/.test(message))
    return "export that name from the file it is imported from, or import a name the file exports";
  if (code === "TS7006")
    return "give the parameter a type, or type the list it comes from (a Row type from tooljet.gen)";
  if (/'QueryError' is not assignable to type 'ReactNode'/.test(message))
    return "render error.message, not the error";
  if (/LucideIcon/.test(message))
    return "type the icon prop as LucideIcon: import type { LucideIcon } from 'lucide-react'";
  if (/\.data' is possibly 'undefined'/.test(message))
    return "data is undefined until the first run: const rows = q.data ?? []";
  if (code === "TS18047" || /'null' is not assignable/.test(message))
    return "a nullable column is T | null in its Row type: check for null, or use ?? ''";
  if (code === "TS2339" && /on type '\{|Row(\[\])?'/.test(message))
    return "not a field of this row: use only the fields its Row type in tooljet.gen lists";
  if (/has already been declared|Duplicate identifier|Cannot redeclare/.test(message))
    return "remove one of the two declarations";
  if (code === "CSS" && /Unknown word/.test(message))
    return "a stray */ or an unclosed comment or rule";
  return void 0;
}
var routeFix = (p) => !p.fix && p.code === "TS2345" && /routePath\(/.test(p.source ?? "") ? { ...p, fix: "add the route to app.json's routes (the build refreshes ROUTES), or use an id it has" } : p;
function parseBuildProblems(output) {
  const lines = output.split("\n");
  const problems = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const ts = TS_LINE.exec(line);
    if (ts) {
      const message = [ts[5]];
      let j = i + 1;
      while (j < lines.length && lines[j].trim() && !TS_LINE.test(lines[j].trim()) && !/^\d+ /.test(lines[j].trim())) {
        message.push(lines[j].trim());
        j++;
      }
      while (j < lines.length && !lines[j].trim())
        j++;
      const code = new RegExp(`^${ts[2]} (.*)$`).exec(lines[j]?.trim() ?? "");
      problems.push({
        at: `${inFrontend(ts[1])}:${ts[2]}:${ts[3]}`,
        code: ts[4],
        message: clipText(message.slice(0, 3).join(" / "), MAX_MESSAGE),
        ...code ? { source: clipText(code[1].trim(), 160) } : {}
      });
      continue;
    }
    const es = ESBUILD_LINE.exec(line);
    if (es) {
      const css = CSS_IN_PLUGIN.exec(es[4]);
      problems.push(css ? { at: `${inFrontend(css[1])}:${css[2]}:${css[3]}`, code: "CSS", message: clipText(css[4], MAX_MESSAGE) } : { at: `${inFrontend(es[1])}:${es[2]}:${es[3]}`, code: "ESBUILD", message: clipText(es[4], MAX_MESSAGE) });
    }
  }
  return problems.map((p) => routeFix({ ...p, ...fixFor(p.code, p.message) ? { fix: fixFor(p.code, p.message) } : {} }));
}
var fromChecked = (p) => routeFix({
  at: `${inFrontend(p.file)}:${p.line}:${p.column}`,
  code: p.code,
  message: clipText(p.message.split("\n").slice(0, 3).map((l) => l.trim()).join(" / "), MAX_MESSAGE),
  ...p.source ? { source: p.source } : {},
  ...fixFor(p.code, p.message) ? { fix: fixFor(p.code, p.message) } : {}
});
function formatProblems(problems, max = 40) {
  const groups = /* @__PURE__ */ new Map();
  for (const p of problems) {
    const file = p.at.replace(/:\d+:\d+$/, "");
    const key = `${file}\0${p.code}\0${p.message}`;
    const group = groups.get(key);
    if (group)
      group.at.push(p.at.slice(file.length));
    else
      groups.set(key, { first: p, at: [p.at] });
  }
  const lines = [...groups.values()].map(({ first, at }) => [`${at.join(", ")} ${first.code} ${first.message}`, first.source && `code: ${first.source}`, first.fix && `fix: ${first.fix}`].filter(Boolean).join(" | "));
  return lines.length > max ? [...lines.slice(0, max), `... and ${lines.length - max} more`] : lines;
}
function buildSummary(output) {
  const lines = output.split("\n").map((l) => l.trimEnd());
  const keep = lines.filter((l) => /^\s*(✗|✓|⚠)/.test(l) || /Build completed in/.test(l));
  return keep.join("\n");
}
var MAX_RESULTS_PER_FILE = 1e3;
var RUN_STATUSES = ["passed", "failed", "no_tests", "error", "timeout", "runner_unavailable"];
var TEST_STATUSES = ["passed", "failed", "skipped"];
var text = (value, max) => typeof value === "string" ? value.slice(0, max) : void 0;
var readResult = (item) => {
  const t = item ?? {};
  const name2 = text(t.name, 1e3);
  if (name2 === void 0 || !TEST_STATUSES.includes(t.status))
    return void 0;
  const error = t.error && typeof t.error === "object" ? t.error : void 0;
  const message = text(error?.message, 4e3);
  const stack = text(error?.stack, 4e3);
  return {
    name: name2,
    status: t.status,
    durationMs: typeof t.durationMs === "number" && Number.isFinite(t.durationMs) ? t.durationMs : 0,
    ...message !== void 0 ? { error: { message, ...stack !== void 0 ? { stack } : {} } } : {}
  };
};
function readTestRun(value) {
  if (!value || typeof value !== "object")
    return void 0;
  const run3 = value;
  if (!RUN_STATUSES.includes(run3.status) || !Array.isArray(run3.tests))
    return void 0;
  const tests = [];
  for (const item of run3.tests.slice(0, 1e3)) {
    const file = text(item?.file, 500);
    const result = readResult(item);
    if (file === void 0 || !result)
      return void 0;
    tests.push({ file, ...result });
  }
  const blockedRequests = (Array.isArray(run3.blockedRequests) ? run3.blockedRequests : []).slice(0, 200).map((url) => text(url, 500)).filter((url) => url !== void 0);
  const error = text(run3.error, 4e3);
  return {
    status: run3.status,
    durationMs: typeof run3.durationMs === "number" && Number.isFinite(run3.durationMs) ? run3.durationMs : 0,
    tests,
    blockedRequests,
    ...error !== void 0 ? { error } : {}
  };
}
function readFileRun(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return void 0;
  const run3 = value;
  if (!Array.isArray(run3.results) || run3.results.length > MAX_RESULTS_PER_FILE)
    return void 0;
  const results = [];
  for (const item of run3.results) {
    const result = readResult(item);
    if (!result)
      return void 0;
    results.push(result);
  }
  const blockedRequests = (Array.isArray(run3.blockedRequests) ? run3.blockedRequests : []).slice(0, 200).map((url) => text(url, 500)).filter((url) => url !== void 0);
  const loadError = text(run3.loadError, 4e3);
  return { results, blockedRequests, ...loadError !== void 0 ? { loadError } : {} };
}
var run = promisify(execFile);
var buildServiceUrl = () => process.env.MCP_CODE_BUILD_WORKER_URL?.trim().replace(/\/+$/, "") || void 0;
var POLL_MS2 = Number(process.env.MCP_CODE_BUILD_WORKER_POLL_MS ?? 1500);
var buildDeadlineMs = () => Number(process.env.MCP_CODE_BUILD_WORKER_TIMEOUT_MS ?? 10 * 6e4);
var testDeadlineMs = () => Number(process.env.MCP_CODE_BUILD_WORKER_TEST_TIMEOUT_MS ?? 5 * 6e4);
var strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
async function packProject(dir) {
  const { stdout } = await run("tar", ["-czf", "-", "--exclude=node_modules", "--exclude=frontend/dist", "-C", dir, "app.json", "frontend"], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024, env: { PATH: process.env.PATH ?? "/usr/bin:/bin", COPYFILE_DISABLE: "1" } });
  return stdout;
}
var maxResponseBytes = () => Number(process.env.MCP_CODE_BUILD_WORKER_MAX_RESPONSE_BYTES) || 64 * 1024 * 1024;
var ResponseTooLargeError = class extends Error {
  constructor(maxBytes) {
    super(`the build service's reply was larger than ${Math.round(maxBytes / 1024)} KB`);
  }
};
async function readCappedText(res, maxBytes) {
  if (Number(res.headers.get("content-length")) > maxBytes) {
    await res.body?.cancel().catch(() => void 0);
    throw new ResponseTooLargeError(maxBytes);
  }
  if (!res.body)
    return "";
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done)
      break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => void 0);
      throw new ResponseTooLargeError(maxBytes);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
async function runJob(dir, query2, noun, limitMs, fetchImpl) {
  const base2 = buildServiceUrl();
  if (!base2)
    throw new Error("MCP_CODE_BUILD_WORKER_URL is not set");
  const headers = { authorization: `Bearer ${process.env.MCP_CODE_BUILD_WORKER_TOKEN ?? ""}` };
  const deadline = Date.now() + limitMs;
  const bounded = (init = {}) => ({ ...init, signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) });
  const late = `the ${noun} did not finish in ${Math.max(1, Math.round(limitMs / 6e4))} minutes`;
  const failed = (error) => {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return { failure: timedOut ? late : error instanceof Error ? error.message : String(error), late: timedOut };
  };
  let id;
  try {
    const body = await packProject(dir);
    const res = await fetchImpl(`${base2}/jobs?${query2}`, bounded({ method: "POST", headers: { ...headers, "content-type": "application/gzip" }, body: new Uint8Array(body) }));
    if (res.status !== 202)
      return { failure: `HTTP ${res.status} ${(await readCappedText(res, 4096).catch(() => "")).trim().slice(0, 200)}`, late: false };
    id = JSON.parse(await readCappedText(res, 4096)).id;
  } catch (error) {
    return failed(error);
  }
  try {
    for (; ; ) {
      const res = await fetchImpl(`${base2}/jobs/${id}`, bounded({ headers }));
      if (!res.ok)
        return { failure: `HTTP ${res.status} reading ${noun} ${id}`, late: false };
      const job = JSON.parse(await readCappedText(res, maxResponseBytes()));
      if (job.status === "done" || job.status === "failed")
        return { job };
      if (Date.now() + POLL_MS2 > deadline)
        return { failure: `${noun} ${id}: ${late}`, late: true };
      await new Promise((resolve5) => setTimeout(resolve5, POLL_MS2));
    }
  } catch (error) {
    return failed(error);
  } finally {
    void fetchImpl(`${base2}/jobs/${id}`, { method: "DELETE", headers }).catch(() => void 0);
  }
}
var jobOutput = (job) => strip([job.output ?? "", job.error ? `
${job.error}` : ""].join("")).trim();
async function buildInService(dir, env, fetchImpl = fetch) {
  const started = Date.now();
  const outcome = await runJob(dir, `env=${env}`, "build", buildDeadlineMs(), fetchImpl);
  if ("failure" in outcome) {
    return {
      code: 1,
      ms: Date.now() - started,
      output: `The build service could not build this app (${outcome.failure}). Nothing was built here: try the build again in a minute.`
    };
  }
  const { job } = outcome;
  const output = jobOutput(job);
  const location = [job.location?.CLOUDFLARE_REGION, job.location?.CLOUDFLARE_LOCATION].filter(Boolean).join(" ") || void 0;
  const failedCode = job.exitCode && job.exitCode > 0 ? job.exitCode : 1;
  if (job.status !== "done" || (job.exitCode ?? 0) !== 0)
    return { code: failedCode, output, location, ms: Date.now() - started };
  const refused = job.bundleTgzBase64 ? writeDist(join(dir, "frontend"), Buffer.from(job.bundleTgzBase64, "base64")) : "the build service sent no bundle";
  if (refused) {
    return { code: failedCode, output: `${output}
${refused}. The previous build was kept; try the build again.`.trim(), location, ms: Date.now() - started };
  }
  return { code: 0, output, location, ms: Date.now() - started };
}
async function runTestsInService(dir, filter, fetchImpl = fetch) {
  const started = Date.now();
  const empty = (status, error) => ({ status, durationMs: Date.now() - started, tests: [], blockedRequests: [], error });
  const query2 = `kind=test${filter?.length ? `&filter=${encodeURIComponent(JSON.stringify(filter))}` : ""}`;
  const outcome = await runJob(dir, query2, "test run", testDeadlineMs(), fetchImpl);
  if ("failure" in outcome) {
    return outcome.late ? empty("timeout", `The tests did not finish in the build service (${outcome.failure}).`) : empty("runner_unavailable", `The build service could not run the tests (${outcome.failure}). Nothing ran here: try again in a minute.`);
  }
  const { job } = outcome;
  if (job.status !== "done" || (job.exitCode ?? 0) !== 0 || job.testRun === void 0) {
    const output = jobOutput(job);
    return empty("error", `The build service could not run the tests${output ? `: ${output.slice(-2e3)}` : ""}`);
  }
  return readTestRun(job.testRun) ?? empty("error", "The build service sent a test result that could not be read");
}
var ENTRY = /^[-d]/;
function irregularEntries(root2, at = root2) {
  return readdirSync(at, { withFileTypes: true }).flatMap((entry) => {
    const full = join(at, entry.name);
    const stat = lstatSync(full);
    if (stat.isDirectory())
      return irregularEntries(root2, full);
    return stat.isFile() ? [] : [full.slice(root2.length + 1)];
  });
}
function writeDist(frontend, tgz) {
  const scratch = mkdtempSync(join(tmpdir(), "tj-dist-"));
  const incoming = mkdtempSync(join(frontend, ".dist-incoming-"));
  try {
    const file = join(scratch, "bundle.tgz");
    writeFileSync(file, tgz);
    let listing;
    try {
      listing = execFileSync("tar", ["-tvzf", file], { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 }).toString();
    } catch {
      return "the bundle from the build service could not be read";
    }
    const lines = listing.split("\n").filter(Boolean);
    const bad = lines.filter((line) => !ENTRY.test(line) || / link to | -> /.test(line));
    if (bad.length)
      return `the bundle from the build service holds ${bad.length} link(s) or special file(s), which are refused (${bad[0].trim().slice(0, 160)})`;
    if (!lines.some((line) => line.startsWith("-")))
      return "the bundle from the build service is empty";
    execFileSync("tar", ["-xzf", file, "-C", incoming, "--no-same-owner"], { stdio: "pipe" });
    const irregular = irregularEntries(incoming);
    if (irregular.length)
      return `the bundle from the build service holds links or special files (${irregular.slice(0, 3).join(", ")}), which are refused`;
    const dist = join(frontend, "dist");
    rmSync(dist, { recursive: true, force: true });
    renameSync(incoming, dist);
    return void 0;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(incoming, { recursive: true, force: true });
  }
}
var realpath = (file) => {
  try {
    return realpathSync.native(file);
  } catch {
    const parent = dirname(file);
    return parent === file ? file : join(realpath(parent), basename(file));
  }
};
var isInside = (file, root2) => {
  const rel = relative(root2, file);
  return rel === "" || !rel.startsWith("..") && !isAbsolute(rel);
};
function testConfinement(projectRoot, runtimeDirs) {
  const absolute = resolve(projectRoot);
  return { projectRoot: absolute, roots: [...new Set([absolute, ...runtimeDirs].map((dir) => realpath(resolve(dir))))] };
}
function confinementDenial(confinement, file) {
  const real = realpath(resolve(confinement.projectRoot, file));
  if (confinement.roots.some((root2) => isInside(real, root2)))
    return void 0;
  return "a file outside the project; a test reads only the project and its installed packages.";
}
var confinementPlugin = (confinement) => ({
  name: "tooljet-app-test-confinement",
  setup(build) {
    build.onLoad({ filter: /.*/ }, (args) => {
      if (args.namespace !== "file")
        return void 0;
      const denial = confinementDenial(confinement, args.path);
      return denial ? { errors: [{ text: `Refused to load ${denial}` }] } : void 0;
    });
  }
});
function parseJsonc(text2) {
  let out = "";
  for (let i = 0; i < text2.length; i++) {
    const c = text2[i];
    if (c === '"') {
      const start = i;
      for (i++; i < text2.length && text2[i] !== '"'; i++)
        if (text2[i] === "\\")
          i++;
      out += text2.slice(start, i + 1);
    } else if (c === "/" && text2[i + 1] === "/") {
      while (i < text2.length && text2[i] !== "\n")
        i++;
      out += "\n";
    } else if (c === "/" && text2[i + 1] === "*") {
      const end = text2.indexOf("*/", i + 2);
      i = end < 0 ? text2.length : end + 1;
    } else
      out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}
var isFile = (file) => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};
function extendsTarget(confinement, spec, fromDir) {
  const isPath = isAbsolute(spec) || /^\.\.?([\\/]|$)/.test(spec);
  if (!isPath && spec.split(/[\\/]/).some((segment) => segment === "." || segment === "..")) {
    throw new Error(`Refused tsconfig.json: it extends "${spec}", a package path that leaves node_modules.`);
  }
  const candidates = (file) => file.endsWith(".json") ? [file] : [file, `${file}.json`, join(file, "tsconfig.json")];
  const bases = [];
  if (isPath)
    bases.push(resolve(fromDir, spec));
  else
    for (let dir = fromDir; isInside(dir, confinement.projectRoot); dir = dirname(dir))
      bases.push(join(dir, "node_modules", spec));
  for (const base2 of bases) {
    for (const file of candidates(base2)) {
      if (confinementDenial(confinement, file))
        throw new Error(`Refused tsconfig.json: it extends ${confinementDenial(confinement, file)}`);
      if (isFile(file))
        return file;
    }
  }
  return void 0;
}
function readCompilerOptions(confinement, file, seen) {
  if (seen.has(file) || seen.size > 16)
    return {};
  seen.add(file);
  const denial = confinementDenial(confinement, file);
  if (denial)
    throw new Error(`Refused tsconfig.json: it is ${denial}`);
  let config;
  try {
    config = parseJsonc(readFileSync(file, "utf8")) ?? {};
  } catch {
    throw new Error(`${relative(confinement.projectRoot, file)} is not valid JSON.`);
  }
  const specs = (Array.isArray(config.extends) ? config.extends : [config.extends]).filter((s) => typeof s === "string");
  let options = {};
  for (const spec of specs) {
    const target = extendsTarget(confinement, spec, dirname(file));
    if (target)
      options = { ...options, ...readCompilerOptions(confinement, target, seen) };
  }
  const own = { ...config.compilerOptions ?? {} };
  if (typeof own.baseUrl === "string")
    own.baseUrl = resolve(dirname(file), own.baseUrl);
  if (own.paths && typeof own.baseUrl !== "string" && typeof options.baseUrl !== "string")
    own.baseUrl = dirname(file);
  return { ...options, ...own };
}
var PASSED_OPTIONS = ["jsx", "jsxFactory", "jsxFragmentFactory", "jsxImportSource", "experimentalDecorators", "useDefineForClassFields", "verbatimModuleSyntax", "preserveValueImports", "importsNotUsedAsValues", "alwaysStrict"];
function confinedTsconfigRaw(confinement, tsconfigPath) {
  if (!isFile(tsconfigPath))
    return { compilerOptions: {} };
  const options = readCompilerOptions(confinement, tsconfigPath, /* @__PURE__ */ new Set());
  const compilerOptions = {};
  for (const name2 of PASSED_OPTIONS)
    if (options[name2] !== void 0)
      compilerOptions[name2] = options[name2];
  if (typeof options.baseUrl === "string") {
    const denial = confinementDenial(confinement, options.baseUrl);
    if (denial)
      throw new Error(`Refused tsconfig.json: its baseUrl is ${denial}`);
    compilerOptions.baseUrl = options.baseUrl;
  }
  if (options.paths && typeof options.paths === "object") {
    const base2 = compilerOptions.baseUrl ?? dirname(tsconfigPath);
    for (const targets of Object.values(options.paths)) {
      for (const target of Array.isArray(targets) ? targets : []) {
        const denial = typeof target === "string" ? confinementDenial(confinement, resolve(base2, target.replace(/\*/g, "_"))) : "not a path";
        if (denial)
          throw new Error(`Refused tsconfig.json: a paths target is ${denial}`);
      }
    }
    compilerOptions.paths = options.paths;
    compilerOptions.baseUrl = base2;
  }
  return { compilerOptions };
}
var RUNTIME_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "app-test-runtime");
var TEST_FILE = /\.test\.(tsx?|jsx?)$/;
var TESTED_TREE = /^frontend\/(src|styles)\/.+\.(tsx?|jsx?|mjs|cjs|css|json|md|svg|txt)$/;
var sha256 = (text2) => createHash("sha256").update(text2, "utf8").digest("hex");
function testedCodeHash(projectDir2) {
  const files = [];
  const walk = (rel) => {
    const abs = join(projectDir2, rel);
    if (!existsSync(abs))
      return;
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.name === "node_modules")
        continue;
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory())
        walk(child);
      else if (TESTED_TREE.test(child))
        files.push(child);
    }
  };
  walk("frontend/src");
  walk("frontend/styles");
  if (existsSync(join(projectDir2, "frontend/package.json")))
    files.push("frontend/package.json");
  files.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  return sha256(files.map((rel) => `${rel}\0${sha256(readFileSync(join(projectDir2, rel), "utf8"))}
`).join(""));
}
var appTestTypesPath = () => join(RUNTIME_DIR, "app-test.d.ts");
var DEFAULT_TIMEOUT_MS = Number(process.env.MCP_APP_TEST_TIMEOUT_MS ?? 5 * 6e4);
var optional = async (specifier) => {
  try {
    return await import(specifier);
  } catch {
    try {
      const path = createRequire(join(RUNTIME_DIR, "index.js")).resolve(specifier);
      return await import(pathToFileURL(path).href);
    } catch {
      return null;
    }
  }
};
function findTestFiles(projectDir2) {
  const src = join(projectDir2, "frontend", "src");
  if (!existsSync(src))
    return [];
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith("."))
        continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory())
        walk(full);
      else if (entry.isFile() && TEST_FILE.test(entry.name))
        out.push(full);
    }
  };
  walk(src);
  return out.sort();
}
var REACT = /^react(-dom)?(\/.*)?$/;
async function bundle(esbuild, projectDir2, testFile) {
  const frontend = join(projectDir2, "frontend");
  const packages = jsdomPackagesDir();
  const confinement = testConfinement(projectDir2, [RUNTIME_DIR, join(frontend, "node_modules"), ...packages ? [packages] : []]);
  let tsconfigRaw;
  try {
    tsconfigRaw = confinedTsconfigRaw(confinement, join(frontend, "tsconfig.json"));
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
  const plugin = {
    name: "tooljet-app-test",
    setup(build) {
      build.onResolve({ filter: /^@tooljet\/custom-component-sdk$/ }, () => ({ path: join(RUNTIME_DIR, "sdk-mock.js") }));
      build.onResolve({ filter: /^@tooljet\/app-test$/ }, () => ({ path: join(RUNTIME_DIR, "app-test.js") }));
      build.onResolve({ filter: REACT }, async (args) => {
        if (args.pluginData?.fromProject)
          return void 0;
        const found = await build.resolve(args.path, { kind: args.kind, resolveDir: frontend, pluginData: { fromProject: true } });
        return found.errors.length ? { errors: found.errors } : { path: found.path };
      });
    }
  };
  try {
    const result = await esbuild.build({
      entryPoints: [testFile],
      bundle: true,
      write: false,
      format: "iife",
      platform: "browser",
      target: "es2022",
      jsx: "automatic",
      sourcemap: false,
      logLevel: "silent",
      absWorkingDir: frontend,
      tsconfigRaw,
      nodePaths: [join(frontend, "node_modules")],
      define: { "process.env.NODE_ENV": '"development"' },
      banner: { js: 'globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.process = globalThis.process || { env: { NODE_ENV: "development" } };' },
      loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl", ".jpg": "dataurl", ".jpeg": "dataurl", ".gif": "dataurl", ".webp": "dataurl", ".woff": "empty", ".woff2": "empty" },
      plugins: [confinementPlugin(confinement), plugin]
    });
    return { code: result.outputFiles[0].text };
  } catch (err) {
    const messages = (err?.errors ?? []).map((e) => `${e.location ? `${e.location.file}:${e.location.line}: ` : ""}${e.text}`);
    return { error: messages.length ? messages.slice(0, 5).join("\n") : String(err?.message ?? err) };
  }
}
var hostedServer = false;
function markHostedServer() {
  hostedServer = true;
}
function hostTestRefusal() {
  if (process.env.MCP_APP_TEST_REQUIRE_SERVICE === "1" || hostedServer && process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED !== "1") {
    return "Tests run only in the build service sandbox here, and it is not configured (MCP_CODE_BUILD_WORKER_URL); nothing ran on this server.";
  }
  return void 0;
}
async function runAppTests(projectDir2, options = {}) {
  const started = Date.now();
  const done = (run3) => ({ ...run3, durationMs: Date.now() - started });
  const refusal = options.unsandboxed ? void 0 : hostTestRefusal();
  if (refusal)
    return done({ status: "runner_unavailable", tests: [], blockedRequests: [], error: refusal });
  const files = findTestFiles(projectDir2);
  if (!files.length)
    return done({ status: "no_tests", tests: [], blockedRequests: [] });
  if (!existsSync(join(projectDir2, "frontend", "node_modules", "react"))) {
    return done({ status: "error", tests: [], blockedRequests: [], error: "The project's dependencies are not installed (frontend/node_modules/react is missing): build the app first." });
  }
  const esbuild = await (options.loadEsbuild ?? (() => optional("esbuild")))();
  if (!esbuild)
    return done({ status: "runner_unavailable", tests: [], blockedRequests: [], error: "esbuild is not installed on the MCP host; the tests cannot run" });
  const fileTimeoutMs = options.fileTimeoutMs ?? Number(process.env.MCP_APP_TEST_FILE_TIMEOUT_MS ?? 6e4);
  const engine = jsdomEngine(fileTimeoutMs, options.unsandboxed === true);
  if ("unavailable" in engine)
    return done({ status: "runner_unavailable", tests: [], blockedRequests: [], error: engine.unavailable });
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const tests = [];
  const blocked = /* @__PURE__ */ new Set();
  let timedOut = false;
  let timer;
  const work = async () => {
    for (const file of files) {
      if (timedOut)
        break;
      const rel = relative(projectDir2, file).split(sep).join("/");
      const picked = options.filter?.length ? options.filter.filter((s) => s.file === rel) : void 0;
      if (picked && !picked.length)
        continue;
      const names = picked?.some((s) => !s.name) ? void 0 : picked?.map((s) => s.name);
      const bundled = await bundle(esbuild, projectDir2, file);
      if ("error" in bundled) {
        tests.push({ file: rel, name: "(file did not compile)", status: "failed", durationMs: 0, error: { message: bundled.error } });
        continue;
      }
      const ran2 = await engine.runFile(bundled.code, names);
      if (ran2.unavailable)
        return { status: "runner_unavailable", tests: [], blockedRequests: [...blocked], error: ran2.unavailable };
      ran2.blockedRequests.forEach((url) => blocked.add(url));
      if (ran2.timedOut) {
        const message = `The test file did not finish in ${Math.round(fileTimeoutMs / 1e3)}s: a test may wait forever or loop.`;
        tests.push({ file: rel, name: "(file timed out)", status: "failed", durationMs: fileTimeoutMs, error: { message } });
        continue;
      }
      if (ran2.outOfMemory) {
        const message = `The test file ran out of memory (${WORKER_HEAP_MB} MB): a test may build up data without end.`;
        tests.push({ file: rel, name: "(file ran out of memory)", status: "failed", durationMs: 0, error: { message } });
        continue;
      }
      if (ran2.loadError !== void 0) {
        tests.push({ file: rel, name: "(file did not load)", status: "failed", durationMs: 0, error: { message: `The test file did not load: ${ran2.loadError}` } });
        continue;
      }
      tests.push(...ran2.results.map((r) => ({ file: rel, ...r })));
    }
    const failed = tests.some((t) => t.status === "failed");
    const ran = tests.some((t) => t.status !== "skipped");
    return { status: failed ? "failed" : ran ? "passed" : "no_tests", tests, blockedRequests: [...blocked] };
  };
  const timeout = new Promise((resolveTimeout) => {
    timer = setTimeout(() => {
      timedOut = true;
      resolveTimeout({ status: "timeout", tests, blockedRequests: [...blocked], error: `The tests did not finish in ${Math.round(timeoutMs / 1e3)}s` });
    }, timeoutMs);
  });
  try {
    return done(await Promise.race([work(), timeout]));
  } finally {
    if (timer)
      clearTimeout(timer);
    engine.stop();
  }
}
var WORKER_HEAP_MB = Number(process.env.MCP_APP_TEST_HEAP_MB ?? 256);
var maxWorkerOutputBytes = () => Number(process.env.MCP_APP_TEST_MAX_OUTPUT_BYTES) || 8 * 1024 * 1024;
var crashed = (message) => ({ results: [], blockedRequests: [], loadError: message });
function workerCommand(names, fileTimeoutMs, unsandboxed) {
  const worker = join(RUNTIME_DIR, "jsdom-worker.mjs");
  const packages = jsdomPackagesDir();
  if (!packages)
    return { unavailable: "jsdom is not installed on the MCP host; the tests cannot run" };
  const node = [
    `--max-old-space-size=${WORKER_HEAP_MB}`,
    "--permission",
    `--allow-fs-read=${worker}`,
    `--allow-fs-read=${join(packages, "*")}`,
    worker,
    ...names?.length ? [JSON.stringify(names)] : []
  ];
  const nsjail = process.env.MCP_APP_TEST_NSJAIL;
  if (nsjail) {
    const seconds = String(Math.ceil(fileTimeoutMs / 1e3));
    const mounts = [.../* @__PURE__ */ new Set([RUNTIME_DIR, packages])].flatMap((dir) => ["--bindmount_ro", `${dir}:${dir}`]);
    return { command: nsjail, args: ["--config", join(RUNTIME_DIR, "nsjail.cfg"), ...mounts, "--time_limit", seconds, "--", process.execPath, ...node] };
  }
  if (unsandboxed || process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED === "1" && !hostTestRefusal())
    return { command: process.execPath, args: node };
  return { unavailable: "The test sandbox (nsjail) is not installed on this server, so the tests cannot run. An admin must install nsjail and set MCP_APP_TEST_NSJAIL." };
}
function jsdomPackagesDir() {
  try {
    const entry = createRequire(join(RUNTIME_DIR, "index.js")).resolve("jsdom");
    const at = entry.lastIndexOf(`${sep}node_modules${sep}`);
    return at === -1 ? void 0 : entry.slice(0, at + `${sep}node_modules`.length);
  } catch {
    return void 0;
  }
}
function jsdomEngine(fileTimeoutMs, unsandboxed) {
  if (!existsSync(join(RUNTIME_DIR, "jsdom-worker.mjs")))
    return { unavailable: "The test runtime is not installed on the MCP host" };
  const probe = workerCommand(void 0, fileTimeoutMs, unsandboxed);
  if ("unavailable" in probe)
    return probe;
  const running = /* @__PURE__ */ new Set();
  return {
    runFile: (code, names) => new Promise((resolveRun) => {
      const cmd = workerCommand(names, fileTimeoutMs, unsandboxed);
      if ("unavailable" in cmd)
        return resolveRun(crashed(cmd.unavailable));
      const env = { PATH: process.env.PATH, TZ: process.env.TZ, LANG: process.env.LANG };
      const child = spawn(cmd.command, cmd.args, { env, stdio: ["pipe", "pipe", "pipe"] });
      running.add(child);
      const maxOutput = maxWorkerOutputBytes();
      let out = "";
      let outBytes = 0;
      let flooded = false;
      let err = "";
      let outOfMemory = false;
      let killed = false;
      child.stdout.setEncoding("utf8").on("data", (chunk) => {
        if (flooded)
          return;
        outBytes += Buffer.byteLength(chunk);
        if (outBytes > maxOutput) {
          flooded = true;
          out = "";
          child.kill("SIGKILL");
          return;
        }
        out += chunk;
      });
      child.stderr.setEncoding("utf8").on("data", (chunk) => {
        if (/heap out of memory|Allocation failed|Fatal process out of memory|Cannot allocate memory/i.test(chunk))
          outOfMemory = true;
        if (err.length < 2e3)
          err += chunk;
      });
      const startedAt = Date.now();
      const killer = setTimeout(() => {
        killed = true;
        child.kill("SIGKILL");
      }, fileTimeoutMs);
      child.on("error", (e) => {
        clearTimeout(killer);
        running.delete(child);
        resolveRun(crashed(`the test worker could not start: ${e.message}`));
      });
      child.on("close", (code2, signal) => {
        clearTimeout(killer);
        running.delete(child);
        if (flooded)
          return resolveRun(crashed(`the test file printed more than ${Math.max(1, Math.round(maxOutput / 1024))} KB, so it was stopped`));
        const line = out.trim().split("\n").pop() ?? "";
        let parsed;
        try {
          parsed = JSON.parse(line);
        } catch {
          parsed = void 0;
        }
        if (parsed !== void 0) {
          const results = parsed?.results;
          if (Array.isArray(results) && results.length > MAX_RESULTS_PER_FILE) {
            return resolveRun(crashed(`the test worker reported more than ${MAX_RESULTS_PER_FILE} results in one file`));
          }
          const read = readFileRun(parsed);
          return resolveRun(read ?? crashed("the test worker reported a result that could not be read"));
        }
        if (/Couldn't launch the child process|clone\(flags=.*failed/.test(err)) {
          return resolveRun({ ...crashed(""), unavailable: "The test sandbox (nsjail) could not start on the MCP host: like RunPy, it needs the container to run with an unconfined seccomp profile" });
        }
        if (killed || Date.now() - startedAt >= fileTimeoutMs - 1e3)
          return resolveRun({ ...crashed(""), timedOut: true });
        if (outOfMemory)
          return resolveRun({ ...crashed(""), outOfMemory: true });
        const detail = err.split("\n").filter((l) => l.trim() && !/^\[[A-Z]\]\[/.test(l)).slice(0, 3).join(" ");
        return resolveRun(crashed(detail || `the test worker exited (${code2 ?? signal})`));
      });
      child.stdin.on("error", () => {
      });
      child.stdin.end(code);
    }),
    stop: () => {
      for (const child of running)
        child.kill("SIGKILL");
    }
  };
}
var DEFAULT_REGISTRY = "https://registry.npmjs.org/";
function realOrNearest(target) {
  let at = target;
  const rest = [];
  for (; ; ) {
    try {
      return join(realpathSync(at), ...rest.reverse());
    } catch {
      const parent = dirname(at);
      if (parent === at)
        return target;
      rest.push(at.slice(parent.length).replace(/^[\\/]+/, ""));
      at = parent;
    }
  }
}
var isInside2 = (base2, target) => {
  const rel = relative(base2, target);
  return rel === "" || !rel.startsWith("..") && !isAbsolute(rel);
};
function insideProject(dir, path, label = path) {
  const full = resolve(dir, path);
  if (!isInside2(resolve(dir), full))
    throw new Error(`"${label}" is outside the project`);
  const parts = relative(resolve(dir), full).split(sep).filter(Boolean);
  let at = resolve(dir);
  for (const part of parts) {
    at = join(at, part);
    let linked = false;
    try {
      linked = lstatSync(at).isSymbolicLink();
    } catch {
      break;
    }
    if (linked)
      throw new Error(`"${label}" goes through a link (${relative(dir, at).split(sep).join("/")}), which these tools never follow`);
  }
  if (!isInside2(realOrNearest(resolve(dir)), realOrNearest(full)))
    throw new Error(`"${label}" is outside the project`);
  return full;
}
function unstoredSegment(rel) {
  return rel.split("/").find((part) => part === "node_modules" || part.startsWith("."));
}
function unstoredSourceEntries(dir) {
  const found = [];
  const walk = (at) => {
    if (!existsSync(at))
      return;
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const full = join(at, entry.name);
      if (entry.name === "node_modules" || entry.name.startsWith("."))
        found.push(relative(dir, full).split(sep).join("/"));
      else if (entry.isDirectory())
        walk(full);
    }
  };
  walk(join(dir, "frontend", "src"));
  walk(join(dir, "frontend", "styles"));
  return found.sort();
}
function removeUnstoredSource(dir) {
  const found = unstoredSourceEntries(dir);
  for (const rel of found)
    rmSync(join(dir, rel), { recursive: true, force: true });
  return found;
}
var PATH_SPEC = /^(?:\.|~[\\/]|[\\/]|[a-zA-Z]:)/;
var TARBALL = /\.(?:tgz|tar\.gz|tar)$/i;
var REGISTRY_SPEC = /^[A-Za-z0-9.^~<>=*|+ -]*$/;
function nonRegistrySpec(spec) {
  if (typeof spec !== "string")
    return "it is not a version";
  const value = spec.trim();
  if (PATH_SPEC.test(value))
    return "it is a local path";
  if (TARBALL.test(value))
    return "it is a tarball file";
  if (/[:/\\#@]/.test(value))
    return "it is not a registry version (file:, link:, git, URL, GitHub, alias or workspace specs are refused)";
  if (!REGISTRY_SPEC.test(value))
    return "it is not a registry version or range";
  return void 0;
}
var DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
function configuredRegistry(env = process.env) {
  const raw = env.npm_config_registry || env.NPM_CONFIG_REGISTRY || DEFAULT_REGISTRY;
  return raw.endsWith("/") ? raw : `${raw}/`;
}
function foreignResolved(resolved, registry2 = configuredRegistry()) {
  if (typeof resolved !== "string")
    return "it has no download URL";
  let url;
  let reg;
  try {
    url = new URL(resolved);
    reg = new URL(registry2);
  } catch {
    return `it downloads from "${resolved.slice(0, 120)}", which is not a URL`;
  }
  if (url.username || url.password)
    return "its download URL carries credentials";
  const sameRegistry = url.origin === reg.origin && url.pathname.startsWith(reg.pathname);
  const publicRegistry = url.protocol === "https:" && url.host === "registry.npmjs.org";
  if (!sameRegistry && !publicRegistry)
    return `it downloads from ${url.origin}, not the configured registry (${reg.origin})`;
  if (publicRegistry)
    return void 0;
  if (url.protocol !== "https:" && reg.protocol !== url.protocol)
    return "it downloads over plain http";
  return void 0;
}
function dependencyProblems(dir, registry2 = configuredRegistry()) {
  return [...manifestProblems(dir), ...lockfileProblems(dir, registry2)];
}
function manifestProblems(dir) {
  const problems = [];
  const manifest = insideProject(dir, "frontend/package.json");
  if (!existsSync(manifest))
    return problems;
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(manifest, "utf8"));
  } catch {
    return ["frontend/package.json is not valid JSON"];
  }
  for (const field of DEPENDENCY_FIELDS) {
    const deps = pkg[field];
    if (!deps || typeof deps !== "object")
      continue;
    for (const [name2, spec] of Object.entries(deps)) {
      const why = nonRegistrySpec(spec);
      if (why)
        problems.push(`frontend/package.json ${field} "${name2}": "${String(spec).slice(0, 120)}": ${why}`);
    }
  }
  if (pkg.workspaces !== void 0)
    problems.push("frontend/package.json declares workspaces, which install other folders");
  for (const field of ["overrides", "resolutions"]) {
    const walk = (value, at) => {
      if (typeof value === "string") {
        const why = value.startsWith("$") ? void 0 : nonRegistrySpec(value);
        if (why)
          problems.push(`frontend/package.json ${field} ${at}: "${value.slice(0, 120)}": ${why}`);
      } else if (value && typeof value === "object") {
        for (const [key, child] of Object.entries(value))
          walk(child, at ? `${at} > ${key}` : key);
      }
    };
    walk(pkg[field], "");
  }
  return problems;
}
function lockfileProblems(dir, registry2 = configuredRegistry()) {
  const problems = [];
  for (const name2 of ["package-lock.json", "npm-shrinkwrap.json"]) {
    const file = insideProject(dir, `frontend/${name2}`);
    if (!existsSync(file))
      continue;
    let lock;
    try {
      lock = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      problems.push(`frontend/${name2} is not valid JSON`);
      continue;
    }
    for (const [key, entry] of Object.entries(lock.packages ?? {})) {
      if (key === "")
        continue;
      if (!/^node_modules\/(?:@[^/]+\/)?[^/]+(?:\/node_modules\/(?:@[^/]+\/)?[^/]+)*$/.test(key)) {
        problems.push(`frontend/${name2} entry "${key.slice(0, 120)}" is not an installed package (a linked folder)`);
        continue;
      }
      if (entry?.link) {
        problems.push(`frontend/${name2} entry "${key.slice(0, 120)}" is a link to a folder`);
        continue;
      }
      const why = entry?.resolved === void 0 ? void 0 : foreignResolved(entry.resolved, registry2);
      if (why)
        problems.push(`frontend/${name2} entry "${key.slice(0, 120)}": ${why}`);
    }
    const walkV1 = (deps, at) => {
      for (const [dep, entry] of Object.entries(deps ?? {})) {
        const where = at ? `${at} > ${dep}` : dep;
        const version = typeof entry?.version === "string" ? entry.version : "";
        if (/^(file|link|git|github|http|https):|^\.|\//.test(version))
          problems.push(`frontend/${name2} dependency "${where}" is "${version.slice(0, 120)}", not a registry package`);
        else if (entry?.resolved !== void 0) {
          const why = foreignResolved(entry.resolved, registry2);
          if (why)
            problems.push(`frontend/${name2} dependency "${where}": ${why}`);
        }
        walkV1(entry?.dependencies, where);
      }
    };
    if (!lock.packages)
      walkV1(lock.dependencies, "");
  }
  return [...new Set(problems)];
}
function dependencyRefusal(dir, what) {
  const problems = dependencyProblems(dir);
  if (!problems.length)
    return void 0;
  return new Error(`${what} was refused: the app's dependencies must all be registry packages from the configured registry.
` + problems.slice(0, 20).map((p) => `- ${p}`).join("\n") + (problems.length > 20 ? `
- and ${problems.length - 20} more` : "") + "\nRemove these packages with code_app_add_dependency (remove), or pin each to a registry version.");
}
function escapingLinks(dir) {
  const modules = join(dir, "frontend", "node_modules");
  if (!existsSync(modules))
    return [];
  let base2;
  try {
    base2 = realpathSync(dir);
  } catch {
    return [];
  }
  const sdk = (process.env.TOOLJET_SDK_SPEC ?? "").replace(/^file:/, "");
  let sdkReal;
  try {
    sdkReal = sdk ? realpathSync(sdk) : void 0;
  } catch {
    sdkReal = void 0;
  }
  const out = [];
  const check = (full) => {
    let link = false;
    try {
      link = lstatSync(full).isSymbolicLink();
    } catch {
      return;
    }
    if (!link)
      return;
    let target;
    try {
      target = realpathSync(full);
    } catch {
      return;
    }
    if (isInside2(base2, target) || sdkReal && target === sdkReal)
      return;
    out.push(relative(dir, full).split(sep).join("/"));
  };
  for (const entry of readdirSync(modules, { withFileTypes: true })) {
    const full = join(modules, entry.name);
    if (entry.name.startsWith("@") && entry.isDirectory()) {
      for (const child of readdirSync(full))
        check(join(full, child));
    } else {
      check(full);
    }
  }
  return out.sort();
}
function removeEscapingLinks(dir) {
  const links = escapingLinks(dir);
  if (!links.length)
    return void 0;
  for (const rel of links)
    rmSync(join(dir, rel), { force: true });
  return new Error(`The install linked ${links.join(", ")} to a folder outside the project; ${links.length > 1 ? "those links were" : "that link was"} removed. Only registry packages may be installed.`);
}
var WRITES_MARKER = join(".tooljet", "agent-writes.json");
function markAgentWrites(dir) {
  try {
    mkdirSync(join(dir, ".tooljet"), { recursive: true });
    writeFileSync(join(dir, WRITES_MARKER), JSON.stringify({ at: (/* @__PURE__ */ new Date()).toISOString(), pid: process.pid }) + "\n");
  } catch {
  }
}
var hasAgentWrites = (dir) => {
  const ttl = Number(process.env.MCP_CODE_WRITES_MARKER_TTL_MS ?? 6 * 36e5);
  const at = statSync(join(dir, WRITES_MARKER), { throwIfNoEntry: false })?.mtimeMs;
  return at !== void 0 && (!(ttl > 0) || Date.now() - at < ttl);
};
function clearAgentWrites(dir) {
  rmSync(join(dir, WRITES_MARKER), { force: true });
}
function beforePullCopies(dir) {
  const folder = join(dir, ".tooljet", "before-pull");
  if (!existsSync(folder))
    return [];
  return readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => ({ name: entry.name, at: statSync(join(folder, entry.name)).mtimeMs })).sort((a, b) => b.at - a.at || (a.name < b.name ? 1 : -1)).map((entry) => `.tooljet/before-pull/${entry.name}`);
}
function pruneBeforePull(dir, keep = 3) {
  const copies = beforePullCopies(dir);
  for (const old of copies.slice(keep))
    rmSync(join(dir, old), { recursive: true, force: true });
  return copies.slice(0, keep);
}
var alive2 = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};
var ProjectBusyError = class extends Error {
};
async function withProjectLock(lock, work, { waitMs, pollMs = 100 } = {}) {
  const wait = waitMs ?? Number(process.env.MCP_CODE_PROJECT_LOCK_WAIT_MS ?? 6e5);
  const stale2 = Number(process.env.MCP_CODE_PROJECT_LOCK_STALE_MS ?? 18e5);
  const deadline = Date.now() + wait;
  mkdirSync(dirname(lock), { recursive: true });
  const token = `${process.pid}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  for (; ; ) {
    try {
      mkdirSync(lock);
      writeFileSync(join(lock, "owner"), JSON.stringify({ pid: process.pid, at: Date.now(), token }));
      break;
    } catch (error) {
      if (error.code !== "EEXIST")
        throw error;
      let owner = {};
      try {
        owner = JSON.parse(readFileSync(join(lock, "owner"), "utf8"));
      } catch {
        owner = { at: statSync(lock, { throwIfNoEntry: false })?.mtimeMs };
      }
      const gone = owner.pid !== void 0 && owner.pid !== process.pid && !alive2(owner.pid) || owner.at !== void 0 && Date.now() - owner.at > stale2;
      if (gone) {
        rmSync(lock, { recursive: true, force: true });
        continue;
      }
      if (Date.now() >= deadline) {
        throw new ProjectBusyError("Another build is working on this app's code right now, so nothing was done. Try again in a minute.");
      }
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }
  try {
    return await work();
  } finally {
    try {
      const owner = JSON.parse(readFileSync(join(lock, "owner"), "utf8"));
      if (owner.token === token)
        rmSync(lock, { recursive: true, force: true });
    } catch {
    }
  }
}
var run2 = promisify(execFile);
var USER_WORDS = ` Talk to the user about "the app's code" and its versions (v1, v2): one version line, as for any app. Never say code version, revision, publishing code, bundle, library, manifest, root component, dev track or pin, and never show internal names, ids or paths.`;
var noCodeIdentity = (client) => ({
  client,
  workspaceId: async () => "",
  apiUrl: "",
  appUrl: ""
});
var scope = new AsyncLocalStorage();
var current = () => {
  const active = scope.getStore();
  if (!active)
    throw new Error("Code tools need a request identity");
  return active;
};
var SAFE_WORKSPACE = /^[A-Za-z0-9-]{1,64}$/;
var deploymentKey = (apiUrl) => {
  let url;
  try {
    url = new URL(apiUrl);
  } catch {
    throw new Error("This request names no valid ToolJet backend.");
  }
  if (!["http:", "https:"].includes(url.protocol))
    throw new Error("This request names no valid ToolJet backend.");
  const canonical = `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}`;
  return `d_${createHash("sha256").update(canonical).digest("hex").slice(0, 24)}`;
};
var inScope = (context, handler) => async (args) => {
  try {
    if (!context.credential?.sessionToken && !context.credential?.pat)
      throw new Error("Code tools act for a signed-in user, and this request names none.");
    const deployment = deploymentKey(context.apiUrl);
    const workspace = await context.workspaceId();
    if (!SAFE_WORKSPACE.test(workspace))
      throw new Error("This request has no valid workspace.");
    return await scope.run({ ...context, workspace, deployment, authorized: authorizedFor(context) }, () => handler(args));
  } catch (err) {
    return fail(err);
  }
};
var grantTtlMs = () => {
  const ttl = Number(process.env.MCP_CODE_APP_AUTH_TTL_MS ?? 3e4);
  return Number.isFinite(ttl) && ttl >= 0 ? ttl : 3e4;
};
var authorizations = /* @__PURE__ */ new WeakMap();
var authorizedFor = (context) => {
  const known = authorizations.get(context) ?? /* @__PURE__ */ new Map();
  authorizations.set(context, known);
  return known;
};
var authorizeApp = async (appId, need) => {
  const active = current();
  const key = `${active.deployment}\0${active.workspace}\0${appId}`;
  const known = active.authorized.get(key);
  if (known && Date.now() - known.at < grantTtlMs() && known[need])
    return;
  active.authorized.delete(key);
  let app;
  try {
    app = await active.client.getApp(appId);
  } catch {
    throw new Error(`App ${appId} was not found in this workspace.`);
  }
  const owner = app?.organizationId ?? app?.organization_id;
  if (!owner || owner !== active.workspace)
    throw new Error(`App ${appId} was not found in this workspace.`);
  if (app?.type === "module") {
    throw new Error(`App ${appId} is a module, and Code mode is for apps only: its code cannot be read, changed, built or installed here. Nothing was changed. For a Code mode build, create an app with create_app build_mode "code".`);
  }
  const versionId = app?.editing_version?.id ?? app?.editingVersion?.id;
  let access;
  try {
    if (!versionId)
      throw new Error("no version");
    access = await active.client.codeSourceAccess(appId, versionId);
  } catch {
    throw new Error(need === "edit" ? `ToolJet could not confirm that you can edit app ${appId}, so nothing was changed.` : `ToolJet could not confirm that you can read app ${appId}'s code, so nothing was read.`);
  }
  const grant = { read: access.read, edit: access.read && access.write, at: Date.now() };
  active.authorized.set(key, grant);
  if (need === "edit" && !grant.edit) {
    throw new Error(grant.read ? `You can view app ${appId} but not edit it, so its code cannot be changed, built or installed here.` : `You can view app ${appId} but not edit it or read its code, so its code cannot be changed, built or installed here.`);
  }
  if (need === "read" && !grant.read)
    throw new Error(`You can use app ${appId} but ToolJet does not let you read its code.`);
};
var baseRoot = () => resolve(process.env.TOOLJET_CODE_APP_ROOT || join(homedir(), "tooljet-code-apps"));
var root = () => join(baseRoot(), current().deployment, current().workspace);
var legacyFolders = () => {
  const owner = process.env.MCP_CODE_LEGACY_DEPLOYMENT_URL || process.env.TOOLJET_URL || process.env.TOOLJET_DEPLOYMENT_URL || process.env.TOOLJET_APP_URL || "http://localhost:3000";
  try {
    if (deploymentKey(owner) !== current().deployment)
      return [];
  } catch {
    return [];
  }
  return [join(baseRoot(), current().workspace), baseRoot()];
};
var NAME = /^[a-z][a-z0-9-]{1,40}$/;
var projectDir = (name2) => {
  if (!NAME.test(name2))
    throw new Error(`name must match ${NAME} (lowercase letters, digits, hyphens)`);
  return join(root(), name2);
};
var appIdOf = (dir) => {
  try {
    return JSON.parse(readFileSync(join(dir, "app.json"), "utf8")).appId;
  } catch {
    return void 0;
  }
};
var projectsIn = (folder, appId) => {
  if (!existsSync(folder))
    return [];
  return readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory() && NAME.test(entry.name) && appIdOf(join(folder, entry.name)) === appId).map((entry) => entry.name).sort((a, b) => statSync(join(folder, b, "app.json")).mtimeMs - statSync(join(folder, a, "app.json")).mtimeMs);
};
var projectsForApp = (appId) => {
  for (const folder of legacyFolders()) {
    for (const name2 of projectsIn(folder, appId)) {
      mkdirSync(root(), { recursive: true });
      if (!existsSync(join(root(), name2)))
        renameSync(join(folder, name2), join(root(), name2));
    }
  }
  return projectsIn(root(), appId);
};
var APP_ID = external_exports.string().uuid().optional().describe("The app's id: finds its project, so you never have to know the folder name");
var PROJECT_NAME = external_exports.string().regex(NAME).optional().describe("The project folder, when you know it; app_id is enough");
var locateProject = async (args, need) => {
  let dir;
  if (args.app_id) {
    await authorizeApp(args.app_id, need);
    const [found] = projectsForApp(args.app_id);
    if (!found)
      throw new Error(`no Code mode project for app ${args.app_id}; call code_app_scaffold with this app_id`);
    dir = join(root(), found);
  } else {
    if (!args.name)
      throw new Error("give app_id (or the project name)");
    dir = projectDir(args.name);
    const legacy = existsSync(join(dir, "app.json")) ? void 0 : legacyFolders().map((folder) => join(folder, args.name)).find((candidate) => existsSync(join(candidate, "app.json")));
    const owner = appIdOf(legacy ?? dir);
    if (!owner)
      throw new Error(`no app project "${args.name}"; call code_app_scaffold first`);
    await authorizeApp(owner, need);
    if (legacy) {
      mkdirSync(root(), { recursive: true });
      renameSync(legacy, dir);
    }
  }
  touchProject(dir);
  return dir;
};
var projectLockPath = (dir) => join(baseRoot(), ".locks", `${current().deployment}.${current().workspace}.${basename(dir)}`);
var onProject = (dir, work) => withProjectLock(projectLockPath(dir), work);
var STYLE_FILES = /* @__PURE__ */ new Set(["frontend/styles/theme.css", "frontend/styles/global.css"]);
var editable = (dir, path) => {
  const full = resolve(dir, path);
  const rel = relative(dir, full).split(sep).join("/");
  if (!(rel === "app.json" || STYLE_FILES.has(rel) || rel.startsWith("frontend/src/") && !rel.endsWith("tooljet.gen.ts"))) {
    throw new Error(`"${path}" is not editable: write app.json, frontend/styles/theme.css, frontend/styles/global.css or files under frontend/src/ (tooljet.gen.ts is generated)`);
  }
  const unstored = unstoredSegment(rel.slice("frontend/".length));
  if (rel.startsWith("frontend/") && unstored) {
    throw new Error(unstored === "node_modules" ? `"${path}" is not editable: nothing may be written under a node_modules folder (add packages with code_app_add_dependency)` : `"${path}" is not editable: files and folders whose names start with a dot are never stored with the app`);
  }
  return insideProject(dir, rel, path);
};
var TEXT = /\.(tsx?|jsx?|json|css|md)$/i;
var listFiles = (dir, base2 = dir, out = []) => {
  if (!existsSync(dir))
    return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist"].includes(entry.name) || entry.name.startsWith("."))
      continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory())
      listFiles(full, base2, out);
    else if (entry.isFile() && TEXT.test(entry.name) && entry.name !== "package-lock.json")
      out.push(relative(base2, full).split(sep).join("/"));
  }
  return out.sort();
};
var strip2 = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
var HOST_ENV = [
  "PATH",
  "TMPDIR",
  "TEMP",
  "TMP",
  "LANG",
  "LC_ALL",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "no_proxy",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "TOOLJET_SDK_SPEC",
  "TOOLJET_APP_SCANNER_BIN"
];
var SECRET_NAME = /TOKEN|SECRET|PASSWORD|PASSWD|KEY|PAT$|CREDENTIAL|COOKIE/i;
var operatorEnv = () => (process.env.MCP_CODE_CLI_ENV_PASS ?? "").split(",").map((name2) => name2.trim()).filter((name2) => name2 && !SECRET_NAME.test(name2));
var cliHome;
var buildHome = () => cliHome ??= mkdtempSync(join(tmpdir(), CLI_HOME_PREFIX));
process.once("exit", () => {
  if (cliHome)
    rmSync(cliHome, { recursive: true, force: true });
});
var cliEnv = () => {
  const active = current();
  const env = {};
  for (const name2 of [...HOST_ENV, ...operatorEnv()])
    if (process.env[name2] !== void 0)
      env[name2] = process.env[name2];
  const { sessionToken, pat } = active.credential ?? {};
  return {
    ...env,
    HOME: buildHome(),
    USERPROFILE: buildHome(),
    FORCE_COLOR: "0",
    // The CLI is oclif: under NODE_ENV=development it loads its TypeScript sources instead of the build and fails
    // ("Unexpected token ':'"). A ToolJet server running in development passes that on to this MCP server.
    NODE_ENV: "production",
    TOOLJET_CLI_SERVER_MODE: "1",
    TOOLJET_URL: active.apiUrl,
    TOOLJET_APP_URL: process.env.TOOLJET_DEPLOYMENT_URL ?? active.appUrl,
    ...sessionToken ? { TOOLJET_SESSION_TOKEN: sessionToken, TOOLJET_WORKSPACE_ID: active.workspace } : { TOOLJET_PAT: pat },
    // npm's cache is by content hash, so projects can share it; a home per process alone would download everything each build.
    npm_config_cache: process.env.MCP_CODE_NPM_CACHE ?? join(baseRoot(), ".npm-cache"),
    ...registry() ? { npm_config_registry: registry() } : {}
  };
};
var registry = () => process.env.npm_config_registry ?? process.env.NPM_CONFIG_REGISTRY;
var COUNTED_COMMANDS = /* @__PURE__ */ new Set(["library build", "app dev", "app install", "app check"]);
var runCli = async (cwd, args, timeoutMs) => {
  const [cmd, pre] = process.env.TOOLJET_CLI ? ["node", [process.env.TOOLJET_CLI]] : ["tooljet", []];
  try {
    const { stdout, stderr } = await run2(cmd, [...pre, ...args], { cwd, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, env: cliEnv() });
    return { code: 0, output: strip2(stdout + stderr) };
  } catch (err) {
    const e = err;
    return { code: typeof e.code === "number" ? e.code : 1, output: strip2((e.stdout ?? "") + (e.stderr ?? e.message ?? "")) };
  }
};
var serverModeChecked;
var requireServerModeCli = () => {
  if (process.env.MCP_CODE_CLI_HANDSHAKE === "0")
    return Promise.resolve();
  serverModeChecked ??= runCli(baseRoot(), ["app", "server-mode"], 6e4).then((answer) => {
    if (!answer.output.includes("tooljet-server-mode:1")) {
      serverModeChecked = void 0;
      throw new Error("This server's ToolJet CLI does not support server mode, so Code builds are off here. Update the CLI.");
    }
  });
  return serverModeChecked;
};
var cliReady;
var codeCliProblem = () => {
  if (process.env.MCP_CODE_CLI_HANDSHAKE === "0")
    return Promise.resolve(void 0);
  cliReady ??= (async () => {
    const [cmd, pre] = process.env.TOOLJET_CLI ? ["node", [process.env.TOOLJET_CLI]] : ["tooljet", []];
    const env = { HOME: buildHome(), USERPROFILE: buildHome(), FORCE_COLOR: "0", NODE_ENV: "production", TOOLJET_CLI_SERVER_MODE: "1" };
    for (const name2 of HOST_ENV)
      if (process.env[name2] !== void 0)
        env[name2] = process.env[name2];
    try {
      const { stdout, stderr } = await run2(cmd, [...pre, "app", "server-mode"], { timeout: 6e4, env });
      if (strip2(stdout + stderr).includes("tooljet-server-mode:1"))
        return void 0;
      return CLI_TOO_OLD;
    } catch (err) {
      const e = err;
      if (e.code === "ENOENT" || /MODULE_NOT_FOUND|Cannot find module/.test(e.stderr ?? ""))
        return CLI_MISSING;
      return /Unknown command|not a tooljet command|command .*not found/i.test(strip2((e.stdout ?? "") + (e.stderr ?? ""))) ? CLI_TOO_OLD : CLI_MISSING;
    }
  })().then((problem) => {
    if (problem)
      cliReady = void 0;
    return problem;
  });
  return cliReady;
};
var CLI_FIX = "install it with `npm install -g @tooljet/cli@beta` (or set TOOLJET_CLI to its entry point), then try again";
var CLI_MISSING = `Code mode apps are built with the ToolJet CLI on the machine running this MCP server, and it is not installed: ${CLI_FIX}. No app was created. Or build a visual app (create_app without build_mode).`;
var CLI_TOO_OLD = `The ToolJet CLI on the machine running this MCP server is too old for Code mode: ${CLI_FIX}. No app was created. Or build a visual app (create_app without build_mode).`;
async function cli(cwd, args, timeoutMs = 3e5) {
  mkdirSync(baseRoot(), { recursive: true });
  await requireServerModeCli();
  const command = args.filter((a) => !a.startsWith("-")).slice(0, 2).join(" ");
  if (!COUNTED_COMMANDS.has(command))
    return runCli(cwd, args, timeoutMs);
  return withBuildSlot(baseRoot(), `${current().deployment}.${current().workspace}`, () => runCli(cwd, args, timeoutMs));
}
var PLACEHOLDER_NAME = /^Untitled App\b/;
async function nameApp(client, dir, name2, replaceName) {
  let snapshot;
  try {
    snapshot = JSON.parse(readFileSync(join(dir, ".tooljet", "snapshot.json"), "utf8"));
  } catch {
    return {};
  }
  const standIn = PLACEHOLDER_NAME.test(snapshot.appName ?? "") || !!replaceName && snapshot.appName === replaceName;
  if (!client || !snapshot.appId || !snapshot.versionId || !standIn || snapshot.appName === name2)
    return {};
  try {
    await client.renameApp(snapshot.appId, snapshot.versionId, name2);
    return { renamed_to: name2 };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/exist|unique|duplicate|taken|conflict|409|422/i.test(message))
      return { rename_warning: `Could not name the app: ${message}` };
    const fallback = `${name2} ${Math.random().toString(36).slice(2, 5)}`;
    await client.renameApp(snapshot.appId, snapshot.versionId, fallback);
    return { renamed_to: fallback, rename_warning: `App name "${name2}" is already used in this workspace; the app was named "${fallback}" instead.` };
  }
}
function parseReport(output) {
  const start = output.indexOf("{");
  const end = output.lastIndexOf("}");
  if (start < 0 || end < start)
    return null;
  try {
    return JSON.parse(output.slice(start, end + 1));
  } catch {
    return null;
  }
}
var securitySummary = (security) => !security ? { error: "no security report (the CLI predates tooljet app check --json)" } : security.error ? { error: security.error } : {
  gate: security.gate,
  counts: security.counts,
  not_run: (security.notRun ?? []).map((n) => `${n.id}${n.reason ? `: ${n.reason}` : ""}`),
  findings: (security.findings ?? []).slice(0, 40),
  ...(security.findings?.length ?? 0) > 40 ? { more_findings: security.findings.length - 40 } : {}
};
function withDependencies(pkg, packages) {
  const dependencies = { ...pkg.dependencies ?? {} };
  for (const p of packages)
    dependencies[p.name] = p.version;
  return { ...pkg, dependencies: Object.fromEntries(Object.entries(dependencies).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) };
}
function withoutDependencies(pkg, names) {
  const drop = (deps) => deps && Object.fromEntries(Object.entries(deps).filter(([name2]) => !names.includes(name2)));
  return { ...pkg, ...pkg.dependencies ? { dependencies: drop(pkg.dependencies) } : {}, ...pkg.devDependencies ? { devDependencies: drop(pkg.devDependencies) } : {} };
}
var PACKAGE_NAME = /^(@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/;
var PACKAGE_SPEC = /^(@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*(@[A-Za-z0-9.^~<>=*| -]+)?$/;
function codeAppScaffoldTool(context) {
  return {
    name: "code_app_scaffold",
    title: "Scaffold Code Mode App",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: "Create the Code mode project for an app you created with create_app: app.json (the app and its routes, its screens) and frontend/ (React + TypeScript on shadcn + Tailwind, react-router through AppRouter). Create the app's queries (code_app_data) BEFORE this, so the typed hooks it writes (frontend/src/tooljet.gen.ts: useAppQuery, row types, ROUTES, routePath, PAGES) list them. Returns the files and the generated hooks." + USER_WORDS,
    inputSchema: {
      name: external_exports.string().regex(NAME).describe("Project folder: lowercase letters, digits and hyphens, e.g. inventory-console"),
      display_name: external_exports.string().min(1).max(100).describe(`The app's name; an app still called "Untitled App" is renamed to it`),
      app_id: external_exports.string().uuid().describe("The app from create_app"),
      rename_from: external_exports.string().max(100).optional().describe("Set by ToolJet; leave it out")
    },
    handler: inScope(context, async (args) => {
      try {
        await authorizeApp(args.app_id, "edit");
        cleanOldProjects(baseRoot());
        const [existing] = projectsForApp(args.app_id);
        let name2 = args.name;
        const taken = !existing && appIdOf(projectDir(name2));
        if (taken && taken !== args.app_id && process.env.MCP_CODE_SCAFFOLD_FREE_NAME !== "0")
          name2 = `${args.name.slice(0, 32).replace(/-+$/, "")}-${args.app_id.slice(0, 8)}`;
        const dir = existing ? join(root(), existing) : projectDir(name2);
        return await onProject(dir, async () => {
          const owner = appIdOf(dir);
          if (!existing && owner && owner !== args.app_id)
            throw new Error(`project "${name2}" belongs to app ${owner}; choose another name`);
          const created = !existsSync(join(dir, "app.json"));
          if (created) {
            mkdirSync(root(), { recursive: true });
            const init = await cli(root(), ["app", "init", name2, "--name", args.display_name, "--no-install"]);
            if (init.code !== 0)
              throw new Error(`tooljet app init failed: ${init.output}`);
            const appFile = join(dir, "app.json");
            writeFileSync(appFile, JSON.stringify({ ...JSON.parse(readFileSync(appFile, "utf8")), appId: args.app_id }, null, 2) + "\n");
            const install = await installDependencies(dir, "Installing the template");
            if (install.code !== 0)
              throw new Error(`tooljet app install failed: ${install.output}`);
          }
          const pull = await cli(dir, ["app", "pull"]);
          if (pull.code !== 0)
            throw new Error(`tooljet app pull failed: ${pull.output}`);
          const restored = created ? await restoreStoredCode(dir) : {};
          const naming = await nameApp(context.client, dir, args.display_name, args.rename_from);
          if (!existing && !restored.stored_code)
            rememberScaffold(dir);
          const visual = created ? await visualAppWarning(context.client, args.app_id) : void 0;
          return ok({
            project_dir: dir,
            ...visual ? { warning: visual } : {},
            ...naming,
            ...restored,
            ...existing ? { existing_project: existing, note: `This app already has a project, "${existing}"; it is used as is.` } : {},
            files: listFiles(dir),
            app_json: JSON.parse(readFileSync(join(dir, "app.json"), "utf8")),
            generated_hooks: readFileSync(join(dir, "frontend", "src", "tooljet.gen.ts"), "utf8"),
            next: "Set the routes in app.json, write the screens under frontend/src/App/, then code_app_install with verify: true."
          });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
async function visualAppWarning(client, appId) {
  const app = await client.getApp(appId).catch(() => null);
  if (!app || isCodeModeApp(app))
    return void 0;
  return 'This app was created as a visual app, not a Code mode app (create_app without build_mode "code"). Its code will run, but ToolJet will treat it as visual. If this is a new build, create the app again with create_app build_mode "code" and scaffold that one instead; tell the user which app you used.';
}
async function restoreStoredCode(dir) {
  const manifest = join(dir, "frontend", "package.json");
  const before = existsSync(manifest) ? readFileSync(manifest, "utf8") : "";
  const pull = await cli(dir, ["app", "source-pull", "--force"], 6e4);
  if (pull.code !== 0 && /\b(401|403)\b|unauthori[sz]ed|forbidden/i.test(pull.output))
    throw new Error("ToolJet refused access to this app's stored code.");
  if (pull.code !== 0)
    return { sync_warning: `Could not bring the app's stored code into the new project: ${pull.output.trim().slice(0, 300)}` };
  if (/No source is stored/i.test(pull.output)) {
    nothingStored.add(dir);
    freshProjects.add(dir);
    lastSynced.set(dir, Date.now());
    return {};
  }
  if (!/Pulled revision|Already at revision/.test(pull.output))
    return {};
  if ((existsSync(manifest) ? readFileSync(manifest, "utf8") : "") !== before) {
    const install = await installDependencies(dir, "Installing the app's stored dependencies");
    if (install.code !== 0)
      throw new Error(`tooljet app install failed after bringing the app's code down: ${install.output}`);
  }
  freshProjects.add(dir);
  lastSynced.set(dir, Date.now());
  return {
    stored_code: "This app already has code on ToolJet: the project now holds it, not the template. Read the files you change before writing them, and keep the app's existing screens."
  };
}
async function installDependencies(dir, what, timeoutMs) {
  const refusal = dependencyRefusal(dir, what);
  if (refusal)
    throw refusal;
  const install = await cli(dir, ["app", "install"], timeoutMs);
  const escaped = removeEscapingLinks(dir);
  if (escaped)
    throw escaped;
  return install;
}
async function syncEditorEdits(dir, { force = false } = {}) {
  if (!force && nothingStored.has(dir))
    return {};
  if (force)
    forgetSourceRevision(dir);
  let pull = await cli(dir, ["app", "source-pull"], 6e4);
  let copy;
  if (force && pull.code !== 0 && /Not pulled\. These files differ/i.test(pull.output)) {
    const copies = new Set(beforePullCopies(dir));
    pull = await cli(dir, ["app", "source-pull", "--force"], 6e4);
    copy = pruneBeforePull(dir).find((kept) => !copies.has(kept));
  }
  if (pull.code !== 0 && /\b(401|403)\b|unauthori[sz]ed|forbidden/i.test(pull.output))
    throw new Error("ToolJet refused access to this app's stored code.");
  if (pull.code !== 0)
    return { sync_warning: `Could not check the ToolJet editor for edits: ${pull.output.trim().slice(0, 300)}` };
  if (/No source is stored/i.test(pull.output))
    nothingStored.add(dir);
  else
    nothingStored.delete(dir);
  lastSynced.set(dir, Date.now());
  return {
    .../Pulled revision/.test(pull.output) ? { editor_edits: pull.output.trim() } : {},
    ...copy ? { before_pull_copy: `The files this pull replaced are kept in ${copy} (the last 3 copies are kept).` } : {}
  };
}
var freshProjects = /* @__PURE__ */ new Set();
var nothingStored = /* @__PURE__ */ new Set();
var scaffoldHashes = /* @__PURE__ */ new Map();
var readHashes = /* @__PURE__ */ new Map();
var ownWrites = /* @__PURE__ */ new Map();
var lastSynced = /* @__PURE__ */ new Map();
var readSyncWindowMs = () => Number(process.env.MCP_CODE_APP_READ_SYNC_MS ?? 2e4);
var syncedRecently = (dir) => Date.now() - (lastSynced.get(dir) ?? -Infinity) < readSyncWindowMs();
var sha = (text2) => createHash("sha256").update(text2).digest("hex");
var readKey = (dir, rel) => `${dir}\0${rel}`;
function forgetSourceRevision(dir) {
  const file = join(dir, ".tooljet", "source.json");
  if (!existsSync(file))
    return;
  try {
    const state = JSON.parse(readFileSync(file, "utf8"));
    writeFileSync(file, JSON.stringify({ ...state, revision: -1 }, null, 2) + "\n");
  } catch {
  }
}
function rememberScaffold(dir) {
  for (const rel of listFiles(dir)) {
    const full = join(dir, rel);
    if (existsSync(full))
      scaffoldHashes.set(readKey(dir, rel), sha(readFileSync(full, "utf8")));
  }
}
var wroteHere = /* @__PURE__ */ new Set();
var unstoredWrites = (dir) => wroteHere.has(dir) || hasAgentWrites(dir);
function noteWrite(dir) {
  wroteHere.add(dir);
  markAgentWrites(dir);
}
async function ensureFresh(dir) {
  if (freshProjects.has(dir))
    return {};
  const sync = await syncEditorEdits(dir, { force: !unstoredWrites(dir) });
  if (!sync.sync_warning)
    freshProjects.add(dir);
  return sync;
}
var prefetchedScans = /* @__PURE__ */ new Map();
var scanReuseMs = () => Number(process.env.MCP_CODE_APP_SCAN_REUSE_MS ?? 6e5);
var installReuse = () => process.env.MCP_CODE_INSTALL_REUSE !== "0" && !buildServiceUrl();
var devBuilt = /* @__PURE__ */ new Map();
function projectHash(dir) {
  const hash = createHash("sha256");
  const walk = (at) => {
    for (const entry of readdirSync(at, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
      if (entry.isDirectory() && ["node_modules", "dist", ".tooljet"].includes(entry.name))
        continue;
      const full = join(at, entry.name);
      if (entry.isDirectory())
        walk(full);
      else if (entry.isFile())
        hash.update(relative(dir, full)).update("\0").update(readFileSync(full)).update("\0");
    }
  };
  walk(dir);
  return hash.digest("hex");
}
function prefetchFullScan(dir) {
  if (process.env.MCP_CODE_APP_SCAN_PREFETCH === "0")
    return;
  const hash = projectHash(dir);
  const result = cli(dir, ["app", "check", "--json"]).then((check) => {
    try {
      return projectHash(dir) === hash ? check : null;
    } catch {
      return null;
    }
  });
  prefetchedScans.set(dir, { hash, at: Date.now(), result });
}
async function fullScan(dir) {
  const prefetched = prefetchedScans.get(dir);
  prefetchedScans.delete(dir);
  if (prefetched && Date.now() - prefetched.at < scanReuseMs() && projectHash(dir) === prefetched.hash) {
    const check = await prefetched.result;
    const security = check && parseReport(check.output)?.security;
    if (check && security && !security.error && projectHash(dir) === prefetched.hash)
      return { ...check, reused: true };
  }
  return { ...await cli(dir, ["app", "check", "--json"]), reused: false };
}
var sdkCopied = /* @__PURE__ */ new Set();
async function copySdkIn(dir) {
  let linked = false;
  try {
    linked = lstatSync(join(dir, "frontend", "node_modules", "@tooljet", "custom-component-sdk")).isSymbolicLink();
  } catch {
    return;
  }
  if (!linked || sdkCopied.has(dir))
    return;
  sdkCopied.add(dir);
  await installDependencies(dir, "Copying the SDK into the project", 18e4);
}
var TYPE_CHECKED = /^frontend\/(src\/.*\.tsx?|.*\.css)$/;
async function typeCheckAfterWrite(dir, written) {
  if (process.env.MCP_CODE_WRITE_TYPECHECK !== "1" || !written.some((rel) => TYPE_CHECKED.test(rel)))
    return void 0;
  await copySdkIn(dir);
  const result = await cli(join(dir, "frontend"), ["library", "typecheck", "--json"], 3e4);
  const report = parseReport(result.output);
  if (!Array.isArray(report?.problems))
    return void 0;
  if (!report.problems.length)
    return { errors: 0 };
  const problems = report.problems.map(fromChecked);
  const unwritten = problems.filter((p) => p.code === "TS2307" && /Cannot find module '\.{1,2}\//.test(p.message));
  const rest = problems.filter((p) => !unwritten.includes(p));
  return {
    errors: problems.length,
    ...rest.length ? { fix: formatProblems(rest, 25) } : {},
    ...unwritten.length ? { not_written_yet: [...new Set(unwritten.map((p) => `${/'([^']+)'/.exec(p.message)?.[1]} (imported at ${p.at})`))] } : {},
    note: "Fix these in this round of writes, before code_app_build. An import of a file you have not written yet clears once you write it."
  };
}
function changedLines(before, after) {
  const count = (text2) => text2.split("\n").reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), /* @__PURE__ */ new Map());
  const a = count(before);
  const b = count(after);
  let changed = 0;
  for (const [line, n] of a)
    changed += Math.max(0, n - (b.get(line) ?? 0));
  for (const [line, n] of b)
    changed += Math.max(0, n - (a.get(line) ?? 0));
  return changed;
}
var clip = (line) => line.trim().length > 100 ? `${line.trim().slice(0, 100)}...` : line.trim();
var lineAt = (text2, index) => text2.slice(0, index).split("\n").length;
function findHint(content, find) {
  const lines = content.split("\n");
  const at = [];
  for (let i = content.indexOf(find); i >= 0 && at.length < 6; i = content.indexOf(find, i + 1))
    at.push(lineAt(content, i));
  if (at.length > 1) {
    const shown = at.slice(0, 5).map((n) => `line ${n}${n > 1 ? ` (after "${clip(lines[n - 2])}")` : ""}`);
    return ` It is at ${shown.join("; ")}${at.length > 5 ? "; and more" : ""}. Add a neighbouring line to the find so it matches one place.`;
  }
  if (at.length === 1)
    return "";
  const wanted = find.split("\n").map((l) => l.trim());
  const trimmed = lines.map((l) => l.trim());
  const starts = trimmed.flatMap((l, i) => wanted.every((w, k) => trimmed[i + k] === w) ? [i + 1] : []);
  if (starts.length === 1)
    return ` The same lines are at line ${starts[0]} with different indentation or spacing; copy them exactly as the file has them.`;
  const words2 = (l) => new Set(l.match(/[A-Za-z_$][\w$]*|\d+/g) ?? []);
  const key = wanted.reduce((a, b) => b.length > a.length ? b : a, "");
  const target = words2(key);
  if (!target.size)
    return "";
  const scored = lines.map((l, i) => {
    const w = words2(l);
    const shared = [...target].filter((t) => w.has(t)).length;
    return { n: i + 1, l, score: shared / Math.max(target.size, w.size) };
  }).filter((x) => x.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, 2);
  return scored.length ? ` Closest: ${scored.map((x) => `line ${x.n}: "${clip(x.l)}"`).join("; ")}.` : "";
}
var isRewrite = (before, after) => {
  const changed = changedLines(before, after);
  const size = Math.max(before.split("\n").length, after.split("\n").length);
  return changed > 20 && changed > 0.4 * size;
};
function codeAppReadFilesTool(context) {
  return {
    name: "code_app_read_files",
    title: "Read Code Mode Files",
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
    description: "Read a Code mode project. Without paths, lists its files; with paths, returns their contents (app.json, frontend/...). Edits saved in the ToolJet Code panel since the last install are brought into the project first." + USER_WORDS,
    inputSchema: { app_id: APP_ID, name: PROJECT_NAME, paths: external_exports.array(external_exports.string()).optional() },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "read");
        return await onProject(dir, async () => {
          if (!freshProjects.has(dir))
            await followDraft(dir);
          const sync = !freshProjects.has(dir) ? await ensureFresh(dir) : syncedRecently(dir) ? {} : await syncEditorEdits(dir);
          if (!args.paths?.length)
            return ok({ project_dir: dir, ...sync, files: listFiles(dir) });
          const files = Object.fromEntries(args.paths.map((p) => {
            const full = insideProject(dir, p);
            const rel = relative(dir, full).split(sep).join("/");
            const content = readFileSync(full, "utf8");
            readHashes.set(readKey(dir, rel), sha(content));
            return [p, content];
          }));
          return ok({ project_dir: dir, ...sync, files });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
var testsStoredCode = () => process.env.MCP_APP_TEST_STORED_CODE === "1";
var LEFT_OUT_OF_STORED_COPY = /* @__PURE__ */ new Set(["before-pull", "agent-writes.json", "source.json"]);
var copiedToStoredCopy = (dir) => (src) => {
  const rel = relative(dir, src);
  const parts = rel.split(sep);
  if (parts.includes("node_modules"))
    return false;
  if (rel === "dist" || rel === join("frontend", "dist"))
    return false;
  return !(parts[0] === ".tooljet" && LEFT_OUT_OF_STORED_COPY.has(parts[1] ?? ""));
};
async function withStoredCodeCopy(dir, work) {
  const copy = mkdtempSync(join(tmpdir(), "tj-stored-tests-"));
  try {
    cpSync(dir, copy, { recursive: true, filter: copiedToStoredCopy(dir) });
    const deps = join(dir, "frontend", "node_modules");
    if (existsSync(deps))
      symlinkSync(deps, join(copy, "frontend", "node_modules"), "dir");
    await followDraft(copy);
    const sync = await syncEditorEdits(copy, { force: true });
    if (sync.sync_warning)
      throw new Error(`The stored code could not be taken for the tests. ${sync.sync_warning}`);
    return await work(copy);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}
async function runLocalTests(slotRoot, dir, filter, run3 = runAppTests) {
  const result = await withTestSlot(slotRoot, () => run3(dir, { filter }));
  return result ?? { status: "runner_unavailable", durationMs: 0, tests: [], blockedRequests: [], error: "Too many test runs are in progress on this server. Try again in a minute." };
}
async function runServiceTests(slotRoot, workspaceId, dir, filter, run3 = runTestsInService) {
  const result = await withServiceTestSlot(slotRoot, workspaceId, () => run3(dir, filter));
  return result ?? { status: "runner_unavailable", durationMs: 0, tests: [], blockedRequests: [], error: "Too many test runs are in progress for this workspace. Try again when one finishes." };
}
function runAppTestsTool(context) {
  return {
    name: "run_app_tests",
    title: "Run App Tests",
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    description: "Run a Code mode app's tests (frontend/src/**/*.test.tsx) in a sandboxed DOM (jsdom) with no network. Tests import from '@tooljet/app-test': test, describe, expect, render, screen, userEvent, waitFor, and mockQuery(name, { data } | { error } | (params) => data) / queryCalls(name) for queries. Every query a test reaches must be mocked; an unmocked query fails the test. Returns each test with passed/failed and the failure message. When a test fails, fix the app, not the test: change a test only when the user asked for different behavior." + USER_WORDS,
    inputSchema: {
      app_id: APP_ID,
      name: PROJECT_NAME,
      filter: external_exports.array(external_exports.object({ file: external_exports.string().describe("Test file path, e.g. frontend/src/__tests__/Form.test.tsx"), name: external_exports.string().optional().describe("Exact test name; omit to run the whole file") })).max(50).optional().describe("Only these test files or tests; omit to run every test")
    },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "read");
        const runIn = async (at) => {
          const codeHash = testedCodeHash(at);
          const run3 = buildServiceUrl() ? await runServiceTests(baseRoot(), `${current().deployment}.${current().workspace}`, at, args.filter) : await runLocalTests(baseRoot(), at, args.filter);
          return { ...run3, codeHash };
        };
        if (testsStoredCode())
          return await withStoredCodeCopy(dir, async (copy) => ok({ project_dir: dir, ...await runIn(copy) }));
        return await onProject(dir, async () => {
          if (!freshProjects.has(dir))
            await followDraft(dir);
          const sync = !freshProjects.has(dir) ? await ensureFresh(dir) : syncedRecently(dir) ? {} : await syncEditorEdits(dir);
          return ok({ project_dir: dir, ...sync, ...await runIn(dir) });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
function ensureAppTestTypes(dir, written) {
  if (!written.some((rel2) => TEST_FILE.test(rel2)))
    return void 0;
  const rel = "frontend/src/app-test.d.ts";
  const full = join(dir, rel);
  if (existsSync(full))
    return void 0;
  const content = readFileSync(appTestTypesPath(), "utf8");
  writeFileSync(full, content);
  return { rel, content };
}
function codeAppWriteFilesTool(context) {
  return {
    name: "code_app_write_files",
    title: "Write Code Mode Files",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    description: "Write into a Code mode project: app.json (name and routes [{id, path, title}]; its codePage stays as the scaffold set it), frontend/styles/theme.css (tokens), frontend/styles/global.css (page-wide rules and library overrides) and anything under frontend/src/. To change an existing file, read it first (code_app_read_files) and pass edits: [{ path, find, replace }] with the exact text to change; a file you wrote in this build needs no read first, and before the first install may be sent whole again. files: [{ path, content }] is for new files and for replacing a file still as the template left it, or for a rewrite the request needs (then rewrite: true, as well as the files). A write to a file that changed in the ToolJet editor since you read it is refused: read it again and apply your change to what is there. Read data with useAppQuery from ../tooljet.gen; write by awaiting a query's run({ ...parameters }); route with AppRouter, react-router <Routes>/<Route> whose paths are exactly app.json's, and routePath(id, params). A type_check in the result lists the project's type errors after this write: fix them before code_app_build. Then code_app_build." + USER_WORDS,
    inputSchema: {
      app_id: APP_ID,
      name: PROJECT_NAME,
      files: external_exports.array(external_exports.object({ path: external_exports.string(), content: external_exports.string() })).max(40).optional(),
      edits: external_exports.array(external_exports.object({ path: external_exports.string(), find: external_exports.string().min(1), replace: external_exports.string() })).max(60).optional().describe("Targeted changes to existing files: each find must appear exactly once in the file as it is now"),
      rewrite: external_exports.boolean().optional().describe("Allow files to replace most of an existing file (only when the request needs it)")
    },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "edit");
        return await onProject(dir, async () => {
          if (!args.files?.length && !args.edits?.length)
            throw new Error(`Nothing was written: this call had no files and no edits, so it sent no code${args.rewrite ? " (rewrite: true only allows a rewrite, it carries none)" : ""}. Send the code in this call: files: [{ path, content }] with the whole file, or edits: [{ path, find, replace }].`);
          if (!freshProjects.has(dir))
            await followDraft(dir);
          const first = await ensureFresh(dir);
          const sync = first.editor_edits || first.sync_warning ? first : await syncEditorEdits(dir);
          const next = /* @__PURE__ */ new Map();
          const current2 = (rel, full) => next.get(rel)?.content ?? (existsSync(full) ? readFileSync(full, "utf8") : void 0);
          const stale2 = (rel, full) => {
            if (next.has(rel) || !existsSync(full))
              return void 0;
            const known = readHashes.get(readKey(dir, rel));
            if (!known)
              return `${rel} has not been read in this build: read it with code_app_read_files first`;
            if (known !== sha(readFileSync(full, "utf8")))
              return `${rel} changed on ToolJet (an edit in the editor) since you read it: read it again and apply your change to what is there now`;
            return void 0;
          };
          const refusals = [];
          for (const file of args.files ?? []) {
            const full = editable(dir, file.path);
            const rel = relative(dir, full).split(sep).join("/");
            const why = stale2(rel, full);
            if (why)
              refusals.push(why);
            const before = current2(rel, full);
            const stillTemplate = before !== void 0 && scaffoldHashes.get(readKey(dir, rel)) === sha(before);
            const ownFile = before !== void 0 && nothingStored.has(dir) && ownWrites.get(readKey(dir, rel)) === sha(before);
            if (!why && before !== void 0 && !args.rewrite && !stillTemplate && !ownFile && isRewrite(before, file.content))
              refusals.push(`${rel}: this replaces most of the file; change only what the request needs with edits (find/replace), or, if the request really is a rewrite, send these files again with rewrite: true in the same call`);
            next.set(rel, { full, content: file.content });
          }
          for (const edit of args.edits ?? []) {
            const full = editable(dir, edit.path);
            const rel = relative(dir, full).split(sep).join("/");
            const why = stale2(rel, full);
            if (why) {
              refusals.push(why);
              continue;
            }
            const before = current2(rel, full);
            if (before === void 0) {
              refusals.push(`${rel} does not exist: create it with files`);
              continue;
            }
            const found = before.split(edit.find).length - 1;
            if (found !== 1) {
              refusals.push(`${rel}: the find text appears ${found} times; it must match exactly once (copy it from the file as it is now).${findHint(before, edit.find)}`);
              continue;
            }
            next.set(rel, { full, content: before.replace(edit.find, () => edit.replace) });
          }
          if (refusals.length)
            return fail(new Error("Not written:\n" + refusals.map((r) => `- ${r}`).join("\n")));
          noteWrite(dir);
          const written = [];
          const notes = [];
          for (const [rel, entry] of next) {
            const { full } = entry;
            let { content } = entry;
            if (rel === "app.json") {
              const keptPage = keepCodePage(full, content);
              content = keptPage.content;
              if (keptPage.note)
                notes.push(keptPage.note);
            }
            mkdirSync(dirname(full), { recursive: true });
            writeFileSync(full, content);
            readHashes.set(readKey(dir, rel), sha(content));
            ownWrites.set(readKey(dir, rel), sha(content));
            written.push(rel);
          }
          const testTypes = ensureAppTestTypes(dir, written);
          if (testTypes) {
            ownWrites.set(readKey(dir, testTypes.rel), sha(testTypes.content));
            written.push(testTypes.rel);
          }
          const types = await typeCheckAfterWrite(dir, written).catch(() => void 0);
          return ok({ project_dir: dir, ...sync, written, ...notes.length ? { notes } : {}, ...types ? { type_check: types } : {} });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
async function followDraft(dir) {
  let pinned;
  try {
    pinned = JSON.parse(readFileSync(join(dir, "app.json"), "utf8")).version;
  } catch {
    return void 0;
  }
  if (!pinned?.id)
    return void 0;
  const list = await cli(dir, ["app", "checkout", "--list"], 6e4);
  const line = list.output.split("\n").find((l) => l.trimStart().startsWith("*") && l.includes(pinned.id));
  if (list.code !== 0 || !line || /\bdraft\b/i.test(line))
    return void 0;
  const moved = await cli(dir, ["app", "checkout", "--editing"], 6e4);
  if (moved.code !== 0)
    throw new Error(`The app's draft could not be opened: ${moved.output.trim().slice(0, 500)}`);
  return `${pinned.name ?? "The pinned version"} is saved, so the code now goes into the app's draft.`;
}
var STYLESHEET = "frontend/src/styles/globals.css";
var IMPORT_RE = /(?:^|[\s;])import\s+(?:[^'"]*?from\s+)?['"]([^'"]+\.css)['"]/gm;
function nativeSelects(dir) {
  const src = join(dir, "frontend", "src");
  if (!existsSync(join(src, "components", "ui", "select.tsx")))
    return [];
  return listFiles(src).filter((rel) => rel.endsWith(".tsx") && !rel.startsWith("components/")).flatMap((rel) => readFileSync(join(src, rel), "utf8").split("\n").flatMap((line, i) => /<select[\s>]/.test(line) ? [`frontend/src/${rel}:${i + 1}`] : []));
}
function keepCodePage(full, content) {
  if (!existsSync(full))
    return { content };
  let before;
  let after;
  try {
    before = JSON.parse(readFileSync(full, "utf8"));
    after = JSON.parse(content);
  } catch {
    return { content };
  }
  const kept = before.codePage;
  if (!kept || typeof kept.handle !== "string")
    return { content };
  const sent = after.codePage;
  if (sent && sent.handle === kept.handle && sent.name === kept.name)
    return { content };
  const note = sent ? `app.json: codePage kept as "${kept.handle}" (the app's home page, which people open); the code cannot move to "${String(sent.handle)}". Change the name and routes only.` : void 0;
  return { content: JSON.stringify({ ...after, codePage: kept }, null, 2) + "\n", note };
}
function badRouteHandles(dir) {
  const file = join(dir, "app.json");
  if (!existsSync(file))
    return [];
  const routes = JSON.parse(readFileSync(file, "utf8")).routes ?? [];
  return routes.map((route) => String(route.id)).filter((id) => !/^[a-z0-9][a-z0-9-]*$/.test(id)).map((id) => `app.json: route id "${id}" is not a valid handle: use lowercase letters, numbers and hyphens, such as "${id.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+/, "") || "page"}"`);
}
var SDK_DECLARED = /declare\s+module\s+['"]@tooljet\/custom-component-sdk['"]/;
function sdkRedeclared(dir) {
  const src = join(dir, "frontend", "src");
  if (!existsSync(src))
    return [];
  return listFiles(src).filter((rel) => /\.tsx?$/.test(rel) && rel !== "tooljet.gen.ts" && SDK_DECLARED.test(readFileSync(join(src, rel), "utf8"))).map((rel) => `frontend/src/${rel}: declares @tooljet/custom-component-sdk itself, which hides the SDK's real types; write the file without that declaration (the SDK has its own types), then fix what the build reports`);
}
function missingStylesheet(dir) {
  const sheet = join(dir, STYLESHEET);
  if (!existsSync(sheet))
    return void 0;
  const src = join(dir, "frontend", "src");
  for (const rel of listFiles(src)) {
    if (!/\.(tsx?|jsx?)$/.test(rel) || rel.startsWith("components/"))
      continue;
    const file = join(src, rel);
    const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const m of code.matchAll(IMPORT_RE)) {
      if (resolve(dirname(file), m[1]) === sheet)
        return void 0;
    }
  }
  return "frontend/src/App/index.tsx: the app's stylesheet is not imported, so every screen renders unstyled (no Tailwind, no theme colours). Add `import '../styles/globals.css';` back with the other imports at the top of App/index.tsx.";
}
async function browserUserQueries(appId) {
  if (!appId)
    return [];
  try {
    const summary = await current().client.getAppSummary?.(appId);
    return summary ? browserUserQueryProblems({ data_queries: summary.queries }).map((line) => `query check: ${line}`) : [];
  } catch {
    return [];
  }
}
function codeAppBuildTool(context) {
  return {
    name: "code_app_build",
    title: "Build Code Mode App",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: "Refresh the typed hooks from the app's current queries (tooljet app pull), build the app's code (TypeScript, Tailwind, manifest), and check it against the app (tooljet app check: every useAppQuery name, route, link and page must exist) and the security scan (code rules such as external fetch, eval and token storage; secrets; vendored code). Returns ok and every error (errors: one line each, with the code and often the fix), native control and security finding to fix; fix every one in one round of writes. Repeat write and build until ok, then code_app_install." + USER_WORDS,
    inputSchema: { app_id: APP_ID, name: PROJECT_NAME },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "edit");
        return await onProject(dir, async () => ok(await buildProject(dir, args.app_id)));
      } catch (err) {
        return fail(err);
      }
    })
  };
}
async function buildProject(dir, appId) {
  const followed = await followDraft(dir);
  const sync = await ensureFresh(dir);
  const unstored = removeUnstoredSource(dir);
  await copySdkIn(dir);
  const escaped = removeEscapingLinks(dir);
  const started = Date.now();
  const pull = await cli(dir, ["app", "pull"]);
  devBuilt.delete(dir);
  const build = buildServiceUrl() ? await buildInService(dir, "production") : await cli(join(dir, "frontend"), ["library", "build", ...installReuse() ? ["--env", "development"] : []]);
  const tsErrors = Number(/TypeScript compiled \((\d+) errors\)/.exec(build.output)?.[1] ?? (build.code === 0 ? 0 : 1));
  const problems = build.code === 0 && tsErrors === 0 ? [] : parseBuildProblems(build.output);
  const check = await cli(dir, ["app", "check", "--offline", "--json"]);
  const report = parseReport(check.output);
  const unstyled = missingStylesheet(dir);
  const selects = nativeSelects(dir);
  const handles = badRouteHandles(dir);
  const serverUser = await browserUserQueries(appId ?? appIdOf(dir));
  const extra = [...handles, ...unstyled ? [unstyled] : [], ...sdkRedeclared(dir), ...serverUser, ...escaped ? [escaped.message] : []];
  const okBuild = pull.code === 0 && build.code === 0 && tsErrors === 0 && check.code === 0 && !extra.length;
  if (okBuild)
    prefetchFullScan(dir);
  if (okBuild && installReuse())
    devBuilt.set(dir, projectHash(dir));
  return {
    ...followed ? { draft: followed } : {},
    ...sync.before_pull_copy ? { before_pull_copy: sync.before_pull_copy } : {},
    ...unstored.length ? { removed_unstored: { files: unstored, note: "Removed: never stored with the app or scanned. Put code under frontend/src without node_modules or dot names, and add packages with code_app_add_dependency." } } : {},
    ok: okBuild,
    build_ms: Date.now() - started,
    pull: pull.code === 0 ? "typed hooks refreshed" : pull.output.trim(),
    typescript_errors: tsErrors,
    // Every error on one line, with the code it is on and, for the mistakes that recur, the fix (codeTypeErrors.ts);
    // the raw output only when it holds no error this can read.
    ...problems.length ? { errors: formatProblems(problems) } : {},
    build_output: build.code === 0 && tsErrors === 0 ? build.output.trim().split("\n").slice(-6).join("\n") : problems.length ? buildSummary(build.output) : build.output.trim().slice(0, 12e3),
    check: report?.problems ? [...extra, ...report.problems.map((p) => `${p.file}:${p.line}  ${p.message}`)] : extra.length ? [...extra, check.output.trim().slice(0, 6e3)] : check.output.trim().slice(0, 6e3),
    ...selects.length ? { native_controls: { fix: "Use Select from components/ui/select instead of a native <select>.", at: selects } } : {},
    // jsx-a11y recommended rules, warnings only (tooljet app check); fix them when they are cheap to fix.
    a11y_warnings: report?.accessibility?.length ?? Number(/(\d+) accessibility warnings?/.exec(check.output)?.[1] ?? 0),
    // The build reports the offline scan. Installation uses the full scan's gate.
    security: securitySummary(report?.security)
  };
}
var concreteRoute = (path) => path.replace(/:[A-Za-z_][\w]*/g, "1");
function routesToCheck(dir) {
  let routes = [];
  try {
    routes = JSON.parse(readFileSync(join(dir, "app.json"), "utf8")).routes ?? [];
  } catch {
    routes = [];
  }
  const paths = routes.map((route) => typeof route.path === "string" && route.path.startsWith("/") ? concreteRoute(route.path) : void 0).filter((path) => Boolean(path));
  return [...new Set(paths.length ? paths : ["/"])].sort((a, b) => a === "/" ? -1 : b === "/" ? 1 : 0);
}
async function renderRoutes(render, appId, routes, widths, concurrency) {
  const jobs = routes.flatMap((route) => widths.map((width) => ({ route, width })));
  const out = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    for (let index = next++; index < jobs.length; index = next++) {
      const { route, width } = jobs[index];
      const result = await render({ app_id: appId, route, ...width !== 1280 ? { viewport_width: width } : {} });
      const text2 = result.content?.[0]?.text ?? "";
      let parsed;
      try {
        parsed = JSON.parse(text2);
      } catch {
        parsed = void 0;
      }
      out[index] = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? { route, width, ...parsed } : { route, width, ok: false, error: text2.replace(/^Error:\s*/, "").slice(0, 500) };
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, jobs.length)) }, worker));
  return out;
}
function codeAppInstallTool(context, options = {}) {
  return {
    name: "code_app_install",
    title: "Install Code Mode App",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: "Upload the app's code (tooljet app dev --once --source platform): it creates or updates the app's Code mode page, one hidden page per route (set each route's page permissions on it) and the component that runs the code, points the app version at this code as a Live preview, and stores the source on ToolJet so the Code panel can edit it. Build first. Installs when the full security scan passes, including when it reports nonblocking warnings. Returns the editor URL. If it says the source was edited in the ToolJet editor, call code_app_read_files to bring those edits down, reapply your change, and install again. verify: true makes it one check round: the build (as code_app_build; on any error it stops there, not installed, listing every error), the install, then the render check of every route in app.json (each once, at 1280 px unless widths says otherwise), in one report: build, install, render [{ route, width, ok, pages: [{ findings, accessibility }] }]. This is the last step of a build or edit: saving the app version (release_app saves a draft first) freezes the code." + USER_WORDS,
    inputSchema: {
      app_id: APP_ID,
      name: PROJECT_NAME,
      verify: external_exports.boolean().optional().describe("Build, install and render-check every route, in this one call"),
      widths: external_exports.array(external_exports.number().int().min(320).max(2560)).min(1).max(3).optional().describe("verify: the widths to check, default [1280]; add 375 and 768 only when phones or tablets were asked for"),
      routes: external_exports.array(external_exports.string().regex(/^\/[A-Za-z0-9_\-\/.]*$/)).min(1).max(12).optional().describe("verify: the paths to open, default every route in app.json with each :param as 1 (e.g. only the routes that failed)")
    },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "edit");
        return await onProject(dir, async () => {
          if (!args.verify) {
            const installed2 = await installProject(dir);
            return installed2 instanceof Error ? fail(installed2) : ok(installed2);
          }
          const built = await buildProject(dir, args.app_id);
          if (!built.ok) {
            return ok({
              ...built,
              installed: false,
              next: "Not installed: the build has errors. Fix every one in one round of writes, then code_app_install with verify: true again."
            });
          }
          const installed = await installProject(dir);
          if (installed instanceof Error)
            return fail(installed);
          const appId = args.app_id ?? appIdOf(dir);
          const build = {
            ok: true,
            build_ms: built.build_ms,
            typescript_errors: 0,
            a11y_warnings: built.a11y_warnings,
            ...built.native_controls ? { native_controls: built.native_controls } : {}
          };
          if (!options.render || !appId)
            return ok({ ...installed, installed: true, build, render: "not available here: rendering is unverified" });
          const routes = args.routes?.length ? [...new Set(args.routes)] : routesToCheck(dir);
          const widths = args.widths?.length ? [...new Set(args.widths)] : [1280];
          const render = await renderRoutes(options.render, appId, routes, widths, options.renderConcurrency ?? 2);
          const failing = render.filter((entry) => entry.ok !== true).map((entry) => `${entry.route} at ${entry.width} px`);
          return ok({
            ...installed,
            installed: true,
            build,
            render_ok: failing.length === 0,
            render,
            next: failing.length ? `Fix what the render check found on ${failing.join(", ")} in one round of writes, then code_app_install with verify: true and routes set to those paths.` : "Built, installed, and every route renders cleanly."
          });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
async function installProject(dir) {
  const t0 = Date.now();
  const lap = {};
  const followed = await followDraft(dir);
  const sync = await ensureFresh(dir);
  lap.sync_ms = Date.now() - t0;
  nothingStored.delete(dir);
  const dependencies = dependencyRefusal(dir, "The install");
  if (dependencies)
    return new Error(`Not installed: ${dependencies.message}`);
  const unstored = removeUnstoredSource(dir);
  const unstyled = missingStylesheet(dir);
  if (unstyled)
    return new Error(`Not installed: ${unstyled} Then code_app_build and install again.`);
  const check = await fullScan(dir);
  lap.scan_ms = Date.now() - t0 - lap.sync_ms;
  lap.scan_reused = check.reused ? 1 : 0;
  const security = parseReport(check.output)?.security;
  if (!security || security.error)
    throw new Error(`The security scan did not run, so nothing was installed: ${security?.error ?? check.output.trim().slice(0, 2e3)}`);
  if (security.gate === "fail") {
    const details = [
      ...(security.findings ?? []).filter((f) => f.blocking).map((f) => `${f.severity.toUpperCase()} ${f.ruleId} ${f.package ?? f.location}: ${f.message}`),
      ...(security.notRun ?? []).map((check2) => `Check did not run: ${check2.id}${check2.reason ? ` (${check2.reason})` : ""}`)
    ];
    return new Error([
      "Not installed: the security scan blocked installation. If you cannot resolve the blocker, stop and tell the user.",
      ...details
    ].join("\n"));
  }
  if (security.gate !== "pass")
    return new Error("Not installed: the security scan did not report a pass or fail decision.");
  let prebuilt = [];
  if (buildServiceUrl()) {
    const built = await buildInService(dir, "development");
    if (built.code !== 0)
      throw new Error(built.output.trim());
    prebuilt = ["--prebuilt", join(dir, "frontend", "dist")];
  } else if (installReuse() && devBuilt.get(dir) === projectHash(dir) && existsSync(join(dir, "frontend", "dist", "manifest.json"))) {
    prebuilt = ["--prebuilt", join(dir, "frontend", "dist"), "--no-scan"];
  }
  devBuilt.delete(dir);
  const devStarted = Date.now();
  const result = await cli(dir, ["app", "dev", "--once", "--source", "platform", ...prebuilt]);
  lap.dev_ms = Date.now() - devStarted;
  lap.prebuilt = prebuilt.length ? 1 : 0;
  if (result.code !== 0)
    throw new Error(result.output.trim());
  clearAgentWrites(dir);
  const copies = beforePullCopies(dir);
  return {
    ...followed ? { draft: followed } : {},
    ...sync.editor_edits ? { editor_edits: sync.editor_edits } : {},
    ...sync.sync_warning ? { sync_warning: sync.sync_warning } : {},
    ...unstored.length ? { removed_unstored: unstored } : {},
    ...copies.length ? { before_pull_copies: { kept: copies, note: "Copies of local files a pull of ToolJet's code replaced (newest first, the last 3 kept); read one with code_app_read_files to recover a change." } } : {},
    linked: true,
    ...process.env.MCP_CODE_INSTALL_TIMINGS === "1" ? { timings: { ...lap, total_ms: Date.now() - t0 } } : {},
    editor_url: /Open: (\S+)/.exec(result.output)?.[1] ?? null,
    output: result.output.trim(),
    security: securitySummary(security)
  };
}
function codeAppAddDependencyTool(context) {
  return {
    name: "code_app_add_dependency",
    title: "Add Code Mode Dependency",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    description: "Add npm packages to a Code mode app (frontend/package.json is not writable otherwise). Each package is vetted first (tooljet app vet: malware, known vulnerabilities, versions published in the last 7 days, licence, workspace blocklist); when any fails, nothing is written and the findings say why: pick another version or package. Passing packages are pinned to the exact version vetted and installed without install scripts. Prefer what the template already has (shadcn, Tailwind, lucide-react). To fix a vulnerable package, pass it again at a fixed version (upgrade), or pass its replacement and the old name in remove; the lockfile is refreshed through the same install." + USER_WORDS,
    inputSchema: {
      app_id: APP_ID,
      name: PROJECT_NAME,
      packages: external_exports.array(external_exports.string().regex(PACKAGE_SPEC)).max(10).describe("name, name@version or name@range, e.g. date-fns@4"),
      remove: external_exports.array(external_exports.string().regex(PACKAGE_NAME)).max(10).optional().describe("package names to take out of frontend/package.json (a replaced package)")
    },
    handler: inScope(context, async (args) => {
      try {
        const dir = await locateProject(args, "edit");
        return await onProject(dir, async () => {
          if (!args.packages.length && !args.remove?.length)
            throw new Error("Pass packages to add, or names to remove.");
          const local = args.packages.flatMap((spec) => {
            const at = spec.indexOf("@", 1);
            const why = at > 0 ? nonRegistrySpec(spec.slice(at + 1)) : void 0;
            return why ? [`${spec}: ${why}`] : [];
          });
          if (local.length)
            throw new Error(`Not added: ${local.join("; ")}. Pass a registry version or range, such as date-fns@4.`);
          const vet = args.packages.length ? await cli(dir, ["app", "vet", ...args.packages, "--json"]) : { code: 0, output: '{"ok":true,"packages":[]}' };
          const report = parseReport(vet.output);
          if (!report?.packages)
            throw new Error(`The package check did not run, so nothing was added: ${vet.output.trim().slice(0, 2e3)}`);
          if (!report.ok)
            return fail(new Error(`Not added: ${report.packages.map((p) => `${p.name}@${p.version}`).join(", ")} fail${report.packages.length > 1 ? "" : "s"} the package check:
` + (report.findings ?? []).map((f) => `${f.severity.toUpperCase()} ${f.ruleId} ${f.package ?? f.location}: ${f.message}`).join("\n")));
          const vetted = report.packages.flatMap((p) => nonRegistrySpec(p.version) ? [`${p.name}@${p.version}`] : []);
          if (vetted.length)
            throw new Error(`Not added: the package check named ${vetted.join(", ")}, which is not a registry version.`);
          const pkgFile = insideProject(dir, "frontend/package.json");
          const lockFile = insideProject(dir, "frontend/package-lock.json");
          const before = readFileSync(pkgFile, "utf8");
          const lockBefore = existsSync(lockFile) ? readFileSync(lockFile, "utf8") : null;
          const restore = () => {
            writeFileSync(pkgFile, before);
            if (lockBefore !== null)
              writeFileSync(lockFile, lockBefore);
          };
          noteWrite(dir);
          writeFileSync(pkgFile, JSON.stringify(withDependencies(withoutDependencies(JSON.parse(before), args.remove ?? []), report.packages), null, 2) + "\n");
          const regenerated = !manifestProblems(dir).length && lockfileProblems(dir).length > 0;
          if (regenerated)
            rmSync(lockFile, { force: true });
          let install;
          try {
            install = await installDependencies(dir, "Adding the packages");
          } catch (error) {
            restore();
            throw new Error(`${error instanceof Error ? error.message : String(error)}
Nothing was added; package.json restored.`);
          }
          if (install.code !== 0) {
            restore();
            throw new Error(`tooljet app install failed, package.json restored: ${install.output.trim().slice(0, 4e3)}`);
          }
          return ok({
            added: report.packages.map((p) => `${p.name}@${p.version}`),
            ...regenerated ? { lockfile: "The lockfile named packages from outside the registry, so it was written again from the registry." } : {},
            ...args.remove?.length ? { removed: args.remove } : {},
            not_run: (report.notRun ?? []).map((n) => `${n.id}${n.reason ? `: ${n.reason}` : ""}`),
            // Transitive packages come with the install; code_app_build and code_app_install scan the whole lockfile.
            next: "Import the package in frontend/src, then code_app_build."
          });
        });
      } catch (err) {
        return fail(err);
      }
    })
  };
}
createRequire(import.meta.url);
var workflowName = external_exports.string().min(1).refine((value) => value.trim().length > 0, "Name must not be blank.");
var name = workflowName;
var conditionBranches = external_exports.array(external_exports.object({ id: external_exports.string().min(1), code: external_exports.string().min(1), label: external_exports.string() }).strict()).min(1);
var elseBranch = external_exports.object({ enabled: external_exports.boolean(), label: external_exports.string().optional() }).strict();
var workflowInputs = external_exports.array(external_exports.object({
  key: name,
  type: external_exports.enum(["string", "number", "object", "array", "boolean", "null"]),
  required: external_exports.boolean(),
  defaultValue: external_exports.unknown().optional(),
  description: external_exports.string().optional()
}).strict()).superRefine((inputs, ctx) => {
  const keys = /* @__PURE__ */ new Set();
  inputs.forEach((input, i) => {
    const canonicalKey = input.key.trim().toLowerCase();
    if (keys.has(canonicalKey))
      ctx.addIssue({ code: "custom", path: [i, "key"], message: "Duplicate workflow input." });
    keys.add(canonicalKey);
    const value = input.defaultValue;
    if (value === void 0)
      return;
    const valid = input.type === "null" ? value === null : input.type === "array" ? Array.isArray(value) : input.type === "object" ? value !== null && typeof value === "object" && !Array.isArray(value) : typeof value === input.type;
    if (!valid)
      ctx.addIssue({ code: "custom", path: [i, "defaultValue"], message: "Default must match input type." });
  });
});
var humanConfig = {
  description: external_exports.string().optional(),
  outcomes: external_exports.array(external_exports.object({ key: name, label: external_exports.string().min(1) }).strict()).min(1),
  input_schema: external_exports.array(external_exports.object({ name, type: external_exports.enum(["text", "number", "boolean", "select"]), label: external_exports.string().optional(), required: external_exports.boolean().optional(), options: external_exports.array(external_exports.string()).optional(), default: external_exports.unknown().optional() }).strict()).optional(),
  approvers: external_exports.object({ users: external_exports.array(external_exports.string().uuid()).optional(), groups: external_exports.array(external_exports.string().uuid()).optional(), dynamic: external_exports.string().optional(), tokenBypass: external_exports.boolean().optional() }).strict(),
  timeout: external_exports.object({ enabled: external_exports.boolean(), durationSeconds: external_exports.number().finite().positive().optional(), onExpire: external_exports.enum(["fail", "branch"]).optional(), timeoutOutcome: external_exports.string().optional() }).strict().optional(),
  reminders: external_exports.array(external_exports.object({ id: external_exports.string().optional(), afterSeconds: external_exports.number().finite().min(1) }).strict()).optional(),
  notification: external_exports.object({ url: external_exports.string().optional(), method: external_exports.string().optional(), headers: external_exports.record(external_exports.string(), external_exports.string()).optional(), bodyTemplate: external_exports.string().optional(), includeResolveUrl: external_exports.boolean().optional() }).strict().optional()
};
function humanConfigurationErrors(data) {
  const record = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const atLeastOneSecond = (value) => typeof value === "number" && Number.isFinite(value) && value >= 1;
  const errors = [];
  const outcomes = Array.isArray(data.outcomes) ? data.outcomes.map(record) : [];
  if (!outcomes.length || outcomes.some((outcome) => typeof outcome.key !== "string" || !outcome.key.trim()))
    errors.push("Human approval requires named outcomes.");
  if (new Set(outcomes.map((outcome) => outcome.key)).size !== outcomes.length)
    errors.push("Human outcome keys must be unique.");
  const fields = Array.isArray(data.inputSchema) ? data.inputSchema.map(record) : [];
  if (fields.some((field) => typeof field.name !== "string" || !field.name.trim()) || new Set(fields.map((field) => field.name)).size !== fields.length)
    errors.push("Human input field names must be nonblank and unique.");
  const timeout = record(data.timeout);
  if (timeout.enabled === true && !atLeastOneSecond(timeout.durationSeconds))
    errors.push("Human timeout must be at least one second.");
  if (timeout.enabled === true && timeout.onExpire === "branch" && !outcomes.some((outcome) => outcome.key === timeout.timeoutOutcome))
    errors.push("Human timeout must select an existing outcome.");
  const reminders = [...Array.isArray(data.reminders) ? data.reminders : [], ...Array.isArray(timeout.reminders) ? timeout.reminders : []];
  if (reminders.some((reminder) => !atLeastOneSecond(record(reminder).afterSeconds)))
    errors.push("Human reminders must be at least one second.");
  const approvers = record(data.approvers);
  const hasUsers = Array.isArray(approvers.users) && approvers.users.length > 0;
  const hasGroups = Array.isArray(approvers.groups) && approvers.groups.length > 0;
  const hasDynamic = typeof approvers.dynamic === "string" && approvers.dynamic.trim().length > 0;
  if (approvers.tokenBypass === false && !hasUsers && !hasGroups && !hasDynamic)
    errors.push("Human requires an approver when token bypass is disabled.");
  return errors;
}
function conditionHandles(data) {
  const branches = data.conditions;
  return Array.isArray(branches) && branches.length ? [...branches.map((branch) => branch.id), "false"] : ["true", "false"];
}
var ref = external_exports.string().min(1).max(100);
var base = { ref, existing_id: external_exports.string().uuid().optional(), label: external_exports.string().max(100).optional(), position: external_exports.object({ x: external_exports.number().finite(), y: external_exports.number().finite() }).optional() };
var query = { name: external_exports.string().regex(/^[A-Za-z_$][\w$]*$/), datasource_id: external_exports.string().min(1), options: external_exports.record(external_exports.string(), external_exports.unknown()) };
var agentModel = external_exports.object(query).strict();
var nodeSchema = external_exports.discriminatedUnion("type", [
  external_exports.object({ ...base, type: external_exports.literal("start") }).strict(),
  external_exports.object({ ...base, type: external_exports.literal("javascript"), name: query.name, code: external_exports.string().min(1) }).strict(),
  external_exports.object({ ...base, type: external_exports.literal("query"), ...query, looped: external_exports.boolean().optional(), iteration_values_code: external_exports.string().refine((value) => !!value.trim(), "Loop requires an array expression.").optional() }).strict(),
  external_exports.object({ ...base, type: external_exports.literal("loop"), name: query.name, iteration_values_code: external_exports.string().refine((value) => !!value.trim(), "Loop requires an array expression."), code: external_exports.string().min(1) }).strict(),
  external_exports.object({ ...base, type: external_exports.literal("condition"), name: workflowName.optional(), code: external_exports.string().min(1).optional(), conditions: conditionBranches.optional(), else_branch: elseBranch.optional() }).strict(),
  external_exports.object({ ...base, type: external_exports.literal("filter"), name: workflowName, input_expression: external_exports.string().min(1), predicate_expression: external_exports.string().min(1) }).strict(),
  external_exports.object({ ...base, type: external_exports.literal("wait"), name: workflowName, duration_seconds: external_exports.number().finite().min(1).max(2592e3) }).strict(),
  external_exports.object({ ...base, type: external_exports.literal("human"), name: workflowName, ...humanConfig }).strict(),
  external_exports.object({ ...base, type: external_exports.literal("response"), name: workflowName.optional(), status_code_expression: external_exports.string().min(1).optional(), code: external_exports.string().min(1), status_code: external_exports.number().int().min(100).max(599).optional() }).strict(),
  external_exports.object({ ...base, type: external_exports.literal("agent"), name: workflowName.optional(), system_prompt: external_exports.string().optional(), user_prompt: external_exports.string().optional(), output_format: external_exports.record(external_exports.string(), external_exports.unknown()).nullable().optional(), model: agentModel.nullable().optional() }).strict()
]);
var specSchema = external_exports.object({
  schema_version: external_exports.literal(1).default(1),
  nodes: external_exports.array(nodeSchema).max(200).default([]),
  edges: external_exports.array(external_exports.object({ ref, existing_id: external_exports.string().optional(), from: ref, to: ref, port: external_exports.string().min(1) }).strict()).max(500).default([]),
  agent_tools: external_exports.array(external_exports.object({ ref, existing_id: external_exports.string().optional(), from: ref, to: ref }).strict()).default([]),
  webhook_parameters: external_exports.array(external_exports.object({ key: workflowName, dataType: external_exports.enum(["string", "number", "object", "array", "boolean", "null"]) }).strict()).optional(),
  remove_node_ids: external_exports.array(external_exports.string()).default([]),
  remove_edge_ids: external_exports.array(external_exports.string()).default([]),
  setup_script: external_exports.object({ javascript: external_exports.string().optional(), python: external_exports.string().optional() }).strict().optional(),
  workflow_inputs: workflowInputs.optional(),
  test_parameters: external_exports.record(external_exports.string(), external_exports.unknown()).optional()
}).strict();
function assertWorkflowJavaScript(code, label) {
  if (typeof code !== "string" || !code.trim())
    throw new Error(`Missing JavaScript code in ${label}.`);
  try {
    new Script(`(async function() {${code}
})`);
  } catch {
    throw new Error(`Invalid JavaScript syntax in ${label}.`);
  }
}
function isAttachmentEdge(edge) {
  return edge.targetHandle === "ai-model" || edge.targetHandle === "tool";
}
function controlFlowEdges(graph) {
  return graph.edges.filter((edge) => !isAttachmentEdge(edge));
}
function definition(value) {
  if (value == null)
    return { nodes: [], edges: [], queries: [] };
  const parsed = external_exports.object({
    nodes: external_exports.array(external_exports.object({ id: external_exports.string(), type: external_exports.string(), data: external_exports.record(external_exports.string(), external_exports.unknown()) }).passthrough()).default([]),
    edges: external_exports.array(external_exports.object({ id: external_exports.string(), source: external_exports.string(), target: external_exports.string(), sourceHandle: external_exports.string().nullable().optional(), targetHandle: external_exports.string().nullable().optional(), data: external_exports.record(external_exports.string(), external_exports.unknown()).optional() }).passthrough()).default([]),
    queries: external_exports.array(external_exports.object({ id: external_exports.string(), idOnDefinition: external_exports.string() }).passthrough()).default([])
  }).passthrough().parse(value);
  return structuredClone(parsed);
}
function validateGraph(graph, queryIds) {
  const errors = [], warnings = [];
  const error = (code, path, message) => errors.push({ code, path, message });
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  if (nodes.size !== graph.nodes.length)
    error("duplicate_node", "nodes", "Node IDs must be unique.");
  if (new Set(graph.edges.map((e) => e.id)).size !== graph.edges.length)
    error("duplicate_edge", "edges", "Edge IDs must be unique.");
  const starts = graph.nodes.filter((n) => n.type === "input" && n.data.nodeType === "start");
  if (starts.length !== 1)
    error("start_count", "nodes", "Exactly one start node is required.");
  const mappings = new Map(graph.queries.map((q) => [q.idOnDefinition, q.id]));
  if (mappings.size !== graph.queries.length)
    error("duplicate_mapping", "queries", "Query definition IDs must be unique.");
  for (const mapping of graph.queries)
    if (queryIds && !queryIds.has(mapping.id))
      error("missing_query", "queries", `Query ${mapping.id} does not belong to this version.`);
  for (const n of graph.nodes) {
    if (n.type === "query" && !mappings.has(String(n.data.idOnDefinition)))
      error("missing_mapping", `nodes.${n.id}`, "Query node has no query mapping.");
    if (!["input", "query", "if-condition", "output", "agent", "human", "filter", "wait"].includes(n.type))
      warnings.push({ code: "unsupported_node", path: `nodes.${n.id}`, message: `Retained ${n.type} node; configuration not validated.` });
  }
  const flowEdges = controlFlowEdges(graph);
  for (const edge of graph.edges) {
    const source = nodes.get(edge.source), target = nodes.get(edge.target), path = `edges.${edge.id}`;
    if (!source || !target) {
      error("missing_endpoint", path, "Edge endpoint does not exist.");
      continue;
    }
    if (isAttachmentEdge(edge)) {
      if (!(source.type === "query" && source.data.isChildOfAgent === true && source.data.agentConnectionType === edge.targetHandle && target.type === "agent")) {
        error("invalid_attachment", path, "Agent attachment must connect a matching query child to an Agent.");
      }
      if (graph.edges.filter((candidate) => isAttachmentEdge(candidate) && candidate.source === source.id).length > 1 || flowEdges.some((candidate) => candidate.source === source.id || candidate.target === source.id))
        error("invalid_attachment", path, "An attached query belongs to one Agent and cannot also participate in control flow.");
      continue;
    }
    if (target.type === "input")
      error("start_inbound", path, "Start cannot have inbound edges.");
    const ports = { input: [null, void 0], query: ["success", "failure"], "if-condition": conditionHandles(source.data), human: (source.data.outcomes ?? []).map((outcome) => outcome.key), filter: [null, void 0], wait: [null, void 0], output: [], agent: ["output"] };
    if (ports[source.type] && !ports[source.type].includes(edge.sourceHandle))
      error("invalid_port", path, `Invalid source port for ${source.type}.`);
    if (source.type === "query" && edge.sourceHandle === "failure" && !source.data.errorHandler)
      error("error_handler_disabled", path, "Failure edge requires query error handling.");
  }
  for (const filter of graph.nodes.filter((node) => node.type === "filter")) {
    if (flowEdges.filter((edge) => edge.target === filter.id).length > 1)
      error("filter_inbound", `nodes.${filter.id}`, "Filter accepts exactly one upstream connection.");
  }
  for (const agent of graph.nodes.filter((node) => node.type === "agent")) {
    if (graph.edges.filter((edge) => edge.target === agent.id && edge.targetHandle === "ai-model").length > 1) {
      error("duplicate_agent_model", `nodes.${agent.id}.model`, "Agent can have only one AI model attachment.");
    }
  }
  const adjacency = new Map(graph.nodes.map((n) => [n.id, flowEdges.filter((e) => e.source === n.id).map((e) => e.target)]));
  const visited = /* @__PURE__ */ new Set(), active = /* @__PURE__ */ new Set();
  const visit = (id) => {
    if (active.has(id))
      return true;
    if (visited.has(id))
      return false;
    visited.add(id);
    active.add(id);
    const cyclic = (adjacency.get(id) ?? []).some(visit);
    active.delete(id);
    return cyclic;
  };
  if (graph.nodes.some((n) => visit(n.id)))
    error("cycle", "edges", "Cycles are unsupported in the basic node set.");
  const reachable = /* @__PURE__ */ new Set();
  const reach = (id) => {
    if (reachable.has(id))
      return;
    reachable.add(id);
    (adjacency.get(id) ?? []).forEach(reach);
  };
  starts.forEach((n) => reach(n.id));
  for (const n of graph.nodes)
    if (!reachable.has(n.id) && n.data.isChildOfAgent !== true)
      warnings.push({ code: "unreachable", path: `nodes.${n.id}`, message: "Node is unreachable from start." });
  return { errors, warnings, runtime_verified: false };
}
function compileGraph(current2, spec, ids, datasourceKinds = /* @__PURE__ */ new Map()) {
  const graph = structuredClone(current2);
  const node_ids = /* @__PURE__ */ Object.create(null), edge_ids = /* @__PURE__ */ Object.create(null);
  const model_ids = /* @__PURE__ */ Object.create(null);
  const query_nodes = [];
  const checkUnique = (refs) => {
    if (new Set(refs).size !== refs.length)
      throw new Error("Duplicate logical refs.");
  };
  checkUnique(spec.nodes.map((n) => n.ref));
  checkUnique(spec.edges.map((e) => e.ref));
  for (const id of spec.remove_node_ids)
    if (!graph.nodes.some((n) => n.id === id))
      throw new Error(`Unknown node to remove: ${id}`);
  for (const id of spec.remove_edge_ids)
    if (!graph.edges.some((e) => e.id === id))
      throw new Error(`Unknown edge to remove: ${id}`);
  const removedNodeIds = new Set(spec.remove_node_ids);
  const cascadedChildIds = /* @__PURE__ */ new Set();
  for (const agentId of spec.remove_node_ids) {
    for (const edge of graph.edges.filter((candidate) => candidate.target === agentId && candidate.targetHandle === "ai-model")) {
      removedNodeIds.add(edge.source);
      cascadedChildIds.add(edge.source);
    }
  }
  const removedDefinitionIds = graph.nodes.filter((n) => removedNodeIds.has(n.id)).map((n) => n.data.idOnDefinition);
  graph.nodes = graph.nodes.filter((n) => !removedNodeIds.has(n.id));
  graph.edges = graph.edges.filter((e) => !spec.remove_edge_ids.includes(e.id) && !cascadedChildIds.has(e.source) && !cascadedChildIds.has(e.target));
  const editedIds = /* @__PURE__ */ new Set();
  for (const input of spec.nodes) {
    if ("code" in input && input.code !== void 0) {
      try {
        new Script(input.type === "condition" ? `(${input.code})` : `(async function() {${input.code}
})`);
      } catch {
        throw new Error(`Invalid JavaScript syntax in node ${input.ref}.`);
      }
    }
    if ((input.type === "loop" || input.type === "query") && input.iteration_values_code !== void 0) {
      try {
        new Script(`(async function() {${input.iteration_values_code}
})`);
      } catch {
        throw new Error(`Invalid iteration JavaScript syntax in node ${input.ref}.`);
      }
    }
    const id = input.existing_id ?? ids?.node_ids[input.ref] ?? randomUUID();
    if (editedIds.has(id))
      throw new Error("Multiple node edits target the same ID.");
    editedIds.add(id);
    const old = graph.nodes.find((n) => n.id === id);
    if (input.existing_id && !old)
      throw new Error(`Unknown existing node: ${id}`);
    const type = { start: "input", javascript: "query", query: "query", loop: "query", condition: "if-condition", response: "output", agent: "agent", human: "human", filter: "filter", wait: "wait" }[input.type];
    if (old && old.type !== type)
      throw new Error("Changing node type is unsupported; remove and add explicitly.");
    const data = { ...old?.data, label: input.label ?? old?.data.label ?? input.ref };
    if (input.type !== "condition")
      data.nodeType = input.type === "javascript" || input.type === "loop" ? "query" : input.type;
    if (input.type === "condition") {
      if (input.code !== void 0 && input.conditions !== void 0)
        throw new Error("Specify code or conditions, not both.");
      if (input.code !== void 0) {
        if (Array.isArray(data.conditions) && data.conditions.length)
          throw new Error("This node uses ordered conditions. Edit conditions explicitly; code would leave active branches unchanged.");
        data.code = input.code;
      }
      if (input.conditions !== void 0) {
        if (new Set(input.conditions.map((branch) => branch.id)).size !== input.conditions.length || input.conditions.some((branch) => branch.id === "false"))
          throw new Error("Condition IDs must be unique and cannot be false.");
        input.conditions.forEach((branch) => {
          new Script(`(${branch.code})`);
        });
        data.conditions = input.conditions.map((branch) => ({ ...data.conditions?.find((old2) => old2.id === branch.id) ?? {}, ...branch }));
        delete data.code;
      }
      if (input.else_branch !== void 0) {
        if (!Array.isArray(data.conditions) && typeof data.code === "string") {
          data.conditions = [{ id: "true", code: data.code, label: "If" }];
          delete data.code;
        }
        data.elseBranch = { ...data.elseBranch ?? {}, ...input.else_branch };
      }
      if (data.code === void 0 && !Array.isArray(data.conditions))
        throw new Error("Condition requires code or conditions.");
    }
    if (input.type === "condition" || input.type === "response")
      data.nodeName = input.name ?? old?.data.nodeName ?? input.ref;
    if (input.type === "response") {
      data.code = input.code;
      if (input.status_code_expression !== void 0) {
        if (input.status_code !== void 0)
          throw new Error("Use status_code or status_code_expression, not both.");
        new Script(`(${input.status_code_expression})`);
        data.statusCode = { fxActive: true, value: input.status_code_expression };
      }
    }
    if (input.type === "filter") {
      new Script(`(${input.input_expression})`);
      new Script(`(${input.predicate_expression})`);
      Object.assign(data, { nodeName: input.name, inputExpression: input.input_expression, predicateExpression: input.predicate_expression });
    }
    if (input.type === "wait")
      Object.assign(data, { nodeName: input.name, durationSeconds: input.duration_seconds });
    if (input.type === "human") {
      Object.assign(data, { nodeName: input.name, outcomes: input.outcomes.map((outcome) => ({ ...data.outcomes?.find((old2) => old2.key === outcome.key) ?? {}, ...outcome })), approvers: { ...data.approvers ?? {}, ...input.approvers } });
      for (const [from, to] of Object.entries({ description: "description", input_schema: "inputSchema", timeout: "timeout", reminders: "reminders", notification: "notification" })) {
        const value = input[from];
        if (value !== void 0)
          data[to] = structuredClone(value);
      }
      const configurationErrors = humanConfigurationErrors(data);
      if (configurationErrors.length)
        throw new Error(configurationErrors.join(" "));
    }
    if (input.type === "response" && (input.status_code !== void 0 || data.statusCode === void 0)) {
      data.statusCode = { fxActive: false, value: String(input.status_code ?? 200) };
    }
    if (input.type === "query") {
      if (input.looped !== void 0)
        data.looped = input.looped;
      if (input.iteration_values_code !== void 0)
        data.iterationValuesCode = input.iteration_values_code;
    }
    if (input.type === "loop") {
      data.looped = true;
      data.iterationValuesCode = input.iteration_values_code;
    }
    if (input.type === "agent") {
      const oldOptions = old?.data.options && typeof old.data.options === "object" && !Array.isArray(old.data.options) ? old.data.options : {};
      data.nodeName = input.name ?? old?.data.nodeName ?? input.ref;
      data.options = {
        ...oldOptions,
        systemPrompt: input.system_prompt ?? oldOptions.systemPrompt ?? "",
        userPrompt: input.user_prompt ?? oldOptions.userPrompt ?? "",
        outputFormat: input.output_format === void 0 ? oldOptions.outputFormat ?? null : input.output_format === null ? null : { example: input.output_format }
      };
      const attachments = graph.edges.filter((edge) => edge.target === id && edge.targetHandle === "ai-model");
      if (attachments.length > 1)
        throw new Error(`Agent ${input.ref} has multiple AI model attachments.`);
      const attachment = attachments[0];
      const child = attachment && graph.nodes.find((node2) => node2.id === attachment.source);
      if (input.model === null && attachment) {
        if (typeof child?.data.idOnDefinition === "string")
          removedDefinitionIds.push(child.data.idOnDefinition);
        graph.edges = graph.edges.filter((edge) => edge.id !== attachment.id);
        graph.nodes = graph.nodes.filter((node2) => node2.id !== attachment.source);
      } else if (input.model) {
        const modelNodeId = child?.id ?? ids?.model_ids[input.ref]?.node_id ?? randomUUID();
        const definitionId = typeof child?.data.idOnDefinition === "string" ? child.data.idOnDefinition : randomUUID();
        const kind = datasourceKinds.get(input.model.datasource_id);
        const modelNode = {
          ...child,
          id: modelNodeId,
          type: "query",
          sourcePosition: "right",
          targetPosition: "left",
          deletable: false,
          data: { ...child?.data, idOnDefinition: definitionId, nodeType: "query", kind, isChildOfAgent: true, agentConnectionType: "ai-model" },
          position: child?.position ?? { x: 100, y: 70 }
        };
        if (child)
          graph.nodes[graph.nodes.indexOf(child)] = modelNode;
        else
          graph.nodes.push(modelNode);
        const edgeId = attachment?.id ?? ids?.model_ids[input.ref]?.edge_id ?? randomUUID();
        const modelEdge = { ...attachment, id: edgeId, source: modelNodeId, target: id, sourceHandle: "output", targetHandle: "ai-model", type: "custom", data: { direction: "vertical" } };
        if (attachment)
          graph.edges[graph.edges.indexOf(attachment)] = modelEdge;
        else
          graph.edges.push(modelEdge);
        model_ids[input.ref] = { node_id: modelNodeId, edge_id: edgeId };
        query_nodes.push({ role: "agent-model", parent_agent_id: id, node_id: modelNodeId, definition_id: definitionId, datasource_id: input.model.datasource_id, name: input.model.name, options: input.model.options });
      }
    }
    if (input.type === "query" || input.type === "javascript" || input.type === "loop") {
      const definitionId = typeof data.idOnDefinition === "string" ? data.idOnDefinition : randomUUID();
      data.idOnDefinition = definitionId;
      query_nodes.push({ role: "workflow-node", spec: input, node_id: id, definition_id: definitionId });
    }
    const node = { ...old, id, type, sourcePosition: "right", targetPosition: "left", deletable: false, data, position: input.position ?? old?.position ?? { x: 100 + graph.nodes.length * 320, y: 250 } };
    if (old)
      graph.nodes[graph.nodes.indexOf(old)] = node;
    else
      graph.nodes.push(node);
    node_ids[input.ref] = id;
  }
  const resolve2 = (ref2) => node_ids[ref2] ?? (graph.nodes.some((n) => n.id === ref2) ? ref2 : void 0);
  const editedEdges = /* @__PURE__ */ new Set();
  for (const input of spec.edges) {
    const id = input.existing_id ?? ids?.edge_ids[input.ref] ?? randomUUID();
    if (editedEdges.has(id))
      throw new Error("Multiple edge edits target the same ID.");
    editedEdges.add(id);
    const old = graph.edges.find((e) => e.id === id);
    if (input.existing_id && !old)
      throw new Error(`Unknown existing edge: ${id}`);
    const source = resolve2(input.from), target = resolve2(input.to);
    if (!source || !target)
      throw new Error(`Unknown endpoint in edge ${input.ref}. Use a supplied ref or existing node ID.`);
    const sourceNode = graph.nodes.find((node) => node.id === source);
    const sourceHandle = input.port === "default" && !["if-condition", "human"].includes(sourceNode?.type ?? "") ? sourceNode?.type === "agent" ? "output" : null : input.port;
    const edge = { ...old, id, source, target, sourceHandle, type: "custom" };
    if (old)
      graph.edges[graph.edges.indexOf(old)] = edge;
    else
      graph.edges.push(edge);
    edge_ids[input.ref] = id;
    if (input.port === "failure") {
      const n = graph.nodes.find((n2) => n2.id === source);
      if (n.type === "query")
        n.data.errorHandler = true;
    }
  }
  for (const attachment of spec.agent_tools) {
    if (edge_ids[attachment.ref])
      throw new Error("Duplicate edge ref.");
    const source = node_ids[attachment.from] ?? attachment.from;
    const target = node_ids[attachment.to] ?? attachment.to;
    const queryNode = graph.nodes.find((node) => node.id === source);
    const agent = graph.nodes.find((node) => node.id === target);
    if (queryNode?.type !== "query" || agent?.type !== "agent")
      throw new Error("Agent tools must connect a query to an Agent.");
    if (queryNode.data.agentConnectionType === "ai-model")
      throw new Error("A model cannot also be an Agent tool.");
    if (controlFlowEdges(graph).some((edge2) => edge2.source === source || edge2.target === source))
      throw new Error("Agent tool queries cannot also have control-flow connections.");
    const old = attachment.existing_id ? graph.edges.find((edge2) => edge2.id === attachment.existing_id) : graph.edges.find((edge2) => edge2.source === source && edge2.target === target && edge2.targetHandle === "tool");
    if (attachment.existing_id && (!old || old.targetHandle !== "tool"))
      throw new Error("Unknown Agent tool attachment.");
    const id = old?.id ?? ids?.edge_ids[attachment.ref] ?? randomUUID();
    const edge = { ...old, id, source, target, sourceHandle: "output", targetHandle: "tool", type: "custom", data: { direction: "vertical" } };
    if (old)
      graph.edges[graph.edges.indexOf(old)] = edge;
    else
      graph.edges.push(edge);
    Object.assign(queryNode.data, { isChildOfAgent: true, agentConnectionType: "tool" });
    edge_ids[attachment.ref] = id;
  }
  for (const node of graph.nodes) {
    if (node.data.agentConnectionType === "tool" && !graph.edges.some((edge) => edge.source === node.id && edge.targetHandle === "tool")) {
      delete node.data.isChildOfAgent;
      delete node.data.agentConnectionType;
    }
  }
  graph.queries = graph.queries.filter((q) => !removedDefinitionIds.includes(q.idOnDefinition) || graph.nodes.some((n) => n.data.idOnDefinition === q.idOnDefinition));
  const depths = new Map(graph.nodes.map((n) => [n.id, 0]));
  for (let pass = 0; pass < graph.nodes.length; pass++) {
    let changed = false;
    for (const edge of controlFlowEdges(graph)) {
      const next = (depths.get(edge.source) ?? 0) + 1;
      if (next > (depths.get(edge.target) ?? 0)) {
        depths.set(edge.target, next);
        changed = true;
      }
    }
    if (!changed)
      break;
  }
  const placed = graph.nodes.filter((n) => current2.nodes.some((old) => old.id === n.id) || spec.nodes.some((input) => node_ids[input.ref] === n.id && input.position));
  for (const n of graph.nodes.filter((n2) => !placed.includes(n2))) {
    const x = 100 + (depths.get(n.id) ?? 0) * 320;
    let y = 250;
    while (placed.some((other) => other.position && Math.abs(other.position.x - x) < 300 && Math.abs(other.position.y - y) < 160))
      y += 180;
    n.position = { x, y };
    placed.push(n);
  }
  for (const previous of current2.nodes) {
    const updated = graph.nodes.find((node) => node.id === previous.id);
    const oldName = previous.data.nodeName;
    const newName = updated?.data.nodeName;
    if (typeof oldName !== "string" || typeof newName !== "string" || oldName === newName)
      continue;
    for (const edge of controlFlowEdges(graph).filter((edge2) => edge2.source === previous.id)) {
      const target = graph.nodes.find((node) => node.id === edge.target);
      if (target?.type !== "filter" || typeof target.data.inputExpression !== "string")
        continue;
      if (spec.nodes.some((input) => input.existing_id === target.id && input.type === "filter"))
        continue;
      const expression = target.data.inputExpression;
      const trimmed = expression.trimStart();
      const suffix = trimmed.slice(oldName.length);
      if (trimmed.startsWith(oldName) && (!suffix.trim() || suffix.startsWith(".") || suffix.startsWith("[") || suffix.startsWith("?."))) {
        const source = /^[A-Za-z_$][\w$]*$/.test(newName) ? newName : `globalThis[${JSON.stringify(newName)}]`;
        target.data.inputExpression = expression.slice(0, expression.length - trimmed.length) + source + suffix;
      }
    }
  }
  if (spec.webhook_parameters !== void 0)
    graph.webhookParams = structuredClone(spec.webhook_parameters);
  if (spec.setup_script !== void 0)
    graph.setupScript = spec.setup_script;
  if (spec.workflow_inputs !== void 0)
    graph.workflowInputs = structuredClone(spec.workflow_inputs);
  if (spec.test_parameters !== void 0)
    graph.defaultParams = JSON.stringify(spec.test_parameters);
  return { graph, node_ids, edge_ids, model_ids, query_nodes };
}
var nodeCatalog = {
  schema_version: 1,
  runtime_context: {
    inputs: "Read workflow inputs from startTrigger.params, for example startTrigger.params.left. A logical start-node ref does not create a JavaScript global.",
    query_results: "Read a preceding query result as <persisted_query_name>.data, for example computeSum.data. There is no app-style queries namespace in workflow code.",
    code: "JavaScript and response code runs in a server-side function body; return the result explicitly. Condition code is a boolean expression without a return statement. Read only preceding nodes on the current execution path.",
    example: {
      query_name: "computeSum",
      javascript: "return { sum: Number(startTrigger.params.left) + Number(startTrigger.params.right) };",
      condition: "computeSum.data.sum > 0",
      response: "return computeSum.data;"
    }
  },
  nodes: [
    { type: "start", renderer: "input", ports: ["default"] },
    { type: "javascript", renderer: "query", ports: ["success", "failure"], fields: ["name", "code"] },
    { type: "query", renderer: "query", ports: ["success", "failure"], fields: ["name", "datasource_id", "options", "looped", "iteration_values_code"] },
    { type: "loop", renderer: "query", ports: ["success", "failure"], fields: ["name", "iteration_values_code", "code"] },
    { type: "condition", renderer: "if-condition", ports: ["condition id", "false (else)"], fields: ["name", "code (legacy only)", "conditions", "else_branch"] },
    { type: "filter", renderer: "filter", ports: ["default"], fields: ["name", "input_expression", "predicate_expression"] },
    { type: "wait", renderer: "wait", ports: ["default"], fields: ["name", "duration_seconds"] },
    { type: "human", renderer: "human", ports: ["outcome key"], fields: ["name", "outcomes", "input_schema", "approvers", "timeout", "reminders", "notification"] },
    { type: "response", renderer: "output", ports: [], fields: ["name", "code", "status_code", "status_code_expression"] },
    { type: "agent", renderer: "agent", ports: ["default"], fields: ["name", "system_prompt", "user_prompt", "output_format", "model"] }
  ],
  edit_semantics: "Patch. Use existing_id to edit nodes/edges; edge endpoints may use existing node IDs. Omitted objects are preserved. Removal requires explicit IDs and incident edge removal.",
  workflow_inputs: "Use workflow_inputs to replace typed declarations; omission preserves them and [] clears them. test_parameters remains separate.",
  advanced_nodes: "Filter expressions use value and index in the predicate. Human and Wait suspend durably and cannot run as child workflows. Use resolve_workflow_approval for an explicitly requested decision. Agent tools use agent_tools attachments.",
  limitations: ["Publishing uses release_app; management tools configure schedules and webhooks", "No concurrent-edit protection", "No automatic execution during authoring", "Unknown node types are preserved but not authored"]
};
export {
  codeAppScaffoldTool as A,
  codeAppReadFilesTool as B,
  codeAppWriteFilesTool as C,
  codeAppBuildTool as D,
  codeAppInstallTool as E,
  FLEX_MIN_WIDTH_PX_DESCRIPTION as F,
  codeAppAddDependencyTool as G,
  runAppTestsTool as H,
  getComponentCatalogTool as I,
  updateLayoutTool as J,
  noCodeIdentity as K,
  browserUserBindings as L,
  browserUserMessage as M,
  markHostedServer as N,
  batchChildOrders as a,
  bodyParentId as b,
  childOrderProperty as c,
  appendedChildOrders as d,
  isCodeModeApp as e,
  definition as f,
  codeCliProblem as g,
  hasNonEmptyDefinition as h,
  isFlexContainerType as i,
  compileGraph as j,
  assertWorkflowJavaScript as k,
  controlFlowEdges as l,
  humanConfigurationErrors as m,
  nodeCatalog as n,
  strictEntry as o,
  packDefaultDefinition as p,
  reparentAdditions as q,
  resolveAuthoredChildOrder as r,
  specSchema as s,
  FLEX_GROW_DESCRIPTION as t,
  FLEX_WIDTH_PX_DESCRIPTION as u,
  validateGraph as v,
  FLEX_FILL_WIDTH_DESCRIPTION as w,
  mapKeyRefusal as x,
  nodeSchema as y,
  loadInstalledPacks as z
};
