// The puzzles (docs/2026-12-18-puzzles-design.md): ten defences and ten
// attacks, each collection a ladder -- its first for a child of eight, its
// last for a grown-up with patience. Data only; the rules are puzzle.js's.
//
// Every one was made with tools/puzzle/solve.mjs, which tries each answer
// a puzzle allows: `solution` is the cheapest that wins (it earns the
// three stars: stars = [what two stars may cost, what three may]), and it
// still wins with the units 7 % harder (a defence) or softer (an attack),
// so that no browser's arithmetic can turn it into a loss. Change a
// number of the game's (a tower's, a unit's, a board's road) and run
// `node tools/puzzle/solve.mjs game` again: puzzles.test.js will say
// which solutions stopped working.
//
//   defense  wave: groups of { type, count, gap, at, path };
//            pieces: what the player gets to place; budget: money, if
//            there is less of it than the pieces cost.
//   attack   defence: the towers (by the board's slots) and walls (by its
//            wall spots) to get past; units: what may be bought; need: how
//            many must reach the base; waits: pauses the army may make.
const towers = (...list) => list.map(([type, slot]) => ({ type, slot }));

const DEFENSE = [
  {
    id: "d1",
    board: "puzzle1",
    name: "La primera torre",
    text: "Vienen dos soldados. Pon tu torre junto al camino y pulsa «Probar».",
    wave: [{ type: "soldier", count: 2, gap: 4 }],
    pieces: { basic: 1 },
    stars: [50, 50],
    solution: { towers: towers(["basic", 0]), walls: [] },
  },
  {
    id: "d2",
    board: "puzzle2",
    name: "Dos veces por delante",
    text: "Ocho buggies y una sola torre: búscale el sitio por donde pasen dos veces.",
    wave: [{ type: "buggy", count: 8, gap: 1.5 }],
    pieces: { basic: 1 },
    stars: [50, 50],
    solution: { towers: towers(["basic", 5]), walls: [] },
  },
  {
    id: "d3",
    board: "puzzle1",
    name: "En fila india",
    text: "Seis soldados seguidos. Tienes tres torres… ¿te bastan dos?",
    wave: [{ type: "soldier", count: 6, gap: 1 }],
    pieces: { basic: 3 },
    stars: [150, 100],
    solution: { towers: towers(["basic", 0], ["basic", 3]), walls: [] },
  },
  {
    id: "d4",
    board: "puzzle2",
    name: "Cada torre a lo suyo",
    text: "Ocho soldados y 160 $. Cada torre vale para una cosa: elige bien cuál compras.",
    wave: [{ type: "soldier", count: 8, gap: 1 }],
    pieces: { basic: 1, double: 1, laser: 1 },
    budget: 160,
    stars: [140, 90],
    solution: { towers: towers(["double", 5]), walls: [] },
  },
  {
    id: "d5",
    board: "puzzle1",
    name: "El muro",
    text: "Una torre sola no puede con cuatro. Un muro los detiene: ponlo donde tu torre alcance.",
    wave: [{ type: "soldier", count: 4, gap: 1 }],
    pieces: { basic: 1, wall: 1 },
    stars: [95, 95],
    solution: { towers: towers(["basic", 6]), walls: [1] },
  },
  {
    id: "d6",
    board: "puzzle1",
    name: "El tanque y las motos",
    text: "Las torres disparan primero al tanque… y las motos aprovechan. Una torre doble, un solo sitio bueno.",
    wave: [
      { type: "tank", count: 1 },
      { type: "motorcycle", count: 5, gap: 0.8, at: 6 },
    ],
    pieces: { double: 1 },
    stars: [90, 90],
    solution: { towers: towers(["double", 0]), walls: [] },
  },
  {
    id: "d7",
    board: "puzzle1",
    name: "Lanzacohetes",
    text: "Los lanzacohetes disparan a tus torres desde lejos. Tienes 160 $: ¿un láser, o algo más barato?",
    wave: [{ type: "rocket", count: 4, gap: 2.5 }],
    pieces: { basic: 2, laser: 1 },
    budget: 160,
    stars: [160, 100],
    solution: { towers: towers(["basic", 0], ["basic", 1]), walls: [] },
  },
  {
    id: "d8",
    board: "puzzle3",
    name: "Dos caminos",
    text: "Un tanque por la izquierda y seis soldados por la derecha. Los dos caminos se juntan…",
    wave: [
      { type: "tank", count: 1, path: 0 },
      { type: "soldier", count: 6, gap: 1, path: 1, at: 2 },
    ],
    pieces: { basic: 2, wall: 1 },
    stars: [145, 95],
    solution: { towers: towers(["basic", 4]), walls: [0] },
  },
  {
    id: "d9",
    board: "puzzle5",
    name: "El cruce",
    text: "Motos por el oeste, buggies por el norte y soldados por el sur. 230 $ para los tres caminos.",
    wave: [
      { type: "motorcycle", count: 5, gap: 1, path: 0 },
      { type: "buggy", count: 4, gap: 1.2, path: 1, at: 3 },
      { type: "soldier", count: 4, gap: 1.5, path: 2, at: 1 },
    ],
    pieces: { basic: 2, double: 2 },
    budget: 230,
    stars: [230, 190],
    solution: { towers: towers(["basic", 3], ["basic", 4], ["double", 7]), walls: [] },
  },
  {
    id: "d10",
    board: "puzzle4",
    name: "El gran asalto",
    text: "Tres lanzacohetes, tres tanques y diez motos por el zigzag. 255 $. Hay muy pocas maneras.",
    wave: [
      { type: "rocket", count: 3, gap: 2 },
      { type: "tank", count: 3, gap: 2, at: 5 },
      { type: "motorcycle", count: 10, gap: 0.5, at: 9 },
    ],
    pieces: { basic: 1, double: 1, laser: 1, wall: 1 },
    budget: 255,
    stars: [250, 205],
    solution: { towers: towers(["laser", 5]), walls: [1] },
  },
];

