/* ==========================================================================
   app.js — the editor: settings in, two sheets out.
   ========================================================================== */

import { SHEET_W, SHEET_H } from './geometry.js';
import { PALETTES } from './palettes.js';
import { HEADLINE_FONTS, BODY_FONTS, stack } from './fonts.js';
import { FRONTS, frontById } from './art/fronts.js';
import { BORDERS } from './art/borders.js';
import { MOTIFS } from './art/motifs.js';
import { sheetsHtml, panelContents, panelHtml } from './render.js';
import { fitAll } from './fit.js';
import { autoYear, surprise, normaliseState, STATE_KEYS } from './state.js';

const STORE = 'christmas-card.v1';
const HISTORY = 'christmas-card.history.v1';
const MM = 96 / 25.4;
const $ = id => document.getElementById(id);

/* ---- state ------------------------------------------------------------- */

function load(){
  let saved = null;
  try{ saved = JSON.parse(localStorage.getItem(STORE)); }catch{}
  const s = normaliseState(saved, new Date());
  // #front=night&palette=nordic… overrides, for trying a combination by link
  const hash = new URLSearchParams(location.hash.slice(1));
  for (const [k, v] of hash) if (STATE_KEYS.includes(k)){
    s[k] = typeof s[k] === 'number' ? +v : typeof s[k] === 'boolean' ? v === '1' || v === 'true' : v;
  }
  return s;
}
const save = () => { try{ localStorage.setItem(STORE, JSON.stringify({ ...state, season: autoYear(new Date()) })); }catch{} };

const history = () => { try{ return JSON.parse(localStorage.getItem(HISTORY)) || []; }catch{ return []; } };
function remember(){
  const h = history().filter(e => e.state.year !== state.year);
  h.unshift({ printed: new Date().toISOString().slice(0, 10), state: { ...state } });
  try{ localStorage.setItem(HISTORY, JSON.stringify(h.slice(0, 20))); }catch{}
}

let state = load();

/* ---- rendering --------------------------------------------------------- */

async function fontsReady(){
  const faces = [state.headFont, state.bodyFont];
  await Promise.all(faces.map(f => document.fonts.load(`20px '${f}'`).catch(() => {})));
  await document.fonts.ready;
}

function scaleFrames(){
  const pane = $('preview');
  const avail = Math.max(200, (pane.clientWidth - 24 * 3) / 2);
  const availH = pane.clientHeight - 70;
  const scale = Math.min(avail / (SHEET_W * MM), availH / (SHEET_H * MM), 1.2);
  document.querySelectorAll('.frame').forEach(fr => {
    fr.style.width = SHEET_W * MM * scale + 'px';
    fr.style.height = SHEET_H * MM * scale + 'px';
    const sh = fr.firstElementChild;
    if (sh) sh.style.transform = `scale(${scale})`;
  });
}

function renderSheets(){
  const sheets = sheetsHtml(state);
  for (const s of sheets) document.querySelector(`.frame[data-page="${s.name}"]`).innerHTML = s.html;
  scaleFrames();
  const bad = fitAll($('preview'));
  /* The print copy is drawn separately, not cloned from the preview: a clone
     repeats every gradient/clip id, and url(#id) then resolves to the
     preview's copy — which print hides, so the gradient paints nothing. It
     is kept laid out off-screen so it can be fitted like the preview. */
  const root = $('print-root');
  root.innerHTML = sheetsHtml(state).map(s => s.html).join('');
  fitAll(root);
  const msgs = [];
  if (bad.some(b => b.closest('.panel') && b.innerHTML.includes('<p>')))
    msgs.push('The inside message is too long to fit — shorten it, or pick a border with more room (“None” or “Gold double rule”).');
  if (bad.some(b => !b.innerHTML.includes('<p>')))
    msgs.push('The greeting on the front is too long to fit — shorten it.');
  $('warnings').innerHTML = msgs.map(m => `<p style="margin:0">${m}</p>`).join('');
}

