import { createHash, randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { privateResourceId, privateAccessTokenFor, privateRoute } from '../src/privateOAuthResource.js';

afterEach(() => vi.unstubAllEnvs());

describe('private installation resource', () => {
  const issuer = 'https://login.inventory.example/api/mcp-oauth';
  const secret = randomBytes(32).toString('base64url');
  const id = createHash('sha256').update('tooljet-mcp-relay-v1\0' + issuer + '\0' + secret).digest('hex');
  const base = 'https://mcp.example/mcp/instances/' + id;

  it('binds the route to both the issuer and possession of an installation credential', () => {
    expect(privateResourceId(issuer, secret)).toBe(id);
    expect(privateResourceId(issuer.replace('inventory', 'catalog'), secret)).not.toBe(id);
    expect(privateResourceId(issuer, randomBytes(32).toString('base64url'))).not.toBe(id);
  });
  it('never sends a Cloud or another resource’s bearer token to an installation', () => {
    const token = 'tj_oauth_ee_' + createHash('sha256').update(base).digest('hex') + '_' + randomBytes(32).toString('base64url');
    expect(privateAccessTokenFor(token, base)).toBe(true);
    expect(privateAccessTokenFor(token, base + '/design')).toBe(false);
    expect(privateAccessTokenFor('tj_oauth_at_example', base)).toBe(false);
  });
  it('accepts only the instance resource and an optional single workspace', () => {
    expect(privateRoute('instances/' + id + '/design')).toEqual({ id, workspace: 'design' });
    expect(privateRoute('instances/' + id)).toEqual({ id, workspace: '' });
    for (const suffix of ['/../', '/design/extra', '/%2f', '//']) expect(privateRoute('instances/' + id + suffix)).toBeUndefined();
  });
});

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createOAuthHttpServer } from '../src/oauthHttp.js';
import { startPrivateConnector } from '../src/privateOAuthConnector.js';

it('serves discovery, forwards a tool call to the private worker and rejects the token after revocation', async () => {
  const host = createServer();
  await new Promise<void>(ok => host.listen(0, '127.0.0.1', ok));
  const resource = 'http://127.0.0.1:' + (host.address() as AddressInfo).port + '/mcp';
  await new Promise<void>(ok => host.close(() => ok()));
  const issuer = 'https://issuer.private.invalid/api/mcp-oauth';
  const credential = randomBytes(32).toString('base64url');
  const team = resource + '/instances/' + privateResourceId(issuer, credential);
  const token = 'tj_oauth_ee_' + createHash('sha256').update(team).digest('hex') + '_' + randomBytes(32).toString('base64url');
  const apiRequests: Array<{ path?: string; delegation?: string | string[]; workspace?: string | string[] }> = [];
  const api = createServer((req, res) => {
    apiRequests.push({path: req.url, delegation: req.headers['x-tooljet-delegation'], workspace: req.headers['tj-workspace-id']});
    res.writeHead(200, {'content-type': 'application/json'}).end(JSON.stringify({folders: []}));
  });
  await new Promise<void>(ok => api.listen(0, '127.0.0.1', ok));
  const apiUrl = 'http://127.0.0.1:' + (api.address() as AddressInfo).port;
  const settings = { issuer, apiUrl, appUrl: 'https://issuer.private.invalid',
    exchangeSecret: randomBytes(32).toString('base64url') };
  const cloudIssuer = 'https://cloud.example.test/api/mcp-oauth';
  vi.stubEnv('MCP_OAUTH_EXCHANGE_RATE_LIMIT', '1');
  const publicMcp = createOAuthHttpServer({ ...settings, issuer: cloudIssuer, resourceUrl: resource,
    fetchImpl: async url => {
      expect(url).toBe(cloudIssuer + '/exchange');
      return Response.json({access_token: 'cloud-delegation', organization_id: 'museum', grant_id: 'cloud-grant'});
    } });
  await new Promise<void>(ok => publicMcp.listen(Number(new URL(resource).port), '127.0.0.1', ok));
  let revoked = false;
  const stop = await startPrivateConnector({ ...settings, resourceUrl: team, fetchImpl: async (url, init) => {
    expect(url).toBe(settings.apiUrl + '/api/mcp-oauth/exchange');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ' + settings.exchangeSecret);
    const body = JSON.parse(String(init?.body));
    expect(body.resource).toBe(team);
    return revoked || body.subject_token !== token ? Response.json({ error: 'invalid_token' }, {status: 401}) :
      Response.json({access_token: 'local-delegation', organization_id: 'observatory', grant_id: 'private-grant'});
  } }, credential);
  try {
    const metadata = new URL(team);
    metadata.pathname = '/.well-known/oauth-protected-resource' + metadata.pathname;
    let discovery: Response;
    for (let i = 0;; i++) {
      discovery = await fetch(metadata);
      if (discovery.ok || i === 50) break;
      await new Promise(r => setTimeout(r, 20));
    }
    expect(await discovery.json()).toMatchObject({resource: team, authorization_servers: [issuer]});
    const call = (value: string, destination = team) => fetch(destination, { method: 'POST', headers: { authorization: 'Bearer ' + value,
      'content-type':'application/json', accept:'application/json, text/event-stream' },
      body: JSON.stringify({jsonrpc:'2.0', id:1, method:'tools/call', params:{name:'list_workspace_folders',arguments:{}}}) });
    expect((await call('tj_oauth_at_cloud')).status).toBe(401);
    for (const [value, destination] of [[token, team], ['tj_oauth_at_cloud', resource]]) {
      const response = await call(value, destination);
      expect(response.status).toBe(200);
      const { result } = await response.json();
      expect(result.isError).not.toBe(true);
    }
    expect(apiRequests.filter(request => request.path?.startsWith('/api/folder-apps?'))).toEqual([
      {path: '/api/folder-apps?type=front-end', delegation: 'local-delegation', workspace: 'observatory'},
      {path: '/api/folder-apps?type=front-end', delegation: 'cloud-delegation', workspace: 'museum'},
    ]);
    const expired = token.slice(0, -43) + randomBytes(32).toString('base64url');
    expect((await call(expired)).status).toBe(401);
    expect((await call(expired)).status).toBe(429);
    expect((await call(token)).status).toBe(200);
    revoked = true;
    expect((await call(token)).status).toBe(401);
    expect((await call(token)).status).toBe(429);
  } finally {
    stop();
    await new Promise<void>(ok => publicMcp.close(() => ok()));
    await new Promise<void>(ok => api.close(() => ok()));
  }
});


