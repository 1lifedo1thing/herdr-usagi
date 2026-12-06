import assert from "node:assert/strict";
import { tailLines, formatHelpLog, readPrompt, sameAsk, initialChoiceKeys, shouldWizardSubmit, resolveStillBlocked, nextChoiceFallback, reconcileHelpDialogTarget } from "./prompt.js";
import { hasPendingScreenConfirmation, effectiveAgentStatus } from "./party.js";

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("tailLines preserves up to 60 lines without truncating long lines", () => {
  const longLine = "X".repeat(220);
  const text = Array.from({ length: 70 }, (_, i) => (i === 69 ? longLine : `line-${i}`)).join("\n");
  const tail = tailLines(text, 60);
  assert.equal(tail.length, 60);
  assert.equal(tail[0], "line-10");
  assert.equal(tail.at(-1), longLine);
});

test("formatHelpLog outputs pure English by default, merges hook + screen, preserves literal chars, and supports zh-CN", () => {
  const resEn = formatHelpLog({
    address: "t2n",
    who: { ch: { name: "Pajama Usagi" }, space: "music-video", tab: "1", program: "Antigravity" },
    read: { tail: ["Stop hook blocked: <check> & verify", "  detail line 2"], ask: null, error: null },
    hook: { hook: "discipline-stop", event: "Stop", status: "blocked", at: 1700000000000, ms: 32, stdout: '{"decision":"block"}' },
    lang: "en",
  });
  assert.match(resEn.plain, /Hook: discipline-stop \(Stop\)/);
  assert.match(resEn.plain, /--- stdout ---/);
  assert.match(resEn.plain, /--- terminal screen ---/);
  assert.match(resEn.plain, /Stop hook blocked: <check> & verify\n  detail line 2/);
  assert.doesNotMatch(resEn.plain, /[\u4e00-\u9fff]/, "English help log must not contain stray CJK");
  const parsed = JSON.parse(resEn.rawJson);
  assert.equal(parsed.terminal, "t2n");
  assert.equal(parsed.hook.hook, "discipline-stop");

  const resZh = formatHelpLog({
    address: "t2n",
    who: { ch: { name: "Pajama Usagi", zh: "睡衣乌萨奇" }, space: "music-video", tab: "1", program: "Antigravity" },
    read: { tail: ["line A"], ask: null, error: null },
    hook: { hook: "discipline-stop", event: "Stop", status: "blocked", at: 1700000000000, ms: 32, exitCode: 2, detail: "Hook blocked termination" },
    lang: "zh-CN",
  });
  assert.match(resZh.plain, /窗口: 睡衣乌萨奇/);
  assert.match(resZh.plain, /状态: 被拦截 · 32ms · 退出码 2/);
  assert.match(resZh.plain, /说明: Hook 拦截了操作/);
  assert.match(resZh.plain, /--- 终端屏幕日志 ---/);

  const resZhErr = formatHelpLog({
    address: "t2n",
    who: { ch: { name: "Usagi", zh: "乌萨奇" }, space: "s", tab: "1" },
    read: { tail: [], ask: null, error: "timeout" },
    hook: null,
    lang: "zh-CN",
  });
  assert.match(resZhErr.plain, /--- 错误 ---/);
});

test("readPrompt parses multi-step wizard tabs and multi-select checkboxes with prev/next/submit controls", () => {
  const wizardScreen = [
    "──────────────────────────────────────────────",
    "←  ☑ Theme   ☐ Layout   ☐ Confirm   ✓ Submit  →",
    "Which panels should be enabled?",
    "❯ 1. [✔] Quota panel",
    "  2. [ ] Hooks panel",
    "  3. [ ] History panel",
    "  Submit",
    "Space to toggle · ←/→ to switch questions · Enter to submit",
  ].join("\n");
  const ask = readPrompt(wizardScreen);
  assert.ok(ask, "wizard multi-select prompt should parse");
  assert.equal(ask.multi, true);
  assert.equal(ask.toggleable, true);
  assert.equal(ask.options.length, 3);
  assert.equal(ask.options[0].checked, true);
  assert.equal(ask.options[1].checked, false);
  assert.ok(ask.wizard, "wizard metadata should be detected");
  assert.equal(ask.wizard.total, 4);
  assert.equal(ask.wizard.currentIndex, 1);
  assert.equal(ask.wizard.canPrev, true);
  assert.equal(ask.wizard.canNext, true);
  assert.equal(ask.wizard.hasSubmit, true);

  const stepCounterScreen = [
    "Question 2 of 3",
    "Choose deployment target",
    "❯ 1. Local only",
    "  2. Cloud staging",
    "← Previous · Next →",
  ].join("\n");
  const ask2 = readPrompt(stepCounterScreen);
  assert.ok(ask2?.wizard);
  assert.equal(ask2.wizard.currentIndex, 1);
  assert.equal(ask2.wizard.total, 3);
  assert.equal(ask2.wizard.canPrev, true);
  assert.equal(ask2.wizard.canNext, true);
});

