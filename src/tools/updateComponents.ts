import { readVersionForWrite } from '../versionBranch.js';
import { suggestedHtmlHeight } from '../renderReadiness.js';
import { z } from 'zod';
import type { ToolJetClient } from '../tooljetClient.js';
import {
  introducedLintFindings,
  lintComponentSlots,
  slotFindingKey,
  lintComponentSpec,
  lintKanbanInteractions,
  lintShadKanbanCards,
  lintShadScheduleScale,
  lintRenderedGeometry,
  lintStandardSingleLineInputHeight,
  lintTextGeometry,
  lintUnusableTextGeometry,
  type LintComponent,
} from '../lint.js';
import { applyResolvedParent, COMPONENT_SLOT_NAMES, componentSlotSchema, decodeComponentParent, encodeComponentParent, isPackContainerType, resolveParentRef } from '../componentParent.js';
import { resolvePackSlot } from '../packSlots.js';
import { ok, fail, type ToolDef } from './types.js';
import { normalizeComponentSpec, packValueAsDefault, placeUpdateDefinitionKeys } from '../componentNormalization.js';
import { resolveRef } from '../refResolution.js';
import { hasNonEmptyDefinition, strictEntry } from '../strictEntry.js';
import { componentNameError, componentNameSchema } from '../componentName.js';
import { COMPONENT_FX_UPDATE_GUIDANCE } from '../componentFxGuidance.js';
import {
  appendedChildOrders,
  childOrderProperty,
  isFlexContainerType,
  reparentAdditions,
  resolveAuthoredChildOrder,
} from '../flexContainer.js';

const DEFINITION_SECTIONS = ['properties', 'styles', 'validation', 'general', 'general_styles', 'others'] as const;

const definitionSchema = strictEntry(
  {
    properties: z.record(z.string(), z.any()).optional(),
    styles: z.record(z.string(), z.any()).optional(),
    validation: z.record(z.string(), z.any()).optional(),
    general: z.record(z.string(), z.any()).optional(),
    general_styles: z.record(z.string(), z.any()).optional(),
    others: z.record(z.string(), z.any()).optional(),
  },
  (key) =>
    key === 'layout' || key === 'layouts'
      ? `definition."${key}" is not a component definition section; move/resize with update_layout instead.`
      : `definition."${key}" is not a component definition section; use one of ${DEFINITION_SECTIONS.join('/')}.`
);

// Unknown entry keys are rejected, never stripped: a stripped `properties` produced an empty diff
// that ToolJet accepted with 200 and the tool reported as updated (see src/strictEntry.ts).
const updateSchema = strictEntry(
  {
    component_id: z.string(),
    definition: definitionSchema.optional(),
    name: componentNameSchema.optional(),
    parent: z.string().optional(),
    slot_name: componentSlotSchema.optional(),
  },
  (key) => {
    if ((DEFINITION_SECTIONS as readonly string[]).includes(key)) {
      return `Update entry key "${key}" must be nested under \`definition\` (e.g. { component_id, definition: { ${key}: {...} } }); top-level ${key} would write nothing.`;
    }
    if (key === 'layout' || key === 'layouts') {
      return `Update entry key "${key}" is not accepted by update_components; move/resize with update_layout instead.`;
    }
    return `Unknown update entry key "${key}"; accepted keys are component_id, definition, name, parent, slot_name.`;
  }
);

