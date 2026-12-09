// Tidal catalogue search with app-only (client credentials) keys. No Tidal account needed.
import { isoDurationToMs } from './matcher.js';

const API = 'https://openapi.tidal.com/v2';
const TOKEN_URL = 'https://auth.tidal.com/v1/oauth2/token';

const DEBUG = !!process.env.DEBUG;
const log = (...a) => DEBUG && console.error('[tidal]', ...a);
const withTimeout = (ms) => AbortSignal.timeout(ms);

export function createTidalClient({ clientId, clientSecret, countryCode = 'GB', fetchImpl = fetch, timeoutMs = 15000 }) {
  let token = null;
  let searchFailures = 0;
  let expires = 0;

  async function auth() {
    if (token && Date.now() < expires - 60000) return token;
    log('requesting token');
    const res = await fetchImpl(TOKEN_URL, {
      signal: withTimeout(timeoutMs),
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}` },
      body: new URLSearchParams({ grant_type: 'client_credentials' }),
    });
    if (!res.ok) throw new Error(`Tidal token failed: ${res.status} ${await res.text()}`);
    const j = await res.json();
    token = j.access_token;
    expires = Date.now() + (j.expires_in ?? 3600) * 1000;
    return token;
  }

  async function get(path, params) {
    const url = new URL(API + path);
    for (const [k, v] of Object.entries({ countryCode, ...params })) url.searchParams.set(k, v);
    for (let attempt = 0; attempt < 5; attempt++) {
      log('GET', String(url));
      const res = await fetchImpl(url, { signal: withTimeout(timeoutMs), headers: { Authorization: `Bearer ${await auth()}`, Accept: 'application/vnd.api+json' } });
      log('->', res.status);
      if (res.status === 429) {
        const wait = (+res.headers?.get?.('retry-after') || 2 ** attempt) * 1000;
        console.error(`\nTidal rate limit, waiting ${wait / 1000}s`);
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      if (!res.ok) throw new Error(`Tidal ${path}: ${res.status} ${await res.text()}`);
      return res.json();
    }
    throw new Error(`Tidal ${path}: rate limited`);
  }

  // JSON:API document to plain tracks, resolving artist names from `included`.
  function toTracks(doc) {
    const artistNames = new Map((doc.included ?? []).filter((r) => r.type === 'artists').map((r) => [r.id, r.attributes?.name]));
    const data = Array.isArray(doc.data) ? doc.data : [];
    return data.filter((r) => r.type === 'tracks').map((r) => ({
      tidalId: r.id,
      title: [r.attributes?.title, r.attributes?.version].filter(Boolean).join(' - '),
      artists: (r.relationships?.artists?.data ?? []).map((a) => artistNames.get(a.id)).filter(Boolean),
      durationMs: isoDurationToMs(r.attributes?.duration),
      isrc: r.attributes?.isrc ?? null,
    }));
  }

  return {
    // Albums by barcode (UPC/EAN), for copying saved albums. Returns Tidal album ids.
    async albumsByBarcode(upc) {
      const doc = await get('/albums', { 'filter[barcodeId]': upc });
      return (Array.isArray(doc.data) ? doc.data : []).filter((r) => r.type === 'albums').map((r) => ({ tidalId: r.id, title: r.attributes?.title }));
    },
    // Album search by text, for albums whose barcode differs on Tidal (often a different regional edition).
    async searchAlbums(query) {
      const q = query.replace(/\s+/g, ' ').trim();
      const doc = await get('/searchResults', { 'filter[query]': q, include: 'albums' });
      const result = Array.isArray(doc.data) ? doc.data[0] : doc.data;
      const ids = (result?.relationships?.albums?.data ?? []).map((r) => r.id).slice(0, 10);
      if (!ids.length) return [];
      const albums = await get('/albums', { 'filter[id]': ids.join(','), include: 'artists' });
      const names = new Map((albums.included ?? []).filter((r) => r.type === 'artists').map((r) => [r.id, r.attributes?.name]));
      return (Array.isArray(albums.data) ? albums.data : []).map((r) => ({
        tidalId: r.id,
        title: r.attributes?.title ?? '',
        artists: (r.relationships?.artists?.data ?? []).map((a) => names.get(a.id)).filter(Boolean),
        tracks: r.attributes?.numberOfItems ?? null,
      }));
    },
    async byIsrc(isrc) {
      return toTracks(await get('/tracks', { 'filter[isrc]': isrc, include: 'artists' }));
    },
    // Tidal moved the query out of the path in mid-2026 (the old /searchResults/{query} form now returns
    // 400 INVALID_RESOURCE_ID). See github.com/orgs/tidal-music/discussions/366.
    async search(query) {
      if (searchFailures >= 5) throw new Error('Search disabled after 5 failures');
      const q = query.replace(/\s+/g, ' ').trim();
      try {
        const doc = await get('/searchResults', { 'filter[query]': q, include: 'tracks' });
        const result = Array.isArray(doc.data) ? doc.data[0] : doc.data;
        const ids = (result?.relationships?.tracks?.data ?? []).map((r) => r.id).slice(0, 10);
        searchFailures = 0;
        if (!ids.length) return [];
        return toTracks(await get('/tracks', { 'filter[id]': ids.join(','), include: 'artists' }));
      } catch (err) {
        searchFailures++;
        throw new Error(`Search failed: ${err.message.slice(0, 200)}`);
      }
    },
    get searchFailures() { return searchFailures; },
  };
}
