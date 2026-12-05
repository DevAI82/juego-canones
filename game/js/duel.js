// The duel minigame (docs/2026-11-22-duelo-design.md): two small armies,
// bought, upgraded and placed by their players, fight by themselves in an
// arena, round after round; the first side to win three rounds wins.
//
// This file is the whole game without a screen: a state (a plain object
// that survives JSON), the players' actions on it, and stepDuel, which
// moves it forward in time. It never looks at the clock or at Math.random:
// time comes in through stepDuel, cut into steps of the same length, and
// the few rolls of the dice come from a seed kept in the state. The same
// actions on the same seed therefore always give the same fight, which is
// what lets tests check it, bots play thousands of duels to tune it, and
// two computers agree on a fight by sending each other only what they
// bought.
import { ARENA, ZONES, arenaOf, ownZones, zonesMiddle } from "./duelArenas.js";

export const SIDES = ["left", "right"];
export const otherSide = (side) => (side === "left" ? "right" : "left");
// A duel of more than two (the musical duel and the Duelo Matemático, for
// up to four players, all against all: duelRhythm.js) has these sides, in
// this order; a state then names its own in `order`. A duel of two has no
// `order`, and is as it always was.
export const ALL_SIDES = ["left", "right", "third", "fourth"];
export const sidesOf = (state) => state.order || SIDES;
// Four may fight by teams, two against two (the user's, 2026-12-05:
// "everybody against everybody or by teams"): the state then says which
// team each side is of -- `teams`, { side: 0 or 1 } --, the two on the
// left of the arena against the two on the right. Allies never shoot each
// other, a round is a team's, and so is the duel.
const TEAMS_OF_FOUR = { left: 0, right: 1, third: 0, fourth: 1 };
// The duel's sides grouped by team; each one alone when there are none.
export function teamsOf(state) {
  const sides = sidesOf(state);
  if (!state.teams) return sides.map((side) => [side]);
  const numbers = [...new Set(sides.map((side) => state.teams[side]))];
  return numbers.map((team) => sides.filter((side) => state.teams[side] === team));
}
// A side and whoever fights with it.
export const alliesOf = (state, side) => (state.teams ? sidesOf(state).filter((other) => state.teams[other] === state.teams[side]) : [side]);
// Whether two sides fight each other.
export const areFoes = (state, a, b) => (state.teams ? state.teams[a] !== state.teams[b] : a !== b);
// The third side deploys on the left side's ground and the fourth on the
// right one's (duelArenas.js has two zones): where a unit stands matters
// within its own army only -- who is in front, who is beside whom.
const HOME = { third: "left", fourth: "right" };
export const homeSide = (side) => HOME[side] || side;
// (That is the musical duels', whose armies never move. Where three or
// four armies fight each other -- the duel itself -- each has ground of its
// own, kept in the state: `zones`, duelArenas.js's ownZones.)
export const zoneOf = (side, state = null) => (state && state.zones && state.zones[side]) || ZONES[homeSide(side)];
// The way a side's army looks as a fight starts (radians): at the rival
// across the arena, or from its own ground at the middle of them all.
export function facingOf(side, state = null) {
  if (state && state.zones && state.zones[side]) {
    const z = state.zones[side];
    const mid = zonesMiddle(state.zones);
    return Math.atan2(mid.y - (z.y0 + z.y1) / 2, mid.x - (z.x0 + z.x1) / 2);
  }
  return homeSide(side) === "left" ? 0 : Math.PI;
}

export const START_MONEY = 100;
export const UNIT_CAP = 12; // units a side
export const ROUNDS_TO_WIN = 3;
export const ROUND_INCOME = 50; // to each side after a round
export const WIN_BONUS = 25; // more to the round's winner
// Destroying a unit pays this share of its price in all, paid hit by hit
// in proportion to the health taken.
export const KILL_SHARE = 0.5;
export const COMBAT_TIME = 60; // s a fight lasts at most
// The purchase has a clock only between two players (state.timed).
export const BUY_TIME_FIRST = 45;
export const BUY_TIME = 30;
export const ROUND_END_TIME = 4; // s the round's result stays on screen
export const STEP = 1 / 30; // s of a tick of the fight

