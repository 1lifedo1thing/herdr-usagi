import test from "node:test";
import assert from "node:assert/strict";
import {
  DOCK_ROW_H,
  DOCK_ROW_GAP,
  DOCK_MAX_H,
  ORBIT_STEPS,
  estimatePanePx,
  collapsedHeaderBumpPx,
  isSpacerPane,
  shouldCacheCollapseMode,
  tabLayoutSig,
  inferCollapseModeFromWidths,
  classifyVerticalProbe,
  canCollapsePane,
  pickFallbackFocusPane,
  planSplitFromCollapsed,
  resolveReclampCollapseTarget,
  dockHeightPx,
  paneOrbitSegments,
  workingHopOffset,
  workingSparkGlyph,
  doneSparkGlyph,
  reconcileCollapsedState,
  dockedForTab,
} from "./collapse.js";

test("estimatePanePx scales sensibly with rows, font size, and clamps bounds", () => {
  assert.equal(estimatePanePx(23, { font_size: 12, terminal_line_height: 1 }), 353);
  assert.equal(estimatePanePx(1, { font_size: 12 }), 320);
  assert.equal(estimatePanePx(null), 320);
  assert.equal(estimatePanePx(3, { font_size: 12 }), 120);
  assert.equal(estimatePanePx(120, { font_size: 16 }), 900);
});

test("collapsedHeaderBumpPx compensates Herdr fixed 24px min pane height and closed-loop measured deficits", () => {
  // Default open-loop bump: 32px target outer (28px header + 2*2px borders) + 1px dock-weight margin - 24px Herdr min = 9px on EVERY viewport!
  assert.equal(collapsedHeaderBumpPx(), 9);
  assert.equal(collapsedHeaderBumpPx(null), 9);
  assert.equal(collapsedHeaderBumpPx(28), 9);
  // Closed-loop measured clipped header heights return exact deficit:
  assert.equal(collapsedHeaderBumpPx(20), 8);
  assert.equal(collapsedHeaderBumpPx(19.5), 9);
  assert.equal(collapsedHeaderBumpPx(25.2), 3);
  assert.equal(collapsedHeaderBumpPx(12), 16);
  assert.equal(collapsedHeaderBumpPx(1), 24); // clamped <= 24
});

test("classifyVerticalProbe distinguishes top, bottom, horizontal-only, 3-stack middle, sibling expansion, and collateral shrink", () => {
  assert.equal(classifyVerticalProbe({ beforeRows: 23, afterUpRows: 18 }), "inline-up");
  assert.equal(classifyVerticalProbe({ beforeRows: 23, afterUpRows: 28, afterDownRows: 17 }), "inline-down");
  assert.equal(classifyVerticalProbe({ beforeRows: 50, afterUpRows: 50, afterDownRows: 50 }), "spacer");
  assert.equal(classifyVerticalProbe({ beforeRows: 10, afterUpRows: 15, afterDownRows: 20 }), "spacer");
  assert.equal(classifyVerticalProbe({ beforeRows: 45, afterUpRows: 45, afterDownRows: 39, inlineSiblingExpanded: true }), "spacer");
  assert.equal(classifyVerticalProbe({ beforeRows: 21, afterUpRows: 26, afterDownRows: 15, collateralShrink: true }), "spacer");
});

test("canCollapsePane and pickFallbackFocusPane allow in-place collapse on any live non-zoomed terminal pane while ignoring spacers", () => {
  const p1 = { pane: "p1", tab: "tb1", terminal: "t1", zoomed: false };
  const p2 = { pane: "p2", tab: "tb1", terminal: "t2", zoomed: false };
  const p3 = { pane: "p3", tab: "tb1", terminal: "t3", zoomed: false };
  const pSp = { pane: "psp", tab: "tb1", terminal: null, mod: "usagi-pane", zoomed: false };
  const pMod = { pane: "pm", tab: "tb1", terminal: null, mod: "viewer", zoomed: false };

  assert.equal(isSpacerPane(pSp), true);
  assert.equal(isSpacerPane(p1), false);
  assert.equal(canCollapsePane(p1, [p1], {}), true); // solo pane collapses in-place via transparent spacer
  assert.equal(canCollapsePane(pSp, [p1, pSp], {}), false);
  assert.equal(canCollapsePane(pMod, [p1, pMod], {}), false);
  assert.equal(canCollapsePane({ ...p1, zoomed: true }, [p1, p2], {}), false);
  assert.equal(canCollapsePane(p1, [p1, p2], {}), true);
  assert.equal(canCollapsePane(p1, [p1, p2], { p1: { pane: "p1" } }), false);
  assert.equal(canCollapsePane(p2, [p1, p2], { p1: { pane: "p1" } }), true);
  assert.equal(canCollapsePane(p2, [p1, p2, p3], { p1: { pane: "p1" } }), true);

  assert.equal(pickFallbackFocusPane("p1", [p1, pSp, p2, p3], {})?.pane, "p2");
  assert.equal(pickFallbackFocusPane("p2", [p1, p2, p3], { p1: { pane: "p1" } })?.pane, "p3");
  assert.equal(pickFallbackFocusPane("p2", [p1, pSp, p2], { p1: { pane: "p1" } }), null);
});

