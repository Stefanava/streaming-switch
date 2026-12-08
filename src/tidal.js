// Tidal catalogue search with app-only (client credentials) keys. No Tidal account needed.
import { isoDurationToMs } from './matcher.js';

const API = 'https://openapi.tidal.com/v2';
const TOKEN_URL = 'https://auth.tidal.com/v1/oauth2/token';

const DEBUG = !!process.env.DEBUG;
const log = (...a) => DEBUG && console.error('[tidal]', ...a);
const withTimeout = (ms) => AbortSignal.timeout(ms);

export function createTidalClient({ clientId, clientSecret, countryCode = 'GB', fetchImpl = fetch, timeoutMs = 15000 }) {
  let token = null;
  let workingForm = null;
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
    async byIsrc(isrc) {
      return toTracks(await get('/tracks', { 'filter[isrc]': isrc, include: 'artists' }));
    },
    // Tidal's search endpoint has rejected some query forms with 400 INVALID_RESOURCE_ID, so try a few
    // and remember the first that works. A failed search returns no candidates rather than stopping the run.
    async search(query) {
      const q = query.replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
      const forms = [
        async () => {
          const doc = await get(`/searchResults/${encodeURIComponent(q)}`, { include: 'tracks' });
          return (doc.data?.relationships?.tracks?.data ?? []).map((r) => r.id);
        },
        async () => {
          const doc = await get(`/searchResults/${encodeURIComponent(q)}/relationships/tracks`, {});
          return (doc.data ?? []).map((r) => r.id);
        },
      ];
      if (workingForm === null && searchFailures >= 5) throw new Error('Search disabled after 5 failures in a row');
      const order = workingForm === null ? forms.map((_, i) => i) : [workingForm];
      let lastError = null;
      for (const i of order) {
        try {
          const ids = (await forms[i]()).slice(0, 10);
          workingForm = i;
          if (!ids.length) return [];
          return toTracks(await get('/tracks', { 'filter[id]': ids.join(','), include: 'artists' }));
        } catch (err) {
          lastError = err;
          log(`search form ${i} failed:`, err.message);
        }
      }
      searchFailures++;
      throw new Error(`Search failed: ${lastError?.message?.slice(0, 200)}`);
    },
    get searchFailures() { return searchFailures; },
  };
}
