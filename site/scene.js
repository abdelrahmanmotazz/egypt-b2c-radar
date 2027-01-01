// Every 3D object on the page. One hidden WebGL2 context renders them in turn and copies each result into an
// ordinary 2D canvas, so objects scroll with the page and work inside dialogs without a second context.
// Without WebGL the same canvases get a flat drawing in the same place, so the layout never changes.

const TAU = Math.PI * 2;
const FRAME = 1000 / 62;
const TONES = ['--bg', '--land', '--land-edge', '--line', '--edge', '--blue', '--amber', '--ink', '--z-cairo', '--z-giza', '--z-north', '--z-delta', '--z-south', '--z-none'];
const T = Object.fromEntries(TONES.map((name, i) => [name.replace(/^--(z-)?/, ''), i]));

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
export const PLACES = {
  Cairo: [31.3, 30.05], Giza: [30.86, 29.86], Alexandria: [29.95, 31.13], 'North Coast': [28.95, 30.78], Dakahlia: [31.4, 31.05], Gharbia: [30.98, 30.78], Sharqia: [31.62, 30.62], 'Kafr El Sheikh': [30.93, 31.2],
  Qalyubia: [31.2, 30.42], Menoufia: [30.9, 30.5], Beheira: [30.45, 30.95], Damietta: [31.8, 31.42], 'Port Said': [32.25, 31.2], Ismailia: [32.25, 30.6], Suez: [32.45, 30.02], Fayoum: [30.75, 29.3],
  'Beni Suef': [31.05, 29.02], Minya: [30.7, 28.1], Assiut: [31.15, 27.18], Sohag: [31.68, 26.56], Qena: [32.7, 26.17], Luxor: [32.6, 25.69], Aswan: [32.85, 24.09], 'Red Sea': [33.7, 27.2],
  'New Valley': [28.4, 26], 'South Sinai': [34.15, 28.15], Matrouh: [27.2, 31.25], 'North Sinai': [33.8, 31.02],
};
const flat = ([lon, lat]) => [(lon - 30.6) * 0.887, -(lat - 26.9)];
const columnHeight = (n) => (n ? 0.22 + 0.24 * Math.sqrt(n) : 0);
const REACH = 0.13;

/* ---------- small maths ---------- */

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const ease = (x) => 1 - (1 - Math.min(Math.max(x, 0), 1)) ** 4;
const towards = (from, to, k) => from + (to - from) * k;
const shortTurn = (by) => (((by % TAU) + TAU * 1.5) % TAU) - Math.PI;

function camera(target, distance, yaw, lift, aspect) {
  const out = [Math.sin(yaw) * Math.cos(lift), Math.sin(lift), Math.cos(yaw) * Math.cos(lift)];
  const eye = target.map((t, i) => t + out[i] * distance);
  const right = unit(cross([0, 1, 0], out)), up = cross(out, right);
  const f = 1 / Math.tan(0.26), near = 0.1, far = 80, a = (far + near) / (near - far), b = (2 * far * near) / (near - far);
  const row = (v, k) => [v[0] * k, v[1] * k, v[2] * k, -dot(v, eye) * k];
  const x = row(right, f / aspect), y = row(up, f), z = row(out, 1);
  const m = [];
  for (let i = 0; i < 4; i++) m.push(x[i], y[i], z[i] * a + (i === 3 ? b : 0), -z[i]);
  return m;
}
const project = (m, p) => {
  const at = (r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
  const w = at(3);
  return [at(0) / w, at(1) / w, w];
};

function triangles(points) {
  const area = points.reduce((s, p, i) => { const q = points[(i + 1) % points.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const ring = points.map((_, i) => i);
  if (area < 0) ring.reverse();
  const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const faces = [];
  for (let guard = 0; ring.length > 3 && guard < 5000; guard++) {
    const i = guard % ring.length, n = ring.length;
    const [a, b, c] = [ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n]];
    const [A, B, C] = [points[a], points[b], points[c]];
    if (side(A, B, C) <= 0) continue;
    if (ring.some((k) => k !== a && k !== b && k !== c && side(A, B, points[k]) >= 0 && side(B, C, points[k]) >= 0 && side(C, A, points[k]) >= 0)) continue;
    faces.push([a, b, c]);
    ring.splice(i, 1);
  }
  faces.push(ring);
  return faces;
}

/* ---------- solid geometry: position, normal, tone, how much it is dimmed ---------- */

function solid() {
  const v = [];
  const tri = (a, b, c, n, tone, dim = 0) => { for (const p of [a, b, c]) v.push(...p, ...n, tone, dim); };
  const quad = (a, b, c, d, n, tone, dim) => { tri(a, b, c, n, tone, dim); tri(a, c, d, n, tone, dim); };
  return { v, tri, quad };
}

function ribbon(out, line, width, y, tone, closed) {
  const n = line.length;
  const edge = line.map((p, i) => {
    const a = line[closed ? (i + n - 1) % n : Math.max(i - 1, 0)], b = line[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = typeof width === 'function' ? width(i / n) : width;
    const o = [-(b[1] - a[1]) / l * w, (b[0] - a[0]) / l * w];
    return [[p[0] + o[0], y, p[1] + o[1]], [p[0] - o[0], y, p[1] - o[1]]];
  });
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b] = edge[i], [d, c] = edge[(i + 1) % n];
    out.quad(a, b, c, d, [0, 1, 0], tone);
  }
}

function landGeometry() {
  const out = solid(), ring = EGYPT.map(flat), deep = -0.42;
  for (const [a, b, c] of triangles(ring)) out.tri(...[a, b, c].map((i) => [ring[i][0], 0, ring[i][1]]), [0, 1, 0], T.land);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const n = unit([-(q[1] - p[1]), 0, q[0] - p[0]]);
    out.quad([p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], deep, q[1]], [p[0], deep, p[1]], n, T.land);
  });
  ribbon(out, ring, 0.022, 0.006, T['land-edge'], true);
  ribbon(out, NILE.map(flat), (t) => 0.035 + (t < 0.25 ? 0.05 : 0), 0.008, T.blue);
  for (const b of BRANCHES) ribbon(out, b.map(flat), 0.022, 0.008, T.blue);
  return new Float32Array(out.v);
}

