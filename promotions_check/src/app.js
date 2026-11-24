/* ==========================================================================
   app.js — the browser side: take dropped files, run analyse(), show the
   report, offer it as Excel. All checking logic lives in the pure modules;
   this file only moves bytes in and draws tables out — plus the one piece
   of state staff create: marks (✓ / ⊘ on findings, ✓ / ✗ on the Special
   Promotions checklist) and notes, kept in localStorage.

   pdf.js normally loads its worker from a separate file. A single offline
   HTML file has no separate files, so the worker module is bundled in and
   handed to pdf.js as `globalThis.pdfjsWorker`, which makes it run on the
   main thread. Slower than a real worker; fine for a few dozen pages.
   ========================================================================== */

import * as pdfjs  from 'pdfjs-dist/build/pdf.mjs';
import * as worker from 'pdfjs-dist/build/pdf.worker.mjs';
import * as XLSX   from 'xlsx';
import { analyse }                                     from './analyse.js';
import { searchRows }                                  from './search.js';
import { reportTables, workbookOf, tabOf, markStats, checklistStats, checklistGroupKey, FINDING_MARKS,
         markKeysFor, marksFile, readMarksFile, mergeMarks } from './report.js';
import { MANUAL_NOTE }                                 from './compare.js';

globalThis.pdfjsWorker = worker;

const $ = id => document.getElementById(id);
const files = new Map();        /* name → File */
let state = null;               /* { parsed, result } of the latest run */
let tables = null, current = 'summary';

/* Marks survive closing the page. Bump the key if the shape of the marks,
   checklistKey() or entryKey() changes (v2: checklist key includes the deal;
   finding keys start "F|" and live alongside). */
const MARKS_KEY = 'promotions-check.v2.marks';
const loadMarks = () => {
  try {
    const m = JSON.parse(localStorage.getItem(MARKS_KEY));
    return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
  } catch { return {}; }
};
let marks = loadMarks();
let saveWarned = false;
const saveMarks = () => {
  try { localStorage.setItem(MARKS_KEY, JSON.stringify(marks)); }
  catch (err){
    if (saveWarned) return;
    saveWarned = true;
    window.alert(`Marks could not be saved in this browser (${err.name}) — they will be lost when the page closes. ` +
      'Use Marks ▾ → "Save marks to a file…" to keep them.');
  }
};

const MONEY_COLS = new Set(['Old price', 'System price', 'HO price', 'Difference', 'Adv price', 'New price']);
const NUMERIC = new Set([...MONEY_COLS, 'Line', 'PDF line', 'System pack', 'HO pack', 'PDF page', 'System lines', 'Match',
  'Price differs', 'Not on HO sheet', 'Not in system', 'Promo above old price', '…of which no barcode', '…of which other barcode in system',
  'To check', 'HO discontinued, not loaded', 'HO multi-buy (COMBO)', 'Page', 'Row', 'HO row', 'Pack', 'Tax rate']);
const MAX_ROWS = 3000;
const BARCODE_COLS = new Set(['Barcode', 'HO barcode', 'System barcode']);
const DESC_COLS = new Set(['Description', 'HO description']);

/* Barcode digit grouping, for reading aloud and typing in: off, 3 or 4,
   counted from the left. The gaps are CSS margins between spans — not
   spaces — so copying a barcode still gives the plain digits. */
