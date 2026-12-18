/* ==========================================================================
   shapes.js — the drawing kit every design is built from.
   --------------------------------------------------------------------------
   Each function returns an SVG fragment as a string, in panel millimetres.
   Angles are degrees, 0 = pointing up, clockwise positive (SVG rotate()).

   Colour is always an SVG fill or stroke, never a CSS background: browsers
   drop backgrounds when "Background graphics" is off in the print dialog,
   which is the default.
   ========================================================================== */

import { shade } from '../palettes.js';

export const f = n => (Math.round(n * 100) / 100).toString();

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export { esc };

/* Gradient and clip ids must be unique in the whole page: the same panel is
   drawn twice per sheet, again in the preview, and again in thumbnails. */
let uidCounter = 0;
export const uid = p => `${p}${++uidCounter}`;

const at = (x, y, ang = 0, s = 1) =>
  `translate(${f(x)} ${f(y)})` + (ang ? ` rotate(${f(ang)})` : '') + (s !== 1 ? ` scale(${f(s)})` : '');

/* ---- foliage ----------------------------------------------------------- */

/* A pointed oval leaf from its base, pointing along `ang`. */
export function leaf(x, y, ang, len, wid, fill, vein){
  const w = wid * 0.62, l = len;
  const d = `M0 0C${f(w)} ${f(-l * .25)} ${f(w)} ${f(-l * .7)} 0 ${f(-l)}C${f(-w)} ${f(-l * .7)} ${f(-w)} ${f(-l * .25)} 0 0Z`;
  const v = vein ? `<path d="M0 ${f(-l * .1)}L0 ${f(-l * .8)}" stroke="${vein}" stroke-width="${f(wid * .07)}" stroke-linecap="round" fill="none"/>` : '';
  return `<g transform="${at(x, y, ang)}"><path d="${d}" fill="${fill}"/>${v}</g>`;
}

/* A holly leaf from its stalk, pointing along `ang`: three spines a side
   and a spined tip, the edge scalloped inward between spines. The right
   half is a shade lighter, as if the leaf were folded along its midrib. */
const HOLLY_SPINES = [0.2, 0.45, 0.71];
export function hollyLeaf(x, y, ang, len, fill){
  const L = len, W = len * 0.29;
  const half = t => W * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.92)), 0.8);
  /* The right edge as quadratic segments, each [control, end], base → tip. */
  const segs = [];
  let prev = 0;
  HOLLY_SPINES.forEach((t, i) => {
    const mt = (prev + t) / 2;
    const ctrl = i === 0 ? [W * 0.5, -mt * L * 0.7] : [half(mt) * 0.62, -mt * L];
    segs.push([ctrl, [half(t) * 1.24, -(t + 0.03) * L]]);
    prev = t;
  });
  const mt = (prev + 1) / 2;
  segs.push([[half(mt) * 0.5, -mt * L], [0, -L]]);
  const pt = ([px, py], sgn) => `${f(sgn * px)} ${f(py)}`;
  const right = segs.map(([c, e]) => `Q${pt(c, 1)} ${pt(e, 1)}`).join('');
  /* The left edge is the right one mirrored and walked back down. */
  let left = '';
  for (let i = segs.length - 1; i >= 0; i--)
    left += `Q${pt(segs[i][0], -1)} ${i ? pt(segs[i - 1][1], -1) : '0 0'}`;
  const vein = shade(fill, 0.3);
  return `<g transform="${at(x, y, ang)}">` +
    `<path d="M0 ${f(L * .07)}L0 0" stroke="${shade(fill, -.2)}" stroke-width="${f(len * .045)}" stroke-linecap="round"/>` +
    `<path d="M0 0${right}${left}Z" fill="${fill}"/>` +
    `<path d="M0 0${right}Z" fill="${shade(fill, 0.13)}"/>` +
    `<path d="M0 0Q${f(-L * .02)} ${f(-L * .45)} 0 ${f(-L * .9)}" stroke="${vein}" stroke-width="${f(len * .028)}" fill="none" stroke-linecap="round"/></g>`;
}

/* A sprig of pine: a stem with needles both sides, shortening to the tip. */
export function pineSprig(x, y, ang, len, color, r){
  const n = Math.max(4, Math.round(len / 0.9));
  let d = `M0 0L0 ${f(-len)}`;
  for (let i = 1; i <= n; i++){
    const t = i / n, py = -t * len * 0.98;
    const nl = (1 - t * 0.55) * len * 0.34 * (0.85 + r() * 0.3);
    const a = (38 + r() * 14) * Math.PI / 180;
    d += `M0 ${f(py)}l${f(Math.sin(a) * nl)} ${f(-Math.cos(a) * nl)}`;
    d += `M0 ${f(py)}l${f(-Math.sin(a) * nl)} ${f(-Math.cos(a) * nl)}`;
  }
  return `<path transform="${at(x, y, ang)}" d="${d}" stroke="${color}" stroke-width="${f(Math.max(0.28, len * 0.035))}" stroke-linecap="round" fill="none"/>`;
}

