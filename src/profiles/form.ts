// A one-time page on this computer where the person types a profile's address and token, so the token never passes through a chat.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SERVER_INFO } from '../brand.js';

const LIFETIME_MS = 10 * 60_000;
/** How long a page that was left (closed, reloaded, navigated away) has to come back before the form ends. */
const RETURN_MS = 3 * 60_000;
const MAX_BODY_BYTES = 16 * 1024;

export interface FormFields {
  profileName: string;
  cloud: boolean;
  url: string;
  uiUrl: string;
  token: string;
}

export interface FormSpec {
  title: string;
  intro: string;
  /** Shown above the fields, e.g. that an edit affects every agent. */
  warning?: string;
  button: string;
  name: string;
  nameEditable: boolean;
  cloud: boolean;
  url: string;
  uiUrl: string;
  /** Filled in hidden; the eye button shows it. */
  token: string;
  tokenPlaceholder: string;
}

/** What the page shows once the form is done: a title, one line, then the details as label and value rows. */
export interface Summary {
  title: string;
  lead: string;
  rows: Array<[string, string]>;
  note: string;
}

/** An error keeps the form open on that field; a summary ends it. */
export type SubmitResult<T> = { error: string; field?: keyof FormFields } | (Summary & { value: T });

export type FormOutcome<T> = { status: 'saved'; value: T } | { status: 'cancelled' | 'expired' | 'replaced' | 'no-browser' };

/** What the agent is told when a form ends without saving. */
export const NOT_SAVED = {
  cancelled: 'Nothing saved: the person cancelled or closed the form.',
  expired: 'Nothing saved: the form expired after 10 minutes.',
  replaced: 'Nothing saved: a newer form replaced this one.',
  'no-browser': 'No browser can open on this computer (for example over SSH).',
} as const;

/** Over SSH or without a display the page would open on the wrong screen, or nowhere. */
function hasLocalBrowser(): boolean {
  if (process.env.SSH_CONNECTION || process.env.SSH_TTY) return false;
  return process.platform !== 'linux' || Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
}

let openBrowser = (url: string): Promise<boolean> =>
  new Promise((done) => {
    const [file, args]: [string, string[]] = process.platform === 'darwin' ? ['open', [url]]
      : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
        : ['xdg-open', [url]];
    // stdio stays ignored: this process's stdout carries the MCP connection.
    const child = spawn(file, args, { stdio: 'ignore', detached: true, windowsHide: true });
    child.on('error', () => done(false));
    child.on('exit', (code) => done(code === 0));
    child.unref();
    // Some openers wait for the browser they started; by now it has opened.
    setTimeout(() => done(true), 3000).unref();
  });

export function setBrowserOpenerForTests(open: (url: string) => Promise<boolean>): void {
  openBrowser = open;
}

let closeOpenForm: (() => void) | undefined;

