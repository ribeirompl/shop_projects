/* ==========================================================================
   render.js — settings → the HTML of each panel and each sheet.
   --------------------------------------------------------------------------
   Pure string building (no DOM), so every design × palette can be rendered
   in the tests. Text boxes come out with their limits in data-attributes;
   fit.js sizes them once they are in the page.
   ========================================================================== */

import { PANEL_W, PANEL_H, SHEET_W, SHEET_H, CARD_H, sheetLayout, markSegments } from './geometry.js';
import { paletteById } from './palettes.js';
import { frontById } from './art/fronts.js';
import { borderById } from './art/borders.js';
import { motifById } from './art/motifs.js';
import { rng } from './rng.js';
import { stack, headlineWeight, headlineStyle, SCRIPT_FACES } from './fonts.js';
import { messageHtml, plainHtml } from './message.js';
import { f } from './art/shapes.js';

export function context(state){
  return {
    pal: paletteById(state.palette),
    rng: salt => rng(state.seed, salt),
    headline: state.headline || '',
    subline: state.subline || '',
    year: state.year,
    showYear: !!state.showYear,
    headFont: state.headFont
  };
}

function textBox(t, state){
  const head = t.font === 'head';
  const family = head ? stack(state.headFont, 'head') : stack(state.bodyFont, 'body');
  const weight = head ? headlineWeight(state.headFont) : '400';
  const style  = head ? headlineStyle(state.headFont) : 'normal';
  const html = t.html ?? plainHtml(t.text);
  const fallback = t.wrapBelow ? ` data-wrap-below="${t.wrapBelow}"` : '';
  return `<div class="tbox${t.wrap === false ? ' nowrap' : ''}" data-max="${t.maxPt}" data-min="${t.minPt}"${fallback}` +
    ` style="left:${f(t.x)}mm;top:${f(t.y)}mm;width:${f(t.w)}mm;height:${f(t.h)}mm;` +
    `font-family:${family};font-weight:${weight};font-style:${style};color:${t.color}">` +
    `<div class="tin">${html}</div></div>`;
}

const svgWrap = inner =>
  `<svg class="art" viewBox="0 0 ${PANEL_W} ${PANEL_H}" width="${PANEL_W}mm" height="${PANEL_H}mm" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;

/* The four panels' contents: { svg, texts } each. */
export function panelContents(state){
  const ctx = context(state);
  const front = frontById(state.front).draw(ctx);
  const border = borderById(state.border).draw(ctx);
  const pal = ctx.pal;
  const scriptHl = SCRIPT_FACES.has(state.headFont);
  const message = {
    ...border.box, html: messageHtml(state.message, state.year), font: 'body',
    /* Lines break where they were typed, like the Publisher cards did. Only
       if that would shrink the text below wrapBelow pt (someone typed a
       paragraph as one long line) does it fall back to wrapping. */
    color: pal.body, maxPt: 17, minPt: 7, wrap: false, wrapBelow: 10
  };
  return {
    front,
    insideRight: { svg: border.svg, texts: [message], scriptHl },
    back: { svg: motifById(state.back).draw(ctx, PANEL_W / 2, PANEL_H / 2, 60), texts: [] },
    insideLeft: { svg: motifById(state.insideLeft).draw(ctx, PANEL_W / 2, PANEL_H / 2, 48), texts: [] }
  };
}

/* One panel as HTML, positioned absolutely at (x, y) mm, or in flow if no
   position is given (thumbnails). */
export function panelHtml(content, state, pos){
  const pal = paletteById(state.palette);
  const vars = `--hl1:${pal.accent1};--hl2:${pal.accent2};--hl-font:${stack(state.headFont, 'head').replace(/"/g, "'")};` +
               `--hl-weight:${headlineWeight(state.headFont)};--hl-style:${headlineStyle(state.headFont)};` +
               `--hl-scale:${SCRIPT_FACES.has(state.headFont) ? 1.32 : 1.05}`;
  const where = pos ? `left:${f(pos.x)}mm;top:${f(pos.y)}mm;` : '';
  return `<div class="panel" style="${where}${vars}">${svgWrap(content.svg)}` +
         content.texts.map(t => textBox(t, state)).join('') + `</div>`;
}

function marksSvg(){
  const lines = markSegments().map(s =>
    `<line x1="${f(s.x1)}" y1="${f(s.y1)}" x2="${f(s.x2)}" y2="${f(s.y2)}" stroke="#777" stroke-width=".2"/>`).join('');
  return `<svg class="marks" viewBox="0 0 ${SHEET_W} ${SHEET_H}" width="${SHEET_W}mm" height="${SHEET_H}mm">${lines}</svg>`;
}

/* On-screen only: where it gets cut and folded. */
function guidesSvg(){
  return `<svg class="guides" viewBox="0 0 ${SHEET_W} ${SHEET_H}" width="${SHEET_W}mm" height="${SHEET_H}mm">` +
    `<line x1="0" y1="${CARD_H}" x2="${SHEET_W}" y2="${CARD_H}" class="cut"/>` +
    `<line x1="${PANEL_W}" y1="0" x2="${PANEL_W}" y2="${SHEET_H}" class="fold"/></svg>`;
}

/* Both sheets: [{ name, html }]. */
export function sheetsHtml(state){
  /* Drawn afresh for each card (keyed by its top edge), not pasted twice:
     every uid() gradient/clip id must be unique in the page. Same seed, so
     both cards still come out identical. */
  const perCard = new Map();
  const contentsAt = y => perCard.get(y) || perCard.set(y, panelContents(state)).get(y);
  return sheetLayout().map(page => ({
    name: page.name,
    html: `<div class="sheet" data-page="${page.name}">` +
      page.panels.map(p => panelHtml(contentsAt(p.y)[p.panel], state, p)).join('') +
      (state.marks ? marksSvg() : '') + guidesSvg() + `</div>`
  }));
}
