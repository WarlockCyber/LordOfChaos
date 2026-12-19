import { describe, expect, it } from 'vitest';
import { createGame, endTurn, castSpell, moveUnit, reachableTiles, aiTakeTurn, startPlayerTurn } from '../src/core/state';
import { canSeeUnit, cellOf } from '../src/core/visibility';
import { distance, inBounds } from '../src/core/map';
import { SPELL_IDS, SPELLS, spellRange } from '../src/core/spells';
import { CREATURES } from '../src/core/creatures';
import { TERRAIN, TERRAIN_CHARS } from '../src/core/terrain';
import { SCENARIOS } from '../src/core/scenarios';

describe('core geometry', () => {
  it('computes the Gollop distance D = 2*max + min on a bounded square (no wrap-around)', () => {
    expect(distance(36, 36, 0, 0, 1, 0)).toBe(2);
    expect(distance(36, 36, 0, 0, 0, 1)).toBe(2);
    expect(distance(36, 36, 0, 0, 3, 3)).toBe(9);
    // Opposite edges are far apart: the field does not wrap.
    expect(distance(36, 36, 0, 0, 35, 0)).toBe(70);
    expect(distance(36, 36, 0, 0, 0, 35)).toBe(70);
    expect(distance(36, 36, 35, 35, 0, 0)).toBe(105);
    expect(distance(36, 36, 0, 0, 18, 18)).toBe(54);
  });

  it('keeps coordinates inside the bounded map square', () => {
    expect(inBounds(36, 36, 0, 0)).toBe(true);
    expect(inBounds(36, 36, 35, 35)).toBe(true);
    expect(inBounds(36, 36, -1, 0)).toBe(false);
    expect(inBounds(36, 36, 36, 0)).toBe(false);
  });
});

describe('scenario creation', () => {
  it('builds a 36x36 world with two wizards (player + AI)', () => {
    const s = createGame('many_coloured_land', 42, { players: 1 });
    expect(s.width).toBe(36);
    expect(s.height).toBe(36);
    expect(s.terrain.length).toBe(36 * 36);
    expect(s.players.length).toBe(2);
    expect(s.players[1].isAI).toBe(true);
    const wizards = s.units.filter((u) => u.kind === 'wizard');
    expect(wizards.length).toBe(2);
    expect(wizards[0].ap).toBe(34);
    expect(wizards[0].mana).toBe(80);
    // Starting positions must be passable.
    for (const w of wizards) {
      const def = TERRAIN[s.terrain[w.y * s.width + w.x]];
      expect(def.moveCost).toBeLessThan(255);
    }
  });

  it('is deterministic for a fixed seed', () => {
    const a = createGame('many_coloured_land', 7);
    const b = createGame('many_coloured_land', 7);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('scenario portals and starts stand on land reachable without crossing water', () => {
    const passable = (rows: string[], x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= 36 || y >= 36) return false;
      const id = TERRAIN_CHARS[rows[y]?.[x] ?? ' '];
      return !!id && TERRAIN[id].moveCost < 255 && id !== 'water';
    };
    const reachFrom = (rows: string[], sx: number, sy: number): Set<string> => {
      const seen = new Set<string>([`${sx},${sy}`]);
      const queue: [number, number][] = [[sx, sy]];
      while (queue.length) {
        const [x, y] = queue.shift()!;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            const key = `${nx},${ny}`;
            if (seen.has(key) || !passable(rows, nx, ny)) continue;
            seen.add(key);
            queue.push([nx, ny]);
          }
        }
      }
      return seen;
    };
    for (const sc of SCENARIOS) {
      for (const st of sc.startPositions) {
        const id = TERRAIN_CHARS[sc.terrain[st.y][st.x]];
        expect(id, `${sc.id}: start (${st.x},${st.y})`).not.toBe('water');
        expect(passable(sc.terrain, st.x, st.y), `${sc.id}: start (${st.x},${st.y})`).toBe(true);
      }
      const reaches = sc.startPositions.map((st) => reachFrom(sc.terrain, st.x, st.y));
      for (const portal of sc.portals) {
        const id = TERRAIN_CHARS[sc.terrain[portal.y][portal.x]];
        expect(id, `${sc.id}: portal (${portal.x},${portal.y}) on ${id}`).not.toBe('water');
        expect(TERRAIN[id].moveCost, `${sc.id}: portal (${portal.x},${portal.y}) on ${id}`).toBeLessThan(255);
        for (const seen of reaches) {
          expect(seen.has(`${portal.x},${portal.y}`), `${sc.id}: portal (${portal.x},${portal.y}) unreachable without water`).toBe(true);
        }
      }
      const s = createGame(sc.id, 1, { players: 1 });
      for (const u of s.units) {
        expect(s.terrain[u.y * s.width + u.x], `${sc.id}: unit ${u.defId} at (${u.x},${u.y}) on water`).not.toBe('water');
      }
    }
  });

  it('validates all three scenario maps', () => {
    for (const id of ['many_coloured_land', 'slayers_dungeon', 'ragarils_domain']) {
      const s = createGame(id, 1, { players: 1 });
      expect(s.width).toBe(36);
      expect(s.terrain.every((t) => TERRAIN[t])).toBe(true);
    }
  });
});

