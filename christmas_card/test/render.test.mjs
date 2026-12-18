/* render.js turns settings into the HTML that gets printed. The artwork is
   procedural and changes often, so these tests do not compare SVG output:
   they render EVERY design option and check the contracts any design must
   keep, whatever it draws.

     · the structure   — two sheets, four panels each, tags balanced
     · the numbers     — no NaN / undefined / Infinity, every coordinate finite
     · the references  — ids unique, every url(#id) resolves
     · print safety    — colour is SVG fill, never a CSS background (print
                         drops backgrounds); text boxes inside the SAFE box
     · ink bounds      — coarse: untransformed shapes stay on the panel

     npm test
*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { sheetsHtml, panelContents } from '../src/render.js';
import { defaultState } from '../src/state.js';
import { PANEL_W, PANEL_H, SAFE } from '../src/geometry.js';
import { FRONTS } from '../src/art/fronts.js';
import { BORDERS } from '../src/art/borders.js';
import { MOTIFS } from '../src/art/motifs.js';
import { PALETTES } from '../src/palettes.js';
import { HEADLINE_FONTS, BODY_FONTS } from '../src/fonts.js';

const BASE = defaultState(new Date(2026, 11, 18));
const EPS = 1e-6;

/* ==========================================================================
   A tiny tag walker. Good enough for markup we generate ourselves: no
   comments, no CDATA, attribute values never contain '>'.
   ========================================================================== */

const VOID = new Set(['br', 'img', 'hr', 'input', 'meta', 'link']);

function attrsOf(s){
  const out = {};
  for (const m of s.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = m[2];
  return out;
}

/* Walks the markup; returns { problems, elements } where each element is
   { tag, attrs, ancestors: [{tag, attrs}], panel: index of the .panel it is in }. */
function walk(html){
  const problems = [], elements = [], stack = [];
  let panelCount = 0;
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:\s[^>]*?)?)(\/?)>/g)){
    const [, closing, tag, rest, selfClose] = m;
    if (closing){
      const top = stack.pop();
      if (!top || top.tag !== tag) problems.push(`</${tag}> closes <${top ? top.tag : 'nothing'}> at ${m.index}`);
      continue;
    }
    const attrs = attrsOf(rest);
    const inPanel = [...stack].reverse().find(e => e.panel !== undefined);
    const el = { tag, attrs, ancestors: stack.slice(), panel: inPanel ? inPanel.panel : undefined };
    if (tag === 'div' && /\bpanel\b/.test(attrs.class || '')) el.panel = panelCount++;
    elements.push(el);
    if (!selfClose && !VOID.has(tag.toLowerCase())) stack.push(el);
  }
  if (stack.length) problems.push('unclosed: ' + stack.map(e => '<' + e.tag + '>').join(' '));
  return { problems, elements, panelCount };
}

/* ---- the checks, applied to one sheetsHtml() result ------------------- */

const COORD_ATTRS = ['x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height',
  'd', 'points', 'transform', 'viewBox', 'stroke-width', 'offset', 'fx', 'fy', 'opacity',
  'fill-opacity', 'stroke-opacity', 'stroke-dasharray', 'font-size'];
const NUM = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

