import assert from "node:assert/strict";
import {
  detectUnsentDraft,
  mergeCarriedDrafts,
  summarizeDrafts,
  flashTargetsForAgent,
  pickNextDraftAgent,
  shouldExpandSquadCard,
  applySingleDraftUpdate,
  pruneFlashTargets,
  FAST_PROBE_ACTIVE_MS,
  FAST_PROBE_IDLE_MS,
  FAST_PROBE_BACKOFF_STREAK,
  nextFocusedProbeDelayMs,
  shouldAcceptDraftProbe,
  mergeDraftResultsWithSeq,
  idleAgentScanSig,
  shouldScanIdleAgent,
} from "./draft.js";

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("detects real Antigravity unsent draft including when a running subagent box sits underneath", () => {
  const agyIdleDraft = [
    "• 已查：git diff main",
    "──────────────────────────────────────────────────────────────",
    "> /usage█",
    "──────────────────────────────────────────────────────────────",
    "?   ● 1 运行中   53.4 t/s | 29.9s | 上下文 31% | auto · Gemini 4 Neon",
  ].join("\n");
  const d1 = detectUnsentDraft(agyIdleDraft, "idle");
  assert.deepEqual(d1, { text: "/usage", preview: "/usage" });

  const agyWithSubagentBox = [
    "⢿  Running command... 6s",
    "─────────────────────────────────────────────────────────",
    "> 1.增加查看用量的选择,可以勾选不看谁",
    "─────────────────────────────────────────────────────────",
    "  ● Agent(phaseab-final-readonly-reviewer: Final Phase...",
    "─────────────────────────────────────────────────────────",
    "?  ● 1 运行中 · 1 子   上下文 39%   auto · Gemini 4 Neon",
  ].join("\n");
  const d2 = detectUnsentDraft(agyWithSubagentBox, "working");
  assert.equal(d2?.text, "1.增加查看用量的选择,可以勾选不看谁");
  const agyMultiLineDraft = [
    "  ▸ 1.用量页面增加,可以勾选... (alt+m to send immediately)",
    "────────────────────────────────────────────────────────",
    "> 上述的修改非常之多,大多数都是途中补充的.现在我需要你做",
    "  严格的验收:查看是否有冲突的地方 以及切换的bug,",
    "  UI交互的bug; 功能用量查询的bug,hook的bug,点击",
    "  SQUAD的yaha区域的弹窗是否有bug;",
    "  性能优化是否已经到位了? 是否有屎山代码堆叠?",
    "  这些问题我需要你做严格的验收?",
    "  我希望你定制详细的检查计划,随后自动进行全方位的验收工",
    "  作;",
    "  检查是否因为我的发送导致丢失某些功能,绝不允许有人儿和",
    "  功能丢失█",
    "────────────────────────────────────────────────────────",
    "• 1 运行中  47.2 t/s | 上下文 70%  auto · Gemini 4 Neon",
  ].join("\n");
  const d3 = detectUnsentDraft(agyMultiLineDraft, "working");
  assert.ok(d3 && d3.text.startsWith("上述的修改非常之多") && d3.text.endsWith("功能丢失"));
});

test("returns null on empty Antigravity, Claude Code, and placeholder or blocked screens", () => {
  const agyEmpty = [
    "──────────────────────────────────────────────────────────────",
    ">",
    "──────────────────────────────────────────────────────────────",
    "? for shortcuts   ● 1 运行中   上下文 76%",
  ].join("\n");
  assert.equal(detectUnsentDraft(agyEmpty, "idle"), null);

  const claudeEmpty = [
    "※ recap: 已推送",
    "──────────────────────────────────────────────────────────────",
    "❯",
    "──────────────────────────────────────────────────────────────",
    "  ⏵⏵ auto mode on (shift+tab to cycle)",
  ].join("\n");
  assert.equal(detectUnsentDraft(claudeEmpty, "idle"), null);

  const claudePlaceholder = [
    "──────────────────────────────────────────────────────────────",
    '❯ Try "refactor app.ts"',
    "──────────────────────────────────────────────────────────────",
  ].join("\n");
  assert.equal(detectUnsentDraft(claudePlaceholder, "idle"), null);

  const codexPlaceholder = [
    "──────────────────────────────────────────────────────────────",
    "› Explain this codebase",
    "──────────────────────────────────────────────────────────────",
  ].join("\n");
  assert.equal(detectUnsentDraft(codexPlaceholder, "idle"), null);

  const blockedScreen = [
    "Do you want to proceed?",
    "1. Yes",
    "2. No",
    "Esc to cancel",
  ].join("\n");
  assert.equal(detectUnsentDraft(blockedScreen, "blocked"), null);
  assert.equal(detectUnsentDraft(blockedScreen, "idle"), null);
});

