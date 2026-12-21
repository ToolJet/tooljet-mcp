import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { readCatalogBytes } from '../lib/catalogFiles.js';
import { CATALOG_RESOURCES, withoutPackVersions } from '../src/catalogResources.js';
import { buildServer } from '../src/server.js';

/*
  The shared HTTP server builds a fresh MCP server per request, and each one reads its workspace's component packs
  after it is built. A client that lists the catalog resources and then reads them (the agent's page compiler) holds
  each listed data_version to the one the read returns. The list used to answer before the packs were read, so on a
  workspace with packs it advertised the data file's versions while every read served the packs': the client refused
  the catalog every time. The list now waits for the packs, as reads and tool calls do.
*/
const LIBRARY = {
  id: 'aaaaaaaa-0000-4000-8000-0000000000a1',
  name: 'Acme Widgets',
  correlationId: 'c',
  revisions: [{ version: '1.0.0' }],
  manifest: {
    manifestVersion: 2,
    pack: 'acmewidgets',
    components: { Gauge: { displayName: 'Gauge', usage: 'A gauge', props: [{ name: 'value', type: 'number', default: 1 }] } },
  },
};
/** Long enough that a list answered without waiting would beat it every time. */
const PACK_DELAY_MS = 150;

const backend = (libraries: unknown[], delayMs: number, librariesStatus = 200, version?: string) =>
  createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/api/health') return res.end(JSON.stringify({ version }));
    if (req.url === '/api/personal-access-tokens/session') return res.end(JSON.stringify({ authToken: 'jwt', organizationId: 'ws-1' }));
    if (req.url === '/api/builtin-packs') {
      res.statusCode = 404;
      return res.end('{}');
    }
    if (req.url === '/api/custom-component-libraries') {
      return void setTimeout(() => {
        res.statusCode = librariesStatus;
        res.end(JSON.stringify(librariesStatus === 200 ? libraries : { message: 'unavailable' }));
      }, delayMs);
    }
    res.end('{}');
  });

const servers: Server[] = [];
const urls: Record<string, string> = {};
const listen = async (name: string, server: Server) => {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  servers.push(server);
  urls[name] = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

/** Holds the packs requests until the test releases them (packs slower than the server's bounded wait), then answers
 *  them and every later one at once. */
const waiting: Array<() => void> = [];
let released = false;
const release = () => {
  released = true;
  for (const answer of waiting.splice(0)) answer();
};
const held = createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/api/personal-access-tokens/session') return res.end(JSON.stringify({ authToken: 'jwt', organizationId: 'ws-1' }));
  if (req.url === '/api/builtin-packs' || req.url === '/api/custom-component-libraries') {
    const answer = () => {
      res.statusCode = req.url === '/api/builtin-packs' ? 404 : 200;
      res.end(JSON.stringify(req.url === '/api/builtin-packs' ? {} : [LIBRARY]));
    };
    return void (released ? answer() : waiting.push(answer));
  }
  res.end('{}');
});

beforeAll(async () => {
  await listen('modern', backend([], 0, 200, '4.0.16-cloud-lts'));
  await listen('held', held);
  await listen('packs', backend([LIBRARY], PACK_DELAY_MS));
  await listen('none', backend([], PACK_DELAY_MS));
  await listen('broken', backend([LIBRARY], PACK_DELAY_MS, 500));
});
afterAll(() => {
  release();
  for (const server of servers) server.close();
});

/** A fresh server, as the shared HTTP server builds for each request. */
async function fresh(workspace: string) {
  const mcp = buildServer({ pat: `pat-${workspace}`, apiUrl: urls[workspace] }, { hosted: true });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await mcp.connect(serverTransport);
  const client = new Client({ name: workspace, version: '1' });
  await client.connect(clientTransport);
  return client;
}
type Meta = { data_version: string; catalog_version: string };
const listed = async (client: Client) =>
  Object.fromEntries((await client.listResources()).resources
    .filter((r) => r.uri.startsWith('tooljet://catalog/'))
    .map((r) => [r.uri, r._meta as Meta]));
const read = async (client: Client, uri: string) =>
  JSON.parse(String((await client.readResource({ uri })).contents[0]!.text)) as Meta & { data: Record<string, unknown> };
const fileVersion = (file: string) =>
  createHash('sha256').update(readCatalogBytes(resolve(__dirname, '../data', file))).digest('hex').slice(0, 12);

