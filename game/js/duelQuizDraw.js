// The Duelo Matemático's track (duelQuiz.js): the musical duel's highway,
// with a question coming slowly down its middle instead of keys in seven
// lanes, and at its foot, where the keys had their dock, four boxes with
// the answers to choose from -- pressed with a finger, the mouse, or the
// keys 1 to 4. Everything round it (the armies, the bars, the volleys, the
// cheers) is the musical duel's, drawn by duelRhythmDraw.js as it is.
//
// No page here: duelScreen.js hands it the context and what to draw.
import { ARENA } from "./duelArenas.js";
import { MARK, QUIZ_STREAK_FROM, QUIZ_FAST, songClock, questionOf } from "./duelRhythm.js";
import { QUIZ_LANES, QUIZ_BREAK, QUIZ_LEVELS } from "./duelQuiz.js";
import { TRACK, drawHighway, drawRhythmFeedback, shout } from "./duelRhythmDraw.js";
import { SIDE_LOOK } from "./duelStage.js";
import { partyNames, partyOrder } from "./duelParty.js";
import { sidesOf } from "./duel.js";

const MID = ARENA.width / 2;
// Whether a side still has an army in the fight (one that hasn't is out of the round).
const stands = (view, side) => view.units.some((u) => u.alive && u.side === side);

// ------------------------------------------------------------ where things are

// The four answers' boxes, left to right.
const BOX = { w: 146, h: 98, gap: 8, y: 598 };
const DOCK_W = QUIZ_LANES.length * BOX.w + (QUIZ_LANES.length - 1) * BOX.gap;
export function quizBox(index) {
  return { x: MID - DOCK_W / 2 + index * (BOX.w + BOX.gap), y: BOX.y, w: BOX.w, h: BOX.h };
}

// The answer under a point of the screen (its key), or null.
export function quizLaneAt(pos) {
  for (let i = 0; i < QUIZ_LANES.length; i++) {
    const box = quizBox(i);
    if (pos.x >= box.x && pos.x <= box.x + box.w && pos.y >= box.y && pos.y <= box.y + box.h) return QUIZ_LANES[i];
  }
  return null;
}

// Where a question's card is on its way down: from under the horizon when
// it is asked to just over the answers when its time is up.
export const QUIZ_CARD = { top: TRACK.top + 70, bottom: BOX.y - 70, w: 330, h: 118 };
// { y (its middle), scale, left (the share of its time it has left) }
export function quizCardAt(asked, now) {
  const gone = Math.max(0, Math.min(1, (now - asked.open) / (asked.t - asked.open)));
  return { y: QUIZ_CARD.top + gone * (QUIZ_CARD.bottom - QUIZ_CARD.top), scale: 0.62 + 0.38 * gone, left: 1 - gone };
}

// What a side's track shows at `now`: null before its first question;
// { asked, question, state: "answering" } while one is to be answered;
// { asked, question, state: "hit" | "missed", at } once it has been --
// at: when -- until the next one comes.
export function quizShown(m, side, now) {
  const asks = m.asks ? m.asks[side] || [] : [];
  const marks = m.marks[side] || [];
  const waiting = asks.findIndex((_, i) => (marks[i] ?? MARK.WAITING) === MARK.WAITING);
  const current = waiting >= 0 ? asks[waiting] : null;
  if (current && now >= current.open) return { asked: current, question: questionOf(m, current), state: "answering" };
  const last = (waiting >= 0 ? waiting : asks.length) - 1;
  if (last < 0) return null;
  const asked = asks[last];
  // (The next question is asked a moment after this one was settled; with
  // none asked yet, it was settled just now.)
  const at = current ? current.open - QUIZ_BREAK : Math.min(now, asked.t);
  return { asked, question: questionOf(m, asked), state: marks[last] === MARK.HIT ? "hit" : "missed", at };
}

// ------------------------------------------------------------ the drawing

