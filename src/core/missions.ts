// Story campaign "Lords of Chaos: Северная Корна" (docs/suget.md).
//
// Each mission is a 36×36 scenario with its own map, enemy/civilian spawns,
// items, objectives and narrative text. The rules engine keeps story state in
// GameState.mission (MissionState); createGame(..., { missionId }) builds the
// mission via scenarioFromMission() and spawns its units and items.
import { parseMap } from './map';
import type { MissionObjective, ScenarioDef } from './types';

export interface MissionSpawn {
  defId: string;
  x: number;
  y: number;
  /** Default 2 (enemy AI player); 0 = neutral/civilian. */
  owner?: number;
  /** Spawn tag used by objectives (enemy, boss, civilian, monk...). */
  tag?: string;
  name?: string;
}

export interface MissionItem {
  defId: string;
  x: number;
  y: number;
}

export interface MissionDef {
  id: string;
  act: 1 | 2 | 3 | 4;
  order: number;
  title: string;
  situation: string;
  goal: string;
  bonus?: string;
  mechanics?: string;
  story?: string;
  enemyName: string;
  terrain: string[];
  start: { x: number; y: number };
  portals: { x: number; y: number }[];
  portalBase: number;
  portalRandom: number;
  portalDuration: number;
  spawns: MissionSpawn[];
  items: MissionItem[];
  objectives: MissionObjective[];
  turnLimit?: number;
  xp: number;
  /** Story flags granted on completion (for branching/endings). */
  rewardFlags?: string[];
  /** Stealth mission: guards that spot the wizard raise the alert; maxAlert fails the mission. */
  stealth?: { maxAlert: number };
}

class MB {
  rows: string[][];
  constructor(public w = 36, public h = 36, fill = 'g') {
    this.rows = Array.from({ length: h }, () => new Array(w).fill(fill));
  }
  set(x: number, y: number, c: string): this {
    x = ((x % this.w) + this.w) % this.w;
    y = ((y % this.h) + this.h) % this.h;
    this.rows[y][x] = c;
    return this;
  }
  rect(x0: number, y0: number, x1: number, y1: number, c: string): this {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, c);
    return this;
  }
  hline(x0: number, x1: number, y: number, c: string): this {
    for (let x = x0; x <= x1; x++) this.set(x, y, c);
    return this;
  }
  vline(x: number, y0: number, y1: number, c: string): this {
    for (let y = y0; y <= y1; y++) this.set(x, y, c);
    return this;
  }
  disc(cx: number, cy: number, r: number, c: string): this {
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.set(x, y, c);
      }
    }
    return this;
  }
  /** Hollow room with walls, interior floor, optional doors at given cells. */
  room(x0: number, y0: number, x1: number, y1: number, wall = '#', floor = '.'): this {
    this.rect(x0, y0, x1, y1, wall);
    this.rect(x0 + 1, y0 + 1, x1 - 1, y1 - 1, floor);
    return this;
  }
  rowsOut(): string[] {
    return this.rows.map((r) => r.join(''));
  }
}

function mission1(): string[] {
  const m = new MB(36, 36, 'g');
  m.hline(6, 20, 18, 'r');
  m.disc(26, 10, 5, 'f');
  // Watchtower: walls with a door.
  m.room(21, 14, 29, 22);
  m.set(25, 22, 'd');
  m.set(25, 21, '.');
  m.rect(24, 17, 26, 19, '.');
  m.set(25, 18, 'd');
  m.set(25, 19, '.');
  return m.rowsOut();
}

function mission2(): string[] {
  const m = new MB(36, 36, 'g');
  m.hline(4, 31, 16, 'r');
  for (let y = 0; y < 36; y++) {
    for (let x = 0; x < 36; x++) {
      if ((y < 10 || y > 25) && x > 2 && x < 33) {
        if ((x + y) % 3 !== 0) m.set(x, y, 'f');
      }
    }
  }
  m.set(18, 16, 'r');
  m.set(22, 16, 'r');
  return m.rowsOut();
}

function mission3(): string[] {
  const m = new MB(36, 36, 'g');
  m.rect(0, 0, 35, 6, 'R');
  m.rect(0, 29, 35, 35, 'R');
  // Vault chambers.
  m.room(12, 10, 24, 24);
  // Entrance door into the left vault chamber (x=13..17). The centred cell
  // x=18 would open straight into the divider wall at (18, 23).
  m.set(15, 24, 'd');
  m.rect(13, 11, 23, 10, '#');
  m.rect(13, 11, 23, 23, '.');
  m.vline(18, 11, 14, '#');
  m.vline(18, 17, 23, '#');
  m.set(18, 15, 'd');
  m.set(18, 16, 'd');
  return m.rowsOut();
}

function mission4(): string[] {
  const m = new MB(36, 36, 's');
  m.rect(9, 9, 26, 22, 'g');
  m.disc(18, 15, 4, 's');
  m.rect(16, 13, 20, 17, '.');
  // Path through the bog.
  m.hline(5, 9, 18, 'r');
  return m.rowsOut();
}

function mission5(): string[] {
  const m = new MB(36, 36, 'g');
  // Fairground rows of stalls/rooms.
  for (let i = 0; i < 4; i++) {
    m.room(6 + i * 7, 8, 11 + i * 7, 14);
    m.set(8 + i * 7, 14, 'd');
  }
  // Basement hall with ritual.
  m.room(12, 20, 24, 30);
  m.set(18, 20, 'd');
  m.rect(14, 22, 22, 28, '.');
  return m.rowsOut();
}

function mission6(): string[] {
  const m = new MB(36, 36, 'g');
  m.disc(18, 18, 12, 'f');
  m.disc(18, 18, 5, 'g');
  m.set(18, 18, '.');
  return m.rowsOut();
}

function mission7(): string[] {
  const m = new MB(36, 36, 'g');
  // Monastery: cloister + library. Two wings divided by a wall with a door;
  // each wing is split into north/south rooms with its own door.
  m.room(8, 8, 28, 24);
  m.rect(9, 9, 27, 23, '.');
  m.vline(18, 9, 23, '#');
  m.set(18, 15, 'd');
  m.hline(9, 17, 16, '#');
  m.set(12, 16, 'd');
  m.hline(19, 27, 16, '#');
  m.set(24, 16, 'd');
  // Entrance into the south-west room, clear of the divider wall.
  m.set(15, 24, 'd');
  return m.rowsOut();
}

function mission8(): string[] {
  const m = new MB(36, 36, 'R');
  // Mine corridors.
  for (let y = 3; y <= 32; y += 5) m.hline(4, 31, y, '.');
  for (let x = 6; x <= 30; x += 8) m.vline(x, 3, 32, '.');
  m.rect(14, 14, 21, 21, '.');
  return m.rowsOut();
}

function mission9(): string[] {
  const m = new MB(36, 36, 'g');
  m.rect(8, 8, 27, 27, '.');
  m.room(12, 10, 20, 18);
  m.set(16, 18, 'd');
  // The lower room stands one row below the upper one so its door opens
  // onto the courtyard instead of the upper room's wall.
  m.room(17, 20, 24, 26);
  m.set(20, 20, 'd');
  m.hline(4, 8, 17, 'r');
  return m.rowsOut();
}

