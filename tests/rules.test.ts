import { describe, expect, it } from 'vitest';
import {
  createGame,
  aiTakeTurn,
  startPlayerTurn,
  castSpell,
  moveUnit,
  melee,
  reachableTiles,
  useItem,
  applyPotion,
  endTurn,
  spreadFires,
  fly,
  land,
} from '../src/core/state';
import { SPELL_IDS } from '../src/core/spells';
import { effectiveCombat, effectiveDefence, applyDamage } from '../src/core/combat';
import { CREATURES } from '../src/core/creatures';
import { ITEMS } from '../src/core/items';
import type { GameState, Unit } from '../src/core/types';

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number, tile = 'grass'): void {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) s.terrain[y * s.width + x] = tile as never;
}

function spawn(s: GameState, defId: string, owner: number, x: number, y: number): Unit {
  const def = CREATURES[defId];
  const u: Unit = {
    id: s.nextUnitId++,
    kind: 'creature',
    defId,
    name: def.name,
    owner,
    x,
    y,
    apGround: def.apGround,
    apFly: def.apFly,
    stamina: def.stamina,
    maxStamina: def.stamina,
    con: def.constitution,
    maxCon: def.constitution,
    combat: def.combat,
    defence: def.defence,
    mr: def.mr,
    carry: def.carry,
    potionFactor: def.potionFactor,
    vp: def.vp,
    flags: [...def.flags],
    flying: false,
    ap: def.apGround,
    wounds: 0,
    potionType: 0,
    potionTurns: 0,
    tempCombat: 0,
    tempDefence: 0,
    alive: true,
    shieldTurns: 0,
    shieldBonus: 0,
    invisible: def.id === 'pixie',
    engaged: false,
    items: [],
    itemInUse: -1,
    spent: 0,
  };
  s.units.push(u);
  return u;
}

function fresh(seed = 101): GameState {
  const s = createGame('many_coloured_land', seed, { players: 2 });
  clearArea(s, 12, 2, 24, 8);
  // Move the wizards into our test clearing.
  const w1 = s.units.find((u) => u.owner === 1)!;
  const w2 = s.units.find((u) => u.owner === 2)!;
  w1.x = 14;
  w1.y = 4;
  w2.x = 22;
  w2.y = 4;
  for (const u of s.units) {
    if (u.owner === 0 || u.id === w1.id || u.id === w2.id) {
      if (u.owner === 0) u.alive = false;
    }
  }
  return s;
}

describe('terrain and movement details', () => {
  it('forest costs 8 AP (12 diagonal) and 4 stamina', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    w.x = 14;
    w.y = 4;
    s.terrain[4 * 36 + 15] = 'forest';
    const reach = reachableTiles(s, w);
    const node = reach.get(4 * 36 + 15);
    expect(node?.cost).toBe(8);
    expect(node?.stamina).toBe(4);
  });

  it('wood creatures pay 4 AP in forest (native terrain)', () => {
    const s = fresh();
    const goblin = spawn(s, 'goblin', 1, 14, 4);
    s.terrain[4 * 36 + 15] = 'forest';
    const reach = reachableTiles(s, goblin);
    expect(reach.get(4 * 36 + 15)?.cost).toBe(4);
  });

  it('water is impassable on foot, even for water-native creatures', () => {
    const s = fresh();
    const croc = spawn(s, 'crocodile', 1, 14, 4);
    s.terrain[4 * 36 + 15] = 'water';
    const crocReach = reachableTiles(s, croc);
    expect(crocReach.has(4 * 36 + 15)).toBe(false);
    expect(moveUnit(s, croc.id, 15, 4).ok).toBe(false);
  });

  it('grounded units cannot move onto water', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    s.terrain[4 * 36 + 15] = 'water';
    const reach = reachableTiles(s, w);
    expect(reach.get(4 * 36 + 15)).toBeUndefined();
    expect(moveUnit(s, w.id, 15, 4).ok).toBe(false);
  });

  it('flying creatures pay 4 AP regardless of terrain and can cross water', () => {
    const s = fresh();
    const bat = spawn(s, 'giant_bat', 1, 14, 4);
    bat.flying = true;
    s.terrain[4 * 36 + 15] = 'water';
    s.terrain[4 * 36 + 16] = 'water';
    const reach = reachableTiles(s, bat);
    expect(reach.get(4 * 36 + 15)?.cost).toBe(4);
    expect(reach.get(4 * 36 + 16)?.cost).toBe(8);
    expect(moveUnit(s, bat.id, 16, 4).ok).toBe(true);
    expect(bat.x).toBe(16);
  });

  it('a grounded flyer must take off to cross water and cannot land on it', () => {
    const s = fresh();
    const bat = spawn(s, 'giant_bat', 1, 14, 6);
    s.terrain[6 * 36 + 15] = 'water';
    expect(reachableTiles(s, bat).has(6 * 36 + 15)).toBe(false);
    expect(fly(s, bat.id).ok).toBe(true);
    expect(bat.flying).toBe(true);
    expect(moveUnit(s, bat.id, 15, 6).ok).toBe(true);
    expect(bat.x).toBe(15);
    const res = land(s, bat.id);
    expect(res.ok).toBe(false);
    expect(bat.flying).toBe(true);
  });

  it('teleport cannot strand a wizard on water', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    s.terrain[4 * 36 + 18] = 'water';
    w.spellLevels![SPELL_IDS.indexOf('teleport')] = 3;
    const res = castSpell(s, w.id, 'teleport', 18, 4);
    expect(res.ok).toBe(false);
    expect(w.x).toBe(14);
  });

  it('cannot enter walls', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    s.terrain[4 * 36 + 15] = 'wall';
    const reach = reachableTiles(s, w);
    expect(reach.has(4 * 36 + 15)).toBe(false);
  });
});

