// The duel itself -- armies that fight by themselves -- among up to four,
// everybody against everybody (the user's, 2026-11-29: "in the duel mode
// too, up to four players, all against all, as in the Duelo Matemático and
// the musical one... and the CPU's level to choose").
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  START_MONEY,
  UNIT_CAP,
  COMBAT_TIME,
  STEP,
  DUEL_UNITS,
  sidesOf,
  zoneOf,
  createDuelState,
  buyUnit,
  moveUnit,
  canPlace,
  setReady,
  stepDuel,
  duelView,
} from "./duel.js";
import { ARENA, ZONES, DUEL_ARENAS, ownZones } from "./duelArenas.js";
import { playTurn, gradeStart, DUEL_GRADES } from "./duelAI.js";
import { createPartyDuel, cpusShop, cpusOf, partyOf, partyNames, DUEL_LEVELS, createLeagueDuel, leagueShop } from "./duelParty.js";
import { duelHint, duelScores } from "./duelUI.js";

const human = { kind: "human" };
const cpu = (level) => ({ kind: "cpu", level });
const middle = (z) => ({ x: (z.x0 + z.x1) / 2, y: (z.y0 + z.y1) / 2 });
const apart = (a, b) => a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;

test("three or four armies have ground of their own: zones of one size, apart, as far from one another", () => {
  assert.equal(ownZones(["left", "right"]), null, "two keep the arena's two halves");
  for (const order of [["left", "right", "third"], ["left", "right", "third", "fourth"]]) {
    const zones = ownZones(order);
    assert.deepEqual(Object.keys(zones), order);
    const list = order.map((side) => zones[side]);
    for (const z of list) {
      assert.ok(z.x0 >= 0 && z.x1 <= ARENA.width && z.y0 >= 0 && z.y1 <= ARENA.height);
      assert.equal(z.x1 - z.x0, list[0].x1 - list[0].x0);
      assert.equal(z.y1 - z.y0, list[0].y1 - list[0].y0);
    }
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) assert.ok(apart(list[i], list[j]), `${order[i]} and ${order[j]}`);
  }
  // Four: a square about the arena's middle -- each army has two neighbours as near.
  const four = ownZones(["left", "right", "third", "fourth"]);
  const c = Object.values(four).map(middle);
  for (const p of c) {
    assert.equal(Math.abs(p.x - ARENA.width / 2), Math.abs(c[0].x - ARENA.width / 2));
    assert.equal(Math.abs(p.y - ARENA.height / 2), Math.abs(c[0].y - ARENA.height / 2));
  }
  assert.equal(four.right.x0 - four.left.x1, four.third.y0 - four.left.y1, "as far across as down");
  // Three: a triangle of equal sides, near enough.
  const three = Object.values(ownZones(["left", "right", "third"])).map(middle);
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const sides = [d(three[0], three[1]), d(three[0], three[2]), d(three[1], three[2])];
  assert.ok(Math.max(...sides) / Math.min(...sides) < 1.03, `${sides}`);
});

