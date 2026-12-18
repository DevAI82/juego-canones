"""Draws the puzzles' boards from draw_boards.mjs's JSON, one PNG each.

  python tools/puzzle/draw_boards.py <boards.json> <out_dir>
"""
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw

boards = json.loads(Path(sys.argv[1]).read_text())
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
S = 2
for key, b in boards.items():
    img = Image.new("RGB", (b["worldWidth"] * S, b["worldHeight"] * S), (58, 84, 48))
    d = ImageDraw.Draw(img, "RGBA")
    for path in b["paths"]:
        pts = [(p["x"] * S, p["y"] * S) for p in path]
        d.line(pts, fill=(120, 100, 70, 255), width=66 * S, joint="curve")
    for path in b["paths"]:
        pts = [(p["x"] * S, p["y"] * S) for p in path]
        d.line(pts, fill=(200, 60, 60, 255), width=2)
    for i, spot in enumerate(b["wallSpots"]):
        for c in spot:
            d.rectangle([(c["x"] - 16) * S, (c["y"] - 16) * S, (c["x"] + 16) * S, (c["y"] + 16) * S], outline=(255, 255, 255, 255), fill=(180, 180, 180, 120))
        d.text((spot[0]["x"] * S - 8, spot[0]["y"] * S - 40 * S), f"W{i}", fill=(255, 255, 255, 255))
    for i, s in enumerate(b["buildSlots"]):
        x, y = s["x"] * S, s["y"] * S
        d.ellipse([x - 140 * S, y - 140 * S, x + 140 * S, y + 140 * S], outline=(95, 216, 230, 110))
        d.ellipse([x - 18 * S, y - 18 * S, x + 18 * S, y + 18 * S], fill=(95, 216, 230, 255))
        d.text((x - 6, y - 8), str(i), fill=(0, 0, 0, 255))
    base = b["soldierExit"]
    d.rectangle([(base["x"] - 14) * S, (base["y"] - 14) * S, (base["x"] + 14) * S, (base["y"] + 14) * S], fill=(240, 200, 40, 255))
    img.save(out / f"{key}.png")
print("drawn:", ", ".join(boards))
