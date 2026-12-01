# Profiles and the `tj` CLI

How the tooljet-mcp server finds its credentials, and the `tj` command that manages them.
The server owns its credentials; agents only know how to launch it. When this document and the
code disagree, trust the code — each rule below names its file.

```text
tj (terminal), add_profile (chat) ──writes──▶ ~/.tooljet-mcp/profiles.json   names, addresses, token ids
                                              ~/.tooljet-mcp/tokens.json     the tokens, by id (0600)
                                                      ▲ read at start, and on use_profile
agent ──launches──▶ tooljet-mcp ──────────────────────┘   one process per chat
```

## 1. Why profiles exist

- A process reads its environment once, so switching servers meant editing an agent's config and restarting it.
- Every chat on the machine was forced onto the same server.
- Plugin hosts can pass an unset `${TOOLJET_PAT}` through as literal text, so the server got that string as its token. `env()` in `src/config.ts` now treats it as unset.
- Codex never expands `${PLUGIN_ROOT}` ([openai/codex#22842](https://github.com/openai/codex/issues/22842)), so the server never started there. Codex's `.mcp.json` now launches the bundle by a relative path with `cwd: "."` and passes the `TOOLJET_*` variables through `env_vars`; `mcp.json` keeps `${PLUGIN_ROOT}`, which the Agent Plugins hosts (VS Code, Copilot) are required to expand.

## 2. Behavior contract

| Rule | Where |
|---|---|
| Start-up order: environment token → `TOOLJET_PROFILE` (pins, no switching) → the agent's own default → the shared default → the `tooljet auth login` sign-in, never copied into profiles → none (still starts; tools answer with the setup command). | `src/profiles/resolve.ts` |
| A chat keeps its server. `tj auth switch` only affects new chats. A chat moves only through `use_profile`, which never writes the file. | `src/profiles/session.ts` |
| A switch replaces the whole client behind a proxy, dropping its token and cached ids. | `src/switchableClient.ts` |
| Every login (start-up, the agent's own default, `use_profile`) also resets Code mode's login and reloads the workspace's component packs; a slower read for an earlier login never wins. | `src/server.ts` |
| A `plan_token` is refused after a switch, without being consumed. | `src/appPlanStore.ts` |
| Every result names its server in `_meta.tooljet_profile`. | `src/tools/index.ts` |
| Tokens never appear in tool input, output, errors or telemetry, and are never accepted in argv. | clipboard or `--pat-stdin` |
| Only text shaped like a ToolJet token (`tj_pat_…`) is taken off the clipboard and sent anywhere; afterwards the clipboard is emptied if it still holds it. Over SSH there is no clipboard. | `src/profiles/clipboard.ts` |
| `add_profile` needs an app that shows MCP forms. The person types the name and URL there, never the agent: checking a token sends it to that URL. | `src/tools/addProfile.ts` |
| `use_profile` and `add_profile` are marked destructive so clients ask first, and are used only on the person's own request. | `src/tools/useProfile.ts` |

## 3. The file

```json
{
  "version": "0.x.x",
  "active": "cloud",
  "agentDefaults": { "codex": "staging" },
  "profiles": {
    "cloud": { "token": "3f2c9a1e-5b7d-4c21-9e0a-6d8f1b2c3a4e" },
    "staging": { "url": "https://tooljet.your-company.com", "token": "9a1d77b0-2e4f-4b8c-a1d3-5c6e7f809a1b" }
  }
}
```

- A profile holds the same three details as the `.env` setup, and nothing else:

  | Profile field | `.env` variable | Needed |
  |---|---|---|
  | `url` | `TOOLJET_DEPLOYMENT_URL` | where you open ToolJet; also used for the API. None means ToolJet Cloud |
  | `token` | `TOOLJET_PAT` | always — the id of the file holding the token; the token decides the workspace |
  | `apiUrl` | `TOOLJET_URL` | only when the API is at a different address than `url` |
- The tokens live in one file, `~/.tooljet-mcp/tokens.json` (0600), refused like `profiles.json` when other users could read it. Each is stored under a UUID-shaped id made from the token, so the same token is stored once. Saves take a short lock (`profiles.json.lock`), so two agents saving at once never lose a token.
- Removing a profile, or replacing its token, drops the token from `tokens.json` once no profile names it.
- The Cloud address is one constant, `CLOUD_URL` in `src/profiles/store.ts`; a Cloud profile stores no `url`, so a new address needs no file changes.
- Adding a server, in `tj auth add` or through `add_profile` in a chat: the name, then "ToolJet Cloud?" (yes needs no URL), then the person copies a token in ToolJet and presses Enter or Accept. The token is checked with ToolJet before it is saved.
- `active` is what new chats start on. `agentDefaults` overrides it per agent, so Codex's default never moves Claude.
- The server learns the agent from the `TOOLJET_AGENT` label `tj` writes into an entry, else from the MCP client's name in the handshake (`src/profiles/agentId.ts`). The switch happens before the first tool call.
- An environment token or a `TOOLJET_PROFILE` pin is never overridden.
- `version` is written by the tool: the newest tooljet-mcp that has saved the file. It only moves up, so an older plugin in another agent never lowers it.
- Format changes only add fields. Unknown fields are kept on save, so an older version never deletes a newer one's data.

## 4. Existing setups keep working

| Case | What happens |
|---|---|
| Server started with `TOOLJET_PAT` in its environment | Still wins. Start-up writes nothing; once that token has logged in, it is kept as a profile named after the server (`cloud`, `local`, `staging`…) — only if that server is not saved yet, so a renewed token never adds a copy. |
| `tj agents connect` finds a token in an agent's config | Saved as a profile first, then the token is removed from that config. |
| That profile is not the shared default | It becomes that agent's own default, so the agent starts where it always did and can still switch. |
| `profiles.json` still holds tokens inline | They move into `tokens.json` the first time this version reads it (unless `TOOLJET_MCP_NO_AUTO_SETUP=1`). |
| Signed in with `tooljet auth login` (the official ToolJet CLI) | Used when no default is saved, and never copied into profiles. |

The first profile saved becomes the shared default; later ones never take it over.

## 5. Code layout

| Path | Job |
|---|---|
| `src/profiles/` | store, start-up resolution, scope, login check, per-chat session |
| `src/tools/listProfiles.ts`, `useProfile.ts`, `addProfile.ts` | the profile tools (stdio only) |
| `src/setup.ts` | the fixed copy, the `tj` command, first-start setup (used by the server and by `tj`) |
| `src/cli/` | `tj`: commands, guided menu, UI |
| `src/cli/agents/` | one adapter per agent: detect, status, connect, disconnect |
| `skills/use-tj/` | skill that lets an agent find, install and run `tj`; never handles a token |

`node bundle/index.js <cli|auth|agents|install|doctor|help|version>` runs the CLI; anything else starts the server. The CLI is a separate file in `bundle/`, loaded only then: its prompt library needs Node 20.12, the server does not. `scripts/build-plugin.mjs` fails the build if a file the server loads at start-up imports it.

## 6. CLI conventions

- Enter acts on the highlighted row. No checkbox lists, and nothing is pre-selected, so nothing changes unless it is picked.
- A menu erases itself when left. Only results stay on screen.
- `tj` runs on the alternate screen: closing it restores the terminal, leaving one summary line per change — and nothing at all when nothing changed.
- Anything a person copies (a command, a config entry) prints with no border or gutter.
- No quizzes. "My agent is not listed" shows the two steps; it does not ask which format the agent uses.
- Instructions are the same for every user: placeholder paths (`/path/to/…`), plain `node`. They never use this machine's folders, user name or Node path, and never guess whether the repo is already cloned. Only the OS changes the text (`C:/path/to` on Windows, how to find a path, the Windows note on slashes in JSON).

## 7. Fixed home and automatic setup

On its first start the server copies `bundle/` and `data/` to `~/.tooljet-mcp/` and writes the `tj` command (`~/.local/bin/tj`), so adding the MCP is the whole install. Agent configs point at the fixed copy, so they survive plugin updates.

- Silent and best effort: it never blocks start-up, never prints, and never replaces another program called `tj`.
- The copy is refreshed when a newer version starts. `tj install` does the same by hand.
- `TOOLJET_MCP_NO_AUTO_SETUP=1` turns off everything a server start may write: this setup, and keeping an env token as a profile.
- `TOOLJET_MCP_HOME` moves the home, and skips the `tj` command unless `TOOLJET_MCP_BIN_DIR` is set too.

`tj uninstall` undoes it: it removes the `tj` command, the copy, and the ToolJet entry from connected agents, after showing what it will touch. Saved servers are kept unless you also confirm deleting them (or pass `--profiles`) — they are shared, so deleting removes them for **all** coding agents. Remove the plugin from your agents first, or its next chat installs everything again; `tj uninstall` warns when it sees the plugin still connected. Scripts: `tj uninstall --yes [--profiles]`.

## 8. Agent connections

| Agent | How it is connected |
|---|---|
| Claude Code, Codex | their own `mcp add` command; their files are only read, because they rewrite them while running |
| Antigravity, Cursor, VS Code, Claude Desktop, Gemini CLI, Windsurf, Kiro | edit of one JSON file: backup (`.tj.bak`), atomic write, files with comments refused |
| anything else | by hand: clone the repo, then add one entry that runs `bundle/index.js`. `tj agents snippet` prints both steps, the same for everyone, and changes nothing. |

Connecting replaces the whole entry, which also removes a token left in an old `env` or `headers` block.
