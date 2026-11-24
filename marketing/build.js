#!/usr/bin/env node
/* ==========================================================================
   build.js — render every A5 advert to PDF, in colour and in greyscale.

     npm run build              →  build/<page>-colour.pdf, build/<page>-grey.pdf
     npm run build -- okfoods   →  only pages whose name contains "okfoods"

   For each src/pages/<page>.html:
     · {{> name}}          →  src/partials/name.html (recursively)
     · {{ok.phone}}        →  value from src/content.json
     · {{qr:ok.maps}}      →  inline <svg> QR code of that content value
     · {{img:photos/x.jpg}}→  data: URI of assets/photos/x.jpg
     · {{svg:wool-mark}}   →  inline assets/wool-mark.svg
     · <!--INLINE:STYLE--> →  @font-face for assets/fonts/* + src/flyer.css
   then sets <html data-mode="colour|grey"> and prints it with headless
   Chrome. Chrome is a build-time dependency only: the PDF is the deliverable.

   The guards are the point of the whole build. It refuses to write a PDF if
   anything reaches for the network, a placeholder is left unfilled, any text
   overflows its box (checked in the real browser layout), or the PDF is not
   exactly one A5 page.
   ========================================================================== */

import fs   from 'node:fs';
import os   from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import QRCode from 'qrcode';

const ROOT   = path.dirname(fileURLToPath(import.meta.url));
const SRC    = path.join(ROOT, 'src');
const ASSETS = path.join(ROOT, 'assets');
const OUT    = path.join(ROOT, 'build');
export const MODES = ['colour', 'grey'];

/* A5 in PDF points (1 pt = 1/72 in). */
const A5_PT = [419.53, 595.28];

/* Injected before </body>. Marks every .fit box (and the page itself) whose
   content is bigger than the box, once fonts have loaded — the build reads
   the marks back with --dump-dom. */
const OVERFLOW_CHECK = `<script>document.fonts.ready.then(function(){
  var bad=[];document.querySelectorAll('.fit,.page').forEach(function(el){
    if(el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1)
      bad.push((el.className+' ['+el.scrollWidth+'x'+el.scrollHeight+' in '+el.clientWidth+'x'+el.clientHeight+'] '+(el.textContent||'').trim().slice(0,30)).replace(/"/g,''));});
  bad.forEach(function(b){var m=document.createElement('i');m.setAttribute('data-overflow',b);document.body.appendChild(m);});
  document.body.setAttribute('data-checked','1');});<\/script>`;

const read = p => fs.readFileSync(p, 'utf8');
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml',
               '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2' };
const dataUri = p => `data:${MIME[path.extname(p).toLowerCase()]};base64,${fs.readFileSync(p).toString('base64')}`;

/* ==========================================================================
   PURE PIECES — exported for test/build.test.mjs
   ========================================================================== */

/* Font filenames carry their descriptors: Family[.weight][.italic].ext.
   No weight means a variable font (or one face meant for every weight), so
   the face claims the whole range rather than letting the browser fake bold. */
export function fontFaceRule(filename, uri){
  const [family, ...tags] = path.basename(filename, path.extname(filename)).split('.');
  const desc   = tags.join('.');
  const weight = (desc.match(/\d{3}/) || ['100 900'])[0];
  const style  = /italic/i.test(desc) ? 'italic' : 'normal';
  return `@font-face{font-family:'${family}';font-weight:${weight};font-style:${style};` +
         `font-display:block;src:url(${uri})}`;
}

export function lookup(content, key){
  const v = key.split('.').reduce((o, k) => (o == null ? o : o[k]), content);
  if (v == null) throw new Error(`content.json has no "${key}"`);
  return v;
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* {{key}} values are escaped text, except that "\n" becomes <br> so a
   multi-line address can live in one content string. */
export function fill(html, content, { partial, asset, svg, qr }){
  for (let depth = 0; html.includes('{{>'); depth++){
    if (depth > 8) throw new Error('partials nest too deep (a partial includes itself?)');
    html = html.replace(/\{\{>\s*([\w-]+)\s*\}\}/g, (_, n) => partial(n));
  }
  return html.replace(/\{\{\s*(?:(img|svg|qr):)?([\w./-]+)\s*\}\}/g, (_, kind, key) =>
    kind === 'img' ? asset(key)
  : kind === 'svg' ? svg(key)
  : kind === 'qr'  ? qr(lookup(content, key))
  : esc(lookup(content, key)).replace(/\n/g, '<br>'));
}

export function offlineComplaint(html){
  const remote = html.match(/(?:src|href)\s*=\s*["']?https?:\/\/[^"'\s>]+|url\(\s*["']?https?:[^)]+\)|@import/gi);
  if (remote) return 'remote reference(s) found:\n  ' + remote.join('\n  ');
  if (/\{\{|\}\}/.test(html)) return 'unfilled {{placeholder}} remains: ' + html.match(/.{0,30}(\{\{|\}\}).{0,30}/)[0];
  return null;
}

/* Checks the PDF Chrome wrote: one page, A5. Chrome's PDFs keep the page
   tree uncompressed, so a byte scan is enough. */
