import { describe, expect, it } from 'vitest';
import { createGame, endTurn, moveUnit, mountUnit, dismountUnit, useItem, castSpell, aiTakeTurn, startPlayerTurn, neutralTakeTurn, brewPotion, transmuteItem, canUseCauldron, isNearCauldron, pickUp, checkVictory, chooseDialogue, activeDialogue, subdue, isStunned, SUBDUE_TURNS, inspectMission, updateStealth } from '../src/core/state';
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
import { MISSIONS, validateMissions, getMission, getBriefing, MISSION_BRIEFINGS } from '../src/core/missions';
import { DIALOGUES, validateDialogues } from '../src/core/dialogues';
import { createStory, recordStoryMission, determineEnding, serializeStory, parseStory, parseStoryFile } from '../src/core/story';
import { UNIT_MODELS, ITEM_MODELS } from '../src/render/models';
import { TERRAIN, TERRAIN_CHARS } from '../src/core/terrain';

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


describe('story campaign content', () => {
  it('defines the campaign creatures and maps them to models', () => {
    const ids = [
      'wolf', 'orc', 'orc_chief', 'goblin_shaman', 'skeleton', 'skeleton_mage', 'wraith',
      'knight', 'dark_knight', 'mercenary', 'cultist', 'chaos_priest', 'monk', 'spy',
      'astrologer', 'elemental', 'golem', 'construct', 'ancient_worm', 'avatar',
      'king_laran', 'civilian',
    ];
    for (const id of ids) {
      expect(CREATURES[id], `creature ${id}`).toBeDefined();
      expect(UNIT_MODELS[id], `model for ${id}`).toBeDefined();
    }
    for (const id of ['book', 'scroll', 'crown', 'crystal']) {
      expect(UNIT_MODELS[id] || ITEM_MODELS[id], `item model ${id}`).toBeDefined();
    }
  });
});


