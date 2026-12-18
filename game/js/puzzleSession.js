// A puzzle being played (puzzle.js), DOM-free: the plan as the player makes
// it, the try they watch, what came of it. puzzleScreen.js shows it.
//
//   phase "plan"   the player places pieces (a defence) or lines up an army
//                  (an attack); nothing moves.
//         "watch"  the plan is tried: the player only looks.
//         "won" / "lost"  the try's end, with `result`.
import {
  PUZZLE_STEP,
  WAIT,
  TOWER_ORDER,
  UNIT_ORDER,
  UNIT_PRICES,
  createPuzzleRun,
  stepPuzzle,
  emptyPlan,
  checkPlan,
  planCost,
  piecesLeft,
  starsFor,
  hintOf,
  hintsIn,
  entriesOf,
} from "./puzzle.js";
import { TOWER_TYPES } from "./tower.js";
import { levelData } from "./levels.js";
import { WALL } from "./walls.js";

export const PIECE_NAMES = {
  basic: "Básica",
  double: "Doble",
  laser: "Láser",
  wall: "Muro",
  soldier: "Soldado",
  motorcycle: "Moto",
  buggy: "Buggy",
  tank: "Tanque",
  rocket: "Lanzacohetes",
  wait: "Esperar",
};
const ONE = { soldier: "Un soldado", motorcycle: "Una moto", buggy: "Un buggy", tank: "Un tanque", rocket: "Un lanzacohetes" };
const MANY = { soldier: ["soldado", "soldados"], motorcycle: ["moto", "motos"], buggy: ["buggy", "buggies"], tank: ["tanque", "tanques"], rocket: ["lanzacohetes", "lanzacohetes"] };

const isAttack = (puzzle) => puzzle.kind === "attack";
const refused = (reason) => ({ ok: false, reason });
const OK = { ok: true };

// The pieces a puzzle gives, in the order the panel shows them.
function piecesOf(puzzle) {
  if (isAttack(puzzle)) return [...UNIT_ORDER.filter((type) => puzzle.units[type] > 0), ...(puzzle.waits ? [WAIT] : [])];
  return [...TOWER_ORDER.filter((type) => puzzle.pieces[type] > 0), ...(puzzle.pieces.wall ? ["wall"] : [])];
}

export function createSession(puzzle) {
  return {
    puzzle,
    phase: "plan",
    plan: emptyPlan(puzzle),
    // A defence's piece in hand (a tower's type, or "wall"); an attack has none.
    selected: isAttack(puzzle) ? null : piecesOf(puzzle)[0],
    hints: 0,
    speed: 1,
    run: null, // the try being watched, or just ended
    result: null,
    owed: 0, // time not yet stepped
    preview: null,
  };
}

// The plan is another: only if the puzzle allows it.
function change(session, plan) {
  if (session.phase !== "plan") return refused("watching");
  const check = checkPlan(session.puzzle, plan);
  if (!check.ok) return check;
  session.plan = plan;
  session.preview = null;
  return OK;
}

export function pick(session, piece) {
  if (piecesOf(session.puzzle).includes(piece)) session.selected = piece;
}

// A slot is touched: the tower there comes off, or the one in hand goes on.
export function tapSlot(session, slot) {
  const { plan } = session;
  if (isAttack(session.puzzle)) return refused("no-piece");
  if (plan.towers.some((t) => t.slot === slot)) return change(session, { ...plan, towers: plan.towers.filter((t) => t.slot !== slot) });
  if (!TOWER_TYPES[session.selected]) return refused("no-piece");
  return change(session, { ...plan, towers: [...plan.towers, { type: session.selected, slot }] });
}

// A wall spot is touched: its wall comes off, or one goes on.
export function tapWall(session, spot) {
  const { plan } = session;
  if (isAttack(session.puzzle)) return refused("no-piece");
  if (plan.walls.includes(spot)) return change(session, { ...plan, walls: plan.walls.filter((s) => s !== spot) });
  return change(session, { ...plan, walls: [...plan.walls, spot] });
}

export function addUnit(session, type) {
  if (!isAttack(session.puzzle)) return refused("no-piece");
  return change(session, { ...session.plan, units: [...session.plan.units, type] });
}

export function removeUnit(session, index) {
  if (!isAttack(session.puzzle)) return refused("no-piece");
  return change(session, { ...session.plan, units: session.plan.units.filter((_, i) => i !== index) });
}

