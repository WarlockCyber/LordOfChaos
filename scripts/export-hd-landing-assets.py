#!/usr/bin/env python3
"""Build the HD landing asset pack from CC0 Dungeon Crawl Stone Soup tiles.

Source tiles (32x32, CC0) are cached in reference/external/crawl-tiles/ (see
docs/landing-assets.md). Output goes to public/landing/hd/:

  tiles/topdown/<terrain>-{64,128,256}.png   terrain tiles, 16 types
  tiles/ink/<terrain>-{64,128,256}.png       transparent layer for tiles that
                                             sit on top of a base (tree, fire,
                                             portal, cauldron, rock, vine)
  variants/<name>-128.png                    extra terrain variants and objects
  objects/<name>-128.png                     fountains, portals, statues, trees...
  items/<name>-128.png                       item icons
  patterns/<name>-256.png                    seamless 256x256 patterns
  scenes/scene-hd-1280.png                   composed map 1280x896
  manifest.json                              machine-readable list
  LICENSE_CC0.txt                            license of the source tiles

Run: python3 scripts/export-hd-landing-assets.py
Requires Pillow (python3 -m pip install pillow).
"""
from pathlib import Path
import json
import sys
import urllib.parse
import urllib.request

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    sys.exit("Pillow is required: pip install pillow")

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "reference" / "external" / "crawl-tiles"
OUT = ROOT / "public" / "landing" / "hd"

DARK_FIRE = (42, 18, 8, 255)
DARK_PORTAL = (18, 18, 46, 255)