test("a duel of several from the menu's list: people start alike, the computer's sides by their level", () => {
  const s = createPartyDuel({ arena: 2, seed: 5, players: [human, cpu("easy"), cpu("hard")] });
  assert.equal(s.mode, "duel");
  assert.equal(s.musical, undefined);
  assert.deepEqual(sidesOf(s), ["left", "right", "third"]);
  assert.deepEqual(cpusOf(s), { right: "easy", third: "hard" });
  assert.deepEqual(s.zones, ownZones(["left", "right", "third"]));
  for (const side of sidesOf(s)) assert.deepEqual(zoneOf(side, s), s.zones[side]);
  // A person starts as in any duel; the computer with its level's kit: less
  // than a person the easy one, as much the middle one, more the hard one.
  const levels = (side) => Object.values(s.sides[side].upgrades).reduce((sum, skills) => sum + Object.values(skills).reduce((a, b) => a + b, 0), 0);
  assert.equal(s.sides.left.money, START_MONEY);
  assert.equal(levels("left"), 0);
  assert.equal(s.sides.right.money, DUEL_LEVELS.easy.money);
  assert.equal(s.sides.third.money, DUEL_LEVELS.hard.money);
  assert.equal(levels("third"), DUEL_LEVELS.hard.free);
  assert.ok(DUEL_LEVELS.easy.money < START_MONEY && DUEL_LEVELS.medium.money === START_MONEY && DUEL_LEVELS.hard.money > START_MONEY);
  assert.equal(DUEL_LEVELS.easy.free + DUEL_LEVELS.medium.free, 0);
  assert.equal(s.clock, null, "no clock against the computer");
  // (With the colour each has: blue, red, green, by place, unless they chose -- duelTeams.test.js.)
  assert.deepEqual(
    partyOf(s),
    [{ ...human, color: "blue" }, { ...cpu("easy"), color: "red" }, { ...cpu("hard"), color: "green" }],
    "a rematch is of the same players",
  );
  assert.deepEqual(partyNames(s, "left"), { left: "Tú", right: "CPU fácil", third: "CPU difícil" });
  // Two: the arena's two halves, as ever -- with the level chosen.
  const two = createPartyDuel({ arena: 1, seed: 5, players: [human, cpu("hard")] });
  assert.equal(two.zones, undefined);
  assert.deepEqual(zoneOf("right", two), ZONES.right);
  assert.deepEqual(cpusOf(two), { right: "hard" });
  // Several people (the home network): its purchase has a clock.
  assert.ok(createPartyDuel({ arena: 1, seed: 5, players: [human, human, cpu("easy")], timed: true }).clock > 0);
  // The harder the level, the better the computer's head (duelAI.js's grades).
  assert.ok(DUEL_LEVELS.easy.head < DUEL_LEVELS.medium.head && DUEL_LEVELS.medium.head < DUEL_LEVELS.hard.head);
});

test("each army is bought and placed on its own ground, in every arena", () => {
  for (const arena of DUEL_ARENAS) {
    const rich = { money: 5000 };
    const s = createDuelState({ arena: arena.id, seed: 1, players: 4, spread: true, left: rich, right: rich, third: rich, fourth: rich });
    for (const side of sidesOf(s)) {
      for (let i = 0; i < UNIT_CAP; i++) assert.ok(buyUnit(s, side, "tank").ok, `arena ${arena.id}, ${side}: tank ${i + 1}`);
      const z = s.zones[side];
      for (const u of s.sides[side].army) assert.ok(u.x > z.x0 && u.x < z.x1 && u.y > z.y0 && u.y < z.y1);
    }
  }
  const s = createDuelState({ arena: 1, seed: 1, players: 4, spread: true });
  const unit = buyUnit(s, "third", "soldier").unit;
  const theirs = middle(s.zones.left);
  assert.equal(canPlace(s, "third", theirs.x, theirs.y, DUEL_UNITS.soldier.radius, unit.id), false);
  assert.deepEqual(moveUnit(s, "third", unit.id, theirs.x, theirs.y), { ok: false, reason: "zone" });
  const mine = s.zones.third;
  assert.equal(moveUnit(s, "third", unit.id, mine.x0 + 20, mine.y0 + 20).ok, true);
});

test("the computer shops for its sides of a duel of several, each on its own ground", () => {
  const s = createPartyDuel({ arena: 3, seed: 9, players: [human, cpu("easy"), cpu("medium"), cpu("hard")] });
  assert.deepEqual(cpusShop(s), ["right", "third", "fourth"]);
  for (const side of ["right", "third", "fourth"]) {
    assert.equal(s.sides[side].ready, true);
    assert.ok(s.sides[side].army.length > 0);
    const z = s.zones[side];
    for (const u of s.sides[side].army) assert.ok(u.x >= z.x0 && u.x <= z.x1 && u.y >= z.y0 && u.y <= z.y1, `${side}'s ${u.type} at ${u.x}, ${u.y}`);
  }
  assert.equal(s.sides.left.ready, false);
  assert.equal(s.phase, "buy");
  assert.deepEqual(cpusShop(s), [], "once a purchase");
  // What the person sees of them meanwhile: nothing bought yet.
  assert.equal(duelView(s, "left").sides.fourth.army.length, 0);
});

