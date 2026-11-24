/* Regression tests for what the independent reviews found. Each names the
   real case that exposed it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSheet, toNumber } from '../src/xlsx-parse.js';
import { parsePromotionSheet } from '../src/pdf-parse.js';
import { compareAll, descCompatible } from '../src/compare.js';
import { gtinValid, oddLength } from '../src/gtin.js';
import { reportTables, tabOf, checklistRows } from '../src/report.js';
import { readWorkbookRows } from '../src/xlsx-read.js';
import { forScriptTag, offlineComplaint, parseComplaint } from '../build.js';
import * as XLSX from 'xlsx';

/* ---------- workbook ---------------------------------------------------- */
const HEAD = ['Supplier Product Code', 'Article Code', 'Article Variant\nCode', 'Article Variant Decription',
  'Variant\nDiscontinued', 'SPA Unit\nSize', 'Normal Unit\nIncl', 'Prom Unit\nIncl', 'Sally\nExcl', 'Sally\nIncl',
  'Nett Prom\nUnit Incl', 'Adv Unit\nIncl', 'Tax_x000D_\nRate', 'DC', 'Buy In Period', 'Prom Ref', 'Barcode'];
const col = Object.fromEntries(HEAD.map((h, i) => [h.replace(/_x000D_|\n/g, ' ').replace(/\s+/g, ' '), i]));
const R = o => { const r = Array(HEAD.length).fill(null); for (const [k, v] of Object.entries(o)) r[col[k]] = v; return r; };
const sheet = (body, extra = {}) => parseSheet({ name: 'T', firstRow: 1, rows: [
  ['SPA Reference: ', 'REF'], ['SPA COMBO Reference: ', 'CREF'], [], HEAD, ...body], ...extra });

test('FOODS MAIN 1216: a heading with text in Description is a group, not an item', () => {
  const s = sheet([
    R({ 'Supplier Product Code': 'TAKEAWAYS', 'Article Variant Decription': 'P/100G' }),
    R({ 'Supplier Product Code': 90899, 'Article Code': 'PL1', 'Article Variant Decription': 'LASAGNE', 'Adv Unit Incl': 11.99, 'Barcode': 90899 }),
  ]);
  assert.deepEqual(s.rows.map(r => r.kind), ['group', 'item']);
  assert.equal(s.items[0].group, 'TAKEAWAYS');
});

test('FOODS MAIN 1222: a priced row with no codes is a combo heading, whatever its wording', () => {
  const s = sheet([
    R({ 'Article Variant Decription': 'DAGWOOD AND 500ML COKE DRINK', 'Adv Unit Incl': 55 }),
    R({ 'Article Code': 'PL1', 'Article Variant Decription': 'DAGWOOD', 'Barcode': 90277 }),
  ]);
  assert.deepEqual(s.rows.map(r => r.kind), ['deal', 'item']);
  assert.equal(s.items[0].deal.price, 55);
  /* …but a PLU in column A makes it a product (NECTARINE 267) */
  const n = sheet([R({ 'Supplier Product Code': 267, 'Article Variant Decription': 'NECTARINE 1Kg', 'Adv Unit Incl': 34.99 })]);
  assert.equal(n.rows[0].kind, 'item');
});

test('a product row with a blank description is not silently a group', () => {
  const s = sheet([R({ 'Supplier Product Code': '15-14534', 'Normal Unit Incl': 14.47, 'Barcode': 6009516204388 })]);
  assert.equal(s.rows[0].kind, 'unclassified');
  assert.match(s.problems.join(), /unrecognised row/);
});

test('numbers are strict: a comma is never a silent ×100', () => {
  assert.equal(toNumber('1,99'), 1.99);
  assert.ok(Number.isNaN(toNumber('1,299')));
  assert.ok(Number.isNaN(toNumber('24.99R')));
  assert.equal(toNumber('R 24.99'), 24.99);
});

test('a junk Adv price under a deal stays out of the deal, and is reported', () => {
  const s = sheet([
    R({ 'Article Variant Decription': 'BUY ANY 2 FOR', 'Adv Unit Incl': 26 }),
    R({ 'Article Code': 1, 'Article Variant Decription': 'X', 'Adv Unit Incl': 'TBA', 'Barcode': 1 }),
  ]);
  assert.equal(s.items[0].deal, undefined);
  assert.match(s.problems.join(), /non-numeric/);
});

