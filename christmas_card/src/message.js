/* ==========================================================================
   message.js — the inside message, from what staff type to HTML.
   --------------------------------------------------------------------------
   Deliberately tiny markup, so it can be explained in one hint line:

     *Merry Christmas*   highlight 1 (red script on the traditional palette)
     _New Year_          highlight 2 (green script)
     {year}              the new year, from the Year box
     a blank line        a gap between paragraphs
     every other line break is kept as typed

   Pure: no DOM, so it is tested directly.
   ========================================================================== */

export const escapeHtml = s => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const fillYear = (text, year) => String(text).replace(/\{year\}/gi, String(year));

/* One line → HTML. Markers must open and close on the same line; a stray
   * or _ is left as the character it is. */
export function inlineHtml(line){
  let out = '';
  const re = /\*([^*\n]+)\*|_([^_\n]+)_/g;
  let last = 0, m;
  while ((m = re.exec(line))){
    out += escapeHtml(line.slice(last, m.index));
    out += m[1] !== undefined
      ? `<span class="hl hl1">${escapeHtml(m[1])}</span>`
      : `<span class="hl hl2">${escapeHtml(m[2])}</span>`;
    last = re.lastIndex;
  }
  return out + escapeHtml(line.slice(last));
}

export function messageHtml(text, year){
  const paras = fillYear(text, year).replace(/\r\n?/g, '\n').trim().split(/\n[ \t]*\n+/);
  return paras
    .map(p => `<p>${p.split('\n').map(l => inlineHtml(l.trim())).join('<br>')}</p>`)
    .join('');
}

/* Plain text (front-cover lines): escaped, line breaks kept. */
export const plainHtml = text => escapeHtml(text).replace(/\r?\n/g, '<br>');

export const DEFAULT_MESSAGE =
`Blomtuin management
wishes you a
*Merry Christmas*
and a happy {year} _New Year_.

Wishing you a year full of
happiness, peace and joy for
you and your family.`;
