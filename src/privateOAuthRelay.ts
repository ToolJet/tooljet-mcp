import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { callerAddress } from './oauthExchangeLimiter.js';
import { verifyPrivateEnrollment, type PrivateEnrollment, type EnrollmentCheck } from './privateOAuthEnrollment.js';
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
  customerId: string;
  expiresAt: number;
  alive: boolean;
  pending: Map<string, (reply: RelayReply) => void>;
}

// A route is a fingerprint of the installation credential and issuer. Knowing a team URL
// never grants a connector the ability to subscribe to that team, even after a restart.
export function createPrivateOAuthRelay(resource: URL, trustedProxyHops = 0, verify = verifyPrivateEnrollment) {
  const customerPeers = new Map<string, number>();
  const peers = new Map<string, Peer[]>();
  const server = new WebSocketServer({ noServer: true, maxPayload: RELAY_REPLY_LIMIT + 41, perMessageDeflate: false });
  const callerSlots = new Map<string, number>();
  const customerSlots = new Map<string, number>();
  function verificationPool(total: number, perGroup: number) {
    const pending = new Map<string, number>();
    let active = 0;
    return async (enrollment: PrivateEnrollment, group: string): Promise<EnrollmentCheck> => {
      const count = pending.get(group) || 0;
      if (count >= perGroup || active >= total) return 'unavailable';
      pending.set(group, count + 1);
      active++;
      try { return await verify(enrollment); }
      catch { return 'unavailable'; }
      finally { active--; releaseSlot(pending, group); }
    };
  }
  // Unknown connectors cannot consume the capacity reserved for maintaining active leases.
  const checkAdmission = verificationPool(32, 4);
  const checkRenewal = verificationPool(16, 2);
  let reserved = 0;
  function releaseSlot(pool: Map<string, number>, key: string) {
    const remaining = pool.get(key)! - 1;
    if (remaining) pool.set(key, remaining);
    else pool.delete(key);
  }
  // Reserve before reading any HTTP body. Private tenants have their own bounded budget.
  function reserve(id: string, address: string, recentlyVerified: boolean) {
    const peer = peers.get(id)?.find(candidate => candidate.expiresAt > Date.now() && candidate.socket.readyState === WebSocket.OPEN &&
      candidate.socket.bufferedAmount < RELAY_FRAME_LIMIT);
    if (!peer) return;
    const caller = peer.customerId + ':' + address;
    const callers = callerSlots.get(caller) || 0;
    const customer = customerSlots.get(peer.customerId) || 0;
    // Cloned or re-enrolled installations share their verified customer's three slots.
    // The replica ceiling bounds memory even when many licensed customers arrive together.
    if (customer >= 3 || reserved >= 16 || callers >= 2) return;
    if (!recentlyVerified && (reserved >= 14 || customer >= 2)) return;
    callerSlots.set(caller, callers + 1);
    customerSlots.set(peer.customerId, customer + 1);
    reserved++;
    return {
      call: (request: RelayCall, signal: AbortSignal) => call(peer, request, signal, recentlyVerified ? RELAY_CALL_TIMEOUT : 30_000),
      release() {
        releaseSlot(callerSlots, caller);
        releaseSlot(customerSlots, peer.customerId);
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
    let closed = false;
    http.once('close', () => {
      closed = true;
      clearInterval(heartbeat);
      for (const socket of server.clients) socket.terminate();
      server.close();
    });
    http.on('upgrade', async (req, socket, head) => {
      const path = resource.pathname.replace(/\/$/, '') + '/instances/';
      const id = req.url?.startsWith(path) && /^([a-f0-9]{64})\/connect$/.exec(req.url.slice(path.length))?.[1];
      const credential = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '')?.[1];
      const issuer = req.headers['x-tooljet-issuer'];
      const customerId = req.headers['x-tooljet-enrollment-customer'];
      const proof = req.headers['x-tooljet-enrollment-proof'];
      if (typeof customerId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(customerId) ||
          typeof proof !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(proof)) return socket.destroy();
      if (!id || !credential || req.headers.origin || typeof issuer !== 'string' || issuer.length > 2048 ||
          privateResourceId(issuer, credential) !== id) return socket.destroy();
      let endpoint: URL;
      try { endpoint = new URL(issuer); } catch { return socket.destroy(); }
      const local = resource.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
      if ((endpoint.protocol !== 'https:' && !(local && endpoint.protocol === 'http:')) ||
          endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.href !== issuer ||
          !endpoint.pathname.endsWith('/api/mcp-oauth')) return socket.destroy();
      const address = callerAddress(req, trustedProxyHops);
      const enrollment = { customerId, proof, resource: resource.href.replace(/\/$/, '') + '/instances/' + id, issuer };
      const onError = () => socket.destroy();
      socket.on('error', onError);
      const expiresAt = await checkAdmission(enrollment, address);
      socket.removeListener('error', onError);
      if (closed || socket.destroyed || typeof expiresAt !== 'number' || expiresAt <= Date.now()) return socket.destroy();
      // Read the current set after the asynchronous license verification.
      const set = peers.get(id) || [];
      if (server.clients.size >= 1024 || set.length >= 8 || (customerPeers.get(customerId) || 0) >= 16) return socket.destroy();
      server.handleUpgrade(req, socket, head, ws => {
        const peer: Peer = { socket: ws, issuer, customerId, expiresAt, alive: true, pending: new Map() };
        let renew: NodeJS.Timeout;
        let deadline: NodeJS.Timeout;
        function expire() {
          peer.expiresAt = 0;
          ws.terminate();
        }
        function scheduleRenewal(retry = false) {
          const remaining = peer.expiresAt - Date.now();
          if (remaining <= 0) return expire();
          clearTimeout(deadline);
          deadline = setTimeout(expire, remaining).unref();
          const delay = retry ? 3000 + Math.floor(Math.random() * 2000) : Math.max(5000, Math.floor(remaining * 0.75));
          if (delay >= remaining) return;
          renew = setTimeout(async () => {
            const result = await checkRenewal(enrollment, peer.customerId);
            if (ws.readyState !== WebSocket.OPEN) return;
            const now = Date.now();
            if (peer.expiresAt <= now || result === 'denied' || (typeof result === 'number' && result <= now)) return expire();
            // An inconclusive check can retry only within the previously granted lease.
            if (typeof result === 'number') peer.expiresAt = result;
            scheduleRenewal(result === 'unavailable');
          }, delay).unref();
        }
        scheduleRenewal();
        customerPeers.set(customerId, (customerPeers.get(customerId) || 0) + 1);
        set.push(peer);
        peers.set(id, set);
        ws.on('error', () => ws.terminate());
        ws.on('pong', () => { peer.alive = true; });
        ws.on('close', () => {
          clearTimeout(renew);
          clearTimeout(deadline);
          releaseSlot(customerPeers, customerId);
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
  async function call(peer: Peer, request: RelayCall, signal: AbortSignal, timeout: number): Promise<RelayReply> {
    if (peer.expiresAt <= Date.now() || peer.socket.readyState !== WebSocket.OPEN || peer.socket.bufferedAmount >= RELAY_FRAME_LIMIT || signal.aborted) return unavailable;
    const correlation = randomUUID();
    const frame = JSON.stringify({ id: correlation, ...request });
    if (Buffer.byteLength(frame) > RELAY_FRAME_LIMIT) return { status: 413 };
    return new Promise(resolve => {
      const cancel = () => {
        if (peer.socket.readyState === WebSocket.OPEN) peer.socket.send(JSON.stringify({ cancel: correlation }));
        finish({ status: 504 });
      };
      const timer = setTimeout(cancel, timeout).unref();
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
  return { attach, reserve, issuer: (id: string) => peers.get(id)?.find(peer => peer.expiresAt > Date.now())?.issuer };
}
