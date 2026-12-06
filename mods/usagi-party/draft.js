// Pure unsent-draft detector and multi-pane flash target planner for Usagi SQUAD.
// Detects typed-but-unsent user drafts in agent terminal prompt boxes (Antigravity, Claude Code,
// Codex, OpenCode, Pi, Gemini, Kimi, Copilot) while rejecting placeholders and approval menus.
// Tested by `node draft.test.mjs`.

const ANSI_RE = /\x1b(?:\[[0-9;?]*[A-Za-z]|\][^\x07\x1b]*(?:\x07|\x1b\\))/g;
const RULE_RE = /^\s*[─━═\-]{12,}\s*$/;
const BOX_TOP_RE = /^\s*[╭┌][─━═]{8,}[╮┐]\s*$/;
const BOX_BOT_RE = /^\s*[╰└][─━═]{8,}[╯┘]\s*$/;
const CURSOR_RE = /[█▌▎▏▉▊▋▍▁\u200b-\u200d\ufeff]/g;

// Known empty-state placeholder ghost strings shown inside idle CLI prompt boxes.
const PLACEHOLDER_RES = [
  /^Try\s+"[^"]*"$/i,
  /^Ask\s+(?:Claude|Codex|Antigravity|Gemini|Kimi|OpenCode|Pi|Copilot|anything|a\s+follow-?up)/i,
  /^Message\s+(?:Claude|Codex|Antigravity|Gemini|Kimi|OpenCode|Pi|Copilot)/i,
  /^(?:Type|Enter|Send|Write|Queue)\s+(?:a\s+|your\s+)?(?:message|prompt|question|command|\/help)/i,
  /^(?:Improve documentation|Write tests|Explain this codebase|Find and fix a bug|Summarize recent commits)\b/i,
  /^(?:What would you like|How can I help|Press Enter to|Use \/help|Type @ to)/i,
  /^(?:请输入|输入消息|输入指令|问点什么|向\s*\S+\s*提问)/,
];

