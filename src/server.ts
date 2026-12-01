import { loadInstalledPacks } from './packCatalog.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { loadConfig, type Config, type RequestIdentity } from './config.js';
import { createAuth } from './auth.js';
import { createClient, type ToolJetClient } from './tooljetClient.js';
import { registerTools } from './tools/index.js';
import { refreshCatalogResources, registerCatalogResources } from './catalogResources.js';
import { inPackSet, newPackSet, type PackSet } from './packScope.js';
import { SERVER_INFO } from './brand.js';
import { createProfileSession } from './profiles/session.js';
import { autoSetup } from './setup.js';
import { resetCodeSession, type CodeContext } from './tools/codeApp.js';

/**
 * One MCP server instance.
 *
 * `identity` scopes this instance to a single acting user — used by the shared HTTP transport, which
 * builds a fresh server per request so no credential is ever reused across users. Omitted for stdio,
 * where the process itself belongs to one build and the credential comes from its environment.
 */
/** Settles when the workspace's component packs are in the catalogue (or failed to load): the last server built. */
export let packsReady: Promise<string[]> = Promise.resolve([]);

/** How long a tool call waits for its workspace's packs before it runs with the offline catalogue. */
const PACKS_WAIT_MS = 8000;

/**
 * Every tool and resource handler of this server runs inside its own pack set (packScope.ts), after its workspace's
 * packs are read (bounded), so a request sees its own workspace's packs and never another's.
 */
function scopeHandlers(server: McpServer, packs: PackSet, ready: () => Promise<unknown>): void {
  const settled = async (): Promise<void> => {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([ready(), new Promise((resolve) => (timer = setTimeout(resolve, PACKS_WAIT_MS)))]);
    clearTimeout(timer);
  };
  const registerTool = server.registerTool.bind(server) as (...args: unknown[]) => unknown;
  (server as unknown as { registerTool: unknown }).registerTool = (name: string, config: unknown, callback: (...args: unknown[]) => unknown) =>
    registerTool(name, config, async (...args: unknown[]) => {
      await settled();
      return inPackSet(packs, () => callback(...args));
    });
  const registerResource = server.registerResource.bind(server) as (...args: unknown[]) => unknown;
  (server as unknown as { registerResource: unknown }).registerResource = (...args: unknown[]) => {
    const callback = args[args.length - 1] as (...a: unknown[]) => unknown;
    return registerResource(...args.slice(0, -1), async (...a: unknown[]) => {
      await settled();
      return inPackSet(packs, () => callback(...a));
    });
  };
}

/** Reads the workspace's component packs into `packSet`; settles (never rejects) even when the read fails. */
function readPacks(packSet: PackSet, client: ToolJetClient): Promise<string[]> {
  return inPackSet(packSet, () =>
    loadInstalledPacks(() => client.listComponentLibraries(), () => client.listBuiltinPacks())
      .then((packs) => {
        if (packs.length) {
          refreshCatalogResources();
          console.error(`tooljet-mcp: component packs: ${packs.join(', ')}`);
        }
        return packs;
      })
      .catch((err) => {
        console.error(`tooljet-mcp: component packs not read: ${err instanceof Error ? err.message : String(err)}`);
        return [] as string[];
      })
  );
}

/**
 * `hosted`: this request came over HTTP, so only the credential it brought may act for it. On stdio the process belongs to
 * one build and its configured credential is that build's.
 */
export function buildServer(
  identity?: RequestIdentity,
  { hosted = false, requireIdentity = false }: { hosted?: boolean; requireIdentity?: boolean } = {}
): McpServer {
  // requireIdentity: a shared server's request with no identity must never fall back to this process's credential.
  if (requireIdentity && !identity) throw new Error('This request names no user, and this server never acts with its own credential.');
  const config = loadConfig(identity);
  return createConfiguredServer(config, hosted
    ? { sessionToken: identity?.sessionToken, pat: identity?.pat }
    : { sessionToken: config.sessionToken, pat: config.pat });
}