# Remote paths in github.com/crawl/tiles (releases/Nov-2015) for every source
# tile used below. Missing files are downloaded on demand into SRC.
CRAWL_SOURCES = {
    "grass0.png": "releases/Nov-2015/dngn/floor/grass/grass0.png",
    "grass1.png": "releases/Nov-2015/dngn/floor/grass/grass1.png",
    "grass2.png": "releases/Nov-2015/dngn/floor/grass/grass2.png",
    "grass_flowers_blue1.png": "releases/Nov-2015/dngn/floor/grass/grass_flowers_blue1.png",
    "grass_flowers_blue2.png": "releases/Nov-2015/dngn/floor/grass/grass_flowers_blue2.png",
    "grass_flowers_red1.png": "releases/Nov-2015/dngn/floor/grass/grass_flowers_red1.png",
    "grass_flowers_yellow1.png": "releases/Nov-2015/dngn/floor/grass/grass_flowers_yellow1.png",
    "grass_flowers_yellow2.png": "releases/Nov-2015/dngn/floor/grass/grass_flowers_yellow2.png",
    "grass_e.png": "releases/Nov-2015/dngn/floor/grass/grass_e.png",
    "grass0-dirt-mix1.png": "releases/Nov-2015/dngn/floor/grass/grass0-dirt-mix1.png",
    "tree1_yellow.png": "releases/Nov-2015/dngn/trees/tree1_yellow.png",
    "tree1_red.png": "releases/Nov-2015/dngn/trees/tree1_red.png",
    "tree2_yellow.png": "releases/Nov-2015/dngn/trees/tree2_yellow.png",
    "tree2_red.png": "releases/Nov-2015/dngn/trees/tree2_red.png",
    "bush2.png": "releases/Nov-2015/mon/fungi_plants/bush2.png",
    "bush3.png": "releases/Nov-2015/mon/fungi_plants/bush3.png",
    "bush4.png": "releases/Nov-2015/mon/fungi_plants/bush4.png",
    "vines.png": "releases/Nov-2015/player/body/vines.png",
    "swamp0.png": "releases/Nov-2015/dngn/floor/swamp0.png",
    "swamp1.png": "releases/Nov-2015/dngn/floor/swamp1.png",
    "bog_green0.png": "releases/Nov-2015/dngn/floor/bog_green0.png",
    "dirt0.png": "releases/Nov-2015/dngn/floor/dirt0.png",
    "dirt1.png": "releases/Nov-2015/dngn/floor/dirt1.png",
    "cobble_blood1.png": "releases/Nov-2015/dngn/floor/cobble_blood1.png",
    "cobble_blood2.png": "releases/Nov-2015/dngn/floor/cobble_blood2.png",
    "deep_water.png": "releases/Nov-2015/dngn/water/deep_water.png",
    "shallow_water.png": "releases/Nov-2015/dngn/water/shallow_water.png",
    "deep_water2.png": "releases/Nov-2015/dngn/water/deep_water2.png",
    "brick_brown0.png": "releases/Nov-2015/dngn/wall/brick_brown0.png",
    "brick_brown1.png": "releases/Nov-2015/dngn/wall/brick_brown1.png",
    "brick_brown2.png": "releases/Nov-2015/dngn/wall/brick_brown2.png",
    "brick_brown3.png": "releases/Nov-2015/dngn/wall/brick_brown3.png",
    "brick_brown-vines1.png": "releases/Nov-2015/dngn/wall/brick_brown-vines1.png",
    "brick_brown-vines2.png": "releases/Nov-2015/dngn/wall/brick_brown-vines2.png",
    "brick_brown-vines3.png": "releases/Nov-2015/dngn/wall/brick_brown-vines3.png",
    "brick_brown-vines4.png": "releases/Nov-2015/dngn/wall/brick_brown-vines4.png",
    "brick_gray0.png": "releases/Nov-2015/dngn/wall/brick_gray0.png",
    "brick_gray1.png": "releases/Nov-2015/dngn/wall/brick_gray1.png",
    "brick_gray2.png": "releases/Nov-2015/dngn/wall/brick_gray2.png",
    "stone2_dark0.png": "releases/Nov-2015/dngn/wall/stone2_dark0.png",
    "stone2_dark1.png": "releases/Nov-2015/dngn/wall/stone2_dark1.png",
    "stone2_gray0.png": "releases/Nov-2015/dngn/wall/stone2_gray0.png",
    "stone2_brown0.png": "releases/Nov-2015/dngn/wall/stone2_brown0.png",
    "marble_wall1.png": "releases/Nov-2015/dngn/wall/marble_wall1.png",
    "marble_wall2.png": "releases/Nov-2015/dngn/wall/marble_wall2.png",
    "sandstone_wall0.png": "releases/Nov-2015/dngn/wall/sandstone_wall0.png",
    "church0.png": "releases/Nov-2015/dngn/wall/church0.png",
    "crystal_wall_blue.png": "releases/Nov-2015/dngn/wall/crystal_wall_blue.png",
    "crystal_wall_brown.png": "releases/Nov-2015/dngn/wall/crystal_wall_brown.png",
    "closed_door.png": "releases/Nov-2015/dngn/doors/closed_door.png",
    "open_door.png": "releases/Nov-2015/dngn/doors/open_door.png",
    "runed_door.png": "releases/Nov-2015/dngn/doors/runed_door.png",
    "sealed_door.png": "releases/Nov-2015/dngn/doors/sealed_door.png",
    "sandstone_floor0.png": "releases/Nov-2015/dngn/floor/sandstone_floor0.png",
    "marble_floor1.png": "releases/Nov-2015/dngn/floor/marble_floor1.png",
    "white_marble0.png": "releases/Nov-2015/dngn/floor/white_marble0.png",
    "limestone0.png": "releases/Nov-2015/dngn/floor/limestone0.png",
    "moss0.png": "releases/Nov-2015/dngn/floor/moss0.png",
    "mud0.png": "releases/Nov-2015/dngn/floor/mud0.png",
    "ice0.png": "releases/Nov-2015/dngn/floor/ice0.png",
    "sand1.png": "releases/Nov-2015/dngn/floor/sand1.png",
    "pebble_brown0.png": "releases/Nov-2015/dngn/floor/pebble_brown0.png",
    "tomb0.png": "releases/Nov-2015/dngn/floor/tomb0.png",
    "lair0.png": "releases/Nov-2015/dngn/floor/lair0.png",
    "orc0.png": "releases/Nov-2015/dngn/floor/orc0.png",
    "crypt10.png": "releases/Nov-2015/dngn/floor/crypt10.png",
    "rock.png": "releases/Nov-2015/item/weapon/ranged/rock.png",
    "rock0.png": "releases/Nov-2015/effect/rock0.png",
    "lab-rock0.png": "releases/Nov-2015/dngn/wall/lab-rock0.png",
    "lab-rock1.png": "releases/Nov-2015/dngn/wall/lab-rock1.png",
    "cobalt_rock1.png": "releases/Nov-2015/dngn/wall/cobalt_rock1.png",
    "cobalt_rock2.png": "releases/Nov-2015/dngn/wall/cobalt_rock2.png",
    "altar_base.png": "releases/Nov-2015/UNUSED/features/altar_base.png",
    "pedestal.png": "releases/Nov-2015/UNUSED/features/pedestal.png",
    "pedestal_full.png": "releases/Nov-2015/dngn/floor/pedestal_full.png",
    "blue_fountain.png": "releases/Nov-2015/dngn/blue_fountain.png",
    "blue_fountain2.png": "releases/Nov-2015/dngn/blue_fountain2.png",
    "sparkling_fountain.png": "releases/Nov-2015/dngn/sparkling_fountain.png",
    "dry_fountain.png": "releases/Nov-2015/dngn/dry_fountain.png",
    "portal.png": "releases/Nov-2015/UNUSED/spells/portal.png",
    "starry_portal.png": "releases/Nov-2015/dngn/gateways/starry_portal.png",
    "zig_portal.png": "releases/Nov-2015/dngn/gateways/zig_portal.png",
    "lab_portal.png": "releases/Nov-2015/dngn/gateways/lab_portal.png",
    "bazaar_portal.png": "releases/Nov-2015/dngn/gateways/bazaar_portal.png",
    "ossuary_portal.png": "releases/Nov-2015/dngn/gateways/ossuary_portal.png",
    "statue_angel.png": "releases/Nov-2015/dngn/statues/statue_angel.png",
    "statue_archer.png": "releases/Nov-2015/dngn/statues/statue_archer.png",
    "statue_centaur.png": "releases/Nov-2015/dngn/statues/statue_centaur.png",
    "statue_cat.png": "releases/Nov-2015/dngn/statues/statue_cat.png",
    "statue_dragon.png": "releases/Nov-2015/dngn/statues/statue_dragon.png",
    "statue_dwarf.png": "releases/Nov-2015/dngn/statues/statue_dwarf.png",
    "golden_statue_1.png": "releases/Nov-2015/dngn/vaults/golden_statue_1.png",
    "golden_statue_2.png": "releases/Nov-2015/dngn/vaults/golden_statue_2.png",
    "flame0.png": "releases/Nov-2015/effect/flame0.png",
    "flame1.png": "releases/Nov-2015/effect/flame1.png",
    "flame2.png": "releases/Nov-2015/effect/flame2.png",
    "slime0.png": "releases/Nov-2015/dngn/wall/slime0.png",
    "slime1.png": "releases/Nov-2015/dngn/wall/slime1.png",
    "slime2.png": "releases/Nov-2015/dngn/wall/slime2.png",
    "slime3.png": "releases/Nov-2015/dngn/wall/slime3.png",
    "slime4.png": "releases/Nov-2015/dngn/wall/slime4.png",
    "slime5.png": "releases/Nov-2015/dngn/wall/slime5.png",
    "slime6.png": "releases/Nov-2015/dngn/wall/slime6.png",
    "slime7.png": "releases/Nov-2015/dngn/wall/slime7.png",
    "lava.png": "releases/Nov-2015/UNUSED/features/lava.png",
    "misc_orb.png": "releases/Nov-2015/item/misc/misc_orb.png",
    "misc_orb2.png": "releases/Nov-2015/item/misc/misc_orb2.png",
    "long_sword1.png": "releases/Nov-2015/item/weapon/long_sword1.png",
    "longbow1.png": "releases/Nov-2015/item/weapon/ranged/longbow1.png",
    "dagger.png": "releases/Nov-2015/item/weapon/dagger.png",
    "broad_axe.png": "releases/Nov-2015/player/hand1/broad_axe.png",
    "halberd.png": "releases/Nov-2015/player/hand1/halberd.png",
    "buckler_round.png": "releases/Nov-2015/player/hand2/buckler_round.png",
    "large_shield1.png": "releases/Nov-2015/item/armour/shields/large_shield1.png",
    "apple.png": "releases/Nov-2015/item/food/apple.png",
    "bread_ration.png": "releases/Nov-2015/item/food/bread_ration.png",
    "book_blue.png": "releases/Nov-2015/player/hand2/misc/book_blue.png",
    "scroll.png": "releases/Nov-2015/item/scroll/scroll.png",
    "item__gold__01.png": "releases/Nov-2015/item/gold/01.png",
    "item__gold__02.png": "releases/Nov-2015/item/gold/02.png",
    "item__potion__purple_red.png": "releases/Nov-2015/item/potion/purple_red.png",
    "item__potion__brilliant_blue.png": "releases/Nov-2015/item/potion/brilliant_blue.png"
}


