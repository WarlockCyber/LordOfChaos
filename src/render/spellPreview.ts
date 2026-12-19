// Animated spell-action preview for spell cards/help panels.
//
// Each spell is rendered as a small looping canvas animation that matches the
// effect the game applies: summons rise from a rune circle, potions bubble in
// a flask, fire burns, lightning arcs, bolts fly, and so on. Everything is
// drawn procedurally with Canvas 2D — no assets are loaded.
import { SPELLS } from '../core/spells';
import { ModelStage, type StageUnitSpec } from './modelStage';

export type SpellPreviewKind =
  | 'summon'
  | 'dragon'
  | 'potion'
  | 'fire'
  | 'blob'
  | 'vine'
  | 'flood'
  | 'bolt'
  | 'lightning'
  | 'attack'
  | 'curse'
  | 'subversion'
  | 'enchant'
  | 'teleport'
  | 'eye'
  | 'shield'
  | 'generic';

const W = 200;
const H = 112;
const DUR = 2600;

const COLORS: Record<string, string> = {
  gold_dragon: '#ffd24a',
  green_dragon: '#62d86a',
  red_dragon: '#ff5d3a',
  pixie: '#ff9cf0',
  dwarf: '#c9a36a',
  goblin: '#7fd95a',
  troll: '#8fbf6a',
  giant: '#7fb7ff',
  centaur: '#d8b06a',
  unicorn: '#e8dcff',
  pegasus: '#bfe8ff',
  gryphon: '#ffd27a',
  elephant: '#a8a8b8',
  gorilla: '#b08a5a',
  lion: '#ffcc55',
  bear: '#b97a45',
  crocodile: '#6fc98a',
  giant_bat: '#9a86c8',
  harpy: '#9fe0c8',
  giant_spider: '#b0e060',
  zombie: '#8fbf6a',
  ghost: '#a8e8ff',
  vampire: '#ff7090',
  spectre: '#b0f0ff',
  demon: '#ff5a3c',
  strength_potion: '#ff6a4a',
  protection_potion: '#6ab0ff',
  invisibility_potion: '#cfd4e8',
  speed_potion: '#ffe066',
  flying_potion: '#7fe0ff',
  super_potion: '#ff9cf0',
  healing_potion: '#6fe08a',
  magic_fire: '#ff7a30',
  gooey_blob: '#7fdc3a',
  tangle_vine: '#5fd06a',
  flood: '#4aa8ff',
  enchant: '#ffd86a',
  subversion: '#c080ff',
  curse: '#b060ff',
  magic_attack: '#ff5a70',
  magic_bolt: '#8fd0ff',
  magic_lightning: '#bfe8ff',
  teleport: '#a98bff',
  magic_eye: '#7fe8d8',
  magic_shield: '#8fc8ff',
};

const BY_ID: Record<string, SpellPreviewKind> = {
  magic_fire: 'fire',
  gooey_blob: 'blob',
  tangle_vine: 'vine',
  flood: 'flood',
  magic_bolt: 'bolt',
  magic_lightning: 'lightning',
  magic_attack: 'attack',
  curse: 'curse',
  subversion: 'subversion',
  enchant: 'enchant',
  teleport: 'teleport',
  magic_eye: 'eye',
  magic_shield: 'shield',
};

/** Which animation plays for a spell id. */
export function spellPreviewKind(id: string): SpellPreviewKind {
  if (BY_ID[id]) return BY_ID[id];
  const spell = SPELLS[id];
  if (!spell) return 'generic';
  if (spell.category === 'dragon') return 'dragon';
  if (spell.category === 'potion') return 'potion';
  if (spell.category === 'summon') return 'summon';
  return 'generic';
}

