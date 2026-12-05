// The computer opponent of the duel minigame (docs/2026-11-22-duelo-
// design.md §7). It plays a side with the very actions a person has --
// buy, upgrade, place, «¡Listo!» -- and decides them from what a person
// would see (duel.js's duelView): its own side, and of the rival only the
// army it fielded in the last fight.
//
// It has five grades, one a league. A higher grade starts with more (money
// and free skill levels), buys against what the rival fielded, puts money
// in upgrades and sets its army in a formation.
import {
  DUEL_ORDER,
  DUEL_UNITS,
  SKILLS,
  UNIT_CAP,
  sidesOf,
  areFoes,
  zoneOf,
  facingOf,
  canPlace,
  PLACE_GAP,
  buyUnit,
  moveUnit,
  upgradeUnit,
  upgradeCost,
  setReady,
  duelView,
  duelRandom,
} from "./duel.js";
import { ARENA, ZONES } from "./duelArenas.js";

// money: what it starts the duel with. freeLevels: skill levels it starts
// with. counter: how much the rival's last army weighs in what it buys
// (0: not at all; 1: fully). upgradeShare: the part of its money it keeps
// for upgrades from the second round. formation: whether it arranges its
// army (armour in front, rockets at the back) or leaves it as bought.
//
// Tuned with simulated careers (docs/2026-11-24-duelo-equilibrio-plan.md):
// a player who buys with some sense, starting each duel with what their
// profile has earned by then, wins about nine duels in ten in the first
// league and fewer in each one after -- about seven, six, five and, in the
// last, four or five; one who buys carelessly, from seven in ten down to
// three. A whole career, up to champion, is some 25 to 35 duels.
export const DUEL_GRADES = [
  { money: 95, freeLevels: 0, counter: 0, upgradeShare: 0, formation: false },
  { money: 135, freeLevels: 3, counter: 0.3, upgradeShare: 0.1, formation: false },
  { money: 165, freeLevels: 5, counter: 0.6, upgradeShare: 0.2, formation: true },
  { money: 190, freeLevels: 7, counter: 0.8, upgradeShare: 0.25, formation: true },
  { money: 220, freeLevels: 10, counter: 1, upgradeShare: 0.3, formation: true },
];

const gradeOf = (grade) => DUEL_GRADES[Math.max(1, Math.min(DUEL_GRADES.length, Math.floor(grade) || 1)) - 1];

// The skills a grade's free levels go to, in turn; the seed says where in
// the list it starts, so that the computer isn't the same every duel.
const FREE_PICKS = [
  ["tank", "armor"],
  ["rocket", "damage"],
  ["buggy", "rate"],
  ["tank", "damage"],
  ["soldier", "damage"],
  ["motorcycle", "speed"],
  ["rocket", "range"],
  ["buggy", "damage"],
];

// What a computer of this grade starts a duel with: its side's options
// for duel.js's createDuelState.
export function gradeStart(grade, seed = 0) {
  const { money, freeLevels } = gradeOf(grade);
  return { money, free: freeSkills(freeLevels, seed) };
}

// So many free skill levels, as the computer takes them: createDuelState's
// `free` for a side.
export function freeSkills(freeLevels, seed = 0) {
  const free = {};
  const n = FREE_PICKS.length;
  const first = (((Math.floor(seed) || 0) % n) + n) % n;
  for (let i = 0; i < freeLevels; i++) {
    const [type, skill] = FREE_PICKS[(first + i) % n];
    free[type] = { ...free[type], [skill]: (free[type]?.[skill] || 0) + 1 };
  }
  return free;
}

// ------------------------------------------------------------ what to buy

// How much it likes each unit, before looking at the rival.
const BASE_WEIGHT = { soldier: 1, motorcycle: 1, buggy: 1.2, tank: 1.2, rocket: 1 };
const JITTER = 0.6; // how much the dice move a careless grade's likings
const OWN_LEVELS = 0.1; // more liking for a unit, a skill level it already has

// The part of an army's price that is in each type of unit.
function shares(army) {
  const value = Object.fromEntries(DUEL_ORDER.map((type) => [type, 0]));
  let total = 0;
  for (const u of army) {
    value[u.type] += DUEL_UNITS[u.type].price;
    total += DUEL_UNITS[u.type].price;
  }
  if (total > 0) for (const type of DUEL_ORDER) value[type] /= total;
  return value;
}

