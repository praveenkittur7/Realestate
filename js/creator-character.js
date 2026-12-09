// The "For creators" character: the 66,000-dot bust, assembled by scroll.
// Scrolling into the section pulls the dots from a ring into the figure;
// scrolling back out unwinds them again. The cursor is a light she follows.
import * as THREE from 'three';
import { MODEL_URL, loadModel, buildDots } from './dots/build.js';
import { createBust, createLight, createDust, fitCamera, ease } from './dots/scene.js';

const stage = document.querySelector('[data-character]');
const section = document.querySelector('[data-creators]');
if (stage && section) init();

function init() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const counter = stage.querySelector('[data-char-count]');
  let started = false;

  // Start downloading once the section is getting close.
  const near = new IntersectionObserver((e) => {
    if (e[0].isIntersecting && !started) { started = true; near.disconnect(); boot(); }
  }, { rootMargin: '120% 0px' });
  near.observe(section);

  async function boot() {
    let data;
    try {
      const gltf = await loadModel(MODEL_URL, (p) => {
        counter.textContent = String(Math.round(p * 100)).padStart(3, '0');
      });
      counter.textContent = '100';
      // let the counter paint before the (synchronous) sampling work
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
      data = buildDots(gltf, 66000);
    } catch (err) {
      console.warn(err);
      counter.textContent = 'Could not load';
      counter.style.fontSize = '16px';
      return;
    }
    run(data, reduced);
  }

  function run(data, reduced) {
    const dpr = Math.min(devicePixelRatio, 2);
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(dpr);
    renderer.setClearColor('#111111');
    stage.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    const bust = createBust(data, { dpr, ink: '#d2e6b4', blue: '#a8f05c', cream: '#f6ffe6' });
    const light = createLight({ dpr, tint: '#e9ffc9' });
    const dust = createDust({ dpr, ink: '#c9e6a0', count: 500 });
    scene.add(dust, bust, light);
    const u = bust.material.uniforms;

    let w = 1, h = 1;
    const resize = () => {
      const r = stage.getBoundingClientRect();
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      renderer.setSize(w, h, false);
      const { pxWorld } = fitCamera(camera, w, h);
      u.uRingRadius.value = Math.min(w, h) * 0.36 * pxWorld;
    };
    new ResizeObserver(resize).observe(stage);
    resize();

    // pointer → light + head
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -2.6);
    const ndc = new THREE.Vector2();
    const lightTarget = new THREE.Vector3(-1.4, 1.2, 1.6);
    const lightPos = lightTarget.clone();
    const head = new THREE.Vector2(), headTarget = new THREE.Vector2();
    let pointer = false, lastTouch = 0;
    section.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ndc.clampScalar(-1.6, 1.6);
      pointer = true;
      lastTouch = e.pointerType === 'mouse' ? 0 : performance.now();
    });
    section.addEventListener('pointerleave', () => { pointer = false; });

    // render only while on screen
    let visible = false;
    new IntersectionObserver((e) => { visible = e[0].isIntersecting; }).observe(stage);

    let assemble = reduced ? 1 : 0;
    let lightOn = reduced ? 1 : 0, dustOn = reduced ? 1 : 0;
    let shineAt = -1, prev = performance.now();
    const t0 = prev;

    function scrollProgress() {
      const r = section.getBoundingClientRect();
      // 0 when the section's top meets the bottom of the screen,
      // 1 once it has risen to 20% from the top.
      return Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight * 0.8)));
    }

    function frame(now) {
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (!visible) return;
      const t = (now - t0) / 1000;

      if (!reduced) assemble += (scrollProgress() - assemble) * ease(dt, 5);
      u.uAssemble.value = assemble;
      u.uTime.value = reduced ? 0 : t;
      dust.material.uniforms.uTime.value = reduced ? 0 : t;

      const ready = assemble > 0.55;
      stage.classList.toggle('is-ready', ready);
      if (!reduced) {
        lightOn += (Math.min(1, 1.6 * assemble) - lightOn) * ease(dt, 4);
        dustOn += ((ready ? 1 : 0.3) - dustOn) * ease(dt, 0.8);
      }
      light.material.uniforms.uOn.value = lightOn;
      dust.material.uniforms.uOn.value = dustOn;

      // one shine sweep each time she finishes assembling
      if (assemble > 0.97 && shineAt < 0) shineAt = t;
      if (assemble < 0.5) shineAt = -1;
      const s = shineAt < 0 ? 2 : (t - shineAt) / 2.2;
      u.uShine.value = !reduced && s <= 1 ? 2.8 - (1 - (1 - s) ** 2) * 7.4 : 99;

      // glint across the visor and leaves every 4.2 s
      u.uGlint.value = -9;
      if (!reduced && shineAt >= 0 && t - shineAt > 2.3) {
        const k = (t - shineAt - 2.3) % 4.2;
        if (k < 0.9) {
          const a = data.minX - 0.15, b = data.maxX + 0.15;
          u.uGlint.value = a + (b - a) * (k / 0.9);
        }
      }

      const touchIdle = lastTouch && now - lastTouch > 1500;
      if (pointer && !touchIdle) {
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
    requestAnimationFrame(frame);
  }
}