it('limits admission before reading a private request and keeps a peer connected across local errors', async () => {
  const { createPrivateOAuthRelay } = await import('../src/privateOAuthRelay.js');
  const { WebSocket } = await import('ws');
  const { once } = await import('node:events');
  const host = createServer();
  const relay = createPrivateOAuthRelay(new URL('http://127.0.0.1/mcp'));
  relay.attach(host);
  await new Promise<void>(resolve => host.listen(0, '127.0.0.1', resolve));
  const issuer = 'https://orchard.example/api/mcp-oauth';
  const key = randomBytes(32).toString('base64url');
  const id = privateResourceId(issuer, key);
  const peer = new WebSocket('ws://127.0.0.1:' + (host.address() as AddressInfo).port + '/mcp/instances/' + id + '/connect', {
    headers: { authorization: 'Bearer ' + key, 'x-tooljet-issuer': issuer },
  });
  try {
    await once(peer, 'open');
    const first = relay.reserve(id, 'synthetic-caller', false);
    const second = relay.reserve(id, 'synthetic-caller', false);
    expect(first && second).toBeDefined();
    expect(relay.reserve(id, 'synthetic-caller', false)).toBeUndefined();
    expect(relay.reserve(id, 'second-caller', false)).toBeUndefined();
    const third = relay.reserve(id, 'second-caller', true);
    expect(third).toBeDefined();
    expect(relay.reserve('unconnected', 'synthetic-caller', true)).toBeUndefined();
    const secondKey = randomBytes(32).toString('base64url');
    const secondId = privateResourceId(issuer, secondKey);
    const other = new WebSocket('ws://127.0.0.1:' + (host.address() as AddressInfo).port + '/mcp/instances/' + secondId + '/connect', {
      headers: { authorization: 'Bearer ' + secondKey, 'x-tooljet-issuer': issuer },
    });
    try {
      await once(other, 'open');
      expect(relay.reserve(secondId, 'synthetic-other-caller', true)).toBeUndefined();
    } finally { other.terminate(); }
    second!.release(); third!.release();
    const observed = once(peer, 'message');
    const pending = first!.call({ token: 'synthetic', workspace: '', body: {} }, new AbortController().signal);
    const [frame] = await observed;
    peer.send(Buffer.from(JSON.parse(frame.toString()).id + ' 502\n'));
    expect((await pending).status).toBe(503);
    const nextMessage = once(peer, 'message');
    const noBody = first!.call({ token: 'synthetic', workspace: '', body: {} }, new AbortController().signal);
    const [nextFrame] = await nextMessage;
    peer.send(Buffer.from(JSON.parse(nextFrame.toString()).id + ' 200\n'));
    expect((await noBody).status).toBe(504);
    first!.release();
    expect(relay.issuer(id)).toBe(issuer);
  } finally {
    peer.terminate();
    await new Promise<void>(resolve => host.close(() => resolve()));
  }
});
