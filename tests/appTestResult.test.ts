import { describe, expect, it } from 'vitest';
import { readTestRun } from '../src/appTestResult.js';

describe('readTestRun', () => {
  it('keeps a failure in a second file when the first file fills the result limit', () => {
    const run = readTestRun({
      status: 'failed',
      durationMs: 1,
      blockedRequests: [],
      tests: [
        ...Array.from({ length: 1000 }, (_, i) => ({ file: 'a.test.js', name: `t${i}`, status: 'passed' })),
        { file: 'a.test.js', name: 'skip me', status: 'skipped' },
        { file: 'b.test.js', name: 'breaks', status: 'failed', error: { message: 'boom' } },
      ],
    });
    expect(run?.tests).toHaveLength(1000);
    expect(run?.tests[0]).toMatchObject({ file: 'b.test.js', name: 'breaks', status: 'failed' });
    expect(run).toMatchObject({ truncated: true, totals: { passed: 1000, failed: 1, skipped: 1 } });
  });

  it('leaves a run under the limit as it came', () => {
    const run = readTestRun({ status: 'passed', tests: [{ file: 'a.test.js', name: 'ok', status: 'passed' }] });
    expect(run).not.toHaveProperty('truncated');
    expect(run).not.toHaveProperty('totals');
  });
});