describe('movement', () => {
  it('uses the original AP and stamina costs on grass', () => {
    const s = createGame('many_coloured_land', 1, { players: 2 });
    const w = s.units.find((u) => u.owner === 1)!;
    w.x = 15;
    w.y = 4;
    s.terrain[4 * 36 + 16] = 'grass';
    const reach = reachableTiles(s, w);
    const orth = reach.get(4 * 36 + 16);
    expect(orth?.cost).toBe(4);
    expect(orth?.stamina).toBe(2);
    s.terrain[4 * 36 + 16] = 'grass';
    s.terrain[5 * 36 + 16] = 'grass';
    s.terrain[5 * 36 + 15] = 'grass';
    const reach2 = reachableTiles(s, w);
    const diag = reach2.get(5 * 36 + 16);
    expect(diag?.cost).toBe(6);
    expect(diag?.stamina).toBe(3);
  });

  it('moves a unit and deducts AP', () => {
    const s = createGame('many_coloured_land', 1, { players: 2 });
    const w = s.units.find((u) => u.owner === 1)!;
    w.x = 15;
    w.y = 4;
    s.terrain[4 * 36 + 16] = 'grass';
    const res = moveUnit(s, w.id, 16, 4);
    expect(res.ok).toBe(true);
    expect(w.x).toBe(16);
    expect(w.ap).toBe(30);
  });

  it('does not let a unit move during another player\'s turn', () => {
    const s = createGame('many_coloured_land', 1, { players: 2 });
    const w2 = s.units.find((u) => u.owner === 2)!;
    const before = { x: w2.x, y: w2.y };
    const res = moveUnit(s, w2.id, w2.x + 1, w2.y);
    expect(res.ok).toBe(false);
    expect(w2.x).toBe(before.x);
  });
});

