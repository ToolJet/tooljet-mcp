import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { addWizard } from '../src/cli/commands.js';
import { CLOUD_URL, loadStore } from '../src/profiles/store.js';

/* `tj auth add` walked with scripted answers: the prompts and the clipboard commands are fakes. */
const s = vi.hoisted(() => ({
  replies: [] as unknown[], asked: [] as string[], copies: [] as string[], problems: [] as string[], results: [] as string[][],
  clip: '' as string | undefined, clears: 0,
}));

vi.mock('node:child_process', async (importOriginal) => ({ ...(await importOriginal<typeof import('node:child_process')>()), execFileSync: vi.fn() }));
vi.mock('../src/cli/ui.js', () => {
  const answer = async (o: { message: string }) => (s.asked.push(o.message), s.replies.shift());
  const plain = (t: string) => t;
  return {
    textSuggest: answer, text: answer, confirm: answer,
    // Each Enter press: the person has copied the next item, then the step checks the clipboard.
    pressEnter: async (o: { validate: () => string | undefined }) => {
      for (const copy of s.copies) {
        s.clip = copy;
        const problem = o.validate();
        if (!problem) return true;
        s.problems.push(problem);
      }
      return Symbol('cancel');
    },
    isCancel: (v: unknown) => typeof v === 'symbol',
    spinner: () => ({ start() {}, stop() {}, error() {} }),
    log: { message() {}, success() {} },
    result: (_ok: boolean, title: string, details: string[] = []) => void s.results.push([title, ...details]),
    dim: plain, bold: plain, good: plain, warn: plain, bad: plain, accent: plain,
  };
});

const KEYS = ['TOOLJET_MCP_HOME', 'SSH_CONNECTION', 'SSH_TTY', 'WAYLAND_DISPLAY', 'DISPLAY'];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
let dir: string;
beforeEach(() => {
  for (const key of KEYS) delete process.env[key];
  dir = mkdtempSync(join(tmpdir(), 'tj-auth-add-'));
  process.env.TOOLJET_MCP_HOME = join(dir, 'home');
  process.env.DISPLAY = ':0';
  Object.assign(s, { replies: [], asked: [], copies: [], problems: [], results: [], clip: '', clears: 0 });
  vi.mocked(execFileSync).mockImplementation(((_file: string, _args: string[], opts?: { input?: string }) => {
    if (s.clip === undefined) throw new Error('no clipboard tool');
    if (opts && 'input' in opts) return void (s.clears++, (s.clip = ''));
    return s.clip;
  }) as never);
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 201, json: async () => ({ organizationSlug: 'devrel' }), text: async () => '' })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
  for (const key of KEYS) if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key];
});

describe('tj auth add', () => {
  it('Cloud: name, y, then copy and Enter — no URL asked, and Enter waits until a token is copied', async () => {
    s.replies = ['work', true];
    s.copies = ['some other text', 'tj_pat_x'];
    expect(await addWizard()).toBe('work');
    expect(s.asked).toEqual(['Name for this server', 'Is this ToolJet Cloud (app.tooljet.ai)?']);
    expect(s.problems).toEqual(['No ToolJet token on your clipboard. Copy it and press Enter again.']);
    expect(loadStore().profiles.work).toMatchObject({ url: CLOUD_URL, pat: 'tj_pat_x' });
    expect(s.clears).toBe(1);
  });

  it('self-hosted: n, then the URL and the optional UI address', async () => {
    s.replies = ['acme', false, 'https://tooljet.acme.com', ''];
    s.copies = ['tj_pat_y'];
    expect(await addWizard()).toBe('acme');
    expect(s.asked.slice(2)).toEqual(['ToolJet URL', 'UI address, if different (optional)']);
    expect(loadStore().profiles.acme).toMatchObject({ url: 'https://tooljet.acme.com', pat: 'tj_pat_y' });
  });

  it('with no clipboard, says how to pipe the token in, and saves nothing', async () => {
    s.replies = ['work', true];
    s.clip = undefined;
    expect(await addWizard()).toBeUndefined();
    expect(s.results[0]!.join(' ')).toMatch(/auth add work --pat-stdin/);
    expect(loadStore().profiles).toEqual({});
  });
});
