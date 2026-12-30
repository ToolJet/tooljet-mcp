import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuth } from '../src/auth.js';
import { loadConfig } from '../src/config.js';
import { createHttpMcpServer } from '../src/httpServer.js';
import { createGatewayHttpServer } from '../src/index.js';
import { createOAuthHttpServer } from '../src/oauthHttp.js';
import { buildUnconfiguredServer } from '../src/server.js';
import { traceToolCalls } from '../src/tracing.js';

const traceId = (n: number) => String(n).repeat(32);
const PARENT = '00f067aa0ba902b7';
const traceparent = (n = 4, flags = '01') => `00-${traceId(n)}-${PARENT}-${flags}`;

interface Span {
  traceId: string; spanId: string; parentSpanId?: string; name: string; kind: number;
  startTimeUnixNano: string; endTimeUnixNano: string;
  attributes: { key: string; value: { stringValue?: string; intValue?: string } }[];
  status?: { code?: number; message?: string };
}

const servers: Server[] = [];
let spans: Span[];
let exported: string;
let exportHeaders: IncomingHttpHeaders;
let api: { url: string; seen: { path: string; traceparent?: string }[]; reply: RequestListener };
let collectorUrl: string;

async function listen(server: Server): Promise<string> {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const attrs = (span: Span) => Object.fromEntries(span.attributes.map((a) => [a.key, a.value.stringValue ?? Number(a.value.intValue)]));
const tools = () => spans.filter((s) => s.kind === 2);
const calls = () => spans.filter((s) => s.kind === 3);
const exportedSpans = (n: number) => vi.waitFor(() => expect(spans.length).toBeGreaterThanOrEqual(n), 5000);

beforeEach(async () => {
  spans = [];
  exported = '';
  collectorUrl = await listen(createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      exported += body;
      exportHeaders = req.headers;
      if (req.url === '/v1/traces') spans.push(...JSON.parse(body).resourceSpans[0].scopeSpans[0].spans);
      res.end('{}');
    });
  }));
  api = { url: '', seen: [], reply: (_req, res) => { res.setHeader('content-type', 'application/json').end('{"apps":[]}'); } };
  api.url = await listen(createServer((req, res) => {
    api.seen.push({ path: req.url!, traceparent: req.headers.traceparent as string | undefined });
    api.reply(req, res);
  }));
  vi.stubEnv('ENABLE_OTEL', 'true');
  vi.stubEnv('OTEL_EXPORTER_OTLP_ENDPOINT', collectorUrl);
  for (const name of ['OTEL_SERVICE_NAME', 'OTEL_RESOURCE_ATTRIBUTES', 'OTEL_EXPORTER_OTLP_HEADERS']) vi.stubEnv(name, undefined);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); })));
});

