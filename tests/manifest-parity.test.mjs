import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(ROOT, "tools", "chiikawa-manifest.json"), "utf8"));

let ok = 0;
function test(name, fn) {
  fn();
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

test("tools/sync_theme.py --check reports zero drift across all generated mod files", () => {
  const stdout = execFileSync("python3", [join(ROOT, "tools", "sync_theme.py"), "--check"], { encoding: "utf8" });
  assert.match(stdout, /ALL \d+ SYNCED MOD FILES MATCH MANIFEST/);
});

test("all 18 faces, 22 UsagiDot4 fonts + layer maps, 13 backgrounds, 13 strips, and 26 backdrops match manifest with zero retired leftovers", () => {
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

test("zero stale UsagiDot3 or retired face references exist in mods/", () => {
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

test("lib.js is byte-identical across all four party mods", () => {
  const canonical = readFileSync(join(ROOT, "mods", "usagi-party", "lib.js"), "utf8");
  for (const mod of ["usagi-pane", "usagi-tabs", "usagi-chronicle"]) {
    const copy = readFileSync(join(ROOT, "mods", mod, "lib.js"), "utf8");
    assert.equal(copy, canonical, `${mod}/lib.js drifted from usagi-party/lib.js`);
  }
});

test("every this.<method>(...) call in mods/*/main.js resolves to a defined method or assigned field", () => {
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

console.log(`all passed (${ok})`);
