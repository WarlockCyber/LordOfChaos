# 3D-модели и анимации

Юниты в 3D-изометрическом виде — анимированные glTF-модели (`.glb`/`.gltf`),
с пререндеренным снимком 3D-модели (`public/models/snaps/*.webp`) как
запасным вариантом, пока модель грузится (пиксель-арт из `src/render/art.ts`
остаётся лишь последним резервом, если снимка нет). Все модели
распространяются под **CC0 1.0 Universal** (public domain dedication).

## Источники

| Пак | Автор | Лицензия | Файлы в репозитории | Ссылка |
|---|---|---|---|---|
| KayKit Character Pack: Adventurers 1.0 | Kay Lousberg | CC0 1.0 | `public/models/kaykit/Mage.glb`, `LICENSE_KayKit.txt` | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0> · <https://kaylousberg.itch.io/kaykit-adventurers> |
| Quaternius Ultimate Monsters | Quaternius | CC0 1.0 | `public/models/q/*.gltf`, `License_Quaternius.txt` | <https://quaternius.com/packs/ultimatemonsters.html> |
| Quaternius Cute Monsters, Ultimate Monsters (Big/Flying/Blob), Ultimate Animated Animals, Ultimate Dinosaurs, RPG Characters, Animated Women | Quaternius | CC0 1.0 | `public/models/pack/*.gltf`/`.glb`, `LICENSE_Quaternius.txt` | <https://quaternius.com> |
| Free 3D Game Animations (spider) | Jaehyun Cho (GameShipKit) | CC0 1.0 | `public/models/creatures/spider.glb`, `LICENSE_GameShipKit_Spider.txt` | <https://github.com/johnisking/free-3d-game-animations> |
| KayKit Character Pack: Skeletons 1.0 | Kay Lousberg | CC0 1.0 | `public/models/campaign/skeletons/Skeleton_*.glb`, `LICENSE_KayKit_Skeletons.txt` | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0> |
| KayKit Character Pack: Adventurers 1.0 | Kay Lousberg | CC0 1.0 | `public/models/campaign/adventurers/{Knight,Barbarian,Rogue_Hooded}.glb`, `LICENSE_KayKit_Adventurers.txt` | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0> |
| Quaternius (Ultimate Animal / Easy Enemy / Animated Knight / Ultimate Modular Men / Ultimate RPG) | Quaternius | CC0 1.0 | `public/models/campaign/creatures/*.glb`, `public/models/campaign/items/*.glb`, `LICENSE_Quaternius_Campaign.txt` | <https://quaternius.com> · зеркало glb: <https://github.com/trebeljahr/quaternius-showcase> |

Оригинальные ассеты Lords of Chaos (Mythos/Blade) здесь не используются:
`reference/original/` — только локальный референс, см. `PROVENANCE.md`.

## Что в каких файлах

- `kaykit/Mage.glb` — волшебник, 76 клипов (Idle, Walking_A,
  1H_Melee_Attack_Chop, Hit_A, Death_A, Spellcast_Shoot, ...). Текстура
  встроена в GLB.
- `q/*.gltf` — модели Quaternius (текстура-атлас встроена в каждый файл,
  внешних зависимостей нет). Наборы анимаций:
  - наземные (`Orc`, `Yeti`, `BlueDemon`, `DemonBig`, `Dino`, `Fish`):
    `Idle`, `Walk`, `Run`, `Punch`, `HitReact`, `Death`, `Weapon`, ...
  - мелкие (`Wizard`, `Cat`, `Dog`): `Idle`, `Walk`, `Bite_Front`,
    `HitRecieve`, `Death`, ...
  - летающие (`Dragon`, `Ghost`, `GhostSkull`, `Pigeon`): `Flying_Idle`,
    `Fast_Flying`, `Headbutt`, `HitReact`, `Death`, ...

## Соответствие существ (см. `src/render/models.ts`)

