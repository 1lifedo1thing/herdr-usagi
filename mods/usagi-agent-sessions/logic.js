// Pure session grouping, filtering, formatting, and resume-argv helpers for Pi & OpenCode.
// Tested by `node logic.test.mjs`.

export const DAY_MS = 86400000;

export const FILTERS = Object.freeze([
  { id: "all", label: "All", keep: () => true },
  { id: "7d", label: "7d", keep: (g) => g === "Today" || g === "Yesterday" || g === "Last 7 days" },
  { id: "30d", label: "30d", keep: (g) => g !== "Older" },
  { id: "older", label: "Older", keep: (g) => g === "Older" },
]);

export function dateGroup(ms, now = Date.now()) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const start = today.getTime();
  if (ms >= start) return "Today";
  if (ms >= start - DAY_MS) return "Yesterday";
  if (ms >= start - 6 * DAY_MS) return "Last 7 days";
  if (ms >= start - 29 * DAY_MS) return "Last 30 days";
  return "Older";
}

export function formatShortAge(ms, now = Date.now()) {
  const diff = Math.max(0, now - ms);
  const m = Math.floor(diff / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

export function cleanTitle(raw, fallback = "Untitled") {
  const s = String(raw ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return fallback;
  return s.length > 96 ? `${s.slice(0, 95)}…` : s;
}

export function folderName(cwd) {
  const clean = String(cwd ?? "").replace(/[\\/]+$/, "");
  if (!clean) return "~";
  return clean.split(/[\\/]/).pop() || clean;
}

export function sessionIdFromPath(dir, stem, rootDirName) {
  if (!dir || dir === rootDirName) return stem;
  return stem === "events" ? dir : `${dir}/${stem}`;
}

export function resumeArgv(agent, session) {
  if (agent === "pi") return ["pi", "--session", session.path || session.id];
  if (agent === "opencode") return ["opencode", "-s", session.id];
  if (agent === "antigravity") return ["agy", "--resume", session.id];
  if (agent === "hermes") return typeof session.id === "string" && /^[\w][\w-]{0,127}$/.test(session.id)
    ? ["hermes", "--resume", session.id] : null;
  if (agent === "gemini") return ["gemini", "--resume", session.id];
  if (agent === "kimi") return ["kimi", "--session", session.id];
  if (agent === "copilot") return ["copilot", "--resume", session.id];
  return [agent];
}

/** Parse official `agy conversations list` tabular stdout into session entries sorted newest first. */
export function parseAgyConversationsTable(stdout, homeDir = "~") {
  const sessions = [];
  for (const rawLine of String(stdout ?? "").split(/\r?\n/)) {
    const m = rawLine.match(/^([0-9a-f-]{8,})\s+\S+\s+\S+\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s+(\S+)\s+(.*)$/i);
    if (!m) continue;
    const [, id, dateStr, status, rawTitle] = m;
    const ts = Date.parse(dateStr.replace(" ", "T"));
    const title = cleanTitle(rawTitle === "(untitled)" ? "" : rawTitle, `Conversation ${id.slice(0, 8)}`);
    sessions.push({
      id,
      path: null,
      cwd: homeDir,
      title,
      model: null,
      provider: "Antigravity",
      status,
      turns: 0,
      createdAt: Number.isFinite(ts) ? ts : 0,
      updatedAt: Number.isFinite(ts) ? ts : 0,
    });
  }
  sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  return sessions;
}

export function filterAndGroup(sessions, filterId = "all", now = Date.now()) {
  const filter = FILTERS.find((f) => f.id === filterId) ?? FILTERS[0];
  const counts = { all: 0, "7d": 0, "30d": 0, older: 0 };
  const groups = new Map();
  const sorted = [...(sessions ?? [])].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  for (const s of sorted) {
    const g = dateGroup(s.updatedAt ?? 0, now);
    counts.all++;
    if (g === "Today" || g === "Yesterday" || g === "Last 7 days") counts["7d"]++;
    if (g !== "Older") counts["30d"]++;
    else counts.older++;
    if (!filter.keep(g)) continue;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(s);
  }
  return { counts, groups: [...groups.entries()] };
}

/**
 * Only auto-trigger an initial `list.mjs` refresh from `render()` when the History tab is
 * enabled AND actively selected, and an initial attempt has not yet run (preventing both `t=0`
 * 6-process bursts while Quota is active and infinite retry loops if `list.mjs` fails).
 */
export function shouldAutoRefreshOnRender({
  checkingMode = false,
  initialTried = false,
  loading = false,
  prefs = null,
  agent = "pi",
  sessionsActiveId = null,
} = {}) {
  if (checkingMode || initialTried || loading) return false;
  if (prefs?.historyMenu !== true) return false;
  if (prefs?.[`${agent}Tab`] === false) return false;
  return sessionsActiveId === "sessions-history";
}

/**
 * Normalize `sessions` after a `list.mjs` attempt so a failed initial load settles to `[]`
 * instead of staying `null` forever, while transient errors on later polls preserve prior items.
 */
export function resolveSessionsAfterAttempt(prevSessions, loadedSessions) {
  if (Array.isArray(loadedSessions)) return loadedSessions;
  return Array.isArray(prevSessions) ? prevSessions : [];
}
