// The top of the screen in a musical duel or a Duelo Matemático of three
// or four (duelParty.js): the player's own army's bar as in a duel of two,
// the round's crest in the middle, and on the right a line for each rival
// -- its name in its colour, its army's health, its tally, the rounds it
// has won, and a mark on the one the player's streak is firing at. (A
// duel of two keeps duelRhythmDraw.js's own top, made for two.)
//
// No page here: duelScreen.js hands it the context and what to draw.
import { ARENA, arenaOf } from "./duelArenas.js";
import { ROUNDS_TO_WIN, UNIT_CAP } from "./duel.js";
import { songOf } from "./duelSongs.js";
import { streakPower, worstRival } from "./duelRhythm.js";
import { armyHealth, SIDE_LOOK } from "./duelStage.js";
import { duelHud } from "./duelUI.js";
import { partyNames, partyOrder } from "./duelParty.js";
import { drawAngledBar, drawMetallicCrest } from "./duelRhythmDraw.js";

const MISTAKES = ["miss", "wrong", "drop"];

// A rival's line of the list: what it says. { side, name, health (0 to 1),
// out (its army has fallen), hits, misses, streak, wins, ready (while
// shopping), failing (0 to 1: it has just made a mistake), target (the
// player's streak fires at it) }.
export function rivalLines(view, me, { shared = false } = {}) {
  const m = view.musical;
  const names = partyNames(view, shared ? null : me);
  const fighting = view.phase === "combat" && m.round === view.round;
  const target = fighting && m.quiz && me ? worstRival(view, me) : null;
  return partyOrder(view, me)
    .filter((side) => side !== me)
    .map((side) => {
      const health = view.phase === "buy" ? 1 : armyHealth(view, side);
      const slip = [...m.events].reverse().find((e) => e.side === side && MISTAKES.includes(e.kind));
      return {
        side,
        name: names[side],
        health,
        out: view.phase !== "buy" && health <= 0,
        hits: m.tally[side].hits,
        misses: m.tally[side].misses,
        streak: m.tally[side].streak,
        wins: view.wins[side],
        ready: Boolean(view.sides[side].ready),
        failing: slip && slip.age < 0.6 ? 1 - slip.age / 0.6 : 0,
        target: side === target,
      };
    });
}

