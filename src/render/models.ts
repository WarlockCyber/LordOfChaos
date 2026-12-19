// 3D model library for the isometric view.
//
// Models are standard glTF 2.0 files under public/models/:
//   - KayKit Character Pack: Adventurers (CC0, Kay Lousberg) — Mage.glb
//   - Quaternius Ultimate Monsters (CC0, Quaternius) — *.gltf
// See docs/models.md for sources and licenses.
//
// Every asset lists the clip names for the semantic animation slots used by
// the renderer (idle, walk, attack, hit, death, cast). Missing slots are
// simply skipped; a unit without a model falls back to the 2D sprite.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface ClipMap {
  idle?: string;
  walk?: string;
  attack?: string;
  hit?: string;
  death?: string;
  cast?: string;
}

export interface ModelAssetDef {
  file: string;
  /** Target height in world units (one map cell = 1) after normalisation. */
  height: number;
  /** Extra yaw rotation (radians) if the model's forward axis is not +Z. */
  yaw?: number;
  clips: ClipMap;
  /** Loaded on demand (preview or first appearance) instead of in loadAll(). */
  lazy?: boolean;
}

export interface ModelAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  def: ModelAssetDef;
}

const GROUND_CLIPS: ClipMap = {
  idle: 'Idle',
  walk: 'Walk',
  attack: 'Punch',
  hit: 'HitReact',
  death: 'Death',
};

const FLY_CLIPS: ClipMap = {
  idle: 'Flying_Idle',
  walk: 'Fast_Flying',
  attack: 'Headbutt',
  hit: 'HitReact',
  death: 'Death',
};

const QUATERNIUS_SMALL_CLIPS: ClipMap = {
  idle: 'Idle',
  walk: 'Walk',
  attack: 'Bite_Front',
  hit: 'HitRecieve',
  death: 'Death',
};

/** Quaternius Cute Monsters flyers (Bat, YellowDragon): the only loop is 'Flying'. */
const CUTE_FLY_CLIPS: ClipMap = {
  idle: 'Flying',
  walk: 'Flying',
  attack: 'Bite_Front',
  hit: 'HitRecieve',
  death: 'Death',
};

/** Quaternius Ultimate Animated Animals (horse, bull, etc.). */
const ANIMAL_CLIPS: ClipMap = {
  idle: 'Idle',
  walk: 'Walk',
  attack: 'Attack_Headbutt',
  hit: 'Idle_HitReact1',
  death: 'Death',
};

/** Quaternius Ultimate Dinosaurs (Velociraptor). */
const RAPTOR_CLIPS: ClipMap = {
  idle: 'Armature|Velociraptor_Idle',
  walk: 'Armature|Velociraptor_Walk',
  attack: 'Armature|Velociraptor_Attack',
  death: 'Armature|Velociraptor_Death',
};

/** Quaternius RPG Characters (Warrior, Cleric, Wizard, Rogue, Monk). */
const RPG_WARRIOR_CLIPS: ClipMap = {
  idle: 'Idle',
  walk: 'Walk',
  attack: 'Sword_Attack',
  hit: 'RecieveHit',
  death: 'Death',
};

const RPG_CLERIC_CLIPS: ClipMap = {
  idle: 'Idle',
  walk: 'Walk',
  attack: 'Staff_Attack',
  hit: 'RecieveHit',
  death: 'Death',
  cast: 'Spell1',
};

const RPG_WIZARD_CLIPS: ClipMap = {
  idle: 'Idle',
  walk: 'Walk',
  attack: 'Staff_Attack',
  hit: 'RecieveHit',
  death: 'Death',
  cast: 'Spell1',
};

const RPG_ROGUE_CLIPS: ClipMap = {
  idle: 'Idle',
  walk: 'Walk',
  attack: 'Dagger_Attack',
  hit: 'RecieveHit',
  death: 'Death',
};

const RPG_MONK_CLIPS: ClipMap = {
  idle: 'Idle',
  walk: 'Walk',
  attack: 'Attack',
  hit: 'RecieveHit',
  death: 'Death',
};

/** Quaternius animated women (civilian): every clip carries the 'Female_' prefix. */
const CIVILIAN_CLIPS: ClipMap = {
  idle: 'Female_Idle',
  walk: 'Female_Walk',
  attack: 'Female_Punch',
  death: 'Female_Death',
};

