// Procedural magical portal for the 3D view.
//
// The portal tile is no longer a textured box: the ground under it is plain
// floor with a glowing rune circle, and a standing stone arch faces the
// isometric camera. Inside the arch two counter-rotating vortex discs swirl,
// sparks spiral into the centre, a soft violet light pulses, and a slim light
// beam rises. Everything is generated in code from canvas textures and
// three.js primitives — no external assets.
import * as THREE from 'three';

export interface PortalView {
  group: THREE.Group;
  update(now: number, dt: number): void;
  dispose(): void;
}

let runeTexture: THREE.CanvasTexture | null = null;
let vortexTexture: THREE.CanvasTexture | null = null;
let beamTexture: THREE.CanvasTexture | null = null;

function tune(tex: THREE.CanvasTexture): THREE.CanvasTexture {
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Concentric rune circle drawn in white so the material colour tints it. */
function getRuneTexture(): THREE.CanvasTexture {
  if (runeTexture) return runeTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    const c = size / 2;
    const ring = (r: number, w: number, dash?: number[]): void => {
      ctx.beginPath();
      ctx.lineWidth = w;
      ctx.setLineDash(dash ?? []);
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    ring(122, 3);
    ring(108, 1.5, [4, 6]);
    ring(84, 2.5);
    ring(46, 1.5, [2, 5]);
    ring(30, 2);
    // Radial ticks between the outer rings.
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r0 = 110;
      const r1 = i % 3 === 0 ? 96 : 102;
      ctx.lineWidth = i % 3 === 0 ? 2.4 : 1.4;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
      ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
      ctx.stroke();
    }
    // Pseudo-runes along the main band.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const cx = c + Math.cos(a) * 96;
      const cy = c + Math.sin(a) * 96;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a + Math.PI / 2);
      ctx.lineWidth = 2;
      ctx.beginPath();
      const h = (i * 37) % 5;
      ctx.moveTo(-4, -6);
      ctx.lineTo(2, -2 + (h % 3));
      ctx.lineTo(-3, 2);
      if (h % 2 === 0) ctx.lineTo(4, 6);
      ctx.stroke();
      ctx.restore();
    }
    // Centre star.
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const x = c + Math.cos(a) * 30;
      const y = c + Math.sin(a) * 30;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  runeTexture = tune(new THREE.CanvasTexture(canvas));
  return runeTexture;
}

/** Swirling spiral arms for the vortex disc. */
function getVortexTexture(): THREE.CanvasTexture {
  if (vortexTexture) return vortexTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const bg = ctx.createRadialGradient(c, c, 0, c, c, c);
    bg.addColorStop(0, 'rgba(255,255,255,0.95)');
    bg.addColorStop(0.22, 'rgba(230,200,255,0.7)');
    bg.addColorStop(0.55, 'rgba(150,100,255,0.28)');
    bg.addColorStop(0.86, 'rgba(90,40,200,0.12)');
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = 'blur(3px)';
    for (let arm = 0; arm < 4; arm++) {
      ctx.beginPath();
      const base = (arm / 4) * Math.PI * 2;
      for (let i = 0; i <= 46; i++) {
        const t = i / 46;
        const a = base + t * Math.PI * 1.9;
        const r = 6 + t * 116;
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineWidth = 9;
      ctx.strokeStyle = arm % 2 === 0 ? 'rgba(240,200,255,0.55)' : 'rgba(170,140,255,0.5)';
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.stroke();
    }
  }
  vortexTexture = tune(new THREE.CanvasTexture(canvas));
  return vortexTexture;
}

/** Soft vertical beam gradient (opaque at the bottom, transparent upward). */
function getBeamTexture(): THREE.CanvasTexture {
  if (beamTexture) return beamTexture;
  const w = 32;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Fade the sides.
    const side = ctx.createLinearGradient(0, 0, w, 0);
    side.addColorStop(0, 'rgba(0,0,0,0)');
    side.addColorStop(0.5, 'rgba(0,0,0,1)');
    side.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, w, h);
  }
  beamTexture = tune(new THREE.CanvasTexture(canvas));
  return beamTexture;
}

interface Spark {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  phase: number;
  speed: number;
  startAngle: number;
  radius: number;
}

