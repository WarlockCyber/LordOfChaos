// Seeded PRNG (mulberry32) and helpers. Deterministic for replays and tests.

export interface Rng {
  next(): number; // [0, 1)
  int(maxExclusive: number): number; // [0, maxExclusive)
  chance(p: number): boolean;
  pick<T>(arr: readonly T[]): T;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRng(seed: number): Rng {
  const raw = mulberry32(seed);
  return {
    next: raw,
    int(maxExclusive: number): number {
      if (maxExclusive <= 0) return 0;
      return Math.floor(raw() * maxExclusive);
    },
    chance(p: number): boolean {
      return raw() < p;
    },
    pick<T>(arr: readonly T[]): T {
      return arr[Math.floor(raw() * arr.length)] as T;
    },
  };
}
