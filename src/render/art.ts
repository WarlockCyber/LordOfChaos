// Original pixel art for the remake, drawn in the spirit of the ZX Spectrum
// original: 8x8 map tiles, 16x16 unit sprites, bright ink on black, hard pixel
// edges. Everything here is generated in code — no original game assets are
// bundled or loaded.
import { Texture } from 'pixi.js';
import type { TerrainId } from '../core/types';

/** Palette in the ZX Spectrum bright colour range. */
export const PALETTE: Record<string, number> = {
  r: 0xff4030, // red
  R: 0xc04010, // dark orange / brown
  y: 0xe0c010, // yellow
  Y: 0xffe850, // bright yellow
  g: 0x50e010, // green
  G: 0x40b010, // dark green
  m: 0xff70f0, // magenta
  M: 0xc030c0, // dark magenta
  c: 0x30d0e0, // cyan
  C: 0x2080d0, // blue
  w: 0xffffff, // white
  s: 0xc0c0c0, // grey
  S: 0x707070, // dark grey
  '#': 0xffffff, // sprite pixels (tinted by owner colour)
};

/** 8x8 terrain tiles. '.' = transparent. */
export const TILE_ART: Record<TerrainId, string[]> = {
  grass: [
    '........',
    '..g.....',
    '.....g..',
    '........',
    'g.....g.',
    '...g....',
    '........',
    '.g.....g',
  ],
  tall_grass: [
    '.g..g..g',
    '.g..g..g',
    'g.g.g.g.',
    'g.GgGg.g',
    '.gGgGg..',
    '..gGg...',
    '...g....',
    '........',
  ],
  forest: [
    '...GG...',
    '..GggG..',
    '.GggggG.',
    '.GggggG.',
    '..GggG..',
    '...sS...',
    '...sS...',
    '..sSSs..',
  ],
  swamp: [
    '........',
    '.g..c...',
    '........',
    '...g..c.',
    '........',
    '.c...g..',
    '........',
    '..g.....',
  ],
  water: [
    '........',
    '.c..c...',
    '..C..C..',
    '........',
    '.c..c...',
    '..C..C..',
    '........',
    '........',
  ],
  road: [
    '........',
    '..yy....',
    '....yy..',
    '........',
    '..yy....',
    '....yy..',
    '........',
    '........',
  ],
  floor: [
    '........',
    '.r...r..',
    '........',
    '........',
    '........',
    '.r...r..',
    '........',
    '........',
  ],
  wall: [
    'SSSSSSSS',
    'SssssssS',
    'SsSSSSsS',
    'SssssssS',
    'SSSSSSSS',
    'SssssssS',
    'SsSSSSsS',
    'SSSSSSSS',
  ],
  door: [
    'yyyyyyyy',
    'yYyyyyYy',
    'yYyyyyYy',
    'yYyyryYy',
    'yYyyryYy',
    'yYyyyyYy',
    'yYyyyyYy',
    'yyyyyyyy',
  ],
  rock: [
    '........',
    '..SSSS..',
    '.SssssS.',
    '.SsSSsS.',
    'SSssssSS',
    'SsSSSSsS',
    'SSSSSSSS',
    '........',
  ],
  bridge: [
    'RRRRRRRR',
    'RyyRRyyR',
    'RRRRRRRR',
    'RyyRRyyR',
    'RRRRRRRR',
    'RyyRRyyR',
    'RRRRRRRR',
    'RyyRRyyR',
  ],
  vine: [
    '.g.G.g..',
    'g.gGg.g.',
    '.Gg..Gg.',
    '..gGg.g.',
    'gG.g.gG.',
    '.g..gG..',
    'Gg.g.g.g',
    '.gG..gG.',
  ],
  fire: [
    '...r....',
    '..ryr...',
    '.ryYyr..',
    '.ryYyr..',
    'ryYYYyr.',
    'ryYwYyr.',
    'rryYyrr.',
    '.rrrrr..',
  ],
  blob: [
    '........',
    '..mm....',
    '.mMMm...',
    '.mMMm.m.',
    '........',
    '...mm...',
    '..mMMm..',
    '........',
  ],
  cauldron: [
    '..c..c..',
    '.cc..cc.',
    '.cccccc.',
    'ccCCCCcc',
    'cCCCCCCc',
    'cCCCCCCc',
    '.cCCCCc.',
    '..cccc..',
  ],
  portal: [
    '...ww...',
    '..wmmw..',
    '.wm..mw.',
    'wm.ww.mw',
    'wm.ww.mw',
    '.wm..mw.',
    '..wmmw..',
    '...ww...',
  ],
};

export type UnitSpriteKey =
  | 'wizard'
  | 'dragon'
  | 'imp'
  | 'brute'
  | 'beast'
  | 'flyer'
  | 'spider'
  | 'croc'
  | 'demon'
  | 'undead'
  | 'pixie';

