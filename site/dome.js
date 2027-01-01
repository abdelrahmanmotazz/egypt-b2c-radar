// The radar dome: one light per event. Turn = date, height = score, amber needle = flagship.
// Loaded after the page is usable. It draws nothing while off screen, hidden, paused or scrolling.

const TAU = Math.PI * 2;
const TONES = ['--line', '--edge', '--mid', '--blue', '--amber'];
const FRAME = 1000 / 62;

// Shared camera: orbit by u_yaw, look down from above, mild perspective.
const CAMERA = `#version 300 es
precision highp float;
uniform float u_yaw, u_aspect;
uniform vec3 u_tone[5];
vec4 place(float az, float r, float y, out float near) {
  float a = az + u_yaw;
  vec3 p = vec3(r * sin(a), y - 0.36, r * cos(a));
  float c = 0.9205, s = 0.3907;
  vec3 q = vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
  near = q.z * 0.5 + 0.5;
  float w = 4.0 - q.z;
  return vec4(q.x * 3.7 / max(u_aspect, 1.0), q.y * 3.7 * min(u_aspect, 1.0), 0.0, w);
}`;

const LINE_V = CAMERA + `
in vec3 a_at;
in vec2 a_ink;
out vec4 v_color;
void main() {
  float near;
  gl_Position = place(a_at.x, a_at.y, a_at.z, near);
  v_color = vec4(u_tone[int(a_ink.x)], a_ink.y * mix(0.35, 1.0, clamp(near, 0.0, 1.0)));
}`;
const LINE_F = `#version 300 es
precision mediump float;
in vec4 v_color;
out vec4 color;
void main() { color = vec4(v_color.rgb * v_color.a, v_color.a); }`;

const DOT_V = CAMERA + `
uniform float u_sweep, u_grow, u_px;
in vec3 a_at;
in vec2 a_ink;
in float a_on;
out vec4 v_color;
out float v_glow;
void main() {
  float near;
  float up = smoothstep(0.0, 1.0, clamp(u_grow * 2.0 - a_at.x / 6.2832, 0.0, 1.0));
  gl_Position = place(a_at.x, mix(1.0, a_at.y, up), a_at.z * up, near);
  float since = mod(u_sweep - a_at.x, 6.2832);
  v_glow = exp(-since * 1.6) * a_on;
  v_color = vec4(u_tone[int(a_ink.x)], up * mix(0.10, 1.0, a_on) * mix(0.45, 1.0, clamp(near, 0.0, 1.0)));
  gl_PointSize = a_ink.y * u_px * mix(0.75, 1.15, near) * (1.0 + v_glow * 0.35);
}`;
const DOT_F = `#version 300 es
precision mediump float;
in vec4 v_color;
in float v_glow;
out vec4 color;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.38, 0.50, d);
  float halo = pow(max(1.0 - d, 0.0), 2.0) * (0.25 + v_glow);
  float a = clamp(core + halo, 0.0, 1.0) * v_color.a;
  color = vec4(v_color.rgb * a, a);
}`;

// A score of 10 stops short of the pole, so flagships keep room between their needles.
const onDome = (score) => {
  const lift = (score / 10) * 1.25;
  return [Math.cos(lift), Math.sin(lift)];
};

function gridLines(events, months) {
  const v = [];
  const line = (a, b, tone, alpha) => v.push(...a, tone, alpha, ...b, tone, alpha);
  const ring = (score, tone, alpha) => {
    const [r, y] = onDome(score);
    for (let i = 0; i < 72; i++) line([(i / 72) * TAU, r, y], [((i + 1) / 72) * TAU, r, y], tone, alpha);
  };
  ring(0, 1, 0.9);
  ring(6, 1, 0.4);
  ring(8.5, 3, 0.75);
  for (const az of months) {
    for (let s = 0; s < 12.5; s += 0.5) line([az, ...onDome(s)], [az, ...onDome(s + 0.5)], 1, 0.32);
  }
  for (const e of events) if (e.tone === 4) {
    const [r, y] = onDome(e.score);
    line([e.az, r, 0], [e.az, r, y], 4, 0.8);
  }
  return new Float32Array(v);
}

function sweepBlade() {
  const v = [], wide = 14, tall = 12, span = 0.9;
  const at = (i, j) => [-(i / wide) * span, ...onDome((j / tall) * 12.56), 3, 0.42 * (1 - i / wide) ** 2];
  for (let i = 0; i < wide; i++) for (let j = 0; j < tall; j++) {
    v.push(...at(i, j), ...at(i + 1, j), ...at(i, j + 1), ...at(i, j + 1), ...at(i + 1, j), ...at(i + 1, j + 1));
  }
  return new Float32Array(v);
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('dome shader: ' + gl.getProgramInfoLog(p));
  return { p, u: (name) => gl.getUniformLocation(p, name) };
}

function geometry(gl, prog, data, extra) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const attribute = (name, size, stride, offset) => {
    const at = gl.getAttribLocation(prog.p, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride, offset);
  };
  attribute('a_at', 3, 20, 0);
  attribute('a_ink', 2, 20, 12);
  if (!extra) return { vao, count: data.length / 5 };
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, extra, gl.DYNAMIC_DRAW);
  attribute('a_on', 1, 0, 0);
  return { vao, count: data.length / 5, buffer };
}

/**
 * events: [{ az, score, tone, size }], months: [az].
 * onStop(reason) fires once if the device turns out to be too slow or loses the context.
 */
