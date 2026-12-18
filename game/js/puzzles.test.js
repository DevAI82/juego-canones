import { test } from "node:test";
import assert from "node:assert/strict";
import { PUZZLES, COLLECTIONS, PUZZLE_KINDS, puzzleById } from "./puzzles.js";
import { PUZZLE_BOARDS } from "./puzzleBoards.js";
import { runPuzzle, checkPlan, planCost, emptyPlan, starsFor, hintsIn, hintOf } from "./puzzle.js";

test("there are ten defences and ten attacks, each with a name, a line of text and a board that exists", () => {
  assert.deepEqual(PUZZLE_KINDS, ["defense", "attack"]);
  assert.equal(COLLECTIONS.defense.length, 10);
  assert.equal(COLLECTIONS.attack.length, 10);
  assert.equal(new Set(PUZZLES.map((p) => p.id)).size, 20);
  for (const puzzle of PUZZLES) {
    assert.ok(PUZZLE_BOARDS[puzzle.board], `${puzzle.id}: no board ${puzzle.board}`);
    assert.ok(puzzle.name && puzzle.text, `${puzzle.id} lacks its words`);
    // (One line of the band over the board, beside the corner's buttons.)
    assert.ok(puzzle.text.length <= 96, `${puzzle.id}'s text is ${puzzle.text.length} letters long`);
    assert.equal(puzzleById(puzzle.id), puzzle);
  }
  assert.equal(puzzleById("nothing"), null);
  // Every board is played on.
  assert.deepEqual(new Set(PUZZLES.map((p) => p.board)), new Set(Object.keys(PUZZLE_BOARDS)));
});

test("every puzzle's own solution is allowed, wins, and earns the three stars", () => {
  for (const puzzle of PUZZLES) {
    assert.deepEqual(checkPlan(puzzle, puzzle.solution), { ok: true }, puzzle.id);
    assert.equal(runPuzzle(puzzle, puzzle.solution).won, true, `${puzzle.id}: its solution loses`);
    const cost = planCost(puzzle, puzzle.solution);
    assert.equal(cost, puzzle.stars[1], `${puzzle.id}: three stars are for what its solution costs`);
    assert.equal(starsFor(puzzle, cost), 3);
    assert.ok(puzzle.stars[0] >= puzzle.stars[1], puzzle.id);
  }
});

test("every solution wins with room to spare: with the units 7 % harder (a defence) or softer (an attack)", () => {
  // (Browsers don't all round a sine the same way: a solution that won by a
  // hair here could lose there.)
  for (const puzzle of PUZZLES) {
    const unitHp = puzzle.kind === "attack" ? 0.93 : 1.07;
    assert.equal(runPuzzle(puzzle, puzzle.solution, { unitHp }).won, true, `${puzzle.id} is won by a hair`);
  }
});

test("no puzzle solves itself: doing nothing loses", () => {
  for (const puzzle of PUZZLES) {
    assert.equal(runPuzzle(puzzle, emptyPlan(puzzle)).won, false, `${puzzle.id} is won by doing nothing`);
  }
});

test("every puzzle has hints to give, the last of them its whole solution", () => {
  for (const puzzle of PUZZLES) {
    const n = hintsIn(puzzle);
    assert.ok(n >= 1, puzzle.id);
    assert.deepEqual(hintOf(puzzle, n), puzzle.solution, puzzle.id);
  }
});
