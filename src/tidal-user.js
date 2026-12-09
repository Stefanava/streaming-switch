// Tidal user sign-in (Authorization Code with PKCE) and the write calls migration needs.
// Writes are add-only: this module has no way to send DELETE, PATCH or PUT. Its only reads check what exists.
import http from 'node:http';
import crypto from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { exec } from 'node:child_process';

const API = 'https://openapi.tidal.com/v2';
const AUTHORIZE_URL = 'https://login.tidal.com/authorize';
const TOKEN_URL = 'https://auth.tidal.com/v1/oauth2/token';
export const SCOPES = 'playlists.read playlists.write collection.read collection.write';
const DEBUG = !!process.env.DEBUG;
const log = (...a) => DEBUG && console.error('[tidal-user]', ...a);
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Signs in once, then reuses or refreshes the saved token (kept in data/, which is gitignored).
// The saved sign-in if it's still usable (refreshing it if needed), without ever opening a sign-in page.
// Used for read-only checks, so the preview can look at your Tidal account only if you're already signed in.
export async function savedToken({ clientId, cacheFile = 'data/tidal-token.json' }) {
  if (!existsSync(cacheFile)) return null;
  const saved = JSON.parse(await readFile(cacheFile, 'utf8'));
  if (saved.scope !== SCOPES) return null;
  if (Date.now() < saved.expiresAt - 60000) return saved.accessToken;
  if (!saved.refreshToken) return null;
  const fresh = await tokenRequest({ grant_type: 'refresh_token', refresh_token: saved.refreshToken, client_id: clientId }).catch(() => null);
  return fresh ? save(cacheFile, fresh, saved.refreshToken) : null;
}

// Which of these playlists still exist in your Tidal account. Read-only (GET). A playlist you deleted in
// Tidal comes back 404, so the switch knows to create it again instead of trusting saved progress.
export async function existingPlaylists(token, ids, { fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), countryCode = 'GB' } = {}) {
  const found = new Set();
  for (const id of ids) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await fetchImpl(`${API}/playlists/${id}?countryCode=${countryCode}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.api+json' } });
      if (res.status === 429 || res.status >= 500) { await sleep((+res.headers?.get?.('retry-after') || 2 ** attempt) * 1000); continue; }
      if (res.ok) found.add(id);
      else if (res.status !== 404) throw new Error(`Tidal GET /playlists/${id}: ${res.status}`);
      break;
    }
    await sleep(300); // gentle on the rate limit
  }
  return found;
}

export async function signIn({ clientId, redirectUri, cacheFile = 'data/tidal-token.json' }) {
  if (existsSync(cacheFile)) {
    const saved = JSON.parse(await readFile(cacheFile, 'utf8'));
    if (saved.scope === SCOPES && Date.now() < saved.expiresAt - 60000) return saved.accessToken;
    if (saved.scope === SCOPES && saved.refreshToken) {
      const fresh = await tokenRequest({ grant_type: 'refresh_token', refresh_token: saved.refreshToken, client_id: clientId }).catch(() => null);
      if (fresh) return save(cacheFile, fresh, saved.refreshToken);
    }
  }
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(12));
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirectUri, scope: SCOPES, code_challenge_method: 'S256', code_challenge: challenge, state });
  const { port, pathname, hostname } = new URL(redirectUri);
  const code = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, redirectUri);
      if (u.pathname !== pathname) return res.end();
      res.end('Tidal connected. You can close this tab.');
      server.close();
      if (u.searchParams.get('state') !== state) return reject(new Error('State mismatch'));
      u.searchParams.get('code') ? resolve(u.searchParams.get('code')) : reject(new Error(`Tidal sign-in: ${u.searchParams.get('error')} ${u.searchParams.get('error_description') ?? ''}`));
    }).listen(port, hostname);
    console.log(`Opening Tidal sign-in. If it doesn't open, visit:\n${url}`);
    exec(`open "${url}"`);
  });
  const token = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier });
  return save(cacheFile, token);
}

async function tokenRequest(params) {
  const res = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  if (!res.ok) throw new Error(`Tidal token request failed: ${res.status} ${await res.text()}`);
  return res.json();
}

async function save(cacheFile, t, oldRefresh) {
  await writeFile(cacheFile, JSON.stringify({ accessToken: t.access_token, refreshToken: t.refresh_token ?? oldRefresh, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000, scope: SCOPES }));
  return t.access_token;
}

// Within one run, the same request always gets the same key, so a retry after a timeout can't add things twice:
// Tidal replays the original response instead. Each run has its own id in the key, because Tidal keeps keys for
// an hour: without it, switching a playlist again soon after an undo got the old reply back (the deleted
// playlist's id) and nothing was created.
export const idempotencyKey = (path, body, runId = '') => crypto.createHash('sha256').update(runId + path + JSON.stringify(body)).digest('hex').slice(0, 64);

export function createTidalWriter({ token, countryCode = 'GB', runId = crypto.randomUUID(), fetchImpl = fetch, timeoutMs = 20000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  async function post(path, body) {
    const url = `${API}${path}?countryCode=${countryCode}`;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/vnd.api+json', Accept: 'application/vnd.api+json', 'Idempotency-Key': idempotencyKey(path, body, runId) };
    for (let attempt = 0; attempt < 5; attempt++) {
      log('POST', path, JSON.stringify(body).slice(0, 200));
      let res;
      try {
        res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
      } catch (err) {
        log('network error', err.message);
        await sleep(2 ** attempt * 1000);
        continue;
      }
      log('->', res.status);
      if (res.status === 429 || res.status >= 500) {
        await sleep((+res.headers?.get?.('retry-after') || 2 ** attempt) * 1000);
        continue;
      }
      if (!res.ok) {
        const err = new Error(`Tidal POST ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
        err.status = res.status;
        throw err;
      }
      return res.status === 204 ? {} : res.json().catch(() => ({}));
    }
    throw new Error(`Tidal POST ${path}: gave up after 5 attempts`);
  }
  const items = (type, ids) => ({ data: ids.map((id) => ({ type, id })) });
  // Tidal refuses a whole batch (409) if any item is already in the collection, for example liked on
  // Tidal before, or added by an earlier run. Then add one at a time and skip the ones already there.
  // Returns exactly which ids were new, for the receipt: undo removes only those, never what you already had.
  async function addToCollection(path, type, ids) {
    try {
      await post(path, items(type, ids));
      return { added: [...ids], alreadyThere: 0 };
    } catch (err) {
      if (err.status !== 409) throw err;
      const added = [];
      let already = 0;
      for (const id of ids) {
        try { await post(path, items(type, [id])); added.push(id); } catch (e) { if (e.status === 409) already++; else throw e; }
      }
      log(`${already} of ${ids.length} already in the collection`);
      return { added, alreadyThere: already };
    }
  }
  return {
    // UNLISTED, so nothing becomes public without the user choosing to.
    async createPlaylist(name, description) {
      const doc = await post('/playlists', { data: { type: 'playlists', attributes: { name: name.slice(0, 250), description: description.slice(0, 500), accessType: 'UNLISTED' } } });
      if (!doc.data?.id) throw new Error('Tidal created a playlist but returned no id');
      return doc.data.id;
    },
    addToPlaylist: (playlistId, ids) => post(`/playlists/${playlistId}/relationships/items`, { ...items('tracks', ids), meta: { onDuplicates: 'SKIP' } }),
    addLikedTracks: (ids) => addToCollection('/userCollectionTracks/me/relationships/items', 'tracks', ids),
    addAlbums: (ids) => addToCollection('/userCollectionAlbums/me/relationships/items', 'albums', ids),
  };
}