test('discontinued: only "DISC…" counts; anything else is a notice', () => {
  const s = sheet([
    R({ 'Article Code': 1, 'Article Variant Decription': 'A', 'Variant Discontinued': 'Disc.', 'Adv Unit Incl': 1, 'Barcode': 1 }),
    R({ 'Article Code': 2, 'Article Variant Decription': 'B', 'Variant Discontinued': 'NO', 'Adv Unit Incl': 1, 'Barcode': 2 }),
  ]);
  assert.deepEqual(s.items.map(i => i.discontinued), [true, false]);
  assert.match(s.notices.join(), /unexpected "Variant Discontinued" value "NO"/);
});

test('barcode ÷100 repair only when the check digit agrees; otherwise an error', () => {
  const s = sheet([
    R({ 'Article Code': 1, 'Article Variant Decription': 'OK', 'Adv Unit Incl': 1, 'Barcode': 48952115123.83 }),
    R({ 'Article Code': 2, 'Article Variant Decription': 'BAD', 'Adv Unit Incl': 1, 'Barcode': 48952115123.84 }),
  ]);
  assert.equal(s.items[0].barcode, '4895211512383');
  assert.match(s.notices.join(), /read as 4895211512383/);
  assert.match(s.problems.join(), /could not be repaired/);
});

test('loud about columns, headings and hidden rows it does not use', () => {
  const head = [...HEAD, 'Region'];
  const s = parseSheet({ name: 'T', firstRow: 1, hiddenRows: [3], hidden: true, rows: [
    ['SPA Reference: ', 'REF'], head,
    [...R({ 'Article Code': 1, 'Article Variant Decription': 'A', 'Adv Unit Incl': 1, 'Barcode': 1 }), 'REGIONAL'],
  ] });
  const n = s.notices.join('\n');
  assert.match(n, /sheet is hidden/);
  assert.match(n, /not used by this tool: "Region"/);
  assert.match(n, /hidden row\(s\) with data were read anyway: rows 3/);
});

/* ---------- PDF --------------------------------------------------------- */
test('PDF: line-number gaps and unexpected header text are notices', () => {
  const H = [['Line', 48.7], ['Product Code', 87.6], ['Description', 199.2], ['Pack', 440.4], ['Old Price', 514.8], ['New Price', 595.7], ['Tax Type', 662]];
  const line = (n, y) => [[n, 36.8], ['1', 87.6], ['A', 199.2], ['1', 440.4], ['2.00', 522], ['1.00', 604.8], ['1', 677]].map(([str, x]) => ({ str, x, y }));
  const runs = [
    { str: 'Promotion Reference:', x: 57, y: 74 }, { str: 'R', x: 156, y: 74 },
    { str: 'SURPRISE BANNER', x: 57, y: 100 },
    ...H.map(([str, x]) => ({ str, x, y: 144 })),
    ...line('100', 160), ...line('103', 176),
    { str: 'Page 1 of 1', x: 715, y: 567 },
  ];
  const r = parsePromotionSheet([{ number: 1, height: 595, runs }]);
  assert.deepEqual(r.problems, []);
  assert.match(r.notices.join('\n'), /line number gap: 101–102 not in the PDF \(page 1\)/);
  assert.match(r.notices.join('\n'), /unexpected text in the header block: "SURPRISE BANNER"/);
});

/* ---------- compare / report ------------------------------------------- */
const sysLine = (line, code, desc, nw, extra = {}) => ({ page: 1, line, code, desc, pack: 1, old: 99.99, new: nw, tax: '1', ...extra });
const hoItem = (row, barcode, desc, advPrice, extra = {}) => ({ row, barcode, desc, advPrice, pack: 1, discontinued: false, group: 'G', section: null, ...extra });
const run = (lines, items, refs = [{ label: 'SPA Reference', ref: 'REF', combo: false }]) => compareAll(
  [{ name: 'p.pdf', header: { reference: 'REF', start: '25 Nov 2026', stop: '06 Dec 2026' }, lines, problems: [] }],
  [{ name: 'S', meta: { 'Promotion Period': '25/11/2026 to 6/12/2026' }, refs, items, problems: [] }]);

