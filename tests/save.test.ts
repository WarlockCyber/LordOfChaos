import { describe, expect, it } from 'vitest';
import { createGame, endTurn, moveUnit, reachableTiles, aiTakeTurn } from '../src/core/state';
import {
  SAVE_VERSION,
  exportFileName,
  makePayload,
  parseSave,
  saveMeta,
  serializeGame,
  snapshotState,
} from '../src/core/save';

describe('save serialisation', () => {
  it('round-trips a running game without losing state', () => {
    const s = createGame('many_coloured_land', 42, { players: 2 });
    const mage = s.units.find((u) => u.owner === 1)!;
    const reach = reachableTiles(s, mage);
    const step = [...reach.values()].find((c) => c.x !== mage.x || c.y !== mage.y)!;
    expect(moveUnit(s, mage.id, step.x, step.y).ok).toBe(true);
    s.events.push({ type: 'turn', playerId: 1 });

    const text = serializeGame(s, 'iso', 1000);
    const parsed = parseSave(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.save.version).toBe(SAVE_VERSION);
    expect(parsed.save.savedAt).toBe(1000);
    expect(parsed.save.viewMode).toBe('iso');
    const loaded = parsed.save.state;
    expect(loaded.scenarioId).toBe(s.scenarioId);
    expect(loaded.seed).toBe(s.seed);
    expect(loaded.width).toBe(36);
    expect(loaded.terrain).toEqual(s.terrain);
    expect(loaded.units).toEqual(s.units);
    expect(loaded.players).toEqual(s.players);
    expect(loaded.currentPlayer).toBe(s.currentPlayer);
    expect(loaded.turn).toBe(s.turn);
    expect(loaded.rngCounter).toBe(s.rngCounter);
    expect(loaded.portal).toEqual(s.portal);
    expect(loaded.droppedItems).toEqual(s.droppedItems);
    // Transient view events are never replayed on load.
    expect(loaded.events).toEqual([]);
    expect(s.events.length).toBeGreaterThan(0);
  });

  it('can continue a loaded game with the same results as the original', () => {
    const a = createGame('slayers_dungeon', 7, { players: 1 });
    const text = serializeGame(a, 'iso');
    const parsed = parseSave(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const b = parsed.save.state;

    // Same seed + same restored counters means the next RNG draws match.
    endTurn(a);
    endTurn(b);
    aiTakeTurn(a);
    aiTakeTurn(b);
    expect(b.turn).toBe(a.turn);
    expect(b.currentPlayer).toBe(a.currentPlayer);
    expect(b.units.map((u) => [u.id, u.x, u.y, u.con, u.ap])).toEqual(
      a.units.map((u) => [u.id, u.x, u.y, u.con, u.ap]),
    );
  });

  it('snapshot copies state so later mutations do not leak into a save', () => {
    const s = createGame('many_coloured_land', 1, { players: 1 });
    const payload = makePayload(s, 'flat', 5);
    const apBefore = s.units[0].ap;
    s.units[0].ap -= 1;
    expect(payload.state.units[0].ap).toBe(apBefore);
    expect(s.units[0].ap).not.toBe(apBefore);
  });

  it('produces metadata and an export file name', () => {
    const s = createGame('ragarils_domain', 3, { players: 1 });
    const payload = makePayload(s, 'iso', 123);
    const meta = saveMeta(payload);
    expect(meta.scenarioId).toBe('ragarils_domain');
    expect(meta.scenarioName).toBe("Ragaril's Domain");
    expect(meta.turn).toBe(1);
    expect(meta.players).toBe(1);
    expect(meta.savedAt).toBe(123);
    expect(exportFileName(payload)).toBe('lords-of-chaos-ragarils_domain-r1.json');
  });
});

describe('save validation', () => {
  it('rejects non-JSON and unknown versions', () => {
    const bad = parseSave('not json');
    expect(bad.ok).toBe(false);
    const future = parseSave(JSON.stringify({ version: SAVE_VERSION + 1, state: {} }));
    expect(future.ok).toBe(false);
    const missing = parseSave(JSON.stringify({ state: {} }));
    expect(missing.ok).toBe(false);
  });

  it('rejects a corrupted state and names the problem', () => {
    const s = createGame('many_coloured_land', 1, { players: 1 });
    const payload = JSON.parse(serializeGame(s)) as { version: number; state: Record<string, unknown> };

    const noTerrain = JSON.parse(JSON.stringify(payload));
    noTerrain.state.terrain = noTerrain.state.terrain.slice(1);
    expect(parseSave(JSON.stringify(noTerrain)).ok).toBe(false);

    const badScenario = JSON.parse(JSON.stringify(payload));
    badScenario.state.scenarioId = 'no_such_scenario';
    expect(parseSave(JSON.stringify(badScenario)).ok).toBe(false);

    const badTurn = JSON.parse(JSON.stringify(payload));
    badTurn.state.turn = 0;
    const res = parseSave(JSON.stringify(badTurn));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/раунд/i);

    const badTerrain = JSON.parse(JSON.stringify(payload));
    badTerrain.state.terrain[0] = 'lava';
    expect(parseSave(JSON.stringify(badTerrain)).ok).toBe(false);

    const badUnit = JSON.parse(JSON.stringify(payload));
    badUnit.state.units[0].items = 'sword';
    expect(parseSave(JSON.stringify(badUnit)).ok).toBe(false);
  });

  it('normalises missing optional fields from older saves', () => {
    const s = createGame('many_coloured_land', 1, { players: 1 });
    const payload = JSON.parse(serializeGame(s)) as { version: number; state: Record<string, unknown> };
    delete payload.state.portalAppearTurn;
    delete payload.state.portalDuration;
    delete payload.state.events;
    const res = parseSave(JSON.stringify(payload));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.save.state.portalAppearTurn).toBeGreaterThan(0);
      expect(res.save.state.events).toEqual([]);
      expect(snapshotState(res.save.state).events).toEqual([]);
    }
  });
});
