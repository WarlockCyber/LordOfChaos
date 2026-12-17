import { SPELL_IDS, SPELLS } from './spells';
import type { SpellDef } from './types';

// Wizard designer (original: 600 XP split across attributes and spell levels).
// Raising an attribute costs floor(current / divisor) XP; lowering refunds the
// cost of the new value. Raising a spell from L to L+1 costs xpBase + xpStep*L.

export const DESIGN_XP = 600;

export interface StatRule {
  key: 'mana' | 'ap' | 'stamina' | 'con' | 'combat' | 'defence' | 'mr';
  label: string;
  start: number;
  max: number;
  divisor: number;
}

export const STAT_RULES: StatRule[] = [
  { key: 'mana', label: 'Мана', start: 80, max: 200, divisor: 10 },
  { key: 'ap', label: 'Очки действий', start: 34, max: 40, divisor: 4 },
  { key: 'stamina', label: 'Выносливость', start: 34, max: 90, divisor: 8 },
  { key: 'con', label: 'Конституция', start: 34, max: 90, divisor: 10 },
  { key: 'combat', label: 'Боевые навыки', start: 5, max: 30, divisor: 2 },
  { key: 'defence', label: 'Защита', start: 5, max: 30, divisor: 2 },
  { key: 'mr', label: 'Сопротивление магии', start: 70, max: 100, divisor: 16 },
];

export interface DesignState {
  stats: Record<StatRule['key'], number>;
  /** Current spell levels 0..8. */
  spellLevels: number[];
  /** Total XP budget; defaults to DESIGN_XP for a fresh wizard, and grows in a campaign. */
  budget?: number;
}

export function createDesign(budget = DESIGN_XP): DesignState {
  const stats = {} as Record<StatRule['key'], number>;
  for (const r of STAT_RULES) stats[r.key] = r.start;
  return { stats, spellLevels: new Array(45).fill(0), budget };
}

export function statRaiseCost(rule: StatRule, current: number): number {
  return Math.floor(current / rule.divisor);
}

export function statLowerRefund(rule: StatRule, current: number): number {
  return Math.floor((current - 1) / rule.divisor);
}

export function spellRaiseCost(spell: SpellDef, currentLevel: number): number {
  return spell.xpBase + spell.xpStep * currentLevel;
}

export function designSpent(d: DesignState): number {
  let spent = 0;
  for (const r of STAT_RULES) {
    for (let v = r.start; v < d.stats[r.key]; v++) spent += statRaiseCost(r, v);
  }
  for (let i = 0; i < 45; i++) {
    for (let l = 0; l < d.spellLevels[i]; l++) spent += spellRaiseCost(SPELLS[SPELL_IDS[i]], l);
  }
  return spent;
}

export function designBudget(d: DesignState): number {
  return d.budget ?? DESIGN_XP;
}

export function designRemaining(d: DesignState): number {
  return designBudget(d) - designSpent(d);
}

export function canRaiseStat(d: DesignState, key: StatRule['key']): boolean {
  const rule = STAT_RULES.find((r) => r.key === key);
  if (!rule) return false;
  const cur = d.stats[key];
  if (cur >= rule.max) return false;
  return designRemaining(d) >= statRaiseCost(rule, cur);
}

export function raiseStat(d: DesignState, key: StatRule['key']): boolean {
  if (!canRaiseStat(d, key)) return false;
  d.stats[key] += 1;
  return true;
}

export function canLowerStat(d: DesignState, key: StatRule['key']): boolean {
  const rule = STAT_RULES.find((r) => r.key === key);
  if (!rule) return false;
  return d.stats[key] > rule.start;
}

export function lowerStat(d: DesignState, key: StatRule['key']): boolean {
  const rule = STAT_RULES.find((r) => r.key === key);
  if (!rule || !canLowerStat(d, key)) return false;
  d.stats[key] -= 1;
  return true;
}

export function canRaiseSpell(d: DesignState, index: number): boolean {
  const level = d.spellLevels[index] ?? 0;
  if (level >= 8) return false;
  return designRemaining(d) >= spellRaiseCost(SPELLS[SPELL_IDS[index]], level);
}

export function raiseSpell(d: DesignState, index: number): boolean {
  if (!canRaiseSpell(d, index)) return false;
  d.spellLevels[index] += 1;
  return true;
}

export function canLowerSpell(d: DesignState, index: number): boolean {
  return (d.spellLevels[index] ?? 0) > 0;
}

export function lowerSpell(d: DesignState, index: number): boolean {
  if (!canLowerSpell(d, index)) return false;
  d.spellLevels[index] -= 1;
  return true;
}

export function resetDesign(d: DesignState): void {
  const fresh = createDesign(designBudget(d));
  d.stats = fresh.stats;
  d.spellLevels = fresh.spellLevels;
  d.budget = fresh.budget;
}

/** Clone a design (used to hand the campaign wizard to a new scenario). */
export function cloneDesign(d: DesignState): DesignState {
  return {
    stats: { ...d.stats },
    spellLevels: [...d.spellLevels],
    budget: designBudget(d),
  };
}

/**
 * A balanced default spellbook for a fresh wizard (171 of 600 XP spent):
 * the player can then invest the rest in the designer.
 */
export const PRESET_SPELLS: Record<string, number> = {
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

export function presetDesign(): DesignState {
  const d = createDesign();
  for (const [id, lvl] of Object.entries(PRESET_SPELLS)) {
    const index = SPELL_IDS.indexOf(id);
    if (index < 0) continue;
    for (let k = 0; k < lvl; k++) raiseSpell(d, index);
  }
  return d;
}
