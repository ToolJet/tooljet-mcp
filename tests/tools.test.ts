import { describe, it, expect, vi, onTestFinished } from 'vitest';
import type { ToolJetClient } from '../src/tooljetClient.js';
import { createAppTool, loadStandardTheme } from '../src/tools/createApp.js';
import { createAppVersionTool } from '../src/tools/createAppVersion.js';
import { switchAppVersionTool } from '../src/tools/switchAppVersion.js';
import { releaseAppTool } from '../src/tools/releaseApp.js';
import { z } from 'zod';
import { listDatasourcesTool } from '../src/tools/listDatasources.js';
import { getComponentCatalogTool } from '../src/tools/getComponentCatalog.js';
import { getAppTool } from '../src/tools/getApp.js';
import { getAppSummaryTool } from '../src/tools/getAppSummary.js';
import { addQueryTool } from '../src/tools/addQuery.js';
import { addComponentTool } from '../src/tools/addComponent.js';
import { addComponentsTool } from '../src/tools/addComponents.js';
import { addEventsTool } from '../src/tools/addEvents.js';
import { addPageTool } from '../src/tools/addPage.js';
import { validateAppTool } from '../src/tools/validateApp.js';
import { runQueryTool } from '../src/tools/runQuery.js';
import { batchSafeRead, runQueriesTool } from '../src/tools/runQueries.js';
import { getCatalog } from '../src/catalog.js';

function makeClient(): { [K in keyof ToolJetClient]: ReturnType<typeof vi.fn> } {
  return {
    createApp: vi.fn(),
    createAppVersion: vi.fn(),
    switchAppVersion: vi.fn(),
    releaseApp: vi.fn(),
    getApp: vi.fn(),
    getAppSummary: vi.fn().mockResolvedValue({ version_id: 'v1', pages: [] }),
    getDevelopmentEnvironmentId: vi.fn(),
    listDatasources: vi.fn(),
    createQuery: vi.fn(),
    createComponent: vi.fn(),
    createComponents: vi.fn(),
    createEvents: vi.fn(),
    createPage: vi.fn(),
    createPages: vi.fn(),
    updatePages: vi.fn(),
    deletePage: vi.fn(),
    listTables: vi.fn(),
    createTable: vi.fn(),
    createTables: vi.fn(),
    addTableColumn: vi.fn(),
    dropTableColumn: vi.fn(),
    dropTable: vi.fn(),
    getTableSchema: vi.fn(),
    insertRows: vi.fn(),
    insertRowsBatch: vi.fn(),
    getQuery: vi.fn(),
    getQueries: vi.fn(),
    runQuery: vi.fn(),
    invokeDatasourceMethod: vi.fn(),
    getComponent: vi.fn(),
    updateComponents: vi.fn(),
    deleteComponents: vi.fn(),
    updateLayouts: vi.fn(),
    updateQuery: vi.fn(),
    updateQueryDatasource: vi.fn(),
    deleteQuery: vi.fn(),
    listEvents: vi.fn(),
    updateEvents: vi.fn(),
    deleteEvent: vi.fn(),
    createQueries: vi.fn(),
    listAppThemes: vi.fn(),
    createAppTheme: vi.fn(),
    updateAppSettings: vi.fn(),
  };
}

const createdApp = {
  app_id: 'app1',
  version_id: 'v1',
  home_page_id: 'p1',
  app_url: 'http://localhost:8082/apps/app1',
  editor_url: 'http://localhost:8082/apps/app1',
  viewer_url: 'http://localhost:8082/applications/app1/home?env=development&version=v1',
  datasources_url: 'http://localhost:8082/tooljets-workspace/data-sources',
};

function textOf(result: { content: Array<{ type: string; text: string }> }): unknown {
  return JSON.parse(result.content[0]!.text);
}

