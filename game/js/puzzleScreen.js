// The puzzles on screen (docs/2026-12-18-puzzles-design.md): the list in
// the menu, a puzzle's panel (the pieces, «Probar», the hint), what is
// drawn over its board and its result. The rules are puzzle.js's, a
// puzzle being played is puzzleSession.js's; the board itself -- the map,
// the towers, the units, the shots -- is drawn by main.js with the defence
// game's own code, between this screen's two layers.
//
// While a puzzle lasts main.js hands it the frame and the pointer
// (puzzling()), as it does a duel, and the attack mode's shop element
// holds its panel.
import { COLLECTIONS, PUZZLE_KINDS, puzzleById } from "./puzzles.js";
import { loadProgress, saveProgress, recordSolve, isOpen, starsOf } from "./puzzleProgress.js";
import {
  createSession,
  pick,
  tapSlot,
  tapWall,
  addUnit,
  removeUnit,
  setEntry,
  clearPlan,
  takeHint,
  tryPlan,
  advance,
  backToPlan,
  shownState,
  pieceRows,
  waveWords,
  lostWords,
  countWords,
  entriesOf,
  planCost,
  hintsIn,
  PIECE_NAMES,
} from "./puzzleSession.js";
import { levelData } from "./levels.js";
import { TOWER_TYPES } from "./tower.js";
import { WALL } from "./walls.js";

const KIND_NAMES = { defense: "Defensa", attack: "Ataque" };
const KIND_MARKS = { defense: "🛡️", attack: "⚔️" };
const SPEEDS = [1, 2, 4];
const ICONS = {
  basic: "assets/units3d/tower_basic_icon.webp",
  double: "assets/units3d/tower_double_icon.webp",
  laser: "assets/units3d/tower_laser_icon.webp",
  wall: "assets/units3d/bld_wall_icon.webp",
  soldier: "assets/units3d/soldier_icon.webp",
  motorcycle: "assets/units3d/motorcycle_icon.webp",
  buggy: "assets/units3d/buggy_icon.webp",
  tank: "assets/units3d/tank_icon.webp",
  rocket: "assets/units3d/rocket_icon.webp",
};
const REFUSALS = {
  "no-piece": "No te quedan piezas de esas",
  "slot-taken": "Ese sitio ya está ocupado",
  money: "No te llega el dinero",
  "no-entry": "Por ahí no se puede entrar",
};
// How near a touch must be (the board's own pixels).
const SLOT_REACH = 30;
const WALL_REACH = 44;
const ENTRY_REACH = 46;
// A try's result waits a moment, for its last shot to be seen.
const RESULT_AFTER = 0.7;

const stars = (n) => "★".repeat(n) + "☆".repeat(3 - n);
const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Where a road shows at the board's edge, and which way it runs there.
function roadEnd(board, path, last = false) {
  const at = last ? path.at(-1) : path[0];
  const toward = last ? path.at(-2) : path[1];
  const x = Math.min(board.worldWidth - 30, Math.max(30, at.x));
  const y = Math.min(board.worldHeight - 30, Math.max(30, at.y));
  return { x, y, angle: last ? Math.atan2(at.y - toward.y, at.x - toward.x) : Math.atan2(toward.y - at.y, toward.x - at.x) };
}

// A puzzle's place in its collection, and the one after it.
function placeOf(puzzle) {
  const list = COLLECTIONS[puzzle.kind];
  const index = list.indexOf(puzzle);
  return { list, index, next: list[index + 1] || null };
}