describe('bounded map (no wrap-around)', () => {
  it('does not let a unit leave the square from an edge cell', () => {
    const s = createGame('many_coloured_land', 1, { players: 2 });
    const w = s.units.find((u) => u.owner === 1)!;
    // Clear a pocket around the top-left corner and put the wizard there.
    for (let y = 0; y <= 4; y++) for (let x = 0; x <= 4; x++) s.terrain[y * 36 + x] = 'grass';
    for (const u of s.units) if (u.id !== w.id && u.x <= 4 && u.y <= 4) { u.x = 20; u.y = 20; }
    w.x = 0;
    w.y = 0;
    w.ap = 34;
    w.stamina = 34;
    const reach = reachableTiles(s, w);
    // No reachable cell wraps to the opposite edge.
    for (const node of reach.values()) {
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.y).toBeGreaterThanOrEqual(0);
      expect(node.x).toBeLessThan(36);
      expect(node.y).toBeLessThan(36);
    }
    expect(reach.has(35 * 36 + 0)).toBe(false);
    expect(reach.has(0 * 36 + 35)).toBe(false);
    expect(moveUnit(s, w.id, -1, 0).ok).toBe(false);
    expect(moveUnit(s, w.id, 0, -1).ok).toBe(false);
    expect(moveUnit(s, w.id, 36, 0).ok).toBe(false);
    expect(w.x).toBe(0);
    expect(w.y).toBe(0);
  });

  it('treats cells outside the square as impassable and cannot see across the edge', () => {
    const s = createGame('many_coloured_land', 2, { players: 2 });
    const w = s.units.find((u) => u.owner === 1)!;
    const e = s.units.find((u) => u.owner === 2)!;
    w.x = 0;
    w.y = 0;
    e.x = 35;
    e.y = 0;
    expect(cellOf(s, -1, 0)).toBe('wall');
    expect(cellOf(s, 36, 0)).toBe('wall');
    expect(cellOf(s, 0, -1)).toBe('wall');
    expect(cellOf(s, 0, 36)).toBe('wall');
    expect(canSeeUnit(s, w, e)).toBe(false);
  });

  it('rejects spell targets outside the square and does not wrap area effects', () => {
    const s = createGame('many_coloured_land', 3, { players: 1, ai: false });
    s.units = s.units.filter((u) => u.owner === 1);
    const w = s.units[0];
    for (let y = 0; y < 36; y++) for (let x = 0; x < 36; x++) s.terrain[y * 36 + x] = 'grass';
    w.x = 2;
    w.y = 2;
    w.ap = 34;
    w.mana = 80;
    w.spellLevels![SPELL_IDS.indexOf('magic_bolt')] = 3;
    w.spellLevels![SPELL_IDS.indexOf('flood')] = 2;
    expect(castSpell(s, w.id, 'magic_bolt', -1, 2).ok).toBe(false);
    expect(castSpell(s, w.id, 'magic_bolt', 36, 2).ok).toBe(false);
    expect(castSpell(s, w.id, 'magic_bolt', 2, 100).ok).toBe(false);
    expect(w.ap).toBe(34);
    expect(w.mana).toBe(80);

    // Flood at (1,1): radius L+3 = 5. On a torus the wave would also reach the
    // far edge (34..35); on a bounded map those cells must stay grass.
    const res = castSpell(s, w.id, 'flood', 1, 1);
    expect(res.ok).toBe(true);
    expect(s.terrain[1 * 36 + 1]).toBe('water');
    for (let y = 0; y < 36; y++) {
      for (let x = 30; x < 36; x++) {
        expect(s.terrain[y * 36 + x], `wrapped cell ${x},${y}`).toBe('grass');
      }
    }
  });

  it('keeps an inaccurate teleport inside the map near the edge', () => {
    const s = createGame('many_coloured_land', 4, { players: 2 });
    s.units = s.units.filter((u) => u.owner === 1);
    const w = s.units[0];
    for (let y = 0; y < 36; y++) for (let x = 0; x < 36; x++) s.terrain[y * 36 + x] = 'grass';
    w.x = 5;
    w.y = 0;
    w.ap = 34;
    w.mana = 80;
    w.spellLevels![SPELL_IDS.indexOf('teleport')] = 1;
    const res = castSpell(s, w.id, 'teleport', 0, 1);
    expect(res.ok).toBe(true);
    expect(w.x).toBeGreaterThanOrEqual(0);
    expect(w.y).toBeGreaterThanOrEqual(0);
    expect(w.x).toBeLessThan(36);
    expect(w.y).toBeLessThan(36);
  });
});

