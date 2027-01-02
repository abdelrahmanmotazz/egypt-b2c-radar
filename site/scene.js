// The map of Egypt, drawn from one mark: a tick, a short line in 3D. One hidden WebGL2 context draws it in a single call
// and copies the result into an ordinary 2D canvas, so it scrolls with the page. Without WebGL the same ticks are
// stroked on that canvas once, so the layout never changes.

const FRAME = 1000 / 62;
const TONES = ['--tick', '--coast', '--blue', '--amber', '--mid', '--low'];
const T = Object.fromEntries(TONES.map((name, i) => [name.slice(2), i]));
const TIER = { flag: T.amber, high: T.blue, medium: T.mid, low: T.low };

// EGYPT, NILE, BRANCHES, PLACES and flat() come from art.js, because the small map on the first screen draws the same country.

/* ---------- small maths ---------- */

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const towards = (from, to, k) => from + (to - from) * k;
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const LENS = 1 / Math.tan(0.26);

// `shift` moves the finished picture, so the map can stand beside the list on a wide canvas.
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

/* ---------- a list of ticks: foot, way to the tip, tone, strength, width ---------- */

const ROW = 9;
function tickList() {
  const rows = [];
  return {
    rows,
    add(at, way, tone, alpha, width = 1.2) { rows.push(...at, ...way, tone, alpha, width); },
    get count() { return rows.length / ROW; },
  };
}

const inside = (ring, x, y) => ring.reduce((odd, [ax, ay], i) => {
  const [bx, by] = ring[(i + 1) % ring.length];
  return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
}, false);
const COAST = EGYPT.map(flat);

// The ground, as level lines that rise where the events are. hills: [x, z, height]. The border and the Nile lie on it.
const STEP = [0.17, 0.15];
const LATTICE = (() => { const out = []; for (let z = -8.5; z < 7; z += STEP[1]) for (let x = -12; x < 12; x += STEP[0]) { const land = inside(COAST, x, z); if (land || !(Math.round(z / STEP[1]) % 3)) out.push([x, z, land]); } return out; })();
function addGround(list, hills) {
  const height = (x, z) => hills.reduce((y, [cx, cz, top]) => { const d = (x - cx) ** 2 + (z - cz) ** 2; return d > 2.6 ? y : y + top * Math.exp(-d * 3.1); }, 0);
  for (const [x, z, land] of LATTICE) {
    const y = height(x, z);
    list.add([x, y, z], [STEP[0], height(x + STEP[0], z) - y, 0], y > 0.16 ? T.blue : land ? T.coast : T.tick, land ? 0.34 + Math.min(y, 0.5) * 1.1 : 0.3, land ? 0.8 : 0.6);
  }
  const chain = (line, tone, alpha, width, closed) => line.forEach((p, i) => {
    const q = line[i + 1] || (closed && line[0]);
    if (q) for (let k = 0; k < 4; k++) {
      const [x, X] = [k, k + 1].map((n) => towards(p[0], q[0], n / 4)), [z, Z] = [k, k + 1].map((n) => towards(p[1], q[1], n / 4)), y = height(x, z) + 0.01;
      list.add([x, y, z], [X - x, height(X, Z) + 0.01 - y, Z - z], tone, alpha, width);
    }
  });
  chain(COAST, T.coast, 0.95, 1.2, true);
  for (const line of [NILE, ...BRANCHES]) { chain(line.map(flat), T.blue, 0.16, 5); chain(line.map(flat), T.blue, 0.95, 1.5); }
  return height;
}

