import { CREATURES, hasFlag } from './creatures';
import type { DesignState } from './designer';
import {
  applyDamage,
  effectiveCombat,
  meleeAttack,
  attackWithValue,
  rangedAttackValue,
  isUndead,
  smashTerrain,
} from './combat';
import { ITEMS } from './items';
import { ALCHEMY_AP, alchemyManaFor } from './alchemy';
import { distance, inBounds, parseMap } from './map';
import { createRng, type Rng } from './rng';
import { getScenario } from './scenarios';
import { SPELLS, SPELL_IDS, spellRange } from './spells';
import { TERRAIN, TERRAIN_TO_CHAR } from './terrain';
import type { CreatureDef, FireField, GameEvent, GameState, MissionState, Player, ScenarioDef, Unit } from './types';
import { getMission, missionScenario, type MissionDef } from './missions';
import { dialoguesForMission, getDialogue } from './dialogues';
import { canSeeUnit, cellOf, hasLineOfSight, markExplored, spellLineOfSight, unitAt } from './visibility';

export interface ActionResult {
  ok: boolean;
  message?: string;
}

function ok(message?: string): ActionResult {
  return { ok: true, message };
}
function fail(message: string): ActionResult {
  return { ok: false, message };
}

function log(state: GameState, text: string, kind: 'info' | 'combat' | 'spell' | 'system' | 'turn' = 'info') {
  state.log.push({ turn: state.turn, text, kind });
  if (state.log.length > 300) state.log.splice(0, state.log.length - 300);
}

/** Push a view-layer event; the view consumes and clears them. */
export function emit(state: GameState, event: GameEvent): void {
  state.events.push(event);
  if (state.events.length > 200) state.events.splice(0, state.events.length - 200);
}

export function getRng(state: GameState): Rng {
  state.rngCounter += 1;
  return createRng((state.seed ^ (state.rngCounter * 0x9e3779b1)) >>> 0);
}

function rollDice(state: GameState, n: number): number {
  return getRng(state).int(n);
}

export function findUnit(state: GameState, id: number): Unit | undefined {
  return state.units.find((u) => u.id === id);
}

/** A unit knocked out by a non-lethal attack skips its turns until it wakes. */
export function isStunned(unit: Unit): boolean {
  return (unit.stunTurns ?? 0) > 0;
}

export function playerOf(state: GameState, id: number): Player | undefined {
  return state.players.find((p) => p.id === id);
}

function makeWizard(
  id: number,
  playerId: number,
  name: string,
  x: number,
  y: number,
  overrides: Partial<Unit> = {},
): Unit {
  const u: Unit = {
    id,
    kind: 'wizard',
    defId: 'wizard',
    name,
    owner: playerId,
    x,
    y,
    apGround: 34,
    apFly: 0,
    stamina: 34,
    maxStamina: 34,
    con: 34,
    maxCon: 34,
    combat: 5,
    defence: 5,
    mr: 70,
    carry: 36,
    potionFactor: 2,
    vp: 10,
    flags: ['ride', 'weapons', 'use'],
    flying: false,
    ap: 0,
    wounds: 0,
    potionType: 0,
    potionTurns: 0,
    tempCombat: 0,
    tempDefence: 0,
    alive: true,
    shieldTurns: 0,
    shieldBonus: 0,
    invisible: false,
    engaged: false,
    items: [],
    itemInUse: -1,
    mana: 80,
    maxMana: 80,
    spellLevels: new Array(45).fill(0),
    spellMax: new Array(45).fill(0),
    spent: 0,
    riding: null,
    riderId: null,
    stunTurns: 0,
    ...overrides,
  };
  if (overrides.items) {
    u.items = overrides.items;
    if (overrides.itemInUse === undefined) u.itemInUse = -1;
  }
  return u;
}

function grantedSpells(levels: Record<string, number>): { levels: number[]; max: number[] } {
  const l = new Array(45).fill(0);
  for (const [id, lvl] of Object.entries(levels)) {
    const i = SPELL_IDS.indexOf(id);
    if (i >= 0) l[i] = lvl;
  }
  return { levels: l, max: [...l] };
}

const PLAYER_BOOK: Record<string, number> = {
  goblin: 2,
  dwarf: 1,
  centaur: 1,
  giant_bat: 1,
  magic_bolt: 3,
  magic_shield: 2,
  magic_eye: 1,
  magic_fire: 2,
  magic_lightning: 1,
  teleport: 1,
  strength_potion: 1,
  healing_potion: 1,
  curse: 1,
};

const AI_WIZARDS: Record<string, { name: string; stats: Partial<Unit>; book: Record<string, number> }> = {
  many_coloured_land: {
    name: 'TORQUEMADA',
    stats: { mana: 120, maxMana: 120, stamina: 68, maxStamina: 68, con: 63, maxCon: 63, combat: 9, defence: 10, mr: 90, carry: 48, vp: 12 },
    book: {
      goblin: 2, troll: 1, centaur: 2, elephant: 1, bear: 1, crocodile: 1, giant_bat: 1,
      harpy: 2, vampire: 2, spectre: 1, strength_potion: 2, protection_potion: 2,
      invisibility_potion: 2, speed_potion: 2, flying_potion: 2, super_potion: 2,
      healing_potion: 2, magic_fire: 3, gooey_blob: 2, tangle_vine: 3, flood: 1,
      magic_bolt: 4, magic_lightning: 2, magic_shield: 3,
    },
  },
  slayers_dungeon: {
    name: 'ELBO SMOGG',
    stats: { mana: 140, maxMana: 140, stamina: 68, maxStamina: 68, con: 63, maxCon: 63, combat: 9, defence: 10, mr: 90, carry: 48, vp: 12 },
    book: {
      pixie: 2, dwarf: 2, goblin: 1, troll: 1, giant: 2, centaur: 2, gorilla: 1,
      crocodile: 2, giant_bat: 1, vampire: 1, spectre: 1, demon: 1,
      strength_potion: 2, protection_potion: 3, invisibility_potion: 2, speed_potion: 1,
      super_potion: 3, gooey_blob: 3, tangle_vine: 4,
      magic_bolt: 4, magic_lightning: 3, magic_shield: 4,
    },
  },
  ragarils_domain: {
    name: 'RAGARIL',
    stats: { mana: 200, maxMana: 200, stamina: 78, maxStamina: 78, con: 50, maxCon: 50, combat: 13, defence: 18, mr: 90, carry: 48, vp: 12 },
    book: {
      pixie: 2, goblin: 2, troll: 2, giant: 2, centaur: 1, gryphon: 2, zombie: 2,
      vampire: 1, spectre: 2, demon: 1, strength_potion: 3, protection_potion: 3,
      invisibility_potion: 3, speed_potion: 2, flying_potion: 3, super_potion: 3,
      healing_potion: 2, magic_bolt: 3, magic_lightning: 3, magic_attack: 1, magic_shield: 4,
    },
  },
};

function makeCreature(
  state: GameState,
  def: CreatureDef,
  owner: number,
  x: number,
  y: number,
): Unit {
  const id = state.nextUnitId++;
  const unit: Unit = {
    id,
    kind: 'creature',
    defId: def.id,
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
    stunTurns: 0,
  };
  state.units.push(unit);
  return unit;
}

/** Stash loot for a mission: grows richer with the act. */
export function cacheLootFor(mission: { act: number }): string[] {
  if (mission.act <= 1) return ['gold', 'gems'];
  if (mission.act === 2) return ['gold', 'gems', 'potion'];
  if (mission.act === 3) return ['gold', 'gems', 'crystal'];
  return ['gold', 'gems', 'crystal', 'potion'];
}

/**
 * Place the secret scroll on a random reachable land cell of a mission map.
 * Uses its own RNG stream derived from the seed, so the gameplay RNG sequence
 * (and portal timing) stays untouched while the placement is deterministic.
 */
function placeSecretScroll(state: GameState, mission: MissionDef): void {
  const w = state.width;
  const h = state.height;
  const blocked = new Set<number>();
  const block = (x: number, y: number): void => {
    if (x >= 0 && y >= 0 && x < w && y < h) blocked.add(y * w + x);
  };
  block(mission.start.x, mission.start.y);
  block(mission.cache.x, mission.cache.y);
  for (const p of mission.portals) block(p.x, p.y);
  for (const sp of mission.spawns) block(sp.x, sp.y);
  for (const it of state.droppedItems) {
    if (it.x !== undefined && it.y !== undefined) block(it.x, it.y);
  }
  const passable = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const def = TERRAIN[state.terrain[y * w + x]];
    return !!def && def.moveCost < 255 && def.id !== 'water' && def.id !== 'fire' && def.id !== 'blob';
  };
  // 4-neighbour reachability from the start over walkable land.
  const reachable = new Set<number>();
  const startIdx = mission.start.y * w + mission.start.x;
  if (passable(mission.start.x, mission.start.y)) {
    const queue = [startIdx];
    reachable.add(startIdx);
    while (queue.length) {
      const cur = queue.shift()!;
      const x = cur % w;
      const y = Math.floor(cur / w);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (reachable.has(ni) || !passable(nx, ny)) continue;
        reachable.add(ni);
        queue.push(ni);
      }
    }
  }
  const rng = createRng((state.seed ^ 0x5ec7e7) >>> 0);
  const all: number[] = [];
  const far: number[] = [];
  for (const idx of reachable) {
    if (blocked.has(idx)) continue;
    all.push(idx);
    const x = idx % w;
    const y = Math.floor(idx / w);
    if (distance(w, h, mission.start.x, mission.start.y, x, y) >= 12) far.push(idx);
  }
  const pool = far.length > 0 ? far : all;
  if (pool.length === 0) return;
  // Sorted cells make the choice independent of Set iteration order.
  pool.sort((a, b) => a - b);
  const pick = pool[rng.int(pool.length)];
  state.droppedItems.push({ defId: 'secret_scroll', x: pick % w, y: Math.floor(pick / w) });
}

/** Read the secret scroll: reveal the stash cell and spawn its loot there. */
function revealCache(state: GameState): void {
  const ms = state.mission;
  if (!ms || ms.cacheKnown) return;
  const m = getMission(ms.missionId);
  const c = m.cache;
  ms.cacheKnown = true;
  log(state, `В свитке указано место тайника: (${c.x}, ${c.y}).`, 'system');
  for (const defId of cacheLootFor(m)) {
    state.droppedItems.push({ defId, x: c.x, y: c.y });
  }
}

export interface CreateGameOptions {
  players?: number; // number of human players, 1..maxPlayers
  ai?: boolean; // whether AI wizards take part
  /** Wizard designer result applied to player 1. */
  design?: DesignState;
  /** Custom scenario from the map editor; overrides scenarioId lookup. */
  customScenario?: ScenarioDef;
  /** Story campaign mission id; builds the mission scenario and spawns. */
  missionId?: string;
}

