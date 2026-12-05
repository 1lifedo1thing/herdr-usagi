#!/usr/bin/env node
// Legal, read-only quota collector for Usagi Quota.
// Sources (100% official CLI or local read-only caches; zero undocumented port probing):
//   1. Antigravity: official `agy usage --json` (5-min local disk cache, >=30s manual refresh debounce)
//      + optional ~/.local/state/herdr-agent-usage/antigravity/*.json statusLine cache.
//   2. Codex: shared ~/Library/Caches/herdr-sessions/usage.json (populated by official `codex app-server`).
//   3. Claude Code: local ~/.local/state/herdr-agent-usage/*.json (official statusLine cache)
//      + shared usage.json cache (respecting HTTP 429 backoff; never mutates/leaks tokens).
//   4. OpenCode: read-only SQLite ~/.local/share/opencode/opencode.db (opencode-go local estimate).

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import {
  AGY_TTL_MS,
  FORCE_MIN_MS,
  clampPct,
  parseAgyUsage,
  parseAgyStatusLine,
  parseClaudeStatusLine,
  parseGenericStatusLine,
  makeLocalActivityCard,
  parseUsageGaugeCache,
  hasExpiredWindow,
  mergeAndSortCards,
} from "./logic.js";

const HOME = os.homedir();
const ARGS = new Set(process.argv.slice(2));
const FAST = ARGS.has("--fast");
const FORCE = ARGS.has("--force");

function dataStore() {
  if (process.env.HERDR_SESSIONS_DIR) return process.env.HERDR_SESSIONS_DIR;
  if (process.platform === "win32") return path.join(process.env.LOCALAPPDATA || HOME, "herdr-sessions");
  if (process.platform === "darwin") return path.join(HOME, "Library", "Caches", "herdr-sessions");
  return path.join(process.env.XDG_DATA_HOME || path.join(HOME, ".local", "share"), "herdr-sessions");
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

function readJsonDir(dir) {
  const out = {};
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => /^[A-Za-z0-9_-]+\.json$/.test(n));
  } catch {
    return out;
  }
  for (const n of names) {
    const j = readJson(path.join(dir, n));
    if (j) out[n.slice(0, -5)] = j;
  }
  return out;
}

