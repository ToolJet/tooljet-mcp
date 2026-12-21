#!/usr/bin/env node
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { buildServer, buildStdioServer, buildUnconfiguredServer, packsReady } from './server.js';
import { CLI_MIN_NODE, CLI_WORDS } from './cli/words.js';
import { isLoopbackHost, readJsonBody } from './httpServer.js';
import { refuseForeignRequest } from './requestOrigin.js';
import { startPrivateConnector } from './privateOAuthConnector.js';
import { createOAuthHttpServer, oauthHttpOptionsFromEnv } from './oauthHttp.js';
import { bearerValue, checkBearerToken } from './httpAuth.js';
import { isBuildToken, mintAuthorized, mintBuildToken, mintSecret, resolveBuildToken, revokeBuildToken } from './buildTokens.js';
import {
  allowedApiOrigins,
  ALLOWED_API_ORIGINS_VAR,
  BASE_URL_HEADER,
  env,
  identityFromHeaders,
  PAT_HEADER,
  SESSION_TOKEN_HEADER,
  type RequestIdentity,
} from './config.js';

/** Upper bound on one MCP request body (a large lint_app_spec plan with seed rows stays far below it). */
const MAX_REQUEST_BODY_BYTES = 64 * 1024 * 1024;

export interface GatewayHttpServer {
  server: Server;
  /** Whether this instance came up in gateway mode (MCP_SHARED_TOKEN set) or direct mode. */
  gatewayMode: boolean;
}

/**
 * Build the gateway/direct-mode HTTP server (all request-handling logic), without binding a port.
 * Split out from serveHttp so tests can start it on an ephemeral port and exercise the real gates —
 * bearer auth, the user-session requirement, the request-URL requirement — with real HTTP requests,
 * the same way httpServer.ts's createHttpMcpServer is tested.
 */