test('a live duplicate never hides behind a discontinued twin', () => {
  const r = run([], [hoItem(5, '999', 'X', 1, { discontinued: true }), hoItem(6, '999', 'X', 1)]);
  assert.deepEqual(r.pairings[0].entries.map(e => [e.status, e.hoRows]).sort(),
    [['missing', [6]], ['missing-discontinued', [5]]]);
});

test('HO price shown is the one that matched, never one contradicting a Match', () => {
  const r = run([sysLine('1', '1', 'X', 4)], [hoItem(1, '1', 'X', 5), hoItem(2, '1', 'X', 4)]);
  const e = r.pairings[0].entries[0];
  assert.equal(e.status, 'match');
  assert.equal(e.expectedPrice, 4);
});

test('multi-buy item in the plain promotion has its own status', () => {
  const deal = { text: 'BUY ANY 2 FOR', price: 26, qty: 2, row: 1 };
  const r = run([sysLine('1', '1', 'X', 13)], [hoItem(2, '1', 'X', null, { deal })],
    [{ label: 'SPA Reference', ref: 'REF', combo: false }, { label: 'SPA COMBO Reference', ref: 'CREF', combo: true }]);
  assert.equal(r.pairings[0].entries[0].status, 'deal-in-plain');
  assert.equal(tabOf(r.pairings[0].entries[0]), 'extra');
});

test('items no reference covers are an error, not silence', () => {
  const r = compareAll([], [{ name: 'NOREF', meta: {}, refs: [], items: [hoItem(1, '1', 'X', 1)], problems: [] }]);
  assert.match(r.problems.map(p => `${p.level} ${p.message}`).join(), /error 1 single-price item\(s\) but no plain/);
});

test('flavours are not merged by description (LINDOR ORANGE vs MILK)', () => {
  assert.equal(descCompatible('LINDT LINDOR SLAB ORANGE 100g', 'LINDT LINDOR SLAB MILK 100 g'), false);
  assert.equal(descCompatible('OK CHOICE SUGAR WHITE 1 x 2kg (ß)', 'OK SUGAR WHITE  2 kg'), true);
  const r = run([sysLine('1', '7', 'LINDT LINDOR SLAB ORANGE 100g', 74.99)], [hoItem(1, '8', 'LINDT LINDOR SLAB MILK 100 g', 74.99)]);
  assert.deepEqual(r.pairings[0].entries.map(e => e.status).sort(), ['missing', 'system-only']);
});

test('promo above old price is a problem with its own tab; tab counts equal tab rows', () => {
  const r = run([sysLine('1', '1', 'A', 59.99, { old: 14.99 }), sysLine('2', '2', 'B', 5, { old: 9 })],
                [hoItem(1, '1', 'A', 59.99), hoItem(2, '2', 'B', 5)]);
  const e = r.pairings[0].entries.find(x => x.sys.code === '1');
  assert.equal(e.level, 'problem');
  assert.equal(tabOf(e), 'raise');
  const tables = reportTables(r, { pdfs: [], sheets: [] });
  const summary = tables.find(t => t.key === 'summary').rows[0];
  for (const [key, colName] of [['raise', 'Promo above old price'], ['check', 'To check'], ['price', 'Price differs'],
                                ['missing', 'Not in system'], ['extra', 'Not on HO sheet']])
    assert.equal(summary[colName], tables.find(t => t.key === key).rows.length, colName);
});

test('GTIN checks', () => {
  assert.equal(gtinValid('5449000009067'), true);
  assert.equal(gtinValid('2914540000000'), false);         /* County Fair line in the 8-page PDF */
  assert.equal(gtinValid('90266'), null);                  /* PLU: no opinion */
  assert.equal(oddLength('4249579'), true);                /* truncated, COUNT ON row 331 */
  assert.equal(oddLength('75656054325'), false);           /* UPC-A minus its leading zero */
});

