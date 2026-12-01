// Shared by `tj auth add` and the add_profile tool, so nothing here may load the CLI's prompt library.
import { checkLogin } from './checkLogin.js';
import { loadStore, normalizeUrl, saveStore, urlCandidates, type Profile } from './store.js';

export interface Settled {
  profile: Profile;
  ok: boolean;
  /** Actionable, and never contains the token. */
  message: string;
  workspaceSlug?: string;
}

/** Try the URL as typed, then its origin. */
export async function settleUrl(raw: string, pat: string): Promise<Settled> {
  let last: Settled = { profile: { url: normalizeUrl(raw), pat }, message: '', ok: false };
  for (const url of urlCandidates(raw)) {
    const profile: Profile = { url, pat };
    last = { profile, ...(await checkLogin(profile)) };
    if (last.ok) return last;
  }
  return last;
}

/** True when it also became the default (the first profile always does). */
export function saveProfile(name: string, profile: Profile): boolean {
  const store = loadStore();
  store.profiles[name] = profile;
  const becameActive = !store.active;
  if (becameActive) store.active = name;
  saveStore(store);
  return becameActive;
}
