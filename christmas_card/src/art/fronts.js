/* ==========================================================================
   fronts.js — the front-cover designs.
   --------------------------------------------------------------------------
   Each design is draw(ctx) → { svg, texts }:

     svg     SVG fragment in panel mm (0…PANEL_W × 0…PANEL_H), kept inside
             the SAFE box
     texts   boxes the page lays text into, in panel mm. fit.js shrinks the
             text until it fits its box; designs never fix a font size.

   ctx = { pal, rng(salt), headline, subline, year, showYear, headFont }
   Text box fields: x y w h, text, font ('head' | 'body'), color, maxPt,
   minPt, wrap (false = single line), html (already-escaped markup).
   ========================================================================== */

import { PANEL_W as W, PANEL_H as H, SAFE } from '../geometry.js';
import { shade } from '../palettes.js';
import {
  f, uid, leaf, hollyLeaf, pineSprig, berry, berryCluster, hollySprig, bauble, bow, star,
  sparkle, snowflake, crescent, garland, esc
} from './shapes.js';
import { sleighTeam } from './sleigh.js';

const CX = W / 2;

/* Blend two #rrggbb colours, t = 0 → a, 1 → b. */
function mix(a, b, t){
  const ca = parseInt(a.slice(1), 16), cb = parseInt(b.slice(1), 16);
  return '#' + [16, 8, 0].map(sh => Math.round(((ca >> sh) & 255) * (1 - t) + ((cb >> sh) & 255) * t)
    .toString(16).padStart(2, '0')).join('');
}

/* A greeting as markup in which a line may break between words but never
   inside one: the page lets long words break, and fit.js would rather
   print "GREETIN / GS" large than "GREETINGS" a size smaller. */
const unbroken = text => text.split(/\r?\n/).map(line =>
  line.split(/(\s+)/).map(w => /^\s*$/.test(w) ? w : `<span style="white-space:nowrap">${esc(w)}</span>`).join('')).join('<br>');

/* The headline and the optional line under it, stacked in a band. A short
   subline stays on one line: "and a Happy New / Year" reads badly. */
function greeting(ctx, y, h, opts = {}){
  const x = opts.x ?? SAFE + 2, w = opts.w ?? W - 2 * (SAFE + 2);
  const sub = ctx.subline.trim();
  const hh = sub ? h * 0.7 : h;
  const texts = [{
    x, y, w, h: hh, text: ctx.headline, html: unbroken(ctx.headline), font: 'head',
    color: opts.color || ctx.pal.accent1, maxPt: opts.maxPt || 44, minPt: 10, wrap: true
  }];
  if (sub) texts.push({
    x, y: y + hh, w, h: h - hh, text: sub, html: unbroken(sub), font: 'head',
    color: opts.subColor || ctx.pal.accent2, maxPt: 22, minPt: 8, wrap: sub.length > 28
  });
  return texts;
}

/* ---- wreath ------------------------------------------------------------ */

/* Directions for shapes.js (0 = up, clockwise) at a point θ round a ring. */
const deg = rad => rad * 180 / Math.PI;
const outward = th => deg(th) + 90;
const along = th => deg(th) + 180;          // clockwise along the ring

