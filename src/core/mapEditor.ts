// Map editor core: 36×36 ASCII maps for custom scenarios.
//
// A map is an array of 36 strings of 36 terrain characters (the same alphabet
// as the scenario maps: g grass, " tall grass, f forest, s swamp, w water,
// r road, . floor, # wall, d door, R rock, b bridge, v vine, * fire, o blob,
// c cauldron, P portal). The editor UI edits characters and hands the rows to
// createGame with options.customScenario.
import { TERRAIN, TERRAIN_CHARS, TERRAIN_TO_CHAR } from './terrain';
import type { ScenarioDef, TerrainId } from './types';

export const MAP_SIZE = 36;

export interface Brush {
  char: string;
  id: TerrainId;
  name: string;
}

/** Palette for the editor, ordered from common ground to special tiles. */
export const EDITOR_BRUSHES: Brush[] = [
  'grass',
  'tall_grass',
  'forest',
  'swamp',
  'water',
  'road',
  'floor',
  'wall',
  'door',
  'rock',
  'bridge',
  'vine',
  'fire',
  'blob',
  'cauldron',
  'portal',
].map((id) => ({
  char: TERRAIN_TO_CHAR[id as TerrainId],
  id: id as TerrainId,
  name: TERRAIN[id as TerrainId].name,
}));

export function createEmptyMap(fill = 'g', size = MAP_SIZE): string[] {
  return Array.from({ length: size }, () => fill.repeat(size));
}

export function getCell(rows: string[], x: number, y: number): string {
  return rows[y]?.[x] ?? ' ';
}

export function setCell(rows: string[], x: number, y: number, ch: string): string[] {
  if (!TERRAIN_CHARS[ch]) return rows;
  return rows.map((row, i) => (i === y ? row.slice(0, x) + ch + row.slice(x + 1) : row));
}

export function validateMapRows(rows: string[]): { ok: true } | { ok: false; error: string } {
  if (!Array.isArray(rows) || rows.length !== MAP_SIZE) {
    return { ok: false, error: `Карта должна состоять из ${MAP_SIZE} строк.` };
  }
  for (let y = 0; y < rows.length; y++) {
    if (rows[y].length !== MAP_SIZE) {
      return { ok: false, error: `Строка ${y + 1}: нужно ${MAP_SIZE} символов, есть ${rows[y].length}.` };
    }
    for (let x = 0; x < MAP_SIZE; x++) {
      if (!TERRAIN_CHARS[rows[y][x]]) {
        return { ok: false, error: `Неизвестный символ «${rows[y][x]}» в (${x}, ${y}).` };
      }
    }
  }
  return { ok: true };
}

export function mapToText(rows: string[]): string {
  return rows.join('\n');
}

export function textToMap(text: string): { ok: true; rows: string[] } | { ok: false; error: string } {
  const rows = text
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter((r) => r.length > 0);
  const checked = validateMapRows(rows);
  if (!checked.ok) return checked;
  return { ok: true, rows };
}

/** Find free passable cells near the preferred list for starts and portals. */
function pickCells(rows: string[], preferred: { x: number; y: number }[], count: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const passable = (x: number, y: number): boolean => {
    const id = TERRAIN_CHARS[rows[y]?.[x] ?? ' '];
    return !!id && TERRAIN[id].moveCost < 255 && id !== 'water' && id !== 'portal' && id !== 'cauldron';
  };
  const taken = new Set<string>();
  for (const p of preferred) {
    if (out.length >= count) break;
    if (passable(p.x, p.y) && !taken.has(`${p.x},${p.y}`)) {
      out.push(p);
      taken.add(`${p.x},${p.y}`);
    }
  }
  if (out.length < count) {
    for (let y = 0; y < MAP_SIZE && out.length < count; y++) {
      for (let x = 0; x < MAP_SIZE && out.length < count; x++) {
        if (passable(x, y) && !taken.has(`${x},${y}`)) {
          out.push({ x, y });
          taken.add(`${x},${y}`);
        }
      }
    }
  }
  return out;
}

/** Build a playable ScenarioDef from edited map rows. */
export function scenarioFromRows(rows: string[], name = 'Своя карта'): ScenarioDef {
  const safeRows = rows.length === MAP_SIZE ? rows : createEmptyMap('g');
  const starts = pickCells(
    safeRows,
    [
      { x: 9, y: 9 },
      { x: 26, y: 26 },
      { x: 9, y: 26 },
      { x: 26, y: 9 },
    ],
    4,
  );
  const portals = pickCells(
    safeRows,
    [
      { x: 33, y: 3 },
      { x: 2, y: 33 },
      { x: 33, y: 33 },
      { x: 17, y: 17 },
    ],
    4,
  );
  const startPositions = starts.length > 0 ? starts : [{ x: 9, y: 9 }];
  const portalList = portals.length > 0 ? portals : [{ x: 17, y: 17 }];
  return {
    id: 'custom',
    name,
    description: 'Карта, созданная в редакторе.',
    width: MAP_SIZE,
    height: MAP_SIZE,
    terrain: safeRows,
    portals: portalList,
    portalBase: 12,
    portalRandom: 4,
    portalDuration: 12,
    startPositions,
    wizardName: 'Волшебник',
    wizardColor: 0xffd040,
    maxPlayers: startPositions.length,
  };
}
