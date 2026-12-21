// First releases containing the Table fix on the LTS and beta lines, respectively.
// Before it, disabling autogeneration could pass undefined to generateColumnTransformations.
export function supportsTableSchemaLock(version: unknown): boolean {
  if (typeof version !== 'string') return false;
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+][\w.+-]+)?$/i.exec(version.trim());
  if (!match) return false;
  const [, major, minor, patch] = match.map(Number);
  return major > 3 || (major === 3 && (
    minor > 21 || (minor === 21 && patch >= 67) || (minor === 20 && patch >= 215)
  ));
}

async function detect(apiUrl: string): Promise<boolean | undefined> {
  // Public endpoint, no session or PAT. Keep the compatibility path for unreachable or unversioned hosts.
  const options = { redirect: 'error', signal: AbortSignal.timeout(1500) } as const;
  const health = await fetch(apiUrl + '/api/health', options);
  if (!health.ok) return undefined;
  const body = await health.json() as { version?: string; works?: string };
  if (body.version || body.works !== 'yeah') return supportsTableSchemaLock(body.version);
  // The 3.20 health response predates the version field. Read the installed version, never the latest release.
  const metadata = await fetch(apiUrl + '/api/metadata', options);
  if (!metadata.ok) return undefined;
  return supportsTableSchemaLock((await metadata.json() as { installed_version?: string }).installed_version);
}

// HTTP creates a server per request. Share only a short-lived capability verdict for the exact API base,
// including its deployment subpath. Concurrent calls join the same probe.
const TTL = 60_000;
const targets = new Map<string, { expires: number; staleUntil: number; supported: Promise<boolean> }>();
export function tableSchemaLockAvailable(apiUrl: string): Promise<boolean> {
  const now = Date.now();
  const cached = targets.get(apiUrl);
  if (cached && cached.expires > now) return cached.supported;
  targets.delete(apiUrl);
  if (targets.size >= 128) targets.delete(targets.keys().next().value!);
  const entry = {
    expires: now + TTL,
    staleUntil: now + 2 * TTL,
    supported: detect(apiUrl).catch(() => undefined).then((verdict): boolean | Promise<boolean> => {
      if (verdict !== undefined) return verdict;
      // Keep a recently advertised capability through a transient outage. Never extend the
      // original grace period. A persistently unavailable endpoint gets the full TTL.
      const failedAt = Date.now();
      if (cached && failedAt < cached.staleUntil) {
        entry.staleUntil = cached.staleUntil;
        entry.expires = Math.min(failedAt + 5_000, cached.staleUntil);
        return cached.supported;
      }
      entry.staleUntil = 0;
      return false;
    }),
  };
  targets.set(apiUrl, entry);
  return entry.supported;
}