export function createGatewayHttpServer({ bindHost }: { bindHost?: string } = {}): GatewayHttpServer {
  const oauth = oauthHttpOptionsFromEnv();
  if (oauth) return { server: createOAuthHttpServer(oauth), gatewayMode: false };
  const sharedToken = process.env.MCP_SHARED_TOKEN;

  /* Two deployment shapes, told apart by whether a shared token is configured.

     GATEWAY mode (MCP_SHARED_TOKEN set) — staging and cloud. One server fronts every user of the
     instance and is reachable off-box, so the bearer gate is what keeps strangers out. The caller is
     ToolJet's AI shim, and the acting user arrives per request in the session headers.

     DIRECT mode (no shared token) — a developer or coding agent running this server themselves.
     There is no shim to authenticate and no shared credential to protect: the caller's own PAT is
     both the proof and the identity, and ToolJet validates it on every call. Binds loopback by
     default precisely because that token now travels over the wire. */
  const gatewayMode = Boolean(sharedToken);

  /* Gateway mode serves EVERY user, so the acting user must arrive per request, always: a request
     that named nobody used to fall back to a TOOLJET_PAT configured on the process (unless
     MCP_REQUIRE_USER_SESSION was set), acting as the operator for whoever held the shared bearer.
     The process credential never acts for a gateway request now. Direct mode is exempt: its whole
     point is that one operator's own credential drives the server. */
  const requireUserSession = gatewayMode;

  /* Same idea, for the target backend rather than the acting user: gateway mode can serve many
     different ToolJet backends, so a deployment can demand every request name its own via
     x-tooljet-url rather than silently writing into this process's static TOOLJET_URL. */
  const requireRequestUrl = gatewayMode && /^(1|true|yes|on)$/i.test(process.env.MCP_REQUIRE_REQUEST_URL ?? '');

  /* Direct mode bound beyond loopback (MCP_HTTP_HOST): the process's TOOLJET_PAT would act for anyone who can reach
     the port, so every request must bring its own credential, which ToolJet checks. On loopback it stays the
     operator's own server, where the configured credential is theirs. */
  const requireRequestCredential = !gatewayMode && bindHost !== undefined && !isLoopbackHost(bindHost);

  /* DNS rebinding: a web page whose host name resolves to this machine could drive a loopback server with the
     operator's PAT. Every request must name this server in Host, and a browser's Origin must be local or allowed
     (requestOrigin.ts). The address is the one serveHttp listens on when none is configured. */
  const listenHost = bindHost ?? (gatewayMode ? '0.0.0.0' : '127.0.0.1');

  /** POST mints a build token for the caller's own session; DELETE revokes one. Authorised by the
   *  mint secret, and the minted identity comes from this request's own headers, so a caller can only
   *  name the user it could already act as. Absent secret means the route does not exist. */
  const handleBuildTokenRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const secret = mintSecret();
    const json = (status: number, body: unknown): void => {
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    };
    if (!secret) {
      json(404, { error: 'Not found' });
      return;
    }
    if (!mintAuthorized(req.headers.authorization, secret)) {
      json(401, { error: 'Build tokens require the mint secret as a bearer.' });
      return;
    }
    if (req.method === 'DELETE') {
      const token = req.headers['x-tooljet-build-token'];
      json(200, { revoked: revokeBuildToken(Array.isArray(token) ? token[0] : token) });
      return;
    }
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST, DELETE');
      json(405, { error: 'Method not allowed' });
      return;
    }

    let identity: RequestIdentity | undefined;
    try {
      identity = await identityFromHeaders(req.headers, { allowPat: false });
    } catch (err) {
      json(400, { error: err instanceof Error ? err.message : 'Invalid identity headers' });
      return;
    }
    if (!identity?.sessionToken || !identity.workspaceId) {
      json(400, {
        error: `A build token names a signed-in user: send ${SESSION_TOKEN_HEADER} with x-tooljet-workspace-id.`,
      });
      return;
    }

    let ttlMs: number | undefined;
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      if (chunks.length) {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { ttl_seconds?: number };
        if (typeof body?.ttl_seconds === 'number') ttlMs = body.ttl_seconds * 1000;
      }
    } catch {
      /* no body, or not JSON: the default TTL applies */
    }

    const minted = mintBuildToken(identity, ttlMs);
    json(200, { token: minted.token, expires_at: new Date(minted.expiresAt).toISOString() });
  };

  const httpServer = createServer(async (req, res) => {
    if (refuseForeignRequest(req, res, { bindHost: listenHost })) return;
    const requestPath = new URL(req.url ?? '/', 'http://localhost').pathname;
    const bearer = bearerValue(req.headers.authorization);

    /* Exchange a caller's own session for a token that names one build. A hosted harness holds the
       MCP connection itself and cannot carry identity headers (a service-origin transport rejects
       them), so this is how the acting user reaches us through it — see src/buildTokens.ts. The
       route authenticates itself with the mint secret, so it sits ahead of the caller gate. */
    if (requestPath === '/build-token') {
      await handleBuildTokenRequest(req, res);
      return;
    }

    /* A build token authenticates the caller AND names the user, so it stands in for the shared
       token. Unknown or expired is refused outright: falling through would silently downgrade the
       request to the server's own credential and mis-attribute every write it makes. */
    let buildIdentity: RequestIdentity | undefined;
    if (isBuildToken(bearer)) {
      buildIdentity = resolveBuildToken(bearer);
      if (!buildIdentity) {
        res.writeHead(401, { 'Content-Type': 'text/plain' }).end('Build token is unknown or expired.');
        return;
      }
    }

    // The bearer token authenticates the CALLER (that it is the trusted AI shim). The identity
    // headers below say which user it is acting for. Checked first: an unauthenticated caller must
    // never be able to name a user.
    if (gatewayMode && !buildIdentity && !checkBearerToken(req.headers.authorization, sharedToken as string)) {
      res.writeHead(401, { 'Content-Type': 'text/plain' }).end('Unauthorized');
      return;
    }

    let identity: RequestIdentity | undefined = buildIdentity;
    try {
      // Gateway mode serves every user, so only a ToolJet-minted session may name the actor.
      if (!identity) identity = await identityFromHeaders(req.headers, { allowPat: !gatewayMode });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid identity headers';
      res.writeHead(400, { 'Content-Type': 'text/plain' }).end(message);
      return;
    }

    if (!gatewayMode && !identity) {
      // Accept the PAT from Authorization as well as its own header: clients that cannot set
      // arbitrary headers can almost always set a bearer token. In gateway mode Authorization is
      // already spoken for by the shared token, which is why this is direct-mode only.
      if (bearer) identity = { pat: bearer };
    }

    // Whether this request actually named an acting user — NOT whether `identity` is merely
    // truthy. A request that sent only x-tooljet-url (no session, no PAT) produces a truthy
    // `identity` too, and treating that as "a user was named" would let it walk straight past the
    // check below with nobody actually signed in.
    const hasUserCredential = Boolean(identity?.pat || identity?.sessionToken);

    // Old ToolJet versions send no session at all — bypassed only for a Gateway-verified customer,
    // never a blanket bypass, since upgrading is the real fix.
    if (!hasUserCredential && requireUserSession && !identity?.customerVerified) {
      res
        .writeHead(400, { 'Content-Type': 'text/plain' })
        .end(
          `This server acts only on behalf of a signed-in user: send the ${SESSION_TOKEN_HEADER} ` +
            'header (with x-tooljet-workspace-id). Refusing rather than using a shared identity.'
        );
      return;
    }

    if (!identity?.apiUrl && !identity?.customerVerified && requireRequestUrl) {
      res
        .writeHead(400, { 'Content-Type': 'text/plain' })
        .end(
          `This server acts only on the backend named in the request: send the ${BASE_URL_HEADER} ` +
            'header. Refusing rather than falling back to a fixed TOOLJET_URL.'
        );
      return;
    }

    // Direct mode with nothing to act as: no PAT on the request and none in the environment (or one that may not be
    // used off loopback). Say so in the response rather than letting buildServer throw into a bare 500.
    if (!gatewayMode && !hasUserCredential && (requireRequestCredential || !(process.env.TOOLJET_PAT || process.env.TOOLJET_SESSION_TOKEN))) {
      res
        .writeHead(401, { 'Content-Type': 'text/plain' })
        .end(
          `No ToolJet credential. Send your personal access token as \`Authorization: Bearer <token>\` ` +
            `or in the ${PAT_HEADER} header${requireRequestCredential ? '' : ', or set TOOLJET_PAT on this server'}. Create a token in ` +
            'ToolJet under Settings → Access tokens.'
        );
      return;
    }

    // Stateless means no session to stream notifications on or to delete, so only POST is served. A GET used to
    // open an SSE stream that never ended, holding a whole server until the client hung up; clients open one per
    // connection, and enough of them took the hosted server past its heap limit. 405 is the spec's answer for a
    // server that offers no GET stream, and clients carry on without one.
    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json', Allow: 'POST' }).end(JSON.stringify({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Method not allowed: this server is stateless and serves POST only.' },
        id: null,
      }));
      return;
    }

    // Stateless: a fresh server+transport per request. A shared McpServer only tolerates
    // one `initialize` handshake for its whole lifetime — reusing one across independent
    // dev clients breaks every client after the first. It also means `identity` cannot leak
    // between users: nothing built here outlives the response.
    // resources/read is answered with one JSON body instead of an SSE stream: a catalog resource can be larger than
    // the 1 MiB some clients accept for a single server-sent event (the Python MCP SDK's default), and a JSON body has
    // no such cap. Every other request keeps its SSE stream. Reading the body here means handing it to the transport
    // parsed; a body that is not JSON gets the transport's own parse error.
    let parsedBody: unknown;
    if (req.method === 'POST' && /^application\/json\b/i.test(req.headers['content-type'] ?? '')) {
      try {
        parsedBody = await readJsonBody(req, MAX_REQUEST_BODY_BYTES);
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({
          jsonrpc: '2.0',
          error: { code: -32700, message: `Parse error: ${err instanceof Error ? err.message : 'invalid JSON'}` },
          id: null,
        }));
        return;
      }
    }
    const readsResource = !!parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody) &&
      (parsedBody as { method?: unknown }).method === 'resources/read';

    // A gateway request always names its user (checked above), so this process's own credential never acts for it.
    const server = buildServer(identity, { hosted: true, requireIdentity: gatewayMode });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: readsResource });
    res.on('close', () => {
      transport.close();
      server.close();
    });

    server
      .connect(transport)
      .then(() => transport.handleRequest(req, res, parsedBody))
      .catch((err) => {
        console.error('tooljet-mcp: request failed', err);
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'text/plain' }).end('Internal Server Error');
        }
      });
  });

  return { server: httpServer, gatewayMode };
}

