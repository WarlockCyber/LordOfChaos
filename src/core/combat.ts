import { ITEMS } from './items';
import { createRng, type Rng } from './rng';
import { TERRAIN } from './terrain';
import { cellOf } from './visibility';
import type { GameState, Unit } from './types';
import { hasFlag } from './creatures';

function rngFor(state: GameState): Rng {
  state.rngCounter += 1;
  return createRng((state.seed ^ (state.rngCounter * 0x9e3779b1)) >>> 0);
}

export function itemDef(unit: Unit, index: number) {
  if (index < 0 || index >= unit.items.length) return undefined;
  return ITEMS[unit.items[index].defId];
}

function isMagicItem(defId: string): boolean {
  return defId.startsWith('magic_');
}

function conRatio(unit: Unit): number {
  const ratio = Math.floor(unit.maxCon / Math.max(1, unit.con));
  return ratio < 1 ? 1 : ratio;
}

export function effectiveCombat(unit: Unit): number {
  let basis = unit.combat;
  if (unit.potionType === 1 || unit.potionType === 6) basis += 20;
  if (hasFlag(unit.flags, 'weapons') && unit.itemInUse >= 0) {
    const def = itemDef(unit, unit.itemInUse);
    if (def && def.usable && !def.ranged) basis += def.combat;
  }
  return Math.max(1, Math.floor(basis / conRatio(unit)));
}

export function effectiveDefence(unit: Unit): number {
  let basis = unit.defence;
  if (unit.potionType === 2 || unit.potionType === 6) basis += 25;
  if (hasFlag(unit.flags, 'weapons')) {
    let best = 0;
    for (const it of unit.items) {
      const def = ITEMS[it.defId];
      if (def && def.usable && def.defence > best) best = def.defence;
    }
    basis += best;
  }
  if (unit.kind === 'wizard' && unit.shieldTurns > 0) basis += unit.shieldBonus;
  return Math.max(1, Math.floor(basis / conRatio(unit)));
}

/** Ranged attack value for a dragon or bow. */
export function rangedAttackValue(unit: Unit): { range: number; attack: number; magic: boolean } | null {
  if (unit.defId === 'gold_dragon' || unit.defId === 'green_dragon' || unit.defId === 'red_dragon') {
    return { range: 12, attack: 35, magic: true };
  }
  if (unit.itemInUse >= 0) {
    const def = itemDef(unit, unit.itemInUse);
    if (def?.ranged) {
      if (def.id === 'magic_bow') return { range: 22, attack: 30, magic: true };
      if (def.id === 'bow') return { range: 16, attack: 15, magic: false };
    }
  }
  return null;
}

export function rollDamage(state: GameState, attackValue: number, target: Unit): number {
  const rng = rngFor(state);
  const max = Math.min(255, 2 * (attackValue + 1));
  const roll = rng.int(max);
  const dmg = roll - effectiveDefence(target);
  return dmg > 0 ? dmg : 0;
}

export function isUndead(unit: Unit): boolean {
  return hasFlag(unit.flags, 'undead');
}

/** Undead only take damage from undead, magic weapons (except bows) or spells. */
export function meleeCanHurt(attacker: Unit, target: Unit): boolean {
  if (!isUndead(target)) return true;
  if (isUndead(attacker)) return true;
  if (attacker.defId.includes('dragon')) return true;
  if (attacker.itemInUse >= 0) {
    const it = attacker.items[attacker.itemInUse];
    const def = ITEMS[it.defId];
    if (def && isMagicItem(it.defId) && !def.ranged) return true;
  }
  return false;
}

export interface DamageResult {
  damage: number;
  killed: boolean;
  wound: boolean;
}

/**
 * Apply damage to a unit: constitution drops, wounds are added when a single
 * hit exceeds 25% of max constitution. Returns what happened.
 */
