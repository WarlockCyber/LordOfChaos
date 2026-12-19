// Random skirmish map and state for the main-menu backdrop: two AI wizards
// fight on a procedurally generated 36×36 map while the player reads the menu.
// The generator is deterministic for a seed (pure, testable) and guarantees a
// clear corridor between the two starting positions so the battle starts fast.
import { createRng, type Rng } from './rng';
import { SPELL_IDS } from './spells';
import { createGame } from './state';
import { TERRAIN, TERRAIN_CHARS } from './terrain';
import type { GameState, ScenarioDef, TerrainId, Unit } from './types';

export const BATTLE_MAP_SIZE = 36;
/** No portal in the menu skirmish: the fight ends only when a wizard falls. */
const NO_PORTAL_BASE = 9999;

export interface BattleMapSetup {
  seed: number;
  terrain: string[];
  starts: [{ x: number; y: number }, { x: number; y: number }];
}

class BattleGrid {
  rows: string[][];

  constructor(
    public w: number,
    public h: number,
    fill: string,
  ) {
    this.rows = Array.from({ length: h }, () => new Array(w).fill(fill));
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  set(x: number, y: number, ch: string): void {
    if (this.inBounds(x, y)) this.rows[y][x] = ch;
  }

  get(x: number, y: number): string {
    return this.inBounds(x, y) ? this.rows[y][x] : ' ';
  }

  rect(x0: number, y0: number, x1: number, y1: number, ch: string): void {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, ch);
  }

  disc(cx: number, cy: number, r: number, ch: string): void {
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.set(x, y, ch);
      }
    }
  }

  toStrings(): string[] {
    return this.rows.map((r) => r.join(''));
  }
}

/** L-shaped road from `from` to `to`; water becomes a bridge. */
function drawRoad(grid: BattleGrid, rng: Rng, from: { x: number; y: number }, to: { x: number; y: number }): void {
  const place = (x: number, y: number): void => {
    const cur = grid.get(x, y);
    if (cur === 'w') grid.set(x, y, 'b');
    else if (cur === 'g' || cur === '"' || cur === 'f' || cur === 's') grid.set(x, y, 'r');
  };
  const sx = Math.sign(to.x - from.x);
  const sy = Math.sign(to.y - from.y);
  if (rng.chance(0.5)) {
    for (let x = from.x; x !== to.x + sx; x += sx) place(x, from.y);
    for (let y = from.y; y !== to.y + sy; y += sy) place(to.x, y);
  } else {
    for (let y = from.y; y !== to.y + sy; y += sy) place(from.x, y);
    for (let x = from.x; x !== to.x + sx; x += sx) place(x, to.y);
  }
}

/**
 * Procedural battle arena. Two starts sit in a cleared central corridor so the
 * wizards can see and duel each other almost immediately; forests, swamps,
 * ponds, rocks and small ruins fill the rest of the map.
 */
