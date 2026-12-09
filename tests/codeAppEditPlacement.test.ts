import { describe, expect, it } from 'vitest';
import { findHint, placeEdit } from '../src/tools/codeApp.js';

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
    expect(placed).toEqual({ content: file.replace('<h1>Orders</h1>', '<h1>All orders</h1>') });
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

  it('ignores trailing spaces, and keeps CRLF line endings', () => {
    const crlf = 'const a = 1;  \r\nconst b = 2;\r\nconst c = 3;\r\n';
    expect(content(placeEdit(crlf, { path: 'x', find: 'const a = 1;\nconst b = 2;', replace: 'const a = 10;\nconst b = 20;' }))).toBe(
      'const a = 10;\r\nconst b = 20;\r\nconst c = 3;\r\n'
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
    const edit = { path: 'x', find: '<button onClick={save}>Save</button>\n</section>', replace: '<button onClick={save}>Save changes</button>\n</section>' };
    expect(refusal(placeEdit(file, edit))).toMatch(/other indentation, are at lines 6, 13/);
    const placed = placeEdit(file, { ...edit, near_line: 12 });
    // The find came flat, so each line keeps the file's own indentation: the button's 6 spaces, the section's 4.
    expect(content(placed).split('\n').slice(12, 14)).toEqual(['      <button onClick={save}>Save changes</button>', '    </section>']);
    expect(content(placed).split('\n')[5]).toBe('      <button onClick={save}>Save</button>');
  });

  it('picks the nearest exact match with near_line, and refuses a tie', () => {
    const edit = { path: 'x', find: '<button onClick={save}>Save</button>', replace: '<button onClick={save}>Store</button>' };
    expect(refusal(placeEdit(file, edit))).toMatch(/appears 2 times.*send near_line/s);
    const placed = placeEdit(file, { ...edit, near_line: 5 });
    expect(content(placed).split('\n')[5]).toContain('Store');
    expect(content(placed).split('\n')[12]).toContain('>Save<');
    expect(placed).toMatchObject({ note: expect.stringMatching(/changed the one at line 6, nearest near_line 5/) });
    expect(refusal(placeEdit(file, { ...edit, near_line: 9 }))).toBe(''); // 3 lines from line 6, 4 from line 13
    expect(refusal(placeEdit('a\nX\nb\nc\nd\nX\n', { path: 'x', find: 'X', replace: 'Y', near_line: 4 }))).toMatch(/equally near line 4/);
  });

  it('changes every place with replace_all', () => {
    const placed = placeEdit(file, { path: 'x', find: 'onClick={save}', replace: 'onClick={() => save()}', replace_all: true });
    expect(content(placed).match(/onClick=\{\(\) => save\(\)\}/g)).toHaveLength(2);
    expect(placed).toMatchObject({ note: 'replaced all 2 places the find occurs' });
  });

  it('takes an edit sent again as applied when its replace is in the file once', () => {
    const once = content(placeEdit(file, { path: 'x', find: '<h1>Orders</h1>', replace: '<h1>All orders</h1>' }));
    const again = placeEdit(once, { path: 'x', find: '<h1>Orders</h1>', replace: '<h1>All orders</h1>' });
    expect(again).toEqual({ content: once, note: expect.stringMatching(/applied before; nothing changed/) });
    // A short replace is too common to tell: still refused.
    expect(refusal(placeEdit('a\nb\n', { path: 'x', find: 'c', replace: 'b' }))).toMatch(/appears 0 times/);
  });

  it('shows the lines around the closest match, and says when the find dropped the double quotes', () => {
    const placed = placeEdit(file, { path: 'x', find: '<Field label=Address value={order.address} />', replace: '' }, true);
    const why = refusal(placed);
    expect(why).toMatch(/appears 0 times/);
    expect(why).toMatch(/double quotes on those lines and the find has none/);
    expect(why).toContain('Lines 3-7 as the file has them now:\n    <section>\n      <h1>Orders</h1>\n      <Field label="Address" value={order.address} />');
    expect(refusal(placeEdit(file, { path: 'x', find: '<Field label=Address value={order.address} />', replace: '' }))).not.toContain('as the file has them now');
  });
});

describe('findHint', () => {
  it('does not mention quotes when the find has them, or the file has none there', () => {
    expect(findHint(file, '<Field label="Street" value={order.address} />')).not.toMatch(/double quotes/);
    expect(findHint(file, '<button onClick={saveAll}>Save</button>\n<p>x</p>')).not.toMatch(/double quotes/);
  });
});
