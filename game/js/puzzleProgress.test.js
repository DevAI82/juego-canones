import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProgress, saveProgress, recordSolve, isOpen, starsOf } from "./puzzleProgress.js";

// A browser's storage, for the tests.
function memory(start = {}) {
  const items = new Map(Object.entries(start));
  return { getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => void items.set(k, String(v)) };
}

const LIST = [{ id: "d1" }, { id: "d2" }, { id: "d3" }, { id: "d4" }];

test("what a player has solved is kept in the browser, and nonsense kept there is nothing solved", () => {
  const storage = memory();
  assert.deepEqual(loadProgress(storage), {});
  const progress = recordSolve({}, "d1", 2, 150);
  assert.equal(saveProgress(progress, storage), true);
  assert.deepEqual(loadProgress(storage), { d1: { stars: 2, cost: 150 } });
  assert.deepEqual(loadProgress(memory({ td_puzzles: "{broken" })), {});
  assert.deepEqual(loadProgress(memory({ td_puzzles: JSON.stringify({ d1: { stars: 9, cost: "x" }, d2: 5, d3: { stars: 1, cost: 40 } }) })), { d3: { stars: 1, cost: 40 } });
  // No storage at all (a browser that refuses it): nothing kept, nothing broken.
  assert.deepEqual(loadProgress(null), {});
  assert.equal(saveProgress(progress, null), false);
});

test("a puzzle keeps its best result: more stars, or the same for less", () => {
  let progress = recordSolve({}, "d1", 1, 200);
  progress = recordSolve(progress, "d1", 3, 100);
  assert.deepEqual(progress.d1, { stars: 3, cost: 100 });
  progress = recordSolve(progress, "d1", 2, 150); // worse: the best stays
  assert.deepEqual(progress.d1, { stars: 3, cost: 100 });
  progress = recordSolve(progress, "d1", 3, 90);
  assert.deepEqual(progress.d1, { stars: 3, cost: 90 });
  assert.equal(starsOf(LIST, progress), 3);
});

test("a puzzle opens when fewer than two before it are unsolved: one that won't come out doesn't close the rest", () => {
  const none = {};
  assert.deepEqual(LIST.map((_, i) => isOpen(LIST, none, i)), [true, true, false, false]);
  const first = recordSolve(none, "d1", 1, 50);
  assert.deepEqual(LIST.map((_, i) => isOpen(LIST, first, i)), [true, true, true, false]);
  // The second skipped, the third solved: the fourth is open.
  const skipped = recordSolve(first, "d3", 1, 50);
  assert.deepEqual(LIST.map((_, i) => isOpen(LIST, skipped, i)), [true, true, true, true]);
});
