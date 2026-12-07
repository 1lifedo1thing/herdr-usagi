// Pure pointer-aware pane close target resolution, close-action planning,
// and rotating draft-flash header orbit geometry (zero Herdr / GPUI calls).
// Tested by `node close-plan.test.mjs`.

export const PANE_HEADER_H = 28;
export const ORBIT_STEPS = 16;

export const ORBIT_PALETTES = Object.freeze({
  draft: Object.freeze([
    { offset: 0, color: "#fff8d6", thick: 3 },
    { offset: -1, color: "#ffe066", thick: 3 },
    { offset: -2, color: "#ff9b42", thick: 2 },
  ]),
});

const isLegacySpacerPane = (pane) => Boolean(pane?.mod === "usagi-pane" && !pane.terminal);

/**
 * Compute pixel-crisp clockwise dual-beam orbiting border segments around a 28px pane header.
 * Used when flashing unsent-draft panes (`kind = "draft"`).
 */
export function paneOrbitSegments(width, height = PANE_HEADER_H, phase = 0, kind = "draft", steps = ORBIT_STEPS) {
  const trails = ORBIT_PALETTES[kind] ?? ORBIT_PALETTES.draft;
  const total = Math.max(4, Math.round(steps || ORBIT_STEPS));
  const sideSteps = Math.max(1, Math.floor(total / 8));
  const horizSteps = Math.max(1, Math.floor((total - sideSteps * 2) / 2));
  const topEnd = horizSteps - 1;
  const rightEnd = topEnd + sideSteps;
  const bottomEnd = rightEnd + horizSteps;
  const leftStart = bottomEnd + 1;
  const leftSteps = Math.max(1, total - leftStart);
  const W = Math.max(120, Math.round(width || 480));
  const H = Math.max(20, Math.round(height || PANE_HEADER_H));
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

/**
 * Resolve which pane in `tabPanes` should be closed on `Cmd+W` / `Cmd+Shift+W`:
 * 1. Direct GPUI `hoveredHeaderPane` (verified against fresh epoch and pointer movement).
 * 2. Window pointer `(x, y)` inside any pane's 28px header bar or full `[top .. paneBottom]` column band.
 * 3. Fallback to `focusedPaneId` (or first real pane in tab).
 */
export function resolveCloseTargetPane({
  tabPanes = [],
  headerBoxes = {},
  layoutEpoch = null,
  pointer = null,
  hoveredHeaderPane = null,
  mainBottom = null,
  focusedPaneId = null,
} = {}) {
  const realPanes = (tabPanes ?? []).filter((q) => q?.pane && !isLegacySpacerPane(q));
  if (!realPanes.length) return null;
  const freshBox = (id) => {
    const b = headerBoxes?.[id];
    if (!b || !(b.width > 0)) return null;
    if (layoutEpoch != null && b.epoch != null && b.epoch !== layoutEpoch) return null;
    return b;
  };
  if (hoveredHeaderPane && realPanes.some((q) => q.pane === hoveredHeaderPane)) {
    const hb = freshBox(hoveredHeaderPane);
    const pointerMovedAway = Boolean(
      hb
      && pointer
      && Number.isFinite(pointer.x)
      && Number.isFinite(pointer.y)
      && (
        pointer.x < hb.left - 6
        || pointer.x > hb.left + hb.width + 6
        || pointer.y < hb.top - 6
        || pointer.y > hb.top + Math.max(Number(hb.height) || PANE_HEADER_H, PANE_HEADER_H) + 8
      ),
    );
    const epochStale = Boolean(layoutEpoch != null && headerBoxes?.[hoveredHeaderPane]?.epoch != null && !hb);
    if (!pointerMovedAway && !epochStale) return hoveredHeaderPane;
  }
  if (pointer && Number.isFinite(pointer.x) && Number.isFinite(pointer.y)) {
    const px = pointer.x;
    const py = pointer.y;
    // Pass 1: exact 28px header-bar hit
    for (const q of realPanes) {
      const b = freshBox(q.pane);
      if (!b) continue;
      const h = Math.max(Number(b.height) || PANE_HEADER_H, PANE_HEADER_H);
      if (px >= b.left - 2 && px <= b.left + b.width + 2 && py >= b.top - 2 && py <= b.top + h + 2) {
        return q.pane;
      }
    }
    // Pass 2: full column-band hit (header through terminal body down to next vertical neighbor or mainBottom)
    const allBoxed = realPanes.filter((q) => Boolean(freshBox(q.pane)));
    for (const q of realPanes) {
      const b = freshBox(q.pane);
      if (!b) continue;
      if (px < b.left - 2 || px > b.left + b.width + 2 || py < b.top - 2) continue;
      let bottom = Number.isFinite(mainBottom) && mainBottom > b.top ? mainBottom : Infinity;
      for (const other of allBoxed) {
        if (other.pane === q.pane) continue;
        const bo = freshBox(other.pane);
        if (!bo) continue;
        const overlapX = Math.min(b.left + b.width, bo.left + bo.width) - Math.max(b.left, bo.left);
        if (overlapX > 16 && bo.top > b.top + 10 && bo.top - 2 < bottom) {
          bottom = bo.top - 2;
        }
      }
      if (py <= bottom) return q.pane;
    }
  }
  if (focusedPaneId && realPanes.some((q) => q.pane === focusedPaneId)) {
    return focusedPaneId;
  }
  return realPanes[0].pane;
}

/**
 * Compute the exact close operation for `targetPaneId` on `Cmd+W` (`mode = "session"`) or `Cmd+Shift+W` (`mode = "pane"`).
 */
export function planCloseAction({
  mode = "session",
  targetPaneId = null,
  tabPanes = [],
  spaceTabsCount = 1,
} = {}) {
  const realPanes = (tabPanes ?? []).filter((q) => q?.pane && !isLegacySpacerPane(q));
  const target = realPanes.find((q) => q.pane === targetPaneId) ?? null;
  if (!target) return { kind: "noop" };

  if (realPanes.length > 1 || mode === "pane") {
    return {
      kind: "close-pane",
      pane: target.pane,
      terminal: target.terminal ?? null,
    };
  }
  if ((Number(spaceTabsCount) || 0) > 1) {
    return { kind: "close-tab", pane: target.pane, terminal: target.terminal ?? null };
  }
  return { kind: "replace-last-tab", pane: target.pane, terminal: target.terminal ?? null };
}
