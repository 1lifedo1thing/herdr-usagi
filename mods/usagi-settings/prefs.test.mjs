import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_PREFS,
  THEME_VERSION,
  THEME_REPO,
  SCENE_LIST,
  LEGACY_SCENES,
  BG_BLUR_RANGE,
  QUOTA_PROVIDER_KEYS,
  HISTORY_TAB_KEYS,
  GROUPS,
  ROSTER_META,
  normalizePrefs,
  normalizeProtagonist,
  normalizeBgBlur,
  normalizeQuotaDisplayMode,
  normalizeQuotaProviders,
  blurFromRatio,
  promoteProtagonist,
  countEnabledTabs,
  canToggleTab,
  hasBottomPanel,
  readPrefsFromSettingsText,
  mergeSettingsText,
  compareSemver,
  hasThemeUpdate,
  joinAppPath,
  isTimeoutFailure,
  formatTapPath,
  updaterExecCandidates,
} from "./prefs.js";
import { SETTINGS_STR } from "./i18n.js";
import { SCENES } from "../usagi-chrome/scenes.js";
import { DEFAULT_PREFS as HOOK_DEFAULT_PREFS } from "../usagi-hooks/logic.js";

let ok = 0;
async function test(name, fn) {
  await fn();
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

await test("normalizePrefs falls back to defaults (lang='en', protagonist='chiikawa') and validates scene, lang, and protagonist", () => {
  assert.deepEqual(normalizePrefs(null), DEFAULT_PREFS);
  assert.equal(DEFAULT_PREFS.lang, "en");
  assert.equal(DEFAULT_PREFS.protagonist, "chiikawa");
  assert.equal(DEFAULT_PREFS.quotaPanel, true);
  assert.equal(DEFAULT_PREFS.hermesLogPreviews, true);
  assert.equal(readPrefsFromSettingsText('{"usagi":{"hermesLogPreviews":false}}').hermesLogPreviews, false);
  const previousHermesPrefs = readPrefsFromSettingsText('{"usagi":{"hermesLog":false,"hermesTab":false}}');
  assert.ok(!Object.hasOwn(previousHermesPrefs, "hermesLog"));
  assert.equal(previousHermesPrefs.hermesTab, false);
  assert.equal(DEFAULT_PREFS.quotaDisplayMode, "remaining");
  assert.equal(normalizeQuotaDisplayMode("used"), "used");
  assert.equal(normalizeQuotaDisplayMode("REMAINING"), "remaining");
  assert.equal(normalizeQuotaDisplayMode("bogus"), "remaining");
  assert.equal(normalizePrefs({ quotaDisplayMode: "used" }).quotaDisplayMode, "used");
  assert.equal(normalizePrefs({ quotaDisplayMode: "invalid" }).quotaDisplayMode, "remaining");
  assert.equal(DEFAULT_PREFS.historyMenu, false);
  assert.equal(DEFAULT_PREFS.normalFont, false);
  assert.equal(DEFAULT_PREFS.antigravityTab, true);
  assert.equal(DEFAULT_PREFS.piTab, true);
  assert.equal(DEFAULT_PREFS.opencodeTab, true);
  assert.equal(DEFAULT_PREFS.geminiTab, true);
  assert.equal(DEFAULT_PREFS.kimiTab, true);
  assert.equal(DEFAULT_PREFS.copilotTab, true);
  assert.equal(QUOTA_PROVIDER_KEYS.length, 8);
  assert.equal(HISTORY_TAB_KEYS.length, 10);
  assert.ok(HISTORY_TAB_KEYS.includes("hermesTab"));
  assert.equal(readPrefsFromSettingsText('{"usagi":{"hermesTab":false}}').hermesTab, false);
  assert.deepEqual(normalizeQuotaProviders({ claude: false, bogus: false }), {
    ...DEFAULT_PREFS.quotaProviders,
    claude: false,
  });
  assert.equal(normalizePrefs({ normalFont: true }).normalFont, true);
  assert.equal(normalizePrefs({ normalFont: "yes" }).normalFont, false);
  assert.equal(hasBottomPanel(DEFAULT_PREFS), true);
  assert.equal(hasBottomPanel({ quotaPanel: false, historyMenu: false, hooksTab: false }), false);
  assert.equal(hasBottomPanel({ quotaPanel: false, historyMenu: true, hooksTab: false }), true);
  assert.equal(normalizeProtagonist("usagi"), "usagi");
  assert.equal(normalizeProtagonist("yoroi"), "yoroi-pochette");
  assert.equal(normalizeProtagonist("invalid-char"), "chiikawa");
  assert.deepEqual(
    normalizePrefs({ lang: "zh-CN", protagonist: "hachiware", historyMenu: false, hookEffects: "no", hooksTab: false, claudeTab: false, hookStageCutin: false, scene: "autumn-camp" }),
    {
      ...DEFAULT_PREFS,
      lang: "zh-CN",
      protagonist: "hachiware",
      historyMenu: false,
      hooksTab: false,
      claudeTab: false,
      hookStageCutin: false,
      scene: "autumn-camp",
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

await test("promoteProtagonist swaps protagonist cleanly into focused slot without duplicating or shuffling others", () => {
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

await test("canToggleTab keeps at least one history source enabled", () => {
  const onlyPi = normalizePrefs({
    herdrTab: false,
    claudeTab: false,
    codexTab: false,
    antigravityTab: false,
    hermesTab: false,
    piTab: true,
    opencodeTab: false,
    geminiTab: false,
    kimiTab: false,
    copilotTab: false,
  });
  assert.equal(countEnabledTabs(onlyPi), 1);
  assert.equal(canToggleTab(onlyPi, "piTab"), false);
  assert.equal(canToggleTab(onlyPi, "herdrTab"), true);
  assert.equal(canToggleTab(onlyPi, "historyMenu"), true);
  assert.equal(canToggleTab(onlyPi, "quotaPanel"), true);
});

await test("readPrefsFromSettingsText handles missing, empty, invalid, legacy-scene migration, and populated settings.json", () => {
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

await test("mergeSettingsText preserves all existing Herdr keys and refuses malformed JSON", () => {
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

await test("SCENE_LIST, GROUPS, ROSTER_META, and DEFAULT_PREFS match manifest, and English dictionary has zero stray CJK", () => {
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
  const manifest = JSON.parse(readFileSync(new URL("../../tools/chiikawa-manifest.json", import.meta.url), "utf8"));
  assert.equal(THEME_VERSION, manifest.themeVersion);
  assert.equal(THEME_REPO, "cainevoss/herdr-usagi");
  assert.equal(compareSemver("1.2.0", "1.1.0"), 1);
  assert.equal(compareSemver("v1.2.0", "1.2.0"), 0);
  assert.equal(compareSemver("1.2.0", "1.10.0"), -1);
  assert.equal(hasThemeUpdate({ latestVersion: "1.3.0", hasUpdate: true }, "1.2.0"), true);
  assert.equal(hasThemeUpdate({ latestVersion: "1.2.0", hasUpdate: true }, "1.2.0"), false);
  assert.equal(hasThemeUpdate(null, "1.2.0"), false);
});

await test("updaterExecCandidates handles Linux, macOS, native Windows (py -3 fallback), and Windows WSL", () => {
  const wsl = updaterExecCandidates("C:\\Users\\alice\\.config\\herdr-app\\", "--apply", "1.2.1", 90000, true, "windows");
  assert.deepEqual(wsl, [{
    cmd: "python3",
    args: ["-X", "utf8", "./mods/usagi-settings/updater.py", "--apply", "--app-home", ".", "--current-version", "1.2.1"],
    opts: { cwd: "C:\\Users\\alice\\.config\\herdr-app", timeout: 90000 },
  }]);
  const win = updaterExecCandidates("C:\\Users\\alice\\.config\\herdr-app\\", "--check", "1.2.1", 15000, false, "windows");
  assert.deepEqual(win.map((c) => c.cmd), ["python", "py", "python3"]);
  assert.deepEqual(win[0].args, ["-X", "utf8", "C:\\Users\\alice\\.config\\herdr-app/mods/usagi-settings/updater.py", "--check", "--app-home", "C:\\Users\\alice\\.config\\herdr-app", "--current-version", "1.2.1"]);
  assert.deepEqual(win[1].args.slice(0, 3), ["-3", "-X", "utf8"]);
  const linux = updaterExecCandidates("/home/alice/.config/herdr-app/", "--check", "1.2.1", 15000, false, "linux");
  assert.equal(linux.length, 1);
  assert.equal(linux[0].cmd, "python3");
  assert.equal(linux[0].args[2], "/home/alice/.config/herdr-app/mods/usagi-settings/updater.py");
  assert.equal(joinAppPath("/", "settings.json"), "/settings.json");
  assert.equal(isTimeoutFailure(new Error("timeout exceeded"), 50, 90000), true);
  assert.equal(isTimeoutFailure(null, 89500, 90000), true);
  assert.equal(isTimeoutFailure(new Error("spawn python ENOENT"), 15, 90000), false);
  assert.equal(formatTapPath("C:\\Users\\alice\\.config\\herdr-app\\", true), "/mnt/c/Users/alice/.config/herdr-app/mods/usagi-hooks/hook-tap.py");
  assert.equal(formatTapPath("C:\\", true), "/mnt/c/mods/usagi-hooks/hook-tap.py");
  assert.equal(formatTapPath("C:\\Users\\alice\\.config\\herdr-app\\", false), "C:/Users/alice/.config/herdr-app/mods/usagi-hooks/hook-tap.py");
});

await test("usagi-settings runUpdater exec loop handles Windows py -3 fallback, valid-JSON stop, timeout short-circuit, and WSL", async () => {
  const src = readFileSync(new URL("./main.js", import.meta.url), "utf8")
    .replace(/^import[\s\S]*?from\s+["'][^"']+["'];\r?\n/gm, "")
    .replace("export default class UsagiSettings", "class UsagiSettings");
  const loadRunUpdater = new Function(
    "View", "exec", "settings", "appHome", "home", "window",
    "THEME_VERSION", "joinAppPath", "isTimeoutFailure", "formatTapPath", "updaterExecCandidates",
    `${src}\nreturn runUpdater;`,
  );

  const mkRunner = ({ plat = "windows", wsl = false, homeDir = "C:\\Users\\alice\\.config\\herdr-app\\", execImpl }) => {
    const calls = [];
    const runUpdater = loadRunUpdater(
      class {},
      async (cmd, args, opts) => { calls.push({ cmd, args, opts }); return execImpl(cmd, args, opts); },
      () => (wsl ? { wsl: "Ubuntu" } : {}),
      () => homeDir,
      () => (wsl ? "/home/alice" : "C:\\Users\\alice"),
      () => ({ platform: plat }),
      THEME_VERSION, joinAppPath, isTimeoutFailure, formatTapPath, updaterExecCandidates,
    );
    return { runUpdater, calls };
  };

  // 1. Native Windows: python fails with ENOENT -> falls back to py -3 and returns valid JSON
  {
    const { runUpdater, calls } = mkRunner({
      execImpl: async (cmd) => {
        if (cmd === "python") throw new Error("ENOENT: python not found");
        return { code: 0, stdout: '{"ok":true,"installedVersion":"1.2.2"}\n', stderr: "" };
      },
    });
    const res = await runUpdater("--apply", 90000);
    assert.equal(JSON.parse(res.stdout).installedVersion, "1.2.2");
    assert.deepEqual(calls.map((c) => c.cmd), ["python", "py"]);
  }

  // 2. Native Windows: python returns valid JSON {ok:false} -> returns immediately (no retry)
  {
    const { runUpdater, calls } = mkRunner({
      execImpl: async () => ({ code: 0, stdout: '{"ok":false,"error":"offline"}\n', stderr: "" }),
    });
    const res = await runUpdater("--check", 15000);
    assert.equal(JSON.parse(res.stdout).error, "offline");
    assert.deepEqual(calls.map((c) => c.cmd), ["python"]);
  }

  // 3. Native Windows: python times out -> short-circuits immediately; or python 9009 + py timeout throws timeout (not stale 9009)
  {
    const { runUpdater, calls } = mkRunner({
      execImpl: async () => { throw new Error("process timed out after 90000ms"); },
    });
    await assert.rejects(() => runUpdater("--apply", 90000), /timed out/i);
    assert.deepEqual(calls.map((c) => c.cmd), ["python"]);
  }
  {
    const { runUpdater, calls } = mkRunner({
      execImpl: async (cmd) => {
        if (cmd === "python") return { code: 9009, stdout: "", stderr: "Python was not found" };
        throw new Error("py -3 timed out after 90000ms");
      },
    });
    await assert.rejects(() => runUpdater("--apply", 90000), /timed out/i);
    assert.deepEqual(calls.map((c) => c.cmd), ["python", "py"]);
  }

  // 4. Windows WSL: runs python3 with relative ./mods/usagi-settings/updater.py and cwd: appHome()
  {
    const { runUpdater, calls } = mkRunner({
      wsl: true,
      execImpl: async () => ({ code: 0, stdout: '{"ok":true}\n', stderr: "" }),
    });
    const res = await runUpdater("--apply", 90000);
    assert.equal(JSON.parse(res.stdout).ok, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cmd, "python3");
    assert.equal(calls[0].args[2], "./mods/usagi-settings/updater.py");
    assert.equal(calls[0].args[5], ".");
    assert.equal(calls[0].opts.cwd, "C:\\Users\\alice\\.config\\herdr-app");
  }
});

console.log(`all passed (${ok})`);
