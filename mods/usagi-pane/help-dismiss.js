// Pure cross-mod HELP! ("blocked") dismissal state machine for Usagi Pixel.
// Synced identically by tools/sync_theme.py across usagi-party, usagi-help, usagi-pane,
// usagi-tabs, usagi-spaces, usagi-chronicle, usagi-hooks, usagi-agent-sessions, and usagi-session-tabs.
// Zero Herdr / GPUI calls — tested by `node mods/usagi-party/help-dismiss.test.mjs`.

export const DISMISSED_HELP_KEY = "usagi.dismissedHelp";

const STATUS_RANK = Object.freeze({ blocked: 4, done: 3, working: 2, idle: 1 });

function cleanMap(raw) {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

function sameDismissedMap(a, b) {
  const ma = cleanMap(a);
  const mb = cleanMap(b);
  const ka = Object.keys(ma);
  const kb = Object.keys(mb);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!(k in mb)) return false;
    const ea = ma[k];
    const eb = mb[k];
    if (!ea || !eb) return false;
    if ((ea.seq ?? null) !== (eb.seq ?? null)) return false;
    if ((ea.statusMs ?? null) !== (eb.statusMs ?? null)) return false;
    if ((ea.turn ?? null) !== (eb.turn ?? null)) return false;
  }
  return true;
}

/**
 * Extract the blocked-event epoch fingerprint for a terminal from `agents()` and/or `terminals()`.
 * Any advance in `seq`, `status_ms`, or `turn` identifies a new blocked event that must re-alert.
 */
export function helpEpochOf(agentEntry = null, termEntry = null) {
  const seqRaw = agentEntry?.seq != null && agentEntry.seq !== "" ? Number(agentEntry.seq) : NaN;
  const statusMsRaw = termEntry?.status_ms != null && termEntry.status_ms !== "" ? Number(termEntry.status_ms) : NaN;
  const turnRaw = termEntry?.turn != null && termEntry.turn !== "" ? Number(termEntry.turn) : NaN;
  return {
    seq: Number.isFinite(seqRaw) && seqRaw > 0 ? seqRaw : null,
    statusMs: Number.isFinite(statusMsRaw) && statusMsRaw > 0 ? statusMsRaw : null,
    turn: Number.isFinite(turnRaw) && turnRaw >= 0 ? turnRaw : null,
  };
}

/** Whether a recorded dismissal entry still applies to the terminal's current blocked epoch. */
export function isHelpDismissedEntry(entry, epoch = null) {
  if (!entry || typeof entry !== "object") return false;
  if (!epoch) return true;
  if (epoch.seq != null && entry.seq != null && epoch.seq !== entry.seq) return false;
  if (epoch.statusMs != null && entry.statusMs != null && epoch.statusMs !== entry.statusMs) return false;
  if (epoch.turn != null && entry.turn != null && epoch.turn !== entry.turn) return false;
  return true;
}

/** Check whether `address`'s current blocked state has already been acknowledged by entering its window. */
export function isHelpDismissed(address, dismissedMap, agentEntry = null, termEntry = null) {
  if (!address) return false;
  const entry = cleanMap(dismissedMap)[address];
  if (!entry) return false;
  return isHelpDismissedEntry(entry, helpEpochOf(agentEntry, termEntry));
}

/** Map a raw status to its UI-effective status (`"blocked"` -> `"idle"` when acknowledged). */
export function effectiveHelpStatus(rawStatus, address, dismissedMap, agentEntry = null, termEntry = null) {
  if (rawStatus !== "blocked") return rawStatus;
  return isHelpDismissed(address, dismissedMap, agentEntry, termEntry) ? "idle" : "blocked";
}

/**
 * Explicitly acknowledge/clear `HELP!` for `address` (used on `[ Go to terminal ]`, SQUAD card click,
 * pane header click, collapsed pane expand, and chronicle/hooks/session jump into the real window).
 * Idempotent for the same epoch so concurrent mods never trigger redundant `setShared` loops.
 */
