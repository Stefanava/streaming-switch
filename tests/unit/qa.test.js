import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { factsFromFactors, buildRequest, readResponse, ask, numbersIn, NO_FACT } from '../../src/qa.js';
import { createBudget, BudgetError } from '../../src/ai-budget.js';

const factors = {
  factors: [{ id: 'price', label: 'Price' }],
  platforms: [
    { id: 'spotify', name: 'Spotify', values: { price: { value: 12.99, text: '£12.99 a month', source: 'https://s', checked: '2026-12-09' } }, notes: [] },
    { id: 'tidal', name: 'Tidal', values: { price: { value: 11, text: 'About £11 a month', source: 'https://t', checked: '2026-12-09' } }, notes: [{ topic: 'Ownership', text: 'Owned by Block', source: 'https://b', checked: '2026-12-08' }] },
    { id: 'apple-music', name: 'Apple Music', values: { price: null }, notes: [] },
  ],
};
const facts = factsFromFactors(factors);

test('only sourced facts go to the model, one citable block each', () => {
  assert.deepEqual(facts.map((f) => f.id), ['spotify.price', 'tidal.price', 'tidal.note1']);
  const doc = buildRequest('q', facts).messages[0].content[0];
  assert.equal(doc.citations.enabled, true);
  assert.equal(doc.source.content.length, 3);
});

const response = (text, blocks, extra = {}) => ({
  stop_reason: 'end_turn', model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 100 },
  content: [{ type: 'text', text, citations: blocks.map(([s, e]) => ({ type: 'content_block_location', start_block_index: s, end_block_index: e })) }],
  ...extra,
});

test('citations map to fact ids by block index', () => {
  const r = readResponse(response('Tidal costs about £11 a month.', [[1, 2]]), facts);
  assert.deepEqual(r.cited.map((c) => c.id), ['tidal.price']);
  assert.deepEqual(r.unsupportedNumbers, []);
});

test('a number not in any cited fact is flagged as made up', () => {
  const r = readResponse(response('Tidal costs £10.99 a month.', [[1, 2]]), facts);
  assert.deepEqual(r.unsupportedNumbers, ['10.99']);
});

test('saying there is no fact is detected', () => {
  const r = readResponse(response(`${NO_FACT} There is no price for Apple Music yet.`, []), facts);
  assert.equal(r.noFact, true);
  assert.equal(r.cited.length, 0);
});

test('a declined request is reported, not shown as an answer', () => {
  assert.equal(readResponse({ stop_reason: 'refusal', content: [] }, facts).refused, true);
});

test('numbersIn handles decimals and thousands', () => {
  assert.deepEqual(numbersIn('£12.99, 1,394 tracks, 24-bit, 09'), ['12.99', '1394', '24', '9']);
});

test('the budget refuses a call that could pass the cap, before anything is sent', async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'budget-')), 'spend.json');
  const budget = createBudget({ file, capGbp: 0.01 });
  let calls = 0;
  const client = { beta: { messages: { create: async () => { calls++; return response('x', []); } } } };
  await assert.rejects(ask('What does Tidal cost?', { facts, client, budget }), BudgetError);
  assert.equal(calls, 0);
});

test('spend is recorded per month and resets in a new month', async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'budget-')), 'spend.json');
  let now = new Date('2026-12-09');
  const budget = createBudget({ file, capGbp: 5, now: () => now });
  const client = { beta: { messages: { create: async () => response('Tidal costs about £11 a month.', [[1, 2]]) } } };
  const r = await ask('What does Tidal cost?', { facts, client, budget });
  assert.ok(Math.abs(r.usd - 0.006) < 1e-9); // 1,000 in at $4/M plus 100 out at $20/M
  assert.equal((await budget.status()).calls, 1);
  now = new Date('2027-01-02');
  assert.equal((await budget.status()).calls, 0);
});

test('Haiku is called without the fallback beta', async () => {
  let sent;
  const client = { messages: { create: async (req) => { sent = req; return response('x', []); } } };
  await ask('q', { facts, client, model: 'claude-haiku-5-5' });
  assert.equal(sent.model, 'claude-haiku-5-5');
  assert.equal(sent.fallbacks, undefined);
});

test('dates and simple differences between cited numbers are not flagged', () => {
  const r = readResponse(response('Spotify is £1.99 a month dearer, checked on 9 December 2026.', [[0, 2]]), facts);
  assert.deepEqual(r.unsupportedNumbers, []);
});

test('a cited number rounded to 2 or more significant figures is supported, a coarser one is not', async () => {
  const { unsupported } = await import('../../src/qa.js');
  assert.deepEqual(unsupported(['0.019', '0.0187'], ['0.01873']), []);
  assert.deepEqual(unsupported(['0.02', '0', '20'], ['0.01873', '19.6']), ['0.02', '0', '20']);
});
