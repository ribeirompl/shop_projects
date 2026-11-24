import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fontFaceRule, lookup, fill, offlineComplaint, pdfComplaint } from '../build.js';

const content = { ok: { phone: '021 919 2900', headline: 'Fresh,\nfriendly & <bold>' }, list: ['a', 'b'] };
const helpers = {
  partial: n => ({ outer: '<b>{{> inner}}</b>', inner: '{{ok.phone}}', self: '{{> self}}' })[n],
  asset:   p => `data:x;${p}`,
  svg:     n => `<svg id="${n}"/>`,
  qr:      u => `<svg class="qr">${u}</svg>`,
};

test('font filenames carry weight and style; no weight = variable range', () => {
  assert.match(fontFaceRule('Barlow.800.ttf', 'U'), /font-family:'Barlow';font-weight:800;font-style:normal/);
  assert.match(fontFaceRule('Montserrat.italic.ttf', 'U'), /font-weight:100 900;font-style:italic/);
  assert.match(fontFaceRule('Montserrat.ttf', 'U'), /font-weight:100 900;font-style:normal/);
});

test('lookup walks dotted keys and array indexes, and refuses missing ones', () => {
  assert.equal(lookup(content, 'ok.phone'), '021 919 2900');
  assert.equal(lookup(content, 'list.1'), 'b');
  assert.throws(() => lookup(content, 'ok.fax'), /no "ok.fax"/);
});

test('fill escapes text, turns \n into <br>, and expands partials recursively', () => {
  assert.equal(fill('{{ok.headline}}', content, helpers), 'Fresh,<br>friendly &amp; &lt;bold&gt;');
  assert.equal(fill('{{> outer}}', content, helpers), '<b>021 919 2900</b>');
  assert.throws(() => fill('{{> self}}', content, helpers), /nest too deep/);
});

test('fill routes img/svg/qr placeholders to their helpers', () => {
  assert.equal(fill('{{img:photos/a.jpg}}', content, helpers), 'data:x;photos/a.jpg');
  assert.equal(fill('{{svg:wool-mark}}', content, helpers), '<svg id="wool-mark"/>');
  assert.equal(fill('{{qr:ok.phone}}', content, helpers), '<svg class="qr">021 919 2900</svg>');
});

test('offline guard: remote src/href/url() and leftover placeholders are refused', () => {
  assert.equal(offlineComplaint('<img src="data:image/png;base64,AA">'), null);
  assert.match(offlineComplaint('<img src="https://x.y/a.png">'), /remote/);
  assert.match(offlineComplaint('<link href=http://x.y/a.css>'), /remote/);
  assert.match(offlineComplaint('<style>a{background:url("https://x")}</style>'), /remote/);
  assert.match(offlineComplaint('<style>@import "a.css";</style>'), /remote/);
  assert.match(offlineComplaint('<p>{{ok.fax}}</p>'), /unfilled/);
});

test('PDF guard: exactly one A5 page', () => {
  const pdf = (pages, box) => Buffer.from(
    '/Type /Pages ' + '/Type /Page '.repeat(pages) + `/MediaBox [0 0 ${box}]`, 'latin1');
  assert.equal(pdfComplaint(pdf(1, '419.53 595.28')), null);
  assert.match(pdfComplaint(pdf(2, '419.53 595.28')), /expected 1 page, got 2/);
  assert.match(pdfComplaint(pdf(1, '595.28 841.89')), /not A5/);
});

test('every built PDF passes the guard', () => {
  const dir = new URL('../build/', import.meta.url);
  if (!fs.existsSync(dir)) return;                    // build/ is gitignored: nothing built yet
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.pdf')))
    assert.equal(pdfComplaint(fs.readFileSync(new URL('../build/' + f, import.meta.url))), null, f);
});
