import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addProfileTool } from '../src/tools/addProfile.js';
import { editProfileTool } from '../src/tools/editProfile.js';
import { runForm, setBrowserOpenerForTests, type FormSpec } from '../src/profiles/form.js';
import { createProfileSession } from '../src/profiles/session.js';
import { loadStore, updateStore } from '../src/profiles/store.js';

const GOOD = 'tj_pat_good_token';
const NEW = 'tj_pat_new_token';
let backend: Server;
let api: string;

// A stand-in ToolJet that accepts two tokens, so no test ever sends one to a real server.
beforeAll(async () => {
  backend = createServer((req, res) => {
    const auth = req.headers.authorization;
    if (req.url === '/api/personal-access-tokens/session' && (auth === `Bearer ${GOOD}` || auth === `Bearer ${NEW}`)) {
      res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify({ authToken: 'jwt', organizationId: 'w', organizationSlug: 'acme' }));
    } else res.writeHead(401).end('{}');
  });
  await new Promise<void>((resolve) => backend.listen(0, '127.0.0.1', resolve));
  api = `http://127.0.0.1:${(backend.address() as AddressInfo).port}`;
});
afterAll(() => backend.close());

const ENV_KEYS = ['TOOLJET_MCP_HOME', 'TOOLJET_PAT', 'TOOLJET_SESSION_TOKEN', 'TOOLJET_PROFILE', 'TOOLJET_CREDENTIALS_FILE', 'SSH_CONNECTION', 'SSH_TTY', 'DISPLAY'];
let dir: string;
let opened: string[];

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  dir = mkdtempSync(join(tmpdir(), 'tj-form-'));
  process.env.TOOLJET_MCP_HOME = join(dir, 'home');
  process.env.TOOLJET_CREDENTIALS_FILE = join(dir, 'tooljet-login.json');
  process.env.DISPLAY = ':0';
  opened = [];
  setBrowserOpenerForTests(async (url) => {
    opened.push(url);
    return true;
  });
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  for (const key of ENV_KEYS) delete process.env[key];
});

