import { z } from 'zod';
import { profileFromForm, profileRows } from '../profiles/add.js';
import { NOT_SAVED, runForm } from '../profiles/form.js';
import { cliHint } from '../profiles/paths.js';
import type { ProfileSession } from '../profiles/session.js';
import { CLOUD_URL, hostOfUrl, loadStore, updateStore } from '../profiles/store.js';
import { ok, fail, type ToolDef } from './types.js';

export function editProfileTool(session: ProfileSession): ToolDef {
  return {
    name: 'edit_profile',
    title: 'Edit ToolJet Profile',
    /** Destructive so clients ask first: it changes a saved server for every agent on this machine. */
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description:
      "Change a saved ToolJet profile's address or token when the person asks. Opens a short form in their browser, filled " +
      "in with the profile's current details (the name cannot change; an empty token keeps the current one), and returns as " +
      'soon as they save or cancel. The change applies to every agent on this machine that uses this profile. Never ask for ' +
      'the token in the conversation. If the call times out, check with the person before asking again.',
    inputSchema: {
      name: z.string().describe('Exact profile name from list_profiles.'),
    },
    async handler(args: { name: string }) {
      try {
        const name = args.name;
        const current = loadStore().profiles[name];
        if (!current) throw new Error(`No saved ToolJet profile named "${name}". Call list_profiles for the names.`);
        const cloud = current.url === CLOUD_URL && !current.apiUrl;
        const outcome = await runForm(
          {
            title: `Edit profile “${name}”`,
            intro: 'Change its ToolJet address or access token. The token goes straight to the ToolJet MCP on this computer, never into the chat.',
            warning: `Changes apply to every AI agent on this computer that uses the “${name}” profile. Chats already open on it keep the old details until they switch to it again.`,
            button: 'Save',
            name,
            nameEditable: false,
            cloud,
            url: cloud ? '' : current.apiUrl ?? current.url,
            uiUrl: current.apiUrl ? current.url : '',
            token: current.pat,
            tokenPlaceholder: 'Leave empty to keep the current token',
          },
          async (fields) => {
            const checked = await profileFromForm(fields, current.pat);
            if ('error' in checked) return checked;
            const found = updateStore((store) => {
              const old = store.profiles[name];
              if (!old) return false;
              // Keep fields a newer version added; the address and token are replaced whole.
              const { apiUrl: _replaced, ...kept } = old;
              store.profiles[name] = { ...kept, ...checked.profile };
              return true;
            });
            if (!found) return { error: `The “${name}” profile was removed meanwhile. Close this tab and add it again.` };
            let reloaded = false;
            if (session.current()?.name === name) {
              session.use(name);
              reloaded = true;
            }
            const host = hostOfUrl(checked.profile.url);
            const workspace = checked.workspaceSlug;
            const replaced = Boolean(fields.token) && fields.token !== current.pat;
            return {
              title: 'Profile updated',
              lead: `“${name}” now uses these details for every AI agent on this computer.`,
              rows: [...profileRows(name, checked.profile, workspace), ['Token', replaced ? 'Replaced' : 'Unchanged']],
              note: reloaded
                ? 'This chat already uses them. Chats open elsewhere keep the old details until they switch to it again.'
                : 'Chats already open on it keep the old details until they switch to it again.',
              value: { updated: name, host, ...(workspace ? { workspace } : {}), this_chat_uses_new_details: reloaded },
            };
          }
        );
        if (outcome.status === 'saved') {
          return ok({
            ...outcome.value,
            note: 'Saved for every agent on this machine. Other chats already open on this profile keep the old details until they switch to it again.',
          });
        }
        if (outcome.status === 'no-browser') {
          return fail(new Error(`${NOT_SAVED['no-browser']} Change it in a terminal with tj auth set ${name} url <URL>, or tj auth add ${name} for a new token: ${cliHint()}`));
        }
        return ok({ saved: false, message: NOT_SAVED[outcome.status] });
      } catch (err) {
        return fail(err);
      }
    },
  };
}
