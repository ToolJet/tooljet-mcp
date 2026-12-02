import { configFromProfile, hasEnvCredential, loadConfig, type Config } from '../config.js';
import { cliHint } from './paths.js';
import { hostOf, hostOfUrl, loadStore } from './store.js';

/** Profile name, or 'environment' / 'tooljet-login' when no profile was used. */
export interface Scope {
  name: string;
  host: string;
}

export function resolveProfile(name: string): { config: Config; scope: Scope } {
  const store = loadStore();
  const profile = store.profiles[name];
  if (!profile) {
    const known = Object.keys(store.profiles);
    throw new Error(
      known.length
        ? `No saved ToolJet profile named "${name}". Saved profiles: ${known.join(', ')}.`
        : `No saved ToolJet profile named "${name}" — none are saved yet. Run: tj`
    );
  }
  if (!profile.pat) throw new Error(`Profile "${name}" lost its saved token. Remove it and add it again: tj auth remove ${name}, then tj auth add`);
  return { config: configFromProfile(profile), scope: { name, host: hostOf(profile) } };
}

/** Start-up order: environment token → the TOOLJET_PROFILE pin → saved default → the `tooljet auth login` sign-in. */
export function resolveStartup(pin?: string): { config: Config; scope: Scope } {
  if (hasEnvCredential()) {
    const config = loadConfig();
    return { config, scope: { name: 'environment', host: hostOfUrl(config.appUrl) } };
  }
  if (pin) return resolveProfile(pin);
  const store = loadStore();
  if (store.active) return resolveProfile(store.active);
  const signedIn = cliLogin();
  if (signedIn) return { config: signedIn, scope: { name: 'tooljet-login', host: hostOfUrl(signedIn.appUrl) } };
  throw new Error(
    Object.keys(store.profiles).length
      ? 'No ToolJet server is the default yet. Ask this chat to use one of the saved servers, or run: tj auth switch'
      : `No ToolJet server is set up yet. Ask this chat to add one, or run in a terminal: ${cliHint()}`
  );
}

/** Without an env token, loadConfig succeeds only through the `tooljet auth login` sign-in. */
function cliLogin(): Config | undefined {
  try {
    return loadConfig();
  } catch {
    return undefined;
  }
}
