/*
  OpenTelemetry traces, off unless ENABLE_OTEL=true: a SERVER span per tool call and a CLIENT span per ToolJet API
  request it makes. Spans are sent as OTLP/HTTP JSON without the SDK: nothing to load when off, nothing that can
  write to stdout (the stdio MCP channel), and the committed bundle stays small.
*/
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { TOOLJET_MCP_VERSION } from './runtimeFreshness.js';

type Attributes = Record<string, string | number>;

interface ToolCall {
  traceId: string;
  spanId: string;
  /** Trace flags of the caller; undefined when the call brought no valid traceparent. */
  callerFlags?: string;
  sampled: boolean;
  spans: object[];
  ended: boolean;
}

/** One POST per tool call, given up after this long: also the most an unfinished export can delay process exit. */
const EXPORT_TIMEOUT_MS = 2000;
const TRACEPARENT = /^00-(?!0{32})([0-9a-f]{32})-(?!0{16})([0-9a-f]{16})-([0-9a-f]{2})$/;
const calls = new AsyncLocalStorage<ToolCall>();
const newId = (bytes: number): string => randomBytes(bytes).toString('hex');

/** `k=v,k=v`, percent-encoded: the format of the OTEL_* list variables. */
const listFromEnv = (name: string): Record<string, string> =>
  Object.fromEntries((process.env[name] ?? '').split(',').filter((pair) => pair.includes('=')).map((pair) => {
    const at = pair.indexOf('=');
    return [pair.slice(0, at).trim(), decodeURIComponent(pair.slice(at + 1).trim())];
  }));

const toOtlp = (attributes: Attributes) => Object.entries(attributes).map(([key, value]) =>
  ({ key, value: typeof value === 'number' ? { intValue: String(value) } : { stringValue: value } }));

let warned = false;
function warnOnce(reason: string): void {
  if (!warned) console.error(`tooljet-mcp: traces not exported (${reason}); further failures are not logged`);
  warned = true;
}

function exportSpans(spans: object[]): void {
  try {
    const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318';
    const url = new URL(`${endpoint.replace(/\/+$/, '')}/v1/traces`);
    const resource: Attributes = { 'service.name': 'tooljet-mcp', 'service.version': TOOLJET_MCP_VERSION, ...listFromEnv('OTEL_RESOURCE_ATTRIBUTES') };
    if (process.env.OTEL_SERVICE_NAME) resource['service.name'] = process.env.OTEL_SERVICE_NAME;
    // Not fetch: an aborted fetch leaves its connection attempt open, which holds the process for 10 s.
    const req = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
      method: 'POST',
      headers: { ...listFromEnv('OTEL_EXPORTER_OTLP_HEADERS'), 'content-type': 'application/json' },
      signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS),
    }, (res) => {
      if (res.statusCode! >= 300) warnOnce(`HTTP ${res.statusCode}`);
      res.on('error', () => undefined).resume();
    });
    req.on('error', (err: NodeJS.ErrnoException) => warnOnce(err.code ?? err.name));
    req.end(JSON.stringify({ resourceSpans: [{
      resource: { attributes: toOtlp(resource) },
      scopeSpans: [{ scope: { name: 'tooljet-mcp', version: TOOLJET_MCP_VERSION }, spans }],
    }] }));
  } catch (err) {
    warnOnce(err instanceof Error ? err.name : 'error');
  }
}

/** Starts the clock; the returned function builds the finished span. `error.type` in the attributes marks a failure. */
function startSpan(name: string, kind: 2 | 3, ids: { traceId: string; spanId: string; parentSpanId?: string }, attributes: Attributes) {
  const start = Date.now();
  const clock = performance.now();
  const nanos = (ms: number): string => `${Math.round(ms * 1000)}000`;
  return () => ({
    ...ids, name, kind, startTimeUnixNano: nanos(start), endTimeUnixNano: nanos(start + performance.now() - clock),
    attributes: toOtlp(attributes), status: attributes['error.type'] ? { code: 2 } : {},
  });
}

