#!/usr/bin/env node
/* ==========================================================================
   build.js — bundle src/ into one standalone file.

     npm run build   →  build/promotions-check.html

     · src/app.js            →  esbuild bundle (our modules + pdf.js + its
                                worker + SheetJS), minified, inlined
     · <link rel=stylesheet> →  <style>…</style>

   The output has no <script src>, no @import and no fetch, so it opens on a
   shop PC with no network — and the guards below refuse to write anything
   that does, or anything that got mangled on the way in.

   The pure pieces are exported for test/build.test.mjs; the build itself
   only runs when this file is executed directly.
   ========================================================================== */

import fs   from 'node:fs';
import path from 'node:path';
import vm   from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC  = path.join(ROOT, 'src');
const OUT  = path.join(ROOT, 'build', 'promotions-check.html');

const read = p => fs.readFileSync(p, 'utf8');
const kb   = n => (n / 1024).toFixed(0) + ' KB';

/* A minified bundle can contain "</script>" inside a string literal, which
   would close the tag early and truncate the program. */
/* Also "<!--" and "<script": inside a <script> they can switch the HTML
   parser into a state where the real </script> no longer ends the tag.
   Both only occur inside string literals in practice, where "<\!--" and
   "<\script" mean the same thing; if one ever lands outside a string, the
   parse guard below fails the build rather than shipping it. */
export const forScriptTag = js => js
  .replace(/<\/(script)/gi, '<\\/$1')
  .replace(/<!--/g, '<\\!--')
  .replace(/<(script)/gi, '<\\$1');

export function offlineComplaint(html){
  /* any URL attribute (quoted or not) to http(s) or protocol-relative //… */
  const remote = html.match(/\b(?:src|href|srcset|data|action|poster)\s*=\s*["']?\s*(?:https?:)?\/\/[^"'\s>]+/gi);
  if (remote) return 'remote reference(s) found:\n  ' + remote.join('\n  ');
  const refresh = html.match(/<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]*>/gi);
  if (refresh) return 'meta refresh found:\n  ' + refresh.join('\n  ');
  /* CSS reaching out: @import, or url() to http(s) / // */
  const css = html.match(/@import\s+(?:url\()?\s*["']?(?:https?:)?\/\/[^"')\s]+|url\(\s*["']?(?:https?:)?\/\/[^"')\s]+/gi);
  if (css) return 'remote CSS reference(s) found:\n  ' + css.join('\n  ');
  if (/<script[^>]+src=/i.test(html)) return 'an external <script src> survived';
  if (/<link[^>]+rel=["']?stylesheet/i.test(html)) return 'an external stylesheet <link> survived';
  return null;
}

export function parseComplaint(html){
  const open  = html.indexOf('<script>');
  const close = html.lastIndexOf('</script>');
  if (open < 0 || close < 0) return 'no inlined <script> in the output';
  try{
    new vm.Script(html.slice(open + '<script>'.length, close));
    return null;
  }catch(err){
    return 'inlined script does not parse: ' + err.message;
  }
}

const die = msg => { console.error('build aborted — ' + msg); process.exit(1); };

async function main(){
  const esbuild = await import('esbuild');
  const result = await esbuild.build({
    entryPoints: [path.join(SRC, 'app.js')],
    bundle:      true,
    minify:      true,
    format:      'iife',
    platform:    'browser',
    target:      ['chrome110', 'edge110', 'firefox115'],
    legalComments: 'none',
    /* pdf.js references Node-only modules behind runtime checks */
    external:    ['fs', 'path', 'url', 'canvas', 'module', 'zlib', 'http', 'https', 'stream', 'crypto'],
    logLevel:    'warning',
    write:       false,
  });
  const js = result.outputFiles[0].text;

  let html = read(path.join(SRC, 'index.html'));
  html = html.replace(/[ \t]*<link rel="stylesheet" href="([^"]+)">/g, (_, href) =>
    '<style>\n' + read(path.join(SRC, href)) + '\n</style>');

  /* A replacer FUNCTION, not a string: `$&`, `$'` and "$`" are special inside
     a replacement string, and a minified bundle is full of them. */
  const before = html;
  html = html.replace(/[ \t]*<script src="app\.js"><\/script>/, () => '<script>\n' + forScriptTag(js) + '\n</script>');
  if (html === before) die('no <script src="app.js"> to replace in src/index.html');

  const complaint = parseComplaint(html) || offlineComplaint(html);
  if (complaint) die(complaint);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, html);
  console.log('build/promotions-check.html   ' + kb(Buffer.byteLength(html)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)){
  main().catch(err => { console.error(err); process.exit(1); });
}
