import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PUZZLE_STEP,
  PUZZLE_TIME_LIMIT,
  createPuzzleRun,
  stepPuzzle,
  runPuzzle,
  emptyPlan,
  planCost,
  checkPlan,
  piecesLeft,
  starsFor,
  waveQueue,
  hintOf,
  ARMY_GAP,
  WAIT_TIME,
} from "./puzzle.js";
import { PUZZLE_BOARDS } from "./puzzleBoards.js";
import { levelData } from "./levels.js";
import { ENEMY_TYPES } from "./enemy.js";
import { TOWER_TYPES } from "./tower.js";
import { distanceToPath } from "./map.js";
import { wallCell } from "./walls.js";

// A defence puzzle and an attack one, made for these tests on the first
// board: what they hold is said where it matters.
const defence = (over = {}) => ({
  id: "t-def",
  kind: "defense",
  board: "puzzle1",
  wave: [{ type: "soldier", count: 2, gap: 1 }],
  pieces: { basic: 2, laser: 1, wall: 1 },
  stars: [150, 100],
  solution: { towers: [{ type: "basic", slot: 0 }, { type: "basic", slot: 2 }], walls: [] },
  ...over,
});
const attack = (over = {}) => ({
  id: "t-att",
  kind: "attack",
  board: "puzzle1",
  defence: { towers: [], walls: [] },
  budget: 100,
  units: { soldier: 4, tank: 1 },
  need: 1,
  stars: [60, 10],
  solution: { entry: 0, units: ["soldier"] },
  ...over,
});

test("a puzzle's boards are levels the game's own code finds by their key", () => {
  for (const [key, board] of Object.entries(PUZZLE_BOARDS)) {
    assert.equal(levelData(key), board);
    assert.ok(board.paths.length >= 1 && board.buildSlots.length >= 6, key);
    // Every road ends at the base.
    for (const path of board.paths) assert.deepEqual(path.at(-1), board.soldierExit, key);
  }
  // A level's number still finds the level, and nonsense the first one.
  assert.equal(levelData(2).mapImage, "assets/maps/level2.jpg");
  assert.equal(levelData("nothing"), levelData(1));
});

test("a board's towers stand clear of its roads and inside it, and its walls on the wall grid, across a road", () => {
  for (const [key, board] of Object.entries(PUZZLE_BOARDS)) {
    board.buildSlots.forEach((slot, i) => {
      const off = Math.min(...board.paths.map((path) => distanceToPath(path, slot.x, slot.y)));
      assert.ok(off >= 58, `${key} slot ${i} is ${Math.round(off)} px from a road`);
      assert.ok(slot.x >= 40 && slot.x <= board.worldWidth - 40 && slot.y >= 40 && slot.y <= board.worldHeight - 24, `${key} slot ${i} at the edge`);
    });
    board.wallSpots.forEach((spot, i) => {
      for (const cell of spot) assert.deepEqual(wallCell(cell.x, cell.y), cell, `${key} wall ${i}`);
      const mid = spot[Math.floor(spot.length / 2)];
      assert.ok(Math.min(...board.paths.map((path) => distanceToPath(path, mid.x, mid.y))) <= 4, `${key} wall ${i} isn't centred on a road`);
    });
  }
});

test("a wave is its units one by one, each at its moment and on its road", () => {
  const queue = waveQueue([
    { type: "soldier", count: 3, gap: 2 },
    { type: "tank", at: 5, path: 1 },
  ]);
  assert.deepEqual(queue, [
    { type: "soldier", time: 0, path: 0 },
    { type: "soldier", time: 2, path: 0 },
    { type: "soldier", time: 4, path: 0 },
    { type: "tank", time: 5, path: 1 },
  ]);
});

test("a run starts with the puzzle's towers and the player's, built and where their slots are", () => {
  const puzzle = defence({ preset: { towers: [{ type: "laser", slot: 5 }], walls: [1] } });
  const state = createPuzzleRun(puzzle, { towers: [{ type: "basic", slot: 0 }], walls: [0] });
  const board = PUZZLE_BOARDS.puzzle1;
  assert.equal(state.level, "puzzle1");
  assert.deepEqual(state.towers.map((t) => [t.type, t.x, t.y, t.buildTimeRemaining]), [
    ["laser", board.buildSlots[5].x, board.buildSlots[5].y, 0],
    ["basic", board.buildSlots[0].x, board.buildSlots[0].y, 0],
  ]);
  // A wall is every block of its spot.
  assert.equal(state.walls.length, board.wallSpots[1].length + board.wallSpots[0].length);
  assert.ok(state.walls.every((w) => w.kind === "wall" && w.hp > 0 && w.id));
  assert.equal(state.enemies.length, 0);
});

