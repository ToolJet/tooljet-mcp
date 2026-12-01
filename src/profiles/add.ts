// Shared by `tj auth add` and the add_profile tool, so nothing here may load the CLI's prompt library.
import { checkLogin, type LoginCheck } from './checkLogin.js';
import { assertProfileName, updateStore, urlCandidates, type Profile } from './store.js';

export type Settled = LoginCheck & { profile: Profile };

export async function settleUrl(raw: string, pat: string): Promise<Settled> {
  let last!: Settled;
  for (const url of urlCandidates(raw)) {
    const profile: Profile = { url, pat };
    last = { profile, ...(await checkLogin(profile)) };
    if (last.ok) break;
  }
  return last;
}

export function saveProfile(name: string, profile: Profile): boolean {
  assertProfileName(name);
  return updateStore((store) => {
    store.profiles[name] = profile;
    if (store.active) return false;
    store.active = name;
    return true;
  });
}
