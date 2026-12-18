/* The inside message: what staff type → HTML. Its markup is tiny on
   purpose; these tests pin every rule in the header of src/message.js.

     npm test
*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { escapeHtml, fillYear, inlineHtml, messageHtml, plainHtml, DEFAULT_MESSAGE } from '../src/message.js';

const HL1 = s => `<span class="hl hl1">${s}</span>`;
const HL2 = s => `<span class="hl hl2">${s}</span>`;

/* ---- highlights --------------------------------------------------------- */

test('*x* is highlight 1, _x_ is highlight 2', () => {
  assert.equal(inlineHtml('a *Merry Christmas* b'), `a ${HL1('Merry Christmas')} b`);
  assert.equal(inlineHtml('a _New Year_ b'), `a ${HL2('New Year')} b`);
});

test('several highlights on one line, both kinds', () => {
  assert.equal(inlineHtml('*one* and _two_ and *three*'),
    `${HL1('one')} and ${HL2('two')} and ${HL1('three')}`);
});

test('a stray single * or _ is left as typed', () => {
  assert.equal(inlineHtml('5 * 3'), '5 * 3');
  assert.equal(inlineHtml('snake_case'), 'snake_case');
  assert.equal(inlineHtml('*unclosed'), '*unclosed');
  assert.equal(inlineHtml('_unclosed'), '_unclosed');
});

test('a marker never spans two lines', () => {
  const html = messageHtml('*Merry\nChristmas*', 2027);
  assert.ok(!html.includes('class="hl'), html);
  assert.equal(html, '<p>*Merry<br>Christmas*</p>');
});

test('empty markers are not highlights', () => {
  assert.equal(inlineHtml('** and __'), '** and __');
});

/* ---- {year} ------------------------------------------------------------- */

test('{year} is replaced everywhere, any case', () => {
  assert.equal(fillYear('{year} and {YEAR} and {Year}', 2027), '2027 and 2027 and 2027');
  assert.equal(messageHtml('Happy {year}!', 2027), '<p>Happy 2027!</p>');
});

test('{year} inside a highlight', () => {
  assert.equal(messageHtml('*Happy {year}*', 2027), `<p>${HL1('Happy 2027')}</p>`);
});

/* ---- paragraphs and line breaks ----------------------------------------- */

test('a blank line starts a new paragraph; single breaks are kept', () => {
  assert.equal(messageHtml('one\ntwo\n\nthree', 2027), '<p>one<br>two</p><p>three</p>');
});

test('several blank lines, or blank lines with spaces, are still one gap', () => {
  assert.equal(messageHtml('a\n\n\n\nb', 2027), '<p>a</p><p>b</p>');
  assert.equal(messageHtml('a\n  \t \nb', 2027), '<p>a</p><p>b</p>');
});

test('leading and trailing blank lines are dropped; lines are trimmed', () => {
  assert.equal(messageHtml('\n\n  hello  \n\n', 2027), '<p>hello</p>');
});

test('CRLF and lone CR behave like LF', () => {
  const lf = messageHtml('one\ntwo\n\nthree', 2027);
  assert.equal(messageHtml('one\r\ntwo\r\n\r\nthree', 2027), lf);
  assert.equal(messageHtml('one\rtwo\r\rthree', 2027), lf);
  assert.ok(!messageHtml('a\r\nb', 2027).includes('\r'));
});

/* ---- escaping ----------------------------------------------------------- */

test('escapeHtml escapes &, <, > and "', () => {
  assert.equal(escapeHtml('a & b < c > d "e"'), 'a &amp; b &lt; c &gt; d &quot;e&quot;');
});

test('a <script> in the message comes out as text', () => {
  const html = messageHtml('<script>alert(1)</script>', 2027);
  assert.ok(!html.includes('<script'), html);
  assert.equal(html, '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
});

test('& is escaped once, inside and outside highlights', () => {
  assert.equal(messageHtml('Tom & Jerry *R&D* _a&b_', 2027),
    `<p>Tom &amp; Jerry ${HL1('R&amp;D')} ${HL2('a&amp;b')}</p>`);
});

test('markup inside a highlight is escaped too', () => {
  assert.equal(inlineHtml('*<b>x</b>*'), HL1('&lt;b&gt;x&lt;/b&gt;'));
});

test('plainHtml escapes and keeps line breaks (LF and CRLF)', () => {
  assert.equal(plainHtml('a & b\nc'), 'a &amp; b<br>c');
  assert.equal(plainHtml('a\r\nb'), 'a<br>b');
  assert.equal(plainHtml('<i>'), '&lt;i&gt;');
});

/* ---- the default ------------------------------------------------------- */

test('the default message renders with both highlights and the year', () => {
  const html = messageHtml(DEFAULT_MESSAGE, 2027);
  assert.ok(html.includes(HL1('Merry Christmas')));
  assert.ok(html.includes(HL2('New Year')));
  assert.ok(html.includes('2027'));
  assert.ok(!html.includes('{year}'));
  assert.equal(html.match(/<p>/g).length, 2);
});