/** 16x16 unit sprites, white pixels (tinted at draw time). */
export const UNIT_ART: Record<UnitSpriteKey, string[]> = {
  wizard: [
    '................',
    '......####......',
    '.....######.....',
    '....########....',
    '...##########...',
    '..############..',
    '......####......',
    '......####......',
    '.....######.....',
    '....########....',
    '....########....',
    '...##########...',
    '..############..',
    '..############..',
    '..############..',
    '................',
  ],
  dragon: [
    '................',
    '................',
    '..##.......##...',
    '.###.......###..',
    '..###....####...',
    '....######..##..',
    '..###########...',
    '.####..######...',
    '###.#..#####.##.',
    '..#....####...#.',
    '......#####.....',
    '.....######.....',
    '.....###.###....',
    '....###..###....',
    '....##....##....',
    '................',
  ],
  imp: [
    '................',
    '.....######.....',
    '....########....',
    '....#.##.##.#...',
    '....########....',
    '.....##..##.....',
    '......####......',
    '.....######.....',
    '.....##..##.....',
    '.....##..##.....',
    '.....##..##.....',
    '.....##..##.....',
    '....###..###....',
    '....###..###....',
    '................',
    '................',
  ],
  brute: [
    '................',
    '....######......',
    '...########.....',
    '...##.##.##.....',
    '...########.....',
    '....######......',
    '..##########....',
    '.############...',
    '.##.##..##.##...',
    '.##.##..##.##...',
    '....##..##......',
    '....##..##......',
    '....##..##......',
    '...###..###.....',
    '..####..####....',
    '................',
  ],
  beast: [
    '................',
    '..........##....',
    '.........###....',
    '........####....',
    '.......#####....',
    '......######....',
    '..###########...',
    '.#############..',
    '.##.##.##.##.##.',
    '....##...##.....',
    '....##...##.....',
    '....##...##.....',
    '...###...###....',
    '...###...###....',
    '................',
    '................',
  ],
  flyer: [
    '................',
    '................',
    '.##..........##.',
    '####........####',
    '#####......#####',
    '.#####....#####.',
    '..####.##.####..',
    '....########....',
    '......####......',
    '......####......',
    '.....######.....',
    '.....######.....',
    '......####......',
    '.......##.......',
    '................',
    '................',
  ],
  spider: [
    '................',
    '...#........#...',
    '....#......#....',
    '.#...######...#.',
    '..#..######..#..',
    '...#.######.#...',
    '....########....',
    '..#.########.#..',
    '..#.########.#..',
    '....########....',
    '...#.######.#...',
    '..#..######..#..',
    '.#...######...#.',
    '....#......#....',
    '...#........#...',
    '................',
  ],
  croc: [
    '................',
    '................',
    '................',
    '..###.....###...',
    '.#####...#####..',
    '##############..',
    '##############..',
    '.#.#.#.#.#.#.#..',
    '##############..',
    '..############..',
    '..##########....',
    '...########.....',
    '................',
    '................',
    '................',
    '................',
  ],
  demon: [
    '................',
    '..#..........#..',
    '..##........##..',
    '..###......###..',
    '...##########...',
    '..############..',
    '..##.######.##..',
    '..##.######.##..',
    '..############..',
    '...####..####...',
    '....##....##....',
    '....##....##....',
    '...####..####...',
    '...###....###...',
    '................',
    '................',
  ],
  undead: [
    '................',
    '.....######.....',
    '....########....',
    '....#.##.##.#...',
    '....########....',
    '....#.####.#....',
    '.....######.....',
    '......####......',
    '....##.##.##....',
    '...###.##.###...',
    '...##..##..##...',
    '......####......',
    '......#..#......',
    '.....###.###....',
    '................',
    '................',
  ],
  pixie: [
    '................',
    '................',
    '.......##.......',
    '......####......',
    '.....######.....',
    '....##.##.##....',
    '....#.####.#....',
    '.....######.....',
    '...##########...',
    '..##.######.##..',
    '......####......',
    '......#..#......',
    '.....###.###....',
    '................',
    '................',
    '................',
  ],
};

const CREATURE_SPRITES: Record<string, UnitSpriteKey> = {
  gold_dragon: 'dragon',
  green_dragon: 'dragon',
  red_dragon: 'dragon',
  pixie: 'pixie',
  dwarf: 'imp',
  goblin: 'imp',
  troll: 'brute',
  giant: 'brute',
  centaur: 'beast',
  unicorn: 'beast',
  pegasus: 'beast',
  gryphon: 'beast',
  elephant: 'beast',
  gorilla: 'brute',
  lion: 'beast',
  bear: 'beast',
  crocodile: 'croc',
  giant_bat: 'flyer',
  harpy: 'flyer',
  giant_spider: 'spider',
  zombie: 'undead',
  ghost: 'flyer',
  vampire: 'undead',
  spectre: 'flyer',
  demon: 'demon',
  // Story campaign creatures (2D fallback sprites).
  wolf: 'beast',
  orc: 'imp',
  orc_chief: 'brute',
  goblin_shaman: 'imp',
  skeleton: 'undead',
  skeleton_mage: 'undead',
  wraith: 'flyer',
  knight: 'brute',
  dark_knight: 'brute',
  mercenary: 'imp',
  cultist: 'imp',
  chaos_priest: 'imp',
  monk: 'imp',
  spy: 'imp',
  astrologer: 'imp',
  elemental: 'brute',
  golem: 'brute',
  construct: 'brute',
  ancient_worm: 'croc',
  avatar: 'demon',
  king_laran: 'demon',
  civilian: 'imp',
};

