// Serves the dashboard locally on http://localhost:3000. Uses data/results.json if it exists, otherwise sample data.
import http from 'node:http';
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { dirname } from 'node:path';
import { extname, join, normalize } from 'node:path';

const PORT = +process.env.PORT || 3000;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

// Review decisions are saved here, so migration can use them without a download step.
// The end-to-end check points this somewhere else, so it never touches real decisions.
const DECISIONS = process.env.DECISIONS_FILE || 'data/review-decisions.json';
const validDecisions = (d) => d && typeof d === 'object' && !Array.isArray(d) && Object.values(d).every((v) => v === 'accept' || v === 'reject');

http.createServer(async (req, res) => {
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
  let file = path === '/results.json' ? 'data/results.json' : path === '/albums.json' ? 'data/tidal-album-search.json' : join('dashboard', normalize(path).replace(/^(\.\.[/\\])+/, ''));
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