describe('create_app tool', () => {
  it('creates a Code mode app with build_mode "code", on the workspace default without a widget library', async () => {
    const client = makeClient();
    client.createApp.mockResolvedValue({ ...createdApp, build_mode: 'code' });

    const result = await createAppTool(client as unknown as ToolJetClient).handler({
      name: 'Accord',
      build_mode: 'code',
      theme: 'workspace_default',
      component_pack: 'shadcn',
    });

    expect(client.createApp).toHaveBeenCalledWith('Accord', { buildMode: 'code' });
    expect(client.listAppThemes).not.toHaveBeenCalled();
    expect(client.updateAppSettings).not.toHaveBeenCalled();
    expect(textOf(result)).toEqual({
      ...createdApp,
      build_mode: 'code',
      note: expect.stringContaining('component_pack'),
      theme: { mode: 'workspace_default' },
      next: 'code_app_scaffold with this app_id.',
    });
    expect(result.isError).toBeUndefined();
  });

  it('sets the requested workspace theme and mode on the new React version', async () => {
    const client = makeClient();
    const theme = { id: 'my-theme', name: 'Cedar Lab', definition: {} };
    client.createApp.mockResolvedValue({ ...createdApp, build_mode: 'code' });
    client.listAppThemes.mockResolvedValue([theme]);
    const result = await createAppTool(client as unknown as ToolJetClient).handler({
      name: 'Lab', build_mode: 'code', theme: theme.name, app_mode: 'dark',
    });
    expect(client.updateAppSettings).toHaveBeenCalledWith({ appId: 'app1', versionId: 'v1', globalSettings: { theme, appMode: 'dark' } });
    expect(textOf(result)).toMatchObject({ theme: { mode: 'named', name: theme.name, app_mode: 'dark' }, next: expect.any(String) });
  });

  it('sets dark mode alone without creating a theme, and returns the app on a theme failure', async () => {
    const client = makeClient();
    client.createApp.mockResolvedValue({ ...createdApp, build_mode: 'code' });
    const tool = createAppTool(client as unknown as ToolJetClient);
    await tool.handler({ name: 'Draft', build_mode: 'code', app_mode: 'dark' });
    expect(client.updateAppSettings).toHaveBeenCalledWith({ appId: 'app1', versionId: 'v1', globalSettings: { appMode: 'dark' } });
    expect(client.listAppThemes).not.toHaveBeenCalled();
    client.listAppThemes.mockResolvedValue([]);
    const failed = await tool.handler({ name: 'Draft Two', build_mode: 'code', theme: 'Missing Theme', app_mode: 'dark' });
    expect(textOf(failed)).toMatchObject({ app_id: 'app1', next: expect.any(String), theme: { mode: 'workspace_default', app_mode: 'dark', warning: expect.stringContaining('Missing Theme') } });
  });

  it.each([true, false])('preserves Visual settings after theme assignment fails (retry succeeds: %s)', async retrySucceeds => {
    const client = makeClient();
    client.createApp.mockResolvedValue(createdApp);
    const theme = { name: 'Estuary', id: 'theme-estuary' };
    client.listAppThemes.mockResolvedValue([theme]);
    client.updateAppSettings.mockRejectedValueOnce(new Error('theme write failed'));
    if (!retrySucceeds) client.updateAppSettings.mockRejectedValueOnce(new Error('mode write failed'));

    const result = textOf(await createAppTool(client as unknown as ToolJetClient).handler({
      name: 'Trail Log', theme: theme.id, component_library: 'ui1', app_mode: 'dark',
    }));
    expect(client.updateAppSettings).toHaveBeenNthCalledWith(2, {
      appId: 'app1', versionId: 'v1', globalSettings: { componentLibrary: 'ui1', appMode: 'dark' },
    });
    expect(result.theme.warning).toContain(theme.id);
    if (retrySucceeds) {
      expect(result.theme.app_mode).toBe('dark');
      expect(result.component_library_warning).toBeUndefined();
    } else {
      expect(result.theme.warning).toMatch(/theme write failed.*mode write failed/);
      expect(result.component_library_warning).toContain('mode write failed');
      expect(result.theme.app_mode).toBeUndefined();
    }
  });

  it('does not force an inferred dark mode when a derived theme cannot be assigned', async () => {
    const client = makeClient();
    client.createApp.mockResolvedValue(createdApp);
    client.listAppThemes.mockResolvedValue([]);
    client.createAppTheme.mockResolvedValue({ id: 'sky', name: 'Night Sky' });
    client.updateAppSettings.mockRejectedValueOnce(new Error('assignment failed'));
    const base = loadStandardTheme().definition;
    const definition = { ...base, surface: { colors: { ...base.surface.colors, appBackground: { light: '#10121a', dark: '#10121a' } } } };
    const result = textOf(await createAppTool(client as unknown as ToolJetClient).handler({
      name: 'Sky Journal', build_mode: 'code', theme: { name: 'Night Sky', definition },
    }));
    expect(client.updateAppSettings).toHaveBeenCalledOnce();
    expect(client.updateAppSettings.mock.calls[0][0].globalSettings.appMode).toBe('dark');
    expect(result.theme).toMatchObject({ mode: 'workspace_default', warning: expect.stringContaining('id "sky"') });
    expect(result.theme.app_mode).toBeUndefined();
  });

  it('refuses a Code mode app before creating it when this machine has no ToolJet CLI', async () => {
    vi.stubEnv('MCP_CODE_CLI_HANDSHAKE', '1'); // vitest.config turns the handshake off for every other test
    vi.stubEnv('TOOLJET_CLI', '/nonexistent/tooljet-cli/bin/run');
    onTestFinished(() => vi.unstubAllEnvs());
    const client = makeClient();

    const result = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'Accord', build_mode: 'code' });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/ToolJet CLI .* not installed.*npm install -g @tooljet\/cli@beta.*No app was created/);
    expect(client.createApp).not.toHaveBeenCalled();
  });

  it('reports a server without Code mode as a failure', async () => {
    const client = makeClient();
    client.createApp.mockRejectedValue(new Error('This ToolJet server does not support Code mode apps: it created a visual app instead.'));

    const result = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'Accord', build_mode: 'code' });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/does not support Code mode/);
  });

  it('creates the app, creates the standard theme once, and applies it to the new version', async () => {
    const client = makeClient();
    client.createApp.mockResolvedValue(createdApp);
    client.listAppThemes.mockResolvedValue([{ id: 'builtin', name: 'TJ default', definition: {}, isDefault: true }]);
    client.createAppTheme.mockResolvedValue({ id: 'theme-std', name: 'ToolJet Modern', definition: {} });
    client.updateAppSettings.mockResolvedValue(undefined);

    const tool = createAppTool(client as unknown as ToolJetClient);
    const result = await tool.handler({ name: 'My App' });

    expect(client.createApp).toHaveBeenCalledWith('My App');
    expect(client.createAppTheme).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'ToolJet Modern', isDefault: false })
    );
    expect(client.updateAppSettings).toHaveBeenCalledWith(
      expect.objectContaining({ appId: 'app1', versionId: 'v1', globalSettings: expect.objectContaining({ theme: expect.objectContaining({ id: 'theme-std' }), componentLibrary: 'pack:shadcn' }) })
    );
    expect(textOf(result)).toEqual({ ...createdApp, component_library: 'ui2', component_pack: 'shadcn', theme: { mode: 'standard', id: 'theme-std', name: 'ToolJet Modern', accent_note: expect.stringMatching(/stock blue/) } });
    expect(result.isError).toBeUndefined();
  });

  it.each(['standard', 'derived'])('creates a %s app theme with v2 radius names', async (mode) => {
    const client = makeClient();
    client.createApp.mockResolvedValue(createdApp);
    client.listAppThemes.mockResolvedValue([{ id: 'base', name: 'ToolJet', definition: { version: 2 } }]);
    client.createAppTheme.mockResolvedValue({ id: 'book', name: 'Bookbinding' });
    const theme = mode === 'standard' ? 'standard' : { name: 'Bookbinding', definition: loadStandardTheme().definition };
    const result = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'Bindery', theme });

    expect(textOf(result).theme.mode).toBe(mode);
    expect(client.createAppTheme.mock.calls[0][0].definition.borderRadius).toEqual(
      ['none', 'small', 'medium', 'large'].map(id => expect.objectContaining({ id, name: id }))
    );
  });

  it('reuses an existing standard theme by name instead of creating a duplicate', async () => {
    const client = makeClient();
    client.createApp.mockResolvedValue(createdApp);
    client.listAppThemes.mockResolvedValue([{ id: 'theme-std', name: 'ToolJet Modern', definition: {} }]);
    client.updateAppSettings.mockResolvedValue(undefined);

    const result = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'My App' });

    expect(client.createAppTheme).not.toHaveBeenCalled();
    expect(textOf(result).theme).toEqual({ mode: 'standard', id: 'theme-std', name: 'ToolJet Modern', accent_note: expect.stringMatching(/stock blue/) });
  });

  it('saves a new UI 2.0 app with the default component pack, so the panel and later builds use it', async () => {
    const saved = process.env.MCP_AGENT_PACK;
    process.env.MCP_AGENT_PACK = 'antd';
    try {
      const client = makeClient();
      client.createApp.mockResolvedValue(createdApp);
      const result = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'My App', theme: 'workspace_default' });
      expect(client.updateAppSettings).toHaveBeenCalledWith({ appId: 'app1', versionId: 'v1', globalSettings: expect.objectContaining({ componentLibrary: 'pack:antd' }) });
      expect(textOf(result)).toMatchObject({ component_library: 'ui2', component_pack: 'antd' });
    } finally {
      if (saved === undefined) delete process.env.MCP_AGENT_PACK;
      else process.env.MCP_AGENT_PACK = saved;
    }
  });

  it('leaves the workspace default untouched when theme is "workspace_default"', async () => {
    const client = makeClient();
    client.createApp.mockResolvedValue(createdApp);

    const result = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'My App', theme: 'workspace_default' });

    expect(client.listAppThemes).not.toHaveBeenCalled();
    // Only the component library is saved; the theme stays the workspace default.
    expect(client.updateAppSettings).toHaveBeenCalledTimes(1);
    expect(client.updateAppSettings).toHaveBeenCalledWith({ appId: 'app1', versionId: 'v1', globalSettings: expect.objectContaining({ componentLibrary: 'pack:shadcn' }) });
    expect(textOf(result)).toEqual({ ...createdApp, component_library: 'ui2', component_pack: 'shadcn', theme: { mode: 'workspace_default' } });
  });

  it('saves ToolJet UI 1.0 on the new app only when the call asks for it', async () => {
    const client = makeClient();
    client.createApp.mockResolvedValue(createdApp);
    client.listAppThemes.mockResolvedValue([{ id: 'theme-std', name: 'ToolJet Modern', definition: {} }]);
    client.updateAppSettings.mockResolvedValue(undefined);

    const result = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'My App', component_library: 'ui1' });

    expect(client.updateAppSettings).toHaveBeenCalledWith(
      expect.objectContaining({ globalSettings: expect.objectContaining({ theme: expect.objectContaining({ id: 'theme-std' }), componentLibrary: 'ui1' }) })
    );
    expect(textOf(result).component_library).toBe('ui1');
  });

  it('applies an existing named theme when one is requested', async () => {
    const client = makeClient();
    client.createApp.mockResolvedValue(createdApp);
    client.listAppThemes.mockResolvedValue([{ id: 'brand-1', name: 'Acme', definition: {} }]);
    client.updateAppSettings.mockResolvedValue(undefined);

    const result = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'My App', theme: 'Acme' });

    expect(client.createAppTheme).not.toHaveBeenCalled();
    expect(textOf(result).theme).toEqual({ mode: 'named', id: 'brand-1', name: 'Acme' });
  });

  it('creates and applies a derived theme passed as {name, definition}, once per workspace', async () => {
    const client = makeClient();
    client.createApp.mockResolvedValue(createdApp);
    client.listAppThemes.mockResolvedValue([{ id: 'theme-std', name: 'ToolJet Modern', definition: {} }]);
    client.createAppTheme.mockResolvedValue({ id: 'theme-pizza', name: 'Bernal Fire Pizza theme', definition: {} });
    client.updateAppSettings.mockResolvedValue(undefined);
    const definition = { ...loadStandardTheme().definition, brand: { colors: { primary: { light: '#B91C1C', dark: '#F87171' } } } };

    const result = await createAppTool(client as unknown as ToolJetClient).handler({
      name: 'Pizza Ops',
      theme: { name: 'Bernal Fire Pizza theme', definition },
    });

    expect(client.createAppTheme).toHaveBeenCalledWith({ name: 'Bernal Fire Pizza theme', definition, isDefault: false });
    expect(client.updateAppSettings).toHaveBeenCalledWith(
      expect.objectContaining({ globalSettings: expect.objectContaining({ theme: expect.objectContaining({ id: 'theme-pizza' }), componentLibrary: 'pack:shadcn' }) })
    );
    expect(textOf(result).theme).toEqual({ mode: 'derived', id: 'theme-pizza', name: 'Bernal Fire Pizza theme' });

    // Second build for the same customer reuses the theme instead of creating a duplicate.
    client.createAppTheme.mockClear();
    client.listAppThemes.mockResolvedValue([{ id: 'theme-pizza', name: 'Bernal Fire Pizza theme', definition }]);
    const again = await createAppTool(client as unknown as ToolJetClient).handler({
      name: 'Pizza Ops 2',
      theme: { name: 'Bernal Fire Pizza theme', definition },
    });
    expect(client.createAppTheme).not.toHaveBeenCalled();
    expect(textOf(again).theme).toEqual({ mode: 'derived', id: 'theme-pizza', name: 'Bernal Fire Pizza theme' });
  });

  // A stock-look pack app (Ant, MUI) keeps the basic theme only when no theme was asked for: a derived theme passed
  // to create_app still drew in stock blue.
  it('keeps the basic theme for a stock-look pack app, but applies a requested derived theme', async () => {
    const prev = process.env.MCP_AGENT_PACK_LOOK;
    process.env.MCP_AGENT_PACK_LOOK = 'own';
    try {
      const client = makeClient();
      client.createApp.mockResolvedValue(createdApp);
      client.listAppThemes.mockResolvedValue([{ id: 'basic', name: 'ToolJet', definition: {}, isBasic: true }]);
      client.createAppTheme.mockResolvedValue({ id: 'theme-heat', name: 'Forkline Heat', definition: {} });
      client.updateAppSettings.mockResolvedValue(undefined);
      const plain = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'Plain' });
      expect(textOf(plain).theme).toMatchObject({ id: 'basic' });
      const definition = { ...loadStandardTheme().definition, brand: { colors: { primary: { light: '#EA580C', dark: '#FB923C' } } } };
      const themed = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'Prep', theme: { name: 'Forkline Heat', definition } });
      expect(client.createAppTheme).toHaveBeenCalledWith({ name: 'Forkline Heat', definition, isDefault: false });
      expect(textOf(themed).theme).toMatchObject({ mode: 'derived', id: 'theme-heat' });
    } finally {
      if (prev === undefined) delete process.env.MCP_AGENT_PACK_LOOK; else process.env.MCP_AGENT_PACK_LOOK = prev;
    }
  });

  it('still returns the created app with a warning when the theme cannot be created', async () => {
    const client = makeClient();
    client.createApp.mockResolvedValue(createdApp);
    client.listAppThemes.mockResolvedValue([]);
    client.createAppTheme.mockRejectedValue(new Error('ToolJet createAppTheme failed: 402 licence required'));

    const result = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'My App' });

    expect(result.isError).toBeUndefined();
    // The theme failed, the component library is still saved.
    expect(client.updateAppSettings).toHaveBeenCalledWith({ appId: 'app1', versionId: 'v1', globalSettings: expect.objectContaining({ componentLibrary: 'pack:shadcn' }) });
    const body = textOf(result) as { app_id: string; theme: { mode: string; warning?: string } };
    expect(body.app_id).toBe('app1');
    expect(body.theme.mode).toBe('workspace_default');
    expect(body.theme.warning).toContain('licence required');
  });

  // A developer portal asked for a dark console: the derived theme put its dark palette in the light slots too, the
  // app stayed in light mode, and table tags drew dark text on the dark surface (2026-09-30).
  it('opens an app in dark mode when the derived theme paints a dark canvas in light mode', async () => {
    const client = makeClient();
    client.createApp.mockResolvedValue(createdApp);
    client.listAppThemes.mockResolvedValue([]);
    client.createAppTheme.mockImplementation(async (input: { name: string; definition: unknown }) => ({ id: 'theme-dark', ...input }));
    client.updateAppSettings.mockResolvedValue(undefined);
    const standard = loadStandardTheme().definition as any;
    const definition = { ...standard, surface: { colors: { ...standard.surface.colors, appBackground: { light: '#0B1020', dark: '#0B1020' } } } };

    const result = await createAppTool(client as unknown as ToolJetClient).handler({ name: 'Console', theme: { name: 'Relay console dark', definition } });

    expect(client.updateAppSettings).toHaveBeenCalledWith(
      expect.objectContaining({ globalSettings: expect.objectContaining({ theme: expect.objectContaining({ id: 'theme-dark' }), componentLibrary: 'pack:shadcn', appMode: 'dark' }) })
    );
    // The standard theme's stock-blue primary also earns the accent note.
    expect(textOf(result).theme).toEqual({ mode: 'derived', id: 'theme-dark', name: 'Relay console dark', app_mode: 'dark', accent_note: expect.stringMatching(/stock blue/) });
  });

  it('rejects font-only and incomplete derived palettes before creating any resources', async () => {
    for (const definition of [{ text: { font: 'Inter' } }, { brand: { colors: { primary: { light: '#AA7788' } } } }]) {
      const client = makeClient();
      const tool = createAppTool(client as unknown as ToolJetClient);
      const args = { name: 'Appointments', theme: { name: 'Warm Ivory Rose', definition } };
      expect(z.object(tool.inputSchema).safeParse(args).success).toBe(false);
      expect((await tool.handler(args)).isError).toBe(true);
      expect(client.createApp).not.toHaveBeenCalled();
      expect(client.createAppTheme).not.toHaveBeenCalled();
    }
  });

  it('accepts a complete derived theme and existing-theme choices through the MCP schema', () => {
    const tool = createAppTool(makeClient() as unknown as ToolJetClient);
    const { name, definition } = loadStandardTheme();
    for (const theme of ['workspace_default', 'Customer palette', { name, definition }]) {
      expect(z.object(tool.inputSchema).safeParse({ name: 'Appointments', theme }).success).toBe(true);
    }
  });

  it('returns isError with an Error: message when the client throws', async () => {
    const client = makeClient();
    client.createApp.mockRejectedValue(new Error('boom'));

    const tool = createAppTool(client as unknown as ToolJetClient);
    const result = await tool.handler({ name: 'My App' });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain('Error:');
    expect(result.content[0]!.text).toContain('boom');
  });
});

