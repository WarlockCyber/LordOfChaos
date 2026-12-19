// Snapshots of the 3D unit models (rendered by scripts/render-unit-snapshots.mjs
// into public/models/snaps/<assetKey>.webp).
//
// The game view shows a snapshot as the unit sprite while the glTF model is
// still loading (lazy assets are fetched on first appearance) or when a model
// cannot be loaded at all, so units never fall back to flat pixel-art sprites.
import * as THREE from 'three';

const images = new Map<string, HTMLImageElement>();
const textures = new Map<string, THREE.Texture>();
const pending = new Map<string, Promise<HTMLImageElement | null>>();

function snapshotUrl(assetKey: string): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base.replace(/\/$/, '')}/models/snaps/${assetKey}.webp`;
}

function loadUnitSnapshot(assetKey: string): Promise<HTMLImageElement | null> {
  const existing = images.get(assetKey);
  if (existing) return Promise.resolve(existing);
  const inFlight = pending.get(assetKey);
  if (inFlight) return inFlight;
  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      images.set(assetKey, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = snapshotUrl(assetKey);
  }).finally(() => {
    pending.delete(assetKey);
  });
  pending.set(assetKey, promise);
  return promise;
}

/** Await the snapshot images for the given assets (idempotent). */
export async function preloadUnitSnapshots(assetKeys: Iterable<string>): Promise<void> {
  const keys = [...new Set(assetKeys)];
  await Promise.all(keys.map((key) => loadUnitSnapshot(key)));
}

/** Loaded HTML image for an asset, or null while loading / when missing. */
export function unitSnapshotImage(assetKey: string): HTMLImageElement | null {
  return images.get(assetKey) ?? null;
}

/** Smooth-filtered texture of a snapshot image, or null if it is not loaded. */
export function unitSnapshotTexture(assetKey: string): THREE.Texture | null {
  const cached = textures.get(assetKey);
  if (cached) return cached;
  const img = images.get(assetKey);
  if (!img) return null;
  const tex = new THREE.Texture(img);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  textures.set(assetKey, tex);
  return tex;
}
