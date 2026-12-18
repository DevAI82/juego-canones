// Tries every answer a puzzle allows and says which solve it: how a puzzle
// is designed and how its stars are set (docs/2026-12-18-puzzles-design.md).
//
//   node tools/puzzle/solve.mjs game              every puzzle: a line each
//   node tools/puzzle/solve.mjs game d3 a7        those puzzles, in full
//   node tools/puzzle/solve.mjs game draft.mjs    the puzzles a file exports
//                                                 (its default export: a list)
//
// For each: how many answers there are, how many win, what the winners
// cost (cheapest first), and whether its own solution is the cheapest and
// still wins with the units 7 % harder (a defence) or softer (an attack):
// the margin the game's tests ask for.
import path from "node:path";
import { pathToFileURL } from "node:url";

const gameDir = path.resolve(process.argv[2] || "game");
const load = (file) => import(pathToFileURL(path.join(gameDir, "js", file)).href);
const { runPuzzle, checkPlan, planCost, entriesOf, TOWER_ORDER, UNIT_ORDER, UNIT_PRICES } = await load("puzzle.js");
const { levelData } = await load("levels.js");
const { TOWER_TYPES } = await load("tower.js");

export const MARGIN = 0.07;

// Every plan a defence puzzle allows: each free slot empty or holding one of
// the towers still to place, and every choice of walls.
function* defencePlans(puzzle) {
  const board = levelData(puzzle.board);
  const preset = puzzle.preset || { towers: [], walls: [] };
  const free = board.buildSlots.map((_, i) => i).filter((i) => !preset.towers.some((t) => t.slot === i));
  const spots = board.wallSpots.map((_, i) => i).filter((i) => !preset.walls.includes(i));
  const types = TOWER_ORDER.filter((type) => puzzle.pieces[type] > 0);
  const budget = puzzle.budget ?? Infinity;
  const wallSets = [];
  const maxWalls = puzzle.pieces.wall || 0;
  (function pick(i, chosen) {
    if (i === spots.length) return void wallSets.push([...chosen]);
    pick(i + 1, chosen);
    if (chosen.length < maxWalls) {
      chosen.push(spots[i]);
      pick(i + 1, chosen);
      chosen.pop();
    }
  })(0, []);
  const left = { ...puzzle.pieces };
  const towers = [];
  function* place(i, spent) {
    if (i === free.length) {
      for (const walls of wallSets) {
        const plan = { towers: towers.map((t) => ({ ...t })), walls };
        if (planCost(puzzle, plan) <= budget) yield plan;
      }
      return;
    }
    yield* place(i + 1, spent);
    for (const type of types) {
      const cost = TOWER_TYPES[type].cost;
      if (left[type] <= 0 || spent + cost > budget) continue;
      left[type]--;
      towers.push({ type, slot: free[i] });
      yield* place(i + 1, spent + cost);
      towers.pop();
      left[type]++;
    }
  }
  yield* place(0, 0);
}

// Every army an attack puzzle allows: each order of each choice of units,
// by each entry.
function* attackPlans(puzzle) {
  const types = UNIT_ORDER.filter((type) => puzzle.units[type] > 0);
  const left = { ...puzzle.units };
  const units = [];
  let waits = puzzle.waits || 0;
  function* add(spent) {
    // (A wait at the end of the line changes nothing: not an answer of its own.)
    if (units.at(-1) !== "wait") for (const entry of entriesOf(puzzle)) yield { entry, units: [...units] };
    // (Nor does one before anybody has set out.)
    if (waits > 0 && units.length) {
      waits--;
      units.push("wait");
      yield* add(spent);
      units.pop();
      waits++;
    }
    for (const type of types) {
      if (left[type] <= 0 || spent + UNIT_PRICES[type] > puzzle.budget) continue;
      left[type]--;
      units.push(type);
      yield* add(spent + UNIT_PRICES[type]);
      units.pop();
      left[type]++;
    }
  }
  yield* add(0);
}

export function solve(puzzle) {
  const plans = puzzle.kind === "attack" ? attackPlans(puzzle) : defencePlans(puzzle);
  let count = 0;
  const winners = [];
  for (const plan of plans) {
    count++;
    const result = runPuzzle(puzzle, plan);
    if (result.won) winners.push({ plan, cost: planCost(puzzle, plan), time: result.time });
  }
  winners.sort((a, b) => a.cost - b.cost || a.time - b.time);
  return { count, winners };
}

export function describe(puzzle, plan) {
  if (puzzle.kind === "attack") return `entrada ${plan.entry}: ${plan.units.join(" ") || "(nadie)"}`;
  const towers = plan.towers.map((t) => `${t.type}@${t.slot}`).join(" ");
  return `${towers || "(sin torres)"}${plan.walls.length ? ` muros ${plan.walls.join(",")}` : ""}`;
}

function report(puzzle, full) {
  const started = Date.now();
  const { count, winners } = solve(puzzle);
  const costs = new Map();
  for (const w of winners) costs.set(w.cost, (costs.get(w.cost) || 0) + 1);
  const own = puzzle.solution ? { check: checkPlan(puzzle, puzzle.solution), cost: planCost(puzzle, puzzle.solution) } : null;
  const hard = puzzle.kind === "attack" ? 1 - MARGIN : 1 + MARGIN;
  const notes = [];
  if (own) {
    if (!own.check.ok) notes.push(`su solución no vale (${own.check.reason})`);
    else {
      if (!runPuzzle(puzzle, puzzle.solution).won) notes.push("SU SOLUCIÓN NO GANA");
      else if (!runPuzzle(puzzle, puzzle.solution, { unitHp: hard }).won) notes.push("su solución no aguanta el margen");
      if (winners.length && own.cost > winners[0].cost) notes.push(`hay una más barata (${winners[0].cost} < ${own.cost})`);
      if (puzzle.stars && puzzle.stars[1] < winners[0]?.cost) notes.push("tres estrellas imposibles");
    }
  }
  const spread = [...costs].map(([cost, n]) => `${cost}$×${n}`).join(" ");
  console.log(
    `${puzzle.id.padEnd(5)} ${String(count).padStart(6)} respuestas, ${String(winners.length).padStart(5)} ganan  [${spread}]  ${((Date.now() - started) / 1000).toFixed(1)} s` +
      (notes.length ? `  << ${notes.join("; ")}` : ""),
  );
  if (!full) return;
  for (const w of winners.slice(0, 12)) console.log(`      ${String(w.cost).padStart(4)}$  ${String(w.time).padStart(6)} s  ${describe(puzzle, w.plan)}`);
  if (winners.length > 12) console.log(`      ... y ${winners.length - 12} más`);
}

const asked = process.argv.slice(3);
const draft = asked.find((a) => a.endsWith(".mjs") || a.endsWith(".js"));
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const puzzles = draft ? (await import(pathToFileURL(path.resolve(draft)).href)).default : (await load("puzzles.js")).PUZZLES;
  const ids = asked.filter((a) => a !== draft);
  for (const puzzle of puzzles) {
    if (ids.length && !ids.includes(puzzle.id)) continue;
    report(puzzle, Boolean(ids.length) || Boolean(draft));
  }
}
