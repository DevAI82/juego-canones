// Who plays a musical duel or a Duelo Matemático of up to four (the
// user's, 2026-11-29: "on choosing the game, the number of players, and
// for each whether it is the CPU or a person; and each CPU's level: easy,
// medium, hard"). What the menu asks for is a list of players, one a side
// in the duel's order:
//
//   [{ kind: "human" }, { kind: "cpu", level: "hard" }, ...]
//
// Here: that list made sound, what a duel is created with from it, the
// computer's shopping for the sides it plays, and what each player is
// called on screen. No page, and no duel of its own: duelRhythm.js has the
// rules, duelScreen.js and host.js run them.
import { ALL_SIDES, sidesOf, teamsOf, createDuelState } from "./duel.js";
import { playTurn, freeSkills, gradeStart } from "./duelAI.js";
import { CPU_LEVELS } from "./duelRhythm.js";

export const LEVEL_NAMES = { easy: "fácil", medium: "medio", hard: "difícil" };
// How the computer shops at each level (duelAI.js's grades: the higher, the
// more it buys against what its rival fielded, the more it spends on
// upgrades, and from the third on it stands in formation). Everybody
// starts with the same money: the level is how it plays, not what it has.
const SHOPS_AS = { easy: 1, medium: 2, hard: 3 };
// The duel itself -- armies that fight by themselves (the user's,
// 2026-11-29: up to four there too, "and the CPU's level to choose").
// There the army is everything, and a better head alone doesn't show:
// with the same money the hard computer beat the easy one in 29 duels of
// 60 (tools/duel/free_duels.mjs). So a level is a head (duelAI.js's
// grades) and a kit: the easy one starts with less money than a person,
// the middle one with as much, the hard one with more and some skill
// levels. First figures, set with duels among computers: nobody has played
// against them yet.
export const DUEL_LEVELS = {
  easy: { head: 1, money: 80, free: 0 },
  medium: { head: 3, money: 100, free: 0 },
  hard: { head: 5, money: 130, free: 3 },
};

// The sides the computer plays in a duel of chosen players, by level:
// { right: "easy", ... } -- a musical one keeps them with its music, the
// duel itself in the state (`cpus`, there even with nobody for the
// computer: it is what says the duel was made from a list of players).
export const cpusOf = (state) => (state.musical ? state.musical.cpus : state.cpus) || {};

// The duel itself among these players (a list as the menu's): people
// start as in any duel, the computer's sides with their level's kit; three
// or four have ground of their own each. `timed`: the purchase has a
// clock (several people). `teams`: four of them, two against two -- the
// first and the third against the second and the fourth (duel.js).
export function createPartyDuel({ arena = 1, seed = 1, timed = false, players, teams = false } = {}) {
  const setup = partySetup(players);
  const starts = {};
  for (const [side, level] of Object.entries(setup.cpus)) {
    const kit = DUEL_LEVELS[level] || DUEL_LEVELS.medium;
    starts[side] = { money: kit.money, free: freeSkills(kit.free, seed) };
  }
  const state = createDuelState({ arena, seed, timed, players: setup.players, spread: true, teams, ...starts });
  state.cpus = setup.cpus;
  // Each side's colour (looks only: duelDraw.js).
  const colors = partyColors(soundParty(players));
  state.colors = Object.fromEntries(sidesOf(state).map((side, i) => [side, colors[i]]));
  return state;
}

// The league's duel -- the one against the computer of the player's
// league, that counts for the profile -- against up to three of them at
// once, everybody against everybody (the user's, 2026-12-05: "the
// four-player option with a league mode too"). `me`: what the player
// starts with (the profile's: duelProfile.js's startOf); `grade`: the
// league's computer (duelAI.js). Against one it is the duel it always
// was, to the letter; against more the state says so (`league`: the
// grade), each side has ground of its own, and each rival took its free
// levels its own way.
export function createLeagueDuel({ arena = 1, seed = 1, me, grade = 1, rivals = 1 } = {}) {
  const n = Math.max(1, Math.min(ALL_SIDES.length - 1, Math.floor(Number(rivals)) || 1));
  if (n === 1) return createDuelState({ arena, seed, left: me, right: gradeStart(grade, seed) });
  const state = createDuelState({
    arena,
    seed,
    players: n + 1,
    spread: true,
    left: me,
    right: gradeStart(grade, seed),
    third: gradeStart(grade, seed + 3),
    fourth: gradeStart(grade, seed + 5),
  });
  state.league = grade;
  return state;
}

