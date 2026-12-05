// A duel, run in the browser (docs/2026-11-22-duelo-design.md §9-§11):
// the go-between of the page and the game. It runs a duel in one of two
// ways:
//   - against the computer: it holds the duel itself -- duel.js plays it,
//     duelAI.js takes the rival's turns;
//   - against another player at home: the home server holds it (host.js).
//     The screen draws what the server last sent and posts the player's
//     actions; what they do shows with the server's next news. (A musical
//     duel's fight can't wait for news: duelNet.js keeps the song's time
//     and shows a key's outcome as it is pressed.)
// Either way duelDraw.js paints regular duels, duelMusicStage.js +
// duelRhythmDraw.js paint the photorealistic 3D Musical Duel (both hangar
// buy phase and combat), duelUI.js fills its panels and duelProfile.js
// remembers what the player gained.
//
// main.js hands it every frame and every press of the pointer while a
// duel is on (the game's mode is "duel"); it never looks at the page
// beyond the elements it is given.
import {
  DUEL_UNITS,
  createDuelState,
  alliesOf,
  duelView,
  buyUnit,
  sellUnit,
  moveUnit,
  upgradeUnit,
  setReady,
  canPlace,
  sidesOf,
} from "./duel.js";
import { arenaOf } from "./duelArenas.js";
import { gradeStart, playTurn } from "./duelAI.js";
import { loadProfile, saveProfile, startOf, recordDuel, assignPoint, rivalsXp } from "./duelProfile.js";
import {
  mountDuelShop,
  updateDuelShop,
  mountDuelUnitPanel,
  updateDuelUnitPanel,
  mountMusicalHangar,
  updateMusicalHangar,
  mountDuelKeys,
  renderDuelLobby,
  showDuelResult,
  hideDuelResult,
  duelResult,
  duelNotice,
} from "./duelUI.js";
import { drawDuelGround, drawDuelShots, drawDuelBursts, drawDuelOver, drawDuelBanner, BURST_TIME } from "./duelDraw.js";
import { BOT_ACCURACY, createMusicalDuel, stepMusicalDuel, pressKey, releaseKey, songClock, beginFight } from "./duelRhythm.js";
import {
  APPROACH,
  approachOf,
  shakeOf,
  drawRhythm,
  drawRhythmSides,
  drawVolleys,
  drawRhythmHud,
  drawBuyHud,
  drawRhythmFlash,
  drawRhythmNotice,
  laneAt,
} from "./duelRhythmDraw.js";
import { stagePlaces, armyHealth } from "./duelStage.js";
import { createDuelMusicStage } from "./duelMusicStage.js";
import { drawSong } from "./duelSongs.js";
import { createNetFight, createOnce, mirrored, seenFrom } from "./duelNet.js";
import { drawQuiz, drawQuizShared, drawQuizStats, quizLaneAt, quizSharedLaneAt, quizStatTable, SHARED_KEYS } from "./duelQuizDraw.js";
import { partySetup, partyOf, partyNames, partyOrder, humanFirst, humansFirst, cpusShop, createPartyDuel, createLeagueDuel, leagueShop } from "./duelParty.js";
import { drawPartyHud, drawPartyTags } from "./duelPartyDraw.js";

// Against the computer the player is always the left-hand side.
const PLAYER = "left";
const RIVAL = "right";

const SHOT_SOUND = { soldier: "machinegun", motorcycle: "machinegun", buggy: "machinegun", tank: "cannon", rocket: "missile" };
const REFUSED = {
  money: "No hay dinero suficiente",
  cap: "Tu ejército está completo",
  room: "No queda sitio en tu zona",
  ready: "Ya has dicho «¡Listo!»",
  phase: "La tienda abre entre asaltos",
  zone: "Solo puedes colocar en tu zona",
  blocked: "Ahí no cabe",
  max: "Esa mejora está al máximo",
  "empty-army": "Compra al menos una unidad",
  network: "No hay conexión con el servidor de casa",
};
const GRAB = 12; // px round a unit within which a press takes it (a finger is wide)
const DRAG_AFTER = 6; // px the pointer moves before a press is a drag, not a tap
const NEWS_EVERY = 0.12; // s between the home server's news (main.js's POLL_MS)
const SETTLE = 0.5; // s a unit just dropped stays where it was dropped, until the server says

// A musical duel's keys (duelRhythm.js), by the keyboard's: the arrows, and
// the numbers of either the top row or the number pad. (The 4 is the Duelo
// Matemático's, whose keys are its four answers: duelQuiz.js.)
const KEY_LANE = {
  ArrowLeft: "left",
  ArrowDown: "down",
  ArrowUp: "up",
  ArrowRight: "right",
  Digit1: "1",
  Digit2: "2",
  Digit3: "3",
  Digit4: "4",
  Numpad1: "1",
  Numpad2: "2",
  Numpad3: "3",
  Numpad4: "4",
};

