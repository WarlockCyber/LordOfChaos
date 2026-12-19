// Bridge runs in the 3D view.
//
// A river crossing is stored as a run of `bridge` terrain cells; one stone
// bridge model spans the whole run instead of a separate block per cell.
// Runs are grouped by contiguous bridge cells along one axis; a run is "over
// water" when water touches its cells, in which case the water plate and the
// earth bank are drawn underneath the bridge model.

export interface BridgeCell {
  index: number;
  x: number;
  y: number;
}

export interface BridgeRun {
  cells: BridgeCell[];
  /** True when the run travels along X (east-west across a north-south river). */
  horizontal: boolean;
  /** True when water touches the run (river/pond crossing, not a dry bridge). */
  overWater: boolean;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export function findBridgeRuns(width: number, height: number, terrain: string[]): BridgeRun[] {
  const isBridge = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && terrain[y * width + x] === 'bridge';
  const isWater = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && terrain[y * width + x] === 'water';

  const visited = new Set<number>();
  const runs: BridgeRun[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const startIndex = y * width + x;
      if (terrain[startIndex] !== 'bridge' || visited.has(startIndex)) continue;

      let lx = x;
      while (isBridge(lx - 1, y)) lx -= 1;
      let rx = x;
      while (isBridge(rx + 1, y)) rx += 1;
      let uy = y;
      while (isBridge(x, uy - 1)) uy -= 1;
      let dy = y;
      while (isBridge(x, dy + 1)) dy += 1;
      const horizontalLen = rx - lx + 1;
      const verticalLen = dy - uy + 1;

      let horizontal: boolean;
      if (horizontalLen > 1 && horizontalLen >= verticalLen) {
        horizontal = true;
      } else if (verticalLen > 1) {
        horizontal = false;
      } else {
        // Isolated bridge cell: the crossing direction is the axis with water
        // right next to the cell; dry isolated bridges default to east-west.
        const waterHorizontal = isWater(x - 1, y) || isWater(x + 1, y);
        const waterVertical = isWater(x, y - 1) || isWater(x, y + 1);
        horizontal = waterHorizontal || !waterVertical;
      }

      const cells: BridgeCell[] = [];
      if (horizontal) {
        for (let cx = lx; cx <= rx; cx++) {
          const idx = y * width + cx;
          if (visited.has(idx)) continue;
          visited.add(idx);
          cells.push({ index: idx, x: cx, y });
        }
      } else {
        for (let cy = uy; cy <= dy; cy++) {
          const idx = cy * width + x;
          if (visited.has(idx)) continue;
          visited.add(idx);
          cells.push({ index: idx, x, y: cy });
        }
      }
      if (cells.length === 0) continue;

      let overWater = false;
      outer: for (const cell of cells) {
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            if (ox === 0 && oy === 0) continue;
            if (isWater(cell.x + ox, cell.y + oy)) {
              overWater = true;
              break outer;
            }
          }
        }
      }

      runs.push({
        cells,
        horizontal,
        overWater,
        x0: horizontal ? lx : x,
        x1: horizontal ? rx : x,
        y0: horizontal ? y : uy,
        y1: horizontal ? y : dy,
      });
    }
  }
  return runs;
}
