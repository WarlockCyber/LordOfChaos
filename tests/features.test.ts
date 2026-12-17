import { describe, expect, it } from 'vitest';
import { createGame, endTurn, moveUnit, mountUnit, dismountUnit, useItem, castSpell, aiTakeTurn, startPlayerTurn, neutralTakeTurn, brewPotion, transmuteItem, canUseCauldron, isNearCauldron } from '../src/core/state';
import { CREATURES } from '../src/core/creatures';
import { SPELL_IDS } from '../src/core/spells';
import { combatParts, defenceParts } from '../src/core/combat';
import { treasureValue } from '../src/core/items';
import { alchemyManaFor } from '../src/core/alchemy';
import type { GameState, Unit } from '../src/core/types';
import {
  createCampaign,
  finishCampaignScenario,
  parseCampaign,
  serializeCampaign,
  scenarioReward,
  nextCampaignScenario,
} from '../src/core/campaign';
import { designBudget, designRemaining, raiseStat, canRaiseStat, presetDesign } from '../src/core/designer';
import { createEmptyMap, setCell, validateMapRows, textToMap, mapToText, scenarioFromRows, EDITOR_BRUSHES } from '../src/core/mapEditor';
import { createReplay, runReplay, createRecorder, recordAndApply, stateFingerprint } from '../src/core/replay';
import { exploredTiles, markExplored, visibleTiles, visibleUnits } from '../src/core/visibility';
import { parseSave } from '../src/core/save';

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
    riding: null,
    riderId: null,
  };
  s.units.push(u);
  return u;
}

function clear(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) s.terrain[y * s.width + x] = 'grass';
}

describe('campaign progression', () => {
  it('awards XP, grows the designer budget and advances to the next scenario', () => {
    const c = createCampaign(presetDesign(), 1000);
    expect(designBudget(c.design)).toBe(600);
    expect(nextCampaignScenario(c)).toBe('many_coloured_land');

    const s = createGame('many_coloured_land', 5, { players: 1 });
    s.phase = 'gameOver';
    s.players[0].score = 30;
    s.players[0].exited = true;
    s.turn = 12;
    const reward = scenarioReward(s);
    expect(reward.xpGain).toBe(50 + 30 + 50);

    const outcome = finishCampaignScenario(c, s);
    expect(outcome.firstTime).toBe(true);
    expect(outcome.reward.xpGain).toBe(130);
    expect(c.completed).toEqual(['many_coloured_land']);
    expect(designBudget(c.design)).toBe(730);
    // The remaining XP grows by the award.
    expect(designRemaining(c.design)).toBe(designRemaining(presetDesign()) + 130);
    expect(nextCampaignScenario(c)).toBe('slayers_dungeon');
    expect(c.results[0].scenarioId).toBe('many_coloured_land');

    // Replaying the same scenario does not award XP twice.
    const again = finishCampaignScenario(c, s);
    expect(again.firstTime).toBe(false);
    expect(designBudget(c.design)).toBe(730);

    // The extra budget lets the wizard keep investing XP in the designer.
    const d = c.design;
    const remainingBefore = designRemaining(d);
    expect(remainingBefore).toBeGreaterThan(0);
    expect(canRaiseStat(d, 'combat')).toBe(true);
    expect(raiseStat(d, 'combat')).toBe(true);
    expect(designRemaining(d)).toBeLessThan(remainingBefore);
  });

  it('raises stats beyond the default budget after campaign XP', () => {
    const c = createCampaign(presetDesign());
    c.design.budget = 5000;
    const before = c.design.stats.combat;
    expect(raiseStat(c.design, 'combat')).toBe(true);
    expect(c.design.stats.combat).toBe(before + 1);
    expect(designBudget(c.design)).toBe(5000);
  });

  it('round-trips a campaign and rejects corrupted data', () => {
    const c = createCampaign(presetDesign(), 42);
    const s = createGame('many_coloured_land', 5, { players: 1 });
    s.phase = 'gameOver';
    s.players[0].score = 10;
    finishCampaignScenario(c, s);
    const text = serializeCampaign(c);
    const parsed = parseCampaign(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.campaign.completed).toEqual(['many_coloured_land']);
      expect(designBudget(parsed.campaign.design)).toBe(660);
      expect(parsed.campaign.totalScore).toBe(10);
    }
    expect(parseCampaign('nope').ok).toBe(false);
    expect(parseCampaign(JSON.stringify({ version: 99 })).ok).toBe(false);
    const bad = JSON.parse(text);
    bad.design.spellLevels = [1, 2];
    expect(parseCampaign(JSON.stringify(bad)).ok).toBe(false);
  });
});

