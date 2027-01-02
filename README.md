# tooljet-mcp

An MCP server that lets a coding agent (Codex, Claude Code, …) build and maintain **ToolJet** apps through ToolJet's governed APIs: workspaces, apps/pages, datasource queries, ToolJet DB tables, components, layouts, and lifecycle events. It includes generated component and datasource catalogs so agents use first-party contracts instead of guessing configuration keys.

## Browser OAuth connections

For remote HTTP clients, [OAuth setup](docs/oauth.md) connects through the workspace's ToolJet login and consent flow without copying a PAT. OAuth is Cloud-only in this release and requires the companion ToolJet Cloud backend with `MCP_OAUTH_ENABLED=true` and all five OAuth migrations. Existing local PAT plugins remain supported; the prerequisites below describe that local setup.

## Gemini CLI and Kiro

Build a [Gemini CLI extension](#tooljet-for-gemini-cli) or [Kiro power](#tooljet-for-kiro)
from the same maintained skill, then configure a native Cloud OAuth connection.
Generated packages are ignored build artifacts; local installation does not
establish public gallery availability or successful live OAuth/app editing.

## Prerequisites

### Grok Build Cloud plugin

See [Grok Build setup](docs/grok-build.md) for the separate native HTTP/OAuth package,
workspace selection, validation and reviewer checks. Build it with
`npm run build:grok-plugin`; it reuses the canonical skill and does not ship a PAT or
local MCP runtime. Live Grok OAuth compatibility must be verified before marketplace submission.

### GitHub Copilot

See [Copilot setup](docs/copilot.md) for the shared app-builder skill package and
native Cloud OAuth connection instructions. `npm run build:copilot-plugin` builds
ignored distribution output; no separate skill source is maintained. The package
requires an existing ToolJet MCP connection and is not yet marketplace-listed.

### Cursor and MCP Registry

Cursor users can use the same maintained skill with a native Cloud OAuth connection;
see [Cursor setup](docs/cursor.md). The [official MCP Registry metadata](docs/mcp-registry.md)
is prepared separately. Neither build publishes a marketplace or registry listing.

### Local server

- A ToolJet instance with personal access token support.
- A personal access token for the target ToolJet workspace.
- Node.js 20 or newer.

## Setup

```bash
git clone https://github.com/ToolJet/tooljet-mcp.git
cd tooljet-mcp
cp .env.example .env        # then edit .env with your creds
npm install
npm run build               # compiles to dist/
```

`.env`:
```
TOOLJET_URL=http://localhost:3000        # your ToolJet deployment
TOOLJET_PAT=tj_pat_...                   # Settings -> Access tokens, in the target workspace
# Only needed if the UI is served from a different origin than TOOLJET_URL (defaults to it otherwise):
# TOOLJET_DEPLOYMENT_URL=http://localhost:8082
```

The default MCP profile keeps tool selection compact by exposing batch create tools only; every batch accepts a single item. Older clients can restore the redundant singular aliases with `TOOLJET_INCLUDE_LEGACY_SINGULAR_TOOLS=true`.

## Install as a Codex plugin

This repo is a self-contained **Codex plugin** that registers the bundled MCP server and the
`tooljet-app-builder` skill together. The Codex manifest is `.codex-plugin/plugin.json`, and
`.mcp.json` launches `bundle/index.js` without requiring an install or build on the user's side.

No public listing is needed: `.agents/plugins/marketplace.json` makes the repo its own marketplace.

```bash
codex plugin marketplace add ToolJet/tooljet-mcp --ref main
codex plugin add tooljet-app-builder@tooljet
```

On Codex desktop, run the marketplace command, restart the app, open Plugins, select the ToolJet
source and install **ToolJet App Builder**. In Codex CLI you can also install it from `/plugins`.

Before launching Codex, provide the same credentials used by the standalone MCP server:

```bash
export TOOLJET_DEPLOYMENT_URL="https://your-instance.tooljet.com"
export TOOLJET_PAT="tj_pat_..."
# only needed if the API lives on a different origin than TOOLJET_DEPLOYMENT_URL above:
# export TOOLJET_URL="https://api.your-instance.tooljet.com"
```

The plugin passes these environment variables to the MCP process; it does not store or change the
credential. Node 20 or newer must be available to Codex.

### Manual Codex registration

Codex reads MCP servers from `~/.codex/config.toml`. Add:

```toml
[mcp_servers.tooljet]
command = "node"
args = ["/absolute/path/to/tooljet-mcp/bundle/index.js"]

[mcp_servers.tooljet.env]
TOOLJET_DEPLOYMENT_URL = "https://your-instance.tooljet.com"
TOOLJET_PAT = "tj_pat_..."
# only if the API lives on a different origin than TOOLJET_DEPLOYMENT_URL above:
# TOOLJET_URL = "https://api.your-instance.tooljet.com"
```

Then install the skill so Codex knows how to drive the tools: copy the complete `skill/` directory into your Codex skills directory (or use `npm run sync:skill`). Its compact entry point progressively loads focused references for tables, forms, events, datasources, security, and QA.

Restart Codex; it should expose the ToolJet tools, including `create_app`, `list_datasources`, `get_datasource_query_schema`, `get_component_catalog`, `lint_app_spec`, the batch authoring tools, and `validate_app`.

## Run over Streamable HTTP

Two HTTP shapes, for two different jobs. Both authenticate the same way stdio does; what changes is
where the credential comes from.

**Direct mode** is you running the server and your own agent connecting to it. The shipped bundle
does this, so it needs nothing beyond Node:

```bash
MCP_TRANSPORT=http PORT=8787 TOOLJET_DEPLOYMENT_URL=https://your-instance.tooljet.com TOOLJET_PAT=tj_pat_... \
  node bundle/index.js
```

It binds `127.0.0.1` (override with `MCP_HTTP_HOST`) and serves `http://127.0.0.1:8787/mcp`. The
credential may come from either side:

- `TOOLJET_PAT` in the server's environment, or
- per request from the client, as `Authorization: Bearer <pat>` or `x-tooljet-pat: <pat>`

When `MCP_HTTP_HOST` is not a loopback address, only the per-request credential is accepted: the
process's `TOOLJET_PAT` would otherwise act for anyone who can reach the port.

A per-request token replaces the process one outright rather than merging with it, so one server can
serve several people without any of them inheriting another's identity.

**Gateway mode** is one shared server fronting an instance, called only by ToolJet's AI shim. Set
`MCP_SHARED_TOKEN`: the server then binds `0.0.0.0`, requires that token as `Authorization: Bearer`,
and takes the acting user from `x-tooljet-session` plus `x-tooljet-workspace-id`. It rejects
`x-tooljet-pat` outright: a PAT names its owner and lives for weeks, so honouring one here would
attribute a build to a token holder rather than to the person who asked for it.

There is also `npm run start:http` (`src/http.ts`, port 3001, loopback, `TOOLJET_MCP_HTTP_HOST` /
`TOOLJET_MCP_HTTP_PORT`, plus a `/health` endpoint) for local development. It accepts the same
per-request credentials and, like direct mode, has no bearer gate of its own. It refuses to bind
beyond loopback unless `MCP_OAUTH_ENABLED=true` or `TOOLJET_MCP_HTTP_REQUIRE_IDENTITY=1`; the latter
makes every session bring its own ToolJet credential and never uses the process's.

The local stateful transport binds identity at initialization. Send the same bearer and acting-user
headers on every POST, GET/SSE and DELETE; the session ID alone does not authenticate an authenticated
session. Build-token revocation/expiry ends access. It retains at most 256 sessions, evicts sessions
after 30 idle minutes or six hours total, and sweeps expired/revoked sessions every minute. These
limits are configurable through createHttpMcpServer options. Credential-free local sessions retain
the process-configured identity: keep this development transport on loopback, not a public endpoint.

Build-token minting is an impersonation authority for the trusted ToolJet backend, not an end-user
API. Keep MCP_BUILD_TOKEN_SECRET server-side. TOOLJET_MCP_TOKEN remains a compatibility fallback
for that minting secret; setting either enables the mint/revoke endpoint. Do not give the minting
secret to a sandbox/client; give it only the short-lived build token issued for the intended user.

### Render-audit boundary

verify_page_render uses an optional Playwright 1.48+ installation and Chrome on the MCP host.
It creates a fresh, unauthenticated context: private apps may need manual authenticated browser QA.
It does not load a stored viewer session, publish an app, or treat a sign-in/empty/error page as a pass.
Findings retain kind "unreachable" with a reason distinguishing missing browser, authentication,
network policy, HTTP errors and missing widgets.

The configured ToolJet viewer origin is trusted, including an explicitly configured localhost or
private/self-hosted address. Alternate viewer/API/CDN origins require the operator-controlled
MCP_RENDER_AUDIT_ALLOWED_ORIGINS comma-separated list. A tool argument cannot extend it.
The egress proxy resolves each allowed host name itself, connects to the address it got, and refuses
private, loopback, link-local, metadata and reserved addresses, except for the configured viewer
origin, TOOLJET_URL, origins written as an IP address or localhost, and the operator-controlled
MCP_RENDER_AUDIT_PRIVATE_ORIGINS list (an allowed API or CDN origin on a private network goes there).
All HTTP(S) resources use the same allowlist; HTTP redirects are not followed (configure canonical
URLs), service workers are blocked, and WebSocket dependencies are reported as unverified.
Use a dedicated browser container with infrastructure egress restrictions as defense in depth:
application-level URL checks are not a substitute for network isolation or DNS-rebinding protection.

### App tests

`run_app_tests` runs a Code mode app's `*.test` files in jsdom. Where it runs:

- **Cloud:** in the Code mode build service sandbox (`MCP_CODE_BUILD_WORKER_URL`, `MCP_CODE_BUILD_WORKER_TOKEN`). A hosted HTTP server with no build service refuses unsandboxed runs, and ToolJet cloud sets `MCP_APP_TEST_REQUIRE_SERVICE=1` on the processes it starts. Never set `MCP_APP_TEST_ALLOW_UNSANDBOXED` there.
- **Self-hosted:** locally inside nsjail. The ee images set `MCP_APP_TEST_NSJAIL=/usr/local/bin/nsjail`; nothing needs to be set.
- **Local development:** `MCP_APP_TEST_ALLOW_UNSANDBOXED=1` runs without a sandbox.

| Variable | Default |
|---|---|
| `MCP_APP_TEST_NSJAIL` | unset (images: `/usr/local/bin/nsjail`) |
| `MCP_APP_TEST_ALLOW_UNSANDBOXED` | unset; `1` for local development only |
| `MCP_APP_TEST_TIMEOUT_MS` | `300000` (whole run; the build service's CLI uses `240000`) |
| `MCP_APP_TEST_FILE_TIMEOUT_MS` | `60000` |
| `MCP_APP_TEST_HEAP_MB` | `256` |
| `MCP_APP_TEST_MAX_OUTPUT_BYTES` | `8388608` |
| `MCP_APP_TEST_MAX_LOCAL_RUNS` | `2` per host; more are turned away, not queued |
| `MCP_APP_TEST_MAX_SERVICE_WORKSPACE` / `_GLOBAL` | `3` / `10` build service runs |
| `MCP_APP_TEST_REQUIRE_SERVICE` | set to `1` by ToolJet cloud |
| `MCP_APP_TEST_STORED_CODE` | set to `1` by ToolJet for runs of stored code |
| `MCP_CODE_BUILD_WORKER_TEST_TIMEOUT_MS` | `300000` |
| `MCP_CODE_BUILD_WORKER_TIMEOUT_MS` | `600000` |
| `MCP_CODE_BUILD_WORKER_POLL_MS` | `1500` |
| `MCP_CODE_BUILD_WORKER_MAX_RESPONSE_BYTES` | `67108864` |

## Install as a Copilot / VS Code agent plugin

`plugin.json` and `mcp.json` at the repo root follow the [Agent Plugins 1.0](https://agent-plugins.org)
format, which VS Code, Copilot CLI and the Copilot app share. Install with **Chat: Install Plugin
From Source** (or the Plugins tab of the Agent Customizations editor) and give it this repo's URL.

Skills are discovered from `skills/`, so the same `skills/tooljet-app-builder` that Claude Code loads
is picked up here with no second copy. Set `TOOLJET_DEPLOYMENT_URL` and `TOOLJET_PAT` in the
environment the editor launches from (`TOOLJET_URL` too, only if the API is on a different origin
than `TOOLJET_DEPLOYMENT_URL`); unset or blank values fall back to the server's own defaults, and a
missing token is reported at handshake rather than killing the server.

### Migrating a React app (no CLI on your computer)

The `tooljet-mcp-import-react-app` skill ships in the same packages as `tooljet-app-builder`. It migrates an existing React app into a ToolJet Code mode app using only this MCP connection (the `code_app_*` tools). Ask your agent to "import this React app into ToolJet": it scans the app, reports what migrates, and migrates after you approve.

The machine that runs the MCP server needs the ToolJet CLI (`npm install -g @tooljet/cli`) and the security scanner (`@tooljet/app-scanner`, or `TOOLJET_APP_SCANNER_BIN`): without them `create_app` with `build_mode: "code"`, adding packages and uploading are refused. ToolJet's hosted server has both. Pictures and fonts can't be sent through MCP, and a project over about 1 MB of source or 1,000 files is refused at the upload: for those, use the CLI import skill.

## Skill-only plugin for remote MCP connections

Use `tooljet-app-builder-skills` when ToolJet is already connected through remote
MCP/OAuth. It supplies the same app-builder skill, focused references, and browser audit
helper as the combined plugin. Component contracts come from the connected MCP's
`get_component_catalog` tool; generated offline catalog JSON is excluded. It registers no MCP
server, requests no credentials, and does not start a second PAT connection.

In Claude Code, add the marketplace and install the skill-only entry:

```text
/plugin marketplace add ToolJet/tooljet-mcp
/plugin install tooljet-app-builder-skills@tooljet
```

Connect and authenticate the remote ToolJet MCP server separately. The skill uses
the connection's exposed tool names, so the server does not need to be named
`tooljet`. Use either this package or the combined `tooljet-app-builder` plugin in
a session to avoid loading duplicate guidance. The Codex marketplace also exposes
`tooljet-app-builder-skills` with its own skill-only manifest.

Build the self-contained directory from the repository root:

```bash
npm run build:skill-plugin
claude plugin validate ./plugins/tooljet-app-builder-skills
claude --plugin-dir ./plugins/tooljet-app-builder-skills
```

The command regenerates the skill and references before packaging them in
`plugins/tooljet-app-builder-skills/`. No server bundle, running ToolJet instance,
TypeScript build, or credentials are needed to build it. Generated skill files are committed for installation
from Git; edit `scripts/generate-skill.mjs` or its referenced sources, then rebuild.
Package metadata comes from `scripts/build-skill-plugin.mjs` and `package.json`.

## Install as a Claude Code plugin

The Claude marketplace installs a self-contained **local MCP server + app-builder skill** from the root of `chore/claude-plugin-dist`. It supports self-hosted ToolJet and ToolJet Cloud through a personal access token. Node.js 20 or newer must already be installed; the package has no dependency installation or runtime download.

```text
/plugin marketplace add ToolJet/tooljet-mcp
/plugin install tooljet-app-builder@tooljet
```

**Configure the connection in Claude.** The plugin configuration dialog asks for your deployment URL, optional separate API URL, and a personal access token. The token is a sensitive field stored by Claude. Run `/plugin configure tooljet-app-builder@tooljet` to change these values, then reload the plugin. The local stdio entry uses only those explicit settings; it does not fall back to ambient PAT, session, gateway, or OAuth credentials. See the [Claude package guide](integrations/claude/README.md) for setup and data access.

The local server runs in Claude Code and supported Cowork hosts; claude.ai web chat cannot run it. The separate hosted OAuth integration and skill-only package remain optional alternatives, not dependencies of this plugin.

**Build and validate:**

```bash
npm run build:plugin
npm run build:claude-plugin
node scripts/test-claude-package.mjs
claude plugin validate plugins/tooljet-claude --strict --profile directory
```

The maintained metadata and guide live in `integrations/claude/`. The generated `plugins/tooljet-claude/` folder is ignored by Git. Generation includes the local runtime and its readable dependencies, required catalogs, canonical skill, icon, and license notices. Modules use `.mjs` so the installed package needs neither `package.json` nor a lockfile. Keep all generated files together. The package version is maintained in `integrations/claude/plugin.json` and included in `scripts/bump-version.sh`.

**Publication:** after the complete `MCP tests and packaging` workflow succeeds for a push to `main`, `Publish Claude plugin distribution` downloads that run's tested artifact and publishes its contents at the root of `chore/claude-plugin-dist`. PR runs never publish automatically. Superseded main commits are skipped, and the workflow records both source and distribution commits. To retry a failed publication, rerun the publishing workflow.

**Initial switch:** before merging, the distribution branch can be seeded once from an approved PR's successful CI artifact. Verify the package and record its tested source commit, then switch the existing Claude listing to that branch before merging the PR. This avoids another directory scan of the development root during rollout. After merge, successful main CI maintains the same distribution branch.

**Existing directory listing:** once the branch is published, change only **Tracked branch or tag** to `chore/claude-plugin-dist`. Keep the same repository and existing root plugin path; no new listing is needed. [Claude does not allow this setting to change while a reviewer has the plugin](https://claude.com/docs/plugins/submit#change-the-tracked-branch-or-tag). The development root keeps its existing direct-install manifest and standalone-client files; marketplace and directory installs use the separate distribution.

Bundling removes dependency-install findings, but [local non-shell programs can still require manual review](https://claude.com/docs/plugins/pre-submission-checklist#choices-a-reviewer-always-checks), including at a branch root. Local validation cannot clear Anthropic's existing hold or satisfy organization-verification requirements. The publishing workflow does not edit portal settings or request publication there; subsequent branch updates follow the listing's configured review/publish policy.

`npm run check:claude-package` verifies file-size/count limits, portability, icon and skill references, complete module imports, and explicit sensitive configuration. The extracted-package test starts the local server without installed dependencies, compares every tool schema and resource against the standard MCP runtime, and checks PAT exchange, ambient-credential rejection, and stale-runtime blocking. Standalone clients keep their existing entry point.

`npm run build:plugin` also creates `plugins/tooljet-standalone/` with the standard runtime and existing host manifests. CI tests and uploads this separately for standalone installs. `npm run check:plugin-package` retains repository file-safety checks and enforces each generated package's 512-file limit independently. Claude directory submissions use `plugins/tooljet-claude/` and its dedicated distribution branch.

For skill-only changes, run `npm run generate:skill && npm run build:plugin && npm run build:claude-plugin`; no sibling checkout,
MCP server, Python MCP package, or credentials are needed. Generation uses the pinned grid/widget
snapshot in `data/skill-source-snapshot.json`. Refresh upstream facts explicitly with
`TOOLJET_ROOT=/path/to/ToolJet node scripts/generate-skill.mjs --refresh-source-snapshot`, review the
snapshot diff, then regenerate/package. Generated Markdown identifies its source; edit that source,
not the generated copy. Offline catalogs in both skill packages include full defaults, renderingHints
and defaultChildren and are rebuilt during generation, tests and plugin packaging. CI regenerates
Markdown, checks for drift, runs tests, builds the bundle and probes MCP initialization.

## Demo

In Codex:

> **Build me a tickets dashboard on my ToolJet DB.**

Codex should: `list_datasources` → `create_app` → `lint_app_spec` → `apply_app_phase`, using `add_queries`/`add_components` for later targeted additions. `create_app` returns an editor link for following the build and a viewer link for testing the completed page.

## Tools

| Tool | Purpose |
|---|---|
| `list_workspaces()` / `use_workspace(workspace_id)` | Inspect or switch the active ToolJet workspace; results include its manual datasource-settings URL |
| `manage_app_permissions(...)` | List eligible users/groups and inspect, restrict, or clear page/query/component access; mutations are confirmed and license-gated |
| `list_workspace_folders(search_text?)` | List visible app folders with IDs, names, and accessible app counts; search folder names |
| `list_workspace_apps(page?, search_text?, folder_id?)` | List/search front-end apps with folder memberships; optionally filter by a discovered folder ID |
| `list_workspace_users(...)` | List/search workspace users with pagination and status filtering through PAT auth |
| `list_workspace_groups(...)` | List groups/members; read permission switches and granular rules with `include_permissions:true`; discover selectable resources with `resource_type` |
| `manage_workspace_groups(...)` | Create/rename/delete/duplicate groups, remove members, update permission switches, and create/update/delete granular access; requires confirmation and ToolJet admin permissions |
| `manage_workspace_users(...)` | Invite/update/archive workspace users through PAT auth; mutations require confirmation and remain subject to ToolJet role checks |
| `create_app(name)` | New app + version + Home page → ids, explicit editor/viewer links, and the workspace datasource-settings URL (`app_url` remains an editor alias) |
| `create_app_version(app_id, version_name, version_from_id, version_description?)` | Clone an existing version into a new draft and return its new `version_id` for continued editing |
| `switch_app_version(app_id, version_id)` | Validate an exact app version and return metadata the ToolJet editor can use to select it |
| `release_app(app_id, version_id, confirm:true)` | Publish and promote a specific version to production when needed, make it the live released version, and verify the change by reading the app back |
| `list_datasources(version_id)` | Workspace sources available automatically to new/existing apps, each with a direct settings URL; no per-app linking |
| `get_datasource_query_schema({datasource_id, version_id, operation?, sections?})` | Fetch compact request contracts plus response shape/status when known; also supports kind lookup and batches |
| `inspect_datasource_schema({datasource_id, version_id, method, ...})` | Invoke one plugin-advertised read-only metadata method (schemas/tables/columns/collections) |
| `list_tables()` / `get_table_schema(table_name)` | Inspect ToolJet DB tables, constraints, defaults, and relationships |
| `create_tables(...)` / `add_table_column(...)` | Create one or more ToolJet DB tables or evolve an existing model; the batch preflights dependencies before writes |
| `insert_rows_batch(...)` | Insert-only seed writes for one or several ToolJet DB tables; generated serial keys use the real sequence and conflicts fail loudly |
| `drop_table_column(..., confirm:true)` / `drop_table(..., confirm:true)` | Explicitly confirmed destructive ToolJet DB cleanup |
| `get_component_catalog({type?, types?, sections?, ...})` | Component palette or selective one/batched contracts, including nested `authoringHints` |
| `generate_form_schema({table_name, mode, ...})` | Generate one schema-driven create/edit Form from a ToolJet DB table |
| `lint_app_spec(...)` / `apply_app_phase(...)` / `validate_app(app_id)` | Dry-run a logical phase, apply its one-time plan token, then statically validate persisted state |
| `get_app_summary({app_id, sections?, filters?, *_fields?})` | Selectively inspect actual persisted values |
| `add_pages(...)` / `update_pages(...)` | Add pages, then rename, restyle, reorder, or hide individual non-Home pages; use `update_app_settings.navigation_hidden` for the whole menu |
| `delete_page(..., confirm:true)` | Permanently delete one non-Home/non-group page after checking event and component references |
| `add_queries(...)` | Create one or more datasource queries; use the schema tool for `options`; optional `folder_id` (per query, or one for the batch) saves it in a query folder, and the placement is read back |
| `list_query_folders(version_id, folder_id?)` / `create_query_folders(...)` / `move_queries(...)` | Read the query panel tree (or one folder), add query folders, and move queries into, between, or out of folders or reorder them (planned on a read taken right before the one batch write, then read back) |
| `rename_query_folder(...)` / `delete_query_folder(..., confirm:true)` | Rename a query folder, or delete it while its queries move to the top level (never deleted) |
| `add_components(...)` / `add_component_batches(...)` | Place one page or several independent pages, including atomic parent/child batches and native header/body/footer slots |
| `add_events(...)` / `add_query_lifecycles(...)` | Add arbitrary interactions or expand standard mutation success/failure flows in one batch |
| `update_*` / confirmed `delete_*` / `run_query(...)` | Repair apps in place; require exact-target confirmation for deletion and explicit approval for large/billable reads |

To browse a folder, call `list_workspace_folders({search_text:"Nursery"})`, then pass its returned ID to `list_workspace_apps({folder_id:"<returned-id>",page:1})`. Folder search matches folder names; app search matches app names and can be combined with `folder_id`. Both tools use the current connection's workspace and ToolJet permissions. They list front-end app folders, not workflow or query folders.

Query folders group an app version's queries in the editor's query panel. They need ToolJet 3.20.146-lts or 3.21.23-beta (or a later release); changes also need Enterprise or Cloud. On an older server every query-folder tool answers with that version requirement and changes nothing. Community Edition lists every query at the top level and has no folders, so creating or moving answers with an edition message and naming a folder answers that it was not found; nothing changes. The other query tools behave exactly as before. The editor nests one level (queries in folders), so the tools never put a folder in a folder, but they list and keep a nesting written through the API. Folders the panel does not show (no saved place, or saved inside each other in a loop) are listed as `unplaced_folders`, and queries saved in such a loop as `hidden_queries`. Listing and positions follow the panel's saved (Custom) order, before it sorts by name or type: queries with no saved place first, then the saved top level. Folder names are trimmed. Every folder write reads the version right before writing (pass `app_id` to skip looking the app up) and refuses a released, saved or frozen version, which ToolJet itself refuses only from 4.0.11-lts; on earlier releases a version released in the moment between that read and the write is not caught. A move writes only the positions that change; moving to a set position rewrites that list, so a change another editor makes to the same list in that moment is overwritten (ToolJet has no conditional reorder). A write whose answer fails (a 5xx or a dropped connection) is read back: the result says whether it was saved, or that it may have been.

Each app includes `folders: [{id,name}]`, with an empty array for unfiled apps. The app-list response includes `folder` (the selected folder or `null`), `meta.workspace_folder_count` (all visible app folders), and `meta.folder_app_count` (accessible apps matching the search in the selected folder, or `null` without a folder filter). The ambiguous backend `meta.folder_count` field is omitted from MCP responses; use the explicit counts above. `meta.total_count` remains the workspace-wide count of matching apps even with `folder_id`; use `meta.folder_app_count` for the folder. `meta.total_pages` follows the selected folder when filtered. Folder discovery makes one API request; app listing makes two regardless of the number of apps on the page.

Group management stays within the PAT workspace. `manage_workspace_groups` supports `create`, `rename`, `delete`, `remove_member`, `duplicate`, `update_permissions`, `create_access`, `update_access`, and `delete_access`. Read groups and membership IDs with `list_workspace_groups`; add `group_id` and `include_permissions:true` for permission switches and granular rule IDs. Use `resource_type` (`app`, `module`, `workflow`, or `data_source`) to discover selectable resources.

Permission updates change only supplied switches. New granular rules disable omitted action switches; updates preserve unrelated actions. Enabling `canEdit`/`canView` or `canConfigure`/`canUse` disables its paired switch; both cannot be enabled together. `access.resource_ids` replaces the selected resources, while `access.is_all:true` includes all current and future resources of that type. Duplication requires at least one selected `copy` category. Disabled groups cannot be changed. Synthetic rules supplied by restricted plans are returned with `read_only:true` and a reason, without a writable rule ID. Role-changing updates require explicit `allow_role_change:true` and remain subject to ToolJet's authorization and license checks. Default Admin permissions and default role group names/memberships are protected. Existing `manage_workspace_users` adds members to custom groups.


Workspace theme creation and management are exposed through `manage_theme`; applying a theme to an app remains part
of `update_app_settings`. The definition structure and token-backed styling guidance are documented in
[`docs/theme-api-tool.md`](docs/theme-api-tool.md).

## Resources

Read-only catalog data, for clients that validate or build plans locally and need the same catalog this server
checks plans against. Each is `application/json`: `{ "mcp_version", "catalog_version", "data_version", "data" }`,
where `data` is the data file as the server reads it and `data_version` is the first 12 hex characters of its SHA-256.
`catalog_version` is the same kind of hash over all four parts together and is identical in each of them, so a client
that reads the parts one at a time can confirm they form one coherent catalog (not a mix from two servers during a
rolling deployment). The resource list carries both in each entry's `_meta`, so a client can skip a read it has cached.

| URI | Data |
|---|---|
| `tooljet://catalog/components` | Component types: properties, styles, events, actions, sizing and authoring hints (`data/component-schemas.json`) |
| `tooljet://catalog/component-compatibility` | Legacy component types and their replacements (`data/component-compatibility.json`) |
| `tooljet://catalog/datasources` | Query contract of every datasource kind (`data/datasource-schemas.json`) |
| `tooljet://catalog/page-icons` | Page icon package, version and names (`data/page-icons.json`) |

## Tracing (OpenTelemetry)

Off by default. `ENABLE_OTEL=true` sends one trace span per tool call, and one per ToolJet API request the call makes, over
OTLP/HTTP (JSON). It works on every transport; with stdio, nothing is written to stdout.

| Variable | Notes |
|---|---|
| `ENABLE_OTEL` | `true` turns tracing on |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Collector address, default `http://localhost:4318`; `/v1/traces` is appended |
| `OTEL_SERVICE_NAME` | Default `tooljet-mcp` |
| `OTEL_RESOURCE_ATTRIBUTES`, `OTEL_EXPORTER_OTLP_HEADERS` | Optional, `key=value,key=value` |

Other `OTEL_*` variables are ignored. A tool call that carries a W3C `traceparent` in its `_meta` joins that trace, and only then
do its ToolJet API requests carry a `traceparent` header. No other request ever does. Spans hold the tool name, method, path
(ids, tokens, table and column names replaced by `{id}`, no query), status and duration, never arguments, results or error text.

## Privacy Policy

This connector is covered by ToolJet's privacy policy: [tooljet.com/privacy](https://tooljet.com/privacy).

## Development

```bash
npm test          # vitest (unit tests, mocked HTTP)
npm run build     # tsc → dist/
npm run dev       # tsx src/index.ts (stdio server)
npm run dev:http  # tsx src/http.ts (Streamable HTTP server)
npm run generate:catalogs  # refresh component + datasource contracts from local ToolJet source
```

Endpoint implementation notes and their evidence level are in `docs/contracts.md`; current mocked contract tests are the regression source of truth.

<!-- agent-guide:gemini:start -->
## ToolJet for Gemini CLI

Build and edit private dashboards, internal tools and business applications with
Gemini CLI and ToolJet Cloud OAuth. The extension packages the maintained
`tooljet-app-builder` skill and its references, rather than a second skill source.

### Build and install locally

This is a source preparation, not a published gallery listing. From this checkout:

```sh
npm run build:gemini-extension
gemini extensions install /absolute/path/to/tooljet-mcp/plugins/tooljet-gemini
```

Review the native install confirmation. Restart Gemini after installing. The
generated directory is ignored by Git: edit the shared skill generator/references
and rebuild, never edit or commit its copied skill. The extension has no hooks,
server runtime, credentials, tool auto-approval policies or automatic publishing.

### Connect a Cloud workspace through OAuth

The extension supplies guidance; the native client manages the connection.

Gemini's model authentication is separate from ToolJet OAuth. Google has retired
consumer Google sign-in for Gemini CLI (including individuals, Google AI Pro and
Ultra); see https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals.
Use a separately configured Gemini API key or an eligible existing enterprise /
Vertex AI setup according to Google's current instructions. Do not paste keys
into chat, put them in this extension, or infer that a Google browser sign-in
success establishes model access. Consumer users should consider Antigravity.

1. Open the intended workspace at `https://app.tooljet.ai/<workspace-id>` and copy
   its UUID. Start in a dedicated test workspace.
2. In a separate project, merge this configuration into `.gemini/settings.json`,
   replacing `YOUR-WORKSPACE-UUID` with that UUID before saving. Do not run inside
   the MCP source checkout, whose local-server setup serves a different purpose.

   ```json
   {
     "mcpServers": {
       "tooljet": {
         "httpUrl": "https://mcp-oauth.tooljet.com/mcp/YOUR-WORKSPACE-UUID",
         "oauth": { "enabled": true }
       }
     }
   }
   ```

3. Start Gemini CLI and run `/mcp auth tooljet` if prompted for authentication.
   Review the ToolJet browser consent and personally approve the intended
   workspace and permissions. Do not paste tokens into the terminal or chat.
4. Use `/mcp list` to check discovery and `/skills list` to check the app-builder
   skill. Ask Gemini to check the MCP runtime and active workspace before writes;
   restart if the runtime reports `restart_required`.

ToolJet's Cloud service currently requests app, data, workflow and workspace-user
scopes. Your workspace permissions still apply. Disconnect through ToolJet profile
settings → Connected AI clients. This guide does not establish self-hosted OAuth
support. Sign-in to Gemini itself is separate from approving ToolJet access.

### Starting prompts

- "Build a private ToolJet support dashboard with synthetic tickets and filters.
  Plan the app, validate it and verify the saved result."
- "Plan how to turn a spreadsheet request tracker into a shared ToolJet app.
  Explain the data model and permissions before importing any data."
- "Inspect this ToolJet back-office app and add a summary of outstanding work.
  Preserve existing queries and permissions and verify the change."

### Public distribution and gallery

Gemini requires `gemini-extension.json` at the root of the public repository or
release archive. This source checkout's ignored build directory is not a public
distribution. Publish only a reviewed generated artifact with an immutable source
commit, then verify installation from its public URL. The official gallery crawls
public repositories with the `gemini-cli-extension` topic daily; listing depends
on validation. Adding a topic to the unprepared MCP source root is insufficient.
Source approval does not create a repository, add topics or publish a release.

### Verification status

On 29 October 2026, Gemini CLI 0.66.0 installed the generated v0.11.0 extension
in an isolated profile and discovered the enabled `tooljet-app-builder` skill.
Its native MCP command reached the Cloud endpoint and reported authentication
required. Google browser sign-in completed, but native model access was rejected with
`UNSUPPORTED_CLIENT` for the consumer tier. ToolJet consent, live app editing and
reconnection remain unverified. No API credentials, billing or subscriptions were
added. Another client's OAuth success does not verify Gemini.

Support: https://github.com/ToolJet/tooljet-mcp/issues

### Primary references

- https://geminicli.com/docs/extensions/reference/
- https://geminicli.com/docs/extensions/releasing/
- https://geminicli.com/docs/tools/mcp-server/

ISC; see LICENSE. Gemini and ToolJet account/service terms remain separate.

<!-- agent-guide:gemini:end -->

<!-- agent-guide:kiro:start -->
## ToolJet for Kiro

Use ToolJet's maintained app-builder skill as a Kiro power for dashboards,
spreadsheet-to-app projects, internal tools, back-office apps and workflows.
The package follows Agent Plugins 1.0, using the same shared guidance as the
other ToolJet clients. It is a skills-only power; configure Cloud OAuth separately.

### Build and install locally

```sh
npm run build:kiro-power
```

The ignored output is `plugins/tooljet-kiro/`. In Kiro's Powers panel choose
Add Custom Power → Import power from a folder and select that directory. Kiro
CLI with Powers support can use:

```sh
kiro-cli powers install /absolute/path/to/tooljet-mcp/plugins/tooljet-kiro
```

Review the native install prompt and test activation with a relevant task. Do not
edit or commit copied skills: update the shared generator/references and rebuild.
The package contains no MCP runtime, credential helper, hooks or auto-approval
configuration. It does not configure a PAT fallback.

### Connect a Cloud workspace through OAuth

1. Open the intended Cloud workspace and copy its UUID from
   `https://app.tooljet.ai/<workspace-id>`. Use a dedicated workspace for testing.
2. In a separate project, merge this into `.kiro/settings/mcp.json`, replacing
   `YOUR-WORKSPACE-UUID` before saving. Preserve other server settings and do not
   put secrets in the file. Native CLI configuration can differ by version; check
   `kiro-cli mcp --help` before choosing its equivalent add command.

   ```json
   {
     "mcpServers": {
       "tooljet": {
         "url": "https://mcp-oauth.tooljet.com/mcp/YOUR-WORKSPACE-UUID"
       }
     }
   }
   ```

3. Enable only the intended connection. Kiro can discover the OAuth authorization
   server and dynamically register a public client; no client secret is needed.
   Personally review and approve ToolJet's browser consent for that workspace.
4. Verify native discovery and power activation. Before writing, ask Kiro to check
   the runtime and active workspace. Restart if `restart_required` is true.

Sign-in to Kiro and approval of ToolJet access are separate. ToolJet's Cloud
service requests app, data, workflow and workspace-user scopes; your workspace
permissions still apply. Revoke access in ToolJet profile settings → Connected AI
clients. These instructions do not establish self-hosted OAuth support.

### Starting prompts

- "Build a ToolJet dashboard for our operations team using synthetic tickets.
  Include search and status filters, validate it and verify the saved app."
- "Plan a shared internal app to replace our spreadsheet approval tracker.
  Explain the ToolJet data model and authorization rules before importing data."
- "Inspect this ToolJet back-office app and add a summary of open requests.
  Preserve its permissions and queries and verify the change."

### Sharing and curated listing

Kiro supports powers imported from public GitHub repositories as well as local
folders. Its docs allow multiple powers in separate directories. Our generated
directory is ignored, so a reviewed public distribution is still required; the
MCP source root is a different package. Record an immutable source/distribution
commit and test importing it before asking users to install it.

A custom import does not make ToolJet a curated partner power. The public intake
is https://kiro.dev/powers/submit/ and requires a complete, tested power in a public
GitHub repository, a privacy link and support contact. It also accepts Publisher
Terms on submission; the account owner must review that separately. Kiro's enterprise MCP registry is an
administrator allowlist, not the public Powers catalog. Nothing in this builder
publishes a power, accepts terms or changes an existing account.

### Verification status

On 29 October 2026, Kiro CLI 2.36.0 installed the generated v0.11.0 power in an
isolated profile. The manifest passed the official Agent Plugins 1.0 schema.
Kiro account sign-in, native power activation and skill loading, ToolJet Cloud
OAuth, one bounded Text edit, exact persisted readback and structural validation
all passed. The selected workspace UUID matched; the API returned its UUID as the
name rather than the UI label. The runtime was fresh v0.11.0. A separate remote
OAuth client independently confirmed the saved value and clean validation.
A fresh native Kiro process read the exact saved value without another login
more than ten minutes after the first verified authenticated call. This is
behavioral reconnection evidence; token stores and refresh HTTP traffic were not
inspected. Visual rendering and IDE/Web installation were not tested; another
client's OAuth success is not Kiro evidence.

Support: https://github.com/ToolJet/tooljet-mcp/issues

ToolJet privacy policy: https://tooljet.com/privacy

### Primary references

- https://kiro.dev/docs/powers/create/
- https://kiro.dev/docs/powers/installation/
- https://kiro.dev/docs/mcp/configuration/

ISC; see LICENSE. Kiro and ToolJet account/service terms remain separate.

<!-- agent-guide:kiro:end -->