describe('story missions framework', () => {
  it('validates all 20 mission maps, spawns and items', () => {
    expect(MISSIONS.length).toBe(20);
    expect(validateMissions()).toEqual([]);
  });

  it('every mission door opens onto passable cells (no door into a wall or water)', () => {
    const passable = (rows: string[], x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= 36 || y >= 36) return false;
      const id = TERRAIN_CHARS[rows[y][x]];
      return !!id && TERRAIN[id].moveCost < 255 && id !== 'water';
    };
    for (const m of MISSIONS) {
      const rows = m.terrain;
      for (let y = 0; y < 36; y++) {
        for (let x = 0; x < 36; x++) {
          if (rows[y][x] !== 'd') continue;
          const vertical = passable(rows, x, y - 1) && passable(rows, x, y + 1);
          const horizontal = passable(rows, x - 1, y) && passable(rows, x + 1, y);
          expect(vertical || horizontal, `${m.id}: door (${x},${y}) opens into a wall`).toBe(true);
        }
      }
    }
  });

  it('every mission spawn, item and portal is reachable on foot without crossing water', () => {
    const passable = (rows: string[], x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= 36 || y >= 36) return false;
      const id = TERRAIN_CHARS[rows[y][x]];
      return !!id && TERRAIN[id].moveCost < 255 && id !== 'water';
    };
    for (const m of MISSIONS) {
      const rows = m.terrain;
      const seen = new Set<string>([`${m.start.x},${m.start.y}`]);
      const queue: [number, number][] = [[m.start.x, m.start.y]];
      while (queue.length) {
        const [x, y] = queue.shift()!;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            const key = `${nx},${ny}`;
            if (seen.has(key) || !passable(rows, nx, ny)) continue;
            // Units cannot squeeze diagonally between two walls/obstacles.
            if (dx !== 0 && dy !== 0 && (!passable(rows, x + dx, y) || !passable(rows, x, y + dy))) continue;
            seen.add(key);
            queue.push([nx, ny]);
          }
        }
      }
      for (const sp of m.spawns) {
        expect(seen.has(`${sp.x},${sp.y}`), `${m.id}: spawn ${sp.defId} (${sp.x},${sp.y})`).toBe(true);
      }
      for (const it of m.items) {
        expect(seen.has(`${it.x},${it.y}`), `${m.id}: item ${it.defId} (${it.x},${it.y})`).toBe(true);
      }
      for (const portal of m.portals) {
        expect(seen.has(`${portal.x},${portal.y}`), `${m.id}: portal (${portal.x},${portal.y})`).toBe(true);
      }
    }
  });

  it('builds a mission game with enemies, items and mission state', () => {
    const m = getMission('m01_first_errand');
    const s = createGame(m.id, 5, { players: 1, missionId: m.id });
    expect(s.scenarioId).toBe(m.id);
    expect(s.mission?.missionId).toBe(m.id);
    expect(s.mission?.status).toBe('playing');
    expect(s.players.length).toBe(2);
    expect(s.players[1].isAI).toBe(true);
    expect(s.units.filter((u) => u.owner === 2 && u.alive).length).toBe(m.spawns.length);
    expect(s.units.some((u) => u.tag === 'boss')).toBe(true);
    expect(s.droppedItems.some((it) => it.defId === 'book')).toBe(true);
  });

  it('wins when all required objectives are complete', () => {
    const s = createGame('m01_first_errand', 5, { players: 1, missionId: 'm01_first_errand' });
    // Briefing is shown before the mission; no modal dialogue opens at start.
    expect(activeDialogue(s)).toBeNull();
    for (const u of s.units) if (u.owner === 2) u.alive = false;
    // Collect the optional book so no bonus countdown is started.
    s.mission!.collected.push('book');
    checkVictory(s);
    expect(s.phase).toBe('gameOver');
    expect(s.winner).toBe(1);
    expect(s.mission?.status).toBe('won');
  });

  it('collects mission items on pickup', () => {
    const s = createGame('m03_hill_vault', 5, { players: 1, missionId: 'm03_hill_vault' });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    w.x = 17;
    w.y = 12;
    w.ap = 34;
    const res = pickUp(s, w.id);
    expect(res.ok).toBe(true);
    expect(s.mission?.collected).toContain('crown');
    // The main goal is done, but the optional books can still be found:
    // a 5-turn bonus countdown starts instead of ending right away.
    expect(s.mission?.status).toBe('playing');
    expect(s.mission?.bonusTurnsLeft).toBe(5);
    // Collecting the remaining books finishes the bonus and ends the mission.
    for (const [x, y] of [[14, 14], [22, 14], [20, 22]] as const) {
      w.x = x;
      w.y = y;
      w.ap = 34;
      expect(pickUp(s, w.id).ok).toBe(true);
    }
    expect(s.mission?.status).toBe('won');
    expect(s.phase).toBe('gameOver');
  });

  it('m03: entrance door opens into the vault chamber and the relic is reachable from the start', () => {
    const m = getMission('m03_hill_vault');
    const rows = m.terrain;
    const passable = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= 36 || y >= 36) return false;
      const id = TERRAIN_CHARS[rows[y][x]];
      return !!id && TERRAIN[id].moveCost < 255;
    };
    // The front door must have a walkable cell on the inside (north) side.
    expect(rows[24][15]).toBe('d');
    expect(passable(15, 23)).toBe(true);
    expect(rows[25][15]).toBe('g');
    // The doors between the two chambers open into floors on both sides.
    for (const y of [15, 16]) {
      expect(rows[y][18]).toBe('d');
      expect(passable(17, y)).toBe(true);
      expect(passable(19, y)).toBe(true);
    }
    // BFS from the start: the relic cell and every book cell are reachable.
    const seen = new Set<string>();
    const queue: [number, number][] = [[m.start.x, m.start.y]];
    seen.add(`${m.start.x},${m.start.y}`);
    while (queue.length) {
      const [x, y] = queue.shift()!;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          const key = `${nx},${ny}`;
          if (seen.has(key) || !passable(nx, ny)) continue;
          // Do not squeeze diagonally between two walls.
          if (dx !== 0 && dy !== 0 && (!passable(x + dx, y) || !passable(x, y + dy))) continue;
          seen.add(key);
          queue.push([nx, ny]);
        }
      }
    }
    for (const it of m.items) {
      expect(seen.has(`${it.x},${it.y}`), `item ${it.defId} at ${it.x},${it.y}`).toBe(true);
    }
  });

  it('gives 5 turns for the optional find objective after the main goal and then ends the mission', () => {
    const s = createGame('m03_hill_vault', 5, { players: 1, missionId: 'm03_hill_vault' });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    w.x = 17;
    w.y = 12;
    w.ap = 34;
    expect(pickUp(s, w.id).ok).toBe(true);
    expect(s.mission?.bonusTurnsLeft).toBe(5);
    for (let i = 0; i < 5; i++) {
      expect(s.phase).toBe('playing');
      endTurn(s);
      if (s.phase === 'playing') endTurn(s);
    }
    expect(s.mission?.status).toBe('won');
    expect(s.phase).toBe('gameOver');
    expect(s.mission?.collected).toContain('crown');
  });

  it('loses the mission when the wizard dies', () => {
    const s = createGame('m01_first_errand', 5, { players: 1, missionId: 'm01_first_errand' });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    w.alive = false;
    checkVictory(s);
    expect(s.phase).toBe('gameOver');
    expect(s.mission?.status).toBe('lost');
  });

  it('fails a no_kill mission when a protected monk dies', () => {
    const s = createGame('m07_monastery', 5, { players: 1, missionId: 'm07_monastery' });
    const monk = s.units.find((u) => u.tag === 'monk')!;
    monk.alive = false;
    s.mission!.killedTags.push('monk');
    checkVictory(s);
    expect(s.phase).toBe('gameOver');
    expect(s.mission?.status).toBe('lost');
  });

  it('advances story progress, awards XP and picks an ending', () => {
    const story = createStory();
    const m = getMission('m01_first_errand');
    const s = createGame(m.id, 5, { players: 1, missionId: m.id });
    while (activeDialogue(s)) chooseDialogue(s, 0);
    for (const u of s.units) if (u.owner === 2) u.alive = false;
    s.mission!.collected.push('book');
    checkVictory(s);
    const res = recordStoryMission(story, s);
    expect(res.won).toBe(true);
    expect(res.nextMissionId).toBe('m02_lost_convoy');
    expect(story.completed).toEqual(['m01_first_errand']);
    expect(story.flags).toContain('m01_book');
    expect(story.design.budget).toBeGreaterThan(600);
    const round = parseStory(serializeStory(story));
    expect(round.ok).toBe(true);
    if (round.ok) expect(round.story.completed).toEqual(['m01_first_errand']);
    expect(determineEnding(['m15_library', 'm07_mercy', 'm12_astrologer', 'm14_rebellion', 'm16_allies'])).toBe('banishment');
    expect(determineEnding(['m15_library', 'm06_grave'])).toBe('sacrifice');
    expect(determineEnding(['m20_final'])).toBe('new_lord');
    expect(determineEnding([])).toBe('ashes');
  });
});