const GROUP_KEY = 'promotions-check.ui.barcode-groups';
let groupSize = (() => { try { const n = Number(localStorage.getItem(GROUP_KEY)); return [3, 4].includes(n) ? n : 0; } catch { return 0; } })();
function barcodeHTML(v){
  const s = String(v ?? '');
  if (!groupSize || !/^\d{6,}$/.test(s)) return esc(s);
  const parts = s.match(new RegExp(`\\d{1,${groupSize}}`, 'g'));
  return parts.map(g => `<span class="g">${g}</span>`).join('');
}
const GROUP_LABEL = { 0: '1234567', 3: '123 456 7', 4: '1234 567' };
function showGroupButton(){
  const b = $('group-digits');
  b.textContent = GROUP_LABEL[groupSize];
  b.setAttribute('aria-pressed', groupSize > 0);
  b.title = `Barcode digits: ${groupSize ? `in groups of ${groupSize}` : 'not grouped'} — click to change`;
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const show = (col, v) => MONEY_COLS.has(col) && typeof v === 'number' ? v.toFixed(2) : v;

/* ---------- files in ---------------------------------------------------- */

function addFiles(list){
  const skipped = [];
  let added = 0;
  for (const f of list){
    if (/\.(pdf|xlsx)$/i.test(f.name) && !f.name.startsWith('~$')){ files.set(f.name, f); added++; }
    else skipped.push(f.name || '(folder)');
  }
  if (skipped.length) window.alert(`Not used — only .pdf and .xlsx files are read:\n${skipped.join('\n')}`);
  if (!added) return;
  showLoaded();
  run();
}

function showLoaded(){
  const html = [...files.keys()].sort().map(n =>
    `<li>${esc(n)}<button type="button" data-remove="${esc(n)}" title="Remove ${esc(n)}">×</button></li>`).join('');
  $('loaded').innerHTML = html;
  $('loaded-inline').innerHTML = html;
}

/* Once there is a result, the big drop box steps aside for a slim files bar
   in the header; "Add / change files" brings it back. */
function showDrop(on){
  $('drop').hidden = !on;
  $('filesbar').hidden = on || !files.size;
}

$('files').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
for (const list of ['loaded', 'loaded-inline']) $(list).addEventListener('click', e => {
  const n = e.target.dataset?.remove;
  if (n){ files.delete(n); showLoaded(); run(); }
});
$('change-files').addEventListener('click', () => { $('drop').hidden = !$('drop').hidden; });

/* Drop files anywhere on the page. */
let dragDepth = 0;
const isFileDrag = e => [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragenter', e => { if (isFileDrag(e)){ dragDepth++; document.body.classList.add('dragging'); } });
document.addEventListener('dragleave', e => { if (isFileDrag(e) && --dragDepth <= 0){ dragDepth = 0; document.body.classList.remove('dragging'); } });
document.addEventListener('dragover', e => { if (isFileDrag(e)) e.preventDefault(); });
document.addEventListener('drop', e => {
  if (!isFileDrag(e)) return;
  e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging');
  addFiles(e.dataTransfer.files);
});

/* ---------- run --------------------------------------------------------- */

let runId = 0;
async function run(){
  const id = ++runId;
  const all = [...files.values()];
  const pdfs = all.filter(f => /\.pdf$/i.test(f.name));
  const wbs  = all.filter(f => /\.xlsx$/i.test(f.name));
  const status = $('status');
  $('results').hidden = true;
  state = null;
  if (!wbs.length){
    showDrop(true);
    status.hidden = !all.length;
    status.textContent = 'Add the head office workbook (.xlsx).';
    return;
  }
  status.hidden = false;
  status.textContent = 'Reading files…';
  const load = async f => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
  try{
    const res = await analyse(
      { pdfs: await Promise.all(pdfs.map(load)), workbooks: await Promise.all(wbs.map(load)) }, { pdfjs, XLSX });
    if (id !== runId) return;                       /* files changed meanwhile */
    state = res;
    tables = reportTables(res.result, res.parsed, marks);
    status.hidden = true;
    showDrop(false);
    render();
  }catch(err){
    if (id !== runId) return;
    status.textContent = 'Could not read the files: ' + err.message;
    console.error(err);
  }
}

/* ---------- scope: which promotion is selected ------------------------- */

/* null = all promotions. Clicking a card narrows every tab to that one. */
let currentRef = null;

/* Every promotion the run knows about, for the cards: compared, by hand, or
   a PDF with nowhere to go. */
function promotionsOf(result){
  return [
    ...result.pairings.map(p => ({ ref: p.ref, kind: 'compared', sheet: p.sheet, pdf: p.pdf.name, p })),
    ...result.sheetsWithoutPdf.map(s => ({ ref: s.ref, kind: s.manual ? 'manual' : 'nopdf', sheet: s.sheet, s })),
  ];
}
const sheetOfRef = ref => promotionsOf(state.result).find(x => x.ref === ref)?.sheet;
const pdfOfRef   = ref => promotionsOf(state.result).find(x => x.ref === ref)?.pdf;

/* Does a table row belong to the selected promotion? */
function inScope(t, r){
  if (!currentRef) return true;
  if (r.ref !== undefined) return r.ref === currentRef;
  if (t.key === 'summary') return String(r.Promotion).replace(/ \(combo\)$/, '') === currentRef;
  if (t.key === 'ho') return r.Sheet === sheetOfRef(currentRef);
  if (t.key === 'problems') return r.Source === sheetOfRef(currentRef) || r.Source === pdfOfRef(currentRef);
  return true;
}
const scoped = t => t.rows.filter(r => inScope(t, r));

/* ---------- marks ------------------------------------------------------- */

/* A row's effective mark: rows that know it (a "fixed" mark made against an
   earlier export is no longer in force) say so; otherwise the stored mark. */
const markOf = r => 'markState' in r ? r.markState : marks[r.key]?.state;
const stateOf = (t, r) => { const s = markOf(r); return s && t.marking && s in t.marking ? s : 'todo'; };
const statsOf = t => markStats(scoped(t), marks, t.marking);
const doneText = (t, st) => `${st.total - st.todo} of ${st.total} ${t.key === 'manual' ? 'checked' : 'handled'}` +
  Object.keys(t.marking).filter(k => st[k]).map(k => ` · ${st[k]} ${t.marking[k].replace(/^\S+\s/, '').toLowerCase()}`).join('');

let view = 'all';                     /* all | todo | one of the table's mark states */

/* ---------- report out -------------------------------------------------- */

function render(){
  const result = state.result;
  const banners = [];
  const errors  = result.problems.filter(p => p.level === 'error');
  const notices = result.problems.filter(p => p.level !== 'error');
  /* errors never hide in the collapsed overview */
  $('errors').innerHTML = errors.length
    ? `<div class="banner problem"><strong>Some of the files could not be read fully — the result below may be incomplete or wrong.</strong><ul>${
      errors.map(p => `<li>${esc(p.source)}: ${esc(p.message)}</li>`).join('')}</ul></div>` : '';
  if (notices.length)
    banners.push(`<div class="banner check"><strong>${notices.length} thing(s) in the files look unusual</strong> (read in full, but worth a look) — see the “Read problems” tab.</div>`);
  if (!result.pairings.length)
    banners.push(`<div class="banner info">No system PDF loaded — only the Special Promotions checklist is available.</div>`);
  if (result.unpairedPdfs.length)
    banners.push(`<div class="banner problem"><strong>PDF(s) with no matching sheet:</strong> ${
      result.unpairedPdfs.map(u => `${esc(u.name)} (reference ${esc(u.reference ?? 'not found')})`).join(', ')}. Is the right workbook loaded?</div>`);
  if (result.sheetsWithoutPdf.some(s => s.manual))
    banners.push(`<div class="banner check"><strong>Some promotions are checked by hand</strong> on the system’s Special Promotions page — see the Special Promotions checklist. ${esc(MANUAL_NOTE)}</div>`);
  $('banners').innerHTML = banners.join('');
  /* the overview's one-line summary, so it can stay closed */
  const manualN = result.sheetsWithoutPdf.filter(s => s.manual).length;
  $('overview-sum').innerHTML = [
    `${promotionsOf(result).length} promotions`,
    result.pairings.length ? `${result.pairings.length} compared` : '',
    manualN ? `${manualN} by hand` : '',
    notices.length ? `<span class="warn">${notices.length} notice(s)</span>` : '',
    result.unpairedPdfs.length ? `<span class="err">${result.unpairedPdfs.length} PDF(s) with no sheet</span>` : '',
  ].filter(Boolean).join(' · ');
  if (result.unpairedPdfs.length && !$('overview').open){ autoOpening = true; $('overview').open = true; }
  if (currentRef && !promotionsOf(result).some(x => x.ref === currentRef)) currentRef = null;
  drawCards();
  /* after a re-run the tab you were on may be empty for this promotion */
  const cur = tables.find(t => t.key === current);
  if (!cur || !scoped(cur).length) current = landingTab();
  $('results').hidden = false;
  refresh();
}

/* Cards double as the promotion picker. */
function drawCards(){
  const result = state.result;
  const findings = tables.filter(t => t.marking === FINDING_MARKS && t.key !== 'all');
  const cardOf = x => {
    const sel = currentRef === x.ref ? ' selected' : '';
    if (x.kind === 'compared'){
      const p = x.p, c = p.counts, lines = p.entries.filter(e => e.sys).length;
      const tab = k => p.entries.filter(e => tabOf(e) === k).length;
      const row = (n, label, cls) => n ? `<dt class="${cls}">${n}</dt><dd>${label}</dd>` : '';
      const fRows = findings.flatMap(t => t.rows.filter(r => r.ref === x.ref));
      const handled = fRows.filter(r => markOf(r)).length;
      return `<div class="card${sel}" data-ref="${esc(x.ref)}" tabindex="0" role="button"><h2>${esc(x.ref)}${p.combo ? ' (combo)' : ''}</h2>
        <p class="src">${esc(x.pdf)} ↔ sheet “${esc(x.sheet)}” · ${lines} system lines</p>
        <dl>${row(p.entries.filter(e => e.status === 'match' && tabOf(e) === null).length, 'match', 'ok')}${row(tab('price'), 'price differs', 'problem')}
          ${row(tab('extra'), 'not on HO sheet', 'problem')}${row(tab('missing'), 'not in system' +
            (c['missing-no-barcode'] ? ` (incl. ${c['missing-no-barcode']} without barcode)` : ''), 'problem')}
          ${row(tab('raise'), 'promo above old price', 'problem')}${row(tab('check'), 'to check', 'check')}</dl>
        <p class="handled" data-handled="${esc(x.ref)}">${fRows.length ? `${handled} of ${fRows.length} findings handled` : ''}</p>
        ${p.checks.length ? `<p class="notes">${p.checks.map(n => esc(n.text)).join('<br>')}</p>` : ''}</div>`;
    }
    if (x.kind === 'manual'){
      const t = tables.find(t => t.key === 'manual');
      const st = markStats(t.rows.filter(r => r.ref === x.ref), marks, t.marking).all;
      return `<div class="card unchecked${sel}" data-ref="${esc(x.ref)}" tabindex="0" role="button"><h2>${esc(x.ref)}</h2>
        <p class="src">sheet “${esc(x.sheet)}” · ${x.s.items} HO rows · ${esc(x.s.label)}</p>
        <p class="why"><strong>Check by hand</strong> — <span data-progress="${esc(x.ref)}">${esc(doneText(t, st))}</span></p></div>`;
    }
    return `<div class="card unchecked${sel}" data-ref="${esc(x.ref)}" tabindex="0" role="button"><h2>${esc(x.ref)}</h2>
      <p class="src">sheet “${esc(x.sheet)}” · ${x.s.items} items · ${esc(x.s.label)}</p>
      <p class="why">Not checked: no system PDF with this reference was loaded.</p></div>`;
  };
  const all = `<div class="card allcard${currentRef ? '' : ' selected'}" data-ref="" tabindex="0" role="button"><h2>All promotions</h2>
    <p class="src">Everything below, combined. Click a promotion to see only that one.</p></div>`;
  $('cards').innerHTML = all + promotionsOf(result).map(cardOf).join('');
}

/* The compact promotion picker that stays on screen: All + one chip per
   promotion, each with what is left to do. */
function drawPicker(){
  const findings = tables.filter(t => t.marking === FINDING_MARKS && t.key !== 'all');
  const manualT = tables.find(t => t.key === 'manual');
  const chip = (ref, label, kind, badge) =>
    `<button type="button" data-ref="${esc(ref)}" aria-pressed="${(currentRef || '') === ref}">` +
    `<span class="ref">${esc(label)}</span>${kind ? `<span class="kind">${esc(kind)}</span>` : ''}${badge}</button>`;
  const badgeOf = (left, total, unit) => !total ? `<span class="badge done" title="no ${unit}">✓</span>`
    : left ? `<span class="badge" title="${left} of ${total} ${unit} left to do">${left}</span>`
    : `<span class="badge done" title="all ${total} ${unit} done">✓</span>`;
  const todoIn = rows => rows.filter(r => !markOf(r)).length;
  $('picker').innerHTML = chip('', 'All', '', '') + promotionsOf(state.result).map(x => {
    if (x.kind === 'compared'){
      const rows = findings.flatMap(t => t.rows.filter(r => r.ref === x.ref));
      return chip(x.ref, x.ref, '', badgeOf(todoIn(rows), rows.length, 'findings'));
    }
    if (x.kind === 'manual'){
      const rows = manualT.rows.filter(r => r.ref === x.ref);
      return chip(x.ref, x.ref, 'by hand', badgeOf(todoIn(rows), rows.length, 'items'));
    }
    return chip(x.ref, x.ref, 'no PDF', '<span class="badge none">—</span>');
  }).join('');
}

/* The first tab with something in it for the selected promotion. */
const landingTab = () =>
  ['price', 'missing', 'extra', 'raise', 'check', 'manual', 'all'].find(k => scoped(tables.find(t => t.key === k)).length) ?? 'summary';

function selectRef(ref){
  currentRef = ref || null;
  for (const c of $('cards').querySelectorAll('.card')) c.classList.toggle('selected', (c.dataset.ref || null) === currentRef);
  for (const b of $('picker').querySelectorAll('button')) b.setAttribute('aria-pressed', (b.dataset.ref || null) === currentRef);
  /* land on something useful: the checklist for a by-hand promotion, else
     the first findings tab with anything in it */
  const x = currentRef && promotionsOf(state.result).find(p => p.ref === currentRef);
  const cur = tables.find(t => t.key === current);
  if (x?.kind === 'manual') current = 'manual';
  else if (!cur || !scoped(cur).length || (x && (current === 'manual' || current === 'summary')))
    current = landingTab();
  view = 'all';
  refresh();
}

function refresh(){ drawPicker(); drawTabs(); showTable(); }

function drawTabs(){
  $('tabs').innerHTML = tables.map(t => {
    const rows = scoped(t);
    let n = String(rows.length);
    if (t.marking && rows.length){
      const st = statsOf(t).all;
      if (st.todo < st.total) n = `${st.todo}/${st.total}`;
    }
    const title = t.marking ? ` title="${esc(t.key === 'all' ? 'rows' : 'left to do / total')}"` : '';
    return `<button type="button" role="tab" data-tab="${t.key}" aria-selected="${t.key === current}"${title}${rows.length ? '' : ' class="empty"'}>${esc(t.title)}<span class="n">${esc(n)}</span></button>`;
  }).join('');
}

/* Progress bars + All / To do / <marks> switch, for tables you can mark. */
function markHeaderHTML(t){
  const st = statsOf(t);
  const pct = (n, d) => d ? (100 * n / d).toFixed(1) : 0;
  const [m1, m2] = Object.keys(t.marking);
  const bar = (name, p) => `<div class="prog"><span class="pname">${esc(name)}</span>
      <span class="pbar" title="${esc(doneText(t, p))}"><span class="b-1" style="width:${pct(p[m1], p.total)}%"></span><span class="b-2 b-${m2}" style="width:${pct(p[m2], p.total)}%"></span></span>
      <span class="ptext">${esc(doneText(t, p))}${p.todo === 0 && p.total ? ' — done' : ''}</span></div>`;
  const per = [...st.byRef].filter(([, p]) => p.total);
  const bars = t.key === 'all' ? '' :
    `<div class="progress">${per.map(([ref, p]) => bar(ref, p)).join('')}${per.length > 1 ? bar('All', st.all) : ''}</div>`;
  const views = [['all', 'All', st.total], ['todo', 'To do', st.all.todo], ...Object.entries(t.marking).map(([k, label]) => [k, label, st.all[k]])];
  const [k1, k2] = Object.values(t.marking).map(l => l.split(' ')[0]);
  return bars + `<div class="viewrow"><div class="views" role="group" aria-label="Show">${views.map(([v, label, n]) =>
    `<button type="button" data-view="${v}" aria-pressed="${view === v}">${esc(label)}<span class="n">${v === 'all' ? st.all.total : n}</span></button>`).join('')}</div>
    <span class="keys" title="Keyboard">⌨ <kbd>↑</kbd><kbd>↓</kbd> move · <kbd>Space</kbd> ${esc(k1)} · <kbd>I</kbd> ${esc(k2)} · <kbd>⌫</kbd> clear · <kbd>/</kbd> filter</span></div>`;
}

function showTable(){
  const t = tables.find(t => t.key === current) || tables[0];
  current = t.key;
  for (const b of $('tabs').children) b.setAttribute('aria-selected', b.dataset.tab === t.key);
  const q = activeQuery;
  const inPromo = scoped(t).length;
  /* search the table's own rows (their index is cached), then narrow to the promotion */
  const found = q ? searchRows(t.rows, t.columns, q) : { rows: t.rows, fuzzy: false };
  let rows = found.rows.filter(r => inScope(t, r));
  if (t.marking && view !== 'all') rows = rows.filter(r => (view === 'todo' ? stateOf(t, r) === 'todo' : stateOf(t, r) === view));
  $('blurb').innerHTML = `<strong class="print-only">${esc(t.title)}${currentRef ? ` — ${esc(currentRef)}` : ''}. </strong>` +
    esc(t.blurb + (currentRef ? ` — showing ${currentRef} only.` : '') + (q ? ` — ${rows.length} of ${inPromo} rows match “${q}”${found.fuzzy ? ', including near matches (small typos allowed)' : ''}.` : ''));
  $('above-table').innerHTML = t.marking && inPromo ? `<div id="mark-head">${markHeaderHTML(t)}</div>` : '';

  const shown = rows.slice(0, MAX_ROWS);
  const more = rows.length > MAX_ROWS ? `<p class="more">Showing ${MAX_ROWS} of ${rows.length} rows — the Excel download has them all.</p>` : '';
  if (!shown.length){
    $('table').innerHTML = `<p class="more">${t.marking && view === 'todo' && inPromo ? 'Nothing left to do here.' : 'Nothing here.'}</p>`;
    return;
  }
  /* Draw in stages: the first rows at once, the rest in the background in
     chunks — a 1,100-row table costs ~300 ms to draw in one go, which made
     typing in the filter stutter. A newer draw cancels the leftover chunks. */
  const draw = tableRenderer(t);
  const token = ++drawToken;
  $('table').innerHTML = draw.head + draw.rows(shown.slice(0, FIRST_ROWS)) + '</tbody></table>' + more;
  const restoreCursor = final => {
    const again = cursorKey && markRows().find(r => r.dataset.key === cursorKey);
    if (again) again.classList.add('cursor');
    else if (final) cursorKey = null;
  };
  restoreCursor(shown.length <= FIRST_ROWS);
  const tbody = $('table').querySelector('tbody');
  let next = FIRST_ROWS;
  const more_ = () => {
    if (token !== drawToken || next >= shown.length) return;
    tbody.insertAdjacentHTML('beforeend', draw.rows(shown.slice(next, next + CHUNK_ROWS)));
    next += CHUNK_ROWS;
    restoreCursor(next >= shown.length);
    if (next < shown.length) setTimeout(more_, 0);
  };
  if (next < shown.length) setTimeout(more_, 30);
}
let drawToken = 0;
const FIRST_ROWS = 150, CHUNK_ROWS = 250;

/* One renderer for every table. Marked tables get ✓/⊘ (or ✓/✗) buttons in
   place of their mark column and an input for Note; everything from
   "HO row" on is metadata, drawn quieter. The checklist is grouped under
   its deal headings. */
function tableRenderer(t){
  const markCol = t.key === 'manual' ? 'State' : 'Handled';
  const hidden = t.key === 'manual' ? new Set(['Promotion', 'Deal']) : new Set();
  const cols = t.columns.filter(c => !hidden.has(c));
  const metaFrom = cols.indexOf('HO row');
  const isMeta = i => metaFrom >= 0 && i >= metaFrom;
  const head = cols.map((c, i) => `<th class="${isMeta(i) ? 'meta' : ''}${i === metaFrom ? ' metastart' : ''}">${esc(t.marking && c === markCol ? 'Mark' : c)}</th>`).join('');
  const groupStats = t.key === 'manual' ? checklistStats(t.rows, marks).byGroup : null;
  const open = `<table class="${t.key === 'manual' ? 'checklist ' : ''}${t.marking ? 'markable' : ''}"><thead><tr>${head}</tr></thead><tbody>`;
  let lastGroup = null;                    /* carried across chunks, so a deal heading isn't repeated */
  const rowsHTML = rows => { let html = '';
  for (const r of rows){
    if (groupStats){
      const g = checklistGroupKey(r);
      if (g !== lastGroup){
        html += `<tr class="grouphead"><td colspan="${cols.length}">${esc(r.Promotion)} · ${esc(r.Deal || r.Kind)}${
          r.dealRow ? ` <span class="muted">(HO row ${esc(r.dealRow)})</span>` : ''}
          <span class="gcount" data-group="${esc(g)}">${esc(groupText(groupStats.get(g)))}</span></td></tr>`;
        lastGroup = g;
      }
    }
    const st = t.marking ? stateOf(t, r) : null;
    const cls = [r.level ? 'lvl-' + r.level : r.Level ? String(r.Level).toLowerCase() : '', st ? 'mark-' + st : '', r.stale ? 'stale' : ''].join(' ');
    html += `<tr class="${esc(cls)}"${t.marking ? ` data-key="${esc(r.key)}"` : ''}>` + cols.map((c, i) => {
      const k = `${isMeta(i) ? 'meta' : ''}${i === metaFrom ? ' metastart' : ''}${NUMERIC.has(c) ? ' num' : ''}${c === 'Why' ? ' why' : ''}` +
        `${BARCODE_COLS.has(c) ? ' bc' : ''}${DESC_COLS.has(c) ? ' desc' : ''}${MONEY_COLS.has(c) ? ' price' : ''}`;
      if (t.marking && c === markCol)
        return `<td class="marks">${Object.entries(t.marking).map(([m, label]) =>
          `<button type="button" data-mark="${m}" aria-pressed="${st === m}" title="${esc(label)}">${esc(label.split(' ')[0])}</button>`).join('')}</td>`;
      if (t.marking && c === 'Note')
        return `<td><input type="text" class="note" value="${esc(marks[r.key]?.note || '')}" placeholder="note" aria-label="Note"></td>`;
      if (BARCODE_COLS.has(c)) return `<td class="${k}">${barcodeHTML(r[c])}</td>`;
      return `<td class="${k}${c === 'Warning' && r[c] ? ' warn' : ''}">${esc(show(c, r[c]))}</td>`;
    }).join('') + '</tr>';
  }
  return html; };
  return { head: open, rows: rowsHTML };
}

const groupText = g => g ? `${g.ok + g.wrong}/${g.total}` + (g.wrong ? ` · ${g.wrong} ✗` : '') + (g.todo === 0 ? ' ✓' : '') : '';

/* After a mark: rebuild the tables (cheap) so counts, filters and the Excel
   download see it — but update the screen in place, so the list doesn't jump. */
function afterMark(){
  saveMarks();
  if (!state) return;
  tables = reportTables(state.result, state.parsed, marks);
  drawTabs();
  const t = tables.find(t => t.key === current);
  const head = $('mark-head');
  if (head && t?.marking) head.innerHTML = markHeaderHTML(t);
  if (t?.key === 'manual'){
    const gs = checklistStats(t.rows, marks).byGroup;
    for (const el of document.querySelectorAll('[data-group]')) el.textContent = groupText(gs.get(el.dataset.group));
  }
  drawCards();
  drawPicker();
}

/* Set a row's mark; `mark` null clears. Buttons toggle (clicking the mark a
   row already has clears it); the keyboard only ever SETS — Space on a row
   that is already ✓ leaves it ✓, Backspace is the one way to clear. */
function applyMark(tr, mark, { toggle = false } = {}){
  const key = tr.dataset.key;
  const cur = marks[key] || {};
  const row = tables.find(t => t.key === current)?.rows.find(r => r.key === key);
  const effective = row ? markOf(row) : cur.state;
  const next = mark && !(toggle && effective === mark) ? mark : null;
  /* "fixed" remembers which export it was made against (see entryRow) */
  const exp = next === 'fixed' && row?.exportId ? { id: row.exportId, printed: row.printed } : undefined;
  if (next || cur.note) marks[key] = { ...cur, state: next || undefined, export: exp };
  else delete marks[key];
  tr.className = tr.className.replace(/\bmark-\S+/, '').replace(/\bstale\b/, '') + ' mark-' + (next || 'todo');
  for (const x of tr.querySelectorAll('button[data-mark]')) x.setAttribute('aria-pressed', x.dataset.mark === next);
  afterMark();
}

$('table').addEventListener('click', e => {
  const tr = e.target.closest('tr[data-key]');
  if (tr) setCursor(tr, false);                       /* clicking a row puts the keyboard cursor there */
  const b = e.target.closest('button[data-mark]');
  if (b) applyMark(b.closest('tr[data-key]'), b.dataset.mark, { toggle: true });
});

/* ---------- keyboard ------------------------------------------------------
   Convenience within the one table on screen, nothing more:
   ↑/↓ move a row cursor (PageUp/PageDown, Home/End jump); Space = first
   mark (✓) and I or X = second (⊘ ignore / ✗ wrong), each then stepping
   to the next row; Backspace/Delete clears and stays on the row. / jumps to
   the filter, Esc leaves an input or closes the Marks menu. Notes are
   mouse-only and never take focus on their own. A focused button, chip or
   menu keeps its own Space/Enter; with nothing to mark, the arrow and page
   keys scroll the page as usual. */
let cursorKey = null;
const markRows = () => [...$('table').querySelectorAll('tr[data-key]')];
function setCursor(tr, scroll = true){
  for (const x of $('table').querySelectorAll('tr.cursor')) x.classList.remove('cursor');
  if (!tr){ cursorKey = null; return; }
  tr.classList.add('cursor');
  cursorKey = tr.dataset.key;
  if (scroll) tr.scrollIntoView({ block: 'nearest' });
}
const cursorRow = () => markRows().find(r => r.dataset.key === cursorKey) || null;
function moveCursor(step){
  const rows = markRows();
  if (!rows.length) return;
  const i = rows.indexOf(cursorRow());
  setCursor(rows[i < 0 ? (step > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, i + step))]);
}

document.addEventListener('keydown', e => {
  if (e.defaultPrevented || !tables || $('results').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  const inInput = e.target.closest?.('input, textarea, select, [contenteditable]');
  if (inInput){
    if (e.key === 'Escape' || (e.key === 'Enter' && e.target.classList.contains('note'))){ e.target.blur(); e.preventDefault(); }
    return;
  }
  const openMenu = document.querySelector('details.menu[open]');
  if (openMenu){
    if (e.key === 'Escape'){ openMenu.open = false; e.preventDefault(); }
    return;                                          /* menu open: the table keeps still */
  }
  /* a focused control keeps its own Space/Enter */
  if ((e.key === ' ' || e.key === 'Enter') && e.target !== document.body &&
      e.target.closest?.('button, summary, a, [role=button], [tabindex]')) return;
  const navKeys = ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'];
  if (navKeys.includes(e.key) && !markRows().length) return;   /* nothing to move over: let it scroll */
  const t = tables.find(t => t.key === current);
  const marksOf = t?.marking ? Object.keys(t.marking) : [];
  const tr = cursorRow();
  const step = () => moveCursor(1);
  switch (e.key){
    case 'ArrowDown': moveCursor(1); break;
    case 'ArrowUp':   moveCursor(-1); break;
    case 'PageDown': moveCursor(10); break;
    case 'PageUp':   moveCursor(-10); break;
    case 'Home': setCursor(markRows()[0]); break;
    case 'End':  setCursor(markRows().at(-1)); break;
    case ' ': case '1':
      if (!tr || !marksOf.length) return;
      applyMark(tr, marksOf[0]); step(); break;
    case 'i': case 'I': case 'x': case 'X': case '2':
      if (!tr || marksOf.length < 2) return;
      applyMark(tr, marksOf[1]); step(); break;
    case 'Backspace': case 'Delete': case '0':
      if (!tr || !marksOf.length) return;
      applyMark(tr, null); break;                    /* clears, and stays put */
    case '/':
      $('filter').focus(); $('filter').select(); break;
    default: return;
  }
  e.preventDefault();
});
$('table').addEventListener('change', e => {
  if (!e.target.classList.contains('note')) return;
  const key = e.target.closest('tr[data-key]').dataset.key;
  const note = e.target.value.trim();
  const cur = marks[key] || {};
  if (note || cur.state) marks[key] = { ...cur, note: note || undefined };
  else delete marks[key];
  afterMark();
});
$('above-table').addEventListener('click', e => {
  const v = e.target.closest('button[data-view]');
  if (v){ view = v.dataset.view; showTable(); }
});
$('tabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]');
  if (b){ current = b.dataset.tab; view = 'all'; showTable(); }
});
const pickCard = e => {
  const c = e.target.closest('.card[data-ref]');
  if (c) selectRef(c.dataset.ref);
};
$('cards').addEventListener('click', pickCard);
$('picker').addEventListener('click', e => {
  const b = e.target.closest('button[data-ref]');
  if (b) selectRef(b.dataset.ref);
});