export function updateComponentsTool(client: ToolJetClient): ToolDef {
  return {
    name: 'update_components',
    title: 'Update Components',
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    },
    description:
      'Edit existing components IN PLACE instead of deleting + re-adding. Send only the CHANGED leaves ' +
      'under `definition` (properties/styles/validation/others) — ToolJet deep-merges, so untouched ' +
      'values are preserved. Leaves may be raw values or `{ value: ... }` envelopes; MCP canonicalizes them. ' +
      COMPONENT_FX_UPDATE_GUIDANCE +
      'NOTE: array values (Table `columns`, DropdownV2 `options`/`schema`) are ' +
      'REPLACED wholesale, so send the full array. Set EITHER `definition` OR name/parent/slot_name per entry, ' +
      'not both. `slot_name` accepts header/body/footer and can move a child between native ModalV2/Form/Container ' +
      'regions, or modal for Kanban card-click content; omit parent to keep the current parent. Unknown entry keys are rejected (a top-level properties/styles ' +
      'patch is an error, not a silent no-op), and an entry that changes nothing fails. Get component ids + current ' +
      'values from get_app_summary / get_component. To reorder a FlexContainer, set its properties.childOrder to the child ' +
      'names or ids in the wanted order; unlisted children follow in their current order.',
    inputSchema: {
      app_id: z.string(),
      version_id: z.string(),
      page_id: z.string(),
      updates: z.array(updateSchema).min(1),
    },
    async handler(args: {
      app_id: string;
      version_id: string;
      page_id: string;
      updates: Array<{
        component_id: string;
        definition?: Record<string, unknown>;
        name?: string;
        parent?: string;
        slot_name?: string;
      }>;
    }) {
      try {
        const summary = await readVersionForWrite(client, args.app_id, args.version_id);
        const page = summary.pages.find((candidate) => candidate.id === args.page_id);
        if (!page) return fail(new Error(`Page "${args.page_id}" does not exist in app "${args.app_id}".`));
        const projected = new Map(page.components.map((component) => [component.id, component as LintComponent]));
        const warnings: string[] = [];
        const errors: string[] = [];
        const changedComponents: Array<{ before: LintComponent; after: LintComponent }> = [];
        let placementChanged = false;
        const layoutFixes: Array<{ componentId: string; desktop: never }> = [];
        // A pack parent's slots come from its items, which another entry of this batch may change: one entry adding
        // tab "returns" and another moving a child into tab_returns is one valid edit, in either order (review on
        // tooljet-mcp#143). Slots are read from each component's properties as the whole batch leaves them.
        const batchProperties = new Map<string, Record<string, unknown>>();
        for (const update of args.updates) {
          const properties = (update.definition as { properties?: Record<string, unknown> } | undefined)?.properties;
          if (!properties) continue;
          const target = resolveRef(page.components, update.component_id, 'Component', '');
          if (!target.ok) continue;
          const id = target.target.id;
          batchProperties.set(id, { ...(batchProperties.get(id) ?? target.target.properties ?? {}), ...properties });
        }
        const resolvedUpdates: Array<{
          componentId: string;
          definition?: Record<string, unknown>;
          name?: string;
          parent?: string;
          slotName?: string;
          parentType?: string;
        }> = [];
        for (const update of args.updates) {
          // Validate explicit renames only: legacy names must not block unrelated repairs.
          if (update.name !== undefined) {
            const nameError = componentNameError(update.name);
            if (nameError) {
              errors.push(`Component "${update.component_id}": ${nameError}`);
              continue;
            }
          }
          // Models routinely pass the component NAME here — it is the stable handle they authored and
          // what every binding uses, and sibling tools (get_app_summary, delete_components) speak names
          // too. Looking up only by id and then reporting "does not exist" is actively misleading: the
          // component DOES exist, so the model re-reads the page, sees it, retries the same call, and
          // loops. Observed live burning >1M tokens on a single build. Resolve an unambiguous name to
          // its id instead, and when nothing matches say what is actually on the page.
          const resolution = resolveRef(page.components, update.component_id, 'Component', `on page "${args.page_id}"`);
          if (!resolution.ok) {
            errors.push(resolution.error);
            continue;
          }
          if (resolution.warning) warnings.push(resolution.warning);
          const current = resolution.target;
          const componentId = current.id;
          if (update.definition && (update.name !== undefined || update.parent !== undefined || update.slot_name !== undefined)) {
            errors.push(
              `Component "${update.component_id}": set EITHER definition OR name/parent/slot_name in one entry.`
            );
            continue;
          }
          // An entry with nothing to write must fail here. Letting it through produced an empty diff
          // that ToolJet accepted with 200 and this tool reported as `updated`, so a model kept
          // believing edits had landed when nothing was persisted.
          if (
            !hasNonEmptyDefinition(update.definition) &&
            update.name === undefined && update.parent === undefined && update.slot_name === undefined
          ) {
            errors.push(
              `Component "${update.component_id}": nothing to update. Send the changed leaves under definition ` +
                '(properties/styles/validation/others) or a name/parent/slot_name change.'
            );
            continue;
          }
          let parent = update.parent;
          if (typeof parent === 'string' && parent) {
            // A parent named by its component name moves the component under that component's id.
            const resolvedParent = resolveParentRef(page.components, parent);
            // "<id>-<canvas>" under a pack container is that container plus slot_name (DVRL-124).
            const entry = { parent, slot_name: update.slot_name as string | undefined };
            const parentError = resolvedParent.ok ? applyResolvedParent(entry, resolvedParent) : resolvedParent.error;
            if (parentError) {
              errors.push(`Component "${update.component_id}": ${parentError}`);
              continue;
            }
            parent = entry.parent;
            update.slot_name = entry.slot_name as typeof update.slot_name;
          }
          let slotName = update.slot_name;
          if (slotName !== undefined) {
            parent ??= current.parent ? decodeComponentParent(current.parent).parentId : undefined;
            if (!parent) {
              if (slotName === 'body') {
                // Root/parentless component has no slots; "body" is the implicit default. Drop the
                // redundant slot_name and warn instead of erroring (a frequent model mistake that
                // otherwise triggers identical repair retries).
                warnings.push(
                  `Component "${update.component_id}": slot_name:"body" ignored on a root component (it has no parent slots).`
                );
                slotName = undefined;
              } else {
                errors.push(`Component "${update.component_id}": slot_name:"${slotName}" requires an existing or explicit parent.`);
                continue;
              }
            }
          }
          // Under a pack widget: a slot it draws, its body or only slot by default (packSlots.ts). Read as the bare parent,
          // a child of tab_tab1 moved to tab_tab2 was stored on "<id>-tab_tab1-tab_tab2" and never shown (QA DVRL-8).
          let parentType: string | undefined;
          if (parent) {
            const decoded = decodeComponentParent(parent);
            const parentComponent = page.components.find((component) => component.id === decoded.parentId);
            if (parentComponent && isPackContainerType(parentComponent.type)) {
              const named = slotName ?? (parent !== decoded.parentId ? decoded.slotName : undefined);
              const slot = resolvePackSlot(
                { ...parentComponent, properties: batchProperties.get(parentComponent.id) ?? parentComponent.properties },
                named,
                current.name ?? current.id
              );
              if (!slot.ok) {
                errors.push(slot.error);
                continue;
              }
              parent = decoded.parentId;
              slotName = slot.slotName;
              parentType = parentComponent.type;
            }
          }
          // A FlexContainer's childOrder holds child ids; accept child names too and write the complete order, so
          // a partial list cannot leave the rest to ToolJet's arbitrary fallback order.
          const authoredOrder = (update.definition?.properties as Record<string, unknown> | undefined)?.childOrder;
          if (authoredOrder !== undefined && isFlexContainerType(current.type)) {
            const raw = authoredOrder as { value?: unknown } | unknown[];
            const value = Array.isArray(raw) ? raw : raw?.value;
            if (!Array.isArray(value)) {
              errors.push(`FlexContainer "${current.name ?? current.id}": properties.childOrder must be an array of child component ids or names.`);
              continue;
            }
            const resolved = resolveAuthoredChildOrder(current, page.components, value);
            if (resolved.unknown.length) {
              errors.push(
                `FlexContainer "${current.name ?? current.id}": childOrder names ${resolved.unknown.map((ref) => `"${ref}"`).join(', ')}, ` +
                  'which are not children of this container. List its child component ids or names.'
              );
              continue;
            }
            update.definition = {
              ...update.definition,
              properties: { ...(update.definition!.properties as Record<string, unknown>), childOrder: childOrderProperty(resolved.order) },
            };
          }
          // Judged on what this update writes: the stored definition always carries defaultValue.
          const packValue = packValueAsDefault(current.type, current.name ?? current.id,
            update.definition?.properties as Record<string, unknown> | undefined);
          if (packValue.warning) {
            warnings.push(packValue.warning);
            update.definition = { ...update.definition, properties: packValue.properties } as typeof update.definition;
          }
          // A known alias (disabled) or a style key authored under properties is written where ToolJet reads it, as the
          // add and plan paths save it. Renamed only in the linted copy, the write still carried properties.disabled, which
          // a Button ignores, while the warning said it was renamed.
          const placed = placeUpdateDefinitionKeys(current.type, current.name ?? current.id,
            update.definition as { properties?: Record<string, unknown>; styles?: Record<string, unknown> } | undefined);
          if (placed) {
            warnings.push(...placed.warnings);
            update.definition = placed.definition as typeof update.definition;
          }
          const definition = update.definition as {
            properties?: Record<string, unknown>;
            styles?: Record<string, unknown>;
            validation?: Record<string, unknown>;
            others?: Record<string, unknown>;
          } | undefined;
          const next: LintComponent = {
            id: current.id,
            name: update.name ?? current.name ?? current.id,
            type: current.type,
            properties: { ...(current.properties ?? {}), ...(definition?.properties ?? {}) },
            styles: { ...(current.styles ?? {}), ...(definition?.styles ?? {}) },
            layouts: current.layouts as Parameters<typeof lintComponentSpec>[0]['layouts'],
            parent: parent !== undefined
              ? encodeComponentParent(parent, slotName, parentType)
              : current.parent,
            slotName: slotName,
          };
          const normalized = normalizeComponentSpec({
            name: next.name ?? current.id,
            type: next.type ?? current.type ?? '',
            properties: next.properties ?? {},
            styles: next.styles,
            validation: definition?.validation,
            others: { ...(current.others ?? {}), ...(definition?.others ?? {}) },
            layouts: next.layouts,
            parent: next.parent,
          }, { existingProperties: current.properties ?? {} });
          const normalizedNext = { ...normalized.component, id: current.id } as LintComponent;
          // New markup that no longer fits its box: raise the box (a second, layout write) instead of
          // rejecting the update. The plan and add paths do the same.
          const heightFix = update.definition ? suggestedHtmlHeight(normalizedNext as never) : null;
          const desktopRect = (current.layouts as { desktop?: Record<string, unknown> } | undefined)?.desktop;
          if (heightFix && desktopRect && typeof desktopRect.top === 'number') {
            normalizedNext.layouts = { ...(normalizedNext.layouts ?? {}), desktop: { ...(desktopRect as object), height: heightFix.to } } as LintComponent['layouts'];
            layoutFixes.push({ componentId: current.id, desktop: { ...(desktopRect as object), height: heightFix.to } as never });
            warnings.push(
              `Html "${normalizedNext.name ?? current.id}" needed about ${heightFix.needed}px for its new markup but was ${heightFix.from}px; ` +
                `its height is now ${heightFix.to}px. Anything within ${heightFix.to - heightFix.from}px below it now overlaps; move it down.`
            );
          }
          projected.set(current.id, normalizedNext);
          if (update.definition) changedComponents.push({ before: current as LintComponent, after: normalizedNext });
          placementChanged ||= update.parent !== undefined || update.slot_name !== undefined;
          warnings.push(...onlyTouchedBraceNotes(normalized.warnings, definition));
          let normalizedDefinition = update.definition;
          if (update.definition && Object.keys(normalized.patch).length) {
            normalizedDefinition = { ...update.definition };
            for (const section of ['properties', 'styles', 'validation', 'others'] as const) {
              const sectionPatch = normalized.patch[section];
              if (!sectionPatch) continue;
              normalizedDefinition[section] = {
                ...((update.definition as Record<string, Record<string, unknown> | undefined>)[section] ?? {}),
                ...sectionPatch,
              };
            }
          }
          resolvedUpdates.push({
            componentId,
            definition: normalizedDefinition,
            name: update.name,
            parent: parentType && parent !== undefined ? encodeComponentParent(parent, slotName, parentType) : parent,
            slotName: parentType ? undefined : update.slot_name,
          });
          if (!update.definition) continue;
          errors.push(...introducedLintFindings(
            lintComponentSpec(current as LintComponent).errors,
            lintComponentSpec(normalizedNext).errors
          ));
          warnings.push(...introducedLintFindings(
            lintComponentSpec(current as LintComponent).warnings,
            lintComponentSpec(normalizedNext).warnings
          ));
        }
        const allComponents = [...projected.values()];
        const introducedForChanged = (lint: (components: LintComponent[]) => string[]) =>
          changedComponents.flatMap(({ before, after }) =>
            introducedLintFindings(lint([before]), lint([after]))
          );
        // A definition change can strand children too: a container's tab or step id renamed or the item removed. Only a
        // component others sit in (their parent is its id, or "<id>-<canvas>") can, so an edit of any other skips the check.
        const parents = new Set(page.components.map((component) => component.parent).filter(Boolean) as string[]);
        const hasChildren = (id: unknown) =>
          typeof id === 'string' && [...parents].some((parent) => parent === id || parent.startsWith(`${id}-`));
        if (placementChanged || changedComponents.some(({ before }) => hasChildren(before.id))) {
          errors.push(...introducedLintFindings(
            lintComponentSlots(page.components as LintComponent[]),
            lintComponentSlots(allComponents),
            slotFindingKey
          ));
        }
        errors.push(...introducedForChanged(lintUnusableTextGeometry));
        if (errors.length) return fail(new Error(`${errors.join(' ')} (Nothing was saved: refused before any write.)`));
        warnings.push(...introducedForChanged((items) => items.flatMap(lintStandardSingleLineInputHeight)));
        warnings.push(...introducedForChanged(lintTextGeometry));
        warnings.push(...lintRenderedGeometry(allComponents));
        warnings.push(...lintKanbanInteractions(allComponents));
        warnings.push(...lintShadKanbanCards(allComponents));
        warnings.push(...lintShadScheduleScale(allComponents));
        const result = await client.updateComponents({
          appId: args.app_id,
          versionId: args.version_id,
          pageId: args.page_id,
          updates: resolvedUpdates,
        });
        if (layoutFixes.length) {
          await client.updateLayouts({ appId: args.app_id, versionId: args.version_id, pageId: args.page_id, layouts: layoutFixes });
        }
        // A child moved into a FlexContainer joins the end of its childOrder, as the editor does on a drop.
        const appended = appendedChildOrders(page.components, reparentAdditions(page.components, resolvedUpdates.map((update) => ({
          componentId: update.componentId,
          parent: update.parent !== undefined ? encodeComponentParent(update.parent, update.slotName, update.parentType) : undefined,
        }))));
        if (appended.size) {
          await client.updateComponents({
            appId: args.app_id,
            versionId: args.version_id,
            pageId: args.page_id,
            updates: [...appended].map(([componentId, order]) => ({
              componentId,
              definition: { properties: { childOrder: childOrderProperty(order) } },
            })),
          });
        }
        return ok({ ...result, warnings: [...new Set(warnings)] });
      } catch (err) {
        return fail(err);
      }
    },
  };
}

// The merged definition carries untouched persisted keys (ToolJet's own Table default
// defaultSelectedRow {{{"id":1}}} among them). A note that "}}" was split inside a key this update
// did not write sends the model off to "repair" it; keep the note to the keys it wrote.
function onlyTouchedBraceNotes(
  warnings: string[],
  definition: { properties?: Record<string, unknown>; styles?: Record<string, unknown> } | undefined
): string[] {
  const touched = new Set([
    ...Object.keys(definition?.properties ?? {}).map((key) => `properties.${key}`),
    ...Object.keys(definition?.styles ?? {}).map((key) => `styles.${key}`),
  ]);
  return warnings.flatMap((warning) => {
    const m = /^(.*?: separated adjacent closing braces inside )(.+?)( \(ToolJet ends.*)$/s.exec(warning);
    if (!m) return [warning];
    const keys = m[2]!.split(', ').filter((key) => touched.has(key));
    return keys.length ? [`${m[1]}${keys.join(', ')}${m[3]}`] : [];
  });
}
