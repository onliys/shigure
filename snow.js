// 눈 내리는 효과. 눈송이마다 거리, 결정 모양, 회전이 다르고 초점이 맞는 거리에서만 결정이 또렷합니다.
// 먼 눈은 그림 뒤(#snow-back), 가까운 눈은 그림 앞(#snow-front) 캔버스에 그립니다.

const NEAR = 1;
const FAR = 10;
const FOCUS = 2.6;
const SPLIT = 4.2; // 이보다 멀면 그림 뒤로 지나갑니다.
const FLOATS = 8;

const VERTEX = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 place; // x, y, 거리, 크기
layout(location = 2) in vec4 look;  // 모양, 회전, 기울기, 낙하 속도 (모두 0~1)
uniform vec2 resolution;
uniform vec2 travel; // 지금까지 바람에 밀린 거리와 떨어진 거리
uniform float time;
out vec2 p;
out float blur;
flat out float seed;
flat out float glint;
flat out float strength;

void main() {
  float z = place.z;
  float aspect = resolution.x / resolution.y;
  float radius = place.w / z;
  float defocus = 1.0 / z - 1.0 / ${FOCUS.toFixed(2)};
  float circle = defocus > 0.0 ? defocus * 0.04 : -defocus * 0.003;
  float reach = radius + circle + 1.5 / resolution.y;
  blur = (circle + 0.75 / resolution.y) / radius;

  // 흔들리며 떨어지고, 화면 밖으로 나가면 반대쪽에서 다시 들어옵니다.
  float phase = look.x * 40.0;
  float sway = 0.07 * sin(time * (0.5 + look.y * 0.6) + phase) + 0.03 * sin(time * 1.7 + phase * 1.7);
  vec2 span = vec2(aspect, 1.0) + 2.0 * reach;
  vec2 moved = vec2(travel.x + sway, travel.y * (0.75 + look.w * 0.5)) / z;
  vec2 at = fract(place.xy + moved / span) * span - reach;

  float spin = look.y * 6.2832 + time * (look.z - 0.5) * 1.1;
  float tumble = time * (0.35 + look.w * 0.7) + phase;
  float tilt = mix(max(abs(cos(tumble)), 0.3), 1.0, smoothstep(0.2, 0.9, blur));
  vec2 q = corner * vec2(1.0, tilt);
  q = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * q;
  at += q * reach;

  p = corner * reach / radius;
  seed = look.x;
  glint = pow(abs(sin(tumble * 1.3 + 0.6)), 24.0);
  strength = mix(1.0, 0.7, smoothstep(${SPLIT.toFixed(2)}, ${FAR.toFixed(2)}, z));
  gl_Position = vec4(at.x / aspect * 2.0 - 1.0, 1.0 - at.y * 2.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 p;
in float blur;
flat in float seed;
flat in float glint;
flat in float strength;
out vec4 color;

float hash(float n) { return fract(sin(n * 127.1 + seed * 311.7) * 43758.5453); }

float line(vec2 q, vec2 a, vec2 b) {
  vec2 ab = b - a;
  return length(q - a - ab * clamp(dot(q - a, ab) / dot(ab, ab), 0.0, 1.0));
}

// 육각 대칭으로 접은 뒤 줄기 하나와 곁가지만 그립니다.
float crystal(vec2 q) {
  const float SECTOR = 1.0471976;
  float angle = abs(mod(atan(q.y, q.x) + SECTOR * 0.5, SECTOR) - SECTOR * 0.5);
  q = length(q) * vec2(cos(angle), sin(angle));

  float d = line(q, vec2(0.0), vec2(0.95, 0.0)) - mix(0.055, 0.03, q.x);
  for (int i = 0; i < 5; i++) {
    float n = float(i);
    float x = 0.24 + 0.15 * n + 0.05 * hash(n + 9.0);
    float size = min(x * 0.88, (1.0 - x) * 0.85 + 0.07) * mix(0.35, 1.0, hash(n + 1.0));
    d = min(d, line(q, vec2(x, 0.0), vec2(x, 0.0) + vec2(0.5, 0.866) * size) - 0.026);
  }
  float plate = dot(q, vec2(0.866, 0.5)) - mix(0.08, 0.3, hash(20.0));
  return min(d, max(plate, -plate - 0.05));
}

void main() {
  float r = length(p);
  float sharp = 1.0 - smoothstep(0.12, 0.6, blur);
  float alpha = 0.0;
  vec3 tint = vec3(0.90, 0.96, 1.0);

  // 기울어져 납작해진 결정도 계단지지 않게, 실제 픽셀 간격만큼 가장자리를 부드럽게 합니다.
  float d = crystal(p);
  float soften = max(blur, fwidth(d) * 0.9);

  if (sharp > 0.0) {
    float ice = smoothstep(soften, -soften, d);
    float haze = 0.16 * smoothstep(1.0, 0.1, r);
    alpha = max(ice * 0.95, haze) * sharp;
    tint = mix(vec3(0.70, 0.87, 1.0), vec3(0.88, 0.96, 1.0), clamp(ice * (0.55 + 0.45 * smoothstep(0.0, -0.04, d)) + glint, 0.0, 1.0));
  }
  if (sharp < 1.0) {
    // 초점이 나간 눈은 가장자리가 부드러운 빛망울이 됩니다.
    float edge = 0.75 + blur;
    float soft = min(blur, 0.9) + 0.15;
    float disc = smoothstep(edge, edge - soft, r) * (0.85 + 0.15 * smoothstep(0.3 * edge, 0.9 * edge, r));
    alpha += disc * min(0.85, 0.75 / ((0.6 + blur) * (0.6 + blur))) * (1.0 - sharp);
  }

  alpha = min(alpha * strength * (1.0 + glint * 0.4 * sharp), 1.0);
  color = vec4(tint * alpha, alpha);
}`;

function createLayer(canvas, flakes) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(shader));
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(flakes.flat()), gl.STATIC_DRAW);
  for (const [location, offset] of [[1, 0], [2, 16]]) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 4, gl.FLOAT, false, FLOATS * 4, offset);
    gl.vertexAttribDivisor(location, 1);
  }

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const [resolution, travel, time] = ['resolution', 'travel', 'time'].map(uniform);

  return (state) => {
    const ratio = Math.min(devicePixelRatio, 2);
    const width = Math.round(innerWidth * ratio);
    const height = Math.round(innerHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(resolution, width, height);
    gl.uniform2f(travel, state.drift, state.fall);
    gl.uniform1f(time, state.time);
    // 화면이 좁으면 그만큼 적게 그려 빽빽함을 맞춥니다.
    const share = Math.min(1, Math.max(0.3, width / height / 2));
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(flakes.length * share));
  };
}

const { random, cbrt } = Math;
const flakes = Array.from({ length: 450 }, () => {
  const depth = cbrt(NEAR ** 3 + (FAR ** 3 - NEAR ** 3) * random() ** 1.15);
  return [random(), random(), depth, 0.017 + 0.017 * random() ** 2, random(), random(), random(), random()];
});
const layers = [
  createLayer(document.getElementById('snow-back'), flakes.filter((f) => f[2] >= SPLIT)),
  createLayer(document.getElementById('snow-front'), flakes.filter((f) => f[2] < SPLIT)),
].filter(Boolean);

const state = { time: 0, drift: 0, fall: 0 };
let last = 0;

function frame(now) {
  const step = Math.min((now - last) / 1000, 0.05);
  last = now;
  state.time += step;
  const t = state.time;
  state.drift += step * (0.1 * Math.sin(t * 0.13) + 0.07 * Math.sin(t * 0.37 + 1) + 0.05);
  state.fall += step * 0.3;
  for (const draw of layers) draw(state);
  if (!still.matches) requestAnimationFrame(frame);
}

// 기기에서 애니메이션을 꺼 둔 사람에게는 멈춘 눈을 보여줍니다.
const still = matchMedia('(prefers-reduced-motion: reduce)');
still.addEventListener('change', () => requestAnimationFrame(frame));
addEventListener('resize', () => still.matches && requestAnimationFrame(frame));
requestAnimationFrame(frame);
