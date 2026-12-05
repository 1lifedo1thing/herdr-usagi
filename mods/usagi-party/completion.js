// Pure persistent work-completion tracker and flowing-border geometry for Usagi SQUAD.
// Keeps completed agents highlighted with a flowing emerald-gold border + animated shrunken
// avatar + "已完成"/"Done" badge across Herdr `done -> idle` transitions until the user clicks
// or switches focus to view that terminal (or the agent starts working again).
// Tested by `node completion.test.mjs`.

export const DONE_FLOW_STEPS = 16;

const FLOW_TRAILS = Object.freeze([
  { offset: 0, color: "#ecfff8", thick: 2 },
  { offset: -1, color: "#6ee7b7", thick: 2 },
  { offset: -2, color: "#ffe066", thick: 2 },
]);

const SPARKLES = Object.freeze(["★", "✦", "✧", "✦"]);
const HOP_OFFSETS = Object.freeze([1, 0, -2, 0]);

function sameUnseen(a, b) {
  const ka = Object.keys(a ?? {});
  const kb = Object.keys(b ?? {});
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!b || !(k in b)) return false;
    if ((a[k]?.at ?? 0) !== (b[k]?.at ?? 0)) {
      return false;
    }
  }
  return true;
}

/**
 * Reconcile persistent unviewed-completion markers against the latest live agent list.
 * - Records an entry whenever an agent transitions `working -> done`, `working -> idle`,
 *   or enters `done` from a non-`done` state.
 * - Never auto-expires on a timer when Herdr later settles `done -> idle`.
 * - Clears an entry only when:
 *   (a) the user switches focus INTO that terminal after initialization (including click-through activation),
 *   (b) the agent resumes `working` or enters `blocked`,
 *   (c) the user explicitly clicks the SQUAD row (`markDoneViewed`), or
 *   (d) the terminal closes.
 */
function sameKeys(a, b) {
  const ka = Object.keys(a ?? {});
  const kb = Object.keys(b ?? {});
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!b || !(k in b)) return false;
  return true;
}

export function reconcileUnseenDone({
  prevStatusByAddr = {},
  prevUnseen = {},
  prevDismissed = {},
  prevFocusedAddr = null,
  initialized = true,
  agentsList = [],
  now = Date.now(),
} = {}) {
  const live = new Set();
  const nextStatusByAddr = {};
  const nextUnseen = {};
  const nextDismissed = {};
  let curFocusedAddr = null;

  for (const a of agentsList ?? []) {
    if (!a?.address) continue;
    live.add(a.address);
    nextStatusByAddr[a.address] = a.status ?? null;
    if (a.focused && !curFocusedAddr) curFocusedAddr = a.address;
  }

  for (const [addr, info] of Object.entries(prevUnseen ?? {})) {
    if (info && live.has(addr)) nextUnseen[addr] = info;
  }
  for (const [addr, flag] of Object.entries(prevDismissed ?? {})) {
    if (flag && live.has(addr)) nextDismissed[addr] = true;
  }

  for (const a of agentsList ?? []) {
    if (!a?.address) continue;
    const addr = a.address;
    const prevSt = prevStatusByAddr?.[addr] ?? null;
    const curSt = a.status ?? null;
    if (curSt === "working" || curSt === "blocked") {
      delete nextUnseen[addr];
      delete nextDismissed[addr];
    } else if (curSt !== "done") {
      delete nextDismissed[addr];
      if (prevSt === "working" && curSt === "idle" && !nextUnseen[addr]) {
        nextUnseen[addr] = { at: now };
      }
    } else if (prevSt === "working" || (prevSt !== "done" && !nextDismissed[addr])) {
      if (!nextUnseen[addr]) {
        nextUnseen[addr] = { at: now };
      }
    }
  }

  // Only suppress focus-entry dismissal on the very first mount / hot-reload pass (`initialized === false`);
  // once initialized, any transition into `curFocusedAddr` (including `null -> addr` across a tab switch,
  // modal close, or click-through activation) is a genuine view of that terminal and dismisses its completion alert.
  if (initialized && curFocusedAddr && curFocusedAddr !== prevFocusedAddr) {
    if (nextUnseen[curFocusedAddr]) {
      delete nextUnseen[curFocusedAddr];
      if (nextStatusByAddr[curFocusedAddr] === "done") nextDismissed[curFocusedAddr] = true;
    }
  }

  return {
    unseen: nextUnseen,
    dismissed: nextDismissed,
    statusByAddr: nextStatusByAddr,
    focusedAddr: curFocusedAddr,
    changed: !sameUnseen(prevUnseen, nextUnseen),
    dismissedChanged: !sameKeys(prevDismissed, nextDismissed),
  };
}