function wreath(ctx){
  const { pal } = ctx, r = ctx.rng('wreath');
  const cx = CX, cy = ctx.subline.trim() ? 60 : 68, R = 30.5;   // no subline: centre the wreath
  const at = (th, rr) => [cx + Math.cos(th) * rr, cy + Math.sin(th) * rr];
  let s = '';
  /* The foliage is laid in rings that all follow the circle clockwise, so
     the outline stays round: a bed of pine, then three rows of leaves —
     outer tilted out, inner tilted in, the middle row on top. */
  const n = 38;
  for (let i = 0; i < n; i++){
    const th = (i / n) * Math.PI * 2 + r.jitter(.04);
    for (const side of [-1, 1]){
      const [x, y] = at(th, R + side * 3.6 + r.jitter(.6));
      s += pineSprig(x, y, along(th) + side * (32 + r.jitter(6)), 10.5 + r() * 2, pal.greens[side < 0 ? 1 : 0], r);
    }
  }
  const rows = [
    { off:  4.6, tilt:  30, n: 33, col: () => pal.greens[0] },
    { off: -4.6, tilt: -30, n: 29, col: () => pal.greens[r() < .5 ? 1 : 2] },
    { off:  0,   tilt:   0, n: 31, col: () => pal.greens[r.int(1, 3)] }
  ];
  rows.forEach((row, k) => {
    for (let i = 0; i < row.n; i++){
      const th = ((i + k * .33) / row.n) * Math.PI * 2 + r.jitter(.05);
      const [x, y] = at(th, R + row.off + r.jitter(.8));
      const tilt = row.tilt || (i % 2 ? 14 : -14);
      const col = row.col();
      s += leaf(x, y, along(th) + tilt + r.jitter(7), 9.4 + r() * 1.6, 3.8 + r() * .5, col, shade(col, -.28));
    }
  });
  /* Decorations at even spacing round the ring, clear of the bow: berry
     clusters alternating with gold baubles, and two little holly sprigs. */
  const slots = 8, gap = .62;                       // radians left free each side of the bow
  const start = Math.PI / 2 + gap, span = Math.PI * 2 - 2 * gap;
  const first = r() < .5 ? 0 : 1;
  let deco = '';
  for (let i = 0; i < slots; i++){
    const th = start + span * i / (slots - 1) + r.jitter(.05);
    const out = r.jitter(2.2);
    if ((i + first) % 2){
      const [x, y] = at(th, R + out);
      deco += bauble(x, y + 1.2, 3.5, pal.gold, shade(pal.gold, -.2));
    } else {
      const [x, y] = at(th, R + out * .5);
      deco += hollyLeaf(x, y, outward(th) - 55, 7.5, pal.greens[2]) + hollyLeaf(x, y, outward(th) + 55, 7.5, pal.greens[3]);
      deco += berryCluster(x, y, 1.55, pal.red, r, 3);
    }
  }
  s += deco + bow(cx, cy + R + 1.5, 13, pal.red);
  /* The headline sits inside the ring, the subline under the bow. */
  const inner = R - 10;
  return {
    svg: s,
    texts: [
      { x: cx - inner * .9, y: cy - inner * .62, w: inner * 1.8, h: inner * 1.24, text: ctx.headline, html: unbroken(ctx.headline), font: 'head',
        color: pal.accent1, maxPt: 34, minPt: 8, wrap: true },
      ...(ctx.subline.trim() ? [{ x: SAFE + 5, y: 113, w: W - 2 * (SAFE + 5), h: 19, text: ctx.subline.trim(), html: unbroken(ctx.subline.trim()),
        font: 'head', color: pal.accent2, maxPt: 20, minPt: 8, wrap: true }] : [])
    ]
  };
}

/* ---- baubles on a garland --------------------------------------------- */

/* Bauble drops (mm below the garland), as a few hand-picked rhythms: a
   random drop per bauble too often lines two up or bunches them. */
const DROPS = [[14, 28, 16, 30], [28, 14, 30, 17], [18, 31, 14, 26], [30, 17, 27, 13]];

function baubles(ctx){
  const { pal } = ctx, r = ctx.rng('baubles');
  const digits = ctx.showYear ? String(ctx.year).split('') : [];
  const count = 4;
  /* The garland's needles reach ~9 mm past its line: inset it that much. */
  const gx0 = SAFE + 8.5, gx1 = W - SAFE - 8.5, gy = SAFE + 9;
  const g = garland(gx0, gx1, gy, 6, 6, pal, r);
  const cols = [pal.red, pal.green, pal.gold, pal.red];
  const drops = r.pick(DROPS);
  let strings = '', balls = '';
  for (let i = 0; i < count; i++){
    const t = .1 + .8 * i / (count - 1) + r.jitter(.01);
    const [hx, hy] = g.pt(t);
    const rad = 8.6 + r.jitter(.3);
    const by = hy + drops[i] + 3 + r.jitter(1.5) + rad;
    strings += `<path d="M${f(hx)} ${f(hy)}L${f(hx)} ${f(by - rad * 1.3)}" stroke="${pal.gold}" stroke-width=".35"/>`;
    balls += bauble(hx, by, rad, cols[i], pal.gold, digits[i], `'${ctx.headFont}', serif`);
  }
  /* a bow tying each end of the garland */
  const bows = bow(gx0 + 1, gy + 1, 6.5, pal.red) + bow(gx1 - 1, gy + 1, 6.5, pal.red);
  return { svg: strings + g.svg + bows + balls, texts: greeting(ctx, 84, 48) };
}

