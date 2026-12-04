// Pure Hook log parser, reducer, and copyable log formatter (tested by `node logic.test.mjs`).

export const TTL_MS = Object.freeze({
  running: 30000,
  blocked: 12000,
  error: 12000,
  allow: 6000,
});
export const MAX_RECENT = 80;

const VALID_SCENES = new Set([
  "starry-meadow", "rou-ramen", "pudding-hill", "pajama-stage",
  "magical-forest", "festival-fireworks", "starlight-onsen", "omurice-dawn",
  "matcha-library", "obsidian-gold", "nordic-snow", "amber-cafe", "sakura-mist",
]);
const VALID_LANGS = new Set(["en", "zh-CN"]);

export const DEFAULT_PREFS = Object.freeze({
  lang: "en",
  historyMenu: true,
  historyFoldButton: true,
  herdrTab: true,
  claudeTab: true,
  codexTab: true,
  hooksTab: true,
  hookEffects: true,
  hookStageCutin: true,
  hookPaneFlash: true,
  scene: null,
});

export function normalizePrefs(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const bool = (k) => (typeof src[k] === "boolean" ? src[k] : DEFAULT_PREFS[k]);
  const scene = typeof src.scene === "string" && VALID_SCENES.has(src.scene) ? src.scene : null;
  const lang = typeof src.lang === "string" && VALID_LANGS.has(src.lang) ? src.lang : DEFAULT_PREFS.lang;
  return {
    lang,
    historyMenu: bool("historyMenu"),
    historyFoldButton: bool("historyFoldButton"),
    herdrTab: bool("herdrTab"),
    claudeTab: bool("claudeTab"),
    codexTab: bool("codexTab"),
    hooksTab: bool("hooksTab"),
    hookEffects: bool("hookEffects"),
    hookStageCutin: bool("hookStageCutin"),
    hookPaneFlash: bool("hookPaneFlash"),
    scene,
  };
}

export function normalizeStatus(raw, phase) {
  const s = String(raw ?? "").toLowerCase();
  if (phase === "start" || s === "running" || s === "start" || s === "trigger") return "running";
  if (s === "blocked" || s === "block" || s === "deny" || s === "denied") return "blocked";
  if (s === "error" || s === "fail" || s === "failed" || s === "timeout") return "error";
  return "allow";
}

export function parseHookLines(text) {
  if (typeof text !== "string" || !text.trim()) return [];
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) out.push(obj);
    } catch {}
  }
  return out;
}

const normPath = (p) => String(p ?? "").replace(/[\\/]+$/, "").toLowerCase();
const nonEmpty = (v) => (v != null && String(v).trim() !== "" ? String(v) : null);

export function resolveTerminal(ev, panes = []) {
  const term = typeof ev?.terminal === "string" ? ev.terminal.trim() : "";
  if (term) return term;
  const cwd = normPath(ev?.cwd);
  if (!cwd) return null;
  const matches = (panes ?? []).filter((p) => p?.terminal && normPath(p.cwd) === cwd);
  if (!matches.length) return null;
  return (matches.find((p) => p.focused) ?? matches[0]).terminal;
}

