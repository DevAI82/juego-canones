import { test } from "node:test";
import assert from "node:assert/strict";
import {
  duelShopEntries,
  duelUpgradeRows,
  duelRefund,
  duelHud,
  duelHint,
  roundBanner,
  duelResult,
  lobbyInfo,
  duelNotice,
  hangarHint,
  scoreRowPlace,
} from "./duelUI.js";
import { createMusicalDuel } from "./duelRhythm.js";
import { DUEL_UNITS, createDuelState, buyUnit, upgradeUnit, setReady, stepDuel, duelView, STEP, ROUND_END_TIME } from "./duel.js";
import { freshProfile, recordDuel, assignPoint, xpProgress } from "./duelProfile.js";

const entry = (view, side, type) => duelShopEntries(view, side).find((e) => e.type === type);

// The fight under way, to its end.
function fight(state) {
  while (state.phase === "combat") stepDuel(state, STEP);
}

// A duel the left side wins 3-0 against a rival that fields one soldier.
function wonDuel() {
  const s = createDuelState();
  buyUnit(s, "left", "tank");
  buyUnit(s, "left", "tank");
  buyUnit(s, "right", "soldier");
  while (s.phase !== "over") {
    setReady(s, "left");
    setReady(s, "right");
    fight(s);
    while (s.phase === "roundEnd") stepDuel(s, STEP);
  }
  return s;
}

test("the shop shows each unit, its price and its upgrades, and what can be bought", () => {
  const s = createDuelState({ left: { money: 60 } });
  upgradeUnit(s, "left", "soldier", "damage"); // $20: $40 left
  const view = duelView(s, "left");
  const cards = duelShopEntries(view, "left");
  assert.deepEqual(cards.map((c) => c.type), ["soldier", "motorcycle", "buggy", "tank", "rocket"]);
  assert.equal(entry(view, "left", "soldier").label, "Soldado $10");
  assert.equal(entry(view, "left", "soldier").stars, 1);
  assert.equal(entry(view, "left", "soldier").disabled, false);
  assert.equal(entry(view, "left", "tank").label, "Tanque $50");
  assert.equal(entry(view, "left", "tank").stars, 0);
  assert.equal(entry(view, "left", "tank").disabled, true);
  assert.equal(entry(view, "left", "tank").title, "No hay dinero suficiente");
});

test("the shop is shut with a full army, once ready, and during the fight", () => {
  const full = createDuelState({ left: { money: 1000 } });
  for (let i = 0; i < 12; i++) buyUnit(full, "left", "soldier");
  assert.equal(entry(duelView(full, "left"), "left", "soldier").disabled, true);
  assert.equal(entry(duelView(full, "left"), "left", "soldier").title, "Tope de 12 unidades");

  const s = createDuelState();
  buyUnit(s, "left", "soldier");
  setReady(s, "left");
  assert.equal(entry(duelView(s, "left"), "left", "soldier").disabled, true);
  buyUnit(s, "right", "soldier");
  setReady(s, "right");
  assert.equal(s.phase, "combat");
  assert.equal(entry(duelView(s, "left"), "left", "soldier").disabled, true);
});

test("a unit type's five upgrades, each with its level, its price and whether it can be paid", () => {
  const s = createDuelState({ left: { money: 45, free: { tank: { damage: 5, range: 1 } } } });
  const rows = duelUpgradeRows(duelView(s, "left"), "left", "tank");
  assert.deepEqual(rows.map((r) => r.skill), ["damage", "range", "armor", "rate", "speed"]);
  assert.deepEqual(rows.map((r) => r.name), ["Daño", "Alcance", "Blindaje", "Cadencia", "Velocidad"]);
  const [damage, range, armor] = rows;
  assert.deepEqual({ level: damage.level, levels: damage.levels, maxed: damage.maxed, cost: damage.cost, affordable: damage.affordable }, { level: 5, levels: 5, maxed: true, cost: null, affordable: false });
  assert.deepEqual({ level: range.level, cost: range.cost, affordable: range.affordable }, { level: 1, cost: 30, affordable: true });
  assert.deepEqual({ level: armor.level, cost: armor.cost, affordable: armor.affordable }, { level: 0, cost: 20, affordable: true });
  setReady(s, "left");
  assert.ok(duelUpgradeRows(duelView(s, "left"), "left", "tank").every((r) => !r.affordable), "nothing to buy once ready");
});