test("dockHeightPx uses default 8px gap and clamps to DOCK_MAX_H", () => {
  assert.equal(DOCK_ROW_GAP, 8);
  assert.equal(dockHeightPx(0), 0);
  assert.equal(dockHeightPx(1), DOCK_ROW_H);
  assert.equal(dockHeightPx(2), DOCK_ROW_H * 2 + DOCK_ROW_GAP);
  assert.equal(dockHeightPx(10), DOCK_MAX_H);
});

test("paneOrbitSegments, workingHopOffset, workingSparkGlyph, and doneSparkGlyph cover all edges and phases", () => {
  const edges = new Set();
  for (let ph = 0; ph < ORBIT_STEPS; ph++) {
    const segs = paneOrbitSegments(500, 28, ph, "working");
    assert.equal(segs.length, 6);
    for (const s of segs) edges.add(s.edge);
  }
  assert.deepEqual([...edges].sort(), ["bottom", "left", "right", "top"]);
  assert.equal(paneOrbitSegments(500, 28, 0, "done")[2].color, "#ecfff8");
  assert.equal(paneOrbitSegments(500, 28, 0, "draft")[2].color, "#fff8d6");
  assert.deepEqual([0, 1, 2, 3].map(workingHopOffset), [0, -1, -2, -1]);
  assert.equal(workingSparkGlyph(0), "⚔");
  assert.equal(workingSparkGlyph(4), "⚡");
  assert.equal(doneSparkGlyph(0), "★");
  assert.equal(doneSparkGlyph(2), "✦");
});

