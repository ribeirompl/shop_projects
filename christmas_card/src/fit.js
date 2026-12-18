/* ==========================================================================
   fit.js — size every text box to the largest font that fits it.
   --------------------------------------------------------------------------
   Binary search on the font size between the box's data-min and data-max
   (pt), in quarter-point steps, always rounding down. Wrapped text's line
   breaks move as the size changes, so "fits" is re-measured at every probe.

   Measurement uses offsetWidth/offsetHeight, which ignore CSS transforms:
   a box measured in the scaled-down preview fits the same on paper.

   A box that still overflows at its minimum is marked .overflow and
   reported, so the UI can say so instead of printing clipped text.
   ========================================================================== */

export const STEP = 0.25;

/* Pure: the largest size in [min, max] (in STEP steps) for which fits()
   holds, or null if even min does not fit. fits must be monotone-ish. */
export function largestFitting(min, max, fits){
  const steps = Math.floor((max - min) / STEP);
  if (!fits(min)) return null;
  let lo = 0, hi = steps;
  while (lo < hi){
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(min + mid * STEP)) lo = mid; else hi = mid - 1;
  }
  return min + lo * STEP;
}

function fitsAt(box, inner, pt){
  box.style.fontSize = pt + 'pt';
  const slack = 0.5;
  return inner.offsetHeight <= box.clientHeight + slack &&
         inner.scrollWidth  <= box.clientWidth + slack;
}

/* Fit every .tbox under root. Returns the boxes that do not fit. */
export function fitAll(root){
  const bad = [];
  root.querySelectorAll('.tbox').forEach(box => {
    if (box.dataset.wrapBelow) box.classList.add('nowrap');
    const inner = box.firstElementChild;
    const min = +box.dataset.min, max = +box.dataset.max;
    let size = largestFitting(min, max, pt => fitsAt(box, inner, pt));
    /* Typed line breaks first; wrap only if keeping them would make the
       text too small (see wrapBelow in render.js). */
    const below = +box.dataset.wrapBelow;
    if (below && (size === null || size < below)){
      box.classList.remove('nowrap');
      const wrapped = largestFitting(min, max, pt => fitsAt(box, inner, pt));
      if (wrapped !== null && (size === null || wrapped > size)) size = wrapped;
      else box.classList.add('nowrap');
    }
    if (size === null){
      box.style.fontSize = min + 'pt';
      box.classList.add('overflow');
      bad.push(box);
    } else {
      box.style.fontSize = size + 'pt';
      box.classList.remove('overflow');
    }
  });
  return bad;
}