У каждого существа своя уникальная модель (проверяется тестом
`tests/preview.test.ts`). Модели из `public/models/pack/` помечены `lazy: true`:
они загружаются по требованию — при открытии справки/превью или при первом
появлении существа на карте, — поэтому старт партии не скачивает весь пак.

| Существо | Модель (ключ ассета) | Файл |
|---|---|---|
| wizard | `mage` | `kaykit/Mage.glb` |
| gold_dragon | `yellow_dragon` | `pack/yellow_dragon.gltf` |
| green_dragon | `dragon` | `q/Dragon.gltf` |
| red_dragon | `dragon_evolved` | `pack/dragon_evolved.gltf` |
| pixie | `armabee` | `pack/armabee.gltf` |
| dwarf | `barbarian_adv` | `campaign/adventurers/Barbarian.glb` |
| goblin | `tribal` | `pack/tribal.gltf` |
| troll | `green_demon` | `pack/green_demon.gltf` |
| giant | `cyclops` | `pack/cyclops.gltf` |
| centaur | `horse` | `pack/horse.gltf` |
| unicorn | `horse_white` | `pack/horse_white.gltf` |
| pegasus | `pegasus_alpak` | `pack/pegasus_alpak.gltf` |
| gryphon | `gryphon_alpak` | `pack/gryphon_alpak.gltf` |
| elephant | `bull` | `pack/bull.gltf` |
| gorilla | `yeti` | `q/Yeti.gltf` |
| lion | `cat` | `q/Cat.gltf` |
| bear | `panda` | `pack/panda.gltf` |
| crocodile | `raptor` | `pack/raptor.glb` |
| giant_bat | `bat` | `pack/bat.gltf` |
| harpy | `tribal_fly` | `pack/tribal_fly.gltf` |
| zombie | `skeleton_minion` | `campaign/skeletons/Skeleton_Minion.glb` |
| ghost | `ghost` | `q/Ghost.gltf` |
| vampire | `wizard_figure` | `q/Wizard.gltf` |
| spectre | `ghost_skull` | `q/GhostSkull.gltf` |
| demon | `demon` | `q/DemonBig.gltf` |
| giant_spider | `spider` | `creatures/spider.glb` |

### Существа сюжетной кампании (models/campaign и models/pack)

| Существо (`defId`) | Модель (ключ ассета) | Файл / примечание |
|---|---|---|
| wolf | `wolf_campaign` | `campaign/creatures/Wolf.glb` |
| orc | `orc` | `q/Orc.gltf` |
| orc_chief | `orc_skull` | `pack/orc_skull.gltf` |
| goblin_shaman | `cactoro` | `pack/cactoro.gltf` |
| skeleton | `skeleton_warrior` | `campaign/skeletons/Skeleton_Warrior.glb` |
| skeleton_mage | `skeleton_mage` | `campaign/skeletons/Skeleton_Mage.glb` |
| wraith | `ghost_cute` | `pack/ghost_cute.gltf` |
| knight | `knight_adv` | `campaign/adventurers/Knight.glb` |
| dark_knight | `knight_single` | `campaign/creatures/KnightCharacter.glb` |
| mercenary | `rpg_warrior` | `pack/rpg_warrior.gltf` |
| cultist | `rogue_hooded` | `campaign/adventurers/Rogue_Hooded.glb` |
| chaos_priest | `rpg_cleric` | `pack/rpg_cleric.gltf` |
| monk | `rpg_monk` | `pack/rpg_monk.gltf` |
| spy | `rpg_rogue` | `pack/rpg_rogue.gltf` |
| astrologer | `rpg_wizard` | `pack/rpg_wizard.gltf` |
| elemental | `blue_demon` | `q/BlueDemon.gltf` |
| golem | `alien_tall` | `pack/alien_tall.gltf` |
| construct | `goleling` | `pack/goleling.gltf` |
| ancient_worm | `snake_campaign` | `campaign/creatures/Snake_angry.glb` (масштаб 1.6) |
| avatar | `demon_cute` | `pack/demon_cute.gltf` |
| king_laran | `king_static` | `campaign/creatures/King.glb` (статичная) |
| civilian | `civilian_f` | `pack/civilian_f.glb` |