test("reconcileCollapsedState preserves inactive-tab and peer-zoomed inline panes while pruning dead/manual/zoomed", () => {
  const now = 10000;
  const res = reconcileCollapsedState({
    activeTabId: "tb1",
    inlineMap: {
      p1: { pane: "p1", tab: "tb1", collapsedAt: 5000 }, // active tab, still collapsed (rows=1)
      p2: { pane: "p2", tab: "tb1", collapsedAt: 5000 }, // active tab, manually expanded (rows=14) -> prune
      p3: { pane: "p3", tab: "tb1", collapsedAt: 9800 }, // within grace window -> keep
      p4: { pane: "p4", tab: "tb1", collapsedAt: 5000 }, // zoomed itself -> prune
      p5: { pane: "p5", tab: "tb2", collapsedAt: 5000 }, // lone pane in tb2 -> prune
      pInactive: { pane: "pInactive", tab: "tb3", collapsedAt: 5000 }, // inactive tab with stale scroll.len=18 -> MUST KEEP!
      pPeerZoom: { pane: "pPeerZoom", tab: "tb4", collapsedAt: 5000 }, // peer in tb4 is zoomed -> MUST KEEP!
      pDead: { pane: "pDead", tab: "tb1", collapsedAt: 5000 }, // gone -> prune
    },
    dockedList: [
      { terminal: "tKeep", tab: "tb1", collapsedAt: 5000 },
      { terminal: "tParking", tab: "tb1", collapsedAt: 9500 },
      { terminal: "tReattached", tab: "tb1", collapsedAt: 5000 },
      { terminal: "tDead", tab: "tb1", collapsedAt: 5000 },
    ],
    livePanes: [
      { pane: "p1", tab: "tb1", terminal: "t1", zoomed: false, scroll: { len: 1 } },
      { pane: "p2", tab: "tb1", terminal: "t2", zoomed: false, scroll: { len: 14 } },
      { pane: "p3", tab: "tb1", terminal: "t3", zoomed: false, scroll: { len: 18 } },
      { pane: "p4", tab: "tb1", terminal: "t4", zoomed: true, scroll: { len: 1 } },
      { pane: "p5", tab: "tb2", terminal: "t5", zoomed: false, scroll: { len: 1 } },
      { pane: "pInactive", tab: "tb3", terminal: "tI1", zoomed: false, scroll: { len: 18 } },
      { pane: "pInactive2", tab: "tb3", terminal: "tI2", zoomed: false, scroll: { len: 20 } },
      { pane: "pPeerZoom", tab: "tb4", terminal: "tZ1", zoomed: false, scroll: { len: 15 } },
      { pane: "pPeerZoom2", tab: "tb4", terminal: "tZ2", zoomed: true, scroll: { len: 40 } },
      { pane: "p6", tab: "tb1", terminal: "tParking", zoomed: false },
      { pane: "p7", tab: "tb1", terminal: "tReattached", zoomed: false },
    ],
    liveTerminals: [
      { address: "tKeep", state: "live" },
      { address: "tParking", state: "live" },
      { address: "tReattached", state: "live" },
      { address: "tDead", state: "exited" },
    ],
    now,
  });

  // Note: p4 IS zoomed in tb1, so tb1 has tabHasZoom -> wait: test p2 manual expand in a non-zoomed active tab!
  assert.ok(res.inlineMap.p1);
  assert.ok(res.inlineMap.p3);
  assert.ok(res.inlineMap.pInactive);
  assert.ok(res.inlineMap.pPeerZoom);
  assert.equal(res.inlineMap.p4, undefined);
  assert.equal(res.inlineMap.p5, undefined);
  assert.equal(res.inlineMap.pDead, undefined);
  assert.deepEqual(res.dockedList.map((e) => e.terminal), ["tKeep", "tParking"]);

  // Verify manual expand pruning in an active non-zoomed tab:
  const res2 = reconcileCollapsedState({
    activeTabId: "tbA",
    inlineMap: { pA1: { pane: "pA1", tab: "tbA", collapsedAt: 5000 } },
    livePanes: [
      { pane: "pA1", tab: "tbA", terminal: "tA1", zoomed: false, scroll: { len: 14 } },
      { pane: "pA2", tab: "tbA", terminal: "tA2", zoomed: false, scroll: { len: 14 } },
    ],
    liveTerminals: [],
    now,
  });
  assert.equal(res2.inlineMap.pA1, undefined);
  assert.equal(res2.inlineChanged, true);

  assert.deepEqual(
    dockedForTab(res.dockedList, "tb1", [{ address: "tKeep", state: "live" }]).map((e) => e.terminal),
    ["tKeep"],
  );
  assert.deepEqual(dockedForTab(res.dockedList, "tb2", [{ address: "tKeep", state: "live" }]), []);
  // Orphaned live docked terminal whose parent tab closed surfaces on the active tab when liveTabIds is passed:
  assert.deepEqual(
    dockedForTab(
      [{ terminal: "tOrphan", tab: "tbClosed" }],
      "tb2",
      [{ address: "tOrphan", state: "live" }],
      new Set(["tb2"]),
    ).map((e) => e.terminal),
    ["tOrphan"],
  );
});

test("planSplitFromCollapsed replaces spacer on split-down and preserves in-place collapse across all directions", () => {
  assert.equal(planSplitFromCollapsed(null, "down").action, "normal-split");
  assert.deepEqual(
    planSplitFromCollapsed({ collapseDir: "up", restorePx: 300, spacerPane: "psp1" }, "right"),
    { action: "expand-then-split-right", spacerPane: "psp1" },
  );
  assert.deepEqual(
    planSplitFromCollapsed({ collapseDir: "up", restorePx: 300, spacerPane: "psp1" }, "down"),
    { action: "replace-spacer-with-terminal", spacerPane: "psp1" },
  );
  assert.deepEqual(
    planSplitFromCollapsed({ collapseDir: "up", restorePx: 300 }, "down"),
    { action: "split-down-keep-top", newPaneGrowDir: "down", wantPx: 300 },
  );
  assert.deepEqual(
    planSplitFromCollapsed({ collapseDir: "down", restorePx: 280 }, "down"),
    { action: "split-down-keep-middle", newPaneGrowDir: "up", wantPx: 280 },
  );
  // Regression (Blocker #1): resolveReclampCollapseTarget selects the below-neighbor for middle-collapsed siblings
  const live = new Set(["pTop", "pMid", "pNew", "pSp"]);
  assert.equal(resolveReclampCollapseTarget("pMid", { collapseResizePaneId: "pNew", collapseDir: "up" }, live, "pNew"), "pNew");
  assert.equal(resolveReclampCollapseTarget("pMid", { collapseResizePaneId: "pGone", spacerPane: "pSp", collapseDir: "up" }, live, "pNew"), "pSp");
  assert.equal(resolveReclampCollapseTarget("pMid", { spacerPane: null, collapseDir: "up" }, live, "pNew"), "pNew");
  assert.equal(resolveReclampCollapseTarget("pBot", { spacerPane: null, collapseDir: "down" }, live, "pTop"), "pBot");
});

