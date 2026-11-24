/* ==========================================================================
   compare.js — line up the system's promotions against head office's sheet.

   Head office is the source of truth. For each system PDF:

     1. Pair it with the sheet whose meta block names the same reference.
        A sheet can name two: the promotion and its COMBO twin. The plain
        reference covers single-price items; the COMBO one covers the
        multi-buy items (those under a "BUY ANY 2 FOR" row).
     2. Match lines to head-office items by barcode.
     3. Lines left over are matched by description, as a suggestion to check
        (weighed items and re-coded products carry a different barcode).
     4. Whatever is still unmatched is reported from both sides.

   The price compared is head office's "Adv Unit Incl" against the system's
   "New Price". Tax type is shown, never judged: what the system's 1 / 2
   mean has not been confirmed.

   Pure: takes parsed PDFs and parsed sheets, returns a plain result.
   ========================================================================== */

export const STATUS = {
  'match':               { label: 'Match',                                level: 'ok'      },
  'price-mismatch':      { label: 'Price differs',                        level: 'problem' },
  'system-only':         { label: 'In system, not on HO sheet',           level: 'problem' },
  'missing':             { label: 'On HO sheet, not in system',           level: 'problem' },
  'deal-in-plain':       { label: 'HO multi-buy item loaded in the plain promotion', level: 'problem' },
  'missing-alt-barcode': { label: 'Not in system under this HO barcode (a similar product is)', level: 'check' },
  'missing-no-barcode':  { label: 'On HO sheet, no barcode — check by hand', level: 'check' },
  'missing-discontinued':{ label: 'On HO sheet (discontinued), not in system', level: 'info' },
  'deal-not-here':       { label: 'HO multi-buy item — belongs to the COMBO promotion', level: 'info' },
  'no-price':            { label: 'HO row has no advertised price',       level: 'info'    },
};
export const LEVELS = ['problem', 'check', 'info', 'ok'];

/* COUNT ON and multi-buy (COMBO) promotions live under "Special Promotions"
   in the retail system, which has no usable export: they can only be checked
   by hand. If a PDF for one ever is supplied, it is still compared. */
export const MANUAL_ONLY = /count\s*on|combo/i;
export const MANUAL_NOTE = 'COUNT ON and multi-buy (COMBO) promotions are set up under "Special Promotions" in the '
  + 'retail system, which cannot be exported — this tool cannot check them. Work through them on the '
  + '"Special Promotions checklist" tab.';

/* ---------- normalisation ------------------------------------------------ */

/* Excel turns barcodes into numbers, which drops leading zeros. */
export const barcodeKey = c => {
  if (c == null) return null;
  const s = String(c).replace(/\s+/g, '').toUpperCase();
  return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s;
};

import { gtinValid, oddLength } from './gtin.js';
export { gtinValid, oddLength };

export const cents = x => x == null ? null : Math.round(x * 100);
export const samePrice = (a, b) => a != null && b != null && cents(a) === cents(b);

const UNIT = { G: 'G', GR: 'G', KG: 'KG', ML: 'ML', L: 'L', LT: 'L', LTR: 'L', MM: 'MM', S: 'S', "'S": 'S', '`S': 'S' };

