'use strict';
// City groups, the small SVG helper, the score ring and the shape of Egypt.

const ZONES = {
  cairo: ['Cairo', ['Cairo']],
  giza: ['Giza', ['Giza']],
  north: ['Alexandria and coast', ['Alexandria', 'North Coast', 'Matrouh']],
  delta: ['Delta and Canal', ['Dakahlia', 'Gharbia', 'Sharqia', 'Kafr El Sheikh', 'Qalyubia', 'Menoufia', 'Beheira', 'Damietta', 'Port Said', 'Ismailia', 'Suez']],
  south: ['Upper Egypt, Sinai, Red Sea', []],
  none: ['City not stated', []],
};
const zoneOf = (city) => (city ? (Object.entries(ZONES).find(([, [, list]]) => list.includes(city)) || ['south'])[0] : 'none');

const svg = (tag, props, ...children) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props || {})) el.setAttribute(k, v);
  el.append(...children);
  return el;
};

const n1 = (x) => x.toFixed(1), n2 = (x) => x.toFixed(2), UP = -Math.PI / 2;

// Forty ticks around the number. Lit ones are the score; the gap is what is missing from 10.
const RING = Array.from({ length: 40 }, (_, i) => { const a = UP + (i / 40) * Math.PI * 2; return `M${n1(24 + Math.cos(a) * 17.5)} ${n1(24 + Math.sin(a) * 17.5)}L${n1(24 + Math.cos(a) * 22.5)} ${n1(24 + Math.sin(a) * 22.5)}`; });
function ring(score) {
  const k = Math.round(score * 4);
  return svg('svg', { class: 'ring', viewBox: '0 0 48 48', 'aria-hidden': 'true' },
    svg('path', { class: 'r-track', d: RING.slice(k).join('') || 'M0 0' }), svg('path', { class: 'r-value', d: RING.slice(0, k).join('') || 'M0 0' }));
}

/* ---------- Egypt: outline, Nile and one point per governorate, as [longitude, latitude] ---------- */

const EGYPT = [[25.15, 31.65], [25.9, 31.62], [26.6, 31.48], [27.24, 31.37], [28, 31.08], [28.9, 30.84], [29.5, 30.93], [29.9, 31.2], [30.05, 31.32], [30.37, 31.5], [30.9, 31.58], [31.1, 31.6],
  [31.55, 31.46], [31.85, 31.53], [32.3, 31.27], [32.75, 31.05], [33.1, 31.13], [33.6, 31.12], [33.8, 31.15], [34.22, 31.32], [34.27, 31.22], [34.55, 30.4], [34.9, 29.49], [34.67, 28.97], [34.52, 28.5],
  [34.43, 28], [34.25, 27.73], [33.9, 27.98], [33.6, 28.24], [33.2, 28.6], [32.95, 29.05], [32.72, 29.5], [32.58, 29.97], [32.35, 29.6], [32.62, 29.1], [32.8, 28.7], [33.06, 28.35], [33.5, 27.85],
  [33.58, 27.6], [33.83, 27.25], [33.95, 26.73], [34.3, 26.1], [34.9, 25.06], [35.15, 24.6], [35.48, 23.95], [35.78, 23.92], [35.52, 23.5], [35.7, 22.95], [36.2, 22.6], [36.87, 22], [31.5, 22], [25, 22],
  [25, 29.2], [24.72, 30.1], [24.97, 30.8], [24.87, 31.35]];
const NILE = [[31.35, 22], [31.6, 22.35], [32.1, 22.65], [32.6, 22.85], [32.85, 23.4], [32.88, 23.97], [32.93, 24.47], [32.87, 24.98], [32.55, 25.29], [32.64, 25.69], [32.72, 26.16], [32.24, 26.05],
  [31.9, 26.33], [31.7, 26.55], [31.5, 26.77], [31.18, 27.18], [30.85, 27.73], [30.75, 28.1], [30.85, 28.6], [31.1, 29.07], [31.25, 29.5], [31.23, 30.04], [31.12, 30.18]];
