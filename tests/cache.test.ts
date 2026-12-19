import { describe, expect, it } from 'vitest';
import { MISSIONS, validateMissions } from '../src/core/missions';
import { cacheLootFor, createGame, pickUp } from '../src/core/state';
import { ITEMS } from '../src/core/items';
import { TERRAIN, TERRAIN_CHARS } from '../src/core/terrain';
import { parseSave, serializeGame } from '../src/core/save';

function passable(rows: string[], x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= 36 || y >= 36) return false;
  const id = TERRAIN_CHARS[rows[y][x]];
  return !!id && TERRAIN[id].moveCost < 255 && id !== 'water';
}

function reachableFrom(rows: string[], sx: number, sy: number): Set<string> {
  const seen = new Set<string>([`${sx},${sy}`]);
  const queue: [number, number][] = [[sx, sy]];
  while (queue.length) {
    const [x, y] = queue.shift()!;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        const key = `${nx},${ny}`;
        if (seen.has(key) || !passable(rows, nx, ny)) continue;
        if (dx !== 0 && dy !== 0 && (!passable(rows, x + dx, y) || !passable(rows, x, y + dy))) continue;
        seen.add(key);
        queue.push([nx, ny]);
      }
    }
  }
  return seen;
}

function scrollOf(items: { defId: string; x?: number; y?: number }[]): { x?: number; y?: number }[] {
  return items.filter((it) => it.defId === 'secret_scroll');
}