function columnsGeometry(columns) {
  const out = solid();
  for (const c of columns) {
    if (c.now < 0.01) continue;
    const r = REACH * (c.flag ? 1.25 : 1);
    const at = (i, y) => [c.at[0] + Math.sin((i / 6) * TAU) * r, y, c.at[1] + Math.cos((i / 6) * TAU) * r];
    for (let i = 0; i < 6; i++) {
      const mid = ((i + 0.5) / 6) * TAU;
      out.quad(at(i, 0), at(i + 1, 0), at(i + 1, c.now), at(i, c.now), [Math.sin(mid), 0, Math.cos(mid)], c.tone, c.dim);
      out.tri([c.at[0], c.now, c.at[1]], at(i, c.now), at(i + 1, c.now), [0, 1, 0], c.flag ? T.amber : c.tone, c.dim);
    }
  }
  return new Float32Array(out.v);
}

// The flagship badge: an eight-pointed star, the khatam of Egyptian woodwork, cut with a bevel.
const STAR = Array.from({ length: 16 }, (_, i) => { const r = i % 2 ? 0.765 : 1; return [Math.sin((i / 16) * TAU) * r, Math.cos((i / 16) * TAU) * r]; });
function starGeometry(tone) {
  const out = solid();
  const layer = (k, z) => STAR.map(([x, y]) => [x * k, y * k, z]);
  for (const s of [1, -1]) {
    const face = layer(0.68, 0.24 * s), rim = layer(1, 0.08 * s), core = layer(0.3, 0.24 * s);
    for (let i = 0; i < 16; i++) {
      const j = (i + 1) % 16;
      for (const [a, b] of [[face, rim]]) {
        const n = unit(cross(sub(b[i], a[i]), sub(b[j], a[i])));
        const k = Math.sign(n[2] * s) || 1;
        out.quad(a[i], b[i], b[j], a[j], n.map((x) => x * k), tone);
      }
      out.quad(core[i], face[i], face[j], core[j], [0, 0, s], tone);
      out.tri([0, 0, 0.4 * s], core[i], core[j], unit([core[i][0] + core[j][0], core[i][1] + core[j][1], 0.5 * s]), tone);
    }
  }
  const a = layer(1, 0.08), b = layer(1, -0.08);
  for (let i = 0; i < 16; i++) { const j = (i + 1) % 16; out.quad(a[i], a[j], b[j], b[i], unit([a[i][0] + a[j][0], a[i][1] + a[j][1], 0]), tone); }
  return new Float32Array(out.v);
}

/* ---------- the radar sphere: turn = date, height = score ---------- */

const TILT = 0.36;
const latitude = (score) => -0.75 + (score / 10) * 2.02;
const BALL = 0.7; // radius, so the tallest spike still fits
function onBall(az, score, r, yaw) {
  const lat = latitude(score), x = Math.cos(lat) * Math.sin(az + yaw) * r, y = Math.sin(lat) * r, z = Math.cos(lat) * Math.cos(az + yaw) * r;
  return [x * BALL, (y * Math.cos(TILT) - z * Math.sin(TILT)) * BALL, y * Math.sin(TILT) + z * Math.cos(TILT)];
}
const spike = (e) => (e.tier === 'flag' ? 0.34 : e.tier === 'high' ? 0.15 : 0);