/**
 * Preserve previous activity for live unreported terminals that were skipped (e.g. window unfocused)
 * or failed a transient `hc read`, preventing false `working -> idle` completion alerts.
 */
export function mergeCarriedActivity(prevActivity, polledActivity, polledAddrs, liveQuietAddrs) {
  const out = { ...(polledActivity ?? {}) };
  for (const addr of liveQuietAddrs ?? []) {
    if (polledAddrs?.has(addr) || addr in out) continue;
    if (prevActivity?.[addr]) out[addr] = prevActivity[addr];
  }
  return out;
}

/** Explicitly clear an unviewed completion badge when the user clicks that SQUAD entry. */
export function markDoneViewed(prevUnseen, addr) {
  if (!addr || !prevUnseen || !(addr in prevUnseen)) return prevUnseen ?? {};
  const next = { ...prevUnseen };
  delete next[addr];
  return next;
}

/**
 * Reconcile external completion dismissals (e.g. `UsagiPane.clearDoneBadge` when expanding/closing
 * collapsed panes) into `UsagiParty`'s local state so multi-pane expansion can never resurrect a
 * dismissed badge while newer completions (`info.at > disAt`) still alert normally.
 */
export function applyExternalDoneDismissals({
  unseen = {},
  dismissed = {},
  externalDismissedAt = {},
  statusByAddr = {},
} = {}) {
  if (!externalDismissedAt || typeof externalDismissedAt !== "object") {
    return { unseen: unseen ?? {}, dismissed: dismissed ?? {}, changed: false };
  }
  let changed = false;
  const nextUnseen = { ...(unseen ?? {}) };
  const nextDismissed = { ...(dismissed ?? {}) };
  for (const [addr, info] of Object.entries(nextUnseen)) {
    const disAt = Number(externalDismissedAt[addr]) || 0;
    const itemAt = Number(info?.at) || 0;
    if (disAt > 0 && disAt >= itemAt) {
      delete nextUnseen[addr];
      if (statusByAddr?.[addr] === "done") nextDismissed[addr] = true;
      changed = true;
    }
  }
  return { unseen: nextUnseen, dismissed: nextDismissed, changed };
}

/**
 * Compute pixel-crisp clockwise orbiting border beam segments for a collapsed SQUAD row
 * (`width × height`, default 26px tall). Two opposing trails orbit continuously.
 */
export function flowingBorderGeometry(width, height = 26, phase = 0, steps = DONE_FLOW_STEPS) {
  const total = Math.max(4, Math.round(steps || DONE_FLOW_STEPS));
  const sideSteps = Math.max(1, Math.floor(total / 8));
  const horizSteps = Math.max(1, Math.floor((total - sideSteps * 2) / 2));
  const topEnd = horizSteps - 1;
  const rightEnd = topEnd + sideSteps;
  const bottomEnd = rightEnd + horizSteps;
  const leftStart = bottomEnd + 1;
  const leftSteps = Math.max(1, total - leftStart);
  const W = Math.max(110, Math.round(width || 240));
  const H = Math.max(20, Math.round(height || 26));
  const beamW = Math.max(18, Math.min(54, Math.round(W * 0.2)));
  const sideH = Math.max(10, Math.min(H, Math.round(H * 0.58)));
  const segs = [];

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
    for (let tIdx = FLOW_TRAILS.length - 1; tIdx >= 0; tIdx--) {
      const tr = FLOW_TRAILS[tIdx];
      segs.push(place(head + tr.offset, tr.color, tr.thick, `b${b}-t${tIdx}`));
    }
  }
  return segs;
}

export function completionSparkleGlyph(phase = 0) {
  return SPARKLES[Math.floor(Math.max(0, phase) / 2) % SPARKLES.length];
}

export function completionHopOffset(phase = 0) {
  return HOP_OFFSETS[Math.max(0, phase) % HOP_OFFSETS.length];
}
