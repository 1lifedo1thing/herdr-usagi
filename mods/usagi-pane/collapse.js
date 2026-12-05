// Pure in-place pane-collapse state, probe classification, dock sizing, animated orbit geometry,
// and switch-safe reconciliation helpers (zero Herdr / GPUI calls).
// Vertical splits with an open vertical sibling collapse in-place via native `pane.resize` down to the 28px header bar;
// horizontal-only splits, solo panes, and non-vertically-shrinkable panes collapse in-place at the top of their exact
// column via a zero-PTY transparent `usagi-pane` spacer pane underneath (legacy bottom dock kept hidden for upgrades).
// Tested by `node collapse.test.mjs`.

export const DOCK_ROW_H = 32; // 2px top + 28px inner header + 2px bottom — pixel-identical to inline-collapsed pane outer height
export const DOCK_ROW_GAP = 8; // Matches default pane gap (`8px`) in layouts/usagi-pixel.json
export const DOCK_MAX_H = 192; // Fits 5 docked rows (5*32 + 4*8) before vertical scrolling
export const PANE_HEADER_H = 28;
export const PANE_BORDER_PX = 2;
export const HERDR_MIN_PANE_PX = 24; // Empirically verified fixed minimum outer pane height at `pane.resize(3000)` across viewports (936px..1177px+)
export const INLINE_EXPAND_GRACE_MS = 700;
export const DOCK_PARK_GRACE_MS = 1800;
export const INLINE_COLLAPSED_MAX_ROWS = 3;
export const ORBIT_STEPS = 16;

export const ORBIT_PALETTES = Object.freeze({
  working: Object.freeze([
    { offset: 0, color: "#eef8ff", thick: 2 },
    { offset: -1, color: "#7dd3fc", thick: 2 },
    { offset: -2, color: "#60a5fa", thick: 2 },
  ]),
  done: Object.freeze([
    { offset: 0, color: "#ecfff8", thick: 2 },
    { offset: -1, color: "#6ee7b7", thick: 2 },
    { offset: -2, color: "#ffe066", thick: 2 },
  ]),
  draft: Object.freeze([
    { offset: 0, color: "#fff8d6", thick: 3 },
    { offset: -1, color: "#ffe066", thick: 3 },
    { offset: -2, color: "#ff9b42", thick: 2 },
  ]),
});

const WORKING_HOP = Object.freeze([0, -1, -2, -1]);
const WORKING_SPARKS = Object.freeze(["⚔", "✦", "⚡", "✦"]);
const DONE_SPARKS = Object.freeze(["★", "✦", "✧", "✦"]);

export function estimatePanePx(rows, cfg = {}) {
  const fontSize = Number(cfg?.font_size) > 0 ? Number(cfg.font_size) : 12;
  const lineHeight = Number(cfg?.terminal_line_height) > 0 ? Number(cfg.terminal_line_height) : 1;
  if (!Number.isFinite(rows) || rows <= 2) return 320;
  return Math.max(120, Math.min(900, Math.round(rows * fontSize * lineHeight * 1.28)));
}

/**
 * Compute logical pixels to add back after `pane.resize(collapseDir, 3000)` so an inline-collapsed
 * pane lands at exact `PANE_HEADER_H + 2 * PANE_BORDER_PX` (32px outer = full unclipped 28px header,
 * 0px terminal slit) instead of Herdr's fixed 24px minimum split height that clips the bottom 8px
 * of the title bar on EVERY monitor height (936px, 1177px, 4K, etc.).
 * When live `measuredHeaderH` from `on_size_change` reports a clipped height (`< headerHeight`),
 * computes the exact closed-loop deficit directly; otherwise uses `targetOuter - HERDR_MIN_PANE_PX` (8px).
 */
