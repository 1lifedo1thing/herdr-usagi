import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FONT_VERSION, DEFAULT_PROTAGONIST, GROUPS, ROSTER, SCENE_IDS, character, protagonistOf, orderedRoster, characterFor, canCommitParty, settle, familyOf, frames, layered, detectScreenHook, backdrop, charName, charRole, actingLabel, battleLine, gauges, until } from "./lib.js";
import { STAGE } from "./stage.js";
import { plan, pastime, MONSTER_ZH, SPECIAL_ZH } from "./plan.js";
import { SCENES } from "../usagi-chrome/scenes.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("roster has 18 canonical Chiikawa characters, 4 org groups, 13 scenes, 9 monsters, and 18 signature specials", () => {
  assert.equal(FONT_VERSION, 4);
  assert.equal(STAGE.version, 4);
  assert.equal(DEFAULT_PROTAGONIST, "chiikawa");
  assert.equal(protagonistOf(null).id, "chiikawa");
  assert.equal(protagonistOf("hachiware").id, "hachiware");
  assert.equal(protagonistOf("yoroi").id, "yoroi-pochette");
  assert.equal(orderedRoster("hachiware")[0].id, "hachiware");
  assert.equal(GROUPS.length, 4);
  assert.equal(ROSTER.length, 18);
  assert.deepEqual(ROSTER.slice(0, 3).map((c) => c.id), ["chiikawa", "usagi", "hachiware"]);
  for (let i = 0; i < 16; i++) {
    assert.ok(!ROSTER[i].id.startsWith("usagi-"), `slot #${i + 1} must be a distinct canonical character, got ${ROSTER[i].id}`);
  }
  assert.deepEqual(ROSTER.slice(16).map((c) => c.id), ["usagi-lop", "usagi-magical"]);
  assert.equal(SCENE_IDS.length, 13);
  assert.equal(SCENES.length, 13);
  assert.equal(Object.keys(STAGE.scenes).length, 13);
  assert.equal(Object.keys(STAGE.anchor).length, 13);
  assert.equal(Object.keys(STAGE.monsters).length, 9);
  for (const m of ["anoko", "chimera", "dekatsuyo", "siren", "goblin", "mimic_bug", "parasite", "witch", "pudding_slime"]) {
    assert.ok(STAGE.monsters[m], `missing canonical monster ${m}`);
  }
  assert.equal(Object.keys(STAGE.sp.moves).length, 18);
  assert.ok(STAGE.props.ramen, "missing ramen prop");
  assert.ok(STAGE.props.pudding, "missing pudding prop");
  const seenHex = new Set();
  assert.deepEqual(SCENES.map((s) => s.id), SCENE_IDS);
  for (const sc of SCENES) {
    assert.match(sc.id, /^[a-z-]+$/, `invalid scene id for SCENE_RE: ${sc.id}`);
    assert.ok(STAGE.scenes[sc.id], `missing STAGE.scenes[${sc.id}]`);
    assert.ok(typeof STAGE.anchor[sc.id] === "number", `missing STAGE.anchor[${sc.id}]`);
    assert.ok(existsSync(resolve(ROOT, "backgrounds", `usagi-pixel-${sc.id}.png`)), `missing background for ${sc.id}`);
    assert.ok(existsSync(resolve(ROOT, "mods/usagi-party/scenes", `${sc.id}.png`)), `missing stage strip for ${sc.id}`);
    assert.ok(existsSync(resolve(ROOT, "mods/usagi-party/backdrops", `${sc.id}-solo.png`)), `missing solo backdrop for ${sc.id}`);
    assert.ok(existsSync(resolve(ROOT, "mods/usagi-party/backdrops", `${sc.id}-stage.png`)), `missing stage backdrop for ${sc.id}`);
    for (const [role, c] of Object.entries(sc.layout)) {
      const hex = c.toLowerCase();
      assert.ok(!seenHex.has(hex), `duplicate layout hex ${hex} on ${sc.id}.${role}`);
      seenHex.add(hex);
    }
  }
  for (const ch of ROSTER) {
    assert.ok(STAGE.chars[ch.id], `missing stage char ${ch.id}`);
    assert.ok(STAGE.sp.chars[ch.id], `missing special art for ${ch.id}`);
    assert.ok(STAGE.sp.moves[ch.id], `missing special move for ${ch.id}`);
    assert.ok(STAGE.sp.title[STAGE.sp.moves[ch.id].name], `missing title banner for ${ch.id}`);
  }
});

