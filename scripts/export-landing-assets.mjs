#!/usr/bin/env node
// Exports the game's own generated pixel art (src/render/art.ts) as a landing
// asset pack: terrain tiles (top-down and isometric), unit sprites, item icons,
// tiling patterns and composed scenes. No external graphics libraries needed:
// PNG files are written with a small built-in encoder.
//
// Run: node scripts/export-landing-assets.mjs
// Output: public/landing/ (see docs/landing-assets.md)
import { deflateSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PALETTE, TILE_ART, UNIT_ART, ITEM_ART } from '../src/render/art.ts';
import { TERRAIN } from '../src/core/terrain.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'landing');

// ---------------------------------------------------------------------------
// Minimal PNG encoder (RGBA, 8 bit)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, pixels) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  const src = Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    src.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------------
// Tiny raster helpers
// ---------------------------------------------------------------------------

function hexToRgb(hex) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}
function scaleRgb([r, g, b], k) {
  return [Math.min(255, Math.round(r * k)), Math.min(255, Math.round(g * k)), Math.min(255, Math.round(b * k))];
}

function makeCanvas(w, h, bg = null) {
  const data = new Uint8Array(w * h * 4);
  const c = { w, h, data };
  if (bg) fillRect(c, 0, 0, w, h, bg);
  return c;
}

function setPixel(c, x, y, rgb, a = 255) {
  if (x < 0 || y < 0 || x >= c.w || y >= c.h) return;
  const i = (y * c.w + x) * 4;
  c.data[i] = rgb[0];
  c.data[i + 1] = rgb[1];
  c.data[i + 2] = rgb[2];
  c.data[i + 3] = a;
}

function fillRect(c, x, y, w, h, rgb, a = 255) {
  for (let yy = Math.max(0, y); yy < Math.min(c.h, y + h); yy++) {
    for (let xx = Math.max(0, x); xx < Math.min(c.w, x + w); xx++) setPixel(c, xx, yy, rgb, a);
  }
}

function blit(c, src, dx, dy) {
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const si = (y * src.w + x) * 4;
      const a = src.data[si + 3];
      if (a === 0) continue;
      setPixel(c, dx + x, dy + y, [src.data[si], src.data[si + 1], src.data[si + 2]], a);
    }
  }
}

function drawArt(c, rows, palette, { x = 0, y = 0, scale = 1, tint = null, bg = null } = {}) {
  const w = rows[0].length;
  const h = rows.length;
  if (bg) fillRect(c, x, y, w * scale, h * scale, bg);
  for (let row = 0; row < h; row++) {
    const line = rows[row];
    for (let col = 0; col < w; col++) {
      const ch = line[col];
      if (ch === '.' || ch === ' ') continue;
      let color = palette[ch];
      if (color === undefined) continue;
      if (tint && color === 0xffffff) color = tint;
      const rgb = hexToRgb(color);
      fillRect(c, x + col * scale, y + row * scale, scale, scale, rgb);
    }
  }
}

const PALETTE_RGB = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, hexToRgb(v)]));
function drawArtRgb(c, rows, { x = 0, y = 0, scale = 1, bgRgb = null } = {}) {
  if (bgRgb) fillRect(c, x, y, rows[0].length * scale, rows.length * scale, bgRgb);
  for (let row = 0; row < rows.length; row++) {
    const line = rows[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.' || ch === ' ') continue;
      const rgb = PALETTE_RGB[ch];
      if (!rgb) continue;
      fillRect(c, x + col * scale, y + row * scale, scale, scale, rgb);
    }
  }
}

function save(c, relPath) {
  const full = join(OUT, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, encodePng(c.w, c.h, c.data));
}

const manifest = { generatedBy: 'scripts/export-landing-assets.mjs', license: 'Own art of the remake (no original Mythos/Blade assets)', sections: {} };
function register(section, item) {
  (manifest.sections[section] ??= []).push(item);
}

// ---------------------------------------------------------------------------
// Terrain tiles
// ---------------------------------------------------------------------------