def fetch_source(name: str) -> None:
    remote = CRAWL_SOURCES.get(name)
    if not remote:
        raise FileNotFoundError(f"missing source tile: {SRC / name}")
    url = "https://raw.githubusercontent.com/crawl/tiles/master/" + urllib.parse.quote(remote)
    SRC.mkdir(parents=True, exist_ok=True)
    print(f"fetching {name} ...", flush=True)
    with urllib.request.urlopen(url, timeout=60) as resp:
        data = resp.read()
    (SRC / name).write_bytes(data)


def load(name: str) -> Image.Image:
    path = SRC / name
    if not path.exists():
        fetch_source(name)
    return Image.open(path).convert("RGBA")


def upscale(img: Image.Image, size: int) -> Image.Image:
    return img.resize((size, size), Image.NEAREST)


def tile_on(base: Image.Image | tuple, top: Image.Image) -> Image.Image:
    if isinstance(base, tuple):
        canvas = Image.new("RGBA", top.size, base)
    else:
        canvas = base.copy()
    canvas.alpha_composite(top)
    return canvas


# TerrainId -> (tile file, base): base is a tile file name, a solid RGBA colour,
# or None when the tile is opaque on its own.
TERRAIN = {
    "grass": ("grass0.png", None),
    "tall_grass": ("grass_flowers_yellow1.png", None),
    "forest": ("tree1_yellow.png", "grass0.png"),
    "swamp": ("swamp0.png", None),
    "water": ("deep_water.png", None),
    "road": ("dirt0.png", None),
    "floor": ("cobble_blood1.png", None),
    "wall": ("brick_brown0.png", None),
    "door": ("closed_door.png", None),
    "rock": ("rock.png", "grass0.png"),
    "bridge": ("sandstone_floor0.png", None),
    "vine": ("vines.png", "grass0.png"),
    "fire": ("flame0.png", DARK_FIRE),
    "blob": ("slime0.png", None),
    "cauldron": ("blue_fountain.png", "cobble_blood1.png"),
    "portal": ("portal.png", DARK_PORTAL),
}

