// Procedural gooey slime tile for the 3D view (Gooey Blob spell / blob terrain).
// A glossy irregular puddle with a swirling inner layer, rising bubbles and a
// soft green glow. Built from three.js primitives and canvas textures shared
// between all blob tiles, so a spread-out slime field stays cheap.
import * as THREE from 'three';

export interface BlobView {
  group: THREE.Group;
  update(now: number, dt: number): void;
  dispose(): void;
}

interface BlobResources {
  gooTex: THREE.CanvasTexture;
  swirlTex: THREE.CanvasTexture;
  glowTex: THREE.CanvasTexture;
  puddleGeo: THREE.BufferGeometry;
  swirlGeo: THREE.PlaneGeometry;
  bubbleGeo: THREE.SphereGeometry;
  puddleMat: THREE.MeshStandardMaterial;
  swirlMat: THREE.MeshBasicMaterial;
  bubbleMat: THREE.MeshStandardMaterial;
  glowMat: THREE.SpriteMaterial;
}

let shared: BlobResources | null = null;

function seeded(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGooTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const g = ctx.createRadialGradient(c, c, 6, c, c, c * 0.98);
    g.addColorStop(0, 'rgba(214, 255, 120, 0.98)');
    g.addColorStop(0.32, 'rgba(150, 232, 76, 0.96)');
    g.addColorStop(0.68, 'rgba(84, 190, 58, 0.92)');
    g.addColorStop(0.9, 'rgba(44, 132, 40, 0.72)');
    g.addColorStop(1, 'rgba(30, 90, 30, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.98, 0, Math.PI * 2);
    ctx.fill();

    // Darker slime blotches.
    const rnd = seeded(17);
    for (let i = 0; i < 12; i++) {
      const a = rnd() * Math.PI * 2;
      const r = rnd() * c * 0.62;
      const x = c + Math.cos(a) * r;
      const y = c + Math.sin(a) * r;
      const rr = 6 + rnd() * 16;
      const bg = ctx.createRadialGradient(x, y, 0, x, y, rr);
      bg.addColorStop(0, 'rgba(40, 110, 34, 0.35)');
      bg.addColorStop(1, 'rgba(40, 110, 34, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fill();
    }
    // Highlighted bubbles inside the puddle.
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2;
      const r = rnd() * c * 0.55;
      const x = c + Math.cos(a) * r;
      const y = c + Math.sin(a) * r;
      const rr = 3 + rnd() * 7;
      ctx.fillStyle = 'rgba(230, 255, 170, 0.6)';
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(60, 140, 44, 0.6)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSwirlTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    ctx.globalCompositeOperation = 'lighter';
    for (let arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      const base = (arm / 3) * Math.PI * 2;
      for (let i = 0; i <= 30; i++) {
        const t = i / 30;
        const a = base + t * Math.PI * 1.5;
        const r = 4 + t * 56;
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(220, 255, 150, 0.45)';
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

function makePuddleGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CircleGeometry(0.47, 30);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, y);
    if (r < 1e-4) continue;
    const a = Math.atan2(y, x);
    // Irregular outline with three soft lobes.
    const k = 1 + 0.1 * Math.sin(a * 3 + 0.7) + 0.06 * Math.sin(a * 5 + 2.1);
    pos.setXY(i, x * k, y * k);
  }
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function getShared(): BlobResources {
  if (shared) return shared;
  const gooTex = makeGooTexture();
  const swirlTex = makeSwirlTexture();
  const glowTex = makeGlowTexture();
  const puddleGeo = makePuddleGeometry();
  const swirlGeo = new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2);
  const bubbleGeo = new THREE.SphereGeometry(1, 10, 8);
  const puddleMat = new THREE.MeshStandardMaterial({
    map: gooTex,
    transparent: true,
    opacity: 0.96,
    roughness: 0.28,
    metalness: 0.12,
    emissive: 0x2e5a18,
    emissiveIntensity: 0.35,
    depthWrite: false,
  });
  const swirlMat = new THREE.MeshBasicMaterial({
    map: swirlTex,
    color: 0xbfff6a,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: 0xb8f060,
    roughness: 0.15,
    metalness: 0.05,
    emissive: 0x3c7a1e,
    emissiveIntensity: 0.6,
    transparent: true,
    opacity: 0.92,
  });
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x6cd63a,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  shared = {
    gooTex,
    swirlTex,
    glowTex,
    puddleGeo,
    swirlGeo,
    bubbleGeo,
    puddleMat,
    swirlMat,
    bubbleMat,
    glowMat,
  };
  return shared;
}

/** Create one animated slime puddle view for a blob cell. */
export function createBlobTile(seed: number): BlobView {
  const s = getShared();
  const group = new THREE.Group();

  const puddle = new THREE.Mesh(s.puddleGeo, s.puddleMat);
  puddle.position.y = 0.022;
  puddle.renderOrder = 2;
  group.add(puddle);

  const swirl = new THREE.Mesh(s.swirlGeo, s.swirlMat);
  swirl.position.y = 0.03;
  swirl.renderOrder = 3;
  group.add(swirl);

  const glow = new THREE.Sprite(s.glowMat);
  glow.scale.set(1.5, 1.5, 1);
  glow.position.y = 0.08;
  glow.renderOrder = 2;
  group.add(glow);

  const rnd = seeded(seed * 131 + 7);
  const bubbles: { mesh: THREE.Mesh; phase: number; speed: number; ox: number; oz: number; size: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const mesh = new THREE.Mesh(s.bubbleGeo, s.bubbleMat);
    const ox = (rnd() - 0.5) * 0.5;
    const oz = (rnd() - 0.5) * 0.5;
    mesh.position.set(ox, 0.04, oz);
    mesh.renderOrder = 4;
    group.add(mesh);
    bubbles.push({ mesh, phase: rnd(), speed: 0.35 + rnd() * 0.3, ox, oz, size: 0.045 + rnd() * 0.035 });
  }

  const baseRot = rnd() * Math.PI * 2;

  const update = (now: number): void => {
    const t = now / 1000;
    swirl.rotation.y = baseRot + t * 0.65;
    const pulse = 1 + Math.sin(t * 2.2 + seed) * 0.03;
    puddle.scale.set(pulse, 1, pulse);
    glow.scale.set(1.5 * pulse, 1.5 * pulse, 1);
    for (const b of bubbles) {
      const k = (t * b.speed + b.phase) % 1;
      const grow = Math.sin(Math.PI * k);
      b.mesh.scale.setScalar(Math.max(0.0001, b.size * grow));
      b.mesh.position.set(b.ox, 0.05 + k * 0.24, b.oz);
    }
  };

  const dispose = (): void => {
    group.clear();
  };

  return { group, update: (now) => update(now), dispose };
}