async function serveHttp(): Promise<void> {
  const port = Number(process.env.PORT ?? 8787);

  // Fail at startup, not on the first request that happens to hit a bad entry: a misconfigured
  // MCP_ALLOWED_API_ORIGINS should surface where an operator is looking, right after they set it.
  try {
    allowedApiOrigins();
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`tooljet-mcp: invalid ${ALLOWED_API_ORIGINS_VAR}: ${reason}`);
  }

  const { server: httpServer, gatewayMode } = createGatewayHttpServer({ bindHost: process.env.MCP_HTTP_HOST });
  const host = process.env.MCP_HTTP_HOST ?? (gatewayMode ? '0.0.0.0' : '127.0.0.1');

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, host, resolve);
  });
  console.error(
    `tooljet-mcp: listening on http://${host}:${port} (${process.env.MCP_OAUTH_ENABLED === 'true' ? 'OAuth' : gatewayMode ? 'gateway' : 'direct'} mode)`
  );
}

async function main(): Promise<void> {
  if (process.argv[2] === '--private-oauth-connector') {
    const options = oauthHttpOptionsFromEnv();
    const credential = process.env.TOOLJET_MCP_INSTALLATION_KEY;
    if (!options || !credential) throw new Error('Private OAuth connector settings are missing');
    const close = await startPrivateConnector(options, credential);
    const shutdown = () => {
      process.removeListener('disconnect', shutdown);
      close();
      if (process.connected) process.disconnect?.();
    };
    if (process.send) {
      process.once('disconnect', shutdown);
      if (!process.connected) shutdown();
    }
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
    return;
  }

  // `tj` enters here too: branch before any transport claims stdout for JSON-RPC.
  if (CLI_WORDS.has(process.argv[2] ?? '')) {
    // The CLI ships as its own file, so the server never loads its prompt library, which needs a newer Node.
    const [major, minor] = process.versions.node.split('.').map(Number);
    const [needMajor, needMinor] = CLI_MIN_NODE;
    if (major < needMajor || (major === needMajor && minor < needMinor)) {
      console.error(`tj needs Node.js ${needMajor}.${needMinor} or newer; this is ${process.version}. The ToolJet MCP server itself still runs on it.`);
      process.exit(1);
    }
    const { runCli } = await import('./cli/index.js');
    await runCli(process.argv.slice(2));
    return;
  }

  if (process.env.MCP_TRANSPORT === 'http') {
    await serveHttp();
    return;
  }

  /* A missing credential must not kill the process here. Exiting before the handshake leaves the
     client no channel to report on, so it surfaces as a bare -32603 while the actionable reason
     reaches only this stderr. Hand back a server that says why instead. */
  let server: McpServer;
  try {
    // ToolJet's in-product builder passes a session token and gets the plain server: no profiles, no installs.
    server = env('TOOLJET_SESSION_TOKEN') ? buildServer() : buildStdioServer();
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`tooljet-mcp: ${reason}`);
    server = buildUnconfiguredServer(reason);
  }
  // The catalogue includes the workspace's component packs before the first tool call (bounded: a slow server must
  // not stall the handshake; the offline catalogue stands in).
  await Promise.race([packsReady, new Promise((r) => setTimeout(r, 8000))]);
  await server.connect(new StdioServerTransport());
}

/**
 * Whether this module is the actual CLI entrypoint, not merely imported (tests import
 * createGatewayHttpServer, which would otherwise fire main() as a side effect). A raw string compare
 * against import.meta.url breaks on a path with a space (different escaping) or a symlinked launch
 * dir (import.meta.url resolves through it, argv[1] doesn't) — realpathSync on both sides avoids both.
 */
function isEntrypoint(): boolean {
  const invoked = process.argv[1];
  if (!invoked) return false;
  try {
    return realpathSync(invoked) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    // argv[1] doesn't resolve to a real file (invoked via -e, a REPL, or something unusual) — not
    // "run me directly" in the sense this guard cares about.
    return false;
  }
}

if (isEntrypoint()) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
