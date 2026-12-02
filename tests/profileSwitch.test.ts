import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildStdioServer } from '../src/server.js';
import { loadStore, updateStore } from '../src/profiles/store.js';
import { consumeAppPlan, storeAppPlan } from '../src/appPlanStore.js';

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
  process.env.TOOLJET_MCP_NO_AUTO_SETUP = '1';
  process.env.TOOLJET_CREDENTIALS_FILE = join(dir, 'tooljet-login.json');
});
afterAll(() => {
  for (const server of servers) server.close();
  for (const key of ENV_KEYS) delete process.env[key];
  rmSync(dir, { recursive: true, force: true });
});

/** A fresh home per test; `saved` false leaves it empty. */
const chat = async (home: string, clientName: string, saved = true) => {
  process.env.TOOLJET_MCP_HOME = join(dir, home);
  if (saved) {
    updateStore((store) => Object.assign(store, {
      active: 'start', agentDefaults: { codex: 'own' },
      profiles: { start: { url: urls.start!, pat: 'tj_pat_start' }, own: { url: urls.own!, pat: 'tj_pat_own' } },
    }));
  }
  const mcp = buildStdioServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await mcp.connect(serverTransport);
  const client = new Client({ name: clientName, version: '1' });
  await client.connect(clientTransport);
  return client;
};

const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const result = await client.callTool({ name, arguments: args });
  return { isError: Boolean(result.isError), text: (result.content as Array<{ text: string }>)[0]!.text };
};
const usedByChat = async (client: Client) =>
  (JSON.parse((await call(client, 'list_profiles')).text).profiles as Array<{ name: string; used_by_this_chat: boolean }>)
    .find((p) => p.used_by_this_chat)?.name;

describe('switching profile in a stdio chat', () => {
  it("keeps only the new workspace's packs, even when the old workspace answers last", async () => {
    const client = await chat('agent-default', 'codex-mcp-client');
    const first = await call(client, 'get_component_catalog');
    expect(await usedByChat(client)).toBe('own');
    expect(first.text).toMatch(/Lib_ownpack_New/);
    expect(first.text).not.toMatch(/startpack/);

    await new Promise((resolve) => setTimeout(resolve, 500)); // the start-up read answers now
    const later = await call(client, 'get_component_catalog');
    expect(later.text).toMatch(/Lib_ownpack_New/);
    expect(later.text).not.toMatch(/startpack/);
    await client.close();
  });

  it('moves only this chat on use_profile, and drops the plans linted for the old server', async () => {
    const client = await chat('use-profile', 'claude-code');
    expect(await usedByChat(client)).toBe('start');
    const { plan_token } = storeAppPlan({} as never, {} as never);

    expect(JSON.parse((await call(client, 'use_profile', { name: 'own' })).text)).toMatchObject({ switched_to: 'own' });
    expect(await usedByChat(client)).toBe('own');
    expect(loadStore().active).toBe('start');
    expect((await call(client, 'get_component_catalog')).text).toMatch(/Lib_ownpack_New/);
    expect(() => consumeAppPlan(plan_token)).toThrow(/Unknown or expired plan_token/);
    await client.close();
  });

  it('lets a chat with no saved server use only the profile tools', async () => {
    const client = await chat('empty', 'claude-code', false);
    const refused = await call(client, 'get_component_catalog');
    expect(refused).toMatchObject({ isError: true, text: expect.stringMatching(/No ToolJet server is set up yet/) });
    expect(JSON.parse((await call(client, 'list_profiles')).text)).toMatchObject({ profiles: [], setup_command: expect.stringContaining('tj') });
    await client.close();
  });
});
