---
name: tooljet-mcp-import-react-app
description: Migrates an existing React application into a ToolJet Code mode app using only the ToolJet MCP connection. Scans the app read-only, reports what migrates automatically, what needs help, what the user must do and what blocks migration, then migrates only after the user approves. Use when asked to import, migrate, convert, port or move a React app (Vite, CRA, Lovable, v0, Bolt, Replit, Next.js) into ToolJet. Requires a ToolJet MCP connection.
---

# Import a React app into ToolJet (MCP)

The target is a ToolJet app in Code mode: a React 18 + TypeScript project that ToolJet runs in an isolated frame.
ToolJet provides sign-in, permissions, environments, data sources and queries; the code calls queries by name.
This skill uses only the ToolJet MCP tools. The MCP server builds, checks and uploads the code for you, so nothing is installed on the user's machine and there is no local target folder.

```
app.json                  app name, routes [{id, path, title}] (the code page and its handle are set by the scaffold)
frontend/src/index.ts     exports the root component as `App`
frontend/src/**           any structure; the build follows imports
frontend/src/tooljet.gen.ts   generated: query hooks, ROUTES, routePath. Read-only
```

Work in four phases. **Never edit the source folder. Never start phase 3 without explicit approval.** Follow the Rules at the end throughout.
Talk to the user about "the app's code", not bundles, manifests or internal paths.

## Phase 1: Set up

Ask for anything missing, in one message:
- the source app folder (you read it with your file tools; if you have no file access, ask the user to share the files);
- the app name in ToolJet, or the existing app to migrate into;
- the workspace to use.

Then check, before scanning:
1. **MCP tools:** `list_workspaces`, `create_app`, `list_datasources`, `code_app_data`, `code_app_scaffold`, `code_app_read_files`, `code_app_write_files`, `code_app_add_dependency`, `code_app_build` and `code_app_install` must exist. If the `code_app_*` tools are missing, stop: this ToolJet connection doesn't support Code mode.
   Three things the MCP host needs, which you can't fix yourself: the ToolJet CLI on the machine that runs the MCP server (`create_app` with `build_mode: "code"` refuses without it: "no CLI" only holds on ToolJet's hosted server), the security scanner (`code_app_add_dependency`, `code_app_build`'s scan and `code_app_install` refuse without it; the error says to set `TOOLJET_APP_SCANNER_BIN` or install `@tooljet/app-scanner`, which a self-run server often doesn't have) and ToolJet's database service (PostgREST), for tables and seed rows. You can't check for them before the first call that needs them, so say in the report, before approval, that the import needs them and that it stops if one is missing. When one is missing, stop at that step and tell the user; don't work around it.
2. **Instance and workspace:** `list_workspaces` must show the workspace that holds the app; confirm it with the user and select it with `use_workspace`. If it is the wrong instance or workspace, stop and tell the user.
3. **The app in ToolJet:** creating it is an outward action, so ask once: "Create the app '<name>' in ToolJet now?" Do not create it before approval in phase 3 unless the user says so.
   - If the app already exists, take its id; `code_app_read_files` shows whether it already has Code mode files. The migration replaces whatever code the app holds, so the target must be a fresh app. An existing visual app cannot become a Code mode app (the mode is fixed at creation): tell the user and offer a new app.
4. **Data sources:** `list_datasources` needs a `version_id`, which only `create_app` returns, so list them right after the app is created (Phase 3 step 1); until then, ask the user which data sources the app will use. The MCP server creates queries and ToolJet Database tables, but not data sources: anything the app needs beyond ToolJet Database (REST, GraphQL, SQL, SaaS) must already exist or be created by the user in ToolJet with their credentials. Say in the report which.

## Phase 2: Scan (read-only) and report

Read `package.json`, the lockfile, bundler and TypeScript config, the entry file, router setup, `index.html`, and every source and data file (JSON included).
Search every file for each pattern below, never a sample, and record each match with `file:line`.

