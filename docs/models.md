# 3D-модели и анимации

Юниты в 3D-изометрическом виде — анимированные glTF-модели (`.glb`/`.gltf`),
с 2D-спрайтом из `src/render/art.ts` как запасным вариантом. Все модели
распространяются под **CC0 1.0 Universal** (public domain dedication).

## Источники

| Пак | Автор | Лицензия | Файлы в репозитории | Ссылка |
|---|---|---|---|---|
| KayKit Character Pack: Adventurers 1.0 | Kay Lousberg | CC0 1.0 | `public/models/kaykit/Mage.glb`, `LICENSE_KayKit.txt` | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0> · <https://kaylousberg.itch.io/kaykit-adventurers> |
| Quaternius Ultimate Monsters | Quaternius | CC0 1.0 | `public/models/q/*.gltf`, `License_Quaternius.txt` | <https://quaternius.com/packs/ultimatemonsters.html> |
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

| Существо | Модель | Масштаб |
|---|---|---|
| wizard | `Mage.glb` | 1 |
| gold/green/red dragon | `Dragon.gltf` | 1.15 / 1.05 / 1.1 |
| pixie, giant_bat, pegasus, gryphon, harpy | `Pigeon.gltf` | 0.55 … 1.25 |
| dwarf, vampire | `Wizard.gltf` (Quaternius) | 0.8 / 1 |
| goblin, zombie | `Orc.gltf` | 0.78 / 0.9 |
| troll, gorilla | `Yeti.gltf` | 1 / 0.85 |
| giant | `BlueDemon.gltf` | 1 |
| demon | `DemonBig.gltf` | 1 |
| centaur, unicorn, elephant | `Dino.gltf` | 0.85 … 1.1 |
| lion | `Cat.gltf` | 1.15 |
| bear | `Dog.gltf` | 1.25 |
| crocodile | `Fish.gltf` | 1.2 |
| ghost | `Ghost.gltf` | 1 |
| spectre | `GhostSkull.gltf` | 1 |
| giant_spider | `creatures/spider.glb` (клипы `idle-loop`, `walk-loop`, `attack`) | 1 |

### Существа сюжетной кампании (models/campaign)

| Существо (`defId`) | Модель | Примечание |
|---|---|---|
| wolf | `campaign/creatures/Wolf.glb` | Quaternius Ultimate Animated Animal Pack, клипы `AnimalArmature|…` |
| orc, orc_chief, goblin_shaman | `q/Orc.gltf` | рескин существующей модели (масштаб 0.8–1.12) |
| skeleton | `campaign/skeletons/Skeleton_Warrior.glb` | KayKit Skeletons, 95 клипов |
| skeleton_mage | `campaign/skeletons/Skeleton_Mage.glb` | KayKit Skeletons |
| wraith | `q/Ghost.gltf` | рескин |
| knight, king_laran | `campaign/adventurers/Knight.glb` | KayKit Adventurers |
| dark_knight, construct | `campaign/creatures/KnightCharacter.glb` | Quaternius Animated Knight Pack |
| mercenary, monk, civilian | `campaign/adventurers/Barbarian.glb` | KayKit Adventurers |
| cultist, chaos_priest, spy | `campaign/adventurers/Rogue_Hooded.glb` | KayKit Adventurers |
| astrologer | `q/Wizard.gltf` | рескин |
| elemental | `q/BlueDemon.gltf` | рескин |
| golem | `q/Yeti.gltf` | рескин |
| ancient_worm | `campaign/creatures/Snake_angry.glb` | Quaternius Easy Enemy Pack, масштаб 1.6 |
| avatar | `q/DemonBig.gltf` | рескин |

Запасные модели: `Skeleton_Rogue.glb`, `Skeleton_Minion.glb`, `King.glb` (статичная, без
анимаций) лежат в `public/models/campaign/` и зарегистрированы в `MODEL_ASSETS`
(`skeleton_rogue`, `skeleton_minion`, `king_static`), но пока не привязаны к `defId`.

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
Если ассет не загрузился или для существа нет записи в `UNIT_MODELS`,
рендерер автоматически рисует 2D-спрайт.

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
В 2D-виде предметы остаются иконками (`items/*-128.png` из HD-пака).

## Модели декора террейна (деревья, котёл)

В 3D-виде клетки `forest` и `cauldron` рисуются как низкая наземная плитка
(трава/пол) с 3D-моделью сверху вместо выступающей коробки. Деревья
инстансируются (`InstancedMesh`) по видимым клеткам, отбрасывают и принимают
тени; для каждой клетки детерминированно выбирается вариант дерева, угол
поворота и масштаб.

| Террейн | Модель | Источник |
|---|---|---|
| forest | сосна A / B (`tree_a`, `tree_b`, `public/models/kaykit/nature/tree_single_*.gltf`) | KayKit Medieval Hexagon Pack 1.0 (CC0, Kay Lousberg) |
| cauldron | процедурный магический котёл (`src/render/cauldron.ts`) | собственная модель из примитивов three.js |
| door | `door_wall`, `public/models/kaykit/dungeon/wall_doorway.glb` (арка с деревянной дверью) | KayKit Dungeon Remastered (CC0, Kay Lousberg) |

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

Лицензия деревьев: `public/models/kaykit/nature/LICENSE_KayKit_Medieval.txt`.
Лицензия дверей: `public/models/kaykit/dungeon/LICENSE_KayKit_Dungeon.txt`.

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
HD-иконка этого предмета: в 3D-виде — спрайт над полосой здоровья (`renderOrder 13`),
в 2D-виде — спрайт над клеткой юнита. Соответствие `defId → иконка` задано в
`ITEM_DEF_SLUGS` (`src/render/hd.ts`): меч, нож, топор, копьё, лук и щит;
магические варианты используют ту же иконку с золотистым оттенком.
