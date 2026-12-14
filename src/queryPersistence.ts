import {
  interpolatedSqlBindingIssues, issueMessages, normalizeQueryOptions, unquotedSqlBindingIssues, validateQueryOptions,
  type QueryValidationResult,
} from './queryValidation.js';
import { normalizeQueryToggles, queryToggleIssues, toggleRewriteWarning } from './queryToggles.js';
import { normalizeToolJetDbSqlMode } from './toolJetDbSqlMode.js';

export interface PreparedQueryOptions {
  /** The options to hand to the persistence client (or to keep in a plan). */
  options: Record<string, unknown>;
  /** Blocking problems; a route must not write when this is non-empty. */
  errors: string[];
  warnings: string[];
  /** Contract validation, present only when the datasource kind is known. */
  validation?: QueryValidationResult;
}

/**
 * The one preparation step every route that writes query options goes through (add_query, add_queries,
 * update_query, lint_app_spec plans, apply_app_phase). Kind-independent rules run first, so a route that cannot
 * resolve the datasource kind still gets them:
 *  - the four query toggles: static "true"/"false"/"{{true}}"/"{{false}}" become booleans; any other supplied value
 *    (an expression, array, object, number, null) is refused.
 * With a kind, the options are then normalized for that kind (ToolJet DB SQL mode and write column maps, MongoDB
 * documents) and contract-validated.
 */
export function prepareQueryOptionsForWrite(
  kind: string | undefined,
  raw: Record<string, unknown>,
  subject?: string,
  /** false when the kind is the caller's word, not the datasource's or the saved query's (update_query with kind only):
   * ToolJet DB SQL sent in other shapes is then not rewritten, since a PostgreSQL { mode, query } is one of them. */
  { kindVerified = true }: { kindVerified?: boolean } = {},
): PreparedQueryOptions {
  const prefix = subject ? `${subject}: ` : '';
  const line = (text: string) => subject ? `${prefix}${text}` : text.charAt(0).toUpperCase() + text.slice(1);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { options: raw, errors: [line('options must be an object.')], warnings: [] };
  }
  const toggled = normalizeQueryToggles(raw);
  const warnings: string[] = [];
  const rewrite = toggleRewriteWarning(raw, toggled);
  if (rewrite) warnings.push(`${prefix}${rewrite}`);
  if (!kind) {
    return { options: toggled, errors: issueMessages(queryToggleIssues(toggled), subject), warnings };
  }
  // ToolJet DB SQL mode is set here first so its own note replaces the column-map one below (normalizeQueryOptions
  // repeats it, a no-op by then, for the routes that call it directly). Setting activeTab alone is not worth a warning.
  const sqlMode = kind === 'tooljetdb'
    ? normalizeToolJetDbSqlMode(toggled, { aliases: kindVerified })
    : { options: toggled, notes: [] as string[], movedStatement: undefined };
  if (sqlMode.notes.length) warnings.push(line(`ToolJet DB query: ${sqlMode.notes.join('; ')}.`));
  // A statement moved in from another key ({ query }) gets the SQL binding checks that key had.
  const movedIssues = sqlMode.movedStatement === undefined ? undefined : {
    errors: unquotedSqlBindingIssues(sqlMode.movedStatement),
    warnings: interpolatedSqlBindingIssues(sqlMode.movedStatement),
  };
  if (movedIssues) warnings.push(...issueMessages(movedIssues.warnings, subject));
  const options = normalizeQueryOptions(kind, sqlMode.options, { toolJetDbAliases: kindVerified });
  if (options !== sqlMode.options) {
    warnings.push(line(kind === 'workflows' ? 'normalized legacy workflow selectors to workflowId/workflowVersionId.' : kind === 'mongodb'
      ? 'serialized MongoDB document fields to the JSON text expected by the plugin.'
      : `rewrote the ${String(options.operation)} column map to ToolJet's {index: {column, value}} shape; ` +
        'the flat {column: value} form sends an empty body and fails at runtime.'));
  }
  // validateQueryOptions includes the toggle issues, so they are not added twice.
  const validation = validateQueryOptions(kind, options);
  warnings.push(...issueMessages(validation.warnings, subject));
  return { options, errors: issueMessages([...(movedIssues?.errors ?? []), ...validation.errors], subject), warnings, validation };
}