export function generateBattleMap(seed: number): BattleMapSetup {
  const rng = createRng(seed >>> 0);
  const w = BATTLE_MAP_SIZE;
  const h = BATTLE_MAP_SIZE;
  const grid = new BattleGrid(w, h, 'g');

  // Central starting band: both wizards spawn close to the map centre so the
  // duel stays visible in the menu's hero area (the AI wizard that moves first
  // rushes across, so the fight clusters near the defender's start).
  const ay = 16 + rng.int(5); // 16..20
  const by = Math.max(14, Math.min(22, ay + rng.int(3) - 1));
  const ax = 14 + rng.int(2); // 14..15
  const bx = 21 - rng.int(2); // 20..21
  const a = { x: ax, y: ay };
  const b = { x: bx, y: by };

  // Clear corridor between the starts (kept free for line of sight + movement).
  const x0 = Math.min(a.x, b.x) - 2;
  const x1 = Math.max(a.x, b.x) + 2;
  const y0 = Math.min(a.y, b.y) - 2;
  const y1 = Math.max(a.y, b.y) + 2;
  const touchesCorridor = (cx: number, cy: number, r: number): boolean =>
    cx + r >= x0 && cx - r <= x1 && cy + r >= y0 && cy - r <= y1;

  const scatter = (count: number, minR: number, maxR: number, ch: string): void => {
    for (let i = 0; i < count; i++) {
      for (let tries = 0; tries < 24; tries++) {
        const r = minR + rng.int(maxR - minR + 1);
        const cx = 1 + r + rng.int(Math.max(1, w - 2 - r * 2));
        const cy = 1 + r + rng.int(Math.max(1, h - 2 - r * 2));
        if (touchesCorridor(cx, cy, r + 1)) continue;
        grid.disc(cx, cy, r, ch);
        break;
      }
    }
  };

  const style = rng.int(3); // 0: meadow, 1: marsh, 2: rocky highlands
  scatter(3 + rng.int(3), 2, 4, 'f'); // forests
  scatter(2 + rng.int(3), 1, 3, '"'); // tall grass
  scatter(style === 1 ? 4 : 1 + rng.int(2), 2, 3, 's'); // swamps
  if (style !== 2) scatter(1 + rng.int(2), 2, 3, 'w'); // ponds
  scatter(style === 2 ? 1 : 2 + rng.int(2), 1, 1, 'R'); // rock fields

  // Road connecting the two starting points.
  drawRoad(grid, rng, a, b);

  // Small ruins / vaults with walls, a door and a cauldron inside.
  const addRuin = (): void => {
    for (let tries = 0; tries < 30; tries++) {
      const rw = 5 + rng.int(2);
      const rh = 4 + rng.int(2);
      const rx = 2 + rng.int(Math.max(1, w - rw - 4));
      const ry = 2 + rng.int(Math.max(1, h - rh - 4));
      if (!(rx + rw < x0 || rx > x1 || ry + rh < y0 || ry > y1)) continue;
      if (rx + rw + 1 >= w || ry + rh + 1 >= h) continue;
      grid.rect(rx, ry, rx + rw - 1, ry + rh - 1, '#');
      grid.rect(rx + 1, ry + 1, rx + rw - 2, ry + rh - 2, '.');
      const doorX = rx + 1 + rng.int(rw - 2);
      grid.set(doorX, ry + rh - 1, 'd');
      grid.set(doorX, ry + rh, 'g');
      grid.set(rx + 1, ry + 1, 'c');
      return;
    }
  };
  addRuin();
  if (rng.chance(0.45)) addRuin();

  // Random rubble / flowers... keep the starts and their immediate cells open.
  for (const s of [a, b]) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const t = grid.get(s.x + dx, s.y + dy);
        if (t === 'R' || t === '#') grid.set(s.x + dx, s.y + dy, 'g');
      }
    }
  }

  return { seed: seed >>> 0, terrain: grid.toStrings(), starts: [a, b] };
}

function bookLevels(levels: Record<string, number>): { levels: number[]; max: number[] } {
  const arr = new Array(SPELL_IDS.length).fill(0);
  for (const [id, lvl] of Object.entries(levels)) {
    const idx = SPELL_IDS.indexOf(id);
    if (idx >= 0) arr[idx] = lvl;
  }
  return { levels: arr, max: [...arr] };
}

const BATTLE_STATS: Partial<Unit> = {
  mana: 90,
  maxMana: 90,
  stamina: 72,
  maxStamina: 72,
  con: 220,
  maxCon: 220,
  combat: 10,
  defence: 8,
  mr: 90,
  apGround: 34,
  carry: 48,
  vp: 12,
};

/**
 * Spellbook for the menu duelists: flashy spells and summons, tuned so the
 * duel lasts roughly 20–30 AI turns (about 20–35 seconds on screen) before one
 * wizard falls. Magic Shield is omitted on purpose: with it both wizards
 * out-heal the incoming damage and the battle stalls. Area fire/slime spells
 * are also left out: grass ignites almost every cast and the backdrop would
 * turn into a wall of flames.
 */
