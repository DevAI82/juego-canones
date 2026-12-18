// Looks for attack puzzles worth keeping: makes many at random on a board
// (a defence, and a small army to choose from), solves each (solve.mjs) and
// prints those with few answers whose cheapest stands the margin. What it
// prints is raw material: a person picks, names and orders them.
//   node tools/puzzle/search.mjs game <board> <how many> [seed] [towers]
// The armies are kept small (six units and a wait at most) so that every
// order of every army can be tried in a second or two.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { solve, describe, MARGIN } from "./solve.mjs";

const gameDir = path.resolve(process.argv[2] || "game");
const load = (file) => import(pathToFileURL(path.join(gameDir, "js", file)).href);
const { runPuzzle } = await load("puzzle.js");
const { levelData } = await load("levels.js");

const boardKey = process.argv[3] || "puzzle1";
const many = Number(process.argv[4] || 50);
let seed = Number(process.argv[5] || 1);
const towersAsked = Number(process.argv[6] || 0);
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = (list) => list[Math.floor(rand() * list.length)];
const upTo = (a, b) => a + Math.floor(rand() * (b - a + 1));
const board = levelData(boardKey);

function someTowers(n, types) {
  const slots = board.buildSlots.map((_, i) => i).sort(() => rand() - 0.5).slice(0, n);
  return slots.sort((a, b) => a - b).map((slot) => ({ type: pick(types), slot }));
}

function randomAttack(i) {
  const units = {};
  let room = 6;
  const offer = { soldier: 3, motorcycle: 3, buggy: 2, tank: 2, rocket: 2 };
  for (const type of Object.keys(offer).sort(() => rand() - 0.5)) {
    if (room <= 0 || rand() < 0.4) continue;
    units[type] = Math.min(room, upTo(1, offer[type]));
    room -= units[type];
  }
  if (Object.keys(units).length < 2) units.soldier = 2;
  const walls = board.wallSpots.length && rand() < 0.2 ? [upTo(0, board.wallSpots.length - 1)] : [];
  return {
    id: `s${i}`,
    kind: "attack",
    board: boardKey,
    defence: { towers: someTowers(towersAsked || upTo(1, 3), ["basic", "basic", "double", "laser"]), walls },
    budget: 999,
    units,
    need: upTo(1, 3),
    waits: upTo(0, 1),
  };
}

for (let i = 0; i < many; i++) {
  const puzzle = randomAttack(i);
  const { count, winners } = solve(puzzle);
  if (!winners.length || winners.length > count * 0.12 || count < 20) continue;
  const best = winners.filter((w) => w.cost === winners[0].cost);
  const sound = best.filter((w) => runPuzzle(puzzle, w.plan, { unitHp: 1 - MARGIN }).won);
  if (!sound.length) continue;
  const costs = [...new Set(winners.map((w) => w.cost))].slice(0, 5).join("/");
  console.log(`${String(winners.length).padStart(4)}/${String(count).padEnd(6)} más baratas ${best.length} (firmes ${sound.length})  costes ${costs}`);
  console.log(`      ${JSON.stringify({ defence: puzzle.defence, units: puzzle.units, need: puzzle.need, waits: puzzle.waits })}`);
  console.log(`      -> ${describe(puzzle, sound[0].plan)}`);
}