export function pdfComplaint(buf){
  const s = buf.toString('latin1');
  const pages = (s.match(/\/Type\s*\/Page(?!s)/g) || []).length;
  if (pages !== 1) return `expected 1 page, got ${pages} — something overflows the sheet`;
  const box = s.match(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/);
  if (!box) return 'no MediaBox in PDF';
  const [w, h] = [box[3] - box[1], box[4] - box[2]];
  if (Math.abs(w - A5_PT[0]) > 1 || Math.abs(h - A5_PT[1]) > 1) return `page is ${w}×${h}pt, not A5`;
  return null;
}

/* ==========================================================================
   THE BUILD
   ========================================================================== */

function findChrome(){
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].filter(Boolean);
  const hit = candidates.find(p => fs.existsSync(p));
  if (!hit) throw new Error('No Chrome/Edge found. Set CHROME_PATH to a Chromium-based browser.');
  return hit;
}

function chrome(bin, args){
  return execFileSync(bin, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--disable-extensions', '--hide-scrollbars', ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000, maxBuffer: 256 << 20 });
}

async function main(){
  const only    = process.argv[2] || '';
  const content = JSON.parse(read(path.join(SRC, 'content.json')));
  const fonts   = fs.readdirSync(path.join(ASSETS, 'fonts'))
    .filter(f => /\.(ttf|otf|woff2)$/i.test(f))
    .map(f => fontFaceRule(f, dataUri(path.join(ASSETS, 'fonts', f)))).join('\n');
  const style   = `<style>\n${fonts}\n${read(path.join(SRC, 'flyer.css'))}\n</style>`;

  const qrCache = new Map();
  const qrSvg = async text => {
    if (!qrCache.has(text)) qrCache.set(text,
      (await QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 0 }))
        .replace('<svg ', '<svg class="qr" ').replace(/<\?xml[^>]*>/, ''));
    return qrCache.get(text);
  };
  // Pre-render every QR the content defines, so fill() can stay synchronous.
  const qrs = {};
  for (const m of JSON.stringify(content).matchAll(/"(https?:[^"]+)"/g)) qrs[m[1]] = await qrSvg(m[1]);

  const helpers = {
    partial: n => read(path.join(SRC, 'partials', n + '.html')),
    asset:   p => dataUri(path.join(ASSETS, p)),
    svg:     n => read(path.join(ASSETS, n + '.svg')),
    qr:      url => { if (!qrs[url]) throw new Error('no QR for ' + url); return qrs[url]; },
  };

  const bin = findChrome();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'marketing-'));
  fs.mkdirSync(OUT, { recursive: true });

  const pages = fs.readdirSync(path.join(SRC, 'pages')).filter(f => f.endsWith('.html') && f.includes(only));
  if (!pages.length) throw new Error(`no page matches "${only}"`);
  let failed = 0;

  for (const file of pages){
    const name = path.basename(file, '.html');
    let html = fill(read(path.join(SRC, 'pages', file)), content, helpers)
      .replace('<!--INLINE:STYLE-->', () => style)
      .replace('</body>', () => OVERFLOW_CHECK + '</body>');       // replacer fn: "$&" in data is not special

    for (const mode of MODES){
      const label = `${name}-${mode}`;
      const page  = html.replace(/<html([^>]*)>/, `<html$1 data-mode="${mode}">`);
      const bad   = offlineComplaint(page);
      if (bad){ console.error(`✗ ${label}: ${bad}`); failed++; continue; }

      const src = path.join(tmp, label + '.html');
      fs.writeFileSync(src, page);
      const url = pathToFileURL(src).href;

      // Overflow check in the real layout: the page script marks every
      // .fit box whose content is bigger than the box.
      const dom = chrome(bin, ['--virtual-time-budget=4000', '--window-size=560,794', '--dump-dom', url]);
      const over = [...dom.matchAll(/data-overflow="([^"]+)"/g)].map(m => m[1]);
      if (!dom.includes('data-checked')) { console.error(`✗ ${label}: overflow check did not run`); failed++; continue; }
      if (over.length){ console.error(`✗ ${label}: text overflows its box: ${over.join(', ')}`); failed++; continue; }

      const pdf = path.join(OUT, label + '.pdf');
      const tmpPdf = path.join(tmp, label + '.pdf');
      chrome(bin, ['--virtual-time-budget=4000', '--no-pdf-header-footer', `--print-to-pdf=${tmpPdf}`, url]);
      const buf = fs.readFileSync(tmpPdf);
      const pbad = pdfComplaint(buf);
      if (pbad){ console.error(`✗ ${label}: ${pbad}`); failed++; continue; }
      fs.writeFileSync(pdf, buf);
      console.log(`✓ ${path.relative(ROOT, pdf)}  ${(buf.length / 1024).toFixed(0)} KB`);
    }
  }
  if (failed){
    console.error(`\n${failed} output(s) refused. Rendered HTML kept for inspection in ${tmp}`);
    process.exit(1);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)){
  main().catch(e => { console.error('✗ ' + e.message); process.exit(1); });
}