test("readPrompt does not misclassify a numbered user draft inside a ruled input box as a choice prompt", () => {
  const draftInInputBox = [
    "Here is my previous response explaining the plan.",
    "──────────────────────────────────────────────",
    "> 1. First follow-up item in user draft",
    "  2. Second follow-up item in user draft",
    "──────────────────────────────────────────────",
    "? for shortcuts   ● 1 running   auto · Gemini 4 Neon",
  ].join("\n");
  assert.equal(readPrompt(draftInInputBox), null, "numbered draft inside input box must not parse as a choice prompt");
});

test("initialChoiceKeys sends enter immediately for already-selected option and direct key/arrows otherwise", () => {
  const ask = {
    selected: 0,
    multi: false,
    options: [
      { n: 1, label: "Yes, run command", shortcut: "y", free: false },
      { n: 2, label: "Yes, always", shortcut: "a", free: false },
      { n: 10, label: "Tenth option", shortcut: null, free: false },
    ],
  };
  assert.deepEqual(initialChoiceKeys(ask, 0, false), ["enter"]);
  assert.deepEqual(initialChoiceKeys(ask, 0, true), ["enter"]);
  assert.deepEqual(initialChoiceKeys(ask, 1, false), ["2"]);
  assert.deepEqual(initialChoiceKeys(ask, 1, true), ["a"]);
  assert.deepEqual(initialChoiceKeys(ask, 2, false), ["down", "down"]);
});

test("shouldWizardSubmit, resolveStillBlocked, and nextChoiceFallback guard single-select wizards, unreported agents, and fast-poll timing", () => {
  // Blocker #3: single-select wizard Step 1 with a later Submit tab must NOT submit Step 1 via wizardNav
  const singleStepWiz = {
    multi: false,
    wizard: {
      currentIndex: 0,
      hasSubmit: true,
      submitSelected: false,
      steps: [{ title: "Theme", isSubmit: false }, { title: "Submit", isSubmit: true }],
    },
  };
  assert.equal(shouldWizardSubmit(singleStepWiz), false);
  assert.equal(shouldWizardSubmit({ ...singleStepWiz, wizard: { ...singleStepWiz.wizard, currentIndex: 1 } }), true);
  assert.equal(shouldWizardSubmit({ ...singleStepWiz, wizard: { ...singleStepWiz.wizard, submitSelected: true } }), true);
  assert.equal(shouldWizardSubmit({ multi: true, wizard: null }), true);

  // Blocker #2: unreported agent with status: null must resolve to null (unknown), never false
  assert.equal(resolveStillBlocked({ address: "t9", status: null, unreported: true }, null), null);
  assert.equal(resolveStillBlocked({ address: "t9", status: null, unreported: true }, "blocked"), true);
  assert.equal(resolveStillBlocked({ address: "t9", status: "working" }, null), false);
  assert.equal(resolveStillBlocked(null, null), null);

  // Blocker #1: fallback keystrokes must NOT fire during early fast polls (< 340ms)
  const promptStillUp = { answerable: true, selected: 0 };
  assert.equal(nextChoiceFallback({ elapsedMs: 90, next: promptStillUp, targetIndex: 0, key: "1", sentEnterFirst: true, nudged: false, triedKeyFallback: false, entered: true }), null);
  assert.equal(nextChoiceFallback({ elapsedMs: 200, next: promptStillUp, targetIndex: 1, key: "2", sentEnterFirst: false, nudged: false, triedKeyFallback: true, entered: false }), null);
  // Once >= 340ms elapsed, safe fallback triggers with double-check flag where required
  assert.deepEqual(
    nextChoiceFallback({ elapsedMs: 340, next: promptStillUp, targetIndex: 0, key: "1", sentEnterFirst: true, nudged: false, triedKeyFallback: false, entered: true }),
    { kind: "key", keys: ["1"], needsDoubleCheck: true },
  );
  assert.deepEqual(
    nextChoiceFallback({ elapsedMs: 340, next: promptStillUp, targetIndex: 1, key: "2", sentEnterFirst: false, nudged: false, triedKeyFallback: true, entered: false }),
    { kind: "nudge", keys: ["down"], needsDoubleCheck: false },
  );
  assert.deepEqual(
    nextChoiceFallback({ elapsedMs: 560, next: { answerable: true, selected: 1 }, targetIndex: 1, key: "2", sentEnterFirst: false, nudged: true, triedKeyFallback: true, entered: false }),
    { kind: "enter", keys: ["enter"], needsDoubleCheck: true },
  );
});