export function createDuelScreen({
  ctx,
  shopEl,
  panelEl,
  hangarEl,
  keysEl, // a musical duel's keys for fingers (a phone has no keyboard)
  touch = () => false, // whether this device is played by touch
  resultEl,
  drawUnit,
  resetVisuals,
  playSound,
  showToast,
  onRematch,
  onExit,
  onLayoutChange,
  storage,
  music,
  clearRight = () => null, // where along the arena the game's buttons begin (px of the duel's), or null
}) {
  // --- a duel against the computer
  // me: the side this browser's player has in it (the left one, shown on
  // the left: in a duel of several the person is put first, duelParty.js).
  let me = PLAYER;
  // How many of its computers the league's duel is against: chosen in its
  // lobby, kept for the next one.
  let leagueRivals = 1;
  // locals: the two sides that share this keyboard, in a Duelo Matemático
  // of two people on one device (null otherwise). They shop one after the
  // other -- `me` is whoever's turn it is -- and fight side by side.
  let locals = null;
  let state = null;
  let arena = 1;
  let grade = 1;
  let profile = null;
  // --- a duel the home server holds: what main.js gave with the last frame
  // ({ state, net, ask, address }), or null against the computer
  let remote = null;
  let lastNews = null; // the server's latest state
  let prevNews = null; // the one before it, to draw the units between the two
  let newsAt = 0; // s, when the latest arrived
  // --- either way
  let clock = 0; // s of frames drawn
  let selectedId = null;
  let press = null; // { id, x, y, offX, offY, moved }: a unit under the pointer, held
  let drag = null; // { id, x, y, ok }: where the held unit would go
  let settle = null; // { id, x, y, ok, until }: a unit dropped, waiting for the server's word
  let bursts = [];
  let scorch = [];
  let seenShots = new WeakSet();
  let fallen = new Set();
  let lastPhase = "buy";
  let recorded = false;
  // --- a musical duel: keys just pressed, photorealistic 2.5D stage & combat FX
  let presses = {};
  let seenEvents = new WeakSet();
  let fingerLane = null; // the key a finger on the track is holding down
  let approach = APPROACH; // s the keys are taking down the track, as drawn
  let loading = false; // its song's recording hasn't come yet
  const photoStage = createDuelMusicStage();
  let lastProjected = null; // Map of unit id -> { x, y, muzzleX, muzzleY, left, top, w, h }
  let healthLag = { left: 1, right: 1 }; // fighting-game white damage-drain trail
  let impacts = []; // lingering multi-stage explosions when volley shells hit
  let impactedShots = new WeakSet();
  let shopHiddenForMusical = false;
  // --- a musical duel the home server holds (duelNet.js). Its times are
  // the wall's, not the frames': a phone may draw few frames, and a finger
  // doesn't wait for one.
  const netFight = createNetFight();
  const once = createOnce();
  const wallNow = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
  let songAt = null; // s, the wall's: when the song's clock was last kept
  // s since the server's latest news came (main.js says when: remote.at, ms).
  const newsAge = () => (remote && typeof remote.at === "number" ? Math.max(0, wallNow() - remote.at / 1000) : clock - newsAt);
  // s since the song's clock was last kept: a key pressed now is that much later.
  const sinceKept = () => (songAt === null ? 0 : Math.max(0, Math.min(0.5, wallNow() - songAt)));

  function syncShopVisibility(hideForMusical) {
    if (!shopEl || shopHiddenForMusical === hideForMusical) return;
    shopHiddenForMusical = hideForMusical;
    shopEl.classList.toggle("hidden", hideForMusical);
    if (onLayoutChange) onLayoutChange();
  }

  // The arenas' pictures (for regular Duel), fetched when first needed.
  const pictures = new Map();
  function picturesOf(id) {
    if (!pictures.has(id)) {
      const load = (src) => {
        if (!src) return null;
        const img = new Image();
        img.src = src;
        return img;
      };
      pictures.set(id, { map: load(arenaOf(id).image), foreground: load(arenaOf(id).foreground) });
    }
    return pictures.get(id);
  }
  const loaded = (img) => (img && img.complete && img.naturalWidth > 0 ? img : null);

  // The duel on screen and the side this player has in it (null: watching
  // two others, on the home network).
  const duel = () => (remote ? remote.state : state);
  const mySide = () => (remote ? remote.net.you : me);
  // What this player may see of it.
  const seen = () => (remote || state.phase !== "buy" ? duel() : duelView(state, me));

  function forget() {
    selectedId = null;
    press = null;
    drag = null;
    settle = null;
    bursts = [];
    scorch = [];
    seenShots = new WeakSet();
    fallen = new Set();
    lastPhase = "buy";
    recorded = false;
    presses = {};
    seenEvents = new WeakSet();
    fingerLane = null;
    loading = false;
    lastProjected = null;
    healthLag = { left: 1, right: 1 };
    impacts = [];
    impactedShots = new WeakSet();
    netFight.reset();
    once.reset();
    songAt = null;
    photoStage.reset();
    if (hangarEl) hangarEl.classList.add("hidden");
    if (keysEl) keysEl.classList.add("hidden");
    syncShopVisibility(false);
    if (music) music.stop();
    hideDuelResult(resultEl);
    resetVisuals();
  }

  // A new duel in this arena against the computer of its league.
  let songs = {}; // the musical duels' songs still to play (duelSongs.js's drawSong)
  // (musical: fought to a song, on the keyboard; math: a Duelo Matemático,
  // the same with questions for keys.)
  // players: who plays a musical duel or a Duelo Matemático (duelParty.js:
  // up to four, each a person or the computer at a level; a person and the
  // computer at its middle level unless told).
  // shared: its two people play at this one keyboard.
  // (players without music: the duel itself among them -- everybody against
  // everybody, the computer at the level chosen; any arena, no league.)
  // (teams: four of them, two against two -- the list as it comes, for
  // its order says who is with whom.)
  // (rivals: how many of the league's computers the league's duel is
  // against -- one, or two or three at once, everybody against everybody.)
  function start(arenaId, { musical = false, math = false, players = null, shared = false, teams = false, rivals = leagueRivals } = {}) {
    musical = musical || math;
    const several = !musical && Array.isArray(players);
    remote = null;
    me = PLAYER;
    locals = null;
    profile = loadProfile(storage);
    arena = several ? arenaOf(arenaId).id : Math.min(arenaOf(arenaId).id, profile.league);
    grade = arena;
    const seed = Math.floor(Math.random() * 0x7fffffff);
    if (musical) {
      // Everybody starts alike; the computer's sides shop for themselves.
      const drawn = drawSong(songs);
      songs = drawn.bag;
      const setup = partySetup(shared && math ? humansFirst(players) : humanFirst(players));
      if (shared && math && setup.humans.length === 2) locals = setup.humans;
      state = createMusicalDuel({ arena, seed, song: drawn.song, players: setup.players, cpus: setup.cpus, quiz: math, apart: Boolean(locals) });
      if (music) music.load(state.musical.song);
      photoStage.preload(arena);
    } else if (several) {
      const list = teams ? players : humanFirst(players);
      state = createPartyDuel({ arena, seed, players: list, teams });
      // (This browser's player: the first person in it, wherever they are.)
      me = partySetup(list).humans[0] || PLAYER;
    } else {
      state = createLeagueDuel({ arena, seed, me: startOf(profile), grade, rivals });
    }
    state.paused = false;
    forget();
    picturesOf(arena);
    // The computer shops first, and waits.
    if (musical || several) cpusShop(state);
    else if (state.league) leagueShop(state);
    else playTurn(state, RIVAL, grade);
    return state;
  }

  // ---------------------------------------------------------- the actions

  function refuse(reason) {
    playSound("error");
    showToast(REFUSED[reason] || "No se puede");
  }

  function act(local, body, then = () => {}) {
    const settleIt = (result) => {
      if (result && result.ok) then(result);
      else refuse(result ? result.reason : "network");
    };
    if (remote) remote.ask(body).then(settleIt);
    else if (state) settleIt(local());
    // (No duel here yet -- the home server's hasn't had its first frame: nothing to do.)
  }

  const shopping = () => {
    const d = duel();
    const side = mySide();
    return Boolean(d && side && d.phase === "buy" && !d.sides[side].ready);
  };
  const army = () => (mySide() ? duel().sides[mySide()].army : []);
  const picked = () => (duel().phase === "buy" ? army().find((u) => u.id === selectedId) : null) || null;

  function doBuy(type) {
    act(() => buyUnit(state, me, type), { type: "duelBuy", unitType: type }, (result) => {
      selectedId = result.unit.id;
    });
  }
  function doUpgrade(skill) {
    const unit = picked();
    if (unit) act(() => upgradeUnit(state, me, unit.type, skill), { type: "duelUpgrade", unitType: unit.type, skill });
  }
  function doSell() {
    const id = selectedId;
    act(() => sellUnit(state, me, id), { type: "duelSell", id }, () => {
      if (selectedId === id) selectedId = null;
    });
  }
  function doClosePanel() {
    selectedId = null;
  }

  // Puts the duel's shop, unit panel and musical hangar in their elements.
  function mount() {
    mountDuelShop(shopEl, {
      onBuy: doBuy,
      onReady: ready,
    });
    mountDuelUnitPanel(panelEl, {
      onUpgrade: doUpgrade,
      onSell: doSell,
      onClose: doClosePanel,
    });
    if (hangarEl) {
      mountMusicalHangar(hangarEl, {
        onBuy: doBuy,
        onReady: ready,
        onUpgrade: doUpgrade,
        onSell: doSell,
        onClose: doClosePanel,
      });
    }
    if (keysEl) {
      mountDuelKeys(keysEl, {
        onPress: (lane) => playingKeys() && pressLane(lane),
        onRelease: (lane) => playingKeys() && releaseLane(lane),
      });
      keysEl.classList.add("hidden");
    }
    const d = duel();
    const isMusical = Boolean(d && d.musical);
    shopHiddenForMusical = isMusical;
    shopEl.classList.toggle("hidden", isMusical);
    if (hangarEl) hangarEl.classList.toggle("hidden", !(isMusical && d.phase === "buy"));
  }

  // «¡Listo!»
  function ready() {
    if (!shopping()) return;
    if (army().length === 0) return refuse("empty-army");
    selectedId = null;
    act(() => setReady(state, me), { type: "duelReady" }, () => {
      if (!remote) watch();
    });
  }

  // ---------------------------------------------------------- what changed

  function watch() {
    const d = duel();
    if (d.phase !== lastPhase) {
      if (d.phase === "combat") {
        fallen = new Set();
        scorch = [];
        impacts = [];
        impactedShots = new WeakSet();
        healthLag = { left: 1, right: 1 };
        photoStage.reset();
        press = null;
        drag = null;
        settle = null;
      } else if (d.phase === "buy") {
        if (lastPhase === "over") forget(); // a rematch (on the home network)
        if (!remote) {
          if (state.musical || state.cpus) cpusShop(state);
          else if (state.league) leagueShop(state);
          else playTurn(state, RIVAL, grade);
        }
        if (d.round > 1) showToast(`Asalto ${d.round}`);
      } else if (d.phase === "over") {
        finish();
      }
      lastPhase = d.phase;
    }
    // (A musical duel's news come faster than a shot goes: each is heard
    // by who fired it and when -- duelNet.js's createOnce.)
    const netMusical = Boolean(remote && d.musical);
    for (const shot of d.shots) {
      if (netMusical ? !once.fresh(`shot:${shot.fromId}`, clock - shot.age) : remote ? shot.age >= NEWS_EVERY : seenShots.has(shot)) continue;
      seenShots.add(shot);
      playSound(SHOT_SOUND[shot.type]);
    }
    for (const event of d.musical ? d.musical.events : []) {
      if (remote ? !once.fresh(`event:${event.side}:${event.kind}:${event.lane}`, clock - event.age) : seenEvents.has(event)) continue;
      seenEvents.add(event);
      if (event.side === mySide() && event.kind === "miss") playSound("error");
    }
    for (const u of d.units) {
      if (u.alive || fallen.has(u.id)) continue;
      fallen.add(u.id);
      const proj = d.musical && lastProjected ? lastProjected.get(u.id) : null;
      if (proj) {
        bursts.push({ x: proj.x, y: proj.y, age: 0, size: Math.max(52, u.radius * 3.8 * proj.scale) });
      } else {
        const shown = d.musical ? stagePlaces(d.units).get(u.id) : null;
        const at = shown || { x: u.x, y: u.y, scale: 1 };
        bursts.push({ x: at.x, y: at.y, age: 0, size: u.radius * 2.2 * at.scale });
        scorch.push({ x: at.x, y: at.y, r: u.radius * at.scale });
      }
      playSound("cannon");
    }
  }

  // How many of the league's computers a duel is against at once (1: the
  // duel of two, or one that isn't the league's).
  const leagueOf = (d) => (d.league ? sidesOf(d).length - 1 : 1);

  function finish() {
    if (recorded) return;
    recorded = true;
    const d = duel();
    const side = mySide();
    if (!side) return;
    const rival = remote ? "player" : "computer";
    let gained = { xp: 0, levels: 0, promoted: false, champion: false };
    let mine = loadProfile(storage);
    const mark = `${d.arena}:${d.rng}`;
    let counted = false;
    try {
      counted = Boolean(remote) && sessionStorage.getItem("td_duel_counted") === mark;
    } catch {
      // (no sessionStorage: it is counted)
    }
    // (Neither a musical duel nor one among chosen players counts for the profile.)
    if (!counted && !d.musical && !d.cpus) {
      // (The league's duel against several at once: more experience, duelProfile.js.)
      const outcome = recordDuel(mine, { arena: d.arena, won: d.winner === side, xp: d.sides[side].xp, rival, rivals: leagueOf(d) });
      mine = outcome.profile;
      gained = outcome.gained;
      saveProfile(mine, storage);
      try {
        if (remote) sessionStorage.setItem("td_duel_counted", mark);
      } catch {
        // (as above)
      }
    }
    profile = mine;
    const ask = remote && remote.ask;
    const result = duelResult(d, side, gained, mine, rival);
    if (leagueOf(d) > 1) {
      // (Why this duel's experience is what it is.)
      const row = result.rows.find((r) => r[0] === "Experiencia");
      if (row) row[1] = `${row[1]}  (×${String(rivalsXp(leagueOf(d))).replace(".", ",")} por ${leagueOf(d)} rivales)`;
    }
    const math = Boolean(d.musical && d.musical.quiz);
    if (math) {
      // A Duelo Matemático's result: what each did in the whole duel.
      const order = partyOrder(d, side);
      const names = partyNames(d, side);
      const shared = Boolean(!remote && locals);
      if (shared) {
        // Two at one keyboard: nobody's victory or defeat -- whose duel it was.
        const everybody = partyNames(d, null);
        result.won = true;
        result.title = `¡GANA ${everybody[d.winner].toUpperCase()}!`;
        result.score = sidesOf(d)
          .map((player) => d.wins[player])
          .join(" – ");
        result.news = [];
        result.head = ["", ...sidesOf(d).map((player) => everybody[player])];
        result.rows = quizStatTable(sidesOf(d).map((player) => d.musical.totals[player])).map((row) => [row.label, ...row.values]);
      } else {
      result.head = ["", ...order.map((player) => (order.length > 2 ? names[player] : player === side ? "Tú" : "Rival"))];
      result.rows = quizStatTable(order.map((player) => d.musical.totals[player])).map((row) => [row.label, ...row.values]);
      }
    }
    if (d.musical) result.league = `Duelo ${math ? "matemático" : "musical"} de prueba: no cuenta para tu liga ni da experiencia`;
    if (!d.musical && d.cpus) {
      // The duel among chosen players: what each did, by name (by teams,
      // one's ally beside one).
      const mates = alliesOf(d, side);
      const order = d.teams ? [side, ...mates.filter((s) => s !== side), ...sidesOf(d).filter((s) => !mates.includes(s))] : partyOrder(d, side);
      const names = partyNames(d, side);
      const destroyed = (player) => Object.values(d.sides[player].destroyed).reduce((sum, n) => sum + n, 0);
      result.head = ["", ...order.map((player) => names[player])];
      result.rows = [
        ["Asaltos ganados", ...order.map((player) => String(d.wins[player]))],
        ["Unidades destruidas", ...order.map((player) => String(destroyed(player)))],
      ];
      if (order.length === 2 && d.winner !== side) result.news = [`Gana el duelo ${names[d.winner]}`];
      result.league = `${d.teams ? "Por equipos" : "Todos contra todos"}: no cuenta para tu liga ni da experiencia`;
    }
    showDuelResult(resultEl, result, {
      onRematch: () =>
        ask ? ask({ type: "rematch" }).then((r) => r.ok || refuse(r.reason)) : onRematch(arena, { musical: Boolean(d.musical), math, players: d.musical || d.cpus ? partyOf(d) : null, shared: Boolean(!remote && locals), teams: Boolean(d.teams), rivals: d.league ? sidesOf(d).length - 1 : 1 }),
      onExit,
    });
  }

  // ---------------------------------------------------------- a frame

  function takeNews() {
    if (remote.state === lastNews) return;
    prevNews = lastNews;
    lastNews = remote.state;
    newsAt = clock;
    if (selectedId != null && !army().some((u) => u.id === selectedId)) selectedId = null;
    watch();
  }

  function between() {
    const d = lastNews;
    const since = clock - newsAt;
    if (d.phase !== "combat" || d.paused) return d;
    const k = Math.min(1, since / NEWS_EVERY);
    const before = new Map((prevNews && prevNews.phase === "combat" ? prevNews.units : []).map((u) => [u.id, u]));
    return {
      ...d,
      units: d.units.map((u) => {
        const was = before.get(u.id);
        return was && was.alive && u.alive ? { ...u, x: was.x + (u.x - was.x) * k, y: was.y + (u.y - was.y) * k } : u;
      }),
      shots: d.shots.map((shot) => ({ ...shot, age: shot.age + since })).filter((shot) => shot.age < 0.4),
    };
  }

  // A musical duel the home server holds: its song, heard here, and this
  // browser's own clock of it (duelNet.js) -- the music follows that clock,
  // which is set by the server's whenever the two come apart.
  function keepSong(dt) {
    const d = lastNews;
    const song = d.musical.song;
    loading = false;
    if (music) music.load(song); // ahead of the fight, while shopping
    const wall = wallNow();
    if (d.phase !== "combat" || d.paused) {
      if (music) music.stop();
      netFight.keep(d, newsAge(), 0);
      songAt = null;
      return;
    }
    // With no music to go by, the time that has really passed.
    let step = songAt === null ? dt : Math.min(0.5, wall - songAt);
    if (music) {
      loading = !music.ready(song);
      if (!loading && netFight.clock() !== null) {
        const heard = music.follow(song, netFight.clock());
        if (heard !== null) step = heard;
      }
    }
    const kept = netFight.keep(d, newsAge(), step);
    songAt = wall;
    if (kept && kept.jumped && music) music.stop(); // (it starts again from there)
  }

  function frame(dt, { running = true, remote: news = null } = {}) {
    if (news && !remote) forget();
    remote = news;
    const d = duel();
    if (!d) return;
    clock += dt;
    if (remote) {
      takeNews();
      if (d.musical) keepSong(dt);
      else if (music) music.stop();
    } else if (running && !d.paused) {
      let step = dt;
      loading = false;
      if (state.musical) beginFight(state);
      if (music && state.musical && state.phase === "combat") {
        const song = state.musical.song;
        loading = !music.ready(song);
        if (loading) step = 0;
        else {
          const heard = music.follow(song, songClock(state));
          if (heard !== null) step = heard;
        }
      } else if (music) {
        music.stop();
      }
      if (step > 0) stepMusicalDuel(state, step);
      watch();
    } else if (music) {
      music.stop();
    }
    const playing = Boolean(d.musical && d.phase === "combat");
    for (const lane of Object.keys(presses)) presses[lane].age += dt;
    if (remote ? !d.paused : running && !d.paused) {
      for (const burst of bursts) burst.age += dt;
      bursts = bursts.filter((burst) => burst.age < BURST_TIME);
      for (const imp of impacts) imp.age += dt;
      impacts = impacts.filter((imp) => imp.age < imp.life);
    }
    if (settle && clock > settle.until) settle = null;

    // Two at one keyboard: while they shop, whoever hasn't finished is the
    // one at the screen; in the fight, both.
    if (locals && !remote) {
      const turn = d.phase === "buy" ? locals.find((s) => !d.sides[s].ready) || locals[0] : locals[0];
      if (turn !== me) {
        me = turn;
        selectedId = null;
      }
    }
    const side = mySide();
    const isMusical = Boolean(d.musical);
    // A musical duel on the home network: the keys by this browser's own
    // clock, with what this player just pressed; and for whoever has the
    // right-hand side, the other way round -- the musical duel's screen is
    // its player's army on the left (duelNet.js).
    // (In one of three or four, whoever has any side but the left one sees
    // their own as the left one: seenFrom.)
    const partyOfSeveral = Boolean(remote && isMusical && sidesOf(d).length > 2);
    const flipped = Boolean(remote && isMusical && side && side !== "left");
    let view = !remote ? seen() : isMusical ? netFight.view(between(), side, newsAge()) : between();
    if (flipped) view = partyOfSeveral ? seenFrom(view, side) : mirrored(view);
    // (The second of two at one keyboard, shopping: their army as the left one.)
    const turned = Boolean(!remote && locals && me !== PLAYER);
    if (turned) view = seenFrom(view, me);
    const shownSide = flipped || turned ? PLAYER : side || me;
    const sharing = Boolean(!remote && locals);
    const art = picturesOf(d.arena);
    const musicalBuy = isMusical && d.phase === "buy";
    const musicalStage = isMusical && (d.phase === "combat" || d.phase === "roundEnd" || d.phase === "over");

    // In Musical Duel, the old left Attack sidebar is replaced in ALL phases by
    // the full-screen photorealistic 3D battlefield + matching 3D Hangar Dock.
    syncShopVisibility(isMusical);
    if (hangarEl) hangarEl.classList.toggle("hidden", !musicalBuy);
    // A phone has no keyboard: the keys, under the player's thumbs.
    // (A Duelo Matemático's answers are pressed where they are drawn.)
    if (keysEl) keysEl.classList.toggle("hidden", !(playing && !d.musical.quiz && !d.paused && Boolean(side) && touch()));

    const scene = {
      view,
      side: shownSide,
      watching: !side,
      map: loaded(art.map),
      foreground: loaded(art.foreground),
      drawUnit,
      selectedId,
      drag: drag || settle,
      scorch,
      bursts,
      clearRight: clearRight(),
      notice: remote
        ? duelNotice(remote.net, remote.address)
        : sharing && d.phase === "buy"
          ? `${partyNames(d, null)[me]}: elige tu ejército y pulsa «¡A la batalla!»`
          : sharing && d.phase === "roundEnd" && d.lastRound
            ? `Asalto para ${partyNames(d, null)[d.lastRound.winner]}`
            : "",
      paused: Boolean(d.paused) && !(remote && (remote.net.waiting || remote.net.gone)),
    };

    if (musicalBuy) {
      approach = APPROACH;
      lastProjected = photoStage.render(ctx, view, {
        clock,
        dt: running && !d.paused ? dt : 0,
        side: scene.side,
        buyPhase: true,
        selectedId,
      });
      // (Three or four: a top of its own, a line a rival -- duelPartyDraw.js.)
      if (sidesOf(view).length > 2 || sharing) drawPartyHud(ctx, { view, side: scene.side, paused: scene.paused, shared: sharing });
      else drawBuyHud(ctx, { view, side: scene.side, paused: scene.paused });
      drawRhythmNotice(ctx, scene.notice);
      if (hangarEl) updateMusicalHangar(hangarEl, view, scene.side, picked());
      panelEl.classList.add("hidden");
    } else if (musicalStage) {
      const several = sidesOf(view).length > 2;
      for (const s of sidesOf(view)) {
        const cur = armyHealth(view, s);
        const was = healthLag[s] ?? 1;
        healthLag[s] = cur > was ? cur : Math.max(cur, was - dt * 0.42);
      }
      if (playing) {
        const pace = approachOf(view.musical.tally[scene.side].streak);
        approach += (pace - approach) * Math.min(1, dt * 4);
      } else {
        approach = APPROACH;
      }
      const shake = playing && !sharing ? shakeOf(view, scene.side) : { x: 0, y: 0, red: 0 };

      ctx.save();
      ctx.translate(shake.x * 0.55, shake.y * 0.55);
      lastProjected = photoStage.render(ctx, view, {
        clock,
        dt: running && !d.paused ? dt : 0,
        side: scene.side,
        buyPhase: false,
      });

      const rhythmView = {
        ...view,
        shots: view.shots.map((shot) => {
          const pf = lastProjected.get(shot.fromId);
          const pt = lastProjected.get(shot.toId);
          return {
            ...shot,
            from: pf ? { x: pf.muzzleX, y: pf.muzzleY } : shot.from,
            to: pt ? { x: pt.x, y: pt.y } : shot.to,
          };
        }),
      };

      for (const shot of view.shots) {
        // (On the home network a shot is another object every frame: it
        // lands once by who fired it and when.)
        if (shot.age >= 0.25 && (remote ? once.fresh(`impact:${shot.fromId}`, clock - shot.age) : !impactedShots.has(shot))) {
          impactedShots.add(shot);
          const pt = lastProjected.get(shot.toId);
          const at = pt || shot.to;
          const heavy = shot.type === "tank" || shot.type === "rocket";
          impacts.push({
            x: at.x + (Math.random() - 0.5) * 14,
            y: at.y + (Math.random() - 0.5) * 10,
            age: 0,
            life: heavy ? 0.78 : 0.48,
            size: shot.type === "rocket" ? 68 : heavy ? 54 : 30,
            heavy,
            seed: Math.random() * 6.28,
          });
        }
      }

      const rhythm = {
        view: rhythmView,
        side: scene.side,
        presses,
        loading,
        approach,
        healthLag,
        impacts,
        paused: scene.paused,
        shared: sharing,
      };

      if (!several && !sharing) drawRhythmSides(ctx, rhythm);
      if (playing && sharing) drawQuizShared(ctx, { view: rhythmView, sides: locals, presses, loading });
      else if (playing) (view.musical.quiz ? drawQuiz : drawRhythm)(ctx, rhythm);
      drawVolleys(ctx, rhythm);
      if (several) drawPartyTags(ctx, rhythm, lastProjected);
      drawDuelBursts(ctx, scene);
      ctx.restore();

      if (several || sharing) drawPartyHud(ctx, rhythm);
      else drawRhythmHud(ctx, rhythm);
      // (Two at one keyboard: nobody's banner -- the notice says whose round it was.)
      if (d.phase === "roundEnd" && !sharing) drawDuelBanner(ctx, scene);
      if (d.phase === "roundEnd" && view.musical.quiz) drawQuizStats(ctx, { ...scene, shared: sharing });
      if (playing) drawRhythmFlash(ctx, shake);
      drawRhythmNotice(ctx, scene.notice);
      panelEl.classList.add("hidden");
    } else {
      // Regular Duel (untouched)
      approach = APPROACH;
      lastProjected = null;
      drawDuelGround(ctx, scene);
      drawDuelShots(ctx, scene);
      drawDuelBursts(ctx, scene);
      drawDuelOver(ctx, scene);
      updateDuelShop(shopEl, view, side || me, { watching: !side });
      updateDuelUnitPanel(panelEl, view, side || me, drag ? null : picked());
    }
  }

  // ---------------------------------------------------------- the pointer

  function unitAt(pos) {
    let best = null;
    let bestD = Infinity;
    for (const u of army()) {
      const d = Math.hypot(u.x - pos.x, u.y - pos.y);
      if (d <= DUEL_UNITS[u.type].radius + GRAB && d < bestD) {
        best = u;
        bestD = d;
      }
    }
    return best;
  }

  // A musical duel's fight is on, and this player has keys to play in it.
  const playingKeys = () => {
    const d = duel();
    return Boolean(d && d.musical && d.phase === "combat" && !d.paused && mySide());
  };
  // On the home network a key is shown at once as the server will judge it
  // (duelNet.js), and sent with the moment it was pressed.
  function pressLane(lane) {
    if (remote) {
      const guess = netFight.press(lastNews, mySide(), lane, sinceKept());
      if (!guess || guess.idle) return; // (no question to answer: nothing happens)
      presses[lane] = { age: 0, hit: guess.hit };
      if (!guess.hit) playSound("error");
      remote.ask({ type: "duelKey", lane, at: guess.at });
      return;
    }
    const result = pressKey(state, me, lane);
    if (!result.ok) return;
    presses[lane] = { age: 0, hit: result.hit };
    if (!result.hit) playSound("error");
  }
  function releaseLane(lane) {
    let result;
    if (remote) {
      const guess = netFight.release(lastNews, mySide(), lane, sinceKept());
      if (!guess) return;
      if (guess.held !== null) remote.ask({ type: "duelKeyUp", lane, at: guess.at });
      result = { ok: true, held: guess.held };
    } else {
      result = releaseKey(state, me, lane);
    }
    if (result.ok && result.held === false) {
      presses[lane] = { age: 0, hit: false };
      playSound("error");
    }
  }

  // Two at one keyboard: a key is one of the two players' (duelQuizDraw.js's SHARED_KEYS).
  function pressShared(player, lane) {
    const side = locals[player];
    const result = pressKey(state, side, lane);
    if (!result.ok) return;
    presses[`${side}:${lane}`] = { age: 0, hit: result.hit };
    if (!result.hit) playSound("error");
  }

  function key(code, repeat = false) {
    if (locals && !remote && state && state.musical) {
      const pressed = SHARED_KEYS[code];
      if (pressed && !repeat && playingKeys()) pressShared(pressed.player, pressed.lane);
      return Boolean(pressed);
    }
    const lane = KEY_LANE[code];
    const d = duel();
    if (!lane || !d || !d.musical) return false;
    if (!repeat && playingKeys()) pressLane(lane);
    return true;
  }

  function keyUp(code) {
    const lane = KEY_LANE[code];
    if (lane && playingKeys()) releaseLane(lane);
  }

  function pointerDown(pos) {
    if (playingKeys() && locals && !remote) {
      const pressed = quizSharedLaneAt(pos);
      if (pressed) pressShared(pressed.player, pressed.lane);
      return;
    }
    if (playingKeys()) {
      const lane = duel().musical.quiz ? quizLaneAt(pos) : laneAt(pos);
      if (lane) pressLane(lane);
      fingerLane = lane;
      return;
    }
    if (!shopping()) return;
    // Musical Duel Buy Phase: click directly on any photorealistic blue vehicle in the 3D arena!
    if (duel().musical) {
      const unit = photoStage.pickUnit(pos, lastProjected, army());
      selectedId = unit ? unit.id : null;
      press = null;
      drag = null;
      return;
    }
    const unit = unitAt(pos);
    selectedId = unit ? unit.id : null;
    press = unit ? { id: unit.id, x: pos.x, y: pos.y, offX: unit.x - pos.x, offY: unit.y - pos.y, moved: false } : null;
    drag = null;
  }

  function pointerMove(pos) {
    if (!press || !shopping()) return;
    if (!press.moved && Math.hypot(pos.x - press.x, pos.y - press.y) < DRAG_AFTER) return;
    press.moved = true;
    const unit = army().find((u) => u.id === press.id);
    if (!unit) return;
    const x = pos.x + press.offX;
    const y = pos.y + press.offY;
    drag = { id: unit.id, x, y, ok: canPlace(duel(), mySide(), x, y, DUEL_UNITS[unit.type].radius, unit.id) };
  }

  function pointerUp() {
    if (fingerLane) {
      if (playingKeys()) releaseLane(fingerLane);
      fingerLane = null;
      return;
    }
    if (press && drag && shopping()) {
      const { id, x, y, ok } = drag;
      if (remote && !ok) {
        refuse("blocked");
      } else {
        if (remote) settle = { id, x, y, ok: true, until: clock + SETTLE };
        act(() => moveUnit(state, me, id, x, y), { type: "duelMove", id, x, y });
      }
    }
    press = null;
    drag = null;
  }

  function leave() {
    if (music) music.stop();
    photoStage.reset();
    lastProjected = null;
    shopHiddenForMusical = false;
    netFight.reset();
    if (hangarEl) hangarEl.classList.add("hidden");
    if (keysEl) keysEl.classList.add("hidden");
    hideDuelResult(resultEl);
    panelEl.classList.add("hidden");
    selectedId = null;
    press = null;
    drag = null;
    settle = null;
  }

  function renderLobby(el, startDuel, { versus = false } = {}) {
    const now = loadProfile(storage);
    const again = () => renderLobby(el, startDuel, { versus });
    renderDuelLobby(
      el,
      now,
      {
        onStart: (arenaId) => startDuel(arenaId, versus ? {} : { rivals: leagueRivals }),
        onRivals(n) {
          leagueRivals = n;
          again();
        },
        onAssign(type, skill) {
          const result = assignPoint(now, type, skill);
          if (!result.ok) return;
          saveProfile(result.profile, storage);
          again();
        },
        onReset() {
          saveProfile({ ...now, points: {} }, storage);
          again();
        },
      },
      { versus, rivals: leagueRivals },
    );
  }

  function hush() {
    if (music) music.stop();
  }

  return { start, mount, frame, ready, key, keyUp, pointerDown, pointerMove, pointerUp, leave, hush, renderLobby };
}
