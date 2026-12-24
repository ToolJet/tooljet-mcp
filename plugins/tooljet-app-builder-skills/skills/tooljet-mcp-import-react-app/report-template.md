# Migration report: <app name>

**Source:** <path> · **Target:** ToolJet app <name> in workspace <workspace>
**Stack:** <bundler> + React <version> + <router> + <data layer> + <auth>
**Verdict:** <Ready | Ready with decisions | Blocked> · **Bundle estimate:** <x> MB / 10 MB · **Source size:** <n files, x KB>
**Dependencies:** vetted at migration (a failure stops and asks) · **App in ToolJet:** <to be created / existing app>
**Data sources already in the workspace:** <names, or none>
**Tables and queries created by:** me, through the ToolJet MCP server (data sources are created by you in ToolJet)

| | Count | Summary |
|---|---|---|
| ✅ Automatic | <n> | <files, routes, text assets> |
| 🤖 Assisted | <n> | <API calls → ~n queries on n data sources, env vars, path aliases, .jsx files> |
| ✋ You | <n> | <auth, allowlist hosts, credentials, binary assets> |
| ⛔ Blockers | <n> | <none, or list> |

## ✅ Automatic
- <item> (`file:line`)

## 🤖 Assisted
| Call group | Where | Proposed query | Data source |
|---|---|---|---|
| <GET /orders> | `src/api/orders.ts:12` | `orders` | <REST API: api.acme.com> |

| Env var | Kind | Goes to |
|---|---|---|
| `VITE_API_URL` | config | data source base URL |

| Browser feature | Where | Change / check in the builder |
|---|---|---|
| Dark mode on `<html>` | `src/store.js:40` | moves to the app root |
| `window.print()` | `src/pages/ShoppingList.jsx:88` | check it prints |

## ✋ Needs you
- <Remove Firebase Auth: login page `src/pages/Login.tsx`; 3 role checks → ToolJet groups `admin`, `ops`>
- <Create data source "Acme API" (REST, base URL and token in every environment)>
- <Binary assets MCP can't send: `public/images/pasta.png`, … (n files): add in ToolJet, allowlist a host, inline or drop>
- <Admin allowlists `https://cdn.acme.com` (images)>

## ⛔ Blockers
- <item, why, options: downgrade / rewrite / drop>

## Decisions needed
1. <Keep backend behind REST API queries (default) or move to ToolJet Database tables?>
2. <Keep the app's look (default) or adopt the ToolJet theme?>
3. <Per-user backend: every ToolJet user will act as one API user. Writes only some users may run: <queries>. Data each role may see: <tables/queries>. Rules that become browser-only: <rules>. Restrict in ToolJet, keep the backend's own authorization (it verifies the caller), or drop them? A user ID passed as a parameter is not an option: it can't be trusted.>
4. <Binary assets: add in ToolJet, allowlist a host, inline (small only) or drop?>
5. <Each blocker: downgrade / rewrite / drop?>

Reply "approve" (with your decisions) to migrate into ToolJet.