/* The overview stays as you left it (closed by default). */
const OVERVIEW_KEY = 'promotions-check.ui.overview-open';
try { $('overview').open = localStorage.getItem(OVERVIEW_KEY) === '1'; } catch {}
let autoOpening = false;                     /* opened by the app, not the user: don't remember it */
$('overview').addEventListener('toggle', () => {
  if (autoOpening){ autoOpening = false; return; }
  try { localStorage.setItem(OVERVIEW_KEY, $('overview').open ? '1' : '0'); } catch {}
});

/* The table fills the screen under the sticky controls: tell CSS how tall they are. */
new ResizeObserver(() => document.documentElement.style.setProperty('--controls-h', $('controls').offsetHeight + 'px')).observe($('controls'));

/* Menus close after a choice, or on a click elsewhere. */
document.addEventListener('click', e => {
  for (const m of document.querySelectorAll('details.menu[open]')) if (!m.contains(e.target) || e.target.closest('.menu-list button')) m.open = false;
});
$('cards').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); pickCard(e); } });
/* The filter waits for a pause before redrawing: ~0.2 s while typing,
   longer while deleting (people hold Backspace or tap it several times, and
   each intermediate result would be thrown away), and a single letter only
   after 1.5 s (it matches nearly everything). An unchanged query does
   nothing. */
