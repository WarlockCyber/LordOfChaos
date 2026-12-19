// Renders snapshot images of every 3D unit model into public/models/snaps/.
// The game view uses these images as the sprite fallback while the glTF model
// is still loading (or when a model asset is unavailable), so a unit never
// appears as the old flat pixel-art sprite.
//
// Run: node scripts/render-unit-snapshots.mjs
// Requires /usr/bin/chromium (headless WebGL via SwiftShader).
import { chromium } from 'playwright-core';
import http from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = join(ROOT, 'public', 'models', 'snaps');
const SIZE = 192;

function parseModels() {
  const src = readFileSync(join(ROOT, 'src', 'render', 'models.ts'), 'utf8');
  const assets = {};
  for (const m of src.matchAll(/([A-Za-z_]\w*):\s*\{\s*file:\s*'([^']+)',\s*height:\s*([\d.]+)/g)) {
    assets[m[1]] = { file: m[2], height: Number(m[3]) };
  }
  const block = src.slice(src.indexOf('export const UNIT_MODELS'), src.indexOf('function resolveUrl'));
  const units = {};
  for (const m of block.matchAll(/([A-Za-z_]\w*):\s*\{\s*asset:\s*'([A-Za-z_]\w*)'/g)) {
    units[m[1]] = m[2];
  }
  const list = [];
  for (const key of [...new Set(Object.values(units))]) {
    const def = assets[key];
    if (!def) throw new Error(`No MODEL_ASSETS entry for unit model asset "${key}"`);
    list.push({ key, file: def.file, height: def.height });
  }
  return list;
}

const PAGE_HTML = `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<script type="importmap">
{ "imports": { "three": "/three/build/three.module.js", "three/addons/": "/three/examples/jsm/" } }
</script>
</head><body>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const SIZE = ${SIZE};
const canvas = document.createElement('canvas');
canvas.width = SIZE;
canvas.height = SIZE;
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(SIZE, SIZE, false);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
// Same lights as the in-game isometric view so colours match the 3D models.
scene.add(new THREE.AmbientLight(0xffffff, 0.72));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(-11, 24, 13);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xc8d4ff, 0.45);
fill.position.set(8, 6, -10);
scene.add(fill);

const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 200);
const loader = new GLTFLoader();

function disposeTree(root) {
  root.traverse((o) => {
    const mesh = o;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) {
        const tex = m[k];
        if (tex && tex.dispose) tex.dispose();
      }
      if (m.dispose) m.dispose();
    }
  });
}

window.__snap = async (assets) => {
  const out = {};
  for (const a of assets) {
    const gltf = await loader.loadAsync('/' + a.file.replace(/^\\//, ''));
    const root = new THREE.Group();
    root.add(gltf.scene);
    gltf.scene.updateMatrixWorld(true);
    const box0 = new THREE.Box3().setFromObject(gltf.scene);
    const size0 = box0.getSize(new THREE.Vector3());
    const scale = a.height / (size0.y > 0.0001 ? size0.y : 1);
    root.scale.setScalar(scale);
    const centre = box0.getCenter(new THREE.Vector3());
    gltf.scene.position.x -= centre.x;
    gltf.scene.position.z -= centre.z;
    gltf.scene.position.y -= box0.min.y;

    let mixer = null;
    const clips = gltf.animations || [];
    const idle = clips.find((c) => /idle/i.test(c.name)) || clips[0];
    if (idle) {
      mixer = new THREE.AnimationMixer(root);
      const action = mixer.clipAction(idle);
      action.play();
      mixer.setTime(Math.min(0.3, idle.duration * 0.25));
      root.updateMatrixWorld(true);
    }

    scene.add(root);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const c = box.getCenter(new THREE.Vector3());
    const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    // Same corner as the in-game isometric camera: slightly above, front-right.
    const dir = new THREE.Vector3(0.9, 1.0, 1.15).normalize();
    const forward = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    const extentRight = Math.abs(right.x) * half.x + Math.abs(right.y) * half.y + Math.abs(right.z) * half.z;
    const extentUp = Math.abs(up.x) * half.x + Math.abs(up.y) * half.y + Math.abs(up.z) * half.z;
    const extentForward = Math.abs(forward.x) * half.x + Math.abs(forward.y) * half.y + Math.abs(forward.z) * half.z;
    const fov = 28;
    const tanV = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    let dist = (Math.max(extentRight, extentUp) / tanV + extentForward) * 1.04;
    camera.fov = fov;
    camera.aspect = 1;

    const measure = () => {
      const probe = document.createElement('canvas');
      probe.width = SIZE;
      probe.height = SIZE;
      const ctx = probe.getContext('2d');
      ctx.drawImage(canvas, 0, 0);
      const d = ctx.getImageData(0, 0, SIZE, SIZE).data;
      let minX = SIZE, minY = SIZE, maxX = -1, maxY = -1;
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          if (d[(y * SIZE + x) * 4 + 3] > 12) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < 0) return null;
      return { minX, minY, maxX, maxY };
    };

    // Two-pass fit: bbox of skinned meshes can overestimate the visible
    // silhouette, so measure the rendered pixels and recenter/zoom the camera.
    let target = c.clone();
    const FILL = 0.92;
    for (let pass = 0; pass < 3; pass++) {
      camera.position.copy(target).addScaledVector(dir, dist);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const m = measure();
      if (!m) break;
      const bw = m.maxX - m.minX + 1;
      const bh = m.maxY - m.minY + 1;
      const cx = (m.minX + m.maxX + 1) / 2;
      const cy = (m.minY + m.maxY + 1) / 2;
      const ndcX = (cx / SIZE) * 2 - 1;
      const ndcY = 1 - (cy / SIZE) * 2;
      const span = Math.max(bw, bh) / SIZE;
      if (Math.abs(span - FILL) < 0.015 && Math.abs(ndcX) < 0.01 && Math.abs(ndcY) < 0.01) break;
      const halfH = dist * tanV;
      target = target
        .clone()
        .addScaledVector(right, ndcX * halfH)
        .addScaledVector(up, ndcY * halfH);
      dist = dist * (span / FILL);
    }

    renderer.render(scene, camera);
    out[a.key] = canvas.toDataURL('image/webp', 0.92);

    scene.remove(root);
    if (mixer) mixer.stopAllAction();
    disposeTree(root);
  }
  return out;
};
window.__ready = true;
</script></body></html>`;

const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.gltf': 'model/gltf+json',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function startServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/' || urlPath === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(PAGE_HTML);
      return;
    }
    if (urlPath === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    let file = null;
    if (urlPath.startsWith('/three/')) {
      file = resolve(ROOT, 'node_modules', 'three', urlPath.slice('/three/'.length));
    } else if (urlPath.startsWith('/models/')) {
      file = resolve(ROOT, 'public', 'models', urlPath.slice('/models/'.length));
    }
    const allowedRoots = [resolve(ROOT, 'node_modules', 'three'), resolve(ROOT, 'public', 'models')];
    if (!file || !allowedRoots.some((r) => file.startsWith(r + '/')) || !existsSync(file)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

const assets = parseModels();
mkdirSync(OUT_DIR, { recursive: true });

const server = await startServer();
const port = server.address().port;
const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'],
});

try {
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  page.on('console', (m) => {
    if (m.type() === 'error') console.error('[page]', m.text());
  });
  page.on('pageerror', (e) => console.error('[pageerror]', String(e)));
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready === true, { timeout: 30000 });
  const result = await page.evaluate((list) => window.__snap(list), assets);
  let written = 0;
  for (const a of assets) {
    const dataUrl = result[a.key];
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      console.error('missing snapshot for', a.key);
      continue;
    }
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    writeFileSync(join(OUT_DIR, `${a.key}.webp`), Buffer.from(base64, 'base64'));
    written++;
  }
  console.log(`Saved ${written}/${assets.length} unit snapshots to public/models/snaps/`);
  if (written !== assets.length) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