export function setEntry(session, entry) {
  if (!isAttack(session.puzzle)) return refused("no-entry");
  return change(session, { ...session.plan, entry });
}

export function clearPlan(session) {
  const empty = emptyPlan(session.puzzle);
  return change(session, isAttack(session.puzzle) ? { ...empty, entry: session.plan.entry } : empty);
}

// The solution's next piece, over whatever the player had: false when
// there is nothing more to show.
export function takeHint(session) {
  if (session.phase !== "plan" || session.hints >= hintsIn(session.puzzle)) return false;
  session.hints++;
  session.plan = hintOf(session.puzzle, session.hints);
  session.preview = null;
  return true;
}

export function tryPlan(session) {
  if (session.phase !== "plan") return refused("watching");
  const check = checkPlan(session.puzzle, session.plan);
  if (!check.ok) return check;
  session.run = createPuzzleRun(session.puzzle, session.plan);
  session.phase = "watch";
  session.result = null;
  session.owed = 0;
  return OK;
}

// `dt` seconds of the player's time go by: the try moves that much, times
// its speed, in the puzzle's own steps.
export function advance(session, dt) {
  if (session.phase !== "watch" || session.run.paused) return;
  session.owed += dt * session.speed;
  const p = session.run.puzzle;
  while (session.owed >= PUZZLE_STEP - 1e-9 && !p.outcome) {
    session.owed -= PUZZLE_STEP;
    stepPuzzle(session.run);
  }
  if (!p.outcome) return;
  session.owed = 0;
  if (p.outcome === "won") {
    const cost = planCost(session.puzzle, session.plan);
    session.phase = "won";
    session.result = { won: true, reason: null, cost, stars: starsFor(session.puzzle, cost) };
  } else {
    session.phase = "lost";
    session.result = { won: false, reason: p.reason, reached: p.reached.length, by: p.reached[0] || null };
  }
}

// Back to the plan as it was (after a try, or in the middle of one).
export function backToPlan(session) {
  session.phase = "plan";
  session.run = null;
  session.result = null;
  session.preview = null;
}

// What to draw: the try, or the board with the plan on it.
export function shownState(session) {
  if (session.phase !== "plan") return session.run;
  if (!session.preview) session.preview = createPuzzleRun(session.puzzle, session.plan);
  return session.preview;
}

// The panel's rows: each piece, how many are left of how many, its price.
export function pieceRows(session) {
  const { puzzle, plan } = session;
  const left = piecesLeft(puzzle, plan);
  const given = isAttack(puzzle) ? { ...puzzle.units, [WAIT]: puzzle.waits } : puzzle.pieces;
  const wallCost = () => WALL.cost * Math.max(...levelData(puzzle.board).wallSpots.map((spot) => spot.length));
  const costOf = (piece) => (piece === WAIT ? 0 : piece === "wall" ? wallCost() : isAttack(puzzle) ? UNIT_PRICES[piece] : TOWER_TYPES[piece].cost);
  return piecesOf(puzzle).map((piece) => ({
    piece,
    name: PIECE_NAMES[piece],
    left: left[piece],
    of: given[piece],
    cost: costOf(piece),
    selected: session.selected === piece,
  }));
}

function listed(parts) {
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}` : parts[0] || "";
}

// "5 motos", "1 tanque".
export function countWords(type, n) {
  return `${n} ${MANY[type][n === 1 ? 0 : 1]}`;
}

// A puzzle's task in a few words: who is coming, or how many must get in.
export function waveWords(puzzle) {
  if (isAttack(puzzle)) return puzzle.need === 1 ? "Tiene que llegar 1 a la base" : `Tienen que llegar ${puzzle.need} a la base`;
  const counts = new Map();
  for (const group of puzzle.wave) counts.set(group.type, (counts.get(group.type) || 0) + (group.count ?? 1));
  return `Vienen ${listed([...counts].map(([type, n]) => countWords(type, n)))}`;
}

// Why a try was lost, for the player.
export function lostWords(session) {
  const { result, puzzle } = session;
  if (!result || result.won) return "";
  if (result.reason === "time") return "Se ha acabado el tiempo.";
  if (result.reason === "army-lost") return `Han llegado ${result.reached} de ${puzzle.need}: no quedan unidades.`;
  return `${ONE[result.by] || "Una unidad"} ha llegado a la base.`;
}

export { entriesOf, planCost, hintsIn };
