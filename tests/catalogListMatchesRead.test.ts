import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { readCatalogBytes } from '../lib/catalogFiles.js';
import { CATALOG_RESOURCES } from '../src/catalogResources.js';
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

const backend = (libraries: unknown[], delayMs: number, librariesStatus = 200) =>
  createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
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

beforeAll(async () => {
  await listen('packs', backend([LIBRARY], PACK_DELAY_MS));
  await listen('none', backend([], PACK_DELAY_MS));
  await listen('broken', backend([LIBRARY], PACK_DELAY_MS, 500));
});
afterAll(() => {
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
