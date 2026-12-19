// Live 3D backdrop for the main menu: an animated dark-fantasy diorama built
// from the same CC0 glTF models as the game (new unique creature models:
// wizard, gold/red dragons, cyclops, goblin, skeletons, ghost, spider).
// Rendered on a full-window transparent WebGL canvas behind the menu UI; the
// CSS layers on top add embers, fog and vignette. If WebGL is unavailable the
// menu keeps its CSS gradient fallback.
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { modelLibrary } from './models';

export type MenuSceneState = 'loading' | 'ready' | 'fallback';

interface ActorDef {
  asset: string;
  /** Animation slot from MODEL_ASSETS clips (idle / walk / cast / attack). */
  slot?: 'idle' | 'walk' | 'cast' | 'attack';
  /** Exact clip name override. */
  clip?: string;
  scale?: number;
  x?: number;
  y?: number;
  z?: number;
  /** Yaw in radians; when omitted the actor faces `face` or the camera. */
  yaw?: number;
  face?: [number, number];
  /** Floating bob: amplitude (world units) and speed. */
  bob?: number;
  bobSpeed?: number;
  /** Circular flight path around the centre. */
  orbit?: { radius: number; height: number; speed: number; phase: number; lift?: number };
  /** Slow turntable when there is no clip. */
  spin?: number;
  timeOffset?: number;
  /** Delay before the actor fades in (seconds). */
  delay?: number;
  /** Albedo multiplier for dark models (1 = unchanged). */
  brighten?: number;
}

interface Actor {
  def: ActorDef;
  root: THREE.Group;
  model: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  baseScale: number;
  spawnAt: number;
  baseY: number;
  phase: number;
}

const ACTORS: ActorDef[] = [
  // Hero wizard in the centre, on the rune circle.
  { asset: 'mage', slot: 'idle', x: 0, y: 0, z: 0.35, scale: 1.05, yaw: 0.08, delay: 0 },
  // Air: red dragon (left, clockwise) and gold dragon (right, counter-clockwise).
  {
    asset: 'dragon_evolved',
    slot: 'walk',
    scale: 1.05,
    orbit: { radius: 3.6, height: 2.2, speed: 0.22, phase: 2.5, lift: 0.12 },
    timeOffset: 0.2,
    delay: 0.15,
  },
  {
    asset: 'yellow_dragon',
    slot: 'idle',
    scale: 1.05,
    brighten: 1.45,
    orbit: { radius: 3.25, height: 2.3, speed: -0.17, phase: 0.65, lift: 0.12 },
    timeOffset: 0.5,
    delay: 0.2,
  },
  // Left: the giant leading goblins.
  { asset: 'cyclops', slot: 'idle', x: -2.35, z: 0.32, scale: 1.3, face: [0.4, 0.5], delay: 0.24 },
  { asset: 'tribal', slot: 'walk', x: -1.25, z: 0.6, scale: 0.95, face: [0.4, 0.5], timeOffset: 0.4, delay: 0.24 },
  { asset: 'tribal', slot: 'walk', x: -3.4, z: 0.95, scale: 0.9, face: [0.4, 0.5], timeOffset: 0.9, delay: 0.38 },
  // Right: the undead guard.
  { asset: 'skeleton_warrior', slot: 'walk', x: 1.85, z: 0.35, scale: 1.0, face: [0, 0.5], timeOffset: 0.25, delay: 0.26 },
  // Back: spider and a ghost drifting in the fog.
  { asset: 'spider', slot: 'walk', x: -4.65, z: -2.1, scale: 2.0, yaw: 0.9, delay: 0.24 },
  { asset: 'ghost_cute', slot: 'idle', x: 3.65, y: 0.42, z: -1.65, scale: 1.1, face: [0, 1.5], bob: 0.15, bobSpeed: 0.9, delay: 0.34 },
];

type Shadow = { mesh: THREE.Mesh };

function makeGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

