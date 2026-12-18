/* The build's job is one file that works on a shop PC with no internet.
   Two halves are checked here:

     · the pieces      — font descriptors, the font list and the guards
     · the real output — build/christmas-card.html as committed, which is the
                         file staff actually open

     npm test
*/

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { forScriptTag, fontFaceRule, fontFiles, offlineComplaint, parseComplaint } from '../build.js';
import { HEADLINE_FONTS, BODY_FONTS, faceDescriptors } from '../src/fonts.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT  = path.join(ROOT, 'build', 'christmas-card.html');
const require = createRequire(path.join(ROOT, 'package.json'));

/* ---- forScriptTag -------------------------------------------------------- */

test('forScriptTag defuses every </script', () => {
  const js = 'a("</script>");b("</script><script>");';
  const out = forScriptTag(js);
  assert.ok(!out.includes('</script'), out);
  assert.equal(out, 'a("<\\/script>");b("<\\/script><script>");');
});

test('forScriptTag leaves ordinary code alone', () => {
  const js = 'const a = "$& $1 <div>"; x < y && y > z;';
  assert.equal(forScriptTag(js), js);
});

test('a defused bundle still evaluates to the same strings', () => {
  const js = 'globalThis.__s = "</script>";';
  new Function(forScriptTag(js))();
  assert.equal(globalThis.__s, '</script>');
  delete globalThis.__s;
});

/* ---- fonts --------------------------------------------------------------- */

test('faceDescriptors reads weight and style from the stem', () => {
  assert.deepEqual(faceDescriptors('lato-latin-700-normal'), { weight: '700', style: 'normal' });
  assert.deepEqual(faceDescriptors('playfair-display-latin-700-italic'), { weight: '700', style: 'italic' });
  assert.deepEqual(faceDescriptors('odd-name'), { weight: '400', style: 'normal' });
});

test('fontFaceRule declares family, weight, style and an inline woff2', () => {
  const r = fontFaceRule('Playfair Display', 'playfair-display-latin-700-italic', 'QUJD');
  assert.match(r, /^@font-face\{/);
  assert.match(r, /font-family:'Playfair Display'/);
  assert.match(r, /font-weight:700;/);
  assert.match(r, /font-style:italic;/);
  assert.match(r, /src:url\(data:font\/woff2;base64,QUJD\) format\('woff2'\)/);
  assert.equal(offlineComplaint(r), null);
});

test('fontFiles: every listed face once, no duplicate stems', () => {
  const files = fontFiles();
  const stems = files.map(f => f.stem);
  assert.equal(new Set(stems).size, stems.length);
  const listed = new Set([...HEADLINE_FONTS, ...BODY_FONTS].flatMap(f => f.files));
  assert.deepEqual(new Set(stems), listed);
});

test('fontFiles: every family has at least one face', () => {
  const fams = new Set(fontFiles().map(f => f.family));
  for (const f of [...HEADLINE_FONTS, ...BODY_FONTS]) assert.ok(fams.has(f.family), f.family);
});

test('fontFiles: every file exists in node_modules', () => {
  for (const { pkg, stem } of fontFiles()){
    let dir;
    try{ dir = path.dirname(require.resolve(pkg + '/package.json')); }
    catch{ assert.fail(`${pkg} is not installed — run npm install`); }
    const file = path.join(dir, 'files', stem + '.woff2');
    assert.ok(fs.existsSync(file), `${pkg}/files/${stem}.woff2`);
  }
});

/* ---- offlineComplaint ---------------------------------------------------- */

test('offlineComplaint: catches remote src and href', () => {
  for (const bad of [
    '<script src="https://cdn.example.com/x.js"></script>',
    "<img src='http://example.com/a.png'>",
    '<link rel="icon" href="https://example.com/favicon.ico">',
    '<a href=https://example.com>x</a>',
    '<script SRC = "https://cdn.example.com/x.js"></script>'
  ]) assert.ok(offlineComplaint(bad), bad);
});

test('offlineComplaint: catches @import and remote url()', () => {
  assert.ok(offlineComplaint('<style>@import "x.css";</style>'));
  assert.ok(offlineComplaint("<style>@font-face{src:url(https://fonts.example.com/a.woff2)}</style>"));
  assert.ok(offlineComplaint('<style>a{background:url( "http://example.com/a.png")}</style>'));
});

test('offlineComplaint: catches a leftover INLINE placeholder and stylesheet links', () => {
  assert.ok(offlineComplaint('<head><!--INLINE:FONTS--></head>'));
  assert.ok(offlineComplaint('<link rel="stylesheet" href="app.css">'));
  assert.ok(offlineComplaint('<link href="app.css" rel=stylesheet>'));
});

test('offlineComplaint: passes clean markup, including SVG namespaces and data: urls', () => {
  assert.equal(offlineComplaint('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><circle r="1"/></svg>'), null);
  assert.equal(offlineComplaint('<style>@font-face{src:url(data:font/woff2;base64,AAAA)}</style>'), null);
  assert.equal(offlineComplaint('<p>See https://example.com in plain text</p>'), null);
  assert.equal(offlineComplaint('<a href="#top">top</a><g fill="url(#bg1)"></g>'), null);
});

/* ---- parseComplaint ------------------------------------------------------ */

test('parseComplaint: passes a good inlined script', () => {
  assert.equal(parseComplaint('<html><script>\nconst a = 1; function b(){ return a }\n</script></html>'), null);
});

test('parseComplaint: catches a script that does not parse', () => {
  assert.match(parseComplaint('<script>const = ;</script>'), /does not parse/);
});

test('parseComplaint: catches a missing inlined script', () => {
  assert.match(parseComplaint('<html><body></body></html>'), /no inlined <script>/);
  assert.match(parseComplaint('<script src="app.js"></script>'), /no inlined <script>/);
});

test('parseComplaint: a script cut short by an un-defused </script is caught', () => {
  // the browser closes the tag at the FIRST </script>; parseComplaint parses
  // up to the LAST one, where the JS is still valid
  const html = '<script>\nconst s = "' + '</script>' + '";\n</script>';
  assert.ok(parseComplaint(html));
  assert.equal(parseComplaint('<script>\n' + forScriptTag('const s = "</script>";') + '\n</script>'), null);
});

/* ---- the committed output ------------------------------------------------- */

const built = fs.existsSync(OUT);

test('build/christmas-card.html works offline', { skip: !built && 'not built yet — npm run build' }, () => {
  const html = fs.readFileSync(OUT, 'utf8');
  assert.equal(offlineComplaint(html), null);
});

test('build/christmas-card.html has an inlined script that parses', { skip: !built && 'not built yet — npm run build' }, () => {
  const html = fs.readFileSync(OUT, 'utf8');
  assert.equal(parseComplaint(html), null);
});

test('build/christmas-card.html embeds every font family', { skip: !built && 'not built yet — npm run build' }, () => {
  const html = fs.readFileSync(OUT, 'utf8');
  for (const { family, stem } of fontFiles()){
    const { weight, style } = faceDescriptors(stem);
    const re = new RegExp(`@font-face\\{font-family:'${family}';font-weight:${weight};font-style:${style};[^}]*data:font/woff2;base64,`);
    assert.match(html, re, `${family} ${weight} ${style}`);
  }
});
