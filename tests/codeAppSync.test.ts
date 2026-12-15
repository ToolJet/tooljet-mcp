import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { codeContext, DEPLOYMENT, WORKSPACE } from './codeContext.js';
import {
  changedLines,
  codeAppInstallTool,
  codeAppReadFilesTool,
  codeAppWriteFilesTool,
  findHint,
  resetCodeSessionForTests,
} from '../src/tools/codeApp.js';

/*
  A fake CLI with a stored copy of the code on "ToolJet" (FAKE_STORE: frontend/ plus store.json { revision }), numbered
  like the server: per version, so a new draft can sit at the same revision number as the project. source-pull skips
  when the numbers match, as the real one does; dev --once uploads the project and bumps the stored revision.
*/
const FAKE_CLI = `
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_CLI_LOG, JSON.stringify(args) + '\\n');
const store = process.env.FAKE_STORE;
const meta = path.join(store, 'store.json');
const local = path.join(process.cwd(), '.tooljet', 'source.json');
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {});
if (args[1] === 'check') { console.log(JSON.stringify({ problems: [], security: { gate: 'pass', counts: {}, findings: [] } })); process.exit(0); }
if (args[1] === 'source-pull') {
  const stored = read(meta);
  if (stored.revision === undefined) { console.log('No source is stored on ToolJet for this version yet'); process.exit(0); }
  if (read(local).revision === stored.revision) { console.log('Already at revision ' + stored.revision + ' (owner platform)'); process.exit(0); }
  if (process.env.FAKE_PULL_LOCAL_CHANGES && !args.includes('--force')) {
    console.log("Not pulled. These files differ from ToolJet's code (revision " + stored.revision + ") and a pull would overwrite them:");
    process.exit(1);
  }
  fs.cpSync(path.join(store, 'frontend'), path.join(process.cwd(), 'frontend'), { recursive: true });
  fs.mkdirSync(path.dirname(local), { recursive: true });
  fs.writeFileSync(local, JSON.stringify({ revision: stored.revision, owner: 'platform' }));
  console.log('Pulled revision ' + stored.revision + ' (owner platform): 1 files written, 0 removed');
  process.exit(0);
}
if (args[1] === 'dev') {
  const revision = (read(meta).revision ?? 0) + 1;
  fs.rmSync(path.join(store, 'frontend'), { recursive: true, force: true });
  fs.cpSync(path.join(process.cwd(), 'frontend'), path.join(store, 'frontend'), { recursive: true });
  fs.writeFileSync(meta, JSON.stringify({ revision }));
  fs.mkdirSync(path.dirname(local), { recursive: true });
  fs.writeFileSync(local, JSON.stringify({ revision, owner: 'platform' }));
  console.log('Open: http://localhost/editor');
  process.exit(0);
}
console.log('ok');
`;

const QUEUE = (header: string, button: string) =>
  [
    'export function QueuePage() {',
    '  return (',
    '    <div>',
    `      <header className="${header} px-4 py-3">`,
    '        <h1>Queue</h1>',
    `        <button>${button}</button>`,
    '      </header>',
    '    </div>',
    '  );',
    '}',
    '',
  ].join('\n');