export function applyDamage(state: GameState, target: Unit, damage: number): DamageResult {
  let result: DamageResult = { damage: 0, killed: false, wound: false };
  if (damage <= 0 || !target.alive) return result;
  target.con -= damage;
  result.damage = damage;
  if (target.con <= 0) {
    target.con = 0;
    result.killed = true;
    killUnit(state, target);
    state.events.push({ type: 'damage', unitId: target.id, amount: damage, killed: true });
    return result;
  }
  state.events.push({ type: 'damage', unitId: target.id, amount: damage, killed: false });
  if (damage > Math.floor(target.maxCon / 4) && target.wounds < 7) {
    target.wounds += 1;
    result.wound = true;
  }
  return result;
}

export function killUnit(state: GameState, target: Unit): void {
  target.alive = false;
  state.events.push({ type: 'death', unitId: target.id });
  // Drop carried items on the tile.
  for (const it of target.items) {
    state.droppedItems.push({ ...it, x: target.x, y: target.y });
  }
  target.items = [];
  target.itemInUse = -1;
}

export interface MeleeResult {
  hit: boolean;
  damage: number;
  killed: boolean;
  wound: boolean;
  counter?: { hit: boolean; damage: number; killed: boolean; wound: boolean };
  blocked: boolean;
}

export function meleeAttack(
  state: GameState,
  attacker: Unit,
  defender: Unit,
  counter = true,
): MeleeResult {
  const res: MeleeResult = { hit: false, damage: 0, killed: false, wound: false, blocked: false };
  if (!attacker.alive || !defender.alive) return res;
  if (!meleeCanHurt(attacker, defender)) {
    res.blocked = true;
    return res;
  }
  // Attacker pays 8 AP and 8 stamina.
  if (attacker.ap < 8 || attacker.stamina < 8) return res;
  attacker.ap -= 8;
  attacker.stamina -= 8;
  attacker.spent += 1;
  const dmg = rollDamage(state, effectiveCombat(attacker), defender);
  res.damage = dmg;
  res.hit = dmg > 0;
  if (dmg > 0) {
    const r = applyDamage(state, defender, dmg);
    res.killed = r.killed;
    res.wound = r.wound;
  }
  // Counter-attack: defender needs >= 4 AP and >= 4 stamina.
  if (counter && !res.killed && defender.alive && defender.ap >= 4 && defender.stamina >= 4) {
    if (meleeCanHurt(defender, attacker)) {
      defender.ap -= 4;
      defender.stamina -= 4;
      const cdmg = rollDamage(state, effectiveCombat(defender), attacker);
      const cr = cdmg > 0 ? applyDamage(state, attacker, cdmg) : { killed: false, wound: false };
      res.counter = {
        hit: cdmg > 0,
        damage: cdmg,
        killed: cr.killed,
        wound: cr.wound,
      };
    }
  }
  return res;
}

/** Ranged/spell-like attack: RND(min(255, 2*(A+1))) - Defence_eff. */
export function attackWithValue(state: GameState, attackValue: number, target: Unit): DamageResult {
  const dmg = rollDamage(state, attackValue, target);
  if (dmg <= 0) return { damage: 0, killed: false, wound: false };
  return applyDamage(state, target, dmg);
}

/** Melee against impassable terrain: RND(2*Combat_eff) >= toughness (costs 6 AP + 6 stamina). */
export function smashTerrain(state: GameState, unit: Unit, x: number, y: number): boolean {
  const def = TERRAIN[cellOf(state, x, y)];
  if (def.moveCost !== 255) return false;
  if (unit.ap < 6 || unit.stamina < 6) return false;
  const combat = effectiveCombat(unit);
  if (1.5 * combat < def.toughness) return false;
  unit.ap -= 6;
  unit.stamina -= 6;
  const rng = rngFor(state);
  if (rng.int(2 * combat) >= def.toughness && def.id !== 'wall') {
    state.terrain[y * state.width + x] = def.id === 'vine' ? 'grass' : 'grass';
    return true;
  }
  return false;
}
