import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { THEME_VERSION, SCENES, LEGACY_SCENES, BG_BLUR_RANGE } from "./scenes.js";
import { BLUR_RANGE, SCENE_RE, UI_FONT_RE, TIMEOUT, raceTimeout, isApplyLocked, retiredSceneIds, normalizeAppHome, joinAppPath, isTimeoutFailure, blurExecCandidates, updaterExecCandidates, uiFontValue, normalizeBlur, crispScenePath, scenePath, paintLayout } from "./bg.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PY = process.platform === "win32" ? "python" : "python3";

let ok = 0;
async function test(name, fn) {
  await fn();
  console.log(`ok   ${name}`);
  ok++;
}

await test("normalizeBlur validates 0..100 numeric blur, clamps out-of-range, and migrates legacy string values", () => {
  assert.deepEqual(BLUR_RANGE, BG_BLUR_RANGE);
  assert.deepEqual(BLUR_RANGE, { min: 0, max: 100, step: 5 });
  assert.equal(normalizeBlur(0), 0);
  assert.equal(normalizeBlur(35), 35);
  assert.equal(normalizeBlur(100), 100);
  assert.equal(normalizeBlur(150), 100);
  assert.equal(normalizeBlur(-20), 0);
  assert.equal(normalizeBlur(42.6), 43);
  assert.equal(normalizeBlur("off"), 0);
  assert.equal(normalizeBlur("soft"), 35);
  assert.equal(normalizeBlur("STRONG"), 80);
  assert.equal(normalizeBlur("65"), 65);
  assert.equal(normalizeBlur("bogus"), 0);
  assert.equal(normalizeBlur(null), 0);
  assert.equal(normalizeBlur(undefined), 0);
});

await test("scenePath and SCENE_RE round-trip across crisp PNG, cached .usagi-blur PNGs, and legacy blur JPGs", () => {
  for (const sc of SCENES) {
    for (const pct of [0, 5, 35, 70, 100]) {
      const p = scenePath(sc, pct);
      const snippet = `"image": "${p}"`;
      assert.match(snippet, SCENE_RE, `SCENE_RE failed to match ${snippet}`);
      if (pct === 0) assert.equal(p, crispScenePath(sc));
      else assert.equal(p, `backgrounds/.usagi-blur/usagi-pixel-${sc.id}-b${pct}.png`);
    }
    assert.match(`"image": "backgrounds/blur/usagi-pixel-${sc.id}-soft.jpg"`, SCENE_RE);
  }
});

await test("paintLayout switches 0% -> 35% -> 85% -> another scene -> 0% cleanly on real layouts/usagi-pixel.json", () => {
  const raw = readFileSync(resolve(ROOT, "layouts", "usagi-pixel.json"), "utf8");
  const meadow = SCENES.find((s) => s.id === "starry-meadow");
  const cove = SCENES.find((s) => s.id === "siren-cove");

  assert.ok(SCENE_RE.test(raw));
  const blur35 = paintLayout(raw, meadow, SCENES, 35);
  assert.ok(blur35.includes('"image": "backgrounds/.usagi-blur/usagi-pixel-starry-meadow-b35.png"'));
  assert.ok(SCENE_RE.test(blur35));

  const blur85Cove = paintLayout(blur35, cove, SCENES, 85);
  assert.ok(blur85Cove.includes('"image": "backgrounds/.usagi-blur/usagi-pixel-siren-cove-b85.png"'));
  assert.ok(blur85Cove.includes(cove.colors.accent));
  assert.ok(SCENE_RE.test(blur85Cove));

  const backCrisp = paintLayout(blur85Cove, meadow, SCENES, 0);
  assert.ok(backCrisp.includes('"image": "backgrounds/usagi-pixel-starry-meadow.png"'));
  assert.ok(backCrisp.includes(meadow.colors.accent));
  assert.ok(backCrisp.includes('"ui_font": "Galmuri11"'));
  assert.doesNotThrow(() => JSON.parse(backCrisp), "painted layout must remain valid JSON");

  assert.equal(uiFontValue(false, "macos"), "Galmuri11");
  assert.equal(uiFontValue(true, "macos"), ".SystemUIFont");
  assert.equal(uiFontValue(true, "windows"), "Segoe UI");
  assert.equal(uiFontValue(true, "linux"), "sans-serif");
  const normalMac = paintLayout(backCrisp, meadow, SCENES, 0, true, "macos");
  assert.ok(UI_FONT_RE.test(normalMac));
  assert.ok(normalMac.includes('"ui_font": ".SystemUIFont"'));
  assert.doesNotThrow(() => JSON.parse(normalMac), "normal-font layout must remain valid JSON");
  const normalLinux = paintLayout(backCrisp, meadow, SCENES, 0, true, "linux");
  assert.ok(normalLinux.includes('"ui_font": "sans-serif"'));
  assert.doesNotThrow(() => JSON.parse(normalLinux), "linux normal-font layout must remain valid JSON");
  const backPixel = paintLayout(normalMac, meadow, SCENES, 0, false, "macos");
  assert.ok(backPixel.includes('"ui_font": "Galmuri11"'));
});

