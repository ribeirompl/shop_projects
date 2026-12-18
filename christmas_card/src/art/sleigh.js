/* ==========================================================================
   sleigh.js — Santa's sleigh and reindeer, as a single-colour silhouette.
   Used by the night-scene front and the sleigh motifs.
   --------------------------------------------------------------------------
   The reindeer are built from "capsules" — the hull of two circles — chained
   into limbs, so legs taper from thigh to hoof with rounded knees, the way a
   cut-paper silhouette does. Everything is one fill colour, so overlapping
   pieces merge into a single shape. The whole team's extent is measured as
   it is built, so the group is centred exactly on (x, y) whatever the number
   of reindeer.
   ========================================================================== */

import { f } from './shapes.js';

/* ---- capsules ----------------------------------------------------------- */

/* The outline of the hull of circle (x1,y1,r1) and circle (x2,y2,r2), as a
   closed subpath. All hulls wind the same way, so many of them in one path
   union under the default nonzero fill rule. */
function hull(x1, y1, r1, x2, y2, r2){
  const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
  if (d <= Math.abs(r1 - r2) + 1e-6){
    const [x, y, r] = r1 >= r2 ? [x1, y1, r1] : [x2, y2, r2];
    return `M${f(x + r)} ${f(y)}A${f(r)} ${f(r)} 0 1 0 ${f(x - r)} ${f(y)}A${f(r)} ${f(r)} 0 1 0 ${f(x + r)} ${f(y)}Z`;
  }
  const th = Math.atan2(dy, dx), ph = Math.acos((r1 - r2) / d);
  const P = (x, y, r, a) => [x + r * Math.cos(a), y + r * Math.sin(a)];
  const a1 = P(x1, y1, r1, th + ph), a2 = P(x2, y2, r2, th + ph);
  const b2 = P(x2, y2, r2, th - ph), b1 = P(x1, y1, r1, th - ph);
  return `M${f(a1[0])} ${f(a1[1])}L${f(a2[0])} ${f(a2[1])}` +
         `A${f(r2)} ${f(r2)} 0 ${2 * ph > Math.PI ? 1 : 0} 0 ${f(b2[0])} ${f(b2[1])}` +
         `L${f(b1[0])} ${f(b1[1])}` +
         `A${f(r1)} ${f(r1)} 0 ${2 * Math.PI - 2 * ph > Math.PI ? 1 : 0} 0 ${f(a1[0])} ${f(a1[1])}Z`;
}

/* A shape-builder in team coordinates: pieces are given in a local frame
   (origin, rotation, scale) and transformed here, so the extent can be
   tracked exactly. */
function builder(){
  let d = '';
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const grow = (x, y, r) => {
    box.x0 = Math.min(box.x0, x - r); box.x1 = Math.max(box.x1, x + r);
    box.y0 = Math.min(box.y0, y - r); box.y1 = Math.max(box.y1, y + r);
  };
  return {
    box, grow,
    frame(ox, oy, deg, sc, flipY = false){
      const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
      const T = (x, y) => { y = flipY ? -y : y; return [ox + (x * c - y * s) * sc, oy + (x * s + y * c) * sc]; };
      const api = {
        /* a limb: [[x, y, r], …] joined by hulls */
        limb(pts){
          const q = pts.map(([x, y, r]) => { const [X, Y] = T(x, y); return [X, Y, r * sc]; });
          for (let i = 1; i < q.length; i++) d += hull(...q[i - 1], ...q[i]);
          if (q.length === 1) d += hull(...q[0], ...q[0]);
          q.forEach(p => grow(...p));
          return api;
        }
      };
      return api;
    },
    get d(){ return d; }
  };
}

/* ---- one reindeer -------------------------------------------------------- */

/* Facing right, torso centred on the origin, about 27 long nose-to-hoof and
   23 tall. `pose` 0 is the full stretch (forelegs folded, hind legs flung
   back); 1 is gathered (forelegs reaching, one hind leg tucked). Two poses
   alternating down the team read as a gallop rather than a row of copies. */
