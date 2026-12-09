// Shaders and Points objects for the dot bust, the cursor light and the dust.
import * as THREE from 'three';

// Colours are written straight to the canvas, so keep three.js from
// converting them to linear space.
THREE.ColorManagement.enabled = false;

const BUST_VERT = /* glsl */ `
uniform float uTime, uAssemble, uSize, uGlint, uShine;
uniform vec2 uHead;
uniform vec3 uLight, uRingCenter;
uniform float uRingRadius;
attribute float aRand, aPart;
attribute vec2 aShade;
varying float vB, vA, vShine, vGlint, vLens;

mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }

void main(){
  // 1. head turn about the neck pivot
  float head = smoothstep(-1.3, -0.6, position.y);
  mat3 R = rotY(uHead.x * (0.25 + 0.75 * head)) * rotX(uHead.y * head);
  vec3 pivot = vec3(0., -1., 0.);
  vec3 home = R * (position - pivot) + pivot;
  vec3 n = normalize(R * normal);

  // 2. breathing
  home += n * sin(uTime * 1.4 + aRand * 60.) * 0.006;

  // 3. entrance from the ring
  float r2 = fract(sin(aRand * 91.7) * 43758.5453);
  float t = clamp((uAssemble - aRand * 0.45) / 0.55, 0., 1.);
  float e = t < 0.5 ? 4. * t * t * t : 1. - pow(-2. * t + 2., 3.) / 2.;
  float ang = aRand * 6.28318530718;
  vec3 start = uRingCenter + vec3(sin(ang), cos(ang), 0.) * uRingRadius * (1. + (r2 - 0.5) * 0.06);
  vec3 p = mix(start, home, e)
         + vec3(sin(aRand * 40. + uTime * 0.3), cos(aRand * 31.), 0.9 + r2 * 1.4) * sin(e * 3.14159265) * 0.45;

  // 4. light terms
  vec3 toLight = uLight - p;
  float lit = max(dot(n, normalize(toLight)), 0.) / (1. + dot(toLight, toLight) * 0.32);
  float key = max(dot(n, normalize(vec3(-0.5, 0.6, 0.7))), 0.);
  float facing = normalize(mat3(viewMatrix) * n).z;
  float rim = pow(1. - abs(facing), 3.);

  // 5. brightness
  float b = 0.3 + key * 0.22 + lit * 1.5 + rim * 0.14;
  b *= mix(0.55, 1., smoothstep(-0.3, 0.25, facing));

  // 6. depth
  float ridge = aShade.x;
  b *= ridge > 0. ? 1. + ridge * 0.7 : 1. + ridge * 0.5;
  b += aShade.y * (0.26 + key * 0.3);

  // 7. parts
  float isLeaf = step(1.5, aPart) * step(aPart, 2.5);
  float isVisor = step(2.5, aPart);
  float isLens = step(3.5, aPart);
  b *= mix(1., 0.9, isLeaf);
  b *= mix(1., 0.78, isVisor);
  b *= mix(1., 0.7, isLens);
  b *= 0.7 + r2 * 0.5;

  // 8. glint (leaf + visor only)
  float glint = step(1.5, aPart) * smoothstep(0.09, 0., abs(position.x - uGlint));
  b += glint * 1.2;

  // 9. shine band
  float band = home.y - home.x * 0.5 - uShine;
  float shine = exp(-band * band * 4.);
  b += shine * 1.3;

  vB = b; vA = mix(0.75, 1., e); vShine = shine; vGlint = glint; vLens = isLens;

  vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.45 + r2 * r2 * 1.3) * (1. + shine * 0.6) / -mv.z;
}`;

const BUST_FRAG = /* glsl */ `
uniform vec3 uInk, uBlue, uCream;
uniform float uFade;
varying float vB, vA, vShine, vGlint, vLens;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float r2 = dot(c, c);
  if (r2 > 0.25) discard;
  float a = exp(-16. * r2) * vA * uFade;
  vec3 ink = mix(uInk, uCream, vShine * 0.6);
  ink = mix(ink, uBlue, vLens * 0.6);
  ink = mix(ink, uBlue, vGlint * 0.7);
  gl_FragColor = vec4(ink * vB * a, 1.);
}`;