export function creatureSprite(defId: string): UnitSpriteKey {
  return CREATURE_SPRITES[defId] ?? 'imp';
}

/** 8x8 item icons. */
export const ITEM_ART = {
  treasure: [
    '........',
    '...y....',
    '..yYy...',
    '.yYwYy..',
    '..yYy...',
    '...y....',
    '........',
    '........',
  ],
  weapon: [
    '.......w',
    '......ww',
    '.....ww.',
    '....ww..',
    '.w.ww...',
    '..ww....',
    '.w.w....',
    'w.......',
  ],
  shield: [
    '.wwwwww.',
    '.wssssw.',
    '.wswwsw.',
    '.wswwsw.',
    '..wssw..',
    '...ww...',
    '........',
    '........',
  ],
  potion: [
    '...cc...',
    '...cc...',
    '..cccc..',
    '.cCwwCc.',
    '.cCwwCc.',
    '..cCCc..',
    '...cc...',
    '........',
  ],
  food: [
    '....gg..',
    '...ggg..',
    '..gggg..',
    '.gggggg.',
    '.gggggg.',
    '..gggg..',
    '...gg...',
    '........',
  ],
  other: [
    '........',
    '..yyyy..',
    '.ywwwwy.',
    '.ywyywy.',
    '.ywyywy.',
    '.ywwwwy.',
    '..yyyy..',
    '........',
  ],
} as const;

export type ItemArtKey = keyof typeof ITEM_ART;

export function itemArtKey(def: {
  treasure?: number;
  edible?: boolean;
  ranged?: boolean;
  usable?: boolean;
  combat: number;
  defence: number;
  id: string;
}): ItemArtKey {
  if (def.id === 'potion') return 'potion';
  if (def.treasure) return 'treasure';
  if (def.edible) return 'food';
  if (def.ranged) return 'weapon';
  if (def.usable) return def.defence > def.combat ? 'shield' : 'weapon';
  return 'other';
}

// ---------------------------------------------------------------------------
// Canvas and Pixi texture caches
// ---------------------------------------------------------------------------

const canvasCache = new Map<string, HTMLCanvasElement>();
const textureCache = new Map<string, Texture>();

function drawArt(ctx: CanvasRenderingContext2D, rows: string[]): void {
  const height = rows.length;
  const width = rows[0].length;
  for (let y = 0; y < height; y++) {
    const row = rows[y];
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const color = PALETTE[ch];
      if (color === undefined) continue;
      ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

function buildCanvas(key: string, rows: string[]): HTMLCanvasElement {
  const cached = canvasCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = rows[0].length;
  canvas.height = rows.length;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is not available');
  ctx.imageSmoothingEnabled = false;
  drawArt(ctx, rows);
  canvasCache.set(key, canvas);
  return canvas;
}

/** Tile canvas with an opaque base colour underneath the transparent dot art. */
export function tileCanvasWithBase(id: TerrainId, baseColor: number): HTMLCanvasElement {
  const key = `tilebase:${id}:${baseColor}`;
  const cached = canvasCache.get(key);
  if (cached) return cached;
  const rows = TILE_ART[id];
  const canvas = document.createElement('canvas');
  canvas.width = rows[0].length;
  canvas.height = rows.length;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is not available');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = `#${baseColor.toString(16).padStart(6, '0')}`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawArt(ctx, rows);
  canvasCache.set(key, canvas);
  return canvas;
}

export function tileCanvas(id: TerrainId): HTMLCanvasElement {
  return buildCanvas(`tile:${id}`, TILE_ART[id]);
}

export function unitCanvas(kind: 'wizard' | 'creature', defId: string): HTMLCanvasElement {
  const key: UnitSpriteKey = kind === 'wizard' ? 'wizard' : creatureSprite(defId);
  return buildCanvas(`unit:${key}`, UNIT_ART[key]);
}

export function itemCanvas(key: ItemArtKey): HTMLCanvasElement {
  return buildCanvas(`item:${key}`, ITEM_ART[key] as unknown as string[]);
}

function canvasTexture(key: string, canvas: HTMLCanvasElement): Texture {
  const cached = textureCache.get(key);
  if (cached) return cached;
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';
  textureCache.set(key, tex);
  return tex;
}

export function tileTexture(id: TerrainId): Texture {
  return canvasTexture(`tile:${id}`, tileCanvas(id));
}

export function unitTexture(kind: 'wizard' | 'creature', defId: string): Texture {
  const key: UnitSpriteKey = kind === 'wizard' ? 'wizard' : creatureSprite(defId);
  return canvasTexture(`unit:${key}`, unitCanvas(kind, defId));
}

export function itemTexture(key: ItemArtKey): Texture {
  return canvasTexture(`item:${key}`, itemCanvas(key));
}

export function clearArtCache(): void {
  for (const tex of textureCache.values()) tex.destroy(true);
  textureCache.clear();
  canvasCache.clear();
}
