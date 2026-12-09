// Streaming Switch dashboard. Plain JavaScript, no build step.
import { scorePlatforms, MIN_VALUES } from './score.js';
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k === 'class' ? (n.className = v) : k.startsWith('on') ? n.addEventListener(k.slice(2), v) : n.setAttribute(k, v);
  for (const k of kids.flat()) n.append(k instanceof Node ? k : document.createTextNode(k ?? ''));
  return n;
};
// Names come from the data, so nothing here is tied to Spotify or Tidal. The target defaults to Tidal, the only one so far.
const targetId = () => results.target ?? 'tidal';
const targetName = () => factors.platforms.find((p) => p.id === targetId())?.name ?? 'the new platform';
const sourceName = () => factors.platforms.find((p) => p.isSource)?.name ?? 'your current platform';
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
  const groups = { kept: counts.exact + counts.likely, call: counts.needs_review, missing: counts.missing };
  const target = targetName();
  const labels = { kept: `On ${target} (exact or likely)`, call: 'Need your call', missing: `Not on ${target}` };
  $('#kept-line').textContent = `You'd keep ${pct(groups.kept, results.total)}% of your music`;
  $('#summary').replaceChildren(...Object.entries(groups).map(([g, n]) => el('div', { class: g, 'data-count': g }, el('div', { class: 'n' }, n.toLocaleString('en-GB')), el('div', { class: 'l' }, labels[g]))));
  $('#bar').setAttribute('aria-label', `${groups.kept} on ${target}, ${groups.call} need your call, ${groups.missing} missing, of ${results.total}`);
  $('#bar').replaceChildren(...Object.keys(groups).map((g) => el('span', { class: g, style: `width:${(groups[g] / (results.total || 1)) * 100}%` })));
  const lists = new Map();
  for (const r of results.results) for (const where of r.in) {
    if (!lists.has(where)) lists.set(where, { total: 0, found: 0, review: 0, missing: 0 });
    const s = lists.get(where); const g = effectiveGrade(r); s.total++;
    if (g === 'exact' || g === 'likely') s.found++; else if (g === 'needs_review') s.review++; else s.missing++;
  }
  $('#by-playlist tbody').replaceChildren(...[...lists].sort((a, b) => b[1].total - a[1].total).map(([name, s]) =>
    el('tr', {}, el('td', {}, name), el('td', {}, String(s.total)), el('td', {}, `${pct(s.found, s.total)}%`), el('td', {}, String(s.review)), el('td', {}, String(s.missing)))));
  const unreadable = (results.library?.playlists ?? []).filter((p) => !p.owned).length;
  $('#unreadable').textContent = unreadable ? `${unreadable} followed playlists couldn't be read, because ${sourceName()} only lets personal apps read playlists you own or collaborate on.` : '';
  $('#review-count').textContent = callsLeft() || '';
  renderPlatforms();
}

const callButtons = (key) => el('div', { class: 'calls' },
  el('button', { type: 'button', 'aria-pressed': String(decisions[key] === 'accept'), onclick: () => decide(key, 'accept') }, 'Close enough'),
  ' ',
  el('button', { type: 'button', 'aria-pressed': String(decisions[key] === 'reject'), onclick: () => decide(key, 'reject') }, 'Not the same'));
// Calls still to make in step 2: tracks and albums where only another version exists, not yet decided.
const callsLeft = () => results.results.filter((r) => r.grade === 'needs_review' && !decisions[r.key]).length
  + Object.entries(albumSearch).filter(([id, a]) => a.grade === 'needs_review' && !decisions[`album:${id}`]).length;
const trackLabel = (r) => [el('strong', {}, r.title), ' ', el('span', { class: 'meta' }, `${r.artists.join(', ')} · in ${r.in.join(', ')}`)];

