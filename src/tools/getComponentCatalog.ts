import { componentLibraryChoices } from '../componentLibrary.js';
import { mapKeyRefusal } from '../mapKeyGuard.js';
import { z } from 'zod';
import type { ToolJetClient } from '../tooljetClient.js';
import type { ComponentSchema } from '../catalog.js';
import { getCatalog, getComponentSchema, getLegacyComponentReplacement, internalComponentTypeNote } from '../catalog.js';
import { ok, fail, type ToolDef } from './types.js';

const CATALOG_SECTIONS = [
  'overview',
  'properties',
  'styles',
  'events',
  'actions',
  'exposedVariables',
  'defaultChildren',
  'renderingHints',
  'authoringHints',
] as const;

type CatalogSection = (typeof CATALOG_SECTIONS)[number];
type CatalogDetail = 'compact' | 'full';

// Typed catalog reads are often the largest fresh MCP result in an agent turn. Keep the
// default useful for authoring while leaving secondary style/exposed/default-child branches
// available through an explicit sections request.
const DEFAULT_TYPED_SECTIONS: CatalogSection[] = [
  'overview',
  'properties',
  'events',
  'actions',
];

interface CatalogArgs {
  list_libraries?: boolean;
  type?: string;
  types?: string[];
  requests?: Array<{
    type: string;
    detail?: CatalogDetail;
    sections?: CatalogSection[];
    property_keys?: string[];
    style_keys?: string[];
  }>;
  detail?: CatalogDetail;
  sections?: CatalogSection[];
  property_keys?: string[];
  style_keys?: string[];
}

const CATALOG_TYPE_ALIASES = new Map([
  ['gridview', {
    type: 'Listview',
    note: 'ToolJet grid view is Listview with mode:"grid" (properties.mode.value); use type:"Listview" when creating it.',
  }],
]);

function resolveCatalogType(requestedType: string): {
  type: string;
  alias?: { requested_type: string; note: string };
} {
  const alias = CATALOG_TYPE_ALIASES.get(requestedType.replace(/[\s_-]+/g, '').toLowerCase());
  if (alias) return { type: alias.type, alias: { requested_type: requestedType, note: alias.note } };
  if (getComponentSchema(requestedType)) return { type: requestedType };
  // A name that differs only in case, or lacks the current widget's version suffix ("Dropdown" for DropdownV2).
  const wanted = requestedType.replace(/[\s_-]+/g, '').toLowerCase();
  const types = getCatalog().map((entry) => entry.type);
  const near = types.find((type) => type.toLowerCase() === wanted) ?? types.find((type) => type.toLowerCase().replace(/v\d+$/, '') === wanted);
  return near
    ? { type: near, alias: { requested_type: requestedType, note: `There is no "${requestedType}"; this is ${near}. Use type "${near}".` } }
    : { type: requestedType };
}