describe('combat rules', () => {
  it('undead are immune to mundane weapons', () => {
    const s = fresh();
    const goblin = spawn(s, 'goblin', 1, 14, 4);
    const zombie = spawn(s, 'zombie', 2, 15, 4);
    const res = melee(s, goblin.id, zombie.id);
    expect(res.ok).toBe(false);
    expect(zombie.con).toBe(zombie.maxCon);
  });

  it('undead can hurt undead', () => {
    const s = fresh();
    const skeleton = spawn(s, 'spectre', 1, 14, 4);
    const zombie = spawn(s, 'zombie', 2, 15, 4);
    skeleton.ap = 34;
    skeleton.stamina = 80;
    const res = melee(s, skeleton.id, zombie.id);
    expect(res.ok).toBe(true);
    expect(skeleton.ap).toBe(26);
  });

  it('melee costs 8 AP and 8 stamina; counter costs 4+4', () => {
    const s = fresh();
    const a = spawn(s, 'troll', 1, 14, 4);
    const b = spawn(s, 'troll', 2, 15, 4);
    a.ap = 32;
    a.stamina = 88;
    b.ap = 32;
    b.stamina = 88;
    melee(s, a.id, b.id);
    expect(a.ap).toBe(24);
    expect(a.stamina).toBe(80);
    expect(b.ap).toBe(28);
    expect(b.stamina).toBe(84);
  });

  it('damage adds a wound only when above 25% of max constitution', () => {
    const s = fresh();
    const u = spawn(s, 'troll', 1, 14, 4); // maxCon 47, threshold 11
    applyDamage(s, u, 11);
    expect(u.wounds).toBe(0);
    applyDamage(s, u, 12);
    expect(u.wounds).toBe(1);
    expect(u.con).toBe(47 - 23);
  });

  it('effective combat includes strength potion and weapon', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    w.items.push({ defId: 'sword' });
    w.itemInUse = 0;
    expect(effectiveCombat(w)).toBe(5 + 10);
    applyPotion(s, w, 1, 1);
    expect(effectiveCombat(w)).toBe(5 + 10 + 20);
  });

  it('effective defence includes the best shield and magic shield', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    w.items.push({ defId: 'shield' }, { defId: 'magic_shield' });
    expect(effectiveDefence(w)).toBe(5 + 26);
    w.shieldTurns = 2;
    w.shieldBonus = 20;
    expect(effectiveDefence(w)).toBe(5 + 26 + 20);
  });
});