describe('app version lifecycle tools', () => {
  it('creates a draft version from the exact source version', async () => {
    const client = makeClient();
    client.createAppVersion.mockResolvedValue({
      app_id: '11111111-1111-4111-8111-111111111111',
      version_id: '22222222-2222-4222-8222-222222222222',
      version_name: 'v2',
      source_version_id: '33333333-3333-4333-8333-333333333333',
      status: 'DRAFT',
    });

    const result = await createAppVersionTool(client as unknown as ToolJetClient).handler({
      app_id: '11111111-1111-4111-8111-111111111111',
      version_name: 'v2',
      version_from_id: '33333333-3333-4333-8333-333333333333',
      version_description: 'Second release candidate',
    });

    expect(client.createAppVersion).toHaveBeenCalledWith({
      appId: '11111111-1111-4111-8111-111111111111',
      versionName: 'v2',
      versionFromId: '33333333-3333-4333-8333-333333333333',
      versionDescription: 'Second release candidate',
    });
    expect(textOf(result)).toMatchObject({ version_id: '22222222-2222-4222-8222-222222222222', status: 'DRAFT' });
    expect(result.isError).toBeUndefined();
  });

  it('selects an existing version without releasing it', async () => {
    const client = makeClient();
    client.switchAppVersion.mockResolvedValue({
      app_id: '11111111-1111-4111-8111-111111111111',
      version_id: '22222222-2222-4222-8222-222222222222',
      version_name: 'v2', status: 'DRAFT',
      current_environment_id: '33333333-3333-4333-8333-333333333333', selected: true,
    });
    const result = await switchAppVersionTool(client as unknown as ToolJetClient).handler({
      app_id: '11111111-1111-4111-8111-111111111111',
      version_id: '22222222-2222-4222-8222-222222222222',
    });
    expect(client.switchAppVersion).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'
    );
    expect(textOf(result)).toMatchObject({
      version_name: 'v2', current_environment_id: '33333333-3333-4333-8333-333333333333', selected: true,
    });
    expect(result.isError).toBeUndefined();
  });

  it('releases the exact version after explicit confirmation', async () => {
    const client = makeClient();
    const tool = releaseAppTool(client as unknown as ToolJetClient);
    expect(z.object(tool.inputSchema).safeParse({
      app_id: '11111111-1111-4111-8111-111111111111',
      version_id: '22222222-2222-4222-8222-222222222222',
    }).success).toBe(false);
    client.releaseApp.mockResolvedValue({
      app_id: '11111111-1111-4111-8111-111111111111',
      version_id: '22222222-2222-4222-8222-222222222222',
      released: true,
      current_version_id: '22222222-2222-4222-8222-222222222222',
      published_for_release: true,
      promoted_to_environments: ['staging', 'production'],
    });

    const result = await tool.handler({
      app_id: '11111111-1111-4111-8111-111111111111',
      version_id: '22222222-2222-4222-8222-222222222222',
      confirm: true,
    });

    expect(client.releaseApp).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222'
    );
    expect(textOf(result)).toMatchObject({ released: true, current_version_id: '22222222-2222-4222-8222-222222222222' });
    expect(result.isError).toBeUndefined();
  });

  it('returns lifecycle failures as MCP errors', async () => {
    const client = makeClient();
    client.releaseApp.mockRejectedValue(new Error('promote to production first'));

    const result = await releaseAppTool(client as unknown as ToolJetClient).handler({
      app_id: '11111111-1111-4111-8111-111111111111',
      version_id: '22222222-2222-4222-8222-222222222222',
      confirm: true,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toContain('promote to production first');
  });
});

describe('list_datasources tool', () => {
  it.each(['', '   ', '\t\n'])('rejects an empty version without a deployment request: %j', async (version_id) => {
    const client = makeClient();
    const tool = listDatasourcesTool(client as unknown as ToolJetClient);
    expect(tool.inputSchema.version_id.safeParse(version_id).success).toBe(false);
    const result = await tool.handler({ version_id });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain('create_app first');
    expect(client.listDatasources).not.toHaveBeenCalled();
  });

  it('calls client.listDatasources with version_id and returns the result', async () => {
    const client = makeClient();
    const datasources = [{ id: 'ds1', name: 'ToolJet DB', kind: 'tooljetdb' }];
    client.listDatasources.mockResolvedValue(datasources);

    const tool = listDatasourcesTool(client as unknown as ToolJetClient);
    expect(tool.description).toMatch(/workspace-connected.*newly created apps.*no per-app attach\/link step/is);
    const result = await tool.handler({ version_id: 'v1' });

    expect(client.listDatasources).toHaveBeenCalledWith('v1');
    expect((textOf(result) as { datasources: unknown }).datasources).toEqual(datasources);
  });

  it('lists what ToolJet can connect, so an absent source can be told from an unsupported one', async () => {
    // Without this the model can only see what IS connected: Pipedrive and Google Sheets both look
    // like "not in the list", though one needs connecting and the other has no ToolJet connector at
    // all and has to go through a REST API datasource instead.
    const client = makeClient();
    client.listDatasources.mockResolvedValue([{ id: 'ds1', name: 'ToolJet DB', kind: 'tooljetdb' }]);

    const tool = listDatasourcesTool(client as unknown as ToolJetClient);
    const result = textOf(await tool.handler({ version_id: 'v1' })) as {
      datasources: unknown[];
      connectable: string[];
    };

    expect(result.datasources).toHaveLength(1);
    expect(result.connectable).toEqual(expect.arrayContaining(['Google Sheets 2.0', 'HubSpot', 'REST API']));
    expect(result.connectable).not.toContain('Pipedrive');
    expect(tool.description).toMatch(/connectable/i);
  });

  it('returns isError on client failure', async () => {
    const client = makeClient();
    client.listDatasources.mockRejectedValue(new Error('nope'));

    const tool = listDatasourcesTool(client as unknown as ToolJetClient);
    const result = await tool.handler({ version_id: 'v1' });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain('Error:');
  });
});