test("units come in at their moment, at the road's start, at their type's own speed", () => {
  const state = createPuzzleRun(defence({ wave: [{ type: "soldier", count: 2, gap: 1 }] }), emptyPlan(defence()));
  stepPuzzle(state);
  assert.equal(state.enemies.length, 1);
  assert.equal(state.enemies[0].speed, ENEMY_TYPES.soldier.speed);
  for (let i = 0; i < Math.round(1 / PUZZLE_STEP); i++) stepPuzzle(state);
  assert.equal(state.enemies.length, 2);
  assert.ok(state.enemies[0].x > state.enemies[1].x); // the first is ahead
});

test("the same answer always gives the same result, to the last number", () => {
  const puzzle = defence({ wave: [{ type: "soldier", count: 4, gap: 0.7 }, { type: "tank", at: 2 }, { type: "motorcycle", count: 2, at: 3, gap: 0.4 }] });
  const plan = { towers: [{ type: "basic", slot: 0 }, { type: "laser", slot: 3 }], walls: [1] };
  const a = runPuzzle(puzzle, plan);
  const b = runPuzzle(puzzle, plan);
  assert.deepEqual(a, b);
  assert.ok(a.time > 5);
});

test("a defence is lost the moment a unit reaches the base, and won when none is left", () => {
  const puzzle = defence();
  const lost = runPuzzle(puzzle, emptyPlan(puzzle));
  assert.equal(lost.won, false);
  assert.equal(lost.reason, "reached");
  assert.deepEqual(lost.reached, ["soldier"]);
  const won = runPuzzle(puzzle, puzzle.solution);
  assert.equal(won.won, true);
  assert.equal(won.killed, 2);
  assert.deepEqual(won.reached, []);
});

test("an attack is won when as many units as asked are in the base, and lost when not enough can be", () => {
  const open = attack();
  const won = runPuzzle(open, { entry: 0, units: ["soldier"] });
  assert.equal(won.won, true);
  assert.deepEqual(won.reached, ["soldier"]);
  // Nobody sent: nobody arrives.
  assert.equal(runPuzzle(open, emptyPlan(open)).reason, "army-lost");
  // Three lasers along the road: one soldier never gets there.
  const held = attack({ defence: { towers: [{ type: "laser", slot: 0 }, { type: "laser", slot: 2 }, { type: "laser", slot: 4 }], walls: [] } });
  const lost = runPuzzle(held, { entry: 0, units: ["soldier"] });
  assert.equal(lost.won, false);
  assert.equal(lost.reason, "army-lost");
  // Two are asked for and one is sent: lost as soon as that is plain.
  assert.equal(runPuzzle(attack({ need: 2 }), { entry: 0, units: ["soldier"] }).reason, "army-lost");
});

test("an attack's army comes in by the entry chosen, one unit after another in its order", () => {
  const puzzle = attack({ board: "puzzle3", units: { soldier: 2, tank: 1 } });
  const state = createPuzzleRun(puzzle, { entry: 1, units: ["tank", "soldier"] });
  for (let i = 0; i < Math.round(1.5 / PUZZLE_STEP); i++) stepPuzzle(state);
  assert.deepEqual(state.enemies.map((e) => e.type), ["tank", "soldier"]);
  // (The second road comes in from the right.)
  assert.ok(state.enemies.every((e) => e.x > 700));
});

test("a run that never ends is lost when its time is up", () => {
  // A wall and nobody able to break it in time: a soldier takes a minute and a half.
  const puzzle = defence({ wave: [{ type: "soldier" }], preset: { towers: [], walls: [0, 1] } });
  const result = runPuzzle(puzzle, emptyPlan(puzzle));
  assert.equal(result.won, false);
  assert.ok(result.reason === "time" || result.reason === "reached");
  assert.ok(result.time <= PUZZLE_TIME_LIMIT + 1);
});