test('Special Promotions checklist: COUNT ON and COMBO items, with marks', () => {
  const deal = { text: 'BUY ANY 2 FOR', price: 26, qty: 2, row: 1 };
  const items = [hoItem(1, '1', 'SINGLE', 10), hoItem(2, '2', 'PASTA', null, { deal })];
  const r = compareAll([], [
    { name: 'MAIN', meta: {}, items, problems: [],
      refs: [{ label: 'SPA Reference', ref: 'MAIN', combo: false }, { label: 'SPA COMBO Reference', ref: 'MAINC', combo: true }] },
    { name: 'COUNT ON', meta: {}, items: [hoItem(3, '3', 'CHEESE', 44.99)], problems: [],
      refs: [{ label: 'SPA COUNT ON Reference', ref: 'L', combo: false }] }]);
  const manual = r.sheetsWithoutPdf.filter(s => s.manual).map(s => s.ref).sort();
  assert.deepEqual(manual, ['L', 'MAINC'], 'plain MAIN needs a PDF; COMBO and COUNT ON are by hand');
  const rows = checklistRows(r, { 'MAINC|BUY ANY 2 FOR 26|2||PASTA': { state: 'ok', note: 'seen' } });
  const pasta = rows.find(x => x.Description === 'PASTA');
  assert.equal(pasta.Kind, 'Multi-buy');
  assert.equal(pasta['HO price'], 26);
  assert.equal(pasta.State, 'On system ✓');
  assert.equal(pasta.Note, 'seen');
  assert.equal(rows.find(x => x.Description === 'CHEESE').Kind, 'COUNT ON');
});

/* ---------- second review round ---------------------------------------- */

test('hidden rows/columns survive the real reader (cellStyles)', () => {
  const ws = XLSX.utils.aoa_to_sheet([['a', 'b'], [1, 2], [3, 4]]);
  ws['!rows'] = [null, { hidden: true }];
  ws['!cols'] = [null, { hidden: true }];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S');
  const r = readWorkbookRows(XLSX, new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })))[0];
  assert.deepEqual([r.hiddenRows, r.hiddenCols], [[2], [1]]);
});

test('a sheet naming a promotion but with unreadable headings is an ERROR', () => {
  const s = parseSheet({ name: 'COUNT ON', rows: [['SPA COUNT ON Reference: ', 'LREF'], ['Bar Code', 'Art Code'], ['1', '2']] });
  assert.match(s.problems.join(), /names promotion\(s\) LREF .* NOT read/);
});

test('text barcodes: decimals repaired, exponent form an error, junk is "no barcode"', () => {
  const s = sheet([
    R({ 'Article Code': 1, 'Article Variant Decription': 'A', 'Adv Unit Incl': 1, 'Barcode': '1930520049.7' }),
    R({ 'Article Code': 2, 'Article Variant Decription': 'B', 'Adv Unit Incl': 1, 'Barcode': '6.00107E+12' }),
    R({ 'Article Code': 3, 'Article Variant Decription': 'C', 'Adv Unit Incl': 1, 'Barcode': 'N/A' }),
  ]);
  assert.equal(s.items[0].barcode, '193052004970');
  assert.match(s.problems.join(), /exponent form/);
  assert.equal(s.items[2].barcode, null);
  assert.match(s.notices.join(), /"N\/A" is not a barcode/);
});

test('a combo heading inferred without deal wording is announced', () => {
  const s = sheet([R({ 'Article Variant Decription': 'DAGWOOD AND 500ML COKE DRINK', 'Adv Unit Incl': 55 })]);
  assert.match(s.notices.join(), /read as a combo heading/);
});

test('duplicate HO barcodes: identical ones folded quietly-but-noted, conflicting ones called out', () => {
  const r = run([], [hoItem(1, '9', 'X', 5), hoItem(2, '9', 'X', 5), hoItem(3, '8', 'Y', 5), hoItem(4, '8', 'Y', 6)]);
  const t = r.problems.map(p => p.message).join('\n');
  assert.match(t, /listed identically on more than one row .*9 \(rows 1, 2\)/);
  assert.match(t, /barcode 8 is listed on rows 3, 4 with DIFFERENT details/);
  const e8 = r.pairings[0].entries.find(e => e.ho?.barcode === '8');
  assert.match(e8.notes.map(n => n.text).join(), /row 4 has the same barcode but says "Y" 6/);
});

