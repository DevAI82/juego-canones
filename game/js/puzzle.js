// The puzzles' rules (docs/2026-12-18-puzzles-design.md), DOM-free: a
// puzzle, the player's answer to it (a plan) and what happens when it is
// tried.
//
// A puzzle is the defence game with nothing left to chance: the towers,
// the units and their numbers are the game's own (tower.js, enemy.js, the
// shots of simulate.js), but every unit drives at its type's exact speed
// down the middle of its road, comes in at a set moment, and the whole
// thing moves in fixed steps -- so one answer always has one result, and a
// program can try them all (tools/puzzle/solve.mjs).
//
//   defense  the wave is the puzzle's; the player places towers on the
//            board's slots and walls on its wall spots, from the pieces
//            given. Won if nobody reaches the base.
//   attack   the towers are the puzzle's; the player buys an army, in the
//            order it sets out, and picks its entry. Won once `need` units
//            are in the base.
//
// A plan: { towers: [{ type, slot }], walls: [spot] } for a defence,
// { entry, units: [type, ...] } for an attack.
import { levelData, narrowsOf, solidSegmentsOf } from "./levels.js";
import { createEnemy, stepEnemy } from "./enemy.js";
import { createTower, TOWER_TYPES } from "./tower.js";
import { applyUpgrade } from "./upgrades.js";
import { createEconomy } from "./economy.js";
import { holdsForSiege } from "./ai.js";
import { separateEnemies, fireTowers, fireUnits, stepShots, clearDestroyed } from "./simulate.js";
import { WALL } from "./walls.js";
import { assignId } from "./ids.js";
import { ENEMY_TYPES } from "./enemy.js";
import { UNIT_ORDER, UNIT_PRICES } from "./attack.js";

// A try moves in steps of this, whatever the screen's own pace.
export const PUZZLE_STEP = 1 / 60;
// ... and is lost if it hasn't ended by then (a lone soldier at a wall
// would shoot at it for a minute and a half).
export const PUZZLE_TIME_LIMIT = 150;
// An army sets out one unit after another, this far apart (seconds).
export const ARMY_GAP = 1;
// ... unless it is told to wait: a "wait" in its order is a pause this
// long, free, as many as the puzzle gives (`waits`). It is how an army is
// timed -- a tank sent ahead to draw the towers' fire, the fast ones after
// a wait, to pass while it does.
export const WAIT = "wait";
export const WAIT_TIME = 3;

export const TOWER_ORDER = ["basic", "double", "laser"];
export { UNIT_ORDER, UNIT_PRICES };

const isAttack = (puzzle) => puzzle.kind === "attack";

// A wave -- groups of { type, count, at, gap, path } -- as its units one by
// one: { type, time, path }, in the order they come in.
export function waveQueue(wave) {
  const queue = [];
  for (const group of wave) {
    const { type, count = 1, at = 0, gap = 1, path = 0 } = group;
    for (let i = 0; i < count; i++) queue.push({ type, time: at + i * gap, path });
  }
  return queue.sort((a, b) => a.time - b.time);
}

// An army's plan as its units one by one, like a wave's: each a place in
// the line after the one before, and a wait's pause later.
export function armyQueue(plan) {
  const queue = [];
  let time = 0;
  for (const type of plan.units) {
    if (type === WAIT) {
      time += WAIT_TIME;
      continue;
    }
    queue.push({ type, time, path: plan.entry });
    time += ARMY_GAP;
  }
  return queue;
}

// --- The player's answer ------------------------------------------------

export function emptyPlan(puzzle) {
  if (isAttack(puzzle)) return { entry: entriesOf(puzzle)[0], units: [] };
  return { towers: [], walls: [] };
}

// The roads an attack's army may come in by.
export function entriesOf(puzzle) {
  return puzzle.entries || levelData(puzzle.board).paths.map((_, i) => i);
}

// What a wall costs: the game's price for each of its blocks.
function wallCost(puzzle, spot) {
  return WALL.cost * levelData(puzzle.board).wallSpots[spot].length;
}

