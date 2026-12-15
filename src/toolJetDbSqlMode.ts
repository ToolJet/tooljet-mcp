/**
 * The editor mode of a ToolJet DB query.
 *
 * A ToolJet DB query keeps what runs apart from what the editor shows. The server runs `operation` (`sql_execution`
 * reads `sql_execution.sqlQuery`); the query editor's Mode dropdown reads `activeTab` ("SQL mode" or "GUI mode") and
 * shows GUI mode when it is absent. ToolJet's own editor writes the two together (handleTabClick in
 * ToolJetDbOperations.jsx, the same in every release since SQL mode shipped). A query saved as
 * `{ operation: "sql_execution", sql_execution: { sqlQuery } }`, the shape the datasource contract asks for, ran its SQL
 * but opened in GUI mode with an empty table and operation, and its SQL showed only after switching the dropdown by hand.
 *
 * normalizeToolJetDbSqlMode makes the two agree on every write: a SQL query is saved with activeTab "SQL mode" and a GUI
 * operation never keeps a SQL tab. With aliases (the default, for a query whose kind is known to be ToolJet DB), the
 * shapes models send for a SQL query also become the native shape instead of being refused: the PostgreSQL
 * `{ mode: "sql", query }` form, the statement as a string or under `query`/`sql`, an operation named "sql", and a GUI
 * operation saved with a SQL tab gets the GUI tab. Without them (the client, which learns the kind only from the saved
 * query) only activeTab is set, to "SQL mode", for the native operation: no key is removed or renamed and GUI queries
 * are left as they are. It never changes what the server runs for a query that was already valid, and it is idempotent.
 */

export const TOOLJETDB_SQL_OPERATION = 'sql_execution';
export const TOOLJETDB_SQL_TAB = 'SQL mode';
export const TOOLJETDB_GUI_TAB = 'GUI mode';

/** Keys ToolJet's ToolJet DB editor stores beside the plugin options: the mode, the GUI operation to restore when
 * switching back from SQL mode, and the workspace id it records on that switch. */
export const TOOLJETDB_EDITOR_STATE_KEYS = ['activeTab', 'prev_operation_selected', 'organization_id'] as const;

const OPERATION_ALIASES = new Set(['sql', 'sql_query', 'sqlquery', 'raw_sql', 'execute_sql', 'run_sql', 'sql_mode', 'sql mode']);
const STATEMENT_KEYS = ['sqlQuery', 'query', 'sql'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** "sql", "SQL", "SQL mode", "sql_mode": a value that names SQL mode. */
function namesSqlMode(value: unknown): boolean {
  return typeof value === 'string' && /^sql([ _-]?mode)?$/i.test(value.trim());
}

function namesGuiMode(value: unknown): boolean {
  return typeof value === 'string' && /^gui([ _-]?mode)?$/i.test(value.trim());
}

function hasStatement(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** A whole-value binding, one {{...}} and nothing else: ToolJet resolves it to whatever the expression returns, an
 * object included. "{{a}} LIMIT {{b}}" is a statement. */
function isWholeBinding(value: string): boolean {
  return /^\s*\{\{(?:(?!\}\})[\s\S])*\}\}\s*$/.test(value);
}

export interface ToolJetDbSqlModeResult {
  /** The original object when nothing changed, else a new one. */
  options: Record<string, unknown>;
  /** What was rewritten from a non-native shape, for a write warning. Empty when only the mode followed the operation. */
  notes: string[];
}

export interface ToolJetDbSqlModeOptions {
  /** Accept other SQL shapes (operation aliases, a missing operation beside a SQL tab, the statement under another
   * key) as the native one. They change what runs, so only for a query known to be ToolJet DB. Default true. */
  aliases?: boolean;
  /** Drop the PostgreSQL mode key beside native SQL and give a GUI operation saved with a SQL tab the GUI tab. Neither
   * changes what a ToolJet DB query runs, but both remove or change a key, so only for a known ToolJet DB query.
   * Defaults to aliases. */
  tidy?: boolean;
}