function mission10(): string[] {
  const m = new MB(36, 36, 'g');
  m.rect(6, 6, 29, 29, '.');
  m.vline(10, 10, 25, '#');
  m.vline(25, 10, 25, '#');
  m.hline(10, 17, 13, '#');
  m.hline(19, 25, 13, '#');
  m.set(18, 13, 'd');
  m.set(12, 18, 'd');
  m.set(23, 18, 'd');
  m.room(15, 21, 21, 26);
  m.set(18, 21, 'd');
  return m.rowsOut();
}

function mission11(): string[] {
  const m = new MB(36, 36, 'g');
  // Village houses.
  for (const [x, y] of [
    [8, 10], [16, 9], [24, 11], [9, 22], [17, 23], [25, 22],
  ] as const) {
    m.room(x, y, x + 4, y + 3);
    m.set(x + 2, y + 3, 'd');
  }
  m.hline(6, 29, 17, 'r');
  return m.rowsOut();
}

function mission12(): string[] {
  const m = new MB(36, 36, 'g');
  // Wizard tower: concentric rings with doors.
  m.rect(4, 4, 31, 31, '.');
  m.rect(5, 5, 30, 30, '#');
  m.rect(7, 7, 28, 28, '.');
  m.rect(8, 8, 27, 27, '#');
  m.rect(10, 10, 25, 25, '.');
  m.rect(11, 11, 24, 24, '#');
  m.rect(13, 13, 22, 22, '.');
  // Each ring is two cells thick: pierce both cells so the doorway never
  // opens into the second wall layer.
  m.set(18, 30, 'd');
  m.set(18, 29, 'd');
  m.set(18, 27, 'd');
  m.set(18, 26, 'd');
  m.set(18, 24, 'd');
  m.set(18, 23, 'd');
  return m.rowsOut();
}

function mission13(): string[] {
  const m = new MB(36, 36, 'g');
  m.rect(6, 6, 29, 29, 'R');
  m.rect(8, 8, 27, 27, '#');
  m.rect(9, 9, 26, 26, '.');
  m.vline(18, 9, 25, '#');
  m.set(18, 17, 'd');
  m.set(18, 18, 'd');
  m.set(18, 26, 'd');
  m.rect(12, 12, 15, 15, '#');
  m.rect(21, 12, 24, 15, '#');
  m.rect(12, 20, 15, 23, '#');
  m.rect(21, 20, 24, 23, '#');
  return m.rowsOut();
}

function mission14(): string[] {
  const m = new MB(36, 36, 'g');
  m.rect(4, 4, 31, 31, '.');
  m.vline(18, 5, 30, 'r');
  m.hline(5, 30, 18, 'r');
  m.disc(8, 26, 2, 'f');
  m.disc(28, 8, 2, 'f');
  return m.rowsOut();
}

function mission15(): string[] {
  const m = new MB(36, 36, 'g');
  m.room(6, 6, 29, 29);
  // Library shelves as walls.
  for (let x = 9; x <= 26; x += 4) {
    m.vline(x, 8, 13, '#');
    m.vline(x, 16, 21, '#');
    m.vline(x, 24, 27, '#');
  }
  m.set(18, 29, 'd');
  m.rect(10, 10, 26, 12, '.');
  m.rect(10, 18, 26, 20, '.');
  return m.rowsOut();
}

function mission16(): string[] {
  const m = new MB(36, 36, 'g');
  m.disc(10, 10, 3, 'f');
  m.disc(26, 26, 4, 'f');
  m.room(16, 14, 22, 20);
  m.set(19, 20, 'd');
  m.rect(17, 15, 21, 19, '.');
  return m.rowsOut();
}

function mission17(): string[] {
  const m = new MB(36, 36, 'g');
  m.rect(3, 3, 32, 32, 'f');
  m.rect(5, 14, 30, 20, 'g');
  m.hline(5, 30, 17, 'r');
  return m.rowsOut();
}

function mission18(): string[] {
  const m = new MB(36, 36, 'g');
  m.rect(6, 6, 29, 29, '.');
  // City blocks.
  m.room(8, 8, 13, 13);
  m.room(22, 8, 27, 13);
  m.room(8, 22, 13, 27);
  m.room(22, 22, 27, 27);
  m.room(15, 15, 21, 21);
  for (const [x, y] of [[15, 18], [21, 18], [18, 15], [18, 21]] as const) m.set(x, y, 'd');
  return m.rowsOut();
}

function mission19(): string[] {
  const m = new MB(36, 36, 'g');
  m.room(4, 4, 31, 31);
  m.rect(10, 6, 25, 12, '.');
  m.rect(6, 14, 29, 20, '.');
  m.vline(17, 14, 20, '#');
  m.set(17, 17, 'd');
  m.rect(10, 23, 25, 29, '.');
  m.set(18, 29, 'd');
  m.set(18, 4, 'd');
  return m.rowsOut();
}

function mission20(): string[] {
  const m = new MB(36, 36, 'g');
  m.rect(5, 5, 30, 30, '.');
  m.room(11, 8, 24, 22);
  m.set(18, 22, 'd');
  m.rect(14, 11, 21, 19, '.');
  m.set(13, 15, 'd');
  m.set(22, 15, 'd');
  m.rect(4, 23, 31, 31, '.');
  return m.rowsOut();
}

function itemList(entries: [string, number, number][]): MissionItem[] {
  return entries.map(([defId, x, y]) => ({ defId, x, y }));
}