test("aliases resolve Chinese/Japanese/English character names and settle migrates legacy picks cleanly", () => {
  assert.equal(characterFor("乌萨奇", {}), "usagi");
  assert.equal(characterFor("吉伊", {}), "chiikawa");
  assert.equal(characterFor("小八", {}), "hachiware");
  assert.equal(characterFor("栗子馒头", {}), "kurimanju");
  assert.equal(characterFor("狮萨", {}), "shisa");
  assert.equal(characterFor("古本屋", {}), "furuhonya");
  assert.equal(characterFor("睡衣派对", {}), "pajama-green");
  assert.equal(characterFor("小甲虫", {}), "chiikabu");
  assert.equal(characterFor("奥德", {}), "ode");
  assert.equal(characterFor("铠甲先生", {}), "yoroi-pochette");
  assert.equal(characterFor("yoroi", {}), "yoroi-pochette");
  assert.equal(characterFor("劳动铠甲", {}), "yoroi-labor");
  assert.equal(characterFor("拉面铠甲", {}), "yoroi-ramen");
  assert.equal(characterFor("伟大铠甲", {}), "yoroi-great");
  assert.equal(character("yoroi")?.id, "yoroi-pochette");
  assert.equal(backdrop("sakura-mist", true), "mods/usagi-party/backdrops/siren-cove-solo.png");

  // Retired Usagi cosplay picks automatically upgrade to canonical slots (default protagonist: chiikawa); legacy "yoroi" migrates to "yoroi-pochette"
  const migrated = settle(
    { "tab:1": "usagi", "tab:2": "usagi-devil", "tab:3": "usagi-chef", "tab:4": "yoroi" },
    [{ key: "tab:1", name: "a" }, { key: "tab:2", name: "b" }, { key: "tab:3", name: "c" }, { key: "tab:4", name: "d" }],
    {},
  );
  assert.deepEqual(migrated, {
    "tab:1": "usagi",
    "tab:2": "chiikawa",
    "tab:3": "hachiware",
    "tab:4": "yoroi-pochette",
  });

  // Fresh settle uses chosen protagonist first (default: chiikawa)
  const freshDefault = settle({}, [{ key: "tab:a", name: "1" }, { key: "tab:b", name: "2" }], {});
  assert.deepEqual(freshDefault, { "tab:a": "chiikawa", "tab:b": "usagi" });
  const freshHachi = settle({}, [{ key: "tab:a", name: "1" }, { key: "tab:b", name: "2" }], {}, "hachiware");
  assert.deepEqual(freshHachi, { "tab:a": "hachiware", "tab:b": "chiikawa" });

  // Cold-start race guard: wait for usagi.prefs hydration (or fallback timeout) before committing empty stored party
  assert.equal(canCommitParty(false, {}, { protagonist: "hachiware" }, false), false);
  assert.equal(canCommitParty(true, {}, undefined, false), false);
  assert.equal(canCommitParty(true, {}, { protagonist: "hachiware" }, false), true);
  assert.equal(canCommitParty(true, {}, undefined, true), true);
  assert.equal(canCommitParty(true, { "tab:1": "chiikawa" }, undefined, false), true);
});

