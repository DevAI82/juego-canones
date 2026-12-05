// The order the game's background music goes in (the user's, 2026-12-05:
// the musical duel's songs too, "so that it isn't always the same tune"):
// every song once, shuffled, then all of them again in another order --
// and never the same one twice running. No sound here: audio.js plays
// them.

// The next song to play: { track, bag } -- `bag`, what is left of the
// round, to be handed back next time. `tracks`: all the songs; `last`: the
// one that has just played; `random`: numbers from 0 to 1.
export function drawTrack(bag, tracks, last = null, random = Math.random) {
  let rest = (Array.isArray(bag) ? bag : []).filter((track) => tracks.includes(track));
  if (rest.length === 0) {
    rest = [...tracks];
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    // (A new round doesn't open with the song the last one closed with.)
    if (rest.length > 1 && rest[0] === last) rest.push(rest.shift());
  }
  if (rest.length === 0) return { track: null, bag: [] };
  return { track: rest[0], bag: rest.slice(1) };
}