export function createPortal(glowTexture: THREE.Texture): PortalView {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- Ground: rune circle + violet glow -----------------------------------
  const runeGeo = track(new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2));
  const runeMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getRuneTexture(),
      color: 0xd090ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const runeMesh = new THREE.Mesh(runeGeo, runeMat);
  runeMesh.position.y = 0.02;
  runeMesh.renderOrder = 3;
  group.add(runeMesh);

  const glowGeo = track(new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2));
  const glowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: glowTexture,
      color: 0x9050ff,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const groundGlow = new THREE.Mesh(glowGeo, glowMat);
  groundGlow.position.y = 0.015;
  groundGlow.renderOrder = 2;
  group.add(groundGlow);

  // --- Standing arch facing the isometric camera ---------------------------
  const arch = new THREE.Group();
  arch.position.y = 0;
  arch.rotation.y = Math.PI / 4;
  group.add(arch);

  const ringRadius = 0.44;
  const ringCentreY = 0.56;
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6a6488,
      roughness: 0.78,
      metalness: 0.12,
      emissive: 0x241040,
      emissiveIntensity: 0.55,
    }),
  );
  const archGeo = track(new THREE.TorusGeometry(ringRadius, 0.065, 10, 36));
  const archMesh = new THREE.Mesh(archGeo, stoneMat);
  archMesh.position.y = ringCentreY;
  archMesh.castShadow = true;
  archMesh.receiveShadow = true;
  arch.add(archMesh);

  // Glowing inner trim just inside the stone ring.
  const trimMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xe0a0ff, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  const trimGeo = track(new THREE.TorusGeometry(ringRadius - 0.06, 0.012, 6, 36));
  const trimMesh = new THREE.Mesh(trimGeo, trimMat);
  trimMesh.position.y = ringCentreY;
  trimMesh.renderOrder = 5;
  arch.add(trimMesh);

  // Two anchor stones at the foot of the arch.
  const baseGeo = track(new THREE.BoxGeometry(0.16, 0.14, 0.2));
  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(baseGeo, stoneMat);
    // Torus bottom sits at ringCentreY - ringRadius; place plinths beside it.
    base.position.set(side * (ringRadius + 0.02), 0.07, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    arch.add(base);
  }

  // --- Vortex discs inside the arch ---------------------------------------
  const discGeo = track(new THREE.CircleGeometry(ringRadius - 0.075, 40));
  const vortexMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getVortexTexture(),
      color: 0xc070ff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const vortex = new THREE.Mesh(discGeo, vortexMat);
  vortex.position.set(0, ringCentreY, 0.0);
  vortex.renderOrder = 6;
  arch.add(vortex);

  const vortexInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getVortexTexture(),
      color: 0x80d0ff,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const vortexInner = new THREE.Mesh(discGeo, vortexInnerMat);
  vortexInner.position.set(0, ringCentreY, 0.015);
  vortexInner.scale.setScalar(0.62);
  vortexInner.renderOrder = 7;
  arch.add(vortexInner);

  // --- Vertical light beam rising from the disc -----------------------------
  const beamGeo = track(new THREE.PlaneGeometry(0.5, 1.5));
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getBeamTexture(),
      color: 0xb070ff,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, ringCentreY + 0.7, 0.01);
  beam.renderOrder = 4;
  arch.add(beam);

  // --- Spiralling sparks inside the arch ------------------------------------
  const sparks: Spark[] = [];
  for (let i = 0; i < 12; i++) {
    const mat = trackMat(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: i % 3 === 0 ? 0xffe8ff : i % 3 === 1 ? 0xc080ff : 0x80d0ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 8;
    arch.add(sprite);
    sparks.push({
      sprite,
      mat,
      phase: i / 12,
      speed: 0.35 + (i % 4) * 0.08,
      startAngle: i * 2.4,
      radius: 0.32 + (i % 3) * 0.04,
    });
  }

  // --- Violet light that spills onto nearby tiles ----------------------------
  const light = new THREE.PointLight(0xa060ff, 1.8, 3.2, 1.6);
  light.position.set(0, 0.7, 0);
  group.add(light);

  const update = (now: number, _dt: number): void => {
    const t = now / 1000;
    runeMesh.rotation.y = t * 0.35;
    runeMat.opacity = 0.72 + 0.16 * Math.sin(t * 2.4);
    glowMat.opacity = 0.5 + 0.12 * Math.sin(t * 2.1 + 1);
    vortex.rotation.z = t * 1.4;
    vortexInner.rotation.z = -t * 2.2;
    vortexMat.opacity = 0.82 + 0.12 * Math.sin(t * 3.3);
    trimMat.opacity = 0.7 + 0.25 * Math.sin(t * 4.2);
    beamMat.opacity = 0.28 + 0.1 * Math.sin(t * 2.7);
    light.intensity = 1.6 + 0.5 * Math.sin(t * 3.1);

    for (const s of sparks) {
      const cycle = (t * s.speed + s.phase) % 1;
      const ang = s.startAngle + cycle * Math.PI * 3.2;
      const r = s.radius * (1 - cycle * 0.92);
      // Arch local space: disc lies in XY plane, +Z towards the camera.
      s.sprite.position.set(Math.cos(ang) * r, ringCentreY + Math.sin(ang) * r, 0.05);
      const size = 0.09 + 0.06 * Math.sin(cycle * Math.PI);
      s.sprite.scale.set(size, size, 1);
      s.mat.opacity = Math.sin(cycle * Math.PI) * 0.95;
    }
  };

  const dispose = (): void => {
    for (const m of materials) m.dispose();
    for (const g of geometries) g.dispose();
    group.clear();
  };

  return { group, update, dispose };
}