describe('mounts', () => {
  it('mounts an adjacent friendly mount and moves together', () => {
    const s = createGame('many_coloured_land', 1, { players: 2 });
    clear(s, 5, 5, 15, 15);
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    w.x = 10;
    w.y = 10;
    w.ap = 34;
    const unicorn = spawn(s, 'unicorn', 1, 11, 10);
    const res = mountUnit(s, w.id, unicorn.id);
    expect(res.ok).toBe(true);
    expect(w.riding).toBe(unicorn.id);
    expect(unicorn.riderId).toBe(w.id);
    expect(w.x).toBe(11);
    expect(w.y).toBe(10);
    expect(w.ap).toBe(30);
    // Moving the rider moves the mount too and uses the shared path.
    const move = moveUnit(s, w.id, 13, 10);
    expect(move.ok).toBe(true);
    expect(unicorn.x).toBe(13);
    expect(unicorn.y).toBe(10);
    // Dismount to an adjacent cell frees both.
    const dismount = dismountUnit(s, w.id);
    expect(dismount.ok).toBe(true);
    expect(w.riding).toBeNull();
    expect(unicorn.riderId).toBeNull();
    expect(Math.abs(w.x - unicorn.x) <= 1 && Math.abs(w.y - unicorn.y) <= 1).toBe(true);
  });

  it('rejects mounting a non-mount or a distant creature', () => {
    const s = createGame('many_coloured_land', 1, { players: 2 });
    clear(s, 5, 5, 15, 15);
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    w.x = 10;
    w.y = 10;
    const goblin = spawn(s, 'goblin', 1, 11, 10);
    const farUnicorn = spawn(s, 'unicorn', 1, 14, 10);
    expect(mountUnit(s, w.id, goblin.id).ok).toBe(false);
    expect(mountUnit(s, w.id, farUnicorn.id).ok).toBe(false);
    expect(w.riding).toBeNull();
  });
});

describe('cauldron, key and chest', () => {
  it('chest opens with a key and turns into loot', () => {
    const s = createGame('many_coloured_land', 1, { players: 2 });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    w.ap = 34;
    w.items = [{ defId: 'chest' }, { defId: 'key' }];
    const noKey = { ...w.items[0] };
    // Without a key (only chest in hand) it fails.
    w.items = [noKey];
    expect(useItem(s, w.id, 0).ok).toBe(false);
    w.items = [noKey, { defId: 'key' }];
    const res = useItem(s, w.id, 0);
    expect(res.ok).toBe(true);
    expect(w.items.some((it) => it.defId === 'chest' || it.defId === 'key')).toBe(false);
    expect(w.items.some((it) => it.defId === 'gold')).toBe(true);
    expect(w.items.some((it) => it.defId === 'gems')).toBe(true);
  });

  it('dragon summon requires standing next to the cauldron and consumes it', () => {
    const s = createGame('many_coloured_land', 1, { players: 2 });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    w.mana = 80;
    w.ap = 34;
    w.spellLevels![SPELL_IDS.indexOf('gold_dragon')] = 1;
    expect(castSpell(s, w.id, 'gold_dragon').ok).toBe(false);
    const cx = (w.x + 1) % s.width;
    s.terrain[w.y * s.width + cx] = 'cauldron';
    expect(castSpell(s, w.id, 'gold_dragon').ok).toBe(true);
    expect(s.terrain[w.y * s.width + cx]).toBe('floor');
  });
});

describe('map editor', () => {
  it('creates, edits, validates and serialises 36×36 maps', () => {
    let rows = createEmptyMap('g');
    expect(validateMapRows(rows).ok).toBe(true);
    const edited = setCell(rows, 5, 7, '#');
    expect(edited[7][5]).toBe('#');
    expect(rows[7][5]).toBe('g');
    const text = mapToText(edited);
    const back = textToMap(text);
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.rows[7][5]).toBe('#');
    expect(setCell(rows, 0, 0, 'Z')[0][0]).toBe('g');
    const bad = [...rows];
    bad[0] = 'short';
    expect(validateMapRows(bad).ok).toBe(false);
    expect(EDITOR_BRUSHES.length).toBe(16);
  });

  it('builds a playable custom scenario with reachable starts and portals', () => {
    const rows = createEmptyMap('g');
    const sc = scenarioFromRows(rows, 'Тест');
    expect(sc.width).toBe(36);
    expect(sc.startPositions.length).toBe(4);
    expect(sc.portals.length).toBe(4);
    const s = createGame('custom', 3, { players: 1, customScenario: sc });
    expect(s.scenarioId).toBe('custom');
    expect(s.customScenario?.name).toBe('Тест');
    expect(s.units.some((u) => u.kind === 'wizard')).toBe(true);
    // Portal appears using the custom scenario timing.
    endTurn(s);
    expect(s.turn).toBeGreaterThanOrEqual(1);
  });
});

