import assert from "node:assert/strict";
import {
  DONE_FLOW_STEPS,
  reconcileUnseenDone,
  markDoneViewed,
  applyExternalDoneDismissals,
  mergeCarriedActivity,
  reconcileSeenQuestions,
  markQuestionSeen,
  isQuestionUnseen,
  flowingBorderGeometry,
  completionSparkleGlyph,
  completionHopOffset,
} from "./completion.js";

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("records unseenDone on working->done and working->idle, and persists across done->idle without expiring", () => {
  // Initial working state
  let state = reconcileUnseenDone({
    prevStatusByAddr: {},
    prevUnseen: {},
    prevFocusedAddr: "t1",
    agentsList: [
      { address: "t1", status: "idle", focused: true },
      { address: "t2", status: "working", focused: false },
      { address: "t3", status: "working", focused: false },
    ],
    now: 1000,
  });
  assert.deepEqual(state.unseen, {});

  // t2 transitions working->done, t3 (unreported) transitions working->idle while user is on t1
  state = reconcileUnseenDone({
    prevStatusByAddr: state.statusByAddr,
    prevUnseen: state.unseen,
    prevFocusedAddr: state.focusedAddr,
    agentsList: [
      { address: "t1", status: "idle", focused: true },
      { address: "t2", status: "done", focused: false },
      { address: "t3", status: "idle", focused: false },
    ],
    now: 2000,
  });
  assert.equal(state.changed, true);
  assert.ok(state.unseen.t2);
  assert.ok(state.unseen.t3);

  // Much later: Herdr settles t2 from done -> idle; BOTH t2 and t3 MUST persist!
  state = reconcileUnseenDone({
    prevStatusByAddr: state.statusByAddr,
    prevUnseen: state.unseen,
    prevFocusedAddr: state.focusedAddr,
    agentsList: [
      { address: "t1", status: "idle", focused: true },
      { address: "t2", status: "idle", focused: false },
      { address: "t3", status: "idle", focused: false },
    ],
    now: 999999,
  });
  assert.equal(state.changed, false);
  assert.ok(state.unseen.t2);
  assert.ok(state.unseen.t3);

  // Background renders while focus stays on t1 MUST keep t2 and t3 alerts
  state = reconcileUnseenDone({
    prevStatusByAddr: state.statusByAddr,
    prevUnseen: state.unseen,
    prevFocusedAddr: state.focusedAddr,
    agentsList: [
      { address: "t1", status: "idle", focused: true },
      { address: "t2", status: "idle", focused: false },
      { address: "t3", status: "idle", focused: false },
    ],
    now: 1000500,
  });
  assert.ok(state.unseen.t2);
  assert.ok(state.unseen.t3);

  // User switches focus to t3 (including click-through activation) -> clears t3 only
  state = reconcileUnseenDone({
    prevStatusByAddr: state.statusByAddr,
    prevUnseen: state.unseen,
    prevFocusedAddr: state.focusedAddr,
    agentsList: [
      { address: "t1", status: "idle", focused: false },
      { address: "t2", status: "idle", focused: false },
      { address: "t3", status: "idle", focused: true },
    ],
    now: 1001000,
  });
  assert.equal(state.unseen.t3, undefined);
  assert.ok(state.unseen.t2);

  // Explicit click on t2 SQUAD row clears t2 immediately
  const afterClick = markDoneViewed(state.unseen, "t2");
  assert.deepEqual(afterClick, {});
});

