/* What a card is, as data: the year it wishes for, how saved settings are
   read back, and "Surprise me".

     npm test
*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { autoYear, defaultState, normaliseState, surprise, STATE_KEYS } from '../src/state.js';
import { FRONTS } from '../src/art/fronts.js';
import { BORDERS } from '../src/art/borders.js';
import { MOTIFS } from '../src/art/motifs.js';
import { PALETTES } from '../src/palettes.js';
import { HEADLINE_FONTS } from '../src/fonts.js';
import { mulberry32 } from '../src/rng.js';

const day = (y, m, d = 15) => new Date(y, m - 1, d);
const DEC = day(2026, 12, 18);     // making this year's card → wishes 2027

/* ---- autoYear ------------------------------------------------------------ */

test('autoYear: October to December wish for next year', () => {
  for (const m of [10, 11, 12]) assert.equal(autoYear(day(2026, m)), 2027, `month ${m}`);
  assert.equal(autoYear(day(2026, 10, 1)), 2027);
  assert.equal(autoYear(day(2026, 12, 31)), 2027);
});

test('autoYear: January to September is this year', () => {
  for (let m = 1; m <= 9; m++) assert.equal(autoYear(day(2027, m)), 2027, `month ${m}`);
  assert.equal(autoYear(day(2027, 1, 1)), 2027);
  assert.equal(autoYear(day(2027, 9, 30)), 2027);
});

/* ---- defaultState ------------------------------------------------------- */

test('defaultState is valid: every id it names exists', () => {
  const s = defaultState(DEC);
  assert.equal(s.year, 2027);
  assert.ok(FRONTS.some(d => d.id === s.front));
  assert.ok(BORDERS.some(d => d.id === s.border));
  assert.ok(MOTIFS.some(d => d.id === s.back));
  assert.ok(MOTIFS.some(d => d.id === s.insideLeft));
  assert.ok(PALETTES.some(d => d.id === s.palette));
  assert.ok(HEADLINE_FONTS.some(d => d.family === s.headFont));
  assert.deepEqual(Object.keys(s), STATE_KEYS);
});

/* ---- normaliseState ----------------------------------------------------- */

const SEASON = autoYear(DEC);

test('nothing saved, or garbage saved → the default', () => {
  for (const bad of [null, undefined, 42, 'x', true]){
    assert.deepEqual(normaliseState(bad, DEC), defaultState(DEC), String(bad));
  }
});

test('unknown keys are dropped', () => {
  const s = normaliseState({ season: SEASON, hacker: 1, __proto__x: 2, front: 'tree' }, DEC);
  assert.deepEqual(Object.keys(s), STATE_KEYS);
  assert.equal(s.front, 'tree');
  assert.ok(!('season' in s));
});

test('wrong types fall back to the default', () => {
  const d = defaultState(DEC);
  const s = normaliseState({
    season: SEASON, year: '2030', seed: '7', showYear: 'yes', marks: 1,
    headline: 42, message: null, front: ['tree']
  }, DEC);
  for (const k of ['year', 'seed', 'showYear', 'marks', 'headline', 'message', 'front']) assert.deepEqual(s[k], d[k], k);
});

test('unknown ids fall back to the default', () => {
  const d = defaultState(DEC);
  const s = normaliseState({
    season: SEASON, front: 'gone', border: 'nope', back: 'zzz', insideLeft: 'zzz',
    palette: 'neon', headFont: 'Comic Sans', bodyFont: 'Wingdings'
  }, DEC);
  for (const k of ['front', 'border', 'back', 'insideLeft', 'palette', 'headFont', 'bodyFont']) assert.equal(s[k], d[k], k);
});

test('valid values are kept', () => {
  const saved = {
    season: SEASON, headline: 'Season\'s greetings', subline: '', message: 'Hi',
    front: 'night', border: 'none', back: 'star', insideLeft: 'holly',
    palette: 'nordic', headFont: 'Cinzel', bodyFont: 'Cormorant Garamond',
    seed: 99, showYear: false, marks: true, year: 2027
  };
  const s = normaliseState(saved, DEC);
  for (const k of STATE_KEYS) assert.deepEqual(s[k], saved[k], k);
});