Клипы новых семейств:

- Quaternius Big (Orc_Skull, Tribal, Cactoro): `Idle`, `Walk`, `Run`, `Punch`,
  `HitReact`, `Death` — как у наземных `q/*.gltf`;
- Quaternius Flying (Dragon_Evolved, Armabee, Alpaking, Tribal_Fly, Goleling):
  `Flying_Idle`, `Fast_Flying`, `Headbutt`, `HitReact`, `Death`;
- Quaternius Cute Monsters (Cyclops, GreenDemon, Panda, Demon_Cute, Ghost_Cute,
  Alien_Tall): `Idle`, `Walk`, `Bite_Front`, `HitRecieve`, `Death`;
- Cute Monsters летающие (Bat, YellowDragon): `Flying` (idle/walk), `Bite_Front`,
  `HitRecieve`, `Death`;
- Ultimate Animated Animals (Horse, Horse_White, Bull): `Idle`, `Walk`,
  `Attack_Headbutt`, `Idle_HitReact1`, `Death`;
- Ultimate Dinosaurs (Velociraptor): `Armature|Velociraptor_Idle`, `..._Walk`,
  `..._Attack`, `..._Death`;
- RPG Characters: `Idle`, `Walk`, `RecieveHit`, `Death` + атака
  `Sword_Attack` (Warrior), `Staff_Attack` (Cleric, Wizard), `Dagger_Attack`
  (Rogue), `Attack` (Monk);
- Animated Women (civilian): `Female_Idle`, `Female_Walk`, `Female_Punch`,
  `Female_Death`.

`Skeleton_Minion.glb` используется для зомби, статичный `King.glb` — для
короля Ларана. `Skeleton_Rogue.glb` (`skeleton_rogue`) и часть старых моделей
`q/*` (`dino`, `pigeon`, `dog`, `fish`) остаются в `MODEL_ASSETS` как запасные и
больше не дублируются между существами.

Предметы-фрагменты (Quaternius Ultimate RPG Pack): `book` → `items/Book1_Closed.glb`,
`scroll` → `items/Scroll.glb`, `crown` → `items/Crown.glb`, `crystal` → `items/Crystal1.glb`;
дополнительно зарегистрированы ассеты `item_book2` (`Book2_Closed.glb`) и `item_book3`
(`Book3_Closed.glb`).

Клипы новых моделей:

- KayKit Skeletons / Adventurers: те же имена, что у `Mage.glb` (`Idle`, `Walking_A`,
  `1H_Melee_Attack_Chop`, `Hit_A`, `Death_A`, `Spellcast_Shoot`);
- Wolf: `AnimalArmature|Idle`, `AnimalArmature|Walk`, `AnimalArmature|Attack`,
  `AnimalArmature|Idle_HitReact_Left`, `AnimalArmature|Death`;
- Snake_angry: `SnakeArmature|Snake_Idle`, `SnakeArmature|Snake_Walk`, `SnakeArmature|Snake_Attack`
  (клипов смерти/урона нет — слоты пропускаются);
- KnightCharacter: `HumanArmature|Idle`, `HumanArmature|Walking`,
  `HumanArmature|swordAttackJump`, `HumanArmature|Death`.

Модель нормализуется при загрузке: масштаб подбирается под целевую высоту
(`height` в `MODEL_ASSETS`), ноги ставятся на y = 0, центр по XZ — в 0.
Пока модель не загрузилась (ленивые модели из `pack/` подгружаются при первом
появлении существа), вместо юнита показывается **снимок 3D-модели** —
`public/models/snaps/<assetKey>.webp` (48 файлов, ~200 КБ; см.
`scripts/render-unit-snapshots.mjs`, команда `npm run assets:snaps`). Снимки
рендерятся в headless Chromium из тех же glTF с освещением игрового вида и
предзагружаются в `ThreeRenderer.init()` (`src/render/unitSnapshots.ts`), так
что на старте партии и в меню вместо плоских 2D-спрайтов сразу видны
3D-фигуры; когда glTF-модель догружается, рендерер сам заменяет снимок на
анимированную модель. Если снимка для ассета нет (новое существо), остаётся
пиксель-спрайт `unitCanvas()`.

