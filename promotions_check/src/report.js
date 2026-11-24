/* ==========================================================================
   report.js — the result as flat tables. Shared by the on-screen report
   and the Excel download, so both always show the same columns.

     reportTables(result, parsed) → [{ key, title, blurb, columns, rows }]
     workbookOf(XLSX, tables)     → SheetJS workbook

   Rows are plain objects keyed by column name; values are strings or
   numbers (numbers stay numbers so Excel can sort and sum them).
   ========================================================================== */

import { STATUS, MANUAL_NOTE, gtinValid, oddLength, descCompatible, barcodeKey } from './compare.js';

/* ---- columns ---------------------------------------------------------------
   Each tab leads with what matters for it — barcode, description, the
   relevant prices and WHY it is listed — then the user's mark and note, then
   metadata (HO row first; PDF line/page last). One barcode and one
   description: the HO ones appear separately only when they differ from the
   system's (a description-only match), since a barcode match makes them the
   same thing twice. */
const LEAD = {
  price:   ['Barcode', 'Description', 'Old price', 'System price', 'HO price', 'Difference', 'Why'],
  missing: ['Barcode', 'Description', 'HO price', 'Why'],
  extra:   ['Barcode', 'Description', 'Old price', 'System price', 'Why'],
  raise:   ['Barcode', 'Description', 'Old price', 'System price', 'HO price', 'Why'],
  check:   ['Barcode', 'Description', 'Old price', 'System price', 'HO price', 'Why'],
  all:     ['Status', 'Barcode', 'Description', 'Old price', 'System price', 'HO price', 'Difference', 'Why'],
};
const MARK_COLUMNS = ['Handled', 'Note'];
const META = ['HO row', 'Promotion', 'Level', 'HO barcode', 'HO description', 'System pack', 'HO pack',
  'Group', 'Deal', 'Discontinued', 'Matched by', 'System tax type', 'HO tax rate', 'PDF line', 'PDF page'];
export const entryColumns = tab => [...LEAD[tab], ...MARK_COLUMNS, ...META];

/* Marks staff can put on a row. Findings: dealt with, or deliberately left.
   Checklist: confirmed on the Special Promotions page, or found wrong there. */
export const FINDING_MARKS   = { fixed: '✓ Fixed / handled', ignored: '⊘ Ignored' };
export const CHECKLIST_MARKS = { ok: '✓ On system', wrong: '✗ Wrong' };
export const MARK_LABEL = { ok: 'On system ✓', wrong: 'Wrong ✗' };     /* checklist "State" column text */

const LEVEL_LABEL = { problem: 'Problem', check: 'Check', info: 'Info', ok: 'OK' };
/* "Same" includes one being a truncation of the other (the system cuts
   long descriptions off): only genuinely different words count. */
const sameDesc = (a, b) => descCompatible(a, b);

/* Stable across re-runs (no PDF line numbers, no HO row numbers): the same
   finding in next week's export carries the same mark. The status is part
   of it, so a fixed price that now matches does not inherit an old mark. */
export const entryKey = (p, e) => ['F', p.ref + (p.combo ? '(combo)' : ''), e.status,
  e.sys?.code ?? '', e.ho?.barcode ?? '', e.sys?.desc ?? e.ho?.desc ?? ''].join('|');

/* entryKey is unique on the real data, but two HO-only findings with no
   barcode and the same wording would collide — one tick marking both, the
   cursor stuck. Number repeats within a promotion (stable: entries come in
   a fixed order). */
const keyCache = new WeakMap();
function uniqueKey(p, e){
  if (!keyCache.has(p)){
    const seen = new Map(), out = new Map();
    for (const x of p.entries){
      const k = entryKey(p, x), n = (seen.get(k) ?? 0) + 1;
      seen.set(k, n);
      out.set(x, n === 1 ? k : `${k}|#${n}`);
    }
    keyCache.set(p, out);
  }
  return keyCache.get(p).get(e) ?? entryKey(p, e);
}

