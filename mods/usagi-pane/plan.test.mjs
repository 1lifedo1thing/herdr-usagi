import assert from "node:assert/strict";
import { ROSTER, SCENE_IDS, characterFor, familyOf, frames } from "./lib.js";
import { STAGE } from "./stage.js";
import { plan, pastime } from "./plan.js";

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("roster has 18 characters, 8 scenes, 9 monsters, and 18 signature specials", () => {
  assert.equal(ROSTER.length, 18);
  assert.equal(SCENE_IDS.length, 8);
  assert.equal(Object.keys(STAGE.scenes).length, 8);
  assert.equal(Object.keys(STAGE.monsters).length, 9);
  assert.equal(Object.keys(STAGE.sp.moves).length, 18);
  assert.ok(STAGE.props.ramen, "missing ramen prop");
  assert.ok(STAGE.props.pudding, "missing pudding prop");
  for (const ch of ROSTER) {
    assert.ok(STAGE.chars[ch.id], `missing stage char ${ch.id}`);
    assert.ok(STAGE.sp.chars[ch.id], `missing special art for ${ch.id}`);
    assert.ok(STAGE.sp.moves[ch.id], `missing special move for ${ch.id}`);
    assert.ok(STAGE.sp.title[STAGE.sp.moves[ch.id].name], `missing title banner for ${ch.id}`);
  }
});

test("aliases resolve Chinese/Japanese/English character names", () => {
  assert.equal(characterFor("乌萨奇", {}), "usagi");
  assert.equal(characterFor("栗子馒头", {}), "kurimanju");
  assert.equal(characterFor("狮萨", {}), "shisa");
  assert.equal(characterFor("古本屋", {}), "furuhonya");
  assert.equal(characterFor("乌贼乌萨奇", {}), "usagi-squid");
  assert.equal(characterFor("王冠乌萨奇", {}), "usagi-king");
  assert.equal(characterFor("铠甲先生", {}), "yoroi");
});

test("all 18 characters plan clean 3-wave battles across all 8 scenes and 15 work kinds", () => {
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
    for (const sc of ["starry-meadow", "rou-ramen", "starlight-onsen"]) {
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

console.log(`all passed (${ok})`);