/* ---------- shaders ---------- */

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const TICK_V = `${HEAD}uniform mat4 u_view; uniform vec2 u_size; uniform float u_px; uniform vec3 u_tone[${TONES.length}];
in vec2 a_end; in vec3 a_at, a_way, a_ink; out vec4 v_color;
void main() {
  vec4 foot = u_view * vec4(a_at, 1.0), tip = u_view * vec4(a_at + a_way, 1.0);
  if (foot.w < 0.2 || tip.w < 0.2) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); v_color = vec4(0.0); return; }
  vec2 a = foot.xy / foot.w, b = tip.xy / tip.w, way = (b - a) * u_size;
  way = length(way) > 1e-3 ? normalize(way) : vec2(0.0, 1.0);
  vec2 at = mix(a, b, a_end.x) + vec2(-way.y, way.x) * a_end.y * a_ink.z * u_px / u_size;
  gl_Position = vec4(at, 0.0, 1.0);
  v_color = vec4(u_tone[int(a_ink.x)] * a_ink.y, a_ink.y);
}`;
const TICK_F = `${HEAD}in vec4 v_color; out vec4 color; void main() { color = v_color; }`;

// The first screen's Egypt. u_kind: 0 ground, 1 the core of a beam, 2 the light around it, 3 the spark at its tip.
// u_wave is the radar wave: centre x and z, how far it has come, and its strength. Ground rises under it and beams grow after it.
const FIELD_V = `${HEAD}uniform mat4 u_view; uniform vec2 u_size; uniform float u_px; uniform vec3 u_tone[${TONES.length}]; uniform int u_kind; uniform vec4 u_wave; uniform vec3 u_fog;
in vec2 a_end; in vec3 a_at, a_way, a_ink; out vec2 v_at; out vec3 v_tone; out float v_ink;
float crest(vec2 p) { float d = (distance(p, u_wave.xy) - u_wave.z) / 0.42; return u_wave.w * exp(-d * d); }
void main() {
  vec3 at = a_at, tip = a_at + a_way;
  float lit = 0.0;
  if (u_kind == 0) { lit = crest(at.xz); at.y += lit * 0.34; tip.y += crest(tip.xz) * 0.34; }
  else { float grown = smoothstep(0.0, 1.3, u_wave.z - distance(at.xz, u_wave.xy)); tip = at + a_way * grown; lit = crest(at.xz) * 0.6; }
  vec4 foot = u_view * vec4(at, 1.0), top = u_view * vec4(tip, 1.0);
  v_at = a_end; v_tone = mix(u_tone[int(a_ink.x)], u_tone[2], u_kind == 0 ? min(lit, 0.85) : 0.0);
  v_ink = min(a_ink.y * smoothstep(u_fog.y, u_fog.x, foot.w) * (1.0 + lit * 2.2), 1.0);
  if (foot.w < 0.3 || top.w < 0.3) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  vec2 a = foot.xy / foot.w, b = top.xy / top.w;
  if (u_kind == 3) { v_at = vec2(a_end.x * 2.0 - 1.0, a_end.y); gl_Position = vec4(b + v_at * a_ink.z * u_px / u_size, 0.0, 1.0); return; }
  vec2 way = (b - a) * u_size;
  way = length(way) > 1e-3 ? normalize(way) : vec2(0.0, 1.0);
  gl_Position = vec4(mix(a, b, a_end.x) + vec2(-way.y, way.x) * a_end.y * a_ink.z * u_px / u_size, 0.0, 1.0);
}`;
const FIELD_F = `${HEAD}uniform int u_kind; uniform vec3 u_fog; in vec2 v_at; in vec3 v_tone; in float v_ink; out vec4 color;
void main() {
  float a = v_ink;
  if (u_kind == 1) a *= mix(0.3, 1.0, v_at.x);
  if (u_kind == 2) a *= exp(-4.5 * v_at.y * v_at.y) * (1.0 - v_at.x * 0.55) * 0.34;
  if (u_kind == 3) { float d = dot(v_at, v_at); a *= (exp(-4.0 * d) * 0.55 + smoothstep(0.05, 0.03, d)) * smoothstep(1.0, 0.7, d); }
  color = vec4(v_tone * a, a * (u_kind > 1 ? u_fog.z : 1.0)); // light adds up at night and covers by day
}`;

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
    ['a_end', 'a_at', 'a_way', 'a_ink'].forEach((name, i) => gl.bindAttribLocation(p, i, name)); // both programs read the same rows
    gl.linkProgram(p);
    const at = {};
    return { p, u: (name) => (name in at ? at[name] : (at[name] = gl.getUniformLocation(p, name))) };
  };
  const tick = link(TICK_V, TICK_F), field = link(FIELD_V, FIELD_F);
  // Asking for a result makes the page wait for the compiler, so let the driver finish in its own thread first.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  if (parallel) for (let i = 0; i < 200 && ![tick, field].every(({ p }) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR)); i++) await new Promise((done) => setTimeout(done, 25));
  for (const { p } of [tick, field]) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('scene shader: ' + gl.getProgramInfoLog(p));
  const corner = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corner);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const size = [0, 0];

  return {
    gl,
    tones(rgb) { for (const g of [tick, field]) { gl.useProgram(g.p); gl.uniform3fv(g.u('u_tone'), rgb); } },
    begin(w, h) {
      if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
      size[0] = w; size[1] = h;
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    },
    batch() {
      const vao = gl.createVertexArray(), rows = gl.createBuffer();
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
      point(rows, 'a_at', 3, ROW, 0, true); point(rows, 'a_way', 3, ROW, 3, true); point(rows, 'a_ink', 3, ROW, 6, true);
      return {
        fill(list) { count = list.count; gl.bindBuffer(gl.ARRAY_BUFFER, rows); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list.rows), gl.DYNAMIC_DRAW); },
        draw(m, px) {
          if (!count) return;
          gl.useProgram(tick.p); gl.bindVertexArray(vao);
          gl.uniformMatrix4fv(tick.u('u_view'), false, m);
          gl.uniform2f(tick.u('u_size'), size[0], size[1]);
          gl.uniform1f(tick.u('u_px'), px);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
        },
        light(m, px, kind, wave, fog) {
          if (!count) return;
          gl.useProgram(field.p); gl.bindVertexArray(vao);
          gl.uniformMatrix4fv(field.u('u_view'), false, m);
          gl.uniform2f(field.u('u_size'), size[0], size[1]);
          gl.uniform1f(field.u('u_px'), px); gl.uniform1i(field.u('u_kind'), kind); gl.uniform4fv(field.u('u_wave'), wave); gl.uniform3fv(field.u('u_fog'), fog);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
        },
        free() { gl.deleteBuffer(rows); gl.deleteVertexArray(vao); },
      };
    },
  };
}