function renderReview() {
  $('#review-list').replaceChildren(...results.results.filter((r) => r.grade === 'needs_review').map((r) => {
      return el('li', {},
      el('div', {}, ...trackLabel(r), el('div', { class: 'meta' }, `${targetName()} has: ${r.candidate?.title ?? '?'} (${r.reason})`)),
      callButtons(r.key));
  }));
}
// Albums the target platform only has in another edition, from the migration's album search (if it has run).
const albumSearch = await fetch('albums.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
function renderAlbumReview() {
  const items = Object.entries(albumSearch).filter(([, a]) => a.grade === 'needs_review');
  $('#album-review').hidden = !items.length;
  $('#album-review-list').replaceChildren(...items.map(([id, a]) => {
    const key = `album:${id}`;
    return el('li', {},
      el('div', {}, el('strong', {}, a.title), ' ', el('span', { class: 'meta' }, a.artists.join(', ')), el('div', { class: 'meta' }, `${targetName()} has: ${a.candidate?.title ?? '?'}`)),
      callButtons(key));
  }));
}
function decide(key, value) {
  decisions[key] = decisions[key] === value ? undefined : value;
  store.set('decisions', decisions);
  saveDecisions();
  renderReview(); renderAlbumReview(); renderCoverage(); renderMissing(); updateNav();
}
function renderMissing() {
  $('#missing-list').replaceChildren(...results.results.filter((r) => effectiveGrade(r) === 'missing').map((r) => el('li', {}, ...trackLabel(r), r.reason && r.reason !== 'Not found' ? el('div', { class: 'meta' }, r.reason) : '')));
}

// Platforms: facts with sources, optional ranking from the user's own weights
const weights = store.get('weights', Object.fromEntries(factors.factors.map((f) => [f.id, 5])));
const friends = store.get('friends', {});
const excluded = store.get('excluded', {});

function valueFor(p, f) {
  if (f.fromResults) return p.isSource ? 100 : p.id === targetId() ? pct(kept(), results.total) : null;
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
      el('td', { class: 'name' }, el('strong', {}, p.name), p.id === targetId() ? el('div', {}, el('a', { href: '#music', class: 'check-link', onclick: () => store.set('checked', targetId()) }, 'Check my music'))
        : el('div', { class: 'note' }, p.isSource ? 'Your current library' : p.apiNote ? `Music check not available yet. ${p.apiNote}` : 'Music check not available yet')),
      ranking ? el('td', { class: 'score' }, sc[p.id].score === null ? el('span', { class: 'unknown' }, 'not enough data') : String(sc[p.id].score)) : '',
      ...factors.factors.filter((f) => !f.fromUser).map((f) => el('td', {}, fmt(p, f))),
      el('td', {}, el('input', { type: 'checkbox', 'aria-label': `Friends on ${p.name}`, ...(friends[p.id] ? { checked: '' } : {}), onchange: (e) => { friends[p.id] = e.target.checked; store.set('friends', friends); renderPlatforms(); } })),
      el('td', { class: 'notes' }, p.notes?.length ? p.notes.map((n) => el('div', {}, `${n.text} `, el('a', { href: n.source, target: '_blank', rel: 'noopener' }, `source, checked ${n.checked}`))) : el('span', { class: 'unknown' }, 'not yet researched')),
      ranking ? el('td', {}, el('input', { type: 'checkbox', 'aria-label': `Rule out ${p.name}`, onchange: () => { excluded[p.id] = true; store.set('excluded', excluded); renderPlatforms(); } })) : '',
    ))));
  const cleared = Object.keys(excluded).length && ranking ? el('button', { onclick: () => { for (const k in excluded) delete excluded[k]; store.set('excluded', excluded); renderPlatforms(); } }, `Show ruled-out platforms (${Object.keys(excluded).length})`) : '';
  const skipped = ranking ? Object.values(sc)[0]?.skipped ?? [] : [];
  const skipNote = skipped.length ? el('p', { class: 'note' }, `Not in the score yet, because fewer than ${MIN_VALUES} platforms have a value: ${skipped.join(', ')}.`) : '';
  $('#platform-table').replaceChildren(skipNote, table, cleared);
}

renderWeights(); renderReview(); renderAlbumReview(); renderMissing(); renderCoverage();
for (const n of document.querySelectorAll('.target-name')) n.textContent = targetName();
for (const n of document.querySelectorAll('.source-name')) n.textContent = sourceName();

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