/** Names models reach for from shadcn/ui and other kits, mapped to the pack's types (or how to compose them). */
const PACK_CONCEPTS: Array<[RegExp, string[]]> = [
  [/table|grid|datatable/i, ['ShadTable']],
  [/metric|stat|kpi/i, ['ShadStat', 'ShadSparkline', 'ShadSummaryStrip']],
  [/summary|figures|totals|strip|headline/i, ['ShadSummaryStrip']],
  [/recent|activity|feed|records?|orders|people|contacts|inbox/i, ['ShadRecordList']],
  [/card|panel|surface/i, ['FlexContainer (cardStyle "shadcnCard")', 'ShadCardGrid']],
  [/gallery|tiles?|catalog|products?|cards|grid/i, ['ShadCardGrid']],
  [/hero|header|masthead|jumbotron|cover|welcome/i, ['ShadHero']],
  [/modal|dialog|sheet|drawer/i, ['ShadDialog']],
  [/dropdown|menu/i, ['ShadDropdownMenu', 'ShadSelect', 'ShadCombobox']],
  [/list/i, ['ShadListView', 'ShadRecordList', 'ShadKeyValue']],
  [/chat|message|assistant|conversation|copilot|bot|thread/i, ['ShadChat']],
  [/question|survey|quiz|onboarding|intake|wizard|poll|triage|form/i, ['ShadQuestionnaire']],
  [/chart|graph/i, ['ShadBarChart', 'ShadLineChart', 'ShadAreaChart', 'ShadPieChart', 'ShadComboChart', 'ShadScatterChart', 'ShadFunnelChart', 'ShadHeatmapChart']],
  [/funnel|conversion/i, ['ShadFunnelChart']],
  [/scatter|bubble|correlation/i, ['ShadScatterChart']],
  [/heat|matrix|grid|calendar/i, ['ShadHeatmapChart']],
  [/board|kanban|pipeline|stage|trello|dispatch|grouped by/i, ['ShadKanban']],
  [/combo|composed|mixed|dual/i, ['ShadComboChart']],
  [/label|title|typography/i, ['ShadHeading', 'ShadText']],
  [/date/i, ['ShadDatePicker', 'ShadDateTimePicker', 'ShadCalendar']],
  [/toast|notification|banner/i, ['ShadAlert']],
  [/divider/i, ['ShadSeparator']],
  [/schedule|scheduler|booking|reservation|roster|rota|shift|on.?call|resource|timeline.?view|gantt|availability|rooms?/i, ['ShadSchedule']],
  [/progress|goal|budget|quota|target|onboarding|checklist|capacity|completion/i, ['ShadProgressList', 'ShadProgress']],
  [/map|geo|location|pins?$|markers?|route|locator|spatial|leaflet|places|zones?$|territor|geofence|dispatch|fleet/i, ['ShadMap']],
];
function packSuggestions(requestedType: string): string[] {
  if (!/^Shad[A-Z]/.test(requestedType)) return [];
  const rest = requestedType.slice(4);
  return [...new Set(PACK_CONCEPTS.filter(([pattern]) => pattern.test(rest)).flatMap(([, types]) => types))];
}

/** Catalog types whose name shares a word with an unknown one, for the error that names it. */
function nearbyTypes(requestedType: string): string[] {
  const words = requestedType.split(/(?=[A-Z])|[\s_-]+/).map((word) => word.toLowerCase()).filter((word) => word.length >= 4);
  return getCatalog().map((entry) => entry.type).filter((type) => words.some((word) => type.toLowerCase().includes(word))).slice(0, 6);
}

function selectEntries(
  entries: ComponentSchema['properties'],
  keys: string[] | undefined,
  detail: CatalogDetail
): ComponentSchema['properties'] {
  const selected = keys?.length
    ? entries.filter((entry) => keys.includes(entry.key))
    : entries;
  if (detail === 'full' || keys?.length) return selected;
  return selected.map(({ key, valueType, valueTypes, allowedValues, requires, mutuallyExclusiveWith, themeTokens }) => ({
    key,
    ...(themeTokens ? { themeTokens } : {}),
    ...(valueType !== undefined ? { valueType } : {}),
    ...(valueTypes !== undefined ? { valueTypes } : {}),
    ...(allowedValues !== undefined ? { allowedValues } : {}),
    ...(requires !== undefined ? { requires } : {}),
    ...(mutuallyExclusiveWith !== undefined ? { mutuallyExclusiveWith } : {}),
  }));
}

function selectSchema(schema: ComponentSchema, args: CatalogArgs): Record<string, unknown> {
  const detail = args.detail ?? 'compact';
  const sections = new Set(args.sections ?? DEFAULT_TYPED_SECTIONS);
  const result: Record<string, unknown> = { type: schema.type };
  if (sections.has('overview')) {
    if (schema.name !== undefined) result.name = schema.name;
    if (schema.description !== undefined) result.description = schema.description;
    if (schema.defaultSize !== undefined) result.defaultSize = schema.defaultSize;
  }
  if (sections.has('properties')) {
    result.properties = selectEntries(schema.properties, args.property_keys, detail);
  }
  if (sections.has('styles')) {
    result.styles = selectEntries(schema.styles, args.style_keys, detail);
  }
  if (sections.has('events') && schema.events !== undefined) result.events = schema.events;
  if (sections.has('actions') && schema.actions !== undefined) result.actions = schema.actions;
  if (sections.has('exposedVariables') && schema.exposedVariables !== undefined) {
    result.exposedVariables = schema.exposedVariables;
  }
  if (sections.has('defaultChildren') && schema.defaultChildren !== undefined) {
    result.defaultChildren = schema.defaultChildren;
  }
  if (sections.has('renderingHints') && schema.renderingHints !== undefined) {
    result.renderingHints = schema.renderingHints;
  }
  if (sections.has('authoringHints') && schema.authoringHints !== undefined) {
    result.authoringHints = schema.authoringHints;
  }
  return result;
}