/** KayKit Character packs (Adventurers, Skeletons): shared clip names. */
const KAYKIT_CHARACTER_CLIPS: ClipMap = {
  idle: 'Idle',
  walk: 'Walking_A',
  attack: '1H_Melee_Attack_Chop',
  hit: 'Hit_A',
  death: 'Death_A',
  cast: 'Spellcast_Shoot',
};

const WOLF_CLIPS: ClipMap = {
  idle: 'AnimalArmature|Idle',
  walk: 'AnimalArmature|Walk',
  attack: 'AnimalArmature|Attack',
  hit: 'AnimalArmature|Idle_HitReact_Left',
  death: 'AnimalArmature|Death',
};

const SNAKE_CLIPS: ClipMap = {
  idle: 'SnakeArmature|Snake_Idle',
  walk: 'SnakeArmature|Snake_Walk',
  attack: 'SnakeArmature|Snake_Attack',
};

const KNIGHT_CHARACTER_CLIPS: ClipMap = {
  idle: 'HumanArmature|Idle',
  walk: 'HumanArmature|Walking',
  attack: 'HumanArmature|swordAttackJump',
  death: 'HumanArmature|Death',
};

// Item models: KayKit Dungeon Remastered (CC0, Kay Lousberg).
const ITEM_MODEL_DEFS: Record<string, ModelAssetDef> = {
  item_chest_gold: { file: 'models/kaykit/items/chest_gold.glb', height: 0.62, clips: {} },
  item_chest: { file: 'models/kaykit/items/chest.glb', height: 0.55, clips: {} },
  item_coin_stack: { file: 'models/kaykit/items/coin_stack_medium.gltf.glb', height: 0.3, clips: {} },
  item_coin_stack_small: { file: 'models/kaykit/items/coin_stack_small.gltf.glb', height: 0.24, clips: {} },
  item_coin: { file: 'models/kaykit/items/coin.gltf.glb', height: 0.2, clips: {} },
  item_sword_shield: { file: 'models/kaykit/items/sword_shield.gltf.glb', height: 0.6, clips: {} },
  item_sword_shield_gold: { file: 'models/kaykit/items/sword_shield_gold.gltf.glb', height: 0.62, clips: {} },
  item_bottle_green: { file: 'models/kaykit/items/bottle_A_green.gltf.glb', height: 0.48, clips: {} },
  item_bottle_brown: { file: 'models/kaykit/items/bottle_A_brown.gltf.glb', height: 0.48, clips: {} },
  item_plate_food_a: { file: 'models/kaykit/items/plate_food_A.gltf.glb', height: 0.32, clips: {} },
  item_plate_food_b: { file: 'models/kaykit/items/plate_food_B.gltf.glb', height: 0.32, clips: {} },
  item_key: { file: 'models/kaykit/items/key.gltf.glb', height: 0.3, clips: {} },
  item_box: { file: 'models/kaykit/items/box_small_decorated.gltf.glb', height: 0.48, clips: {} },
  // Campaign fragments and relics (Quaternius Ultimate RPG Pack, CC0).
  item_book: { file: 'models/campaign/items/Book1_Closed.glb', height: 0.34, clips: {} },
  item_book2: { file: 'models/campaign/items/Book2_Closed.glb', height: 0.36, clips: {} },
  item_book3: { file: 'models/campaign/items/Book3_Closed.glb', height: 0.38, clips: {} },
  item_scroll: { file: 'models/campaign/items/Scroll.glb', height: 0.28, clips: {} },
  item_crown: { file: 'models/campaign/items/Crown.glb', height: 0.32, clips: {} },
  item_crystal: { file: 'models/campaign/items/Crystal1.glb', height: 0.36, clips: {} },
};

