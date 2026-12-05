// The duel minigame's panels (docs/2026-11-22-duelo-design.md §9, §10):
// the shop, a unit's upgrades, the HUD's lines, the round's banner, the
// result and the profile's screen. As in attackUI.js, what each of them
// says is worked out from the game by pure functions (tested without a
// page); the builders below them turn that into elements.
//
// Everything is said from a `view` of the duel (duel.js's duelView): what
// the player on `side` may know.
import { DUEL_ORDER, DUEL_UNITS, DUEL_UPGRADES, SKILLS, UNIT_CAP, ROUNDS_TO_WIN, otherSide, upgradeCost, sidesOf, teamsOf, alliesOf } from "./duel.js";
import { partyNames, partyOrder, teamName } from "./duelParty.js";
import { DUEL_ARENAS, arenaOf } from "./duelArenas.js";
import { LEAGUES, WINS_TO_PROMOTE, pointsFree, xpProgress, rivalsXp } from "./duelProfile.js";
import { UNIT_NAMES, SKILL_NAMES } from "./attackUI.js";

const UNIT_ICON = {
  soldier: "assets/units3d/soldier_icon.webp",
  motorcycle: "assets/units3d/motorcycle_icon.webp",
  buggy: "assets/units3d/buggy_icon.webp",
  tank: "assets/units3d/tank_icon.webp",
  rocket: "assets/units3d/rocket_icon.webp",
};
const MUSICAL_UNIT_PHOTO = {
  soldier: "assets/duel_music/unit_soldier_blue.webp",
  motorcycle: "assets/duel_music/unit_motorcycle_blue.webp",
  buggy: "assets/duel_music/unit_buggy_blue.webp",
  tank: "assets/duel_music/unit_tank_blue.webp",
  rocket: "assets/duel_music/unit_rocket_blue.webp",
};
const SKILL_ICON = {
  damage: "assets/ui_icon_damage.png",
  range: "assets/ui_icon_range.png",
  armor: "assets/ui_icon_armor.png",
  rate: "assets/ui_icon_firerate.png",
  speed: "assets/ui_icon_speed.png",
};

const leagueName = (league) => LEAGUES[league - 1] || LEAGUES[0];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Why this side can't shop right now, or "".
function shopShut(view, side) {
  if (view.phase !== "buy") return "La tienda abre entre asaltos";
  if (view.sides[side].ready) return "Ya has dicho «¡Listo!»";
  return "";
}

// ------------------------------------------------------------ what they say

// The shop's cards, cheapest first: the unit and its price, its upgrade
// levels in all (shown as stars), and whether it can be bought now -- with
// why not, for its tooltip.
export function duelShopEntries(view, side) {
  const mine = view.sides[side];
  const shut = shopShut(view, side);
  const full = mine.army.length >= UNIT_CAP;
  return DUEL_ORDER.map((type) => {
    const price = DUEL_UNITS[type].price;
    const poor = mine.money < price;
    return {
      type,
      label: `${UNIT_NAMES[type]} $${price}`,
      stars: SKILLS.reduce((sum, skill) => sum + mine.upgrades[type][skill], 0),
      disabled: Boolean(shut) || full || poor,
      title: shut || (full ? `Tope de ${UNIT_CAP} unidades` : poor ? "No hay dinero suficiente" : "Comprar"),
    };
  });
}

// The five upgrades of a unit type.
export function duelUpgradeRows(view, side, type) {
  const mine = view.sides[side];
  const open = !shopShut(view, side);
  return SKILLS.map((skill) => {
    const level = mine.upgrades[type][skill];
    const cost = upgradeCost(view, side, type, skill);
    return {
      skill,
      name: SKILL_NAMES[skill],
      level,
      levels: DUEL_UPGRADES[skill].levels,
      cost,
      maxed: cost === null,
      affordable: open && cost !== null && mine.money >= cost,
    };
  });
}

// What selling this unit of an army gives back (duel.js's sellUnit).
export function duelRefund(view, unit) {
  const price = DUEL_UNITS[unit.type].price;
  return unit.round === view.round ? price : price / 2;
}

