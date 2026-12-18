/* Seeded randomness: the same settings must always draw the same card.

     npm test
*/

import test from 'node:test';
import assert from 'node:assert/strict';

import { rng, mulberry32, hashString } from '../src/rng.js';

const take = (g, n) => Array.from({ length: n }, () => g());

test('same seed and salt → same sequence', () => {
  assert.deepEqual(take(rng(42, 'wreath'), 50), take(rng(42, 'wreath'), 50));
  assert.deepEqual(take(mulberry32(7), 20), take(mulberry32(7), 20));
});

test('a different seed or salt → a different sequence', () => {
  const base = take(rng(42, 'wreath'), 10);
  assert.notDeepEqual(take(rng(43, 'wreath'), 10), base);
  assert.notDeepEqual(take(rng(42, 'snow'), 10), base);
});

test('the helpers are deterministic too', () => {
  const run = () => { const r = rng(9, 's'); return [r.range(1, 5), r.int(0, 9), r.pick(['a', 'b', 'c']), r.jitter(2)]; };
  assert.deepEqual(run(), run());
});

test('hashString is stable and unsigned 32-bit', () => {
  assert.equal(hashString('abc'), hashString('abc'));
  assert.notEqual(hashString('abc'), hashString('abd'));
  for (const s of ['', 'a', 'mholly', 'x'.repeat(100)]){
    const h = hashString(s);
    assert.ok(Number.isInteger(h) && h >= 0 && h < 2 ** 32, `${s}: ${h}`);
  }
});

test('ranges: r() in [0,1), range in [lo,hi), int in [lo,hi], pick from the array, jitter in ±amount', () => {
  for (const seed of [0, 1, 2 ** 31, 2 ** 32 - 1, 123456789, -5]){
    const r = rng(seed, 'bounds');
    for (let i = 0; i < 2000; i++){
      const u = r();
      assert.ok(u >= 0 && u < 1, `r() ${u}`);
      const v = r.range(-3, 8);
      assert.ok(v >= -3 && v < 8, `range ${v}`);
      const n = r.int(2, 5);
      assert.ok(Number.isInteger(n) && n >= 2 && n <= 5, `int ${n}`);
      assert.ok(['a', 'b', 'c'].includes(r.pick(['a', 'b', 'c'])));
      const j = r.jitter(1.5);
      assert.ok(j >= -1.5 && j <= 1.5, `jitter ${j}`);
    }
  }
});

test('int reaches both ends', () => {
  const r = rng(1, 'ends'), seen = new Set();
  for (let i = 0; i < 500; i++) seen.add(r.int(1, 4));
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4]);
});
