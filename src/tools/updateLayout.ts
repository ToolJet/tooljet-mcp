import { readVersionForWrite } from '../versionBranch.js';
import { z } from 'zod';
import type { ToolJetClient } from '../tooljetClient.js';
import {
  introducedLintFindings,
  lintComponentSlots,
  lintComponentSpec,
  lintRenderedGeometry,
  lintNestedContainerWidths,
  lintStandardSingleLineInputHeight,
  lintTextGeometry,
  lintUnusableTextGeometry,
  type LintComponent,
} from '../lint.js';
import {
  applyResolvedParent,
  COMPONENT_SLOT_NAMES,
  componentSlotSchema,
  decodeComponentParent,
  encodeComponentParent,
  isPackContainerType,
  resolveParentRef,
} from '../componentParent.js';
import { resolvePackSlot } from '../packSlots.js';
import { ok, fail, type ToolDef } from './types.js';
import { resolveRef } from '../refResolution.js';
import { strictEntry } from '../strictEntry.js';
import {
  appendedChildOrders,
  childOrderProperty,
  FLEX_FILL_WIDTH_DESCRIPTION,
  FLEX_GROW_DESCRIPTION,
  FLEX_MIN_WIDTH_PX_DESCRIPTION,
  FLEX_WIDTH_PX_DESCRIPTION,
  reparentAdditions,
} from '../flexContainer.js';

const rect = z.object({
  top: z.number(),
  left: z.number(),
  width: z.number(),
  height: z.number(),
  fillWidth: z.boolean().optional().describe(FLEX_FILL_WIDTH_DESCRIPTION),
  widthPx: z.number().positive().optional().describe(FLEX_WIDTH_PX_DESCRIPTION),
  grow: z.number().positive().optional().describe(FLEX_GROW_DESCRIPTION),
  minWidthPx: z.number().nonnegative().optional().describe(FLEX_MIN_WIDTH_PX_DESCRIPTION),
});
type LayoutRect = z.infer<typeof rect>;

const RECT_KEYS = new Set(['top', 'left', 'width', 'height']);

// Unknown entry keys are rejected, never stripped: a stripped rect or wrapper left an entry with
// nothing to write, which went out as an empty diff and was reported as updated (see src/strictEntry.ts).
const layoutEntrySchema = strictEntry(
  {
    component_id: z.string(),
    desktop: rect.optional(),
    mobile: rect.optional(),
    parent: z.string().optional(),
    slot_name: componentSlotSchema.optional(),
  },
  (key) => {
    if (RECT_KEYS.has(key)) {
      return `Layout entry key "${key}" must be nested under desktop and/or mobile (e.g. { component_id, desktop: { top, left, width, height } }).`;
    }
    if (key === 'layout' || key === 'layouts') {
      return `Layout entry key "${key}" is not accepted; put the rect directly under desktop and/or mobile on the entry.`;
    }
    if (key === 'definition' || key === 'properties' || key === 'styles') {
      return `Layout entry key "${key}" is not accepted by update_layout; edit component values with update_components.`;
    }
    return `Unknown layout entry key "${key}"; accepted keys are component_id, desktop, mobile, parent, slot_name.`;
  }
);