export function collapsedHeaderBumpPx(measuredHeaderH = null, headerHeight = PANE_HEADER_H, borderPx = PANE_BORDER_PX) {
  const hdr = Number(headerHeight) > 0 ? Number(headerHeight) : PANE_HEADER_H;
  const bdr = Number.isFinite(Number(borderPx)) && Number(borderPx) >= 0 ? Number(borderPx) : PANE_BORDER_PX;
  if (Number.isFinite(measuredHeaderH) && measuredHeaderH > 0 && measuredHeaderH < hdr - 0.25) {
    return Math.max(1, Math.min(24, Math.ceil(hdr - measuredHeaderH)));
  }
  const targetOuter = hdr + bdr * 2;
  // +1px margin keeps the full 28px header + bottom border unclipped even if a bottom dock opens and slightly scales split weights.
  return Math.max(0, Math.min(24, Math.round(targetOuter + 1 - HERDR_MIN_PANE_PX)));
}

/** True when a pane is an internal transparent `usagi-pane` empty spacer backing an in-place collapsed column. */
export function isSpacerPane(pane) {
  return Boolean(pane?.mod === "usagi-pane" && !pane.terminal);
}

/**
 * Build a stable signature for a tab's open pane arrangement so cached collapse directions
 * remain valid across repeat collapse/expand cycles and invalidate whenever panes split/close.
 */
export function tabLayoutSig(tabPanes = []) {
  return (tabPanes ?? []).filter((q) => q?.pane && !isSpacerPane(q)).map((q) => q.pane).join(",");
}

/**
 * Only cache geometric/probed collapse mode when no non-spacer inline-collapsed sibling exists in the tab.
 * Otherwise collapsing the second pane of `p1 / p2` while `p1` is collapsed would poison the cache with `"spacer"`
 * and permanently break adaptive vertical resize once both panes are expanded again.
 */
export function shouldCacheCollapseMode(tabPanes = [], inlineMap = {}) {
  const realPanes = (tabPanes ?? []).filter((q) => q?.pane && !isSpacerPane(q));
  return !Object.entries(inlineMap ?? {}).some(([id, info]) =>
    Boolean(info) && !info.spacerPane && realPanes.some((q) => q.pane === id),
  );
}

/**
 * Zero-probe geometric fast-path classifier using live pane header widths (`on_size_change`)
 * and cached probe results. Avoids multi-`SIGWINCH` resize probing and `hc get` spawns on TUI panes
 * whenever geometry uniquely determines the mode:
 * - `"inline-up"` / `"inline-down"`: vertical split with an open vertical sibling that adapts to fill space.
 * - `"spacer"`: horizontal split, solo pane, middle of 3+ stack, or column with no open vertical sibling ->
 *   collapses IN-PLACE at the top of its exact column using a transparent mod spacer underneath (never jumps to bottom dock!).
 * - Requires measured widths for ALL real panes in the tab before inferring from geometry (prevents
 *   misclassifying asymmetric horizontal splits like `1070 | 110` as vertical!).
 */
