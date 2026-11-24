/* ==========================================================================
   gtin.js — barcode sanity checks, shared by the parser and the comparison.
   ========================================================================== */

/* GS1 check digit (EAN-8, UPC-A, EAN-13, GTIN-14). Only meaningful for
   all-digit codes of those lengths; in-store PLUs (90266) are not GTINs, so
   they get no opinion (null). Excel drops a leading zero, which turns an
   EAN-13 into a 12-digit UPC-A — the check digit is unaffected. */
export function gtinValid(code){
  const s = String(code ?? '');
  if (!/^(\d{8}|\d{12,14})$/.test(s)) return null;
  const d = [...s].map(Number), check = d.pop();
  const sum = d.reverse().reduce((t, x, i) => t + x * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === check;
}

/* All-digit codes of a length no GTIN or usual PLU has — e.g. a 13-digit
   barcode that lost digits (4249579). An 11-digit code that is a valid
   UPC-A once its leading zero is restored (Excel drops it) is fine. */
export function oddLength(code){
  const s = String(code ?? '');
  if (!/^\d+$/.test(s) || ![7, 9, 10, 11].includes(s.length)) return false;
  return !(s.length === 11 && gtinValid('0' + s) === true);
}
