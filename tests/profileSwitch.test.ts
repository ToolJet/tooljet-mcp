import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildStdioServer } from '../src/server.js';
import { saveStore } from '../src/profiles/store.js';
import { TOOLJET_MCP_VERSION } from '../src/runtimeFreshness.js';

/*
  A stdio chat starts on the shared default, then moves to its agent's own default right after the handshake. The
  start-up workspace's pack read can still be running then: when it answers last, it must not put its packs back.
*/
const library = (pack: string, component: string) => ({
  id: 'aaaaaaaa-0000-4000-8000-00000000000a', name: pack, correlationId: 'c', revisions: [{ version: '1.0.0' }],
  manifest: { manifestVersion: 2, pack, components: { [component]: { usage: `${pack} only` } } },
});

const backend = (libraries: unknown[], workspace: string, delayMs: number) =>
  createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/api/personal-access-tokens/session') return res.end(JSON.stringify({ authToken: 'jwt', organizationId: workspace }));
    if (req.url === '/api/custom-component-libraries') return void setTimeout(() => res.end(JSON.stringify(libraries)), delayMs);
    res.statusCode = 404;
    res.end('{}');
  });

const ENV_KEYS = ['TOOLJET_MCP_HOME', 'TOOLJET_MCP_NO_AUTO_SETUP', 'TOOLJET_CREDENTIALS_FILE', 'TOOLJET_PAT', 'TOOLJET_SESSION_TOKEN',
  'TOOLJET_URL', 'TOOLJET_DEPLOYMENT_URL', 'TOOLJET_APP_URL', 'TOOLJET_PROFILE'];
const servers: Server[] = [];
const urls: Record<string, string> = {};
let dir: string;

beforeAll(async () => {
  for (const [name, server] of [['start', backend([library('startpack', 'Old')], 'ws-start', 300)], ['own', backend([library('ownpack', 'New')], 'ws-own', 0)]] as const) {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    servers.push(server);
    urls[name] = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  for (const key of ENV_KEYS) delete process.env[key];
  dir = mkdtempSync(join(tmpdir(), 'tj-switch-'));
  process.env.TOOLJET_MCP_HOME = join(dir, 'home');
  process.env.TOOLJET_MCP_NO_AUTO_SETUP = '1';
  process.env.TOOLJET_CREDENTIALS_FILE = join(dir, 'tooljet-login.json');
});
afterAll(() => {
  for (const server of servers) server.close();
  for (const key of ENV_KEYS) delete process.env[key];
  rmSync(dir, { recursive: true, force: true });
});

const catalogText = async (client: Client) => {
  const result = await client.callTool({ name: 'get_component_catalog', arguments: {} });
  return { text: (result.content as Array<{ text: string }>)[0]!.text, profile: (result._meta as { tooljet_profile?: { name: string } })?.tooljet_profile?.name };
};

describe('switching profile in a stdio chat', () => {
  it("keeps only the new workspace's packs, even when the old workspace answers last", async () => {
    saveStore({
      version: TOOLJET_MCP_VERSION, active: 'start', agentDefaults: { codex: 'own' },
      profiles: { start: { url: urls.start!, pat: 'tj_pat_start' }, own: { url: urls.own!, pat: 'tj_pat_own' } },
    });
    const mcp = buildStdioServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await mcp.connect(serverTransport);
    const client = new Client({ name: 'codex-mcp-client', version: '1' });
    await client.connect(clientTransport);

    const first = await catalogText(client);
    expect(first.profile).toBe('own');
    expect(first.text).toMatch(/Lib_ownpack_New/);
    expect(first.text).not.toMatch(/startpack/);

    await new Promise((resolve) => setTimeout(resolve, 500)); // the start-up read answers now
    const later = await catalogText(client);
    expect(later.text).toMatch(/Lib_ownpack_New/);
    expect(later.text).not.toMatch(/startpack/);
    await client.close();
  });
});
