import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSheet, toCode, toNumber, clean, dealOf } from '../src/xlsx-parse.js';

const HEAD = ['Supplier Product Code', 'Article Code', 'Article Variant\nCode', 'Article Variant Decription',
  'Variant\nDiscontinued', 'SPA Unit\nSize', 'Normal Unit\nIncl', 'Prom Unit\nIncl', 'Sally\nExcl', 'Sally\nIncl',
  'Nett Prom\nUnit Incl', 'Adv Unit\nIncl', 'Tax_x000D_\nRate', 'DC', 'Buy In Period', 'Prom Ref', 'Barcode'];
/* row builder by heading name, so tests read like the sheet */
const R = o => HEAD.map(h => o[h.replace(/_x000D_|\n/g, ' ').replace(/\s+/g, ' ')] ?? null);

function sheet(body, head = HEAD){
  return { name: 'T', firstRow: 1, rows: [
    ['SPA Reference: ', 'SA26F1102WC'], ['SPA COMBO Reference: ', 'SA26F1102CWC'],
    ['Promotion Period: ', '25/11/2026 to 6/12/2026'], [], head, [], ...body] };
}

test('cell helpers', () => {
  assert.equal(clean(' '), null);
  assert.equal(toNumber('44.99'), 44.99);
  assert.ok(Number.isNaN(toNumber('PI PENDING')));
  assert.equal(toCode(6001069020446), '6001069020446');
  assert.equal(toCode(80788737), '80788737');
  assert.deepEqual(dealOf('BUY ANY 3 FOR', 30, 5), { text: 'BUY ANY 3 FOR', price: 30, qty: 3, row: 5 });
  assert.equal(dealOf('COMBO', 60, 5).qty, null);
});

test('meta, references and every row kind', () => {
  const s = parseSheet(sheet([
    ['26080P RCL FOODS'],
    R({ 'Supplier Product Code': 'RP010037', 'Article Code': 12693, 'Article Variant Decription': 'NOLA MAYO 750G',
        'SPA Unit Size': 1, 'Adv Unit Incl': '39.99', 'Tax Rate': 15, 'Barcode': 6001069020446 }),
    R({ 'Sally Incl': 5, 'Nett Prom Unit Incl': 1 }),                                      /* subtotal */
    ['11140P SASKO', null, null, 'BUY ANY 2 FOR', null, null, null, null, null, null, null, 26],  /* group + deal */
    R({ 'Article Code': 19389, 'Article Variant Decription': 'MR PASTA 500 g', 'Barcode': 6002504000108 }),
    R({ 'Article Code': 15521, 'Article Variant Decription': 'KINDER JOY FOR BOY 21 g', 'Barcode': 80788737 }),
    R({ 'Article Code': 1, 'Article Variant Decription': 'RHODES JAM', 'Adv Unit Incl': 36.99, 'Barcode': 1 }),
    R({ 'Article Code': 2, 'Article Variant Decription': 'AFTER JAM', 'Barcode': 2 }),       /* deal ended at JAM */
    [null, null, null, 'OUTDOOR'],                                                           /* section */
    ['CCBSA STORES – Please claim any difference, where applicable, between the invoiced cost and the SPA cost.'],
    ['PANEL 1', null, null, null, null, null, 'PI PENDING'],                                 /* group w/ annotation */
    [null, null, null, null, null, null, 'PI PENDING'],                                      /* annotation */
    R({ 'Supplier Product Code': 267, 'Article Variant Decription': 'NECTARINE 1Kg', 'Adv Unit Incl': 34.99 }),
  ]));
  assert.deepEqual(s.problems, []);
  assert.deepEqual(s.refs, [{ label: 'SPA Reference', ref: 'SA26F1102WC', combo: false },
                            { label: 'SPA COMBO Reference', ref: 'SA26F1102CWC', combo: true }]);
  assert.equal(s.meta['Promotion Period'], '25/11/2026 to 6/12/2026');
  const kinds = s.rows.map(r => r.kind);
  assert.deepEqual(kinds, ['group', 'item', 'subtotal', 'deal', 'item', 'item', 'item', 'item',
                           'section', 'note', 'group', 'annotation', 'item']);
  const [nola, pasta, kinder, jam, after, nect] = s.items;
  assert.equal(nola.advPrice, 39.99);                       /* text '39.99' → number */
  assert.equal(nola.barcode, '6001069020446');
  assert.equal(nola.group, '26080P RCL FOODS');
  assert.equal(pasta.deal.price, 26);
  assert.equal(pasta.deal.qty, 2);
  assert.equal(kinder.deal?.price, 26, '"FOR" in a product name is not a deal row');
  assert.equal(jam.deal, undefined);
  assert.equal(after.deal, undefined, 'a priced item ends the deal block');
  assert.equal(nect.barcode, null);
  assert.equal(nect.section, null);
});

test('columns are found by heading, not position', () => {
  const head = HEAD.filter(h => !/Discontinued/.test(h));               /* NON FOODS layout */
  const row = head.map(h => ({ 'Article Variant Decription': 'COOLER BOX', 'Adv Unit\nIncl': 199.99, 'Barcode': 6001246003828, 'Article Code': 8269 })[h] ?? null);
  const s = parseSheet(sheet([row], head));
  assert.equal(s.items[0].advPrice, 199.99);
  assert.equal(s.items[0].barcode, '6001246003828');
  assert.equal(s.items[0].discontinued, false);
});

test('barcodes stored as barcode/100 are repaired, keeping what was typed', () => {
  const s = parseSheet(sheet([
    R({ 'Article Code': 1, 'Article Variant Decription': 'PLUSH', 'Adv Unit Incl': 99.99, 'Barcode': 1930520049.7 }),
    R({ 'Article Code': 2, 'Article Variant Decription': 'KEYCHAIN', 'Adv Unit Incl': 49.99, 'Barcode': 48952115123.83 }),
  ]));
  assert.deepEqual(s.items.map(i => [i.barcode, i.barcodeAsTyped]),
    [['193052004970', '1930520049.7'], ['4895211512383', '48952115123.83']]);
});

test('unrecognised rows and junk numbers are problems, not silence', () => {
  const s = parseSheet(sheet([
    [null, null, null, null, null, 1, null, null, null, null, null, null, null, 'ZF'],
    R({ 'Article Code': 1, 'Article Variant Decription': 'X', 'Adv Unit Incl': 'TBC', 'Barcode': 9 }),
  ]));
  assert.match(s.problems.join('\n'), /unrecognised row/);
  assert.match(s.problems.join('\n'), /non-numeric value\(s\) \{"advPrice":"TBC"\}/);
});

test('a sheet with no heading row is skipped, not misread', () => {
  const s = parseSheet({ name: 'Notes', rows: [['hello']] });
  assert.ok(s.skipped);
  assert.deepEqual(s.items, []);
});