export function entryRow(p, e, marks = {}){
  const s = e.sys, h = e.ho;
  const diff = s && e.expectedPrice != null && s.new != null
    ? Math.round((s.new - e.expectedPrice) * 100) / 100 : null;
  const key = uniqueKey(p, e);
  const m = marks[key] || {};
  const exportId = p.pdf?.exportId ?? null;
  /* A "fixed" mark on a finding that is STILL LISTED (it has a tab), made
     against a different export — or with no record of which export (older
     marks, older files) — is a fix that didn't take: back to To do, and
     say so. A finding that really was fixed is no longer listed, so its
     row (on All lines) keeps the ✓. */
  const stale = m.state === 'fixed' && tabOf(e) !== null && !!exportId && m.export?.id !== exportId;
  const markState = stale ? null : (m.state ?? null);
  const staleNote = !stale ? '' : m.export?.id
    ? `Marked fixed against the export printed ${m.export.printed ?? '(unknown date)'} — but still in this export`
    : 'Marked fixed (export not recorded) — but still in this export';
  const status = STATUS[e.status].label + (e.matchedBy === 'description' && e.status === 'match' ? ' (by description)' : '');
  const notes = e.notes.map(n => n.text).join('; ');
  return {
    key, ref: p.ref, level: e.level, stale: !!stale,     /* helpers, not columns */
    markState, exportId, printed: p.pdf?.header?.printed ?? null,
    'Status':          status,
    'Barcode':         s?.code ?? h?.barcode ?? '',
    /* the system's own wording; blank when it printed none (Why says so,
       and HO's wording is then in "HO description") */
    'Description':     s ? (s.desc ?? '') : (h?.desc ?? ''),
    'Old price':       s?.old ?? '',
    'System price':    s?.new ?? '',
    'HO price':        e.expectedPrice ?? '',
    'Difference':      diff ?? '',
    /* Where a tab holds one status, the tab already says it: lead with the
       notes. Tabs that mix statuses (not in system, not on HO) keep it. */
    'Why':             [staleNote, ['match', 'price-mismatch'].includes(e.status) ? notes : [status, notes].filter(Boolean).join(' — ')].filter(Boolean).join(' — '),
    'Handled':         FINDING_MARKS[markState] ?? (stale ? 'Was fixed — still here' : ''),
    'Note':            m.note ?? '',
    'HO row':          e.hoRows.join(', '),
    'Promotion':       p.ref + (p.combo ? ' (combo)' : ''),
    'Level':           LEVEL_LABEL[e.level],
    'HO barcode':      h && s && h.barcode && barcodeKey(h.barcode) !== barcodeKey(s.code) ? h.barcode : '',
    /* shown when it says something new: a different product wording, or
       the description a description-only match was made on */
    'HO description':  h && s && h.desc && (!s.desc || e.matchedBy === 'description' || !sameDesc(h.desc, s.desc)) ? h.desc : '',
    'System pack':     s?.pack ?? '',
    'HO pack':         h?.pack ?? '',
    'Group':           h ? [h.group, h.section].filter(Boolean).join(' / ') : '',
    'Deal':            h?.deal ? `${h.deal.text} ${h.deal.price}` : '',
    'Discontinued':    h?.discontinued ? 'yes' : '',
    'Matched by':      e.matchedBy ?? '',
    'System tax type': s?.tax ?? '',
    'HO tax rate':     h?.taxRate ?? '',
    'PDF line':        s?.line ?? '',
    'PDF page':        s?.page ?? '',
  };
}

/* Progress on any markable rows: { total, todo, <state>: n } overall and per
   promotion (row.ref). */
