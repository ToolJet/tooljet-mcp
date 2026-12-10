import { z } from 'zod';
import type { ToolJetClient } from '../tooljetClient.js';
import { validateEvents } from '../eventValidation.js';
import { expandQueryLifecycles } from '../queryLifecycle.js';
import { ok, fail, type ToolDef } from './types.js';
import { readVersionForWrite } from '../versionBranch.js';

const alertSchema = z.object({
  message: z.string().min(1),
  alert_type: z.enum(['success', 'info', 'warning', 'error']).optional(),
});
const lifecycleSchema = z
  .object({
    query_id: z.string(),
    refresh_query_ids: z.array(z.string()).optional(),
    clear_component_ids: z.array(z.string()).optional(),
    close_modal_id: z.string().optional(),
    success_alert: alertSchema.optional(),
    failure_alert: alertSchema.optional(),
    before_refresh_actions: z.array(z.record(z.string(), z.any())).optional(),
    success_actions: z.array(z.record(z.string(), z.any())).optional(),
    failure_actions: z.array(z.record(z.string(), z.any())).optional(),
  })
  .refine(
    (value) =>
      Boolean(
        value.before_refresh_actions?.length ||
          value.refresh_query_ids?.length ||
          value.clear_component_ids?.length ||
          value.close_modal_id ||
          value.success_alert ||
          value.failure_alert ||
          value.success_actions?.length ||
          value.failure_actions?.length
      ),
    { message: 'Each lifecycle must declare at least one success or failure action.' }
  );

type LifecycleInput = z.infer<typeof lifecycleSchema>;

export function addQueryLifecyclesTool(client: ToolJetClient): ToolDef {
  return {
    name: 'add_query_lifecycles',
    title: 'Add Query Lifecycles',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false,
    },
    description:
      'Create standard mutation success/failure behavior for many queries in one call. For each query, declare refresh_query_ids, ' +
      'clear_component_ids, close_modal_id, success_alert, and/or failure_alert; MCP expands them into normal ordered ToolJet events, ' +
      'validates every source/target/action, then performs one bulk event write. Optional success_actions/failure_actions accept ordinary ' +
      'event action objects for uncommon extras. before_refresh_actions are dispatched before refresh_query_ids; success_actions remain after them. ' +
      'This is ordering, not a transaction or async completion guarantee: chain dependent writes via success events and refresh only after the final write. ' +
      'Use add_events for other ordering. This helper is datasource-neutral.',
    inputSchema: {
      app_id: z.string(),
      version_id: z.string(),
      lifecycles: z.array(lifecycleSchema).min(1).max(100),
    },
    async handler(args: { app_id: string; version_id: string; lifecycles: LifecycleInput[] }) {
      try {
        const summary = await readVersionForWrite(client, args.app_id, args.version_id);
        // Models pass the names their bindings use; resolve an unambiguous name to its id rather than
        // failing with "does not exist" and costing a retry.
        const queryId = idByName(summary.queries);
        const componentId = idByName(summary.pages.flatMap((page) => page.components));
        const expanded = expandQueryLifecycles(
          summary,
          args.lifecycles.map((lifecycle) => ({
            queryId: queryId(lifecycle.query_id),
            beforeRefreshActions: lifecycle.before_refresh_actions,
            refreshQueryIds: lifecycle.refresh_query_ids?.map(queryId),
            clearComponentIds: lifecycle.clear_component_ids?.map(componentId),
            closeModalId: lifecycle.close_modal_id === undefined ? undefined : componentId(lifecycle.close_modal_id),
            successAlert: lifecycle.success_alert
              ? { message: lifecycle.success_alert.message, alertType: lifecycle.success_alert.alert_type }
              : undefined,
            failureAlert: lifecycle.failure_alert
              ? { message: lifecycle.failure_alert.message, alertType: lifecycle.failure_alert.alert_type }
              : undefined,
            successActions: lifecycle.success_actions,
            failureActions: lifecycle.failure_actions,
          }))
        );
        const validation = validateEvents(summary, expanded.events);
        if (validation.errors.length) return fail(new Error(validation.errors.join(' ')));
        const result = await client.createEvents({
          appId: args.app_id,
          versionId: args.version_id,
          events: expanded.events,
          existingEvents: summary.events,
        });
        return ok({
          ...result,
          lifecycles: args.lifecycles.length,
          warnings: [...new Set([...expanded.warnings, ...validation.warnings])],
        });
      } catch (error) {
        return fail(error);
      }
    },
  };
}

function idByName(items: Array<{ id: string; name?: string | null }>): (ref: string) => string {
  const ids = new Set(items.map((item) => item.id));
  const byName = new Map<string, string[]>();
  for (const item of items) if (item.name) byName.set(item.name, [...(byName.get(item.name) ?? []), item.id]);
  return (ref) => (ids.has(ref) ? ref : byName.get(ref)?.length === 1 ? byName.get(ref)![0]! : ref);
}
