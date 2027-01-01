'use strict';
// Drawn artwork: city groups, poster patterns, the score ring and the skyline. No event in the data comes
// with a licensed picture, so every poster is drawn from the event itself: type picks the pattern,
// city picks the colour, and the id shifts the details so that neighbours differ.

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
const circle = (x, y, r) => `M${(x - r).toFixed(1)} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const box = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}z`;

// Each pattern returns [outlines, solid shapes] on a 320 by 160 field.
const PATTERNS = {
  // Radar rings closing on one point.
  beacon(r) {
    const x = 240, y = 80;
    let lines = '', fill = circle(x, y, 9);
    for (let i = 1; i < 9; i++) lines += circle(x, y, 9 + i * i * 3.1 + i * 9);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; lines += `M${(x + Math.cos(a) * 21).toFixed(1)} ${(y + Math.sin(a) * 21).toFixed(1)}L${(x + Math.cos(a) * 320).toFixed(1)} ${(y + Math.sin(a) * 320).toFixed(1)}`; }
    const a = r() * 6;
    fill += `M${x} ${y}L${(x + Math.cos(a) * 340).toFixed(1)} ${(y + Math.sin(a) * 340).toFixed(1)}L${(x + Math.cos(a + 0.42) * 340).toFixed(1)} ${(y + Math.sin(a + 0.42) * 340).toFixed(1)}z`;
    return [lines, fill];
  },
  // Seats of a lecture hall, with some taken.
  hall(r) {
    let lines = '', fill = '';
    for (let row = 1; row < 9; row++) {
      const rad = 22 + row * 21, n = 5 + row * 4;
      for (let i = 0; i < n; i++) {
        const a = Math.PI * (1 + (i + 0.5) / n), x = 196 + Math.cos(a) * rad * 1.25, y = 172 + Math.sin(a) * rad;
        if (r() < 0.34) fill += circle(+x.toFixed(1), +y.toFixed(1), 5.5); else lines += circle(+x.toFixed(1), +y.toFixed(1), 5.5);
      }
    }
    return [lines, fill];
  },
  // A spotlight from the side of the stage.
  stage(r) {
    const x = 250 + r() * 50, y = -14;
    let lines = '', fill = '';
    for (let i = 0; i < 13; i++) {
      const a = 1.15 + i * 0.16, b = a + 0.085, far = 330;
      const d = `M${x.toFixed(1)} ${y}L${(x + Math.cos(a) * far).toFixed(1)} ${(y + Math.sin(a) * far).toFixed(1)}L${(x + Math.cos(b) * far).toFixed(1)} ${(y + Math.sin(b) * far).toFixed(1)}z`;
      if (r() < 0.42) fill += d; else lines += d;
    }
    return [lines, fill];
  },
  // Pages of an open book, seen from above.
  pages(r) {
    let lines = '', fill = '';
    const x = 190 + r() * 40;
    for (let i = 0; i < 12; i++) { lines += `M${x} 168C${x + 10 + i * 4} ${110 - i * 9} ${x + 50 + i * 6} ${96 - i * 9} 340 ${120 - i * 13}`; lines += `M${x} 168C${x - 10 - i * 4} ${110 - i * 9} ${x - 50 - i * 6} ${96 - i * 9} ${x - 170} ${120 - i * 13}`; }
    const k = 2 + Math.floor(r() * 5);
    fill = `M${x} 168C${x + 10 + k * 4} ${110 - k * 9} ${x + 50 + k * 6} ${96 - k * 9} 340 ${120 - k * 13}V${120 - k * 13 - 26}C${x + 62 + k * 6} ${78 - k * 9} ${x + 18 + k * 4} ${92 - k * 9} ${x} 168z`;
    return [lines, fill];
  },
  // Blocks stacking up.
  build(r) {
    let lines = '', fill = '';
    for (let c = 0; c < 14; c++) {
      const top = 1 + Math.floor(r() * 3 + (c / 14) * 4);
      for (let y = 0; y < top; y++) { const b = box(c * 24 - 4, 138 - y * 24, 20, 20); if (r() < 0.45) fill += b; else lines += b; }
    }
    return [lines, fill];
  },
  // Two voices, call and answer.
  voices(r) {
    let lines = '', fill = '';
    const at = 92 + r() * 40;
    for (let i = 0; i < 9; i++) { lines += `M${at} ${12 + i * 17}a${14 + i * 2} 8.500 0 0 1 0 17`; lines += circle(at + 62, 80, 10 + i * 15); }
    for (let i = 0; i < 4; i++) fill += `M${236 + i * 24} ${46 + r() * 12}a34 34 0 0 1 0 68z`;
    return [lines, fill];
  },
  // Sound levels.
  levels(r) {
    let lines = '', fill = '';
    const shift = r() * 6, wide = 0.16 + r() * 0.12;
    for (let i = 0; i < 34; i++) {
      const hgt = 14 + 62 * Math.abs(Math.sin(i * wide + shift)) * (0.55 + 0.45 * r());
      if (i % 3) lines += `M${i * 10 + 3} ${(80 - hgt).toFixed(1)}V${(80 + hgt).toFixed(1)}`; else fill += box(i * 10, +(80 - hgt).toFixed(1), 6, +(hgt * 2).toFixed(1));
    }
    return [lines, fill];
  },
  // A floor plan of stands.
  stands(r) {
    let lines = '', fill = '';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 9;) {
      const w = r() < 0.3 ? 2 : 1, b = box(x * 38 - 6, y * 42 + 2, w * 38 - 8, 28);
      if (r() < 0.32) fill += b; else lines += b;
      x += w;
    }
    return [lines, fill];
  },
  // Dunes under a low sun.
  dunes(r) {
    let lines = '';
    for (let i = 0; i < 11; i++) {
      const y = 62 + i * 10, k = 10 + r() * 16;
      lines += `M-10 ${y}q60 ${-k} 120 0t120 0t120 0`;
    }
    return [lines, circle(238 + r() * 30, 44, 20)];
  },
  // Quarter turns.
  tiles(r) {
    let lines = '', fill = '';
    for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) {
      const X = x * 40 - 10, Y = y * 40 - 20;
      if (r() < 0.5) lines += `M${X + 20} ${Y}a20 20 0 0 1 -20 20M${X + 40} ${Y + 20}a20 20 0 0 0 -20 20`; else lines += `M${X + 20} ${Y}a20 20 0 0 0 20 20M${X} ${Y + 20}a20 20 0 0 1 20 20`;
      if (r() < 0.12) fill += circle(X + 20, Y + 20, 7);
    }
    return [lines, fill];
  },
};
const PATTERN_OF = {
  Flagship: 'beacon', 'University conference': ['hall', 'stage', 'pages'], 'Student activity': 'build', 'Hackathon or youth summit': 'build', 'Language and culture': 'voices', 'Music and festival': 'levels',
  'Career fair': 'stands', 'Education or career summit': 'stands', 'Medical or B2B': 'stands', 'Student-run medical': 'stands', 'Tour, kids or private': 'dunes',
};

