'use strict';
// City groups, the small SVG helper and the score ring. The ring is made of ticks: forty of them, lit up to the score.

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

const n1 = (x) => x.toFixed(1), UP = -Math.PI / 2;

// Forty ticks around the number. Lit ones are the score; the gap is what is missing from 10.
const RING = Array.from({ length: 40 }, (_, i) => { const a = UP + (i / 40) * Math.PI * 2; return `M${n1(24 + Math.cos(a) * 17.5)} ${n1(24 + Math.sin(a) * 17.5)}L${n1(24 + Math.cos(a) * 22.5)} ${n1(24 + Math.sin(a) * 22.5)}`; });
function ring(score) {
  const k = Math.round(score * 4);
  return svg('svg', { class: 'ring', viewBox: '0 0 48 48', 'aria-hidden': 'true' },
    svg('path', { class: 'r-track', d: RING.slice(k).join('') || 'M0 0' }), svg('path', { class: 'r-value', d: RING.slice(0, k).join('') || 'M0 0' }));
}
