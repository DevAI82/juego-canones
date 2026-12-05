import { test } from "node:test";
import assert from "node:assert/strict";
import { createHost } from "./host.js";
import { fogFromWire, isVisible } from "./fog.js";
import { GONE_AFTER } from "./versus.js";
import { reachesEntryRoad } from "./entryRoads.js";
import { LEVELS } from "./levels.js";
import { TOWER_TYPES } from "./tower.js";
import { createGameState, createSave } from "./simulate.js";
import { ROUND_TIME } from "./attack.js";
import { BUY_TIME_FIRST, ROUND_END_TIME, COMBAT_TIME } from "./duel.js";
import { fightChart, songList } from "./duelSongs.js";
import { HIT_WINDOW, questionOf } from "./duelRhythm.js";
import { QUIZ_LANES } from "./duelQuiz.js";

// A host with its saves in memory and a clock the test moves.
function setup(initial = null) {
  const saved = {};
  const writes = [];
  const store = {
    read: async () => JSON.parse(JSON.stringify(saved)),
    write: async (slot, save) => {
      saved[slot] = JSON.parse(JSON.stringify(save));
      writes.push(slot);
    },
  };
  let t = 1000;
  const host = createHost({ store, now: () => t, initial });
  const view = (player, info) => JSON.parse(host.viewJson(player, info));
  const run = (seconds, dt = 0.05) => {
    for (let s = 0; s < seconds - 1e-9; s += dt) {
      t += dt * 1000;
      host.tick(dt);
    }
  };
  return { host, view, run, saved, writes, clock: { get: () => t, set: (v) => (t = v), add: (ms) => (t += ms) } };
}

// A one-against-the-other game on level 2: A defends, B attacks.
async function versus() {
  const s = setup();
  assert.deepEqual(await s.host.act("A", { type: "newVersus", level: 2, side: "defense", money: "normal" }), { ok: true });
  assert.deepEqual(await s.host.act("B", { type: "join", side: "attack" }), { ok: true });
  return s;
}

const freeSlot = (level = 2) => LEVELS[level].buildSlots.find((sl) => !reachesEntryRoad(LEVELS[level], sl.x, sl.y, TOWER_TYPES.basic.range));

test("co-op at home, as before: a defence game anyone can play", async () => {
  const { host, view } = setup();
  const v = view("anyone");
  assert.equal(v.net.kind, "coop");
  assert.equal(v.state.mode, undefined);
  const slot = LEVELS[1].buildSlots[0];
  assert.equal((await host.act("X", { type: "place", towerType: "basic", x: slot.x, y: slot.y })).ok, true);
  assert.equal(view("Z").state.towers.length, 1);
  assert.deepEqual(await host.act("Y", { type: "restart", level: 3 }), { ok: true });
  assert.equal(view("Y").state.level, 3);
  assert.equal((await host.act("Y", { type: "buy", unitType: "soldier" })).reason, "not-your-side");
});

test("one against the other: the creator takes their side, the other tab joins the free one", async () => {
  const { host, view } = setup();
  await host.act("A", { type: "newVersus", level: 2, side: "attack", money: "hard" });
  let a = view("A");
  assert.equal(a.net.kind, "versus");
  assert.equal(a.net.you, "attack");
  assert.equal(a.net.sides.defense.taken, false);
  assert.equal(a.state.attack.defender, "player");
  assert.equal(a.state.economy.money, 450);
  assert.equal(a.state.towers.length, 0);
  const b = view("B");
  assert.equal(b.net.you, null);
  assert.equal(b.net.mayChange, false); // A is playing
  assert.deepEqual(await host.act("B", { type: "join", side: "attack" }), { ok: false, reason: "taken" });
  assert.deepEqual(await host.act("B", { type: "join", side: "defense" }), { ok: true });
  assert.equal(view("B").net.you, "defense");
  a = view("A");
  assert.deepEqual(a.net.sides.defense, { taken: true, connected: true, ready: false });
  assert.equal((await host.act("C", { type: "join", side: "defense" })).reason, "taken");
});

test("each tab acts only for its own side", async () => {
  const { host } = await versus();
  const slot = freeSlot();
  assert.equal((await host.act("B", { type: "place", towerType: "basic", x: slot.x, y: slot.y })).reason, "not-your-side");
  assert.equal((await host.act("A", { type: "buy", unitType: "soldier" })).reason, "not-your-side");
  assert.equal((await host.act("C", { type: "buy", unitType: "soldier" })).reason, "not-your-side");
  assert.equal((await host.act("A", { type: "place", towerType: "basic", x: slot.x, y: slot.y })).ok, true);
  assert.equal((await host.act("A", { type: "skip" })).reason, "wrong-game");
});

test("the attacker buys, upgrades, picks an entry and gives orders", async () => {
  const { host, view } = await versus();
  assert.equal((await host.act("B", { type: "buy", unitType: "soldier", count: 3 })).bought, 3);
  assert.equal((await host.act("B", { type: "upgradeUnit", unitType: "soldier", skill: "damage" })).ok, true);
  assert.equal((await host.act("B", { type: "entry", index: 1 })).ok, true);
  const units = view("B").state.enemies;
  assert.equal(units.length, 3);
  assert.equal(units[0].path, undefined); // routes stay on the server
  const ids = units.map((u) => u.id);
  assert.equal((await host.act("B", { type: "order", kind: "move", ids, x: 457, y: 191 })).ok, true);
  assert.equal((await host.act("B", { type: "order", kind: "enter", ids })).ok, true);
  assert.equal(host.state.enemies[0].order.kind, "enter");
  assert.equal((await host.act("B", { type: "order", kind: "stop", ids })).ok, true);
  assert.equal((await host.act("B", { type: "order", kind: "dance", ids })).reason, "unknown-order");
});