// Steps. Each step is its own view; calls made in step 2 are kept, so going back loses nothing.
// A step opens only once the one before it is done: Your music after you pick a platform to check in step 1,
// Switch once every call in step 2 is made. A locked step can't be reached from the nav or by typing its address.
const STEPS = ['compare', 'music', 'switch'];
const LOCKED_WHY = { music: 'Pick a platform to check in step 1 first', switch: 'Make every call in step 2 first' };
const unlocked = (step) => step === 'compare' || (store.get('checked') === targetId() && (step === 'music' || callsLeft() === 0));
function updateNav() {
  for (const a of document.querySelectorAll('[data-step]')) {
    const open = unlocked(a.dataset.step);
    a.classList.toggle('locked', !open);
    if (open) { a.removeAttribute('aria-disabled'); a.removeAttribute('title'); } else { a.setAttribute('aria-disabled', 'true'); a.title = LOCKED_WHY[a.dataset.step]; }
    a.querySelector('.why')?.remove();
    if (!open) a.append(el('span', { class: 'why sr-only' }, ` (locked: ${LOCKED_WHY[a.dataset.step].toLowerCase()})`));
  }
  const left = callsLeft();
  const go = $('#to-switch');
  go.classList.toggle('locked', left > 0);
  if (left) go.setAttribute('aria-disabled', 'true'); else go.removeAttribute('aria-disabled');
  const albums = Object.entries(albumSearch).filter(([id, x]) => x.grade === 'needs_review' && !decisions[`album:${id}`]).length;
  const split = albums ? ` (${left - albums} ${left - albums === 1 ? 'track' : 'tracks'}, ${albums} ${albums === 1 ? 'album' : 'albums'})` : '';
  $('#to-switch-why').textContent = left ? `Make the ${left} ${left === 1 ? 'call' : 'calls'} below first${split}. Anything you say isn't the same stays on ${sourceName()} only.` : '';
}
// Locked links do nothing when clicked.
document.addEventListener('click', (e) => { if (e.target.closest('a[aria-disabled="true"]')) e.preventDefault(); });
function showStep() {
  let step = STEPS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'compare';
  while (!unlocked(step)) step = STEPS[STEPS.indexOf(step) - 1]; // fall back to the furthest step that's open
  if (location.hash && location.hash.slice(1) !== step) history.replaceState(null, '', `#${step}`);
  updateNav();
  for (const s of document.querySelectorAll('[data-stage]')) s.hidden = s.dataset.stage !== step;
  for (const a of document.querySelectorAll('[data-step]')) {
    const i = STEPS.indexOf(a.dataset.step);
    if (a.dataset.step === step) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
    a.classList.toggle('done', i < STEPS.indexOf(step));
  }
  document.title = `${{ compare: 'Compare platforms', music: 'Your music', switch: 'Switch' }[step]} · Streaming Switch`;
  if (step === 'switch') loadPreview();
}
// Moving between steps puts focus at the top of the new step, so screen readers start there.
addEventListener('hashchange', () => { showStep(); $('#main').focus({ preventScroll: true }); scrollTo(0, 0); });

