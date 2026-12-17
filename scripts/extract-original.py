#!/usr/bin/env python3
"""Extract original ZX Spectrum screens and tile sheets from Lords of Chaos snapshots.

Inputs:  reference/original/snapshots/*.z80 (128K v2 and 48K v1, RLE-compressed pages)
Outputs: reference/original/screens/*.png (256x192 native screens)
         reference/original/tiles/*.png (8x8 tile sheets found in RAM)

The Z80 snapshots use the standard Z80 v2 block format; pages shorter than
0xFFFF bytes are RLE-compressed with tokens `ED ED <count> <value>`.
"""
from pathlib import Path
import sys

try:
    from PIL import Image, ImageDraw
except ImportError:  # pragma: no cover
    sys.exit("Pillow is required: pip install pillow")

ROOT = Path(__file__).resolve().parent.parent
SNAP_DIR = ROOT / "reference" / "original" / "snapshots"
SCREEN_DIR = ROOT / "reference" / "original" / "screens"
TILE_DIR = ROOT / "reference" / "original" / "tiles"

PALETTE = [
    (0, 0, 0), (0, 0, 205), (205, 0, 0), (205, 0, 205),
    (0, 205, 0), (0, 205, 205), (205, 205, 0), (205, 205, 205),
]


def decode_rle(raw: bytes) -> bytes:
    out = bytearray()
    i = 0
    n = len(raw)
    while i < n:
        if raw[i] == 0xED and i + 1 < n and raw[i + 1] == 0xED:
            if i + 3 >= n:
                break
            count = raw[i + 2]
            value = raw[i + 3]
            out.extend([value] * count)
            i += 4
        else:
            out.append(raw[i])
            i += 1
    return bytes(out)


def parse_z80(path: Path) -> dict:
    """Return {'kind': 'v1'|'v2', 'pages': {page_no: 16K bytes}}."""
    data = path.read_bytes()
    pc = data[6] | (data[7] << 8)
    if pc != 0:
        # 48K snapshot: 30-byte header + RLE stream of 0x4000..0xFFFF.
        mem = decode_rle(data[30:])[:0xC000]
        if len(mem) < 0xC000:
            mem = mem + bytes(0xC000 - len(mem))
        return {"kind": "v1", "pages": {0x48: mem}}
    ext = data[30] | (data[31] << 8)
    off = 32 + ext
    pages: dict[int, bytes] = {}
    while off + 3 <= len(data):
        length = data[off] | (data[off + 1] << 8)
        off += 2
        if length == 0xFFFF:
            length = 0x4000
        page = data[off]
        off += 1
        raw = data[off:off + length]
        off += length
        decoded = decode_rle(raw)
        pages[page] = decoded[:0x4000].ljust(0x4000, b"\x00")
    return {"kind": "v2", "pages": pages}


def render_screen(screen: bytes) -> Image.Image:
    """Render a 6912-byte ZX Spectrum screen (bitmap + attributes)."""
    img = Image.new("RGB", (256, 192), (0, 0, 0))
    px = img.load()
    for y in range(192):
        row_base = ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2)
        attr_base = 0x1800 + (y // 8) * 32
        for xb in range(32):
            bits = screen[row_base + xb] if row_base + xb < len(screen) else 0
            attr = screen[attr_base + xb] if attr_base + xb < len(screen) else 0
            ink = attr & 7
            paper = (attr >> 3) & 7
            bright = (attr >> 6) & 1
            for bit in range(8):
                color = ink if (bits >> (7 - bit)) & 1 else paper
                r, g, b = PALETTE[color]
                if bright:
                    r, g, b = min(255, r + 0x33), min(255, g + 0x33), min(255, b + 0x33)
                px[xb * 8 + bit, y] = (r, g, b)
    return img


def tiles_sheet(data: bytes, base: int, count: int, cols: int = 16, scale: int = 4) -> Image.Image:
    gap = 2
    cell = 8 * scale
    rows = (count + cols - 1) // cols
    img = Image.new("RGB", (cols * (cell + gap) + gap, rows * (cell + gap) + gap), (52, 52, 44))
    draw = ImageDraw.Draw(img)
    for t in range(count):
        gx = (t % cols) * (cell + gap) + gap
        gy = (t // cols) * (cell + gap) + gap
        off = base + t * 8
        for y in range(8):
            byte = data[off + y] if off + y < len(data) else 0
            for bit in range(8):
                if (byte >> (7 - bit)) & 1:
                    draw.rectangle(
                        [gx + bit * scale, gy + y * scale, gx + bit * scale + scale - 1, gy + y * scale + scale - 1],
                        fill=(255, 255, 255),
                    )
    return img


def main() -> None:
    SCREEN_DIR.mkdir(parents=True, exist_ok=True)
    TILE_DIR.mkdir(parents=True, exist_ok=True)

    for path in sorted(SNAP_DIR.glob("*.z80")):
        snap = parse_z80(path)
        if snap["kind"] == "v2":
            pages = snap["pages"]
            # Bank 5 (page 8 in Z80 v2 numbering) is the displayed screen.
            screen = pages.get(8, b"")[:6912]
            out = SCREEN_DIR / f"{path.stem}.png"
            render_screen(screen).save(out)
            print(f"screen  {path.name} -> {out.relative_to(ROOT)}")

            if path.stem.startswith("lords_of_chaos"):
                # Terrain/symbol tile bitmaps: 0x4E 8x8 tiles at 0xC000+0x23A7.
                terrain = tiles_sheet(pages.get(3, b""), 0x23A7, 0x4E)
                terrain.save(TILE_DIR / "terrain_tiles_8x8.png")
                # Symbol/object/wizard/creature tile bitmaps: 94 tiles at 0x8000+0x1510.
                misc = tiles_sheet(pages.get(5, b""), 0x1510, 0x2F0 // 8)
                misc.save(TILE_DIR / "symbol_tiles_8x8.png")
                print("tiles   terrain_tiles_8x8.png, symbol_tiles_8x8.png")
        else:
            mem = snap["pages"][0x48]
            out = SCREEN_DIR / f"{path.stem}.png"
            render_screen(mem[:6912]).save(out)
            print(f"screen  {path.name} -> {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