// A duel of computers alone, played to its end.
function playOut(players, seed, arena = 1) {
  const s = createPartyDuel({ arena, seed, players });
  let fights = 0;
  let longest = 0;
  for (let guard = 0; guard < 4e5 && s.phase !== "over"; guard++) {
    if (s.phase === "buy") {
      cpusShop(s);
      if (s.phase === "combat") fights++;
    }
    if (s.phase === "combat") longest = Math.max(longest, COMBAT_TIME - s.clock);
    stepDuel(s, STEP);
  }
  return { s, fights, longest };
}

test("four armies fight everybody against everybody: they start facing the middle, and the last one standing takes the round", () => {
  const s = createPartyDuel({ arena: 1, seed: 4, players: [cpu("hard"), cpu("hard"), cpu("hard"), cpu("hard")] });
  cpusShop(s);
  assert.equal(s.phase, "combat");
  assert.equal(new Set(s.units.map((u) => u.side)).size, 4);
  for (const u of s.units) {
    const to = Math.atan2(ARENA.height / 2 - u.y, ARENA.width / 2 - u.x);
    assert.ok(Math.cos(u.angle - to) > 0.5, `${u.side}'s ${u.type} looks away from the middle`);
  }
  for (let i = 0; i < 1e5 && s.phase === "combat"; i++) stepDuel(s, STEP);
  assert.ok(["roundEnd", "over"].includes(s.phase));
  assert.ok(sidesOf(s).includes(s.lastRound.winner));
  if (s.lastRound.reason === "wipe") {
    assert.deepEqual([...new Set(s.units.filter((u) => u.alive).map((u) => u.side))], [s.lastRound.winner]);
  }
  // Everybody is paid for the round, the winner more.
  for (const side of sidesOf(s)) assert.ok(s.lastRound.income[side] > 0);
});

test("a duel of three or four is played to its end: the first to three rounds", () => {
  for (const players of [
    [cpu("easy"), cpu("medium"), cpu("hard")],
    [cpu("medium"), cpu("medium"), cpu("medium"), cpu("medium")],
  ]) {
    const { s, fights } = playOut(players, 11, 2);
    assert.equal(s.phase, "over");
    assert.equal(s.wins[s.winner], 3);
    assert.equal(fights, Object.values(s.wins).reduce((a, b) => a + b, 0));
  }
});

test("the computer buys against what all its rivals fielded, not one of them", () => {
  // The right side fielded nothing; the third one, tanks: rockets are for those.
  const rich = { money: 300 };
  const s = createDuelState({ arena: 1, seed: 2, players: 3, spread: true, third: rich });
  buyUnit(s, "third", "tank");
  buyUnit(s, "third", "tank");
  setReady(s, "third");
  setReady(s, "right");
  buyUnit(s, "left", "soldier");
  setReady(s, "left"); // a round is fought, so that their armies are known
  for (let i = 0; i < 1e5 && s.phase !== "buy"; i++) stepDuel(s, STEP);
  assert.equal(s.round, 2);
  s.sides.left.money = 100;
  const bought = playTurn(s, "left", 5).filter((a) => a.type === "buy").map((a) => a.unit);
  assert.ok(bought.includes("rocket"), `it bought ${bought}`);
});