test("both get ready, the round starts, and its clock runs", async () => {
  const { host, view, run } = await versus();
  assert.equal((await host.act("A", { type: "ready" })).started, false);
  assert.equal(view("B").net.sides.defense.ready, true);
  assert.equal((await host.act("B", { type: "ready" })).started, true);
  run(2);
  const v = view("A");
  assert.equal(v.state.attack.phase, "battle");
  assert.ok(v.state.attack.roundLeft < ROUND_TIME - 1.5);
  assert.equal((await host.act("C", { type: "ready" })).reason, "not-seated");
});

test("the attacker's fog arrives in a form the browser turns back into the same fog", async () => {
  const { host, view } = await versus();
  await host.act("B", { type: "buy", unitType: "motorcycle" });
  const wire = view("B").state.attack.fog;
  assert.equal(typeof wire.explored, "string");
  const fog = fogFromWire(wire);
  const u = host.state.enemies[0];
  assert.equal(isVisible(fog, u.x, u.y), true);
  assert.equal(isVisible(fog, u.x, u.y), isVisible(host.state.attack.fog, u.x, u.y));
});

test("an attacker on a phone: the server sends their army in", async () => {
  const { host, view, run } = await versus();
  view("B", { auto: true });
  await host.act("B", { type: "buy", unitType: "soldier", count: 4 });
  await host.act("A", { type: "ready" });
  await host.act("B", { type: "ready" });
  view("A");
  view("B", { auto: true });
  run(0.5);
  assert.ok(host.state.enemies.length > 0);
  assert.ok(host.state.enemies.every((u) => u.order?.kind === "enter"));
});

test("an attacker with the mouse: nothing moves on its own", async () => {
  const { host, view, run } = await versus();
  view("B", { auto: false });
  await host.act("B", { type: "buy", unitType: "soldier", count: 4 });
  await host.act("A", { type: "ready" });
  await host.act("B", { type: "ready" });
  run(0.5);
  assert.ok(host.state.enemies.every((u) => !u.order));
});

test("a player gone mid-round pauses the game, theirs to resume when back", async () => {
  const { host, view, run } = await versus();
  await host.act("A", { type: "ready" });
  await host.act("B", { type: "ready" });
  // A keeps asking for news; B's tab goes quiet
  for (let i = 0; i < 60; i++) {
    view("A");
    run(0.1);
  }
  const a = view("A");
  assert.equal(a.state.paused, true);
  assert.equal(a.net.pausedBy, "attack");
  assert.equal(a.net.gone, "attack");
  assert.equal(a.net.sides.attack.connected, false);
  // B reloads: same id, same side; the game waits for B
  view("B");
  assert.equal((await host.act("A", { type: "pause", on: false })).reason, "not-yours");
  assert.deepEqual(await host.act("B", { type: "pause", on: false }), { ok: true });
  assert.equal(host.state.paused, false);
});

test("either player pauses for both; the menu says which it wants", async () => {
  const { host } = await versus();
  await host.act("A", { type: "ready" });
  await host.act("B", { type: "ready" });
  assert.deepEqual(await host.act("A", { type: "pause" }), { ok: true });
  assert.equal(host.state.paused, true);
  assert.equal((await host.act("B", { type: "pause" })).reason, "not-yours"); // ⏸ again: a resume, not B's
  assert.deepEqual(await host.act("A", { type: "pause", on: true }), { ok: true }); // still paused
  assert.deepEqual(await host.act("A", { type: "pause", on: false }), { ok: true });
  assert.equal(host.state.paused, false);
  assert.equal((await host.act("C", { type: "pause" })).reason, "not-seated");
});

test("autosaves as the preparation and each round start; a save asked for mid-round waits for the next", async () => {
  const { host, run, writes, saved } = await versus();
  run(0.05);
  assert.deepEqual(writes, ["auto"]);
  assert.equal(saved.auto.defender, "player");
  await host.act("A", { type: "ready" });
  await host.act("B", { type: "ready" });
  for (let i = 0; i < 40; i++) {
    host.viewJson("A");
    host.viewJson("B");
    run(0.25);
  }
  assert.deepEqual(await host.act("B", { type: "save", slot: 2 }), { ok: true, queued: true });
  for (let i = 0; i < 220; i++) {
    host.viewJson("A");
    host.viewJson("B");
    run(0.25);
  }
  assert.equal(host.state.attack.round, 2);
  assert.ok(writes.filter((s) => s === "auto").length >= 3);
  assert.equal(saved[2].round, 2);
  assert.equal((await host.act("C", { type: "save", slot: 1 })).reason, "not-seated");
});

test("loading a one-against-the-other save: who was playing keeps their side", async () => {
  const { host, view } = await versus();
  assert.deepEqual(await host.act("B", { type: "save", slot: 1 }), { ok: true, queued: false });
  await host.act("B", { type: "buy", unitType: "tank" });
  assert.deepEqual(await host.act("A", { type: "load", slot: 1 }), { ok: true });
  assert.equal(view("A").net.you, "defense");
  assert.equal(view("B").net.you, "attack");
  assert.equal(host.state.enemies.length, 0);
  assert.equal(host.state.paused, true);
});