describe('story dialogues and boss phases', () => {
  it('validates dialogue definitions', () => {
    expect(DIALOGUES.length).toBeGreaterThan(10);
    expect(validateDialogues()).toEqual([]);
  });

  it('does not open a modal dialogue at mission start (briefing replaces it)', () => {
    const s = createGame('m01_first_errand', 5, { players: 1, missionId: 'm01_first_errand' });
    expect(activeDialogue(s)).toBeNull();
    // No dialogue is queued at start in every mission.
    for (const m of MISSIONS) {
      const st = createGame(m.id, 5, { players: 1, missionId: m.id });
      expect(activeDialogue(st), `mission ${m.id}`).toBeNull();
    }
    // Choosing without an active dialogue fails.
    expect(chooseDialogue(s, 0).ok).toBe(false);
  });

  it('triggers a cell dialogue when the wizard steps onto it', () => {
    const s = createGame('m06_lost_mage', 5, { players: 1, missionId: 'm06_lost_mage' });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    s.terrain[17 * s.width + 17] = 'grass';
    s.terrain[17 * s.width + 18] = 'grass';
    w.x = 17;
    w.y = 17;
    w.ap = 34;
    expect(moveUnit(s, w.id, 18, 17).ok).toBe(true);
    const d = activeDialogue(s);
    expect(d?.id).toBe('d06_diary');
    chooseDialogue(s, 0);
    expect(s.mission?.flags).toContain('m06_rite');
    // Trigger fires only once.
    w.x = 17;
    w.y = 17;
    w.ap = 34;
    moveUnit(s, w.id, 18, 17);
    expect(activeDialogue(s)).toBeNull();
  });

  it('triggers a kill dialogue and the boss second phase in the final mission', () => {
    const s = createGame('m20_chaos_lord', 5, { players: 1, missionId: 'm20_chaos_lord' });
    while (activeDialogue(s)) chooseDialogue(s, 0);
    const boss = s.units.find((u) => u.tag === 'boss')!;
    const avatarsBefore = s.units.filter((u) => u.defId === 'avatar').length;
    boss.con = Math.floor(boss.maxCon / 2);
    checkVictory(s);
    expect(s.mission?.flags).toContain('boss_phase2');
    expect(boss.con).toBe(boss.maxCon);
    expect(s.units.filter((u) => u.defId === 'avatar' && u.alive).length).toBeGreaterThan(avatarsBefore);
  });

  it('uses the final dialogue choice to pick the ending', () => {
    // Ending flags from the final dialogue override the passive ending heuristics.
    const story = createStory();
    // Pretend the previous 19 missions are already done.
    story.completed = MISSIONS.filter((m) => m.id !== 'm20_chaos_lord').map((m) => m.id);
    const s = createGame('m20_chaos_lord', 5, { players: 1, missionId: 'm20_chaos_lord' });
    while (activeDialogue(s)) chooseDialogue(s, 0);
    for (const u of s.units) if (u.owner !== 1) u.alive = false;
    s.mission!.flags.push('ending_new_lord');
    s.mission!.dialogueQueue = [];
    checkVictory(s);
    expect(s.phase).toBe('gameOver');
    const res = recordStoryMission(story, s);
    expect(res.ending).toBe('new_lord');
  });
});


