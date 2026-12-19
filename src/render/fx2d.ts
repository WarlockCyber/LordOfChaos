// Spell and combat effects for the flat 2D view (PixiJS Graphics).
// Everything is drawn into a single overlay Graphics each frame; coordinates
// are in map pixels (cell centre = (x + 0.5) * TILE, (y + 0.5) * TILE).
import type { Graphics } from 'pixi.js';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grav: number;
  life: number;
  born: number;
  size: number;
  color: number;
}
interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  born: number;
  color: number;
  width: number;
}
interface Orb {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  life: number;
  born: number;
  color: number;
  onArrive?: () => void;
}
interface Bolt {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  life: number;
  born: number;
  color: number;
  seed: number;
}
interface Flash {
  x: number;
  y: number;
  life: number;
  born: number;
  color: number;
  size: number;
}
interface Aura {
  x: number;
  y: number;
  life: number;
  born: number;
  color: number;
}
interface Smoke {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size0: number;
  size1: number;
  life: number;
  born: number;
  color: number;
}

function easeOut(t: number): number {
  const c = 1 - Math.min(1, Math.max(0, t));
  return 1 - c * c * c;
}
function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export class Effects2D {
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private orbs: Orb[] = [];
  private bolts: Bolt[] = [];
  private flashes: Flash[] = [];
  private auras: Aura[] = [];
  private smokes: Smoke[] = [];
  private last = 0;

  active(): boolean {
    return (
      this.particles.length +
        this.rings.length +
        this.orbs.length +
        this.bolts.length +
        this.flashes.length +
        this.auras.length +
        this.smokes.length >
      0
    );
  }

  clear(): void {
    this.particles = [];
    this.rings = [];
    this.orbs = [];
    this.bolts = [];
    this.flashes = [];
    this.auras = [];
    this.smokes = [];
    this.last = 0;
  }

  update(now: number): void {
    if (!this.last) this.last = now;
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if ((now - p.born) / p.life >= 1) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      if ((now - s.born) / s.life >= 1) {
        this.smokes.splice(i, 1);
        continue;
      }
      s.vy -= 10 * dt;
      s.vx *= 0.98;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
    this.rings = this.rings.filter((r) => now - r.born < r.life);
    this.flashes = this.flashes.filter((f) => now - f.born < f.life);
    this.auras = this.auras.filter((a) => now - a.born < a.life);
    this.bolts = this.bolts.filter((b) => now - b.born < b.life);
    const arrived: Orb[] = [];
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      if ((now - o.born) / o.life >= 1) {
        arrived.push(o);
        this.orbs.splice(i, 1);
      }
    }
    for (const o of arrived) o.onArrive?.();
  }

  ring(x: number, y: number, r0: number, r1: number, color: number, life = 550, width = 3): void {
    this.rings.push({ x, y, r0, r1, life, born: performance.now(), color, width });
  }

  flash(x: number, y: number, color: number, size = 16, life = 300): void {
    this.flashes.push({ x, y, color, size, life, born: performance.now() });
  }

  burst(x: number, y: number, color: number, count = 10, speed = 110, life = 600, gravity = 220, size = 3.5): void {
    const born = performance.now();
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = speed * rand(0.35, 1);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 20,
        grav: gravity,
        life,
        born,
        size: size * rand(0.7, 1.2),
        color,
      });
    }
  }

  projectile(x0: number, y0: number, x1: number, y1: number, color: number, onArrive?: () => void): void {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const life = Math.max(240, Math.min(750, dist * 0.85));
    this.orbs.push({ x0, y0, x1, y1, color, life, born: performance.now(), onArrive });
  }

  lightning(x0: number, y0: number, x1: number, y1: number, color: number): void {
    const now = performance.now();
    this.bolts.push({ x0, y0, x1, y1, color, life: 430, born: now, seed: Math.random() * 1000 });
    const dist = Math.hypot(x1 - x0, y1 - y0);
    this.ring(x1, y1, 6, Math.min(55, 20 + dist * 0.5), color, 520, 3);
    this.flash(x1, y1, color, 22, 360);
  }

  flames(x: number, y: number, color = 0xff7020): void {
    this.ring(x, y, 6, 52, 0xff5020, 650, 3);
    const born = performance.now();
    for (let i = 0; i < 14; i++) {
      const c = i % 3 === 0 ? 0xffe080 : i % 3 === 1 ? color : 0xff3010;
      this.particles.push({
        x: x + rand(-14, 14),
        y: y + rand(-6, 6),
        vx: rand(-18, 18),
        vy: rand(-90, -40),
        grav: -50,
        life: 850,
        born: born + i * 18,
        size: rand(3, 7),
        color: c,
      });
    }
  }

  summonCircle(x: number, y: number, color = 0xffe070): void {
    this.ring(x, y, 5, 50, color, 850, 4);
    this.ring(x, y, 3, 28, 0xffffff, 620, 2);
    this.flash(x, y, color, 26, 700);
    const born = performance.now();
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = rand(6, 26);
      this.particles.push({
        x: x + Math.cos(ang) * r,
        y: y + Math.sin(ang) * r * 0.6,
        vx: rand(-14, 14),
        vy: rand(-75, -30),
        grav: -30,
        life: 850,
        born: born + i * 8,
        size: rand(2.5, 5),
        color: i % 2 === 0 ? color : 0xffffff,
      });
    }
  }

  aura(x: number, y: number, color: number, life = 900): void {
    this.auras.push({ x, y, color, life, born: performance.now() });
  }

  teleport(x0: number, y0: number, x1: number, y1: number, color = 0x9f8fff): void {
    this.ring(x0, y0, 40, 6, color, 320, 3);
    this.burst(x0, y0, color, 8, 80, 450, 60, 3);
    this.ring(x1, y1, 5, 48, color, 650, 3);
    this.flash(x1, y1, color, 20, 380);
    this.burst(x1, y1, color, 10, 90, 600, 80, 3);
  }

  /**
   * Blood droplets spraying from a living unit: red drops arc out with gravity
   * and fade; a short red impact flash marks the hit.
   */
  blood(x: number, y: number, count = 12, big = false, dirX = 0, dirY = 0): void {
    const born = performance.now();
    const colors = [0xd82432, 0xb0141e, 0xef3b3b, 0x8e0c14];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = (big ? 125 : 95) * rand(0.35, 1.15);
      const bias = big ? 85 : 62;
      this.particles.push({
        x: x + rand(-3, 3),
        y: y + rand(-5, 2),
        vx: Math.cos(ang) * sp + dirX * bias,
        vy: Math.sin(ang) * sp - (big ? 75 : 48) + dirY * bias,
        grav: 540,
        life: rand(380, 700) * (big ? 1.15 : 1),
        born,
        size: (big ? 3.6 : 2.7) * rand(0.6, 1.25),
        color: colors[i % colors.length],
      });
    }
    this.flash(x, y, 0xff3038, big ? 18 : 12, 200);
  }

  /**
   * Black smoke for undead units: charcoal puffs rise, expand and fade with a
   * few violet necromantic wisps.
   */
  darkSmoke(x: number, y: number, big = false): void {
    const born = performance.now();
    const count = big ? 14 : 8;
    const colors = [0x342e46, 0x262034, 0x423a58, 0x1a1626];
    for (let i = 0; i < count; i++) {
      this.smokes.push({
        x: x + rand(-8, 8),
        y: y + rand(-10, 5),
        vx: rand(-16, 16),
        vy: rand(-42, -16),
        size0: (big ? 7.5 : 5.6) * rand(0.8, 1.2),
        size1: (big ? 25 : 18) * rand(0.8, 1.25),
        life: rand(720, 1180) * (big ? 1.2 : 1),
        born: born + i * 18,
        color: colors[i % colors.length],
      });
    }
    const wisps = big ? 5 : 3;
    for (let i = 0; i < wisps; i++) {
      this.particles.push({
        x: x + rand(-6, 6),
        y: y + rand(-7, 4),
        vx: rand(-22, 22),
        vy: rand(-65, -28),
        grav: -20,
        life: rand(520, 820),
        born: born + i * 25,
        size: rand(1.6, 3.2),
        color: i % 2 ? 0x6a4ac8 : 0x9a7ae0,
      });
    }
    this.flash(x, y, 0x40305a, big ? 16 : 10, 240);
  }

  draw(g: Graphics): void {
    g.clear();
    const now = performance.now();

    // Ground auras.
    for (const a of this.auras) {
      const t = (now - a.born) / a.life;
      if (t >= 1) continue;
      const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 5);
      const r = 14 + pulse * 5 + t * 10;
      g.circle(a.x, a.y, r).stroke({ width: 2, color: a.color, alpha: 0.85 * (1 - t) });
      g.circle(a.x, a.y, r * 0.55).fill({ color: a.color, alpha: 0.18 * (1 - t) });
    }

    // Expanding rings.
    for (const r of this.rings) {
      const t = (now - r.born) / r.life;
      if (t >= 1) continue;
      const rad = r.r0 + (r.r1 - r.r0) * easeOut(t);
      g.circle(r.x, r.y, Math.max(1, rad)).stroke({ width: r.width, color: r.color, alpha: 0.9 * (1 - t) });
    }

    // Flashes.
    for (const f of this.flashes) {
      const t = (now - f.born) / f.life;
      if (t >= 1) continue;
      const rad = f.size * (0.4 + easeOut(Math.min(1, t * 1.6)));
      g.circle(f.x, f.y, rad).fill({ color: f.color, alpha: 0.55 * (1 - t) });
      g.circle(f.x, f.y, rad * 0.45).fill({ color: 0xffffff, alpha: 0.5 * (1 - t) });
    }

    // Projectiles with a small trail.
    for (const o of this.orbs) {
      const t = (now - o.born) / o.life;
      if (t >= 1) continue;
      for (let k = 1; k <= 4; k++) {
        const tt = Math.max(0, t - k * 0.05);
        const px = o.x0 + (o.x1 - o.x0) * tt;
        const py = o.y0 + (o.y1 - o.y0) * tt - Math.sin(Math.PI * tt) * 18;
        g.circle(px, py, 6 - k).fill({ color: o.color, alpha: 0.35 * (1 - k / 5) });
      }
      const px = o.x0 + (o.x1 - o.x0) * t;
      const py = o.y0 + (o.y1 - o.y0) * t - Math.sin(Math.PI * t) * 18;
      g.circle(px, py, 7).fill({ color: o.color, alpha: 0.95 });
      g.circle(px, py, 3.5).fill({ color: 0xffffff, alpha: 0.95 });
    }

    // Lightning bolts (jittered polyline, re-randomised each frame).
    for (const b of this.bolts) {
      const t = (now - b.born) / b.life;
      if (t >= 1) continue;
      const alpha = t > 0.6 ? Math.max(0, 1 - (t - 0.6) / 0.4) : 1;
      const dx = b.x1 - b.x0;
      const dy = b.y1 - b.y0;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      const segs = 10;
      const jitter = Math.min(24, 8 + len * 0.04);
      const frame = Math.floor(now / 45);
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        let off = 0;
        if (i > 0 && i < segs) {
          const n = Math.sin((b.seed + i * 12.9898 + frame * 78.233) * 43758.5453);
          off = (n - Math.floor(n) - 0.5) * 2 * jitter * Math.sin(Math.PI * f);
        }
        pts.push({ x: b.x0 + dx * f + nx * off, y: b.y0 + dy * f + ny * off });
      }
      for (let w = 0; w < 2; w++) {
        g.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
        g.stroke({ width: w === 0 ? 7 : 3, color: w === 0 ? b.color : 0xffffff, alpha: (w === 0 ? 0.8 : 1) * alpha });
      }
      g.circle(b.x1, b.y1, 16).fill({ color: b.color, alpha: 0.6 * alpha });
      g.circle(b.x1, b.y1, 7).fill({ color: 0xffffff, alpha: 0.7 * alpha });
    }

    // Dark smoke puffs (undead hurt/death), drawn behind the bright particles.
    for (const s of this.smokes) {
      const t = (now - s.born) / s.life;
      if (t < 0 || t >= 1) continue;
      const r = s.size0 + (s.size1 - s.size0) * t;
      const fade = Math.min(1, t * 5) * (1 - t);
      g.circle(s.x, s.y, r).fill({ color: s.color, alpha: 0.72 * fade });
      g.circle(s.x + r * 0.18, s.y - r * 0.12, r * 0.6).fill({ color: 0x12101a, alpha: 0.55 * fade });
    }

    // Particles.
    for (const p of this.particles) {
      const t = (now - p.born) / p.life;
      if (t < 0 || t >= 1) continue;
      g.circle(p.x, p.y, Math.max(0.5, p.size * (1 - t * 0.5))).fill({ color: p.color, alpha: Math.max(0, 1 - t) });
    }
  }
}
