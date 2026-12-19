import { describe, expect, it } from 'vitest';
import { WATER_CORNER, WATER_MASK_COUNT, buildWaterTileGeometry, waterCornerMask } from '../src/render/waterTiles';

function maskFor(water: [number, number][], x: number, y: number): number {
  const set = new Set(water.map(([wx, wy]) => `${wx},${wy}`));
  return waterCornerMask((cx, cy) => set.has(`${cx},${cy}`), x, y);
}

describe('rounded water corners', () => {
  it('rounds all four corners of an isolated water tile', () => {
    const all = WATER_CORNER.NW | WATER_CORNER.NE | WATER_CORNER.SE | WATER_CORNER.SW;
    expect(maskFor([[5, 5]], 5, 5)).toBe(all);
  });

  it('keeps shared river edges square and rounds only the ends', () => {
    const river: [number, number][] = [
      [5, 5],
      [6, 5],
      [7, 5],
    ];
    // Middle tile: water left/right, land north/south -> no rounded corners.
    expect(maskFor(river, 6, 5)).toBe(0);
    // Left end: land on W/N/S -> NW and SW rounded.
    expect(maskFor(river, 5, 5)).toBe(WATER_CORNER.NW | WATER_CORNER.SW);
    // Right end: NE and SE rounded.
    expect(maskFor(river, 7, 5)).toBe(WATER_CORNER.NE | WATER_CORNER.SE);
  });

  it('rounds only the outer corners of a 2×2 pond', () => {
    const pond: [number, number][] = [
      [4, 4],
      [5, 4],
      [4, 5],
      [5, 5],
    ];
    expect(maskFor(pond, 4, 4)).toBe(WATER_CORNER.NW);
    expect(maskFor(pond, 5, 4)).toBe(WATER_CORNER.NE);
    expect(maskFor(pond, 4, 5)).toBe(WATER_CORNER.SW);
    expect(maskFor(pond, 5, 5)).toBe(WATER_CORNER.SE);
  });

  it('builds a 1×1 plate with upward normals and 0..1 UVs for every mask', () => {
    expect(WATER_MASK_COUNT).toBe(16);
    for (let mask = 0; mask < WATER_MASK_COUNT; mask++) {
      const geo = buildWaterTileGeometry(mask, 0.3);
      geo.computeBoundingBox();
      const box = geo.boundingBox!;
      expect(box.min.x).toBeCloseTo(-0.5, 3);
      expect(box.max.x).toBeCloseTo(0.5, 3);
      expect(box.min.z).toBeCloseTo(-0.5, 3);
      expect(box.max.z).toBeCloseTo(0.5, 3);
      expect(box.max.y).toBeCloseTo(0, 3);
      const normal = geo.getAttribute('normal');
      expect(normal.getY(0)).toBeCloseTo(1, 3);
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        expect(uv.getX(i)).toBeGreaterThanOrEqual(-0.001);
        expect(uv.getX(i)).toBeLessThanOrEqual(1.001);
        expect(uv.getY(i)).toBeGreaterThanOrEqual(-0.001);
        expect(uv.getY(i)).toBeLessThanOrEqual(1.001);
      }
      geo.dispose();
    }
  });

  it('removes the sharp corner vertex when a corner is rounded', () => {
    const sharp = buildWaterTileGeometry(0, 0.3);
    const rounded = buildWaterTileGeometry(WATER_CORNER.NW, 0.3);
    const hasSharpCorner = (geo: ReturnType<typeof buildWaterTileGeometry>): boolean => {
      geo.computeBoundingBox();
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        // World NW corner: x=-0.5, z=-0.5 (shape coordinates 0,1).
        if (Math.abs(pos.getX(i) + 0.5) < 1e-4 && Math.abs(pos.getZ(i) + 0.5) < 1e-4) return true;
      }
      return false;
    };
    expect(hasSharpCorner(sharp)).toBe(true);
    expect(hasSharpCorner(rounded)).toBe(false);
    sharp.dispose();
    rounded.dispose();
  });
});
