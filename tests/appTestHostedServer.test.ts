import { afterEach, describe, expect, it } from 'vitest';
import { hostTestRefusal, markHostedServer } from '../src/appTestRunner.js';

describe('a hosted HTTP MCP', () => {
  const saved = process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED;
  afterEach(() => {
    if (saved === undefined) delete process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED;
    else process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED = saved;
  });

  it('runs no tests on its own host unless MCP_APP_TEST_ALLOW_UNSANDBOXED=1 says so', () => {
    delete process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED;
    expect(hostTestRefusal()).toBeUndefined();
    markHostedServer();
    expect(hostTestRefusal()).toMatch(/build service/);
    process.env.MCP_APP_TEST_ALLOW_UNSANDBOXED = '1';
    expect(hostTestRefusal()).toBeUndefined();
  });
});