function checkSheets(sheets, label){
  assert.equal(sheets.length, 2, `${label}: two sheets`);
  assert.deepEqual(sheets.map(s => s.name), ['outside', 'inside'], label);

  const allIds = [], allRefs = [];
  for (const sheet of sheets){
    const html = sheet.html;
    const where = `${label} / ${sheet.name}`;

    for (const bad of ['NaN', 'undefined', 'Infinity', '[object']){
      assert.ok(!html.includes(bad), `${where}: "${bad}" in output at …${html.slice(Math.max(0, html.indexOf(bad) - 80), html.indexOf(bad) + 20)}`);
    }
    assert.ok(!/="null"/.test(html) && !/:null[;"]/.test(html), `${where}: null in an attribute`);

    const { problems, elements, panelCount } = walk(html);
    assert.deepEqual(problems, [], `${where}: tags balanced`);
    assert.equal(panelCount, 4, `${where}: four panels`);

    for (const el of elements){
      const a = el.attrs;
      if (a.id !== undefined) allIds.push({ id: a.id, panel: `${sheet.name}#${el.panel}` });
      for (const v of Object.values(a)) for (const r of v.matchAll(/url\(#([^)]+)\)/g)) allRefs.push(r[1]);

      if (el.panel !== undefined){
        // print drops CSS backgrounds: every colour in a panel must be SVG paint
        assert.ok(!/background/i.test(a.style || ''), `${where}: CSS background on <${el.tag}> in a panel`);
        assert.ok(el.tag !== 'img' && el.tag !== 'image' || !/^https?:/.test(a.href || a.src || ''), `${where}: remote image`);
      }

      for (const k of COORD_ATTRS){
        if (a[k] === undefined) continue;
        for (const n of a[k].replace(/mm|%|px/g, '').match(NUM) || []){
          assert.ok(Number.isFinite(+n), `${where}: <${el.tag} ${k}="${a[k]}">`);
        }
      }

      if (/\btbox\b/.test(a.class || '')) checkTextBox(a, where);
    }
  }

  // every url(#id) resolves within the same output
  const ids = new Set(allIds.map(x => x.id));
  for (const r of allRefs) assert.ok(ids.has(r), `${label}: url(#${r}) has no target`);

  // ids unique within one panel (the strong, all-output version is below)
  const perPanel = new Map();
  for (const { id, panel } of allIds){
    const key = panel + '|' + id;
    assert.ok(!perPanel.has(key), `${label}: id "${id}" twice in panel ${panel}`);
    perPanel.set(key, true);
  }
  return allIds.map(x => x.id);
}

function styleMm(style, prop){
  const m = style.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([-\\d.e]+)mm`));
  return m ? +m[1] : NaN;
}

function checkTextBox(a, where){
  const s = a.style || '';
  const [x, y, w, h] = ['left', 'top', 'width', 'height'].map(p => styleMm(s, p));
  const box = `${where}: tbox ${JSON.stringify({ x, y, w, h })}`;
  for (const v of [x, y, w, h]) assert.ok(Number.isFinite(v), box + ' has finite mm geometry');
  assert.ok(w > 0 && h > 0, box + ' has size');
  assert.ok(x >= 0 && y >= 0 && x + w <= PANEL_W + EPS && y + h <= PANEL_H + EPS, box + ' inside the panel');
  assert.ok(x >= SAFE - EPS && y >= SAFE - EPS, box + ' inside SAFE (top/left)');
  assert.ok(x + w <= PANEL_W - SAFE + EPS && y + h <= PANEL_H - SAFE + EPS, box + ' inside SAFE (right/bottom)');
  const min = +a['data-min'], max = +a['data-max'];
  assert.ok(Number.isFinite(min) && Number.isFinite(max) && min > 0 && min <= max, `${box} data-min ${min} ≤ data-max ${max}`);
}

/* ==========================================================================
   THE SWEEP
   --------------------------------------------------------------------------
   Every front × border × palette × headline font, with the back and
   inside-left motifs and the body font cycling through every option; then
   every back × inside-left motif pair; then every front with a few seeds,
   showYear on and off, marks on and off.
   ========================================================================== */

const ids = list => list.map(d => d.id);
const fams = list => list.map(d => d.family);

test('every front × border × palette × headline font renders clean', () => {
  const motifs = ids(MOTIFS), bodies = fams(BODY_FONTS);
  let i = 0;
  for (const front of ids(FRONTS)) for (const border of ids(BORDERS))
  for (const palette of ids(PALETTES)) for (const headFont of fams(HEADLINE_FONTS)){
    const state = {
      ...BASE, front, border, palette, headFont,
      back: motifs[i % motifs.length], insideLeft: motifs[(i * 3 + 1) % motifs.length],
      bodyFont: bodies[i % bodies.length], seed: i + 1, showYear: i % 2 === 0, marks: i % 3 === 0
    };
    i++;
    checkSheets(sheetsHtml(state), JSON.stringify({ front, border, palette, headFont, back: state.back, insideLeft: state.insideLeft }));
  }
});

test('every back × inside-left motif pair renders clean, on every palette', () => {
  for (const back of ids(MOTIFS)) for (const insideLeft of ids(MOTIFS)) for (const palette of ids(PALETTES)){
    checkSheets(sheetsHtml({ ...BASE, back, insideLeft, palette }), JSON.stringify({ back, insideLeft, palette }));
  }
});

test('every front with several seeds, showYear and marks on/off renders clean', () => {
  for (const front of ids(FRONTS)) for (const seed of [0, 1, 7, 123456, 999999999, 2 ** 32 - 1])
  for (const showYear of [true, false]) for (const marks of [true, false]){
    checkSheets(sheetsHtml({ ...BASE, front, seed, showYear, marks }), JSON.stringify({ front, seed, showYear, marks }));
  }
});

test('awkward words render clean: empty, long, markup, ampersands', () => {
  const words = [
    { headline: '', subline: '', message: '' },
    { headline: 'A'.repeat(200), subline: 'B '.repeat(100), message: 'word '.repeat(500) },
    { headline: '<script>alert(1)</script>', subline: '"quoted" & <b>', message: '*<i>x</i>* & _y_ </div></svg>' },
    { headline: 'Line one\nLine two', subline: 'sub\r\nline', message: 'a\r\n\r\nb' }
  ];
  for (const w of words) for (const front of ids(FRONTS)) for (const showYear of [true, false]){
    const sheets = sheetsHtml({ ...BASE, ...w, front, showYear });
    checkSheets(sheets, JSON.stringify({ front, showYear, w: Object.values(w).map(s => s.slice(0, 12)) }));
    for (const s of sheets) assert.ok(!s.html.includes('<script'), 'user text is escaped');
  }
});

test('unknown ids fall back rather than crash', () => {
  checkSheets(sheetsHtml({ ...BASE, front: 'gone', border: 'gone', back: 'gone', insideLeft: 'gone', palette: 'gone' }), 'unknown ids');
});

/* ==========================================================================
   IDS ACROSS THE WHOLE OUTPUT
   --------------------------------------------------------------------------
   Gradient and clip ids must be unique in the whole page: each panel is
   drawn twice per sheet (once per card). sheetsHtml draws each card's
   contents separately so uid() hands out fresh ids; pasting one string into
   both cards would repeat them, and url(#id) would resolve to the first.
   ========================================================================== */

test('ids are unique across one sheetsHtml() call', () => {
  for (const front of ids(FRONTS)) for (const back of ids(MOTIFS)){
    const sheets = sheetsHtml({ ...BASE, front, back, insideLeft: back });
    const all = sheets.flatMap(s => [...s.html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
    const dupes = [...new Set(all.filter((x, i) => all.indexOf(x) !== i))];
    assert.deepEqual(dupes, [], `${front}/${back}: duplicate ids`);
  }
});

/* ==========================================================================
   COARSE INK BOUNDS
   --------------------------------------------------------------------------
   Exact bounds would need every path and transform evaluated. This only
   looks at x / cx / x1 / x2 / y / cy / y1 / y2 of shapes in the panel's art
   with no transform or clip-path anywhere above them (or on themselves),
   and only asks that they land on the panel, with a millimetre's slack.
   ========================================================================== */

test('untransformed shapes stay on the panel (coarse)', () => {
  const X = ['x', 'cx', 'x1', 'x2'], Y = ['y', 'cy', 'y1', 'y2'];
  const SLACK = 1;
  const states = [];
  for (const front of ids(FRONTS)) for (const border of ids(BORDERS)) for (const seed of [1, 42, 777]){
    states.push({ ...BASE, front, border, seed });
  }
  for (const back of ids(MOTIFS)) states.push({ ...BASE, back, insideLeft: back });

  for (const state of states){
    for (const sheet of sheetsHtml(state)){
      for (const el of walk(sheet.html).elements){
        if (el.panel === undefined || el.tag === 'svg' || el.tag === 'div') continue;
        if (!el.ancestors.some(a => a.tag === 'svg' && /\bart\b/.test(a.attrs.class || ''))) continue;
        const chain = [...el.ancestors, el];
        if (chain.some(a => a.attrs.transform || a.attrs['clip-path'] || a.attrs.patternTransform)) continue;
        if (chain.some(a => /^(linearGradient|radialGradient|clipPath|mask|pattern|defs|symbol)$/.test(a.tag))) continue;
        for (const [keys, lim] of [[X, PANEL_W], [Y, PANEL_H]]){
          for (const k of keys){
            if (el.attrs[k] === undefined) continue;
            const v = parseFloat(el.attrs[k]);
            assert.ok(v >= -SLACK && v <= lim + SLACK,
              `${state.front}/${state.border}/${state.back} seed ${state.seed}: <${el.tag} ${k}="${el.attrs[k]}"> off the panel`);
          }
        }
      }
    }
  }
});

/* ---- panelContents --------------------------------------------------- */

test('panelContents: the message is the one text on inside-right; back and inside-left have none', () => {
  for (const border of ids(BORDERS)){
    const c = panelContents({ ...BASE, border });
    assert.equal(c.insideRight.texts.length, 1);
    assert.ok(c.insideRight.texts[0].html.includes('Merry Christmas'), 'the message html');
    assert.ok(c.insideRight.texts[0].html.includes(String(BASE.year)), 'with the year filled in');
    assert.deepEqual(c.back.texts, []);
    assert.deepEqual(c.insideLeft.texts, []);
  }
});

test('the same settings render the same card', () => {
  for (const front of ids(FRONTS)){
    const s = { ...BASE, front, seed: 5 };
    const strip = x => x.map(p => p.html.replace(/\b([a-z]+)\d+\b/g, '$1#')).join('');  // uid counters differ per call
    assert.equal(strip(sheetsHtml(s)), strip(sheetsHtml(s)), front);
  }
});
