import assert from "node:assert/strict";
import {
  DEFAULT_PREFS,
  SCENE_LIST,
  LEGACY_SCENES,
  BG_BLUR_RANGE,
  GROUPS,
  ROSTER_META,
  normalizePrefs,
  normalizeProtagonist,
  normalizeBgBlur,
  blurFromRatio,
  promoteProtagonist,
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

test("normalizePrefs falls back to defaults (lang='en', protagonist='chiikawa') and validates scene, lang, and protagonist", () => {
  assert.deepEqual(normalizePrefs(null), DEFAULT_PREFS);
  assert.equal(DEFAULT_PREFS.lang, "en");
  assert.equal(DEFAULT_PREFS.protagonist, "chiikawa");
  assert.equal(normalizeProtagonist("usagi"), "usagi");
  assert.equal(normalizeProtagonist("yoroi"), "yoroi-pochette");
  assert.equal(normalizeProtagonist("invalid-char"), "chiikawa");
  assert.deepEqual(
    normalizePrefs({ lang: "zh-CN", protagonist: "hachiware", historyMenu: false, hookEffects: "no", hooksTab: false, claudeTab: false, hookStageCutin: false, scene: "rou-ramen" }),
    {
      ...DEFAULT_PREFS,
      lang: "zh-CN",
      protagonist: "hachiware",
      historyMenu: false,
      hooksTab: false,
      claudeTab: false,
      hookStageCutin: false,
      scene: "rou-ramen",
    },
  );
  assert.equal(normalizePrefs({ scene: "nonexistent-scene", lang: "ja", protagonist: "usagi-devil" }).scene, null);
  assert.equal(normalizePrefs({ scene: "nonexistent-scene", lang: "ja", protagonist: "usagi-devil" }).lang, "en");
  assert.equal(normalizePrefs({ scene: "nonexistent-scene", lang: "ja", protagonist: "usagi-devil" }).protagonist, "chiikawa");
  assert.deepEqual(BG_BLUR_RANGE, { min: 0, max: 100, step: 5 });
  assert.equal(DEFAULT_PREFS.bgBlur, 0);
  assert.equal(normalizeBgBlur(45), 45);
  assert.equal(normalizeBgBlur(150), 100);
  assert.equal(normalizeBgBlur(-5), 0);
  assert.equal(normalizeBgBlur("soft"), 35);
  assert.equal(normalizeBgBlur("STRONG"), 80);
  assert.equal(normalizeBgBlur("bogus"), 0);
  assert.equal(normalizePrefs({ bgBlur: 65 }).bgBlur, 65);
  assert.equal(normalizePrefs({ bgBlur: "invalid" }).bgBlur, 0);
  assert.equal(blurFromRatio(-0.2), 0);
  assert.equal(blurFromRatio(0), 0);
  assert.equal(blurFromRatio(0.34), 35);
  assert.equal(blurFromRatio(0.5), 50);
  assert.equal(blurFromRatio(1.4), 100);
});

test("promoteProtagonist swaps protagonist cleanly into focused slot without duplicating or shuffling others", () => {
  const before = { "tab:1": "usagi", "tab:2": "chiikawa", "tab:3": "hachiware" };
  assert.deepEqual(promoteProtagonist(before, "hachiware", "tab:1"), {
    "tab:1": "hachiware",
    "tab:2": "chiikawa",
    "tab:3": "usagi",
  });
  assert.deepEqual(promoteProtagonist(before, "ode", "tab:2"), {
    "tab:1": "usagi",
    "tab:2": "ode",
    "tab:3": "hachiware",
  });
  assert.deepEqual(promoteProtagonist({}, "chiikawa", "tab:1"), {});
});

test("canToggleTab keeps at least one history tab enabled", () => {
  const onlyHooks = normalizePrefs({ herdrTab: false, claudeTab: false, codexTab: false, hooksTab: true });
  assert.equal(countEnabledTabs(onlyHooks), 1);
  assert.equal(canToggleTab(onlyHooks, "hooksTab"), false);
  assert.equal(canToggleTab(onlyHooks, "herdrTab"), true);
  assert.equal(canToggleTab(onlyHooks, "historyMenu"), true);
});

test("readPrefsFromSettingsText handles missing, empty, invalid, legacy-scene migration, and populated settings.json", () => {
  assert.deepEqual(readPrefsFromSettingsText(null), DEFAULT_PREFS);
  assert.deepEqual(readPrefsFromSettingsText(""), DEFAULT_PREFS);
  assert.deepEqual(readPrefsFromSettingsText("{broken"), DEFAULT_PREFS);
  // Legacy retired scene IDs seamlessly migrate to the redesigned Chiikawa scenes
  assert.deepEqual(
    readPrefsFromSettingsText(JSON.stringify({ zoom: 1, usagi: { lang: "zh-CN", historyMenu: false, hookEffects: false, scene: "sakura-mist" } })),
    { ...DEFAULT_PREFS, lang: "zh-CN", historyMenu: false, hookEffects: false, scene: "siren-cove" },
  );
  for (const [oldId, newId] of Object.entries(LEGACY_SCENES)) {
    assert.equal(normalizePrefs({ scene: oldId }).scene, newId);
  }
  assert.equal(normalizePrefs({ scene: "hachiware-cave" }).scene, "hachiware-cave");
});

test("mergeSettingsText preserves all existing Herdr keys and refuses malformed JSON", () => {
  const existing = JSON.stringify({ zoom: 1, font: "Andale Mono", sounds: { enabled: true } }, null, 2);
  const out = mergeSettingsText(existing, { ...DEFAULT_PREFS, lang: "zh-CN", historyMenu: false, hooksTab: false, scene: "yoroi-bureau", bgBlur: 75 });
  const parsed = JSON.parse(out);
  assert.equal(parsed.zoom, 1);
  assert.equal(parsed.font, "Andale Mono");
  assert.deepEqual(parsed.sounds, { enabled: true });
  assert.equal(parsed.usagi.lang, "zh-CN");
  assert.equal(parsed.usagi.historyMenu, false);
  assert.equal(parsed.usagi.hooksTab, false);
  assert.equal(parsed.usagi.scene, "yoroi-bureau");
  assert.equal(parsed.usagi.bgBlur, 75);
  assert.ok(out.endsWith("\n"));

  const fresh = JSON.parse(mergeSettingsText("", { hookEffects: false }));
  assert.deepEqual(fresh, { usagi: { ...DEFAULT_PREFS, hookEffects: false } });

  assert.throws(() => mergeSettingsText("{not valid json", DEFAULT_PREFS));
  assert.throws(() => mergeSettingsText("[]", DEFAULT_PREFS));
});

test("SCENE_LIST, GROUPS, ROSTER_META, and DEFAULT_PREFS match manifest, and English dictionary has zero stray CJK", () => {
  assert.deepEqual(SCENE_LIST.map((s) => s.id), SCENES.map((s) => s.id));
  assert.deepEqual(DEFAULT_PREFS, HOOK_DEFAULT_PREFS);
  assert.equal(GROUPS.length, 4);
  assert.equal(ROSTER_META.length, 18);
  const groupIds = new Set(GROUPS.map((g) => g.id));
  for (const ch of ROSTER_META) {
    assert.ok(groupIds.has(ch.group), `unknown org group ${ch.group} for ${ch.id}`);
  }
  const enStrings = collectStrings(SETTINGS_STR.en);
  assert.ok(enStrings.length > 55);
  for (const s of enStrings) {
    assert.doesNotMatch(s, /[\u4e00-\u9fff]/, `stray CJK in English settings string: ${s}`);
  }
  const zhStrings = collectStrings(SETTINGS_STR["zh-CN"]);
  assert.equal(zhStrings.length, enStrings.length);
});

console.log(`all passed (${ok})`);
