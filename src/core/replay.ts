// Deterministic replays for regression tests.
//
// A replay is the scenario setup (id/seed/players/design) plus the ordered
// list of player actions. Running it again on a fresh createGame reproduces
// the same GameState because the RNG is seeded and every action is applied
// through the public rules functions.
import { createGame, endTurn, moveUnit, melee, rangedAttack, castSpell, pickUp, dropItem, useItem, fly, land, attackTerrain, mountUnit, dismountUnit, type ActionResult } from './state';
import type { GameState } from './types';
import type { DesignState } from './designer';

export type ReplayAction =
  | { type: 'move'; unitId: number; x: number; y: number }
  | { type: 'melee'; attackerId: number; targetId: number }
  | { type: 'ranged'; attackerId: number; targetId: number }
  | { type: 'cast'; unitId: number; spellId: string; x?: number; y?: number }
  | { type: 'pickUp'; unitId: number }
  | { type: 'useItem'; unitId: number; index: number }
  | { type: 'dropItem'; unitId: number; index: number }
  | { type: 'fly'; unitId: number }
  | { type: 'land'; unitId: number }
  | { type: 'attackTerrain'; unitId: number; x: number; y: number }
  | { type: 'mount'; riderId: number; mountId: number }
  | { type: 'dismount'; riderId: number }
  | { type: 'endTurn' };

export interface Replay {
  version: 1;
  scenarioId: string;
  seed: number;
  players: number;
  ai?: boolean;
  design?: DesignState;
  actions: ReplayAction[];
}

export function applyReplayAction(state: GameState, action: ReplayAction): ActionResult {
  switch (action.type) {
    case 'move':
      return moveUnit(state, action.unitId, action.x, action.y);
    case 'melee':
      return melee(state, action.attackerId, action.targetId);
    case 'ranged':
      return rangedAttack(state, action.attackerId, action.targetId);
    case 'cast':
      return castSpell(state, action.unitId, action.spellId, action.x, action.y);
    case 'pickUp':
      return pickUp(state, action.unitId);
    case 'useItem':
      return useItem(state, action.unitId, action.index);
    case 'dropItem':
      return dropItem(state, action.unitId, action.index);
    case 'fly':
      return fly(state, action.unitId);
    case 'land':
      return land(state, action.unitId);
    case 'attackTerrain':
      return attackTerrain(state, action.unitId, action.x, action.y);
    case 'mount':
      return mountUnit(state, action.riderId, action.mountId);
    case 'dismount':
      return dismountUnit(state, action.riderId);
    case 'endTurn':
      endTurn(state);
      return { ok: true };
  }
}

export function createReplay(
  scenarioId: string,
  seed: number,
  players: number,
  actions: ReplayAction[] = [],
  options: { ai?: boolean; design?: DesignState } = {},
): Replay {
  return {
    version: 1,
    scenarioId,
    seed,
    players,
    ai: options.ai,
    design: options.design,
    actions,
  };
}

export function runReplay(replay: Replay): GameState {
  const state = createGame(replay.scenarioId, replay.seed, {
    players: replay.players,
    ai: replay.ai,
    design: replay.design,
  });
  for (const action of replay.actions) {
    applyReplayAction(state, action);
    if (state.phase === 'gameOver') break;
  }
  return state;
}

export interface ReplayRecorder {
  actions: ReplayAction[];
  toReplay(scenarioId: string, seed: number, players: number, options?: { ai?: boolean; design?: DesignState }): Replay;
}

export function createRecorder(): ReplayRecorder {
  const actions: ReplayAction[] = [];
  return {
    actions,
    toReplay(scenarioId, seed, players, options = {}) {
      return createReplay(scenarioId, seed, players, [...actions], options);
    },
  };
}

/** Record and immediately apply one action. */
export function recordAndApply(state: GameState, recorder: ReplayRecorder, action: ReplayAction): ActionResult {
  recorder.actions.push(action);
  return applyReplayAction(state, action);
}

/** Compact fingerprint for comparing two states in replay tests. */
export function stateFingerprint(state: GameState): string {
  return JSON.stringify({
    scenarioId: state.scenarioId,
    seed: state.seed,
    turn: state.turn,
    currentPlayer: state.currentPlayer,
    phase: state.phase,
    winner: state.winner,
    rngCounter: state.rngCounter,
    terrain: state.terrain,
    units: state.units.map((u) => [
      u.id, u.x, u.y, u.owner, u.alive, u.ap, u.stamina, u.con, u.wounds, u.mana ?? null,
      u.flying, u.invisible, u.potionType, u.potionTurns, u.shieldTurns, u.riding ?? null,
    ]),
    players: state.players.map((p) => [p.id, p.score, p.exited, p.wizardId]),
    fires: state.fires,
    blobs: state.blobs,
    droppedItems: state.droppedItems,
    portal: state.portal,
  });
}
