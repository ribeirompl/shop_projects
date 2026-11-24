/* ==========================================================================
   analyse.js — files in, result out. The one entry point shared by the
   browser tool (app.js) and the command line (cli.mjs).

     analyse({ pdfs: [{ name, bytes }], workbooks: [{ name, bytes }] }, { pdfjs, XLSX })
       → { parsed: { pdfs, sheets }, result }

   `parsed` is the intermediate form — every system line and every head
   office item exactly as read — kept alongside the result so a surprising
   finding can always be traced back to its source row.
   ========================================================================== */

import { readPdfRuns }         from './pdf-read.js';
import { parsePromotionSheet } from './pdf-parse.js';
import { readWorkbookRows }    from './xlsx-read.js';
import { parseSheet }          from './xlsx-parse.js';
import { compareAll }          from './compare.js';

export async function analyse({ pdfs = [], workbooks = [] }, { pdfjs, XLSX }){
  const parsedPdfs = [];
  for (const f of pdfs){
    try{
      const { pages, created } = await readPdfRuns(pdfjs, f.bytes);
      const r = parsePromotionSheet(pages);
      parsedPdfs.push({ name: f.name, created, ...r });
    }catch(err){
      parsedPdfs.push({ name: f.name, header: {}, lines: [], problems: [`could not read PDF: ${err.message}`] });
    }
  }

  const sheets = [];
  for (const f of workbooks){
    try{
      for (const s of readWorkbookRows(XLSX, f.bytes)){
        const parsed = parseSheet(s);
        parsed.workbook = f.name;
        parsed.hidden = s.hidden;
        if (workbooks.length > 1) parsed.name = `${f.name} › ${parsed.name}`;
        sheets.push(parsed);
      }
    }catch(err){
      sheets.push({ name: f.name, workbook: f.name, meta: {}, refs: [], items: [], rows: [],
                    problems: [`could not read workbook: ${err.message}`] });
    }
  }

  return { parsed: { pdfs: parsedPdfs, sheets }, result: compareAll(parsedPdfs, sheets) };
}
