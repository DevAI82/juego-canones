// The musical duel and the Duelo Matemático for three and four players,
// all against all (the user's, 2026-11-29). His rulings, asked: a mistake
// brings the others' volley on whoever made it, one volley shared among
// them; a right answer on a streak fires at the rival who fails most
// (level in that, the slowest); a round goes to the last army standing, or
// the one with most left when its time is up; the first to three rounds
// wins. The computer plays any of the sides, at one of three levels.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STEP, ALL_SIDES, sidesOf, buyUnit, setReady } from "./duel.js";
import { fightChart } from "./duelSongs.js";
import { TRACKS } from "./duelTracks.js";
import { QUIZ_LANES, quizSpan, quizTime } from "./duelQuiz.js";
import {
  HIT_WINDOW,
  CPU_LEVELS,
  QUIZ_VOLLEY,
  QUIZ_STREAK_FROM,
  QUIZ_SPEED_PRIZE,
  createMusicalDuel,
  stepMusicalDuel,
  pressKey,
  songClock,
  questionOf,
  worstRival,
} from "./duelRhythm.js";

// (As the musical duel's other tests: on the song written as notes.)
for (const id of Object.keys(TRACKS)) delete TRACKS[id];

const TANKS = ["tank", "tank", "tank", "tank"];
// A duel of so many players, each with this army, everybody ready: the fight is on.
function party({ players = 3, quiz = false, armies = {}, bots = {}, cpus = {}, seed = 7 } = {}) {
  const start = { money: 5000 };
  const s = createMusicalDuel({ arena: 1, seed, players, quiz, bots, cpus, left: start, right: start, third: start, fourth: start });
  for (const side of sidesOf(s)) {
    for (const type of armies[side] || TANKS) assert.ok(buyUnit(s, side, type).ok, `${side}: ${type}`);
    setReady(s, side);
  }
  stepMusicalDuel(s, STEP);
  return s;
}
const runTo = (s, t) => {
  for (let i = 0; songClock(s) < t - STEP / 2; i++) {
    assert.ok(i < 2e5 && s.phase === "combat", `the fight never got to ${t} s`);
    stepMusicalDuel(s, STEP);
  }
};
const steps = (s, n) => {
  for (let i = 0; i < n; i++) stepMusicalDuel(s, STEP);
};
const health = (s, side) => s.units.filter((u) => u.side === side).reduce((sum, u) => sum + Math.max(0, u.hp), 0);
const whole = (s, side) => s.units.filter((u) => u.side === side).reduce((sum, u) => sum + u.maxHp, 0);
const lost = (s, side) => whole(s, side) - health(s, side);
const notes = () => fightChart(1).notes;
const current = (s, side) => s.musical.asks[side][s.musical.from[side]];
const right = (s, side) => questionOf(s.musical, current(s, side)).lane;
const wrong = (s, side) => QUIZ_LANES.find((lane) => lane !== right(s, side));

test("a musical duel of three or four: every side has its keys, its tally and its army", () => {
  for (const players of [3, 4]) {
    const s = party({ players });
    const m = s.musical;
    assert.deepEqual(sidesOf(s), ALL_SIDES.slice(0, players));
    for (const part of ["marks", "from", "held", "owed", "reload", "tally"]) assert.deepEqual(Object.keys(m[part]), sidesOf(s), part);
    assert.equal(s.units.length, players * TANKS.length);
  }
  // Two is as it was.
  assert.deepEqual(Object.keys(party({ players: 2 }).musical.marks), ["left", "right"]);
});

test("a mistake brings the others' volley on whoever made it: one volley, shared among them", () => {
  const [first] = notes();
  // Three: the left lets the first key go by; the other two are the computer's and never fail.
  const s = party({ players: 3, bots: { right: 1, third: 1 } });
  runTo(s, first.t + HIT_WINDOW + 3 * STEP);
  assert.equal(s.musical.tally.left.misses, 1);
  const three = lost(s, "left");
  assert.ok(three > 0);
  assert.equal(lost(s, "right"), 0);
  assert.equal(lost(s, "third"), 0);
  // Both fired at it.
  const shooters = new Set(s.shots.map((shot) => shot.side));
  assert.deepEqual([...shooters].sort(), ["right", "third"]);
  // The same mistake between two: what one army like those takes with a whole volley.
  const two = party({ players: 2, bots: { right: 1 } });
  runTo(two, first.t + HIT_WINDOW + 3 * STEP);
  assert.ok(Math.abs(three - lost(two, "left")) < 1e-6, `${three} among three, ${lost(two, "left")} between two`);
  // And among four, the same again.
  const four = party({ players: 4, bots: { right: 1, third: 1, fourth: 1 } });
  runTo(four, first.t + HIT_WINDOW + 3 * STEP);
  assert.ok(Math.abs(lost(four, "left") - three) < 1e-6);
});

