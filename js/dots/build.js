// Turns the bust GLB into 66,000 dots: even-density bust, dense leaf sprig,
// and a fitted wraparound visor. Shared by noa.html and the SketchBrand page.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';

export const MODEL_URL =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261115_071021_742152ba-5554-4270-9dc5-286bcff36a1a.glb';

// Used when the model host can't be reached (e.g. sandboxed previews):
// a model.json (glTF JSON) or .glb placed next to index.html.
export const FALLBACK_URL = new URL('../../model.json', import.meta.url).href;

/** Load the bust, trying the fallback file if the main URL fails. */
export function loadBust(onProgress) {
  return loadModel(MODEL_URL, onProgress).catch(() => loadModel(FALLBACK_URL, onProgress));
}

export const PART = { BUST: 1, LEAF: 2, FRAME: 3, LENS: 4 };

/** Stream the GLB so the loader can show true byte progress, then parse it. */
export async function loadModel(url, onProgress = () => {}) {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok || !res.body) throw new Error(`Model request failed: ${res.status}`);
  const total = Number(res.headers.get('Content-Length')) || 0;
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress(total ? Math.min(1, received / total) : Math.min(0.95, received / 1.5e6));
  }
  const buf = new Uint8Array(received);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
  return new Promise((resolve, reject) =>
    new GLTFLoader().parse(toGlb(buf), '', resolve, reject));
}

// A glTF JSON file with its buffer embedded as a data URI is repacked as a
// binary GLB in memory, so no data: URL has to be fetched.
function toGlb(bytes) {
  if (String.fromCharCode(...bytes.subarray(0, 4)) === 'glTF') return bytes.buffer;
  const json = JSON.parse(new TextDecoder().decode(bytes));
  const uri = json.buffers?.[0]?.uri || '';
  if (!uri.startsWith('data:')) return bytes.buffer;
  const bin = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  delete json.buffers[0].uri;
  let jb = new TextEncoder().encode(JSON.stringify(json));
  const jl = (jb.length + 3) & ~3, bl = (bin.length + 3) & ~3;
  const out = new Uint8Array(12 + 8 + jl + 8 + bl);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jl); out.set(jb, 20);
  dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004e4942, true);
  out.set(bin, 28 + jl);
  return out.buffer;
}

