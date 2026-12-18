// The puzzles' boards (docs/2026-12-18-puzzles-design.md): small levels of
// their own, the same shape as levels.js's -- levelData finds them by their
// key -- so the defence's own code moves and draws what is on them. A board
// is 800 x 500 and the screen draws it at 1.5 (puzzleScreen.js): all of it
// shows at once, bigger than a level's.
//
//   paths       the roads, each from off the map to the base
//   buildSlots  where a tower may stand
//   wallSpots   where a wall may be built: each the blocks (walls.js's
//               cells) of one wall across a road
//   entryNames  what the screen calls each road's entry
//
// Change a road or a slot and the board's picture has to be rendered again
// (tools/blender/maps/puzzle_layout.py).

export const BOARD_WIDTH = 800;
export const BOARD_HEIGHT = 500;

const P = (points) => points.map(([x, y]) => ({ x, y }));
// A wall across a road: the blocks from (x, y) on, down or along.
const down = (x, y, n = 3) => Array.from({ length: n }, (_, i) => ({ x, y: y + i * 32 }));
const along = (x, y, n = 3) => Array.from({ length: n }, (_, i) => ({ x: x + i * 32, y }));

function board(key, name, { paths, slots, walls = [], entryNames }) {
  const base = paths[0].at(-1);
  return {
    key,
    name,
    paths,
    // Everybody keeps to the roads here (a soldier across the fields picks
    // its way at random, and a puzzle has no chance in it).
    soldiersOnRoads: true,
    soldierEntries: paths.map((p) => p[0]),
    soldierEntry: paths[0][0],
    soldierExit: base,
    mapImage: `assets/maps/${key}.jpg`,
    foreground: { image: `assets/maps/${key}_fg.webp`, x: 0, y: 0, width: BOARD_WIDTH, height: BOARD_HEIGHT, alpha: 0.92 },
    buildSlots: P(slots),
    wallSpots: walls,
    entryNames,
    worldWidth: BOARD_WIDTH,
    worldHeight: BOARD_HEIGHT,
  };
}

// The fork's and the crossroads' roads end on the same stretch.
const FORK_TAIL = [[400, 296], [400, 380], [400, 452]];

export const PUZZLE_BOARDS = {
  // An S through a meadow, west to east.
  puzzle1: board("puzzle1", "La curva", {
    paths: [P([[-40, 112], [120, 112], [230, 126], [310, 176], [352, 250], [392, 328], [470, 382], [580, 400], [690, 400], [748, 400]])],
    slots: [[150, 196], [262, 44], [412, 168], [262, 268], [470, 290], [352, 426], [570, 314], [628, 476]],
    walls: [down(80, 80), down(592, 368)],
    entryNames: ["oeste"],
  }),
  // A horseshoe: out along the top, round, and back along the bottom.
  puzzle2: board("puzzle2", "La herradura", {
    paths: [P([[-40, 144], [200, 144], [430, 144], [560, 160], [632, 212], [652, 256], [632, 300], [560, 352], [430, 368], [200, 368], [58, 368]])],
    slots: [[150, 56], [330, 56], [520, 64], [200, 256], [330, 256], [460, 256], [736, 256], [330, 456], [520, 448]],
    walls: [down(304, 112), down(304, 336)],
    entryNames: ["norte"],
  }),
  // Two roads that become one before the base.
  puzzle3: board("puzzle3", "Dos caminos", {
    paths: [
      P([[-40, 84], [120, 92], [258, 140], [356, 216], ...FORK_TAIL]),
      P([[840, 84], [680, 92], [542, 140], [444, 216], ...FORK_TAIL]),
    ],
    slots: [[150, 180], [250, 44], [320, 280], [400, 150], [480, 280], [550, 44], [650, 180], [310, 400], [490, 400]],
    walls: [along(368, 336)],
    entryNames: ["izquierda", "derecha"],
  }),
  // A long road that doubles back twice.
  puzzle4: board("puzzle4", "El zigzag", {
    paths: [P([[-40, 80], [620, 80], [690, 102], [716, 160], [690, 218], [620, 240], [180, 240], [110, 262], [84, 320], [110, 378], [180, 400], [700, 400], [752, 400]])],
    slots: [[200, 160], [340, 160], [480, 160], [610, 160], [200, 320], [340, 320], [480, 320], [610, 320]],
    walls: [down(400, 48), down(400, 208), down(400, 368)],
    entryNames: ["oeste"],
  }),
  // A base in the middle and three roads to it.
  puzzle5: board("puzzle5", "El cruce", {
    paths: [
      P([[-40, 240], [150, 240], [290, 240], [400, 240]]),
      P([[560, -40], [560, 66], [524, 154], [458, 206], [400, 240]]),
      P([[650, 540], [650, 424], [592, 330], [486, 268], [400, 240]]),
    ],
    slots: [[150, 150], [150, 330], [300, 150], [300, 330], [440, 110], [640, 120], [520, 380], [700, 300], [420, 400]],
    walls: [down(208, 208)],
    entryNames: ["oeste", "norte", "sur"],
  }),
};

export const boardOf = (key) => PUZZLE_BOARDS[key] || null;