describe('mission saves', () => {
  it('round-trips a mission game through parseSave', () => {
    const m = getMission('m01_first_errand');
    const s = createGame(m.id, 5, { players: 1, missionId: m.id });
    while (activeDialogue(s)) chooseDialogue(s, 0);
    const text = JSON.stringify({ version: 1, savedAt: 1, viewMode: 'iso', state: s });
    const res = parseSave(text);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const loaded = res.save.state;
    expect(loaded.mission?.missionId).toBe(m.id);
    expect(loaded.mission?.flags).toEqual(s.mission?.flags);
    expect(loaded.units.length).toBe(s.units.length);
  });

  it('rejects a mission save with corrupted mission data', () => {
    const m = getMission('m01_first_errand');
    const s = createGame(m.id, 5, { players: 1, missionId: m.id });
    const payload = JSON.parse(JSON.stringify({ version: 1, savedAt: 1, state: s }));
    payload.state.mission.status = 'frozen';
    expect(parseSave(JSON.stringify(payload)).ok).toBe(false);
    payload.state.mission.status = 'playing';
    payload.state.mission.flags = 'nope';
    expect(parseSave(JSON.stringify(payload)).ok).toBe(false);
    payload.state.mission.flags = [];
    delete payload.state.mission;
    expect(parseSave(JSON.stringify(payload)).ok).toBe(false);
  });
});