/* ---- tree -------------------------------------------------------------- */

/* A wrapped present standing on its base at (x, y). */
function present(x, y, w, h, box, ribbon){
  const rw = Math.max(1, w * .16);
  return `<rect x="${f(x - w / 2)}" y="${f(y - h)}" width="${f(w)}" height="${f(h)}" rx=".4" fill="${box}"/>` +
    `<rect x="${f(x - w / 2)}" y="${f(y - h)}" width="${f(w)}" height="${f(h * .22)}" fill="${shade(box, -.18)}"/>` +
    `<rect x="${f(x - rw / 2)}" y="${f(y - h)}" width="${f(rw)}" height="${f(h)}" fill="${ribbon}"/>` +
    bow(x, y - h + .3, w * .3, ribbon);
}

function tree(ctx){
  const { pal } = ctx, r = ctx.rng('tree');
  const cx = CX, ground = 97;
  /* Four tiers, top to bottom: apex y, bottom y, half-width at the bottom.
     Each tier overhangs the top of the one below it. */
  const tiers = [[22, 42, 12.5], [33, 57, 19], [45, 73, 26], [58, 90, 33]];
  let s = '';
  /* a few faint snowflakes in the air either side */
  const air = [[18, 30], [86, 24], [24, 55], [84, 50], [15, 78], [91, 76], [33, 18], [72, 36]];
  air.forEach(([x, y]) => {
    s += snowflake(x + r.jitter(3), y + r.jitter(3), r.range(1.6, 2.6), shade(pal.snow, -.18), r, .32);
  });
  // snow on the ground, trunk, presents
  s += `<ellipse cx="${f(cx)}" cy="${f(ground)}" rx="40" ry="3.6" fill="${pal.snow}"/>`;
  s += `<rect x="${f(cx - 3.2)}" y="86" width="6.4" height="${f(ground - 86)}" fill="${mix(shade(pal.gold, -.5), shade(pal.red, -.55), .35)}"/>`;
  const giftsLeft = r() < .5;
  s += present(cx + (giftsLeft ? -14 : 14), ground + .8, 10, 8, pal.red, pal.gold);
  s += present(cx + (giftsLeft ? 13 : -13), ground + .8, 8, 6, pal.gold, pal.red);
  // tiers from the bottom up, so each one overlaps the one below
  for (let k = tiers.length - 1; k >= 0; k--){
    const [a, b, hw] = tiers[k];
    /* The scalloped hem, left to right, as quadratic segments. The tier is
       drawn whole in shadow, then its left half again in the lit green. */
    const scal = 3 + k, bulge = 2.6, hem = [];
    for (let j = 0; j < scal; j++){
      const xa = cx - hw + 2 * hw * j / scal, xb = cx - hw + 2 * hw * (j + 1) / scal;
      hem.push([xa, (xa + xb) / 2, xb]);
    }
    const whole = `M${f(cx)} ${f(a)}L${f(cx - hw)} ${f(b)}` +
      hem.map(([, xm, xb]) => `Q${f(xm)} ${f(b + bulge)} ${f(xb)} ${f(b)}`).join('') + 'Z';
    let lit = `M${f(cx)} ${f(a)}L${f(cx - hw)} ${f(b)}`;
    for (const [xa, xm, xb] of hem){
      if (xb <= cx + .01){ lit += `Q${f(xm)} ${f(b + bulge)} ${f(xb)} ${f(b)}`; continue; }
      if (xa < cx) lit += `Q${f((xa + xm) / 2)} ${f(b + bulge / 2)} ${f(cx)} ${f(b + bulge / 2)}`;  // first half of the scallop astride the middle
      break;
    }
    s += `<path d="${whole}" fill="${pal.greens[0]}"/><path d="${lit}Z" fill="${pal.greens[1]}"/>`;
    // a bead garland draped across the tier, high on one side
    const edge = y => hw * (y - a) / (b - a) - .8;
    const hiLeft = k % 2 === 0;
    const yl = a + (b - a) * (hiLeft ? .42 : .6), yr = a + (b - a) * (hiLeft ? .6 : .42);
    const xl = cx - edge(yl), xr = cx + edge(yr);
    s += `<path d="M${f(xl)} ${f(yl)}Q${f(cx)} ${f((yl + yr) / 2 + 4)} ${f(xr)} ${f(yr)}" stroke="${shade(pal.gold, .15)}" stroke-width=".85" fill="none" stroke-dasharray="0 1.3" stroke-linecap="round"/>`;
    // baubles along the bottom of the tier
    const n = k + 2, oy = b - 3.4;
    const span = hw * (oy - a) / (b - a) - 3;
    for (let i = 0; i < n; i++){
      const tx = cx - span + 2 * span * (n === 1 ? .5 : i / (n - 1)) + r.jitter(.8);
      s += bauble(tx, oy + r.jitter(.6), 2 + r() * .35, (i + k) % 2 ? pal.gold : pal.red, pal.gold);
    }
  }
  s += star(cx, 18.5, 6.4, 2.7, pal.gold) + star(cx, 18.5, 3.4, 1.45, shade(pal.gold, .45));
  return { svg: s, texts: greeting(ctx, 105, 33) };
}