// Maintenance request tracker (2026-11-02): the user set the Queue header to Muted in the Style inspector, saved the
// version, and asked for a button rename. The agent rewrote the file from its old copy and the Muted header was lost.
describe('Code mode edits start from the stored code', () => {
  let dir: string;
  const env = { ...process.env };
  const project = () => join(dir, 'apps', DEPLOYMENT, WORKSPACE, 'desk');
  const store = () => join(dir, 'store');
  const queue = 'frontend/src/App/QueuePage.tsx';
  const text = (r: any) => r.content[0].text as string;
  const json = (r: any) => JSON.parse(text(r));
  const write = (args: Record<string, unknown>) => codeAppWriteFilesTool(codeContext()).handler({ name: 'desk', ...args } as any);
  const read = (paths: string[]) => codeAppReadFilesTool(codeContext()).handler({ name: 'desk', paths } as any);
  const install = () => codeAppInstallTool(codeContext()).handler({ name: 'desk' } as any);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tj-mcp-sync-'));
    writeFileSync(join(dir, 'cli.js'), FAKE_CLI);
    writeFileSync(join(dir, 'cli.log'), '');
    mkdirSync(join(project(), 'frontend', 'src', 'App'), { recursive: true });
    mkdirSync(store(), { recursive: true });
    writeFileSync(join(project(), 'app.json'), JSON.stringify({ appId: 'app-1' }));
    Object.assign(process.env, { TOOLJET_CLI: join(dir, 'cli.js'), TOOLJET_CODE_APP_ROOT: join(dir, 'apps'), FAKE_CLI_LOG: join(dir, 'cli.log'), FAKE_STORE: store() });
    resetCodeSessionForTests();
  });
  afterEach(() => {
    process.env = { ...env };
    rmSync(dir, { recursive: true, force: true });
    resetCodeSessionForTests();
  });

  /** The user's Save version and Style inspector edit: a new draft whose stored revision number equals the project's. */
  const userEditsTheDraft = () => {
    const revision = JSON.parse(readFileSync(join(store(), 'store.json'), 'utf8')).revision;
    writeFileSync(join(store(), queue), QUEUE('bg-muted', 'Report an issue'));
    writeFileSync(join(store(), 'store.json'), JSON.stringify({ revision })); // same number, new content
  };

  it('a user edit between two agent turns survives the second turn', async () => {
    // Turn 1: the agent builds the screen and installs it (stored revision 1).
    expect((await write({ files: [{ path: queue, content: QUEUE('bg-card', 'Report an issue') }] })).isError).toBeFalsy();
    expect((await install()).isError).toBeFalsy();
    userEditsTheDraft();

    // Turn 2, a new build: writing from its old copy is refused; the stored code is what it reads.
    resetCodeSessionForTests();
    const stale = await write({ files: [{ path: queue, content: QUEUE('bg-card', 'Report a problem') }] });
    expect(stale.isError).toBe(true);
    expect(text(stale)).toMatch(/has not been read in this build: read it/);
    const current = json(await read([queue])).files[queue];
    expect(current).toContain('bg-muted');
    expect((await write({ edits: [{ path: queue, find: 'Report an issue', replace: 'Report a problem' }] })).isError).toBeFalsy();
    await install();

    const stored = readFileSync(join(store(), queue), 'utf8');
    expect(stored).toContain('bg-muted'); // the user's edit
    expect(stored).toContain('Report a problem'); // the requested change
    expect(changedLines(QUEUE('bg-muted', 'Report an issue'), stored)).toBe(2); // one line out, one line in
  });

  it('refuses a write when the file changed in the editor after the agent read it', async () => {
    await write({ files: [{ path: queue, content: QUEUE('bg-card', 'Report an issue') }] });
    await install();
    resetCodeSessionForTests();
    await read([queue]);
    // The user edits in the Code panel while the agent works: a newer stored revision.
    writeFileSync(join(store(), queue), QUEUE('bg-muted', 'Report an issue'));
    writeFileSync(join(store(), 'store.json'), JSON.stringify({ revision: 5 }));
    const result = await write({ edits: [{ path: queue, find: 'Report an issue', replace: 'Report a problem' }] });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/changed on ToolJet \(an edit in the editor\) since you read it/);
    expect(readFileSync(join(project(), queue), 'utf8')).toContain('bg-muted'); // pulled, not overwritten
    // After reading again the same edit applies, on top of the user's change.
    await read([queue]);
    expect((await write({ edits: [{ path: queue, find: 'Report an issue', replace: 'Report a problem' }] })).isError).toBeFalsy();
    expect(readFileSync(join(project(), queue), 'utf8')).toMatch(/bg-muted[\s\S]*Report a problem/);
  });

  it('refuses a whole-file rewrite of an existing file for a small change, unless rewrite is asked for', async () => {
    const big = Array.from({ length: 60 }, (_, i) => `const line${i} = ${i};`).join('\n');
    await write({ files: [{ path: queue, content: big }] });
    await install(); // the app now has stored code: a build's own file is guarded too (before it, see codeAppFirstBuild)
    await read([queue]);
    const regenerated = Array.from({ length: 60 }, (_, i) => `const row${i} = ${i};`).join('\n');
    const refused = await write({ files: [{ path: queue, content: regenerated }] });
    expect(text(refused)).toMatch(/replaces most of the file; change only what the request needs with edits/);
    expect(readFileSync(join(project(), queue), 'utf8')).toBe(big);
    expect((await write({ files: [{ path: queue, content: regenerated }], rewrite: true })).isError).toBeFalsy();
  });

  it('needs an edit to match exactly once, and changes nothing when one edit of a call fails', async () => {
    await write({ files: [{ path: queue, content: QUEUE('bg-card', 'Report an issue') }] });
    await read([queue]);
    const result = await write({ edits: [
      { path: queue, find: 'Report an issue', replace: 'Report a problem' },
      { path: queue, find: 'px-4', replace: 'px-6' },
      { path: queue, find: 'not in the file', replace: 'x' },
    ] });
    expect(text(result)).toMatch(/the find text appears 0 times/);
    expect(readFileSync(join(project(), queue), 'utf8')).toBe(QUEUE('bg-card', 'Report an issue'));
  });

  // 2026-11-26..12-09: 303 of 1,535 edits in refused calls had find equal to replace, and one that matched nothing
  // refused the whole call.
  it('skips an edit whose find is its replace, even one that matches nothing, and says so', async () => {
    await write({ files: [{ path: queue, content: QUEUE('bg-card', 'Report an issue') }] });
    await read([queue]);
    const result = await write({ edits: [
      { path: queue, find: 'Report an issue', replace: 'Report a problem' },
      { path: queue, find: '<h1>Queue page</h1>', replace: '<h1>Queue page</h1>' },
    ] });
    expect(result.isError).toBeFalsy();
    expect(json(result).notes).toContain(`${queue}: skipped an edit whose find and replace are the same (no change)`);
    expect(readFileSync(join(project(), queue), 'utf8')).toBe(QUEUE('bg-card', 'Report a problem'));
    const nothing = await write({ edits: [{ path: queue, find: 'px-4', replace: 'px-4' }] });
    expect(nothing.isError).toBe(true);
    expect(text(nothing)).toMatch(/every edit of this call has the same find and replace/);
  });

  it('refuses near_line after an earlier call wrote edits to the file, until it is read again', async () => {
    const same = ['// top', '<p>Same</p>', '<div>', '<p>Same</p>', '</div>', ''].join('\n');
    await write({ files: [{ path: queue, content: same }] });
    await read([queue]);
    expect((await write({ edits: [{ path: queue, find: '// top', replace: '// top\n// added\n// added' }] })).isError).toBeFalsy();
    const moved = await write({ edits: [{ path: queue, find: '<p>Same</p>', replace: '<p>New</p>', near_line: 4 }] });
    expect(moved.isError).toBe(true);
    expect(text(moved)).toMatch(/an edit written since then has moved them/);
    await read([queue, 'frontend/src/App/missing.tsx']).catch(() => undefined); // a read that fails part way marks nothing
    expect(text(await write({ edits: [{ path: queue, find: '<p>Same</p>', replace: '<p>New</p>', near_line: 6 }] }))).toMatch(/an edit written since then has moved them/);
    await read([queue]);
    expect((await write({ edits: [{ path: queue, find: '<p>Same</p>', replace: '<p>New</p>', near_line: 6 }] })).isError).toBeFalsy();
    expect(readFileSync(join(project(), queue), 'utf8')).toBe(['// top', '// added', '// added', '<p>Same</p>', '<div>', '<p>New</p>', '</div>', ''].join('\n'));
  });

  it('keeps line anchors and read hashes separate for callers sharing a project', async () => {
    const original = ['// shelves', 'stock();', 'restock();', 'stock();'].join('\n');
    await write({ files: [{ path: queue, content: original }] });
    const second = codeContext({ credential: { sessionToken: 'inventory-session' } });
    const readSecond = () => codeAppReadFilesTool(second).handler({ name: 'desk', paths: [queue] });
    const edit = { name: 'desk', edits: [{ path: queue, find: 'stock();', replace: 'count();', near_line: 4 }] };
    expect((await readSecond()).isError).toBeFalsy();
    expect((await write({ edits: [{ path: queue, find: '// shelves', replace: '// bins\n// crates\n// boxes' }] })).isError).toBeFalsy();
    const stale = await codeAppWriteFilesTool(second).handler(edit);
    expect(stale.isError).toBe(true);
    expect((await readSecond()).isError).toBeFalsy();
    expect(text(await write(edit))).toMatch(/an edit written since then has moved them/);
    expect(text(stale)).toMatch(/changed on ToolJet/);
    expect(readFileSync(join(project(), queue), 'utf8')).toBe(original.replace('// shelves', '// bins\n// crates\n// boxes'));
  });

  it('refuses an empty find even when its replace is empty too, and writes nothing of the call', async () => {
    await write({ files: [{ path: queue, content: QUEUE('bg-card', 'Report an issue') }] });
    await read([queue]);
    const result = await write({ edits: [
      { path: queue, find: 'Report an issue', replace: 'Report a problem' },
      { path: queue, find: '', replace: '' },
    ] });
    expect(result.isError).toBe(true);
    expect(text(result)).toContain(`${queue}: the find is empty`);
    expect(readFileSync(join(project(), queue), 'utf8')).toBe(QUEUE('bg-card', 'Report an issue'));
  });

  it('writes an edit whose lines came with other indentation, and notes it', async () => {
    await write({ files: [{ path: queue, content: QUEUE('bg-card', 'Report an issue') }] });
    await read([queue]);
    const result = await write({ edits: [{ path: queue, find: '<h1>Queue</h1>\n<button>Report an issue</button>', replace: '<h1>Requests</h1>\n<button>Report an issue</button>' }] });
    expect(result.isError).toBeFalsy();
    expect(json(result).notes[0]).toMatch(/lines 5-6 once indentation and trailing spaces were set aside/);
    expect(readFileSync(join(project(), queue), 'utf8')).toBe(QUEUE('bg-card', 'Report an issue').replace('<h1>Queue</h1>', '<h1>Requests</h1>'));
  });

  it('a call sent again after it landed does not change a copy with other indentation', async () => {
    const start = ['save();', 'load();', 'if (x) {', '  save();', '  load();', '}', ''].join('\n');
    const once = ['store();', 'if (x) {', '  save();', '  load();', '}', ''].join('\n');
    await write({ files: [{ path: queue, content: start }] });
    await read([queue]);
    const call = { edits: [{ path: queue, find: 'save();\nload();', replace: 'store();' }] };
    expect((await write(call)).isError).toBeFalsy();
    const again = await write(call);
    expect(again.isError).toBe(true);
    expect(text(again)).toMatch(/An earlier write changed this file since you last read it/);
    expect(readFileSync(join(project(), queue), 'utf8')).toBe(once);
    // Once read again, the agent has seen the file, and a match by indentation is its call.
    await read([queue]);
    expect((await write(call)).isError).toBeFalsy();
    expect(readFileSync(join(project(), queue), 'utf8')).toBe(['store();', 'if (x) {', '  store();', '}', ''].join('\n'));
  });

  it('takes near_line only in a call that has not changed the file yet', async () => {
    await write({ files: [{ path: queue, content: ['// top', '<p>Same</p>', '<div>', '<p>Same</p>', '</div>', ''].join('\n') }] });
    await read([queue]);
    const second = { path: queue, find: '<p>Same</p>', replace: '<p>Second</p>', near_line: 4 };
    const together = await write({ edits: [{ path: queue, find: '<div>\n', replace: '<div>\n<h1>T</h1>\n<h2>S</h2>\n' }, second] });
    expect(together.isError).toBe(true);
    expect(text(together)).toMatch(/an earlier change of this call already changed this file/);
    expect((await write({ edits: [second] })).isError).toBeFalsy();
    expect(readFileSync(join(project(), queue), 'utf8')).toBe(['// top', '<p>Same</p>', '<div>', '<p>Second</p>', '</div>', ''].join('\n'));
  });

  it('refuses near_line on a file the same call sends whole', async () => {
    await read([]);
    const result = await write({
      files: [{ path: 'frontend/src/App/New.tsx', content: 'a\nsave();\nb\nsave();\n' }],
      edits: [{ path: 'frontend/src/App/New.tsx', find: 'save();', replace: 'retry();', near_line: 4 }],
    });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/near_line counts lines of the file as you read it/);
  });

  it('refuses an edit whose exact find an earlier edit of the call changed, though other lines match it loosely', async () => {
    await write({ files: [{ path: queue, content: ['a();', 'b();', 'if (x) {', '  a();', '  b();', '}', ''].join('\n') }] });
    await read([queue]);
    const result = await write({ edits: [
      { path: queue, find: 'a();\nb();', replace: 'c();' },
      { path: queue, find: 'a();\nb();', replace: 'd();' },
    ] });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/earlier change to the file already took these lines away/);
  });

  it('says when an earlier edit of the same call took the find away', async () => {
    await write({ files: [{ path: queue, content: QUEUE('bg-card', 'Report an issue') }] });
    await read([queue]);
    const result = await write({ edits: [
      { path: queue, find: '<h1>Queue</h1>', replace: '<h1>Requests</h1>' },
      { path: queue, find: '<h1>Queue</h1>\n        <button>', replace: '<h1>Queue</h1>\n        <button type="button">' },
    ] });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/this call's own earlier change to the file already took these lines away/);
    expect(readFileSync(join(project(), queue), 'utf8')).toBe(QUEUE('bg-card', 'Report an issue'));
    // A find that is still in the text, twice, is not blamed on the earlier change.
    const twice = await write({ edits: [
      { path: queue, find: '<h1>Queue</h1>', replace: '<h1>Requests</h1>' },
      { path: queue, find: '</', replace: '</ ' },
    ] });
    expect(text(twice)).toMatch(/appears \d+ times/);
    expect(text(twice)).not.toMatch(/earlier change/);
  });

  it('pulls the stored code once per build, not before every call', async () => {
    writeFileSync(join(store(), 'store.json'), JSON.stringify({ revision: 1 }));
    mkdirSync(join(store(), 'frontend', 'src', 'App'), { recursive: true });
    writeFileSync(join(store(), queue), QUEUE('bg-muted', 'Report an issue'));
    await read([queue]);
    await read([queue]);
    const pulls = readFileSync(join(dir, 'cli.log'), 'utf8').trim().split('\n').filter((l) => l.includes('source-pull')).length;
    expect(pulls).toBe(1); // the forced first pull; the second read comes within the window and reuses it
    expect(existsSync(join(project(), '.tooljet', 'source.json'))).toBe(true);
  });

  // An edit reads 7 files on average, often several in one turn, and every read ran source-pull (1.6 to 2 s) (2026-11-02).
  it('checks the stored code again on a read once the window has passed', async () => {
    process.env.MCP_CODE_APP_READ_SYNC_MS = '0';
    writeFileSync(join(store(), 'store.json'), JSON.stringify({ revision: 1 }));
    mkdirSync(join(store(), 'frontend', 'src', 'App'), { recursive: true });
    writeFileSync(join(store(), queue), QUEUE('bg-muted', 'Report an issue'));
    await read([queue]);
    writeFileSync(join(store(), queue), QUEUE('bg-card', 'Report an issue'));
    writeFileSync(join(store(), 'store.json'), JSON.stringify({ revision: 2 }));
    expect(json(await read([queue])).files[queue]).toContain('bg-card');
  });

  // A hand edit in the Code panel on a new draft that did not build (2026-11-05): the plain pull refused because this
  // server's copy differed, so the agent saw neither the edit nor its error, and the install refused as behind.
  it("the first pull of a build takes ToolJet's code over this server's copy when a plain pull refuses", async () => {
    writeFileSync(join(store(), 'store.json'), JSON.stringify({ revision: 3 }));
    mkdirSync(join(store(), 'frontend', 'src', 'App'), { recursive: true });
    writeFileSync(join(store(), queue), QUEUE('bg-muted', 'Report an issue') + 'const broken = ;\n');
    writeFileSync(join(project(), queue), QUEUE('bg-card', 'Report an issue'));
    Object.assign(process.env, { FAKE_PULL_LOCAL_CHANGES: '1', MCP_CODE_CLI_ENV_PASS: `${env.MCP_CODE_CLI_ENV_PASS},FAKE_PULL_LOCAL_CHANGES` });
    expect(json(await read([queue])).files[queue]).toContain('const broken = ;');
    const pulls = readFileSync(join(dir, 'cli.log'), 'utf8').trim().split('\n').filter((l) => l.includes('source-pull'));
    expect(pulls).toEqual(['["app","source-pull"]', '["app","source-pull","--force"]']);
  });

  it("a later pull in the same build does not force over the build's own writes", async () => {
    process.env.MCP_CODE_APP_READ_SYNC_MS = '0';
    writeFileSync(join(store(), 'store.json'), JSON.stringify({ revision: 1 }));
    mkdirSync(join(store(), 'frontend', 'src', 'App'), { recursive: true });
    writeFileSync(join(store(), queue), QUEUE('bg-card', 'Report an issue'));
    await read([queue]);
    Object.assign(process.env, { FAKE_PULL_LOCAL_CHANGES: '1', MCP_CODE_CLI_ENV_PASS: `${env.MCP_CODE_CLI_ENV_PASS},FAKE_PULL_LOCAL_CHANGES` });
    writeFileSync(join(store(), 'store.json'), JSON.stringify({ revision: 4 }));
    await read([queue]);
    const pulls = readFileSync(join(dir, 'cli.log'), 'utf8').trim().split('\n').filter((l) => l.includes('source-pull'));
    expect(pulls.filter((l) => l.includes('--force'))).toEqual([]);
  });

  it('still refuses a write when the editor changed the file inside the read window', async () => {
    await write({ files: [{ path: queue, content: QUEUE('bg-card', 'Report an issue') }] });
    await install();
    resetCodeSessionForTests();
    await read([queue]);
    writeFileSync(join(store(), queue), QUEUE('bg-muted', 'Report an issue'));
    writeFileSync(join(store(), 'store.json'), JSON.stringify({ revision: 5 }));
    await read([queue]); // within the window: no check, so the agent still holds the old copy
    const result = await write({ edits: [{ path: queue, find: 'Report an issue', replace: 'Report a problem' }] });
    expect(text(result)).toMatch(/changed on ToolJet \(an edit in the editor\) since you read it/);
  });
});

