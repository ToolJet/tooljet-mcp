import type { AppSummary, ToolJetClient } from './tooljetClient.js';

type StoredQuery = AppSummary['queries'][number];

interface QueryScriptWrite {
  name: string;
  kind?: string;
  options: Record<string, unknown>;
  dataSourceId?: string;
  stored?: StoredQuery;
}

function transformationFlag(options: unknown): unknown {
  return (options as { enableTransformation?: unknown } | null)?.enableTransformation;
}

export function enablesTransformation(options: unknown): boolean {
  // The released viewer checks truthiness, including non-boolean values on older queries.
  return Boolean(transformationFlag(options));
}

export async function checkQueryScripts(
  client: ToolJetClient, versionId: string, appId: string | undefined, writes: QueryScriptWrite[], summary?: AppSummary
): Promise<string[]> {
  const additions = writes.filter(({ kind, options, dataSourceId, stored }) =>
    ((kind === 'runjs' || kind === 'runpy') && (!stored || dataSourceId !== stored.data_source_id)) ||
    (enablesTransformation(options) && (!enablesTransformation(stored?.options) ||
      (options.enableTransformation === true && transformationFlag(stored?.options) !== true)))
  );
  if (!additions.length) return [];
  const target = summary?.version_id === versionId ? summary : await client.getQueryAppSummary(versionId, appId);
  if (target.build_mode !== 'code' || !(await client.codeAppsRefuseScripts())) return [];
  return additions.map(({ name, kind, options, stored, dataSourceId }) => {
    const repoint = (kind === 'runjs' || kind === 'runpy') && dataSourceId !== stored?.data_source_id;
    if (!repoint && options.enableTransformation === true && enablesTransformation(stored?.options)) {
      return `Query "${name}": keep the stored enableTransformation value or set it to false when editing this existing transformation.`;
    }
    return `Query "${name}": React builder apps can't run JavaScript or Python queries or query transformations on the page. Move this logic into the app's code.`;
  });
}