describe('non-lethal subdue', () => {
  it('knocks out an adjacent enemy without damage, death or victory points', () => {
    const s = createGame('many_coloured_land', 1, { players: 2 });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    const enemy = spawn(s, 'goblin', 2, (w.x + 1) % s.width, w.y);
    w.ap = 34;
    w.stamina = 34;
    const enemyCon = enemy.con;
    const res = subdue(s, w.id, enemy.id);
    expect(res.ok).toBe(true);
    expect(isStunned(enemy)).toBe(true);
    expect(enemy.stunTurns).toBe(SUBDUE_TURNS);
    expect(enemy.con).toBe(enemyCon);
    expect(enemy.alive).toBe(true);
    expect(w.ap).toBe(26);
    expect(w.stamina).toBe(26);
    // A stunned enemy cannot move or attack.
    const move = moveUnit(s, enemy.id, (enemy.x + 1) % s.width, enemy.y);
    expect(move.ok).toBe(false);
    // A second subdue on an already stunned target is rejected.
    expect(subdue(s, w.id, enemy.id).ok).toBe(false);
  });

  it('skips the turn of a stunned unit and wakes it after the stun runs out', () => {
    const s = createGame('many_coloured_land', 1, { players: 2, ai: false });
    const ai = spawn(s, 'goblin', 2, 20, 8);
    s.units = s.units.filter((u) => u.owner !== 0);
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    w.x = 10;
    w.y = 10;
    ai.stunTurns = 2;
    startPlayerTurn(s, 2);
    expect(ai.ap).toBe(0);
    expect(ai.stunTurns).toBe(1);
    startPlayerTurn(s, 2);
    expect(ai.stunTurns).toBe(0);
    expect(ai.ap).toBeGreaterThan(0);
    expect(isStunned(ai)).toBe(false);
  });

  it('does not fail a no_kill mission when a monk is subdued instead of killed', () => {
    const s = createGame('m07_monastery', 5, { players: 1, missionId: 'm07_monastery' });
    while (activeDialogue(s)) chooseDialogue(s, 0);
    const monk = s.units.find((u) => u.tag === 'monk')!;
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    w.ap = 34;
    w.stamina = 34;
    // Stand next to the monk.
    w.x = (monk.x + 1) % s.width;
    w.y = monk.y;
    const res = subdue(s, w.id, monk.id);
    expect(res.ok).toBe(true);
    expect(s.phase).toBe('playing');
    expect(s.mission?.killedTags).not.toContain('monk');
  });
});


describe('story export and survive objective', () => {
  it('parses exported story files and rejects party saves', () => {
    const story = createStory();
    story.completed = ['m01_first_errand'];
    story.flags = ['m01_book'];
    const exported = JSON.stringify({ kind: 'loc-story', story });
    const parsed = parseStoryFile(exported);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.story.completed).toEqual(['m01_first_errand']);
      expect(parsed.story.flags).toEqual(['m01_book']);
    }
    // Bare StoryState JSON is accepted too.
    expect(parseStoryFile(serializeStory(story)).ok).toBe(true);
    // A party save file is not a story file.
    const saveLike = JSON.stringify({ version: 1, savedAt: 1, state: {} });
    expect(parseStoryFile(saveLike).ok).toBe(false);
    expect(parseStoryFile('nope').ok).toBe(false);
  });

  it('completes the optional survive objective after the required turns', () => {
    const s = createGame('m11_border_village', 5, { players: 1, missionId: 'm11_border_village' });
    while (activeDialogue(s)) chooseDialogue(s, 0);
    s.turn = 9;
    const progress = inspectMission(s);
    const survive = progress?.objectives.find((o) => o.desc.includes('Продержаться'));
    expect(survive?.done).toBe(true);
    expect(survive?.optional).toBe(true);
  });
});