describe('replays', () => {
  it('reproduces the same state from seed and action list', () => {
    const a = createGame('many_coloured_land', 77, { players: 2 });
    const rec = createRecorder();
    const w = a.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    const r = recordAndApply(a, rec, { type: 'move', unitId: w.id, x: 9, y: 10 });
    expect(r.ok).toBe(true);
    recordAndApply(a, rec, { type: 'cast', unitId: w.id, spellId: 'goblin' });
    recordAndApply(a, rec, { type: 'endTurn' });
    const replay = rec.toReplay('many_coloured_land', 77, 2);
    const b = runReplay(replay);
    expect(b.turn).toBe(a.turn);
    expect(stateFingerprint(b)).toBe(stateFingerprint(a));
    expect(replay.actions.length).toBe(3);
  });

  it('constructs replays deterministically', () => {
    const replay = createReplay('slayers_dungeon', 9, 1, [{ type: 'endTurn' }]);
    const s1 = runReplay(replay);
    const s2 = runReplay(replay);
    expect(stateFingerprint(s1)).toBe(stateFingerprint(s2));
  });
});

describe('smarter AI', () => {
  it('uses a healing potion when badly wounded', () => {
    const s = createGame('many_coloured_land', 3, { players: 1 });
    // End player's turn so the AI wizard acts.
    endTurn(s);
    const ai = s.units.find((u) => u.kind === 'wizard' && u.owner === 2)!;
    ai.con = Math.floor(ai.maxCon / 4);
    ai.wounds = 1;
    ai.items = [{ defId: 'potion', potionType: 7, strength: 2 }];
    ai.ap = 34;
    aiTakeTurn(s);
    // The AI turn ends and returns control to player 1; the potion was used.
    expect(s.currentPlayer).toBe(1);
    expect(ai.items.some((it) => it.potionType === 7)).toBe(false);
  });

  it('does not end its move on a burning cell', () => {
    const s = createGame('many_coloured_land', 21, { players: 1 });
    startPlayerTurn(s, 2);
    const ai = s.units.find((u) => u.kind === 'wizard' && u.owner === 2)!;
    // Burn every tile around the AI except its own cell.
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dy === 0) continue;
        const x = (ai.x + dx + s.width) % s.width;
        const y = (ai.y + dy + s.height) % s.height;
        s.fires.push({ x, y, owner: 1, level: 1 });
      }
    }
    aiTakeTurn(s);
    expect(s.fires.some((f) => f.x === ai.x && f.y === ai.y)).toBe(false);
  });
});


describe('neutral creatures', () => {
  function withNeutral(seed = 5): { s: GameState; neutral: Unit; wizard: Unit } {
    const s = createGame('many_coloured_land', seed, { players: 2 });
    // Remove scenario neutrals and place one goblin far from the wizards.
    s.units = s.units.filter((u) => u.owner !== 0);
    clear(s, 14, 2, 26, 12);
    const neutral = spawn(s, 'goblin', 0, 22, 8);
    const wizard = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    wizard.x = 20;
    wizard.y = 8;
    return { s, neutral, wizard };
  }

  it('stays passive when nobody is in its field of vision', () => {
    const { s, neutral } = withNeutral();
    // Move the wizard out of sight (neutral vision is 19, D for (2,14) is 34).
    const wizard = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    wizard.x = 2;
    wizard.y = 20;
    const before = { x: neutral.x, y: neutral.y, con: wizard.con };
    neutralTakeTurn(s);
    expect({ x: neutral.x, y: neutral.y }).toEqual({ x: before.x, y: before.y });
    expect(wizard.con).toBe(before.con);
  });

  it('moves toward and attacks a player unit that enters its sight', () => {
    const { s, neutral, wizard } = withNeutral();
    // Wizard already 2 cells away (D=4, visible, not adjacent).
    const start = { x: neutral.x, y: neutral.y };
    neutralTakeTurn(s);
    const d = Math.min(Math.abs(neutral.x - wizard.x), 36 - Math.abs(neutral.x - wizard.x)) +
      Math.min(Math.abs(neutral.y - wizard.y), 36 - Math.abs(neutral.y - wizard.y));
    expect(d).toBeLessThan(2);
    expect(wizard.con < wizard.maxCon || !wizard.alive || start.x !== neutral.x || start.y !== neutral.y).toBe(true);
  });

  it('attacks an opponent wizard as well as the player', () => {
    const { s, neutral } = withNeutral();
    const ai = s.units.find((u) => u.kind === 'wizard' && u.owner === 2)!;
    // Move the player wizard away and put the AI wizard next to the neutral.
    const player = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    player.x = 2;
    player.y = 20;
    ai.x = neutral.x + 1;
    ai.y = neutral.y;
    const before = ai.con;
    neutralTakeTurn(s);
    expect(ai.con < before || !ai.alive).toBe(true);
  });

  it('runs at the end of the round during endTurn', () => {
    const { s, wizard } = withNeutral();
    const ai = s.units.find((u) => u.kind === 'wizard' && u.owner === 2)!;
    ai.x = 2;
    ai.y = 20;
    wizard.x = 21;
    wizard.y = 8;
    const before = wizard.con;
    // Single-player-like two-player game: end both turns to finish the round.
    endTurn(s);
    endTurn(s);
    expect(wizard.con < before || !wizard.alive).toBe(true);
  });
});