// The same list without WebGL: one stroke per look, so a few thousand ticks stay quick.
function strokeTicks(c, list, m, ink, w, h, px) {
  const looks = new Map();
  for (let i = 0; i < list.count; i++) {
    const r = list.rows.slice(i * ROW, (i + 1) * ROW);
    const a = onCanvas(m, r, w, h), b = onCanvas(m, [r[0] + r[3], r[1] + r[4], r[2] + r[5]], w, h);
    if (a[2] < 0.2 || b[2] < 0.2 || a[0] < -40 || a[0] > w + 40 || a[1] < -40 || a[1] > h + 40) continue;
    const look = `${r[6]}|${r[7].toFixed(1)}|${r[8]}`;
    if (!looks.has(look)) looks.set(look, []);
    looks.get(look).push(a, b);
  }
  for (const [look, ends] of looks) {
    const [tone, alpha, width] = look.split('|');
    c.globalAlpha = alpha; c.strokeStyle = ink(TONES[tone].slice(2)); c.lineWidth = width * px * 1.6;
    c.beginPath();
    for (let i = 0; i < ends.length; i += 2) { c.moveTo(ends[i][0], ends[i][1]); c.lineTo(ends[i + 1][0], ends[i + 1][1]); }
    c.stroke();
  }
  c.globalAlpha = 1;
}

/* ---------- the pictures ---------- */