function shuffle(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = (rnd() * (i + 1)) | 0;
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

const isLeaf = (x, y, z) =>
  x > 0.13 && y > 0.6 && (x - 0.02) ** 2 + (z + 0.06) ** 2 > 0.035;

/**
 * Build the dot cloud.
 * Returns typed arrays (world space) plus the x-range of non-bust dots.
 */
export function buildDots(gltf, total = 66000, rnd = Math.random) {
  gltf.scene.updateMatrixWorld(true);
  let mesh = null;
  gltf.scene.traverse((o) => { if (!mesh && o.isMesh) mesh = o; });
  if (!mesh) throw new Error('No mesh in model');

  const geom = mesh.geometry.clone();
  geom.applyMatrix4(mesh.matrixWorld);
  if (!geom.attributes.normal) geom.computeVertexNormals();
  const sampler = new MeshSurfaceSampler(new THREE.Mesh(geom)).setRandomGenerator(rnd).build();

  // ---- candidates -------------------------------------------------------
  const C = total * 5;
  const cp = new Float32Array(C * 3);
  const cn = new Float32Array(C * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < C; i++) {
    sampler.sample(p, n);
    cp[i * 3] = p.x; cp[i * 3 + 1] = p.y; cp[i * 3 + 2] = p.z;
    cn[i * 3] = n.x; cn[i * 3 + 1] = n.y; cn[i * 3 + 2] = n.z;
  }

  // Output (model units first, transformed at the end)
  const pos = new Float32Array(total * 3);
  const nrm = new Float32Array(total * 3);
  const part = new Float32Array(total);
  let count = 0;
  const push = (x, y, z, nx, ny, nz, pt) => {
    if (count >= total) return;
    const k = count * 3;
    pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
    const l = Math.hypot(nx, ny, nz) || 1;
    nrm[k] = nx / l; nrm[k + 1] = ny / l; nrm[k + 2] = nz / l;
    part[count++] = pt;
  };

  // ---- visor --------------------------------------------------------------
  const HX0 = -0.32, HY0 = 0.2, HC = 0.01;
  const HW = Math.round(0.64 / HC) + 1, HH = Math.round(0.25 / HC) + 1;
  const hmap = new Float32Array(HW * HH).fill(-Infinity);
  for (let i = 0; i < C; i++) {
    const x = cp[i * 3], y = cp[i * 3 + 1], z = cp[i * 3 + 2];
    if (cn[i * 3 + 2] < 0.2 || x < -0.32 || x > 0.32 || y < 0.2 || y > 0.45) continue;
    const cx = Math.floor((x - HX0) / HC), cy = Math.floor((y - HY0) / HC);
    const k = cy * HW + cx;
    if (z > hmap[k]) hmap[k] = z;
  }
  const faceH = (x, y) => {
    const cx = Math.floor((x - HX0) / HC), cy = Math.floor((y - HY0) / HC);
    let m = -Infinity;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const X = cx + dx, Y = cy + dy;
      if (X < 0 || Y < 0 || X >= HW || Y >= HH) continue;
      const v = hmap[Y * HW + X];
      if (v > m) m = v;
    }
    return m;
  };

  const W = 0.215, CL = 0.028;
  const topY = (x) => 0.378 - 0.022 * (x / W) ** 2;
  const lowY = (x) => 0.282 + 0.032 * Math.exp(-((x / 0.034) ** 2)) + 0.026 * (x / W) ** 4;

  let front = -Infinity;
  for (let x = -0.06; x <= 0.0601; x += 0.01)
    for (let y = 0.3; y <= 0.3601; y += 0.01) front = Math.max(front, faceH(x, y));
  if (!isFinite(front)) front = 0.36;
  front += CL;

  let wrap = Infinity;
  for (let x = -W; x <= W + 1e-6; x += 0.01) {
    if (Math.abs(x) < 0.05) continue;
    let need = -Infinity;
    for (let y = lowY(x); y <= topY(x) + 1e-6; y += 0.01) need = Math.max(need, faceH(x, y));
    if (!isFinite(need)) continue;
    wrap = Math.min(wrap, (front - need - 0.7 * CL) / (x * x));
  }
  if (!isFinite(wrap) || wrap <= 0) wrap = 2.4;

  const zOf = (x) => front - wrap * x * x;
  const j = () => (rnd() - 0.5) * 0.003;
  const visor = (x, y, z, pt) => push(x + j(), y + j(), z + j(), 2 * wrap * x, 0, 1, pt);

  for (let i = 0; i < 950; i++) {
    const x = (rnd() * 2 - 1) * W;
    visor(x, topY(x) - 0.016 * rnd() ** 2, zOf(x) + 0.004, PART.FRAME);
  }
  for (let i = 0; i < 380; i++) {
    const x = (rnd() * 2 - 1) * W;
    visor(x, lowY(x), zOf(x) + 0.002, PART.FRAME);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 70; i++) {
    const x = s * W, y = lowY(x) + rnd() * (topY(x) - lowY(x));
    visor(x, y, zOf(x) + 0.002, PART.FRAME);
  }
  for (let i = 0; i < 1500; i++) {
    const x = (rnd() * 2 - 1) * W;
    const y = lowY(x) + rnd() * (topY(x) - lowY(x));
    visor(x, y, zOf(x), PART.LENS);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 70; i++) {
    const t = rnd();
    const x = s * (W + 0.03 * t), z = zOf(W) - 0.15 * t;
    push(x + j(), topY(W) - 0.008 + j(), z + j(), s, 0, 0.2, PART.FRAME);
  }

  // ---- leaves --------------------------------------------------------------
  const leafIdx = [], bustIdx = [];
  for (let i = 0; i < C; i++) {
    (isLeaf(cp[i * 3], cp[i * 3 + 1], cp[i * 3 + 2]) ? leafIdx : bustIdx).push(i);
  }
  const leafKeep = Math.min(Math.floor(leafIdx.length * 0.6), total - count);
  for (let k = 0; k < leafKeep; k++) {
    const i = leafIdx[k];
    push(cp[i * 3], cp[i * 3 + 1], cp[i * 3 + 2], cn[i * 3], cn[i * 3 + 1], cn[i * 3 + 2], PART.LEAF);
  }

  // ---- voxel-thinned bust -------------------------------------------------
  const need = total - count;
  const V = 0.022;
  const vkey = (x, y, z) =>
    (Math.floor((x + 2) / V)) + (Math.floor((y + 2) / V)) * 256 + (Math.floor((z + 2) / V)) * 65536;
  const vcount = new Map();
  const keys = new Int32Array(bustIdx.length);
  for (let k = 0; k < bustIdx.length; k++) {
    const i = bustIdx[k];
    const key = vkey(cp[i * 3], cp[i * 3 + 1], cp[i * 3 + 2]);
    keys[k] = key;
    vcount.set(key, (vcount.get(key) || 0) + 1);
  }
  const counts = [...vcount.values()];
  const target = 1.8 * need;
  let lo = 1, hi = Math.max(...counts);
  const capSum = (cap) => counts.reduce((s, c) => s + Math.min(c, cap), 0);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (capSum(mid) >= target) hi = mid; else lo = mid + 1;
  }
  const cap = lo;
  const seen = new Map();
  const pool = [];
  for (let k = 0; k < bustIdx.length; k++) {
    const s = seen.get(keys[k]) || 0;
    if (s < cap) { pool.push(bustIdx[k]); seen.set(keys[k], s + 1); }
  }
  shuffle(pool, rnd);
  for (let k = 0; count < total; k++) {
    const i = pool[k % pool.length];
    push(cp[i * 3], cp[i * 3 + 1], cp[i * 3 + 2], cn[i * 3], cn[i * 3 + 1], cn[i * 3 + 2], PART.BUST);
  }

  // ---- depth values (ridge / thin) ----------------------------------------
  const R = 0.03, R2 = R * R;
  const half = C >> 1;
  const gkey = (x, y, z) =>
    (Math.floor((x + 2) / R)) + (Math.floor((y + 2) / R)) * 512 + (Math.floor((z + 2) / R)) * 262144;
  const grid = new Map();
  for (let i = 0; i < half; i++) {
    const key = gkey(cp[i * 3], cp[i * 3 + 1], cp[i * 3 + 2]);
    let a = grid.get(key);
    if (!a) grid.set(key, (a = []));
    a.push(i);
  }
  const ridge = new Float32Array(total);
  const ncount = new Float32Array(total);
  for (let d = 0; d < total; d++) {
    const x = pos[d * 3], y = pos[d * 3 + 1], z = pos[d * 3 + 2];
    const gx = Math.floor((x + 2) / R), gy = Math.floor((y + 2) / R), gz = Math.floor((z + 2) / R);
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const a = grid.get((gx + dx) + (gy + dy) * 512 + (gz + dz) * 262144);
      if (!a) continue;
      for (let q = 0; q < a.length; q++) {
        const i = a[q];
        const ox = cp[i * 3] - x, oy = cp[i * 3 + 1] - y, oz = cp[i * 3 + 2] - z;
        if (ox * ox + oy * oy + oz * oz > R2) continue;
        sx += ox; sy += oy; sz += oz; c++;
      }
    }
    ncount[d] = c;
    ridge[d] = c ? -((sx * nrm[d * 3] + sy * nrm[d * 3 + 1] + sz * nrm[d * 3 + 2]) / c) / R : 0;
  }
  const absSorted = Float32Array.from(ridge, Math.abs).sort();
  const p90 = absSorted[Math.floor(total * 0.9)] || 1;
  const median = Float32Array.from(ncount).sort()[total >> 1] || 1;
  const shade = new Float32Array(total * 2);
  for (let d = 0; d < total; d++) {
    shade[d * 2] = Math.max(-1, Math.min(1, ridge[d] / p90));
    shade[d * 2 + 1] = Math.max(0, Math.min(1, 1 - ncount[d] / (0.55 * median)));
  }

  // ---- to world space -----------------------------------------------------
  const rand = new Float32Array(total);
  let minX = Infinity, maxX = -Infinity;
  for (let d = 0; d < total; d++) {
    pos[d * 3] *= 2.8;
    pos[d * 3 + 1] = pos[d * 3 + 1] * 2.8 - 0.68;
    pos[d * 3 + 2] *= 2.8;
    rand[d] = rnd();
    if (part[d] !== PART.BUST) {
      minX = Math.min(minX, pos[d * 3]);
      maxX = Math.max(maxX, pos[d * 3]);
    }
  }
  geom.dispose();
  return { count: total, position: pos, normal: nrm, part, rand, shade, minX, maxX };
}
