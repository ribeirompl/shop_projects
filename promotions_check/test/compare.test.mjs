import test from 'node:test';
import assert from 'node:assert/strict';
import { barcodeKey, samePrice, similarity, hoPeriod, systemDate, compareAll } from '../src/compare.js';

test('normalisers', () => {
  assert.equal(barcodeKey('0012345'), '12345');          /* Excel drops leading zeros */
  assert.equal(barcodeKey(' okfd000593 '), 'OKFD000593');
  assert.ok(samePrice(64.99, 64.99000001));
  assert.ok(!samePrice(72.99, 74.99));
  assert.ok(similarity('COUNTY FAIR CHICKEN BREAST FILLETS 1 x P/kg', 'COUNTY FAIR CHICKEN FRESH BREAST FILLETS  P/kg') >= 0.6);
  assert.ok(similarity('OLA RICH & CREAMY CHOC 1.8Lt', 'OLA RICH & CREAMY CHOC 1.8 Lt') === 1);
  assert.ok(similarity('HANDY ANDY TRIGGER', 'DOOM INSECTICIDE') < 0.2);
  assert.equal(systemDate('06 Dec 2026'), '2026-12-06');
  assert.deepEqual(hoPeriod('25/11/202 to 6/12/2026'), { text: '25/11/202 to 6/12/2026', start: null, stop: '2026-12-06' });
});

const sysLine = (line, code, desc, nw, extra = {}) => ({ page: 1, line, code, desc, pack: 1, old: 99.99, new: nw, tax: '1', ...extra });
const hoItem = (row, barcode, desc, advPrice, extra = {}) => ({ row, barcode, desc, advPrice, pack: 1, discontinued: false, group: 'G', section: null, ...extra });

function run(lines, items, { refs, period = '25/11/2026 to 6/12/2026' } = {}){
  const pdf = { name: 'p.pdf', header: { reference: 'REF', start: '25 Nov 2026', stop: '06 Dec 2026' }, lines, problems: [] };
  const sheet = { name: 'S', meta: { 'Promotion Period': period }, refs: refs || [{ label: 'SPA Reference', ref: 'REF', combo: false }], items, problems: [] };
  return compareAll([pdf], [sheet]);
}
const statusOf = (res, pred) => res.pairings[0].entries.find(pred)?.status;

test('match, price mismatch, system-only, missing', () => {
  const res = run(
    [sysLine('1', '111', 'A', 10), sysLine('2', '222', 'B', 72.99), sysLine('3', '333', 'ZEBRA STRIPES', 5)],
    [hoItem(10, '111', 'A', 10), hoItem(11, '222', 'B', 74.99), hoItem(12, '444', 'HANDY ANDY', 39.99)]);
  const p = res.pairings[0];
  assert.equal(statusOf(res, e => e.sys?.code === '111'), 'match');
  assert.equal(statusOf(res, e => e.sys?.code === '222'), 'price-mismatch');
  assert.equal(statusOf(res, e => e.sys?.code === '333'), 'system-only');
  assert.equal(statusOf(res, e => e.ho?.barcode === '444' && !e.sys), 'missing');
  assert.deepEqual(p.checks, []);
});

test('description fallback, flagged for checking', () => {
  const res = run([sysLine('1', '2901542000009', 'COUNTY FAIR CHICKEN BREAST FILLETS 1 x P/kg', 79.99)],
                  [hoItem(657, 'COU874', 'COUNTY FAIR CHICKEN FRESH BREAST FILLETS  P/kg', 79.99)]);
  const e = res.pairings[0].entries[0];
  assert.equal(e.status, 'match');
  assert.equal(e.matchedBy, 'description');
  assert.equal(e.level, 'check');
  /* HO's own code is not in the system: reported, but as a check, not a problem */
  const ho = res.pairings[0].entries.filter(x => !x.sys);
  assert.deepEqual(ho.map(x => [x.status, x.level]), [['missing-alt-barcode', 'check']]);
});

test('variants fall back to an HO row that already matched by barcode', () => {
  const res = run([sysLine('1', '193052004970', 'PLUSH COCO SURPRISE 1`s', 99.99),
                   sysLine('2', '4894680024236', 'PLUSH COCO SURPRISE 1 x 1`s (SINGLE)', 99.99)],
                  [hoItem(9, '193052004970', 'PLUSH COCO SURPRISE  1`s', 99.99)]);
  const e = res.pairings[0].entries;
  assert.deepEqual(e.map(x => [x.status, x.matchedBy]), [['match', 'barcode'], ['match', 'description']]);
});

