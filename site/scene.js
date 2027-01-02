// Every moving picture on the page is made of one mark: a tick, a short line in 3D. One hidden WebGL2 context draws
// them all in a single call per picture and copies the result into an ordinary 2D canvas, so pictures scroll with the
// page and work inside dialogs. Without WebGL the same ticks are stroked on that canvas once, so the layout never changes.

const TAU = Math.PI * 2;
const FRAME = 1000 / 62;
const TONES = ['--bg', '--tick', '--coast', '--blue', '--blue-ink', '--amber', '--ink', '--soft', '--z-cairo', '--z-giza', '--z-north', '--z-delta', '--z-south', '--z-none', '--mid'];
const T = Object.fromEntries(TONES.map((name, i) => [name.replace(/^--(z-)?/, ''), i]));
const TIER = { flag: T.amber, high: T.blue, medium: T.mid, low: T.none };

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

/* ---------- small maths ---------- */

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const towards = (from, to, k) => from + (to - from) * k;
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const LENS = 1 / Math.tan(0.26);

// `shift` moves the finished picture, so the dial can stand beside the text on a wide canvas.
function camera(target, distance, yaw, lift, aspect, shift = [0, 0]) {
  const out = [Math.sin(yaw) * Math.cos(lift), Math.sin(lift), Math.cos(yaw) * Math.cos(lift)];
  const eye = target.map((t, i) => t + out[i] * distance);
  const right = unit(cross([0, 1, 0], out)), up = cross(out, right);
  const near = 0.1, far = 120, a = (far + near) / (near - far), b = (2 * far * near) / (near - far);
  const row = (v, k) => [v[0] * k, v[1] * k, v[2] * k, -dot(v, eye) * k];
  const x = row(right, LENS / aspect), y = row(up, LENS), z = row(out, 1);
  const m = [];
  for (let i = 0; i < 4; i++) m.push(x[i] - z[i] * shift[0], y[i] - z[i] * shift[1], z[i] * a + (i === 3 ? b : 0), -z[i]);
  // Where a point of the canvas, in -1 to 1, meets the ground.
  const ground = (nx, ny) => {
    const way = out.map((o, i) => -o + right[i] * (nx - shift[0]) * aspect / LENS + up[i] * (ny - shift[1]) / LENS);
    const k = -eye[1] / way[1];
    return k > 0 ? [eye[0] + way[0] * k, eye[2] + way[2] * k] : null;
  };
  return { m, ground };
}
const project = (m, p) => {
  const at = (r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
  const w = at(3);
  return [at(0) / w, at(1) / w, w];
};
const onCanvas = (m, p, w, h) => { const [x, y, d] = project(m, p); return [((x + 1) / 2) * w, ((1 - y) / 2) * h, d]; };

/* ---------- a list of ticks: foot, way to the tip, tone, strength, width, and when the sweep reaches it ---------- */

// Phase 0 to 1 is a place on the dial. Below zero is a distance from its centre, for the wave that runs outward.
const STILL = 9;
function tickList() {
  const rows = [], who = [];
  return {
    rows, who,
    add(at, way, tone, alpha, width = 1.2, phase = STILL, owner = -1) { rows.push(...at, ...way, tone, alpha, width, phase); who.push(owner); },
    get count() { return who.length; },
  };
}

const inside = (ring, x, y) => ring.reduce((odd, [ax, ay], i) => {
  const [bx, by] = ring[(i + 1) % ring.length];
  return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
}, false);
const COAST = EGYPT.map(flat);

// Egypt itself: a lattice of short ticks inside the border, the border and the Nile.
function addEgypt(list, k, step, strength = 1) {
  for (let z = -5; z < 5; z += step) for (let x = -5; x < 6; x += step) {
    if (inside(COAST, x, z)) list.add([x * k, 0, z * k], [0, 0, -step * 0.36 * k], T.tick, 0.95 * strength, 1.1);
  }
  const chain = (line, tone, alpha, width, closed) => line.forEach((p, i) => {
    const q = line[i + 1] || (closed && line[0]);
    if (q) list.add([p[0] * k, 0.002, p[1] * k], [(q[0] - p[0]) * k, 0, (q[1] - p[1]) * k], tone, alpha, width);
  });
  chain(COAST, T.coast, 0.9 * strength, 1.3, true);
  for (const line of [NILE, ...BRANCHES]) chain(line.map(flat), T.blue, strength, 2);
}

/* ---------- shaders ---------- */

const HEAD = '#version 300 es\nprecision highp float;\n';
const QUAD_V = `${HEAD}out vec2 v_at;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v_at = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const MESH_F = `${HEAD}in vec2 v_at; uniform float u_time, u_aspect, u_gain; uniform vec3 u_tone[${TONES.length}]; out vec4 color;
float blob(vec2 p, vec2 c, float r) { float d = length(p - c) / r; return exp(-d * d * 2.2); }
void main() {
  vec2 p = vec2(v_at.x * u_aspect, v_at.y);
  p += 0.10 * vec2(sin(p.y * 2.7 + u_time * 0.21), cos(p.x * 2.1 - u_time * 0.17));
  float a = blob(p, vec2(u_aspect * (0.78 + 0.06 * sin(u_time * 0.13)), 0.86), 0.58);
  float b = blob(p, vec2(u_aspect * 0.04, 0.10 + 0.10 * cos(u_time * 0.11)), 0.60);
  float c = blob(p, vec2(u_aspect * (0.52 + 0.05 * cos(u_time * 0.09)), -0.10), 0.46);
  vec3 ink = mix(u_tone[${T.bg}], u_tone[${T.blue}], clamp((a * 0.12 + b * 0.05 + c * 0.04) * u_gain, 0.0, 1.0));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  color = vec4(ink + grain / 255.0, 1.0);
}`;

const TICK_V = `${HEAD}uniform mat4 u_view; uniform vec2 u_size, u_quiet; uniform float u_px, u_grow, u_sweep, u_wave; uniform vec3 u_tone[${TONES.length}];
in vec2 a_end; in vec3 a_at, a_way; in vec4 a_ink; in float a_on; out vec4 v_color;
void main() {
  float phase = a_ink.w, up = 1.0, hot = 0.0;
  if (phase < 0.0) {
    float d = (-phase - u_wave) * 1.9;
    hot = exp(-d * d) * 0.85;
    up = smoothstep(0.0, 1.0, clamp(u_grow * 2.4 + phase * 0.16, 0.0, 1.0));
  } else if (phase < 2.0) {
    float since = u_sweep - phase;
    hot = since > 0.0 ? exp(-since * 11.0) : 0.0;
    up = smoothstep(0.0, 1.0, clamp(u_grow * 2.4 - phase * 1.4, 0.0, 1.0));
  }
  hot *= a_on;
  vec4 foot = u_view * vec4(a_at, 1.0), tip = u_view * vec4(a_at + a_way * up * (1.0 + hot * 0.5) * mix(0.35, 1.0, a_on), 1.0);
  if (foot.w < 0.2 || tip.w < 0.2) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); v_color = vec4(0.0); return; }
  vec2 a = foot.xy / foot.w, b = tip.xy / tip.w, way = (b - a) * u_size;
  way = length(way) > 1e-3 ? normalize(way) : vec2(0.0, 1.0);
  float wide = a_ink.z * u_px * (1.0 + hot * 0.7);
  vec2 at = mix(a, b, a_end.x) + vec2(-way.y, way.x) * a_end.y * wide / u_size;
  gl_Position = vec4(at, 0.0, 1.0);
  float hush = u_quiet.y > u_quiet.x ? (phase < 0.0 ? smoothstep(u_quiet.x + 0.42, u_quiet.y + 0.22, a.x) * smoothstep(1.0, 0.86, a.y) * smoothstep(-1.0, -0.8, a.y) : smoothstep(u_quiet.x, u_quiet.y, a.x)) : 1.0;
  float alpha = clamp(a_ink.y * (1.0 + hot * 1.6), 0.0, 1.0) * up * mix(0.10, 1.0, a_on) * mix(phase < 0.0 ? 0.0 : 0.16, 1.0, hush);
  v_color = vec4(mix(u_tone[int(a_ink.x)], u_tone[${T.ink}], hot * 0.45) * alpha, alpha);
}`;
const TICK_F = `${HEAD}in vec4 v_color; out vec4 color; void main() { color = v_color; }`;

/* ---------- WebGL ---------- */

async function painter(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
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
  const mesh = link(QUAD_V, MESH_F), tick = link(TICK_V, TICK_F);
  // Asking for a result makes the page wait for the compiler, so let the driver finish in its own thread first.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  if (parallel) for (let i = 0; i < 200 && ![mesh, tick].every(({ p }) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR)); i++) await new Promise((done) => setTimeout(done, 25));
  for (const { p } of [mesh, tick]) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('scene shader: ' + gl.getProgramInfoLog(p));
  const empty = gl.createVertexArray();
  const corner = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corner);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const size = [0, 0];

  return {
    gl,
    tones(rgb, light) {
      for (const k of [mesh, tick]) { gl.useProgram(k.p); gl.uniform3fv(k.u('u_tone'), rgb); }
      gl.useProgram(mesh.p);
      gl.uniform1f(mesh.u('u_gain'), light ? 0.5 : rgb[2] === 0 ? 0 : 1);
    },
    begin(w, h) {
      if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
      size[0] = w; size[1] = h;
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    },
    mesh(time) {
      gl.useProgram(mesh.p); gl.bindVertexArray(empty);
      gl.uniform1f(mesh.u('u_time'), time); gl.uniform1f(mesh.u('u_aspect'), size[0] / size[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    batch() {
      const vao = gl.createVertexArray(), rows = gl.createBuffer(), on = gl.createBuffer();
      let count = 0;
      gl.bindVertexArray(vao);
      const point = (buffer, name, n, stride, offset, each) => {
        const at = gl.getAttribLocation(tick.p, name);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, n, gl.FLOAT, false, stride * 4, offset * 4);
        if (each) gl.vertexAttribDivisor(at, 1);
      };
      point(corner, 'a_end', 2, 2, 0);
      point(rows, 'a_at', 3, 10, 0, true); point(rows, 'a_way', 3, 10, 3, true); point(rows, 'a_ink', 4, 10, 6, true);
      point(on, 'a_on', 1, 1, 0, true);
      const load = (buffer, data) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); };
      return {
        fill(list, keep) { count = list.count; load(rows, new Float32Array(list.rows)); load(on, keep || new Float32Array(count).fill(1)); },
        keep(values) { load(on, values); },
        draw(m, s, px) {
          if (!count) return;
          gl.useProgram(tick.p); gl.bindVertexArray(vao);
          gl.uniformMatrix4fv(tick.u('u_view'), false, m);
          gl.uniform2f(tick.u('u_size'), size[0], size[1]);
          gl.uniform2f(tick.u('u_quiet'), ...(s.quiet || [0, 0]));
          gl.uniform1f(tick.u('u_px'), px); gl.uniform1f(tick.u('u_grow'), s.grow ?? 1);
          gl.uniform1f(tick.u('u_sweep'), s.sweep ?? -1); gl.uniform1f(tick.u('u_wave'), s.wave ?? -9);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
        },
        free() { gl.deleteBuffer(rows); gl.deleteBuffer(on); gl.deleteVertexArray(vao); },
      };
    },
  };
}

// The same list without WebGL: one stroke per look, so a few thousand ticks stay quick.
function strokeTicks(c, list, keep, m, ink, w, h, px, quiet) {
  const looks = new Map();
  for (let i = 0; i < list.count; i++) {
    const r = list.rows.slice(i * 10, i * 10 + 10);
    const a = onCanvas(m, r, w, h), b = onCanvas(m, [r[0] + r[3], r[1] + r[4], r[2] + r[5]], w, h);
    if (a[2] < 0.2 || b[2] < 0.2 || a[0] < -40 || a[0] > w + 40 || a[1] < -40 || a[1] > h + 40) continue;
    const hush = quiet && quiet[1] > quiet[0] ? 0.16 + 0.84 * clamp((a[0] / w * 2 - 1 - quiet[0]) / (quiet[1] - quiet[0]), 0, 1) : 1;
    const look = `${r[6]}|${(r[7] * hush * (keep && !keep[i] ? 0.1 : 1)).toFixed(1)}|${r[8]}`;
    if (!looks.has(look)) looks.set(look, []);
    looks.get(look).push(a, b);
  }
  for (const [look, ends] of looks) {
    const [tone, alpha, width] = look.split('|');
    c.globalAlpha = alpha; c.strokeStyle = ink(TONES[tone].replace(/^--(z-)?/, '')); c.lineWidth = width * px * 1.6;
    c.beginPath();
    for (let i = 0; i < ends.length; i += 2) { c.moveTo(ends[i][0], ends[i][1]); c.lineTo(ends[i + 1][0], ends[i + 1][1]); }
    c.stroke();
  }
  c.globalAlpha = 1;
}

/* ---------- the pictures ---------- */

// The dial: a gauge of days around Egypt, open towards the reader. One lit tick per event, strongest nearest the middle.
const OPEN = 2.3, INNER = 1.34, ROWS = 11, STEP = 0.083, COLUMNS = 182;
const turnOf = (phase) => -OPEN + phase * OPEN * 2;
const onDial = (phase, r, y = 0) => { const a = turnOf(phase); return [Math.sin(a) * r, y, -Math.cos(a) * r]; };
const EGYPT_IN = 0.168;
const cityOn = (name) => { const [x, z] = flat(PLACES[name]); return [x * EGYPT_IN, 0, z * EGYPT_IN]; };
const onMap = (name) => (name in PLACES ? name : null); // a governorate this file does not know yet stays off the map

const KINDS = {
  field: () => ({
    every: 66,
    step: (s, dt) => { s.time = (s.time || 0) + dt; return !s.paused; },
    still: (s) => { s.time = 8; },
    draw: (p, s) => p.mesh(s.time || 0),
    sketch: (c) => c.clearRect(0, 0, c.canvas.width, c.canvas.height), // the page already has a CSS gradient underneath
  }),

  // data.place(w, h) gives centre, radius and the quiet side in CSS pixels. data.events: {day, tier, city}, day counted from today.
  dial: (data, view) => {
    const s = view.state;
    const events = (data.events || []).map((e) => ({ ...e, city: onMap(e.city) }));
    Object.assign(s, { grow: 0, sweep: 0, wave: 0, yaw: 0, lift: 0, lean: [0, 0], paused: false, wanted: new Float32Array(events.length).fill(1), focus: null, days: data.days || 182 });
    const on = s.wanted.slice();
    const pulse = {};
    let list, keep, batch, live, fresh = true, cam;

    function build() {
      list = tickList();
      addEgypt(list, EGYPT_IN, 0.3);
      const byDay = Array.from({ length: s.days }, () => []);
      events.forEach((e, i) => { for (let d = Math.max(e.day, 0); d <= Math.min(e.last, s.days - 1); d++) byDay[d].push(i); });
      const per = Math.max(1, Math.round(COLUMNS / s.days)), gap = per > 3 ? 1 : 0;
      for (let day = 0; day < s.days; day++) {
        const own = byDay[day].sort((a, b) => events[b].score - events[a].score);
        for (let c = 0; c < per - gap; c++) {
          const phase = (day + (c + 0.5) / per) / s.days, a = turnOf(phase);
          for (let row = 0; row < ROWS; row++) {
            const i = own[row], r = INNER + row * STEP, e = i === undefined ? null : events[i];
            const way = [Math.sin(a) * STEP * 0.62, 0, -Math.cos(a) * STEP * 0.62];
            if (!e) { list.add(onDial(phase, r), way, T.tick, row === 0 || row === ROWS - 1 ? 0.95 : 0.5, 0.9, phase); continue; }
            const lift = { flag: 0, high: 0.10, medium: 0.03, low: 0 }[e.tier];
            list.add(onDial(phase, r), [way[0], lift, way[2]], TIER[e.tier], e.tier === 'low' ? 0.8 : 1, e.tier === 'low' ? 1.3 : 1.9, phase, i);
          }
          // A flagship cuts the whole dial and stands up from it.
          for (const i of own) if (events[i].tier === 'flag') {
            const far = INNER + ROWS * STEP + 0.05;
            list.add(onDial(phase, INNER - 0.06), onDial(phase, far - INNER + 0.06), T.amber, 1, 1.5, phase, i);
            if (c === Math.floor((per - gap) / 2)) { list.add(onDial(phase, far), [0, 0.46, 0], T.amber, 1, 1.9, phase, i); list.add(onDial(phase, far), [0, 0.46, 0], T.amber, 0.16, 7, phase, i); }
          }
        }
      }
      // Outside the dial the ticks stand up and the arcs open out until they read as a plain grid.
      if (!data.quiet) for (let r = 2.72; r < 11; r += 0.2 + r * 0.045) {
        const n = Math.round((TAU * r) / (0.16 + r * 0.02)), stand = clamp((r - 2.6) / 1.2, 0, 1);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU, tall = 0.10 + stand * 0.10;
          list.add([Math.sin(a) * r, 0, -Math.cos(a) * r], [Math.sin(a) * tall * (1 - stand), tall * stand, -Math.cos(a) * tall * (1 - stand)], T.tick, clamp(0.9 - r * 0.055, 0.2, 0.8), 1, -r);
        }
      }
      keep = new Float32Array(list.count);
      fresh = true;
    }
    const spread = () => { for (let i = 0; i < keep.length; i++) keep[i] = list.who[i] < 0 ? 1 : on[list.who[i]]; };

    const aimed = (w, h, dpr) => {
      const box = data.place ? data.place(w / dpr, h / dpr) : { x: w / dpr / 2, y: h / dpr * 0.56, r: Math.min(w, h * 1.3) / dpr * 0.44 };
      s.quiet = box.quiet ? box.quiet.map((x) => (x * dpr / w) * 2 - 1) : null;
      const reach = INNER + ROWS * STEP;
      return (cam = camera([0, 0, 0], (reach * LENS * h) / (2 * box.r * dpr), s.yaw, (box.lift || 0.86) + s.lift, w / h, [(box.x * dpr / w) * 2 - 1, 1 - (box.y * dpr / h) * 2]));
    };

    // City stems inside Egypt. A stem jumps when the sweep passes one of its days.
    const stems = () => {
      const l = tickList(), count = {};
      events.forEach((e, i) => { if (e.city && on[i] > 0.5) { const c = count[e.city] ||= { n: 0, best: 'low', zone: e.zone }; c.n++; } });
      for (const [name, c] of Object.entries(count)) {
        const beat = pulse[name] || 0, tall = (0.05 + 0.055 * Math.sqrt(c.n)) * s.grow * (1 + beat * 0.35), at = cityOn(name);
        l.add(at, [0, tall, 0], T[c.zone], 1, 2.3);
        if (beat > 0.05) l.add(at, [0, tall, 0], T[c.zone], beat * 0.3, 8);
      }
      return l;
    };

    build();
    view.api.scale = (days) => { s.days = days; s.grow = 0; build(); view.wake(); };
    view.api.focus = (i) => { s.focus = i; s.drawn = 0; view.wake(); };
    view.api.lean = (x, y) => { s.lean = [x, y]; view.wake(); };
    // Which day is under this point of the canvas, in CSS pixels?
    view.api.pick = (x, y) => {
      const at = cam?.ground((x / view.canvas.clientWidth) * 2 - 1, 1 - (y / view.canvas.clientHeight) * 2);
      if (!at) return null;
      const r = Math.hypot(...at), phase = (Math.atan2(at[0], -at[1]) + OPEN) / (OPEN * 2);
      return r > INNER - 0.12 && r < INNER + ROWS * STEP + 0.35 && phase >= 0 && phase < 1 ? Math.floor(phase * s.days) : null;
    };

    return {
      free: () => { batch?.free(); live?.free(); },
      step(_, dt) {
        s.grow = Math.min(s.grow + dt / 1.15, 1);
        s.drawn = Math.min((s.drawn ?? 0) + dt / 0.55, 1);
        if (!s.paused) {
          const was = s.sweep;
          s.sweep += dt * 0.135;
          s.wave = 2.4 + Math.max(s.sweep - 0.06, 0) * 8;
          if (s.sweep > 1.28) s.sweep = 0;
          for (const e of events) { const at = (Math.max(e.day, 0) + 0.5) / s.days; if (e.city && at > was && at <= s.sweep) pulse[e.city] = 1; }
        }
        for (const k in pulse) pulse[k] = pulse[k] > 0.01 ? pulse[k] * Math.exp(-dt * 2.6) : 0;
        const k = Math.min(dt * 5, 1);
        const left = Math.abs(s.lean[0] * 0.16 - s.yaw) + Math.abs(s.lean[1] * 0.07 - s.lift);
        s.yaw = towards(s.yaw, s.lean[0] * 0.16, k); s.lift = towards(s.lift, s.lean[1] * 0.07, k);
        let moving = left > 0.002 || s.grow < 1 || s.drawn < 1;
        for (let i = 0; i < on.length; i++) { const d = s.wanted[i] - on[i]; if (Math.abs(d) > 0.004) { on[i] += d * Math.min(dt * 9, 1); moving = fresh = true; } }
        return moving || !s.paused;
      },
      still() { s.grow = 1; s.drawn = 1; s.sweep = -1; s.wave = -9; on.set(s.wanted); fresh = true; },
      draw(p, _, dpr, w, h) {
        batch ||= p.batch(); live ||= p.batch();
        if (fresh) { spread(); batch.fill(list, keep); fresh = false; }
        const { m } = aimed(w, h, dpr), px = dpr * clamp(Math.min(w / 900, h / 420) / dpr, 0.62, 1.15);
        batch.draw(m, s, px);
        live.fill(stems());
        live.draw(m, {}, px);
      },
      sketch(c, _, ink, w, h, dpr) {
        spread();
        const { m } = aimed(w, h, dpr), px = dpr * 0.8;
        strokeTicks(c, list, keep, m, ink, w, h, px, s.quiet);
        strokeTicks(c, stems(), null, m, ink, w, h, px);
      },
      // Words and the one focused signal sit on top, in the page's own typeface.
      over(c, ink, w, h, dpr) {
        if (data.quiet || !cam) return;
        const spot = (p) => onCanvas(cam.m, p, w, h);
        c.font = `600 ${12 * dpr}px Archivo, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = ink('soft');
        c.globalAlpha = clamp(s.grow * 2 - 1, 0, 1);
        // Words get an edge in the page's own color, so a tick behind them never cuts a letter.
        const halo = (text, x, y) => { c.lineJoin = 'round'; c.lineWidth = 5 * dpr; c.strokeStyle = ink('bg'); c.strokeText(text, x, y); c.fillText(text, x, y); };
        const e = events[s.focus];
        for (const [label, day] of data.marks?.(s.days) || []) {
          const flagged = events.some((x) => x.tier === 'flag' && x.last >= day - 1 && x.day <= day + 1);
          const [x, y] = spot(onDial((day + 0.5 - (flagged ? s.days * 0.022 : 0)) / s.days, INNER + ROWS * STEP + 0.26)); halo(label, clamp(x, 26 * dpr, w - 26 * dpr), y);
        }
        if (!e || e.day >= s.days || e.last < 0) { c.globalAlpha = 1; return; }
        const phase = (Math.max(e.day, 0) + 0.5) / s.days, rim = INNER + ROWS * STEP + 0.05;
        const top = onDial(phase, rim, e.tier === 'flag' ? 0.46 : 0.12), tip = spot(top);
        c.strokeStyle = c.fillStyle = ink(e.tier === 'flag' ? 'amber' : 'blue-ink');
        c.globalAlpha = c.globalAlpha * s.drawn;
        if (e.city) {
          const to = cityOn(e.city), steps = 26;
          for (let i = 1; i < steps * s.drawn; i++) { const t = i / steps, [x, y] = spot([towards(top[0], to[0], t), towards(top[1], 0.12, t) + Math.sin(t * Math.PI) * 0.42, towards(top[2], to[2], t)]); c.beginPath(); c.arc(x, y, 1.3 * dpr, 0, TAU); c.fill(); }
        }
        c.lineWidth = 1.5 * dpr;
        c.beginPath(); c.arc(tip[0], tip[1], (5 + 9 * (1 - s.drawn)) * dpr, 0, TAU); c.stroke();
        if (e.label) { c.globalAlpha *= clamp(s.drawn * 3 - 2, 0, 1); c.font = `700 ${14 * dpr}px Archivo, sans-serif`; const start = phase > 0.5 || tip[0] < 110 * dpr; c.textAlign = start ? 'left' : 'right'; const near = tip[0] < 110 * dpr; halo(e.label, near ? Math.max(tip[0] - 4 * dpr, 12 * dpr) : tip[0] + (start ? 16 : -16) * dpr, tip[1] - (near ? 20 * dpr : 0)); }
        c.globalAlpha = 1;
      },
    };
  },

  // Egypt on its own. data.cities: {name: {n, tier, dim}}; data.onPlace gets where each city's stem ends.
  map: (data, view) => {
    const s = view.state, cam = { x: 0, z: 0, far: 1, yaw: data.quiet ? 0 : -0.22 };
    const stems = Object.fromEntries(Object.keys(PLACES).map((name) => [name, { at: flat(PLACES[name]), now: 0, goal: 0, tone: T.none, dim: 0 }]));
    const list = tickList();
    let batch, live, out;
    // Around the country the grid goes on, much quieter, so the map has no edge.
    if (!data.quiet) for (let z = -13; z < 13; z += 0.62) for (let x = -19; x < 19; x += 0.62) if (!inside(COAST, x, z)) list.add([x, 0, z], [0, 0, -0.16], T.tick, clamp(0.62 - Math.hypot(x, z) * 0.03, 0.1, 0.5), 0.9);
    addEgypt(list, 1, data.quiet ? 0.34 : 0.22);
    const set = (cities) => { for (const [name, k] of Object.entries(stems)) { const c = cities[name]; k.goal = c ? 0.26 + 0.11 * Math.sqrt(c.n) : 0; if (c) { k.tone = TIER[c.tier]; k.dim = c.dim; } } };
    const aim = () => { const p = s.focus && PLACES[s.focus]; return p ? [...flat(p), data.near ?? 0.22] : s.delta ? [...flat([30.95, 30.62]), 0.3] : [0, 0, 1]; };
    view.api.cities = (c) => { set(c); view.wake(); };
    view.api.focus = (name, delta) => { s.focus = name; s.delta = delta; view.wake(); };
    set(data.cities); s.focus = data.focus; s.delta = data.delta;
    const matrix = (w, h, dpr) => {
      // data.pad leaves room for panels that lie over the map, in CSS pixels: [top, end, bottom, start].
      const [t, r, b, l] = (data.pad?.() || [0, 0, 0, 0]).map((x) => x * dpr), W = w - l - r, H = h - t - b;
      const whole = Math.max((11.4 * LENS * h) / (2 * W), (9.9 * LENS * h) / (2 * H)) * (data.quiet ? 0.9 : 1);
      return camera([cam.x, 0, cam.z], whole * cam.far + 0.4, cam.yaw, towards(1.02, 1.16, 1 - Math.min(cam.far, 1)), w / h, [(l + W / 2) / w * 2 - 1, 1 - ((t + H / 2) / h) * 2]);
    };
    const standing = () => { const l = tickList(); for (const k of Object.values(stems)) if (k.now > 0.01) { l.add([k.at[0], 0, k.at[1]], [0, k.now * Math.max(cam.far, 0.2), 0], k.tone, k.dim ? 0.3 : 1, 2.4); } return l; };
    const report = (m, w, h, dpr) => data.onPlace?.(Object.entries(stems).filter(([, k]) => k.goal).map(([name, k]) => { const [x, y] = onCanvas(m, [k.at[0], k.now * Math.max(cam.far, 0.2), k.at[1]], w, h); return { name, x: x / dpr, y: y / dpr }; }));
    if (data.quiet) { [cam.x, cam.z, cam.far] = aim(); cam.far *= 1.6; }
    return {
      free: () => { batch?.free(); live?.free(); },
      step(_, dt) {
        const [x, z, far] = aim(), k = Math.min(dt * 5, 1);
        const left = Math.abs(x - cam.x) + Math.abs(z - cam.z) + Math.abs(far - cam.far) * 4 + Math.abs(cam.yaw);
        cam.x = towards(cam.x, x, k); cam.z = towards(cam.z, z, k); cam.far = towards(cam.far, far, k); cam.yaw = towards(cam.yaw, 0, k * 0.7);
        let grows = false;
        for (const c of Object.values(stems)) if (Math.abs(c.goal - c.now) > 0.003) { c.now = towards(c.now, c.goal, Math.min(dt * 6, 1)); grows = true; }
        s.moving = left > 0.006 || grows;
        return s.moving;
      },
      still() { [cam.x, cam.z, cam.far] = aim(); cam.yaw = 0; for (const c of Object.values(stems)) c.now = c.goal; },
      draw(p, _, dpr, w, h) {
        if (!batch) { batch = p.batch(); live = p.batch(); batch.fill(list); }
        out = matrix(w, h, dpr);
        batch.draw(out.m, {}, dpr * (data.quiet ? 0.7 : 0.85)); live.fill(standing()); live.draw(out.m, {}, dpr);
        report(out.m, w, h, dpr);
      },
      sketch(c, _, ink, w, h, dpr) {
        out = matrix(w, h, dpr);
        strokeTicks(c, list, null, out.m, ink, w, h, dpr * 0.7); strokeTicks(c, standing(), null, out.m, ink, w, h, dpr);
        report(out.m, w, h, dpr);
      },
    };
  },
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
  let raf = 0, last = 0, css = {}, gaps = [];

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
    const k = v.kind === 'field' ? 176 / box[0] : dpr; // the light is soft, so a few pixels carry it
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
    v.scene.over?.(v.ctx, (name) => css[name], w, h, v.dpr);
  }

  // Still pictures are for calm mode, and for devices that only get the flat drawing.
  const still = () => calm || !gl;
  function settle(v) { if (measure(v)) { v.scene.still(v.state); paint(v); } }

  function tick(now) {
    raf = 0;
    if (document.hidden) return;
    const dialog = document.querySelector('dialog:modal');
    if (now - last < FRAME - 3) { wake(); return; }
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
        pause(on) { v.state.paused = on; v.wake(); },
        remove() { drop(v); },
      });
    },
  };
}
