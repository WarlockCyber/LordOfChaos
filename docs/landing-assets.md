# Ассеты для лэндинга

Два пака в `public/landing/`:

1. **HD-пак** (`public/landing/hd/`, рекомендуется для лэндинга) — детализированная
   пиксель-графика 32×32 из CC0-тайлсета **Dungeon Crawl Stone Soup**
   (<https://github.com/crawl/tiles>, релиз `releases/Nov-2015`, лицензия
   CC0 1.0; в набор включены только тайлы, явно переданные художниками в
   CC0). Стены (кирпич, камень, мрамор, песчаник, храм, кристалл, плющ),
   трава и цветы, вода, деревья, кусты, двери, источники, порталы, статуи,
   лава, слизь, предметы, бесшовные паттерны и готовая сцена 1280×896.
2. **Пиксель-пак** (`tiles/`, `units/`, `items/`, `patterns/`, `scenes/`,
   `hero/`) — собственная графика ремейка из `src/render/art.ts`: тайлы
   сверху и изометрии, спрайты юнитов, иконки предметов, паттерны, сцены и
   hero-кадры 3D-вида.

Оригинальные ассеты Mythos/Blade не используются.

## Где лежит

```
public/landing/
├── index.html                 визуальный каталог со всеми ассетами и кликом-копированием путей
├── manifest.json              машинный список: id, название, размеры, пути к файлам, базовые цвета
├── hero/                      hero-кадры 3D-вида (только канвас карты, без UI)
│   ├── hero-3d.png            Many Coloured Land: волшебник + призванные гоблины, тень, зум
│   └── hero-3d-dungeon.png    Slayer's Dungeon: стены, пол, волшебник
├── tiles/
│   ├── tileset-topdown-64.png / .json   атлас 16 тайлов 64×64 + координаты кадров
│   ├── topdown/               16 тайлов с цветной подложкой: <id>-{64,128,256}.png
│   ├── ink/                   те же тайлы без подложки (прозрачный фон, ink-слой): <id>-{64,128,256}.png
│   └── iso/                   изометрические тайлы 2:1 с боковыми гранями: <id>-{64,128}.png
├── units/                     11 спрайтов юнитов 16×16 в 6 цветах: <key>-<color>-{128,256}.png
│   └── unitset-white-128.png / .json    атлас всех 11 юнитов (128×128 кадры)
├── items/                     6 иконок предметов 8×8: <id>-{64,128,256}.png
├── patterns/                  10 бесшовных паттернов 256×256 (4×4 тайла 64 px)
└── scenes/
    ├── scene-topdown-1024.png готовый кадр «сверху» 1024×640 (карта, стены, юниты, предметы)
    └── scene-iso-640.png      изометрическая сцена (паттерн 2:1)
```

## Тайлы

16 типов террейна (`TerrainId` из `src/core/terrain.ts`):
`grass, tall_grass, forest, swamp, water, road, floor, wall, door, rock,
bridge, vine, fire, blob, cauldron, portal`.

- **topdown** — вид сверху: базовый цвет террейна (`TERRAIN[id].color`) + пиксельный
  рисунок из `TILE_ART`; размеры 64/128/256 px (масштаб 8/16/32).
- **ink** — только рисунок на прозрачном фоне (можно накладывать поверх
  любого фона/градиента или тонировать CSS-фильтром).
- **iso** — ромб 2:1 (64×32 при ширине 64), высокие тайлы (стена, лес,
  скала, дверь, котёл) экструдированы боковыми гранями с затемнённым
  рисунком. В файле 64×N и 128×2N; рендерить с `image-rendering: pixelated`.

## Юниты

11 ключей спрайтов (`UnitSpriteKey` из `src/render/art.ts`): `wizard, dragon,
imp, brute, beast, flyer, spider, croc, demon, undead, pixie`.
Цвета: `white` (исходный белый, тонируется через CSS `mask`/`filter`),
`gold`, `blue`, `green`, `red` (цвета игроков из игры) и `neutral`.
Размеры 128×128 и 256×256 px (масштаб 8 и 16).

## Предметы

6 иконок: `treasure, weapon, shield, potion, food, other` в размерах
64/128/256 px (масштаб 8/16/32).

## Паттерны

10 бесшовных фонов 256×256 (4×4 повтора тайла 64 px): `grass, tall_grass,
forest, swamp, water, road, floor, wall, door, rock`. Подключать как
`background-image` с `background-size: 128px 128px` (или 64/256) и
`image-rendering: pixelated`.