// The shop, cheapest first: the attack mode's units at its prices
// (duel.test.js holds them together). Their other numbers are the duel's
// own: the attack mode's are meant against towers, and unit against unit
// ten soldiers would roll over two tanks. Each unit has a part to play,
// and no kind beats every other:
//   soldier     cheap and many: the first round's army; falls to splash
//   motorcycle  very fast: under a rocket truck's guns before it reloads
//   buggy       the all-rounder among the light units
//   tank        armoured: light weapons (the three above) do it less damage
//   rocket      long range, splash, and a warhead for armour; slow, and
//               blind to what is right on top of it
// hp, speed (px/s), range (px), damage a shot, cooldown (s between shots),
// radius (px, how much room it takes: about half the length of its picture,
// so that units stand apart on screen as they do in the fight), splash (px
// round its target), antiArmor (times its damage on an armoured unit),
// minRange (px: nearer than this it can't shoot).
//
// Tuned with simulated fights between armies of one kind of unit at the
// same money (docs/2026-11-24-duelo-equilibrio-plan.md; duel.test.js keeps
// the outcome): tanks beat anything light, rockets beat tanks, motorcycles
// and buggies beat rockets, and ten soldiers hold their own in round 1.
export const DUEL_ORDER = ["soldier", "motorcycle", "buggy", "tank", "rocket"];
export const DUEL_UNITS = {
  soldier: { price: 10, hp: 34, speed: 45, range: 90, damage: 3.5, cooldown: 1.0, radius: 8, light: true },
  motorcycle: { price: 15, hp: 40, speed: 120, range: 80, damage: 5, cooldown: 0.8, radius: 11, light: true },
  buggy: { price: 20, hp: 55, speed: 80, range: 110, damage: 5, cooldown: 0.8, radius: 16, light: true },
  tank: { price: 50, hp: 180, speed: 38, range: 130, damage: 14, cooldown: 2.0, radius: 22, armored: true },
  rocket: { price: 70, hp: 90, speed: 34, range: 260, damage: 26, cooldown: 3.0, radius: 22, splash: 45, antiArmor: 2.5, minRange: 80 },
};
export const LIGHT_VS_ARMOR = 0.65; // a light weapon's damage on an armoured unit (tuned)
export const SPLASH_SHARE = 0.4; // of a splash weapon's damage, to the others near its target (tuned)

// Five skills a unit type, five levels each, the attack mode's effects.
// Level k costs baseCost x k and multiplies one number once more: armour
// raises health, rate shortens the wait between shots.
export const SKILLS = ["damage", "range", "armor", "rate", "speed"];
export const DUEL_UPGRADES = {
  damage: { levels: 5, baseCost: 20, mult: 1.25 },
  range: { levels: 5, baseCost: 15, mult: 1.15 },
  armor: { levels: 5, baseCost: 20, mult: 1 / 0.85 },
  rate: { levels: 5, baseCost: 20, mult: 0.85 },
  speed: { levels: 5, baseCost: 15, mult: 1.06 },
};

const refuse = (reason) => ({ ok: false, reason });

// ------------------------------------------------------------ the state