test("selling gives the whole price back for a unit bought in this purchase, half for an older one", () => {
  const s = createDuelState();
  const { unit } = buyUnit(s, "left", "tank");
  assert.equal(duelRefund(duelView(s, "left"), unit), 50);
  assert.equal(duelRefund(duelView(s, "left"), { ...unit, round: 0 }), 25);
});

test("the HUD: the league, the round, the money, the army and the score", () => {
  const s = createDuelState({ arena: 2, left: { money: 123.9 } });
  buyUnit(s, "left", "soldier");
  let hud = duelHud(duelView(s, "left"), "left");
  assert.deepEqual(hud, { head: "Duelo · Liga Hierro · Asalto 1", money: "$113", army: "Unidades 1/12", clock: null, mine: 0, theirs: 0, toWin: 3 });

  buyUnit(s, "right", "tank");
  setReady(s, "left");
  setReady(s, "right");
  hud = duelHud(duelView(s, "left"), "left");
  assert.equal(hud.clock, "1:00");
  for (let i = 0; i < 31; i++) stepDuel(s, STEP);
  assert.equal(duelHud(duelView(s, "left"), "left").clock, "0:59");
  fight(s);
  assert.equal(duelHud(duelView(s, "left"), "left").theirs, 1);
  assert.equal(duelHud(duelView(s, "right"), "right").mine, 1);
  assert.equal(duelHud(duelView(s, "left"), "left").clock, null, "no clock on the round's result");

  // Between two players the purchase has its clock.
  assert.equal(duelHud(duelView(createDuelState({ timed: true }), "left"), "left").clock, "0:45");
});

test("the hint says what to do next", () => {
  const s = createDuelState();
  assert.equal(duelHint(duelView(s, "left"), "left"), "Compra tu ejército en la tienda");
  buyUnit(s, "left", "soldier");
  assert.equal(duelHint(duelView(s, "left"), "left"), "Arrastra tus unidades para colocarlas y pulsa «¡Listo!»");
  setReady(s, "left");
  assert.equal(duelHint(duelView(s, "left"), "left"), "Esperando al rival…");
  buyUnit(s, "right", "soldier");
  setReady(s, "right");
  assert.equal(duelHint(duelView(s, "left"), "left"), "");
});

test("the round's banner tells each side how it went and what it earned", () => {
  const s = createDuelState();
  buyUnit(s, "left", "tank");
  buyUnit(s, "left", "tank");
  buyUnit(s, "right", "buggy");
  assert.equal(roundBanner(duelView(s, "left"), "left"), null);
  setReady(s, "left");
  setReady(s, "right");
  assert.equal(roundBanner(duelView(s, "left"), "left"), null);
  fight(s);

  const mine = roundBanner(duelView(s, "left"), "left");
  assert.equal(mine.won, true);
  assert.equal(mine.title, "¡ASALTO GANADO!");
  assert.equal(mine.detail, "Has destruido su ejército");
  assert.equal(mine.income, "+$75");
  assert.equal(mine.earned, "+$10");
  const theirs = roundBanner(duelView(s, "right"), "right");
  assert.equal(theirs.won, false);
  assert.equal(theirs.title, "ASALTO PERDIDO");
  assert.equal(theirs.detail, "Han destruido tu ejército");
  assert.equal(theirs.income, "+$50");

  for (let i = 0; i < ROUND_END_TIME / STEP + 2; i++) stepDuel(s, STEP);
  assert.equal(roundBanner(duelView(s, "left"), "left"), null, "gone when the next purchase starts");
});