test("all 18 characters plan clean 3-wave battles across all 13 scenes and 15 work kinds", () => {
  const kinds = ["think", "cast", "test", "build", "git", "install", "delete", "read", "search", "write", "plan", "wait", "fly", "media", "summon"];
  for (let i = 0; i < ROSTER.length; i++) {
    const squad = [ROSTER[i], ROSTER[(i + 1) % ROSTER.length]].map((ch, idx) => ({
      ch,
      st: "working",
      anim: kinds[(i + idx) % kinds.length],
      own: idx === 0,
      key: `p${i}-${idx}`,
      kinds: [kinds[i % kinds.length], kinds[(i + 5) % kinds.length]],
      summons: kinds[i % kinds.length] === "summon" ? 1 : 0,
      wounds: i % 4 === 0 ? 1 : 0,
      streak: i % 6 === 0 ? 3 : 0,
      tests: i % 5 === 0 ? { ok: i % 2 === 0, passed: 12, failed: i % 2 === 0 ? 0 : 2 } : null,
    }));
    const sc = plan(squad, SCENE_IDS[i % SCENE_IDS.length], false, 512, i);
    assert.equal(sc.mode, "battle");
    assert.ok(sc.L > 100, `battle too short for ${ROSTER[i].id}: L=${sc.L}`);
    assert.ok(sc.items.length > 5);
  }
});

test("all 8 camp pastimes, 4 victory scenes, and question mode plan cleanly", () => {
  const m = [{ ch: ROSTER[0], st: "idle", anim: "rest", own: true, key: "p0" }, { ch: ROSTER[10], st: "idle", anim: "rest", own: false, key: "p1" }];
  const seenCamp = new Set();
  for (let pick = 0; pick < 12; pick++) {
    for (const sc of ["starry-meadow", "rou-ramen", "starlight-onsen", "siren-cove", "rice-fountain"]) {
      for (const night of [false, true]) {
        const res = plan(m, sc, night, 512, pick);
        assert.equal(res.mode, "camp");
        seenCamp.add(res.activity);
      }
    }
  }
  for (const want of ["ramen", "meal", "flowers", "training", "reading", "fishing", "sleep", "stargaze"]) {
    assert.ok(seenCamp.has(want), `missing camp pastime ${want}`);
  }

  const doneM = [{ ch: ROSTER[0], st: "done", anim: "victory", own: true, key: "p0", lootName: "usagi_poster.png", lootCount: 1 }];
  const seenVic = new Set();
  for (let pick = 0; pick < 4; pick++) {
    const res = plan(doneM, "pudding-hill", false, 512, pick);
    assert.equal(res.mode, "victory");
    seenVic.add(res.activity);
  }
  for (const want of ["pudding", "treasure", "grimoire", "mimic"]) {
    assert.ok(seenVic.has(want), `missing victory scene ${want}`);
  }

  const askM = [{ ch: ROSTER[0], st: "done", anim: "stand", own: true, key: "p0", asks: true, q: "Ship herdr-usagi?" }];
  const askRes = plan(askM, "starry-meadow", false, 512, 0);
  assert.equal(askRes.mode, "question");
  assert.ok(askRes.items.some((it) => it.text && it.frames.includes("?")));
});

