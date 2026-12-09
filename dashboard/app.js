// Streaming Switch dashboard. Plain JavaScript, no build step.
import { scorePlatforms, MIN_VALUES } from './score.js';
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k === 'class' ? (n.className = v) : k.startsWith('on') ? n.addEventListener(k.slice(2), v) : n.setAttribute(k, v);
  for (const k of kids.flat()) n.append(k instanceof Node ? k : document.createTextNode(k ?? ''));
  return n;
};
const GRADES = { exact: 'Exact match', likely: 'Likely match', needs_review: 'Needs review', missing: 'Missing' };
const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
const store = {
  get: (k, d) => JSON.parse(localStorage.getItem(`ss:${k}`) ?? 'null') ?? d,
  set: (k, v) => localStorage.setItem(`ss:${k}`, JSON.stringify(v)),
};

const [results, factors] = await Promise.all([fetch('results.json').then((r) => r.json()), fetch('factors.json').then((r) => r.json())]);
if (results.sample) $('#source-note').textContent = 'Showing sample data. Run the export and compare scripts to see your own library.';

// Coverage
// Decisions are kept in the browser and, when the local server is running, in data/review-decisions.json
// for migration. The file wins if both exist; decisions made before the file existed are copied into it.
const decisions = store.get('decisions', {});
const saveDecisions = () => fetch('decisions', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(Object.entries(decisions).filter(([, v]) => v))) }).catch(() => {});
const saved = await fetch('decisions').then((r) => (r.ok ? r.json() : null)).catch(() => null);
if (saved) { for (const k of Object.keys(decisions)) delete decisions[k]; Object.assign(decisions, saved); store.set('decisions', decisions); }
else if (Object.keys(decisions).length) saveDecisions();
const effectiveGrade = (r) => (r.grade === 'needs_review' && decisions[r.key] === 'accept' ? 'likely' : r.grade === 'needs_review' && decisions[r.key] === 'reject' ? 'missing' : r.grade);
const kept = () => results.results.filter((r) => ['exact', 'likely'].includes(effectiveGrade(r))).length;

function renderCoverage() {
  const counts = Object.fromEntries(Object.keys(GRADES).map((g) => [g, results.results.filter((r) => effectiveGrade(r) === g).length]));
  $('#summary').replaceChildren(...Object.entries(GRADES).map(([g, label]) => el('div', { class: `card ${g}` }, el('div', { class: 'n' }, String(counts[g])), el('div', { class: 'l' }, label))));
  $('#bar').replaceChildren(...Object.keys(GRADES).map((g) => el('span', { class: g, style: `width:${pct(counts[g], results.total)}%`, title: `${GRADES[g]}: ${counts[g]}` })));
  const lists = new Map();
  for (const r of results.results) for (const where of r.in) {
    if (!lists.has(where)) lists.set(where, { total: 0, found: 0, review: 0, missing: 0 });
    const s = lists.get(where); const g = effectiveGrade(r); s.total++;
    if (g === 'exact' || g === 'likely') s.found++; else if (g === 'needs_review') s.review++; else s.missing++;
  }
  $('#by-playlist tbody').replaceChildren(...[...lists].sort((a, b) => b[1].total - a[1].total).map(([name, s]) =>
    el('tr', {}, el('td', {}, name), el('td', {}, String(s.total)), el('td', {}, `${pct(s.found, s.total)}%`), el('td', {}, String(s.review)), el('td', {}, String(s.missing)))));
  const unreadable = (results.library?.playlists ?? []).filter((p) => !p.owned).length;
  $('#unreadable').textContent = unreadable ? `${unreadable} followed playlists couldn't be read, because Spotify only lets personal apps read playlists you own or collaborate on.` : '';
  const albumsLeft = Object.entries(albumSearch).filter(([id, a]) => a.grade === 'needs_review' && !decisions[`album:${id}`]).length;
  $('#review-count').textContent = results.results.filter((r) => r.grade === 'needs_review' && !decisions[r.key]).length + albumsLeft || '';
  renderPlatforms();
}

const trackLabel = (r) => [el('strong', {}, r.title), ' ', el('span', { class: 'meta' }, `${r.artists.join(', ')} · in ${r.in.join(', ')}`)];