test("detects Claude Code, Codex, and rounded-box OpenCode/Gemini drafts and ignores markdown quotes", () => {
  const claudeDraft = [
    "──────────────────────────────────────────────────────────────",
    "❯ fix the footer height alignment",
    "──────────────────────────────────────────────────────────────",
    "  ⏵⏵ auto mode on (shift+tab to cycle)",
  ].join("\n");
  assert.equal(detectUnsentDraft(claudeDraft, "idle")?.text, "fix the footer height alignment");

  const roundedBoxDraft = [
    "╭──────────────────────────────────────────────╮",
    "│ > add rotating pixel highlight border        │",
    "╰──────────────────────────────────────────────╯",
  ].join("\n");
  assert.equal(detectUnsentDraft(roundedBoxDraft, "idle")?.text, "add rotating pixel highlight border");

  // Markdown quote in agent output above an empty prompt box must NOT trigger a false positive.
  const markdownQuote = [
    "Summary:",
    "> quoted line from docs",
    "──────────────────────────────────────────────────────────────",
    "❯ ",
    "──────────────────────────────────────────────────────────────",
  ].join("\n");
  assert.equal(detectUnsentDraft(markdownQuote, "idle"), null);
});

test("summarizeDrafts, flashTargetsForAgent, and pickNextDraftAgent handle multi-pane and cross-space drafts", () => {
  const summary = summarizeDrafts({
    t1: { text: "first", preview: "first", space: "spA", tab: "tb1", at: 1 },
    t2: { text: "second", preview: "second", space: "spA", tab: "tb1", at: 2 },
    t3: { text: "third", preview: "third", space: "spB", tab: "tb2", at: 3 },
  });
  assert.equal(summary.total, 3);
  assert.deepEqual(summary.byTab.tb1, ["t1", "t2"]);
  assert.deepEqual(summary.bySpace.spA, ["t1", "t2"]);

  const agents = [
    { address: "t1", space: "spA", tab: "tb1" },
    { address: "t2", space: "spA", tab: "tb1" },
    { address: "t3", space: "spB", tab: "tb2" },
  ];
  // Clicking t1 in tb1 must flash BOTH t1 and t2!
  assert.deepEqual(flashTargetsForAgent(agents[0], summary), ["t1", "t2"]);
  // While user is in spB, clicking header pill prefers spA (other space).
  assert.equal(pickNextDraftAgent(agents, summary, "spB")?.space, "spA");
  // While user is in spA, clicking header pill prefers spB (other space).
  assert.equal(pickNextDraftAgent(agents, summary, "spA")?.space, "spB");
  // When all drafts are in the active space, returns that tab's agent.
  const singleSpaceSummary = summarizeDrafts({
    t1: { text: "first", preview: "first", space: "spA", tab: "tb1", at: 1 },
    t2: { text: "second", preview: "second", space: "spA", tab: "tb1", at: 2 },
  });
  assert.equal(pickNextDraftAgent(agents, singleSpaceSummary, "spA")?.tab, "tb1");

  // Blocker #2 regression check: skipping idle/unreported scans when window is inactive must keep live drafts intact while pruning closed terminals.
  const prev = {
    t1: { text: "keep me", preview: "keep me", space: "spA", tab: "tb1", at: 1 },
    t2: { text: "sent now", preview: "sent now", space: "spA", tab: "tb1", at: 2 },
    tDead: { text: "closed", preview: "closed", space: "spA", tab: "tb1", at: 3 },
  };
  const carried = mergeCarriedDrafts(prev, new Set(["t2"]), {}, new Set(["t1", "t2"]));
  assert.deepEqual(Object.keys(carried), ["t1"]);
  assert.equal(carried.t1.text, "keep me");

  // Transitioning a draft terminal into blocked (HELP!) must clear its stale draft immediately when marked scanned.
  const afterBlocked = mergeCarriedDrafts(prev, new Set(["t1", "t2"]), {}, new Set(["t1", "t2"]));
  assert.deepEqual(Object.keys(afterBlocked), []);

  // Cold-start / all terminals closed (0 live agents) must prune every persisted draft to total = 0.
  const afterAllClosed = summarizeDrafts(mergeCarriedDrafts(prev, new Set(), {}, new Set()));
  assert.equal(afterAllClosed.total, 0);
  assert.deepEqual(afterAllClosed.byTerminal, {});

  // Idle/resting and plain finished (`done`) agents collapse into single-line rows (finished gets flowing border + animation).
  assert.equal(shouldExpandSquadCard("idle"), false);
  assert.equal(shouldExpandSquadCard(null), false);
  assert.equal(shouldExpandSquadCard("done"), false);
  assert.equal(shouldExpandSquadCard("working"), true);
  assert.equal(shouldExpandSquadCard("blocked"), true);
  assert.equal(shouldExpandSquadCard("done", { hasHook: true }), true);
  assert.equal(shouldExpandSquadCard("done", { hasQuestion: true }), true);
  assert.equal(shouldExpandSquadCard("idle", { hasHook: true }), true);
  assert.equal(shouldExpandSquadCard("idle", { hasQuestion: true }), true);

  // Fast single-terminal clear on send must immediately remove that terminal and prune active flash targets.
  const updated = applySingleDraftUpdate(prev, "t1", null);
  assert.deepEqual(Object.keys(updated).sort(), ["t2", "tDead"]);
  const flash = { terminals: ["t1", "t2"], tab: "tb1", until: 9999, nonce: 1 };
  assert.deepEqual(pruneFlashTargets(flash, updated)?.terminals, ["t2"]);
  assert.equal(pruneFlashTargets({ terminals: ["t1"], tab: "tb1", until: 9999, nonce: 1 }, updated), null);
});