export function markStats(rows, marks, states){
  const blank = () => Object.fromEntries([['total', 0], ['todo', 0], ...Object.keys(states).map(k => [k, 0])]);
  const out = { all: blank(), byRef: new Map() };
  for (const r of rows){
    /* rows that know their effective state (a stale "fixed") say so */
    const st = 'markState' in r ? r.markState : marks[r.key]?.state;
    const k = st && st in states ? st : 'todo';
    const p = out.byRef.get(r.ref) ?? out.byRef.set(r.ref, blank()).get(r.ref);
    for (const x of [out.all, p]){ x.total++; x[k]++; }
  }
  return out;
}

const ORDER = { problem: 0, check: 1, info: 2, ok: 3 };
/* Within a level: system lines in line order, then HO-only rows in row order. */
const sortKey = e => e.sys ? [0, Number(e.sys.line) || 0] : [1, e.ho?.row ?? 0];
const byLevelThenLine = (a, b) => {
  const ka = sortKey(a.e), kb = sortKey(b.e);
  return ORDER[a.e.level] - ORDER[b.e.level] || ka[0] - kb[0] || ka[1] - kb[1];
};

/* Which tab an entry belongs to besides "All lines". ONE definition, used
   for both the tabs and every count, so a count always equals its tab. */
export function tabOf(e){
  if (e.status === 'price-mismatch') return 'price';
  if (['missing', 'missing-alt-barcode', 'missing-no-barcode'].includes(e.status)) return 'missing';
  if (['system-only', 'deal-in-plain'].includes(e.status)) return 'extra';
  /* price agrees with HO, but is above what the system charges today */
  if (e.status === 'match' && e.notes.some(n => n.level === 'problem' && /HIGHER than the system's old price/.test(n.text))) return 'raise';
  if (e.level === 'problem' || e.level === 'check') return 'check';
  return null;
}

/* ---- Special Promotions checklist ----------------------------------------
   Items no export covers (COUNT ON, multi-buys), for ticking off by hand on
   the system's Special Promotions page. `marks` holds what staff ticked:
   { [key]: { state: 'ok' | 'wrong', note } }. Keys avoid row numbers, which
   shift when head office re-issues the workbook. */
/* Identifies one thing to check: the same product under two different deals
   is two checks; an identical row repeated by head office is one. */
export const checklistKey = (ref, it) => [ref, it.deal ? `${it.deal.text} ${it.deal.price}` : '',
  it.barcode ?? '', it.variantCode ?? it.articleCode ?? '', it.desc ?? ''].join('|');
export function checklistRows(result, marks = {}){
  const rows = [];
  const byKey = new Map();
  for (const s of result.sheetsWithoutPdf){
    if (!s.manual) continue;
    for (const it of s.list){
      const key = checklistKey(s.ref, it);
      if (byKey.has(key)){ byKey.get(key)['HO row'] += `, ${it.row}`; continue; }   /* identical repeat */
      const m = marks[key] || {};
      const warn = gtinValid(it.barcode) === false ? 'barcode fails check digit'
                 : oddLength(it.barcode) ? 'barcode has unusual length' : '';
      const row = {
        key,
        dealRow: it.deal?.row ?? null,     /* helper: one heading per deal, even when two read alike */
        ref: s.ref,
        'Promotion': s.ref,
        'Kind': /count\s*on/i.test(s.label) ? (s.combo ? 'COUNT ON multi-buy' : 'COUNT ON') : 'Multi-buy',
        'Deal': it.deal ? `${it.deal.text} ${it.deal.price}` : '',
        'Group': [it.group, it.section].filter(Boolean).join(' / '),
        'HO row': String(it.row),
        'Barcode': it.barcode ?? '',
        'Description': it.desc ?? '',
        'HO price': it.deal ? it.deal.price : (it.advPrice ?? ''),
        'Discontinued': it.discontinued ? 'yes' : '',
        'Warning': warn,
        'State': MARK_LABEL[m.state] ?? '',
        'Note': m.note ?? '',
      };
      byKey.set(key, row);
      rows.push(row);
    }
  }
  return rows;
}
/* Progress through the checklist: overall, per promotion, and per deal
   heading (`groupKey`), as { total, ok, wrong, todo }. */
export const checklistGroupKey = r => r.Promotion + '|' + (r.dealRow ?? r.Kind);
export function checklistStats(rows, marks = {}){
  const blank = () => ({ total: 0, ok: 0, wrong: 0, todo: 0 });
  const out = { all: blank(), byPromotion: new Map(), byGroup: new Map() };
  for (const r of rows){
    const st = marks[r.key]?.state;
    const k = st === 'ok' ? 'ok' : st === 'wrong' ? 'wrong' : 'todo';
    const p = out.byPromotion.get(r.Promotion) ?? out.byPromotion.set(r.Promotion, blank()).get(r.Promotion);
    const g = out.byGroup.get(checklistGroupKey(r)) ?? out.byGroup.set(checklistGroupKey(r), blank()).get(checklistGroupKey(r));
    for (const s of [out.all, p, g]){ s.total++; s[k]++; }
  }
  return out;
}

export const CHECKLIST_COLUMNS = ['Barcode', 'Description', 'HO price', 'Warning', 'State', 'Note',
  'HO row', 'Promotion', 'Kind', 'Deal', 'Group', 'Discontinued'];

export function reportTables(result, parsed, marks = {}){
  const all = [];
  for (const p of result.pairings) for (const e of p.entries) all.push({ p, e });
  all.sort((a, b) => a.p.ref.localeCompare(b.p.ref) || byLevelThenLine(a, b));
  const rowsWhere = pred => all.filter(pred).map(({ p, e }) => entryRow(p, e, marks));
  const inTab = tab => x => tabOf(x.e) === tab;

  /* ---- summary ---- */
  const summary = [];
  for (const p of result.pairings){
    const c = p.counts;
    const tab = t => p.entries.filter(e => tabOf(e) === t).length;
    summary.push({
      'Promotion': p.ref + (p.combo ? ' (combo)' : ''),
      'System PDF': p.pdf.name,
      'HO sheet': p.sheet,
      'System lines': p.entries.filter(e => e.sys).length,
      /* clean matches only — so Match + every tab count adds up to the whole */
      'Match': p.entries.filter(e => e.status === 'match' && tabOf(e) === null).length,
      'Price differs': tab('price'),
      'Not on HO sheet': tab('extra'),
      'Not in system': tab('missing'),
      '…of which no barcode': c['missing-no-barcode'] || 0,
      '…of which other barcode in system': c['missing-alt-barcode'] || 0,
      'Promo above old price': tab('raise'),
      'To check': tab('check'),
      'HO discontinued, not loaded': c['missing-discontinued'] || 0,
      'HO multi-buy (COMBO)': c['deal-not-here'] || 0,
      'Handled / ignored': (st => `${st.fixed} fixed, ${st.ignored} ignored, ${st.todo} to do`)(
        markStats(p.entries.filter(e => tabOf(e)).map(e => entryRow(p, e, marks)), marks, FINDING_MARKS).all),
      'Promotion-level notes': p.checks.map(n => n.text).join('; '),
    });
  }
  const progress = checklistStats(checklistRows(result, marks), marks).byPromotion;
  for (const s of result.sheetsWithoutPdf)
    summary.push({ 'Promotion': s.ref, 'System PDF': '— none supplied —', 'HO sheet': s.sheet,
                   'Promotion-level notes': s.manual
                     ? `${s.items} HO item(s) under "${s.label}" NOT CHECKED automatically — Special Promotions checklist: ` +
                       (p => `${p.ok + p.wrong} of ${p.total} checked by hand, ${p.ok} on system, ${p.wrong} wrong, ${p.todo} to do`)(progress.get(s.ref) ?? { ok: 0, wrong: 0, total: 0, todo: 0 })
                     : `${s.items} HO item(s) under "${s.label}" not checked: export this promotion from the system to check it` });
  for (const u of result.unpairedPdfs)
    summary.push({ 'Promotion': u.reference || '?', 'System PDF': u.name, 'HO sheet': '— no sheet names this reference —' });

  const sysParsed = [];
  for (const p of parsed.pdfs) for (const l of p.lines)
    sysParsed.push({ ref: p.header.reference ?? '', 'PDF': p.name, 'Promotion': p.header.reference ?? '', 'Page': l.page, 'Line': l.line,
                     'Barcode': l.code ?? '', 'Description': l.desc ?? '', 'Pack': l.pack ?? '',
                     'Old price': l.old ?? '', 'New price': l.new ?? '', 'Tax type': l.tax ?? '' });
  const hoParsed = [];
  for (const s of parsed.sheets) for (const it of s.items)
    hoParsed.push({ 'Sheet': s.name, 'Row': it.row, 'Group': it.group ?? '', 'Section': it.section ?? '',
                    'Barcode': it.barcode ?? '', 'Description': it.desc ?? '', 'Pack': it.pack ?? '',
                    'Adv price': it.advPrice ?? '', 'Deal': it.deal ? `${it.deal.text} ${it.deal.price}` : '',
                    'Discontinued': it.discontinued ? 'yes' : '', 'Tax rate': it.taxRate ?? '',
                    'Article code': it.articleCode ?? '', 'Variant code': it.variantCode ?? '',
                    'Supplier code': it.supplierCode ?? '', 'Buy-in': it.buyIn ?? '' });

  const T = (key, title, blurb, columns, rows, marking = null) => ({ key, title, blurb, columns, rows, marking });
  const checklist = checklistRows(result, marks);
  return [
    T('summary',  'Summary', 'One row per promotion.', Object.keys(summary[0] || { Promotion: '' }), summary),
    T('price',    'Price differs', 'System new price is not head office\'s advertised price.', entryColumns('price'),
      rowsWhere(inTab('price')), FINDING_MARKS),
    T('missing',  'Not in system', 'On the HO sheet, but the system promotion does not have it (or not under that barcode).', entryColumns('missing'),
      rowsWhere(inTab('missing')), FINDING_MARKS),
    T('extra',    'Not on HO sheet', 'In the system promotion, but head office does not list it there.', entryColumns('extra'),
      rowsWhere(inTab('extra')), FINDING_MARKS),
    T('raise',    'Promo above old price', 'Price agrees with HO, but is HIGHER than the system’s current old price — the promotion would charge more. Stale old price, or a wrong promotion?', entryColumns('raise'),
      rowsWhere(inTab('raise')), FINDING_MARKS),
    T('check',    'To check', 'Price agrees (or was not comparable), but something needs a look.', entryColumns('check'),
      rowsWhere(inTab('check')), FINDING_MARKS),
    T('manual',   'Special Promotions checklist', MANUAL_NOTE, CHECKLIST_COLUMNS, checklist, CHECKLIST_MARKS),
    T('all',      'All lines', 'Every system line and every HO item, matched or not.', entryColumns('all'),
      rowsWhere(() => true), FINDING_MARKS),
    T('sys',      'Parsed – system', 'Every line read from the system PDFs, as read.', Object.keys(sysParsed[0] || { PDF: '' }), sysParsed),
    T('ho',       'Parsed – HO', 'Every item read from the HO workbook, as read.', Object.keys(hoParsed[0] || { Sheet: '' }), hoParsed),
    T('problems', 'Read problems', 'Errors: data may be missing or wrong. Notices: unusual, but read in full.', ['Level', 'Source', 'Problem'],
      [...result.problems].sort((a, b) => (a.level === 'error' ? 0 : 1) - (b.level === 'error' ? 0 : 1))
        .map(p => ({ 'Level': p.level === 'error' ? 'Error' : 'Notice', 'Source': p.source, 'Problem': p.message }))),
  ];
}

/* Excel sheet names: max 31 chars, none of : \ / ? * [ ] */
const sheetName = s => s.replace(/[:\\/?*[\]]/g, '-').slice(0, 31);

export function workbookOf(XLSX, tables){
  const wb = XLSX.utils.book_new();
  for (const t of tables){
    /* only the declared columns — rows may carry helper fields (checklist keys) */
    const rows = t.rows.map(r => Object.fromEntries(t.columns.map(c => [c, r[c] ?? ''])));
    const ws = XLSX.utils.json_to_sheet(rows, { header: t.columns });
    ws['!cols'] = t.columns.map(c => ({
      wch: Math.min(60, Math.max(c.length, ...t.rows.slice(0, 500).map(r => String(r[c] ?? '').length)) + 1),
    }));
    if (t.rows.length) ws['!autofilter'] = { ref: ws['!ref'] };
    XLSX.utils.book_append_sheet(wb, ws, sheetName(t.title));
  }
  return wb;
}

/* ---- marks: clear, save, load -------------------------------------------
   Pure helpers; app.js does the asking and the file handling. */

/* Keys belonging to one promotion: findings "F|<ref>|…" or "F|<ref>(combo)|…",
   checklist "<ref>|…". */
export const markKeysFor = (marks, ref) => Object.keys(marks).filter(k =>
  k.startsWith(`F|${ref}|`) || k.startsWith(`F|${ref}(combo)|`) || k.startsWith(`${ref}|`));

export const MARKS_FILE_KIND = 'promotions-check marks';
export function marksFile(marks, now = new Date()){
  return JSON.stringify({ kind: MARKS_FILE_KIND, version: 2, saved: now.toISOString(), marks }, null, 1);
}

const ALL_STATES = new Set([...Object.keys(FINDING_MARKS), ...Object.keys(CHECKLIST_MARKS)]);

/* Reads a marks file strictly: anything malformed is refused, never half-loaded. */
export function readMarksFile(text){
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('not a marks file (not valid JSON)'); }
  if (!data || data.kind !== MARKS_FILE_KIND) throw new Error('not a promotions-check marks file');
  if (data.version !== 2) throw new Error(`marks file version ${data.version} is not supported (expected 2)`);
  if (!data.marks || typeof data.marks !== 'object' || Array.isArray(data.marks)) throw new Error('marks file has no marks');
  for (const [k, m] of Object.entries(data.marks)){
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') throw new Error(`mark key "${k}" is not allowed`);
    if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error(`mark "${k}" is malformed`);
    if (m.state !== undefined && !ALL_STATES.has(m.state)) throw new Error(`mark "${k}" has unknown state "${m.state}"`);
    if (m.note !== undefined && typeof m.note !== 'string') throw new Error(`mark "${k}" has a malformed note`);
    if (m.export !== undefined && (!m.export || typeof m.export !== 'object' || typeof m.export.id !== 'string'
        || (m.export.printed != null && typeof m.export.printed !== 'string')))
      throw new Error(`mark "${k}" has a malformed export record`);
  }
  return { saved: data.saved ?? null, marks: data.marks };
}

/* Field by field — the order keys were written in must not matter. */
const sameMark = (a, b) => (a?.state ?? null) === (b?.state ?? null) && (a?.note ?? '') === (b?.note ?? '')
  && (a?.export?.id ?? null) === (b?.export?.id ?? null) && (a?.export?.printed ?? null) === (b?.export?.printed ?? null);

/* Loaded marks win over what is in the browser. Reports what changes. */
export function mergeMarks(current, incoming){
  const merged = { ...current };
  let added = 0, replaced = 0, same = 0;
  for (const [k, m] of Object.entries(incoming)){
    if (!Object.hasOwn(current, k)) added++;
    else if (sameMark(current[k], m)) same++;
    else replaced++;
    merged[k] = m;
  }
  return { merged, added, replaced, same };
}
