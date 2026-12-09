import * as THREE from 'three';
import { MODEL_URL, loadModel, buildDots } from './dots/build.js';
import { createBust, createLight, createDust, fitCamera, ease } from './dots/scene.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const page = document.querySelector('.page');
const stage = page.querySelector('.stage');
const loader = page.querySelector('.loader');
const ring = loader.querySelector('.loader__ring');
const counter = loader.querySelector('.loader__count');
const label = loader.querySelector('.loader__label');

// ---- loader ring --------------------------------------------------------
const SVG = 'http://www.w3.org/2000/svg';
const dots = [];
for (let i = 0; i < 96; i++) {
  const a = (i / 96) * Math.PI * 2 - Math.PI / 2;
  const c = document.createElementNS(SVG, 'circle');
  c.setAttribute('cx', (92 * Math.cos(a)).toFixed(2));
  c.setAttribute('cy', (92 * Math.sin(a)).toFixed(2));
  c.setAttribute('r', '1.6');
  ring.appendChild(c);
  dots.push(c);
}
function setProgress(p) {
  dots.forEach((c, i) => c.toggleAttribute('data-on', i / 96 < p));
  const pct = Math.round(p * 100);
  counter.textContent = String(pct).padStart(3, '0');
  loader.setAttribute('aria-valuenow', pct);
}

// ---- renderer -------------------------------------------------------------
const dpr = Math.min(devicePixelRatio, 2);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(dpr);
renderer.setClearColor('#0f110d');
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

const light = createLight({ dpr });
const dust = createDust({ dpr, ink: '#c9d4b8' });
scene.add(dust, light);
let bust = null;

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  const { pxWorld } = fitCamera(camera, w, h);
  if (bust) bust.material.uniforms.uRingRadius.value = 92 * pxWorld;
}
addEventListener('resize', resize);
resize();

// ---- pointer --------------------------------------------------------------
const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -2.6);
const ndc = new THREE.Vector2();
const lightTarget = new THREE.Vector3(-1.4, 1.2, 1.6);
const lightPos = lightTarget.clone();
const head = new THREE.Vector2(), headTarget = new THREE.Vector2();
let pointerActive = false, lastTouch = 0;

function onPointer(e) {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  pointerActive = true;
  if (e.pointerType !== 'mouse') lastTouch = performance.now();
  else lastTouch = 0;
}
page.addEventListener('pointermove', onPointer);
page.addEventListener('pointerdown', onPointer);
page.addEventListener('pointerleave', () => { pointerActive = false; });

// ---- run ------------------------------------------------------------------
let start = 0, prev = 0, ready = false;
let lightOn = reduced ? 1 : 0, dustOn = reduced ? 1 : 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - prev) / 1000 || 0);
  prev = now;
  const t = (now - start) / 1000;
  const u = bust.material.uniforms;

  const assemble = reduced ? 1 : Math.min(1, t / 2.6);
  u.uAssemble.value = assemble;
  u.uTime.value = reduced ? 0 : t;
  dust.material.uniforms.uTime.value = reduced ? 0 : t;

  if (!ready && assemble > 0.55) { ready = true; page.dataset.phase = 'ready'; }

  if (!reduced) {
    lightOn += (Math.min(1, 1.6 * assemble) - lightOn) * ease(dt, 4);
    dustOn += (1 - dustOn) * ease(dt, 0.8);
  }
  light.material.uniforms.uOn.value = lightOn;
  dust.material.uniforms.uOn.value = dustOn;

  // shine: once, 2.34 s → 4.54 s
  if (!reduced && t >= 2.34 && t <= 4.54) {
    const s = (t - 2.34) / 2.2;
    u.uShine.value = 2.8 - (1 - (1 - s) ** 2) * 7.4;
  } else u.uShine.value = 99;

  // glint: from 4.6 s, every 4.2 s, 0.9 s long
  u.uGlint.value = -9;
  if (!reduced && t >= 4.6) {
    const k = (t - 4.6) % 4.2;
    if (k < 0.9) {
      const a = bust.userData.minX - 0.15, b = bust.userData.maxX + 0.15;
      u.uGlint.value = a + (b - a) * (k / 0.9);
    }
  }

  // light + head
  const touchIdle = lastTouch && now - lastTouch > 1500;
  if (pointerActive && !touchIdle) {
    ray.setFromCamera(ndc, camera);
    ray.ray.intersectPlane(plane, lightTarget);
    lightPos.lerp(lightTarget, reduced ? 1 : ease(dt, 5));
    headTarget.set(0.5 * ndc.x, 0.18 * ndc.y);
    if (!reduced) head.lerp(headTarget, ease(dt, 3));
  } else {
    const tt = reduced ? 0 : t;
    lightTarget.set(1.9 * Math.sin(0.45 * tt), 0.5 + 0.8 * Math.cos(0.33 * tt), 2.6);
    lightPos.lerp(lightTarget, reduced ? 1 : ease(dt, 5));
    headTarget.set(0.35 * Math.sin(0.45 * tt), 0.12 * Math.cos(0.33 * tt));
    if (!reduced) head.lerp(headTarget, ease(dt, 1.5));
  }
  u.uLight.value.copy(lightPos);
  light.material.uniforms.uLight.value.copy(lightPos);
  u.uHead.value.set(head.x, -head.y);

  renderer.render(scene, camera);
}

(async () => {
  try {
    const gltf = await loadModel(MODEL_URL, setProgress);
    const data = buildDots(gltf, 66000);
    bust = createBust(data, { dpr, ink: '#c9d4b8', blue: '#7fa8a3', cream: '#f0e5c8' });
    bust.userData.minX = data.minX;
    bust.userData.maxX = data.maxX;
    scene.add(bust);
    resize();
    setProgress(1);
    if (!reduced) await new Promise((r) => setTimeout(r, 380));
    start = prev = performance.now();
    requestAnimationFrame(frame);
  } catch (err) {
    console.warn(err);
    counter.textContent = 'Could not load';
    counter.style.fontSize = '18px';
    label.textContent = 'Refresh to try again';
  }
})();
