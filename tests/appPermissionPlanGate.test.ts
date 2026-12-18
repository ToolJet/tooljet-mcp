import { describe, expect, it, vi } from 'vitest';
import { ToolJetHttpError, type ToolJetClient } from '../src/tooljetClient.js';
import { registerTools } from '../src/tools/index.js';
import {
  APP_PERMISSION_TOOL_NAMES,
  manageAppPermissionsTool,
  planLacksAppPermissions,
} from '../src/tools/manageAppPermissions.js';

const APP = '11111111-1111-4111-8111-111111111111';
const offPlan = { appPermissionPages: false, appPermissionQuery: false, appPermissionComponent: false };

function register(client: Partial<ToolJetClient>) {
  const disabled = new Set<string>();
  const names: string[] = [];
  const callbacks = new Map<string, (args: any) => Promise<any>>();
  const server = {
    registerTool: (name: string, _config: unknown, callback: (args: any) => Promise<any>) => {
      names.push(name);
      callbacks.set(name, callback);
      return { disable: () => disabled.add(name) };
    },
  };
  registerTools(server as any, client as ToolJetClient);
  return { names, disabled, callbacks };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('planLacksAppPermissions', () => {
  it('is true only when every app permission flag is false', () => {
    expect(planLacksAppPermissions(offPlan)).toBe(true);
    expect(planLacksAppPermissions({ ...offPlan, appPermissionPages: true })).toBe(false);
  });

  it('keeps the tools when a flag is missing or the licence was not read', () => {
    expect(planLacksAppPermissions({ appPermissionPages: false, appPermissionQuery: false })).toBe(false);
    expect(planLacksAppPermissions(undefined)).toBe(false);
  });
});

describe('app permission tools by plan', () => {
  it('registers them, then disables every one of them when the plan has no app permissions', async () => {
    const { names, disabled } = register({ getLicenseFeatureAccess: vi.fn().mockResolvedValue(offPlan) });
    expect(names).toContain('manage_app_permissions');
    await settle();
    expect([...disabled].sort()).toEqual(names.filter((n) => APP_PERMISSION_TOOL_NAMES.has(n)).sort());
    expect(disabled.size).toBeGreaterThan(1);
    expect(disabled.has('validate_app')).toBe(false);
  });

  it('keeps them on a plan with app permissions', async () => {
    const { disabled } = register({
      getLicenseFeatureAccess: vi.fn().mockResolvedValue({ ...offPlan, appPermissionQuery: true }),
    });
    await settle();
    expect(disabled.size).toBe(0);
  });

  it('keeps them when the licence cannot be read', async () => {
    const { disabled } = register({ getLicenseFeatureAccess: vi.fn().mockRejectedValue(new Error('down')) });
    await settle();
    expect(disabled.size).toBe(0);
  });
});

describe('a 451 from ToolJet', () => {
  it('answers with a plan refusal that tells the model not to retry', async () => {
    const client = {
      getAppSummary: vi.fn().mockRejectedValue(new ToolJetHttpError(451, 'getAppSummary', 'upgrade')),
    } as unknown as ToolJetClient;
    const result: any = await manageAppPermissionsTool(client).handler({ action: 'list_screens', app_id: APP });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/not available on this workspace's plan.*Do not retry/);
  });
});

describe('a call made before the licence read settles', () => {
  it('waits for it and answers with the plan refusal off plan, without reaching ToolJet', async () => {
    let settle!: (features: Record<string, unknown>) => void;
    const getAppSummary = vi.fn();
    const { callbacks } = register({
      getLicenseFeatureAccess: () => new Promise((resolve) => (settle = resolve)),
      getAppSummary,
    });
    const call = callbacks.get('list_app_permission_screens')!({ app_id: APP });
    await Promise.resolve();
    settle(offPlan);
    const result = await call;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/not available on this workspace's plan/);
    expect(getAppSummary).not.toHaveBeenCalled();
  });

  it('runs the tool on a plan with app permissions', async () => {
    const getAppSummary = vi.fn().mockResolvedValue({ app_id: APP, pages: [], queries: [], events: [] });
    const { callbacks } = register({
      getLicenseFeatureAccess: vi.fn().mockResolvedValue({ ...offPlan, appPermissionPages: true }),
      getAppSummary,
    });
    const result = await callbacks.get('list_app_permission_screens')!({ app_id: APP });
    expect(result.isError).not.toBe(true);
    expect(getAppSummary).toHaveBeenCalledTimes(1);
  });
});