await test("paintLayout handles Windows CRLF layouts without colors block and normalizes backslash background paths", () => {
  const meadow = SCENES.find((s) => s.id === "starry-meadow");
  const camp = SCENES.find((s) => s.id === "autumn-camp");
  const winLayout = [
    "{",
    '  "background": { "image": "backgrounds\\\\usagi-pixel-starry-meadow.png" },',
    '  "theme": "usagi-pixel",',
    '  "ui_font": "Galmuri11"',
    "}",
  ].join("\r\n");
  assert.ok(SCENE_RE.test(winLayout), "SCENE_RE should accept escaped Windows backslashes");
  const painted = paintLayout(winLayout, camp, SCENES, 35, true, "windows");
  assert.ok(painted.includes('"image": "backgrounds/.usagi-blur/usagi-pixel-autumn-camp-b35.png"'));
  assert.ok(painted.includes(`"accent": "${camp.colors.accent}"`), "paintLayout must insert colors under CRLF");
  assert.ok(painted.includes('"ui_font": "Segoe UI"'));
  assert.ok(painted.includes("\r\n"), "paintLayout should preserve CRLF line endings");
  assert.doesNotThrow(() => JSON.parse(painted), "CRLF painted layout must remain valid JSON");
  assert.ok(SCENE_RE.test('"image": "backgrounds\\\\.usagi-blur\\\\usagi-pixel-autumn-camp-b35.png"'));
  assert.ok(!SCENE_RE.test('"image": "backgrounds\\\\frieren-pixel-night.png"'), "must never match frieren-pixel");
  assert.equal(normalizeAppHome("C:\\Users\\demo\\.config\\herdr-app\\"), "C:\\Users\\demo\\.config\\herdr-app");
  assert.equal(normalizeAppHome("/home/demo/.config/herdr-app/"), "/home/demo/.config/herdr-app");
  assert.equal(normalizeAppHome("C:\\"), "C:\\");
  assert.equal(joinAppPath("/", "foo"), "/foo");
  assert.equal(joinAppPath("C:\\Users\\demo\\.config\\herdr-app\\", "layouts/usagi-pixel.json"), "C:\\Users\\demo\\.config\\herdr-app/layouts/usagi-pixel.json");
  assert.equal(isTimeoutFailure(new Error("command timed out after 12000ms"), 100, 12000), true);
  assert.equal(isTimeoutFailure(null, 11500, 12000), true);
  assert.equal(isTimeoutFailure(new Error("ENOENT: python not found"), 12, 12000), false);
});