test("open focused agent in active window does not hang unseenDone on finish, while background/collapsed windows alert and clear on view", () => {
  // t1 is open & focused in an active Herdr window; t2 is unfocused; t3 is collapsed
  let state = reconcileUnseenDone({
    prevStatusByAddr: { t1: "working", t2: "working", t3: "working" },
    prevUnseen: {},
    prevDismissed: {},
    prevFocusedAddr: "t1",
    prevWindowActive: true,
    windowActive: true,
    agentsList: [
      { address: "t1", status: "done", focused: true, collapsed: false },
      { address: "t2", status: "done", focused: false, collapsed: false },
      { address: "t3", status: "done", focused: true, collapsed: true },
    ],
    now: 5000,
  });
  // Open focused t1 in an active window is already being viewed -> must NOT create unseenDone, and marks dismissed while "done"
  assert.equal(state.unseen.t1, undefined);
  assert.equal(state.dismissed.t1, true);
  // Unfocused t2 and collapsed t3 DO alert
  assert.ok(state.unseen.t2);
  assert.ok(state.unseen.t3);

  // Subsequent render ticks while t1 is still reporting "done" or settles "idle" must NOT resurrect unseenDone on t1
  state = reconcileUnseenDone({
    prevStatusByAddr: state.statusByAddr,
    prevUnseen: state.unseen,
    prevDismissed: state.dismissed,
    prevFocusedAddr: state.focusedAddr,
    prevWindowActive: true,
    windowActive: true,
    agentsList: [
      { address: "t1", status: "done", focused: true, collapsed: false },
      { address: "t2", status: "idle", focused: false, collapsed: false },
    ],
    now: 6000,
  });
  assert.equal(state.unseen.t1, undefined);
  assert.ok(state.unseen.t2);
  // Closing t3 prunes t3 cleanly
  assert.equal(state.unseen.t3, undefined);

  // When Herdr window is INACTIVE (user in another app), focused t1 finishing DOES record unseenDone,
  // and reactivating Herdr onto open focused t1 clears it immediately!
  let bgState = reconcileUnseenDone({
    prevStatusByAddr: { t1: "working" },
    prevUnseen: {},
    prevDismissed: {},
    prevFocusedAddr: "t1",
    prevWindowActive: false,
    windowActive: false,
    agentsList: [{ address: "t1", status: "done", focused: true, collapsed: false }],
    now: 7000,
  });
  assert.ok(bgState.unseen.t1, "finishing while Herdr window is inactive must alert");

  bgState = reconcileUnseenDone({
    prevStatusByAddr: bgState.statusByAddr,
    prevUnseen: bgState.unseen,
    prevDismissed: bgState.dismissed,
    prevFocusedAddr: bgState.focusedAddr,
    prevWindowActive: false,
    windowActive: true,
    agentsList: [{ address: "t1", status: "done", focused: true, collapsed: false }],
    now: 8000,
  });
  assert.deepEqual(bgState.unseen, {}, "reactivating Herdr onto open focused t1 clears unseenDone immediately");
  assert.equal(bgState.dismissed.t1, true);
});

test("flowingBorderGeometry covers all 4 perimeter edges and sparkle cycles smoothly", () => {
  const edges = new Set();
  for (let p = 0; p < DONE_FLOW_STEPS; p++) {
    const segs = flowingBorderGeometry(240, 26, p);
    assert.equal(segs.length, 6);
    for (const s of segs) {
      edges.add(s.edge);
      assert.ok(s.w > 0 && s.h > 0);
    }
    assert.ok(["★", "✦", "✧"].includes(completionSparkleGlyph(p)));
    assert.ok([-2, 0, 1].includes(completionHopOffset(p)));
  }
  assert.deepEqual([...edges].sort(), ["bottom", "left", "right", "top"]);
});

test("hot-reload does not re-trigger alert for an already-dismissed agent still reporting done", () => {
  // User clicks/focuses t2 while t2 still reports status === "done"
  let state = reconcileUnseenDone({
    prevStatusByAddr: { t1: "idle", t2: "working" },
    prevUnseen: {},
    prevDismissed: {},
    prevFocusedAddr: "t1",
    agentsList: [
      { address: "t1", status: "idle", focused: true },
      { address: "t2", status: "done", focused: false },
    ],
    now: 1000,
  });
  assert.ok(state.unseen.t2);

  // Switch focus into t2 -> clears unseen and marks t2 dismissed while status is still "done"
  state = reconcileUnseenDone({
    prevStatusByAddr: state.statusByAddr,
    prevUnseen: state.unseen,
    prevDismissed: state.dismissed,
    prevFocusedAddr: state.focusedAddr,
    agentsList: [
      { address: "t1", status: "idle", focused: false },
      { address: "t2", status: "done", focused: true },
    ],
    now: 2000,
  });
  assert.deepEqual(state.unseen, {});
  assert.equal(state.dismissed.t2, true);

  // Simulate mod hot-reload: prevStatusByAddr resets to {}, prevDismissed restored from shared()
  const reloaded = reconcileUnseenDone({
    prevStatusByAddr: {},
    prevUnseen: state.unseen,
    prevDismissed: state.dismissed,
    prevFocusedAddr: null,
    agentsList: [
      { address: "t1", status: "idle", focused: false },
      { address: "t2", status: "done", focused: true },
    ],
    now: 3000,
  });
  assert.deepEqual(reloaded.unseen, {});

  // Once t2 starts working again, dismissed clears and next completion WILL alert
  const workingAgain = reconcileUnseenDone({
    prevStatusByAddr: reloaded.statusByAddr,
    prevUnseen: reloaded.unseen,
    prevDismissed: reloaded.dismissed,
    prevFocusedAddr: reloaded.focusedAddr,
    agentsList: [
      { address: "t1", status: "idle", focused: true },
      { address: "t2", status: "working", focused: false },
    ],
    now: 4000,
  });
  assert.deepEqual(workingAgain.dismissed, {});
  const doneAgain = reconcileUnseenDone({
    prevStatusByAddr: workingAgain.statusByAddr,
    prevUnseen: workingAgain.unseen,
    prevDismissed: workingAgain.dismissed,
    prevFocusedAddr: workingAgain.focusedAddr,
    agentsList: [
      { address: "t1", status: "idle", focused: true },
      { address: "t2", status: "done", focused: false },
    ],
    now: 5000,
  });
  assert.ok(doneAgain.unseen.t2);
});