const rawMissions: MissionDef[] = [
  {
    id: 'm01_first_errand',
    act: 1,
    order: 1,
    title: 'Первое поручение',
    situation:
      'Король Ларан принимает молодого мага на службу и просит разобраться с гоблинами, захватившими придорожную сторожевую башню.',
    goal: 'Очистить башню и прилегающий лес от гоблинов.',
    bonus: 'Найти в башне старую книгу заклинаний (первый фрагмент).',
    mechanics: 'Обучение движению, мане, базовым атакам, туману войны; первый портал-эвакуация.',
    story: 'Знакомство с королём и механиками; король добродушен и щедр.',
    enemyName: 'Гоблины',
    terrain: mission1(),
    start: { x: 7, y: 18 },
    portals: [{ x: 7, y: 18 }],
    portalBase: 25,
    portalRandom: 5,
    portalDuration: 12,
    spawns: [
      { defId: 'goblin', x: 22, y: 15, tag: 'enemy' },
      { defId: 'goblin', x: 23, y: 16, tag: 'enemy' },
      { defId: 'goblin', x: 28, y: 21, tag: 'enemy' },
      { defId: 'goblin_shaman', x: 25, y: 15, tag: 'enemy' },
      { defId: 'goblin_shaman', x: 26, y: 18, tag: 'boss', name: 'Гоблин-шаман' },
    ],
    items: itemList([['book', 25, 18]]),
    objectives: [
      { type: 'eliminate', tag: 'enemy', desc: 'Перебить гоблинов в башне и лесу' },
      { type: 'collect', items: ['book'], desc: 'Найти старую книгу заклинаний', optional: true },
    ],
    xp: 80,
    rewardFlags: ['m01_book'],
  },
  {
    id: 'm02_lost_convoy',
    act: 1,
    order: 2,
    title: 'Пропавший обоз',
    situation: 'Обоз с рудой для королевской казны не дошёл до столицы. В лесу — следы нападения.',
    goal: 'Найти и вернуть груз, уничтожив разбойников-орков.',
    bonus: 'Спасти пленного возницу (даёт подсказку о странных заказчиках нападения).',
    mechanics: 'Первый призыв существа, использование местности.',
    story: 'Намёк, что нападения кто-то оплачивает; король благодарит и просит не болтать лишнего.',
    enemyName: 'Орки-разбойники',
    terrain: mission2(),
    start: { x: 5, y: 16 },
    portals: [{ x: 5, y: 16 }],
    portalBase: 28,
    portalRandom: 5,
    portalDuration: 12,
    spawns: [
      { defId: 'orc', x: 22, y: 16, tag: 'enemy' },
      { defId: 'orc', x: 24, y: 15, tag: 'enemy' },
      { defId: 'orc', x: 26, y: 17, tag: 'enemy' },
      { defId: 'orc_chief', x: 28, y: 16, tag: 'boss', name: 'Орк-вождь' },
      { defId: 'wolf', x: 20, y: 18, tag: 'enemy' },
      { defId: 'wolf', x: 23, y: 18, tag: 'enemy' },
      { defId: 'civilian', x: 25, y: 14, owner: 0, tag: 'civilian', name: 'Пленный возница' },
    ],
    items: itemList([
      ['gold', 23, 17],
      ['gems', 26, 16],
    ]),
    objectives: [
      { type: 'eliminate', tag: 'enemy', desc: 'Уничтожить орков и волков' },
      { type: 'protect', tag: 'civilian', desc: 'Сохранить жизнь вознице', optional: true },
    ],
    xp: 90,
    rewardFlags: ['m02_convoy'],
  },
  {
    id: 'm03_hill_vault',
    act: 1,
    order: 3,
    title: 'Хранилище в холмах',
    situation:
      'Король знает о заброшенном хранилище древнего мага в Северных холмах и просит достать оттуда «семейную реликвию».',
    goal: 'Проникнуть в хранилище и забрать реликвию.',
    bonus: 'Собрать все книги на полках (2–3 фрагмента).',
    mechanics: 'Призыв существ для обезвреживания ловушек, ограничение по ходам.',
    story: 'Первая книга с обрывком ритуала; король явно знает больше, чем говорит.',
    enemyName: 'Стражи хранилища',
    terrain: mission3(),
    start: { x: 18, y: 28 },
    portals: [{ x: 18, y: 28 }],
    portalBase: 30,
    portalRandom: 4,
    portalDuration: 10,
    spawns: [
      { defId: 'skeleton', x: 15, y: 13, tag: 'enemy' },
      { defId: 'skeleton', x: 21, y: 13, tag: 'enemy' },
      { defId: 'skeleton', x: 15, y: 21, tag: 'enemy' },
      { defId: 'skeleton_mage', x: 21, y: 21, tag: 'enemy' },
      { defId: 'wraith', x: 17, y: 19, tag: 'boss', name: 'Призрачный библиотекарь' },
    ],
    items: itemList([
      ['crown', 17, 12],
      ['book', 14, 14],
      ['book', 22, 14],
      ['book', 20, 22],
    ]),
    objectives: [
      { type: 'collect', items: ['crown'], desc: 'Забрать семейную реликвию (Печать предков)' },
      { type: 'collect', items: ['book'], desc: 'Собрать книги на полках', optional: true },
      { type: 'eliminate', tag: 'enemy', desc: 'Уничтожить стражей', optional: true },
    ],
    turnLimit: 35,
    xp: 100,
    rewardFlags: ['m03_vault'],
  },
  {
    id: 'm04_swamp_mage',
    act: 1,
    order: 4,
    title: 'Злой маг с болот',
    situation: 'В Гнилых топях объявился маг-отшельник, терроризирующий деревни. Король просит избавить людей.',
    goal: 'Победить мага-отшельника.',
    bonus: 'Собрать его книги и ингредиенты (фрагменты).',
    mechanics: 'Дуэль волшебников, сопротивление магии, призыв существ-щитов.',
    story: 'Отшельник перед смертью бросает: «Он и тебя использует, как использовал меня». Первое серьёзное сомнение.',
    enemyName: 'Некромант',
    terrain: mission4(),
    start: { x: 5, y: 18 },
    portals: [{ x: 5, y: 18 }],
    portalBase: 30,
    portalRandom: 5,
    portalDuration: 12,
    spawns: [
      { defId: 'zombie', x: 16, y: 14, tag: 'enemy' },
      { defId: 'zombie', x: 20, y: 14, tag: 'enemy' },
      { defId: 'zombie', x: 18, y: 18, tag: 'enemy' },
      { defId: 'ghost', x: 22, y: 17, tag: 'enemy' },
      { defId: 'skeleton_mage', x: 18, y: 15, tag: 'boss', name: 'Маг-отшельник' },
    ],
    items: itemList([
      ['scroll', 19, 16],
      ['book', 21, 14],
      ['crystal', 17, 17],
    ]),
    objectives: [
      { type: 'boss', tag: 'boss', desc: 'Победить мага-отшельника' },
      { type: 'collect', items: ['book', 'scroll'], desc: 'Собрать его книги и записи', optional: true },
    ],
    xp: 110,
    rewardFlags: ['m04_swamp'],
  },
  {
    id: 'm05_louven_fair',
    act: 1,
    order: 5,
    title: 'Ярмарка в Лоувене',
    situation: 'Король отправляет мага на ярмарку за редкими компонентами, но там объявляется культ Хаоса.',
    goal: 'Сорвать ритуал культа в подвале ярмарочного зала.',
    bonus: 'Добыть редкие компоненты для короля.',
    mechanics: 'Стелс до начала боя, работа с толпой, портал как выход.',
    story: 'Культ упоминает «того, кто носит корону»; король позже отмахнётся: «Безумцы».',
    enemyName: 'Культ Хаоса',
    terrain: mission5(),
    start: { x: 18, y: 5 },
    portals: [{ x: 18, y: 5 }],
    portalBase: 32,
    portalRandom: 4,
    portalDuration: 12,
    spawns: [
      { defId: 'cultist', x: 14, y: 24, tag: 'enemy' },
      { defId: 'cultist', x: 22, y: 24, tag: 'enemy' },
      { defId: 'cultist', x: 18, y: 27, tag: 'enemy' },
      { defId: 'demon', x: 16, y: 26, tag: 'enemy' },
      { defId: 'chaos_priest', x: 18, y: 23, tag: 'boss', name: 'Жрец Хаоса' },
    ],
    items: itemList([
      ['crystal', 9, 10],
      ['crystal', 23, 10],
      ['scroll', 20, 27],
    ]),
    objectives: [
      { type: 'boss', tag: 'boss', desc: 'Убить жреца Хаоса и сорвать ритуал' },
      { type: 'eliminate', tag: 'enemy', desc: 'Разогнать культистов', optional: true },
    ],
    xp: 120,
    rewardFlags: ['m05_fair'],
  },
  {
    id: 'm06_lost_mage',
    act: 1,
    order: 6,
    title: 'Пропавший маг',
    situation: 'Король просит найти тело предыдущего придворного мага, пропавшего в Западных лесах.',
    goal: 'Найти место гибели и дневник мага.',
    bonus: 'Похоронить останки по обряду (влияет на финал).',
    mechanics: 'Исследование, сбор улик.',
    story: 'Дневник прямо намекает на ритуал и на то, что маг отказался помогать королю. Акт I закрыт.',
    enemyName: 'Лесные твари',
    terrain: mission6(),
    start: { x: 7, y: 18 },
    portals: [{ x: 7, y: 18 }],
    portalBase: 30,
    portalRandom: 5,
    portalDuration: 12,
    spawns: [
      { defId: 'wolf', x: 20, y: 12, tag: 'enemy' },
      { defId: 'wolf', x: 22, y: 22, tag: 'enemy' },
      { defId: 'giant_spider', x: 14, y: 24, tag: 'enemy' },
      { defId: 'zombie', x: 24, y: 16, tag: 'enemy' },
    ],
    items: itemList([
      ['book', 18, 18],
      ['book', 16, 15],
      ['scroll', 21, 20],
      ['crown', 18, 16],
    ]),
    objectives: [
      { type: 'collect', items: ['book', 'scroll'], desc: 'Найти дневник и записи мага' },
      { type: 'eliminate', tag: 'enemy', desc: 'Отогнать лесных тварей', optional: true },
    ],
    xp: 130,
    rewardFlags: ['m06_grave'],
  },
  {
    id: 'm07_monastery',
    act: 2,
    order: 7,
    title: 'Налёт на монастырь',
    situation: 'Король просит «вернуть» в казну книги из монастыря Света, которые монахи якобы утаили.',
    goal: 'Забрать книги из библиотеки монастыря.',
    bonus: 'Не убить монахов (скрытность) — иначе репутация падает.',
    mechanics: 'Нелетальное прохождение, туман войны.',
    story: 'Монахи говорят, что книги — части одного заклинания, и что «король уже приходил за ними».',
    enemyName: 'Стража монастыря',
    terrain: mission7(),
    start: { x: 18, y: 27 },
    portals: [{ x: 18, y: 27 }],
    portalBase: 32,
    portalRandom: 4,
    portalDuration: 12,
    spawns: [
      { defId: 'monk', x: 12, y: 12, owner: 0, tag: 'monk', name: 'Монах-стражник' },
      { defId: 'monk', x: 24, y: 12, owner: 0, tag: 'monk', name: 'Монах-стражник' },
      { defId: 'monk', x: 12, y: 20, owner: 0, tag: 'monk', name: 'Монах-библиотекарь' },
      { defId: 'golem', x: 24, y: 20, tag: 'boss', name: 'Страж-голем' },
    ],
    items: itemList([
      ['book', 15, 11],
      ['book', 15, 20],
      ['book', 22, 11],
      ['scroll', 23, 20],
    ]),
    objectives: [
      { type: 'collect', items: ['book', 'scroll'], desc: 'Забрать книги из библиотеки' },
      { type: 'no_kill', tag: 'monk', desc: 'Не убивать монахов' },
    ],
    xp: 150,
    rewardFlags: ['m07_mercy'],
    stealth: { maxAlert: 4 },
  },
  {
    id: 'm08_mine',
    act: 2,
    order: 8,
    title: 'Шахта под Северной Корной',
    situation: 'В королевской шахте проснулось нечто древнее; шахтёры не выходят на поверхность.',
    goal: 'Спуститься в шахту и уничтожить древнее существо.',
    bonus: 'Спасти группу шахтёров.',
    mechanics: 'Узкие коридоры, ограниченная видимость.',
    story: 'В глубине находится алтарь Хаоса — король знал о нём и «забыл» предупредить.',
    enemyName: 'Порождения шахты',
    terrain: mission8(),
    start: { x: 6, y: 3 },
    portals: [{ x: 6, y: 3 }],
    portalBase: 34,
    portalRandom: 5,
    portalDuration: 12,
    spawns: [
      { defId: 'orc', x: 14, y: 13, tag: 'enemy' },
      { defId: 'orc', x: 21, y: 13, tag: 'enemy' },
      { defId: 'elemental', x: 14, y: 18, tag: 'enemy' },
      { defId: 'elemental', x: 21, y: 18, tag: 'enemy' },
      { defId: 'ancient_worm', x: 18, y: 18, tag: 'boss', name: 'Древний червь' },
      { defId: 'civilian', x: 15, y: 16, owner: 0, tag: 'civilian', name: 'Шахтёр' },
      { defId: 'civilian', x: 20, y: 16, owner: 0, tag: 'civilian', name: 'Шахтёр' },
    ],
    items: itemList([
      ['crystal', 16, 15],
      ['crystal', 19, 15],
      ['gold', 17, 19],
      ['scroll', 14, 19],
    ]),
    objectives: [
      { type: 'boss', tag: 'boss', desc: 'Уничтожить древнее существо' },
      { type: 'protect', tag: 'civilian', desc: 'Спасти шахтёров', optional: true },
    ],
    xp: 160,
    rewardFlags: ['m08_mine'],
  },
  {
    id: 'm09_south_ambassador',
    act: 2,
    order: 9,
    title: 'Посол с Юга',
    situation: 'Прибывает посол Южной Корны с предложением мира; король просит мага «проследить» за ним.',
    goal: 'Выяснить, что замышляет посол.',
    bonus: 'Не допустить убийства посла (иначе война).',
    mechanics: 'Скрытность, «магический глаз», нелетальное прохождение.',
    story: 'Посол говорит, что Ларан уже однажды пытался провести ритуал и был остановлен предыдущим магом.',
    enemyName: 'Шпионы',
    terrain: mission9(),
    start: { x: 6, y: 17 },
    portals: [{ x: 6, y: 17 }],
    portalBase: 32,
    portalRandom: 5,
    portalDuration: 12,
    spawns: [
      { defId: 'mercenary', x: 15, y: 12, tag: 'enemy' },
      { defId: 'mercenary', x: 18, y: 16, tag: 'enemy' },
      { defId: 'spy', x: 21, y: 13, tag: 'enemy' },
      { defId: 'spy', x: 22, y: 23, tag: 'boss', name: 'Шпион-маг' },
      { defId: 'civilian', x: 18, y: 15, owner: 0, tag: 'ambassador', name: 'Посол Юга' },
    ],
    items: itemList([
      ['scroll', 18, 17],
      ['book', 20, 23],
      ['crystal', 14, 12],
    ]),
    objectives: [
      { type: 'collect', items: ['scroll'], desc: 'Добыть бумаги посла' },
      { type: 'protect', tag: 'ambassador', desc: 'Посол должен остаться жив', optional: true },
      { type: 'eliminate', tag: 'enemy', desc: 'Обезвредить наёмников', optional: true },
    ],
    xp: 160,
    rewardFlags: ['m09_ambassador'],
    stealth: { maxAlert: 4 },
  },
  {
    id: 'm10_old_order',
    act: 2,
    order: 10,
    title: 'Руины Старого Ордена',
    situation: 'Король отправляет мага в руины Ордена Магов за «последней частью» коллекции.',
    goal: 'Добраться до центральной башни и забрать свиток.',
    bonus: 'Собрать все книги Ордена (2–3 фрагмента).',
    mechanics: 'Руины, телепорты, головоломки со стихиями.',
    story: 'Духи Ордена раскрывают: заклинание собирается из пяти частей, и Ларан уже собрал четыре.',
    enemyName: 'Стражи руин',
    terrain: mission10(),
    start: { x: 7, y: 7 },
    portals: [{ x: 7, y: 7 }],
    portalBase: 36,
    portalRandom: 5,
    portalDuration: 12,
    spawns: [
      { defId: 'construct', x: 13, y: 11, tag: 'enemy' },
      { defId: 'construct', x: 23, y: 11, tag: 'enemy' },
      { defId: 'construct', x: 14, y: 20, tag: 'enemy' },
      { defId: 'golem', x: 22, y: 20, tag: 'enemy' },
      { defId: 'wraith', x: 18, y: 24, tag: 'boss', name: 'Дух Ордена' },
    ],
    items: itemList([
      ['scroll', 18, 23],
      ['book', 12, 15],
      ['book', 24, 15],
      ['book', 18, 16],
    ]),
    objectives: [
      { type: 'collect', items: ['scroll'], desc: 'Забрать свиток из центральной башни' },
      { type: 'collect', items: ['book'], desc: 'Собрать книги Ордена', optional: true },
    ],
    xp: 180,
    rewardFlags: ['m10_order'],
  },
  {
    id: 'm11_border_village',
    act: 2,
    order: 11,
    title: 'Деревня у границы',
    situation: 'Пограничную деревню атакуют «разбойники», но жители говорят, что это люди в королевских цветах.',
    goal: 'Защитить деревню.',
    bonus: 'Сохранить как можно больше домов и жителей.',
    mechanics: 'Оборона, призыв существ-союзников.',
    story: 'Солдаты признаются, что выполняли приказ «зачистить свидетелей».',
    enemyName: 'Лжеразбойники',
    terrain: mission11(),
    start: { x: 18, y: 28 },
    portals: [{ x: 18, y: 28 }],
    portalBase: 34,
    portalRandom: 5,
    portalDuration: 12,
    spawns: [
      { defId: 'mercenary', x: 17, y: 15, tag: 'enemy' },
      { defId: 'mercenary', x: 19, y: 15, tag: 'enemy' },
      { defId: 'mercenary', x: 18, y: 13, tag: 'enemy' },
      { defId: 'dark_knight', x: 18, y: 12, tag: 'boss', name: 'Сержант-предатель' },
      { defId: 'civilian', x: 10, y: 15, owner: 0, tag: 'civilian', name: 'Житель' },
      { defId: 'civilian', x: 25, y: 15, owner: 0, tag: 'civilian', name: 'Житель' },
    ],
    items: itemList([
      ['scroll', 17, 14],
      ['book', 19, 16],
      ['gold', 16, 14],
    ]),
    objectives: [
      { type: 'eliminate', tag: 'enemy', desc: 'Разбить «разбойников»' },
      { type: 'boss', tag: 'boss', desc: 'Победить сержанта-предателя' },
      { type: 'protect', tag: 'civilian', desc: 'Сохранить жителей', optional: true },
      { type: 'survive', turns: 8, desc: 'Продержаться до подхода ополчения (8 ходов)', optional: true },
    ],
    xp: 180,
    rewardFlags: ['m11_village'],
  },
  {
    id: 'm12_astrologer_tower',
    act: 2,
    order: 12,
    title: 'Башня звездочёта',
    situation: 'Король просит устранить звездочёта, который «сеет смуту» при дворе.',
    goal: 'Подняться на башню и разобраться со звездочётом.',
    bonus: 'Выслушать его до конца (открывает альтернативные реплики в финале).',
    mechanics: 'Вертикальная карта, телепорты, магические барьеры.',
    story: 'Звездочёт показывает гороскоп: «Корона и Хаос сольются в одну ночь».',
    enemyName: 'Ученики звездочёта',
    terrain: mission12(),
    start: { x: 18, y: 31 },
    portals: [{ x: 18, y: 29 }],
    portalBase: 34,
    portalRandom: 5,
    portalDuration: 12,
    spawns: [
      { defId: 'construct', x: 14, y: 18, tag: 'enemy' },
      { defId: 'construct', x: 22, y: 18, tag: 'enemy' },
      { defId: 'mercenary', x: 16, y: 15, tag: 'enemy' },
      { defId: 'astrologer', x: 18, y: 16, tag: 'boss', name: 'Звездочёт' },
    ],
    items: itemList([
      ['scroll', 18, 14],
      ['book', 15, 16],
      ['crystal', 21, 16],
    ]),
    objectives: [
      { type: 'boss', tag: 'boss', desc: 'Добраться до звездочёта и разобраться с ним' },
      { type: 'collect', items: ['scroll'], desc: 'Забрать его записи', optional: true },
    ],
    xp: 190,
    rewardFlags: ['m12_astrologer'],
  },
  {
    id: 'm13_crypt',
    act: 2,
    order: 13,
    title: 'Королевский склеп',
    situation: 'Король просит принести из фамильного склепа «печать предков» для «защиты страны».',
    goal: 'Забрать печать.',
    bonus: 'Прочитать надписи на саркофагах (сюжетные записи).',
    mechanics: 'Проклятия, очищение, призыв существ.',
    story: 'Надписи гласят: «Печать — ключ к ритуалу, а не к защите». Акт II закрыт.',
    enemyName: 'Призраки предков',
    terrain: mission13(),
    start: { x: 14, y: 25 },
    portals: [{ x: 18, y: 26 }],
    portalBase: 34,
    portalRandom: 4,
    portalDuration: 12,
    spawns: [
      { defId: 'wraith', x: 10, y: 10, tag: 'enemy' },
      { defId: 'wraith', x: 25, y: 10, tag: 'enemy' },
      { defId: 'ghost', x: 10, y: 25, tag: 'enemy' },
      { defId: 'dark_knight', x: 25, y: 25, tag: 'enemy' },
      { defId: 'knight', x: 16, y: 12, tag: 'boss', name: 'Страж-рыцарь' },
    ],
    items: itemList([
      ['crown', 16, 11],
      ['scroll', 10, 12],
      ['scroll', 25, 12],
      ['book', 10, 22],
    ]),
    objectives: [
      { type: 'collect', items: ['crown'], desc: 'Забрать печать предков' },
      { type: 'collect', items: ['scroll'], desc: 'Прочесть надписи на саркофагах', optional: true },
    ],
    xp: 200,
    rewardFlags: ['m13_crypt'],
  },
  {
    id: 'm14_rebellion',
    act: 3,
    order: 14,
    title: 'Открытый мятеж',
    situation: 'После раскрытия правды часть рыцарей поднимает мятеж. Король приказывает магу подавить его.',
    goal: 'Победить мятежного рыцаря-командира.',
    bonus: 'Предложить мятежникам сдаться (влияет на финал).',
    mechanics: 'Крупное полевое сражение, призыв существ-массовок.',
    story: 'Мятежники называют героя «псом Ларана». Герой вынужден выбирать сторону.',
    enemyName: 'Мятежники',
    terrain: mission14(),
    start: { x: 18, y: 28 },
    portals: [{ x: 18, y: 28 }],
    portalBase: 34,
    portalRandom: 5,
    portalDuration: 12,
    spawns: [
      { defId: 'knight', x: 14, y: 16, tag: 'enemy' },
      { defId: 'knight', x: 22, y: 16, tag: 'enemy' },
      { defId: 'dark_knight', x: 16, y: 12, tag: 'enemy' },
      { defId: 'skeleton_mage', x: 20, y: 12, tag: 'enemy' },
      { defId: 'dark_knight', x: 18, y: 10, tag: 'boss', name: 'Рыцарь-командир' },
    ],
    items: itemList([
      ['scroll', 17, 15],
      ['gold', 19, 15],
      ['crystal', 18, 13],
    ]),
    objectives: [
      { type: 'boss', tag: 'boss', desc: 'Победить рыцаря-командира' },
      { type: 'eliminate', tag: 'enemy', desc: 'Разбить мятежных рыцарей', optional: true },
    ],
    xp: 220,
    rewardFlags: ['m14_rebellion'],
  },
  {
    id: 'm15_forbidden_library',
    act: 3,
    order: 15,
    title: 'Запретная библиотека',
    situation: 'Герой тайно проникает в закрытую секцию королевской библиотеки, чтобы найти контрзаклинание.',
    goal: 'Найти и скопировать контрзаклинание.',
    bonus: 'Не поднять тревогу.',
    mechanics: 'Стелс, «магический глаз», ограничение по ходам.',
    story: 'Контрзаклинание существует, но требует «добровольной жертвы мага».',
    enemyName: 'Библиотечные стражи',
    terrain: mission15(),
    start: { x: 18, y: 27 },
    portals: [{ x: 18, y: 27 }],
    portalBase: 32,
    portalRandom: 4,
    portalDuration: 10,
    spawns: [
      { defId: 'monk', x: 11, y: 15, owner: 0, tag: 'monk', name: 'Библиотечный страж' },
      { defId: 'monk', x: 25, y: 15, owner: 0, tag: 'monk', name: 'Библиотечный страж' },
      { defId: 'construct', x: 18, y: 15, tag: 'enemy' },
      { defId: 'construct', x: 14, y: 9, tag: 'enemy' },
      { defId: 'astrologer', x: 18, y: 9, tag: 'boss', name: 'Маг-надзиратель' },
    ],
    items: itemList([
      ['scroll', 18, 10],
      ['book', 22, 10],
      ['book', 14, 19],
      ['crystal', 22, 19],
    ]),
    objectives: [
      { type: 'collect', items: ['scroll'], desc: 'Найти контрзаклинание' },
      { type: 'no_kill', tag: 'monk', desc: 'Не поднимать тревогу (не убивать стражей)' },
    ],
    turnLimit: 30,
    xp: 220,
    rewardFlags: ['m15_library'],
    stealth: { maxAlert: 3 },
  },
  {
    id: 'm16_allies',
    act: 3,
    order: 16,
    title: 'Союзники среди врагов',
    situation: 'Герой ищет поддержки у тех, кого король считает врагами: культа Хаоса, монахов Света, звездочёта.',
    goal: 'Провести переговоры и получить хотя бы одну фракцию в союзники.',
    bonus: 'Сохранить жизнь всем посредникам.',
    mechanics: 'Диалоги, выбор, бой по желанию.',
    story: 'Определяется, кто придёт на помощь в финале.',
    enemyName: 'Фанатики и шпионы',
    terrain: mission16(),
    start: { x: 6, y: 6 },
    portals: [{ x: 6, y: 6 }],
    portalBase: 34,
    portalRandom: 5,
    portalDuration: 12,
    spawns: [
      { defId: 'cultist', x: 17, y: 15, tag: 'enemy' },
      { defId: 'cultist', x: 21, y: 15, tag: 'enemy' },
      { defId: 'spy', x: 19, y: 19, tag: 'enemy' },
      { defId: 'chaos_priest', x: 19, y: 17, tag: 'boss', name: 'Посредник культа' },
      { defId: 'monk', x: 24, y: 20, owner: 0, tag: 'envoy', name: 'Монах Света' },
      { defId: 'astrologer', x: 10, y: 22, owner: 0, tag: 'envoy', name: 'Звездочёт' },
    ],
    items: itemList([
      ['scroll', 19, 16],
      ['book', 17, 17],
      ['crystal', 21, 17],
    ]),
    objectives: [
      { type: 'collect', items: ['scroll', 'book'], desc: 'Договориться о союзе (забрать письма)' },
      { type: 'protect', tag: 'envoy', desc: 'Сохранить жизнь посредникам', optional: true },
    ],
    xp: 230,
    rewardFlags: ['m16_allies'],
  },
  {
    id: 'm17_hunted',
    act: 3,
    order: 17,
    title: 'Охота на мага',
    situation: 'Король раскрыл измену и посылает своих лучших охотников за героем.',
    goal: 'Выжить и оторваться от преследования.',
    bonus: 'Сохранить своих существ-союзников.',
    mechanics: 'Отступление, порталы, засады.',
    story: 'Герой теряет доступ к королевским ресурсам; начинается открытая борьба.',
    enemyName: 'Королевские охотники',
    terrain: mission17(),
    start: { x: 6, y: 17 },
    portals: [{ x: 30, y: 17 }],
    portalBase: 8,
    portalRandom: 4,
    portalDuration: 10,
    spawns: [
      { defId: 'dark_knight', x: 14, y: 16, tag: 'enemy' },
      { defId: 'dark_knight', x: 14, y: 18, tag: 'enemy' },
      { defId: 'skeleton_mage', x: 18, y: 16, tag: 'enemy' },
      { defId: 'wolf', x: 20, y: 18, tag: 'enemy' },
      { defId: 'wolf', x: 22, y: 16, tag: 'enemy' },
      { defId: 'knight', x: 26, y: 17, tag: 'boss', name: 'Охотник-маг' },
    ],
    items: itemList([
      ['scroll', 12, 17],
      ['crystal', 16, 17],
      ['gold', 20, 17],
    ]),
    objectives: [
      { type: 'escape', desc: 'Добраться до портала и уйти от преследования' },
      { type: 'protect', tag: 'ally', desc: 'Сохранить союзников', optional: true },
    ],
    turnLimit: 24,
    xp: 230,
    rewardFlags: ['m17_escape'],
  },
  {
    id: 'm18_ritual_prep',
    act: 3,
    order: 18,
    title: 'Подготовка ритуала',
    situation: 'Король начинает ритуал в столице. Герой должен пробраться в город и сорвать подготовку.',
    goal: 'Уничтожить один из алтарей/компонентов ритуала.',
    bonus: 'Спасти горожан от массовой жертвы.',
    mechanics: 'Городская карта, толпа, ограниченное время.',
    story: 'Ритуал ослаблен, но не остановлен. Акт III закрыт.',
    enemyName: 'Королевская гвардия',
    terrain: mission18(),
    start: { x: 4, y: 17 },
    portals: [{ x: 4, y: 17 }],
    portalBase: 32,
    portalRandom: 4,
    portalDuration: 10,
    spawns: [
      { defId: 'cultist', x: 17, y: 17, tag: 'enemy' },
      { defId: 'cultist', x: 19, y: 17, tag: 'enemy' },
      { defId: 'chaos_priest', x: 18, y: 16, tag: 'enemy' },
      { defId: 'knight', x: 18, y: 14, tag: 'enemy' },
      { defId: 'knight', x: 16, y: 20, tag: 'enemy' },
      { defId: 'demon', x: 18, y: 18, tag: 'boss', name: 'Алтарь Хаоса' },
      { defId: 'civilian', x: 14, y: 17, owner: 0, tag: 'civilian', name: 'Горожанин' },
      { defId: 'civilian', x: 22, y: 17, owner: 0, tag: 'civilian', name: 'Горожанка' },
    ],
    items: itemList([
      ['scroll', 17, 18],
      ['crystal', 19, 16],
      ['book', 18, 15],
    ]),
    objectives: [
      { type: 'boss', tag: 'boss', desc: 'Уничтожить алтарь ритуала' },
      { type: 'protect', tag: 'civilian', desc: 'Спасти горожан', optional: true },
    ],
    turnLimit: 30,
    xp: 240,
    rewardFlags: ['m18_altar'],
  },
  {
    id: 'm19_crown_night',
    act: 4,
    order: 19,
    title: 'Ночь короны',
    situation: 'Ритуал в разгаре. Герой и его союзники штурмуют королевский дворец.',
    goal: 'Пробиться к королю Ларану.',
    bonus: 'Спасти как можно больше союзников.',
    mechanics: 'Большая финальная битва, все изученные заклинания.',
    story: 'Король раскрывает истинную сущность и предлагает герою место рядом с собой.',
    enemyName: 'Элитная гвардия',
    terrain: mission19(),
    start: { x: 18, y: 30 },
    portals: [{ x: 18, y: 30 }],
    portalBase: 40,
    portalRandom: 4,
    portalDuration: 12,
    spawns: [
      { defId: 'knight', x: 14, y: 16, tag: 'enemy' },
      { defId: 'knight', x: 21, y: 16, tag: 'enemy' },
      { defId: 'dark_knight', x: 12, y: 25, tag: 'enemy' },
      { defId: 'dark_knight', x: 23, y: 25, tag: 'enemy' },
      { defId: 'chaos_priest', x: 16, y: 10, tag: 'enemy' },
      { defId: 'avatar', x: 21, y: 10, tag: 'boss', name: 'Аватар Хаоса' },
      { defId: 'king_laran', x: 18, y: 8, tag: 'boss', name: 'Король Ларан' },
    ],
    items: itemList([
      ['scroll', 18, 15],
      ['crystal', 14, 18],
      ['crystal', 21, 18],
      ['crown', 18, 11],
    ]),
    objectives: [
      { type: 'boss', tag: 'boss', desc: 'Пробиться к королю Ларану' },
      { type: 'eliminate', tag: 'enemy', desc: 'Разбить элитную гвардию', optional: true },
    ],
    xp: 300,
    rewardFlags: ['m19_palace'],
  },
  {
    id: 'm20_chaos_lord',
    act: 4,
    order: 20,
    title: 'Повелитель хаоса',
    situation: 'Финальная дуэль с Лараном, ставшим тёмным властелином.',
    goal: 'Победить короля.',
    bonus: 'Выбор финала зависит от собранных книг, союзников и решений в миссиях 6, 7, 12, 14, 16 и 18.',
    mechanics: 'Многофазный бой, контроль маны, союзники по фракциям.',
    story: 'Возможные концовки: «Жертва мага», «Изгнание Хаоса», «Новый властелин», «Пепел Северной Корны».',
    enemyName: 'Ларан-тёмный властелин',
    terrain: mission20(),
    start: { x: 18, y: 29 },
    portals: [{ x: 18, y: 29 }],
    portalBase: 45,
    portalRandom: 5,
    portalDuration: 14,
    spawns: [
      { defId: 'avatar', x: 14, y: 13, tag: 'enemy' },
      { defId: 'avatar', x: 21, y: 13, tag: 'enemy' },
      { defId: 'dark_knight', x: 13, y: 17, tag: 'enemy' },
      { defId: 'dark_knight', x: 22, y: 17, tag: 'enemy' },
      { defId: 'king_laran', x: 18, y: 11, tag: 'boss', name: 'Ларан-тёмный властелин' },
    ],
    items: itemList([
      ['scroll', 18, 16],
      ['crystal', 16, 19],
      ['crystal', 20, 19],
      ['crown', 18, 20],
    ]),
    objectives: [
      { type: 'boss', tag: 'boss', desc: 'Победить короля Ларана' },
      { type: 'eliminate', tag: 'enemy', desc: 'Уничтожить аватары Хаоса', optional: true },
    ],
    xp: 500,
    rewardFlags: ['m20_final'],
  },
];