test("on its own ground the computer's formation looks at the middle: armour in front, rockets behind", () => {
  const rich = { money: 190 };
  // The third of three has the top of the arena: its front is its lower edge.
  const three = createDuelState({ arena: 1, seed: 3, players: 3, spread: true, third: rich });
  for (const type of ["tank", "tank", "rocket"]) assert.ok(buyUnit(three, "third", type).ok);
  playTurn(three, "third", 5);
  const army = three.sides.third.army;
  const z = three.zones.third;
  for (const u of army) assert.ok(u.x >= z.x0 && u.x <= z.x1 && u.y >= z.y0 && u.y <= z.y1);
  const ys = (type) => army.filter((u) => u.type === type).map((u) => u.y);
  assert.ok(Math.min(...ys("tank")) > Math.max(...ys("rocket")), `tanks at ${ys("tank")}, rockets at ${ys("rocket")}`);
  // The fourth of four has the lower right: its front is its left edge.
  const four = createDuelState({ arena: 1, seed: 3, players: 4, spread: true, fourth: rich });
  for (const type of ["tank", "tank", "rocket"]) assert.ok(buyUnit(four, "fourth", type).ok);
  playTurn(four, "fourth", 5);
  const xs = (type) => four.sides.fourth.army.filter((u) => u.type === type).map((u) => u.x);
  assert.ok(Math.max(...xs("tank")) < Math.min(...xs("rocket")), `tanks at ${xs("tank")}, rockets at ${xs("rocket")}`);
});

test("the score of a duel of several: a line a player, the one who looks first, by name", () => {
  const s = createPartyDuel({ arena: 1, seed: 5, players: [cpu("easy"), human, cpu("hard")] });
  s.wins.third = 2;
  s.wins.right = 1;
  assert.deepEqual(duelScores(s, "right"), [
    { side: "right", name: "Tú", wins: 1 },
    { side: "left", name: "CPU fácil", wins: 0 },
    { side: "third", name: "CPU difícil", wins: 2 },
  ]);
  assert.deepEqual(duelScores(s, null).map((row) => row.name), ["CPU fácil", "Jugador 2", "CPU difícil"]);
  // And waiting is for the others, not for "the rival".
  buyUnit(s, "right", "soldier");
  s.sides.right.ready = true;
  assert.match(duelHint(s, "right"), /los demás/);
});

test("three computers that buy alike stand alike, each looking at the middle of the three: none has two that face each other", () => {
  const rich = { money: 190 };
  const s = createDuelState({ arena: 1, seed: 3, players: 3, spread: true, left: rich, right: rich, third: rich });
  for (const side of sidesOf(s)) {
    for (const type of ["tank", "tank", "rocket", "soldier", "soldier"]) assert.ok(buyUnit(s, side, type).ok);
    s.sides[side].money = 0;
  }
  for (const side of sidesOf(s)) playTurn(s, side, 5);
  assert.equal(s.phase, "combat");
  // Where each army's tanks are, on average: the three fronts are as far from one another.
  const front = (side) => {
    const tanks = s.units.filter((u) => u.side === side && u.type === "tank");
    return { x: tanks.reduce((sum, u) => sum + u.x, 0) / tanks.length, y: tanks.reduce((sum, u) => sum + u.y, 0) / tanks.length };
  };
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const [a, b, c] = sidesOf(s).map(front);
  const gaps = [d(a, b), d(a, c), d(b, c)];
  assert.ok(Math.max(...gaps) / Math.min(...gaps) < 1.12, `${gaps.map(Math.round)}`);
  // And in each army the tanks are nearer the middle of the three than the rockets.
  const centres = sidesOf(s).map((side) => middle(s.zones[side]));
  const mid = { x: centres.reduce((sum, p) => sum + p.x, 0) / 3, y: centres.reduce((sum, p) => sum + p.y, 0) / 3 };
  for (const side of sidesOf(s)) {
    const mine = s.units.filter((u) => u.side === side);
    const far = (type) => mine.filter((u) => u.type === type).map((u) => d(u, mid));
    assert.ok(Math.max(...far("tank")) < Math.min(...far("rocket")), side);
  }
});