test("battle exposes heads matching ring placement and layered() collapses constant layers", () => {
  const squad = [
    { ch: ROSTER[0], st: "working", anim: "write", own: false, key: "p0", kinds: ["write"] },
    { ch: ROSTER[1], st: "working", anim: "read", own: true, key: "p1", kinds: ["read"] },
    { ch: ROSTER[2], st: "idle", anim: "rest", own: false, key: "p2", kinds: ["rest"] },
  ];
  const sc = plan(squad, "starry-meadow", false, 512, 7);
  assert.equal(sc.mode, "battle");
  assert.equal(sc.heads.length, 3);
  assert.equal(sc.items[0].key, "ring");
  assert.equal(sc.items[0].x, sc.heads[1] - 11);

  const map = {
    palette: ["#111111ff", "#222222ff", "#333333ff"],
    g: {
      0xe000: [0xf0000, 0, 1],
      0xe001: [0xf0010, 0, 2],
    },
  };
  const a = String.fromCodePoint(0xe000);
  const b = String.fromCodePoint(0xe001);
  // Constant single-glyph input collapses every layer to length 1
  const constant = layered(map, [a, a, a]);
  assert.equal(constant.length, 2);
  assert.deepEqual(constant[0], { color: "#111111ff", list: [String.fromCodePoint(0xf0000)] });
  assert.deepEqual(constant[1], { color: "#222222ff", list: [String.fromCodePoint(0xf0001)] });
  // Animated multi-glyph + space + multi-char input matches layer codepoints exactly
  const anim = layered(map, [a, b, " ", a + b]);
  assert.equal(anim.length, 3);
  assert.deepEqual(anim[0].list, [
    String.fromCodePoint(0xf0000),
    String.fromCodePoint(0xf0010),
    " ",
    String.fromCodePoint(0xf0000) + String.fromCodePoint(0xf0010),
  ]);
  assert.deepEqual(anim[1].list, [
    String.fromCodePoint(0xf0001),
    String.fromCodePoint(0xf0012),
    " ",
    String.fromCodePoint(0xf0001) + String.fromCodePoint(0xf0012),
  ]);
  assert.deepEqual(anim[2].list, [
    String.fromCodePoint(0xf0002),
    String.fromCodePoint(0xf0011),
    " ",
    String.fromCodePoint(0xf0002) + String.fromCodePoint(0xf0011),
  ]);

  const hurt = frames("hurt", true);
  assert.deepEqual(hurt, { list: [String.fromCodePoint(0xec01), String.fromCodePoint(0xec02)], ms: 140 });
  const guard = frames("guard", true);
  assert.deepEqual(guard, { list: [String.fromCodePoint(0xec03), String.fromCodePoint(0xec04)], ms: 220 });

  const blk = detectScreenHook("...\x1b[31mStop hook blocked termination\x1b[0m: [DISCIPLINE_CHECK] verify first");
  assert.equal(blk?.status, "blocked");
  assert.equal(blk?.event, "Stop");
  assert.equal(blk?.hook, "discipline_check");
  assert.match(blk?.log ?? "", /Stop hook blocked termination/);
  const runH = detectScreenHook("Stop hook blocked: older\nRunning PreToolUse hook: lint-check");
  assert.equal(runH?.status, "running");
  assert.equal(runH?.event, "PreToolUse");
  assert.match(runH?.log ?? "", /Running PreToolUse hook/);
  assert.equal(detectScreenHook("normal output line"), null);
});

