'use strict';
// Everything on screen comes from events.json. Scraped text only ever goes in as text nodes.

const $ = (s, root = document) => root.querySelector(s);
const VIEWS = { cards: 'Cards', table: 'Table', clash: 'Clashes', calendar: 'Calendar', leads: 'Leads' };
const THEMES = { night: 'Night', oled: 'OLED black', day: 'Daylight' };
const SORTS = { score: 'Highest score', date: 'Soonest first', title: 'Title A to Z', city: 'City A to Z' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const NO_CITY = 'City not stated';
const ONLY = { new: 'New this week', moved: 'Changed this week', pitch: 'Ready to pitch', star: 'Shortlist' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let radar, byKey, today, clashes, launch;
let state = {};
let calMonth, calDay;
let onlyClashes = false;
let opener;
let spots = [];
let dome = null;

/* ---------- small helpers ---------- */

function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('aria-') && typeof v === 'boolean') { el.setAttribute(k, v); continue; }
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k.startsWith('--')) el.style.setProperty(k, v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  return put(el, children);
}

// Lets callers write `condition && node` without printing "false".
function put(el, children) {
  el.replaceChildren(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}

function icon(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-' + id);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

const store = {
  get(k) { try { return localStorage.getItem('radar.' + k) || ''; } catch (e) { return ''; } },
  set(k, v) { try { localStorage.setItem('radar.' + k, v); } catch (e) { /* private mode */ } },
};

const isWeb = (url) => /^https?:\/\//i.test(url || '');
const out = (url, ...label) => (isWeb(url)
  ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, ...label)
  : h('span', null, ...label));
const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; } };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const fold = (s) => (s || '').normalize('NFKD').toLowerCase()
  .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

function toast(text, ms = 2600) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), ms);
}

async function copy(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied');
    if (button.dataset.label) return;
    button.dataset.label = button.textContent;
    button.replaceChildren(icon('check'), 'Copied');
    setTimeout(() => { button.replaceChildren(button.dataset.label); delete button.dataset.label; }, 1500);
  } catch (e) { toast('Copy was blocked. Select the text and copy it.'); }
}

function download(name, type, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// The shortlist lives in this browser. A link with ?ids= carries it to a teammate.
const stars = () => new Set(store.get('stars').split('.').filter(Boolean));
const keepStars = (ids) => store.set('stars', [...ids].join('.'));

/* ---------- dates: strings in the file are already Cairo time ---------- */

const dayOf = (iso) => (iso ? Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5 : null);
const parts = (day) => {
  const d = new Date(day * 864e5);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), w: (day + 5) % 7 };
};
const weekOf = (day) => day - ((day + 5) % 7);
const shortDay = (day) => { const p = parts(day); return `${p.d} ${MONTHS[p.m]}`; };
const longDay = (day) => `${DAYS[parts(day).w]} ${shortDay(day)}`;
const clock = (iso) => (iso && iso.length > 10 ? iso.slice(11, 16) : '');
const monthName = (ym) => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;

function range(a, b) {
  if (a === b) return shortDay(a);
  const p = parts(a), q = parts(b);
  return p.m === q.m ? `${p.d} to ${q.d} ${MONTHS[q.m]}` : `${shortDay(a)} to ${shortDay(b)}`;
}

function hours(e) {
  if (!e.has_time) return '';
  const from = clock(e.start), to = clock(e.end);
  return to && to !== from ? `${from} to ${to}` : from;
}

const whenLine = (e) => (e.from === null ? e.when_text || 'Date not announced'
  : [range(e.from, e.to), hours(e) || 'time not stated'].join(', '));

function until(e) {
  const days = e.from - today;
  if (hasEnded(e)) return 'ended';
  if (days < 0) return 'on now';
  return ['today', 'tomorrow'][days] || `in ${days} days`;
}

function hasEnded(e) {
  if (e.to === null) return false;
  if (clock(e.end)) return Date.parse(e.end) < Date.now();
  return e.to < today;
}

/* ---------- load ---------- */

async function load() {
  try {
    const res = await fetch('events.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    radar = await res.json();
  } catch (err) {
    $('#view').replaceChildren(h('div.empty', null,
      h('p', null, `events.json did not load (${err.message}).`),
      h('button.btn', { type: 'button', onclick: load }, 'Try again')));
    return;
  }
  const cairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  today = dayOf(cairo);

  const all = [...radar.events, ...radar.horizon];
  const seen = {};
  for (const e of all) seen[e.id] = (seen[e.id] || 0) + 1;
  byKey = new Map();
  for (const e of all) {
    // Two editions announced on one page share an id, so the date keeps their links apart.
    e.key = seen[e.id] > 1 ? `${e.id}-${(e.start || '').slice(0, 10)}` : e.id;
    e.from = dayOf(e.start);
    e.to = Math.max(dayOf(e.end) ?? e.from, e.from);
    if (e.from === null) e.to = null;
    e.tier = e.is_flagship ? 'flag' : e.priority.toLowerCase();
    e.text = fold([e.title, e.venue, e.city, e.organizer.name, e.category, e.description].join(' '));
    byKey.set(e.key, e);
  }
  clashes = findClashes(radar.events);
  // Everything found on the first day would count as new, so that day is left out.
  launch = radar.events.reduce((m, e) => Math.min(m, dayOf(e.first_seen)), today);

  buildNext();
  buildNav();
  buildKpis();
  buildScope();
  buildFilters();
  buildHorizon();
  const updated = radar.generated_at;
  const bad = radar.sources.filter(isSick).length;
  put($('#fresh'), [h('span', null, 'Updated '), `${dayOf(updated) === today ? '' : shortDay(dayOf(updated)).replace(' ', '\u00a0') + ', '}${clock(updated)}`]);
  $('#open-panel').classList.toggle('warn', bad > 0);
  $('#open-panel').title = bad ? `${plural(bad, 'source')} failed or dropped in the last run` : 'Sources and display';
  $('#open-panel').setAttribute('aria-label', `Sources and display${bad ? `, ${plural(bad, 'source')} failed or dropped in the last run` : ''}`);
  readUrl();
  syncDrawer();
  document.body.classList.add('ready');
  const mine = radar.events.filter((e) => e.changed && stars().has(e.id));
  if (mine.length) toast(mine.length === 1 ? `On your shortlist, changed: ${mine[0].title}` : `${mine.length} events on your shortlist changed.`, 8000);
  scheduleDome();
}

function findClashes(events) {
  const map = new Map();
  const pool = events.filter((e) => e.score >= 6 && e.city && !e.is_online);
  pool.forEach((a, i) => pool.slice(i + 1).forEach((b) => {
    if (a.city !== b.city || a.from > b.to || b.from > a.to) return;
    map.set(a, [...(map.get(a) || []), b]);
    map.set(b, [...(map.get(b) || []), a]);
  }));
  return map;
}

/* ---------- URL is the state ---------- */

const KEYS = ['view', 'q', 'city', 'cat', 'src', 'pri', 'flag', 'only', 'ids', 'when', 'sort'];
const DEFAULTS = { view: 'cards', sort: 'score' };

function readUrl() {
  const p = new URLSearchParams(location.search);
  state = {};
  for (const k of KEYS) state[k] = p.get(k) || DEFAULTS[k] || '';
  if (!VIEWS[state.view]) state.view = 'cards';
  if (!SORTS[state.sort]) state.sort = 'score';
  if (!ONLY[state.only]) state.only = '';
  const f = $('#filters').elements;
  for (const k of ['q', 'city', 'cat', 'src', 'pri', 'only', 'sort']) f[k].value = state[k];
  render();
}

function urlFor(next, event) {
  const p = new URLSearchParams();
  for (const k of KEYS) if (next[k] && next[k] !== DEFAULTS[k]) p.set(k, next[k]);
  if (event) p.set('e', event);
  const s = p.toString();
  return location.pathname + (s ? '?' + s : '');
}

function set(change, push) {
  if (afterLeaving(() => set(change, push))) return;
  Object.assign(state, change);
  history[push ? 'pushState' : 'replaceState'](null, '', urlFor(state));
  const f = $('#filters').elements;
  for (const k of ['q', 'city', 'cat', 'src', 'pri', 'only', 'sort']) if (f[k].value !== state[k]) f[k].value = state[k];
  render();
}

const isNew = (e) => dayOf(e.first_seen) > launch && dayOf(e.first_seen) > today - 7;
// A TED profile says who leads the event. It is not a way to write to them.
const reaches = (c) => !c.type.startsWith('TED profile');
const PICKS = {
  new: isNew,
  moved: (e) => Boolean(e.changed),
  pitch: (e) => e.score >= 6 && !e.is_online && e.from - today >= 14 && e.organizer.contacts.some(reaches),
  star: (e) => stars().has(e.id),
};
const inWeek = (e) => e.from <= today + 6 && e.to >= today;

function matches(e) {
  const words = fold(state.q).split(' ').filter(Boolean);
  return (!state.city || (e.city || NO_CITY) === state.city)
    && (!state.cat || e.category === state.cat)
    && (!state.src || e.sources.some((s) => s.name === state.src))
    && (!state.pri || e.priority === state.pri)
    && (!state.flag || e.is_flagship)
    && (!state.only || PICKS[state.only](e))
    && (!state.ids || state.ids.split('.').includes(e.id))
    && (!state.when || (state.when === 'week' ? inWeek(e) : e.start.startsWith(state.when)))
    && words.every((w) => e.text.includes(w));
}

const ORDER = {
  score: (a, b) => b.score - a.score || a.from - b.from,
  date: (a, b) => a.from - b.from || b.score - a.score,
  title: (a, b) => a.title.localeCompare(b.title),
  city: (a, b) => !a.city - !b.city || (a.city || '').localeCompare(b.city || '') || b.score - a.score,
};

/* ---------- fixed parts of the page ---------- */

function buildNext() {
  const ahead = (list) => list.filter((e) => !hasEnded(e)).sort(ORDER.date)[0];
  const e = ahead(radar.events.filter((x) => x.is_flagship)) || ahead(radar.events);
  if (!e) return;
  $('#next').replaceChildren(h('button', { type: 'button', 'data-f': 'next-up', title: e.title, onclick: () => openEvent(e) },
    `Next ${e.is_flagship ? 'flagship' : 'event'} ${until(e) === 'on now' ? 'is' : 'opens'} `, h('b', null, until(e)), h('span.sr', null, `: ${e.title}`)));
}

function buildNav() {
  $('#nav').replaceChildren(h('i', { 'aria-hidden': 'true' }), ...Object.entries(VIEWS).map(([id, label]) => h('button', {
    type: 'button', 'data-view': id, onclick: () => { set({ view: id }, state.view !== id); scrollTo(0, 0); },
  }, icon(id), h('span', null, label))));
}

function buildKpis() {
  const ev = radar.events;
  const kpi = (id, label, n, hint, change, on) => h('button.kpi.' + id, {
    type: 'button', title: hint, 'data-kpi': id, onclick: () => set(on() ? { pri: '', flag: '', when: '' } : change),
  }, h('b', null, String(n)), h('span', null, label));
  $('#kpis').replaceChildren(
    kpi('total', 'events', ev.length, 'Show every event', { q: '', city: '', cat: '', src: '', pri: '', flag: '', only: '', ids: '', when: '' }, () => false),
    kpi('high', 'high priority', ev.filter((e) => e.priority === 'High').length, 'Score 8.5 or more', { pri: 'High', flag: '', when: '' }, () => state.pri === 'High'),
    kpi('flag', 'flagships', ev.filter((e) => e.is_flagship).length, 'Named on the flagship watchlist', { pri: '', flag: '1', when: '' }, () => state.flag === '1'),
    kpi('week', 'this week', ev.filter(inWeek).length, `On between ${shortDay(today)} and ${shortDay(today + 6)}`, { pri: '', flag: '', when: 'week' }, () => state.when === 'week'),
  );
}

function buildScope() {
  const ev = radar.events;
  const first = ev.reduce((m, e) => (e.start < m ? e.start : m), ev[0].start).slice(0, 7);
  const last = ev.reduce((m, e) => (e.start > m ? e.start : m), ev[0].start).slice(0, 7);
  const months = [];
  for (let y = +first.slice(0, 4), m = +first.slice(5, 7); ;) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    months.push(ym);
    if (ym >= last) break;
    if (++m > 12) { m = 1; y++; }
  }
  spots = [];
  $('#scope').replaceChildren(h('i.sweep', { 'aria-hidden': 'true' }), h('small.mark', { 'aria-hidden': 'true' }, '8.5'), ...months.map((ym, nth) => {
    const own = ev.filter((e) => e.start.startsWith(ym));
    const marks = new Map();
    for (const e of own) {
      const at = `${+e.start.slice(8, 10)}|${Math.round(e.score * 2) / 2}|${e.is_flagship}`;
      marks.set(at, [...(marks.get(at) || []), e]);
    }
    return h('button.month', {
      type: 'button', 'data-when': ym, 'aria-label': `${monthName(ym)}, ${plural(own.length, 'event')}`,
      onclick: () => set({ when: state.when === ym ? '' : ym }),
      onpointerenter: () => faceMonth(ym), onpointerleave: () => faceMonth(state.when), onfocus: () => faceMonth(ym), onblur: () => faceMonth(state.when),
    },
    h('span.plot', { 'aria-hidden': 'true' }, [...marks].map(([at, events]) => {
      const [d, score] = at.split('|');
      const el = h('i.' + events[0].tier, { '--x': (d - 0.5) / 31, '--y': score / 10, '--t': ((nth + d / 31) / months.length).toFixed(3) });
      spots.push([el, events]);
      return el;
    })),
    h('span.label', null, MONTHS[+ym.slice(5) - 1], h('b', null, String(own.length))));
  }));
}