describe('stat breakdown from items', () => {
  it('shows weapon and shield bonuses separately from the base stat', () => {
    const s = createGame('many_coloured_land', 1, { players: 2 });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    w.items = [{ defId: 'sword' }, { defId: 'shield' }, { defId: 'magic_shield' }];
    w.itemInUse = 0;
    const c = combatParts(w);
    expect(c.base).toBe(5);
    expect(c.item).toBe(10);
    expect(c.itemName).toBe('Меч');
    expect(c.total).toBe(15);
    expect(c.effective).toBe(15);
    const d = defenceParts(w);
    expect(d.base).toBe(5);
    expect(d.item).toBe(26); // best shield in the inventory
    expect(d.itemName).toBe('Магический щит');
    expect(d.effective).toBe(31);
    // Wounds divide the total, and the breakdown reflects it.
    w.con = Math.floor(w.maxCon / 3);
    const wounded = combatParts(w);
    expect(wounded.conRatio).toBeGreaterThan(1);
    expect(wounded.effective).toBe(Math.max(1, Math.floor(wounded.total / wounded.conRatio)));
  });

  it('counts treasure value of carried gems and gold', () => {
    expect(treasureValue([{ defId: 'gems' }, { defId: 'gold' }, { defId: 'sword' }])).toBe(28);
    expect(treasureValue([])).toBe(0);
  });
});


describe('cauldron alchemy', () => {
  function onCauldron(): { s: GameState; w: Unit } {
    const s = createGame('many_coloured_land', 3, { players: 2 });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    // Cauldron is placed next to the wizard: the tile itself stays impassable.
    s.terrain[w.y * s.width + ((w.x + 1) % s.width)] = 'cauldron';
    w.ap = 34;
    w.mana = 10;
    w.spellLevels![SPELL_IDS.indexOf('healing_potion')] = 2;
    w.items = [{ defId: 'gold' }, { defId: 'gems' }, { defId: 'sword' }];
    w.itemInUse = 2;
    return { s, w };
  }

  it('only allows the cauldron menu while standing next to a cauldron', () => {
    const s = createGame('many_coloured_land', 3, { players: 2 });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    expect(isNearCauldron(s, w)).toBe(false);
    expect(canUseCauldron(s, w.id)).toBe(false);
    expect(brewPotion(s, w.id, 'healing_potion').ok).toBe(false);
    expect(transmuteItem(s, w.id, 0).ok).toBe(false);
    // The cauldron tile cannot be entered.
    s.terrain[w.y * s.width + ((w.x + 1) % s.width)] = 'cauldron';
    expect(moveUnit(s, w.id, (w.x + 1) % s.width, w.y).ok).toBe(false);
    expect(isNearCauldron(s, w)).toBe(true);
    expect(canUseCauldron(s, w.id)).toBe(true);
  });

  it('brews a potion from a known recipe at the cauldron', () => {
    const { s, w } = onCauldron();
    const res = brewPotion(s, w.id, 'healing_potion');
    expect(res.ok).toBe(true);
    expect(w.items.some((it) => it.defId === 'potion' && it.potionType === 7)).toBe(true);
    expect(w.spellLevels![SPELL_IDS.indexOf('healing_potion')]).toBe(1);
    expect(w.ap).toBe(26);
    // A non-potion spell is rejected by the cauldron menu.
    expect(brewPotion(s, w.id, 'magic_bolt').ok).toBe(false);
  });

  it('transmutes treasure into mana and respects AP, full mana and item types', () => {
    const { s, w } = onCauldron();
    const goldIndex = w.items.findIndex((it) => it.defId === 'gold');
    expect(alchemyManaFor('gold')).toBe(15);
    const res = transmuteItem(s, w.id, goldIndex);
    expect(res.ok).toBe(true);
    expect(w.mana).toBe(25);
    expect(w.ap).toBe(30);
    expect(w.items.some((it) => it.defId === 'gold')).toBe(false);
    // The weapon cannot be melted.
    expect(transmuteItem(s, w.id, w.items.findIndex((it) => it.defId === 'sword')).ok).toBe(false);
    // Mana is capped by maxMana.
    w.mana = w.maxMana! - 5;
    expect(transmuteItem(s, w.id, w.items.findIndex((it) => it.defId === 'gems')).ok).toBe(true);
    expect(w.mana).toBe(w.maxMana);
    // Full mana rejects further transmutations.
    w.items.push({ defId: 'ring' });
    expect(transmuteItem(s, w.id, w.items.length - 1).ok).toBe(false);
  });
});


