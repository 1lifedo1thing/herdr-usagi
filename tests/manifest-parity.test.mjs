import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PY = process.platform === "win32" ? "python" : "python3";
const manifest = JSON.parse(readFileSync(join(ROOT, "tools", "chiikawa-manifest.json"), "utf8"));

let ok = 0;
async function test(name, fn) {
  await fn();
  console.log(`ok   ${name}`);
  ok++;
}

function walkJs(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkJs(full, out);
    else if (/\.(?:js|mjs)$/.test(entry)) out.push(full);
  }
  return out;
}

await test("tools/sync_theme.py --check reports zero drift across all generated mod files", () => {
  const stdout = execFileSync(PY, ["-X", "utf8", join(ROOT, "tools", "sync_theme.py"), "--check"], { encoding: "utf8" });
  assert.match(stdout, /ALL \d+ SYNCED MOD FILES MATCH MANIFEST/);
});

await test("all 18 faces, 22 UsagiDot4 fonts + layer maps, 13 backgrounds, 13 strips, and 26 backdrops match manifest with zero retired leftovers", () => {
  const ver = manifest.version;
  assert.equal(ver, 4);
  const charIds = manifest.characters.map((c) => c.id);
  const sceneIds = manifest.scenes.map((s) => s.id);
  const expectedFaces = new Set(charIds.map((id) => `${id}.png`));
  const actualFaces = readdirSync(join(ROOT, "mods", "usagi-party", "faces")).filter((f) => f.endsWith(".png"));
  assert.deepEqual([...actualFaces].sort(), [...expectedFaces].sort(), "face PNG set mismatch");

  const expectedFontBases = [...charIds, "monsters", "fx", "props", "special"];
  const expectedFonts = new Set();
  for (const base of expectedFontBases) {
    expectedFonts.add(`UsagiDot${ver}-${base}.ttf`);
    expectedFonts.add(`UsagiDot${ver}-${base}.ttf.layers.json`);
  }
  const actualFonts = readdirSync(join(ROOT, "mods", "usagi-party", "fonts"));
  for (const f of actualFonts) {
    assert.ok(!f.startsWith("UsagiDot3-"), `retired UsagiDot3 font still present: ${f}`);
  }
  assert.deepEqual([...actualFonts].sort(), [...expectedFonts].sort(), "font set mismatch");

  const expectedBgs = new Set(sceneIds.map((id) => `usagi-pixel-${id}.png`));
  const actualBgs = readdirSync(join(ROOT, "backgrounds")).filter((f) => f.startsWith("usagi-pixel-") && f.endsWith(".png"));
  assert.deepEqual([...actualBgs].sort(), [...expectedBgs].sort(), "background PNG set mismatch");
  assert.equal(existsSync(join(ROOT, "mods", "usagi-chrome", "blur.py")), true, "missing mods/usagi-chrome/blur.py");

  const expectedStrips = new Set(sceneIds.map((id) => `${id}.png`));
  const actualStrips = readdirSync(join(ROOT, "mods", "usagi-party", "scenes")).filter((f) => f.endsWith(".png"));
  assert.deepEqual([...actualStrips].sort(), [...expectedStrips].sort(), "stage strip PNG set mismatch");

  const expectedBackdrops = new Set(sceneIds.flatMap((id) => [`${id}-solo.png`, `${id}-stage.png`]));
  const actualBackdrops = readdirSync(join(ROOT, "mods", "usagi-party", "backdrops")).filter((f) => f.endsWith(".png"));
  assert.deepEqual([...actualBackdrops].sort(), [...expectedBackdrops].sort(), "backdrop PNG set mismatch");

  assert.equal(existsSync(join(ROOT, "mods", "usagi-party", "build")), false, "retired mods/usagi-party/build dir should not exist");
});