test("reconcileCollapsedState cleans orphan spacers and detects manual spacer close even on alt-screen TUIs", () => {
  const now = 10000;
  const res = reconcileCollapsedState({
    activeTabId: "tb1",
    inlineMap: {
      pOwnerAlive: { pane: "pOwnerAlive", tab: "tb1", spacerPane: "spKeep", collapsedAt: 5000 },
      pOwnerDead: { pane: "pOwnerDead", tab: "tb1", spacerPane: "spOrphan", collapsedAt: 5000 },
      pSpacerClosed: { pane: "pSpacerClosed", tab: "tb1", spacerPane: "spGone", collapsedAt: 5000 },
    },
    livePanes: [
      { pane: "pOwnerAlive", tab: "tb1", terminal: "t1", zoomed: false, scroll: null },
      { pane: "spKeep", tab: "tb1", terminal: null, mod: "usagi-pane", zoomed: false },
      { pane: "spOrphan", tab: "tb1", terminal: null, mod: "usagi-pane", zoomed: false },
      { pane: "spStray", tab: "tb1", terminal: null, mod: "usagi-pane", zoomed: false },
      { pane: "pSpacerClosed", tab: "tb1", terminal: "t2", zoomed: false, scroll: null },
    ],
    now,
  });
  assert.ok(res.inlineMap.pOwnerAlive);
  assert.equal(res.inlineMap.pOwnerDead, undefined);
  assert.equal(res.inlineMap.pSpacerClosed, undefined);
  assert.deepEqual(res.orphanSpacers.sort(), ["spOrphan", "spStray"]);

  // Regression (Blocker 2): skipManualExpandCheck prevents probe-induced temporary sibling expansion from pruning collapsed state!
  const probeRes = reconcileCollapsedState({
    activeTabId: "tb1",
    inlineMap: { pTop: { pane: "pTop", tab: "tb1", spacerPane: null, collapsedAt: 5000 } },
    livePanes: [
      { pane: "pTop", tab: "tb1", terminal: "t1", zoomed: false, scroll: { len: 8 } },
      { pane: "pBot", tab: "tb1", terminal: "t2", zoomed: false, scroll: { len: 20 } },
    ],
    skipManualExpandCheck: true,
    now,
  });
  assert.ok(probeRes.inlineMap.pTop, "probe must not prune already-collapsed sibling during temporary vertical resize");

  // Regression (Blocker 3): shouldCacheCollapseMode returns false when a non-spacer inline-collapsed sibling exists (prevents cache poisoning)
  const p1 = { pane: "p1", terminal: "t1" };
  const p2 = { pane: "p2", terminal: "t2" };
  const pSp = { pane: "psp", terminal: null, mod: "usagi-pane" };
  assert.equal(shouldCacheCollapseMode([p1, p2], {}), true);
  assert.equal(shouldCacheCollapseMode([p1, p2], { p1: { pane: "p1", spacerPane: null } }), false);
  assert.equal(shouldCacheCollapseMode([p1, p2, pSp], { p2: { pane: "p2", spacerPane: "psp" } }), true);
});

