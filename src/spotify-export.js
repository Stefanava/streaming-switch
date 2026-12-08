// Exports your Spotify library to data/library.json. Read-only.
// Uses Authorization Code with PKCE and a local callback, so no client secret is needed.
// Usage: npm run export:spotify
import http from 'node:http';
import crypto from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { exec } from 'node:child_process';
import { loadEnv, need } from './env.js';

loadEnv();
const CLIENT_ID = need('SPOTIFY_CLIENT_ID');
const REDIRECT_URI = process.env.SPOTIFY_REDIRECT_URI || 'http://127.0.0.1:8888/callback';
const SCOPES = 'playlist-read-private playlist-read-collaborative user-library-read user-follow-read';
const API = 'https://api.spotify.com/v1';

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function getToken() {
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(12));
  const url = new URL('https://accounts.spotify.com/authorize');
  url.search = new URLSearchParams({ client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT_URI, scope: SCOPES, code_challenge_method: 'S256', code_challenge: challenge, state });

  const { port, pathname } = new URL(REDIRECT_URI);
  const code = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, REDIRECT_URI);
      if (u.pathname !== pathname) return res.end();
      res.end('Spotify connected. You can close this tab.');
      server.close();
      if (u.searchParams.get('state') !== state) return reject(new Error('State mismatch'));
      u.searchParams.get('code') ? resolve(u.searchParams.get('code')) : reject(new Error(u.searchParams.get('error')));
    }).listen(port, '127.0.0.1');
    console.log(`Opening Spotify sign-in. If it doesn't open, visit:\n${url}`);
    exec(`open "${url}"`);
  });

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI, client_id: CLIENT_ID, code_verifier: verifier }),
  });
  if (!res.ok) throw new Error(`Token request failed: ${res.status} ${await res.text()}`);
  return (await res.json()).access_token;
}

async function getAll(token, url, pick = (j) => j) {
  const items = [];
  while (url) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 429) { await new Promise((r) => setTimeout(r, (+res.headers.get('retry-after') || 2) * 1000)); continue; }
    if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
    const page = pick(await res.json());
    items.push(...page.items);
    url = page.next;
  }
  return items;
}

const toTrack = (t) => t && t.type === 'track' && {
  spotifyId: t.id, title: t.name, artists: t.artists.map((a) => a.name),
  album: t.album?.name, durationMs: t.duration_ms, isrc: t.external_ids?.isrc ?? null,
};

const token = await getToken();
const me = await (await fetch(`${API}/me`, { headers: { Authorization: `Bearer ${token}` } })).json();

console.log('Reading liked songs...');
const liked = (await getAll(token, `${API}/me/tracks?limit=50`)).map((i) => toTrack(i.track)).filter(Boolean);

console.log('Reading playlists...');
const playlistMeta = await getAll(token, `${API}/me/playlists?limit=50`);
const playlists = [];
for (const p of playlistMeta) {
  // Since February 2026, development-mode apps can only read items of playlists you own or collaborate on.
  const readable = p.owner?.id === me.id || p.collaborative;
  const tracks = readable
    ? (await getAll(token, `${API}/playlists/${p.id}/items?limit=50`)).map((i) => toTrack(i.item ?? i.track)).filter(Boolean)
    : [];
  playlists.push({ spotifyId: p.id, name: p.name, owned: readable, tracks });
}

console.log('Reading saved albums and followed artists...');
const albums = (await getAll(token, `${API}/me/albums?limit=50`)).map((i) => ({ spotifyId: i.album.id, title: i.album.name, artists: i.album.artists.map((a) => a.name), upc: i.album.external_ids?.upc ?? null }));
const artists = (await getAll(token, `${API}/me/following?type=artist&limit=50`, (j) => j.artists)).map((a) => ({ spotifyId: a.id, name: a.name, genres: a.genres ?? [] }));

await mkdir('data', { recursive: true });
await writeFile('data/library.json', JSON.stringify({ exportedAt: new Date().toISOString(), source: 'spotify', liked, playlists, albums, artists }, null, 2));
console.log(`Saved data/library.json: ${liked.length} liked songs, ${playlists.length} playlists (${playlists.filter((p) => !p.owned).length} not readable), ${albums.length} albums, ${artists.length} artists.`);
