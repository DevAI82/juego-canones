// Writes what a puzzle board's picture has to respect -- its roads, its
// build slots, its wall spots and its base -- as JSON for the scripts that
// build it (puzzle_layout.py, then build_map.py).
//   node tools/blender/maps/dump_board.mjs <board key> <out.json>
import { writeFileSync } from "node:fs";
import { PUZZLE_BOARDS } from "../../../game/js/puzzleBoards.js";

const key = process.argv[2];
const board = PUZZLE_BOARDS[key];
if (!board) throw new Error(`no board "${key}": ${Object.keys(PUZZLE_BOARDS).join(", ")}`);
const out = {
  board: key,
  index: Object.keys(PUZZLE_BOARDS).indexOf(key),
  width: board.worldWidth,
  height: board.worldHeight,
  paths: board.paths,
  slots: board.buildSlots,
  walls: board.wallSpots.flat(),
  base: board.soldierExit,
};
writeFileSync(process.argv[3], JSON.stringify(out));
console.log(`${key}: ${out.paths.length} roads, ${out.slots.length} slots, ${board.wallSpots.length} wall spots`);