export function markHelpDismissed(prevDismissed, address, { agentEntry = null, termEntry = null, now = Date.now() } = {}) {
  const base = cleanMap(prevDismissed);
  if (!address) return { dismissed: base, changed: false };
  const epoch = helpEpochOf(agentEntry, termEntry);
  const prev = base[address];
  const sameEpoch = Boolean(prev && isHelpDismissedEntry(prev, epoch));
  const merged = {
    seq: epoch.seq ?? (sameEpoch ? (prev.seq ?? null) : null),
    statusMs: epoch.statusMs ?? (sameEpoch ? (prev.statusMs ?? null) : null),
    turn: epoch.turn ?? (sameEpoch ? (prev.turn ?? null) : null),
    at: sameEpoch ? (prev.at ?? now) : now,
  };
  if (
    prev
    && (prev.seq ?? null) === merged.seq
    && (prev.statusMs ?? null) === merged.statusMs
    && (prev.turn ?? null) === merged.turn
  ) {
    return { dismissed: base, changed: false };
  }
  return {
    dismissed: { ...base, [address]: merged },
    changed: true,
  };
}

/**
 * Reconcile `shared("usagi.dismissedHelp")` against live agents, terminals, focus, and window activity:
 * - Prunes closed terminals, terminals that left `"blocked"`, and entries superseded by a new blocked epoch.
 * - Dismisses a blocked terminal when focus transitions into it (after initial mount) or when Herdr
 *   reactivates (`prevWindowActive === false -> windowActive === true`) directly onto that focused terminal.
 * - Backfills newly-known epoch fields (e.g. docked -> expanded into `agents()`) without losing dismissal.
 */
export function reconcileDismissedHelp({
  prevDismissed = {},
  prevFocusedAddr = null,
  prevWindowActive = true,
  initialized = true,
  windowActive = true,
  focusedAddr = undefined,
  agentsList = [],
  terminalsList = [],
  activityMap = null,
  now = Date.now(),
} = {}) {
  const prevMap = cleanMap(prevDismissed);
  const agentByAddr = new Map();
  let fallbackFocused = null;
  for (const a of agentsList ?? []) {
    if (!a?.address) continue;
    agentByAddr.set(a.address, a);
    if (a.focused && !fallbackFocused) fallbackFocused = a.address;
  }
  const termByAddr = new Map();
  for (const t of terminalsList ?? []) {
    if (!t?.address || t.state === "exited") continue;
    termByAddr.set(t.address, t);
  }

  const rawStatusOf = (addr) => {
    const ag = agentByAddr.get(addr) ?? null;
    const tm = termByAddr.get(addr) ?? null;
    if (ag?.status) return ag.status;
    if (tm?.status && tm.status !== "unknown") return tm.status;
    return activityMap?.[addr]?.status ?? null;
  };

  const next = {};
  for (const [addr, entry] of Object.entries(prevMap)) {
    if (!entry || typeof entry !== "object") continue;
    const ag = agentByAddr.get(addr) ?? null;
    const tm = termByAddr.get(addr) ?? null;
    if (!ag && !tm) continue;
    if (rawStatusOf(addr) !== "blocked") continue;
    const epoch = helpEpochOf(ag, tm);
    if (!isHelpDismissedEntry(entry, epoch)) continue;
    next[addr] = {
      seq: epoch.seq ?? (entry.seq ?? null),
      statusMs: epoch.statusMs ?? (entry.statusMs ?? null),
      turn: epoch.turn ?? (entry.turn ?? null),
      at: entry.at ?? now,
    };
  }

  const curFocusedAddr = focusedAddr !== undefined ? focusedAddr : fallbackFocused;
  const curWinActive = windowActive !== false;
  const prevStillAlive = !prevFocusedAddr || agentByAddr.has(prevFocusedAddr) || termByAddr.has(prevFocusedAddr);
  const involuntaryBgFallback = Boolean(!curWinActive && prevFocusedAddr && !prevStillAlive);
  const enteredFocus = Boolean(initialized && curFocusedAddr && curFocusedAddr !== prevFocusedAddr && !involuntaryBgFallback);
  const returnedToWindow = Boolean(initialized && curFocusedAddr && curWinActive && prevWindowActive === false);

  if ((enteredFocus || returnedToWindow) && rawStatusOf(curFocusedAddr) === "blocked") {
    const ag = agentByAddr.get(curFocusedAddr) ?? null;
    const tm = termByAddr.get(curFocusedAddr) ?? null;
    const res = markHelpDismissed(next, curFocusedAddr, { agentEntry: ag, termEntry: tm, now });
    Object.assign(next, res.dismissed);
  }

  return {
    dismissed: next,
    focusedAddr: curFocusedAddr ?? null,
    windowActive: curWinActive,
    changed: !sameDismissedMap(prevMap, next),
  };
}

