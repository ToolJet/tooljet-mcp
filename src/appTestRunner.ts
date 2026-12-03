import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

/*
  Runs a Code mode app's own tests (frontend/src/**\/*.test.ts(x)). Each test file is bundled with the app code it
  imports, @tooljet/custom-component-sdk swapped for a mock whose queries answer from the test's mockQuery, and run in
  headless Chrome with no network: DNS resolves nothing, every connection goes to a closed proxy port, and any request
  the page makes is aborted and reported. The app's code never runs on this server; bundling reads files only (no
  build config, no plugin of the project's).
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
  /** Why the run could not complete (bundle error, browser missing, timeout). */
  error?: string;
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
  /** Tests: injected loaders. */
  loadEsbuild?: () => Promise<any | null>;
  loadPlaywright?: () => Promise<any | null>;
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

/** Bundles one test file for the browser, or returns the bundler's error text. */
async function bundle(esbuild: any, projectDir: string, testFile: string): Promise<{ code: string } | { error: string }> {
  const frontend = join(projectDir, 'frontend');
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
      tsconfig: existsSync(join(frontend, 'tsconfig.json')) ? join(frontend, 'tsconfig.json') : undefined,
      nodePaths: [join(frontend, 'node_modules')],
      define: { 'process.env.NODE_ENV': '"development"' },
      banner: { js: 'globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.process = globalThis.process || { env: { NODE_ENV: "development" } };' },
      loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.jpeg': 'dataurl', '.gif': 'dataurl', '.webp': 'dataurl', '.woff': 'empty', '.woff2': 'empty' },
      plugins: [plugin],
    });
    return { code: result.outputFiles[0].text };
  } catch (err: any) {
    const messages = (err?.errors ?? []).map((e: any) => `${e.location ? `${e.location.file}:${e.location.line}: ` : ''}${e.text}`);
    return { error: messages.length ? messages.slice(0, 5).join('\n') : String(err?.message ?? err) };
  }
}

async function launch(pw: any): Promise<any> {
  const args = [
    // No name resolves and every connection goes to a closed port: nothing leaves the machine even if a request
    // slipped past the route handler (WebSockets, workers).
    '--host-resolver-rules=MAP * ~NOTFOUND',
    '--proxy-server=http://127.0.0.1:9',
    '--proxy-bypass-list=<-loopback>',
    '--disable-background-networking',
    '--disable-sync',
    '--no-pings',
    '--disable-domain-reliability',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  ];
  const options: Record<string, unknown> = { headless: true, chromiumSandbox: true, args };
  const executablePath = process.env.MCP_APP_TEST_CHROME || process.env.MCP_RENDER_AUDIT_CHROME;
  if (executablePath) options.executablePath = executablePath;
  else options.channel = process.env.MCP_APP_TEST_CHANNEL || process.env.MCP_RENDER_AUDIT_CHANNEL || 'chrome';
  return pw.chromium.launch(options);
}

export async function runAppTests(projectDir: string, options: RunOptions = {}): Promise<TestRun> {
  const started = Date.now();
  const done = (run: Omit<TestRun, 'durationMs'>): TestRun => ({ ...run, durationMs: Date.now() - started });
  const files = findTestFiles(projectDir);
  if (!files.length) return done({ status: 'no_tests', tests: [], blockedRequests: [] });
  if (!existsSync(join(projectDir, 'frontend', 'node_modules', 'react'))) {
    return done({ status: 'error', tests: [], blockedRequests: [], error: "The project's dependencies are not installed (frontend/node_modules/react is missing): build the app first." });
  }

  const esbuild = await (options.loadEsbuild ?? (() => optional('esbuild')))();
  const pw = await (options.loadPlaywright ?? (() => optional(process.env.MCP_RENDER_AUDIT_PLAYWRIGHT || 'playwright-core')))();
  if (!esbuild || !pw) {
    return done({ status: 'runner_unavailable', tests: [], blockedRequests: [], error: `${!esbuild ? 'esbuild' : 'playwright-core'} is not installed on the MCP host; the tests cannot run` });
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const tests: TestResult[] = [];
  const blocked = new Set<string>();
  let browser: any;
  let timer: NodeJS.Timeout | undefined;
  const work = async (): Promise<Omit<TestRun, 'durationMs'>> => {
    try {
      browser = await launch(pw);
    } catch (err: any) {
      return { status: 'runner_unavailable', tests: [], blockedRequests: [], error: `Chrome could not start on the MCP host: ${String(err?.message ?? err).split('\n')[0]}` };
    }
    for (const file of files) {
      const rel = relative(projectDir, file).split(sep).join('/');
      const picked = options.filter?.length ? options.filter.filter((s) => s.file === rel) : undefined;
      if (picked && !picked.length) continue;
      const names = picked?.some((s) => !s.name) ? undefined : picked?.map((s) => s.name as string);
      const bundled = await bundle(esbuild, projectDir, file);
      if ('error' in bundled) {
        tests.push({ file: rel, name: '(file did not compile)', status: 'failed', durationMs: 0, error: { message: bundled.error } });
        continue;
      }
      const context = await browser.newContext({ serviceWorkers: 'block', offline: false });
      await context.route('**/*', (route: any) => {
        blocked.add(route.request().url());
        return route.abort('blockedbyclient');
      });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on('pageerror', (e: Error) => pageErrors.push(e.message));
      try {
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
        await page.addScriptTag({ content: bundled.code });
        const hasRunner = await page.evaluate(() => typeof (window as any).__tjRunTests === 'function');
        if (!hasRunner) {
          const why = pageErrors[0] ? `it threw while loading: ${pageErrors[0]}` : "it does not import from '@tooljet/app-test'";
          tests.push({ file: rel, name: '(file did not load)', status: 'failed', durationMs: 0, error: { message: `The test file registered no tests: ${why}` } });
          continue;
        }
        if (pageErrors.length) {
          tests.push({ file: rel, name: '(file did not load)', status: 'failed', durationMs: 0, error: { message: `The test file threw while loading: ${pageErrors[0]}` } });
          continue;
        }
        const results: Omit<TestResult, 'file'>[] = await page.evaluate((only: string[] | undefined) => (window as any).__tjRunTests(only), names);
        tests.push(...results.map((r) => ({ file: rel, ...r })));
      } catch (err: any) {
        tests.push({ file: rel, name: '(file crashed)', status: 'failed', durationMs: 0, error: { message: String(err?.message ?? err).split('\n').slice(0, 4).join('\n') } });
      } finally {
        await context.close().catch(() => {});
      }
    }
    const failed = tests.some((t) => t.status === 'failed');
    const ran = tests.some((t) => t.status !== 'skipped');
    return { status: failed ? 'failed' : ran ? 'passed' : 'no_tests', tests, blockedRequests: [...blocked] };
  };
  const timeout = new Promise<Omit<TestRun, 'durationMs'>>((resolveTimeout) => {
    timer = setTimeout(
      () => resolveTimeout({ status: 'timeout', tests, blockedRequests: [...blocked], error: `The tests did not finish in ${Math.round(timeoutMs / 1000)}s` }),
      timeoutMs
    );
  });
  try {
    return done(await Promise.race([work(), timeout]));
  } finally {
    if (timer) clearTimeout(timer);
    await browser?.close().catch(() => {});
  }
}