describe('fog of war memory', () => {
  it('reveals the map once and never hides explored tiles again', () => {
    const s = createGame('many_coloured_land', 5, { players: 2 });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    const start = w.y * s.width + w.x;
    const before = exploredTiles(s, 1);
    expect(before.has(start)).toBe(true);
    // Walk far east beyond vision range (clear a corridor first).
    for (let x = w.x; x < w.x + 16; x++) {
      for (let y = w.y - 2; y <= w.y + 2; y++) {
        const wx = (x + s.width) % s.width;
        const wy = (y + s.height) % s.height;
        s.terrain[wy * s.width + wx] = 'grass';
      }
    }
    for (let step = 0; step < 13; step++) {
      w.ap = 34;
      expect(moveUnit(s, w.id, (w.x + 1) % s.width, w.y).ok).toBe(true);
    }
    const live = visibleTiles(s, 1);
    const explored = exploredTiles(s, 1);
    // The starting tile is no longer in live sight but stays on the explored map.
    expect(live.has(start)).toBe(false);
    expect(explored.has(start)).toBe(true);
    // Revealed area only grows.
    for (const idx of before) expect(explored.has(idx)).toBe(true);
    expect(explored.size).toBeGreaterThan(before.size);
  });

  it('keeps enemy units hidden outside live sight even on explored tiles', () => {
    const s = createGame('many_coloured_land', 5, { players: 2 });
    s.units = s.units.filter((u) => u.owner !== 0);
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    const enemy = s.units.find((u) => u.kind === 'wizard' && u.owner === 2)!;
    enemy.x = (w.x + 2) % s.width;
    enemy.y = w.y;
    markExplored(s, 1);
    expect(exploredTiles(s, 1).has(enemy.y * s.width + enemy.x)).toBe(true);
    // Enemy adjacent to the wizard is visible.
    expect(visibleUnits(s, 1).some((u) => u.id === enemy.id)).toBe(true);
    // Move the enemy far away on an already explored tile: map stays revealed,
    // but the enemy itself disappears from live visibility.
    const far = { x: (w.x + 10) % s.width, y: w.y };
    s.explored[1] = [...new Set([...(s.explored[1] ?? []), far.y * s.width + far.x])];
    enemy.x = far.x;
    enemy.y = far.y;
    expect(exploredTiles(s, 1).has(far.y * s.width + far.x)).toBe(true);
    expect(visibleTiles(s, 1).has(far.y * s.width + far.x)).toBe(false);
    expect(visibleUnits(s, 1).some((u) => u.id === enemy.id)).toBe(false);
  });

  it('serialises explored map memory in saves', () => {
    const s = createGame('many_coloured_land', 5, { players: 1 });
    const before = exploredTiles(s, 1);
    const text = JSON.stringify({ version: 1, savedAt: 1, state: s });
    const res = parseSave(text);
    expect(res.ok).toBe(true);
    if (res.ok) {
      const after = exploredTiles(res.save.state, 1);
      for (const idx of before) expect(after.has(idx)).toBe(true);
    }
  });
});