test("the server restarted on a one-against-the-other game: both sides free to join", async () => {
  const first = await versus();
  await first.host.act("B", { type: "save", slot: 1 });
  const { restoreGameSave } = await import("./modes.js");
  const { host, view } = setup(restoreGameSave(first.saved[1]));
  const v = view("A");
  assert.equal(v.net.kind, "versus");
  assert.equal(v.net.you, null);
  assert.deepEqual(v.net.sides.defense, { taken: false, connected: false, ready: false });
  assert.equal(v.net.mayChange, true);
  assert.deepEqual(await host.act("B", { type: "join", side: "attack" }), { ok: true });
});

test("a third device can't start or load a game while the players are there; once they've gone, it can", async () => {
  const { host, clock, saved } = await versus();
  saved[3] = createSave(createGameState(1));
  assert.equal((await host.act("C", { type: "restart", level: 1 })).reason, "game-in-progress");
  assert.equal((await host.act("C", { type: "newVersus", level: 1, side: "attack" })).reason, "game-in-progress");
  assert.equal((await host.act("C", { type: "load", slot: 3 })).reason, "game-in-progress");
  clock.add(GONE_AFTER + 1000);
  assert.deepEqual(await host.act("C", { type: "load", slot: 3 }), { ok: true });
  assert.equal(host.state.mode, undefined);
});

test("a rematch: the same map and money, each player on the other side, in preparation", async () => {
  const { host, view } = await versus();
  assert.equal((await host.act("A", { type: "rematch" })).reason, "not-over");
  host.state.gameOver = true;
  host.state.attack.winner = "attacker";
  assert.deepEqual(await host.act("A", { type: "rematch" }), { ok: true });
  const a = view("A");
  assert.equal(a.net.you, "attack");
  assert.equal(view("B").net.you, "defense");
  assert.equal(a.state.level, 2);
  assert.equal(a.state.attack.difficulty, "normal");
  assert.equal(a.state.attack.phase, "prep");
  assert.equal(a.state.gameOver, false);
});

test("an attack against the computer is solo only: its save doesn't load here", async () => {
  const { createAttackState, createAttackSave } = await import("./attack.js");
  const { host, saved } = setup();
  saved[1] = createAttackSave(createAttackState(2, "normal"));
  assert.equal((await host.act("X", { type: "load", slot: 1 })).reason, "solo-only");
});

// ------------------------------------------------------------ a duel between two players
// (docs/2026-11-22-duelo-design.md §11.)

// A duel in arena 2 that A created (the left side) and B joined.
async function duel() {
  const s = setup();
  assert.deepEqual(await s.host.act("A", { type: "newDuel", arena: 2 }), { ok: true });
  assert.deepEqual(await s.host.act("B", { type: "join", side: "right" }), { ok: true });
  return s;
}

// Both say «¡Listo!» and the fight is run to its result.
async function playRound(s) {
  assert.deepEqual(await s.host.act("A", { type: "duelReady" }), { ok: true });
  assert.deepEqual(await s.host.act("B", { type: "duelReady" }), { ok: true });
  for (let guard = 0; guard < 400 && s.view("A").state.phase === "combat"; guard++) {
    s.view("B");
    s.run(0.25);
  }
}

test("a duel waits for its second player: the creator is the left side and can shop, the clock stands still", async () => {
  const { host, view, run } = setup();
  assert.deepEqual(await host.act("A", { type: "newDuel", arena: 2 }), { ok: true });
  let v = view("A");
  assert.equal(v.net.kind, "duel");
  assert.equal(v.net.you, "left");
  assert.equal(v.net.waiting, true);
  assert.equal(v.net.sides.left.connected, true);
  assert.equal(v.net.sides.right.connected, false);
  assert.equal(v.state.mode, "duel");
  assert.equal(v.state.arena, 2);
  assert.equal(v.state.timed, true);
  assert.equal(v.state.sides.left.money, 100);
  assert.equal(v.state.sides.right.money, 100);

  assert.equal((await host.act("A", { type: "duelBuy", unitType: "tank" })).ok, true);
  run(3);
  v = view("A");
  assert.equal(v.state.clock, BUY_TIME_FIRST, "nobody's time runs while waiting");
  assert.equal(v.state.sides.left.army.length, 1);

  // Somebody else at home: no side yet, the right one free, neither army shown.
  const other = view("B");
  assert.equal(other.net.you, null);
  assert.equal(other.state.sides.left.army.length, 0);

  assert.deepEqual(await host.act("B", { type: "join", side: "left" }), { ok: false, reason: "taken" });
  assert.deepEqual(await host.act("B", { type: "join", side: "right" }), { ok: true });
  assert.equal(view("B").net.you, "right");
  assert.equal(view("A").net.waiting, false);
  run(2);
  view("B");
  assert.ok(view("A").state.clock <= BUY_TIME_FIRST - 1.9, "now it runs");
});