function reindeer(fr, pose){
  // legs: shoulder/thigh → knee/hock → fetlock → hoof, tapering
  if (pose === 0){
    // full stretch: forelegs folded up under the chest, hind legs flung back
    fr.limb([[3.8, .6, 1.5], [8.0, 1.6, .7], [7.4, 3.9, .44], [6.7, 4.6, .52]]);            // far fore
    fr.limb([[-6.4, .2, 2.2], [-9.0, 2.6, .78], [-13.2, 2.2, .42], [-14.2, 1.8, .5]]);      // far hind
    fr.limb([[4.6, 1.0, 1.6], [8.6, 3.6, .74], [6.6, 5.9, .46], [5.8, 6.5, .54]]);          // near fore
    fr.limb([[-6.8, .2, 2.4], [-9.8, 3.4, .82], [-14.4, 4.2, .42], [-15.4, 4.2, .5]]);      // near hind
  } else {
    // reaching: forelegs stretched ahead, hind legs back and a little lower
    fr.limb([[3.8, .6, 1.5], [8.2, 2.4, .7], [11.8, 2.6, .44], [12.6, 2.2, .52]]);          // far fore
    fr.limb([[-6.4, .2, 2.2], [-8.6, 3.2, .78], [-12.4, 4.6, .42], [-13.2, 4.8, .5]]);      // far hind
    fr.limb([[4.6, 1.0, 1.6], [9.0, 3.0, .74], [11.6, 5.2, .46], [12.4, 5.4, .54]]);        // near fore
    fr.limb([[-6.8, .2, 2.4], [-10.0, 3.0, .82], [-14.6, 2.8, .42], [-15.6, 2.6, .5]]);     // near hind
  }
  fr.limb([[-6.2, -.9, 2.7], [-1.8, -.1, 2.65], [3.4, -.5, 3.15]]);    // torso: rump, belly, deep chest
  fr.limb([[-8.5, -2.0, .9], [-9.6, -3.4, .45]]);                      // tail, cocked up
  fr.limb([[3.6, -1.6, 2.5], [6.4, -4.6, 1.7], [8.0, -6.8, 1.35]]);    // neck, arched forward
  fr.limb([[5.4, -1.2, 1.6], [7.0, -3.6, 1.0]]);                       // shaggy throat
  fr.limb([[8.2, -7.6, 1.6], [10.8, -7.0, 1.1], [12.4, -6.3, .85]]);   // head to broad muzzle
  fr.limb([[7.4, -8.6, .6], [5.4, -9.6, .2]]);                         // ear
  // antlers sweeping back: the far one set behind and a touch smaller
  const antler = (ox, oy, k) => {
    const p = (x, y, r) => [ox + x * k, oy + y * k, r * k];
    fr.limb([p(0, 0, .55), p(-.2, -2.4, .46), p(-1.2, -4.8, .4), p(-3.0, -6.8, .32), p(-5.4, -7.8, .2)]);
    fr.limb([p(-.1, -1.2, .36), p(1.9, -2.0, .2)]);      // brow tine, forward
    fr.limb([p(-.7, -3.6, .32), p(1.1, -5.6, .18)]);     // tines rising forward
    fr.limb([p(-2.2, -5.8, .28), p(-1.4, -8.2, .15)]);
  };
  antler(6.6, -8.8, .86);
  antler(8.6, -9.0, 1);
}

/* ---- the sleigh, with Santa and his sack --------------------------------- */

/* Facing right, in its own units: about 34 long (runner curl to back scroll)
   and 24 tall (hat to runner). Returns its fill paths, its stroke paths, and
   the points the reins need. Drawn inside a <g transform>; `ext` is its
   extent for centring. */
