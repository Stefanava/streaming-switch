// Streaming Switch dashboard. Plain JavaScript, no build step.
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
const decisions = store.get('decisions', {});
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
  $('#review-count').textContent = results.results.filter((r) => r.grade === 'needs_review' && !decisions[r.key]).length || '';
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
function decide(key, value) {
  decisions[key] = decisions[key] === value ? undefined : value;
  store.set('decisions', decisions);
  renderReview(); renderCoverage(); renderMissing();
}
function renderMissing() {
  $('#missing-list').replaceChildren(...results.results.filter((r) => effectiveGrade(r) === 'missing').map((r) => el('li', {}, el('div', {}, ...trackLabel(r)), el('span', { class: 'meta' }, r.reason))));
}
$('#export-decisions').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(decisions, null, 2)], { type: 'application/json' });
  el('a', { href: URL.createObjectURL(blob), download: 'review-decisions.json' }).click();
});

// Platforms: facts with sources, optional ranking from the user's own weights
const weights = store.get('weights', Object.fromEntries(factors.factors.map((f) => [f.id, 5])));
const friends = store.get('friends', {});
const excluded = store.get('excluded', {});

function valueFor(p, f) {
  if (f.fromResults) return p.isSource ? 100 : p.id === results.target ? pct(kept(), results.total) : null;
  if (f.fromUser) return friends[p.id] ? 1 : 0;
  return p.values?.[f.id]?.value ?? p.values?.[f.id] ?? null;
}
function scores() {
  const out = {};
  for (const p of factors.platforms) {
    let total = 0, weightUsed = 0, unknown = [];
    for (const f of factors.factors) {
      const w = +weights[f.id]; if (!w) continue;
      const vals = factors.platforms.map((q) => valueFor(q, f)).filter((v) => v !== null);
      const v = valueFor(p, f);
      if (v === null || !vals.length) { unknown.push(f.label); continue; }
      const [min, max] = [Math.min(...vals), Math.max(...vals)];
      if (max === min) continue; // every platform is the same here, so it can't separate them
      let s = (v - min) / (max - min);
      if (!f.higherIsBetter) s = 1 - s;
      total += s * w; weightUsed += w;
    }
    out[p.id] = { score: weightUsed ? Math.round((total / weightUsed) * 100) : null, unknown };
  }
  return out;
}

function renderWeights() {
  $('#weights').replaceChildren(...factors.factors.map((f) =>
    el('label', {}, `${f.label}: ${weights[f.id]}`, el('input', { type: 'range', min: 0, max: 10, value: weights[f.id], oninput: (e) => { weights[f.id] = +e.target.value; store.set('weights', weights); renderWeights(); renderPlatforms(); } }))));
  $('#weights').hidden = !$('#ranking-on').checked;
}
$('#ranking-on').addEventListener('change', () => { renderWeights(); renderPlatforms(); });

function renderPlatforms() {
  const ranking = $('#ranking-on').checked;
  const sc = scores();
  const rows = [...factors.platforms].filter((p) => !(ranking && excluded[p.id]));
  if (ranking) rows.sort((a, b) => (sc[b.id].score ?? -1) - (sc[a.id].score ?? -1));
  const fmt = (p, f) => { const v = valueFor(p, f); if (f.fromUser) return null; return v === null ? el('span', { class: 'unknown' }, 'unknown') : `${f.unit === '£' ? '£' : ''}${v}${f.unit === '%' ? '%' : ''}`; };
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
  $('#platform-table').replaceChildren(table, cleared);
}

renderWeights(); renderReview(); renderMissing(); renderCoverage();
