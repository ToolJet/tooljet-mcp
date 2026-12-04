import { execFile, execFileSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { RunStatus, TestResult, TestRun, TestSelection, TestStatus } from './appTestRunner.js';

const run = promisify(execFile);

/*
  Code mode builds in a sandbox (ToolJet cloud). With MCP_CODE_BUILD_WORKER_URL set, a build of an app's code (its
  dependency install and the bundler, which loads the project's build config and so runs code the app's authors wrote)
  never runs on this server: the project goes to the build service, which builds it in a fresh microVM with no secrets
  and no network but the npm registry, and sends back dist/. Unset (self-hosted), builds run here as before.
  App tests go the same way (a kind=test job): the service installs the project and runs app-test-cli in the microVM.

  The service takes a job and answers at once; this polls it, so no request is held open for a build's length.
  Nothing from ToolJet crosses: no credential, no snapshot, only app.json and frontend/ without node_modules or dist.
*/

export type BuildEnv = 'production' | 'development';

export interface ServiceBuild {
  code: number;
  output: string;
  /** Where the job ran, for the build result. */
  location?: string;
  ms: number;
}

interface Job {
  status: 'queued' | 'running' | 'done' | 'failed';
  exitCode?: number;
  output?: string;
  error?: string;
  cliVersion?: string;
  location?: { CLOUDFLARE_LOCATION?: string; CLOUDFLARE_REGION?: string };
  bundleTgzBase64?: string;
  /** kind=test: the TestRun app-test-cli printed. */
  testRun?: unknown;
}

export const buildServiceUrl = (): string | undefined => process.env.MCP_CODE_BUILD_WORKER_URL?.trim().replace(/\/+$/, '') || undefined;

const POLL_MS = Number(process.env.MCP_CODE_BUILD_WORKER_POLL_MS ?? 1500);
const buildDeadlineMs = (): number => Number(process.env.MCP_CODE_BUILD_WORKER_TIMEOUT_MS ?? 10 * 60_000);
/** Under ToolJet's own limit on a test run (TOOLJET_APP_TEST_TIMEOUT_MS, 6 minutes), so the job is ended and reported here first. */
const testDeadlineMs = (): number => Number(process.env.MCP_CODE_BUILD_WORKER_TEST_TIMEOUT_MS ?? 5 * 60_000);

const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '');

/** The project as the service builds it: app.json and frontend/, never node_modules, dist or anything else. */
export async function packProject(dir: string): Promise<Buffer> {
  const { stdout } = await run(
    'tar',
    ['-czf', '-', '--exclude=node_modules', '--exclude=frontend/dist', '-C', dir, 'app.json', 'frontend'],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, env: { PATH: process.env.PATH ?? '/usr/bin:/bin', COPYFILE_DISABLE: '1' } }
  );
  return stdout as unknown as Buffer;
}

type JobOutcome = { job: Job } | { failure: string; late: boolean };

/**
 * Sends the project as a job (POST /jobs?<query>), polls it until it is done or failed, and deletes it. Every request
 * carries the deadline, so a request the service never answers is cut off by it, not waited on.
 */
async function runJob(dir: string, query: string, noun: 'build' | 'test run', limitMs: number, fetchImpl: typeof fetch): Promise<JobOutcome> {
  const base = buildServiceUrl();
  if (!base) throw new Error('MCP_CODE_BUILD_WORKER_URL is not set');
  const headers = { authorization: `Bearer ${process.env.MCP_CODE_BUILD_WORKER_TOKEN ?? ''}` };
  const deadline = Date.now() + limitMs;
  const bounded = (init: RequestInit = {}): RequestInit => ({ ...init, signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) });
  const late = `the ${noun} did not finish in ${Math.max(1, Math.round(limitMs / 60_000))} minutes`;
  const failed = (error: unknown): JobOutcome => {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return { failure: timedOut ? late : error instanceof Error ? error.message : String(error), late: timedOut };
  };

  let id: string;
  try {
    const body = await packProject(dir);
    const res = await fetchImpl(`${base}/jobs?${query}`, bounded({ method: 'POST', headers: { ...headers, 'content-type': 'application/gzip' }, body: new Uint8Array(body) }));
    if (res.status !== 202) return { failure: `HTTP ${res.status} ${(await res.text()).trim().slice(0, 200)}`, late: false };
    id = ((await res.json()) as { id: string }).id;
  } catch (error) {
    return failed(error);
  }

  try {
    for (;;) {
      const res = await fetchImpl(`${base}/jobs/${id}`, bounded({ headers }));
      if (!res.ok) return { failure: `HTTP ${res.status} reading ${noun} ${id}`, late: false };
      const job = (await res.json()) as Job;
      if (job.status === 'done' || job.status === 'failed') return { job };
      if (Date.now() + POLL_MS > deadline) return { failure: `${noun} ${id}: ${late}`, late: true };
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  } catch (error) {
    return failed(error);
  } finally {
    // The service drops an unread result after 10 minutes anyway.
    void fetchImpl(`${base}/jobs/${id}`, { method: 'DELETE', headers }).catch(() => undefined);
  }
}