test('values beside a row (REGIONAL) are shown on that row', () => {
  const r = run([], [hoItem(1, '9', 'PIES', 29.99, { extra: ['REGIONAL'] })]);
  assert.match(r.pairings[0].entries[0].notes.map(n => n.text).join(), /HO marks this row: REGIONAL/);
});

test('a blank system line points at the line before it', () => {
  const r = run([sysLine('1', '6001001560528', 'POLAR CHILL COOLER BOX 28Lt', 179.99), sysLine('2', 'S10279097', null, 179.99)],
                [hoItem(1, '6001001560528', 'POLAR CHILL COOLER BOX 28 Lt', 179.99)]);
  const e = r.pairings[0].entries.find(x => x.sys?.code === 'S10279097');
  assert.match(e.notes.map(n => n.text).join(), /Line before it: 6001001560528 "POLAR CHILL/);
});

test('checklist: one product under two deals is two checks; an identical repeat is one', () => {
  const d1 = { text: 'BUY 2 FOR', price: 20, qty: 2, row: 1 }, d2 = { text: 'BUY 3 FOR', price: 27, qty: 3, row: 9 };
  const r = compareAll([], [{ name: 'M', meta: {}, problems: [],
    refs: [{ label: 'SPA COMBO Reference', ref: 'C', combo: true }],
    items: [hoItem(2, '5', 'BEANS', null, { deal: d1 }), hoItem(3, '5', 'BEANS', null, { deal: d1 }), hoItem(10, '5', 'BEANS', null, { deal: d2 })] }]);
  const rows = checklistRows(r);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]['HO row'], '2, 3');
  assert.notEqual(rows[0].key, rows[1].key);
});

test('summary: Match counts clean matches only, so the numbers add up', () => {
  const r = run([sysLine('1', '1', 'A', 59.99, { old: 14.99 }), sysLine('2', '2', 'B', 5, { old: 9 })],
                [hoItem(1, '1', 'A', 59.99), hoItem(2, '2', 'B', 5)]);
  const s = reportTables(r, { pdfs: [], sheets: [] }).find(t => t.key === 'summary').rows[0];
  assert.equal(s['Match'] + s['Promo above old price'], s['System lines']);
});

test('build guards: srcset, meta refresh, and HTML-comment openers in the bundle', () => {
  assert.match(offlineComplaint('<img srcset="https://x.example/a.png 2x">'), /remote/);
  assert.match(offlineComplaint('<meta http-equiv="refresh" content="0;url=https://x.example">'), /meta refresh/);
  assert.equal(offlineComplaint('<div data-tab="x" metadata="y">'), null);
  const js = forScriptTag('var a="<!--", b="<script>";');
  assert.ok(!/<!--|<script/i.test(js));
  assert.equal(parseComplaint('<script>' + js + '</script>'), null);
  assert.equal(new Function(js + ';return a+b')(), '<!--<script>');
});

test('checklist progress: per promotion, per deal, and in the Excel summary', async () => {
  const { checklistStats, checklistGroupKey } = await import('../src/report.js');
  const d = { text: 'BUY 2 FOR', price: 20, qty: 2, row: 1 };
  const r = compareAll([], [{ name: 'M', meta: {}, problems: [],
    refs: [{ label: 'SPA COMBO Reference', ref: 'C', combo: true }],
    items: [hoItem(2, '5', 'A', null, { deal: d }), hoItem(3, '6', 'B', null, { deal: d }), hoItem(4, '7', 'C', null, { deal: d })] }]);
  const rows = checklistRows(r);
  const marks = { [rows[0].key]: { state: 'ok' }, [rows[1].key]: { state: 'wrong' } };
  const st = checklistStats(rows, marks);
  assert.deepEqual(st.all, { total: 3, ok: 1, wrong: 1, todo: 1 });
  assert.deepEqual(st.byGroup.get(checklistGroupKey(rows[0])), { total: 3, ok: 1, wrong: 1, todo: 1 });
  const summary = reportTables(r, { pdfs: [], sheets: [] }, marks).find(t => t.key === 'summary').rows[0];
  assert.match(summary['Promotion-level notes'], /2 of 3 checked by hand, 1 on system, 1 wrong, 1 to do/);
});

