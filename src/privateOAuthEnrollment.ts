// The trusted gateway checks a resource-bound proof against its own license record. Never send
// the connector credential, access tokens, or license key to the gateway.
export interface PrivateEnrollment {
  customerId: string;
  proof: string;
  resource: string;
  issuer: string;
}

export type EnrollmentCheck = number | 'denied' | 'unavailable';

export async function verifyPrivateEnrollment(enrollment: PrivateEnrollment): Promise<EnrollmentCheck> {
  const gateway = process.env.MCP_GATEWAY_URL;
  const token = process.env.MCP_GATEWAY_TOKEN;
  if (!gateway || !token) return 'unavailable';
  try {
    const endpoint = new URL('/internal/mcp/verify-enrollment', gateway);
    if (endpoint.protocol !== 'https:' &&
        !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname))) return 'unavailable';
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
      headers: { authorization: token, 'content-type': 'application/json' },
      body: JSON.stringify(enrollment),
    });
    // A gateway-auth or proxy failure says nothing about an already verified customer's license.
    if (response.status === 403) return (await response.json())?.expiresAt === 0 ? 'denied' : 'unavailable';
    if (!response.ok) { await response.body?.cancel(); return 'unavailable'; }
    const { expiresAt } = await response.json();
    return Number.isSafeInteger(expiresAt) ? Math.min(expiresAt, Date.now() + 15 * 60_000) : 'unavailable';
  } catch { return 'unavailable'; }
}