function renderReview() {
  $('#review-list').replaceChildren(...results.results.filter((r) => r.grade === 'needs_review').map((r) => {
    const li = el('li', { class: decisions[r.key] === 'accept' ? 'accepted' : decisions[r.key] === 'reject' ? 'rejected' : '' },
      el('div', {}, ...trackLabel(r), el('div', { class: 'meta' }, `Found: ${r.candidate?.title ?? '?'} (${r.reason})`)),
      el('div', {},
        el('button', { class: decisions[r.key] === 'accept' ? 'on' : '', onclick: () => decide(r.key, 'accept') }, 'Close enough'),
        ' ',
        el('button', { class: decisions[r.key] === 'reject' ? 'on' : '', onclick: () => decide(r.key, 'reject') }, 'Not the same')));
    return li;
  }));
}
// Albums Tidal only has in another edition, from the migration's album search (if it has run).
const albumSearch = await fetch('albums.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
function renderAlbumReview() {
  const items = Object.entries(albumSearch).filter(([, a]) => a.grade === 'needs_review');
  $('#album-review').hidden = !items.length;
  $('#album-review-list').replaceChildren(...items.map(([id, a]) => {
    const key = `album:${id}`;
    return el('li', { class: decisions[key] === 'accept' ? 'accepted' : decisions[key] === 'reject' ? 'rejected' : '' },
      el('div', {}, el('strong', {}, a.title), ' ', el('span', { class: 'meta' }, a.artists.join(', ')), el('div', { class: 'meta' }, `Found: ${a.candidate?.title ?? '?'}`)),
      el('div', {},
        el('button', { class: decisions[key] === 'accept' ? 'on' : '', onclick: () => decide(key, 'accept') }, 'Close enough'),
        ' ',
        el('button', { class: decisions[key] === 'reject' ? 'on' : '', onclick: () => decide(key, 'reject') }, 'Not the same')));
  }));
}
function decide(key, value) {
  decisions[key] = decisions[key] === value ? undefined : value;
  store.set('decisions', decisions);
  saveDecisions();
  renderReview(); renderAlbumReview(); renderCoverage(); renderMissing();
}
function renderMissing() {
  $('#missing-list').replaceChildren(...results.results.filter((r) => effectiveGrade(r) === 'missing').map((r) => el('li', {}, el('div', {}, ...trackLabel(r)), el('span', { class: 'meta' }, r.reason))));
}

// Platforms: facts with sources, optional ranking from the user's own weights
const weights = store.get('weights', Object.fromEntries(factors.factors.map((f) => [f.id, 5])));
const friends = store.get('friends', {});
const excluded = store.get('excluded', {});

function valueFor(p, f) {
  if (f.fromResults) return p.isSource ? 100 : p.id === results.target ? pct(kept(), results.total) : null;
  if (f.fromUser) return friends[p.id] ? 1 : 0;
  return p.values?.[f.id]?.value ?? p.values?.[f.id] ?? null;
}
const scores = () => scorePlatforms(factors.platforms, factors.factors, weights, valueFor);

function renderWeights() {
  $('#weights').replaceChildren(...factors.factors.filter((f) => f.scored !== false).map((f) =>
    el('label', {}, `${f.label}: ${weights[f.id]}`, el('input', { type: 'range', min: 0, max: 10, value: weights[f.id], oninput: (e) => { weights[f.id] = +e.target.value; store.set('weights', weights); renderWeights(); renderPlatforms(); } }))));
  $('#weights').hidden = !$('#ranking-on').checked;
}
$('#ranking-on').addEventListener('change', () => { renderWeights(); renderPlatforms(); });

function renderPlatforms() {
  const ranking = $('#ranking-on').checked;
  const sc = scores();
  const rows = [...factors.platforms].filter((p) => !(ranking && excluded[p.id]));
  if (ranking) rows.sort((a, b) => (sc[b.id].score ?? -1) - (sc[a.id].score ?? -1));
  const fmt = (p, f) => {
    if (f.fromUser) return null;
    const v = valueFor(p, f);
    if (v === null) return el('span', { class: 'unknown' }, f.fromResults ? 'not checked' : 'not researched');
    const fact = p.values?.[f.id];
    const shown = fact?.text ?? (f.levels?.[v] ?? `${f.unit === '£' ? '£' : ''}${v}${f.unit === '%' ? '%' : ''}`);
    return fact?.source ? el('div', {}, `${shown} `, el('a', { href: fact.source, target: '_blank', rel: 'noopener' }, `source, checked ${fact.checked}`)) : shown;
  };
  const table = el('table', {},
    el('thead', {}, el('tr', {}, el('th', {}, 'Platform'), ranking ? el('th', {}, 'Your score') : '', ...factors.factors.filter((f) => !f.fromUser).map((f) => el('th', {}, f.label)), el('th', {}, 'Friends on it'), el('th', {}, 'Notes (sourced)'), ranking ? el('th', {}, 'Rule out') : '')),
    el('tbody', {}, ...rows.map((p) => el('tr', {},
      el('td', {}, el('strong', {}, p.name), p.apiNote ? el('div', { class: 'note' }, p.apiNote) : ''),
      ranking ? el('td', { class: 'score' }, sc[p.id].score === null ? el('span', { class: 'unknown' }, 'not enough data') : String(sc[p.id].score)) : '',
      ...factors.factors.filter((f) => !f.fromUser).map((f) => el('td', {}, fmt(p, f))),
      el('td', {}, el('input', { type: 'checkbox', ...(friends[p.id] ? { checked: '' } : {}), onchange: (e) => { friends[p.id] = e.target.checked; store.set('friends', friends); renderPlatforms(); } })),
      el('td', {}, p.notes?.length ? p.notes.map((n) => el('div', {}, `${n.text} `, el('a', { href: n.source, target: '_blank', rel: 'noopener' }, `source, checked ${n.checked}`))) : el('span', { class: 'unknown' }, 'not yet researched')),
      ranking ? el('td', {}, el('input', { type: 'checkbox', onchange: () => { excluded[p.id] = true; store.set('excluded', excluded); renderPlatforms(); } })) : '',
    ))));
  const cleared = Object.keys(excluded).length && ranking ? el('button', { onclick: () => { for (const k in excluded) delete excluded[k]; store.set('excluded', excluded); renderPlatforms(); } }, `Show ruled-out platforms (${Object.keys(excluded).length})`) : '';
  const skipped = ranking ? Object.values(sc)[0]?.skipped ?? [] : [];
  const skipNote = skipped.length ? el('p', { class: 'note' }, `Not in the score yet, because fewer than ${MIN_VALUES} platforms have a value: ${skipped.join(', ')}.`) : '';
  $('#platform-table').replaceChildren(skipNote, table, cleared);
}

renderWeights(); renderReview(); renderAlbumReview(); renderMissing(); renderCoverage();

// Q&A over the facts. The server answers from factors.json only and returns the cited sources.
$('#ask-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const out = $('#ask-answer');
  const question = $('#ask-input').value.trim();
  if (!question) return;
  out.replaceChildren(el('p', { class: 'note' }, 'Checking the facts...'));
  const r = await fetch('ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }) })
    .then(async (res) => ({ ok: res.ok, body: await res.json().catch(() => ({ error: 'No answer' })) }))
    .catch(() => ({ ok: false, body: { error: 'Could not reach the server.' } }));
  if (!r.ok) return out.replaceChildren(el('p', { class: 'note' }, r.body.error));
  const a = r.body;
  out.replaceChildren(
    el('p', {}, a.refused ? 'The model declined to answer.' : a.answer),
    a.unsupportedNumbers?.length ? el('p', { class: 'note' }, `Check this: ${a.unsupportedNumbers.join(', ')} is not in a cited fact.`) : '',
    el('p', { class: 'disclaimer' }, 'For demonstration only. Facts may be out of date: check the sources before deciding.'),
    a.cited.length ? el('ul', { class: 'list' }, ...a.cited.map((c) => el('li', {}, el('a', { href: c.source, target: '_blank', rel: 'noopener' }, c.id), ` checked ${c.checked}`))) : '',
  );
});