function renderThumbs(){
  const tile = (list, key, el, contentOf) => {
    el.innerHTML = list.map(d =>
      `<button class="tile" data-key="${key}" data-id="${d.id}" aria-pressed="${state[key] === d.id}">` +
      `<div class="thumb">${panelHtml(contentOf(d.id), state)}</div>${d.name}</button>`).join('');
  };
  tile(FRONTS, 'front', $('fronts'), id => panelContents({ ...state, front: id }).front);
  tile(BORDERS, 'border', $('borders'), id => panelContents({ ...state, border: id }).insideRight);
  fitAll($('fronts')); fitAll($('borders'));

  $('palettes').innerHTML = PALETTES.map(p =>
    `<button class="swatch" data-key="palette" data-id="${p.id}" aria-pressed="${state.palette === p.id}">` +
    `<span class="chips">${[p.red, p.green, p.gold, p.accent1, p.body].map(c => `<i style="background:${c}"></i>`).join('')}</span>${p.name}</button>`
  ).join('');
}

function syncInputs(){
  for (const id of ['headline', 'subline', 'message', 'year', 'headFont', 'bodyFont', 'back', 'insideLeft']){
    const el = $(id);
    if (document.activeElement !== el) el.value = state[id];
  }
  $('showYear').checked = state.showYear;
  $('marks').checked = state.marks;
  const uses = frontById(state.front).usesYear;
  $('showYear').disabled = !uses;
  $('yearNote').textContent = uses ? '' : '(this front has no year)';
}

function renderHistory(){
  const h = history();
  if (!h.length) return;
  $('history').innerHTML = '<ul>' + h.map((e, i) => {
    const s = e.state;
    const what = [frontById(s.front).name, (BORDERS.find(b => b.id === s.border) || {}).name,
                  (PALETTES.find(p => p.id === s.palette) || {}).name].join(' · ');
    return `<li><div><b>${s.year}</b> <span>${what}</span></div><button data-hist="${i}">Load</button></li>`;
  }).join('') + '</ul>';
}

let pending = 0;
async function render({ thumbs = true } = {}){
  const ticket = ++pending;
  await fontsReady();
  if (ticket !== pending) return;
  syncInputs();
  renderSheets();
  if (thumbs) renderThumbs();
  save();
}

/* ---- events ------------------------------------------------------------ */

function fillSelects(){
  $('headFont').innerHTML = HEADLINE_FONTS.map(f => `<option value="${f.family}" style="font-family:${stack(f.family, 'head')}">${f.family} — ${f.note}</option>`).join('');
  $('bodyFont').innerHTML = BODY_FONTS.map(f => `<option value="${f.family}">${f.family} — ${f.note}</option>`).join('');
  const motifOpts = MOTIFS.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
  $('back').innerHTML = motifOpts;
  $('insideLeft').innerHTML = motifOpts;
}

let timer = 0;
const later = (opts) => { clearTimeout(timer); timer = setTimeout(() => render(opts), 180); };

function wire(){
  for (const id of ['headline', 'subline', 'message']){
    $(id).addEventListener('input', e => { state[id] = e.target.value; later({ thumbs: id !== 'message' }); });
  }
  $('year').addEventListener('input', e => {
    const y = parseInt(e.target.value, 10);
    if (y >= 2000 && y <= 2100){ state.year = y; later(); }
  });
  for (const id of ['headFont', 'bodyFont', 'back', 'insideLeft']){
    $(id).addEventListener('change', e => { state[id] = e.target.value; render(); });
  }
  $('showYear').addEventListener('change', e => { state.showYear = e.target.checked; render(); });
  $('marks').addEventListener('change', e => { state.marks = e.target.checked; render({ thumbs: false }); });

  document.addEventListener('click', e => {
    const b = e.target.closest('button[data-key]');
    if (b){ state[b.dataset.key] = b.dataset.id; render(); return; }
    const h = e.target.closest('button[data-hist]');
    if (h){
      const entry = history()[+h.dataset.hist];
      if (entry) { state = normaliseState({ ...entry.state, season: autoYear(new Date()) }, new Date()); state.year = autoYear(new Date()); render(); }
    }
  });
  $('surprise').addEventListener('click', () => {
    const last = history().find(e => e.state.year < state.year);
    state = surprise(state, last && last.state, Math.random);
    render();
  });
  $('shuffle').addEventListener('click', () => { state.seed = (Math.random() * 1e9) >>> 0; render(); });

  $('print').addEventListener('click', () => window.print());
  /* Ctrl+P and File→Print go through here too, not only the button.
     #print-root is already up to date; this only records the design. */
  window.addEventListener('beforeprint', () => {
    remember();
    renderHistory();
  });
  window.addEventListener('resize', scaleFrames);
}

fillSelects();
wire();
renderHistory();
render();