await test("usagi-spaces PLACES, PLACES_ZH, PLACE_IDS (20 + map) match mods/usagi-spaces/art/*.png with zero missing/extra icons", () => {
  const src = readFileSync(join(ROOT, "mods", "usagi-spaces", "main.js"), "utf8");
  const idsMatch = src.match(/const PLACE_IDS = \[([\s\S]*?)\];/);
  assert.ok(idsMatch, "missing PLACE_IDS in mods/usagi-spaces/main.js");
  const placeIds = [...idsMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.equal(placeIds.length, 20, `expected 20 PLACE_IDS, got ${placeIds.length}`);
  assert.equal(new Set(placeIds).size, placeIds.length, "duplicate ID in PLACE_IDS");

  const enBlock = src.match(/const PLACES = \{([\s\S]*?)\};/)?.[1] ?? "";
  const zhBlock = src.match(/const PLACES_ZH = \{([\s\S]*?)\};/)?.[1] ?? "";
  const enKeys = [...enBlock.matchAll(/^\s*([a-z]+):/gm)].map((m) => m[1]).sort();
  const zhKeys = [...zhBlock.matchAll(/^\s*([a-z]+):/gm)].map((m) => m[1]).sort();
  const expected = [...placeIds, "map"].sort();
  assert.deepEqual(enKeys, expected, "PLACES keys mismatch");
  assert.deepEqual(zhKeys, expected, "PLACES_ZH keys mismatch");

  const actualArt = readdirSync(join(ROOT, "mods", "usagi-spaces", "art"))
    .filter((f) => f.endsWith(".png"))
    .map((f) => f.slice(0, -4))
    .sort();
  assert.deepEqual(actualArt, expected, "mods/usagi-spaces/art PNG set mismatch");
});

await test("LEGACY_SCENES maps all retired scenes (including rou-ramen, omurice-dawn, rice-fountain, amber-cafe) to valid active scenes and usagi-help backdrop() resolves them", async () => {
  const helpParty = await import(new URL("../mods/usagi-help/party.js", import.meta.url));
  const activeSet = new Set(manifest.scenes.map((s) => s.id));
  for (const [oldId, newId] of Object.entries(helpParty.LEGACY_SCENES)) {
    assert.ok(activeSet.has(newId), `LEGACY_SCENES[${oldId}] -> ${newId} not in manifest.scenes`);
  }
  assert.equal(helpParty.LEGACY_SCENES["rou-ramen"], "autumn-camp");
  assert.equal(helpParty.LEGACY_SCENES["omurice-dawn"], "sakura-parade");
  assert.equal(helpParty.LEGACY_SCENES["rice-fountain"], "grand-banquet");
  assert.equal(helpParty.LEGACY_SCENES["amber-cafe"], "grand-banquet");
  assert.equal(helpParty.backdrop("rou-ramen", true), "mods/usagi-party/backdrops/autumn-camp-solo.png");
  assert.equal(helpParty.backdrop("amber-cafe", true), "mods/usagi-party/backdrops/grand-banquet-solo.png");
  assert.equal(helpParty.backdrop("nonexistent-scene", true), "mods/usagi-party/backdrop-solo.png");
});

await test("zero stale UsagiDot3 or retired face references exist in mods/", () => {
  const retiredFaces = ["usagi-devil", "usagi-pajama", "usagi-angel", "usagi-chef", "usagi-pumpkin", "usagi-squid", "usagi-king"];
  for (const file of walkJs(join(ROOT, "mods"))) {
    if (file.endsWith(".test.mjs")) continue;
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /UsagiDot3/, `stale UsagiDot3 reference in ${file}`);
    for (const face of retiredFaces) {
      assert.doesNotMatch(text, new RegExp(`faces/${face}\\.png`), `broken retired face path in ${file}`);
    }
  }
});

await test("lib.js is byte-identical across all four party mods", () => {
  const canonical = readFileSync(join(ROOT, "mods", "usagi-party", "lib.js"), "utf8");
  for (const mod of ["usagi-pane", "usagi-tabs", "usagi-chronicle"]) {
    const copy = readFileSync(join(ROOT, "mods", mod, "lib.js"), "utf8");
    assert.equal(copy, canonical, `${mod}/lib.js drifted from usagi-party/lib.js`);
  }
});

await test("every this.<method>(...) call in mods/*/main.js resolves to a defined method or assigned field", () => {
  const missing = [];
  for (const modDir of readdirSync(join(ROOT, "mods")).sort()) {
    const mainFile = join(ROOT, "mods", modDir, "main.js");
    if (!existsSync(mainFile)) continue;
    const src = readFileSync(mainFile, "utf8");
    const defined = new Set();
    for (const m of src.matchAll(/^[ \t]{2}(?:async[ \t]+)?([A-Za-z_$][\w$]*)[ \t]*\(/gm)) {
      defined.add(m[1]);
    }
    for (const m of src.matchAll(/\bthis\.([A-Za-z_$][\w$]*)\s*(?:\?\?=|\|\|=|=)/g)) {
      defined.add(m[1]);
    }
    for (const line of src.split(/\r?\n/)) {
      if (/^[ \t]*\/\//.test(line)) continue;
      for (const m of line.matchAll(/\bthis\.([A-Za-z_$][\w$]*)\s*\(/g)) {
        const name = m[1];
        if (!defined.has(name)) missing.push(`${modDir}/main.js:this.${name}()`);
      }
    }
  }
  assert.deepEqual([...new Set(missing)], []);
});

await test("usagi-party background screen probes never pass non-zero --lines history reads that scroll-hijack full-screen TUIs (e.g. pi)", () => {
  const partySrc = readFileSync(join(ROOT, "mods", "usagi-party", "main.js"), "utf8");
  const badReads = [...partySrc.matchAll(/hc\(\[\s*"read"[^\]]*--lines[^\]]*\]\)/g)].map((m) => m[0]);
  assert.deepEqual(badReads, []);
});

const helpSrc = readFileSync(join(ROOT, "mods", "usagi-help", "main.js"), "utf8")
  .replace(/^import .*;\r?\n/gm, "")
  .replace("export default class UsagiHelp", "class UsagiHelp");
const makeHelp = new Function(
  "View", "agents", "panes", "terminals", "hc", "exec", "checking", "shared",
  "spaces", "appHome", "home", "window",
  `${helpSrc}\nreturn UsagiHelp;`,
);
{
  const helpCalls = [];
  const rows = [
    { address: "t-pi", app: "pi", status: "idle", seq: 1 },
    { address: "t-codex", app: "codex", status: "blocked", seq: 2 },
  ];
  const UsagiHelp = makeHelp(
    class {}, () => rows, () => [], () => [],
    async (args) => { helpCalls.push(args); return { code: 0, stdout: "ok" }; },
    async () => ({ code: 0, stdout: "" }),
    () => false, () => null, () => [], () => "/herdr", () => "/home/test", () => ({ platform: "macos" }),
  );
  const board = new UsagiHelp();
  await board.screen("t-pi");
  await board.screen("t-codex");
  assert.deepEqual(helpCalls, [
    ["read", "t-pi"],
    ["read", "t-codex", "--lines", "160"],
  ]);
  console.log("ok   usagi-help screen() uses visible-only read on idle terminals and preserves --lines 160 on blocked terminals");
  ok++;
}

console.log(`all passed (${ok})`);
