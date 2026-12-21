import { describe, it, expect, vi, beforeEach } from 'vitest';
import { releaseAppTool } from '../src/tools/releaseApp.js';
import { PartialWriteError, createClient } from '../src/tooljetClient.js';
import { withBranchContext, type Config } from '../src/config.js';
import type { Auth } from '../src/auth.js';

const { uuidState } = vi.hoisted(() => ({ uuidState: { n: 0 } }));
vi.mock('node:crypto', () => ({ randomUUID: () => `component-uuid-${++uuidState.n}` }));

const config: Config = {
  apiUrl: 'http://localhost:3000',
  appUrl: 'http://localhost:8082',
  email: 'a@b.com',
  password: 'pw',
};

function mockResponse(opts: { status?: number; json?: unknown; text?: string }) {
  const status = opts.status ?? 200;
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => opts.json ?? {},
    text: async () => opts.text ?? '',
    clone: () => mockResponse(opts),
  } as unknown as Response;
}

function makeAuth(): Auth & { authedFetch: ReturnType<typeof vi.fn>; getOrganizationId: ReturnType<typeof vi.fn> } {
  return {
    authedFetch: vi.fn(),
    getOrganizationId: vi.fn().mockResolvedValue('org1'),
    getOrganizationSlug: vi.fn().mockResolvedValue('myworkspace'),
  };
}

async function primeDatasourceIdentities(auth: ReturnType<typeof makeAuth>, client: ReturnType<typeof createClient>) {
  auth.authedFetch
    .mockResolvedValueOnce(mockResponse({ json: { environments: [{ id: 'env-dev', name: 'development' }] } }))
    .mockResolvedValueOnce(mockResponse({ json: { data_sources: ['ds1', 'ds2', 'ds', 'pg1'].map(id => ({
      id, name: `Workshop ${id}`, kind: 'postgresql', type: 'default',
    })) } }));
  await client.listDatasources('ver1');
  auth.authedFetch.mockClear();
}
const sourceInventory = () => mockResponse({ json: { data_sources: [{ id: 'ds1', name: 'Workshop', kind: 'runjs' }] } });
const savedQuery = () => mockResponse({ json: { data_queries: [{ id: 'q1', data_source_id: 'ds1', kind: 'runjs' }] } });