## Как перегенерировать

```bash
node scripts/export-landing-assets.mjs     # все тайлы/юниты/предметы/паттерны/сцены + каталог
node scripts/capture-landing-hero.mjs      # hero-кадры из собранного приложения (нужен dist/)
```

`export-landing-assets.mjs` импортирует `src/render/art.ts` и
`src/core/terrain.ts` напрямую (Node 26 исполняет TypeScript), пишет PNG
собственным минимальным энкодером (без внешних зависимостей) и заново
собирает `public/landing/index.html` и `manifest.json`. Hero-кадры
снимаются Playwright/Chromium с 3D-рендерера; после этого нужно ещё раз
запустить `export-landing-assets.mjs`, чтобы каталог подхватил их.

Ассеты из `public/` автоматически попадают в production-сборку (`dist/landing/`).

## Лицензия

Графика — самостоятельная работа проекта (как и код ремейка). Модели в
`public/models/` — CC0 (см. `docs/models.md`). Оригинальные материалы
Lords of Chaos (Mythos/Blade) в `public/` не входят.


## HD-пак (CC0, Dungeon Crawl Stone Soup)

```
public/landing/hd/
├── tiles/topdown/<id>-{64,128,256}.png   16 тайлов террейна (апскейл nearest из 32×32)
├── tiles/ink/<id>-{64,128,256}.png       прозрачный слой для forest, rock, vine, fire, cauldron, portal
├── variants/<slug>-128.png               56 вариантов террейна и декора (стены в плюще, камень, полы, деревья, кусты, двери)
├── objects/<slug>-128.png                39 объектов: источники, порталы, статуи, валуны, руды, алтарь, пьедестал, пламя, лава, слизь, сферы
├── items/<slug>-{64,128}.png             15 иконок: золото, сфера, меч, кинжал, топор, алебарда, щиты, зелья, еда, книга, свиток
├── patterns/<slug>-256.png               15 бесшовных паттернов 256×256 (8×8 тайлов 32 px)
├── scenes/scene-hd-1280.png              сцена-карта 1280×896: крепость, река с мостом, дорога, лес, портал, сокровища
├── manifest.json                         список всех файлов и разделов
└── LICENSE_CC0.txt                       текст лицензии CC0 1.0
```

Соответствие 16 типов террейна (`TerrainId`) исходным тайлам Crawl:

| TerrainId | Тайл Crawl | Подложка |
|---|---|---|
| grass | grass0 | — |
| tall_grass | grass_flowers_yellow1 | — |
| forest | tree1_yellow | grass0 |
| swamp | swamp0 | — |
| water | deep_water | — |
| road | dirt0 | — |
| floor | cobble_blood1 | — |
| wall | brick_brown0 | — |
| door | closed_door | — |
| rock | rock | grass0 |
| bridge | sandstone_floor0 | — |
| vine | vines | grass0 |
| fire | flame0 | тёмно-красный фон |
| blob | slime0 | — |
| cauldron | blue_fountain | cobble_blood1 |
| portal | portal | тёмно-синий фон |

**Где используются в игре.** Оба рендерера (`src/render/threeRenderer.ts`,
`src/render/renderer.ts`) при старте вызывают `loadHdAssets()` из
`src/render/hd.ts` и после загрузки подменяют текстуры тайлов на HD-версии:
3D-вид берёт `tiles/topdown/<id>-128.png`, плоский 2D-вид — `<id>-32.png`
(тайл 32 px), иконки предметов — `items/*-128.png`. Сгенерированный
пиксель-арт из `art.ts` остаётся запасным вариантом, пока HD-картинки не
загрузились или если их нет.

Пересборка:

```bash
npm run assets:landing:hd     # python3 scripts/export-hd-landing-assets.py
node scripts/export-landing-assets.mjs   # обновить каталог public/landing/index.html
```

Скрипт `scripts/export-hd-landing-assets.py` (Python 3 + Pillow) читает
исходники 32×32 из `reference/external/crawl-tiles/` (папка `reference/`
исключена из git); если какого-то файла нет, он скачивается из
`github.com/crawl/tiles` по встроенной в скрипт карте путей
(`CRAWL_SOURCES`). Апскейл — nearest до 64/128/256 px, чтобы сохранить
чёткие пиксели.

Альтернатива, найденная при поиске: **Kenney Roguelike RPG Pack** (CC0,
<https://kenney.nl/assets/roguelike-rpg-pack>, 16×16 тайлы) — при желании
можно добавить вторым стилем; в текущий пак не включён.