export function createGame(scenarioId: string, seed = 1, options: CreateGameOptions = {}): GameState {
  const mission = options.missionId ? getMission(options.missionId) : null;
  const sc = options.customScenario ?? (mission ? missionScenario(mission) : getScenario(scenarioId));
  const grid = parseMap(sc.terrain);
  const rng = createRng(seed ^ 0x1234567);
  const playerCount = Math.max(1, Math.min(options.players ?? 1, sc.maxPlayers));
  const state: GameState = {
    seed: seed >>> 0,
    scenarioId: sc.id,
    width: sc.width,
    height: sc.height,
    terrain: grid.terrain,
    units: [],
    players: [],
    currentPlayer: 1,
    turn: 1,
    phase: 'playing',
    winner: null,
    log: [],
    nextUnitId: 1,
    nextItemId: 1,
    rngCounter: 0,
    fires: [],
    blobs: [],
    droppedItems: [],
    magicEye: null,
    explored: [],
    portal: null,
    portalAppearTurn: sc.portalBase + rng.int(sc.portalRandom),
    portalDuration: sc.portalDuration,
    selectedUnitId: null,
    events: [],
    customScenario: options.customScenario ? options.customScenario : null,
    mission: mission ? createMissionState(mission.id) : null,
  };

  const colors = [0xffd040, 0x40a0ff, 0x40e070, 0xff6060];
  const names = ['Волшебник', 'Второй маг', 'Третий маг', 'Четвёртый маг'];

  // Player wizards occupy the start positions in order.
  const usedStart: { x: number; y: number }[] = [];
  for (let p = 1; p <= playerCount; p++) {
    const pos = sc.startPositions[(p - 1) % sc.startPositions.length];
    usedStart.push(pos);
    const book = grantedSpells(PLAYER_BOOK);
    let overrides: Partial<Unit> = {
      mana: 80,
      maxMana: 80,
      spellLevels: book.levels,
      spellMax: book.max,
    };
    if (p === 1 && options.design) {
      const d = options.design;
      const levels = [...d.spellLevels];
      overrides = {
        mana: d.stats.mana,
        maxMana: d.stats.mana,
        apGround: d.stats.ap,
        stamina: d.stats.stamina,
        maxStamina: d.stats.stamina,
        con: d.stats.con,
        maxCon: d.stats.con,
        combat: d.stats.combat,
        defence: d.stats.defence,
        mr: d.stats.mr,
        spellLevels: levels,
        spellMax: [...levels],
      };
    }
    const wizard = makeWizard(state.nextUnitId++, p, p === 1 ? names[0] : names[p - 1], pos.x, pos.y, overrides);
    state.units.push(wizard);
    state.players.push({
      id: p,
      name: wizard.name,
      color: colors[(p - 1) % colors.length],
      isAI: false,
      wizardId: wizard.id,
      score: 0,
      exited: false,
    });
  }

  // Story mission: enemies are spawned from the mission definition below.
  const withAI = !mission && (options.ai ?? playerCount === 1);
  if (withAI) {
    const aiDef = AI_WIZARDS[sc.id] ?? AI_WIZARDS.many_coloured_land;
    const pos = sc.startPositions[playerCount % sc.startPositions.length];
    const book = grantedSpells(aiDef.book);
    const aiWizard = makeWizard(state.nextUnitId++, playerCount + 1, aiDef.name, pos.x, pos.y, {
      ...aiDef.stats,
      spellLevels: book.levels,
      spellMax: book.max,
    });
    state.units.push(aiWizard);
    state.players.push({
      id: playerCount + 1,
      name: aiDef.name,
      color: 0xc060ff,
      isAI: true,
      wizardId: aiWizard.id,
      score: 0,
      exited: false,
    });
  }

  if (mission) {
    // Mission: AI player 2 (even without a wizard), mission spawns and items.
    const enemyPlayer = playerCount + 1;
    state.players.push({
      id: enemyPlayer,
      name: mission.enemyName,
      color: 0xc060ff,
      isAI: true,
      wizardId: null,
      score: 0,
      exited: false,
    });
    for (const sp of mission.spawns) {
      const def = CREATURES[sp.defId];
      if (!def) continue;
      const owner = sp.owner ?? enemyPlayer;
      const unit = makeCreature(state, def, owner, sp.x, sp.y);
      if (sp.tag) unit.tag = sp.tag;
      if (sp.name) {
        unit.name = sp.name;
        unit.missionName = sp.name;
      }
    }
    for (const it of mission.items) {
      state.droppedItems.push({ ...it });
    }
    placeSecretScroll(state, mission);
  } else {
  // Scatter a few neutral creatures near the centre for flavor.
  const neutralPlaces: { x: number; y: number; id: string }[] =
    sc.id === 'slayers_dungeon'
      ? [
          { x: 16, y: 15, id: 'giant_bat' },
          { x: 19, y: 15, id: 'goblin' },
          { x: 17, y: 19, id: 'troll' },
        ]
      : sc.id === 'ragarils_domain'
        ? [
            { x: 14, y: 14, id: 'spectre' },
            { x: 21, y: 21, id: 'zombie' },
          ]
        : [
            { x: 14, y: 14, id: 'giant_bat' },
            { x: 21, y: 21, id: 'giant_spider' },
          ];
  for (const np of neutralPlaces) {
    if (!unitAt(state, np.x, np.y)) {
      makeCreature(state, CREATURES[np.id], 0, np.x, np.y);
    }
  }

  // Place treasure items on the map.
  const treasures: { x: number; y: number; defId: string }[] =
    sc.id === 'slayers_dungeon'
      ? [
          { x: 18, y: 17, defId: 'magic_sword' },
          { x: 16, y: 20, defId: 'gems' },
          { x: 20, y: 16, defId: 'shield' },
          { x: 16, y: 17, defId: 'gold' },
          { x: 15, y: 17, defId: 'key' },
          { x: 17, y: 20, defId: 'chest' },
        ]
      : sc.id === 'ragarils_domain'
        ? [
            { x: 12, y: 12, defId: 'gems' },
            { x: 23, y: 23, defId: 'gold' },
            { x: 18, y: 17, defId: 'magic_shield' },
          ]
        : [
            { x: 7, y: 14, defId: 'gems' },
            { x: 30, y: 14, defId: 'gold' },
            { x: 13, y: 13, defId: 'sword' },
            { x: 22, y: 22, defId: 'shield' },
            { x: 6, y: 13, defId: 'key' },
            { x: 7, y: 13, defId: 'chest' },
          ];
  for (const tr of treasures) {
    state.droppedItems.push({ defId: tr.defId, x: tr.x, y: tr.y });
  }
  }

  // Wizard 1 moves first.
  startPlayerTurn(state, state.players[0].id);
  if (mission) {
    checkMission(state);
  }
  return state;
}

// ---------------------------------------------------------------------------
// Story mission state and objectives
// ---------------------------------------------------------------------------

function createMissionState(missionId: string): MissionState {
  return {
    missionId,
    status: 'playing',
    flags: [],
    collected: [],
    killedTags: [],
    dialogueQueue: [],
    seenDialogues: [],
    alert: 0,
  };
}

/**
 * Stealth missions: guards (enemies and neutral monks) that can see the wizard
 * raise the alert; with no guard in sight the alert slowly drops. Reaching
 * the mission's maxAlert fails the mission (checked in inspectMission).
 */
export function updateStealth(state: GameState): void {
  const ms = state.mission;
  if (!ms || ms.status !== 'playing' || state.phase !== 'playing') return;
  const m = getMission(ms.missionId);
  if (!m.stealth) return;
  const wizard = state.units.find((u) => u.kind === 'wizard' && u.owner === 1 && u.alive);
  if (!wizard) return;
  const guards = state.units.filter(
    (u) =>
      u.alive &&
      u.owner !== 1 &&
      (u.owner !== 0 || u.tag === 'monk') &&
      u.tag !== 'ambassador' &&
      u.tag !== 'civilian' &&
      u.tag !== 'envoy',
  );
  const spotted = guards.some((g) => neutralCanSee(state, g, wizard));
  const before = ms.alert ?? 0;
  const next = spotted ? before + 1 : Math.max(0, before - 1);
  ms.alert = next;
  if (next > before) {
    log(
      state,
      `Тревога! Стражники заметили волшебника (${next}/${m.stealth.maxAlert}).`,
      'system',
    );
  } else if (next < before) {
    log(state, `Тревога спадает (${next}/${m.stealth.maxAlert}).`, 'info');
  }
}

function enqueueDialogue(state: GameState, id: string): void {
  const ms = state.mission;
  if (!ms || ms.status !== 'playing') return;
  if (ms.seenDialogues.includes(id) || ms.dialogueQueue.includes(id)) return;
  const d = getDialogue(id);
  if (!d) return;
  ms.dialogueQueue.push(id);
  log(state, `Диалог: ${d.speaker}`, 'system');
}

/** Trigger cell/kill dialogues for the mission (briefing replaces start dialogues). */
function triggerDialogues(state: GameState, trigger: { kind: 'cell'; x: number; y: number } | { kind: 'kill'; tag: string }): void {
  if (!state.mission) return;
  for (const d of dialoguesForMission(state.mission.missionId)) {
    if (state.mission.seenDialogues.includes(d.id)) continue;
    const t = d.trigger;
    if (t.kind !== trigger.kind) continue;
    if (t.kind === 'cell' && trigger.kind === 'cell' && t.x === trigger.x && t.y === trigger.y) enqueueDialogue(state, d.id);
    if (t.kind === 'kill' && trigger.kind === 'kill' && t.tag === trigger.tag) enqueueDialogue(state, d.id);
  }
}

/** Active (first queued) dialogue for the UI, or null. */
export function activeDialogue(state: GameState): { id: string; speaker: string; text: string; choices: { text: string; reply: string }[] } | null {
  const ms = state.mission;
  if (!ms || ms.dialogueQueue.length === 0) return null;
  const d = getDialogue(ms.dialogueQueue[0]);
  if (!d) return null;
  return { id: d.id, speaker: d.speaker, text: d.text, choices: d.choices.map((c) => ({ text: c.text, reply: c.reply })) };
}

/** Resolve the active dialogue with one of its choices (adds its flag). */
export function chooseDialogue(state: GameState, choiceIndex: number): ActionResult {
  const ms = state.mission;
  if (!ms || ms.dialogueQueue.length === 0) return fail('Нет активного диалога.');
  const id = ms.dialogueQueue[0];
  const d = getDialogue(id);
  if (!d) {
    ms.dialogueQueue.shift();
    return fail('Диалог не найден.');
  }
  const choice = d.choices[choiceIndex];
  if (!choice) return fail('Нет такого варианта ответа.');
  if (choice.flag && !ms.flags.includes(choice.flag)) ms.flags.push(choice.flag);
  ms.lastReply = choice.reply;
  ms.seenDialogues.push(id);
  ms.dialogueQueue.shift();
  log(state, choice.reply, 'system');
  checkMission(state);
  return ok(choice.reply);
}

/** Record the death of a mission unit for kill-tag objectives. */
function recordMissionKill(state: GameState, victim: Unit): void {
  if (!state.mission || !victim.tag) return;
  if (!state.mission.killedTags.includes(victim.tag)) {
    state.mission.killedTags.push(victim.tag);
    triggerDialogues(state, { kind: 'kill', tag: victim.tag });
  }
}

export interface MissionProgress {
  complete: boolean;
  objectives: { desc: string; done: boolean; optional: boolean }[];
  failReason?: string;
  /** An optional "find" (collect) objective is still unfinished. */
  bonusPending?: boolean;
  /** Turns left to finish the optional objective (after the main goal is done). */
  bonusTurnsLeft?: number;
}

/** Turns granted to finish an optional "find" objective after the main goal. */
export const BONUS_TURNS = 5;

/** Pure evaluation of mission objectives (no state changes; used by UI/tests). */
export function inspectMission(state: GameState): MissionProgress | null {
  const ms = state.mission;
  if (!ms) return null;
  const m = getMission(ms.missionId);
  const player1 = state.players.find((p) => p.id === 1);
  const wizard = state.units.find((u) => u.kind === 'wizard' && u.owner === 1);
  const results: { desc: string; done: boolean; optional: boolean }[] = [];
  let failReason: string | undefined;
  let allRequiredDone = true;

  for (const obj of m.objectives) {
    let done = false;
    switch (obj.type) {
      case 'eliminate': {
        const enemies = state.units.filter((u) => u.owner !== 0 && u.owner !== 1 && u.alive);
        done = enemies.length === 0;
        break;
      }
      case 'boss': {
        const bosses = state.units.filter((u) => u.tag === (obj.tag ?? 'boss'));
        done = bosses.every((u) => !u.alive);
        break;
      }
      case 'collect': {
        const need = obj.items ?? [];
        done = need.every((id) => ms.collected.includes(id));
        break;
      }
      case 'survive': {
        done = state.turn >= (obj.turns ?? 1);
        break;
      }
      case 'reach': {
        done = !!wizard && wizard.x === obj.x && wizard.y === obj.y;
        break;
      }
      case 'escape': {
        done = !!player1?.exited;
        break;
      }
      case 'protect': {
        const targets = state.units.filter((u) => u.tag === (obj.tag ?? ''));
        done = targets.length > 0 && targets.every((u) => u.alive);
        if (targets.some((u) => !u.alive) && !obj.optional) failReason = failReason ?? 'Защищаемый союзник погиб.';
        break;
      }
      case 'no_kill': {
        done = !ms.killedTags.includes(obj.tag ?? '');
        if (!done && !obj.optional) failReason = failReason ?? 'Нельзя было убивать этих существ.';
        break;
      }
    }
    results.push({ desc: obj.desc, done, optional: !!obj.optional });
    if (!obj.optional && !done) allRequiredDone = false;
  }

  // Loss conditions.
  if (!wizard || !wizard.alive) {
    failReason = failReason ?? 'Волшебник погиб.';
  }
  if (m.stealth && (ms.alert ?? 0) >= m.stealth.maxAlert) {
    failReason = failReason ?? 'Тревога поднята: стражники обнаружили волшебника.';
  }
  if (m.turnLimit !== undefined && state.turn > m.turnLimit) {
    failReason = failReason ?? `Время вышло (лимит ${m.turnLimit} ходов).`;
  }
  if (m.objectives.some((o) => o.type === 'escape') && !state.portal && state.turn > state.portalAppearTurn) {
    failReason = failReason ?? 'Портал закрылся — пути к отступлению нет.';
  }
  const complete = !failReason && allRequiredDone;
  // Optional "find" objectives (collect items) that are still incomplete.
  const bonusPending = m.objectives.some(
    (o, i) => o.optional && o.type === 'collect' && !results[i].done,
  );
  return { complete, objectives: results, failReason, bonusPending, bonusTurnsLeft: ms.bonusTurnsLeft };
}

