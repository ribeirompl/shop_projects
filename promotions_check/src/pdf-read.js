/* ==========================================================================
   pdf-read.js — pdf.js adapter: bytes → pages of positioned text runs.

   pdf.js is passed in rather than imported, so the same code runs under
   Node (cli.mjs, tests) and in the browser bundle (app.js), each of which
   loads pdf.js its own way.

   pdf.js gives one run per drawn cell, with a transform whose [4],[5] are
   the x and baseline y measured from the page BOTTOM. We flip y so rows
   read top to bottom, which is how pdf-parse.js reasons about them.
   ========================================================================== */

export async function readPdfRuns(pdfjs, bytes){
  const task = pdfjs.getDocument({ data: bytes, verbosity: 0, isEvalSupported: false });
  const doc = await task.promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++){
    const page = await doc.getPage(n);
    const { height } = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    pages.push({
      number: n,
      height,
      runs: tc.items
        .filter(it => typeof it.str === 'string' && it.str.trim() !== '')
        .map(it => ({ str: it.str, x: it.transform[4], y: height - it.transform[5] })),
    });
  }
  /* When the file was made, to the second ("D:20261124181250+02'00'"): two
     exports printed the same day still tell apart (see exportIdOf). */
  let created = null;
  try { created = (await doc.getMetadata())?.info?.CreationDate ?? null; } catch {}
  await task.destroy();
  return { pages, created };
}