export function descTokens(s){
  if (!s) return new Set();
  let t = String(s).toUpperCase()
    .replace(/\(SINGLE\)|\(ß\)|\bEACH\b/g, ' ')
    .replace(/\b1\s*X\s+/g, ' ')                       /* "1 x 500ml" → "500ml" */
    .replace(/(\d+(?:\.\d+)?)\s*(KG|GR|G|ML|LTR|LT|L|MM|`S|'S|S)\b/g, (_, n, u) => ' ' + Number(n) + UNIT[u] + ' ');
  return new Set(t.split(/[^A-Z0-9./&%]+/).filter(w => w && w !== '&'));
}

export function similarity(a, b){
  const A = descTokens(a), B = descTokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}
export const DESC_THRESHOLD = 0.6;

/* Similar is not enough: "LINDOR … ORANGE 100g" and "LINDOR … MILK 100g"
   score 0.67. A description match is only allowed when one description's
   words all appear in the other — extra words on one side ("FRESH",
   "CHOICE", a truncated tail) are fine, different words on both are not. */
export function descCompatible(a, b){
  const A = descTokens(a), B = descTokens(b);
  const aOnly = [...A].some(w => !B.has(w)), bOnly = [...B].some(w => !A.has(w));
  return !(aOnly && bOnly);
}

/* ---------- dates -------------------------------------------------------- */

const MONTHS = { JAN:1, FEB:2, MAR:3, APR:4, MAY:5, JUN:6, JUL:7, AUG:8, SEP:9, OCT:10, NOV:11, DEC:12 };

/* System: "25 Nov 2026" */
export function systemDate(s){
  const m = String(s || '').match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})$/);
  if (!m || !MONTHS[m[2].toUpperCase()]) return null;
  return `${m[3]}-${String(MONTHS[m[2].toUpperCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/* Head office: "25/11/2026 to 6/12/2026" — typed by hand, so check it. */
export function hoPeriod(s){
  const parts = String(s || '').split(/\s+to\s+/i);
  const one = p => {
    const m = String(p || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m || +m[1] < 1 || +m[1] > 31 || +m[2] < 1 || +m[2] > 12) return null;
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  };
  return { text: s, start: one(parts[0]), stop: one(parts[1]) };
}

/* ---------- one pairing -------------------------------------------------- */

function note(level, text){ return { level, text }; }
/* Values HO put beside a row, outside the known columns (e.g. "REGIONAL"):
   not compared, but shown on the row itself so they can explain a finding. */
const extraNotes = items => {
  const vals = [...new Set(items.flatMap(i => i.extra || []))];
  return vals.length ? [note('info', `HO marks this row: ${vals.join(', ')}`)] : [];
};
const malformed = it => note('check', `HO barcode is malformed in the sheet (${it.barcodeAsTyped}, row ${it.row}) — read as ${it.barcode}; tell head office`);

function lineNotes(sys){
  const n = [];
  if (!sys.desc) n.push(note('check', 'System prints no description for this line'));
  if (!sys.tax)  n.push(note('check', 'System prints no tax type for this line'));
  if (sys.pack == null) n.push(note('check', 'System prints no pack size for this line'));
  if (gtinValid(sys.code) === false) n.push(note('check', `System barcode ${sys.code} fails the check digit — mistyped?`));
  if (sys.old === 0) n.push(note('check', 'System old price is 0.00'));
  else if (sys.old != null && sys.new != null && cents(sys.new) > cents(sys.old))
    n.push(note('problem', `Promo price ${sys.new.toFixed(2)} is HIGHER than the system's old price ${sys.old.toFixed(2)}`));
  else if (sys.old != null && sys.new != null && cents(sys.new) === cents(sys.old))
    n.push(note('info', `Promo price equals the system's old price — no saving`));
  return n;
}

/* The price a head-office row expects in this promotion, as a set of
   acceptable values (a multi-buy may be loaded as the bundle price or the
   per-unit price — no COMBO export has been seen yet to say which). */
function expectedPrices(items, combo){
  const out = new Set();
  for (const it of items){
    if (combo && it.deal){
      out.add(cents(it.deal.price));
      if (it.deal.qty){                      /* 3 FOR 20 may be loaded as 6.66 or 6.67 */
        const unit = it.deal.price * 100 / it.deal.qty;
        out.add(Math.floor(unit + 1e-9)); out.add(Math.ceil(unit - 1e-9));
      }
    } else if (it.advPrice != null) out.add(cents(it.advPrice));
  }
  return out;
}

function compareMatched(sys, items, combo, matchedBy){
  const notes = lineNotes(sys);
  const ho = items[0];

  if (matchedBy === 'description'){
    notes.unshift(note('check', ho.barcode
      ? `Matched by description only — barcodes differ (system ${sys.code}, HO ${ho.barcode})`
      : `Matched by description only — HO row has no barcode`));
  }
  const prices = new Set(items.map(i => i.advPrice).filter(p => p != null).map(cents));
  if (prices.size > 1) notes.push(note('check', `HO lists this barcode ${items.length} times with different prices (${[...prices].map(c => (c / 100).toFixed(2)).join(', ')})`));
  const dealInPlain = !combo && items.every(i => i.advPrice == null && i.deal);
  if (dealInPlain)
    notes.push(note('problem', `HO lists this as multi-buy "${ho.deal.text} ${ho.deal.price}" — expected in Special Promotions, not here`));
  if (combo && items.every(i => !i.deal))
    notes.push(note('check', 'HO lists this as a single-price item, not a multi-buy'));
  if (items.some(i => i.discontinued)) notes.push(note('info', 'HO marks this variant discontinued'));
  for (const i of items) if (i.barcodeAsTyped) notes.push(malformed(i));
  notes.push(...extraNotes(items));
  if (ho.pack != null && sys.pack != null && ho.pack !== sys.pack)
    notes.push(note('check', `Pack size: system ${sys.pack}, HO ${ho.pack}`));

  const expected = expectedPrices(items, combo);
  let status;
  if (dealInPlain) status = 'deal-in-plain';
  else if (expected.size === 0){ status = 'price-mismatch'; notes.push(note('problem', 'HO row has no price to compare against')); }
  else status = expected.has(cents(sys.new)) ? 'match' : 'price-mismatch';

  /* Show the HO price that was accepted, or the nearest one — never one that
     contradicts the status. */
  let expectedPrice = null;
  if (expected.size && sys.new != null){
    const target = cents(sys.new);
    expectedPrice = [...expected].reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a) / 100;
  }
  return { status, matchedBy, sys, ho, hoRows: items.map(i => i.row), expectedPrice, notes };
}

export function comparePairing(pdf, sheet, ref){
  const combo = ref.combo;
  const all = sheet.items;
  const inScope = it => combo ? !!it.deal : !it.deal;

  const byCode = new Map();
  for (const it of all){
    const k = barcodeKey(it.barcode);
    if (!k) continue;
    if (!byCode.has(k)) byCode.set(k, []);
    byCode.get(k).push(it);
  }

  const entries = [];
  const used = new Set();            /* head-office items matched by barcode */
  const leftover = [];

  for (const sys of pdf.lines){
    const items = byCode.get(barcodeKey(sys.code));
    if (items){
      items.forEach(i => used.add(i));
      entries.push(compareMatched(sys, items, combo, 'barcode'));
    } else leftover.push(sys);
  }

  /* Description fallback, against every in-scope HO item — including ones
     already matched by barcode. A single HO row legitimately covers several
     system lines: one fresh-chicken row and its weighed-item barcodes, or one
     toy-range row and each colour variant the system loads separately. Every
     such match is flagged for checking, so a loose fit cannot pass silently. */
  const candidates = all.filter(inScope);
  const byDescription = new Map();   /* HO item → system codes matched to it by description */
  for (const sys of leftover){
    let best = null, bestScore = 0, closest = null, closestScore = 0;
    for (const it of candidates){
      const s = similarity(sys.desc, it.desc);
      if (s > closestScore){ closest = it; closestScore = s; }
      if (s > bestScore && descCompatible(sys.desc, it.desc)){ best = it; bestScore = s; }
    }
    if (best && bestScore >= DESC_THRESHOLD){
      const e = compareMatched(sys, [best], combo, 'description');
      e.similarity = Math.round(bestScore * 100) / 100;
      if (used.has(best))
        e.notes.unshift(note('check', `Extra system barcode: HO lists this product only under ${best.barcode}, which is matched separately`));
      entries.push(e);
      if (!byDescription.has(best)) byDescription.set(best, new Set());
      byDescription.get(best).add(sys.code);
    } else {
      [best, bestScore] = [closest, closestScore];
      const notes = lineNotes(sys);
      if (best && bestScore >= 0.35) notes.push(note('info', `Closest HO description: "${best.desc}" (row ${best.row})`));
      if (!sys.desc){
        /* no description to go on — the line before it is often the same product under another code */
        const prev = pdf.lines[pdf.lines.indexOf(sys) - 1];
        if (prev) notes.push(note('info', `Line before it: ${prev.code} "${prev.desc ?? ''}" at ${prev.new?.toFixed(2) ?? '?'}`));
      }
      entries.push({ status: 'system-only', matchedBy: null, sys, ho: null, hoRows: [], expectedPrice: null, notes });
    }
  }

  /* Head office often lists one product on several rows: the same barcode
     twice, or the product under each of its codes (EAN + in-store PLU).
     Identical barcodes are reported once. A product found in the system
     under SOME of its codes is a different finding from one that is absent
     altogether: the missing code may still ring up at full price. */
  const siblingKey = it => it.variantCode
    ? 'v:' + it.variantCode
    : it.articleCode ? 'a:' + it.articleCode + '|' + [...descTokens(it.desc)].sort().join(' ') : null;
  const foundUnder = new Map();          /* siblingKey → system codes that matched */
  for (const e of entries) if (e.sys && e.ho && e.matchedBy === 'barcode'){
    for (const row of e.hoRows){
      const it = all.find(i => i.row === row);
      const k = it && siblingKey(it);
      if (k){ if (!foundUnder.has(k)) foundUnder.set(k, new Set()); foundUnder.get(k).add(e.sys.code); }
    }
  }

  /* Fold duplicate HO rows into one entry only when they would get the same
     status — a live row must never hide behind a discontinued twin. */
  const reported = new Map();            /* barcodeKey|status → entry */
  for (const it of all){
    if (used.has(it)) continue;
    const viaDesc = byDescription.get(it);
    if (viaDesc && !it.barcode) continue;  /* fully accounted for by its description match */

    let status;
    const notes = [];
    if (!inScope(it)){
      if (combo) continue;                     /* single-price items: the plain promotion's business */
      status = 'deal-not-here';
    }
    else if (it.advPrice == null && !it.deal) status = 'no-price';
    else if (it.discontinued) status = 'missing-discontinued';
    else if (!it.barcode) status = 'missing-no-barcode';
    else if (viaDesc){
      /* The product looks loaded, but not under HO's barcode: that barcode
         may still ring up at full price. */
      status = 'missing-alt-barcode';
      notes.push(note('check', `A system line with a matching description has barcode ${[...viaDesc].join(', ')}`));
    }
    else if (foundUnder.has(siblingKey(it))){
      status = 'missing-alt-barcode';
      notes.push(note('check', `Same product is in the system under ${[...foundUnder.get(siblingKey(it))].join(', ')}`));
    }
    else status = 'missing';
    if (it.barcodeAsTyped) notes.push(malformed(it));

    const fold = barcodeKey(it.barcode) ? barcodeKey(it.barcode) + '|' + status : null;
    if (fold && reported.has(fold)){
      const first = reported.get(fold);
      first.hoRows.push(it.row);
      if (it.desc !== first.ho.desc || it.advPrice !== first.ho.advPrice)
        first.notes.push(note('check', `HO row ${it.row} has the same barcode but says "${it.desc}" ${it.advPrice ?? ''}`));
      continue;
    }
    notes.push(...extraNotes([it]));
    const e = { status, matchedBy: null, sys: null, ho: it, hoRows: [it.row],
                expectedPrice: combo && it.deal ? it.deal.price : it.advPrice, notes };
    entries.push(e);
    if (fold) reported.set(fold, e);
  }

  for (const e of entries) e.level = levelOf(e);

  /* Promotion-level checks */
  const checks = [];
  const meta = sheet.meta || {};
  const periodText = Object.entries(meta).find(([k]) => /period/i.test(k))?.[1];
  const period = hoPeriod(periodText);
  const sysStart = systemDate(pdf.header.start), sysStop = systemDate(pdf.header.stop);
  if (periodText == null) checks.push(note('check', 'HO sheet has no "Promotion Period"'));
  else {
    if (!period.start) checks.push(note('check', `HO start date unreadable in "${periodText}"`));
    else if (!sysStart) checks.push(note('check', `System start date unreadable ("${pdf.header.start ?? ''}")`));
    else if (period.start !== sysStart) checks.push(note('problem', `Start date: system ${pdf.header.start}, HO ${period.start}`));
    if (!period.stop) checks.push(note('check', `HO stop date unreadable in "${periodText}"`));
    else if (!sysStop) checks.push(note('check', `System stop date unreadable ("${pdf.header.stop ?? ''}")`));
    else if (period.stop !== sysStop) checks.push(note('problem', `Stop date: system ${pdf.header.stop}, HO ${period.stop}`));
  }

  const counts = {};
  for (const e of entries) counts[e.status] = (counts[e.status] || 0) + 1;
  const levels = {};
  for (const e of entries) levels[e.level] = (levels[e.level] || 0) + 1;

  return { ref: ref.ref, refLabel: ref.label, combo, pdf: { name: pdf.name, header: pdf.header, exportId: exportIdOf(pdf) },
           sheet: sheet.name, checks, counts, levels, entries };
}

/* Identifies one export of a promotion: its printed date, the PDF's own
   creation time (to the second — so two exports printed the same day, even
   identical ones, differ), and a fingerprint of every line (FNV-1a over
   line, code, prices, pack, tax). A "fixed" mark records it, so it can tell
   whether it was made against this export or an earlier one. */
export function exportIdOf(pdf){
  let h = 0x811c9dc5;
  const feed = s => { for (let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } };
  feed(`${pdf.created ?? ''}\n`);
  for (const l of pdf.lines || []){
    const s = `${l.line}|${l.code}|${l.old}|${l.new}|${l.pack}|${l.tax}\n`;
    feed(s);
  }
  return `${pdf.header?.printed ?? 'undated'}#${h.toString(16).padStart(8, '0')}`;
}

export function levelOf(e){
  let lvl = STATUS[e.status].level;
  for (const n of e.notes) if (LEVELS.indexOf(n.level) < LEVELS.indexOf(lvl)) lvl = n.level;
  return lvl;
}

/* ---------- everything --------------------------------------------------- */

/* pdfs:   [{ name, header, lines, problems }]
   sheets: [{ name, refs, items, problems, ... }] (from parseSheet) */
export function compareAll(pdfs, sheets){
  /* level: 'error'  — data may be missing or wrong;
            'notice' — unusual, but read without loss. Both are shown loudly. */
  const problems = [];
  const add = (level, source, message) => problems.push({ level, source, message });
  for (const p of pdfs){
    for (const m of p.problems) add('error', p.name, m);
    for (const m of p.notices || []) add('notice', p.name, m);
  }
  for (const s of sheets){
    for (const m of s.problems || []) add('error', s.name, m);
    for (const m of s.notices || []) add('notice', s.name, m);
  }

  const refIndex = new Map();
  for (const s of sheets) for (const r of s.refs || []){
    const k = r.ref.toUpperCase();
    if (refIndex.has(k)) add('error', s.name, `reference ${r.ref} also appears on sheet ${refIndex.get(k).sheet.name} — this sheet's items under it are NOT checked`);
    else refIndex.set(k, { sheet: s, ref: r });
  }

  /* Every HO item must be covered by some reference, or it is invisible.
     And say out loud what is odd about the sheet's barcodes, even where it
     does not change a result: duplicates are folded, bad codes may not match. */
  for (const s of sheets){
    if (!s.items?.length) continue;
    const seen = new Map();
    for (const it of s.items){
      const k = barcodeKey(it.barcode);
      if (!k) continue;
      if (!seen.has(k)) seen.set(k, []);
      seen.get(k).push(it);
      if (gtinValid(it.barcode) === false) add('notice', s.name, `row ${it.row}: barcode ${it.barcode} fails the check digit ("${it.desc}")`);
      else if (oddLength(it.barcode)) add('notice', s.name, `row ${it.row}: barcode ${it.barcode} has an unusual length (${String(it.barcode).length} digits) — digits lost? ("${it.desc}")`);
    }
    /* Identical repeats are harmless; repeats that DISAGREE mean head office
       has two answers for one barcode — say so on their own. */
    const sig = it => [it.desc ?? '', it.advPrice ?? '', it.deal ? it.deal.text + it.deal.price : ''].join('|');
    const dups = [...seen].filter(([, its]) => its.length > 1);
    const same = dups.filter(([, its]) => new Set(its.map(sig)).size === 1);
    const differ = dups.filter(([, its]) => new Set(its.map(sig)).size > 1);
    if (same.length) add('notice', s.name, `${same.length} barcode(s) listed identically on more than one row (reported once): ` +
      same.map(([k, its]) => `${k} (rows ${its.map(i => i.row).join(', ')})`).join('; '));
    for (const [k, its] of differ)
      add('notice', s.name, `barcode ${k} is listed on rows ${its.map(i => i.row).join(', ')} with DIFFERENT details — ` +
        its.map(i => `row ${i.row}: "${i.desc}" ${i.advPrice ?? (i.deal ? `${i.deal.text} ${i.deal.price}` : 'no price')}`).join('; ') + ' — which is right?');
    const refs = s.refs || [];
    const plain = s.items.filter(i => !i.deal).length, deal = s.items.filter(i => i.deal).length;
    if (plain && !refs.some(r => !r.combo)) add('error', s.name, `${plain} single-price item(s) but no plain "… Reference" in the sheet's header — they are NOT checked`);
    if (deal && !refs.some(r => r.combo)) add('error', s.name, `${deal} multi-buy item(s) but no "COMBO Reference" in the sheet's header — they are NOT checked`);
  }

  const pairings = [], unpairedPdfs = [];
  const seenRefs = new Map();
  for (const p of pdfs){
    const ref = (p.header.reference || '').toUpperCase();
    const hit = refIndex.get(ref);
    if (!hit){ unpairedPdfs.push({ name: p.name, reference: p.header.reference || null }); continue; }
    if (seenRefs.has(ref)) add('notice', p.name, `same promotion ${p.header.reference} as ${seenRefs.get(ref)} — both compared, results listed twice`);
    seenRefs.set(ref, p.name);
    pairings.push(comparePairing(p, hit.sheet, hit.ref));
  }

  const sheetsWithoutPdf = [];
  for (const [k, { sheet, ref }] of refIndex){
    if (seenRefs.has(k)) continue;
    const inRef = sheet.items.filter(it => ref.combo ? it.deal : !it.deal);
    if (inRef.length) sheetsWithoutPdf.push({ sheet: sheet.name, ref: ref.ref, label: ref.label, combo: ref.combo,
                                              items: inRef.length, manual: MANUAL_ONLY.test(ref.label), list: inRef });
  }

  return { pairings, unpairedPdfs, sheetsWithoutPdf, problems };
}
