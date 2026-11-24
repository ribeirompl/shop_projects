/* ==========================================================================
   xlsx-parse.js — head office's SPA workbook → plain records.

   Each sheet is one promotion (or a promotion plus its COMBO twin):

     · a meta block on top   "SPA Reference: | SA26F1102WC", "Promotion Period: | …"
     · a column-heading row  "Supplier Product Code | Article Code | … | Barcode"
     · then rows of mixed kinds, all of which we classify:

       group     "26080P RCL FOODS" in column A           supplier / section heading
       deal      "BUY ANY 2 FOR" + an Adv price, no codes  multi-buy; the items under it
                                                           carry no Adv price of their own
       item      a description plus a code or a price     the thing being promoted
       subtotal  only Sally / Nett numbers                 cost subtotals, no product
       section   only a description                        "OUTDOOR", "XMAS"
       note      long text in column A                     instructions to stores
       annotation only "PI PENDING" in Normal Unit         flags on the block below

   Columns are found by HEADING TEXT, never by position: the NON FOODS sheet
   has no "Variant Discontinued" column, so everything after it shifts left.

   Anything that fits no kind is `unclassified` and reported as a problem —
   the point is that no row is dropped silently.

   Pure: takes [{ name, rows }] where rows[i] is the cell values of
   spreadsheet row (firstRow + i). xlsx-read.js produces that from SheetJS.
   ========================================================================== */

import { gtinValid } from './gtin.js';

export const HEADINGS = {
  'supplier product code':   'supplierCode',
  'article code':            'articleCode',
  'article variant code':    'variantCode',
  'article variant decription': 'desc',      /* sic — that is how head office spells it */
  'article variant description': 'desc',
  'variant discontinued':    'discontinued',
  'spa unit size':           'pack',
  'normal unit incl':        'normalCost',
  'prom unit incl':          'promoCost',
  'sally excl':              'sallyExcl',
  'sally incl':              'sallyIncl',
  'nett prom unit incl':     'nettPromo',
  'adv unit incl':           'advPrice',
  'tax rate':                'taxRate',
  'dc':                      'dc',
  'buy in period':           'buyIn',
  'prom ref':                'promRef',
  'barcode':                 'barcode',
};
const REQUIRED = ['desc', 'advPrice', 'barcode'];
const NUMERIC  = new Set(['pack', 'normalCost', 'promoCost', 'sallyExcl', 'sallyIncl', 'nettPromo', 'advPrice', 'taxRate']);
const CODES    = new Set(['supplierCode', 'articleCode', 'variantCode', 'barcode']);

/* A deal row's description. Only treated as a deal when the row also has no
   product codes — product names contain "FOR" too ("KINDER JOY … FOR BOY"). */
const DEAL_TEXT = /\b(BUY|FOR|PRICE|COMBO)\b/i;