Фон главного меню (`MenuBattle`) создаёт рендерер с `preloadModels: false`:
модели юнитов, предметов и декора (деревья, скалы, дверь) загружаются по
требованию для того, что реально есть на карте, поэтому меню стартует быстро
(без предзагрузки всего пака). В обычной партии `loadAll()` по-прежнему
подгружает все неленивые ассеты в фоне, а ленивые — при первом появлении
существа.

## Модели предметов

Предметы на карте в 3D-виде — модели **KayKit Dungeon Remastered** (CC0,
Kay Lousberg, `public/models/kaykit/items/`, лицензия рядом:
`LICENSE_KayKit_Dungeon.txt`). Модели статичные, в рендере плавно вращаются
и покачиваются; отбрасывают и принимают тени. Пока модель не загрузилась
(или для неизвестного предмета) рисуется HD-иконка спрайтом.

| Предмет (`defId`) | Модель | Высота, ед. |
|---|---|---:|
| gems | `chest_gold.glb` | 0.62 |
| gold | `coin_stack_medium.gltf.glb` | 0.30 |
| ring | `coin.gltf.glb` | 0.20 |
| sword, knife, shield, bow, spear, axe | `sword_shield.gltf.glb` | 0.60 (knife/bow 0.8×) |
| magic_sword, magic_knife, magic_shield, magic_spear, magic_axe, magic_bow | `sword_shield_gold.gltf.glb` | 0.62 (knife/bow 0.8–0.85×) |
| apple | `plate_food_A.gltf.glb` | 0.32 |
| food | `plate_food_B.gltf.glb` | 0.32 |
| potion (зелье) | `bottle_A_green` / `bottle_A_brown` | 0.48 |

Соответствие задано в `ITEM_MODELS` / `itemModelFor()` в `src/render/models.ts`.
В обоих видах (изометрия и сверху) предметы — эти же 3D-модели.

## Вода

Клетки `water` не рисуются коробками: в `src/render/waterTiles.ts` строится 16
вариантов плоской плиты с UV 0..1 по маске скруглённых углов
(`waterCornerMask`: угол скругляется, если обе примыкающие к нему по сторонам
клетки — не вода). Под плитой на высоте `WATER_BANK_HEIGHT` лежит земляная
коробка-берег с процедурной текстурой, поэтому на скруглённом угле видна
суша, а не чёрный фон. Плиты инстансируются по одному `InstancedMesh` на
маску (общий материал с HD-текстурой воды) и участвуют в пикинге через
`userData.tileIds`, как остальные тайлы.

## Модели и эффекты обстановки

В 3D-виде клетки-объекты рисуются как низкая наземная плитка (трава/пол) с
3D-обстановкой сверху вместо выступающей коробки. Деревья, валуны, стены и
лозы инстансируются (`InstancedMesh`) по видимым клеткам, отбрасывают и
принимают тени; для каждой клетки детерминированно выбирается вариант, угол
поворота и масштаб. Инстансы обстановки участвуют в пикинге: клик по модели
возвращает клетку, к которой она привязана (`userData.tileIds`).

