import { z } from 'zod';
import { sameVersionId, VersionMismatchError, type AppSummary, type ToolJetClient } from '../tooljetClient.js';
import { componentInputSchema, prepareComponentBatch, type ComponentInput } from '../componentBatch.js';
import { ok, fail, type ToolDef } from './types.js';
import { lintRenderedGeometryBlocking, lintRenderedGeometryAdvisory, type LintComponent } from '../lint.js';
import { introducedLintFindings, lintComponentSlots } from '../lint.js';
import { normalizePlanBindingAliases } from '../planBindingAliases.js';
import { literalCanvasColor } from '../appSettings.js';
import { applyResolvedParent, resolveParentRef } from '../componentParent.js';
import { COMPONENT_FX_GUIDANCE } from '../componentFxGuidance.js';
import { readVersionForWrite } from '../versionBranch.js';

export function addComponentsTool(client: ToolJetClient): ToolDef {
  return {
    name: 'add_components',
    title: 'Add Components',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false,
    },
    description:
      'Place MANY components on one page in a single call (all share app_id/version_id/page_id). ' +
      'Prefer this over repeated add_component when building an app — it is one request. Returns ' +
      '[{ component_id, name }]. Note: the batch is atomic — if one component is invalid (e.g. missing ' +
      'name), the whole call fails; fix that component and retry. ' +
      'Property/style/validation/other leaves may be supplied as concise raw values or canonical ' +
      '`{ value: ... }` envelopes; MCP persists the canonical ToolJet shape. ' +
      COMPONENT_FX_GUIDANCE +
      'IMPORTANT: put native styling (textSize, fontWeight, textColor, backgroundColor, borderRadius, …) ' +
      'in each component’s top-level `styles` object, NOT under `properties` — ToolJet silently ignores ' +
      'styles nested in properties (and this tool will reject them). Provide either `layout` (one rectangle ' +
      'for both resolutions) or `layouts:{desktop,mobile}`. To create a modal/container and its children ' +
      'atomically, give the parent a unique `client_ref` and each child the matching `parent_ref`; child ' +
      'bindings may also use unique client_ref aliases declared in this batch; MCP resolves them to runtime names ' +
      'when existing names can be checked, without overriding an existing runtime name. ' +
      'coordinates are relative to that parent, with a fresh 43-column grid in each nested canvas. ' +
      'A full-row child uses width 43 even in a narrow parent. Container/Form/modal slots may use left 2, width 39 for insets; grid-mode Listview full rows use left 0, width 43. ' +
      'For ModalV2/Form/Container native regions, set child ' +
      '`slot_name` to `header`, `body`, or `footer`; body is the default. A Kanban with no explicit child automatically gets its ' +
      'catalog card children so cards are not blank; supplying a child with its `parent_ref` suppresses ' +
      'those defaults (use Html for wrapped multi-line card content). For the Kanban card-click modal, parent its detail controls to the Kanban with slot_name:"modal"; these do not replace card children. ' +
      'FlexContainer children render in request order (MCP writes the container childOrder), ignore top/left, fill the width unless the child layout sets fillWidth:false with widthPx, and keep their px height.',
    inputSchema: {
      app_id: z.string(),
      version_id: z.string(),
      page_id: z.string(),
      components: z.array(componentInputSchema).min(1),
    },
    async handler(args: {
      app_id: string;
      version_id: string;
      page_id: string;
      components: ComponentInput[];
    }) {
      const inputs = structuredClone(args.components);
      const pageWarnings: string[] = [];
      let summary: AppSummary | undefined;
      try {
        summary = await readVersionForWrite(client, args.app_id, args.version_id);
      } catch (error) {
        if (error instanceof VersionMismatchError) return fail(error);
        pageWarnings.push('Existing-page geometry and binding aliases were not checked because the app summary was unavailable; use exact runtime names and verify the target page.');
      }
      if (summary?.version_id && !sameVersionId(summary.version_id, args.version_id)) {
        return fail(new Error('Cannot validate this write: the app summary is for a different editing version. Refresh the app version before adding components.'));
      }
      if (summary) pageWarnings.push(...normalizePlanBindingAliases({ pages: [{ components: inputs }] }, summary));
      const existingPage = summary?.pages.find((candidate) => candidate.id === args.page_id);
      // A parent named by its component name is stored as that component's id; a parent that matches nothing on the
      // page is refused rather than stored detached (the component would never render).
      if (existingPage) {
        const parentErrors: string[] = [];
        for (const input of inputs as Array<ComponentInput & { parent?: string; name?: string; slot_name?: string }>) {
          if (typeof input.parent !== 'string' || !input.parent) continue;
          const resolved = resolveParentRef(existingPage.components, input.parent);
          const error = resolved.ok ? applyResolvedParent(input, resolved) : resolved.error;
          if (error) parentErrors.push(`Component "${input.name ?? '?'}": ${error}`);
        }
        if (parentErrors.length) return fail(new Error(parentErrors.join(' ')));
      }
      const prepared = prepareComponentBatch(inputs, {
        canvasColor: await literalCanvasColor(client, args.app_id, summary?.version_id ?? args.version_id),
        flexContainerIds: existingPage?.components.filter((component) => component.type === 'FlexContainer').map((component) => component.id),
      });
      if (prepared.errors.length) return fail(new Error(prepared.errors.join(' ')));
      // Slots against the parents already on the page: the batch alone does not hold a parent added earlier, so a child
      // on a canvas it does not draw (a plain parent under a Split Pane or Stepper) passed and never showed (DVRL-129).
      if (existingPage) {
        const existing = existingPage.components as LintComponent[];
        const slotErrors = introducedLintFindings(
          lintComponentSlots(existing),
          lintComponentSlots([...existing, ...(prepared.components as LintComponent[])])
        );
        if (slotErrors.length) return fail(new Error(`${slotErrors.join(' ')} (Nothing was saved: refused before any write.)`));
      }
      // Geometry against the page as it already is, not the batch alone: a targeted add that lands on top
      // of an existing table (a modal's buttons placed at root, a caption over a register) passed here
      // unremarked in the 2026-09-12 review because only the new components were checked together.
      try {
        const page = summary?.pages.find((candidate) => candidate.id === args.page_id);
        if (page) {
          const existing = page.components as LintComponent[];
          const combined = [...existing, ...(prepared.components as LintComponent[])];
          const introducedErrors = introducedLintFindings(
            lintRenderedGeometryBlocking(existing),
            lintRenderedGeometryBlocking(combined)
          );
          if (introducedErrors.length) {
            // A component landing on another is not written; the model moves it and calls again.
            return fail(new Error('The batch would land on components already on the page: ' + introducedErrors.join(' ')));
          }
          pageWarnings.push(...introducedLintFindings(lintRenderedGeometryAdvisory(existing), lintRenderedGeometryAdvisory(combined)));
        }
      } catch {
        pageWarnings.push('Existing-page geometry was not checked because the app summary was unavailable; verify the target page after this write.');
      }
      try {
        const result = await client.createComponents({
          appId: args.app_id,
          versionId: args.version_id,
          pageId: args.page_id,
          components: prepared.components,
          // Lets a child added to an existing FlexContainer join its childOrder without another page read.
          pageComponents: existingPage?.components,
        });
        return ok({
          components: result,
          warnings: [...new Set([...prepared.warnings, ...pageWarnings])],
        });
      } catch (err) {
        return fail(err);
      }
    },
  };
}