describe('run_query tool', () => {
  // Codex audit: a query name passed to run_query was not resolved, and mistyped UUIDs recurred across a
  // build (property manager, aesthetic clinic). run_query takes the name, like run_queries and the edit tools.
  it('runs a query given by its name', async () => {
    const client = makeClient();
    const saved = { id: '11111111-2222-3333-4444-555555555555', name: 'products', kind: 'tooljetdb', options: { operation: 'list_rows', list_rows: { limit: 25 } } };
    client.getQuery.mockRejectedValue(new Error('ToolJet getQuery failed: query products not found in version v1'));
    (client as any).getQueries = vi.fn().mockResolvedValue([saved]);
    client.runQuery.mockResolvedValue({ status: 'ok', data: [{ id: 1 }] });
    const result = await runQueryTool(client as unknown as ToolJetClient).handler({ query_id: 'products', version_id: 'v1' });
    expect(textOf(result)).toMatchObject({ status: 'ok' });
    expect(client.runQuery.mock.calls[0]![0]).toMatchObject({ queryId: saved.id });
    expect(JSON.stringify(textOf(result))).not.toMatch(/matched by name/);
  });

  it('warns when a successful browser-free run cannot resolve component-bound options', async () => {
    const client = makeClient();
    client.getQuery.mockResolvedValue({
      id: 'q1',
      kind: 'tooljetdb',
      options: {
        operation: 'list_rows',
        list_rows: {
          limit: 25,
          where_filters: { status: { column: 'status', operator: 'eq', value: '{{components.status.value}}' } },
        },
      },
    });
    client.runQuery.mockResolvedValue({ status: 'ok', data: [{ id: 1 }] });

    const result = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'q1',
      version_id: 'v1',
    });

    expect(client.getQuery).toHaveBeenCalledWith('q1', 'v1');
    expect(textOf(result)).toMatchObject({
      status: 'ok',
      warnings: [expect.stringMatching(/components\.\*.*viewer/i)],
    });
  });

  it('does not add warnings to a static query result', async () => {
    const client = makeClient();
    client.getQuery.mockResolvedValue({ id: 'q1', kind: 'postgresql', options: { mode: 'sql', query: 'select 1' } });
    client.runQuery.mockResolvedValue({ status: 'ok', data: [{ '?column?': 1 }] });

    const result = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'q1',
      version_id: 'v1',
    });

    expect(textOf(result)).toEqual({
      status: 'ok', data: [{ '?column?': 1 }],
      execution: { query_id: 'q1', datasource_kind: 'postgresql', preflight: 'explicit_read' },
    });
  });

  it('returns a user-operated datasource repair link after a runtime connection failure', async () => {
    const client = makeClient();
    client.getQuery.mockResolvedValue({
      id: 'q1', kind: 'postgresql', data_source_id: 'pg1',
      datasource_settings_url: 'http://localhost:8082/acme/data-sources/pg1',
      options: { mode: 'sql', query: 'select id from orders limit 25' },
    });
    client.runQuery.mockResolvedValue({ status: 'failed', data: { code: '08006' }, message: 'connection refused' });

    const result = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'q1', version_id: 'v1',
    });

    expect(textOf(result)).toMatchObject({
      status: 'failed',
      recovery: {
        action: 'open_datasource_settings',
        url: 'http://localhost:8082/acme/data-sources/pg1',
        instruction: expect.stringMatching(/Ask the user.*in-app browser.*do not enter credentials.*Retry only after/is),
      },
    });
  });

  it.each([
    ['MySQL', { status: 'failed', category: 'authentication', data: { code: 'ER_ACCESS_DENIED_ERROR', sqlState: '28000' } }],
    ['MSSQL', { status: 'failed', category: 'connection', data: { code: 'ESOCKET' } }],
    ['MongoDB', { status: 'failed', category: 'connection', data: { name: 'MongoNetworkError' } }],
    ['REST', { status: 'failed', category: 'authentication', data: { responseObject: { statusCode: 401 } } }],
  ])('uses ToolJet structured recovery for %s failures', async (_kind, failure) => {
    const client = makeClient();
    client.getQuery.mockResolvedValue({
      id: 'q1', kind: 'postgresql', data_source_id: 'ds1',
      datasource_settings_url: 'http://localhost:8082/acme/data-sources/ds1',
      options: { mode: 'sql', query: 'select id from orders limit 25' },
    });
    client.runQuery.mockResolvedValue(failure);

    const result = await runQueryTool(client as unknown as ToolJetClient).handler({ query_id: 'q1', version_id: 'v1' });
    expect(textOf(result)).toMatchObject({
      status: 'failed',
      recovery: { action: 'open_datasource_settings' },
    });
  });

  it.each([
    [{ code: 'ER_ACCESS_DENIED_ERROR', sqlState: '28000' }, 'connection'],
    [{ code: 'ELOGIN' }, 'connection'],
    [{ code: 'ER_NO_SUCH_TABLE' }, 'schema_name'],
  ])('supports older servers using structured driver fields %o', async (data, expected) => {
    const client = makeClient();
    client.getQuery.mockResolvedValue({
      id: 'q1', kind: 'mysql', data_source_id: 'ds1',
      datasource_settings_url: 'http://localhost:8082/acme/data-sources/ds1',
      options: { mode: 'sql', query: 'select id from orders limit 25' },
    });
    client.runQuery.mockResolvedValue({ status: 'failed', data });

    const parsed = textOf(await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'q1', version_id: 'v1',
    }));
    if (expected === 'connection') expect(parsed.recovery).toMatchObject({ action: 'open_datasource_settings' });
    else expect(parsed.schema_hint).toMatchObject({ kind: 'schema_name_error' });
  });

  it('requires verification for a structurally unknown failure instead of guessing', async () => {
    const client = makeClient();
    client.getQuery.mockResolvedValue({
      id: 'q1', kind: 'postgresql', data_source_id: 'ds1',
      options: { mode: 'sql', query: 'select id from orders limit 25' },
    });
    client.runQuery.mockResolvedValue({ status: 'failed', category: 'unknown', message: 'opaque failure' });

    const parsed = textOf(await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'q1', version_id: 'v1',
    }));
    expect(parsed).not.toHaveProperty('recovery');
    expect(parsed.verification).toMatchObject({ action: 'test_datasource_connection', datasource_id: 'ds1' });
  });

  it('refuses SELECT star before execution, even when it has a limit', async () => {
    const client = makeClient();
    client.getQuery.mockResolvedValue({
      id: 'q1', name: 'unknownRows', kind: 'postgresql',
      options: { mode: 'sql', query: 'SELECT * FROM unknown_table LIMIT 25' },
    });

    const result = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'q1', version_id: 'v1',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/refused.*SELECT \*.*Inspect the schema.*required columns/i);
    expect(client.runQuery).not.toHaveBeenCalled();
  });

  it('runs an unbounded read only after a same-source count proves it is small', async () => {
    const client = makeClient();
    client.getQuery
      .mockResolvedValueOnce({
        id: 'rows', name: 'listOrders', kind: 'postgresql', data_source_id: 'pg-main',
        options: { mode: 'sql', query: 'SELECT id, status FROM orders' },
      })
      .mockResolvedValueOnce({
        id: 'count', name: 'countOrders', kind: 'postgresql', data_source_id: 'pg-main',
        options: { mode: 'sql', query: 'SELECT COUNT(*) AS total FROM orders' },
      });
    client.runQuery
      .mockResolvedValueOnce({ status: 'ok', data: [{ total: '48' }] })
      .mockResolvedValueOnce({ status: 'ok', data: [{ id: 1, status: 'open' }] });

    const result = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'rows', count_query_id: 'count', version_id: 'v1',
    });

    expect(client.runQuery).toHaveBeenCalledTimes(2);
    expect(textOf(result)).toMatchObject({
      status: 'ok',
      preflight: { count_query_id: 'count', row_count: 48, threshold: 1000 },
    });
  });

  it('preserves a completed count preflight when the target transport throws', async () => {
    const client = makeClient();
    client.getQuery
      .mockResolvedValueOnce({
        id: 'rows', name: 'listOrders', kind: 'postgresql', data_source_id: 'pg-main',
        options: { mode: 'sql', query: 'SELECT id, status FROM orders' },
      })
      .mockResolvedValueOnce({
        id: 'count', name: 'countOrders', kind: 'postgresql', data_source_id: 'pg-main',
        options: { mode: 'sql', query: 'SELECT COUNT(*) AS total FROM orders' },
      });
    client.runQuery
      .mockResolvedValueOnce({ status: 'ok', data: [{ total: 48 }] })
      .mockRejectedValueOnce(new Error('socket closed'));

    const result = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'rows', count_query_id: 'count', version_id: 'v1',
    });

    expect(textOf(result)).toMatchObject({
      status: 'failed', message: 'socket closed',
      preflight: { count_query_id: 'count', row_count: 48, threshold: 1000 },
    });
  });

  it('runs an approved Supabase count preflight before an unbounded Supabase read', async () => {
    const client = makeClient();
    client.getQuery
      .mockResolvedValueOnce({
        id: 'rows', kind: 'supabase', data_source_id: 'sb-main',
        options: { operation: 'get_rows', get_table_name: 'deployments' },
      })
      .mockResolvedValueOnce({
        id: 'count', kind: 'supabase', data_source_id: 'sb-main',
        options: { operation: 'count_rows', count_table_name: 'deployments', count_filters: [] },
      });
    client.runQuery
      .mockResolvedValueOnce({ status: 'ok', data: [{ count: 48 }] })
      .mockResolvedValueOnce({ status: 'ok', data: [{ id: 1 }] });

    const result = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'rows', count_query_id: 'count', version_id: 'v1', user_confirmed_remote_read: true,
    });

    expect(client.runQuery).toHaveBeenCalledTimes(2);
    expect(textOf(result)).toMatchObject({ status: 'ok', preflight: { row_count: 48 } });
  });

  it('reports the observed large count and requires explicit user confirmation before the target run', async () => {
    const client = makeClient();
    client.getQuery
      .mockResolvedValueOnce({
        id: 'rows', name: 'listOrders', kind: 'postgresql', data_source_id: 'pg-main',
        options: { mode: 'sql', query: 'SELECT id, status FROM orders' },
      })
      .mockResolvedValueOnce({
        id: 'count', name: 'countOrders', kind: 'postgresql', data_source_id: 'pg-main',
        options: { mode: 'sql', query: 'SELECT COUNT(*) AS total FROM orders' },
      });
    client.runQuery.mockResolvedValueOnce({ status: 'ok', data: [{ total: 2_400_000 }] });

    const result = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'rows', count_query_id: 'count', version_id: 'v1',
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(
      /target query was not run.*2400000 rows.*server-side pagination.*ask explicitly.*user_confirmed_large_read:true/i
    );
    expect(client.runQuery).toHaveBeenCalledTimes(1);
  });

  it('honors explicit confirmation after rechecking the large count', async () => {
    const client = makeClient();
    client.getQuery
      .mockResolvedValueOnce({
        id: 'rows', name: 'listOrders', kind: 'postgresql', data_source_id: 'pg-main',
        options: { mode: 'sql', query: 'SELECT id, status FROM orders' },
      })
      .mockResolvedValueOnce({
        id: 'count', name: 'countOrders', kind: 'postgresql', data_source_id: 'pg-main',
        options: { mode: 'sql', query: 'SELECT COUNT(*) AS total FROM orders' },
      });
    client.runQuery
      .mockResolvedValueOnce({ status: 'ok', data: [{ total: 2400 }] })
      .mockResolvedValueOnce({ status: 'ok', data: [{ id: 1, status: 'open' }] });

    const result = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'rows', count_query_id: 'count', version_id: 'v1',
      user_confirmed_large_read: true,
    });

    expect(textOf(result)).toMatchObject({
      status: 'ok',
      preflight: { row_count: 2400 },
      warnings: [expect.stringMatching(/User-confirmed large read.*server-side pagination/i)],
    });
  });

  it('does not execute a billable warehouse read without explicit confirmation', async () => {
    const client = makeClient();
    client.getQuery.mockResolvedValue({
      id: 'warehouse-page', name: 'warehousePage', kind: 'bigquery', data_source_id: 'bq-main',
      options: { mode: 'sql', query: 'SELECT id FROM dataset.orders LIMIT 25' },
    });

    const refused = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'warehouse-page', version_id: 'v1',
    });
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toMatch(/scan charges.*user_confirmed_billable_read:true.*explicit approval/i);
    expect(client.runQuery).not.toHaveBeenCalled();

    client.runQuery.mockResolvedValue({ status: 'ok', data: [{ id: 1 }] });
    const approved = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'warehouse-page', version_id: 'v1', user_confirmed_billable_read: true,
    });
    expect(textOf(approved)).toMatchObject({ status: 'ok', data: [{ id: 1 }] });
    expect(client.runQuery).toHaveBeenCalledOnce();
  });

  it('requires exact approval for a static REST GET and returns its diagnostic metadata', async () => {
    const client = makeClient();
    client.getQuery.mockResolvedValue({
      id: 'latest-release', name: 'getLatestRelease', kind: 'restapi', data_source_id: 'github',
      options: { method: 'get', url: '/repos/facebook/react/releases/latest', url_params: [['per_page', '3']] },
    });

    const refused = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'latest-release', version_id: 'v1',
    });
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toMatch(/remote reads.*quota.*unbounded.*ask explicitly.*user_confirmed_remote_read:true/i);
    expect(client.runQuery).not.toHaveBeenCalled();

    client.runQuery.mockResolvedValue({
      status: 'ok',
      data: { tag_name: 'v19.2.8' },
      metadata: {
        request: { url: 'https://api.github.com/repos/facebook/react/releases/latest', params: { per_page: '3' } },
        response: { statusCode: 200, headers: { 'x-ratelimit-remaining': '59' } },
      },
    });
    const approved = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'latest-release', version_id: 'v1', user_confirmed_remote_read: true,
    });
    expect(textOf(approved)).toMatchObject({
      status: 'ok',
      data: { tag_name: 'v19.2.8' },
      execution: { query_id: 'latest-release', datasource_kind: 'restapi', preflight: 'explicit_read' },
      metadata: {
        request: { params: { per_page: '3' } },
        response: { statusCode: 200 },
      },
      warnings: [expect.stringMatching(/User-confirmed REST GET.*metadata\.response.*pagination/i)],
    });
    expect(client.runQuery).toHaveBeenCalledOnce();
  });

  it('truncates oversized REST data returned to MCP after the approved request completes', async () => {
    const client = makeClient();
    client.getQuery.mockResolvedValue({
      id: 'large-rest', kind: 'restapi', options: { method: 'get', url: '/large' },
    });
    client.runQuery.mockResolvedValue({ status: 'ok', data: { payload: 'x'.repeat(40_000) } });

    const result = await runQueryTool(client as unknown as ToolJetClient).handler({
      query_id: 'large-rest', version_id: 'v1', user_confirmed_remote_read: true,
    });
    expect(textOf(result)).toMatchObject({
      status: 'ok',
      data: { mcp_truncated: true, original_json_characters: expect.any(Number) },
      warnings: expect.arrayContaining([expect.stringMatching(/truncated.*request already completed.*pagination/i)]),
    });
  });
});