const jobOutput = (job: Job): string => strip([job.output ?? '', job.error ? `\n${job.error}` : ''].join('')).trim();

/**
 * Builds the project in the sandbox: `tooljet app install --frozen`, then `tooljet library build --env <env>`. On
 * success dist/ is replaced with the sandbox's. The result reads like a local `library build` (its output, exit code).
 */
export async function buildInService(dir: string, env: BuildEnv, fetchImpl: typeof fetch = fetch): Promise<ServiceBuild> {
  const started = Date.now();
  const outcome = await runJob(dir, `env=${env}`, 'build', buildDeadlineMs(), fetchImpl);
  if ('failure' in outcome) {
    return {
      code: 1,
      ms: Date.now() - started,
      output: `The build service could not build this app (${outcome.failure}). Nothing was built here: try the build again in a minute.`,
    };
  }
  const { job } = outcome;
  const output = jobOutput(job);
  const location = [job.location?.CLOUDFLARE_REGION, job.location?.CLOUDFLARE_LOCATION].filter(Boolean).join(' ') || undefined;
  const failedCode = job.exitCode && job.exitCode > 0 ? job.exitCode : 1;
  // A build succeeds only with a passing exit status and a bundle that replaced dist/: a "done" with no bundle, or a
  // failing status, leaves dist/ holding the previous build.
  if (job.status !== 'done' || (job.exitCode ?? 0) !== 0) return { code: failedCode, output, location, ms: Date.now() - started };
  const refused = job.bundleTgzBase64
    ? writeDist(join(dir, 'frontend'), Buffer.from(job.bundleTgzBase64, 'base64'))
    : 'the build service sent no bundle';
  if (refused) {
    return { code: failedCode, output: `${output}\n${refused}. The previous build was kept; try the build again.`.trim(), location, ms: Date.now() - started };
  }
  return { code: 0, output, location, ms: Date.now() - started };
}

/**
 * Runs the project's tests in the sandbox (a kind=test job): `tooljet app install --frozen`, then app-test-cli, whose
 * TestRun comes back as job.testRun. The app's code and its tests never run on this server.
 */
export async function runTestsInService(dir: string, filter: TestSelection[] | undefined, fetchImpl: typeof fetch = fetch): Promise<TestRun> {
  const started = Date.now();
  const empty = (status: RunStatus, error: string): TestRun => ({ status, durationMs: Date.now() - started, tests: [], blockedRequests: [], error });
  const query = `kind=test${filter?.length ? `&filter=${encodeURIComponent(JSON.stringify(filter))}` : ''}`;
  const outcome = await runJob(dir, query, 'test run', testDeadlineMs(), fetchImpl);
  if ('failure' in outcome) {
    return outcome.late
      ? empty('timeout', `The tests did not finish in the build service (${outcome.failure}).`)
      : empty('runner_unavailable', `The build service could not run the tests (${outcome.failure}). Nothing ran here: try again in a minute.`);
  }
  const { job } = outcome;
  if (job.status !== 'done' || (job.exitCode ?? 0) !== 0 || job.testRun === undefined) {
    const output = jobOutput(job);
    return empty('error', `The build service could not run the tests${output ? `: ${output.slice(-2000)}` : ''}`);
  }
  return readTestRun(job.testRun) ?? empty('error', 'The build service sent a test result that could not be read');
}

const RUN_STATUSES: RunStatus[] = ['passed', 'failed', 'no_tests', 'error', 'timeout', 'runner_unavailable'];
const TEST_STATUSES: TestStatus[] = ['passed', 'failed', 'skipped'];
const text = (value: unknown, max: number): string | undefined => (typeof value === 'string' ? value.slice(0, max) : undefined);

