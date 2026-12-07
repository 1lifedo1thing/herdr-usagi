import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SCENES, LEGACY_SCENES, BG_BLUR_RANGE } from "./scenes.js";
import { BLUR_RANGE, SCENE_RE, UI_FONT_RE, TIMEOUT, raceTimeout, isApplyLocked, retiredSceneIds, uiFontValue, normalizeBlur, crispScenePath, scenePath, paintLayout } from "./bg.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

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
  const normalMac = paintLayout(backCrisp, meadow, SCENES, 0, true, "macos");
  assert.ok(UI_FONT_RE.test(normalMac));
  assert.ok(normalMac.includes('"ui_font": ".SystemUIFont"'));
  assert.doesNotThrow(() => JSON.parse(normalMac), "normal-font layout must remain valid JSON");
  const backPixel = paintLayout(normalMac, meadow, SCENES, 0, false, "macos");
  assert.ok(backPixel.includes('"ui_font": "Galmuri11"'));
});

await test("blur.py generates valid PNGs via both fast backend and zero-dependency --stdlib fallback", () => {
  const tmp = mkdtempSync(join(tmpdir(), "usagi-blur-test-"));
  try {
    const src = resolve(ROOT, "backgrounds", "usagi-pixel-hachiware-cave.png");
    const script = resolve(ROOT, "mods", "usagi-chrome", "blur.py");
    const fastOut = join(tmp, "fast-45.png");
    const stdlibOut = join(tmp, "stdlib-60.png");

    execFileSync("python3", [script, src, fastOut, "45"], { stdio: "pipe" });
    execFileSync("python3", [script, src, stdlibOut, "60", "--stdlib"], { stdio: "pipe" });

    for (const f of [fastOut, stdlibOut]) {
      assert.ok(existsSync(f), `missing output ${f}`);
      const buf = readFileSync(f);
      assert.equal(buf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `invalid PNG magic in ${f}`);
      assert.ok(buf.length > 5000, `unexpectedly small PNG ${f}: ${buf.length} bytes`);
    }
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

console.log(`all passed (${ok})`);
