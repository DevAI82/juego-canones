import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_SIDES, sidesOf, duelView } from "./duel.js";
import { CPU_LEVELS, createMusicalDuel } from "./duelRhythm.js";
import { soundParty, partySetup, partyOf, cpusShop, partyNames, partyOrder, partyPlan, humanFirst, humansFirst, canShare } from "./duelParty.js";

const human = { kind: "human" };
const cpu = (level) => ({ kind: "cpu", level });

test("a list of players is two to four of them, each a person or the computer at a level", () => {
  assert.deepEqual(soundParty([human, cpu("hard")]), [human, cpu("hard")]);
  assert.deepEqual(soundParty([cpu("easy"), human, cpu("medium"), human]), [cpu("easy"), human, cpu("medium"), human]);
  // Put right: too few, too many, a level that isn't one, nonsense.
  assert.deepEqual(soundParty(), [human, cpu("medium")]);
  assert.deepEqual(soundParty([human]), [human, cpu("medium")]);
  assert.deepEqual(soundParty([human, cpu("x"), null, human, human, human]), [human, cpu("medium"), cpu("medium"), human]);
  assert.deepEqual(soundParty([{ kind: "human", level: "hard" }, cpu("hard")])[0], human);
});

test("what a duel is created with: how many sides, which ones the computer plays and at what level", () => {
  assert.deepEqual(partySetup([human, cpu("easy"), cpu("hard")]), { players: 3, cpus: { right: "easy", third: "hard" }, humans: ["left"] });
  assert.deepEqual(partySetup([cpu("easy"), human, human, cpu("medium")]), { players: 4, cpus: { left: "easy", fourth: "medium" }, humans: ["right", "third"] });
  // And from the duel, the list again: a rematch is of the same players.
  const players = [human, cpu("easy"), cpu("hard"), human];
  const { cpus } = partySetup(players);
  const s = createMusicalDuel({ arena: 1, seed: 3, players: 4, cpus });
  assert.deepEqual(partyOf(s), players);
  assert.deepEqual(partyOf(createMusicalDuel({ arena: 1, seed: 3 })), [human, human]);
});

test("the computer shops for its own sides when a purchase opens, and is ready; people's are left to them", () => {
  const s = createMusicalDuel({ arena: 1, seed: 5, players: 4, cpus: { right: "easy", third: "medium", fourth: "hard" }, quiz: true });
  assert.deepEqual(cpusShop(s), ["right", "third", "fourth"]);
  for (const side of ["right", "third", "fourth"]) {
    assert.ok(s.sides[side].army.length > 0, `${side} bought an army`);
    assert.equal(s.sides[side].ready, true);
    // Everybody starts with the same money: none spent more than it had.
    assert.ok(s.sides[side].money >= 0);
  }
  assert.deepEqual(s.sides.left.army, []);
  assert.equal(s.sides.left.ready, false);
  assert.equal(s.phase, "buy", "the person hasn't said they are ready");
  assert.deepEqual(cpusShop(s), [], "once a purchase");
  // All of them the computer's: the fight starts by itself.
  const watched = createMusicalDuel({ arena: 1, seed: 5, players: 3, cpus: { left: "easy", right: "medium", third: "hard" } });
  cpusShop(watched);
  assert.equal(watched.phase, "combat");
  // A duel that isn't musical has no such sides.
  assert.deepEqual(cpusShop({ phase: "buy", sides: {} }), []);
  assert.ok(Object.keys(CPU_LEVELS).length === 3);
});

test("what each player is called on screen, and the order they are shown in: oneself first", () => {
  const s = createMusicalDuel({ arena: 1, seed: 5, players: 4, cpus: { right: "easy", fourth: "hard" } });
  const view = duelView(s, "third");
  assert.deepEqual(partyNames(view, "third"), { left: "Jugador 1", right: "CPU fácil", third: "Tú", fourth: "CPU difícil" });
  assert.deepEqual(partyNames(view, null), { left: "Jugador 1", right: "CPU fácil", third: "Jugador 3", fourth: "CPU difícil" });
  assert.deepEqual(partyOrder(view, "third"), ["third", "left", "right", "fourth"]);
  assert.deepEqual(partyOrder(view, "left"), ALL_SIDES);
  assert.deepEqual(partyOrder(view, null), sidesOf(s));
  // Between two, as ever.
  const two = createMusicalDuel({ arena: 1, seed: 5, cpus: { right: "medium" } });
  assert.deepEqual(partyNames(two, "left"), { left: "Tú", right: "CPU medio" });
});

test("where a list of players can be played: here, on the home network, or not on this page", () => {
  const solo = [human, cpu("easy"), cpu("hard")];
  for (const where of [{ networked: false }, { networked: true }]) {
    for (const math of [false, true]) {
      const plan = partyPlan(solo, { ...where, math });
      assert.equal(plan.how, "local", "one person and the computer: in this browser, wherever it is");
      assert.match(plan.note, /2 CPU/);
    }
  }
  // Several people: each on their own device, which takes the house's server.
  const people = [human, human, cpu("medium"), human];
  assert.equal(partyPlan(people, { networked: true, math: false }).how, "net");
  assert.match(partyPlan(people, { networked: true, math: true }).note, /su aparato/);
  const stuck = partyPlan(people, { networked: false, math: false });
  assert.equal(stuck.how, null);
  assert.match(stuck.note, /servidor de casa/);
  // Nobody but the computer: a duel to watch.
  const watched = partyPlan([cpu("easy"), cpu("hard")], { networked: false, math: true });
  assert.equal(watched.how, "local");
  assert.match(watched.note, /Solo CPU/);
});

test("on one device the person takes the first place, the others keeping their order", () => {
  assert.deepEqual(humanFirst([cpu("easy"), cpu("hard"), human, cpu("medium")]), [human, cpu("easy"), cpu("hard"), cpu("medium")]);
  assert.deepEqual(humanFirst([human, cpu("easy")]), [human, cpu("easy")]);
  assert.deepEqual(humanFirst([cpu("easy"), cpu("hard")]), [cpu("easy"), cpu("hard")]);
});

// (The user's, 2026-11-29, asked where several people play: "each on their
// own device, and two at the same keyboard too" -- the Duelo Matemático
// only: a song's keys are seven a player.)
test("two people can share a keyboard in a Duelo Matemático: on any page, and at home if they say so", () => {
  const pair = [human, cpu("easy"), human];
  assert.equal(canShare(pair, true), true);
  assert.equal(canShare(pair, false), false, "a musical duel's keys don't fit twice on a keyboard");
  assert.equal(canShare([human, human, human], true), false, "two, no more");
  assert.equal(canShare([human, cpu("easy")], true), false);
  // Away from home it is the only way for two.
  const here = partyPlan(pair, { networked: false, math: true });
  assert.equal(here.how, "shared");
  assert.match(here.note, /1 2 3 4/);
  assert.match(here.note, /7 8 9 0/);
  assert.equal(partyPlan(pair, { networked: false, math: false }).how, null);
  // At home: each on their own device unless they choose the one keyboard.
  assert.equal(partyPlan(pair, { networked: true, math: true }).how, "net");
  assert.equal(partyPlan(pair, { networked: true, math: true, sameKeyboard: true }).how, "shared");
  assert.equal(partyPlan(pair, { networked: true, math: false, sameKeyboard: true }).how, "net");
  // The two people take the first two places.
  assert.deepEqual(humansFirst([cpu("hard"), human, cpu("easy"), human]), [human, human, cpu("hard"), cpu("easy")]);
  assert.deepEqual(humansFirst([human, cpu("easy")]), [human, cpu("easy")]);
});
