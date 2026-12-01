import { createHash } from 'node:crypto';
import { chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homeDir, profilesPath } from './paths.js';

/** Cloud profiles are saved without a url, so a new Cloud address is a one-line change. */
export const CLOUD_URL = 'https://app.tooljet.ai';

/** Token-only: the server cannot log in with a password. */
export interface Profile {
  /** Also the API origin unless `apiUrl` is set. */
  url: string;
  apiUrl?: string;
  /** In memory only (on disk it lives in tokens.json); empty when missing there. */
  pat: string;
  token?: string;
  [extra: string]: unknown;
}

export interface ProfileStore {
  /** What NEW chats start on. Open chats never follow it. */
  active: string;
  /** Per-agent override of `active`, keyed by agent id. */
  agentDefaults: Record<string, string>;
  profiles: Record<string, Profile>;
  [extra: string]: unknown;
}

const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function assertProfileName(name: string): void {
  if (!NAME_PATTERN.test(name)) {
    throw new Error(
      `"${name}" is not a usable profile name. Use letters, digits, dot, dash or underscore, starting with a letter or digit.`
    );
  }
}

/** http stays allowed, for localhost installs. */
export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('A ToolJet URL is required.');
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error(`"${raw}" is not a valid URL.`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('A ToolJet URL must start with https:// or http://.');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('A ToolJet URL must not carry credentials, a query, or a fragment.');
  }
  const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
  return parsed.origin + path;
}

/** A pasted workspace URL and a SUB_PATH install look alike, so try the URL as given, then its origin. */
export function urlCandidates(raw: string): string[] {
  const url = normalizeUrl(raw);
  const origin = new URL(url).origin;
  return url === origin ? [url] : [url, origin];
}

const isPosix = process.platform !== 'win32';

/** The store holds live tokens; on Windows the private user profile protects it instead. */
function assertPrivate(path: string): void {
  if (!isPosix) return;
  if (lstatSync(path).isSymbolicLink()) {
    throw new Error(`${path} is a symbolic link. Refusing to read tokens through it — replace it with a real file.`);
  }
  const mode = statSync(path).mode & 0o777;
  if (mode & 0o077) {
    throw new Error(`${path} is readable by other users (mode ${mode.toString(8)}). Run: chmod 600 "${path}" — then try again.`);
  }
}

const TOKEN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const tokensPath = (): string => join(homeDir(), 'tokens.json');

/** UUID-shaped and made from the token, so the same token is stored once. */
function tokenId(pat: string): string {
  const hash = createHash('sha256').update(pat).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
}

function writePrivate(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  if (isPosix) chmodSync(dirname(path), 0o700);
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  if (isPosix) chmodSync(tmp, 0o600);
  renameSync(tmp, path);
}

function readTokens(): Record<string, string> {
  const path = tokensPath();
  if (!existsSync(path)) return {};
  assertPrivate(path);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error(`${path} is not valid JSON. Fix or delete it, then add the servers again with: tj auth add`);
  }
  const entries = raw && typeof raw === 'object' ? Object.entries(raw) : [];
  return Object.fromEntries(entries.filter(([id, pat]) => TOKEN_ID.test(id) && typeof pat === 'string' && pat));
}

const pause = new Int32Array(new SharedArrayBuffer(4));

/** One store change at a time across processes; a crashed one's lock is taken over after 10 s. */
function withStoreLock<T>(work: () => T): T {
  const lock = `${profilesPath()}.lock`;
  mkdirSync(dirname(lock), { recursive: true, mode: 0o700 });
  for (;;) {
    try {
      closeSync(openSync(lock, 'wx', 0o600));
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      try {
        // shortcut: two processes taking over the same crashed lock in one instant can both go ahead; make it atomic if that shows up.
        if (Date.now() - statSync(lock).mtimeMs > 10_000) rmSync(lock, { force: true });
      } catch {
        // Released in the meantime: try again.
      }
      Atomics.wait(pause, 0, 0, 50);
    }
  }
  try {
    return work();
  } finally {
    rmSync(lock, { force: true });
  }
}

function emptyStore(): ProfileStore {
  return { active: '', agentDefaults: {}, profiles: {} };
}

/** Validate what we know; keep what we do not, so an older version never deletes a newer one's fields. */
function sanitize(input: unknown, tokens: Record<string, string>): ProfileStore {
  if (!input || typeof input !== 'object') return emptyStore();
  const raw = input as Record<string, unknown>;
  const store: ProfileStore = { ...raw, ...emptyStore() };
  if (raw.profiles && typeof raw.profiles === 'object') {
    for (const [name, value] of Object.entries(raw.profiles as Record<string, unknown>)) {
      if (!NAME_PATTERN.test(name) || !value || typeof value !== 'object') continue;
      const p = value as Record<string, unknown>;
      // Only an id of our own shape may index tokens, so never '__proto__'.
      if (typeof p.token !== 'string' || !TOKEN_ID.test(p.token)) continue;
      try {
        const url = typeof p.url === 'string' && p.url.trim() ? normalizeUrl(p.url) : CLOUD_URL;
        const profile: Profile = { ...p, url, pat: tokens[p.token] ?? '' };
        if (typeof p.apiUrl === 'string' && p.apiUrl.trim()) profile.apiUrl = normalizeUrl(p.apiUrl);
        else delete profile.apiUrl;
        store.profiles[name] = profile;
      } catch {
        // Skip a bad entry rather than lose every other profile.
      }
    }
  }
  if (typeof raw.active === 'string' && store.profiles[raw.active]) store.active = raw.active;
  if (raw.agentDefaults && typeof raw.agentDefaults === 'object') {
    for (const [agent, name] of Object.entries(raw.agentDefaults as Record<string, unknown>)) {
      if (typeof name === 'string' && store.profiles[name]) store.agentDefaults[agent] = name;
    }
  }
  return store;
}

