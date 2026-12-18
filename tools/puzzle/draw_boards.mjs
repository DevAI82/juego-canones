// Writes the puzzles' boards as JSON for draw_boards.py, which draws each
// as a plain picture to design puzzles on: roads, slots and wall spots by
// their numbers, and a basic tower's reach from each slot.
//   node tools/puzzle/draw_boards.mjs <out.json>
import { writeFileSync } from "node:fs";
import { PUZZLE_BOARDS } from "../../game/js/puzzleBoards.js";

writeFileSync(process.argv[2], JSON.stringify(PUZZLE_BOARDS));
console.log(Object.keys(PUZZLE_BOARDS).join(", "));