TERRAIN_NAMES = {
    "grass": "Трава",
    "tall_grass": "Высокая трава",
    "forest": "Лес",
    "swamp": "Болото",
    "water": "Вода",
    "road": "Дорога",
    "floor": "Пол",
    "wall": "Стена",
    "door": "Дверь",
    "rock": "Скала",
    "bridge": "Мост",
    "vine": "Лозы",
    "fire": "Огонь",
    "blob": "Слизь",
    "cauldron": "Котёл",
    "portal": "Портал",
}

VARIANTS = [
    ("grass-1", "grass1.png", "Трава (вариант 1)"),
    ("grass-2", "grass2.png", "Трава (вариант 2)"),
    ("grass-flowers-blue", "grass_flowers_blue1.png", "Трава с синими цветами"),
    ("grass-flowers-blue-2", "grass_flowers_blue2.png", "Трава с синими цветами 2"),
    ("grass-flowers-red", "grass_flowers_red1.png", "Трава с красными цветами"),
    ("grass-flowers-yellow-2", "grass_flowers_yellow2.png", "Трава с жёлтыми цветами 2"),
    ("grass-dirt", "grass0-dirt-mix1.png", "Трава с землёй"),
    ("grass-edge", "grass_e.png", "Край травы / земля"),
    ("swamp-1", "swamp1.png", "Болото (вариант)"),
    ("bog", "bog_green0.png", "Топь"),
    ("dirt", "dirt1.png", "Земля"),
    ("cobble-2", "cobble_blood2.png", "Брусчатка 2"),
    ("shallow-water", "shallow_water.png", "Мелководье"),
    ("deep-water-2", "deep_water2.png", "Глубокая вода 2"),
    ("brick-brown-1", "brick_brown1.png", "Кирпичная стена 1"),
    ("brick-brown-2", "brick_brown2.png", "Кирпичная стена 2"),
    ("brick-brown-3", "brick_brown3.png", "Кирпичная стена 3"),
    ("brick-vines-1", "brick_brown-vines1.png", "Стена в плюще 1"),
    ("brick-vines-2", "brick_brown-vines2.png", "Стена в плюще 2"),
    ("brick-vines-3", "brick_brown-vines3.png", "Стена в плюще 3"),
    ("brick-vines-4", "brick_brown-vines4.png", "Стена в плюще 4"),
    ("brick-gray", "brick_gray0.png", "Серая кирпичная стена"),
    ("brick-gray-1", "brick_gray1.png", "Серая кирпичная стена 1"),
    ("stone-dark", "stone2_dark0.png", "Тёмный камень"),
    ("stone-dark-1", "stone2_dark1.png", "Тёмный камень 1"),
    ("stone-gray", "stone2_gray0.png", "Серый камень"),
    ("stone-brown", "stone2_brown0.png", "Коричневый камень"),
    ("marble-wall", "marble_wall1.png", "Мраморная стена"),
    ("marble-wall-2", "marble_wall2.png", "Мраморная стена 2"),
    ("sandstone-wall", "sandstone_wall0.png", "Песчаниковая стена"),
    ("church-stone", "church0.png", "Храмовый камень"),
    ("crystal-blue", "crystal_wall_blue.png", "Кристальная стена (синяя)"),
    ("crystal-brown", "crystal_wall_brown.png", "Кристальная стена (коричневая)"),
    ("door-open", "open_door.png", "Открытая дверь"),
    ("door-runed", "runed_door.png", "Дверь с рунами"),
    ("door-sealed", "sealed_door.png", "Закрытая решётка"),
    ("marble-floor", "marble_floor1.png", "Мраморный пол"),
    ("white-marble", "white_marble0.png", "Белый мрамор"),
    ("limestone", "limestone0.png", "Известняк"),
    ("moss", "moss0.png", "Мох"),
    ("mud", "mud0.png", "Грязь"),
    ("ice", "ice0.png", "Лёд"),
    ("sand", "sand1.png", "Песок"),
    ("pebble", "pebble_brown0.png", "Галька"),
    ("tomb", "tomb0.png", "Склеп"),
    ("lair", "lair0.png", "Логово"),
    ("orc-floor", "orc0.png", "Пол орков"),
    ("crypt", "crypt10.png", "Крипта"),
    ("sandstone-floor", "sandstone_floor0.png", "Песчаниковые плиты"),
    ("tree-yellow-1", "tree1_yellow.png", "Дерево (жёлтое) 1"),
    ("tree-yellow-2", "tree2_yellow.png", "Дерево (жёлтое) 2"),
    ("tree-red-1", "tree1_red.png", "Дерево (красное) 1"),
    ("tree-red-2", "tree2_red.png", "Дерево (красное) 2"),
    ("bush-2", "bush2.png", "Куст 1"),
    ("bush-3", "bush3.png", "Куст 2"),
    ("bush-4", "bush4.png", "Куст 3"),
]