test("sameAsk stays stable across scrollback width changes & live spinner lines, and supports Gemini ● marker", () => {
  const promptLines = [
    "──────────────────────────────────────────────",
    "⠋ Waiting 12s · 45.2 t/s",
    "Edit file src/app.js",
    "Do you want to proceed?",
    "❯ 1. Yes",
    "  2. No",
  ];
  const withWideScrollback = ["X".repeat(180), ...Array(90).fill("older prose"), ...promptLines].join("\n");
  const promptOnly = [
    "──────────────────────────────────────────────",
    "⠙ Waiting 1m 05s · 41.0 t/s",
    "Edit file src/app.js",
    "Do you want to proceed?",
    "❯ 1. Yes",
    "  2. No",
  ].join("\n");
  const a1 = readPrompt(withWideScrollback);
  const a2 = readPrompt(promptOnly);
  assert.ok(a1 && a2);
  assert.equal(sameAsk(a1, a2), true, "scrollback width and live spinner/timer lines must not cause false question-changed errors");

  const geminiPrompt = [
    "Allow tool execution?",
    "● 1. Allow once",
    "  2. Allow always",
    "  3. Cancel",
  ].join("\n");
  const gAsk = readPrompt(geminiPrompt);
  assert.ok(gAsk, "Gemini CLI single-selected ● prompt should parse");
  assert.equal(gAsk.selected, 0);
  assert.equal(gAsk.options.length, 3);

  const proseDots = [
    "Summary:",
    "● 1. First bullet",
    "● 2. Second bullet",
  ].join("\n");
  assert.equal(readPrompt(proseDots), null, "prose bullets where multiple lines start with ● must be rejected");
});

test("reconcileHelpDialogTarget keeps blocked target until confirmed, closes or switches in 0ms on confirmation, and protects typing & empty board", () => {
  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: "t2",
      pinned: "t2",
      pinnedBlocked: true,
      queue: ["t2"],
      userTyping: false,
      stillBlocked: true,
    }),
    { action: "keep", nextTarget: "t2", nextPinned: "t2" },
  );

  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: "t2",
      pinned: "t2",
      pinnedBlocked: true,
      queue: [],
      userTyping: false,
      stillBlocked: false,
    }),
    { action: "dismiss", nextTarget: null, nextPinned: null },
  );

  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: "t2",
      pinned: "t2",
      pinnedBlocked: true,
      queue: ["t3"],
      userTyping: false,
      stillBlocked: false,
    }),
    { action: "switch", nextTarget: "t3", nextPinned: null },
  );

  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: "t2",
      pinned: "t2",
      pinnedBlocked: true,
      queue: [],
      userTyping: true,
      stillBlocked: false,
    }),
    { action: "keep", nextTarget: "t2", nextPinned: "t2" },
  );

  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: null,
      pinned: null,
      pinnedBlocked: false,
      queue: [],
      userTyping: false,
      stillBlocked: false,
    }),
    { action: "keep", nextTarget: null, nextPinned: null },
  );
  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: null,
      pinned: null,
      pinnedBlocked: false,
      queue: ["t5"],
      userTyping: false,
      stillBlocked: false,
    }),
    { action: "switch", nextTarget: "t5", nextPinned: null },
  );

  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: "t9",
      pinned: "t9",
      pinnedBlocked: false,
      queue: [],
      userTyping: false,
      stillBlocked: false,
    }),
    { action: "keep", nextTarget: "t9", nextPinned: "t9" },
  );
});

test("party.js syncs hasPendingScreenConfirmation and effectiveAgentStatus into usagi-help for unfocused reply/cancel settlement", () => {
  const canceledToPrompt = "Canceled.\n────────────────────────────────────────\n>\n────────────────────────────────────────\n? for shortcuts";
  const nextConfirm = "Do you want to proceed?\n❯ 1. Yes\n  2. No";
  assert.equal(hasPendingScreenConfirmation(canceledToPrompt), false);
  assert.equal(hasPendingScreenConfirmation(nextConfirm), true);
  assert.equal(effectiveAgentStatus("t3m", "blocked", 65, { t3m: "65" }), "idle");
  assert.equal(effectiveAgentStatus("t3m", "blocked", 66, { t3m: "65" }), "blocked");
});

console.log(`all passed (${ok})`);
