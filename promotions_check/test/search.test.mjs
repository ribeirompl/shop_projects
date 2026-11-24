import test from 'node:test';
import assert from 'node:assert/strict';
import { searchRows, editDistance, typoAllowance, parseQuery } from '../src/search.js';

const COLS = ['Barcode', 'Description', 'System price', 'HO price'];
const ROWS = [
  { Barcode: '6006543067580', Description: 'OK SUGAR WHITE 2 kg', 'System price': 49.99, 'HO price': 49.99 },
  { Barcode: '6006543006602', Description: 'OK CHOICE SUGAR WHITE 1 x 2kg (ß)', 'System price': 49.99, 'HO price': 49.99 },
  { Barcode: '3046920029674', Description: 'LINDT EXCELLENCE SLAB CHOCOLATE SEA SALT 100g', 'System price': 72.99, 'HO price': 74.99 },
  { Barcode: '7610400014649', Description: 'LINDT LINDOR SLAB CHOC SINGLES MILK 100g', 'System price': 72.99, 'HO price': 74.99 },
  { Barcode: '6001087365437', Description: 'OMO WASH POWDER AUTO WITH COMFORT 2kg', 'System price': 89.99, 'HO price': 89.99 },
];
const find = q => searchRows(ROWS, COLS, q);
const descs = q => find(q).rows.map(r => r.Description);

test('edit distance counts swaps as one edit, and gives up past the limit', () => {
  assert.equal(editDistance('sugar', 'suger'), 1);
  assert.equal(editDistance('sguar', 'sugar'), 1);           /* adjacent swap */
  assert.equal(editDistance('chocalate', 'chocolate'), 1);
  assert.equal(editDistance('kitten', 'sitting'), 3);
  assert.equal(editDistance('abcdef', 'uvwxyz', 1), 2);       /* early exit: > max */
});

test('word order does not matter; every word must be there', () => {
  assert.deepEqual(descs('white sugar'), ['OK SUGAR WHITE 2 kg', 'OK CHOICE SUGAR WHITE 1 x 2kg (ß)']);
  assert.deepEqual(descs('sugar choice'), ['OK CHOICE SUGAR WHITE 1 x 2kg (ß)']);
  assert.deepEqual(descs('sugar lindt'), []);
  assert.equal(find('white sugar').fuzzy, false);
});

test('small typos are forgiven, and reported as such', () => {
  assert.deepEqual(descs('suger'), ['OK SUGAR WHITE 2 kg', 'OK CHOICE SUGAR WHITE 1 x 2kg (ß)']);
  assert.deepEqual(descs('chocalate'), ['LINDT EXCELLENCE SLAB CHOCOLATE SEA SALT 100g']);
  assert.deepEqual(descs('excelence lindt'), ['LINDT EXCELLENCE SLAB CHOCOLATE SEA SALT 100g']);
  assert.deepEqual(descs('chocal'), ['LINDT EXCELLENCE SLAB CHOCOLATE SEA SALT 100g'], 'a partly typed word with a typo');
  assert.equal(find('suger').fuzzy, true);
});

test('no typo allowance for short words or numbers', () => {
  assert.equal(typoAllowance('omo'), 0);
  assert.equal(typoAllowance('74.99'), 0);
  assert.equal(typoAllowance('3046920029675'), 0);
  assert.deepEqual(descs('3046920029675'), [], 'one digit off is a different barcode');
  assert.deepEqual(descs('omp'), [], 'three letters: exact only');
});

test('partial words, prices and grouped barcodes', () => {
  assert.deepEqual(descs('sug'), ['OK SUGAR WHITE 2 kg', 'OK CHOICE SUGAR WHITE 1 x 2kg (ß)']);
  assert.deepEqual(descs('74.99'), ['LINDT EXCELLENCE SLAB CHOCOLATE SEA SALT 100g', 'LINDT LINDOR SLAB CHOC SINGLES MILK 100g']);
  assert.deepEqual(parseQuery(' 3046 9200 2967 4 '), ['3046920029674']);
  assert.deepEqual(descs('3046 9200 2967 4'), ['LINDT EXCELLENCE SLAB CHOCOLATE SEA SALT 100g']);
  assert.deepEqual(descs('SUGAR'), descs('sugar'), 'case does not matter');
});

test('fast enough: 5,000 rows, a typo query, well under a frame budget per keystroke', () => {
  const big = Array.from({ length: 5000 }, (_, i) => ({ ...ROWS[i % ROWS.length], Barcode: String(6000000000000 + i) }));
  searchRows(big, COLS, 'warm');                                /* build the index once */
  const t0 = performance.now();
  const r = searchRows(big, COLS, 'chocalate slab');
  const ms = performance.now() - t0;
  assert.equal(r.rows.length, 1000);
  assert.ok(ms < 150, `took ${ms.toFixed(0)} ms`);
});
