/* ==========================================================================
   geometry.js — the sheet, in millimetres. The one place it is defined.
   --------------------------------------------------------------------------
   One A4 portrait sheet carries two identical cards, one above the other.
   Each card is an A5 landscape half (210 × 148.5) that folds down the middle
   into an A6 portrait card (105 × 148.5).

     page 1 — OUTSIDE                  page 2 — INSIDE
     ┌──────────┬──────────┐           ┌──────────┬──────────┐
     │   back   │  front   │  card 1   │  inside  │  inside  │
     │  cover   │  cover   │           │   left   │  right   │
     ├──────────┼──────────┤ ← cut     ├──────────┼──────────┤
     │   back   │  front   │  card 2   │  inside  │  inside  │
     │  cover   │  cover   │           │   left   │  right   │
     └──────────┴──────────┘           └──────────┴──────────┘
                ↑ fold

   Printed double-sided, flipped on the LONG edge: the back of the sheet is
   mirrored left↔right, top stays top. So inside-left lands behind the front
   cover and inside-right (the message) behind the back cover — which is
   exactly what you see when the folded card is opened.

   Everything a design draws is in panel millimetres: (0,0) is the panel's
   top-left, (PANEL_W, PANEL_H) its bottom-right.
   ========================================================================== */

export const SHEET_W = 210;
export const SHEET_H = 297;
export const CARD_H  = SHEET_H / 2;       // 148.5 — the cut line
export const PANEL_W = SHEET_W / 2;       // 105   — the fold line
export const PANEL_H = CARD_H;

/* Nothing is drawn closer than this to any panel edge. It keeps ink out of
   the strip no printer can reach (≈4–5 mm on office printers), and leaves
   a forgiving white border for a hand cut that wanders a millimetre or two
   and for the front/back misregistration every duplex printer has. */
export const SAFE = 7;

export const PANELS = ['back', 'front', 'insideLeft', 'insideRight'];

/* Which panel sits where. x is the panel's left edge on its page. */
export const PAGES = [
  { name: 'outside', panels: [{ panel: 'back',       x: 0 }, { panel: 'front',       x: PANEL_W }] },
  { name: 'inside',  panels: [{ panel: 'insideLeft', x: 0 }, { panel: 'insideRight', x: PANEL_W }] }
];

/* Both cards on a page are identical; card 2 is card 1 moved down by CARD_H. */
export const CARD_TOPS = [0, CARD_H];

/* Every panel on every page, as absolute rectangles on its sheet. */
export function sheetLayout(){
  return PAGES.map(page => ({
    name: page.name,
    panels: CARD_TOPS.flatMap(y => page.panels.map(p => ({
      panel: p.panel, x: p.x, y, w: PANEL_W, h: PANEL_H
    })))
  }));
}

/* Where a point on page 1 lands on page 2 after a long-edge flip. Used only
   by the tests, to pin the claim above that the layout is the right way
   round: the reverse of a panel at x is the panel at SHEET_W − x − w. */
export const flipLongEdge = (x, w) => SHEET_W - x - w;

/* Optional cut & fold marks: short ticks in the white border, between the
   printer's reach and every panel's SAFE box, so they never touch artwork.
   Returned as line segments in sheet mm; the same on both pages, so they
   also line up through the paper. */
export const MARK_FROM = 5;    // mm from a paper edge where a tick starts
export const MARK_TO   = 6.5;  // … and where it stops (< SAFE)

export function markSegments(){
  const segs = [];
  const tick = (x1, y1, x2, y2) => segs.push({ x1, y1, x2, y2 });
  // cut line: a tick at each side of the sheet
  tick(MARK_FROM, CARD_H, MARK_TO, CARD_H);
  tick(SHEET_W - MARK_FROM, CARD_H, SHEET_W - MARK_TO, CARD_H);
  // fold line: top and bottom of the sheet, and either side of the cut
  tick(PANEL_W, MARK_FROM, PANEL_W, MARK_TO);
  tick(PANEL_W, SHEET_H - MARK_FROM, PANEL_W, SHEET_H - MARK_TO);
  tick(PANEL_W, CARD_H - MARK_TO, PANEL_W, CARD_H - MARK_FROM);
  tick(PANEL_W, CARD_H + MARK_FROM, PANEL_W, CARD_H + MARK_TO);
  return segs;
}
