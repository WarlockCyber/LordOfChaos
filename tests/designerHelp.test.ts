import { describe, expect, it } from 'vitest';
import { STAT_RULES } from '../src/core/designer';
import { STAT_HELP, statHelp, spellHelp } from '../src/core/designerHelp';
import { SPELL_IDS, SPELLS } from '../src/core/spells';

function fact(entry: { facts: { label: string; value: string }[] }, label: string): string {
  return entry.facts.find((f) => f.label === label)?.value ?? '';
}

describe('wizard designer help', () => {
  it('has help for every designer stat', () => {
    for (const rule of STAT_RULES) {
      expect(STAT_HELP[rule.key]?.summary.length).toBeGreaterThan(0);
      expect(STAT_HELP[rule.key]?.notes.length).toBeGreaterThan(0);
      const entry = statHelp(rule.key, rule.start);
      expect(entry.title).toBe(rule.label);
      expect(fact(entry, 'Старт / максимум')).toBe(`${rule.start} / ${rule.max}`);
      expect(fact(entry, 'Текущее значение')).toBe(String(rule.start));
    }
  });

  it('shows the real raise cost for the current stat value', () => {
    const mana = statHelp('mana', 80);
    expect(fact(mana, 'Цена следующего пункта')).toBe('8 XP (floor(текущее / 10))');
    const combat = statHelp('combat', 5);
    expect(fact(combat, 'Цена следующего пункта')).toBe('2 XP (floor(текущее / 2))');
  });

  it('has help for all 45 spells based on their definitions', () => {
    expect(SPELL_IDS).toHaveLength(45);
    for (const id of SPELL_IDS) {
      const spell = SPELLS[id];
      const entry = spellHelp(id, 0);
      expect(entry.title).toBe(spell.name);
      expect(entry.summary).toBe(spell.description);
      expect(entry.notes.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('computes mana, range and next-level XP for the current level', () => {
    const goblin = spellHelp('goblin', 2);
    expect(fact(goblin, 'Текущий уровень')).toBe('2 / 8');
    expect(fact(goblin, 'Мана за каст')).toBe('3 × (L + 1) = 9');
    expect(fact(goblin, 'Радиус цели')).toBe('2L + 7 = 11');
    expect(fact(goblin, 'Цена уровня L → L + 1')).toBe('7 + 3 × L = 13 XP');
  });

  it('uses special ranges for Magic Eye and Teleport and caps at level 8', () => {
    expect(fact(spellHelp('magic_eye', 2), 'Радиус цели')).toBe('3L + 10 = 16');
    expect(fact(spellHelp('teleport', 1), 'Радиус цели')).toBe('2L + 30 = 32');
    expect(fact(spellHelp('goblin', 8), 'Цена уровня L → L + 1')).toBe('максимум достигнут');
  });
});
