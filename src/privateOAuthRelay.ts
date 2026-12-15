import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { callerAddress } from './oauthExchangeLimiter.js';
import { privateResourceId } from './privateOAuthResource.js';

export const RELAY_FRAME_LIMIT = 24 * 1024 * 1024;
export const RELAY_REPLY_LIMIT = 4 * 1024 * 1024;
export const RELAY_CALL_TIMEOUT = 120_000;
export interface RelayCall {
  token: string;
  workspace: string;
  body: unknown;
  protocol?: string;
}
export interface RelayReply { status: number; rawBody?: Buffer }
interface Peer {
  socket: WebSocket;
  issuer: string;
  address: string;
  alive: boolean;
  pending: Map<string, (reply: RelayReply) => void>;
}

// A route is a fingerprint of the installation credential and issuer. Knowing a team URL
// never grants a connector the ability to subscribe to that team, even after a restart.
export function createPrivateOAuthRelay(resource: URL, trustedProxyHops = 0) {
  const addressCounts = new Map<string, number>();
  const peers = new Map<string, Peer[]>();
  const server = new WebSocketServer({ noServer: true, maxPayload: RELAY_REPLY_LIMIT + 41, perMessageDeflate: false });
  const reservations = new Map<string, number>();
  const callerSlots = new Map<string, number>();
  const connectorSlots = new Map<string, number>();
  let reserved = 0;
  function releaseSlot(pool: Map<string, number>, key: string) {
    const remaining = pool.get(key)! - 1;
    if (remaining) pool.set(key, remaining);
    else pool.delete(key);
  }
  // Reserve before reading any HTTP body. Private tenants have their own bounded budget.
  function reserve(id: string, address: string, recentlyVerified: boolean) {
    const count = reservations.get(id) || 0;
    const peer = peers.get(id)?.find(candidate => candidate.socket.readyState === WebSocket.OPEN &&
      candidate.socket.bufferedAmount < RELAY_FRAME_LIMIT);
    if (!peer) return;
    const publisher = peer.address;
    const callers = callerSlots.get(address) || 0;
    const publishers = connectorSlots.get(publisher) || 0;
    if (count >= 3 || reserved >= 8 || callers >= 2 || publishers >= 3) return;
    // Keep room for established clients while first-time credentials await private validation.
    if (!recentlyVerified && (reserved >= 6 || count >= 2 || publishers >= 2)) return;
    callerSlots.set(address, callers + 1);
    connectorSlots.set(publisher, publishers + 1);
    reservations.set(id, count + 1);
    reserved++;
    return {
      call: (request: RelayCall, signal: AbortSignal) => call(peer, request, signal),
      release() {
        releaseSlot(reservations, id);
        releaseSlot(callerSlots, address);
        releaseSlot(connectorSlots, publisher);
        reserved--;
      },
    };
  }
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
        const peer: Peer = { socket: ws, issuer, address, alive: true, pending: new Map() };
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
          for (const finish of peer.pending.values()) finish({ status: 504 });
        });
        ws.on('message', (data, binary) => {
          if (!binary || !Buffer.isBuffer(data) || data.length < 41) return ws.terminate();
          if (!peer.pending.size) return;
          const header = /^([a-f0-9-]{36}) ([0-9]{3})\n$/.exec(data.toString('ascii', 0, 41));
          if (!header) return ws.terminate();
          // A completed request with no reply body has an unknown outcome.
          const status = data.length === 41 && header[2] === '200' ? 504 : Number(header[2]);
          const safe = [200, 202, 400, 401, 403, 404, 413, 429, 503, 504].includes(status) ? status : 503;
          peer.pending.get(header[1])?.({ status: safe, rawBody: safe === 200 ? data.subarray(41) : undefined });
        });
      });
    });
  }
  async function call(peer: Peer, request: RelayCall, signal: AbortSignal): Promise<RelayReply> {
    if (peer.socket.readyState !== WebSocket.OPEN || peer.socket.bufferedAmount >= RELAY_FRAME_LIMIT || signal.aborted) return unavailable;
    const correlation = randomUUID();
    const frame = JSON.stringify({ id: correlation, ...request });
    if (Buffer.byteLength(frame) > RELAY_FRAME_LIMIT) return { status: 413 };
    return new Promise(resolve => {
      const cancel = () => {
        if (peer.socket.readyState === WebSocket.OPEN) peer.socket.send(JSON.stringify({ cancel: correlation }));
        finish({ status: 504 });
      };
      const timer = setTimeout(cancel, RELAY_CALL_TIMEOUT).unref();
      function finish(reply: RelayReply) {
        if (!peer.pending.delete(correlation)) return;
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        resolve(reply);
      }
      signal.addEventListener('abort', cancel, { once: true });
      peer.pending.set(correlation, finish);
      peer.socket.send(frame, err => { if (err) cancel(); });
    });
  }
  return { attach, reserve, issuer: (id: string) => peers.get(id)?.[0]?.issuer };
}
