"""Tiles screenshots into contact sheets for quick review.

    uv run --no-project --with pillow python scripts/qa/contact-sheet.py <dir> [per-sheet=6] [width=480]

Writes <dir>/sheet-1.png, sheet-2.png... from the viewport shots (not the
*-full.png ones), each labelled with its file name.
"""

import sys
from pathlib import Path

from PIL import Image, ImageDraw

folder = Path(sys.argv[1])
per = int(sys.argv[2]) if len(sys.argv) > 2 else 6
width = int(sys.argv[3]) if len(sys.argv) > 3 else 480
shots = sorted(p for p in folder.glob("*.png") if not p.name.endswith("-full.png") and not p.name.startswith("sheet-"))
cols = 3
for n, start in enumerate(range(0, len(shots), per), start=1):
	tiles = []
	for path in shots[start : start + per]:
		image = Image.open(path).convert("RGB")
		height = round(image.height * width / image.width)
		tile = Image.new("RGB", (width, height + 22), "white")
		tile.paste(image.resize((width, height)), (0, 22))
		ImageDraw.Draw(tile).text((4, 4), path.stem, fill="black")
		tiles.append(tile)
	rows = -(-len(tiles) // cols)
	cell_h = max(t.height for t in tiles)
	sheet = Image.new("RGB", (cols * (width + 8), rows * (cell_h + 8)), "#888")
	for i, tile in enumerate(tiles):
		sheet.paste(tile, ((i % cols) * (width + 8), (i // cols) * (cell_h + 8)))
	sheet.save(folder / f"sheet-{n}.png")
	print(folder / f"sheet-{n}.png")
