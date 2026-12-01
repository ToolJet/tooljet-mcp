import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ElicitRequestFormParams } from '@modelcontextprotocol/sdk/types.js';
import { saveProfile, settleUrl } from '../profiles/add.js';
import { clearClipboard, readClipboard, tokenOnClipboard } from '../profiles/clipboard.js';
import { cliHint } from '../profiles/paths.js';
import { CLOUD_URL, assertProfileName, hostOfUrl, loadStore, nextName, normalizeUrl } from '../profiles/store.js';
import { ok, fail, type ToolDef } from './types.js';

/** Creating and copying a token takes a person longer than a request's default 60 seconds. */
const FORM_TIMEOUT_MS = 600_000;

const NOTHING_SAVED = { saved: false, message: 'Nothing saved.' };

async function ask(server: McpServer, params: ElicitRequestFormParams): Promise<Record<string, unknown> | undefined> {
  let answer;
  try {
    answer = await server.server.elicitInput(params, { timeout: FORM_TIMEOUT_MS });
  } catch (err) {
    throw new Error(`The form did not work (${err instanceof Error ? err.message : String(err)}). Add the server in a terminal: ${cliHint()}`);
  }
  return answer.action === 'accept' ? answer.content ?? {} : undefined;
}

export function addProfileTool(server: McpServer): ToolDef {
  return {
    name: 'add_profile',
    title: 'Add ToolJet Profile',
    /** Destructive so clients ask first: it saves a token on this machine. */
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    description:
      'Save a new ToolJet server on this machine when the person asks to add one. They fill in forms in their app (a ' +
      'name, Cloud or a self-hosted URL), then copy a token in ToolJet, which is read from their clipboard. Never ask for ' +
      'the token, and never read the clipboard or the saved tokens yourself.',
    inputSchema: {
      name: z.string().optional().describe('A suggested profile name; the person can change it in the form.'),
    },
    async handler(args: { name?: string }) {
      try {
        if (!server.server.getClientCapabilities()?.elicitation) {
          return fail(new Error(`This app cannot show forms, so add the server in a terminal: ${cliHint()}`));
        }
        const taken = Object.keys(loadStore().profiles);
        const wanted = args.name?.trim();
        const suggested = wanted && !taken.includes(wanted) ? wanted : nextName('workspace', taken);

        // The URL comes from the person, never the agent: checking the token sends it there.
        const answers = await ask(server, {
          message: 'Add a ToolJet server to this machine.',
          requestedSchema: {
            type: 'object',
            properties: {
              name: { type: 'string', title: 'Profile name', description: 'Letters, digits, dot, dash or underscore.', default: suggested },
              cloud: { type: 'boolean', title: 'ToolJet Cloud (app.tooljet.ai)', default: true },
              url: { type: 'string', title: 'Self-hosted URL', description: 'Only when this is not ToolJet Cloud.' },
            },
            required: ['name', 'cloud'],
          },
        });
        if (!answers) return ok(NOTHING_SAVED);
        const name = String(answers.name ?? '').trim();
        assertProfileName(name);
        if (loadStore().profiles[name]) {
          throw new Error(`"${name}" already exists. Pick another name, or replace it in a terminal: tj auth add ${name}`);
        }
        const typed = String(answers.url ?? '').trim();
        const url = answers.cloud === false ? normalizeUrl(typed) : CLOUD_URL;
        // The Cloud box starts ticked, so a typed self-hosted URL beside it is refused rather than guessed.
        const isCloud = () => { try { return normalizeUrl(typed) === CLOUD_URL; } catch { return false; } };
        if (answers.cloud !== false && typed && !isCloud()) throw new Error('Cloud was ticked and a self-hosted URL was typed. Ask again and untick Cloud, or leave the URL empty.');

        if (readClipboard() === undefined) {
          throw new Error(`The machine running this server has no clipboard it can read. Add the server in a terminal: ${cliHint()}`);
        }
        // A second step, so copying the URL for the first form cannot replace the token on the clipboard.
        const copied = await ask(server, {
          message: 'Copy your token in ToolJet (Settings → Access tokens), then Accept. It is read from your clipboard and never shown to the agent.',
          requestedSchema: { type: 'object', properties: {} },
        });
        if (!copied) return ok(NOTHING_SAVED);
        const pat = tokenOnClipboard();
        if (!pat) throw new Error('No ToolJet token was on the clipboard, so nothing was saved. Copy the token in ToolJet, then ask again.');

        const settled = await settleUrl(url, pat);
        clearClipboard(pat);
        if (!settled.ok) throw new Error(`Not saved: ${settled.message}`);
        const becameDefault = saveProfile(name, settled.profile);
        return ok({
          saved: name,
          host: hostOfUrl(settled.profile.url),
          ...(settled.workspaceSlug ? { workspace: settled.workspaceSlug } : {}),
          new_chats_start_on_it: becameDefault,
          next: 'This conversation is still on its current server. To work on the new one here, call use_profile with its name.',
        });
      } catch (err) {
        return fail(err);
      }
    },
  };
}