export function updateLayoutTool(client: ToolJetClient): ToolDef {
  return {
    name: 'update_layout',
    title: 'Update Layout',
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    },
    description:
      'Move / resize existing components (batch) without touching their properties. `left`/`width` are ' +
      'in the immediate parent canvas\'s own 43-column grid, including nested containers; `top`/`height` are pixels. ' +
      'Full rows use width 43, independent of the parent outer width. Container/Form/modal insets may use left 2, width 39; grid-mode Listview full rows use left 0, width 43. Provide desktop and/or mobile per ' +
      'component. Use this to fix overlaps or reflow a page. Set `parent` to reparent; use `slot_name` ' +
      '(header/body/footer) for native ModalV2/Form/Container regions or modal for Kanban card-click content. `slot_name` alone keeps the current parent. ' +
      'A FlexContainer child takes its width from fillWidth/widthPx, not width/left; a component reparented into a FlexContainer is appended to its childOrder.',
    inputSchema: {
      app_id: z.string(),
      version_id: z.string(),
      page_id: z.string(),
      layouts: z.array(layoutEntrySchema).min(1),
    },
    async handler(args: {
      app_id: string;
      version_id: string;
      page_id: string;
      layouts: Array<{
        component_id: string;
        desktop?: LayoutRect;
        mobile?: LayoutRect;
        parent?: string;
        slot_name?: string;
      }>;
    }) {
      try {
        const summary = await readVersionForWrite(client, args.app_id, args.version_id);
        const page = summary.pages.find((candidate) => candidate.id === args.page_id);
        if (!page) return fail(new Error(`Page "${args.page_id}" does not exist in app "${args.app_id}".`));
        const components = new Map(page.components.map((component) => [component.id, component]));
        // Accept a component NAME as component_id — the same slip that made update_components loop
        // forever on a false "does not exist". Resolved ids are substituted below so the write is
        // unaffected. See src/refResolution.ts for why this matters.
        const layoutWarnings: string[] = [];
        const resolveErrors: string[] = [];
        const resolvedIds = new Map<string, string>();
        for (const layout of args.layouts) {
          if (!layout.desktop && !layout.mobile && layout.parent === undefined && layout.slot_name === undefined) {
            resolveErrors.push(
              `Component "${layout.component_id}": nothing to update. Provide desktop and/or mobile rects, or a parent/slot_name change.`
            );
            continue;
          }
          if (resolvedIds.has(layout.component_id)) continue;
          const resolution = resolveRef(page.components, layout.component_id, 'Component', `on page "${args.page_id}"`);
          if (!resolution.ok) {
            resolveErrors.push(resolution.error);
            continue;
          }
          resolvedIds.set(layout.component_id, resolution.target.id);
          if (resolution.warning) layoutWarnings.push(resolution.warning);
        }
        if (resolveErrors.length) return fail(new Error(resolveErrors.join(' ')));
        args = {
          ...args,
          layouts: args.layouts.map((layout) => ({
            ...layout,
            component_id: resolvedIds.get(layout.component_id) ?? layout.component_id,
          })),
        };
        const rootSlotWarnings: string[] = [];
        const parentErrors: string[] = [];
        const resolvedLayouts = args.layouts.map((layout) => {
          const current = components.get(layout.component_id)!;
          let parent = layout.parent;
          let slot_name = layout.slot_name;
          let parentType: string | undefined;
          // A parent named by its component name goes on that component's id; one that names nothing on the page is
          // refused: stored as written, the component was reported moved and never drew again (QA DVRL-7).
          if (typeof parent === 'string' && parent) {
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
          if (slot_name !== undefined) {
            parent ??= current.parent ? decodeComponentParent(current.parent).parentId : undefined;
            if (!parent) {
              if (slot_name === 'body') {
                // A root/parentless component has no slots; "body" is the implicit default, so
                // slot_name:"body" here is a redundant no-op. Drop it and warn instead of erroring —
                // a frequent model mistake that otherwise triggers identical repair retries.
                rootSlotWarnings.push(
                  `Component "${layout.component_id}": slot_name:"body" ignored on a root component (it has no parent slots).`
                );
                slot_name = undefined;
              } else {
                throw new Error(`Component "${layout.component_id}": slot_name:"${slot_name}" requires an existing or explicit parent.`);
              }
            }
          }
          // Under a pack widget: a slot it draws, its body or only slot by default (packSlots.ts). Read as the bare
          // parent, a child of tab_tab1 moved to tab_tab2 was stored on "<id>-tab_tab1-tab_tab2" (QA DVRL-8).
          if (parent) {
            const decoded = decodeComponentParent(parent);
            const parentComponent = components.get(decoded.parentId);
            if (parentComponent && isPackContainerType(parentComponent.type)) {
              const named = slot_name ?? (parent !== decoded.parentId ? decoded.slotName : undefined);
              const slot = resolvePackSlot(parentComponent, named, current.name ?? current.id);
              if (!slot.ok) parentErrors.push(slot.error);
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
          return fail(new Error(`${parentErrors.join(' ')} (Nothing was saved: refused before any write.)`));
        }
        const changes = new Map(resolvedLayouts.map((layout) => [layout.component_id, layout]));
        const projected = page.components.map((component) => {
          const change = changes.get(component.id);
          if (!change) return component as LintComponent;
          const currentLayouts = (component.layouts ?? {}) as LintComponent['layouts'];
          return {
            ...component,
            layouts: {
              ...currentLayouts,
              desktop: change.desktop ?? currentLayouts?.desktop,
              mobile: change.mobile ?? currentLayouts?.mobile,
            },
            parent: change.parent !== undefined
              ? encodeComponentParent(change.parent, change.slot_name, change.parentType)
              : component.parent,
            slotName: change.slot_name,
          } as LintComponent;
        });
        const changedIds = new Set(resolvedLayouts.map((layout) => layout.component_id));
        const changed = projected.filter((component) => component.id && changedIds.has(component.id));
        const introducedForChanged = (
          lint: (components: LintComponent[]) => string[]
        ) => changed.flatMap((component) =>
          introducedLintFindings(lint([components.get(component.id!) as LintComponent]), lint([component]))
        );
        const errors = [
          ...introducedLintFindings(
            lintComponentSlots(page.components as LintComponent[]),
            lintComponentSlots(projected)
          ),
          ...introducedForChanged((items) => items.flatMap((component) => lintComponentSpec(component).errors)),
          ...introducedForChanged(lintUnusableTextGeometry),
        ];
        if (errors.length) return fail(new Error(`${errors.join(' ')} (Nothing was saved: refused before any write.)`));
        const nestedWidths = new Set(lintNestedContainerWidths(projected));
        const warnings = [...new Set([
          ...layoutWarnings,
          ...rootSlotWarnings,
          ...introducedForChanged((items) => items.flatMap((component) => lintComponentSpec(component).warnings)),
          ...introducedForChanged((items) => items.flatMap(lintStandardSingleLineInputHeight)),
          ...introducedForChanged(lintTextGeometry),
          ...lintRenderedGeometry(projected).filter((warning) => !nestedWidths.has(warning)),
          ...introducedLintFindings(lintNestedContainerWidths(page.components as LintComponent[]), [...nestedWidths]),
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
            parentType: l.parentType,
          })),
        });
        // A child moved into a FlexContainer joins the end of its childOrder, as the editor does on a drop.
        const appended = appendedChildOrders(page.components, reparentAdditions(page.components, resolvedLayouts.map((layout) => ({
          componentId: layout.component_id,
          parent: layout.parent !== undefined ? encodeComponentParent(layout.parent, layout.slot_name, layout.parentType) : undefined,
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
        return ok({ ...result, warnings });
      } catch (err) {
        return fail(err);
      }
    },
  };
}
