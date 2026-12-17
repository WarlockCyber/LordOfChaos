import { describe, expect, it } from 'vitest';
import {
  DESIGN_XP,
  STAT_RULES,
  createDesign,
  designRemaining,
  designSpent,
  raiseStat,
  lowerStat,
  canRaiseStat,
  raiseSpell,
  lowerSpell,
  spellRaiseCost,
  statRaiseCost,
  resetDesign,
} from '../src/core/designer';
import { SPELL_IDS, SPELLS } from '../src/core/spells';
import { createGame } from '../src/core/state';

describe('wizard designer', () => {
  it('starts with zero spent and 600 XP available', () => {
    const d = createDesign();
    expect(designSpent(d)).toBe(0);
    expect(designRemaining(d)).toBe(DESIGN_XP);
    expect(d.stats.mana).toBe(80);
    expect(d.stats.ap).toBe(34);
    expect(d.stats.combat).toBe(5);
    expect(d.stats.mr).toBe(70);
  });

  it('uses the original attribute cost formula floor(current / divisor)', () => {
    const d = createDesign();
    const mana = STAT_RULES.find((r) => r.key === 'mana')!;
    expect(statRaiseCost(mana, 80)).toBe(8);
    raiseStat(d, 'mana');
    expect(d.stats.mana).toBe(81);
    expect(designSpent(d)).toBe(8);
    raiseStat(d, 'mana');
    expect(designSpent(d)).toBe(8 + 8);
    expect(statRaiseCost(mana, 81)).toBe(8);
    lowerStat(d, 'mana');
    expect(d.stats.mana).toBe(81);
    expect(designSpent(d)).toBe(8);
    lowerStat(d, 'mana');
    expect(d.stats.mana).toBe(80);
    expect(designSpent(d)).toBe(0);
  });

  it('combat 5→6 costs floor(5/2)=2', () => {
    const d = createDesign();
    raiseStat(d, 'combat');
    expect(d.stats.combat).toBe(6);
    expect(designSpent(d)).toBe(2);
  });

  it('does not allow lowering below the starting value or raising above max', () => {
    const d = createDesign();
    expect(canRaiseStat(d, 'ap')).toBe(true);
    raiseStat(d, 'ap');
    expect(lowerStat(d, 'mana')).toBe(false);
    const ap = STAT_RULES.find((r) => r.key === 'ap')!;
    for (let i = 0; i < 20; i++) raiseStat(d, 'ap');
    expect(d.stats.ap).toBe(ap.max);
    expect(canRaiseStat(d, 'ap')).toBe(false);
  });

  it('spell levels cost xpBase + xpStep * L and cap at 8', () => {
    const d = createDesign();
    const goblinIdx = SPELL_IDS.indexOf('goblin');
    expect(spellRaiseCost(SPELLS.goblin, 0)).toBe(7);
    expect(spellRaiseCost(SPELLS.goblin, 1)).toBe(10);
    expect(raiseSpell(d, goblinIdx)).toBe(true);
    expect(d.spellLevels[goblinIdx]).toBe(1);
    expect(designSpent(d)).toBe(7);
    raiseSpell(d, goblinIdx);
    expect(designSpent(d)).toBe(17);
    lowerSpell(d, goblinIdx);
    expect(d.spellLevels[goblinIdx]).toBe(1);
    expect(designSpent(d)).toBe(7);
  });

  it('cannot spend more than 600 XP', () => {
    const d = createDesign();
    let guard = 0;
    while (guard++ < 500) {
      const raised = STAT_RULES.some((r) => raiseStat(d, r.key));
      if (!raised) break;
    }
    expect(designSpent(d)).toBeLessThanOrEqual(DESIGN_XP);
    expect(designRemaining(d)).toBeGreaterThanOrEqual(0);
    expect(designRemaining(d)).toBeGreaterThanOrEqual(0);
  });

  it('resetDesign restores the starting state', () => {
    const d = createDesign();
    raiseStat(d, 'mana');
    raiseSpell(d, 5);
    resetDesign(d);
    expect(designSpent(d)).toBe(0);
    expect(d.spellLevels.every((l) => l === 0)).toBe(true);
  });

  it('createGame applies the design to player 1 only', () => {
    const d = createDesign();
    raiseStat(d, 'mana');
    raiseStat(d, 'combat');
    raiseSpell(d, SPELL_IDS.indexOf('goblin'));
    raiseSpell(d, SPELL_IDS.indexOf('goblin'));
    raiseSpell(d, SPELL_IDS.indexOf('magic_bolt'));
    const s = createGame('many_coloured_land', 5, { players: 2, design: d });
    const w1 = s.units.find((u) => u.owner === 1 && u.kind === 'wizard')!;
    const w2 = s.units.find((u) => u.owner === 2 && u.kind === 'wizard')!;
    expect(w1.maxMana).toBe(81);
    expect(w1.combat).toBe(6);
    expect(w1.spellLevels![SPELL_IDS.indexOf('goblin')]).toBe(2);
    expect(w1.spellLevels![SPELL_IDS.indexOf('magic_bolt')]).toBe(1);
    expect(w2.spellLevels![SPELL_IDS.indexOf('magic_bolt')]).toBe(3);
  });
});