const TERRAIN_ORDER = [
  'grass', 'tall_grass', 'forest', 'swamp', 'water', 'road', 'floor', 'wall',
  'door', 'rock', 'bridge', 'vine', 'fire', 'blob', 'cauldron', 'portal',
];

const TILE_SIZES = [64, 128, 256];

function renderTopdownTile(id, size, filled) {
  const rows = TILE_ART[id];
  const scale = Math.round(size / rows[0].length);
  const base = filled ? hexToRgb(TERRAIN[id].color) : null;
  const c = makeCanvas(rows[0].length * scale, rows.length * scale, base);
  drawArtRgb(c, rows, { x: 0, y: 0, scale });
  return c;
}

for (const id of TERRAIN_ORDER) {
  const def = TERRAIN[id];
  const files = {};
  for (const size of TILE_SIZES) {
    const filled = renderTopdownTile(id, size, true);
    const ink = renderTopdownTile(id, size, false);
    const filledRel = `tiles/topdown/${id}-${size}.png`;
    const inkRel = `tiles/ink/${id}-${size}.png`;
    save(filled, filledRel);
    save(ink, inkRel);
    files[size] = { filled: filledRel, ink: inkRel };
  }
  register('tiles', { id, name: def.name, baseColor: `#${def.color.toString(16).padStart(6, '0')}`, files });
}

// Top-down tileset sheet at 64px (4 columns) + atlas JSON.
{
  const cell = 64;
  const cols = 4;
  const rows = Math.ceil(TERRAIN_ORDER.length / cols);
  const sheet = makeCanvas(cols * cell, rows * cell);
  const frames = {};
  TERRAIN_ORDER.forEach((id, i) => {
    const tx = (i % cols) * cell;
    const ty = Math.floor(i / cols) * cell;
    blit(sheet, renderTopdownTile(id, cell, true), tx, ty);
    frames[id] = { x: tx, y: ty, w: cell, h: cell };
  });
  save(sheet, 'tiles/tileset-topdown-64.png');
  writeFileSync(
    join(OUT, 'tiles/tileset-topdown-64.json'),
    JSON.stringify({ image: 'tileset-topdown-64.png', tileSize: cell, columns: cols, frames }, null, 2) + '\n',
  );
}

// ---------------------------------------------------------------------------
// Isometric tiles (2:1 diamonds, extruded sides for raised terrain)
// ---------------------------------------------------------------------------

function renderIsoTile(id, s = 1) {
  // Top diamond: 64x32 (at scale 1), extrusion up to 24 px.
  const W = 64 * s;
  const topH = 32 * s;
  const depthPx = Math.max(0, Math.round(TERRAIN[id].elevation * 16)) * s;
  const totalH = topH + depthPx + 2;
  const c = makeCanvas(W, totalH);
  const rows = TILE_ART[id];
  const base = hexToRgb(TERRAIN[id].color);
  const sideDark = scaleRgb(base, 0.45);
  const sideDarker = scaleRgb(base, 0.3);

  // Sides first (below the lower edges of the diamond).
  if (depthPx > 0) {
    // Extrusion: the lower diamond edge is y = topH - topH * |u - 0.5|.
    for (let px = 0; px < W; px++) {
      const u = (px + 0.5) / W;
      const edge = topH - topH * Math.abs(u - 0.5);
      const sx = Math.min(7, Math.floor(u * 8));
      for (let d = 0; d < depthPx; d++) {
        const py = Math.round(edge) - 1 + d;
        // Side faces reuse the tile pattern (bricks for the wall, notes for
        // forest etc.), darkened so the block reads as extruded.
        const sy = Math.min(7, Math.floor((d / Math.max(1, depthPx)) * 8));
        const ch = rows[sy][sx];
        const artColor = ch !== '.' && ch !== ' ' ? PALETTE[ch] : null;
        const rgb = artColor !== null && artColor !== undefined
          ? scaleRgb(hexToRgb(artColor), 0.55)
          : sideDark;
        setPixel(c, px, py, rgb);
      }
      // Bottom rim shadow.
      setPixel(c, px, Math.round(edge) - 1 + depthPx, sideDarker);
    }
  }

  // Top face.
  for (let py = 0; py < topH; py++) {
    for (let px = 0; px < W; px++) {
      const dx = (px + 0.5 - W / 2) / (W / 2);
      const dy = (py + 0.5 - topH / 2) / (topH / 2);
      if (Math.abs(dx) + Math.abs(dy) > 1) continue;
      const u = (dx + dy) * 0.5 + 0.5;
      const v = (dy - dx) * 0.5 + 0.5;
      const sx = Math.min(7, Math.max(0, Math.floor(u * 8)));
      const sy = Math.min(7, Math.max(0, Math.floor(v * 8)));
      const ch = rows[sy][sx];
      const rgb = ch === '.' || ch === ' ' ? base : hexToRgb(PALETTE[ch]);
      setPixel(c, px, py, rgb);
    }
  }
  return c;
}