// Scenery models placed on terrain cells (KayKit Medieval Hexagon Pack and
// KayKit Restaurant Bits, both CC0).
const SCENERY_MODEL_DEFS: Record<string, ModelAssetDef> = {
  tree_a: { file: 'models/kaykit/nature/tree_single_A.gltf', height: 1.55, clips: {} },
  tree_b: { file: 'models/kaykit/nature/tree_single_B.gltf', height: 1.55, clips: {} },
  door_wall: { file: 'models/kaykit/dungeon/wall_doorway.glb', height: 1.5, clips: {} },
  // Quaternius Nature Pack (CC0): rock obstacle variants.
  rock_1: { file: 'models/pack/rock_1.glb', height: 1.05, clips: {} },
  rock_2: { file: 'models/pack/rock_2.glb', height: 0.95, clips: {} },
  rock_3: { file: 'models/pack/rock_3.glb', height: 1.0, clips: {} },
  // KayKit Medieval Hexagon Pack (CC0): stone bridge variants for river crossings.
  bridge_a: { file: 'models/kaykit/bridge/building_bridge_A.gltf', height: 1.25, clips: {} },
  bridge_b: { file: 'models/kaykit/bridge/building_bridge_B.gltf', height: 1.25, clips: {} },
};

export const MODEL_ASSETS: Record<string, ModelAssetDef> = {
  mage: {
    file: 'models/kaykit/Mage.glb',
    height: 1.55,
    clips: {
      idle: 'Idle',
      walk: 'Walking_A',
      attack: '1H_Melee_Attack_Chop',
      hit: 'Hit_A',
      death: 'Death_A',
      cast: 'Spellcast_Shoot',
    },
  },
  orc: { file: 'models/q/Orc.gltf', height: 1.25, clips: GROUND_CLIPS },
  yeti: { file: 'models/q/Yeti.gltf', height: 1.5, clips: GROUND_CLIPS },
  blue_demon: { file: 'models/q/BlueDemon.gltf', height: 1.65, clips: GROUND_CLIPS },
  demon: { file: 'models/q/DemonBig.gltf', height: 1.6, clips: GROUND_CLIPS },
  wizard_figure: {
    file: 'models/q/Wizard.gltf',
    height: 1.35,
    clips: {
      idle: 'Idle',
      walk: 'Walk',
      attack: 'Bite_Front',
      hit: 'HitRecieve',
      death: 'Death',
    },
  },
  cat: { file: 'models/q/Cat.gltf', height: 0.9, clips: QUATERNIUS_SMALL_CLIPS },
  dog: { file: 'models/q/Dog.gltf', height: 0.9, clips: QUATERNIUS_SMALL_CLIPS },
  dino: { file: 'models/q/Dino.gltf', height: 1.2, clips: GROUND_CLIPS },
  spider: {
    file: 'models/creatures/spider.glb',
    height: 0.55,
    clips: { idle: 'idle-loop', walk: 'walk-loop', attack: 'attack' },
  },
  // --- Story campaign models (CC0: KayKit Skeletons/Adventurers, Quaternius) ---
  skeleton_warrior: { file: 'models/campaign/skeletons/Skeleton_Warrior.glb', height: 1.3, clips: KAYKIT_CHARACTER_CLIPS },
  skeleton_mage: { file: 'models/campaign/skeletons/Skeleton_Mage.glb', height: 1.25, clips: KAYKIT_CHARACTER_CLIPS },
  skeleton_rogue: { file: 'models/campaign/skeletons/Skeleton_Rogue.glb', height: 1.25, clips: KAYKIT_CHARACTER_CLIPS },
  skeleton_minion: { file: 'models/campaign/skeletons/Skeleton_Minion.glb', height: 1.1, clips: KAYKIT_CHARACTER_CLIPS },
  knight_adv: { file: 'models/campaign/adventurers/Knight.glb', height: 1.5, clips: KAYKIT_CHARACTER_CLIPS },
  barbarian_adv: { file: 'models/campaign/adventurers/Barbarian.glb', height: 1.5, clips: KAYKIT_CHARACTER_CLIPS },
  rogue_hooded: { file: 'models/campaign/adventurers/Rogue_Hooded.glb', height: 1.45, clips: KAYKIT_CHARACTER_CLIPS },
  wolf_campaign: { file: 'models/campaign/creatures/Wolf.glb', height: 0.85, clips: WOLF_CLIPS },
  snake_campaign: { file: 'models/campaign/creatures/Snake_angry.glb', height: 0.9, clips: SNAKE_CLIPS },
  knight_single: { file: 'models/campaign/creatures/KnightCharacter.glb', height: 1.5, clips: KNIGHT_CHARACTER_CLIPS },
  king_static: { file: 'models/campaign/creatures/King.glb', height: 1.55, clips: {} },
  fish: { file: 'models/q/Fish.gltf', height: 0.95, clips: GROUND_CLIPS },
  pigeon: { file: 'models/q/Pigeon.gltf', height: 0.85, clips: FLY_CLIPS },
  dragon: { file: 'models/q/Dragon.gltf', height: 1.35, clips: FLY_CLIPS },
  ghost: { file: 'models/q/Ghost.gltf', height: 1.15, clips: FLY_CLIPS },
  ghost_skull: { file: 'models/q/GhostSkull.gltf', height: 1.15, clips: FLY_CLIPS },
  // --- Unique creature models (Quaternius CC0 packs, lazy-loaded on demand) ---
  dragon_evolved: { file: 'models/pack/dragon_evolved.gltf', height: 1.45, clips: FLY_CLIPS, lazy: true },
  yellow_dragon: { file: 'models/pack/yellow_dragon.gltf', height: 1.15, clips: CUTE_FLY_CLIPS, lazy: true },
  armabee: { file: 'models/pack/armabee.gltf', height: 0.7, clips: FLY_CLIPS, lazy: true },
  pegasus_alpak: { file: 'models/pack/pegasus_alpak.gltf', height: 1.0, clips: FLY_CLIPS, lazy: true },
  gryphon_alpak: { file: 'models/pack/gryphon_alpak.gltf', height: 1.1, clips: FLY_CLIPS, lazy: true },
  tribal_fly: { file: 'models/pack/tribal_fly.gltf', height: 1.1, clips: FLY_CLIPS, lazy: true },
  goleling: { file: 'models/pack/goleling.gltf', height: 1.0, clips: FLY_CLIPS, lazy: true },
  orc_skull: { file: 'models/pack/orc_skull.gltf', height: 1.15, clips: GROUND_CLIPS, lazy: true },
  tribal: { file: 'models/pack/tribal.gltf', height: 1.0, clips: GROUND_CLIPS, lazy: true },
  cactoro: { file: 'models/pack/cactoro.gltf', height: 1.05, clips: GROUND_CLIPS, lazy: true },
  alien_tall: { file: 'models/pack/alien_tall.gltf', height: 1.3, clips: QUATERNIUS_SMALL_CLIPS, lazy: true },
  cyclops: { file: 'models/pack/cyclops.gltf', height: 1.3, clips: QUATERNIUS_SMALL_CLIPS, lazy: true },
  green_demon: { file: 'models/pack/green_demon.gltf', height: 1.2, clips: QUATERNIUS_SMALL_CLIPS, lazy: true },
  panda: { file: 'models/pack/panda.gltf', height: 1.1, clips: QUATERNIUS_SMALL_CLIPS, lazy: true },
  demon_cute: { file: 'models/pack/demon_cute.gltf', height: 1.1, clips: QUATERNIUS_SMALL_CLIPS, lazy: true },
  ghost_cute: { file: 'models/pack/ghost_cute.gltf', height: 1.05, clips: QUATERNIUS_SMALL_CLIPS, lazy: true },
  bat: { file: 'models/pack/bat.gltf', height: 0.85, clips: CUTE_FLY_CLIPS, lazy: true },
  horse: { file: 'models/pack/horse.gltf', height: 1.4, clips: ANIMAL_CLIPS, lazy: true },
  horse_white: { file: 'models/pack/horse_white.gltf', height: 1.4, clips: ANIMAL_CLIPS, lazy: true },
  bull: { file: 'models/pack/bull.gltf', height: 1.2, clips: ANIMAL_CLIPS, lazy: true },
  raptor: { file: 'models/pack/raptor.glb', height: 1.0, clips: RAPTOR_CLIPS, lazy: true },
  rpg_warrior: { file: 'models/pack/rpg_warrior.gltf', height: 1.55, clips: RPG_WARRIOR_CLIPS, lazy: true },
  rpg_cleric: { file: 'models/pack/rpg_cleric.gltf', height: 1.55, clips: RPG_CLERIC_CLIPS, lazy: true },
  rpg_wizard: { file: 'models/pack/rpg_wizard.gltf', height: 1.55, clips: RPG_WIZARD_CLIPS, lazy: true },
  rpg_rogue: { file: 'models/pack/rpg_rogue.gltf', height: 1.5, clips: RPG_ROGUE_CLIPS, lazy: true },
  rpg_monk: { file: 'models/pack/rpg_monk.gltf', height: 1.5, clips: RPG_MONK_CLIPS, lazy: true },
  civilian_f: { file: 'models/pack/civilian_f.glb', height: 1.5, clips: CIVILIAN_CLIPS, lazy: true },
};