test("each player shops for their own side only, and doesn't see the other's shopping", async () => {
  const s = await duel();
  const { host, view } = s;
  assert.equal((await host.act("A", { type: "duelBuy", unitType: "tank" })).ok, true);
  assert.equal((await host.act("B", { type: "duelBuy", unitType: "rocket" })).ok, true);
  assert.equal((await host.act("B", { type: "duelUpgrade", unitType: "rocket", skill: "range" })).ok, true);

  const a = view("A");
  assert.equal(a.state.sides.left.army.length, 1);
  assert.equal(a.state.sides.left.money, 50);
  assert.deepEqual(a.state.sides.right.army, []);
  assert.equal(a.state.sides.right.money, 100);
  const b = view("B");
  assert.equal(b.state.sides.right.army[0].type, "rocket");
  assert.equal(b.state.sides.right.upgrades.rocket.range, 1);
  assert.deepEqual(b.state.sides.left.army, []);

  // Moving and selling, by the unit's id; never the other side's unit.
  const tank = a.state.sides.left.army[0];
  assert.deepEqual(await host.act("A", { type: "duelMove", id: tank.id, x: 200, y: 300 }), { ok: true });
  assert.deepEqual(await host.act("B", { type: "duelMove", id: tank.id, x: 900, y: 300 }), { ok: false, reason: "unit" });
  assert.deepEqual(await host.act("B", { type: "duelSell", id: tank.id }), { ok: false, reason: "unit" });
  assert.deepEqual(await host.act("A", { type: "duelMove", id: tank.id, x: 900, y: 300 }), { ok: false, reason: "zone" });
  const moved = view("A").state.sides.left.army[0];
  assert.deepEqual({ x: moved.x, y: moved.y }, { x: 200, y: 300 });
  assert.deepEqual(await host.act("A", { type: "duelSell", id: tank.id }), { ok: true, refund: 50 });

  // A third device plays no side.
  assert.deepEqual(await host.act("C", { type: "duelBuy", unitType: "soldier" }), { ok: false, reason: "not-seated" });
  assert.deepEqual(await host.act("C", { type: "duelReady" }), { ok: false, reason: "not-seated" });
  // And a duel's actions mean nothing in another game.
  const coop = setup();
  assert.deepEqual(await coop.host.act("A", { type: "duelBuy", unitType: "soldier" }), { ok: false, reason: "wrong-game" });
});

test("the fight starts when both are ready, and then nothing is hidden", async () => {
  const s = await duel();
  const { host, view } = s;
  await host.act("A", { type: "duelBuy", unitType: "tank" });
  await host.act("B", { type: "duelBuy", unitType: "buggy" });
  assert.deepEqual(await host.act("A", { type: "duelReady" }), { ok: true });
  assert.equal(view("B").state.sides.left.ready, true);
  assert.equal(view("B").state.phase, "buy");
  // Taking it back, and saying it again.
  assert.deepEqual(await host.act("A", { type: "duelReady", on: false }), { ok: true });
  assert.equal(view("B").state.sides.left.ready, false);
  await playRound(s);

  const v = view("B");
  assert.equal(v.state.phase, "roundEnd");
  assert.equal(v.state.units.length, 2);
  assert.equal(v.state.lastRound.winner, "left");
  assert.deepEqual(v.state.wins, { left: 1, right: 0 });
  assert.equal(v.state.sides.left.army.length, 1, "after the fight the armies are no secret");
});

test("the purchase has its clock between two players", async () => {
  const s = await duel();
  await s.host.act("A", { type: "duelBuy", unitType: "tank" });
  await s.host.act("B", { type: "duelBuy", unitType: "tank" });
  for (let i = 0; i < BUY_TIME_FIRST + 1; i++) {
    s.view("A");
    s.view("B");
    s.run(1);
  }
  assert.notEqual(s.view("A").state.phase, "buy", "the time ran out: the fight started by itself");
});

test("a side gone pauses the duel, and it carries on when that side is back", async () => {
  const s = await duel();
  const { host, view, run, clock } = s;
  await host.act("A", { type: "duelBuy", unitType: "tank" });
  run(1);
  view("A");
  view("B");
  const before = view("A").state.clock;
  // B's tab stops asking for news.
  for (let i = 0; i < 8; i++) {
    view("A");
    run(1);
  }
  let v = view("A");
  assert.equal(v.state.paused, true);
  assert.equal(v.net.gone, "right");
  assert.ok(v.state.clock > before - 7, "the clock stopped when the side went");
  const stopped = v.state.clock;
  run(3);
  assert.equal(view("A").state.clock, stopped);
  // A can't simply carry on without B...
  assert.deepEqual(await host.act("A", { type: "pause", on: false }), { ok: true });
  // ...(the pause was the gone side's: with it away, the one left may lift it)
  assert.equal(view("A").state.paused, false);

  // Gone again, and back: it carries on by itself.
  for (let i = 0; i < 8; i++) {
    view("A");
    run(1);
  }
  assert.equal(view("A").state.paused, true);
  clock.add(50);
  assert.equal(view("B").net.you, "right", "the tab is known again");
  view("A");
  run(0.2);
  v = view("A");
  assert.equal(v.state.paused, false);
  assert.equal(v.net.gone, null);
});

test("either player can pause a duel, and only they carry on", async () => {
  const s = await duel();
  const { host, view, run } = s;
  assert.deepEqual(await host.act("B", { type: "pause", on: true }), { ok: true });
  assert.equal(view("A").net.pausedBy, "right");
  const stopped = view("A").state.clock;
  view("B");
  run(2);
  assert.equal(view("A").state.clock, stopped);
  view("B");
  assert.deepEqual(await host.act("A", { type: "pause", on: false }), { ok: false, reason: "not-yours" });
  assert.deepEqual(await host.act("B", { type: "pause", on: false }), { ok: true });
  assert.equal(view("A").state.paused, false);
  // A third device can't.
  assert.deepEqual(await host.act("C", { type: "pause", on: true }), { ok: false, reason: "not-seated" });
});

