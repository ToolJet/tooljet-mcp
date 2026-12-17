import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildInService, buildServiceUrl, packProject, readCappedText, runTestsInService } from '../src/codeBuildService.js';

/*
  ToolJet cloud builds Code mode apps in the build service's sandbox: the project goes there as a job, this polls it and
  writes back dist/. A failed or unreachable service never falls back to building here.
*/

let dir: string;
const env = { ...process.env };

const bundle = (extra?: (src: string) => void): string => {
  const src = mkdtempSync(join(tmpdir(), 'tj-bundle-src-'));
  writeFileSync(join(src, 'index.js'), 'built in the sandbox');
  writeFileSync(join(src, 'manifest.json'), '{"components":[]}');
  extra?.(src);
  const out = execFileSync('tar', ['-czf', '-', '-C', src, '.']);
  rmSync(src, { recursive: true, force: true });
  return out.toString('base64');
};

/** A build service that answers from a script of job states, recording what it was sent. */
function service(states: object[]) {
  const calls: { method: string; url: string; auth: string | null; body?: Buffer }[] = [];
  let polls = 0;
  const impl = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const auth = new Headers(init?.headers).get('authorization');
    calls.push({ method, url, auth, body: init?.body ? Buffer.from(init.body as Uint8Array) : undefined });
    if (method === 'POST') return new Response(JSON.stringify({ id: 'job-1', status: 'queued' }), { status: 202 });
    if (method === 'DELETE') return Response.json({ deleted: true });
    return Response.json(states[Math.min(polls++, states.length - 1)]);
  }) as typeof fetch;
  return { impl, calls };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tj-service-'));
  writeFileSync(join(dir, 'app.json'), '{"appId":"a"}');
  mkdirSync(join(dir, 'frontend', 'src'), { recursive: true });
  mkdirSync(join(dir, 'frontend', 'node_modules', 'left-pad'), { recursive: true });
  mkdirSync(join(dir, 'frontend', 'dist'), { recursive: true });
  mkdirSync(join(dir, '.tooljet'), { recursive: true });
  writeFileSync(join(dir, 'frontend', 'src', 'App.tsx'), 'export default 1;');
  writeFileSync(join(dir, 'frontend', 'node_modules', 'left-pad', 'index.js'), 'x');
  writeFileSync(join(dir, 'frontend', 'dist', 'index.js'), 'old local build');
  writeFileSync(join(dir, '.tooljet', 'snapshot.json'), '{"secret":"never sent"}');
  process.env.MCP_CODE_BUILD_WORKER_URL = 'https://builds.example/';
  process.env.MCP_CODE_BUILD_WORKER_TOKEN = 't0ken';
  process.env.MCP_CODE_BUILD_WORKER_POLL_MS = '1';
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  process.env = { ...env };
});

