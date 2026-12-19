import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { exploredTiles, visibleTiles } from '../core/visibility';
import { distance } from '../core/map';
import { isUndead } from '../core/combat';
import { SPELLS, SPELL_IDS, spellRange } from '../core/spells';
import { ITEMS } from '../core/items';
import type { GameEvent, GameState } from '../core/types';
import { itemArtKey, itemTexture, tileTexture, unitTexture } from './art';
import { hdItemIcon, hdItemImage, hdTileImage, loadHdAssets, onHdTilesLoaded } from './hd';
import { Effects2D } from './fx2d';
import { makeNameLabel } from './nameLabel';
import type { GameView, RenderOptions } from './view';

export type { RenderOptions } from './view';

export const TILE = 32;
/** Pixel-art fallback scale: 8x8 tiles become 32x32, 16x16 units 32x32. */
const ART_SCALE = 4;
const UNIT_SCALE = 2;
const MAP_PX = 36 * TILE;
const MOVE_MS_PER_CELL = 240;

interface UnitAnim {
  x: number;
  y: number;
  path: { x: number; y: number }[];
  index: number;
  fromX: number;
  fromY: number;
  segStart: number;
  segDur: number;
  /** Summon scale-in start timestamp (0 = finished). */
  spawnAt: number;
}

function ownerColor(state: GameState, owner: number): number {
  if (owner === 0) return 0x9a9a9a;
  return state.players.find((p) => p.id === owner)?.color ?? 0xffffff;
}

export class GameRenderer implements GameView {
  app: Application | null = null;
  private stageRoot: Container | null = null;
  private bgLayer: Graphics | null = null;
  private tileLayer: Container | null = null;
  private overlayLayer: Graphics | null = null;
  private itemLayer: Container | null = null;
  private unitsLayer: Container | null = null;
  private tileSprites: Sprite[] = [];
  private destroyed = false;
  private host: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private hdTextures = new Map<string, Texture>();
  private nameTextures = new Map<string, Texture>();
  private hdCancel: (() => void) | null = null;
  private lastState: GameState | null = null;
  private lastOpts: RenderOptions | null = null;
  private unitAnim = new Map<number, UnitAnim>();
  private fxLayer: Graphics | null = null;
  private fx = new Effects2D();
  /** Damage dealt in the event batch being processed (unitId -> killed). */
  private batchDamage = new Map<number, boolean>();