| Look for | Patterns | Bucket |
|---|---|---|
| Stack | `vite`, `react-scripts`, `next`, `@remix-run/*`, `gatsby`; `react` version | info / ⛔ for SSR |
| Entry point | `createRoot(`, `ReactDOM.render(`, `hydrateRoot(` | ✅ |
| Routes | `<Route`, `createBrowserRouter`, `useRoutes`, `pages/` or `app/` dirs, `wouter`, `@tanstack/react-router`; relative paths, `path="*"` | ✅ / 🤖 for non-react-router |
| Path aliases | `paths` in tsconfig, `resolve.alias` in the bundler config | 🤖 (the project's tsconfig can't be edited through MCP: imports become relative) |
| Assets | `data:` addresses in CSS (🤖: see step 8); asset imports; `/…` string paths into `public/`, **including paths stored in data files**; `%PUBLIC_URL%`; `?react` / `ReactComponent` SVG imports | 🤖 for text assets (SVG). **Binary assets (png, jpg, gif, webp, fonts) are ✋**: MCP writes text only (see Phase 3 step 8) |
| `.js` / `.jsx` source | any file that isn't `.ts` / `.tsx` | 🤖 (renamed to `.tsx` / `.ts` and typed; tsconfig can't be changed) |
| Network data | `fetch(`, `axios`, `ky`, `XMLHttpRequest`, API client modules, React Query/SWR fetchers | 🤖 |
| GraphQL | `@apollo/client`, `urql`, `graphql-request`, `gql\`` | 🤖 |
| Platform SDKs | `firebase/firestore`, `@supabase/supabase-js`, other SDKs that open their own connections | 🤖 |
| Auth | `firebase/auth`, `@supabase/auth`, `next-auth`, `@auth0/*`, `@clerk/*`, `msal`, login pages, tokens in storage, role checks (`role ===`, `isAdmin`) | ✋ |
| Per-user backend | the backend reads who is calling (user id from a token, server-side role checks such as `requireAdmin`, `createdBy`/`author` set by the server) | ✋ (a data source holds one credential: see the identity question below) |
| Real-time | `WebSocket`, `EventSource`, `socket.io`, `pusher`, `onSnapshot`, `.subscribe(` | ✋ |
| Env vars | `import.meta.env.`, `process.env.` | 🤖 (sort into secret / config) |
| Hard-coded secrets | API keys, tokens, connection strings in code, also inside page text and example snippets. Search for `sk_live_`, `sk-`, `AKIA`, `AIza`, `ghp_`, `Bearer `, `://user:pass@`, and for values given to names like `apiKey`, `API_KEY`, `appid`, `token`, `secret`, `password`. List every match | ✋ |
| External hosts | remote image/font/script URLs (`index.html` too), analytics, maps, chat widgets | ✋ (admin allowlist). Hosts reached only through ToolJet queries need none: queries run on the server |
| Document-level code | `document.documentElement`, `document.body`, `document.title`, `html`/`body` CSS rules, dark mode toggled on `<html>`, the app's mount element (`getElementById('root')`, `#root` in CSS, a portal into it): ToolJet has no `#root` | 🤖 (moves to the app root, or dropped and reported; dark mode stays on `<html>` too, see step 9) |
| Browser features | `navigator.clipboard` (blocked in ToolJet: needs a fallback with `document.execCommand('copy')`), `document.cookie` and `indexedDB` (neither works in ToolJet: move to `localStorage`), `window.location` (reload, href), `window.confirm`/`alert`/`print`, `window.open` (the tab opens, but the app gets no window back that it can check or write to), Blob downloads, file inputs, `localStorage`/`sessionStorage`, `navigate(-1)`/`history.back()` | 🤖 (check in the builder) |
| CommonJS React deps | packages that `require('react')` from CommonJS: `zustand@<5`, anything depending on `use-sync-external-store` (check the lockfile) | 🤖 (upgrade or replace) |
| Server code | `getServerSideProps`, `getStaticProps`, `"use server"`, server components, loaders/actions, and Next.js `app/api` / `pages/api` routes (they ship with the framework the migration drops) | ⛔ unless the same routes are also deployed on their own: then they are a backend below |
| Backend next to the app | folders that serve HTTP: `api/`, `netlify/functions`, `supabase/functions`, `functions/`, `server/`, `backend/`; `rewrites` and `crons` in `vercel.json` or `netlify.toml`; a dev proxy in the Vite config or `package.json` | 🤖, not ⛔: it stays where it runs today, secrets included, and the app calls it through queries. Ask for its address |
| React 19 APIs | `use(`, `useActionState`, `useOptimistic`, `useFormStatus`, `useEffectEvent`, `<Context value={…}>` as a provider, `ref` passed as an ordinary prop, `inert={true}`/`inert={flag}` (React 18 drops it: write `inert=""`), form `action={fn}`; deps whose peer is `react@^19` | ⛔ (or downgrade) |
| Runtime code | `eval(`, `new Function(` | ⛔ |
| Offline | service worker registration, PWA plugins | ⛔ (drop) |
| Outside imports | imports that leave the app folder (monorepo packages) | ✋ |
| Build features | `import.meta.glob`, web workers (`new URL(…, import.meta.url)`), Sass/Less files, a Tailwind 4 stylesheet (`@import "tailwindcss"`, `@theme`), CSS modules (`*.module.css`: the build keeps no class names) | 🤖 (explicit imports; drop or inline the worker; compile Sass/Less to CSS; Tailwind 3 syntax; plain CSS with unique class names; report each change) |
| Embedded HTML | `srcDoc` frames with `<script>` or inline `onclick` handlers | 🤖 (ToolJet's frame blocks them: the buttons do nothing; report it) |

Then estimate the bundle: the source app's production build size, or the sum of its JS, CSS and imported assets. The limit is 10 MB of JS and 5 MB of CSS. Also count the source files and their total size: every file you migrate is sent through the conversation, so a large import is slow (the QA runs took 7 to 8 minutes for 40 to 85 KB of code). Check the other ToolJet limits and report each one the project breaks: 1,000 stored files, 512 KB per stored file, about 1 MB of source in total, 30 MB per upload, and about 1 MB per query call (a file over about 750 KB can't be sent to a backend). Through MCP there is no setting that avoids the 1 MB / 1,000-file limits, and they are refused only at the upload, so if the project is near them, tell the user before approval that the CLI import skill is the better route.
- ToolJet stores only `.ts/.tsx/.js/.jsx/.css/.json/.md/.svg/.txt` files. Pictures and fonts are not stored, so an app that uses them can't be edited in ToolJet's Code panel. Say so in the report.
- **If the backend's code is here, read every endpoint that the app calls.** A query calls it from ToolJet's server, not from the user's browser. Report with `file:line` what depends on the caller:
  - `Origin` or `Referer` check: a query sends neither, so the call is refused. Set the header on the data source.
  - The caller's address (limits, logs): it is the same for all ToolJet users, so they share one limit. The user's own address is in the header `tj-x-forwarded-for`.
  - Country or language: it is the server's. Take it from the browser, or drop it.
  - Cookies: none are sent or kept. A function that knows its visitors by a cookie sees a new visitor on every call, so what it stores is lost. Use the ToolJet user or `localStorage`.
  - Streamed answers: they arrive in one piece.