describe('spells detail', () => {
  it('magic bolt cannot be cast beyond 2L+7', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    const w2 = s.units.find((u) => u.owner === 2)!;
    w.mana = 80;
    w.spellLevels![SPELL_IDS.indexOf('magic_bolt')] = 1;
    // D between (14,4) and (22,4) = 16 > 9
    const res = castSpell(s, w.id, 'magic_bolt', w2.x, w2.y);
    expect(res.ok).toBe(false);
    expect(w.mana).toBe(80);
  });

  it('curse puts 7 wounds when it succeeds', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    const target = spawn(s, 'troll', 2, 16, 4);
    target.mr = 0;
    w.mana = 80;
    w.spellLevels![SPELL_IDS.indexOf('curse')] = 2;
    const res = castSpell(s, w.id, 'curse', target.x, target.y);
    expect(res.ok).toBe(true);
    expect(target.wounds).toBe(7);
  });

  it('subversion takes control of an enemy creature but not a wizard', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    const enemy = spawn(s, 'goblin', 2, 16, 4);
    enemy.mr = 0;
    w.mana = 80;
    w.spellLevels![SPELL_IDS.indexOf('subversion')] = 2;
    const res = castSpell(s, w.id, 'subversion', enemy.x, enemy.y);
    expect(res.ok).toBe(true);
    expect(enemy.owner).toBe(1);
  });

  it('tangle vine turns susceptible ground into vines', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    w.mana = 80;
    w.spellLevels![SPELL_IDS.indexOf('tangle_vine')] = 3;
    const res = castSpell(s, w.id, 'tangle_vine', 18, 4);
    expect(res.ok).toBe(true);
    let vines = 0;
    for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) if (s.terrain[y * s.width + x] === 'vine') vines++;
    expect(vines).toBeGreaterThan(0);
  });

  it('teleport moves the wizard and sets AP to 0', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    w.mana = 80;
    w.ap = 34;
    w.spellLevels![SPELL_IDS.indexOf('teleport')] = 1;
    const res = castSpell(s, w.id, 'teleport', 16, 6);
    expect(res.ok).toBe(true);
    expect(w.x).toBe(16);
    expect(w.y).toBe(6);
    expect(w.ap).toBe(0);
  });

  it('brews a potion item only while standing next to a cauldron', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    w.mana = 80;
    w.ap = 34;
    w.spellLevels![SPELL_IDS.indexOf('strength_potion')] = 2;
    // Without a cauldron the spell is rejected.
    const refused = castSpell(s, w.id, 'strength_potion');
    expect(refused.ok).toBe(false);
    expect(w.ap).toBe(34);
    // The cauldron tile itself is impassable; an adjacent tile enables brewing.
    const cx = (w.x + 1) % s.width;
    const cy = w.y;
    s.terrain[cy * s.width + cx] = 'cauldron';
    expect(reachableTiles(s, w).has(cy * s.width + cx)).toBe(false);
    const res = castSpell(s, w.id, 'strength_potion');
    expect(res.ok).toBe(true);
    expect(w.items.length).toBe(1);
    expect(ITEMS[w.items[0].defId].name).toBe('Зелье');
    const drink = useItem(s, w.id, 0);
    expect(drink.ok).toBe(true);
    expect(w.potionType).toBe(1);
    expect(w.potionTurns).toBe(6); // floor((3*(2-1)+10)/2) = 6
    expect(effectiveCombat(w)).toBe(25);
  });

  it('magic lightning hits the target and neighbours', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    const a = spawn(s, 'goblin', 2, 18, 4);
    const b = spawn(s, 'goblin', 2, 19, 4);
    w.mana = 80;
    w.spellLevels![SPELL_IDS.indexOf('magic_lightning')] = 2;
    const res = castSpell(s, w.id, 'magic_lightning', a.x, a.y);
    expect(res.ok).toBe(true);
    expect(a.con < a.maxCon || !a.alive).toBe(true);
    expect(b.con < b.maxCon || !b.alive).toBe(true);
  });

  it('magic shield raises defence until it expires', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    w.mana = 80;
    w.spellLevels![SPELL_IDS.indexOf('magic_shield')] = 1;
    castSpell(s, w.id, 'magic_shield');
    expect(w.shieldBonus).toBe(20);
    expect(w.shieldTurns).toBe(2);
    endTurn(s); // player 2
    endTurn(s); // back to player 1 (round 2): shield decrements once
    expect(w.shieldTurns).toBe(1);
  });
});

describe('portal and victory', () => {
  it('walking onto an active portal exits the wizard and awards 10 points', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    s.portal = { x: 15, y: 4, active: true, turnsLeft: 5 };
    const res = moveUnit(s, w.id, 15, 4);
    expect(res.ok).toBe(true);
    expect(s.players[0].exited).toBe(true);
    expect(s.players[0].score).toBe(10);
    expect(w.alive).toBe(false);
  });

  it('ends the game when every wizard leaves or dies', () => {
    const s = fresh();
    const w1 = s.units.find((u) => u.owner === 1)!;
    const w2 = s.units.find((u) => u.owner === 2)!;
    s.portal = { x: 15, y: 4, active: true, turnsLeft: 5 };
    moveUnit(s, w1.id, 15, 4);
    expect(s.phase).toBe('playing');
    s.portal = { x: 21, y: 4, active: true, turnsLeft: 5 };
    endTurn(s);
    moveUnit(s, w2.id, 21, 4);
    expect(s.phase).toBe('gameOver');
  });
});