OBJECTS = [
    ("fountain-blue", "blue_fountain.png", "Источник (синий)"),
    ("fountain-blue-2", "blue_fountain2.png", "Источник (синий) 2"),
    ("fountain-sparkling", "sparkling_fountain.png", "Источник (искрящийся)"),
    ("fountain-dry", "dry_fountain.png", "Источник (сухой)"),
    ("portal-swirl", "portal.png", "Портал (водоворот)"),
    ("portal-starry", "starry_portal.png", "Портал (звёздный)"),
    ("portal-zig", "zig_portal.png", "Портал (зиггурат)"),
    ("portal-bazaar", "bazaar_portal.png", "Портал (базар)"),
    ("portal-lab", "lab_portal.png", "Портал (лаборатория)"),
    ("portal-ossuary", "ossuary_portal.png", "Портал (усыпальница)"),
    ("statue-dragon", "statue_dragon.png", "Статуя дракона"),
    ("statue-dwarf", "statue_dwarf.png", "Статуя гнома"),
    ("statue-angel", "statue_angel.png", "Статуя ангела"),
    ("statue-archer", "statue_archer.png", "Статуя лучника"),
    ("statue-centaur", "statue_centaur.png", "Статуя кентавра"),
    ("statue-cat", "statue_cat.png", "Статуя кота"),
    ("golden-statue-1", "golden_statue_1.png", "Золотая статуя 1"),
    ("golden-statue-2", "golden_statue_2.png", "Золотая статуя 2"),
    ("rock-boulder", "rock.png", "Валун"),
    ("rock-0", "rock0.png", "Валун 2"),
    ("cobalt-rock-1", "cobalt_rock1.png", "Кобальтовая руда 1"),
    ("cobalt-rock-2", "cobalt_rock2.png", "Кобальтовая руда 2"),
    ("altar-base", "altar_base.png", "Алтарь"),
    ("pedestal", "pedestal.png", "Пьедестал"),
    ("pedestal-full", "pedestal_full.png", "Пьедестал с плиткой"),
    ("flame-0", "flame0.png", "Пламя 0"),
    ("flame-1", "flame1.png", "Пламя 1"),
    ("flame-2", "flame2.png", "Пламя 2"),
    ("lava", "lava.png", "Лава"),
    ("orb", "misc_orb.png", "Сфера"),
    ("orb-2", "misc_orb2.png", "Сфера 2"),
] + [(f"slime-{i}", f"slime{i}.png", f"Слизь {i}") for i in range(8)]

