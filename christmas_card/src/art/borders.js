/* ==========================================================================
   borders.js — what frames the message on the inside-right panel.
   --------------------------------------------------------------------------
   draw(ctx) → { svg, box } where box {x y w h} (panel mm) is the space left
   for the message. The message is fitted into that box, centred, so each
   border keeps its artwork to the edges and hands back as much of the
   middle as it can. Every mark stays inside SAFE.
   ========================================================================== */

import { PANEL_W as W, PANEL_H as H, SAFE } from '../geometry.js';
import { shade } from '../palettes.js';
import { flatBauble } from './motifs.js';
import { f, bow, hollyLeaf, pineSprig, berry, snowflake, star } from './shapes.js';

const CX = W / 2;
const DEG = Math.PI / 180;

/* The heading of a vector in shapes.js terms: degrees, 0 = up, clockwise. */
const heading = (dx, dy) => Math.atan2(dx, -dy) / DEG;

/* Is a #rrggbb colour so pale it vanishes on white paper? */
const pale = hex => {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255) > 215;
};

/* ---- fairy lights all the way round ------------------------------------- */

/* A glass C9 bulb in its socket, base at the origin, pointing up. 4.45 long. */
const BULB_LEN = 4.45;
function bulb(fill, socket, edge){
  const glass = 'M-.55 -1.35C-1.2 -1.95 -1.25 -3.05 -.78 -3.72C-.48 -4.15 -.18 -4.42 0 -4.45' +
                'C.18 -4.42 .48 -4.15 .78 -3.72C1.25 -3.05 1.2 -1.95 .55 -1.35Z';
  return `<circle cx="0" cy="-2.9" r="1.85" fill="${fill}" fill-opacity=".16"/>` +
    `<path d="${glass}" fill="${fill}"${edge ? ` stroke="${edge}" stroke-width=".16"` : ''}/>` +
    // flat shading, no gradient: the far side of the glass a shade darker
    `<path d="M.2 -1.4C.95 -1.9 1.05 -3 .7 -3.65C.5 -4 .25 -4.3 0 -4.45C.6 -3.6 .75 -2.4 .2 -1.4Z" fill="${shade(fill, -.3)}" fill-opacity=".6"/>` +
    `<path d="M-.45 -2.1C-.7 -2.7 -.6 -3.3 -.3 -3.7" stroke="#fff" stroke-opacity=".75" stroke-width=".3" stroke-linecap="round" fill="none"/>` +
    `<rect x="-.62" y="-1.55" width="1.24" height="1.6" rx=".22" fill="${socket}"/>` +
    `<path d="M-.62 -.95H.62M-.62 -.45H.62" stroke="${shade(socket, .25)}" stroke-width=".14"/>`;
}

function lights(ctx){
  const { pal } = ctx, r = ctx.rng('lights');
  // the wire runs round a rectangle far enough in that an outward bulb's
  // tip and glow stay inside SAFE
  const m = SAFE + 5.2;
  const x0 = m, y0 = m, x1 = W - m, y1 = H - m;
  // an even number of gaps a side, so bulbs alternate out/in all the way
  // round and every corner bulb points out
  const even = len => 2 * Math.max(2, Math.round(len / 8 / 2));
  const nx = even(x1 - x0), ny = even(y1 - y0);
  const pts = [];   // [x, y, outward normal heading, corner?]
  const side = (ax, ay, bx, by, n, nrm) => {
    for (let i = 0; i < n; i++){
      const t = i / n;
      pts.push([ax + (bx - ax) * t, ay + (by - ay) * t, i ? nrm : nrm - 45, i === 0]);
    }
  };
  side(x0, y0, x1, y0, nx, 0);       // top, left → right; corner points up-left
  side(x1, y0, x1, y1, ny, 90);      // right, top → bottom
  side(x1, y1, x0, y1, nx, 180);     // bottom, right → left
  side(x0, y1, x0, y0, ny, 270);     // left, bottom → top
  const cx = W / 2, cy = H / 2;
  // the wire sags a little toward the middle between bulbs
  let wire = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const k = (1.1 + r() * .5) / Math.hypot(cx - mx, cy - my);
    wire += `Q${f(mx + (cx - mx) * k)} ${f(my + (cy - my) * k)} ${f(b[0])} ${f(b[1])}`;
  });
  const socket = shade(pal.greens[0], -.25);
  let s = `<path d="${wire}" stroke="${socket}" stroke-width=".38" fill="none" stroke-linejoin="round"/>`;
  const c0 = r.int(0, pal.lights.length - 1);
  pts.forEach(([x, y, nrm, corner], i) => {
    const out = i % 2 === 0;
    // inward bulbs splay along the wire, so they keep clear of the message
    const tilt = corner ? r.jitter(6) : out ? r.jitter(14) : (i % 4 === 1 ? 1 : -1) * (24 + r() * 12);
    const ang = nrm + (out ? 0 : 180) + tilt;
    const k = (c0 + i + Math.floor(i / 2)) % pal.lights.length, col = pal.lights[k];   // out and in bulbs both cycle every colour
    s += `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})">` +
         (pale(col) ? bulb(shade(pal.gold, .82), socket, shade(pal.gold, -.1)) : bulb(col, socket, '')) + `</g>`;
  });
  // inward bulbs reach about m + 4.45·cos 24° + glow; the message clears them
  const inset = m + 5.2;
  return { svg: s, box: { x: inset, y: inset + 1, w: W - 2 * inset, h: H - 2 * inset - 2 } };
}