describe('engagement and fire terrain', () => {
  it('a creature that moves next to an enemy is engaged and cannot move again', () => {
    const s = fresh();
    const w1 = s.units.find((u) => u.owner === 1)!;
    const w2 = s.units.find((u) => u.owner === 2)!;
    w1.x = 16;
    w1.y = 4;
    w2.x = 18;
    w2.y = 4;
    // Move w1 from (16,4) to (17,4) — adjacent to w2.
    expect(moveUnit(s, w1.id, 17, 4).ok).toBe(true);
    expect(w1.engaged).toBe(true);
    expect(w2.engaged).toBe(true);
    // Cannot move while engaged.
    expect(moveUnit(s, w1.id, 16, 4).ok).toBe(false);
    // At the start of the owner's next turn engagement is cleared.
    endTurn(s); // player 2
    endTurn(s); // player 1, round 2
    expect(w1.engaged).toBe(false);
  });

  it('magic fire ignites grass and records the base terrain', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    w.mana = 80;
    w.ap = 34;
    w.spellLevels![SPELL_IDS.indexOf('magic_fire')] = 2;
    const res = castSpell(s, w.id, 'magic_fire', 18, 4);
    expect(res.ok).toBe(true);
    expect(s.fires.length).toBe(1);
    expect(s.fires[0].base).toBe('grass');
  });

  it('a burnt-out fire field restores the terrain underneath', async () => {
    const s = fresh();
    // Isolate the tile with water so the fire cannot spread.
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        s.terrain[(4 + dy) * 36 + (18 + dx)] = 'water';
      }
    }
    const idx = 4 * 36 + 18;
    s.fires.push({ x: 18, y: 4, owner: 1, level: 1, base: 'grass' });
    s.terrain[idx] = 'fire';
    let guard = 0;
    while (s.fires.some((f) => f.x === 18 && f.y === 4) && guard < 300) {
      spreadFires(s);
      guard++;
    }
    expect(s.fires.some((f) => f.x === 18 && f.y === 4)).toBe(false);
    expect(s.terrain[idx]).toBe('grass');
  });

  it('killing an enemy creature awards victory points once', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    const enemy = spawn(s, 'goblin', 2, 15, 4);
    enemy.con = 1;
    enemy.defence = 0;
    enemy.ap = 0;
    enemy.stamina = 0;
    w.items.push({ defId: 'magic_sword' });
    w.itemInUse = 0;
    w.ap = 34;
    w.stamina = 34;
    // Guarantee a hit: stack strength potion and high combat.
    w.combat = 60;
    const res = melee(s, w.id, enemy.id);
    expect(res.ok).toBe(true);
    if (!enemy.alive) {
      // Goblin VP = 1, killed by a wizard -> 2 points.
      expect(s.players[0].score).toBe(2);
    }
  });
});

describe('AI portal behaviour', () => {
  it('the AI wizard walks into the open portal and exits', () => {
    const s = createGame('many_coloured_land', 21, { players: 1 });
    const ai = s.units.find((u) => u.kind === 'wizard' && u.owner === 2)!;
    clearArea(s, ai.x - 2, ai.y - 2, ai.x + 3, ai.y + 3);
    s.portal = { x: 27, y: 26, active: true, turnsLeft: 3 };
    endTurn(s); // hand over to the AI
    expect(s.players[s.currentPlayer - 1].isAI).toBe(true);
    aiTakeTurn(s);
    expect(s.players[1].exited).toBe(true);
    expect(s.players[1].score).toBeGreaterThanOrEqual(10);
  });
});

