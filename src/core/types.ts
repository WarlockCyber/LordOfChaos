// Core domain types for the Lords of Chaos remake.
// Rules follow the Spectrum original as reconstructed from the Z80 disassembly
// (see docs/reference/loc-rules.md).

export type TerrainId =
  | 'grass'
  | 'tall_grass'
  | 'forest'
  | 'swamp'
  | 'water'
  | 'road'
  | 'floor'
  | 'wall'
  | 'door'
  | 'rock'
  | 'bridge'
  | 'vine'
  | 'fire'
  | 'blob'
  | 'cauldron'
  | 'portal';

export interface TerrainDef {
  id: TerrainId;
  name: string;
  /** Movement cost in AP (255 = impassable). */
  moveCost: number;
  /** Toughness for smashing impassable terrain (255 = indestructible). */
  toughness: number;
  /** Flood susceptibility 0..15. */
  flood: number;
  /** Tangle Vine susceptibility 0..15. */
  vine: number;
  /** Fire susceptibility 0..15. */
  fire: number;
  /** Gooey Blob susceptibility 0..15. */
  blob: number;
  /** Type flags. */
  wood: boolean;
  water: boolean;
  rock: boolean;
  /** Cannot fly into this tile. */
  noFly: boolean;
  /** Cannot take off from this tile (indoor). */
  noTakeoff: boolean;
  /** Cannot land on this tile. */
  noLand: boolean;
  /** Blocks ground line of sight. */
  blocksLos: boolean;
  /** Canopy: hides ground targets from flying observers at D >= 4. */
  canopy: boolean;
  /** Indoor: hides the other elevation. */
  indoor: boolean;
  /** Massive: excluded as Magic Lightning target. */
  massive: boolean;
  /** Blocks lines involving an airborne side (scenario 2). */
  airBlock: boolean;
  /** Visual height of the tile in the 3D view (world units). */
  elevation: number;
  /** Base fill color. */
  color: number;
  /** Accent color. */
  accent: number;
}

export type CreatureFlag =
  | 'mount'
  | 'undead'
  | 'weapons'
  | 'ride'
  | 'wood'
  | 'water'
  | 'rock'
  | 'use';

export interface CreatureDef {
  id: string;
  name: string;
  apGround: number;
  apFly: number;
  stamina: number;
  constitution: number;
  combat: number;
  defence: number;
  mr: number;
  carry: number;
  potionFactor: number;
  /** Victory points granted to the killer (byte 10 = 2 * SP). */
  vp: number;
  flags: CreatureFlag[];
}

export type SpellCategory = 'summon' | 'dragon' | 'potion' | 'area' | 'other';

export interface SpellDef {
  id: string;
  name: string;
  manaBase: number;
  xpBase: number;
  xpStep: number;
  category: SpellCategory;
  /** Default range multiplier: range = 2*L + 7 unless overridden. */
  rangeSpecial?: 'eye' | 'teleport';
  description: string;
}

export interface ItemDef {
  id: string;
  name: string;
  weight: number;
  combat: number;
  defence: number;
  thrown: number;
  /** Bit flags: usable as weapon/shield, ranged weapon, edible, fireproof. */
  usable: boolean;
  ranged: boolean;
  edible: boolean;
  fireproof: boolean;
  /** Potion type 1..7, 0 if not a potion. */
  potion?: number;
  /** Treasure value. */
  treasure?: number;
}

export interface Item {
  defId: string;
  /** Potion strength (spell level at brewing). */
  strength?: number;
  /** Remaining enchant turns. */
  enchant?: number;
  /** Potion type 1..7 for brewed potions. */
  potionType?: number;
  x?: number;
  y?: number;
  owner?: number;
}

export interface Unit {
  id: number;
  kind: 'wizard' | 'creature';
  defId: string; // creature id or wizard name key
  name: string;
  owner: number; // 0 = NPC, 1..4 = players
  x: number;
  y: number;
  /** Ground inventory of stats. */
  apGround: number;
  apFly: number;
  stamina: number;
  maxStamina: number;
  con: number;
  maxCon: number;
  combat: number;
  defence: number;
  mr: number;
  carry: number;
  potionFactor: number;
  vp: number;
  flags: CreatureFlag[];
  /** Flying state. */
  flying: boolean;
  /** Remaining AP this turn. */
  ap: number;
  /** Wounds 0..7. */
  wounds: number;
  /** Potion effect type (1..7) and remaining turns. */
  potionType: number;
  potionTurns: number;
  /** Temporary combat/defence bonuses from potions. */
  tempCombat: number;
  tempDefence: number;
  /** Enchanted weapon turns (for wizards/creatures). */
  /** Action flags. */
  alive: boolean;
  /** Magic shield turns and bonus. */
  shieldTurns: number;
  shieldBonus: number;
  /** Stealth: pixies and invisibility potion. */
  invisible: boolean;
  /** Engaged in melee. */
  engaged: boolean;
  /** Inventory / equipment. */
  items: Item[];
  /** Index of the item in use (weapon), or -1. */
  itemInUse: number;
  /** For wizards. */
  mana?: number;
  maxMana?: number;
  /** Spell levels for wizards: 45 entries. */
  spellLevels?: number[];
  /** Spell max levels (designer). */
  spellMax?: number[];
  spent: number;
  /** Mount mechanics: rider -> mount unit id, mount -> rider unit id. */
  riding?: number | null;
  riderId?: number | null;
  /** Remaining turns unconscious from a non-lethal hit (0/undefined = awake). */
  stunTurns?: number;
  /** Mission spawn tag (enemy/boss/civilian/monk...). */
  tag?: string;
  /** Display name override for mission spawns. */
  missionName?: string;
}