export function inferCollapseModeFromWidths({
  paneId,
  tabPanes = [],
  inlineMap = {},
  widthsByPane = {},
  mainWidth = 0,
  cachedMode = null,
} = {}) {
  const realPanes = (tabPanes ?? []).filter((q) => q?.pane && !isSpacerPane(q));
  const hasInlineWithoutSpacer = Object.entries(inlineMap ?? {}).some(([id, info]) =>
    Boolean(info) && !info.spacerPane && realPanes.some((q) => q.pane === id),
  );
  if (!hasInlineWithoutSpacer && (cachedMode === "inline-up" || cachedMode === "inline-down" || cachedMode === "spacer")) {
    return cachedMode;
  }
  const n = realPanes.length;
  if (!paneId) return null;
  if (n === 1) return realPanes[0].pane === paneId ? "spacer" : null;
  if (n <= 0) return null;
  const idx = realPanes.findIndex((q) => q.pane === paneId);
  if (idx < 0) return null;

  const mw = Number(mainWidth);
  if (!Number.isFinite(mw) || mw <= 0) return null;
  const allHaveWidths = realPanes.every((q) => Number.isFinite(Number(widthsByPane?.[q.pane])) && Number(widthsByPane[q.pane]) > 0);
  if (!allHaveWidths) return null;
  const ws = realPanes.map((q) => Number(widthsByPane[q.pane]));

  // 2-pane tab: check horizontal sum FIRST so asymmetric splits (`1070 | 110`) ALWAYS use in-place spacer instead of misclassifying as vertical.
  if (n === 2) {
    if (ws[0] + ws[1] <= mw * 1.04) return "spacer";
    if (hasInlineWithoutSpacer) return "spacer";
    if (ws[0] >= mw * 0.92 && ws[1] >= mw * 0.92) return idx === 0 ? "inline-up" : "inline-down";
    return null;
  }

  if (hasInlineWithoutSpacer) return null;

  // Complete 6-topology classification for 3-pane tabs (strict partition invariants; ambiguous ratios fall back to 1-time probe):
  if (n === 3) {
    const sumW = ws[0] + ws[1] + ws[2];
    // Class A: `A | B | C` (3 horizontal columns, symmetric or asymmetric) -> total width fits inside mainWidth.
    if (sumW <= mw * 1.03) return "spacer";
    // Class B: `A / B / C` (3 full-width vertical bands).
    if (ws.every((px) => px >= mw * 0.92) && sumW >= mw * 2.75) {
      return idx === 0 ? "inline-up" : idx === 2 ? "inline-down" : "spacer";
    }
    // Class C: `A / [B | C]` or `[A | B] / C` — exactly one full-width band at index 0 or 2 while the other two sum to ~mainWidth.
    const fullIndices = [0, 1, 2].filter((i) => ws[i] >= mw * 0.94);
    const nearFullCount = ws.filter((px) => px >= mw * 0.92).length;
    if (fullIndices.length === 1 && nearFullCount === 1) {
      const fIdx = fullIndices[0];
      if (fIdx === 0 || fIdx === 2) {
        const otherSum = sumW - ws[fIdx];
        if (otherSum >= mw * 0.85 && otherSum <= mw * 1.04) {
          if (idx === fIdx) return fIdx === 0 ? "inline-up" : "inline-down";
          return "spacer";
        }
      }
    }
    // Class D: `[A / B] | C` or `A | [B / C]` — vertically stacked adjacent pair shares width, lone column sums with pair to ~mainWidth.
    const pair = Math.abs(ws[0] - ws[1]) <= 16 && Math.abs(ws[2] - ws[0]) > 16
      ? { a: 0, b: 1, c: 2 }
      : Math.abs(ws[1] - ws[2]) <= 16 && Math.abs(ws[0] - ws[1]) > 16
        ? { a: 1, b: 2, c: 0 }
        : null;
    if (pair) {
      const colSum = ws[pair.a] + ws[pair.c];
      if (colSum >= mw * 0.88 && colSum <= mw * 1.04) {
        if (idx === pair.c) return "spacer";
        return idx === pair.a ? "inline-up" : "inline-down";
      }
    }
  }
  return null;
}

/**
 * Classify how a pane should collapse based on an 80px vertical `pane.resize` probe:
 * - `"inline-up"`: top pane of a vertical split (shrunk by `direction: "up"`).
 * - `"inline-down"`: bottom pane of a vertical split (shrunk by `direction: "down"`).
 * - `"spacer"`: horizontal-only split (neither moved rows), middle of a 3+ stack (both grew rows),
 *   shrinking would expand an already inline-collapsed sibling, or shrinking would collaterally
 *   crush another open horizontal neighbor sharing the same row (e.g. `top / [left | right]`).
 */
export function classifyVerticalProbe({
  beforeRows,
  afterUpRows,
  afterDownRows = null,
  inlineSiblingExpanded = false,
  collateralShrink = false,
} = {}) {
  if (inlineSiblingExpanded || collateralShrink) return "spacer";
  if (!Number.isFinite(beforeRows) || beforeRows <= 2) return "spacer";
  if (Number.isFinite(afterUpRows) && afterUpRows < beforeRows) return "inline-up";
  if (Number.isFinite(afterDownRows) && afterDownRows < beforeRows) return "inline-down";
  return "spacer";
}

