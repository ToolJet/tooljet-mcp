import { describe, expect, it } from 'vitest';
import { findHint, placeEdit, startsOf } from '../src/tools/codeApp.js';

// code_app_write_files refused 652 of 2,164 calls in 2026-11-26..12-09 traces, almost all for a find that did not match
// exactly once. These are the cases the tool now places itself, and the ones it still refuses with a better hint.
const file = [
  'export function Orders() {',
  '  return (',
  '    <section>',
  '      <h1>Orders</h1>',
  '      <Field label="Address" value={order.address} />',
  '      <button onClick={save}>Save</button>',
  '    </section>',
  '  );',
  '}',
  'export function Returns() {',
  '  return (',
  '    <section>',
  '      <button onClick={save}>Save</button>',
  '    </section>',
  '  );',
  '}',
  '',
].join('\n');

const content = (placed: ReturnType<typeof placeEdit>): string => {
  if ('refusal' in placed) throw new Error(`refused: ${placed.refusal}`);
  return placed.content;
};
const refusal = (placed: ReturnType<typeof placeEdit>): string => ('refusal' in placed ? placed.refusal : '');

describe('placeEdit', () => {
  it('replaces a find that occurs once, as before, with no note', () => {
    const placed = placeEdit(file, { path: 'x', find: '<h1>Orders</h1>', replace: '<h1>All orders</h1>' });
    expect(content(placed)).toBe(file.replace('<h1>Orders</h1>', '<h1>All orders</h1>'));
    expect(placed).not.toHaveProperty('note');
  });

  it('places whole lines sent with other indentation, and indents the replace to fit', () => {
    const placed = placeEdit(file, {
      path: 'x',
      find: '<h1>Orders</h1>\n<Field label="Address" value={order.address} />',
      replace: '<h1>Orders</h1>\n<Field label="Address" value={order.address} />\n<Field label="Phone" value={order.phone} />',
    });
    expect(content(placed)).toContain(
      '      <h1>Orders</h1>\n      <Field label="Address" value={order.address} />\n      <Field label="Phone" value={order.phone} />\n      <button'
    );
    expect(placed).toMatchObject({ note: expect.stringMatching(/lines 4-5 once indentation and trailing spaces were set aside/) });
  });

  it('keeps the replace\'s own nesting when it moves it', () => {
    const placed = placeEdit(file, {
      path: 'x',
      find: '  <h1>Orders</h1>',
      replace: '  <header>\n    <h1>Orders</h1>\n  </header>',
    });
    // '  <h1>Orders</h1>' is in the file exactly (inside the deeper indentation), so this is a plain replace.
    expect(content(placed)).toContain('      <header>\n    <h1>Orders</h1>\n  </header>');
    const loose = placeEdit(file, { path: 'x', find: '<h1>Orders</h1>\n<Field label="Address" value={order.address} />', replace: '<header>\n  <h1>Orders</h1>\n</header>' });
    expect(content(loose)).toContain('    <section>\n      <header>\n        <h1>Orders</h1>\n      </header>\n      <button');
  });

  it('ignores trailing spaces on lines the edit keeps, and keeps CRLF line endings', () => {
    const crlf = 'const a = 1;  \r\nconst b = 2;\r\nconst c = 3;\r\n';
    expect(content(placeEdit(crlf, { path: 'x', find: 'const a = 1;\nconst b = 2;', replace: 'const a = 1;\nconst b = 20;' }))).toBe(
      'const a = 1;  \r\nconst b = 20;\r\nconst c = 3;\r\n'
    );
    // A line the edit changes would lose them, and they can be text: that line has to come as the file has it.
    expect(refusal(placeEdit(crlf, { path: 'x', find: 'const a = 1;\nconst b = 2;', replace: 'const a = 10;\nconst b = 20;' }))).toMatch(
      /line 1 ends in other spaces or tabs than the find's, and the edit changes that line/
    );
    // And a find sent with CRLF over a file with LF leaves no carriage return behind.
    expect(content(placeEdit('a\n  b\n  c\n', { path: 'x', find: 'b\r\nc\r\n', replace: 'B\r\nc\r\n' }))).toBe('a\n  B\n  c\n');
  });

  it('removes the whole lines when the replace is empty', () => {
    const placed = placeEdit(file, { path: 'x', find: '<h1>Orders</h1>\n<Field label="Address" value={order.address} />\n', replace: '' });
    expect(content(placed)).toContain('    <section>\n      <button onClick={save}>Save</button>');
    expect(content(placed)).not.toContain('Orders</h1>');
  });

  it('never places a find that starts or ends mid-line by whitespace alone', () => {
    const placed = placeEdit(file, { path: 'x', find: 'label="Address"\nvalue={order.address}', replace: 'label="Street"' });
    expect(refusal(placed)).toMatch(/appears 0 times/);
  });

  it('refuses several places with other indentation, and takes the nearest with near_line', () => {
    const edit = { path: 'x', find: '  <button onClick={save}>Save</button>\n</section>', replace: '  <button onClick={save}>Save changes</button>\n</section>' };
    expect(refusal(placeEdit(file, edit))).toMatch(/other indentation, are at lines 6, 13/);
    const placed = placeEdit(file, { ...edit, near_line: 12 });
    // Every line was 4 spaces short: the changed one moves by 4, the kept one is the file's own.
    expect(content(placed).split('\n').slice(12, 14)).toEqual(['      <button onClick={save}>Save changes</button>', '    </section>']);
    expect(content(placed).split('\n')[5]).toBe('      <button onClick={save}>Save</button>');
  });

  it('picks the nearest exact match with near_line, and refuses a tie', () => {
    const edit = { path: 'x', find: '<button onClick={save}>Save</button>', replace: '<button onClick={save}>Store</button>' };
    expect(refusal(placeEdit(file, edit))).toMatch(/appears 2 times.*send near_line/s);
    const placed = placeEdit(file, { ...edit, near_line: 5 });
    expect(content(placed).split('\n')[5]).toContain('Store');
    expect(content(placed).split('\n')[12]).toContain('>Save<');
    expect(placed).toMatchObject({ note: expect.stringMatching(/changed the one at line 6, nearest line 5/) });
    expect(refusal(placeEdit(file, { ...edit, near_line: 9 }))).toBe(''); // 3 lines from line 6, 4 from line 13
    expect(refusal(placeEdit('a\nX\nb\nc\nd\nX\n', { path: 'x', find: 'X', replace: 'Y', near_line: 4 }))).toMatch(/equally near line 4/);
  });

  it('changes every place with replace_all', () => {
    const placed = placeEdit(file, { path: 'x', find: 'onClick={save}', replace: 'onClick={() => save()}', replace_all: true });
    expect(content(placed).match(/onClick=\{\(\) => save\(\)\}/g)).toHaveLength(2);
    expect(placed).toMatchObject({ note: 'replaced all 2 places the find occurs' });
  });

  it('copies the lines a loose edit keeps from the file as they are, inside a template literal too', () => {
    const text = 'const t = `\n    first\n      second  \n`;\n';
    expect(content(placeEdit(text, { path: 'x', find: 'first\n  second', replace: 'FIRST\n  second' }))).toBe('const t = `\n    FIRST\n      second  \n`;\n');
  });

  it('copies unchanged lines between changed ones from the file', () => {
    const text = 'const t = `\n    a\n      keep  \n    c\n`;\n';
    expect(content(placeEdit(text, { path: 'x', find: 'a\n  keep\nc', replace: 'A\n  keep\nC' }))).toBe('const t = `\n    A\n      keep  \n    C\n`;\n');
  });

  it('counts overlapping matches as places the find could mean', () => {
    const text = 'a\n\n\n\nb\n'; // two line breaks in a row span lines 1-2, 2-3 and 3-4
    expect(refusal(placeEdit(text, { path: 'x', find: '\n\n', replace: '\n' }))).toMatch(/appears 3 times/);
    expect(content(placeEdit(text, { path: 'x', find: '\n\n', replace: '\nX\n', near_line: 1 }))).toBe('a\nX\n\n\nb\n');
    expect(refusal(placeEdit(text, { path: 'x', find: '\n\n', replace: '\nX\n', near_line: 2 }))).toMatch(/could mean lines 1 and 2, equally near line 2/);
  });

  it('matches a find that ends with a line break only where the file has one', () => {
    const text = 'last();  \nnext();\nlast();';
    expect(content(placeEdit(text, { path: 'x', find: 'last();\n', replace: '' }))).toBe('next();\nlast();');
  });

  it("uses the file's line break when it turns an unterminated last line into several", () => {
    expect(content(placeEdit('a();\r\n  b();', { path: 'x', find: '    b();', replace: '    b();\n    c();' }))).toBe('a();\r\n  b();\r\n  c();');
    // A find that ends with a line break does not match a last line without one.
    expect(refusal(placeEdit('a();\r\n  b();', { path: 'x', find: '    b();\n', replace: '' }))).toMatch(/appears 0 times/);
  });

  it('asks for a longer find when tied matches share a line, and names the tied lines otherwise', () => {
    expect(refusal(placeEdit('x(); x();\n', { path: 'x', find: 'x();', replace: 'y();', near_line: 1 }))).toMatch(/2 times on line 1, and near_line cannot tell them apart: make the find longer/);
    expect(refusal(placeEdit('X\nX\na\nX\n', { path: 'x', find: 'X', replace: 'Y', near_line: 3 }))).toMatch(/could mean lines 2 and 4, equally near line 3/);
  });

  it('refuses near_line on a file an earlier change of the call touched, even where the find now means one place', () => {
    const edit = { path: 'x', find: '<button onClick={save}>Save</button>', replace: '<button>Go</button>', near_line: 6 };
    expect(refusal(placeEdit(file, edit, { changedInCall: true }))).toMatch(/an earlier change of this call already changed this file/);
    // As read, log(); was on lines 2 and 5; an earlier edit took line 2's. near_line 2 must not land on line 5.
    const now = 'a\ntrace();\nb\nc\nlog();\n';
    expect(refusal(placeEdit(now, { path: 'x', find: 'log();', replace: 'warn();', near_line: 2 }, { changedInCall: true }))).toMatch(/near_line counts lines of the file as you read it/);
    expect(content(placeEdit(now, { path: 'x', find: 'log();', replace: 'warn();' }, { changedInCall: true }))).toContain('warn();');
  });

  it('refuses a loose match whose lines are off by different amounts, a flat find over nested lines included', () => {
    const yaml = 'spec: |\n  parent:\n      a: 1\n      b: 2\n';
    expect(refusal(placeEdit(yaml, { path: 'x', find: 'parent:\n  a: 1', replace: 'parent:\n  a: 9' }))).toMatch(/not all by the same amount/);
    const nested = 'root:\n  parent:\n    key: 1\n';
    expect(refusal(placeEdit(nested, { path: 'x', find: 'parent:\nkey: 1', replace: 'parent:\n  key: 0\n  sibling: 2' }))).toMatch(/not all by the same amount/);
    // Lines the find has shallower than its first: no amount below none.
    expect(refusal(placeEdit('a\nb\n', { path: 'x', find: '    a\n  b', replace: '    a\n  c' }))).toMatch(/not all by the same amount/);
  });

  it('takes the match that holds near_line over one that starts nearer', () => {
    const block = ['<Card>', '  <Title />', '  <Body />', '  <Footer />', '</Card>'];
    const text = [...block, ...block, ''].join('\n');
    const placed = placeEdit(text, { path: 'x', find: block.join('\n'), replace: block.join('\n').replace('<Card>', '<Card highlighted>'), near_line: 4 });
    expect(content(placed).split('\n')[0]).toBe('<Card highlighted>');
    expect(content(placed).split('\n')[5]).toBe('<Card>');
  });

  it('places only exact matches in a file an earlier change of the call touched', () => {
    const text = 'a();\nb();\nif (x) {\n  a();\n  b();\n}\n';
    expect(content(placeEdit(text, { path: 'x', find: '  a();\n  b();', replace: '  c();' }))).toContain('  c();'); // exact
    expect(content(placeEdit(text.replace('a();\nb();\n', 'z();\n'), { path: 'x', find: 'a();\nb();', replace: 'c();' }))).toContain('  c();'); // loose
    expect(refusal(placeEdit(text.replace('a();\nb();\n', 'z();\n'), { path: 'x', find: 'a();\nb();', replace: 'c();' }, { changedInCall: true }))).toMatch(/appears 0 times/);
  });

  it('refuses a dedent across tabs and spaces, and a loose match over a byte order mark', () => {
    expect(refusal(placeEdit('\thead\n\ttail\n', { path: 'x', find: '  head\n  tail', replace: '  head\n TAIL' }))).toMatch(/cannot be indented to fit/);
    const bom = '\uFEFFimport a;\r\nimport b;\r\n';
    expect(refusal(placeEdit(bom, { path: 'x', find: 'import a;\nimport b;', replace: 'import c;\nimport b;' }))).toMatch(/appears 0 times/); // a BOM is not whitespace here
    expect(refusal(placeEdit(bom, { path: 'x', find: '\uFEFFimport a;\nimport b;', replace: 'import c;\nimport b;' }))).toMatch(/byte order mark/);
  });

  it('says when replace_all replaced overlapping matches once each', () => {
    expect(placeEdit('a\n\n\n\nb\n', { path: 'x', find: '\n\n', replace: '\n', replace_all: true })).toMatchObject({ note: expect.stringMatching(/overlap were replaced once each: 2 of 3/) });
  });

  it('sets aside only spaces and tabs in a loose match, which placement can put back', () => {
    const text = 'const s = `\n\u00a0red\n\u00a0blue\n`;\n';
    expect(refusal(placeEdit(text, { path: 'x', find: 'red\nblue', replace: 'green\nblue' }))).toMatch(/appears 0 times/);
    expect(content(placeEdit('if (x) {\n\t\tred();\n\t\tblue();\n}\n', { path: 'x', find: 'red();\nblue();', replace: 'green();\nblue();' }))).toBe('if (x) {\n\t\tgreen();\n\t\tblue();\n}\n');
  });

  it('skips the loose scan past its budget, quickly', () => {
    const text = 'x\n'.repeat(2000);
    const find = Array.from({ length: 600 }, () => '  x').join('\n');
    const started = Date.now();
    expect(refusal(placeEdit(text, { path: 'x', find, replace: 'y' }))).toMatch(/appears 0 times/);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("labels the excerpt as this call's earlier edits left it when one changed the file", () => {
    const file = ['<section>', '  <h1>Orders</h1>', '  <Field label="Address" value={order.address} />', '</section>', ''].join('\n');
    const edit = { path: 'x', find: '<Field label=Address value={order.address} />', replace: '' };
    expect(refusal(placeEdit(file, edit, { showLines: true }))).toContain('as the file has them now:');
    expect(refusal(placeEdit(file, edit, { showLines: true, changedInCall: true }))).toContain("as this call's earlier edits left them (a refused call writes none of them):");
  });

  it('refuses to move lines of a template literal that runs across them', () => {
    const file = 'if (x) {\n    const s = `a\n    b`;\n}\n';
    expect(refusal(placeEdit(file, { path: 'x', find: '  const s = `a\n  b`;', replace: '  const s = `c\n  b`;' }))).toMatch(/template literal runs across its lines/);
  });

  it('copies a kept line by its exact twin in the find, trailing spaces and all', () => {
    expect(content(placeEdit('  tag\n    tag   \n', { path: 'x', find: 'tag\n  tag', replace: '  tag' }))).toBe('    tag   \n');
  });

  it('trims a line with a long run of spaces inside it quickly', () => {
    const text = `a${' '.repeat(200_000)}b\nend\n`;
    const started = Date.now();
    expect(refusal(placeEdit(text, { path: 'x', find: 'missing line', replace: 'y' }))).toMatch(/appears 0 times/);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('marks a line cut short in the excerpt as cut', () => {
    const long = `  <p className="${'x'.repeat(260)}">Total</p>`;
    const why = refusal(placeEdit(`<div>\n${long}\n</div>\n`, { path: 'x', find: '<p className=wide>Total</p>', replace: '' }, { showLines: true }));
    expect(why).toContain('"[line cut here]" is not in the file: copy only what comes before it:');
    expect(why).toContain(`${long.slice(0, 200)} [line cut here]`);
  });

  it('refuses near_line past the end of the file', () => {
    const three = 'save();\nx\nsave();\n';
    expect(refusal(placeEdit(three, { path: 'x', find: 'save();', replace: 'go();', near_line: 500 }))).toMatch(/near_line 500 is past the end of the file, which has 3 lines/);
    expect(content(placeEdit(three, { path: 'x', find: 'save();', replace: 'go();', near_line: 3 }))).toBe('save();\nx\ngo();\n');
  });

  it('refuses to change a line whose trailing spaces differ from the find, since they can be text', () => {
    // Two trailing spaces make a Markdown line break, here in a template literal after a quoted backtick.
    const md = ["const tick = '`';", 'const note = `', '  Title  ', '  Hello ${name}  ', '`;', ''].join('\n');
    expect(refusal(placeEdit(md, { path: 'x', find: 'Title\nHello ${name}', replace: 'Title\nHello ${user}' }))).toMatch(
      /line 4 ends in other spaces or tabs than the find's, and the edit changes that line/
    );
    // Lines the edit keeps are copied from the file, spaces and all.
    expect(content(placeEdit(md, { path: 'x', find: 'Title\nHello ${name}', replace: 'Title\nHello ${name}\nBye' }))).toBe(
      ["const tick = '`';", 'const note = `', '  Title  ', '  Hello ${name}  ', '  Bye', '`;', ''].join('\n')
    );
    // A changed line whose trailing spaces the find has too lands, and so does one with none on either side.
    expect(content(placeEdit(md, { path: 'x', find: 'Title\nHello ${name}  ', replace: 'Title\nHello ${user}  ' }))).toBe(
      ["const tick = '`';", 'const note = `', '  Title  ', '  Hello ${user}  ', '`;', ''].join('\n')
    );
    const code = ['function f() {', '  title();', '  hello(name);', '}', ''].join('\n');
    expect(content(placeEdit(code, { path: 'x', find: 'title();\nhello(name);', replace: 'title();\nhello(user);' }))).toBe(
      ['function f() {', '  title();', '  hello(user);', '}', ''].join('\n')
    );
    // A long run of spaces inside a line is scanned once.
    const wide = `  a\n  x${' '.repeat(40_000)}y\n`;
    expect(content(placeEdit(wide, { path: 'x', find: 'a\nx' + ' '.repeat(40_000) + 'y', replace: 'a\nz' }))).toBe('  a\n  z\n');
    // A line the edit only takes out loses nothing.
    expect(content(placeEdit(md, { path: 'x', find: 'Title\nHello ${name}', replace: 'Title' }))).toBe(
      ["const tick = '`';", 'const note = `', '  Title  ', '`;', ''].join('\n')
    );
  });

  it('refuses to move lines with any backtick, and checks a line the replace moves like one it rewrites', () => {
    // A nested template opens and closes on lines with an even number of backticks: moving its text changes it.
    const nested = ['if (x) {', '    const s = `a ${`', '    inner', '    `} b`;', '}', ''].join('\n');
    expect(refusal(placeEdit(nested, { path: 'x', find: '  const s = `a ${`\n  inner', replace: '  const s = `a ${`\n  other' }))).toMatch(
      /template literal runs across its lines/
    );
    // Two trailing spaces after First are a Markdown line break: swapping the lines would drop them.
    const md = ['# Notes', '  First  ', '  Second', ''].join('\n');
    expect(refusal(placeEdit(md, { path: 'x', find: 'First\nSecond', replace: 'Second\nFirst' }))).toMatch(
      /line 2 ends in other spaces or tabs than the find's/
    );
    expect(content(placeEdit(md, { path: 'x', find: 'First  \nSecond', replace: 'Second\nFirst  ' }))).toBe(['# Notes', '  Second', '  First  ', ''].join('\n'));
  });

  it('matches only exactly once an edit written since the last read changed the file', () => {
    // A retried call whose reply was lost: its exact match was replaced, and a copy with other indentation is left.
    const after = 'store();\nif (x) {\n  save();\n  load();\n}\n';
    const retry = { path: 'x', find: 'save();\nload();', replace: 'store();' };
    const why = refusal(placeEdit(after, retry, { movedSinceRead: true }));
    expect(why).toMatch(/appears 0 times/);
    expect(why).toMatch(/An earlier write changed this file since you last read it, so only an exact match places an edit: read it again first/);
    expect(content(placeEdit(after, retry))).toBe('store();\nif (x) {\n  store();\n}\n');
    expect(content(placeEdit('save();\nload();\n', retry, { movedSinceRead: true }))).toBe('store();\n');
    expect(refusal(placeEdit(after, { path: 'x', find: 'gone();', replace: 'x();' }, { changedInCall: true }))).not.toMatch(/An earlier write/);
  });

  it('refuses near_line once an edit written since the last read moved the lines', () => {
    const file = '<p>Same</p>\n<p>Same</p>\n';
    expect(refusal(placeEdit(file, { path: 'x', find: '<p>Same</p>', replace: '<p>New</p>', near_line: 2 }, { movedSinceRead: true }))).toMatch(/an edit written since then has moved them/);
    expect(refusal(placeEdit(file, { path: 'x', find: '<p>Same</p>', replace: '<p>New</p>' }, { movedSinceRead: true }))).not.toMatch(/near_line with the line/);
    expect(content(placeEdit(file, { path: 'x', find: '<p>Same</p>', replace: '<p>New</p>', near_line: 2 }))).toBe('<p>Same</p>\n<p>New</p>\n');
  });

  it('refuses to move lines whose template literal boundary escaped backticks blur', () => {
    const file = 'if (x) {\n    const s = `x \\`\n    y \\` z`;\n}\n';
    expect(refusal(placeEdit(file, { path: 'x', find: '  const s = `x \\`\n  y \\` z`;', replace: '  const s = `w \\`\n  y \\` z`;' }))).toMatch(/template literal runs across its lines/);
  });

  it('refuses near_line when the file is too long to look for other-indentation copies', () => {
    const block = Array.from({ length: 51 }, (_, i) => `step${i}();`);
    const file = [...block, ...Array.from({ length: 20_000 }, () => 'filler();'), ...block.map((l) => `  ${l}`), ''].join('\n');
    const why = refusal(placeEdit(file, { path: 'x', find: block.join('\n'), replace: 'done();', near_line: 20_060 }));
    expect(why).toMatch(/too long to look for copies with other indentation near near_line/);
  });

  it('refuses an empty find, which the schema no longer does', () => {
    expect(refusal(placeEdit('a\n', { path: 'x', find: '', replace: 'b' }))).toMatch(/the find is empty/);
  });

  it('refuses near_line together with replace_all', () => {
    expect(refusal(placeEdit(file, { path: 'x', find: 'Save', replace: 'Store', near_line: 6, replace_all: true }))).toMatch(/send one of them/);
  });

  it('keeps a trailing space the replace adds, and moves lines shallower than the find by the same offset', () => {
    expect(content(placeEdit('x = 1;\r\nreturn\r\nvalue;\r\n', { path: 'x', find: 'x = 1;\nreturn\n', replace: 'x = 1;\nreturn ' }))).toBe('x = 1;\r\nreturn value;\r\n');
    expect(content(placeEdit('    head\n  tail\n', { path: 'x', find: '  head\ntail', replace: '  head\nTAIL' }))).toBe('    head\n  TAIL\n');
  });

  it('refuses a replace_all that would make the file huge, and a loose edit too long to align', () => {
    const many = 'x;\n'.repeat(50_000);
    expect(refusal(placeEdit(many, { path: 'x', find: 'x;', replace: 'y'.repeat(100), replace_all: true }))).toMatch(/make the file \d+ characters long/);
    // 960 file lines by 950 find lines is within the scan budget; 950 by 1,100 replace lines is past the alignment one.
    const long = Array.from({ length: 960 }, (_, i) => `  line${i};`).join('\n');
    const find = Array.from({ length: 950 }, (_, i) => `line${i};`).join('\n');
    const replace = [find, ...Array.from({ length: 150 }, (_, i) => `more${i}();`)].join('\n');
    expect(refusal(placeEdit(long, { path: 'x', find, replace }))).toMatch(/or send a smaller edit/);
  });

  it('refuses a loose edit whose replace changes nothing but whitespace', () => {
    const placed = placeEdit(file, { path: 'x', find: '<h1>Orders</h1>\n<Field label="Address" value={order.address} />', replace: '    <h1>Orders</h1>\n    <Field label="Address" value={order.address} />' });
    expect(refusal(placed)).toMatch(/changes nothing but whitespace: copy the find exactly/);
  });

  it('says which copies with other indentation replace_all left alone, and never changes them on a retry', () => {
    const text = 'a();\nb();\nif (x) {\n  a();\n  b();\n}\n';
    const placed = placeEdit(text, { path: 'x', find: 'a();\nb();', replace: 'c();', replace_all: true });
    expect(content(placed)).toBe('c();\nif (x) {\n  a();\n  b();\n}\n');
    expect(placed).toMatchObject({ note: 'replace_all changes exact copies only: lines that match it with other indentation were left as they are' });
    expect(refusal(placeEdit(content(placed), { path: 'x', find: 'a();\nb();', replace: 'c();', replace_all: true }))).toMatch(/replace_all changes the places the find occurs exactly, and it occurs 0 times/);
  });

  it('takes near_line over a single exact match elsewhere when other-indentation lines are nearer', () => {
    const text = ['function a() {', '  if (x) {', '    run();', '  }', '}', 'if (x) {', '  run();', '}', ''].join('\n');
    const edit = { path: 'x', find: 'if (x) {\n  run();', replace: 'if (y) {\n  run();' };
    expect(content(placeEdit(text, edit))).toContain('if (y) {\n  run();\n}'); // no near_line: the one exact match
    const near = content(placeEdit(text, { ...edit, near_line: 2 }));
    expect(near).toContain('  if (y) {\n    run();');
    expect(near).toContain('}\nif (x) {\n  run();');
  });

  it('lets the replace take away the line break a find ends with', () => {
    const text = 'function f() {\n  if (a) {\n    return\n      x;\n  }\n}\n';
    expect(content(placeEdit(text, { path: 'x', find: 'if (a) {\n  return\n', replace: 'if (a) {\n  return ' }))).toBe(
      'function f() {\n  if (a) {\n    return       x;\n  }\n}\n'
    );
    // Not over a line whose trailing spaces the find leaves out: the changed line would lose them.
    expect(refusal(placeEdit('function f() {\n  return  \n    x;\n}\n', { path: 'x', find: 'return\n', replace: 'return ' }))).toMatch(
      /line 2 ends in other spaces or tabs than the find's/
    );
  });

  it('finds the nearest of many matches in a large file quickly', () => {
    const big = Array.from({ length: 40_000 }, (_, i) => (i % 2 ? '}' : `const v${i} = {`)).join('\n');
    const started = Date.now();
    const placed = placeEdit(big, { path: 'x', find: '}', replace: '};', near_line: 30_000 });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(content(placed).split('\n')[29_999]).toBe('};');
  });

  it('shows the lines around the closest match, and says when the find dropped the double quotes', () => {
    const placed = placeEdit(file, { path: 'x', find: '<Field label=Address value={order.address} />', replace: '' }, { showLines: true });
    const why = refusal(placed);
    expect(why).toMatch(/appears 0 times/);
    expect(why).toMatch(/double quotes on those lines and the find has none/);
    expect(why).toContain('Lines 3-7 as the file has them now:\n    <section>\n      <h1>Orders</h1>\n      <Field label="Address" value={order.address} />');
    // A long find whose longest line comes last: the excerpt still holds that line.
    const longFind = [...Array.from({ length: 20 }, (_, i) => `x${i}`), '<Field label=Address value={order.address} />'].join('\n');
    expect(refusal(placeEdit(file, { path: 'x', find: longFind, replace: '' }, { showLines: true }))).toMatch(/as the file has them now:[\s\S]*<Field label="Address"/);
    expect(refusal(placeEdit(file, { path: 'x', find: '<Field label=Address value={order.address} />', replace: '' }))).not.toContain('as the file has them now');
  });
});

describe('findHint', () => {
  it('does not mention quotes when the find has them, or the file has none there', () => {
    expect(findHint(file, '<Field label="Street" value={order.address} />')).not.toMatch(/double quotes/);
    expect(findHint(file, '<button onClick={saveAll}>Save</button>\n<p>x</p>')).not.toMatch(/double quotes/);
  });
});

describe('startsOf', () => {
  const naive = (text: string, find: string): number[] => {
    const at: number[] = [];
    for (let i = text.indexOf(find); i >= 0; i = text.indexOf(find, i + 1)) at.push(i);
    return at;
  };

  it('finds every start, overlapping ones too, as restarting indexOf did', () => {
    let seed = 7;
    const rand = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    const word = (n: number): string => Array.from({ length: n }, () => 'ab\n'[rand(3)]).join('');
    for (let i = 0; i < 3000; i++) {
      const text = word(rand(80));
      const find = word(1 + rand(7));
      expect(startsOf(text, find)).toEqual(naive(text, find));
    }
    expect(startsOf('aaaa', 'aa')).toEqual([0, 1, 2]);
    expect(startsOf('abc', '')).toEqual([]);
  });

  it('stays linear on a long find over a repetitive file', () => {
    const rows = 'row,1\n'.repeat(200_000);
    expect(startsOf(rows, 'row,1\n'.repeat(2_000))).toHaveLength(198_001);
  });
});