**Dependencies are vetted when added** (`code_app_add_dependency` checks malware, known vulnerabilities, very new versions, licence and the workspace blocklist, and writes nothing when one fails). That needs the app to exist, so in this phase mark dependencies "vetted at migration"; a failure in phase 3 stops the migration and goes back to the user as a blocker.

**Bucket rule:** an item is ✅ only when this skill's mechanical steps fully cover it. Anything that needs judgement is 🤖; anything the user or an admin must do is ✋. When unsure, choose the lower bucket.

Present the report in chat using [report-template.md](report-template.md), then ask for approval along with the decisions the plan needs:
- **For each data call group:** keep the backend and call it through a REST API/GraphQL query (default), or move it to a ToolJet Database table.
- **For each external host the browser loads directly:** an admin allowlists it, or the feature is dropped. Hosts called only through queries aren't listed.
- **Binary assets:** for each, an admin allowlists a host that serves it, a small one (a few kilobytes) is inlined as a data URI, the user imports through the CLI skill instead (MCP can't send binary files and ToolJet's Code panel can't add them), or it is dropped. Redrawing a picture as SVG is a substitute: only do it if the user agrees.
- **Look:** keep the app's own styles (default), or adopt the ToolJet theme tokens.
- **Identity**, when the backend is per-user: a data source sends one credential, so every ToolJet user acts as that one backend user. What the backend records about who did something becomes that user, and its role checks pass for everyone. List three things for the user:
  - **Writes** that only some users should run (delete, user and role changes);
  - **Data** each role may see. A query's whole result reaches the browser of everyone who runs it, and hiding a screen doesn't hide data already loaded. Don't load every table for every user;
  - **Rules** the server enforced, which become browser-only: allowed status changes, computed totals and prices, ownership checks.

  A user ID sent as a query parameter proves nothing, since the credential is shared and anyone can change the parameter. For a ToolJet Database table, "who" columns and own-row filters use `{{globals.server.currentUser.*}}` (email, id, firstName, groups), which ToolJet resolves on the server; never `{{globals.currentUser.*}}`, which the browser sends and anyone can change (the MCP refuses it). The user decides: accept this and restrict those queries in ToolJet; keep the backend's own authorization flow so it verifies the caller (for example by forwarding a per-user token it can validate, if the backend supports one); or drop those features.
- **Blockers:** downgrade, rewrite or drop each one.

Stop here if anything is ⛔ and unresolved.

## Phase 3: Migrate (after approval)

Tools take the app's `app_id` (and the project `name` returned by the scaffold). Files are sent as text in `code_app_write_files` calls (at most 40 files and 60 edits per call), so batch them.

1. **Create the app (new app only):** `create_app` with `build_mode: "code"`. The mode is fixed at creation; a Code mode app takes no theme or component library. Keep the returned `app_id`.
2. **Data first, when the plan needs any:** `code_app_data` with `tables`, `seed_data` and `queries` in one call, *before* the scaffold, so the generated hooks list the queries. It checks everything before writing anything: on an error nothing is written, so fix every listed error and send the whole call again.
   - **Data sources:** if the user asked you to create one, you can't: tell them to create it in ToolJet (base URL and auth for **every** environment, development, staging and production; a token that outlives a session, not a login token), then use its exact name as `datasource_name`.
   - **Queries:** one per approved call group. A REST API query needs its HTTP method in `options.method` (`options.operation` isn't needed and makes the server warn about an unknown key). A ToolJet Database `delete_rows` needs `order_column` (the primary key) next to `limit`. Use `get_datasource_query_schema` for another datasource's option shape. Every query input is `{{parameters.<name>}}` and declared in `options.parameters`.
   - **ToolJet Database**, when the plan moves the backend into ToolJet: one table per model the app still needs, with the same columns and types, except that ToolJet Database refuses 158 reserved names as column names (among them `date`, `day`, `count`, `data`, `comment`, `at`, `from`, `class`, `default`, `action`) and names over 31 characters: rename them in the plan before the user approves (`visit_date`, `logged_at`) and map them back in the code (boolean columns may have a `defaultValue`); seed a small sample (a few rows per table) and ask before seeding more, since every row passes through the conversation (to move many existing rows, the user uploads CSV files with ToolJet's **Bulk upload data** on the Database page: at most 1,000 rows and 5 MB per file, `id` cells empty, rows that others point at first); a query with `table_ref` and no `datasource_name` is a ToolJet Database query on that table. Tables are created in development: tell the user to promote the app: the promote dialog takes the missing tables along but **not their rows**, so lists the app needs (and any migrated data) must be added in staging and production too: say so in the report.
   - If the call fails after writing some things (it reports what was applied), those tables and queries exist: send only what is missing, never the whole call again (`insert_rows_batch` for seed rows alone). `Cannot read properties of undefined (reading 'rawBody')` or `ECONNREFUSED` on a ToolJet Database step means PostgREST isn't running: stop and ask the user to start it.
   - The call runs each bounded ToolJet Database read once and returns `read_check`; REST reads aren't run (use `run_query`, which needs the user's approval). If a read fails, stop and fix the cause, or ask the user to; don't continue on an assumption.
3. **Scaffold:** `code_app_scaffold` with a project `name` (lowercase letters, digits, hyphens), the `display_name` and the `app_id`. It returns the template files and `frontend/src/tooljet.gen.ts`. `code_app_read_files` with no paths lists the project; with paths, reads files. **Read `tooljet.gen.ts` and `app.json` now.** Keep the scaffold's `codePage` as it is: its handle is the page's URL, and the app's default home page has that handle.
4. **Dependencies:** `code_app_add_dependency` for the app's runtime packages, at most 10 per call. Keep `react`/`react-dom` at `^18.2.0`. For any other package both sides list, keep the app's version (the template's `lucide-react` 1.x has no brand icons such as `Github`); prefer the template's own UI (shadcn, Tailwind) for new work. Upgrade or replace the CommonJS React packages found in the scan (`zustand` → `^5`; use `remove` for a replaced package). Drop the bundler, framework, router-dom, auth SDKs and anything the approved plan removes. If a package fails the check, nothing is written: stop and ask the user (another version, another package, or drop the feature).
5. **Copy source with `code_app_write_files`:**
   - Put the app's `src/` under `frontend/src/`, keeping its structure. Leave out test files (`*.test.*`, `*.spec.*`, `__tests__/`) and their setup: every file in `src/` is type-checked, and the test packages aren't installed. On name clashes with the template, keep the app's file. For a template file you replace, read it first (`code_app_read_files`) and pass `rewrite: true`. Never write `tooljet.gen.ts`, `lib/router.tsx` or `global.d.ts`. There is no delete tool: the template's starter `frontend/src/App/index.tsx` stays, and its routes fail `code_app_build`'s check, so read it and rewrite it as `export { App } from '../tooljet-app';`.
   - **Only `app.json`, `frontend/styles/theme.css`, `frontend/styles/global.css` and `frontend/src/**` are writable.** `tsconfig.json`, `package.json` and the Tailwind config are not: rewrite path-alias imports (`@/x`) as relative imports, rename `.js`/`.jsx` to `.ts`/`.tsx` and add types, and put extra Tailwind classes' tokens in `styles/theme.css` or `styles/global.css`. Colour variables must be whole colours (`hsl(262 83% 58%)`, not the bare numbers `262 83% 58%` that shadcn uses): the server's build reads each variable as a colour. Put them on `:root, .app-root`, and the dark ones on `:root.dark, .dark .app-root, .app-root.dark`: popups are drawn outside `.app-root`. The Tailwind config isn't read, so give the app's own colours a class in its CSS instead (`@layer utilities { .bg-brand { … } }`). Import `../styles/globals.css` in the app's entry component, or the build check fails. Replace `NodeJS.Timeout` with `ReturnType<typeof setTimeout>`: there are no Node types.
   - The template has Button, Card, Badge, Input (with `Textarea` and `Label`), Select, Table, Tabs and Sheet, but no Dialog (build one on `@radix-ui/react-dialog`). Its Select, Dialog and Tooltip are drawn into `document.body`, outside `.app-root`. In a React builder app `usePortalContainer` (`lib/portal.ts`) finds no popup layer and changes nothing, so rely on the dark-mode rule in step 9 and the colours on `:root` instead.
   - If a write's result has a `type_check`, fix its errors before the next write. The server may leave it out: then `code_app_build` is the first type check.
6. **Entry point:** write the wrapper at `frontend/src/tooljet-app/index.tsx`, exporting `App` (a path the source doesn't use; pick another name if the source has `src/tooljet-app/`). It must:
   - render the app's providers (state, query client, theme), imported global CSS and root layout inside one wrapper element with the class `app-root`;
   - wrap them in `AppRouter` from `../lib/router` in place of `BrowserRouter`/`HashRouter`;
   - drop `createRoot`/`render` and `basename`.

   Change `frontend/src/index.ts` to `export { App } from './tooljet-app';`.
7. **Routing:**
   - Change `react-router-dom` imports to `react-router` (v7, the same API). Rewrite other routers to react-router.
   - **Every top-level `<Route path>` must be the absolute path listed in `app.json`** (`/recipes/:id`, not `:id`). Layout routes without a `path` are fine. A page's own nested `<Routes>` read their paths relative to that page, so an absolute path never matches there: move them into the main table, under a layout route without a path.
   - **`path="*"` routes:** remove one only when it shows a "not found" page (ToolJet sends unknown routes to the first allowed one; if the app needs its own error page, give it an address and ask). A `path="*"` route that holds other routes becomes a layout route without a path.
   - When you write `app.json`, change only `routes` and leave every other field (`appId`, `codePage`) as it is: a file without its `appId` locks the project, and only a new project name recovers it.
   - The browser's Back button restarts the app in ToolJet (only the address changed, but the page is drawn again), so state that lives only in memory (a basket, a form in progress) is lost. Keep such values in `localStorage` and read them when the app starts; say so in the report.
   - Query strings work: ToolJet ignores `?…` when it matches a route, so keep `useSearchParams` and URL-synced filters as they are.
   - List every route in `app.json` `routes`: lowercase `id`, absolute `path`, `title`. Next.js-style `pages/` routes become explicit `<Route>`s. Link with `routePath(id, params)` from `tooljet.gen.ts`.
8. **Assets:** MCP writes text, so:
   - SVG: inline JSX components or `<img>` of a data URI, or a text `.svg` file under `frontend/src/assets/` imported as a string: `global.d.ts` can't be written, so add `declare module '*.svg' { const src: string; export default src; }` in a `.d.ts` file of your own under `frontend/src/`.
   - Binary files (png, jpg, gif, webp, fonts) can't be sent. Do what the approved plan says: a host is allowlisted, the user imports through the CLI skill, a small one is inlined as a data URI (only a few kilobytes: it all passes through the conversation), or it is dropped. Don't import a file that doesn't exist (not even a placeholder path): the build fails. Leave the picture out or show a plain placeholder element, and list each file in the migration report.
   - **No `data:` addresses in CSS** (a picture in `url("data:…")`, a font packed into the stylesheet, and stylesheets that contain them, such as Bootstrap's or Tailwind's forms plugin): ToolJet's Code panel refuses every later edit of such an app (its error blames `package-lock.json`), and a copy of it can't be saved as a version. Put the picture into a `.tsx` file as a `data:` string, or drop it.
   - For paths stored in data files, keep the data and resolve it through one map module so the later fix is in one place.
   - Load fonts with a `<link>` rendered by the app's wrapper, or drop them: a CSS `@import` in `styles/global.css` ends up after ToolJet's own rules and browsers ignore it there. Leave remote URLs only for hosts the user agreed to allowlist.
9. **Document-level code:**
   - Apply `html`/`body` styles to `.app-root` instead.
   - Toggle dark mode on `document.documentElement` **and** on `.app-root`, with the dark colours from step 5: dialogs and menus are drawn outside `.app-root` and only follow `<html>`, while the app itself follows `.app-root`. Move other root classes to `.app-root`. An app with no dark mode of its own gets `:root, .app-root { color-scheme: light; }`: otherwise, when ToolJet's App mode is Dark, its form fields show white text on white.
   - The app's mount element (`#root`) doesn't exist: replace `getElementById('root')` and portals into it with `.app-root`, and `#root` in CSS with `.app-root`.
   - Replace `navigator.clipboard.writeText` with a helper that falls back to `document.execCommand('copy')`, and `document.cookie` with `localStorage`.
10. **Env vars:** nothing reads `import.meta.env` or `process.env` at runtime.
    - Non-secret config that is the same everywhere goes into a `src/config.ts` of literal values.
    - Hosts and URLs that differ between environments (API origin, file host) never go into code: keep them in the data source, or use URLs the API returns, so they follow ToolJet's environments.
    - Secrets move into the data source the query uses. Never write a secret into code or send one through the conversation.
11. **Data in code**, from `tooljet.gen.ts` (it lists only the queries and parameters that exist):
    - reads: `const orders = useAppQuery('orders')` → `{ data, loading, error, run }`. A read only starts by itself when its query has `runOnPageLoad: true`; otherwise call `run()` when the screen opens, or the screen shows an empty list with no error (the render check passes it);
    - writes: `await updateOrder.run({ id, status })`, then `await orders.run()`;
    - React Query/SWR hooks over a fetcher become `useAppQuery`.
    - **Before a query's first run, `data` is not `undefined`.** It is ToolJet's stored state for the query, which may be an empty value of the wrong shape. Render from `data` only once `loading` is false and there is no `error`, or keep the value `run()` resolves to. Guard nested fields (`data?.totals?.tickets`).
    - **Files:** a query can't send a `File` or raw bytes. If the backend takes a form, give the query the header `Content-Type: multipart/form-data` and one body row per field, and pass each file as `{ name: file.name, type: file.type, base64Data }`. If it only takes raw bytes, it has to accept a form or base64 first. **One call holds about 1 MB, so a file over about 750 KB is refused (`The value is too large`).** Shrink pictures in the browser first, or let the browser send the file straight to the backend (that needs an allowed host and a backend that accepts calls from any origin: the app's own is `null`). Answers can be much bigger. `image/*`, `application/pdf` and `application/zip` arrive as base64 text, so show the backend's own pictures with `data:<type>;base64,<text>`.
    - **Errors:** a failed query only tells the app `Query could not be completed`. The status and the backend's own message don't reach it, not in `error.result` either. So check in the app what the backend would refuse, write a message for each action, and list in the report which backend messages are lost.
    - Read a query once per screen and pass the result down. A hook that runs the query in every component that calls it sends one request per component.
    - If you add or change a query after the scaffold, `code_app_build` refreshes `tooljet.gen.ts`; read it again before using the new names.
12. **Auth:**
    - Remove login pages, auth providers, token storage and auth guards (keep demo pages that only look like a login).
    - Read the user from `ToolJet.useGlobals().currentUser` (`name`, `groups`) for display and screen choices only; never to decide what a query returns or writes (see the identity rule above).
    - Replace role checks with group checks, and record which groups and route permissions the user must set up. The group itself needs access to the app: until then its members are refused, even if they get in through another group.
    - Filter the app's own menus and links with `useAllowedRoutes()` from `lib/router.tsx`: a screen the user may not open otherwise stays in the menu, and clicking it does nothing.
13. **Remove:** service worker registration, unapproved third-party scripts, and code left unused by the steps above; template files the app doesn't use (`components/ui/*`, starter screens), keeping `lib/router.tsx`, `tooljet.gen.ts`, `global.d.ts` and `styles/theme.css`/`global.css`. Remove template dependencies no file in `src/` imports, with `code_app_add_dependency` and `remove`, keeping `@tooljet/custom-component-sdk`, `react`, `react-dom`, `tailwindcss-animate` and the build tooling. There is no delete tool: a file you no longer need stays, so leave it unused and list it in the report.

## Phase 4: Verify and hand off

Loop until it passes, fixing the code, never the checks:
- `code_app_build` (typed hooks refreshed, TypeScript and Tailwind build, missing queries, routes or pages, accessibility warnings, security scan). Fix every returned error in one round of writes, then build again.
- `code_app_install` with `verify: true`: build, upload, and a render check of every route in `app.json`. Add `widths: [375, 768]` only if phones or tablets were asked for. It returns the editor URL. `render` may say "not available here: rendering is unverified": then no route was render-checked, so say so in the report and rely on the user's check below.

Report what it returns. Read the render findings: a route that fails to render is a bug to fix, not to report. The render check doesn't run REST queries, so it sees those pages without their data: say so in the report.

**A passing build is not a working app.** Ask the user to open the app in the ToolJet editor and confirm:
- it renders, with no runtime errors (for example "Dynamic require of react": upgrade that dependency);
- each route works;
- the 🤖 browser features from the scan behave.

Fix what they report and run the loop again. If the user edits code in the ToolJet Code panel, `code_app_read_files` brings those edits down before you change anything.

Then write the migration report **in the chat**, and offer to save it as a file if the user has file access: the approved report, what was done, what was verified, everything removed or dropped (each with `file:line` from the source and why, e.g. `document.title`, a catch-all route), and a checklist of what remains for the user, including:
- data sources to create;
- binary assets that need the CLI route, an allowed host or a decision;
- hosts for an admin to allowlist (only those the browser loads directly);
- groups and route permissions to set (in the editor's Access panel: a React builder app shows no pages there);
- ToolJet Database tables to promote to staging and production;
- features dropped or still to rebuild.

Saving the app version (`release_app` saves a draft first) freezes the code: do it only when the user asks. Then add the version and the scan result to the report.

## Rules

- The source folder is read-only. All writes go to the ToolJet app through the MCP tools.
- No secrets in code, in a tool call or in the conversation. No `fetch` to hosts that weren't approved for the allowlist.
- Never invent query, route or page names; they come from `tooljet.gen.ts` and `app.json`.
- Ask before any decision the approved plan doesn't cover. Don't guess.
- Never claim a step succeeded without the tool result that shows it. A build that returns errors, a query whose read check failed or a package that failed the check stops the migration until it is fixed or the user decides.
- Never read credential files or ask the user to paste a token; the connection is already configured.