test("hot-reload and cold-start preserve unseenDone on focused terminal, and mergeCarriedActivity prevents blur/read-failure false positives", () => {
  // Focused t1 finishes while Herdr window is inactive -> settles to idle -> mod hot-reloads (prevStatusByAddr: {}, prevFocusedAddr: null)
  const s1 = reconcileUnseenDone({
    prevStatusByAddr: { t1: "working" },
    prevUnseen: {},
    prevFocusedAddr: "t1",
    prevWindowActive: false,
    windowActive: false,
    agentsList: [{ address: "t1", status: "done", focused: true }],
    now: 1000,
  });
  assert.ok(s1.unseen.t1);
  const s2 = reconcileUnseenDone({
    prevStatusByAddr: s1.statusByAddr,
    prevUnseen: s1.unseen,
    prevDismissed: s1.dismissed,
    prevFocusedAddr: s1.focusedAddr,
    prevWindowActive: false,
    windowActive: false,
    agentsList: [{ address: "t1", status: "idle", focused: true }],
    now: 2000,
  });
  assert.ok(s2.unseen.t1);
  const s3 = reconcileUnseenDone({
    prevStatusByAddr: {},
    prevUnseen: s2.unseen,
    prevDismissed: s2.dismissed,
    prevFocusedAddr: null,
    initialized: false,
    agentsList: [{ address: "t1", status: "idle", focused: true }],
    now: 3000,
  });
  assert.ok(s3.unseen.t1, "hot-reload must NOT wipe persisted unseenDone on the focused terminal");

  // Cold-start where focused t1 is already status === "done" keeps alert on mount
  const cold = reconcileUnseenDone({
    prevStatusByAddr: {},
    prevUnseen: {},
    prevDismissed: {},
    prevFocusedAddr: null,
    initialized: false,
    agentsList: [{ address: "t1", status: "done", focused: true }],
    now: 4000,
  });
  assert.ok(cold.unseen.t1, "cold-start with focused done terminal must preserve unseenDone");

  // Once initialized, a focus switch via an intermediate unfocused frame (e.g. tab switch / modal close: t1 -> null -> t2) MUST dismiss t2!
  const midBlur = reconcileUnseenDone({
    prevStatusByAddr: { t1: "working", t2: "done" },
    prevUnseen: { t2: { at: 1000 } },
    prevDismissed: {},
    prevFocusedAddr: "t1",
    initialized: true,
    agentsList: [
      { address: "t1", status: "working", focused: false },
      { address: "t2", status: "done", focused: false },
    ],
    now: 5000,
  });
  assert.equal(midBlur.focusedAddr, null);
  assert.ok(midBlur.unseen.t2);
  const landed = reconcileUnseenDone({
    prevStatusByAddr: midBlur.statusByAddr,
    prevUnseen: midBlur.unseen,
    prevDismissed: midBlur.dismissed,
    prevFocusedAddr: midBlur.focusedAddr,
    initialized: true,
    agentsList: [
      { address: "t1", status: "working", focused: false },
      { address: "t2", status: "done", focused: true },
    ],
    now: 5100,
  });
  assert.deepEqual(landed.unseen, {}, "focusing t2 after intermediate null focus frame must dismiss its alert");
  assert.equal(landed.dismissed.t2, true);

  // Window blur or transient `hc read` failure preserves working activity for live unreported agents
  const prevAct = { q1: { kind: "write", status: "working" }, q2: { kind: "think", status: "working" }, dead: { kind: "read", status: "working" } };
  const mergedOnBlur = mergeCarriedActivity(prevAct, {}, new Set(), new Set(["q1", "q2"]));
  assert.deepEqual(mergedOnBlur, { q1: prevAct.q1, q2: prevAct.q2 });
  // When q1 IS successfully polled as idle, polled result wins; failed q2 carries forward
  const mergedPartial = mergeCarriedActivity(prevAct, { q1: { kind: "think", status: "idle" } }, new Set(["q1"]), new Set(["q1", "q2"]));
  assert.deepEqual(mergedPartial, { q1: { kind: "think", status: "idle" }, q2: prevAct.q2 });
});

