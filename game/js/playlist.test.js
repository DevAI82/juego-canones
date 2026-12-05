import { test } from "node:test";
import assert from "node:assert/strict";
import { drawTrack } from "./playlist.js";

// Dice for the tests: the same numbers every time.
function dice(seed = 1) {
  let n = seed;
  return () => {
    n = (n * 1664525 + 1013904223) % 4294967296;
    return n / 4294967296;
  };
}

// (The user's, 2026-12-05: "add the musical duel's songs to the game, so
// that it isn't always the same tune".)
test("the game's music goes through all its songs before any comes again, in an order of its own each time", () => {
  const songs = ["a", "b", "c", "d", "e"];
  const random = dice(3);
  let bag = [];
  let last = null;
  const played = [];
  for (let i = 0; i < 15; i++) {
    const drawn = drawTrack(bag, songs, last, random);
    bag = drawn.bag;
    last = drawn.track;
    played.push(drawn.track);
  }
  for (let round = 0; round < 3; round++) assert.deepEqual([...played.slice(round * 5, round * 5 + 5)].sort(), songs);
  assert.notDeepEqual(played.slice(0, 5), played.slice(5, 10));
  // The same song never twice running, not even from one round to the next.
  for (let seed = 1; seed <= 200; seed++) {
    const roll = dice(seed);
    let rest = [];
    let before = null;
    for (let i = 0; i < 12; i++) {
      const drawn = drawTrack(rest, songs, before, roll);
      assert.notEqual(drawn.track, before, `seed ${seed}, song ${i}`);
      rest = drawn.bag;
      before = drawn.track;
    }
  }
});

test("with one song it is that one again; with none, nothing; and a list that changed starts a new round", () => {
  assert.deepEqual(drawTrack([], ["only"], "only"), { track: "only", bag: [] });
  assert.deepEqual(drawTrack([], [], null), { track: null, bag: [] });
  // What is left of a round whose songs are no longer there is dropped.
  const drawn = drawTrack(["gone", "b"], ["a", "b"], "a", dice(1));
  assert.equal(drawn.track, "b");
  assert.deepEqual(drawn.bag, []);
});
