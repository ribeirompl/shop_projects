/* End to end on the real exports, when they are present in this folder.
   They are shop data and are not committed, so on a fresh clone this test
   skips. The numbers below were checked by hand against the files of the
   25 Nov – 6 Dec 2026 promotion; if a parser change moves them, find out
   why before updating them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'samples');
const NEED = ['25Nov-6Dec-8Page-Promotion.pdf', '25Nov-6Dec-TV-Promotion.pdf', '25Nov-Non-Promotion.pdf',
              'WK 48 - 49 END NOVEMBER OK FOODS 8 PAGER FINAL SPA_WC.xlsx'];
const present = NEED.every(f => fs.existsSync(path.join(DIR, f)));

test('real files: parse cleanly and give the known result', { skip: !present && 'sample files not present' }, async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const XLSX  = await import('xlsx');
  const { analyse } = await import('../src/analyse.js');
  const load = f => ({ name: f, bytes: new Uint8Array(fs.readFileSync(path.join(DIR, f))) });
  const { parsed, result } = await analyse({ pdfs: NEED.slice(0, 3).map(load), workbooks: [load(NEED[3])] }, { pdfjs, XLSX });

  assert.deepEqual(result.problems.filter(p => p.level === 'error'), []);
  const notices = result.problems.map(p => p.message).join('\n');
  assert.match(notices, /line number gap: 118044827/);
  assert.match(notices, /4249579 has an unusual length/);           /* truncated barcode, COUNT ON */
  assert.match(notices, /typed as 48952115123\.83, read as 4895211512383/);
  assert.doesNotMatch(notices, /75656054325/, 'an 11-digit UPC-A missing its leading zero is fine');
  assert.deepEqual(parsed.pdfs.map(p => [p.header.reference, p.lines.length]),
    [['SA26F1102WC', 567], ['SA26F1102TVWC', 31], ['SA26F1104WC', 140]]);
  /* rows 1216 (P/100G under a heading) and 1222 (Dagwood combo heading) are not items */
  assert.deepEqual(parsed.sheets.map(s => s.items.length), [923, 303, 32, 132]);

  const by = Object.fromEntries(result.pairings.map(p => [p.ref, p.counts]));
  assert.equal(by.SA26F1102TVWC['match'], 31);
  /* 558 includes 5 matched by description: County Fair weighed chicken (3),
     and a second system barcode for OK sugar 2kg and Vitagen dog 8kg. */
  assert.equal(by.SA26F1102WC['match'], 558);
  assert.equal(by.SA26F1102WC['price-mismatch'], 8);          /* the Lindt slabs: 72.99 vs 74.99 */
  assert.equal(by.SA26F1102WC['system-only'], 1);            /* BOSS DOG HUNGER BUSTER */
  assert.equal(by.SA26F1102WC['missing'], 64);
  assert.equal(by.SA26F1104WC['price-mismatch'] ?? 0, 0);
  assert.equal(by.SA26F1104WC['match'], 139);
  assert.equal(by.SA26F1104WC['system-only'], 1);            /* blank cooler-box line S10279097 */
  assert.equal(by.SA26F1104WC['missing'], 16);

  assert.deepEqual(result.sheetsWithoutPdf.filter(s => s.manual).map(s => s.ref), ['SA26F1102CWC', 'SA26F1102LWC', 'SA26F1102LCWC', 'SA26F1104CWC']);   /* COUNT ON + multi-buys: Special Promotions */
  assert.deepEqual(result.unpairedPdfs, []);
});
