import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { ToolJetHttpError, type ToolJetClient } from '../src/tooljetClient.js';
import { manageThemeTool, THEME_LICENCE_USER_MESSAGE } from '../src/tools/manageTheme.js';

const definition = {
  brand: { colors: { primary: { light: '#2563EB', dark: '#3B82F6' } } },
  text: { font: 'Inter', colors: { primary: { light: '#111827', dark: '#F9FAFB' } } },
  border: { radius: { default: 8, small: 6, large: 12 }, colors: { default: { light: '#E5E7EB', dark: '#374151' } } },
  systemStatus: { colors: { success: { light: '#16A34A', dark: '#4ADE80' } } },
  surface: {
    colors: {
      appBackground: { light: '#F9FAFB', dark: '#111827' },
      surface1: { light: '#FFFFFF', dark: '#1F2937' },
      surface2: { light: '#F3F4F6', dark: '#111827' },
      surface3: { light: '#E5E7EB', dark: '#0B1220' },
    },
  },
};

function textOf(result: { content: Array<{ text: string }> }): any {
  return JSON.parse(result.content[0]!.text);
}

describe('manage_theme on a v2 workspace', () => {
  const id = 'a1e20e44-c62a-49db-9afe-45806ec20be6';
  const saved = {
    ...definition, version: 2,
    colors: {
      brand: definition.brand.colors, text: definition.text.colors, border: definition.border.colors,
      surface: definition.surface.colors, systemStatus: definition.systemStatus.colors,
    },
    borderRadius: ['none', 'small', 'medium', 'large'].map((name, i) => ({ id: name, name, value: 2 * i, locked: true })),
    shadows: ['none', 'b100', 'b200', 'b300', 'b400', 'b500'].map((name, i) => ({
      id: name, name, x: 0, y: i, blur: 2 * i, spread: 0, color: { light: '#00000040', dark: '#00000060' }, locked: true,
    })),
  };
  const listAppThemes = async () => [{ id, name: 'Library', definition: saved }];

  it('accepts a list result through the update schema and preserves the saved palette and built-ins', async () => {
    const updateAppThemeDefinition = vi.fn();
    const tool = manageThemeTool({ listAppThemes, updateAppThemeDefinition } as unknown as ToolJetClient);
    const read = textOf(await tool.handler({ action: 'list', theme_id: id })).themes[0];
    const input = z.object(tool.inputSchema).parse({ action: 'update_definition', theme_id: id, definition: read.definition });
    expect((await tool.handler(input)).isError).toBeFalsy();
    expect(updateAppThemeDefinition).toHaveBeenCalledWith(id, saved);
  });

  it('sends matching radius ids and names for a primary and radius create', async () => {
    const createAppTheme = vi.fn().mockResolvedValue({ id: 'new', name: 'Orchard' });
    const tool = manageThemeTool({ listAppThemes, createAppTheme } as unknown as ToolJetClient);
    expect((await tool.handler({ action: 'create', name: 'Orchard', primary: '#6C3BAA', radius: 7 })).isError).toBeFalsy();
    expect(createAppTheme.mock.calls[0][0].definition.borderRadius).toEqual([
      { id: 'none', name: 'none', value: 0 },
      { id: 'small', name: 'small', value: 5 },
      { id: 'medium', name: 'medium', value: 7 },
      { id: 'large', name: 'large', value: 11 },
    ]);
  });
});

describe('manage_theme create on an unlicensed instance', () => {
  it('returns a plain result with the user-facing message instead of an error', async () => {
    const client = {
      listAppThemes: vi.fn().mockResolvedValue([]),
      createAppTheme: vi.fn().mockRejectedValue(new ToolJetHttpError(451, 'createAppTheme', 'Feature not licensed')),
    } as unknown as ToolJetClient;
    const result = await manageThemeTool(client).handler({ action: 'create', name: 'Acme Ops theme', definition } as never);
    expect(result.isError).toBeFalsy();
    const body = textOf(result);
    expect(body.theme).toBeNull();
    expect(body.licensed).toBe(false);
    expect(body.user_message).toBe(THEME_LICENCE_USER_MESSAGE);
    expect(body.warnings.join(' ')).toMatch(/Do not retry theme creation/);
  });

  it('still surfaces other failures as errors', async () => {
    const client = {
      listAppThemes: vi.fn().mockResolvedValue([]),
      createAppTheme: vi.fn().mockRejectedValue(new ToolJetHttpError(500, 'createAppTheme', 'boom')),
    } as unknown as ToolJetClient;
    const result = await manageThemeTool(client).handler({ action: 'create', name: 'Acme Ops theme', definition } as never);
    expect(result.isError).toBe(true);
  });
});

