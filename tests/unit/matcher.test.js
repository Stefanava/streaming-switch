import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTitle, gradeCandidate, bestMatch, isoDurationToMs } from '../../src/matcher.js';

const src = { title: 'Heroes', artists: ['David Bowie'], durationMs: 371000, isrc: 'GBAYE9900001' };

test('same ISRC is exact even if titles differ', () => {
  assert.equal(gradeCandidate(src, { title: '"Heroes" - 2017 Remaster', artists: ['David Bowie'], isrc: 'gbaye9900001' }).grade, 'exact');
});

test('remaster of the same song is likely, not a different version', () => {
  assert.equal(gradeCandidate(src, { title: 'Heroes (2017 Remaster)', artists: ['David Bowie'], durationMs: 372000 }).grade, 'likely');
});

test('live version needs review', () => {
  const r = gradeCandidate(src, { title: 'Heroes - Live', artists: ['David Bowie'], durationMs: 371000 });
  assert.equal(r.grade, 'needs_review');
  assert.match(r.reason, /live/);
});

test('same title by a different artist is missing', () => {
  assert.equal(gradeCandidate(src, { title: 'Heroes', artists: ['Måns Zelmerlöw'], durationMs: 190000 }).grade, 'missing');
});

test('large length difference needs review', () => {
  assert.equal(gradeCandidate(src, { title: 'Heroes', artists: ['David Bowie'], durationMs: 210000 }).grade, 'needs_review');
});

test('featured artists in brackets are ignored in the title', () => {
  assert.equal(parseTitle('Get Lucky (feat. Pharrell Williams)').title, 'get lucky');
});

test('bestMatch prefers exact over likely', () => {
  const r = bestMatch(src, [
    { title: 'Heroes', artists: ['David Bowie'], durationMs: 371000 },
    { title: 'Heroes', artists: ['David Bowie'], isrc: 'GBAYE9900001' },
  ]);
  assert.equal(r.grade, 'exact');
});

test('ISO durations convert to milliseconds', () => {
  assert.equal(isoDurationToMs('PT3M45S'), 225000);
  assert.equal(isoDurationToMs('PT1H2M3.5S'), 3723500);
});

test('"Original Mix" is the standard track, not a remix', () => {
  assert.deepEqual(parseTitle('Medicine - Original Mix'), { title: 'medicine', tags: [] });
});

test('a few seconds difference between catalogues is still the same recording', () => {
  assert.equal(gradeCandidate({ title: 'Last Nite', artists: ['The Strokes'], durationMs: 193000 }, { title: 'Last Nite', artists: ['The Strokes'], durationMs: 197000 }).grade, 'likely');
});