await test("blurExecCandidates and updaterExecCandidates handle Linux, macOS, native Windows (py -3 fallback), and Windows WSL", () => {
  const camp = SCENES.find((s) => s.id === "autumn-camp");
  const wslBlur = blurExecCandidates("C:\\Users\\alice\\.config\\herdr-app\\", camp, 40, true, "windows");
  assert.deepEqual(wslBlur, [{
    cmd: "python3",
    args: ["-X", "utf8", "./mods/usagi-chrome/blur.py", "./backgrounds/usagi-pixel-autumn-camp.png", "./backgrounds/.usagi-blur/usagi-pixel-autumn-camp-b40.png", "40"],
    opts: { cwd: "C:\\Users\\alice\\.config\\herdr-app", timeout: 15000 },
  }]);

  const winBlur = blurExecCandidates("C:\\Users\\张三\\.config\\herdr-app", camp, 40, false, "windows");
  assert.deepEqual(winBlur.map((c) => c.cmd), ["python", "py", "python3"]);
  assert.deepEqual(winBlur[0].args.slice(0, 3), ["-X", "utf8", "C:\\Users\\张三\\.config\\herdr-app/mods/usagi-chrome/blur.py"]);
  assert.deepEqual(winBlur[1].args.slice(0, 4), ["-3", "-X", "utf8", "C:\\Users\\张三\\.config\\herdr-app/mods/usagi-chrome/blur.py"]);

  const linuxBlur = blurExecCandidates("/home/alice/.config/herdr-app/", camp, 40, false, "linux");
  assert.equal(linuxBlur.length, 1);
  assert.equal(linuxBlur[0].cmd, "python3");
  assert.equal(linuxBlur[0].args[2], "/home/alice/.config/herdr-app/mods/usagi-chrome/blur.py");

  const wslUpd = updaterExecCandidates("D:\\Herdr App\\", "--check", "1.2.1", 12000, true, "windows");
  assert.deepEqual(wslUpd, [{
    cmd: "python3",
    args: ["-X", "utf8", "./mods/usagi-settings/updater.py", "--check", "--app-home", ".", "--current-version", "1.2.1"],
    opts: { cwd: "D:\\Herdr App", timeout: 12000 },
  }]);
  const winUpd = updaterExecCandidates("C:\\Herdr", "--check", "1.2.1", 12000, false, "windows");
  assert.deepEqual(winUpd.map((c) => c.cmd), ["python", "py", "python3"]);
  const linuxUpd = updaterExecCandidates("/home/alice/.config/herdr-app", "--check", "1.2.1", 12000, false, "linux");
  assert.equal(linuxUpd.length, 1);
  assert.equal(linuxUpd[0].cmd, "python3");
});