test("a duel is played to three rounds; a rematch keeps the sides and starts level", async () => {
  const s = await duel();
  const { host, view, run } = s;
  await host.act("A", { type: "duelBuy", unitType: "tank" });
  await host.act("A", { type: "duelBuy", unitType: "tank" });
  await host.act("B", { type: "duelBuy", unitType: "soldier" });
  assert.deepEqual(await host.act("A", { type: "rematch" }), { ok: false, reason: "not-over" });
  for (let round = 0; round < 5 && view("A").state.phase !== "over"; round++) {
    await playRound(s);
    for (let guard = 0; guard < 40 && view("A").state.phase === "roundEnd"; guard++) {
      view("B");
      run(0.25);
    }
  }
  const end = view("B");
  assert.equal(end.state.phase, "over");
  assert.equal(end.state.winner, "left");
  assert.equal(end.state.sides.left.xp, 30, "what each side destroyed, for its player's profile");

  assert.deepEqual(await host.act("C", { type: "rematch" }), { ok: false, reason: "not-seated" });
  assert.deepEqual(await host.act("B", { type: "rematch" }), { ok: true });
  const again = view("A");
  assert.equal(again.net.you, "left");
  assert.equal(view("B").net.you, "right");
  assert.equal(again.state.phase, "buy");
  assert.equal(again.state.round, 1);
  assert.equal(again.state.arena, 2);
  assert.deepEqual(again.state.wins, { left: 0, right: 0 });
  assert.equal(again.state.sides.left.money, 100);
  assert.deepEqual(again.state.sides.left.army, []);
  assert.notEqual(again.state.rng, end.state.rng, "another duel, other dice");
  assert.equal(again.net.waiting, false);
});

test("a duel isn't saved, and a third device can't take the game from its two players", async () => {
  const s = await duel();
  const { host, view, run, writes } = s;
  await host.act("A", { type: "duelBuy", unitType: "tank" });
  for (let i = 0; i < 4; i++) {
    view("A");
    view("B");
    run(1);
  }
  assert.deepEqual(writes, [], "no autosave of a duel");
  assert.deepEqual(await host.act("A", { type: "save", slot: 1 }), { ok: false, reason: "duel" });
  assert.deepEqual(await host.act("C", { type: "restart", level: 1 }), { ok: false, reason: "game-in-progress" });
  assert.deepEqual(await host.act("C", { type: "newDuel", arena: 1 }), { ok: false, reason: "game-in-progress" });
  assert.equal(view("C").net.mayChange, false);
  // One of the two can: back to defending together.
  assert.deepEqual(await host.act("B", { type: "restart", level: 1 }), { ok: true });
  assert.equal(view("A").net.kind, "coop");
});

test("an arena that isn't one is the first", async () => {
  const { host, view } = setup();
  await host.act("A", { type: "newDuel", arena: 99 });
  assert.equal(view("A").state.arena, 1);
});

// ------------------------------------------------------------ a musical duel between two players
// (The user's, 2026-11-26: one on the PC, the other on a phone. The fight
// is duelRhythm.js's; the house's server holds it as it does any duel.)

async function musicalDuel() {
  const s = setup();
  assert.deepEqual(await s.host.act("A", { type: "newDuel", arena: 1, musical: true }), { ok: true });
  assert.deepEqual(await s.host.act("B", { type: "join", side: "right" }), { ok: true });
  return s;
}
// s into its song a musical duel's fight is, as a tab is told.
const songAt = (v) => v.state.musical.time + v.state.acc;
function runToSong(s, t) {
  for (let guard = 0; songAt(s.view("A")) < t - 0.03; guard++) {
    assert.ok(guard < 5000 && s.view("B").state.phase === "combat", `the fight never got to ${t} s`);
    s.run(0.05);
  }
}

test("a musical duel between two players: a song of the set, both sides played by people, and time for their keys to arrive", async () => {
  const s = await musicalDuel();
  const v = s.view("A");
  assert.equal(v.net.kind, "duel");
  assert.equal(v.state.mode, "duel");
  assert.ok(songList().includes(v.state.musical.song));
  assert.deepEqual(v.state.musical.bots, {});
  assert.ok(v.state.musical.slack >= 0.25, "more than a wifi's delay and a browser's news apart");
  assert.equal(s.view("B").state.musical.song, v.state.musical.song, "the same song for both");
  // An ordinary duel is as it was.
  assert.equal((await duel()).view("A").state.musical, undefined);
});

