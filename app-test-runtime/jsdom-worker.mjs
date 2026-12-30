/*
  Runs one bundled test file in jsdom and prints one JSON line: { results, blockedRequests, loadError? }.
  The bundle arrives on stdin. The runner starts this in its own process (and sandbox) per test file, so a test that
  hangs or exhausts memory only takes this process down.
*/
import { JSDOM, VirtualConsole } from 'jsdom';

const read = async () => {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
};

const code = await read();
const pageErrors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (error) => pageErrors.push(error?.detail instanceof Error ? error.detail : error));

const dom = new JSDOM('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>', {
  runScripts: 'outside-only',
  pretendToBeVisual: true,
  url: 'http://localhost/',
  virtualConsole,
});
const window = dom.window;

// No network: every way a page can reach out fails the way a blocked request fails in a browser.
const blockedRequests = [];
const blocked = (url) => {
  blockedRequests.push(String(url));
  return new window.TypeError('Failed to fetch (network blocked)');
};
window.fetch = (input) => Promise.reject(blocked(input?.url ?? input));
window.XMLHttpRequest = class {
  open(_method, url) {
    this.url = url;
  }
  send() {
    throw blocked(this.url);
  }
  setRequestHeader() {}
  addEventListener() {}
  removeEventListener() {}
  abort() {}
};
window.WebSocket = class {
  constructor(url) {
    throw blocked(url);
  }
};
window.EventSource = class {
  constructor(url) {
    throw blocked(url);
  }
};
window.navigator.sendBeacon = (url) => {
  blocked(url);
  return false;
};

// Browser APIs jsdom does not implement, as no-ops, so components that use them render.
window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
window.IntersectionObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
};
window.matchMedia = (media) => ({
  matches: false,
  media,
  onchange: null,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {
    return false;
  },
});
window.scrollTo = () => {};
window.Element.prototype.scrollTo = function () {};
window.Element.prototype.scrollBy = function () {};
window.Element.prototype.scrollIntoView = function () {};
window.HTMLCanvasElement.prototype.getContext = () => null;
window.addEventListener('error', (event) => pageErrors.push(event.error ?? new Error(event.message)));
window.__tjTakePageErrors = () => pageErrors.splice(0);

const TEXT_LIMIT = 4000;
const cap = (text) => (typeof text === 'string' && text.length > TEXT_LIMIT ? `${text.slice(0, TEXT_LIMIT)}…` : text);
const capResult = (result) =>
  result?.error ? { ...result, error: { ...result.error, message: cap(result.error.message), stack: cap(result.error.stack) } } : result;

// Exits only once the result line is flushed: a pipe takes about 64 KB before a write completes.
const finish = (body) => {
  const line = JSON.stringify({ ...body, loadError: cap(body.loadError), results: (body.results ?? []).map(capResult), blockedRequests });
  process.stdout.write(line + '\n', () => {
    window.close();
    process.exit(0);
  });
  return new Promise(() => {});
};

try {
  window.eval(code);
} catch (error) {
  await finish({ results: [], loadError: String(error?.message ?? error) });
}
if (pageErrors.length) await finish({ results: [], loadError: String(pageErrors[0]?.message ?? pageErrors[0]) });
if (typeof window.__tjRunTests !== 'function') await finish({ results: [], loadError: "it does not import from '@tooljet/app-test'" });
const names = process.argv[2] ? JSON.parse(process.argv[2]) : undefined;
await finish({ results: await window.__tjRunTests(names) });
