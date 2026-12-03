// Pure resolver mapping a Herdr agent/pane to its crisp 16x16 pixel-art logo in
// mods/usagi-chrome/icons/agents/ and a clean display label (replacing bare unnamed tab numbers like "1").
// Kept pure (no herdr / gpui-kit imports) so Node tests cover it directly.
// Keep agentIconFor() in sync with mods/usagi-pane/agent-icons.js (mods cannot import outside their folder).

const DIR = "mods/usagi-chrome/icons/agents";

export const PIXEL_AGENTS = new Set([
  "antigravity",
  "claude",
  "codex",
  "pi",
  "grok",
  "gemini",
  "cursor",
  "copilot",
  "opencode",
  "amp",
  "kimi",
  "kiro",
  "dsh-tui",
  "crush",
  "goose",
  "hermes",
  "omp",
  "pig",
  "qoder",
]);

export const AGENT_LABELS = {
  antigravity: "Antigravity",
  claude: "Claude Code",
  codex: "Codex",
  pi: "Pi",
  grok: "Grok",
  gemini: "Gemini",
  cursor: "Cursor",
  copilot: "Copilot",
  opencode: "OpenCode",
  amp: "Amp",
  kimi: "Kimi",
  kiro: "Kiro",
  "dsh-tui": "DeepSeek",
  crush: "Crush",
  goose: "Goose",
  hermes: "Hermes",
  omp: "oh-my-pi",
  pig: "Pig",
  qoder: "Qoder",
  shell: "Shell",
  agent: "Agent",
};

const ALIASES = {
  "claude-code": "claude",
  claudecode: "claude",
  "claude code": "claude",
  "codex-cli": "codex",
  "openai-codex": "codex",
  agy: "antigravity",
  "antigravity-cli": "antigravity",
  "gemini-cli": "gemini",
  "google-gemini": "gemini",
  "cursor-agent": "cursor",
  "github-copilot": "copilot",
  "copilot-cli": "copilot",
  "grok-cli": "grok",
  "grok-code": "grok",
  "xai-grok": "grok",
  "pi-coding-agent": "pi",
  "pi-agent": "pi",
  "pi-cli": "pi",
  "oh-my-pi": "omp",
  ohmypi: "omp",
  "kimi-cli": "kimi",
  "kimi-code": "kimi",
  "kimi code": "kimi",
  "kiro-cli": "kiro",
  deepseek: "dsh-tui",
  "deepseek-harness": "dsh-tui",
  "deepseek harness": "dsh-tui",
  dsh: "dsh-tui",
  qodercli: "qoder",
  "hermes-agent": "hermes",
  "hermes agent": "hermes",
  "open-code": "opencode",
  "open code": "opencode",
  "amp-cli": "amp",
  ampcode: "amp",
};

function iconStem(path) {
  if (typeof path !== "string" || !path) return null;
  const base = path.split(/[\\/]/).pop() ?? "";
  return base.replace(/\.(?:svg|png|jpe?g|webp)$/i, "") || null;
}

function matchAgentId(raw) {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase().replace(/\.(?:cmd|exe|bat|sh)$/, "");
  if (!s) return null;
  if (PIXEL_AGENTS.has(s)) return s;
  if (ALIASES[s]) return ALIASES[s];
  const hyphen = s.replace(/\s+/g, "-");
  if (PIXEL_AGENTS.has(hyphen)) return hyphen;
  if (ALIASES[hyphen]) return ALIASES[hyphen];
  // Multi-account wrapper binaries like "claude2", "codex3", "claude-work".
  const account = s.match(/^(claude|codex)(?:\d+|-[a-z0-9_-]+)$/);
  if (account) return account[1];
  return null;
}

/**
 * Resolve the pixel-art icon descriptor for an agent/pane entry.
 * Returns { path, tint, id }, or null for non-terminal mod panes without a program.
 */
export function agentIconFor(pane) {
  const prog = pane?.program ?? null;
  if (!prog && pane?.terminal === null && pane?.mod) return null;
  const candidates = [
    prog?.key,
    iconStem(prog?.icon),
    pane?.app,
    prog?.name,
  ];
  for (const c of candidates) {
    const id = matchAgentId(c);
    if (id) return { path: `${DIR}/${id}.svg`, tint: false, id };
  }
  if (prog?.agent || (typeof pane?.app === "string" && pane.app.trim())) return { path: `${DIR}/agent.svg`, tint: false, id: "agent" };
  if (prog?.shell) return { path: `${DIR}/shell.svg`, tint: false, id: "shell" };
  if (prog?.icon) return { path: prog.icon, tint: Boolean(prog.tint), id: prog.key ?? "program" };
  return { path: `${DIR}/shell.svg`, tint: false, id: "shell" };
}

/**
 * Whether a tab name is an auto-assigned unnamed placeholder (e.g. "1", "2", "tb12").
 */
export function isUnnamedTab(tabName, tab) {
  const raw = String(tabName || tab?.name || "").trim();
  if (!raw) return true;
  if (tab?.named === false) return true;
  if (tab?.named === true) return false;
  return /^\d+$/.test(raw) || /^tb\d+$/i.test(raw);
}

/**
 * Clean squad row/card label: keeps explicit user tab names; replaces bare unnamed numbers
 * like "1" with the resumed session title or agent product name.
 */
export function displayNameFor(agent, pane, tab, sessionTitle) {
  const rawTab = String(agent?.tab_name || tab?.name || "").trim();
  if (!isUnnamedTab(rawTab, tab)) return rawTab;
  const title = typeof sessionTitle === "string" ? sessionTitle.trim() : "";
  if (title) return title;
  const prog = pane?.program ?? agent?.program ?? null;
  const info = pane ? { ...agent, ...pane, app: pane.app || agent?.app, program: prog } : agent;
  const icon = agentIconFor(info);
  const progName = String(prog?.name ?? "").trim();
  if (prog?.agent && progName) return progName;
  if (icon?.id && icon.id !== "shell" && icon.id !== "agent" && AGENT_LABELS[icon.id]) return AGENT_LABELS[icon.id];
  const app = String(pane?.app || agent?.app || "").trim();
  if (app) return app;
  if (progName) return progName;
  const paneTitle = String(pane?.title || agent?.title || "").trim();
  if (paneTitle && !/^\d+$/.test(paneTitle)) return paneTitle;
  if (icon?.id && AGENT_LABELS[icon.id]) return AGENT_LABELS[icon.id];
  return rawTab || String(agent?.address ?? "");
}
