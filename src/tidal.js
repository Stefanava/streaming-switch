// Tidal catalogue search with app-only (client credentials) keys. No Tidal account needed.
import { isoDurationToMs } from './matcher.js';

const API = 'https://openapi.tidal.com/v2';
const TOKEN_URL = 'https://auth.tidal.com/v1/oauth2/token';

export function createTidalClient({ clientId, clientSecret, countryCode = 'GB', fetchImpl = fetch }) {
  let token = null;
  let expires = 0;

  async function auth() {
    if (token && Date.now() < expires - 60000) return token;
    const res = await fetchImpl(TOKEN_URL, {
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
      const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${await auth()}`, Accept: 'application/vnd.api+json' } });
      if (res.status === 429) { await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt)); continue; }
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
    async search(query) {
      const ids = await get(`/searchResults/${encodeURIComponent(query)}/relationships/tracks`, {});
      const trackIds = (ids.data ?? []).slice(0, 10).map((r) => r.id);
      if (!trackIds.length) return [];
      return toTracks(await get('/tracks', { 'filter[id]': trackIds.join(','), include: 'artists' }));
    },
  };
}
