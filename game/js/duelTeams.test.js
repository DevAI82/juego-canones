// The duel among four by teams, two against two, and a colour of one's
// choice for each player (the user's, 2026-12-05: "everybody against
// everybody or by teams" · "and that you can choose each player's colour:
// blue, red, green, yellow").
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STEP,
  ROUND_INCOME,
  WIN_BONUS,
  ROUNDS_TO_WIN,
  DUEL_UNITS,
  sidesOf,
  teamsOf,
  alliesOf,
  createDuelState,
  buyUnit,
  setReady,
  stepDuel,
} from "./duel.js";
import { playTurn } from "./duelAI.js";
import { soundParty, createPartyDuel, cpusShop, partyOf, partyColors, teamName, PLAYER_COLORS, COLOR_NAMES } from "./duelParty.js";
import { duelScores, roundBanner, duelResult } from "./duelUI.js";

const human = { kind: "human" };
const cpu = (level, color) => (color ? { kind: "cpu", level, color } : { kind: "cpu", level });
const TEAMS = { left: 0, right: 1, third: 0, fourth: 1 };

// Four sides by teams, these armies bought, everybody ready: the fight is on.
function teamFight(armies, { seed = 1, arena = 1 } = {}) {
  const rich = { money: 5000 };
  const s = createDuelState({ arena, seed, players: 4, spread: true, teams: true, left: rich, right: rich, third: rich, fourth: rich });
  for (const side of sidesOf(s)) for (const type of armies[side] || []) assert.ok(buyUnit(s, side, type).ok);
  for (const side of sidesOf(s)) setReady(s, side);
  return s;
}

test("by teams: of four, the two on the left against the two on the right -- and only of four", () => {
  const s = createDuelState({ arena: 1, seed: 1, players: 4, spread: true, teams: true });
  assert.deepEqual(s.teams, TEAMS);
  assert.deepEqual(teamsOf(s), [["left", "third"], ["right", "fourth"]]);
  assert.deepEqual(alliesOf(s, "third"), ["left", "third"]);
  // Each team's two grounds are one above the other, on its half of the arena.
  assert.equal(s.zones.left.x0, s.zones.third.x0);
  assert.equal(s.zones.right.x0, s.zones.fourth.x0);
  assert.ok(s.zones.left.x1 < s.zones.right.x0);
  // Two or three play everybody against everybody whatever is asked.
  for (const players of [2, 3]) {
    const few = createDuelState({ arena: 1, seed: 1, players, spread: true, teams: true });
    assert.equal(few.teams, undefined);
    assert.deepEqual(teamsOf(few), sidesOf(few).map((side) => [side]));
  }
  const free = createDuelState({ arena: 1, seed: 1, players: 4, spread: true });
  assert.equal(free.teams, undefined);
  assert.deepEqual(alliesOf(free, "third"), ["third"]);
});

test("allies never go for each other, and a round is their team's when the other team has nobody left", () => {
  const s = teamFight({ left: ["tank"], third: ["tank"], right: ["soldier"], fourth: ["soldier"] });
  assert.equal(s.phase, "combat");
  const sideOf = new Map(s.units.map((u) => [u.id, u.side]));
  for (let i = 0; i < 1e5 && s.phase === "combat"; i++) {
    stepDuel(s, STEP);
    for (const u of s.units) {
      if (u.alive && u.targetId !== null) assert.notEqual(TEAMS[sideOf.get(u.targetId)], TEAMS[u.side], `${u.side} went for ${sideOf.get(u.targetId)}`);
    }
  }
  // Two armies still stand -- the two allies -- and the round is over.
  assert.deepEqual([...new Set(s.units.filter((u) => u.alive).map((u) => u.side))].sort(), ["left", "third"]);
  assert.equal(s.phase, "roundEnd");
  assert.equal(s.lastRound.reason, "wipe");
  assert.deepEqual(s.lastRound.winners, ["left", "third"]);
  assert.equal(s.lastRound.winner, "left");
  assert.deepEqual(s.wins, { left: 1, right: 0, third: 1, fourth: 0 });
  assert.deepEqual(s.lastRound.income, { left: ROUND_INCOME + WIN_BONUS, right: ROUND_INCOME, third: ROUND_INCOME + WIN_BONUS, fourth: ROUND_INCOME });
});

test("a rocket's blast spares its allies", () => {
  const s = teamFight({ left: ["rocket"], third: ["soldier"], right: ["soldier"], fourth: ["soldier"] });
  const rocket = s.units.find((u) => u.side === "left");
  const ally = s.units.find((u) => u.side === "third");
  const foe = s.units.find((u) => u.side === "right");
  const far = s.units.find((u) => u.side === "fourth");
  Object.assign(rocket, { x: 300, y: 330, fireTimer: 0 });
  Object.assign(foe, { x: 500, y: 330 });
  Object.assign(ally, { x: 500 + DUEL_UNITS.rocket.splash - 10, y: 330 });
  Object.assign(far, { x: 1100, y: 700 });
  stepDuel(s, STEP);
  assert.ok(foe.hp < foe.maxHp, "the rocket fired");
  assert.equal(ally.hp, ally.maxHp);
});

test("a team that fields nothing has lost the round; one member alone can field for it", () => {
  const s = teamFight({ left: ["soldier"] });
  assert.equal(s.phase, "roundEnd");
  assert.equal(s.lastRound.reason, "empty");
  assert.deepEqual(s.lastRound.winners, ["left", "third"]);
  // One member each: a fight.
  assert.equal(teamFight({ third: ["soldier"], right: ["soldier"] }).phase, "combat");
});

