import { describe, expect, it, vi } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { main, parseArgs } from '../src/appTestCli.js';
import { runLocalTests, runServiceTests } from '../src/tools/codeApp.js';
import type { TestRun } from '../src/appTestRunner.js';

describe('app-test-cli', () => {
  it('reads a project dir and an optional filter', () => {
    expect(parseArgs(['app'])).toEqual({ projectDir: resolve('app') });
    expect(parseArgs(['app', '--filter', '[{"file":"frontend/src/a.test.tsx","name":"adds"}]'])).toEqual({
      projectDir: resolve('app'),
      filter: [{ file: 'frontend/src/a.test.tsx', name: 'adds' }],
    });
  });

  it('refuses bad arguments', () => {
    expect(parseArgs([])).toHaveProperty('error');
    expect(parseArgs(['app', '--filter'])).toHaveProperty('error');
    expect(parseArgs(['app', '--filter', 'nope'])).toHaveProperty('error');
    expect(parseArgs(['app', '--filter', '[{"name":"x"}]'])).toHaveProperty('error');
    expect(parseArgs(['app', '--other', 'x'])).toHaveProperty('error');
  });

  it('prints the run as one JSON line', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tj-cli-'));
    mkdirSync(join(dir, 'frontend/src'), { recursive: true });
    writeFileSync(join(dir, 'frontend/src/App.tsx'), '');
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      expect(await main([dir])).toBe(0);
      const printed = String(write.mock.calls.at(-1)?.[0]);
      expect(printed.endsWith('\n')).toBe(true);
      expect(JSON.parse(printed)).toMatchObject({ status: 'no_tests', tests: [] });
    } finally {
      write.mockRestore();
    }
  });
});

describe('local test runs', () => {
  it('turns runs away past MCP_APP_TEST_MAX_LOCAL_RUNS, counted across processes on the host', async () => {
    const saved = process.env.MCP_APP_TEST_MAX_LOCAL_RUNS;
    const slots = mkdtempSync(join(tmpdir(), 'tj-test-slots-'));
    process.env.MCP_APP_TEST_MAX_LOCAL_RUNS = '1';
    let finish!: (run: TestRun) => void;
    const slow = () => new Promise<TestRun>((resolveRun) => (finish = resolveRun));
    const passed: TestRun = { status: 'passed', durationMs: 1, tests: [], blockedRequests: [] };
    try {
      const first = runLocalTests(slots, '/a', undefined, slow);
      const second = await runLocalTests(slots, '/b', undefined, async () => passed);
      expect(second).toMatchObject({ status: 'runner_unavailable', error: expect.stringMatching(/Too many test runs/) });
      finish(passed);
      expect(await first).toBe(passed);
      expect(await runLocalTests(slots, '/c', undefined, async () => passed)).toBe(passed);
    } finally {
      if (saved === undefined) delete process.env.MCP_APP_TEST_MAX_LOCAL_RUNS;
      else process.env.MCP_APP_TEST_MAX_LOCAL_RUNS = saved;
      rmSync(slots, { recursive: true, force: true });
    }
  });

  it('counts a slot another live process holds, and takes over one a dead process left', async () => {
    const saved = process.env.MCP_APP_TEST_MAX_LOCAL_RUNS;
    process.env.MCP_APP_TEST_MAX_LOCAL_RUNS = '1';
    const slots = mkdtempSync(join(tmpdir(), 'tj-test-slots-'));
    mkdirSync(join(slots, '.slots'));
    const passed: TestRun = { status: 'passed', durationMs: 1, tests: [], blockedRequests: [] };
    const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
    try {
      writeFileSync(join(slots, '.slots', 'test-0'), String(other.pid));
      expect(await runLocalTests(slots, '/a', undefined, async () => passed)).toMatchObject({ status: 'runner_unavailable' });
      other.kill('SIGKILL');
      await new Promise((resolveExit) => other.once('exit', resolveExit));
      expect(await runLocalTests(slots, '/a', undefined, async () => passed)).toBe(passed);
    } finally {
      other.kill('SIGKILL');
      if (saved === undefined) delete process.env.MCP_APP_TEST_MAX_LOCAL_RUNS;
      else process.env.MCP_APP_TEST_MAX_LOCAL_RUNS = saved;
      rmSync(slots, { recursive: true, force: true });
    }
  });
});

describe('build service test runs', () => {
  it('turns runs away past the workspace limit, while another workspace still runs, and past the host limit', async () => {
    const saved = { ws: process.env.MCP_APP_TEST_MAX_SERVICE_WORKSPACE, all: process.env.MCP_APP_TEST_MAX_SERVICE_GLOBAL };
    process.env.MCP_APP_TEST_MAX_SERVICE_WORKSPACE = '1';
    process.env.MCP_APP_TEST_MAX_SERVICE_GLOBAL = '2';
    const slots = mkdtempSync(join(tmpdir(), 'tj-service-slots-'));
    const passed: TestRun = { status: 'passed', durationMs: 1, tests: [], blockedRequests: [] };
    const finishers: ((run: TestRun) => void)[] = [];
    const slow = () => new Promise<TestRun>((resolveRun) => finishers.push(resolveRun));
    try {
      const a = runServiceTests(slots, 'd.ws-a', '/a', undefined, slow);
      expect(await runServiceTests(slots, 'd.ws-a', '/a2', undefined, async () => passed)).toMatchObject({
        status: 'runner_unavailable',
        error: expect.stringMatching(/this workspace/),
      });
      const b = runServiceTests(slots, 'd.ws-b', '/b', undefined, slow);
      await new Promise((r) => setTimeout(r, 10));
      expect(await runServiceTests(slots, 'd.ws-c', '/c', undefined, async () => passed)).toMatchObject({ status: 'runner_unavailable' });
      finishers.forEach((finish) => finish(passed));
      expect(await a).toBe(passed);
      expect(await b).toBe(passed);
      expect(await runServiceTests(slots, 'd.ws-a', '/a3', undefined, async () => passed)).toBe(passed);
    } finally {
      for (const [name, value] of [['MCP_APP_TEST_MAX_SERVICE_WORKSPACE', saved.ws], ['MCP_APP_TEST_MAX_SERVICE_GLOBAL', saved.all]] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      rmSync(slots, { recursive: true, force: true });
    }
  });

  it('reclaims a slot a dead process left, so crashes never refuse runs for good', async () => {
    const saved = process.env.MCP_APP_TEST_MAX_SERVICE_WORKSPACE;
    process.env.MCP_APP_TEST_MAX_SERVICE_WORKSPACE = '1';
    const slots = mkdtempSync(join(tmpdir(), 'tj-service-slots-'));
    mkdirSync(join(slots, '.slots'));
    const passed: TestRun = { status: 'passed', durationMs: 1, tests: [], blockedRequests: [] };
    const dead = spawn(process.execPath, ['-e', '']);
    await new Promise((resolveExit) => dead.once('exit', resolveExit));
    try {
      writeFileSync(join(slots, '.slots', 'service-test-ws-d.ws-a-0'), String(dead.pid));
      writeFileSync(join(slots, '.slots', 'service-test-0'), String(dead.pid));
      expect(await runServiceTests(slots, 'd.ws-a', '/a', undefined, async () => passed)).toBe(passed);
    } finally {
      if (saved === undefined) delete process.env.MCP_APP_TEST_MAX_SERVICE_WORKSPACE;
      else process.env.MCP_APP_TEST_MAX_SERVICE_WORKSPACE = saved;
      rmSync(slots, { recursive: true, force: true });
    }
  });
});
