import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FONT_VERSION, DEFAULT_PROTAGONIST, GROUPS, ROSTER, SCENE_IDS, character, protagonistOf, orderedRoster, characterFor, canCommitParty, settle, familyOf, frames, layered, detectScreenHook, hasPendingScreenConfirmation, isHelpDialogOpenOrArmed, mergeHelpOpenState, reconcileSettledHelp, effectiveAgentStatus, effectiveGroupStatus, partyFor, backdrop, charName, charRole, actingLabel, battleLine, gauges, until } from "./lib.js";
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
  for (let pick = 0; pick < 16; pick++) {
    for (const sc of ["starry-meadow", "autumn-camp", "starlight-onsen", "siren-cove", "grand-banquet", "sakura-parade"]) {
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

test("hasPendingScreenConfirmation distinguishes real confirmation/choice prompts from finished Antigravity/Claude answers", () => {
  // Real Antigravity finished screen (with numbered prose bullets above AND `1 artifact · /artifact to review` + empty `>` box) -> NOT pending confirmation!
  const agyFinished = [
    "  3. Review & Risks",
    "  1. First summary item",
    "  2. Second summary item",
    "                                                1 artifact · /artifact to review",
    "────────────────────────────────────────────────────────────────────────────────",
    ">",
    "────────────────────────────────────────────────────────────────────────────────",
    "? for shortcuts         ● 1 运行中   111 t/s | 4.3s | 上下文 51%         auto · Gemini 4",
  ].join("\n");
  assert.equal(hasPendingScreenConfirmation(agyFinished), false);

  // Finished answer where user also typed a numbered draft inside `>` box -> NOT pending confirmation
  const draftInBox = [
    "All checks passed.",
    "────────────────────────",
    "> 1. check login",
    "  2. check logout",
    "────────────────────────",
  ].join("\n");
  assert.equal(hasPendingScreenConfirmation(draftInBox), false);

  // Claude Code / Codex permission prompt (`❯ 1. Yes / 2. No`) -> IS pending confirmation (must keep HELP!)
  const claudePerm = [
    "────────────────────────────",
    " Bash command",
    "   git push origin main",
    " Do you want to proceed?",
    " ❯ 1. Yes",
    "   2. Yes, and don't ask again",
    "   3. No, and tell Claude what to do differently (esc)",
    " Esc to cancel · Tab to amend",
  ].join("\n");
  assert.equal(hasPendingScreenConfirmation(claudePerm), true);

  // Multi-select wizard (`[ ]` / `☐`) -> IS pending confirmation
  const multiWizard = [
    "☐ Scope  ☐ Output  ✓ Submit",
    "Which targets should we build?",
    "  1. [x] macOS",
    "  2. [ ] Windows",
    "Space to toggle · Enter to submit",
  ].join("\n");
  assert.equal(hasPendingScreenConfirmation(multiWizard), true);

  // Inline `[y/n]` confirmation without numbered options -> IS pending confirmation
  const ynPrompt = "Apply migration to database now? [y/n]: ";
  assert.equal(hasPendingScreenConfirmation(ynPrompt), true);

  // Boxed & ruled `[y/n]` confirmations (bottom border rule has empty slice below it) -> MUST stay pending confirmation!
  const boxedYn = "╭──────────────────────────────────────────╮\n│ Allow command git push --force? [y/n]    │\n╰──────────────────────────────────────────╯";
  const ruledYn = "────────────────────────────────────────────\nDo you want to proceed? [y/n]\n────────────────────────────────────────────";
  assert.equal(hasPendingScreenConfirmation(boxedYn), true);
  assert.equal(hasPendingScreenConfirmation(ruledYn), true);

  // Unnumbered vertical cursor menus (`❯ Yes / No`, `> Allow / Deny`) and horizontal TUI button bars -> MUST stay pending confirmation!
  assert.equal(hasPendingScreenConfirmation("Run `rm -rf build`?\n❯ Yes\n  No"), true);
  assert.equal(hasPendingScreenConfirmation("Execute bash script?\n> Allow\n  Deny"), true);
  assert.equal(hasPendingScreenConfirmation("╭─ Tool Permission ──────────────────────╮\n│ Execute `bash -c \"deploy.sh\"`?         │\n│   [ Allow ]    [ Always ]    [ Deny ]  │\n╰────────────────────────────────────────╯"), true);

  // Unknown non-chat-box screen (e.g. password/passphrase prompt without ordinary `>` box) -> conservative true!
  assert.equal(hasPendingScreenConfirmation("Enter passphrase for key '/Users/demo/.ssh/id_ed25519':"), true);

  // Boxed single-select menu where question sits ABOVE `╭────╮` (with or without footer nav hints) -> MUST stay pending confirmation!
  const boxedAboveQ = [
    "Which database adapter should we use?",
    "╭────────────────────────────────────╮",
    "│ ❯ 1. PostgreSQL (Recommended)      │",
    "│   2. SQLite                        │",
    "╰────────────────────────────────────╯",
    "↑/↓ Navigate · Enter to confirm · Esc to cancel",
  ].join("\n");
  const boxedAboveQNoFooter = boxedAboveQ.split("\n").slice(0, -1).join("\n");
  assert.equal(hasPendingScreenConfirmation(boxedAboveQ), true);
  assert.equal(hasPendingScreenConfirmation(boxedAboveQNoFooter), true);

  // Unclosed divider above numbered options with an earlier Markdown rule + `>` blockquote in scrollback -> MUST stay pending confirmation!
  const unclosedDivWithQuote = [
    "────────────────────────",
    "> Note: deployment target",
    "Which target?",
    "────────────────────────",
    "❯ 1. Staging",
    "  2. Production",
  ].join("\n");
  assert.equal(hasPendingScreenConfirmation(unclosedDivWithQuote), true);

  // Finished Antigravity screen with a subagent status bar BELOW the `>` prompt box + English footer + block cursor `>█` -> NOT pending confirmation!
  const agyWithSubagentBox = [
    "Completed all tasks.",
    "────────────────────────────────────────",
    ">█",
    "────────────────────────────────────────",
    "  ● Agent(Settled HELP Reviewer)",
    "────────────────────────────────────────",
    "?   ● 1 running   98 t/s | context 42%   auto · Gemini 4",
  ].join("\n");
  assert.equal(hasPendingScreenConfirmation(agyWithSubagentBox), false);

  // Finished Antigravity screens whose assistant prose ABOVE the closed `────\n>\n────` box contains checklists,
  // polite questions, `[y/n]`, `[ Allow ] [ Deny ]`, bulleted numbered summaries, or mentions hooks/`esc to interrupt` -> NOT pending confirmation!
  const agyTailBox = [
    "                                                      1 artifact · /artifact to review",
    "──────────────────────────────────────────────────────────────────────────────────────",
    ">",
    "──────────────────────────────────────────────────────────────────────────────────────",
    "? for shortcuts   ● 1 运行中   111 t/s | 上下文 51%   auto · Gemini 4",
  ].join("\n");
  assert.equal(hasPendingScreenConfirmation(`All done! Would you like to commit and push these changes?\n${agyTailBox}`), false);
  assert.equal(hasPendingScreenConfirmation(`Summary:\n1. [x] Unit tests passed\n2. [ ] Live GUI click requires human verification\n${agyTailBox}`), false);
  assert.equal(hasPendingScreenConfirmation(`- Handled inline [y/n] and [ Allow ] [ Deny ] prompts conservatively.\n${agyTailBox}`), false);
  assert.equal(hasPendingScreenConfirmation(`● 1. Updated mods/usagi-party/lib.js\n  2. Updated mods/usagi-party/main.js\n${agyTailBox}`), false);
  assert.equal(hasPendingScreenConfirmation(`- Fixed false match on Stop hook blocked termination and esc to interrupt in prose.\n${agyTailBox}`), false);

  // Boxed unnumbered cursor menus (single-word `Yes/No`, multi-word `Yes, run command / No, cancel`, and domain-noun single-selects) -> MUST stay pending confirmation!
  const boxedUnnumCursor = [
    "Allow `rm -rf dist`?",
    "╭────────────────────────╮",
    "│ ❯ Yes                  │",
    "│   No                   │",
    "╰────────────────────────╯",
  ].join("\n");
  const boxedMultiWordUnnum = [
    "Allow `rm -rf dist`?",
    "╭──────────────────────────╮",
    "│ ❯ Yes, run command       │",
    "│   No, cancel             │",
    "╰──────────────────────────╯",
  ].join("\n");
  const boxedDomainSelect = [
    "Select environment:",
    "╭────────────────────────╮",
    "│ ❯ Staging              │",
    "│   Production           │",
    "╰────────────────────────╯",
  ].join("\n");
  const ruledModelSelect = [
    "Which model do you want to use?",
    "────────────────────────",
    "❯ Claude Sonnet 4.6",
    "  Claude Opus 4.6",
    "────────────────────────",
  ].join("\n");
  assert.equal(hasPendingScreenConfirmation(boxedUnnumCursor), true);
  assert.equal(hasPendingScreenConfirmation(boxedMultiWordUnnum), true);
  assert.equal(hasPendingScreenConfirmation(boxedDomainSelect), true);
  assert.equal(hasPendingScreenConfirmation(ruledModelSelect), true);

  // Ruled & boxed `>` confirmation/single-select menus and 0-indent `○` radio siblings -> MUST stay pending confirmation!
  assert.equal(hasPendingScreenConfirmation("Do you want to proceed?\n────────────────────────────────────────\n> 1. Yes\n  2. No\n────────────────────────────────────────"), true);
  assert.equal(hasPendingScreenConfirmation("Run command `npm test`?\n────────────────────────────────────────\n> 1. Yes, run command\n  2. No, cancel\n────────────────────────────────────────"), true);
  assert.equal(hasPendingScreenConfirmation("Which database should we use?\n────────────────────────────────────────\n> 1. PostgreSQL\n  2. SQLite\n────────────────────────────────────────"), true);
  assert.equal(hasPendingScreenConfirmation("Select environment:\n────────────────────────────────────────\n> Staging\n  Production\n────────────────────────────────────────"), true);
  assert.equal(hasPendingScreenConfirmation("Do you want to proceed?\n╭────────────────────────────────────────╮\n│ > Staging                              │\n│   Production                           │\n╰────────────────────────────────────────╯"), true);
  assert.equal(hasPendingScreenConfirmation("Select environment:\n╭────────────────────────╮\n│ ❯ Staging              │\n│ ○ Production           │\n╰────────────────────────╯"), true);

  // Chinese & `? `-prefixed confirmation/choice prompts (full-width `：`, no ASCII `\b` after CJK, CJK button bars) -> MUST stay pending confirmation!
  assert.equal(hasPendingScreenConfirmation("请选择部署环境：\n────────────────────\n> 1. 测试环境\n  2. 生产环境\n────────────────────"), true);
  assert.equal(hasPendingScreenConfirmation("请选择部署环境：\n────────────────────\n> 测试环境\n  生产环境\n────────────────────"), true);
  assert.equal(hasPendingScreenConfirmation("? 确认一下要删的范围：\n────────────────────\n> 1. 全部清空\n  2. 只删视频\n────────────────────"), true);
  assert.equal(hasPendingScreenConfirmation("是否继续执行？\n────────────────────\n> 是\n  否\n────────────────────"), true);
  assert.equal(hasPendingScreenConfirmation("要执行该命令吗？\n────────────────────\n> 1. 允许本次执行\n  2. 拒绝并取消\n────────────────────"), true);
  assert.equal(hasPendingScreenConfirmation("是否允许执行？\n❯ 是"), true);
  assert.equal(hasPendingScreenConfirmation("╭─ 权限确认 ─────────────╮\n│   [ 允许 ]    [ 拒绝 ] │\n╰────────────────────────╯"), true);

  // Bare Chinese user prose drafts (`是不是...`, `确认一下这个逻辑`) MUST NOT be mistaken for confirmation options!
  assert.equal(hasPendingScreenConfirmation("Done.\n❯ 是不是这里有问题"), false);
  assert.equal(hasPendingScreenConfirmation("Done.\n> 确认一下这个逻辑"), false);

  // Claude Code / Antigravity / OpenCode idle & draft boxes with `⏵⏵ auto mode`, `⏸ plan mode`, `• 1 运行中`, and rounded `> draft` -> NOT pending confirmation!
  const claudeAutoFooter = [
    "※ recap: 已推送",
    "──────────────────────────────────────────────────────────────",
    "❯",
    "──────────────────────────────────────────────────────────────",
    "  ⏵⏵ auto mode on (shift+tab to cycle)",
  ].join("\n");
  const claudePlanFooter = [
    "Done.",
    "──────────────────────────────────────────────────────────────",
    "❯ fix footer height",
    "──────────────────────────────────────────────────────────────",
    "  ⏸ plan mode on (shift+tab to cycle)",
  ].join("\n");
  const roundedUserDraft = [
    "╭──────────────────────────────────────────────╮",
    "│ > add rotating pixel highlight border        │",
    "╰──────────────────────────────────────────────╯",
  ].join("\n");
  const agyBulletFooterMultilineDraft = [
    "按这个方案改好同步并推送吗？",
    "────────────────────────────────────────────────────────",
    "> 上述的修改非常之多,可能设计到了未知的bug",
    "  UI交互的bug; 功能用量查询的bug",
    "────────────────────────────────────────────────────────",
    "• 1 运行中  47.2 t/s | 上下文 70%  auto · Gemini 4 Neon",
  ].join("\n");
  assert.equal(hasPendingScreenConfirmation(claudeAutoFooter), false);
  assert.equal(hasPendingScreenConfirmation(claudePlanFooter), false);
  assert.equal(hasPendingScreenConfirmation(roundedUserDraft), false);
  assert.equal(hasPendingScreenConfirmation(agyBulletFooterMultilineDraft), false);

  // Active streaming spinner immediately above a closed `────\n>\n────` composer box (including multi-line step checklist under Braille spinner) -> MUST stay pending (working)!
  const streamingAboveBox = [
    "✻ Thinking… (esc to interrupt)",
    "────────────────────────────────────────",
    ">",
    "────────────────────────────────────────",
  ].join("\n");
  const streamingWithStepsAboveBox = [
    "⢿  2/5 steps · Running command... 9s    1 artifact · /artifact to review",
    "  ⎿  ✓ Step one",
    "     ✓ Step two",
    "     ● Step three",
    "     ○ Step four",
    "     ○ Step five",
    "────────────────────────────────────────",
    ">",
    "────────────────────────────────────────",
  ].join("\n");
  assert.equal(hasPendingScreenConfirmation(streamingAboveBox), true);
  assert.equal(hasPendingScreenConfirmation(streamingWithStepsAboveBox), true);

  // Active Stop hook block -> IS pending confirmation
  const hookBlocked = "Stop hook blocked termination: [DISCIPLINE_CHECK] missing test";
  assert.equal(hasPendingScreenConfirmation(hookBlocked), true);

  // Empty screen or actively streaming spinner -> conservative true (never prematurely settle)
  assert.equal(hasPendingScreenConfirmation("   \n  "), true);
  assert.equal(hasPendingScreenConfirmation("✻ Thinking… (esc to interrupt)"), true);
});

test("effectiveAgentStatus, effectiveGroupStatus, and partyFor downgrade settled blocked turns and re-arm on seq change", () => {
  const settled = { t3m: "65", tUnrep: "*" };
  assert.equal(effectiveAgentStatus("t3m", "blocked", 65, settled), "idle");
  // Next turn increments seq 65 -> 66: MUST re-alert as blocked immediately!
  assert.equal(effectiveAgentStatus("t3m", "blocked", 66, settled), "blocked");
  assert.equal(effectiveAgentStatus("tOther", "blocked", 65, settled), "blocked");
  assert.equal(effectiveAgentStatus("t3m", "working", 65, settled), "working");
  assert.equal(effectiveAgentStatus("tUnrep", "blocked", null, settled), "idle");

  // Group status for tabs/spaces: downgrades when all blocked agents in group are settled, keeps blocked if another agent is still blocked
  assert.equal(effectiveGroupStatus("blocked", [{ address: "t3m", status: "blocked", seq: 65 }], settled), "idle");
  assert.equal(effectiveGroupStatus("blocked", [
    { address: "t3m", status: "blocked", seq: 65 },
    { address: "t2j", status: "working", seq: 10 },
  ], settled), "working");
  assert.equal(effectiveGroupStatus("blocked", [
    { address: "t3m", status: "blocked", seq: 65 },
    { address: "t99", status: "blocked", seq: 3 },
  ], settled), "blocked");
  // Unrelated tab/space whose `"blocked"` came from a non-agents() source (empty groupAgents or no settled member) MUST preserve `"blocked"`!
  assert.equal(effectiveGroupStatus("blocked", [], settled), "blocked");
  assert.equal(effectiveGroupStatus("blocked", [{ address: "t2j", status: "idle", seq: 10 }], settled), "blocked");

  // partyFor honors settledHelp for pane headers and battle stage
  const members = partyFor(
    [{ pane: "p1", terminal: "t3m", tab: "tb1", status: "blocked" }],
    [{ address: "t3m", tab: "tb1", status: "blocked", seq: 65 }],
    {},
    {},
    "p1",
    4,
    DEFAULT_PROTAGONIST,
    settled,
  );
  assert.equal(members[0].st, "idle");

  // `isHelpDialogOpenOrArmed` & `mergeHelpOpenState` protect mouse_down -> mouse_up window activation, preserve active open+nonce, and auto-expire if drag-cancelled
  assert.equal(isHelpDialogOpenOrArmed(null, 1000), false);
  assert.equal(isHelpDialogOpenOrArmed({ open: true }, 1000), true);
  assert.equal(isHelpDialogOpenOrArmed({ open: false, armUntil: 1500 }, 1000), true);
  assert.equal(isHelpDialogOpenOrArmed({ open: false, armUntil: 1500 }, 1500), false);

  const armedClosed = mergeHelpOpenState(null, { armUntil: 1800, terminal: "t3m" }, 1000);
  assert.deepEqual(armedClosed, { open: false, nonce: null, armUntil: 1800, terminal: "t3m", at: 1000 });
  assert.equal(isHelpDialogOpenOrArmed(armedClosed, 1200), true);
  assert.equal(isHelpDialogOpenOrArmed(armedClosed, 1900), false);

  // Arming `on_mouse_down` while an existing `usagi-help` dialog is ALREADY open MUST preserve `open: true` and `nonce` even after 800ms!
  const alreadyOpen = { open: true, nonce: "n-1", armUntil: 0, terminal: "t2h", at: 900 };
  const armedOverOpen = mergeHelpOpenState(alreadyOpen, { armUntil: 1800, terminal: "t3m" }, 1000);
  assert.equal(armedOverOpen.open, true);
  assert.equal(armedOverOpen.nonce, "n-1");
  assert.equal(isHelpDialogOpenOrArmed(armedOverOpen, 2500), true);

  // Cross-mod `reconcileSettledHelp`: `UsagiHelp` writes `shared("usagi.settledHelp")` while `UsagiParty.settledHelp` is `{}` -> MUST absorb without clobbering!
  const rawBlocked65 = [{ address: "t3m", status: "blocked", seq: 65 }, { address: "t2h", status: "blocked", seq: 109 }];
  const fromHelp = reconcileSettledHelp({}, { t3m: "65" }, rawBlocked65);
  assert.deepEqual(fromHelp.settled, { t3m: "65" });
  assert.equal(fromHelp.sharedChanged, false);
  assert.equal(effectiveAgentStatus("t3m", "blocked", 65, fromHelp.settled), "idle");

  // Concurrent `runFastProbe` patch preserves external `UsagiHelp` settlement while adding/removing probed addr
  const mergedProbe = reconcileSettledHelp({}, { t3m: "65" }, rawBlocked65, { t2h: "109" });
  assert.deepEqual(mergedProbe.settled, { t3m: "65", t2h: "109" });
  assert.equal(mergedProbe.sharedChanged, true);

  const clearedProbe = reconcileSettledHelp(mergedProbe.settled, mergedProbe.settled, rawBlocked65, { t2h: null });
  assert.deepEqual(clearedProbe.settled, { t3m: "65" });

  // Pruning when `seq` advances (65 -> 66) or `status !== "blocked"`, while preserving `docked: true` (`seq: null, tok: "*"`)
  const dockedPreserved = reconcileSettledHelp({}, { tDock: "*" }, [{ address: "tDock", status: "blocked", seq: null, docked: true }]);
  assert.deepEqual(dockedPreserved.settled, { tDock: "*" });
  const nextTurnPrune = reconcileSettledHelp({ t3m: "65", t2h: "109" }, { t3m: "65", t2h: "109" }, [
    { address: "t3m", status: "blocked", seq: 66 },
    { address: "t2h", status: "working", seq: 109 },
  ]);
  assert.deepEqual(nextTurnPrune.settled, {});
  assert.deepEqual(nextTurnPrune.prunedAddrs.sort(), ["t2h", "t3m"]);
  assert.equal(nextTurnPrune.sharedChanged, true);
});

test("idle characters genuinely rest in camp (training, flowers, daytime sleep) and stay resting on the sidelines during sibling battles", () => {
  const restFrames = new Set(frames("rest", false).list);
  const restLeftFrames = new Set(frames("rest_l", false).list);
  const swingFrames = new Set(STAGE.battle.swing.cps.map((cp) => String.fromCodePoint(cp)));
  const castFrames = new Set(frames("cast", false).list);

  // 1. Daytime pastimes include `"sleep"` so daytime idle tabs also nap by the campfire
  const dayActivities = new Set();
  for (let pick = 0; pick < 12; pick++) dayActivities.add(pastime("starry-meadow", false, pick));
  assert.ok(dayActivities.has("sleep"), "daytime camp pastimes must include sleep/rest");

  // 2. Idle Usagi in `"training"` & `"flowers"` uses `"rest"` frames and NEVER swings weapons or casts spells
  const usagi = character("usagi");
  const chiikawa = character("chiikawa");
  for (let pick = 0; pick < 12; pick++) {
    const act = pastime("starry-meadow", false, pick);
    if (act !== "training" && act !== "flowers") continue;
    const sc = plan([{ ch: usagi, st: "idle", anim: "rest", own: true, key: "p0" }], "starry-meadow", false, 512, pick);
    const usagiItems = sc.items.filter((it) => it.family?.includes("Usagi") && !it.family.includes("Props") && !it.family.includes("Fx"));
    assert.ok(usagiItems.length > 0);
    for (const it of usagiItems) {
      for (const g of it.frames) {
        assert.ok(!swingFrames.has(g), `idle character must not swing weapons in ${act}`);
        assert.ok(!castFrames.has(g), `idle character must not cast spells in ${act}`);
        assert.ok(restFrames.has(g) || restLeftFrames.has(g), `expected rest frame in ${act}`);
      }
    }
  }

  // 3. Multi-pane battle where Chiikawa is `working` (`git` rally) and Usagi is `idle`:
  // Usagi stays in `"rest"` pose at home across ALL battle steps (never charges in rally, never gets attacked/hurt)
  const mixed = [
    { ch: chiikawa, st: "working", anim: "git", own: false, key: "pWork", kinds: ["git", "write"] },
    { ch: usagi, st: "idle", anim: "rest", own: true, key: "pIdle", kinds: ["rest"] },
  ];
  const bat = plan(mixed, "starry-meadow", false, 512, 2);
  assert.equal(bat.mode, "battle");
  const usagiFam = familyOf(usagi);
  const usagiBoxes = bat.items.filter((it) => it.family === usagiFam);
  assert.equal(usagiBoxes.length, 1, "idle member should remain in a single stationary resting box");
  for (const g of usagiBoxes[0].frames) {
    if (g === " ") continue;
    assert.ok(restFrames.has(g), "idle member in multi-pane battle must stay in rest animation");
  }
  // 4. Plain non-agent shell panes (`st: null`) ALSO rest genuinely across camp pastimes (sleep, training, flowers, reading) and mixed battles!
  const writeFrames = new Set(frames("write", false).list);
  for (let pick = 0; pick < 12; pick++) {
    const act = pastime("starry-meadow", false, pick);
    const sc = plan([{ ch: usagi, st: null, anim: "stand", own: true, key: "pShell" }], "starry-meadow", false, 512, pick);
    const usagiItems = sc.items.filter((it) => it.family === usagiFam);
    assert.ok(usagiItems.length > 0);
    for (const it of usagiItems) {
      for (const g of it.frames) {
        assert.ok(!swingFrames.has(g), `plain shell (st=null) must not swing weapons in ${act}`);
        assert.ok(!castFrames.has(g), `plain shell (st=null) must not cast spells in ${act}`);
        assert.ok(!writeFrames.has(g), `plain shell (st=null) must not play write work animation in ${act}`);
        if (act === "sleep" || act === "training" || act === "flowers" || act === "reading") {
          assert.ok(restFrames.has(g) || restLeftFrames.has(g), `plain shell (st=null) must rest in ${act}`);
        }
      }
    }
  }
  const mixedWithShell = [
    { ch: chiikawa, st: "working", anim: "git", own: false, key: "pWork", kinds: ["git", "write"] },
    { ch: usagi, st: null, anim: "stand", own: true, key: "pShell", kinds: ["stand"] },
  ];
  const batShell = plan(mixedWithShell, "starry-meadow", false, 512, 2);
  const shellBoxes = batShell.items.filter((it) => it.family === usagiFam);
  assert.equal(shellBoxes.length, 1);
  for (const g of shellBoxes[0].frames) {
    if (g === " ") continue;
    assert.ok(restFrames.has(g), "plain shell companion in multi-pane battle must stay in rest animation");
  }
});

console.log(`all passed (${ok})`);