describe('the build service', () => {
  it('is used only when its URL is set', () => {
    expect(buildServiceUrl()).toBe('https://builds.example');
    delete process.env.MCP_CODE_BUILD_WORKER_URL;
    expect(buildServiceUrl()).toBeUndefined();
  });

  it('gets app.json and frontend/ only: no node_modules, no dist, no ToolJet snapshot', async () => {
    const listing = execFileSync('tar', ['-tzf', '-'], { input: await packProject(dir) }).toString();
    expect(listing).toContain('app.json');
    expect(listing).toContain('frontend/src/App.tsx');
    expect(listing).not.toContain('node_modules');
    expect(listing).not.toContain('dist');
    expect(listing).not.toContain('snapshot');
  });

  it('builds as a job, polls it, and replaces dist/ with the sandbox bundle', async () => {
    const { impl, calls } = service([
      { status: 'running' },
      { status: 'done', exitCode: 0, output: '\x1b[1;32m✓\x1b[0m TypeScript compiled (0 errors)', location: { CLOUDFLARE_REGION: 'EEUR', CLOUDFLARE_LOCATION: 'waw02' }, bundleTgzBase64: bundle() },
    ]);
    const result = await buildInService(dir, 'development', impl);
    expect(result).toMatchObject({ code: 0, output: '✓ TypeScript compiled (0 errors)', location: 'EEUR waw02' });
    expect(readFileSync(join(dir, 'frontend', 'dist', 'index.js'), 'utf8')).toBe('built in the sandbox');
    expect(calls[0]).toMatchObject({ method: 'POST', url: 'https://builds.example/jobs?env=development', auth: 'Bearer t0ken' });
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(2);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', url: 'https://builds.example/jobs/job-1' });
  });

  it('reports a failed build with its output and keeps the old dist/', async () => {
    const { impl } = service([{ status: 'failed', exitCode: 1, output: 'src/App.tsx:1:1 - error TS2322: nope', error: 'install failed' }]);
    const result = await buildInService(dir, 'production', impl);
    expect(result.code).toBe(1);
    expect(result.output).toContain('error TS2322');
    expect(result.output).toContain('install failed');
    expect(readFileSync(join(dir, 'frontend', 'dist', 'index.js'), 'utf8')).toBe('old local build');
  });

  it('fails closed when the service cannot be reached: nothing is built here', async () => {
    const down = (async () => {
      throw new Error('connect ECONNREFUSED');
    }) as typeof fetch;
    const result = await buildInService(dir, 'production', down);
    expect(result.code).toBe(1);
    expect(result.output).toContain('The build service could not build this app (connect ECONNREFUSED)');
    expect(existsSync(join(dir, 'frontend', 'dist', 'index.js'))).toBe(true);
  });

  it('fails closed on a refused job', async () => {
    const refused = (async () => new Response('unauthorized\n', { status: 401 })) as typeof fetch;
    const result = await buildInService(dir, 'production', refused);
    expect(result).toMatchObject({ code: 1 });
    expect(result.output).toContain('HTTP 401 unauthorized');
  });

  // Review, 2026-11-11: the findings below were each reproduced on the client.
  it('cuts off a request the service never answers at the deadline', async () => {
    process.env.MCP_CODE_BUILD_WORKER_TIMEOUT_MS = '50';
    const stalled = ((_: string | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)))) as typeof fetch;
    const result = await buildInService(dir, 'production', stalled);
    expect(result.code).toBe(1);
    expect(result.output).toContain('did not finish in 1 minutes');
    expect(readFileSync(join(dir, 'frontend', 'dist', 'index.js'), 'utf8')).toBe('old local build');
  });

  it('does not report a "done" job with no bundle as built', async () => {
    const { impl } = service([{ status: 'done', exitCode: 0, output: 'ok' }]);
    const result = await buildInService(dir, 'production', impl);
    expect(result.code).toBe(1);
    expect(result.output).toMatch(/sent no bundle\. The previous build was kept/);
    expect(readFileSync(join(dir, 'frontend', 'dist', 'index.js'), 'utf8')).toBe('old local build');
  });

  it('does not report a "done" job with a failing exit status as built', async () => {
    const { impl } = service([{ status: 'done', exitCode: 2, output: 'vite failed', bundleTgzBase64: bundle() }]);
    const result = await buildInService(dir, 'production', impl);
    expect(result.code).toBe(2);
    expect(readFileSync(join(dir, 'frontend', 'dist', 'index.js'), 'utf8')).toBe('old local build');
  });

  it('refuses a bundle holding a link, and keeps the previous build', async () => {
    const linked = bundle((src) => symlinkSync('/etc/hosts', join(src, 'hosts.txt')));
    const { impl } = service([{ status: 'done', exitCode: 0, output: 'ok', bundleTgzBase64: linked }]);
    const result = await buildInService(dir, 'production', impl);
    expect(result.code).toBe(1);
    expect(result.output).toMatch(/link\(s\) or special file\(s\), which are refused/);
    expect(readFileSync(join(dir, 'frontend', 'dist', 'index.js'), 'utf8')).toBe('old local build');
    expect(existsSync(join(dir, 'frontend', 'dist', 'hosts.txt'))).toBe(false);
    expect(readdirSync(join(dir, 'frontend')).filter((name) => name.startsWith('.dist-incoming-'))).toEqual([]);
    expect(lstatSync(join(dir, 'frontend', 'dist')).isDirectory()).toBe(true);
  });
});

