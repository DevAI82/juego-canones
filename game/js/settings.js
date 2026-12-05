// Sound settings, per user request: music and sound effects switched on
// and off separately (the 🔊 button still mutes everything at once). And
// the attack mode's controls (inputMode.js): «auto» by the device, or
// forced to the phone's automatic army or the PC's mouse. And which hand
// has a musical duel's numbers (duelRhythmDraw.js's layKeys): on the left
// with the arrows on the right, as a keyboard has them, or the other way.
// Remembered in this browser -- each device keeps its own.
import { browserStorage } from "./util.js";
import { CONTROL_SETTINGS } from "./inputMode.js";

const KEY = "td_settings";

export const DUEL_KEYS = ["numbers-left", "arrows-left"];
const duelKeysOf = (saved) => (DUEL_KEYS.includes(saved.duelKeys) ? saved.duelKeys : DUEL_KEYS[0]);

export function loadSettings(storage = browserStorage()) {
  try {
    const saved = JSON.parse((storage && storage.getItem(KEY)) || "{}");
    const controls = CONTROL_SETTINGS.includes(saved.controls) ? saved.controls : "auto";
    return { music: saved.music !== false, effects: saved.effects !== false, controls, duelKeys: duelKeysOf(saved) };
  } catch {
    return { music: true, effects: true, controls: "auto", duelKeys: DUEL_KEYS[0] };
  }
}

export function saveSettings(settings, storage = browserStorage()) {
  if (!storage) return false;
  try {
    const controls = CONTROL_SETTINGS.includes(settings.controls) ? settings.controls : "auto";
    storage.setItem(KEY, JSON.stringify({ music: Boolean(settings.music), effects: Boolean(settings.effects), controls, duelKeys: duelKeysOf(settings) }));
    return true;
  } catch {
    return false;
  }
}