test("its fight goes by the server's clock, and a key is judged by when its player pressed it", async () => {
  const s = await musicalDuel();
  const { host, view, run } = s;
  for (const player of ["A", "B"]) {
    for (let i = 0; i < 2; i++) assert.equal((await host.act(player, { type: "duelBuy", unitType: "tank" })).ok, true);
  }
  assert.deepEqual(await host.act("A", { type: "duelKey", lane: "up", at: 0 }), { ok: false, reason: "phase" }, "no keys while shopping");
  assert.deepEqual(await host.act("A", { type: "duelReady" }), { ok: true });
  assert.deepEqual(await host.act("B", { type: "duelReady" }), { ok: true });
  assert.equal(view("A").state.phase, "combat");
  const chart = fightChart(view("A").state.musical.song);
  const start = songAt(view("A"));
  const first = chart.notes.find((note) => note.t >= start + 2);
  run(0.5);
  assert.ok(songAt(view("A")) > start + 0.4, "the music's time passes on the server");

  // A's key arrives 0.2 s after it was pressed, on the dot.
  runToSong(s, first.t + 0.2);
  assert.deepEqual(await host.act("C", { type: "duelKey", lane: first.lane, at: first.t }), { ok: false, reason: "not-seated" });
  const pressed = await host.act("A", { type: "duelKey", lane: first.lane, at: first.t });
  assert.equal(pressed.ok, true);
  assert.equal(pressed.hit, true);
  assert.equal(view("B").state.musical.tally.left.hits, 1);
  assert.deepEqual(await host.act("A", { type: "duelKeyUp", lane: first.lane, at: first.t + 0.1 }), { ok: true, held: first.hold > 0 ? false : null });

  // B let it go by: A's army fires.
  runToSong(s, first.t + HIT_WINDOW + view("A").state.musical.slack + 0.2);
  const after = view("A").state;
  assert.equal(after.musical.tally.right.hits, 0);
  assert.ok(after.musical.tally.right.misses >= 1);
  const hurt = (side) => after.units.filter((u) => u.side === side).some((u) => u.hp < u.maxHp);
  assert.equal(hurt("right"), true);

  // A pause stops the keys too.
  assert.deepEqual(await host.act("B", { type: "pause", on: true }), { ok: true });
  assert.deepEqual(await host.act("A", { type: "duelKey", lane: "up", at: songAt(view("A")) }), { ok: false, reason: "paused" });
  const stopped = songAt(view("A"));
  run(1);
  assert.equal(songAt(view("A")), stopped);

  // And an ordinary duel has no keys.
  const plain = await duel();
  await plain.host.act("A", { type: "duelBuy", unitType: "tank" });
  await plain.host.act("B", { type: "duelBuy", unitType: "tank" });
  await plain.host.act("A", { type: "duelReady" });
  await plain.host.act("B", { type: "duelReady" });
  assert.deepEqual(await plain.host.act("A", { type: "duelKey", lane: "up", at: 1 }), { ok: false, reason: "phase" });
});

test("a musical duel's rematch is musical too, to another song", async () => {
  const s = await musicalDuel();
  const { host, view, run } = s;
  for (let i = 0; i < 3; i++) await host.act("A", { type: "duelBuy", unitType: "tank" });
  await host.act("B", { type: "duelBuy", unitType: "soldier" });
  // Nobody plays a key: the bigger army wins every round.
  for (let round = 0; round < 5 && view("A").state.phase !== "over"; round++) {
    await playRound(s);
    for (let guard = 0; guard < 40 && view("A").state.phase === "roundEnd"; guard++) {
      view("B");
      run(0.25);
    }
  }
  const end = view("A").state;
  assert.equal(end.phase, "over");
  assert.equal(end.winner, "left");
  assert.deepEqual(await host.act("B", { type: "rematch" }), { ok: true });
  const again = view("A").state;
  assert.equal(again.phase, "buy");
  assert.ok(again.musical, "still a musical duel");
  assert.ok(again.musical.slack > 0);
  if (songList().length > 1) assert.notEqual(again.musical.song, end.musical.song);
});

// ------------------------------------------------------------ a Duelo Matemático between two players
// (The musical duel with questions for keys: duelQuiz.js.)

test("a Duelo Matemático between two players: each answers their own questions, and a rematch is one too", async () => {
  const s = setup();
  const { host, view, run } = s;
  assert.deepEqual(await host.act("A", { type: "newDuel", arena: 1, musical: true, math: true }), { ok: true });
  assert.deepEqual(await host.act("B", { type: "join", side: "right" }), { ok: true });
  let v = view("A").state;
  assert.equal(typeof v.musical.quiz.seed, "number");
  assert.ok(songList().includes(v.musical.song), "a song plays under it");
  assert.ok(v.musical.slack > 0);
  for (let i = 0; i < 2; i++) await host.act("A", { type: "duelBuy", unitType: "tank" });
  await host.act("B", { type: "duelBuy", unitType: "soldier" });
  await host.act("A", { type: "duelReady" });
  await host.act("B", { type: "duelReady" });
  run(0.2);
  v = view("A").state;
  assert.equal(v.phase, "combat");
  const asked = v.musical.asks.left[0];
  assert.deepEqual(await host.act("A", { type: "duelKey", lane: "1", at: asked.open - 1 }), { ok: false, reason: "nothing" });
  // On to the question; A answers right, B wrong.
  for (let guard = 0; songAt(view("A")) < asked.open + 1; guard++) {
    assert.ok(guard < 2000);
    view("B");
    run(0.05);
  }
  v = view("A").state;
  const mine = questionOf(v.musical, v.musical.asks.left[0]);
  const theirs = questionOf(v.musical, v.musical.asks.right[0]);
  const answered = await host.act("A", { type: "duelKey", lane: mine.lane, at: songAt(view("A")) });
  assert.equal(answered.hit, true);
  const failed = await host.act("B", { type: "duelKey", lane: QUIZ_LANES.find((lane) => lane !== theirs.lane), at: songAt(view("B")) });
  assert.equal(failed.ok && !failed.hit, true);
  run(0.2);
  v = view("B").state;
  assert.equal(v.musical.tally.left.hits, 1);
  assert.equal(v.musical.tally.right.misses, 1);
  assert.equal(v.musical.asks.left.length, 2);
  // (B's one soldier didn't stand two tanks' volley: the round is A's.)
  assert.equal(v.lastRound.winner, "left");

  // To the end, nobody answering: A's army is the bigger.
  for (let round = 0; round < 6 && view("A").state.phase !== "over"; round++) {
    for (let guard = 0; guard < 40 && view("A").state.phase === "roundEnd"; guard++) {
      view("B");
      run(0.25);
    }
    if (view("A").state.phase === "over") break;
    await playRound(s);
    for (let guard = 0; guard < 40 && view("A").state.phase === "roundEnd"; guard++) {
      view("B");
      run(0.25);
    }
  }
  assert.equal(view("A").state.phase, "over");
  assert.deepEqual(await host.act("B", { type: "rematch" }), { ok: true });
  const again = view("A").state;
  assert.ok(again.musical.quiz, "still a Duelo Matemático");
  assert.notEqual(again.musical.quiz.seed, v.musical.quiz.seed, "with other questions");
  // And a musical duel is still one of keys.
  assert.equal((await musicalDuel()).view("A").state.musical.quiz, undefined);
});