test("adaptive focused probe backoff and monotonic sequence guard prevent stale full-watch clobber", () => {
  assert.equal(nextFocusedProbeDelayMs(0), FAST_PROBE_ACTIVE_MS);
  assert.equal(nextFocusedProbeDelayMs(FAST_PROBE_BACKOFF_STREAK - 1), FAST_PROBE_ACTIVE_MS);
  assert.equal(nextFocusedProbeDelayMs(FAST_PROBE_BACKOFF_STREAK), FAST_PROBE_IDLE_MS);
  assert.equal(shouldAcceptDraftProbe(6, 5), true);
  assert.equal(shouldAcceptDraftProbe(5, 6), false);

  // Fast probe #6 already cleared t1; slower full watch #5 still had the old draft for t1 and found a new draft for t2.
  const prev = { t3: { text: "keep", preview: "keep", space: "s", tab: "tb", at: 1 } };
  const res = mergeDraftResultsWithSeq({
    prevByTerminal: prev,
    scannedAddrs: new Set(["t1", "t2"]),
    scannedDrafts: {
      t1: { text: "stale old draft", preview: "stale old draft", space: "s", tab: "tb", at: 1 },
      t2: { text: "fresh t2", preview: "fresh t2", space: "s", tab: "tb", at: 2 },
    },
    liveAddrs: new Set(["t1", "t2", "t3"]),
    probeSeq: 5,
    appliedSeqByAddr: { t1: 6, tDead: 2 },
  });
  assert.equal(res.merged.t1, undefined, "stale watch #5 must not resurrect t1 cleared by fast probe #6");
  assert.equal(res.merged.t2?.text, "fresh t2");
  assert.equal(res.merged.t3?.text, "keep");
  assert.equal(res.appliedSeqByAddr.t1, 6);
  assert.equal(res.appliedSeqByAddr.t2, 5);
  assert.equal(res.appliedSeqByAddr.tDead, undefined, "dead terminals pruned from sequence map");
});

