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
virtualConsole.on('jsdomError', (error) => pageErrors.push(String(error?.message ?? error)));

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

const finish = (body) => {
  process.stdout.write(JSON.stringify({ ...body, blockedRequests }) + '\n');
  window.close();
  process.exit(0);
};

try {
  window.eval(code);
} catch (error) {
  finish({ results: [], loadError: String(error?.message ?? error) });
}
if (pageErrors.length) finish({ results: [], loadError: pageErrors[0] });
if (typeof window.__tjRunTests !== 'function') finish({ results: [], loadError: "it does not import from '@tooljet/app-test'" });
const names = process.argv[2] ? JSON.parse(process.argv[2]) : undefined;
finish({ results: await window.__tjRunTests(names) });