function pips(ctx, x, y, won) {
  for (let i = 0; i < ROUNDS_TO_WIN; i++) {
    ctx.beginPath();
    ctx.arc(x + i * 13, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = i < won ? "#ffe27a" : "rgba(6, 10, 18, 0.7)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = i < won ? "#ffe27a" : "rgba(220, 235, 250, 0.7)";
    ctx.stroke();
  }
}

// scene: { view, side: the player's (shown as "left"), healthLag, paused }.
export function drawPartyHud(ctx, scene) {
  const { view, side } = scene;
  const m = view.musical;
  const hud = duelHud(view, side);
  const buying = view.phase === "buy";
  const mine = view.sides[side];
  const myHealth = buying ? Math.min(1, mine.army.length / UNIT_CAP) : armyHealth(view, side);
  const lag = scene.healthLag ? (scene.healthLag[side] ?? myHealth) : myHealth;

  ctx.save();
  const shade = ctx.createLinearGradient(0, 0, 0, 112);
  shade.addColorStop(0, "rgba(6, 10, 18, 0.88)");
  shade.addColorStop(0.78, "rgba(6, 10, 18, 0.46)");
  shade.addColorStop(1, "rgba(6, 10, 18, 0)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, ARENA.width, 112);

  // Far left: which game, where, and the player's purse.
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = "900 13px sans-serif";
  ctx.fillStyle = "#ffe27a";
  ctx.fillText(m.quiz ? "🧮 DUELO MATEMÁTICO" : "🎵 DUELO MUSICAL", 16, 24);
  ctx.font = "bold 12px sans-serif";
  ctx.fillStyle = "rgba(215, 232, 248, 0.85)";
  ctx.fillText(`LIGA ${arenaOf(view.arena).league.toUpperCase()} · ${hud.money} · ${hud.army}`, 16, 42);

  // The player's own army: as in a duel of two.
  const barX = 304;
  const barY = 12;
  const barW = 198;
  const barH = 26;
  drawAngledBar(ctx, barX, barY, barW, barH, myHealth, buying ? myHealth : lag, {
    fromRight: false,
    color: SIDE_LOOK.left.bar,
    dangerColor: buying ? null : undefined,
    cells: buying ? UNIT_CAP : 10,
  });
  ctx.shadowColor = "rgba(0, 0, 0, 0.95)";
  ctx.shadowBlur = 4;
  ctx.font = "900 13px sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "#7dd3fc";
  // (Two at one keyboard: the left army is its player's, by name.)
  const whose = scene.shared ? partyNames(view, null)[side].toUpperCase() : "TU EJÉRCITO";
  ctx.fillText(buying ? `${whose} (${mine.army.length}/${UNIT_CAP})` : whose, barX + 8, barY + barH + 17);
  ctx.textAlign = "right";
  ctx.fillStyle = buying ? "#ffe27a" : "#ffffff";
  ctx.fillText(buying ? hud.money : `${Math.ceil(myHealth * 100)}%`, barX + barW - 18, barY + 18);
  pips(ctx, barX + barW - 34, barY + barH + 13, view.wins[side]);
  if (!buying) {
    const tally = m.tally[side];
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(235, 245, 255, 0.92)";
    ctx.fillText(`✔ ${tally.hits}   ✖ ${tally.misses}`, barX + 8, barY + barH + 37);
    if (tally.streak >= 3) {
      const power = streakPower(tally.streak);
      ctx.fillStyle = "#ffe27a";
      ctx.fillText(`🔥 ${tally.streak}${power > 1 ? ` · ×${power}` : ""}`, barX + 104, barY + barH + 37);
    }
  }
  ctx.shadowBlur = 0;

  // The rivals, one a line.
  const lines = rivalLines(view, side, { shared: Boolean(scene.shared) });
  const x0 = 700;
  const w = 196;
  const rowH = lines.length > 2 ? 31 : 40;
  lines.forEach((line, i) => {
    const y = 6 + i * rowH;
    const look = SIDE_LOOK[line.side] || SIDE_LOOK.right;
    if (line.failing > 0) {
      ctx.fillStyle = `rgba(255, 60, 48, ${0.4 * line.failing})`;
      ctx.fillRect(x0 - 4, y - 1, w + 8, rowH - 3);
    }
    ctx.font = "900 12px sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = line.out ? "rgba(200, 205, 215, 0.6)" : look.ring;
    ctx.fillText(`${line.target ? "◎ " : ""}${line.name.toUpperCase()}`, x0, y + 11);
    ctx.textAlign = "right";
    ctx.font = "bold 11px sans-serif";
    ctx.fillStyle = line.out ? "#ff8a80" : "rgba(235, 245, 255, 0.92)";
    const said = buying ? (line.ready ? "LISTO" : "COMPRANDO") : line.out ? "ELIMINADO" : `✔${line.hits} ✖${line.misses}`;
    ctx.fillText(said, x0 + w, y + 11);
    // Its army's health, and the rounds it has won.
    const bw = w - 48;
    ctx.fillStyle = "rgba(6, 10, 18, 0.82)";
    ctx.fillRect(x0, y + 15, bw, 7);
    ctx.fillStyle = line.health <= 0.25 ? "#ff3b30" : look.bar;
    ctx.fillRect(x0, y + 15, bw * Math.max(0, Math.min(1, line.health)), 7);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 - 0.5, y + 14.5, bw + 1, 8);
    pips(ctx, x0 + bw + 12, y + 18.5, line.wins);
  });

  drawMetallicCrest(
    ctx,
    hud.clock || (buying ? `ASALTO ${view.round}` : "0:00"),
    buying ? (hud.clock ? `ASALTO ${view.round} · ELIGE TU EJÉRCITO` : "ELIGE TU EJÉRCITO") : `ASALTO ${view.round}`,
    songOf(m.song).name,
  );
  if (scene.paused) {
    ctx.font = "900 44px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd700";
    ctx.fillText("PAUSA", ARENA.width / 2, 220);
  }
  ctx.restore();
}

// Each rival's name over its army on the stage. projected: duelMusicStage.js's
// Map of unit id -> where it was drawn.
export function drawPartyTags(ctx, scene, projected) {
  const { view, side } = scene;
  if (!projected || view.phase === "buy") return;
  const names = partyNames(view, side);
  ctx.save();
  ctx.font = "900 12px sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0, 0, 0, 0.95)";
  ctx.shadowBlur = 5;
  for (const rival of partyOrder(view, side)) {
    if (rival === side) continue;
    const spots = view.units.filter((u) => u.side === rival).map((u) => projected.get(u.id)).filter(Boolean);
    if (spots.length === 0) continue;
    const top = Math.min(...spots.map((p) => p.top));
    ctx.fillStyle = (SIDE_LOOK[rival] || SIDE_LOOK.right).ring;
    ctx.fillText(names[rival].toUpperCase(), ARENA.width - 14, Math.max(126, top - 6));
  }
  ctx.restore();
}
