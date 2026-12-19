// Rounded water tiles for the 3D view.
//
// Plain box tiles make every pond/river corner a hard square. Water cells get
// a flat surface plate with rounded outer corners instead: a corner is rounded
// when both cells touching it (cardinally) are not water, so water still meets
// its neighbours flush along shared edges but curves away from land. A low
// earth "bank" box sits under each water cell, so the rounded-off corner shows
// shoreline instead of a hole.
import * as THREE from 'three';

export const WATER_MASK_COUNT = 16;
/** Corner bits in the water corner mask (world axes: north = -z, west = -x). */
export const WATER_CORNER = { NW: 1, NE: 2, SE: 4, SW: 8 } as const;

/**
 * Which corners of a water cell should be rounded.
 * NW/NE/SE/SW are rounded when both adjacent cardinal cells are non-water.
 */
export function waterCornerMask(
  isWater: (x: number, y: number) => boolean,
  x: number,
  y: number,
): number {
  const w = isWater(x - 1, y);
  const e = isWater(x + 1, y);
  const n = isWater(x, y - 1);
  const s = isWater(x, y + 1);
  let mask = 0;
  if (!w && !n) mask |= WATER_CORNER.NW;
  if (!e && !n) mask |= WATER_CORNER.NE;
  if (!e && !s) mask |= WATER_CORNER.SE;
  if (!w && !s) mask |= WATER_CORNER.SW;
  return mask;
}

/**
 * Flat rounded water plate for one corner mask, 1×1 cell, UV in [0, 1],
 * centred on the origin and facing up (+Y).
 */
export function buildWaterTileGeometry(mask: number, radius = 0.3): THREE.BufferGeometry {
  const r = Math.min(0.5, Math.max(0.001, radius));
  const nw = (mask & WATER_CORNER.NW) !== 0;
  const ne = (mask & WATER_CORNER.NE) !== 0;
  const se = (mask & WATER_CORNER.SE) !== 0;
  const sw = (mask & WATER_CORNER.SW) !== 0;
  const ARC_SEGS = 7;

  // Shape space: (u, v) in [0,1]²; v=0 becomes world +z (south), v=1 -> -z
  // (north) after the rotation, so shape (0,0) is the SW corner.
  const pts: THREE.Vector2[] = [];
  const arc = (cx: number, cy: number, a0: number, a1: number): void => {
    for (let k = 0; k <= ARC_SEGS; k++) {
      const a = a0 + ((a1 - a0) * k) / ARC_SEGS;
      pts.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  };
  // Bottom-left corner, then along the bottom edge, right, top and back.
  if (sw) arc(r, r, Math.PI, Math.PI * 1.5);
  else pts.push(new THREE.Vector2(0, 0));
  if (se) arc(1 - r, r, Math.PI * 1.5, Math.PI * 2);
  else pts.push(new THREE.Vector2(1, 0));
  if (ne) arc(1 - r, 1 - r, 0, Math.PI * 0.5);
  else pts.push(new THREE.Vector2(1, 1));
  if (nw) arc(r, 1 - r, Math.PI * 0.5, Math.PI);
  else pts.push(new THREE.Vector2(0, 1));

  const shape = new THREE.Shape(pts);
  const geo = new THREE.ShapeGeometry(shape);
  // ShapeGeometry UVs are the shape coordinates, i.e. already 0..1.
  geo.rotateX(-Math.PI / 2);
  geo.translate(-0.5, 0, 0.5);
  geo.computeVertexNormals();
  return geo;
}

/** Small earthy shoreline/ground texture shown under rounded water corners. */
export function makeWaterBankTexture(): HTMLCanvasElement {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3b3226';
    ctx.fillRect(0, 0, size, size);
    let seed = 0x5eed;
    const rnd = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const palette = ['#463b2b', '#322a20', '#51452f', '#2a231b', '#5a4d37', '#3d4432'];
    for (let i = 0; i < 420; i++) {
      const x = Math.floor(rnd() * size);
      const y = Math.floor(rnd() * size);
      const w = 1 + Math.floor(rnd() * 3);
      const h = 1 + Math.floor(rnd() * 2);
      ctx.fillStyle = palette[Math.floor(rnd() * palette.length)];
      ctx.globalAlpha = 0.55 + rnd() * 0.35;
      ctx.fillRect(x, y, w, h);
    }
    ctx.globalAlpha = 1;
  }
  return canvas;
}