/** Any live, non-zoomed, non-spacer, non-already-collapsed terminal pane can collapse in place. */
export function canCollapsePane(pane, _tabPanes = [], inlineMap = {}) {
  if (!pane?.pane || !pane.terminal || pane.zoomed || isSpacerPane(pane)) return false;
  if (inlineMap?.[pane.pane]) return false;
  return true;
}

/** Pick an open real terminal sibling pane in the same tab to receive keyboard focus after collapsing `paneId`. */
export function pickFallbackFocusPane(paneId, tabPanes = [], inlineMap = {}) {
  return (tabPanes ?? []).find((q) => q?.pane && q.pane !== paneId && q.terminal && !isSpacerPane(q) && !inlineMap?.[q.pane]) ?? null;
}

/**
 * Plan how `splitFromPane(p, direction)` should behave when `p` is currently inline-collapsed:
 * - `direction === "right"`: expand `p` first (closing its spacer if any) so the horizontal split is not crushed to 28px.
 * - `direction === "down"` when `p` has a `spacerPane`: replace the empty spacer directly underneath `p` with the new terminal!
 * - `direction === "down"` on a top-collapsed pane (`collapseDir !== "down"`): keep `p` inline-collapsed
 *   at 32px directly above the newly opened pane (grown downward with default 8px gap).
 * - `direction === "down"` on a bottom-collapsed pane (`collapseDir === "down"`): open `newPane` directly
 *   below `p` and grow `newPane` upward so `p` stays collapsed right above `newPane` without jumping to the bottom dock.
 */
export function planSplitFromCollapsed(info, direction) {
  if (!info) return { action: "normal-split" };
  if (direction === "right") return { action: "expand-then-split-right", spacerPane: info.spacerPane ?? null };
  if (info.spacerPane) return { action: "replace-spacer-with-terminal", spacerPane: info.spacerPane };
  if (info.collapseDir === "down") {
    return { action: "split-down-keep-middle", newPaneGrowDir: "up", wantPx: info.restorePx || 320 };
  }
  return { action: "split-down-keep-top", newPaneGrowDir: "down", wantPx: info.restorePx || 320 };
}

/**
 * Resolve which pane should receive `pane.resize(collapseDir, 3000)` when re-clamping a previously
 * collapsed sibling `sibPaneId` that was temporarily expanded during a vertical resize probe on `probedPaneId`.
 * Using the below-neighbor (`collapseResizePaneId` / `spacerPane` / `probedPaneId`) prevents `"up"` on a
 * middle-collapsed pane from pulling its top edge upward and crushing the pane above it.
 */
export function resolveReclampCollapseTarget(sibPaneId, sInfo, livePaneIds, probedPaneId = null) {
  const has = (id) => Boolean(id && (livePaneIds instanceof Set ? livePaneIds.has(id) : Array.isArray(livePaneIds) && livePaneIds.includes(id)));
  if (has(sInfo?.collapseResizePaneId)) return sInfo.collapseResizePaneId;
  if (has(sInfo?.spacerPane)) return sInfo.spacerPane;
  if ((sInfo?.collapseDir || "up") === "up" && probedPaneId && probedPaneId !== sibPaneId && has(probedPaneId)) {
    return probedPaneId;
  }
  return sibPaneId;
}

/** Compute logical pixel height for the bottom collapsed title-bar dock (0 when empty). */
export function dockHeightPx(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n <= 0) return 0;
  return Math.min(DOCK_MAX_H, n * DOCK_ROW_H + Math.max(0, n - 1) * DOCK_ROW_GAP);
}

/**
 * Compute pixel-crisp clockwise dual-beam orbiting border segments around a 28px collapsed title bar.
 * Used for working highlight (cyan), unseen completion (emerald-gold), and draft flash (gold-amber).
 */