export function normalizeToolJetDbSqlMode(
  raw: Record<string, unknown>,
  { aliases = true, tidy = aliases }: ToolJetDbSqlModeOptions = {},
): ToolJetDbSqlModeResult {
  if (!isRecord(raw)) return { options: raw, notes: [] };
  const notes: string[] = [];
  let options = raw;
  const edit = (): Record<string, unknown> => (options === raw ? (options = { ...raw }) : options);

  const operation = typeof raw.operation === 'string' ? raw.operation.trim() : undefined;
  const noOperation = raw.operation === undefined || raw.operation === null || operation === '';
  let sql = raw.operation === TOOLJETDB_SQL_OPERATION;
  if (!sql && aliases && operation !== undefined &&
      (operation.toLowerCase() === TOOLJETDB_SQL_OPERATION || OPERATION_ALIASES.has(operation.toLowerCase()))) {
    edit().operation = TOOLJETDB_SQL_OPERATION;
    notes.push(`operation "${String(raw.operation)}" saved as "${TOOLJETDB_SQL_OPERATION}"`);
    sql = true;
  } else if (!sql && aliases && noOperation && !namesGuiMode(raw.activeTab) && (namesSqlMode(raw.activeTab) ||
      (namesSqlMode(raw.mode) && STATEMENT_KEYS.some((key) => hasStatement(raw[key]))))) {
    // No operation, but the options name SQL mode: the editor's own tab, or the PostgreSQL { mode: "sql", query } shape
    // with its statement. A bare sql_execution is not enough, nor a mode key beside one: the editor leaves
    // sql_execution behind on a query switched back to GUI mode, and SQL must not start running from leftovers.
    edit().operation = TOOLJETDB_SQL_OPERATION;
    notes.push(`no operation was set; saved as operation "${TOOLJETDB_SQL_OPERATION}"`);
    sql = true;
  }

  if (sql && aliases) {
    const execution = raw.sql_execution;
    if (!(isRecord(execution) && hasStatement(execution.sqlQuery))) {
      let statement: string | undefined;
      let from: string | undefined;
      let nested: Record<string, unknown> = isRecord(execution) ? { ...execution } : {};
      // A whole-value binding may resolve to the { sqlQuery } object itself, so it stays where it is.
      if (hasStatement(execution) && !isWholeBinding(execution)) {
        statement = execution;
        from = 'sql_execution';
        nested = {};
      } else if (isRecord(execution)) {
        const key = STATEMENT_KEYS.find((candidate) => candidate !== 'sqlQuery' && hasStatement(execution[candidate]));
        if (key) {
          statement = execution[key] as string;
          from = `sql_execution.${key}`;
          delete nested[key];
        }
      }
      if (statement === undefined && !hasStatement(execution)) {
        const key = STATEMENT_KEYS.find((candidate) => hasStatement(raw[candidate]));
        if (key) {
          statement = raw[key] as string;
          from = key;
          delete edit()[key];
        }
      }
      if (statement !== undefined) {
        edit().sql_execution = { ...nested, sqlQuery: statement };
        notes.push(`moved the statement from "${from}" to "sql_execution.sqlQuery"`);
      }
    }
  }

  if (sql) {
    // The PostgreSQL mode key means nothing to ToolJet DB; once a verified ToolJet DB query has chosen SQL it is dropped.
    if (tidy && namesSqlMode(raw.mode)) delete edit().mode;
    if (options.activeTab !== TOOLJETDB_SQL_TAB) {
      if (options.activeTab !== undefined && !namesSqlMode(options.activeTab)) {
        notes.push(`activeTab ${JSON.stringify(options.activeTab)} saved as "${TOOLJETDB_SQL_TAB}", the mode that runs`);
      }
      edit().activeTab = TOOLJETDB_SQL_TAB;
    }
  } else if (tidy && operation && !operation.includes('{{') && namesSqlMode(options.activeTab)) {
    // A GUI operation runs; SQL mode in the editor would show a statement that never runs.
    notes.push(`activeTab "${String(options.activeTab)}" saved as "${TOOLJETDB_GUI_TAB}": operation "${operation}" ` +
      `is a GUI operation. For SQL, set operation "${TOOLJETDB_SQL_OPERATION}"`);
    edit().activeTab = TOOLJETDB_GUI_TAB;
  }
  return { options, notes };
}

/** True when the options are a ToolJet DB SQL query, in the native shape or one normalizeToolJetDbSqlMode accepts. */
export function isToolJetDbSqlQuery(options: unknown): boolean {
  return isRecord(options) && normalizeToolJetDbSqlMode(options).options.operation === TOOLJETDB_SQL_OPERATION;
}