const KINDS = {
  // Egypt on its own. data.cities: {name: {n, tier, dim}}; data.onPlace gets where each city's stem ends.
  map: (data, view) => {
    const s = view.state, cam = { x: 0, z: 0, far: 1 };
    const stems = Object.fromEntries(Object.keys(PLACES).map((name) => [name, { at: flat(PLACES[name]), now: 0, goal: 0, tone: T.low, dim: 0 }]));
    let list, height, fresh, batch, live, out;
    const set = (cities) => { for (const [name, k] of Object.entries(stems)) { const c = cities[name]; k.goal = c ? 0.14 + 0.035 * Math.sqrt(c.n) : 0; if (c) { k.tone = TIER[c.tier]; k.dim = c.dim; } }
      list = tickList(); fresh = true; height = addGround(list, Object.entries(cities).map(([name, c]) => [...flat(PLACES[name]), c.dim ? 0 : 0.05 * Math.sqrt(c.n)])); };
    const aim = () => { const p = s.focus && PLACES[s.focus]; return p ? [...flat(p), 0.22] : s.delta ? [...flat([30.95, 30.62]), 0.3] : [0, 0, 1]; };
    view.api.cities = (c) => { set(c); view.wake(); };
    view.api.focus = (name, delta) => { s.focus = name; s.delta = delta; view.wake(); };
    set(data.cities); s.focus = data.focus; s.delta = data.delta;
    [cam.x, cam.z, cam.far] = aim(); // opens where it is asked to, and moves only when that changes
    const matrix = (w, h, dpr) => {
      // data.pad leaves room for panels that lie over the map, in CSS pixels: [top, end, bottom, start].
      const [t, r, b, l] = (data.pad?.() || [0, 0, 0, 0]).map((x) => x * dpr), W = w - l - r, H = h - t - b;
      const whole = Math.max((11.4 * LENS * h) / (2 * W), (9.9 * LENS * h) / (2 * H));
      return camera([cam.x, 0, cam.z], whole * cam.far + 0.4, 0, towards(1.02, 1.14, 1 - Math.min(cam.far, 1)), w / h, [(l + W / 2) / w * 2 - 1, 1 - ((t + H / 2) / h) * 2]);
    };
    const standing = () => { const l = tickList(); for (const k of Object.values(stems)) if (k.now > 0.01) { l.add([k.at[0], height(...k.at), k.at[1]], [0, k.now * Math.max(cam.far, 0.2), 0], k.tone, k.dim ? 0.3 : 1, 2.4); } return l; };
    const report = (m, w, h, dpr) => data.onPlace?.(Object.entries(stems).filter(([, k]) => k.goal).map(([name, k]) => { const [x, y] = onCanvas(m, [k.at[0], height(...k.at) + k.now * Math.max(cam.far, 0.2), k.at[1]], w, h); return { name, x: x / dpr, y: y / dpr }; }));
    return {
      free: () => { batch?.free(); live?.free(); },
      step(_, dt) {
        const [x, z, far] = aim(), k = Math.min(dt * 5, 1);
        const left = Math.abs(x - cam.x) + Math.abs(z - cam.z) + Math.abs(far - cam.far) * 4;
        cam.x = towards(cam.x, x, k); cam.z = towards(cam.z, z, k); cam.far = towards(cam.far, far, k);
        let grows = false;
        for (const c of Object.values(stems)) if (Math.abs(c.goal - c.now) > 0.003) { c.now = towards(c.now, c.goal, Math.min(dt * 6, 1)); grows = true; }
        s.moving = left > 0.006 || grows;
        return s.moving;
      },
      still() { [cam.x, cam.z, cam.far] = aim(); for (const c of Object.values(stems)) c.now = c.goal; },
      draw(p, _, dpr, w, h) {
        if (!batch) { batch = p.batch(); live = p.batch(); }
        if (fresh) { batch.fill(list); fresh = false; }
        out = matrix(w, h, dpr);
        live.fill(standing());
        const all = [0, 0, 99, 0], fog = [900, 999, view.light ? 1 : 0.15];
        batch.light(out.m, dpr * 1.15, 0, all, fog);
        live.light(out.m, dpr * 7, 2, all, fog); live.light(out.m, dpr, 1, all, fog); live.light(out.m, dpr * 3.4, 3, all, fog);
        report(out.m, w, h, dpr);
      },
      sketch(c, _, ink, w, h, dpr) {
        out = matrix(w, h, dpr);
        strokeTicks(c, list, out.m, ink, w, h, dpr * 0.7); strokeTicks(c, standing(), out.m, ink, w, h, dpr);
        report(out.m, w, h, dpr);
      },
    };
  },
};

