import { createRequire } from "node:module";
import { ax as external_exports, aC as fail, aD as resolveRef, aE as ok, aF as registerLibraryPacks } from "./chunk-9sDKCyAw.js";
import { d as decodeComponentParent, c as componentSlotSchema, r as resolveParentRef, a as applyResolvedParent, i as isPackContainerType, e as encodeComponentParent, b as introducedLintFindings, l as lintComponentSlots, f as lintComponentSpec, g as lintUnusableTextGeometry, h as lintNestedContainerWidths, j as lintStandardSingleLineInputHeight, k as lintTextGeometry, m as lintRenderedGeometry } from "./chunk-B-7QPRzE.js";
import { j as resolvePackSlot, y as checkedLibrarySelection, z as savedComponentLibrary, C as COMPONENT_PACK_DESCRIPTION, A as packSlotsFromManifest, D as describePackSlots, E as componentLibraryChoices } from "./chunk-CsxxHoO_.js";
import { ee as currentBranchId, e6 as activePackSet, ef as registerComponentSchemas, ec as getCatalog, eb as internalComponentTypeNote, e5 as getComponentSchema, ed as getLegacyComponentReplacement } from "./chunk-BdxYHsOJ.js";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";
import { randomUUID } from "node:crypto";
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
var APP_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function sameVersionId(a, b) {
  return typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();
}
var VersionMismatchError = class extends Error {
  name = "VersionMismatchError";
};
function versionBranchMismatch(version, versionId) {
  if (version?.is_stub) {
    return `Version "${versionId}" is a git placeholder that ToolJet has not loaded yet: open the app in the editor, then read the version id again.`;
  }
  const active = currentBranchId();
  if (!active) {
    return version?.version_type === "branch" ? `Version "${versionId}" is on a feature branch: pass its branch_id so the write resolves against that branch, not the default one.` : void 0;
  }
  if (!version?.branch_id || sameVersionId(version.branch_id, active))
    return void 0;
  return `Version "${versionId}" belongs to branch "${version.branch_id}", not the active branch "${active}". Pass the branch_id of the version being edited.`;
}
function versionIdentityOf(full) {
  const version = full?.editing_version ?? full?.editingVersion ?? {};
  const branchId = version.branch_id ?? version.branchId;
  const versionType = version.version_type ?? version.versionType;
  const stub = version.is_stub ?? version.isStub;
  return {
    ...typeof branchId === "string" && branchId ? { branch_id: branchId } : {},
    ...typeof versionType === "string" && versionType ? { version_type: versionType } : {},
    ...stub === true ? { is_stub: true } : {}
  };
}
createRequire(import.meta.url);
async function readVersionForWrite(client, appId, versionId) {
  const summary = await client.getAppSummary(appId, versionId);
  const mismatch = versionId ? versionBranchMismatch(summary, versionId) : void 0;
  if (mismatch)
    throw new VersionMismatchError(mismatch);
  return summary;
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
        const summary = await readVersionForWrite(client, args.app_id, args.version_id);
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
          const current = components.get(layout.component_id);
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
            parent ??= current.parent ? decodeComponentParent(current.parent).parentId : void 0;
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
              const slot = resolvePackSlot(parentComponent, named, current.name ?? current.id);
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
function staticBooleanBinding(value) {
  return { value: `{{${value}}}`, fxActive: false };
}
function booleanBindingValue(value) {
  if (typeof value === "boolean")
    return value;
  if (typeof value !== "string")
    return void 0;
  const match = /^\{\{\s*(true|false)\s*\}\}$/.exec(value);
  return match ? match[1] === "true" : void 0;
}
function isCanonicalStaticBooleanBinding(value, expected) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return false;
  const binding = value;
  return binding.value === `{{${expected}}}` && binding.fxActive === false;
}
createRequire(import.meta.url);
function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function bindingBoolean(value) {
  return booleanBindingValue(value) ?? value;
}
function compactTheme(theme) {
  if (!theme)
    return null;
  return {
    ...typeof theme.id === "string" ? { id: theme.id } : {},
    ...typeof theme.name === "string" ? { name: theme.name } : {},
    ...typeof theme.isDefault === "boolean" ? { is_default: theme.isDefault } : {},
    ...typeof theme.isBasic === "boolean" ? { is_basic: theme.isBasic } : {},
    ...typeof theme.isDisabled === "boolean" ? { is_disabled: theme.isDisabled } : {}
  };
}
function projectAppSettings(snapshot) {
  const global = snapshot.global_settings ?? {};
  const properties = pageSettingProperties(snapshot);
  const disableMenu = asRecord(properties.disableMenu);
  const theme = asRecord(global.theme);
  return {
    app_id: snapshot.app_id,
    version_id: snapshot.version_id,
    canvas: {
      background_color: global.canvasBackgroundColor,
      max_width: {
        value: global.canvasMaxWidth,
        unit: global.canvasMaxWidthType
      },
      mode: global.appMode
    },
    theme: compactTheme(theme),
    // The saved component library (ToolJet UI 1.0 or 2.0); absent on apps from before the setting.
    component_library: global.componentLibrary ?? global.component_library,
    header: {
      hidden: properties.hideHeader,
      logo_hidden: properties.hideLogo,
      title: properties.name
    },
    navigation: {
      hidden: bindingBoolean(disableMenu.value ?? properties.disableMenu),
      position: properties.position,
      style: properties.style,
      collapsible: properties.collapsable
    }
  };
}
function pageSettingProperties(snapshot) {
  return asRecord(asRecord(snapshot.page_settings).properties);
}
function projectJavascriptRuntime(snapshot) {
  const global = snapshot.global_settings ?? {};
  const raw = asRecord(global.libraries).javascript;
  const entries = Array.isArray(raw) ? raw : [];
  const script = asRecord(global.preloadedScript).javascript;
  return {
    configuration_state: raw === void 0 || Array.isArray(raw) && !raw.length ? "not_configured" : Array.isArray(raw) ? "configured" : "unknown",
    total: Array.isArray(raw) ? raw.length : raw === void 0 ? 0 : null,
    truncated: entries.length > 32,
    libraries: entries.slice(0, 32).map((value) => {
      const lib = asRecord(value);
      let sourceUrl = null;
      let redacted = false;
      let https = false;
      try {
        if (typeof lib.url === "string" && lib.url.length <= 4096) {
          const url = new URL(lib.url);
          if (url.protocol === "https:" || url.protocol === "http:") {
            https = url.protocol === "https:";
            redacted = Boolean(url.username || url.password || url.search || url.hash);
            url.username = "";
            url.password = "";
            url.search = "";
            url.hash = "";
            sourceUrl = url.toString();
          }
        }
      } catch {
      }
      return {
        name: typeof lib.name === "string" ? lib.name.slice(0, 128) : null,
        enabled: typeof lib.enabled === "boolean" ? lib.enabled : null,
        source_url: sourceUrl,
        url_valid: sourceUrl !== null,
        url_redacted: redacted,
        https
      };
    }),
    preloaded_script_present: typeof script === "string" ? Boolean(script.trim()) : null,
    runtime_verified: false,
    guidance: "Configuration is not proof of successful loading, export names, worker/CSP compatibility, or deployment support. In ToolJet versions with the native library loader, enabled HTTPS UMD/IIFE library exports are passed to RunJS as lexical parameters by their configured names, not guaranteed globalThis properties. Do not redeclare those parameter names with const/let. Preloaded script exports may add or override names; their code is intentionally omitted here. This MCP does not configure JavaScript libraries through update_app_settings. If required dependencies are missing, report the prerequisite and request supported setup instead of inventing globals or claiming OCR works. PDF.js rasterization, Tesseract worker initialization and actual image/PDF extraction still need runtime testing. Source URLs omit credentials, query strings and fragments; do not reuse redacted URLs as configuration."
  };
}
async function literalCanvasColor(client, appId, versionId) {
  if (!versionId || typeof client.getAppSettings !== "function")
    return void 0;
  try {
    const snapshot = await client.getAppSettings(appId, versionId);
    const colour = asRecord(snapshot.global_settings).canvasBackgroundColor;
    return typeof colour === "string" && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i.test(colour.trim()) ? colour.trim() : void 0;
  } catch {
    return void 0;
  }
}
function paintsDarkCanvasInLightMode(definition2) {
  const light = definition2?.surface?.colors?.appBackground?.light;
  const hex = typeof light === "string" ? /^#([0-9a-f]{6})$/i.exec(light.trim())?.[1] : void 0;
  if (!hex)
    return false;
  const [r, g, b] = [0, 2, 4].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18;
}
createRequire(import.meta.url);
var SETTING_KEYS = [
  "canvas_background_color",
  "canvas_max_width",
  "app_mode",
  "theme_id",
  "hide_header",
  "hide_logo",
  "header_title",
  "navigation_hidden",
  "navigation_position",
  "navigation_style",
  "navigation_collapsible",
  "component_library",
  "component_pack",
  "library_selection"
];
function persistenceMismatches(args, snapshot) {
  const global = snapshot.global_settings;
  const page = pageSettingProperties(snapshot);
  const mismatches = [];
  const expectEqual = (label, actual, expected) => {
    if (actual !== expected)
      mismatches.push(`${label} did not persist (expected ${JSON.stringify(expected)}, read back ${JSON.stringify(actual)})`);
  };
  if (args.canvas_background_color !== void 0)
    expectEqual("canvas_background_color", global.canvasBackgroundColor, args.canvas_background_color);
  if (args.canvas_max_width !== void 0) {
    expectEqual("canvas_max_width.value", global.canvasMaxWidth, args.canvas_max_width.value);
    expectEqual("canvas_max_width.unit", global.canvasMaxWidthType, args.canvas_max_width.unit);
  }
  if (args.app_mode !== void 0)
    expectEqual("app_mode", global.appMode, args.app_mode);
  if (args.library_selection !== void 0)
    expectEqual("library_selection", global.componentLibrary ?? global.component_library, args.library_selection);
  if (args.component_library !== void 0 || args.component_pack !== void 0)
    expectEqual("component_library", global.componentLibrary, savedComponentLibrary(args.component_library ?? "ui2", args.component_pack));
  if (args.theme_id !== void 0) {
    const theme = global.theme;
    expectEqual("theme_id", theme?.id, args.theme_id);
  }
  if (args.hide_header !== void 0)
    expectEqual("hide_header", page.hideHeader, args.hide_header);
  if (args.hide_logo !== void 0)
    expectEqual("hide_logo", page.hideLogo, args.hide_logo);
  if (args.header_title !== void 0)
    expectEqual("header_title", page.name, args.header_title);
  if (args.navigation_hidden !== void 0) {
    const disableMenu = page.disableMenu;
    expectEqual("navigation_hidden", disableMenu?.value, `{{${args.navigation_hidden}}}`);
  }
  if (args.navigation_position !== void 0)
    expectEqual("navigation_position", page.position, args.navigation_position);
  if (args.navigation_style !== void 0)
    expectEqual("navigation_style", page.style, args.navigation_style);
  if (args.navigation_collapsible !== void 0)
    expectEqual("navigation_collapsible", page.collapsable, args.navigation_collapsible);
  return mismatches;
}
function updateAppSettingsTool(client) {
  return {
    name: "update_app_settings",
    title: "Update App Settings",
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false
    },
    description: "Patch app-wide visual settings on the current editing version in one version update, then read them back. Supports canvas background/width/mode, a theme selected from list_app_themes, header/logo/title, and navigation visibility/layout. hide_header controls the app header/banner. The separate generated page-navigation menu can be positioned on the side or top; navigation_hidden hides that entire menu in either position. navigation_hidden:true also hides the app header and its logo (the app brings its own navigation and header), unless hide_header or hide_logo is passed as false. To hide only one non-Home page from that menu, use update_pages.hidden. Omitted fields are preserved. Every requested field is read back; the tool returns an error instead of success if any field did not persist.",
    inputSchema: {
      app_id: external_exports.string().min(1),
      version_id: external_exports.string().min(1),
      canvas_background_color: external_exports.string().max(200).optional(),
      canvas_max_width: external_exports.object({
        value: external_exports.number().positive().max(1e5),
        unit: external_exports.enum(["%", "px"])
      }).optional(),
      app_mode: external_exports.enum(["auto", "light", "dark"]).optional(),
      theme_id: external_exports.string().uuid().optional(),
      hide_header: external_exports.boolean().optional().describe("Hide or show the app header/banner. This is separate from the generated page-navigation menu."),
      hide_logo: external_exports.boolean().optional(),
      header_title: external_exports.string().trim().min(1).max(32).optional(),
      navigation_hidden: external_exports.boolean().optional().describe("Hide or show the entire generated page-navigation menu, whether it is positioned on the side or top. true also hides the app header and logo unless hide_header or hide_logo is false. To hide only one non-Home page from the menu, use update_pages.hidden."),
      navigation_position: external_exports.enum(["side", "top"]).optional(),
      navigation_style: external_exports.enum(["texticon", "text", "icon"]).optional(),
      navigation_collapsible: external_exports.boolean().optional(),
      component_library: external_exports.enum(["ui1", "ui2"]).optional().describe(`The component library the app is built in: "ui1" ToolJet UI 1.0 (native widgets) or "ui2" ToolJet UI 2.0 (the app pack's Lib_<pack>_* types on a ToolJet that ships component packs, elsewhere Shad* types). Change it only when the user asks to move the app to the other library.`),
      library_selection: external_exports.string().optional().describe("Exact value from the app summary's component_libraries. Selects a shipped pack or a published workspace library on its own: a component_library or component_pack sent with it must name the same library."),
      component_pack: external_exports.string().regex(/^[a-z0-9]+$/i).optional().describe(COMPONENT_PACK_DESCRIPTION)
    },
    async handler(requested) {
      try {
        const headerFollowsMenu = requested.navigation_hidden === true && (requested.hide_header === void 0 || requested.hide_logo === void 0);
        const withHeader = requested.navigation_hidden === true ? { ...requested, hide_header: requested.hide_header ?? true, hide_logo: requested.hide_logo ?? true } : requested;
        if (withHeader.library_selection !== void 0) {
          checkedLibrarySelection(withHeader.library_selection, withHeader.component_library, withHeader.component_pack);
        }
        const { component_library: _library, component_pack: _pack, ...selected } = withHeader;
        const args = withHeader.library_selection !== void 0 ? selected : withHeader;
        const changed = SETTING_KEYS.filter((key) => args[key] !== void 0);
        if (!changed.length)
          throw new Error("update_app_settings requires at least one setting field.");
        if (args.canvas_max_width?.unit === "%" && args.canvas_max_width.value > 100) {
          throw new Error('canvas_max_width.value cannot exceed 100 when unit is "%".');
        }
        const current = await client.getAppSettings(args.app_id, args.version_id);
        const currentPage = pageSettingProperties(current);
        const finalPosition = args.navigation_position ?? currentPage.position;
        const finalStyle = args.navigation_style ?? currentPage.style;
        if (finalPosition === "top" && finalStyle === "icon") {
          throw new Error('navigation_style "icon" is not supported when navigation_position is "top"; use "text" or "texticon".');
        }
        let theme;
        if (args.theme_id) {
          const themes = await client.listAppThemes();
          const selected2 = themes.find((candidate) => candidate.id === args.theme_id);
          if (!selected2)
            throw new Error(`Theme "${args.theme_id}" is not available in the active workspace.`);
          if (selected2.isDisabled)
            throw new Error(`Theme "${selected2.name}" is disabled and cannot be selected.`);
          theme = selected2;
        }
        const globalSettings = {
          ...args.canvas_background_color !== void 0 ? { canvasBackgroundColor: args.canvas_background_color } : {},
          ...args.canvas_max_width !== void 0 ? { canvasMaxWidth: args.canvas_max_width.value, canvasMaxWidthType: args.canvas_max_width.unit } : {},
          ...args.app_mode !== void 0 ? { appMode: args.app_mode } : {},
          ...theme ? { theme } : {},
          // UI 2.0 is saved as the default pack ("pack:<id>"), as create_app does, so the panel shows that pack.
          ...args.library_selection !== void 0 ? { componentLibrary: args.library_selection } : {},
          ...args.component_library !== void 0 || args.component_pack !== void 0 ? { componentLibrary: savedComponentLibrary(args.component_library ?? "ui2", args.component_pack) } : {}
        };
        const properties = {
          ...args.hide_header !== void 0 ? { hideHeader: args.hide_header } : {},
          ...args.hide_logo !== void 0 ? { hideLogo: args.hide_logo } : {},
          ...args.header_title !== void 0 ? { name: args.header_title } : {},
          ...args.navigation_hidden !== void 0 ? { disableMenu: { value: `{{${args.navigation_hidden}}}`, fxActive: false } } : {},
          ...args.navigation_position !== void 0 ? { position: args.navigation_position } : {},
          ...args.navigation_style !== void 0 ? { style: args.navigation_style } : {},
          ...args.navigation_collapsible !== void 0 ? { collapsable: args.navigation_collapsible } : {}
        };
        await client.updateAppSettings({
          appId: args.app_id,
          versionId: args.version_id,
          ...Object.keys(globalSettings).length ? { globalSettings } : {},
          ...Object.keys(properties).length ? { pageSettings: { properties } } : {}
        });
        const persisted = await client.getAppSettings(args.app_id, args.version_id);
        const mismatches = persistenceMismatches(args, persisted);
        if (mismatches.length) {
          throw new Error(`update_app_settings partially failed readback: ${mismatches.join("; ")}. Other requested fields may already have persisted; inspect get_app_settings before retrying.`);
        }
        return ok({
          updated_fields: changed.length,
          settings: projectAppSettings(persisted),
          warnings: [],
          ...headerFollowsMenu ? { note: "The page menu is hidden, so the app header and logo were hidden with it." } : {}
        });
      } catch (error) {
        return fail(error);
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
function compileGraph(current, spec, ids, datasourceKinds = /* @__PURE__ */ new Map()) {
  const graph = structuredClone(current);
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
  const placed = graph.nodes.filter((n) => current.nodes.some((old) => old.id === n.id) || spec.nodes.some((input) => node_ids[input.ref] === n.id && input.position));
  for (const n of graph.nodes.filter((n2) => !placed.includes(n2))) {
    const x = 100 + (depths.get(n.id) ?? 0) * 320;
    let y = 250;
    while (placed.some((other) => other.position && Math.abs(other.position.x - x) < 300 && Math.abs(other.position.y - y) < 160))
      y += 180;
    n.position = { x, y };
    placed.push(n);
  }
  for (const previous of current.nodes) {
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
export {
  APP_UUID as A,
  resolveAuthoredChildOrder as B,
  reparentAdditions as C,
  FLEX_GROW_DESCRIPTION as D,
  FLEX_WIDTH_PX_DESCRIPTION as E,
  FLEX_MIN_WIDTH_PX_DESCRIPTION as F,
  FLEX_FILL_WIDTH_DESCRIPTION as G,
  mapKeyRefusal as H,
  literalCanvasColor as I,
  nodeSchema as J,
  loadInstalledPacks as K,
  updateAppSettingsTool as L,
  getComponentCatalogTool as M,
  updateLayoutTool as N,
  projectJavascriptRuntime as O,
  projectAppSettings as P,
  compactTheme as Q,
  browserUserBindings as R,
  browserUserMessage as S,
  VersionMismatchError as V,
  batchChildOrders as a,
  bodyParentId as b,
  childOrderProperty as c,
  appendedChildOrders as d,
  staticBooleanBinding as e,
  isCodeModeApp as f,
  versionBranchMismatch as g,
  hasNonEmptyDefinition as h,
  isFlexContainerType as i,
  booleanBindingValue as j,
  isCanonicalStaticBooleanBinding as k,
  definition as l,
  browserUserQueryProblems as m,
  paintsDarkCanvasInLightMode as n,
  nodeCatalog as o,
  packDefaultDefinition as p,
  validateGraph as q,
  readVersionForWrite as r,
  sameVersionId as s,
  specSchema as t,
  compileGraph as u,
  versionIdentityOf as v,
  assertWorkflowJavaScript as w,
  controlFlowEdges as x,
  humanConfigurationErrors as y,
  strictEntry as z
};