export function createPuzzleScreen({ panelEl, resultEl, showToast, playSound, onStart, onList, onLayoutChange }) {
  let session = null;
  let progress = loadProgress();
  let hover = null; // the pointer, in the board's pixels
  let shownKey = ""; // what the panel last showed
  let ended = 0; // seconds since the try ended
  let resultShown = false;
  let pulse = 0;
  let panelRoot = null;

  const board = () => levelData(session.puzzle.board);
  const attack = () => session.puzzle.kind === "attack";

  // --- The list, in the menu ------------------------------------------------

  function renderList(el, start) {
    progress = loadProgress();
    const column = (kind) => {
      const list = COLLECTIONS[kind];
      const tiles = list
        .map((puzzle, i) => {
          const done = progress[puzzle.id];
          const open = isOpen(list, progress, i);
          return `<button class="pz-tile${done ? " done" : ""}${open ? "" : " locked"}" data-puzzle="${puzzle.id}" ${open ? "" : "disabled"}>
            <span class="pz-tile-n">${open ? i + 1 : "🔒"}</span>
            <span class="pz-tile-name">${escapeHtml(puzzle.name)}</span>
            <span class="pz-tile-stars">${stars(done ? done.stars : 0)}</span>
          </button>`;
        })
        .join("");
      return `<div class="pz-col">
        <div class="pz-col-title">${KIND_MARKS[kind]} ${KIND_NAMES[kind]} <span>★ ${starsOf(list, progress)} / ${list.length * 3}</span></div>
        <div class="pz-tiles">${tiles}</div>
      </div>`;
    };
    el.innerHTML = `<div class="menu-subtitle">Puzzles</div>
      <div class="pz-about">Piensa tu plan con calma, pulsa «Probar» y mira qué pasa. Menos gasto, más estrellas.</div>
      <div class="pz-list">${PUZZLE_KINDS.map(column).join("")}</div>`;
    el.onclick = (evt) => {
      const tile = evt.target.closest("[data-puzzle]");
      if (tile && !tile.disabled) start(tile.dataset.puzzle);
    };
  }

  // --- A puzzle's panel -----------------------------------------------------

  function panelHtml() {
    const { phase } = session;
    const rows = pieceRows(session);
    const pieces = rows
      .map((row) => {
        const icon = ICONS[row.piece] ? `<img src="${ICONS[row.piece]}" alt="" />` : `<span class="pz-piece-mark">⏳</span>`;
        const classes = ["pz-piece", row.selected ? "selected" : "", row.left <= 0 ? "empty" : ""].join(" ");
        return `<button class="${classes}" data-piece="${row.piece}" ${phase !== "plan" ? "disabled" : ""} title="${row.name}">
          ${icon}
          <span class="pz-piece-name">${row.name}</span>
          <span class="pz-piece-count">×${row.left}</span>
          ${row.cost ? `<span class="pz-piece-cost">${row.cost} $</span>` : ""}
        </button>`;
      })
      .join("");
    const line = attack()
      ? `<div class="pz-line-title">Tu ejército, en orden</div>
         <div class="pz-line">${
           session.plan.units
             .map((type, i) => {
               const icon = ICONS[type] ? `<img src="${ICONS[type]}" alt="" />` : "⏳";
               return `<button class="pz-chip" data-index="${i}" ${phase !== "plan" ? "disabled" : ""} title="${PIECE_NAMES[type]}: tocar para quitar"><b>${i + 1}</b>${icon}</button>`;
             })
             .join("") || `<span class="pz-line-empty">Toca una unidad para ponerla en la fila</span>`
         }</div>${
           entriesOf(session.puzzle).length > 1 ? `<div class="pz-tip">Hay varias entradas: toca en el mapa la que quieras.</div>` : ""
         }`
      : `<div class="pz-tip">Elige una pieza y toca un sitio del mapa. Toca una torre o un muro para quitarlo.</div>`;
    const actions =
      phase === "plan"
        ? `<button class="pz-act pz-try" data-act="try">▶ Probar</button>
           <button class="pz-act" data-act="hint" ${session.hints >= hintsIn(session.puzzle) ? "disabled" : ""}>💡 Pista</button>
           <button class="pz-act" data-act="clear">↺ Vaciar</button>`
        : `<button class="pz-act" data-act="speed">⏩ Velocidad ×${session.speed}</button>
           <button class="pz-act" data-act="stop">■ Parar</button>`;
    return `<div class="pz-panel">
      <div class="pz-pieces">${pieces}</div>
      ${line}
      <div class="pz-actions">${actions}<button class="pz-act pz-quiet" data-act="list">☰ Puzzles</button></div>
    </div>`;
  }

  function refreshPanel() {
    if (!session || !panelRoot) return;
    const key = JSON.stringify([session.puzzle.id, session.phase, session.plan, session.selected, session.speed, session.hints]);
    if (key === shownKey) return;
    shownKey = key;
    panelRoot.innerHTML = panelHtml();
  }

  function refuse(result) {
    if (result.ok) return playSound("click");
    playSound("error");
    showToast(REFUSALS[result.reason] || "Eso no se puede");
  }

  function act(name) {
    if (name === "list") return onList();
    if (name === "try") {
      const result = tryPlan(session);
      if (!result.ok) return refuse(result);
      ended = 0;
      resultShown = false;
      return playSound("upgrade");
    }
    if (name === "hint") {
      if (takeHint(session)) {
        playSound("upgrade");
        showToast(session.hints >= hintsIn(session.puzzle) ? "Esa era la última pista: ¡es la solución entera!" : "Pista: mira lo que he puesto. El resto es cosa tuya.");
      }
      return;
    }
    if (name === "clear") return void clearPlan(session);
    if (name === "speed") return void (session.speed = SPEEDS[(SPEEDS.indexOf(session.speed) + 1) % SPEEDS.length]);
    if (name === "stop") return toPlan();
  }

  function onPanelClick(evt) {
    if (!session) return;
    const piece = evt.target.closest("[data-piece]");
    if (piece && !piece.disabled) {
      if (attack()) refuse(addUnit(session, piece.dataset.piece));
      else {
        pick(session, piece.dataset.piece);
        playSound("click");
      }
      return;
    }
    const chip = evt.target.closest("[data-index]");
    if (chip && !chip.disabled) return void removeUnit(session, Number(chip.dataset.index));
    const button = evt.target.closest("[data-act]");
    if (button && !button.disabled) act(button.dataset.act);
  }

  function mount() {
    panelEl.innerHTML = "";
    panelRoot = document.createElement("div");
    panelRoot.className = "pz-root";
    panelRoot.addEventListener("click", onPanelClick);
    panelEl.appendChild(panelRoot);
    shownKey = "";
    refreshPanel();
  }

  // --- The result -------------------------------------------------------------

  function hideResult() {
    resultShown = false;
    resultEl.classList.add("hidden");
    resultEl.innerHTML = "";
  }

  function toPlan() {
    backToPlan(session);
    hideResult();
  }

  function showResult() {
    resultShown = true;
    const { puzzle, result } = session;
    const { list, index, next } = placeOf(puzzle);
    let html;
    if (result.won) {
      const before = progress[puzzle.id];
      progress = recordSolve(progress, puzzle.id, result.stars, result.cost);
      saveProgress(progress);
      const more =
        result.stars === 3
          ? "¡Con lo mínimo! No se puede hacer mejor."
          : `Con ${puzzle.stars[result.stars === 1 ? 0 : 1]} $ o menos te llevas ${result.stars === 1 ? "dos" : "tres"} estrellas.`;
      const nextOpen = next && isOpen(list, progress, index + 1);
      html = `<div class="pz-result-box won">
        <div class="pz-result-title">¡Resuelto!</div>
        <div class="pz-result-stars">${stars(result.stars)}</div>
        <div class="pz-result-text">Has gastado ${result.cost} $. ${more}</div>
        ${before && before.stars > result.stars ? `<div class="pz-result-text small">Tu mejor resultado sigue siendo ${stars(before.stars)}</div>` : ""}
        <div class="pz-result-buttons">
          ${nextOpen ? `<button data-result="next" class="main">Siguiente ▶</button>` : ""}
          <button data-result="again">${result.stars === 3 ? "Repetir" : "Mejorarlo"}</button>
          <button data-result="list">☰ Puzzles</button>
        </div>
      </div>`;
      playSound("upgrade");
    } else {
      html = `<div class="pz-result-box lost">
        <div class="pz-result-title">No ha salido</div>
        <div class="pz-result-text">${escapeHtml(lostWords(session))}</div>
        <div class="pz-result-text small">Tu plan sigue ahí: cámbialo y prueba otra vez.</div>
        <div class="pz-result-buttons">
          <button data-result="again" class="main">Cambiar el plan</button>
          <button data-result="list">☰ Puzzles</button>
        </div>
      </div>`;
      playSound("error");
    }
    resultEl.innerHTML = html;
    resultEl.classList.remove("hidden");
    resultEl.onclick = (evt) => {
      const button = evt.target.closest("[data-result]");
      if (!button) return;
      const what = button.dataset.result;
      if (what === "list") return onList();
      if (what === "next" && next) return onStart(next.id);
      toPlan();
    };
  }

  // --- The frame --------------------------------------------------------------

  function start(id) {
    const puzzle = puzzleById(id);
    session = createSession(puzzle);
    progress = loadProgress();
    hover = null;
    hideResult();
    shownKey = "";
    return shownState(session);
  }

  // A frame's worth of the puzzle; returns the state main.js is to draw.
  function frame(dt, { running }) {
    pulse += dt;
    if (running && session.phase === "watch") advance(session, dt);
    if (session.phase === "won" || session.phase === "lost") {
      ended += dt;
      if (!resultShown && ended >= RESULT_AFTER) showResult();
    }
    refreshPanel();
    return shownState(session);
  }

  function leave() {
    session = null;
    hideResult();
    if (panelRoot) panelRoot.removeEventListener("click", onPanelClick);
    panelRoot = null;
    shownKey = "";
  }

  // --- The pointer (in the board's pixels) ------------------------------------

  const near = (a, b, reach) => Math.hypot(a.x - b.x, a.y - b.y) <= reach;
  const slotAt = (p) => board().buildSlots.findIndex((slot) => near(slot, p, SLOT_REACH));
  const wallAt = (p) => board().wallSpots.findIndex((spot) => near(spot[Math.floor(spot.length / 2)], p, WALL_REACH));
  const entryAt = (p) => entriesOf(session.puzzle).find((entry) => near(roadEnd(board(), board().paths[entry]), p, ENTRY_REACH));

  function pointerDown(p) {
    if (!session || session.phase !== "plan") return;
    if (attack()) {
      const entry = entryAt(p);
      if (entry !== undefined) refuse(setEntry(session, entry));
      return;
    }
    const slot = slotAt(p);
    if (slot >= 0) return refuse(tapSlot(session, slot));
    const spot = wallAt(p);
    if (spot >= 0 && session.puzzle.pieces.wall) refuse(tapWall(session, spot));
  }

  function pointerMove(p) {
    hover = p;
  }

  // --- Drawing ----------------------------------------------------------------

  // The board without its picture: grass and roads (until the picture has
  // loaded, or if it never does).
  function drawGround(ctx) {
    const b = board();
    ctx.fillStyle = "#4a5f3a";
    ctx.fillRect(0, 0, b.worldWidth, b.worldHeight);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const [width, colour] of [[58, "#3b3324"], [50, "#b59a6a"]]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      for (const path of b.paths) {
        ctx.beginPath();
        path.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
        ctx.stroke();
      }
    }
  }

  function arrow(ctx, at, colour, size = 20) {
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(at.angle);
    ctx.fillStyle = colour;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.75)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.55, -size * 0.75);
    ctx.lineTo(-size * 0.2, 0);
    ctx.lineTo(-size * 0.55, size * 0.75);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  function label(ctx, text, x, y, colour = "#ffffff", size = 13) {
    ctx.font = `bold ${size}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.8)";
    ctx.strokeText(text, x, y);
    ctx.fillStyle = colour;
    ctx.fillText(text, x, y);
  }

  // A label kept inside the board, beside a point at its edge.
  function sideLabel(ctx, b, text, at, colour) {
    ctx.font = "bold 13px sans-serif"; // (label()'s, to know how wide the words are)
    const half = ctx.measureText(text).width / 2 + 8;
    const x = Math.min(b.worldWidth - half, Math.max(half, at.x - Math.cos(at.angle) * 4));
    const y = at.y < 60 ? at.y + 34 : at.y - 34;
    label(ctx, text, x, y, colour);
  }

  function ring(ctx, x, y, radius, colour, width = 2, dash = null) {
    ctx.save();
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Under the towers and the units: the base, the entries, the places a
  // piece can go.
  function drawUnder(ctx) {
    if (!session) return;
    const b = board();
    const { puzzle, plan, phase } = session;
    const planning = phase === "plan";
    const beat = 0.5 + 0.5 * Math.sin(pulse * 4);

    // The base, where every road ends.
    const base = roadEnd(b, b.paths[0], true);
    ctx.save();
    ctx.fillStyle = attack() ? "rgba(255, 90, 74, 0.3)" : "rgba(95, 216, 230, 0.3)";
    ctx.beginPath();
    ctx.arc(base.x, base.y, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ring(ctx, base.x, base.y, 30, attack() ? "#ff8a7a" : "#8fe8f2", 3);
    label(ctx, "BASE", base.x, base.y, "#ffffff", 14);

    // The entries: where the wave comes from, or where the army may.
    if (attack()) {
      for (const entry of entriesOf(puzzle)) {
        const at = roadEnd(b, b.paths[entry]);
        const mine = plan.entry === entry;
        if (planning && !mine) ring(ctx, at.x, at.y, 26 + beat * 3, "rgba(255, 255, 255, 0.55)", 2, [6, 5]);
        arrow(ctx, at, mine ? "#7dff8a" : "rgba(255, 255, 255, 0.45)", mine ? 24 : 18);
        if (planning) sideLabel(ctx, b, mine ? "TU ENTRADA" : "entrar por aquí", at, mine ? "#b6ffbd" : "#e8e8e8");
      }
    } else {
      const coming = new Map();
      for (const group of puzzle.wave) {
        const path = group.path ?? 0;
        coming.set(path, [...(coming.get(path) || []), countWords(group.type, group.count ?? 1)]);
      }
      for (const [path, words] of coming) {
        const at = roadEnd(b, b.paths[path]);
        arrow(ctx, at, "#ffb14a", 22);
        if (planning) sideLabel(ctx, b, words.join(" + "), at, "#ffe0ae");
      }
    }
    if (!planning) return;

    if (attack()) {
      // What each tower of the defence reaches.
      for (const t of puzzle.defence.towers) {
        const slot = b.buildSlots[t.slot];
        ctx.save();
        ctx.fillStyle = "rgba(255, 90, 74, 0.08)";
        ctx.beginPath();
        ctx.arc(slot.x, slot.y, TOWER_TYPES[t.type].range, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ring(ctx, slot.x, slot.y, TOWER_TYPES[t.type].range, "rgba(255, 120, 100, 0.55)", 1.5, [8, 6]);
      }
      return;
    }

    // The slots: free ones to build on, with the reach of the tower in
    // hand under the pointer.
    const inHand = TOWER_TYPES[session.selected] ? session.selected : null;
    const over = hover ? slotAt(hover) : -1;
    b.buildSlots.forEach((slot, i) => {
      const mine = plan.towers.find((t) => t.slot === i);
      if (mine) {
        ring(ctx, slot.x, slot.y, TOWER_TYPES[mine.type].range, "rgba(95, 216, 230, 0.4)", 1.5, [8, 6]);
        return;
      }
      ctx.save();
      ctx.fillStyle = inHand ? `rgba(95, 216, 230, ${0.22 + beat * 0.16})` : "rgba(255, 255, 255, 0.14)";
      ctx.beginPath();
      ctx.arc(slot.x, slot.y, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ring(ctx, slot.x, slot.y, 19, inHand ? "#8fe8f2" : "rgba(255, 255, 255, 0.5)", 2);
      if (inHand && i === over) {
        ctx.save();
        ctx.fillStyle = "rgba(95, 216, 230, 0.12)";
        ctx.beginPath();
        ctx.arc(slot.x, slot.y, TOWER_TYPES[inHand].range, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ring(ctx, slot.x, slot.y, TOWER_TYPES[inHand].range, "#8fe8f2", 2);
      }
    });

    // The wall spots, if the puzzle gives walls.
    if (puzzle.pieces.wall) {
      const half = WALL.size / 2;
      b.wallSpots.forEach((spot, i) => {
        if (plan.walls.includes(i)) return;
        const xs = spot.map((c) => c.x);
        const ys = spot.map((c) => c.y);
        const x = Math.min(...xs) - half;
        const y = Math.min(...ys) - half;
        const w = Math.max(...xs) - Math.min(...xs) + WALL.size;
        const h = Math.max(...ys) - Math.min(...ys) + WALL.size;
        const hot = session.selected === "wall";
        ctx.save();
        ctx.fillStyle = hot ? `rgba(255, 215, 94, ${0.2 + beat * 0.16})` : "rgba(255, 255, 255, 0.1)";
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = hot ? "#ffd75e" : "rgba(255, 255, 255, 0.5)";
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.strokeRect(x, y, w, h);
        ctx.restore();
        label(ctx, "muro", x + w / 2, y + h / 2, hot ? "#ffe9a3" : "#e8e8e8", 11);
      });
    }
  }

  // The puzzle's words, over everything (the canvas's own pixels).
  // (clear: where the corner's buttons begin; the words keep to their left.)
  function drawHud(ctx, width, band, clear) {
    if (!session) return;
    const { puzzle, phase, plan } = session;
    const { index, list } = placeOf(puzzle);
    const cost = planCost(puzzle, plan);
    const lines = [];
    if (phase === "plan") {
      const done = progress[puzzle.id];
      const money = puzzle.budget != null ? `Gastado ${cost} $ de ${puzzle.budget} $` : `Gastado ${cost} $`;
      lines.push(`${waveWords(puzzle)}  ·  ${money}  ·  ★★★ con ${puzzle.stars[1]} $ o menos${done ? `  ·  tu mejor: ${stars(done.stars)}` : ""}`);
    } else {
      const p = session.run.puzzle;
      const left = p.queue.length + session.run.enemies.length;
      lines.push(
        attack()
          ? `Han llegado ${p.reached.length} de ${p.need}  ·  te quedan ${left}  ·  ${Math.floor(p.clock)} s`
          : `Quedan ${left} por parar  ·  ${Math.floor(p.clock)} s`,
      );
    }
    const boxW = (clear ?? width - 330) - 30;
    ctx.save();
    ctx.fillStyle = "#0b1114";
    ctx.fillRect(0, 0, width, band);
    ctx.fillStyle = attack() ? "rgba(255, 138, 122, 0.8)" : "rgba(111, 216, 230, 0.8)";
    ctx.fillRect(0, band - 2, width, 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = attack() ? "#ffb3a8" : "#9fe9f2";
    ctx.font = "bold 20px sans-serif";
    ctx.fillText(`${KIND_NAMES[puzzle.kind].toUpperCase()} ${index + 1}/${list.length}  ·  ${puzzle.name}`, 18, 28, boxW);
    ctx.fillStyle = "#ffffff";
    ctx.font = "17px sans-serif";
    ctx.fillText(puzzle.text, 18, 54, boxW);
    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 15px sans-serif";
    ctx.fillText(lines[0], 18, 78, boxW);
    ctx.restore();
  }

  return {
    renderList,
    start,
    mount,
    leave,
    frame,
    pointerDown,
    pointerMove,
    drawGround,
    drawUnder,
    drawHud,
    get active() {
      return Boolean(session);
    },
    togglePause() {
      if (session && session.run) session.run.paused = !session.run.paused;
    },
  };
}