/* ---- typographic -------------------------------------------------------- */

/* The headline a word per line, each as large as its line allows, then a
   small rule, the subline and the year. A sprig of holly heads the stack. */
function typographic(ctx){
  const { pal } = ctx, r = ctx.rng('type');
  const words = ctx.headline.includes('\n') ? ctx.headline.split('\n') : ctx.headline.trim().split(/\s+/);
  const lines = words.filter(Boolean).map(t => ({ text: t, weight: 1, maxPt: 120 }));
  const after = [];
  if (ctx.subline.trim()) after.push(...ctx.subline.trim().split('\n').map(t => ({ text: t, weight: .5, maxPt: 30, sub: true })));
  if (ctx.showYear) after.push({ text: String(ctx.year), weight: .95, maxPt: 66, year: true });
  const rule = after.length ? 9 : 0;                 // room for the divider
  const top = SAFE + 14, bottom = H - SAFE - 2;
  const total = [...lines, ...after].reduce((a, l) => a + l.weight, 0);
  /* a line is never taller than ~34 mm, and the stack is centred */
  const unit = Math.min((bottom - top - rule) / total, 34);
  let y = top + ((bottom - top) - unit * total - rule) / 2, ruleY = 0;
  const box = (l, color) => {
    const h = unit * l.weight;
    const b = { x: SAFE + 3, y, w: W - 2 * (SAFE + 3), h, text: l.text, font: 'head',
      color, maxPt: l.maxPt, minPt: 8, wrap: false };
    y += h;
    return b;
  };
  const texts = lines.map((l, i) => box(l, i % 2 ? pal.accent2 : pal.accent1));
  if (after.length){ ruleY = y + rule / 2; y += rule; }
  after.forEach(l => texts.push(box(l, l.year ? shade(pal.gold, -.12) : pal.accent2)));
  let s = hollySprig(CX, SAFE + 8.5, 0, 7.5, pal, r, 3);
  if (after.length){
    const half = 22, gap = 4.5;
    s += `<path d="M${f(CX - half)} ${f(ruleY)}H${f(CX - gap)}M${f(CX + gap)} ${f(ruleY)}H${f(CX + half)}" stroke="${pal.gold}" stroke-width=".4" stroke-linecap="round"/>`;
    s += sparkle(CX, ruleY, 2.6, pal.gold) + sparkle(CX - half - 2.2, ruleY, 1, pal.gold) + sparkle(CX + half + 2.2, ruleY, 1, pal.gold);
  }
  return { svg: s, texts };
}