/** Serve the form on 127.0.0.1, open it as localhost; resolves as soon as it is saved, cancelled or closed, or after 10 minutes. */
export function runForm<T>(
  spec: FormSpec,
  submit: (fields: FormFields) => Promise<SubmitResult<T>>,
  lifetimeMs = LIFETIME_MS,
  returnMs = RETURN_MS
): Promise<FormOutcome<T>> {
  if (!hasLocalBrowser()) return Promise.resolve({ status: 'no-browser' });
  closeOpenForm?.();
  return new Promise((resolve) => {
    const path = `/${randomBytes(24).toString('base64url')}`;
    const nonce = randomBytes(16).toString('base64');
    let busy = false;
    const end = (outcome: FormOutcome<T>) => {
      clearTimeout(timer);
      clearTimeout(gone);
      if (closeOpenForm === replace) closeOpenForm = undefined;
      server.close();
      server.closeAllConnections();
      resolve(outcome);
    };
    const replace = () => end({ status: 'replaced' });
    closeOpenForm = replace;
    const timer = setTimeout(() => end({ status: 'expired' }), lifetimeMs);
    let gone: NodeJS.Timeout | undefined;
    timer.unref();

    const server = createServer((req, res) => {
      handle(req, res).catch(() => {
        if (!res.headersSent) reply(res, 500, { error: 'Something went wrong. Try again.' });
      });
    });

    async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
      // A link that reaches us under another host name came through a rebinding page, not the person's own tab.
      const { port } = server.address() as AddressInfo;
      if (req.headers.host !== `localhost:${port}` && req.headers.host !== `127.0.0.1:${port}`) return reply(res, 403, {});
      // Any request from the page means it is back, so a pending close is off.
      if (req.url === path || req.url?.startsWith(`${path}/`)) clearTimeout(gone);
      if (req.method === 'GET' && req.url === path) {
        res.writeHead(200, {
          ...HEADERS,
          'content-type': 'text/html; charset=utf-8',
          'content-security-policy': `default-src 'none'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        });
        res.end(page(spec, nonce));
        return;
      }
      // JSON only: another site cannot send it here without a preflight this server never answers.
      if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return reply(res, 404, {});
      if (req.url === `${path}/cancel`) return reply(res, 200, {}, () => end({ status: 'cancelled' }));
      if (req.url === `${path}/left`) {
        gone = setTimeout(() => end({ status: 'cancelled' }), returnMs);
        gone.unref();
        return reply(res, 200, {});
      }
      if (req.url === `${path}/here`) return reply(res, 200, {});
      if (req.url !== `${path}/submit`) return reply(res, 404, {});
      if (busy) return reply(res, 409, { error: 'Still checking the last try.' });
      busy = true;
      try {
        const result = await submit(await readFields(req));
        if ('error' in result) return reply(res, 200, result);
        const { value, ...summary } = result;
        reply(res, 200, { done: true, ...summary }, () => end({ status: 'saved', value }));
      } finally {
        busy = false;
      }
    }

    server.listen(0, '127.0.0.1', async () => {
      const opened = await openBrowser(`http://localhost:${(server.address() as AddressInfo).port}${path}`);
      if (!opened) end({ status: 'no-browser' });
    });
    server.on('error', () => end({ status: 'no-browser' }));
  });
}

const HEADERS = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' };

function reply(res: ServerResponse, status: number, body: unknown, then?: () => void): void {
  res.writeHead(status, { ...HEADERS, 'content-type': 'application/json' });
  res.end(JSON.stringify(body), then);
}

async function readFields(req: IncomingMessage): Promise<FormFields> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('Request too large.');
    chunks.push(chunk);
  }
  const raw = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  return { profileName: text(raw.profileName), cloud: raw.cloud !== false, url: text(raw.url), uiUrl: text(raw.uiUrl), token: text(raw.token) };
}

/** HTML-escape a value placed in the page. */
const v = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const svg = (id: string, paths: string, hidden = false) =>
  `<svg id="${id}" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${hidden ? ' hidden' : ''}>${paths}</svg>`;
const EYE = svg('eyeOpen', '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>');
const EYE_OFF = svg('eyeShut', '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6A17.4 17.4 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>', true);