// How much it wants each unit this turn, as parts of 1.
function likings(view, side, grade, random) {
  const { counter } = grade;
  const mine = view.sides[side];
  // (Of several rivals, all their armies as one; by teams, the other team's.)
  const rival = shares(sidesOf(view).flatMap((other) => (areFoes(view, side, other) ? view.sides[other].army : [])));
  const weight = {};
  for (const type of DUEL_ORDER) {
    // The dice are thrown for every unit and every grade, used or not, so
    // that a grade's turn doesn't depend on things it may not see.
    const roll = random() * 2 - 1;
    const levels = SKILLS.reduce((sum, skill) => sum + mine.upgrades[type][skill], 0);
    weight[type] = BASE_WEIGHT[type] * (1 + roll * JITTER * (1 - counter)) * (1 + OWN_LEVELS * levels);
  }
  // Against what the rival fielded, as the units beat each other (duel.js):
  // tanks for anything light, rockets for tanks (and for crowds of
  // soldiers), fast units for rockets -- and less of whatever the rival's
  // army eats: nothing light against armour, no tanks against rockets, few
  // rockets against fast units.
  const light = rival.motorcycle + rival.buggy;
  weight.rocket *= (1 + counter * (1.5 * rival.soldier + 3 * rival.tank)) * (1 - 0.8 * counter * light);
  weight.tank *= (1 + counter * 2 * (rival.soldier + light)) * (1 - 0.9 * counter * rival.rocket);
  weight.motorcycle *= (1 + counter * 3 * rival.rocket) * (1 - counter * rival.tank);
  weight.buggy *= (1 + counter * 2 * rival.rocket) * (1 - counter * rival.tank);
  weight.soldier *= (1 - counter * rival.tank) * (1 - 0.5 * counter * rival.rocket);
  const total = DUEL_ORDER.reduce((sum, type) => sum + weight[type], 0);
  for (const type of DUEL_ORDER) weight[type] /= total;
  return weight;
}

const UNWANTED = 0.02; // a unit it likes less than this, it doesn't buy

// ------------------------------------------------------------ where to stand

// A formation is three lines: armour in front (nearest the rival), the
// rest behind it with the motorcycles on the wings, rockets at the back.
const LINE_OF = { tank: 0, soldier: 1, buggy: 1, motorcycle: 1, rocket: 2 };
const LINE_DEPTH = [0, 70, 170]; // px behind the front of the zone
const LINE_GAP = 8; // px between two units of a line

// Where each unit of the army should stand: [{ unit, x, y, ahead, beside
// }], front line first. `ahead` is the way to the rivals (a unit vector)
// and `beside` the way along a line: across the arena and down it, or --
// on ground of its own, among three or four -- towards the middle of
// them all, so that every army's front is as far from every other's
// (three medium computers, the lines of two of them facing each other:
// the third won 44 duels of 60, tools/duel/free_duels.mjs).
const OWN_DEPTH = [0, 60, 130]; // the lines on ground of one's own, which is smaller
const OWN_FRONT = 105; // px from its middle to its front
const OWN_WIDE = 200; // px a line has there
function formation(view, side) {
  const z = zoneOf(side, view);
  const own = Boolean(view.zones && view.zones[side]);
  const turn = facingOf(side, view);
  // (Across the arena, exactly along it: a duel of two is to the digit what it was.)
  const ahead = own ? { x: Math.cos(turn), y: Math.sin(turn) } : { x: Math.cos(turn) < 0 ? -1 : 1, y: 0 };
  // (On ground of its own: four stand as each other's reflection, and
  // pair off -- with every line running clockwise two corners of the four
  // won 55 duels of 60 among equals; three stand as each other turned
  // round, and each goes for the next: duel.js's rivalsInOrder.)
  const hand = own && ahead.x * ahead.y < 0 ? -1 : 1;
  const beside = own ? { x: -ahead.y * hand, y: ahead.x * hand } : { x: 0, y: 1 };
  const centre = { x: (z.x0 + z.x1) / 2, y: (z.y0 + z.y1) / 2 };
  // (Across the arena `ahead` is (1, 0) or (-1, 0): the front is the edge
  // of the zone, the lines its height.)
  const front = own ? OWN_FRONT : (z.x1 - z.x0) / 2;
  const room = own ? OWN_WIDE : z.y1 - z.y0;
  const depths = own ? OWN_DEPTH : LINE_DEPTH;
  const spots = [];
  let pushed = 0; // px the lines behind are put back by a line that took more than one row
  for (let line = 0; line < depths.length; line++) {
    let units = view.sides[side].army.filter((u) => LINE_OF[u.type] === line);
    if (line === 1) {
      // Motorcycles on the wings: half above the others, half below.
      const bikes = units.filter((u) => u.type === "motorcycle");
      const others = units.filter((u) => u.type !== "motorcycle");
      const half = Math.ceil(bikes.length / 2);
      units = [...bikes.slice(0, half), ...others, ...bikes.slice(half)];
    }
    if (units.length === 0) continue;
    const widest = Math.max(...units.map((u) => DUEL_UNITS[u.type].radius));
    const step = 2 * widest + LINE_GAP;
    // (A line too long for its ground goes on in a row behind.)
    const across = Math.max(1, Math.floor(room / step));
    const rows = Math.ceil(units.length / across);
    units.forEach((unit, k) => {
      const radius = DUEL_UNITS[unit.type].radius;
      const row = Math.floor(k / across);
      const inRow = Math.min(across, units.length - row * across);
      const deep = front - (radius + 4 + depths[line] + pushed + row * step);
      // (On ground of its own a row grows from its middle, a unit to one
      // side and the next to the other: with rivals on both hands, neither
      // wing is the heavier.)
      const place = k % across;
      const fromMiddle = (place % 2 === 0 ? 1 : -1) * Math.ceil(place / 2) + (inRow % 2 === 0 ? 0.5 : 0);
      const wide = (own ? fromMiddle : place - (inRow - 1) / 2) * step;
      spots.push({
        unit,
        x: centre.x + ahead.x * deep + beside.x * wide,
        y: centre.y + ahead.y * deep + beside.y * wide,
        ahead,
        // (A place taken: to one side first for a unit, to the other for the next.)
        beside: own && k % 2 === 1 ? { x: -beside.x, y: -beside.y } : beside,
      });
    });
    pushed += (rows - 1) * step;
  }
  return spots;
}

