import { checkQueryScripts, enablesTransformation } from '../codeAppQueryScripts.js';
import { z } from 'zod';
import { PartialWriteError, type AppSummary, type ToolJetClient } from '../tooljetClient.js';
import { prepareQueryOptionsForWrite } from '../queryPersistence.js';
import { ok, fail, type ToolDef } from './types.js';
import { resolveRef } from '../refResolution.js';
import { inspectUpdateCompatibility } from '../tableQueryCompatibility.js';
import { refuseBrowserUser } from './addQueries.js';
import { readVersionForWrite } from '../versionBranch.js';

export function updateQueryTool(client: ToolJetClient): ToolDef {
  return {
    name: 'update_query',
    title: 'Update Query',
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    },
    description:
      'Edit a stored query definition in the ToolJet app editor. Does not execute its SQL, code, API request, ' +
      'or datasource operation; options are saved configuration for later app use. ' +
      'Change an existing query in place. `options` REPLACES the stored options wholesale — send the ' +
      'FULL options object, not a partial. Pass app_id so the existing query kind is resolved and options are ' +
      'validated. To repoint a query, also pass datasource_id; validation happens before the datasource changes, ' +
      'and MCP attempts to roll back the source if the subsequent option update fails. The query toggles (runOnPageLoad, ' +
      'runOnDependencyChange, requestConfirmation, showSuccessNotification) must be true or false on every call. ' +
      'In a Code mode app (pass app_id), {{globals.currentUser.*}} in options is refused: use {{globals.server.currentUser.*}}.',
    inputSchema: {
      query_id: z.string().optional().describe('the query id, or its name; with only name given, name picks the query'),
      version_id: z.string(),
      app_id: z.string().optional().describe("The owning app for script queries or transformations on a pinned version"),
      datasource_id: z.string().optional(),
      kind: z.string().optional(),
      options: z.record(z.string(), z.any()),
      name: z.string().optional(),
    },
    async handler(input: {
      query_id?: string;
      version_id: string;
      app_id?: string;
      datasource_id?: string;
      kind?: string;
      options: Record<string, unknown>;
      name?: string;
    }) {
      try {
        // name without query_id picks the query (cy-grants rg3 called update_query with name only and lost a turn to
        // "expected string, received undefined at query_id"); name beside query_id stays a rename.
        if (!input.query_id && !input.name) return fail(new Error('update_query needs query_id (the query id or name).'));
        let args = { ...input, query_id: (input.query_id ?? input.name)!, name: input.query_id ? input.name : undefined };
        if (args.datasource_id && !args.app_id) {
          return fail(new Error('Changing datasource_id requires app_id so MCP can validate and roll back safely.'));
        }
        const resolutionWarnings: string[] = [];
        let summary: AppSummary | undefined;
        let stored: AppSummary['queries'][number] | undefined;
        let currentDatasourceId: string | undefined;
        let originalDatasourceAvailable = false;
        let kind = args.kind;
        // Whether kind came from the saved query or the new datasource rather than only from the caller.
        let kindVerified = false;
        if (args.app_id || !input.query_id) {
          if (args.app_id) summary = await readVersionForWrite(client, args.app_id, args.version_id);
          const queries = summary?.queries ?? await client.getQueries(args.version_id);
          // Accept a query NAME as query_id: the name is the handle the model authored and what every
          // binding uses ({{queries.createVehicle.data}}). Matching on id alone produced a FALSE
          // "was not found" for a query that plainly exists — observed live, where the model then tried
          // to CREATE a duplicate and the next lint answered "App already has a query named X",
          // flatly contradicting the error it had just been given. See src/refResolution.ts.
          const scope = args.app_id ? `in app "${args.app_id}"` : `in version "${args.version_id}"`;
          const resolution = resolveRef(queries, args.query_id, 'Query', scope);
          if (!resolution.ok) return fail(new Error(resolution.error));
          if (resolution.warning) resolutionWarnings.push(resolution.warning);
          const query = resolution.target;
          stored = query;
          args = { ...args, query_id: query.id };
          currentDatasourceId = query.data_source_id;
          kindVerified = !!query.kind;
          kind = query.kind ?? kind;
        }
        if (args.datasource_id) {
          if (!currentDatasourceId) {
            return fail(
              new Error(`Query "${args.query_id}" has no current datasource id in the app summary; refusing an unrollbackable repoint.`)
            );
          }
          const inventory = await client.listDatasources(args.version_id);
          originalDatasourceAvailable = inventory.some(item => item.id === currentDatasourceId);
          const datasource = inventory.find(item => item.id === args.datasource_id);
          if (!datasource) {
            return fail(new Error(`Datasource "${args.datasource_id}" is not available on version "${args.version_id}".`));
          }
          kind = datasource.kind;
          kindVerified = true;
        }

        await refuseBrowserUser(client, args.app_id, [{ name: args.name ?? input.query_id ?? args.query_id, options: args.options }]);

        // The shared write preparation. Its toggle rules hold with or without a kind; the kind's normalization and
        // contract only when this call can resolve it (a bare query_id + version_id update cannot).
        const prepared = prepareQueryOptionsForWrite(kind, args.options, undefined, { kindVerified });
        if (prepared.errors.length) return fail(new Error(prepared.errors.join(' ')));
        const warnings: string[] = [...resolutionWarnings, ...prepared.warnings];
        const { options, validation } = prepared;
        if (!kind) warnings.push('Query options were not contract-validated; pass app_id or kind on update_query.');

        if (!stored && enablesTransformation(options)) stored = await client.getQuery(args.query_id, args.version_id);
        const errors = await checkQueryScripts(client, args.version_id, args.app_id, [{
          name: args.name ?? stored?.name ?? args.query_id, kind: args.datasource_id ? kind : undefined,
          dataSourceId: args.datasource_id, options, stored,
        }], summary);
        if (errors.length) return fail(new Error(errors.join(' ')));
        warnings.push(...await inspectUpdateCompatibility(client, [{ name: args.name ?? args.query_id, kind, options }]));
        if (args.datasource_id && args.datasource_id !== currentDatasourceId) {
          await client.updateQueryDatasource({
            queryId: args.query_id,
            versionId: args.version_id,
            dataSourceId: args.datasource_id,
          });
        }
        let result;
        try {
          result = await client.updateQuery({
            queryId: args.query_id,
            versionId: args.version_id,
            options: options,
            name: args.name,
          });
        } catch (error) {
          // Options were saved; restoring only the old source would pair it with the new options.
          if (error instanceof PartialWriteError) throw error;
          if (args.datasource_id && currentDatasourceId && args.datasource_id !== currentDatasourceId) {
            if (!originalDatasourceAvailable) {
              try {
                await client.assertDatasourceAllowed(currentDatasourceId, args.version_id);
                originalDatasourceAvailable = true;
              } catch {
                // Never restore an excluded or unverifiable source, including Sample.
              }
            }
            if (!originalDatasourceAvailable) {
              throw new Error(
                `Query options update failed after moving query ${args.query_id} to datasource ${args.datasource_id}. ` +
                `The original datasource is unavailable to AI, so it was not restored. The query remains on the new ` +
                `datasource with its previous options; repair those options before running it. ${String(error)}`
              );
            }
            try {
              await client.updateQueryDatasource({
                queryId: args.query_id,
                versionId: args.version_id,
                dataSourceId: currentDatasourceId,
              });
            } catch {
              throw new Error(
                `Query update failed after changing datasource, and rollback to ${currentDatasourceId} also failed: ${String(error)}`
              );
            }
          }
          throw error;
        }
        warnings.push(...(result?.warnings ?? []));
        return ok({
          ...result,
          ...(args.datasource_id ? { datasource_id: args.datasource_id } : {}),
          warnings,
          validation: validation
            ? { kind, operation: validation.operation, schema_found: validation.schemaFound }
            : { schema_found: false },
        });
      } catch (err) {
        return fail(err);
      }
    },
  };
}