function sleighArt(fill){
  const H = (...c) => hull(...c);
  // body: a tall back rest, a low waist, the front rising to a swan neck
  const body =
    'M-13.6 -7.6C-14.3 -3 -13.2 1.6 -9.6 3C-5 4.4 3 4.2 7.2 3.2' +
    'C10.6 2.4 12.4 0 12.9 -2.8L11 -2.4C10 -.8 8.4 -.3 6.6 -.3' +
    'L-8.4 -.3C-10.6 -.7 -11.4 -3.6 -11.3 -7.4Z';
  // sack behind Santa, its tied neck showing over the back rest
  const sack =
    'M-11.8 1C-12.8 -3.2 -12.6 -7.4 -10 -8.6L-10.9 -10.2' +
    'C-10.8 -10.9 -9.9 -10.9 -9.4 -10.2C-9.0 -10.9 -8.1 -10.9 -7.9 -10.2' +
    'L-8.5 -8.6C-6.6 -7.6 -6.4 -3.2 -7.0 1Z';
  // Santa, sitting up, belly forward
  const coat =
    'M-6.6 1C-7.4 -4 -6.3 -7.6 -3.6 -8.4C-1.6 -9 .6 -8.4 1.4 -6.8' +
    'C2.2 -5.2 3.2 -3 3.2 1Z';
  const beard = 'M-.6 -10.4C1 -10 2.4 -8.8 2.4 -7C1.4 -7.2 .2 -7.4 -1.4 -8.2Z';
  // the hat flops back over his head, the pompom hanging behind
  const hat = 'M-3.8 -11.4L.4 -11.6C-.4 -13.4 -1.8 -14.8 -3.4 -14.9C-4.6 -14.8 -5.8 -13.6 -6.3 -12.2L-5.5 -12C-5 -13 -4.4 -13.4 -3.6 -13.2Z';
  // separate paths: hand-drawn outlines and hulls wind differently, and
  // one compound path would punch holes where they overlap
  const pieces = [
    body, sack, coat, beard, hat,
    H(-1.7, -10.1, 1.85, -1.7, -10.1, 1.85),            // head
    H(.5, -10.3, .62, .5, -10.3, .62),                   // nose
    H(-3.3, -11.3, .6, -.1, -11.5, .6),                 // fur band
    H(-6.1, -11.5, .95, -6.1, -11.5, .95),               // pompom
    H(-.8, -6.0, 1.15, 2.8, -4.4, .85), H(2.8, -4.4, .85, 5.6, -5.8, .72),  // arm
    H(6.2, -5.9, .95, 6.2, -5.9, .95)
  ];                    // mitten
  const line = (d, w) => `<path d="${d}" stroke="${fill}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
  const strokes =
    line('M-12.4 -7.2C-12.4 -10 -15.4 -10.8 -16 -8.8C-16.4 -7.5 -15 -6.9 -14.5 -7.9', 1.3) +   // back scroll
    line('M11.6 -1.4C13.4 -4.4 12.8 -7.6 10.6 -7.6C9.1 -7.6 8.7 -5.8 9.9 -5.3', 1.1) +          // front scroll
    line('M-14 7L8 7C13 7 16 5 15.6 2.2C15.3 .6 13.6 .2 13 1.2C12.6 2 13.4 2.6 14 2.2', 1) +   // runner
    line('M-9.6 3.4L-10.4 7M-1.2 4.1L-1.6 7M6.6 3.4L7.6 7', .75);                              // struts
  return {
    svg: strokes + pieces.map(d => `<path d="${d}" fill="${fill}"/>`).join(''),
    hand: [6.6, -5.9],          // where the reins leave Santa's mitt
    nose: [12.4, -1.8],         // where the traces leave the front of the sleigh
    ext: { x0: -16.7, y0: -14.2, x1: 16.2, y1: 7.5 }
  };
}

/* ---- the team ------------------------------------------------------------ */

/* Sleigh and reindeer flying up to the right, in a gentle climbing arc.
   About 100 × 38 local units, scaled so the whole team is `width` mm wide,
   centred on (x, y). `deer` reindeer (at least one) in single file. */
export function sleighTeam(x, y, width, fill, deer = 4){
  const n = Math.max(1, Math.round(deer));
  const b = builder();
  // the sleigh sits low on the left, tipped up a little as it climbs
  const sl = sleighArt(fill), slK = .9, slRot = -8;
  const rad = slRot * Math.PI / 180;
  const toTeam = ([px, py]) => [slK * (px * Math.cos(rad) - py * Math.sin(rad)), slK * (px * Math.sin(rad) + py * Math.cos(rad))];
  const { x0, y0, x1, y1 } = sl.ext;
  [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(toTeam).forEach(([px, py]) => b.grow(px, py, 0));
  // reindeer climb along a gentle curve ahead of the sleigh, the leader
  // highest; the two poses alternate so the team reads as a gallop
  const gap = 20, scale = .74;
  const deerPos = [];
  for (let i = 0; i < n; i++){
    const dx = 31 + i * gap;
    const dy = -9.5 - i * 4.4 - i * i * .45;
    const ang = -13 - i * 2.2;
    deerPos.push({ dx, dy, ang });
    reindeer(b.frame(dx, dy, ang, scale), i % 2);
  }
  const onDeer = ({ dx, dy, ang }, px, py) => {
    const c = Math.cos(ang * Math.PI / 180), s = Math.sin(ang * Math.PI / 180);
    return [dx + (px * c - py * s) * scale, dy + (px * s + py * c) * scale];
  };
  // a slack line between two points, sagging a little
  const sag = (a, c, k) => `M${f(a[0])} ${f(a[1])}Q${f((a[0] + c[0]) / 2)} ${f(Math.max(a[1], c[1]) + k)} ${f(c[0])} ${f(c[1])}`;
  // reins from Santa's mitt to the wheel reindeer's neck; traces from the
  // sleigh's front to its flank, and from each reindeer's chest to the next
  let lines = sag(toTeam(sl.hand), onDeer(deerPos[0], 5.2, -3.4), 1.4) +
              sag(toTeam(sl.nose), onDeer(deerPos[0], -4.6, 1.4), 1.2);
  for (let i = 1; i < n; i++) lines += sag(onDeer(deerPos[i - 1], 5.6, -1.6), onDeer(deerPos[i], -4.6, 1.4), 1.2);
  const bb = b.box;
  const s = width / (bb.x1 - bb.x0);
  const ox = -(bb.x0 + bb.x1) / 2, oy = -(bb.y0 + bb.y1) / 2;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)}) translate(${f(ox)} ${f(oy)})">` +
    `<path d="${lines}" stroke="${fill}" stroke-width=".45" stroke-linecap="round" fill="none"/>` +
    `<g transform="rotate(${slRot}) scale(${slK})">${sl.svg}</g>` +
    `<path d="${b.d}" fill="${fill}"/></g>`;
}