/* ---- night scene -------------------------------------------------------- */

function night(ctx){
  const { pal } = ctx, r = ctx.rng('night');
  const x0 = SAFE + 3, x1 = W - SAFE - 3, y0 = SAFE + 3, y1 = 100;
  const w = x1 - x0, rad = w / 2;
  const clip = uid('nc');
  const win = `M${f(x0)} ${f(y1)}L${f(x0)} ${f(y0 + rad)}A${f(rad)} ${f(rad)} 0 0 1 ${f(x1)} ${f(y0 + rad)}L${f(x1)} ${f(y1)}Z`;
  let inner = `<rect x="${f(x0)}" y="${f(y0)}" width="${f(w)}" height="${f(y1 - y0)}" fill="${pal.night}"/>`;
  for (let i = 0; i < 55; i++){
    const x = r.range(x0, x1), y = r.range(y0, y1 - 25);
    inner += r() < .2 ? sparkle(x, y, r.range(.9, 1.8), '#fff') : `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r.range(.15, .45))}" fill="#fff" fill-opacity="${f(r.range(.5, 1))}"/>`;
  }
  inner += crescent(x1 - 22, y0 + 26, 8, shade(pal.gold, .55));
  inner += sleighTeam(CX - 2, y0 + 46, 62, shade(pal.gold, .55));
  // snowy hills with a few dark firs
  inner += `<path d="M${f(x0)} ${f(y1 - 16)}Q${f(x0 + w * .3)} ${f(y1 - 26)} ${f(x0 + w * .62)} ${f(y1 - 14)}T${f(x1)} ${f(y1 - 18)}L${f(x1)} ${f(y1)}L${f(x0)} ${f(y1)}Z" fill="${shade(pal.snow, -.12)}"/>`;
  for (let i = 0; i < 6; i++){
    const tx = x0 + 6 + i * (w - 12) / 5 + r.jitter(3), th = r.range(7, 13);
    const ty = y1 - 9 - r.range(0, 5);
    inner += `<path d="M${f(tx)} ${f(ty - th)}L${f(tx + th * .32)} ${f(ty)}L${f(tx - th * .32)} ${f(ty)}Z" fill="${shade(pal.night, -.35)}"/>`;
  }
  inner += `<path d="M${f(x0)} ${f(y1 - 8)}Q${f(x0 + w * .45)} ${f(y1 - 15)} ${f(x1)} ${f(y1 - 6)}L${f(x1)} ${f(y1)}L${f(x0)} ${f(y1)}Z" fill="${pal.snow}"/>`;
  const s = `<clipPath id="${clip}"><path d="${win}"/></clipPath><g clip-path="url(#${clip})">${inner}</g>` +
            `<path d="${win}" fill="none" stroke="${pal.gold}" stroke-width=".8"/>`;
  return { svg: s, texts: greeting(ctx, 104, 34) };
}

/* ---- holly corners ------------------------------------------------------ */

/* A fir bough: a stem with short sprigs off both sides, shortening to the
   tip. Finer than one long pineSprig, whose needles thicken with length. */
function bough(x, y, ang, len, col, r){
  const rad = ang * Math.PI / 180, ux = Math.sin(rad), uy = -Math.cos(rad);
  let g = `<path d="M${f(x)} ${f(y)}l${f(ux * len)} ${f(uy * len)}" stroke="${col}" stroke-width=".45" stroke-linecap="round"/>`;
  const n = Math.max(3, Math.round(len / 2.4));
  for (let i = 1; i <= n; i++){
    const t = i / n, px = x + ux * len * t * .92, py = y + uy * len * t * .92;
    const side = i % 2 ? 1 : -1, sl = (9 - 4.5 * t) * (.9 + r() * .2);
    g += pineSprig(px, py, ang + side * (38 + r.jitter(6)), sl, col, r);
  }
  return g + pineSprig(x + ux * len * .9, y + uy * len * .9, ang, 6.5, col, r);
}

