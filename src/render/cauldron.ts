// Procedural magical cauldron for the 3D view: a cast-iron pot on three legs
// with a glowing, swirling brew, rising bubbles, drifting sparkles, a bright
// glow sprite and a flickering point light. Built entirely from three.js
// primitives — no external model or texture is needed besides a radial glow
// texture for the sprites.
import * as THREE from 'three';

export interface CauldronView {
  group: THREE.Group;
  update(now: number, dt: number): void;
  dispose(): void;
}

interface Bubble {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  phase: number;
  speed: number;
  radius: number;
  angle: number;
  size: number;
}

interface Spark {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  phase: number;
  speed: number;
  radius: number;
  angle: number;
  hueShift: number;
}

/** Warm-to-magical brew palette: green -> teal -> violet. */
function brewColor(t: number, out: THREE.Color): THREE.Color {
  const hue = 0.36 + 0.1 * Math.sin(t) + 0.04 * Math.sin(t * 2.3 + 1.1);
  return out.setHSL((hue + 1) % 1, 1, 0.58);
}

export function createMagicalCauldron(glowTexture: THREE.Texture): CauldronView {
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

  // --- Cast-iron body ------------------------------------------------------
  const iron = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a2e38,
      roughness: 0.52,
      metalness: 0.78,
      emissive: 0x0a0c14,
      emissiveIntensity: 0.5,
    }),
  );
  const rimIron = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3a3f4c,
      roughness: 0.45,
      metalness: 0.85,
      emissive: 0x10121c,
      emissiveIntensity: 0.4,
    }),
  );

  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.15, 0.02),
    new THREE.Vector2(0.27, 0.09),
    new THREE.Vector2(0.36, 0.2),
    new THREE.Vector2(0.4, 0.32),
    new THREE.Vector2(0.38, 0.4),
    new THREE.Vector2(0.32, 0.45),
    new THREE.Vector2(0.34, 0.5),
    new THREE.Vector2(0.37, 0.53),
  ];
  const bodyGeo = track(new THREE.LatheGeometry(profile, 24));
  const body = new THREE.Mesh(bodyGeo, iron);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Thick rim.
  const rimGeo = track(new THREE.TorusGeometry(0.345, 0.04, 10, 28));
  const rim = new THREE.Mesh(rimGeo, rimIron);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.53;
  rim.castShadow = true;
  group.add(rim);

  // Inner rim shadow (dark ring just inside the lip).
  const innerGeo = track(new THREE.CircleGeometry(0.3, 24));
  const innerMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x05070a }));
  const inner = new THREE.Mesh(innerGeo, innerMat);
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.515;
  group.add(inner);

  // --- Legs (three, splayed outward) --------------------------------------
  const legGeo = track(new THREE.CylinderGeometry(0.028, 0.05, 0.24, 8));
  const legAngles = [Math.PI / 6, (5 * Math.PI) / 6, (9 * Math.PI) / 6];
  for (const a of legAngles) {
    const leg = new THREE.Mesh(legGeo, rimIron);
    leg.castShadow = true;
    const r = 0.265;
    leg.position.set(Math.cos(a) * r, 0.09, Math.sin(a) * r);
    leg.rotation.z = Math.cos(a) * -0.35;
    leg.rotation.x = Math.sin(a) * 0.35;
    group.add(leg);
    // Small foot pad.
    const footGeo = track(new THREE.SphereGeometry(0.045, 8, 6));
    const foot = new THREE.Mesh(footGeo, rimIron);
    foot.castShadow = true;
    foot.scale.y = 0.6;
    foot.position.set(Math.cos(a) * 0.305, 0.02, Math.sin(a) * 0.305);
    group.add(foot);
  }

  // --- Side handles --------------------------------------------------------
  const handleGeo = track(new THREE.TorusGeometry(0.085, 0.02, 8, 16, Math.PI));
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(handleGeo, rimIron);
    handle.position.set(side * 0.37, 0.44, 0);
    handle.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    handle.rotation.x = 0;
    handle.castShadow = true;
    // Rotate the half-ring so it sticks out horizontally.
    handle.rotation.set(0, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2);
    handle.position.x = side * 0.4;
    group.add(handle);
  }

  // --- Glowing rune ring around the rim ------------------------------------
  const runeGeo = track(new THREE.TorusGeometry(0.41, 0.012, 6, 40));
  const runeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x9dffb0,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const runeRing = new THREE.Mesh(runeGeo, runeMat);
  runeRing.rotation.x = Math.PI / 2;
  runeRing.position.y = 0.57;
  group.add(runeRing);

  // --- Brew surface (two swirling layers) ----------------------------------
  const brewGeo = track(new THREE.CircleGeometry(0.31, 28));
  const brewMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x6dff7a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const brew = new THREE.Mesh(brewGeo, brewMat);
  brew.rotation.x = -Math.PI / 2;
  brew.position.y = 0.52;
  group.add(brew);

  const swirlGeo = track(new THREE.CircleGeometry(0.22, 20));
  const swirlMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xc59bff,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const swirl = new THREE.Mesh(swirlGeo, swirlMat);
  swirl.rotation.x = -Math.PI / 2;
  swirl.position.y = 0.528;
  group.add(swirl);

  const coreGeo = track(new THREE.CircleGeometry(0.06, 16));
  const coreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf4ffe8,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.rotation.x = -Math.PI / 2;
  core.position.y = 0.534;
  group.add(core);

  // --- Glow sprite and light ------------------------------------------------
  const glowMat = trackMat(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0x86ff9a,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(0, 0.72, 0);
  glow.scale.set(1.75, 1.75, 1);
  glow.renderOrder = 22;
  group.add(glow);

  const light = new THREE.PointLight(0x7dff90, 2.0, 4.5, 2);
  light.position.set(0, 0.85, 0);
  group.add(light);

  // --- Bubbles --------------------------------------------------------------
  const bubbleGeo = track(new THREE.SphereGeometry(0.038, 8, 6));
  const bubbles: Bubble[] = [];
  for (let i = 0; i < 9; i++) {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xb8ffb8,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(bubbleGeo, mat);
    mesh.renderOrder = 20;
    group.add(mesh);
    bubbles.push({
      mesh,
      mat,
      phase: i / 9 + Math.random() * 0.1,
      speed: 0.45 + Math.random() * 0.35,
      radius: 0.05 + Math.random() * 0.2,
      angle: Math.random() * Math.PI * 2,
      size: 0.6 + Math.random() * 0.8,
    });
  }

  // --- Sparkles rising from the brew ---------------------------------------
  const sparks: Spark[] = [];
  for (let i = 0; i < 12; i++) {
    const mat = trackMat(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: i % 2 === 0 ? 0x9dffb0 : 0xd0a8ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.2, 0.2, 1);
    sprite.renderOrder = 21;
    group.add(sprite);
    sparks.push({
      sprite,
      mat,
      phase: i / 12 + Math.random() * 0.08,
      speed: 0.28 + Math.random() * 0.22,
      radius: 0.06 + Math.random() * 0.22,
      angle: Math.random() * Math.PI * 2,
      hueShift: Math.random(),
    });
  }

  const tmpColor = new THREE.Color();

  const update = (now: number, dt: number): void => {
    const t = now / 1000;

    // Brew pulses through green -> teal -> violet with a bright core.
    brewColor(t * 1.3, tmpColor);
    brewMat.color.copy(tmpColor);
    swirlMat.color.copy(tmpColor).offsetHSL(0.12, 0.1, 0.15);
    coreMat.color.setHSL((0.36 + 0.1 * Math.sin(t * 1.3) + 0.04 * Math.sin(t * 2.3 + 1.1) + 0.03) % 1, 0.8, 0.85);
    swirl.rotation.z -= dt * 1.6;
    core.rotation.z += dt * 2.4;
    brew.rotation.z += dt * 0.25;

    // Rune ring turns and glows faintly.
    runeRing.rotation.z += dt * 0.6;
    runeMat.opacity = 0.55 + 0.25 * Math.sin(t * 2.1);

    // Glow sprite and light flicker.
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.6 + Math.sin(t * 5.1) * 0.6);
    const flick = 0.85 + 0.15 * Math.sin(t * 11) * Math.sin(t * 7.3 + 0.5);
    glow.scale.setScalar(1.5 + pulse * 0.25);
    glowMat.opacity = 0.38 + pulse * 0.18;
    glowMat.color.copy(tmpColor).offsetHSL(0.0, 0, 0.08);
    light.intensity = 1.8 * flick;
    light.color.copy(tmpColor);

    // Bubbles: rise, wobble, pop.
    for (const b of bubbles) {
      const cycle = (t * b.speed + b.phase) % 1;
      const rise = cycle * 0.55;
      const sway = Math.sin(t * 2.2 + b.phase * 6.28) * 0.03;
      b.mesh.position.set(
        Math.cos(b.angle) * b.radius + sway,
        0.52 + rise,
        Math.sin(b.angle) * b.radius + sway * 0.7,
      );
      const s = b.size * (0.55 + cycle * 0.75) * (cycle > 0.88 ? (1 - cycle) / 0.12 : 1);
      b.mesh.scale.setScalar(Math.max(0.01, s));
      b.mat.opacity = cycle < 0.88 ? 0.9 : Math.max(0, 0.9 * (1 - (cycle - 0.88) / 0.12));
    }

    // Sparkles drift upward and fade.
    for (const sp of sparks) {
      const cycle = (t * sp.speed + sp.phase) % 1;
      const ang = sp.angle + t * 0.5;
      const r = sp.radius * (1 + cycle * 0.55);
      sp.sprite.position.set(
        Math.cos(ang) * r,
        0.56 + cycle * 0.95,
        Math.sin(ang) * r,
      );
      const size = 0.14 + 0.1 * Math.sin(cycle * Math.PI);
      sp.sprite.scale.set(size, size, 1);
      sp.mat.opacity = Math.sin(cycle * Math.PI) * 0.85;
      brewColor(t * 1.3 + sp.hueShift, tmpColor);
      sp.mat.color.copy(tmpColor).offsetHSL(0.05, 0, 0.18);
    }
  };

  const dispose = (): void => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    group.clear();
  };

  return { group, update, dispose };
}
