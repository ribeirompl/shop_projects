/* ==========================================================================
   xlsx-read.js — SheetJS adapter: workbook bytes → [{ name, rows, firstRow }].

   SheetJS is passed in (Node and the browser bundle load it differently).
   Rows are raw cell values — numbers stay numbers, so barcodes keep every
   digit — and blank rows are kept so row numbers match what staff see in
   Excel.
   ========================================================================== */

export function readWorkbookRows(XLSX, bytes){
  /* cellStyles: without it SheetJS leaves out !rows / !cols, so hidden rows
     and columns would go unnoticed. */
  const wb = XLSX.read(bytes, { type: 'array', cellDates: false, cellHTML: false, cellFormula: false, cellStyles: true });
  return wb.SheetNames.map((name, idx) => {
    const ws = wb.Sheets[name];
    const hidden = !!(wb.Workbook?.Sheets?.[idx]?.Hidden);
    if (!ws || !ws['!ref']) return { name, hidden, rows: [], firstRow: 1 };
    const range = XLSX.utils.decode_range(ws['!ref']);
    /* Start the range at column A, so column indices are absolute. */
    range.s.c = 0;
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true, range });
    /* Hidden rows/columns are read like any other, but reported: a hidden
       row might be one head office meant to withdraw. */
    const hiddenRows = (ws['!rows'] || []).map((r, i) => r?.hidden ? i + 1 : null).filter(Boolean);
    const hiddenCols = (ws['!cols'] || []).map((c, j) => c?.hidden ? j : null).filter(j => j != null);
    return { name, hidden, rows, firstRow: range.s.r + 1, hiddenRows, hiddenCols };
  });
}