export function defaultFor(store: ProfileStore, agent?: string): string {
  return (agent && store.agentDefaults[agent]) || store.active;
}

export function loadStore(): ProfileStore {
  const path = profilesPath();
  if (!existsSync(path)) return emptyStore();
  assertPrivate(path);
  const text = readFileSync(path, 'utf8');
  if (!text.trim()) return emptyStore();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${path} is not valid JSON. Fix or delete it, then run: tj`);
  }
  return sanitize(parsed, readTokens());
}

/** Read, change and write under the lock, so two processes never overwrite each other's change. */
export function updateStore<T>(change: (store: ProfileStore) => T): T {
  return withStoreLock(() => {
    const store = loadStore();
    const result = change(store);
    writeStore(store);
    return result;
  });
}

/** New tokens are written before profiles.json names them, and dropped once nothing names them. */
function writeStore(store: ProfileStore): void {
  const tokens = readTokens();
  const { active, agentDefaults, profiles, ...extra } = store;
  const saved: Record<string, Record<string, unknown>> = {};
  let added = false;
  for (const [name, { url, pat, token, ...rest }] of Object.entries(profiles)) {
    const value = pat.trim();
    const id = value ? tokenId(value) : token;
    if (value && tokens[id!] !== value) {
      tokens[id!] = value;
      added = true;
    }
    saved[name] = { ...(url === CLOUD_URL && !rest.apiUrl ? {} : { url }), ...rest, token: id };
  }
  if (added) writePrivate(tokensPath(), tokens);
  writePrivate(profilesPath(), { active, agentDefaults, profiles: saved, ...extra });
  const named = new Set(Object.values(saved).map((p) => p.token));
  const unused = Object.keys(tokens).filter((id) => !named.has(id));
  if (unused.length) {
    for (const id of unused) delete tokens[id];
    writePrivate(tokensPath(), tokens);
  }
}

export function nextName(base: string, taken: string[], first = 1): string {
  for (let i = first; ; i++) if (!taken.includes(`${base}-${i}`)) return `${base}-${i}`;
}

const CLOUD_HOST = /^app\.tooljet\.(ai|com)$/;

/** Name a profile after its server: cloud, local, or the first host label; on a clash add the workspace, else a number. */
export function suggestName(rawUrl: string, taken: string[], workspaceSlug?: string): string {
  const clean = (text: string) => text.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 40);
  let base = 'tooljet';
  try {
    const host = new URL(normalizeUrl(rawUrl)).hostname;
    base = CLOUD_HOST.test(host) ? 'cloud' : host === 'localhost' || /^[\d.]+$/.test(host) ? 'local' : clean(host.split('.')[0]);
  } catch {}
  if (!NAME_PATTERN.test(base)) base = 'tooljet';
  if (!taken.includes(base)) return base;
  const named = workspaceSlug ? `${base}-${clean(workspaceSlug)}` : '';
  if (NAME_PATTERN.test(named) && !taken.includes(named)) return named;
  return nextName(base, taken, 2);
}

export interface Credential {
  url: string;
  apiUrl?: string;
  pat: string;
  /** Names the profile when the server's own name is taken. */
  workspaceSlug?: string;
}

/** Keep a credential found in an old setup as a profile; an identical one is reused. Returns its name. */
export function importCredential(cred: Credential): string {
  return updateStore((store) => {
    const url = normalizeUrl(cred.url);
    const apiUrl = cred.apiUrl && normalizeUrl(cred.apiUrl) !== url ? normalizeUrl(cred.apiUrl) : undefined;
    const same = Object.entries(store.profiles).find(([, p]) => p.url === url && p.pat === cred.pat);
    if (same) return same[0];
    const name = suggestName(url, Object.keys(store.profiles), cred.workspaceSlug);
    store.profiles[name] = { url, ...(apiUrl ? { apiUrl } : {}), pat: cred.pat };
    if (!store.active) store.active = name;
    return name;
  });
}

export function hasServer(rawUrl: string): boolean {
  const url = normalizeUrl(rawUrl);
  return Object.values(loadStore().profiles).some((p) => p.url === url);
}

export function hostOfUrl(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export const hostOf = (profile: Profile): string => hostOfUrl(profile.url);