// The UI creates the app before the build, so create_app (which themes in one call) is not used: builds spent
// list_app_themes, manage_theme and update_app_settings on it (2026-09-30). create now applies to a given app.
describe('manage_theme create applied to an app in the same call', () => {
  const client = () => ({
    listAppThemes: vi.fn().mockResolvedValue([]),
    createAppTheme: vi.fn().mockImplementation(async (input: { name: string }) => ({ id: 'th1', name: input.name })),
    updateAppSettings: vi.fn().mockResolvedValue(undefined),
  });

  it('creates the theme and sets it on the app version', async () => {
    const c = client();
    const body = textOf(await manageThemeTool(c as unknown as ToolJetClient).handler(
      { action: 'create', name: 'Warm Foyer theme', definition, app_id: 'a1', version_id: 'v1' } as never));
    expect(c.updateAppSettings).toHaveBeenCalledWith({ appId: 'a1', versionId: 'v1', globalSettings: { theme: expect.objectContaining({ id: 'th1' }) } });
    expect(body.applied).toEqual({ app_id: 'a1', version_id: 'v1' });
  });

  it('opens the app in dark mode when the theme paints a dark canvas in light mode', async () => {
    const c = client();
    const dark = { ...definition, surface: { colors: { ...definition.surface.colors, appBackground: { light: '#0B1020', dark: '#0B1020' } } } };
    const body = textOf(await manageThemeTool(c as unknown as ToolJetClient).handler(
      { action: 'create', name: 'Console dark theme', definition: dark, app_id: 'a1', version_id: 'v1' } as never));
    expect(c.updateAppSettings).toHaveBeenCalledWith(expect.objectContaining({ globalSettings: expect.objectContaining({ appMode: 'dark' }) }));
    expect(body.applied).toEqual({ app_id: 'a1', version_id: 'v1', app_mode: 'dark' });
  });

  it('opens the app in the asked mode: a dark request on a light/dark theme pair', async () => {
    // A "dark, focused" SaaS dashboard (2026-10-10) got a proper light/dark theme but stayed in light mode, and the
    // build painted every card dark by hand; the Table and inputs then drew light-mode chrome on dark cards.
    const c = client();
    const body = textOf(await manageThemeTool(c as unknown as ToolJetClient).handler(
      { action: 'create', name: 'Metrics theme', definition, app_id: 'a1', version_id: 'v1', app_mode: 'dark' } as never));
    expect(c.updateAppSettings).toHaveBeenCalledWith(expect.objectContaining({ globalSettings: expect.objectContaining({ appMode: 'dark' }) }));
    expect(body.applied).toEqual({ app_id: 'a1', version_id: 'v1', app_mode: 'dark' });
  });

  it('keeps light mode when asked, even for a dark light-mode canvas', async () => {
    const c = client();
    const dark = { ...definition, surface: { colors: { ...definition.surface.colors, appBackground: { light: '#0B1020', dark: '#0B1020' } } } };
    const body = textOf(await manageThemeTool(c as unknown as ToolJetClient).handler(
      { action: 'create', name: 'Console theme', definition: dark, app_id: 'a1', version_id: 'v1', app_mode: 'light' } as never));
    expect(c.updateAppSettings).toHaveBeenCalledWith(expect.objectContaining({ globalSettings: expect.objectContaining({ appMode: 'light' }) }));
    expect(body.applied).toEqual({ app_id: 'a1', version_id: 'v1', app_mode: 'light' });
  });

  it('applies a reused theme of the same name too', async () => {
    const c = client();
    c.listAppThemes.mockResolvedValue([{ id: 'old', name: 'Warm Foyer theme', definition }]);
    const body = textOf(await manageThemeTool(c as unknown as ToolJetClient).handler(
      { action: 'create', name: 'Warm Foyer theme', definition, app_id: 'a1', version_id: 'v1' } as never));
    expect(body.reused).toBe(true);
    expect(c.updateAppSettings).toHaveBeenCalledWith(expect.objectContaining({ globalSettings: { theme: expect.objectContaining({ id: 'old' }) } }));
  });

  it('does not touch the app without app_id', async () => {
    const c = client();
    await manageThemeTool(c as unknown as ToolJetClient).handler({ action: 'create', name: 'Warm Foyer theme', definition } as never);
    expect(c.updateAppSettings).not.toHaveBeenCalled();
  });
});

describe('manage_theme accent note', () => {
  it('warns when a created theme has a near-black primary, and stays quiet for a menu accent', async () => {
    const client = {
      listAppThemes: vi.fn().mockResolvedValue([]),
      createAppTheme: vi.fn().mockImplementation(async ({ name }) => ({ id: 't1', name })),
    } as unknown as ToolJetClient;
    const dark = { ...definition, brand: { colors: { primary: { light: '#111827', dark: '#F9FAFB' } } } };
    const flagged = textOf(await manageThemeTool(client).handler({ action: 'create', name: 'Ink theme', definition: dark } as never));
    expect(flagged.warnings.join(' ')).toMatch(/near-black/);
    const violet = { ...definition, brand: { colors: { primary: { light: '#7C3AED', dark: '#A78BFA' } } } };
    const quiet = textOf(await manageThemeTool(client).handler({ action: 'create', name: 'Violet theme', definition: violet } as never));
    expect(quiet.warnings).toBeUndefined();
  });
});

describe('manage_theme create without its required fields', () => {
  it('names every missing field in one answer, before any request', async () => {
    const client = { listAppThemes: vi.fn(), createAppTheme: vi.fn() } as unknown as ToolJetClient;
    const both = await manageThemeTool(client).handler({ action: 'create', app_id: '11111111-1111-4111-8111-111111111111' } as never);
    expect(both.isError).toBe(true);
    expect(both.content[0]!.text).toMatch(/needs name .* and primary .*Send them together in one call/);
    const primary = await manageThemeTool(client).handler({ action: 'create', name: 'Harbor Ledger' } as never);
    expect(primary.content[0]!.text).toMatch(/needs primary \(the accent as a hex colour/);
    expect(primary.content[0]!.text).not.toMatch(/needs name/);
    expect(client.listAppThemes).not.toHaveBeenCalled();
  });
});