/**
 * Boss phases for the final mission: when Ларان drops to half health he
 * transforms once (heals, gains combat/defence, summons two avatars).
 */
function checkBossPhase(state: GameState): void {
  const ms = state.mission;
  if (!ms || ms.status !== 'playing') return;
  if (ms.missionId !== 'm20_chaos_lord' || ms.flags.includes('boss_phase2')) return;
  const boss = state.units.find((u) => u.tag === 'boss' && u.alive);
  if (!boss) return;
  if (boss.con > Math.floor(boss.maxCon / 2)) return;
  ms.flags.push('boss_phase2');
  boss.con = boss.maxCon;
  boss.combat += 6;
  boss.defence += 4;
  const free: { x: number; y: number }[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = boss.x + dx;
      const ny = boss.y + dy;
      if (!inBounds(state.width, state.height, nx, ny)) continue;
      if (unitAt(state, nx, ny)) continue;
      const tile = TERRAIN[cellOf(state, nx, ny)];
      if (tile.moveCost === 255 || tile.id === 'water') continue;
      free.push({ x: nx, y: ny });
    }
  }
  for (let i = 0; i < 2 && free.length > 0; i++) {
    const pick = free.splice(i % free.length, 1)[0];
    const def = CREATURES.avatar;
    if (!def) break;
    const created = makeCreature(state, def, boss.owner, pick.x, pick.y);
    created.tag = 'enemy';
    emit(state, { type: 'summon', unitId: created.id, byUnitId: boss.id });
  }
  log(state, 'Ларан пробуждает вторую форму: Хаос вырывается наружу, вокруг него поднимаются аватары!', 'system');
}

/** Check mission objectives and finish the mission when won or lost. */
export function evaluateMission(state: GameState): MissionProgress | null {
  const ms = state.mission;
  if (!ms) return null;
  if (state.phase !== 'playing' || ms.status !== 'playing') return inspectMission(state);
  checkBossPhase(state);
  const progress = inspectMission(state);
  if (!progress) return null;
  const m = getMission(ms.missionId);
  // A pending dialogue must be answered before the mission is declared won.
  if (progress.complete && ms.dialogueQueue.length > 0) return progress;
  if (progress.failReason) {
    ms.status = 'lost';
    ms.failReason = progress.failReason;
    state.phase = 'gameOver';
    state.winner = 2;
    log(state, `Миссия провалена: ${progress.failReason}`, 'system');
    return progress;
  }
  if (progress.complete) {
    // Main goal is done: if an optional "find" objective is still open, start
    // (or continue) the 5-turn countdown instead of finishing right away.
    if (progress.bonusPending) {
      if (ms.bonusTurnsLeft === undefined) {
        ms.bonusTurnsLeft = BONUS_TURNS;
        log(
          state,
          `Основная цель выполнена! У вас ${BONUS_TURNS} ходов, чтобы завершить дополнительную цель.`,
          'system',
        );
        return progress;
      }
      if (ms.bonusTurnsLeft > 0) return progress;
      log(state, 'Время на дополнительную цель вышло.', 'system');
    }
    ms.status = 'won';
    ms.completedTurn = state.turn;
    ms.flags.push(...(m.rewardFlags ?? []));
    if (m.stealth && (ms.alert ?? 0) === 0) ms.flags.push(`${m.id}_stealth`);
    state.phase = 'gameOver';
    state.winner = 1;
    log(state, `Миссия выполнена: ${m.title}!`, 'system');
    return progress;
  }
  return progress;
}

/** Evaluate mission progress when a mission is active. */
function checkMission(state: GameState): void {
  if (!state.mission || state.mission.status !== 'playing' || state.phase !== 'playing') return;
  evaluateMission(state);
}

// ---------------------------------------------------------------------------
// Turn structure
// ---------------------------------------------------------------------------

function hasLivingUnits(state: GameState, playerId: number): boolean {
  return state.units.some((u) => u.alive && u.owner === playerId);
}

function terrainDamageFor(state: GameState, unit: Unit): number {
  const tile = cellOf(state, unit.x, unit.y);
  if (tile === 'vine') return 8;
  const fire = state.fires.find((f) => f.x === unit.x && f.y === unit.y);
  if (fire && fire.owner !== unit.owner) return 25 + 2 * fire.level;
  const blob = state.blobs.find((b) => b.x === unit.x && b.y === unit.y);
  if (blob && blob.owner !== unit.owner) return 16 + 2 * Math.max(0, blob.level - 1);
  return 0;
}

/** Start-of-turn tick for every unit of the player (original $7560). */
export function startPlayerTurn(state: GameState, playerId: number): void {
  state.currentPlayer = playerId;
  state.magicEye = null;
  const player = playerOf(state, playerId);
  if (!player) return;
  log(state, `Ход ${player.name} (раунд ${state.turn})`, 'turn');
  emit(state, { type: 'turn', playerId });

  for (const u of state.units) {
    if (!u.alive || u.owner !== playerId) continue;

    // 1. Potion countdown and invisibility.
    if (u.potionTurns > 0) {
      u.potionTurns -= 1;
      if (u.potionTurns === 0) {
        if (u.potionType === 5 && u.flying) {
          u.flying = false;
          u.ap = u.apGround;
        }
        u.potionType = 0;
      }
    }
    u.invisible = u.defId === 'pixie' || u.potionType === 3;

    // 2. Wound and terrain damage.
    const dmg = 2 * u.wounds + terrainDamageFor(state, u);
    if (dmg > 0) {
      const r = applyDamage(state, u, dmg);
      if (r.killed) {
        log(state, `${u.name} погибает от ран и стихии.`, 'combat');
        handleDeath(state, u, null);
        continue;
      }
    }

    // 3. Flying stamina cost (uses AP left from the previous turn).
    if (u.flying) {
      u.stamina = Math.max(0, u.stamina - Math.floor(u.ap / 2));
      if (u.stamina === 0) {
        u.flying = false;
      }
    }

    // 4. Action point restore.
    let maxAp = u.flying ? (u.apFly > 0 ? u.apFly : u.apGround * 2) : u.apGround;
    if (u.potionType === 4 || u.potionType === 6) maxAp *= 2;
    if (u.stamina < Math.floor(u.maxStamina / 6)) maxAp = Math.floor(maxAp / 2);
    const ratio = Math.max(1, Math.floor(u.maxCon / Math.max(1, u.con)));
    u.ap = Math.floor(maxAp / ratio);

    // 5. Stamina recovery.
    let recover = Math.floor(u.maxStamina / 6);
    if (u.potionType === 4 || u.potionType === 6) recover = Math.floor(u.maxStamina / 2);
    u.stamina = Math.min(u.maxStamina, u.stamina + recover);

    u.engaged = false;
    // 6. Stun countdown: an unconscious unit gets no action points this turn.
    if (u.stunTurns && u.stunTurns > 0) {
      u.stunTurns -= 1;
      if (u.stunTurns > 0) {
        u.ap = 0;
        log(state, `${u.name} без сознания (ещё ${u.stunTurns}).`, 'info');
      } else {
        log(state, `${u.name} приходит в себя.`, 'info');
      }
    }
  }

  // Once per wizard turn: mana regeneration and Magic Shield countdown.
  for (const u of state.units) {
    if (!u.alive || u.owner !== playerId || u.kind !== 'wizard') continue;
    if (u.mana !== undefined && u.maxMana !== undefined) {
      u.mana = Math.min(u.maxMana, u.mana + Math.floor(u.maxMana / 25));
    }
    if (u.shieldTurns > 0) {
      u.shieldTurns -= 1;
      if (u.shieldTurns === 0) u.shieldBonus = 0;
    }
  }
  markExplored(state, playerId);
}

export function endTurn(state: GameState): void {
  if (state.phase !== 'playing') return;
  if (state.currentPlayer === 1 && state.mission) {
    updateStealth(state);
    checkMission(state);
    if (state.phase !== 'playing') return;
    // Optional "find" objective countdown: each player turn spends one turn.
    const ms = state.mission;
    if (ms.bonusTurnsLeft !== undefined && ms.bonusTurnsLeft > 0) {
      ms.bonusTurnsLeft -= 1;
      if (ms.bonusTurnsLeft > 0) {
        log(state, `Дополнительная цель: осталось ${ms.bonusTurnsLeft} ходов.`, 'info');
      }
    }
  }
  markExplored(state, state.currentPlayer);
  const count = state.players.length;
  let next = state.currentPlayer;
  for (let i = 0; i < count; i++) {
    next += 1;
    if (next > count) {
      next = 1;
      endRound(state);
      if (state.phase !== 'playing') return;
    }
    if (hasLivingUnits(state, next)) break;
  }
  if (!hasLivingUnits(state, next)) {
    checkVictory(state);
    return;
  }
  startPlayerTurn(state, next);
  checkVictory(state);
  if (state.mission) checkMission(state);
}

/** End-of-round effects: fire/blob spread, enchant countdown, portal timing. */
export function endRound(state: GameState): void {
  spreadFires(state);
  spreadBlobs(state);

  // Enchanted weapons count down once per round.
  for (const u of state.units) {
    if (!u.alive) continue;
    for (const it of u.items) {
      if (it.enchant && it.enchant > 0) {
        it.enchant -= 1;
        if (it.enchant === 0) {
          const def = ITEMS[it.defId];
          if (def && it.defId.startsWith('magic_')) {
            const base = it.defId.replace('magic_', '');
            if (ITEMS[base]) it.defId = base;
          }
        }
      }
    }
  }

  // Burnt ground may destroy items.
  for (let i = state.droppedItems.length - 1; i >= 0; i--) {
    const it = state.droppedItems[i];
    const def = ITEMS[it.defId];
    const tile = cellOf(state, it.x!, it.y!);
    if (tile === 'water' && !def?.fireproof) {
      state.droppedItems.splice(i, 1);
      continue;
    }
    if (state.fires.some((f) => f.x === it.x && f.y === it.y) && !def?.fireproof) {
      state.droppedItems.splice(i, 1);
    }
  }

  // Neutral creatures act at the end of the round when they see a unit.
  neutralTakeTurn(state);
  if (state.phase !== 'playing') return;

  state.turn += 1;

  // Portal timing.
  if (!state.portal && state.turn >= state.portalAppearTurn) {
    const sc = state.customScenario ?? getScenario(state.scenarioId);
    const p = sc.portals[rollDice(state, sc.portals.length)];
    state.portal = { x: p.x, y: p.y, active: true, turnsLeft: state.portalDuration };
    log(state, `Портал открылся в точке (${p.x}, ${p.y}) и продержится ${state.portalDuration} раундов!`, 'system');
  } else if (state.portal && state.portal.active) {
    state.portal.turnsLeft -= 1;
    if (state.portal.turnsLeft <= 0) {
      state.portal.active = false;
      log(state, 'Портал закрылся. Оставшиеся волшебники не успели уйти.', 'system');
      if (!state.mission) {
        state.phase = 'gameOver';
        state.winner = computeWinner(state);
      } else {
        checkMission(state);
      }
    }
  }
}