ITEMS = [
    ("treasure-gold", "item__gold__01.png", "Золото"),
    ("treasure-gold-2", "item__gold__02.png", "Золото (кучка)"),
    ("treasure-orb", "misc_orb.png", "Сфера"),
    ("weapon-sword", "long_sword1.png", "Меч"),
    ("weapon-dagger", "dagger.png", "Кинжал"),
    ("weapon-axe", "broad_axe.png", "Топор"),
    ("weapon-halberd", "halberd.png", "Алебарда"),
    ("weapon-bow", "longbow1.png", "Лук"),
    ("shield-buckler", "buckler_round.png", "Круглый щит"),
    ("shield-large", "large_shield1.png", "Большой щит"),
    ("potion-red", "item__potion__purple_red.png", "Зелье (красное)"),
    ("potion-blue", "item__potion__brilliant_blue.png", "Зелье (синее)"),
    ("food-apple", "apple.png", "Яблоко"),
    ("food-bread", "bread_ration.png", "Хлеб"),
    ("book-blue", "book_blue.png", "Книга"),
    ("scroll", "scroll.png", "Свиток"),
]

PATTERNS = [
    ("grass", "grass0.png", "Трава"),
    ("tall-grass", "grass_flowers_yellow1.png", "Высокая трава"),
    ("wall-brick", "brick_brown0.png", "Кирпичная стена"),
    ("wall-gray", "brick_gray0.png", "Серая стена"),
    ("wall-stone-dark", "stone2_dark0.png", "Тёмный камень"),
    ("wall-vines", "brick_brown-vines1.png", "Стена в плюще"),
    ("floor-cobble", "cobble_blood1.png", "Брусчатка"),
    ("floor-marble", "marble_floor1.png", "Мраморный пол"),
    ("floor-white-marble", "white_marble0.png", "Белый мрамор"),
    ("water", "deep_water.png", "Глубокая вода"),
    ("dirt", "dirt0.png", "Земля"),
    ("swamp", "swamp0.png", "Болото"),
    ("moss", "moss0.png", "Мох"),
    ("slime", "slime0.png", "Слизь"),
    ("lava", "lava.png", "Лава"),
]


def save(img: Image.Image, rel: str) -> None:
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)


def make_tile_composites() -> dict[str, tuple[Image.Image, Image.Image | None]]:
    """Returns terrain id -> (filled 32x32, ink or None)."""
    result = {}
    for tid, (name, base) in TERRAIN.items():
        top = load(name)
        if base is None:
            result[tid] = (top, None)
        elif isinstance(base, tuple):
            result[tid] = (tile_on(base, top), top)
        else:
            result[tid] = (tile_on(load(base), top), top)
    return result


GRID_W, GRID_H = 40, 28
CELL = 32