const ATTACK = [
  {
    id: "a1",
    board: "puzzle1",
    name: "Que pase uno",
    text: "Una torre vigila el camino. Mete un soldado en la base: ¿cuántos tienes que mandar?",
    defence: { towers: towers(["basic", 3]), walls: [] },
    units: { soldier: 4 },
    need: 1,
    stars: [40, 30],
    solution: { entry: 0, units: ["soldier", "soldier", "soldier"] },
  },
  {
    id: "a2",
    board: "puzzle3",
    name: "¿Por dónde?",
    text: "Dos entradas, y no están igual de vigiladas. Elige la entrada antes de mandar a nadie.",
    defence: { towers: towers(["double", 0], ["basic", 5]), walls: [] },
    units: { soldier: 4 },
    need: 1,
    stars: [30, 20],
    solution: { entry: 1, units: ["soldier", "soldier"] },
  },
  {
    id: "a3",
    board: "puzzle5",
    name: "Tres entradas",
    text: "Tienes que meter a los tres. Mira bien qué camino dejaron sin torres… y quién va delante.",
    defence: { towers: towers(["basic", 0], ["basic", 1], ["laser", 2]), walls: [] },
    units: { soldier: 1, buggy: 2 },
    need: 3,
    stars: [50, 50],
    solution: { entry: 2, units: ["soldier", "buggy", "buggy"] },
  },
  {
    id: "a4",
    board: "puzzle3",
    name: "Los primeros se la juegan",
    text: "Tres torres y hay que meter a dos. Los que van delante se llevan los disparos.",
    defence: { towers: towers(["basic", 4], ["laser", 5], ["laser", 6]), walls: [] },
    units: { soldier: 2, motorcycle: 2 },
    need: 2,
    stars: [50, 35],
    solution: { entry: 0, units: ["soldier", "soldier", "motorcycle"] },
  },
  {
    id: "a5",
    board: "puzzle1",
    name: "El escudo",
    text: "Tienen que llegar los tres soldados. Las torres disparan primero al tanque: úsalo… y haz esperar a los demás.",
    defence: { towers: towers(["basic", 3]), walls: [] },
    units: { soldier: 3, tank: 1 },
    waits: 1,
    need: 3,
    stars: [80, 80],
    solution: { entry: 0, units: ["tank", "wait", "soldier", "soldier", "soldier"] },
  },
  {
    id: "a6",
    board: "puzzle1",
    name: "Desde lejos",
    text: "Una torre doble junto a la base: las motos no pasan. ¿Quién puede con una torre sin acercarse?",
    defence: { towers: towers(["double", 6]), walls: [] },
    units: { motorcycle: 3, rocket: 2 },
    waits: 1,
    need: 2,
    stars: [170, 140],
    solution: { entry: 0, units: ["rocket", "rocket"] },
  },
  {
    id: "a7",
    board: "puzzle5",
    name: "El cruce vigilado",
    text: "Dos láseres y un cañón guardan el cruce. Mete a dos gastando lo menos posible.",
    defence: { towers: towers(["laser", 1], ["laser", 4], ["basic", 7]), walls: [] },
    units: { soldier: 2, tank: 1, rocket: 1 },
    need: 2,
    stars: [140, 70],
    solution: { entry: 1, units: ["soldier", "soldier", "tank"] },
  },
  {
    id: "a8",
    board: "puzzle2",
    name: "La herradura",
    text: "Dos torres, una al entrar y otra al salir, y tienen que llegar tres. El orden lo es todo.",
    defence: { towers: towers(["basic", 0], ["basic", 6]), walls: [] },
    units: { soldier: 2, buggy: 2, tank: 2 },
    waits: 1,
    need: 3,
    stars: [160, 140],
    solution: { entry: 0, units: ["tank", "soldier", "soldier", "wait", "buggy", "tank"] },
  },
  {
    id: "a9",
    board: "puzzle4",
    name: "Tres veces bajo el fuego",
    text: "Una sola torre… por la que el zigzag pasa una y otra vez. Tienen que llegar dos.",
    defence: { towers: towers(["basic", 3]), walls: [] },
    units: { motorcycle: 3, buggy: 1, tank: 2 },
    waits: 1,
    need: 2,
    stars: [165, 150],
    solution: { entry: 0, units: ["motorcycle", "tank", "motorcycle", "tank", "wait", "buggy"] },
  },
  {
    id: "a10",
    board: "puzzle2",
    name: "Solo hay una manera",
    text: "Dos torres juntas en la entrada y tienen que llegar tres. De cientos de órdenes, solo uno vale.",
    defence: { towers: towers(["basic", 0], ["basic", 1]), walls: [] },
    units: { soldier: 1, buggy: 2, tank: 1, rocket: 1 },
    waits: 1,
    need: 3,
    stars: [170, 170],
    solution: { entry: 0, units: ["rocket", "tank", "soldier", "buggy", "buggy"] },
  },
];

export const PUZZLE_KINDS = ["defense", "attack"];

export const COLLECTIONS = {
  defense: DEFENSE.map((puzzle) => ({ kind: "defense", ...puzzle })),
  attack: ATTACK.map((puzzle) => ({ kind: "attack", ...puzzle })),
};

export const PUZZLES = [...COLLECTIONS.defense, ...COLLECTIONS.attack];

export function puzzleById(id) {
  return PUZZLES.find((puzzle) => puzzle.id === id) || null;
}
