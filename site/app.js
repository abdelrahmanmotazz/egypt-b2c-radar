'use strict';
// Everything on screen comes from events.json. Scraped text only ever goes in as text nodes.

const $ = (s, root = document) => root.querySelector(s);
const VIEWS = { cards: 'Cards', map: 'Map', table: 'Table', clash: 'Conflicts', calendar: 'Calendar', leads: 'Leads' };
const THEMES = { night: 'Night', oled: 'OLED black', day: 'Daylight' };
const SORTS = { score: 'Highest score', date: 'Soonest first', title: 'Title A to Z', city: 'City A to Z' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const NO_CITY = 'City not stated';
const ONLY = { new: 'New this week', moved: 'Changed this week', pitch: 'Ready to pitch', star: 'Shortlist' };
const SCALES = { week: ['Week', 7], month: ['30 days', 30], all: ['6 months', 182] };
const TABS = ['cards', 'map', 'calendar', 'clash']; // a phone shows these four and More
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const mouse = matchMedia('(hover: hover) and (pointer: fine)');

let radar, byKey, today, clashes, launch;
let state = {};
let calDay;
let onlyClashes = false;
let opener;
let spots = [];
let shownNow = [];
let stage = null, dial = null, waiting = [];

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
  t.classList.remove('on');
  void t.offsetWidth; // restarts the entrance when one message follows another
  t.replaceChildren(h('i', { 'aria-hidden': 'true' }), h('span', { dir: 'auto' }, text));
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
  // The page takes its shape before the list arrives, so nothing jumps when it does.
  const first = new URLSearchParams(location.search).get('view');
  document.body.dataset.view = VIEWS[first] ? first : 'cards';
  document.body.classList.remove('broken');
  buildNav();
  $('#nav').inert = true;
  try {
    const res = await fetch('events.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    radar = await res.json();
  } catch (err) {
    $('#view').className = '';
    document.body.classList.add('broken');
    $('#view').replaceChildren(h('div.empty', { role: 'alert' }, h('span.score.unread', { 'aria-hidden': 'true' }, ring(0)), h('h2', null, 'The list did not load'),
      h('p', null, navigator.onLine ? `events.json answered with: ${err.message}.` : 'This device is offline, and no earlier list is saved here.'),
      h('button.btn.main', { type: 'button', onclick: load }, 'Try again')));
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
    e.zone = zoneOf(e.city);
    e.text = fold([e.title, e.venue, e.city, e.organizer.name, e.category, e.description].join(' '));
    byKey.set(e.key, e);
  }
  clashes = findClashes(radar.events);
  // Everything found on the first day would count as new, so that day is left out.
  launch = radar.events.reduce((m, e) => Math.min(m, dayOf(e.first_seen)), today);

  findNext();
  $('#nav').inert = false;
  buildKpis();
  buildScope();
  buildTicker();
  buildFilters();
  buildHorizon();
  buildHealth();
  const made = radar.generated_at, sick = radar.sources.filter(isSick).length;
  put($('#fresh'), ['Updated ', h('b', null, `${dayOf(made) === today ? '' : shortDay(dayOf(made)) + ', '}${clock(made)}`), `, ${radar.sources.length - sick} of ${radar.sources.length} sources read`]);
  $('#fresh').title = 'Cairo time';
  const says = `Sources and display${sick ? `, ${plural(sick, 'source')} to look at` : ''}`;
  $('#open-panel').classList.toggle('warn', sick > 0);
  $('#open-panel').title = says;
  $('#open-panel').setAttribute('aria-label', says);
  readUrl();
  syncDrawer();
  if (!draft && store.get('draft')) { try { draft = { ...JSON.parse(store.get('draft')), small: true }; } catch (e) { /* unreadable draft */ } if (draft) drawDock(); }
  document.body.classList.add('ready');
  const mine = radar.events.filter((e) => e.changed && stars().has(e.id));
  if (mine.length) toast(mine.length === 1 ? `On your shortlist, changed: ${mine[0].title}` : `${mine.length} events on your shortlist changed.`, 8000);
  if (stage) mountDial(); else (window.requestIdleCallback || ((f) => setTimeout(f, 200)))(startStage, { timeout: 1500 });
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

const KEYS = ['view', 'q', 'city', 'zone', 'cat', 'src', 'pri', 'flag', 'only', 'ids', 'when', 'sort', 'cal'];
const DEFAULTS = { view: 'cards', sort: 'score' };

function readUrl() {
  const p = new URLSearchParams(location.search);
  state = {};
  for (const k of KEYS) state[k] = p.get(k) || DEFAULTS[k] || '';
  if (!VIEWS[state.view]) state.view = 'cards';
  if (!SORTS[state.sort]) state.sort = 'score';
  if (!ONLY[state.only]) state.only = '';
  if (!ZONES[state.zone]) state.zone = '';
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

const onDay = (e, day) => e.from <= day && e.to >= day;
function inTime(e) {
  if (state.when === 'week') return inWeek(e);
  return state.when.length === 10 ? onDay(e, dayOf(state.when)) : e.start.startsWith(state.when);
}

function matches(e, anywhere) {
  const words = fold(state.q).split(' ').filter(Boolean);
  return (anywhere === true || ((!state.city || (e.city || NO_CITY) === state.city) && (!state.zone || e.zone === state.zone)))
    && (!state.cat || e.category === state.cat)
    && (!state.src || e.sources.some((s) => s.name === state.src))
    && (!state.pri || e.priority === state.pri)
    && (!state.flag || e.is_flagship)
    && (!state.only || PICKS[state.only](e))
    && (!state.ids || state.ids.split('.').includes(e.id))
    && (!state.when || inTime(e))
    && words.every((w) => e.text.includes(w));
}

const ORDER = {
  score: (a, b) => b.score - a.score || a.from - b.from,
  date: (a, b) => a.from - b.from || b.score - a.score,
  title: (a, b) => a.title.localeCompare(b.title),
  city: (a, b) => !a.city - !b.city || (a.city || '').localeCompare(b.city || '') || b.score - a.score,
};

/* ---------- fixed parts of the page ---------- */

const ARABIC = /[\u0600-\u06ff]/;
// An event's name, in its own direction and with room for Arabic marks.
const named = (tag, e, props) => h(tag, { dir: 'auto', lang: ARABIC.test(e.title) ? 'ar' : null, ...props }, soft(e.title));
// TEDxFrenchUniversityinEgypt may break between its words, never inside one.
const soft = (title) => (/\S{15}/.test(title) ? title.split(/(?<=[a-z]{2})(?=[A-Z])/).flatMap((part, i) => (i ? [document.createElement('wbr'), part] : part)) : title);
const inPlace = (e) => (!state.city || (e.city || NO_CITY) === state.city) && (!state.zone || e.zone === state.zone);
const strongest = (list) => [...list].sort((a, b) => b.is_flagship - a.is_flagship || b.score - a.score || a.from - b.from)[0];

let nextUp, shownSignal;
function findNext() {
  const ahead = (list) => list.filter((e) => !hasEnded(e)).sort(ORDER.date)[0];
  nextUp = ahead(radar.events.filter((x) => x.is_flagship)) || ahead(radar.events);
}

// One focused signal: the next flagship, or the strongest event in whatever is filtered or pointed at.
function showSignal(e, why) {
  const box = $('#signal');
  if (!e) {
    dial?.focus(null);
    shownSignal = clockFor = null;
    put(box, [h('h2.name', null, 'Nothing matches'), h('p.meta', null, 'Every tick on the dial is dimmed by the filters.'), h('div.acts', null, h('button.btn.main', { type: 'button', onclick: clearFilters }, `Show all ${radar.events.length} events`))]);
    return;
  }
  const key = e.key + why;
  if (shownSignal === key) return;
  shownSignal = key;
  const found = e.organizer.contacts.filter(reaches).length;
  put(box, [
    h('p.why-now', null, h('span.pill.' + e.tier, null, why)),
    h('h2', null, named('button', e, { type: 'button', 'data-f': 'signal', onclick: () => openEvent(e) })),
    h('div.row.' + e.tier, null, scoreRing(e), h('div.pills', null,
      h('span.pill', null, whenLine(e)), h('span.pill', null, cityDot(e.zone), h('bdi', null, place(e))),
      found > 0 && h('span.pill', null, plural(found, 'contact') + ' found'))),
    h('div.acts', null, h('button.btn.main', { type: 'button', onclick: () => openEvent(e) }, 'Open event'), h('button.btn', { type: 'button', onclick: () => openDock(e) }, icon('pen'), 'Write a pitch'))]);
  $('#signal .why-now').append(h('span#clock'));
  drawClock(e);
  dial?.focus(radar.events.indexOf(e));
}

// Days, hours and minutes to the event on show. Only digits that changed roll.
let clockFor;
function drawClock(e = clockFor) {
  clockFor = e;
  const box = $('#signal .why-now > :last-child');
  if (!box || !e) return;
  const left = e.has_time ? Date.parse(e.start) - Date.now() : (e.from - today) * 864e5;
  const min = Math.floor(left / 6e4);
  const say = left <= 0 ? (hasEnded(e) ? 'Ended' : 'On now') : e.has_time ? `in ${min >= 1440 ? `${Math.floor(min / 1440)} d ` : ''}${Math.floor(min / 60) % 24} h ${min % 60} min` : until(e);
  if (box.dataset.say === say) return;
  const before = box.dataset.say || '';
  box.dataset.say = say;
  put(box, [h('span.sr', null, say), h('span', { 'aria-hidden': 'true' }, [...say].map((c, i) => (before && /\d/.test(c) && before[i] !== c ? h('i.roll', null, c) : c)))]);
}
setInterval(() => { if (radar && !document.hidden) drawClock(); }, 5000);

function buildNav() {
  const tab = (id, label, cls, run) => h('button' + cls, { type: 'button', 'data-view': id, onclick: run }, icon(id), h('span', null, label));
  $('#nav').replaceChildren(
    ...Object.entries(VIEWS).map(([id, label]) => tab(id, label, TABS.includes(id) ? '' : '.tab-wide', () => { set({ view: id }, state.view !== id); scrollTo(0, 0); })),
    tab('more', 'More', '.tab-more', openMore));
}

const KPIS = [['total', 'events', () => true, 'Show every event here'], ['high', 'high priority', (e) => e.priority === 'High', 'Score 8.5 or more'],
  ['flag', 'flagships', (e) => e.is_flagship, 'Named on the flagship watchlist'], ['week', 'this week', (e) => inWeek(e), '']];
const KPI_SETS = { total: {}, high: { pri: 'High' }, flag: { flag: '1' }, week: { when: 'week' } };
const NO_FILTER = { q: '', cat: '', src: '', pri: '', flag: '', only: '', ids: '', when: '' };

function buildKpis() {
  $('#kpis').replaceChildren(...KPIS.map(([id, label, , hint]) => h('button.kpi.' + id, {
    type: 'button', 'data-kpi': id, title: id === 'week' ? `On between ${shortDay(today)} and ${shortDay(today + 6)}` : hint,
    onclick: (ev) => set(id === 'total' ? NO_FILTER : ev.currentTarget.getAttribute('aria-pressed') === 'true' ? { pri: '', flag: '', when: '' } : { pri: '', flag: '', when: '', ...KPI_SETS[id] }),
  }, h('b'), h('span', null, label))));
}

// The numbers count the chosen place. The same four take the place of the name once the overview has scrolled away.
function showKpis() {
  const here = radar.events.filter(inPlace);
  const counts = KPIS.map(([id, label, test]) => [id, label, here.filter(test).length]);
  const first = !showKpis.was;
  const key = counts.map((c) => c[2]).join();
  if (showKpis.was === key) return;
  showKpis.was = key;
  const all = counts.map(([id, label, n]) => {
    const button = $(`.kpi.${id}`), b = button.firstChild, from = first ? 0 : +b.textContent;
    button.setAttribute('aria-label', `${n} ${label}`);
    b.style.setProperty('--w', `${String(n).length}ch`);
    b.textContent = String(n);
    return [b, from, n];
  });
  put($('#mini'), counts.map(([id, label, n]) => h('span.' + id, null, h('b', null, String(n)), label.replace(' priority', ''))));
  if (calm.matches || document.hidden) return;
  const began = performance.now(), long = first ? 900 : 420;
  const step = (now) => {
    if (showKpis.was !== key) return;
    const t = Math.min((now - began) / long, 1), k = 1 - (1 - t) ** 4;
    for (const [b, from, n] of all) b.textContent = String(Math.round(from + (n - from) * k));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const cityDot = (zone) => h('i.dot.z-' + zone, { 'aria-hidden': 'true' });

// Egypt, then a part of it, then a city.
function showPath() {
  const ev = radar.events, zone = state.zone || (state.city ? zoneOf(state.city === NO_CITY ? '' : state.city) : '');
  const step = (label, n, on, change, z) => h('button', { type: 'button', 'data-f': 'path-' + label, 'aria-pressed': on, onclick: () => set(change) }, z && cityDot(z), label, h('b', null, String(n)));
  const cities = zone ? [...new Set(ev.filter((e) => e.zone === zone).map((e) => e.city))] : [];
  put($('#path'), [
    step('Egypt', ev.length, !zone, { zone: '', city: '' }), icon('next'),
    Object.entries(ZONES).map(([id, [label]]) => [id, label, ev.filter((e) => e.zone === id).length]).filter(([id, , n]) => n && (!zone || zone === id || cities.length < 2))
      .map(([id, label, n]) => step(label, n, state.zone === id || (zone === id && cities.length < 2), state.zone === id ? { zone: '', city: '' } : { zone: id, city: '' }, id)),
    cities.length > 1 && [icon('next'), cities.map((c) => [c, ev.filter((e) => e.city === c).length]).sort((a, b) => b[1] - a[1]).map(([c, n]) => step(c, n, state.city === c, state.city === c ? { zone, city: '' } : { zone: '', city: c }))]]);
}

const isoDay = (day) => new Date(day * 864e5).toISOString().slice(0, 10);

function buildScope() {
  const scale = SCALES[store.get('scale')] ? store.get('scale') : 'all';
  $('#scale').replaceChildren(h('legend.sr', null, 'Time range'), ...Object.entries(SCALES).map(([id, [label]]) => h('label', null,
    h('input', { type: 'radio', name: 'scale', value: id, checked: id === scale, onchange: () => { store.set('scale', id); buildScope(); dial?.scale(daysOnDial()); render(); } }), h('span', null, label))));
  spots = [];
  const box = $('#scope');
  box.className = 's-' + scale + ' fresh';
  if (scale === 'all') drawMonths(box); else drawDays(box, SCALES[scale][1]);
  box.scrollLeft = 0;
}
const daysOnDial = () => { const s = SCALES[store.get('scale')] ? store.get('scale') : 'all'; return s === 'all' ? Math.max(182, ...radar.events.map((e) => e.from - today + 1)) : SCALES[s][1]; };

// The dial laid flat: one tick per event, as tall as its score.
const mark = (e, at, x) => {
  const el = h('i.' + e.tier, { title: e.title, '--h': e.score / 10, '--t': at.toFixed(3), '--x': x });
  spots.push([el, e]);
  return el;
};
const pointing = (when) => ({ onpointerenter: () => mouse.matches && faceTime(when), onpointerleave: () => faceTime(state.when), onfocus: () => faceTime(when), onblur: () => faceTime(state.when) });

function drawDays(box, length) {
  const days = Array.from({ length }, (_, i) => today + i).map((day) => [day, radar.events.filter((e) => onDay(e, day) && !hasEnded(e)).sort(ORDER.score)]);
  const busiest = days.reduce((m, d) => (d[1].length > m[1].length ? d : m));
  put($('#time-says'), busiest[1].length > 1 && [h('b', null, longDay(busiest[0])), ` is the busiest day, ${busiest[1].length} events`]);
  box.replaceChildren(...days.map(([day, list], nth) => {
    const p = parts(day), when = isoDay(day);
    return h('button.day' + (p.w === 6 || p.w === 0 ? '.off' : '') + (day === today ? '.now' : ''), {
      type: 'button', 'data-when': when, 'aria-label': `${longDay(day)}, ${plural(list.length, 'event')}`, disabled: !list.length, onclick: () => set({ when: state.when === when ? '' : when }), ...pointing(when),
    },
    h('span.marks', { 'aria-hidden': 'true' }, list.map((e) => mark(e, nth / length))),
    h('span.label', { 'aria-hidden': 'true' }, h('small', null, p.d === 1 && length > 7 ? MONTHS[p.m] : DAYS[p.w]), h('b', null, String(p.d))));
  }));
}

function drawMonths(box) {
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
  put($('#time-says'), ['Each tick is an event, as tall as its score']);
  box.replaceChildren(...months.map((ym, nth) => {
    const own = ev.filter((e) => e.start.startsWith(ym)).sort(ORDER.date);
    const sameDay = {};
    return h('button.month', { type: 'button', 'data-when': ym, 'aria-label': `${monthName(ym)}, ${plural(own.length, 'event')}`, onclick: () => set({ when: state.when === ym ? '' : ym }), ...pointing(ym) },
      h('span.marks', { 'aria-hidden': 'true' }, own.map((e) => {
        const d = +e.start.slice(8, 10), all = own.filter((x) => x.from === e.from).length, i = sameDay[d] = (sameDay[d] ?? -1) + 1;
        return mark(e, (nth + d / 31) / months.length, ((d - 1 + (i + 0.5) / all) / 31.5).toFixed(4));
      })),
      h('span.label', null, MONTHS[+ym.slice(5) - 1], h('b', null, String(own.length))));
  }));
}

// What is on in the next two weeks, moving past. Pointing at it, or the button, holds it still.
function buildTicker() {
  const list = radar.events.filter((e) => !hasEnded(e) && e.from <= today + 14).sort(ORDER.date);
  const box = $('#ticker');
  box.hidden = !list.length;
  const row = (copy) => h('ul', { '--for': `${list.length * 7}s`, 'aria-hidden': copy ? 'true' : null }, list.map((e) => h('li', null, h('button', { type: 'button', tabindex: copy ? '-1' : null, onclick: () => openEvent(e) },
    countdown(e), named('span.name', e), h('span.meta', null, cityDot(e.zone), e.city || NO_CITY)))));
  const hold = h('button.hold', { type: 'button', onclick: () => { store.set('ticker', box.classList.toggle('held') ? 'held' : ''); say(); } });
  const say = () => { const held = box.classList.contains('held'); hold.setAttribute('aria-label', held ? 'Move the ticker' : 'Hold the ticker'); hold.replaceChildren(icon(held ? 'play' : 'pause')); };
  box.classList.toggle('held', store.get('ticker') === 'held');
  say();
  put(box, [h('div.lane-track', null, row(), row(true)), hold]);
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
  const box = $('#horizon'), list = radar.horizon;
  box.hidden = !list.length;
  put(box, [h('div', null, h('div', null, h('h2', null, 'Horizon'), h('p', null, 'Later than six months, or without an exact date yet. Not counted above.')),
    h('ul', null, list.map((e) => h('li', null, h('button', { type: 'button', 'data-f': 'hz-' + e.key, onclick: () => openEvent(e) },
      h('span.hz-date', null, e.from === null ? e.when_text || 'No date yet' : `${range(e.from, e.to)}${parts(e.from).y === parts(today).y ? '' : ` ${parts(e.from).y}`}`),
      named('span.name', e))))))]);
}

/* ---------- source health ---------- */

// A source that answers but suddenly gives less than half is usually a page that changed its layout.
const hasDropped = (s) => s.before >= 4 && s.count < s.before / 2;
const statusOf = (s) => (s.status !== 'Failed' && s.status !== 'Blocked' && hasDropped(s) ? 'Dropped' : s.status);
const isSick = (s) => ['Failed', 'Blocked', 'Dropped'].includes(statusOf(s));
const statusMark = (s) => h('span.status.s-' + statusOf(s).toLowerCase(), null, statusOf(s));
const byHealth = (a, b) => isSick(b) - isSick(a) || b.count - a.count;
const sourceTally = () => ['OK', 'Empty', 'Dropped', 'Failed', 'Blocked'].map((k) => [k, radar.sources.filter((s) => statusOf(s) === k).length]).filter(([, n]) => n);

// Seven days, from what the file can prove: the last run, the last good read, and days when a source brought new events.
function weekStrip(s) {
  const run = dayOf(radar.generated_at);
  const days = Array.from({ length: 7 }, (_, i) => run - 6 + i).map((day) => {
    const found = radar.events.filter((e) => dayOf(e.first_seen) === day && e.sources.some((x) => x.name === s.name)).length;
    if (day === run) return [isSick(s) ? '.bad' : s.status === 'Empty' ? '.void' : '.on', `${shortDay(day)}: ${statusOf(s)}, ${plural(s.count, 'event')}`];
    if (found || (s.last_ok && dayOf(s.last_ok) === day)) return ['.on', `${shortDay(day)}: read${found ? `, ${found} new` : ''}`];
    return ['', `${shortDay(day)}: no record`];
  });
  return h('span.strip', { role: 'img', 'aria-label': days.map(([, say]) => say).join('. ') }, days.map(([cls, say]) => h('i' + cls, { title: say })));
}

function buildHealth() {
  if (!$('#sky').firstChild) $('#sky').append(...skyline());
  const order = [...radar.sources].sort(byHealth);
  put($('#health'), [
    h('div.health-top', null, h('div', null, h('h2', null, 'Source health'),
      h('p', null, `${plural(order.length, 'source')}, last run ${shortDay(dayOf(radar.generated_at))} at ${clock(radar.generated_at)}, Cairo time. Each strip is the last seven days: full height was read, half height was empty or failed, and an outline means no record was kept.`),
      h('div.tallies', null, sourceTally().map(([k, n]) => h('span.status.s-' + k.toLowerCase(), null, `${n} ${k}`)))),
    h('div.acts', null, h('button.btn', { type: 'button', onclick: openPanel }, 'Source details'), h('button.btn', { type: 'button', onclick: openKeys }, 'Keyboard shortcuts', h('kbd', null, '?')))),
    h('ul', null, order.map((s) => h('li', null, h('div', null, h('span', null, s.name), h('small', null, `${plural(s.count, 'event')}${s.last_ok ? `, last read ${shortDay(dayOf(s.last_ok))} ${clock(s.last_ok)}` : ', never read'}`)), weekStrip(s), statusMark(s))))]);
}

/* ---------- 3D: an accent, never a dependency ---------- */

function flatBecause() {
  if (navigator.connection?.saveData) return 'data saver is on';
  if (navigator.deviceMemory < 4 || navigator.hardwareConcurrency < 4) return 'this device needs its power for the list';
  return '';
}

// Pointing at a day puts that day's strongest event in focus. Pointing away goes back to the selection.
function faceTime(when) {
  if (!radar) return;
  const pool = shownNow.length ? shownNow : radar.events;
  if (when && when !== state.when) {
    const list = radar.events.filter((e) => (when.length === 10 ? onDay(e, dayOf(when)) : e.start.startsWith(when)));
    if (list.length) { showSignal(strongest(list), `${when.length === 10 ? longDay(dayOf(when)) : monthName(when)}, ${plural(list.length, 'event')}`); return; }
  }
  const plain = pool.length === radar.events.length;
  const e = plain ? nextUp : strongest(pool.filter((x) => !hasEnded(x))) || pool[0];
  showSignal(shownNow.length ? e : null, plain ? (e.is_flagship ? 'Next flagship' : 'Next event') : e?.is_flagship ? 'Flagship in this selection' : 'Strongest in this selection');
}

const wideDeck = matchMedia('(min-width: 1024px)');

// The light belongs to the overview. Behind the lists it goes out, and stops costing anything.
let light = null;
const lightUp = () => light?.pause(document.body.classList.contains('past') || state.view !== 'cards');

async function startStage() {
  if (stage) return;
  try {
    const { mountStage } = await import('./scene.js');
    await document.fonts?.load('600 12px Archivo').catch(() => {});
    stage = await mountStage({ flatOnly: Boolean(flatBecause()) || store.get('3d') === 'off', calm: calm.matches, onFlat: (why) => { if (why !== 'off') document.documentElement.classList.add('lite'); } });
  } catch (e) { return; } // the page is complete without it
  if (stage.stats.mode === 'flat') document.documentElement.classList.add('lite');
  light = stage.add($('#field'), 'field');
  document.body.classList.add('staged');
  mountDial();
  for (const run of waiting.splice(0)) run();
}

const onRadar = (e) => ({ day: e.from - today, last: e.to - today, tier: e.tier, zone: e.zone, city: e.city, score: e.score, label: range(e.from, e.to) });
function mountDial() {
  dial?.remove();
  const first = parts(today);
  dial = stage.add($('#dial'), 'dial', {
    days: daysOnDial(), events: radar.events.map(onRadar),
    place: (w, ht) => (wideDeck.matches && w < 1280 ? { x: w * 0.735, y: ht * 0.52, r: Math.min(ht * 0.62, w * 0.222), quiet: [w * 0.34, w * 0.5] } : wideDeck.matches ? { x: w * 0.69, y: ht * 0.52, r: Math.min(ht * 0.62, w * 0.262), quiet: [w * 0.26, w * 0.46] } : { x: w / 2, y: ht * 0.52, r: Math.min(w * 0.4, ht * 0.62) }),
    marks: (days) => (days === 7 ? Array.from({ length: 7 }, (_, i) => [longDay(today + i), i + [-0.4, 0, 0, 0, 0, 0, 0.4][i]]) : days === 30 ? [0, 5, 10, 15, 20, 25, 29].map((i) => [i ? shortDay(today + i) : 'Today', i])
      : [['Today', 0], ...Array.from({ length: 7 }, (_, i) => { const day = Date.UTC(first.y, first.m + 1 + i, 1) / 864e5; return [MONTHS[parts(day).m], day - today]; }).filter(([, at]) => at > 9 && at < days)]),
  });
  const paused = store.get('globe') === 'paused';
  dial.pause(paused);
  markPause(paused);
  dial.show(radar.events.map((e) => matches(e)));
  faceTime(state.when);
  dial.focus(radar.events.indexOf(clockFor));
}

// Returns a canvas at once. The picture appears in it as soon as the 3D code is in.
function object(name, kind, data) {
  const canvas = h('canvas.' + name, { 'aria-hidden': 'true' });
  const mount = () => stage.add(canvas, kind, data);
  if (stage) mount(); else waiting.push(() => canvas.isConnected && mount());
  return canvas;
}

function markPause(paused) {
  const b = $('#dial-pause');
  b.setAttribute('aria-pressed', paused);
  b.title = paused ? 'Resume the radar' : 'Pause the radar';
  b.setAttribute('aria-label', b.title);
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
  return h('span.date', null, h('b', null, String(p.d).padStart(2, '0')), h('span.mo', null, h('span', null, ` ${MONTHS[p.m]} `), h('small', null, DAYS[p.w])));
}

// The closer it is, the louder it gets.
function countdown(e) {
  const days = e.from - today;
  const heat = hasEnded(e) ? 'ended' : days <= 3 ? 'now' : days <= 14 ? 'soon' : 'later';
  return h('span.until.u-' + heat, null, until(e));
}

const scoreRing = (e) => h('span.score.' + e.tier, { title: e.score_reasons.join('\n') }, ring(e.score), h('span.sr', null, 'Score '), h('b', null, e.score.toFixed(1)));

const quick = (e) => h('div.quick', null,
  h('button', { type: 'button', 'data-f': 'star-' + e.key, 'aria-pressed': stars().has(e.id), 'aria-label': `Shortlist ${e.title}`, title: 'Shortlist', onclick: (ev) => star(e, ev.currentTarget) }, icon('star')),
  h('button', { type: 'button', 'aria-label': `Write a pitch for ${e.title}`, title: 'Write a pitch', onclick: () => openDock(e) }, icon('pen')),
  isWeb(e.event_url) && h('a', { href: e.event_url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Official page for ${e.title}`, title: 'Official page' }, icon('open')));

function copyLink(e) {
  navigator.clipboard.writeText(location.origin + urlFor(DEFAULTS, e.key)).then(() => toast('Link copied'), () => toast('Copy was blocked. Open the event to copy its address.'));
}

function entry(e) {
  const plate = e.tier === 'flag' || e.tier === 'high';
  const time = [e.from === e.to ? hours(e) || 'Time not stated' : whenLine(e), e.more_dates.length && `+${plural(e.more_dates.length, 'more date')}`, e.price_text, hasEnded(e) && 'Ended', e.is_last_seen && 'Last seen earlier'].filter(Boolean).join(' · ');
  const title = h('h3.name', null, named('button', e, { type: 'button', 'data-f': 'ev-' + e.key, onclick: () => openEvent(e) }));
  const where = h('p.where-at', null, !(e.tier === 'flag') && cityDot(e.zone), h('bdi', null, place(e))), when = h('p.meta', null, time, newsMark(e), clashMark(e));
  const shell = (cls, ...kids) => h(`article.ev.${e.tier}.z-${e.zone}${cls}${hasEnded(e) ? '.ended' : ''}`, { 'data-k': e.key }, ...kids);
  if (e.tier === 'low') return shell('', dateBlock(e), h('div', null, title, where, when), quick(e), scoreRing(e));
  const found = e.organizer.contacts.filter(reaches).length;
  const facts = e.is_flagship && h('p.facts', null, e.footfall && h('span', null, h('b', null, e.footfall.number.toLocaleString('en')), ' attendance, per organizer'), h('span', null, found ? plural(found, 'contact') + ' found' : 'No contact stated'));
  const top = h('div.top', null, !plate && poster(e), dateBlock(e), scoreRing(e));
  const foot = h('div.foot-row', null, countdown(e), quick(e));
  return plate ? shell('.plate', poster(e), top, h('div.body', null, title, where, when, facts), foot) : shell('', top, h('div.body', null, title, where, when, foot));
}

/* ---------- views ---------- */

function render() {
  const moved = render.view !== state.view, atTop = moved && scrollY < innerHeight; // read before anything changes
  const focus = document.activeElement?.dataset?.f;
  const shown = radar.events.filter((e) => matches(e)).sort(ORDER[state.sort]);
  const total = radar.events.length;
  const active = ['q', 'city', 'zone', 'cat', 'src', 'pri', 'flag', 'only', 'ids', 'when'].filter((k) => state[k]);

  const names = { q: `“${state.q}”`, when: state.when === 'week' ? 'This week' : /^\d{4}-\d{2}$/.test(state.when) ? monthName(state.when) : state.when && longDay(dayOf(state.when)), zone: state.zone && ZONES[state.zone][0], flag: 'Flagships', pri: `${state.pri} priority`,
    ids: 'Shared shortlist', only: state.only === 'pitch' ? 'Ready to pitch: 6.0 or more, in person, two weeks away or later, contact stated' : ONLY[state.only] };
  const chips = active.map((k) => [k, names[k] || state[k]]);
  const drop = (k) => () => { set({ [k]: '' }); $('#chips button')?.focus(); };
  $('#count').textContent = active.length ? `${shown.length} of ${total} events` : `${total} events`;
  $('#sheet-show').textContent = `Show ${plural(shown.length, 'event')}`;
  $('.tally').classList.toggle('on', active.length > 0);
  $('#chips').replaceChildren(...chips.map(([k, name]) => h('button.chip', { type: 'button', 'aria-label': `Remove filter ${name}`, onclick: drop(k) }, h('bdi', null, name), icon('close'))));
  const saved = stars();
  const gone = [...saved].filter((id) => !radar.events.some((e) => e.id === id)).length;
  put($('#picks'), [
    state.only === 'star' && saved.size > 0 && h('button.link', { type: 'button', onclick: (ev) => copy(location.origin + urlFor({ ids: [...saved].join('.') }), ev.currentTarget) }, 'Copy shortlist link'),
    state.only === 'star' && gone > 0 && [h('span', null, `${gone} no longer listed: ended, canceled or removed.`), h('button.link', { type: 'button', onclick: () => { keepStars(radar.events.filter((e) => saved.has(e.id)).map((e) => e.id)); render(); } }, 'Forget them')],
    state.ids && h('button.link', { type: 'button', onclick: () => { keepStars(new Set([...saved, ...shown.map((e) => e.id)])); buildFilters(); set({ ids: '', only: 'star' }); } }, 'Add these to my shortlist')]);
  shownNow = shown;
  const keep = new Set(shown);
  for (const [el, e] of spots) el.classList.toggle('out', !keep.has(e));
  showKpis();
  showPath();
  dial?.show(radar.events.map((e) => keep.has(e)));
  faceTime(state.when);
  $('#clear').hidden = $('#sheet-clear').disabled = !active.length;
  const inSheet = active.filter((k) => k !== 'q' && k !== 'when').length;
  $('#more-filters span').textContent = inSheet ? `Filters (${inSheet})` : 'Filters';
  for (const b of document.querySelectorAll('#nav button')) b.setAttribute('aria-current', b.dataset.view === state.view || (b.dataset.view === 'more' && !TABS.includes(state.view)) ? 'page' : 'false');
  for (const b of document.querySelectorAll('#scope [data-when]')) b.setAttribute('aria-pressed', state.when === b.dataset.when);
  const pressed = { high: state.pri === 'High', flag: state.flag === '1', week: state.when === 'week' };
  for (const b of document.querySelectorAll('.kpi')) if (b.dataset.kpi in pressed) b.setAttribute('aria-pressed', pressed[b.dataset.kpi]);

  const f = $('#filters').elements;
  f.flag.checked = state.flag === '1';
  for (const k of ['city', 'cat', 'src', 'pri', 'flag', 'only']) f[k].parentElement.classList.toggle('set', Boolean(state[k]));

  const view = $('#view');
  view.className = 'v-' + state.view;
  document.body.dataset.view = state.view;
  lightUp();
  const draw = { cards: drawCards, map: drawMap, table: drawTable, clash: drawClashes, calendar: drawCalendar, leads: drawLeads }[state.view];
  const before = moved ? null : placesOnScreen(), at = $('#view [data-scroll]')?.scrollTop;
  view.replaceChildren(...(shown.length ? draw(shown) : [h('div.empty', null,
    object('lost', 'dial', { quiet: true, events: [] }),
    h('h2', null, 'Clear sky. Nothing matches ', chips.map(([, name], i) => [i ? ' + ' : '', h('bdi', null, name)]), '.'),
    h('p', null, state.only === 'star' && !saved.size ? 'Open an event and choose Shortlist to keep it here.' : 'Remove a filter above, or start over.'),
    h('button.btn.main', { type: 'button', onclick: clearFilters }, `Show all ${total} events`))]));
  if (at && render.view === state.view && $('#view [data-scroll]')) $('#view [data-scroll]').scrollTop = at;
  markOpen();
  const rows = atTop ? [...document.querySelectorAll('#view tbody tr')].slice(40) : [];
  for (const row of rows) row.hidden = true;
  unfold([...document.querySelectorAll('#view :is(.ev, .leads > li)'), ...rows]);
  if (!calm.matches && document.body.classList.contains('ready')) {
    if (moved) view.animate([{ opacity: 0.2, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: EASE });
    else morph(before);
  }
  render.view = state.view;
  if (focus) document.querySelector(`[data-f="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}

// Entries below the fold skip layout at first, so a view opens fast. They are laid out a few at a time
// while the page is idle, so scrolling down later costs nothing.
const idly = window.requestIdleCallback || ((f) => setTimeout(f, 60));
function unfold(entries) {
  if (!entries[0]?.isConnected) return;
  for (const el of entries.splice(0, 4)) { el.style.contentVisibility = 'visible'; el.hidden = false; }
  idly(() => unfold(entries));
}

const EASE = 'cubic-bezier(.2, .8, .2, 1)';
const onScreen = (box) => box.bottom > 0 && box.top < innerHeight;
function placesOnScreen() {
  const found = new Map();
  if (calm.matches) return found;
  for (const el of document.querySelectorAll('#view .ev')) { const box = el.getBoundingClientRect(); if (onScreen(box)) found.set(el.dataset.k, box); }
  return found;
}

// A filter moves what stays and fades in what is new, so the eye keeps its place.
function morph(before) {
  const now = [...document.querySelectorAll('#view .ev')].map((el) => [el, el.getBoundingClientRect()]).filter(([, box]) => onScreen(box)).slice(0, 48);
  now.forEach(([el, box], i) => {
    const was = before.get(el.dataset.k);
    if (was) {
      const x = was.left - box.left, y = was.top - box.top;
      if (x || y) el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 380, easing: EASE });
    } else el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: Math.min(i * 18, 220), easing: EASE, fill: 'backwards' });
  });
}

const clearFilters = () => set({ ...NO_FILTER, city: '', zone: '' });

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

/* ---------- map: a stem per city, and a pin per event once you are close ---------- */

const mapBox = { canvas: null, labels: new Map(), api: null, delta: false };
const TIERS = [['flag', 'Flagship', { flag: '1', pri: '' }], ['high', 'High', { flag: '', pri: 'High' }], ['medium', 'Medium', { flag: '', pri: 'Medium' }], ['low', 'Low', { flag: '', pri: 'Low' }]];

// How much of the map the ranked list covers. Beside an open event the list is narrower, or gone.
const covered = () => (innerWidth < 1024 ? 0 : !document.body.classList.contains('peek') ? 400 : innerWidth >= 1360 ? 316 : 0);

function placeLabels(list) {
  const left = covered(), W = mapBox.canvas.clientWidth, H = mapBox.canvas.clientHeight;
  const shown = [];
  for (const { name, x, y } of list.sort((a, b) => mapBox.counts[b.name].rank - mapBox.counts[a.name].rank)) {
    const el = mapBox.labels.get(name);
    if (!el) continue;
    el.hidden = x < left - 6 || x > W - 20 || y < 10 || y > H - 20;
    if (!el.hidden) shown.push({ el, x, y, r: el.matches('.cluster') ? 0 : el.r ||= el.firstChild.offsetWidth / 2, name });
  }
  const open = shown.find((p) => !p.r);
  if (open) {
    // Close up, the other cities only stay where the open city's own pins leave room.
    for (const p of shown) if (p !== open && Math.hypot(p.x - open.x, p.y - open.y) < mapBox.reach + 30) p.el.hidden = true;
    shown.splice(0, shown.length, ...shown.filter((p) => !p.el.hidden));
  } else for (let turn = 0; turn < 24; turn++) {
    // Crowded pins step aside for the stronger one, so every count stays readable.
    for (let i = 1; i < shown.length; i++) for (let j = 0; j < i; j++) {
      const a = shown[j], b = shown[i], dx = b.x - a.x, dy = b.y - a.y, far = Math.hypot(dx, dy) || 1, gap = a.r + b.r + 6 - far;
      if (gap > 0) { b.x += (dx / far) * gap; b.y += (dy / far) * gap; }
    }
  }
  mapBox.pins = shown;
  // A name goes right of its pin, or left, wherever it covers no other pin and no stronger city's name.
  const taken = shown.map((p) => [p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r, p]);
  for (const p of shown) {
    const { el, x, y, r } = p;
    el.style.transform = `translate(${(x - 22).toFixed(1)}px, ${(y - 22).toFixed(1)}px)`;
    if (!r) continue;
    el.wide ||= el.lastChild.offsetWidth;
    const free = ([x1, y1, x2, y2]) => x1 > left && x2 < W - 6 && !taken.some(([a, b, c, d, own]) => own !== p && x1 < c && x2 > a && y1 < d && y2 > b);
    const right = [x + r + 2, y - 10, x + r + 6 + el.wide, y + 10], back = [x - r - 6 - el.wide, y - 10, x - r - 2, y + 10];
    const up = [x - el.wide / 2 - 2, y - r - 25, x + el.wide / 2 + 2, y - r - 2];
    const side = [right, back, up].find(free);
    el.classList.toggle('bare', !side);
    el.classList.toggle('back', side === back);
    el.classList.toggle('up', side === up);
    if (side) taken.push([...side, p]);
  }
}

function drawMap(list) {
  const pool = radar.events.filter((e) => matches(e, true));
  const cities = new Map();
  for (const e of pool) if (e.city) cities.set(e.city, [...(cities.get(e.city) || []), e]);
  const rows = [...cities].map(([name, ev]) => ({ name, ev: ev.sort(ORDER.score), n: ev.length, tier: ev[0].tier, rank: ev[0].score * 100 + ev.length, dim: Boolean((state.city && state.city !== name) || (state.zone && state.zone !== ev[0].zone)) }));
  mapBox.counts = Object.fromEntries(rows.map((r) => [r.name, r]));
  const open = state.city && mapBox.counts[state.city];
  const pick = (r) => (r.n === 1 ? openEvent(r.ev[0]) : set({ city: state.city === r.name ? '' : r.name, zone: '' }));
  // Touch areas of close pins overlap, so a press goes to the pin it is nearest to.
  const nearest = (ev, r) => {
    if (!ev.detail) return r;
    const box = mapBox.canvas.getBoundingClientRect(), away = (p) => Math.hypot(ev.clientX - box.left - p.x, ev.clientY - box.top - p.y) - p.r;
    const best = mapBox.pins.filter((p) => p.r).sort((a, b) => away(a) - away(b))[0];
    return ev.target.closest('span') || !best ? r : mapBox.counts[best.name];
  };
  mapBox.labels = new Map();
  const pins = rows.filter((r) => r !== open).map((r) => h(`button.pin.${r.tier}${r.dim ? '.dim' : ''}`, { type: 'button', hidden: true, '--s': `${Math.round(Math.min(20 + Math.sqrt(r.n) * 3.4, 48))}px`, 'data-f': 'pin-' + r.name, title: r.name, 'aria-label': `${r.name}, ${plural(r.n, 'event')}, best score ${r.ev[0].score.toFixed(1)}`, onclick: (ev) => pick(nearest(ev, r)) }, h('b', null, String(r.n)), h('span', null, r.name)));
  rows.filter((r) => r !== open).forEach((r, i) => mapBox.labels.set(r.name, pins[i]));
  mapBox.canvas ||= h('canvas', { 'aria-hidden': 'true' });
  const spotOf = new Map();
  const light = (e, on) => { spotOf.get(e)?.classList.toggle('lit', on); };
  let more = 0;
  if (open) {
    // Event pins open like a sunflower head around the city, strongest in the middle, as many as fit.
    const wide = innerWidth >= 1024, room = Math.min(innerWidth - covered() - (document.body.classList.contains('peek') ? 500 : 0) - (wide ? 80 : 0), wide ? innerHeight - 330 : Math.min(innerHeight * 0.6, innerWidth * 1.05)) / 2 - 24;
    const fit = open.ev.slice(0, Math.floor((room / 25.5) ** 2));
    more = open.n - fit.length;
    mapBox.reach = 25.5 * Math.sqrt(fit.length) + 22;
    const cluster = h('div.cluster', { hidden: true }, fit.map((e, i) => {
      const r = i && 25.5 * Math.sqrt(i + 0.3), a = i * 2.39996;
      const b = h('button.spot.' + e.tier, { type: 'button', 'data-f': 'ev-' + e.key, 'aria-label': `${e.title}, score ${e.score.toFixed(1)}`, onclick: () => openEvent(e) }, h('b', null, e.score.toFixed(1)), named('span.tip', e));
      b.style.position = 'absolute'; b.style.transform = `translate(${(Math.cos(a) * r).toFixed(1)}px, ${(Math.sin(a) * r).toFixed(1)}px)`;
      spotOf.set(e, b);
      return b;
    }));
    pins.push(cluster);
    mapBox.labels.set(open.name, cluster);
  }
  const aim = () => mapBox.api.focus(state.city, mapBox.delta || state.zone === 'delta');
  const shownCities = Object.fromEntries(rows.map((r) => [r.name, { n: r.n, tier: r.tier, dim: r.dim }]));
  const mount = () => {
    if (!mapBox.canvas.isConnected) return;
    if (!mapBox.canvas.view) mapBox.api = stage.add(mapBox.canvas, 'map', { cities: shownCities, focus: state.city, delta: mapBox.delta, onPlace: placeLabels, pad: () => (innerWidth >= 1024 ? [30, 30, 84, covered() + 10] : [26, 10, 16, 10]) });
    else mapBox.api.cities(shownCities);
    aim();
  };
  if (stage) queueMicrotask(mount); else waiting.push(mount);
  const zoom = (on, label) => h('label', null, h('input', { type: 'radio', name: 'zoom', checked: mapBox.delta === on && !state.city, onchange: () => { mapBox.delta = on; if (state.city) set({ city: '' }); else if (mapBox.api) aim(); } }), h('span', null, label));
  const tierPool = radar.events.filter((e) => inPlace(e));
  const tierCount = { flag: (e) => e.is_flagship, high: (e) => e.priority === 'High', medium: (e) => e.priority === 'Medium', low: (e) => e.priority === 'Low' };
  const tierOn = { flag: state.flag === '1', high: state.pri === 'High', medium: state.pri === 'Medium', low: state.pri === 'Low' };
  const unplaced = list.filter((e) => !e.city).length;
  const notes = [more > 0 && `The map shows the ${open.n - more} strongest.`, unplaced > 0 && `${unplaced} without a stated city ${unplaced === 1 ? 'is' : 'are'} only in this list.`, !more && !unplaced && 'Pins stand on the city, not the venue.'].filter(Boolean).join(' ');
  return [h('div.map', null, h('div.room', null, mapBox.canvas, h('div.pins', null, pins)),
    h('div.map-bar', null,
      h('div.tiers', { role: 'group', 'aria-label': 'Priority' }, TIERS.map(([id, label, change]) => h('button.' + id, { type: 'button', 'data-f': 'tier-' + id, 'aria-pressed': tierOn[id], onclick: () => set(tierOn[id] ? { flag: '', pri: '' } : change) }, label, h('b', null, String(tierPool.filter(tierCount[id]).length))))),
      h('fieldset.seg', null, h('legend.sr', null, 'Map area'), zoom(false, 'All Egypt'), zoom(true, 'Cairo and Delta'))),
    h('section.rank', { 'aria-label': 'Ranked events' },
      h('header', null, h('div', null, h('h2', null, state.city || (state.zone ? ZONES[state.zone][0] : 'Ranked'), h('span', null, String(list.length))), (state.city || state.zone) && h('button.btn.plain', { type: 'button', 'data-f': 'map-back', onclick: () => set({ city: '', zone: '' }) }, icon('prev'), 'All Egypt')), h('p.meta', null, notes)),
      h('ol', { 'data-scroll': true, tabindex: '-1' }, list.map((e) => h('li', null, h('button.' + e.tier, { type: 'button', 'data-f': 'rank-' + e.key, 'data-open': e.key, onclick: () => openEvent(e), onpointerenter: () => light(e, true), onpointerleave: () => light(e, false), onfocus: () => light(e, true), onblur: () => light(e, false) },
        h('b.num', null, e.score.toFixed(1)), h('span', null, named('span.name', e, { style: null }), h('br'), h('span.meta', null, `${range(e.from, e.to)}, ${e.city || NO_CITY}`))))))))];
}

/* ---------- table ---------- */

const meter = (e) => h('span.meter.' + e.tier, null, h('b', null, e.score.toFixed(1)), svg('svg', { viewBox: '0 0 42 12', 'aria-hidden': 'true' },
  svg('path', { class: 'r-track', d: Array.from({ length: 10 }, (_, i) => `M${2 + i * 4.2} 2V10`).join('') }), svg('path', { class: 'r-value', d: Array.from({ length: Math.round(e.score) }, (_, i) => `M${2 + i * 4.2} 1V11`).join('') || 'M0 0' })));

function drawTable(list) {
  const sorter = (key, label) => h('th.c-' + key, { scope: 'col', 'aria-sort': state.sort === key ? (key === 'score' ? 'descending' : 'ascending') : null },
    h('button', { type: 'button', 'data-f': 'sort-' + key, onclick: () => set({ sort: key }) }, label));
  return [h('table', null,
    h('thead', null, h('tr', null, sorter('score', 'Score'), sorter('title', 'Event'), sorter('date', 'Date'), sorter('city', 'City'),
      h('th.c-type', { scope: 'col' }, 'Type'), h('th.c-price', { scope: 'col' }, 'Price'), h('th.c-src', { scope: 'col' }, 'Source'), h('th.c-act', { scope: 'col' }, h('span.sr', null, 'Actions')))),
    h('tbody', null, list.map((e) => h('tr.' + e.tier, { 'data-open': e.key },
      h('td.c-score', null, meter(e)),
      h('td.c-title', null, h('div.line', null, named('button', e, { type: 'button', 'data-f': 'ev-' + e.key, onclick: () => openEvent(e) }), clashMark(e)),
        h('span.sub', null, cityDot(e.zone), `${longDay(e.from)}, ${e.city || NO_CITY}`)),
      h('td.c-date', null, h('b', null, range(e.from, e.to)), h('small', null, hours(e))),
      h('td.c-city', null, cityDot(e.zone), e.city || 'Not stated'),
      h('td.c-type', null, e.category),
      h('td.c-price', null, e.price_text || 'Not stated'),
      h('td.c-src', null, out(e.event_url, host(e.event_url))),
      h('td.c-act', null, quick(e))))))];
}

/* ---------- conflicts: a lane per week ---------- */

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
    h('div.lead-line.clashes', null,
      h('p', null, h('b', null, String(pairs.size)), `${pairs.size === 1 ? 'clash' : 'clashes'} between events scoring 6.0 or more, in the same city on the same day`),
      h('label.check', null, h('input', { type: 'checkbox', 'data-f': 'weeks', checked: onlyClashes, onchange: (ev) => { onlyClashes = ev.target.checked; render(); } }), h('span', null, 'Only weeks with a clash'))),
    unplaced.length > 0 && h('p.note', null, 'Not checked, because no city is stated: ', unplaced.map((e, i) => [i ? ', ' : '', h('button.link', { type: 'button', onclick: () => openEvent(e) }, e.title)])),
    !lanes.length && h('p.empty', null, 'No clash in this selection.'),
    lanes.length > 0 && h('div.lane.scale', { 'aria-hidden': 'true' }, h('span'), h('div.days', null, DAYS.map((d) => h('span', null, d)))),
    lanes.map(([w, ev]) => {
      const hits = ev.filter((e) => clashes.has(e)).length;
      return h('section.lane', null,
        h('h2', null, range(w, w + 6), h('small', null, hits ? `${hits} in a clash` : 'No clash')),
        h('div.days', null,
          today >= w && today < w + 7 && h('i.now-line', { '--at': (today - w + 0.5) / 7, 'data-say': 'Today' }),
          ev.sort((a, b) => a.from - b.from || (a.city || '').localeCompare(b.city || '') || b.score - a.score).map((e) => {
            const from = Math.max(e.from, w), to = Math.min(e.to, w + 6), others = clashes.get(e)?.length;
            return h('button.block' + (others ? '.hit' : ''), {
              type: 'button', 'data-f': `ev-${e.key}-${w}`, 'data-open': e.key, '--from': from - w + 1, '--len': to - from + 1, onclick: () => openEvent(e),
            }, h('small', null, cityDot(e.zone), h('span.day-range', null, `${range(e.from, e.to)}, `), e.city || NO_CITY, h('b', null, e.score.toFixed(1))), named('span.name', e), others && h('span.clash', null, icon('clash'), others === 1 ? 'Clash' : `Clash with ${others}`));
          })));
    }),
  ].flat().filter(Boolean);
}

/* ---------- calendar: day, week, month ---------- */

const SPANS = { day: ['Day', 'D'], week: ['Week', 'W'], month: ['Month', 'M'] };

const slot = (e, day, note) => h('button.slot.' + e.tier, { type: 'button', 'data-f': `cal-${e.key}-${day}`, 'data-open': e.key, dir: 'auto', lang: ARABIC.test(e.title) ? 'ar' : null, onclick: () => openEvent(e) }, e.title, note && h('small', null, note));
const dayNote = (e, day) => (e.to > e.from ? `Day ${day - e.from + 1} of ${e.to - e.from + 1}` : hours(e));
const byHour = (a, b) => (hours(a) || '99').localeCompare(hours(b) || '99') || b.score - a.score;
const cairoHour = () => { const [hr, min] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }).format(new Date()).split(':'); return [`${hr}:${min}`, +hr + min / 60]; };

function drawCalendar(list) {
  const span = SPANS[state.cal] ? state.cal : 'month';
  const on = (day) => list.filter((e) => onDay(e, day)).sort(ORDER.score);
  const min = Math.min(today, ...list.map((e) => e.from)), max = Math.max(...list.map((e) => e.to));
  const monthOf = (day) => { const p = parts(day); return [Date.UTC(p.y, p.m, 1) / 864e5, new Date(Date.UTC(p.y, p.m + 1, 0)).getUTCDate()]; };
  const firstIn = (from, to) => { for (let d = Math.max(from, min); d <= to; d++) if (on(d).length) return d; return Math.max(from, min); };
  if (drawCalendar.when !== state.when) {
    drawCalendar.when = state.when;
    if (state.when.length === 10) calDay = dayOf(state.when); else if (state.when.length === 7) calDay = firstIn(dayOf(state.when + '-01'), dayOf(state.when + '-01') + 30);
  }
  if (calDay === undefined || calDay < min - 31 || calDay > max + 31) calDay = firstIn(today, max);
  const [first, length] = monthOf(calDay), week = weekOf(calDay);
  const go = (day) => { calDay = day; if (state.when) { drawCalendar.when = ''; set({ when: '' }); } else render(); };
  const step = (by) => () => {
    if (span === 'day') return go(calDay + by);
    if (span === 'week') return go(week + by * 7 < today && week + by * 7 + 6 >= today ? today : week + by * 7);
    const [f, n] = monthOf(by > 0 ? first + length : first - 1);
    return go(today >= f && today < f + n ? today : firstIn(f, f + n - 1));
  };
  const from = span === 'day' ? calDay : span === 'week' ? week : first, to = span === 'day' ? calDay : span === 'week' ? week + 6 : first + length - 1;
  const title = span === 'day' ? `${longDay(calDay)} ${parts(calDay).y}` : span === 'week' ? `${range(week, week + 6)} ${parts(week + 6).y}` : monthName(isoDay(first));
  const body = { month: calMonth, week: calWeek, day: calHours }[span];
  return [
    h('div.cal-head', null, h('h2', { 'aria-live': 'polite' }, title),
      h('button.btn', { type: 'button', 'data-f': 'today', disabled: today >= from && today <= to, onclick: () => go(today) }, 'Today'),
      h('button.btn', { type: 'button', 'data-f': 'prev', 'aria-label': `Previous ${span}`, disabled: from <= min, onclick: step(-1) }, icon('prev')),
      h('button.btn', { type: 'button', 'data-f': 'next', 'aria-label': `Next ${span}`, disabled: to >= max, onclick: step(1) }, icon('next')),
      h('fieldset.seg', null, h('legend.sr', null, 'Calendar span'), Object.entries(SPANS).map(([id, [label, key]]) => h('label', null, h('input', { type: 'radio', name: 'span', value: id, 'data-f': 'span-' + id, checked: id === span, onchange: () => set({ cal: id === 'month' ? '' : id }) }), h('span', null, label, h('kbd', { 'aria-hidden': 'true' }, key)))))),
    body({ on, first, length, week, go })];
}

function calMonth({ on, first, length, go }) {
  const agenda = on(calDay);
  return h('div.cal.with-list', null,
    h('div.grid', null, DAYS.map((d) => h('span.dow', { 'aria-hidden': 'true' }, d)),
      Array.from({ length }, (_, i) => {
        const day = first + i, ev = on(day), room = ev.length === 3 ? 3 : 2;
        return h('div.cell' + (day === today ? '.today' : '') + (ev.length ? '' : '.none'), { '--col': i === 0 ? parts(day).w + 1 : null },
          h('button.pick', { type: 'button', 'data-f': 'day-' + day, 'aria-pressed': day === calDay, 'aria-label': `${longDay(day)}, ${plural(ev.length, 'event')}`, onclick: () => { go(day); if (!$('.cal .agenda').offsetParent || $('.cal .agenda').getBoundingClientRect().top > innerHeight - 120) $('.cal .agenda').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); } },
            h('b', null, String(i + 1)), day === today && h('span', null, 'Today'), h('span.tx', { 'aria-hidden': 'true' }, ev.slice(0, 8).map((e) => h('i.' + e.tier)))),
          ev.slice(0, room).map((e) => slot(e, day, e.to > e.from && dayNote(e, day))),
          ev.length > room && h('button.slot.more', { type: 'button', onclick: () => { calDay = day; set({ cal: 'day' }); } }, `${ev.length - room} more`));
      })),
    h('section.agenda', { 'aria-live': 'polite' }, h('h3', null, longDay(calDay)), agenda.length ? agenda.map(entry) : h('p.note', null, 'Free day. Nothing listed in this selection.')));
}

