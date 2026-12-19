import type { Item, ItemDef } from './types';

const I = (def: Omit<ItemDef, 'usable' | 'ranged' | 'edible' | 'fireproof'> & Partial<ItemDef>): ItemDef => ({
  usable: false,
  ranged: false,
  edible: false,
  fireproof: false,
  ...def,
});

export const ITEMS: Record<string, ItemDef> = {
  sword: I({ id: 'sword', name: 'Меч', weight: 10, combat: 10, defence: 4, thrown: 16, usable: true }),
  knife: I({ id: 'knife', name: 'Нож', weight: 3, combat: 4, defence: 1, thrown: 20, usable: true }),
  shield: I({ id: 'shield', name: 'Щит', weight: 8, combat: 0, defence: 13, thrown: 0, usable: true }),
  bow: I({ id: 'bow', name: 'Лук', weight: 4, combat: 0, defence: 0, thrown: 0, ranged: true, usable: true }),
  spear: I({ id: 'spear', name: 'Копьё', weight: 5, combat: 8, defence: 4, thrown: 23, usable: true }),
  axe: I({ id: 'axe', name: 'Топор', weight: 7, combat: 9, defence: 0, thrown: 28, usable: true }),
  magic_sword: I({ id: 'magic_sword', name: 'Магический меч', weight: 10, combat: 20, defence: 8, thrown: 32, usable: true, fireproof: true }),
  magic_knife: I({ id: 'magic_knife', name: 'Магический нож', weight: 3, combat: 8, defence: 2, thrown: 40, usable: true, fireproof: true }),
  magic_shield: I({ id: 'magic_shield', name: 'Магический щит', weight: 8, combat: 0, defence: 26, thrown: 0, usable: true, fireproof: true }),
  magic_spear: I({ id: 'magic_spear', name: 'Магическое копьё', weight: 5, combat: 16, defence: 8, thrown: 46, usable: true, fireproof: true }),
  magic_axe: I({ id: 'magic_axe', name: 'Магический топор', weight: 7, combat: 18, defence: 0, thrown: 56, usable: true, fireproof: true }),
  magic_bow: I({ id: 'magic_bow', name: 'Магический лук', weight: 4, combat: 0, defence: 0, thrown: 0, ranged: true, usable: true, fireproof: true }),
  apple: I({ id: 'apple', name: 'Яблоко', weight: 1, combat: 0, defence: 0, thrown: 0, edible: true, fireproof: true }),
  food: I({ id: 'food', name: 'Еда', weight: 2, combat: 0, defence: 0, thrown: 0, edible: true, fireproof: true }),
  gems: I({ id: 'gems', name: 'Самоцветы', weight: 3, combat: 0, defence: 0, thrown: 0, treasure: 16, fireproof: true }),
  gold: I({ id: 'gold', name: 'Золото', weight: 3, combat: 0, defence: 0, thrown: 0, treasure: 12, fireproof: true }),
  ring: I({ id: 'ring', name: 'Кольцо', weight: 1, combat: 0, defence: 0, thrown: 0, treasure: 8, fireproof: true }),
  potion: I({ id: 'potion', name: 'Зелье', weight: 4, combat: 0, defence: 0, thrown: 0, fireproof: true, potion: 1 }),
  key: I({ id: 'key', name: 'Ключ', weight: 1, combat: 0, defence: 0, thrown: 0, fireproof: true }),
  chest: I({ id: 'chest', name: 'Сундук', weight: 12, combat: 0, defence: 0, thrown: 0 }),
  book: I({ id: 'book', name: 'Книга', weight: 2, combat: 0, defence: 0, thrown: 0, fireproof: true }),
  scroll: I({ id: 'scroll', name: 'Свиток', weight: 1, combat: 0, defence: 0, thrown: 0, fireproof: true }),
  secret_scroll: I({ id: 'secret_scroll', name: 'Свиток о тайнике', weight: 1, combat: 0, defence: 0, thrown: 0, fireproof: true }),
  crown: I({ id: 'crown', name: 'Печать предков', weight: 2, combat: 0, defence: 0, thrown: 0, treasure: 20, fireproof: true }),
  crystal: I({ id: 'crystal', name: 'Кристалл', weight: 2, combat: 0, defence: 0, thrown: 0, treasure: 10, fireproof: true }),
};

/** Total treasure value carried by a unit (counted as score on portal exit). */
export function treasureValue(items: { defId: string }[]): number {
  let total = 0;
  for (const it of items) total += ITEMS[it.defId]?.treasure ?? 0;
  return total;
}

export function makeItem(defId: string, extra: Partial<Item> = {}): Item {
  return { defId, ...extra };
}
