import assert from "node:assert/strict";
import {
  DISMISSED_HELP_KEY,
  helpEpochOf,
  isHelpDismissedEntry,
  isHelpDismissed,
  effectiveHelpStatus,
  markHelpDismissed,
  reconcileDismissedHelp,
  effectiveTabStatus,
  effectiveSpaceStatus,
  reconcileHelpDialogTarget,
} from "./help-dismiss.js";

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("focusing a blocked terminal dismisses its HELP! while preserving other blocked terminals", () => {
  assert.equal(DISMISSED_HELP_KEY, "usagi.dismissedHelp");
  const agents = [
    { address: "t1", status: "idle", seq: 10, focused: true },
    { address: "t2", status: "blocked", seq: 20, focused: false },
    { address: "t3", status: "blocked", seq: 30, focused: false },
  ];
  const terms = [
    { address: "t1", status: "idle", status_ms: 1000, turn: 1, state: "live" },
    { address: "t2", status: "blocked", status_ms: 2000, turn: 2, state: "live" },
    { address: "t3", status: "blocked", status_ms: 3000, turn: 3, state: "live" },
  ];

  // Initial mount while focused on t1: neither t2 nor t3 is dismissed
  let st = reconcileDismissedHelp({
    prevDismissed: {},
    prevFocusedAddr: null,
    prevWindowActive: true,
    initialized: false,
    windowActive: true,
    focusedAddr: "t1",
    agentsList: agents,
    terminalsList: terms,
    now: 5000,
  });
  assert.deepEqual(st.dismissed, {});
  assert.equal(st.changed, false);
  assert.equal(effectiveHelpStatus("blocked", "t2", st.dismissed, agents[1], terms[1]), "blocked");

  // User switches focus into t2 -> t2 clears immediately, t3 stays blocked
  st = reconcileDismissedHelp({
    prevDismissed: st.dismissed,
    prevFocusedAddr: st.focusedAddr,
    prevWindowActive: st.windowActive,
    initialized: true,
    windowActive: true,
    focusedAddr: "t2",
    agentsList: agents.map((a) => ({ ...a, focused: a.address === "t2" })),
    terminalsList: terms,
    now: 6000,
  });
  assert.equal(st.changed, true);
  assert.equal(isHelpDismissed("t2", st.dismissed, agents[1], terms[1]), true);
  assert.equal(effectiveHelpStatus("blocked", "t2", st.dismissed, agents[1], terms[1]), "idle");
  assert.equal(effectiveHelpStatus("blocked", "t3", st.dismissed, agents[2], terms[2]), "blocked");

  // Switching away t2 -> t1 MUST NOT resurrect t2's old blocked alert (same epoch)
  st = reconcileDismissedHelp({
    prevDismissed: st.dismissed,
    prevFocusedAddr: st.focusedAddr,
    prevWindowActive: st.windowActive,
    initialized: true,
    windowActive: true,
    focusedAddr: "t1",
    agentsList: agents,
    terminalsList: terms,
    now: 7000,
  });
  assert.equal(st.changed, false);
  assert.equal(effectiveHelpStatus("blocked", "t2", st.dismissed, agents[1], terms[1]), "idle");
  assert.equal(effectiveHelpStatus("blocked", "t3", st.dismissed, agents[2], terms[2]), "blocked");

  // Switching via intermediate null focus frame (t1 -> null -> t3) clears t3 too
  const blur = reconcileDismissedHelp({
    prevDismissed: st.dismissed,
    prevFocusedAddr: st.focusedAddr,
    prevWindowActive: st.windowActive,
    initialized: true,
    windowActive: true,
    focusedAddr: null,
    agentsList: agents.map((a) => ({ ...a, focused: false })),
    terminalsList: terms,
    now: 7500,
  });
  assert.equal(blur.focusedAddr, null);
  assert.equal(effectiveHelpStatus("blocked", "t3", blur.dismissed, agents[2], terms[2]), "blocked");

  const landed = reconcileDismissedHelp({
    prevDismissed: blur.dismissed,
    prevFocusedAddr: blur.focusedAddr,
    prevWindowActive: blur.windowActive,
    initialized: true,
    windowActive: true,
    focusedAddr: "t3",
    agentsList: agents.map((a) => ({ ...a, focused: a.address === "t3" })),
    terminalsList: terms,
    now: 7600,
  });
  assert.equal(landed.changed, true);
  assert.equal(effectiveHelpStatus("blocked", "t3", landed.dismissed, agents[2], terms[2]), "idle");
});