| Террейн | Модель | Источник |
|---|---|---|
| forest | сосна A / B (`tree_a`, `tree_b`, `public/models/kaykit/nature/tree_single_*.gltf`) | KayKit Medieval Hexagon Pack 1.0 (CC0, Kay Lousberg) |
| wall | без изменений — высокий тайл-коробка с HD-текстурой кладки (не объект обстановки) | — |
| rock | валун 1–3 (`rock_1`, `rock_2`, `rock_3`, `public/models/pack/rock_*.glb`); вариант, поворот и масштаб — по клетке | Quaternius Nature Pack (CC0) |
| vine | процедурные заросли лиан (`src/render/vines.ts`): 2 варианта спиральных стеблей с листьями и цветками, сгруппированных в одну геометрию | собственная модель из примитивов three.js |
| blob | процедурная лужа слизи (`src/render/blob.ts`): неровная лужа, вращающийся вихрь, всплывающие пузыри, зелёное свечение | собственная модель из примитивов three.js |
| fire | процедурное пламя (`src/render/fire.ts`), под ним базовая земля | собственная модель |
| cauldron | процедурный магический котёл (`src/render/cauldron.ts`) | собственная модель из примитивов three.js |
| door | `door_wall`, `public/models/kaykit/dungeon/wall_doorway.glb` (арка с деревянной дверью) | KayKit Dungeon Remastered (CC0, Kay Lousberg) |
| bridge | каменный мост `bridge_a` / `bridge_b` (`public/models/kaykit/bridge/building_bridge_*.gltf`): одна модель на весь пролёт моста | KayKit Medieval Hexagon Pack 1.0 (CC0, Kay Lousberg) |
| portal | процедурная каменная арка с вихрем (`src/render/portal.ts`) | собственная модель |

Дверь — низкая плитка пола и модель `wall_doorway.glb` поверх неё. Поворот
подбирается по соседним стенам: если стены слева/справа — рамка идёт вдоль X,
если сверху/снизу — вдоль Z. Створка (`wall_doorway_door`) плавно
распахивается, когда живой юнит стоит на двери или рядом с ней (D < 4), и
закрывается, когда все отходят. Лицензия: `public/models/kaykit/dungeon/LICENSE_KayKit_Dungeon.txt`.

Магический котёл (`createMagicalCauldron` в `src/render/cauldron.ts`) —
чугунный котёл на трёх ножках с ручками, ободом и светящимся рунным кольцом;
внутри — бурлящее варево из двух вращающихся слоёв с ядром, меняющее цвет
по циклу зелёный → бирюзовый → фиолетовый. Над варевом поднимаются пузыри и
искры, горят аддитивное свечение и мерцающий `PointLight`, освещающий
окружающие тайлы. У каждого видимого котла свой экземпляр (на карте их
1–2), анимация обновляется в общем тике рендерера.

Лицензия деревьев и мостов: `public/models/kaykit/nature/LICENSE_KayKit_Medieval.txt`
(оба набора — KayKit Medieval Hexagon Pack 1.0, CC0).
Лицензия дверей: `public/models/kaykit/dungeon/LICENSE_KayKit_Dungeon.txt`.

## Мосты

Мост на карте — пролёт из соседних клеток `bridge` (ход по ним 4 AP). Пролёты
группируются в `src/render/bridges.ts` (`findBridgeRuns`): горизонтальный или
вертикальный ряд клеток, которые касаются воды, считается переправой через
реку/пруд; под такими клетками рисуются скруглённая плита воды и земляной
берег, а поверх ставится один каменный мост KayKit
(`building_bridge_A/B.gltf`), растянутый на весь пролёт.

Модели мостов сделаны для гексагональной сетки, поэтому в исходной
геометрии их длина идёт по диагонали (вариант A — +60°, вариант B — −60° от
оси X). Внутренняя группа выравнивает модель так, чтобы длина шла вдоль
локальной оси X, а ширина — вдоль Z; внешняя группа поворачивает мост вдоль
пролёта (0° для переправы запад–восток, 90° для север–юг), растягивает по
длине пролёта и задаёт ширину настила. Высота настила совпадает с
`TERRAIN.bridge.elevation`, по нему ходят юниты; мост скрыт, пока не
исследованы все его клетки.