/* A corner spray drawn for the top-left corner of the SAFE box, with (0,0)
   at that corner: fir reaching along both edges and across, holly leaves
   over it, berries where they meet. The other corner is this, rotated. */
function cornerSpray(pal, r){
  const ox = 6.5, oy = 6.5;
  let g = '';
  [[104, 30], [128, 20], [150, 20], [166, 30]].forEach(([a, l]) =>
    g += bough(ox, oy, a + r.jitter(3), l * (.92 + r() * .14), pal.greens[0], r));
  [[116, 22], [139, 25], [158, 21]].forEach(([a, l]) =>
    g += bough(ox, oy, a + r.jitter(3), l * (.92 + r() * .14), pal.greens[3], r));
  /* three holly leaves fanned wide, so each reads as a leaf, not a clump */
  [[106, 18, 1], [137, 20, 2], [166, 18, 1]].forEach(([a, l, c]) => {
    const rad = a * Math.PI / 180;
    g += hollyLeaf(ox + 2 + Math.sin(rad) * 2.5, oy + 2 - Math.cos(rad) * 2.5, a + r.jitter(4), l * (.94 + r() * .12), pal.greens[c]);
  });
  g += berryCluster(ox + 4.2, oy + 4.2, 2.1, pal.red, r, 4) + berry(ox + 4.2, oy + 4.2, 1.9, pal.red);
  return g;
}

function holly(ctx){
  const { pal } = ctx, r = ctx.rng('holly');
  const s = `<g transform="translate(${SAFE} ${SAFE})">${cornerSpray(pal, r)}</g>` +
            `<g transform="translate(${W - SAFE} ${H - SAFE}) rotate(180) scale(.82)">${cornerSpray(pal, r)}</g>`;
  return { svg: s, texts: greeting(ctx, 46, 56) };
}

/* ---- snowfall ---------------------------------------------------------- */

/* One large snowflake, then a fall of smaller ones in tints of the same
   colour, kept clear of the greeting and of each other. */
function snowfall(ctx){
  const { pal } = ctx, r = ctx.rng('snow');
  const band = [68, 114];                                    // the greeting
  const hero = [CX, 37, 15.5];
  const flakes = [];
  const clear = (x, y, rad, gap) =>
    !(y + rad + 2.5 > band[0] && y - rad - 2.5 < band[1]) &&
    Math.hypot(hero[0] - x, hero[1] - y) > hero[2] + rad + 4 &&
    flakes.every(([fx, fy, fr]) => Math.hypot(fx - x, fy - y) > fr + rad + gap);
  /* mid-size flakes first so they spread out, then the small ones fill in */
  const place = (n, lo, hi, gap) => {
    for (let tries = 0, k = 0; k < n && tries < 800; tries++){
      const rad = r.range(lo, hi);
      const x = r.range(SAFE + rad + .5, W - SAFE - rad - .5), y = r.range(SAFE + rad + .5, H - SAFE - rad - .5);
      if (clear(x, y, rad, gap)){ flakes.push([x, y, rad]); k++; }
    }
  };
  place(7, 3.6, 5.6, 6);
  place(16, 1.3, 2.6, 3.5);
  const tints = [pal.accent2, shade(pal.accent2, .3), shade(pal.accent2, .55)];
  /* the large flake is two: a fine one turned 30° inside the main one */
  const [hx, hy, hr] = hero;
  let s = `<g transform="rotate(30 ${f(hx)} ${f(hy)})">${snowflake(hx, hy, hr * .5, tints[2], r, .5)}</g>` +
          snowflake(hx, hy, hr, pal.accent2, r, .95) +
          `<circle cx="${f(hx)}" cy="${f(hy)}" r="1.6" fill="none" stroke="${pal.accent2}" stroke-width=".6"/>`;
  flakes.forEach(([x, y, rad]) => {
    const tint = tints[rad > 3.5 ? r.int(0, 1) : r.int(0, 2)];
    s += snowflake(x, y, rad, tint, r, Math.max(.28, rad * .085));
  });
  return { svg: s, texts: greeting(ctx, band[0] + 1, band[1] - band[0] - 2) };
}