test("the banner explains a round that wasn't decided by destroying an army", () => {
  const banner = (reason, winner, side) =>
    roundBanner({ phase: "roundEnd", lastRound: { winner, reason, income: { left: 75, right: 50 } }, sides: { left: { earned: 0 }, right: { earned: 0 } } }, side);
  assert.equal(banner("time", "left", "left").detail, "Se acabó el tiempo: te quedaba más ejército");
  assert.equal(banner("time", "left", "right").detail, "Se acabó el tiempo: al rival le quedaba más ejército");
  assert.equal(banner("damage", "left", "left").detail, "Fuerzas igualadas: hiciste más daño");
  assert.equal(banner("damage", "left", "right").detail, "Fuerzas igualadas: el rival hizo más daño");
  assert.equal(banner("coin", "left", "left").detail, "Empate total: se decidió a suertes");
  assert.equal(banner("empty", "left", "left").detail, "El rival no presentó ejército");
  assert.equal(banner("empty", "left", "right").detail, "No presentaste ejército");
});

test("the duel's result: the score, what was destroyed and what the profile gained", () => {
  const s = wonDuel();
  const before = { ...freshProfile(), xp: 280 };
  const { profile, gained } = recordDuel(before, { arena: 1, won: true, xp: s.sides.left.xp, rival: "computer" });
  const result = duelResult(s, "left", gained, profile);
  assert.equal(result.won, true);
  assert.equal(result.title, "¡VICTORIA!");
  assert.equal(result.score, "3 – 0");
  assert.deepEqual(result.rows, [
    ["Unidades destruidas", "3"],
    ["Experiencia", "+30"],
    ["Nivel", "2"],
  ]);
  assert.deepEqual(result.news, ["¡Subes al nivel 2! Tienes 1 punto de habilidad por asignar"]);
  assert.equal(result.league, "Liga Arena · 1/3 victorias para ascender");

  const lost = duelResult(s, "right", { xp: 0, levels: 0, promoted: false, champion: false }, freshProfile());
  assert.equal(lost.won, false);
  assert.equal(lost.title, "DERROTA");
  assert.equal(lost.score, "0 – 3");
  assert.deepEqual(lost.news, []);
});

test("the result announces a promotion and a championship", () => {
  const s = wonDuel();
  const promoted = duelResult(s, "left", { xp: 30, levels: 0, promoted: true, champion: false }, { ...freshProfile(), league: 2 });
  assert.deepEqual(promoted.news, ["¡Asciendes a la liga Hierro!"]);
  assert.equal(promoted.league, "Liga Hierro · 0/3 victorias para ascender");

  const champ = duelResult(s, "left", { xp: 30, levels: 2, promoted: false, champion: true }, { ...freshProfile(), xp: 900, level: 3, league: 5, leagueWins: 3, champion: true });
  assert.deepEqual(champ.news, ["¡Subes al nivel 3! Tienes 2 puntos de habilidad por asignar", "¡Campeón de la liga Oro!"]);
  assert.equal(champ.league, "Campeón de la liga Oro");
});

test("experience within the level, for the profile's bar", () => {
  assert.deepEqual(xpProgress(freshProfile()), { have: 0, need: 300 });
  assert.deepEqual(xpProgress({ ...freshProfile(), xp: 950, level: 3 }), { have: 50, need: 900 });
  assert.deepEqual(xpProgress({ ...freshProfile(), xp: 50000, level: 15 }), { have: 0, need: null });
});

