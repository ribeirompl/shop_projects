/* largestFitting is the pure heart of fit.js: a binary search for the
   largest font size that fits. The DOM half (fitAll) is not tested here.

     npm test
*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { largestFitting, STEP } from '../src/fit.js';

const upTo = limit => pt => pt <= limit;
const onGrid = (v, min) => Math.abs(((v - min) / STEP) - Math.round((v - min) / STEP)) < 1e-9;

test('the exact boundary is found when it is on the grid', () => {
  assert.equal(largestFitting(7, 17, upTo(12)), 12);
  assert.equal(largestFitting(7, 17, upTo(12.25)), 12.25);
  assert.equal(largestFitting(7, 17, upTo(7.25)), 7.25);
});

test('between grid points it rounds down', () => {
  assert.equal(largestFitting(7, 17, upTo(12.6)), 12.5);
  assert.equal(largestFitting(7, 17, upTo(12.49)), 12.25);
});

test('null when even min does not fit', () => {
  assert.equal(largestFitting(7, 17, upTo(6.9)), null);
  assert.equal(largestFitting(7, 17, () => false), null);
});

test('min itself when only min fits', () => {
  assert.equal(largestFitting(7, 17, upTo(7)), 7);
});

test('never exceeds max, even when everything fits', () => {
  assert.equal(largestFitting(7, 17, () => true), 17);
  // a max off the grid: the largest grid point at or below it
  assert.equal(largestFitting(7, 17.1, () => true), 17);
  assert.equal(largestFitting(7, 7.2, () => true), 7);
});

test('min === max', () => {
  assert.equal(largestFitting(10, 10, () => true), 10);
  assert.equal(largestFitting(10, 10, () => false), null);
});

test('sweep: result is on the STEP grid, within [min, max], fits, and the next step does not', () => {
  for (const [min, max] of [[7, 17], [6, 40], [12.5, 13], [8, 8.75]]){
    for (let limit = min - 1; limit <= max + 1; limit += 0.07){
      const fits = upTo(limit);
      const r = largestFitting(min, max, fits);
      if (limit < min){ assert.equal(r, null, `limit ${limit}`); continue; }
      assert.ok(r >= min && r <= max, `in range: ${r}`);
      assert.ok(onGrid(r, min), `on grid: ${r}`);
      assert.ok(fits(r), `fits: ${r}`);
      if (r + STEP <= max) assert.ok(!fits(r + STEP), `${r} is the largest (limit ${limit})`);
    }
  }
});

test('probes stay within [min, max] and are few', () => {
  const probes = [];
  largestFitting(7, 17, pt => { probes.push(pt); return pt <= 11; });
  for (const p of probes) assert.ok(p >= 7 && p <= 17, `probe ${p}`);
  assert.ok(probes.length <= 8, `${probes.length} probes for 40 steps`);
});
