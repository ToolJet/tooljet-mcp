import type { ProfileSession } from '../profiles/session.js';
import { cliHint } from '../profiles/paths.js';
import { ok, fail, type ToolDef } from './types.js';

export function listProfilesTool(session: ProfileSession): ToolDef {
  return {
    name: 'list_profiles',
    title: 'List ToolJet Profiles',
    // One local file; never returns a token.
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    description:
      'List the ToolJet servers saved on this machine: [{ name, host, active_on_disk, used_by_this_chat }]. ' +
      '`used_by_this_chat` is the server every other tool in this conversation acts on; `active_on_disk` is what a NEW ' +
      'conversation in this agent starts on. Tokens are never returned. If none are saved, offer add_profile or the ' +
      'terminal command in `setup_command`.',
    inputSchema: {},
    async handler() {
      try {
        const profiles = session.list();
        return ok(profiles.length ? { profiles } : { profiles, setup_command: cliHint() });
      } catch (err) {
        return fail(err);
      }
    },
  };
}
