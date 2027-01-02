// The map of Egypt, drawn from one mark: a tick, a short line in 3D. One hidden WebGL2 context draws it in a single call
// and copies the result into an ordinary 2D canvas, so it scrolls with the page. Without WebGL the same ticks are
// stroked on that canvas once, so the layout never changes.

const FRAME = 1000 / 62;
const TONES = ['--tick', '--coast', '--blue', '--amber', '--mid', '--low'];
const T = Object.fromEntries(TONES.map((name, i) => [name.slice(2), i]));
const TIER = { flag: T.amber, high: T.blue, medium: T.mid, low: T.low };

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

// Egypt itself: a lattice of short ticks inside the border, the border and the Nile.
function addEgypt(list, step = 0.22) {
  for (let z = -5; z < 5; z += step) for (let x = -5; x < 6; x += step) {
    if (inside(COAST, x, z)) list.add([x, 0, z], [0, 0, -step * 0.36], T.tick, 0.95, 1.1);
  }
  const chain = (line, tone, alpha, width, closed) => line.forEach((p, i) => {
    const q = line[i + 1] || (closed && line[0]);
    if (q) list.add([p[0], 0.002, p[1]], [q[0] - p[0], 0, q[1] - p[1]], tone, alpha, width);
  });
  chain(COAST, T.coast, 0.9, 1.3, true);
  for (const line of [NILE, ...BRANCHES]) chain(line.map(flat), T.coast, 0.9, 2);
}

/* ---------- shaders ---------- */

const HEAD = '#version 300 es\nprecision highp float;\n';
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
  const tick = link(TICK_V, TICK_F);
  // Asking for a result makes the page wait for the compiler, so let the driver finish in its own thread first.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  if (parallel) for (let i = 0; i < 200 && !gl.getProgramParameter(tick.p, parallel.COMPLETION_STATUS_KHR); i++) await new Promise((done) => setTimeout(done, 25));
  if (!gl.getProgramParameter(tick.p, gl.LINK_STATUS)) throw new Error('scene shader: ' + gl.getProgramInfoLog(tick.p));
  const corner = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corner);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const size = [0, 0];

  return {
    gl,
    tones(rgb) { gl.useProgram(tick.p); gl.uniform3fv(tick.u('u_tone'), rgb); },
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
    const list = tickList();
    let batch, live, out;
    // Around the country the grid goes on, much quieter, so the map has no edge.
    for (let z = -13; z < 13; z += 0.62) for (let x = -19; x < 19; x += 0.62) if (!inside(COAST, x, z)) list.add([x, 0, z], [0, 0, -0.16], T.tick, clamp(0.62 - Math.hypot(x, z) * 0.03, 0.1, 0.5), 0.9);
    addEgypt(list);
    const set = (cities) => { for (const [name, k] of Object.entries(stems)) { const c = cities[name]; k.goal = c ? 0.26 + 0.11 * Math.sqrt(c.n) : 0; if (c) { k.tone = TIER[c.tier]; k.dim = c.dim; } } };
    const aim = () => { const p = s.focus && PLACES[s.focus]; return p ? [...flat(p), 0.22] : s.delta ? [...flat([30.95, 30.62]), 0.3] : [0, 0, 1]; };
    view.api.cities = (c) => { set(c); view.wake(); };
    view.api.focus = (name, delta) => { s.focus = name; s.delta = delta; view.wake(); };
    set(data.cities); s.focus = data.focus; s.delta = data.delta;
    [cam.x, cam.z, cam.far] = aim(); // opens where it is asked to, and moves only when that changes
    const matrix = (w, h, dpr) => {
      // data.pad leaves room for panels that lie over the map, in CSS pixels: [top, end, bottom, start].
      const [t, r, b, l] = (data.pad?.() || [0, 0, 0, 0]).map((x) => x * dpr), W = w - l - r, H = h - t - b;
      const whole = Math.max((11.4 * LENS * h) / (2 * W), (9.9 * LENS * h) / (2 * H));
      return camera([cam.x, 0, cam.z], whole * cam.far + 0.4, 0, towards(1.02, 1.16, 1 - Math.min(cam.far, 1)), w / h, [(l + W / 2) / w * 2 - 1, 1 - ((t + H / 2) / h) * 2]);
    };
    const standing = () => { const l = tickList(); for (const k of Object.values(stems)) if (k.now > 0.01) { l.add([k.at[0], 0, k.at[1]], [0, k.now * Math.max(cam.far, 0.2), 0], k.tone, k.dim ? 0.3 : 1, 2.4); } return l; };
    const report = (m, w, h, dpr) => data.onPlace?.(Object.entries(stems).filter(([, k]) => k.goal).map(([name, k]) => { const [x, y] = onCanvas(m, [k.at[0], k.now * Math.max(cam.far, 0.2), k.at[1]], w, h); return { name, x: x / dpr, y: y / dpr }; }));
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
        if (!batch) { batch = p.batch(); live = p.batch(); batch.fill(list); }
        out = matrix(w, h, dpr);
        batch.draw(out.m, dpr * 0.85); live.fill(standing()); live.draw(out.m, dpr);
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
      const v = { canvas, kind, ctx: canvas.getContext('2d'), state: {}, api: {}, seen: false, asleep: false, at: performance.now(), dpr: 1 };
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