let activeQuery = '';
let filterTimer = null;
$('filter').addEventListener('input', e => {
  clearTimeout(filterTimer);
  const q = $('filter').value.trim();
  const deleting = /^delete/.test(e.inputType || '');
  const wait = q.length === 1 ? 1500 : deleting ? 450 : 200;
  filterTimer = setTimeout(() => {
    if (q === activeQuery) return;
    activeQuery = q;
    if (tables) showTable();
  }, wait);
});
$('print').addEventListener('click', () => window.print());
showGroupButton();
$('group-digits').addEventListener('click', () => {
  groupSize = { 0: 3, 3: 4, 4: 0 }[groupSize];
  try { localStorage.setItem(GROUP_KEY, String(groupSize)); } catch {}
  showGroupButton();
  if (tables) showTable();
});
/* ---------- marks: save / load / clear ----------------------------------- */

function download(name, text, type){
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function marksChanged(){
  saveMarks();
  if (state){ tables = reportTables(state.result, state.parsed, marks); drawCards(); refresh(); }
}

$('marks-save').addEventListener('click', () => {
  const n = Object.keys(marks).length;
  if (!n){ window.alert('There are no marks to save yet.'); return; }
  download(`promotions-check-marks-${new Date().toISOString().slice(0, 10)}.json`, marksFile(marks), 'application/json');
});

$('marks-load').addEventListener('click', () => $('marks-file').click());
$('marks-file').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let loaded;
  try { loaded = readMarksFile(await f.text()); }
  catch (err){ window.alert(`Could not load ${f.name}: ${err.message}. Nothing was changed.`); return; }
  const { merged, added, replaced, same } = mergeMarks(marks, loaded.marks);
  const saved = loaded.saved ? ` (saved ${new Date(loaded.saved).toLocaleString()})` : '';
  if (!added && !replaced){ window.alert(`${f.name}${saved}: all ${same} mark(s) are already here. Nothing to change.`); return; }
  if (!window.confirm(`Load marks from ${f.name}${saved}?\n\n` +
      `${added} new mark(s) will be added.\n${replaced} mark(s) here will be REPLACED by the file's version.\n${same} are already the same.\n\n` +
      `Marks here that are not in the file are kept.`)) return;
  marks = merged;
  marksChanged();
});

$('marks-clear').addEventListener('click', () => {
  const keys = currentRef ? markKeysFor(marks, currentRef) : Object.keys(marks);
  const scope = currentRef ? `for ${currentRef}` : 'for ALL promotions — including any not loaded right now';
  if (!keys.length){ window.alert(`There are no marks ${scope}.`); return; }
  if (!window.confirm(`Clear ${keys.length} mark(s) and their notes ${scope}?\n\n` +
      `This cannot be undone. Use "Save marks…" first if you may want them back.`)) return;
  for (const k of keys) delete marks[k];
  marksChanged();
});

$('xlsx').addEventListener('click', () => {
  if (!state) return;
  const stamp = new Date().toISOString().slice(0, 10);
  /* rebuilt now, so the marks are the latest */
  XLSX.writeFile(workbookOf(XLSX, reportTables(state.result, state.parsed, marks)), `promotions-check-${stamp}.xlsx`);
});