test('columns: important first, one barcode/description, HO copies only when they differ', async () => {
  const { entryColumns, entryRow, entryKey, markStats, FINDING_MARKS } = await import('../src/report.js');
  assert.deepEqual(entryColumns('price').slice(0, 7), ['Barcode', 'Description', 'Old price', 'System price', 'HO price', 'Difference', 'Why']);
  const cols = entryColumns('price');
  assert.ok(cols.indexOf('HO row') > cols.indexOf('Why') && cols.indexOf('HO row') < cols.indexOf('PDF line'), 'HO row leads the metadata, PDF line comes late');

  const r = run([sysLine('1', '7', 'LINDT SLAB 100g', 72.99), sysLine('2', '2901542000009', 'COUNTY FAIR CHICKEN BREAST FILLETS 1 x P/kg', 79.99)],
                [hoItem(1, '7', 'LINDT SLAB  100 g', 74.99), hoItem(2, 'COU874', 'COUNTY FAIR CHICKEN FRESH BREAST FILLETS  P/kg', 79.99)]);
  const p = r.pairings[0];
  const lindt = entryRow(p, p.entries.find(e => e.sys?.code === '7'));
  assert.equal(lindt['HO barcode'], '', 'same barcode — not repeated');
  assert.equal(lindt['HO description'], '', 'same description modulo spacing/units — not repeated');
  assert.equal(lindt.Difference, -2);
  const chicken = entryRow(p, p.entries.find(e => e.sys?.code === '2901542000009'));
  assert.equal(chicken['HO barcode'], 'COU874', 'description match — HO barcode shown');
  assert.match(chicken['HO description'], /FRESH/);

  /* marks: stable key, counted per promotion */
  const e = p.entries.find(e => e.sys?.code === '7');
  const key = entryKey(p, e);
  assert.equal(key, entryKey(p, { ...e, sys: { ...e.sys, line: '999', page: 9 } }), 'PDF line/page do not change the key');
  const marked = entryRow(p, e, { [key]: { state: 'fixed', note: 'loaded 74.99', export: { id: p.pdf.exportId } } });
  assert.equal(marked.Handled, '✓ Fixed / handled');
  assert.equal(marked.Note, 'loaded 74.99');
  const st = markStats([marked, chicken], { [key]: { state: 'fixed' } }, FINDING_MARKS);
  assert.deepEqual(st.all, { total: 2, todo: 1, fixed: 1, ignored: 0 });
});

test('a "fixed" mark from an earlier export resurfaces when the finding is still there', async () => {
  const { entryRow, entryKey, markStats, FINDING_MARKS, markKeysFor, marksFile, readMarksFile, mergeMarks } = await import('../src/report.js');
  const { exportIdOf } = await import('../src/compare.js');
  const lines = [sysLine('1', '7', 'LINDT', 72.99)];
  const r = run(lines, [hoItem(1, '7', 'LINDT', 74.99)]);
  const p = r.pairings[0], e = p.entries[0], key = entryKey(p, e);
  assert.equal(p.pdf.exportId, exportIdOf({ header: {}, lines }));

  const sameExport = { [key]: { state: 'fixed', export: { id: p.pdf.exportId, printed: '24 November 2026' } } };
  assert.equal(entryRow(p, e, sameExport).markState, 'fixed', 'marked against this export: in force');

  const earlier = { [key]: { state: 'fixed', export: { id: '17 November 2026#deadbeef', printed: '17 November 2026' } } };
  const row = entryRow(p, e, earlier);
  assert.equal(row.markState, null);
  assert.equal(row.stale, true);
  assert.match(row.Why, /Marked fixed against the export printed 17 November 2026 — but still in this export/);
  assert.equal(markStats([row], earlier, FINDING_MARKS).all.todo, 1);

  const ignored = { [key]: { state: 'ignored' } };
  assert.equal(entryRow(p, e, ignored).markState, 'ignored', 'ignore carries over between exports');

  /* clear by promotion, save, load */
  const marks = { [key]: { state: 'fixed' }, 'F|OTHER|x': { state: 'ignored' }, 'REF|BUY 2 FOR 20|5||BEANS': { state: 'ok' } };
  assert.deepEqual(markKeysFor(marks, 'REF').sort(), [key, 'REF|BUY 2 FOR 20|5||BEANS'].sort());
  const back = readMarksFile(marksFile(marks, new Date('2026-11-24T10:00:00Z')));
  assert.deepEqual(back.marks, marks);
  assert.throws(() => readMarksFile('{"kind":"something else"}'), /not a promotions-check marks file/);
  assert.throws(() => readMarksFile(marksFile({ k: { state: 'maybe' } })), /unknown state "maybe"/);
  assert.throws(() => readMarksFile('not json'), /not valid JSON/);
  const m = mergeMarks({ a: { state: 'ok' }, b: { state: 'ok' } }, { b: { state: 'wrong' }, c: { state: 'ok' }, a: { state: 'ok' } });
  assert.deepEqual([m.added, m.replaced, m.same], [1, 1, 1]);
  assert.equal(m.merged.b.state, 'wrong');
});