// ------------------------------------------------------------ a duel of three or four
// (The user's, 2026-11-29: up to four players, each a person on their own
// device or the CPU at a level -- duelParty.js.)

test("a duel of four on the home network: people take the free seats, the computer shops by itself, and each plays their own side", async () => {
  const s = setup();
  const { host, view, run } = s;
  const players = [{ kind: "human" }, { kind: "cpu", level: "easy" }, { kind: "human" }, { kind: "cpu", level: "hard" }];
  assert.deepEqual(await host.act("A", { type: "newDuel", arena: 1, musical: true, math: true, players }), { ok: true });
  let v = view("A");
  assert.equal(v.net.kind, "duel");
  assert.equal(v.net.you, "left");
  assert.deepEqual(Object.keys(v.net.sides), ["left", "third"], "the seats are the people's");
  assert.equal(v.net.waiting, true);
  assert.deepEqual(v.state.order, ["left", "right", "third", "fourth"]);
  assert.deepEqual(v.state.musical.cpus, { right: "easy", fourth: "hard" });
  assert.equal(v.state.sides.right.ready && v.state.sides.fourth.ready, true, "the computer has shopped");
  // The computer's sides aren't seats; the free one is the other person's.
  assert.equal((await host.act("B", { type: "join", side: "right" })).ok, false);
  assert.deepEqual(await host.act("B", { type: "join", side: "third" }), { ok: true });
  assert.equal(view("B").net.you, "third");
  assert.equal(view("A").net.waiting, false);
  assert.equal((await host.act("C", { type: "join", side: "third" })).ok, false, "taken");
  // Each shops for their own side, and the fight waits for both people.
  assert.equal((await host.act("A", { type: "duelBuy", unitType: "tank" })).ok, true);
  assert.equal((await host.act("B", { type: "duelBuy", unitType: "tank" })).ok, true);
  assert.deepEqual(await host.act("A", { type: "duelReady" }), { ok: true });
  assert.equal(view("A").state.phase, "buy");
  assert.deepEqual(await host.act("B", { type: "duelReady" }), { ok: true });
  run(0.2);
  v = view("B");
  assert.equal(v.state.phase, "combat");
  assert.equal(new Set(v.state.units.map((u) => u.side)).size, 4);
  // B answers its own question.
  const asked = v.state.musical.asks.third[0];
  for (let guard = 0; songAt(view("A")) < asked.open + 1; guard++) {
    assert.ok(guard < 2000);
    view("B");
    run(0.05);
  }
  v = view("B");
  const question = questionOf(v.state.musical, v.state.musical.asks.third[0]);
  assert.equal((await host.act("B", { type: "duelKey", lane: question.lane, at: songAt(v) })).hit, true);
  run(0.1);
  assert.equal(view("A").state.musical.tally.third.hits, 1);
  assert.equal(view("A").state.musical.tally.left.hits, 0);
});

test("the next round's shopping is the computer's too, and a rematch is of the same players", async () => {
  const s = setup();
  const { host, view, run } = s;
  const players = [{ kind: "human" }, { kind: "human" }, { kind: "cpu", level: "medium" }];
  await host.act("A", { type: "newDuel", arena: 1, musical: true, players });
  await host.act("B", { type: "join", side: "right" });
  await host.act("A", { type: "duelBuy", unitType: "soldier" });
  await host.act("B", { type: "duelBuy", unitType: "soldier" });
  for (let round = 0; round < 8 && view("A").state.phase !== "over"; round++) {
    for (let guard = 0; guard < 60 && view("A").state.phase === "roundEnd"; guard++) {
      view("B");
      run(0.25);
    }
    if (view("A").state.phase === "over") break;
    assert.equal(view("A").state.sides.third.ready, true, `round ${view("A").state.round}: the computer is ready`);
    await playRound(s);
  }
  const end = view("A").state;
  assert.equal(end.phase, "over");
  assert.deepEqual(await host.act("B", { type: "rematch" }), { ok: true });
  const again = view("A").state;
  assert.deepEqual(again.order, ["left", "right", "third"]);
  assert.deepEqual(again.musical.cpus, { third: "medium" });
  assert.equal(again.phase, "buy");
  assert.equal(again.sides.third.ready, true);
  assert.equal(view("B").net.you, "right");
});

