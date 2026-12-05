import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSettings, saveSettings } from "./settings.js";

function fakeStorage() {
  const items = new Map();
  return { getItem: (k) => (items.has(k) ? items.get(k) : null), setItem: (k, v) => items.set(k, String(v)), removeItem: (k) => items.delete(k) };
}

test("music and effects are on until switched off, and stay as they were left", () => {
  const storage = fakeStorage();
  assert.deepEqual(loadSettings(storage), { music: true, effects: true, controls: "auto", duelKeys: "numbers-left" });
  assert.equal(saveSettings({ music: false, effects: true }, storage), true);
  assert.deepEqual(loadSettings(storage), { music: false, effects: true, controls: "auto", duelKeys: "numbers-left" });
});

test("damaged or unavailable settings fall back to everything on", () => {
  const storage = fakeStorage();
  storage.setItem("td_settings", "{oops");
  assert.deepEqual(loadSettings(storage), { music: true, effects: true, controls: "auto", duelKeys: "numbers-left" });
  storage.setItem("td_settings", "null");
  assert.deepEqual(loadSettings(storage), { music: true, effects: true, controls: "auto", duelKeys: "numbers-left" });
  assert.deepEqual(loadSettings(null), { music: true, effects: true, controls: "auto", duelKeys: "numbers-left" });
  assert.equal(saveSettings({ music: false, effects: false }, null), false);
});

test("the controls are «auto» until chosen, and only the known choices stick", () => {
  const storage = fakeStorage();
  saveSettings({ music: true, effects: true, controls: "mouse" }, storage);
  assert.equal(loadSettings(storage).controls, "mouse");
  saveSettings({ music: true, effects: true, controls: "joystick" }, storage);
  assert.equal(loadSettings(storage).controls, "auto");
});

test("a musical duel's numbers are on the left until the arrows are chosen there", () => {
  const storage = fakeStorage();
  assert.equal(loadSettings(storage).duelKeys, "numbers-left");
  saveSettings({ music: true, effects: true, duelKeys: "arrows-left" }, storage);
  assert.equal(loadSettings(storage).duelKeys, "arrows-left");
  assert.equal(loadSettings(storage).controls, "auto");
  saveSettings({ music: true, effects: true, duelKeys: "upside-down" }, storage);
  assert.equal(loadSettings(storage).duelKeys, "numbers-left");
});
