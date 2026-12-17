// Procedural animated fire for the 3D view.
//
// A burning tile is a cluster of layered additive flame billboards (outer
// orange tongues, yellow middle, bright core), rising embers, faint smoke
// puffs and a pulsing warm glow on the ground. Everything is synthesised from
// canvas textures and sprite materials — no external assets — so fire reads as
// living flame instead of a textured box. Each visible fire cell owns one view
// whose animation is stepped from the renderer tick.
import * as THREE from 'three';

export interface FireView {
  group: THREE.Group;
  update(now: number, dt: number): void;
  dispose(): void;
}

interface FlameLayer {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  baseX: number;
  baseY: number;
  baseW: number;
  baseH: number;
  phase: number;
  speed: number;
  sway: number;
  opacity: number;
}

interface Ember {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  phase: number;
  speed: number;
  radius: number;
  drift: number;
  size: number;
  lift: number;
}

interface SmokePuff {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  phase: number;
  speed: number;
  drift: number;
}

function seeded(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let flameTextures: THREE.CanvasTexture[] | null = null;

/**
 * White luminance-only flame tongue: a stack of soft blobs that narrow and
 * bend towards the tip, brighter at the base. The sprite colour tints it.
 */
function makeFlameTexture(seed: number): THREE.CanvasTexture {
  const w = 64;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rnd = seeded(seed * 7919 + 13);
    const tipX = w / 2 + (rnd() - 0.5) * w * 0.2;
    const lean = (rnd() - 0.5) * w * 0.16;
    // Soft edges; browsers without canvas filters still get a crisp tongue.
    ctx.filter = 'blur(2px)';
    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(255,255,255,0.98)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0.78)');
    grad.addColorStop(0.85, 'rgba(255,255,255,0.34)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    // Main tongue: wide rounded base, S-curved sides narrowing to a tip.
    const bx = w / 2;
    ctx.beginPath();
    ctx.moveTo(bx - w * 0.36, h * 0.94);
    ctx.bezierCurveTo(w * 0.04, h * 0.8, w * 0.26, h * 0.46, tipX, h * 0.04);
    ctx.bezierCurveTo(w * 0.74 + lean, h * 0.42, w * 0.96, h * 0.78, bx + w * 0.36, h * 0.94);
    ctx.bezierCurveTo(bx + w * 0.24, h * 1.02, bx - w * 0.24, h * 1.02, bx - w * 0.36, h * 0.94);
    ctx.closePath();
    ctx.fill();
    // Secondary lick on the side for an uneven silhouette.
    const side = rnd() < 0.5 ? -1 : 1;
    const sx = bx + side * w * 0.24;
    ctx.beginPath();
    ctx.moveTo(bx + side * w * 0.05, h * 0.92);
    ctx.bezierCurveTo(sx + side * w * 0.1, h * 0.7, sx + side * w * 0.02, h * 0.5, sx + side * w * 0.06, h * 0.34);
    ctx.bezierCurveTo(sx - side * w * 0.12, h * 0.56, sx - side * w * 0.06, h * 0.8, bx + side * w * 0.1, h * 0.94);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getFlameTextures(): THREE.CanvasTexture[] {
  if (!flameTextures) {
    flameTextures = [makeFlameTexture(1), makeFlameTexture(2), makeFlameTexture(3)];
  }
  return flameTextures;
}

/** Create one animated fire cluster for a burning cell. */
export function createFire(seed: number, glowTexture: THREE.Texture): FireView {
  const group = new THREE.Group();
  const rnd = seeded(seed * 31 + 7);
  const textures = getFlameTextures();
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  // --- Warm glow on the ground under the flames ---------------------------
  const glowGeo = new THREE.PlaneGeometry(1.45, 1.45).rotateX(-Math.PI / 2);
  geometries.push(glowGeo);
  const glowMat = new THREE.MeshBasicMaterial({
    map: glowTexture,
    color: 0xff5a14,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materials.push(glowMat);
  const groundGlow = new THREE.Mesh(glowGeo, glowMat);
  groundGlow.position.y = 0.025;
  groundGlow.renderOrder = 3;
  group.add(groundGlow);

  // --- Layered flame tongues ------------------------------------------------
  const layers: FlameLayer[] = [];
  const addFlame = (
    texIndex: number,
    color: number,
    width: number,
    height: number,
    x: number,
    y: number,
    opacity: number,
    speed: number,
  ): void => {
    const mat = new THREE.SpriteMaterial({
      map: textures[texIndex % textures.length],
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    // Anchor near the bottom of the texture so growth goes upward.
    sprite.center.set(0.5, 0.06);
    sprite.renderOrder = 7;
    group.add(sprite);
    materials.push(mat);
    layers.push({
      sprite,
      mat,
      baseX: x,
      baseY: y,
      baseW: width,
      baseH: height,
      phase: rnd() * Math.PI * 2,
      speed,
      sway: 0.05 + rnd() * 0.04,
      opacity,
    });
  };

  const jitter = (): number => (rnd() - 0.5) * 0.1;
  // Deep red-orange halo, then outer tongues, yellow body and a hot core.
  addFlame(0, 0xff2a04, 1.05, 1.32, jitter(), 0.0, 0.5, 3.6 + rnd());
  addFlame(1, 0xff5410, 0.74, 1.06, -0.16 + jitter(), 0.0, 0.85, 4.9 + rnd());
  addFlame(2, 0xff6414, 0.68, 0.96, 0.18 + jitter(), 0.0, 0.85, 4.4 + rnd());
  addFlame(0, 0xff8a1a, 0.52, 0.84, jitter() * 0.6, 0.015, 0.8, 5.8 + rnd());
  addFlame(1, 0xffc23a, 0.36, 0.6, jitter() * 0.5, 0.02, 0.8, 6.6 + rnd());
  addFlame(2, 0xfff0a8, 0.22, 0.4, jitter() * 0.3, 0.025, 0.72, 7.6 + rnd());
  for (const l of layers) {
    l.sprite.position.set(l.baseX, l.baseY, 0);
    l.sprite.scale.set(l.baseW, l.baseH, 1);
  }

  // --- Rising embers ---------------------------------------------------------
  const embers: Ember[] = [];
  const emberCount = 5;
  for (let i = 0; i < emberCount; i++) {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: i % 2 === 0 ? 0xffc050 : 0xff8a2a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 8;
    group.add(sprite);
    materials.push(mat);
    embers.push({
      sprite,
      mat,
      phase: rnd(),
      speed: 0.45 + rnd() * 0.45,
      radius: 0.08 + rnd() * 0.14,
      drift: (rnd() - 0.5) * 0.35,
      size: 0.07 + rnd() * 0.06,
      lift: 0.9 + rnd() * 0.5,
    });
  }

  // --- Faint smoke puffs ------------------------------------------------------
  const smoke: SmokePuff[] = [];
  for (let i = 0; i < 2; i++) {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0x2a2420,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 6;
    group.add(sprite);
    materials.push(mat);
    smoke.push({ sprite, mat, phase: rnd(), speed: 0.22 + rnd() * 0.12, drift: (rnd() - 0.5) * 0.4 });
  }

  const update = (now: number, _dt: number): void => {
    const t = now / 1000;

    for (const l of layers) {
      const f1 = Math.sin(t * l.speed + l.phase);
      const f2 = Math.sin(t * l.speed * 1.73 + l.phase * 2.1);
      const f3 = Math.sin(t * l.speed * 0.57 + l.phase * 0.7);
      const sy = l.baseH * (0.86 + 0.12 * f1 + 0.05 * f2);
      const sx = l.baseW * (0.94 + 0.06 * f3);
      l.sprite.scale.set(sx, sy, 1);
      l.sprite.position.x = l.baseX + l.sway * (f2 * 0.7 + f3 * 0.5);
      l.sprite.position.y = l.baseY;
      l.mat.rotation = l.sway * (f2 * 0.9 + f3 * 0.4);
      l.mat.opacity = l.opacity * (0.82 + 0.14 * f1 + 0.06 * f2);
    }

    for (const e of embers) {
      const cycle = (t * e.speed + e.phase) % 1;
      const ang = t * 0.9 + e.phase * 9;
      e.sprite.position.set(
        Math.sin(ang) * e.radius + e.drift * cycle,
        0.28 + cycle * e.lift,
        Math.cos(ang * 0.7) * e.radius * 0.6,
      );
      const size = e.size * (0.55 + 0.65 * Math.sin(cycle * Math.PI));
      e.sprite.scale.set(size, size, 1);
      e.mat.opacity = Math.sin(cycle * Math.PI) * 0.9;
    }

    for (const s of smoke) {
      const cycle = (t * s.speed + s.phase) % 1;
      const size = 0.24 + cycle * 0.6;
      s.sprite.scale.set(size, size, 1);
      s.sprite.position.set(s.drift * cycle + Math.sin(t * 0.8 + s.phase * 6) * 0.08, 0.55 + cycle * 0.95, 0);
      s.mat.opacity = Math.sin(cycle * Math.PI) * 0.2;
      s.mat.rotation = cycle * 0.9 + s.phase * 3;
    }

    glowMat.opacity = 0.46 + 0.1 * Math.sin(t * 6.3 + seed) + 0.05 * Math.sin(t * 11.7 + seed * 2);
  };

  const dispose = (): void => {
    for (const m of materials) m.dispose();
    for (const g of geometries) g.dispose();
    group.clear();
  };

  return { group, update, dispose };
}
