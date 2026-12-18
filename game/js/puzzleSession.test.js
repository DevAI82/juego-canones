import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  pick,
  tapSlot,
  tapWall,
  addUnit,
  removeUnit,
  setEntry,
  clearPlan,
  takeHint,
  tryPlan,
  advance,
  backToPlan,
  shownState,
  pieceRows,
  waveWords,
  lostWords,
} from "./puzzleSession.js";
import { puzzleById } from "./puzzles.js";
import { PUZZLE_STEP } from "./puzzle.js";

const d3 = () => createSession(puzzleById("d3")); // three basic towers, six soldiers
const d5 = () => createSession(puzzleById("d5")); // a tower and a wall
const a5 = () => createSession(puzzleById("a5")); // three soldiers, a tank, a wait

test("a defence is planned by picking a piece and touching a slot; touching one's own tower takes it back", () => {
  const s = d3();
  assert.equal(s.phase, "plan");
  assert.equal(s.selected, "basic"); // the first piece is in hand from the start
  assert.equal(tapSlot(s, 0).ok, true);
  assert.deepEqual(s.plan.towers, [{ type: "basic", slot: 0 }]);
  tapSlot(s, 3);
  tapSlot(s, 0); // again: off it comes
  assert.deepEqual(s.plan.towers, [{ type: "basic", slot: 3 }]);
  // No more than the puzzle gives.
  tapSlot(s, 0);
  tapSlot(s, 1);
  assert.equal(tapSlot(s, 2).reason, "no-piece");
  assert.equal(s.plan.towers.length, 3);
  clearPlan(s);
  assert.deepEqual(s.plan, { towers: [], walls: [] });
});

test("a wall goes on a wall spot and comes off it the same way, whatever is in hand", () => {
  const s = d5();
  assert.equal(tapWall(s, 1).ok, true);
  assert.deepEqual(s.plan.walls, [1]);
  assert.equal(tapWall(s, 0).reason, "no-piece"); // one wall only
  tapWall(s, 1);
  assert.deepEqual(s.plan.walls, []);
  // With a tower in hand a slot takes the tower; with the wall in hand it takes nothing.
  pick(s, "wall");
  assert.equal(tapSlot(s, 6).reason, "no-piece");
  pick(s, "basic");
  assert.equal(tapSlot(s, 6).ok, true);
});

test("an army is put in line a unit at a time, by the entry chosen", () => {
  const s = a5();
  addUnit(s, "tank");
  addUnit(s, "wait");
  addUnit(s, "soldier");
  assert.deepEqual(s.plan.units, ["tank", "wait", "soldier"]);
  assert.equal(addUnit(s, "tank").reason, "no-piece");
  assert.equal(addUnit(s, "wait").reason, "no-piece");
  removeUnit(s, 1);
  assert.deepEqual(s.plan.units, ["tank", "soldier"]);
  assert.equal(setEntry(s, 0).ok, true);
  assert.equal(setEntry(s, 3).reason, "no-entry");
});

test("what the panel shows: each piece, how many are left and what it costs", () => {
  const s = d5();
  tapSlot(s, 6);
  assert.deepEqual(pieceRows(s), [
    { piece: "basic", name: "Básica", left: 0, of: 1, cost: 50, selected: true },
    { piece: "wall", name: "Muro", left: 1, of: 1, cost: 45, selected: false },
  ]);
  const army = a5();
  addUnit(army, "tank");
  assert.deepEqual(pieceRows(army).map((r) => [r.piece, r.left, r.cost]), [["soldier", 3, 10], ["tank", 0, 50], ["wait", 1, 0]]);
});

test("a try runs the plan to its end and says what came of it; a lost one goes back to the same plan", () => {
  const s = d3();
  assert.equal(tryPlan(s).ok, true);
  assert.equal(s.phase, "watch");
  assert.equal(shownState(s), s.run);
  // Nothing was placed: a soldier reaches the base.
  for (let i = 0; i < 4000 && s.phase === "watch"; i++) advance(s, 0.05);
  assert.equal(s.phase, "lost");
  assert.equal(s.result.reason, "reached");
  assert.equal(lostWords(s), "Un soldado ha llegado a la base.");
  backToPlan(s);
  assert.equal(s.phase, "plan");
  // The solution wins, with its stars.
  tapSlot(s, 0);
  tapSlot(s, 3);
  tryPlan(s);
  s.speed = 4;
  for (let i = 0; i < 4000 && s.phase === "watch"; i++) advance(s, 0.05);
  assert.equal(s.phase, "won");
  assert.deepEqual(s.result, { won: true, reason: null, cost: 100, stars: 3 });
  // Trying again keeps the plan.
  backToPlan(s);
  assert.equal(s.plan.towers.length, 2);
});

test("a try moves in the puzzle's own steps, as many as the time and the speed ask for", () => {
  const s = d3();
  tryPlan(s);
  advance(s, PUZZLE_STEP * 3 + 0.001);
  assert.ok(Math.abs(s.run.puzzle.clock - PUZZLE_STEP * 3) < 1e-9);
  s.speed = 2;
  advance(s, PUZZLE_STEP * 2);
  assert.ok(Math.abs(s.run.puzzle.clock - PUZZLE_STEP * 7) < 1e-9);
  // Paused, it stands still.
  s.run.paused = true;
  advance(s, 1);
  assert.ok(Math.abs(s.run.puzzle.clock - PUZZLE_STEP * 7) < 1e-9);
});

test("while planning, what is drawn is the board with the plan on it, and nobody on the road", () => {
  const s = d5();
  tapSlot(s, 6);
  tapWall(s, 1);
  const shown = shownState(s);
  assert.equal(shown.towers.length, 1);
  assert.equal(shown.walls.length, 3);
  assert.equal(shown.enemies.length, 0);
  assert.equal(shownState(s), shown); // the same until the plan changes
  tapWall(s, 1);
  assert.equal(shownState(s).walls.length, 0);
  // An attack shows the defence to get past.
  assert.equal(shownState(a5()).towers.length, 1);
});

test("a hint puts the solution's next piece on the board, over whatever was there", () => {
  const s = d5();
  tapSlot(s, 0);
  assert.equal(takeHint(s), true);
  assert.deepEqual(s.plan, { towers: [{ type: "basic", slot: 6 }], walls: [] });
  takeHint(s);
  assert.deepEqual(s.plan, { towers: [{ type: "basic", slot: 6 }], walls: [1] });
  assert.equal(takeHint(s), false); // nothing more to show
  const army = a5();
  setEntry(army, 0);
  takeHint(army); // the entry
  takeHint(army);
  assert.deepEqual(army.plan, { entry: 0, units: ["tank"] });
});

test("a puzzle's words: who is coming, or how many must get in; and why a try was lost", () => {
  assert.equal(waveWords(puzzleById("d1")), "Vienen 2 soldados");
  assert.equal(waveWords(puzzleById("d6")), "Vienen 1 tanque y 5 motos");
  assert.equal(waveWords(puzzleById("d10")), "Vienen 3 lanzacohetes, 3 tanques y 10 motos");
  assert.equal(waveWords(puzzleById("a1")), "Tiene que llegar 1 a la base");
  assert.equal(waveWords(puzzleById("a5")), "Tienen que llegar 3 a la base");
  const s = a5();
  s.phase = "lost";
  s.result = { won: false, reason: "army-lost", reached: 1 };
  assert.equal(lostWords(s), "Han llegado 1 de 3: no quedan unidades.");
  s.result = { won: false, reason: "time" };
  assert.equal(lostWords(s), "Se ha acabado el tiempo.");
});