/* ---- a swagged pine garland across the top, a bough at the foot --------- */

/* Pine sprigs laid along a curve pt(t), t∈0..1, all pointing the way the
   curve runs (so two swags can meet head-on under a bow). Fuller in the
   middle of the run than at its ends. `thick` is the longest sprig. */
function bough(pt, thick, pal, r, density = 1.15){
  const [ax, ay] = pt(0), [bx, by] = pt(1);
  const n = Math.max(6, Math.round(Math.hypot(bx - ax, by - ay) / density));
  let back = '', front = '';
  for (let i = 0; i <= n; i++){
    const t = i / n;
    const [px, py] = pt(t), [qx, qy] = pt(Math.min(1, t + .01)), [ox, oy] = pt(Math.max(0, t - .01));
    const dir = heading(qx - ox, qy - oy);
    const full = .55 + .45 * Math.sin(Math.PI * t);
    for (const sgn of [-1, 1]){
      const a = dir + sgn * (28 + r() * 26);
      back += pineSprig(px + r.jitter(.4), py + r.jitter(.4), a, thick * full * (.85 + r() * .3), pal.greens[0], r);
      if (r() < .8) front += pineSprig(px + r.jitter(.5), py + r.jitter(.5), dir + sgn * (18 + r() * 30),
        thick * full * (.55 + r() * .25), pal.greens[1 + Math.floor(r() * 3)], r);
    }
  }
  return back + front;
}

function swag(ctx){
  const { pal } = ctx, r = ctx.rng('swag');
  const th = 4.2;                          // sprig length: the garland's reach either side of its line
  const top = SAFE + th + .3;              // where the swags hang from
  const xl = SAFE + th, xr = W - SAFE - th;
  const sag = 11;
  // two swags, corner → centre and centre ← corner, each a shallow U
  const swagPt = (xa, xb) => t => [xa + (xb - xa) * t, top + sag * Math.sin(Math.PI * t) * (1 - .12 * Math.sin(2 * Math.PI * t))];
  const left = swagPt(xl, CX), right = swagPt(xr, CX);
  let s = bough(left, th, pal, r) + bough(right, th, pal, r);
  // baubles hang from the low point of each swag, a bigger one under the bow
  const hang = (x, y, len, rad, col) =>
    `<path d="M${f(x)} ${f(y)}L${f(x)} ${f(y + len - rad * 1.3)}" stroke="${pal.gold}" stroke-width=".3"/>` +
    flatBauble(x, y + len, rad, col, pal.gold);
  const lowL = left(.5), lowR = right(.5);
  s += hang(lowL[0], lowL[1] + 1, 5.5, 2.9, pal.red) + hang(lowR[0], lowR[1] + 1, 5.5, 2.9, pal.red);
  s += hang(CX, top + 2, 15.5, 3.5, pal.gold === pal.red ? pal.green : pal.gold);
  // berries where the swags are caught up at the corners, a bow at the centre
  for (const x of [xl + 1, xr - 1]){
    s += hollyLeaf(x, top, x < CX ? 115 : -115, 5.2, pal.greens[1]);
    s += berry(x - .7, top - .4, 1.05, pal.red) + berry(x + .8, top + .2, 1.05, pal.red) + berry(x, top + 1.1, 1.05, pal.red);
  }
  s += bow(CX, top + .5, 4.6, pal.red);
  // a short bough at the foot: two sprays from a sprig of holly
  const by = H - SAFE - 4.6;
  const foot = (sgn) => t => [CX + sgn * (2 + 19 * t), by - 1.2 * Math.sin(Math.PI * t * .9)];
  s += bough(foot(-1), 3.4, pal, r, 1.05) + bough(foot(1), 3.4, pal, r, 1.05);
  s += hollyLeaf(CX - .8, by + .3, -62, 6, pal.greens[1]) + hollyLeaf(CX + .8, by + .3, 62, 6, pal.greens[2]);
  s += berry(CX - 1.1, by - .4, 1.15, pal.red) + berry(CX + 1.1, by - .4, 1.15, pal.red) + berry(CX, by + 1.2, 1.15, pal.red);
  const boxTop = top + 15.5 + 3.5 + 3.5;
  const boxBot = by - 6.5;
  return { svg: s, box: { x: SAFE + 3, y: boxTop, w: W - 2 * (SAFE + 3), h: boxBot - boxTop } };
}

