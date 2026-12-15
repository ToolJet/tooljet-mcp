import { checkQueryScripts } from '../codeAppQueryScripts.js';
import { z } from 'zod';
import type { ToolJetClient } from '../tooljetClient.js';
import { prepareQueryOptionsForWrite } from '../queryPersistence.js';
import { ok, fail, type ToolDef } from './types.js';
import { inspectUpdateCompatibility } from '../tableQueryCompatibility.js';
import { normalizePlanBindingAliases } from '../planBindingAliases.js';
import { browserUserBindings, browserUserMessage, isCodeModeApp } from '../serverUserBindings.js';
import { queryPlacementWarnings, resolveQueryFolderIds } from './queryFolders.js';

const queryShape = {
  client_ref: z.string().optional(),
  datasource_id: z.string(),
  name: z.string(),
  options: z.record(z.string(), z.any()),
  kind: z.string().optional(),
  folder_id: z.string().optional().describe(
    'An existing query folder (id or exact name, from list_query_folders or create_query_folders) to save the query in, ' +
      'at its top. Needs ToolJet 3.20.146-lts or 3.21.23-beta or later and a draft version that is not released ' +
      '(checked with one read); omit to save it at the top level.'
  ),
};
const QUERY_KEYS = new Set(Object.keys(queryShape));
// A folder under another key would be dropped like any unknown key, saving the query outside its folder unasked.
const MISSPELT_FOLDER = ['folderId', 'folder', 'folder_name', 'folderName', 'query_folder_id', 'queryFolderId', 'parent_id', 'parentId'];

// Unknown keys are still ignored as before; only a misspelt folder key is refused.
const querySchema = z.looseObject(queryShape)
  .superRefine((query, ctx) => {
    for (const key of MISSPELT_FOLDER) {
      if (key in query) {
        ctx.addIssue({ code: 'custom', path: [key], message: `"${key}" is not a query field: pass the query folder as folder_id. No query was written.` });
      }
    }
  })
  .transform((query) => Object.fromEntries(Object.entries(query).filter(([key]) => QUERY_KEYS.has(key))) as {
    client_ref?: string; datasource_id: string; name: string; options: Record<string, unknown>; kind?: string; folder_id?: string;
  });