for (const id of TERRAIN_ORDER) {
  for (const s of [1, 2]) {
    const c = renderIsoTile(id, s);
    const rel = `tiles/iso/${id}-${64 * s}.png`;
    save(c, rel);
    const item = manifest.sections.tiles.find((t) => t.id === id);
    if (item) (item.iso ??= {})[64 * s] = rel;
  }
}

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------

const UNIT_ORDER = ['wizard', 'dragon', 'imp', 'brute', 'beast', 'flyer', 'spider', 'croc', 'demon', 'undead', 'pixie'];
const UNIT_LABELS = {
  wizard: 'Волшебник', dragon: 'Дракон', imp: 'Гоблин / гном', brute: 'Тролль / великан',
  beast: 'Зверь', flyer: 'Летун', spider: 'Паук', croc: 'Крокодил', demon: 'Демон',
  undead: 'Нежить', pixie: 'Пикси',
};
const UNIT_COLORS = {
  white: 0xffffff,
  gold: 0xffd040,
  blue: 0x40a0ff,
  green: 0x40e070,
  red: 0xff6060,
  neutral: 0x9a9a9a,
};

for (const key of UNIT_ORDER) {
  const rows = UNIT_ART[key];
  const item = { id: key, name: UNIT_LABELS[key], files: {} };
  for (const [colorName, hex] of Object.entries(UNIT_COLORS)) {
    for (const s of [8, 16]) {
      const c = makeCanvas(rows[0].length * s, rows.length * s);
      drawArt(c, rows, PALETTE, { scale: s, tint: hex });
      const rel = `units/${key}-${colorName}-${16 * s}.png`;
      save(c, rel);
      (item.files[colorName] ??= {})[16 * s] = rel;
    }
  }
  register('units', item);
}

// Units sheet (white, 128px each, 4 columns).
{
  const cell = 128;
  const cols = 4;
  const rowsN = Math.ceil(UNIT_ORDER.length / cols);
  const sheet = makeCanvas(cols * cell, rowsN * cell);
  const frames = {};
  UNIT_ORDER.forEach((key, i) => {
    const tx = (i % cols) * cell;
    const ty = Math.floor(i / cols) * cell;
    const c = makeCanvas(128, 128);
    drawArt(c, UNIT_ART[key], PALETTE, { scale: 8 });
    blit(sheet, c, tx, ty);
    frames[key] = { x: tx, y: ty, w: cell, h: cell };
  });
  save(sheet, 'units/unitset-white-128.png');
  writeFileSync(
    join(OUT, 'units/unitset-white-128.json'),
    JSON.stringify({ image: 'unitset-white-128.png', tileSize: cell, columns: cols, frames }, null, 2) + '\n',
  );
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

const ITEM_ORDER = ['treasure', 'weapon', 'shield', 'potion', 'food', 'other'];
const ITEM_LABELS = {
  treasure: 'Сокровище', weapon: 'Оружие', shield: 'Щит', potion: 'Зелье', food: 'Еда', other: 'Прочее',
};

for (const key of ITEM_ORDER) {
  const rows = ITEM_ART[key];
  const files = {};
  for (const s of [8, 16, 32]) {
    const c = makeCanvas(rows[0].length * s, rows.length * s);
    drawArt(c, rows, PALETTE, { scale: s });
    const rel = `items/${key}-${8 * s}.png`;
    save(c, rel);
    files[8 * s] = rel;
  }
  register('items', { id: key, name: ITEM_LABELS[key], files });
}

// ---------------------------------------------------------------------------
// Tiling patterns (4x4 repeats at 64px cell)
// ---------------------------------------------------------------------------

for (const id of ['grass', 'tall_grass', 'forest', 'swamp', 'water', 'road', 'floor', 'wall', 'door', 'rock']) {
  const tile = renderTopdownTile(id, 64, true);
  const c = makeCanvas(256, 256);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) blit(c, tile, x * 64, y * 64);
  save(c, `patterns/${id}-256.png`);
  register('patterns', { id, name: `${TERRAIN[id].name} (бесшовный паттерн 256×256)`, file: `patterns/${id}-256.png` });
}

