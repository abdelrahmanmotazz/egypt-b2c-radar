'use strict';
// Drawn artwork, all from one mark, the tick: city groups, poster fields, the score ring and the skyline. No event in
// the data comes with a licensed picture, so a poster is drawn from the event itself: its month is a field of ticks,
// two per day and row, the event's own days are lit, and the type of event decides how the field bends.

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

const dice = (id) => {
  let n = parseInt(String(id).slice(0, 8), 16) || 1;
  return () => { n = Math.imul(n ^ (n >>> 15), 2246822519) + 0x6d2b79f5 | 0; return ((n ^ (n >>> 13)) >>> 0) / 4294967296; };
};
const n1 = (x) => x.toFixed(1);
const tickAt = (x, y, a, len) => { const dx = Math.cos(a) * len / 2, dy = Math.sin(a) * len / 2; return `M${n1(x - dx)} ${n1(y - dy)}L${n1(x + dx)} ${n1(y + dy)}`; };

// Each field turns a place in the month (u) and a row (v), both 0 to 1, into x, y, angle and length on 320 by 180.
const UP = -Math.PI / 2;
const around = (x, y, a, rad, len) => [x + Math.cos(a) * rad, y + Math.sin(a) * rad, a, len];
const FIELDS = {
  arcs: () => (u, v) => around(232, 92, UP + u * Math.PI * 2, 26 + v * 205, 9 + v * 11),
  hall: (r) => { const x = 180 + r() * 60; return (u, v) => around(x, 196, Math.PI * (1.03 + u * 0.94), 34 + v * 196, 8 + v * 9); },
  steps: (r) => { const k = 5 + Math.floor(r() * 3); return (u, v) => [4 + u * 314, 26 + v * 172 - Math.floor(u * k) * (76 / k), UP, 11]; },
  voices: () => (u, v) => (u < 0.5 ? around(66, 92, UP + u * 2 * Math.PI * 2, 14 + v * 118, 9) : around(252, 92, UP + (u - 0.5) * 2 * Math.PI * 2, 14 + v * 118, 9)),
  levels: (r) => { const p = r() * 6, q = 5 + r() * 4; return (u, v) => { const k = Math.abs(Math.sin(u * q + p)) * 0.72 + 0.28; return [4 + u * 314, 92 + (v - 0.5) * 176 * k, UP, 4 + 11 * k]; }; },
  stands: () => (u, v) => [4 + u * 300 + Math.floor(u * 7.99) * 2.6, 12 + v * 160 + (Math.floor(u * 7.99) % 2) * 7, UP, 10],
  dunes: (r) => { const p = r() * 6; return (u, v) => { const x = u * 324, k = 30 * (1 - v * 0.5); return [x, 46 + v * 138 + Math.sin(u * 5.2 + p + v * 1.6) * k, Math.atan(Math.cos(u * 5.2 + p + v * 1.6) * k * 5.2 / 324), 6]; }; },
  drift: (r) => { const p = r() * 6; return (u, v) => [2 + u * 318 + Math.sin(v * 4.4 + p + u * 2) * 17, 8 + v * 166, UP, 11]; },
};
const FIELD_OF = {
  Flagship: 'arcs', 'University conference': 'hall', 'Student activity': 'steps', 'Hackathon or youth summit': 'steps', 'Language and culture': 'voices', 'Music and festival': 'levels',
  'Career fair': 'stands', 'Education or career summit': 'stands', 'Medical or B2B': 'stands', 'Student-run medical': 'stands', 'Tour, kids or private': 'dunes',
};

function poster(e) {
  const r = dice(e.id), place = FIELDS[FIELD_OF[e.category] || 'drift'](r);
  const [y, m, d] = e.start.slice(0, 10).split('-').map(Number), days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let plain = '', lit = '';
  for (let c = 0; c < days * 2; c++) {
    const day = (c >> 1) + 1, own = day >= d && day <= d + e.to - e.from;
    for (let row = 0; row < 9; row++) { const t = tickAt(...place((c + 0.5) / (days * 2), (row + 0.5) / 9)); if (own) lit += t; else plain += t; }
  }
  return svg('svg', { class: 'art', viewBox: '0 0 320 180', preserveAspectRatio: 'xMaxYMid slice', 'aria-hidden': 'true' }, svg('path', { class: 'a-plain', d: plain }), svg('path', { class: 'a-lit', d: lit }));
}

// Forty ticks around the number. Lit ones are the score; the gap is what is missing from 10.
const RING = Array.from({ length: 40 }, (_, i) => { const a = UP + (i / 40) * Math.PI * 2; return `M${n1(24 + Math.cos(a) * 17.5)} ${n1(24 + Math.sin(a) * 17.5)}L${n1(24 + Math.cos(a) * 22.5)} ${n1(24 + Math.sin(a) * 22.5)}`; });
function ring(score) {
  const k = Math.round(score * 4);
  return svg('svg', { class: 'ring', viewBox: '0 0 48 48', 'aria-hidden': 'true' },
    svg('path', { class: 'r-track', d: RING.slice(k).join('') || 'M0 0' }), svg('path', { class: 'r-value', d: RING.slice(0, k).join('') || 'M0 0' }));
}

// Egypt from west to east, as ticks of different heights: Qaitbay and the library in Alexandria, the pyramids, a dome
// and a minaret, Cairo Tower, houses, the columns of Luxor, an obelisk, and the mountains of Sinai.
function skyline() {
  const hill = (x, at, wide, tall) => Math.max(0, 1 - Math.abs(x - at) / wide) * tall;
  const block = (x, from, to, tall) => (x >= from && x <= to ? tall : 0);
  const bow = (x, at, wide, tall) => (Math.abs(x - at) < wide ? Math.sqrt(1 - ((x - at) / wide) ** 2) * tall : 0);
  const near = (x) => Math.max(3, block(x, 30, 116, 34), block(x, 54, 90, 48), block(x, 68, 76, 58), x > 170 && x < 268 ? 8 + (x - 170) * 0.3 : 0,
    hill(x, 470, 84, 88), hill(x, 566, 62, 62), hill(x, 640, 34, 36), block(x, 716, 748, 34), bow(x, 786, 22, 56), block(x, 764, 808, 30), block(x, 818, 826, 92), block(x, 836, 884, 32), block(x, 890, 916, 54),
    block(x, 941, 949, 104), block(x, 936, 954, 78), block(x, 970, 1000, 38), block(x, 1008, 1030, 58), block(x, 1038, 1076, 30), x > 1106 && x < 1226 && (x - 1106) % 30 < 20 ? 66 : 0, block(x, 1104, 1228, 0),
    block(x, 1260, 1270, 92), hill(x, 1374, 62, 60), hill(x, 1438, 56, 74));
  const far = (x) => 14 + 11 * Math.sin(x / 47) + 9 * Math.sin(x / 23 + 1) + hill(x, 300, 130, 30) + hill(x, 860, 150, 34) + hill(x, 1330, 170, 44);
  const layer = (name, tall, step) => {
    let d = '';
    for (let x = step / 2; x < 1500; x += step) d += `M${n1(x)} 120V${n1(120 - Math.max(tall(x), 3))}`;
    return svg('svg', { class: 'sky ' + name, viewBox: '0 0 1500 120', preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true' }, svg('path', { d }));
  };
  return [layer('far', far, 9), layer('near', near, 6)];
}