await test("blur.py generates valid PNGs via both fast backend and zero-dependency --stdlib fallback", () => {
  const tmp = mkdtempSync(join(tmpdir(), "usagi-blur-test-"));
  try {
    const src = resolve(ROOT, "backgrounds", "usagi-pixel-hachiware-cave.png");
    const script = resolve(ROOT, "mods", "usagi-chrome", "blur.py");
    const fastOut = join(tmp, "fast-45.png");
    const stdlibOut = join(tmp, "stdlib-60.png");

    execFileSync(PY, ["-X", "utf8", script, src, fastOut, "45"], { stdio: "pipe" });
    execFileSync(PY, ["-X", "utf8", script, src, stdlibOut, "60", "--stdlib"], { stdio: "pipe" });

    for (const f of [fastOut, stdlibOut]) {
      assert.ok(existsSync(f), `missing output ${f}`);
      const buf = readFileSync(f);
      assert.equal(buf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `invalid PNG magic in ${f}`);
      assert.ok(buf.length > 5000, `unexpectedly small PNG ${f}: ${buf.length} bytes`);
    }
    // Verify blur.py ffmpeg invocation suppresses Windows console popup (CREATE_NO_WINDOW) and atomic_replace retries transient locks:
    const blurPySrc = readFileSync(script, "utf8");
    assert.match(blurPySrc, /creationflags=getattr\(subprocess,\s*"CREATE_NO_WINDOW",\s*0\)/);
    const retryCheck = execFileSync(PY, ["-X", "utf8", "-c", `
import importlib.util, os, tempfile
from unittest.mock import patch
spec = importlib.util.spec_from_file_location("blur", ${JSON.stringify(script)})
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
real_replace = os.replace
calls = {"n": 0}
def flaky_replace(a, b):
    calls["n"] += 1
    if calls["n"] < 3:
        raise PermissionError("simulated Windows lock")
    return real_replace(a, b)
with tempfile.TemporaryDirectory() as d:
    s = os.path.join(d, "a.tmp")
    t = os.path.join(d, "b.png")
    open(s, "wb").write(b"OK")
    with patch.object(mod.os, "replace", side_effect=flaky_replace), patch.object(mod.time, "sleep"):
        mod.atomic_replace(s, t)
    assert calls["n"] == 3 and open(t, "rb").read() == b"OK"
print("RETRY_OK")
`], { encoding: "utf8" });
    assert.match(retryCheck, /RETRY_OK/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

await test("raceTimeout, isApplyLocked, and retiredSceneIds prevent permanent applyScene wedges and clean only retired scene IDs", async () => {
  const never = new Promise(() => {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  assert.equal(await raceTimeout(never, 15, sleep), TIMEOUT);
  assert.equal(await raceTimeout(Promise.resolve("ok"), 100, sleep), "ok");
  assert.equal(isApplyLocked(false, 9999, 1000), false);
  assert.equal(isApplyLocked(true, 5000, 1000), true);
  assert.equal(isApplyLocked(true, 5000, 5000), false);
  assert.equal(isApplyLocked(true, 5000, 6000), false);
  const retired = retiredSceneIds(LEGACY_SCENES, SCENES);
  for (const id of ["rou-ramen", "omurice-dawn", "rice-fountain"]) {
    assert.ok(retired.includes(id), `expected retired scene ${id}`);
  }
  for (const sc of SCENES) {
    assert.ok(!retired.includes(sc.id), `active scene ${sc.id} must never be marked retired`);
  }
});

await test("UsagiChrome ensureBlurredFile and maybeCheckThemeUpdate exec loops handle Windows py -3 fallback, valid-JSON stop, timeout short-circuit, and WSL", async () => {
  const src = readFileSync(new URL("./main.js", import.meta.url), "utf8")
    .replace(/^import[\s\S]*?from\s+["'][^"']+["'];\r?\n/gm, "")
    .replace("export default class UsagiChrome", "class UsagiChrome");
  const loadChrome = new Function(
    "View", "fs", "exec", "settings", "shared", "setShared", "appHome", "home", "window", "checking", "localStorage",
    "THEME_VERSION", "SCENES", "LEGACY_SCENES", "TIMEOUT", "raceTimeout", "joinAppPath", "isTimeoutFailure", "blurExecCandidates", "updaterExecCandidates", "scenePath",
    `${src}\nreturn UsagiChrome;`,
  );
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms).unref?.());
  const camp = SCENES.find((s) => s.id === "autumn-camp");

  const runChrome = ({ plat = "windows", wsl = false, homeDir = "C:\\Users\\alice\\.config\\herdr-app\\", execImpl, existsSet = new Set() }) => {
    const calls = [];
    const sharedMap = new Map();
    const lsMap = new Map();
    const fakeFs = {
      exists: async (p) => existsSet.has(p),
    };
    const fakeExec = async (cmd, args, opts) => {
      calls.push({ cmd, args, opts });
      return execImpl(cmd, args, opts, existsSet);
    };
    const Cls = loadChrome(
      class {}, fakeFs, fakeExec, () => (wsl ? { wsl: "Ubuntu" } : {}),
      (k) => sharedMap.get(k), (k, v) => sharedMap.set(k, v),
      () => homeDir, () => (wsl ? "/home/alice" : "C:\\Users\\alice"), () => ({ platform: plat, visible: true }),
      () => false, { getItem: (k) => lsMap.get(k) ?? null, setItem: (k, v) => lsMap.set(k, v) },
      THEME_VERSION, SCENES, LEGACY_SCENES, TIMEOUT, raceTimeout, joinAppPath, isTimeoutFailure, blurExecCandidates, updaterExecCandidates, scenePath,
    );
    const view = new Cls();
    view.alive = true;
    view.checkingThemeUpdate = false;
    return { view, calls, sharedMap };
  };

  // 1. Native Windows blur: python hits Store stub (code 9009) -> falls back to py -3 and succeeds:
  {
    const dst = "C:\\Users\\alice\\.config\\herdr-app/backgrounds/.usagi-blur/usagi-pixel-autumn-camp-b40.png";
    const { view, calls } = runChrome({
      execImpl: async (cmd, _args, _opts, existsSet) => {
        if (cmd === "python") return { code: 9009, stdout: "", stderr: "Python was not found" };
        existsSet.add(dst);
        return { code: 0, stdout: "", stderr: "" };
      },
    });
    const eff = await view.ensureBlurredFile(camp, 40, { sleep });
    assert.equal(eff, 40);
    assert.deepEqual(calls.map((c) => c.cmd), ["python", "py"]);
  }

  // 2. Native Windows blur: python rejects with timeout -> short-circuits immediately (1 call, never tries py/python3):
  {
    const { view, calls } = runChrome({
      execImpl: async () => { throw new Error("command timed out after 15000ms"); },
    });
    const eff = await view.ensureBlurredFile(camp, 40, { sleep });
    assert.equal(eff, 0);
    assert.deepEqual(calls.map((c) => c.cmd), ["python"]);
  }

  // 3. Windows WSL blur: invokes python3 with relative paths and cwd: appHome():
  {
    const dst = "C:\\Users\\alice\\.config\\herdr-app/backgrounds/.usagi-blur/usagi-pixel-autumn-camp-b40.png";
    const { view, calls } = runChrome({
      wsl: true,
      execImpl: async (_cmd, _args, _opts, existsSet) => { existsSet.add(dst); return { code: 0, stdout: "", stderr: "" }; },
    });
    const eff = await view.ensureBlurredFile(camp, 40, { sleep });
    assert.equal(eff, 40);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cmd, "python3");
    assert.equal(calls[0].args[2], "./mods/usagi-chrome/blur.py");
    assert.equal(calls[0].opts.cwd, "C:\\Users\\alice\\.config\\herdr-app");
  }

  // 4. Native Windows maybeCheckThemeUpdate: valid JSON {ok:false} stops on try 1; timeout stops on try 1; 9009 falls back to py -3:
  const scriptPath = "C:\\Users\\alice\\.config\\herdr-app/mods/usagi-settings/updater.py";
  for (const scenario of ["valid-error-json", "timeout", "fallback-py"]) {
    let pending = null;
    const { view, calls, sharedMap } = runChrome({
      existsSet: new Set([scriptPath]),
      execImpl: async (cmd) => {
        if (scenario === "valid-error-json") return { code: 0, stdout: '{"ok":false,"error":"offline"}', stderr: "" };
        if (scenario === "timeout") throw new Error("timed out");
        if (cmd === "python") return { code: 9009, stdout: "", stderr: "Store stub" };
        return { code: 0, stdout: '{"ok":true,"latestVersion":"9.9.9","hasUpdate":true}', stderr: "" };
      },
    });
    view.maybeCheckThemeUpdate({
      spawn: (fn) => { pending = fn({ notify() {} }); },
    });
    await pending;
    if (scenario === "valid-error-json" || scenario === "timeout") {
      assert.deepEqual(calls.map((c) => c.cmd), ["python"], `${scenario} must stop after 1 call`);
      assert.equal(sharedMap.get("usagi.update"), undefined);
    } else {
      assert.deepEqual(calls.map((c) => c.cmd), ["python", "py"]);
      assert.equal(sharedMap.get("usagi.update")?.latestVersion, "9.9.9");
    }
  }
});

console.log(`all passed (${ok})`);