/* ---- holly, gathered at the top and echoed at the foot ------------------ */

/* A spray of holly lying across the panel: leaves in mirrored pairs fanned
   out to either side over pine sprigs, berries clustered at the heart.
   `k` scales it (1 ≈ 44 mm across); `droop` tips the leaves down (top
   spray) or up (foot spray). */
function hollySpray(x, y, k, droop, pal, r){
  let s = '';
  for (const sgn of [-1, 1]){
    for (const [a, l, c] of [[90, 18, 0], [70, 13, 1], [112, 13, 0]]){
      s += pineSprig(x + sgn * 1.2 * k, y, sgn * (a + droop * .5 + r.jitter(5)), l * k * (.9 + r() * .2), pal.greens[c], r);
    }
  }
  // [heading, length, shade, how far out along the twig the leaf springs from]
  const pairs = [[58, 11, 2, 1.6], [146, 9.5, 0, .8], [96, 13, 1, 3.2]];
  for (const sgn of [-1, 1]) for (const [a, l, c, o] of pairs){
    s += hollyLeaf(x + sgn * o * k, y + (a > 100 ? .4 : a < 80 ? -.4 : 0) * k, sgn * (a + droop + r.jitter(5)), l * k * (.93 + r() * .14), pal.greens[c]);
  }
  const b = 1.25 * k;
  const bs = [[0, -1.05], [-1.0, -.25], [1.0, -.3], [-.55, .8], [.6, .75]];
  bs.slice(0, 4 + (r() < .5 ? 1 : 0)).forEach(([u, v]) => { s += berry(x + u * b * 1.5 + r.jitter(.2), y + v * b * 1.5, b * (.92 + r() * .16), pal.red); });
  return s;
}

function holly(ctx){
  const { pal } = ctx, r = ctx.rng('hollyb');
  const ty = SAFE + 9.8, by = H - SAFE - 7.6;
  const s = hollySpray(CX, ty, 1, 6, pal, r) + hollySpray(CX, by, .72, -6, pal, r);
  // the top spray's lowest leaves reach ~9 mm below its heart; the foot's ~6 above
  const boxTop = ty + 12, boxBot = by - 9;
  return { svg: s, box: { x: SAFE + 3, y: boxTop, w: W - 2 * (SAFE + 3), h: boxBot - boxTop } };
}

/* ---- a fine double rule, stars at the corners --------------------------- */

