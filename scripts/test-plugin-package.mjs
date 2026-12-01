// Exercise the actual release artifact outside the repo, with no node_modules or credentials.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { readCatalogBytes } from '../lib/catalogFiles.js';
import { PLUGIN_PACKAGE } from './plugin-package.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const directory = mkdtempSync(join(tmpdir(), 'tooljet-plugin-smoke-'));
const client = new Client({ name: 'packaging-smoke', version: '1' });
try {
  cpSync(resolve(root, PLUGIN_PACKAGE), directory, { recursive: true });
  // The server installs its fixed copy and `tj` on start: keep both in this folder, never the real home.
  const home = join(directory, '.tooljet-mcp');
  const env = {
    PATH: process.env.PATH ?? '', MCP_TRANSPORT: 'stdio',
    // Synthetic identity only: catalog tools never contact a ToolJet instance.
    TOOLJET_PAT: 'tj_pat_packaging_fixture', TOOLJET_URL: 'http://127.0.0.1:1',
    TOOLJET_MCP_HOME: home, TOOLJET_MCP_BIN_DIR: join(directory, '.bin'),
  };
  const transport = new StdioClientTransport({
    command: process.execPath, args: [join(directory, 'bundle/index.js')], cwd: directory, env, stderr: 'pipe',
  });
  let stderr = '';
  await client.connect(transport);
  transport.stderr?.on('data', (chunk) => { stderr += chunk; });
  const version = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version;
  assert.equal(client.getServerVersion().version, version);
  assert(client.getServerVersion().icons?.length, 'serverInfo has no icon');
  const { tools } = await client.listTools();
  assert(tools.some((tool) => tool.name === 'lint_app_spec'));
  for (const tool of tools) {
    for (const hint of ['readOnlyHint', 'destructiveHint', 'openWorldHint']) {
      assert(Object.hasOwn(tool.annotations ?? {}, hint) && typeof tool.annotations[hint] === 'boolean', `${tool.name}.${hint}`);
    }
  }
  // Fixed actions must be visible in the shipped bundle without a preceding discovery request.
  for (const name of ['get_app_resource_permission', 'invite_workspace_user', 'delete_workspace_group', 'create_workspace_theme']) {
    assert(tools.some(tool => tool.name === name && !tool.inputSchema.properties?.action), name);
  }
  for (const name of ['list_datasource_schemas', 'list_datasource_tables', 'get_datasource_endpoint_schema']) {
    const tool = tools.find(tool => tool.name === name);
    assert(tool && !tool.inputSchema.properties?.method && !tool.inputSchema.properties?.requests, name);
  }
  assert(tools.some(tool => tool.name === 'rename_app'));
  assert(tools.some(tool => tool.name === 'delete_workflow_edge'));
  assert(tools.some(tool => tool.name === 'set_workflow_test_parameters'));
  for (const type of ['start', 'javascript', 'query', 'loop', 'condition', 'response', 'agent']) {
    const tool = tools.find(tool => tool.name === `upsert_workflow_${type}_node`);
    assert(tool && !tool.inputSchema.properties?.node?.properties?.type, type);
  }
  assert(tools.some((tool) => tool.name === 'list_workspace_folders' && tool.annotations?.readOnlyHint));
  assert(tools.find((tool) => tool.name === 'list_workspace_apps')?.inputSchema.properties?.folder_id);
  for (const [name, args] of [
    ['get_runtime_info', {}],
    ['get_component_catalog', { type: 'Table', detail: 'full' }],
    ['get_datasource_query_schema', { kind: 'postgresql', operation: 'sql' }],
  ]) {
    const result = await client.callTool({ name, arguments: args });
    assert(!result.isError, `${name}: ${JSON.stringify(result)}\n${stderr}`);
  }
  const resources = {
    components: 'component-schemas.json', 'component-compatibility': 'component-compatibility.json',
    datasources: 'datasource-schemas.json', 'page-icons': 'page-icons.json',
  };
  for (const [name, file] of Object.entries(resources)) {
    const response = await client.readResource({ uri: `tooljet://catalog/${name}` });
    const payload = JSON.parse(response.contents[0].text);
    const bytes = readCatalogBytes(resolve(root, 'data', file));
    assert.deepEqual(payload.data, JSON.parse(bytes.toString('utf8')));
    assert.equal(payload.data_version, createHash('sha256').update(bytes).digest('hex').slice(0, 12));
  }
  // Exercise validation through the shipped module graph, with synthetic plans and no API writes.
  for (const [expression, valid] of [
    ['{{ [3, 5].map(value => value * 2).join(", ") }}', true],
    ['{{ 1 + }}', false],
  ]) {
    const response = await client.callTool({ name: 'lint_app_spec', arguments: {
      pages: [{ name: 'Workshop', icon: 'IconHome2', components: [{
        name: 'summary', type: 'Text', properties: { text: { value: expression } },
        layout: { left: 0, top: 0, width: 43, height: 40 },
      }] }],
    } });
    assert(!response.isError, JSON.stringify(response));
    const plan = JSON.parse(response.content[0].text);
    assert.equal(plan.ok, valid);
    assert.equal(typeof plan.plan_token === 'string', valid);
    assert.equal(response._meta.tooljet_metrics.http_requests, 0);
    if (!valid) assert(plan.errors.some((error) => error.includes('invalid JavaScript')));
  }
  // RunJS lint exercises Babel in the final split/reprinted bundle. Omitting the
  // version deliberately prevents datasource lookup while syntax is still checked.
  for (const [code, parses] of [
    ['return [4, 6].map(value => value * 2);', true],
    ['const = ;', false],
  ]) {
    const response = await client.callTool({ name: 'lint_app_spec', arguments: {
      queries: [{ name: 'transformReadings', kind: 'runjs', datasource_id: 'js-fixture', options: { code } }],
    } });
    assert(!response.isError, JSON.stringify(response));
    const plan = JSON.parse(response.content[0].text);
    assert.equal(plan.ok, false);
    assert(plan.errors.includes('version_id is required when a plan contains queries.'));
    assert.equal(plan.errors.some((error) => error.includes('JavaScript does not parse')), !parses);
    assert.equal(response._meta.tooljet_metrics.http_requests, 0);
  }
  // tj and connected agents run that installed copy: it must start from there with every chunk it needs.
  const copy = new Client({ name: 'packaging-smoke-copy', version: '1' });
  try {
    await copy.connect(new StdioClientTransport({ command: process.execPath, args: [join(home, 'bundle/index.js')], env }));
    assert.equal(copy.getServerVersion().version, version);
  } finally {
    await copy.close();
  }
  const cli = spawnSync(process.execPath, [join(home, 'bundle/index.js'), 'cli', 'version'], { encoding: 'utf8', env });
  assert(cli.status === 0 && cli.stdout.startsWith(version), `tj version: ${cli.stdout}${cli.stderr}`);
  // Changing the entry after startup must block use of an old module graph.
  const entry = join(directory, 'bundle/index.js');
  writeFileSync(entry, readFileSync(entry, 'utf8') + '\n// replacement build\n');
  const status = await client.callTool({ name: 'get_runtime_info', arguments: {} });
  assert.equal(JSON.parse(status.content[0].text).restart_required, true);
  const blocked = await client.callTool({ name: 'get_component_catalog', arguments: { type: 'Table' } });
  assert.equal(blocked.isError, true);
  assert.match(blocked.content[0].text, /MCP_RUNTIME_STALE/);
  console.log(`Standalone plugin ${version}: initialized, ${tools.length} tools, catalogs/hashes, valid/invalid app plans and stale-runtime blocking passed.`);
} finally {
  await client.close();
  rmSync(directory, { recursive: true, force: true });
}
