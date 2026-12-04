import assert from "node:assert/strict";
import {
  DEFAULT_PREFS,
  SCENE_LIST,
  normalizePrefs,
  countEnabledTabs,
  canToggleTab,
  readPrefsFromSettingsText,
  mergeSettingsText,
} from "./prefs.js";
import { SETTINGS_STR } from "./i18n.js";
import { SCENES } from "../usagi-chrome/scenes.js";
import { DEFAULT_PREFS as HOOK_DEFAULT_PREFS } from "../usagi-hooks/logic.js";

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

function collectStrings(obj, out = []) {
  if (typeof obj === "string") out.push(obj);
  else if (typeof obj === "function") out.push(String(obj(2)));
  else if (Array.isArray(obj)) obj.forEach((x) => collectStrings(x, out));
  else if (obj && typeof obj === "object") Object.values(obj).forEach((v) => collectStrings(v, out));
  return out;
}

test("normalizePrefs falls back to defaults (lang='en') and validates scene and lang", () => {
  assert.deepEqual(normalizePrefs(null), DEFAULT_PREFS);
  assert.equal(DEFAULT_PREFS.lang, "en");
  assert.deepEqual(
    normalizePrefs({ lang: "zh-CN", historyMenu: false, hookEffects: "no", hooksTab: false, claudeTab: false, hookStageCutin: false, scene: "rou-ramen" }),
    {
      ...DEFAULT_PREFS,
      lang: "zh-CN",
      historyMenu: false,
      hooksTab: false,
      claudeTab: false,
      hookStageCutin: false,
      scene: "rou-ramen",
    },
  );
  assert.equal(normalizePrefs({ scene: "nonexistent-scene", lang: "ja" }).scene, null);
  assert.equal(normalizePrefs({ scene: "nonexistent-scene", lang: "ja" }).lang, "en");
});

test("canToggleTab keeps at least one history tab enabled", () => {
  const onlyHooks = normalizePrefs({ herdrTab: false, claudeTab: false, codexTab: false, hooksTab: true });
  assert.equal(countEnabledTabs(onlyHooks), 1);
  assert.equal(canToggleTab(onlyHooks, "hooksTab"), false);
  assert.equal(canToggleTab(onlyHooks, "herdrTab"), true);
  assert.equal(canToggleTab(onlyHooks, "historyMenu"), true);
});

test("readPrefsFromSettingsText handles missing, empty, invalid, and populated settings.json", () => {
  assert.deepEqual(readPrefsFromSettingsText(null), DEFAULT_PREFS);
  assert.deepEqual(readPrefsFromSettingsText(""), DEFAULT_PREFS);
  assert.deepEqual(readPrefsFromSettingsText("{broken"), DEFAULT_PREFS);
  assert.deepEqual(
    readPrefsFromSettingsText(JSON.stringify({ zoom: 1, usagi: { lang: "zh-CN", historyMenu: false, hookEffects: false, scene: "sakura-mist" } })),
    { ...DEFAULT_PREFS, lang: "zh-CN", historyMenu: false, hookEffects: false, scene: "sakura-mist" },
  );
});

test("mergeSettingsText preserves all existing Herdr keys and refuses malformed JSON", () => {
  const existing = JSON.stringify({ zoom: 1, font: "Andale Mono", sounds: { enabled: true } }, null, 2);
  const out = mergeSettingsText(existing, { ...DEFAULT_PREFS, lang: "zh-CN", historyMenu: false, hooksTab: false, scene: "obsidian-gold" });
  const parsed = JSON.parse(out);
  assert.equal(parsed.zoom, 1);
  assert.equal(parsed.font, "Andale Mono");
  assert.deepEqual(parsed.sounds, { enabled: true });
  assert.equal(parsed.usagi.lang, "zh-CN");
  assert.equal(parsed.usagi.historyMenu, false);
  assert.equal(parsed.usagi.hooksTab, false);
  assert.equal(parsed.usagi.scene, "obsidian-gold");
  assert.ok(out.endsWith("\n"));

  const fresh = JSON.parse(mergeSettingsText("", { hookEffects: false }));
  assert.deepEqual(fresh, { usagi: { ...DEFAULT_PREFS, hookEffects: false } });

  assert.throws(() => mergeSettingsText("{not valid json", DEFAULT_PREFS));
  assert.throws(() => mergeSettingsText("[]", DEFAULT_PREFS));
});

test("SCENE_LIST and DEFAULT_PREFS match usagi-chrome and usagi-hooks, and English dictionary has zero stray CJK", () => {
  assert.deepEqual(SCENE_LIST.map((s) => s.id), SCENES.map((s) => s.id));
  assert.deepEqual(DEFAULT_PREFS, HOOK_DEFAULT_PREFS);
  const enStrings = collectStrings(SETTINGS_STR.en);
  assert.ok(enStrings.length > 50);
  for (const s of enStrings) {
    assert.doesNotMatch(s, /[\u4e00-\u9fff]/, `stray CJK in English settings string: ${s}`);
  }
  const zhStrings = collectStrings(SETTINGS_STR["zh-CN"]);
  assert.equal(zhStrings.length, enStrings.length);
});

console.log(`all passed (${ok})`);