// The next number of the state's own dice, from 0 up to (not including) 1
// (the "mulberry32" generator: small, and all it needs to remember is one
// whole number, state.rng).
export function duelRandom(state) {
  state.rng = (state.rng + 0x6d2b79f5) | 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// A side at the start of a duel. `free`: skill levels it starts with
// (free[type][skill], from a profile's points or the computer's grade);
// what makes no sense in it is left out.
function freshSide({ money = START_MONEY, free = {} } = {}) {
  const upgrades = {};
  for (const type of DUEL_ORDER) {
    upgrades[type] = {};
    for (const skill of SKILLS) {
      const level = Math.floor(Number(free?.[type]?.[skill]) || 0);
      upgrades[type][skill] = Math.max(0, Math.min(DUEL_UPGRADES[skill].levels, level));
    }
  }
  return {
    money,
    upgrades,
    ready: false,
    // The army its player has bought and placed: { id, type, x, y, round }
    // (round: the one it was bought in). It lasts the whole duel; a fight
    // works on copies (state.units), so every round it starts whole.
    army: [],
    // This round's fight: money earned and damage done, both in money.
    earned: 0,
    damage: 0,
    // The whole duel: enemy units destroyed, by type, and their prices
    // added up -- the experience the profile gets.
    destroyed: {},
    xp: 0,
    shown: null, // see remember()
  };
}

// `timed`: the purchase has a clock (two players). `left` and `right`:
// { money, free } for a side that doesn't start as everybody does.
// `players`: how many sides, two unless told (three or four: `third` and
// `fourth` as `left` and `right`). `spread`: three or four have ground of
// their own each (state.zones) -- for armies that fight each other.
// `teams`: four fight two against two (state.teams).
export function createDuelState({ arena = 1, seed = 1, timed = false, players = 2, spread = false, teams = false, left, right, third, fourth } = {}) {
  const count = Math.max(2, Math.min(ALL_SIDES.length, Math.floor(Number(players)) || 2));
  const state = {
    mode: "duel",
    arena: arenaOf(arena).id,
    timed: Boolean(timed),
    phase: "buy", // "buy" -> "combat" -> "roundEnd" -> "buy" ... -> "over"
    round: 1,
    clock: timed ? BUY_TIME_FIRST : null, // s left of the phase; null: no clock
    wins: { left: 0, right: 0 },
    sides: { left: freshSide(left), right: freshSide(right) },
    units: [], // the fight's units
    shots: [], // what the screen draws of the shots; no part in the result
    lastRound: null,
    winner: null,
    rng: seed | 0,
    nextId: 1,
    acc: 0, // time not yet turned into ticks
  };
  if (count > 2) {
    const start = { third, fourth };
    state.order = ALL_SIDES.slice(0, count);
    for (const side of state.order.slice(2)) {
      state.wins[side] = 0;
      state.sides[side] = freshSide(start[side]);
    }
    if (spread) state.zones = ownZones(state.order);
    if (teams && count === ALL_SIDES.length) state.teams = { ...TEAMS_OF_FOUR };
  }
  remember(state);
  return state;
}

// What a side lets its rival know while both shop: how it stood when the
// purchase began -- the army of the last fight, and its money and upgrades
// before it spent anything (side.shown). What it buys and where it puts it
// stays hidden until the fight.
function remember(state) {
  for (const side of sidesOf(state)) {
    const mine = state.sides[side];
    mine.shown = JSON.parse(JSON.stringify({ army: mine.army, money: mine.money, upgrades: mine.upgrades }));
  }
}

// The duel as this side may see it, as a copy: while shopping, the rival
// is as it was when the purchase began; in a fight and after it, all of it.
// It is what the computer opponent decides from, and what the home server
// sends each player -- and, with no side (null), somebody only watching,
// who sees neither side's shopping.
export function duelView(state, side) {
  const view = JSON.parse(JSON.stringify(state));
  if (state.phase === "buy") {
    for (const other of sidesOf(state)) {
      if (other === side) continue;
      const hidden = view.sides[other];
      hidden.army = hidden.shown.army;
      hidden.money = hidden.shown.money;
      hidden.upgrades = hidden.shown.upgrades;
    }
  }
  return view;
}

// A unit type's numbers at these upgrade levels.
export function unitStats(type, levels) {
  const def = DUEL_UNITS[type];
  const up = DUEL_UPGRADES;
  return {
    maxHp: Math.round(def.hp * up.armor.mult ** levels.armor),
    speed: def.speed * up.speed.mult ** levels.speed,
    range: def.range * up.range.mult ** levels.range,
    damage: def.damage * up.damage.mult ** levels.damage,
    cooldown: def.cooldown * up.rate.mult ** levels.rate,
  };
}

// What the next level of this skill costs this side; null at the top.
export function upgradeCost(state, side, type, skill) {
  const level = state.sides[side].upgrades[type][skill];
  if (level >= DUEL_UPGRADES[skill].levels) return null;
  return DUEL_UPGRADES[skill].baseCost * (level + 1);
}

// ------------------------------------------------------------ placing

export const PLACE_GAP = 2; // px kept between a placed unit and what is beside it

function insideZone(state, side, x, y, radius) {
  const z = zoneOf(side, state);
  return x - radius >= z.x0 && x + radius <= z.x1 && y - radius >= z.y0 && y + radius <= z.y1;
}

function isClear(state, side, x, y, radius, ignoreId) {
  for (const o of arenaOf(state.arena).obstacles) {
    if (Math.hypot(o.x - x, o.y - y) < o.r + radius + PLACE_GAP) return false;
  }
  for (const u of state.sides[side].army) {
    if (u.id === ignoreId) continue;
    if (Math.hypot(u.x - x, u.y - y) < DUEL_UNITS[u.type].radius + radius + PLACE_GAP) return false;
  }
  return true;
}

// Whether a unit of this radius may stand at (x, y) on this side: inside
// its zone, off the obstacles and off the side's other units (`ignoreId`:
// the unit being moved, which doesn't block itself).
export function canPlace(state, side, x, y, radius, ignoreId = null) {
  return insideZone(state, side, x, y, radius) && isClear(state, side, x, y, radius, ignoreId);
}

// Where a new unit goes: the free place nearest the middle of its side's
// zone, on a grid wide enough for the biggest unit. The player then drags
// it where they want it.
const GRID = 52;
function freePlace(state, side, radius) {
  const z = zoneOf(side, state);
  const cx = (z.x0 + z.x1) / 2;
  const cy = (z.y0 + z.y1) / 2;
  const places = [];
  for (let x = z.x0 + GRID / 2; x <= z.x1 - GRID / 2; x += GRID) {
    for (let y = z.y0 + GRID / 2; y <= z.y1 - GRID / 2; y += GRID) {
      places.push({ x, y, d: Math.hypot(x - cx, y - cy) });
    }
  }
  // By distance, then by place, so that the order never depends on how a
  // browser happens to sort equal distances.
  places.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
  return places.find((p) => canPlace(state, side, p.x, p.y, radius)) || null;
}

// ------------------------------------------------------------ the actions
// Each returns { ok: true, ... } or { ok: false, reason }, and changes
// nothing when it refuses.

// Why this side may not shop right now, or null.
function shopClosed(state, side) {
  if (state.phase !== "buy") return "phase";
  if (state.sides[side].ready) return "ready";
  return null;
}

export function buyUnit(state, side, type) {
  const closed = shopClosed(state, side);
  if (closed) return refuse(closed);
  const def = DUEL_UNITS[type];
  if (!def) return refuse("type");
  const mine = state.sides[side];
  if (mine.army.length >= UNIT_CAP) return refuse("cap");
  if (mine.money < def.price) return refuse("money");
  const place = freePlace(state, side, def.radius);
  if (!place) return refuse("room");
  mine.money -= def.price;
  const unit = { id: state.nextId++, type, x: place.x, y: place.y, round: state.round };
  mine.army.push(unit);
  return { ok: true, unit };
}

// A unit bought in this same purchase gives its whole price back (a slip
// of the finger costs nothing); an older one, half.
export function sellUnit(state, side, id) {
  const closed = shopClosed(state, side);
  if (closed) return refuse(closed);
  const mine = state.sides[side];
  const index = mine.army.findIndex((u) => u.id === id);
  if (index < 0) return refuse("unit");
  const unit = mine.army[index];
  const price = DUEL_UNITS[unit.type].price;
  const refund = unit.round === state.round ? price : price / 2;
  mine.army.splice(index, 1);
  mine.money += refund;
  return { ok: true, refund };
}

export function moveUnit(state, side, id, x, y) {
  const closed = shopClosed(state, side);
  if (closed) return refuse(closed);
  const unit = state.sides[side].army.find((u) => u.id === id);
  if (!unit) return refuse("unit");
  const radius = DUEL_UNITS[unit.type].radius;
  if (!insideZone(state, side, x, y, radius)) return refuse("zone");
  if (!isClear(state, side, x, y, radius, id)) return refuse("blocked");
  unit.x = x;
  unit.y = y;
  return { ok: true };
}

// One more level of a skill for every unit of this type the side has or
// buys later.
export function upgradeUnit(state, side, type, skill) {
  const closed = shopClosed(state, side);
  if (closed) return refuse(closed);
  if (!DUEL_UNITS[type]) return refuse("type");
  if (!DUEL_UPGRADES[skill]) return refuse("skill");
  const cost = upgradeCost(state, side, type, skill);
  if (cost === null) return refuse("max");
  const mine = state.sides[side];
  if (mine.money < cost) return refuse("money");
  mine.money -= cost;
  mine.upgrades[type][skill] += 1;
  return { ok: true, level: mine.upgrades[type][skill], cost };
}

// «¡Listo!»: this side has finished shopping. It can take it back while
// the other side hasn't said it too; when both have, the fight starts.
export function setReady(state, side, ready = true) {
  if (state.phase !== "buy") return refuse("phase");
  state.sides[side].ready = Boolean(ready);
  if (sidesOf(state).every((s) => state.sides[s].ready)) startCombat(state);
  return { ok: true };
}

// ------------------------------------------------------------ the fight
// A fight works on its own units (state.units), made from the two armies
// when it starts; the armies themselves are never touched, which is how
// every round starts with them whole.
//
// Neither side may have an advantage from the order things are worked out
// in, so a tick is done in stages, each from what the stage before left:
// everybody decides, then everybody moves, then the shots land together.
// Two mirrored armies therefore fight a mirrored fight.

// A fight's unit, from an army's. `index`: its place in its army's list.
function fightUnit(state, side, unit, index) {
  const def = DUEL_UNITS[unit.type];
  const stats = unitStats(unit.type, state.sides[side].upgrades[unit.type]);
  return {
    id: unit.id,
    side,
    type: unit.type,
    x: unit.x,
    y: unit.y,
    angle: facingOf(side, state), // where it faces; each side starts facing the other
    aim: facingOf(side, state), // where its gun points
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    speed: stats.speed,
    range: stats.range,
    damage: stats.damage,
    cooldown: stats.cooldown,
    // Seconds until it may shoot. The first shot comes a little sooner or
    // later for each unit of an army, so that they don't fire as one gun;
    // by its place in the list, not by the dice, so that two armies bought
    // alike shoot alike.
    fireTimer: stats.cooldown * (0.25 + 0.5 * ((index * 0.618) % 1)),
    radius: def.radius,
    slot: index,
    targetId: null,
    alive: true,
    moving: false,
    // Which way round an obstacle it is going (+1 or -1) and round which
    // one, so that it doesn't change its mind half-way.
    swerve: 0,
    swerveAt: -1,
  };
}

function startCombat(state) {
  state.phase = "combat";
  state.clock = COMBAT_TIME;
  state.units = [];
  state.shots = [];
  const sides = sidesOf(state);
  for (const side of sides) {
    const mine = state.sides[side];
    mine.earned = 0;
    mine.damage = 0;
    mine.army.forEach((unit, index) => state.units.push(fightUnit(state, side, unit, index)));
  }
  // A side that fields nothing has lost the round already: with one side
  // fielding, or none, there is no fight.
  // (By teams: a team fields if either of its two does.)
  const all = teamsOf(state);
  const fielding = all.filter((team) => team.some((side) => state.sides[side].army.length > 0));
  if (fielding.length === 1) endRound(state, fielding[0], "empty");
  else if (fielding.length === 0) endRound(state, coin(state, all), "coin");
}

// A toss among these (teams: a side alone, or the two of a team).
const coin = (state, among) => among[Math.min(among.length - 1, Math.floor(duelRandom(state) * among.length))];

// How near the segment a-b passes to the point p.
function segmentDistance(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

// Whether an obstacle stands on the line between these two units.
function lineBlocked(obstacles, a, b) {
  return obstacles.some((o) => segmentDistance(o, a, b) < o.r);
}

// The enemy this unit goes for: the nearest one, but it keeps the one it
// had unless another is clearly nearer -- otherwise two enemies at about
// the same distance would have it turning from one to the other for ever.
const KEEP_TARGET = 0.8;
// Among three or four (`order`: for each side, its rivals as it would
// rather have them, rivalsInOrder): with rivals of two armies about as
// near, the one of the army that comes first there. Armies that stand as
// each other's reflection -- the computer's, bought alike -- have every
// rival twice as near; taking the first in the list each time set two
// armies on one and none on another (of 300 duels among four alike, the
// corners won 34, 70, 83 and 113).
const AS_NEAR = 1.05; // times the nearest's distance
function pickTarget(u, units, byId, order = null, teams = null) {
  let nearest = null;
  let nearestD = Infinity;
  const ofSide = order ? new Map() : null; // each rival army's nearest unit
  for (const v of units) {
    if (!v.alive || v.side === u.side || (teams && teams[v.side] === teams[u.side])) continue;
    const d = Math.hypot(v.x - u.x, v.y - u.y);
    if (d < nearestD) {
      nearest = v;
      nearestD = d;
    }
    if (ofSide && (!ofSide.has(v.side) || d < ofSide.get(v.side).d)) ofSide.set(v.side, { v, d });
  }
  if (ofSide && ofSide.size > 1) {
    const mine = order[u.side];
    const limit = nearestD * AS_NEAR;
    let place = Infinity;
    for (const [side, { v, d }] of ofSide) {
      if (d > limit) continue;
      const at = mine.indexOf(side);
      if (at < place) {
        place = at;
        nearest = v;
        nearestD = d;
      }
    }
  }
  const current = u.targetId === null ? null : byId.get(u.targetId);
  if (current && current.alive && nearestD >= KEEP_TARGET * Math.hypot(current.x - u.x, current.y - u.y)) return current;
  return nearest;
}

// For each side of a duel on ground of their own, its rivals as it would
// rather have them when they are as near: the one whose ground is nearer
// first -- four pair off, each with the neighbour above or below it, and
// every army has the same fight before it --; and with their grounds as
// far (three, at a triangle's corners), the next one round the middle of
// them all, so that each is attacked by one.
const AS_FAR = 0.02; // of the nearer ground's distance: two grounds are as far
function rivalsInOrder(state) {
  const sides = sidesOf(state);
  const mid = zonesMiddle(state.zones);
  const at = Object.fromEntries(sides.map((side) => [side, { x: (state.zones[side].x0 + state.zones[side].x1) / 2, y: (state.zones[side].y0 + state.zones[side].y1) / 2 }]));
  const turn = (side) => Math.atan2(at[side].y - mid.y, at[side].x - mid.x);
  const ring = [...sides].sort((a, b) => turn(a) - turn(b));
  const order = {};
  for (const side of sides) {
    const far = (other) => Math.hypot(at[other].x - at[side].x, at[other].y - at[side].y);
    // (One way round in a round and the other in the next: whatever one
    // way gives a corner, the other takes back.)
    const way = state.round % 2 === 0 ? -1 : 1;
    const round = (other) => (way * (ring.indexOf(other) - ring.indexOf(side)) + ring.length) % ring.length;
    order[side] = sides
      .filter((other) => areFoes(state, side, other))
      .sort((a, b) => (Math.abs(far(a) - far(b)) > AS_FAR * Math.min(far(a), far(b)) ? far(a) - far(b) : round(a) - round(b)));
  }
  return order;
}

// The direction (a unit vector) a unit takes towards its target: straight
// at it, or along the edge of the obstacle it is about to run into.
const SWERVE_NEAR = 14; // px from an obstacle's edge at which a unit starts going round it
const SWERVE_SURE = 0.05;
function heading(u, target, obstacles) {
  const dx = target.x - u.x;
  const dy = target.y - u.y;
  const d = Math.hypot(dx, dy) || 1;
  const hx = dx / d;
  const hy = dy / d;
  // The obstacle in its way that is nearest, if it is right before it.
  let block = -1;
  let blockD = Infinity;
  obstacles.forEach((o, i) => {
    const ox = o.x - u.x;
    const oy = o.y - u.y;
    const od = Math.hypot(ox, oy);
    const ahead = ox * hx + oy * hy > 0;
    if (ahead && od - o.r - u.radius < SWERVE_NEAR && segmentDistance(o, u, target) < o.r + u.radius && od < blockD) {
      block = i;
      blockD = od;
    }
  });
  if (block < 0) {
    u.swerve = 0;
    u.swerveAt = -1;
    return { x: hx, y: hy };
  }
  const o = obstacles[block];
  // One of the two directions along the obstacle's edge.
  const tx = -(o.y - u.y) / blockD;
  const ty = (o.x - u.x) / blockD;
  if (u.swerveAt !== block || !u.swerve) {
    const along = tx * hx + ty * hy;
    if (along > SWERVE_SURE) u.swerve = 1;
    else if (along < -SWERVE_SURE) u.swerve = -1;
    // Heading straight at its middle: up the screen or down it by the
    // unit's place in its army, so that an army splits round it. (Up and
    // down, not left and right of the unit: the mirror image of a unit
    // going up is a unit going up.)
    else u.swerve = (ty < 0) === (u.slot % 2 === 0) ? 1 : -1;
    u.swerveAt = block;
  }
  return { x: tx * u.swerve, y: ty * u.swerve };
}

// The nearest enemy this unit can shoot right now -- in range, outside its
// weapon's blind spot, the line clear -- or null.
function withinReach(u, living, obstacles, blind, teams = null) {
  let best = null;
  let bestD = Infinity;
  for (const v of living) {
    if (v.side === u.side || (teams && teams[v.side] === teams[u.side])) continue;
    const d = Math.hypot(v.x - u.x, v.y - u.y);
    if (d >= blind && d <= u.range && d < bestD && !lineBlocked(obstacles, u, v)) {
      best = v;
      bestD = d;
    }
  }
  return best;
}

// What a weapon of this type's `amount` of damage does to a unit of that
// type: armour takes less from a light weapon and more from one made for it.
export function damageOn(type, victimType, amount) {
  const weapon = DUEL_UNITS[type];
  const onArmour = weapon.light ? LIGHT_VS_ARMOR : weapon.antiArmor || 1;
  return amount * (DUEL_UNITS[victimType].armored ? onArmour : 1);
}

// A hit lands ({ side, type: the shooter's; victim: a fight's unit; amount
// }). The shooter's side is paid for the health it takes. (Exported for the
// musical duel's volleys, duelRhythm.js.)
export function landHit(state, hit) {
  const victim = hit.victim;
  if (!victim.alive) return;
  const taken = Math.min(victim.hp, damageOn(hit.type, victim.type, hit.amount));
  victim.hp -= taken;
  const price = DUEL_UNITS[victim.type].price;
  const paid = (price * KILL_SHARE * taken) / victim.maxHp;
  const shooter = state.sides[hit.side];
  shooter.money += paid;
  shooter.earned += paid;
  shooter.damage += paid;
  if (victim.hp <= 1e-9) {
    victim.hp = 0;
    victim.alive = false;
    shooter.destroyed[victim.type] = (shooter.destroyed[victim.type] || 0) + 1;
    shooter.xp += price;
  }
}

const SHOT_SHOWN = 0.4; // s a shot stays in state.shots for the screen

function combatTick(state) {
  const obstacles = arenaOf(state.arena).obstacles;
  const units = state.units;
  const living = units.filter((u) => u.alive);
  const byId = new Map(units.map((u) => [u.id, u]));
  const order = state.zones ? rivalsInOrder(state) : null;
  const teams = state.teams || null;

  for (const shot of state.shots) shot.age += STEP;
  state.shots = state.shots.filter((shot) => shot.age < SHOT_SHOWN);

  // 1. Everybody decides, from where everybody is now.
  const moves = [];
  const hits = [];
  for (const u of living) {
    u.fireTimer = Math.max(0, u.fireTimer - STEP);
    const target = pickTarget(u, units, byId, order, teams);
    if (!target) continue;
    u.targetId = target.id;
    // What it shoots at: its target, or -- when that one is inside its
    // weapon's blind spot -- the nearest enemy it can reach that isn't. With
    // none, it holds where it is.
    const blind = DUEL_UNITS[u.type].minRange || 0;
    const aimed = Math.hypot(target.x - u.x, target.y - u.y) < blind ? withinReach(u, living, obstacles, blind, teams) : target;
    if (!aimed) {
      u.moving = false;
      continue;
    }
    const distance = Math.hypot(aimed.x - u.x, aimed.y - u.y);
    u.aim = Math.atan2(aimed.y - u.y, aimed.x - u.x);
    if (distance <= u.range && !lineBlocked(obstacles, u, aimed)) {
      // In range, with a clear line: it stands and shoots.
      u.moving = false;
      u.angle = u.aim;
      if (u.fireTimer <= 0) {
        u.fireTimer = u.cooldown;
        hits.push({ side: u.side, type: u.type, victim: aimed, amount: u.damage });
        const splash = DUEL_UNITS[u.type].splash;
        if (splash) {
          for (const v of living) {
            if (v === aimed || v.side === u.side || (teams && teams[v.side] === teams[u.side])) continue;
            if (Math.hypot(v.x - aimed.x, v.y - aimed.y) <= splash) {
              hits.push({ side: u.side, type: u.type, victim: v, amount: u.damage * SPLASH_SHARE });
            }
          }
        }
        state.shots.push({ from: { x: u.x, y: u.y }, to: { x: aimed.x, y: aimed.y }, type: u.type, side: u.side, age: 0 });
      }
    } else {
      const dir = heading(u, target, obstacles);
      moves.push({ u, dir });
    }
  }

  // 2. Everybody moves.
  for (const { u, dir } of moves) {
    u.moving = true;
    u.angle = Math.atan2(dir.y, dir.x);
    u.x += dir.x * u.speed * STEP;
    u.y += dir.y * u.speed * STEP;
  }

  // 3. Units that overlap push each other apart, half the way each. All
  // the pushes are worked out before any is made.
  const push = new Map(living.map((u) => [u, { x: 0, y: 0 }]));
  for (let i = 0; i < living.length; i++) {
    for (let j = i + 1; j < living.length; j++) {
      const a = living[i];
      const b = living[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      const overlap = a.radius + b.radius - d;
      if (overlap <= 0) continue;
      if (d < 1e-6) {
        // One on top of the other: any direction will do.
        const turn = duelRandom(state) * Math.PI * 2;
        dx = Math.cos(turn);
        dy = Math.sin(turn);
        d = 1;
      }
      const px = ((dx / d) * overlap) / 2;
      const py = ((dy / d) * overlap) / 2;
      push.get(a).x -= px;
      push.get(a).y -= py;
      push.get(b).x += px;
      push.get(b).y += py;
    }
  }
  for (const u of living) {
    u.x += push.get(u).x;
    u.y += push.get(u).y;
    // Out of the obstacles and inside the arena, whatever pushed it.
    for (const o of obstacles) {
      const dx = u.x - o.x;
      const dy = u.y - o.y;
      const d = Math.hypot(dx, dy);
      const least = o.r + u.radius;
      if (d >= least) continue;
      if (d < 1e-6) u.x = o.x + (u.side === "left" ? -least : least);
      else {
        u.x = o.x + (dx / d) * least;
        u.y = o.y + (dy / d) * least;
      }
    }
    u.x = Math.max(u.radius, Math.min(ARENA.width - u.radius, u.x));
    u.y = Math.max(u.radius, Math.min(ARENA.height - u.radius, u.y));
  }

  // 4. The shots land, all together: a unit destroyed in this tick has
  // still fired its own shot.
  if (order) {
    // (Among three or four a unit may be hit by two armies at once: each
    // is paid for its part of the health there was to take, not the first
    // in the list for all of it.)
    const due = new Map();
    for (const hit of hits) due.set(hit.victim, (due.get(hit.victim) || 0) + damageOn(hit.type, hit.victim.type, hit.amount));
    const part = new Map([...due].map(([victim, total]) => [victim, total > victim.hp ? victim.hp / total : 1]));
    for (const hit of hits) landHit(state, { ...hit, amount: hit.amount * part.get(hit.victim) });
  } else {
    for (const hit of hits) landHit(state, hit);
  }

  // 5. The end of the fight.
  state.clock -= STEP;
  settleFight(state, state.clock <= 1e-9);
}

// Ends the round if the fight is over: an army destroyed, or its time up
// (`timeUp`). (Exported for the musical duel, whose time is its song's.)
export function settleFight(state, timeUp) {
  const units = state.units;
  // (A side alone, or the two of a team.)
  const all = teamsOf(state);
  const standing = all.filter((team) => units.some((u) => u.alive && team.includes(u.side)));
  if (standing.length === 1) endRound(state, standing[0], "wipe");
  else if (standing.length === 0) endRound(state, ...byDamage(state, all));
  else if (timeUp) {
    // Time: whoever has more army left, each unit's health counted by its
    // price.
    const worth = (team) =>
      units.reduce((sum, u) => (u.alive && team.includes(u.side) ? sum + (u.hp / u.maxHp) * DUEL_UNITS[u.type].price : sum), 0);
    const best = Math.max(...standing.map(worth));
    const first = standing.filter((team) => Math.abs(worth(team) - best) <= 1e-9);
    if (first.length === 1) endRound(state, first[0], "time");
    else endRound(state, ...byDamage(state, first));
  }
}

// The winners of a round that is level otherwise among these, and why:
// whoever did more damage in it, or a toss of the state's coin.
function byDamage(state, among) {
  const damage = (team) => team.reduce((sum, side) => sum + state.sides[side].damage, 0);
  const best = Math.max(...among.map(damage));
  const first = among.filter((team) => Math.abs(damage(team) - best) <= 1e-9);
  if (first.length === 1) return [first[0], "damage"];
  return [coin(state, first), "coin"];
}

// reason: "wipe" (the other army destroyed), "time" (more army left when
// the time ran out), "damage" (level, and it did more damage), "coin"
// (level in everything) or "empty" (the other side fielded nothing).
// `winners`: the side that took it, or the two of a team -- then the round
// is each one's (`wins`), and lastRound and the duel's end name them all
// (`winners`) beside the first of them (`winner`).
function endRound(state, winners, reason) {
  const income = {};
  for (const side of sidesOf(state)) {
    income[side] = ROUND_INCOME + (winners.includes(side) ? WIN_BONUS : 0);
    state.sides[side].money += income[side];
  }
  for (const side of winners) state.wins[side] += 1;
  const winner = winners[0];
  state.lastRound = { round: state.round, winner, reason, income };
  if (winners.length > 1) state.lastRound.winners = [...winners];
  if (state.wins[winner] >= ROUNDS_TO_WIN) {
    state.phase = "over";
    state.winner = winner;
    if (winners.length > 1) state.winners = [...winners];
    state.clock = null;
  } else {
    state.phase = "roundEnd";
    state.clock = ROUND_END_TIME;
  }
}

function nextRound(state) {
  state.round += 1;
  state.phase = "buy";
  state.clock = state.timed ? BUY_TIME : null;
  state.units = [];
  state.shots = [];
  for (const side of sidesOf(state)) state.sides[side].ready = false;
  remember(state);
}

function tick(state) {
  if (state.phase === "combat") combatTick(state);
  else if (state.phase === "roundEnd") {
    state.clock -= STEP;
    if (state.clock <= 1e-9) nextRound(state);
  } else if (state.phase === "buy" && state.clock !== null) {
    // Two players: when the time to shop runs out the fight starts, ready
    // or not.
    state.clock -= STEP;
    if (state.clock <= 1e-9) startCombat(state);
  }
}

// Moves the duel `dt` seconds on, in ticks of STEP; what doesn't make a
// whole tick waits for the next call. At most a few ticks a call: after a
// long freeze (a hidden browser tab) the duel picks up where it was rather
// than racing through what it missed.
const MAX_TICKS = 8;
export function stepDuel(state, dt) {
  if (state.phase === "over") return;
  state.acc += dt;
  let ticks = 0;
  while (state.acc >= STEP - 1e-9 && ticks < MAX_TICKS && state.phase !== "over") {
    state.acc -= STEP;
    tick(state);
    ticks++;
  }
  if (state.acc >= STEP - 1e-9) state.acc = 0;
  if (state.acc < 0) state.acc = 0;
}