test("cold-start preserves already-focused blocked terminal, while window reactivation onto it clears HELP!", () => {
  const agents = [
    { address: "t1", status: "blocked", seq: 11, focused: true },
    { address: "t2", status: "blocked", seq: 12, focused: false },
  ];
  const terms = [
    { address: "t1", status: "blocked", status_ms: 1100, turn: 4, state: "live" },
    { address: "t2", status: "blocked", status_ms: 1200, turn: 5, state: "live" },
  ];

  // Cold-start / hot-reload while t1 is already focused: do not silently wipe on mount
  const cold = reconcileDismissedHelp({
    prevDismissed: {},
    prevFocusedAddr: null,
    prevWindowActive: true,
    initialized: false,
    windowActive: true,
    focusedAddr: "t1",
    agentsList: agents,
    terminalsList: terms,
    now: 1000,
  });
  assert.deepEqual(cold.dismissed, {});

  // User leaves Herdr (windowActive -> false), then Cmd+Tabs back to Herdr onto focused t1
  const away = reconcileDismissedHelp({
    prevDismissed: cold.dismissed,
    prevFocusedAddr: cold.focusedAddr,
    prevWindowActive: cold.windowActive,
    initialized: true,
    windowActive: false,
    focusedAddr: "t1",
    agentsList: agents,
    terminalsList: terms,
    now: 2000,
  });
  assert.deepEqual(away.dismissed, {});

  // Involuntary background focus fallback (prevFocusedAddr t1 exited while Herdr is inactive)
  // must NOT dismiss t2 until Herdr reactivates onto t2
  const bgExitFallback = reconcileDismissedHelp({
    prevDismissed: {},
    prevFocusedAddr: "t1",
    prevWindowActive: false,
    initialized: true,
    windowActive: false,
    focusedAddr: "t2",
    agentsList: [{ ...agents[1], focused: true }],
    terminalsList: [terms[1]],
    now: 2500,
  });
  assert.deepEqual(bgExitFallback.dismissed, {}, "involuntary background focus fallback after pane exit must not dismiss");
  const bgBack = reconcileDismissedHelp({
    prevDismissed: bgExitFallback.dismissed,
    prevFocusedAddr: bgExitFallback.focusedAddr,
    prevWindowActive: bgExitFallback.windowActive,
    initialized: true,
    windowActive: true,
    focusedAddr: "t2",
    agentsList: [{ ...agents[1], focused: true }],
    terminalsList: [terms[1]],
    now: 2600,
  });
  assert.equal(bgBack.changed, true);
  assert.equal(effectiveHelpStatus("blocked", "t2", bgBack.dismissed, agents[1], terms[1]), "idle");

  // Intentional click-through / space.select while windowActive=false (prevFocusedAddr t1 still alive)
  // MUST dismiss t2 immediately so macOS click-through activation never leaves HELP! stuck
  const clickThrough = reconcileDismissedHelp({
    prevDismissed: {},
    prevFocusedAddr: "t1",
    prevWindowActive: false,
    initialized: true,
    windowActive: false,
    focusedAddr: "t2",
    agentsList: agents.map((a) => ({ ...a, focused: a.address === "t2" })),
    terminalsList: terms,
    now: 2700,
  });
  assert.equal(clickThrough.changed, true);
  assert.equal(effectiveHelpStatus("blocked", "t2", clickThrough.dismissed, agents[1], terms[1]), "idle");

  const back = reconcileDismissedHelp({
    prevDismissed: away.dismissed,
    prevFocusedAddr: away.focusedAddr,
    prevWindowActive: away.windowActive,
    initialized: true,
    windowActive: true,
    focusedAddr: "t1",
    agentsList: agents,
    terminalsList: terms,
    now: 3000,
  });
  assert.equal(back.changed, true);
  assert.equal(effectiveHelpStatus("blocked", "t1", back.dismissed, agents[0], terms[0]), "idle");
  assert.equal(effectiveHelpStatus("blocked", "t2", back.dismissed, agents[1], terms[1]), "blocked");
});

