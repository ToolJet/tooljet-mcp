import type { AppSummary } from './tooljetClient.js';

export type AppSummarySection = 'pages' | 'queries' | 'events';
export type AppSummaryDetail = 'structure' | 'full';

export interface AppSummarySelection {
  /** Defaults to all sections. Pass [] to return only app metadata. */
  sections?: AppSummarySection[];
  /** `structure` omits component values/query options/event payloads unless explicitly selected. */
  detail?: AppSummaryDetail;
  includeComponents?: boolean;
  pageIds?: string[];
  pageNames?: string[];
  pageHandles?: string[];
  componentIds?: string[];
  componentNames?: string[];
  componentTypes?: string[];
  queryIds?: string[];
  queryNames?: string[];
  queryKinds?: string[];
  eventIds?: string[];
  eventSourceIds?: string[];
  /** Exact top-level or dotted paths to return, e.g. `properties.data.value`. */
  appFields?: string[];
  pageFields?: string[];
  componentFields?: string[];
  queryFields?: string[];
  eventFields?: string[];
}

const APP_FIELDS = ['app_id', 'name', 'version_id', 'home_page_id', 'editor_frozen', 'environment', 'component_library', 'component_libraries'] as const;
const PAGE_FIELDS = ['id', 'name', 'handle', 'icon', 'hidden', 'index', 'is_page_group', 'page_group_id'] as const;
const COMPONENT_FIELDS = [
  'id',
  'name',
  'type',
  'layouts',
  'properties',
  'styles',
  'validation',
  'others',
  'parent',
] as const;
const QUERY_FIELDS = ['id', 'name', 'kind', 'data_source_id', 'options'] as const;
const EVENT_FIELDS = ['id', 'name', 'sourceId', 'target', 'event'] as const;

// Desktop geometry only: the mobile copy duplicates it for every component and the updatedAt stamps are
// noise, and together they pushed a 19-component page past the checkpoint budget of an agent host.
const STRUCTURE_COMPONENT_FIELDS = ['id', 'name', 'type', 'layouts.desktop', 'parent'];
const STRUCTURE_QUERY_FIELDS = ['id', 'name', 'kind', 'data_source_id'];
const STRUCTURE_EVENT_FIELDS = ['id', 'name', 'sourceId', 'target'];
const UNSAFE_PATH_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);

function validatePaths(paths: string[], roots: readonly string[], label: string): void {
  const allowedRoots = new Set(roots);
  for (const path of paths) {
    const segments = path.split('.');
    if (!path || segments.some((segment) => !segment || UNSAFE_PATH_SEGMENTS.has(segment))) {
      throw new Error(`${label} contains an invalid path: "${path}".`);
    }
    if (!allowedRoots.has(segments[0]!)) {
      throw new Error(
        `${label} path "${path}" must start with one of: ${roots.join(', ')}.`
      );
    }
  }
}

function readPath(source: Record<string, unknown>, segments: string[]): { found: boolean; value?: unknown } {
  let cursor: unknown = source;
  for (const segment of segments) {
    if (
      cursor === null ||
      typeof cursor !== 'object' ||
      !Object.prototype.hasOwnProperty.call(cursor, segment)
    ) {
      return { found: false };
    }
    cursor = (cursor as Record<string, unknown>)[segment];
  }
  return { found: true, value: cursor };
}

function writePath(target: Record<string, unknown>, segments: string[], value: unknown): void {
  let cursor = target;
  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = segments[index]!;
    const child = cursor[segment];
    if (child === null || typeof child !== 'object' || Array.isArray(child)) {
      cursor[segment] = {};
    }
    cursor = cursor[segment] as Record<string, unknown>;
  }
  cursor[segments.at(-1)!] = value;
}

function pickPaths(source: Record<string, unknown>, paths: string[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const path of paths) {
    const segments = path.split('.');
    const selected = readPath(source, segments);
    if (selected.found) writePath(result, segments, selected.value);
  }
  return result;
}

function stripLayoutTimestamps(component: Record<string, unknown>): void {
  const layouts = component.layouts;
  if (!layouts || typeof layouts !== 'object') return;
  for (const rect of Object.values(layouts as Record<string, unknown>)) {
    if (rect && typeof rect === 'object') delete (rect as Record<string, unknown>).updatedAt;
  }
}