/** A TestRun from the sandbox, checked and bounded: it was printed next to code the app's authors wrote. */
function readTestRun(value: unknown): TestRun | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const run = value as Record<string, unknown>;
  if (!RUN_STATUSES.includes(run.status as RunStatus) || !Array.isArray(run.tests)) return undefined;
  const tests: TestResult[] = [];
  for (const item of run.tests.slice(0, 1000)) {
    const t = (item ?? {}) as Record<string, unknown>;
    const file = text(t.file, 500);
    const name = text(t.name, 1000);
    if (file === undefined || name === undefined || !TEST_STATUSES.includes(t.status as TestStatus)) return undefined;
    const error = t.error && typeof t.error === 'object' ? (t.error as Record<string, unknown>) : undefined;
    const message = text(error?.message, 4000);
    const stack = text(error?.stack, 4000);
    tests.push({
      file,
      name,
      status: t.status as TestStatus,
      durationMs: typeof t.durationMs === 'number' && Number.isFinite(t.durationMs) ? t.durationMs : 0,
      ...(message !== undefined ? { error: { message, ...(stack !== undefined ? { stack } : {}) } } : {}),
    });
  }
  const blockedRequests = (Array.isArray(run.blockedRequests) ? run.blockedRequests : [])
    .slice(0, 200)
    .map((url) => text(url, 500))
    .filter((url): url is string => url !== undefined);
  const error = text(run.error, 4000);
  return {
    status: run.status as RunStatus,
    durationMs: typeof run.durationMs === 'number' && Number.isFinite(run.durationMs) ? run.durationMs : 0,
    tests,
    blockedRequests,
    ...(error !== undefined ? { error } : {}),
  };
}

/** What a bundle entry may be: a regular file or a folder, never a link or a device (`tar -tv` type letter). */
const ENTRY = /^[-d]/;

/** Files and folders under `root` that are not plain files or folders: links, devices, sockets. */
function irregularEntries(root: string, at = root): string[] {
  return readdirSync(at, { withFileTypes: true }).flatMap((entry) => {
    const full = join(at, entry.name);
    const stat = lstatSync(full);
    if (stat.isDirectory()) return irregularEntries(root, full);
    return stat.isFile() ? [] : [full.slice(root.length + 1)];
  });
}

/**
 * Replaces frontend/dist/ with the sandbox's bundle, or returns why it would not. The bundle is made by code the app's
 * authors wrote (its build config runs in the sandbox), so it is untrusted: a link in it could make the later upload read
 * a file of this server (review, 2026-11-11). Only plain files and folders are accepted, checked in the archive listing
 * before anything is unpacked and again on disk; tar refuses absolute names and `..`. It is unpacked beside dist/ and
 * swapped in only when it passes, so a refused bundle leaves the previous build in place.
 */
function writeDist(frontend: string, tgz: Buffer): string | undefined {
  const scratch = mkdtempSync(join(tmpdir(), 'tj-dist-'));
  const incoming = mkdtempSync(join(frontend, '.dist-incoming-'));
  try {
    const file = join(scratch, 'bundle.tgz');
    writeFileSync(file, tgz);
    let listing: string;
    try {
      listing = execFileSync('tar', ['-tvzf', file], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString();
    } catch {
      return 'the bundle from the build service could not be read';
    }
    const lines = listing.split('\n').filter(Boolean);
    const bad = lines.filter((line) => !ENTRY.test(line) || / link to | -> /.test(line));
    if (bad.length) return `the bundle from the build service holds ${bad.length} link(s) or special file(s), which are refused (${bad[0]!.trim().slice(0, 160)})`;
    if (!lines.some((line) => line.startsWith('-'))) return 'the bundle from the build service is empty';
    execFileSync('tar', ['-xzf', file, '-C', incoming, '--no-same-owner'], { stdio: 'pipe' });
    const irregular = irregularEntries(incoming);
    if (irregular.length) return `the bundle from the build service holds links or special files (${irregular.slice(0, 3).join(', ')}), which are refused`;
    const dist = join(frontend, 'dist');
    rmSync(dist, { recursive: true, force: true });
    renameSync(incoming, dist);
    return undefined;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(incoming, { recursive: true, force: true });
  }
}