/** Signature colour of a spell's animation. */
export function spellPreviewColor(id: string): string {
  return COLORS[id] ?? '#c8a8ff';
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function easeOut(t: number): number {
  const c = 1 - clamp01(t);
  return 1 - c * c * c;
}

function rnd(seed: number): number {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hexA(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mixColor(a: number, b: number, k: number): number {
  const t = clamp01(k);
  const mix = (x: number, y: number) => Math.round(x + (y - x) * t);
  const r = mix((a >> 16) & 255, (b >> 16) & 255);
  const g = mix((a >> 8) & 255, (b >> 8) & 255);
  const bl = mix(a & 255, b & 255);
  return (r << 16) | (g << 8) | bl;
}

function withAlpha(ctx: CanvasRenderingContext2D, alpha: number, fn: () => void): void {
  ctx.save();
  ctx.globalAlpha *= clamp01(alpha);
  fn();
  ctx.restore();
}

function glow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number,
): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, hexA(color, alpha));
  g.addColorStop(1, hexA(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function flame(ctx: CanvasRenderingContext2D, x: number, baseY: number, w: number, h: number, fill: string): void {
  ctx.beginPath();
  ctx.moveTo(x - w / 2, baseY);
  ctx.bezierCurveTo(x - w * 0.9, baseY - h * 0.35, x - w * 0.15, baseY - h * 0.6, x, baseY - h);
  ctx.bezierCurveTo(x + w * 0.15, baseY - h * 0.6, x + w * 0.9, baseY - h * 0.35, x + w / 2, baseY);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Flat rune circle on the ground (ellipse with rotating dashes). */
function drawRuneCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  squash: number,
  color: string,
  t: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, squash);
  ctx.strokeStyle = hexA(color, 0.85);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([6, 8]);
  // 70 = 5 periods of the 14px dash pattern: seamless across the loop.
  ctx.lineDashOffset = -t * 70;
  ctx.strokeStyle = hexA(color, 0.7);
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawPotionGlyph(
  ctx: CanvasRenderingContext2D,
  id: string,
  x: number,
  y: number,
  color: string,
  t: number,
): void {
  const glyphColor = id === 'super_potion' ? `hsl(${Math.round(t * 360)}, 85%, 65%)` : color;
  const pulse = 0.8 + 0.2 * Math.sin(t * Math.PI * 4);
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= pulse;
  ctx.strokeStyle = glyphColor;
  ctx.fillStyle = glyphColor;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  switch (id) {
    case 'strength_potion':
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(0, -8);
      ctx.moveTo(-6, -2);
      ctx.lineTo(0, -8);
      ctx.lineTo(6, -2);
      ctx.stroke();
      break;
    case 'protection_potion':
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(8, -6);
      ctx.lineTo(8, 2);
      ctx.quadraticCurveTo(8, 8, 0, 11);
      ctx.quadraticCurveTo(-8, 8, -8, 2);
      ctx.lineTo(-8, -6);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'speed_potion':
      ctx.beginPath();
      ctx.moveTo(-7, -6);
      ctx.lineTo(0, 0);
      ctx.lineTo(-7, 6);
      ctx.moveTo(1, -6);
      ctx.lineTo(8, 0);
      ctx.lineTo(1, 6);
      ctx.stroke();
      break;
    case 'flying_potion':
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.quadraticCurveTo(-10, -6, -12, 2);
      ctx.quadraticCurveTo(-7, 0, 0, 6);
      ctx.quadraticCurveTo(7, 0, 12, 2);
      ctx.quadraticCurveTo(10, -6, 0, 2);
      ctx.stroke();
      break;
    case 'healing_potion':
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(0, 8);
      ctx.moveTo(-8, 0);
      ctx.lineTo(8, 0);
      ctx.stroke();
      break;
    case 'invisibility_potion':
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(-6, 6);
      ctx.lineTo(6, -6);
      ctx.stroke();
      break;
    default:
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 ? 3 : 9;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      break;
  }
  ctx.restore();
}

function spellStageUnits(id: string, kind: SpellPreviewKind): StageUnitSpec[] | null {
  switch (kind) {
    case 'summon':
    case 'dragon':
      return [{ kind: 'creature', defId: id, slot: 'walk', zoom: id.includes('dragon') ? 1.65 : 1 }];
    case 'attack':
      return [
        { kind: 'creature', defId: 'goblin', x: -0.78, slot: 'hit', timeOffset: 0.1 },
        { kind: 'creature', defId: 'goblin', x: 0, slot: 'hit', timeOffset: 0.55 },
        { kind: 'creature', defId: 'goblin', x: 0.78, slot: 'hit', timeOffset: 1.0 },
      ];
    case 'curse':
      return [{ kind: 'creature', defId: 'goblin', slot: 'hit' }];
    case 'subversion':
      return [{ kind: 'creature', defId: 'goblin', slot: 'walk' }];
    case 'teleport':
      return [{ kind: 'wizard', defId: 'wizard', slot: 'walk' }];
    case 'shield':
      return [{ kind: 'wizard', defId: 'wizard', slot: 'cast' }];
    default:
      return null;
  }
}

/** Whether the preview for this spell uses 3D animated models. */
export function spellPreviewUses3d(id: string): boolean {
  return spellStageUnits(id, spellPreviewKind(id)) !== null;
}

export class SpellPreview {
  private ctx: CanvasRenderingContext2D | null = null;
  private raf = 0;
  private id = '';
  private kind: SpellPreviewKind = 'generic';
  private color = '#c8a8ff';
  private start = 0;
  private disposed = false;
  private modelCanvas: HTMLCanvasElement | null = null;
  private stage: ModelStage | null = null;
  private modelKey = '';
  private modelActive = false;
  private modelReady = false;

  constructor(canvas: HTMLCanvasElement, modelCanvas?: HTMLCanvasElement) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ctx = ctx;
    }
    if (modelCanvas) {
      this.modelCanvas = modelCanvas;
      modelCanvas.style.opacity = '0';
      this.stage = new ModelStage(modelCanvas, {
        width: W,
        height: H,
        fov: 30,
        yaw: 0.42,
        elev: 0.15,
        fit: 1.14,
        shadow: true,
        onState: (state) => {
          this.modelReady = state !== 'loading';
        },
      });
      this.stage.setVisible(false);
    }
    this.raf = requestAnimationFrame(this.loop);
  }

  setSpell(id: string): void {
    if (id === this.id) return;
    this.id = id;
    this.kind = spellPreviewKind(id);
    this.color = spellPreviewColor(id);
    this.start = performance.now();
    this.refreshModel();
  }

  private refreshModel(): void {
    if (!this.modelCanvas || !this.stage) return;
    const specs = spellStageUnits(this.id, this.kind);
    if (!specs) {
      this.modelActive = false;
      this.modelKey = '';
      this.stage.setVisible(false);
      this.modelCanvas.style.opacity = '0';
      this.modelCanvas.style.transform = 'none';
      return;
    }
    const key = `${this.kind}:${this.id}`;
    if (key !== this.modelKey) {
      this.modelKey = key;
      this.modelReady = false;
      void this.stage.setUnits(specs);
    }
    this.modelActive = true;
    this.stage.setVisible(true);
  }

  /** Position/fade/tint the 3D model layer in sync with the 2D effect timeline. */
  private updateModel(t: number): void {
    const canvas = this.modelCanvas;
    const stage = this.stage;
    if (!canvas) return;
    if (!this.modelActive || !stage) return;
    if (!this.modelReady) {
      canvas.style.opacity = '0';
      return;
    }
    let opacity = 1;
    let tx = 0;
    let ty = 0;
    let scale = 1;
    switch (this.kind) {
      case 'summon':
      case 'dragon': {
        const appear = easeOut(clamp01((t - 0.08) / 0.3));
        const vanish = 1 - clamp01((t - 0.84) / 0.16);
        opacity = appear * vanish;
        scale = 0.3 + 0.7 * appear;
        ty = (1 - appear) * 14 + 2;
        break;
      }
      case 'attack': {
        const pulseT = (t * 2) % 1;
        const shake = Math.exp(-(((pulseT - 0.35) / 0.15) ** 2)) * 3;
        tx = Math.sin(t * Math.PI * 18) * shake;
        scale = 1.12;
        ty = 4;
        break;
      }
      case 'curse': {
        const tint = clamp01(t / 0.6);
        stage.setTint(0, mixColor(0xffffff, 0x8a5cd6, tint));
        const shrink = 1 - 0.12 * easeOut(clamp01((t - 0.4) / 0.5));
        opacity = 0.95 - 0.2 * tint;
        scale = 0.92 * shrink;
        ty = 2;
        break;
      }
      case 'subversion': {
        const k = easeOut(clamp01((t - 0.5) / 0.22));
        stage.setTint(0, mixColor(0xffffff, 0x9fc8ff, k));
        scale = 0.92;
        ty = 2;
        break;
      }
      case 'teleport': {
        const leave = 1 - clamp01((t - 0.05) / 0.32);
        const arrive = easeOut(clamp01((t - 0.55) / 0.25));
        if (t < 0.5) {
          opacity = leave;
          tx = -44;
          scale = 0.58 * (0.6 + 0.4 * leave);
        } else {
          opacity = arrive;
          tx = 44;
          scale = 0.58 * (0.4 + 0.6 * arrive);
        }
        ty = 2;
        break;
      }
      case 'shield': {
        scale = 0.82 + Math.sin(t * Math.PI * 4) * 0.015;
        ty = 2;
        break;
      }
      default:
        break;
    }
    canvas.style.opacity = clamp01(opacity).toFixed(3);
    canvas.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${scale.toFixed(3)})`;
  }

  destroy(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.stage?.destroy();
    this.stage = null;
    this.modelCanvas = null;
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (!this.start) this.start = now;
    const t = ((((now - this.start) % DUR) + DUR) % DUR) / DUR;
    if (this.ctx) this.draw(this.ctx, t, now);
    this.updateModel(t);
  };

  private draw(ctx: CanvasRenderingContext2D, t: number, now: number): void {
    const color = this.id === 'super_potion' ? `hsl(${Math.round(t * 360)}, 85%, 65%)` : this.color;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(W / 2, H * 0.45, 4, W / 2, H * 0.5, W * 0.72);
    bg.addColorStop(0, hexA(this.color, 0.2));
    bg.addColorStop(0.55, 'rgba(26, 21, 44, 0.94)');
    bg.addColorStop(1, 'rgba(10, 8, 18, 0.97)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Faint twinkling stars in the backdrop.
    for (let i = 0; i < 14; i++) {
      const x = rnd(i + 1) * W;
      const y = rnd(i + 51) * H;
      const tw = 0.12 + 0.3 * (0.5 + 0.5 * Math.sin(t * Math.PI * 4 + i * 1.3));
      withAlpha(ctx, tw, () => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, 1.2, 1.2);
      });
    }

    // Fade the effect at the loop boundary so restarts are smooth.
    const fade = Math.min(1, t / 0.07) * Math.min(1, (1 - t) / 0.12);
    ctx.save();
    ctx.globalAlpha = fade;
    switch (this.kind) {
      case 'summon':
      case 'dragon':
        this.drawSummon(ctx, t, color);
        break;
      case 'potion':
        this.drawPotion(ctx, t, color);
        break;
      case 'fire':
        this.drawFire(ctx, t, color);
        break;
      case 'blob':
        this.drawBlob(ctx, t, color);
        break;
      case 'vine':
        this.drawVine(ctx, t, color);
        break;
      case 'flood':
        this.drawFlood(ctx, t, color);
        break;
      case 'bolt':
        this.drawBolt(ctx, t, color);
        break;
      case 'lightning':
        this.drawLightning(ctx, t, color, now);
        break;
      case 'attack':
        this.drawAttack(ctx, t, color);
        break;
      case 'curse':
        this.drawCurse(ctx, t, color);
        break;
      case 'subversion':
        this.drawSubversion(ctx, t);
        break;
      case 'enchant':
        this.drawEnchant(ctx, t, color);
        break;
      case 'teleport':
        this.drawTeleport(ctx, t, color);
        break;
      case 'eye':
        this.drawEye(ctx, t, color);
        break;
      case 'shield':
        this.drawShield(ctx, t, color);
        break;
      default:
        this.drawGeneric(ctx, t, color);
        break;
    }
    ctx.restore();
  }

  private drawSummon(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const gy = H * 0.78;
    glow(ctx, cx, gy, 62, color, 0.3);

    const col = ctx.createLinearGradient(0, gy, 0, gy - 84);
    col.addColorStop(0, hexA(color, 0.42));
    col.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(cx - 30, gy);
    ctx.lineTo(cx - 15, gy - 84);
    ctx.lineTo(cx + 15, gy - 84);
    ctx.lineTo(cx + 30, gy);
    ctx.closePath();
    ctx.fill();

    drawRuneCircle(ctx, cx, gy, 42, 0.34, color, t);

    for (let i = 0; i < 12; i++) {
      const phase = (t * 2 + rnd(i + 3)) % 1;
      const x = cx + (rnd(i + 17) - 0.5) * 62;
      const y = gy - phase * 74;
      withAlpha(ctx, (1 - phase) * 0.9, () => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 1.2 + rnd(i + 29) * 1.4, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Flash when the 3D creature materialises above the rune circle.
    const appear = easeOut(clamp01((t - 0.08) / 0.3));
    const fade = 1 - clamp01((t - 0.45) / 0.3);
    withAlpha(ctx, appear * fade * 0.75, () => glow(ctx, cx, gy - 28, 40, color, 0.6));
  }

  private drawPotion(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const cy = H * 0.5;
    const potionColor = this.id === 'super_potion' ? color : this.color;
    glow(ctx, cx, cy + 8, 48, this.color, 0.32);

    for (let i = 0; i < 3; i++) {
      const p = (t * 2 + i / 3) % 1;
      const sx = cx + (i - 1) * 9 + Math.sin(p * Math.PI * 4 + i) * 5;
      const sy = cy - 26 - p * 22;
      withAlpha(ctx, (1 - p) * 0.55, () => {
        ctx.strokeStyle = '#e8e0ff';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + 6, sy - 6, sx, sy - 11);
        ctx.stroke();
      });
    }

    ctx.save();
    ctx.translate(cx, cy + 4);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.strokeStyle = 'rgba(230,232,255,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(-6, -30, 12, 18);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 4, 22, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 4, 20, 0, Math.PI * 2);
    ctx.clip();
    const waveY = 2 + Math.sin(t * Math.PI * 4) * 1.6;
    ctx.beginPath();
    ctx.moveTo(-22, waveY);
    for (let x = -22; x <= 22; x += 4) {
      ctx.lineTo(x, waveY + Math.sin(x * 0.25 + t * Math.PI * 4) * 1.8);
    }
    ctx.lineTo(22, 28);
    ctx.lineTo(-22, 28);
    ctx.closePath();
    ctx.fillStyle = hexA(potionColor, this.id === 'invisibility_potion' ? 0.35 : 0.85);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const p = (t * 2 + rnd(i + 4)) % 1;
      const bx = (rnd(i + 11) - 0.5) * 26;
      const by = 22 - p * 22;
      withAlpha(ctx, (1 - p * 0.6) * 0.85, () => {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bx, by, 1 + rnd(i + 23) * 1.8, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(235,238,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 4, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#b98a52';
    ctx.fillRect(-5, -35, 10, 6);
    ctx.restore();

    drawPotionGlyph(ctx, this.id, cx + 42, cy - 18, color, t);
  }

  private drawFire(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const gy = H * 0.84;
    glow(ctx, cx, gy - 8, 58, color, 0.35);
    ctx.fillStyle = 'rgba(20,8,6,0.65)';
    ctx.beginPath();
    ctx.ellipse(cx, gy, 52, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 5; i++) {
      const off = (i - 2) * 15;
      const flick = 0.82 + 0.18 * Math.sin(t * Math.PI * 6 + i * 1.9);
      const h = (i === 2 ? 66 : i % 2 === 0 ? 48 : 56) * flick;
      const w = i === 2 ? 22 : 17;
      flame(ctx, cx + off, gy, w, h, 'rgba(255,90,20,0.55)');
      flame(ctx, cx + off, gy, w * 0.62, h * 0.72, '#ffb02e');
      flame(ctx, cx + off, gy, w * 0.32, h * 0.45, '#fff3b0');
    }

    for (let i = 0; i < 12; i++) {
      const p = (t * 2 + rnd(i + 5)) % 1;
      const x = cx + (rnd(i + 31) - 0.5) * 76 + Math.sin(p * Math.PI * 3 + i) * 8;
      const y = gy - p * 84;
      withAlpha(ctx, (1 - p) * 0.9, () => {
        ctx.fillStyle = i % 3 ? '#ffb02e' : '#ffe680';
        ctx.beginPath();
        ctx.arc(x, y, 1 + rnd(i + 3) * 1.6, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  private drawBlob(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const gy = H * 0.8;
    glow(ctx, cx, gy, 60, color, 0.3);
    const grow = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
    const rx = 18 + 38 * grow;
    const ry = 4 + 10 * grow;
    ctx.fillStyle = hexA(color, 0.8);
    ctx.beginPath();
    ctx.ellipse(cx, gy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hexA('#d6ff8a', 0.35);
    ctx.beginPath();
    ctx.ellipse(cx - rx * 0.25, gy - ry * 0.25, rx * 0.45, ry * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 7; i++) {
      const p = (t * 2 + rnd(i + 8)) % 1;
      const bx = cx + (rnd(i + 21) - 0.5) * rx * 1.5;
      const by = gy + (rnd(i + 33) - 0.5) * ry;
      const r = (1.5 + rnd(i + 41) * 2.5) * (0.7 + 0.3 * Math.sin(t * Math.PI * 4 + i));
      withAlpha(ctx, 0.8 * (1 - Math.abs(p * 2 - 1) * 0.5), () => {
        ctx.strokeStyle = '#d6ff8a';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx, by, Math.max(0.5, r), 0, Math.PI * 2);
        ctx.stroke();
      });
    }

    for (let i = 0; i < 5; i++) {
      const p = (t * 2 + i / 5) % 1;
      const dx = cx + (i - 2) * 12 + Math.sin(p * 6 + i) * 3;
      const dy = 8 + p * (gy - 12);
      const r = 3.2 - p * 1.1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(dx - r * 0.6, dy - r * 0.3);
      ctx.lineTo(dx, dy - r * 2.2);
      ctx.lineTo(dx + r * 0.6, dy - r * 0.3);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawVine(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const gy = H * 0.84;
    glow(ctx, cx, gy - 20, 56, color, 0.28);
    ctx.fillStyle = 'rgba(20,30,18,0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, gy, 50, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 5; i++) {
      const cycle = (t + 1 - i * 0.07) % 1;
      const g = easeOut(clamp01(cycle / 0.75));
      const alpha = g * (1 - clamp01((cycle - 0.85) / 0.15));
      if (alpha <= 0.01) continue;
      const baseX = cx + (i - 2) * 17;
      const h = 48 + (i % 3) * 10;
      const sway = Math.sin(t * Math.PI * 4 + i) * 10 * (0.3 + g);
      const tipX = baseX + sway * 1.6;
      const tipY = gy - h * g;
      const ctrlX = baseX + sway;
      const ctrlY = gy - h * 0.5 * g;
      withAlpha(ctx, alpha, () => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(baseX, gy);
        ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
        ctx.stroke();
        for (const s of [0.45, 0.75]) {
          const x = (1 - s) ** 2 * baseX + 2 * (1 - s) * s * ctrlX + s ** 2 * tipX;
          const y = (1 - s) ** 2 * gy + 2 * (1 - s) * s * ctrlY + s ** 2 * tipY;
          const angle = (i % 2 ? -1 : 1) * 0.7 + sway * 0.03;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(angle);
          ctx.fillStyle = i % 2 ? '#9be07a' : '#7fdc6a';
          ctx.beginPath();
          ctx.ellipse(0, 0, 6, 2.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#e8ffb0';
        ctx.beginPath();
        ctx.arc(tipX, tipY, 2.6, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  private drawFlood(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const gy = H * 0.78;
    glow(ctx, cx, gy, 62, color, 0.3);
    for (let layer = 0; layer < 3; layer++) {
      const baseY = gy + 8 - layer * 9 - (0.5 - 0.5 * Math.cos(t * Math.PI * 2)) * 4;
      const speed = 2 + layer;
      const phaseOff = layer * 1.4;
      const waveY = (x: number) =>
        baseY + Math.sin(x * 0.12 + t * Math.PI * 2 * speed + phaseOff) * 3.2;
      ctx.beginPath();
      ctx.moveTo(0, waveY(-cx));
      for (let x = -cx; x <= W - cx; x += 6) ctx.lineTo(cx + x, waveY(x));
      ctx.lineTo(W, baseY + 44);
      ctx.lineTo(0, baseY + 44);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, baseY - 4, 0, baseY + 26);
      grad.addColorStop(0, hexA(layer === 0 ? '#bfe6ff' : color, 0.75 - layer * 0.15));
      grad.addColorStop(1, hexA('#123a78', 0.78));
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = hexA('#d8f0ff', 0.5);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = -cx; x <= W - cx; x += 6) {
        const y = waveY(x);
        if (x === -cx) ctx.moveTo(cx + x, y);
        else ctx.lineTo(cx + x, y);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 9; i++) {
      const p = (t * 2 + rnd(i + 9)) % 1;
      const x = cx + (rnd(i + 37) - 0.5) * 150;
      const y = gy + 2 - p * 34;
      withAlpha(ctx, (1 - p) * 0.8, () => {
        ctx.fillStyle = '#bfe6ff';
        ctx.beginPath();
        ctx.arc(x, y, 1.2 + rnd(i + 13), 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  private drawBolt(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const x0 = 34;
    const y0 = H * 0.56;
    const x1 = W - 36;
    const y1 = H * 0.6;
    glow(ctx, x0, y0, 22, color, 0.35);
    glow(ctx, x1, y1, 20, color, 0.35);
    drawRuneCircle(ctx, x0, y0 + 18, 16, 0.4, color, t);
    drawRuneCircle(ctx, x1, y1 + 18, 16, 0.4, color, t);

    const fly = clamp01(t / 0.55);
    if (fly < 1) {
      const p = easeOut(fly);
      const x = x0 + (x1 - x0) * p;
      const y = y0 + (y1 - y0) * p - Math.sin(p * Math.PI) * 14;
      for (let i = 1; i <= 7; i++) {
        const q = Math.max(0, p - i * 0.035);
        const tx = x0 + (x1 - x0) * q;
        const ty = y0 + (y1 - y0) * q - Math.sin(q * Math.PI) * 14;
        withAlpha(ctx, (1 - i / 8) * 0.7, () => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(tx, ty, 4.5 - i * 0.45, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      glow(ctx, x, y, 20, color, 0.8);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    const impactT = clamp01((t - 0.55) / 0.45);
    if (impactT > 0) {
      const r = 6 + impactT * 30;
      withAlpha(ctx, 1 - impactT, () => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x1, y1, r, 0, Math.PI * 2);
        ctx.stroke();
        glow(ctx, x1, y1, 26, color, 0.7);
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4 + 0.3;
          const d = r * 0.9;
          ctx.fillStyle = i % 2 ? '#ffffff' : color;
          ctx.beginPath();
          ctx.arc(x1 + Math.cos(a) * d, y1 + Math.sin(a) * d, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }
  }

  private drawLightning(ctx: CanvasRenderingContext2D, t: number, color: string, now: number): void {
    const topX = W * 0.42;
    const topY = 4;
    const tx = W * 0.58;
    const gy = H * 0.82;
    const pulse = 0.65 + 0.35 * Math.abs(Math.sin(t * Math.PI * 4));
    glow(ctx, tx, gy, 56, color, 0.35 * pulse);
    drawRuneCircle(ctx, tx, gy, 26, 0.38, color, t);

    const seed = Math.floor(now / 90);
    const pts: [number, number][] = [[topX, topY]];
    const segs = 8;
    for (let i = 1; i < segs; i++) {
      const f = i / segs;
      pts.push([
        topX + (tx - topX) * f + (rnd(seed + i * 7) - 0.5) * 22,
        topY + (gy - topY) * f,
      ]);
    }
    pts.push([tx, gy]);
    const stroke = (width: number, style: string) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.lineWidth = width;
      ctx.strokeStyle = style;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    };
    withAlpha(ctx, pulse, () => {
      stroke(8, hexA(color, 0.28));
      stroke(4, color);
      stroke(1.6, '#ffffff');
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(tx, gy, 16, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 7; i++) {
        const a = rnd(seed + i * 3) * Math.PI;
        const d = 18 + rnd(seed + i * 5) * 24;
        ctx.fillStyle = i % 2 ? color : '#ffffff';
        ctx.beginPath();
        ctx.arc(tx + Math.cos(a) * d, gy - Math.sin(a) * d * 0.5, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  private drawAttack(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const cy = H * 0.52;
    const pulseT = (t * 2) % 1;
    const rr = 8 + easeOut(pulseT) * 68;
    glow(ctx, cx, cy, 58, color, 0.3);
    withAlpha(ctx, (1 - pulseT) * 0.9, () => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = hexA('#ffffff', 0.5);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, rr * 0.82, 0, Math.PI * 2);
      ctx.stroke();
    });
    // Flashes travel across the goblins rendered by the 3D stage.
    const spots: [number, number][] = [
      [cx - 52, cy + 8],
      [cx, cy + 2],
      [cx + 52, cy + 8],
    ];
    for (const [px, py] of spots) {
      const d = Math.hypot(px - cx, py - cy);
      const flash = Math.exp(-(((rr - d) / 10) ** 2));
      if (flash > 0.08) withAlpha(ctx, flash, () => glow(ctx, px, py, 24, color, 0.8));
    }
  }

  private drawCurse(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const cy = H * 0.5;
    glow(ctx, cx, cy, 56, color, 0.35);

    for (let r = 0; r < 3; r++) {
      const phase = (t + r / 3) % 1;
      const rad = 46 - phase * 26;
      withAlpha(ctx, (1 - phase) * 0.8, () => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(phase * Math.PI * 2 + r);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([8, 10]);
        ctx.beginPath();
        ctx.ellipse(0, 0, rad, rad * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });
    }

    withAlpha(ctx, easeOut(clamp01((t - 0.35) / 0.25)), () => {
      glow(ctx, cx, cy - 6, 24, color, 0.75);
      ctx.save();
      ctx.translate(cx, cy - 6);
      ctx.rotate(t * Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * Math.PI) / 3;
        ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
        ctx.lineTo(Math.cos(a + Math.PI) * 10, Math.sin(a + Math.PI) * 10);
      }
      ctx.stroke();
      ctx.restore();
    });
  }

  private drawSubversion(ctx: CanvasRenderingContext2D, t: number): void {
    const cx = W / 2;
    const cy = H * 0.52;
    glow(ctx, cx, cy, 58, '#a878ff', 0.35);
    const k = easeOut(clamp01((t - 0.5) / 0.22));

    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * Math.PI * 4 * (i % 2 ? -1 : 1) + i * 2.1);
      ctx.strokeStyle = hexA('#c890ff', 0.7);
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 24 + i * 8, 0, Math.PI * 1.1);
      ctx.stroke();
      ctx.restore();
    }

    if (k > 0) {
      glow(ctx, cx, cy, 30 + 10 * Math.sin(t * Math.PI * 4), '#7fd0ff', 0.4 * k);
      withAlpha(ctx, k, () => {
        ctx.fillStyle = '#ffe27a';
        ctx.beginPath();
        const y = cy - 34 - Math.sin(t * Math.PI * 4) * 2;
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          const r = i % 2 ? 2.6 : 7;
          ctx.lineTo(cx + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      });
    }
  }

  private drawEnchant(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const cy = H * 0.52;
    glow(ctx, cx, cy, 56, color, 0.35);
    for (let i = 0; i < 10; i++) {
      const phase = t * Math.PI * 4 + i * 0.63;
      const rx = 26 + Math.sin(phase * 1.3 + i) * 6;
      const x = cx + Math.cos(phase) * rx;
      const y = cy + Math.sin(phase) * 30;
      withAlpha(ctx, 0.5 + 0.5 * Math.sin(phase * 2 + i), () => {
        ctx.fillStyle = '#fff2b0';
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.save();
    ctx.translate(cx, cy + 4);
    ctx.rotate(-Math.PI / 4 + Math.sin(t * Math.PI * 4) * 0.05);
    const blade = ctx.createLinearGradient(0, -40, 0, 10);
    blade.addColorStop(0, '#fff8d8');
    blade.addColorStop(0.5, '#ffd86a');
    blade.addColorStop(1, '#c8952a');
    ctx.fillStyle = blade;
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(6, 6);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fff2b0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -38);
    ctx.lineTo(0, 6);
    ctx.stroke();
    const sweep = ((t * 2) % 1) * 46 - 40;
    withAlpha(ctx, 0.8, () => {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, sweep);
      ctx.lineTo(4, sweep - 4);
      ctx.stroke();
    });
    ctx.fillStyle = '#e8b84a';
    ctx.fillRect(-14, 6, 28, 5);
    ctx.fillStyle = '#7a4a24';
    ctx.fillRect(-3, 11, 6, 16);
    ctx.fillStyle = '#ffd86a';
    ctx.beginPath();
    ctx.arc(0, 29, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawTeleport(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const gy = H * 0.74;
    const ox = W * 0.28;
    const dx = W * 0.72;
    const cy = gy - 26;
    glow(ctx, ox, gy, 28, color, 0.3);
    glow(ctx, dx, gy, 28, color, 0.3);
    drawRuneCircle(ctx, ox, gy, 22, 0.36, color, t);
    drawRuneCircle(ctx, dx, gy, 22, 0.36, color, t);

    const leave = 1 - clamp01((t - 0.05) / 0.32);
    if (leave > 0) {
      const p = clamp01((t - 0.02) / 0.45);
      for (let i = 0; i < 8; i++) {
        const a = i * 1.9 + p * 5;
        const r = (1 - p) * 26 + 3;
        withAlpha(ctx, leave * 0.9, () => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(ox + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8, 2, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }

    const mid = Math.exp(-(((t - 0.45) / 0.08) ** 2));
    glow(ctx, (ox + dx) / 2, cy, 30, color, 0.7 * mid);

    const arrive = easeOut(clamp01((t - 0.55) / 0.25));
    if (arrive > 0) {
      withAlpha(ctx, arrive * 0.8, () => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(dx, cy, 14 + arrive * 18, 0, Math.PI * 2);
        ctx.stroke();
      });
    }
  }

  private drawEye(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const cy = H * 0.5;
    const scan = Math.sin(t * Math.PI * 2) * 14;
    glow(ctx, cx, cy, 56, color, 0.35);

    const dir = scan >= 0 ? 1 : -1;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx + scan, cy);
    ctx.lineTo(cx + scan + dir * 66, cy - 22);
    ctx.lineTo(cx + scan + dir * 66, cy + 22);
    ctx.closePath();
    const beam = ctx.createLinearGradient(cx, cy, cx + dir * 78, cy);
    beam.addColorStop(0, hexA(color, 0.45));
    beam.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = beam;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(-40, 0);
    ctx.quadraticCurveTo(0, -32, 40, 0);
    ctx.quadraticCurveTo(0, 32, -40, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(250,252,255,0.92)';
    ctx.fill();
    ctx.strokeStyle = hexA(color, 0.9);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    ctx.clip();
    glow(ctx, scan, 0, 18, color, 0.9);
    ctx.fillStyle = hexA(color, 0.85);
    ctx.beginPath();
    ctx.arc(scan, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(16,14,30,0.92)';
    ctx.beginPath();
    ctx.arc(scan, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(scan - 3, -3, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();

    for (let i = 0; i < 8; i++) {
      const a = t * Math.PI * 4 + i * 0.8;
      withAlpha(ctx, 0.4 + 0.4 * Math.sin(a * 2 + i), () => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 52, cy + Math.sin(a) * 32, 1.5, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  private drawShield(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const cy = H * 0.5;
    const pulse = 1 + Math.sin(t * Math.PI * 4) * 0.04;
    glow(ctx, cx, cy, 56, color, 0.35);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);
    const g = ctx.createRadialGradient(-8, -10, 4, 0, 0, 38);
    g.addColorStop(0, hexA(color, 0.28));
    g.addColorStop(0.7, hexA(color, 0.12));
    g.addColorStop(1, hexA(color, 0.4));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hexA(color, 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.rotate(t * Math.PI * 4);
    ctx.setLineDash([5, 9]);
    ctx.strokeStyle = hexA('#ffffff', 0.75);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 31, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const x = Math.cos(a) * 24;
      const y = Math.sin(a) * 24;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = hexA(color, 0.7);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 32, -2.4, -1.7);
    ctx.stroke();
    ctx.restore();
  }

  private drawGeneric(ctx: CanvasRenderingContext2D, t: number, color: string): void {
    const cx = W / 2;
    const cy = H / 2;
    glow(ctx, cx, cy, 50, color, 0.45);
    for (let i = 0; i < 12; i++) {
      const phase = (t + rnd(i)) % 1;
      const a = (i / 12) * Math.PI * 2 + t * Math.PI * 4;
      const r = 16 + 22 * phase;
      withAlpha(ctx, 1 - phase, () => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }
}