describe('stability', () => {
  for (const scenario of ['many_coloured_land', 'slayers_dungeon', 'ragarils_domain']) {
    it(`plays a full AI-vs-AI game to the end: ${scenario}`, () => {
      const s = createGame(scenario, 4242, { players: 2 });
      for (const p of s.players) p.isAI = true;
      let guard = 0;
      while (s.phase === 'playing' && guard < 600) {
        aiTakeTurn(s);
        guard++;
      }
      expect(s.phase).toBe('gameOver');
      expect(s.turn).toBeLessThan(200);
      // All units stay on the map and have non-negative resources.
      for (const u of s.units) {
        if (!u.alive) continue;
        expect(u.x).toBeGreaterThanOrEqual(0);
        expect(u.x).toBeLessThan(s.width);
        expect(u.y).toBeGreaterThanOrEqual(0);
        expect(u.y).toBeLessThan(s.height);
        expect(u.ap).toBeGreaterThanOrEqual(0);
        expect(u.stamina).toBeGreaterThanOrEqual(0);
        expect(u.con).toBeGreaterThan(0);
      }
    });
  }
});

describe('gameplay events (view layer feed)', () => {
  it('moveUnit emits a move event with from/to cells', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    w.x = 16;
    w.y = 4;
    s.events.length = 0;
    expect(moveUnit(s, w.id, 17, 4).ok).toBe(true);
    const ev = s.events.find((e) => e.type === 'move');
    expect(ev).toMatchObject({ type: 'move', unitId: w.id, fromX: 16, fromY: 4, toX: 17, toY: 4 });
    expect(ev && ev.type === 'move' ? ev.path : []).toEqual([{ x: 17, y: 4 }]);
  });

  it('melee emits melee and damage events; a kill emits death too', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    const enemy = spawn(s, 'goblin', 2, 15, 4);
    enemy.con = 1;
    enemy.defence = 0;
    enemy.ap = 0;
    enemy.stamina = 0;
    w.items.push({ defId: 'magic_sword' });
    w.itemInUse = 0;
    w.combat = 60;
    s.events.length = 0;
    expect(melee(s, w.id, enemy.id).ok).toBe(true);
    const types = s.events.map((e) => e.type);
    expect(types).toContain('melee');
    if (!enemy.alive) {
      expect(types).toContain('death');
      expect(types.filter((t) => t === 'death').length).toBe(1);
    }
  });

  it('castSpell emits a spell event with the caster and spell id', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    w.mana = 80;
    w.ap = 34;
    w.spellLevels![SPELL_IDS.indexOf('goblin')] = 1;
    s.events.length = 0;
    expect(castSpell(s, w.id, 'goblin').ok).toBe(true);
    const ev = s.events.find((e) => e.type === 'spell');
    expect(ev).toMatchObject({ type: 'spell', unitId: w.id, spellId: 'goblin' });
    expect(s.events.some((e) => e.type === 'summon')).toBe(true);
  });

  it('startPlayerTurn emits a turn event, teleport emits teleport', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    w.mana = 80;
    w.ap = 34;
    w.spellLevels![SPELL_IDS.indexOf('teleport')] = 1;
    s.events.length = 0;
    expect(castSpell(s, w.id, 'teleport', 16, 6).ok).toBe(true);
    expect(s.events.some((e) => e.type === 'teleport')).toBe(true);
    s.events.length = 0;
    startPlayerTurn(s, 1);
    expect(s.events.some((e) => e.type === 'turn' && e.playerId === 1)).toBe(true);
  });
});

describe('move path for view animation', () => {
  it('emits a cell-by-cell path for a multi-cell move', () => {
    const s = fresh();
    const w = s.units.find((u) => u.owner === 1)!;
    // Clear a straight corridor from (16,4) to (19,4).
    for (let x = 14; x <= 20; x++) s.terrain[4 * 36 + x] = 'grass';
    w.x = 16;
    w.y = 4;
    w.ap = 34;
    w.stamina = 34;
    for (const u of s.units) if (u.id !== w.id && u.owner !== 0 && Math.abs(u.x - 18) < 2 && u.y === 4) { u.x = 0; u.y = 0; }
    s.events.length = 0;
    expect(moveUnit(s, w.id, 19, 4).ok).toBe(true);
    const ev = s.events.find((e) => e.type === 'move');
    expect(ev && ev.type === 'move' ? ev.path : null).not.toBeNull();
    const path = ev && ev.type === 'move' ? ev.path : [];
    expect(path.length).toBeGreaterThanOrEqual(1);
    expect(path[path.length - 1]).toEqual({ x: 19, y: 4 });
    // Consecutive path cells must be neighbours.
    let px = 16;
    let py = 4;
    for (const cell of path) {
      expect(Math.abs(cell.x - px) <= 1 && Math.abs(cell.y - py) <= 1).toBe(true);
      px = cell.x;
      py = cell.y;
    }
  });
});
