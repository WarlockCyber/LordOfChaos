import { parseMap } from './map';
import type { ScenarioDef } from './types';

// Three scenarios of the Spectrum original, built on 36x36 toroidal maps.
// Layouts are original (inspired by the scenario descriptions), terrain rules
// match the tile table in docs/reference/loc-rules.md.

class MapBuilder {
  rows: string[][];
  constructor(public w: number, public h: number, fill: string) {
    this.rows = Array.from({ length: h }, () => new Array(w).fill(fill));
  }
  set(x: number, y: number, c: string): void {
    x = ((x % this.w) + this.w) % this.w;
    y = ((y % this.h) + this.h) % this.h;
    this.rows[y][x] = c;
  }
  get(x: number, y: number): string {
    x = ((x % this.w) + this.w) % this.w;
    y = ((y % this.h) + this.h) % this.h;
    return this.rows[y][x];
  }
  rect(x0: number, y0: number, x1: number, y1: number, c: string): void {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, c);
  }
  hline(x0: number, x1: number, y: number, c: string): void {
    for (let x = x0; x <= x1; x++) this.set(x, y, c);
  }
  vline(x: number, y0: number, y1: number, c: string): void {
    for (let y = y0; y <= y1; y++) this.set(x, y, c);
  }
  disc(cx: number, cy: number, r: number, c: string): void {
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.set(x, y, c);
      }
    }
  }
  toStrings(): string[] {
    return this.rows.map((r) => r.join(''));
  }
}

function manyColouredLand(): string[] {
  const m = new MapBuilder(36, 36, 'g');
  // Swamp in the north-west.
  m.rect(2, 2, 8, 7, 's');
  // Winding river (two cells wide; the river meanders, so its columns depend
  // on Y). Two bridges cross it on the east-west roads.
  for (let y = 0; y < 36; y++) {
    const rx = 17 + Math.round(Math.sin(y / 4) * 1.5);
    m.set(rx, y, 'w');
    m.set(rx + 1, y, 'w');
  }
  // Woods.
  m.disc(29, 7, 4, 'f');
  m.disc(7, 28, 4, 'f');
  m.disc(28, 28, 5, 'f');
  m.disc(29, 20, 3, 'f');
  m.disc(7, 19, 3, 'f');
  // Two houses (walls with a door, floor inside, a cauldron).
  const house = (x0: number, y0: number): void => {
    m.rect(x0, y0, x0 + 5, y0 + 4, '#');
    m.rect(x0 + 1, y0 + 1, x0 + 4, y0 + 3, '.');
    m.set(x0 + 2, y0 + 4, 'd');
    m.set(x0 + 2, y0 + 2, 'c');
  };
  house(4, 12);
  house(27, 12);
  // Roads from the starting places to the river banks; the two bridges span
  // the full river width right on the road rows.
  for (const y of [9, 26]) {
    const rx = 17 + Math.round(Math.sin(y / 4) * 1.5);
    m.hline(9, rx - 1, y, 'r');
    m.hline(rx + 2, 26, y, 'r');
    m.set(rx, y, 'b');
    m.set(rx + 1, y, 'b');
  }
  m.vline(9, 9, 26, 'r');
  m.vline(26, 9, 26, 'r');
  return m.toStrings();
}

function slayersDungeon(): string[] {
  const m = new MapBuilder(36, 36, '#');
  // Four corner rooms.
  const room = (x0: number, y0: number, x1: number, y1: number, doorX: number, doorY: number): void => {
    m.rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, '#');
    m.rect(x0, y0, x1, y1, '.');
    m.set(doorX, doorY, 'd');
  };
  room(3, 3, 11, 11, 12, 7);
  room(24, 3, 32, 11, 23, 7);
  room(3, 24, 11, 32, 12, 28);
  room(24, 24, 32, 32, 23, 28);
  // Central hall.
  m.rect(13, 13, 22, 22, '.');
  // Corridors from corner rooms to the hall.
  m.hline(12, 23, 7, '.');
  m.vline(17, 7, 12, '.');
  m.hline(12, 23, 28, '.');
  m.vline(18, 23, 28, '.');
  m.vline(7, 12, 23, '.');
  m.hline(7, 12, 17, '.');
  m.vline(28, 12, 23, '.');
  m.hline(23, 28, 18, '.');
  // Hall doors.
  m.set(17, 12, 'd');
  m.set(18, 23, 'd');
  m.set(12, 17, 'd');
  m.set(23, 18, 'd');
  // A flooded room and a vine patch for variety. The vine patch sits in the
  // corner of the bottom-right room so the start cell (28,28) stays free.
  m.rect(5, 5, 8, 8, 's');
  m.rect(29, 25, 31, 27, 'v');
  // Cauldrons and a treasure room inside the hall.
  m.set(15, 15, 'c');
  m.set(20, 20, 'c');
  m.rect(16, 16, 19, 19, '.'); // keep hall floor
  // Corner start rooms stay clear.
  m.set(7, 7, '.');
  m.set(28, 7, '.');
  m.set(7, 28, '.');
  m.set(28, 28, '.');
  m.set(11, 30, 'c');
  return m.toStrings();
}

