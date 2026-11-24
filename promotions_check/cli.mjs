#!/usr/bin/env node
/* ==========================================================================
   cli.mjs — run the check from the command line.

     node cli.mjs [file-or-folder …] [--out <dir>]

   With no arguments it reads every .pdf and .xlsx in ./samples (gitignored —
   the shop's own exports, kept locally). Writes to
   <out> (default ./out, gitignored):

     parsed.json      the intermediate form: every system line, every HO row
     result.json      the comparison
     report.xlsx      the same tables the browser tool shows

   Exits 2 if anything could not be read (an error, not a notice), so a broken export is never
   mistaken for a clean check. The shop's tool is build/promotions-check.html;
   this is for testing and for batch runs on a machine with Node.
   ========================================================================== */

import fs   from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as XLSX  from 'xlsx';
import { analyse }                   from './src/analyse.js';
import { reportTables, workbookOf }  from './src/report.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function args(argv){
  const out = { inputs: [], outDir: path.join(HERE, 'out') };
  for (let i = 0; i < argv.length; i++){
    if (argv[i] === '--out') out.outDir = path.resolve(argv[++i]);
    else out.inputs.push(path.resolve(argv[i]));
  }
  if (!out.inputs.length) out.inputs.push(path.join(HERE, 'samples'));
  return out;
}

function collect(inputs){
  const files = [];
  for (const p of inputs){
    if (fs.statSync(p).isDirectory())
      for (const f of fs.readdirSync(p)) files.push(path.join(p, f));
    else files.push(p);
  }
  const pick = ext => files
    .filter(f => f.toLowerCase().endsWith(ext) && !path.basename(f).startsWith('~$'))
    .map(f => ({ name: path.basename(f), bytes: new Uint8Array(fs.readFileSync(f)) }));
  return { pdfs: pick('.pdf'), workbooks: pick('.xlsx') };
}

const { inputs, outDir } = args(process.argv.slice(2));
const files = collect(inputs);
if (!files.pdfs.length || !files.workbooks.length){
  console.error(`need at least one .pdf and one .xlsx (found ${files.pdfs.length} pdf, ${files.workbooks.length} xlsx)`);
  process.exit(1);
}

const { parsed, result } = await analyse(files, { pdfjs, XLSX });
const tables = reportTables(result, parsed);

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'parsed.json'), JSON.stringify(parsed, null, 1));
fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(result, null, 1));
/* The ESM build of SheetJS has no fs of its own; write the buffer ourselves. */
fs.writeFileSync(path.join(outDir, 'report.xlsx'), XLSX.write(workbookOf(XLSX, tables), { type: 'buffer', bookType: 'xlsx' }));

for (const p of parsed.pdfs) console.log(`PDF   ${p.name}: ${p.header.reference ?? '?'} — ${p.lines.length} lines`);
for (const s of parsed.sheets) console.log(`Sheet ${s.name}: ${s.refs.map(r => r.ref).join(' + ') || '(no reference)'} — ${s.items.length} items`);
console.log('');
console.table(tables[0].rows.map(r => Object.fromEntries(Object.entries(r).filter(([k]) => !['System PDF', 'Promotion-level notes'].includes(k)))));
for (const r of tables[0].rows) if (r['Promotion-level notes']) console.log(`${r['Promotion']}: ${r['Promotion-level notes']}`);
const errors  = result.problems.filter(p => p.level === 'error');
const notices = result.problems.filter(p => p.level !== 'error');
if (errors.length){
  console.log('\nREAD ERRORS — the result may be incomplete or wrong:');
  for (const p of errors) console.log(`  ${p.source}: ${p.message}`);
}
if (notices.length){
  console.log('\nNOTICES — read in full, but unusual:');
  for (const p of notices) console.log(`  ${p.source}: ${p.message}`);
}
console.log(`\nwritten to ${path.relative(process.cwd(), outDir) || '.'}${path.sep}{parsed.json, result.json, report.xlsx}`);
/* errors only: a notice is worth reading, but the check itself is sound */
process.exit(errors.length ? 2 : 0);