const BOX_COLOR = { 1: "#ffd24c", 2: "#ff9233", 3: "#c678ff", 4: "#38d8ff" };
const SIGN_COLOR = { "×": "#7dd3fc", "+": "#9effb0", "−": "#ffcf7a" };

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The question's card: its sum, big; under it, the time it has left.
// `cx`: where across the screen; `size`: times its own (two players at one
// keyboard have a smaller card each).
function drawCard(ctx, shown, now, { cx = MID, size = 1 } = {}) {
  const { asked, question, state } = shown;
  const place = quizCardAt(asked, state === "answering" ? now : shown.at);
  const s = place.scale * size;
  const w = QUIZ_CARD.w * s;
  const h = QUIZ_CARD.h * s;
  const x = cx - w / 2;
  const y = place.y - h / 2;
  const sign = question.text.split(" ")[1];
  const edge = state === "hit" ? "#3dff7a" : state === "missed" ? "#ff4338" : SIGN_COLOR[sign] || "#7dd3fc";

  ctx.save();
  ctx.shadowColor = edge;
  ctx.shadowBlur = state === "answering" ? 16 : 30;
  rounded(ctx, x, y, w, h, 16 * s);
  const glass = ctx.createLinearGradient(0, y, 0, y + h);
  if (state === "hit") {
    glass.addColorStop(0, "rgba(16, 70, 36, 0.96)");
    glass.addColorStop(1, "rgba(8, 40, 22, 0.96)");
  } else if (state === "missed") {
    glass.addColorStop(0, "rgba(86, 18, 16, 0.96)");
    glass.addColorStop(1, "rgba(48, 10, 10, 0.96)");
  } else {
    glass.addColorStop(0, "rgba(24, 34, 52, 0.96)");
    glass.addColorStop(1, "rgba(8, 14, 24, 0.96)");
  }
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 4 * s;
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.restore();

  if (state === "answering") {
    shout(ctx, question.text, cx, place.y - 8 * s, { size: Math.round(68 * s), color: "#ffffff" });
    // Its time, running out: a bar that empties, red at the end.
    const barW = (QUIZ_CARD.w - 56) * s;
    const barX = cx - barW / 2;
    const barY = y + h - 20 * s;
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
    ctx.fillRect(barX, barY, barW, 8 * s);
    // (While an answer would still be a quick one it is electric blue, up
    // to the mark where that ends.)
    const quick = place.left >= QUIZ_FAST;
    ctx.fillStyle = quick ? "#5ff0ff" : place.left < 0.25 ? "#ff4338" : "#ffcf4a";
    if (quick) {
      ctx.shadowColor = "#5ff0ff";
      ctx.shadowBlur = 10;
    }
    ctx.fillRect(barX, barY, barW * place.left, 8 * s);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.fillRect(barX + barW * QUIZ_FAST - 1, barY - 3 * s, 2, 14 * s);
    ctx.restore();
    if (quick) shout(ctx, "⚡", barX + barW + 16 * s, barY + 4 * s, { size: Math.round(22 * s), color: "#5ff0ff" });
    // How hard it is: a pip a level.
    ctx.save();
    for (let i = 0; i < QUIZ_LEVELS; i++) {
      ctx.fillStyle = i <= asked.level ? "#ffe27a" : "rgba(255, 255, 255, 0.2)";
      ctx.fillRect(x + (16 + i * 11) * s, y + 10 * s, 8 * s, 5 * s);
    }
    ctx.restore();
  } else {
    // What it came to, right or wrong: the sum with its answer.
    const mark = state === "hit" ? "✓" : "✗";
    shout(ctx, `${question.text} = ${question.answer}`, cx, place.y - 4 * s, { size: Math.round(54 * s), color: state === "hit" ? "#b9ffcf" : "#ffd3cf" });
    // (On the card's corner, clear of the sum.)
    shout(ctx, mark, x + w - 4 * s, y + 4 * s, { size: Math.round(40 * s), color: edge });
  }
}