/* ---- gift ribbon -------------------------------------------------------- */

/* The card as a wrapped present: a satin ribbon each way across the SAFE
   box, tied in a bow with a sprig tucked behind it. The seed sets which
   side the ribbon runs down; the greeting takes the wider side. */
function gift(ctx){
  const { pal } = ctx, r = ctx.rng('gift');
  const vx = 29, hy = 40, bw = 8;
  const x0 = SAFE, x1 = W - SAFE, y0 = SAFE, y1 = H - SAFE;
  const g1 = uid('rv'), g2 = uid('rh');
  const lt = shade(pal.red, .2), dk = shade(pal.red, -.25);
  const grad = (id, v) => `<linearGradient id="${id}" x1="0" x2="${v ? 0 : 1}" y1="0" y2="${v ? 1 : 0}">` +
    `<stop offset="0" stop-color="${dk}"/><stop offset=".45" stop-color="${lt}"/><stop offset=".55" stop-color="${lt}"/><stop offset="1" stop-color="${dk}"/></linearGradient>`;
  let s = grad(g1, false) + grad(g2, true);
  // the two bands, each with a pair of fine satin lines
  const line = (xa, ya, xb, yb) => `<path d="M${f(xa)} ${f(ya)}L${f(xb)} ${f(yb)}" stroke="${shade(pal.red, .45)}" stroke-width=".22" opacity=".8"/>`;
  s += `<rect x="${f(vx - bw / 2)}" y="${f(y0)}" width="${f(bw)}" height="${f(y1 - y0)}" fill="url(#${g1})"/>`;
  s += line(vx - bw * .34, y0, vx - bw * .34, y1) + line(vx + bw * .34, y0, vx + bw * .34, y1);
  s += `<rect x="${f(x0)}" y="${f(hy - bw / 2)}" width="${f(x1 - x0)}" height="${f(bw)}" fill="url(#${g2})"/>`;
  s += line(x0, hy - bw * .34, x1, hy - bw * .34) + line(x0, hy + bw * .34, x1, hy + bw * .34);
  // a sprig of fir and holly tucked behind the bow, reaching into the space above the ribbon
  s += bough(vx + 3, hy - 2, 64 + r.jitter(4), 34, pal.greens[0], r) + bough(vx + 2, hy - 3, 34 + r.jitter(4), 27, pal.greens[3], r);
  s += hollyLeaf(vx + 7, hy - 5, 22 + r.jitter(4), 17, pal.greens[1]) + hollyLeaf(vx + 9, hy - 4, 60 + r.jitter(4), 15, pal.greens[2]);
  s += berryCluster(vx + 10, hy - 7, 2, pal.red, r, 3);
  s += bow(vx, hy, 18, pal.red);
  const flip = r() < .5;
  const art = flip ? `<g transform="translate(${W} 0) scale(-1 1)">${s}</g>` : s;
  const tx0 = vx + bw / 2 + 4, tw = x1 - 2 - tx0;
  return { svg: art, texts: greeting(ctx, 64, 62, { x: flip ? W - tx0 - tw : tx0, w: tw }) };
}

export const FRONTS = [
  { id: 'wreath',  name: 'Wreath',              draw: wreath },
  { id: 'baubles', name: 'Baubles',             draw: baubles, usesYear: true },
  { id: 'tree',    name: 'Christmas tree',      draw: tree },
  { id: 'type',    name: 'Big lettering',       draw: typographic, usesYear: true },
  { id: 'night',   name: 'Night sleigh ride',   draw: night },
  { id: 'holly',   name: 'Holly & pine corners', draw: holly },
  { id: 'snow',    name: 'Snowflakes',          draw: snowfall },
  { id: 'gift',    name: 'Gift ribbon',         draw: gift }
];

export const frontById = id => FRONTS.find(d => d.id === id) || FRONTS[0];