// (The user's, 2026-11-29: the duel itself for up to four as well, each a
// person on their own device or the CPU at a level.)
test("the duel itself among several on the home network: ground of their own, the computer's sides shop, the fight waits for the people", async () => {
  const s = setup();
  const { host, view, run } = s;
  const players = [{ kind: "human" }, { kind: "cpu", level: "hard" }, { kind: "human" }];
  assert.deepEqual(await host.act("A", { type: "newDuel", arena: 4, players }), { ok: true });
  let v = view("A");
  assert.equal(v.net.kind, "duel");
  assert.equal(v.net.you, "left");
  assert.deepEqual(Object.keys(v.net.sides), ["left", "third"], "the seats are the people's");
  assert.equal(v.net.waiting, true);
  assert.equal(v.state.musical, undefined);
  assert.equal(v.state.arena, 4);
  assert.deepEqual(v.state.order, ["left", "right", "third"]);
  assert.deepEqual(v.state.cpus, { right: "hard" });
  assert.deepEqual(Object.keys(v.state.zones), ["left", "right", "third"]);
  assert.equal(v.state.sides.right.ready, true, "the computer has shopped");
  assert.equal(v.state.sides.right.army.length, 0, "and nobody sees what it bought until the fight");
  assert.deepEqual(await host.act("B", { type: "join", side: "third" }), { ok: true });
  assert.equal(view("A").net.waiting, false);
  // Each on their own ground.
  const bought = await host.act("B", { type: "duelBuy", unitType: "tank" });
  assert.equal(bought.ok, true);
  const mine = view("B").state.zones.third;
  const theirs = view("B").state.zones.left;
  assert.ok(bought.unit.x > mine.x0 && bought.unit.x < mine.x1 && bought.unit.y > mine.y0 && bought.unit.y < mine.y1);
  assert.deepEqual(await host.act("B", { type: "duelMove", id: bought.unit.id, x: (theirs.x0 + theirs.x1) / 2, y: (theirs.y0 + theirs.y1) / 2 }), { ok: false, reason: "zone" });
  assert.equal((await host.act("A", { type: "duelBuy", unitType: "tank" })).ok, true);
  assert.deepEqual(await host.act("A", { type: "duelReady" }), { ok: true });
  assert.equal(view("A").state.phase, "buy");
  assert.deepEqual(await host.act("B", { type: "duelReady" }), { ok: true });
  run(0.2);
  v = view("A");
  assert.equal(v.state.phase, "combat");
  assert.equal(new Set(v.state.units.map((u) => u.side)).size, 3);
  // The round over, the computer shops again by itself.
  for (let guard = 0; view("A").state.phase !== "buy" || view("A").state.round < 2; guard++) {
    assert.ok(guard < 4000, "the second round never came");
    view("B");
    run(0.1);
  }
  run(0.2);
  assert.equal(view("A").state.sides.right.ready, true);
  assert.equal(view("A").state.round, 2);
});

// (The user's, 2026-12-05: by teams too, and each player's colour.)
test("a duel by teams on the home network: two against two, each in the colour they chose, and so again in a rematch", async () => {
  const s = setup();
  const { host, view, run } = s;
  const players = [
    { kind: "human", color: "gold" },
    { kind: "cpu", level: "easy", color: "green" },
    { kind: "human", color: "red" },
    { kind: "cpu", level: "easy", color: "blue" },
  ];
  assert.deepEqual(await host.act("A", { type: "newDuel", arena: 1, players, teams: true }), { ok: true });
  assert.deepEqual(await host.act("B", { type: "join", side: "third" }), { ok: true });
  let v = view("B");
  assert.deepEqual(v.state.teams, { left: 0, right: 1, third: 0, fourth: 1 });
  assert.deepEqual(v.state.colors, { left: "gold", right: "green", third: "red", fourth: "blue" });
  assert.equal(v.net.you, "third");
  // The two people are a team: with a rocket truck and a tank each against the easy computer's, they take the duel.
  for (let guard = 0; view("A").state.phase !== "over"; guard++) {
    assert.ok(guard < 20000, "the duel never ended");
    v = view("A");
    view("B");
    if (v.state.phase === "buy" && !v.state.sides.left.ready) {
      for (const who of ["A", "B"]) {
        await host.act(who, { type: "duelBuy", unitType: "rocket" });
        await host.act(who, { type: "duelBuy", unitType: "tank" });
        await host.act(who, { type: "duelReady" });
      }
    }
    run(0.1);
  }
  v = view("B");
  assert.equal(v.state.winners.length, 2);
  assert.equal(v.state.wins[v.state.winners[0]], 3);
  assert.deepEqual(await host.act("B", { type: "rematch" }), { ok: true });
  v = view("A");
  assert.equal(v.state.phase, "buy");
  assert.deepEqual(v.state.teams, { left: 0, right: 1, third: 0, fourth: 1 });
  assert.deepEqual(v.state.colors, { left: "gold", right: "green", third: "red", fourth: "blue" });
});