describe('createClient', () => {
  let auth: ReturnType<typeof makeAuth>;

  beforeEach(() => {
    auth = makeAuth();
    uuidState.n = 0;
  });

  describe('workspace groups', () => {
    it('uses v2 routes and exposes membership IDs without leaking nested user data', async () => {
      const group = { id: 'group-7', name: 'Dispatch', type: 'custom' };
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ json: { groupPermissions: [group] } }))
        .mockResolvedValueOnce(mockResponse({ json: { group } }))
        .mockResolvedValueOnce(mockResponse({ json: [{ id: 'membership-9', userId: 'person-4',
          user: { email: 'dispatch@example.test', password: 'private-field' } }] }));
      const client = createClient(auth, config);
      expect(await client.listWorkspaceGroups()).toEqual([group]);
      expect(await client.getWorkspaceGroup('group-7')).toEqual(group);
      const members = await client.listWorkspaceGroupMembers('group-7');
      expect(members).toEqual([{ group_user_id: 'membership-9', user_id: 'person-4', email: 'dispatch@example.test' }]);
      expect(JSON.stringify(members)).not.toContain('private-field');
      expect(auth.authedFetch.mock.calls.map((call) => call[0])).toEqual([
        '/api/v2/group-permissions', '/api/v2/group-permissions/group-7', '/api/v2/group-permissions/group-7/users',
      ]);
    });

    it('sends only names for create/rename and deletes memberships using the membership route', async () => {
      auth.authedFetch.mockResolvedValue(mockResponse({ status: 204 }));
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201,
        json: { id: 'group-7', name: 'Dispatch' } }));
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ json: { group: { id: 'group-7', name: 'Dispatch', type: 'custom' } } }));
      const client = createClient(auth, config);
      expect(await client.createWorkspaceGroup('Dispatch')).toEqual({ id: 'group-7', name: 'Dispatch', type: 'custom' });
      await client.renameWorkspaceGroup('group-7', 'Routing');
      await client.removeWorkspaceGroupMember('membership-9');
      await client.deleteWorkspaceGroup('group-7');
      expect(auth.authedFetch.mock.calls).toEqual([
        ['/api/v2/group-permissions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"name":"Dispatch"}' }],
        ['/api/v2/group-permissions/group-7'],
        ['/api/v2/group-permissions/group-7', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"name":"Routing"}' }],
        ['/api/v2/group-permissions/users/membership-9', { method: 'DELETE' }],
        ['/api/v2/group-permissions/group-7', { method: 'DELETE' }],
      ]);
    });

    it('propagates backend permission errors and rejects malformed discovery responses', async () => {
      const client = createClient(auth, config);
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 403, text: 'Denied' }));
      await expect(client.deleteWorkspaceGroup('group-7')).rejects.toThrow();
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ json: {} }));
      await expect(client.listWorkspaceGroups()).rejects.toThrow('Unexpected workspace groups');
    });
  });

  describe('createApp', () => {
    it('creates the app then fetches it to resolve version/home page, and builds the app url', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 201, json: { id: 'app1' } }))
        .mockResolvedValueOnce(
          mockResponse({
            status: 200,
            json: {
              id: 'app1',
              name: 'My App',
              editing_version: { id: 'ver1', name: 'v1' },
              pages: [
                { id: 'page-other', name: 'Other', index: 1 },
                { id: 'page-home', name: 'Home', handle: 'home', index: 0 },
              ],
            },
          })
        );

      const client = createClient(auth, config);
      const result = await client.createApp('My App');

      expect(auth.authedFetch).toHaveBeenCalledTimes(2);

      const [createPath, createInit] = auth.authedFetch.mock.calls[0];
      expect(createPath).toBe('/api/apps');
      expect(createInit.method).toBe('POST');
      expect(JSON.parse(createInit.body)).toEqual({ name: 'My App', type: 'front-end' });

      const [getPath] = auth.authedFetch.mock.calls[1];
      expect(getPath).toBe('/api/apps/app1');

      expect(result).toEqual({
        app_id: 'app1',
        build_mode: 'visual',
        version_id: 'ver1',
        home_page_id: 'page-home',
        app_url: 'http://localhost:8082/myworkspace/apps/app1',
        editor_url: 'http://localhost:8082/myworkspace/apps/app1',
        viewer_url: 'http://localhost:8082/applications/app1/home?env=development&version=v1',
        datasources_url: 'http://localhost:8082/myworkspace/data-sources',
      });
    });

    it('falls back to the first page when there is no page named Home', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 201, json: { id: 'app2' } }))
        .mockResolvedValueOnce(
          mockResponse({
            status: 200,
            json: {
              id: 'app2',
              editing_version: { id: 'ver2' },
              pages: [{ id: 'page-first', name: 'Not Home', index: 0 }],
            },
          })
        );

      const client = createClient(auth, config);
      const result = await client.createApp('Another App');

      expect(result.home_page_id).toBe('page-first');
    });

    it('retries a taken name with a counter instead of failing', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 409, text: '{"message":"This app name is already taken."}' }))
        .mockResolvedValueOnce(mockResponse({ status: 409, text: '{"message":"This app name is already taken."}' }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: { id: 'app3' } }))
        .mockResolvedValueOnce(
          mockResponse({ status: 200, json: { id: 'app3', slug: 'app3', editing_version: { id: 'v1', name: 'v1' }, pages: [{ id: 'p1', name: 'Home' }] } })
        );

      const client = createClient(auth, config);
      const result = await client.createApp('Coffee Order Desk');
      expect(result.app_id).toBe('app3');
      const names = auth.authedFetch.mock.calls.slice(0, 3).map(([, init]) => JSON.parse((init as RequestInit).body as string).name);
      expect(names).toEqual(['Coffee Order Desk', 'Coffee Order Desk 2', 'Coffee Order Desk 3']);
    });

    it('asks for a Code mode app with buildMode "code" and reports the mode the app got', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 201, json: { id: 'app4' } }))
        .mockResolvedValueOnce(
          mockResponse({ status: 200, json: { id: 'app4', build_mode: 'code', editing_version: { id: 'v1', name: 'v1' }, pages: [{ id: 'p1', name: 'Home' }] } })
        );

      const client = createClient(auth, config);
      const result = await client.createApp('Accord', { buildMode: 'code' });

      expect(JSON.parse(auth.authedFetch.mock.calls[0][1].body)).toEqual({ name: 'Accord', type: 'front-end', buildMode: 'code' });
      expect(result.build_mode).toBe('code');
    });

    it('deletes the visual app a server without Code mode made, and says so', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 201, json: { id: 'app5' } }))
        .mockResolvedValueOnce(
          mockResponse({ status: 200, json: { id: 'app5', editing_version: { id: 'v1', name: 'v1' }, pages: [{ id: 'p1', name: 'Home' }] } })
        )
        .mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));

      const client = createClient(auth, config);
      await expect(client.createApp('Accord', { buildMode: 'code' })).rejects.toThrow(
        /does not support Code mode apps.*That app was deleted/
      );
      expect(auth.authedFetch.mock.calls[2][0]).toBe('/api/apps/app5');
      expect(auth.authedFetch.mock.calls[2][1].method).toBe('DELETE');
    });

    it('names the visual app it could not delete', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 201, json: { id: 'app6' } }))
        .mockResolvedValueOnce(
          mockResponse({ status: 200, json: { id: 'app6', build_mode: 'visual', editing_version: { id: 'v1', name: 'v1' }, pages: [{ id: 'p1', name: 'Home' }] } })
        )
        .mockResolvedValueOnce(mockResponse({ status: 403, text: 'forbidden' }));

      const client = createClient(auth, config);
      await expect(client.createApp('Accord', { buildMode: 'code' })).rejects.toThrow(/Delete app app6 \("Accord"\)/);
    });

    it('throws when the create call is non-2xx', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 500, text: 'boom' }));

      const client = createClient(auth, config);
      await expect(client.createApp('Bad App')).rejects.toThrow(
        /ToolJet createApp failed \(500\): boom/
      );
    });
  });

  describe('app version lifecycle', () => {
    it.each(['version_type', 'versionType'])('rejects a branch-head clone before writing (%s)', async (field) => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ json: {
        versions: [{ id: 'ceramic-branch', name: 'internal-name', [field]: 'branch' }],
      } }));
      const client = createClient(auth, config);
      await expect(client.createAppVersion({
        appId: 'ceramic-app', versionName: 'kiln-review', versionFromId: 'ceramic-branch',
      })).rejects.toThrow(/branch head.*Save a named version/i);
      expect(auth.authedFetch.mock.calls.every(([, init]) => !init?.method)).toBe(true);
    });

    it('rejects a clone source outside the target app before writing', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ json: { versions: [] } }));
      const client = createClient(auth, config);
      await expect(client.createAppVersion({
        appId: 'ceramic-app', versionName: 'kiln-review', versionFromId: 'foreign-source',
      })).rejects.toThrow(/not found in app/);
      expect(auth.authedFetch.mock.calls.every(([, init]) => !init?.method)).toBe(true);
    });

    it.each(['branch_id', 'branchId'])('does not clone a named source onto another branch (%s)', async (field) => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ json: {
        versions: [{ id: 'ceramic-snapshot', version_type: 'version', [field]: 'main-branch' }],
      } }));
      const client = createClient(auth, { ...config, branchId: 'feature-branch' });
      await expect(client.createAppVersion({
        appId: 'ceramic-app', versionName: 'kiln-review', versionFromId: 'ceramic-snapshot',
      })).rejects.toThrow(/different branch from its source/i);
      expect(auth.authedFetch.mock.calls.every(([, init]) => !init?.method)).toBe(true);
    });

    it('creates a version from an explicit source and maps the response', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ json: { versions: [{ id: 'version-old', version_type: 'version' }] } }))
        .mockResolvedValueOnce(mockResponse({
        status: 201,
        json: {
          id: 'version-new',
          name: 'v2',
          status: 'DRAFT',
          current_environment_id: 'environment-dev',
          description: 'Candidate',
        },
      }));
      const client = createClient(auth, config);

      const result = await client.createAppVersion({
        appId: 'app-1',
        versionName: 'v2',
        versionFromId: 'version-old',
        versionDescription: 'Candidate',
      });

      expect(auth.authedFetch).toHaveBeenCalledWith('/api/apps/app-1/versions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          versionName: 'v2',
          versionFromId: 'version-old',
          versionDescription: 'Candidate',
        }),
      });
      expect(result).toEqual({
        app_id: 'app-1',
        version_id: 'version-new',
        version_name: 'v2',
        source_version_id: 'version-old',
        status: 'DRAFT',
        current_environment_id: 'environment-dev',
        description: 'Candidate',
      });
    });

    it('verifies and returns the version selected for the editor', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ json: {
        versions: [{ id: 'version-2', name: 'v2', status: 'DRAFT', current_environment_id: 'environment-dev' }],
      } }));
      const client = createClient(auth, config);
      await expect(client.switchAppVersion('app-1', 'version-2')).resolves.toEqual({
        app_id: 'app-1', version_id: 'version-2', version_name: 'v2', status: 'DRAFT',
        current_environment_id: 'environment-dev', selected: true,
      });
      expect(auth.authedFetch).toHaveBeenCalledWith('/api/apps/app-1/versions');
    });

    it('rejects switching to a version outside the target app', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ json: {
        versions: [{ id: 'version-1', name: 'v1' }],
      } }));
      const client = createClient(auth, config);
      await expect(client.switchAppVersion('app-1', 'version-other')).rejects.toThrow(
        /version version-other was not found in app app-1/
      );
    });

    it.each([409, 422])('rejects a first-call %s conflict even when an edited draft matches every field', async (status) => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ json: { versions: [{ id: 'orchard-source' }] } }))
        .mockResolvedValueOnce(mockResponse({ status, text: 'Already exists!' }))
        .mockResolvedValueOnce(mockResponse({ json: { versions: [{
          id: 'orchard-draft', name: 'harvest-review', parent_version_id: 'orchard-source', status: 'DRAFT',
          description: 'Harvest candidate', definition: { pages: [{ name: 'Existing edits' }] },
        }] } }));
      const client = createClient(auth, config);

      await expect(client.createAppVersion({
        appId: 'orchard-app', versionName: 'harvest-review', versionFromId: 'orchard-source',
        versionDescription: 'Harvest candidate',
      })).rejects.toThrow('No existing draft was adopted');
      expect(auth.authedFetch).toHaveBeenCalledTimes(2);
    });

    it('does not adopt a matching draft after an uncertain clone timeout', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ json: { versions: [{ id: 'orchard-source' }] } }))
        .mockRejectedValueOnce(new Error('Response timed out after submission'))
        .mockResolvedValueOnce(mockResponse({ json: { versions: [{ id: 'orchard-source' }] } }))
        .mockResolvedValueOnce(mockResponse({ status: 409, text: 'Already exists!' }));
      const client = createClient(auth, config);
      const request = { appId: 'orchard-app', versionName: 'harvest-review', versionFromId: 'orchard-source' };

      await expect(client.createAppVersion(request)).rejects.toThrow('timed out');
      await expect(client.createAppVersion(request)).rejects.toThrow('No existing draft was adopted');
      expect(auth.authedFetch.mock.calls.filter(([, init]) => init?.method).map(([, init]) => init.method)).toEqual(['POST', 'POST']);
    });

  });

  describe('releaseApp', () => {
    const inventory = '/api/apps/garden/versions';
    const preflight = inventory + '?releasePreflightFor=harvest';
    const version = '/api/v2/apps/garden/versions/harvest';
    const release = '/api/apps/garden/release';

    function server(initial: 'DRAFT' | 'PUBLISHED', path: string[], deny?: string) {
      const state = { status: initial, environment: path[0], live: 'previous' };
      const writes: string[] = [];
      const scanRefusals: string[] = [];
      auth.authedFetch.mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === preflight && state.status === 'PUBLISHED' && scanRefusals.length) {
          return Response.json({ reason: scanRefusals.shift(), message: 'Package review required' }, { status: 403 });
        }
        const row = { id: 'harvest', status: state.status, current_environment_id: state.environment };
        if (url === preflight) return Response.json({ versions: [row], release_preflight: {
          version_id: row.id, environment_path: path.map(id => ({ id, name: id })),
        } });
        if (url === inventory) return Response.json({ versions: [row] });
        if (url === '/api/apps/garden') return Response.json({ current_version_id: state.live });
        if (init?.method !== 'PUT') throw new Error('Unexpected read: ' + url);
        const body = JSON.parse(String(init.body));
        if (url === version) {
          expect(body).toEqual({ status: 'PUBLISHED' });
          writes.push('save');
          if (deny === 'save') return new Response('Unresolved reference', { status: 400 });
          state.status = 'PUBLISHED';
        } else if (url === version + '/promote') {
          expect(body.currentEnvironmentId).toBe(state.environment);
          const next = path[path.indexOf(state.environment) + 1];
          writes.push('promote ' + next);
          if (deny === next) return new Response('Denied', { status: 403 });
          state.environment = next;
          if (deny === 'lost promotion response') throw new DOMException('Request timed out', 'TimeoutError');
        } else if (url === release) {
          expect(body).toEqual({ versionToBeReleased: row.id });
          writes.push('release');
          if (deny === 'release') return new Response('Release blocked', { status: 403 });
          if (deny !== 'stale pointer') state.live = row.id;
          if (deny === 'lost release response') throw new DOMException('Request timed out', 'TimeoutError');
        } else throw new Error('Unexpected write: ' + url);
        return new Response(null, { status: 204 });
      });
      return { state, writes, scanRefusals, run: () => createClient(auth, config).releaseApp('garden', 'harvest') };
    }

    it('stops before saving and reports the preflight denial', async () => {
      auth.authedFetch.mockResolvedValue(new Response('Approval required', { status: 403 }));
      await expect(createClient(auth, config).releaseApp('garden', 'harvest')).rejects.toThrow('Approval required');
      expect(auth.authedFetch.mock.calls.map(([url]) => url)).toEqual([preflight]);
    });
    it.each([['staging', 'production'], ['development', 'development']])(
      'rejects an inconsistent path %s -> %s before writing', async (start, end) => {
        auth.authedFetch.mockResolvedValue(Response.json({
          versions: [{ id: 'harvest', status: 'DRAFT', current_environment_id: 'development' }],
          release_preflight: { version_id: 'harvest', environment_path: [start, end].map(id => ({ id, name: id })) },
        }));
        await expect(createClient(auth, config).releaseApp('garden', 'harvest')).rejects.toThrow('Cannot verify the release path');
        expect(auth.authedFetch.mock.calls.map(([url]) => url)).toEqual([preflight]);
      }
    );
    it('refuses an older server that ignores preflight before writing', async () => {
      auth.authedFetch.mockResolvedValue(Response.json({ versions: [{ id: 'harvest', status: 'DRAFT' }] }));
      await expect(createClient(auth, config).releaseApp('garden', 'harvest')).rejects.toThrow('could not confirm release permissions');
      expect(auth.authedFetch.mock.calls.map(([url]) => url)).toEqual([preflight]);
    });
    it.each([
      { initial: 'PUBLISHED' as const, path: ['production'], writes: ['release'] },
      { initial: 'DRAFT' as const, path: ['development'], writes: ['save', 'release'] },
      { initial: 'DRAFT' as const, path: ['development', 'staging', 'production'], writes: ['save', 'promote staging', 'promote production', 'release'] },
    ])('verifies release from $initial in $path', async ({ initial, path, writes }) => {
      const app = server(initial, path);
      expect(await app.run()).toEqual({ app_id: 'garden', version_id: 'harvest', released: true, current_version_id: 'harvest',
        current_environment_id: path.at(-1), published_for_release: initial === 'DRAFT', promoted_to_environments: path.slice(1) });
      expect(app.writes).toEqual(writes);
    });
    it.each([
      ['staging', 'development'], ['production', 'staging'], ['release', 'production'], ['lost promotion response', 'staging'],
    ])('reports the observed state after %s fails', async (deny, environment) => {
      const app = server('DRAFT', ['development', 'staging', 'production'], deny);
      const next = environment === 'production' ? 'release' : 'promote';
      const retry = deny === 'lost promotion response' ? 'Retry release_app' : 'Resolve the reported issue, then retry release_app';
      await expect(app.run()).rejects.toThrow(`saved in ${environment}. ${retry} from ${environment}, or use the version menu to ${next}`);
      expect(app.state).toEqual({ status: 'PUBLISHED', environment, live: 'previous' });
      expect(app.writes.filter(write => write === 'release')).toHaveLength(deny === 'release' ? 1 : 0);
    });
    it.each([['build'], ['build', 'preview', 'live']])('waits for the saved scan before advancing from %s', async (...path) => {
      vi.useFakeTimers();
      try {
        const app = server('DRAFT', path);
        app.scanRefusals.push('saved_build_scan_required', 'saved_build_scan_required');
        const finished = app.run();
        await vi.advanceTimersByTimeAsync(2_000);
        expect(app.writes).toEqual(['save']);
        await vi.advanceTimersByTimeAsync(2_000);
        await expect(finished).resolves.toMatchObject({ released: true });
        expect(app.writes).toEqual(['save', ...path.slice(1).map(env => 'promote ' + env), 'release']);
      } finally {
        vi.useRealTimers();
      }
    });
    it('reports a blocking scan and the saved environment without attempting promotion', async () => {
      const app = server('DRAFT', ['build', 'live']);
      app.scanRefusals.push('security_gate');
      await expect(app.run()).rejects.toThrow('Package review required. The version is saved in build.');
      expect(app.writes).toEqual(['save']);
    });
    it('stops waiting for a missing scan and reports the saved environment', async () => {
      vi.useFakeTimers();
      try {
        const app = server('DRAFT', ['build', 'live']);
        app.scanRefusals.push(...Array(25).fill('saved_build_scan_required'));
        const stopped = releaseAppTool(createClient(auth, config)).handler({
          app_id: 'garden', version_id: 'harvest', confirm: true,
        });
        await vi.advanceTimersByTimeAsync(30_000);
        const result = await stopped;
        expect(result.isError).toBe(true);
        expect(JSON.parse(result.content[0].text).error).toEqual({
          code: 'release_scan_timeout', app_id: 'garden', version_id: 'harvest', environment: 'build',
          message: expect.stringMatching(/saved in build.*Security panel.*retry/i),
        });
        expect(app.writes).toEqual(['save']);
      } finally {
        vi.useRealTimers();
      }
    });
    it('stops a stalled preflight read at the scan deadline without issuing another write', async () => {
      vi.useFakeTimers();
      try {
        const app = server('DRAFT', ['build', 'live']);
        app.scanRefusals.push('saved_build_scan_required');
        const respond = auth.authedFetch.getMockImplementation()!;
        let pendingRead: AbortSignal | undefined;
        auth.authedFetch.mockImplementation((url: string, init?: RequestInit) => {
          if (url === preflight && app.state.status === 'PUBLISHED' && !app.scanRefusals.length) {
            pendingRead = init?.signal ?? undefined;
            return new Promise<Response>((_, reject) => pendingRead?.addEventListener('abort', () => reject(pendingRead?.reason)));
          }
          return respond(url, init);
        });
        const stopped = app.run();
        const outcome = expect(stopped).rejects.toThrow(/saved in build.*security scan/i);
        await vi.advanceTimersByTimeAsync(30_000);
        expect(pendingRead?.aborted).toBe(true);
        await outcome;
        expect(app.writes).toEqual(['save']);
      } finally {
        vi.useRealTimers();
      }
    });
    it('leaves a rejected save editable', async () => {
      const app = server('DRAFT', ['development', 'production'], 'save');
      await expect(app.run()).rejects.toThrow('a draft in development. You can continue editing');
      expect(app.writes).toEqual(['save']);
    });
    it('reports an explicit release rejection even if the selected version is already live', async () => {
      const app = server('PUBLISHED', ['production'], 'release');
      app.state.live = 'harvest';
      await expect(app.run()).rejects.toThrow(/403.*Release blocked.*saved in production/);
      expect(app.writes).toEqual(['release']);
    });
    it.each([
      { lost: 'release', message: 'Could not verify which version is live' },
      { lost: 'save', message: "Could not verify the version's current state" },
    ])('reports an unknown state when the $lost response and readback are lost', async ({ lost, message }) => {
      const status = lost === 'release' ? 'PUBLISHED' : 'DRAFT';
      auth.authedFetch.mockResolvedValueOnce(Response.json({
        versions: [{ id: 'harvest', status, current_environment_id: 'production' }],
        release_preflight: { version_id: 'harvest', environment_path: [{ id: 'production', name: 'production' }] },
      })).mockRejectedValue(new TypeError('fetch failed'));
      await expect(createClient(auth, config).releaseApp('garden', 'harvest')).rejects.toThrow(message);
      expect(auth.authedFetch.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(1);
    });
    it('checks the live pointer after a lost release response without repeating the release', async () => {
      const app = server('PUBLISHED', ['production'], 'lost release response');
      await expect(app.run()).resolves.toMatchObject({ current_version_id: 'harvest' });
      expect(app.writes).toEqual(['release']);
    });
    it('does not report a release when the readback points at a different version', async () => {
      const app = server('PUBLISHED', ['production'], 'stale pointer');
      await expect(app.run()).rejects.toThrow('Could not verify');
    });
  });

  describe('renameApp', () => {
    it('updates the app name and verifies readback', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 200, json: {} }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { id: 'app1', name: 'Support Operations' } }));

      const client = createClient(auth, config);
      await client.renameApp('app1', 'ver1', 'Support Operations');

      expect(auth.authedFetch).toHaveBeenNthCalledWith(1, '/api/apps/app1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ app: { name: 'Support Operations', editingVersionId: 'ver1' } }),
      });
      expect(auth.authedFetch).toHaveBeenNthCalledWith(2, '/api/apps/app1');
    });
  });

  describe('getApp', () => {
    it('fetches the app by id', async () => {
      auth.authedFetch.mockResolvedValueOnce(
        mockResponse({ status: 200, json: { id: 'app1', name: 'My App' } })
      );

      const client = createClient(auth, config);
      const app = await client.getApp('app1');

      expect(auth.authedFetch).toHaveBeenCalledWith('/api/apps/app1');
      expect(app).toEqual({ id: 'app1', name: 'My App' });
    });

    it('throws when non-2xx', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 404, text: 'not found' }));
      const client = createClient(auth, config);
      await expect(client.getApp('missing')).rejects.toThrow(
        /ToolJet getApp failed \(404\): not found/
      );
    });
  });

  // The raw GET /api/apps/:id nests actual values under pages[].components[id].component.definition,
  // with the full widget schema under component.properties. getAppSummary must project values only.
  const rawAppResponse = {
    id: 'app1',
    name: 'My App',
    editing_version: { id: 'ver1' },
    pages: [
      {
        id: 'page-home',
        name: 'Home',
        handle: 'home',
        icon: 'IconLayoutDashboard',
        hidden: { value: '{{true}}', fxActive: false },
        index: 1,
        components: {
          'c-1': {
            layouts: { desktop: { top: 0, left: 0, width: 20, height: 4 } },
            component: {
              name: 'title',
              component: 'Text',
              // full widget schema (the bulk) — must be dropped
              properties: { text: { type: 'code', displayName: 'x', validation: {} } },
              definition: {
                properties: { text: { value: 'Dashboard' } },
                styles: { textSize: { value: 24 } },
                others: { showOnMobile: { value: '{{false}}' } },
              },
            },
          },
        },
      },
    ],
    data_queries: [
      { id: 'q1', name: 'getRows', kind: 'tooljetdb', data_source_id: 'ds1', options: { operation: 'list_rows' }, extra: 'drop' },
    ],
    events: [
      { id: 'e1', name: 'onClick → run-query', sourceId: 'c-1', target: 'component', event: { eventId: 'onClick', actionId: 'run-query' }, appVersionId: 'ver1' },
    ],
  };

  describe('getAppSummary', () => {
    it('reads the explicitly requested version instead of the editor-selected version', async () => {
      const response = structuredClone(rawAppResponse);
      response.editing_version.id = 'ver2';
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: response }));
      const client = createClient(auth, config);

      await expect(client.getAppSummary('app1', 'ver2')).resolves.toMatchObject({
        app_id: 'app1',
        version_id: 'ver2',
      });
      expect(auth.authedFetch).toHaveBeenCalledWith('/api/v2/apps/app1/versions/ver2?mode=edit');
    });

    it('reports the saved component library from the version\'s global settings', async () => {
      const response = structuredClone(rawAppResponse) as any;
      response.editing_version.global_settings = { appMode: 'light', componentLibrary: 'ui2' };
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: response }));
      const client = createClient(auth, config);

      await expect(client.getAppSummary('app1')).resolves.toMatchObject({
        component_library: { library: 'ui2', source: 'saved' },
      });
    });

    it('rejects an exact-version read when the response identifies another version', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: rawAppResponse }));
      const client = createClient(auth, config);

      await expect(client.getAppSummary('app1', 'ver2')).rejects.toThrow(/requested version ver2.*identified ver1/i);
    });

    it('projects values-only components, compact queries and events', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: rawAppResponse }));
      const client = createClient(auth, config);
      const summary = await client.getAppSummary('app1');

      expect(summary).toEqual({
        app_id: 'app1',
        build_mode: 'visual',
        name: 'My App',
        version_id: 'ver1',
        // No saved library and no Shad* widget: an app from before the setting, built in ToolJet UI 1.0.
        component_library: { library: 'ui1', source: 'inferred' },
        component_libraries: [],
        pages: [
          {
            id: 'page-home',
            name: 'Home',
            handle: 'home',
            icon: 'IconLayoutDashboard',
            hidden: true,
            index: 1,
            components: [
              {
                id: 'c-1',
                name: 'title',
                type: 'Text',
                layouts: { desktop: { top: 0, left: 0, width: 20, height: 4 } },
                properties: { text: { value: 'Dashboard' } },
                styles: { textSize: { value: 24 } },
                others: { showOnMobile: { value: '{{false}}' } },
              },
            ],
          },
        ],
        queries: [
          { id: 'q1', name: 'getRows', kind: 'tooljetdb', data_source_id: 'ds1', options: { operation: 'list_rows' } },
        ],
        events: [
          { id: 'e1', name: 'onClick → run-query', sourceId: 'c-1', target: 'component', event: { eventId: 'onClick', actionId: 'run-query' } },
        ],
      });
    });

    it('reports a persisted native slot without hiding ToolJet\'s raw parent id', async () => {
      const response = structuredClone(rawAppResponse);
      response.pages[0].components['c-1'].component.parent = 'modal-1-header';
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: response }));
      const client = createClient(auth, config);
      const component = (await client.getAppSummary('app1')).pages[0].components[0];

      expect(component).toMatchObject({ parent: 'modal-1-header', slot_name: 'header' });
    });
  });

  describe('getComponent', () => {
    it('returns one component projection with its page_id', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: rawAppResponse }));
      const client = createClient(auth, config);
      const c = await client.getComponent('app1', 'c-1');
      expect(c).toEqual({
        id: 'c-1',
        name: 'title',
        type: 'Text',
        page_id: 'page-home',
        layouts: { desktop: { top: 0, left: 0, width: 20, height: 4 } },
        properties: { text: { value: 'Dashboard' } },
        styles: { textSize: { value: 24 } },
        others: { showOnMobile: { value: '{{false}}' } },
      });
    });

    it('throws when the component id is not in any page', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: rawAppResponse }));
      const client = createClient(auth, config);
      await expect(client.getComponent('app1', 'nope')).rejects.toThrow(
        /component nope not found in app app1/
      );
    });
  });

  describe('getDevelopmentEnvironmentId', () => {
    it('finds the development environment from a top-level array response', async () => {
      auth.authedFetch.mockResolvedValueOnce(
        mockResponse({
          status: 200,
          json: [
            { id: 'env-prod', name: 'production' },
            { id: 'env-dev', name: 'development' },
          ],
        })
      );

      const client = createClient(auth, config);
      const envId = await client.getDevelopmentEnvironmentId();

      expect(auth.authedFetch).toHaveBeenCalledWith('/api/app-environments');
      expect(envId).toBe('env-dev');
    });

    it('caches the development environment for repeated and concurrent callers', async () => {
      auth.authedFetch.mockResolvedValue(
        mockResponse({ status: 200, json: [{ id: 'env-dev', name: 'development' }] })
      );
      const client = createClient(auth, config);

      await expect(Promise.all([
        client.getDevelopmentEnvironmentId(),
        client.getDevelopmentEnvironmentId(),
      ])).resolves.toEqual(['env-dev', 'env-dev']);
      await expect(client.getDevelopmentEnvironmentId()).resolves.toBe('env-dev');
      expect(auth.authedFetch).toHaveBeenCalledOnce();
    });

    it('finds the development environment from a wrapped { environments } response', async () => {
      auth.authedFetch.mockResolvedValueOnce(
        mockResponse({
          status: 200,
          json: { environments: [{ id: 'env-dev', name: 'development' }] },
        })
      );

      const client = createClient(auth, config);
      const envId = await client.getDevelopmentEnvironmentId();

      expect(envId).toBe('env-dev');
    });

    it('throws when non-2xx', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 500, text: 'server error' }));
      const client = createClient(auth, config);
      await expect(client.getDevelopmentEnvironmentId()).rejects.toThrow(
        /ToolJet getDevelopmentEnvironmentId failed \(500\): server error/
      );
    });
  });

  describe('listDatasources', () => {
    it('resolves org id and dev env id, then fetches app-scoped datasources', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(
          mockResponse({ status: 200, json: { environments: [{ id: 'env-dev', name: 'development' }] } })
        )
        .mockResolvedValueOnce(
          mockResponse({
            status: 200,
            json: {
              // Real responses are fully hydrated — options/plugin/scope/timestamps etc. The client
              // must strip these to {id,name,kind} at runtime (the TS type alone does not).
              data_sources: [
                {
                  id: 'ds1',
                  name: 'tjdb',
                  kind: 'tooljetdb',
                  options: { foo: 'bar' },
                  plugin: { id: 'p1', manifest: {} },
                  scope: 'global',
                  created_at: '2020-01-01',
                },
                { id: 'ds2', name: 'restapi1', kind: 'restapi', options: {}, plugin: null },
              ],
            },
          })
        );

      const client = createClient(auth, config);
      const datasources = await client.listDatasources('ver1');

      expect(auth.getOrganizationId).toHaveBeenCalledTimes(1);
      expect(auth.authedFetch).toHaveBeenNthCalledWith(1, '/api/app-environments');
      expect(auth.authedFetch).toHaveBeenNthCalledWith(
        2,
        '/api/data-sources/org1/environments/env-dev/versions/ver1'
      );
      // compact identity + repair link — bulky fields stripped
      expect(datasources).toEqual([
        {
          id: 'ds1', name: 'tjdb', kind: 'tooljetdb',
          settings_url: 'http://localhost:8082/myworkspace/data-sources/ds1',
        },
        {
          id: 'ds2', name: 'restapi1', kind: 'restapi',
          settings_url: 'http://localhost:8082/myworkspace/data-sources/ds2',
        },
      ]);
    });

    it('throws when non-2xx', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(
          mockResponse({ status: 200, json: { environments: [{ id: 'env-dev', name: 'development' }] } })
        )
        .mockResolvedValueOnce(mockResponse({ status: 403, text: 'forbidden' }));

      const client = createClient(auth, config);
      await expect(client.listDatasources('ver1')).rejects.toThrow(
        /ToolJet listDatasources failed \(403\): forbidden/
      );
    });
  });

  describe('getQueries', () => {
    it('adds a direct datasource settings URL without exposing datasource credentials', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({
        status: 200,
        json: {
          data_queries: [{
            id: 'q1', name: 'orders', kind: 'postgresql', data_source_id: 'pg1',
            options: { mode: 'sql', query: 'select id from orders limit 25' },
          }],
        },
      }));

      const queries = await createClient(auth, config).getQueries('ver1');

      expect(queries).toEqual([expect.objectContaining({
        id: 'q1',
        datasource_settings_url: 'http://localhost:8082/myworkspace/data-sources/pg1',
      })]);
    });
  });

  describe('createQuery', () => {
    it('posts to the data-source-scoped query route with kind tooljetdb', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      auth.authedFetch.mockResolvedValueOnce(
        mockResponse({ status: 201, json: { id: 'query1', name: 'getUsers' } })
      );

      const result = await client.createQuery({
        versionId: 'ver1',
        dataSourceId: 'ds1',
        name: 'getUsers',
        options: { operation: 'list_rows', table_name: 'users' },
        kind: 'tooljetdb',
      });

      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/data-queries/data-sources/ds1/versions/ver1');
      expect(init.method).toBe('POST');
      expect(JSON.parse(init.body)).toEqual({
        kind: 'tooljetdb',
        name: 'getUsers',
        options: { operation: 'list_rows', table_name: 'users' },
      });

      expect(result).toEqual({ query_id: 'query1', name: 'getUsers' });
    });

    it('resolves the kind from the datasource when not given (any datasource works)', async () => {
      auth.authedFetch
        // listDatasources → app-environments, then app-scoped datasources
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { environments: [{ id: 'env-dev', name: 'development' }] } }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { data_sources: [{ id: 'ds-snow', name: 'servicenow', kind: 'servicenow' }] } }))
        // the create
        .mockResolvedValueOnce(mockResponse({ status: 201, json: { id: 'q9', name: 'snq' } }));

      const client = createClient(auth, config);
      await client.createQuery({ versionId: 'ver1', dataSourceId: 'ds-snow', name: 'snq', options: { operation: 'list_records' } });

      const createInit = auth.authedFetch.mock.calls[2][1];
      expect(JSON.parse(createInit.body).kind).toBe('servicenow'); // resolved from the datasource, NOT hardcoded tjdb
    });

    it('throws when non-2xx', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 422, text: 'invalid options' }));
      await expect(
        client.createQuery({ versionId: 'ver1', dataSourceId: 'ds1', name: 'q', options: {}, kind: 'tooljetdb' })
      ).rejects.toThrow(/ToolJet createQuery failed \(422\): invalid options/);
    });
  });

  describe('createComponent', () => {
    it('posts a v2 diff body keyed by a generated uuid and returns that id', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { success: true } }));

      const client = createClient(auth, config);
      const result = await client.createComponent({
        appId: 'app1',
        versionId: 'ver1',
        pageId: 'page-home',
        name: 'usersTable',
        type: 'Table',
        properties: { title: 'Users' },
        layout: { top: 0, left: 0, width: 10, height: 20 },
      });

      expect(result).toEqual({ component_id: 'component-uuid-1' });

      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/v2/apps/app1/versions/ver1/components');
      expect(init.method).toBe('POST');

      const body = JSON.parse(init.body);
      expect(body.is_user_switched_version).toBe(false);
      expect(body.pageId).toBe('page-home');
      expect(Object.keys(body.diff)).toEqual(['component-uuid-1']);
      expect(body.diff['component-uuid-1']).toMatchObject({
        name: 'usersTable',
        type: 'Table',
        properties: { title: 'Users' },
        layouts: {
          desktop: { top: 0, left: 0, width: 10, height: 20 },
          mobile: { top: 0, left: 0, width: 10, height: 20 },
        },
      });
    });

    it('passes styles/validation/others through instead of hardcoding empty objects', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { success: true } }));

      const client = createClient(auth, config);
      await client.createComponent({
        appId: 'app1',
        versionId: 'ver1',
        pageId: 'page-home',
        name: 'title',
        type: 'Text',
        properties: { text: { value: 'Hello' } },
        styles: { textSize: { value: 24 }, fontWeight: { value: 'bold' } },
        validation: { customRule: { value: null } },
        others: { showOnMobile: { value: '{{true}}' } },
        layout: { top: 0, left: 0, width: 10, height: 4 },
      });

      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      const dto = body.diff['component-uuid-1'];
      expect(dto.styles).toEqual({ textSize: { value: 24 }, fontWeight: { value: 'bold' } });
      expect(dto.validation).toEqual({ customRule: { value: null } });
      // Device visibility defaults first (the server leaves them unset for widget types it has no defaults for); the
      // caller's values win.
      expect(dto.others).toEqual({ showOnDesktop: { value: '{{true}}' }, showOnMobile: { value: '{{true}}' } });
    });

    it('rejects style keys placed under properties (ToolJet silently drops them)', async () => {
      const client = createClient(auth, config);
      await expect(
        client.createComponent({
          appId: 'app1',
          versionId: 'ver1',
          pageId: 'page-home',
          name: 'title',
          type: 'Text',
          properties: { text: { value: 'Hi' }, textColor: { value: '#111' } },
        })
      ).rejects.toThrow(/style keys \["textColor"\] were placed under `properties`/);
      // never hit the network
      expect(auth.authedFetch).not.toHaveBeenCalled();
    });

    it('honors explicit per-resolution layouts (does not duplicate a flat rectangle)', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { success: true } }));

      const client = createClient(auth, config);
      await client.createComponent({
        appId: 'app1',
        versionId: 'ver1',
        pageId: 'page-home',
        name: 'card',
        type: 'Text',
        properties: {},
        layouts: {
          desktop: { top: 0, left: 0, width: 20, height: 6 },
          mobile: { top: 0, left: 0, width: 43, height: 6 },
        },
      });

      const dto = JSON.parse(auth.authedFetch.mock.calls[0][1].body).diff['component-uuid-1'];
      expect(dto.layouts).toEqual({
        desktop: { top: 0, left: 0, width: 20, height: 6 },
        mobile: { top: 0, left: 0, width: 43, height: 6 },
      });
    });

    it('throws when non-2xx', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 400, text: 'bad component' }));

      const client = createClient(auth, config);
      await expect(
        client.createComponent({
          appId: 'app1',
          versionId: 'ver1',
          pageId: 'page-home',
          name: 'x',
          type: 'Table',
          properties: {},
        })
      ).rejects.toThrow(/ToolJet createComponents failed \(400\): bad component/);
    });
  });

  describe('createComponents (batch)', () => {
    it('sends all components in ONE request as a diff keyed by unique ids', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { success: true } }));

      const client = createClient(auth, config);
      const result = await client.createComponents({
        appId: 'app1',
        versionId: 'ver1',
        pageId: 'page-home',
        components: [
          { name: 'title', type: 'Text', properties: { text: { value: 'Hi' } }, layout: { top: 0, left: 2, width: 40, height: 40 } },
          { name: 'grid', type: 'Table', properties: { data: { value: '{{queries.q.data}}' } }, layout: { top: 60, left: 2, width: 40, height: 300 } },
        ],
      });

      // exactly one HTTP call for both components
      expect(auth.authedFetch).toHaveBeenCalledTimes(1);
      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/v2/apps/app1/versions/ver1/components');
      const body = JSON.parse(init.body);
      expect(Object.keys(body.diff)).toEqual(['component-uuid-1', 'component-uuid-2']);
      expect(body.diff['component-uuid-1']).toMatchObject({ name: 'title', type: 'Text' });
      expect(body.diff['component-uuid-2']).toMatchObject({ name: 'grid', type: 'Table' });
      expect(result).toEqual([
        { component_id: 'component-uuid-1', name: 'title' },
        { component_id: 'component-uuid-2', name: 'grid' },
      ]);
    });

    it('resolves parentRef to a same-batch clientRef in the single create request', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { success: true } }));
      const client = createClient(auth, config);
      await client.createComponents({
        appId: 'app1', versionId: 'ver1', pageId: 'page-home',
        components: [
          { name: 'modal', type: 'ModalV2', clientRef: 'new-modal', properties: {}, layout: { top: 0, left: 0, width: 10, height: 10 } },
          { name: 'field', type: 'TextInput', parentRef: 'new-modal', properties: {}, styles: { alignment: { value: 'top' } }, layout: { top: 20, left: 2, width: 18, height: 60 } },
        ],
      });
      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.diff['component-uuid-2'].parent).toBe('component-uuid-1');
    });

    it.each([undefined, 'saved-panel'])('accepts empty parentRef with parent %s', async (parent) => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201 }));
      await createClient(auth, config).createComponents({
        appId: 'app1', versionId: 'ver1', pageId: 'page-home', components: [
          { name: 'shelfNote', type: 'Text', parentRef: '', parent, properties: {} },
        ],
      });
      expect(JSON.parse(auth.authedFetch.mock.calls[0][1].body).diff['component-uuid-1'].parent).toBe(parent);
    });

    it('resolves a name-fallback parent even when the child is listed first', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201 }));
      await createClient(auth, config).createComponents({
        appId: 'app1', versionId: 'ver1', pageId: 'page-home', components: [
          { name: 'shelfLabel', type: 'Text', parentRef: 'shelfPanel', properties: {} },
          { name: 'shelfPanel', type: 'Container', properties: {} },
        ],
      });
      expect(JSON.parse(auth.authedFetch.mock.calls[0][1].body).diff['component-uuid-1'].parent).toBe('component-uuid-2');
    });

    it.each([
      [
        { name: 'panel', type: 'Container', properties: {}, clientRef: 'panel-alias' },
        { name: 'label', type: 'Text', properties: {}, parentRef: 'panel' },
      ],
      [
        { name: 'panel', type: 'Container', properties: {} },
        { name: 'label', type: 'Text', properties: {}, clientRef: 'panel' },
      ],
    ])('rejects inconsistent refs before HTTP: %j', async (...components) => {
      await expect(createClient(auth, config).createComponents({
        appId: 'app1', versionId: 'ver1', pageId: 'page-home', components,
      })).rejects.toThrow(/unknown parent_ref|Duplicate component/);
      expect(auth.authedFetch).not.toHaveBeenCalled();
    });

    it('resolves a Form buttonToSubmit written as a same-batch Button ref to its id', async () => {
      // ToolJet matches buttonToSubmit against the clicked Button's component id (Form.jsx), and ids are made here.
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { success: true } }));
      const client = createClient(auth, config);
      await client.createComponents({
        appId: 'app1', versionId: 'ver1', pageId: 'page-home',
        components: [
          { name: 'f', type: 'Form', clientRef: 'f', properties: { buttonToSubmit: { value: 'go' } } },
          { name: 'go', type: 'Button', clientRef: 'go', parentRef: 'f', slotName: 'footer', properties: {} },
        ],
      });
      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.diff['component-uuid-1'].properties.buttonToSubmit.value).toBe('component-uuid-2');
    });

    it('resolves a Form buttonToSubmit naming a same-batch Button that has no ref', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { success: true } }));
      const client = createClient(auth, config);
      await client.createComponents({
        appId: 'app1', versionId: 'ver1', pageId: 'page-home',
        components: [
          { name: 'f', type: 'Form', clientRef: 'f', properties: { buttonToSubmit: { value: 'go' } } },
          { name: 'go', type: 'Button', parentRef: 'f', properties: {} },
        ],
      });
      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.diff['component-uuid-1'].properties.buttonToSubmit.value).toBe('component-uuid-2');
    });

    it('leaves a Form buttonToSubmit that is not a ref of the batch as written', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { success: true } }));
      const client = createClient(auth, config);
      await client.createComponents({
        appId: 'app1', versionId: 'ver1', pageId: 'page-home',
        components: [
          { name: 'f', type: 'Form', clientRef: 'f', properties: { buttonToSubmit: { value: 'none' } } },
          { name: 'g', type: 'Form', clientRef: 'g', properties: { buttonToSubmit: { value: '0b6b1c8e-7d0e-4a57-9d0c-2f8a1d3c4b5e' } } },
        ],
      });
      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.diff['component-uuid-1'].properties.buttonToSubmit.value).toBe('none');
      expect(body.diff['component-uuid-2'].properties.buttonToSubmit.value).toBe('0b6b1c8e-7d0e-4a57-9d0c-2f8a1d3c4b5e');
    });

    it('persists Kanban modal children on the separate card-click canvas', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { success: true } }));
      const client = createClient(auth, config);
      await client.createComponents({
        appId: 'app1', versionId: 'ver1', pageId: 'page-home',
        components: [
          { name: 'board', type: 'Kanban', clientRef: 'board', properties: { openModalOnCardClick: { value: true } } },
          { name: 'detail', type: 'Text', parentRef: 'board', slotName: 'modal', properties: { text: { value: '{{cardData.title}}' } } },
        ],
      });
      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.diff['component-uuid-2'].parent).toBe('component-uuid-1-modal');
    });

    it('encodes a logical modal slot in the persisted parent id', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { success: true } }));
      const client = createClient(auth, config);
      await client.createComponents({
        appId: 'app1', versionId: 'ver1', pageId: 'page-home',
        components: [
          { name: 'modal', type: 'ModalV2', clientRef: 'new-modal', properties: {}, layout: { top: 0, left: 0, width: 10, height: 10 } },
          {
            name: 'title', type: 'Text', parentRef: 'new-modal', slotName: 'header',
            properties: { text: { value: 'Add a test case' } }, layout: { top: 10, left: 2, width: 30, height: 50 },
          },
          {
            name: 'field', type: 'TextInput', parentRef: 'new-modal', slotName: 'body',
            properties: {}, layout: { top: 20, left: 2, width: 18, height: 60 },
          },
        ],
      });
      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.diff['component-uuid-2'].parent).toBe('component-uuid-1-header');
      expect(body.diff['component-uuid-3'].parent).toBe('component-uuid-1');
    });
  });

  describe('createEvents', () => {
    it('bulk-posts events with eventId merged into action, per-component index', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: {} }));
      const client = createClient(auth, config);
      const result = await client.createEvents({
        appId: 'app1',
        versionId: 'ver1',
        existingEvents: [],
        events: [
          { sourceId: 'btn1', sourceType: 'component', trigger: 'onClick', action: { actionId: 'run-query', queryName: 'save' } },
          { sourceId: 'btn1', sourceType: 'component', trigger: 'onClick', action: { actionId: 'show-alert', message: 'Saved', alertType: 'success' } },
          { sourceId: 'tbl1', sourceType: 'component', trigger: 'onRowClicked', action: { actionId: 'switch-page', pageId: 'p2', queryParams: [['id', '{{x}}']] } },
        ],
      });

      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/v2/apps/app1/versions/ver1/events/bulk');
      const body = JSON.parse(init.body);
      expect(body.events[0]).toMatchObject({ eventType: 'component', attachedTo: 'btn1', index: 0, event: { eventId: 'onClick', actionId: 'run-query', queryName: 'save' } });
      expect(body.events[1]).toMatchObject({ attachedTo: 'btn1', index: 1 }); // second event on same component → index 1
      expect(body.events[2]).toMatchObject({ attachedTo: 'tbl1', index: 0, event: { eventId: 'onRowClicked', actionId: 'switch-page', pageId: 'p2' } });
      expect(result).toEqual({ created: 3 });
    });

    it('bulk-posts query and page lifecycle events with independent per-source ordering', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: {} }));
      const client = createClient(auth, config);
      await client.createEvents({
        appId: 'app1',
        versionId: 'ver1',
        existingEvents: [],
        events: [
          { sourceId: 'save1', sourceType: 'data_query', trigger: 'onDataQuerySuccess', action: { actionId: 'run-query', queryId: 'list1' } },
          { sourceId: 'save1', sourceType: 'data_query', trigger: 'onDataQuerySuccess', action: { actionId: 'show-alert', message: 'Saved' }, name: 'Refresh after save' },
          { sourceId: 'page1', sourceType: 'page', trigger: 'onPageLoad', action: { actionId: 'run-query', queryId: 'list1' } },
        ],
      });

      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.events[0]).toMatchObject({ eventType: 'data_query', attachedTo: 'save1', index: 0, event: { eventId: 'onDataQuerySuccess' } });
      expect(body.events[1]).toMatchObject({ eventType: 'data_query', attachedTo: 'save1', index: 1, name: 'Refresh after save' });
      expect(body.events[2]).toMatchObject({ eventType: 'page', attachedTo: 'page1', index: 0, event: { eventId: 'onPageLoad' } });
    });

    it('bulk-posts Table Button-column refs with per-button ordering', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: {} }));
      const client = createClient(auth, config);
      await client.createEvents({
        appId: 'app1',
        versionId: 'ver1',
        existingEvents: [],
        events: [
          { sourceId: 'tbl1', sourceType: 'table_column', ref: 'actions::view', trigger: 'onClick', action: { actionId: 'run-query', queryId: 'view1' } },
          { sourceId: 'tbl1', sourceType: 'table_column', ref: 'actions::delete', trigger: 'onClick', action: { actionId: 'run-query', queryId: 'delete1' } },
          { sourceId: 'tbl1', sourceType: 'table_column', ref: 'actions::view', trigger: 'onClick', action: { actionId: 'show-alert', message: 'Opened' } },
        ],
      });

      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.events[0]).toMatchObject({
        eventType: 'table_column',
        attachedTo: 'tbl1',
        index: 0,
        event: { eventId: 'onClick', ref: 'actions::view', actionId: 'run-query' },
      });
      expect(body.events[1]).toMatchObject({ index: 0, event: { ref: 'actions::delete' } });
      expect(body.events[2]).toMatchObject({ index: 1, event: { ref: 'actions::view' } });
    });

    it('adds the empty params array required by parameterless control-component actions', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: {} }));
      const client = createClient(auth, config);
      await client.createEvents({
        appId: 'app1',
        versionId: 'ver1',
        existingEvents: [],
        events: [{
          sourceId: 'save1',
          sourceType: 'data_query',
          trigger: 'onDataQuerySuccess',
          action: {
            actionId: 'control-component',
            componentId: 'notes1',
            componentSpecificActionHandle: 'clear',
          },
        }],
      });

      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.events[0].event).toMatchObject({
        actionId: 'control-component',
        componentSpecificActionHandle: 'clear',
        componentSpecificActionParams: [],
      });
    });

    it('appends indices after persisted events for the same source and sub-element', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: {} }));
      const client = createClient(auth, config);
      await client.createEvents({
        appId: 'app1',
        versionId: 'ver1',
        existingEvents: [
          {
            id: 'existing-1', sourceId: 'btn1', target: 'component', index: 2,
            event: { eventId: 'onClick', actionId: 'run-query' },
          },
          {
            id: 'other-ref', sourceId: 'tbl1', target: 'table_column', index: 7,
            event: { eventId: 'onClick', ref: 'actions::delete', actionId: 'run-query' },
          },
        ],
        events: [
          { sourceId: 'btn1', sourceType: 'component', trigger: 'onClick', action: { actionId: 'show-alert' } },
          {
            sourceId: 'tbl1', sourceType: 'table_column', ref: 'actions::view', trigger: 'onClick',
            action: { actionId: 'run-query' },
          },
        ],
      });

      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.events[0].index).toBe(3);
      expect(body.events[1].index).toBe(0);
    });
  });

  describe('createPage', () => {
    it('appends after existing pages, slugifies the handle, uses a client-generated id', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { editing_version: { id: 'ver1' }, pages: [{ id: 'home', name: 'Home', index: 1 }] } })) // getApp
        .mockResolvedValueOnce(mockResponse({ status: 201, json: {} })); // create page

      const client = createClient(auth, config);
      const result = await client.createPage({ appId: 'app1', versionId: 'ver1', name: 'Details View' });

      const [path, init] = auth.authedFetch.mock.calls[1];
      expect(path).toBe('/api/v2/apps/app1/versions/ver1/pages');
      const body = JSON.parse(init.body);
      expect(body).toMatchObject({ id: 'component-uuid-1', name: 'Details View', handle: 'details-view', index: 2 });
      expect(result).toEqual({ page_id: 'component-uuid-1', name: 'Details View', index: 2 });
    });

    it('persists and verifies a sidebar icon through the page update route', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { editing_version: { id: 'ver1' }, pages: [{ id: 'home', name: 'Home', index: 1 }] } }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: {} }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: {} }))
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: { editing_version: { id: 'ver1' }, pages: [{ id: 'home', name: 'Home', index: 1 }, { id: 'component-uuid-1', name: 'Customers', icon: 'IconUsers', index: 2 }] },
        }));

      const client = createClient(auth, config);
      const result = await client.createPage({
        appId: 'app1',
        versionId: 'ver1',
        name: 'Customers',
        icon: 'IconUsers',
      });

      const [updatePath, updateInit] = auth.authedFetch.mock.calls[2];
      expect(updatePath).toBe('/api/v2/apps/app1/versions/ver1/pages');
      expect(updateInit.method).toBe('PUT');
      expect(JSON.parse(updateInit.body)).toEqual({ pageId: 'component-uuid-1', diff: { icon: 'IconUsers' } });
      expect(result).toEqual({ page_id: 'component-uuid-1', name: 'Customers', index: 2, icon: 'IconUsers' });
    });

    it('persists hidden pages with ToolJet\'s canonical Boolean binding', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { editing_version: { id: 'ver1' }, pages: [{ id: 'home', name: 'Home', index: 1 }] } }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: {} }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: {} }))
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: { editing_version: { id: 'ver1' }, pages: [
            { id: 'home', name: 'Home', index: 1 },
            { id: 'component-uuid-1', name: 'Details', hidden: { value: '{{true}}', fxActive: false }, index: 2 },
          ] },
        }));

      const client = createClient(auth, config);
      const result = await client.createPage({
        appId: 'app1', versionId: 'ver1', name: 'Details', hidden: true,
      });

      expect(JSON.parse(auth.authedFetch.mock.calls[2][1].body)).toEqual({
        pageId: 'component-uuid-1',
        diff: { hidden: { value: '{{true}}', fxActive: false } },
      });
      expect(result).toEqual({ page_id: 'component-uuid-1', name: 'Details', index: 2, hidden: true });
    });

    it('reports exactly which pages persisted when one request in a batch fails', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { editing_version: { id: 'ver1' }, pages: [{ id: 'home', name: 'Home', index: 1 }] } }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: {} }))
        .mockResolvedValueOnce(mockResponse({ status: 500, text: 'page write failed' }));

      const client = createClient(auth, config);
      let caught: unknown;
      try {
        await client.createPages({
          appId: 'app1', versionId: 'ver1',
          pages: [{ name: 'Customers' }, { name: 'Reports' }],
        });
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(PartialWriteError);
      expect((caught as PartialWriteError<unknown>).completed).toEqual([
        { page_id: 'component-uuid-1', name: 'Customers', index: 2 },
      ]);
      expect(String(caught)).toMatch(/Persisted before failure.*Customers.*Reports.*page write failed.*not deleted/i);
    });
  });

  describe('updatePages', () => {
    it('updates one field per request, reorders all pages, and verifies the readback', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: { editing_version: { id: 'ver1' },
            pages: [
              { id: 'home', name: 'Home', handle: 'home', index: 1 },
              { id: 'cases', name: 'Cases', handle: 'cases', icon: 'IconChecklist', index: 2 },
            ],
          },
        }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: {} }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: {} }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: {} }))
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: { editing_version: { id: 'ver1' },
            pages: [
              { id: 'cases', name: 'Cases', handle: 'cases', icon: 'IconChecklist', index: 0 },
              { id: 'home', name: 'Overview', handle: 'home', icon: 'IconHome', hidden: { value: false }, index: 1 },
            ],
          },
        }));

      const client = createClient(auth, config);
      const result = await client.updatePages({
        appId: 'app1',
        versionId: 'ver1',
        updates: [{ pageId: 'home', name: 'Overview', icon: 'IconHome', hidden: false }],
        order: ['cases', 'home'],
      });

      expect(auth.authedFetch.mock.calls.slice(1, 3).map(([, init]) => JSON.parse(init.body))).toEqual([
        { pageId: 'home', diff: { name: 'Overview' } },
        { pageId: 'home', diff: { icon: 'IconHome' } },
      ]);
      const [reorderPath, reorderInit] = auth.authedFetch.mock.calls[3];
      expect(reorderPath).toBe('/api/v2/apps/app1/versions/ver1/pages/reorder');
      expect(JSON.parse(reorderInit.body)).toEqual({
        diff: { cases: { index: 0 }, home: { index: 1 } },
      });
      expect(result).toEqual({
        updated_fields: 2,
        reordered: true,
        pages: [
          { page_id: 'cases', name: 'Cases', handle: 'cases', icon: 'IconChecklist', hidden: false, index: 0 },
          { page_id: 'home', name: 'Overview', handle: 'home', icon: 'IconHome', hidden: false, index: 1 },
        ],
      });
    });

    it('rejects partial page orders before writing', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({
        status: 200,
        json: { editing_version: { id: 'ver1' }, pages: [{ id: 'home', name: 'Home' }, { id: 'cases', name: 'Cases' }] },
      }));
      const client = createClient(auth, config);

      await expect(client.updatePages({
        appId: 'app1',
        versionId: 'ver1',
        order: ['cases'],
      })).rejects.toThrow(/every current page id exactly once/i);
      expect(auth.authedFetch).toHaveBeenCalledOnce();
    });

    it('rejects hiding the Home page before writing', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({
        status: 200,
        json: {
          editing_version: { id: 'ver1', home_page_id: 'home' },
          pages: [{ id: 'home', name: 'Play', handle: 'home', hidden: { value: '{{false}}', fxActive: false } }],
        },
      }));
      const client = createClient(auth, config);

      await expect(client.updatePages({
        appId: 'app1', versionId: 'ver1', updates: [{ pageId: 'home', hidden: true }],
      })).rejects.toThrow(/Home page cannot be hidden/i);
      expect(auth.authedFetch).toHaveBeenCalledOnce();
    });

    it('allows a non-Home page to be hidden with the canonical binding', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: {
            editing_version: { id: 'ver1', home_page_id: 'home' },
            pages: [
              { id: 'home', name: 'Home', handle: 'home' },
              { id: 'details', name: 'Details', handle: 'details', hidden: { value: '{{false}}', fxActive: false } },
            ],
          },
        }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: {} }))
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: { editing_version: { id: 'ver1' }, pages: [
            { id: 'home', name: 'Home', handle: 'home' },
            { id: 'details', name: 'Details', handle: 'details', hidden: { value: '{{true}}', fxActive: false } },
          ] },
        }));
      const client = createClient(auth, config);

      const result = await client.updatePages({
        appId: 'app1', versionId: 'ver1', updates: [{ pageId: 'details', hidden: true }],
      });

      expect(JSON.parse(auth.authedFetch.mock.calls[1][1].body)).toEqual({
        pageId: 'details',
        diff: { hidden: { value: '{{true}}', fxActive: false } },
      });
      expect(result.pages.find((page) => page.page_id === 'details')?.hidden).toBe(true);
    });

    it('rewrites a raw Boolean hidden value to ToolJet\'s canonical binding', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: {
            editing_version: { id: 'ver1', home_page_id: 'home' },
            pages: [
              { id: 'home', name: 'Home', handle: 'home' },
              { id: 'details', name: 'Details', handle: 'details', hidden: { value: false } },
            ],
          },
        }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: {} }))
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: { editing_version: { id: 'ver1' }, pages: [
            { id: 'home', name: 'Home', handle: 'home' },
            { id: 'details', name: 'Details', handle: 'details', hidden: { value: '{{false}}', fxActive: false } },
          ] },
        }));
      const client = createClient(auth, config);

      const result = await client.updatePages({
        appId: 'app1', versionId: 'ver1', updates: [{ pageId: 'details', hidden: false }],
      });

      expect(JSON.parse(auth.authedFetch.mock.calls[1][1].body)).toEqual({
        pageId: 'details',
        diff: { hidden: { value: '{{false}}', fxActive: false } },
      });
      expect(result).toMatchObject({
        updated_fields: 1,
        pages: [
          { page_id: 'home', hidden: false },
          { page_id: 'details', hidden: false },
        ],
      });
    });
  });

  describe('createTable', () => {
    it('normalizes types, sets constraints, and auto-adds a serial id PK when none given', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { result: { id: 't1', table_name: 'people' } } }));

      const client = createClient(auth, config);
      const result = await client.createTable({
        tableName: 'people',
        columns: [
          { name: 'name', type: 'string' },
          { name: 'age', type: 'integer', notNull: true },
        ],
      });

      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/tooljet-db/organizations/org1/table');
      const body = JSON.parse(init.body);
      expect(body.table_name).toBe('people');
      // auto id PK prepended
      expect(body.columns[0]).toMatchObject({ column_name: 'id', data_type: 'serial', constraints_type: { is_primary_key: true } });
      // alias normalized + constraints set
      expect(body.columns[1]).toMatchObject({ column_name: 'name', data_type: 'character varying' });
      expect(body.columns[2]).toMatchObject({ column_name: 'age', data_type: 'integer', constraints_type: { is_not_null: true } });
      expect(result).toEqual({ table_id: 't1', table_name: 'people' });
    });

    it('adds a serial id beside a business primary key (held-out reorder and fleet)', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { result: { id: 't3', table_name: 'inventory' } } }));
      const client = createClient(auth, config);
      await client.createTable({ tableName: 'inventory', columns: [{ name: 'item_id', type: 'string', primaryKey: true }, { name: 'qty', type: 'number' }] });
      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.columns.map((c: { column_name: string }) => c.column_name)).toEqual(['item_id', 'qty', 'id']);
      expect(body.columns[1]).toMatchObject({ data_type: 'double precision' });
      expect(body.columns[2]).toMatchObject({ data_type: 'serial', constraints_type: { is_primary_key: false, is_unique: true } });
    });

    it('keys the table on the caller\'s own serial id when no primary key is declared, instead of adding a second one', async () => {
      // A second serial id was Postgres 42P07 ("<table>_id_seq" already exists) on every such create.
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { result: { id: 't4', table_name: 'tasks' } } }));
      const client = createClient(auth, config);
      await client.createTable({ tableName: 'tasks', columns: [{ name: 'id', type: 'serial', unique: true }, { name: 'title', type: 'string' }] });
      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.columns.map((c: { column_name: string }) => c.column_name)).toEqual(['id', 'title']);
      expect(body.columns[0]).toEqual({
        column_name: 'id', data_type: 'serial', constraints_type: { is_not_null: true, is_primary_key: true, is_unique: true },
      });
      expect(body.columns[1]).toMatchObject({ constraints_type: { is_primary_key: false } });
    });

    it('still prepends a serial id beside a differently cased ID column, which ToolJet DB keeps as its own column', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { result: { id: 't5', table_name: 'tasks' } } }));
      const client = createClient(auth, config);
      await client.createTable({ tableName: 'tasks', columns: [{ name: 'ID', type: 'serial' }, { name: 'title', type: 'string' }] });
      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.columns.map((c: { column_name: string }) => c.column_name)).toEqual(['id', 'ID', 'title']);
      expect(body.columns[0]).toMatchObject({ data_type: 'serial', constraints_type: { is_primary_key: true } });
      expect(body.columns[1]).toMatchObject({ constraints_type: { is_primary_key: false } });
    });

    it.each(['string', 'integer', 'bigint'])('refuses an id of type %s with no primary key before sending a request', async (type) => {
      const client = createClient(auth, config);
      await expect(client.createTable({ tableName: 'tasks', columns: [{ name: 'id', type }, { name: 'title', type: 'string' }] }))
        .rejects.toThrow(/declares column "id".*marks no column primaryKey.*Drop the "id" column.*primaryKey: true/);
      expect(auth.authedFetch).not.toHaveBeenCalled();
    });

    it('preserves defaults/configurations and creates foreign-key relationships', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { result: { id: 't2', table_name: 'orders' } } }));
      const client = createClient(auth, config);
      await client.createTable({
        tableName: 'orders',
        columns: [
          { name: 'id', type: 'serial', primaryKey: true },
          { name: 'customer_id', type: 'integer', notNull: true },
          { name: 'active', type: 'boolean', defaultValue: false },
          { name: 'created_at', type: 'timestamp', defaultValue: 'now()', configurations: { timezone: 'UTC' } },
        ],
        foreignKeys: [
          { columns: ['customer_id'], referencedTable: 'customers', referencedColumns: ['id'], onDelete: 'CASCADE' },
        ],
      });
      const body = JSON.parse(auth.authedFetch.mock.calls[0][1].body);
      expect(body.columns[2]).toMatchObject({ column_name: 'active', column_default: 'false' });
      expect(body.columns[3]).toMatchObject({ column_default: 'now()', configurations: { timezone: 'UTC' } });
      expect(body.foreign_keys).toEqual([
        { column_names: ['customer_id'], referenced_table_name: 'customers', referenced_column_names: ['id'], on_delete: 'CASCADE' },
      ]);
    });

    it('sends a boolean column default as the string ToolJet accepts on every version', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201, json: { result: { id: 't4', table_name: 'flags' } } }));
      const client = createClient(auth, config);
      await client.createTable({
        tableName: 'flags',
        columns: [
          { name: 'is_active', type: 'boolean', defaultValue: true },
          { name: 'is_archived', type: 'bool', defaultValue: false },
          { name: 'is_public', type: 'boolean', defaultValue: 'true' },
          { name: 'is_hidden', type: 'boolean', defaultValue: 'false' },
          { name: 'meta', type: 'jsonb', defaultValue: true },
          { name: 'label', type: 'string', defaultValue: '' },
          { name: 'qty', type: 'integer', defaultValue: 0 },
        ],
      });
      const columns = JSON.parse(auth.authedFetch.mock.calls[0][1].body).columns as Record<string, unknown>[];
      const defaults = Object.fromEntries(columns.filter((c) => c.column_name !== 'id').map((c) => [c.column_name, c.column_default]));
      expect(defaults).toEqual({
        is_active: 'true',
        is_archived: 'false',
        is_public: 'true',
        is_hidden: 'false',
        // jsonb keeps the JSON value, so ToolJet stores the JSON boolean, not the string "true"
        meta: true,
        label: '',
        qty: 0,
      });
    });

    it('rejects malformed foreign keys before sending a request', async () => {
      const client = createClient(auth, config);
      await expect(client.createTable({
        tableName: 'orders',
        columns: [{ name: 'customer_id', type: 'integer' }],
        foreignKeys: [{ columns: ['missing'], referencedTable: 'customers', referencedColumns: ['id'] }],
      })).rejects.toThrow(/missing local columns: missing/);
      expect(auth.authedFetch).not.toHaveBeenCalled();
    });

    it('rejects ToolJet DB reserved column names before sending a request', async () => {
      const client = createClient(auth, config);
      await expect(client.createTable({
        tableName: 'test_steps',
        columns: [{ name: 'action', type: 'string' }],
      })).rejects.toThrow(/reserved column name: action.*step_action/i);
      expect(auth.authedFetch).not.toHaveBeenCalled();

      await expect(client.addTableColumn({
        tableName: 'test_results',
        column: { name: 'comment', type: 'string' },
      })).rejects.toThrow(/reserved column name: comment.*result_comment/i);
      expect(auth.authedFetch).not.toHaveBeenCalled();

      await expect(client.createTable({
        tableName: 'inspections',
        columns: [{ name: 'condition', type: 'string' }],
      })).rejects.toThrow(/reserved column name: condition.*item_condition/i);
      expect(auth.authedFetch).not.toHaveBeenCalled();
    });
  });

  describe('ToolJet DB schema maintenance', () => {
    it('adds a typed column with defaults and foreign keys', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      const client = createClient(auth, config);
      await client.addTableColumn({
        tableName: 'orders',
        column: { name: 'customer_id', type: 'integer', notNull: true, defaultValue: 0 },
        foreignKeys: [{ columns: ['customer_id'], referencedTable: 'customers', referencedColumns: ['id'] }],
      });
      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/tooljet-db/organizations/org1/table/orders/column');
      expect(JSON.parse(init.body)).toMatchObject({
        column: { column_name: 'customer_id', data_type: 'integer', column_default: 0 },
        foreign_keys: [{ column_names: ['customer_id'], referenced_table_name: 'customers', referenced_column_names: ['id'] }],
      });
    });

    it.each([
      [true, 'true'],
      [false, 'false'],
      ['false', 'false'],
    ])('adds a boolean column with the default %j sent as %j', async (defaultValue, expected) => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      const client = createClient(auth, config);
      await client.addTableColumn({ tableName: 'orders', column: { name: 'is_paid', type: 'boolean', defaultValue } });
      expect(JSON.parse(auth.authedFetch.mock.calls[0][1].body).column).toMatchObject({
        column_name: 'is_paid',
        data_type: 'boolean',
        column_default: expected,
      });
    });

    it('drops one encoded column or table target', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 200, json: {} }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      const client = createClient(auth, config);
      await client.dropTableColumn({ tableName: 'order lines', columnName: 'legacy/value' });
      await client.dropTable({ tableName: 'old orders' });
      expect(auth.authedFetch.mock.calls[0][0]).toBe(
        '/api/tooljet-db/organizations/org1/table/order%20lines/column/legacy%2Fvalue'
      );
      expect(auth.authedFetch.mock.calls[1][0]).toBe('/api/tooljet-db/organizations/org1/table/old%20orders');
    });
  });

  describe('getTableSchema', () => {
    it('maps result.columns to a simplified schema', async () => {
      auth.authedFetch.mockResolvedValueOnce(
        mockResponse({
          status: 200,
          json: { result: {
            columns: [
              { column_name: 'id', data_type: 'integer', constraints_type: { is_primary_key: true, is_not_null: true, is_unique: true } },
              { column_name: 'customer_id', data_type: 'integer', column_default: 0 },
            ],
            foreign_keys: [{ column_names: ['customer_id'], referenced_table_name: 'customers', referenced_column_names: ['id'], on_delete: 'CASCADE' }],
            configurations: { columns: { column_names: { customer_id: 'uuid-1' }, configurations: { 'uuid-1': { timezone: 'UTC' } } } },
          } },
        })
      );
      const client = createClient(auth, config);
      const schema = await client.getTableSchema('people');
      expect(schema).toEqual([
        { name: 'id', type: 'integer', isPrimaryKey: true, isNotNull: true, isUnique: true, foreignKeys: [] },
        {
          name: 'customer_id', type: 'integer', isPrimaryKey: false, isNotNull: false, isUnique: false,
          defaultValue: 0,
          configurations: { timezone: 'UTC' },
          foreignKeys: [{ columns: ['customer_id'], referencedTable: 'customers', referencedColumns: ['id'], onDelete: 'CASCADE' }],
        },
      ]);
    });
  });

  describe('insertRows', () => {
    it('omits generated ids and sends the rows as one list in one insert-only PostgREST request', async () => {
      auth.authedFetch
        // getTableSchema
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: { columns: [{ column_name: 'id', data_type: 'integer', column_default: "nextval('people_id_seq'::regclass)", constraints_type: { is_primary_key: true } }, { column_name: 'name', data_type: 'character varying' }] } } }))
        // listTables
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: [{ id: 'people-id', table_name: 'people' }] } }))
        // one insert-only PostgREST request with both rows, in seed order
        .mockResolvedValueOnce(mockResponse({ status: 201, json: [{ id: 41, name: 'A' }, { id: 42, name: 'B' }] }));

      const client = createClient(auth, config);
      const result = await client.insertRows({ tableName: 'people', rows: [{ name: 'A' }, { name: 'B' }] });

      expect(auth.authedFetch).toHaveBeenCalledTimes(3);
      expect(auth.authedFetch.mock.calls[2][0]).toBe('/api/tooljet-db/proxy/people-id');
      expect(auth.authedFetch.mock.calls[2][1]).toMatchObject({ method: 'POST' });
      expect(JSON.parse(auth.authedFetch.mock.calls[2][1].body)).toEqual([{ name: 'A' }, { name: 'B' }]);
      expect(result).toEqual({ processed_rows: 2 });
    });

    it('falls back to one row per request when a server without the proxy fix rejects the list, and stays there', async () => {
      const schema = mockResponse({ status: 200, json: { result: { columns: [{ column_name: 'name', data_type: 'character varying' }] } } });
      const tables = mockResponse({ status: 200, json: { result: [{ id: 'people-id', table_name: 'people' }] } });
      const mangled = { code: 'PGRST204', message: "Could not find the '0' column of 'people' in the schema cache" };
      auth.authedFetch
        .mockResolvedValueOnce(schema)
        .mockResolvedValueOnce(tables)
        .mockResolvedValueOnce(mockResponse({ status: 400, text: JSON.stringify(mangled) }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: [{ id: 1, name: 'A' }] }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: [{ id: 2, name: 'B' }] }))
        // a second table on the same client: no list is tried again
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: { columns: [{ column_name: 'name', data_type: 'character varying' }] } } }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: [{ id: 'people-id', table_name: 'people' }] } }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: [{ id: 3, name: 'C' }] }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: [{ id: 4, name: 'D' }] }));

      const client = createClient(auth, config);
      expect(await client.insertRows({ tableName: 'people', rows: [{ name: 'A' }, { name: 'B' }] })).toEqual({ processed_rows: 2 });
      expect(JSON.parse(auth.authedFetch.mock.calls[3][1].body)).toEqual({ name: 'A' });
      expect(JSON.parse(auth.authedFetch.mock.calls[4][1].body)).toEqual({ name: 'B' });
      expect(await client.insertRows({ tableName: 'people', rows: [{ name: 'C' }, { name: 'D' }] })).toEqual({ processed_rows: 2 });
      expect(JSON.parse(auth.authedFetch.mock.calls[7][1].body)).toEqual({ name: 'C' });
      expect(auth.authedFetch).toHaveBeenCalledTimes(9);
    });

    it('never replays a list row by row after a timeout, and counts a short last list', async () => {
      vi.useFakeTimers();
      try {
        auth.authedFetch
          .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: { columns: [{ column_name: 'name', data_type: 'character varying' }] } } }))
          .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: [{ id: 'people-id', table_name: 'people' }] } }))
          .mockResolvedValueOnce(mockResponse({ status: 524, text: 'timeout' }));
        const client = createClient(auth, config);
        const pending = client.insertRows({ tableName: 'people', rows: [{ name: 'A' }, { name: 'B' }] }).catch((error: Error) => error);
        await vi.runAllTimersAsync();
        const error = await pending;
        expect((error as Error).message).toMatch(/outcome unknown/i);
        expect(auth.authedFetch).toHaveBeenCalledTimes(3);
      } finally {
        vi.useRealTimers();
      }

      auth.authedFetch.mockReset();
      const rows = Array.from({ length: 61 }, (_, i) => ({ name: `R${i}` }));
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: { columns: [{ column_name: 'name', data_type: 'character varying' }] } } }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: [{ id: 'people-id', table_name: 'people' }] } }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: rows }));
      expect(await createClient(auth, config).insertRows({ tableName: 'people', rows })).toEqual({ processed_rows: 61 });
      expect(auth.authedFetch).toHaveBeenCalledTimes(3);
    });

    it('reports an uncertain insert without retrying a gateway timeout', async () => {
      vi.useFakeTimers();
      try {
        const cloudflare = '<!DOCTYPE html><html><head><title>tooljet.ai | 524: A timeout occurred</title></head><body>…</body></html>';
        auth.authedFetch
          .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: { columns: [{ column_name: 'name', data_type: 'character varying' }] } } }))
          .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: [{ id: 'people-id', table_name: 'people' }] } }))
          .mockResolvedValueOnce(mockResponse({ status: 524, text: cloudflare }))
          .mockResolvedValueOnce(mockResponse({ status: 201, json: [{ id: 41, name: 'A' }] }));

        const client = createClient(auth, config);
        const pending = client.insertRows({ tableName: 'people', rows: [{ name: 'A' }] }).catch((error: Error) => error);
        await vi.runAllTimersAsync();
        const error = await pending;

        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toMatch(/outcome unknown.*verify persisted rows/i);
        expect(auth.authedFetch).toHaveBeenCalledTimes(3);
        expect(auth.authedFetch.mock.calls[2][1].signal).toBeInstanceOf(AbortSignal);
      } finally {
        vi.useRealTimers();
      }
    });

    it('surfaces a persistent gateway timeout as one line, not the HTML page', async () => {
      vi.useFakeTimers();
      try {
        const cloudflare = '<!DOCTYPE html><html><head><title>tooljet.ai | 524: A timeout occurred</title></head><body>' + 'x'.repeat(12000) + '</body></html>';
        auth.authedFetch
          .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: { columns: [{ column_name: 'name', data_type: 'character varying' }] } } }))
          .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: [{ id: 'people-id', table_name: 'people' }] } }))
          .mockResolvedValue(mockResponse({ status: 524, text: cloudflare }));

        const client = createClient(auth, config);
        const pending = client.insertRows({ tableName: 'people', rows: [{ name: 'A' }] }).catch((error: Error) => error);
        await vi.runAllTimersAsync();
        const error = (await pending) as Error;

        expect(error.message).toContain('insertRows failed (524): tooljet.ai | 524: A timeout occurred (HTML error page from the proxy, markup omitted)');
        expect(error.message).toContain('Insert outcome unknown');
        expect(error.message.length).toBeLessThan(400);
        expect(auth.authedFetch).toHaveBeenCalledTimes(3); // two reads and one insert; no gateway retries
      } finally {
        vi.useRealTimers();
      }
    });

    it('rejects explicit values for a generated primary key before writing', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({
        status: 200,
        json: { result: { columns: [{ column_name: 'id', data_type: 'integer', column_default: "nextval('people_id_seq'::regclass)", constraints_type: { is_primary_key: true } }] } },
      }));

      const client = createClient(auth, config);
      await expect(client.insertRows({ tableName: 'people', rows: [{ id: 1, name: 'replacement' }] }))
        .rejects.toThrow(/omit generated primary key "id".*collide/i);
      expect(auth.authedFetch).toHaveBeenCalledTimes(1);
    });

    it('surfaces a primary-key conflict instead of silently upserting', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: { columns: [{ column_name: 'code', data_type: 'character varying', constraints_type: { is_primary_key: true } }] } } }))
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { result: [{ id: 'people-id', table_name: 'people' }] } }))
        .mockResolvedValueOnce(mockResponse({ status: 409, text: 'duplicate key value violates unique constraint' }));

      const client = createClient(auth, config);
      await expect(client.insertRows({ tableName: 'people', rows: [{ code: 'existing', name: 'replacement' }] }))
        .rejects.toThrow(/insertRows failed \(409\).*duplicate key/i);
    });

    it('reports completed table seeds when a later table fails', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: { result: { columns: [{ column_name: 'id', data_type: 'serial', constraints_type: { is_primary_key: true } }] } },
        }))
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: { result: [{ id: 'parents-id', table_name: 'parents' }, { id: 'children-id', table_name: 'children' }] },
        }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: [{ id: 1, name: 'Parent' }] }))
        .mockResolvedValueOnce(mockResponse({ status: 500, text: 'schema unavailable' }));

      const client = createClient(auth, config);
      let caught: unknown;
      try {
        await client.insertRowsBatch({
          tables: [
            { tableName: 'parents', rows: [{ name: 'Parent' }] },
            { tableName: 'children', rows: [{ name: 'Child' }] },
          ],
        });
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(PartialWriteError);
      expect((caught as PartialWriteError<unknown>).completed).toEqual([
        { table_name: 'parents', processed_rows: 1 },
      ]);
      expect(String(caught)).toMatch(/children.*schema unavailable.*not deleted/i);
    });

    it('reports rows already inserted when a later row in the same table fails', async () => {
      auth.authedFetch
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: { result: { columns: [{ column_name: 'id', data_type: 'serial', constraints_type: { is_primary_key: true } }] } },
        }))
        .mockResolvedValueOnce(mockResponse({
          status: 200,
          json: { result: [{ id: 'people-id', table_name: 'people' }] },
        }))
        // the list is rejected whole (PostgREST writes nothing), then the rows go one by one
        .mockResolvedValueOnce(mockResponse({ status: 409, text: 'duplicate key value violates unique constraint' }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: [{ id: 1, name: 'A' }] }))
        .mockResolvedValueOnce(mockResponse({ status: 409, text: 'duplicate key value violates unique constraint' }));

      const client = createClient(auth, config);
      let caught: unknown;
      try {
        await client.insertRowsBatch({
          tables: [{ tableName: 'people', rows: [{ name: 'A' }, { name: 'duplicate' }] }],
        });
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(PartialWriteError);
      expect((caught as PartialWriteError<unknown>).completed).toEqual([
        { table_name: 'people', processed_rows: 1 },
      ]);
      expect(String(caught)).toMatch(/people.*row 2\/2.*duplicate key.*not deleted/i);
    });
  });

  describe('createQueries (batch)', () => {
    it('serializes overlapping single and batch writes per version but not across versions', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      const releases: Array<() => void> = [];
      const started: string[] = [];
      auth.authedFetch.mockImplementation(async (_path: string, init: RequestInit) => {
        if (_path.startsWith('/api/data-sources/')) return sourceInventory();
        const { name } = JSON.parse(init.body as string);
        started.push(name);
        await new Promise<void>(resolve => releases.push(resolve));
        return mockResponse({status:201,json:{id:name,name}});
      });
      const query = (name: string) => ({name,dataSourceId:'ds1',kind:'runjs',options:{code:'return [];'}});
      const batch = client.createQueries({versionId:'v1',queries:[query('a'),query('b')]});
      const same = client.createQuery({versionId:'v1',...query('c')});
      const other = client.createQuery({versionId:'v2',...query('d')});
      await vi.waitFor(() => expect([...started].sort()).toEqual(['a','d']));
      releases[0]!(); releases[1]!();
      await vi.waitFor(() => expect(started.slice(2)).toEqual(['b']));
      releases[2]!();
      await vi.waitFor(() => expect(started.slice(2)).toEqual(['b','c']));
      releases[3]!();
      await Promise.all([batch,same,other]);
    });
    it('handles a failed batch preflight while an earlier write holds the version queue', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      let release!: () => void;
      const writing = new Promise<void>(resolve => { release = resolve; });
      auth.authedFetch.mockImplementation(async (path: string) => {
        if (path.startsWith('/api/data-sources/')) throw new Error('Datasource inventory unavailable');
        await writing;
        return mockResponse({ json: { id: 'first', name: 'first' } });
      });
      const query = { dataSourceId: 'ds1', kind: 'runjs', options: { code: 'return [];' } };
      const first = client.createQuery({ versionId: 'ver1', name: 'first', ...query });
      await vi.waitFor(() => expect(auth.authedFetch).toHaveBeenCalledTimes(1));
      const batch = client.createQueries({ versionId: 'ver1', queries: [{ name: 'second', ...query }] });
      await vi.waitFor(() => expect(auth.authedFetch).toHaveBeenCalledTimes(2));
      release();
      await first;
      await expect(batch).rejects.toThrow('Datasource inventory unavailable');
      expect(auth.authedFetch).toHaveBeenCalledTimes(2);
    });
    it('continues after a failed write, reports partial success and does not automatically retry', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      auth.authedFetch
        .mockResolvedValueOnce(sourceInventory())
        .mockRejectedValueOnce(new Error('connection lost: outcome unknown'))
        .mockResolvedValueOnce(mockResponse({status:201,json:{id:'q2',name:'b'}}))
        .mockResolvedValueOnce(mockResponse({status:201,json:{id:'q3',name:'c'}}));
      const query = (name: string) => ({name,dataSourceId:'ds1',kind:'runjs',options:{code:'return [];'}});
      await expect(client.createQueries({versionId:'v1',queries:[query('a'),query('b')]})).rejects.toMatchObject({completed:[{query_id:'q2',name:'b'}]});
      await expect(client.createQuery({versionId:'v1',...query('c')})).resolves.toEqual({query_id:'q3',name:'c'});
      expect(auth.authedFetch).toHaveBeenCalledTimes(4);
    });
    it('fans out to one create call per query and returns all results', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      auth.authedFetch
        .mockResolvedValueOnce(sourceInventory())
        .mockResolvedValueOnce(mockResponse({ status: 201, json: { id: 'q1', name: 'a' } }))
        .mockResolvedValueOnce(mockResponse({ status: 201, json: { id: 'q2', name: 'b' } }));

      const result = await client.createQueries({
        versionId: 'ver1',
        queries: [
          { dataSourceId: 'ds1', name: 'a', options: { operation: 'list_rows' }, kind: 'tooljetdb' },
          { dataSourceId: 'ds1', name: 'b', options: { operation: 'list_rows' }, kind: 'tooljetdb' },
        ],
      });

      expect(auth.authedFetch).toHaveBeenCalledTimes(3);
      expect(result).toEqual([
        { query_id: 'q1', name: 'a' },
        { query_id: 'q2', name: 'b' },
      ]);
    });

    it('reports successful query ids when another query in the batch fails', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      auth.authedFetch
        .mockResolvedValueOnce(sourceInventory())
        .mockResolvedValueOnce(mockResponse({ status: 201, json: { id: 'q1', name: 'a' } }))
        .mockResolvedValueOnce(mockResponse({ status: 422, text: 'invalid options' }));

      let caught: unknown;
      try {
        await client.createQueries({
          versionId: 'ver1',
          queries: [
            { dataSourceId: 'ds1', name: 'a', options: {}, kind: 'tooljetdb' },
            { dataSourceId: 'ds1', name: 'b', options: {}, kind: 'tooljetdb' },
          ],
        });
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(PartialWriteError);
      expect((caught as PartialWriteError<unknown>).completed).toEqual([{ query_id: 'q1', name: 'a' }]);
      expect(String(caught)).toMatch(/Persisted before failure.*q1.*b.*invalid options.*not deleted/i);
    });
  });

  describe('updateComponents', () => {
    it('wraps a definition change under component.definition, keyed by existing id, with pageId', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      const client = createClient(auth, config);
      await client.updateComponents({
        appId: 'app1',
        versionId: 'ver1',
        pageId: 'page-home',
        updates: [{ componentId: 'c-1', definition: { properties: { text: { value: 'NEW' } } } }],
      });
      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/v2/apps/app1/versions/ver1/components');
      expect(init.method).toBe('PUT');
      expect(JSON.parse(init.body)).toEqual({
        is_user_switched_version: false,
        pageId: 'page-home',
        diff: { 'c-1': { component: { definition: { properties: { text: { value: 'NEW' } } } } } },
      });
    });

    it('sends a rename as a raw column change (no definition key)', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      const client = createClient(auth, config);
      await client.updateComponents({
        appId: 'app1',
        versionId: 'ver1',
        pageId: 'page-home',
        updates: [{ componentId: 'c-1', name: 'renamed' }],
      });
      expect(JSON.parse(auth.authedFetch.mock.calls[0][1].body).diff).toEqual({
        'c-1': { component: { name: 'renamed' } },
      });
    });

    it('encodes slot-aware reparenting as ToolJet\'s suffixed parent id', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      const client = createClient(auth, config);
      await client.updateComponents({
        appId: 'app1', versionId: 'ver1', pageId: 'page-home',
        updates: [{ componentId: 'c-1', parent: 'modal-1', slotName: 'footer' }],
      });
      expect(JSON.parse(auth.authedFetch.mock.calls[0][1].body).diff).toEqual({
        'c-1': { component: { parent: 'modal-1-footer' } },
      });
    });

    it('preserves an explicitly supplied raw parent id when slotName is omitted', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      const client = createClient(auth, config);
      await client.updateComponents({
        appId: 'app1', versionId: 'ver1', pageId: 'page-home',
        updates: [{ componentId: 'c-1', parent: 'modal-1-header' }],
      });
      expect(JSON.parse(auth.authedFetch.mock.calls[0][1].body).diff).toEqual({
        'c-1': { component: { parent: 'modal-1-header' } },
      });
    });

    it('rejects mixing definition with name/parent in one entry', async () => {
      const client = createClient(auth, config);
      await expect(
        client.updateComponents({
          appId: 'app1',
          versionId: 'ver1',
          pageId: 'page-home',
          updates: [{ componentId: 'c-1', name: 'x', definition: { styles: { textSize: { value: 20 } } } }],
        })
      ).rejects.toThrow(/set EITHER definition .* OR name\/parent/);
      expect(auth.authedFetch).not.toHaveBeenCalled();
    });
  });

  describe('deleteComponents', () => {
    it('DELETEs with diff as a bare array of ids', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      const client = createClient(auth, config);
      const r = await client.deleteComponents({
        appId: 'app1',
        versionId: 'ver1',
        pageId: 'page-home',
        componentIds: ['c-1', 'c-2'],
      });
      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/v2/apps/app1/versions/ver1/components');
      expect(init.method).toBe('DELETE');
      expect(JSON.parse(init.body)).toEqual({
        is_user_switched_version: false,
        pageId: 'page-home',
        diff: ['c-1', 'c-2'],
      });
      expect(r).toEqual({ deleted: 2 });
    });
  });

  describe('updateLayouts', () => {
    it('PUTs to /components/layout with only the provided resolutions', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      const client = createClient(auth, config);
      await client.updateLayouts({
        appId: 'app1',
        versionId: 'ver1',
        pageId: 'page-home',
        layouts: [{ componentId: 'c-1', desktop: { top: 8, left: 5, width: 15, height: 6 } }],
      });
      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/v2/apps/app1/versions/ver1/components/layout');
      expect(init.method).toBe('PUT');
      expect(JSON.parse(init.body).diff).toEqual({
        'c-1': { layouts: { desktop: { top: 8, left: 5, width: 15, height: 6 } } },
      });
    });
  });

  describe('updateQuery / deleteQuery', () => {
    it('PATCHes name+options (options replace wholesale)', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      auth.authedFetch.mockResolvedValueOnce(savedQuery());
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      await client.updateQuery({ queryId: 'q1', versionId: 'ver1', name: 'q', options: { a: 1 } });
      const [path, init] = auth.authedFetch.mock.calls[1];
      expect(path).toBe('/api/data-queries/q1/versions/ver1');
      expect(init.method).toBe('PATCH');
      expect(JSON.parse(init.body)).toEqual({ options: { a: 1 }, name: 'q' });
    });

    // The tools prepare options first; the client is the last line, so a caller that skipped the preparation step
    // still cannot send a toggle ToolJet would read as on.
    it.each([['{{false}}'], ['false'], [[]], [{}], [1], [null]])('refuses to send a non-boolean query toggle %j', async (value) => {
      const client = createClient(auth, config);
      await expect(client.updateQuery({ queryId: 'q1', versionId: 'ver1', options: { code: 'x', runOnPageLoad: value } }))
        .rejects.toThrow(/runOnPageLoad/);
      await expect(client.createQuery({ versionId: 'ver1', dataSourceId: 'ds', kind: 'runjs', name: 'q',
        options: { code: 'x', showSuccessNotification: value } })).rejects.toThrow(/showSuccessNotification/);
      expect(auth.authedFetch).not.toHaveBeenCalled();
    });

    it('sends boolean and omitted toggles', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      auth.authedFetch.mockResolvedValueOnce(savedQuery());
      auth.authedFetch.mockResolvedValue(mockResponse({ status: 200, json: { id: 'q2', name: 'q' } }));
      await client.updateQuery({ queryId: 'q1', versionId: 'ver1', options: { code: 'x', runOnPageLoad: false } });
      await client.createQuery({ versionId: 'ver1', dataSourceId: 'ds', kind: 'runjs', name: 'q', options: { code: 'x' } });
      expect(auth.authedFetch).toHaveBeenCalledTimes(3);
    });

    it('DELETEs a query with no body', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      const client = createClient(auth, config);
      await client.deleteQuery({ queryId: 'q1', versionId: 'ver1' });
      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/data-queries/q1/versions/ver1');
      expect(init.method).toBe('DELETE');
    });

    it('repoints a query datasource through the dedicated route', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      await client.updateQueryDatasource({ queryId: 'q1', versionId: 'ver1', dataSourceId: 'ds2' });
      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/data-queries/q1/versions/ver1/data-source');
      expect(init.method).toBe('PUT');
      expect(JSON.parse(init.body)).toEqual({ data_source_id: 'ds2' });
    });
  });

  describe('deletePage', () => {
    it('calls the v2 page delete endpoint with the page id and association choice', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 204 }));
      const client = createClient(auth, config);
      const result = await client.deletePage({
        appId: 'app1',
        versionId: 'ver1',
        pageId: 'page-analytics',
        deleteAssociatedPages: false,
      });
      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/v2/apps/app1/versions/ver1/pages');
      expect(init.method).toBe('DELETE');
      expect(JSON.parse(init.body)).toEqual({ pageId: 'page-analytics', deleteAssociatedPages: false });
      expect(result).toEqual({ deleted: true });
    });
  });

  describe('getPluginSpec', () => {
    it('reads a raw spec through the authenticated metadata route with encoded segments', async () => {
      const spec = 'openapi: 3.0.0\npaths: {}\n';
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ text: spec }));
      expect(await createClient(auth, config).getPluginSpec('example plugin', 'service/cases')).toBe(spec);
      expect(auth.authedFetch).toHaveBeenCalledWith('/api/plugins/specs/example%20plugin/service%2Fcases');
    });

    it('surfaces denied or missing spec responses instead of parsing them as API metadata', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 403, text: 'Forbidden' }));
      await expect(createClient(auth, config).getPluginSpec('hubspot', 'tickets')).rejects.toThrow('getPluginSpec');
    });
  });

  describe('runQuery', () => {
    it('resolves the dev env, POSTs to /run/:env with empty options, returns the result', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      auth.authedFetch
        .mockResolvedValueOnce(savedQuery())
        .mockResolvedValueOnce(mockResponse({ status: 200, json: { status: 'ok', data: [{ id: 1 }] } }));
      const r = await client.runQuery({ queryId: 'q1', versionId: 'ver1' });
      const [path, init] = auth.authedFetch.mock.calls[1];
      expect(path).toBe('/api/data-queries/q1/versions/ver1/run/env-dev');
      expect(init.method).toBe('POST');
      expect(JSON.parse(init.body)).toEqual({ resolvedOptions: {}, options: {} });
      expect(r).toEqual({ status: 'ok', data: [{ id: 1 }] });
    });

    it('invokes one datasource metadata method with explicit narrow args', async () => {
      const client = createClient(auth, config);
      await primeDatasourceIdentities(auth, client);
      auth.authedFetch.mockResolvedValueOnce(
        mockResponse({ status: 200, json: { status: 'ok', data: [{ value: 'public', label: 'public' }] } })
      );
      const result = await client.invokeDatasourceMethod({
        dataSourceId: 'pg1',
        method: 'listTables',
        environmentId: 'env-dev',
        args: { values: { schema: 'public' }, search: 'tick', limit: 20 },
      });
      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/data-sources/pg1/invoke');
      expect(JSON.parse(init.body)).toEqual({
        method: 'listTables',
        environmentId: 'env-dev',
        args: { values: { schema: 'public' }, search: 'tick', limit: 20 },
      });
      expect(result.status).toBe('ok');
    });
  });

  describe('events: list / update / delete', () => {
    it('lists events filtered by sourceId and projects fields', async () => {
      auth.authedFetch.mockResolvedValueOnce(
        mockResponse({
          status: 200,
          json: [
            { id: 'e1', name: 'n', index: 0, event: { actionId: 'run-query' }, sourceId: 'c-1', target: 'component', appVersionId: 'ver1' },
          ],
        })
      );
      const client = createClient(auth, config);
      const evs = await client.listEvents({ appId: 'app1', versionId: 'ver1', sourceId: 'c-1' });
      expect(auth.authedFetch).toHaveBeenCalledWith('/api/v2/apps/app1/versions/ver1/events?sourceId=c-1');
      expect(evs).toEqual([
        { id: 'e1', name: 'n', index: 0, event: { actionId: 'run-query' }, sourceId: 'c-1', target: 'component' },
      ]);
    });

    it('PUT update sends {event_id, diff:{name,event}} + updateType', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: [] }));
      const client = createClient(auth, config);
      await client.updateEvents({
        appId: 'app1',
        versionId: 'ver1',
        events: [{ eventId: 'e1', name: 'n', event: { actionId: 'show-alert', message: 'hi' } }],
      });
      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/v2/apps/app1/versions/ver1/events');
      expect(init.method).toBe('PUT');
      expect(JSON.parse(init.body)).toEqual({
        updateType: 'update',
        events: [{ event_id: 'e1', diff: { name: 'n', event: { actionId: 'show-alert', message: 'hi' } } }],
      });
    });

    it.each([
      [{ id: 'ver1', branch_id: 'other' }, 'active', /belongs to branch/],
      [{ id: 'ver1', version_type: 'branch' }, undefined, /feature branch/],
      [{ id: 'ver1', isStub: true }, 'active', /placeholder/],
      [{ id: 'ver2', branch_id: 'active' }, 'active', /requested version/],
    ] as const)('refuses an event delete for %j before sending DELETE', async (editingVersion, branch, message) => {
      const appId = 'c1000000-0000-4000-8000-000000000022';
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ json: { editingVersion } }));
      const client = createClient(auth, config);
      await expect(withBranchContext(branch, () =>
        client.deleteEvent({ appId, versionId: 'ver1', eventId: 'e1' })
      )).rejects.toThrow(message);
      expect(auth.authedFetch).toHaveBeenCalledTimes(1);
      expect(auth.authedFetch.mock.calls[0][0]).toBe(`/api/v2/apps/${appId}/versions/ver1?mode=edit`);
    });

    it('refuses a stale or foreign handler id without claiming a deletion', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({
        json: { editing_version: { id: 'ver1' }, events: [{ id: 'other' }] },
      }));
      const client = createClient(auth, config);
      await expect(client.deleteEvent({ appId: 'app1', versionId: 'ver1', eventId: 'e1' })).rejects.toThrow(/event.*e1/i);
      expect(auth.authedFetch).toHaveBeenCalledTimes(1);
    });

    it('DELETEs one event by id on the active branch', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({
        json: { editing_version: { id: 'ver1', branch_id: 'active' }, events: [{ id: 'e1' }] },
      })).mockResolvedValueOnce(mockResponse({ json: {} }));
      const client = createClient(auth, config);
      await withBranchContext('active', () => client.deleteEvent({ appId: 'app1', versionId: 'ver1', eventId: 'e1' }));
      const [path, init] = auth.authedFetch.mock.calls[1];
      expect(path).toBe('/api/v2/apps/app1/versions/ver1/events/e1');
      expect(init.method).toBe('DELETE');
    });
  });

  describe('app settings', () => {
    it('reads settings from the native version endpoint without the app endpoint snake-case corruption', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {
        id: 'app1',
        editing_version: {
          id: 'ver1',
          globalSettings: { appMode: 'dark' },
          pageSettings: {
            properties: {
              hideHeader: true,
              disableMenu: { value: '{{true}}', fxActive: false },
            },
          },
          showViewerNavigation: true,
        },
      } }));
      const client = createClient(auth, config);
      await expect(client.getAppSettings('app1', 'ver1')).resolves.toEqual({
        app_id: 'app1', version_id: 'ver1',
        global_settings: { appMode: 'dark' },
        page_settings: {
          properties: {
            hideHeader: true,
            disableMenu: { value: '{{true}}', fxActive: false },
          },
        },
      });
      expect(auth.authedFetch).toHaveBeenCalledWith('/api/v2/apps/app1/versions/ver1');
    });

    it('rejects a response for a different editing version', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {
        id: 'app1', editing_version: { id: 'ver2' },
      } }));
      const client = createClient(auth, config);
      await expect(client.getAppSettings('app1', 'ver1')).rejects.toThrow(/not the current editing version/i);
    });

    it('updates global and page settings through one exact version PUT', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: {} }));
      const client = createClient(auth, config);
      await client.updateAppSettings({
        appId: 'app1', versionId: 'ver1',
        globalSettings: { appMode: 'auto' },
        pageSettings: { properties: { hideHeader: true } },
      });
      const [path, init] = auth.authedFetch.mock.calls[0];
      expect(path).toBe('/api/v2/apps/app1/versions/ver1');
      expect(init.method).toBe('PUT');
      expect(JSON.parse(init.body)).toEqual({
        globalSettings: { appMode: 'auto' },
        pageSettings: { properties: { hideHeader: true } },
      });
    });

    it('lists themes from the workspace theme endpoint', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 200, json: [
        { id: 'theme1', name: 'ToolJet', definition: {} },
      ] }));
      const themes = await createClient(auth, config).listAppThemes();
      expect(auth.authedFetch).toHaveBeenCalledWith('/api/themes');
      expect(themes).toEqual([{ id: 'theme1', name: 'ToolJet', definition: {} }]);
    });
  });

  describe('workspace users', () => {
    it('lists the PAT workspace users with the requested filters', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({
        status: 200,
        json: { users: [], meta: { total_pages: 1, total_count: 0, current_page: 3 } },
      }));

      await createClient(auth, config).listWorkspaceUsers({ page: 3, searchText: 'sam', status: 'active' });

      expect(auth.authedFetch).toHaveBeenCalledWith('/api/organization-users?page=3&searchText=sam&status=active');
    });

    it('archives the exact organization-user id', async () => {
      auth.authedFetch.mockResolvedValueOnce(mockResponse({ status: 201 }));
      const client = createClient(auth, config);
      await client.setWorkspaceUserArchived('org-user-1', true);

      expect(auth.authedFetch).toHaveBeenNthCalledWith(1, '/api/organization-users/org-user-1/archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
    });
  });
});
