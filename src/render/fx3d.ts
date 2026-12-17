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
