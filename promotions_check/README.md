# promotions_check

Checks that the promotions loaded in the retail management system match head
office's SPA workbook, which is the source of truth.

Open **`build/promotions-check.html`** in a browser, drop in:

- the head office workbook (`.xlsx`, e.g. *WK 48 - 49 END NOVEMBER OK FOODS 8
  PAGER FINAL SPA_WC.xlsx*), and
- every promotion exported from the system as a "Promotion Sheet" PDF.

Each PDF is paired with the sheet that names its **Promotion Reference**
(`SA26F1102WC` → *FOODS MAIN*, `SA26F1102TVWC` → *TV LINES*, …). Nothing is
uploaded anywhere; it works offline.

## Working through it

- **Pick a promotion** in the bar above the tabs (each shows how many
  findings are left), or **All**. The full cards, notices and the
  Special Promotions note are in **Overview** (click to open; it remembers).
  Read *errors* are never tucked away — they show in red at the top.
- **Mark each finding** ✓ *Fixed / handled* or ⊘ *Ignored* (checklist: ✓ *On
  system* / ✗ *Wrong*), with an optional note. Tabs show what is left
  (`6/8`); each tab has **All / To do / ✓ / ⊘** views and a progress bar.
- **Keyboard**, within the table on screen: <kbd>↑</kbd>/<kbd>↓</kbd> move the
  row cursor (<kbd>PgUp</kbd>/<kbd>PgDn</kbd>, <kbd>Home</kbd>/<kbd>End</kbd>
  jump). <kbd>Space</kbd> = ✓ and <kbd>I</kbd> (or X) = ⊘ / ✗ — these only
  ever *set* the mark, then move to the next row. <kbd>Backspace</kbd> clears
  the mark and stays on the row. <kbd>/</kbd> jumps to the filter,
  <kbd>Esc</kbd> leaves it (or closes the Marks menu). A focused button keeps
  its own Space/Enter, and on tabs with nothing to mark the arrow keys just
  scroll.
- **Filter box**: words in any order, each anywhere in the row ("white
  sugar" finds *SUGAR WHITE*); small typos in words of 4+ letters are
  forgiven ("suger", "chocalate") and the line under the tabs says when near
  matches are included. Numbers are matched exactly, never "nearly"; a
  barcode typed with spaces still matches. It waits for a pause before
  redrawing (longer while deleting); one letter only after 1.5 s.
- **Barcode groups**: the `1234567` button cycles plain → groups of 3 →
  groups of 4, for reading and typing in. Copying still gives plain digits.
- **Marks are kept in this browser.** They carry over when you load next
  week's export of the same promotion — except a ✓ *Fixed* whose finding is
  *still listed* in a different export (another print, even the same day):
  that goes back to To do, saying "marked fixed against the export printed
  …, but still in this export". A ✓ with no record of its export (made
  before this existed, or from an old file) is treated the same way.
  ⊘ *Ignored* always carries over.
- **Marks ▾**: *Save marks to a file…* / *Load marks from a file…* (to move
  them to another PC or keep them with the week's exports; loading asks
  first and says what it adds or replaces), and *Clear marks…* (the
  selected promotion's, or all — asks first, cannot be undone).
- Files can be dropped anywhere on the page; *Add / change files* in the
  top bar brings the file box back.

## What it reports

Per promotion, comparing the system's **New Price** with head office's **Adv
Unit Incl**:

| Tab | Meaning |
|---|---|
| Price differs | System price is not HO's advertised price. |
| Not in system | HO lists it; the system promotion doesn't have it — or has the product only under another barcode (that HO barcode may still ring up at full price). Includes HO items with no barcode (fresh produce, butchery) to check by hand. |
| Not on HO sheet | In the system promotion; HO doesn't list it there (including HO multi-buy items loaded as a plain promotion). |
| Promo above old price | Price agrees with HO, but is **higher** than the system's current old price — the promotion would charge customers more. Stale old price, or a wrong promotion? |
| To check | Price agrees, but something needs a look: matched by description only (barcodes differ / extra system barcode), old price 0.00, blank description / pack / tax type in the system, pack size differs, barcode failing its check digit. |
| Special Promotions checklist | Every COUNT ON and multi-buy item, grouped under its deal heading, to tick off **✓ on system / ✗ wrong** (with a note) while looking at the system's Special Promotions page. Progress bars per promotion, a count on each deal heading, and a switch to show All / To do / ✓ / ✗. Ticks are saved in this browser; the Excel download carries them, with progress on its Summary sheet. Works with just the workbook loaded. |
| All lines | Everything, matched or not — filter here. |
| Parsed – system / HO | Every line read from each file, exactly as read. For tracing a finding back to its source. |
| Read problems | **Errors** (red banner): something could not be read — the result may be incomplete or wrong. **Notices** (amber banner): read in full, but unusual — line-number gaps in a PDF, values outside the known columns, hidden rows, duplicate or malformed barcodes, repaired barcodes. |

**Download Excel** saves all tabs as one workbook.

## What it does not check automatically

- **COUNT ON** and **multi-buy (COMBO)** promotions are set up under *Special
  Promotions* in the system, which can't be exported. They go to the
  checklist, to be checked by hand on that page.
- **Tax type** is shown, never judged: what the system's 1 / 2 mean is not
  confirmed.

## For developers

```
npm install
npm test          # unit tests + an end-to-end test on the real files in samples/, if present
npm run build     # → build/promotions-check.html (commit it with the source change)
npm run check     # CLI: reads every .pdf/.xlsx in samples/, writes out/{parsed.json, result.json, report.xlsx}
```

The CLI also takes paths: `node cli.mjs <files or folders> --out <dir>`. It
exits 2 if any file could not be read cleanly (errors; notices alone exit 0).

| File | Role |
|---|---|
| `src/pdf-parse.js` | Promotion Sheet PDF → header + lines, from text positions |
| `src/pdf-read.js` | pdf.js adapter (positioned text runs) |
| `src/xlsx-parse.js` | HO workbook sheet → meta, references, classified rows |
| `src/xlsx-read.js` | SheetJS adapter (raw cell grid) |
| `src/compare.js` | pairing, matching, statuses, notes |
| `src/gtin.js` | barcode check-digit / length sanity checks |
| `src/search.js` | the filter box: word-order-free, typo-tolerant search |
| `src/report.js` | result → tables (screen and Excel share these) |
| `src/analyse.js` | files in → parsed + result; used by both `app.js` and `cli.mjs` |
| `src/app.js` | browser UI |
