# Profiles and the `tj` CLI

How the tooljet-mcp server finds its credentials, and the `tj` command that manages them.
The server owns its credentials; agents only launch it. Each rule names the file that implements it.

```text
tj (terminal), add/edit_profile (chat) ──writes──▶ ~/.tooljet-mcp/profiles.json   names, addresses, token ids
                                              ~/.tooljet-mcp/tokens.json     the tokens, by id (0600)
                                                      ▲ read at start, and on use_profile
agent ──launches──▶ tooljet-mcp ──────────────────────┘   one process per chat
```

## 1. Why profiles exist

- A process reads its environment once, so switching servers meant editing an agent's config and restarting it.
- Every chat on the machine was forced onto the same server.

## 2. Behavior contract

| Rule | Where |
|---|---|
| Start-up order: environment token → `TOOLJET_PROFILE` (pins, no switching) → the agent's own default → the shared default → the `tooljet auth login` sign-in, never copied into profiles → none (still starts; tools answer with the setup command). | `src/profiles/resolve.ts` |
| A chat moves only through `use_profile`, which never writes the file; `tj auth switch` affects only new chats. A pinned chat cannot switch. | `src/profiles/session.ts` |
| Every login (start-up, the agent's own default, `use_profile`) refills the one client the tools hold, resets Code mode's login, drops stored `plan_token`s, and reloads the workspace's component packs; a slower read for an earlier login never wins. | `src/server.ts` |
| A chat with no server can call only the profile tools; the others answer with the setup step. | `src/tools/index.ts` |
| ToolJet's in-product builder, which passes a session token, gets the plain server: no profile tools, no install. | `src/index.ts` |
| Tokens never appear in tool input, output or errors, and are never accepted in argv. | `src/profiles/checkLogin.ts`, `src/cli/commands.ts` |
| In `tj auth add`, only text shaped like a ToolJet token (`tj_pat_…`) is taken off the clipboard and sent anywhere; afterwards the clipboard is emptied if it still holds it. Over SSH there is no clipboard. | `src/profiles/clipboard.ts` |
| `add_profile` and `edit_profile` open a one-time page in the person's browser on this computer: served only on `127.0.0.1` and opened as `localhost`, a random link, one transaction, 10 minutes at most. The person types the address and token there, never the agent, and the tool returns as soon as they add, save or cancel. A tab that is closed ends it 3 minutes later; a reload or Back within that time keeps it. A mistake keeps the form open; an edit never renames and warns that it reaches every agent on the computer. | `src/profiles/form.ts` |
| `use_profile`, `add_profile` and `edit_profile` are marked destructive so clients ask first; their descriptions limit them to the person's own request. | `src/tools/useProfile.ts`, `src/tools/addProfile.ts`, `src/tools/editProfile.ts` |

## 3. The file

```json
{
  "active": "cloud",
  "agentDefaults": { "codex": "staging" },
  "profiles": {
    "cloud": { "token": "11111111-1111-4111-8111-111111111111" },
    "staging": { "url": "https://tooljet.your-company.com", "token": "22222222-2222-4222-8222-222222222222" }
  }
}
```

- A profile holds the same three details as the `.env` setup:

  | Profile field | `.env` variable | Meaning |
  |---|---|---|
  | `url` | `TOOLJET_DEPLOYMENT_URL` | where you open ToolJet; also used for the API. None means ToolJet Cloud |
  | `token` | `TOOLJET_PAT` | always: the token's id in `tokens.json`; the token decides the workspace |
  | `apiUrl` | `TOOLJET_URL` | only when the API is at a different address than `url` |
- The tokens live in one file, `~/.tooljet-mcp/tokens.json` (0600), refused like `profiles.json` when other users could read it. Each is stored under a UUID-shaped id made from the token, so the same token is stored once. Every change reads, edits and writes the files under a short lock (`profiles.json.lock`), so concurrent saves run one at a time.
- Removing a profile, or replacing its token, drops the token from `tokens.json` once no profile names it.
- The Cloud address is one constant, `CLOUD_URL` in `src/profiles/store.ts`; a Cloud profile stores no `url`, so a new address needs no file changes.
- Adding a server in a terminal, `tj auth add`: the name, then "ToolJet Cloud?" (yes needs no URL), then the person copies a token in ToolJet and presses Enter. In a chat, `add_profile` opens the one-time page instead, and `edit_profile` opens it filled in with a saved profile's details (an empty token keeps the current one). Either way the token is checked with ToolJet before it is saved.
- `active` is what new chats start on. `agentDefaults` overrides it per agent, so Codex's default never moves Claude.
- The server learns the agent from the `TOOLJET_AGENT` label `tj` writes into an entry, else from the MCP client's name in the handshake (`src/profiles/agentId.ts`). The switch happens before the first tool call.
- An agent's own default never overrides an environment token or a `TOOLJET_PROFILE` pin.
- Format changes only add fields. Unknown fields are kept on save, so an older version never deletes a newer one's data.

## 4. Existing setups keep working

| Case | What happens |
|---|---|
| Server started with `TOOLJET_PAT` in its environment | Still wins. Start-up saves no profile; once that token has logged in, it is kept as one named after the server (`cloud`, `local`, `staging`…), only if that server is not saved yet, so a renewed token never adds a copy. |
| `tj agents connect` finds a token in an agent's config | Saved as a profile first, then the token is removed from that config; the `.tj.bak` backup beside it still holds it. |
| That profile is not the shared default | It becomes that agent's own default, so the agent starts where it always did and can still switch. |
| Signed in with `tooljet auth login` (the official ToolJet CLI) | Used when no default is saved, and never copied into profiles. |

The first profile saved becomes the shared default; later ones never take it over.

## 5. Code layout

| Path | Job |
|---|---|
| `src/profiles/` | store, start-up resolution, login check, per-chat session |
| `src/tools/listProfiles.ts`, `useProfile.ts`, `addProfile.ts`, `editProfile.ts` | the profile tools (stdio only) |
| `src/setup.ts` | the fixed copy, the `tj` command, first-start setup (used by the server and by `tj`) |
| `src/cli/` | `tj`: commands, guided menu, UI |
| `src/cli/agents/` | one adapter per agent: detect, status, connect, disconnect |
| `skills/use-tj/` | skill that lets an agent find, install and run `tj`; never handles a token |

`node bundle/index.js <cli|auth|agents|install|uninstall|doctor|help|version>` runs the CLI; anything else starts the server. The CLI is a separate file in `bundle/`, loaded only then: its prompt library needs Node 20.12, the server does not. `scripts/build-plugin.mjs` fails the build if a file the server loads at start-up imports `styleText`.

## 6. CLI conventions

- Enter acts on the highlighted row. No checkbox lists, and nothing is pre-selected, so nothing changes unless it is picked.
- A menu erases itself when left. Only results stay on screen.
- The guided menu (`tj` alone) runs on the alternate screen: closing it restores the terminal, leaving one summary line per change — and nothing at all when nothing changed.
- Anything a person copies (a command, a config entry) prints with no border or gutter.
- No quizzes. "My agent is not listed" shows the setup steps without asking which config format the agent uses.
- Manual-setup text is the same for every user: placeholder paths (`/path/to/…`) and plain `node`; never this machine's folders, user name or Node path, and no guess about whether the repo is cloned. Only the OS changes it (`C:/path/to`, how to find a path, the Windows note on JSON slashes).

## 7. Fixed home and automatic setup

On its first start the server copies `bundle/` and `data/` to `~/.tooljet-mcp/` and writes the `tj` command (`~/.local/bin/tj`), so adding the MCP is the whole install. Agent configs point at the fixed copy, so they survive plugin updates.

- Silent and best effort: it never stops the server from starting, never prints, and never replaces another program called `tj`.
- The copy is refreshed when a newer version starts; `node <newer bundle>/index.js cli install` does it by hand.
- `TOOLJET_MCP_NO_AUTO_SETUP=1` turns off every write a server start may make: this setup, and saving an env token as a profile.
- `TOOLJET_MCP_HOME` moves the home; automatic setup then runs only if `TOOLJET_MCP_BIN_DIR` is set too.

`tj uninstall` shows what it will touch, then removes the `tj` command, the copy, and the ToolJet entry from connected agents. Saved servers (`profiles.json` and `tokens.json`) stay unless you confirm or pass `--profiles`; they are shared, so that removes them for **all** coding agents. Remove the plugin from your agents first, or its next chat reinstalls everything (`tj uninstall` warns if it is still connected). Scripts: `tj uninstall --yes [--profiles]`.

## 8. Agent connections

| Agent | How it is connected |
|---|---|
| Claude Code, Codex | their own `mcp add` command, because they rewrite their MCP config while running (Claude Code's `settings.json` is edited only to remove a stored token) |
| VS Code | `code --add-mcp`; if that fails, the JSON-file edit below |
| Antigravity, Cursor, Claude Desktop, Gemini CLI, Windsurf, Kiro | edit of one JSON file: backup (`.tj.bak`), atomic write, files with comments refused |
| anything else | by hand: clone the repo, then add one entry that runs `bundle/index.js`. `tj agents snippet` prints the steps, the same for everyone, and changes nothing. |

Connecting replaces the whole entry, which also removes a token left in an old `env` or `headers` block; a `.tj.bak` backup still holds it.

## 9. Plugin launch

- Plugin hosts can pass an unset `${TOOLJET_PAT}` through as literal text; `env()` in `src/config.ts` treats it as unset.
- Codex never expands `${PLUGIN_ROOT}` ([openai/codex#22842](https://github.com/openai/codex/issues/22842)), so its `.mcp.json` launches the bundle by a relative path with `cwd: "."` and lists the variables it passes in `env_vars`. `mcp.json` keeps `${PLUGIN_ROOT}` for the Agent Plugins hosts (VS Code, Copilot).
