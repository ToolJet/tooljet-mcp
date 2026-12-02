import { homedir } from 'node:os';
import { join } from 'node:path';

/** Holds the profiles and the installed server; overridable for tests and containers. */
export function homeDir(): string {
  const override = process.env.TOOLJET_MCP_HOME?.trim();
  return override ? override : join(homedir(), '.tooljet-mcp');
}

export const profilesPath = (): string => join(homeDir(), 'profiles.json');
/** The fixed copy every agent launches (setup.ts). */
export const installedBundlePath = (): string => join(homeDir(), 'bundle', 'index.js');

/** `tj` may not be on PATH, so the hint also gives the full command. */
export const cliHint = (): string => `tj   (if your terminal cannot find it: node "${installedBundlePath()}" cli)`;
