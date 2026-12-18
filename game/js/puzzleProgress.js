// What a player has solved of the puzzles (puzzle.js), kept in the
// browser like the duel's profile: { [puzzle id]: { stars, cost } }, each
// puzzle's best result.
const KEY = "td_puzzles";

function browserStorage() {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function sound(saved) {
  const out = {};
  if (!saved || typeof saved !== "object") return out;
  for (const [id, entry] of Object.entries(saved)) {
    if (!entry || typeof entry !== "object") continue;
    const { stars, cost } = entry;
    if ([1, 2, 3].includes(stars) && Number.isFinite(cost) && cost >= 0) out[id] = { stars, cost };
  }
  return out;
}

export function loadProgress(storage = browserStorage()) {
  try {
    return sound(JSON.parse((storage && storage.getItem(KEY)) || "null"));
  } catch {
    return {};
  }
}

export function saveProgress(progress, storage = browserStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(KEY, JSON.stringify(sound(progress)));
    return true;
  } catch {
    return false;
  }
}

// The progress with a puzzle solved for `stars` at `cost`: kept if it is
// the puzzle's best -- more stars, or as many for less.
export function recordSolve(progress, id, stars, cost) {
  const had = progress[id];
  if (had && (had.stars > stars || (had.stars === stars && had.cost <= cost))) return progress;
  return { ...progress, [id]: { stars, cost } };
}

// Whether the puzzle at `index` of its collection may be played: fewer
// than two before it are still unsolved.
export function isOpen(list, progress, index) {
  let unsolved = 0;
  for (let i = 0; i < index; i++) if (!progress[list[i].id]) unsolved++;
  return unsolved < 2;
}

// The stars won in a collection.
export function starsOf(list, progress) {
  return list.reduce((sum, puzzle) => sum + (progress[puzzle.id]?.stars || 0), 0);
}