function fireT(level: number): number {
  return [160, 127, 106, 90, 79, 70, 63, 57][Math.min(7, Math.max(0, level - 1))];
}

function blobT(level: number): number {
  return [114, 100, 88, 80, 73, 66, 61, 57][Math.min(7, Math.max(0, level - 1))];
}

function neighborCells(state: GameState, x: number, y: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(state.width, state.height, nx, ny)) continue;
      out.push({ x: nx, y: ny });
    }
  }
  return out;
}

/** Fire spreads to flammable neighbours, then may burn out (original $7DBD). */
export function spreadFires(state: GameState): void {
  const rng = getRng(state);
  const next: typeof state.fires = [];
  for (const f of state.fires) {
    const Lv = f.level;
    for (const n of neighborCells(state, f.x, f.y)) {
      const def = TERRAIN[cellOf(state, n.x, n.y)];
      if (def.id === 'fire' || def.id === 'wall' || def.id === 'vine') continue;
      if (def.fire > 0 && rng.int(70 - 3 * Lv) + 1 <= def.fire) {
        if (!state.fires.some((o) => o.x === n.x && o.y === n.y) && !next.some((o) => o.x === n.x && o.y === n.y)) {
          next.push({ x: n.x, y: n.y, owner: f.owner, level: f.level });
        }
      }
    }
    // Survival check.
    let S = 0;
    for (const n of neighborCells(state, f.x, f.y)) S += TERRAIN[cellOf(state, n.x, n.y)].fire;
    if (rng.int(fireT(Lv)) < Math.floor(S / 4) + 40 && !next.some((o) => o.x === f.x && o.y === f.y)) {
      next.push(f);
    }
  }
  applyFields(state, state.fires, next, 'fire');
}