test("new blocked events re-alert via status transition, seq change, status_ms change, or turn change, and dead terminals prune", () => {
  const t2a = { address: "t2", status: "blocked", seq: 20, focused: true };
  const tm2a = { address: "t2", status: "blocked", status_ms: 2000, turn: 2, state: "live" };

  const marked = markHelpDismissed({}, "t2", { agentEntry: t2a, termEntry: tm2a, now: 5000 });
  assert.equal(marked.changed, true);
  assert.equal(effectiveHelpStatus("blocked", "t2", marked.dismissed, t2a, tm2a), "idle");

  // Idempotent second call with same epoch reports changed: false (prevents multi-reconciler loops)
  const dup = markHelpDismissed(marked.dismissed, "t2", { agentEntry: t2a, termEntry: tm2a, now: 9999 });
  assert.equal(dup.changed, false);

  // 1. New blocked event with bumped seq re-alerts immediately
  const bumpedSeq = reconcileDismissedHelp({
    prevDismissed: marked.dismissed,
    prevFocusedAddr: "t1",
    prevWindowActive: true,
    initialized: true,
    windowActive: true,
    focusedAddr: "t1",
    agentsList: [{ address: "t2", status: "blocked", seq: 21, focused: false }],
    terminalsList: [tm2a],
    now: 6000,
  });
  assert.equal(bumpedSeq.changed, true);
  assert.deepEqual(bumpedSeq.dismissed, {});

  // 2. New blocked event with bumped status_ms re-alerts immediately
  const bumpedMs = reconcileDismissedHelp({
    prevDismissed: marked.dismissed,
    prevFocusedAddr: "t1",
    prevWindowActive: true,
    initialized: true,
    windowActive: true,
    focusedAddr: "t1",
    agentsList: [{ address: "t2", status: "blocked", seq: 20, focused: false }],
    terminalsList: [{ ...tm2a, status_ms: 2999 }],
    now: 6100,
  });
  assert.equal(bumpedMs.changed, true);
  assert.deepEqual(bumpedMs.dismissed, {});

  // 3. New blocked event with bumped turn re-alerts immediately
  const bumpedTurn = reconcileDismissedHelp({
    prevDismissed: marked.dismissed,
    prevFocusedAddr: "t1",
    prevWindowActive: true,
    initialized: true,
    windowActive: true,
    focusedAddr: "t1",
    agentsList: [{ address: "t2", status: "blocked", seq: 20, focused: false }],
    terminalsList: [{ ...tm2a, turn: 3 }],
    now: 6200,
  });
  assert.equal(bumpedTurn.changed, true);
  assert.deepEqual(bumpedTurn.dismissed, {});

  // 4. Leaving blocked into working clears dismissal so next blocked alerts
  const working = reconcileDismissedHelp({
    prevDismissed: marked.dismissed,
    prevFocusedAddr: "t1",
    prevWindowActive: true,
    initialized: true,
    windowActive: true,
    focusedAddr: "t1",
    agentsList: [{ address: "t2", status: "working", seq: 22, focused: false }],
    terminalsList: [{ ...tm2a, status: "working" }],
    now: 6300,
  });
  assert.equal(working.changed, true);
  assert.deepEqual(working.dismissed, {});

  // 5. Closing terminal prunes dismissal cleanly
  const pruned = reconcileDismissedHelp({
    prevDismissed: marked.dismissed,
    prevFocusedAddr: "t1",
    prevWindowActive: true,
    initialized: true,
    windowActive: true,
    focusedAddr: "t1",
    agentsList: [],
    terminalsList: [],
    now: 6400,
  });
  assert.equal(pruned.changed, true);
  assert.deepEqual(pruned.dismissed, {});
});

