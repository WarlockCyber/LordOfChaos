// HD terrain and item images (CC0 Dungeon Crawl Stone Soup tiles built by
// scripts/export-hd-landing-assets.py into public/landing/hd/). Both
// renderers call loadHdAssets(): once the images arrive they switch tile and
// item textures from the generated pixel art to the HD art; if loading fails
// the generated art stays in use.
import type { TerrainId } from '../core/types';
import type { ItemArtKey } from './art';

export type HdTileSize = 32 | 128;

const TERRAIN_IDS: TerrainId[] = [
  'grass', 'tall_grass', 'forest', 'swamp', 'water', 'road', 'floor', 'wall',
  'door', 'rock', 'bridge', 'vine', 'fire', 'blob', 'cauldron', 'portal',
];

/** ItemArtKey -> HD item slug (from hd/manifest.json). */
const ITEM_SLUGS: Record<ItemArtKey, string> = {
  treasure: 'treasure-gold',
  weapon: 'weapon-sword',
  shield: 'shield-buckler',
  potion: 'potion-red',
  food: 'food-apple',
  other: 'scroll',
};

/** Item defId -> HD icon slug (weapons and shields shown as "in use" badges). */
const ITEM_DEF_SLUGS: Record<string, string> = {
  sword: 'weapon-sword',
  knife: 'weapon-dagger',
  axe: 'weapon-axe',
  spear: 'weapon-halberd',
  bow: 'weapon-bow',
  shield: 'shield-buckler',
  magic_sword: 'weapon-sword',
  magic_knife: 'weapon-dagger',
  magic_axe: 'weapon-axe',
  magic_spear: 'weapon-halberd',
  magic_bow: 'weapon-bow',
  magic_shield: 'shield-buckler',
};

const tileImages = new Map<string, HTMLImageElement>();
const itemIconImages = new Map<string, HTMLImageElement>();
const itemImages = new Map<ItemArtKey, HTMLImageElement>();
const listeners = new Set<() => void>();
let started: Promise<void> | null = null;
let loaded = false;

function basePath(): string {
  const env = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  return (env?.BASE_URL ?? '/').replace(/\/$/, '');
}

export function hdAssetUrl(rel: string): string {
  return `${basePath()}/landing/hd/${rel.replace(/^\//, '')}`;
}

/** HD tile image for the game renderers, or null while unavailable. */
export function hdTileImage(id: TerrainId, size: HdTileSize): HTMLImageElement | null {
  return tileImages.get(`${id}:${size}`) ?? null;
}

/** HD item image (128px) for the map icons, or null while unavailable. */
export function hdItemImage(key: ItemArtKey): HTMLImageElement | null {
  return itemImages.get(key) ?? null;
}

/** HD icon for an item defId (weapon/shield), or null while unavailable. */
export function hdItemIcon(defId: string): HTMLImageElement | null {
  return itemIconImages.get(defId) ?? null;
}

export function hdTilesLoaded(): boolean {
  return loaded;
}

export function onHdTilesLoaded(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Load all HD tile/item images once; safe to call from multiple renderers. */
export function loadHdAssets(): Promise<void> {
  if (started) return started;
  started = (async () => {
    const jobs: Promise<void>[] = [];
    for (const id of TERRAIN_IDS) {
      for (const size of [32, 128] as const) {
        jobs.push(
          loadImage(hdAssetUrl(`tiles/topdown/${id}-${size}.png`)).then((img) => {
            if (img) tileImages.set(`${id}:${size}`, img);
          }),
        );
      }
    }
    for (const [key, slug] of Object.entries(ITEM_SLUGS) as [ItemArtKey, string][]) {
      jobs.push(
        loadImage(hdAssetUrl(`items/${slug}-128.png`)).then((img) => {
          if (img) itemImages.set(key, img);
        }),
      );
    }
    const iconSlugs = new Map<string, string[]>();
    for (const [defId, slug] of Object.entries(ITEM_DEF_SLUGS)) {
      const list = iconSlugs.get(slug);
      if (list) list.push(defId);
      else iconSlugs.set(slug, [defId]);
    }
    for (const [slug, defIds] of iconSlugs) {
      jobs.push(
        loadImage(hdAssetUrl(`items/${slug}-128.png`)).then((img) => {
          if (img) for (const defId of defIds) itemIconImages.set(defId, img);
        }),
      );
    }
    await Promise.all(jobs);
    if (tileImages.size > 0) {
      loaded = true;
      for (const cb of listeners) cb();
    }
  })();
  return started;
}