// ---------------------------------------------------------------------------
// Composed scenes
// ---------------------------------------------------------------------------

const SCENE_TILES = {
  g: 'grass', '"': 'tall_grass', f: 'forest', s: 'swamp', w: 'water', r: 'road',
  '.': 'floor', '#': 'wall', d: 'door', R: 'rock', b: 'bridge', v: 'vine',
  '*': 'fire', o: 'blob', c: 'cauldron', P: 'portal',
};

function renderTileFilled(id, size) {
  return renderTopdownTile(id, size, true);
}

// Top-down scene: 16 x 10 tiles at 64 px = 1024 x 640.
{
  const map = [
    'ffffgg""""ggffff',
    'ffgggg""""ggggff',
    'fggggggggggggggf',
    'ggggg#####gggggg',
    'ggggg#...#ggwwgg',
    'ggggg#.c.#ggwwgg',
    'ggggg#...#gggggg',
    'ggggg##d##gggggg',
    'ggwwgggggggRRggg',
    'gwwwwggggggggggg',
  ];
  const cell = 64;
  const scene = makeCanvas(map[0].length * cell, map.length * cell, [5, 5, 8]);
  const tiles = map.map((row) => [...row].map((ch) => SCENE_TILES[ch] ?? 'grass'));
  for (let y = 0; y < tiles.length; y++) {
    for (let x = 0; x < tiles[y].length; x++) {
      blit(scene, renderTileFilled(tiles[y][x], cell), x * cell, y * cell);
    }
  }
  // Items.
  const placeItem = (key, cx, cy, size = 64) => {
    const rows = ITEM_ART[key];
    const scale = size / rows[0].length;
    const c = makeCanvas(size, size);
    drawArt(c, rows, PALETTE, { scale });
    blit(scene, c, cx * cell + (cell - size) / 2, cy * cell + (cell - size) / 2);
  };
  placeItem('treasure', 12, 8, 56);
  placeItem('weapon', 11, 2, 56);
  placeItem('shield', 2, 8, 56);
  placeItem('potion', 5, 5, 56);
  placeItem('food', 1, 1, 56);
  // Units (top-down sprites at 64 px).
  const placeUnit = (key, cx, cy, color) => {
    const rows = UNIT_ART[key];
    const c = makeCanvas(64, 64);
    drawArt(c, rows, PALETTE, { scale: 4, tint: color });
    blit(scene, c, cx * cell, cy * cell);
  };
  placeUnit('wizard', 9, 5, UNIT_COLORS.gold);
  placeUnit('imp', 10, 4, UNIT_COLORS.gold);
  placeUnit('imp', 8, 6, UNIT_COLORS.gold);
  placeUnit('brute', 12, 4, UNIT_COLORS.blue);
  placeUnit('undead', 13, 5, UNIT_COLORS.blue);
  placeUnit('beast', 3, 3, UNIT_COLORS.green);
  placeUnit('dragon', 6, 1, UNIT_COLORS.red);
  save(scene, 'scenes/scene-topdown-1024.png');
  register('scenes', { id: 'scene-topdown', name: 'Сцена сверху 1024×640', file: 'scenes/scene-topdown-1024.png', width: 1024, height: 640 });
}

