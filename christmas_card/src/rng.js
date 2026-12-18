/* Seeded randomness. Procedural artwork (where the leaves of a wreath fall,
   how long each bauble string is) comes from a seed, so the same settings
   always draw the same card — on screen, in print, and next time the file
   is opened. "Shuffle" just picks a new seed. */

export function mulberry32(seed){
  let a = seed >>> 0;
  return function(){
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s){
  let h = 2166136261;
  for (let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* A generator with helpers, seeded by the card's seed and a salt so that
   two designs on the same card don't move in lock-step. */
export function rng(seed, salt = ''){
  const r = mulberry32((seed ^ hashString(salt)) >>> 0);
  const api = () => r();
  api.range = (lo, hi) => lo + (hi - lo) * r();
  api.int   = (lo, hi) => Math.floor(lo + (hi - lo + 1) * r());
  api.pick  = arr => arr[Math.floor(r() * arr.length)];
  api.jitter = amount => (r() * 2 - 1) * amount;
  return api;
}