export const MISSIONS: MissionDef[] = rawMissions;

export interface MissionBriefing {
  /** Who addresses the wizard before the mission. */
  from: string;
  /** The speech shown on the briefing screen. */
  text: string;
}

/**
 * Pre-mission briefings: the king's instructions (missions 1–14) and notes
 * from allies/the diary once the wizard works against the crown.
 */
export const MISSION_BRIEFINGS: Record<string, MissionBriefing> = {
  m01_first_errand: {
    from: 'Король Ларан',
    text: 'Молодой маг, добро пожаловать на службу! Гоблины захватили сторожевую башню на востоке. Очисти её и лес вокруг — и я щедро награжу тебя. Говорят, в башне осталась старая книга; если найдёшь — принеси мне.',
  },
  m02_lost_convoy: {
    from: 'Король Ларан',
    text: 'Обоз с рудой для казны так и не дошёл до столицы. В лесу — следы нападения, разбойники-орки, не иначе. Найди груз и разберись с ними. Если кто из возниц жив — приведи ко мне. И не болтай лишнего.',
  },
  m03_hill_vault: {
    from: 'Король Ларан',
    text: 'В Северных холмах есть заброшенное хранилище древнего мага. Там хранится наша семейная реликвия — печать предков. Достань её. А если увидишь книги — прихвати, они могут быть полезны.',
  },
  m04_swamp_mage: {
    from: 'Король Ларан',
    text: 'В Гнилых топях объявился маг-отшельник, терроризирующий деревни. Избавь людей от него. Он держит при себе книги и ингредиенты — собери их, если сможешь.',
  },
  m05_louven_fair: {
    from: 'Король Ларан',
    text: 'На ярмарке в Лоувене объявился культ Хаоса. Сорви их ритуал в подвале ярмарочного зала и добудь редкие компоненты для короны. И помни: культисты любят болтать лишнее.',
  },
  m06_lost_mage: {
    from: 'Король Ларан',
    text: 'Мой прежний придворный маг пропал в Западных лесах. Найди место его гибели и его дневник. И, если сможешь, похорони останки по обряду — он был мне верен... когда-то.',
  },
  m07_monastery: {
    from: 'Король Ларан',
    text: 'В монастыре Света монахи утаили книги из королевской библиотеки. Верни их в казну. Постарайся не проливать кровь монахов — лишние разговоры мне ни к чему.',
  },
  m08_mine: {
    from: 'Король Ларан',
    text: 'В королевской шахте под Северной Корной проснулось нечто древнее. Шахтёры не выходят на поверхность. Спустись в шахту и уничтожь тварь. Если найдёшь живых шахтёров — выведи.',
  },
  m09_south_ambassador: {
    from: 'Король Ларан',
    text: 'Прибыл посол Южной Корны с предложением мира. Проследи за ним и узнай, что он замышляет. Посла не трогать: если с ним что-то случится, быть войне.',
  },
  m10_old_order: {
    from: 'Король Ларан',
    text: 'В руинах Старого Ордена осталась последняя часть моей коллекции. Доберись до центральной башни и принеси свиток. Книги Ордена тоже забери — они мне пригодятся.',
  },
  m11_border_village: {
    from: 'Король Ларан',
    text: 'Пограничную деревню атаковали разбойники. Защити деревню и жителей. Говорят, нападавшие в королевских цветах... это, должно быть, ошибка.',
  },
  m12_astrologer_tower: {
    from: 'Король Ларан',
    text: 'Звездочёт при дворе сеет смуту. Поднимись на его башню и разберись с ним. Он любит говорить — можешь выслушать, но не забудь, зачем пришёл.',
  },
  m13_crypt: {
    from: 'Король Ларан',
    text: 'В фамильном склепе хранится печать предков. Она защитит страну от того, что надвигается. Принеси её. Надписи на саркофагах тебе читать незачем.',
  },
  m14_rebellion: {
    from: 'Король Ларан',
    text: 'Рыцари подняли мятеж после всего, что ты узнал. Подави его: победи мятежного командира. Если они сложат оружие — можешь отпустить. Или нет. Решай сам.',
  },
  m15_forbidden_library: {
    from: 'Записка от монаха',
    text: 'В закрытой секции королевской библиотеки хранят контрзаклинание. Тебе нужно скопировать его. Не поднимай тревогу: стражи не должны тебя заметить.',
  },
  m16_allies: {
    from: 'Письмо от звездочёта',
    text: 'Пришло время искать союзников там, где король видит врагов. Монахи Света, умеренное крыло культа, астрологи — поговори с ними. Сохрани им жизнь, и они придут на помощь в финале.',
  },
  m17_hunted: {
    from: 'Дневник придворного мага',
    text: 'Король раскрыл измену. Охотники уже идут по следу. Пробейся к порталу и уйди от погони, пока не поздно.',
  },
  m18_ritual_prep: {
    from: 'Записка от союзников',
    text: 'Ритуал вот-вот начнётся. Проберись в столицу и уничтожь алтарь Хаоса. Не дай погибнуть горожанам и успей до рассвета.',
  },
  m19_crown_night: {
    from: 'Голос короля',
    text: 'Ты был лучшим из моих слуг. Ритуал уже не остановить, но я предлагаю тебе место рядом. Пробейся ко мне во дворец — и я сам скажу тебе всё в лицо.',
  },
  m20_chaos_lord: {
    from: 'Финал',
    text: 'Ларан ждёт тебя в храме. Победи его — и реши судьбу Северной Корны: ценой жертвы, с союзниками, силой или пеплом.',
  },
};