export function mountDome(canvas, events, months, onStop) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
  if (!gl) return null;

  const lines = program(gl, LINE_V, LINE_F);
  const dots = program(gl, DOT_V, DOT_F);
  const on = new Float32Array(events.length).fill(1);
  const wanted = new Float32Array(events.length).fill(1);
  const grid = geometry(gl, lines, gridLines(events, months));
  const blade = geometry(gl, lines, sweepBlade());
  const lights = geometry(gl, dots, new Float32Array(events.flatMap((e) => [e.az, ...onDome(e.score), e.tone, e.size])), on);
  const U = {
    line: { yaw: lines.u('u_yaw'), aspect: lines.u('u_aspect'), tone: lines.u('u_tone') },
    dot: { yaw: dots.u('u_yaw'), aspect: dots.u('u_aspect'), tone: dots.u('u_tone'), sweep: dots.u('u_sweep'), grow: dots.u('u_grow'), px: dots.u('u_px') },
  };
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let yaw = 0.4, sweep = 0, grow = 0, facing = null;
  let visible = true, paused = false, scrolledAt = -1e9, last = 0, raf = 0, dead = false;
  const stats = { frames: 0, cost: 0 };
  const gaps = [];

  function paintTones() {
    const css = getComputedStyle(document.documentElement);
    const rgb = TONES.flatMap((name) => {
      let hex = css.getPropertyValue(name).trim().slice(1);
      if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
      return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    });
    for (const [prog, u] of [[lines, U.line], [dots, U.dot]]) { gl.useProgram(prog.p); gl.uniform3fv(u.tone, rgb); }
  }

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.75);
    const w = Math.round(canvas.clientWidth * dpr), hgt = Math.round(canvas.clientHeight * dpr);
    if (!w || !hgt) return;
    canvas.width = w;
    canvas.height = hgt;
    gl.viewport(0, 0, w, hgt);
    gl.useProgram(lines.p); gl.uniform1f(U.line.aspect, w / hgt);
    gl.useProgram(dots.p); gl.uniform1f(U.dot.aspect, w / hgt); gl.uniform1f(U.dot.px, dpr * Math.min(canvas.clientHeight / 200, 1.2));
    draw();
  }

  function draw() {
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(lines.p);
    gl.bindVertexArray(blade.vao);
    gl.uniform1f(U.line.yaw, yaw + sweep);
    gl.drawArrays(gl.TRIANGLES, 0, blade.count);
    gl.bindVertexArray(grid.vao);
    gl.uniform1f(U.line.yaw, yaw);
    gl.drawArrays(gl.LINES, 0, grid.count);
    gl.useProgram(dots.p);
    gl.uniform1f(U.dot.yaw, yaw);
    gl.uniform1f(U.dot.sweep, sweep);
    gl.uniform1f(U.dot.grow, grow);
    gl.bindVertexArray(lights.vao);
    gl.drawArrays(gl.POINTS, 0, lights.count);
  }

  function step(dt) {
    grow = Math.min(grow + dt / 1.5, 1);
    if (!paused) sweep = (sweep + dt * 0.9) % TAU;
    if (facing !== null) {
      const turn = ((-facing - yaw) % TAU + TAU * 1.5) % TAU - Math.PI;
      yaw += turn * Math.min(dt * 5, 1);
    } else if (!paused) yaw = (yaw + dt * 0.16) % TAU;
    let moved = false;
    for (let i = 0; i < on.length; i++) {
      const gap = wanted[i] - on[i];
      if (Math.abs(gap) > 0.004) { on[i] += gap * Math.min(dt * 9, 1); moved = true; }
    }
    if (moved) {
      gl.bindBuffer(gl.ARRAY_BUFFER, lights.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, on);
    }
    const turning = facing !== null && Math.abs(((-facing - yaw) % TAU + TAU * 1.5) % TAU - Math.PI) > 0.004;
    return !paused || moved || turning || grow < 1;
  }

  function tick(now) {
    raf = 0;
    if (dead || !visible || document.hidden) return;
    if (now - scrolledAt < 160 || now - last < FRAME - 3 || document.querySelector('dialog[open]')) { wake(); return; }
    const gap = now - last;
    last = now;
    const began = performance.now();
    const again = step(Math.min(gap, 50) / 1000);
    draw();
    stats.frames++;
    stats.cost += performance.now() - began;
    // Steady slow frames mean this device cannot afford the dome, so it leaves.
    if (gap < 250) gaps.push(gap);
    if (gaps.length === 90) {
      if (gaps.sort((a, b) => a - b)[45] > 30) { stop('slow'); return; }
      gaps.length = 0;
    }
    if (again) wake();
  }
  const wake = () => { if (!raf && !dead) raf = requestAnimationFrame(tick); };

  const onScroll = () => { scrolledAt = performance.now(); };
  const onLost = (ev) => { ev.preventDefault(); stop('lost'); };
  const seen = new IntersectionObserver(([x]) => { visible = x.isIntersecting; wake(); });
  const sized = new ResizeObserver(resize);
  const themed = new MutationObserver(() => { paintTones(); draw(); });
  addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', onLost);

  function stop(reason) {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf);
    seen.disconnect(); sized.disconnect(); themed.disconnect();
    removeEventListener('scroll', onScroll);
    document.removeEventListener('visibilitychange', wake);
    canvas.removeEventListener('webglcontextlost', onLost);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    onStop(reason);
  }

  paintTones();
  seen.observe(canvas);
  sized.observe(canvas);
  themed.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  wake();

  return {
    show(keep) { keep.forEach((k, i) => { wanted[i] = k ? 1 : 0; }); wake(); },
    face(az) { facing = az; wake(); },
    pause(value) { paused = value; wake(); },
    stop,
    stats,
  };
}