// (Four computers at the hard level buy the same army in the first round
// and stand as each other's reflection: every unit has two rivals as near.
// Taking the first in the list each time, two armies were set upon by two
// and two by none: of 300 duels the corners won 34, 70, 83 and 113.)
test("with two rivals as near, an army goes for the next one round the arena: each is attacked by one", () => {
  for (const players of [3, 4]) {
    const s = createDuelState({ arena: 3, seed: 1, players, spread: true });
    const mid = { x: 0, y: 0 };
    for (const side of sidesOf(s)) {
      const z = s.zones[side];
      mid.x += (z.x0 + z.x1) / 2 / players;
      mid.y += (z.y0 + z.y1) / 2 / players;
    }
    // One tank each, as far from the middle of them all.
    for (const side of sidesOf(s)) {
      const unit = buyUnit(s, side, "tank").unit;
      const c = middle(s.zones[side]);
      const d = Math.hypot(mid.x - c.x, mid.y - c.y);
      assert.ok(moveUnit(s, side, unit.id, c.x + ((mid.x - c.x) / d) * 40, c.y + ((mid.y - c.y) / d) * 40).ok);
    }
    for (const side of sidesOf(s)) setReady(s, side);
    stepDuel(s, STEP);
    const sideOfId = new Map(s.units.map((u) => [u.id, u.side]));
    const targets = Object.fromEntries(s.units.map((u) => [u.side, sideOfId.get(u.targetId)]));
    const attacked = Object.values(targets).sort();
    assert.deepEqual(attacked, [...sidesOf(s)].sort(), `${players}: ${JSON.stringify(targets)}`);
    for (const side of sidesOf(s)) assert.notEqual(targets[side], side);
  }
});

test("a rival clearly nearer is the one, whoever is next round the arena", () => {
  const s = createDuelState({ arena: 3, seed: 1, players: 4, spread: true });
  const at = {};
  for (const side of sidesOf(s)) at[side] = buyUnit(s, side, "soldier").unit;
  // The left army's soldier at the bottom of its ground, by the third's (below it).
  const mine = s.zones.left;
  const below = s.zones.third;
  assert.ok(moveUnit(s, "left", at.left.id, (mine.x0 + mine.x1) / 2, mine.y1 - 12).ok);
  assert.ok(moveUnit(s, "third", at.third.id, (below.x0 + below.x1) / 2, below.y0 + 12).ok);
  for (const side of sidesOf(s)) setReady(s, side);
  stepDuel(s, STEP);
  const unit = s.units.find((u) => u.side === "left");
  assert.equal(unit.targetId, at.third.id);
});

// (A unit is bought on the free place nearest its ground's middle, and
// those aren't each other's reflection from corner to corner: a formation
// that gave way to whatever hadn't moved yet stood up to 99 px off its
// reflection, and of 300 duels among four alike the lower corners won 186.)
test("four computers with the same army stand as each other's reflection, in every arena", () => {
  const back = {
    left: (p) => p,
    right: (p) => ({ x: ARENA.width - p.x, y: p.y }),
    third: (p) => ({ x: p.x, y: ARENA.height - p.y }),
    fourth: (p) => ({ x: ARENA.width - p.x, y: ARENA.height - p.y }),
  };
  for (const arena of DUEL_ARENAS) {
    for (const army of [
      ["tank", "tank", "soldier", "buggy", "soldier", "motorcycle", "rocket"],
      ["tank", "tank", "tank", "tank", "rocket", "rocket", "buggy", "buggy", "motorcycle", "motorcycle", "soldier", "soldier"],
    ]) {
      const rich = { money: 5000 };
      const s = createDuelState({ arena: arena.id, seed: 1, players: 4, spread: true, left: rich, right: rich, third: rich, fourth: rich });
      for (const side of sidesOf(s)) {
        for (const type of army) assert.ok(buyUnit(s, side, type).ok);
        s.sides[side].money = 0;
      }
      const armies = Object.fromEntries(sidesOf(s).map((side) => [side, s.sides[side].army]));
      for (const side of sidesOf(s)) playTurn(s, side, 5);
      for (const side of sidesOf(s)) {
        armies[side].forEach((u, i) => {
          const q = back[side](u);
          const ref = armies.left[i];
          assert.ok(Math.hypot(q.x - ref.x, q.y - ref.y) < 1e-6, `arena ${arena.id}, ${side}'s ${u.type} (${i}): ${Math.round(Math.hypot(q.x - ref.x, q.y - ref.y))} px off`);
        });
      }
      // And nobody was left where the shop put them, in a heap in the middle.
      const z = s.zones.left;
      const tanks = armies.left.filter((u) => u.type === "tank");
      const rockets = armies.left.filter((u) => u.type === "rocket");
      const toMiddle = (u) => Math.hypot(ARENA.width / 2 - u.x, ARENA.height / 2 - u.y);
      assert.ok(Math.max(...tanks.map(toMiddle)) < Math.min(...rockets.map(toMiddle)), `arena ${arena.id}`);
      for (const u of armies.left) assert.ok(u.x > z.x0 && u.x < z.x1 && u.y > z.y0 && u.y < z.y1);
    }
  }
});