test("docked expansion backfills seq cleanly and unreported blocked agents clear & reset", () => {
  // Docked terminal has seq: 0, status_ms: 4000, turn: 7 when expanded
  const dockedTerm = { address: "t8", status: "blocked", status_ms: 4000, turn: 7, state: "live" };
  const m1 = markHelpDismissed({}, "t8", { agentEntry: { address: "t8", seq: 0, docked: true }, termEntry: dockedTerm, now: 5000 });
  assert.equal(m1.dismissed.t8.seq, null);
  assert.equal(m1.dismissed.t8.statusMs, 4000);

  // After expanding, t8 appears in agents() with seq: 55, same status_ms & turn -> stays dismissed & backfills seq
  const afterExpand = reconcileDismissedHelp({
    prevDismissed: m1.dismissed,
    prevFocusedAddr: "t8",
    prevWindowActive: true,
    initialized: true,
    windowActive: true,
    focusedAddr: "t8",
    agentsList: [{ address: "t8", status: "blocked", seq: 55, focused: true }],
    terminalsList: [dockedTerm],
    now: 5100,
  });
  assert.equal(isHelpDismissed("t8", afterExpand.dismissed, { address: "t8", seq: 55 }, dockedTerm), true);
  assert.equal(afterExpand.dismissed.t8.seq, 55);

  // Unreported agent (seq: 0, no status_ms/turn) clears on focus entry and resets on working
  const unrep = { address: "t9", status: "blocked", seq: 0, unreported: true, focused: true };
  const u1 = reconcileDismissedHelp({
    prevDismissed: {},
    prevFocusedAddr: "t1",
    prevWindowActive: true,
    initialized: true,
    windowActive: true,
    focusedAddr: "t9",
    agentsList: [unrep],
    terminalsList: [{ address: "t9", status: "unknown", state: "live" }],
    now: 6000,
  });
  assert.equal(effectiveHelpStatus("blocked", "t9", u1.dismissed, unrep, null), "idle");
  const u2 = reconcileDismissedHelp({
    prevDismissed: u1.dismissed,
    prevFocusedAddr: "t9",
    prevWindowActive: true,
    initialized: true,
    windowActive: true,
    focusedAddr: "t9",
    agentsList: [{ ...unrep, status: "working" }],
    terminalsList: [{ address: "t9", status: "unknown", state: "live" }],
    now: 7000,
  });
  assert.deepEqual(u2.dismissed, {});
});

test("effectiveTabStatus and effectiveSpaceStatus clear blocked badges only when all blocked terminals inside are dismissed", () => {
  const ag1 = { address: "t1", tab: "tb1", space: "sp1", status: "blocked", seq: 10 };
  const ag2 = { address: "t2", tab: "tb1", space: "sp1", status: "working", seq: 11 };
  const ag3 = { address: "t3", tab: "tb2", space: "sp1", status: "blocked", seq: 12 };
  const ps = [
    { pane: "p1", tab: "tb1", terminal: "t1", status: "blocked" },
    { pane: "p2", tab: "tb1", terminal: "t2", status: "working" },
    { pane: "p3", tab: "tb2", terminal: "t3", status: "blocked" },
  ];
  const tms = [
    { address: "t1", status: "blocked", status_ms: 100, turn: 1, state: "live" },
    { address: "t2", status: "working", status_ms: 200, turn: 2, state: "live" },
    { address: "t3", status: "blocked", status_ms: 300, turn: 3, state: "live" },
  ];
  const tb1 = { id: "tb1", status: "blocked" };
  const tb2 = { id: "tb2", status: "blocked" };
  const sp1 = { id: "sp1", status: "blocked", tabs: [tb1, tb2] };

  // Dismiss only t1 -> tb1 falls back to "working", sp1 stays "blocked" because t3 is still blocked
  const d1 = markHelpDismissed({}, "t1", { agentEntry: ag1, termEntry: tms[0] }).dismissed;
  assert.equal(effectiveTabStatus(tb1, ps, [ag1, ag2, ag3], tms, d1), "working");
  assert.equal(effectiveTabStatus(tb2, ps, [ag1, ag2, ag3], tms, d1), "blocked");
  assert.equal(effectiveSpaceStatus(sp1, ps, [ag1, ag2, ag3], tms, d1), "blocked");

  // Dismiss t3 too -> tb2 becomes "idle", sp1 falls back to "working"
  const d2 = markHelpDismissed(d1, "t3", { agentEntry: ag3, termEntry: tms[2] }).dismissed;
  assert.equal(effectiveTabStatus(tb2, ps, [ag1, ag2, ag3], tms, d2), "idle");
  assert.equal(effectiveSpaceStatus(sp1, ps, [ag1, ag2, ag3], tms, d2), "working");

  // Single-pane blocked tab with no working peers -> "idle"
  const tbSolo = { id: "tb2", status: "blocked" };
  assert.equal(effectiveTabStatus(tbSolo, [ps[2]], [ag3], [tms[2]], d2), "idle");

  // Non-blocked tab/space passes through untouched
  assert.equal(effectiveTabStatus({ id: "tbX", status: "done" }, ps, [ag1], tms, d2), "done");
  assert.equal(effectiveSpaceStatus({ id: "spX", status: "working", tabs: [] }, ps, [ag1], tms, d2), "working");
});