function calWeek({ on, week }) {
  const [say, hour] = cairoHour();
  return h('div.week-grid', null, Array.from({ length: 7 }, (_, i) => {
    const day = week + i, p = parts(day), ev = on(day).sort(byHour);
    const past = day === today ? ev.filter((e) => e.has_time && e.from === day && +clock(e.start).slice(0, 2) + clock(e.start).slice(3) / 60 <= hour).length : -1;
    const nodes = ev.map((e) => slot(e, day, dayNote(e, day) || 'Time not stated'));
    if (past >= 0) nodes.splice(past, 0, h('p.clock-line', null, `Now ${say}`));
    return h('section' + (day === today ? '.today' : '') + (p.w === 6 || p.w === 0 ? '.off' : '') + (ev.length ? '' : '.none'), null,
      h('h3', null, h('button', { type: 'button', 'aria-label': `${longDay(day)}, ${plural(ev.length, 'event')}, open the day`, onclick: () => { calDay = day; set({ cal: 'day' }); } }, h('b', null, String(p.d)), DAYS[p.w])), nodes);
  }));
}

function calHours({ on }) {
  const ev = on(calDay), timed = ev.filter((e) => e.has_time && e.from === calDay).sort(byHour), rest = ev.filter((e) => !timed.includes(e));
  if (!ev.length) return h('div.empty', null, h('h2', null, 'Free day'), h('p', null, 'Nothing listed in this selection. Use the arrows to move on.'));
  const at = (iso) => +iso.slice(11, 13) + iso.slice(14, 16) / 60;
  const ends = (e) => (e.end && clock(e.end) && e.to === e.from && at(e.end) > at(e.start) ? at(e.end) : null);
  const lanes = [];
  const spots = timed.map((e) => {
    const top = at(e.start), stop = Math.max(ends(e) ?? 0, top + 1.3);
    let lane = lanes.findIndex((free) => free <= top);
    if (lane < 0) lane = lanes.push(0) - 1;
    lanes[lane] = stop;
    return { e, top, lane, tall: Math.max((ends(e) ?? top + 1) - top, 0.9) };
  });
  const loose = rest.length > 0 && h('div.untimed', null, h('p', null, timed.length ? 'All day, or no time stated' : 'No time stated'), rest.map((e) => slot(e, calDay, [dayNote(e, calDay), e.city].filter(Boolean).join(', '))));
  if (lanes.length * 170 > $('#view').clientWidth - 62 - 2 * 16) return h('div.day-view', null, loose, h('div.agenda', null, timed.map(entry)));
  const from = Math.floor(Math.min(...spots.map((s) => s.top))), to = Math.min(24, Math.ceil(Math.max(...spots.map((s) => s.top + s.tall))) + 1);
  const [say, hour] = cairoHour();
  return h('div.day-view', null, loose, timed.length > 0 && h('div.hours', null,
    h('ol', { 'aria-hidden': 'true' }, Array.from({ length: to - from }, (_, i) => h('li', null, `${String(from + i).padStart(2, '0')}:00`))),
    h('div', null, calDay === today && hour >= from && hour <= to && h('p.clock-line', { '--top': hour - from }, say),
      spots.map(({ e, top, lane, tall }) => { const b = slot(e, calDay, `${hours(e)}${clock(e.end) ? '' : ', end not stated'} · ${place(e)}`); b.classList.toggle('open', !clock(e.end)); for (const [k, v] of [['top', top - from], ['lane', lane / lanes.length], ['wide', 1 / lanes.length], ['tall', tall]]) b.style.setProperty('--' + k, v); return b; }))));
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
const contactLink = (c) => (isEmail(c.value) ? h('a', { href: 'mailto:' + c.value }, c.value) : out(c.value, c.type === 'whatsapp' ? 'WhatsApp' : c.type[0].toUpperCase() + c.type.slice(1)));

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
    h('div.lead-line', null,
      h('p', null, h('b', null, `${withContact} of ${rows.length}`), ' organizers have a contact published on their own or the event page. For the rest, use the searches.'),
      h('button.btn', { type: 'button', onclick: () => exportLeads(rows) }, 'Export leads CSV')),
    h('ul.leads', null, rows.map((r) => {
      const first = r.events.reduce((m, e) => (e.score > m.score ? e : m));
      // Contacts read from one page share one line that names the page.
      const pages = Map.groupBy ? [...Map.groupBy(r.contacts, (c) => (isWeb(c.found_at) ? c.found_at : ''))] : r.contacts.map((c) => [c.found_at, [c]]);
      return h('li', null,
        h('span.score.' + first.tier, null, ring(r.best), h('span.sr', null, 'Best score '), h('b', null, r.best.toFixed(1))),
        h('div', null,
          h('h3', { dir: 'auto', lang: ARABIC.test(r.name) ? 'ar' : null }, r.known ? r.name : soft(r.name), !r.known && h('small', null, 'Organizer not stated')),
          h('ul.lead-events', null, r.events.slice(0, 3).map((e) => h('li', null, h('button', { type: 'button', 'data-f': `lead-${e.key}`, 'data-open': e.key, onclick: () => openEvent(e) }, h('b', null, range(e.from, e.to)), h('bdi', null, e.title)))), r.events.length > 3 && h('li.meta', null, `and ${r.events.length - 3} more`))),
        h('div.contacts', null,
          pages.map(([page, list]) => h('p', null, list.map((c) => contactLink(c)), isWeb(page) && h('small', null, 'from ', out(page, host(page))))),
          !r.contacts.length && h('p.meta', null, 'No contact stated'),
          h('p.searches', null, h('small', null, 'Search'), searches(r.name))),
        h('button.btn', { type: 'button', onclick: () => openDock(first) }, icon('pen'), 'Pitch'));
    })),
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

const openKey = () => new URLSearchParams(location.search).get('e');
function markOpen() {
  const key = $('#drawer').open ? openKey() : null;
  for (const el of document.querySelectorAll('#view [data-open]')) el.classList.toggle('lit', el.dataset.open === key);
}

// On a wide screen the drawer stands beside the list, which makes room without losing its place.
const sideBySide = matchMedia('(min-width: 1100px)');
function makeRoom(on) {
  if (document.body.classList.contains('peek') === on) return;
  const key = openKey() || makeRoom.key;
  makeRoom.key = key;
  const find = () => (key && $(`#view [data-k="${CSS.escape(key)}"], #view [data-open="${CSS.escape(key)}"]`)) || [...document.querySelectorAll('#view .ev, #view tr, #view .lane')].find((el) => el.getBoundingClientRect().bottom > 140);
  const was = find()?.getBoundingClientRect().top;
  document.body.classList.toggle('peek', on);
  const now = find()?.getBoundingClientRect().top;
  if (was !== undefined && now !== undefined && scrollY > 0) scrollBy({ top: now - was, behavior: 'instant' });
  // An open city spreads its pins over the room that is left, so they are laid out again.
  if (state.view === 'map') { if (state.city) render(); else mapBox.api?.focus(state.city, mapBox.delta || state.zone === 'delta'); }
}

function syncDrawer() {
  const d = $('#drawer');
  const e = byKey.get(openKey());
  if (!e) { if (d.open) d.close(); return; }
  drawEvent(d, e);
  const beside = sideBySide.matches;
  if (!d.open) { if (beside) d.show(); else d.showModal(); } else $('#drawer-title').focus({ preventScroll: true });
  makeRoom(beside);
  markOpen();
  d.scrollTop = 0;
}

const closeButton = (d) => h('button.btn.x', { type: 'button', 'aria-label': 'Close', title: 'Close (Esc)', onclick: () => d.close() }, icon('close'));
const fact = (label, ...value) => h('div', null, h('dt', null, label), h('dd', null, ...value));

function drawEvent(d, e) {
  const counted = radar.events.includes(e);
  const own = clashes.get(e) || [], at = shownNow.indexOf(e);
  const move = (by, label, id) => h('button.btn', { type: 'button', 'aria-label': label, title: `${label} (${by > 0 ? 'J' : 'K'})`, disabled: at < 0 || !shownNow[at + by], onclick: () => walk(by) }, icon(id));
  put(d, [
    h('header', null, h('span.pill.' + e.tier, null, `${e.category}${counted ? '' : ', on Horizon'}`), at >= 0 && [move(-1, 'Previous event', 'prev'), move(1, 'Next event', 'next')],
      h('button.btn', { type: 'button', 'aria-label': 'Copy link', title: 'Copy link', onclick: () => copyLink(e) }, icon('link')), closeButton(d)),
    h('div.top', null,
      named('h2', e, { id: 'drawer-title', tabindex: '-1', autofocus: true }), scoreRing(e),
      h('p.big', null, e.from === null ? e.when_text || 'Date not announced' : `${e.from === e.to ? longDay(e.from) : range(e.from, e.to)} ${parts(e.from).y}${hours(e) ? `, ${hours(e)}` : ''}`, counted && countdown(e)),
      h('p.meta', null, cityDot(e.zone), h('bdi', null, place(e)), e.from !== null && !hours(e) && h('span', null, '· Time not stated'), newsMark(e))),
    h('div.acts', null,
      isWeb(e.event_url) && h('a.btn.main', { href: e.event_url, target: '_blank', rel: 'noopener noreferrer' }, 'Official page', icon('open')),
      h('button.btn', { type: 'button', 'data-f': 'pitch', onclick: () => openDock(e) }, icon('pen'), 'Write a pitch'),
      counted && h('button.btn.star', { type: 'button', 'aria-pressed': stars().has(e.id), onclick: (ev) => star(e, ev.currentTarget) }, icon('star'), 'Shortlist')),
    own.length > 0 && h('section.clash-box', null, h('h3', null, icon('clash'), `Clashes in ${e.city}`),
      h('ul', null, own.map((o) => h('li', null, named('button.link', o, { type: 'button', onclick: () => openEvent(o) }), ` ${range(o.from, o.to)}`)))),
    h('section.reason.' + e.tier, null, h('h3', null, `Why ${e.score.toFixed(1)}`),
      h('ul.reasons', null, e.score_reasons.map((r) => h('li', null, r))),
      h('p.action', null, e.action)),
    h('section.contacts', null, h('h3', null, 'Contacts'),
      e.organizer.contacts.length
        ? h('ul', null, e.organizer.contacts.map((c) => h('li', null, contactLink(c), isWeb(c.found_at) && h('small', null, 'found on ', out(c.found_at, host(c.found_at))))))
        : h('p.meta', null, 'No contact stated on the event page.'),
      h('p.searches', null, h('span.meta', null, 'Search'), searches(e.organizer.name || e.title))),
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
    (e.from !== null || isWeb(e.registration_url)) && h('section', null, h('h3', null, 'Save the date'), h('div.acts', null,
      isWeb(e.registration_url) && h('a.btn', { href: e.registration_url, target: '_blank', rel: 'noopener noreferrer' }, 'Register'),
      e.from !== null && h('a.btn', { href: googleCalendar(e), target: '_blank', rel: 'noopener noreferrer' }, 'Google Calendar'),
      e.from !== null && h('button.btn', { type: 'button', onclick: () => download('event.ics', 'text/calendar;charset=utf-8', ics(e)) }, 'Apple Calendar'))),
    e.changed && h('section', null, h('h3', null, 'Changed'), h('ul', null, e.changed.what.map(([k, was, now]) => h('li', null,
      `${k[0].toUpperCase() + k.slice(1)} was `, h('bdi', null, k === 'date' ? longDay(dayOf(was)) : was), ', now ', h('b', null, h('bdi', null, k === 'date' ? longDay(dayOf(now)) : now)))),
    h('li', null, `Noticed ${shortDay(dayOf(e.changed.at))}`))),
    h('section', null, h('h3', null, 'Description'), h('p.desc', { dir: 'auto' }, e.description || 'Not stated')),
    e.city && h('section', null, h('h3', null, `In ${e.city}`), object('site', 'map', { quiet: true, near: 0.5, cities: { [e.city]: { n: radar.events.filter((x) => x.city === e.city).length || 1, tier: e.tier } }, focus: e.city }))]);
}

function star(e, button) {
  const ids = stars();
  if (!ids.delete(e.id)) ids.add(e.id);
  keepStars(ids);
  const on = stars().has(e.id);
  button?.setAttribute('aria-pressed', on);
  toast(on ? 'On your shortlist, in this browser' : ids.has(e.id) ? 'This browser does not allow saving' : 'Removed from your shortlist');
  if (on && e.is_flagship && button) celebrate(button);
  buildFilters();
  readUrl();
}

// One amber ring of light, only when a flagship joins the shortlist.
function celebrate(from) {
  if (calm.matches) return;
  const at = from.getBoundingClientRect();
  const light = h('i.glory', { 'aria-hidden': 'true', '--x': `${at.left + at.width / 2}px`, '--y': `${at.top + at.height / 2}px` });
  (from.closest('dialog:modal') || document.body).append(light);
  light.addEventListener('animationend', () => light.remove());
}

/* ---------- pitch: a dock that stays while you read the event. It never sends anything. ---------- */

let draft = null; // { key, purpose, lang, tone, text, edited, small }
const keepDraft = () => store.set('draft', draft ? JSON.stringify(draft) : '');

function openDock(e) {
  if (!draft || draft.key !== e.key) {
    if (draft?.edited && byKey.get(draft.key)) toast(`Your edited pitch for ${byKey.get(draft.key).title} was replaced.`, 5000);
    draft = { key: e.key, purpose: 'event', lang: 'en', tone: 'friendly', text: '', edited: false };
  }
  draft.small = false;
  // The top layer covers everything else, so a drawer that fills the screen steps aside first.
  if ($('#drawer').matches(':modal')) { $('#drawer').addEventListener('close', () => setTimeout(drawDock, 60), { once: true }); $('#drawer').close(); } else drawDock();
}

function drawDock() {
  const d = $('#dock'), e = draft && byKey.get(draft.key);
  if (!e) { draft = null; keepDraft(); if (d.open) d.close(); return; }
  const field = (k, label, type, auto) => h('label', null, h('span', null, label),
    h('input', { name: k, type, autocomplete: auto, value: store.get('pitch.' + k), required: k !== 'phone' }));
  const pick = (name, label, options) => h('fieldset.seg', null, h('legend.sr', null, label),
    Object.entries(options).map(([v, l]) => h('label', null, h('input', { type: 'radio', name, value: v, checked: draft[name] === v }), h('span', null, l))));
  const text = h('textarea', { rows: 11, 'aria-label': 'Pitch text', oninput: () => { draft.text = text.value; draft.edited = true; again.hidden = false; keepDraft(); } });
  const again = h('button.link', { type: 'button', hidden: !draft.edited, onclick: () => { draft.edited = false; write(); } }, 'Write it again from the fields');
  const email = e.organizer.contacts.map((c) => c.value).find(isEmail);
  const chat = e.organizer.contacts.find((c) => c.type === 'whatsapp' && /^https:\/\/wa\.me\/\d+$/.test(c.value));
  const ready = (run) => (ev) => { if (form.reportValidity()) run(ev); };
  const write = () => {
    const f = Object.fromEntries(new FormData(form));
    for (const k of ['name', 'email', 'phone']) store.set('pitch.' + k, f[k].trim());
    Object.assign(draft, { purpose: f.purpose, lang: f.lang, tone: f.tone });
    if (!draft.edited) draft.text = pitch(e, f);
    text.value = draft.text;
    text.dir = draft.lang === 'ar' ? 'rtl' : 'ltr';
    again.hidden = !draft.edited;
    keepDraft();
  };
  const form = h('form.pitch', { onsubmit: (ev) => ev.preventDefault(), oninput: (ev) => ev.target !== text && write() },
    h('div.pair', null, field('name', 'Your name', 'text', 'name'), field('email', 'Email', 'email', 'email')),
    h('div.pair', null, field('phone', 'Phone (optional)', 'tel', 'tel'), pick('lang', 'Language', { en: 'English', ar: 'العربية' })),
    pick('purpose', 'Purpose', { event: 'Booth at the event', pr: 'PR collaboration' }),
    pick('tone', 'Tone', { friendly: 'Friendly', formal: 'Formal', short: 'Short' }),
    text, again,
    h('div.acts', null,
      h('button.btn.main', { type: 'button', onclick: ready((ev) => copy(text.value, ev.currentTarget)) }, 'Copy pitch'),
      email && h('button.btn', { type: 'button', onclick: ready(() => { location.href = `mailto:${email}?subject=${encodeURIComponent(e.title)}&body=${encodeURIComponent(text.value)}`; }) }, 'Open in email'),
      chat && h('button.btn', { type: 'button', onclick: ready(() => open(`${chat.value}?text=${encodeURIComponent(text.value)}`, '_blank', 'noopener')) }, 'Open in WhatsApp'),
      e.from !== null && !hasEnded(e) && h('button.btn', { type: 'button', title: 'Copies the pitch and opens Google Calendar with the contacts filled in', onclick: ready((ev) => { copy(text.value, ev.currentTarget); open(googleCalendar(e), '_blank', 'noopener'); }) }, 'Pitch and calendar')),
    h('p.meta', null, 'Nothing is sent from here. Your details and this draft stay in this browser.'));
  const fold = (small) => { draft.small = small; keepDraft(); d.classList.toggle('small', small); size.replaceChildren(icon(small ? 'up' : 'min')); size.setAttribute('aria-label', small ? 'Open the pitch' : 'Minimize, keep the draft'); size.title = size.getAttribute('aria-label'); };
  const size = h('button.btn', { type: 'button', onclick: () => fold(!draft.small) });
  put(d, [h('header', null, h('button.t', { type: 'button', id: 'dock-title', onclick: () => fold(!draft.small) }, h('small.meta', null, 'Pitch'), named('span.name', e)), size,
    h('button.btn', { type: 'button', 'aria-label': 'Close and discard the draft', title: 'Close (Esc)', onclick: () => d.close() }, icon('close'))), form]);
  fold(Boolean(draft.small));
  write();
  if (!d.open) d.show();
  if (!draft.small) (store.get('pitch.name') ? text : form.elements.name).focus({ preventScroll: true });
}

function pitch(e, f) {
  const name = f.name.trim() || (f.lang === 'ar' ? '[اسمك]' : '[your name]');
  const sign = [name, f.email, f.phone].map((s) => s.trim()).filter(Boolean).join('\n');
  const to = e.organizer.name, pr = f.purpose === 'pr';
  const day = (locale) => (e.from === null ? e.when_text || ''
    : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(e.from * 864e5));
  // Event names sit on their own line in Arabic, so Latin titles cannot reorder the sentence.
  if (f.lang === 'ar') {
    const about = [e.title, day('ar-EG-u-nu-latn'), e.city && place(e)].filter(Boolean).join('\n');
    const text = {
      friendly: [`السلام عليكم،\n\nأنا ${name} من منظمة أيسك في مصر، وهي منظمة يديرها الشباب. أكتب إليكم بخصوص:`,
        pr ? 'نود التعاون معكم إعلاميًا: ننشر عن الفعالية بين الطلاب المتابعين لنا، وتذكرون أيسك ضمن الجهات المتعاونة. ويمكننا الاتفاق على شكل المحتوى ومواعيد النشر بما يناسبكم.\n\nهل يمكن تحديد مكالمة قصيرة هذا الأسبوع، أو إرشادي إلى المسؤول عن الشراكات؟\n\nشكرًا لكم،'
          : 'نود المشاركة بركن صغير نتحدث فيه مع الطلاب عن فرص التطوع والتدريب في الخارج. نحتاج إلى طاولة ومكان لشخصين أو ثلاثة.\n\nهل ما زالت هناك أماكن متاحة للعارضين أو الشركاء؟ وما الشروط والتكلفة؟\n\nشكرًا لكم،'],
      formal: [`السادة الكرام،\nتحية طيبة وبعد،\n\nأتواصل معكم باسم منظمة أيسك في مصر، وهي منظمة يديرها الشباب، بخصوص:`,
        pr ? 'نقترح تعاونًا إعلاميًا ننشر بموجبه عن الفعالية بين الطلاب المتابعين لنا، مقابل ذكر أيسك ضمن الجهات المتعاونة، على أن يُتفق على المحتوى ومواعيد النشر بما يناسبكم.\n\nنرجو التكرم بتحديد موعد لمكالمة قصيرة، أو إفادتنا باسم المسؤول عن الشراكات.\n\nوتفضلوا بقبول فائق الاحترام،'
          : 'نرغب في المشاركة بركن صغير للتحدث مع الطلاب عن فرص التطوع والتدريب في الخارج، ونحتاج إلى طاولة ومكان لشخصين أو ثلاثة.\n\nنرجو إفادتنا بمدى توافر أماكن للعارضين أو الشركاء، وبالشروط والتكلفة.\n\nوتفضلوا بقبول فائق الاحترام،'],
      short: [`السلام عليكم، معكم ${name} من منظمة أيسك في مصر بخصوص:`,
        pr ? 'هل يناسبكم تعاون إعلامي؟ ننشر عن الفعالية بين طلابنا، وتذكرون أيسك ضمن الجهات المتعاونة.\n\nشكرًا لكم،' : 'هل يوجد مكان لركن صغير؟ نحتاج إلى طاولة ومكان لشخصين أو ثلاثة. وما الشروط والتكلفة؟\n\nشكرًا لكم،'],
    }[f.tone];
    return `${text[0]}\n\n${about}\n\n${text[1]}\n${sign}`;
  }
  const about = `${e.title}${day('en-GB') ? ` (${day('en-GB')}${e.city ? ', ' + e.city : ''})` : ''}`;
  const team = to ? ` ${to} team` : '';
  const text = {
    friendly: [`Hello${team},\n\nI'm ${name} from AIESEC in Egypt, a youth-run organization. I'm writing about ${about}.`,
      pr ? "We'd like to work with you on PR: we share the event with the students who follow us, and you list AIESEC among your community partners. We can agree on the content and posting dates that suit you.\n\nCould we have a short call this week, or could you point me to the person who handles partnerships?\n\nThank you,"
        : "We'd like to run a small booth and talk to students about volunteering and internships abroad. We need one table and space for two or three people.\n\nAre there still places for exhibitors or community partners, and what are the terms and cost?\n\nThank you,"],
    formal: [`Dear${team || ' organizers'},\n\nMy name is ${name}, and I am writing on behalf of AIESEC in Egypt, a youth-run organization, regarding ${about}.`,
      pr ? 'We would like to propose a PR collaboration. We would share the event with the students who follow us, and you would list AIESEC among your community partners. The content and posting dates can be agreed to suit you.\n\nWould a short call be possible, or could you kindly refer me to the person responsible for partnerships?\n\nKind regards,'
        : 'We would like to take part with a small booth, where we would speak with students about volunteering and internships abroad. We would need one table and space for two or three people.\n\nCould you kindly let us know whether places for exhibitors or community partners are still available, and on what terms and at what cost?\n\nKind regards,'],
    short: [`Hello${team},\n\n${name} from AIESEC in Egypt here, about ${about}.`,
      pr ? 'Would you be open to a PR swap? We share the event with our students, and you list AIESEC as a community partner.\n\nThank you,' : 'Is there still a place for a small student booth? One table, two or three people. What are the terms and cost?\n\nThank you,'],
  }[f.tone];
  return `${text[0]}\n\n${text[1]}\n${sign}`;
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

function sourceRow(s) {
  const at = (iso) => `${shortDay(dayOf(iso))}, ${clock(iso)}`;
  const facts = [
    Number.isFinite(s.before) && s.before !== s.count && `${s.before} in the run before${hasDropped(s) ? ', so check this source' : ''}`,
    s.status === 'Failed' && s.last_ok && `last read properly ${at(s.last_ok)}`,
    s.cost && s.cost.seconds > 0 && `${s.cost.seconds.toFixed(1)} s`,
    s.cost && s.cost.reused > 0 && `${plural(s.cost.reused, 'unchanged page')} not opened again`,
  ].filter(Boolean).join(' · ');
  return h('li', null, statusMark(s),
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

const nextTheme = () => { const all = Object.keys(THEMES), next = all[(all.indexOf(document.documentElement.dataset.theme) + 1) % all.length]; setTheme(next); toast(`${THEMES[next]} theme`); };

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
      flatBecause() ? h('p.meta', null, `3D is drawn flat because ${flatBecause()}.`)
        : h('label.check', null, h('input', { type: 'checkbox', checked: store.get('3d') !== 'off', onchange: (ev) => { store.set('3d', ev.target.checked ? 'on' : 'off'); if (ev.target.checked) location.reload(); else { stage?.goFlat('off'); document.documentElement.classList.add('lite'); } } }), h('span', null, '3D and moving light')),
      h('label.check', null, h('input', { type: 'checkbox', checked: isDense(), onchange: toggleDensity }), h('span', null, 'Compact rows'))),
    h('section', null, h('h3', null, `Download all ${radar.events.length} events`), h('div.acts', null,
      h('a.btn', { href: 'events.xlsx', download: true }, 'Excel'), h('a.btn', { href: 'events.csv', download: true }, 'CSV'),
      h('button.btn', { type: 'button', onclick: () => exportLeads(leadRows(radar.events)) }, 'Leads CSV'))),
    h('section', null, h('h3', null, 'Sources'),
      h('p.meta', null, `Last run ${shortDay(dayOf(made))}, ${clock(made)} Cairo time${age > 0 ? `, ${plural(age, 'day')} ago` : ''}.`),
      h('p.meta', null, `${plural(radar.sources.filter(isSick).length, 'source')} to look at. Events from a failed source stay listed for 7 days.`),
      h('ul.sources', null, [...radar.sources].sort(byHealth).map(sourceRow))),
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
    if (data && data.run && Number(data.run.id) >= run) { await load(); return data; }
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

let options = [], pickAt = 0, actionsFor = null;

const eventActions = (e) => [
  { label: 'Open event', id: 'event', run: () => openEvent(e) },
  isWeb(e.event_url) && { label: 'Official page', id: 'open', run: () => open(e.event_url, '_blank', 'noopener') },
  { label: 'Write a pitch', id: 'pen', run: () => openDock(e) },
  { label: 'Copy link', id: 'link', run: () => copyLink(e) },
  radar.events.includes(e) && { label: stars().has(e.id) ? 'Remove from shortlist' : 'Add to shortlist', id: 'star', run: () => star(e) },
  e.from !== null && { label: 'Add to Google Calendar', id: 'calendar', run: () => open(googleCalendar(e), '_blank', 'noopener') },
  e.city && { label: `Show ${e.city} on the map`, id: 'map', run: () => set({ view: 'map', city: e.city, zone: '' }, true) },
].filter(Boolean);

function paletteResults(q) {
  const words = fold(q).split(' ').filter(Boolean);
  const hit = (s) => words.every((w) => s.includes(w));
  if (actionsFor) return eventActions(actionsFor).filter((a) => hit(fold(a.label)));
  const commands = [
    ...Object.entries(VIEWS).map(([id, l], i) => [`${l} view`, () => set({ view: id }, state.view !== id), id, String(i + 1)]),
    ...Object.entries(THEMES).map(([id, l]) => [`${l} theme`, () => setTheme(id), 'theme']),
    ['Sources and downloads', openPanel, 'panel'],
    ...Object.entries(ONLY).map(([id, l]) => [l, () => set({ only: id }), 'filter']),
    ['Scrape now', scrapeNow, 'scrape'],
    ['Add an event', () => openTeam(), 'plus'],
    ['Compact or roomy rows', toggleDensity, 'dense', 'D'],
    ['Keyboard shortcuts', openKeys, 'dense', '?'],
    ['Clear filters', clearFilters, 'close'],
  ].filter(([l]) => hit(fold(l))).map(([label, run, id, key]) => ({ label, run, id, key }));
  const events = [...radar.events, ...radar.horizon].filter((e) => hit(e.text)).sort(ORDER.score)
    .sort((a, b) => hit(fold(b.title)) - hit(fold(a.title)))
    .map((e) => ({ label: e.title, e, id: 'event', run: () => openEvent(e), side: [e.from === null ? e.when_text || '' : shortDay(e.from), e.city].filter(Boolean).join(', ') }));
  const byName = commands.filter((c) => words.length && fold(c.label).startsWith(words.join(' ')));
  return words.length ? [...byName, ...events.slice(0, 8), ...commands.filter((c) => !byName.includes(c))] : [...events.slice(0, 5), ...commands];
}

function drawPalette() {
  options = paletteResults($('#palette-q').value);
  pickAt = Math.min(pickAt, Math.max(options.length - 1, 0));
  let group;
  $('#palette-list').replaceChildren(...(options.length ? options.flatMap((o, i) => {
    const head = actionsFor ? 'Actions' : o.e ? 'Events' : 'Commands';
    const row = h('li' + (o.e ? '.' + o.e.tier : ''), { role: 'option', id: 'opt-' + i, 'aria-selected': i === pickAt, onclick: () => choose(i) }, icon(o.id), h('span', { dir: 'auto' }, o.label), o.key ? h('kbd', null, o.key) : h('small', null, o.side));
    if (head === group) return [row];
    group = head;
    return [h('li.head', { role: 'presentation' }, head), row];
  }) : [h('li.none', null, 'Nothing by that name. Try a venue or a city.')]));
  $('#palette-q').setAttribute('aria-activedescendant', options.length ? 'opt-' + pickAt : '');
  $('#palette-back').hidden = !actionsFor;
  if (actionsFor) put($('#palette-back'), [h('bdi', null, actionsFor.title)]);
  $('#palette-main').textContent = actionsFor || !options[pickAt]?.e ? 'Run' : 'Open event';
  $('#palette-more').hidden = Boolean(actionsFor) || !options[pickAt]?.e;
  if (pickAt === 0) $('#palette-list').scrollTop = 0; else $('#opt-' + pickAt)?.scrollIntoView({ block: 'nearest' });
}

function choose(i) {
  const o = options[i];
  if (!o) return;
  $('#palette').close();
  o.run();
}

// The second layer: everything you can do with the event under the cursor.
let asked = ''; // the search to come back to from an event's actions
function showActions(e) {
  if (e) asked = $('#palette-q').value;
  $('#palette-q').value = e || !actionsFor ? '' : asked;
  actionsFor = e || null;
  pickAt = 0;
  $('#palette-q').placeholder = e ? 'Action' : 'Event, view or command';
  drawPalette();
  $('#palette-q').focus();
}

function openPalette() {
  if (!radar || $('#palette').open) return;
  for (const id of ['#panel', '#more']) $(id).close();
  $('#palette').showModal();
  showActions(null);
}

/* ---------- the fifth tab on a phone ---------- */

function openMore() {
  const d = $('#more');
  const row = (id, label, run, side) => h('li', null, h('button', { type: 'button', onclick: () => { d.close(); run(); } }, icon(id), label, side && h('small', null, side)));
  const sick = radar.sources.filter(isSick).length;
  put(d, [h('header', null, h('h2', { id: 'more-title', tabindex: '-1', autofocus: true }, 'More'), closeButton(d)), h('ul', null,
    row('table', 'Table', () => { set({ view: 'table' }, state.view !== 'table'); scrollTo(0, 0); }), row('leads', 'Leads', () => { set({ view: 'leads' }, state.view !== 'leads'); scrollTo(0, 0); }),
    row('panel', 'Sources and display', openPanel, sick ? `${sick} to look at` : ''), row('scrape', 'Scrape now', scrapeNow), row('plus', 'Add an event', () => openTeam()),
    row('theme', 'Change theme', nextTheme, THEMES[document.documentElement.dataset.theme]))]);
  d.showModal();
}

/* ---------- wiring ---------- */

$('#filters').addEventListener('submit', (ev) => ev.preventDefault());
$('#filters').addEventListener('input', (ev) => {
  const { name, value, checked, type } = ev.target;
  if (radar && name) set({ [name]: type === 'checkbox' ? (checked ? '1' : '') : value });
});
// On narrow screens the filters are a sheet in the top layer. On wide ones the same fields sit in the row.
const sheetFilters = matchMedia('(max-width: 1239.98px)');
const placeFields = () => { const f = $('#fields'); if (sheetFilters.matches) f.setAttribute('popover', 'auto'); else f.removeAttribute('popover'); };
placeFields();
sheetFilters.addEventListener('change', placeFields);
$('#more-filters').addEventListener('click', () => $('#fields').togglePopover());
$('#fields').addEventListener('toggle', (ev) => { $('#more-filters').setAttribute('aria-expanded', ev.newState === 'open'); });
$('#sheet-show').addEventListener('click', () => { $('#fields').hidePopover(); $('#view').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }); });
$('#sheet-clear').addEventListener('click', clearFilters);
$('#dial-pause').addEventListener('click', () => {
  const paused = $('#dial-pause').getAttribute('aria-pressed') !== 'true';
  store.set('globe', paused ? 'paused' : 'on');
  dial?.pause(paused);
  markPause(paused);
});
calm.addEventListener('change', () => stage?.setCalm(calm.matches));
$('#clear').addEventListener('click', clearFilters);
$('#open-palette').addEventListener('click', openPalette);
$('#open-panel').addEventListener('click', () => radar && openPanel());
$('#scrape').addEventListener('click', () => radar && scrapeNow());
addEventListener('hashchange', () => radar && readClip());
$('#palette-q').addEventListener('input', () => { pickAt = 0; drawPalette(); });
$('#palette-q').addEventListener('keydown', (ev) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
  if (step && options.length) { ev.preventDefault(); pickAt = (pickAt + step + options.length) % options.length; drawPalette(); }
  if (ev.key === 'Enter') { ev.preventDefault(); if ((ev.ctrlKey || ev.metaKey) && options[pickAt]?.e) showActions(options[pickAt].e); else choose(pickAt); }
  if (actionsFor && (ev.key === 'Escape' || (ev.key === 'Backspace' && !ev.target.value))) { ev.preventDefault(); showActions(null); }
});
$('#palette-more').addEventListener('click', () => options[pickAt]?.e && showActions(options[pickAt].e));
$('#palette-back').addEventListener('click', () => showActions(null));