test("two players who fail at the same moment each take their own volley", () => {
  const [first] = notes();
  const s = party({ players: 3, bots: { third: 1 } });
  runTo(s, first.t + HIT_WINDOW + 3 * STEP);
  assert.equal(s.musical.tally.left.misses, 1);
  assert.equal(s.musical.tally.right.misses, 1);
  assert.ok(lost(s, "left") > 0 && Math.abs(lost(s, "left") - lost(s, "right")) < 1e-6);
  assert.equal(lost(s, "third"), 0, "the one who didn't fail");
});

test("a player whose army falls is out of the round: no more keys, no more shots, and the others fight on", () => {
  const [first] = notes();
  const s = party({ players: 3, armies: { left: ["soldier"] }, bots: { right: 1, third: 1 } });
  runTo(s, first.t + HIT_WINDOW + 3 * STEP);
  assert.equal(health(s, "left"), 0, "one soldier, two armies of tanks");
  assert.equal(s.phase, "combat", "two still stand");
  const misses = s.musical.tally.left.misses;
  assert.deepEqual(pressKey(s, "left", "up"), { ok: false, reason: "fallen" });
  steps(s, 600);
  assert.equal(s.musical.tally.left.misses, misses, "its keys aren't counted any more");
  assert.equal(s.phase, "combat");
  // The last one standing takes the round.
  for (const u of s.units) if (u.side === "third") Object.assign(u, { hp: 0, alive: false });
  steps(s, 1);
  assert.equal(s.phase, "roundEnd");
  assert.deepEqual({ winner: s.lastRound.winner, reason: s.lastRound.reason }, { winner: "right", reason: "wipe" });
});

test("in a Duelo Matemático a streak's volley goes to the rival who fails most; level in that, to the slowest", () => {
  const s = party({ players: 4, quiz: true });
  const m = s.musical;
  assert.equal(worstRival(s, "left"), "right", "nobody has failed or answered: the first of the others");
  // The third fails one; the fourth has answered one, slowly; the right, one at once.
  runTo(s, current(s, "right").open + 0.3);
  pressKey(s, "right", right(s, "right"));
  pressKey(s, "third", wrong(s, "third"));
  runTo(s, current(s, "fourth").open + 9);
  pressKey(s, "fourth", right(s, "fourth"));
  steps(s, 3);
  assert.equal(worstRival(s, "left"), "third", "the one who has failed");
  assert.equal(worstRival(s, "third"), "left", "of the others, the one who has answered nothing is the slowest");
  m.tally.third.misses = 0;
  m.stats.left = { ...m.stats.left, right: 1, spare: 0.9 };
  m.stats.third = { ...m.stats.third, right: 1, spare: 0.8 };
  assert.equal(worstRival(s, "right"), "fourth", "nobody has failed: the slowest of them");
  // Who is out of the round isn't anybody's target.
  for (const u of s.units) if (u.side === "fourth") Object.assign(u, { hp: 0, alive: false });
  assert.notEqual(worstRival(s, "right"), "fourth");

  // And that is who a streak's volley falls on.
  const fight = party({ players: 3, quiz: true });
  runTo(fight, current(fight, "third").open + 0.3);
  pressKey(fight, "third", wrong(fight, "third"));
  steps(fight, 3);
  const before = { right: lost(fight, "right"), third: lost(fight, "third") };
  for (let k = 0; k < QUIZ_STREAK_FROM; k++) {
    runTo(fight, current(fight, "left").open + 0.3);
    assert.equal(pressKey(fight, "left", right(fight, "left")).hit, true);
    steps(fight, 3);
  }
  assert.ok(lost(fight, "third") > before.third, "the third had failed");
  assert.equal(lost(fight, "right"), before.right);
});

