import type { SpellDef } from './types';

// The 45 spells of the original, IDs 0..44 (manual order).
// mana cost = manaBase * (L + 1); casting costs 8 AP and decrements L.

const S = (
  id: string,
  name: string,
  manaBase: number,
  xpBase: number,
  xpStep: number,
  category: SpellDef['category'],
  description: string,
  rangeSpecial?: SpellDef['rangeSpecial'],
): SpellDef => ({
  id,
  name,
  manaBase,
  xpBase,
  xpStep,
  category,
  description,
  rangeSpecial,
});

const list: SpellDef[] = [
  S('gold_dragon', 'Золотой дракон', 23, 47, 23, 'dragon', 'Призывает L золотых драконов (нужен котёл).'),
  S('green_dragon', 'Зелёный дракон', 19, 39, 19, 'dragon', 'Призывает L зелёных драконов (нужен котёл).'),
  S('red_dragon', 'Красный дракон', 15, 31, 15, 'dragon', 'Призывает L красных драконов (нужен котёл).'),
  S('pixie', 'Пикси', 3, 7, 4, 'summon', 'Призывает L пикси (всегда невидимы).'),
  S('dwarf', 'Гном', 2, 5, 2, 'summon', 'Призывает L гномов.'),
  S('goblin', 'Гоблин', 3, 7, 3, 'summon', 'Призывает L гоблинов.'),
  S('troll', 'Тролль', 6, 13, 6, 'summon', 'Призывает L троллей.'),
  S('giant', 'Великан', 8, 17, 9, 'summon', 'Призывает L великанов.'),
  S('centaur', 'Дикий конь', 5, 10, 6, 'summon', 'Призывает L диких коней.'),
  S('unicorn', 'Единорог', 4, 10, 5, 'summon', 'Призывает L единорогов.'),
  S('pegasus', 'Нетопырь', 5, 12, 7, 'summon', 'Призывает L нетопырей.'),
  S('gryphon', 'Химера', 9, 19, 10, 'summon', 'Призывает L химер.'),
  S('elephant', 'Буйвол', 8, 17, 8, 'summon', 'Призывает L буйволов.'),
  S('gorilla', 'Горилла', 4, 8, 4, 'summon', 'Призывает L горилл.'),
  S('lion', 'Кот-убийца', 5, 10, 5, 'summon', 'Призывает L котов-убийц.'),
  S('bear', 'Медведь', 6, 12, 6, 'summon', 'Призывает L медведей.'),
  S('crocodile', 'Тиранозавр', 5, 11, 5, 'summon', 'Призывает L тиранозавров.'),
  S('giant_bat', 'Гигантская мышь', 2, 5, 2, 'summon', 'Призывает L гигантских мышей.'),
  S('harpy', 'Гарпия', 5, 11, 5, 'summon', 'Призывает L гарпий.'),
  S('giant_spider', 'Гигантский паук', 11, 22, 11, 'summon', 'Призывает L гигантских пауков.'),
  S('zombie', 'Зомби', 5, 16, 8, 'summon', 'Призывает L зомби.'),
  S('ghost', 'Призрак', 8, 14, 7, 'summon', 'Призывает L призраков.'),
  S('vampire', 'Вампир', 14, 29, 15, 'summon', 'Призывает L вампиров.'),
  S('spectre', 'Спектр', 14, 29, 14, 'summon', 'Призывает L спектров.'),
  S('demon', 'Демон', 19, 40, 21, 'summon', 'Призывает L демонов.'),
  S('strength_potion', 'Зелье силы', 1, 8, 4, 'potion', 'Варит зелье силы (Combat +20).'),
  S('protection_potion', 'Зелье защиты', 1, 6, 4, 'potion', 'Варит зелье защиты (Defence +25).'),
  S('invisibility_potion', 'Зелье невидимости', 2, 16, 7, 'potion', 'Варит зелье невидимости.'),
  S('speed_potion', 'Зелье скорости', 1, 8, 4, 'potion', 'Варит зелье скорости (AP ×2).'),
  S('flying_potion', 'Зелье полёта', 1, 5, 3, 'potion', 'Варит зелье полёта.'),
  S('super_potion', 'Супер-зелье', 3, 16, 8, 'potion', 'Сила + защита + скорость одновременно.'),
  S('healing_potion', 'Зелье исцеления', 1, 5, 3, 'potion', 'Лечит конституцию, усталость и раны.'),
  S('magic_fire', 'Магический огонь', 3, 15, 5, 'area', 'Поджигает цель и окрестности.'),
  S('gooey_blob', 'Липкая слизь', 2, 12, 5, 'area', 'Разливает слизь, замедляющую и ранящую врагов.'),
  S('tangle_vine', 'Оплетающие лозы', 3, 10, 4, 'area', 'Лозы опутывают 9×9 область вокруг цели.'),
  S('flood', 'Наводнение', 3, 10, 4, 'area', 'Затапливает 9×9 область вокруг цели.'),
  S('enchant', 'Зачарование', 3, 10, 5, 'other', 'Делает оружие в цели магическим на L+3 раунда.'),
  S('subversion', 'Подчинение', 3, 10, 4, 'other', 'Подчиняет вражеское существо (не волшебника).'),
  S('curse', 'Проклятие', 2, 8, 3, 'other', 'Против цели: RND(8L+55)+10 ≥ MR — 7 ран.'),
  S('magic_attack', 'Магическая атака', 3, 10, 6, 'other', 'Уничтожает существ того же типа в радиусе.'),
  S('magic_bolt', 'Магическая стрела', 1, 6, 3, 'other', 'Атака 4L+25 по одной цели.'),
  S('magic_lightning', 'Молния', 2, 12, 5, 'other', 'Атака 4L+30 по цели и 8 соседям, разрушает террейн.'),
  S('teleport', 'Телепортация', 3, 16, 2, 'other', 'Мгновенный перенос; после — 0 AP.', 'teleport'),
  S('magic_eye', 'Магический глаз', 1, 8, 1, 'other', 'Обзор с выбранной точки на 3L+10.', 'eye'),
  S('magic_shield', 'Магический щит', 2, 6, 3, 'other', 'Defence +4(L+1)+12 на L+1 ходов.'),
];

export const SPELLS: Record<string, SpellDef> = Object.fromEntries(
  list.map((s) => [s.id, s]),
);

export const SPELL_LIST: SpellDef[] = list;

export const SPELL_IDS: string[] = list.map((s) => s.id);

export function spellLevelFor(unit: { spellLevels?: number[] }, spellId: string): number {
  const idx = SPELL_IDS.indexOf(spellId);
  if (idx < 0 || !unit.spellLevels) return 0;
  return unit.spellLevels[idx] ?? 0;
}

export function spellRange(spell: SpellDef, level: number): number {
  if (spell.rangeSpecial === 'eye') return 3 * level + 10;
  if (spell.rangeSpecial === 'teleport') return 2 * level + 30;
  return 2 * level + 7;
}
