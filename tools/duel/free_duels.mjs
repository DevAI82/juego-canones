// The duel itself among up to four, everybody against everybody (the
// user's, 2026-11-29): duels among computers alone, played to their end
// without a screen, to see who wins by level and by place, and how long a
// fight lasts. The levels' kits (duelParty.js's DUEL_LEVELS) and the rules
// that keep any corner from being the odd one out (duel.js's
// rivalsInOrder, duelAI.js's arrange) were set with it.
//
//   node tools/duel/free_duels.mjs [game folder] [duels a line-up] [line-ups, by name, with commas]
//
// A warning about its numbers: the computer at the middle and hard levels
// throws few dice or none, so many of a line-up's duels are the same duel
// again -- 300 of them are far fewer than 300 samples, and a place's share
// among equals moves a lot from one set of seeds to another (SALT and MULT
// in the environment change them). The easy level's are the fairer sample.
import path from "node:path";
import { pathToFileURL } from "node:url";

const game = path.resolve(process.argv[2] || "game");
const N = Number(process.argv[3]) || 60;
const only = process.argv[4];
const load = (file) => import(pathToFileURL(path.join(game, "js", file)).href);
const { STEP, COMBAT_TIME, stepDuel } = await load("duel.js");
const { createPartyDuel, cpusShop, cpusOf } = await load("duelParty.js");

const cpu = (level) => ({ kind: "cpu", level });
const parties = {
  "easy v medium": [cpu("easy"), cpu("medium")],
  "medium v hard": [cpu("medium"), cpu("hard")],
  "easy v hard": [cpu("easy"), cpu("hard")],
  "easy medium hard": [cpu("easy"), cpu("medium"), cpu("hard")],
  "hard medium easy": [cpu("hard"), cpu("medium"), cpu("easy")],
  "easy easy hard hard": [cpu("easy"), cpu("easy"), cpu("hard"), cpu("hard")],
  "hard easy easy hard": [cpu("hard"), cpu("easy"), cpu("easy"), cpu("hard")],
  "3 easy": [cpu("easy"), cpu("easy"), cpu("easy")],
  "3 medium": [cpu("medium"), cpu("medium"), cpu("medium")],
  "4 easy": [cpu("easy"), cpu("easy"), cpu("easy"), cpu("easy")],
  "4 medium": [cpu("medium"), cpu("medium"), cpu("medium"), cpu("medium")],
  "4 hard": [cpu("hard"), cpu("hard"), cpu("hard"), cpu("hard")],
};
const salt = Number(process.env.SALT || 0);
const mult = Number(process.env.MULT || 7919);

for (const [name, players] of Object.entries(parties)) {
  if (only && !only.split(",").includes(name)) continue;
  const byLevel = {};
  const bySide = {};
  let fights = 0;
  let notWipes = 0;
  let seconds = 0;
  let rounds = 0;
  for (let n = 1; n <= N; n++) {
    const s = createPartyDuel({ arena: 1 + (n % 5), seed: Math.imul(n + salt, mult) | 0, players });
    for (let guard = 0; guard < 2e6 && s.phase !== "over"; guard++) {
      if (s.phase === "buy") cpusShop(s);
      const was = s.phase;
      const clock = s.clock;
      stepDuel(s, STEP);
      if (was === "combat" && s.phase !== "combat") {
        fights++;
        seconds += COMBAT_TIME - clock;
        if (s.lastRound.reason !== "wipe") notWipes++;
      }
    }
    rounds += s.round;
    const level = cpusOf(s)[s.winner];
    byLevel[level] = (byLevel[level] || 0) + 1;
    bySide[s.winner] = (bySide[s.winner] || 0) + 1;
  }
  console.log(
    `${name.padEnd(22)} wins by level ${JSON.stringify(byLevel)} · by side ${JSON.stringify(bySide)} · rounds a duel ${(rounds / N).toFixed(1)} · a fight ${(seconds / fights).toFixed(0)} s · not ended by a wipe ${((100 * notWipes) / fights).toFixed(0)}%`,
  );
}