function findAgyBin() {
  const candidates = [
    process.env.AGY_BIN,
    "/usr/local/bin/agy",
    "/opt/homebrew/bin/agy",
    path.join(HOME, ".local", "bin", "agy"),
    path.join(HOME, ".antigravity", "bin", "agy"),
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {}
  }
  try {
    const out = execFileSync(process.platform === "win32" ? "where" : "which", ["agy"], {
      encoding: "utf8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim().split(/\r?\n/)[0];
    return out || null;
  } catch {
    return null;
  }
}

function fetchAntigravity(nowMs) {
  const store = dataStore();
  const cacheFile = path.join(store, "usagi-agy-quota.json");
  const cached = readJson(cacheFile);
  const statusFiles = readJsonDir(path.join(HOME, ".local", "state", "herdr-agent-usage", "antigravity"));
  const slCards = parseAgyStatusLine(statusFiles, nowMs);
  const slNewest = slCards.reduce((m, c) => Math.max(m, c.checkedAt ?? 0), 0);

  // If statusLine cache is very fresh (< 2 min), use it directly without spawning `agy`.
  if (!FORCE && slCards.length && nowMs - slNewest < 2 * 60 * 1000) {
    return slCards;
  }

  const fromCache = cached?.data ? parseAgyUsage(cached.data, cached.at) : [];
  const cacheAge = cached?.at ? nowMs - cached.at : Infinity;
  const expired = hasExpiredWindow(fromCache, nowMs);
  // If any cached window has already passed its reset_time, refresh as soon as the 30s guard permits.
  const freshEnough = fromCache.length > 0 && cacheAge < (FORCE || expired ? FORCE_MIN_MS : AGY_TTL_MS);
  if (FAST || freshEnough) {
    return mergeAndSortCards([slCards, fromCache]);
  }

  const bin = findAgyBin();
  if (!bin) {
    return mergeAndSortCards([slCards, fromCache]);
  }

  try {
    const raw = execFileSync(bin, ["usage", "--json"], {
      encoding: "utf8",
      timeout: 25000,
      maxBuffer: 4 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const parsed = JSON.parse(raw);
    const cards = parseAgyUsage(parsed, nowMs);
    if (cards.length) {
      try {
        fs.mkdirSync(store, { recursive: true });
        const tmp = `${cacheFile}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify({ at: nowMs, data: parsed }));
        fs.renameSync(tmp, cacheFile);
      } catch {}
      return mergeAndSortCards([slCards, cards]);
    }
    if (fromCache.length) {
      return mergeAndSortCards([slCards, fromCache.map((c) => ({ ...c, stale: true }))]);
    }
  } catch (e) {
    if (fromCache.length) {
      return mergeAndSortCards([slCards, fromCache.map((c) => ({ ...c, stale: true }))]);
    }
    if (slCards.length) return slCards;
    return [{
      id: "antigravity:error",
      product: "antigravity",
      title: "Antigravity",
      subtitle: "agy usage --json",
      active: true,
      stale: true,
      error: String(e?.message ?? "agy usage failed").slice(0, 90),
      retryAt: null,
      checkedAt: nowMs,
      source: "agy usage --json",
      meters: [],
    }];
  }
  return slCards;
}

function fetchOpenCodeGo(nowMs) {
  const db = path.join(HOME, ".local", "share", "opencode", "opencode.db");
  if (!fs.existsSync(db)) return [];
  const sqlite = fs.existsSync("/usr/bin/sqlite3") ? "/usr/bin/sqlite3" : "sqlite3";
  const query = `
    select time_created as t, json_extract(data,'$.providerID') as p, json_extract(data,'$.modelID') as m,
           json_extract(data,'$.cost') as c, json_extract(data,'$.tokens') as k
      from message where json_extract(data,'$.role')='assistant' and time_created > (strftime('%s','now')-31*86400)*1000
    order by 1;`;
  let rows = [];
  try {
    rows = JSON.parse(execFileSync(sqlite, ["-readonly", "-json", db, query], {
      encoding: "utf8",
      timeout: 6000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    }) || "[]");
  } catch {
    return [];
  }
  const goRows = rows.filter((r) => r.p === "opencode-go");
  if (!goRows.length) {
    const cut7d = nowMs - 7 * 86400_000;
    const cut5h = nowMs - 5 * 3600_000;
    const recent = rows.filter((r) => Number(r.t) >= cut7d);
    if (!recent.length) return [];
    const stats = { reqs5h: 0, tokens5h: 0, cost5h: 0, reqs7d: 0, tokens7d: 0, cost7d: 0 };
    let latestMs = 0;
    for (const r of recent) {
      const ts = Number(r.t) || 0;
      if (ts > latestMs) latestMs = ts;
      let k = null;
      try { k = typeof r.k === "string" ? JSON.parse(r.k) : r.k; } catch {}
      const tok = (Number(k?.input) || 0) + (Number(k?.output) || 0) + (Number(k?.reasoning) || 0) + (Number(k?.cache?.read) || 0) + (Number(k?.cache?.write) || 0);
      const cost = Number(r.c) > 0 ? Number(r.c) : 0;
      stats.reqs7d++;
      stats.tokens7d += tok;
      stats.cost7d += cost;
      if (ts >= cut5h) {
        stats.reqs5h++;
        stats.tokens5h += tok;
        stats.cost5h += cost;
      }
    }
    return [makeLocalActivityCard({
      id: "opencode:local",
      product: "opencode",
      title: "OpenCode",
      subtitle: "Local SQLite activity (7d)",
      source: "opencode.db (read-only)",
      stats,
      checkedAt: latestMs || nowMs,
    })];
  }

  const prices = {};
  try {
    const pq = `select m.key as id, json_extract(m.value,'$.cost.text') as cost from kv,
      json_each(json_extract(json_extract(kv.value,'$.body'),'$."opencode-go".models')) m
      where kv.key='models-dev:v3:catalog';`;
    for (const row of JSON.parse(execFileSync(sqlite, ["-readonly", "-json", db, pq], {
      encoding: "utf8",
      timeout: 4000,
      stdio: ["ignore", "pipe", "ignore"],
    }) || "[]")) {
      try { prices[row.id] = JSON.parse(row.cost); } catch {}
    }
  } catch {}

  const costOf = (r) => {
    if (Number(r.c) > 0) return Number(r.c);
    let k = null;
    try { k = typeof r.k === "string" ? JSON.parse(r.k) : r.k; } catch { return 0; }
    const p = prices[r.m];
    if (!k || !p) return 0;
    const inP = p.input?.price ?? 0;
    const outP = p.output?.price ?? 0;
    return ((k.input ?? 0) * inP + ((k.output ?? 0) + (k.reasoning ?? 0)) * outP
      + (k.cache?.read ?? 0) * (p.input?.cache?.read ?? inP)
      + (k.cache?.write ?? 0) * (p.input?.cache?.write ?? inP)) / 1e6;
  };

  const nowSec = nowMs / 1000;
  const msgs = goRows.map((r) => ({ t: r.t / 1000, usd: costOf(r) }));
  let start = null;
  for (const m of msgs) if (start == null || m.t >= start + 5 * 3600) start = m.t;
  const fiveOpen = start != null && nowSec < start + 5 * 3600;
  const d = new Date(nowMs);
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)) / 1000;
  const sum = (from) => msgs.filter((m) => m.t >= from).reduce((a, m) => a + m.usd, 0);
  const caps = { fiveHour: 12, week: 30 };

  return [{
    id: "opencode:go",
    product: "opencode",
    title: "OpenCode",
    subtitle: "OpenCode Go (local estimate)",
    active: true,
    stale: false,
    error: null,
    retryAt: null,
    checkedAt: msgs.at(-1) ? Math.round(msgs.at(-1).t * 1000) : nowMs,
    source: "opencode.db (read-only)",
    meters: [
      {
        key: "5h",
        window: "5h",
        usedPct: fiveOpen ? clampPct((sum(start) / caps.fiveHour) * 100) : 0,
        remainingPct: fiveOpen ? 100 - clampPct((sum(start) / caps.fiveHour) * 100) : 100,
        resetMs: fiveOpen ? Math.round((start + 5 * 3600) * 1000) : null,
      },
      {
        key: "weekly",
        window: "weekly",
        usedPct: clampPct((sum(monday) / caps.week) * 100),
        remainingPct: 100 - clampPct((sum(monday) / caps.week) * 100),
        resetMs: Math.round((monday + 7 * 86400) * 1000),
      },
    ],
  }];
}

function recentFiles(root, ext, cutoffMs, maxDepth = 4) {
  const out = [];
  if (!fs.existsSync(root)) return out;
  const walk = (dir, d) => {
    if (d > maxDepth) return;
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, d + 1);
      else if (e.isFile() && e.name.endsWith(ext)) {
        try {
          const st = fs.statSync(full);
          if (st.mtimeMs >= cutoffMs) out.push({ full, mtimeMs: st.mtimeMs });
        } catch {}
      }
    }
  };
  walk(root, 0);
  return out;
}

function fetchPiLocal(nowMs) {
  const piRoot = process.env.PI_CODING_AGENT_SESSION_DIR || process.env.PI_SESSIONS_DIR || path.join(HOME, ".pi", "agent", "sessions");
  const cut7d = nowMs - 7 * 86400_000;
  const cut5h = nowMs - 5 * 3600_000;
  const files = recentFiles(piRoot, ".jsonl", cut7d, 4);
  if (!files.length) return [];
  const stats = { reqs5h: 0, tokens5h: 0, cost5h: 0, reqs7d: 0, tokens7d: 0, cost7d: 0 };
  let latestMs = 0;
  for (const f of files.slice(0, 80)) {
    let text = "";
    try { text = fs.readFileSync(f.full, "utf8"); } catch { continue; }
    for (const line of text.split("\n")) {
      if (!line || !line.includes('"assistant"')) continue;
      let obj;
      try { obj = JSON.parse(line); } catch { continue; }
      if (obj.type !== "message" || obj.message?.role !== "assistant" || !obj.message.usage) continue;
      const tsRaw = Number(obj.message.timestamp) || Date.parse(obj.timestamp ?? "") || 0;
      const tsMs = tsRaw > 1e12 ? tsRaw : tsRaw * 1000;
      if (tsMs < cut7d) continue;
      if (tsMs > latestMs) latestMs = tsMs;
      const u = obj.message.usage;
      const tok = (Number(u.input) || 0) + (Number(u.output) || 0) + (Number(u.reasoning) || 0) + (Number(u.cacheWrite) || 0) + (Number(u.cacheRead) || 0);
      const cost = Number(u.cost?.total) || 0;
      stats.reqs7d++;
      stats.tokens7d += tok;
      stats.cost7d += cost;
      if (tsMs >= cut5h) {
        stats.reqs5h++;
        stats.tokens5h += tok;
        stats.cost5h += cost;
      }
    }
  }
  if (!stats.reqs7d) return [];
  return [makeLocalActivityCard({
    id: "pi:local",
    product: "pi",
    title: "Pi",
    subtitle: "Local session logs (7d)",
    source: "~/.pi/agent/sessions (read-only)",
    stats,
    checkedAt: latestMs || nowMs,
  })];
}

function fetchGeminiQuota(nowMs) {
  const sl = parseGenericStatusLine("gemini", "Gemini CLI", readJsonDir(path.join(HOME, ".local", "state", "herdr-agent-usage", "gemini")), nowMs);
  if (sl.length) return sl;
  const cut7d = nowMs - 7 * 86400_000;
  const cut5h = nowMs - 5 * 3600_000;
  const files = recentFiles(path.join(HOME, ".gemini", "tmp"), ".json", cut7d, 4).filter((f) => f.full.includes(`${path.sep}chats${path.sep}`));
  if (!files.length) return [];
  const stats = { reqs5h: 0, tokens5h: 0, cost5h: 0, reqs7d: 0, tokens7d: 0, cost7d: 0 };
  let latestMs = 0;
  for (const f of files.slice(0, 60)) {
    const j = readJson(f.full);
    for (const m of Array.isArray(j?.messages) ? j.messages : []) {
      if (!m?.tokens) continue;
      const tsMs = Date.parse(m.timestamp ?? j.lastUpdated ?? "") || f.mtimeMs;
      if (tsMs < cut7d) continue;
      if (tsMs > latestMs) latestMs = tsMs;
      const t = m.tokens;
      const rawIn = Number(t.input) || 0;
      const cached = Number(t.cached) || 0;
      const tok = Math.max(rawIn, cached) + (Number(t.output) || 0) + (Number(t.thoughts) || 0);
      if (tok <= 0) continue;
      stats.reqs7d++;
      stats.tokens7d += tok;
      if (tsMs >= cut5h) { stats.reqs5h++; stats.tokens5h += tok; }
    }
  }
  if (!stats.reqs7d) return [];
  return [makeLocalActivityCard({
    id: "gemini:local",
    product: "gemini",
    title: "Gemini CLI",
    subtitle: "Local chat logs (7d)",
    source: "~/.gemini/tmp/*/chats (read-only)",
    stats,
    checkedAt: latestMs || nowMs,
  })];
}

function fetchKimiQuota(nowMs) {
  const sl = parseGenericStatusLine("kimi", "Kimi Code", readJsonDir(path.join(HOME, ".local", "state", "herdr-agent-usage", "kimi")), nowMs);
  if (sl.length) return sl;
  const cut7d = nowMs - 7 * 86400_000;
  const cut5h = nowMs - 5 * 3600_000;
  const files = [
    ...recentFiles(path.join(HOME, ".kimi-code", "sessions"), ".jsonl", cut7d, 5),
    ...recentFiles(path.join(HOME, ".kimi", "sessions"), ".jsonl", cut7d, 5),
  ];
  if (!files.length) return [];
  const stats = { reqs5h: 0, tokens5h: 0, cost5h: 0, reqs7d: 0, tokens7d: 0, cost7d: 0 };
  let latestMs = 0;
  for (const f of files.slice(0, 60)) {
    let text = "";
    try { text = fs.readFileSync(f.full, "utf8"); } catch { continue; }
    for (const line of text.split("\n")) {
      if (!line || !line.includes("token")) continue;
      let obj;
      try { obj = JSON.parse(line); } catch { continue; }
      const u = obj.usage || obj.payload?.usage || obj.message?.usage;
      if (!u) continue;
      const tsRaw = Number(obj.timestamp) || Date.parse(obj.timestamp ?? "") || f.mtimeMs;
      const tsMs = tsRaw > 1e12 ? tsRaw : tsRaw * 1000;
      if (tsMs < cut7d) continue;
      if (tsMs > latestMs) latestMs = tsMs;
      const tok = (Number(u.input_tokens ?? u.prompt_tokens ?? u.input) || 0) + (Number(u.output_tokens ?? u.completion_tokens ?? u.output) || 0);
      if (tok <= 0) continue;
      stats.reqs7d++;
      stats.tokens7d += tok;
      if (tsMs >= cut5h) { stats.reqs5h++; stats.tokens5h += tok; }
    }
  }
  if (!stats.reqs7d) return [];
  return [makeLocalActivityCard({
    id: "kimi:local",
    product: "kimi",
    title: "Kimi Code",
    subtitle: "Local session logs (7d)",
    source: "~/.kimi-code / ~/.kimi (read-only)",
    stats,
    checkedAt: latestMs || nowMs,
  })];
}

function fetchCopilotQuota(nowMs) {
  const sl = parseGenericStatusLine("copilot", "Copilot CLI", readJsonDir(path.join(HOME, ".local", "state", "herdr-agent-usage", "copilot")), nowMs);
  if (sl.length) return sl;
  const cut7d = nowMs - 7 * 86400_000;
  const cut5h = nowMs - 5 * 3600_000;
  const copilotHome = process.env.COPILOT_HOME || path.join(HOME, ".copilot");
  const files = recentFiles(path.join(copilotHome, "session-state"), ".jsonl", cut7d, 4);
  if (!files.length) return [];
  const stats = { reqs5h: 0, tokens5h: 0, cost5h: 0, reqs7d: 0, tokens7d: 0, cost7d: 0 };
  let latestMs = 0;
  for (const f of files.slice(0, 60)) {
    let text = "";
    try { text = fs.readFileSync(f.full, "utf8"); } catch { continue; }
    for (const line of text.split("\n")) {
      if (!line || !line.includes("token")) continue;
      let obj;
      try { obj = JSON.parse(line); } catch { continue; }
      const u = obj.usage || obj.data?.usage || obj.metrics;
      if (!u) continue;
      const tsMs = Date.parse(obj.timestamp ?? "") || f.mtimeMs;
      if (tsMs < cut7d) continue;
      if (tsMs > latestMs) latestMs = tsMs;
      const tok = (Number(u.inputTokens ?? u.input_tokens ?? u.prompt_tokens) || 0) + (Number(u.outputTokens ?? u.output_tokens ?? u.completion_tokens) || 0);
      if (tok <= 0) continue;
      stats.reqs7d++;
      stats.tokens7d += tok;
      if (tsMs >= cut5h) { stats.reqs5h++; stats.tokens5h += tok; }
    }
  }
  if (!stats.reqs7d) return [];
  return [makeLocalActivityCard({
    id: "copilot:local",
    product: "copilot",
    title: "Copilot CLI",
    subtitle: "Local session logs (7d)",
    source: "~/.copilot/session-state (read-only)",
    stats,
    checkedAt: latestMs || nowMs,
  })];
}

function main() {
  const nowMs = Date.now();
  const store = dataStore();
  const liveClaudeEmail = readJson(path.join(HOME, ".claude.json"))?.oauthAccount?.emailAddress ?? null;

  const gaugeData = readJson(path.join(store, "usage.json"));
  const gaugeCards = parseUsageGaugeCache(gaugeData, nowMs, liveClaudeEmail);

  const claudeSlFiles = readJsonDir(path.join(HOME, ".local", "state", "herdr-agent-usage"));
  const claudeSlCards = parseClaudeStatusLine(claudeSlFiles, nowMs);

  const agyCards = fetchAntigravity(nowMs);
  const ocCards = fetchOpenCodeGo(nowMs);
  const piCards = fetchPiLocal(nowMs);
  const geminiCards = fetchGeminiQuota(nowMs);
  const kimiCards = fetchKimiQuota(nowMs);
  const copilotCards = fetchCopilotQuota(nowMs);

  const cards = mergeAndSortCards([agyCards, claudeSlCards, gaugeCards, ocCards, piCards, geminiCards, kimiCards, copilotCards]);
  const checkedAt = cards.reduce((m, c) => Math.max(m, c.checkedAt ?? 0), 0) || nowMs;
  process.stdout.write(JSON.stringify({ at: nowMs, checkedAt, cards }));
}

main();
