import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { confinedTsconfigRaw, confinementPlugin, testConfinement } from './appTestConfinement.js';
import { boundTestResults, MAX_RESULTS_PER_FILE, readFileRun, type FileRun } from './appTestResult.js';

/*
  Runs a Code mode app's own tests (frontend/src/**\/*.test.ts(x)). Each test file is bundled with the app code it
  imports, @tooljet/custom-component-sdk swapped for a mock whose queries answer from the test's mockQuery, and run in
  jsdom, one sandboxed worker process per file (app-test-runtime/jsdom-worker.mjs). Every request the page makes fails
  as blocked and is reported. Bundling reads files only (no build config, no plugin of the project's).
*/

export type TestStatus = 'passed' | 'failed' | 'skipped';
export interface TestResult {
  file: string;
  name: string;
  status: TestStatus;
  durationMs: number;
  error?: { message: string; stack?: string };
}
export type RunStatus = 'passed' | 'failed' | 'no_tests' | 'error' | 'timeout' | 'runner_unavailable';
export interface TestRun {
  status: RunStatus;
  durationMs: number;
  tests: TestResult[];
  /** Requests the page tried to make; all were blocked. */
  blockedRequests: string[];
  /** Why the run could not complete (runner missing, sandbox unavailable, timeout). */
  error?: string;
  /** Counts of every result, set when tests holds only some of them (failures first). */
  totals?: { passed: number; failed: number; skipped: number };
  truncated?: boolean;
}

export interface TestSelection {
  file: string;
  name?: string;
}

export interface RunOptions {
  /** Only these test files, or these tests by exact name within a file. */
  filter?: TestSelection[];
  /** Whole-run cap, default 5 minutes. */
  timeoutMs?: number;
  /** Per-file cap, default MCP_APP_TEST_FILE_TIMEOUT_MS or 60 s. */
  fileTimeoutMs?: number;
  /** The caller is itself the sandbox (the build service's microVM), so workers may run without nsjail. */
  unsandboxed?: boolean;
  /** Tests: injected loader. */
  loadEsbuild?: () => Promise<any | null>;
}

const RUNTIME_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app-test-runtime');
export const TEST_FILE = /\.test\.(tsx?|jsx?)$/;

const TESTED_TREE = /^frontend\/(src|styles)\/.+\.(tsx?|jsx?|mjs|cjs|css|json|md|svg|txt)$/;
const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

/**
 * A hash of the code a test run sees: frontend/package.json and the files ToolJet stores under frontend/src and
 * frontend/styles, as `path\0sha256(content)\n` in path order. ToolJet computes the same over a version's stored files
 * to tell whether a run tested that version.
 */
export function testedCodeHash(projectDir: string): string {
  const files: string[] = [];
  const walk = (rel: string) => {
    const abs = join(projectDir, rel);
    if (!existsSync(abs)) return;
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else if (TESTED_TREE.test(child)) files.push(child);
    }
  };
  walk('frontend/src');
  walk('frontend/styles');
  if (existsSync(join(projectDir, 'frontend/package.json'))) files.push('frontend/package.json');
  files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return sha256(files.map((rel) => `${rel}\0${sha256(readFileSync(join(projectDir, rel), 'utf8'))}\n`).join(''));
}
export const appTestTypesPath = (): string => join(RUNTIME_DIR, 'app-test.d.ts');
const DEFAULT_TIMEOUT_MS = Number(process.env.MCP_APP_TEST_TIMEOUT_MS ?? 5 * 60_000);

/** A package the runner needs, from the MCP's own install or from node_modules next to app-test-runtime (Docker). */
const optional = async (specifier: string): Promise<any | null> => {
  try {
    return await import(specifier);
  } catch {
    try {
      const path = createRequire(join(RUNTIME_DIR, 'index.js')).resolve(specifier);
      return await import(pathToFileURL(path).href);
    } catch {
      return null;
    }
  }
};

export function findTestFiles(projectDir: string): string[] {
  const src = join(projectDir, 'frontend', 'src');
  if (!existsSync(src)) return [];
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && TEST_FILE.test(entry.name)) out.push(full);
    }
  };
  walk(src);
  return out.sort();
}

const REACT = /^react(-dom)?(\/.*)?$/;

