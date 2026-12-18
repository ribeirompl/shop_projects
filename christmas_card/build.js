#!/usr/bin/env node
/* ==========================================================================
   build.js — bundle src/ into one standalone file.

     npm run build   →   build/christmas-card.html

     · src/app.js            → esbuild bundle, minified, inlined in <script>
     · <link rel=stylesheet> → <style>…</style>
     · <!--INLINE:FONTS-->   → @font-face rules, every face listed in
                               src/fonts.js, read from its @fontsource package

   The output has no <script src>, no @import and no fetch, so it opens on a
   shop PC with no network — and the guards below refuse to write anything
   that does. The pure pieces are exported for test/build.test.mjs.
   ========================================================================== */

import fs   from 'node:fs';
import path from 'node:path';
import vm   from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { HEADLINE_FONTS, BODY_FONTS, faceDescriptors } from './src/fonts.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC  = path.join(ROOT, 'src');
const OUT  = path.join(ROOT, 'build', 'christmas-card.html');
const require = createRequire(import.meta.url);

const read = p => fs.readFileSync(p, 'utf8');
const kb   = n => (n / 1024).toFixed(0) + ' KB';

/* ---- pure pieces -------------------------------------------------------- */

/* "</script" inside a string literal would close the tag early. */
export const forScriptTag = js => js.split('</script').join('<\\/script');

export function fontFaceRule(family, stem, dataB64){
  const { weight, style } = faceDescriptors(stem);
  return `@font-face{font-family:'${family}';font-weight:${weight};font-style:${style};` +
         `font-display:block;src:url(data:font/woff2;base64,${dataB64}) format('woff2')}`;
}

/* Every (family, package, stem) to embed, each once. */
export function fontFiles(){
  const seen = new Set(), out = [];
  for (const f of [...HEADLINE_FONTS, ...BODY_FONTS]){
    for (const stem of f.files){
      if (seen.has(stem)) continue;
      seen.add(stem);
      out.push({ family: f.family, pkg: f.pkg, stem });
    }
  }
  return out;
}

export function offlineComplaint(html){
  const remote = html.match(/(?:src|href)\s*=\s*["']?https?:\/\/[^"'\s>]+/gi);
  if (remote) return 'remote reference(s) found:\n  ' + remote.join('\n  ');
  if (/@import\b/.test(html)) return '@import found';
  if (/url\(\s*["']?https?:/i.test(html)) return 'remote url() found';
  if (html.includes('<!--INLINE:')) return 'unreplaced INLINE placeholder remains';
  if (/<link[^>]+rel=["']?stylesheet/i.test(html)) return 'external stylesheet link remains';
  return null;
}

export function parseComplaint(html){
  const open = html.indexOf('<script>');
  /* The FIRST </script> after the open: that is where a browser ends it. */
  const close = open < 0 ? -1 : html.indexOf('</script>', open);
  if (open < 0 || close < 0) return 'no inlined <script> in the output';
  try{ new vm.Script(html.slice(open + '<script>'.length, close)); return null; }
  catch(err){ return 'inlined script does not parse: ' + err.message; }
}

/* ---- the build ---------------------------------------------------------- */

const die = msg => { console.error('build aborted — ' + msg); process.exit(1); };

function fontFaces(){
  let bytes = 0;
  const rules = fontFiles().map(({ family, pkg, stem }) => {
    let file;
    try{ file = path.join(path.dirname(require.resolve(pkg + '/package.json')), 'files', stem + '.woff2'); }
    catch{ die(`font package ${pkg} is not installed — run npm install`); }
    if (!fs.existsSync(file)) die(`missing font file ${pkg}/files/${stem}.woff2 (listed in src/fonts.js)`);
    const buf = fs.readFileSync(file);
    bytes += buf.length;
    return fontFaceRule(family, stem, buf.toString('base64'));
  });
  return { css: '<style>\n' + rules.join('\n') + '\n</style>', count: rules.length, bytes };
}

async function main(){
  const result = await esbuild.build({
    entryPoints: [path.join(SRC, 'app.js')],
    bundle: true, minify: true, treeShaking: true, format: 'iife', platform: 'browser',
    target: ['chrome100', 'firefox100', 'safari15', 'edge100'], legalComments: 'none', write: false
  });
  const js = result.outputFiles[0].text;

  let html = read(path.join(SRC, 'index.html'));
  html = html.replace(/[ \t]*<link rel="stylesheet" href="([^"]+)">/g, (_, href) =>
    '<style>\n' + read(path.join(SRC, href)) + '\n</style>');

  /* A replacer FUNCTION: `$&` and friends are special in a replacement
     string, and a minified bundle is full of them. */
  const before = html;
  html = html.replace(/[ \t]*<script src="app\.js"><\/script>/, () => '<script>\n' + forScriptTag(js) + '\n</script>');
  if (html === before) die('no <script src="app.js"> to replace in src/index.html');

  const fonts = fontFaces();
  html = html.replace('<!--INLINE:FONTS-->', () => fonts.css);

  const complaint = parseComplaint(html) || offlineComplaint(html);
  if (complaint) die(complaint);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, html);

  console.log('build/christmas-card.html   ' + kb(Buffer.byteLength(html)));
  console.log('  bundle   ' + kb(Buffer.byteLength(js)) + ' minified');
  console.log('  fonts    ' + fonts.count + ' faces, ' + kb(fonts.bytes) + ' raw');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)){
  main().catch(err => { console.error(err); process.exit(1); });
}