// The league's computers shop, each for its own side, and say they are
// ready (as cpusShop, for a duel of chosen players). Returns the sides.
export function leagueShop(state) {
  const done = [];
  if (!state.league) return done;
  for (const side of sidesOf(state).slice(1)) {
    if (state.phase !== "buy" || state.sides[side].ready) continue;
    playTurn(state, side, state.league);
    done.push(side);
  }
  return done;
}

// A colour each player (the user's, 2026-12-05: "that you can choose each
// player's colour: blue, red, green, yellow"): the one each chose, no two
// alike -- of two who chose the same, and for whoever chose none or one
// that isn't a colour, the first still free. In the players' order.
export const PLAYER_COLORS = ["blue", "red", "green", "gold"];
export const COLOR_NAMES = { blue: "azul", red: "rojo", green: "verde", gold: "amarillo" };
export function partyColors(players) {
  const list = (Array.isArray(players) ? players : []).slice(0, PLAYER_COLORS.length);
  const taken = new Set();
  const chosen = list.map((player) => {
    const color = player && PLAYER_COLORS.includes(player.color) && !taken.has(player.color) ? player.color : null;
    if (color) taken.add(color);
    return color;
  });
  return chosen.map((color) => {
    if (color) return color;
    const free = PLAYER_COLORS.find((one) => !taken.has(one));
    taken.add(free);
    return free;
  });
}

// What a side's team is called, in a duel by teams.
export function teamName(state, side) {
  return `Equipo ${teamsOf(state).findIndex((team) => team.includes(side)) + 1}`;
}

// A list of players as it should be: two to four of them, each a person or
// the computer at a level. (Anything else in it is put right: fewer than
// two are made up with the computer at the middle level, a level that
// isn't one is the middle one.)
// (A player may come with a colour of their choice -- `color`, one of
// PLAYER_COLORS --, which is kept; anything else there is dropped.)
export function soundParty(players) {
  const list = (Array.isArray(players) ? players : []).slice(0, ALL_SIDES.length).map((player) => {
    const color = player && PLAYER_COLORS.includes(player.color) ? { color: player.color } : {};
    if (player && player.kind === "human") return { kind: "human", ...color };
    const level = player && CPU_LEVELS[player.level] ? player.level : "medium";
    return { kind: "cpu", level, ...color };
  });
  if (list.length === 0) list.push({ kind: "human" });
  while (list.length < 2) list.push({ kind: "cpu", level: "medium" });
  return list;
}

// What a duel of these players is created with (duelRhythm.js's
// createMusicalDuel): { players: how many, cpus: { side: level },
// humans: the sides people play, in order }.
export function partySetup(players) {
  const list = soundParty(players);
  const cpus = {};
  const humans = [];
  list.forEach((player, i) => {
    if (player.kind === "cpu") cpus[ALL_SIDES[i]] = player.level;
    else humans.push(ALL_SIDES[i]);
  });
  return { players: list.length, cpus, humans };
}

// The list of players a duel was created from, back (for a rematch).
export function partyOf(state) {
  const cpus = cpusOf(state);
  const colors = state.colors || {};
  return sidesOf(state).map((side) => ({ ...(cpus[side] ? { kind: "cpu", level: cpus[side] } : { kind: "human" }), ...(colors[side] ? { color: colors[side] } : {}) }));
}