// The four answers. pressOf(lane): { age, hit }, a press just made of that
// one, if any. boxOf(i): where each is; keys: what each one's key is called.
function drawAnswers(ctx, shown, pressOf, { boxOf = quizBox, keys = QUIZ_LANES } = {}) {
  const live = shown && shown.state === "answering";
  QUIZ_LANES.forEach((lane, i) => {
    const box = boxOf(i);
    const press = pressOf(lane);
    const pressed = press && press.age < 0.3 ? 1 - press.age / 0.3 : 0;
    const right = shown && shown.state !== "answering" && shown.question.lane === lane;
    const color = BOX_COLOR[lane];

    ctx.save();
    ctx.globalAlpha = live || right ? 1 : shown ? 0.42 : 0.3;
    if (live || right) {
      ctx.shadowColor = right ? "#3dff7a" : color;
      ctx.shadowBlur = right ? 26 : 12 + pressed * 18;
    }
    rounded(ctx, box.x, box.y, box.w, box.h, box.w < 100 ? 10 : 16);
    const fill = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
    fill.addColorStop(0, right ? "#1c6b3a" : "#2a3448");
    fill.addColorStop(1, right ? "#0f3d22" : "#101826");
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.shadowBlur = 0;
    if (pressed > 0) {
      ctx.fillStyle = press.hit ? `rgba(61, 255, 122, ${0.55 * pressed})` : `rgba(255, 67, 56, ${0.6 * pressed})`;
      ctx.fill();
    }
    ctx.lineWidth = 4;
    ctx.strokeStyle = right ? "#3dff7a" : color;
    ctx.stroke();

    // Its key, small, in a corner (the keyboard's 1 to 4).
    ctx.font = "900 16px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = color;
    ctx.fillText(keys[i], box.x + (box.w < 100 ? 6 : 10), box.y + (box.w < 100 ? 6 : 8));
    ctx.restore();

    if (shown) {
      const value = String(shown.question.options[i]);
      const narrow = box.w < 100;
      shout(ctx, value, box.x + box.w / 2, box.y + box.h / 2 + 4, {
        size: narrow ? (value.length > 2 ? 26 : 34) : value.length > 2 ? 46 : 56,
        color: right ? "#d6ffe2" : "#ffffff",
        alpha: live || right ? 1 : 0.4,
      });
    }
  });
}

// What to do, before the first question.
function drawReady(ctx) {
  ctx.save();
  ctx.fillStyle = "rgba(8, 14, 24, 0.82)";
  ctx.strokeStyle = "rgba(96, 210, 255, 0.55)";
  ctx.lineWidth = 1.6;
  rounded(ctx, MID - 285, TRACK.top + 105, 570, 236, 14);
  ctx.fill();
  ctx.stroke();
  shout(ctx, "¡PREPÁRATE!", MID, TRACK.top + 150, { size: 40, color: "#ffe27a", glow: "#ff9900" });
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0, 0, 0, 0.95)";
  ctx.shadowBlur = 8;
  ctx.font = "bold 17px sans-serif";
  ctx.fillStyle = "#e2f1ff";
  ctx.fillText("Van a bajar operaciones por el carril: calcula el resultado", MID, TRACK.top + 198);
  ctx.fillText("Tócalo abajo, o pulsa su tecla (1 2 3 4), antes de que llegue", MID, TRACK.top + 226);
  ctx.fillStyle = "#ffb4a8";
  ctx.fillText("Si fallas, dispara el rival", MID, TRACK.top + 258);
  ctx.fillStyle = "#9effb0";
  ctx.fillText("Con 3 aciertos seguidos, ¡dispara tu ejército al acertar!", MID, TRACK.top + 286);
  ctx.fillStyle = "#8fefff";
  ctx.fillText("⚡ Contesta rápido (barra azul): pega más, y premio al más rápido", MID, TRACK.top + 314);
  ctx.restore();
}

// What a streak is worth, said over the track: how many right answers are
// still to go before one's army fires; then that the next one fires it --
// or, with `loading` s to go before it can again, that it is loading.
export function quizStreakLine(streak, loading = 0) {
  if (streak >= QUIZ_STREAK_FROM) {
    return { text: `🔥 EN RACHA (${streak}): ${loading > 0.05 ? "tu ejército recarga…" : "¡acierta y dispara tu ejército!"}`, on: true };
  }
  const left = QUIZ_STREAK_FROM - Math.max(0, streak);
  return { text: `${left === 1 ? "Un acierto más" : `${left} aciertos seguidos`} y dispara tu ejército`, on: false };
}

