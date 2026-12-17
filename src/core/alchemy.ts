// Cauldron alchemy: treasure -> mana recipes.
//
// Alchemy runs next to a cauldron (like brewing potions): the wizard stands on
// a cell adjacent to the cauldron, spends AP and melts one treasure item into
// a burst of mana. The table lives in one
// place so the menu and the rules use the same numbers.
import { ITEMS } from './items';

export interface AlchemyRecipe {
  /** Treasure item defId consumed by the recipe. */
  defId: string;
  /** Display name (taken from ITEMS). */
  name: string;
  /** Mana restored by one transmutation. */
  mana: number;
  /** AP spent per transmutation. */
  ap: number;
}

export const ALCHEMY_AP = 4;

export const ALCHEMY_RECIPES: AlchemyRecipe[] = [
  { defId: 'gold', name: ITEMS.gold.name, mana: 15, ap: ALCHEMY_AP },
  { defId: 'gems', name: ITEMS.gems.name, mana: 25, ap: ALCHEMY_AP },
  { defId: 'ring', name: ITEMS.ring.name, mana: 10, ap: ALCHEMY_AP },
];

/** Mana restored by melting one item, or 0 if the item is not a reagent. */
export function alchemyManaFor(defId: string): number {
  return ALCHEMY_RECIPES.find((r) => r.defId === defId)?.mana ?? 0;
}