function classic(ctx){
  const { pal } = ctx;
  const a = SAFE + 2.6;          // outer rule; a corner star (r 2.5) centred on it stays in SAFE
  const b = a + 1.6;             // inner hairline
  const rc = 3.2;                // inner rule's concave corner radius
  const g = pal.gold, ac = pal.accent1;
  const outer = `<rect x="${f(a)}" y="${f(a)}" width="${f(W - 2 * a)}" height="${f(H - 2 * a)}" fill="none" stroke="${g}" stroke-width=".55"/>`;
  // inner rule with scooped corners, so the corner stars sit in a notch
  const x0 = b, y0 = b, x1 = W - b, y1 = H - b;
  const inner = `<path d="M${f(x0 + rc)} ${f(y0)}H${f(x1 - rc)}A${rc} ${rc} 0 0 0 ${f(x1)} ${f(y0 + rc)}V${f(y1 - rc)}` +
    `A${rc} ${rc} 0 0 0 ${f(x1 - rc)} ${f(y1)}H${f(x0 + rc)}A${rc} ${rc} 0 0 0 ${f(x0)} ${f(y1 - rc)}V${f(y0 + rc)}` +
    `A${rc} ${rc} 0 0 0 ${f(x0 + rc)} ${f(y0)}Z" fill="none" stroke="${g}" stroke-width=".25"/>`;
  let s = outer + inner;
  // corner stars on white, knocking out the rule behind them
  for (const [x, y] of [[a, a], [W - a, a], [a, H - a], [W - a, H - a]]){
    s += `<circle cx="${f(x)}" cy="${f(y)}" r="2.55" fill="#fff"/>` + star(x, y, 2.45, 1.05, g);
  }
  // a small star centred top and bottom, flanked by dots, in a gap in the rule
  for (const y of [a, H - a]){
    s += `<rect x="${f(CX - 6.2)}" y="${f(y - .6)}" width="12.4" height="1.2" fill="#fff"/>` +
         star(CX, y, 2.1, .9, ac) +
         `<circle cx="${f(CX - 4.4)}" cy="${f(y)}" r=".5" fill="${g}"/><circle cx="${f(CX + 4.4)}" cy="${f(y)}" r=".5" fill="${g}"/>`;
  }
  // and a tiny diamond centred on each long side
  for (const x of [a, W - a]){
    s += `<rect x="${f(x - 1.4)}" y="${f(H / 2 - 4)}" width="2.8" height="8" fill="#fff"/>` +
         `<path d="M${f(x)} ${f(H / 2 - 2.6)}L${f(x + .8)} ${f(H / 2)}L${f(x)} ${f(H / 2 + 2.6)}L${f(x - .8)} ${f(H / 2)}Z" fill="${g}"/>`;
  }
  const inset = b + 4.5;
  return { svg: s, box: { x: inset, y: inset + 3, w: W - 2 * inset, h: H - 2 * inset - 6 } };
}

/* ---- snowflakes drifting in a band at the top and the foot -------------- */

function snow(ctx){
  const { pal } = ctx, r = ctx.rng('snowb');
  const ice = shade(pal.night, .25), light = shade(pal.night, .55), fleck = pal.gold;
  let s = '';
  /* A band: a big flake in the middle, the rest getting smaller toward the
     edges along a gentle arc, with tiny flakes and dots tucked between.
     `dir` +1 for the top band (arc bowing down), −1 for the foot. */
  const band = (yEdge, dir) => {
    const n = 7, span = W - 2 * SAFE - 12;
    for (let i = 0; i < n; i++){
      const u = i / (n - 1) * 2 - 1;                     // −1 … 1 across
      const big = 1 - Math.abs(u);                        // 1 in the middle, 0 at the ends
      const rad = (i % 2 ? 2.3 : 3.0) + big * 2.2 + r.jitter(.25);
      const x = CX + u * span / 2 + r.jitter(1.2);
      const y = yEdge + dir * (rad + big * 3.2 + r.range(0, 1.6));
      s += snowflake(x, y, rad, i % 2 ? light : ice, r, Math.max(.3, rad * .085));
    }
    for (let i = 0; i < n - 1; i++){
      const u = (i + .5) / (n - 1) * 2 - 1;
      const x = CX + u * span / 2 + r.jitter(1.5);
      const y = yEdge + dir * r.range(1.6, 3.6 + (1 - Math.abs(u)) * 5);
      s += r() < .55 ? snowflake(x, y, r.range(1, 1.4), light, r, .22)
                     : `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r.range(.35, .55))}" fill="${fleck}"/>`;
      // a dot or two drifting below
      const dy = dir * r.range(5.5, 9.5 + (1 - Math.abs(u)) * 4);
      s += `<circle cx="${f(x + r.jitter(2))}" cy="${f(y + dy)}" r="${f(r.range(.25, .45))}" fill="${i % 2 ? fleck : light}"/>`;
    }
  };
  band(SAFE + .2, 1);
  band(H - SAFE - .2, -1);
  // the middle flake reaches ~2·5.2 + 3.2 + 1.6 from the edge; dots drift further
  const reach = 15.5;
  return { svg: s, box: { x: SAFE + 3, y: SAFE + reach + 2, w: W - 2 * (SAFE + 3), h: H - 2 * (SAFE + reach + 2) } };
}

function none(){
  return { svg: '', box: { x: SAFE + 4, y: SAFE + 6, w: W - 2 * (SAFE + 4), h: H - 2 * (SAFE + 6) } };
}

export const BORDERS = [
  { id: 'lights',  name: 'Fairy lights',       draw: lights },
  { id: 'swag',    name: 'Garland',            draw: swag },
  { id: 'holly',   name: 'Holly sprigs',       draw: holly },
  { id: 'classic', name: 'Gold double rule',   draw: classic },
  { id: 'snow',    name: 'Snowflakes',         draw: snow },
  { id: 'none',    name: 'None',               draw: none }
];

export const borderById = id => BORDERS.find(d => d.id === id) || BORDERS[0];