describe('a refused edit says where its find text is', () => {
  const file = [
    'export async function approve(id: string) {',
    '  setError(null);',
    '  await run({ id });',
    '}',
    'export async function reject(id: string) {',
    '  setError(null);',
    '  await run({ id, status: "rejected" });',
    '}',
    'export function approverFor(stage: StageId, dept: string, amount: number): Approver {',
    '  return table[stage];',
    '}',
  ].join('\n');

  it('names every place a repeated find occurs, with the line before it', () => {
    const hint = findHint(file, '  setError(null);');
    expect(hint).toContain('line 2 (after "export async function approve(id: string) {")');
    expect(hint).toContain('line 6 (after "export async function reject(id: string) {")');
    expect(hint).toMatch(/Add a neighbouring line/);
  });

  it('points at the same lines with other indentation', () => {
    expect(findHint(file, 'setError(null);\nawait run({ id });')).toMatch(/at line 2 with different indentation/);
  });

  it('offers the closest line for a find that is not in the file', () => {
    expect(findHint(file, 'export function approverFor(stage: StageId, department: string): Approver {')).toContain(
      'line 9: "export function approverFor(stage: StageId, dept: string, amount: number): Approver {"'
    );
  });

  it('adds nothing when the find matches once, or nothing is close', () => {
    expect(findHint(file, '  return table[stage];')).toBe('');
    expect(findHint(file, 'const unrelated = 42;')).toBe('');
  });
});