function page(spec: FormSpec, nonce: string): string {
  const logo = SERVER_INFO.icons?.[0]?.src;
  const field = (id: string, label: string, input: string, hint = '') =>
    `<div class="field"><label for="${id}">${label}</label>${input}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${v(spec.title)} · ToolJet MCP</title>
<style nonce="${nonce}">
:root { color-scheme: light dark; --bg: #fff; --text: #0a0a0a; --muted: #666; --line: #d4d4d4; --field: #fff; --soft: #f4f4f4; --strong: #0a0a0a; --on-strong: #fff; --error: #b42318; }
@media (prefers-color-scheme: dark) { :root { --bg: #0a0a0a; --text: #f5f5f5; --muted: #a3a3a3; --line: #3d3d3d; --field: #141414; --soft: #171717; --strong: #f5f5f5; --on-strong: #0a0a0a; --error: #f97066; } }
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--bg); color: var(--text); }
body { font: 15px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 500px; margin: 0 auto; padding: 48px 24px 72px; }
.head { display: flex; align-items: center; gap: 12px; margin: 0 0 12px; }
.head img { width: 36px; height: 36px; border-radius: 9px; flex: none; }
h1 { font-size: 24px; line-height: 1.25; letter-spacing: -0.01em; margin: 0; }
.intro { color: var(--muted); margin: 0 0 28px; }
.note { background: var(--soft); border-left: 3px solid var(--strong); padding: 12px 16px; margin: 0 0 28px; }
.field, fieldset { margin: 0 0 22px; }
fieldset { border: 0; padding: 0; }
label, legend { display: block; font-size: 14px; font-weight: 600; margin: 0 0 8px; padding: 0; }
input[type=text], input[type=url], input[type=password] { width: 100%; height: 44px; padding: 0 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--field); color: inherit; font: inherit; }
input::placeholder { color: var(--muted); }
input:focus-visible, button:focus-visible { outline: 2px solid var(--strong); outline-offset: 2px; }
.choice { display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 500; margin: 0 0 8px; cursor: pointer; }
.choice input { width: 17px; height: 17px; margin: 0; accent-color: var(--strong); }
.hint { font-size: 13px; color: var(--muted); margin-top: 6px; }
.reveal { position: relative; }
.reveal input { padding-right: 52px; }
button.eye { position: absolute; top: 4px; right: 4px; width: 36px; height: 36px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 8px; color: var(--muted); }
button.eye:hover { color: var(--text); }
.error { color: var(--error); font-size: 14px; min-height: 1.5em; margin: -4px 0 16px; }
.actions { display: flex; gap: 12px; }
button { height: 44px; padding: 0 22px; border: 1px solid var(--line); border-radius: 9px; background: transparent; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
button.primary { background: var(--strong); border-color: var(--strong); color: var(--on-strong); }
button:disabled { opacity: .55; cursor: default; }
.lead { font-size: 16px; margin: 0 0 24px; }
.rows { margin: 0 0 20px; border-top: 1px solid var(--line); }
.rows div { display: grid; grid-template-columns: 120px 1fr; gap: 16px; padding: 12px 0; border-bottom: 1px solid var(--line); }
.rows dt { color: var(--muted); }
.rows dd { margin: 0; font-weight: 500; overflow-wrap: anywhere; }
.muted { color: var(--muted); margin: 0 0 28px; }
.closing { display: flex; align-items: center; gap: 16px; }
.count { color: var(--muted); }
.timer { height: 3px; margin-top: 18px; background: var(--line); border-radius: 2px; overflow: hidden; }
.timer span { display: block; height: 100%; width: 100%; background: var(--strong); transition: width 1s linear; }
[hidden] { display: none !important; }
</style>
</head>
<body>
<main>
<div class="head">${logo ? `<img src="${logo}" alt="ToolJet">` : ''}<h1 id="title">${v(spec.title)}</h1></div>
<form id="form" novalidate>
  <p class="intro">${v(spec.intro)}</p>
  ${spec.warning ? `<p class="note" role="note">${v(spec.warning)}</p>` : ''}
  ${spec.nameEditable ? field('profileName', 'Profile name', `<input id="profileName" type="text" value="${v(spec.name)}" autocomplete="off" spellcheck="false" required>`, 'Letters, digits, dot, dash or underscore.') : ''}
  <fieldset>
    <legend>Where is your ToolJet?</legend>
    <label class="choice"><input type="radio" name="where" value="cloud"${spec.cloud ? ' checked' : ''}> ToolJet Cloud (app.tooljet.ai)</label>
    <label class="choice"><input type="radio" name="where" value="self"${spec.cloud ? '' : ' checked'}> Self-hosted</label>
  </fieldset>
  <div id="self"${spec.cloud ? ' hidden' : ''}>
    ${field('url', 'ToolJet URL', `<input id="url" type="url" value="${v(spec.url)}" placeholder="https://tooljet.your-company.com" autocomplete="off">`)}
    ${field('uiUrl', 'UI address, if different (optional)', `<input id="uiUrl" type="url" value="${v(spec.uiUrl)}" placeholder="https://ui.your-company.com" autocomplete="off">`, 'Only if you open ToolJet in the browser at a different address than its URL above.')}
  </div>
  ${field('token', 'Access token', `<div class="reveal"><input id="token" type="password" value="${v(spec.token)}" placeholder="${v(spec.tokenPlaceholder)}" autocomplete="off" spellcheck="false"><button type="button" class="eye" id="eye" aria-label="Show token" aria-pressed="false">${EYE}${EYE_OFF}</button></div>`, 'Create one in ToolJet under Settings → Access tokens, in the workspace you want.')}
  <div id="error" class="error" role="alert"></div>
  <div class="actions">
    <button type="submit" class="primary" id="submit">${v(spec.button)}</button>
    <button type="button" id="cancel">Cancel</button>
  </div>
</form>
<section id="done" hidden aria-live="polite">
  <p id="lead" class="lead"></p>
  <dl id="rows" class="rows"></dl>
  <p id="note" class="muted"></p>
  <div class="closing">
    <button type="button" id="closeTab">Close tab</button>
    <span id="countdown" class="count"></span>
  </div>
  <div class="timer" aria-hidden="true"><span id="timer"></span></div>
</section>
</main>
<script nonce="${nonce}">
const $ = (id) => document.getElementById(id);
const base = location.pathname;
let finished = false;
const send = (action, body) => fetch(base + '/' + action, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }).then((r) => r.json());
const where = () => document.querySelector('input[name=where]:checked').value;
for (const radio of document.querySelectorAll('input[name=where]')) radio.addEventListener('change', () => { $('self').hidden = where() === 'cloud'; });
$('eye').addEventListener('click', () => {
  const show = $('token').type === 'password';
  $('token').type = show ? 'text' : 'password';
  $('eye').setAttribute('aria-pressed', String(show));
  $('eye').setAttribute('aria-label', show ? 'Hide token' : 'Show token');
  $('eyeOpen').toggleAttribute('hidden', show);
  $('eyeShut').toggleAttribute('hidden', !show);
});
const closeTab = () => {
  window.close();
  $('countdown').textContent = 'You can close this tab now.';
};
$('closeTab').addEventListener('click', closeTab);
function finish(summary) {
  finished = true;
  $('form').hidden = true;
  $('done').hidden = false;
  $('title').textContent = summary.title;
  $('lead').textContent = summary.lead;
  for (const [label, value] of summary.rows) {
    const row = document.createElement('div');
    row.append(Object.assign(document.createElement('dt'), { textContent: label }), Object.assign(document.createElement('dd'), { textContent: value }));
    $('rows').append(row);
  }
  $('rows').hidden = !summary.rows.length;
  $('note').textContent = summary.note;
  let left = 10;
  const tick = () => {
    if (left === 0) return closeTab();
    $('countdown').textContent = 'Closes in ' + left + ' s';
    $('timer').style.width = (left - 1) * 10 + '%';
    left -= 1;
    setTimeout(tick, 1000);
  };
  tick();
}
$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('error').textContent = '';
  $('submit').disabled = $('cancel').disabled = true;
  $('submit').textContent = 'Checking…';
  try {
    const name = $('profileName');
    const r = await send('submit', { profileName: name ? name.value : '', cloud: where() === 'cloud', url: $('url').value, uiUrl: $('uiUrl').value, token: $('token').value });
    if (r.done) return finish(r);
    $('error').textContent = r.error;
    const field = r.field && $(r.field);
    if (field && !field.closest('[hidden]')) field.focus();
  } catch {
    $('error').textContent = 'This form is no longer active. Ask the agent to open it again.';
  }
  $('submit').disabled = $('cancel').disabled = false;
  $('submit').textContent = ${JSON.stringify(spec.button)};
});
$('cancel').addEventListener('click', () => {
  send('cancel').catch(() => {});
  finish({ title: 'Cancelled', lead: 'Nothing was saved.', rows: [], note: 'Back in your chat, the agent carries on.' });
});
// A closed tab ends the form 3 minutes later; a reload or Back comes back sooner and keeps it.
addEventListener('pagehide', () => {
  if (!finished) navigator.sendBeacon(base + '/left', new Blob(['{}'], { type: 'application/json' }));
});
addEventListener('pageshow', (event) => {
  if (event.persisted && !finished) send('here').catch(() => {});
});
($('profileName') || $('token')).focus();
</script>
</body>
</html>
`;
}
