// The duel minigame's five arenas, one a league (docs/2026-11-22-duelo-
// design.md §3): what the fight needs to know of them -- their size, where
// each side may deploy, and the obstacles. Their pictures are the screen's
// business.
//
// An arena is as big as levels 1 and 2, so it fits the screen without a
// camera. The left side deploys in the left zone and the right side in the
// right one; the middle is nobody's.

export const ARENA = { width: 1200, height: 750 };

export const mirrorX = (x) => ARENA.width - x;

const LEFT_ZONE = { x0: 40, x1: 480, y0: 60, y1: 690 };

export const ZONES = {
  left: LEFT_ZONE,
  right: { x0: mirrorX(LEFT_ZONE.x1), x1: mirrorX(LEFT_ZONE.x0), y0: LEFT_ZONE.y0, y1: LEFT_ZONE.y1 },
};

// Three or four armies that fight each other (the user's, 2026-11-29: the
// duel itself for up to four, everybody against everybody) need ground of
// their own, as far from one another: four have the corners of a square
// about the arena's middle, each with two neighbours as near; three, the
// corners of a triangle of equal sides. Every arena's obstacles are the
// same seen from either end and from top or bottom, so no corner is better
// ground than another. { side: zone } for these sides in their order; null
// for two, who keep the arena's two halves.
const OWN = { w: 300, h: 240, gap: 170 }; // a zone's size, and what is left between two
export function ownZones(order) {
  if (!Array.isArray(order) || order.length < 3) return null;
  const midX = ARENA.width / 2;
  const midY = ARENA.height / 2;
  const box = (x0, y0) => ({ x0, x1: x0 + OWN.w, y0, y1: y0 + OWN.h });
  const west = midX - OWN.gap / 2 - OWN.w;
  const east = midX + OWN.gap / 2;
  const north = midY - OWN.gap / 2 - OWN.h;
  const south = midY + OWN.gap / 2;
  const places =
    order.length === 3
      ? [box(west, south), box(east, south), box(midX - OWN.w / 2, north)]
      : [box(west, north), box(east, north), box(west, south), box(east, south)];
  return Object.fromEntries(order.map((side, i) => [side, places[i]]));
}

// The middle of these zones ({ side: zone }): what armies on ground of
// their own look at -- the arena's middle for four, the triangle's for
// three.
export function zonesMiddle(zones) {
  const list = Object.values(zones);
  return {
    x: list.reduce((sum, z) => sum + (z.x0 + z.x1) / 2, 0) / list.length,
    y: list.reduce((sum, z) => sum + (z.y0 + z.y1) / 2, 0) / list.length,
  };
}

// Obstacles are circles ({ x, y, r }): they stop units and shots, so they
// are cover. An arena is written as what stands on the middle line plus
// its left half; the right half is the left one mirrored, so that neither
// side has the better ground.
// `art`: its picture has been made (tools/blender/maps/duel1_layout.py for
// the first arena, duel_layout.py for the others):
// the ground, and what stands up on it, drawn over the units. An arena
// without it yet is drawn plain.
function arena(id, league, { middle = [], left = [], art = false }) {
  const circle = ([x, y, r]) => ({ x, y, r });
  const obstacles = [
    ...middle.map(circle),
    ...left.map(circle),
    ...left.map(([x, y, r]) => circle([mirrorX(x), y, r])),
  ];
  return {
    id,
    league,
    obstacles,
    image: art ? `assets/maps/duel${id}.jpg` : null,
    foreground: art ? `assets/maps/duel${id}_fg.webp` : null,
  };
}

const MID = ARENA.width / 2;

export const DUEL_ARENAS = [
  // A sand pit: one mound in the middle and a palisade before each side.
  arena(1, "Arena", { middle: [[MID, 375, 38]], left: [[440, 190, 26], [440, 560, 26]], art: true }),
  // A scrapyard: two heaps on the middle line leave three lanes, and a
  // container shelters each side's centre.
  arena(2, "Hierro", { middle: [[MID, 210, 34], [MID, 540, 34]], left: [[350, 375, 30]], art: true }),
  // A foundry yard: crucibles at each side's flanks and one on each side
  // of the middle.
  arena(3, "Bronce", { left: [[300, 210, 28], [300, 540, 28], [530, 375, 30]], art: true }),
  // A snowed-in base: a rock in the middle, two before each side and one
  // deep in its zone.
  arena(4, "Plata", { middle: [[MID, 375, 30]], left: [[470, 240, 24], [470, 510, 24], [210, 375, 26]], art: true }),
  // A palace courtyard: a fountain in the middle and columns round it.
  arena(5, "Oro", { middle: [[MID, 375, 24]], left: [[400, 150, 22], [400, 600, 22], [505, 375, 22]], art: true }),
];

// The arena with this number; the first one for a number that isn't one
// (a saved value gone wrong).
export function arenaOf(id) {
  return DUEL_ARENAS.find((a) => a.id === id) || DUEL_ARENAS[0];
}