def build_scene() -> Image.Image:
    """Compose a showcase map: a walled keep, a river with a bridge, forest
    clusters, road, fountains, statues, portal, lava and treasure."""
    tiles = make_tile_composites()
    grass = [load("grass0.png"), load("grass1.png"), load("grass2.png")]
    scene = Image.new("RGBA", (GRID_W * CELL, GRID_H * CELL), (0, 0, 0, 255))

    def put_tile(tid: str, x: int, y: int) -> None:
        img = tiles[tid][0]
        scene.paste(img, (x * CELL, y * CELL))

    def put_sprite(name: str, x: int, y: int) -> None:
        img = load(name)
        scene.alpha_composite(img, (x * CELL, y * CELL))

    # 1. Grass base with subtle variation.
    for y in range(GRID_H):
        for x in range(GRID_W):
            variant = 0
            if (x * 7 + y * 13) % 11 == 0:
                variant = 1
            elif (x * 5 + y * 3) % 17 == 0:
                variant = 2
            scene.paste(grass[variant], (x * CELL, y * CELL))

    # 2. Flower / tall-grass patches.
    for (px, py) in [(2, 2), (3, 2), (2, 3), (35, 20), (36, 20), (35, 21), (36, 21), (37, 21),
                     (14, 23), (15, 23), (14, 24), (15, 24), (16, 24), (33, 4), (34, 4), (33, 5)]:
        img = load("grass_flowers_blue1.png" if (px + py) % 2 else "grass_flowers_yellow1.png")
        scene.paste(img, (px * CELL, py * CELL))

    # 3. River (vertical), shallow banks, bridge across it.
    river_x0, river_x1 = 27, 30
    for y in range(GRID_H):
        for x in range(river_x0, river_x1 + 1):
            put_tile("water", x, y)
        put_tile("water", river_x0 - 1, y) if y % 2 == 0 else scene.paste(load("shallow_water.png"), ((river_x0 - 1) * CELL, y * CELL))
        scene.paste(load("shallow_water.png"), ((river_x1 + 1) * CELL, y * CELL))
    for x in range(river_x0 - 1, river_x1 + 2):
        put_tile("bridge", x, 13)
        put_tile("bridge", x, 14)

    # 4. Road: from keep door to the bridge, and on across the river.
    for x in range(13, river_x0):
        put_tile("road", x, 13)
        put_tile("road", x, 14)
    for x in range(river_x1 + 2, 37):
        put_tile("road", x, 13)
        put_tile("road", x, 14)
    # vertical road stub to the lower meadow
    for y in range(15, 22):
        put_tile("road", 9, y)

    # 5. Walled keep: 11 x 9 walls with a cobble courtyard and a door.
    kx0, ky0, kx1, ky1 = 4, 3, 14, 11
    for y in range(ky0, ky1 + 1):
        for x in range(kx0, kx1 + 1):
            if x in (kx0, kx1) or y in (ky0, ky1):
                wall = "brick_brown-vines1.png" if (x + y) % 5 == 0 else "brick_brown0.png"
                img = load(wall)
                scene.paste(img, (x * CELL, y * CELL))
            else:
                put_tile("floor", x, y)
    # door in the bottom wall, road aligned to it
    put_sprite("closed_door.png", 9, ky1)
    for x in range(9, 13):
        put_tile("road", x, ky1 + 1)
    put_tile("road", 9, ky1 + 1)
    # corner towers: dark stone blocks
    for (tx, ty) in [(kx0 - 1, ky0 - 1), (kx1, ky0 - 1), (kx0 - 1, ky1), (kx1, ky1)]:
        img = load("stone2_dark0.png")
        scene.paste(img, (tx * CELL, ty * CELL))

    # 6. Courtyard decor: fountain, golden statue, altar, treasure.
    put_sprite("sparkling_fountain.png", 7, 5)
    put_sprite("golden_statue_1.png", 12, 5)
    put_sprite("altar_base.png", 12, 8)
    put_sprite("item__gold__01.png", 6, 8)
    put_sprite("book_blue.png", 7, 8)
    put_sprite("long_sword1.png", 6, 6)
    put_sprite("buckler_round.png", 12, 9)

    # 7. Outside: portal glade to the right, statues at the bridge, forest.
    put_sprite("portal.png", 22, 8)
    put_sprite("statue_dragon.png", 25, 11)
    put_sprite("statue_angel.png", 25, 16)
    put_sprite("blue_fountain.png", 34, 17)
    put_sprite("item__potion__purple_red.png", 21, 11)
    put_sprite("apple.png", 20, 9)

    # 8. Lava pool and slime patch in the lower right / left.
    for (x, y) in [(33, 5), (34, 5), (35, 5), (33, 6), (34, 6), (35, 6)]:
        put_tile("fire", x, y)
    for dx in (0, 1):
        put_sprite("lava.png", 35 + dx, 6)
    for (x, y) in [(3, 20), (4, 20), (3, 21), (4, 21), (5, 21), (4, 22)]:
        put_tile("blob", x, y)
    put_sprite("slime0.png", 3, 20)

    # 9. Forest clusters.
    tree_a, tree_b, tree_c, tree_d = (load(n) for n in ("tree1_yellow.png", "tree2_yellow.png", "tree1_red.png", "tree2_red.png"))
    forest_cells = []
    # top-left grove
    for y in range(0, 4):
        for x in range(0, 3):
            if (x, y) != (0, 0):
                forest_cells.append((x, y))
    # top-right grove
    for y in range(0, 5):
        for x in range(36, 40):
            if (x + y) % 5 != 0:
                forest_cells.append((x, y))
    # bottom-right grove
    for y in range(21, 28):
        for x in range(29, 40):
            if (x * 3 + y) % 7 not in (0, 1) and not (x == 35 and y == 24):
                forest_cells.append((x, y))
    # lower-left grove
    for y in range(23, 28):
        for x in range(0, 6):
            if (x + y) % 3 != 0:
                forest_cells.append((x, y))
    for i, (x, y) in enumerate(forest_cells):
        if i % 4 == 0:
            scene.alpha_composite(tree_c, (x * CELL, y * CELL))
        elif i % 4 == 1:
            scene.alpha_composite(tree_d, (x * CELL, y * CELL))
        elif i % 4 == 2:
            scene.alpha_composite(tree_a, (x * CELL, y * CELL))
        else:
            scene.alpha_composite(tree_b, (x * CELL, y * CELL))

    # 10. Rocks and bushes.
    for (x, y) in [(16, 5), (17, 6), (16, 7), (20, 18), (21, 18), (20, 19)]:
        put_sprite("rock.png", x, y)
    for (x, y) in [(19, 12), (32, 18), (33, 18), (11, 20), (12, 20)]:
        put_sprite("bush2.png" if (x + y) % 2 else "bush3.png", x, y)

    return scene


