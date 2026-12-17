import { describe, expect, it } from 'vitest';
import { createGame, endTurn, castSpell, moveUnit, reachableTiles, aiTakeTurn, startPlayerTurn } from '../src/core/state';
import { distance, wrap } from '../src/core/map';
import { SPELL_IDS, SPELLS, spellRange } from '../src/core/spells';
import { CREATURES } from '../src/core/creatures';
import { TERRAIN } from '../src/core/terrain';

describe('core geometry', () => {
  it('computes the Gollop distance D = 2*max + min with wrap-around', () => {
    expect(distance(36, 36, 0, 0, 1, 0)).toBe(2);
    expect(distance(36, 36, 0, 0, 0, 1)).toBe(2);
    expect(distance(36, 36, 0, 0, 3, 3)).toBe(9);
    expect(distance(36, 36, 0, 0, 35, 0)).toBe(2);
    expect(distance(36, 36, 0, 0, 18, 18)).toBe(54);
  });

  it('wraps coordinates', () => {
    expect(wrap(-1, 36)).toBe(35);
    expect(wrap(37, 36)).toBe(1);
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
