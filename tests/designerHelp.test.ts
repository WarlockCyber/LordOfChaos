import { describe, expect, it } from 'vitest';
import { STAT_RULES } from '../src/core/designer';
import { CREATURE_HELP, STAT_HELP, creatureHelp, spellHelp, statHelp } from '../src/core/designerHelp';
import { CREATURES } from '../src/core/creatures';
import { SPELL_IDS, SPELLS } from '../src/core/spells';

function fact(entry: { facts: { label: string; value: string }[] }, label: string): string {
  return entry.facts.find((f) => f.label === label)?.value ?? '';
}

describe('wizard designer help', () => {
  it('has help for every designer stat', () => {
    for (const rule of STAT_RULES) {
      expect(STAT_HELP[rule.key]?.summary.length).toBeGreaterThan(0);
      expect(STAT_HELP[rule.key]?.humor.length).toBeGreaterThan(10);
      expect(STAT_HELP[rule.key]?.notes.length).toBeGreaterThan(0);
      const entry = statHelp(rule.key, rule.start);
      expect(entry.title).toBe(rule.label);
      expect(entry.humor).toBe(STAT_HELP[rule.key].humor);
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
      expect(entry.humor.length).toBeGreaterThan(10);
      expect(entry.notes.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('has humorous help, advantages and stats for all 25 summonable creatures', () => {
    const creatureSpells = SPELL_IDS.filter((id) => {
      const category = SPELLS[id].category;
      return category === 'summon' || category === 'dragon';
    });
    expect(creatureSpells).toHaveLength(25);
    expect(Object.keys(CREATURE_HELP).sort()).toEqual([...creatureSpells].sort());
    for (const id of creatureSpells) {
      const def = CREATURES[id];
      expect(def, id).toBeDefined();
      const entry = creatureHelp(id, 2);
      expect(entry.title).toBe(def.name);
      expect(entry.summary).toBe(SPELLS[id].description);
      expect(entry.humor.length).toBeGreaterThan(10);
      expect(entry.features?.length).toBeGreaterThanOrEqual(3);
      expect(fact(entry, 'Бой / защита')).toBe(`${def.combat} / ${def.defence}`);
      expect(fact(entry, 'Текущий уровень')).toBe('2 / 8');
      expect(fact(entry, 'Мана за призыв')).toBe(`${SPELLS[id].manaBase} × (L + 1) = ${SPELLS[id].manaBase * 3}`);
      expect(entry.notes.length).toBeGreaterThan(0);
    }
  });

  it('keeps creature names in sync with their summon spells and help titles', () => {
    for (const id of SPELL_IDS) {
      if (SPELLS[id].category !== 'summon' && SPELLS[id].category !== 'dragon') continue;
      expect(CREATURES[id].name, id).toBe(SPELLS[id].name);
      expect(creatureHelp(id).title, id).toBe(SPELLS[id].name);
    }
    expect(CREATURES.elephant.name).toBe('Буйвол');
    expect(CREATURES.pegasus.name).toBe('Нетопырь');
    expect(CREATURES.crocodile.name).toBe('Тиранозавр');
    expect(CREATURES.centaur.name).toBe('Дикий конь');
    expect(CREATURES.gryphon.name).toBe('Химера');
    expect(CREATURES.lion.name).toBe('Кот-убийца');
    expect(CREATURES.gold_dragon.name).toBe('Ктулху');
    expect(CREATURES.green_dragon.name).toBe('Дракон-птенец');
    expect(CREATURES.red_dragon.name).toBe('Дракон');
    expect(SPELLS.centaur.description).toBe('Призывает L диких коней.');
    expect(SPELLS.lion.description).toBe('Призывает L котов-убийц.');
    expect(SPELLS.gold_dragon.description).toBe('Призывает L Ктулху (нужен котёл).');
    expect(SPELLS.green_dragon.description).toBe('Призывает L драконов-птенцов (нужен котёл).');
    expect(SPELLS.red_dragon.description).toBe('Призывает L драконов (нужен котёл).');
  });

  it('spell humor matches creature humor for summon spells', () => {
    const goblin = spellHelp('goblin', 1);
    expect(goblin.humor).toBe(CREATURE_HELP.goblin.humor);
    expect(spellHelp('magic_fire', 1).humor.length).toBeGreaterThan(10);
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
