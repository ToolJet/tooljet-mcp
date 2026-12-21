import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { homeDir, installedBundlePath } from './profiles/paths.js';
import type { Launch } from './cli/agents/shared.js';
import { TOOLJET_MCP_VERSION } from './runtimeFreshness.js';

const versionPath = (): string => join(homeDir(), 'bundle', 'version');

export const REPO_URL = 'https://github.com/ToolJet/tooljet-mcp.git';

const SHIM_MARKER = 'tooljet-mcp shim';

/** The bundle this process is running from (…/bundle/index.js), or undefined under `tsx`/dist. */
export function runningBundle(): string | undefined {
  try {
    const self = realpathSync(process.argv[1] ?? '');
    return /[\\/]bundle[\\/]index\.js$/.test(self) && existsSync(resolve(dirname(self), '..', 'data')) ? self : undefined;
  } catch {
    return undefined;
  }
}

export function shimPath(): string {
  const dir = process.env.TOOLJET_MCP_BIN_DIR?.trim();
  if (dir) return join(dir, process.platform === 'win32' ? 'tj.cmd' : 'tj');
  return process.platform === 'win32'
    ? join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'tooljet-mcp', 'bin', 'tj.cmd')
    : join(homedir(), '.local', 'bin', 'tj');
}

export function shimOnPath(): boolean {
  const dir = dirname(shimPath());
  return (process.env.PATH ?? '').split(delimiter).some((p) => p && resolve(p) === resolve(dir));
}

export type ShimState = 'ours' | 'foreign' | 'absent';

export function shimState(): ShimState {
  const path = shimPath();
  if (!existsSync(path)) return 'absent';
  try {
    return readFileSync(path, 'utf8').includes(SHIM_MARKER) ? 'ours' : 'foreign';
  } catch {
    return 'foreign';
  }
}

/** Copy then rename, so a server starting right now never reads half a file. */
function copyFile(from: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
  cpSync(from, `${to}.${process.pid}.tmp`);
  renameSync(`${to}.${process.pid}.tmp`, to);
}

/** Plugin paths carry a version, so agent configs point at this fixed copy instead. */
export function installBundle(): { from: string; to: string } {
  const from = runningBundle();
  const to = installedBundlePath();
  if (!from) {
    throw new Error('This command must run from a built bundle (bundle/index.js). From a source checkout run: npm run build:plugin');
  }
  if (resolve(from) === resolve(to)) return { from, to };
  const source = dirname(from);
  const target = dirname(to);
  // Chunks first, each swapped in whole, and the server entry last: a half-done copy still starts the old server.
  for (const name of readdirSync(source)) if (name !== 'index.js') copyFile(join(source, name), join(target, name));
  cpSync(resolve(source, '..', 'data'), join(homeDir(), 'data'), { recursive: true });
  // Node 20 only treats the copy as an ES module when a package.json beside it says so.
  writeFileSync(join(homeDir(), 'package.json'), '{ "type": "module" }\n');
  copyFile(from, to);
  writeFileSync(versionPath(), TOOLJET_MCP_VERSION);
  // shortcut: two newer versions installing in the same instant can mix files; add a lock if that shows up.
  for (const name of readdirSync(target)) {
    if (name !== 'version' && !existsSync(join(source, name))) rmSync(join(target, name), { recursive: true, force: true });
  }
  return { from, to };
}

export function writeShim(): string {
  const path = shimPath();
  mkdirSync(dirname(path), { recursive: true });
  const node = process.execPath;
  const bundle = installedBundlePath();
  // Prefer the terminal's own `node`; fall back to the one that wrote this file.
  if (process.platform === 'win32') {
    // `&& ... ||` would rerun the command with the fallback whenever it fails, so branch on errorlevel.
    writeFileSync(path, `@echo off\r\nrem ${SHIM_MARKER}\r\nwhere node >nul 2>nul\r\nif errorlevel 1 ("${node}" "${bundle}" cli %*) else (node "${bundle}" cli %*)\r\n`);
  } else {
    writeFileSync(path, `#!/bin/sh\n# ${SHIM_MARKER}\nif command -v node >/dev/null 2>&1; then exec node "${bundle}" cli "$@"; fi\nexec "${node}" "${bundle}" cli "$@"\n`);
    chmodSync(path, 0o755);
  }
  return path;
}

export function removeShim(): boolean {
  if (shimState() !== 'ours') return false;
  rmSync(shimPath(), { force: true });
  return true;
}

/** Leaves the saved servers in place. */
export function removeInstalled(): void {
  rmSync(join(homeDir(), 'bundle'), { recursive: true, force: true });
  rmSync(join(homeDir(), 'data'), { recursive: true, force: true });
  rmSync(join(homeDir(), 'package.json'), { force: true });
}

export const removeHome = (): void => rmSync(homeDir(), { recursive: true, force: true });

export function selfCommand(): string {
  if (shimState() === 'ours' && shimOnPath()) return 'tj';
  return `"${process.execPath}" "${runningBundle() ?? installedBundlePath()}" cli`;
}

export const isInstalled = (): boolean => existsSync(installedBundlePath());

export function launch(): Launch {
  return { command: process.execPath, args: [installedBundlePath()] };
}

/** TOOLJET_MCP_NO_AUTO_SETUP turns off every write a server start may make. */
export function startupWritesAllowed(): boolean {
  return !/^(1|true|yes)$/i.test(process.env.TOOLJET_MCP_NO_AUTO_SETUP ?? '');
}

/** Silent, best-effort first-start install of the fixed copy and `tj`, so adding the MCP is the whole install. */
export function autoSetup(): void {
  try {
    if (!startupWritesAllowed()) return;
    // An overridden home means an isolated run; only touch a bin dir that was overridden too.
    if (process.env.TOOLJET_MCP_HOME?.trim() && !process.env.TOOLJET_MCP_BIN_DIR?.trim()) return;
    if (!runningBundle()) return;
    let installed = '';
    try {
      installed = readFileSync(versionPath(), 'utf8').trim();
    } catch {
      // not installed yet
    }
    if (!isInstalled() || TOOLJET_MCP_VERSION.localeCompare(installed, undefined, { numeric: true }) > 0) installBundle();
    if (shimState() === 'absent') writeShim();
  } catch {
    // Setup is a convenience; the server must start regardless.
  }
}