test("a mistake among several costs what it costs between two, in a Duelo Matemático too", () => {
  const cost = (players) => {
    const bots = Object.fromEntries(ALL_SIDES.slice(1, players).map((side) => [side, 1]));
    const s = party({ players, quiz: true, bots });
    runTo(s, current(s, "left").open + 0.5);
    pressKey(s, "left", wrong(s, "left"));
    steps(s, 3);
    return lost(s, "left");
  };
  assert.ok(cost(2) > 0);
  assert.ok(Math.abs(cost(3) - cost(2)) < 1e-6);
  assert.ok(Math.abs(cost(4) - cost(2)) < 1e-6);
  assert.ok(QUIZ_VOLLEY > 0);
});

test("the computer plays at three levels: the harder, the more often right and the sooner", () => {
  assert.deepEqual(Object.keys(CPU_LEVELS), ["easy", "medium", "hard"]);
  assert.ok(CPU_LEVELS.easy.accuracy < CPU_LEVELS.medium.accuracy && CPU_LEVELS.medium.accuracy < CPU_LEVELS.hard.accuracy);
  assert.ok(CPU_LEVELS.easy.think[0] > CPU_LEVELS.hard.think[0] && CPU_LEVELS.easy.think[1] > CPU_LEVELS.hard.think[1]);
  const s = party({ players: 4, quiz: true, cpus: { right: "easy", third: "medium", fourth: "hard" } });
  const m = s.musical;
  assert.deepEqual(m.cpus, { right: "easy", third: "medium", fourth: "hard" });
  assert.equal(m.bots.left, undefined, "the left is a person's");
  for (const [side, level] of Object.entries(m.cpus)) {
    assert.equal(m.bots[side], CPU_LEVELS[level].accuracy);
    const asked = m.asks[side][0];
    const share = (asked.answer - asked.open) / quizTime(asked.level);
    assert.ok(share >= CPU_LEVELS[level].think[0] - 1e-9 && share <= CPU_LEVELS[level].think[1] + 1e-9, `${side}: ${share}`);
  }
  // Over a round the hard one gets more right than the easy one.
  const sturdy = Object.fromEntries(ALL_SIDES.map((side) => [side, [...TANKS, ...TANKS, ...TANKS]]));
  let easy = 0;
  let hard = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const duel = party({ players: 3, quiz: true, cpus: { left: "easy", right: "hard", third: "medium" }, armies: sturdy, seed });
    for (let i = 0; i < 2e5 && duel.phase === "combat" && songClock(duel) < quizSpan(duel.musical.song, 1).start + 60; i++) stepMusicalDuel(duel, STEP);
    easy += duel.musical.stats.left.right;
    hard += duel.musical.stats.right.right;
  }
  assert.ok(hard > easy * 1.3, `${hard} right answers at the hard level, ${easy} at the easy one`);
  // A level that isn't one is the middle one; and a song's keys are played by level too.
  assert.equal(party({ cpus: { right: "nonsense" } }).musical.bots.right, CPU_LEVELS.medium.accuracy);
});

test("the round's prize for quickness goes to the quickest of them all, and the duel to the first with three rounds", () => {
  const s = party({ players: 3, quiz: true, bots: { right: 1, third: 1 } });
  const m = s.musical;
  for (let k = 0; k < 4; k++) {
    runTo(s, current(s, "left").open + 0.3);
    pressKey(s, "left", right(s, "left"));
  }
  runTo(s, songClock(s) + 40);
  assert.ok(m.stats.right.right >= 3 && m.stats.third.right >= 3);
  m.time = quizSpan(m.song, 1).end - 0.3;
  for (let i = 0; i < 1e4 && s.phase === "combat"; i++) stepMusicalDuel(s, STEP);
  assert.equal(s.lastRound.speed.side, "left");
  assert.equal(s.lastRound.speed.prize, QUIZ_SPEED_PRIZE);
  assert.deepEqual(Object.keys(s.lastRound.speed.spare), ["left", "right", "third"]);
  // Three rounds to somebody: the duel is theirs.
  s.wins.third = 2;
  for (let i = 0; i < 1e5 && s.phase !== "buy"; i++) stepMusicalDuel(s, STEP);
  for (const side of sidesOf(s)) setReady(s, side);
  stepMusicalDuel(s, STEP);
  for (const u of s.units) if (u.side !== "third") Object.assign(u, { hp: 0, alive: false });
  stepMusicalDuel(s, STEP);
  assert.equal(s.phase, "over");
  assert.equal(s.winner, "third");
});
