import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../src/core/scenarios';
import { TERRAIN_CHARS } from '../src/core/terrain';
import { findBridgeRuns } from '../src/render/bridges';

function toIds(rows: string[]): string[] {
  return rows
    .join('')
    .split('')
    .map((ch) => TERRAIN_CHARS[ch] ?? ch);
}

function grid(rows: string[]): { width: number; height: number; terrain: string[] } {
  return { width: rows[0].length, height: rows.length, terrain: toIds(rows) };
}

describe('bridge runs', () => {
  it('groups contiguous bridge cells into one crossing and detects water underneath', () => {
    const g = grid([
      'ggwbbwgg',
      'gggggggg',
      'gggggggg',
      'ggwbbwgg',
    ]);
    const runs = findBridgeRuns(g.width, g.height, g.terrain);
    expect(runs).toHaveLength(2);
    expect(runs[0].horizontal).toBe(true);
    expect(runs[0].cells.map((c) => `${c.x},${c.y}`)).toEqual(['3,0', '4,0']);
    expect(runs[0].overWater).toBe(true);
    expect(runs[1].cells.map((c) => `${c.x},${c.y}`)).toEqual(['3,3', '4,3']);
  });

  it('handles vertical bridges and dry isolated bridges', () => {
    const g = grid([
      'ggwgg',
      'ggbgg',
      'ggbgg',
      'ggwgg',
      'ggggg',
      'ggbgg',
    ]);
    const runs = findBridgeRuns(g.width, g.height, g.terrain);
    expect(runs).toHaveLength(2);
    expect(runs[0].horizontal).toBe(false);
    expect(runs[0].cells.map((c) => `${c.x},${c.y}`)).toEqual(['2,1', '2,2']);
    expect(runs[0].overWater).toBe(true);
    expect(runs[1].horizontal).toBe(true);
    expect(runs[1].overWater).toBe(false);
  });

  it('gives every river at least two stone bridges crossing it', () => {
    for (const sc of SCENARIOS) {
      const w = sc.width;
      const h = sc.height;
      const terrain = toIds(sc.terrain);
      const runs = findBridgeRuns(w, h, terrain);
      // Connected water components (4-neighbour).
      const visited = new Set<number>();
      const components: number[][] = [];
      for (let i = 0; i < terrain.length; i++) {
        if (terrain[i] !== 'water' || visited.has(i)) continue;
        const comp: number[] = [];
        const stack = [i];
        visited.add(i);
        while (stack.length) {
          const cur = stack.pop()!;
          comp.push(cur);
          const x = cur % w;
          const y = Math.floor(cur / w);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const ni = ny * w + nx;
            if (terrain[ni] === 'water' && !visited.has(ni)) {
              visited.add(ni);
              stack.push(ni);
            }
          }
        }
        components.push(comp);
      }
      for (const comp of components) {
        if (comp.length < 20) continue; // ponds are not rivers
        const cellSet = new Set(comp);
        const crossings = runs.filter(
          (run) =>
            run.overWater &&
            run.cells.some((cell) => {
              for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                  const nx = cell.x + dx;
                  const ny = cell.y + dy;
                  if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                  if (cellSet.has(ny * w + nx)) return true;
                }
              }
              return false;
            }),
        );
        expect(crossings.length, `${sc.id}: river with ${comp.length} cells has ${crossings.length} bridge(s)`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("Many Coloured Land's bridges span the full river width and have water on both banks", () => {
    const sc = SCENARIOS.find((s) => s.id === 'many_coloured_land')!;
    const terrain = toIds(sc.terrain);
    const runs = findBridgeRuns(sc.width, sc.height, terrain);
    expect(runs.length).toBeGreaterThanOrEqual(2);
    for (const run of runs) {
      expect(run.overWater).toBe(true);
      expect(run.horizontal).toBe(true);
      const y = run.y0;
      // River water touches the bridge from upstream and downstream.
      const north = [run.x0, run.x1].some((x) => terrain[(y - 1) * sc.width + x] === 'water');
      const south = [run.x0, run.x1].some((x) => terrain[(y + 1) * sc.width + x] === 'water');
      expect(north, `river upstream of bridge at y=${y}`).toBe(true);
      expect(south, `river downstream of bridge at y=${y}`).toBe(true);
      // Banks on both ends are land and the run is a contiguous crossing.
      expect(terrain[y * sc.width + run.x0 - 1], `west bank at y=${y}`).not.toBe('water');
      expect(terrain[y * sc.width + run.x1 + 1], `east bank at y=${y}`).not.toBe('water');
      for (let x = run.x0; x <= run.x1; x++) expect(terrain[y * sc.width + x]).toBe('bridge');
    }
  });
});