export function addQueriesTool(client: ToolJetClient): ToolDef {
  return {
    name: 'add_queries',
    title: 'Add Queries',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false,
    },
    description:
      'Save query definitions in the ToolJet app editor; this is an authoring operation. It never executes the ' +
      'SQL, code, API requests, or datasource operations described by options. Options are stored configuration ' +
      'for later app use, not commands invoked during this call. ' +
      "Create MANY queries in a single call (all share version_id). Prefer this over repeated add_query " +
      'when building an app. Each query names its own datasource_id and options. Call get_datasource_query_schema ' +
      'for the operations you use before constructing those options. The batch resolves datasource kinds once, ' +
      'contract-validates every query before any writes, and returns {queries,warnings,validation}. ToolJet has no query bulk ' +
      'transaction: a rare partial failure names every persisted query; do not retry the whole batch. ' +
      'Creates are serialized per version within this MCP client. Optional client_ref aliases declared in this batch ' +
      'are resolved in its query bindings/RunJS when unambiguous; existing runtime names take precedence. ' +
      'Pass app_id for a Code mode app: its queries must read the signed-in user as {{globals.server.currentUser.*}} ' +
      '(resolved on the server), and {{globals.currentUser.*}} (resolved in the browser) is refused. ' +
      'Optional folder_id per query (or one folder_id for the whole batch) saves it inside an existing query folder; ' +
      'an unknown folder fails before any write, and the placement is read back (a miss is a warning).',
    inputSchema: {
      version_id: z.string(),
      app_id: z.string().optional().describe("the owning app; use with script queries or transformations on a pinned version"),
      folder_id: z.string().optional().describe('A query folder for every query that does not name its own folder_id.'),
      queries: z
        .array(querySchema)
        .min(1),
    },
    async handler(args: {
      version_id: string;
      app_id?: string;
      folder_id?: string;
      queries: Array<{ client_ref?: string; datasource_id: string; name: string; options: Record<string, unknown>; kind?: string; folder_id?: string }>;
    }) {
      try {
        await refuseBrowserUser(client, args.app_id, args.queries);
        const datasources = await client.listDatasources(args.version_id);
        const datasourceById = new Map(datasources.map((datasource) => [datasource.id, datasource]));
        const warnings: string[] = [];
        const queries = structuredClone(args.queries);
        if (queries.some(query => query.client_ref && query.client_ref !== query.name)) {
          // Never assume the namespace is empty if the read fails; preserve existing names.
          try {
            const existing = await client.getQueries(args.version_id);
            warnings.push(...normalizePlanBindingAliases({ queries }, { pages: [], queries: existing },
              new Map(datasources.map(ds => [ds.id, ds.kind]))));
          } catch {
            warnings.push('Batch query aliases were not normalized because existing query names could not be read. Use exact runtime names.');
          }
        }
        const validations: Array<{ name: string; kind: string; operation?: string; schema_found: boolean }> = [];
        const resolved = queries.map((query) => {
          const datasource = datasourceById.get(query.datasource_id);
          if (!datasource) {
            throw new Error(`Query "${query.name}": datasource "${query.datasource_id}" is not available on version "${args.version_id}".`);
          }
          // The shared write preparation (toggles, the kind's normalization, its contract), for every query before any write.
          const prepared = prepareQueryOptionsForWrite(datasource.kind, query.options, `Query "${query.name}"`);
          if (prepared.errors.length) throw new Error(prepared.errors.join(' '));
          warnings.push(...prepared.warnings);
          const { options } = prepared;
          const validation = prepared.validation!;
          if (query.kind && query.kind !== datasource.kind) {
            warnings.push(
              `Query "${query.name}": caller kind "${query.kind}" was ignored; datasource kind is "${datasource.kind}".`
            );
          }
          validations.push({
            name: query.name,
            kind: datasource.kind,
            operation: validation.operation,
            schema_found: validation.schemaFound,
          });
          return { query: { ...query, options }, kind: datasource.kind };
        });
        const errors = await checkQueryScripts(client, args.version_id, args.app_id,
          resolved.map(({ query, kind }) => ({ name: query.name, options: query.options, kind })));
        if (errors.length) return fail(new Error(errors.join(' ')));
        warnings.push(...await inspectUpdateCompatibility(client, resolved.map(({ query, kind }) => ({
          name: query.name, kind, options: query.options,
        }))));
        // Only read when a query names a folder, so a call without folder_id is unchanged on every ToolJet.
        const folderIds = await resolveQueryFolderIds(client, { versionId: args.version_id, appId: args.app_id },
          resolved.map(({ query }) => query.folder_id), args.folder_id);
        const placing = folderIds.some(Boolean);
        // Each saved query by its place in the batch (names can repeat or come back changed).
        const placed: Array<{ query_id: string; name: string; folder_id: string }> = [];
        let result;
        try {
          result = await client.createQueries({
            versionId: args.version_id,
            queries: resolved.map(({ query, kind }, index) => ({
              dataSourceId: query.datasource_id,
              name: query.name,
              options: query.options,
              kind,
              ...(folderIds[index] ? { folderId: folderIds[index] } : {}),
            })),
            ...(placing ? {
              onCreated: (index: number, query: { query_id: string; name: string }) => {
                if (folderIds[index]) placed.push({ query_id: query.query_id, name: query.name, folder_id: folderIds[index]! });
              },
            } : {}),
          });
        } catch (error) {
          // The queries saved before the failure: say whether they are in their folders too.
          if (placed.length && error instanceof Error) {
            const unplaced = await queryPlacementWarnings(client, args.version_id, placed);
            if (unplaced.length) error.message += ` Placement: ${unplaced.join(' ')}`;
          }
          throw error;
        }
        if (placing) warnings.push(...await queryPlacementWarnings(client, args.version_id, placed));
        return ok({ queries: result, warnings, validation: validations });
      } catch (err) {
        return fail(err);
      }
    },
  };
}

/**
 * A Code mode app's queries read the signed-in user on the server. Looked up only when a query reads
 * {{globals.currentUser.*}} and the app is named, so a Visual app's writes are unchanged.
 */
export async function refuseBrowserUser(
  client: Pick<ToolJetClient, 'getApp'>,
  appId: string | undefined,
  queries: Array<{ name: string; options: Record<string, unknown> }>
): Promise<void> {
  const found = queries.map((query) => ({ name: query.name, paths: browserUserBindings(query.options) }))
    .filter((query) => query.paths.length);
  if (!found.length || !appId) return;
  if (!isCodeModeApp(await client.getApp(appId))) return;
  throw new Error(
    found.map((query) => browserUserMessage(query.name, query.paths)).join(' ') + ' Nothing was written.'
  );
}
