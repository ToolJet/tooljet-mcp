import type { AppSummary, ToolJetClient } from './tooljetClient.js';
import { VersionMismatchError, versionBranchMismatch } from './versionIdentity.js';

export { versionBranchMismatch };

/** The app as the version a write targets holds it, refused when that version cannot safely be written (see versionBranchMismatch). */
export async function readVersionForWrite(
  client: Pick<ToolJetClient, 'getAppSummary'>,
  appId: string,
  versionId: string | undefined,
): Promise<AppSummary> {
  const summary = await client.getAppSummary(appId, versionId);
  const mismatch = versionId ? versionBranchMismatch(summary, versionId) : undefined;
  if (mismatch) throw new VersionMismatchError(mismatch);
  return summary;
}
