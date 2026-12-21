import { loadInstalledPacks } from './packCatalog.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ListResourcesRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { loadConfig, type Config, type RequestIdentity } from './config.js';
import { createAuth } from './auth.js';
import { createClient, type ToolJetClient } from './tooljetClient.js';
import { registerTools } from './tools/index.js';
import { refreshCatalogResources, registerCatalogResources, withoutPackVersions } from './catalogResources.js';
import { inPackSet, newPackSet, type PackSet } from './packScope.js';
import { SERVER_INFO } from './brand.js';
import { createProfileSession } from './profiles/session.js';
import { autoSetup } from './setup.js';
import { noCodeIdentity, resetCodeSession } from './tools/codeApp.js';
import { clearAppPlans } from './appPlanStore.js';

/**
 * One MCP server instance.
 *
 * `identity` scopes this instance to a single acting user — used by the shared HTTP transport, which
 * builds a fresh server per request so no credential is ever reused across users. Omitted for stdio,
 * where the process itself belongs to one build and the credential comes from its environment.
 */
/** Settles when the workspace's component packs are in the catalogue (or failed to load): the last server built. */
export let packsReady: Promise<string[]> = Promise.resolve([]);

/** How long a tool call, a resource read or a resource list waits for its workspace's packs before it answers with
 *  the offline catalogue. */
const PACKS_WAIT_MS = 8000;

/**
 * Every tool and resource handler of this server runs inside its own pack set (packScope.ts), after its workspace's
 * packs are read (bounded), so a request sees its own workspace's packs and never another's.
 */
function scopeHandlers(server: McpServer, packs: PackSet, ready: () => Promise<unknown>): void {
  // A stdio chat reads its packs again on every login, so the wait follows whichever read is current.
  const finished = new WeakSet<Promise<unknown>>();
  /** Waits (bounded) for the packs; true when they were read in time, false when the wait ran out first. */
  const settled = async (): Promise<boolean> => {
    const current = ready();
    if (finished.has(current)) return true;
    let timer: NodeJS.Timeout | undefined;
    const inTime = await Promise.race([
      current.then(() => (finished.add(current), true)),
      new Promise<boolean>((resolve) => (timer = setTimeout(() => resolve(false), PACKS_WAIT_MS))),
    ]);
    clearTimeout(timer);
    return inTime;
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
  // resources/list answers from each resource's registered metadata, and the catalog resources' data_version there
  // must name what a read of this server returns, packs included (catalogResources.ts re-lists once they are read).
  // The shared HTTP server builds a fresh server per request, so a list answered without this wait always predates
  // the packs: it advertised the data file's versions while every read (which waits) served the packs', and a client
  // that holds the two to each other (the agent's page compiler) refused the catalog on every workspace with packs.
  // When the wait runs out first, the versions the packs decide are left out of the list rather than guessed: a read
  // that comes after may already see the packs, and such a client then reads instead of matching a stale version.
  const protocol = server.server;
  const setRequestHandler = protocol.setRequestHandler.bind(protocol) as (...args: unknown[]) => unknown;
  (protocol as unknown as { setRequestHandler: unknown }).setRequestHandler = (schema: unknown, handler: (...a: unknown[]) => unknown) =>
    setRequestHandler(schema, methodOf(schema) !== LIST_RESOURCES ? handler : async (...a: unknown[]) => {
      const inTime = await settled();
      const listed = await inPackSet(packs, () => handler(...a));
      return inTime ? listed : withoutPackVersions(listed);
    });
}

/** Never rejects; a failed read yields no packs. */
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

const LIST_RESOURCES = ListResourcesRequestSchema.shape.method.value;
const methodOf = (schema: unknown): unknown => (schema as { shape?: { method?: { value?: unknown } } } | undefined)?.shape?.method?.value;

/**
 * `hosted`: this request came over HTTP, so only the credential it brought may act for it. On stdio the process belongs to
 * one build and its configured credential is that build's.
 */
export function buildServer(
  identity?: RequestIdentity,
  { hosted = false, requireIdentity = false, apiToolsOnly = false }: { hosted?: boolean; requireIdentity?: boolean; apiToolsOnly?: boolean } = {}
): McpServer {
  // requireIdentity: a shared server's request with no identity must never fall back to this process's credential.
  if (requireIdentity && !identity) throw new Error('This request names no user, and this server never acts with its own credential.');
  const config = loadConfig(identity);
  return createConfiguredServer(config, hosted
    ? { sessionToken: identity?.sessionToken, pat: identity?.pat }
    : { sessionToken: config.sessionToken, pat: config.pat }, apiToolsOnly);
}

/** Claude supplies a complete configuration without reading ambient credentials. */
export function buildConfiguredServer(config: Config): McpServer {
  return createConfiguredServer(config, { sessionToken: config.sessionToken, pat: config.pat });
}

function createConfiguredServer(config: Config, credential: { sessionToken?: string; pat?: string }, apiToolsOnly = false): McpServer {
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
  }, apiToolsOnly);
  inPackSet(packSet, () => registerCatalogResources(server));

  return server;
}

/** Never throws for a missing credential, so use_profile can bring it up without a restart. */
export function buildStdioServer(): McpServer {
  autoSetup();
  const packSet = newPackSet();
  let ready: Promise<string[]> = Promise.resolve([]);
  let logins = 0;
  // Tools close over this one client; every login refills it in place (createClient returns a fixed shape).
  const client = {} as ToolJetClient;
  const code = noCodeIdentity(client);
  const session = createProfileSession(({ config, auth, client: next }) => {
    Object.assign(client, next);
    Object.assign(code, {
      credential: { sessionToken: config.sessionToken, pat: config.pat },
      apiUrl: config.apiUrl,
      appUrl: config.appUrl,
      workspaceId: () => auth.getOrganizationId(),
    });
    resetCodeSession(code);
    clearAppPlans();
    const login = ++logins;
    inPackSet(Object.assign(packSet, newPackSet()), refreshCatalogResources);
    const fresh = newPackSet();
    ready = packsReady = readPacks(fresh, next).then((packs) => {
      // A slower read for an earlier login must not overwrite this one's packs.
      if (login === logins) inPackSet(Object.assign(packSet, fresh), refreshCatalogResources);
      return packs;
    });
  });
  const server = new McpServer(SERVER_INFO);
  scopeHandlers(server, packSet, () => ready);
  registerTools(server, client, undefined, code, false, session);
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