export function paneOrbitSegments(width, height = 28, phase = 0, kind = "working", steps = ORBIT_STEPS) {
  const trails = ORBIT_PALETTES[kind] ?? ORBIT_PALETTES.working;
  const total = Math.max(4, Math.round(steps || ORBIT_STEPS));
  const sideSteps = Math.max(1, Math.floor(total / 8));
  const horizSteps = Math.max(1, Math.floor((total - sideSteps * 2) / 2));
  const topEnd = horizSteps - 1;
  const rightEnd = topEnd + sideSteps;
  const bottomEnd = rightEnd + horizSteps;
  const leftStart = bottomEnd + 1;
  const leftSteps = Math.max(1, total - leftStart);
  const W = Math.max(120, Math.round(width || 480));
  const H = Math.max(20, Math.round(height || 28));
  const beamW = Math.max(28, Math.min(84, Math.round(W * 0.16)));
  const sideH = Math.max(10, Math.min(H, Math.round(H * 0.6)));
  const out = [];

  const place = (step, color, thick, key) => {
    const s = ((step % total) + total) % total;
    if (s <= topEnd) {
      const frac = topEnd > 0 ? s / topEnd : 0;
      return { key, edge: "top", left: Math.round(frac * (W - beamW)), top: 0, w: beamW, h: thick, color };
    }
    if (s <= rightEnd) {
      const idx = s - (topEnd + 1);
      const frac = sideSteps > 1 ? idx / (sideSteps - 1) : 0;
      return { key, edge: "right", right: 0, top: Math.round(frac * Math.max(0, H - sideH)), w: thick, h: sideH, color };
    }
    if (s <= bottomEnd) {
      const idx = bottomEnd - s;
      const frac = horizSteps > 1 ? idx / (horizSteps - 1) : 0;
      return { key, edge: "bottom", left: Math.round(frac * (W - beamW)), bottom: 0, w: beamW, h: thick, color };
    }
    const idx = total - 1 - s;
    const frac = leftSteps > 1 ? idx / (leftSteps - 1) : 0;
    return { key, edge: "left", left: 0, top: Math.round(frac * Math.max(0, H - sideH)), w: thick, h: sideH, color };
  };

  for (let b = 0; b < 2; b++) {
    const head = (phase + b * Math.floor(total / 2)) % total;
    for (let tIdx = trails.length - 1; tIdx >= 0; tIdx--) {
      const tr = trails[tIdx];
      out.push(place(head + tr.offset, tr.color, tr.thick, `b${b}-t${tIdx}`));
    }
  }
  return out;
}

export function workingHopOffset(phase = 0) {
  return WORKING_HOP[Math.max(0, phase) % WORKING_HOP.length];
}

export function workingSparkGlyph(phase = 0) {
  return WORKING_SPARKS[Math.floor(Math.max(0, phase) / 2) % WORKING_SPARKS.length];
}

export function doneSparkGlyph(phase = 0) {
  return DONE_SPARKS[Math.floor(Math.max(0, phase) / 2) % DONE_SPARKS.length];
}

/**
 * Reconcile persisted `usagi.collapsedInline` and `usagi.collapsedDocked` against live panes/terminals:
 * - Prunes inline entries whose pane closed, zoomed, became the tab's lone pane, or was manually expanded
 *   (manual-expand `scroll.len` check is strictly gated to the currently active, non-zoomed tab so switching
 *   tabs or zooming a sibling pane never causes false un-collapse!).
 * - Prunes docked entries whose terminal exited or was re-attached to a pane (after park grace).
 */