export interface Player {
  id: number;
  name: string;
  color: number;
  isAI: boolean;
  /** Wizard unit id, or null if dead/exited. */
  wizardId: number | null;
  score: number;
  /** True once the wizard left through the portal. */
  exited: boolean;
}

export interface LogEntry {
  turn: number;
  text: string;
  kind: 'info' | 'combat' | 'spell' | 'system' | 'turn';
}

export interface FireField {
  x: number;
  y: number;
  owner: number;
  level: number;
  /** Terrain under the field, restored when the field dies out. */
  base?: TerrainId;
}

/** Lightweight gameplay events consumed by the view layer for animations. */
export type GameEvent =
  | { type: 'move'; unitId: number; fromX: number; fromY: number; toX: number; toY: number; path: { x: number; y: number }[] }
  | { type: 'melee'; attackerId: number; targetId: number; hit: boolean; damage: number; killed: boolean }
  | { type: 'ranged'; attackerId: number; targetId: number; hit: boolean; damage: number; killed: boolean }
  | { type: 'damage'; unitId: number; amount: number; killed: boolean }
  | { type: 'death'; unitId: number }
  | { type: 'spell'; unitId: number; spellId: string; tx?: number; ty?: number }
  | { type: 'summon'; unitId: number; byUnitId: number }
  | { type: 'teleport'; unitId: number; fromX: number; fromY: number; toX: number; toY: number }
  | { type: 'stun'; unitId: number }
  | { type: 'turn'; playerId: number };

export interface GameState {
  seed: number;
  scenarioId: string;
  width: number;
  height: number;
  terrain: TerrainId[];
  units: Unit[];
  players: Player[];
  currentPlayer: number;
  turn: number;
  phase: 'playing' | 'gameOver';
  winner: number | null;
  log: LogEntry[];
  nextUnitId: number;
  nextItemId: number;
  rngCounter: number;
  /** Fire/blob fields on the map. */
  fires: FireField[];
  blobs: FireField[];
  /** Items lying on the map. */
  droppedItems: Item[];
  /** Magic Eye overlay for the current turn. */
  magicEye: { player: number; x: number; y: number; range: number } | null;
  /**
   * Map memory: revealed cell indices per player id (explored map never
   * closes again). Players only see currently visible units.
   */
  explored: number[][];
  /** Portal location and timing. */
  portal: { x: number; y: number; active: boolean; turnsLeft: number } | null;
  portalAppearTurn: number;
  portalDuration: number;
  /** Selected unit for the UI (not part of rules). */
  selectedUnitId: number | null;
  /** Short-lived gameplay events for the view layer; the view clears it. */
  events: GameEvent[];
  /** Scenario definition for a custom (editor-made) map. */
  customScenario?: ScenarioDef | null;
  /** Story campaign mission state (null/absent outside missions). */
  mission?: MissionState | null;
}

/** Objective of a story mission. */
export interface MissionObjective {
  type: 'eliminate' | 'boss' | 'collect' | 'survive' | 'reach' | 'escape' | 'protect' | 'no_kill';
  desc: string;
  /** Spawn tag the objective applies to (eliminate/boss/protect/no_kill). */
  tag?: string;
  /** Item defIds that must be picked up (collect). */
  items?: string[];
  /** Turns to survive (survive). */
  turns?: number;
  /** Target cell (reach). */
  x?: number;
  y?: number;
  /** Optional (bonus) objectives do not block victory. */
  optional?: boolean;
}

export interface MissionState {
  missionId: string;
  status: 'playing' | 'won' | 'lost';
  failReason?: string;
  /** Story flags earned in this mission (set via dialogue/choices/events). */
  flags: string[];
  /** Item defIds picked up during the mission. */
  collected: string[];
  /** Tags of spawned units that have died. */
  killedTags: string[];
  /** Turns spent in the mission (1-based). */
  completedTurn?: number;
  /** Stealth alert level (stealth missions); reaching the limit fails the mission. */
  alert?: number;
  /** Extra turns left to finish the optional "find" objective after the main goal is done. */
  bonusTurnsLeft?: number;
  /** Stash location has been read from the secret scroll (loot is on the map). */
  cacheKnown?: boolean;
  /** Dialogue ids waiting to be shown in the UI (first one is active). */
  dialogueQueue: string[];
  /** Dialogue ids already shown this mission. */
  seenDialogues: string[];
  /** Reply text of the last chosen dialogue option (shown as a note). */
  lastReply?: string;
}

export interface ScenarioDef {
  id: string;
  name: string;
  description: string;
  width: number;
  height: number;
  terrain: string[];
  portals: { x: number; y: number }[];
  portalBase: number;
  portalRandom: number;
  portalDuration: number;
  startPositions: { x: number; y: number }[];
  wizardName: string;
  wizardColor: number;
  maxPlayers: number;
}
