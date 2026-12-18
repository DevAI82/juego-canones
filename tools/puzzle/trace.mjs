// Tries one answer to a puzzle and tells what happened, moment by moment:
// who came in, who was killed and where, which towers fell, who got home.
//   node tools/puzzle/trace.mjs game <puzzle id or draft.mjs:id> [plan as JSON]
// Without a plan, the puzzle's own solution.
import path from "node:path";
import { pathToFileURL } from "node:url";

const gameDir = path.resolve(process.argv[2] || "game");
const load = (file) => import(pathToFileURL(path.join(gameDir, "js", file)).href);
const { createPuzzleRun, stepPuzzle } = await load("puzzle.js");

const [source, id] = process.argv[3].includes(":") ? process.argv[3].split(/:(?=[^:\\/]*$)/) : [null, process.argv[3]];
const puzzles = source ? (await import(pathToFileURL(path.resolve(source)).href)).default : (await load("puzzles.js")).PUZZLES;
const puzzle = puzzles.find((p) => p.id === id);
const plan = process.argv[4] ? JSON.parse(process.argv[4]) : puzzle.solution;
const state = createPuzzleRun(puzzle, plan);
const say = (text) => console.log(`${state.puzzle.clock.toFixed(1).padStart(6)} s  ${text}`);
const at = (o) => `(${Math.round(o.x)}, ${Math.round(o.y)})`;
let units = new Map();
let towers = new Map(state.towers.map((t) => [t.id, t]));
let reached = 0;
while (!state.puzzle.outcome) {
  stepPuzzle(state);
  const now = new Map(state.enemies.map((e) => [e.id, e]));
  for (const [uid, e] of now) if (!units.has(uid)) say(`entra ${e.type} #${uid}`);
  for (const [uid, e] of units) {
    if (now.has(uid)) continue;
    if (state.puzzle.reached.length > reached) {
      reached++;
      say(`LLEGA ${e.type} #${uid} con ${Math.round(e.hp)} de vida`);
    } else say(`muere ${e.type} #${uid} en ${at(e)}`);
  }
  units = now;
  for (const [tid, t] of towers) {
    if (state.towers.some((x) => x.id === tid)) continue;
    say(`cae la torre ${t.type} del hueco ${t.slot}`);
    towers.delete(tid);
  }
}
say(`${state.puzzle.outcome}${state.puzzle.reason ? ` (${state.puzzle.reason})` : ""}; torres: ${state.towers.map((t) => `${t.type}@${t.slot} ${Math.round(t.hp)}/${t.maxHp}`).join(", ") || "ninguna"}`);