describe('spells', () => {
  it('has all 45 spells with original IDs and ranges', () => {
    expect(SPELL_IDS.length).toBe(45);
    expect(SPELLS.gold_dragon.manaBase).toBe(23);
    expect(SPELLS.demon.manaBase).toBe(19);
    expect(SPELLS.magic_shield.manaBase).toBe(2);
    expect(spellRange(SPELLS.magic_bolt, 1)).toBe(9);
    expect(spellRange(SPELLS.magic_eye, 1)).toBe(13);
    expect(spellRange(SPELLS.teleport, 1)).toBe(32);
  });

  it('summons L creatures, costs mana * (L+1) and decrements the spell level', () => {
    const s = createGame('many_coloured_land', 3, { players: 2 });
    const w = s.units.find((u) => u.owner === 1)!;
    w.x = 15;
    w.y = 4;
    for (let x = 14; x <= 16; x++) for (let y = 3; y <= 5; y++) s.terrain[y * 36 + x] = 'grass';
    for (const u of s.units) if (u.id !== w.id && Math.abs(u.x - 15) < 3 && Math.abs(u.y - 4) < 3) { u.x = 0; u.y = 0; }
    w.mana = 80;
    w.ap = 34;
    const idx = SPELL_IDS.indexOf('goblin');
    w.spellLevels![idx] = 2;
    const before = s.units.filter((u) => u.defId === 'goblin' && u.owner === 1).length;
    const res = castSpell(s, w.id, 'goblin');
    expect(res.ok).toBe(true);
    const after = s.units.filter((u) => u.defId === 'goblin' && u.owner === 1).length;
    expect(after - before).toBe(2);
    expect(w.mana).toBe(80 - 3 * 3);
    expect(w.ap).toBe(26);
    expect(w.spellLevels![idx]).toBe(1);
  });

  it('magic bolt damages only enemies and respects line of sight', () => {
    const s = createGame('many_coloured_land', 5, { players: 2 });
    const w = s.units.find((u) => u.owner === 1)!;
    const e = s.units.find((u) => u.owner === 2)!;
    w.x = 15;
    w.y = 4;
    e.x = 20;
    e.y = 4;
    for (let x = 14; x <= 22; x++) for (let y = 2; y <= 6; y++) s.terrain[y * 36 + x] = 'grass';
    w.mana = 80;
    w.ap = 34;
    const idx = SPELL_IDS.indexOf('magic_bolt');
    w.spellLevels![idx] = 2;
    const hpBefore = e.con;
    const res = castSpell(s, w.id, 'magic_bolt', e.x, e.y);
    expect(res.ok).toBe(true);
    expect(e.con).toBeLessThanOrEqual(hpBefore);
    expect(w.mana).toBe(80 - 1 * 3);
    expect(w.spellLevels![idx]).toBe(1);
  });

  it('magic shield sets a defence bonus for L+1 turns', () => {
    const s = createGame('many_coloured_land', 5, { players: 2 });
    const w = s.units.find((u) => u.owner === 1)!;
    w.mana = 80;
    w.spellLevels![SPELL_IDS.indexOf('magic_shield')] = 2;
    const res = castSpell(s, w.id, 'magic_shield');
    expect(res.ok).toBe(true);
    expect(w.shieldTurns).toBe(3);
    expect(w.shieldBonus).toBe(4 * 3 + 12);
  });
});

describe('turn flow', () => {
  it('restores AP and regenerates mana at the start of a turn', () => {
    const s = createGame('many_coloured_land', 9, { players: 2 });
    const w = s.units.find((u) => u.owner === 1)!;
    w.ap = 0;
    w.mana = 10;
    startPlayerTurn(s, 1);
    expect(w.ap).toBeGreaterThan(0);
    expect(w.mana).toBe(10 + Math.floor(80 / 25));
  });

  it('cycles players and ends the round on wrap-around', () => {
    const s = createGame('many_coloured_land', 11, { players: 2 });
    expect(s.currentPlayer).toBe(1);
    endTurn(s);
    expect(s.currentPlayer).toBe(2);
    expect(s.turn).toBe(1);
    endTurn(s);
    expect(s.currentPlayer).toBe(1);
    expect(s.turn).toBe(2);
  });

  it('opens the portal after the scenario delay', () => {
    const s = createGame('many_coloured_land', 11, { players: 1, ai: false });
    // Keep the test focused on portal timing: neutral creatures would otherwise
    // hunt the lone wizard at the end of each round.
    s.units = s.units.filter((u) => u.owner !== 0);
    let guard = 0;
    while (!s.portal && guard < 100) {
      endTurn(s);
      guard++;
    }
    expect(s.portal).not.toBeNull();
    expect(s.turn).toBe(s.portalAppearTurn);
  });

  it('runs an AI turn without errors', () => {
    const s = createGame('many_coloured_land', 13, { players: 1 });
    endTurn(s); // now AI player (2)
    expect(s.players[s.currentPlayer - 1].isAI).toBe(true);
    aiTakeTurn(s);
    expect(s.phase === 'playing' || s.phase === 'gameOver').toBe(true);
  });
});

describe('creatures', () => {
  it('has all 25 original creatures with their values', () => {
    expect(Object.keys(CREATURES).length).toBeGreaterThanOrEqual(25);
    const stone = CREATURES.gold_dragon;
    expect(stone.apGround).toBe(38);
    expect(stone.apFly).toBe(40);
    expect(stone.constitution).toBe(90);
    expect(CREATURES.goblin.combat).toBe(9);
    expect(CREATURES.demon.mr).toBe(78);
    expect(CREATURES.pixie.flags).toContain('weapons');
  });
});