export function planCost(puzzle, plan) {
  if (isAttack(puzzle)) return plan.units.reduce((sum, type) => sum + (UNIT_PRICES[type] || 0), 0);
  const towers = plan.towers.reduce((sum, t) => sum + TOWER_TYPES[t.type].cost, 0);
  return towers + plan.walls.reduce((sum, spot) => sum + wallCost(puzzle, spot), 0);
}

// How many of each piece the puzzle still gives, with this plan.
export function piecesLeft(puzzle, plan) {
  const left = { ...(isAttack(puzzle) ? puzzle.units : puzzle.pieces) };
  if (isAttack(puzzle)) {
    if (puzzle.waits) left[WAIT] = puzzle.waits;
    for (const type of plan.units) if (type in left) left[type]--;
    return left;
  }
  for (const t of plan.towers) if (t.type in left) left[t.type]--;
  if ("wall" in left) left.wall -= plan.walls.length;
  return left;
}

// Whether a plan is one the puzzle allows: { ok } or { ok: false, reason }.
export function checkPlan(puzzle, plan) {
  const no = (reason) => ({ ok: false, reason });
  const board = levelData(puzzle.board);
  if (isAttack(puzzle)) {
    if (!entriesOf(puzzle).includes(plan.entry)) return no("no-entry");
    if (plan.units.some((type) => !(type in puzzle.units) && !(type === WAIT && puzzle.waits))) return no("no-piece");
  } else {
    const preset = puzzle.preset || { towers: [], walls: [] };
    const taken = new Set(preset.towers.map((t) => t.slot));
    for (const t of plan.towers) {
      if (!(t.type in puzzle.pieces) || !TOWER_TYPES[t.type]) return no("no-piece");
      if (!board.buildSlots[t.slot]) return no("no-slot");
      if (taken.has(t.slot)) return no("slot-taken");
      taken.add(t.slot);
    }
    const walled = new Set(preset.walls);
    for (const spot of plan.walls) {
      if (!board.wallSpots[spot]) return no("no-slot");
      if (walled.has(spot)) return no("slot-taken");
      walled.add(spot);
    }
  }
  if (Object.values(piecesLeft(puzzle, plan)).some((n) => n < 0)) return no("no-piece");
  if (puzzle.budget != null && planCost(puzzle, plan) > puzzle.budget) return no("money");
  return { ok: true };
}

// One star for solving it, two for spending no more than stars[0], three
// for no more than stars[1].
export function starsFor(puzzle, cost) {
  const [two, three] = puzzle.stars;
  return cost <= three ? 3 : cost <= two ? 2 : 1;
}

// The first `n` pieces of the puzzle's solution, as a plan: an army's
// entry counts as its first.
export function hintOf(puzzle, n) {
  const s = puzzle.solution;
  if (isAttack(puzzle)) return { entry: s.entry, units: s.units.slice(0, Math.max(0, n - 1)) };
  const towers = s.towers.slice(0, n);
  return { towers, walls: s.walls.slice(0, Math.max(0, n - s.towers.length)) };
}

// How many hints a puzzle has to give.
export function hintsIn(puzzle) {
  const s = puzzle.solution;
  return isAttack(puzzle) ? 1 + s.units.length : s.towers.length + s.walls.length;
}

// --- A try ----------------------------------------------------------------

function builtTower(board, { type, slot, levels = {} }) {
  const at = board.buildSlots[slot];
  const tower = assignId(createTower(type, at.x, at.y));
  tower.buildTimeRemaining = 0; // it is there before the first unit
  tower.slot = slot;
  for (const [skill, n] of Object.entries(levels)) for (let i = 0; i < n; i++) applyUpgrade(tower, skill, TOWER_TYPES[type]);
  return tower;
}

function builtWall(board, spot) {
  return board.wallSpots[spot].map((cell) => assignId({ kind: "wall", x: cell.x, y: cell.y, hp: WALL.hp, maxHp: WALL.hp, spot }));
}