// Places near a spot to try when it is taken or on an obstacle: sideways
// first, and never forwards, so that the lines keep their order.
const NEARBY = [];
for (const dx of [0, 14, 28, 40]) {
  for (const dy of [0, 14, -14, 28, -28, 42, -42, 56, -56, 70, -70]) NEARBY.push({ dx, dy });
}
NEARBY.sort((a, b) => Math.abs(a.dx) + Math.abs(a.dy) - (Math.abs(b.dx) + Math.abs(b.dy)));

// Places further and further from a spot, in steps, every way: for ground
// too crowded for a unit to stand near its own.
const ANYWHERE = [];
for (let dx = -299; dx <= 299; dx += 13) {
  for (let dy = -299; dy <= 299; dy += 13) ANYWHERE.push({ dx, dy });
}
ANYWHERE.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy) || a.dx - b.dx || a.dy - b.dy);

// The formation on ground of its own (among three or four). Where each
// unit ends up is worked out first, from the ground alone -- its spot, or
// the nearest place to it off the obstacles and off the units already
// given theirs -- and only then are the units taken there: an army's
// formation is then the same wherever its units were when it began, and
// armies bought alike stand as each other's reflection. (A unit is bought
// on the free place nearest its ground's middle, which isn't the same
// place in every corner; giving way to whoever hadn't moved yet put
// formations up to 99 px off their reflection, and the lower corners of
// four alike won 186 duels of 300.)
function arrange(view, side, actions) {
  const mine = view.sides[side];
  const bare = { ...view, sides: { ...view.sides, [side]: { ...mine, army: [] } } }; // the ground with nobody on it
  const clearOf = (others, x, y, r) => others.every((f) => Math.hypot(f.x - x, f.y - y) >= f.r + r + PLACE_GAP);
  const finals = [];
  for (const spot of formation(view, side)) {
    const r = DUEL_UNITS[spot.unit.type].radius;
    // (Near its spot as ever; on crowded ground, the nearest place there is.)
    for (const { dx, dy } of [...NEARBY, ...ANYWHERE]) {
      const x = spot.x - spot.ahead.x * dx + spot.beside.x * dy;
      const y = spot.y - spot.ahead.y * dx + spot.beside.y * dy;
      if (!canPlace(bare, side, x, y, r) || !clearOf(finals, x, y, r)) continue;
      finals.push({ unit: spot.unit, x, y, r });
      break;
    }
  }
  const take = (unit, x, y) => {
    if (Math.hypot(unit.x - x, unit.y - y) < 1e-9) return true;
    if (!moveUnit(view, side, unit.id, x, y).ok) return false;
    actions.push({ type: "place", index: mine.army.indexOf(unit), x, y });
    return true;
  };
  // A unit's place may be taken by others that haven't moved yet: they
  // step aside first -- to where they are in the way of nobody still to
  // come if there is room, or else just off this one's place.
  const z = view.zones[side];
  const stepAside = (unit, r, keepOff) => {
    for (let x = z.x0 + r; x <= z.x1 - r; x += 13) {
      for (let y = z.y0 + r; y <= z.y1 - r; y += 13) {
        if (clearOf(keepOff, x, y, r) && Math.hypot(unit.x - x, unit.y - y) >= 1 && take(unit, x, y)) return true;
      }
    }
    return false;
  };
  finals.forEach((f, i) => {
    if (take(f.unit, f.x, f.y)) return;
    for (const other of mine.army) {
      if (other === f.unit) continue;
      const r = DUEL_UNITS[other.type].radius;
      if (Math.hypot(other.x - f.x, other.y - f.y) >= r + f.r + PLACE_GAP) continue;
      if (!stepAside(other, r, finals.slice(i))) stepAside(other, r, [f]);
    }
    take(f.unit, f.x, f.y);
  });
}