test("the profile's screen: level, league, points and which arenas are open", () => {
  let p = recordDuel(freshProfile(), { arena: 1, won: true, xp: 950, rival: "computer" }).profile; // level 3
  p = assignPoint(p, "tank", "armor").profile;
  p = { ...p, league: 3, leagueWins: 2 };
  const info = lobbyInfo(p);
  assert.equal(info.level, 3);
  assert.deepEqual(info.xp, { have: 50, need: 900 });
  assert.equal(info.league, "Liga Bronce · 2/3 victorias para ascender");
  assert.equal(info.pointsFree, 1);
  assert.equal(info.points.tank.armor, 1);
  assert.equal(info.points.soldier.damage, 0);
  assert.deepEqual(info.arenas, [
    { id: 1, name: "Arena", locked: false, top: false },
    { id: 2, name: "Hierro", locked: false, top: false },
    { id: 3, name: "Bronce", locked: false, top: true },
    { id: 4, name: "Plata", locked: true, top: false },
    { id: 5, name: "Oro", locked: true, top: false },
  ]);
  assert.equal(lobbyInfo({ ...p, league: 5, leagueWins: 1 }).league, "Liga Oro · 1/3 victorias para ser campeón");
  assert.equal(lobbyInfo({ ...p, league: 5, leagueWins: 3, champion: true }).league, "Campeón de la liga Oro");
});

// ------------------------------------------------------------ between two players

test("a duel between players says so in its result: it doesn't count for the league", () => {
  const s = wonDuel();
  const { profile, gained } = recordDuel(freshProfile(), { arena: 2, won: true, xp: s.sides.left.xp, rival: "player" });
  const result = duelResult(s, "left", gained, profile, "player");
  assert.equal(result.title, "¡VICTORIA!");
  assert.equal(result.league, "Duelo entre jugadores: no cuenta para la liga");
  assert.deepEqual(result.rows[1], ["Experiencia", "+38"]);
  assert.equal(duelResult(s, "left", gained, profile).league, "Liga Arena · 0/3 victorias para ascender");
});

test("the notice over a duel on the home network: who is awaited, and whose pause it is", () => {
  const net = (over) => ({ kind: "duel", you: "left", waiting: false, gone: null, pausedBy: null, ...over });
  assert.equal(duelNotice(net({ waiting: true }), "http://192.168.1.20:8421"), "Esperando al otro jugador: que abra http://192.168.1.20:8421 en su aparato");
  assert.equal(duelNotice(net({ gone: "right", pausedBy: "right" }), "x"), "El rival se ha desconectado. Esperando a que vuelva…");
  assert.equal(duelNotice(net({ pausedBy: "right" }), "x"), "Pausa: el rival ha parado el duelo");
  assert.equal(duelNotice(net({ pausedBy: "left" }), "x"), "", "one's own pause needs no telling (the screen says PAUSA)");
  assert.equal(duelNotice(net({}), "x"), "");
  assert.equal(duelNotice(net({ you: null }), "x"), "Estás viendo el duelo de otros dos jugadores");
  assert.equal(duelNotice(net({ you: null, waiting: true }), "x"), "Estás viendo el duelo de otros dos jugadores");
});

// (The user's, 2026-11-27, of the Duelo Matemático: "does the damage take
// the kind of vehicle into account? Choosing one or another should be
// rewarded." It does -- duel.js's units -- and the hangar says so.)
test("the hangar's hint: what to buy with nothing bought, what each vehicle is good for when one is picked", () => {
  const view = { sides: { left: { army: [] } } };
  const empty = hangarHint(view, "left", null);
  assert.match(empty, /tanque/i);
  assert.match(empty, /lanzacohetes/i);
  const bought = { sides: { left: { army: [{ id: 1, type: "tank" }] } } };
  assert.match(hangarHint(bought, "left", null), /A la batalla/);
  // Each kind of unit, by what duel.js makes of it.
  for (const [type, unit] of Object.entries(DUEL_UNITS)) {
    const tip = hangarHint(bought, "left", { id: 1, type });
    assert.ok(tip.length > 20 && tip.length < 130, `${type}: ${tip}`);
    if (unit.light) assert.match(tip, /ligera|ligero/i, `${type} has a light weapon`);
    if (unit.armored) assert.match(tip, /aguanta/i, `${type} is armoured`);
    if (unit.antiArmor) assert.match(tip, /tanques/i, `${type} is made against armour`);
  }
});