// Isometric scene: 10 x 10 iso tiles at 64 px diamonds.
{
  const map = [
    'ffffgggggg',
    'ffgggggggg',
    'fggg####gg',
    'gggg#..#gg',
    'gggg#c.#gg',
    'gggg#..dgg',
    'gggg####gg',
    'ggwwgggggg',
    'gwwwwggggg',
    'gggggggggg',
  ];
  const s = 1; // 64 px diamond
  const cellW = 64;
  const cellH = 32;
  const cols = map[0].length;
  const rowsN = map.length;
  const originX = rowsN * 32 + 40;
  const originY = 30;
  const scene = makeCanvas((cols + rowsN) * 32 + 80, (cols + rowsN) * 16 + 90, [5, 5, 8]);
  let painted = 0;
  for (let sum = 0; sum <= cols + rowsN - 2; sum++) {
    for (let y = 0; y < rowsN; y++) {
      const x = sum - y;
      if (x < 0 || x >= cols) continue;
      const id = SCENE_TILES[map[y][x]] ?? 'grass';
      const tile = renderIsoTile(id, s);
      const px = originX + (x - y) * 32 - 32;
      const py = originY + (x + y) * 16;
      blit(scene, tile, px, py);
      // Units and items at cell centres for a few cells.
      painted++;
    }
  }
  const placeIsoUnit = (key, x, y, color) => {
    const rows = UNIT_ART[key];
    const c = makeCanvas(64, 64);
    drawArt(c, rows, PALETTE, { scale: 4, tint: color });
    const px = originX + (x - y) * 32 - 32;
    const py = originY + (x + y) * 16;
    blit(scene, c, px, py - 22);
  };
  placeIsoUnit('wizard', 5, 4, UNIT_COLORS.gold);
  placeIsoUnit('imp', 6, 4, UNIT_COLORS.gold);
  placeIsoUnit('imp', 4, 5, UNIT_COLORS.gold);
  placeIsoUnit('brute', 7, 5, UNIT_COLORS.blue);
  placeIsoUnit('undead', 8, 6, UNIT_COLORS.blue);
  placeIsoUnit('beast', 2, 2, UNIT_COLORS.green);
  placeIsoUnit('dragon', 7, 1, UNIT_COLORS.red);
  void painted;
  save(scene, 'scenes/scene-iso-640.png');
  register('scenes', { id: 'scene-iso', name: 'Изометрическая сцена', file: 'scenes/scene-iso-640.png', width: scene.w, height: scene.h });
}

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// Catalog page (public/landing/index.html)
// ---------------------------------------------------------------------------