В сценарии The Many Coloured Land реку (2 клетки в ширину) пересекают ровно
два моста — на дорогах через реку (ряды 9 и 26). Тест `tests/bridges.test.ts`
проверяет, что у каждой реки (водоёма площадью от 20 клеток) есть не менее
двух мостов и что пролёт перекрывает всю ширину реки.

## Портал

Активный портал в 3D-виде — процедурная модель `src/render/portal.ts` вместо
куба-тайла: под клеткой обычный пол с вращающимся светящимся рунным кругом и
фиолетовым свечением, над ним — стоячая каменная арка с ободом, обращённая
к изометрической камере. Внутри арки вращаются в противофазе два вихревых
диска, искры спирально сходятся к центру, вверх поднимается луч, а
`PointLight` пульсирует фиолетовым и подсвечивает соседние клетки. Текстуры
(руны, вихрь, луч) рисуются на canvas; модель анимируется в общем тике
рендерера.
Высота террейна `forest`/`cauldron` в `src/core/terrain.ts` понижена до 0.12,
чтобы юниты стояли на земле под моделями. Клик по клетке с деревом/котлом
продолжает попадать в клетку (пикинг идёт по наземной плитке).

## Эффекты урона (кровь и чёрный дым)

Реакция на урон зависит от цели (`isUndead(unit)` из `src/core/combat.ts`):
живые существа и волшебники разлетаются каплями крови (спрайты-капли с
гравитацией, тёмно-красные брызги на полу, вспышка), а нежить рассыпается
чёрным дымом (угольные клубы, всплывающие и расширяющиеся, фиолетовые искры
и тёмное кольцо у ног). Смертельный удар использует усиленный вариант.
Реализация — `Effects3D.blood()` / `Effects3D.darkSmoke()` (`src/render/fx3d.ts`);
эффекты общие для изометрии и вида сверху.
События `damage`/`death` запускают эффект сразу; попадания снарядов (`ranged`
и `spell` с `magic_bolt`) откладывают его до приземления снаряда (batch
`damage` из событий сопоставляется с целью).

## Слоты анимаций

`ModelAssetDef.clips` задаёт имена клипов для слотов:

- `idle` — покой (и полёт для летающих);
- `walk` — движение (при интерполяции хода по клетке);
- `attack` — ближний бой / дальняя атака;
- `hit` — получение урона;
- `death` — гибель (проигрывается 0.9 с, затем юнит скрывается);
- `cast` — заклинание (есть у `Mage`, у остальных может отсутствовать).

Клипы запускаются событиями из `GameState.events` (`move`, `melee`, `ranged`,
`damage`, `death`, `spell`, `summon`, `teleport`, `turn`), которые ядро
пушит в `src/core/state.ts` и `src/core/combat.ts`, а рендерер читает и
очищает в начале `render()`.

## Как заменить или добавить модель

1. Положить glTF/GLB в `public/models/...` (CC0 или своя работа).
2. Добавить запись в `MODEL_ASSETS` (`src/render/models.ts`): файл, высоту,
   при необходимости `yaw` (если модель смотрит не в +Z), имена клипов.
3. Привязать существ к ассету в `UNIT_MODELS`.
4. Если модели смотрят не в +Z — проверить направление при движении и
   поправить `yaw`.

## Тени

`THREE.DirectionalLight` с `castShadow`, `PCFShadowMap`, карта 2048×2048,
теневая камера ±24 юнита (карта 36×36 центрирована в 0). Тайлы —
`InstancedMesh` с `castShadow`/`receiveShadow`; модели — `castShadow` на всех
мешах. Свет направлен со стороны, противоположной камере, чтобы тени падали
на видимую часть карты.

## Значок используемого предмета

Если у юнита выбран предмет в руках (`unit.itemInUse`), над ним показывается
HD-иконка этого предмета: спрайт над полосой здоровья (`renderOrder 13`). Соответствие `defId → иконка` задано в
`ITEM_DEF_SLUGS` (`src/render/hd.ts`): меч, нож, топор, копьё, лук и щит;
магические варианты используют ту же иконку с золотистым оттенком.