const clock = (seconds) => {
  const s = Math.max(0, Math.ceil(seconds - 1e-9));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// The HUD: where and which round, this side's money and army, the time
// left of a fight (or of a purchase between two players), and the score.
export function duelHud(view, side) {
  const mine = view.sides[side];
  const timed = view.phase === "combat" || (view.phase === "buy" && view.clock !== null);
  return {
    // (Of several, the score takes the top's middle: a shorter line.)
    head:
      !view.musical && (view.cpus || sidesOf(view).length > 2)
        ? `${arenaOf(view.arena).league} · Asalto ${view.round}`
        : `${view.musical ? (view.musical.quiz ? "Duelo matemático" : "Duelo musical") : "Duelo"} · Liga ${arenaOf(view.arena).league} · Asalto ${view.round}`,
    money: `$${Math.floor(mine.money)}`,
    army: `Unidades ${mine.army.length}/${UNIT_CAP}`,
    clock: timed ? clock(view.clock) : null,
    mine: view.wins[side],
    theirs: view.wins[otherSide(side)],
    toWin: ROUNDS_TO_WIN,
  };
}

// The score of a duel of several, a line a player -- whoever looks (`me`;
// null: somebody only watching) first: [{ side, name, wins }].
// (By teams, a line a team: the one of whoever looks first, «Tu equipo».)
export function duelScores(view, me) {
  if (view.teams) {
    const all = teamsOf(view);
    const mine = all.find((team) => team.includes(me));
    return [...(mine ? [mine] : []), ...all.filter((team) => team !== mine)].map((team) => ({
      side: team[0],
      name: team === mine ? "Tu equipo" : teamName(view, team[0]),
      wins: view.wins[team[0]],
    }));
  }
  const names = partyNames(view, me);
  return partyOrder(view, me).map((side) => ({ side, name: names[side], wins: view.wins[side] }));
}

// Where a score of several goes along the top: `total` px wide, between
// the words on the left (which end at `from`) and the game's buttons on
// the right (which begin at `limit`) -- about `mid` if it fits there, moved
// over if not, and made smaller when there isn't room for all of it (no
// smaller than can be read). { x: where it starts, scale }.
const SCORE_SMALLEST = 0.6;
export function scoreRowPlace({ total, from, limit, mid }) {
  const room = Math.max(0, limit - from);
  const scale = total <= room ? 1 : Math.max(SCORE_SMALLEST, room / total);
  const width = total * scale;
  const x = Math.max(from, Math.min(mid - width / 2, limit - width));
  return { x, scale };
}

// What to do next, in a line.
export function duelHint(view, side) {
  if (view.phase !== "buy") return "";
  const mine = view.sides[side];
  if (mine.ready) return sidesOf(view).length > 2 ? "Esperando a los demás…" : "Esperando al rival…";
  if (mine.army.length === 0) return "Compra tu ejército en la tienda";
  if (view.musical && view.musical.quiz) return "Coloca delante a los que más aguantan y pulsa «¡Listo!»: empiezan las operaciones";
  if (view.musical) return "Coloca delante a los que más aguantan y pulsa «¡Listo!»: empieza la música";
  return "Arrastra tus unidades para colocarlas y pulsa «¡Listo!»";
}

const ROUND_REASONS = {
  wipe: ["Has destruido su ejército", "Han destruido tu ejército"],
  time: ["Se acabó el tiempo: te quedaba más ejército", "Se acabó el tiempo: al rival le quedaba más ejército"],
  damage: ["Fuerzas igualadas: hiciste más daño", "Fuerzas igualadas: el rival hizo más daño"],
  coin: ["Empate total: se decidió a suertes", "Empate total: se decidió a suertes"],
  empty: ["El rival no presentó ejército", "No presentaste ejército"],
};

// Why a round was this player's team's.
const TEAM_REASONS = {
  wipe: "Vuestro equipo es el único en pie",
  time: "Se acabó el tiempo: a vuestro equipo le quedaba más ejército",
  damage: "Fuerzas igualadas: vuestro equipo hizo más daño",
  coin: "Empate total: se decidió a suertes",
  empty: "El otro equipo no presentó ejército",
};

// Why a round of three or four was this player's.
const PARTY_REASONS = {
  wipe: "Tu ejército es el último en pie",
  time: "Se acabó el tiempo: eres quien más ejército conserva",
  damage: "Fuerzas igualadas: hiciste más daño que nadie",
  coin: "Empate total: se decidió a suertes",
  empty: "Nadie más presentó ejército",
};

// The banner of a finished round, for this side: who won it, why, and the
// money it brought -- the round's income and what the fight itself earned.
// null while there is nothing to announce.
export function roundBanner(view, side) {
  if ((view.phase !== "roundEnd" && view.phase !== "over") || !view.lastRound) return null;
  const { winner, reason, income } = view.lastRound;
  // (By teams, an ally's round is one's own.)
  const won = alliesOf(view, side).includes(winner);
  // (Among three or four: whoever took it, by name -- or which team.)
  const several = sidesOf(view).length > 2;
  const mine = view.teams ? TEAM_REASONS : PARTY_REASONS;
  const theirs = several ? `${view.teams ? teamName(view, winner) : partyNames(view, side)[winner]} se lleva el asalto` : null;
  return {
    won,
    title: won ? "¡ASALTO GANADO!" : "ASALTO PERDIDO",
    detail: several ? (won ? mine[reason] || mine.wipe : theirs) : (ROUND_REASONS[reason] || ROUND_REASONS.wipe)[won ? 0 : 1],
    income: `+$${income[side]}`,
    earned: `+$${Math.floor(view.sides[side].earned)}`,
  };
}

// Where a profile stands in its league, in a line.
function leagueLine(profile) {
  if (profile.champion) return `Campeón de la liga ${leagueName(LEAGUES.length)}`;
  const goal = profile.league >= LEAGUES.length ? "ser campeón" : "ascender";
  return `Liga ${leagueName(profile.league)} · ${profile.leagueWins}/${WINS_TO_PROMOTE} victorias para ${goal}`;
}

// The end of a duel, for the player on `side`: `gained` and `profile` are
// what duelProfile.js's recordDuel gave back; `rival`, whom it was against
// ("computer" or "player").
export function duelResult(state, side, gained, profile, rival = "computer") {
  const won = alliesOf(state, side).includes(state.winner);
  const destroyed = Object.values(state.sides[side].destroyed).reduce((sum, n) => sum + n, 0);
  const news = [];
  if (gained.levels > 0) {
    news.push(`¡Subes al nivel ${profile.level}! Tienes ${plural(pointsFree(profile), "punto", "puntos")} de habilidad por asignar`);
  }
  if (gained.promoted) news.push(`¡Asciendes a la liga ${leagueName(profile.league)}!`);
  if (gained.champion) news.push(`¡Campeón de la liga ${leagueName(LEAGUES.length)}!`);
  // (Among three or four: everybody's rounds, one's own first, and who won.)
  const several = sidesOf(state).length > 2;
  if (several && !won) news.push(`Gana el duelo ${state.teams ? `el ${teamName(state, state.winner)}` : partyNames(state, side)[state.winner]}`);
  // (By teams: one's team's rounds, then the other's.)
  const others = state.teams ? teamsOf(state).find((team) => !team.includes(side)) : null;
  return {
    won,
    title: won ? "¡VICTORIA!" : "DERROTA",
    score: others
      ? `${state.wins[side]} – ${state.wins[others[0]]}`
      : several
      ? partyOrder(state, side)
          .map((player) => state.wins[player])
          .join(" – ")
      : `${state.wins[side]} – ${state.wins[otherSide(side)]}`,
    rows: [
      ["Unidades destruidas", String(destroyed)],
      ["Experiencia", `+${gained.xp}`],
      ["Nivel", String(profile.level)],
    ],
    news,
    league: rival === "player" ? "Duelo entre jugadores: no cuenta para la liga" : leagueLine(profile),
  };
}

// What to tell the player over a duel on the home network, from where
// their tab stands in it (host.js's `net`): who is awaited, whose pause it
// is. `address`: what the other player must open to join. "" when there
// is nothing to tell.
export function duelNotice(net, address) {
  if (!net.you) return "Estás viendo el duelo de otros dos jugadores";
  if (net.waiting) {
    // (A duel of several: everybody still to come.)
    const missing = Object.values(net.sides || {}).filter((seat) => !seat.connected).length;
    if (missing > 1) return `Esperando a ${missing} jugadores: que abran ${address} en su aparato`;
    return `Esperando al otro jugador: que abra ${address} en su aparato`;
  }
  if (net.gone && net.gone !== net.you) return "El rival se ha desconectado. Esperando a que vuelva…";
  if (net.pausedBy && net.pausedBy !== net.you) return "Pausa: el rival ha parado el duelo";
  return "";
}

// The profile's screen: the level and its bar, the league, the skill
// points (those free, and where the others are), and the five arenas --
// those of leagues not reached yet are locked; `top` is the one whose wins
// count for the league.
export function lobbyInfo(profile) {
  const points = {};
  for (const type of DUEL_ORDER) {
    points[type] = {};
    for (const skill of SKILLS) points[type][skill] = profile.points[type]?.[skill] || 0;
  }
  return {
    level: profile.level,
    xp: xpProgress(profile),
    league: leagueLine(profile),
    champion: profile.champion,
    pointsFree: pointsFree(profile),
    points,
    arenas: DUEL_ARENAS.map((arena) => ({
      id: arena.id,
      name: arena.league,
      locked: arena.id > profile.league,
      top: arena.id === profile.league,
    })),
  };
}

// ------------------------------------------------------------ the panels
// Built once in an element and refreshed every frame, like attackUI.js's,
// whose classes (and so whose look) they use.

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

// The shop: «¡Listo!» first, where it is always in sight and big enough
// for a finger on any screen, then a card a unit. A click buys one.
export function mountDuelShop(container, { onBuy, onReady }) {
  container.innerHTML = "";
  const ready = el("button", "duel-ready", "✔ ¡Listo!");
  ready.title = "Empezar el asalto";
  ready.addEventListener("click", () => onReady());
  const list = el("div", "build-towers-section");
  const refs = {};
  for (const type of DUEL_ORDER) {
    const btn = el("button", "build-btn shop-btn");
    btn.style.backgroundImage = `url(${UNIT_ICON[type]})`;
    const label = el("span", "build-btn-label");
    btn.appendChild(label);
    btn.addEventListener("click", () => onBuy(type));
    list.appendChild(btn);
    refs[type] = { btn, label };
  }
  container.append(el("div", "shop-title", "Ejército"), ready, list);
  container._duelShop = refs;
  container._duelReady = ready;
}

// `watching`: this tab plays neither side (the home network): nothing to buy.
export function updateDuelShop(container, view, side, { watching = false } = {}) {
  for (const entry of duelShopEntries(view, side)) {
    const { btn, label } = container._duelShop[entry.type];
    btn.disabled = entry.disabled || watching;
    btn.title = watching ? "Estás viendo el duelo" : entry.title;
    label.textContent = entry.stars ? `${entry.label} ★${entry.stars}` : entry.label;
  }
  const mine = view.sides[side];
  const ready = container._duelReady;
  ready.disabled = watching || Boolean(shopShut(view, side));
  ready.classList.toggle("hidden", watching);
  ready.textContent = view.phase === "buy" && mine.ready ? "✔ Listo" : "✔ ¡Listo!";
  // It calls for a press once there is an army to send.
  ready.classList.toggle("pulse", !ready.disabled && mine.army.length > 0);
}

// The panel of the unit picked on the map: its type's five upgrades, and
// selling that unit.
export function mountDuelUnitPanel(container, { onUpgrade, onSell, onClose }) {
  container.innerHTML = "";
  const tabs = el("div", "unit-tabs");
  const name = el("button", "unit-tab active");
  const sell = el("button", "unit-tab duel-sell");
  sell.addEventListener("click", () => onSell());
  const close = el("button", "unit-tab", "✕");
  close.title = "Cerrar";
  close.addEventListener("click", () => onClose());
  tabs.append(name, sell, close);
  const cols = el("div", "unit-upgrade-cols");
  const colRefs = {};
  for (const skill of SKILLS) {
    const col = el("div", "upgrade-col");
    const card = el("div", "upgrade-card");
    card.style.backgroundImage = `url(${SKILL_ICON[skill]})`;
    const stats = el("div", "upgrade-stats");
    const levelEl = el("span", "upgrade-level");
    const costEl = el("span", "upgrade-cost");
    stats.append(levelEl, costEl);
    const pips = el("div", "upgrade-pips");
    const pipEls = [];
    for (let i = 0; i < DUEL_UPGRADES[skill].levels; i++) {
      const pip = el("span", "upgrade-pip");
      pips.appendChild(pip);
      pipEls.push(pip);
    }
    card.append(stats, pips);
    const btn = el("button", "upgrade-btn");
    btn.addEventListener("click", () => onUpgrade(skill));
    col.append(el("div", "upgrade-label", SKILL_NAMES[skill]), card, btn);
    cols.appendChild(col);
    colRefs[skill] = { levelEl, costEl, btn, pipEls };
  }
  container.append(tabs, cols);
  container._duelUnit = { name, sell, colRefs };
}

// `unit`: the army's unit picked, or null (the panel hides).
export function updateDuelUnitPanel(container, view, side, unit) {
  container.classList.toggle("hidden", !unit);
  if (!unit) return;
  const { name, sell, colRefs } = container._duelUnit;
  name.textContent = UNIT_NAMES[unit.type];
  sell.textContent = `Vender $${duelRefund(view, unit)}`;
  sell.disabled = Boolean(shopShut(view, side));
  for (const row of duelUpgradeRows(view, side, unit.type)) {
    const { levelEl, costEl, btn, pipEls } = colRefs[row.skill];
    levelEl.textContent = `Nv. ${row.level}/${row.levels}`;
    costEl.textContent = row.maxed ? "-" : `$${row.cost}`;
    btn.textContent = row.maxed ? "Máx" : "Mejorar";
    btn.disabled = !row.affordable;
    pipEls.forEach((pip, i) => pip.classList.toggle("filled", i < row.level));
  }
}

// The profile's screen, in the menu. onStart(arena), onAssign(type, skill)
// and onReset() are called for the player's clicks; the screen is drawn
// again by calling this again. `versus`: for a duel against another player
// at home -- the five arenas, all open, and no profile: both start alike.
// `rivals`: how many of the league's computers the duel will be against
// (handlers.onRivals(n) changes it).
export function renderDuelLobby(container, profile, handlers, { versus = false, rivals = 1 } = {}) {
  const info = lobbyInfo(profile);
  container.innerHTML = "";
  if (versus) {
    const arenas = el("div", "duel-arenas");
    for (const arena of info.arenas) {
      const btn = el("button", "duel-arena");
      const picture = arenaOf(arena.id).image;
      if (picture) btn.style.backgroundImage = `linear-gradient(rgba(6, 10, 12, 0.35), rgba(6, 10, 12, 0.8)), url(${picture})`;
      btn.append(el("span", "duel-arena-name", arena.name));
      btn.addEventListener("click", () => handlers.onStart(arena.id));
      arenas.appendChild(btn);
    }
    container.append(
      el("div", "duel-league", "Duelo contra otro jugador: los dos empezáis igual, con 100 $ y sin ventajas del perfil"),
      el("div", "menu-subtitle", "Elige arena"),
      arenas,
    );
    return;
  }

  const head = el("div", "duel-profile");
  const bar = el("div", "duel-xp");
  const fill = el("div", "duel-xp-fill");
  fill.style.width = info.xp.need ? `${Math.round((100 * info.xp.have) / info.xp.need)}%` : "100%";
  bar.append(fill, el("span", "duel-xp-text", info.xp.need ? `${info.xp.have} / ${info.xp.need} de experiencia` : "Nivel máximo"));
  head.append(el("div", "duel-level", `Nivel ${info.level}`), bar, el("div", "duel-league", info.league));

  const arenas = el("div", "duel-arenas");
  for (const arena of info.arenas) {
    const btn = el("button", `duel-arena${arena.top ? " top" : ""}`);
    btn.disabled = arena.locked;
    const picture = arenaOf(arena.id).image;
    if (picture) btn.style.backgroundImage = `linear-gradient(rgba(6, 10, 12, 0.35), rgba(6, 10, 12, 0.8)), url(${picture})`;
    btn.append(
      el("span", "duel-arena-name", arena.name),
      el("span", "duel-arena-note", arena.locked ? "🔒 Gana en la liga anterior" : arena.top ? "Tu liga" : "Superada"),
    );
    btn.addEventListener("click", () => handlers.onStart(arena.id));
    arenas.appendChild(btn);
  }
  // Against how many: the league's duel, one against one, or against two
  // or three of its computers at once.
  const many = el("div", "duel-rivals");
  many.appendChild(el("span", "party-label", "Rivales"));
  for (const n of [1, 2, 3]) {
    const btn = el("button", `party-btn${n === rivals ? " active" : ""}`, String(n));
    btn.addEventListener("click", () => handlers.onRivals && handlers.onRivals(n));
    many.appendChild(btn);
  }
  many.appendChild(el("span", "duel-rivals-note", rivals > 1
        ? `Todos contra todos: tú y ${rivals} máquinas de la liga. Cuenta para tu liga y da ×${String(rivalsXp(rivals)).replace(".", ",")} de experiencia`
        : "Uno contra uno"));
  container.append(head, many, el("div", "menu-subtitle", "Elige arena"), arenas);

  // The skill points, once there is one to give.
  if (info.level > 1) {
    const box = el("div", "duel-points");
    const title = el("div", "duel-points-head", `Puntos de habilidad: ${plural(info.pointsFree, "libre", "libres")}`);
    const reset = el("button", "duel-points-reset", "Reiniciar puntos");
    reset.addEventListener("click", () => handlers.onReset());
    title.appendChild(reset);
    const grid = el("div", "duel-points-grid");
    grid.appendChild(el("span", "duel-points-corner"));
    for (const skill of SKILLS) grid.appendChild(el("span", "duel-points-skill", SKILL_NAMES[skill]));
    for (const type of DUEL_ORDER) {
      grid.appendChild(el("span", "duel-points-unit", UNIT_NAMES[type]));
      for (const skill of SKILLS) {
        const n = info.points[type][skill];
        const cell = el("button", `duel-point${n ? " set" : ""}`, n ? `+${n}` : "·");
        cell.disabled = info.pointsFree <= 0 || n >= DUEL_UPGRADES[skill].levels;
        cell.title = `${UNIT_NAMES[type]}: empieza con un nivel más de ${SKILL_NAMES[skill].toLowerCase()} contra la máquina`;
        cell.addEventListener("click", () => handlers.onAssign(type, skill));
        grid.appendChild(cell);
      }
    }
    box.append(title, grid);
    container.appendChild(box);
  }
}

// The end of a duel, over the arena. onRematch() and onExit() for its two
// buttons.
export function showDuelResult(container, result, { onRematch, onExit }) {
  container.innerHTML = "";
  const box = el("div", `duel-result-box ${result.won ? "won" : "lost"}`);
  box.append(el("div", "duel-result-title", result.title), el("div", "duel-result-score", result.score));
  const table = el("table", "duel-result-rows");
  // (A row is a label and its value -- or, in a Duelo Matemático's
  // statistics, the player's value and the rival's; `head` names them.)
  if (result.head) {
    const row = el("tr", "duel-result-head");
    row.append(...result.head.map((text) => el("th", "", text)));
    table.appendChild(row);
  }
  for (const [label, ...values] of result.rows) {
    const row = el("tr");
    row.append(el("td", "", label), ...values.map((value) => el("td", "", value)));
    table.appendChild(row);
  }
  box.appendChild(table);
  for (const line of result.news) box.appendChild(el("div", "duel-result-news", line));
  box.appendChild(el("div", "duel-result-league", result.league));
  const buttons = el("div", "duel-result-buttons");
  const again = el("button", "duel-result-btn", "Revancha");
  again.addEventListener("click", () => onRematch());
  const exit = el("button", "duel-result-btn", "Salir");
  exit.addEventListener("click", () => onExit());
  buttons.append(again, exit);
  box.appendChild(buttons);
  container.appendChild(box);
  container.classList.remove("hidden");
}

export function hideDuelResult(container) {
  container.classList.add("hidden");
  container.innerHTML = "";
}

// ------------------------------------------------------------ Musical Duel 3D Hangar UI
// Photorealistic 3D metallic vehicle selection & upgrade overlay matching the
// Musical Duel's 3D perspective combat HUD and receptor dock aesthetic.
// Shown ONLY during Musical Duel `phase === "buy"`; regular Duel keeps its
// original left sidebar untouched.

export function mountMusicalHangar(container, { onBuy, onReady, onUpgrade, onSell, onClose }) {
  container.innerHTML = "";

  // 1. Floating 3D Metallic Upgrade & Sell Drawer (right side of battlefield)
  const drawer = el("div", "mh-drawer hidden");
  const drawerHead = el("div", "mh-drawer-head");
  const thumb = document.createElement("img");
  thumb.className = "mh-drawer-thumb";
  thumb.alt = "";
  const titleWrap = el("div", "mh-drawer-title-wrap");
  const nameEl = el("div", "mh-drawer-name");
  const subEl = el("div", "mh-drawer-sub", "MEJORAS PARA TODAS LAS UNIDADES DE ESTE TIPO");
  titleWrap.append(nameEl, subEl);
  const sellBtn = el("button", "mh-sell-btn");
  sellBtn.addEventListener("click", () => onSell());
  const closeBtn = el("button", "mh-close-btn", "✕");
  closeBtn.title = "Cerrar";
  closeBtn.addEventListener("click", () => onClose());
  drawerHead.append(thumb, titleWrap, sellBtn, closeBtn);

  const skillGrid = el("div", "mh-skill-grid");
  const skillRefs = {};
  for (const skill of SKILLS) {
    const card = el("div", "mh-skill-card");
    const head = el("div", "mh-skill-head");
    const icon = document.createElement("img");
    icon.className = "mh-skill-icon";
    icon.src = SKILL_ICON[skill];
    icon.alt = "";
    const sName = el("span", "mh-skill-name", SKILL_NAMES[skill]);
    head.append(icon, sName);

    const pips = el("div", "mh-skill-pips");
    const pipEls = [];
    for (let i = 0; i < DUEL_UPGRADES[skill].levels; i++) {
      const pip = el("span", "mh-skill-pip");
      pips.appendChild(pip);
      pipEls.push(pip);
    }
    const levelEl = el("div", "mh-skill-lvl");
    const btn = el("button", "mh-skill-btn");
    btn.addEventListener("click", () => onUpgrade(skill));
    card.append(head, pips, levelEl, btn);
    skillGrid.appendChild(card);
    skillRefs[skill] = { levelEl, btn, pipEls };
  }
  drawer.append(drawerHead, skillGrid);

  // 2. Subtle tactical hint strip floating above the hangar dock
  const hintEl = el("div", "mh-hint");

  // 3. Bottom 3D Metallic Tactical Hangar Deck (5 photorealistic unit cards + Launch button)
  const dock = el("div", "mh-dock");
  const cardsWrap = el("div", "mh-cards");
  const cardRefs = {};
  for (const type of DUEL_ORDER) {
    const card = el("button", "mh-card");
    const countBadge = el("span", "mh-card-count hidden");
    const starBadge = el("span", "mh-card-stars hidden");
    const stage = el("div", "mh-card-stage");
    const img = document.createElement("img");
    img.className = "mh-card-img";
    img.src = MUSICAL_UNIT_PHOTO[type];
    img.alt = UNIT_NAMES[type];
    stage.appendChild(img);
    const meta = el("div", "mh-card-meta");
    const unitName = el("span", "mh-card-name", UNIT_NAMES[type]);
    const priceEl = el("span", "mh-card-price", `$${DUEL_UNITS[type].price}`);
    meta.append(unitName, priceEl);
    card.append(countBadge, starBadge, stage, meta);
    card.addEventListener("click", () => onBuy(type));
    cardsWrap.appendChild(card);
    cardRefs[type] = { card, countBadge, starBadge };
  }

  const launchWrap = el("div", "mh-launch-wrap");
  const statusEl = el("div", "mh-status");
  const readyBtn = el("button", "mh-ready-btn");
  readyBtn.title = "Empezar el combate musical";
  readyBtn.addEventListener("click", () => onReady());
  launchWrap.append(statusEl, readyBtn);

  dock.append(cardsWrap, launchWrap);
  container.append(drawer, hintEl, dock);
  container._musicalHangar = {
    drawer,
    thumb,
    nameEl,
    sellBtn,
    skillRefs,
    hintEl,
    cardRefs,
    statusEl,
    readyBtn,
  };
}

// A musical duel's keys for fingers (the user's, 2026-11-26: his father
// plays on a phone): the arrows under the left thumb, laid out as a
// keyboard's, and the numbers under the right one. Each button is its own
// target, so two can be down at once and a long key can be kept down.
// onPress(lane), onRelease(lane): duelSongs.js's LANES.
const KEY_FACES = { left: "←", down: "↓", up: "↑", right: "→", 1: "1", 2: "2", 3: "3" };
export function mountDuelKeys(container, { onPress, onRelease }) {
  container.innerHTML = "";
  const group = (name, lanes) => {
    const box = el("div", `dk-group dk-${name}`);
    for (const lane of lanes) {
      const button = el("button", `dk-key dk-key-${lane}`, KEY_FACES[lane]);
      button.type = "button";
      button.dataset.lane = lane;
      let down = false;
      const let_go = () => {
        if (!down) return;
        down = false;
        button.classList.remove("down");
        onRelease(lane);
      };
      button.addEventListener("pointerdown", (evt) => {
        evt.preventDefault();
        if (down) return;
        down = true;
        button.classList.add("down");
        try {
          button.setPointerCapture(evt.pointerId);
        } catch {
          // (a pointer that can't be kept: its "up" still comes here)
        }
        onPress(lane);
      });
      button.addEventListener("pointerup", let_go);
      button.addEventListener("pointercancel", let_go);
      button.addEventListener("lostpointercapture", let_go);
      button.addEventListener("contextmenu", (evt) => evt.preventDefault());
      box.appendChild(button);
    }
    return box;
  };
  container.append(group("arrows", ["up", "left", "down", "right"]), group("numbers", ["1", "2", "3"]));
}

// What each kind of unit is good for in a volley (duel.js's DUEL_UNITS: a
// light weapon does two thirds on armour, the rocket truck's two and a
// half times and spills on what stands by its target): the choice of army
// is worth something, and the hangar says what.
const UNIT_TIPS = {
  soldier: "Soldado: el más barato; su arma ligera hace poco a los tanques",
  motorcycle: "Moto: barata; su arma ligera hace poco a los tanques",
  buggy: "Buggy: aguanta más que la moto; su arma ligera hace poco a los tanques",
  tank: "Tanque: el que más aguanta; las armas ligeras le hacen poco, los lanzacohetes mucho",
  rocket: "Lanzacohetes: destroza tanques y salpica a los de al lado, pero aguanta poco",
};

// The hangar's line of advice: what to buy with nothing bought yet; what
// the picked unit is good for; otherwise, what to do next.
export function hangarHint(view, side, unit) {
  if (unit) return `${UNIT_TIPS[unit.type] || ""} · Las mejoras valen para todas las de su tipo`.replace(/^ · /, "");
  if (view.sides[side].army.length === 0) return "Elige tu ejército: los tanques aguantan, los lanzacohetes destrozan tanques, los ligeros salen baratos";
  return "Toca un vehículo de la arena para ver para qué sirve, mejorarlo o venderlo · Pulsa «¡A la batalla!» cuando estés listo";
}

export function updateMusicalHangar(container, view, side, unit) {
  const ui = container._musicalHangar;
  if (!ui) return;
  const mine = view.sides[side];
  const counts = {};
  for (const u of mine.army) counts[u.type] = (counts[u.type] || 0) + 1;

  for (const entry of duelShopEntries(view, side)) {
    const { card, countBadge, starBadge } = ui.cardRefs[entry.type];
    card.disabled = entry.disabled;
    card.title = entry.title;
    card.classList.toggle("selected-type", Boolean(unit && unit.type === entry.type));
    const n = counts[entry.type] || 0;
    countBadge.textContent = `×${n}`;
    countBadge.classList.toggle("hidden", n === 0);
    starBadge.textContent = `★${entry.stars}`;
    starBadge.classList.toggle("hidden", entry.stars === 0);
  }

  ui.statusEl.textContent = `$${Math.floor(mine.money)}  ·  ${mine.army.length}/${UNIT_CAP}`;
  const shut = Boolean(shopShut(view, side));
  ui.readyBtn.disabled = shut || mine.army.length === 0;
  ui.readyBtn.innerHTML =
    view.phase === "buy" && mine.ready
      ? `<span class="mh-ready-main">✔ LISTO</span><span class="mh-ready-sub">Esperando…</span>`
      : `<span class="mh-ready-main">▶ ¡A LA BATALLA!</span><span class="mh-ready-sub">${view.musical && view.musical.quiz ? "Empiezan las operaciones" : "Empezar la música"}</span>`;
  ui.readyBtn.classList.toggle("pulse", !ui.readyBtn.disabled && mine.army.length > 0);

  // Subtle guidance pill
  ui.hintEl.textContent = hangarHint(view, side, unit);

  // Upgrade & sell drawer
  ui.drawer.classList.toggle("hidden", !unit);
  if (!unit) return;
  ui.thumb.src = MUSICAL_UNIT_PHOTO[unit.type];
  ui.nameEl.textContent = UNIT_NAMES[unit.type].toUpperCase();
  ui.sellBtn.textContent = `Vender +$${duelRefund(view, unit)}`;
  ui.sellBtn.disabled = shut;
  for (const row of duelUpgradeRows(view, side, unit.type)) {
    const { levelEl, btn, pipEls } = ui.skillRefs[row.skill];
    levelEl.textContent = `Nv. ${row.level}/${row.levels}`;
    btn.textContent = row.maxed ? "MÁX" : `$${row.cost}`;
    btn.disabled = !row.affordable;
    btn.classList.toggle("maxed", row.maxed);
    pipEls.forEach((pip, i) => pip.classList.toggle("filled", i < row.level));
  }
}