/* ---------- keyboard, density, touch and pointer ---------- */

const SHORTCUTS = [['J', 'Next event'], ['K', 'Previous event'], ['Enter', 'Open the event'], ['F', 'Go to filters'], ['/', 'Search'], ['1 to 6', 'Switch view'], ['D', 'Compact or roomy rows'], ['T', 'Next theme'], ['D, W, M', 'Day, week or month, in Calendar'], ['Ctrl K', 'Jump to an event or command'], ['Ctrl Enter', 'More actions, in Ctrl K'], ['?', 'This list'], ['Esc', 'Close']];
function openKeys() {
  const d = $('#keys');
  $('#panel').close();
  $('#palette').close();
  put(d, [h('header', null, h('h2', { id: 'keys-title', tabindex: '-1', autofocus: true }, 'Keyboard shortcuts'), closeButton(d)), h('dl', null, SHORTCUTS.map(([k, what]) => h('div', null, h('dt', null, h('kbd', null, k)), h('dd', null, what))))]);
  if (!d.open) d.showModal();
}

const isDense = () => document.documentElement.dataset.density === 'compact';
function setDensity(compact) {
  document.documentElement.dataset.density = compact ? 'compact' : 'roomy';
  const b = $('#density');
  b.setAttribute('aria-pressed', compact);
  b.querySelector('use').setAttribute('href', compact ? '#i-roomy' : '#i-dense');
}
function toggleDensity() {
  const before = placesOnScreen();
  setDensity(!isDense());
  store.set('density', isDense() ? 'compact' : 'roomy');
  morph(before);
}
setDensity(store.get('density') === 'compact');
$('#density').addEventListener('click', toggleDensity);

