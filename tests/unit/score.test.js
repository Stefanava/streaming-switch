import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scorePlatforms } from '../../dashboard/score.js';

const value = (p, f) => p.values[f.id] ?? null;
const price = { id: 'price', label: 'Price', higherIsBetter: false };
const coverage = { id: 'coverage', label: 'Coverage', higherIsBetter: true, scale: [0, 100] };

test('a relative factor with only two values is left out, not scored 0 or 100', () => {
  const platforms = [{ id: 'a', values: { price: 10 } }, { id: 'b', values: { price: 12 } }];
  const s = scorePlatforms(platforms, [price], { price: 5 }, value);
  assert.equal(s.a.score, null);
  assert.deepEqual(s.a.skipped, ['Price']);
});

test('with three values a relative factor is scaled, lower price scoring higher', () => {
  const platforms = [{ id: 'a', values: { price: 10 } }, { id: 'b', values: { price: 11 } }, { id: 'c', values: { price: 12 } }];
  const s = scorePlatforms(platforms, [price], { price: 5 }, value);
  assert.deepEqual([s.a.score, s.b.score, s.c.score], [100, 50, 0]);
});

test('a fixed scale scores each platform on its own value', () => {
  const platforms = [{ id: 'a', values: { coverage: 100 } }, { id: 'b', values: { coverage: 98 } }];
  const s = scorePlatforms(platforms, [coverage], { coverage: 5 }, value);
  assert.deepEqual([s.a.score, s.b.score], [100, 98]);
});

test('weights decide how much each factor counts, and unknown values are listed', () => {
  const platforms = [
    { id: 'a', values: { coverage: 100, price: 12 } },
    { id: 'b', values: { coverage: 90, price: 10 } },
    { id: 'c', values: { coverage: 80 } },
    { id: 'd', values: { price: 11 } },
  ];
  const s = scorePlatforms(platforms, [coverage, price], { coverage: 1, price: 3 }, value);
  assert.equal(s.a.score, 25); // (1*1 + 0*3) / 4
  assert.equal(s.b.score, 98); // (0.9*1 + 1*3) / 4 = 0.975
  assert.deepEqual(s.c.unknown, ['Price']);
});

test('a platform missing a scored fact gets no score, rather than ranking on what it has', () => {
  const platforms = [{ id: 'a', values: { coverage: 100 } }, { id: 'b', values: {} }];
  const s = scorePlatforms(platforms, [coverage], { coverage: 5 }, value);
  assert.equal(s.b.score, null);
});

test('a factor marked scored: false never affects the score', () => {
  const payout = { id: 'payout', label: 'Payout', higherIsBetter: true, scored: false };
  const ps = [{ id: 'a', v: { coverage: 50, payout: 0.001 } }, { id: 'b', v: { coverage: 50, payout: 0.02 } }, { id: 'c', v: { coverage: 50, payout: 0.01 } }];
  const out = scorePlatforms(ps, [coverage, payout], { coverage: 5, payout: 10 }, (p, f) => p.v[f.id]);
  assert.equal(out.a.score, out.b.score);
  assert.deepEqual(out.a.skipped, []);
});