export const BATTLE_BOOK: Record<string, number> = {
  magic_bolt: 1,
  magic_lightning: 1,
  curse: 2,
  goblin: 2,
  dwarf: 1,
  centaur: 1,
  giant_bat: 1,
  troll: 1,
  harpy: 1,
  giant_spider: 1,
};

const BATTLE_ITEMS = [
  { defId: 'potion', potionType: 7, strength: 3 }, // healing
];

const TREASURE_DEfS = ['gold', 'gems', 'chest', 'potion', 'sword', 'shield'];

/** Scatter a few items on passable ground for visual sparkle. */
function scatterTreasure(state: GameState, setup: BattleMapSetup, rng: Rng): void {
  const used = new Set<string>();
  for (let i = 0; i < 6; i++) {
    for (let tries = 0; tries < 40; tries++) {
      const x = rng.int(BATTLE_MAP_SIZE);
      const y = rng.int(BATTLE_MAP_SIZE);
      const key = `${x},${y}`;
      if (used.has(key)) continue;
      if (Math.abs(x - setup.starts[0].x) + Math.abs(y - setup.starts[0].y) < 3) continue;
      if (Math.abs(x - setup.starts[1].x) + Math.abs(y - setup.starts[1].y) < 3) continue;
      const tile = TERRAIN_CHARS[state.terrain[y * BATTLE_MAP_SIZE + x]] as TerrainId | undefined;
      if (!tile) continue;
      const def = TERRAIN[tile];
      if (def.moveCost === 255) continue;
      if (!['grass', 'tall_grass', 'road', 'floor', 'forest', 'swamp'].includes(tile)) continue;
      used.add(key);
      const defId = TREASURE_DEfS[i % TREASURE_DEfS.length];
      state.droppedItems.push({ defId, x, y });
      break;
    }
  }
}

/**
 * Build a live two-AI-wizard battle on a random (or supplied) map.
 * Player 1 (gold) and player 2 (violet) are both flagged AI and equipped with
 * the same battle spellbook so the duel is balanced.
 */
export function createBattleState(seed: number, setup?: BattleMapSetup): GameState {
  const map = setup ?? generateBattleMap(seed);
  const scenario: ScenarioDef = {
    id: 'menu_skirmish',
    name: 'Случайная битва',
    description: '',
    width: BATTLE_MAP_SIZE,
    height: BATTLE_MAP_SIZE,
    terrain: map.terrain,
    portals: [map.starts[0]],
    portalBase: NO_PORTAL_BASE,
    portalRandom: 1,
    portalDuration: 1,
    startPositions: map.starts,
    wizardName: 'Волшебник',
    wizardColor: 0xffd040,
    maxPlayers: 2,
  };
  const state = createGame(scenario.id, seed, { players: 1, ai: true, customScenario: scenario });
  const names = ['ALDRIC', 'MORGANA'];
  for (const p of state.players) {
    p.isAI = true;
    p.name = names[(p.id - 1) % names.length];
    const w = state.units.find((u) => u.id === p.wizardId);
    if (!w) continue;
    Object.assign(w, BATTLE_STATS);
    const book = bookLevels(BATTLE_BOOK);
    w.spellLevels = book.levels;
    w.spellMax = book.max;
    w.name = p.name;
    w.items = BATTLE_ITEMS.map((it) => ({ ...it }));
    w.itemInUse = -1;
    w.ap = w.apGround;
    w.stamina = w.maxStamina;
    w.con = w.maxCon;
    w.mana = w.maxMana;
  }
  // Replace the default scenario loot with random treasure on this map.
  state.droppedItems = [];
  scatterTreasure(state, map, createRng((seed ^ 0xb47e1e) >>> 0));
  return state;
}