// scene: as duelRhythmDraw.js's drawRhythm -- { view, side, presses, loading }.
export function drawQuiz(ctx, scene) {
  const { view, side } = scene;
  const m = view.musical;
  const now = songClock(view);
  drawHighway(ctx, { song: m.song, now, streak: m.tally[side].streak, lanes: false });

  const shown = quizShown(m, side, now);
  const presses = scene.presses || {};
  drawAnswers(ctx, shown, (lane) => presses[lane]);
  if (shown) {
    const line = quizStreakLine(m.tally[side].streak, m.loaded ? m.loaded[side] : 0);
    shout(ctx, line.text, MID, TRACK.top + 12, { size: line.on ? 20 : 16, color: line.on ? "#ffe27a" : "#cfe6ff", alpha: line.on ? 1 : 0.85, glow: line.on ? "#ff9900" : null });
    drawCard(ctx, shown, now);
  } else if (m.tally[side].hits + m.tally[side].misses === 0) drawReady(ctx);
  if (scene.loading) shout(ctx, "Cargando música…", MID, TRACK.top + 36, { size: 16, color: "#ffe27a" });

  drawRhythmFeedback(ctx, scene, { saidY: BOX.y + BOX.h + 26 });
}

// ------------------------------------------------------------ two at one keyboard

// (The user's, 2026-11-29: two people at the same keyboard, the screen
// split.) The track is halved: each player has a column of their own on
// it -- their question coming down, their four answers under it -- the
// first one on the left with the keys 1 2 3 4, the second on the right
// with 7 8 9 0 or the number pad.
const SHARED = { w: 64, gap: 8, off: 150 }; // a box, between two, and a column's middle from the screen's
const SHARED_ROW = QUIZ_LANES.length * SHARED.w + (QUIZ_LANES.length - 1) * SHARED.gap;
const sharedMiddle = (player) => MID + (player === 0 ? -SHARED.off : SHARED.off);
export function quizSharedBox(player, index) {
  return { x: sharedMiddle(player) - SHARED_ROW / 2 + index * (SHARED.w + SHARED.gap), y: BOX.y, w: SHARED.w, h: BOX.h };
}
// The answer under a point: { player (0 or 1), lane }, or null.
export function quizSharedLaneAt(pos) {
  for (const player of [0, 1]) {
    for (let i = 0; i < QUIZ_LANES.length; i++) {
      const box = quizSharedBox(player, i);
      if (pos.x >= box.x && pos.x <= box.x + box.w && pos.y >= box.y && pos.y <= box.y + box.h) return { player, lane: QUIZ_LANES[i] };
    }
  }
  return null;
}
// Their keys, by the keyboard's: { player, lane }.
const SHARED_FACES = [QUIZ_LANES, ["7", "8", "9", "0"]];
export const SHARED_KEYS = {
  Digit1: { player: 0, lane: "1" },
  Digit2: { player: 0, lane: "2" },
  Digit3: { player: 0, lane: "3" },
  Digit4: { player: 0, lane: "4" },
  Digit7: { player: 1, lane: "1" },
  Digit8: { player: 1, lane: "2" },
  Digit9: { player: 1, lane: "3" },
  Digit0: { player: 1, lane: "4" },
  Numpad1: { player: 1, lane: "1" },
  Numpad2: { player: 1, lane: "2" },
  Numpad3: { player: 1, lane: "3" },
  Numpad4: { player: 1, lane: "4" },
};

const MISTAKES = ["miss", "wrong", "drop"];