/** Rune circle drawn as a glowing texture on the ground plane. */
function makeRuneTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);
  const c = size / 2;
  // Warm-gold inner circle, violet outer rings.
  const gold = 'rgba(255, 206, 110, 0.9)';
  const violet = 'rgba(176, 120, 255, 0.85)';
  const faint = 'rgba(255, 190, 90, 0.35)';

  ctx.save();
  ctx.translate(c, c);

  // Soft central glow.
  const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, c);
  glow.addColorStop(0, 'rgba(255, 190, 90, 0.22)');
  glow.addColorStop(0.55, 'rgba(140, 80, 255, 0.08)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-c, -c, size, size);

  const ring = (r: number, color: string, width: number) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const dashed = (r: number, color: string, width: number, dash: number[], offset = 0) => {
    ctx.save();
    ctx.setLineDash(dash);
    ctx.lineDashOffset = offset;
    ring(r, color, width);
    ctx.restore();
  };

  ring(492, violet, 3);
  dashed(470, faint, 2, [10, 16]);
  ring(430, gold, 4);
  dashed(398, gold, 3, [26, 14]);
  ring(300, violet, 3);
  dashed(276, violet, 2, [6, 10]);
  ring(206, gold, 3);

  // Two rotated squares (octagram) and triangles.
  for (let k = 0; k < 2; k++) {
    ctx.save();
    ctx.rotate((k * Math.PI) / 4 + Math.PI / 8);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const x = Math.cos(a) * 430;
      const y = Math.sin(a) * 430;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = k === 0 ? gold : faint;
    ctx.lineWidth = k === 0 ? 3 : 2;
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3 - Math.PI / 2;
    const x = Math.cos(a) * 300;
    const y = Math.sin(a) * 300;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = violet;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Rune ticks between the rings.
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const long = i % 4 === 0;
    const r0 = 408;
    const r1 = long ? 452 : 440;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.strokeStyle = long ? gold : faint;
    ctx.lineWidth = long ? 4 : 2;
    ctx.stroke();
  }

  // Small glyph marks around the inner ring.
  ctx.fillStyle = 'rgba(255, 220, 140, 0.85)';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13;
    const x = Math.cos(a) * 352;
    const y = Math.sin(a) * 352;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillRect(-9, -3, 18, 3);
    ctx.fillRect(-3, -9, 3, 18);
    ctx.restore();
  }

  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