// The state of a try of `plan`: the defence game's shape (so its drawing
// and its shots work on it), with the puzzle's own part in `puzzle`.
// unitHp: the units' health as a share of their own (the tests try each
// solution with harder and softer units, for a margin).
export function createPuzzleRun(puzzle, plan, { unitHp = 1 } = {}) {
  const board = levelData(puzzle.board);
  const attack = isAttack(puzzle);
  const given = attack ? puzzle.defence : puzzle.preset || { towers: [], walls: [] };
  const mine = attack ? { towers: [], walls: [] } : plan;
  const queue = attack ? armyQueue(plan) : waveQueue(puzzle.wave);
  return {
    level: puzzle.board,
    mode: "puzzle",
    economy: createEconomy(0, 1),
    towers: [...given.towers, ...mine.towers].map((t) => builtTower(board, t)),
    walls: [...given.walls, ...mine.walls].flatMap((spot) => builtWall(board, spot)),
    enemies: [],
    projectiles: [],
    explosions: [],
    beams: [],
    stats: { kills: {}, towersBuilt: 0, towersLost: 0, moneySpent: 0 },
    paused: false,
    puzzle: {
      id: puzzle.id,
      kind: puzzle.kind,
      need: attack ? puzzle.need : 0,
      queue,
      total: queue.length,
      spawned: 0,
      clock: 0,
      unitHp,
      reached: [], // the types of the units in the base, as they got there
      killed: 0,
      outcome: null, // "won" or "lost"
      reason: null, // lost: "reached", "army-lost" or "time"
    },
  };
}

function spawnDue(state, board) {
  const p = state.puzzle;
  while (p.queue.length && p.queue[0].time <= p.clock + 1e-9) {
    const item = p.queue.shift();
    const unit = createEnemy(item.type, board.paths[item.path], 0, item.path);
    // No luck in a puzzle: the type's own speed, to the letter.
    unit.speed = ENEMY_TYPES[item.type].speed;
    unit.v = unit.speed;
    unit.bobPhase = p.spawned;
    unit.hp = unit.maxHp = unit.maxHp * p.unitHp;
    p.spawned++;
    state.enemies.push(assignId(unit));
  }
}

function settle(state) {
  const p = state.puzzle;
  const left = p.queue.length + state.enemies.length;
  const end = (outcome, reason = null) => {
    p.outcome = outcome;
    p.reason = reason;
  };
  if (p.kind === "attack") {
    if (p.reached.length >= p.need) end("won");
    else if (p.reached.length + left < p.need) end("lost", "army-lost");
  } else if (p.reached.length > 0) end("lost", "reached");
  else if (left === 0) end("won");
  if (!p.outcome && p.clock >= PUZZLE_TIME_LIMIT) end("lost", "time");
}

// One step of a try (PUZZLE_STEP seconds). The units' turn is the defence
// game's own (simulate.js's stepSimulation), without its waves and lives.
export function stepPuzzle(state) {
  const p = state.puzzle;
  if (p.outcome || state.paused) return;
  const dt = PUZZLE_STEP;
  const board = levelData(state.level);
  spawnDue(state, board);
  p.clock += dt;

  const gates = narrowsOf(board);
  const walls = solidSegmentsOf(board);
  for (const e of state.enemies) {
    const hold = holdsForSiege(e, state.towers, dt, board.worldWidth, board.worldHeight);
    const { reachedEnd, blockedBy } = stepEnemy(e, dt, { others: state.enemies, hold, walls, gates, barriers: state.walls });
    e.blockedBy = blockedBy ?? null;
    if (reachedEnd) {
      e.alive = false;
      p.reached.push(e.type);
    }
  }
  state.enemies = state.enemies.filter((e) => e.alive);
  separateEnemies(state.enemies, dt, walls);

  fireTowers(state, dt);
  fireUnits(state, dt);
  stepShots(state, dt);
  p.killed += state.enemies.filter((e) => !e.alive).length;
  clearDestroyed(state);
  settle(state);
}

// A whole try, without a screen: what came of it.
export function runPuzzle(puzzle, plan, options) {
  const state = createPuzzleRun(puzzle, plan, options);
  // (Settled before the first step too: an army of nobody has already lost.)
  settle(state);
  while (!state.puzzle.outcome) stepPuzzle(state);
  const p = state.puzzle;
  return {
    won: p.outcome === "won",
    reason: p.reason,
    reached: [...p.reached],
    killed: p.killed,
    time: Math.round(p.clock * 100) / 100,
    towersLeft: state.towers.length,
  };
}