export function reduceHooks(rawEvents, now, panes = []) {
  const byId = new Map();
  const order = [];
  let seq = 0;

  for (const ev of rawEvents ?? []) {
    const ts = Number(ev.ts ?? ev.at) || 0;
    if (!ts) continue;
    const phase = String(ev.phase ?? "").toLowerCase();
    const id = typeof ev.id === "string" && ev.id ? ev.id : `ev-${ts}-${++seq}`;
    const status = normalizeStatus(ev.status, phase);
    const terminal = resolveTerminal(ev, panes);
    const prev = byId.get(id);
    if (prev) {
      if (phase === "end" || prev.status === "running" || ts >= prev.at) {
        const startAt = prev.startAt ?? prev.at;
        const ms = ev.ms != null ? Number(ev.ms) : phase === "end" && ts >= startAt ? ts - startAt : prev.ms;
        byId.set(id, {
          ...prev,
          terminal: terminal ?? prev.terminal,
          cwd: nonEmpty(ev.cwd) ?? prev.cwd,
          hook: String(ev.hook || prev.hook || "hook"),
          event: String(ev.event || prev.event || "Hook"),
          status,
          at: ts,
          startAt,
          ms: Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : null,
          detail: nonEmpty(ev.detail) ?? prev.detail,
          exitCode: ev.exitCode ?? ev.code ?? prev.exitCode ?? null,
          cmd: nonEmpty(ev.cmd) ?? prev.cmd,
          stdout: nonEmpty(ev.stdout) ?? prev.stdout,
          stderr: nonEmpty(ev.stderr) ?? prev.stderr,
          log: nonEmpty(ev.log) ?? prev.log,
        });
      }
    } else {
      const rec = {
        id,
        terminal,
        cwd: nonEmpty(ev.cwd),
        hook: String(ev.hook || "hook"),
        event: String(ev.event || "Hook"),
        status,
        at: ts,
        startAt: ts,
        ms: ev.ms != null && Number.isFinite(Number(ev.ms)) ? Math.max(0, Math.round(Number(ev.ms))) : null,
        detail: nonEmpty(ev.detail),
        exitCode: ev.exitCode ?? ev.code ?? null,
        cmd: nonEmpty(ev.cmd),
        stdout: nonEmpty(ev.stdout),
        stderr: nonEmpty(ev.stderr),
        log: nonEmpty(ev.log),
      };
      byId.set(id, rec);
      order.push(id);
    }
  }

  const recent = order
    .map((id) => byId.get(id))
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_RECENT);

  const active = {};
  let nextExpiryMs = null;
  for (const rec of recent) {
    if (!rec?.terminal) continue;
    const ttl = TTL_MS[rec.status] ?? TTL_MS.allow;
    const until = rec.at + ttl;
    if (until <= now) continue;
    if (!active[rec.terminal]) {
      active[rec.terminal] = { ...rec, until };
    }
  }

  for (const h of Object.values(active)) {
    const rem = h.until - now;
    if (rem > 0 && (nextExpiryMs === null || rem < nextExpiryMs)) nextExpiryMs = rem;
  }

  return { active, recent, nextExpiryMs };
}

const pad2 = (n) => String(n).padStart(2, "0");

export function formatTimestamp(ms) {
  const num = Number(ms);
  if (!Number.isFinite(num) || num <= 0) return "—";
  const d = new Date(num);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function formatHookLog(ev, who = null, lang = "en") {
  const zh = lang === "zh-CN";
  const rec = ev && typeof ev === "object" ? ev : {};
  const winLabel = who?.name ? `${who.name}${who.where ? ` · ${who.where}` : ""}` : (zh ? "未知窗口" : "Unknown window");
  const lines = [
    `Hook: ${rec.hook || "hook"} (${rec.event || "Hook"})`,
    `${zh ? "状态" : "Status"}: ${String(rec.status || "allow").toUpperCase()}${rec.ms != null ? ` · ${rec.ms}ms` : ""}${rec.exitCode != null ? ` · exit ${rec.exitCode}` : ""}`,
    `${zh ? "时间" : "Time"}: ${formatTimestamp(rec.at ?? rec.ts)}`,
    `${zh ? "窗口" : "Window"}: ${winLabel}${rec.terminal ? ` (${rec.terminal})` : ""}`,
  ];
  if (rec.cwd) lines.push(`${zh ? "目录" : "CWD"}: ${rec.cwd}`);
  if (rec.cmd) lines.push(`${zh ? "命令" : "Command"}: ${rec.cmd}`);
  if (rec.detail) lines.push(`${zh ? "说明" : "Detail"}: ${rec.detail}`);

  const blocks = [];
  if (rec.stdout) blocks.push(`--- stdout ---\n${rec.stdout}`);
  if (rec.stderr) blocks.push(`--- stderr ---\n${rec.stderr}`);
  if (rec.log && rec.log !== rec.stdout && rec.log !== rec.stderr) {
    blocks.push(`--- ${zh ? "终端日志" : "screen log"} ---\n${rec.log}`);
  }
  if (!blocks.length) {
    blocks.push(
      zh
        ? "(未捕获到额外 stdout/stderr 输出 · 使用 hook-tap.py 包装脚本可记录完整日志)"
        : "(No extra stdout/stderr captured · wrap hook commands with hook-tap.py for full logs)",
    );
  }

  const plain = `${lines.join("\n")}\n\n${blocks.join("\n\n")}`;

  const rawObj = {
    id: rec.id ?? null,
    hook: rec.hook ?? null,
    event: rec.event ?? null,
    status: rec.status ?? null,
    at: rec.at ?? rec.ts ?? null,
    ms: rec.ms ?? null,
    exitCode: rec.exitCode ?? null,
    terminal: rec.terminal ?? null,
    window: who ? { name: who.name ?? null, where: who.where ?? null } : null,
    cwd: rec.cwd ?? null,
    cmd: rec.cmd ?? null,
    detail: rec.detail ?? null,
    stdout: rec.stdout ?? null,
    stderr: rec.stderr ?? null,
    log: rec.log ?? null,
  };
  const rawJson = JSON.stringify(rawObj, null, 2);
  return { plain, rawJson };
}
