// Spell and combat effects for the 3D isometric view (three.js).
// All effects are lightweight, additive-blended sprites/rings managed per frame
// and disposed when they finish. Positions are world coordinates (one map cell
// = 1 unit, cell centres at integer coordinates).
import * as THREE from 'three';

interface FxItem {
  update(now: number, dt: number): boolean;
  dispose(): void;
}

function easeOut(t: number): number {
  const c = 1 - Math.min(1, Math.max(0, t));
  return 1 - c * c * c;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

interface BloodOpts {
  count?: number;
  /** Larger spray for killing blows. */
  big?: boolean;
  /** Horizontal direction the droplets are thrown towards (world XZ). */
  dir?: THREE.Vector3;
}

interface SmokeOpts {
  count?: number;
  /** Larger cloud for killing blows. */
  big?: boolean;
  /** Ground level for the dark ring (feet of the unit). */
  groundY?: number;
}

let dropTexture: THREE.CanvasTexture | null = null;
let splatTexture: THREE.CanvasTexture | null = null;
let smokeTexture: THREE.CanvasTexture | null = null;

/** Teardrop-shaped blood droplet (white, tinted by the sprite material). */
function getDropTexture(): THREE.CanvasTexture {
  if (dropTexture) return dropTexture;
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    // Round belly with a tapered tail pointing up.
    ctx.arc(16, 20, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(9.5, 16);
    ctx.quadraticCurveTo(13, 8, 16, 2);
    ctx.quadraticCurveTo(19, 8, 22.5, 16);
    ctx.closePath();
    ctx.fill();
    // Small darker core for volume.
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.arc(18, 22, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  dropTexture = new THREE.CanvasTexture(canvas);
  dropTexture.magFilter = THREE.LinearFilter;
  dropTexture.minFilter = THREE.LinearFilter;
  return dropTexture;
}

/** Irregular blood splat lying on the ground. */
function getSplatTexture(): THREE.CanvasTexture {
  if (splatTexture) return splatTexture;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    const spikes = 11;
    for (let i = 0; i <= spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? 27 : 12 + (i * 7) % 9;
      const x = 32 + Math.cos(a) * r;
      const y = 32 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    // Scattered satellite droplets.
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + 0.4;
      const d = 22 + (i % 3) * 4;
      ctx.beginPath();
      ctx.arc(32 + Math.cos(a) * d, 32 + Math.sin(a) * d, 2.2 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  splatTexture = new THREE.CanvasTexture(canvas);
  splatTexture.magFilter = THREE.LinearFilter;
  splatTexture.minFilter = THREE.LinearFilter;
  return splatTexture;
}

/** Soft irregular cloud puff (white, tinted to black/charcoal by the material). */
function getSmokeTexture(): THREE.CanvasTexture {
  if (smokeTexture) return smokeTexture;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.globalCompositeOperation = 'lighter';
    const blobs: [number, number, number][] = [
      [32, 34, 22],
      [22, 28, 15],
      [42, 27, 16],
      [30, 20, 13],
      [44, 40, 14],
      [20, 42, 13],
    ];
    for (const [x, y, r] of blobs) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.75)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.32)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  smokeTexture = new THREE.CanvasTexture(canvas);
  smokeTexture.magFilter = THREE.LinearFilter;
  smokeTexture.minFilter = THREE.LinearFilter;
  return smokeTexture;
}

const BLOOD_COLORS = [0xd82432, 0xb0141e, 0xef3b3b, 0x8e0c14];
// Charcoal / dark violet-grey puffs: black enough to read as smoke, light
// enough to stay visible on dark dungeon floors.
const SMOKE_COLORS = [0x342e46, 0x262034, 0x423a58, 0x1a1626];

interface ParticleOpts {
  count?: number;
  speed?: number;
  life?: number;
  gravity?: number;
  size?: number;
  color2?: number;
}

interface ShockOpts {
  from?: number;
  to?: number;
  duration?: number;
  opacity?: number;
}

export class Effects3D {
  private items: FxItem[] = [];

  constructor(
    private scene: THREE.Scene,
    private glowTexture: THREE.Texture,
    private ringGeometry: THREE.RingGeometry,
  ) {}

  get active(): boolean {
    return this.items.length > 0;
  }

  private makeGlow(pos: THREE.Vector3, color: number, scale: number, opacity = 1): THREE.Sprite {
    const mat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.scale.set(scale, scale, 1);
    sp.renderOrder = 24;
    this.scene.add(sp);
    return sp;
  }

  private disposeSprite(sp: THREE.Sprite): void {
    this.scene.remove(sp);
    (sp.material as THREE.SpriteMaterial).dispose();
  }

  /** Expanding flat ring on the ground. */
  shockwave(pos: THREE.Vector3, color: number, opts: ShockOpts = {}): void {
    const from = opts.from ?? 0.25;
    const to = opts.to ?? 1.8;
    const duration = opts.duration ?? 550;
    const startOpacity = opts.opacity ?? 0.95;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: startOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(this.ringGeometry, mat);
    ring.position.copy(pos);
    ring.scale.setScalar(from);
    ring.renderOrder = 20;
    this.scene.add(ring);
    const start = performance.now();
    this.items.push({
      update: (now) => {
        const t = (now - start) / duration;
        if (t >= 1) return false;
        const s = from + (to - from) * easeOut(t);
        ring.scale.setScalar(s);
        mat.opacity = startOpacity * (1 - t);
        return true;
      },
      dispose: () => {
        this.scene.remove(ring);
        mat.dispose();
      },
    });
  }

  /** Short bright flash at a point. */
  flash(pos: THREE.Vector3, color: number, size = 1.6, duration = 300): void {
    const sp = this.makeGlow(pos, color, 0.3, 0.95);
    const start = performance.now();
    this.items.push({
      update: (now) => {
        const t = (now - start) / duration;
        if (t >= 1) return false;
        const s = size * (0.4 + easeOut(Math.min(1, t * 1.6)));
        sp.scale.set(s, s, 1);
        (sp.material as THREE.SpriteMaterial).opacity = 0.95 * (1 - t);
        return true;
      },
      dispose: () => this.disposeSprite(sp),
    });
  }

  /** Burst of glow particles flying outwards with gravity. */
  burst(pos: THREE.Vector3, color: number, opts: ParticleOpts = {}): void {
    const count = opts.count ?? 10;
    const speed = opts.speed ?? 1.6;
    const life = opts.life ?? 650;
    const gravity = opts.gravity ?? -2.4;
    const size = opts.size ?? 0.4;
    const sprites: { sp: THREE.Sprite; vel: THREE.Vector3 }[] = [];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(
        Math.cos(ang) * speed * rand(0.35, 1),
        speed * rand(0.25, 0.95),
        Math.sin(ang) * speed * rand(0.35, 1),
      );
      const c = opts.color2 !== undefined && i % 2 === 0 ? opts.color2 : color;
      sprites.push({ sp: this.makeGlow(pos, c, size * rand(0.7, 1.2), 1), vel: v });
    }
    const start = performance.now();
    this.items.push({
      update: (now, dt) => {
        const t = (now - start) / life;
        if (t >= 1) return false;
        for (const p of sprites) {
          p.vel.y += gravity * dt;
          p.sp.position.addScaledVector(p.vel, dt);
          (p.sp.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - t);
        }
        return true;
      },
      dispose: () => {
        for (const p of sprites) this.disposeSprite(p.sp);
      },
    });
  }

  /** Orb projectile with a trailing spark stream; calls onArrive at the target. */
  projectile(from: THREE.Vector3, to: THREE.Vector3, color: number, onArrive?: () => void): void {
    const dist = from.distanceTo(to);
    const duration = Math.max(240, Math.min(750, dist * 95));
    const orb = this.makeGlow(from, color, 0.95, 1);
    const core = this.makeGlow(from, 0xffffff, 0.42, 0.95);
    const trail: { sp: THREE.Sprite; born: number }[] = [];
    const start = performance.now();
    let lastTrail = 0;
    const tmp = new THREE.Vector3();
    this.items.push({
      update: (now, dt) => {
        const t = (now - start) / duration;
        if (t >= 1) {
          onArrive?.();
          return false;
        }
        tmp.lerpVectors(from, to, t);
        tmp.y += Math.sin(Math.PI * t) * Math.min(0.9, dist * 0.09 + 0.25);
        orb.position.copy(tmp);
        core.position.copy(tmp);
        const pulse = 1 + Math.sin(now / 40) * 0.12;
        orb.scale.set(0.95 * pulse, 0.95 * pulse, 1);
        if (now - lastTrail > 26) {
          lastTrail = now;
          trail.push({ sp: this.makeGlow(tmp, color, 0.45, 0.85), born: now });
        }
        for (let i = trail.length - 1; i >= 0; i--) {
          const tr = trail[i];
          const age = (now - tr.born) / 320;
          if (age >= 1) {
            this.disposeSprite(tr.sp);
            trail.splice(i, 1);
            continue;
          }
          const m = tr.sp.material as THREE.SpriteMaterial;
          m.opacity = 0.85 * (1 - age);
          const s = 0.45 * (1 - age * 0.6);
          tr.sp.scale.set(s, s, 1);
          void dt;
        }
        return true;
      },
      dispose: () => {
        this.disposeSprite(orb);
        this.disposeSprite(core);
        for (const tr of trail) this.disposeSprite(tr.sp);
        trail.length = 0;
      },
    });
  }

  /** Jagged lightning chain between two points with flicker and re-jitter. */
  lightning(from: THREE.Vector3, to: THREE.Vector3, color: number): void {
    const duration = 430;
    const count = 10;
    const sprites: THREE.Sprite[] = [];
    const cores: THREE.Sprite[] = [];
    for (let i = 0; i < count; i++) {
      sprites.push(this.makeGlow(from, color, 0.62, 0.95));
      cores.push(this.makeGlow(from, 0xffffff, 0.32, 1));
    }
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize().multiplyScalar(Math.min(0.55, 0.22 + len * 0.05));
    const side2 = new THREE.Vector3().crossVectors(dir, side).normalize().multiplyScalar(Math.min(0.4, 0.16 + len * 0.04));
    const tmp = new THREE.Vector3();
    const place = (): void => {
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        tmp.lerpVectors(from, to, t);
        const k = Math.sin(Math.PI * t);
        tmp.addScaledVector(side, rand(-1, 1) * k);
        tmp.addScaledVector(side2, rand(-1, 1) * k);
        sprites[i].position.copy(tmp);
        cores[i].position.copy(tmp);
      }
    };
    place();
    const start = performance.now();
    let nextJitter = 0;
    this.items.push({
      update: (now) => {
        const t = (now - start) / duration;
        if (t >= 1) return false;
        if (now >= nextJitter) {
          place();
          nextJitter = now + 45;
        }
        const op = t > 0.6 ? Math.max(0, 1 - (t - 0.6) / 0.4) : 1;
        for (const sp of sprites) (sp.material as THREE.SpriteMaterial).opacity = 0.95 * op;
        for (const sp of cores) (sp.material as THREE.SpriteMaterial).opacity = op;
        return true;
      },
      dispose: () => {
        for (const sp of [...sprites, ...cores]) this.disposeSprite(sp);
      },
    });
    const ground = to.clone();
    ground.y -= 0.5;
    this.shockwave(ground, color, { from: 0.2, to: 1.6, duration: 520 });
    this.flash(to, color, 2.2, 360);
  }

  /** Fire column: rising flame particles plus a warm ground ring. */
  flames(pos: THREE.Vector3, color = 0xff7020): void {
    this.shockwave(pos, 0xff5020, { from: 0.2, to: 1.9, duration: 650 });
    const sprites: { sp: THREE.Sprite; vy: number; vx: number; vz: number; born: number }[] = [];
    const count = 14;
    const start = performance.now();
    for (let i = 0; i < count; i++) {
      const p = pos.clone().add(new THREE.Vector3(rand(-0.35, 0.35), 0.08, rand(-0.35, 0.35)));
      const c = i % 3 === 0 ? 0xffe080 : i % 3 === 1 ? color : 0xff3010;
      const sp = this.makeGlow(p, c, rand(0.45, 0.9), 0);
      sprites.push({ sp, vy: rand(1.3, 2.6), vx: rand(-0.4, 0.4), vz: rand(-0.4, 0.4), born: start + i * 18 });
    }
    const life = 950;
    this.items.push({
      update: (now, dt) => {
        const t = (now - start) / life;
        if (t >= 1) return false;
        for (const p of sprites) {
          if (now < p.born) continue;
          p.sp.position.y += p.vy * dt;
          p.sp.position.x += p.vx * dt;
          p.sp.position.z += p.vz * dt;
          const age = (now - p.born) / (life - 150);
          const m = p.sp.material as THREE.SpriteMaterial;
          m.opacity = Math.max(0, (1 - age) * Math.min(1, age * 8 + 0.25));
          const s = 0.5 + age * 0.55;
          p.sp.scale.set(s, s, 1);
        }
        return true;
      },
      dispose: () => {
        for (const p of sprites) this.disposeSprite(p.sp);
      },
    });
  }

  /** Summon circle: double ground ring, light pillar and rising sparkles. */
  summonCircle(pos: THREE.Vector3, color = 0xffe070): void {
    this.shockwave(pos, color, { from: 0.15, to: 1.6, duration: 850, opacity: 0.9 });
    this.shockwave(pos, 0xffffff, { from: 0.1, to: 0.95, duration: 620, opacity: 0.65 });
    const geo = new THREE.CylinderGeometry(0.26, 0.5, 2.6, 16, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pillar = new THREE.Mesh(geo, mat);
    pillar.position.copy(pos).add(new THREE.Vector3(0, 1.05, 0));
    pillar.renderOrder = 16;
    this.scene.add(pillar);
    const start = performance.now();
    this.items.push({
      update: (now) => {
        const t = (now - start) / 760;
        if (t >= 1) return false;
        pillar.scale.set(1 + t * 0.2, 0.55 + t * 0.55, 1 + t * 0.2);
        mat.opacity = 0.5 * Math.min(1, t * 8 + 0.2) * (1 - t * t);
        return true;
      },
      dispose: () => {
        this.scene.remove(pillar);
        geo.dispose();
        mat.dispose();
      },
    });
    this.burst(pos.clone().add(new THREE.Vector3(0, 0.25, 0)), color, {
      count: 14,
      speed: 1.1,
      life: 850,
      gravity: -1.1,
      size: 0.4,
      color2: 0xffffff,
    });
  }

  /** Pulsing aura around a unit (shield, potions, heals). */
  aura(pos: THREE.Vector3, color: number, duration = 900): void {
    const glow = this.makeGlow(pos, color, 1.0, 0.55);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(this.ringGeometry, mat);
    ring.position.set(pos.x, pos.y - 0.55, pos.z);
    ring.renderOrder = 18;
    this.scene.add(ring);
    const start = performance.now();
    this.items.push({
      update: (now) => {
        const t = (now - start) / duration;
        if (t >= 1) return false;
        const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 5);
        const s = 1.2 + pulse * 0.35;
        glow.scale.set(s, s, 1);
        (glow.material as THREE.SpriteMaterial).opacity = 0.5 * (1 - t);
        ring.scale.setScalar(0.55 + t * 0.85);
        mat.opacity = 0.85 * (1 - t);
        return true;
      },
      dispose: () => {
        this.disposeSprite(glow);
        this.scene.remove(ring);
        mat.dispose();
      },
    });
  }

  /** Teleport: collapse at the origin and reappear at the destination. */
  teleport(from: THREE.Vector3, to: THREE.Vector3, color = 0x9f8fff): void {
    this.shockwave(from, color, { from: 0.9, to: 0.15, duration: 320, opacity: 0.85 });
    this.burst(from.clone().add(new THREE.Vector3(0, 0.5, 0)), color, { count: 8, speed: 1.2, life: 450, gravity: -1, size: 0.35 });
    this.shockwave(to, color, { from: 0.1, to: 1.5, duration: 650, opacity: 0.9 });
    this.flash(to.clone().add(new THREE.Vector3(0, 0.6, 0)), color, 1.8, 380);
    this.burst(to.clone().add(new THREE.Vector3(0, 0.4, 0)), color, { count: 10, speed: 1.3, life: 620, gravity: -1.4, size: 0.38 });
  }

  update(now: number, dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (!it.update(now, dt)) {
        it.dispose();
        this.items.splice(i, 1);
      }
    }
  }

  /**
   * Blood spray from a living unit: droplets arc away from the hit point with
   * gravity, burst on the ground with brief splats and a red impact flash.
   */
  blood(pos: THREE.Vector3, groundY: number, opts: BloodOpts = {}): void {
    const count = opts.count ?? (opts.big ? 24 : 13);
    let dir: THREE.Vector3 | null = opts.dir ? opts.dir.clone().setY(0) : null;
    if (dir && dir.lengthSq() < 1e-4) dir = null;
    if (dir) dir.normalize();
    const tex = getDropTexture();
    const start = performance.now();
    const gravity = -9.2;

    interface Drop {
      sp: THREE.Sprite;
      mat: THREE.SpriteMaterial;
      vel: THREE.Vector3;
      size: number;
      landed: boolean;
      landAt: number;
    }
    const drops: Drop[] = [];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: BLOOD_COLORS[i % BLOOD_COLORS.length],
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const sp = new THREE.Sprite(mat);
      const size = (opts.big ? 0.17 : 0.125) * rand(0.75, 1.3);
      sp.scale.set(size * 0.8, size * 1.2, 1);
      sp.position.copy(pos).add(new THREE.Vector3(rand(-0.16, 0.16), rand(-0.14, 0.2), rand(-0.16, 0.16)));
      sp.renderOrder = 22;
      this.scene.add(sp);

      const ang = Math.random() * Math.PI * 2;
      const out = rand(0.5, 1.8) * (opts.big ? 1.25 : 1);
      let vx = Math.cos(ang) * out;
      let vz = Math.sin(ang) * out;
      let vy = rand(0.9, 2.5) * (opts.big ? 1.1 : 1);
      if (dir) {
        const k = rand(1.0, 2.6) * (opts.big ? 1.25 : 1);
        vx = dir.x * k + Math.cos(ang) * out * 0.5;
        vz = dir.z * k + Math.sin(ang) * out * 0.5;
        vy = rand(1.1, 2.7);
      }
      drops.push({
        sp,
        mat,
        vel: new THREE.Vector3(vx, vy, vz),
        size,
        landed: false,
        landAt: 0,
      });
    }

    // Ground splats around the victim (dark red stains fading out).
    interface Splat {
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      born: number;
      life: number;
    }
    const splats: Splat[] = [];
    const splatCount = opts.big ? 3 : 2;
    const splatGeo = new THREE.CircleGeometry(0.5, 16).rotateX(-Math.PI / 2);
    for (let i = 0; i < splatCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: getSplatTexture(),
        color: 0x8c0d16,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(splatGeo, mat);
      const a = Math.random() * Math.PI * 2;
      const d = rand(0.08, 0.4);
      mesh.position.set(pos.x + Math.cos(a) * d, groundY + 0.012 + i * 0.002, pos.z + Math.sin(a) * d);
      const s = (opts.big ? 0.56 : 0.42) * rand(0.75, 1.2);
      mesh.scale.set(s, 1, s);
      mesh.rotation.y = Math.random() * Math.PI * 2;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      splats.push({ mesh, mat, born: start, life: 1500 + i * 200 });
    }

    this.flash(pos, 0xff2f38, opts.big ? 1.55 : 1.05, 180);

    this.items.push({
      update: (now, dt) => {
        let alive = false;
        for (const d of drops) {
          if (d.landed) {
            const t = (now - d.landAt) / 650;
            if (t >= 1) {
              d.mat.opacity = 0;
              continue;
            }
            alive = true;
            d.mat.opacity = 0.9 * (1 - t);
          } else {
            alive = true;
            d.mat.opacity = Math.min(1, d.mat.opacity + dt * 14);
            d.vel.y += gravity * dt;
            d.sp.position.addScaledVector(d.vel, dt);
            if (d.sp.position.y <= groundY + 0.03) {
              // Flatten into a little puddle that fades where the drop lands.
              d.sp.position.y = groundY + 0.03;
              d.sp.scale.set(d.size * 2.3, d.size * 0.55, 1);
              d.landed = true;
              d.landAt = now;
              d.mat.opacity = 0.9;
            }
          }
        }
        for (const s of splats) {
          const t = (now - s.born) / s.life;
          if (t >= 1) {
            s.mat.opacity = 0;
            continue;
          }
          alive = true;
          s.mat.opacity = 0.8 * Math.min(1, t * 8) * (1 - t);
        }
        return alive;
      },
      dispose: () => {
        for (const d of drops) this.disposeSprite(d.sp);
        for (const s of splats) {
          this.scene.remove(s.mesh);
          s.mat.dispose();
        }
        splatGeo.dispose();
      },
    });
  }

  /**
   * Black smoke burst for undead units: charcoal puffs drift up, expand and
   * fade, with a few violet necromantic wisps and a dark ring at the feet.
   */
  darkSmoke(pos: THREE.Vector3, opts: SmokeOpts = {}): void {
    const count = opts.count ?? (opts.big ? 22 : 12);
    const tex = getSmokeTexture();
    const start = performance.now();

    interface Puff {
      sp: THREE.Sprite;
      mat: THREE.SpriteMaterial;
      vx: number;
      vy: number;
      vz: number;
      s0: number;
      grow: number;
      rotSpeed: number;
      delay: number;
      life: number;
    }
    const puffs: Puff[] = [];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: SMOKE_COLORS[i % SMOKE_COLORS.length],
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      mat.rotation = Math.random() * Math.PI * 2;
      const sp = new THREE.Sprite(mat);
      const s0 = (opts.big ? 0.58 : 0.42) * rand(0.8, 1.25);
      sp.scale.set(s0, s0, 1);
      sp.position.copy(pos).add(new THREE.Vector3(rand(-0.2, 0.2), rand(-0.16, 0.22), rand(-0.2, 0.2)));
      sp.renderOrder = 21;
      this.scene.add(sp);
      puffs.push({
        sp,
        mat,
        vx: rand(-0.55, 0.55),
        vy: rand(0.35, 0.95),
        vz: rand(-0.55, 0.55),
        s0,
        grow: rand(1.2, 2.1),
        rotSpeed: rand(-1.6, 1.6),
        delay: i * 16,
        life: rand(0.95, 1.55) * 1000,
      });
    }

    // Violet necromantic wisps (additive glow).
    interface Wisp {
      sp: THREE.Sprite;
      mat: THREE.SpriteMaterial;
      vy: number;
      vx: number;
      life: number;
      delay: number;
    }
    const wisps: Wisp[] = [];
    const wispCount = opts.big ? 6 : 4;
    for (let i = 0; i < wispCount; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: i % 2 ? 0x7a5ad8 : 0x4a348c,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const s = rand(0.18, 0.32);
      sp.scale.set(s, s, 1);
      sp.position.copy(pos).add(new THREE.Vector3(rand(-0.2, 0.2), rand(-0.1, 0.2), rand(-0.2, 0.2)));
      sp.renderOrder = 23;
      this.scene.add(sp);
      wisps.push({
        sp,
        mat,
        vx: rand(-32, 32) / 100,
        vy: rand(0.5, 1.05),
        life: rand(650, 1050),
        delay: 40 + i * 30,
      });
    }

    const ringY = Math.max(0.05, (opts.groundY ?? pos.y - 0.6) + 0.05);
    this.shockwave(new THREE.Vector3(pos.x, ringY, pos.z), 0x3a2c58, {
      from: 0.16,
      to: opts.big ? 1.15 : 0.8,
      duration: 480,
      opacity: 0.55,
    });
    this.flash(pos, 0x6a4ac8, opts.big ? 1.45 : 0.95, 220);

    this.items.push({
      update: (now, dt) => {
        let alive = false;
        for (const p of puffs) {
          const age = now - start - p.delay;
          if (age < 0) {
            alive = true;
            continue;
          }
          const t = age / p.life;
          if (t >= 1) {
            p.mat.opacity = 0;
            continue;
          }
          alive = true;
          p.vy += 0.22 * dt;
          p.sp.position.x += p.vx * dt;
          p.sp.position.y += p.vy * dt;
          p.sp.position.z += p.vz * dt;
          const s = p.s0 * (1 + t * p.grow);
          p.sp.scale.set(s, s, 1);
          p.mat.rotation += p.rotSpeed * dt;
          p.mat.opacity = 0.92 * Math.min(1, t * 6) * (1 - t);
        }
        for (const w of wisps) {
          const age = now - start - w.delay;
          if (age < 0) {
            alive = true;
            continue;
          }
          const t = age / w.life;
          if (t >= 1) {
            w.mat.opacity = 0;
            continue;
          }
          alive = true;
          w.sp.position.x += w.vx * dt;
          w.sp.position.y += w.vy * dt;
          w.mat.opacity = 0.75 * Math.sin(Math.min(1, t * 4) * Math.PI * 0.5) * (1 - t);
        }
        return alive;
      },
      dispose: () => {
        for (const p of puffs) this.disposeSprite(p.sp);
        for (const w of wisps) this.disposeSprite(w.sp);
      },
    });
  }

  clear(): void {
    for (const it of this.items) it.dispose();
    this.items = [];
  }
}

/** Soft radial glow sprite texture (white centre fading to transparent). */
export function makeGlowTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}