// scene: { view, sides: the two players' sides, presses: { "side:lane":
// { age, hit } }, loading }.
export function drawQuizShared(ctx, scene) {
  const { view, sides } = scene;
  const m = view.musical;
  const now = songClock(view);
  const names = partyNames(view, null);
  const presses = scene.presses || {};
  drawHighway(ctx, { song: m.song, now, streak: Math.max(...sides.map((side) => m.tally[side].streak)), lanes: false });
  // The line between the two.
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.moveTo(MID, TRACK.top + 60);
  ctx.lineTo(MID, TRACK.bottom);
  ctx.stroke();
  ctx.restore();

  let anything = false;
  sides.forEach((side, player) => {
    const cx = sharedMiddle(player);
    const look = SIDE_LOOK[side] || SIDE_LOOK.right;
    const shown = stands(view, side) ? quizShown(m, side, now) : null;
    const tally = m.tally[side];
    anything = anything || Boolean(shown) || tally.hits + tally.misses > 0;
    shout(ctx, names[side].toUpperCase(), cx, TRACK.top + 14, { size: 17, color: look.ring });
    drawAnswers(ctx, shown, (lane) => presses[`${side}:${lane}`], { boxOf: (i) => quizSharedBox(player, i), keys: SHARED_FACES[player] });
    if (!stands(view, side) && view.phase === "combat" && m.round === view.round) {
      shout(ctx, "ELIMINADO", cx, TRACK.top + 220, { size: 30, color: "#ff8a80" });
      return;
    }
    if (shown) {
      const line = quizStreakLine(tally.streak, m.loaded ? m.loaded[side] : 0);
      shout(ctx, line.on ? `🔥 Racha ${tally.streak}${m.loaded && m.loaded[side] > 0.05 ? " · recarga…" : " · ¡dispara!"}` : `Racha ${tally.streak} de ${QUIZ_STREAK_FROM}`, cx, TRACK.top + 38, {
        size: 14,
        color: line.on ? "#ffe27a" : "#cfe6ff",
      });
      drawCard(ctx, shown, now, { cx, size: 0.78 });
    }
    // What this player's last answer was worth, under their answers.
    const last = [...m.events].reverse().find((e) => e.side === side);
    if (last && last.age < 0.6) {
      const fade = 1 - last.age / 0.6;
      if (MISTAKES.includes(last.kind)) shout(ctx, "¡FALLO!", cx, BOX.y + BOX.h + 26, { size: 28, color: "#ff3b30", alpha: fade });
      else shout(ctx, `${last.fast ? "⚡ " : ""}¡BIEN!`, cx, BOX.y + BOX.h + 26, { size: 26, color: "#7dff8e", alpha: fade });
    }
  });
  if (!anything) {
    ctx.save();
    ctx.fillStyle = "rgba(8, 14, 24, 0.84)";
    ctx.strokeStyle = "rgba(96, 210, 255, 0.55)";
    ctx.lineWidth = 1.6;
    rounded(ctx, MID - 285, TRACK.top + 105, 570, 236, 14);
    ctx.fill();
    ctx.stroke();
    shout(ctx, "¡PREPARADOS!", MID, TRACK.top + 150, { size: 40, color: "#ffe27a", glow: "#ff9900" });
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0, 0, 0, 0.95)";
    ctx.shadowBlur = 8;
    ctx.font = "bold 17px sans-serif";
    ctx.fillStyle = "#e2f1ff";
    ctx.fillText("Cada uno tiene sus operaciones, en su mitad del carril", MID, TRACK.top + 198);
    ctx.fillStyle = (SIDE_LOOK[sides[0]] || SIDE_LOOK.left).ring;
    ctx.fillText(`${names[sides[0]]} (izquierda): teclas 1 2 3 4`, MID, TRACK.top + 230);
    ctx.fillStyle = (SIDE_LOOK[sides[1]] || SIDE_LOOK.right).ring;
    ctx.fillText(`${names[sides[1]]} (derecha): teclas 7 8 9 0, o el teclado numérico`, MID, TRACK.top + 258);
    ctx.fillStyle = "#9effb0";
    ctx.fillText("Quien falla recibe; con 3 aciertos seguidos, su ejército dispara", MID, TRACK.top + 292);
    ctx.restore();
  }
  if (scene.loading) shout(ctx, "Cargando música…", MID, TRACK.top + 60, { size: 16, color: "#ffe27a" });
}

// ------------------------------------------------------------ the statistics

const tenths = (value) => value.toFixed(1).replace(".", ",");