export function reconcileCollapsedState({
  inlineMap = {},
  dockedList = [],
  livePanes = [],
  liveTerminals = [],
  activeTabId = null,
  protectedSpacers = null,
  skipManualExpandCheck = false,
  now = Date.now(),
} = {}) {
  const paneById = new Map();
  const tabRealPaneCount = new Map();
  const tabHasZoom = new Set();
  const livePaneTerms = new Set();
  for (const p of livePanes ?? []) {
    if (!p?.pane) continue;
    paneById.set(p.pane, p);
    if (p.tab) {
      if (!isSpacerPane(p)) tabRealPaneCount.set(p.tab, (tabRealPaneCount.get(p.tab) ?? 0) + 1);
      if (p.zoomed) tabHasZoom.add(p.tab);
    }
    if (p.terminal) livePaneTerms.add(p.terminal);
  }
  const liveTermSet = new Set();
  for (const t of liveTerminals ?? []) {
    if (t?.address && t.state !== "exited") liveTermSet.add(t.address);
  }

  const nextInline = {};
  const keptSpacers = new Set();
  const orphanSpacers = new Set();
  const markOrphan = (spId) => {
    if (spId && paneById.has(spId) && !protectedSpacers?.has(spId)) orphanSpacers.add(spId);
  };

  for (const [paneId, entry] of Object.entries(inlineMap ?? {})) {
    if (!entry) continue;
    const p = paneById.get(paneId);
    const spId = entry.spacerPane || null;
    if (!p) {
      markOrphan(spId);
      continue;
    }
    if (p.zoomed) {
      markOrphan(spId);
      continue;
    }
    const age = now - (Number(entry.collapsedAt) || 0);
    if (spId) {
      // If user manually closed the spacer pane (`Cmd+W`), un-mark collapsed even for alt-screen TUIs (`scroll === null`).
      if (!paneById.has(spId)) {
        if (age >= INLINE_EXPAND_GRACE_MS) continue;
      }
    } else if ((tabRealPaneCount.get(p.tab) ?? 0) <= 1) {
      continue;
    }
    const isVisibleInActiveTab = (!activeTabId || p.tab === activeTabId) && !tabHasZoom.has(p.tab);
    if (!skipManualExpandCheck && isVisibleInActiveTab && age >= INLINE_EXPAND_GRACE_MS && p.scroll && Number.isFinite(p.scroll.len) && p.scroll.len > INLINE_COLLAPSED_MAX_ROWS) {
      markOrphan(spId);
      continue;
    }
    nextInline[paneId] = entry;
    if (spId && paneById.has(spId)) keptSpacers.add(spId);
  }

  // Any unreferenced transparent spacer pane left behind (e.g. after hot reload or manual owner close) is pruned automatically.
  for (const p of livePanes ?? []) {
    if (isSpacerPane(p) && !keptSpacers.has(p.pane) && !protectedSpacers?.has(p.pane)) {
      orphanSpacers.add(p.pane);
    }
  }

  const nextDocked = [];
  const seenTerms = new Set();
  for (const entry of Array.isArray(dockedList) ? dockedList : []) {
    const addr = entry?.terminal;
    if (!addr || seenTerms.has(addr)) continue;
    if (!liveTermSet.has(addr)) continue;
    const age = now - (Number(entry.collapsedAt) || 0);
    if (livePaneTerms.has(addr) && age >= DOCK_PARK_GRACE_MS) continue;
    seenTerms.add(addr);
    nextDocked.push(entry);
  }

  const inlineChanged = JSON.stringify(inlineMap ?? {}) !== JSON.stringify(nextInline);
  const dockedChanged = JSON.stringify(Array.isArray(dockedList) ? dockedList : []) !== JSON.stringify(nextDocked);
  return {
    inlineMap: nextInline,
    dockedList: nextDocked,
    orphanSpacers: [...orphanSpacers],
    inlineChanged,
    dockedChanged,
  };
}

/**
 * Filter docked entries belonging to `tabId` (strictly live terminals).
 * When `liveTabIds` is provided, also surfaces orphaned live entries whose parent tab was closed
 * so non-agent docked shells can never become permanently unreachable.
 */
export function dockedForTab(dockedList = [], tabId, liveTerminals = [], liveTabIds = null) {
  if (!tabId || !Array.isArray(dockedList) || !dockedList.length) return [];
  const live = new Set((liveTerminals ?? []).filter((t) => t?.address && t.state !== "exited").map((t) => t.address));
  const tabs = liveTabIds instanceof Set ? liveTabIds : (Array.isArray(liveTabIds) ? new Set(liveTabIds) : null);
  return dockedList.filter((e) => e?.terminal && live.has(e.terminal) && (e.tab === tabId || (tabs !== null && (!e.tab || !tabs.has(e.tab)))));
}