// ------------------------------------------------------------ a turn

// The computer's whole turn of shopping, as a list of actions:
//   { type: "buy", unit }             a unit of that type
//   { type: "upgrade", unit, skill }
//   { type: "place", index, x, y }    the index-th unit of its army there
// decided from `view` alone (duelView(state, side)) and `random` (a
// function giving numbers from 0 to 1). The view is used as scratch paper:
// the actions are tried on it as they are decided, so it comes back
// changed.
export function planTurn(view, side, grade, random) {
  const g = gradeOf(grade);
  const mine = view.sides[side];
  const actions = [];
  const want = likings(view, side, g, random);

  // Units: towards an army whose price is shared out as it likes them,
  // buying each time the unit it is furthest short of.
  const forUpgrades = view.round >= 2 ? mine.money * g.upgradeShare : 0;
  let budget = mine.money - forUpgrades;
  const value = Object.fromEntries(DUEL_ORDER.map((type) => [type, 0]));
  for (const u of mine.army) value[u.type] += DUEL_UNITS[u.type].price;
  const worth = mine.army.reduce((sum, u) => sum + DUEL_UNITS[u.type].price, 0) + budget;
  while (mine.army.length < UNIT_CAP) {
    let best = null;
    let bestShort = -Infinity;
    for (const type of DUEL_ORDER) {
      const price = DUEL_UNITS[type].price;
      if (want[type] <= UNWANTED || price > budget) continue;
      const short = want[type] * worth - value[type];
      if (short > bestShort) {
        best = type;
        bestShort = short;
      }
    }
    if (!best || !buyUnit(view, side, best).ok) break;
    actions.push({ type: "buy", unit: best });
    value[best] += DUEL_UNITS[best].price;
    budget -= DUEL_UNITS[best].price;
  }

  // Upgrades, for the units it has most money in, the cheapest level each
  // time. With a full army there is nothing else to spend on.
  if (g.upgradeShare > 0) {
    let allowance = mine.army.length >= UNIT_CAP ? mine.money : Math.min(forUpgrades, mine.money);
    const ranked = DUEL_ORDER.filter((type) => value[type] > 0).sort((a, b) => value[b] - value[a]).slice(0, 2);
    for (let guard = 0; guard < 50; guard++) {
      let pick = null;
      for (const type of ranked) {
        for (const skill of ["damage", "armor", "rate", "range", "speed"]) {
          const cost = upgradeCost(view, side, type, skill);
          if (cost === null || cost > allowance) continue;
          if (!pick || cost < pick.cost) pick = { type, skill, cost };
        }
      }
      if (!pick || !upgradeUnit(view, side, pick.type, pick.skill).ok) break;
      actions.push({ type: "upgrade", unit: pick.type, skill: pick.skill });
      allowance -= pick.cost;
    }
  }

  // The formation. A unit's place may still be taken by one that hasn't
  // moved yet, so the list is gone through a few times.
  if (g.formation && view.zones && view.zones[side]) arrange(view, side, actions);
  else if (g.formation) {
    let pending = formation(view, side);
    for (let pass = 0; pass < 4 && pending.length > 0; pass++) {
      const later = [];
      for (const spot of pending) {
        const placed = NEARBY.some(({ dx, dy }) => {
          // (dx: backwards; dy: along the line.)
          const x = spot.x - spot.ahead.x * dx + spot.beside.x * dy;
          const y = spot.y - spot.ahead.y * dx + spot.beside.y * dy;
          if (!moveUnit(view, side, spot.unit.id, x, y).ok) return false;
          actions.push({ type: "place", index: mine.army.indexOf(spot.unit), x, y });
          return true;
        });
        if (!placed) later.push(spot);
      }
      pending = later;
    }
  }
  return actions;
}

// Plays the computer's turn of a duel's purchase: plans it from what this
// side may see, does it, and says «¡Listo!». Returns the actions the duel
// accepted.
export function playTurn(state, side, grade) {
  const plan = planTurn(duelView(state, side), side, grade, () => duelRandom(state));
  const done = [];
  for (const action of plan) {
    let result;
    if (action.type === "buy") result = buyUnit(state, side, action.unit);
    else if (action.type === "upgrade") result = upgradeUnit(state, side, action.unit, action.skill);
    else {
      const unit = state.sides[side].army[action.index];
      result = unit ? moveUnit(state, side, unit.id, action.x, action.y) : { ok: false };
    }
    if (result.ok) done.push(action);
  }
  setReady(state, side);
  return done;
}
