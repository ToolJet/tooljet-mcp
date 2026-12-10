import { createHash } from 'node:crypto';

export function privateResourceId(issuer: string, installationCredential: string): string {
  return createHash('sha256').update('tooljet-mcp-relay-v1\0' + issuer + '\0' + installationCredential).digest('hex');
}

export function privateRoute(path: string): { id: string; workspace: string } | undefined {
  const match = /^instances\/([a-f0-9]{64})(?:\/([A-Za-z0-9_-]{1,128}))?$/.exec(path);
  if (match) return { id: match[1], workspace: match[2] || '' };
}

// Routing check only. The installation authoritatively checks the opaque token and live grant.
export function privateAccessTokenFor(token: string, resource: string): boolean {
  const match = /^tj_oauth_ee_([a-f0-9]{64})_[A-Za-z0-9_-]{43}$/.exec(token);
  return !!match && match[1] === createHash('sha256').update(resource).digest('hex');
}