Object.assign(MODEL_ASSETS, ITEM_MODEL_DEFS, SCENERY_MODEL_DEFS);

/** Item defId -> 3D item model asset key (KayKit Dungeon Remastered). */
export const ITEM_MODELS: Record<string, { asset: string; scale?: number; spin?: boolean }> = {
  gems: { asset: 'item_chest_gold', spin: true },
  gold: { asset: 'item_coin_stack', spin: true },
  ring: { asset: 'item_coin', spin: true },
  sword: { asset: 'item_sword_shield', spin: true },
  knife: { asset: 'item_sword_shield', scale: 0.8, spin: true },
  shield: { asset: 'item_sword_shield', spin: true },
  bow: { asset: 'item_sword_shield', scale: 0.85, spin: true },
  spear: { asset: 'item_sword_shield', spin: true },
  axe: { asset: 'item_sword_shield', spin: true },
  magic_sword: { asset: 'item_sword_shield_gold', spin: true },
  magic_knife: { asset: 'item_sword_shield_gold', scale: 0.8, spin: true },
  magic_shield: { asset: 'item_sword_shield_gold', spin: true },
  magic_spear: { asset: 'item_sword_shield_gold', spin: true },
  magic_axe: { asset: 'item_sword_shield_gold', spin: true },
  magic_bow: { asset: 'item_sword_shield_gold', scale: 0.85, spin: true },
  apple: { asset: 'item_plate_food_a', spin: true },
  food: { asset: 'item_plate_food_b', spin: true },
  potion: { asset: 'item_bottle_green', spin: true },
  book: { asset: 'item_book', spin: true },
  scroll: { asset: 'item_scroll', spin: true },
  secret_scroll: { asset: 'item_scroll', spin: true },
  crown: { asset: 'item_crown', spin: true },
  crystal: { asset: 'item_crystal', spin: true },
};