test("a duel by teams is the first team to three rounds, and the computer buys against the other team's armies", () => {
  const s = createPartyDuel({ arena: 2, seed: 8, teams: true, players: [cpu("medium"), cpu("medium"), cpu("hard"), cpu("easy")] });
  assert.deepEqual(s.teams, TEAMS);
  for (let guard = 0; guard < 2e6 && s.phase !== "over"; guard++) {
    if (s.phase === "buy") cpusShop(s);
    stepDuel(s, STEP);
  }
  assert.equal(s.phase, "over");
  assert.equal(s.winners.length, 2);
  assert.ok(s.winners.includes(s.winner));
  for (const side of s.winners) assert.equal(s.wins[side], ROUNDS_TO_WIN);
  assert.equal(TEAMS[s.winners[0]], TEAMS[s.winners[1]]);
  // The ally fielded tanks, the other team nothing but soldiers: no rockets for those.
  const t = teamFight({ left: ["soldier"], third: ["tank", "tank"], right: ["soldier", "soldier"], fourth: ["soldier", "soldier"] });
  for (let i = 0; i < 1e5 && t.phase !== "buy"; i++) stepDuel(t, STEP);
  t.sides.left.money = 100;
  const bought = playTurn(t, "left", 5).filter((a) => a.type === "buy").map((a) => a.unit);
  assert.ok(!bought.includes("rocket") && bought.includes("tank"), `it bought ${bought}`);
});

test("each player has a colour, their own choice: no two alike", () => {
  assert.deepEqual(PLAYER_COLORS, ["blue", "red", "green", "gold"]);
  assert.deepEqual(COLOR_NAMES, { blue: "azul", red: "rojo", green: "verde", gold: "amarillo" });
  // Unless told: by place.
  assert.deepEqual(partyColors([human, cpu("easy"), cpu("easy"), cpu("easy")]), ["blue", "red", "green", "gold"]);
  assert.deepEqual(partyColors([human, cpu("easy")]), ["blue", "red"]);
  // As chosen; whoever didn't choose takes what is left, in order.
  assert.deepEqual(partyColors([{ kind: "human", color: "gold" }, cpu("easy"), cpu("hard", "blue")]), ["gold", "red", "blue"]);
  // Two alike, or a colour that isn't one: the second gives way.
  assert.deepEqual(partyColors([{ kind: "human", color: "red" }, cpu("easy", "red"), cpu("easy", "pink")]), ["red", "blue", "green"]);
  // A list made sound keeps them.
  assert.deepEqual(soundParty([{ kind: "human", color: "green" }, cpu("hard", "gold")]), [{ kind: "human", color: "green" }, cpu("hard", "gold")]);
  assert.deepEqual(soundParty([{ kind: "human", color: "pink" }, cpu("hard")]), [human, cpu("hard")]);
  // The duel knows them by side, and gives them back for a rematch.
  const players = [{ kind: "human", color: "gold" }, cpu("easy", "green"), cpu("hard", "blue"), cpu("medium", "red")];
  const s = createPartyDuel({ arena: 1, seed: 2, players, teams: true });
  assert.deepEqual(s.colors, { left: "gold", right: "green", third: "blue", fourth: "red" });
  assert.deepEqual(partyOf(s), players);
  assert.deepEqual(createPartyDuel({ arena: 1, seed: 2, players: [human, cpu("easy")] }).colors, { left: "blue", right: "red" });
});

test("on screen a duel by teams is two teams: their score, whose round it was, who won", () => {
  const s = createPartyDuel({ arena: 1, seed: 3, teams: true, players: [human, cpu("easy"), cpu("hard"), cpu("medium")] });
  assert.equal(teamName(s, "left"), "Equipo 1");
  assert.equal(teamName(s, "third"), "Equipo 1");
  assert.equal(teamName(s, "fourth"), "Equipo 2");
  s.wins = { left: 1, right: 2, third: 1, fourth: 2 };
  assert.deepEqual(duelScores(s, "left"), [
    { side: "left", name: "Tu equipo", wins: 1 },
    { side: "right", name: "Equipo 2", wins: 2 },
  ]);
  assert.deepEqual(duelScores(s, "fourth").map((row) => [row.side, row.name]), [["right", "Tu equipo"], ["left", "Equipo 1"]]);
  assert.deepEqual(duelScores(s, null).map((row) => row.name), ["Equipo 1", "Equipo 2"]);
  // A round the ally's team took is one's own.
  s.phase = "roundEnd";
  s.lastRound = { round: 1, winner: "left", winners: ["left", "third"], reason: "wipe", income: { left: 75, right: 50, third: 75, fourth: 50 } };
  const mine = roundBanner(s, "third");
  assert.equal(mine.won, true);
  assert.match(mine.detail, /equipo/i);
  const theirs = roundBanner(s, "right");
  assert.equal(theirs.won, false);
  assert.match(theirs.detail, /Equipo 1/);
  // And the duel.
  s.phase = "over";
  s.winner = "right";
  s.winners = ["right", "fourth"];
  s.wins = { left: 1, right: 3, third: 1, fourth: 3 };
  const gained = { xp: 0, levels: 0, promoted: false, champion: false };
  const profile = { level: 1, xp: 0, league: 1, leagueWins: 0, champion: false, points: {} };
  const won = duelResult(s, "fourth", gained, profile);
  assert.equal(won.won, true);
  assert.equal(won.score, "3 – 1");
  const lost = duelResult(s, "left", gained, profile);
  assert.equal(lost.won, false);
  assert.equal(lost.score, "1 – 3");
  assert.ok(lost.news.some((line) => /Equipo 2/.test(line)));
});
