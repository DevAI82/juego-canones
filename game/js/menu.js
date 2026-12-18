// The main menu and the in-game pause menu, per user request (see
// docs/2026-10-08-menu-y-guardado-design.md): one overlay, #menu, holding
// every screen, opened either as the main menu (its home screen, over a
// darkened map) or as the pause menu. This module only shows screens and
// reports what the player picked; main.js does the starting, loading and
// saving, through `handlers`:
//   networked           -- the co-op game at home (server.js)
//   listSaves()         -- Promise of [{ slot, status, summary }] (saves.js)
//   canStore()          -- whether saves can be kept here at all
//   canSaveNow()        -- between waves (otherwise a save waits)
//   hasGame()           -- a solo game is going on behind the menu
//   getSettings()       -- { music, effects }
//   attacking()         -- the game behind the menu is an attack
//   onContinue(), onNewGame(level, options), onLoad(slot), onSave(slot),
//     (options: { mode: "attack", difficulty } for an attack;
//      { mode: "versus", side, money } for one against the other at home)
//   onJoin(side)         -- one against the other: take that free side
//   onRecords(), onQuitToMain(), onResume(), onSettingsChange(settings)

import { soundParty, partyPlan, partyColors, canShare, LEVEL_NAMES, PLAYER_COLORS, COLOR_NAMES } from "./duelParty.js";

const SLOT_NAMES = { auto: "Autoguardado", 1: "Hueco 1", 2: "Hueco 2", 3: "Hueco 3" };
const pad = (n) => String(n).padStart(2, "0");

export const DIFFICULTY_NAMES = { easy: "Fácil", normal: "Normal", hard: "Difícil" };
// The same levels as the money of a defence played by a person, one
// against the other (docs/2026-10-09-uno-contra-otro-design.md §4).
export const MONEY_NAMES = { easy: "Poco", normal: "Normal", hard: "Mucho" };

// "Defensa · Nivel 4 · Oleada 12 · ❤ 15 · $320 · 08/10 18:30", "Ataque ·
// Nivel 3 · Ronda 5 · Difícil · ❤ 12 · $240 · ..." or "Uno contra otro ·
// Nivel 2 · Ronda 5 · ❤ 12 · ...": a save as the menu lists it, the date
// in this device's own time. A summary without a mode is a defence game's.
export function describeSave(summary) {
  const when = summary.savedAt ? new Date(summary.savedAt) : null;
  const date =
    when && !Number.isNaN(when.getTime())
      ? ` · ${pad(when.getDate())}/${pad(when.getMonth() + 1)} ${pad(when.getHours())}:${pad(when.getMinutes())}`
      : "";
  if (summary.mode === "attack" && summary.defender === "player") {
    return `Uno contra otro · Nivel ${summary.level} · Ronda ${summary.round} · ❤ ${summary.lives}${date}`;
  }
  if (summary.mode === "attack") {
    const difficulty = DIFFICULTY_NAMES[summary.difficulty] || DIFFICULTY_NAMES.normal;
    return `Ataque · Nivel ${summary.level} · Ronda ${summary.round} · ${difficulty} · ❤ ${summary.lives} · $${summary.money}${date}`;
  }
  if (summary.mode === "rts") {
    const submodeName = summary.submode === "survival" ? "Supervivencia" : "Campaña";
    return `RTS · ${submodeName} · Mapa ${summary.level} · $${summary.credits || 0}${date}`;
  }
  return `Defensa · Nivel ${summary.level} · Oleada ${summary.wave} · ❤ ${summary.lives} · $${summary.money}${date}`;
}

