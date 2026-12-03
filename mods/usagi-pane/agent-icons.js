// Pure resolver mapping a Herdr pane's program/app metadata to a crisp 16x16 pixel-art logo in
// mods/usagi-chrome/icons/agents/. Kept pure (no herdr / gpui-kit imports) so Node tests cover it directly.
// Keep agentIconFor() in sync with mods/usagi-party/agent-icons.js (mods cannot import outside their folder).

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
 * Resolve the pixel-art icon descriptor for a pane header.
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
