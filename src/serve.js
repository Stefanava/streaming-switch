// Serves the dashboard locally on http://localhost:3000. Uses data/results.json if it exists, otherwise sample data.
import http from 'node:http';
import { readFile, access } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const PORT = +process.env.PORT || 3000;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

http.createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/') path = '/index.html';
  let file = path === '/results.json' ? 'data/results.json' : join('dashboard', normalize(path).replace(/^(\.\.[/\\])+/, ''));
  if (path === '/results.json') {
    try { await access(file); } catch { file = 'dashboard/sample-results.json'; }
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(PORT, () => console.log(`Dashboard on http://localhost:${PORT}`));