function walk(by) {
  const drawer = $('#drawer');
  if (drawer.open) {
    const at = shownNow.indexOf(byKey.get(new URLSearchParams(location.search).get('e')));
    const next = shownNow[at + by];
    if (at >= 0 && next) openEvent(next);
    return;
  }
  const all = [...document.querySelectorAll('#view :is([data-f^="ev-"], [data-f^="rank-"])')];
  if (!all.length) return;
  const at = all.indexOf(document.activeElement);
  const start = all.findIndex((b) => b.getBoundingClientRect().top > 130);
  const next = at < 0 ? all[Math.max(start, 0)] : all[Math.min(Math.max(at + by, 0), all.length - 1)];
  next.focus({ preventScroll: true });
  (next.closest('.ev, tr, .block') || next).scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
}

const ONE_KEY = {
  j: () => walk(1), k: () => walk(-1), d: toggleDensity, '?': openKeys,
  f: () => { if (sheetFilters.matches) $('#fields').showPopover(); $('#filters').elements.city.focus(); },
  t: () => nextTheme(),
};
addEventListener('keydown', (ev) => {
  if (!radar || ev.ctrlKey || ev.metaKey || ev.altKey || ev.target.closest('input:not([type=checkbox], [type=radio]), textarea, select')) return;
  const dialog = $('dialog:modal');
  const key = ev.key.toLowerCase();
  if (dialog && !(dialog.id === 'drawer' && (key === 'j' || key === 'k'))) return;
  if (state.view === 'calendar' && !dialog && { d: 1, w: 1, m: 1 }[key]) { ev.preventDefault(); set({ cal: { d: 'day', w: 'week', m: '' }[key] }); return; }
  const view = Object.keys(VIEWS)[+ev.key - 1];
  if (!ONE_KEY[key] && !view) return;
  ev.preventDefault();
  if (view) set({ view }, state.view !== view); else ONE_KEY[key]();
});