// The computer shops for the sides it plays that haven't yet, and says it
// is ready (duelAI.js). Call it when a purchase opens. Returns the sides
// it shopped for.
export function cpusShop(state) {
  const done = [];
  if (state.phase !== "buy") return done;
  const cpus = cpusOf(state);
  const head = (level) => (state.musical ? SHOPS_AS[level] || SHOPS_AS.medium : (DUEL_LEVELS[level] || DUEL_LEVELS.medium).head);
  for (const side of sidesOf(state)) {
    const level = cpus[side];
    // (A purchase may end with the last of them: the fight starts.)
    if (!level || state.phase !== "buy" || state.sides[side].ready) continue;
    playTurn(state, side, head(level));
    done.push(side);
  }
  return done;
}

// What each player is called, for whoever plays `me` (null: somebody only
// watching): { side: name } -- «Tú»; the computer by its level; any other
// person by their place in the duel.
export function partyNames(view, me) {
  const cpus = cpusOf(view);
  // (A duel seen from a side of its own -- duelNet.js's seenFrom -- says
  // which place each side's player has in it.)
  const seats = (view.musical && view.musical.seats) || {};
  const names = {};
  sidesOf(view).forEach((side, i) => {
    if (side === me) names[side] = "Tú";
    else if (view.league) names[side] = `Rival ${i}`; // (the league's computers: the sides after the player's)
    else if (cpus[side]) names[side] = `CPU ${LEVEL_NAMES[cpus[side]] || LEVEL_NAMES.medium}`;
    else names[side] = `Jugador ${seats[side] || i + 1}`;
  });
  return names;
}

// The sides in the order the screen shows them to whoever plays `me`:
// theirs first, then the others as they come.
export function partyOrder(view, me) {
  const order = sidesOf(view);
  return order.includes(me) ? [me, ...order.filter((side) => side !== me)] : [...order];
}

// Where a list of players can be played from this page, and what to tell
// whoever is choosing them: { how, note }.
//   how: "local" -- in this browser: one person (or none: a duel to
//        watch) and the computer; "net" -- several people, each on their
//        own device, which the house's server holds (`networked`: this
//        page is its own); "shared" -- two people at this keyboard (a
//        Duelo Matemático only: `math`), which away from home is the only
//        way for two and at home is theirs to choose (`sameKeyboard`);
//        null -- not from this page.
export function partyPlan(players, { networked = false, math = false, sameKeyboard = false } = {}) {
  const list = soundParty(players);
  const people = list.filter((player) => player.kind === "human").length;
  const cpus = list.length - people;
  if (people === 0) return { how: "local", note: "Solo CPU: verás el duelo sin jugar" };
  if (people === 1) return { how: "local", note: `Tú contra ${cpus} CPU` };
  if (canShare(list, math) && (sameKeyboard || !networked)) {
    return { how: "shared", note: `Dos personas en este teclado: Jugador 1 responde con 1 2 3 4 y Jugador 2 con 7 8 9 0 (o el teclado numérico)${cpus ? `. Más ${cpus} CPU` : ""}` };
  }
  if (networked) {
    return { how: "net", note: `${people} personas, cada una en su aparato: las demás abren esta misma dirección y se unen${cpus ? `. Más ${cpus} CPU` : ""}` };
  }
  return { how: null, note: "Para que jueguen varias personas, cada una en su aparato, hace falta el servidor de casa. Aquí: una persona y hasta tres CPU" };
}

// The list with its first person in the first place (on one device the
// player's army is the left one), the others keeping their order.
export function humanFirst(players) {
  const list = soundParty(players);
  const first = list.findIndex((player) => player.kind === "human");
  if (first > 0) list.unshift(...list.splice(first, 1));
  return list;
}

// Whether these players can share one keyboard: a Duelo Matemático (four
// keys a player; a song's seven don't fit twice) of exactly two people.
export function canShare(players, math) {
  return Boolean(math) && soundParty(players).filter((player) => player.kind === "human").length === 2;
}

// The list with its people in the first places (two at one keyboard have
// the left and the right sides), the computer's after them.
export function humansFirst(players) {
  const list = soundParty(players);
  return [...list.filter((player) => player.kind === "human"), ...list.filter((player) => player.kind !== "human")];
}