export function getBriefing(missionId: string): MissionBriefing {
  const b = MISSION_BRIEFINGS[missionId];
  if (b) return b;
  const m = MISSIONS.find((x) => x.id === missionId);
  return { from: 'Сводка', text: m ? m.situation : '' };
}

export function getMission(id: string): MissionDef {
  const m = MISSIONS.find((x) => x.id === id);
  if (!m) throw new Error(`unknown mission: ${id}`);
  return m;
}

export function missionScenario(m: MissionDef): ScenarioDef {
  return {
    id: m.id,
    name: `Миссия ${m.order}. ${m.title}`,
    description: m.situation,
    width: 36,
    height: 36,
    terrain: m.terrain,
    portals: m.portals,
    portalBase: m.portalBase,
    portalRandom: m.portalRandom,
    portalDuration: m.portalDuration,
    startPositions: [m.start],
    wizardName: 'Волшебник',
    wizardColor: 0xffd040,
    maxPlayers: 1,
  };
}

/** Validate every mission map and spawn cell (used by tests and at module load). */
export function validateMissions(): string[] {
  const errors: string[] = [];
  const passable = new Set<string>(['g', '"', 'f', 's', 'w', 'r', '.', 'b', 'v', '*', 'o', 'c', 'd', 'P']);
  for (const m of MISSIONS) {
    try {
      const grid = parseMap(m.terrain);
      if (grid.width !== 36 || grid.height !== 36) errors.push(`${m.id}: map size ${grid.width}x${grid.height}`);
      const ch = (x: number, y: number): string =>
        x < 0 || y < 0 || x >= 36 || y >= 36 ? ' ' : m.terrain[y][x];
      if (!passable.has(ch(m.start.x, m.start.y))) errors.push(`${m.id}: start cell blocked (${m.start.x},${m.start.y})`);
      for (const s of m.spawns) {
        if (!passable.has(ch(s.x, s.y))) errors.push(`${m.id}: spawn ${s.defId} blocked (${s.x},${s.y})`);
      }
      for (const it of m.items) {
        if (!passable.has(ch(it.x, it.y))) errors.push(`${m.id}: item ${it.defId} blocked (${it.x},${it.y})`);
      }
    } catch (e) {
      errors.push(`${m.id}: ${(e as Error).message}`);
    }
    const b = MISSION_BRIEFINGS[m.id];
    if (!b || !b.from.trim() || !b.text.trim()) errors.push(`${m.id}: missing briefing`);
  }
  return errors;
}