const HEAD = '#version 300 es\nprecision highp float;\n';
const QUAD_V = `${HEAD}out vec2 v_at;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v_at = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FIELD_F = `${HEAD}in vec2 v_at; uniform float u_time, u_aspect, u_gain; uniform vec3 u_tone[${TONES.length}]; out vec4 color;
float blob(vec2 p, vec2 c, float r) { float d = length(p - c) / r; return exp(-d * d * 2.2); }
void main() {
  vec2 p = vec2(v_at.x * u_aspect, v_at.y);
  p += 0.09 * vec2(sin(p.y * 3.1 + u_time * 0.21), cos(p.x * 2.3 - u_time * 0.17));
  float a = blob(p, vec2(u_aspect * (0.84 + 0.05 * sin(u_time * 0.13)), 1.02), 0.62);
  float b = blob(p, vec2(u_aspect * 0.10, 0.42 + 0.10 * cos(u_time * 0.11)), 0.66);
  float c = blob(p, vec2(u_aspect * 0.62, -0.14), 0.50);
  vec3 ink = mix(u_tone[${T.bg}], u_tone[${T.blue}], clamp((a * 0.13 + b * 0.045 + c * 0.05) * u_gain, 0.0, 1.0));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  color = vec4(ink + grain / 255.0, 1.0);
}`;

const BALL_F = `${HEAD}in vec2 v_at; uniform vec2 u_size; uniform float u_yaw, u_sweep, u_grow, u_light, u_month[7]; uniform vec3 u_tone[${TONES.length}]; out vec4 color;
const float TAU = 6.2831853;
float turn(float a) { return abs(mod(a + 3.14159265, TAU) - 3.14159265); }
float line(float d, float w, float px) { return 1.0 - smoothstep(w, w + px * 1.4, d); }
vec2 surface(vec3 n, float px, float facing) {
  float c = ${Math.cos(TILT).toFixed(5)}, s = ${Math.sin(TILT).toFixed(5)};
  vec3 q = vec3(n.x, n.y * c + n.z * s, -n.y * s + n.z * c);
  float lat = asin(clamp(q.y, -1.0, 1.0)), az = atan(q.x, q.z + 1e-6) - u_yaw, wide = cos(lat);
  float soft = px / max(facing, 0.22);
  float grid = 0.0;
  for (int i = 0; i < 7; i++) grid = max(grid, line(turn(az - u_month[i]) * wide, soft * 0.25, soft) * 0.5);
  for (int i = 0; i < 5; i++) grid = max(grid, line(abs(lat - (-0.75 + float(i) * 0.505)), soft * 0.25, soft) * 0.34);
  grid = max(grid, line(abs(lat - ${latitude(8.5).toFixed(4)}), soft * 0.6, soft));
  float since = mod(u_sweep - az, TAU);
  float glow = exp(-since * 2.1) * 0.55 + line(min(since, TAU - since) * wide, soft * 0.5, soft) * 0.8;
  return vec2(grid, glow * smoothstep(-1.5, -0.6, lat));
}
void main() {
  vec2 p = (v_at * 2.0 - 1.0) * u_size / min(u_size.x, u_size.y) / ${BALL.toFixed(2)};
  float px = 2.0 / min(u_size.x, u_size.y) / ${BALL.toFixed(2)};
  float r = length(p);
  vec3 blue = u_tone[${T.blue}], edge = u_tone[${T.edge}];
  float halo = exp(-max(r - 1.0, 0.0) * 7.5) * step(1.0, r) * mix(0.30, 0.16, u_light) * smoothstep(1.42, 1.15, r);
  vec4 ink = vec4(blue * halo, halo);
  float disc = 1.0 - smoothstep(1.0 - px, 1.0 + px, r);
  if (disc > 0.0) {
    float z = sqrt(max(1.0 - r * r, 0.0));
    vec2 front = surface(vec3(p, z), px, z), back = surface(vec3(p, -z), px, z);
    float rim = pow(1.0 - z, 3.0);
    float light = max(dot(normalize(vec3(-0.45, 0.75, 0.55)), vec3(p, z)), 0.0);
    vec3 body = mix(u_tone[${T.bg}], blue, mix(0.10 + light * 0.20, 0.10 + light * 0.06, u_light));
    float fill = mix(0.86, 0.72, u_light);
    vec3 c = body * fill + blue * (back.x * 0.16 + back.y * 0.14) + mix(edge, blue, 0.5) * front.x * mix(0.62, 0.45, u_light) + blue * (front.y * 0.6 + rim * 0.85);
    float shine = pow(max(dot(normalize(vec3(-0.35, 0.62, 0.9)), vec3(p, z)), 0.0), 42.0) * 0.28;
    vec3 solidInk = mix(c + shine, mix(body, blue, clamp(front.x * 0.55 + back.x * 0.15 + front.y * 0.55 + rim * 0.75, 0.0, 1.0)) * fill + shine * (1.0 - fill), u_light);
    float a = clamp(fill + rim * 0.3 + front.x * 0.3 + front.y * 0.3, 0.0, 1.0);
    ink = mix(ink, vec4(min(solidInk, vec3(a)), a), disc);
  }
  color = ink * u_grow;
}`;

const PLACE = `uniform vec2 u_size; uniform float u_yaw, u_grow; uniform vec3 u_tone[${TONES.length}];
vec3 onBall(float az, float score, float r) {
  float lat = -0.75 + score * 0.202, a = az + u_yaw;
  vec3 p = vec3(cos(lat) * sin(a), sin(lat), cos(lat) * cos(a)) * r;
  return vec3(p.x, p.y * ${Math.cos(TILT).toFixed(5)} - p.z * ${Math.sin(TILT).toFixed(5)}, p.y * ${Math.sin(TILT).toFixed(5)} + p.z * ${Math.cos(TILT).toFixed(5)});
}
float seen(vec3 p) { return p.z > 0.0 || length(p.xy) > 1.0 ? mix(0.75, 1.0, clamp(p.z, 0.0, 1.0)) : 0.16; }`;

const DOT_V = `${HEAD}${PLACE}
uniform float u_sweep, u_px; in vec4 a_dot; in float a_size; in float a_on; out vec4 v_color; out float v_hot;
void main() {
  float up = smoothstep(0.0, 1.0, clamp(u_grow * 2.2 - a_dot.x / 6.2832, 0.0, 1.0));
  vec3 p = onBall(a_dot.x, a_dot.y, 1.0 + a_dot.z * up * a_on);
  gl_Position = vec4(p.xy * ${BALL.toFixed(2)} * min(u_size.x, u_size.y) / u_size, 0.0, 1.0);
  v_hot = exp(-mod(u_sweep - a_dot.x, 6.2832) * 1.8) * a_on;
  v_color = vec4(u_tone[int(a_dot.w)], up * seen(p) * mix(0.10, 1.0, a_on));
  gl_PointSize = a_size * u_px * (1.0 + v_hot * 0.5);
}`;
const DOT_F = `${HEAD}in vec4 v_color; in float v_hot; out vec4 color;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = clamp(1.0 - smoothstep(0.40, 0.52, d) + pow(max(1.0 - d, 0.0), 2.0) * (0.3 + v_hot), 0.0, 1.0) * v_color.a;
  color = vec4(mix(v_color.rgb, vec3(1.0), v_hot * 0.35) * a, a);
}`;

const SPIKE_V = `${HEAD}${PLACE}
uniform float u_px; in vec4 a_dot; in vec2 a_end; in float a_on; out vec4 v_color;
void main() {
  float up = smoothstep(0.0, 1.0, clamp(u_grow * 2.2 - a_dot.x / 6.2832, 0.0, 1.0)) * a_on;
  vec3 foot = onBall(a_dot.x, a_dot.y, 1.0), tip = onBall(a_dot.x, a_dot.y, 1.0 + a_dot.z * up);
  float scale = ${BALL.toFixed(2)} * min(u_size.x, u_size.y);
  vec2 way = tip.xy - foot.xy; way = length(way) > 1e-4 ? normalize(way) : vec2(0.0, 1.0);
  vec2 at = mix(foot.xy, tip.xy, a_end.x) * scale + vec2(-way.y, way.x) * a_end.y * u_px * 1.1;
  gl_Position = vec4(at / u_size, 0.0, 1.0);
  v_color = vec4(u_tone[int(a_dot.w)], seen(mix(foot, tip, 0.5)) * mix(0.15, 1.0, a_end.x) * up);
}`;
const SPIKE_F = `${HEAD}in vec4 v_color; out vec4 color; void main() { color = vec4(v_color.rgb * v_color.a, v_color.a); }`;

const SOLID_V = `${HEAD}uniform mat4 u_view; uniform float u_spin; uniform vec3 u_tone[${TONES.length}];
in vec3 a_at; in vec3 a_normal; in vec2 a_ink; out vec3 v_color; out vec3 v_normal; out vec3 v_at; out float v_dim; flat out int v_tone;
void main() {
  float c = cos(u_spin), s = sin(u_spin);
  mat3 m = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  v_at = m * a_at; v_normal = m * a_normal; v_tone = int(a_ink.x); v_color = u_tone[v_tone]; v_dim = a_ink.y;
  gl_Position = u_view * vec4(v_at, 1.0);
}`;
const SOLID_F = `${HEAD}uniform vec3 u_eye; uniform float u_metal, u_light; uniform vec3 u_tone[${TONES.length}];
in vec3 v_color; in vec3 v_normal; in vec3 v_at; in float v_dim; flat in int v_tone; out vec4 color;
void main() {
  vec3 n = normalize(v_normal), eye = normalize(u_eye - v_at), sun = normalize(vec3(-0.5, 0.85, 0.55));
  float lit = max(dot(n, sun), 0.0), shine = pow(max(dot(reflect(-sun, n), eye), 0.0), mix(18.0, 26.0, u_metal));
  vec3 c = v_color * mix(0.42, 0.56, u_metal) + v_color * (lit + 0.45 * u_metal * max(dot(n, vec3(0.75, -0.1, 0.65)), 0.0)) * 0.72;
  if (v_tone == ${T.land}) {
    c = v_color * (0.55 + lit * 0.5);
    if (n.y > 0.5) { vec2 g = abs(fract(v_at.xz * 1.0 + 0.5) - 0.5); vec2 w = fwidth(v_at.xz); float l = 1.0 - min(smoothstep(0.0, w.x * 1.5, g.x), smoothstep(0.0, w.y * 1.5, g.y)); c = mix(c, u_tone[${T['land-edge']}], l * 0.14); }
    else c = mix(c, u_tone[${T.blue}], 0.10 * smoothstep(-0.42, 0.0, v_at.y));
  } else if (v_tone == ${T['land-edge']} || v_tone == ${T.blue}) c = v_color;
  c += mix(0.12, 0.85, u_metal) * shine * mix(vec3(1.0), v_color, 0.35);
  c = mix(c, u_tone[${T.land}], v_dim);
  color = vec4(min(c, vec3(1.0)), 1.0);
}`;

/* ---------- WebGL ---------- */

async function painter(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const link = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const at = {};
    return { p, u: (name) => (name in at ? at[name] : (at[name] = gl.getUniformLocation(p, name))) };
  };
  const programs = { field: link(QUAD_V, FIELD_F), ball: link(QUAD_V, BALL_F), dot: link(DOT_V, DOT_F), spike: link(SPIKE_V, SPIKE_F), solid: link(SOLID_V, SOLID_F) };
  // Asking for a result makes the page wait for the compiler, so let the driver finish in its own thread first.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const all = Object.values(programs);
  if (parallel) for (let i = 0; i < 200 && !all.every(({ p }) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR)); i++) await new Promise((done) => setTimeout(done, 25));
  for (const { p } of all) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('scene shader: ' + gl.getProgramInfoLog(p));
  const empty = gl.createVertexArray();

  function mesh(prog, layouts) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffers = layouts.map(([attributes, stride, each]) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      for (const [name, size, offset] of attributes) {
        const at = gl.getAttribLocation(prog.p, name);
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4);
        if (each) gl.vertexAttribDivisor(at, 1);
      }
      return buffer;
    });
    return {
      vao, count: 0,
      fill(i, data) { gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); },
      free() { for (const b of buffers) gl.deleteBuffer(b); gl.deleteVertexArray(vao); },
    };
  }
  const solidLayout = [[['a_at', 3, 0], ['a_normal', 3, 3], ['a_ink', 2, 6]], 8];
  const solidMesh = (data) => { const m = mesh(programs.solid, [solidLayout]); m.fill(0, data); m.count = data.length / 8; return m; };
  const land = solidMesh(landGeometry()), star = solidMesh(starGeometry(T.amber)), darkStar = solidMesh(starGeometry(T.bg));
  const corner = new Float32Array([0, -1, 1, -1, 0, 1, 0, 1, 1, -1, 1, 1]);
  const size = [0, 0];

  return {
    gl,
    size,
    tones(rgb, light) {
      for (const k of Object.values(programs)) { gl.useProgram(k.p); gl.uniform3fv(k.u('u_tone'), rgb); gl.uniform1f(k.u('u_light'), light); }
      gl.useProgram(programs.field.p);
      gl.uniform1f(programs.field.u('u_gain'), light ? 0.62 : rgb[2] === 0 ? 0.62 : 1);
    },
    begin(w, h) {
      if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
      size[0] = w; size[1] = h;
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    },
    field(time) {
      const k = programs.field;
      gl.useProgram(k.p); gl.bindVertexArray(empty);
      gl.uniform1f(k.u('u_time'), time); gl.uniform1f(k.u('u_aspect'), size[0] / size[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    ballMeshes(points) {
      const rows = (list) => new Float32Array(list.flatMap((e) => [e.az, e.score, spike(e), e.tier === 'flag' ? T.amber : T[e.zone]]));
      const tall = points.map((e, i) => [e, i]).filter(([e]) => spike(e));
      const dots = mesh(programs.dot, [[[['a_dot', 4, 0]], 4], [[['a_size', 1, 0]], 1], [[['a_on', 1, 0]], 1]]);
      dots.fill(0, rows(points)); dots.fill(1, new Float32Array(points.map((e) => e.size))); dots.count = points.length;
      const spikes = mesh(programs.spike, [[[['a_dot', 4, 0]], 4, 1], [[['a_end', 2, 0]], 2], [[['a_on', 1, 0]], 1, 1]]);
      spikes.fill(0, rows(tall.map(([e]) => e))); spikes.fill(1, corner); spikes.count = tall.length;
      return { on(values) { dots.fill(2, values); spikes.fill(2, new Float32Array(tall.map(([, i]) => values[i]))); }, dots, spikes, free() { dots.free(); spikes.free(); } };
    },
    ball(meshes, s, dpr) {
      for (const [k, m, mode] of [['ball'], ['spike', meshes.spikes], ['dot', meshes.dots]]) {
        const g = programs[k];
        gl.useProgram(g.p); gl.bindVertexArray(m ? m.vao : empty);
        gl.uniform2f(g.u('u_size'), size[0], size[1]); gl.uniform1f(g.u('u_yaw'), s.yaw); gl.uniform1f(g.u('u_grow'), s.grow);
        if (k !== 'spike') gl.uniform1f(g.u('u_sweep'), s.sweep);
        if (k === 'ball') { gl.uniform1fv(g.u('u_month'), s.months); gl.drawArrays(gl.TRIANGLES, 0, 3); continue; }
        gl.uniform1f(g.u('u_px'), dpr * Math.min(Math.max(Math.min(size[0], size[1]) / dpr / 250, 0.6), 1.25));
        if (k === 'dot' && m.count) gl.drawArrays(gl.POINTS, 0, m.count);
        if (k === 'spike' && m.count) gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, m.count);
      }
    },
    columns() { const m = mesh(programs.solid, [solidLayout]); return { m, fill(list) { const d = columnsGeometry(list); m.fill(0, d); m.count = d.length / 8; }, free: m.free }; },
    solids(view, eye, spin, metal, list) {
      const k = programs.solid;
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(k.p);
      gl.uniformMatrix4fv(k.u('u_view'), false, view); gl.uniform3fv(k.u('u_eye'), eye); gl.uniform1f(k.u('u_spin'), spin); gl.uniform1f(k.u('u_metal'), metal);
      for (const m of list) if (m.count) { gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count); }
    },
    land, star, darkStar,
  };
}

/* ---------- the objects ---------- */

const KINDS = {
  field: () => ({
    every: 66,
    step: (s, dt) => { s.time = (s.time || 0) + dt; return true; },
    still: (s) => { s.time = 8; },
    draw: (p, s) => p.field(s.time || 0),
    sketch: (c) => c.clearRect(0, 0, c.canvas.width, c.canvas.height), // the page already has a CSS gradient underneath
  }),

  ball: (data, view) => {
    const points = data.points || [];
    const on = new Float32Array(points.length).fill(1);
    let meshes;
    Object.assign(view.state, { yaw: data.yaw ?? 0.5, sweep: 0, grow: 0, months: new Float32Array(7).map((_, i) => data.months?.[i] ?? (i / 7) * TAU), wanted: on.slice(), facing: data.facing ?? null, paused: false });
    return {
      free: () => meshes?.free(),
      step(s, dt) {
        s.grow = Math.min(s.grow + dt / 1.3, 1);
        if (!s.paused) s.sweep = (s.sweep + dt * 1.05) % TAU;
        let moving = false;
        if (s.held) moving = true;
        else if (s.facing !== null) { const turn = shortTurn(-s.facing - s.yaw); s.yaw += turn * Math.min(dt * 5, 1); moving = Math.abs(turn) > 0.003; } else if (!s.paused) s.yaw = (s.yaw + dt * 0.14) % TAU;
        for (let i = 0; i < on.length; i++) { const gap = s.wanted[i] - on[i]; if (Math.abs(gap) > 0.004) { on[i] += gap * Math.min(dt * 9, 1); moving = s.fresh = true; } }
        return !s.paused || moving || s.grow < 1;
      },
      still(s) { s.grow = 1; s.sweep = 1.1; if (s.facing !== null) s.yaw = -s.facing; on.set(s.wanted); s.fresh = true; },
      draw(p, s, dpr) {
        if (!meshes) { meshes = p.ballMeshes(points); s.fresh = true; }
        if (s.fresh) { meshes.on(on); s.fresh = false; }
        p.ball(meshes, s, dpr);
      },
      sketch(c, s, ink, w, h) {
        const k = Math.min(w, h) / 2;
        const spot = (az, score, r = 1) => { const [x, y, z] = onBall(az, score, r, s.yaw); return [w / 2 + x * k, h / 2 - y * k, z]; };
        c.strokeStyle = ink('edge'); c.globalAlpha = 0.7; c.lineWidth = 1;
        c.beginPath(); c.arc(w / 2, h / 2, k * BALL, 0, TAU); c.stroke();
        c.globalAlpha = 0.35;
        for (const score of [2.5, 5, 7.5]) { c.beginPath(); for (let i = 0; i <= 60; i++) c.lineTo(...spot((i / 60) * TAU, score).slice(0, 2)); c.stroke(); }
        for (const m of s.months) { c.beginPath(); for (let i = 0; i <= 20; i++) c.lineTo(...spot(m, i / 2).slice(0, 2)); c.stroke(); }
        points.forEach((e, i) => {
          const [x, y, z] = spot(e.az, e.score), tone = ink(e.tier === 'flag' ? 'amber' : e.zone);
          c.globalAlpha = (z > 0 ? 1 : 0.2) * (s.wanted[i] ? 1 : 0.12); c.fillStyle = c.strokeStyle = tone;
          if (spike(e)) { c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(...spot(e.az, e.score, 1 + spike(e)).slice(0, 2)); c.stroke(); }
          c.beginPath(); c.arc(x, y, e.size / 5, 0, TAU); c.fill();
        });
        c.globalAlpha = 1;
      },
    };
  },

  map: (data, view) => {
    const columns = Object.entries(PLACES).map(([name, at]) => ({ name, at: flat(at), now: 0, goal: 0, tone: T.none, dim: 0 }));
    const cam = { x: 0, z: 0, far: 1, yaw: data.quiet ? 0 : -0.3 };
    let mesh, dirty = true;
    const s = view.state;
    const close = data.close ?? 0.34;
    const aim = () => {
      const p = s.focus && PLACES[s.focus];
      if (p) return [...flat(p), data.near ?? 0.42];
      return s.delta ? [...flat([30.75, 30.55]), close] : [data.dx ?? 0, data.dz ?? 0, 1];
    };
    const set = (counts) => {
      const tallest = Math.max(1, ...Object.values(counts).map((c) => c.n));
      for (const c of columns) {
        const row = counts[c.name];
        c.goal = row ? columnHeight(row.n * Math.min(1, 60 / tallest)) : 0;
        if (row) { c.tone = T[row.zone]; c.flag = row.flag; c.dim = row.dim ? 0.72 : 0; }
      }
      dirty = true;
    };
    view.api.counts = (c) => { set(c); view.wake(); };
    view.api.focus = (name, delta) => { s.focus = name; s.delta = delta; view.wake(); };
    set(data.counts); s.focus = data.focus; s.delta = data.delta;
    // How far back the whole country has to stand to fit this canvas, and where its middle then falls.
    let fitted = {};
    const fit = (aspect) => {
      if (fitted.aspect === aspect) return fitted;
      let distance = 12, z = 0;
      for (; distance < 60; distance += 0.5) {
        const box = (at) => { const m = camera([0, 0.2, at], distance, 0, 0.86, aspect); const p = EGYPT.map(([lon, lat]) => { const [x, y] = flat([lon, lat]); return project(m, [x, 0, y]); }); return [Math.max(...p.map((q) => Math.abs(q[0]))), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))]; };
        z = 0;
        for (let i = 0; i < 6; i++) { const [, low, high] = box(z); z -= ((low + high) / 2 + 0.1) * distance * 0.26; }
        const [wide, low, high] = box(z);
        if (wide < 0.95 && low > -0.95 && high < 0.74) break;
      }
      return (fitted = { aspect, distance, z });
    };
    const matrix = (w, h) => {
      const aspect = w / h, whole = data.quiet ? { distance: 20.5 * Math.max(1, 1.16 / aspect), z: 0 } : fit(aspect), lift = towards(0.86, 1.02, 1 - Math.min(cam.far, 1));
      const distance = whole.distance * cam.far * (1 + Math.abs(cam.yaw) * 0.5);
      const at = [cam.x, 0.2, cam.z + whole.z * Math.max(0, (cam.far - close) / (1 - close))];
      return { m: camera(at, distance, cam.yaw, lift, aspect), eye: at.map((t, i) => t + [Math.sin(cam.yaw) * Math.cos(lift), Math.sin(lift), Math.cos(cam.yaw) * Math.cos(lift)][i] * distance) };
    };
    const jump = () => { [cam.x, cam.z, cam.far] = aim(); cam.yaw = 0; };
    if (data.quiet) { [cam.x, cam.z, cam.far] = aim(); cam.far *= 1.7; }
    const report = (w, h, dpr) => {
      if (!data.onPlace) return;
      const { m } = matrix(w, h);
      data.onPlace(columns.filter((c) => c.goal).map((c) => { const [x, y, d] = project(m, [c.at[0], c.now, c.at[1]]); return { name: c.name, x: ((x + 1) / 2) * w / dpr, y: ((1 - y) / 2) * h / dpr, d }; }));
    };
    return {
      free: () => mesh?.free(),
      step(_, dt) {
        const [x, z, far] = aim(), k = Math.min(dt * 4.2, 1);
        const left = Math.abs(x - cam.x) + Math.abs(z - cam.z) + Math.abs(far - cam.far) * 4 + Math.abs(cam.yaw);
        cam.x = towards(cam.x, x, k); cam.z = towards(cam.z, z, k); cam.far = towards(cam.far, far, k); cam.yaw = towards(cam.yaw, 0, k * 0.8);
        let grows = false;
        for (const c of columns) if (Math.abs(c.goal - c.now) > 0.003) { c.now = towards(c.now, c.goal, Math.min(dt * 5, 1)); grows = dirty = true; }
        return left > 0.004 || grows;
      },
      still() { jump(); for (const c of columns) c.now = c.goal; dirty = true; },
      draw(p, _, dpr, w, h) {
        mesh ||= p.columns();
        if (dirty) { mesh.fill(columns); dirty = false; }
        const { m, eye } = matrix(w, h);
        p.solids(m, eye, 0, 0, [p.land, mesh.m]);
        report(w, h, dpr);
      },
      sketch(c, _, ink, w, h, dpr) {
        const { m } = matrix(w, h);
        const spot = (x, y, z) => { const q = project(m, [x, y, z]); return [((q[0] + 1) / 2) * w, ((1 - q[1]) / 2) * h]; };
        const path = (list, y) => { c.beginPath(); for (const p of list) { const [x, z] = flat(p); c.lineTo(...spot(x, y, z)); } };
        path(EGYPT, -0.42); c.closePath(); c.fillStyle = ink('line'); c.fill();
        path(EGYPT, 0); c.closePath(); c.fillStyle = ink('land'); c.fill(); c.strokeStyle = ink('land-edge'); c.lineWidth = dpr; c.stroke();
        c.strokeStyle = ink('blue'); c.lineWidth = 2 * dpr;
        for (const line of [NILE, ...BRANCHES]) { path(line, 0); c.stroke(); }
        for (const k of [...columns].sort((a, b) => a.at[1] - b.at[1])) {
          if (!k.goal) continue;
          const [l, foot] = spot(k.at[0] - REACH, 0, k.at[1]), [r] = spot(k.at[0] + REACH, 0, k.at[1]), [, top] = spot(k.at[0], k.goal, k.at[1]);
          c.globalAlpha = k.dim ? 0.3 : 1;
          c.fillStyle = ink(TONES[k.tone].replace(/^--(z-)?/, '')); c.fillRect(l, top, r - l, foot - top);
          if (k.flag) { c.fillStyle = ink('amber'); c.fillRect(l, top - 3 * dpr, r - l, 3 * dpr); }
        }
        c.globalAlpha = 1;
        report(w, h, dpr);
      },
    };
  },

  badge: (data) => ({
    every: 33,
    step: (s, dt) => { s.t = (s.t || 0) + dt; s.spin = Math.sin(s.t * 0.9) * 0.75; return true; },
    still: (s) => { s.spin = 0.45; },
    draw(p, s, dpr, w, h) { const m = camera([0, 0, 0], 4.6, 0, 0.12, w / h); p.solids(m, [0, 0.55, 4.6], s.spin || 0, 1, [data.dark ? p.darkStar : p.star]); },
    sketch(c, s, ink, w, h) {
      c.fillStyle = ink(data.dark ? 'bg' : 'amber'); c.beginPath();
      for (const [x, y] of STAR) c.lineTo(w / 2 + x * w * 0.4, h / 2 - y * h * 0.4);
      c.fill();
    },
  }),
};

/**
 * flatOnly: draw without WebGL. calm: one finished frame, no movement.
 * onFlat(reason) fires once if the device turns out too slow or loses the context; everything then redraws flat.
 */
export async function mountStage({ flatOnly, calm, onFlat }) {
  let gl = null;
  const sheet = document.createElement('canvas');
  if (!flatOnly) { try { gl = await painter(sheet); } catch (e) { console.warn(e.message); } }
  const views = new Set();
  const stats = { frames: 0, cost: 0, get mode() { return gl ? 'webgl' : 'flat'; } };
  let raf = 0, last = 0, scrolledAt = -1e9, css = {}, gaps = [];

  function readTones() {
    const style = getComputedStyle(document.documentElement);
    css = {};
    const rgb = TONES.flatMap((name) => {
      let hex = style.getPropertyValue(name).trim();
      css[name.replace(/^--(z-)?/, '')] = hex;
      hex = hex.slice(1);
      if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
      return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    });
    gl?.tones(rgb, rgb[0] > 0.5 ? 1 : 0);
  }

  function measure(v) {
    const dpr = Math.min(devicePixelRatio || 1, innerWidth < 768 ? 1.5 : 1.75);
    const box = [v.canvas.clientWidth, v.canvas.clientHeight];
    if (!box[0] || !box[1]) return false;
    const k = v.kind === 'field' ? 176 / box[0] : dpr;
    const w = Math.round(box[0] * k), h = Math.round(box[1] * k);
    v.dpr = k;
    if (v.canvas.width !== w || v.canvas.height !== h) { v.canvas.width = w; v.canvas.height = h; }
    return true;
  }

  function paint(v) {
    const { width: w, height: h } = v.canvas;
    if (!w || !h) return;
    if (gl) {
      gl.begin(w, h);
      v.scene.draw(gl, v.state, v.dpr, w, h);
      v.ctx.globalCompositeOperation = 'copy';
      v.ctx.drawImage(sheet, 0, sheet.height - h, w, h, 0, 0, w, h);
      v.ctx.globalCompositeOperation = 'source-over';
    } else {
      v.ctx.clearRect(0, 0, w, h);
      v.scene.sketch(v.ctx, v.state, (name) => css[name], w, h, v.dpr);
    }
  }

  // Still pictures are for calm mode, and for devices that only get the flat drawing.
  const still = () => calm || !gl;
  function settle(v) { if (measure(v)) { v.scene.still(v.state); paint(v); } }

  function tick(now) {
    raf = 0;
    if (document.hidden) return;
    const dialog = document.querySelector('dialog[open]');
    if (now - scrolledAt < 130 || now - last < FRAME - 3) { wake(); return; }
    const gap = now - last;
    last = now;
    const began = performance.now();
    let again = false, drew = false;
    for (const v of views) {
      if (!v.canvas.isConnected) { drop(v); continue; }
      if (!v.seen || v.asleep || (dialog && !dialog.contains(v.canvas))) continue;
      if (now - v.at < (v.scene.every || 0) - 4) { again = true; continue; }
      const dt = Math.min(now - v.at, 50) / 1000;
      v.at = now;
      if (v.scene.step(v.state, dt)) again = true; else v.asleep = true;
      paint(v);
      drew = true;
    }
    if (drew) { stats.frames++; stats.cost += performance.now() - began; }
    // Steady slow frames mean this device cannot afford 3D, so it gets the flat drawing.
    if (gap < 250 && again) gaps.push(gap);
    if (gaps.length === 90) { if (gaps.sort((a, b) => a - b)[45] > 30) { goFlat('slow'); return; } gaps = []; }
    if (again) wake();
  }
  const wake = () => { if (!raf && !still()) raf = requestAnimationFrame(tick); };

  function goFlat(reason) {
    if (!gl) return;
    const context = gl.gl;
    gl = null;
    cancelAnimationFrame(raf); raf = 0;
    context.getExtension('WEBGL_lose_context')?.loseContext();
    for (const v of views) settle(v);
    onFlat?.(reason);
  }

  const watch = new IntersectionObserver((rows) => { for (const r of rows) { const v = r.target.view; if (v) { v.seen = r.isIntersecting; if (v.seen) { v.at = performance.now(); v.asleep = false; } } } wake(); });
  const sized = new ResizeObserver((rows) => { for (const r of rows) { const v = r.target.view; if (!v || !measure(v)) continue; if (still()) settle(v); else { paint(v); v.asleep = false; } } wake(); });
  function drop(v) { views.delete(v); watch.unobserve(v.canvas); sized.unobserve(v.canvas); if (gl) v.scene.free?.(); delete v.canvas.view; }

  addEventListener('scroll', () => { scrolledAt = performance.now(); }, { passive: true });
  document.addEventListener('visibilitychange', wake);
  sheet.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); goFlat('lost'); });
  new MutationObserver(() => { readTones(); for (const v of views) { if (still()) settle(v); else paint(v); } }).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  readTones();

  return {
    stats,
    goFlat,
    setCalm(on) { calm = on; for (const v of views) v.wake(); },
    add(canvas, kind, data = {}) {
      const v = { canvas, kind, ctx: canvas.getContext('2d'), state: {}, api: {}, seen: false, asleep: false, at: performance.now(), dpr: 1 };
      v.wake = () => { v.asleep = false; if (still()) settle(v); else wake(); };
      v.scene = KINDS[kind](data, v);
      canvas.view = v;
      views.add(v);
      watch.observe(canvas);
      sized.observe(canvas);
      if (still()) setTimeout(() => { for (const x of views) if (!x.canvas.isConnected) drop(x); }, 1000);
      return Object.assign(v.api, {
        show(keep) { keep.forEach((k, i) => { v.state.wanted[i] = k ? 1 : 0; }); v.wake(); },
        face(az) { v.state.facing = az; v.wake(); },
        pause(on) { v.state.paused = on; v.wake(); },
        drag(by) { v.state.held = by !== null; if (by) v.state.yaw += by; v.wake(); },
        remove() { drop(v); },
      });
    },
  };
}