const FOOTER_NOISE_RE = /^(?:\?\s*(?:for\s+shortcuts|●)|[⏵▸●○◐◓◑◒]\s*(?:auto mode|bypass|plan mode|\d+\s*运行中|\[?\d{2}:\d{2}|Agent\()|shift\+tab|ctrl\+|esc\s+to\b|new task\?|上下文|tokens?\b)/i;
const APPROVAL_RE = /(?:Do you want to\s+(?:proceed|run|create|edit|make)|Allow\s+once|Yes,\s*allow|Esc\s+to\s+cancel|\b1\.\s*Yes\b)/i;

function stripAnsi(text) {
  return String(text ?? "").replace(ANSI_RE, "");
}

function cleanCandidate(raw) {
  const s = String(raw ?? "")
    .replace(CURSOR_RE, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return "";
  if (/^[>❯›»$%#\-─━═│|]+$/.test(s)) return "";
  for (const re of PLACEHOLDER_RES) {
    if (re.test(s)) return "";
  }
  return s;
}

function extractFromBoxLines(innerLines) {
  if (!innerLines.length) return null;
  const unwrapped = innerLines
    .map((l) => l.replace(/^\s*│\s?/, "").replace(/\s?│\s*$/, "").trimEnd())
    .filter((l) => l.trim().length > 0);
  if (!unwrapped.length) return null;
  const first = unwrapped[0];
  // Must start with an agent prompt marker (not a running-task status bullet `●` or approval menu `1. Yes`).
  const m = first.match(/^\s*([>❯›»])(?:\s+(.*))?$/);
  if (!m) return null;
  const parts = [];
  if (m[2] != null && m[2].trim()) parts.push(m[2].trim());
  for (let i = 1; i < unwrapped.length; i++) {
    const line = unwrapped[i].trim();
    if (!line || FOOTER_NOISE_RE.test(line)) continue;
    parts.push(line);
  }
  const text = cleanCandidate(parts.join(" "));
  return text || null;
}

/**
 * Inspect terminal screen output and return `{ text, preview }` when the user has typed
 * an unsent draft in the agent prompt box, or `null` otherwise.
 */
export function detectUnsentDraft(screenText, status = null) {
  if (!screenText || typeof screenText !== "string") return null;
  if (status === "blocked") return null;

  const lines = stripAnsi(screenText)
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/, ""));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (!lines.length) return null;

  const tail = lines.slice(-40);

  // 1. Check horizontal-rule or box-framed prompt boxes (Antigravity, Claude Code, Codex, OpenCode, Gemini, Pi, Kimi).
  // Scan adjacent rule/border pairs from bottom to top so a running-subagent status box below the prompt
  // (e.g. Antigravity's `● Agent(...)` bar) is skipped and we still inspect the real prompt box directly above it.
  const dividers = [];
  for (let i = 0; i < tail.length; i++) {
    if (RULE_RE.test(tail[i]) || BOX_TOP_RE.test(tail[i]) || BOX_BOT_RE.test(tail[i])) {
      dividers.push(i);
    }
  }

  let foundPromptBox = false;
  for (let k = dividers.length - 1; k >= 1; k--) {
    const top = dividers[k - 1];
    const bot = dividers[k];
    const span = bot - top - 1;
    if (span < 1 || span > 28) continue;
    // Ignore dividers far above the bottom prompt area.
    if (tail.length - 1 - bot > 12) break;
    const inner = tail.slice(top + 1, bot);
    const firstNonEmpty = inner.find((l) => l.trim().length > 0);
    if (!firstNonEmpty) continue;
    const unwrappedFirst = firstNonEmpty.replace(/^\s*│\s?/, "").replace(/\s?│\s*$/, "");
    if (/^\s*[>❯›»](?:\s|$)/.test(unwrappedFirst)) {
      foundPromptBox = true;
      const text = extractFromBoxLines(inner);
      if (!text) return null;
      return {
        text,
        preview: text.length > 36 ? `${text.slice(0, 35)}…` : text,
      };
    }
  }
  if (foundPromptBox) return null;

  // Reject approval / permission prompts when no boxed chat input was found.
  const bottomBlock = tail.slice(-10).join("\n");
  if (APPROVAL_RE.test(bottomBlock)) return null;

  // 2. Fallback for unboxed bottom prompt lines (older Codex / Claude / Copilot / Pi layouts).
  // Walk upward across trailing non-status lines; stop as soon as we hit a divider or non-prompt line.
  const lastDivider = dividers.length ? dividers[dividers.length - 1] : -1;
  const startIdx = Math.max(tail.length - 8, lastDivider + 1);
  for (let i = tail.length - 1; i >= startIdx; i--) {
    const line = tail[i].trim();
    if (!line || FOOTER_NOISE_RE.test(line)) continue;
    // Only match distinct agent prompt glyphs (`❯`, `›`, `»`) or a bare `>` on the bottommost content line.
    const m = line.match(/^([❯›»])(?:\s+(.*))?$/) || (i === tail.length - 1 ? line.match(/^(>)(?:\s+(.*))?$/) : null);
    if (!m) return null;
    const text = cleanCandidate(m[2] ?? "");
    if (!text) return null;
    return {
      text,
      preview: text.length > 36 ? `${text.slice(0, 35)}…` : text,
    };
  }
  return null;
}

const hasDraftContent = (info) => Boolean(info && (info.hasDraft === true || (typeof info.text === "string" && info.text.length > 0)));

/**
 * Carry forward previously detected drafts for still-live terminals that were intentionally skipped
 * on this tick (e.g. when the Herdr window is unfocused so idle polling pauses), while replacing
 * entries for every scanned terminal and pruning dead terminals.
 */
export function mergeCarriedDrafts(prevByTerminal, scannedAddrs, scannedDrafts, liveAddrs) {
  const merged = { ...(scannedDrafts ?? {}) };
  const scanned = scannedAddrs instanceof Set ? scannedAddrs : new Set(scannedAddrs ?? []);
  const live = liveAddrs instanceof Set ? liveAddrs : new Set(liveAddrs ?? []);
  for (const [addr, info] of Object.entries(prevByTerminal ?? {})) {
    if (!hasDraftContent(info)) continue;
    if (!live.has(addr)) continue;
    if (!scanned.has(addr)) merged[addr] = info;
  }
  return merged;
}

/**
 * Aggregate per-terminal drafts into lookup maps by terminal, tab, and space.
 * Strips volatile per-keystroke text/preview/timestamps so typing additional characters in an
 * already-flagged terminal keeps `JSON.stringify(summary)` invariant and avoids 20-mod `setShared` storms.
 */
export function summarizeDrafts(byTerminal) {
  const clean = {};
  const byTab = {};
  const bySpace = {};
  let total = 0;
  for (const [addr, info] of Object.entries(byTerminal ?? {})) {
    if (!hasDraftContent(info)) continue;
    clean[addr] = {
      hasDraft: true,
      space: info.space ?? null,
      spaceName: info.spaceName ?? null,
      tab: info.tab ?? null,
      tabName: info.tabName ?? null,
    };
    total++;
    if (info.tab) {
      byTab[info.tab] ??= [];
      byTab[info.tab].push(addr);
    }
    if (info.space) {
      bySpace[info.space] ??= [];
      bySpace[info.space].push(addr);
    }
  }
  for (const list of Object.values(byTab)) list.sort();
  for (const list of Object.values(bySpace)) list.sort();
  return { byTerminal: clean, byTab, bySpace, total };
}

/**
 * Resolve ALL unsent-draft terminals that must receive the rotating highlight border when
 * the user clicks a SQUAD entry (or header draft pill) targeting `targetAgent`.
 */
export function flashTargetsForAgent(targetAgent, draftsSummary) {
  if (!targetAgent || !draftsSummary) return [];
  const inTab = targetAgent.tab ? (draftsSummary.byTab?.[targetAgent.tab] ?? []) : [];
  if (inTab.length > 0) return [...inTab];
  if (targetAgent.address && draftsSummary.byTerminal?.[targetAgent.address]) {
    return [targetAgent.address];
  }
  return [];
}

/**
 * Pick the next draft-holding agent when clicking the SQUAD header `×N` draft badge:
 * prefers agents in OTHER spaces first (so switching back from another Space works immediately),
 * then cycles through all tabs that contain unsent drafts.
 */
export function pickNextDraftAgent(agentsList, draftsSummary, activeSpaceId, lastTabId = null) {
  if (!draftsSummary?.total) return null;
  const withDraft = (agentsList ?? []).filter((a) => Boolean(draftsSummary.byTerminal?.[a.address]));
  if (!withDraft.length) return null;
  // Deduplicate by tab (one representative agent per tab with drafts).
  const byTab = [];
  const seenTabs = new Set();
  for (const a of withDraft) {
    const key = a.tab ?? a.address;
    if (seenTabs.has(key)) continue;
    seenTabs.add(key);
    byTab.push(a);
  }
  const others = byTab.filter((a) => a.space && activeSpaceId && a.space !== activeSpaceId);
  const pool = others.length ? others : byTab;
  if (lastTabId) {
    const idx = pool.findIndex((a) => (a.tab ?? a.address) === lastTabId);
    if (idx >= 0 && pool.length > 1) return pool[(idx + 1) % pool.length];
  }
  return pool[0];
}

/**
 * Determine whether a SQUAD member should render as an expanded active card (`true`)
 * or stay in its collapsed single-line row (`false`). Unsent drafts on idle/resting
 * agents AND finished (`done`) agents intentionally collapse into the compact row so
 * finished agents show their flowing highlight border + animated mini avatar + Done/已完成 badge.
 */
export function shouldExpandSquadCard(status, { hasHook = false, hasQuestion = false } = {}) {
  return status === "blocked" || hasHook || hasQuestion || status === "working";
}

/** Update or remove a single terminal's draft entry without disturbing other live terminals. */
export function applySingleDraftUpdate(prevByTerminal, addr, nextEntry) {
  const merged = { ...(prevByTerminal ?? {}) };
  if (hasDraftContent(nextEntry)) merged[addr] = nextEntry;
  else delete merged[addr];
  return merged;
}

/** Prune cleared terminals from an active `usagi.draftFlash` payload so sending stops the flash immediately. */
export function pruneFlashTargets(flash, byTerminal) {
  if (!flash || !Array.isArray(flash.terminals) || !flash.terminals.length) return null;
  const kept = flash.terminals.filter((addr) => Boolean(byTerminal?.[addr]));
  if (!kept.length) return null;
  if (kept.length === flash.terminals.length) return flash;
  return { ...flash, terminals: kept };
}

export const FAST_PROBE_ACTIVE_MS = 2500;
export const FAST_PROBE_IDLE_MS = 6000;
export const FAST_PROBE_BACKOFF_STREAK = 2;

/**
 * Gentle background polling interval for the focused agent terminal:
 * reactive 0ms/120ms triggers handle focus switches and send/status flips immediately, while
 * settle polling runs at 2.5s (relaxing to 6s after 2 unchanged checks) so typing never hits fork() lock storms.
 */
export function nextFocusedProbeDelayMs(unchangedStreak = 0) {
  return Number(unchangedStreak) >= FAST_PROBE_BACKOFF_STREAK
    ? FAST_PROBE_IDLE_MS
    : FAST_PROBE_ACTIVE_MS;
}

export const idleAgentScanSig = (agent) =>
  `${agent?.status ?? ""}:${agent?.seq ?? 0}:${agent?.space ?? ""}:${agent?.space_name ?? ""}:${agent?.tab ?? ""}:${agent?.tab_name ?? ""}`;

/** Skip re-spawning `hc read` for unfocused idle/done agents whose status, sequence, and location have not changed. */
export function shouldScanIdleAgent(agent, scannedSigByAddr) {
  if (!agent?.address) return false;
  return scannedSigByAddr?.[agent.address] !== idleAgentScanSig(agent);
}

/** Monotonic probe sequence check so a slower full watch() never clobbers a newer fast probe. */
export function shouldAcceptDraftProbe(probeSeq, lastAppliedSeq = 0) {
  return Number(probeSeq) >= Number(lastAppliedSeq || 0);
}

/**
 * Merge scanned drafts with monotonic per-terminal sequence protection:
 * - Preserves newer fast-probe results when a slower full watch() finishes later.
 * - Carries forward live unscanned terminals (refreshing live space/tab metadata when `liveMetaByAddr` is supplied).
 * - Prunes closed terminals from both drafts and appliedSeqByAddr.
 */
export function mergeDraftResultsWithSeq({
  prevByTerminal,
  scannedAddrs,
  scannedDrafts,
  liveAddrs,
  probeSeq,
  appliedSeqByAddr,
  liveMetaByAddr = null,
}) {
  const prev = prevByTerminal ?? {};
  const scanned = scannedAddrs instanceof Set ? scannedAddrs : new Set(scannedAddrs ?? []);
  const live = liveAddrs instanceof Set ? liveAddrs : new Set(liveAddrs ?? []);
  const seqMap = appliedSeqByAddr && typeof appliedSeqByAddr === "object" ? { ...appliedSeqByAddr } : {};
  const getMeta = (addr) => (liveMetaByAddr instanceof Map ? liveMetaByAddr.get(addr) : liveMetaByAddr?.[addr]) ?? null;
  const merged = {};

  for (const addr of Object.keys(seqMap)) {
    if (!live.has(addr)) delete seqMap[addr];
  }

  for (const addr of live) {
    if (scanned.has(addr) && shouldAcceptDraftProbe(probeSeq, seqMap[addr])) {
      seqMap[addr] = probeSeq;
      const hit = scannedDrafts?.[addr];
      if (hasDraftContent(hit)) merged[addr] = hit;
    } else if (hasDraftContent(prev[addr])) {
      const meta = getMeta(addr);
      merged[addr] = meta
        ? {
          ...prev[addr],
          space: meta.space ?? prev[addr].space ?? null,
          spaceName: meta.space_name ?? meta.spaceName ?? prev[addr].spaceName ?? null,
          tab: meta.tab ?? prev[addr].tab ?? null,
          tabName: meta.tab_name ?? meta.tabName ?? prev[addr].tabName ?? null,
        }
        : prev[addr];
    }
  }
  return { merged, appliedSeqByAddr: seqMap };
}