  async init(host: HTMLElement): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: host,
      background: 0x050508,
      antialias: false,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
    });
    if (this.destroyed) {
      app.destroy(true);
      return;
    }
    this.app = app;
    this.host = host;
    host.appendChild(app.canvas);
    const applySize = (): void => {
      if (!this.app || !this.host) return;
      const w = Math.max(1, this.host.clientWidth);
      const h = Math.max(1, this.host.clientHeight);
      if (Math.round(this.app.screen.width) !== w || Math.round(this.app.screen.height) !== h) {
        this.app.renderer.resize(w, h);
      }
      this.fit();
    };
    applySize();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => applySize());
      this.resizeObserver.observe(host);
    }
    window.addEventListener('resize', applySize);
    this.stageRoot = new Container();
    this.bgLayer = new Graphics();
    this.tileLayer = new Container();
    this.overlayLayer = new Graphics();
    this.itemLayer = new Container();
    this.unitsLayer = new Container();
    this.fxLayer = new Graphics();
    this.stageRoot.addChild(
      this.bgLayer,
      this.tileLayer,
      this.overlayLayer,
      this.itemLayer,
      this.unitsLayer,
      this.fxLayer,
    );
    app.stage.addChild(this.stageRoot);
    app.ticker.add(() => {
      this.fit();
      this.tick();
    });
    this.hdCancel = onHdTilesLoaded(() => {
      if (this.lastState && this.lastOpts) this.render(this.lastState, this.lastOpts);
    });
    void loadHdAssets();
  }

  /** Cached name-label texture (canvas text, linear filtered). */
  private nameTexture(text: string, color: number): Texture {
    const key = `${text}|${color}`;
    let tex = this.nameTextures.get(key);
    if (!tex) {
      const label = makeNameLabel(text, color);
      tex = Texture.from(label.canvas);
      tex.source.scaleMode = 'linear';
      this.nameTextures.set(key, tex);
    }
    return tex;
  }

  /** Cached Pixi texture for an HD image (nearest filtering). */
  private hdTexture(key: string, img: HTMLImageElement): Texture {
    let tex = this.hdTextures.get(key);
    if (!tex) {
      tex = Texture.from(img);
      tex.source.scaleMode = 'nearest';
      this.hdTextures.set(key, tex);
    }
    return tex;
  }

  /** Tile texture: HD CC0 tile when loaded, else the generated 8x8 art. */
  private terrainTexture(id: import('../core/types').TerrainId): Texture {
    const img = hdTileImage(id, 32);
    if (img) return this.hdTexture(`tile:${id}`, img);
    return tileTexture(id);
  }

  /** Scale the map to fit the host canvas. */
  private fit(): void {
    if (!this.app || !this.stageRoot) return;
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const s = Math.min(w / MAP_PX, h / MAP_PX);
    const scale = s > 0 ? s : 1;
    this.stageRoot.scale.set(scale);
    this.stageRoot.x = Math.round((w - MAP_PX * scale) / 2);
    this.stageRoot.y = Math.round((h - MAP_PX * scale) / 2);
  }

  private ensureTileSprites(count: number): Sprite[] {
    if (!this.tileLayer) return [];
    while (this.tileSprites.length < count) {
      const sprite = new Sprite();
      sprite.scale.set(1);
      this.tileLayer.addChild(sprite);
      this.tileSprites.push(sprite);
    }
    return this.tileSprites;
  }

  /** Advance unit movement paths and effects; redraw while anything animates. */
  private tick(): void {
    if (this.unitAnim.size === 0 && !this.fx.active()) return;
    const now = performance.now();
    this.fx.update(now);
    let active = this.fx.active();
    for (const a of this.unitAnim.values()) {
      if (a.index < a.path.length) active = true;
    }
    for (const a of this.unitAnim.values()) {
      if (a.index >= a.path.length) continue;
      active = true;
      const target = a.path[a.index];
      if (a.segDur <= 0) {
        a.x = target.x;
        a.y = target.y;
        a.index++;
        if (a.index < a.path.length) this.startSegment(a, now);
        else {
          a.path = [];
          a.index = 0;
        }
        continue;
      }
      const t = Math.min(1, Math.max(0, (now - a.segStart) / a.segDur));
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      a.x = a.fromX + (target.x - a.fromX) * ease;
      a.y = a.fromY + (target.y - a.fromY) * ease;
      if (t >= 1) {
        a.x = target.x;
        a.y = target.y;
        a.index++;
        if (a.index < a.path.length) this.startSegment(a, now);
        else {
          a.path = [];
          a.index = 0;
        }
      }
    }
    if (active && this.lastState && this.lastOpts) {
      this.render(this.lastState, this.lastOpts);
    }
  }

  private startSegment(a: UnitAnim, now: number): void {
    const target = a.path[a.index];
    if (!target) return;
    a.fromX = a.x;
    a.fromY = a.y;
    const dist = Math.hypot(target.x - a.fromX, target.y - a.fromY);
    a.segStart = now;
    a.segDur = dist < 0.001 ? 0 : Math.max(MOVE_MS_PER_CELL * 0.6, dist * MOVE_MS_PER_CELL);
  }

  private enqueuePath(anim: UnitAnim, cells: { x: number; y: number }[], now: number): void {
    if (cells.length === 0) return;
    if (anim.index >= anim.path.length) {
      anim.path = cells.map((c) => ({ x: c.x, y: c.y }));
      anim.index = 0;
      this.startSegment(anim, now);
    } else {
      for (const c of cells) anim.path.push({ x: c.x, y: c.y });
    }
  }

  private animFor(unitId: number, x: number, y: number): UnitAnim {
    let a = this.unitAnim.get(unitId);
    if (!a) {
      a = { x, y, path: [], index: 0, fromX: x, fromY: y, segStart: 0, segDur: 0, spawnAt: 0 };
      this.unitAnim.set(unitId, a);
    }
    return a;
  }

  /** Pixel centre of a map cell (in map space before stage scaling). */
  private cellPx(x: number, y: number): { x: number; y: number } {
    return { x: (x + 0.5) * TILE, y: (y + 0.5) * TILE };
  }

  /** Pixel centre of a unit's animated sprite (used by hit/blood/smoke FX). */
  private unitCellPx(state: GameState, id: number): { x: number; y: number } | null {
    const u = state.units.find((x) => x.id === id);
    if (!u) return null;
    const a = this.unitAnim.get(id);
    const gx = a ? a.x : u.x;
    const gy = a ? a.y : u.y;
    const p = this.cellPx(gx, gy);
    return { x: p.x, y: p.y - 10 };
  }

  /**
   * Hurt reaction: living units spray blood droplets, undead burst into black
   * smoke. `big` marks killing blows.
   */
  private hurtFx(unitId: number, big: boolean, dirX = 0, dirY = 0): void {
    const state = this.lastState;
    if (!state) return;
    const u = state.units.find((x) => x.id === unitId);
    const p = this.unitCellPx(state, unitId);
    if (!u || !p) return;
    if (isUndead(u)) this.fx.darkSmoke(p.x, p.y, big);
    else this.fx.blood(p.x, p.y, big ? 22 : 12, big, dirX, dirY);
  }

  /** Consume core gameplay events: movement paths, teleports, spells, hits. */
  private handleEvents(state: GameState): void {
    if (state.events.length === 0) return;
    const now = performance.now();
    const fx = this.fx;
    const unitCell = (id: number): { x: number; y: number } | null => this.unitCellPx(state, id);
    // Hurt reactions of projectiles wait until the projectile lands.
    this.batchDamage.clear();
    const deferredHurt = new Set<number>();
    for (const ev of state.events) {
      if (ev.type === 'damage') this.batchDamage.set(ev.unitId, ev.killed);
      if (ev.type === 'ranged' && ev.hit) deferredHurt.add(ev.targetId);
      if (
        ev.type === 'spell' &&
        ev.spellId === 'magic_bolt' &&
        ev.tx !== undefined &&
        ev.ty !== undefined
      ) {
        const target = state.units.find((u) => u.x === ev.tx && u.y === ev.ty);
        if (target) deferredHurt.add(target.id);
      }
    }
    for (const ev of state.events) {
      if (ev.type === 'move') {
        const a = this.animFor(ev.unitId, ev.fromX, ev.fromY);
        const cells = ev.path && ev.path.length > 0 ? ev.path : [{ x: ev.toX, y: ev.toY }];
        this.enqueuePath(a, cells, now);
      } else if (ev.type === 'teleport') {
        const a = this.animFor(ev.unitId, ev.toX, ev.toY);
        const fromP = this.cellPx(a.x, a.y);
        a.x = ev.toX;
        a.y = ev.toY;
        a.path = [];
        a.index = 0;
        a.segDur = 0;
        const toP = this.cellPx(ev.toX, ev.toY);
        fx.teleport(fromP.x, fromP.y, toP.x, toP.y, 0x9f8fff);
      } else if (ev.type === 'spell') {
        this.spawnSpellFx(ev, fx);
      } else if (ev.type === 'summon') {
        const u = state.units.find((x) => x.id === ev.unitId);
        if (u) {
          const p = this.cellPx(u.x, u.y);
          fx.summonCircle(p.x, p.y, 0xffe070);
          const a = this.animFor(ev.unitId, u.x, u.y);
          a.spawnAt = now;
          a.x = u.x;
          a.y = u.y;
          a.path = [];
          a.index = 0;
        }
      } else if (ev.type === 'melee') {
        if (ev.hit) {
          const p = unitCell(ev.targetId);
          if (p) {
            fx.burst(p.x, p.y, 0xffd070, 8, 90, 430, 180, 3);
            fx.flash(p.x, p.y, 0xffd070, 14, 260);
          }
        }
      } else if (ev.type === 'ranged') {
        const from = unitCell(ev.attackerId);
        const to = unitCell(ev.targetId);
        if (from && to) {
          const len = Math.max(1, Math.hypot(to.x - from.x, to.y - from.y));
          const dx = (to.x - from.x) / len;
          const dy = (to.y - from.y) / len;
          fx.projectile(from.x, from.y, to.x, to.y, 0xffd070, () => {
            if (ev.hit) {
              fx.burst(to.x, to.y, 0xffd070, 8, 90, 450, 180, 3);
              this.hurtFx(ev.targetId, ev.killed, dx, dy);
            }
          });
        }
      } else if (ev.type === 'damage') {
        if (!ev.killed && !deferredHurt.has(ev.unitId)) {
          this.hurtFx(ev.unitId, false);
        }
      } else if (ev.type === 'death') {
        if (!deferredHurt.has(ev.unitId)) {
          this.hurtFx(ev.unitId, true);
        }
      } else if (ev.type === 'stun') {
        const p = unitCell(ev.unitId);
        if (p) {
          fx.burst(p.x, p.y, 0x9fb0ff, 8, 90, 430, 180, 3);
          fx.flash(p.x, p.y, 0x9fb0ff, 14, 260);
        }
      }
    }
    state.events.length = 0;
  }

  /** 2D visual effects for a cast spell (projectile, lightning, burst, aura...). */
  private spawnSpellFx(ev: Extract<GameEvent, { type: 'spell' }>, fx: Effects2D): void {
    const casterUnit = this.lastState?.units.find((u) => u.id === ev.unitId);
    const casterAnim = this.unitAnim.get(ev.unitId);
    const cx0 = casterAnim ? casterAnim.x : casterUnit?.x ?? 0;
    const cy0 = casterAnim ? casterAnim.y : casterUnit?.y ?? 0;
    const casterPx = this.cellPx(cx0, cy0);
    const caster = { x: casterPx.x, y: casterPx.y - 10 };
    const hasTarget = ev.tx !== undefined && ev.ty !== undefined;
    const tpx = hasTarget ? this.cellPx(ev.tx!, ev.ty!) : casterPx;
    const target = { x: tpx.x, y: tpx.y - 10 };
    const id = ev.spellId;
    const spell = SPELLS[id];

    // Cast ring under the caster.
    fx.ring(casterPx.x, casterPx.y, 4, 22, 0x9f8fff, 450, 2);

    if (spell && (spell.category === 'summon' || spell.category === 'dragon')) {
      fx.aura(caster.x, caster.y, 0xffe070, 520);
      return;
    }
    switch (id) {
      case 'magic_bolt': {
        const victim = hasTarget ? this.lastState?.units.find((u) => u.x === ev.tx && u.y === ev.ty) : undefined;
        const victimKilled = victim ? this.batchDamage.get(victim.id) : undefined;
        const len = Math.max(1, Math.hypot(target.x - caster.x, target.y - caster.y));
        const dx = (target.x - caster.x) / len;
        const dy = (target.y - caster.y) / len;
        fx.projectile(caster.x, caster.y, target.x, target.y, 0x66ccff, () => {
          fx.burst(target.x, target.y, 0x66ccff, 12, 120, 600, 220, 4);
          fx.flash(target.x, target.y, 0x66ccff, 20, 300);
          fx.ring(tpx.x, tpx.y, 5, 34, 0x66ccff, 450, 3);
          if (victim && victimKilled !== undefined) this.hurtFx(victim.id, victimKilled, dx, dy);
        });
        break;
      }
      case 'magic_lightning':
        fx.lightning(caster.x, caster.y, target.x, target.y, 0x8fd8ff);
        break;
      case 'magic_attack':
        fx.ring(tpx.x, tpx.y, 5, 46, 0xc050ff, 600, 3);
        fx.burst(target.x, target.y, 0xc050ff, 16, 130, 700, 220, 4);
        fx.flash(target.x, target.y, 0xc050ff, 24, 340);
        break;
      case 'curse':
        fx.ring(tpx.x, tpx.y, 5, 36, 0x7a30ff, 750, 3);
        fx.burst(target.x, target.y, 0x7a30ff, 12, 70, 800, -40, 4);
        fx.flash(target.x, target.y, 0x9a50ff, 18, 450);
        break;
      case 'subversion':
        fx.ring(tpx.x, tpx.y, 5, 38, 0xff60c0, 700, 3);
        fx.burst(target.x, target.y, 0xff60c0, 12, 80, 750, -50, 3.5);
        break;
      case 'magic_fire':
        fx.flames(tpx.x, tpx.y, 0xff7020);
        break;
      case 'gooey_blob':
        fx.ring(tpx.x, tpx.y, 5, 40, 0x80e040, 650, 3);
        fx.burst(target.x, target.y, 0x80e040, 14, 100, 700, 220, 4);
        break;
      case 'tangle_vine':
        fx.ring(tpx.x, tpx.y, 8, 64, 0x40d060, 850, 3);
        fx.burst(target.x, target.y, 0x40d060, 16, 90, 900, 80, 3.5);
        break;
      case 'flood':
        fx.ring(tpx.x, tpx.y, 8, 64, 0x40a0ff, 850, 3);
        fx.burst(target.x, target.y, 0x40a0ff, 16, 80, 850, 120, 3.5);
        break;
      case 'magic_shield':
        fx.aura(caster.x, caster.y, 0xffd040, 1100);
        fx.ring(casterPx.x, casterPx.y, 8, 32, 0xffd040, 700, 3);
        break;
      case 'magic_eye':
        fx.ring(tpx.x, tpx.y, 4, 30, 0x30d0e0, 650, 3);
        fx.flash(target.x, target.y, 0x30d0e0, 18, 420);
        fx.burst(target.x, target.y, 0x30d0e0, 8, 60, 700, 50, 3);
        break;
      case 'enchant':
        fx.ring(tpx.x, tpx.y, 4, 28, 0xffd040, 650, 3);
        fx.burst(target.x, target.y, 0xffd040, 10, 70, 700, 90, 3);
        break;
      case 'teleport':
        break;
      case 'strength_potion':
        fx.aura(caster.x, caster.y, 0xff6040, 800);
        fx.burst(caster.x, caster.y, 0xff6040, 10, 60, 800, 100, 3);
        break;
      case 'protection_potion':
        fx.aura(caster.x, caster.y, 0x60b0ff, 800);
        fx.burst(caster.x, caster.y, 0x60b0ff, 10, 60, 800, 100, 3);
        break;
      case 'invisibility_potion':
        fx.aura(caster.x, caster.y, 0xc8c8ff, 800);
        fx.burst(caster.x, caster.y, 0xc8c8ff, 10, 60, 800, 100, 3);
        break;
      case 'speed_potion':
        fx.aura(caster.x, caster.y, 0xffe040, 800);
        fx.burst(caster.x, caster.y, 0xffe040, 10, 70, 750, 100, 3);
        break;
      case 'flying_potion':
        fx.aura(caster.x, caster.y, 0x80e8ff, 800);
        fx.burst(caster.x, caster.y, 0x80e8ff, 10, 70, 800, 90, 3);
        break;
      case 'super_potion':
        fx.aura(caster.x, caster.y, 0xffd040, 950);
        fx.burst(caster.x, caster.y, 0xffd040, 14, 80, 850, 100, 3.5);
        break;
      case 'healing_potion':
        fx.aura(caster.x, caster.y, 0x50e070, 850);
        fx.burst(caster.x, caster.y, 0x50e070, 12, 60, 850, 110, 3);
        break;
      default:
        fx.aura(caster.x, caster.y, 0x9f8fff, 500);
        break;
    }
  }

  render(state: GameState, opts: RenderOptions): void {
    if (
      !this.app ||
      !this.stageRoot ||
      !this.bgLayer ||
      !this.tileLayer ||
      !this.overlayLayer ||
      !this.itemLayer ||
      !this.unitsLayer
    ) {
      return;
    }
    this.lastState = state;
    this.lastOpts = opts;
    this.handleEvents(state);
    const bg = this.bgLayer;
    const overlay = this.overlayLayer;
    bg.clear();
    overlay.clear();

    const T = TILE;
    const player = state.currentPlayer;

    // Fog of war: the map opens as the player explores it and never closes
    // again. Units are still hidden when nobody on the player's side sees them.
    const visible = visibleTiles(state, player);
    const explored = exploredTiles(state, player);
    const eye = state.magicEye && state.magicEye.player === player ? state.magicEye : null;
    const isRevealed = (x: number, y: number): boolean => explored.has(y * state.width + x);

    // Background: black canvas, slightly lifted fog for unexplored cells, faint grid.
    bg.rect(0, 0, state.width * T, state.height * T).fill(0x050508);

    const sprites = this.ensureTileSprites(state.width * state.height);
    const portal = state.portal && state.portal.active ? state.portal : null;

    // Terrain.
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        const index = y * state.width + x;
        const vis = isRevealed(x, y);
        const sprite = sprites[index];
        if (!sprite) continue;
        if (!vis) {
          sprite.visible = false;
          bg.rect(x * T, y * T, T, T).fill(0x0d0d15);
          continue;
        }
        const isPortalTile = !!portal && portal.x === x && portal.y === y;
        const terrain = state.terrain[index];
        const tex = this.terrainTexture(isPortalTile ? 'portal' : terrain);
        sprite.texture = tex;
        sprite.scale.set(T / Math.max(1, tex.width));
        sprite.x = x * T;
        sprite.y = y * T;
        sprite.visible = true;
        // Subtle cell grid, like the dotted floor grid of the original.
        bg.rect(x * T, y * T, T, 1).fill({ color: 0x000000, alpha: 0.55 });
        bg.rect(x * T, y * T, 1, T).fill({ color: 0x000000, alpha: 0.55 });
      }
    }

    // Portal glow ring.
    if (portal) {
      const px = portal.x * T;
      const py = portal.y * T;
      overlay.circle(px + T / 2, py + T / 2, T * 0.46).stroke({ width: 2, color: 0xff70f0, alpha: 0.9 });
    }

    // Items lying on the map.
    for (const c of this.itemLayer.removeChildren()) {
      c.destroy({ children: true });
    }
    for (const it of state.droppedItems) {
      if (it.x === undefined || it.y === undefined || !isRevealed(it.x, it.y)) continue;
      const def = ITEMS[it.defId];
      if (!def) continue;
      const artKey = itemArtKey(def);
      const hdImg = hdItemImage(artKey);
      const iconTex = hdImg ? this.hdTexture(`item:${artKey}`, hdImg) : itemTexture(artKey);
      const icon = new Sprite(iconTex);
      icon.anchor.set(0.5);
      icon.scale.set(hdImg ? (T * 0.78) / Math.max(1, iconTex.width) : ART_SCALE);
      icon.x = it.x * T + T / 2;
      icon.y = it.y * T + T / 2;
      this.itemLayer.addChild(icon);
    }

    // Reachable tiles highlight.
    if (opts.reachable) {
      for (const node of opts.reachable.values()) {
        overlay.rect(node.x * T + 2, node.y * T + 2, T - 4, T - 4).stroke({ width: 1, color: 0x60ff80, alpha: 0.55 });
      }
    }

    // Spell range / target highlight.
    const selected = state.units.find((u) => u.id === opts.selectedUnitId && u.alive);
    if (opts.pendingSpell && selected) {
      const spell = SPELLS[opts.pendingSpell];
      const idx = SPELL_IDS.indexOf(opts.pendingSpell);
      const level = selected.spellLevels?.[idx] ?? 0;
      if (spell && level > 0) {
        const range = spellRange(spell, level);
        for (let y = 0; y < state.height; y++) {
          for (let x = 0; x < state.width; x++) {
            const D = distance(state.width, state.height, selected.x, selected.y, x, y);
            if (D <= range && D > 0) {
              overlay.rect(x * T + 2, y * T + 2, T - 4, T - 4).stroke({ width: 1, color: 0xffe060, alpha: 0.5 });
            }
          }
        }
      }
    }

    // Units.
    for (const c of this.unitsLayer.removeChildren()) {
      c.destroy({ children: true });
    }
    for (const u of state.units) {
      if (!u.alive) continue;
      const own = u.owner === player;
      const inEye = !!eye && distance(state.width, state.height, eye.x, eye.y, u.x, u.y) <= eye.range;
      if (!own) {
        const inSight = visible.has(u.y * state.width + u.x);
        if (!inEye) {
          if (!inSight || u.invisible) continue;
        }
      }

      const anim = this.animFor(u.id, u.x, u.y);
      const px = anim.x;
      const py = anim.y;
      const cx = px * T + T / 2;
      const cy = py * T + T / 2;
      const col = ownerColor(state, u.owner);

      const sprite = new Sprite(unitTexture(u.kind, u.defId));
      sprite.anchor.set(0.5);
      let spawnScale = 1;
      if (anim.spawnAt > 0) {
        const nowMs = performance.now();
        const st = Math.min(1, Math.max(0, (nowMs - anim.spawnAt) / 480));
        if (st >= 1) {
          anim.spawnAt = 0;
        } else {
          const c1 = 1.70158;
          const c3 = c1 + 1;
          const e = 1 + c3 * Math.pow(st - 1, 3) + c1 * Math.pow(st - 1, 2);
          spawnScale = Math.max(0.05, 0.12 + 0.88 * e);
        }
      }
      sprite.scale.set(UNIT_SCALE * spawnScale);
      sprite.x = cx;
      sprite.y = cy;
      sprite.tint = col;
      sprite.alpha = u.invisible ? 0.45 : 1;
      this.unitsLayer.addChild(sprite);

      // Icon of the item in use above the unit.
      const heldItem = u.itemInUse >= 0 ? u.items[u.itemInUse] : undefined;
      let badgeShown = false;
      if (heldItem) {
        const def = ITEMS[heldItem.defId];
        const hdIcon = hdItemIcon(heldItem.defId);
        const badgeTex = hdIcon
          ? this.hdTexture(`badge:${heldItem.defId}`, hdIcon)
          : def
            ? itemTexture(itemArtKey(def))
            : null;
        if (badgeTex) {
          const badge = new Sprite(badgeTex);
          badge.anchor.set(0.5);
          const size = T * (hdIcon ? 0.72 : 0.8);
          badge.scale.set(size / Math.max(1, badgeTex.width));
          badge.x = cx;
          badge.y = py * T - 2;
          badge.tint = heldItem.defId.startsWith('magic_') ? 0xffd870 : 0xffffff;
          this.unitsLayer.addChild(badge);
          badgeShown = true;
        }
      }

      // Unit name above the unit while the Alt key is held.
      if (opts.showNames) {
        const nameTex = this.nameTexture(u.name, col);
        const label = new Sprite(nameTex);
        label.anchor.set(0.5, 1);
        const labelH = 14;
        const sc = labelH / Math.max(1, nameTex.height);
        label.scale.set(sc);
        label.x = cx;
        label.y = py * T - (badgeShown ? 14 : 2);
        this.unitsLayer.addChild(label);
      }

      if (u.id === opts.selectedUnitId) {
        overlay.rect(px * T + 1, py * T + 1, T - 2, T - 2).stroke({ width: 2, color: 0xffffff });
      }
      if (u.flying) {
        overlay.circle(cx, cy, T * 0.48).stroke({ width: 1, color: 0x80ffff, alpha: 0.9 });
      }
      if (u.kind === 'wizard') {
        overlay.circle(cx, cy, T * 0.46).stroke({ width: 1, color: 0xffe850, alpha: 0.7 });
      }
      // Health bar.
      const ratio = Math.max(0, Math.min(1, u.con / u.maxCon));
      overlay.rect(px * T + 3, py * T + T - 4, T - 6, 2).fill(0x101010);
      overlay.rect(px * T + 3, py * T + T - 4, (T - 6) * ratio, 2).fill(ratio > 0.5 ? 0x50e010 : ratio > 0.25 ? 0xffe850 : 0xff4030);
      // Engaged marker.
      if (u.engaged) {
        overlay.circle(px * T + T - 5, py * T + 5, 2.5).fill(0xff4030);
      }
      // Keep the animation state aligned with the authoritative position once
      // the path is finished (e.g. dead units, repositioned units).
      if (anim.index >= anim.path.length && (Math.abs(anim.x - u.x) > 0.001 || Math.abs(anim.y - u.y) > 0.001)) {
        if (Math.hypot(anim.x - u.x, anim.y - u.y) > 1.5) {
          anim.x = u.x;
          anim.y = u.y;
        }
      }
    }

    // Spell / combat effects on top of the units.
    if (this.fxLayer) {
      this.fx.draw(this.fxLayer);
    }
  }

  /** Flat projection: convert a pointer position to a map cell. */
  pick(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!this.host) return null;
    const rect = this.host.getBoundingClientRect();
    const mapPx = MAP_PX;
    const s = Math.min(rect.width / mapPx, rect.height / mapPx);
    if (s <= 0) return null;
    const ox = (rect.width - mapPx * s) / 2;
    const oy = (rect.height - mapPx * s) / 2;
    const tx = Math.floor((clientX - rect.left - ox) / s / TILE);
    const ty = Math.floor((clientY - rect.top - oy) / s / TILE);
    if (tx < 0 || ty < 0 || tx >= 36 || ty >= 36) return null;
    return { x: tx, y: ty };
  }

  /** Flat projection: cell centre -> viewport client coordinates. */
  cellToClient(x: number, y: number): { x: number; y: number } | null {
    if (!this.host) return null;
    const rect = this.host.getBoundingClientRect();
    const mapPx = MAP_PX;
    const s = Math.min(rect.width / mapPx, rect.height / mapPx);
    if (s <= 0) return null;
    const ox = (rect.width - mapPx * s) / 2;
    const oy = (rect.height - mapPx * s) / 2;
    return {
      x: rect.left + ox + (x + 0.5) * TILE * s,
      y: rect.top + oy + (y + 0.5) * TILE * s,
    };
  }

  destroy(): void {
    this.destroyed = true;
    this.hdCancel?.();
    this.hdCancel = null;
    for (const tex of this.hdTextures.values()) tex.destroy(true);
    this.hdTextures.clear();
    for (const tex of this.nameTextures.values()) tex.destroy(true);
    this.nameTextures.clear();
    this.lastState = null;
    this.lastOpts = null;
    this.unitAnim.clear();
    this.fx.clear();
    this.fxLayer = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