/** Trace every tools/call this server handles, refused ones included. Call before registering tools. */
export function traceToolCalls(server: McpServer): void {
  if (process.env.ENABLE_OTEL !== 'true') return;
  type Handler = (request: { params: { name: string; _meta?: Record<string, unknown> } }, extra: unknown) => Promise<{ isError?: boolean }>;
  type Protocol = { setRequestHandler(schema: { shape?: { method?: { value?: unknown } } }, handler: Handler): void };
  const protocol = server.server as unknown as Protocol;
  const setRequestHandler = protocol.setRequestHandler.bind(protocol);
  protocol.setRequestHandler = (schema, handler) => setRequestHandler(schema, schema.shape?.method?.value !== 'tools/call' ? handler
    : async (request, extra) => {
      const { name, _meta } = request.params;
      const header = _meta?.traceparent;
      const parent = typeof header === 'string' ? TRACEPARENT.exec(header) : null;
      const call: ToolCall = {
        traceId: parent?.[1] ?? newId(16), spanId: newId(8), callerFlags: parent?.[3],
        sampled: !parent || (parseInt(parent[3], 16) & 1) === 1, spans: [], ended: false,
      };
      // The name is the caller's text until a tool matches it.
      const tool = /^[a-z][a-z0-9_]{0,63}$/.test(name) ? name : 'unknown';
      const attributes: Attributes = { 'gen_ai.operation.name': 'execute_tool', 'gen_ai.tool.name': tool };
      const end = startSpan(`tools/call ${tool}`, 2, { traceId: call.traceId, spanId: call.spanId, parentSpanId: parent?.[2] }, attributes);
      try {
        const result = await calls.run(call, () => handler(request, extra));
        if (result.isError) attributes['error.type'] = 'tool_error';
        return result;
      } catch (err) {
        attributes['error.type'] = err instanceof Error ? err.name : 'Error';
        throw err;
      } finally {
        call.ended = true;
        if (call.sampled) exportSpans([end(), ...call.spans]);
      }
    });
}

/** Some paths carry secrets (approval links) or the customer's table and column names: keep only plain route words. */
const maskedPath = (url: string): string =>
  new URL(url).pathname.split('/').map((part, i, parts) =>
    (/^([a-z]+([-_][a-z]+)*|v\d)?$/.test(part) && !/^(table|column)$/.test(parts[i - 1] ?? '') ? part : '{id}')).join('/');

/** `fetch` for the ToolJet API only: spans for requests made inside a traced tool call, and the caller's trace passed on. */
export function tracedFetch(fetchImpl: typeof fetch): typeof fetch {
  return async (input, init) => {
    const call = calls.getStore();
    if (!call) return fetchImpl(input, init);
    const spanId = newId(8);
    const method = init?.method ?? 'GET';
    const attributes: Attributes = { 'http.request.method': method, 'url.path': maskedPath(String(input)) };
    const end = startSpan(method, 3, { traceId: call.traceId, spanId, parentSpanId: call.spanId }, attributes);
    try {
      const res = call.callerFlags === undefined ? await fetchImpl(input, init)
        : await fetchWithTrace(fetchImpl, input, init, `00-${call.traceId}-${spanId}-${call.callerFlags}`);
      attributes['http.response.status_code'] = res.status;
      if (res.status >= 400) attributes['error.type'] = String(res.status);
      return res;
    } catch (err) {
      const { name, cause } = err as { name?: string; cause?: { code?: string } };
      attributes['error.type'] = cause?.code ?? name ?? 'Error';
      throw err;
    } finally {
      if (call.ended && call.sampled) exportSpans([end()]);
      else call.spans.push(end());
    }
  };
}

/** Only a caller's trace is passed on: the ToolJet server may be a customer's own, so its address proves nothing. */
async function fetchWithTrace(fetchImpl: typeof fetch, input: Parameters<typeof fetch>[0], init: RequestInit | undefined, traceparent: string): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('traceparent', traceparent);
  if (init?.redirect && init.redirect !== 'follow') return fetchImpl(input, { ...init, headers });
  const res = await fetchImpl(input, { ...init, headers, redirect: 'manual' });
  if (![301, 302, 303, 307, 308].includes(res.status)) return res;
  // fetch would repeat the header at a redirect's target, so follow it here, by fetch's own rules, without one.
  const location = res.headers.get('location');
  if (!location) return res;
  await res.body?.cancel();
  const target = new URL(location, String(input));
  const next: RequestInit = { ...init };
  const nextHeaders = new Headers(init?.headers);
  if (target.origin !== new URL(String(input)).origin) for (const name of ['authorization', 'cookie']) nextHeaders.delete(name);
  const method = (init?.method ?? 'GET').toUpperCase();
  if ((res.status === 303 && method !== 'HEAD') || (res.status < 303 && method === 'POST')) {
    next.method = 'GET';
    delete next.body;
    for (const name of ['content-type', 'content-length', 'content-encoding', 'content-language', 'content-location']) nextHeaders.delete(name);
  }
  return fetchImpl(target, { ...next, headers: nextHeaders });
}