test('line-level warnings', () => {
  const res = run([sysLine('1', '1', null, 149.99, { old: 110.99, tax: null, pack: 6 })], [hoItem(1, '1', 'X', 149.99)]);
  const text = res.pairings[0].entries[0].notes.map(n => n.text).join('\n');
  assert.match(text, /no description/);
  assert.match(text, /no tax type/);
  assert.match(text, /HIGHER than the system's old price/);
  assert.match(text, /Pack size: system 6, HO 1/);
  assert.equal(res.pairings[0].entries[0].status, 'match', 'warnings do not change a price match');
});

test('promo equal to old price is info only; blank pack is a check', () => {
  const res = run([sysLine('1', '1', 'A', 49.99, { old: 49.99, pack: null })], [hoItem(1, '1', 'A', 49.99)]);
  const [e] = res.pairings[0].entries;
  assert.deepEqual(e.notes.map(n => n.level), ['check', 'info']);
  assert.match(e.notes[0].text, /no pack size/);
  assert.match(e.notes[1].text, /no saving/);
});

test('a repaired HO barcode still matches, and is flagged', () => {
  const res = run([sysLine('1', '4895211512383', 'MINI PET KEYCHAIN', 49.99)],
                  [hoItem(186, '4895211512383', 'MINI PET KEYCHAIN', 49.99, { barcodeAsTyped: '48952115123.83' })]);
  const [e] = res.pairings[0].entries;
  assert.equal(e.matchedBy, 'barcode');
  assert.equal(e.level, 'check');
  assert.match(e.notes.map(n => n.text).join(), /malformed in the sheet \(48952115123\.83, row 186\)/);
});

test('COUNT ON references are marked as manual-only', () => {
  const res = run([], [hoItem(1, '1', 'A', 1)], { refs: [{ label: 'SPA Reference', ref: 'REF', combo: false },
                                                          { label: 'SPA COUNT ON Reference', ref: 'LREF', combo: false }] });
  assert.deepEqual(res.sheetsWithoutPdf.map(s => [s.ref, s.manual]), [['LREF', true]]);
});

test('multi-buy items belong to the COMBO promotion', () => {
  const deal = { text: 'BUY ANY 2 FOR', price: 26, qty: 2, row: 46 };
  const items = [hoItem(1, '1', 'SINGLE', 10), hoItem(47, '47', 'MR PASTA', null, { deal })];
  /* plain promotion: the deal item is expected elsewhere, not missing */
  const plain = run([sysLine('1', '1', 'SINGLE', 10)], items,
    { refs: [{ label: 'SPA Reference', ref: 'REF', combo: false }, { label: 'SPA COMBO Reference', ref: 'CREF', combo: true }] });
  assert.equal(statusOf(plain, e => e.ho?.row === 47), 'deal-not-here');
  assert.deepEqual(plain.sheetsWithoutPdf.map(s => s.ref), ['CREF']);
  /* combo promotion: bundle price or per-unit price both accepted */
  for (const price of [26, 13]){
    const c = run([sysLine('1', '47', 'MR PASTA', price)], items, { refs: [{ label: 'SPA COMBO Reference', ref: 'REF', combo: true }] });
    assert.equal(statusOf(c, e => e.sys), 'match');
    assert.equal(c.pairings[0].entries.length, 1, 'single-price items are not the combo\'s business');
  }
});

test('duplicate HO rows fold, alternate barcodes are told apart from missing products', () => {
  const res = run([sysLine('1', '6001206413681', 'DOOM', 41.99)], [
    hoItem(1, '6001206413681', 'DOOM', 41.99, { variantCode: 'V1' }),
    hoItem(2, '6004201005257', 'DOOM', 41.99, { variantCode: 'V1' }),
    hoItem(3, '90266', 'BREAD GARLIC', 19.99), hoItem(4, '90266', 'BREAD GARLIC', 19.99),
  ]);
  const e = res.pairings[0].entries;
  assert.equal(e.find(x => x.ho?.barcode === '6004201005257').status, 'missing-alt-barcode');
  const garlic = e.filter(x => x.ho?.barcode === '90266');
  assert.equal(garlic.length, 1);
  assert.deepEqual(garlic[0].hoRows, [3, 4]);
});

test('promotion-level checks: dates, and PDFs nobody asked for', () => {
  const res = run([], [], { period: '25/11/202 to 7/12/2026' });
  const t = res.pairings[0].checks.map(n => n.text).join('\n');
  assert.match(t, /start date unreadable/);
  assert.match(t, /Stop date: system 06 Dec 2026, HO 2026-12-07/);

  const stray = compareAll([{ name: 'x.pdf', header: { reference: 'NOPE' }, lines: [], problems: [] }], []);
  assert.deepEqual(stray.unpairedPdfs, [{ name: 'x.pdf', reference: 'NOPE' }]);
});