/** Claude supplies a complete configuration without reading ambient credentials. */
export function buildConfiguredServer(config: Config): McpServer {
  return createConfiguredServer(config, { sessionToken: config.sessionToken, pat: config.pat });
}

function createConfiguredServer(config: Config, credential: { sessionToken?: string; pat?: string }): McpServer {
  const auth = createAuth(config);
  const client = createClient(auth, config);
  // The workspace's component packs join this server's catalogue once read (packCatalog.ts, packScope.ts); index.ts
  // waits for it on stdio, and each tool call waits for it (bounded) on HTTP.
  const packSet = newPackSet();
  const ready = readPacks(packSet, client);
  packsReady = ready;

  const server = new McpServer(SERVER_INFO);
  scopeHandlers(server, packSet, () => ready);

  registerTools(server, client, undefined, {
    client,
    workspaceId: () => auth.getOrganizationId(),
    credential,
    apiUrl: config.apiUrl,
    appUrl: config.appUrl,
  });
  inPackSet(packSet, () => registerCatalogResources(server));

  return server;
}

/** Server for one chat. Never throws for a missing credential, so use_profile can start it without a restart. */
export function buildStdioServer(): McpServer {
  autoSetup();
  const packSet = newPackSet();
  let ready: Promise<string[]> = Promise.resolve([]);
  let logins = 0;
  // The client is set below, once the session exists; every login refills the rest.
  const code = { workspaceId: async () => '', apiUrl: '', appUrl: '' } as CodeContext;
  // Runs for the start-up login, the agent's own default after the handshake, and use_profile.
  const session = createProfileSession(({ config, auth, client }) => {
    Object.assign(code, {
      credential: { sessionToken: config.sessionToken, pat: config.pat },
      apiUrl: config.apiUrl,
      appUrl: config.appUrl,
      workspaceId: () => auth.getOrganizationId(),
    });
    resetCodeSession(code);
    const login = ++logins;
    inPackSet(Object.assign(packSet, newPackSet()), refreshCatalogResources);
    const next = newPackSet();
    ready = packsReady = readPacks(next, client).then((packs) => {
      // A slower read for an earlier login must not overwrite this one's packs.
      if (login === logins) inPackSet(Object.assign(packSet, next), refreshCatalogResources);
      return packs;
    });
  });
  code.client = session.client;
  const server = new McpServer(SERVER_INFO);
  scopeHandlers(server, packSet, () => ready);
  registerTools(server, session.client, undefined, code, session);
  inPackSet(packSet, () => registerCatalogResources(server));
  // The client names itself in the handshake, before any tool call.
  server.server.oninitialized = () => session.onClient(server.server.getClientVersion()?.name);
  return server;
}

/**
 * A server that completes the MCP handshake but can do no work, carrying the reason.
 *
 * Exiting the process on a config error instead means the client never gets a channel to report
 * on: it sees a bare transport failure (-32603) while the actual reason — always actionable, e.g.
 * "set TOOLJET_PAT" — reaches nothing but this process's stderr. That turns a thirty-second fix
 * into an outage nobody can diagnose from where they are standing. Handshaking and then refusing
 * loudly puts the reason in front of the person who can act on it.
 */
export function buildUnconfiguredServer(reason: string): McpServer {
  const message = `tooljet-mcp cannot reach ToolJet: ${reason}`;
  const server = new McpServer(
    SERVER_INFO,
    { instructions: `${message}\n\nFix the configuration and restart this server; no tools will work until then.` }
  );
  server.registerTool(
    'tooljet_status',
    {
      title: 'ToolJet Connection Status',
      description: 'Why this ToolJet MCP server is not configured, and how to fix it.',
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async () => ({ content: [{ type: 'text' as const, text: message }], isError: true })
  );
  return server;
}