describe('tests in the build service', () => {
  const testRun = {
    status: 'failed',
    durationMs: 812,
    tests: [
      { file: 'frontend/src/a.test.tsx', name: 'adds', status: 'passed', durationMs: 4 },
      { file: 'frontend/src/a.test.tsx', name: 'saves', status: 'failed', durationMs: 9, error: { message: 'expected 1 to be 2' } },
    ],
    blockedRequests: ['https://example.com/x'],
  };

  it('sends a kind=test job with the filter and returns its test run', async () => {
    const { impl, calls } = service([{ status: 'running' }, { status: 'done', exitCode: 0, output: 'installed', testRun }]);
    const filter = [{ file: 'frontend/src/a.test.tsx', name: 'saves' }];
    const run = await runTestsInService(dir, filter, impl);
    expect(run).toEqual(testRun);
    expect(calls[0]).toMatchObject({ method: 'POST', auth: 'Bearer t0ken' });
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe('/jobs');
    expect(url.searchParams.get('kind')).toBe('test');
    expect(JSON.parse(url.searchParams.get('filter')!)).toEqual(filter);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', url: 'https://builds.example/jobs/job-1' });
  });

  it('sends no filter for a full run', async () => {
    const { impl, calls } = service([{ status: 'done', exitCode: 0, testRun }]);
    await runTestsInService(dir, undefined, impl);
    expect(calls[0]!.url).toBe('https://builds.example/jobs?kind=test');
  });

  it('reports a job that could not run the tests (an install that failed) as an error', async () => {
    const { impl } = service([{ status: 'failed', exitCode: 1, output: 'npm ERR! lockfile out of date' }]);
    const run = await runTestsInService(dir, undefined, impl);
    expect(run.status).toBe('error');
    expect(run.error).toContain('lockfile out of date');
    expect(run.tests).toEqual([]);
  });

  it('reports a done job with no test run as an error', async () => {
    const { impl } = service([{ status: 'done', exitCode: 0, output: 'ok' }]);
    const run = await runTestsInService(dir, undefined, impl);
    expect(run.status).toBe('error');
  });

  it('refuses a test run that does not read as one', async () => {
    const { impl } = service([{ status: 'done', exitCode: 0, testRun: { status: 'great', tests: [] } }]);
    const run = await runTestsInService(dir, undefined, impl);
    expect(run).toMatchObject({ status: 'error', error: expect.stringMatching(/could not be read/) });
  });

  it('bounds what it keeps from the sandbox', async () => {
    const long = 'x'.repeat(10_000);
    const { impl } = service([
      { status: 'done', exitCode: 0, testRun: { ...testRun, tests: [{ ...testRun.tests[1], error: { message: long }, extra: 1 }], blockedRequests: [long, 3] } },
    ]);
    const run = await runTestsInService(dir, undefined, impl);
    expect(run.tests[0]!.error!.message).toHaveLength(4000);
    expect(run.tests[0]).not.toHaveProperty('extra');
    expect(run.blockedRequests).toEqual(['x'.repeat(500)]);
  });

  it('reports an unreachable service as runner_unavailable: nothing runs here', async () => {
    const down = (async () => {
      throw new Error('connect ECONNREFUSED');
    }) as typeof fetch;
    const run = await runTestsInService(dir, undefined, down);
    expect(run.status).toBe('runner_unavailable');
    expect(run.error).toContain('The build service could not run the tests (connect ECONNREFUSED)');
  });

  it('reports a job past the test deadline as a timeout, whatever the build deadline', async () => {
    process.env.MCP_CODE_BUILD_WORKER_TIMEOUT_MS = '600000';
    process.env.MCP_CODE_BUILD_WORKER_TEST_TIMEOUT_MS = '50';
    const stalled = ((_: string | URL, init?: RequestInit) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)))) as typeof fetch;
    const run = await runTestsInService(dir, undefined, stalled);
    expect(run.status).toBe('timeout');
    expect(run.error).toContain('the test run did not finish in 1 minutes');
  });
});

describe('replies from the build service', () => {
  it('stops reading a reply that grows past the cap, with no Content-Length', async () => {
    let pulled = 0;
    const res = new Response(
      new ReadableStream({
        pull(controller) {
          pulled += 1;
          controller.enqueue(new Uint8Array(64 * 1024).fill(32));
        },
      })
    );
    await expect(readCappedText(res, 1024 * 1024)).rejects.toThrow(/larger than 1024 KB/);
    expect(pulled).toBeLessThan(20);
  });

  it('refuses a reply whose Content-Length is over the cap without reading it', async () => {
    const res = new Response('x'.repeat(10), { headers: { 'content-length': '999999' } });
    await expect(readCappedText(res, 100)).rejects.toThrow(/larger than/);
  });
});