test("reconcileHelpDialogTarget auto-dismisses when active blocked target clears, switches if more queued, and protects typing & empty Ctrl+Shift+H", () => {
  // Active blocked target dismissed, queue empty -> auto-close popup
  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: "t2",
      pinned: "t2",
      pinnedBlocked: true,
      queue: [],
      userTyping: false,
      stillBlocked: true,
      dismissed: true,
    }),
    { action: "dismiss", nextTarget: null, nextPinned: null },
  );

  // Active blocked target unblocked, another blocked agent t3 remains -> switch to t3
  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: "t2",
      pinned: "t2",
      pinnedBlocked: true,
      queue: ["t3"],
      userTyping: false,
      stillBlocked: false,
      dismissed: false,
    }),
    { action: "switch", nextTarget: "t3", nextPinned: null },
  );

  // User actively typing -> never hijack or close
  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: "t2",
      pinned: "t2",
      pinnedBlocked: true,
      queue: [],
      userTyping: true,
      stillBlocked: false,
      dismissed: true,
    }),
    { action: "keep", nextTarget: "t2", nextPinned: "t2" },
  );

  // Opened empty via Ctrl+Shift+H -> keep friendly camp dialog open
  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: null,
      pinned: null,
      pinnedBlocked: false,
      queue: [],
      userTyping: false,
      stillBlocked: false,
      dismissed: false,
    }),
    { action: "keep", nextTarget: null, nextPinned: null },
  );

  // Opened via Ctrl+Shift+H (pinned: null, current: t2) -> auto-closes when t2 clears & queue empties
  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: "t2",
      pinned: null,
      pinnedBlocked: false,
      queue: [],
      userTyping: false,
      stillBlocked: false,
      dismissed: true,
    }),
    { action: "dismiss", nextTarget: null, nextPinned: null },
  );

  // Hook-only non-blocked pinned popup stays open even if queue is empty
  assert.deepEqual(
    reconcileHelpDialogTarget({
      current: "t2",
      pinned: "t2",
      pinnedBlocked: false,
      queue: [],
      userTyping: false,
      stillBlocked: false,
      dismissed: false,
    }),
    { action: "keep", nextTarget: "t2", nextPinned: "t2" },
  );

  // Fallback focus resolution when focusedAddr is omitted
  const fb = reconcileDismissedHelp({
    prevDismissed: {},
    prevFocusedAddr: "t1",
    prevWindowActive: true,
    initialized: true,
    windowActive: true,
    agentsList: [{ address: "t2", status: "blocked", seq: 7, focused: true }],
    terminalsList: [],
    now: 8000,
  });
  assert.equal(fb.focusedAddr, "t2");
  assert.equal(fb.changed, true);

  // Sanity-check pure epoch & entry helpers (including null/empty turn vs explicit 0)
  const ep = helpEpochOf({ seq: 5 }, { status_ms: 1234, turn: 2 });
  assert.deepEqual(ep, { seq: 5, statusMs: 1234, turn: 2 });
  assert.deepEqual(helpEpochOf({ seq: 0 }, { status_ms: null, turn: null }), { seq: null, statusMs: null, turn: null });
  assert.deepEqual(helpEpochOf({ seq: "" }, { status_ms: "", turn: "" }), { seq: null, statusMs: null, turn: null });
  assert.deepEqual(helpEpochOf({ seq: 1 }, { status_ms: 500, turn: 0 }), { seq: 1, statusMs: 500, turn: 0 });
  assert.equal(isHelpDismissedEntry({ seq: 5, statusMs: 1234, turn: 2 }, ep), true);
  assert.equal(isHelpDismissedEntry({ seq: 4, statusMs: 1234, turn: 2 }, ep), false);
});

console.log(`all passed (${ok})`);
