import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeAlbum, parseAlbumTitle } from '../../src/album-match.js';

const a = (title, artists, tidalId = title) => ({ title, artists, tidalId });

test('edition words in brackets are set aside, other brackets stay', () => {
  assert.deepEqual(parseAlbumTitle('GUTS (spilled)'), { base: 'guts', edition: 'spilled' });
  assert.deepEqual(parseAlbumTitle('Lemonade'), { base: 'lemonade', edition: '' });
  assert.equal(parseAlbumTitle('(What\'s the Story) Morning Glory?').base, 'what s the story morning glory');
  assert.equal(parseAlbumTitle('Rumours - Super Deluxe').edition, 'super deluxe');
});

test('same title and artist is likely; another edition needs review; other artists are missing', () => {
  assert.equal(gradeAlbum(a('SOUR', ['Olivia Rodrigo']), [a('SOUR', ['Olivia Rodrigo'])]).grade, 'likely');
  assert.equal(gradeAlbum(a('Beyoncé', ['Beyoncé']), [a('BEYONCE', ['Beyonce'])]).grade, 'likely');
  const r = gradeAlbum(a('GUTS (spilled)', ['Olivia Rodrigo']), [a('GUTS', ['Olivia Rodrigo'])]);
  assert.equal(r.grade, 'needs_review');
  assert.equal(gradeAlbum(a('SOUR', ['Olivia Rodrigo']), [a('SOUR', ['Someone Else'])]).grade, 'missing');
  assert.equal(gradeAlbum(a('Lemonade', ['Beyoncé']), [a('Lemonade Remixes', ['Beyoncé'])]).grade, 'missing');
});

test('an exact edition wins over an earlier different one', () => {
  const r = gradeAlbum(a('GUTS (spilled)', ['Olivia Rodrigo']), [a('GUTS', ['Olivia Rodrigo'], 'plain'), a('GUTS (spilled)', ['Olivia Rodrigo'], 'spilled')]);
  assert.equal(r.candidate.tidalId, 'spilled');
});