describe('mission stash and secret scroll', () => {
  it('validates all missions including their stash cells', () => {
    expect(validateMissions()).toEqual([]);
    expect(MISSIONS.length).toBe(20);
  });

  it('gives every mission a reachable stash cell off the start, spawns, portals and items', () => {
    for (const m of MISSIONS) {
      expect(m.cache, m.id).toBeDefined();
      expect(passable(m.terrain, m.cache.x, m.cache.y), `${m.id}: cache (${m.cache.x},${m.cache.y}) blocked`).toBe(true);
      const seen = reachableFrom(m.terrain, m.start.x, m.start.y);
      expect(seen.has(`${m.cache.x},${m.cache.y}`), `${m.id}: cache unreachable`).toBe(true);
      expect(m.cache.x === m.start.x && m.cache.y === m.start.y, `${m.id}: cache on start`).toBe(false);
      for (const p of m.portals) {
        expect(p.x === m.cache.x && p.y === m.cache.y, `${m.id}: cache on portal`).toBe(false);
      }
      for (const sp of m.spawns) {
        expect(sp.x === m.cache.x && sp.y === m.cache.y, `${m.id}: cache on spawn ${sp.defId}`).toBe(false);
      }
      for (const it of m.items) {
        expect(it.x === m.cache.x && it.y === m.cache.y, `${m.id}: cache on item ${it.defId}`).toBe(false);
      }
    }
  });

  it('spawns exactly one secret scroll per mission on a random reachable land cell', () => {
    for (const m of MISSIONS) {
      for (const seed of [5, 17, 101]) {
        const s = createGame(m.id, seed, { players: 1, missionId: m.id });
        const scrolls = scrollOf(s.droppedItems);
        expect(scrolls.length, `${m.id} seed ${seed}`).toBe(1);
        const sc = scrolls[0];
        expect(sc.x, `${m.id}`).toBeTypeOf('number');
        expect(sc.y, `${m.id}`).toBeTypeOf('number');
        expect(passable(m.terrain, sc.x!, sc.y!), `${m.id} scroll (${sc.x},${sc.y}) blocked`).toBe(true);
        const seen = reachableFrom(m.terrain, m.start.x, m.start.y);
        expect(seen.has(`${sc.x},${sc.y}`), `${m.id} scroll unreachable`).toBe(true);
        expect(sc.x === m.cache.x && sc.y === m.cache.y, `${m.id}: scroll on stash`).toBe(false);
        // The scroll does not lie under a unit and does not share a cell with another item.
        const unit = s.units.find((u) => u.alive && u.x === sc.x && u.y === sc.y);
        expect(unit, `${m.id}: scroll under ${unit?.defId}`).toBeUndefined();
        const others = s.droppedItems.filter((it) => it !== sc && it.x === sc.x && it.y === sc.y);
        expect(others.length, `${m.id}: scroll shares a cell with ${others[0]?.defId}`).toBe(0);
      }
    }
  });

  it('places the scroll deterministically for a seed and randomly across seeds', () => {
    const positions = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      const a = scrollOf(createGame('m01_first_errand', seed, { players: 1, missionId: 'm01_first_errand' }).droppedItems)[0];
      const b = scrollOf(createGame('m01_first_errand', seed, { players: 1, missionId: 'm01_first_errand' }).droppedItems)[0];
      expect([a.x, a.y], `seed ${seed} deterministic`).toEqual([b.x, b.y]);
      positions.add(`${a.x},${a.y}`);
    }
    expect(positions.size).toBeGreaterThan(1);
  });

  it('picking up the secret scroll reveals the stash and spawns its loot there', () => {
    const m = MISSIONS[0];
    const s = createGame(m.id, 5, { players: 1, missionId: m.id });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    expect(s.mission?.cacheKnown).toBeFalsy();
    // Nothing lies at the stash cell before the scroll is read.
    expect(s.droppedItems.some((it) => it.x === m.cache.x && it.y === m.cache.y)).toBe(false);
    const sc = scrollOf(s.droppedItems)[0];
    w.x = sc.x!;
    w.y = sc.y!;
    w.ap = 34;
    const res = pickUp(s, w.id);
    expect(res.ok).toBe(true);
    expect(s.mission?.cacheKnown).toBe(true);
    expect(s.mission?.collected).toContain('secret_scroll');
    // Reading the scroll does not satisfy collect:scroll objectives.
    expect(s.mission?.collected).not.toContain('scroll');
    expect(s.log.some((l) => l.text.includes(`(${m.cache.x}, ${m.cache.y})`))).toBe(true);
    const loot = s.droppedItems.filter((it) => it.x === m.cache.x && it.y === m.cache.y);
    expect(loot.map((it) => it.defId).sort()).toEqual([...cacheLootFor(m)].sort());
    // The stash loot is real, pickable and gives treasure.
    w.x = m.cache.x;
    w.y = m.cache.y;
    w.ap = 34;
    const first = loot[0];
    expect(ITEMS[first.defId]).toBeDefined();
    expect(pickUp(s, w.id).ok).toBe(true);
    expect(w.items.some((it) => it.defId === first.defId)).toBe(true);
    // A second scroll pickup cannot duplicate the loot.
    const before = s.droppedItems.filter((it) => it.x === m.cache.x && it.y === m.cache.y).length;
    s.droppedItems.push({ defId: 'secret_scroll', x: w.x, y: w.y });
    w.ap = 34;
    pickUp(s, w.id);
    expect(s.droppedItems.filter((it) => it.x === m.cache.x && it.y === m.cache.y).length).toBe(before);
  });

  it('every mission stash yields loot once its scroll is read', () => {
    for (const m of MISSIONS) {
      const s = createGame(m.id, 9, { players: 1, missionId: m.id });
      const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
      const sc = scrollOf(s.droppedItems)[0];
      w.x = sc.x!;
      w.y = sc.y!;
      w.ap = 34;
      expect(pickUp(s, w.id).ok, `${m.id}: scroll pickup`).toBe(true);
      expect(s.mission?.cacheKnown, m.id).toBe(true);
      const atCache = s.droppedItems.filter((it) => it.x === m.cache.x && it.y === m.cache.y).map((it) => it.defId).sort();
      expect(atCache, m.id).toEqual([...cacheLootFor(m)].sort());
    }
  });

  it('keeps the revealed stash state through save and load', () => {
    const m = MISSIONS[0];
    const s = createGame(m.id, 5, { players: 1, missionId: m.id });
    const w = s.units.find((u) => u.kind === 'wizard' && u.owner === 1)!;
    const sc = scrollOf(s.droppedItems)[0];
    w.x = sc.x!;
    w.y = sc.y!;
    w.ap = 34;
    pickUp(s, w.id);
    const res = parseSave(serializeGame(s));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.save.state.mission?.cacheKnown).toBe(true);
    const atCache = res.save.state.droppedItems.filter((it) => it.x === m.cache.x && it.y === m.cache.y);
    expect(atCache.length).toBe(cacheLootFor(m).length);
  });

  it('normalises old saves without cacheKnown and rejects corrupted stash data', () => {
    const m = MISSIONS[0];
    const s = createGame(m.id, 5, { players: 1, missionId: m.id });
    const payload = JSON.parse(serializeGame(s));
    delete payload.state.mission.cacheKnown;
    const old = parseSave(JSON.stringify(payload));
    expect(old.ok).toBe(true);
    if (old.ok) expect(old.save.state.mission?.cacheKnown).toBe(false);
    payload.state.mission.cacheKnown = 'yes';
    expect(parseSave(JSON.stringify(payload)).ok).toBe(false);
  });
});