describe('run_queries tool', () => {
  it('loads metadata/environment once and preserves ordered per-query read results', async () => {
    const client = makeClient();
    client.getQueries.mockResolvedValue([
      {
        id: 'q1', name: 'overview', kind: 'tooljetdb',
        options: {
          operation: 'list_rows', table_id: 'orders',
          list_rows: { aggregates: { count: { column: 'id', aggFx: 'count' } } },
        },
      },
      {
        id: 'q2', name: 'page', kind: 'tooljetdb',
        datasource_settings_url: 'http://localhost:8082/acme/data-sources/tjdb',
        options: {
          operation: 'list_rows', table_id: 'orders',
          list_rows: { limit: 25, offset: '{{components.orders.pageIndex}}' },
        },
      },
    ]);
    client.getDevelopmentEnvironmentId.mockResolvedValue('dev');
    client.runQuery
      .mockResolvedValueOnce({ status: 'ok', data: [{ count: 48 }] })
      .mockRejectedValueOnce(new Error('connect ETIMEDOUT'));

    const result = await runQueriesTool(client as unknown as ToolJetClient).handler({
      query_ids: ['q1', 'q2'], version_id: 'v1',
    });

    expect(client.getQueries).toHaveBeenCalledOnce();
    expect(client.getDevelopmentEnvironmentId).toHaveBeenCalledOnce();
    expect(client.runQuery).toHaveBeenCalledTimes(2);
    expect(textOf(result)).toEqual({ queries: [
      { query_id: 'q1', name: 'overview', status: 'ok', data: [{ count: 48 }],
        execution: { query_id: 'q1', datasource_kind: 'tooljetdb', preflight: 'automatic_read' } },
      {
        query_id: 'q2', name: 'page', status: 'failed', message: 'connect ETIMEDOUT',
        warnings: [expect.stringMatching(/components\.\*.*viewer/i)],
      },
    ] });
  });

  it('refuses an unsafe batch before resolving an environment or running anything', async () => {
    const client = makeClient();
    client.getQueries.mockResolvedValue([
      { id: 'delete', kind: 'tooljetdb', options: { operation: 'delete_rows' } },
    ]);
    const result = await runQueriesTool(client as unknown as ToolJetClient).handler({
      query_ids: ['delete'], version_id: 'v1',
    });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/refused .*delete_rows.*not a proven bounded read/i);
    // A write must not be offered the confirmed-remote-read escape hatch.
    expect(result.content[0]!.text).not.toMatch(/user_confirmed_remote_read/);
    expect(client.getDevelopmentEnvironmentId).not.toHaveBeenCalled();
    expect(client.runQuery).not.toHaveBeenCalled();
  });

  it('only classifies single proven SQL reads as batch safe', () => {
    expect(batchSafeRead({ id: 's', kind: 'postgresql', options: { mode: 'sql', query: 'SELECT 1' } }).safe).toBe(true);
    expect(batchSafeRead({ id: 'b', kind: 'postgresql', options: { mode: 'sql', query: 'SELECT id FROM users LIMIT 25' } }).safe).toBe(true);
    expect(batchSafeRead({ id: 'u', kind: 'postgresql', options: { mode: 'sql', query: 'SELECT id FROM users' } }).safe).toBe(false);
    expect(batchSafeRead({ id: 'star', kind: 'postgresql', options: { mode: 'sql', query: 'SELECT * FROM users LIMIT 25' } }).safe).toBe(false);
    expect(batchSafeRead({ id: 'w', kind: 'postgresql', options: { mode: 'sql', query: 'UPDATE users SET active=true' } }).safe).toBe(false);
    expect(batchSafeRead({ id: 'r', kind: 'restapi', options: { method: 'get', url: '/items' } }).safe).toBe(false);
  });
});

describe('get_component_catalog tool', () => {
  it('returns the real catalog', async () => {
    const client = makeClient();
    const tool = getComponentCatalogTool(client as unknown as ToolJetClient);
    const result = await tool.handler({});

    expect(textOf(result)).toEqual(getCatalog());
    expect(result.isError).toBeUndefined();
  });

  it('batches distinct component types and returns only requested catalog sections', async () => {
    const client = makeClient();
    const tool = getComponentCatalogTool(client as unknown as ToolJetClient);
    const result = await tool.handler({
      types: ['Table', 'Chart', 'Table', 'NotAComponent'],
      sections: ['overview', 'events'],
    });

    const body = textOf(result) as any;
    expect(body.components.map((component: any) => component.type)).toEqual(['Table', 'Chart']);
    expect(body.components[0]).toHaveProperty('events');
    expect(body.components[0]).not.toHaveProperty('properties');
    expect(body.unknown_types).toEqual(['NotAComponent']);
  });

  it('suggests pack types for guessed shadcn names', async () => {
    // A Luna build asked for ShadDataTable, ShadMetric and ShadCard, which do not exist, and got no guidance.
    const client = makeClient();
    const tool = getComponentCatalogTool(client as unknown as ToolJetClient);
    const body = textOf(await tool.handler({ types: ['ShadDataTable', 'ShadMetric', 'ShadCard', 'ShadButton'] })) as any;
    expect(body.unknown_types).toEqual(['ShadDataTable', 'ShadMetric', 'ShadCard']);
    expect(body.suggestions.ShadDataTable).toContain('ShadTable');
    expect(body.suggestions.ShadMetric).toContain('ShadStat');
    expect(body.suggestions.ShadCard.join(' ')).toMatch(/FlexContainer/);
    expect(body.pack_types).toContain('ShadDialog');
  });

  it('defaults typed reads to compact authoring contracts and preserves exact key lookups', async () => {
    const client = makeClient();
    const tool = getComponentCatalogTool(client as unknown as ToolJetClient);

    const compact = textOf(await tool.handler({ type: 'Table' })) as any;
    const compactData = compact.properties.find((property: any) => property.key === 'data');
    expect(compactData).toEqual(expect.objectContaining({ key: 'data' }));
    expect(compactData).not.toHaveProperty('label');
    expect(compactData).not.toHaveProperty('default');
    expect(compact).not.toHaveProperty('styles');

    const exact = textOf(await tool.handler({
      type: 'Table',
      sections: ['properties'],
      property_keys: ['data'],
    })) as any;
    expect(exact.properties[0]).toHaveProperty('default');
  });

  it('batches per-type catalog projections without loading the union of their sections', async () => {
    const client = makeClient();
    const tool = getComponentCatalogTool(client as unknown as ToolJetClient);
    const body = textOf(await tool.handler({
      requests: [
        { type: 'Table', sections: ['authoringHints'] },
        { type: 'Text', sections: ['styles'], style_keys: ['textSize'] },
      ],
    })) as any;

    expect(body.components[0]).toHaveProperty('authoringHints');
    expect(body.components[0]).not.toHaveProperty('styles');
    expect(body.components[1].styles.map((style: any) => style.key)).toEqual(['textSize']);
    expect(body.components[1]).not.toHaveProperty('authoringHints');
  });

  it('resolves GridView lookups to the real Listview mode without inventing a component type', async () => {
    const client = makeClient();
    const tool = getComponentCatalogTool(client as unknown as ToolJetClient);

    const single = textOf(await tool.handler({ type: 'GridView', sections: ['overview', 'authoringHints'] })) as any;
    expect(single.type).toBe('Listview');
    expect(single.alias).toMatchObject({ requested_type: 'GridView' });
    expect(single.alias.note).toMatch(/mode:"grid".*type:"Listview"/i);

    const batch = textOf(await tool.handler({
      types: ['Listview', 'Gridview', 'NotAComponent'],
      sections: ['overview'],
    })) as any;
    expect(batch.components).toHaveLength(1);
    expect(batch.components[0]).toMatchObject({ type: 'Listview', requested_aliases: ['Gridview'] });
    expect(batch.unknown_types).toEqual(['NotAComponent']);
  });

  it('serves legacy schemas only for repair and names the modern replacement', async () => {
    const client = makeClient();
    const tool = getComponentCatalogTool(client as unknown as ToolJetClient);
    const result = textOf(await tool.handler({ type: 'KanbanBoard', sections: ['overview'] })) as any;

    expect(result).toMatchObject({
      type: 'KanbanBoard',
      deprecated: true,
      replacement: 'Kanban',
    });
    expect(result.deprecation_note).toMatch(/existing apps.*Use "Kanban" for new components/i);
  });

  it('can narrow property/style arrays for one component contract', async () => {
    const client = makeClient();
    const tool = getComponentCatalogTool(client as unknown as ToolJetClient);
    const result = await tool.handler({
      type: 'Table',
      sections: ['properties', 'styles'],
      property_keys: ['data'],
      style_keys: ['borderRadius'],
    });

    const body = textOf(result) as any;
    expect(body.type).toBe('Table');
    expect(body.properties.map((property: any) => property.key)).toEqual(['data']);
    expect(body.styles.every((style: any) => style.key === 'borderRadius')).toBe(true);
    expect(body).not.toHaveProperty('events');
  });

  it('returns exact nested defaults through a selective property lookup', async () => {
    const client = makeClient();
    const result = await getComponentCatalogTool(client as unknown as ToolJetClient).handler({
      types: ['Calendar', 'Timeline'],
      sections: ['properties'],
      property_keys: ['events', 'data'],
    });

    const body = textOf(result) as any;
    const calendarDefault = body.components[0].properties[0].default;
    const timelineDefault = body.components[1].properties[0].default;
    expect(calendarDefault).not.toContain('…');
    expect(calendarDefault).toMatch(/title.*start.*end.*allDay/s);
    expect(timelineDefault).not.toContain('…');
    expect(timelineDefault).toMatch(/title.*subTitle.*date.*iconBackgroundColor/s);
  });

  it('returns Text height guidance from the catalog', async () => {
    const client = makeClient();
    const result = await getComponentCatalogTool(client as unknown as ToolJetClient).handler({
      type: 'Text',
      sections: ['renderingHints'],
    });

    const body = textOf(result) as any;
    expect(body.renderingHints.minimumSingleLineHeight).toMatch(/textSize \* lineHeight \+ 6px/);
    expect(body.renderingHints.headingExamples['24px at 1.5 line-height']).toBe('50px authored height');
  });

  it('returns only nested Table authoring hints when requested', async () => {
    const client = makeClient();
    const tool = getComponentCatalogTool(client as unknown as ToolJetClient);
    const result = await tool.handler({ type: 'Table', sections: ['authoringHints'] });

    const body = textOf(result) as any;
    expect(body.authoringHints.rowActionButtons.columnExample.columnType).toBe('button');
    expect(body.authoringHints.rowActionButtons.eventExample.ref).toBe('actions::view-action');
    expect(body.authoringHints.hiddenDataColumns.columnExample).toMatchObject({
      key: 'id',
      columnVisibility: false,
    });
    expect(body).not.toHaveProperty('properties');
    expect(body).not.toHaveProperty('actions');
  });

  it('returns the Kanban card-child and wrapping contract on demand', async () => {
    const client = makeClient();
    const result = await getComponentCatalogTool(client as unknown as ToolJetClient).handler({
      type: 'Kanban',
      sections: ['authoringHints'],
    });

    const body = textOf(result) as any;
    expect(body.authoringHints.cardContent.wrappedText.recommendedComponent).toBe('Html');
    expect(body.authoringHints.cardContent.renderingRule).toMatch(/blank card bodies/i);
    expect(body.authoringHints.cardContent.mcpDefaultRule).toMatch(/materializes.*default card children/i);
  });

  it('returns the ModalV2 native slot authoring contract on demand', async () => {
    const client = makeClient();
    const result = await getComponentCatalogTool(client as unknown as ToolJetClient).handler({
      type: 'ModalV2',
      sections: ['defaultChildren', 'authoringHints'],
    });

    const body = textOf(result) as any;
    expect(body.authoringHints.nativeSlots).toMatchObject({
      mcpField: 'slot_name',
      allowedValues: ['header', 'body', 'footer'],
      defaultValue: 'body',
    });
    expect(body.defaultChildren.some((child: any) => child.slotName === 'header')).toBe(true);
  });
});