// Switch. The preview is a fresh dry run with your current calls. Nothing is added until you agree and press Switch;
// the results only appear after that. The server runs the same add-only migration as npm run migrate -- --apply.
const job = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) })).catch(() => ({ ok: false, body: { error: 'Could not reach the server.' } }));
// While a job runs, its status line shows a spinner and the latest step, and is announced politely.
async function waitForJob(out = $('#switch-status')) {
  out.classList.add('busy');
  try {
    for (;;) {
      const s = await fetch('switch').then((r) => r.json()).catch(() => ({ state: 'failed', error: 'Could not reach the server.' }));
      if (s.state !== 'running') return s;
      out.textContent = s.step || 'Working...';
      await new Promise((r) => setTimeout(r, 1500));
    }
  } finally { out.classList.remove('busy'); }
}
// What to copy. Everything by default; untick parts, or pick one small playlist to try it first.
let plan = null;
const chosen = { playlists: new Set(), liked: true, albums: true };
// Parts an earlier switch already finished start unticked, so a repeat run doesn't add nothing (and leave
// nothing to undo). You can still tick one: it adds only what's new, and duplicates are skipped.
const fresh = () => ({ playlists: plan.playlists.filter((p) => !p.alreadyMoved), liked: !plan.liked.alreadyMoved && plan.liked.targetIds.length > 0, albums: !plan.albums.alreadyMoved && plan.albums.targetIds.length > 0 });
const everything = () => { if (!plan) return false; const f = fresh(); return chosen.liked === f.liked && chosen.albums === f.albums && chosen.playlists.size === f.playlists.length && f.playlists.every((p) => chosen.playlists.has(p.spotifyId)); };
const movedNote = (x) => (x.alreadyMoved ? `, already on ${targetName()}` : '');
function selectionCounts() {
  const pls = plan.playlists.filter((p) => chosen.playlists.has(p.spotifyId));
  return { playlists: pls.length, playlistTracks: pls.reduce((n, p) => n + p.targetIds.length, 0), playlistSkipped: pls.reduce((n, p) => n + p.skipped.length, 0),
    liked: chosen.liked ? plan.liked.targetIds.length : 0, likedSkipped: chosen.liked ? plan.liked.skipped.length : 0,
    albums: chosen.albums ? plan.albums.targetIds.length : 0, albumsSkipped: chosen.albums ? plan.albums.skipped.length : 0 };
}
const box = (label, checked, onchange, extra = {}) => el('label', { class: 'check' }, el('input', { type: 'checkbox', ...(checked ? { checked: '' } : {}), onchange, ...extra }), label);
function renderPlan() {
  // Redrawn on every tick, so keep keyboard focus and the open playlist list where they were.
  const inputs = () => [...$('#plan').querySelectorAll('input')];
  const focused = inputs().indexOf(document.activeElement);
  const open = $('#plan details')?.open;
  const c = selectionCounts();
  const t = targetName();
  const movedPl = plan.playlists.filter((p) => p.alreadyMoved).length;
  const moved = [movedPl ? `${movedPl} ${movedPl === 1 ? 'playlist' : 'playlists'}` : '', plan.liked.alreadyMoved ? 'liked songs' : '', plan.albums.alreadyMoved ? 'saved albums' : ''].filter(Boolean);
  const allMoved = !fresh().playlists.length && !fresh().liked && !fresh().albums;
  $('#plan').replaceChildren(
    allMoved ? el('p', { class: 'all-moved' }, `Everything here is already on ${t}, so there's nothing new to add. Change a call in step 2 or tick something below to send it again.`) : '',
    box(`Copy everything not yet on ${t}`, everything(), (e) => { const on = e.target.checked, f = fresh(); chosen.liked = on && f.liked; chosen.albums = on && f.albums; chosen.playlists = new Set(on ? f.playlists.map((p) => p.spotifyId) : []); renderPlan(); }, { id: 'copy-all' }),
    moved.length ? el('p', { class: 'note' }, `Already on ${t} from an earlier switch, so left out: ${moved.join(', ')}. Tick one below to send it again; only what's new is added.${plan.checkedLive ? '' : ` This is from saved progress: you're not signed in to ${t}, so it couldn't be checked. Switching checks again after you sign in.`}`) : '',
    el('fieldset', { class: 'choose' }, el('legend', {}, 'Or choose'),
      box(`Liked songs (${plan.liked.targetIds.length}${movedNote(plan.liked)})`, chosen.liked, (e) => { chosen.liked = e.target.checked; renderPlan(); }),
      box(`Saved albums (${plan.albums.targetIds.length}${movedNote(plan.albums)})`, chosen.albums, (e) => { chosen.albums = e.target.checked; renderPlan(); }),
      el('details', {}, el('summary', {}, `Playlists: ${chosen.playlists.size} of ${plan.playlists.length} chosen`),
        el('p', { class: 'note' }, 'Trying it out? Untick everything, then pick one small playlist.'),
        el('div', { class: 'pl-list' }, ...plan.playlists.map((p) => box(`${p.name} (${p.targetIds.length}${movedNote(p)})`, chosen.playlists.has(p.spotifyId), (e) => { e.target.checked ? chosen.playlists.add(p.spotifyId) : chosen.playlists.delete(p.spotifyId); renderPlan(); }))))),
    el('div', { class: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Part'), el('th', { scope: 'col' }, 'Would add'), el('th', { scope: 'col' }, 'Left out'))),
      el('tbody', {},
        el('tr', {}, el('td', {}, 'Playlists'), el('td', {}, `${c.playlists} playlists, ${c.playlistTracks} tracks`), el('td', {}, `${c.playlistSkipped} not on ${t}`)),
        el('tr', {}, el('td', {}, 'Liked songs'), el('td', {}, `${c.liked} tracks`), el('td', {}, `${c.likedSkipped} not on ${t}`)),
        el('tr', {}, el('td', {}, 'Saved albums'), el('td', {}, `${c.albums} albums`), el('td', {}, `${c.albumsSkipped} not on ${t}`))))),
    el('p', { class: 'note' }, `Not copied: ${plan.notCopied?.playlists?.length ?? 0} playlists you follow but don't own, and followed artists.`),
  );
  if (open) $('#plan details').open = true;
  if (focused > -1) inputs()[focused]?.focus();
  updateGo();
}
// Back to the preview without leaving the page: after a switch ("Switch more") or an undo ("Move it back").
// Nothing is added until you tick the agreement and press Switch, as before.
let preselect = null;
function showPreview(select = null, { focus = true } = {}) {
  preselect = select;
  $('#switch-done').hidden = true;
  $('#switch-preview').hidden = false;
  $('#switch-heading').textContent = "Here's what switching would do";
  $('#agree').checked = false;
  chosen.init = false;
  loadPreview();
  if (!focus) return;
  $('#switch-heading').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  $('#switch-heading').setAttribute('tabindex', '-1');
  $('#switch-heading').focus({ preventScroll: true });
}
$('#switch-more').addEventListener('click', () => showPreview());
async function loadPreview() {
  loadReceipts();
  if (!$('#switch-done').hidden) return;
  $('#plan').replaceChildren(el('p', { class: 'note busy', role: 'status' }, 'Working out what would be added, using your calls...'));
  const started = await job('plan');
  const s = started.ok ? await waitForJob() : null;
  if (s?.state === 'failed') $('#switch-status').textContent = s.error;
  else $('#switch-status').textContent = started.ok ? '' : started.body.error ?? '';
  plan = await fetch('plan.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!plan?.counts) { plan = null; updateGo(); return $('#plan').replaceChildren(el('p', { class: 'note' }, 'No preview yet. Run npm run migrate in the project folder, then come back.')); }
  if (!chosen.init) {
    const f = fresh();
    if (preselect) { // "Move it back" after an undo: tick exactly what was removed
      const there = new Set(plan.playlists.map((p) => p.spotifyId));
      chosen.playlists = new Set(preselect.playlists.filter((id) => there.has(id)));
      chosen.liked = preselect.liked; chosen.albums = preselect.albums;
      preselect = null;
    } else { chosen.playlists = new Set(f.playlists.map((p) => p.spotifyId)); chosen.liked = f.liked; chosen.albums = f.albums; }
    chosen.init = true;
  }
  renderPlan();
}
const nothingChosen = () => !plan || (!chosen.liked && !chosen.albums && !chosen.playlists.size);
const updateGo = () => { $('#switch-go').disabled = !$('#agree').checked || nothingChosen(); };
$('#agree').addEventListener('change', updateGo);
$('#switch-go').addEventListener('click', async () => {
  $('#switch-go').disabled = true;
  $('#switch-status').textContent = `Starting. A ${targetName()} sign-in tab will open.`;
  $('#switch-go').setAttribute('aria-busy', 'true');
  const c = selectionCounts();
  const started = await job('switch', { agree: true, selection: { playlists: everything() ? 'all' : [...chosen.playlists], liked: chosen.liked, albums: chosen.albums } });
  if (!started.ok) { $('#switch-status').textContent = started.body.error ?? 'Could not start.'; return updateGo(); }
  const s = await waitForJob();
  $('#switch-go').removeAttribute('aria-busy');
  if (s.state !== 'done') { $('#switch-status').textContent = s.error ?? 'Switch stopped.'; return updateGo(); }
  const of = (n, left) => `${n} of ${n + left} (${pct(n, n + left)}%)`;
  $('#done-counts').replaceChildren(...[
    ['Playlist tracks', of(c.playlistTracks, c.playlistSkipped)],
    ['Liked songs', of(c.liked, c.likedSkipped)],
    ['Albums', of(c.albums, c.albumsSkipped)],
  ].filter((_, i) => [c.playlists, c.liked, c.albums][i]).map(([l, n]) => el('div', {}, el('div', { class: 'n' }, n), el('div', { class: 'l' }, l))));
  $('#switch-preview').hidden = true;
  $('#switch-done').hidden = false;
  $('#switch-heading').textContent = `Your library is on ${targetName()}`;
  $('#switch-status').textContent = '';
  loadReceipts();
});

// Undo. Each switch keeps a receipt of what it added, and undo removes only that. The preview lists it all,
// and nothing is removed until you tick the box and confirm.
async function loadReceipts() {
  const receipts = await fetch('receipts').then((r) => (r.ok ? r.json() : [])).catch(() => []);
  $('#undo').hidden = !receipts.length;
  $('#undo-list').replaceChildren(...receipts.map((r) => {
    const when = r.legacy ? 'Before undo was added' : new Date(r.id).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    const what = `${r.playlists.length} playlists, ${r.liked} liked songs, ${r.albums} albums`;
    if (r.undone) return el('li', {}, el('div', {}, el('strong', {}, when), el('div', { class: 'meta' }, `${what} · undone`)));
    const detail = el('div', { class: 'undo-detail', hidden: '' },
      el('p', {}, 'This would remove from ', targetName(), ':'),
      el('ul', {}, ...r.playlists.map((p) => el('li', {}, `Playlist "${p.name}"${p.tracks ? ` (${p.tracks} tracks)` : ''}, deleted`)),
        r.liked ? el('li', {}, `${r.liked} liked songs that weren't liked before`) : '',
        r.albums ? el('li', {}, `${r.albums} saved albums that weren't saved before`) : ''),
      r.legacy ? el('p', { class: 'note' }, 'This switch ran before receipts existed, so only the playlists it created can be undone. Its liked songs and albums stay, because nothing recorded which were new.') : '',
      el('p', { class: 'note' }, "Anything you had before stays. Undo can't be undone, but you can run Switch again."),
      (() => {
        const agree = el('input', { type: 'checkbox' });
        const go = el('button', { type: 'button', class: 'danger', disabled: '' }, `Remove from ${targetName()}`);
        const status = el('p', { class: 'note', 'aria-live': 'polite' });
        agree.addEventListener('change', () => { go.disabled = !agree.checked; });
        go.addEventListener('click', async () => {
          go.disabled = true;
          go.setAttribute('aria-busy', 'true');
          go.textContent = 'Removing...';
          status.textContent = `Starting. A ${targetName()} sign-in tab may open.`;
          status.classList.add('busy');
          const started = await job('undo', { agree: true, id: r.id });
          const idle = () => { go.removeAttribute('aria-busy'); go.textContent = `Remove from ${targetName()}`; status.classList.remove('busy'); };
          if (!started.ok) { idle(); status.textContent = started.body.error ?? 'Could not start.'; go.disabled = false; return; }
          const s = await waitForJob(status);
          idle();
          status.textContent = s.state === 'done' ? 'Undone.' : s.error ?? 'Undo stopped. Running it again carries on where it stopped.';
          if (s.state !== 'done') { go.disabled = false; return; }
          // After an undo, what was removed counts as not moved again. Offer to move it straight back.
          const removed = [r.playlists.length ? `${r.playlists.length} ${r.playlists.length === 1 ? 'playlist' : 'playlists'}` : '', r.liked ? `${r.liked} liked songs` : '', r.albums ? `${r.albums} albums` : ''].filter(Boolean).join(', ');
          const back = el('button', { type: 'button', class: 'primary' }, `Move it back to ${targetName()}`);
          back.addEventListener('click', () => { $('#undo-done').hidden = true; showPreview({ playlists: r.playlists.map((p) => p.spotifyId).filter(Boolean), liked: r.liked > 0, albums: r.albums > 0 }); });
          $('#undo-done').replaceChildren(el('p', {}, `Undone: removed ${removed} from ${targetName()}.`), back);
          $('#undo-done').hidden = false;
          showPreview(null, { focus: false }); back.focus();
        });
        return el('div', { class: 'undo-confirm' }, el('label', { class: 'check' }, agree, `I understand this removes these from ${targetName()}`), go, status);
      })());
    const toggle = el('button', { type: 'button', 'aria-expanded': 'false' }, 'Undo...');
    toggle.addEventListener('click', () => { detail.hidden = !detail.hidden; toggle.setAttribute('aria-expanded', String(!detail.hidden)); });
    return el('li', { class: 'undo-item' }, el('div', {}, el('strong', {}, when), el('div', { class: 'meta' }, what)), toggle, detail);
  }));
}

showStep(); // last, so everything the steps use is defined when the page opens on #switch
