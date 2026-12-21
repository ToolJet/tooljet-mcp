// Shared by `tj auth add` and the profile tools, so nothing here may load the CLI's prompt library.
import { checkLogin, type LoginCheck } from './checkLogin.js';
import { TOKEN_SHAPE } from './clipboard.js';
import type { FormFields } from './form.js';
import { CLOUD_URL, assertProfileName, normalizeUrl, updateStore, urlCandidates, type Profile } from './store.js';

const shown = (url: string) => url.replace(/^https?:\/\//, '');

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

/** A separate UI address becomes the profile's url; the address the token was checked at stays as the API. */
export function withUiAddress(profile: Profile, uiUrl: string): Profile {
  return uiUrl && uiUrl !== profile.url ? { url: uiUrl, apiUrl: profile.url, pat: profile.pat } : profile;
}

/** Check the form's address and token with ToolJet; an empty token keeps `currentPat`. */
export async function profileFromForm(
  fields: FormFields,
  currentPat = ''
): Promise<{ error: string; field: keyof FormFields } | { profile: Profile; workspaceSlug?: string }> {
  let url = CLOUD_URL;
  let uiUrl = '';
  try {
    if (!fields.cloud) url = normalizeUrl(fields.url);
  } catch (err) {
    return { error: (err as Error).message, field: 'url' };
  }
  try {
    if (!fields.cloud && fields.uiUrl) uiUrl = normalizeUrl(fields.uiUrl);
  } catch (err) {
    return { error: (err as Error).message, field: 'uiUrl' };
  }
  const pat = fields.token || currentPat;
  if (!TOKEN_SHAPE.test(pat)) {
    return { error: pat ? 'That is not a ToolJet access token; they start with tj_pat_.' : 'Paste the access token from ToolJet.', field: 'token' };
  }
  const settled = await settleUrl(url, pat);
  if (!settled.ok) return { error: settled.message, field: settled.message.startsWith('Token') ? 'token' : 'url' };
  return { profile: withUiAddress(settled.profile, uiUrl), workspaceSlug: settled.workspaceSlug };
}

/** The summary rows that describe a saved profile. */
export function profileRows(name: string, profile: Profile, workspace?: string): Array<[string, string]> {
  const cloud = profile.url === CLOUD_URL && !profile.apiUrl;
  const rows: Array<[string, string]> = [['Profile', name], ['ToolJet', cloud ? `${shown(profile.url)} (Cloud)` : shown(profile.url)]];
  if (profile.apiUrl) rows.push(['API address', shown(profile.apiUrl)]);
  if (workspace) rows.push(['Workspace', workspace]);
  return rows;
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