describe('add_events tool', () => {
  it('blocks modal actions aimed at non-modal components', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      pages: [{ id: 'p1', components: [
        { id: 'btn1', name: 'open', type: 'Button' },
        { id: 'txt1', name: 'notAModal', type: 'Text' },
      ] }],
      queries: [], events: [],
    });

    const result = await addEventsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1',
      events: [{
        source_id: 'btn1', source_type: 'component', trigger: 'onClick',
        action: { actionId: 'show-modal', modal: 'txt1' },
      }],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/show-modal target must be a Modal, ModalV2 or ShadDialog, not Text/i);
    expect(client.createEvents).not.toHaveBeenCalled();
  });

  it('validates control-component handles and required parameter arrays from the target catalog', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      pages: [{ id: 'p1', components: [
        { id: 'btn1', name: 'setTitle', type: 'Button' },
        { id: 'txt1', name: 'title', type: 'Text' },
      ] }],
      queries: [], events: [],
    });

    const invalidHandle = await addEventsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1',
      events: [{
        source_id: 'btn1', source_type: 'component', trigger: 'onClick',
        action: {
          actionId: 'control-component', componentId: 'txt1',
          componentSpecificActionHandle: 'definitely-not-real', componentSpecificActionParams: [],
        },
      }],
    });
    expect(invalidHandle.isError).toBe(true);
    expect(invalidHandle.content[0]!.text).toMatch(/not valid for Text.*Valid actions/i);

    const missingParams = await addEventsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1',
      events: [{
        source_id: 'btn1', source_type: 'component', trigger: 'onClick',
        action: { actionId: 'control-component', componentId: 'txt1', componentSpecificActionHandle: 'setText' },
      }],
    });
    expect(missingParams.isError).toBe(true);
    expect(missingParams.content[0]!.text).toMatch(/setText.*requires componentSpecificActionParams.*text/i);
    expect(client.createEvents).not.toHaveBeenCalled();
  });

  it('blocks alert actions that would silently display nothing', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      pages: [{ id: 'p1', components: [{ id: 'btn1', name: 'save', type: 'Button' }] }],
      queries: [], events: [],
    });

    const result = await addEventsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1',
      events: [{
        source_id: 'btn1', source_type: 'component', trigger: 'onClick',
        action: { actionId: 'show-alert', message: 'Saved' },
      }],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/alertType must be success, info, warning, or error/i);
    expect(client.createEvents).not.toHaveBeenCalled();
  });

  it('blocks a dead Kanban onCardSelected handler when the card modal is disabled', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      pages: [{ id: 'p1', components: [{
        id: 'board1', name: 'dispatchBoard', type: 'Kanban',
        properties: { openModalOnCardClick: { value: false } },
      }] }],
      queries: [], events: [],
    });

    const result = await addEventsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1',
      events: [{
        source_id: 'board1', source_type: 'component', trigger: 'onCardSelected',
        action: { actionId: 'show-alert', message: 'Selected' },
      }],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/onCardSelected cannot fire.*openModalOnCardClick is false/i);
    expect(client.createEvents).not.toHaveBeenCalled();
  });

  it('blocks handlers placed after switch-page in the same trigger chain', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      pages: [
        { id: 'p1', components: [{ id: 'btn1', name: 'viewDetails', type: 'Button' }] },
        { id: 'p2', components: [] },
      ],
      queries: [{ id: 'q1', name: 'loadDetails' }],
      events: [],
    });

    const result = await addEventsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1',
      version_id: 'v1',
      events: [
        {
          source_id: 'btn1', source_type: 'component', trigger: 'onClick',
          action: { actionId: 'switch-page', pageId: 'p2' },
        },
        {
          source_id: 'btn1', source_type: 'component', trigger: 'onClick',
          action: { actionId: 'run-query', queryId: 'q1' },
        },
      ],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/switch-page must be the LAST handler.*later handlers \(run-query\)/s);
    expect(client.createEvents).not.toHaveBeenCalled();
  });

  it('blocks an incremental handler that would be appended after a persisted switch-page', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      pages: [
        { id: 'p1', components: [{ id: 'btn1', name: 'viewDetails', type: 'Button' }] },
        { id: 'p2', components: [] },
      ],
      queries: [],
      events: [{
        id: 'nav', name: 'Open details', sourceId: 'btn1', target: 'component', index: 0,
        event: { eventId: 'onClick', actionId: 'switch-page', pageId: 'p2' },
      }],
    });

    const result = await addEventsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1',
      events: [{
        source_id: 'btn1', source_type: 'component', trigger: 'onClick',
        action: { actionId: 'show-alert', message: 'Opening', alertType: 'info' },
      }],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/Persisted event "Open details".*switch-page must be the LAST.*show-alert/s);
    expect(client.createEvents).not.toHaveBeenCalled();
  });

  it('accepts state and query actions before a final switch-page', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      pages: [
        { id: 'p1', components: [{ id: 'btn1', name: 'viewDetails', type: 'Button' }] },
        { id: 'p2', components: [] },
      ],
      queries: [{ id: 'q1', name: 'loadDetails' }],
      events: [],
    });
    client.createEvents.mockResolvedValue({ created: 3 });

    const result = await addEventsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1',
      version_id: 'v1',
      events: [
        {
          source_id: 'btn1', source_type: 'component', trigger: 'onClick',
          action: { actionId: 'set-custom-variable', key: 'selectedId', value: '{{1}}' },
        },
        {
          source_id: 'btn1', source_type: 'component', trigger: 'onClick',
          action: { actionId: 'run-query', queryId: 'q1' },
        },
        {
          source_id: 'btn1', source_type: 'component', trigger: 'onClick',
          action: { actionId: 'switch-page', pageId: 'p2' },
        },
      ],
    });

    expect(result.isError).not.toBe(true);
    expect(client.createEvents).toHaveBeenCalled();
  });

  it('passes Table Button-column target and compound ref to the client', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      pages: [{ id: 'p1', components: [{
        id: 'tbl1',
        name: 'orders',
        type: 'Table',
        properties: { columns: { value: [{ key: 'actions', name: 'Actions', columnType: 'button', buttons: [{ id: 'view-action' }] }] } },
      }] }],
      queries: [{ id: 'q1', name: 'viewOrder' }],
      events: [],
    });
    client.createEvents.mockResolvedValue({ created: 1 });
    const tool = addEventsTool(client as unknown as ToolJetClient);
    const result = await tool.handler({
      app_id: 'app1',
      version_id: 'v1',
      events: [
        {
          source_id: 'tbl1',
          source_type: 'table_column',
          ref: 'actions::view-action',
          trigger: 'onClick',
          action: { actionId: 'run-query', queryId: 'q1', queryName: 'viewOrder' },
        },
      ],
    });

    expect(client.createEvents).toHaveBeenCalledWith({
      appId: 'app1',
      versionId: 'v1',
      existingEvents: [],
      events: [
        {
          sourceId: 'tbl1',
          sourceType: 'table_column',
          ref: 'actions::view-action',
          trigger: 'onClick',
          action: { actionId: 'run-query', queryId: 'q1', queryName: 'viewOrder' },
        },
      ],
    });
    expect(textOf(result)).toEqual({ created: 1, warnings: [] });
  });

  it('accepts and validates the exact set-table-page action contract', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      pages: [{ id: 'p1', components: [{ id: 'tbl1', name: 'orders', type: 'Table' }] }],
      queries: [],
      events: [],
    });
    client.createEvents.mockResolvedValue({ created: 1 });

    const result = await addEventsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1',
      version_id: 'v1',
      events: [{
        source_id: 'tbl1',
        source_type: 'component',
        trigger: 'onSearch',
        action: { actionId: 'set-table-page', table: 'tbl1', pageIndex: '{{1}}' },
      }],
    });

    expect(textOf(result)).toEqual({ created: 1, warnings: [] });
    expect(client.createEvents).toHaveBeenCalled();
  });

  it('warns that generate-file PDF needs pre-formed bytes', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      pages: [{ id: 'p1', components: [{ id: 'btn1', name: 'download', type: 'Button' }] }],
      queries: [],
      events: [],
    });
    client.createEvents.mockResolvedValue({ created: 1 });

    const result = await addEventsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1',
      version_id: 'v1',
      events: [{
        source_id: 'btn1',
        source_type: 'component',
        trigger: 'onClick',
        action: { actionId: 'generate-file', fileType: 'pdf', data: '{{queries.report.data}}' },
      }],
    });

    expect(textOf(result)).toMatchObject({ created: 1 });
    expect((textOf(result) as any).warnings.join(' ')).toMatch(/PDF is a pass-through.*pre-formed PDF bytes/is);
  });

  it('blocks set-table-page when its Table target or pageIndex is missing', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      pages: [{ id: 'p1', components: [{ id: 'tbl1', name: 'orders', type: 'Table' }] }],
      queries: [],
      events: [],
    });

    const result = await addEventsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1',
      version_id: 'v1',
      events: [{
        source_id: 'tbl1',
        source_type: 'component',
        trigger: 'onSearch',
        action: { actionId: 'set-table-page' },
      }],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/set-table-page Table target.*pageIndex/i);
    expect(client.createEvents).not.toHaveBeenCalled();
  });
});