// The first screen looks north along the Nile. Ground is as high as the events there are many and strong, and every event is a beam
// as tall as its score. data.events: [{city, score, tier, dim}], strongest first. data.names(context, places, dpr) writes over the finished picture, at the end of each city's tallest beam.
KINDS.field = (data, view) => {
  const s = view.state, cam = { x: 0, z: 0, far: 1, yaw: 0, lift: 0 }, look = [0, 0];
  let ground, beams, glow, sparks, tips, hub, fresh = true, batches, wave = 0, running = true, seen = false;
  const END = 9;
  function build(events) {
    const many = {}, cities = {};
    const at = events.filter((e) => PLACES[e.city]).map((e) => {
      const i = (many[e.city] = (many[e.city] ?? -1) + 1), [x, z] = flat(PLACES[e.city]), r = 0.078 * Math.sqrt(i), a = i * 2.39996;
      (cities[e.city] ||= { x, z, mass: 0 }).mass += (e.score / 10) ** 2;
      return { ...e, x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, first: !i };
    });
    const hills = Object.values(cities).map((c) => [c.x, c.z, 0.16 * Math.sqrt(c.mass)]);
    ground = tickList(); beams = tickList(); glow = tickList(); sparks = tickList(); tips = {};
    const height = addGround(ground, hills);
    for (const e of [...at].reverse()) {
      const y = height(e.x, e.z), tall = 0.08 + (e.score / 10) ** 2.6 * 1.25, tone = TIER[e.tier], strong = e.tier === 'flag' ? 1 : e.tier === 'high' ? 0.85 : 0.5, k = e.dim ? 0.18 : 1, foot = [e.x, y, e.z], way = [0, tall, 0];
      beams.add(foot, way, tone, (0.45 + strong * 0.55) * k, 0.8 + strong * 1.1);
      if (strong > 0.5) glow.add(foot, way, tone, k, e.tier === 'flag' ? 17 : 12);
      sparks.add(foot, way, tone, strong * k, strong > 0.5 ? 6 + strong * 7 : 4.5);
      if (e.first) tips[e.city] = [e.x, y + tall, e.z];
    }
    fresh = true;
  }
  const aim = () => { const p = s.focus && PLACES[s.focus]; return p ? [...flat(p), 0.5] : [0.1, -2.5, 1]; };
  const start = () => { hub = flat(PLACES[PLACES[s.focus] ? s.focus : 'Cairo']); };
  view.api.show = (events, focus) => { const moved = s.focus !== focus; build(events); s.focus = focus; if (moved) { start(); if (seen) { wave = Math.max(wave, END); pulse = 0; } running = true; } view.wake(); };
  view.api.look = (x, y) => { look[0] = x; look[1] = y; running = true; view.wake(); };
  view.api.pulse = () => { if (pulse >= END && wave >= END) { pulse = 0; running = true; view.wake(); } };
  let pulse = END; // a second wave, after the first has drawn the beams
  s.focus = data.focus; start(); build(data.events);
  [cam.x, cam.z, cam.far] = aim();
  const matrix = (w, h, dpr) => {
    const [t, r, b, l] = (data.pad?.() || [0, 0, 0, 0]).map((x) => x * dpr), W = Math.max(w - l - r, 1), H = Math.max(h - t - b, 1);
    const far = Math.max((6.4 * LENS * h) / (2 * W), (4.7 * LENS * h) / (2 * H)) * cam.far;
    return { far, ...camera([cam.x, 0.92 * cam.far, cam.z], far * (1 - drop * 0.24), -0.3 + cam.yaw - drop * 0.22, 0.5 + cam.lift - drop * 0.27, w / h, [(l + W / 2) / w * 2 - 1, 1 - ((t + H / 2) / h) * 2]) };
  };
  let spots = [], drop = 0, dropTo = 0;
  const report = (m, w, h, dpr) => { spots = Object.entries(tips).map(([name, at]) => { const [x, y] = onCanvas(m, at, w, h); return { name, x: x / dpr, y: y / dpr }; }); };
  view.api.sink = (x) => { dropTo = clamp(x, 0, 1); running = true; view.wake(); };
  return {
    free: () => batches?.forEach((x) => x.free()),
    step(_, dt) {
      seen = true;
      const [x, z, far] = aim(), k = Math.min(dt * 3.2, 1), yaw = look[0] * 0.17, lift = look[1] * 0.07;
      const left = Math.abs(x - cam.x) + Math.abs(z - cam.z) + Math.abs(far - cam.far) * 4 + (Math.abs(yaw - cam.yaw) + Math.abs(lift - cam.lift)) * 6 + Math.abs(dropTo - drop) * 4;
      cam.x = towards(cam.x, x, k); cam.z = towards(cam.z, z, k); cam.far = towards(cam.far, far, k); cam.yaw = towards(cam.yaw, yaw, k); cam.lift = towards(cam.lift, lift, k); drop = towards(drop, dropTo, Math.min(dt * 9, 1));
      if (wave < END) wave += dt * 2.9; else if (pulse < END) pulse += dt * 3.4;
      running = left > 0.01 || wave < END || pulse < END;
      return running;
    },
    still() { [cam.x, cam.z, cam.far] = aim(); cam.yaw = cam.lift = drop = dropTo = 0; wave = pulse = END; },
    over(c, dpr) { data.names?.(c, spots, dpr); },
    draw(p, _, dpr, w, h) {
      batches ||= [p.batch(), p.batch(), p.batch(), p.batch()];
      if (fresh) { [ground, beams, glow, sparks].forEach((list, i) => batches[i].fill(list)); fresh = false; }
      const { m, far } = matrix(w, h, dpr), fog = [far * 0.95, far * 1.5, view.light ? 1 : 0.15], strength = (x) => clamp((END - x) / 3, 0, 1);
      const grown = wave < END ? [...hub, wave, strength(wave)] : [...hub, 99, 0], ripple = wave < END ? grown : [...hub, pulse, strength(pulse)];
      batches[0].light(m, dpr * 0.85, 0, ripple, fog);
      batches[2].light(m, dpr, 2, grown, fog); batches[1].light(m, dpr * 0.85, 1, grown, fog); batches[3].light(m, dpr, 3, grown, fog);
      report(m, w, h, dpr);
    },
    sketch(c, _, ink, w, h, dpr) {
      const { m } = matrix(w, h, dpr);
      strokeTicks(c, ground, m, ink, w, h, dpr * 0.5); strokeTicks(c, beams, m, ink, w, h, dpr * 0.7);
      report(m, w, h, dpr);
    },
  };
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
      css[name.slice(2)] = hex;
      hex = hex.slice(1);
      if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
      return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    });
    for (const v of views) v.light = style.colorScheme === 'light';
    gl?.tones(rgb);
  }

  function measure(v) {
    const dpr = Math.min(devicePixelRatio || 1, innerWidth < 768 ? 1.5 : 1.75);
    const box = [v.canvas.clientWidth, v.canvas.clientHeight];
    if (!box[0] || !box[1]) return false;
    const w = Math.round(box[0] * dpr), h = Math.round(box[1] * dpr);
    v.dpr = dpr;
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
    v.scene.over?.(v.ctx, v.dpr);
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
      const v = { canvas, kind, ctx: canvas.getContext('2d'), state: {}, api: {}, seen: false, asleep: false, at: performance.now(), dpr: 1, light: getComputedStyle(document.documentElement).colorScheme === 'light' };
      v.wake = () => { v.asleep = false; if (still()) settle(v); else wake(); };
      v.scene = KINDS[kind](data, v);
      canvas.view = v;
      views.add(v);
      watch.observe(canvas);
      sized.observe(canvas);
      if (still()) setTimeout(() => { for (const x of views) if (!x.canvas.isConnected) drop(x); }, 1000);
      return v.api;
    },
  };
}