export function createMenu(root, handlers) {
  const titleEl = root.querySelector(".menu-title");
  const screens = [...root.querySelectorAll(".menu-screen")];
  const confirmEl = root.querySelector(".menu-confirm");
  const confirmText = root.querySelector(".menu-confirm-text");
  let context = null; // "main" or "pause" while open
  let current = null;
  let history = [];
  let autosaveExists = false;
  let answerConfirm = null;
  // «¿Cómo quieres jugar?» -> map -> (attacking:) difficulty: what's been
  // picked on the way.
  let chosenMode = "defense";
  let chosenLevel = null;
  let chosenSide = null;
  let duelVersus = false; // a duel against another player at home, not the computer
  let duelMusical = false; // the duel being chosen is a musical one
  let duelMath = false; // ... and a Duelo Matemático: questions for keys (duelQuiz.js)
  // The duel itself among chosen players, everybody against everybody (the
  // user's, 2026-11-29), and its arena (0: any).
  let duelFree = false;
  let partyArena = 0;
  // ... and whether its four fight by teams, two against two: the first
  // and the third against the second and the fourth (the user's, 2026-12-05).
  let partyTeams = false;
  const byTeams = () => duelFree && partyTeams && partyCount === 4;
  // Who plays it (duelParty.js): how many, and each a person or the
  // computer at a level. What was last chosen stays for the next duel.
  let partyCount = 2;
  // (Each with a colour of their choice, for the duel itself: no two alike.)
  const partySlots = [
    { kind: "human", color: "blue" },
    { kind: "cpu", level: "medium", color: "red" },
    { kind: "cpu", level: "medium", color: "green" },
    { kind: "cpu", level: "medium", color: "gold" },
  ];
  const party = () => soundParty(partySlots.slice(0, partyCount));
  // Two people in a Duelo Matemático, at home: each on their own device,
  // or both at this keyboard.
  let sameKeyboard = false;
  const planOfParty = () => partyPlan(party(), { networked: Boolean(handlers.networked), math: duelMath, sameKeyboard });

  function open(ctx, screen) {
    context = ctx;
    history = [];
    current = null;
    root.classList.remove("hidden");
    root.classList.toggle("main", ctx === "main");
    titleEl.textContent = ctx === "main" ? "TOWER DEFENSE" : "MENÚ";
    document.body.classList.add("menu-open");
    show(screen, false);
    if (typeof window !== "undefined") window.dispatchEvent(new Event("resize"));
  }

  function close() {
    context = null;
    root.classList.add("hidden");
    document.body.classList.remove("menu-open");
    settleConfirm(false);
    if (typeof window !== "undefined") window.dispatchEvent(new Event("resize"));
  }

  function show(name, remember = true) {
    if (remember && current) history.push(current);
    current = name;
    // The main menu's start screen is the user's drawing, buttons and all.
    root.classList.toggle("home", context === "main" && name === "home");
    for (const el of screens) el.classList.toggle("hidden", el.dataset.screen !== name);
    if (name === "home") renderHome();
    else if (name === "load" || name === "save") renderSlots(name);
    else if (name === "settings") renderSettings();
    else if (name === "multiplayer") renderMultiplayer();
    else if (name === "mode") renderMode();
    else if (name === "levels") renderLevels();
    else if (name === "duel") renderDuel();
    else if (name === "puzzles") renderPuzzles();
    else if (name === "duel-party") renderParty();
    else if (name === "duel-rival") {
      // (Another player, each on their own device: at home only.)
      const other = root.querySelector('[data-duel-rival="player"]');
      if (other) other.classList.toggle("hidden", !handlers.networked);
    }
  }

  // "Volver", or Esc: answers a question still open with "No", else goes
  // back a screen, else (on the pause menu's own screen) closes it.
  function back() {
    if (answerConfirm) return settleConfirm(false);
    if (history.length) return show(history.pop(), false);
    if (context === "pause") {
      close();
      handlers.onResume();
    }
  }

  // A yes/no question over the current screen; resolves true for "Sí".
  function confirm(message) {
    settleConfirm(false);
    confirmText.textContent = message;
    confirmEl.classList.remove("hidden");
    return new Promise((resolve) => {
      answerConfirm = resolve;
    });
  }

  function settleConfirm(answer) {
    if (!answerConfirm) return;
    const resolve = answerConfirm;
    answerConfirm = null;
    confirmEl.classList.add("hidden");
    resolve(answer);
  }

  async function renderHome() {
    const cont = root.querySelector('[data-do="continue"]');
    const label = cont.querySelector(".menu-label");
    if (handlers.networked) {
      label.textContent = "Volver a la partida";
      cont.classList.remove("hidden");
      return;
    }
    label.textContent = "Continuar";
    cont.classList.add("hidden");
    const list = await handlers.listSaves();
    autosaveExists = list.some((e) => e.slot === "auto" && e.status === "ok");
    if (current === "home") cont.classList.toggle("hidden", !autosaveExists);
  }

  async function renderSlots(mode) {
    const screen = root.querySelector(`.menu-screen[data-screen="${mode}"]`);
    const listEl = screen.querySelector(".save-list");
    const note = screen.querySelector(".menu-note");
    listEl.textContent = "";
    if (!handlers.canStore()) note.textContent = "Este navegador no permite guardar partidas.";
    else if (mode === "save" && !handlers.canSaveNow()) {
      note.textContent = handlers.attacking()
        ? "Estás en mitad de una ronda: se guardará al empezar la siguiente."
        : "Estás en mitad de una oleada: se guardará al terminarla.";
    }
    else note.textContent = "";
    const list = await handlers.listSaves();
    if (current !== mode) return; // the player moved on while the list loaded
    for (const entry of list) {
      if (mode === "save" && entry.slot === "auto") continue;
      const row = document.createElement("div");
      row.className = "save-row";
      const name = document.createElement("span");
      name.className = "save-row-name";
      name.textContent = SLOT_NAMES[entry.slot];
      const desc = document.createElement("span");
      desc.className = "save-row-desc";
      if (entry.status === "ok") {
        desc.textContent = describeSave(entry.summary);
      } else {
        desc.textContent = entry.status === "empty" ? "Vacío" : "No se puede cargar";
        desc.classList.add("empty");
      }
      const button = document.createElement("button");
      if (mode === "load") {
        button.textContent = "Cargar";
        button.disabled = entry.status !== "ok";
        button.addEventListener("click", () => chooseLoad(entry.slot));
      } else {
        button.textContent = "Guardar aquí";
        button.disabled = !handlers.canStore();
        button.addEventListener("click", () => chooseSave(entry));
      }
      row.append(name, desc, button);
      listEl.append(row);
    }
  }

  function renderSettings() {
    const settings = handlers.getSettings();
    for (const box of root.querySelectorAll("input[data-setting]")) box.checked = Boolean(settings[box.dataset.setting]);
    for (const pick of root.querySelectorAll("select[data-setting-choice]")) pick.value = settings[pick.dataset.settingChoice] ?? pick.value;
  }

  function renderMultiplayer() {
    root.querySelector(".lan-info").textContent = handlers.networked
      ? `Estáis jugando en la red de casa: los demás aparatos se unen abriendo ${location.origin}. En «Nueva partida», «Defender juntos» o «Uno contra otro».`
      : "Para jugar en red en casa, un ordenador arranca el servidor del juego (node server.js) y los demás abren la dirección que muestra.";
    root.querySelector('[data-do="continue-lan"]').classList.toggle("hidden", !handlers.networked);
  }

  // At home (server.js): everybody defending one map, or one against the
  // other; an attack against the computer is solo only (its design §7).
  function renderMode() {
    const home = Boolean(handlers.networked);
    root.querySelector('[data-mode="attack"]').classList.toggle("hidden", home);
    root.querySelector('[data-mode="versus"]').classList.toggle("hidden", !home);
    const defense = root.querySelector('[data-mode="defense"]');
    defense.querySelector(".menu-choice-name").textContent = home ? "Defender juntos" : "Defender";
    defense.querySelector(".menu-choice-desc").textContent = home ? "Todos defendéis el mismo mapa" : "Construye torres y protege la base";
  }

  // The duel minigame's own screen: the profile and its arenas. main.js
  // fills it (duelScreen.js); picking an arena starts a duel there.
  // (duelVersus: against another player at home rather than the computer.)
  function renderDuel() {
    if (handlers.renderDuel) handlers.renderDuel(root.querySelector(".duel-lobby"), chooseDuel, { versus: duelVersus });
  }

  // The puzzles' list (puzzleScreen.js fills it); picking one starts it. A
  // puzzle is never saved and runs in this browser, wherever the page is
  // from: like a duel against the computer, only a game under way is asked
  // about.
  function renderPuzzles() {
    if (handlers.renderPuzzles) handlers.renderPuzzles(root.querySelector(".puzzle-list"), choosePuzzle);
  }
  async function choosePuzzle(id) {
    if (handlers.hasGame() && !(await confirm("Dejarás la partida en curso. ¿Empezar el puzzle?"))) return;
    handlers.onNewGame(id, { mode: "puzzle" });
  }

  // A duel is never saved, so it takes no saved game's place: only a game
  // under way is asked about. One against another player is the house's
  // game, as any other at home.
  // (extra: how the league's lobby wants it -- against how many.)
  async function chooseDuel(arena, extra = {}) {
    if (duelVersus) {
      if (!(await confirm("Esto empezará una partida nueva para todos los jugadores. ¿Seguir?"))) return;
      return handlers.onNewGame(arena, { mode: "duelNet" });
    }
    if (handlers.hasGame() && !(await confirm("Dejarás la partida en curso. ¿Empezar el duelo?"))) return;
    handlers.onNewGame(arena, { mode: "duel", ...extra });
  }

  // Who plays a musical duel or a Duelo Matemático (the user's,
  // 2026-11-29): how many -- two to four --, and each one a person or the
  // CPU, at one of three levels. The buttons are made here; what can be
  // started from this page with them is duelParty.js's to say.
  function renderParty() {
    const box = root.querySelector('[data-screen="duel-party"]');
    box.querySelector(".menu-subtitle").textContent = `${duelFree ? "Duelo" : duelMath ? "Duelo matemático" : "Duelo musical"}: ¿quién juega?`;
    const arenas = box.querySelector(".party-arena");
    arenas.classList.toggle("hidden", !duelFree);
    for (const btn of arenas.querySelectorAll("[data-party-arena]")) btn.classList.toggle("active", Number(btn.dataset.partyArena) === partyArena);
    for (const btn of box.querySelectorAll("[data-party-count]")) btn.classList.toggle("active", Number(btn.dataset.partyCount) === partyCount);
    const modes = box.querySelector(".party-mode");
    modes.classList.toggle("hidden", !duelFree);
    for (const btn of modes.querySelectorAll("[data-party-mode]")) btn.classList.toggle("active", (btn.dataset.partyMode === "teams") === byTeams());
    box.querySelector("[data-party-start] .menu-choice-desc").textContent = byTeams()
      ? "Dos contra dos: gana el equipo que se lleve tres asaltos"
      : "Todos contra todos: gana quien se lleve tres asaltos";
    const colors = partyColors(party());
    const list = box.querySelector(".party-slots");
    list.textContent = "";
    const button = (text, data, active) => {
      const btn = document.createElement("button");
      btn.className = `party-btn${active ? " active" : ""}`;
      btn.textContent = text;
      Object.assign(btn.dataset, data);
      return btn;
    };
    party().forEach((slot, i) => {
      const row = document.createElement("div");
      row.className = "party-slot";
      const label = document.createElement("span");
      label.className = "party-label";
      label.textContent = byTeams() ? `Jugador ${i + 1} · Equipo ${(i % 2) + 1}` : `Jugador ${i + 1}`;
      row.append(label, button("Humano", { partyKind: "human", slot: i }, slot.kind === "human"), button("CPU", { partyKind: "cpu", slot: i }, slot.kind === "cpu"));
      if (slot.kind === "cpu") {
        const levels = document.createElement("span");
        levels.className = "party-levels";
        for (const level of Object.keys(LEVEL_NAMES)) levels.append(button(LEVEL_NAMES[level], { partyLevel: level, slot: i }, slot.level === level));
        row.append(levels);
      }
      if (duelFree) {
        const swatches = document.createElement("span");
        swatches.className = "party-colors";
        for (const color of PLAYER_COLORS) {
          const btn = button("", { partyColor: color, slot: i }, colors[i] === color);
          btn.className = `party-swatch${colors[i] === color ? " active" : ""}`;
          btn.title = COLOR_NAMES[color];
          btn.setAttribute("aria-label", `Jugador ${i + 1}: ${COLOR_NAMES[color]}`);
          swatches.append(btn);
        }
        row.append(swatches);
      }
      list.append(row);
    });
    // (Where two people play, when there is a choice.)
    const where = box.querySelector(".party-where");
    const choice = Boolean(handlers.networked) && canShare(party(), duelMath);
    where.classList.toggle("hidden", !choice);
    for (const btn of where.querySelectorAll("[data-party-where]")) btn.classList.toggle("active", (btn.dataset.partyWhere === "same") === sameKeyboard);
    const plan = planOfParty();
    const sides = "Equipo 1: jugadores 1 y 3 · Equipo 2: jugadores 2 y 4";
    box.querySelector(".party-note").textContent = !byTeams() ? plan.note : plan.how === "local" ? sides : `${plan.note}. ${sides}`;
    box.querySelector("[data-party-start]").disabled = !plan.how;
  }

  // A press on one of the party's buttons; true when it was one.
  function partyPress(target) {
    const count = target.closest("[data-party-count]");
    const kind = target.closest("[data-party-kind]");
    const level = target.closest("[data-party-level]");
    const where = target.closest("[data-party-where]");
    const arena = target.closest("[data-party-arena]");
    const mode = target.closest("[data-party-mode]");
    const color = target.closest("[data-party-color]");
    if (arena) partyArena = Number(arena.dataset.partyArena);
    else if (mode) {
      // (By teams is of four.)
      partyTeams = mode.dataset.partyMode === "teams";
      if (partyTeams) partyCount = 4;
    } else if (color) {
      // Whoever had that colour takes this player's.
      const mine = partySlots[Number(color.dataset.slot)];
      const had = partyColors(partySlots);
      const other = partySlots[had.indexOf(color.dataset.partyColor)];
      partySlots.forEach((slot, i) => (slot.color = had[i]));
      if (other && other !== mine) other.color = mine.color;
      mine.color = color.dataset.partyColor;
    } else if (where) sameKeyboard = where.dataset.partyWhere === "same";
    else if (count) {
      partyCount = Number(count.dataset.partyCount);
      if (partyCount !== 4) partyTeams = false;
    }
    else if (kind) {
      const slot = partySlots[Number(kind.dataset.slot)];
      slot.kind = kind.dataset.partyKind;
      if (slot.kind === "cpu" && !slot.level) slot.level = "medium";
    } else if (level) partySlots[Number(level.dataset.slot)].level = level.dataset.partyLevel;
    else if (target.closest("[data-party-start]")) {
      startParty();
      return true;
    } else return false;
    renderParty();
    return true;
  }

  // The duel of the players chosen: in this browser against the computer,
  // or -- several people -- the house's game, as any other at home.
  async function startParty() {
    const players = party();
    const plan = planOfParty();
    if (!plan.how) return;
    // (The duel itself: in the arena chosen, or any of the five.)
    const arena = duelFree ? partyArena || 1 + Math.floor(Math.random() * 5) : 1;
    const what = duelFree ? { players, teams: byTeams() } : { musical: true, math: duelMath, players };
    if (plan.how === "net") {
      if (!(await confirm("Esto empezará una partida nueva para todos los jugadores. ¿Seguir?"))) return;
      return handlers.onNewGame(arena, { mode: "duelNet", ...what });
    }
    if (handlers.hasGame() && !(await confirm("Dejarás la partida en curso. ¿Empezar el duelo?"))) return;
    handlers.onNewGame(arena, { mode: "duel", ...what, shared: plan.how === "shared" });
  }

  function renderLevels() {
    root.querySelector('[data-screen="levels"] .menu-subtitle').textContent =
      chosenMode === "attack" ? "Elige el mapa que atacarás" : chosenMode === "versus" ? "Elige el mapa" : "Elige nivel";
  }

  // One against the other, a tab without a side (main.js): the free sides to
  // join -- or, both taken, that there's a game going on. `info`: { level,
  // money, free: the free sides }.
  function renderSeat(info) {
    const join = info.free.length > 0;
    for (const el of screens) el.classList.toggle("hidden", el.dataset.screen !== (join ? "join" : "full"));
    current = join ? "join" : "full";
    root.classList.remove("home"); // (the start screen's own layout)
    if (!join) return;
    if (info.kind === "duel") {
      // A duel waiting for its second player: one side to take.
      root.querySelector(".join-info").textContent = `${info.math ? "🧮 Duelo matemático" : info.musical ? "🎵 Duelo musical" : "Duelo"} · Arena de la liga ${info.league}`;
      const sides = root.querySelector(".join-sides");
      sides.textContent = "";
      const button = document.createElement("button");
      button.className = "menu-choice";
      button.dataset.joinSide = info.free[0];
      const name = document.createElement("span");
      name.className = "menu-choice-name";
      name.textContent = "Unirse al duelo";
      const desc = document.createElement("span");
      desc.className = "menu-choice-desc";
      desc.textContent = info.math
        ? "Tu ejército contra el suyo, a base de operaciones"
        : info.musical
          ? "Tu ejército contra el suyo, al ritmo de la canción"
          : "Tu ejército contra el suyo";
      button.append(name, desc);
      sides.append(button);
      return;
    }
    const money = MONEY_NAMES[info.money] || MONEY_NAMES.normal;
    const yours = info.free.length === 1 ? ` · Te toca ${info.free[0] === "attack" ? "atacar" : "defender"}` : "";
    root.querySelector(".join-info").textContent = `Mapa ${info.level}${yours} · Dinero de la defensa: ${money}`;
    const sides = root.querySelector(".join-sides");
    sides.textContent = "";
    for (const side of info.free) {
      const button = document.createElement("button");
      button.className = "menu-choice";
      button.dataset.joinSide = side;
      const name = document.createElement("span");
      name.className = "menu-choice-name";
      name.textContent = side === "attack" ? "Atacar" : "Defender";
      const desc = document.createElement("span");
      desc.className = "menu-choice-desc";
      desc.textContent = side === "attack" ? "Tu ejército contra sus torres" : "Tus torres contra su ejército";
      button.append(name, desc);
      sides.append(button);
    }
  }

  async function chooseLevel(level, options) {
    if (handlers.networked) {
      if (!(await confirm("Esto empezará una partida nueva para todos los jugadores. ¿Seguir?"))) return;
    } else if (handlers.hasGame() || autosaveExists) {
      if (!(await confirm("La partida nueva sustituirá a la de «Continuar». ¿Empezar?"))) return;
    }
    handlers.onNewGame(level, options);
  }

  async function chooseLoad(slot) {
    if (handlers.networked) {
      if (!(await confirm("Esto cambiará la partida para todos los jugadores. ¿Cargar?"))) return;
    } else if (context === "pause") {
      if (!(await confirm("Se perderá lo jugado desde el último guardado. ¿Cargar esta partida?"))) return;
    }
    handlers.onLoad(slot);
  }

  async function chooseSave(entry) {
    if (entry.status !== "empty") {
      if (!(await confirm(`Ya hay una partida en el ${SLOT_NAMES[entry.slot].toLowerCase()}. ¿Sobrescribirla?`))) return;
    }
    handlers.onSave(entry.slot);
    back();
  }

  async function quitToMain() {
    if (!handlers.networked) {
      const kept = handlers.attacking() ? "hasta el comienzo de la última ronda" : "hasta la última oleada terminada";
      if (!(await confirm(`Lo jugado se conserva ${kept}. ¿Salir al menú principal?`))) return;
    }
    handlers.onQuitToMain();
  }

  function doAction(name) {
    if (name === "continue" || name === "continue-lan") handlers.onContinue();
    else if (name === "records") handlers.onRecords();
    else if (name === "resume") {
      close();
      handlers.onResume();
    } else if (name === "quit") quitToMain();
  }

  root.addEventListener("click", (evt) => {
    const target = evt.target;
    if (target.closest(".menu-confirm-yes")) return settleConfirm(true);
    if (target.closest(".menu-confirm-no")) return settleConfirm(false);
    const go = target.closest("[data-go]");
    if (go) return show(go.dataset.go);
    const act = target.closest("[data-do]");
    if (act) return doAction(act.dataset.do);
    if (partyPress(target)) return;
    const modeBtn = target.closest("[data-mode]");
    if (modeBtn) {
      chosenMode = modeBtn.dataset.mode;
      if (chosenMode === "rts") {
        return show("rts-mode");
      }
      if (chosenMode === "puzzle") return show("puzzles");
      // The musical duel, on trial: one league. At home, first against
      // whom; solo, it is against the computer.
      // (The Duelo Matemático is the same duel, with questions for keys.)
      if (chosenMode === "duelMusic" || chosenMode === "duelMath") {
        duelVersus = false;
        duelMusical = true;
        duelFree = false;
        duelMath = chosenMode === "duelMath";
        return show("duel-party");
      }
      if (chosenMode === "duel") {
        // At home, first against whom; solo, it is against the computer.
        // (How: the league against the computer, everybody against
        // everybody among up to four, or -- at home -- another player.)
        duelVersus = false;
        duelMusical = false;
        duelMath = false;
        duelFree = false;
        return show("duel-rival");
      }
      return show("levels");
    }
    const duelRivalBtn = target.closest("[data-duel-rival]");
    if (duelRivalBtn) {
      duelFree = duelRivalBtn.dataset.duelRival === "party";
      if (duelFree) return show("duel-party");
      duelVersus = duelRivalBtn.dataset.duelRival === "player";
      return show("duel");
    }
    const rtsSubmodeBtn = target.closest("[data-rts-submode]");
    if (rtsSubmodeBtn) {
      const submode = rtsSubmodeBtn.dataset.rtsSubmode;
      return chooseLevel(3, { mode: "rts", submode });
    }
    const levelBtn = target.closest(".start-level-btn");
    if (levelBtn) {
      const level = Number(levelBtn.dataset.level);
      if (chosenMode !== "attack" && chosenMode !== "versus") return chooseLevel(level);
      chosenLevel = level;
      return show(chosenMode === "attack" ? "difficulty" : "side");
    }
    const difficultyBtn = target.closest("[data-difficulty]");
    if (difficultyBtn) return chooseLevel(chosenLevel, { mode: "attack", difficulty: difficultyBtn.dataset.difficulty });
    const sideBtn = target.closest("[data-side]");
    if (sideBtn) {
      chosenSide = sideBtn.dataset.side;
      return show("money");
    }
    const moneyBtn = target.closest("[data-money]");
    if (moneyBtn) return chooseLevel(chosenLevel, { mode: "versus", side: chosenSide, money: moneyBtn.dataset.money });
    const joinBtn = target.closest("[data-join-side]");
    if (joinBtn) return handlers.onJoin(joinBtn.dataset.joinSide);
    if (target.closest(".menu-back")) back();
  });

  // The sound switches and the controls' choice, all reported together.
  for (const field of root.querySelectorAll("input[data-setting], select[data-setting-choice]")) {
    field.addEventListener("change", () => {
      const settings = {};
      for (const b of root.querySelectorAll("input[data-setting]")) settings[b.dataset.setting] = b.checked;
      for (const pick of root.querySelectorAll("select[data-setting-choice]")) settings[pick.dataset.settingChoice] = pick.value;
      handlers.onSettingsChange(settings);
    });
  }

  return {
    openMain: () => open("main", "home"),
    openPause: () => open("pause", "pause"),
    // After a finished game: straight to choosing how to play the next one.
    openNewGame: () => {
      open("main", "home");
      show("mode");
    },
    // Out of a puzzle: its list, with «Volver» leading to the ways to play.
    openPuzzles: () => {
      open("main", "home");
      show("mode");
      show("puzzles");
    },
    // One against the other, for a tab without a side: join or watch
    // (renderSeat). Called again as the sides change, it just refreshes.
    openSeat(info) {
      if (context !== "main") open("main", "home");
      history = [];
      renderSeat(info);
    },
    isSeatScreen: () => context !== null && (current === "join" || current === "full"),
    close,
    back,
    isOpen: () => context !== null,
  };
}
