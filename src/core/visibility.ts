import { distance } from './map';
import { TERRAIN } from './terrain';
import type { GameState, Unit } from './types';

export { distance };

export interface Pos {
  x: number;
  y: number;
}

export function cellOf(state: GameState, x: number, y: number) {
  const w = state.width;
  const h = state.height;
  const wx = ((x % w) + w) % w;
  const wy = ((y % h) + h) % h;
  return state.terrain[wy * w + wx];
}

export function unitAt(state: GameState, x: number, y: number): Unit | undefined {
  return state.units.find((u) => u.alive && u.x === x && u.y === y);
}

/** Line-of-sight mask: 1 = blocks ground LOS, 16 = blocks lines with an airborne side. */
export type LosMask = 1 | 16;

/**
 * Line from (x0,y0) to (x1,y1) on the torus, checking intermediate cells
 * (start and target excluded) against the LOS criteria. Mirrors the original
 * Bresenham-style routine.
 */
export function hasLineOfSight(
  state: GameState,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  mask: LosMask = 1,
): boolean {
  let ax = x0;
  let ay = y0;
  // Shortest wrapped delta.
  const dx = ((x1 - x0 + state.width * 1.5) % state.width) - state.width * 0.5;
  const dy = ((y1 - y0 + state.height * 1.5) % state.height) - state.height * 0.5;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const cells: Pos[] = [];
  if (adx >= ady) {
    const major = Math.round(adx);
    const minor = Math.round(ady);
    let err = major >> 1;
    for (let i = 0; i < major; i++) {
      ax += sx;
      err -= minor;
      if (err < 0) {
        ay += sy;
        err += major;
      }
      cells.push({ x: ax, y: ay });
    }
  } else {
    const major = Math.round(ady);
    const minor = Math.round(adx);
    let err = major >> 1;
    for (let i = 0; i < major; i++) {
      ay += sy;
      err -= minor;
      if (err < 0) {
        ax += sx;
        err += major;
      }
      cells.push({ x: ax, y: ay });
    }
  }
  // Exclude the target cell.
  cells.pop();
  for (const c of cells) {
    const def = TERRAIN[cellOf(state, c.x, c.y)];
    if (mask === 1 && def.blocksLos) return false;
    if (mask === 16 && def.airBlock) return false;
  }
  return true;
}

/** Vision range: 19 on the ground, 23 while flying. */
export function visionRange(unit: Unit): number {
  return unit.flying ? 23 : 19;
}

export function inVisionRange(unit: Unit, x: number, y: number, state: GameState): boolean {
  const R = visionRange(unit);
  const ax = Math.abs(unit.x - x);
  const ay = Math.abs(unit.y - y);
  const dx = Math.min(ax, state.width - ax);
  const dy = Math.min(ay, state.height - ay);
  if (2 * dx >= R || 2 * dy >= R) return false;
  return 2 * Math.max(dx, dy) + Math.min(dx, dy) < R;
}

/** Whether observer can see the target unit (or its tile). */
export function canSeeUnit(
  state: GameState,
  observer: Unit,
  target: Unit,
  eyePos?: Pos | null,
): boolean {
  if (!target.alive) return false;
  const ox = eyePos?.x ?? observer.x;
  const oy = eyePos?.y ?? observer.y;
  const observerFlying = eyePos ? false : observer.flying;
  if (eyePos) {
    // Magic Eye: range handled by caller.
  } else if (!inVisionRange(observer, target.x, target.y, state)) {
    return false;
  }
  if (eyePos) {
    const ax = Math.abs(ox - target.x);
    const ay = Math.abs(oy - target.y);
    const dx = Math.min(ax, state.width - ax);
    const dy = Math.min(ay, state.height - ay);
    if (2 * Math.max(dx, dy) + Math.min(dx, dy) >= 3 * 1 + 10) {
      // caller passes eye range through eyePos only for magic eye; see below
    }
  }
  // Invisible creatures are visible only to their owner, unless Magic Eye.
  if (target.invisible && target.owner !== observer.owner && !eyePos) {
    return false;
  }
  if (target.flying !== observerFlying) {
    const tDef = TERRAIN[cellOf(state, target.x, target.y)];
    if (observerFlying) {
      // Flying observer cannot see ground targets on indoor tiles.
      if (tDef.indoor) return false;
    } else {
      // Ground observer on indoor tile cannot see the other elevation.
      const oDef = TERRAIN[cellOf(state, ox, oy)];
      if (oDef.indoor) return false;
    }
  }
  return true;
}

/** Line-of-sight rule for casting/attacks, including elevation. */
export function spellLineOfSight(
  state: GameState,
  caster: Unit,
  tx: number,
  ty: number,
): boolean {
  const D = distance(state.width, state.height, caster.x, caster.y, tx, ty);
  if (D < 4) return true;
  const tDef = TERRAIN[cellOf(state, tx, ty)];
  if (!caster.flying) {
    // Ground caster: ground LOS to the target tile.
    return hasLineOfSight(state, caster.x, caster.y, tx, ty, 1);
  }
  if (tDef.indoor || tDef.canopy) return false;
  return hasLineOfSight(state, caster.x, caster.y, tx, ty, 16);
}

/** Units visible to the given player. */
export function visibleUnits(state: GameState, playerId: number): Unit[] {
  const result: Unit[] = [];
  const observers = state.units.filter((u) => u.alive && u.owner === playerId);
  for (const t of state.units) {
    if (!t.alive) continue;
    if (t.owner === playerId) {
      result.push(t);
      continue;
    }
    if (observers.some((o) => canSeeUnit(state, o, t))) result.push(t);
  }
  return result;
}

/** Tiles visible to the given player (for fog of war). */
export function visibleTiles(state: GameState, playerId: number): Set<number> {
  const seen = new Set<number>();
  for (const o of state.units) {
    if (!o.alive || o.owner !== playerId) continue;
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        if (!inVisionRange(o, x, y, state)) continue;
        const D = distance(state.width, state.height, o.x, o.y, x, y);
        if (D >= 4 && !o.flying && !hasLineOfSight(state, o.x, o.y, x, y, 1)) continue;
        const def = TERRAIN[cellOf(state, x, y)];
        if (o.flying && def.indoor) continue;
        seen.add(y * state.width + x);
      }
    }
  }
  return seen;
}


/** Currently visible cells for a player, including the active Magic Eye. */
export function liveVisionTiles(state: GameState, playerId: number): Set<number> {
  const seen = visibleTiles(state, playerId);
  const eye = state.magicEye && state.magicEye.player === playerId ? state.magicEye : null;
  if (eye) {
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        if (distance(state.width, state.height, eye.x, eye.y, x, y) <= eye.range) {
          seen.add(y * state.width + x);
        }
      }
    }
  }
  return seen;
}

/** Remember everything the player can currently see (explored map memory). */
export function markExplored(state: GameState, playerId: number): void {
  if (!Array.isArray(state.explored)) state.explored = [];
  const current = liveVisionTiles(state, playerId);
  if (current.size === 0) return;
  const known = state.explored[playerId];
  const set = new Set<number>(known ?? []);
  let changed = !known;
  for (const idx of current) {
    if (!set.has(idx)) {
      set.add(idx);
      changed = true;
    }
  }
  if (changed) state.explored[playerId] = [...set].sort((a, b) => a - b);
}

/** All map cells the player has discovered (or can see right now). */
export function exploredTiles(state: GameState, playerId: number): Set<number> {
  const seen = new Set<number>(state.explored?.[playerId] ?? []);
  for (const idx of liveVisionTiles(state, playerId)) seen.add(idx);
  return seen;
}