function buildFilters() {
  const ev = radar.events;
  const count = (values) => {
    const m = new Map();
    for (const v of values) m.set(v, (m.get(v) || 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  const fill = (name, blank, rows) => $('#filters').elements[name].replaceChildren(
    h('option', { value: '' }, blank),
    ...rows.map(([v, n]) => h('option', { value: v }, `${v} (${n})`)));
  fill('city', 'All Egypt', count(ev.map((e) => e.city || NO_CITY)));
  fill('cat', 'All types', count(ev.map((e) => e.category)));
  fill('src', 'All sources', count(ev.flatMap((e) => [...new Set(e.sources.map((s) => s.name))])));
  fill('pri', 'All priorities', ['High', 'Medium', 'Low'].map((p) => [p, ev.filter((e) => e.priority === p).length]));
  $('#filters').elements.only.replaceChildren(h('option', { value: '' }, 'Any status'),
    ...Object.entries(ONLY).map(([v, l]) => h('option', { value: v }, `${l} (${ev.filter(PICKS[v]).length})`)));
  $('#filters').elements.sort.replaceChildren(...Object.entries(SORTS).map(([v, l]) => h('option', { value: v }, l)));
}

function buildHorizon() {
  const box = $('#horizon');
  const list = radar.horizon;
  box.hidden = !list.length;
  const toggle = h('button', { type: 'button', 'aria-expanded': false, onclick: () => toggle.setAttribute('aria-expanded', box.classList.toggle('open')) },
    h('b', null, 'Horizon'), ' later, not counted');
  box.replaceChildren(toggle,
    h('ul', null, list.map((e) => h('li', null, h('button', { type: 'button', onclick: () => openEvent(e) },
      h('span.hz-date', null, e.from === null ? e.when_text || 'No date yet' : `${range(e.from, e.to)}${parts(e.from).y === parts(today).y ? '' : ` ${parts(e.from).y}`}`),
      h('span', { dir: 'auto' }, e.title))))));
}

/* ---------- the 3D dome: an accent, never a dependency ---------- */

function domeBlocked() {
  if (calm.matches) return 'your device asks for reduced motion';
  if (navigator.connection?.saveData) return 'data saver is on';
  if (navigator.deviceMemory < 4 || navigator.hardwareConcurrency < 4) return 'this device needs its power for the list';
  return '';
}

// 210 days covers the six-month window, so a full turn never wraps July onto January.
const azimuth = (day) => ((day - today) / 210) * Math.PI * 2;
const faceMonth = (ym) => dome?.face(/^\d/.test(ym || '') ? azimuth(Math.max(dayOf(ym + '-15'), today)) : null);

function scheduleDome() {
  const wanted = !domeBlocked() && store.get('dome') !== 'off';
  $('#dome').hidden = !wanted;
  $('#deck').classList.toggle('flat', !wanted);
  if (!wanted || dome) return;
  // Space is reserved above; the code itself waits until the page has nothing better to do.
  (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(startDome, { timeout: 2500 });
}

async function startDome() {
  const box = $('#dome');
  const fail = () => {
    dome = null;
    box.hidden = true;
    box.querySelector('canvas').replaceWith(h('canvas', { 'aria-hidden': 'true' })); // a stopped canvas paints white
    $('#deck').classList.add('flat');
  };
  try {
    const { mountDome } = await import('./dome.js');
    if (box.hidden || dome) return;
    const canvas = h('canvas', { 'aria-hidden': 'true' });
    box.querySelector('canvas').replaceWith(canvas);
    const look = { flag: [4, 20], high: [3, 15], medium: [2, 12], low: [1, 10] };
    const first = parts(today);
    const months = Array.from({ length: 7 }, (_, i) => azimuth(Date.UTC(first.y, first.m + i, 1) / 864e5)).filter((a) => a >= 0);
    dome = mountDome(canvas, radar.events.map((e) => ({ az: azimuth(Math.max(e.from, today)), score: e.score, tone: look[e.tier][0], size: look[e.tier][1] })), months, fail);
    if (!dome) { fail(); return; }
    const paused = store.get('dome') === 'paused';
    dome.pause(paused);
    markPause(paused);
    dome.show(radar.events.map(matches));
    faceMonth(state.when);
    box.classList.add('lit');
  } catch (e) { fail(); }
}

function markPause(paused) {
  const b = $('#dome-pause');
  b.setAttribute('aria-pressed', paused);
  b.title = paused ? 'Resume the radar' : 'Pause the radar';
  b.querySelector('use').setAttribute('href', paused ? '#i-play' : '#i-pause');
}

/* ---------- one event, in three sizes ---------- */

const clashMark = (e) => clashes.has(e) && h('span.clash', null, icon('clash'), 'Clash');

const newsMark = (e) => [
  (e.changed || isNew(e)) && h('span.news', null, e.changed ? `Changed: ${[...new Set(e.changed.what.map(([k]) => k))].join(', ')}` : 'New'),
  stars().has(e.id) && h('span.news', null, icon('star'), 'Shortlist')];

function place(e) {
  return [e.venue, e.city && !(e.venue || '').includes(e.city) && e.city].filter(Boolean).join(', ') || NO_CITY;
}

function dateBlock(e) {
  const p = parts(e.from);
  return h('span.date', null,
    h('b', null, String(p.d).padStart(2, '0')),
    h('span', null, ` ${MONTHS[p.m]} `),
    h('small', null, DAYS[p.w]));
}

function entry(e) {
  return h('article.ev.' + e.tier + (hasEnded(e) ? '.ended' : ''), null,
    dateBlock(e),
    h('div.body', null,
      h('h3', null, h('button', { type: 'button', dir: 'auto', 'data-f': 'ev-' + e.key, onclick: () => openEvent(e) }, e.title)),
      h('p.meta', null, h('bdi', null, place(e))),
      // The big date already says a single day, so only longer events repeat it.
      h('p.meta', null, [e.from === e.to ? hours(e) || 'Time not stated' : whenLine(e), e.more_dates.length && `+${plural(e.more_dates.length, 'more date')}`, e.price_text, hasEnded(e) && 'Ended', e.is_last_seen && 'Last seen earlier'].filter(Boolean).join(' · '), newsMark(e), clashMark(e))),
    e.is_flagship && h('p.facts', null,
      h('span.until', null, until(e)),
      e.footfall && h('span', null, h('b', null, e.footfall.number.toLocaleString('en')), ' attendance, per organizer'),
      h('span', null, e.organizer.contacts.some(reaches) ? plural(e.organizer.contacts.filter(reaches).length, 'contact') : 'No contact stated')),
    h('span.score', null, h('span.sr', null, 'Score '), e.score.toFixed(1)),
    isWeb(e.event_url) && h('a.go', { href: e.event_url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Official page for ${e.title}`, title: 'Official page' }, icon('open')));
}

/* ---------- views ---------- */

function render() {
  const focus = document.activeElement?.dataset?.f;
  const shown = radar.events.filter(matches).sort(ORDER[state.sort]);
  const total = radar.events.length;
  const active = ['q', 'city', 'cat', 'src', 'pri', 'flag', 'only', 'ids', 'when'].filter((k) => state[k]);

  const names = { q: `“${state.q}”`, when: state.when === 'week' ? 'This week' : /^\d{4}-\d{2}$/.test(state.when) ? monthName(state.when) : state.when, flag: 'Flagships', pri: `${state.pri} priority`,
    ids: 'Shared shortlist', only: state.only === 'pitch' ? 'Ready to pitch: 6.0 or more, in person, two weeks away or later, contact stated' : ONLY[state.only] };
  const chips = active.map((k) => [k, names[k] || state[k]]);
  const drop = (k) => () => { set({ [k]: '' }); $('#chips button')?.focus(); };
  $('#count').textContent = active.length ? `${shown.length} of ${total} events` : `${total} events`;
  $('.tally').classList.toggle('on', active.length > 0);
  $('#chips').replaceChildren(...chips.map(([k, name]) => h('button.chip', { type: 'button', 'aria-label': `Remove filter ${name}`, onclick: drop(k) }, h('bdi', null, name), icon('close'))));
  const saved = stars();
  const gone = [...saved].filter((id) => !radar.events.some((e) => e.id === id)).length;
  put($('#picks'), [
    state.only === 'star' && saved.size > 0 && h('button.link', { type: 'button', onclick: (ev) => copy(location.origin + urlFor({ ids: [...saved].join('.') }), ev.currentTarget) }, 'Copy shortlist link'),
    state.only === 'star' && gone > 0 && [h('span', null, `${gone} no longer listed: ended, canceled or removed.`), h('button.link', { type: 'button', onclick: () => { keepStars(radar.events.filter((e) => saved.has(e.id)).map((e) => e.id)); render(); } }, 'Forget them')],
    state.ids && h('button.link', { type: 'button', onclick: () => { keepStars(new Set([...saved, ...shown.map((e) => e.id)])); buildFilters(); set({ ids: '', only: 'star' }); } }, 'Add these to my shortlist')]);
  const keep = new Set(shown);
  for (const [el, events] of spots) {
    const n = events.filter((e) => keep.has(e)).length;
    el.style.setProperty('--n', n ? Math.sqrt(n).toFixed(2) : 0.6);
    el.classList.toggle('off', !n);
  }
  dome?.show(radar.events.map((e) => keep.has(e)));
  faceMonth(state.when);
  $('#clear').hidden = !active.length;
  const inSheet = active.filter((k) => k !== 'q' && k !== 'when').length;
  $('#more-filters span').textContent = inSheet ? `Filters (${inSheet})` : 'Filters';
  for (const b of document.querySelectorAll('#nav button')) b.setAttribute('aria-current', b.dataset.view === state.view ? 'page' : 'false');
  for (const b of document.querySelectorAll('.month')) b.setAttribute('aria-pressed', state.when === b.dataset.when);
  const pressed = { high: state.pri === 'High', flag: state.flag === '1', week: state.when === 'week' };
  for (const b of document.querySelectorAll('.kpi')) if (b.dataset.kpi in pressed) b.setAttribute('aria-pressed', pressed[b.dataset.kpi]);

  const f = $('#filters').elements;
  f.flag.checked = state.flag === '1';
  for (const k of ['city', 'cat', 'src', 'pri', 'flag', 'only']) f[k].parentElement.classList.toggle('set', Boolean(state[k]));

  const view = $('#view');
  view.className = 'v-' + state.view;
  const draw = { cards: drawCards, table: drawTable, clash: drawClashes, calendar: drawCalendar, leads: drawLeads }[state.view];
  view.replaceChildren(...(shown.length ? draw(shown) : [h('div.empty', null,
    icon('dome'),
    h('h2', null, 'Clear sky. Nothing matches ', chips.map(([, name], i) => [i ? ' + ' : '', h('bdi', null, name)]), '.'),
    h('p', null, state.only === 'star' && !saved.size ? 'Open an event and choose Shortlist to keep it here.' : 'Remove one filter and the radar picks up again.'),
    h('div.acts', null, chips.length > 1 && chips.map(([k, name]) => h('button.btn', { type: 'button', onclick: drop(k) }, 'Without ', h('bdi', null, name))),
      h('button.btn.main', { type: 'button', onclick: clearFilters }, `Show all ${total} events`)))]));
  placeMarker();
  if (!calm.matches && document.body.classList.contains('ready')) {
    const moved = render.view !== state.view;
    view.animate([{ opacity: 0.3, transform: moved ? 'translateY(6px)' : 'none' }, { opacity: 1, transform: 'none' }], { duration: moved ? 240 : 160, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }
  render.view = state.view;
  if (focus) document.querySelector(`[data-f="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}

// One marker slides between tabs, so the eye can follow where it went.
function placeMarker() {
  const b = $('#nav [aria-current=page]');
  $('#nav i').style.transform = `translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth / 100})`;
}

const clearFilters = () => set({ q: '', city: '', cat: '', src: '', pri: '', flag: '', only: '', ids: '', when: '' });

function drawCards(list) {
  // Neighbours of the same weight share a grid, so any sort order keeps its real sequence.
  const heading = { score: (e) => ({ flag: 'Flagships', high: 'High priority', medium: 'Medium priority', low: 'Low priority' }[e.tier]),
    date: (e) => monthName(e.start), city: (e) => e.city || NO_CITY, title: () => 'A to Z' }[state.sort];
  const nodes = [];
  let title, tier, grid;
  for (const e of list) {
    const t = heading(e);
    if (t !== title) {
      title = t;
      tier = null;
      const group = list.filter((x) => heading(x) === t);
      // Advice shared by the whole group is said once, here. Each drawer still has its own.
      const advice = group.length > 1 && group.every((x) => x.action === group[0].action) && group[0].action;
      nodes.push(h('div.group', null, h('h2', null, t, h('span', null, String(group.length))), advice && h('p', null, advice)));
    }
    if (e.tier !== tier) {
      tier = e.tier;
      grid = h('div.run.r-' + tier);
      nodes.push(grid);
    }
    grid.append(entry(e));
  }
  return nodes;
}

function drawTable(list) {
  const sorter = (key, label) => h('th.c-' + key, { scope: 'col', 'aria-sort': state.sort === key ? (key === 'score' ? 'descending' : 'ascending') : null },
    h('button', { type: 'button', 'data-f': 'sort-' + key, onclick: () => set({ sort: key }) }, label));
  return [h('table', null,
    h('thead', null, h('tr', null, sorter('score', 'Score'), sorter('title', 'Event'), sorter('date', 'Date'), sorter('city', 'City'),
      h('th.c-type', { scope: 'col' }, 'Type'), h('th.c-price', { scope: 'col' }, 'Price'), h('th.c-src', { scope: 'col' }, 'Source'))),
    h('tbody', null, list.map((e) => h('tr.' + e.tier, null,
      h('td.c-score', { '--s': e.score / 10 }, e.score.toFixed(1)),
      h('td.c-title', null, h('button', { type: 'button', dir: 'auto', 'data-f': 'ev-' + e.key, onclick: () => openEvent(e) }, e.title), clashMark(e),
        h('span.sub', null, `${longDay(e.from)}, ${e.city || NO_CITY}`)),
      h('td.c-date', null, range(e.from, e.to), h('small', null, hours(e) || 'Not stated')),
      h('td.c-city', null, e.city || 'Not stated'),
      h('td.c-type', null, e.category),
      h('td.c-price', null, e.price_text || 'Not stated'),
      h('td.c-src', null, out(e.event_url, host(e.event_url)))))))];
}

function drawClashes(list) {
  const strong = list.filter((e) => e.score >= 6);
  const pool = new Set(strong);
  for (const e of strong) for (const other of clashes.get(e) || []) pool.add(other);
  const weeks = new Map();
  for (const e of pool) {
    for (let w = weekOf(e.from); w <= e.to; w += 7) weeks.set(w, [...(weeks.get(w) || []), e]);
  }
  const lanes = [...weeks].sort((a, b) => a[0] - b[0]).filter(([, ev]) => !onlyClashes || ev.some((e) => clashes.has(e)));
  const unplaced = strong.filter((e) => !e.city && !e.is_online);
  const pairs = new Set([...pool].flatMap((e) => (clashes.get(e) || []).map((o) => [e.key, o.key].sort().join())));

  return [
    h('div.lead', null,
      h('p', null, h('b', null, plural(pairs.size, 'clash').replace('clashs', 'clashes')), ' between events scoring 6.0 or more in the same city on the same day.'),
      h('label.check', null, h('input', { type: 'checkbox', 'data-f': 'weeks', checked: onlyClashes, onchange: (ev) => { onlyClashes = ev.target.checked; render(); } }), h('span', null, 'Only weeks with a clash'))),
    unplaced.length > 0 && h('p.note', null, 'Not checked, because no city is stated: ', unplaced.map((e) => h('button.link', { type: 'button', onclick: () => openEvent(e) }, e.title))),
    !lanes.length && h('p.empty', null, 'No clash in this selection.'),
    lanes.length > 0 && h('div.lane.scale', { 'aria-hidden': 'true' }, h('span'), h('div.days', null, DAYS.map((d) => h('span', null, d)))),
    lanes.map(([w, ev]) => h('section.lane', null,
      h('h2', null, range(w, w + 6)),
      h('div.days', null,
        ev.sort((a, b) => a.from - b.from || (a.city || '').localeCompare(b.city || '') || b.score - a.score).map((e) => {
          const from = Math.max(e.from, w), to = Math.min(e.to, w + 6);
          return h('button.block' + (clashes.has(e) ? '.hit' : ''), {
            type: 'button', 'data-f': `ev-${e.key}-${w}`, '--from': from - w + 1, '--len': to - from + 1, onclick: () => openEvent(e),
          }, h('small', null, h('span.day', null, `${range(e.from, e.to)}, `), e.city || NO_CITY, h('b', null, e.score.toFixed(1))), h('span', { dir: 'auto' }, e.title));
        })))),
  ].flat().filter(Boolean);
}

function drawCalendar(list) {
  const firstYm = list.reduce((m, e) => (e.start < m ? e.start : m), list[0].start).slice(0, 7);
  if (!calMonth || (state.when && state.when !== 'week')) calMonth = state.when && state.when !== 'week' ? state.when : firstYm;
  const [y, m] = calMonth.split('-').map(Number);
  const first = Date.UTC(y, m - 1, 1) / 864e5;
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const on = (day) => list.filter((e) => e.from <= day && e.to >= day).sort(ORDER.score);
  if (calDay === undefined || calDay < first || calDay >= first + length) {
    calDay = today >= first && today < first + length ? today : first;
    for (let d = calDay; d < first + length; d++) if (on(d).length) { calDay = d; break; }
  }
  const step = (by) => () => {
    const d = new Date(Date.UTC(y, m - 1 + by, 1));
    calMonth = d.toISOString().slice(0, 7);
    calDay = undefined;
    if (state.when) set({ when: '' }); else render();
  };
  const min = radar.events.reduce((a, e) => (e.start < a ? e.start : a), '9').slice(0, 7);
  const max = radar.events.reduce((a, e) => { const t = new Date(e.to * 864e5).toISOString().slice(0, 7); return t > a ? t : a; }, '0');
  const agenda = on(calDay);
  return [
    h('div.cal', null,
      h('div.cal-head', null,
        h('h2', null, monthName(calMonth)),
        h('button.btn', { type: 'button', 'data-f': 'prev', 'aria-label': 'Previous month', disabled: calMonth <= min, onclick: step(-1) }, icon('prev')),
        h('button.btn', { type: 'button', 'data-f': 'next', 'aria-label': 'Next month', disabled: calMonth >= max, onclick: step(1) }, icon('next'))),
      h('div.grid', null,
        DAYS.map((d) => h('span.dow', { 'aria-hidden': 'true' }, d)),
        Array.from({ length }, (_, i) => {
          const day = first + i, ev = on(day);
          const best = ev[0];
          return h('button.cell' + (day === today ? '.today' : '') + (ev.length ? '' : '.none'), {
            type: 'button', 'data-f': 'day-' + day, '--col': i === 0 ? parts(day).w + 1 : null, 'aria-pressed': day === calDay,
            'aria-label': `${longDay(day)}, ${plural(ev.length, 'event')}`, onclick: () => { calDay = day; render(); if (innerWidth < 1024) $('.agenda').scrollIntoView({ block: 'nearest' }); },
          }, h('b', null, String(i + 1)), best && h('span.n.' + best.tier, null, String(ev.length)),
          ev.slice(0, 2).map((e) => h('span.t.' + e.tier + (e.from < day ? '.on' : '') + (e.to > day ? '.more-days' : ''), { dir: 'auto' }, e.from < day && parts(day).w && i ? '\u00a0' : e.title)),
          ev.length > 2 && h('span.t.more', null, `+${ev.length - 2} more`));
        }))),
    h('section.agenda', { 'aria-live': 'polite' },
      h('h2', null, longDay(calDay)),
      agenda.length ? agenda.map(entry) : h('p.note', null, 'Free day. Nothing listed in this selection.')),
  ];
}

/* ---------- leads ---------- */

function leadRows(list) {
  const rows = new Map();
  for (const e of list) {
    const name = e.organizer.name || e.title;
    const row = rows.get(name) || { name, known: Boolean(e.organizer.name), events: [], contacts: new Map() };
    row.events.push(e);
    for (const c of e.organizer.contacts) row.contacts.set(c.value, c);
    rows.set(name, row);
  }
  for (const r of rows.values()) { r.contacts = [...r.contacts.values()]; r.best = Math.max(...r.events.map((e) => e.score)); }
  return [...rows.values()].sort((a, b) => b.best - a.best || b.contacts.length - a.contacts.length);
}

const isEmail = (v) => /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(v || '');
const contactLink = (c) => (isEmail(c.value) ? h('a', { href: 'mailto:' + c.value }, c.value) : out(c.value, c.type === 'organizer page' ? `Page on ${host(c.value)}` : c.type === 'whatsapp' ? 'WhatsApp' : c.type[0].toUpperCase() + c.type.slice(1)));

function searches(name) {
  const q = encodeURIComponent(`"${name}"`);
  return [
    out(`https://www.google.com/search?q=${q}+Egypt+contact`, 'Google'),
    out(`https://www.facebook.com/search/pages/?q=${encodeURIComponent(name)}`, 'Facebook'),
    out(`https://www.google.com/search?q=site%3Ainstagram.com+${q}`, 'Instagram'),
  ];
}

function drawLeads(list) {
  const rows = leadRows(list);
  const withContact = rows.filter((r) => r.contacts.some(reaches)).length;
  return [
    h('div.lead', null,
      h('p', null, h('b', null, `${withContact} of ${rows.length}`), ' organizers have a contact published on their own or the event page. For the rest, use the searches.'),
      h('button.btn', { type: 'button', onclick: () => exportLeads(rows) }, 'Export leads CSV')),
    h('ul.leads', null, rows.map((r) => h('li', null,
      h('span.score', null, h('span.sr', null, 'Best score '), r.best.toFixed(1)),
      h('div', null,
        h('h3', { dir: 'auto' }, r.name),
        h('p.meta', null, r.known ? '' : 'Organizer not stated', r.events.slice(0, 3).map((e) => h('button.link', { type: 'button', dir: 'auto', 'data-f': `lead-${e.key}`, onclick: () => openEvent(e) }, e.title)), r.events.length > 3 && `and ${r.events.length - 3} more`)),
      h('div.contacts', null, r.contacts.length ? r.contacts.map((c) => h('span', null, contactLink(c), isWeb(c.found_at) && [' ', h('small', null, 'found on ', out(c.found_at, host(c.found_at)))])) : h('span.meta', null, 'No contact stated')),
      h('div.searches', null, h('span.meta', null, 'Search'), searches(r.name))))),
  ];
}

function exportLeads(rows) {
  const cell = (v) => {
    const s = String(v ?? '');
    return '"' + (/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"';
  };
  const lines = [['organizer', 'organizer_stated', 'best_score', 'events', 'contact_type', 'contact', 'found_at']];
  for (const r of rows) {
    for (const c of r.contacts.length ? r.contacts : [{}]) {
      lines.push([r.name, r.known ? 'yes' : 'no', r.best, r.events.map((e) => e.title).join(' | '), c.type, c.value, c.found_at]);
    }
  }
  download('radar-leads.csv', 'text/csv;charset=utf-8', '\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n'));
  toast(`Exported ${plural(rows.length, 'organizer')}`);
}

/* ---------- event drawer ---------- */

// Closing the drawer goes one step back, and the browser finishes that a moment later.
// Whatever is tapped in between waits, or that step would undo it or leave the page.
let leaving = false;
function afterLeaving(run) {
  if (leaving) addEventListener('popstate', run, { once: true });
  return leaving;
}

function openEvent(e) {
  if (afterLeaving(() => openEvent(e))) return;
  $('#palette').close();
  if (!$('#drawer').open) opener = document.activeElement?.dataset?.f;
  // Moving between events inside the drawer keeps one history step, so closing it always closes it.
  history[$('#drawer').open ? 'replaceState' : 'pushState']({ drawer: true }, '', urlFor(state, e.key));
  syncDrawer();
}

function syncDrawer() {
  const d = $('#drawer');
  const e = byKey.get(new URLSearchParams(location.search).get('e'));
  if (!e) { if (d.open) d.close(); return; }
  drawEvent(d, e);
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}

const closeButton = (d) => h('button.btn.x', { type: 'button', 'aria-label': 'Close', onclick: () => d.close() }, icon('close'));
const fact = (label, ...value) => h('div', null, h('dt', null, label), h('dd', null, ...value));

function drawEvent(d, e) {
  const counted = radar.events.includes(e);
  const own = clashes.get(e) || [];
  const outreach = pitchForm(e);
  put(d, [
    h('header', null, h('p.meta', null, `${e.category}${counted ? '' : ', on Horizon'}`), closeButton(d)),
    h('div.top' + (e.is_flagship ? '.flag' : ''), null,
      h('h2', { id: 'drawer-title', dir: 'auto', tabindex: '-1', autofocus: true }, e.title),
      h('p.big', null, e.from === null ? e.when_text || 'Date not announced' : `${e.from === e.to ? longDay(e.from) : range(e.from, e.to)} ${parts(e.from).y}`, counted && h('span.until', null, until(e))),
      h('p', null, e.from === null ? '' : `${hours(e) || 'Time not stated'} · `, h('bdi', null, place(e)))),
    h('div.acts', null,
      isWeb(e.event_url) && h('a.btn.main', { href: e.event_url, target: '_blank', rel: 'noopener noreferrer' }, 'Official page', icon('open')),
      isWeb(e.registration_url) && h('a.btn', { href: e.registration_url, target: '_blank', rel: 'noopener noreferrer' }, 'Register'),
      e.from !== null && h('a.btn', { href: googleCalendar(e), target: '_blank', rel: 'noopener noreferrer' }, 'Google Calendar'),
      e.from !== null && h('button.btn', { type: 'button', onclick: () => download('event.ics', 'text/calendar;charset=utf-8', ics(e)) }, 'Apple Calendar'),
      h('button.btn', { type: 'button', onclick: (ev) => copy(location.origin + urlFor(DEFAULTS, e.key), ev.currentTarget) }, 'Copy link'),
      counted && h('button.btn.star', { type: 'button', 'aria-pressed': stars().has(e.id), onclick: (ev) => star(e, ev.currentTarget) }, icon('star'), 'Shortlist'),
      e.from !== null && !hasEnded(e) && h('button.btn', { type: 'button', title: 'Copies the pitch and opens Google Calendar with the contacts filled in', onclick: outreach.both }, 'Pitch and calendar')),
    own.length > 0 && h('section.clash-box', null, h('h3', null, icon('clash'), `Clashes in ${e.city}`),
      h('ul', null, own.map((o) => h('li', null, h('button.link', { type: 'button', dir: 'auto', onclick: () => openEvent(o) }, o.title), ` ${range(o.from, o.to)}`)))),
    h('section', null, h('h3', null, 'Why ', h('span.score', null, e.score.toFixed(1))),
      h('div.gauge', { '--s': e.score / 10, 'aria-hidden': 'true' }, h('i'), h('span', null, '8.5')),
      h('ul.reasons', null, e.score_reasons.map((r) => h('li', null, r))),
      h('p.action', null, e.action)),
    e.changed && h('section', null, h('h3', null, 'Changed'), h('ul', null, e.changed.what.map(([k, was, now]) => h('li', null,
      `${k[0].toUpperCase() + k.slice(1)} was `, h('bdi', null, k === 'date' ? longDay(dayOf(was)) : was), ', now ', h('b', null, h('bdi', null, k === 'date' ? longDay(dayOf(now)) : now)))),
    h('li', null, `Noticed ${shortDay(dayOf(e.changed.at))}`))),
    h('section', null, h('h3', null, 'Details'),
      h('dl', null,
        fact('Organizer', e.organizer.name ? h('bdi', null, e.organizer.name) : 'Not stated'),
        fact('Price', e.price_text || 'Not stated'),
        fact('Attendance', e.footfall ? [`${e.footfall.number.toLocaleString('en')} stated on `, out(e.footfall.source, host(e.footfall.source))] : 'Not stated'),
        e.when_text && fact('Date as published', e.when_text),
        e.more_dates.length > 0 && fact('More dates', e.more_dates.map((x) => shortDay(dayOf(x))).join(', ')),
        fact('Proof', `${e.proof.kind}, ${shortDay(dayOf(e.proof.checked_at))} ${clock(e.proof.checked_at)}. `, out(e.proof.url, host(e.proof.url))),
        fact('Found on', e.sources.map((s, i) => [i ? ', ' : '', out(s.url, s.name)])),
        fact('First seen', shortDay(dayOf(e.first_seen)), e.is_last_seen ? `, last seen ${shortDay(dayOf(e.last_seen))}` : ''))),
    h('section', null, h('h3', null, 'Contacts'),
      e.organizer.contacts.length
        ? h('ul', null, e.organizer.contacts.map((c) => h('li', null, contactLink(c), isWeb(c.found_at) && h('small', null, ' found on ', out(c.found_at, host(c.found_at))))))
        : h('p.meta', null, 'No contact stated on the event page.'),
      h('p.searches', null, h('span.meta', null, 'Search'), searches(e.organizer.name || e.title))),
    h('section', null, h('h3', null, 'Description'), h('p.desc', { dir: 'auto' }, e.description || 'Not stated')),
    outreach.node]);
}

function star(e, button) {
  const ids = stars();
  if (!ids.delete(e.id)) ids.add(e.id);
  keepStars(ids);
  const on = stars().has(e.id);
  button.setAttribute('aria-pressed', on);
  toast(on ? 'On your shortlist, in this browser' : ids.has(e.id) ? 'This browser does not allow saving' : 'Removed from your shortlist');
  buildFilters();
  readUrl();
}

function pitchForm(e) {
  const field = (k, label, type, auto) => h('label', null, h('span', null, label),
    h('input', { name: k, type, autocomplete: auto, value: store.get('pitch.' + k), required: k !== 'phone' }));
  const pick = (name, options) => h('fieldset.seg', null, h('legend.sr', null, name),
    Object.entries(options).map(([v, l], i) => h('label', null, h('input', { type: 'radio', name, value: v, checked: i === 0 }), h('span', null, l))));
  const text = h('textarea', { rows: 13, 'aria-label': 'Pitch text', dir: 'auto' });
  const email = e.organizer.contacts.map((c) => c.value).find(isEmail);
  const chat = e.organizer.contacts.find((c) => c.type === 'whatsapp' && /^https:\/\/wa\.me\/\d+$/.test(c.value));
  const result = h('div.result', { hidden: true }, text, h('div.acts', null,
    h('button.btn.main', { type: 'button', onclick: (ev) => copy(text.value, ev.currentTarget) }, 'Copy pitch'),
    email && h('button.btn', { type: 'button', onclick: () => { location.href = `mailto:${email}?subject=${encodeURIComponent(e.title)}&body=${encodeURIComponent(text.value)}`; } }, 'Open in email'),
    chat && h('button.btn', { type: 'button', onclick: () => open(`${chat.value}?text=${encodeURIComponent(text.value)}`, '_blank', 'noopener') }, 'Open in WhatsApp')));
  const form = h('form.pitch', {
    onsubmit: (ev) => {
      ev.preventDefault();
      write();
      result.scrollIntoView({ block: 'nearest' });
    },
  },
  h('h3', null, 'Write a pitch'),
  pick('purpose', { event: 'Booth at the event', pr: 'PR collaboration' }),
  pick('lang', { en: 'English', ar: 'العربية' }),
  field('name', 'Your name', 'text', 'name'), field('email', 'Email', 'email', 'email'), field('phone', 'Phone (optional)', 'tel', 'tel'),
  h('p.meta', null, 'Your details stay in this browser.'),
  h('button.btn.main', { type: 'submit' }, 'Write pitch'), result);
  const write = () => {
    const f = Object.fromEntries(new FormData(form));
    for (const k of ['name', 'email', 'phone']) store.set('pitch.' + k, f[k].trim());
    text.value = pitch(e, f);
    text.dir = f.lang === 'ar' ? 'rtl' : 'ltr';
    result.hidden = false;
  };
  // Without saved details, this takes the reader to the first empty field instead.
  const both = (ev) => {
    if (!form.reportValidity()) { toast('Fill in your name and email once. After that it is one click.', 5000); return; }
    write();
    copy(text.value, ev.currentTarget);
    open(googleCalendar(e), '_blank', 'noopener');
  };
  return { node: h('section', null, form), both };
}

function pitch(e, f) {
  const sign = [f.name, f.email, f.phone].map((s) => s.trim()).filter(Boolean).join('\n');
  const to = e.organizer.name;
  const day = (locale) => (e.from === null ? e.when_text || ''
    : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(e.from * 864e5));
  // Event names sit on their own line in Arabic, so Latin titles cannot reorder the sentence.
  if (f.lang === 'ar') {
    const about = [e.title, day('ar-EG-u-nu-latn'), e.city && place(e)].filter(Boolean).join('\n');
    return f.purpose === 'pr'
      ? `السلام عليكم،\n\nأنا ${f.name.trim()} من منظمة أيسك في مصر، وهي منظمة يديرها الشباب. أكتب إليكم بخصوص:\n\n${about}\n\nنود التعاون معكم إعلاميًا: ننشر عن الفعالية بين الطلاب المتابعين لنا، وتذكرون أيسك ضمن الجهات المتعاونة. ويمكننا الاتفاق على شكل المحتوى ومواعيد النشر بما يناسبكم.\n\nهل يمكن تحديد مكالمة قصيرة هذا الأسبوع، أو إرشادي إلى المسؤول عن الشراكات؟\n\nشكرًا لكم،\n${sign}`
      : `السلام عليكم،\n\nأنا ${f.name.trim()} من منظمة أيسك في مصر، وهي منظمة يديرها الشباب. أكتب إليكم بخصوص:\n\n${about}\n\nنود المشاركة بركن صغير نتحدث فيه مع الطلاب عن فرص التطوع والتدريب في الخارج. نحتاج إلى طاولة ومكان لشخصين أو ثلاثة.\n\nهل ما زالت هناك أماكن متاحة للعارضين أو الشركاء؟ وما الشروط والتكلفة؟\n\nشكرًا لكم،\n${sign}`;
  }
  const about = `${e.title}${day('en-GB') ? ` (${day('en-GB')}${e.city ? ', ' + e.city : ''})` : ''}`;
  return f.purpose === 'pr'
    ? `Hello${to ? ' ' + to + ' team' : ''},\n\nI'm ${f.name.trim()} from AIESEC in Egypt, a youth-run organization. I'm writing about ${about}.\n\nWe'd like to work with you on PR: we share the event with the students who follow us, and you list AIESEC among your community partners. We can agree on the content and posting dates that suit you.\n\nCould we have a short call this week, or could you point me to the person who handles partnerships?\n\nThank you,\n${sign}`
    : `Hello${to ? ' ' + to + ' team' : ''},\n\nI'm ${f.name.trim()} from AIESEC in Egypt, a youth-run organization. I'm writing about ${about}.\n\nWe'd like to run a small booth and talk to students about volunteering and internships abroad. We need one table and space for two or three people.\n\nAre there still places for exhibitors or community partners, and what are the terms and cost?\n\nThank you,\n${sign}`;
}

/* ---------- calendar links ---------- */

const ymd = (day) => new Date(day * 864e5).toISOString().slice(0, 10).replace(/-/g, '');
const utc = (iso) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');

function calendarDates(e) {
  if (!e.has_time || !clock(e.start)) return [ymd(e.from), ymd(e.to + 1), true];
  return [utc(e.start), clock(e.end) ? utc(e.end) : utc(e.start), false];
}

function googleCalendar(e) {
  const [a, b] = calendarDates(e);
  return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
    action: 'TEMPLATE', text: e.title, dates: `${a}/${b}`, location: place(e), details: [e.event_url, ...e.organizer.contacts.map((c) => c.value)].filter(Boolean).join('\n'),
  });
}

function ics(e) {
  const [a, b, whole] = calendarDates(e);
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');
  // The format limits lines to 75 bytes; 35 characters is safe for Arabic and emoji.
  const wrap = (line) => [...line].reduce((acc, c, i) => acc + (i && i % 35 === 0 ? '\r\n ' : '') + c, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Egypt B2C RADAR//EN', 'BEGIN:VEVENT', `UID:${e.key}@egypt-b2c-radar`, `DTSTAMP:${utc(radar.generated_at)}`,
    `DTSTART${whole ? ';VALUE=DATE' : ''}:${a}`, b !== a && `DTEND${whole ? ';VALUE=DATE' : ''}:${b}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(place(e))}`, `URL:${e.event_url}`, 'END:VEVENT', 'END:VCALENDAR', ''].filter((l) => l !== false).map(wrap).join('\r\n');
}

/* ---------- sources and display panel ---------- */

// A source that answers but suddenly gives less than half is usually a page that changed its layout.
const hasDropped = (s) => s.before >= 4 && s.count < s.before / 2;
const isSick = (s) => s.status === 'Failed' || hasDropped(s);

function sourceRow(s) {
  const at = (iso) => `${shortDay(dayOf(iso))}, ${clock(iso)}`;
  const facts = [
    Number.isFinite(s.before) && s.before !== s.count && `${s.before} in the run before${hasDropped(s) ? ', so check this source' : ''}`,
    s.status === 'Failed' && s.last_ok && `last read properly ${at(s.last_ok)}`,
    s.cost && s.cost.seconds > 0 && `${s.cost.seconds.toFixed(1)} s`,
    s.cost && s.cost.reused > 0 && `${plural(s.cost.reused, 'unchanged page')} not opened again`,
  ].filter(Boolean).join(' · ');
  return h('li', null, h('span.status.s-' + (isSick(s) ? 'failed' : s.status.toLowerCase()), null, hasDropped(s) && s.status !== 'Failed' ? 'Dropped' : s.status),
    h('span', null, s.name), h('b', null, String(s.count)),
    s.note && h('small', null, s.note.split('\n')[0]), facts && h('small', null, facts));
}

function setTheme(id) {
  const apply = () => {
    document.documentElement.dataset.theme = id;
    $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  };
  store.set('theme', id);
  if (document.startViewTransition && !calm.matches) document.startViewTransition(apply).ready.catch(() => {}); else apply(); // a newer switch skips the older fade
}

function openPanel() {
  $('#palette').close();
  const d = $('#panel');
  const made = radar.generated_at;
  const age = today - dayOf(made);
  put(d, [
    h('header', null, h('h2', { id: 'panel-title', tabindex: '-1', autofocus: true }, 'Sources and display'), closeButton(d)),
    h('section', null, h('h3', null, 'Theme'), h('fieldset.seg', null, h('legend.sr', null, 'Theme'),
      Object.entries(THEMES).map(([id, label]) => h('label', null,
        h('input', { type: 'radio', name: 'theme', value: id, checked: document.documentElement.dataset.theme === id, onchange: () => setTheme(id) }), h('span', null, label)))),
      domeBlocked() ? h('p.meta', null, `The 3D radar is off because ${domeBlocked()}.`)
        : h('label.check', null, h('input', { type: 'checkbox', id: 'dome-on', checked: store.get('dome') !== 'off', onchange: (ev) => { store.set('dome', ev.target.checked ? 'on' : 'off'); if (!ev.target.checked) dome?.stop('off'); scheduleDome(); } }), h('span', null, 'Show the 3D radar'))),
    h('section', null, h('h3', null, `Download all ${radar.events.length} events`), h('div.acts', null,
      h('a.btn', { href: 'events.xlsx', download: true }, 'Excel'), h('a.btn', { href: 'events.csv', download: true }, 'CSV'),
      h('button.btn', { type: 'button', onclick: () => exportLeads(leadRows(radar.events)) }, 'Leads CSV'))),
    h('section', null, h('h3', null, 'Sources'),
      h('p.meta', null, `Last run ${shortDay(dayOf(made))}, ${clock(made)} Cairo time${age > 0 ? `, ${plural(age, 'day')} ago` : ''}.`),
      h('p.meta', null, `${plural(radar.sources.filter(isSick).length, 'source')} to look at. Events from a failed source stay listed for 7 days.`),
      h('ul.sources', null, [...radar.sources].sort((a, b) => isSick(b) - isSick(a)).map(sourceRow))),
    radar.review.length > 0 && h('section', null, h('h3', null, 'To review, not counted'),
      h('ul', null, radar.review.map((r) => h('li', null, out(r.url || r.event_url, r.title || r.url))))),
    h('section', null, h('h3', null, 'Team tools'), h('div.acts', null, h('button.btn', { type: 'button', onclick: () => openTeam() }, 'Add an event')))]);
  d.showModal();
  d.scrollTop = 0;
}

/* ---------- team tools: passcode, Scrape now, add an event, Facebook clipper ---------- */

const later = (ms) => new Promise((done) => setTimeout(done, ms));
let running = false;

async function ask(action, more) {
  let res, body;
  try {
    res = await fetch('api/radar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, passcode: store.get('passcode'), ...more }),
    });
    body = await res.json();
  } catch (e) { throw new Error('The server did not answer. Check your connection and try again.'); }
  if (!res.ok) {
    if (res.status === 401) store.set('passcode', '');
    throw Object.assign(new Error(body.error || 'Something went wrong.'), { status: res.status });
  }
  return body;
}

// Follows a GitHub run until its dataset is live on this site. `show` gets the real step name.
async function follow(run, show) {
  let misses = 0;
  for (;;) {
    let p;
    try { p = await ask('status', { run }); misses = 0; } catch (e) {
      if (e.status === 401 || ++misses > 5) throw e;
      await later(5000);
      continue;
    }
    if (p.done && !p.ok) throw Object.assign(new Error(p.step ? `The run stopped at: ${p.step}.` : 'The run was canceled.'), { url: p.url, step: p.step });
    show(p.done ? 'Updating the site' : p.step || 'Starting');
    if (p.done) break;
    await later(5000);
  }
  for (const end = Date.now() + 6 * 6e4; Date.now() < end; await later(4000)) {
    const data = await fetch('events.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => null);
    // A later run may already have replaced this one. Run numbers only go up.
    if (data && data.run && Number(data.run.id) >= run) { dome?.stop('reload'); await load(); return data; }
  }
  throw new Error('The run finished, but the site has not updated yet. Reload in a few minutes.');
}

async function scrapeNow() {
  if (running) { toast('A run is already in progress.'); return; }
  if (!store.get('passcode')) { openTeam(); return; }
  const button = $('#scrape'), label = $('#scrape span');
  running = true;
  button.classList.add('busy');
  const show = (text) => { label.textContent = text; };
  show('Starting');
  try {
    const { run, joined } = await ask('scrape');
    toast(joined ? 'A run is already in progress. Following it.' : 'Started. The button shows each step until the new list is live.', 6000);
    const data = await follow(run, show);
    const failed = data.sources.filter((s) => s.status === 'Failed').map((s) => s.name.replace('Official: ', ''));
    toast(`Done: ${plural(data.events.length, 'event')}, ${data.run.new} new, ${data.run.removed} removed.${failed.length ? ` Failed: ${failed.join(', ')}.` : ''}`, 9000);
  } catch (e) {
    if (e.status === 401) openTeam();
    toast(e.message, 9000);
  } finally {
    running = false;
    button.classList.remove('busy');
    show('Scrape now');
  }
}

const google = (q) => 'https://www.google.com/search?tbs=qdr:m&q=' + encodeURIComponent(q);
const SOCIAL = [
  ['Facebook events: student events in Egypt', 'https://www.facebook.com/events/search/?q=' + encodeURIComponent('student Egypt')],
  ['Facebook events: ملتقى توظيف', 'https://www.facebook.com/events/search/?q=' + encodeURIComponent('ملتقى توظيف')],
  ['Facebook events: hackathon in Cairo', 'https://www.facebook.com/events/search/?q=' + encodeURIComponent('hackathon Cairo')],
  ['Instagram posts, last month: university events', google('site:instagram.com (summit OR conference OR "career fair" OR hackathon) (Cairo OR Egypt) university')],
  ['Instagram posts, last month: in Arabic', google('site:instagram.com (مؤتمر OR ملتقى OR معرض OR هاكاثون) (جامعة OR طلاب) مصر')],
  ['Facebook posts, last month: call for partners', google('site:facebook.com ("call for partners" OR "call for sponsors" OR exhibitors) students Egypt')],
];

function openTeam(clip) {
  $('#palette').close();
  $('#panel').close();
  const d = $('#team');
  const top = (title) => h('header', null, h('h2', { id: 'team-title', tabindex: '-1' }, title), closeButton(d));
  if (!store.get('passcode')) {
    const input = h('input', { type: 'password', name: 'passcode', autocomplete: 'current-password', required: true, autofocus: true });
    const said = h('p.said', { role: 'alert' });
    put(d, [top('Team tools'), h('section', null, h('form.pitch', {
      onsubmit: async (ev) => {
        ev.preventDefault();
        said.textContent = 'Checking';
        store.set('passcode', input.value);
        try { await ask('check'); openTeam(clip); } catch (e) { store.set('passcode', ''); said.textContent = e.message; input.select(); }
      },
    }, h('p.meta', null, 'Viewing is open to everyone. Scrape now and adding events need the team passcode.'),
    h('label', null, h('span', null, 'Team passcode'), input), h('button.btn.main', { type: 'submit' }, 'Unlock'), said))]);
  } else {
    put(d, [top('Team tools'),
      h('section', null, addForm(clip)),
      h('section', null, h('h3', null, 'Clip from any page'),
        h('p.meta', null, 'Drag this to your bookmarks bar. Click it on a Facebook event, an Instagram post or any event page, and the form above opens with what that page states. Select text first to use it as the description.'),
        h('div.acts', null, h('a.btn', {
          href: `javascript:${encodeURIComponent(`(${radarClip})(${JSON.stringify(location.origin + location.pathname)})`)}`,
          onclick: (ev) => { ev.preventDefault(); toast('Drag it to the bookmarks bar instead of clicking it.'); },
        }, 'Clip to RADAR')),
        h('p.meta', null, 'On Android, install this site from the Chrome menu. RADAR then appears in the Share list of other apps.')),
      h('section', null, h('h3', null, 'Look on social media'),
        h('p.meta', null, 'These searches open in a new tab, with your own account where one is needed. Clip what you find.'),
        h('ul', null, SOCIAL.map(([label, url]) => h('li', null, out(url, label))))),
      h('section', null, h('h3', null, 'This device'), h('p.meta', null, 'The passcode is saved in this browser.'),
        h('div.acts', null, h('button.btn', { type: 'button', onclick: () => { store.set('passcode', ''); openTeam(); } }, 'Forget passcode')))]);
  }
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}

function addForm(clip = {}) {
  const field = (name, label, type, limit, more) => h('label', null, h('span', null, label),
    h(type === 'area' ? 'textarea' : 'input', { name, type: type === 'area' ? null : type, rows: type === 'area' ? 4 : null, maxlength: limit, dir: 'auto', value: clip[name] || '', ...more }));
  const tick = (name, label, more) => h('label.check', null, h('input', { type: 'checkbox', name, value: '1', ...more }), h('span', null, label));
  const said = h('p.said', { role: 'status' });
  const button = h('button.btn.main', { type: 'submit' }, 'Add event');
  const last = new Date(Date.parse(new Date().toISOString().slice(0, 10)));
  last.setUTCMonth(last.getUTCMonth() + 6);
  const form = h('form.pitch', {
    onsubmit: async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
      const at = (day, time) => day && day + (time ? 'T' + time : '');
      const event = {
        ...Object.fromEntries(['title', 'url', 'when_text', 'place', 'address', 'organizer', 'price_text', 'registration_url', 'description'].map((k) => [k, f[k]])),
        start: at(f.start_day, f.start_time), end: at(f.end_day, f.end_time), in_egypt: f.in_egypt === '1', is_online: f.is_online === '1',
      };
      if (dayOf(f.end_day || f.start_day) < today) { said.textContent = 'This event is already over.'; return; }
      button.disabled = true;
      const show = (text) => { said.textContent = `${text}. This takes one to three minutes.`; };
      show('Sending');
      try {
        const { run } = await ask('add', { event });
        const data = await follow(run, show);
        $('#team').close();
        toast(`Added "${event.title}". ${plural(data.events.length, 'event')} on the radar.`, 9000);
      } catch (e) {
        put(said, [e.step === 'Check the event' ? 'Not added: the event did not pass the checks. ' : e.message + ' ', e.url && out(e.url, 'See why on GitHub')]);
        button.disabled = false;
      }
    },
  },
  h('h3', null, 'Add an event'),
  clip.notes && clip.notes.map((n) => h('p.meta', { dir: 'auto' }, n)),
  field('title', 'Title, exactly as announced', 'text', 200, { required: true }),
  field('url', 'Link to the event page or post', 'url', 500, { required: true, pattern: 'https://.+', title: 'A full address that starts with https://', dir: 'ltr' }),
  h('div.pair', null, field('start_day', 'Starts on', 'date', null, { required: true, max: last.toISOString().slice(0, 10) }), field('start_time', 'At (Cairo time)', 'time')),
  h('div.pair', null, field('end_day', 'Ends on (optional)', 'date'), field('end_time', 'At (optional)', 'time')),
  field('place', 'Venue', 'text', 200), field('address', 'City or address', 'text', 300),
  tick('in_egypt', 'I checked: this event is in Egypt', { required: !clip.is_online }), tick('is_online', 'Online only, with an Egyptian organizer', {
    checked: clip.is_online, onchange: (ev) => { form.elements.in_egypt.required = !ev.target.checked; },
  }),
  field('organizer', 'Organizer', 'text', 200), field('price_text', 'Price', 'text', 100),
  field('registration_url', 'Registration link', 'url', 500, { dir: 'ltr' }), field('when_text', 'Date as published', 'text', 200),
  field('description', 'Description', 'area', 1500),
  h('p.meta', null, 'The list is public. Leave out private phone numbers and personal emails.'),
  button, said);
  return form;
}

// '#add=' comes from the bookmark, but anyone can craft such a link: take plain text only, fill visible fields, send nothing.
function readClip() {
  if (!location.hash.startsWith('#add=')) return;
  const hash = location.hash;
  history.replaceState(history.state, '', location.pathname + location.search);
  let c;
  try { c = JSON.parse(decodeURIComponent(hash.slice(5))); } catch (e) { /* cut or broken link */ }
  if (!c || typeof c !== 'object') { toast('That clip could not be read. Open the event and click the bookmark again.', 6000); return; }
  const text = (v, limit) => (typeof v === 'string' ? v.slice(0, limit) : '');
  const cairo = (v) => {
    // Without an offset the page states local time, and without a time it states none.
    const plain = text(v, 40).match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?)?$/);
    if (plain) return [plain[1], plain[2] || ''];
    const d = new Date(text(v, 40) || NaN);
    return Number.isNaN(+d) ? ['', ''] : new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' }).format(d).split(' ');
  };
  const clip = {
    title: text(c.title, 200), url: text(c.url, 500), place: text(c.place, 200), address: text(c.address, 300), when_text: text(c.when_text, 200),
    registration_url: text(c.registration_url, 500), description: text(c.description, 1500), is_online: c.is_online === true,
    organizer: (Array.isArray(c.hosts) ? c.hosts : []).filter((x) => typeof x === 'string').join(', ').slice(0, 200),
  };
  [clip.start_day, clip.start_time] = cairo(c.start);
  [clip.end_day, clip.end_time] = cairo(c.end);
  const missing = [['title', 'title'], ['start_day', 'start'], ['place', 'venue'], ['address', 'address'], ['organizer', 'organizer'], ['description', 'description']]
    .filter(([k]) => !clip[k]).map(([, l]) => l);
  const from = /(^|\.)facebook\.com$/.test(host(clip.url)) ? 'Facebook' : isWeb(clip.url) ? host(clip.url) : 'The page';
  clip.notes = [
    c.is_canceled === true && `${from} marks this event as canceled.`,
    c.found > 1 && `That page lists ${plural(Number(c.found) || 0, 'event')}. Open the one you want and clip it, or fill in the date yourself.`,
    clip.when_text && `${from} shows: ${clip.when_text}. Compare it with the Cairo time below.`,
    missing.length && `${from} did not give: ${missing.join(', ')}. ${from === 'Facebook' ? 'Refresh it and clip again, or fill' : 'Fill'} them in from what the organizer wrote.`,
  ].filter(Boolean);
  openTeam(clip);
}

// Android's Share list opens this page with the shared text in the address. Same rule: plain text, visible fields, nothing sent.
function readShare() {
  const p = new URLSearchParams(location.search);
  const [title, text, url] = ['share_title', 'share_text', 'share_url'].map((k) => (p.get(k) || '').trim());
  if (!title && !text && !url) return;
  history.replaceState(null, '', urlFor(state));
  const link = (`${url} ${text}`.match(/https:\/\/[^\s"<>]+/) || [''])[0];
  const rest = text.replace(link, '').trim();
  openTeam({
    title: title.slice(0, 200), url: link.slice(0, 500), description: rest.slice(0, 1500),
    notes: [`Shared from ${link ? host(link) : 'another app'}. ${link ? '' : 'No https link came with it. '}Add the date and place from what the organizer wrote.`],
  });
}

/* ---------- Ctrl+K ---------- */

let options = [], pickAt = 0;

function paletteResults(q) {
  const words = fold(q).split(' ').filter(Boolean);
  const hit = (s) => words.every((w) => s.includes(w));
  const commands = [
    ...Object.entries(VIEWS).map(([id, l]) => [`${l} view`, () => set({ view: id }, state.view !== id)]),
    ...Object.entries(THEMES).map(([id, l]) => [`${l} theme`, () => setTheme(id)]),
    ['Sources and downloads', openPanel],
    ...Object.entries(ONLY).map(([id, l]) => [l, () => set({ only: id })]),
    ['Scrape now', scrapeNow],
    ['Add an event', () => openTeam()],
    ['Clear filters', clearFilters],
  ].filter(([l]) => hit(fold(l))).map(([label, run]) => ({ label, run, side: 'Command' }));
  const events = [...radar.events, ...radar.horizon].filter((e) => hit(e.text)).sort(ORDER.score)
    .sort((a, b) => hit(fold(b.title)) - hit(fold(a.title)))
    .map((e) => ({ label: e.title, run: () => openEvent(e), side: e.from === null ? e.when_text || '' : shortDay(e.from) }));
  const named = commands.filter((c) => words.length && fold(c.label).startsWith(words.join(' ')));
  return words.length ? [...named, ...events.slice(0, 7), ...commands.filter((c) => !named.includes(c))] : [...events.slice(0, 4), ...commands];
}

function drawPalette() {
  options = paletteResults($('#palette-q').value);
  pickAt = Math.min(pickAt, Math.max(options.length - 1, 0));
  $('#palette-list').replaceChildren(...(options.length ? options.map((o, i) => h('li', {
    role: 'option', id: 'opt-' + i, 'aria-selected': i === pickAt, onclick: () => choose(i),
  }, h('span', { dir: 'auto' }, o.label), h('small', null, o.side))) : [h('li.none', null, 'Nothing by that name. Try a venue or a city.')]));
  $('#palette-q').setAttribute('aria-activedescendant', options.length ? 'opt-' + pickAt : '');
  $('#opt-' + pickAt)?.scrollIntoView({ block: 'nearest' });
}

function choose(i) {
  const o = options[i];
  if (!o) return;
  $('#palette').close();
  o.run();
}

function openPalette() {
  if (!radar || $('#palette').open) return;
  $('#panel').close();
  $('#palette-q').value = '';
  pickAt = 0;
  drawPalette();
  $('#palette').showModal();
}

/* ---------- wiring ---------- */

$('#filters').addEventListener('submit', (ev) => ev.preventDefault());
$('#filters').addEventListener('input', (ev) => {
  const { name, value, checked, type } = ev.target;
  if (radar && name) set({ [name]: type === 'checkbox' ? (checked ? '1' : '') : value });
});
$('#more-filters').addEventListener('click', (ev) => {
  const open = $('#filters').classList.toggle('open');
  ev.currentTarget.setAttribute('aria-expanded', open);
});
$('#dome-pause').addEventListener('click', () => {
  const paused = $('#dome-pause').getAttribute('aria-pressed') !== 'true';
  store.set('dome', paused ? 'paused' : 'on');
  dome?.pause(paused);
  markPause(paused);
});
calm.addEventListener('change', () => { if (calm.matches) dome?.stop('calm'); if (radar) scheduleDome(); });
addEventListener('resize', () => { if (radar) placeMarker(); });
document.fonts?.ready.then(() => { if (radar) placeMarker(); });
$('#clear').addEventListener('click', clearFilters);
$('#open-palette').addEventListener('click', openPalette);
$('#open-panel').addEventListener('click', () => radar && openPanel());
$('#scrape').addEventListener('click', () => radar && scrapeNow());
addEventListener('hashchange', () => radar && readClip());
$('#palette-q').addEventListener('input', () => { pickAt = 0; drawPalette(); });
$('#palette-q').addEventListener('keydown', (ev) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
  if (step && options.length) { ev.preventDefault(); pickAt = (pickAt + step + options.length) % options.length; drawPalette(); }
  if (ev.key === 'Enter') { ev.preventDefault(); choose(pickAt); }
});
addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); openPalette(); }
  if (ev.key === '/' && !ev.ctrlKey && !ev.target.closest('input, textarea, select, dialog')) { ev.preventDefault(); $('#filters [name=q]').focus(); }
});
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); });
$('#drawer').addEventListener('close', (ev) => {
  // The list may have been redrawn while the drawer was open, so find the same button again.
  if (opener && (document.activeElement === document.body || ev.target.contains(document.activeElement))) $(`[data-f="${CSS.escape(opener)}"]`)?.focus({ preventScroll: true });
  if (leaving || ev.target.open || !new URLSearchParams(location.search).has('e')) return;
  if (history.state?.drawer) { leaving = true; history.back(); } else history.replaceState(null, '', urlFor(state));
});
addEventListener('popstate', () => { leaving = false; if (radar) { readUrl(); syncDrawer(); } });

load().then(() => { if (radar) { readClip(); readShare(); } });