describe('the catalog resource list names what a read returns', () => {
  it('advertises native table locks only to supported hosts, including those without packs', async () => {
    const uri = 'tooljet://catalog/components';
    const list = await listed(await fresh('modern'));
    const current = await read(await fresh('modern'), uri);
    const old = await read(await fresh('none'), uri);
    expect(current.data.Table).toMatchObject({ authoringHints: { runtimeCompatibility: { supportsColumnSchemaLock: true } } });
    expect(current.data.Table).toMatchObject({ properties: expect.arrayContaining([
      expect.objectContaining({ key: 'autogenerateColumns', description: expect.stringContaining('false to lock') }),
    ]) });
    expect(current.data_version).toBe(list[uri]!.data_version);
    expect(current.catalog_version).toBe(list[uri]!.catalog_version);
    expect(old.data_version).not.toBe(current.data_version);
    expect(old.data.Table).toMatchObject({ authoringHints: { runtimeCompatibility: { autogenerateColumns: true } } });
  });

  it('on a workspace with packs, a list and the reads after it (each on its own server) carry the same versions', async () => {
    const list = await listed(await fresh('packs'));
    for (const resource of CATALOG_RESOURCES) {
      const payload = await read(await fresh('packs'), resource.uri);
      expect(list[resource.uri], resource.uri).toEqual({ data_version: payload.data_version, catalog_version: payload.catalog_version });
    }
    // The packs are in what both name: this is not the data file's catalog.
    const components = await read(await fresh('packs'), 'tooljet://catalog/components');
    expect(Object.keys(components.data)).toContain('Lib_acmewidgets_Gauge');
    expect(list['tooljet://catalog/components']!.data_version).not.toBe(fileVersion('component-schemas.json'));
  });

  it('on one server, a list before and after a read agree', async () => {
    const client = await fresh('packs');
    const before = await listed(client);
    const payload = await read(client, 'tooljet://catalog/components');
    expect(before['tooljet://catalog/components']).toEqual({ data_version: payload.data_version, catalog_version: payload.catalog_version });
    expect(await listed(client)).toEqual(before);
  });

  it.each([['no', 'none'], ['unreadable', 'broken']])('on a workspace with %s packs, the list still names the data files', async (_, workspace) => {
    const list = await listed(await fresh(workspace));
    for (const resource of CATALOG_RESOURCES) {
      expect(list[resource.uri]!.data_version, resource.uri).toBe(fileVersion(resource.file));
      const payload = await read(await fresh(workspace), resource.uri);
      expect(list[resource.uri], resource.uri).toEqual({ data_version: payload.data_version, catalog_version: payload.catalog_version });
    }
  });
});

describe('a list answered before the packs were read', () => {
  it('leaves out the versions the packs decide, so a version-checking client reads instead of matching', async () => {
    const client = await fresh('held');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let list: Record<string, Meta | undefined>;
    try {
      const pending = listed(client);
      await vi.advanceTimersByTimeAsync(8000);
      list = await pending;
    } finally {
      vi.useRealTimers();
    }
    for (const resource of CATALOG_RESOURCES) {
      if (resource.file === 'component-schemas.json') expect(list[resource.uri], resource.uri).toBeUndefined();
      else expect(list[resource.uri], resource.uri).toEqual({ data_version: fileVersion(resource.file) });
    }
    // Once the packs are in, the same server lists the versions a read returns again.
    release();
    const payload = await read(client, 'tooljet://catalog/components');
    expect(Object.keys(payload.data)).toContain('Lib_acmewidgets_Gauge');
    expect((await listed(client))['tooljet://catalog/components']).toEqual({ data_version: payload.data_version, catalog_version: payload.catalog_version });
  });

  it('keeps everything else in the list as it is', () => {
    const other = { uri: 'tooljet://other', name: 'other', _meta: { data_version: 'x', catalog_version: 'y' } };
    const result = withoutPackVersions({
      resources: [
        { uri: 'tooljet://catalog/components', name: 'c', mimeType: 'application/json', _meta: { data_version: 'a', catalog_version: 'k' } },
        { uri: 'tooljet://catalog/page-icons', name: 'p', _meta: { data_version: 'b', catalog_version: 'k', note: 1 } },
        other,
      ],
      nextCursor: 'n',
    });
    expect(result).toEqual({
      resources: [
        { uri: 'tooljet://catalog/components', name: 'c', mimeType: 'application/json' },
        { uri: 'tooljet://catalog/page-icons', name: 'p', _meta: { data_version: 'b', note: 1 } },
        other,
      ],
      nextCursor: 'n',
    });
    expect(withoutPackVersions(undefined)).toBeUndefined();
    expect(withoutPackVersions({})).toEqual({});
  });
});