export function berry(x, y, rad, color){
  return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="${color}"/>` +
         `<circle cx="${f(x - rad * .35)}" cy="${f(y - rad * .35)}" r="${f(rad * .3)}" fill="#fff" fill-opacity=".45"/>` +
         `<circle cx="${f(x + rad * .3)}" cy="${f(y + rad * .3)}" r="${f(rad * .12)}" fill="${shade(color, -0.6)}"/>`;
}

export function berryCluster(x, y, rad, color, r, n = 3){
  let s = '';
  for (let i = 0; i < n; i++){
    const a = (i / n) * Math.PI * 2 + r() * 0.6;
    s += berry(x + Math.cos(a) * rad * 0.95, y + Math.sin(a) * rad * 0.95, rad * (0.9 + r() * 0.2), color);
  }
  return s;
}

/* A holly sprig: leaves fanned out from a point, berries at the centre. */
export function hollySprig(x, y, ang, size, pal, r, leaves = 3){
  let s = '';
  const spread = leaves === 2 ? [-55, 55] : leaves === 3 ? [-70, 0, 70] : [-95, -35, 35, 95];
  spread.forEach((a, i) => {
    s += hollyLeaf(0, 0, a + r.jitter(8), size * (0.9 + r() * 0.2), pal.greens[(i + 1) % 3]);
  });
  s += berryCluster(0, 0, size * 0.105, pal.red, r, 3);
  return `<g transform="${at(x, y, ang)}">${s}</g>`;
}

/* ---- ornaments --------------------------------------------------------- */

export function bauble(x, y, rad, color, gold, label, labelFont){
  const g = uid('bg');
  const cap = `<rect x="${f(x - rad * .28)}" y="${f(y - rad * 1.12)}" width="${f(rad * .56)}" height="${f(rad * .3)}" rx="${f(rad * .06)}" fill="${gold}"/>` +
              `<circle cx="${f(x)}" cy="${f(y - rad * 1.24)}" r="${f(rad * .12)}" fill="none" stroke="${gold}" stroke-width="${f(rad * .06)}"/>`;
  const body = `<radialGradient id="${g}" cx=".36" cy=".32" r=".75"><stop offset="0" stop-color="${shade(color, .45)}"/>` +
               `<stop offset=".45" stop-color="${color}"/><stop offset="1" stop-color="${shade(color, -.45)}"/></radialGradient>` +
               `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="url(#${g})"/>` +
               `<ellipse cx="${f(x - rad * .38)}" cy="${f(y - rad * .42)}" rx="${f(rad * .22)}" ry="${f(rad * .13)}" transform="rotate(-35 ${f(x - rad * .38)} ${f(y - rad * .42)})" fill="#fff" fill-opacity=".55"/>`;
  /* A label (a year digit) is painted in pale gold with a dark edge, so it
     reads on a bauble of any colour, gold included. */
  const text = label ? `<text x="${f(x)}" y="${f(y + rad * .38)}" text-anchor="middle" font-size="${f(rad * 1.12)}" style="font-family:${labelFont};font-weight:700;paint-order:stroke" fill="${shade(gold, .82)}" stroke="${shade(color, -.55)}" stroke-width="${f(rad * .09)}" stroke-linejoin="round">${esc(label)}</text>` : '';
  return cap + body + text;
}

/* A ribbon bow tied at (x, y): two loops, two notched tails, a knot. It
   spans about ±0.95·size across, 0.55·size above and 1.1·size below. Flat
   shading in three tones of `color` gives it some depth. */
export function bow(x, y, size, color){
  const s = size, dk = shade(color, -.3), dkk = shade(color, -.42), lt = shade(color, .22);
  const P = (sgn, ...xy) => xy.map((v, i) => f(i % 2 ? v * s : sgn * v * s)).join(' ');
  const tail = sgn =>
    `<path d="M${P(sgn, .02, .06)}L${P(sgn, .52, 1.02)}L${P(sgn, .37, .93)}L${P(sgn, .28, 1.1)}L${P(sgn, -.12, .12)}Z" fill="${dk}"/>` +
    `<path d="M${P(sgn, .02, .06)}L${P(sgn, .52, 1.02)}L${P(sgn, .44, .98)}L${P(sgn, -.04, .1)}Z" fill="${color}"/>`;
  const loop = sgn =>
    `<path d="M${P(sgn, 0, -.06)}C${P(sgn, .22, -.6, .92, -.62, .93, -.14)}C${P(sgn, .94, .22, .42, .22, 0, .08)}Z" fill="${color}"/>` +
    // the inside of the loop, seen through its opening
    `<path d="M${P(sgn, .1, -.06)}C${P(sgn, .3, -.42, .74, -.46, .78, -.16)}C${P(sgn, .6, -.26, .34, -.16, .1, -.06)}Z" fill="${dkk}"/>` +
    // light catching the lower curve
    `<path d="M${P(sgn, .2, .1)}C${P(sgn, .5, .16, .8, .1, .87, -.08)}" stroke="${lt}" stroke-width="${f(s * .05)}" fill="none" stroke-linecap="round"/>`;
  const knot = `<rect x="${f(-s * .15)}" y="${f(-s * .19)}" width="${f(s * .3)}" height="${f(s * .36)}" rx="${f(s * .09)}" fill="${color}" stroke="${dk}" stroke-width="${f(s * .035)}"/>` +
               `<path d="M${f(-s * .06)} ${f(-s * .11)}Q${f(-s * .02)} ${f(s * .02)} ${f(-s * .05)} ${f(s * .1)}" stroke="${lt}" stroke-width="${f(s * .04)}" fill="none" stroke-linecap="round"/>`;
  return `<g transform="${at(x, y)}">${tail(-1)}${tail(1)}${loop(-1)}${loop(1)}${knot}</g>`;
}

export function star(x, y, ro, ri, fill, points = 5, rot = 0){
  let d = '';
  for (let i = 0; i < points * 2; i++){
    const a = (i * Math.PI / points) - Math.PI / 2 + rot * Math.PI / 180;
    const rr = i % 2 ? ri : ro;
    d += (i ? 'L' : 'M') + f(x + Math.cos(a) * rr) + ' ' + f(y + Math.sin(a) * rr);
  }
  return `<path d="${d}Z" fill="${fill}"/>`;
}

/* A four-pointed twinkle with curved sides. */
export function sparkle(x, y, rad, fill){
  const k = rad * 0.18;
  const d = `M${f(x)} ${f(y - rad)}Q${f(x + k)} ${f(y - k)} ${f(x + rad)} ${f(y)}Q${f(x + k)} ${f(y + k)} ${f(x)} ${f(y + rad)}` +
            `Q${f(x - k)} ${f(y + k)} ${f(x - rad)} ${f(y)}Q${f(x - k)} ${f(y - k)} ${f(x)} ${f(y - rad)}Z`;
  return `<path d="${d}" fill="${fill}"/>`;
}

/* A six-armed snowflake. The branch pattern comes from r, so a field of
   them is not a field of copies. */
export function snowflake(x, y, rad, color, r, width){
  const b1 = 0.35 + r() * 0.15, b2 = 0.62 + r() * 0.12;
  const l1 = 0.22 + r() * 0.12, l2 = 0.14 + r() * 0.1;
  const tipDot = r() < 0.4;
  let d = '';
  for (let k = 0; k < 6; k++){
    const a = k * Math.PI / 3;
    const ux = Math.sin(a), uy = -Math.cos(a);
    d += `M${f(x)} ${f(y)}l${f(ux * rad)} ${f(uy * rad)}`;
    for (const [bt, bl] of [[b1, l1], [b2, l2]]){
      const px = x + ux * rad * bt, py = y + uy * rad * bt;
      for (const s of [-1, 1]){
        const ba = a + s * Math.PI / 3;
        d += `M${f(px)} ${f(py)}l${f(Math.sin(ba) * rad * bl)} ${f(-Math.cos(ba) * rad * bl)}`;
      }
    }
  }
  const sw = width || Math.max(0.25, rad * 0.09);
  let s = `<path d="${d}" stroke="${color}" stroke-width="${f(sw)}" stroke-linecap="round" fill="none"/>`;
  if (tipDot) for (let k = 0; k < 6; k++){
    const a = k * Math.PI / 3;
    s += `<circle cx="${f(x + Math.sin(a) * rad)}" cy="${f(y - Math.cos(a) * rad)}" r="${f(sw * .9)}" fill="${color}"/>`;
  }
  return s;
}

export function crescent(x, y, rad, fill){
  // outer circle arc, inner offset circle arc
  const ix = rad * 0.45, ir = rad * 0.85;
  const top = [x + rad * 0.12, y - rad * 0.99];
  const bot = [x + rad * 0.12, y + rad * 0.99];
  return `<path d="M${f(top[0])} ${f(top[1])}A${f(rad)} ${f(rad)} 0 1 0 ${f(bot[0])} ${f(bot[1])}A${f(ir)} ${f(ir)} 0 1 1 ${f(top[0])} ${f(top[1])}Z" fill="${fill}" transform="translate(${f(-ix * 0.2)} 0)"/>`;
}

/* ---- garlands ----------------------------------------------------------- */

/* A pine garland along a sagging curve from (x1, y) to (x2, y). Returns the
   SVG and a function giving a point on the curve at t∈0..1, so ornaments
   can be hung from it. */
export function garland(x1, x2, y, sag, thick, pal, r){
  const pt = t => {
    const x = x1 + (x2 - x1) * t;
    return [x, y + sag * 4 * t * (1 - t)];
  };
  let s = '';
  const step = 1.3;
  const n = Math.round(Math.abs(x2 - x1) / step);
  for (let pass = 0; pass < 2; pass++){
    for (let i = 0; i <= n; i++){
      const [px, py] = pt(i / n);
      const col = pass === 0 ? pal.greens[0] : pal.greens[1 + (i % 3 === 0 ? 2 : i % 2)];
      const len = thick * (0.8 + r() * 0.45) * (pass ? 0.8 : 1);
      const a = (r() < 0.5 ? -1 : 1) * (35 + r() * 80);
      s += pineSprig(px + r.jitter(1), py + r.jitter(1), a, len, col, r);
    }
  }
  return { svg: s, pt };
}
