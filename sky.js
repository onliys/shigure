// 밤하늘 배경. 별 없이, 달빛을 받은 구름이 천천히 흐릅니다.
const VERTEX = `#version 300 es
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(corner * 4.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 resolution;
uniform float time;
out vec4 color;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float fbm(vec2 p) {
  float sum = 0.0;
  float size = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += noise(p) * size;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    size *= 0.5;
  }
  return sum;
}

float clouds(vec2 p) {
  p = vec2(p.x * 1.3 - time * 0.018, p.y * 2.6);
  p = mat2(0.82, 0.57, -0.57, 0.82) * p; // 잡음의 격자 결이 가로세로로 보이지 않게 기울입니다.
  vec2 warp = vec2(noise(p * 1.1 + time * 0.012), noise(p * 1.1 + 9.0 - time * 0.01));
  return smoothstep(0.42, 0.86, fbm(p + warp * 1.1));
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  vec2 p = vec2((uv.x - 0.5) * resolution.x / resolution.y, uv.y);

  vec3 sky = mix(vec3(0.105, 0.150, 0.235), vec3(0.040, 0.058, 0.118), smoothstep(0.0, 0.95, uv.y));

  // 달은 화면 밖 왼쪽 위에 있고 빛만 들어옵니다.
  vec2 moon = vec2(-0.5 * resolution.x / resolution.y, 1.12);
  float light = exp(-distance(p, moon) * 1.35);
  sky += vec3(0.10, 0.14, 0.22) * light;

  // 달 쪽으로 조금 옮겨 본 구름과 비교해 달을 향한 가장자리를 밝힙니다.
  float cloud = clouds(p);
  float shade = clouds(p + normalize(moon - p) * 0.07);
  float lit = clamp(cloud - shade * 0.75, 0.0, 1.0);
  vec3 body = mix(vec3(0.085, 0.115, 0.180), vec3(0.165, 0.215, 0.315), 0.35 + light);
  vec3 result = mix(sky, body, cloud * 0.75) + vec3(0.17, 0.22, 0.31) * lit * (0.3 + light * 1.3);

  // 어두운 그라데이션에 띠가 생기지 않게 아주 약한 잡음을 섞습니다.
  color = vec4(result + (hash(gl_FragCoord.xy + 0.5) - 0.5) / 255.0 * 1.5, 1.0);
}`;

const canvas = document.getElementById('sky');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
const still = matchMedia('(prefers-reduced-motion: reduce)');

function start() {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(shader));
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    canvas.remove(); // CSS 그라데이션만 남깁니다.
    return;
  }
  gl.useProgram(program);
  const resolution = gl.getUniformLocation(program, 'resolution');
  const time = gl.getUniformLocation(program, 'time');
  const offset = Math.random() * 500; // 열 때마다 구름 모양이 다릅니다.
  let last = -Infinity;

  function frame(now) {
    if (!still.matches) requestAnimationFrame(frame);
    // 구름은 느려서 초당 30번이면 충분합니다.
    if (!still.matches && now - last < 32) return;
    last = now;
    if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
      canvas.width = innerWidth;
      canvas.height = innerHeight;
      gl.viewport(0, 0, innerWidth, innerHeight);
    }
    gl.uniform2f(resolution, canvas.width, canvas.height);
    gl.uniform1f(time, offset + now / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  still.addEventListener('change', () => still.matches || requestAnimationFrame(frame));
  addEventListener('resize', () => still.matches && requestAnimationFrame(frame));
  requestAnimationFrame(frame);
}

if (gl) start();
else canvas.remove();