// A short tick under the finger on touch screens that support it.
addEventListener('click', (ev) => { if (!mouse.matches && !calm.matches && navigator.userActivation?.hasBeenActive && ev.target.closest('button, label, .btn')) navigator.vibrate?.(8); });

if (mouse.matches && !calm.matches) {
  let pull = null, at = null;
  const glow = $('#glow');
  const move = () => {
    const { x, y, target } = at;
    at = null;
    glow.style.transform = `translate(${x}px, ${y}px)`;
    const b = target.closest?.('.btn.main, .tools .btn, #density, .quick > *');
    if (pull && pull !== b) pull.style.translate = '';
    pull = b || null;
    if (b) { const r = b.getBoundingClientRect(); b.style.translate = `${Math.max(-4, Math.min(4, (x - r.left - r.width / 2) * 0.14)).toFixed(1)}px ${Math.max(-3, Math.min(3, (y - r.top - r.height / 2) * 0.2)).toFixed(1)}px`; }
  };
  addEventListener('pointermove', (ev) => { if (!at) requestAnimationFrame(move); at = { x: ev.clientX, y: ev.clientY, target: ev.target }; glow.classList.add('on'); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => glow.classList.remove('on'));
}

// The dial answers the pointer: it leans a little, and the day under it comes into focus. A press filters by that day.
const dialDay = (ev) => { const box = $('#dial').getBoundingClientRect(), day = dial?.pick(ev.clientX - box.left, ev.clientY - box.top); return day === null || day === undefined ? '' : isoDay(today + day); };
if (mouse.matches) {
  let over = null;
  $('#deck').addEventListener('pointermove', (ev) => {
    if (!dial) return;
    if (!over) requestAnimationFrame(() => {
      const e = over;
      over = null;
      if (!calm.matches) dial.lean((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
      if (e.target.id === 'dial') faceTime(dialDay(e) || state.when);
    });
    over = ev;
  }, { passive: true });
  $('#dial').addEventListener('pointerleave', () => faceTime(state.when));
}
$('#dial').addEventListener('click', (ev) => {
  const day = dialDay(ev);
  if (day && radar.events.some((e) => onDay(e, dayOf(day)))) set({ when: state.when === day ? '' : day });
});
new IntersectionObserver(([x]) => $('#ticker').classList.toggle('away', !x.isIntersecting)).observe($('#ticker'));

// On a phone the drawer follows the finger, and leaves if thrown far or fast enough.
for (const d of document.querySelectorAll('.drawer')) {
  d.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' || !ev.target.closest('.drawer > header') || ev.target.closest('button')) return;
    const from = ev.clientX, began = ev.timeStamp;
    const follow = (e) => { d.style.translate = `${Math.max(0, e.clientX - from)}px`; };
    const end = (e) => {
      removeEventListener('pointermove', follow); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      const by = e.clientX - from;
      d.style.translate = '';
      if (e.type === 'pointerup' && (by > 130 || (by > 40 && by / (e.timeStamp - began) > 0.6))) d.close();
      else if (by > 0) d.animate([{ translate: `${by}px` }, { translate: '0px' }], { duration: 260, easing: EASE });
    };
    addEventListener('pointermove', follow); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
}

new IntersectionObserver(([x]) => { document.body.classList.toggle('past', !x.isIntersecting && x.boundingClientRect.top < 0); lightUp(); }, { rootMargin: '-60px 0px 0px' }).observe($('#kpis'));
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
addEventListener('offline', () => toast('No connection. The last list stays here.', 5000));
addEventListener('online', () => toast('Back online'));

addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); openPalette(); }
  if (ev.key === '/' && !ev.ctrlKey && !ev.target.closest('input, textarea, select, dialog')) { ev.preventDefault(); $('#filters [name=q]').focus(); }
});
// Panels that stand beside the page are not modal, so Escape is theirs to handle: the pitch first, then the drawer.
addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || ev.defaultPrevented || $('dialog:modal') || $('#fields').matches(':popover-open')) return;
  if ($('#dock').open && !draft?.small) $('#dock').close(); else if ($('#drawer').open) $('#drawer').close();
});
$('#dock').addEventListener('close', () => { draft = null; keepDraft(); });
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (ev) => { if (ev.target === d && d.matches(':modal')) d.close(); });
$('#drawer').addEventListener('close', (ev) => {
  makeRoom(false);
  markOpen();
  // The list may have been redrawn while the drawer was open, so find the same button again.
  if (opener && (document.activeElement === document.body || ev.target.contains(document.activeElement))) $(`[data-f="${CSS.escape(opener)}"]`)?.focus({ preventScroll: true });
  if (leaving || ev.target.open || !new URLSearchParams(location.search).has('e')) return;
  if (history.state?.drawer) { leaving = true; history.back(); } else history.replaceState(null, '', urlFor(state));
});
addEventListener('popstate', () => { leaving = false; if (radar) { readUrl(); syncDrawer(); } });

load().then(() => { if (radar) { readClip(); readShare(); } });