test('third review: stale rule only for findings still listed; same-day re-export; unstamped fixes; display', async () => {
  const { entryRow, entryKey, readMarksFile, marksFile, mergeMarks } = await import('../src/report.js');
  const { exportIdOf } = await import('../src/compare.js');
  /* a "raise" finding that was really fixed becomes a clean match: keeps its ✓, no "still here" */
  const fixedNow = run([sysLine('1', '1', 'A', 59.99, { old: 69.99 })], [hoItem(1, '1', 'A', 59.99)]);
  const p = fixedNow.pairings[0], e = p.entries[0];
  const old = { [entryKey(p, e)]: { state: 'fixed', export: { id: 'earlier#00000000', printed: '17 November 2026' } } };
  const r = entryRow(p, e, old);
  assert.equal(r.stale, false);
  assert.equal(r.markState, 'fixed');
  /* still listed, mark has no export stamp: resurfaces */
  const still = run([sysLine('1', '7', 'LINDT', 72.99)], [hoItem(1, '7', 'LINDT', 74.99)]);
  const p2 = still.pairings[0], e2 = p2.entries[0];
  const r2 = entryRow(p2, e2, { [entryKey(p2, e2)]: { state: 'fixed' } });
  assert.equal(r2.stale, true);
  assert.match(r2.Why, /export not recorded/);
  /* same lines, same printed day, different file creation time: different export */
  const lines = [sysLine('1', '7', 'LINDT', 72.99)];
  assert.notEqual(exportIdOf({ header: { printed: '24 November 2026' }, created: "D:20261124090000+02'00'", lines }),
                  exportIdOf({ header: { printed: '24 November 2026' }, created: "D:20261124151500+02'00'", lines }));
  /* blank system description stays blank; HO wording goes to "HO description" */
  const blank = run([sysLine('1', '7', null, 72.99)], [hoItem(1, '7', 'HAPPINESS CHOC 400 g', 74.99)]);
  const rb = entryRow(blank.pairings[0], blank.pairings[0].entries[0]);
  assert.equal(rb.Description, '');
  assert.equal(rb['HO description'], 'HAPPINESS CHOC 400 g');
  /* leading-zero difference is not a different barcode */
  const lz = run([sysLine('1', '0193052007483', 'DOLL', 99.99)], [hoItem(1, '193052007483', 'DOLL', 99.99)]);
  assert.equal(entryRow(lz.pairings[0], lz.pairings[0].entries[0])['HO barcode'], '');
  /* marks file: export record shape checked; key order doesn't make "replaced" */
  assert.throws(() => readMarksFile(marksFile({ k: { state: 'fixed', export: 'zz' } })), /malformed export record/);
  assert.throws(() => readMarksFile('{"kind":"promotions-check marks","version":2,"marks":{"__proto__":{"state":"ok"}}}'), /not allowed/);
  const m = mergeMarks({ a: { note: 'n', state: 'ok' } }, { a: { state: 'ok', note: 'n' } });
  assert.deepEqual([m.added, m.replaced, m.same], [0, 0, 1]);
});