test("summarizeDrafts strips volatile draft text so typing keystrokes never trigger setShared broadcast storms", () => {
  const s1 = summarizeDrafts({
    t1: { text: "f", preview: "f", space: "spA", spaceName: "App", tab: "tb1", tabName: "Claude", at: 100 },
  });
  const s2 = summarizeDrafts({
    t1: { text: "fix claude cli lag", preview: "fix claude cli lag", space: "spA", spaceName: "App", tab: "tb1", tabName: "Claude", at: 450 },
  });
  assert.equal(JSON.stringify(s1), JSON.stringify(s2), "typing additional characters must keep shared summary JSON identical");
  assert.equal(s1.byTerminal.t1?.text, undefined);
  assert.equal(s1.byTerminal.t1?.preview, undefined);
  assert.equal(s1.byTerminal.t1?.hasDraft, true);

  // Normalized summary entries must still carry forward cleanly across mergeDraftResultsWithSeq, mergeCarriedDrafts, and applySingleDraftUpdate!
  const carried = mergeCarriedDrafts(s1.byTerminal, new Set(), {}, new Set(["t1"]));
  assert.equal(summarizeDrafts(carried).total, 1);

  const seqMerged = mergeDraftResultsWithSeq({
    prevByTerminal: s1.byTerminal,
    scannedAddrs: new Set(),
    scannedDrafts: {},
    liveAddrs: new Set(["t1"]),
    probeSeq: 10,
    appliedSeqByAddr: {},
  });
  assert.equal(summarizeDrafts(seqMerged.merged).total, 1);

  const cleared = applySingleDraftUpdate(s1.byTerminal, "t1", null);
  assert.equal(summarizeDrafts(cleared).total, 0);
});

test("focused probe cadence avoids sub-second fork storms and shouldScanIdleAgent skips unchanged idle terminals", () => {
  assert.ok(FAST_PROBE_ACTIVE_MS >= 2000, "focused probe must not fork multiple times per second while typing");
  assert.ok(FAST_PROBE_IDLE_MS >= 5000, "idle focused probe must relax to >=5s");
  assert.equal(typeof shouldScanIdleAgent, "function");

  const sigs = {};
  const idleAgent = { address: "t1", status: "idle", seq: 4, space: "spA", space_name: "App", tab: "tb1", tab_name: "Claude" };
  assert.equal(shouldScanIdleAgent(idleAgent, sigs), true, "first scan required");
  sigs.t1 = idleAgentScanSig(idleAgent);
  assert.equal(shouldScanIdleAgent(idleAgent, sigs), false, "unchanged idle:seq:location skipped");
  assert.equal(shouldScanIdleAgent({ ...idleAgent, seq: 5 }, sigs), true, "seq bump triggers scan");
  assert.equal(shouldScanIdleAgent({ ...idleAgent, status: "done" }, sigs), true, "status flip triggers scan");
  assert.equal(shouldScanIdleAgent({ ...idleAgent, space: "spB", space_name: "Docs" }, sigs), true, "moving tab to another space triggers scan");
  assert.equal(shouldScanIdleAgent({ ...idleAgent, tab: "tb2", tab_name: "Renamed" }, sigs), true, "moving/renaming tab triggers scan");

  // Even when unfocused/unscanned, carried-forward draft entries refresh live space/tab metadata when liveMetaByAddr is passed.
  const movedMerge = mergeDraftResultsWithSeq({
    prevByTerminal: { t1: { hasDraft: true, space: "spA", spaceName: "App", tab: "tb1", tabName: "Claude" } },
    scannedAddrs: new Set(),
    scannedDrafts: {},
    liveAddrs: new Set(["t1"]),
    probeSeq: 12,
    appliedSeqByAddr: {},
    liveMetaByAddr: new Map([["t1", { space: "spB", space_name: "Docs", tab: "tb2", tab_name: "Renamed" }]]),
  });
  const movedSummary = summarizeDrafts(movedMerge.merged);
  assert.deepEqual(movedSummary.bySpace, { spB: ["t1"] });
  assert.deepEqual(movedSummary.byTab, { tb2: ["t1"] });
  assert.equal(movedSummary.byTerminal.t1.spaceName, "Docs");
  assert.equal(movedSummary.byTerminal.t1.tabName, "Renamed");
});

console.log(`all passed (${ok})`);
