import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ElicitRequestSchema, type ElicitResult } from '@modelcontextprotocol/sdk/types.js';
import { execFileSync } from 'node:child_process';
import { addProfileTool } from '../src/tools/addProfile.js';
import { CLOUD_URL, loadStore, tokensPath } from '../src/profiles/store.js';
import { readClipboard } from '../src/profiles/clipboard.js';

vi.mock('node:child_process', async (importOriginal) => ({ ...(await importOriginal<typeof import('node:child_process')>()), execFileSync: vi.fn() }));

const ENV_KEYS = ['TOOLJET_MCP_HOME', 'TOOLJET_MCP_NO_AUTO_SETUP', 'SSH_CONNECTION', 'SSH_TTY', 'DISPLAY', 'WAYLAND_DISPLAY'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
let dir: string;
/** What the fake clipboard holds; undefined = no clipboard tool works. */
let clip: string | undefined;
let clears = 0;
let logins: string[];

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  dir = mkdtempSync(join(tmpdir(), 'tj-add-'));
  process.env.TOOLJET_MCP_HOME = join(dir, 'home');
  process.env.DISPLAY = ':0'; // Linux runners: offer xclip
  clip = '';
  clears = 0;
  logins = [];
  // A clear passes stdin (empty); a read does not.
  vi.mocked(execFileSync).mockImplementation(((_file: string, _args: string[], opts?: { input?: string }) => {
    if (clip === undefined) throw new Error('no clipboard tool');
    if (opts && 'input' in opts) {
      clears++;
      clip = '';
      return '';
    }
    return clip;
  }) as never);
  login(201);
});

afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
  for (const key of ENV_KEYS) if (savedEnv[key] === undefined) delete process.env[key]; else process.env[key] = savedEnv[key];
});

function login(status: number) {
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    logins.push(String(input));
    return { ok: status < 300, status, json: async () => ({ organizationSlug: 'devrel' }), text: async () => '' };
  }));
}

/** A chat whose app answers each form from `answers` in turn. */
async function chat(forms: boolean, answers: ElicitResult[] = []) {
  const server = new McpServer({ name: 'test', version: '1' });
  const tool = addProfileTool(server);
  server.registerTool(tool.name, { title: tool.title, description: tool.description, inputSchema: tool.inputSchema, annotations: tool.annotations }, tool.handler);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const client = new Client({ name: 'app', version: '1' }, { capabilities: forms ? { elicitation: {} } : {} });
  if (forms) {
    client.setRequestHandler(ElicitRequestSchema, async () => {
      const answer = answers.shift() ?? { action: 'cancel' as const };
      // The person copies the token while the second form is open.
      if (answer.action === 'accept' && !answer.content) clip = copyOnAccept;
      return answer;
    });
  }
  await client.connect(a);
  const result = await client.callTool({ name: 'add_profile', arguments: {} });
  return { text: (result.content as Array<{ text: string }>)[0]!.text, isError: Boolean(result.isError) };
}
let copyOnAccept = 'tj_pat_fresh';

const cloudForm: ElicitResult = { action: 'accept', content: { name: 'work', cloud: true } };
const copied: ElicitResult = { action: 'accept' };

describe('add_profile', () => {
  it('saves a Cloud profile from the forms and the clipboard, never echoing the token, then clears the clipboard', async () => {
    copyOnAccept = 'tj_pat_fresh';
    const reply = await chat(true, [cloudForm, copied]);
    expect(reply.isError).toBe(false);
    expect(JSON.parse(reply.text)).toMatchObject({ saved: 'work', host: 'app.tooljet.ai', workspace: 'devrel' });
    expect(reply.text).not.toContain('tj_pat');
    expect(logins[0]).toContain(CLOUD_URL);
    const saved = JSON.parse(readFileSync(join(dir, 'home', 'profiles.json'), 'utf8')).profiles.work;
    expect(saved).toEqual({ token: expect.any(String) });
    expect(JSON.parse(readFileSync(tokensPath(), 'utf8'))[saved.token]).toBe('tj_pat_fresh');
    expect(clears).toBe(1);
  });

  it('checks a self-hosted token at the URL the person typed', async () => {
    copyOnAccept = 'tj_pat_fresh';
    const reply = await chat(true, [{ action: 'accept', content: { name: 'acme', cloud: false, url: 'https://tooljet.acme.com' } }, copied]);
    expect(reply.isError).toBe(false);
    expect(logins[0]).toContain('https://tooljet.acme.com');
    expect(loadStore().profiles.acme).toMatchObject({ url: 'https://tooljet.acme.com', pat: 'tj_pat_fresh' });
  });

  it('sends nothing anywhere when the clipboard holds something other than a ToolJet token', async () => {
    copyOnAccept = 'my-bank-password';
    const reply = await chat(true, [cloudForm, copied]);
    expect(reply).toMatchObject({ isError: true, text: expect.stringMatching(/No ToolJet token/) });
    expect(logins).toEqual([]);
    expect(loadStore().profiles).toEqual({});
  });

  it('never saves a token ToolJet rejects, and still clears it', async () => {
    login(401);
    copyOnAccept = 'tj_pat_dead';
    const reply = await chat(true, [cloudForm, copied]);
    expect(reply).toMatchObject({ isError: true, text: expect.stringMatching(/Not saved: Token rejected/) });
    expect(loadStore().profiles).toEqual({});
    expect(clears).toBe(1);
  });

  it('saves nothing when the person declines, and refuses a name that is taken', async () => {
    expect(JSON.parse((await chat(true, [{ action: 'decline' }])).text)).toEqual({ saved: false, message: 'Nothing saved.' });
    copyOnAccept = 'tj_pat_fresh';
    await chat(true, [cloudForm, copied]);
    expect((await chat(true, [cloudForm])).text).toMatch(/"work" already exists/);
  });

  it('sends the person to the terminal when the app cannot show forms or there is no clipboard', async () => {
    expect((await chat(false)).text).toMatch(/cannot show forms.*tj/);
    clip = undefined;
    expect((await chat(true, [cloudForm])).text).toMatch(/no clipboard/);
    expect(loadStore().profiles).toEqual({});
  });
});

describe('the clipboard helper', () => {
  it('reports no clipboard over SSH, where it would read the remote machine', () => {
    clip = 'tj_pat_x';
    process.env.SSH_CONNECTION = '10.0.0.1 22 10.0.0.2 22';
    expect(readClipboard()).toBeUndefined();
  });
});
