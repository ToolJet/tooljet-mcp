import type { AppSummary, ToolJetClient } from './tooljetClient.js';
import { VersionMismatchError, versionBranchMismatch } from './versionIdentity.js';

export { versionBranchMismatch };

/** The app as the version a write targets holds it, refused when that version is on another branch. */
export async function readVersionForWrite(
  client: Pick<ToolJetClient, 'getAppSummary'>,
  appId: string,
  versionId: string | undefined,
  options: { appLevelWrite?: boolean } = {},
): Promise<AppSummary> {
  const summary = await client.getAppSummary(appId, versionId);
  const mismatch = versionId ? versionBranchMismatch(summary, versionId, options) : undefined;
  if (mismatch) throw new VersionMismatchError(mismatch);
  return summary;
}
