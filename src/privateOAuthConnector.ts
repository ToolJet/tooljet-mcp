import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { createOAuthHttpServer, type OAuthHttpOptions } from './oauthHttp.js';
import { privateAccessTokenFor, privateResourceId } from './privateOAuthResource.js';
import { RELAY_CALL_TIMEOUT, RELAY_FRAME_LIMIT, RELAY_REPLY_LIMIT } from './privateOAuthRelay.js';

// Only MCP POSTs to this process's loopback listener. No destination, method, session
// header or filesystem path can be selected by the hosted service.
export async function startPrivateConnector(options: OAuthHttpOptions, credential: string,
  enrollment: { customerId: string; proof: string }) {
  const resource = new URL(options.resourceUrl);
  if (!resource.pathname.endsWith('/instances/' + privateResourceId(options.issuer, credential))) {
    throw new Error('Private connector resource does not match its installation key');
  }
  const remote = new URL(resource.href + '/connect');
  remote.protocol = resource.protocol === 'https:' ? 'wss:' : 'ws:';
  const server = createOAuthHttpServer({ ...options, privateWorker: true });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const local = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + resource.pathname;
  let socket: WebSocket;
  let retry: NodeJS.Timeout;
  let closed = false;
  let delay = 1000;
  const active = new Map<string, AbortController>();
  async function handle(ws: WebSocket, message: any) {
    if (typeof message?.cancel === 'string') {
      active.get(message.cancel)?.abort();
      return;
    }
    const { id, token, workspace, body, protocol } = message;
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id) ||
        typeof workspace !== 'string' || !/^[A-Za-z0-9_-]{0,128}$/.test(workspace)) return ws.terminate();
    const suffix = workspace ? '/' + workspace : '';
    const reply = (status: number, json: Buffer = Buffer.alloc(0)) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      // Allow already-running calls to finish on a slow uplink. Keep a hard socket
      // ceiling even if the hosted peer continues sending work while overloaded.
      if (ws.bufferedAmount > RELAY_FRAME_LIMIT) return ws.terminate();
      ws.send(Buffer.concat([Buffer.from(id + ' ' + status + '\n'), json]));
    };
    if (typeof token !== 'string' || !privateAccessTokenFor(token, resource.href + suffix)) return reply(401);
    if (ws.bufferedAmount > RELAY_REPLY_LIMIT) return reply(503);
    if (active.size >= 8 || active.has(id)) return reply(429);
    const controller = new AbortController();
    active.set(id, controller);
    try {
      const response = await fetch(local + suffix, {
        method: 'POST', redirect: 'error', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(RELAY_CALL_TIMEOUT - 5000)]),
        headers: {
          authorization: 'Bearer ' + token, 'content-type': 'application/json', accept: 'application/json, text/event-stream',
          ...(typeof protocol === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(protocol) ? { 'mcp-protocol-version': protocol } : {}),
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) { await response.body?.cancel(); return reply(response.status); }
      if (response.status === 202) { await response.body?.cancel(); return reply(202); }
      const reader = response.body!.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      for (;;) {
        const result = await reader.read();
        if (result.done) break;
        bytes += result.value.length;
        if (bytes > RELAY_REPLY_LIMIT) { await reader.cancel(); return reply(504); }
        chunks.push(result.value);
      }
      if (!bytes) return reply(504);
      reply(200, Buffer.concat(chunks));
    } catch { reply(504); }
    finally { active.delete(id); }
  }
  function connect() {
    if (closed) return;
    const ws = socket = new WebSocket(remote, {
      headers: {
        authorization: 'Bearer ' + credential, 'x-tooljet-issuer': options.issuer,
        'x-tooljet-enrollment-customer': enrollment.customerId, 'x-tooljet-enrollment-proof': enrollment.proof,
      },
      followRedirects: false, handshakeTimeout: 10000, perMessageDeflate: false, maxPayload: RELAY_FRAME_LIMIT,
    });
    ws.on('open', () => { delay = 1000; });
    ws.on('error', () => ws.terminate());
    ws.on('message', (data, binary) => {
      if (binary) return ws.terminate();
      try { void handle(ws, JSON.parse(data.toString())).catch(() => ws.terminate()); }
      catch { ws.terminate(); }
    });
    ws.on('close', () => {
      for (const request of active.values()) request.abort();
      if (closed) return;
      retry = setTimeout(connect, delay + Math.random() * 500);
      delay = Math.min(delay * 2, 30000);
    });
  }
  connect();
  return () => {
    closed = true;
    clearTimeout(retry);
    socket?.terminate();
    server.closeAllConnections();
    server.close();
  };
}
