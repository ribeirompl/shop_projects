# promotions_check

`npm run build` → `build/promotions-check.html`. Edit `src/`, never `build/`.
`npm test` runs unit tests and `test/samples.test.mjs`, which runs end to end
on the real exports in `samples/` when they are present (they are shop data
and gitignored, so it skips on a fresh clone). `npm run check` is the CLI.

esbuild, pdf.js and SheetJS are build-time dependencies; all three are bundled
into the output. SheetJS comes from its own CDN tarball (the npm registry copy
is years stale). `build.js` refuses to write output with a remote reference,
an external script/stylesheet, or an inlined script that doesn't parse.

## The split

Parsing and comparison are pure modules taking plain data (`pdf-parse.js`,
`xlsx-parse.js`, `compare.js`, `report.js`); the pdf.js / SheetJS adapters and
`app.js` are thin. Keep new logic on the pure side so it can be tested with
synthetic fixtures.

## Things that will bite you

- **The PDF's text order is meaningless.** It's a "Print To PDF" that draws
  each column separately; pdftotext and copy-paste scramble the rows. Parse
  by position: rows share a baseline (Tax Type sits ~1.4pt lower — hence
  `ROW_TOLERANCE`), columns start at their heading's x (numbers start a bit
  left of it — `COLUMN_SLACK`). The store address shares baselines with the
  header fields, hence `HEADER_MAX_X`.
- **Blank cells in the PDF are data, not parse errors.** The system prints some
  lines with no description, pack or tax type. They are flagged as findings in
  `compare.js`; only *malformed* values are read problems.
- **HO sheets differ in layout.** Map columns by heading text (`HEADINGS`),
  never by position — NON FOODS has no "Variant Discontinued" column. The
  heading row isn't on a fixed row either.
- **Every HO row is classified** (item / deal / group / subtotal / section /
  note / annotation). An unrecognised row is a read problem, never silently
  dropped. "FOR" appears in product names ("KINDER JOY … FOR BOY"): a deal row
  must also have no product codes.
- **Multi-buy scope**: items with no Adv price under a deal row belong to it,
  until a priced item, a group heading or a section. Those items belong to
  the sheet's COMBO reference, not the plain one.
- **HO barcodes arrive as numbers**: leading zeros are lost (`barcodeKey`
  strips them on both sides; an 11-digit code that is a valid UPC-A with its
  zero restored is fine), and some are the barcode ÷ 100 (`1930520049.7`).
  `xlsx-parse.js` repairs the latter only when the check digit agrees, keeps
  `barcodeAsTyped`, and raises a notice; otherwise it is an error.
- **One HO row can match many system lines** (weighed-item barcodes, colour
  variants of a range) via the description fallback. Every description match
  is a "check", so a loose match can't pass as clean. The threshold is
  `DESC_THRESHOLD`.
- **COUNT ON and COMBO** references (`MANUAL_ONLY`) are in the system's
  Special Promotions, which can't be exported: their items go to the
  checklist tab. Ticks live in `localStorage` under `promotions-check.v2.marks`,
  keyed by reference|deal|barcode|article|description (not row — rows shift between HO
  issues). Bump the key if the shape changes.
- **Loud, in two levels.** Parsers return `problems` (data may be missing or
  wrong → red banner, CLI exit 2) and `notices` (unusual but read in full →
  amber banner). Anything the parser repairs, skips or ignores — a repaired
  barcode, a column it doesn't use, a hidden row, a line-number gap — must
  produce one or the other. Never drop or fix something silently.
- **One tab definition**: `tabOf()` in `report.js` decides which tab an entry
  belongs to, and every count on screen uses it, so a count always equals its
  tab. Don't count with a different filter.
- **Deal headings** are rows with a price and no product codes — by wording
  ("BUY ANY 2 FOR") or by having nothing in column A ("DAGWOOD AND 500ML COKE
  DRINK" 55). A number in column A is a PLU, so that row is a product.
- **Description matches** need one description's words to be a subset of the
  other's (`descCompatible`), so flavours ("LINDOR ORANGE" vs "MILK") never
  merge. The HO barcode of a description-matched row is still reported.
- **pdf.js runs on the main thread** via `globalThis.pdfjsWorker`, because a
  single file can't load a worker script. Node uses the legacy build; the
  browser bundle uses the modern one.
- If a parser change moves the numbers in `samples.test.mjs`, find out *why*
  in `out/result.json` before updating them.