describe('stealth alert', () => {
  it('raises the alert when a guard sees the wizard and fails at the limit', () => {
    const s = createGame('m15_forbidden_library', 5, { players: 1, missionId: 'm15_forbidden_library' });
    while (activeDialogue(s)) chooseDialogue(s, 0);
    expect(s.mission?.alert).toBe(0);
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    const guard = s.units.find((u) => u.alive && u.tag === 'monk')!;
    // Put the wizard right in front of the guard.
    guard.x = 18;
    guard.y = 15;
    w.x = 18;
    w.y = 17;
    s.terrain[17 * 36 + 18] = 'floor';
    s.terrain[15 * 36 + 18] = 'floor';
    w.ap = 34;
    endTurn(s);
    expect((s.mission?.alert ?? 0)).toBeGreaterThanOrEqual(1);
    // Alert keeps rising each turn while the guard sees the wizard.
    let guardLoop = 0;
    while (s.phase === 'playing' && guardLoop < 10) {
      endTurn(s);
      guardLoop++;
    }
    expect(s.phase).toBe('gameOver');
    expect(s.mission?.status).toBe('lost');
    expect(s.mission?.failReason).toContain('Тревога');
  });

  it('keeps the alert at zero when no guard sees the wizard', () => {
    const s = createGame('m15_forbidden_library', 5, { players: 1, missionId: 'm15_forbidden_library' });
    while (activeDialogue(s)) chooseDialogue(s, 0);
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    // Far corner, well beyond guard vision; clear a small pocket.
    w.x = 28;
    w.y = 27;
    s.terrain[27 * 36 + 28] = 'floor';
    s.terrain[27 * 36 + 27] = 'floor';
    updateStealth(s);
    expect(s.mission?.alert).toBe(0);
  });

  it('grants a stealth bonus flag when the mission is won with zero alert', () => {
    const s = createGame('m15_forbidden_library', 5, { players: 1, missionId: 'm15_forbidden_library' });
    while (activeDialogue(s)) chooseDialogue(s, 0);
    s.mission!.collected = ['scroll'];
    s.mission!.alert = 0;
    checkVictory(s);
    expect(s.phase).toBe('gameOver');
    expect(s.mission?.status).toBe('won');
    expect(s.mission?.flags).toContain('m15_forbidden_library_stealth');
  });
});


describe('full story campaign playthrough (simulated)', () => {
  it('can complete all 20 missions in order and reach the finale', () => {
    const story = createStory(presetDesign());
    let guard = 0;
    while (story.completed.length < MISSIONS.length && guard < 30) {
      guard++;
      const m = MISSIONS[story.missionIndex];
      const s = createGame(m.id, 100 + m.order, { players: 1, missionId: m.id, design: story.design });
      // Answer every dialogue that popped up (start/cell).
      while (activeDialogue(s)) chooseDialogue(s, 0);
      // Satisfy required objectives directly to simulate a perfect run.
      for (const obj of m.objectives) {
        if (obj.type === 'collect') for (const id of obj.items ?? []) s.mission!.collected.push(id);
        if (obj.type === 'eliminate' || obj.type === 'boss') {
          for (const u of s.units) {
            if (u.owner !== 1 && u.owner !== 0) u.alive = false;
          }
        }
        if (obj.type === 'reach') {
          const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
          w.x = obj.x ?? w.x;
          w.y = obj.y ?? w.y;
        }
        if (obj.type === 'survive') s.turn = Math.max(s.turn, obj.turns ?? 1);
        if (obj.type === 'escape') s.players[0].exited = true;
      }
      // Keep the turn counter inside the mission limit when there is one.
      if (m.turnLimit !== undefined) s.turn = Math.min(s.turn, m.turnLimit);
      // Clear any dialogue triggered by kills before the final check.
      while (activeDialogue(s)) chooseDialogue(s, 0);
      checkVictory(s);
      expect(s.mission?.status, `mission ${m.order}`).toBe('won');
      const res = recordStoryMission(story, s);
      expect(res.won, `mission ${m.order} recorded`).toBe(true);
    }
    expect(story.completed.length).toBe(20);
    expect(story.ending).toBeDefined();
    expect(story.design.budget).toBeGreaterThan(600);
  });
});


describe('mission briefings', () => {
  it('provides a king briefing for every mission', () => {
    expect(validateMissions()).toEqual([]);
    for (const m of MISSIONS) {
      expect(MISSION_BRIEFINGS[m.id], `briefing ${m.id}`).toBeDefined();
      const b = getBriefing(m.id);
      expect(b.from.trim().length).toBeGreaterThan(2);
      expect(b.text.trim().length).toBeGreaterThan(20);
    }
    expect(getBriefing('m01_first_errand').from).toBe('Король Ларан');
    expect(getBriefing('unknown_mission').from).toBe('Сводка');
  });
});
