import { z } from 'zod';
import { profileFromForm, profileRows, saveProfile } from '../profiles/add.js';
import { NOT_SAVED, runForm } from '../profiles/form.js';
import { cliHint } from '../profiles/paths.js';
import { assertProfileName, hostOfUrl, loadStore, nextName } from '../profiles/store.js';
import { ok, fail, type ToolDef } from './types.js';

export function addProfileTool(): ToolDef {
  return {
    name: 'add_profile',
    title: 'Add ToolJet Profile',
    /** Destructive so clients ask first: it saves a token on this machine. */
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description:
      'Save a new ToolJet profile (a ToolJet address and an access token) on this machine when the person asks to add one. ' +
      'Opens a short form in their browser and returns as soon as they add it or cancel. The token never passes through ' +
      'this conversation: never ask for it. If the call times out, check list_profiles before asking again. This ' +
      'conversation stays on its current profile; call use_profile to move it.',
    inputSchema: {
      name: z.string().optional().describe('A suggested profile name; the person can change it in the form.'),
    },
    async handler(args: { name?: string }) {
      try {
        const taken = Object.keys(loadStore().profiles);
        const wanted = args.name?.trim();
        const outcome = await runForm(
          {
            title: 'Add a ToolJet profile',
            intro: 'A profile is your ToolJet address and an access token. The token goes straight to the ToolJet MCP on this computer, never into the chat.',
            button: 'Add',
            name: wanted && !taken.includes(wanted) ? wanted : nextName('workspace', taken),
            nameEditable: true,
            cloud: true,
            url: '',
            uiUrl: '',
            token: '',
            tokenPlaceholder: 'tj_pat_…',
          },
          async (fields) => {
            const name = fields.profileName;
            try {
              assertProfileName(name);
            } catch (err) {
              return { error: (err as Error).message, field: 'profileName' };
            }
            if (loadStore().profiles[name]) return { error: `"${name}" is already a profile. Pick another name.`, field: 'profileName' };
            const checked = await profileFromForm(fields);
            if ('error' in checked) return checked;
            const becameDefault = saveProfile(name, checked.profile);
            const host = hostOfUrl(checked.profile.url);
            const workspace = checked.workspaceSlug;
            return {
              title: 'Profile added',
              lead: `“${name}” is saved on this computer.`,
              rows: [...profileRows(name, checked.profile, workspace), ['New chats', becameDefault ? 'Start on this profile' : `Still start on “${loadStore().active}”`]],
              note: 'Back in your chat, the agent carries on.',
              value: { saved: name, host, ...(workspace ? { workspace } : {}), new_chats_start_on_it: becameDefault },
            };
          }
        );
        if (outcome.status === 'saved') {
          return ok({ ...outcome.value, next: 'This conversation is still on its current profile. To work on the new one here, call use_profile with its name.' });
        }
        if (outcome.status === 'no-browser') return fail(new Error(`${NOT_SAVED['no-browser']} Add the profile in a terminal: ${cliHint()}`));
        return ok({ saved: false, message: NOT_SAVED[outcome.status] });
      } catch (err) {
        return fail(err);
      }
    },
  };
}