export function itemModelFor(defId: string, potion = false): { asset: string; scale?: number; spin?: boolean } | null {
  if (potion) return { asset: 'item_bottle_brown', spin: true };
  return ITEM_MODELS[defId] ?? null;
}

/** defId -> model asset + size multiplier relative to the asset height. Each creature has its own model. */
export const UNIT_MODELS: Record<string, { asset: string; scale?: number }> = {
  wizard: { asset: 'mage' },
  gold_dragon: { asset: 'yellow_dragon', scale: 1.05 },
  green_dragon: { asset: 'dragon', scale: 1.05 },
  red_dragon: { asset: 'dragon_evolved', scale: 1.1 },
  pixie: { asset: 'armabee', scale: 0.7 },
  dwarf: { asset: 'barbarian_adv', scale: 0.88 },
  goblin: { asset: 'tribal', scale: 0.78 },
  troll: { asset: 'green_demon', scale: 1.1 },
  giant: { asset: 'cyclops', scale: 1.25 },
  centaur: { asset: 'horse', scale: 1.0 },
  unicorn: { asset: 'horse_white', scale: 1.0 },
  pegasus: { asset: 'pegasus_alpak', scale: 1.15 },
  gryphon: { asset: 'gryphon_alpak', scale: 1.2 },
  elephant: { asset: 'bull', scale: 1.35 },
  gorilla: { asset: 'yeti', scale: 0.9 },
  lion: { asset: 'cat', scale: 1.25 },
  bear: { asset: 'panda', scale: 1.2 },
  crocodile: { asset: 'raptor', scale: 1.0 },
  giant_bat: { asset: 'bat', scale: 0.8 },
  harpy: { asset: 'tribal_fly', scale: 1.05 },
  zombie: { asset: 'skeleton_minion', scale: 1.0 },
  ghost: { asset: 'ghost' },
  vampire: { asset: 'wizard_figure' },
  spectre: { asset: 'ghost_skull' },
  demon: { asset: 'demon' },
  giant_spider: { asset: 'spider' },
  // Story campaign creatures.
  wolf: { asset: 'wolf_campaign' },
  orc: { asset: 'orc', scale: 0.95 },
  orc_chief: { asset: 'orc_skull', scale: 1.15 },
  goblin_shaman: { asset: 'cactoro', scale: 0.85 },
  skeleton: { asset: 'skeleton_warrior' },
  skeleton_mage: { asset: 'skeleton_mage' },
  wraith: { asset: 'ghost_cute', scale: 1.1 },
  knight: { asset: 'knight_adv' },
  dark_knight: { asset: 'knight_single', scale: 1.05 },
  mercenary: { asset: 'rpg_warrior', scale: 1.0 },
  cultist: { asset: 'rogue_hooded' },
  chaos_priest: { asset: 'rpg_cleric', scale: 1.0 },
  monk: { asset: 'rpg_monk', scale: 0.98 },
  spy: { asset: 'rpg_rogue', scale: 1.0 },
  astrologer: { asset: 'rpg_wizard', scale: 1.0 },
  elemental: { asset: 'blue_demon', scale: 0.95 },
  golem: { asset: 'alien_tall', scale: 1.3 },
  construct: { asset: 'goleling', scale: 1.05 },
  ancient_worm: { asset: 'snake_campaign', scale: 1.6 },
  avatar: { asset: 'demon_cute', scale: 1.35 },
  king_laran: { asset: 'king_static', scale: 1.08 },
  civilian: { asset: 'civilian_f', scale: 0.92 },
};