const pageUrl = async (count = 1) => {
  for (let i = 0; i < 400 && opened.length < count; i++) await new Promise((resolve) => setTimeout(resolve, 5));
  return opened[count - 1]!;
};
const post = (url: string, action: string, body: object = {}) =>
  fetch(`${url}/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((res) => res.json());
const fields = (over: object = {}) => ({ profileName: 'staging', cloud: false, url: api, uiUrl: '', token: GOOD, ...over });
const result = (r: { content: Array<{ text: string }> }) => JSON.parse(r.content[0]!.text);

describe('add_profile', () => {
  it('opens one form, keeps it open on mistakes, and frees the agent the moment it saves', async () => {
    const call = addProfileTool().handler({ name: 'staging' });
    const url = await pageUrl();
    const page = await fetch(url);
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
    const html = await page.text();
    expect(html).toContain('value="staging"');
    expect(html).toContain('type="password" value=""');
    expect(await post(url, 'submit', fields({ token: 'tj_pat_wrong' }))).toMatchObject({ field: 'token', error: expect.stringMatching(/rejected/) });
    expect(await post(url, 'submit', fields({ url: '' }))).toMatchObject({ field: 'url' });
    expect(await post(url, 'submit', fields({ profileName: 'bad name' }))).toMatchObject({ field: 'profileName' });
    expect(await post(url, 'submit', fields({ uiUrl: 'https://ui.example.com' }))).toMatchObject({ done: true, title: 'Profile added', rows: expect.arrayContaining([['Profile', 'staging'], ['Workspace', 'acme'], ['New chats', 'Start on this profile']]) });
    expect(result(await call)).toMatchObject({ saved: 'staging', host: 'ui.example.com', workspace: 'acme', new_chats_start_on_it: true });
    expect(loadStore().profiles.staging).toMatchObject({ url: 'https://ui.example.com', apiUrl: api, pat: GOOD });
    await expect(fetch(url)).rejects.toThrow();
  });

  it('refuses a name that is taken', async () => {
    updateStore((store) => Object.assign(store, { active: 'staging', profiles: { staging: { url: api, pat: GOOD } } }));
    const call = addProfileTool().handler({ name: 'staging' });
    const url = await pageUrl();
    expect(await (await fetch(url)).text()).toContain('value="workspace-1"');
    expect(await post(url, 'submit', fields())).toMatchObject({ field: 'profileName', error: expect.stringMatching(/already a profile/) });
    await post(url, 'cancel');
    expect(result(await call)).toMatchObject({ saved: false });
  });

  it('cancel, or closing the tab, saves nothing and frees the agent at once', async () => {
    const call = addProfileTool().handler({});
    await post(await pageUrl(), 'cancel');
    expect(result(await call)).toMatchObject({ saved: false, message: expect.stringMatching(/cancelled/) });
    expect(loadStore().profiles).toEqual({});
  });

  it('without a browser it points to the terminal and opens nothing', async () => {
    process.env.SSH_CONNECTION = '10.0.0.1 22 10.0.0.2 22';
    const over = await addProfileTool().handler({});
    expect(over.isError).toBe(true);
    expect(over.content[0]!.text).toMatch(/in a terminal: tj/);
    expect(opened).toEqual([]);
    delete process.env.SSH_CONNECTION;
    setBrowserOpenerForTests(async () => false);
    expect((await addProfileTool().handler({})).isError).toBe(true);
  });
});

describe('edit_profile', () => {
  beforeEach(() => {
    updateStore((store) => Object.assign(store, { active: 'staging', profiles: { staging: { url: api, pat: GOOD } } }));
  });

  it('fills in the saved server, warns about other agents, keeps the token when left empty, and moves this chat over', async () => {
    const session = createProfileSession();
    const call = editProfileTool(session).handler({ name: 'staging' });
    const url = await pageUrl();
    const html = await (await fetch(url)).text();
    expect(html).toContain('every AI agent on this computer');
    expect(html).toContain(`value="${api}"`);
    expect(html).not.toContain('id="profileName"');
    expect(html).toContain(`type="password" value="${GOOD}"`);
    expect(await post(url, 'submit', fields({ profileName: 'renamed', uiUrl: 'https://ui.example.com', token: '' }))).toMatchObject({ done: true, title: 'Profile updated', rows: expect.arrayContaining([['Token', 'Unchanged']]) });
    expect(result(await call)).toMatchObject({ updated: 'staging', this_chat_uses_new_details: true });
    expect(loadStore().profiles).toEqual({ staging: expect.objectContaining({ url: 'https://ui.example.com', apiUrl: api, pat: GOOD }) });
  });

  it('replaces the token only after ToolJet accepts the new one', async () => {
    const call = editProfileTool(createProfileSession()).handler({ name: 'staging' });
    const url = await pageUrl();
    expect(await post(url, 'submit', fields({ token: 'tj_pat_wrong' }))).toMatchObject({ field: 'token' });
    expect(loadStore().profiles.staging!.pat).toBe(GOOD);
    expect(await post(url, 'submit', fields({ token: NEW }))).toMatchObject({ done: true });
    await call;
    expect(loadStore().profiles.staging!.pat).toBe(NEW);
  });

  it('refuses a server that is not saved', async () => {
    const over = await editProfileTool(createProfileSession()).handler({ name: 'ghost' });
    expect(over.isError).toBe(true);
    expect(opened).toEqual([]);
  });
});

describe('the one-time page', () => {
  const spec: FormSpec = { title: 'T', intro: 'I', button: 'Add', name: 'n', nameEditable: true, cloud: true, url: '', uiUrl: '', token: '', tokenPlaceholder: '' };
  const never = async () => ({ error: 'no' });
  const status = (url: URL, path: string, host: string) =>
    new Promise<number>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: url.port, path, headers: { host } }, (res) => {
        res.resume();
        resolve(res.statusCode!);
      });
      req.on('error', reject);
      req.end();
    });

  it('answers only its own tab: another path, another host name, or a post that is not JSON', async () => {
    const form = runForm(spec, never);
    const url = new URL(await pageUrl());
    expect(await status(url, url.pathname, url.host)).toBe(200);
    expect(await status(url, '/other', url.host)).toBe(404);
    expect(await status(url, url.pathname, `rebound.example:${url.port}`)).toBe(403);
    expect((await fetch(`${url.href}/submit`, { method: 'POST', body: '{}' })).status).toBe(404);
    await post(url.href, 'cancel');
    expect(await form).toEqual({ status: 'cancelled' });
  });

  it('ends after the page leaves for good, but survives a reload or Back', async () => {
    const form = runForm(spec, never, undefined, 80);
    const url = await pageUrl();
    await post(url, 'left');
    expect((await fetch(url)).status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect((await fetch(url)).status).toBe(200);
    await post(url, 'left');
    expect(await form).toEqual({ status: 'cancelled' });
  });

  it('expires, and a newer form closes an open one', async () => {
    expect(await runForm(spec, never, 30)).toEqual({ status: 'expired' });
    const first = runForm(spec, never);
    await pageUrl(2);
    const second = runForm(spec, never);
    expect(await first).toEqual({ status: 'replaced' });
    await post(await pageUrl(3), 'cancel');
    expect(await second).toEqual({ status: 'cancelled' });
  });
});