function legacyNotice(type: string): Record<string, unknown> {
  const replacement = getLegacyComponentReplacement(type);
  return replacement
    ? {
        deprecated: true,
        replacement,
        deprecation_note:
          `"${type}" remains available only for inspecting or repairing existing apps. ` +
          `Use "${replacement}" for new components.`,
      }
    : {};
}

/** What this instance cannot render for a component type: a Map without the instance's Google Maps key shows a Google
 *  error, and two builds learnt that only when the write refused a page already written (2026-10-05). */
async function instanceNote(client: ToolJetClient, type: string): Promise<Record<string, string>> {
  const refusal = type === 'Map' ? await mapKeyRefusal(client, ['Map']) : undefined;
  return refusal ? { instance_note: refusal } : {};
}

export function getComponentCatalogTool(client: ToolJetClient): ToolDef {
  return {
    name: 'get_component_catalog',
    title: 'Get Component Catalog',
    // Served from the bundled catalog in data/; never reaches the ToolJet instance.
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
    },
    description:
      'Discover ToolJet components. With no type(s), returns the lightweight palette. Use type for one ' +
      'component or types for a batch needed in the current page/phase. Typed reads default to detail:"compact" ' +
      'and the overview/properties/events/actions sections; compact ' +
      'property/style lists omit labels and defaults. Use detail:"full" or exact property_keys/style_keys only when ' +
      'those values are needed. Request renderingHints/authoringHints for layout-sensitive or nested components. ' +
      'Use requests when different types need different sections/keys in one call; top-level ' +
      'detail/sections/keys apply as defaults to every requested type, and the type/types/requests ' +
      'selectors may be combined. ' +
      'sections selects only overview, ' +
      'properties, styles, events, actions, exposedVariables, defaultChildren, renderingHints, and/or authoringHints; ' +
      'property_keys/style_keys narrow those arrays further. A batch returns {components,unknown_types}. ' +
      'GridView is a lookup alias for Listview mode:"grid"; component writes must still use type:"Listview". ' +
      'authoringHints covers nested contracts such as ModalV2 native slots, Table row-action Button columns, and Form JSON-schema field types. Fetch complex/unfamiliar ' +
      'contracts once and reuse them; never guess property/event/action ids.',
    inputSchema: {
      list_libraries: z.boolean().optional().describe("List available shipped packs and published workspace libraries with their exact picker values and catalog prefixes."),
      type: z.string().optional(),
      types: z.array(z.string()).min(1).max(25).optional(),
      requests: z.array(z.object({
        type: z.string(),
        detail: z.enum(['compact', 'full']).optional(),
        sections: z.array(z.enum(CATALOG_SECTIONS)).min(1).optional(),
        property_keys: z.array(z.string()).min(1).optional(),
        style_keys: z.array(z.string()).min(1).optional(),
      })).min(1).max(25).optional(),
      detail: z.enum(['compact', 'full']).optional(),
      sections: z.array(z.enum(CATALOG_SECTIONS)).min(1).optional(),
      property_keys: z.array(z.string()).min(1).optional(),
      style_keys: z.array(z.string()).min(1).optional(),
    },
    async handler(args: CatalogArgs) {
      try {
        if (args?.list_libraries) return ok({ component_libraries: componentLibraryChoices() });
        const singleType = args?.type;
        const typesList = args?.types ?? [];
        const batch = args?.requests ?? [];
        const hasSelector = !!singleType || typesList.length > 0 || batch.length > 0;

        if (!hasSelector) {
          if (args.detail || args.sections || args.property_keys || args.style_keys) {
            return fail(new Error('Catalog detail/sections/key filters require `type`, `types`, or `requests`.'));
          }
          return ok(getCatalog());
        }

        // Back-compat: a lone `type` returns a single flat schema object.
        if (singleType && typesList.length === 0 && batch.length === 0) {
          const internal = internalComponentTypeNote(singleType);
          if (internal) return fail(new Error(`"${singleType}" ${internal}`));
          const resolved = resolveCatalogType(singleType);
          const schema = getComponentSchema(resolved.type);
          if (!schema) {
            const near = nearbyTypes(singleType);
            const suggested = [...new Set([...packSuggestions(singleType), ...near])].slice(0, 6);
            // A guessed pack name (ShadCard, even ShadZZZ to fish for a list) gets the pack's whole type list, as a
            // batch request does: a build that never saw ShadFunnelChart wrote its funnel as a line of text.
            const packTypes = /^Shad[A-Z]/.test(singleType)
              ? getCatalog().map((entry) => entry.type).filter((type) => /^Shad[A-Z]/.test(type))
              : [];
            return ok({
              error: `Unknown component type "${singleType}". Call with no argument to list valid types.`,
              ...(suggested.length ? { did_you_mean: suggested } : {}),
              ...(packTypes.length ? { pack_types: packTypes } : {}),
            });
          }
          return ok({
            ...selectSchema(schema, args),
            ...legacyNotice(schema.type),
            ...(resolved.alias ? { alias: resolved.alias } : {}),
            ...(await instanceNote(client, schema.type)),
          });
        }

        // Otherwise coalesce type + types + requests into one deduped batch. Top-level
        // detail/sections/key filters are defaults; per-request fields win. Callers may pass
        // any combination of the three selectors — some models fill several redundantly.
        type NormReq = NonNullable<CatalogArgs['requests']>[number];
        const withDefaults = (type: string, over?: Partial<NormReq>): NormReq => ({
          type,
          detail: over?.detail ?? args.detail,
          sections: over?.sections ?? args.sections,
          property_keys: over?.property_keys ?? args.property_keys,
          style_keys: over?.style_keys ?? args.style_keys,
        });
        const ordered: NormReq[] = [
          ...batch.map((r) => withDefaults(r.type, r)),
          ...typesList.map((t) => withDefaults(t)),
          ...(singleType ? [withDefaults(singleType)] : []),
        ];

        const components: Record<string, unknown>[] = [];
        const unknownTypes: string[] = [];
        const componentByResolvedType = new Map<string, Record<string, unknown>>();
        const seenUnknown = new Set<string>();
        for (const request of ordered) {
          if (!request.type) continue;
          const resolved = resolveCatalogType(request.type);
          // An internal type is not authorable: listed with the unknown ones, not served as a component to write.
          const schema = internalComponentTypeNote(request.type) ? null : getComponentSchema(resolved.type);
          if (!schema) {
            if (!seenUnknown.has(request.type)) {
              seenUnknown.add(request.type);
              unknownTypes.push(request.type);
            }
            continue;
          }
          // Dedupe by resolved type so redundant selectors/aliases don't yield duplicate schemas,
          // but retain every alias the caller used so the response still explains the resolution.
          const existing = componentByResolvedType.get(resolved.type);
          if (existing) {
            if (resolved.alias) {
              const requestedAliases = Array.isArray(existing.requested_aliases)
                ? existing.requested_aliases as string[]
                : [];
              if (!requestedAliases.includes(request.type)) {
                existing.requested_aliases = [...requestedAliases, request.type];
              }
            }
            continue;
          }
          const component = {
            ...selectSchema(schema, request),
            ...legacyNotice(schema.type),
            ...(resolved.alias ? { alias: resolved.alias } : {}),
            ...(resolved.alias ? { requested_aliases: [request.type] } : {}),
            ...(await instanceNote(client, schema.type)),
          };
          components.push(component);
          componentByResolvedType.set(resolved.type, component);
        }
        const suggestions = Object.fromEntries(
          unknownTypes
            .map((type) => [type, [...new Set([...packSuggestions(type), ...nearbyTypes(type)])].slice(0, 6)] as const)
            .filter(([, near]) => near.length)
        );
        const guessedPack = unknownTypes.some((type) => /^Shad[A-Z]/.test(type));
        return ok({
          components,
          unknown_types: unknownTypes,
          ...(Object.keys(suggestions).length ? { suggestions } : {}),
          ...(guessedPack
            ? { pack_types: getCatalog().map((entry) => entry.type).filter((type) => /^Shad[A-Z]/.test(type)) }
            : {}),
        });
      } catch (err) {
        return fail(err);
      }
    },
  };
}