test("an answer's pieces are counted: no more than the puzzle gives, none on a taken slot, none beyond its money", () => {
  const puzzle = defence({ preset: { towers: [{ type: "basic", slot: 4 }], walls: [] }, budget: 150 });
  assert.deepEqual(piecesLeft(puzzle, emptyPlan(puzzle)), { basic: 2, laser: 1, wall: 1 });
  const plan = { towers: [{ type: "basic", slot: 0 }], walls: [0] };
  assert.deepEqual(piecesLeft(puzzle, plan), { basic: 1, laser: 1, wall: 0 });
  assert.equal(planCost(puzzle, plan), TOWER_TYPES.basic.cost + 3 * 15);
  assert.equal(checkPlan(puzzle, plan).ok, true);
  assert.equal(checkPlan(puzzle, { towers: [{ type: "basic", slot: 4 }], walls: [] }).reason, "slot-taken");
  assert.equal(checkPlan(puzzle, { towers: [{ type: "basic", slot: 0 }, { type: "basic", slot: 0 }], walls: [] }).reason, "slot-taken");
  assert.equal(checkPlan(puzzle, { towers: [{ type: "double", slot: 0 }], walls: [] }).reason, "no-piece");
  assert.equal(checkPlan(puzzle, { towers: [{ type: "basic", slot: 99 }], walls: [] }).reason, "no-slot");
  assert.equal(checkPlan(puzzle, { towers: [], walls: [0, 1] }).reason, "no-piece");
  assert.equal(checkPlan(puzzle, { towers: [{ type: "laser", slot: 0 }], walls: [] }).reason, "money"); // 160 > 150
});

test("an army is counted too: its units, its money, its entry", () => {
  const puzzle = attack({ board: "puzzle3", entries: [1] });
  assert.equal(emptyPlan(puzzle).entry, 1);
  assert.equal(planCost(puzzle, { entry: 1, units: ["soldier", "tank"] }), 60);
  assert.deepEqual(piecesLeft(puzzle, { entry: 1, units: ["soldier", "tank"] }), { soldier: 3, tank: 0 });
  assert.equal(checkPlan(puzzle, { entry: 1, units: ["soldier", "tank"] }).ok, true);
  assert.equal(checkPlan(puzzle, { entry: 0, units: ["soldier"] }).reason, "no-entry");
  assert.equal(checkPlan(puzzle, { entry: 1, units: ["tank", "tank"] }).reason, "no-piece");
  assert.equal(checkPlan(puzzle, { entry: 1, units: ["rocket"] }).reason, "no-piece");
  assert.equal(checkPlan(attack({ budget: 30 }), { entry: 0, units: ["soldier", "soldier", "soldier", "soldier"] }).reason, "money");
});

test("stars: one for solving it, two and three for spending less", () => {
  const puzzle = defence({ stars: [150, 100] });
  assert.equal(starsFor(puzzle, 200), 1);
  assert.equal(starsFor(puzzle, 150), 2);
  assert.equal(starsFor(puzzle, 100), 3);
  assert.equal(starsFor(puzzle, 50), 3);
});

test("a hint shows the solution a piece at a time", () => {
  const puzzle = defence();
  assert.deepEqual(hintOf(puzzle, 1), { towers: [{ type: "basic", slot: 0 }], walls: [] });
  assert.deepEqual(hintOf(puzzle, 2), puzzle.solution);
  assert.deepEqual(hintOf(puzzle, 9), puzzle.solution);
  const army = attack({ solution: { entry: 0, units: ["tank", "soldier"] } });
  // An army's first hint is its entry, then its units in their order.
  assert.deepEqual(hintOf(army, 1), { entry: 0, units: [] });
  assert.deepEqual(hintOf(army, 2), { entry: 0, units: ["tank"] });
  assert.deepEqual(hintOf(army, 3), army.solution);
});

test("an army may wait: a pause in its order, free, as many as the puzzle gives", () => {
  const puzzle = attack({ waits: 2 });
  const plan = { entry: 0, units: ["tank", "wait", "soldier"] };
  assert.equal(checkPlan(puzzle, plan).ok, true);
  assert.equal(planCost(puzzle, plan), 60);
  assert.deepEqual(piecesLeft(puzzle, plan), { soldier: 3, tank: 0, wait: 1 });
  assert.equal(checkPlan(puzzle, { entry: 0, units: ["wait", "wait", "wait"] }).reason, "no-piece");
  assert.equal(checkPlan(attack(), { entry: 0, units: ["wait"] }).reason, "no-piece"); // none given
  // The soldier sets out a wait and a place in the line after the tank.
  const state = createPuzzleRun(puzzle, plan);
  assert.deepEqual(state.puzzle.queue.map((q) => [q.type, q.time]), [["tank", 0], ["soldier", ARMY_GAP + WAIT_TIME]]);
  assert.equal(state.puzzle.total, 2);
  // Waiting is no unit: an army of waits is nobody.
  assert.equal(runPuzzle(puzzle, { entry: 0, units: ["wait"] }).reason, "army-lost");
});
