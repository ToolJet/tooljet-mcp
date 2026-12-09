import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { afterEach, expect, it, vi } from 'vitest';
import { createPrivateOAuthRelay } from '../src/privateOAuthRelay.js';
import { privateResourceId } from '../src/privateOAuthResource.js';
import { verifyPrivateEnrollment, type EnrollmentCheck, type PrivateEnrollment } from '../src/privateOAuthEnrollment.js';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('treats only an explicit license rejection from the gateway as a denial', async () => {
  vi.stubEnv('MCP_GATEWAY_URL', 'https://gateway.example');
  vi.stubEnv('MCP_GATEWAY_TOKEN', 'test-service-secret');
  const enrollment = { customerId: randomUUID(), resource: 'https://tools.example/mcp/instances/test',
    issuer: 'https://issuer.example/api/mcp-oauth', proof: randomBytes(32).toString('base64url') };
  const lookup = vi.fn();
  vi.stubGlobal('fetch', lookup);
  for (const response of [Response.json({}, { status: 503 }), Response.json({}, { status: 429 }),
    Response.json({}, { status: 401 }), new Response('proxy unavailable', { status: 403 })]) {
    lookup.mockResolvedValueOnce(response);
    expect(await verifyPrivateEnrollment(enrollment)).toBe('unavailable');
  }
  lookup.mockRejectedValueOnce(new Error('timeout'));
  expect(await verifyPrivateEnrollment(enrollment)).toBe('unavailable');
  lookup.mockResolvedValueOnce(Response.json({expiresAt: 0}, {status: 403}));
  expect(await verifyPrivateEnrollment(enrollment)).toBe('denied');
});

async function fixture(verify: (enrollment: PrivateEnrollment) => Promise<EnrollmentCheck>) {
  vi.useFakeTimers({toFake: ['Date', 'setTimeout', 'clearTimeout']});
  const issuer = 'https://plant-nursery.example/api/mcp-oauth';
  const host = createServer();
  const relay = createPrivateOAuthRelay(new URL('https://relay.example/mcp'), 0, verify);
  relay.attach(host);
  await new Promise<void>(resolve => host.listen(0, '127.0.0.1', resolve));
  const sockets: WebSocket[] = [];
  function connect(customerId = randomUUID()) {
    const key = randomBytes(32).toString('base64url');
    const id = privateResourceId(issuer, key);
    const ws = new WebSocket('ws://127.0.0.1:' + (host.address() as AddressInfo).port + '/mcp/instances/' + id + '/connect', {
      headers: { authorization: 'Bearer ' + key, 'x-tooljet-issuer': issuer, 'x-tooljet-enrollment-customer': customerId,
        'x-tooljet-enrollment-proof': randomBytes(32).toString('base64url') },
    });
    ws.on('error', () => {});
    sockets.push(ws);
    return { id, ws };
  }
  return { relay, issuer, connect, async close() {
    for (const ws of sockets) ws.terminate();
    await new Promise<void>(resolve => host.close(() => resolve()));
  } };
}

it('retries a transient renewal while fresh admissions occupy every slot for the caller address', async () => {
  const customer = randomUUID();
  let calls = 0, admissions = 0;
  let blocked!: () => void;
  let release!: (result: EnrollmentCheck) => void;
  const filled = new Promise<void>(resolve => { blocked = resolve; });
  const gate = new Promise<EnrollmentCheck>(resolve => { release = resolve; });
  const server = await fixture(async enrollment => {
    if (enrollment.customerId === customer) return ++calls === 2 ? 'unavailable' : Date.now() + 40_000;
    if (++admissions === 4) blocked();
    return gate;
  });
  try {
    const { id, ws } = server.connect(customer);
    await once(ws, 'open');
    for (let i = 0; i < 4; i++) server.connect();
    await filled;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(calls).toBe(2);
    expect(server.relay.issuer(id)).toBe(server.issuer);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(calls).toBe(3);
    expect(server.relay.issuer(id)).toBe(server.issuer);
  } finally { release('denied'); await server.close(); }
});

it.each(['deny', 'pending'] as const)('closes on %s without reviving an expired lease', async (scenario) => {
  let calls = 0;
  let finish!: (result: EnrollmentCheck) => void;
  const pending = new Promise<EnrollmentCheck>(resolve => { finish = resolve; });
  const server = await fixture(async () => {
    if (++calls === 1) return Date.now() + 40_000;
    return scenario === 'deny' ? 'denied' : pending;
  });
  try {
    const { id, ws } = server.connect();
    await once(ws, 'open');
    const closed = once(ws, 'close');
    await vi.advanceTimersByTimeAsync(scenario === 'deny' ? 30_000 : 40_000);
    await closed;
    finish(Date.now() + 40_000);
    expect(calls).toBe(2);
    expect(server.relay.issuer(id)).toBeUndefined();
    expect(server.relay.reserve(id, 'local', true)).toBeUndefined();
  } finally { finish('unavailable'); await server.close(); }
});
