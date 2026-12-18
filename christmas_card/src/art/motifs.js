/* ==========================================================================
   motifs.js — small artwork for the back cover (and, if wanted, the
   inside-left panel). Past cards put a sleigh silhouette or a ribbon here.
   draw(ctx, cx, cy, size) → SVG, centred on (cx, cy), about `size` mm wide.
   The back cover asks for ~60 mm, the inside-left for ~48 mm.

   Shading here is flat fills (a darker crescent, a pale highlight), not
   gradients: it prints the same in every browser and on every printer, and
   a gradient id has to resolve in every copy of the panel on the page.
   ========================================================================== */

import { shade } from '../palettes.js';
import { f, star, sparkle, hollyLeaf, pineSprig, berry, bow } from './shapes.js';
import { sleighTeam } from './sleigh.js';

const DEG = Math.PI / 180;

/* ---- shared pieces (borders.js uses flatBauble too) --------------------- */

/* A glass bauble without gradients: the colour, a darker crescent toward
   the lower right, a soft highlight top left, and a gold cap and loop. The
   loop's top is at y − 1.4·rad. */
export function flatBauble(x, y, rad, color, gold){
  const dk = shade(color, -.3);
  // crescent: the outer circle minus a smaller one nudged up-left (even-odd)
  const ir = rad * .8, io = rad * .16;
  const ring = `M${f(x + rad)} ${f(y)}A${f(rad)} ${f(rad)} 0 1 0 ${f(x - rad)} ${f(y)}A${f(rad)} ${f(rad)} 0 1 0 ${f(x + rad)} ${f(y)}Z` +
               `M${f(x - io + ir)} ${f(y - io)}A${f(ir)} ${f(ir)} 0 1 0 ${f(x - io - ir)} ${f(y - io)}A${f(ir)} ${f(ir)} 0 1 0 ${f(x - io + ir)} ${f(y - io)}Z`;
  return `<rect x="${f(x - rad * .27)}" y="${f(y - rad * 1.15)}" width="${f(rad * .54)}" height="${f(rad * .3)}" rx="${f(rad * .06)}" fill="${gold}"/>` +
    `<circle cx="${f(x)}" cy="${f(y - rad * 1.27)}" r="${f(rad * .12)}" fill="none" stroke="${gold}" stroke-width="${f(rad * .06)}"/>` +
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="${color}"/>` +
    `<path d="${ring}" fill="${dk}" fill-rule="evenodd" fill-opacity=".55"/>` +
    `<ellipse cx="${f(x - rad * .38)}" cy="${f(y - rad * .4)}" rx="${f(rad * .24)}" ry="${f(rad * .14)}" transform="rotate(-38 ${f(x - rad * .38)} ${f(y - rad * .4)})" fill="#fff" fill-opacity=".6"/>` +
    `<circle cx="${f(x - rad * .12)}" cy="${f(y - rad * .62)}" r="${f(rad * .05)}" fill="#fff" fill-opacity=".7"/>`;
}

/* A star with faceted points: each point split down its ridge into a
   light and a dark half, so it reads as cut metal without a gradient. */
function facetStar(x, y, ro, ri, color, points = 5, rot = 0){
  const lt = shade(color, .28), dk = shade(color, -.18);
  let s = '';
  for (let i = 0; i < points; i++){
    const a = (i * 360 / points + rot) * DEG;
    const tip = [x + Math.sin(a) * ro, y - Math.cos(a) * ro];
    const al = a - Math.PI / points, ar = a + Math.PI / points;
    const L = [x + Math.sin(al) * ri, y - Math.cos(al) * ri], R = [x + Math.sin(ar) * ri, y - Math.cos(ar) * ri];
    s += `<path d="M${f(x)} ${f(y)}L${f(L[0])} ${f(L[1])}L${f(tip[0])} ${f(tip[1])}Z" fill="${lt}"/>` +
         `<path d="M${f(x)} ${f(y)}L${f(tip[0])} ${f(tip[1])}L${f(R[0])} ${f(R[1])}Z" fill="${dk}"/>`;
  }
  // a hairline in the base colour seals the seams between facets
  return star(x, y, ro, ri, color, points, rot) + s;
}

/* An ice crystal: six arms, each with branches and a fork at the tip,
   round a hexagon. Branch lengths come from r, so each seed grows its own. */
function crystal(x, y, rad, color, r, sw){
  const b = [.32 + r() * .06, .56 + r() * .06, .78];
  const l = [.26 + r() * .1, .2 + r() * .08, .12 + r() * .05];
  let d = '';
  for (let k = 0; k < 6; k++){
    const a = k * 60 * DEG, ux = Math.sin(a), uy = -Math.cos(a);
    d += `M${f(x + ux * rad * .2)} ${f(y + uy * rad * .2)}L${f(x + ux * rad)} ${f(y + uy * rad)}`;
    b.forEach((bt, j) => {
      const px = x + ux * rad * bt, py = y + uy * rad * bt;
      for (const sg of [-1, 1]){
        const ba = a + sg * 55 * DEG;
        d += `M${f(px)} ${f(py)}l${f(Math.sin(ba) * rad * l[j])} ${f(-Math.cos(ba) * rad * l[j])}`;
      }
    });
  }
  // the hexagon at the heart
  let hex = '';
  for (let k = 0; k < 6; k++){
    const a = (k * 60 + 30) * DEG;
    hex += (k ? 'L' : 'M') + f(x + Math.sin(a) * rad * .2) + ' ' + f(y - Math.cos(a) * rad * .2);
  }
  return `<path d="${d}" stroke="${color}" stroke-width="${f(sw)}" stroke-linecap="round" fill="none"/>` +
         `<path d="${hex}Z" stroke="${color}" stroke-width="${f(sw)}" stroke-linejoin="round" fill="none"/>` +
         `<circle cx="${f(x)}" cy="${f(y)}" r="${f(sw * 1.1)}" fill="${color}"/>`;
}

/* ---- the motifs ---------------------------------------------------------- */

/* The sleigh, with a few small stars it has just flown past. */
function sleighMotif(c, x, y, s, fill){
  const r = c.rng('msleigh');
  let st = '';
  const spots = [[-.42, -.3], [-.2, -.44], [.08, -.36], [.36, .14], [-.05, .3]];
  spots.forEach(([u, v], i) => {
    st += sparkle(x + u * s + r.jitter(s * .03), y + v * s * .5 + r.jitter(s * .02), s * (i % 2 ? .016 : .024) * (.85 + r() * .3), c.pal.gold);
  });
  return st + sleighTeam(x, y, s * 1.1, fill);
}

/* A sprig of holly: two pairs of leaves and a crown of berries. */
function hollyMotif(c, x, y, s){
  const r = c.rng('mholly'), g = c.pal.greens, k = s / 60;
  const yy = y + 2 * k;
  let o = '';
  const leaves = [[-118, 19, g[0]], [118, 18, g[2]], [-52, 22, g[1]], [52, 21, g[0]], [180, 13, g[1]]];
  leaves.forEach(([a, l, col]) => { o += hollyLeaf(x, yy, a + r.jitter(5), l * k * (.95 + r() * .1), col); });
  const br = 2.2 * k;
  [[-1.1, -.9], [1.1, -.95], [0, -1.9], [-.15, .15], [1.05, .65], [-1.1, .6]].slice(0, 5 + (r() < .5 ? 1 : 0))
    .forEach(([u, v]) => { o += berry(x + u * br * 1.05, yy + v * br * 1.05 - br * .2, br * (.93 + r() * .14), c.pal.red); });
  return o;
}

/* A faceted gold star with a few twinkles round it. */
function starMotif(c, x, y, s){
  const r = c.rng('mstar');
  let o = facetStar(x, y, s * .26, s * .11, c.pal.gold);
  for (const [u, v, k] of [[-.36, -.24, 1], [.38, -.18, .7], [.3, .3, .85], [-.3, .3, .6]]){
    o += sparkle(x + u * s + r.jitter(s * .02), y + v * s + r.jitter(s * .02), s * .045 * k, c.pal.gold);
  }
  return o;
}

/* A single ice crystal, in the palette's night colour. */
function flakeMotif(c, x, y, s){
  const r = c.rng('mflake');
  const ice = shade(c.pal.night, .15);
  return crystal(x, y, s * .3, ice, r, s * .016) +
    crystal(x + s * .36, y - s * .3, s * .06, shade(c.pal.night, .45), r, s * .008) +
    crystal(x - s * .34, y + s * .32, s * .05, shade(c.pal.night, .45), r, s * .008);
}

/* A bauble hanging on a ribbon from a bow, with holly at the knot. */
function baubleMotif(c, x, y, s){
  const r = c.rng('mbauble'), k = s / 60, pal = c.pal;
  const rad = 13 * k, by = y + 8 * k;          // bauble centre: the whole thing centres on y
  const top = by - rad * 1.4 - 14 * k;         // where the ribbon is tied
  const rib = pal.red;
  let o = `<path d="M${f(x)} ${f(top)}L${f(x)} ${f(by - rad * 1.3)}" stroke="${pal.gold}" stroke-width="${f(.45 * k)}"/>`;
  o += hollyLeaf(x - 1 * k, top + 1 * k, -112, 11 * k, pal.greens[0]) + hollyLeaf(x + 1 * k, top + 1 * k, 108, 10.5 * k, pal.greens[2]);
  o += pineSprig(x - 1.5 * k, top, -78, 9 * k, pal.greens[1], r) + pineSprig(x + 1.5 * k, top, 80, 9 * k, pal.greens[0], r);
  o += bow(x, top, 6 * k, rib);
  // the bauble, with a gold band round its middle
  const col = pal.red === rib ? shade(pal.red, -.05) : pal.red;
  o += flatBauble(x, by, rad, col, pal.gold);
  const bw = rad * .98;
  o += `<path d="M${f(x - bw)} ${f(by - rad * .1)}Q${f(x)} ${f(by + rad * .18)} ${f(x + bw)} ${f(by - rad * .1)}" stroke="${pal.gold}" stroke-width="${f(rad * .1)}" fill="none"/>` +
       `<path d="M${f(x - bw * .99)} ${f(by + rad * .12)}Q${f(x)} ${f(by + rad * .4)} ${f(x + bw * .99)} ${f(by + rad * .12)}" stroke="${pal.gold}" stroke-width="${f(rad * .035)}" fill="none"/>`;
  for (let i = -2; i <= 2; i++){
    const u = i / 2.6;
    o += `<circle cx="${f(x + u * bw)}" cy="${f(by - rad * .1 + rad * .28 * (1 - u * u) * .5 + rad * .02)}" r="${f(rad * .045)}" fill="${shade(pal.gold, .5)}"/>`;
  }
  return o;
}

/* A wreath of pine with holly berries, tied with a bow at the foot. */
function wreathMotif(c, x, y, s){
  const r = c.rng('mwreath'), k = s / 60, pal = c.pal;
  const R = 19 * k, th = 7 * k;
  let back = '', front = '', bits = '';
  const n = 46;
  for (let i = 0; i < n; i++){
    const a = i / n * 360, ar = a * DEG;
    const px = x + Math.sin(ar) * R, py = y - Math.cos(ar) * R;
    // sprigs follow the ring clockwise, splayed in and out
    for (const sg of [-1, 1]){
      back += pineSprig(px, py, a + 90 + sg * (30 + r() * 22), th * (.9 + r() * .25), pal.greens[0], r);
      if (r() < .75) front += pineSprig(px + r.jitter(.6 * k), py + r.jitter(.6 * k), a + 90 + sg * (20 + r() * 30), th * (.6 + r() * .2), pal.greens[1 + Math.floor(r() * 3)], r);
    }
  }
  // clusters of berries and a few holly leaves round the ring
  for (let j = 0; j < 5; j++){
    const a = (j / 5 * 360 + 36 + r.jitter(6)) * DEG;
    const px = x + Math.sin(a) * R, py = y - Math.cos(a) * R;
    bits += hollyLeaf(px, py, a / DEG + 60, 7 * k, pal.greens[2]) + hollyLeaf(px, py, a / DEG + 130, 6.5 * k, pal.greens[1]);
    for (const [u, v] of [[-.8, -.3], [.8, -.2], [0, .7]]) bits += berry(px + u * 1.5 * k, py + v * 1.5 * k, 1.25 * k, pal.red);
  }
  return back + front + bits + bow(x, y + R + 1 * k, 7.5 * k, pal.red);
}

export const MOTIFS = [
  { id: 'none',    name: 'Nothing',           draw: () => '' },
  { id: 'sleigh',  name: 'Sleigh silhouette', draw: (c, x, y, s) => sleighMotif(c, x, y, s, shade(c.pal.night, -.35)) },
  { id: 'sleighc', name: 'Sleigh in colour',  draw: (c, x, y, s) => sleighMotif(c, x, y, s, c.pal.red) },
  { id: 'holly',   name: 'Holly sprig',       draw: hollyMotif },
  { id: 'star',    name: 'Gold star',         draw: starMotif },
  { id: 'flake',   name: 'Snowflake',         draw: flakeMotif },
  { id: 'bauble',  name: 'Single bauble',     draw: baubleMotif },
  { id: 'wreath',  name: 'Wreath',            draw: wreathMotif }
];

export const motifById = id => MOTIFS.find(m => m.id === id) || MOTIFS[0];