// (The user's, 2026-12-05: "I want the four-player option to have a league
// mode too" -- the league's duel, the one that counts for the profile,
// against up to three of the league's computers at once.)
test("the league's duel against one rival is the duel it always was", () => {
  const mine = { money: 120, free: { tank: { armor: 1 } } };
  const s = createLeagueDuel({ arena: 2, seed: 9, me: mine, grade: 2, rivals: 1 });
  assert.deepEqual(s, createDuelState({ arena: 2, seed: 9, left: mine, right: gradeStart(2, 9) }));
  assert.equal(s.league, undefined);
  assert.equal(s.zones, undefined);
  // Nonsense for a number of rivals: one.
  assert.deepEqual(createLeagueDuel({ arena: 2, seed: 9, me: mine, grade: 2, rivals: "x" }), s);
});

test("the league's duel against two or three: everybody against everybody, the player with their profile, each rival with the league's grade", () => {
  const mine = { money: 120, free: { tank: { armor: 1 } } };
  for (const rivals of [2, 3]) {
    const s = createLeagueDuel({ arena: 3, seed: 5, me: mine, grade: 3, rivals });
    assert.equal(sidesOf(s).length, rivals + 1);
    assert.equal(s.league, 3);
    assert.equal(s.cpus, undefined, "it counts for the profile: not a duel of chosen players");
    assert.equal(s.teams, undefined);
    assert.deepEqual(Object.keys(s.zones), sidesOf(s));
    assert.equal(s.sides.left.money, 120);
    assert.equal(s.sides.left.upgrades.tank.armor, 1);
    for (const side of sidesOf(s).slice(1)) assert.equal(s.sides[side].money, DUEL_GRADES[2].money);
    // Its rivals aren't one computer three times: each took its free levels its own way.
    if (rivals === 3) assert.notDeepEqual(s.sides.right.upgrades, s.sides.third.upgrades);
    assert.deepEqual(Object.values(partyNames(s, "left")), ["Tú", ...sidesOf(s).slice(1).map((_, i) => `Rival ${i + 1}`)]);
    // The computers shop, each purchase; the player's side is theirs.
    assert.deepEqual(leagueShop(s), sidesOf(s).slice(1));
    assert.equal(s.sides.left.ready, false);
    for (const side of sidesOf(s).slice(1)) assert.ok(s.sides[side].ready && s.sides[side].army.length > 0);
    assert.deepEqual(leagueShop(s), []);
  }
  // More than three is three.
  assert.equal(sidesOf(createLeagueDuel({ arena: 1, seed: 1, me: mine, grade: 1, rivals: 9 })).length, 4);
});

test("a league duel of four is played to its end, and says what its player earned", () => {
  const s = createLeagueDuel({ arena: 1, seed: 21, me: { money: 400 }, grade: 1, rivals: 3 });
  for (let guard = 0; guard < 2e6 && s.phase !== "over"; guard++) {
    if (s.phase === "buy") {
      leagueShop(s);
      if (!s.sides.left.ready) playTurn(s, "left", 5); // (the player, played by the computer's best head)
    }
    stepDuel(s, STEP);
  }
  assert.equal(s.phase, "over");
  assert.ok(sidesOf(s).includes(s.winner));
  assert.equal(s.wins[s.winner], 3);
  assert.ok(s.sides.left.xp > 0, "experience for what it destroyed");
});
