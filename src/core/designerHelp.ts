import { STAT_RULES, statRaiseCost, type StatRule } from './designer';
import { SPELLS, spellRange } from './spells';
import type { SpellDef } from './types';

// Help texts shown by the wizard designer when the player clicks a stat or
// spell name. Facts are derived from the same rules the game uses, so the
// help can never drift from the actual costs and formulas.

export interface HelpFact {
  label: string;
  value: string;
}

export interface HelpEntry {
  title: string;
  kindLabel: string;
  summary: string;
  facts: HelpFact[];
  notes: string[];
}

export const STAT_HELP: Record<StatRule['key'], { summary: string; notes: string[] }> = {
  mana: {
    summary: 'Запас маны волшебника. Каждое заклинание тратит ману при касте.',
    notes: [
      'Каст заклинания стоит manaBase × (L + 1) маны, где L — текущий уровень заклинания.',
      'В начале каждого своего хода волшебник восстанавливает 1/25 запаса маны.',
      'Если маны не хватает, заклинание скастовать нельзя.',
    ],
  },
  ap: {
    summary: 'Очки действий: сколько успевает сделать юнит за один ход.',
    notes: [
      'Движение тратит AP по стоимости террейна (диагональ — ×1,5).',
      'Ближний бой, выстрел, каст и подъём предмета стоят 8 AP; разрушение террейна — 6 AP.',
      'В начале хода AP восстанавливаются до максимума, но раны и низкая выносливость уменьшают запас.',
    ],
  },
  stamina: {
    summary: 'Выносливость: второй ресурс на движение и физические действия.',
    notes: [
      'Движение и ближний бой (8) тратят выносливость.',
      'Если выносливость ниже 1/6 максимума, запас AP на следующий ход делится пополам.',
      'Каждый ход восстанавливается 1/6 максимума.',
    ],
  },
  con: {
    summary: 'Конституция — здоровье юнита. Урон уменьшает её; при 0 юнит погибает.',
    notes: [
      'Чем ниже конституция из-за ран, тем слабее эффективные боевые навыки и защита: они делятся на floor(maxCon / con).',
      'Удар сильнее 1/4 максимума конституции добавляет рану; каждая рана отнимает здоровье в начале хода.',
      'Зелье исцеления лечит конституцию, усталость и раны.',
    ],
  },
  combat: {
    summary: 'Боевые навыки: точность и сила атак в ближнем бою и при стрельбе.',
    notes: [
      'Урон = RND(2 × (эффективная атака + 1)) − эффективная защита цели.',
      'К навыку прибавляется бонус оружия в руках и зелья силы (+20); затем результат делится на множитель ран.',
      'Навык также нужен, чтобы разрушать непроходимый террейн.',
    ],
  },
  defence: {
    summary: 'Защита: насколько юнит гасит входящий урон.',
    notes: [
      'Эффективная защита вычитается из каждого входящего удара и выстрела.',
      'Щит в руках и зелье защиты (+25) повышают защиту; в ранах она делится на множитель ран.',
      '«Магический щит» добавляет волшебнику временный бонус к защите.',
    ],
  },
  mr: {
    summary: 'Сопротивление магии: шанс устоять против враждебных заклинаний.',
    notes: [
      'Проклятие, подчинение и магическая атака сравнивают бросок RND(8L + 55) с MR цели.',
      'Чем выше MR, тем реже вражеская магия срабатывает.',
      'Максимум — 100.',
    ],
  },
};

export function statHelp(key: StatRule['key'], current?: number): HelpEntry {
  const rule = STAT_RULES.find((r) => r.key === key);
  if (!rule) throw new Error(`Unknown stat: ${key}`);
  const text = STAT_HELP[key];
  const value = current ?? rule.start;
  const facts: HelpFact[] = [
    { label: 'Старт / максимум', value: `${rule.start} / ${rule.max}` },
    {
      label: 'Цена следующего пункта',
      value: `${statRaiseCost(rule, value)} XP (floor(текущее / ${rule.divisor}))`,
    },
  ];
  if (current !== undefined) facts.unshift({ label: 'Текущее значение', value: String(current) });
  return {
    title: rule.label,
    kindLabel: 'Характеристика волшебника',
    summary: text.summary,
    facts,
    notes: text.notes,
  };
}

const SPELL_CATEGORY_TEXT: Record<SpellDef['category'], { label: string; note: string }> = {
  dragon: {
    label: 'Призыв дракона',
    note: 'Нужно стоять на клетке рядом с котлом; после призыва котёл расходуется.',
  },
  summon: {
    label: 'Призыв',
    note: 'Появляется L существ на случайных свободных клетках рядом с волшебником; L задаёт количество.',
  },
  potion: {
    label: 'Зелье',
    note: 'Варится у котла (волшебник на соседней клетке). Сила зелья равна уровню L, длительность зависит от силы и множителя зельеварения.',
  },
  area: {
    label: 'Заклинание области',
    note: 'Требует выбора цели на карте в пределах радиуса; эффект накрывает область вокруг неё.',
  },
  other: {
    label: 'Боевое / прочее',
    note: '',
  },
};

export function spellHelp(id: string, level = 0): HelpEntry {
  const spell = SPELLS[id];
  if (!spell) throw new Error(`Unknown spell: ${id}`);
  const category = SPELL_CATEGORY_TEXT[spell.category];
  const rangeFormula =
    spell.rangeSpecial === 'eye' ? '3L + 10' : spell.rangeSpecial === 'teleport' ? '2L + 30' : '2L + 7';
  const nextCost = spell.xpBase + spell.xpStep * level;
  const notes = [
    'Уровень L — это и запас кастов, и сила: каждое применение уменьшает L на 1, эффект считается по уровню до уменьшения.',
    'Каст требует L ≥ 1, 8 AP и достаточно маны.',
  ];
  if (category.note) notes.push(category.note);
  return {
    title: spell.name,
    kindLabel: `Заклинание · ${category.label}`,
    summary: spell.description,
    facts: [
      { label: 'Текущий уровень', value: `${level} / 8` },
      {
        label: 'Мана за каст',
        value: `${spell.manaBase} × (L + 1)${level >= 1 ? ` = ${spell.manaBase * (level + 1)}` : ''}`,
      },
      { label: 'Стоимость каста', value: '8 AP' },
      {
        label: 'Радиус цели',
        value: `${rangeFormula}${level >= 1 ? ` = ${spellRange(spell, level)}` : ''}`,
      },
      {
        label: 'Цена уровня L → L + 1',
        value: level >= 8 ? 'максимум достигнут' : `${spell.xpBase} + ${spell.xpStep} × L = ${nextCost} XP`,
      },
    ],
    notes,
  };
}