export const normHeading = s =>
  String(s).replace(/_x000D_/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/* Cells arrive as numbers, strings, or strings that are really numbers
   ('44.99'), padded with non-breaking spaces. */
export function clean(v){
  if (v == null) return null;
  if (typeof v === 'string'){
    const s = v.replace(/ /g, ' ').replace(/_x000D_/gi, '').trim();
    return s === '' ? null : s;
  }
  return v;
}

/* Strict on purpose: anything not plainly a number is NaN, which the caller
   reports. "1,99" is NOT read as 199 — a comma is only accepted as the
   decimal mark in "12,99", and only a leading "R" is allowed. */
export function toNumber(v){
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  let s = String(v).trim().replace(/^R\s?/i, '');
  if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/* "DISCONTNUED" (sic), "Disc." … anything else in that column is reported. */
const DISCONTINUED = /^disc/i;

/* Codes as text. Excel stores barcodes as numbers, so 6001069020446 arrives
   as a number; keep every digit, never exponent notation. */
export function toCode(v){
  if (v == null) return null;
  if (typeof v === 'number') return Number.isInteger(v) ? BigInt(v).toString() : String(v);
  return String(v).trim();
}

export function dealOf(text, price, row){
  const m = String(text).match(/(\d+)\s*FOR\b/i);
  return { text: String(text), price, qty: m ? Number(m[1]) : null, row };
}

function findHeadingRow(rows){
  for (let i = 0; i < rows.length; i++){
    const set = new Set((rows[i] || []).filter(c => c != null).map(normHeading));
    if (set.has('barcode') && set.has('article code')) return i;
  }
  return -1;
}

function metaOf(rows, upto){
  const meta = {};
  for (let i = 0; i < upto; i++){
    const a = clean(rows[i]?.[0]);
    if (typeof a === 'string' && a.includes(':')){
      const key = a.split(':')[0].trim();
      const val = clean(rows[i]?.[1]);
      if (key) meta[key] = val;
    }
  }
  return meta;
}

/* Every "…Reference" entry in the meta block names a promotion in the
   system that this sheet is the source of truth for. */
export function referencesOf(meta){
  return Object.entries(meta)
    .filter(([k, v]) => /reference/i.test(k) && v != null)
    .map(([k, v]) => ({ label: k, ref: String(v).trim(), combo: /combo/i.test(k) }));
}

export function parseSheet({ name, rows, firstRow = 1, hidden = false, hiddenRows = [], hiddenCols = [] }){
  const problems = [];      /* data may be missing or wrong */
  const notices = [];       /* unusual, read in full — still shown */
  if (hidden) notices.push(`the sheet is hidden in Excel`);
  const hi = findHeadingRow(rows);
  if (hi < 0){
    /* A sheet that names a promotion but whose headings we can't find would
       otherwise lose every item quietly — that is an error, not a notice. */
    const refs = referencesOf(metaOf(rows, Math.min(rows.length, 20)));
    const used = rows.some(r => (r || []).some(c => clean(c) != null));
    if (refs.length) problems.push(`names promotion(s) ${refs.map(r => r.ref).join(', ')} but has no heading row with "Barcode" and "Article Code" — its items are NOT read`);
    else if (used) notices.push('no heading row with "Barcode" and "Article Code" — sheet not read');
    return { name, skipped: 'no heading row with "Barcode" and "Article Code"', meta: {}, refs: [], items: [], rows: [], problems, notices };
  }

  const colOf = {};
  const unknownHeadings = [];
  (rows[hi] || []).forEach((c, j) => {
    if (clean(c) == null) return;
    const field = HEADINGS[normHeading(c)];
    if (field && colOf[field] == null) colOf[field] = j;
    else unknownHeadings.push(String(c).replace(/\s+/g, ' ').trim());
  });
  if (unknownHeadings.length) notices.push(`column heading(s) not used by this tool: ${unknownHeadings.map(h => `"${h}"`).join(', ')}`);
  const missing = REQUIRED.filter(f => colOf[f] == null);
  if (missing.length) problems.push(`${name}: missing column(s) ${missing.join(', ')}`);
  const lastCol = Math.max(...Object.values(colOf));

  const meta = metaOf(rows, hi);
  /* Meta-block text outside the "Label: | value" pairs (e.g. "SALLIES NOT
     APPLICABLE TO WHOLESALE") is not used — but it may matter, so show it. */
  const metaExtra = [];
  for (let i = 0; i < hi; i++) (rows[i] || []).forEach((c, j) => { if (j > 1 && clean(c) != null) metaExtra.push(String(clean(c))); });
  if (metaExtra.length) notices.push(`text in the header block, not used by this tool: ${[...new Set(metaExtra)].map(t => `"${t}"`).join(', ')}`);
  const out = [];
  let group = null, section = null, deal = null;
  const extraSeen = new Map();          /* "col|value" → count, for one summary notice */
  const colName = j => { let s = '', n = j + 1; while (n){ s = String.fromCharCode(65 + (n - 1) % 26) + s; n = Math.floor((n - 1) / 26); } return s; };
  const hiddenSet = new Set(hiddenRows);
  const hiddenWithData = [];

  for (let i = hi + 1; i < rows.length; i++){
    const raw = rows[i] || [];
    const rowNo = firstRow + i;
    const f = {};
    for (const [field, j] of Object.entries(colOf)) f[field] = clean(raw[j]);
    const colA = clean(raw[0]);
    const extra = raw.slice(lastCol + 1).map(clean).filter(v => v != null);
    raw.forEach((v, j) => {
      if (j > lastCol && clean(v) != null){ const k = colName(j) + '|' + clean(v); extraSeen.set(k, (extraSeen.get(k) || 0) + 1); }
    });
    const filled = new Set(Object.keys(f).filter(k => f[k] != null));
    if (!filled.size && colA == null && !extra.length) continue;
    if (hiddenSet.has(rowNo)) hiddenWithData.push(rowNo);

    const adv = toNumber(f.advPrice);
    const hasAdv = adv != null && !Number.isNaN(adv);
    const hasCodes = !!(f.barcode || f.articleCode || f.variantCode);
    const only = allowed => [...filled].every(k => allowed.includes(k));
    /* Column A doubles as the group heading column, so text there alone is
       not a product code; a number there (a PLU, e.g. 267 NECTARINE) is. */
    const codeInA = f.supplierCode != null && /^\d+$/.test(String(f.supplierCode));

    let kind;
    /* A deal / combo heading: a price, no product codes. Either the wording
       says so ("BUY ANY 2 FOR", "4 FOR A PRICE", "COMBO"), or there is
       nothing in column A at all ("DAGWOOD AND 500ML COKE DRINK" 55). */
    if (f.desc && hasAdv && !hasCodes && !codeInA && (DEAL_TEXT.test(String(f.desc)) || f.supplierCode == null)){
      kind = 'deal';
      deal = dealOf(f.desc, adv, rowNo);
      if (typeof colA === 'string') group = colA;
      if (!DEAL_TEXT.test(String(f.desc)))
        notices.push(`row ${rowNo}: "${f.desc}" ${adv} read as a combo heading (a price but no product codes) — the unpriced items under it are treated as multi-buy`);
    } else if (f.desc && (hasCodes || codeInA || hasAdv)){
      kind = 'item';
      const item = { row: rowNo, group, section };
      const bad = {};
      for (const [k, v] of Object.entries(f)){
        if (NUMERIC.has(k)){
          const n = toNumber(v);
          if (Number.isNaN(n)){ bad[k] = v; item[k] = null; } else item[k] = n;
        } else item[k] = CODES.has(k) ? toCode(v) : (v == null ? null : String(v));
      }
      /* Some HO barcodes arrive as the barcode ÷ 100 (1930520049.7 for
         193052004970) — a cell once formatted with two decimals. ×100
         recovers it; the original is kept so the report can flag it. */
      const bcText = typeof f.barcode === 'string' ? f.barcode : null;
      const bcNum  = typeof f.barcode === 'number' ? f.barcode
                   : bcText && /^\d+\.\d+$/.test(bcText) ? Number(bcText) : null;   /* same fault, stored as text */
      if (bcNum != null && !Number.isInteger(bcNum)){
        const fixed = Math.round(bcNum * 100);
        item.barcodeAsTyped = String(f.barcode);
        if (Math.abs(fixed - bcNum * 100) < 1e-3 && gtinValid(fixed) === true){
          item.barcode = String(fixed);
          notices.push(`row ${rowNo}: barcode typed as ${f.barcode}, read as ${fixed} (×100; check digit valid) — "${f.desc}"`);
        } else {
          problems.push(`row ${rowNo}: barcode ${f.barcode} is not a whole number and could not be repaired — "${f.desc}" will not match by barcode`);
        }
      } else if (bcText && /^\d+(\.\d+)?E\+?\d+$/i.test(bcText)){
        item.barcodeAsTyped = bcText;
        problems.push(`row ${rowNo}: barcode "${bcText}" is in exponent form — its digits are lost — "${f.desc}" will not match by barcode`);
      } else if (bcText && !/^[A-Z0-9]+$/i.test(bcText)){
        notices.push(`row ${rowNo}: barcode cell "${bcText}" is not a barcode — treated as having none ("${f.desc}")`);
        item.barcodeAsTyped = bcText;
        item.barcode = null;
      }
      if (f.discontinued != null && !DISCONTINUED.test(String(f.discontinued)))
        notices.push(`row ${rowNo}: unexpected "Variant Discontinued" value "${f.discontinued}" — read as NOT discontinued`);
      item.discontinued = f.discontinued != null && DISCONTINUED.test(String(f.discontinued));
      if (Object.keys(bad).length) item.badNumbers = bad;
      if (extra.length) item.extra = extra.map(String);
      if (item.advPrice == null && !('advPrice' in bad) && deal) item.deal = deal;
      else if (item.advPrice != null) deal = null;
      out.push({ kind, ...item });
      continue;
    } else if (colA == null && filled.size && only(['sallyExcl', 'sallyIncl', 'nettPromo', 'normalCost'])
               && [...filled].every(k => !Number.isNaN(toNumber(f[k])))){
      kind = 'subtotal';
    } else if (typeof colA === 'string' && colA.length > 60 && !/^\d+P\b/.test(colA)){
      kind = 'note'; deal = null;
      if (filled.size > 1 || [...filled].some(k => k !== 'supplierCode'))
        notices.push(`row ${rowNo}: note row also has values that are not read: ${JSON.stringify(Object.fromEntries([...filled].filter(k => k !== 'supplierCode').map(k => [k, f[k]])))}`);
    } else if (colA != null && !hasCodes && only(['supplierCode', 'normalCost', 'buyIn', 'desc'])){
      kind = 'group'; group = String(colA); deal = null; section = null;
    } else if (filled.size === 1 && filled.has('desc')){
      kind = 'section'; section = f.desc; deal = null;
    } else if (filled.size === 1 && filled.has('normalCost')){
      kind = 'annotation';
    } else {
      kind = 'unclassified';
      problems.push(`${name} row ${rowNo}: unrecognised row ${JSON.stringify(Object.fromEntries([...filled].map(k => [k, f[k]])))}`);
    }
    out.push({ kind, row: rowNo, text: [colA, ...Object.values(f)].filter(v => v != null).join(' | ') });
  }

  const items = out.filter(r => r.kind === 'item');
  for (const it of items)
    if (it.badNumbers) problems.push(`${name} row ${it.row}: non-numeric value(s) ${JSON.stringify(it.badNumbers)}`);

  if (extraSeen.size){
    const byCol = new Map();
    for (const [k, n] of extraSeen){ const [col, v] = k.split('|'); if (!byCol.has(col)) byCol.set(col, []); byCol.get(col).push(`"${v}" ×${n}`); }
    notices.push(`values outside the known columns (kept, not compared): ` +
      [...byCol].map(([c, vs]) => `column ${c}: ${vs.slice(0, 6).join(', ')}${vs.length > 6 ? ` and ${vs.length - 6} more` : ''}`).join('; '));
  }
  if (hiddenWithData.length) notices.push(`${hiddenWithData.length} hidden row(s) with data were read anyway: rows ${hiddenWithData.join(', ')}`);
  const hiddenUsedCols = hiddenCols.filter(j => Object.values(colOf).includes(j));
  if (hiddenUsedCols.length) notices.push(`hidden column(s) ${hiddenUsedCols.map(colName).join(', ')} were read anyway`);

  return { name, headingRow: firstRow + hi, meta, refs: referencesOf(meta), items, rows: out, problems, notices };
}

export const parseWorkbook = sheets => sheets.map(parseSheet);