test("bilingual battle/camp/victory/question plans and lib helpers localize cleanly in zh-CN and leak zero CJK in en", () => {
  const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
  for (const ch of ROSTER) {
    assert.doesNotMatch(charName(ch, "en"), CJK, `CJK in EN charName(${ch.id})`);
    assert.doesNotMatch(charRole(ch, "en"), CJK, `CJK in EN charRole(${ch.id})`);
    assert.match(charName(ch, "zh-CN"), CJK, `missing ZH charName(${ch.id})`);
    assert.match(charRole(ch, "zh-CN"), CJK, `missing ZH charRole(${ch.id})`);
    assert.ok(SPECIAL_ZH[STAGE.sp.moves[ch.id].name], `missing SPECIAL_ZH for ${ch.id}`);
  }
  for (const m of Object.keys(STAGE.monsters)) {
    assert.ok(MONSTER_ZH[m], `missing MONSTER_ZH for ${m}`);
  }
  for (const anim of ["think", "cast", "test", "build", "git", "install", "delete", "read", "search", "write", "plan", "wait", "fly", "media", "summon", "rest"]) {
    assert.doesNotMatch(actingLabel(anim, "en"), CJK, `CJK in EN actingLabel(${anim})`);
    assert.match(actingLabel(anim, "zh-CN"), CJK, `missing ZH actingLabel(${anim})`);
  }

  const workSquad = [
    { ch: ROSTER[0], st: "working", anim: "write", own: true, key: "p0", kinds: ["write", "test"], wounds: 1, tests: { ok: false, passed: 5, failed: 2 } },
    { ch: ROSTER[1], st: "working", anim: "think", own: false, key: "p1", kinds: ["think", "git"] },
  ];
  const enBattle = plan(workSquad, "starry-meadow", false, 512, 3, "en");
  const zhBattle = plan(workSquad, "starry-meadow", false, 512, 3, "zh-CN");
  assert.ok(enBattle.title.length > 0 && zhBattle.title.length > 0);
  assert.doesNotMatch(enBattle.foe ?? "", CJK, `CJK in EN battle foe: ${enBattle.foe}`);
  assert.match(zhBattle.foe ?? "", CJK, `missing ZH battle foe: ${zhBattle.foe}`);
  for (const s of [...enBattle.title, ...enBattle.log[0], ...enBattle.log[1], ...enBattle.cast]) {
    assert.doesNotMatch(s ?? "", CJK, `CJK in EN battle text: ${s}`);
  }
  assert.ok(zhBattle.title.some((s) => CJK.test(s)), "expected localized ZH battle title");
  assert.ok(zhBattle.log[0].some((s) => CJK.test(s)), "expected localized ZH battle log");
  assert.ok(zhBattle.cast.every((s) => CJK.test(s)), "expected localized ZH battle cast");

  const campSquad = [{ ch: ROSTER[0], st: "idle", anim: "rest", own: true, key: "p0" }];
  const enCamp = plan(campSquad, "starry-meadow", false, 512, 0, "en");
  const zhCamp = plan(campSquad, "starry-meadow", false, 512, 0, "zh-CN");
  for (const s of [...enCamp.log[0], ...enCamp.log[1], ...enCamp.cast]) assert.doesNotMatch(s ?? "", CJK);
  assert.match(zhCamp.log[0][0], CJK);
  assert.match(zhCamp.log[1][0], CJK);

  const vicSquad = [{ ch: ROSTER[0], st: "done", anim: "victory", own: true, key: "p0", lootName: "demo.png", lootCount: 1 }];
  const enVic = plan(vicSquad, "pudding-hill", false, 512, 0, "en");
  const zhVic = plan(vicSquad, "pudding-hill", false, 512, 0, "zh-CN");
  for (const s of [...enVic.log[0], ...enVic.log[1], ...enVic.cast]) assert.doesNotMatch(s ?? "", CJK);
  assert.match(zhVic.log[0][0], CJK);
  assert.match(zhVic.log[1][0], CJK);

  const askSquad = [{ ch: ROSTER[0], st: "done", anim: "stand", own: true, key: "p0", asks: true, q: "Ready?" }];
  const enAsk = plan(askSquad, "starry-meadow", false, 512, 0, "en");
  const zhAsk = plan(askSquad, "starry-meadow", false, 512, 0, "zh-CN");
  for (const s of [...enAsk.log[0], ...enAsk.log[1], ...enAsk.cast]) assert.doesNotMatch(s ?? "", CJK);
  assert.match(zhAsk.log[0][0], CJK);
  assert.match(zhAsk.log[1][0], CJK);

  for (const st of ["blocked", "working", "done", "idle"]) {
    assert.doesNotMatch(battleLine(ROSTER[0], st, { kind: "write", detail: "foo.js" }, "en").text, CJK);
    assert.match(battleLine(ROSTER[0], st, { kind: "write", detail: "foo.js" }, "zh-CN").text, CJK);
  }
  const now = 1_700_000_000_000;
  const acc = { windows: [{ label: "5h", used: 25, resets: now + 3_700_000 }, { label: "weekly", used: 60, resets: now + 90_000_000 }] };
  const enG = gauges(acc, now, "en");
  const zhG = gauges(acc, now, "zh-CN");
  assert.doesNotMatch(enG.hp.tip, CJK);
  assert.doesNotMatch(enG.mp.tip, CJK);
  assert.match(zhG.hp.tip, CJK);
  assert.match(zhG.mp.tip, CJK);
  assert.doesNotMatch(until(now + 3_700_000, now, "en"), CJK);
  assert.match(until(now + 3_700_000, now, "zh-CN"), CJK);
});

console.log(`all passed (${ok})`);