test("applyExternalDoneDismissals prevents multi-pane expand from resurrecting badges while keeping newer completions", () => {
  // Both t1 (settled idle) and t2 (still done) were dismissed externally by UsagiPane.expand-collapsed at t=2000;
  // t3 finished later at t=2500 (after an older dismissal at t=1500) so t3 MUST remain alerting.
  const ext = applyExternalDoneDismissals({
    unseen: { t1: { at: 1000 }, t2: { at: 1200 }, t3: { at: 2500 } },
    dismissed: {},
    externalDismissedAt: { t1: 2000, t2: 2000, t3: 1500 },
    statusByAddr: { t1: "idle", t2: "done", t3: "done" },
  });
  assert.equal(ext.changed, true);
  assert.deepEqual(Object.keys(ext.unseen), ["t3"]);
  assert.equal(ext.dismissed.t2, true);
  assert.equal(ext.dismissed.t1, undefined);

  // Subsequent reconcile when only t2 gained focus MUST NOT resurrect t1
  const rec = reconcileUnseenDone({
    prevStatusByAddr: { t1: "idle", t2: "done", t3: "done" },
    prevUnseen: ext.unseen,
    prevDismissed: ext.dismissed,
    prevFocusedAddr: null,
    initialized: true,
    agentsList: [
      { address: "t1", status: "idle", focused: false },
      { address: "t2", status: "done", focused: true },
      { address: "t3", status: "done", focused: false },
    ],
    now: 2600,
  });
  assert.deepEqual(Object.keys(rec.unseen), ["t3"]);
});

test("reconcileSeenQuestions suppresses active-focused questions, alerts unfocused/inactive ones, clears on view, and re-alerts on newer questions", () => {
  const deeds1 = {
    t1: { question: { text: "Looks good?", at: 2000 } },
    t2: { question: { text: "Should I push?", at: 2000 } },
    t3: { question: { text: "Expand me?", at: 2000 } },
  };
  // t1 is open & focused in an active window; t2 is unfocused; t3 is collapsed
  let qState = reconcileSeenQuestions({
    prevSeen: {},
    prevFocusedAddr: "t1",
    prevWindowActive: true,
    windowActive: true,
    initialized: true,
    agentsList: [
      { address: "t1", status: "idle", focused: true, collapsed: false },
      { address: "t2", status: "idle", focused: false, collapsed: false },
      { address: "t3", status: "idle", focused: true, collapsed: true },
    ],
    deedsMap: deeds1,
  });
  assert.equal(isQuestionUnseen("t1", deeds1.t1, qState.seen), false, "open focused t1 in active window auto-marks question seen");
  assert.equal(isQuestionUnseen("t2", deeds1.t2, qState.seen), true, "unfocused t2 keeps question alert");
  assert.equal(isQuestionUnseen("t3", deeds1.t3, qState.seen), true, "collapsed t3 keeps question alert");

  // User switches focus to t2 -> clears t2's question immediately
  qState = reconcileSeenQuestions({
    prevSeen: qState.seen,
    prevFocusedAddr: qState.focusedAddr,
    prevWindowActive: true,
    windowActive: true,
    initialized: true,
    agentsList: [
      { address: "t1", status: "idle", focused: false, collapsed: false },
      { address: "t2", status: "idle", focused: true, collapsed: false },
      { address: "t3", status: "idle", focused: false, collapsed: true },
    ],
    deedsMap: deeds1,
  });
  assert.equal(isQuestionUnseen("t2", deeds1.t2, qState.seen), false);

  // Explicit click/expand on t3 marks t3 seen immediately
  const clickedSeen = markQuestionSeen(qState.seen, "t3", deeds1.t3);
  assert.equal(isQuestionUnseen("t3", deeds1.t3, clickedSeen), false);

  // Later t2 (now unfocused) finishes a new turn with a newer question timestamp -> alerts again!
  const deeds2 = {
    t1: { question: null },
    t2: { question: { text: "Should I push?", at: 5000 } },
  };
  qState = reconcileSeenQuestions({
    prevSeen: clickedSeen,
    prevFocusedAddr: "t1",
    prevWindowActive: true,
    windowActive: true,
    initialized: true,
    agentsList: [
      { address: "t1", status: "idle", focused: true, collapsed: false },
      { address: "t2", status: "done", focused: false, collapsed: false },
    ],
    deedsMap: deeds2,
  });
  assert.equal(qState.seen.t1, undefined, "cleared question prunes seen entry");
  assert.equal(qState.seen.t3, undefined, "closed terminal prunes seen entry");
  assert.equal(isQuestionUnseen("t2", deeds2.t2, qState.seen), true, "newer question timestamp re-alerts");

  // Null deedsMap (before chronicle loads) preserves persisted seen entries for live terminals
  const preLoad = reconcileSeenQuestions({
    prevSeen: { t2: "5000" },
    prevFocusedAddr: null,
    initialized: false,
    agentsList: [{ address: "t2", status: "idle", focused: false }],
    deedsMap: null,
  });
  assert.equal(preLoad.seen.t2, "5000");
});

console.log(`all passed (${ok})`);