/** Dark cracked stone/ground disc under the diorama. */
function makeGroundTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
    g.addColorStop(0, '#2a1e4a');
    g.addColorStop(0.5, '#1a1233');
    g.addColorStop(0.85, '#100a20');
    g.addColorStop(1, '#080512');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    // Faint flagstones.
    ctx.strokeStyle = 'rgba(140, 110, 220, 0.10)';
    ctx.lineWidth = 2;
    for (let r = 60; r < size / 2; r += 52) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(size / 2 + Math.cos(a) * 40, size / 2 + Math.sin(a) * 40);
      ctx.lineTo(size / 2 + Math.cos(a) * 250, size / 2 + Math.sin(a) * 250);
      ctx.stroke();
    }
    // Subtle cracks.
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 1.5;
    let seed = 7;
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    for (let i = 0; i < 18; i++) {
      let x = rnd() * size;
      let y = rnd() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += (rnd() - 0.5) * 46;
        y += (rnd() - 0.5) * 46;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class MenuScene {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private lastFrame = 0;
  private lastRender = 0;
  private paused = false;
  private raf = 0;
  private disposed = false;
  private state: MenuSceneState = 'loading';
  private actors: Actor[] = [];
  private shadows: Shadow[] = [];
  private runeMesh: THREE.Mesh | null = null;
  private orb: THREE.Mesh | null = null;
  private orbLight: THREE.PointLight | null = null;
  private orbGlow: THREE.Sprite | null = null;
  private fireLight: THREE.PointLight | null = null;
  private particles: { points: THREE.Points; base: Float32Array; speeds: Float32Array } | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private onResize = (): void => this.applySize();
  private onVisibility = (): void => {
    this.paused = document.hidden;
    this.lastFrame = 0;
  };
  private spawnSeed = 0;
  private shadowTex: THREE.Texture | null = null;
  private ownedDisposables: (() => void)[] = [];
  private actorMaterials: THREE.Material[] = [];
  private reducedMotion = false;
  private time = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private onState?: (state: MenuSceneState) => void,
  ) {
    this.reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.init();
  }

  private setState(state: MenuSceneState): void {
    if (this.state === state) return;
    this.state = state;
    this.onState?.(state);
  }

  private init(): void {
    try {
      const renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'low-power',
      });
      renderer.setPixelRatio(Math.min(1.5, (window.devicePixelRatio || 1) * 0.8));
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.25;
      this.renderer = renderer;

      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x0b0619, 0.052);
      this.scene = scene;

      this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
      this.applySize();

      scene.add(new THREE.HemisphereLight(0x9d88ff, 0x1a102e, 1.25));
      const key = new THREE.DirectionalLight(0xffd9a6, 2.6);
      key.position.set(3.5, 6, 5.5);
      scene.add(key);
      const front = new THREE.DirectionalLight(0xffe4c0, 1.3);
      front.position.set(0, 3.2, 8);
      scene.add(front);
      const rim = new THREE.DirectionalLight(0x8a6eff, 2.0);
      rim.position.set(-5, 3.5, -4.5);
      scene.add(rim);
      const back = new THREE.DirectionalLight(0xff7a3a, 1.0);
      back.position.set(0, 2.5, -6);
      scene.add(back);

      // Ground disc + rotating rune circle.
      const groundTex = makeGroundTexture();
      const groundGeo = new THREE.CircleGeometry(18, 64).rotateX(-Math.PI / 2);
      const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.92, metalness: 0.15, color: 0x9c90c8 });
      const ground = new THREE.Mesh(groundGeo, groundMat);
      ground.position.y = -0.01;
      scene.add(ground);
      this.ownedDisposables.push(() => {
        groundGeo.dispose();
        groundMat.dispose();
        groundTex.dispose();
      });

      const runeTex = makeRuneTexture();
      const runeGeo = new THREE.PlaneGeometry(7.6, 7.6).rotateX(-Math.PI / 2);
      const runeMat = new THREE.MeshBasicMaterial({
        map: runeTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.95,
      });
      const rune = new THREE.Mesh(runeGeo, runeMat);
      rune.position.y = 0.012;
      rune.renderOrder = 2;
      scene.add(rune);
      this.runeMesh = rune;
      this.ownedDisposables.push(() => {
        runeGeo.dispose();
        runeMat.dispose();
        runeTex.dispose();
      });

      // Warm torch light on the left, violet glow on the right.
      const fire = new THREE.PointLight(0xff8a35, 26, 14, 2);
      fire.position.set(-3.6, 1.5, 1.8);
      scene.add(fire);
      this.fireLight = fire;
      const violet = new THREE.PointLight(0x9a6bff, 20, 14, 2);
      violet.position.set(3.8, 2.0, -1.4);
      scene.add(violet);

      // Glowing magic orb floating near the wizard.
      const glowTex = makeGlowTexture();
      const orbGeo = new THREE.SphereGeometry(0.115, 20, 20);
      const orbMat = new THREE.MeshBasicMaterial({ color: 0xfff0b0 });
      const orb = new THREE.Mesh(orbGeo, orbMat);
      this.ownedDisposables.push(() => {
        orbGeo.dispose();
        orbMat.dispose();
      });
      orb.position.set(0.52, 1.12, 0.62);
      scene.add(orb);
      this.orb = orb;
      const orbLight = new THREE.PointLight(0xffd66a, 7, 5, 2);
      orbLight.position.copy(orb.position);
      scene.add(orbLight);
      this.orbLight = orbLight;
      const orbGlowMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xffc95a,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.9,
      });
      const orbGlow = new THREE.Sprite(orbGlowMat);
      this.ownedDisposables.push(() => {
        orbGlowMat.dispose();
        glowTex.dispose();
      });
      orbGlow.position.copy(orb.position);
      orbGlow.scale.setScalar(1.05);
      scene.add(orbGlow);
      this.orbGlow = orbGlow;

      // Drifting embers in 3D.
      this.buildParticles(scene, glowTex);

      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(this.canvas);
      window.addEventListener('resize', this.onResize);
      document.addEventListener('visibilitychange', this.onVisibility);

      this.lastFrame = 0;
      this.raf = requestAnimationFrame(this.loop);
      void this.loadActors();
    } catch {
      // No WebGL: the CSS gradient/ember layers stay as the menu background.
      this.renderer = null;
      this.setState('fallback');
    }
  }

  private applySize(): void {
    if (!this.renderer || !this.camera) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    // On narrow screens step back a bit so the diorama still fits.
    this.baseDistance = aspect < 1.2 ? 10.4 + (1.2 - aspect) * 4 : 9.8;
    this.camera.updateProjectionMatrix();
  }

  private baseDistance = 9.8;

  private buildParticles(scene: THREE.Scene, glowTex: THREE.Texture): void {
    const count = 90;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const base = new Float32Array(count * 3);
    const palette = [new THREE.Color(0xffc45a), new THREE.Color(0xb487ff), new THREE.Color(0xff8a3c)];
    let seed = 11;
    const rnd = (): number => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 0.6 + rnd() * 5.2;
      const y = rnd() * 5.2;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(a) * r;
      base[i * 3] = Math.cos(a) * r;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = Math.sin(a) * r;
      speeds[i] = 0.12 + rnd() * 0.35;
      const c = palette[Math.floor(rnd() * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      map: glowTex,
      size: 0.085,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    scene.add(points);
    this.particles = { points, base, speeds };
    this.ownedDisposables.push(() => {
      geo.dispose();
      mat.dispose();
    });
  }

  private async loadActors(): Promise<void> {
    if (!this.scene) return;
    let loadedAny = false;
    const tasks = ACTORS.map(async (def) => {
      const asset = await modelLibrary.load(def.asset);
      if (!asset || this.disposed || !this.scene) return;
      loadedAny = true;
      this.addActor(def, asset);
    });
    await Promise.all(tasks);
    if (this.disposed) return;
    this.setState(loadedAny ? 'ready' : 'fallback');
  }

  private addActor(def: ActorDef, asset: NonNullable<ReturnType<typeof modelLibrary.get>>): void {
    if (!this.scene) return;
    const model = cloneSkeleton(asset.scene) as THREE.Group;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      if (def.brighten && def.brighten !== 1) {
        const src = mesh.material as THREE.Material | THREE.Material[];
        const cloneOne = (m: THREE.Material): THREE.Material => {
          const cloned = m.clone();
          const std = cloned as THREE.MeshStandardMaterial;
          if (std.color) std.color.multiplyScalar(def.brighten!);
          this.actorMaterials.push(cloned);
          return cloned;
        };
        mesh.material = Array.isArray(src) ? src.map(cloneOne) : cloneOne(src);
      }
    });
    const root = new THREE.Group();
    root.add(model);
    this.scene.add(root);

    const baseScale = def.scale ?? 1;
    root.scale.setScalar(0.001);

    // Soft shadow blob under the actor (skipped for flyers/orbiters).
    if (!def.orbit) {
      if (!this.shadowTex) this.shadowTex = makeGlowTexture();
      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.55, 24).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          map: this.shadowTex,
          color: 0x000000,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        }),
      );
      const x = def.x ?? 0;
      const z = def.z ?? 0;
      shadow.position.set(x, 0.014, z);
      const foot = Math.max(0.55, baseScale * 0.75);
      shadow.scale.set(foot, 1, foot);
      shadow.renderOrder = 1;
      this.scene.add(shadow);
      this.shadows.push({ mesh: shadow });
    }

    // Animation clip.
    const clips = asset.animations;
    let mixer: THREE.AnimationMixer | null = null;
    const clipName = def.clip ?? (def.slot ? asset.def.clips[def.slot] : undefined) ?? asset.def.clips.idle;
    const clip = clipName ? clips.find((c) => c.name === clipName) : undefined;
    if (clip) {
      mixer = new THREE.AnimationMixer(model);
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.play();
      action.time = def.timeOffset ?? ((this.spawnSeed * 0.41) % Math.max(clip.duration, 0.001));
    }
    this.spawnSeed += 1;

    this.actors.push({
      def,
      root,
      model,
      mixer,
      baseScale,
      spawnAt: this.time + (def.delay ?? 0),
      baseY: def.y ?? 0,
      phase: (this.spawnSeed * 1.7) % (Math.PI * 2),
    });
  }

  private animateActor(actor: Actor, t: number): void {
    const def = actor.def;
    if (def.orbit) {
      const o = def.orbit;
      const a = o.phase + t * o.speed;
      const y = o.height + (o.lift ?? 0) * Math.sin(t * 0.9 + o.phase);
      actor.root.position.set(Math.cos(a) * o.radius, y, Math.sin(a) * o.radius);
      // Forward is +Z: face the direction of travel along the circle.
      actor.root.rotation.y = -a + (o.speed >= 0 ? 0 : Math.PI);
      actor.root.rotation.z = Math.sin(t * 1.3 + o.phase) * 0.05;
      return;
    }
    const x = def.x ?? 0;
    const z = def.z ?? 0;
    const bob = def.bob ? Math.sin(t * (def.bobSpeed ?? 1) + actor.phase) * def.bob : 0;
    actor.root.position.set(x, actor.baseY + bob, z);
    if (def.yaw !== undefined) {
      actor.root.rotation.y = def.yaw;
    } else if (def.face) {
      actor.root.rotation.y = Math.atan2(def.face[0] - x, def.face[1] - z);
    } else {
      actor.root.rotation.y = 0;
    }
    if (!actor.mixer && def.spin) {
      actor.root.rotation.y += t * def.spin;
    }
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (!this.renderer || !this.scene || !this.camera) return;
    const nowMs = performance.now();
    // Throttle the background diorama to ~30 fps: it is ambient decoration and
    // keeps the menu responsive on low-end GPUs / software rendering.
    if (!this.paused && nowMs - this.lastRender < 30) return;
    this.lastRender = nowMs;
    const rawDt = this.lastFrame ? (nowMs - this.lastFrame) / 1000 : 0;
    this.lastFrame = nowMs;
    const dt = this.paused ? 0 : Math.min(0.1, Math.max(0, rawDt));
    const motion = this.reducedMotion ? 0.12 : 1;
    this.time += dt * motion;

    const t = this.time;
    for (const actor of this.actors) {
      this.animateActor(actor, t);
      // Fade/scale the actor in after its delay.
      const appear = Math.min(1, Math.max(0, (t - actor.spawnAt) / 0.9));
      const ease = 1 - (1 - appear) * (1 - appear) * (1 - appear);
      actor.root.scale.setScalar(Math.max(0.001, actor.baseScale * (0.55 + 0.45 * ease)));
      actor.root.visible = appear > 0.001;
      if (actor.mixer) actor.mixer.update(dt);
    }

    if (this.runeMesh) this.runeMesh.rotation.y = t * 0.06;
    if (this.fireLight) this.fireLight.intensity = 24 + Math.sin(t * 7.3) * 3 + Math.sin(t * 11.7) * 2;
    if (this.orb) {
      const oy = 1.12 + Math.sin(t * 1.8) * 0.06;
      this.orb.position.y = oy;
      if (this.orbGlow) {
        this.orbGlow.position.y = oy;
        const s = 1.0 + Math.sin(t * 3.1) * 0.12;
        this.orbGlow.scale.setScalar(s);
      }
      if (this.orbLight) {
        this.orbLight.position.y = oy;
        this.orbLight.intensity = 6.2 + Math.sin(t * 3.1) * 1.4;
      }
    }
    if (this.particles) {
      const pos = this.particles.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const base = this.particles.base;
      const speeds = this.particles.speeds;
      for (let i = 0; i < speeds.length; i++) {
        let y = (base[i * 3 + 1] + t * speeds[i]) % 5.4;
        if (y < 0) y += 5.4;
        pos.setXYZ(
          i,
          base[i * 3] + Math.sin(t * 0.6 + i) * 0.12,
          y,
          base[i * 3 + 2] + Math.cos(t * 0.5 + i * 1.3) * 0.12,
        );
      }
      pos.needsUpdate = true;
    }

    // Slow breathing camera orbit + gentle vertical drift.
    const orbit = Math.sin(t * 0.11) * 0.24 + 0.04;
    const dist = this.baseDistance + Math.sin(t * 0.09) * 0.35;
    const camY = 2.5 + Math.sin(t * 0.17) * 0.1;
    this.camera.position.set(Math.sin(orbit) * dist, camY, Math.cos(orbit) * dist);
    this.camera.lookAt(0, 0.62, -0.25);
    this.renderer.render(this.scene, this.camera);
  };

  destroy(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const actor of this.actors) {
      actor.mixer?.stopAllAction();
      actor.root.removeFromParent();
    }
    this.actors = [];
    for (const s of this.shadows) {
      s.mesh.removeFromParent();
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
    }
    this.shadows = [];
    // Model geometries/materials are shared with modelLibrary: do not dispose
    // them here, only resources created by the menu scene itself.
    for (const dispose of this.ownedDisposables) dispose();
    this.ownedDisposables = [];
    for (const mat of this.actorMaterials) mat.dispose();
    this.actorMaterials = [];
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;
    this.runeMesh = null;
    this.orb = null;
    this.orbGlow = null;
    this.orbLight = null;
    this.fireLight = null;
    this.particles = null;
    this.shadowTex?.dispose();
    this.shadowTex = null;
  }
}