/** Bundles one test file for a browser environment, or returns the bundler's error text. */
async function bundle(esbuild: any, projectDir: string, testFile: string): Promise<{ code: string } | { error: string }> {
  const frontend = join(projectDir, 'frontend');
  const packages = jsdomPackagesDir();
  const confinement = testConfinement(projectDir, [RUNTIME_DIR, join(frontend, 'node_modules'), ...(packages ? [packages] : [])]);
  let tsconfigRaw: { compilerOptions: Record<string, unknown> };
  try {
    tsconfigRaw = confinedTsconfigRaw(confinement, join(frontend, 'tsconfig.json'));
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
  const plugin = {
    name: 'tooljet-app-test',
    setup(build: any) {
      build.onResolve({ filter: /^@tooljet\/custom-component-sdk$/ }, () => ({ path: join(RUNTIME_DIR, 'sdk-mock.js') }));
      build.onResolve({ filter: /^@tooljet\/app-test$/ }, () => ({ path: join(RUNTIME_DIR, 'app-test.js') }));
      // One React for the app, the mock and Testing Library: the app's own.
      build.onResolve({ filter: REACT }, async (args: any) => {
        if (args.pluginData?.fromProject) return undefined;
        const found = await build.resolve(args.path, { kind: args.kind, resolveDir: frontend, pluginData: { fromProject: true } });
        return found.errors.length ? { errors: found.errors } : { path: found.path };
      });
    },
  };
  try {
    const result = await esbuild.build({
      entryPoints: [testFile],
      bundle: true,
      write: false,
      format: 'iife',
      platform: 'browser',
      target: 'es2022',
      jsx: 'automatic',
      sourcemap: false,
      logLevel: 'silent',
      absWorkingDir: frontend,
      tsconfigRaw,
      nodePaths: [join(frontend, 'node_modules')],
      define: { 'process.env.NODE_ENV': '"development"' },
      banner: { js: 'globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.process = globalThis.process || { env: { NODE_ENV: "development" } };' },
      loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.jpeg': 'dataurl', '.gif': 'dataurl', '.webp': 'dataurl', '.woff': 'empty', '.woff2': 'empty' },
      plugins: [confinementPlugin(confinement), plugin],
    });
    return { code: result.outputFiles[0].text };
  } catch (err: any) {
    const messages = (err?.errors ?? []).map((e: any) => `${e.location ? `${e.location.file}:${e.location.line}: ` : ''}${e.text}`);
    return { error: messages.length ? messages.slice(0, 5).join('\n') : String(err?.message ?? err) };
  }
}

let hostedServer = false;

/** Called by the HTTP entry points: a hosted MCP serves many workspaces, so it runs no tests on its own host. */
export function markHostedServer(): void {
  hostedServer = true;
}

/**
 * Why tests may not run on this host, or undefined when they may: MCP_APP_TEST_REQUIRE_SERVICE=1 (set by ToolJet
 * cloud) always refuses; a hosted HTTP MCP refuses unless MCP_APP_TEST_ALLOW_UNSANDBOXED=1 says otherwise. Only the
 * build service's sandbox runs them then. MCP_APP_TEST_NSJAIL does not lift the hosted refusal: cloud VMs rely on
 * this check rather than REQUIRE_SERVICE, so setting nsjail there must not bring host runs back.
 */
export function hostTestRefusal(): string | undefined {
  if (process.env.MCP_APP_TEST_REQUIRE_SERVICE === '1' || (hostedServer && process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED !== '1')) {
    return 'Tests run only in the build service sandbox here, and it is not configured (MCP_CODE_BUILD_WORKER_URL); nothing ran on this server.';
  }
  return undefined;
}

export async function runAppTests(projectDir: string, options: RunOptions = {}): Promise<TestRun> {
  const started = Date.now();
  const done = (run: Omit<TestRun, 'durationMs'>): TestRun => ({ ...run, ...boundTestResults(run.tests), durationMs: Date.now() - started });
  const refusal = options.unsandboxed ? undefined : hostTestRefusal();
  if (refusal) return done({ status: 'runner_unavailable', tests: [], blockedRequests: [], error: refusal });
  const files = findTestFiles(projectDir);
  if (!files.length) return done({ status: 'no_tests', tests: [], blockedRequests: [] });
  if (!existsSync(join(projectDir, 'frontend', 'node_modules', 'react'))) {
    return done({ status: 'error', tests: [], blockedRequests: [], error: "The project's dependencies are not installed (frontend/node_modules/react is missing): build the app first." });
  }

  const esbuild = await (options.loadEsbuild ?? (() => optional('esbuild')))();
  if (!esbuild) return done({ status: 'runner_unavailable', tests: [], blockedRequests: [], error: 'esbuild is not installed on the MCP host; the tests cannot run' });
  const fileTimeoutMs = options.fileTimeoutMs ?? Number(process.env.MCP_APP_TEST_FILE_TIMEOUT_MS ?? 60_000);
  const engine = jsdomEngine(fileTimeoutMs, options.unsandboxed === true);
  if ('unavailable' in engine) return done({ status: 'runner_unavailable', tests: [], blockedRequests: [], error: engine.unavailable });

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const tests: TestResult[] = [];
  const blocked = new Set<string>();
  let timedOut = false;
  let timer: NodeJS.Timeout | undefined;
  const work = async (): Promise<Omit<TestRun, 'durationMs'>> => {
    for (const file of files) {
      if (timedOut) break;
      const rel = relative(projectDir, file).split(sep).join('/');
      const picked = options.filter?.length ? options.filter.filter((s) => s.file === rel) : undefined;
      if (picked && !picked.length) continue;
      const names = picked?.some((s) => !s.name) ? undefined : picked?.map((s) => s.name as string);
      const bundled = await bundle(esbuild, projectDir, file);
      if ('error' in bundled) {
        tests.push({ file: rel, name: '(file did not compile)', status: 'failed', durationMs: 0, error: { message: bundled.error } });
        continue;
      }
      const ran = await engine.runFile(bundled.code, names);
      if (ran.unavailable) return { status: 'runner_unavailable', tests: [], blockedRequests: [...blocked], error: ran.unavailable };
      ran.blockedRequests.forEach((url) => blocked.add(url));
      if (ran.timedOut) {
        const message = `The test file did not finish in ${Math.round(fileTimeoutMs / 1000)}s: a test may wait forever or loop.`;
        tests.push({ file: rel, name: '(file timed out)', status: 'failed', durationMs: fileTimeoutMs, error: { message } });
        continue;
      }
      if (ran.outOfMemory) {
        const message = `The test file ran out of memory (${WORKER_HEAP_MB} MB): a test may build up data without end.`;
        tests.push({ file: rel, name: '(file ran out of memory)', status: 'failed', durationMs: 0, error: { message } });
        continue;
      }
      if (ran.loadError !== undefined) {
        tests.push({ file: rel, name: '(file did not load)', status: 'failed', durationMs: 0, error: { message: `The test file did not load: ${ran.loadError}` } });
        continue;
      }
      tests.push(...ran.results.map((r) => ({ file: rel, ...r })));
    }
    const failed = tests.some((t) => t.status === 'failed');
    const ran = tests.some((t) => t.status !== 'skipped');
    return { status: failed ? 'failed' : ran ? 'passed' : 'no_tests', tests, blockedRequests: [...blocked] };
  };
  const timeout = new Promise<Omit<TestRun, 'durationMs'>>((resolveTimeout) => {
    timer = setTimeout(() => {
      timedOut = true;
      resolveTimeout({ status: 'timeout', tests, blockedRequests: [...blocked], error: `The tests did not finish in ${Math.round(timeoutMs / 1000)}s` });
    }, timeoutMs);
  });
  try {
    return done(await Promise.race([work(), timeout]));
  } finally {
    if (timer) clearTimeout(timer);
    engine.stop();
  }
}

const WORKER_HEAP_MB = Number(process.env.MCP_APP_TEST_HEAP_MB ?? 256);
/** The most a test worker may print; past it the worker is stopped and its file fails. */
const maxWorkerOutputBytes = (): number => Number(process.env.MCP_APP_TEST_MAX_OUTPUT_BYTES) || 8 * 1024 * 1024;
const crashed = (message: string): FileRun => ({ results: [], blockedRequests: [], loadError: message });

/**
 * The command that runs the jsdom worker. Test code is untrusted and jsdom is not a security boundary, so the worker
 * runs inside nsjail (MCP_APP_TEST_NSJAIL: path to the binary) with app-test-runtime/nsjail.cfg: no network, only the
 * Node runtime, system libraries and the test runtime mounted read-only, mapped to nobody. Like RunPy's sandbox, it
 * needs the container to run with an unconfined seccomp profile.
 * Without nsjail the worker still runs under Node's permission model (no file writes, child processes or workers), but
 * that does not stop network access. So it runs only when the caller is itself the sandbox (`unsandboxed`: the build
 * service's microVM) or MCP_APP_TEST_ALLOW_UNSANDBOXED=1 (local development).
 */
function workerCommand(names: string[] | undefined, fileTimeoutMs: number, unsandboxed: boolean): { command: string; args: string[] } | { unavailable: string } {
  const worker = join(RUNTIME_DIR, 'jsdom-worker.mjs');
  const packages = jsdomPackagesDir();
  if (!packages) return { unavailable: 'jsdom is not installed on the MCP host; the tests cannot run' };
  const node = [
    `--max-old-space-size=${WORKER_HEAP_MB}`,
    '--permission',
    `--allow-fs-read=${worker}`,
    `--allow-fs-read=${join(packages, '*')}`,
    worker,
    ...(names?.length ? [JSON.stringify(names)] : []),
  ];
  const nsjail = process.env.MCP_APP_TEST_NSJAIL;
  if (nsjail) {
    const seconds = String(Math.ceil(fileTimeoutMs / 1000));
    const mounts = [...new Set([RUNTIME_DIR, packages])].flatMap((dir) => ['--bindmount_ro', `${dir}:${dir}`]);
    return { command: nsjail, args: ['--config', join(RUNTIME_DIR, 'nsjail.cfg'), ...mounts, '--time_limit', seconds, '--', process.execPath, ...node] };
  }
  if (unsandboxed || (process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED === '1' && !hostTestRefusal())) return { command: process.execPath, args: node };
  return { unavailable: 'The test sandbox (nsjail) is not installed on this server, so the tests cannot run. An admin must install nsjail and set MCP_APP_TEST_NSJAIL.' };
}

/** The node_modules folder jsdom (and its dependencies) load from: the only files the worker may read besides itself. */
function jsdomPackagesDir(): string | undefined {
  try {
    const entry = createRequire(join(RUNTIME_DIR, 'index.js')).resolve('jsdom');
    const at = entry.lastIndexOf(`${sep}node_modules${sep}`);
    return at === -1 ? undefined : entry.slice(0, at + `${sep}node_modules`.length);
  } catch {
    return undefined;
  }
}

/** Runs each test file in its own worker process, killed at the per-file time limit. */
function jsdomEngine(fileTimeoutMs: number, unsandboxed: boolean): { runFile(code: string, names: string[] | undefined): Promise<FileRun>; stop(): void } | { unavailable: string } {
  if (!existsSync(join(RUNTIME_DIR, 'jsdom-worker.mjs'))) return { unavailable: 'The test runtime is not installed on the MCP host' };
  const probe = workerCommand(undefined, fileTimeoutMs, unsandboxed);
  if ('unavailable' in probe) return probe;
  const running = new Set<ReturnType<typeof spawn>>();
  return {
    runFile: (code, names) =>
      new Promise<FileRun>((resolveRun) => {
        const cmd = workerCommand(names, fileTimeoutMs, unsandboxed);
        if ('unavailable' in cmd) return resolveRun(crashed(cmd.unavailable));
        const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, TZ: process.env.TZ, LANG: process.env.LANG };
        const child = spawn(cmd.command, cmd.args, { env, stdio: ['pipe', 'pipe', 'pipe'] });
        running.add(child);
        const maxOutput = maxWorkerOutputBytes();
        let out = '';
        let outBytes = 0;
        let flooded = false;
        let err = '';
        let outOfMemory = false;
        let killed = false;
        child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
          if (flooded) return;
          outBytes += Buffer.byteLength(chunk);
          if (outBytes > maxOutput) {
            flooded = true;
            out = '';
            child.kill('SIGKILL');
            return;
          }
          out += chunk;
        });
        child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
          if (/heap out of memory|Allocation failed|Fatal process out of memory|Cannot allocate memory/i.test(chunk)) outOfMemory = true;
          if (err.length < 2000) err += chunk;
        });
        const startedAt = Date.now();
        const killer = setTimeout(() => {
          killed = true;
          child.kill('SIGKILL');
        }, fileTimeoutMs);
        child.on('error', (e) => {
          clearTimeout(killer);
          running.delete(child);
          resolveRun(crashed(`the test worker could not start: ${e.message}`));
        });
        child.on('close', (code, signal) => {
          clearTimeout(killer);
          running.delete(child);
          if (flooded) return resolveRun(crashed(`the test file printed more than ${Math.max(1, Math.round(maxOutput / 1024))} KB, so it was stopped`));
          const line = out.trim().split('\n').pop() ?? '';
          let parsed: unknown;
          try {
            parsed = JSON.parse(line);
          } catch {
            parsed = undefined;
          }
          if (parsed !== undefined) {
            const results = (parsed as { results?: unknown } | null)?.results;
            if (Array.isArray(results) && results.length > MAX_RESULTS_PER_FILE) {
              return resolveRun(crashed(`the test worker reported more than ${MAX_RESULTS_PER_FILE} results in one file`));
            }
            const read = readFileRun(parsed);
            return resolveRun(read ?? crashed('the test worker reported a result that could not be read'));
          }
          if (/Couldn't launch the child process|clone\(flags=.*failed/.test(err)) {
            return resolveRun({ ...crashed(''), unavailable: 'The test sandbox (nsjail) could not start on the MCP host: like RunPy, it needs the container to run with an unconfined seccomp profile' });
          }
          // nsjail's own time limit ends the worker a moment before the runner's kill would.
          if (killed || Date.now() - startedAt >= fileTimeoutMs - 1000) return resolveRun({ ...crashed(''), timedOut: true });
          if (outOfMemory) return resolveRun({ ...crashed(''), outOfMemory: true });
          const detail = err.split('\n').filter((l) => l.trim() && !/^\[[A-Z]\]\[/.test(l)).slice(0, 3).join(' ');
          return resolveRun(crashed(detail || `the test worker exited (${code ?? signal})`));
        });
        child.stdin.on('error', () => {});
        child.stdin.end(code);
      }),
    stop: () => {
      for (const child of running) child.kill('SIGKILL');
    },
  };
}