function esc(v) {
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function writeCatalog() {
  const sections = manifest.sections;
  const heroFiles = ['hero/hero-3d.png', 'hero/hero-3d-dungeon.png'].filter((f) => existsSync(join(OUT, f)));

  // HD pack (CC0 Dungeon Crawl Stone Soup tiles) built by export-hd-landing-assets.py.
  let hd = null;
  const hdManifestPath = join(OUT, 'hd', 'manifest.json');
  if (existsSync(hdManifestPath)) {
    try {
      hd = JSON.parse(readFileSync(hdManifestPath, 'utf8'));
    } catch {
      hd = null;
    }
  }
  let hdHtml = '';
  if (hd) {
    const hdBase = 'hd/';
    const hdTiles = hd.sections.tiles.map((t) => {
      const img = hdBase + t.files['128'];
      const ink = t.ink && t.ink['128'] ? hdBase + t.ink['128'] : null;
      return `<figure class="card">
        <div class="preview tile-preview" style="background:#0c0c12">
          <img src="${esc(img)}" alt="${esc(t.name)}" loading="lazy" />
          ${ink ? `<img class="ink" src="${esc(ink)}" alt="" loading="lazy" />` : ''}
        </div>
        <figcaption><b>${esc(t.name)}</b><span class="meta">${esc(t.id)} · 64 / 128 / 256 px${ink ? ' · + ink-слой' : ''}</span>
        <code class="path" data-copy="${esc(img)}">${esc(img)}</code>
        ${ink ? `<code class="path" data-copy="${esc(ink)}">${esc(ink)}</code>` : ''}</figcaption>
      </figure>`;
    }).join('\n');
    const hdVariants = hd.sections.variants.map((v) => `<figure class="card">
        <div class="preview unit-preview"><img src="${esc(hdBase + v.file)}" alt="${esc(v.name)}" loading="lazy" /></div>
        <figcaption><b>${esc(v.name)}</b><span class="meta">${esc(v.id)}</span>
        <code class="path" data-copy="${esc(hdBase + v.file)}">${esc(hdBase + v.file)}</code></figcaption></figure>`).join('\n');
    const hdObjects = hd.sections.objects.map((v) => `<figure class="card">
        <div class="preview unit-preview"><img src="${esc(hdBase + v.file)}" alt="${esc(v.name)}" loading="lazy" /></div>
        <figcaption><b>${esc(v.name)}</b><span class="meta">${esc(v.id)}</span>
        <code class="path" data-copy="${esc(hdBase + v.file)}">${esc(hdBase + v.file)}</code></figcaption></figure>`).join('\n');
    const hdItems = hd.sections.items.map((v) => `<figure class="card">
        <div class="preview item-preview"><img src="${esc(hdBase + v.files['128'])}" alt="${esc(v.name)}" loading="lazy" /></div>
        <figcaption><b>${esc(v.name)}</b><span class="meta">${esc(v.id)}</span>
        <code class="path" data-copy="${esc(hdBase + v.files['128'])}">${esc(hdBase + v.files['128'])}</code></figcaption></figure>`).join('\n');
    const hdPatterns = hd.sections.patterns.map((v) => `<figure class="card wide">
        <div class="preview pattern-preview" style="background-image:url('${esc(hdBase + v.file)}')"></div>
        <figcaption><b>${esc(v.name)}</b><code class="path" data-copy="${esc(hdBase + v.file)}">${esc(hdBase + v.file)}</code></figcaption></figure>`).join('\n');
    const hdScenes = hd.sections.scenes.map((v) => `<figure class="card wide">
        <div class="preview scene-preview"><img src="${esc(hdBase + v.file)}" alt="${esc(v.name)}" loading="lazy" /></div>
        <figcaption><b>${esc(v.name)}</b><span class="meta">${v.width}×${v.height}</span>
        <code class="path" data-copy="${esc(hdBase + v.file)}">${esc(hdBase + v.file)}</code></figcaption></figure>`).join('\n');
    hdHtml = `<section id="hd"><h2>HD-пак — Dungeon Crawl Stone Soup tiles (CC0, 32×32)</h2>
      <p class="note">Красивые детализированные тайлы стен, травы, воды и декора. Лицензия CC0 1.0 (${esc(hd.source)}), файлы <code>hd/LICENSE_CC0.txt</code> и <code>hd/manifest.json</code>.</p>
      <h3>Готовая сцена</h3><div class="scene-grid">${hdScenes}</div>
      <h3>Террейн — 16 типов (заливка и ink-слой)</h3><div class="grid">${hdTiles}</div>
      <h3>Варианты террейна и декор</h3><div class="grid">${hdVariants}</div>
      <h3>Объекты</h3><div class="grid">${hdObjects}</div>
      <h3>Предметы</h3><div class="grid">${hdItems}</div>
      <h3>Паттерны</h3><div class="grid">${hdPatterns}</div>
    </section>`;
  }
  const tileCards = sections.tiles.map((t) => {
    const img = t.files[128].filled;
    const ink = t.files[128].ink;
    return `<figure class="card">
      <div class="preview tile-preview">
        <img src="${esc(img)}" alt="${esc(t.name)}" loading="lazy" />
        <img class="ink" src="${esc(ink)}" alt="" loading="lazy" />
      </div>
      <figcaption><b>${esc(t.name)}</b><span class="meta">${esc(t.id)} · ${esc(t.baseColor)}</span>
      <code class="path" data-copy="${esc(img)}">${esc(img)}</code>
      <code class="path" data-copy="${esc(ink)}">${esc(ink)}</code></figcaption>
    </figure>`;
  }).join('\n');

  const isoCards = sections.tiles.map((t) => {
    const img = t.iso[128];
    return `<figure class="card">
      <div class="preview iso-preview"><img src="${esc(img)}" alt="${esc(t.name)}" loading="lazy" /></div>
      <figcaption><b>${esc(t.name)}</b><span class="meta">iso 128×116</span>
      <code class="path" data-copy="${esc(img)}">${esc(img)}</code></figcaption>
    </figure>`;
  }).join('\n');

  const unitCards = sections.units.map((u) => {
    const img = u.files.gold[128];
    return `<figure class="card">
      <div class="preview unit-preview"><img src="${esc(img)}" alt="${esc(u.name)}" loading="lazy" /></div>
      <figcaption><b>${esc(u.name)}</b><span class="meta">${esc(u.id)} · white / gold / blue / green / red / neutral</span>
      <code class="path" data-copy="${esc(img)}">${esc(img)}</code></figcaption>
    </figure>`;
  }).join('\n');

  const itemCards = sections.items.map((it) => {
    const img = it.files[128];
    return `<figure class="card">
      <div class="preview item-preview"><img src="${esc(img)}" alt="${esc(it.name)}" loading="lazy" /></div>
      <figcaption><b>${esc(it.name)}</b><span class="meta">${esc(it.id)}</span>
      <code class="path" data-copy="${esc(img)}">${esc(img)}</code></figcaption>
    </figure>`;
  }).join('\n');

  const patternCards = sections.patterns.map((p) => `<figure class="card wide">
      <div class="preview pattern-preview" style="background-image:url('${esc(p.file)}')"></div>
      <figcaption><b>${esc(p.name)}</b><code class="path" data-copy="${esc(p.file)}">${esc(p.file)}</code></figcaption>
    </figure>`).join('\n');

  const sceneCards = sections.scenes.map((sc) => `<figure class="card wide">
      <div class="preview scene-preview"><img src="${esc(sc.file)}" alt="${esc(sc.name)}" loading="lazy" /></div>
      <figcaption><b>${esc(sc.name)}</b><span class="meta">${sc.width}×${sc.height}</span>
      <code class="path" data-copy="${esc(sc.file)}">${esc(sc.file)}</code></figcaption>
    </figure>`).join('\n');

  const heroHtml = heroFiles.length
    ? `<section id="hero"><h2>Hero-кадры из игры</h2><div class="hero-grid">${heroFiles.map((f) => `<figure class="card wide"><div class="preview hero-preview"><img src="${esc(f)}" alt="Hero" /></div><figcaption><code class="path" data-copy="${esc(f)}">${esc(f)}</code></figcaption></figure>`).join('')}</div></section>`
    : '';

  const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Lords of Chaos — ассеты для лэндинга</title>
<style>
  :root { --bg:#0b0b10; --panel:#12121a; --line:#23233a; --ink:#e6e6ee; --muted:#8a8aa2; --gold:#ffd040; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font-family: system-ui, sans-serif; }
  main { max-width: 1200px; margin: 0 auto; padding: 32px 20px 64px; }
  header h1 { margin:0 0 6px; color:var(--gold); letter-spacing:.08em; font-size:2rem; }
  header p { margin:0 0 8px; color:var(--muted); }
  nav { display:flex; flex-wrap:wrap; gap:10px; margin:18px 0 8px; }
  nav a { color:var(--ink); text-decoration:none; border:1px solid var(--line); border-radius:999px; padding:4px 12px; font-size:.82rem; }
  nav a:hover { border-color:var(--gold); color:var(--gold); }
  section { margin-top: 34px; }
  h2 { font-size:1.1rem; color:var(--gold); margin:0 0 12px; }
  h3 { font-size:.92rem; color:#c8c8e0; margin:18px 0 8px; }
  .grid { display:grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
  .hero-grid, .scene-grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 12px; }
  .card { margin:0; background:var(--panel); border:1px solid var(--line); border-radius:10px; padding:10px; display:flex; flex-direction:column; gap:8px; }
  .card.wide { }
  .preview { display:flex; align-items:center; justify-content:center; background:#08080d; border-radius:6px; padding:8px; min-height:96px; }
  .preview img { image-rendering: pixelated; max-width:100%; height:auto; }
  .tile-preview { position:relative; }
  .tile-preview .ink { position:absolute; opacity:.95; }
  .iso-preview { min-height:120px; }
  .unit-preview img, .item-preview img { width:96px; height:96px; object-fit:contain; }
  .pattern-preview { min-height:140px; background-size: 128px 128px; background-repeat: repeat; image-rendering: pixelated; }
  .scene-preview img, .hero-preview img { width:100%; height:auto; image-rendering: pixelated; border-radius:4px; }
  figcaption { display:flex; flex-direction:column; gap:3px; font-size:.84rem; }
  .meta { color:var(--muted); font-size:.74rem; }
  .path { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size:.7rem; color:#b8b8cc; background:#181824; border:1px solid var(--line); border-radius:4px; padding:2px 5px; cursor:pointer; overflow-wrap:anywhere; }
  .path:hover { border-color:var(--gold); color:var(--gold); }
  .note { color:var(--muted); font-size:.82rem; margin-top:8px; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .toast { position:fixed; left:50%; bottom:24px; transform:translateX(-50%); background:var(--gold); color:#151510; font-weight:600; padding:6px 14px; border-radius:6px; opacity:0; transition:opacity .2s; pointer-events:none; }
  .toast.show { opacity:1; }
</style>
</head>
<body>
<main>
  <header>
    <h1>LORDS OF CHAOS — ассеты для лэндинга</h1>
    <p>Два пака: <b>HD</b> — детализированные CC0-тайлы Dungeon Crawl Stone Soup (стены, трава, вода, декор, сцена); ниже — <b>пиксель-графика ремейка</b> (тайлы, изометрия, юниты, предметы, паттерны). Оригинальные ассеты Mythos/Blade не используются.</p>
    <p class="note">Клик по пути копирует его. Полный список файлов — <a href="manifest.json" style="color:var(--gold)">manifest.json</a>. Пересборка: <code>node scripts/export-landing-assets.mjs</code>.</p>
    <nav>
      ${hd ? '<a href="#hd">HD-пак (CC0)</a>' : ''}
      ${heroFiles.length ? '<a href="#hero">Hero</a>' : ''}
      <a href="#tiles">Тайлы (сверху)</a>
      <a href="#iso">Изометрия</a>
      <a href="#units">Юниты</a>
      <a href="#items">Предметы</a>
      <a href="#patterns">Паттерны</a>
      <a href="#scenes">Сцены</a>
    </nav>
  </header>
  ${hdHtml}
  ${heroHtml}
  <section id="tiles"><h2>Тайлы террейна — вид сверху (заливка и ink-слой)</h2><div class="grid">${tileCards}</div></section>
  <section id="iso"><h2>Изометрические тайлы (2:1, с боковыми гранями)</h2><div class="grid">${isoCards}</div></section>
  <section id="units"><h2>Спрайты юнитов 16×16 (показаны в золотом цвете игрока)</h2><div class="grid">${unitCards}</div></section>
  <section id="items"><h2>Иконки предметов 8×8</h2><div class="grid">${itemCards}</div></section>
  <section id="patterns"><h2>Бесшовные паттерны для фонов</h2><div class="grid">${patternCards}</div></section>
  <section id="scenes"><h2>Готовые сцены</h2><div class="scene-grid">${sceneCards}</div></section>
</main>
<div class="toast" id="toast">Путь скопирован</div>
<script>
  const toast = document.getElementById('toast');
  document.querySelectorAll('[data-copy]').forEach((el) => {
    el.addEventListener('click', async () => {
      const text = el.getAttribute('data-copy');
      try { await navigator.clipboard.writeText(text); } catch { /* clipboard may be blocked */ }
      toast.textContent = 'Скопировано: ' + text;
      toast.classList.add('show');
      setTimeout(() => toast.classList.remove('show'), 1400);
    });
  });
</script>
</body>
</html>
`;
  writeFileSync(join(OUT, 'index.html'), html);
}

writeCatalog();

writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('landing assets written to', OUT);
console.log('tiles:', manifest.sections.tiles?.length, 'units:', manifest.sections.units?.length,
  'items:', manifest.sections.items?.length, 'patterns:', manifest.sections.patterns?.length,
  'scenes:', manifest.sections.scenes?.length);
