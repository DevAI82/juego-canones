"""A puzzle board's map (game/js/puzzleBoards.js): level 1's muddy track
through a meadow, on a board of 800 x 500 -- each board its own season, so
that they can be told apart at a glance.

  node tools/blender/maps/dump_board.mjs <key> <board.json>
  python tools/blender/maps/puzzle_layout.py <board.json> <out_dir>
  blender -b --factory-startup -P tools/blender/maps/build_map.py -- <out_dir> <key> render 96 2
  python tools/blender/maps/pack_map.py <out_dir> game/assets <key>

Writes ground_color.png and ground_height.png (2 px to the world px) and
layout.json for build_map.py. Nothing solid stands on a build slot, on a
road or where a wall can be built across one, and the base -- where every
road ends -- is a paved round.
"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from paintkit import Canvas, smooth, mix, dist_to, nearest, scatter, along

ROAD_HALF = 33
# A season a board: what the meadow's colours are multiplied by, and how
# much of each thing grows there.
SEASONS = [
    {"name": "spring", "tint": (1.0, 1.0, 1.0), "trees": 1.0, "flowers": 1.0, "pine": 0.25},
    {"name": "summer", "tint": (1.22, 1.08, 0.72), "trees": 0.7, "flowers": 0.3, "pine": 0.1},
    {"name": "autumn", "tint": (1.3, 0.92, 0.62), "trees": 1.1, "flowers": 0.0, "pine": 0.2},
    {"name": "north", "tint": (0.8, 0.96, 1.02), "trees": 1.3, "flowers": 0.2, "pine": 0.85},
    {"name": "moor", "tint": (0.98, 0.9, 0.86), "trees": 0.5, "flowers": 0.6, "pine": 0.4},
]

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
board = json.loads(src.read_text())
W, H = board["width"], board["height"]
season = SEASONS[board["index"] % len(SEASONS)]
c = Canvas(W, H, seed=31 + board["index"] * 7, scale=2)
rng = c.rng
roads = board["paths"]
slots = [(s["x"], s["y"]) for s in board["slots"]]
# Where nothing may stand besides: the wall spots' blocks and the base.
keep = [(w["x"], w["y"]) for w in board["walls"]]
base = (board["base"]["x"], board["base"]["y"])


def road_d(x, y):
    return dist_to(roads, x, y)


def clear(x, y, of_slots, of_road):
    return (nearest(slots, x, y) > of_slots and road_d(x, y) > of_road and (not keep or nearest(keep, x, y) > 34)
            and nearest([base], x, y) > 58)


def edge_pull(x, y):
    """0 in the middle of the board, 1 at its edges: where the trees gather."""
    return max(0.0, 1 - min(x, y, W - x, H - y) / 110)


# -------------------------------------------------------------- the layout

sandbags, hedgehogs = [], []
for track in roads:
    for side in (1, -1):
        run, gap = 0, 0
        for (x, y, turn) in along(track, 8.6, side * (ROAD_HALF + 7)):
            if gap > 0:
                gap -= 1
                continue
            if not (6 < x < W - 6 and 6 < y < H - 6) or not clear(x, y, 37, ROAD_HALF + 3):
                run = 0
                continue
            sandbags.append({"x": round(x, 1), "y": round(y, 1), "turn": round(turn, 1), "layers": 2 if run % 9 else 3})
            run += 1
            if run > rng.randrange(7, 16):
                run, gap = 0, rng.randrange(5, 14)
        for (x, y, turn) in along(track, 46, side * (ROAD_HALF + 27), start=rng.uniform(0, 30)):
            if not (12 < x < W - 12 and 12 < y < H - 12) or not clear(x, y, 36, ROAD_HALF + 18):
                continue
            if rng.random() < 0.35:
                hedgehogs.append({"x": round(x, 1), "y": round(y, 1), "turn": round(rng.uniform(0, 90), 1)})

trees = [{"x": round(x, 1), "y": round(y, 1), "r": round(rng.uniform(10, 16), 1), "h": round(rng.uniform(22, 34), 1),
          "kind": "pine" if rng.random() < season["pine"] else "oak", "tint": round(rng.uniform(0.8, 1.15), 2)}
         for x, y in scatter(rng, round(30 * season["trees"]), lambda x, y, f: clear(x, y, 47, ROAD_HALF + 28) and nearest(f, x, y) > 26
                             and rng.random() < 0.2 + 0.8 * edge_pull(x, y), W, H, margin=8)]
tree_at = [(t["x"], t["y"]) for t in trees]
bushes = [{"x": round(x, 1), "y": round(y, 1), "r": round(rng.uniform(3.5, 7), 1)}
          for x, y in scatter(rng, 60, lambda x, y, f: clear(x, y, 34, ROAD_HALF + 14) and nearest(f, x, y) > 9, W, H, margin=6)]
rocks = [{"x": round(x, 1), "y": round(y, 1), "r": round(rng.uniform(3, 8.5), 1)}
         for x, y in scatter(rng, 24, lambda x, y, f: clear(x, y, 35, ROAD_HALF + 12) and nearest(f, x, y) > 14, W, H, margin=6)]
crates = [{"x": round(x, 1), "y": round(y, 1), "turn": round(rng.uniform(0, 90), 1), "n": rng.randrange(2, 5)}
          for x, y in scatter(rng, 4, lambda x, y, f: clear(x, y, 40, ROAD_HALF + 16) and road_d(x, y) < ROAD_HALF + 60 and nearest(f, x, y) > 90, W, H, margin=20)]
wrecks = [{"x": round(x, 1), "y": round(y, 1), "turn": round(rng.uniform(0, 360), 1), "kind": rng.choice(["car", "truck"])}
          for x, y in scatter(rng, 2, lambda x, y, f: clear(x, y, 44, ROAD_HALF + 18) and road_d(x, y) < ROAD_HALF + 50 and nearest(f, x, y) > 200, W, H, margin=30)]
craters = [{"x": round(x, 1), "y": round(y, 1), "r": rng.choice([6, 7, 9, 11, 14])}
           for x, y in scatter(rng, 12, lambda x, y, f: road_d(x, y) > ROAD_HALF + 20 and nearest([base], x, y) > 60 and nearest(f, x, y) > 60, W, H, margin=20)]
# The base's flag, beside its paved round, where no road comes in.
flag = None
for k in range(24):
    fx, fy = base[0] + 44 * np.cos(k * 0.26 + 0.6), base[1] + 44 * np.sin(k * 0.26 + 0.6)
    if 14 < fx < W - 14 and 30 < fy < H - 8 and road_d(fx, fy) > ROAD_HALF + 10 and nearest(slots, fx, fy) > 40:
        flag = {"x": round(float(fx), 1), "y": round(float(fy), 1)}
        break

layout = {"width": W, "height": H, "sandbags": sandbags, "hedgehogs": hedgehogs, "trees": trees, "bushes": bushes, "rocks": rocks,
          "crates": crates, "wrecks": wrecks, "flags": [flag] if flag else []}
(out / "layout.json").write_text(json.dumps(layout))
print(season["name"] + ": " + ", ".join(f"{len(v)} {k}" for k, v in layout.items() if isinstance(v, list)))

# -------------------------------------------------------------- the ground

n1, n2, n3, n4 = c.fbm(360, 5, 1), c.fbm(110, 4, 2), c.fbm(24, 3, 3), c.fbm(55, 4, 4)
d_road, a_road = c.polyline_field(roads)

# The meadow: several greens, dry and dark patches, and flowers.
color = mix(c.flat((0.14, 0.24, 0.07)), (0.25, 0.34, 0.11), n2)
color = mix(color, (0.09, 0.17, 0.05), smooth(0.55, 0.75, n4) * 0.65)
color = mix(color, (0.36, 0.36, 0.15), smooth(0.58, 0.82, c.fbm(170, 4, 5)) * 0.6)
color = mix(color, (0.19, 0.3, 0.09), smooth(0.4, 0.6, n3) * 0.5)
blades = c.fbm(5, 2, 9)      # the grass's fine texture
color = mix(color, (0.3, 0.4, 0.14), blades * 0.18)
color = np.clip(color * np.array(season["tint"], dtype=np.float32), 0, 1)
for hue, cut in (((0.85, 0.75, 0.2), 0.9972), ((0.85, 0.85, 0.8), 0.9984), ((0.6, 0.25, 0.5), 0.9992)):
    flowers = c.blur(((c.speck > cut) & (n2 > 0.42)).astype(np.float32), 0.45) * 2.4
    color = mix(color, hue, np.clip(flowers, 0, 1) * 0.9 * season["flowers"])
# Bare earth showing through.
bare = smooth(0.66, 0.8, c.fbm(75, 4, 6)) * 0.75
color = mix(color, (0.36, 0.28, 0.18), bare)
height = (n2 - 0.5) * 3 + (n3 - 0.5) * 1.8 + (n4 - 0.5) * 2 + blades * 0.5

# A patch of trodden ground at each build slot: where an emplacement would go.
pads = np.zeros_like(n1)
for sx, sy in slots:
    sl, wx, wy = c.window(sx, sy, 34)
    pads[sl] = np.maximum(pads[sl], smooth(30, 20, np.hypot(wx - sx, wy - sy)))
color = mix(color, (0.33, 0.29, 0.18), pads * (0.25 + 0.3 * n3))

for k in craters:
    c.crater(color, height, k["x"], k["y"], k["r"])

# The track: churned mud with wheel ruts and standing water, its edges
# trampled into the grass.
edge = d_road + (n3 - 0.5) * 12 + (n4 - 0.5) * 8
verge = smooth(ROAD_HALF + 26, ROAD_HALF + 2, edge)
color = mix(color, (0.3, 0.25, 0.15), verge * 0.8)
mud = smooth(ROAD_HALF + 2, ROAD_HALF - 5, edge)
mud_color = mix(c.flat((0.19, 0.14, 0.09)), (0.3, 0.23, 0.15), n3)
mud_color = mix(mud_color, (0.13, 0.1, 0.07), smooth(0.5, 0.72, n4) * 0.7)
ruts = np.maximum.reduce([smooth(2.6, 1.0, np.abs(d_road - r + (n3 - 0.5) * 3)) for r in (7.5, 13, 21, 26.5)])
mud_color = mix(mud_color, (0.08, 0.06, 0.04), ruts * 0.75)
tread = (np.mod(a_road + d_road * 0.5, 3.2) < 1.3).astype(np.float32)
mud_color = mix(mud_color, (0.24, 0.18, 0.12), ruts * tread * 0.5)
puddle = smooth(0.7, 0.76, c.fbm(42, 3, 8)) * smooth(ROAD_HALF - 6, ROAD_HALF - 14, d_road)
mud_color = mix(mud_color, (0.1, 0.12, 0.13), puddle * 0.9)
color = color + (mud_color - color) * mud[..., None]
height += -mud * 1.6 - ruts * mud * 1.8 - puddle * 0.6
# Earth thrown up where the sandbags stand.
bank = smooth(8, 3, np.abs(d_road - (ROAD_HALF + 7))) * (1 - mud)
color = mix(color, (0.34, 0.27, 0.17), bank * 0.6)

# The base: a paved round with a painted ring, where every road ends.
sl, wx, wy = c.window(base[0], base[1], 60)
d_base = np.hypot(wx - base[0], wy - base[1])
slab = smooth(46, 42, d_base)
paving = mix(c.flat((0.42, 0.42, 0.4))[sl], (0.5, 0.5, 0.47), n3[sl])
joints = ((np.mod(wx, 14) < 0.9) | (np.mod(wy, 14) < 0.9)).astype(np.float32)
paving = mix(paving, (0.26, 0.26, 0.25), joints * 0.7)
ring = smooth(2.6, 1.4, np.abs(d_base - 34))
paving = mix(paving, (0.86, 0.72, 0.16), ring * 0.9)
color[sl] = color[sl] + (paving - color[sl]) * slab[..., None]
height[sl] = height[sl] * (1 - slab) + 1.2 * slab

color *= (0.86 + 0.28 * c.grain)[..., None]
c.save(color, height, out)
print("ground painted")
