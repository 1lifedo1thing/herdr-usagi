import test from "node:test";
import assert from "node:assert/strict";
import {
  PANE_HEADER_H,
  ORBIT_STEPS,
  paneOrbitSegments,
  resolveCloseTargetPane,
  planCloseAction,
} from "./close-plan.js";

test("paneOrbitSegments covers all 4 edges across phases for draft flash borders", () => {
  const edges = new Set();
  for (let ph = 0; ph < ORBIT_STEPS; ph++) {
    const segs = paneOrbitSegments(500, PANE_HEADER_H, ph, "draft");
    assert.equal(segs.length, 6);
    for (const s of segs) {
      edges.add(s.edge);
      assert.ok(s.w > 0 && s.h > 0);
    }
  }
  assert.deepEqual([...edges].sort(), ["bottom", "left", "right", "top"]);
  assert.equal(paneOrbitSegments(500, PANE_HEADER_H, 0, "draft")[2].color, "#fff8d6");
});

test("resolveCloseTargetPane targets pointer-hovered header or body across vertical and horizontal splits", () => {
  const tabPanes = [
    { pane: "pTopLeft", terminal: "t1" },
    { pane: "pBotLeft", terminal: "t2" },
    { pane: "pRight", terminal: "t3" },
  ];
  const headerBoxes = {
    pTopLeft: { left: 300, top: 140, width: 590, height: 28, epoch: 7 },
    pBotLeft: { left: 300, top: 480, width: 590, height: 28, epoch: 7 },
    pRight: { left: 898, top: 140, width: 590, height: 28, epoch: 7 },
  };

  // Focus is in pBotLeft, mouse hovers inside pTopLeft's terminal body -> closes pTopLeft!
  assert.equal(
    resolveCloseTargetPane({
      tabPanes,
      headerBoxes,
      layoutEpoch: 7,
      pointer: { x: 450, y: 310 },
      mainBottom: 860,
      focusedPaneId: "pBotLeft",
    }),
    "pTopLeft",
  );

  // Mouse hovers inside pRight's body -> closes pRight!
  assert.equal(
    resolveCloseTargetPane({
      tabPanes,
      headerBoxes,
      layoutEpoch: 7,
      pointer: { x: 1100, y: 620 },
      mainBottom: 860,
      focusedPaneId: "pTopLeft",
    }),
    "pRight",
  );

  // Direct hoveredHeaderPane wins when fresh and pointer has not moved away
  assert.equal(
    resolveCloseTargetPane({
      tabPanes,
      headerBoxes,
      layoutEpoch: 7,
      hoveredHeaderPane: "pTopLeft",
      pointer: { x: 420, y: 154 },
      mainBottom: 860,
      focusedPaneId: "pBotLeft",
    }),
    "pTopLeft",
  );

  // Stale hoveredHeaderPane when pointer moved into pBotLeft's body does not hijack target
  assert.equal(
    resolveCloseTargetPane({
      tabPanes,
      headerBoxes,
      layoutEpoch: 7,
      hoveredHeaderPane: "pTopLeft",
      pointer: { x: 420, y: 620 },
      mainBottom: 860,
      focusedPaneId: "pBotLeft",
    }),
    "pBotLeft",
  );

  // Stale headerBoxes from an older layoutEpoch fall back safely to focusedPaneId
  assert.equal(
    resolveCloseTargetPane({
      tabPanes,
      headerBoxes,
      layoutEpoch: 8,
      pointer: { x: 450, y: 310 },
      mainBottom: 860,
      focusedPaneId: "pRight",
    }),
    "pRight",
  );

  // Pointer outside main area (e.g. in sidebar) falls back to focusedPaneId
  assert.equal(
    resolveCloseTargetPane({
      tabPanes,
      headerBoxes,
      layoutEpoch: 7,
      pointer: { x: 100, y: 300 },
      mainBottom: 860,
      focusedPaneId: "pBotLeft",
    }),
    "pBotLeft",
  );
});

test("planCloseAction handles multi-pane splits, multi-tab spaces, and last-tab replacement", () => {
  const twoPanes = [
    { pane: "p1", terminal: "t1" },
    { pane: "p2", terminal: "t2" },
  ];
  assert.deepEqual(
    planCloseAction({ mode: "session", targetPaneId: "p1", tabPanes: twoPanes, spaceTabsCount: 1 }),
    { kind: "close-pane", pane: "p1", terminal: "t1" },
  );
  assert.deepEqual(
    planCloseAction({ mode: "pane", targetPaneId: "p2", tabPanes: twoPanes, spaceTabsCount: 3 }),
    { kind: "close-pane", pane: "p2", terminal: "t2" },
  );

  const soloPane = [{ pane: "p1", terminal: "t1" }];
  assert.deepEqual(
    planCloseAction({ mode: "session", targetPaneId: "p1", tabPanes: soloPane, spaceTabsCount: 2 }),
    { kind: "close-tab", pane: "p1", terminal: "t1" },
  );
  assert.deepEqual(
    planCloseAction({ mode: "session", targetPaneId: "p1", tabPanes: soloPane, spaceTabsCount: 1 }),
    { kind: "replace-last-tab", pane: "p1", terminal: "t1" },
  );
  assert.deepEqual(
    planCloseAction({ mode: "pane", targetPaneId: "p1", tabPanes: soloPane, spaceTabsCount: 1 }),
    { kind: "close-pane", pane: "p1", terminal: "t1" },
  );
  assert.deepEqual(
    planCloseAction({ mode: "session", targetPaneId: "missing", tabPanes: soloPane, spaceTabsCount: 1 }),
    { kind: "noop" },
  );
});