// What several players did (duelRhythm.js's stats, or totals: one of each
// player, in the order they are shown), row by row: [{ label, values: one
// of each, best: whose are the best -- their places in the list; none
// when everybody is level }].
export function quizStatTable(list) {
  const mean = (done) => (done.right > 0 ? done.time / done.right : null);
  const row = (label, of, text, lowerWins = false) => {
    const scores = list.map(of);
    const known = scores.filter((v) => v !== null);
    const top = known.length ? (lowerWins ? Math.min(...known) : Math.max(...known)) : null;
    const best = [];
    scores.forEach((v, i) => {
      if (v !== null && Math.abs(v - top) <= 1e-9) best.push(i);
    });
    return { label, values: list.map((done, i) => text(done, scores[i])), best: best.length === list.length ? [] : best };
  };
  return [
    row("Aciertos", (d) => d.right, (d) => `${d.right} de ${d.asked}`),
    row("Fallos", (d) => d.wrong + d.late, (d, v) => String(v), true),
    row("Mejor racha", (d) => d.best, (d, v) => String(v)),
    row("Tiempo medio", mean, (d, v) => (v === null ? "—" : `${tenths(v)} s`), true),
    row("Respuestas rápidas ⚡", (d) => d.fast, (d, v) => String(v)),
    row("Nivel más alto", (d) => d.level, (d, v) => String(v + 1)),
  ];
}

// The same of two, the player's and the rival's: [{ label, mine, theirs,
// better: "mine" | "theirs" | null }].
export function quizStatRows(mine, theirs) {
  return quizStatTable([mine, theirs]).map((row) => ({
    label: row.label,
    mine: row.values[0],
    theirs: row.values[1],
    better: row.best.length === 1 ? (row.best[0] === 0 ? "mine" : "theirs") : null,
  }));
}

// A round's statistics, under its result: a column for each player, the
// player's own first, the best of each row in green; and whose the prize
// for quickness was. scene: { view, side }.
export function drawQuizStats(ctx, scene) {
  const { view, side } = scene;
  const m = view.musical;
  if (!m || !m.stats) return;
  // (Two at one keyboard: nobody is "you" -- everybody by name.)
  const me = scene.shared ? null : side;
  const named = scene.shared || sidesOf(view).length > 2;
  const order = partyOrder(view, me);
  const names = partyNames(view, me);
  const rows = quizStatTable(order.map((player) => m.stats[player]));
  const speed = view.lastRound ? view.lastRound.speed : null;
  const colW = named ? 112 : 120;
  const w = 320 + order.length * colW;
  const rowH = 30;
  const h = 58 + rows.length * rowH + (speed ? 44 : 10);
  const x = MID - w / 2;
  const y = 432;
  const colX = (i) => x + w - colW * (order.length - i) + colW / 2 - 10;

  ctx.save();
  ctx.fillStyle = "rgba(6, 10, 12, 0.86)";
  ctx.strokeStyle = "rgba(96, 210, 255, 0.6)";
  ctx.lineWidth = 2;
  rounded(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.textBaseline = "middle";
  ctx.font = "900 16px sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffe27a";
  ctx.fillText("ESTE ASALTO", x + 22, y + 28);
  ctx.textAlign = "center";
  ctx.font = named ? "900 13px sans-serif" : "900 16px sans-serif";
  order.forEach((player, i) => {
    ctx.fillStyle = (SIDE_LOOK[player] || SIDE_LOOK.right).ring;
    ctx.fillText(named ? names[player].toUpperCase() : player === side ? "TÚ" : "RIVAL", colX(i), y + 28);
  });
  rows.forEach((row, r) => {
    const ry = y + 58 + r * rowH;
    ctx.font = "17px sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "#e2f1ff";
    ctx.fillText(row.label, x + 22, ry);
    ctx.textAlign = "center";
    ctx.font = "bold 18px sans-serif";
    row.values.forEach((value, i) => {
      ctx.fillStyle = row.best.includes(i) ? "#3dff7a" : "#ffffff";
      ctx.fillText(value, colX(i), ry);
    });
  });
  if (speed) {
    const text = !speed.side
      ? "⚡ Premio a la rapidez: sin dueño (hacen falta 3 aciertos)"
      : speed.side === me
        ? `⚡ ¡Premio a la rapidez para ti! +$${speed.prize}`
        : `⚡ Premio a la rapidez para ${named ? names[speed.side] : "el rival"}: +$${speed.prize}`;
    ctx.font = "bold 18px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = speed.side === me || scene.shared ? "#5ff0ff" : "#cfe6ff";
    ctx.fillText(text, MID, y + h - 24);
  }
  ctx.restore();
}
