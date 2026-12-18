/* ==========================================================================
   state.js — what a card is, as data. Pure, so it is tested directly.
   ========================================================================== */

import { PALETTES } from './palettes.js';
import { HEADLINE_FONTS, BODY_FONTS } from './fonts.js';
import { FRONTS } from './art/fronts.js';
import { BORDERS } from './art/borders.js';
import { MOTIFS } from './art/motifs.js';
import { DEFAULT_MESSAGE } from './message.js';

/* The card wishes for the coming year. From October on that is next year;
   a card opened in January or February is still last season's. */
export const autoYear = date => date.getMonth() >= 9 ? date.getFullYear() + 1 : date.getFullYear();

export function defaultState(date){
  return {
    year: autoYear(date),
    headline: 'Merry Christmas',
    subline: 'and a Happy New Year',
    message: DEFAULT_MESSAGE,
    front: 'wreath',
    border: 'lights',
    back: 'sleigh',
    insideLeft: 'none',
    palette: 'traditional',
    headFont: 'Great Vibes',
    bodyFont: 'Lato',
    seed: 1,
    showYear: true,
    marks: false
  };
}

export const STATE_KEYS = Object.keys(defaultState(new Date(2000, 0, 1)));

const valid = {
  front: id => FRONTS.some(d => d.id === id),
  border: id => BORDERS.some(d => d.id === id),
  back: id => MOTIFS.some(d => d.id === id),
  insideLeft: id => MOTIFS.some(d => d.id === id),
  palette: id => PALETTES.some(d => d.id === id),
  headFont: id => HEADLINE_FONTS.some(d => d.family === id),
  bodyFont: id => BODY_FONTS.some(d => d.family === id)
};

/* Saved settings → a complete, valid state. Unknown keys are dropped, bad
   values fall back to the default. A year saved in an earlier season is
   replaced by this season's, so last year's file never prints last year's
   year by accident; within the same season an edited year is kept. */
export function normaliseState(saved, date){
  const s = defaultState(date);
  if (!saved || typeof saved !== 'object') return s;
  for (const k of STATE_KEYS){
    if (!(k in saved)) continue;
    const v = saved[k];
    if (typeof v !== typeof s[k]) continue;
    if (valid[k] && !valid[k](v)) continue;
    s[k] = v;
  }
  if (saved.season !== autoYear(date)) s.year = autoYear(date);
  return s;
}

/* A fresh combination: different front and border from `avoid` (last year's
   card) and from the current one where there is a choice. */
export function surprise(current, avoid, random){
  const pick = (list, key, idKey = 'id') => {
    const banned = new Set([current[key], avoid && avoid[key]]);
    const pool = list.filter(d => !banned.has(d[idKey]));
    const from = pool.length ? pool : list;
    return from[Math.floor(random() * from.length)][idKey];
  };
  return {
    ...current,
    front: pick(FRONTS, 'front'),
    border: pick(BORDERS.filter(b => b.id !== 'none'), 'border'),
    palette: pick(PALETTES, 'palette'),
    headFont: pick(HEADLINE_FONTS, 'headFont', 'family'),
    back: pick(MOTIFS.filter(m => m.id !== 'none'), 'back'),
    seed: Math.floor(random() * 1e9)
  };
}
