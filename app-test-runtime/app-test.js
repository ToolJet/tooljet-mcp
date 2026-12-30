/*
  The test API an app's *.test.tsx files import as '@tooljet/app-test': test/describe/expect, Testing Library's render,
  screen and userEvent, and the query mocks. The runner calls window.__tjRunTests() once the test file has loaded.
*/
import { cleanup, render, screen, within, waitFor, fireEvent, act } from '@testing-library/react';
import userEventLib from '@testing-library/user-event';
import { mockQuery, queryCalls, mockGlobals, mockNavigation, resetMocks } from './sdk-mock.js';

export { render, screen, within, waitFor, fireEvent, act, mockQuery, queryCalls, mockGlobals, mockNavigation };
export const userEvent = userEventLib;

const TEST_TIMEOUT_MS = 10_000;
const registered = [];
const prefix = [];
const rootSuite = { beforeEach: [], afterEach: [], parent: null };
let currentSuite = rootSuite;

export function describe(name, body) {
  prefix.push(name);
  currentSuite = { beforeEach: [], afterEach: [], parent: currentSuite };
  try {
    body();
  } finally {
    prefix.pop();
    currentSuite = currentSuite.parent;
  }
}

export function test(name, fn) {
  registered.push({ name: [...prefix, name].join(' › '), fn, skip: false, suite: currentSuite });
}
test.skip = (name) => registered.push({ name: [...prefix, name].join(' › '), fn: () => {}, skip: true, suite: currentSuite });
export const it = test;

export const beforeEach = (fn) => currentSuite.beforeEach.push(fn);
export const afterEach = (fn) => currentSuite.afterEach.push(fn);

const suiteChain = (suite) => {
  const chain = [];
  for (let s = suite; s; s = s.parent) chain.unshift(s);
  return chain;
};

const takePageError = () => window.__tjTakePageErrors?.()[0];

const show = (value) => {
  if (value instanceof Element) return `<${value.tagName.toLowerCase()}>${value.textContent ? ` "${value.textContent.trim().slice(0, 60)}"` : ''}`;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

const equal = (a, b) => {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => equal(a[k], b[k]));
};

const matchesSubset = (actual, expected) => {
  if (typeof expected !== 'object' || expected === null) return Object.is(actual, expected);
  if (typeof actual !== 'object' || actual === null) return false;
  return Object.keys(expected).every((k) => matchesSubset(actual[k], expected[k]));
};

const text = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const isDisabled = (el) => !!el && (el.disabled === true || el.getAttribute?.('aria-disabled') === 'true' || !!el.closest?.('fieldset[disabled]'));

const matchers = {
  toBe: (a, e) => [Object.is(a, e), `expected ${show(a)} to be ${show(e)}`],
  toEqual: (a, e) => [equal(a, e), `expected ${show(a)} to equal ${show(e)}`],
  toMatchObject: (a, e) => [matchesSubset(a, e), `expected ${show(a)} to match ${show(e)}`],
  toBeTruthy: (a) => [!!a, `expected ${show(a)} to be truthy`],
  toBeFalsy: (a) => [!a, `expected ${show(a)} to be falsy`],
  toBeNull: (a) => [a === null, `expected ${show(a)} to be null`],
  toBeUndefined: (a) => [a === undefined, `expected ${show(a)} to be undefined`],
  toBeDefined: (a) => [a !== undefined, `expected value to be defined`],
  toBeGreaterThan: (a, e) => [a > e, `expected ${show(a)} to be greater than ${show(e)}`],
  toBeLessThan: (a, e) => [a < e, `expected ${show(a)} to be less than ${show(e)}`],
  toContain: (a, e) => [a != null && a.includes(e), `expected ${show(a)} to contain ${show(e)}`],
  toHaveLength: (a, e) => [a?.length === e, `expected length ${a?.length} to be ${e}`],
  toMatch: (a, e) => [typeof a === 'string' && (e instanceof RegExp ? e.test(a) : a.includes(e)), `expected ${show(a)} to match ${show(e)}`],
  toBeInTheDocument: (a) => [!!a && document.body.contains(a), `expected element to be in the document`],
  toBeDisabled: (a) => [isDisabled(a), `expected ${show(a)} to be disabled`],
  toBeEnabled: (a) => [!!a && !isDisabled(a), `expected ${show(a)} to be enabled`],
  toHaveTextContent: (a, e) => [e instanceof RegExp ? e.test(text(a)) : text(a).includes(e), `expected text ${show(text(a))} to contain ${show(e)}`],
  toHaveValue: (a, e) => [a?.value === e || (typeof e === 'number' && Number(a?.value) === e), `expected value ${show(a?.value)} to be ${show(e)}`],
  toBeChecked: (a) => [a?.checked === true || a?.getAttribute?.('aria-checked') === 'true', `expected ${show(a)} to be checked`],
  toThrow: (a, e) => {
    try {
      a();
      return [false, 'expected function to throw'];
    } catch (err) {
      const ok = e === undefined || (e instanceof RegExp ? e.test(err?.message) : String(err?.message).includes(e));
      return [ok, `expected error ${show(err?.message)} to match ${show(e)}`];
    }
  },
};

class AssertionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AssertionError';
  }
}

const build = (actual, negate) =>
  Object.fromEntries(
    Object.entries(matchers).map(([name, check]) => [
      name,
      (...expected) => {
        const [pass, message] = check(actual, ...expected);
        if (pass === negate) throw new AssertionError(negate ? message.replace(/^expected (.*?) to /, 'expected $1 not to ') : message);
      },
    ])
  );

export function expect(actual) {
  const api = build(actual, false);
  api.not = build(actual, true);
  return api;
}

const withTimeout = (promise, ms, label) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} did not finish in ${ms / 1000}s`)), ms))]);

window.__tjRunTests = async (names) => {
  const results = [];
  for (const t of registered) {
    if (names?.length && !names.includes(t.name)) continue;
    if (t.skip) {
      results.push({ name: t.name, status: 'skipped', durationMs: 0 });
      continue;
    }
    const started = performance.now();
    resetMocks();
    const chain = suiteChain(t.suite);
    let failure;
    takePageError();
    try {
      for (const suite of chain) for (const fn of suite.beforeEach) await fn();
      await withTimeout(Promise.resolve().then(t.fn), TEST_TIMEOUT_MS, 'The test');
    } catch (error) {
      failure = error;
    }
    failure ??= takePageError();
    try {
      for (const suite of [...chain].reverse()) for (const fn of suite.afterEach) await fn();
    } catch (error) {
      failure ??= error;
    }
    try {
      cleanup();
    } catch (error) {
      failure ??= error;
    }
    failure ??= takePageError();
    takePageError();
    const durationMs = Math.round(performance.now() - started);
    results.push(
      failure === undefined
        ? { name: t.name, status: 'passed', durationMs }
        : {
            name: t.name,
            status: 'failed',
            durationMs,
            error: {
              message: String(failure?.message ?? failure).slice(0, 2000),
              stack: String(failure?.stack ?? '').split('\n').slice(0, 6).join('\n'),
            },
          }
    );
  }
  return results;
};