function resolveUrl(file: string): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base.replace(/\/$/, '')}/${file.replace(/^\//, '')}`;
}

/** Normalise a loaded model: scale to the target height, feet on y=0, forward +Z. */
function normaliseModel(gltfScene: THREE.Group, def: ModelAssetDef): THREE.Group {
  const root = new THREE.Group();
  root.add(gltfScene);
  gltfScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltfScene);
  const size = box.getSize(new THREE.Vector3());
  const height = size.y > 0.0001 ? size.y : 1;
  const scale = def.height / height;
  root.scale.setScalar(scale);
  // Position the model so its feet rest on y=0 and its XZ centre sits at 0.
  const centre = box.getCenter(new THREE.Vector3());
  gltfScene.position.x -= centre.x;
  gltfScene.position.z -= centre.z;
  gltfScene.position.y -= box.min.y;
  root.rotation.y = def.yaw ?? 0;
  return root;
}

export class ModelLibrary {
  private loader = new GLTFLoader();
  private assets = new Map<string, ModelAsset | null>();
  private pending = new Map<string, Promise<ModelAsset | null>>();
  private listeners = new Set<() => void>();

  /** Subscribe to "a model finished loading" events (returns an unsubscribe fn). */
  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Loaded asset, or null when the asset is unknown/failed, or undefined if still loading. */
  get(assetKey: string): ModelAsset | null | undefined {
    return this.assets.get(assetKey);
  }

  load(assetKey: string): Promise<ModelAsset | null> {
    const existing = this.assets.get(assetKey);
    if (existing !== undefined) return Promise.resolve(existing);
    const inFlight = this.pending.get(assetKey);
    if (inFlight) return inFlight;
    const def = MODEL_ASSETS[assetKey];
    if (!def) {
      this.assets.set(assetKey, null);
      return Promise.resolve(null);
    }
    const promise = this.loader
      .loadAsync(resolveUrl(def.file))
      .then((gltf) => {
        const asset: ModelAsset = {
          scene: normaliseModel(gltf.scene, def),
          animations: gltf.animations ?? [],
          def,
        };
        this.assets.set(assetKey, asset);
        this.notify();
        return asset;
      })
      .catch((err) => {
        console.warn(`[models] failed to load ${def.file}:`, err);
        this.assets.set(assetKey, null);
        this.notify();
        return null;
      })
      .finally(() => {
        this.pending.delete(assetKey);
      });
    this.pending.set(assetKey, promise);
    return promise;
  }

  /** Start loading every eager registered asset; lazy ones load on demand. */
  async loadAll(): Promise<void> {
    await Promise.all(
      Object.entries(MODEL_ASSETS)
        .filter(([, def]) => !def.lazy)
        .map(([key]) => this.load(key)),
    );
  }

  private notify(): void {
    for (const cb of this.listeners) cb();
  }
}

/** Shared library instance (models survive renderer re-creation). */
export const modelLibrary = new ModelLibrary();