def main() -> None:
    if OUT.exists():
        for p in sorted(OUT.rglob("*"), reverse=True):
            if p.is_file():
                p.unlink()
            elif p.is_dir():
                p.rmdir()
    OUT.mkdir(parents=True, exist_ok=True)

    manifest = {
        "generatedBy": "scripts/export-hd-landing-assets.py",
        "source": "Dungeon Crawl Stone Soup tiles (github.com/crawl/tiles, CC0 1.0)",
        "license": "CC0 1.0 Universal",
        "sections": {"tiles": [], "variants": [], "objects": [], "items": [], "patterns": [], "scenes": []},
    }

    # Terrain tiles.
    composites = make_tile_composites()
    for tid, (filled, ink) in composites.items():
        item = {"id": tid, "name": TERRAIN_NAMES[tid], "files": {}, "ink": {}}
        for size in (32, 64, 128, 256):
            rel = f"tiles/topdown/{tid}-{size}.png"
            save(upscale(filled, size), rel)
            item["files"][str(size)] = rel
            if ink is not None:
                rel_ink = f"tiles/ink/{tid}-{size}.png"
                save(upscale(ink, size), rel_ink)
                item["ink"][str(size)] = rel_ink
        manifest["sections"]["tiles"].append(item)

    for slug, src, label in VARIANTS:
        rel = f"variants/{slug}-128.png"
        save(upscale(load(src), 128), rel)
        manifest["sections"]["variants"].append({"id": slug, "name": label, "file": rel})

    for slug, src, label in OBJECTS:
        rel = f"objects/{slug}-128.png"
        save(upscale(load(src), 128), rel)
        manifest["sections"]["objects"].append({"id": slug, "name": label, "file": rel})

    for slug, src, label in ITEMS:
        item = {"id": slug, "name": label, "files": {}}
        for size in (64, 128):
            rel = f"items/{slug}-{size}.png"
            save(upscale(load(src), size), rel)
            item["files"][str(size)] = rel
        manifest["sections"]["items"].append(item)

    for slug, src, label in PATTERNS:
        tile = load(src)
        pat = Image.new("RGBA", (256, 256))
        for y in range(8):
            for x in range(8):
                pat.paste(tile, (x * 32, y * 32))
        rel = f"patterns/{slug}-256.png"
        save(pat, rel)
        manifest["sections"]["patterns"].append({"id": slug, "name": label, "file": rel})

    scene = build_scene()
    rel = "scenes/scene-hd-1280.png"
    save(scene, rel)
    manifest["sections"]["scenes"].append(
        {"id": "scene-hd", "name": "HD-сцена 1280×896", "file": rel, "width": scene.width, "height": scene.height}
    )

    license_text = (
        "HD landing tiles: Dungeon Crawl Stone Soup tileset\n"
        "Source: https://github.com/crawl/tiles (releases/Nov-2015)\n"
        "License: CC0 1.0 Universal (public domain dedication)\n"
        "https://creativecommons.org/publicdomain/zero/1.0/\n\n"
        "Only tiles released into CC0 by their artists are included.\n"
    )
    (OUT / "LICENSE_CC0.txt").write_text(license_text, encoding="utf-8")
    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    counts = {k: len(v) for k, v in manifest["sections"].items()}
    print("hd landing assets written to", OUT)
    print("sections:", counts)


if __name__ == "__main__":
    main()