/** One server with a `probe` tool that runs `handler` with a real ToolJet API client. */
async function connect(handler: (authedFetch: typeof fetch, args: Record<string, unknown>) => Promise<unknown>): Promise<Client> {
  const auth = createAuth({ ...loadConfig({ apiUrl: api.url, sessionToken: 's', workspaceId: 'w' }) });
  const server = new McpServer({ name: 't', version: '1' });
  traceToolCalls(server);
  server.registerTool('probe', { inputSchema: {} }, async (_args, extra) => {
    const result = await handler(auth.authedFetch as typeof fetch, (extra._meta ?? {}) as Record<string, unknown>);
    return { content: [{ type: 'text' as const, text: 'customer result' }], ...(result as object) };
  });
  return clientOf(server);
}
async function clientOf(server: McpServer): Promise<Client> {
  const client = new Client({ name: 't', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

describe('tool call tracing', () => {
  it('joins the caller trace and passes it to the ToolJet API', async () => {
    const client = await connect((f) => f('/api/apps/7f1f2a52-0c8c-4c25-9d0e-111111111111?searchText=jane@example.com'));
    await client.callTool({ name: 'probe', arguments: {}, _meta: { traceparent: traceparent() } });
    await exportedSpans(2);
    const [tool] = tools();
    const [call] = calls();
    expect(tool).toMatchObject({ name: 'tools/call probe', traceId: traceId(4), parentSpanId: PARENT });
    expect(attrs(tool)).toEqual({ 'gen_ai.operation.name': 'execute_tool', 'gen_ai.tool.name': 'probe' });
    expect(tool.status?.code ?? 0).toBe(0);
    expect(call).toMatchObject({ name: 'GET', traceId: traceId(4), parentSpanId: tool.spanId });
    expect(attrs(call)).toEqual({ 'http.request.method': 'GET', 'url.path': '/api/apps/{id}', 'http.response.status_code': 200 });
    expect(BigInt(call.endTimeUnixNano)).toBeGreaterThanOrEqual(BigInt(call.startTimeUnixNano));
    expect(api.seen).toEqual([{ path: expect.any(String), traceparent: `00-${traceId(4)}-${call.spanId}-01` }]);
    expect(exported).not.toMatch(/jane|customer result/);
  });

  it.each([
    ['none', undefined], ['garbage', 'nope'], ['not a string', { a: 1 }], ['very long', traceparent() + 'a'.repeat(100_000)],
    ['zero trace', `00-${'0'.repeat(32)}-${PARENT}-01`], ['zero span', `00-${traceId(4)}-${'0'.repeat(16)}-01`],
  ])('starts its own trace and sends no header when traceparent is %s', async (_name, value) => {
    const client = await connect((f) => f('/api/apps'));
    const result = await client.callTool({ name: 'probe', arguments: {}, _meta: value === undefined ? {} : { traceparent: value } });
    expect(result.isError).toBeFalsy();
    await exportedSpans(2);
    expect(tools()[0].parentSpanId).toBeUndefined();
    expect(tools()[0].traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(tools()[0].traceId).not.toBe(traceId(4));
    expect(calls()[0].traceId).toBe(tools()[0].traceId);
    expect(api.seen).toEqual([{ path: '/api/apps', traceparent: undefined }]);
  });

  it('exports nothing for an unsampled caller but still passes its decision on', async () => {
    const client = await connect((f) => f('/api/apps'));
    await client.callTool({ name: 'probe', arguments: {}, _meta: { traceparent: traceparent(4, '00') } });
    await client.callTool({ name: 'probe', arguments: {} });
    await exportedSpans(2);
    expect(spans).toHaveLength(2);
    expect(api.seen[0].traceparent).toMatch(new RegExp(`^00-${traceId(4)}-[0-9a-f]{16}-00$`));
  });

  it('keeps concurrent calls apart', async () => {
    const client = await connect(async (f, meta) => {
      const own = (meta.traceparent as string | undefined)?.slice(3, 11) ?? 'none';
      for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 10));
        await f(`/api/apps?own=${own}`);
      }
      return {};
    });
    await Promise.all([1, 2, 3, undefined].map((n) =>
      client.callTool({ name: 'probe', arguments: {}, _meta: n ? { traceparent: traceparent(n) } : {} })));
    await exportedSpans(16);
    expect(api.seen).toHaveLength(12);
    for (const { path, traceparent: sent } of api.seen) expect(sent?.slice(3, 11) ?? 'none').toBe(path.split('own=')[1]);
    for (const call of calls()) expect(tools().find((t) => t.spanId === call.parentSpanId)?.traceId).toBe(call.traceId);
  });

  it('marks failures without recording their text', async () => {
    api.reply = (_req, res) => { res.statusCode = 422; res.end('customer detail'); };
    const client = await connect(async (f) => { await f('/api/apps'); return { isError: true }; });
    await client.callTool({ name: 'probe', arguments: {} });
    await client.callTool({ name: 'jane@example.com', arguments: {} }).catch(() => undefined);
    const thrower = await connect(async () => { throw new Error('customer detail'); });
    await thrower.callTool({ name: 'probe', arguments: {} });
    await exportedSpans(4);
    expect(tools().map((t) => [t.name, t.status, attrs(t)['error.type']])).toEqual([
      ['tools/call probe', { code: 2 }, 'tool_error'],
      ['tools/call unknown', { code: 2 }, 'tool_error'],
      ['tools/call probe', { code: 2 }, 'tool_error'],
    ]);
    expect(calls()[0].status).toEqual({ code: 2 });
    expect(attrs(calls()[0])).toMatchObject({ 'http.response.status_code': 422, 'error.type': '422' });
    expect(exported).not.toMatch(/customer|jane/);
  });

  it('records an unreachable API as a failed call', async () => {
    const auth = createAuth(loadConfig({ apiUrl: 'http://127.0.0.1:9', sessionToken: 's', workspaceId: 'w' }));
    const client = await connect(async () => auth.authedFetch('/api/apps'));
    await client.callTool({ name: 'probe', arguments: {} });
    await exportedSpans(2);
    expect(calls()[0].status).toEqual({ code: 2 });
    expect(attrs(calls()[0])['error.type']).toBeTruthy();
  });

  it('masks ids and secrets in paths', async () => {
    const client = await connect(async (f) => {
      await f('/api/workflow-approvals/s3cretApprovalToken');
      await f('/api/v2/apps/abc123/versions');
      await f('/api/tooljet-db/organizations/o1/table/employee_salaries/column/bank_account');
      return {};
    });
    await client.callTool({ name: 'probe', arguments: {} });
    await exportedSpans(4);
    expect(calls().map((c) => attrs(c)['url.path'])).toEqual([
      '/api/workflow-approvals/{id}', '/api/v2/apps/{id}/versions', '/api/tooljet-db/organizations/{id}/table/{id}/column/{id}',
    ]);
  });

  it('sends no header beyond the ToolJet API: other requests, or a redirect away from it', async () => {
    const elsewhere: { headers: IncomingHttpHeaders; method?: string; body: string }[] = [];
    const other = await listen(createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => { elsewhere.push({ headers: req.headers, method: req.method, body }); res.end('moved here'); });
    }));
    api.reply = (_req, res) => { res.writeHead(307, { location: `${other}/x` }).end(); };
    let text = '';
    const client = await connect(async (f) => {
      await fetch(other);
      text = await (await f('/api/apps', { method: 'POST', body: '{"a":1}' })).text();
      return {};
    });
    await client.callTool({ name: 'probe', arguments: {}, _meta: { traceparent: traceparent() } });
    expect(text).toBe('moved here');
    expect(elsewhere.map((r) => [r.method, r.body, r.headers.traceparent])).toEqual([['GET', '', undefined], ['POST', '{"a":1}', undefined]]);
  });

  it.each([301, 302, 303, 307, 308])('follows a %i on a write exactly as fetch does, without sending it twice', async (status) => {
    const run = async (meta?: { traceparent: string }) => {
      const seen: string[] = [];
      api.reply = (req, res) => {
        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', () => {
          seen.push(`${req.method} ${req.url} ${body} ${req.headers['content-type'] ?? ''}`);
          if (seen.length === 1) res.writeHead(status, { location: '/api/moved' }).end();
          else res.end('{}');
        });
      };
      const client = await connect(async (f) => { await f('/api/apps', { method: 'POST', body: '{"a":1}' }); return {}; });
      await client.callTool({ name: 'probe', arguments: {}, _meta: meta });
      return seen;
    };
    const plain = await run();
    expect(plain).toHaveLength(2);
    expect(await run({ traceparent: traceparent() })).toEqual(plain);
  });

  it('uses the standard settings', async () => {
    vi.stubEnv('OTEL_EXPORTER_OTLP_ENDPOINT', `${collectorUrl}/`);
    vi.stubEnv('OTEL_EXPORTER_OTLP_HEADERS', 'x-key=a%20b');
    vi.stubEnv('OTEL_RESOURCE_ATTRIBUTES', 'deployment.environment.name=dev,service.name=ignored');
    vi.stubEnv('OTEL_SERVICE_NAME', 'my-mcp');
    await (await clientOf(buildUnconfiguredServer('no token'))).callTool({ name: 'tooljet_status', arguments: {} });
    await exportedSpans(1);
    expect(exportHeaders['x-key']).toBe('a b');
    const resource = JSON.parse(exported).resourceSpans[0].resource as Pick<Span, 'attributes'>;
    expect(attrs(resource as Span)).toMatchObject({ 'service.name': 'my-mcp', 'deployment.environment.name': 'dev' });
    expect(resource.attributes.filter((a) => a.key === 'service.name')).toHaveLength(1);
  });

  it('does nothing unless ENABLE_OTEL is true', async () => {
    vi.stubEnv('ENABLE_OTEL', undefined);
    const client = await connect((f) => f('/api/apps'));
    await client.callTool({ name: 'probe', arguments: {}, _meta: { traceparent: traceparent() } });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(spans).toEqual([]);
    expect(api.seen).toEqual([{ path: '/api/apps', traceparent: undefined }]);
  });
});