/** Replace old fields with new ones, restoring/overwriting terrain tiles. */
function applyFields(state: GameState, oldFields: FireField[], next: FireField[], kind: 'fire' | 'blob'): void {
  const seen = new Set<string>();
  const unique = next.filter((f) => {
    const k = `${f.x},${f.y}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  for (const f of unique) {
    const idx = f.y * state.width + f.x;
    if (!f.base) {
      const cur = state.terrain[idx];
      f.base = cur === 'fire' || cur === 'blob' ? 'grass' : cur;
    }
    state.terrain[idx] = kind;
  }
  for (const f of oldFields) {
    if (!seen.has(`${f.x},${f.y}`)) {
      const idx = f.y * state.width + f.x;
      if (state.terrain[idx] === kind) {
        state.terrain[idx] = f.base ?? 'grass';
      }
    }
  }
  if (kind === 'fire') state.fires = unique;
  else state.blobs = unique;
}

export function spreadBlobs(state: GameState): void {
  const rng = getRng(state);
  const next: typeof state.blobs = [];
  for (const b of state.blobs) {
    const Lv = Math.max(0, b.level - 1);
    for (const n of neighborCells(state, b.x, b.y)) {
      const def = TERRAIN[cellOf(state, n.x, n.y)];
      if (def.id === 'blob' || def.id === 'wall') continue;
      if (def.blob > 0 && rng.int(70 - 3 * Lv) + 1 <= def.blob) {
        if (!state.blobs.some((o) => o.x === n.x && o.y === n.y) && !next.some((o) => o.x === n.x && o.y === n.y)) {
          next.push({ x: n.x, y: n.y, owner: b.owner, level: b.level });
        }
      }
    }
    let S = 0;
    for (const n of neighborCells(state, b.x, b.y)) S += TERRAIN[cellOf(state, n.x, n.y)].blob;
    if (rng.int(blobT(b.level - 1)) < Math.floor(S / 4) + 40 && !next.some((o) => o.x === b.x && o.y === b.y)) {
      next.push(b);
    }
  }
  applyFields(state, state.blobs, next, 'blob');
}

export function computeWinner(state: GameState): number | null {
  let best: Player | null = null;
  for (const p of state.players) {
    if (!best || p.score > best.score) best = p;
  }
  return best ? best.id : null;
}

export function checkVictory(state: GameState): void {
  if (state.phase !== 'playing') return;
  if (state.mission) {
    checkMission(state);
    return;
  }
  const alive = state.players.filter(
    (p) => p.wizardId !== null && state.units.some((u) => u.id === p.wizardId && u.alive),
  );
  if (alive.length === 0) {
    state.phase = 'gameOver';
    state.winner = computeWinner(state);
    log(state, 'Сценарий завершён. Победитель определён по очкам.', 'system');
  }
}

function handleDeath(state: GameState, victim: Unit, _killer: Unit | null): void {
  recordMissionKill(state, victim);
  if (victim.kind === 'wizard') {
    const p = playerOf(state, victim.owner);
    if (p) p.wizardId = null;
    log(state, `${victim.name} погибает!`, 'combat');
  } else {
    log(state, `${victim.name} уничтожен.`, 'combat');
  }
}

function awardKill(state: GameState, victim: Unit, killer: Unit): void {
  if (killer.owner === 0 || killer.owner === victim.owner) return;
  const p = playerOf(state, killer.owner);
  if (!p) return;
  const amount = killer.kind === 'wizard' ? victim.vp * 2 : victim.vp;
  p.score = Math.min(255, p.score + amount);
}

// ---------------------------------------------------------------------------
// Movement
// ---------------------------------------------------------------------------

export interface Reachable {
  x: number;
  y: number;
  cost: number;
  stamina: number;
  /** Key of the previous cell on the cheapest path (null for the start cell). */
  prev?: number | null;
}

/** Diagonal multiplier: cost + floor(cost/2). */
export function diagCost(cost: number): number {
  return cost + Math.floor(cost / 2);
}

/** Movement cost for a unit entering a tile from a neighbour. */
export function enterCost(unit: Unit, tileId: string, diagonal: boolean): number | null {
  const def = TERRAIN[tileId as keyof typeof TERRAIN];
  if (!def) return null;
  if (def.moveCost === 255) return null;
  if (unit.flying) {
    if (def.noFly) return null;
    return diagonal ? 6 : 4;
  }
  // New rule: water is impassable on foot (and for water-native creatures
  // too) — only flying units cross it while in flight.
  if (def.id === 'water') return null;
  let cost = def.moveCost;
  const native =
    (hasFlag(unit.flags, 'wood') && def.wood) ||
    (hasFlag(unit.flags, 'water') && def.water) ||
    (hasFlag(unit.flags, 'rock') && def.rock);
  if (native) cost = 4;
  return diagonal ? diagCost(cost) : cost;
}

export function reachableTiles(state: GameState, unit: Unit): Map<number, Reachable> {
  const result = new Map<number, Reachable>();
  if (!unit.alive) return result;
  const startKey = unit.y * state.width + unit.x;
  result.set(startKey, { x: unit.x, y: unit.y, cost: 0, stamina: 0, prev: null });
  if (unit.engaged || isStunned(unit)) return result;

  const best = new Map<number, Reachable>();
  best.set(startKey, { x: unit.x, y: unit.y, cost: 0, stamina: 0, prev: null });
  const queue: Reachable[] = [{ x: unit.x, y: unit.y, cost: 0, stamina: 0, prev: null }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift()!;
    const curKey = cur.y * state.width + cur.x;
    const curBest = best.get(curKey);
    if (!curBest || cur.cost > curBest.cost) continue;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (!inBounds(state.width, state.height, nx, ny)) continue;
        const nKey = ny * state.width + nx;
        const occupant = unitAt(state, nx, ny);
        if (
          occupant &&
          occupant.id !== unit.id &&
          occupant.id !== unit.riding &&
          occupant.id !== unit.riderId
        ) {
          continue;
        }
        const diagonal = dx !== 0 && dy !== 0;
        const c = enterCost(unit, cellOf(state, nx, ny), diagonal);
        if (c === null) continue;
        const stam = Math.ceil(c / 2);
        const total = cur.cost + c;
        const totalStam = cur.stamina + stam;
        if (total > unit.ap || totalStam > unit.stamina) continue;
        const prev = best.get(nKey);
        if (!prev || total < prev.cost) {
          const node: Reachable = { x: nx, y: ny, cost: total, stamina: totalStam, prev: curKey };
          best.set(nKey, node);
          queue.push(node);
        }
      }
    }
  }
  best.delete(startKey);
  for (const [k, v] of best) result.set(k, v);
  return result;
}

function onPortal(state: GameState, x: number, y: number): boolean {
  return !!state.portal && state.portal.active && state.portal.x === x && state.portal.y === y;
}

function tryExitPortal(state: GameState, unit: Unit): void {
  if (unit.kind !== 'wizard') return;
  const p = playerOf(state, unit.owner);
  if (!p || p.exited) return;
  p.exited = true;
  let treasure = 0;
  for (const it of unit.items) {
    const def = ITEMS[it.defId];
    if (def?.treasure) treasure += def.treasure;
  }
  p.score = Math.min(255, p.score + treasure + 10);
  unit.alive = false;
  log(state, `${unit.name} ушёл через портал! +${treasure + 10} очков.`, 'system');
}

/**
 * Engagement rule: a creature that can see an enemy on the same elevation at
 * D < 4 becomes engaged and cannot move until the start of its next turn.
 */
export function refreshEngagement(state: GameState, unit: Unit): void {
  if (!unit.alive) return;
  if (unit.invisible || isStunned(unit)) {
    unit.engaged = false;
    return;
  }
  let engaged = false;
  for (const e of state.units) {
    if (!e.alive || e.owner === unit.owner || e.invisible || isStunned(e)) continue;
    if (e.flying !== unit.flying) continue;
    if (distance(state.width, state.height, unit.x, unit.y, e.x, e.y) < 4) {
      engaged = true;
      e.engaged = true;
    }
  }
  unit.engaged = engaged;
}

export function moveUnit(state: GameState, unitId: number, tx: number, ty: number): ActionResult {
  if (state.phase !== 'playing') return fail('Игра окончена.');
  const unit = findUnit(state, unitId);
  if (!unit || !unit.alive) return fail('Юнит не найден.');
  if (unit.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (isStunned(unit)) return fail('Юнит без сознания.');
  return moveUnitCore(state, unit, tx, ty);
}

/** Shared movement routine: used by players and by neutral creatures. */
function moveUnitCore(state: GameState, unit: Unit, tx: number, ty: number): ActionResult {
  if (!inBounds(state.width, state.height, tx, ty)) return fail('За пределами карты.');
  if (unit.x === tx && unit.y === ty) return ok();
  const reach = reachableTiles(state, unit);
  const dest = reach.get(ty * state.width + tx);
  if (!dest) return fail('Туда не добраться.');
  const occupant = unitAt(state, tx, ty);
  if (occupant && occupant.id !== unit.id) return fail('Клетка занята.');
  const fromX = unit.x;
  const fromY = unit.y;
  // Reconstruct the cell-by-cell path for the view layer (dest -> start).
  const path: { x: number; y: number }[] = [];
  const startKey = fromY * state.width + fromX;
  let cursor: number | null | undefined = ty * state.width + tx;
  let guard = 0;
  while (cursor !== null && cursor !== undefined && cursor !== startKey && guard < 200) {
    const node = reach.get(cursor);
    if (!node) break;
    path.push({ x: node.x, y: node.y });
    cursor = node.prev;
    guard++;
  }
  path.reverse();
  if (path.length === 0) path.push({ x: tx, y: ty });
  unit.ap -= dest.cost;
  unit.stamina -= dest.stamina;
  unit.x = tx;
  unit.y = ty;
  unit.spent += 1;
  emit(state, { type: 'move', unitId: unit.id, fromX, fromY, toX: tx, toY: ty, path });
  // A rider and mount move together.
  const partnerId = unit.riding ?? unit.riderId ?? null;
  if (partnerId !== null && partnerId !== undefined) {
    const partner = findUnit(state, partnerId);
    if (partner && partner.alive) {
      partner.x = tx;
      partner.y = ty;
      emit(state, { type: 'move', unitId: partner.id, fromX, fromY, toX: tx, toY: ty, path });
      refreshEngagement(state, partner);
    }
  }
  refreshEngagement(state, unit);
  markExplored(state, unit.owner);
  if (state.mission && unit.owner === 1 && unit.kind === 'wizard') {
    triggerDialogues(state, { kind: 'cell', x: tx, y: ty });
  }
  if (onPortal(state, tx, ty)) {
    tryExitPortal(state, unit);
    checkVictory(state);
  }
  return ok();
}

// ---------------------------------------------------------------------------
// Melee and terrain
// ---------------------------------------------------------------------------

export function melee(state: GameState, attackerId: number, targetId: number): ActionResult {
  if (state.phase !== 'playing') return fail('Игра окончена.');
  const attacker = findUnit(state, attackerId);
  const target = findUnit(state, targetId);
  if (!attacker || !target || !attacker.alive || !target.alive) return fail('Цель недоступна.');
  if (attacker.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (attacker.owner === target.owner) return fail('Нельзя атаковать союзника.');
  if (isStunned(attacker)) return fail('Юнит без сознания.');
  const D = distance(state.width, state.height, attacker.x, attacker.y, target.x, target.y);
  if (D >= 4) return fail('Цель не в соседней клетке.');
  if (attacker.ap < 8) return fail('Не хватает AP.');
  if (attacker.stamina < 8) return fail('Не хватает выносливости.');
  return meleeCore(state, attacker, target);
}

/** Shared melee routine: used by players, AI and neutral creatures. */
function meleeCore(state: GameState, attacker: Unit, target: Unit): ActionResult {
  const r = meleeAttack(state, attacker, target);
  if (r.blocked) return fail('Обычное оружие не ранит нежить.');
  emit(state, {
    type: 'melee',
    attackerId: attacker.id,
    targetId: target.id,
    hit: r.hit,
    damage: r.damage,
    killed: r.killed,
  });
  if (attacker.alive) refreshEngagement(state, attacker);
  if (target.alive) refreshEngagement(state, target);
  if (r.hit) log(state, `${attacker.name} бьёт ${target.name}: ${r.damage} урона.`, 'combat');
  else log(state, `${attacker.name} промахнулся по ${target.name}.`, 'combat');
  if (r.killed) {
    handleDeath(state, target, attacker);
    awardKill(state, target, attacker);
  }
  if (r.counter) {
    emit(state, {
      type: 'melee',
      attackerId: target.id,
      targetId: attacker.id,
      hit: r.counter.hit,
      damage: r.counter.damage,
      killed: r.counter.killed,
    });
    if (r.counter.hit) log(state, `${target.name} отвечает: ${r.counter.damage} урона.`, 'combat');
    if (r.counter.killed) {
      handleDeath(state, attacker, target);
      awardKill(state, attacker, target);
    }
  }
  checkVictory(state);
  return ok();
}

/** Turns a knocked-out target stays unconscious (decremented on its owner's turns). */
export const SUBDUE_TURNS = 3;

/**
 * Non-lethal melee: knock an adjacent hostile or neutral unit unconscious
 * (8 AP + 8 stamina). The target skips its turns, takes no damage, does not
 * count as killed for no_kill objectives and gives no victory points.
 */
export function subdue(state: GameState, attackerId: number, targetId: number): ActionResult {
  if (state.phase !== 'playing') return fail('Игра окончена.');
  const attacker = findUnit(state, attackerId);
  const target = findUnit(state, targetId);
  if (!attacker || !target || !attacker.alive || !target.alive) return fail('Цель недоступна.');
  if (attacker.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (attacker.owner === target.owner) return fail('Это союзник.');
  if (isStunned(attacker)) return fail('Юнит без сознания.');
  if (isStunned(target)) return fail('Цель уже без сознания.');
  const D = distance(state.width, state.height, attacker.x, attacker.y, target.x, target.y);
  if (D >= 4) return fail('Цель не в соседней клетке.');
  if (attacker.ap < 8) return fail('Не хватает AP.');
  if (attacker.stamina < 8) return fail('Не хватает выносливости.');
  attacker.ap -= 8;
  attacker.stamina -= 8;
  target.stunTurns = SUBDUE_TURNS;
  target.engaged = false;
  emit(state, { type: 'stun', unitId: target.id });
  if (attacker.alive) refreshEngagement(state, attacker);
  log(state, `${attacker.name} оглушает ${target.name}: тот без сознания.`, 'combat');
  checkVictory(state);
  return ok();
}

export function attackTerrain(state: GameState, unitId: number, x: number, y: number): ActionResult {
  const unit = findUnit(state, unitId);
  if (!unit || !unit.alive) return fail('Юнит не найден.');
  if (unit.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (distance(state.width, state.height, unit.x, unit.y, x, y) >= 4) return fail('Слишком далеко.');
  const def = TERRAIN[cellOf(state, x, y)];
  if (def.moveCost !== 255) return fail('Это не препятствие.');
  if (unit.ap < 6 || unit.stamina < 6) return fail('Не хватает AP или выносливости.');
  if (1.5 * effectiveCombat(unit) < def.toughness) return fail('Недостаточно сил, чтобы разрушить.');
  const destroyed = smashTerrain(state, unit, x, y);
  log(
    state,
    destroyed ? `${unit.name} разрушает ${def.name}.` : `${unit.name} пытается разрушить ${def.name} — безуспешно.`,
    'combat',
  );
  return ok();
}

// ---------------------------------------------------------------------------
// Items and potions
// ---------------------------------------------------------------------------

function totalWeight(unit: Unit): number {
  return unit.items.reduce((s, it) => s + (ITEMS[it.defId]?.weight ?? 0), 0);
}

export function pickUp(state: GameState, unitId: number): ActionResult {
  const unit = findUnit(state, unitId);
  if (!unit || !unit.alive) return fail('Юнит не найден.');
  if (unit.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (unit.ap < 8) return fail('Не хватает AP.');
  const idx = state.droppedItems.findIndex((it) => it.x === unit.x && it.y === unit.y);
  if (idx < 0) return fail('Здесь нечего подбирать.');
  const item = state.droppedItems[idx];
  const def = ITEMS[item.defId];
  if (!def) return fail('Неизвестный предмет.');
  if (totalWeight(unit) + def.weight > unit.carry) return fail('Слишком тяжело.');
  if (unit.items.length >= 4) return fail('Руки заняты.');
  state.droppedItems.splice(idx, 1);
  unit.items.push(item);
  unit.ap -= 8;
  if (unit.itemInUse < 0 && def.usable) unit.itemInUse = unit.items.length - 1;
  log(state, `${unit.name} подбирает: ${def.name}.`, 'info');
  if (state.mission && unit.owner === 1) {
    if (item.defId === 'secret_scroll') revealCache(state);
    state.mission.collected.push(item.defId);
    checkMission(state);
  }
  return ok();
}

export function dropItem(state: GameState, unitId: number, itemIndex: number): ActionResult {
  const unit = findUnit(state, unitId);
  if (!unit || !unit.alive) return fail('Юнит не найден.');
  if (unit.owner !== state.currentPlayer) return fail('Не ваш ход.');
  const item = unit.items[itemIndex];
  if (!item) return fail('Такого предмета нет.');
  state.droppedItems.push({ ...item, x: unit.x, y: unit.y });
  unit.items.splice(itemIndex, 1);
  if (unit.itemInUse === itemIndex) unit.itemInUse = -1;
  else if (unit.itemInUse > itemIndex) unit.itemInUse -= 1;
  log(state, `${unit.name} кладёт ${ITEMS[item.defId]?.name ?? 'предмет'}.`, 'info');
  return ok();
}

export function useItem(state: GameState, unitId: number, itemIndex: number): ActionResult {
  const unit = findUnit(state, unitId);
  if (!unit || !unit.alive) return fail('Юнит не найден.');
  if (unit.owner !== state.currentPlayer) return fail('Не ваш ход.');
  const item = unit.items[itemIndex];
  if (!item) return fail('Такого предмета нет.');
  const def = ITEMS[item.defId];
  if (!def) return fail('Неизвестный предмет.');
  const potionType = item.potionType ?? def.potion;
  if (potionType) {
    if (unit.ap < 4) return fail('Не хватает AP.');
    unit.ap -= 4;
    applyPotion(state, unit, potionType, item.strength ?? 1);
    unit.items.splice(itemIndex, 1);
    if (unit.itemInUse === itemIndex) unit.itemInUse = -1;
    else if (unit.itemInUse > itemIndex) unit.itemInUse -= 1;
    return ok();
  }
  if (def.edible) {
    if (unit.ap < 4) return fail('Не хватает AP.');
    unit.ap -= 4;
    unit.con = Math.min(unit.maxCon, unit.con + 10);
    unit.stamina = Math.min(unit.maxStamina, unit.stamina + 40);
    unit.items.splice(itemIndex, 1);
    if (unit.itemInUse === itemIndex) unit.itemInUse = -1;
    else if (unit.itemInUse > itemIndex) unit.itemInUse -= 1;
    log(state, `${unit.name} съедает ${def.name}.`, 'info');
    return ok();
  }
  // Open a chest with a key: the chest and key are consumed, loot is added.
  if (def.id === 'chest') {
    const keyIndex = unit.items.findIndex((x) => x.defId === 'key');
    if (keyIndex < 0) return fail('Нужен ключ, чтобы открыть сундук.');
    if (unit.ap < 4) return fail('Не хватает AP.');
    if (unit.items.length > 2) return fail('Освободите руки для добычи.');
    unit.ap -= 4;
    // Remove chest and key first, then add the loot.
    unit.items.splice(itemIndex, 1);
    const keyAfter = unit.items.findIndex((x) => x.defId === 'key');
    if (keyAfter >= 0) unit.items.splice(keyAfter, 1);
    unit.items.push({ defId: 'gold' }, { defId: 'gems' });
    if (unit.itemInUse > itemIndex) unit.itemInUse -= 1;
    log(state, `${unit.name} открывает сундук: золото и самоцветы.`, 'info');
    return ok();
  }
  // Toggle weapon in use.
  if (def.usable) {
    if (unit.itemInUse === itemIndex) {
      unit.itemInUse = -1;
    } else {
      if (unit.ap < 4) return fail('Не хватает AP.');
      unit.ap -= 4;
      unit.itemInUse = itemIndex;
    }
    log(state, `${unit.name} берёт: ${def.name}.`, 'info');
    return ok();
  }
  return fail('Предмет нельзя использовать.');
}

export function applyPotion(state: GameState, unit: Unit, type: number, strength: number): void {
  if (type === 7) {
    unit.con = unit.maxCon;
    unit.stamina = unit.maxStamina;
    unit.wounds = 0;
    unit.potionType = 0;
    unit.potionTurns = 0;
    log(state, `${unit.name} выпивает лечебное зелье.`, 'info');
    return;
  }
  const duration = Math.floor((3 * (strength - 1) + 10) / Math.max(1, unit.potionFactor));
  unit.potionType = type;
  unit.potionTurns = Math.max(1, duration);
  if (type === 3) unit.invisible = true;
  if (type === 5) unit.flying = true;
  log(state, `${unit.name} выпивает зелье (тип ${type}, ${unit.potionTurns} ходов).`, 'info');
}

// ---------------------------------------------------------------------------
// Cauldron: brewing potions and alchemy
// ---------------------------------------------------------------------------

/**
 * Cauldron tile adjacent to the unit (toroidal 8-neighbourhood), or null.
 * The cauldron tile itself is impassable; it is used from a neighbouring cell.
 */
export function adjacentCauldron(state: GameState, unit: Unit): { x: number; y: number } | null {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const x = unit.x + dx;
      const y = unit.y + dy;
      if (!inBounds(state.width, state.height, x, y)) continue;
      if (state.terrain[y * state.width + x] === 'cauldron') return { x, y };
    }
  }
  return null;
}

/** Whether the unit stands next to a cauldron (the alchemy workplace). */
export function isNearCauldron(state: GameState, unit: Unit): boolean {
  return adjacentCauldron(state, unit) !== null;
}

/** A wizard of the current player can open the cauldron menu from an adjacent cell. */
export function canUseCauldron(state: GameState, unitId: number): boolean {
  const unit = findUnit(state, unitId);
  return (
    !!unit &&
    unit.alive &&
    unit.kind === 'wizard' &&
    unit.owner === state.currentPlayer &&
    isNearCauldron(state, unit)
  );
}

/**
 * Brew one potion at the cauldron from a known potion spell. Uses the same
 * rules as casting that spell (8 AP, mana, spell level -> strength).
 */
export function brewPotion(state: GameState, unitId: number, spellId: string): ActionResult {
  if (state.phase !== 'playing') return fail('Игра окончена.');
  const unit = findUnit(state, unitId);
  if (!unit || !unit.alive) return fail('Юнит не найден.');
  if (unit.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (unit.kind !== 'wizard') return fail('Зелья варят только волшебники.');
  if (!isNearCauldron(state, unit)) return fail('Нужно стоять рядом с котлом.');
  const spell = SPELLS[spellId];
  if (!spell || spell.category !== 'potion') return fail('Это заклинание не варит зелье.');
  if (unit.items.length >= 4) return fail('Руки заняты.');
  return castSpell(state, unitId, spellId);
}

/** Melt one treasure item into mana at the cauldron (4 AP). */
export function transmuteItem(state: GameState, unitId: number, itemIndex: number): ActionResult {
  if (state.phase !== 'playing') return fail('Игра окончена.');
  const unit = findUnit(state, unitId);
  if (!unit || !unit.alive) return fail('Юнит не найден.');
  if (unit.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (unit.kind !== 'wizard') return fail('Алхимией занимаются только волшебники.');
  if (!isNearCauldron(state, unit)) return fail('Нужно стоять рядом с котлом.');
  const item = unit.items[itemIndex];
  if (!item) return fail('Такого предмета нет.');
  const gain = alchemyManaFor(item.defId);
  if (gain <= 0) return fail('Этот предмет нельзя переплавить.');
  if (unit.mana === undefined || unit.maxMana === undefined) return fail('У юнита нет маны.');
  if (unit.mana >= unit.maxMana) return fail('Мана уже полна.');
  if (unit.ap < ALCHEMY_AP) return fail('Не хватает AP.');
  unit.ap -= ALCHEMY_AP;
  const restored = Math.min(gain, unit.maxMana - unit.mana);
  unit.mana += restored;
  const def = ITEMS[item.defId];
  unit.items.splice(itemIndex, 1);
  if (unit.itemInUse === itemIndex) unit.itemInUse = -1;
  else if (unit.itemInUse > itemIndex) unit.itemInUse -= 1;
  log(state, `${unit.name} переплавляет ${def?.name ?? item.defId} в ману (+${restored}).`, 'info');
  return ok();
}

// ---------------------------------------------------------------------------
// Mounts
// ---------------------------------------------------------------------------

/** Mount a friendly mount creature standing next to the rider (4 AP). */
export function mountUnit(state: GameState, riderId: number, mountId: number): ActionResult {
  if (state.phase !== 'playing') return fail('Игра окончена.');
  const rider = findUnit(state, riderId);
  const mount = findUnit(state, mountId);
  if (!rider || !rider.alive || !mount || !mount.alive) return fail('Юнит не найден.');
  if (rider.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (rider.owner !== mount.owner) return fail('Это чужое существо.');
  if (!hasFlag(rider.flags, 'ride')) return fail('Это существо не умеет ездить верхом.');
  if (!hasFlag(mount.flags, 'mount')) return fail('На этом существе нельзя ехать.');
  if (rider.riding != null || mount.riderId != null) return fail('Кто-то уже в седле.');
  if (rider.flying) return fail('Сначала приземлитесь.');
  if (rider.engaged) return fail('Связан боем.');
  if (rider.ap < 4) return fail('Не хватает AP.');
  const D = distance(state.width, state.height, rider.x, rider.y, mount.x, mount.y);
  if (D >= 4) return fail('Ездовое существо должно быть рядом.');
  const fromX = rider.x;
  const fromY = rider.y;
  rider.ap -= 4;
  rider.x = mount.x;
  rider.y = mount.y;
  rider.riding = mount.id;
  mount.riderId = rider.id;
  emit(state, {
    type: 'move',
    unitId: rider.id,
    fromX,
    fromY,
    toX: mount.x,
    toY: mount.y,
    path: [{ x: mount.x, y: mount.y }],
  });
  refreshEngagement(state, rider);
  refreshEngagement(state, mount);
  markExplored(state, rider.owner);
  log(state, `${rider.name} садится на ${mount.name}.`, 'info');
  return ok();
}

/** Dismount to an adjacent free cell (4 AP). */
export function dismountUnit(state: GameState, riderId: number): ActionResult {
  if (state.phase !== 'playing') return fail('Игра окончена.');
  const rider = findUnit(state, riderId);
  if (!rider || !rider.alive) return fail('Юнит не найден.');
  if (rider.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (rider.riding == null) return fail('Юнит никуда не седлал.');
  if (rider.ap < 4) return fail('Не хватает AP.');
  const mount = findUnit(state, rider.riding);
  let dest: { x: number; y: number } | null = null;
  for (let dy = -1; dy <= 1 && !dest; dy++) {
    for (let dx = -1; dx <= 1 && !dest; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = rider.x + dx;
      const ny = rider.y + dy;
      if (!inBounds(state.width, state.height, nx, ny)) continue;
      if (unitAt(state, nx, ny)) continue;
      const def = TERRAIN[cellOf(state, nx, ny)];
      if (def.moveCost === 255 || def.id === 'water') continue;
      dest = { x: nx, y: ny };
    }
  }
  if (!dest) return fail('Некуда спешиться.');
  const fromX = rider.x;
  const fromY = rider.y;
  rider.ap -= 4;
  rider.x = dest.x;
  rider.y = dest.y;
  if (mount) mount.riderId = null;
  rider.riding = null;
  emit(state, {
    type: 'move',
    unitId: rider.id,
    fromX,
    fromY,
    toX: dest.x,
    toY: dest.y,
    path: [{ x: dest.x, y: dest.y }],
  });
  refreshEngagement(state, rider);
  markExplored(state, rider.owner);
  log(state, `${rider.name} спешивается.`, 'info');
  return ok();
}

// ---------------------------------------------------------------------------
// Flight
// ---------------------------------------------------------------------------

export function fly(state: GameState, unitId: number): ActionResult {
  const unit = findUnit(state, unitId);
  if (!unit || !unit.alive) return fail('Юнит не найден.');
  if (unit.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (unit.flying) return fail('Уже летит.');
  if (unit.apFly === 0 && unit.potionType !== 5) return fail('Не умеет летать.');
  if (unit.ap < 6) return fail('Не хватает AP.');
  if (unit.engaged) return fail('Связан боем.');
  const def = TERRAIN[cellOf(state, unit.x, unit.y)];
  if (def.noTakeoff || def.id === 'vine' || def.id === 'blob' || def.id === 'fire') return fail('Здесь не взлететь.');
  const other = state.units.find((u) => u.alive && u.id !== unit.id && u.x === unit.x && u.y === unit.y);
  if (other) return fail('Клетка занята другим существом.');
  unit.flying = true;
  unit.ap -= 6;
  markExplored(state, unit.owner);
  log(state, `${unit.name} взлетает.`, 'info');
  return ok();
}

export function land(state: GameState, unitId: number): ActionResult {
  const unit = findUnit(state, unitId);
  if (!unit || !unit.alive) return fail('Юнит не найден.');
  if (unit.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (!unit.flying) return fail('Не летит.');
  if (unit.engaged) return fail('Связан боем.');
  const def = TERRAIN[cellOf(state, unit.x, unit.y)];
  if (def.noLand || def.id === 'water') return fail('Здесь нельзя приземлиться.');
  const other = state.units.find((u) => u.alive && u.id !== unit.id && u.x === unit.x && u.y === unit.y);
  if (other) return fail('Клетка занята другим существом.');
  unit.flying = false;
  markExplored(state, unit.owner);
  log(state, `${unit.name} приземляется.`, 'info');
  return ok();
}

// ---------------------------------------------------------------------------
// Spells
// ---------------------------------------------------------------------------

function freeNeighbors(state: GameState, x: number, y: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(state.width, state.height, nx, ny)) continue;
      if (unitAt(state, nx, ny)) continue;
      const def = TERRAIN[cellOf(state, nx, ny)];
      if (def.moveCost === 255 || def.id === 'water') continue;
      out.push({ x: nx, y: ny });
    }
  }
  return out;
}

function summonCreatures(state: GameState, caster: Unit, creatureId: string, count: number): number {
  const def = CREATURES[creatureId];
  if (!def) return 0;
  let spawned = 0;
  for (let i = 0; i < count; i++) {
    const free = freeNeighbors(state, caster.x, caster.y);
    if (free.length === 0) break;
    const pick = free[rollDice(state, free.length)];
    const created = makeCreature(state, def, caster.owner, pick.x, pick.y);
    emit(state, { type: 'summon', unitId: created.id, byUnitId: caster.id });
    spawned++;
  }
  return spawned;
}

function spellLos(state: GameState, caster: Unit, tx: number, ty: number): boolean {
  return spellLineOfSight(state, caster, tx, ty);
}

export function castSpell(
  state: GameState,
  unitId: number,
  spellId: string,
  tx?: number,
  ty?: number,
): ActionResult {
  if (state.phase !== 'playing') return fail('Игра окончена.');
  const caster = findUnit(state, unitId);
  if (!caster || !caster.alive) return fail('Юнит не найден.');
  if (caster.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (caster.kind !== 'wizard') return fail('Заклинания доступны только волшебникам.');
  if (isStunned(caster)) return fail('Волшебник без сознания.');
  const spell = SPELLS[spellId];
  if (!spell) return fail('Неизвестное заклинание.');
  const idx = SPELL_IDS.indexOf(spellId);
  const level = caster.spellLevels?.[idx] ?? 0;
  if (level < 1) return fail('Заклинание исчерпано.');
  if (caster.ap < 8) return fail('Не хватает AP.');
  const manaCost = spell.manaBase * (level + 1);
  if ((caster.mana ?? 0) < manaCost) return fail('Не хватает маны.');

  const hasTarget = tx !== undefined && ty !== undefined;
  const range = spellRange(spell, level);
  const needsTarget =
    spell.category === 'area' ||
    (spell.category === 'other' && spellId !== 'magic_shield');
  if (needsTarget && !hasTarget) return fail('Нужна цель.');
  let D = 0;
  if (hasTarget) {
    if (!inBounds(state.width, state.height, tx!, ty!)) return fail('Цель за пределами карты.');
    D = distance(state.width, state.height, caster.x, caster.y, tx, ty);
    if (D > range) return fail('Цель вне радиуса.');
  }

  const targetUnit = hasTarget ? unitAt(state, tx!, ty!) : undefined;

  // Validation before paying.
  switch (spell.category) {
    case 'potion': {
      if (!adjacentCauldron(state, caster)) {
        return fail('Зелья варятся только у котла — встаньте на соседнюю с котлом клетку.');
      }
      break;
    }
    case 'dragon': {
      if (!adjacentCauldron(state, caster)) return fail('Нужно стоять рядом с котлом.');
      break;
    }
    case 'other': {
      if (['magic_bolt', 'magic_lightning', 'curse', 'subversion', 'magic_attack'].includes(spellId)) {
        if (!targetUnit) return fail('Нужна цель-существо.');
        if (!spellLos(state, caster, tx!, ty!)) return fail('Цель не видна.');
      }
      if (spellId === 'magic_lightning') {
        const tdef = TERRAIN[cellOf(state, tx!, ty!)];
        if (tdef.massive) return fail('Слишком массивная цель для молнии.');
      }
      if (spellId === 'subversion') {
        if (!targetUnit) return fail('Нужна цель.');
        if (targetUnit.kind === 'wizard') return fail('Волшебника подчинить нельзя.');
        if (targetUnit.owner === caster.owner) return fail('Это союзник.');
      }
      if (spellId === 'curse' && targetUnit && targetUnit.owner === caster.owner) {
        return fail('Нельзя проклясть союзника.');
      }
      if (spellId === 'magic_attack' && !targetUnit) return fail('Целью должно быть существо.');
      if (spellId === 'teleport') {
        const free = !unitAt(state, tx!, ty!);
        const def = TERRAIN[cellOf(state, tx!, ty!)];
        if (!free || def.moveCost === 255 || (def.id === 'water' && !caster.flying)) return fail('Там нельзя появиться.');
      }
      break;
    }
    case 'area': {
      if (spellId === 'magic_fire' || spellId === 'gooey_blob') {
        // target tile only
      }
      if (spellId === 'enchant') {
        // handled below with unit at target
        if (!targetUnit) return fail('Нужна цель-существо с оружием.');
        if (targetUnit.itemInUse < 0) return fail('У цели нет оружия в руках.');
      }
      break;
    }
  }

  // Pay.
  caster.ap -= 8;
  caster.mana = (caster.mana ?? 0) - manaCost;
  caster.spellLevels![idx] = level - 1;
  emit(state, { type: 'spell', unitId: caster.id, spellId, tx, ty });

  // Apply.
  switch (spellId) {
    case 'gold_dragon':
    case 'green_dragon':
    case 'red_dragon': {
      const map: Record<string, string> = {
        gold_dragon: 'gold_dragon',
        green_dragon: 'green_dragon',
        red_dragon: 'red_dragon',
      };
      const n = summonCreatures(state, caster, map[spellId], level);
      // The dragon cauldron is consumed: the adjacent tile becomes ordinary ground.
      const cauldron = adjacentCauldron(state, caster);
      if (cauldron) state.terrain[cauldron.y * state.width + cauldron.x] = 'floor';
      log(state, `${caster.name} призывает драконов (${n}).`, 'spell');
      break;
    }
    case 'pixie':
    case 'dwarf':
    case 'goblin':
    case 'troll':
    case 'giant':
    case 'centaur':
    case 'unicorn':
    case 'pegasus':
    case 'gryphon':
    case 'elephant':
    case 'gorilla':
    case 'lion':
    case 'bear':
    case 'crocodile':
    case 'giant_bat':
    case 'harpy':
    case 'giant_spider':
    case 'zombie':
    case 'ghost':
    case 'vampire':
    case 'spectre':
    case 'demon': {
      const n = summonCreatures(state, caster, spellId, level);
      log(state, `${caster.name} призывает: ${CREATURES[spellId]?.name ?? spellId} ×${n}.`, 'spell');
      break;
    }
    case 'strength_potion':
    case 'protection_potion':
    case 'invisibility_potion':
    case 'speed_potion':
    case 'flying_potion':
    case 'super_potion':
    case 'healing_potion': {
      const potionType = spellId.endsWith('healing_potion')
        ? 7
        : idx - 24; // 25..31 -> 1..7
      caster.items.push({ defId: 'potion', strength: level, potionType });
      log(state, `${caster.name} варит зелье (тип ${potionType}, сила ${level}).`, 'spell');
      break;
    }
    case 'magic_fire': {
      const def = TERRAIN[cellOf(state, tx!, ty!)];
      if (rollDice(state, 10 - level) < def.fire) {
        state.fires.push({ x: tx!, y: ty!, owner: caster.owner, level, base: def.id });
      }
      log(state, `${caster.name} поджигает (${tx}, ${ty}).`, 'spell');
      break;
    }
    case 'gooey_blob': {
      const def = TERRAIN[cellOf(state, tx!, ty!)];
      if (rollDice(state, 10 - level) < def.blob) {
        state.blobs.push({ x: tx!, y: ty!, owner: caster.owner, level, base: def.id });
      }
      log(state, `${caster.name} разливает слизь (${tx}, ${ty}).`, 'spell');
      break;
    }
    case 'tangle_vine':
    case 'flood': {
      const radius = level + 3;
      let changed = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = tx! + dx;
          const ny = ty! + dy;
          if (!inBounds(state.width, state.height, nx, ny)) continue;
          const dd = distance(state.width, state.height, tx!, ty!, nx, ny);
          if (dd > radius) continue;
          const def = TERRAIN[cellOf(state, nx, ny)];
          if (def.moveCost === 255 || def.id === 'water' || def.id === 'vine') continue;
          // Flooding under a unit would trap a grounded unit in impassable water.
          if (spellId === 'flood' && unitAt(state, nx, ny)) continue;
          const suscept = spellId === 'tangle_vine' ? def.vine : def.flood;
          if (suscept <= 0) continue;
          if (rollDice(state, 18 - 2 * level + 2 * dd) < suscept) {
            state.terrain[ny * state.width + nx] = spellId === 'tangle_vine' ? 'vine' : 'water';
            changed++;
          }
        }
      }
      log(
        state,
        `${caster.name} ${spellId === 'tangle_vine' ? 'выпускает лозы' : 'устраивает наводнение'} (${changed} клеток).`,
        'spell',
      );
      break;
    }
    case 'enchant': {
      if (!targetUnit || targetUnit.itemInUse < 0) break;
      const it = targetUnit.items[targetUnit.itemInUse];
      const def = ITEMS[it.defId];
      if (def) {
        const magicId = `magic_${it.defId}`;
        if (ITEMS[magicId]) it.defId = magicId;
        it.enchant = level + 3;
        log(state, `${caster.name} зачаровывает ${def.name} (${targetUnit.name}).`, 'spell');
      }
      break;
    }
    case 'subversion': {
      if (!targetUnit) break;
      const roll = rollDice(state, 8 * level + 55);
      if (roll >= targetUnit.mr) {
        log(state, `${caster.name} подчиняет ${targetUnit.name}!`, 'spell');
        targetUnit.owner = caster.owner;
      } else {
        log(state, `${caster.name} не смог подчинить ${targetUnit.name}.`, 'spell');
      }
      break;
    }
    case 'curse': {
      if (!targetUnit) break;
      const roll = rollDice(state, 8 * level + 55);
      if (roll + 10 >= targetUnit.mr) {
        targetUnit.wounds = 7;
        log(state, `${targetUnit.name} проклят (7 ран).`, 'spell');
      } else {
        log(state, `${targetUnit.name} сопротивляется проклятию.`, 'spell');
      }
      break;
    }
    case 'magic_attack': {
      if (!targetUnit) break;
      const n = 8 * level + 55;
      const sameType = state.units.filter(
        (u) =>
          u.alive &&
          u.defId === targetUnit.defId &&
          distance(state.width, state.height, targetUnit.x, targetUnit.y, u.x, u.y) < 2 * level + 1,
      );
      for (const u of sameType) {
        if (rollDice(state, n) >= u.mr) {
          const r = applyDamage(state, u, 255);
          if (r.killed) {
            handleDeath(state, u, caster);
            awardKill(state, u, caster);
          }
        }
      }
      log(state, `${caster.name} поражает существ типа ${targetUnit.name}.`, 'spell');
      break;
    }
    case 'magic_bolt': {
      if (!targetUnit) break;
      const A = 4 * level + 25;
      const r = attackWithValue(state, A, targetUnit);
      log(state, `${caster.name} бьёт ${targetUnit.name} магической стрелой: ${r.damage}.`, 'spell');
      if (r.killed) {
        handleDeath(state, targetUnit, caster);
        awardKill(state, targetUnit, caster);
      }
      break;
    }
    case 'magic_lightning': {
      const A = 4 * level + 30;
      const cx = tx!;
      const cy = ty!;
      const cells = [{ x: cx, y: cy }, ...neighborCells(state, cx, cy)];
      for (const c of cells) {
        const u = unitAt(state, c.x, c.y);
        if (u && u.id !== caster.id) {
          const r = attackWithValue(state, A, u);
          if (r.damage > 0) log(state, `Молния бьёт ${u.name}: ${r.damage}.`, 'spell');
          if (r.killed) {
            handleDeath(state, u, caster);
            awardKill(state, u, caster);
          }
        }
        const def = TERRAIN[cellOf(state, c.x, c.y)];
        if (def.moveCost === 255 && def.toughness < 255 && !def.massive) {
          if (rollDice(state, 2 * A) >= def.toughness) {
            state.terrain[c.y * state.width + c.x] = 'grass';
          }
        }
      }
      break;
    }
    case 'teleport': {
      let destX = tx!;
      let destY = ty!;
      if (D >= 2 * level) {
        const n = Math.floor((D - 2 * level) / 2) + 1;
        destX = Math.max(0, Math.min(state.width - 1, destX + rollDice(state, n) - Math.floor(n / 2)));
        destY = Math.max(0, Math.min(state.height - 1, destY + rollDice(state, n) - Math.floor(n / 2)));
        const occupant = unitAt(state, destX, destY);
        const def = TERRAIN[cellOf(state, destX, destY)];
        if (occupant || def.moveCost === 255 || (def.id === 'water' && !caster.flying)) {
          log(state, `${caster.name} телепортируется неточно — точка занята.`, 'spell');
          caster.ap = 0;
          break;
        }
      }
      const oldX = caster.x;
      const oldY = caster.y;
      caster.x = destX;
      caster.y = destY;
      caster.ap = 0;
      emit(state, { type: 'teleport', unitId: caster.id, fromX: oldX, fromY: oldY, toX: destX, toY: destY });
      refreshEngagement(state, caster);
      log(state, `${caster.name} телепортируется в (${destX}, ${destY}).`, 'spell');
      if (onPortal(state, destX, destY)) {
        tryExitPortal(state, caster);
        checkVictory(state);
      }
      break;
    }
    case 'magic_eye': {
      state.magicEye = { player: caster.owner, x: tx!, y: ty!, range: 3 * level + 10 };
      log(state, `${caster.name} наблюдает с (${tx}, ${ty}).`, 'spell');
      break;
    }
    case 'magic_shield': {
      caster.shieldTurns = level + 1;
      caster.shieldBonus = Math.min(255, 4 * (level + 1) + 12);
      log(state, `${caster.name} окружает себя щитом (+${caster.shieldBonus} защиты).`, 'spell');
      break;
    }
    default:
      break;
  }
  markExplored(state, caster.owner);
  return ok();
}

// ---------------------------------------------------------------------------
// Ranged attacks (dragon breath, bows)
// ---------------------------------------------------------------------------

export function rangedAttack(state: GameState, attackerId: number, targetId: number): ActionResult {
  if (state.phase !== 'playing') return fail('Игра окончена.');
  const attacker = findUnit(state, attackerId);
  const target = findUnit(state, targetId);
  if (!attacker || !target || !attacker.alive || !target.alive) return fail('Цель недоступна.');
  if (attacker.owner !== state.currentPlayer) return fail('Не ваш ход.');
  if (attacker.owner === target.owner) return fail('Нельзя атаковать союзника.');
  const weapon = rangedAttackValue(attacker);
  if (!weapon) return fail('Нет дальнобойного оружия.');
  const D = distance(state.width, state.height, attacker.x, attacker.y, target.x, target.y);
  if (D >= weapon.range) return fail('Цель вне дальности.');
  if (attacker.ap < 8) return fail('Не хватает AP.');
  if (isUndead(target) && !weapon.magic) return fail('Обычная стрела не ранит нежить.');
  if (!spellLineOfSight(state, attacker, target.x, target.y)) return fail('Цель не видна.');
  attacker.ap -= 8;
  const r = attackWithValue(state, weapon.attack, target);
  emit(state, {
    type: 'ranged',
    attackerId: attacker.id,
    targetId: target.id,
    hit: r.damage > 0,
    damage: r.damage,
    killed: r.killed,
  });
  log(
    state,
    r.damage > 0
      ? `${attacker.name} стреляет в ${target.name}: ${r.damage} урона.`
      : `${attacker.name} стреляет в ${target.name} — мимо.`,
    'combat',
  );
  if (r.killed) {
    handleDeath(state, target, attacker);
    awardKill(state, target, attacker);
  }
  checkVictory(state);
  return ok();
}

// ---------------------------------------------------------------------------
// Artificial intelligence (simple, deterministic)
// ---------------------------------------------------------------------------

function nearestEnemy(state: GameState, unit: Unit): Unit | undefined {
  let best: Unit | undefined;
  let bestScore = Infinity;
  for (const u of state.units) {
    if (!u.alive || u.owner === unit.owner || u.owner === 0) continue;
    const D = distance(state.width, state.height, unit.x, unit.y, u.x, u.y);
    // Slightly prefer wizards (they win the scenario by leaving via the portal).
    const score = D - (u.kind === 'wizard' ? 2 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = u;
    }
  }
  return best;
}

function isHazardCell(state: GameState, x: number, y: number): boolean {
  return (
    state.fires.some((f) => f.x === x && f.y === y) ||
    state.blobs.some((b) => b.x === x && b.y === y)
  );
}

/** AI drinks potions: healing when hurt, combat potions before a fight. */
function aiUseConsumables(state: GameState, unit: Unit): void {
  const enemy = nearestEnemy(state, unit);
  const enemyNear = !!enemy && distance(state.width, state.height, unit.x, unit.y, enemy.x, enemy.y) < 10;
  if (unit.con <= Math.floor(unit.maxCon / 2) || unit.wounds >= 3) {
    const heal = unit.items.findIndex((it) => (it.potionType ?? ITEMS[it.defId]?.potion) === 7);
    if (heal >= 0 && unit.ap >= 4) useItem(state, unit.id, heal);
  }
  if (enemyNear && unit.potionTurns === 0) {
    const want = [6, 1, 2, 4];
    for (const type of want) {
      const idx = unit.items.findIndex((it) => (it.potionType ?? ITEMS[it.defId]?.potion) === type);
      if (idx >= 0 && unit.ap >= 4) {
        useItem(state, unit.id, idx);
        break;
      }
    }
  }
}

/** AI ranged attacks: bows, magic bows and dragon breath. */
function aiRanged(state: GameState, unit: Unit): boolean {
  const weapon = rangedAttackValue(unit);
  if (!weapon) return false;
  let acted = false;
  for (let shot = 0; shot < 2; shot++) {
    if (!unit.alive || unit.ap < 8) break;
    const target = nearestEnemy(state, unit);
    if (!target) break;
    const D = distance(state.width, state.height, unit.x, unit.y, target.x, target.y);
    if (D >= weapon.range || D < 4) break;
    if (isUndead(target) && !weapon.magic) break;
    if (!spellLineOfSight(state, unit, target.x, target.y)) break;
    const res = rangedAttack(state, unit.id, target.id);
    if (!res.ok) break;
    acted = true;
  }
  return acted;
}

function stepToward(state: GameState, unit: Unit, tx: number, ty: number): boolean {
  const reach = reachableTiles(state, unit);
  let bestKey: number | null = null;
  let bestD = distance(state.width, state.height, unit.x, unit.y, tx, ty);
  for (const [key, node] of reach) {
    // Do not end a move on fire or slime.
    if (isHazardCell(state, node.x, node.y)) continue;
    const D = distance(state.width, state.height, node.x, node.y, tx, ty);
    if (D < bestD) {
      bestD = D;
      bestKey = key;
    }
  }
  if (bestKey === null) return false;
  const dest = reach.get(bestKey)!;
  const res = moveUnit(state, unit.id, dest.x, dest.y);
  return res.ok;
}

/** Run the AI turn for the current player: wizards cast and attack, creatures advance. */
export function aiTakeTurn(state: GameState): void {
  if (state.phase !== 'playing') return;
  const pid = state.currentPlayer;
  const player = playerOf(state, pid);
  if (!player || !player.isAI) return;
  const units = state.units.filter((u) => u.alive && u.owner === pid);
  for (const unit of units) {
    if (!unit.alive) continue;
    if (isStunned(unit)) continue;
    // Once the portal is open, the AI wizard heads for it and leaves.
    if (unit.kind === 'wizard' && state.portal && state.portal.active) {
      const portal = state.portal;
      if (unit.x === portal.x && unit.y === portal.y) {
        tryExitPortal(state, unit);
        checkVictory(state);
        continue;
      }
      for (let step = 0; step < 12; step++) {
        if (!unit.alive || unit.engaged) break;
        if (!stepToward(state, unit, portal.x, portal.y)) break;
        if (unit.x === portal.x && unit.y === portal.y) {
          tryExitPortal(state, unit);
          checkVictory(state);
          break;
        }
      }
      continue;
    }
    const enemy = nearestEnemy(state, unit);
    if (!enemy) continue;

    // Drink potions before acting (healing or combat buffs).
    aiUseConsumables(state, unit);
    if (!unit.alive) continue;

    // Ranged weapons first (bow, magic bow, dragon breath).
    aiRanged(state, unit);
    if (!unit.alive) continue;

    // Wizard: blast visible enemies, otherwise summon some help.
    if (unit.kind === 'wizard' && unit.spellLevels) {
      for (let safety = 0; safety < 4; safety++) {
        if (!unit.alive || unit.ap < 8) break;
        const target = nearestEnemy(state, unit);
        if (!target) break;
        const D = distance(state.width, state.height, unit.x, unit.y, target.x, target.y);
        let casted = false;
        const targetTile = cellOf(state, target.x, target.y);
        const tdef = TERRAIN[targetTile];
        const spellOrder = ['magic_lightning', 'magic_bolt', 'curse'];
        if (tdef.fire > 0) spellOrder.push('magic_fire');
        if (tdef.blob > 0) spellOrder.push('gooey_blob');
        for (const spellId of spellOrder) {
          const idx = SPELL_IDS.indexOf(spellId);
          const level = unit.spellLevels[idx] ?? 0;
          if (level < 1) continue;
          const spell = SPELLS[spellId];
          const range = spellRange(spell, level);
          const cost = spell.manaBase * (level + 1);
          if (D <= range && (unit.mana ?? 0) >= cost && spellLos(state, unit, target.x, target.y)) {
            if (spellId === 'curse' && level < 2) continue;
            const res = castSpell(state, unit.id, spellId, target.x, target.y);
            if (res.ok) {
              casted = true;
              break;
            }
          }
        }
        if (!casted) break;
      }
      // Summon while far from enemies, keeping a mana reserve.
      const summonOrder = ['demon', 'spectre', 'troll', 'goblin', 'goblin', 'goblins'];
      for (const spellId of summonOrder) {
        if (!unit.alive || unit.ap < 8) break;
        const idx = SPELL_IDS.indexOf(spellId);
        const level = unit.spellLevels[idx] ?? 0;
        if (level < 1) continue;
        const spell = SPELLS[spellId];
        if (!spell || spell.category !== 'summon') continue;
        const cost = spell.manaBase * (level + 1);
        if ((unit.mana ?? 0) - cost < 40) continue;
        const res = castSpell(state, unit.id, spellId);
        if (res.ok) break;
      }
    }

    // Melee if adjacent.
    let target = nearestEnemy(state, unit);
    if (target && distance(state.width, state.height, unit.x, unit.y, target.x, target.y) < 4) {
      if (unit.ap >= 8 && unit.stamina >= 8) {
        const res = melee(state, unit.id, target.id);
        if (res.ok) continue;
      }
    }

    // Move toward the enemy (or the portal when it is open).
    for (let step = 0; step < 8; step++) {
      target = nearestEnemy(state, unit);
      if (!target) break;
      if (distance(state.width, state.height, unit.x, unit.y, target.x, target.y) < 4) break;
      const moved = stepToward(state, unit, target.x, target.y);
      if (!moved) break;
    }
  }
  // End the AI turn automatically.
  if (state.phase === 'playing') endTurn(state);
}

// ---------------------------------------------------------------------------
// Neutral (owner 0) creatures: passive until they see a player's unit
// ---------------------------------------------------------------------------

/** Whether a neutral creature can see a living non-neutral unit. */
function neutralCanSee(state: GameState, observer: Unit, target: Unit): boolean {
  if (!target.alive || target.owner === 0) return false;
  if (!canSeeUnit(state, observer, target)) return false;
  const D = distance(state.width, state.height, observer.x, observer.y, target.x, target.y);
  if (D < 4) return true;
  if (observer.flying) {
    if (TERRAIN[cellOf(state, target.x, target.y)].indoor) return false;
    return hasLineOfSight(state, observer.x, observer.y, target.x, target.y, 16);
  }
  return hasLineOfSight(state, observer.x, observer.y, target.x, target.y, 1);
}

/** Closest visible non-neutral unit for a neutral creature. */
function nearestVisibleTarget(state: GameState, unit: Unit): Unit | undefined {
  let best: Unit | undefined;
  let bestScore = Infinity;
  for (const u of state.units) {
    if (!u.alive || u.owner === 0) continue;
    if (!neutralCanSee(state, unit, u)) continue;
    const D = distance(state.width, state.height, unit.x, unit.y, u.x, u.y);
    // Prefer wizards slightly: removing them decides the scenario.
    const score = D - (u.kind === 'wizard' ? 2 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = u;
    }
  }
  return best;
}

/** Move a neutral creature toward a target (no turn-ownership check). */
function stepTowardNeutral(state: GameState, unit: Unit, tx: number, ty: number): boolean {
  const reach = reachableTiles(state, unit);
  let bestKey: number | null = null;
  let bestD = distance(state.width, state.height, unit.x, unit.y, tx, ty);
  for (const [key, node] of reach) {
    if (isHazardCell(state, node.x, node.y)) continue;
    const D = distance(state.width, state.height, node.x, node.y, tx, ty);
    if (D < bestD) {
      bestD = D;
      bestKey = key;
    }
  }
  if (bestKey === null) return false;
  const dest = reach.get(bestKey)!;
  return moveUnitCore(state, unit, dest.x, dest.y).ok;
}

/** Neutral creatures act at the end of the round only when they see someone. */
export function neutralTakeTurn(state: GameState): void {
  if (state.phase !== 'playing') return;
  const neutrals = state.units.filter((u) => u.alive && u.owner === 0);
  if (neutrals.length === 0) return;

  // Refresh AP/stamina for the neutral phase.
  for (const u of neutrals) {
    const maxAp = u.flying ? (u.apFly > 0 ? u.apFly : u.apGround * 2) : u.apGround;
    u.ap = maxAp;
    u.stamina = Math.min(u.maxStamina, u.stamina + Math.floor(u.maxStamina / 6));
    u.engaged = false;
  }

  for (const unit of neutrals) {
    if (!unit.alive || state.phase !== 'playing') continue;
    if (isStunned(unit)) continue;
    // Peaceful mission NPCs (monks, civilians, envoys) never attack.
    if (unit.tag && ['monk', 'civilian', 'envoy', 'ambassador'].includes(unit.tag)) continue;
    const first = nearestVisibleTarget(state, unit);
    if (!first) continue;

    const tryAttack = (target: Unit): boolean => {
      const D = distance(state.width, state.height, unit.x, unit.y, target.x, target.y);
      if (D >= 4 || unit.ap < 8 || unit.stamina < 8) return false;
      return meleeCore(state, unit, target).ok;
    };

    // Attack immediately if someone is already adjacent.
    if (tryAttack(first)) continue;
    if (!unit.alive) continue;

    // Otherwise close in on the visible target, then strike.
    for (let step = 0; step < 8; step++) {
      if (!unit.alive || state.phase !== 'playing') break;
      const target = nearestVisibleTarget(state, unit);
      if (!target) break;
      const D = distance(state.width, state.height, unit.x, unit.y, target.x, target.y);
      if (D < 4) break;
      if (!stepTowardNeutral(state, unit, target.x, target.y)) break;
    }
    const after = nearestVisibleTarget(state, unit);
    if (after && unit.alive) tryAttack(after);
  }
}

/** Visible terrain for the current player (fog of war helper). */
export function terrainCharAt(state: GameState, x: number, y: number): string {
  return TERRAIN_TO_CHAR[cellOf(state, x, y)];
}
