import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { callerAddress } from './oauthExchangeLimiter.js';
import { privateResourceId } from './privateOAuthResource.js';

export const RELAY_FRAME_LIMIT = 24 * 1024 * 1024;
export const RELAY_CALL_TIMEOUT = 120_000;
export interface RelayCall {
  token: string;
  workspace: string;
  body: unknown;
  protocol?: string;
}
export interface RelayReply { status: number; body?: unknown }
interface Peer {
  socket: WebSocket;
  issuer: string;
  alive: boolean;
  pending: Map<string, (reply: RelayReply) => void>;
}

// A route is a fingerprint of the installation credential and issuer. Knowing a team URL
// never grants a connector the ability to subscribe to that team, even after a restart.
export function createPrivateOAuthRelay(resource: URL, trustedProxyHops = 0) {
  const addressCounts = new Map<string, number>();
  const peers = new Map<string, Peer[]>();
  const server = new WebSocketServer({ noServer: true, maxPayload: RELAY_FRAME_LIMIT, perMessageDeflate: false });
  let pending = 0;
  const unavailable = { status: 503 };
  function attach(http: Server) {
    const heartbeat = setInterval(() => {
      for (const set of peers.values()) for (const peer of set) {
        if (!peer.alive) peer.socket.terminate();
        else { peer.alive = false; peer.socket.ping(); }
      }
    }, 30_000).unref();
    http.once('close', () => {
      clearInterval(heartbeat);
      for (const socket of server.clients) socket.terminate();
      server.close();
    });
    http.on('upgrade', (req, socket, head) => {
      const path = resource.pathname.replace(/\/$/, '') + '/instances/';
      const id = req.url?.startsWith(path) && /^([a-f0-9]{64})\/connect$/.exec(req.url.slice(path.length))?.[1];
      const credential = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '')?.[1];
      const issuer = req.headers['x-tooljet-issuer'];
      if (!id || !credential || req.headers.origin || typeof issuer !== 'string' || issuer.length > 2048 ||
          privateResourceId(issuer, credential) !== id) return socket.destroy();
      let endpoint: URL;
      try { endpoint = new URL(issuer); } catch { return socket.destroy(); }
      const local = resource.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
      if ((endpoint.protocol !== 'https:' && !(local && endpoint.protocol === 'http:')) ||
          endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.href !== issuer ||
          !endpoint.pathname.endsWith('/api/mcp-oauth')) return socket.destroy();
      const set = peers.get(id) || [];
      const address = callerAddress(req, trustedProxyHops);
      if (server.clients.size >= 1024 || set.length >= 8 || (addressCounts.get(address) || 0) >= 32) return socket.destroy();
      server.handleUpgrade(req, socket, head, ws => {
        const peer: Peer = { socket: ws, issuer, alive: true, pending: new Map() };
        addressCounts.set(address, (addressCounts.get(address) || 0) + 1);
        set.push(peer);
        peers.set(id, set);
        ws.on('error', () => ws.terminate());
        ws.on('pong', () => { peer.alive = true; });
        ws.on('close', () => {
          const remaining = addressCounts.get(address)! - 1;
          if (remaining) addressCounts.set(address, remaining);
          else addressCounts.delete(address);
          set.splice(set.indexOf(peer), 1);
          if (!set.length) peers.delete(id);
          for (const finish of peer.pending.values()) finish(unavailable);
        });
        ws.on('message', (data, binary) => {
          if (binary) return ws.terminate();
          // A timed-out operation may finish after its caller disconnected.
          if (!peer.pending.size) return;
          try {
            const reply = JSON.parse(data.toString());
            if (!reply || typeof reply.id !== 'string' ||
                ![200, 202, 400, 401, 403, 404, 413, 429, 503].includes(reply.status)) return ws.terminate();
            peer.pending.get(reply.id)?.({ status: reply.status, body: reply.body });
          } catch { ws.terminate(); }
        });
      });
    });
  }
  async function call(id: string, request: RelayCall, signal: AbortSignal): Promise<RelayReply> {
    const peer = peers.get(id)?.find(p => p.socket.readyState === WebSocket.OPEN && p.pending.size < 8 &&
      p.socket.bufferedAmount < RELAY_FRAME_LIMIT);
    if (!peer || pending >= 64 || signal.aborted) return unavailable;
    const correlation = randomUUID();
    const frame = JSON.stringify({ id: correlation, ...request });
    if (Buffer.byteLength(frame) > RELAY_FRAME_LIMIT) return { status: 413 };
    pending++;
    return new Promise(resolve => {
      const cancel = () => finish(unavailable);
      const timer = setTimeout(cancel, RELAY_CALL_TIMEOUT).unref();
      function finish(reply: RelayReply) {
        if (!peer!.pending.delete(correlation)) return;
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        pending--;
        resolve(reply);
      }
      signal.addEventListener('abort', cancel, { once: true });
      peer.pending.set(correlation, finish);
      peer.socket.send(frame, err => { if (err) cancel(); });
    });
  }
  return { attach, call, issuer: (id: string) => peers.get(id)?.[0]?.issuer };
}