function ragarilsDomain(): string[] {
  const m = new MapBuilder(36, 36, '#');
  // Concentric palace rings.
  m.rect(1, 1, 34, 34, '.');
  m.rect(2, 2, 33, 33, '#');
  m.rect(4, 4, 31, 31, '.');
  m.rect(5, 5, 30, 30, '#');
  m.rect(7, 7, 28, 28, '.');
  m.rect(8, 8, 27, 27, '#');
  m.rect(10, 10, 25, 25, '.');
  m.rect(11, 11, 24, 24, '#');
  m.rect(13, 13, 22, 22, '.');
  // Openings through rings.
  for (const [x, y] of [
    [0, 18], [1, 18], [2, 18], [3, 18], [4, 18], [5, 18], [6, 18],
    [14, 18], [15, 18], [16, 18], [17, 18], [18, 18],
  ] as const) {
    m.set(x, y, '.');
  }
  for (const [x, y] of [
    [18, 0], [18, 1], [18, 2], [18, 3], [18, 4], [18, 5], [18, 6], [18, 7], [18, 8], [18, 9],
    [9, 18], [10, 18], [11, 18], [12, 18], [13, 18],
  ] as const) {
    m.set(x, y, '.');
  }
  // Ragaril's central chamber.
  m.rect(16, 16, 20, 20, '.');
  m.rect(15, 15, 21, 21, 'd');
  m.rect(16, 16, 20, 20, '.');
  // Traps: fire fields along the ring.
  m.set(18, 14, 'v');
  m.set(18, 22, 'v');
  m.set(14, 18, 'v');
  m.set(22, 18, 'v');
  // Cauldrons in the outer ring.
  m.set(9, 9, 'c');
  m.set(26, 26, 'c');
  return m.toStrings();
}

const scenarioList: ScenarioDef[] = [
  {
    id: 'many_coloured_land',
    name: 'The Many Coloured Land',
    description:
      'Открытая местность: луга, леса, болото, река с мостами и два дома. Классический сценарий для 1–4 игроков.',
    width: 36,
    height: 36,
    terrain: manyColouredLand(),
    portals: [
      { x: 33, y: 3 },
      { x: 2, y: 33 },
      { x: 33, y: 33 },
      { x: 15, y: 17 },
    ],
    portalBase: 12,
    portalRandom: 4,
    portalDuration: 12,
    startPositions: [
      { x: 9, y: 9 },
      { x: 26, y: 26 },
      { x: 9, y: 26 },
      { x: 26, y: 9 },
    ],
    wizardName: 'Волшебник',
    wizardColor: 0xffd040,
    maxPlayers: 4,
  },
  {
    id: 'slayers_dungeon',
    name: "Slayer's Dungeon",
    description:
      'Подземелье с четырьмя комнатами и центральным залом. В зале спрятано оружие и сокровища.',
    width: 36,
    height: 36,
    terrain: slayersDungeon(),
    portals: [{ x: 17, y: 17 }, { x: 18, y: 18 }],
    portalBase: 20,
    portalRandom: 5,
    portalDuration: 15,
    startPositions: [
      { x: 7, y: 7 },
      { x: 28, y: 28 },
      { x: 7, y: 28 },
      { x: 28, y: 7 },
    ],
    wizardName: 'Волшебник',
    wizardColor: 0xffd040,
    maxPlayers: 4,
  },
  {
    id: 'ragarils_domain',
    name: "Ragaril's Domain",
    description:
      'Дворец-лабиринт для одного игрока против Рагарила. Портал открывается поздно — держитесь.',
    width: 36,
    height: 36,
    terrain: ragarilsDomain(),
    portals: [{ x: 31, y: 4 }, { x: 1, y: 33 }, { x: 34, y: 33 }],
    portalBase: 44,
    portalRandom: 8,
    portalDuration: 10,
    startPositions: [
      { x: 31, y: 4 },
      { x: 17, y: 17 },
    ],
    wizardName: 'Волшебник',
    wizardColor: 0xffd040,
    maxPlayers: 1,
  },
];

export const SCENARIOS: ScenarioDef[] = scenarioList.map((s) => {
  // Validate that all maps parse and have the declared size.
  const grid = parseMap(s.terrain);
  if (grid.width !== s.width || grid.height !== s.height) {
    throw new Error(`scenario ${s.id}: map size mismatch`);
  }
  return s;
});

export function getScenario(id: string): ScenarioDef {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
}
