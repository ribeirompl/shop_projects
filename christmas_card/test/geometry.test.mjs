/* The sheet geometry is the one thing every other piece trusts: the preview,
   the print, the cut and the fold. These tests pin the claims made in the
   header comment of src/geometry.js.

     npm test
*/

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SHEET_W, SHEET_H, CARD_H, PANEL_W, PANEL_H, SAFE, PANELS, PAGES, CARD_TOPS,
  sheetLayout, flipLongEdge, markSegments, MARK_FROM, MARK_TO
} from '../src/geometry.js';

/* ---- sizes -------------------------------------------------------------- */

test('the sheet is A4 portrait', () => {
  assert.equal(SHEET_W, 210);
  assert.equal(SHEET_H, 297);
});

test('two panels across and two cards down make exactly one A4 sheet', () => {
  assert.equal(PANEL_W * 2, SHEET_W);
  assert.equal(PANEL_H * 2, SHEET_H);
  assert.equal(CARD_H, PANEL_H);
  assert.deepEqual(CARD_TOPS, [0, CARD_H]);
});

test('SAFE leaves room for the marks between the paper edge and the art', () => {
  assert.ok(MARK_FROM < MARK_TO, 'a tick has length');
  assert.ok(MARK_TO < SAFE, 'a tick stops before the SAFE box');
});

/* ---- layout ------------------------------------------------------------- */

const at = (page, panel, y) => page.panels.find(p => p.panel === panel && p.y === y);

test('sheetLayout: page 1 is the outside, back cover left and front cover right', () => {
  const [outside] = sheetLayout();
  assert.equal(outside.name, 'outside');
  assert.equal(outside.panels.length, 4);
  for (const y of CARD_TOPS){
    assert.deepEqual(at(outside, 'back', y),  { panel: 'back',  x: 0,       y, w: PANEL_W, h: PANEL_H });
    assert.deepEqual(at(outside, 'front', y), { panel: 'front', x: PANEL_W, y, w: PANEL_W, h: PANEL_H });
  }
});

test('sheetLayout: page 2 is the inside, inside-left left and inside-right right', () => {
  const [, inside] = sheetLayout();
  assert.equal(inside.name, 'inside');
  assert.equal(inside.panels.length, 4);
  for (const y of CARD_TOPS){
    assert.deepEqual(at(inside, 'insideLeft', y),  { panel: 'insideLeft',  x: 0,       y, w: PANEL_W, h: PANEL_H });
    assert.deepEqual(at(inside, 'insideRight', y), { panel: 'insideRight', x: PANEL_W, y, w: PANEL_W, h: PANEL_H });
  }
});

test('sheetLayout: every panel appears once per card, and the panels tile each page', () => {
  const pages = sheetLayout();
  const all = pages.flatMap(p => p.panels.map(q => q.panel));
  for (const name of PANELS) assert.equal(all.filter(n => n === name).length, 2, name);
  for (const page of pages){
    const area = page.panels.reduce((a, p) => a + p.w * p.h, 0);
    assert.equal(area, SHEET_W * SHEET_H, `${page.name} covers the sheet`);
    for (const p of page.panels){
      assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= SHEET_W && p.y + p.h <= SHEET_H, `${page.name}/${p.panel} on the sheet`);
    }
  }
});

/* ---- duplex: flipped on the long edge ----------------------------------- */

/* What is printed on page 2 directly behind a page-1 rectangle. */
function behind(rect){
  const [, inside] = sheetLayout();
  const x = flipLongEdge(rect.x, rect.w);
  return inside.panels.find(p => p.x === x && p.y === rect.y);
}

test('long-edge flip: the front cover is backed by inside-left', () => {
  const [outside] = sheetLayout();
  for (const y of CARD_TOPS){
    assert.equal(behind(at(outside, 'front', y)).panel, 'insideLeft');
  }
});

test('long-edge flip: the back cover is backed by inside-right — the message', () => {
  const [outside] = sheetLayout();
  for (const y of CARD_TOPS){
    assert.equal(behind(at(outside, 'back', y)).panel, 'insideRight');
  }
});

test('long-edge flip mirrors left↔right and is its own inverse', () => {
  assert.equal(flipLongEdge(0, PANEL_W), PANEL_W);
  assert.equal(flipLongEdge(PANEL_W, PANEL_W), 0);
  for (const [x, w] of [[0, 10], [12.5, 30], [100, 110]]){
    assert.equal(flipLongEdge(flipLongEdge(x, w), w), x);
  }
});

test('PAGES and sheetLayout agree', () => {
  const pages = sheetLayout();
  assert.deepEqual(pages.map(p => p.name), PAGES.map(p => p.name));
});

/* ---- cut & fold marks ---------------------------------------------------- */

const safeBox = p => ({ x0: p.x + SAFE, y0: p.y + SAFE, x1: p.x + p.w - SAFE, y1: p.y + p.h - SAFE });
const inside = (b, x, y) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;

test('markSegments: every tick is a short axis-aligned line', () => {
  const segs = markSegments();
  assert.ok(segs.length > 0);
  for (const s of segs){
    for (const k of ['x1', 'y1', 'x2', 'y2']) assert.ok(Number.isFinite(s[k]), `${k} finite`);
    assert.ok(s.x1 === s.x2 || s.y1 === s.y2, 'horizontal or vertical');
    const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    assert.ok(Math.abs(len - (MARK_TO - MARK_FROM)) < 1e-9, `length ${len}`);
  }
});

test('markSegments: ticks stay MARK_FROM away from the paper edges', () => {
  for (const s of markSegments()){
    for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]]){
      assert.ok(x >= MARK_FROM - 1e-9 && x <= SHEET_W - MARK_FROM + 1e-9, `x ${x}`);
      assert.ok(y >= MARK_FROM - 1e-9 && y <= SHEET_H - MARK_FROM + 1e-9, `y ${y}`);
    }
  }
});

test('markSegments: no tick enters any panel\'s SAFE box, on either page', () => {
  const panels = sheetLayout().flatMap(p => p.panels);
  for (const s of markSegments()){
    for (let t = 0; t <= 1; t += 0.05){
      const x = s.x1 + (s.x2 - s.x1) * t, y = s.y1 + (s.y2 - s.y1) * t;
      for (const p of panels){
        assert.ok(!inside(safeBox(p), x, y), `(${x}, ${y}) inside ${p.panel} SAFE box`);
      }
    }
  }
});

test('markSegments: ticks sit on the cut and fold lines', () => {
  for (const s of markSegments()){
    const onCut  = s.y1 === CARD_H && s.y2 === CARD_H;
    const onFold = s.x1 === PANEL_W && s.x2 === PANEL_W;
    assert.ok(onCut || onFold, JSON.stringify(s));
  }
});