test('a year saved in an earlier season is replaced by this season\'s', () => {
  const s = normaliseState({ season: 2026, year: 2026, front: 'tree' }, DEC);
  assert.equal(s.year, 2027);
  assert.equal(s.front, 'tree', 'the rest is kept');
});

test('no season saved counts as a different season', () => {
  assert.equal(normaliseState({ year: 2019 }, DEC).year, 2027);
});

test('an edited year within the same season is kept', () => {
  assert.equal(normaliseState({ season: SEASON, year: 2028 }, DEC).year, 2028);
  // and still kept a month later in the same season
  assert.equal(normaliseState({ season: 2027, year: 2028 }, day(2027, 1, 10)).year, 2028);
});

/* ---- surprise ----------------------------------------------------------- */

const seq = (...vals) => { let i = 0; return () => vals[i++ % vals.length]; };

test('surprise never repeats last year\'s or the current front and border', () => {
  const current = defaultState(DEC);
  for (const avoidFront of FRONTS.map(d => d.id)){
    for (const avoidBorder of BORDERS.map(d => d.id)){
      const avoid = { ...current, front: avoidFront, border: avoidBorder };
      for (let seed = 1; seed <= 15; seed++){
        const s = surprise(current, avoid, mulberry32(seed));
        assert.notEqual(s.front, current.front);
        assert.notEqual(s.front, avoidFront);
        assert.notEqual(s.border, current.border);
        assert.notEqual(s.border, avoidBorder);
      }
    }
  }
});

test('surprise also changes palette, headline font and back motif from the current ones', () => {
  const current = defaultState(DEC);
  for (let seed = 1; seed <= 50; seed++){
    const s = surprise(current, null, mulberry32(seed));
    assert.notEqual(s.palette, current.palette);
    assert.notEqual(s.headFont, current.headFont);
    assert.notEqual(s.back, current.back);
  }
});

test('surprise always returns valid ids, never "none" border or back', () => {
  const current = defaultState(DEC);
  for (const r of [() => 0, () => 0.999999, seq(0.5, 0.1, 0.9)]){
    for (const avoid of [null, undefined, current, { front: 'tree', border: 'holly' }]){
      const s = surprise(current, avoid, r);
      assert.ok(FRONTS.some(d => d.id === s.front), s.front);
      assert.ok(BORDERS.some(d => d.id === s.border) && s.border !== 'none', s.border);
      assert.ok(MOTIFS.some(d => d.id === s.back) && s.back !== 'none', s.back);
      assert.ok(PALETTES.some(d => d.id === s.palette), s.palette);
      assert.ok(HEADLINE_FONTS.some(d => d.family === s.headFont), s.headFont);
      assert.ok(Number.isInteger(s.seed) && s.seed >= 0, String(s.seed));
      // and the result survives a save/load round trip unchanged
      assert.deepEqual(normaliseState({ ...s, season: SEASON }, DEC), s);
    }
  }
});

test('surprise keeps the words and the other settings', () => {
  const current = { ...defaultState(DEC), headline: 'Hello', message: 'Hi', year: 2028, marks: true };
  const s = surprise(current, null, mulberry32(3));
  for (const k of ['headline', 'subline', 'message', 'year', 'bodyFont', 'insideLeft', 'showYear', 'marks']) assert.deepEqual(s[k], current[k], k);
});

test('surprise is deterministic for a given random function', () => {
  const current = defaultState(DEC);
  const avoid = { front: 'tree', border: 'swag' };
  assert.deepEqual(surprise(current, avoid, mulberry32(11)), surprise(current, avoid, mulberry32(11)));
});

test('surprise does not mutate its inputs', () => {
  const current = defaultState(DEC), copy = structuredClone(current);
  surprise(current, null, mulberry32(1));
  assert.deepEqual(current, copy);
});