describe('add_page tool', () => {
  it('requires a sidebar icon and passes it to the client', async () => {
    const client = makeClient();
    client.createPage.mockResolvedValue({ page_id: 'p2', name: 'Customers' });
    const tool = addPageTool(client as unknown as ToolJetClient);

    expect(tool.inputSchema.icon.safeParse(undefined).success).toBe(false);
    expect(tool.inputSchema.icon.safeParse('IconUsers').success).toBe(true);

    const result = await tool.handler({
      app_id: 'app1',
      version_id: 'v1',
      name: 'Customers',
      icon: 'IconUsers',
    });
    expect(client.createPage).toHaveBeenCalledWith({
      appId: 'app1',
      versionId: 'v1',
      name: 'Customers',
      icon: 'IconUsers',
    });
    expect(textOf(result)).toEqual({ page_id: 'p2', name: 'Customers' });
  });
});

describe('get_app_summary tool', () => {
  const summary = {
    app_id: 'app1',
    name: 'Operations',
    version_id: 'v1',
    pages: [
      {
        id: 'p1',
        name: 'Home',
        handle: 'home',
        icon: 'IconLayoutDashboard',
        hidden: true,
        index: 1,
        components: [
          {
            id: 'c1',
            name: 'ordersTable',
            type: 'Table',
            layouts: { desktop: { top: 10, left: 2, width: 40, height: 300 } },
            properties: {
              data: { value: '{{queries.listOrders.data.map(r => ({name: r.name}))}}' },
              columns: { value: [{ key: 'id' }, { key: 'status' }] },
            },
            styles: { borderRadius: { value: 8 } },
          },
          {
            id: 'c2',
            name: 'title',
            type: 'Text',
            layouts: { desktop: { top: 0, left: 2, width: 20, height: 4 } },
            properties: { text: { value: 'Orders' } },
          },
        ],
      },
    ],
    queries: [
      {
        id: 'q1',
        name: 'listOrders',
        kind: 'tooljetdb',
        data_source_id: 'ds1',
        options: { operation: 'list_rows', table_id: 'orders' },
      },
    ],
    events: [
      {
        id: 'e1',
        name: 'refresh',
        sourceId: 'c1',
        target: 'component',
        event: { eventId: 'onPageChanged', actionId: 'run-query' },
      },
    ],
  };

  it('defaults to a bounded structural summary', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue(summary);
    const tool = getAppSummaryTool(client as unknown as ToolJetClient);
    const result = await tool.handler({ app_id: 'app1' });

    const body = textOf(result) as any;
    expect(body.pages[0].components[0]).toEqual({
      id: 'c1',
      name: 'ordersTable',
      type: 'Table',
      layouts: { desktop: { top: 10, left: 2, width: 40, height: 300 } },
    });
    expect(body.queries[0]).not.toHaveProperty('options');
    expect(body.events[0]).not.toHaveProperty('event');
  });

  it('filters sections/entities and returns exact dotted value paths', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue(summary);
    const tool = getAppSummaryTool(client as unknown as ToolJetClient);
    const result = await tool.handler({
      app_id: 'app1',
      sections: ['pages'],
      page_names: ['Home'],
      component_types: ['Table'],
      app_fields: ['app_id'],
      page_fields: ['id', 'name', 'hidden', 'index'],
      component_fields: ['id', 'name', 'properties.data.value', 'styles.borderRadius.value'],
    });

    expect(textOf(result)).toEqual({
      app_id: 'app1',
      pages: [
        {
          id: 'p1',
          name: 'Home',
          hidden: true,
          index: 1,
          components: [
            {
              id: 'c1',
              name: 'ordersTable',
              properties: { data: { value: '{{queries.listOrders.data.map(r => ({name: r.name}))}}' } },
              styles: { borderRadius: { value: 8 } },
            },
          ],
        },
      ],
    });
  });

  it('rejects unknown or unsafe field paths', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue(summary);
    const tool = getAppSummaryTool(client as unknown as ToolJetClient);
    const result = await tool.handler({
      app_id: 'app1',
      component_fields: ['properties.__proto__.polluted'],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/invalid path/i);
  });
});

describe('get_app tool', () => {
  it('calls client.getApp with app_id and returns the result', async () => {
    const client = makeClient();
    const app = { id: 'app1', name: 'My App' };
    client.getApp.mockResolvedValue(app);

    const tool = getAppTool(client as unknown as ToolJetClient);
    const result = await tool.handler({ app_id: 'app1' });

    expect(client.getApp).toHaveBeenCalledWith('app1');
    expect(textOf(result)).toEqual(app);
  });

  it('returns isError on client failure', async () => {
    const client = makeClient();
    client.getApp.mockRejectedValue(new Error('not found'));

    const tool = getAppTool(client as unknown as ToolJetClient);
    const result = await tool.handler({ app_id: 'app1' });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain('Error:');
  });
});

describe('add_query tool', () => {
  it('maps snake_case args to client.createQuery params and returns the result', async () => {
    const client = makeClient();
    const created = { query_id: 'q1', name: 'getUsers' };
    client.listDatasources.mockResolvedValue([{ id: 'ds1', name: 'ToolJet DB', kind: 'tooljetdb' }]);
    client.createQuery.mockResolvedValue(created);

    const tool = addQueryTool(client as unknown as ToolJetClient);
    const options = { operation: 'list_rows', table_id: 'users-id', list_rows: { limit: 25 } };
    const result = await tool.handler({
      version_id: 'v1',
      datasource_id: 'ds1',
      name: 'getUsers',
      options,
    });

    expect(client.createQuery).toHaveBeenCalledWith({
      versionId: 'v1',
      dataSourceId: 'ds1',
      name: 'getUsers',
      options,
      kind: 'tooljetdb',
    });
    expect(textOf(result)).toEqual({
      ...created,
      warnings: [],
      validation: { kind: 'tooljetdb', operation: 'list_rows', schema_found: true },
    });
  });

  it('returns isError on client failure', async () => {
    const client = makeClient();
    client.listDatasources.mockResolvedValue([{ id: 'ds1', name: 'ToolJet DB', kind: 'tooljetdb' }]);
    client.createQuery.mockRejectedValue(new Error('bad query'));

    const tool = addQueryTool(client as unknown as ToolJetClient);
    const result = await tool.handler({
      version_id: 'v1',
      datasource_id: 'ds1',
      name: 'getUsers',
      options: { operation: 'list_rows', table_id: 'users-id', list_rows: {} },
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain('Error:');
  });
});

describe('add_component tool', () => {
  it('canonicalizes concise raw component leaves before persisting them', async () => {
    const client = makeClient();
    client.createComponent.mockResolvedValue({ component_id: 'text1' });
    const result = await addComponentTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1', page_id: 'p1', name: 'pageTitle', type: 'Text',
      properties: { text: 'Payments control tower', visibility: '{{true}}' },
      styles: { textSize: 32, fontWeight: 'bold' },
      others: { showOnDesktop: '{{true}}', showOnMobile: '{{false}}' },
      layout: { top: 0, left: 0, width: 20, height: 60 },
    });

    expect(result.isError).not.toBe(true);

    expect(client.createComponent).toHaveBeenCalledWith(expect.objectContaining({
      properties: expect.objectContaining({
        text: { value: 'Payments control tower' },
        visibility: { value: '{{true}}' },
      }),
      styles: expect.objectContaining({ textSize: { value: 32 }, fontWeight: { value: 'bold' } }),
      others: expect.objectContaining({
        showOnDesktop: { value: '{{true}}' },
        showOnMobile: { value: '{{false}}' },
      }),
    }));
  });

  it('suppresses KeyValuePair catalog demo fields when explicit fields are authored', async () => {
    const client = makeClient();
    client.createComponent.mockResolvedValue({ component_id: 'kv1' });
    const result = await addComponentTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1', page_id: 'p1', name: 'assetDetails', type: 'KeyValuePair',
      properties: {
        data: { value: '{{({asset:variables.selectedAsset.name,status:variables.selectedAsset.status})}}' },
        fields: { value: [
          { id: 'asset-custom', key: 'asset', name: 'Asset', autogenerated: false, fieldType: 'string' },
          { id: 'status-custom', key: 'status', name: 'Status', autogenerated: false, fieldType: 'string' },
        ] },
      },
      layout: { top: 0, left: 0, width: 20, height: 300 },
    });

    expect(client.createComponent).toHaveBeenCalledWith(expect.objectContaining({
      properties: expect.objectContaining({
        fieldDeletionHistory: { value: expect.arrayContaining(['name', 'mobile_number', 'status']) },
      }),
    }));
    expect(textOf(result).warnings.join(' ')).toMatch(/fieldDeletionHistory.*demo fields/i);
  });

  it('normalizes explicit static Table definitions to runtime-compatible defaults', async () => {
    const client = makeClient();
    client.createComponent.mockResolvedValue({ component_id: 'c1' });
    const result = await addComponentTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1', page_id: 'p1', name: 'usersTable', type: 'Table',
      properties: {
        data: { value: '{{queries.users.data.map(r => ({id:r.id,name:r.name}))}}' },
        dataSourceSelector: { value: 'rawJson' },
        autogenerateColumns: { value: false },
        columns: { value: [{ id: 'name', name: 'Name', key: 'name', columnType: 'string' }] },
      },
      layout: { top: 0, left: 0, width: 20, height: 600 },
    });

    expect(client.createComponent).toHaveBeenCalledWith(expect.objectContaining({
      properties: expect.objectContaining({
        autogenerateColumns: { value: true },
        useDynamicColumn: { value: '{{false}}' },
        columnData: { value: expect.any(String) },
      }),
    }));
    expect(textOf(result).warnings.join(' ')).toMatch(/normalized autogenerateColumns.*runtime compatibility/i);
  });

  it('normalizes client/server editor labels to persisted booleans before writing', async () => {
    const client = makeClient();
    client.createComponent.mockResolvedValue({ component_id: 'c1' });
    const result = await addComponentTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1', page_id: 'p1', name: 'usersTable', type: 'Table',
      properties: {
        serverSidePagination: { value: 'serverSide' },
        serverSideSearch: { value: 'clientSide' },
      },
      layout: { top: 0, left: 0, width: 20, height: 300 },
    });

    expect(client.createComponent).toHaveBeenCalledWith(expect.objectContaining({
      properties: expect.objectContaining({
        serverSidePagination: { value: true },
        serverSideSearch: { value: false },
      }),
    }));
    expect(textOf(result).warnings.join(' ')).toMatch(/serverSidePagination.*normalized.*boolean/i);
  });

  it('maps snake_case args to client.createComponent params and returns the result', async () => {
    const client = makeClient();
    const created = { component_id: 'c1' };
    client.createComponent.mockResolvedValue(created);

    const tool = addComponentTool(client as unknown as ToolJetClient);
    // lint-clean Table (rawJson + autogenerateColumns) so no warnings are attached
    const properties = {
      data: { value: '{{queries.getUsers.data.map(r => ({name: r.name}))}}' },
      dataSourceSelector: { value: 'rawJson' },
      autogenerateColumns: { value: true },
    };
    const layout = { top: 0, left: 0, width: 10, height: 620 };
    const result = await tool.handler({
      app_id: 'app1',
      version_id: 'v1',
      page_id: 'p1',
      name: 'usersTable',
      type: 'Table',
      properties,
      layout,
    });

    expect(client.createComponent).toHaveBeenCalledWith({
      appId: 'app1',
      versionId: 'v1',
      pageId: 'p1',
      name: 'usersTable',
      type: 'Table',
      properties: {
        ...properties,
        useDynamicColumn: { value: '{{false}}' },
        columnData: { value: expect.any(String) },
      },
      styles: undefined,
      validation: undefined,
      others: undefined,
      layout,
      layouts: undefined,
    });
    expect(textOf(result)).toEqual({ ...created, warnings: [] });
  });

  it('surfaces lint warnings (and does not block) for a Table bound without rawJson', async () => {
    const client = makeClient();
    client.createComponent.mockResolvedValue({ component_id: 'c1' });
    const tool = addComponentTool(client as unknown as ToolJetClient);
    const result = await tool.handler({
      app_id: 'app1',
      version_id: 'v1',
      page_id: 'p1',
      name: 't',
      type: 'Table',
      properties: { data: { value: '{{queries.q.data.map(r => ({name: r.name}))}}' } },
      layout: { top: 0, left: 0, width: 10, height: 300 },
    });
    expect(client.createComponent).toHaveBeenCalled(); // not blocked
    const out = textOf(result) as { component_id: string; warnings: string[] };
    expect(out.component_id).toBe('c1');
    expect(out.warnings.join(' ')).toMatch(/dataSourceSelector is not "rawJson"/);
  });

  it('materializes Kanban default card children and returns their ids', async () => {
    const client = makeClient();
    client.createComponents.mockResolvedValue([
      { component_id: 'board-id', name: 'ticketBoard' },
      { component_id: 'title-id', name: 'ticketBoardCardTitle' },
      { component_id: 'description-id', name: 'ticketBoardCardDescription' },
    ]);

    const result = await addComponentTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1',
      version_id: 'v1',
      page_id: 'p1',
      name: 'ticketBoard',
      type: 'Kanban',
      properties: { cardData: { value: '{{queries.tickets.data}}' } },
      layout: { top: 0, left: 0, width: 40, height: 490 },
    });

    expect(client.createComponent).not.toHaveBeenCalled();
    expect(client.createComponents).toHaveBeenCalledWith(expect.objectContaining({
      appId: 'app1',
      versionId: 'v1',
      pageId: 'p1',
      components: expect.arrayContaining([
        expect.objectContaining({ name: 'ticketBoard', type: 'Kanban' }),
        expect.objectContaining({ name: 'ticketBoardCardTitle', parentRef: expect.any(String) }),
        expect.objectContaining({ name: 'ticketBoardCardDescription', parentRef: expect.any(String) }),
      ]),
    }));
    expect(textOf(result)).toMatchObject({
      component_id: 'board-id',
      default_children: [
        { component_id: 'title-id', name: 'ticketBoardCardTitle' },
        { component_id: 'description-id', name: 'ticketBoardCardDescription' },
      ],
      warnings: expect.arrayContaining([expect.stringMatching(/materialized 2 catalog default children/i)]),
    });
  });

  it('moves style keys out of properties before creating a component', async () => {
    const client = makeClient();
    client.createComponent.mockResolvedValue({ component_id: 'title-id', name: 'title' });
    const tool = addComponentTool(client as unknown as ToolJetClient);
    const result = await tool.handler({
      app_id: 'app1',
      version_id: 'v1',
      page_id: 'p1',
      name: 'title',
      type: 'Text',
      properties: { textColor: { value: '#111' } },
      layout: { top: 0, left: 0, width: 10, height: 30 },
    });
    expect(result.isError).toBeUndefined();
    expect(client.createComponent).toHaveBeenCalledOnce();
    const input = client.createComponent.mock.calls[0]![0];
    expect(input.properties).not.toHaveProperty('textColor');
    expect(input.styles).toMatchObject({ textColor: { value: '#111' } });
    expect((textOf(result) as any).warnings.join(' ')).toMatch(/moved style key "textColor".*styles\.textColor/i);
  });

  it('returns isError on client failure', async () => {
    const client = makeClient();
    client.createComponent.mockRejectedValue(new Error('layout invalid'));

    const tool = addComponentTool(client as unknown as ToolJetClient);
    const result = await tool.handler({
      app_id: 'app1',
      version_id: 'v1',
      page_id: 'p1',
      name: 'usersTable',
      type: 'Table',
      properties: {},
      layout: { top: 0, left: 0, width: 10, height: 5 },
    });

    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain('Error:');
  });
});