// (Three and four players, all against all: the user's, 2026-11-29.)
test("a round of several players: its banner says who took it, and the duel's result everybody's rounds", () => {
  const s = createMusicalDuel({ arena: 1, seed: 3, players: 4, cpus: { right: "easy", fourth: "hard" } });
  s.phase = "roundEnd";
  s.lastRound = { round: 1, winner: "left", reason: "wipe", income: { left: 75, right: 50, third: 50, fourth: 50 } };
  const won = roundBanner(s, "left");
  assert.equal(won.won, true);
  assert.equal(won.title, "¡ASALTO GANADO!");
  assert.match(won.detail, /último en pie/);
  const lost = roundBanner(s, "third");
  assert.equal(lost.won, false);
  assert.match(lost.detail, /Jugador 1/, "who won it, by name");
  s.lastRound = { ...s.lastRound, winner: "fourth", reason: "time" };
  assert.match(roundBanner(s, "left").detail, /CPU difícil/);
  assert.match(roundBanner(s, "fourth").detail, /más ejército/);
  // The end of the duel: one's own rounds first, then the others' in order.
  s.phase = "over";
  s.winner = "fourth";
  s.wins = { left: 1, right: 0, third: 2, fourth: 3 };
  const profile = { level: 2, points: {}, league: 1, leagueWins: 0, champion: false };
  const gained = { xp: 0, levels: 0, promoted: false, champion: false };
  const mine = duelResult(s, "third", gained, profile, "computer");
  assert.equal(mine.won, false);
  assert.equal(mine.score, "2 – 1 – 0 – 3");
  assert.ok(mine.news.some((line) => /Gana el duelo CPU difícil/.test(line)));
  assert.equal(duelResult(s, "fourth", gained, profile, "computer").title, "¡VICTORIA!");
  // Between two it says what it always said.
  const two = createMusicalDuel({ arena: 1, seed: 3 });
  two.phase = "over";
  two.winner = "left";
  two.wins = { left: 3, right: 1 };
  assert.equal(duelResult(two, "left", gained, profile, "computer").score, "3 – 1");
});

test("a duel of several waiting for its players says how many are still to come", () => {
  const seat = (connected) => ({ taken: connected, connected, ready: false });
  const net = { you: "left", waiting: true, sides: { left: seat(true), third: seat(false), fourth: seat(false) } };
  assert.equal(duelNotice(net, "http://casa:8421"), "Esperando a 2 jugadores: que abran http://casa:8421 en su aparato");
  net.sides.third = seat(true);
  assert.equal(duelNotice(net, "http://casa:8421"), "Esperando al otro jugador: que abra http://casa:8421 en su aparato");
});

// (The top's right-hand corner is the game's buttons', and there is one
// more of them since the music's own: a duel of four's score ran under them.)
test("a duel of several's score stays between the top's words and the game's buttons: moved over, and made smaller only if it must", () => {
  // Room to spare: in the middle, whole.
  assert.deepEqual(scoreRowPlace({ total: 300, from: 250, limit: 1100, mid: 600 }), { x: 450, scale: 1 });
  // The buttons reach in: it moves left of them.
  assert.deepEqual(scoreRowPlace({ total: 500, from: 250, limit: 800, mid: 600 }), { x: 300, scale: 1 });
  // The words reach in: right of them.
  assert.deepEqual(scoreRowPlace({ total: 500, from: 400, limit: 1100, mid: 600 }), { x: 400, scale: 1 });
  // No room for all of it: smaller, from the words to the buttons.
  const tight = scoreRowPlace({ total: 600, from: 250, limit: 700, mid: 600 });
  assert.equal(tight.x, 250);
  assert.equal(tight.scale, 0.75);
  assert.ok(Math.abs(tight.x + 600 * tight.scale - 700) < 1e-9);
  // ... but never too small to read: then it overlaps rather than vanish.
  assert.equal(scoreRowPlace({ total: 600, from: 250, limit: 400, mid: 600 }).scale, 0.6);
});
