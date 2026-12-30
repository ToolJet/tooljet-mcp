import type { RunStatus, TestResult, TestRun, TestStatus } from './appTestRunner.js';

/*
  Results printed next to code the app's authors wrote (a test worker's line, the build service's job.testRun) are
  untrusted: they are checked and bounded here before anything uses them.
*/

/** What one test worker reports for its file. */
export interface FileRun {
  results: Omit<TestResult, 'file'>[];
  blockedRequests: string[];
  loadError?: string;
  /** The worker was killed at the per-file time limit. */
  timedOut?: boolean;
  /** The worker ran out of heap or address space. */
  outOfMemory?: boolean;
  /** The sandbox itself could not start: nothing about the app, so the whole run is runner_unavailable. */
  unavailable?: string;
}

export const MAX_RESULTS_PER_FILE = 1000;

const RUN_STATUSES: RunStatus[] = ['passed', 'failed', 'no_tests', 'error', 'timeout', 'runner_unavailable'];
const TEST_STATUSES: TestStatus[] = ['passed', 'failed', 'skipped'];
const text = (value: unknown, max: number): string | undefined => (typeof value === 'string' ? value.slice(0, max) : undefined);

const readResult = (item: unknown): Omit<TestResult, 'file'> | undefined => {
  const t = (item ?? {}) as Record<string, unknown>;
  const name = text(t.name, 1000);
  if (name === undefined || !TEST_STATUSES.includes(t.status as TestStatus)) return undefined;
  const error = t.error && typeof t.error === 'object' ? (t.error as Record<string, unknown>) : undefined;
  const message = text(error?.message, 4000);
  const stack = text(error?.stack, 4000);
  return {
    name,
    status: t.status as TestStatus,
    durationMs: typeof t.durationMs === 'number' && Number.isFinite(t.durationMs) ? t.durationMs : 0,
    ...(message !== undefined ? { error: { message, ...(stack !== undefined ? { stack } : {}) } } : {}),
  };
};

export const MAX_TEST_RESULTS = 1000;

/** At most MAX_TEST_RESULTS results, failures first, with the totals of every result when some were cut. */
export function boundTestResults(all: TestResult[]): Pick<TestRun, 'tests' | 'totals' | 'truncated'> {
  if (all.length <= MAX_TEST_RESULTS) return { tests: all };
  const totals = { passed: 0, failed: 0, skipped: 0 };
  for (const t of all) totals[t.status]++;
  const failed = all.filter((t) => t.status === 'failed');
  const rest = all.filter((t) => t.status !== 'failed');
  return { tests: [...failed, ...rest].slice(0, MAX_TEST_RESULTS), totals, truncated: true };
}

/** A TestRun from the sandbox, checked and bounded: it was printed next to code the app's authors wrote. */
export function readTestRun(value: unknown): TestRun | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const run = value as Record<string, unknown>;
  if (!RUN_STATUSES.includes(run.status as RunStatus) || !Array.isArray(run.tests)) return undefined;
  const all: TestResult[] = [];
  for (const item of run.tests) {
    const file = text((item as Record<string, unknown> | null)?.file, 500);
    const result = readResult(item);
    if (file === undefined || !result) return undefined;
    all.push({ file, ...result });
  }
  const blockedRequests = (Array.isArray(run.blockedRequests) ? run.blockedRequests : [])
    .slice(0, 200)
    .map((url) => text(url, 500))
    .filter((url): url is string => url !== undefined);
  const error = text(run.error, 4000);
  return {
    status: run.status as RunStatus,
    durationMs: typeof run.durationMs === 'number' && Number.isFinite(run.durationMs) ? run.durationMs : 0,
    ...boundTestResults(all),
    blockedRequests,
    ...(error !== undefined ? { error } : {}),
  };
}

/**
 * A test worker's result line, checked: an object with a results array of at most MAX_RESULTS_PER_FILE well-formed
 * tests. Anything else (null, a number, more results than any file declares) is refused, not trimmed.
 */
export function readFileRun(value: unknown): FileRun | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const run = value as Record<string, unknown>;
  if (!Array.isArray(run.results) || run.results.length > MAX_RESULTS_PER_FILE) return undefined;
  const results: Omit<TestResult, 'file'>[] = [];
  for (const item of run.results) {
    const result = readResult(item);
    if (!result) return undefined;
    results.push(result);
  }
  const blockedRequests = (Array.isArray(run.blockedRequests) ? run.blockedRequests : [])
    .slice(0, 200)
    .map((url) => text(url, 500))
    .filter((url): url is string => url !== undefined);
  const loadError = text(run.loadError, 4000);
  return { results, blockedRequests, ...(loadError !== undefined ? { loadError } : {}) };
}