function matches(value: unknown, accepted?: string[]): boolean {
  return !accepted?.length || (typeof value === 'string' && accepted.includes(value));
}

/**
 * Return a bounded, caller-selected projection of the compact app summary.
 * The client still fetches the app once; this function controls what enters the MCP response/context.
 */
export function selectAppSummary(
  summary: AppSummary,
  selection: AppSummarySelection = {}
): Record<string, unknown> {
  const detail = selection.detail ?? 'structure';
  const sections = new Set(selection.sections ?? ['pages', 'queries', 'events']);
  const appFields = selection.appFields ?? [...APP_FIELDS];
  const pageFields = selection.pageFields ?? [...PAGE_FIELDS];
  // "layout" is the singular a model writes for the "layouts" root (overnight n1 lost a call to it).
  const componentFields =
    selection.componentFields?.map((path) => path.replace(/^layout(?=\.|$)/, 'layouts')) ??
    (detail === 'full' ? [...COMPONENT_FIELDS] : STRUCTURE_COMPONENT_FIELDS);
  const queryFields =
    selection.queryFields ?? (detail === 'full' ? [...QUERY_FIELDS] : STRUCTURE_QUERY_FIELDS);
  // The names a model writes for an event's fields: the trigger is its name, the source type its target, the action
  // its event (agent builds lost calls to "trigger", "sourceType" and "source_type", 2026-10-05).
  const EVENT_ALIASES: Record<string, string> = { trigger: 'name', eventName: 'name', event_name: 'name', sourceType: 'target',
    source_type: 'target', source_id: 'sourceId', action: 'event', actionId: 'event.actionId', action_id: 'event.actionId' };
  const eventFields =
    (selection.eventFields ? [...new Set(selection.eventFields.map((path) => {
      const [root, ...rest] = path.split('.');
      const mapped = EVENT_ALIASES[root!];
      return mapped ? [mapped, ...rest].join('.') : path;
    }))] : undefined) ?? (detail === 'full' ? [...EVENT_FIELDS] : STRUCTURE_EVENT_FIELDS);

  validatePaths(appFields, APP_FIELDS, 'app_fields');
  validatePaths(pageFields, PAGE_FIELDS, 'page_fields');
  validatePaths(componentFields, COMPONENT_FIELDS, 'component_fields');
  validatePaths(queryFields, QUERY_FIELDS, 'query_fields');
  validatePaths(eventFields, EVENT_FIELDS, 'event_fields');

  const result = pickPaths(summary as unknown as Record<string, unknown>, appFields);

  if (sections.has('pages')) {
    result.pages = summary.pages
      .filter(
        (page) =>
          matches(page.id, selection.pageIds) &&
          matches(page.name, selection.pageNames) &&
          matches(page.handle, selection.pageHandles)
      )
      .map((page) => {
        const selectedPage = pickPaths(page as unknown as Record<string, unknown>, pageFields);
        if (selection.includeComponents !== false) {
          selectedPage.components = page.components
            .filter(
              (component) =>
                matches(component.id, selection.componentIds) &&
                matches(component.name, selection.componentNames) &&
                matches(component.type, selection.componentTypes)
            )
            .map((component) => {
              const picked = pickPaths(component as unknown as Record<string, unknown>, componentFields);
              if (detail === 'structure' && !selection.componentFields) stripLayoutTimestamps(picked);
              return picked;
            });
        }
        return selectedPage;
      });
  }

  if (sections.has('queries')) {
    result.queries = summary.queries
      .filter(
        (query) =>
          matches(query.id, selection.queryIds) &&
          matches(query.name, selection.queryNames) &&
          matches(query.kind, selection.queryKinds)
      )
      .map((query) => pickPaths(query as unknown as Record<string, unknown>, queryFields));
  }

  if (sections.has('events')) {
    result.events = summary.events
      .filter(
        (event) =>
          matches(event.id, selection.eventIds) &&
          matches(event.sourceId, selection.eventSourceIds)
      )
      .map((event) => pickPaths(event as unknown as Record<string, unknown>, eventFields));
  }

  return result;
}