const LIGHT_VERT = /* glsl */ `
uniform vec3 uLight; uniform float uOn, uSize;
void main(){
  vec4 mv = viewMatrix * vec4(uLight, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * uOn / -mv.z;
}`;
const LIGHT_FRAG = /* glsl */ `
uniform float uOn; uniform vec3 uTint;
void main(){
  float r = length(gl_PointCoord - 0.5) * 2.;
  if (r > 1.) discard;
  float core = smoothstep(0.14, 0.08, r);
  float glow = exp(-4. * r) * 0.45 + exp(-12. * r) * 0.7;
  gl_FragColor = vec4(mix(uTint, vec3(1.), core) * (core + glow) * uOn, 1.);
}`;

const DUST_VERT = /* glsl */ `
uniform float uTime, uSize, uOn;
attribute float aRand;
varying float vB;
void main(){
  vec3 p = position;
  p.y = mod(p.y + 6. + uTime * (0.03 + aRand * 0.05), 12.) - 6.;
  p.x += sin(uTime * 0.2 + aRand * 40.) * 0.15;
  vec4 mv = viewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.5 + aRand) / -mv.z;
  vB = (0.1 + aRand * 0.18) * uOn;
}`;
const DUST_FRAG = /* glsl */ `
uniform vec3 uInk; varying float vB;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float r2 = dot(c, c);
  if (r2 > 0.25) discard;
  gl_FragColor = vec4(uInk * vB * exp(-16. * r2), 1.);
}`;

const common = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending };

export function createBust(data, { dpr, ink, blue, cream }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3));
  g.setAttribute('aRand', new THREE.BufferAttribute(data.rand, 1));
  g.setAttribute('aPart', new THREE.BufferAttribute(data.part, 1));
  g.setAttribute('aShade', new THREE.BufferAttribute(data.shade, 2));
  const mat = new THREE.ShaderMaterial({
    ...common,
    vertexShader: BUST_VERT,
    fragmentShader: BUST_FRAG,
    uniforms: {
      uTime: { value: 0 }, uAssemble: { value: 0 }, uSize: { value: 26 * dpr },
      uGlint: { value: -9 }, uShine: { value: 99 }, uHead: { value: new THREE.Vector2() },
      uLight: { value: new THREE.Vector3(-1.4, 1.2, 1.6) },
      uRingCenter: { value: new THREE.Vector3(0, -0.15, 0) }, uRingRadius: { value: 1 },
      uInk: { value: new THREE.Color(ink) }, uBlue: { value: new THREE.Color(blue) },
      uCream: { value: new THREE.Color(cream) }, uFade: { value: 1 },
    },
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return pts;
}

export function createLight({ dpr, tint = '#ffffff' }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
  const mat = new THREE.ShaderMaterial({
    ...common,
    vertexShader: LIGHT_VERT,
    fragmentShader: LIGHT_FRAG,
    uniforms: {
      uLight: { value: new THREE.Vector3(-1.4, 1.2, 1.6) }, uOn: { value: 0 },
      uSize: { value: 240 * dpr }, uTint: { value: new THREE.Color(tint) },
    },
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return pts;
}

export function createDust({ dpr, ink, count = 900, rnd = Math.random }) {
  const pos = new Float32Array(count * 3);
  const r = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rnd() * 18 - 9;
    pos[i * 3 + 1] = rnd() * 12 - 6;
    pos[i * 3 + 2] = rnd() * 8 - 6;
    r[i] = rnd();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRand', new THREE.BufferAttribute(r, 1));
  const mat = new THREE.ShaderMaterial({
    ...common,
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    uniforms: {
      uTime: { value: 0 }, uSize: { value: 22 * dpr }, uOn: { value: 0 },
      uInk: { value: new THREE.Color(ink) },
    },
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return pts;
}

/** Camera fit from the spec: view is 4.7 units tall (wider on narrow screens). */
export function fitCamera(camera, w, h) {
  const tan15 = Math.tan(THREE.MathUtils.degToRad(15));
  const aspect = w / h;
  const dist = Math.max(2.35 / tan15, 1.7 / (tan15 * aspect));
  camera.aspect = aspect;
  camera.position.set(0, -0.15, dist);
  camera.lookAt(0, -0.15, 0);
  camera.updateProjectionMatrix();
  return { dist, pxWorld: (2 * dist * tan15) / h };
}

export const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
