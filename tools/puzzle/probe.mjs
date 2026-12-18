// What one tower does from each slot of a board against a stream of one
// kind of unit: how many it kills before the first gets through. For
// getting the feel of a board while designing its puzzles.
//   node tools/puzzle/probe.mjs game <board> [gap] [path]
import path from "node:path";
import { pathToFileURL } from "node:url";

const gameDir = path.resolve(process.argv[2] || "game");
const load = (file) => import(pathToFileURL(path.join(gameDir, "js", file)).href);
const { createPuzzleRun, stepPuzzle, TOWER_ORDER, UNIT_ORDER } = await load("puzzle.js");
const { levelData } = await load("levels.js");

const boardKey = process.argv[3] || "puzzle1";
const gap = Number(process.argv[4] || 1);
const road = Number(process.argv[5] || 0);
const board = levelData(boardKey);
console.log(`${boardKey}: de cada tipo, cuántas unidades seguidas (una cada ${gap} s, camino ${road}) mata una torre sola antes de que pase la primera`);
console.log("hueco  " + TOWER_ORDER.map((t) => t.padEnd(22)).join(""));
console.log("       " + TOWER_ORDER.map(() => UNIT_ORDER.map((u) => u.slice(0, 3)).join(" ").padEnd(22)).join(""));
for (let slot = 0; slot < board.buildSlots.length; slot++) {
  let line = String(slot).padEnd(7);
  for (const type of TOWER_ORDER) {
    const cells = [];
    for (const unit of UNIT_ORDER) {
      const puzzle = { id: "probe", kind: "defense", board: boardKey, wave: [{ type: unit, count: 30, gap, path: road }], pieces: {} };
      const state = createPuzzleRun(puzzle, { towers: [], walls: [] });
      state.towers = createPuzzleRun({ ...puzzle, preset: { towers: [{ type, slot }], walls: [] } }, { towers: [], walls: [] }).towers;
      while (!state.puzzle.outcome) stepPuzzle(state);
      cells.push(String(state.towers.length ? state.puzzle.killed : `x${state.puzzle.killed}`).padStart(3));
    }
    line += cells.join(" ").padEnd(22);
  }
  console.log(line);
}