test("inferCollapseModeFromWidths classifies solo, 2-pane, and 3-pane topologies cleanly with zero probes", () => {
  const p1 = { pane: "p1" };
  const p2 = { pane: "p2" };
  const p3 = { pane: "p3" };
  const pSp = { pane: "psp", terminal: null, mod: "usagi-pane" };
  assert.equal(tabLayoutSig([p1, pSp, p2]), "p1,p2");
  // Solo pane -> in-place spacer immediately
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1] }), "spacer");
  // Cached mode wins immediately when no non-spacer inline-collapsed sibling exists
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2, p3], cachedMode: "inline-up" }), "inline-up");
  // Existing vertical inline-collapsed sibling without spacer forces safe fallback to probe (for 3+ panes)
  assert.equal(inferCollapseModeFromWidths({ paneId: "p2", tabPanes: [p1, p2, p3], inlineMap: { p1: {} }, cachedMode: "inline-down" }), null);
  // 2-pane vertical split (`p1 / p2`) & horizontal split (`p1 | p2`)
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2], widthsByPane: { p1: 1180, p2: 1180 }, mainWidth: 1200 }), "inline-up");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p2", tabPanes: [p1, p2], widthsByPane: { p1: 1180, p2: 1180 }, mainWidth: 1200 }), "inline-down");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2], widthsByPane: { p1: 590, p2: 590 }, mainWidth: 1200 }), "spacer");
  // 2-pane horizontal where right pane already collapsed with a spacer -> collapsing left still returns spacer with 0 probes!
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2, pSp], inlineMap: { p2: { spacerPane: "psp" } }, widthsByPane: { p1: 590, p2: 590 }, mainWidth: 1200 }), "spacer");
  // 3-pane `p1 / p2 / p3`
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1180, p2: 1180, p3: 1180 }, mainWidth: 1200 }), "inline-up");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p2", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1180, p2: 1180, p3: 1180 }, mainWidth: 1200 }), "spacer");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p3", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1180, p2: 1180, p3: 1180 }, mainWidth: 1200 }), "inline-down");
  // 3-pane `p1 / [p2 | p3]`
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1180, p2: 586, p3: 586 }, mainWidth: 1200 }), "inline-up");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p2", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1180, p2: 586, p3: 586 }, mainWidth: 1200 }), "spacer");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p3", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1180, p2: 586, p3: 586 }, mainWidth: 1200 }), "spacer");
  // 3-pane `p1 | p2 | p3`
  assert.equal(inferCollapseModeFromWidths({ paneId: "p2", tabPanes: [p1, p2, p3], widthsByPane: { p1: 390, p2: 390, p3: 390 }, mainWidth: 1200 }), "spacer");
  // 3-pane `[p1 / p2] | p3` (unequal columns)
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2, p3], widthsByPane: { p1: 720, p2: 720, p3: 460 }, mainWidth: 1200 }), "inline-up");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p2", tabPanes: [p1, p2, p3], widthsByPane: { p1: 720, p2: 720, p3: 460 }, mainWidth: 1200 }), "inline-down");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p3", tabPanes: [p1, p2, p3], widthsByPane: { p1: 720, p2: 720, p3: 460 }, mainWidth: 1200 }), "spacer");
  // 3-pane `[p1 / p2] | p3` with exact 50/50 widths -> ambiguous -> returns null (safe probe once & cache)
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2, p3], widthsByPane: { p1: 590, p2: 590, p3: 590 }, mainWidth: 1200 }), null);
  // Regression (Blocker 3): asymmetric horizontal splits (`1070 | 110`, `1150 | 40`, `1070 | [110 / 110]`, `1000 | 90 | 90`)
  // must NEVER be misclassified as full-width vertical inline splits!
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2], widthsByPane: { p1: 1070, p2: 110 }, mainWidth: 1200 }), "spacer");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p2", tabPanes: [p1, p2], widthsByPane: { p1: 1070, p2: 110 }, mainWidth: 1200 }), "spacer");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2], widthsByPane: { p1: 1150, p2: 40 }, mainWidth: 1200 }), "spacer");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2], widthsByPane: { p1: 1180 }, mainWidth: 1200 }), null);
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1070, p2: 110, p3: 110 }, mainWidth: 1200 }), "spacer");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p2", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1070, p2: 110, p3: 110 }, mainWidth: 1200 }), "inline-up");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p3", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1070, p2: 110, p3: 110 }, mainWidth: 1200 }), "inline-down");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1070, p2: 1070, p3: 110 }, mainWidth: 1200 }), "inline-up");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p2", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1070, p2: 1070, p3: 110 }, mainWidth: 1200 }), "inline-down");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p3", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1070, p2: 1070, p3: 110 }, mainWidth: 1200 }), "spacer");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1000, p2: 90, p3: 90 }, mainWidth: 1200 }), "spacer");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1180, p2: 1070, p3: 110 }, mainWidth: 1200 }), "inline-up");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p2", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1180, p2: 1070, p3: 110 }, mainWidth: 1200 }), "spacer");
  assert.equal(inferCollapseModeFromWidths({ paneId: "p1", tabPanes: [p1, p2, p3], widthsByPane: { p1: 1180, p2: 1130, p3: 46 }, mainWidth: 1200 }), null);
});
