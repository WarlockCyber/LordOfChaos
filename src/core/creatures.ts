import type { CreatureDef, CreatureFlag } from './types';

// The 25 creatures of the original, IDs 0..24 matching the summon spells.
// Values are the 12-byte Spectrum creature records (AP ground/fly, stamina,
// constitution, combat, defence, MR, carry, potion factor, VP, flags).

const C = (
  id: string,
  name: string,
  apGround: number,
  apFly: number,
  stamina: number,
  constitution: number,
  combat: number,
  defence: number,
  mr: number,
  carry: number,
  potionFactor: number,
  vp: number,
  flags: CreatureFlag[],
): CreatureDef => ({
  id,
  name,
  apGround,
  apFly,
  stamina,
  constitution,
  combat,
  defence,
  mr,
  carry,
  potionFactor,
  vp,
  flags,
});

const list: CreatureDef[] = [
  C('gold_dragon', 'Золотой дракон', 38, 40, 86, 90, 50, 42, 82, 30, 10, 9, ['use', 'water']),
  C('green_dragon', 'Зелёный дракон', 32, 36, 80, 82, 40, 43, 75, 26, 10, 8, ['use', 'wood']),
  C('red_dragon', 'Красный дракон', 34, 40, 90, 72, 32, 34, 90, 32, 10, 7, ['use', 'rock']),
  C('pixie', 'Пикси', 34, 0, 40, 16, 4, 6, 67, 30, 2, 1, ['use', 'ride', 'weapons', 'wood']),
  C('dwarf', 'Гном', 26, 0, 57, 25, 6, 6, 40, 35, 2, 1, ['use', 'ride', 'weapons', 'wood', 'rock']),
  C('goblin', 'Гоблин', 30, 0, 45, 32, 9, 9, 46, 42, 2, 1, ['use', 'ride', 'weapons', 'wood']),
  C('troll', 'Тролль', 32, 0, 88, 47, 12, 16, 46, 40, 2, 2, ['use', 'ride', 'weapons', 'wood']),
  C('giant', 'Великан', 30, 0, 48, 66, 21, 15, 50, 50, 4, 3, ['use', 'weapons']),
  C('centaur', 'Кентавр', 48, 0, 62, 36, 8, 10, 54, 34, 3, 1, ['use', 'weapons']),
  C('unicorn', 'Единорог', 56, 0, 72, 40, 12, 9, 42, 0, 3, 1, ['mount', 'rock']),
  C('pegasus', 'Пегас', 46, 56, 80, 40, 8, 9, 50, 0, 3, 1, ['mount']),
  C('gryphon', 'Грифон', 42, 52, 73, 53, 24, 21, 57, 0, 4, 4, ['mount', 'rock']),
  C('elephant', 'Слон', 36, 0, 55, 73, 14, 22, 40, 0, 6, 2, ['mount']),
  C('gorilla', 'Горилла', 34, 0, 56, 38, 15, 14, 43, 26, 4, 1, ['use', 'wood']),
  C('lion', 'Лев', 54, 0, 64, 34, 21, 14, 46, 0, 4, 2, ['wood']),
  C('bear', 'Медведь', 38, 0, 70, 48, 22, 26, 48, 0, 5, 3, ['wood']),
  C('crocodile', 'Крокодил', 26, 0, 52, 62, 26, 20, 55, 0, 4, 2, ['water']),
  C('giant_bat', 'Гигантская мышь', 24, 62, 75, 20, 9, 7, 41, 0, 2, 1, []),
  C('harpy', 'Гарпия', 28, 52, 60, 28, 22, 14, 60, 16, 4, 3, ['use']),
  C('giant_spider', 'Гигантский паук', 44, 0, 74, 52, 41, 24, 55, 0, 7, 6, ['rock']),
  C('zombie', 'Зомби', 24, 0, 90, 50, 6, 5, 50, 30, 3, 1, ['use', 'undead']),
  C('ghost', 'Призрак', 36, 36, 92, 30, 8, 18, 60, 0, 6, 2, ['use', 'water', 'undead']),
  C('vampire', 'Вампир', 34, 40, 85, 60, 18, 17, 65, 30, 5, 4, ['use', 'undead']),
  C('spectre', 'Спектр', 38, 0, 80, 72, 28, 24, 70, 0, 7, 5, ['use', 'undead']),
  C('demon', 'Демон', 30, 0, 90, 78, 38, 31, 78, 0, 9, 7, ['use', 'undead']),
];

export const CREATURES: Record<string, CreatureDef> = Object.fromEntries(
  list.map((c) => [c.id, c]),
);

export const CREATURE_LIST: CreatureDef[] = list;

export function hasFlag(flags: CreatureFlag[], flag: CreatureFlag): boolean {
  return flags.includes(flag);
}
