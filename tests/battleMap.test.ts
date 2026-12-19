import { describe, expect, it } from 'vitest';
import { BATTLE_BOOK, createBattleState, generateBattleMap } from '../src/core/battleMap';
import { aiTakeTurn } from '../src/core/state';
import { TERRAIN, TERRAIN_CHARS } from '../src/core/terrain';
import { SPELL_IDS } from '../src/core/spells';

const PASSABLE_BOUNDS = 36;

function passable(rows: string[], x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= PASSABLE_BOUNDS || y >= PASSABLE_BOUNDS) return false;
  const id = TERRAIN_CHARS[rows[y][x]];
  return !!id && TERRAIN[id].moveCost < 255;
}

describe('menu battle map generator', () => {
  it('is deterministic for a seed and builds a valid 36×36 map', () => {
    const a = generateBattleMap(1234);
    const b = generateBattleMap(1234);
    expect(a).toEqual(b);
    expect(a.terrain).toHaveLength(36);
    for (const row of a.terrain) {
      expect(row).toHaveLength(36);
      for (const ch of row) expect(TERRAIN_CHARS[ch], `unknown char ${ch}`).toBeDefined();
    }
    // Different seeds produce different maps.
    expect(generateBattleMap(1234).terrain.join('\n')).not.toBe(generateBattleMap(5678).terrain.join('\n'));
  });

  it('spawns two passable starts connected by a road', () => {
    for (const seed of [1, 2, 3, 42, 777, 20261219]) {
      const map = generateBattleMap(seed);
      const [a, b] = map.starts;
      expect(passable(map.terrain, a.x, a.y), `start A seed ${seed}`).toBe(true);
      expect(passable(map.terrain, b.x, b.y), `start B seed ${seed}`).toBe(true);
      expect(a.x === b.x && a.y === b.y).toBe(false);
      // A road connects the starting positions (L-shaped, guaranteed by the generator).
      const seen = new Set<string>([`${a.x},${a.y}`]);
      const queue: [number, number][] = [[a.x, a.y]];
      while (queue.length) {
        const [x, y] = queue.shift()!;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            const key = `${nx},${ny}`;
            if (seen.has(key) || !passable(map.terrain, nx, ny)) continue;
            if (dx !== 0 && dy !== 0 && (!passable(map.terrain, x + dx, y) || !passable(map.terrain, x, y + dy))) continue;
            seen.add(key);
            queue.push([nx, ny]);
          }
        }
      }
      expect(seen.has(`${b.x},${b.y}`), `starts connected seed ${seed}`).toBe(true);
    }
  });

  it('varies the terrain across seeds', () => {
    const chars = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      for (const row of generateBattleMap(seed).terrain) for (const ch of row) chars.add(ch);
    }
    for (const ch of ['g', 'f', '"', 's', 'r', '#']) expect(chars.has(ch), `terrain ${ch}`).toBe(true);
  });
});

describe('menu battle state (two AI wizards)', () => {
  it('creates two AI-controlled wizards equipped for a showy duel', () => {
    const state = createBattleState(42);
    expect(state.phase).toBe('playing');
    expect(state.players).toHaveLength(2);
    for (const p of state.players) expect(p.isAI).toBe(true);
    const wizards = state.units.filter((u) => u.kind === 'wizard');
    expect(wizards).toHaveLength(2);
    expect(new Set(wizards.map((w) => w.owner)).size).toBe(2);
    for (const w of wizards) {
      expect(w.alive).toBe(true);
      expect(w.mana).toBe(w.maxMana);
      expect(w.items.length).toBeGreaterThan(0);
      for (const [id, lvl] of Object.entries(BATTLE_BOOK)) {
        expect(w.spellLevels![SPELL_IDS.indexOf(id)], `${w.name} ${id}`).toBe(lvl);
      }
    }
    // No portal in the menu skirmish, so the duel is decided by combat.
    expect(state.portalAppearTurn).toBeGreaterThan(1000);
    expect(state.customScenario?.terrain).toHaveLength(36);
  });

  it('plays out to a winner under AI vs AI control', () => {
    const state = createBattleState(42);
    let turns = 0;
    while (state.phase === 'playing' && turns < 80) {
      const actor = state.players.find((p) => p.id === state.currentPlayer);
      expect(actor?.isAI).toBe(true);
      aiTakeTurn(state);
      turns++;
    }
    expect(state.phase).toBe('gameOver');
    expect(turns).toBeLessThan(80);
    expect(state.units.some((u) => u.kind === 'wizard' && !u.alive)).toBe(true);
  });
});