describe('add_components tool', () => {
  it('canonicalizes raw arrays and objects in an atomic batch', async () => {
    const client = makeClient();
    client.createComponents.mockResolvedValue([{ component_id: 'table-id', name: 'ordersTable' }]);
    await addComponentsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1', page_id: 'p1',
      components: [{
        name: 'ordersTable', type: 'Table',
        properties: {
          data: '{{queries.orders.data.map(r => ({id:r.id}))}}',
          dataSourceSelector: 'rawJson',
          columns: [{ id: 'id', name: 'ID', key: 'id', columnType: 'string' }],
        },
        styles: { borderRadius: 10 },
        layout: { top: 0, left: 0, width: 40, height: 600 },
      }],
    });

    expect(client.createComponents).toHaveBeenCalledWith(expect.objectContaining({
      components: [expect.objectContaining({
        properties: expect.objectContaining({
          data: { value: '{{queries.orders.data.map(r => ({id:r.id}))}}' },
          columns: { value: [{ id: 'id', name: 'ID', key: 'id', columnType: 'string' }] },
        }),
        styles: expect.objectContaining({ borderRadius: { value: 10 } }),
      })],
    }));
  });

  it('warns when a listItem-bound child is added under an existing parent', async () => {
    const client = makeClient();
    client.createComponents.mockResolvedValue([{ component_id: 'child-id', name: 'lateCard' }]);
    const result = await addComponentsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1', page_id: 'p1',
      components: [{
        name: 'lateCard', type: 'Html', parent: 'persisted-listview-id',
        properties: { rawHtml: '<div style="height:100%;box-sizing:border-box;margin:0;background:var(--cc-surface1-surface)">{{listItem.title}}</div>' },
        layout: { top: 0, left: 0, width: 40, height: 100 },
      }],
    });

    expect(textOf(result).warnings.join(' ')).toMatch(
      /existing parent.*listItem.*mount.*empty repeated values.*atomically.*client_ref\/parent_ref/i
    );
  });

  it('normalizes each static Table before the atomic batch write', async () => {
    const client = makeClient();
    client.createComponents.mockResolvedValue([{ component_id: 'table-id', name: 'ordersTable' }]);
    await addComponentsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1', page_id: 'p1',
      components: [{
        name: 'ordersTable', type: 'Table',
        properties: {
          data: { value: '{{queries.orders.data.map(r => ({id:r.id}))}}' },
          dataSourceSelector: { value: 'rawJson' },
          autogenerateColumns: { value: false },
          columns: { value: [{ id: 'id', name: 'ID', key: 'id', columnType: 'string' }] },
        },
        layout: { top: 0, left: 0, width: 40, height: 600 },
      }],
    });

    expect(client.createComponents).toHaveBeenCalledWith(expect.objectContaining({
      components: [expect.objectContaining({
        properties: expect.objectContaining({
          autogenerateColumns: { value: true },
          useDynamicColumn: { value: '{{false}}' },
          columnData: { value: expect.any(String) },
        }),
      })],
    }));
  });

  it('maps slot_name to the logical same-batch child slot', async () => {
    const client = makeClient();
    client.createComponents.mockResolvedValue([
      { component_id: 'modal-id', name: 'createCase' },
      { component_id: 'title-id', name: 'createCaseTitle' },
    ]);
    const result = await addComponentsTool(client as unknown as ToolJetClient).handler({
      app_id: 'app1', version_id: 'v1', page_id: 'p1',
      components: [
        {
          client_ref: 'modal', name: 'createCase', type: 'ModalV2',
          properties: { showHeader: { value: true }, showFooter: { value: false }, modalHeight: { value: 300 }, useDefaultButton: { value: '{{false}}' } },
          layout: { top: 0, left: 0, width: 10, height: 40 },
        },
        {
          name: 'createCaseTitle', type: 'Text', parent_ref: 'modal', slot_name: 'header',
          properties: { text: { value: 'Add a test case' } }, styles: { textSize: { value: 18 }, fontWeight: { value: 'bold' } },
          layout: { top: 10, left: 2, width: 30, height: 40 },
        },
      ],
    });

    expect(client.createComponents).toHaveBeenCalledWith(expect.objectContaining({
      components: expect.arrayContaining([
        expect.objectContaining({ name: 'createCaseTitle', parentRef: 'modal', slotName: 'header' }),
      ]),
    }));
    expect(textOf(result).warnings).toEqual([]);
  });
});

describe('validate_app tool', () => {
  it('requires the pre-build component IDs when checking a library selection', async () => {
    const client = makeClient();
    client.getAppSummary.mockResolvedValue({
      app_id: 'sample', pages: [{ id: 'page', components: [{ id: 'old', name: 'counter', type: 'Text' }] }],
      queries: [], events: [],
    });
    const tool = validateAppTool(client as unknown as ToolJetClient);
    const result = await tool.handler({ app_id: 'sample', expected_library_selection: 'pack:polar' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('existing_component_ids');
  });

  it('fetches the summary and reports structural errors/warnings', async () => {
    const client = makeClient();
    client.getAppSettings = vi.fn().mockResolvedValue({ global_settings: { canvasBackgroundColor: '#eef2ff' } });
    client.getAppSummary.mockResolvedValue({
      app_id: 'app1',
      name: 'App',
      version_id: 'v1',
      pages: [{ id: 'p1', name: 'Home', components: [{ id: 'c1', name: 'chart1', type: 'Chart', properties: { title: { value: 'Sales' } } }] }],
      queries: [],
      events: [{ id: 'e1', name: 'run', sourceId: 'GONE', target: 'component', event: {} }],
    });
    const tool = validateAppTool(client as unknown as ToolJetClient);
    const out = textOf(await tool.handler({ app_id: 'app1', version_id: 'v1' })) as { ok: boolean; errors: string[]; warnings: string[] };
    expect(client.getAppSummary).toHaveBeenCalledWith('app1', 'v1');
    expect(client.getAppSettings).toHaveBeenCalledWith('app1', 'v1');
    expect(out.ok).toBe(false); // dangling event source
    expect(out.errors.join(' ')).toMatch(/no longer exists/);
    expect(out.warnings.join(' ')).toMatch(/can clip at dashboard sizes/); // chart title lint
  });
});
