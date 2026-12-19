import { TERRAIN_CHARS } from './terrain';
import type { TerrainId } from './types';

export interface MapGrid {
  width: number;
  height: number;
  terrain: TerrainId[];
}

export function parseMap(rows: string[]): MapGrid {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const terrain: TerrainId[] = new Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = rows[y];
    if (row.length !== width) {
      throw new Error(`map row ${y} has length ${row.length}, expected ${width}`);
    }
    for (let x = 0; x < width; x++) {
      const id = TERRAIN_CHARS[row[x]];
      if (!id) throw new Error(`unknown map char '${row[x]}' at ${x},${y}`);
      terrain[y * width + x] = id;
    }
  }
  return { width, height, terrain };
}

export function idx(grid: { width: number }, x: number, y: number): number {
  return y * grid.width + x;
}

/** Whether a cell lies inside the bounded map square. */
export function inBounds(width: number, height: number, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < width && y < height;
}

/** Distance D = 2*max(dx,dy) + min(dx,dy) on a bounded square map (no wrap). */
export function distance(
  w: number,
  h: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  void w;
  void h;
  const dx = Math.abs(x1 - x2);
  const dy = Math.abs(y1 - y2);
  return 2 * Math.max(dx, dy) + Math.min(dx, dy);
}