const BRANCHES = [[[31.12, 30.18], [30.85, 30.45], [30.78, 30.8], [30.65, 31.1], [30.37, 31.46]], [[31.12, 30.18], [31.18, 30.46], [31.25, 30.75], [31.38, 31.05], [31.65, 31.3], [31.84, 31.5]]];
// Cairo and Giza share one city, so Giza is drawn a little to the west of its true place.
const PLACES = {
  Cairo: [31.3, 30.05], Giza: [30.86, 29.86], Alexandria: [29.95, 31.13], 'North Coast': [28.95, 30.78], Dakahlia: [31.4, 31.05], Gharbia: [30.98, 30.78], Sharqia: [31.62, 30.62], 'Kafr El Sheikh': [30.93, 31.2],
  Qalyubia: [31.2, 30.42], Menoufia: [30.9, 30.5], Beheira: [30.45, 30.95], Damietta: [31.8, 31.42], 'Port Said': [32.25, 31.2], Ismailia: [32.25, 30.6], Suez: [32.45, 30.02], Fayoum: [30.75, 29.3],
  'Beni Suef': [31.05, 29.02], Minya: [30.7, 28.1], Assiut: [31.15, 27.18], Sohag: [31.68, 26.56], Qena: [32.7, 26.17], Luxor: [32.6, 25.69], Aswan: [32.85, 24.09], 'Red Sea': [33.7, 27.2],
  'New Valley': [28.4, 26], 'South Sinai': [34.15, 28.15], Matrouh: [27.2, 31.25], 'North Sinai': [33.8, 31.02],
};
const flat = ([lon, lat]) => [(lon - 30.6) * 0.887, -(lat - 26.9)];

/* ---------- the picture on a large card: where the event is, and how far away. Every line of it is data. ---------- */

const trace = (line) => 'M' + line.map((at) => flat(at).map((x) => x.toFixed(2)).join(' ')).join('L');
const COASTLINE = trace(EGYPT) + 'Z', RIVER = [NILE, ...BRANCHES].map(trace).join('');
// The land as a stack of level lines, cut at the border.
const LEVELS = (() => {
  const ring = EGYPT.map(flat), out = [];
  for (let y = -5; y < 5; y += 0.085) {
    const cuts = ring.flatMap(([ax, ay], i) => { const [bx, by] = ring[(i + 1) % ring.length]; return (ay > y) !== (by > y) ? [((bx - ax) * (y - ay)) / (by - ay) + ax] : []; }).sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) out.push(`M${cuts[i].toFixed(2)} ${y.toFixed(2)}H${cuts[i + 1].toFixed(2)}`);
  }
  return out.join('');
})();

// The event is in the middle, under its score. Each ring out from it is a day before, or a week when it is over 30 days away. The last
// ring is today, and the strong one is the last day to pitch. `lead` is that distance in days.
const SPAN = 12; // degrees shown, edge to edge. The card shows a corner of it.
function scape(city, days, lead) {
  const [x, y] = PLACES[city] ? flat(PLACES[city]) : [0, 0], unit = days > 30 ? 7 : 1, rings = Math.max(Math.ceil(days / unit), 1), step = Math.min(2 / rings, 0.135);
  const circle = (r) => `M${n2(x - r)} ${n2(y)}a${n2(r)} ${n2(r)} 0 1 0 ${n2(r * 2)} 0a${n2(r)} ${n2(r)} 0 1 0 ${n2(-r * 2)} 0`;
  const last = Math.round(lead / unit), far = step * (rings + 1.5);
  return svg('svg', { class: 'scape', viewBox: `${n2(x - SPAN / 2)} ${n2(y - SPAN / 2)} ${SPAN} ${SPAN}`, 'aria-hidden': 'true' },
    PLACES[city] ? svg('g', {}, svg('path', { class: 's-land', d: COASTLINE }), svg('path', { class: 's-level', d: LEVELS }), svg('path', { class: 's-river', d: RIVER })) : '',
    svg('path', { class: 's-late', d: circle(step * Math.min(last, rings)) }),
    svg('path', { class: 's-ring', d: Array.from({ length: rings }, (_, i) => i + 1).filter((i) => i !== last).map((i) => circle(i * step)).join('') || 'M0 0' }),
    days >= lead ? svg('path', { class: 's-last', d: circle(last * step) }) : '',
    svg('path', { class: 's-cross', d: `M${n2(x - far)} ${n2(y)}H${n2(x + far)}M${n2(x)} ${n2(y - far)}V${n2(y + far)}` }));
}

// The country alone. It holds the place of the 3D scene until that has drawn, and stays when it never does.
const still = () => svg('svg', { class: 'still', viewBox: '-5.4 -5.2 11.6 10.4', 'aria-hidden': 'true' }, svg('path', { class: 's-level', d: LEVELS }), svg('path', { class: 's-land', d: COASTLINE }), svg('path', { class: 's-river', d: RIVER }));
