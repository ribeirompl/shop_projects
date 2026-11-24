/* ==========================================================================
   pdf-parse.js — the retail system's "Promotion Sheet" PDF → plain records.

   The PDF is a "Microsoft: Print To PDF" of a report. Its text layer draws
   each column separately, so plain text extraction (pdftotext, copy-paste)
   scrambles the rows. Positions, though, are exact: every cell of a row
   shares a baseline, and every column starts at the x of its heading. So we
   work from positioned text runs, never from text order.

   This module is pure: it takes pages of positioned runs and knows nothing
   about pdf.js. pdf-read.js is the adapter that produces those runs.

     page = { number, height, runs: [{ str, x, y }] }   y measured from TOP

   Anything that does not fit the expected shape is reported in `problems`
   rather than guessed at. The caller shows problems loudly.
   ========================================================================== */

/* Column headings as printed, in left-to-right order. */
export const COLUMNS = [
  ['line', 'Line'],
  ['code', 'Product Code'],
  ['desc', 'Description'],
  ['pack', 'Pack'],
  ['old',  'Old Price'],
  ['new',  'New Price'],
  ['tax',  'Tax Type'],
];

const HEADER_FIELDS = [
  ['number',      'Promotion Number:'],
  ['reference',   'Promotion Reference:'],
  ['description', 'Promotion Description:'],
  ['start',       'Promotion Start Date:'],
  ['stop',        'Promotion Stop Date:'],
];

/* The store's address block sits on the right, sharing baselines with the
   promotion header fields; only the left part of the page is the header. */
const HEADER_MAX_X = 600;

/* Tax Type is printed ~1.4pt below the rest of its row. Rows are ~15.7pt apart. */
const ROW_TOLERANCE = 2.5;

/* How far left of its heading a column's values may start. Measured on the
   real exports: line numbers start 11.9pt left of "Line"; every other column
   starts 0–15pt RIGHT of its heading. The narrowest gap between one
   column's last text and the next heading is ~50pt, so 20 is safe. */
const COLUMN_SLACK = 20;

const MONEY = /^\d+(\.\d{1,2})?$/;

/* Group runs into rows by baseline, each row sorted left to right. */
export function rowsOf(runs, tol = ROW_TOLERANCE){
  const sorted = runs
    .filter(r => r.str.trim() !== '')
    .slice()
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  for (const r of sorted){
    const last = rows[rows.length - 1];
    if (last && Math.abs(r.y - last.y) <= tol) last.runs.push(r);
    else rows.push({ y: r.y, runs: [r] });
  }
  for (const row of rows) row.runs.sort((a, b) => a.x - b.x);
  return rows;
}

const textOf = (runs, maxX = Infinity) =>
  runs.filter(r => r.x < maxX).map(r => r.str.trim()).join(' ').replace(/\s+/g, ' ').trim();

function headerFields(rows){
  const h = {};
  for (const row of rows){
    const s = textOf(row.runs, HEADER_MAX_X);
    for (const [key, label] of HEADER_FIELDS)
      if (s.startsWith(label)) h[key] = s.slice(label.length).trim();
    /* the date the report was printed, on the "Tax Reg:" row:
       "Tuesday, 24 November 2026" — identifies this export */
    const printed = s.startsWith('Tax Reg:') && s.match(/[A-Z][a-z]+day,\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})/);
    if (printed) h.printed = printed[1];
  }
  return h;
}

/* The column-heading row: x start of each column, or null if not found. */
function columnStarts(rows){
  for (const row of rows){
    const starts = {};
    for (const run of row.runs){
      const t = run.str.trim();
      for (const [key, label] of COLUMNS) if (t === label) starts[key] = run.x;
    }
    if (Object.keys(starts).length === COLUMNS.length) return { y: row.y, starts };
  }
  return null;
}

function columnOf(x, starts){
  let col = null;
  for (const [key] of COLUMNS) if (x >= starts[key] - COLUMN_SLACK) col = key;
  return col;
}

const money = s => MONEY.test(s) ? Number(s) : null;