function poster(e) {
  const r = dice(e.id), kind = PATTERN_OF[e.category] || 'tiles';
  const [lines, fill] = PATTERNS[Array.isArray(kind) ? kind[Math.floor(r() * 997) % kind.length] : kind](r);
  return svg('svg', { class: 'art', viewBox: '0 0 320 160', preserveAspectRatio: 'xMaxYMid slice', 'aria-hidden': 'true' }, svg('path', { class: 'a-fill', d: fill }), svg('path', { class: 'a-line', d: lines }));
}

// The ring fills with the score; its gap is what is missing from 10.
function ring(score) {
  const around = 2 * Math.PI * 20;
  return svg('svg', { class: 'ring', viewBox: '0 0 48 48', 'aria-hidden': 'true' },
    svg('circle', { cx: 24, cy: 24, r: 20, class: 'r-track' }),
    svg('circle', { cx: 24, cy: 24, r: 20, class: 'r-value', 'stroke-dasharray': `${(around * score / 10).toFixed(1)} ${around.toFixed(1)}`, transform: 'rotate(-90 24 24)' }));
}

// Egypt from west to east: Qaitbay and the library in Alexandria, the pyramids, Cairo, Luxor's columns, Sinai.
function skyline() {
  const far = 'M0 120V96h40l26-14 30 14h60V84h36v12h70l44-30 46 30h40l150-62 74 46 46-28 76 44h70V72h26v24h40V60h22v36h60l90-50 60 34 50-26 70 42h60l70-40 58 30 62-46 84 56V120z';
  const near = [
    'M30 120V88h10v-8h10v8h16V70h8v-8h16v8h8v18h16v-8h10v8h10v32z', // fort
    'M170 120a62 46 0 0 1 104-34l-14 34z', // library disc
    'M392 120l78-82 78 82zM500 120l58-60 58 60zM600 120l34-34 34 34z', // pyramids
    'M716 120V94h20V80h28v40zM772 120V72h6V58c0-8 6-12 12-16 6 4 12 8 12 16v14h6v48z', // dome
    'M820 120V46l-4-4 6-6V22l3-10 3 10v14l6 6-4 4v74z', // minaret
    'M850 120V88h30v32zM886 120V66h26v54z',
    'M936 120l5-70h-4l4-12h3l2-30 2 30h3l4 12h-4l5 70z', // Cairo Tower
    'M966 120V82h34v38zM1006 120V62h22v58zM1034 120V90h40v30z',
    'M1112 120V66h-5v-8h22v8h-5v54zM1142 120V66h-5v-8h22v8h-5v54zM1172 120V66h-5v-8h22v8h-5v54zM1202 120V66h-5v-8h22v8h-5v54zM1104 54h118v-9h-118z', // temple
    'M1262 120l6-82 5-9 5 9 6 82z', // obelisk
    'M1330 120c14-30 30-52 44-52 10 0 14 14 24 14 16 0 20-34 38-34 20 0 30 46 64 72z', // Sinai
    'M0 120V116H1500v4z',
  ].join('');
  const layer = (name, d) => svg('svg', { class: 'sky ' + name, viewBox: '0 0 1500 120', preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true' }, svg('path', { d }));
  return [layer('far', far), layer('near', near)];
}
