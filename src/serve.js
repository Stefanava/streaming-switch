// Serves the dashboard locally on http://localhost:3000. Uses data/results.json if it exists, otherwise sample data.
import http from 'node:http';
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { dirname } from 'node:path';
import { extname, join, normalize } from 'node:path';
import { spawn } from 'node:child_process';
import { readReceipts, undoSummary } from './receipts.js';
import { targetFor, DEFAULT_TARGET } from './targets.js';

// The platform being switched to: whatever the last comparison checked, Tidal until there are others.
const currentTarget = async () => { try { return JSON.parse(await readFile('data/results.json', 'utf8')).target ?? DEFAULT_TARGET; } catch { return DEFAULT_TARGET; } };

const PORT = +process.env.PORT || 3000;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

// Review decisions are saved here, so migration can use them without a download step.
// The end-to-end check points this somewhere else, so it never touches real decisions.
const DECISIONS = process.env.DECISIONS_FILE || 'data/review-decisions.json';
// Questions are answered one at a time, so the spend cap can't be raced past.
let askQueue = Promise.resolve();
async function handleAsk(req, res) {
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > 1e4) return res.writeHead(413).end(); }
  const { loadEnv } = await import('./env.js');
  loadEnv();
  if (!process.env.ANTHROPIC_API_KEY) {
    return json(res, 503, { error: 'Q&A is not set up: add ANTHROPIC_API_KEY to .env and restart.' });
  }
  const { ask, factsFromFactors, createClient } = await import('./qa.js');
  const { createBudget, BudgetError } = await import('./ai-budget.js');
  let question;
  try { question = JSON.parse(body).question; } catch { return json(res, 400, { error: 'Not JSON' }); }
  const run = askQueue.then(async () => {
    const facts = factsFromFactors(JSON.parse(await readFile('dashboard/factors.json', 'utf8')));
    const { raw, ...result } = await ask(question, { facts, client: createClient(), budget: createBudget(), model: process.env.QA_MODEL || undefined });
    return result;
  });
  askQueue = run.catch(() => {});
  try {
    json(res, 200, await run);
  } catch (err) {
    json(res, err instanceof BudgetError ? 429 : err.message?.startsWith('Ask') || err.message?.startsWith('Keep') ? 400 : 502, { error: err.message });
  }
}
const json = (res, status, obj) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(obj));

// Switch runs the migration script, one job at a time: a dry run for the preview, or --apply once the person has
// agreed in the page. Both are add-only. The end-to-end check sets SWITCH_DISABLED so it can never touch an account.
let jobState = { state: 'idle' };
function startJob(args, script) {
  if (jobState.state === 'running') return false;
  jobState = { state: 'running', step: 'Starting...' };
  const child = spawn(process.execPath, [script, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  child.stdout.on('data', (d) => { const line = String(d).split(/[\r\n]+/).filter(Boolean).pop(); if (line) jobState.step = line.trim().slice(0, 200); });
  child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
  child.on('close', (code) => { jobState = code === 0 ? { state: 'done' } : { state: 'failed', error: err.trim().split('\n').pop()?.slice(0, 300) || `Stopped (exit ${code})` }; });
  return true;
}
const validSelection = (x) => x && typeof x === 'object' && (x.playlists === 'all' || (Array.isArray(x.playlists) && x.playlists.every((p) => typeof p === 'string')))
  && typeof x.liked === 'boolean' && typeof x.albums === 'boolean';
// kind: 'plan' (dry run), 'switch' (adds what was chosen) or 'undo' (removes what one receipt added).
async function handleJob(req, res, kind) {
  if (process.env.SWITCH_DISABLED) return json(res, 503, { error: 'Switching is turned off on this server.' });
  if (jobState.state === 'running') return json(res, 409, { error: 'Already running.' });
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > 1e5) return res.writeHead(413).end(); }
  let b = {};
  try { b = JSON.parse(body || '{}'); } catch { return json(res, 400, { error: 'Not JSON' }); }
  if (kind !== 'plan' && b.agree !== true) return json(res, 400, { error: 'Tick the box to agree first.' });
  const target = targetFor(await currentTarget());
  if (!target?.migrate) return json(res, 501, { error: 'Switching to this platform is not available yet.' });
  if (kind === 'switch') {
    if (!validSelection(b.selection)) return json(res, 400, { error: 'Choose what to copy first.' });
    await mkdir('data', { recursive: true });
    await writeFile('data/switch-selection.json', JSON.stringify(b.selection));
    startJob(['--apply', '--selection', 'data/switch-selection.json'], target.migrate);
  } else if (kind === 'undo') {
    const receipt = typeof b.id === 'string' && (await readReceipts()).find((r) => r.id === b.id);
    if (!receipt) return json(res, 400, { error: 'No such switch.' });
    const undoer = targetFor(receipt.target)?.undo; // undo with the platform the switch went to
    if (!undoer) return json(res, 501, { error: 'Undo for this platform is not available yet.' });
    startJob(['--receipt', b.id, '--apply'], undoer);
  } else startJob([], target.migrate);
  return json(res, 202, { started: true });
}

const validDecisions = (d) => d && typeof d === 'object' && !Array.isArray(d) && Object.values(d).every((v) => v === 'accept' || v === 'reject');

http.createServer(async (req, res) => {
  if (req.url === '/ask') return req.method === 'POST' ? handleAsk(req, res) : res.writeHead(405).end();
  if (req.url === '/plan') return req.method === 'POST' ? handleJob(req, res, 'plan') : res.writeHead(405).end();
  if (req.url === '/undo') return req.method === 'POST' ? handleJob(req, res, 'undo') : res.writeHead(405).end();
  if (req.url === '/receipts') return json(res, 200, (await readReceipts()).filter((r) => r.playlists.length || r.liked.length || r.albums.length).map(undoSummary).reverse());
  if (req.url === '/switch') {
    if (req.method === 'GET') return json(res, 200, jobState);
    return req.method === 'POST' ? handleJob(req, res, 'switch') : res.writeHead(405).end();
  }
  if (req.url === '/decisions') {
    if (req.method === 'GET') {
      let body;
      try { body = await readFile(DECISIONS); } catch { body = 'null'; } // none saved yet
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(body);
    }
    if (req.method === 'PUT') {
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 1e6) return res.writeHead(413).end(); }
      let d;
      try { d = JSON.parse(body); } catch { return res.writeHead(400).end('Not JSON'); }
      if (!validDecisions(d)) return res.writeHead(400).end('Expected { key: "accept" | "reject" }');
      await mkdir(dirname(DECISIONS), { recursive: true });
      await writeFile(DECISIONS, JSON.stringify(d, null, 2));
      return res.writeHead(204).end();
    }
    return res.writeHead(405).end();
  }
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/') path = '/index.html';
  let file = path === '/results.json' ? 'data/results.json' : path === '/albums.json' ? targetFor(await currentTarget())?.albumSearch ?? '-' : path === '/plan.json' ? 'data/migration-plan.json' : join('dashboard', normalize(path).replace(/^(\.\.[/\\])+/, ''));
  if (path === '/results.json') {
    try { await access(file); } catch { file = 'dashboard/sample-results.json'; }
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(PORT, () => console.log(`Dashboard on http://localhost:${PORT}`));