const messages = [
  { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_runtime_info', arguments: {}, _meta: { traceparent: traceparent() } } },
];

describe('HTTP entry points', () => {
  async function callList(url: string, headers: Record<string, string>): Promise<string> {
    const send = (message: object, extra: Record<string, string> = {}) => fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers, ...extra },
      body: JSON.stringify(message),
    });
    const init = await send(messages[0]);
    await init.text();
    const session = init.headers.get('mcp-session-id');
    const params = { name: 'list_workspace_apps', arguments: {}, _meta: { traceparent: traceparent() } };
    return (await send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params }, session ? { 'mcp-session-id': session } : {})).text();
  }

  it.each(['gateway', 'standalone', 'oauth'])('traces a call on the %s server', async (kind) => {
    vi.stubEnv('TOOLJET_URL', api.url);
    vi.stubEnv('TOOLJET_PAT', '');
    let headers: Record<string, string> = { 'x-tooljet-session': 's', 'x-tooljet-workspace-id': 'w' };
    let url: string;
    if (kind === 'gateway') {
      vi.stubEnv('MCP_SHARED_TOKEN', 'shared');
      headers.authorization = 'Bearer shared';
      url = `${await listen(createGatewayHttpServer().server)}/mcp`;
    } else if (kind === 'standalone') {
      url = `${await listen(createHttpMcpServer().server)}/mcp`;
    } else {
      headers = { authorization: 'Bearer tj_oauth_at_synthetic_access_token_for_http' };
      url = `${await listen(createOAuthHttpServer({
        issuer: 'https://tooljet.synthetic.example/api/mcp-oauth', resourceUrl: 'https://mcp.synthetic.example/mcp',
        apiUrl: api.url, appUrl: api.url, exchangeSecret: 'synthetic-service-secret-with-32-characters',
        fetchImpl: async () => Response.json({ access_token: 'd', organization_id: 'w', organization_slug: 'w', grant_id: 'g' }),
      }))}/mcp`;
    }
    const reply = await callList(url, headers);
    expect(reply).toContain('"result"');
    await exportedSpans(2);
    expect(tools()).toMatchObject([{ name: 'tools/call list_workspace_apps', traceId: traceId(4), parentSpanId: PARENT }]);
    expect(api.seen.filter((r) => r.traceparent?.includes(traceId(4))).length).toBe(calls().length);
    expect(calls().length).toBeGreaterThan(0);
  });
});

