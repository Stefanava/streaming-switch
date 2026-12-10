import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortPlatforms } from '../../dashboard/score.js';

const p = (id, extra = {}) => ({ id, ...extra });
const coverage = (x) => x.cov ?? null;
const price = (x) => x.price ?? null;

test('current platform first, then checked by music available, then unchecked by price', () => {
  const list = [p('cheap', { price: 10.99 }), p('dear', { price: 12.99 }), p('tidal', { cov: 98, price: 12.99 }), p('other', { cov: 99, price: 13 }), p('spotify', { isSource: true, price: 12.99 })];
  assert.deepEqual(sortPlatforms(list, { coverage, price }).map((x) => x.id), ['spotify', 'other', 'tidal', 'cheap', 'dear']);
});

test('equal music available is broken by price, and an unknown price goes last', () => {
  const list = [p('a', { cov: 90 }), p('b', { cov: 90, price: 12 }), p('c', { cov: 90, price: 11 })];
  assert.deepEqual(sortPlatforms(list, { coverage, price }).map((x) => x.id), ['c', 'b', 'a']);
});
