// The trusted gateway checks a resource-bound proof against its own license record. Never send
// the connector credential, access tokens, or license key to the gateway.
export interface PrivateEnrollment {
  customerId: string;
  proof: string;
  resource: string;
  issuer: string;
}

export async function verifyPrivateEnrollment(enrollment: PrivateEnrollment): Promise<number> {
  const gateway = process.env.MCP_GATEWAY_URL;
  const token = process.env.MCP_GATEWAY_TOKEN;
  if (!gateway || !token) return 0;
  try {
    const endpoint = new URL('/internal/mcp/verify-enrollment', gateway);
    if (endpoint.protocol !== 'https:' &&
        !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname))) return 0;
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
      headers: { authorization: token, 'content-type': 'application/json' },
      body: JSON.stringify(enrollment),
    });
    if (!response.ok) { await response.body?.cancel(); return 0; }
    const { expiresAt } = await response.json();
    return Number.isSafeInteger(expiresAt) ? Math.min(expiresAt, Date.now() + 15 * 60_000) : 0;
  } catch { return 0; }
}