/* One data row → a line record, plus any complaints about it. */
function lineOf(row, starts, page){
  const cells = {};
  const complaints = [];
  for (const run of row.runs){
    const col = columnOf(run.x, starts);
    if (!col){ complaints.push(`text left of the first column: "${run.str.trim()}"`); continue; }
    cells[col] = cells[col] ? cells[col] + ' ' + run.str.trim() : run.str.trim();
  }

  const rec = {
    page,
    line: cells.line ?? null,
    code: cells.code ?? null,
    desc: cells.desc ? cells.desc.replace(/\s+/g, ' ') : null,
    pack: cells.pack != null && /^\d+$/.test(cells.pack) ? Number(cells.pack) : null,
    old:  cells.old  != null ? money(cells.old)  : null,
    new:  cells.new  != null ? money(cells.new)  : null,
    tax:  cells.tax ?? null,
  };

  if (!rec.line || !/^\d+$/.test(rec.line)) complaints.push(`bad line number "${cells.line ?? ''}"`);
  if (!rec.code)          complaints.push('no product code');
  if (cells.pack != null && rec.pack == null) complaints.push(`bad pack "${cells.pack}"`);
  if (rec.old == null)    complaints.push(`bad old price "${cells.old ?? ''}"`);
  if (rec.new == null)    complaints.push(`bad new price "${cells.new ?? ''}"`);
  /* A blank description, pack or tax type is not a parse failure: the system
     really prints some lines that way. It is a data finding, flagged in
     compare.js. */
  return { rec, complaints };
}

const FOOTER = /Page (\d+) of (\d+)/;

/* Header-block rows we expect (left part of the page). Anything else there
   is reported, in case the report layout has changed. */
const KNOWN_HEADER_ROW = /^(Tax Reg:|Promotion Sheet|Promotion (Number|Reference|Description|Start Date|Stop Date):)/;

export function parsePromotionSheet(pages){
  const problems = [];   /* data may be missing or wrong */
  const notices = [];    /* unusual, read in full */
  const lines = [];
  let header = null;
  let declaredPages = null;

  for (const page of pages){
    const where = `page ${page.number}`;
    const rows = rowsOf(page.runs);

    const h = headerFields(rows);
    if (header === null) header = h;
    else if (JSON.stringify(h) !== JSON.stringify(header))
      problems.push(`${where}: promotion header differs from page 1 (${JSON.stringify(h)})`);

    const footerRow = rows.find(r => FOOTER.test(textOf(r.runs)));
    if (!footerRow) problems.push(`${where}: no "Page N of M" footer`);
    else {
      const [, n, of] = textOf(footerRow.runs).match(FOOTER);
      if (Number(n) !== page.number) problems.push(`${where}: footer says page ${n}`);
      if (declaredPages === null) declaredPages = Number(of);
      else if (declaredPages !== Number(of)) problems.push(`${where}: footer says ${of} pages, earlier ${declaredPages}`);
    }

    const cols = columnStarts(rows);
    if (!cols){ problems.push(`${where}: column headings not found — page skipped`); continue; }

    for (const row of rows){
      if (row.y >= cols.y - ROW_TOLERANCE) break;
      const s = textOf(row.runs, HEADER_MAX_X);
      if (s && !KNOWN_HEADER_ROW.test(s)) notices.push(`${where}: unexpected text in the header block: "${s}"`);
    }

    for (const row of rows){
      if (row.y <= cols.y + 3) continue;                  /* header block */
      if (footerRow && row.y >= footerRow.y - ROW_TOLERANCE){
        /* the footer itself is "Version: … Page N of M"; anything else down here is unexpected */
        const s = textOf(row.runs).replace(/Version:\s*\S+/, '').replace(FOOTER, '').trim();
        if (s) problems.push(`${where}: text below the table, not read as a line: "${s}"`);
        continue;
      }
      const { rec, complaints } = lineOf(row, cols.starts, page.number);
      if (complaints.length)
        problems.push(`${where}, line ${rec.line ?? '?'}: ${complaints.join('; ')} — row text "${textOf(row.runs)}"`);
      lines.push(rec);
    }
  }

  if (declaredPages !== null && declaredPages !== pages.length)
    problems.push(`footer declares ${declaredPages} pages but the file has ${pages.length} — truncated export?`);
  if (!header || !header.reference) problems.push('no "Promotion Reference:" found');

  const seen = new Map();
  for (const l of lines){
    if (seen.has(l.line)) problems.push(`line ${l.line} appears twice (pages ${seen.get(l.line)} and ${l.page})`);
    seen.set(l.line, l.page);
  }

  /* Line numbers run consecutively in the system. A gap may be a line
     deleted there — or one this reader did not see. Either way, say so. */
  for (let i = 1; i < lines.length; i++){
    const a = Number(lines[i - 1].line), b = Number(lines[i].line);
    if (Number.isFinite(a) && Number.isFinite(b) && b !== a + 1){
      if (b > a + 1) notices.push(`line number gap: ${b - a - 1 === 1 ? a + 1 : `${a + 1}–${b - 1}`} not in the PDF (${lines[i - 1].page === lines[i].page ? `page ${lines[i].page}` : `pages ${lines[i - 1].page}–${lines[i].page}`}) — deleted in the system?`);
      else problems.push(`line numbers out of order: ${a} then ${b} (page ${lines[i].page})`);
    }
  }

  return { header: header || {}, lines, problems, notices };
}
