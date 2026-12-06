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
 * - Records an entry whenever an unviewed agent transitions `working -> done`, `working -> idle`,
 *   or enters `done` from a non-`done` state (i.e. unfocused pane, collapsed pane, or inactive Herdr window).
 * - Suppresses creating a sticky badge when the finishing agent is already open and focused in an active Herdr window.
 * - Never auto-expires on a timer when Herdr later settles `done -> idle`.
 * - Clears an entry when:
 *   (a) the user switches focus INTO that open terminal in an active window (or reactivates Herdr onto it),
 *   (b) the agent resumes `working` or enters `blocked`,
 *   (c) the user explicitly clicks the SQUAD row / expands the collapsed pane (`markDoneViewed`), or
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
  prevWindowActive = true,
  windowActive = true,
  focusedAddr = undefined,
  initialized = true,
  agentsList = [],
  now = Date.now(),
} = {}) {
  const live = new Set();
  const collapsedByAddr = new Map();
  const nextStatusByAddr = {};
  const nextUnseen = {};
  const nextDismissed = {};
  let rawFocusedAddr = focusedAddr !== undefined ? (focusedAddr || null) : null;
  const curWinActive = windowActive !== false;

  for (const a of agentsList ?? []) {
    if (!a?.address) continue;
    live.add(a.address);
    collapsedByAddr.set(a.address, Boolean(a.collapsed));
    nextStatusByAddr[a.address] = a.status ?? null;
    if (focusedAddr === undefined && a.focused && !rawFocusedAddr) rawFocusedAddr = a.address;
  }

  const curOpenFocused = rawFocusedAddr && !collapsedByAddr.get(rawFocusedAddr) ? rawFocusedAddr : null;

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
    const isViewedNow = Boolean(initialized && curWinActive && !a.collapsed && (a.focused || addr === curOpenFocused));
    if (curSt === "working" || curSt === "blocked") {
      delete nextUnseen[addr];
      delete nextDismissed[addr];
    } else if (curSt !== "done") {
      delete nextDismissed[addr];
      if (prevSt === "working" && curSt === "idle" && !nextUnseen[addr] && !isViewedNow) {
        nextUnseen[addr] = { at: now };
      }
    } else if (prevSt === "working" || (prevSt !== "done" && !nextDismissed[addr])) {
      if (isViewedNow) {
        delete nextUnseen[addr];
        nextDismissed[addr] = true;
      } else if (!nextUnseen[addr]) {
        nextUnseen[addr] = { at: now };
      }
    }
  }

  // Only suppress focus-entry dismissal on the very first mount / hot-reload pass (`initialized === false`);
  // once initialized, entering `curOpenFocused` (including `null -> addr` across tab switch, pane expand, or modal close)
  // OR reactivating the Herdr window onto `curOpenFocused` is a genuine view and dismisses its completion alert.
  if (initialized && curOpenFocused && curWinActive && (curOpenFocused !== prevFocusedAddr || prevWindowActive === false)) {
    if (nextUnseen[curOpenFocused]) {
      delete nextUnseen[curOpenFocused];
      if (nextStatusByAddr[curOpenFocused] === "done") nextDismissed[curOpenFocused] = true;
    }
  }

  return {
    unseen: nextUnseen,
    dismissed: nextDismissed,
    statusByAddr: nextStatusByAddr,
    focusedAddr: curOpenFocused,
    windowActive: curWinActive,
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

export function questionStamp(question) {
  if (!question) return null;
  if (question.at != null && question.at !== "") return String(question.at);
  const txt = String(question.text ?? "").trim();
  return txt || null;
}

export function isQuestionUnseen(addr, deed, seenQuestions) {
  const stamp = questionStamp(deed?.question);
  if (!stamp) return false;
  if (!addr || !seenQuestions) return true;
  return seenQuestions[addr] !== stamp;
}

export function markQuestionSeen(prevSeen, addr, deed) {
  const stamp = questionStamp(deed?.question);
  if (!addr || !stamp) return prevSeen ?? {};
  if (prevSeen?.[addr] === stamp) return prevSeen;
  return { ...(prevSeen ?? {}), [addr]: stamp };
}

function sameStringMap(a, b) {
  const ka = Object.keys(a ?? {});
  const kb = Object.keys(b ?? {});
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!b || a[k] !== b[k]) return false;
  }
  return true;
}

/**
 * Reconcile viewed-acknowledgement timestamps for finished-turn prose questions (`deeds.terminals[addr].question`)
 * so `? Asks you / 向你提问` alerts unfocused/collapsed/backgrounded windows and disappears as soon as viewed.
 */
export function reconcileSeenQuestions({
  prevSeen = {},
  prevFocusedAddr = null,
  prevWindowActive = true,
  windowActive = true,
  focusedAddr = undefined,
  initialized = true,
  agentsList = [],
  deedsMap = null,
} = {}) {
  const live = new Set();
  const collapsedByAddr = new Map();
  let rawFocusedAddr = focusedAddr !== undefined ? (focusedAddr || null) : null;
  const curWinActive = windowActive !== false;

  for (const a of agentsList ?? []) {
    if (!a?.address) continue;
    live.add(a.address);
    collapsedByAddr.set(a.address, Boolean(a.collapsed));
    if (focusedAddr === undefined && a.focused && !rawFocusedAddr) rawFocusedAddr = a.address;
  }

  const curOpenFocused = rawFocusedAddr && !collapsedByAddr.get(rawFocusedAddr) ? rawFocusedAddr : null;
  const nextSeen = {};

  if (deedsMap == null) {
    for (const [addr, val] of Object.entries(prevSeen ?? {})) {
      if (val && live.has(addr)) nextSeen[addr] = String(val);
    }
    return {
      seen: nextSeen,
      focusedAddr: curOpenFocused,
      windowActive: curWinActive,
      changed: !sameStringMap(prevSeen, nextSeen),
    };
  }

  for (const a of agentsList ?? []) {
    if (!a?.address) continue;
    const addr = a.address;
    const stamp = questionStamp(deedsMap[addr]?.question);
    if (!stamp) continue;
    if (prevSeen?.[addr] === stamp) {
      nextSeen[addr] = stamp;
      continue;
    }
    const isViewedNow = Boolean(initialized && curWinActive && !a.collapsed && (a.focused || addr === curOpenFocused));
    if (isViewedNow) {
      nextSeen[addr] = stamp;
    }
  }

  if (initialized && curOpenFocused && curWinActive && (curOpenFocused !== prevFocusedAddr || prevWindowActive === false)) {
    const stamp = questionStamp(deedsMap[curOpenFocused]?.question);
    if (stamp) nextSeen[curOpenFocused] = stamp;
  }

  return {
    seen: nextSeen,
    focusedAddr: curOpenFocused,
    windowActive: curWinActive,
    changed: !sameStringMap(prevSeen, nextSeen),
  };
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
