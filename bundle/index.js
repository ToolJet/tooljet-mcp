#!/usr/bin/env node
import { createRequire } from "node:module";
import { o as oauthHttpOptionsFromEnv, b as buildServer, a as buildStdioServer, c as buildUnconfiguredServer, p as packsReady, d as privateResourceId, e as createOAuthHttpServer, i as import_websocket, R as RELAY_FRAME_LIMIT, S as StreamableHTTPServerTransport, f as privateAccessTokenFor, g as RELAY_REPLY_LIMIT, h as RELAY_CALL_TIMEOUT } from "./chunk-BnPVvYOV.js";
import { b7 as env, bA as allowedApiOrigins, bB as ALLOWED_API_ORIGINS_VAR, bC as identityFromHeaders, bD as SESSION_TOKEN_HEADER, bE as BASE_URL_HEADER, bF as PAT_HEADER } from "./chunk-C_H7AB5S.js";
import "./chunk-DFROtuTj.js";
import "./chunk-B3kH3ld-.js";
import "./chunk-BiFh0y9w.js";
import "./chunk-BFO6IWWa.js";
import { a1 as JSONRPCMessageSchema } from "./chunk-DeAmDNcw.js";
import "./chunk-CQPgSsZs.js";
import "./chunk-BXNSt2Ud.js";
import "./chunk-DYMoYZtX.js";
import "./chunk-Qm79MIwb.js";
import "./chunk-CWytz7qW.js";
import "./chunk-D_ELp21B.js";
import "./chunk-Dl4aQ0Qc.js";
import "./chunk-CT0RDQsB.js";
import "./chunk-BgnlQnay.js";
import "./chunk-DrNzFh_I.js";
import "./chunk-W619mM9r.js";
import "./chunk-Cfg7K0J-.js";
import "./chunk-45FxU6ak.js";
import "./chunk-BdLT8mj-.js";
import "./chunk-Biq-LW6M.js";
import "./chunk-CGnViTgh.js";
import "./chunk-CO9OCTUf.js";
import { createServer } from "node:http";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import process$1 from "node:process";
import { timingSafeEqual, randomBytes } from "node:crypto";
import "node:net";
import "node:path";
import "node:async_hooks";
import "node:os";
import "node:fs/promises";
import "node:child_process";
import "node:vm";
import "node:util";
import "node:http2";
import "node:stream";
import "node:dns/promises";
createRequire(import.meta.url);
var STDIO_DEFAULT_MAX_BUFFER_SIZE = 10 * 1024 * 1024;
var ReadBuffer = class {
  constructor(options) {
    this._maxBufferSize = options?.maxBufferSize ?? STDIO_DEFAULT_MAX_BUFFER_SIZE;
  }
  append(chunk) {
    const newSize = (this._buffer?.length ?? 0) + chunk.length;
    if (newSize > this._maxBufferSize) {
      this.clear();
      throw new Error(`ReadBuffer exceeded maximum size of ${this._maxBufferSize} bytes`);
    }
    this._buffer = this._buffer ? Buffer.concat([this._buffer, chunk]) : chunk;
  }
  readMessage() {
    if (!this._buffer) {
      return null;
    }
    const index = this._buffer.indexOf("\n");
    if (index === -1) {
      return null;
    }
    const line = this._buffer.toString("utf8", 0, index).replace(/\r$/, "");
    this._buffer = this._buffer.subarray(index + 1);
    return deserializeMessage(line);
  }
  clear() {
    this._buffer = void 0;
  }
};
function deserializeMessage(line) {
  return JSONRPCMessageSchema.parse(JSON.parse(line));
}
function serializeMessage(message) {
  return JSON.stringify(message) + "\n";
}
var StdioServerTransport = class {
  constructor(_stdin = process$1.stdin, _stdout = process$1.stdout, options) {
    this._stdin = _stdin;
    this._stdout = _stdout;
    this._started = false;
    this._ondata = (chunk) => {
      try {
        this._readBuffer.append(chunk);
        this.processReadBuffer();
      } catch (error) {
        this.onerror?.(error);
        this.close().catch(() => {
        });
      }
    };
    this._onerror = (error) => {
      this.onerror?.(error);
    };
    this._readBuffer = new ReadBuffer({ maxBufferSize: options?.maxBufferSize });
  }
  /**
   * Starts listening for messages on stdin.
   */
  async start() {
    if (this._started) {
      throw new Error("StdioServerTransport already started! If using Server class, note that connect() calls start() automatically.");
    }
    this._started = true;
    this._stdin.on("data", this._ondata);
    this._stdin.on("error", this._onerror);
  }
  processReadBuffer() {
    while (true) {
      try {
        const message = this._readBuffer.readMessage();
        if (message === null) {
          break;
        }
        this.onmessage?.(message);
      } catch (error) {
        this.onerror?.(error);
      }
    }
  }
  async close() {
    this._stdin.off("data", this._ondata);
    this._stdin.off("error", this._onerror);
    const remainingDataListeners = this._stdin.listenerCount("data");
    if (remainingDataListeners === 0) {
      this._stdin.pause();
    }
    this._readBuffer.clear();
    this.onclose?.();
  }
  send(message) {
    return new Promise((resolve) => {
      const json = serializeMessage(message);
      if (this._stdout.write(json)) {
        resolve();
      } else {
        this._stdout.once("drain", resolve);
      }
    });
  }
};
var CLI_WORDS = /* @__PURE__ */ new Set(["cli", "auth", "agents", "install", "uninstall", "doctor", "help", "--help", "-h", "version", "--version"]);
var CLI_MIN_NODE = [20, 12];
function checkBearerToken(authHeader, expectedToken) {
  if (!authHeader)
    return false;
  const [scheme, token] = authHeader.split(" ");
  if (scheme !== "Bearer" || !token || token.length !== expectedToken.length)
    return false;
  return timingSafeEqual(Buffer.from(token), Buffer.from(expectedToken));
}
function bearerValue(authHeader) {
  if (!authHeader)
    return void 0;
  const [scheme, token] = authHeader.split(" ");
  return scheme === "Bearer" && token ? token : void 0;
}
var BUILD_TOKEN_PREFIX = "tjb_";
var DEFAULT_TTL_MS = 2 * 60 * 60 * 1e3;
var MAX_TTL_MS = 6 * 60 * 60 * 1e3;
var SWEEP_EVERY_MS = 5 * 60 * 1e3;
var store = /* @__PURE__ */ new Map();
var lastSweep = 0;
function sweep(now) {
  if (now - lastSweep < SWEEP_EVERY_MS)
    return;
  lastSweep = now;
  for (const [token, entry] of store) {
    if (entry.expiresAt <= now)
      store.delete(token);
  }
}
function isBuildToken(value) {
  return typeof value === "string" && value.startsWith(BUILD_TOKEN_PREFIX);
}
function mintBuildToken(identity, ttlMs = DEFAULT_TTL_MS) {
  const now = Date.now();
  sweep(now);
  const ttl = Math.min(Math.max(ttlMs, 6e4), MAX_TTL_MS);
  const token = `${BUILD_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  const expiresAt = now + ttl;
  store.set(token, { identity, expiresAt });
  return { token, expiresAt };
}
function resolveBuildToken(token) {
  if (!isBuildToken(token))
    return void 0;
  const now = Date.now();
  sweep(now);
  const entry = store.get(token);
  if (!entry)
    return void 0;
  if (entry.expiresAt <= now) {
    store.delete(token);
    return void 0;
  }
  return entry.identity;
}
function revokeBuildToken(token) {
  if (!isBuildToken(token))
    return false;
  return store.delete(token);
}
function mintSecret(env2 = process.env) {
  const secret = env2.MCP_BUILD_TOKEN_SECRET?.trim() || env2.TOOLJET_MCP_TOKEN?.trim();
  return secret || void 0;
}
function mintAuthorized(authHeader, secret) {
  if (!authHeader)
    return false;
  const [scheme, token] = authHeader.split(" ");
  if (scheme !== "Bearer" || !token)
    return false;
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
var list = (value) => (value ?? "").split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean);
var bare = (host) => host.trim().toLowerCase().replace(/^\[|\]$/g, "");
function hostName(header) {
  const value = header.trim().toLowerCase();
  if (value.startsWith("["))
    return value.slice(1, value.indexOf("]") > 0 ? value.indexOf("]") : void 0);
  const colon = value.lastIndexOf(":");
  return colon > 0 && value.indexOf(":") === colon ? value.slice(0, colon) : value;
}
function isLoopbackName(name) {
  const host = bare(name);
  return host === "localhost" || host.endsWith(".localhost") || host === "::1" || /^127(\.\d{1,3}){3}$/.test(host) || /^::ffff:127(\.\d{1,3}){3}$/.test(host);
}
var isWildcard = (bind) => ["0.0.0.0", "::", "[::]", ""].includes(bare(bind));
function foreignRequest(req, { bindHost, env: env2 = process.env }) {
  const allowedHosts = list(env2.MCP_ALLOWED_HOSTS).map((entry) => hostName(entry));
  const ownHost = isWildcard(bindHost) ? void 0 : bare(bindHost);
  const known = (name) => isLoopbackName(name) || name === ownHost || allowedHosts.includes(name);
  const hostHeader = req.headers.host;
  if (hostHeader && (!isWildcard(bindHost) || allowedHosts.length)) {
    const name = hostName(hostHeader);
    if (!known(name))
      return `Host "${hostHeader.slice(0, 100)}" is not this server`;
  }
  const origin = req.headers.origin;
  if (origin !== void 0) {
    if (list(env2.MCP_ALLOWED_ORIGINS).includes(origin.trim().toLowerCase()))
      return void 0;
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      return `Origin "${String(origin).slice(0, 100)}" is not allowed`;
    }
    if (!known(bare(parsed.hostname)))
      return `Origin "${origin.slice(0, 100)}" is not allowed`;
  }
  return void 0;
}
function refuseForeignRequest(req, res, policy) {
  const why = foreignRequest(req, policy);
  if (!why)
    return false;
  if (!res.headersSent) {
    res.writeHead(403, { "content-type": "application/json" }).end(JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32e3, message: `Forbidden: ${why}. Set MCP_ALLOWED_HOSTS or MCP_ALLOWED_ORIGINS to allow it.` },
      id: null
    }));
  }
  return true;
}
async function readJsonBody(req, maxBodyBytes) {
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buffer.length;
    if (totalBytes > maxBodyBytes) {
      throw new Error(`Request body exceeds ${maxBodyBytes} bytes`);
    }
    chunks.push(buffer);
  }
  if (chunks.length === 0)
    throw new Error("Request body is required");
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
function isLoopbackHost(host) {
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "::1" || /^127(\.\d{1,3}){3}$/.test(h) || /^::ffff:127(\.\d{1,3}){3}$/.test(h);
}
async function startPrivateConnector(options, credential) {
  const resource = new URL(options.resourceUrl);
  if (!resource.pathname.endsWith("/instances/" + privateResourceId(options.issuer, credential))) {
    throw new Error("Private connector resource does not match its installation key");
  }
  const remote = new URL(resource.href + "/connect");
  remote.protocol = resource.protocol === "https:" ? "wss:" : "ws:";
  const server = createOAuthHttpServer({ ...options, privateWorker: true });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const local = "http://127.0.0.1:" + server.address().port + resource.pathname;
  let socket;
  let retry;
  let closed = false;
  let delay = 1e3;
  const active = /* @__PURE__ */ new Map();
  async function handle(ws, message) {
    if (typeof message?.cancel === "string") {
      active.get(message.cancel)?.abort();
      return;
    }
    const { id, token, workspace, body, protocol } = message;
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id) || typeof workspace !== "string" || !/^[A-Za-z0-9_-]{0,128}$/.test(workspace))
      return ws.terminate();
    const suffix = workspace ? "/" + workspace : "";
    const reply = (status, json = Buffer.alloc(0)) => {
      if (ws.readyState !== import_websocket.default.OPEN)
        return;
      if (ws.bufferedAmount > RELAY_FRAME_LIMIT)
        return ws.terminate();
      ws.send(Buffer.concat([Buffer.from(id + " " + status + "\n"), json]));
    };
    if (typeof token !== "string" || !privateAccessTokenFor(token, resource.href + suffix))
      return reply(401);
    if (ws.bufferedAmount > RELAY_REPLY_LIMIT)
      return reply(503);
    if (active.size >= 8 || active.has(id))
      return reply(429);
    const controller = new AbortController();
    active.set(id, controller);
    try {
      const response = await fetch(local + suffix, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(RELAY_CALL_TIMEOUT - 5e3)]),
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...typeof protocol === "string" && /^\d{4}-\d{2}-\d{2}$/.test(protocol) ? { "mcp-protocol-version": protocol } : {}
        },
        body: JSON.stringify(body)
      });
      if (!response.ok) {
        await response.body?.cancel();
        return reply(response.status);
      }
      if (response.status === 202) {
        await response.body?.cancel();
        return reply(202);
      }
      const reader = response.body.getReader();
      const chunks = [];
      let bytes = 0;
      for (; ; ) {
        const result = await reader.read();
        if (result.done)
          break;
        bytes += result.value.length;
        if (bytes > RELAY_REPLY_LIMIT) {
          await reader.cancel();
          return reply(504);
        }
        chunks.push(result.value);
      }
      if (!bytes)
        return reply(504);
      reply(200, Buffer.concat(chunks));
    } catch {
      reply(504);
    } finally {
      active.delete(id);
    }
  }
  function connect() {
    if (closed)
      return;
    const ws = socket = new import_websocket.default(remote, {
      headers: { authorization: "Bearer " + credential, "x-tooljet-issuer": options.issuer },
      followRedirects: false,
      handshakeTimeout: 1e4,
      perMessageDeflate: false,
      maxPayload: RELAY_FRAME_LIMIT
    });
    ws.on("open", () => {
      delay = 1e3;
    });
    ws.on("error", () => ws.terminate());
    ws.on("message", (data, binary) => {
      if (binary)
        return ws.terminate();
      try {
        void handle(ws, JSON.parse(data.toString())).catch(() => ws.terminate());
      } catch {
        ws.terminate();
      }
    });
    ws.on("close", () => {
      for (const request of active.values())
        request.abort();
      if (closed)
        return;
      retry = setTimeout(connect, delay + Math.random() * 500);
      delay = Math.min(delay * 2, 3e4);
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
var MAX_REQUEST_BODY_BYTES = 64 * 1024 * 1024;
function createGatewayHttpServer({ bindHost } = {}) {
  const oauth = oauthHttpOptionsFromEnv();
  if (oauth)
    return { server: createOAuthHttpServer(oauth), gatewayMode: false };
  const sharedToken = process.env.MCP_SHARED_TOKEN;
  const gatewayMode = Boolean(sharedToken);
  const requireUserSession = gatewayMode;
  const requireRequestUrl = gatewayMode && /^(1|true|yes|on)$/i.test(process.env.MCP_REQUIRE_REQUEST_URL ?? "");
  const requireRequestCredential = !gatewayMode && bindHost !== void 0 && !isLoopbackHost(bindHost);
  const listenHost = bindHost ?? (gatewayMode ? "0.0.0.0" : "127.0.0.1");
  const handleBuildTokenRequest = async (req, res) => {
    const secret = mintSecret();
    const json = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    };
    if (!secret) {
      json(404, { error: "Not found" });
      return;
    }
    if (!mintAuthorized(req.headers.authorization, secret)) {
      json(401, { error: "Build tokens require the mint secret as a bearer." });
      return;
    }
    if (req.method === "DELETE") {
      const token = req.headers["x-tooljet-build-token"];
      json(200, { revoked: revokeBuildToken(Array.isArray(token) ? token[0] : token) });
      return;
    }
    if (req.method !== "POST") {
      res.setHeader("allow", "POST, DELETE");
      json(405, { error: "Method not allowed" });
      return;
    }
    let identity;
    try {
      identity = await identityFromHeaders(req.headers, { allowPat: false });
    } catch (err) {
      json(400, { error: err instanceof Error ? err.message : "Invalid identity headers" });
      return;
    }
    if (!identity?.sessionToken || !identity.workspaceId) {
      json(400, {
        error: `A build token names a signed-in user: send ${SESSION_TOKEN_HEADER} with x-tooljet-workspace-id.`
      });
      return;
    }
    let ttlMs;
    try {
      const chunks = [];
      for await (const chunk of req)
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      if (chunks.length) {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (typeof body?.ttl_seconds === "number")
          ttlMs = body.ttl_seconds * 1e3;
      }
    } catch {
    }
    const minted = mintBuildToken(identity, ttlMs);
    json(200, { token: minted.token, expires_at: new Date(minted.expiresAt).toISOString() });
  };
  const httpServer = createServer(async (req, res) => {
    if (refuseForeignRequest(req, res, { bindHost: listenHost }))
      return;
    const requestPath = new URL(req.url ?? "/", "http://localhost").pathname;
    const bearer = bearerValue(req.headers.authorization);
    if (requestPath === "/build-token") {
      await handleBuildTokenRequest(req, res);
      return;
    }
    let buildIdentity;
    if (isBuildToken(bearer)) {
      buildIdentity = resolveBuildToken(bearer);
      if (!buildIdentity) {
        res.writeHead(401, { "Content-Type": "text/plain" }).end("Build token is unknown or expired.");
        return;
      }
    }
    if (gatewayMode && !buildIdentity && !checkBearerToken(req.headers.authorization, sharedToken)) {
      res.writeHead(401, { "Content-Type": "text/plain" }).end("Unauthorized");
      return;
    }
    let identity = buildIdentity;
    try {
      if (!identity)
        identity = await identityFromHeaders(req.headers, { allowPat: !gatewayMode });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid identity headers";
      res.writeHead(400, { "Content-Type": "text/plain" }).end(message);
      return;
    }
    if (!gatewayMode && !identity) {
      if (bearer)
        identity = { pat: bearer };
    }
    const hasUserCredential = Boolean(identity?.pat || identity?.sessionToken);
    if (!hasUserCredential && requireUserSession && !identity?.customerVerified) {
      res.writeHead(400, { "Content-Type": "text/plain" }).end(`This server acts only on behalf of a signed-in user: send the ${SESSION_TOKEN_HEADER} header (with x-tooljet-workspace-id). Refusing rather than using a shared identity.`);
      return;
    }
    if (!identity?.apiUrl && !identity?.customerVerified && requireRequestUrl) {
      res.writeHead(400, { "Content-Type": "text/plain" }).end(`This server acts only on the backend named in the request: send the ${BASE_URL_HEADER} header. Refusing rather than falling back to a fixed TOOLJET_URL.`);
      return;
    }
    if (!gatewayMode && !hasUserCredential && (requireRequestCredential || !(process.env.TOOLJET_PAT || process.env.TOOLJET_SESSION_TOKEN))) {
      res.writeHead(401, { "Content-Type": "text/plain" }).end(`No ToolJet credential. Send your personal access token as \`Authorization: Bearer <token>\` or in the ${PAT_HEADER} header${requireRequestCredential ? "" : ", or set TOOLJET_PAT on this server"}. Create a token in ToolJet under Settings \u2192 Access tokens.`);
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(405, { "Content-Type": "application/json", Allow: "POST" }).end(JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32e3, message: "Method not allowed: this server is stateless and serves POST only." },
        id: null
      }));
      return;
    }
    let parsedBody;
    if (req.method === "POST" && /^application\/json\b/i.test(req.headers["content-type"] ?? "")) {
      try {
        parsedBody = await readJsonBody(req, MAX_REQUEST_BODY_BYTES);
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({
          jsonrpc: "2.0",
          error: { code: -32700, message: `Parse error: ${err instanceof Error ? err.message : "invalid JSON"}` },
          id: null
        }));
        return;
      }
    }
    const readsResource = !!parsedBody && typeof parsedBody === "object" && !Array.isArray(parsedBody) && parsedBody.method === "resources/read";
    const server = buildServer(identity, { hosted: true, requireIdentity: gatewayMode });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: void 0, enableJsonResponse: readsResource });
    res.on("close", () => {
      transport.close();
      server.close();
    });
    server.connect(transport).then(() => transport.handleRequest(req, res, parsedBody)).catch((err) => {
      console.error("tooljet-mcp: request failed", err);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "text/plain" }).end("Internal Server Error");
      }
    });
  });
  return { server: httpServer, gatewayMode };
}
async function serveHttp() {
  const port = Number(process.env.PORT ?? 8787);
  try {
    allowedApiOrigins();
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`tooljet-mcp: invalid ${ALLOWED_API_ORIGINS_VAR}: ${reason}`);
  }
  const { server: httpServer, gatewayMode } = createGatewayHttpServer({ bindHost: process.env.MCP_HTTP_HOST });
  const host = process.env.MCP_HTTP_HOST ?? (gatewayMode ? "0.0.0.0" : "127.0.0.1");
  await new Promise((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(port, host, resolve);
  });
  console.error(`tooljet-mcp: listening on http://${host}:${port} (${process.env.MCP_OAUTH_ENABLED === "true" ? "OAuth" : gatewayMode ? "gateway" : "direct"} mode)`);
}
async function main() {
  if (process.argv[2] === "--private-oauth-connector") {
    const options = oauthHttpOptionsFromEnv();
    const credential = process.env.TOOLJET_MCP_INSTALLATION_KEY;
    if (!options || !credential)
      throw new Error("Private OAuth connector settings are missing");
    const close = await startPrivateConnector(options, credential);
    const shutdown = () => {
      process.removeListener("disconnect", shutdown);
      close();
      if (process.connected)
        process.disconnect?.();
    };
    if (process.send) {
      process.once("disconnect", shutdown);
      if (!process.connected)
        shutdown();
    }
    process.once("SIGTERM", shutdown);
    process.once("SIGINT", shutdown);
    return;
  }
  if (CLI_WORDS.has(process.argv[2] ?? "")) {
    const [major, minor] = process.versions.node.split(".").map(Number);
    const [needMajor, needMinor] = CLI_MIN_NODE;
    if (major < needMajor || major === needMajor && minor < needMinor) {
      console.error(`tj needs Node.js ${needMajor}.${needMinor} or newer; this is ${process.version}. The ToolJet MCP server itself still runs on it.`);
      process.exit(1);
    }
    const { runCli } = await import("./chunk-a6JJtuJ1.js");
    await runCli(process.argv.slice(2));
    return;
  }
  if (process.env.MCP_TRANSPORT === "http") {
    await serveHttp();
    return;
  }
  let server;
  try {
    server = env("TOOLJET_SESSION_TOKEN") ? buildServer() : buildStdioServer();
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`tooljet-mcp: ${reason}`);
    server = buildUnconfiguredServer(reason);
  }
  await Promise.race([packsReady, new Promise((r) => setTimeout(r, 8e3))]);
  await server.connect(new StdioServerTransport());
}
function isEntrypoint() {
  const invoked = process.argv[1];
  if (!invoked)
    return false;
  try {
    return realpathSync(invoked) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}
if (isEntrypoint()) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
export {
  createGatewayHttpServer
};
