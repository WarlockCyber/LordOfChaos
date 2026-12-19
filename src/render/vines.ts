// Procedural tangle-vine thickets for the 3D view (Tangle Vine spell terrain).
// Each vine tile is a low-poly tangle of curling stems with leaves and small
// blossoms, built once as two seeded variants and drawn with InstancedMesh —
// so a whole patch of vines costs two draw calls instead of a stack of cubes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface VineVariant {
  geometry: THREE.BufferGeometry;
  materials: THREE.Material[];
}

let cache: VineVariant[] | null = null;

function seeded(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildVariant(seed: number): VineVariant {
  const rnd = seeded(seed);
  const stems: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const blossoms: THREE.BufferGeometry[] = [];

  const stemCount = 5 + Math.floor(rnd() * 2);
  for (let s = 0; s < stemCount; s++) {
    const a0 = (s / stemCount) * Math.PI * 2 + rnd() * 0.8;
    const r0 = 0.06 + rnd() * 0.18;
    const height = 0.48 + rnd() * 0.3;
    const swirl = 0.5 + rnd() * 0.5;
    const pts: THREE.Vector3[] = [];
    const steps = 5;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = a0 + t * swirl * Math.PI;
      const rad = r0 + t * (0.2 + rnd() * 0.12);
      pts.push(new THREE.Vector3(Math.cos(ang) * rad, t * height, Math.sin(ang) * rad));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    stems.push(new THREE.TubeGeometry(curve, 14, 0.022, 5, false));

    // Leaves sprouting along the stem.
    for (let k = 0; k < 5; k++) {
      const t = 0.18 + k * 0.17 + rnd() * 0.04;
      if (t > 0.98) break;
      const p = curve.getPoint(t);
      const side = k % 2 === 0 ? 1 : -1;
      const leaf = new THREE.SphereGeometry(1, 5, 3);
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(rnd() * 0.8 - 0.4, rnd() * Math.PI * 2, side * 0.7 + rnd() * 0.4),
      );
      const mat = new THREE.Matrix4().compose(
        p.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.07, 0, (rnd() - 0.5) * 0.07)),
        q,
        new THREE.Vector3(0.085, 0.02, 0.05),
      );
      leaf.applyMatrix4(mat);
      leaves.push(leaf);
    }

    // Small red-pink bell blossoms at the tips of every other stem.
    if (s % 2 === 0) {
      const tip = curve.getPoint(1);
      const flower = new THREE.SphereGeometry(0.034, 6, 4);
      flower.translate(tip.x, tip.y + 0.02, tip.z);
      blossoms.push(flower);
    }
  }

  // Low ground leaves around the base.
  for (let i = 0; i < 8; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.36;
    const leaf = new THREE.SphereGeometry(1, 5, 3);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * Math.PI * 2, 0));
    const mat = new THREE.Matrix4().compose(
      new THREE.Vector3(Math.cos(a) * r, 0.03 + rnd() * 0.05, Math.sin(a) * r),
      q,
      new THREE.Vector3(0.09, 0.02, 0.055),
    );
    leaf.applyMatrix4(mat);
    leaves.push(leaf);
  }

  const stemGeo = mergeGeometries(stems, false);
  const leafGeo = mergeGeometries(leaves, false);
  const blossomGeo = mergeGeometries(blossoms, false);
  for (const g of [...stems, ...leaves, ...blossoms]) g.dispose();
  if (!stemGeo || !leafGeo || !blossomGeo) {
    throw new Error('vines: failed to merge geometry');
  }
  // One merged geometry with three material groups: stems, leaves, blossoms.
  const geometry = mergeGeometries([stemGeo, leafGeo, blossomGeo], true);
  stemGeo.dispose();
  leafGeo.dispose();
  blossomGeo.dispose();
  if (!geometry) throw new Error('vines: failed to merge groups');

  const materials = [
    new THREE.MeshLambertMaterial({ color: 0x2b5c2a }),
    new THREE.MeshLambertMaterial({ color: 0x55b34c }),
    new THREE.MeshLambertMaterial({ color: 0xd94b6a, emissive: 0x3a0f1a, emissiveIntensity: 0.5 }),
  ];
  return { geometry, materials };
}

/** Two seeded vine thicket variants (built lazily, shared for all tiles). */
export function getVineVariants(): VineVariant[] {
  if (!cache) cache = [buildVariant(1), buildVariant(2)];
  return cache;
}