describe('stdio processes', () => {
  /** Closes stdin right after the reply, so the export has to finish on exit. `stop`: index.ts takes 8 s to exit by itself. */
  async function run(args: string[], env: Record<string, string> = {}, stop = false) {
    api.reply = (_req, res) => { res.statusCode = 404; res.end(); };
    const child = spawn(process.execPath, args, {
      env: { ...process.env, MCP_TRANSPORT: 'stdio', TOOLJET_URL: api.url, TOOLJET_PAT: 'unused',
        TOOLJET_CLAUDE_PAT: 'unused', TOOLJET_CLAUDE_DEPLOYMENT_URL: api.url, ...env },
    });
    let stdout = '';
    let repliedAt = 0;
    child.stderr.resume();
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (repliedAt || !stdout.includes('"id":2')) return;
      repliedAt = Date.now();
      child.stdin.end();
      if (stop) void exportedSpans(1).catch(() => undefined).then(() => child.kill());
    });
    child.stdin.write(messages.map((m) => JSON.stringify(m)).join('\n') + '\n');
    const [code] = await once(child, 'exit');
    for (const line of stdout.trim().split('\n')) expect(JSON.parse(line).jsonrpc).toBe('2.0');
    return { code, exitMs: Date.now() - repliedAt };
  }
  const claude = ['--import', 'tsx', 'src/claude.ts'];

  it.each([['src/index.ts', ['--import', 'tsx', 'src/index.ts']], ['src/claude.ts', claude], ['bundle/index.js', ['bundle/index.js']]])(
    '%s exports the call and keeps stdout clean', async (_name, args) => {
      await run(args, {}, args !== claude);
      expect(tools()).toMatchObject([{ name: 'tools/call get_runtime_info', traceId: traceId(4), parentSpanId: PARENT }]);
    }, 60_000);

  it.each([['down', () => 'http://127.0.0.1:9'], ['hanging', () => listen(createServer(() => undefined))],
    ['unroutable', () => 'http://10.255.255.1:4318'], ['invalid', () => 'not a url']])(
    'a collector that is %s holds up neither a reply nor the exit', async (_name, endpoint) => {
      const url = await endpoint();
      vi.stubEnv('OTEL_EXPORTER_OTLP_ENDPOINT', url);
      const client = await connect(async () => ({}));
      const started = Date.now();
      await client.callTool({ name: 'probe', arguments: {} });
      expect(Date.now() - started).toBeLessThan(1000);
      const { code, exitMs } = await run(claude, { OTEL_EXPORTER_OTLP_ENDPOINT: url });
      expect(code).toBe(0);
      expect(exitMs).toBeLessThan(5000);
    }, 60_000);
});
