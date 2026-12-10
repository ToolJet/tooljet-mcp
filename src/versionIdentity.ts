import { currentBranchId } from './config.js';

export const APP_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Version and branch ids are UUIDs: the same one may be spelled in either case. */
export function sameVersionId(a: string | undefined, b: string | undefined): boolean {
  return typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
}

/** ToolJet served a different version than the one a read named: never write on the strength of that read. */
export class VersionMismatchError extends Error {
  override name = 'VersionMismatchError';
}

/**
 * A read pinned to a version serves it whatever branch is active, but app-level writes (a rename) follow the active
 * branch, or the workspace default when none is named. A write is refused before it starts when the version is on
 * another branch than the active one, or, with no branch named, when an app-level write targets a feature-branch
 * version.
 */
export function versionBranchMismatch(
  version: { branch_id?: string; version_type?: string } | undefined,
  versionId: string,
  options: { appLevelWrite?: boolean } = {},
): string | undefined {
  const active = currentBranchId();
  if (!active) {
    return options.appLevelWrite && version?.version_type === 'branch'
      ? `Version "${versionId}" is on a feature branch: pass its branch_id so app-level changes land on that branch, not the default one.`
      : undefined;
  }
  if (!version?.branch_id || sameVersionId(version.branch_id, active)) return undefined;
  return `Version "${versionId}" belongs to branch "${version.branch_id}", not the active branch "${active}". ` +
    'Pass the branch_id of the version being edited.';
}

/** The branch and type of the version a raw ToolJet app response was served for. */
export function versionIdentityOf(full: any): { branch_id?: string; version_type?: string } {
  const version = full?.editing_version ?? full?.editingVersion ?? {};
  const branchId = version.branch_id ?? version.branchId;
  const versionType = version.version_type ?? version.versionType;
  return {
    ...(typeof branchId === 'string' && branchId ? { branch_id: branchId } : {}),
    ...(typeof versionType === 'string' && versionType ? { version_type: versionType } : {}),
  };
}
