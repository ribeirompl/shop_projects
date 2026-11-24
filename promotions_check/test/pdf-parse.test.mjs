import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePromotionSheet, rowsOf } from '../src/pdf-parse.js';

/* A page laid out like the real export: header fields on the left, store
   address on the right sharing baselines, column headings, rows, footer. */
const X = { line: 36.8, code: 87.6, desc: 199.2, pack: 440.4, old: 522, new: 604.8, tax: 677 };
const H = { line: 48.7, code: 87.6, desc: 199.2, pack: 440.4, old: 514.8, new: 595.7, tax: 662 };

function page(number, of, lines, { reference = 'SA26F1102TVWC', footer = true } = {}){
  const runs = [
    { str: 'Promotion Number:', x: 67, y: 60 }, { str: '10020477', x: 156, y: 60 },
    { str: 'Promotion Reference:', x: 57, y: 74 }, { str: reference, x: 156, y: 74 },
    { str: 'Promotion Description:', x: 51, y: 90 }, { str: 'NOVEMBER END TVWC', x: 156, y: 90 },
    { str: 'BLOMTUIN', x: 744, y: 90.3 },                                   /* address, same baseline */
    { str: 'Promotion Start Date:', x: 58, y: 107 }, { str: '25 Nov 2026', x: 156, y: 106.6 },
    { str: 'Promotion Stop Date:', x: 58, y: 123 }, { str: '06 Dec 2026', x: 156, y: 122.6 },
    { str: 'Line', x: H.line, y: 144 }, { str: 'Product Code', x: H.code, y: 144 },
    { str: 'Description', x: H.desc, y: 144 }, { str: 'Pack', x: H.pack, y: 144 },
    { str: 'Old Price', x: H.old, y: 144 }, { str: 'New Price', x: H.new, y: 144 },
    { str: 'Tax Type', x: H.tax, y: 144 },
  ];
  lines.forEach((l, i) => {
    const y = 160 + i * 15.7;
    for (const [k, v] of Object.entries(l)) if (v != null)
      runs.push({ str: String(v), x: X[k], y: k === 'tax' ? y + 1.4 : y });   /* tax sits lower */
  });
  if (footer){
    runs.push({ str: 'Version:', x: 33.6, y: 565.1 }, { str: '26.3.424', x: 57.5, y: 565.1 });
    runs.push({ str: `Page ${number} of ${of}`, x: 715, y: 567.2 });
  }
  return { number, height: 595, runs };
}

const L = (line, code, desc, nw, extra = {}) => ({ line, code, desc, pack: 1, old: '79.99', new: nw, tax: '1', ...extra });

test('rows group by baseline and sort left to right', () => {
  const rows = rowsOf([{ str: 'b', x: 50, y: 10 }, { str: 'a', x: 10, y: 11.4 }, { str: 'c', x: 5, y: 30 }]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].runs.map(r => r.str), ['a', 'b']);
});

test('reads header, lines and keeps the store address out of the header', () => {
  const r = parsePromotionSheet([page(1, 1, [L('118044502', '5449000009067', 'COCA COLA 2L', '24.99')])]);
  assert.deepEqual(r.problems, []);
  assert.equal(r.header.reference, 'SA26F1102TVWC');
  assert.equal(r.header.description, 'NOVEMBER END TVWC');
  assert.equal(r.header.start, '25 Nov 2026');
  assert.deepEqual(r.lines[0], { page: 1, line: '118044502', code: '5449000009067', desc: 'COCA COLA 2L',
                                 pack: 1, old: 79.99, new: 24.99, tax: '1' });
});

test('a blank description / tax is data, not a parse problem', () => {
  const r = parsePromotionSheet([page(1, 1, [L('1', '6002291001630', null, '37.99', { tax: null })])]);
  assert.deepEqual(r.problems, []);
  assert.equal(r.lines[0].desc, null);
  assert.equal(r.lines[0].tax, null);
});

test('a blank pack is data; a non-numeric pack is a problem', () => {
  const ok = parsePromotionSheet([page(1, 1, [L('1', 'S10279097', null, '179.99', { pack: null })])]);
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.lines[0].pack, null);
  const bad = parsePromotionSheet([page(1, 1, [L('1', '1', 'A', '1.00', { pack: 'x' })])]);
  assert.match(bad.problems.join(), /bad pack "x"/);
});

test('non-ASCII text survives', () => {
  const r = parsePromotionSheet([page(1, 1, [L('1', '1', 'LIPTON ICE TEA 1.5Lt (ß)', '20.99')])]);
  assert.equal(r.lines[0].desc, 'LIPTON ICE TEA 1.5Lt (ß)');
});

test('complains loudly about malformed rows, missing footers and truncated exports', () => {
  const r = parsePromotionSheet([
    page(1, 3, [L('1', '111', 'A', 'abc')]),
    page(2, 3, [L('2', '222', 'B', '5.00')], { footer: false }),
  ]);
  const all = r.problems.join('\n');
  assert.match(all, /bad new price "abc"/);
  assert.match(all, /page 2: no "Page N of M" footer/);
  assert.match(all, /declares 3 pages but the file has 2/);
});

test('a page whose header differs from page 1 is reported', () => {
  const r = parsePromotionSheet([page(1, 2, [L('1', '1', 'A', '1.00')]), page(2, 2, [L('2', '2', 'B', '1.00')], { reference: 'OTHER' })]);
  assert.match(r.problems.join('\n'), /page 2: promotion header differs/);
});

test('duplicate line numbers are reported', () => {
  const r = parsePromotionSheet([page(1, 1, [L('7', '1', 'A', '1.00'), L('7', '2', 'B', '1.00')])]);
  assert.match(r.problems.join('\n'), /line 7 appears twice/);
});