/**
 * Compute UI-effective status for a Herdr tab: suppresses `"blocked"` when every blocked terminal
 * in that tab has been acknowledged, falling back to the highest remaining status in the tab.
 */
export function effectiveTabStatus(tab, panesList = [], agentsList = [], terminalsList = [], dismissedMap = {}, activityMap = null) {
  if (!tab || tab.status !== "blocked") return tab?.status ?? null;
  const agentByAddr = new Map();
  for (const a of agentsList ?? []) if (a?.address) agentByAddr.set(a.address, a);
  const termByAddr = new Map();
  for (const t of terminalsList ?? []) if (t?.address && t.state !== "exited") termByAddr.set(t.address, t);
  const paneByAddr = new Map();
  const addrs = new Set();

  for (const p of panesList ?? []) {
    if (p?.tab === tab.id && p.terminal) {
      addrs.add(p.terminal);
      paneByAddr.set(p.terminal, p);
    }
  }
  for (const a of agentsList ?? []) {
    if (a?.tab === tab.id && a.address) addrs.add(a.address);
  }

  let sawBlocked = false;
  let best = null;
  let bestRank = 0;
  for (const addr of addrs) {
    const ag = agentByAddr.get(addr) ?? null;
    const tm = termByAddr.get(addr) ?? null;
    const pn = paneByAddr.get(addr) ?? null;
    const rawSt = ag?.status ?? pn?.status ?? (tm?.status && tm.status !== "unknown" ? tm.status : null) ?? activityMap?.[addr]?.status ?? null;
    if (rawSt === "blocked") sawBlocked = true;
    const eff = effectiveHelpStatus(rawSt, addr, dismissedMap, ag, tm);
    const rank = STATUS_RANK[eff] ?? 0;
    if (rank > bestRank) {
      bestRank = rank;
      best = eff;
    }
  }
  if (!sawBlocked) return tab.status;
  return best ?? "idle";
}

/**
 * Compute UI-effective status for a Herdr space across all of its tabs.
 */
export function effectiveSpaceStatus(space, panesList = [], agentsList = [], terminalsList = [], dismissedMap = {}, activityMap = null) {
  if (!space || space.status !== "blocked") return space?.status ?? null;
  const tabs = space.tabs ?? [];
  if (!tabs.length) return space.status;
  let best = null;
  let bestRank = 0;
  for (const tb of tabs) {
    const st = effectiveTabStatus(tb, panesList, agentsList, terminalsList, dismissedMap, activityMap);
    const rank = STATUS_RANK[st] ?? 0;
    if (rank > bestRank) {
      bestRank = rank;
      best = st;
    }
  }
  return best ?? "idle";
}

/**
 * Reconcile the open `usagi-help` dialog's target on tick/shared-state updates:
 * - Never interrupts while the user is actively typing (`userTyping`).
 * - Keeps an intentionally opened empty dialog (`current === null`) open until Esc.
 * - When an actively displayed blocked target clears or is dismissed (user entered its real window),
 *   switches to the next queued blocked agent, or auto-dismisses the dialog if none remain.
 */
export function reconcileHelpDialogTarget({
  current = null,
  pinned = null,
  pinnedBlocked = false,
  queue = [],
  userTyping = false,
  stillBlocked = false,
  dismissed = false,
} = {}) {
  if (userTyping) {
    return { action: "keep", nextTarget: current, nextPinned: pinned };
  }
  const nextPinned = pinned && pinnedBlocked && (!stillBlocked || dismissed) ? null : pinned;
  const baseQ = Array.isArray(queue) ? queue : [];
  const effectiveQ = nextPinned ? [nextPinned, ...baseQ.filter((x) => x !== nextPinned)] : baseQ;

  if (current && !effectiveQ.includes(current)) {
    const next = effectiveQ[0] ?? null;
    if (!next) return { action: "dismiss", nextTarget: null, nextPinned: null };
    return { action: "switch", nextTarget: next, nextPinned };
  }
  if (!current && effectiveQ.length > 0) {
    return { action: "switch", nextTarget: effectiveQ[0], nextPinned };
  }
  return { action: "keep", nextTarget: current, nextPinned };
}
