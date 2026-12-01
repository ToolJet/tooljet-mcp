import { createAuth, type Auth, type PatLogin } from '../auth.js';
import { env, hasEnvCredential, type Config } from '../config.js';
import { startupWritesAllowed } from '../setup.js';
import { createClient, type ToolJetClient } from '../tooljetClient.js';
import { defaultFor, hasServer, hostOf, importCredential, loadStore } from './store.js';
import { identifyAgent } from './agentId.js';
import { resolveProfile, resolveStartup, type Scope } from './resolve.js';

export const PROFILE_PIN_VAR = 'TOOLJET_PROFILE';

export interface ProfileSession {
  list(): { name: string; host: string; active_on_disk: boolean; used_by_this_chat: boolean }[];
  use(name: string): Scope;
  /** Called once the client has introduced itself: move to that agent's own default, if it has one. */
  onClient(clientName?: string): void;
  current(): Scope | undefined;
  /** Why this chat has no server yet. */
  reason(): string;
}

export interface Login {
  config: Config;
  auth: Auth;
  client: ToolJetClient;
}

/** Saves an env token as a profile after its first successful login, and only for an unsaved server, so a renewed token never adds cloud-2. */
function keepAsProfile(config: Config): (login: PatLogin) => void {
  let done = false;
  return (login) => {
    if (done || !config.pat || !startupWritesAllowed()) return;
    done = true;
    try {
      if (!hasServer(config.appUrl)) importCredential({ url: config.appUrl, apiUrl: config.apiUrl, pat: config.pat, ...login });
    } catch {
      // A convenience only; the chat works without it.
    }
  };
}

/** One chat's server; `onLogin` runs for every login, so per-login state follows it. */
export function createProfileSession(onLogin: (login: Login) => void = () => {}): ProfileSession {
  // An env token or a pin decides the server, even when it fails to resolve; an agent's own default overrides neither.
  const fromEnv = hasEnvCredential();
  const pin = fromEnv ? undefined : env(PROFILE_PIN_VAR);
  let overridable = !fromEnv && !pin;
  let agent: string | undefined;
  let scope: Scope | undefined;
  let inUse: Config | undefined;
  let reason = '';

  const enter = (config: Config, next: Scope, keep?: (login: PatLogin) => void): Scope => {
    const auth = createAuth(config, fetch, keep);
    onLogin({ config, auth, client: createClient(auth, config) });
    inUse = config;
    scope = next;
    return next;
  };

  try {
    const start = resolveStartup(pin);
    enter(start.config, start.scope, fromEnv ? keepAsProfile(start.config) : undefined);
  } catch (err) {
    reason = err instanceof Error ? err.message : String(err);
    console.error(`tooljet-mcp: ${reason}`);
  }

  return {
    current: () => scope,
    reason: () => reason,
    list() {
      const store = loadStore();
      const startsOn = defaultFor(store, agent);
      return Object.entries(store.profiles).map(([name, profile]) => ({
        name,
        host: hostOf(profile),
        active_on_disk: name === startsOn,
        // By credential, not name: a chat started from an env token is on that token's profile too.
        used_by_this_chat: profile.pat === inUse?.pat && (profile.apiUrl ?? profile.url) === inUse?.apiUrl,
      }));
    },
    onClient(clientName) {
      agent = identifyAgent(clientName);
      if (!agent || !overridable) return;
      overridable = false;
      try {
        const own = loadStore().agentDefaults[agent];
        if (own && own !== scope?.name) this.use(own);
      } catch {
        // Stay where it started.
      }
    },
    use(name) {
      if (pin && name !== pin) {
        throw new Error(
          `This chat is pinned to "${pin}" by ${PROFILE_PIN_VAR} and cannot switch. Remove that variable from this project's MCP config to allow switching.`
        );
      }
      const { config, scope: next } = resolveProfile(name);
      return enter(config, next);
    },
  };
}
