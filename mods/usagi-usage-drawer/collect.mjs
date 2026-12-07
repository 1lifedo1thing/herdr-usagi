#!/usr/bin/env node
// Local read-only multi-agent usage collector for the Usagi cc-switch Usage Drawer.
// Zero network calls. Incrementally caches parsed files/DBs in ~/Library/Caches/herdr-sessions/usagi-usage-cache-v1.json.
// Supported local sources (100% read-only, zero network):
//   1. Claude Code  (~/.claude/projects/**/*.jsonl + wrapper CLAUDE_CONFIG_DIR)
//   2. Codex        (${CODEX_HOME:-~/.codex}/sessions/**/*.jsonl + codex-accounts)
//   3. Antigravity  (~/.gemini/antigravity-cli/conversations/*.db)
//   4. OpenCode     (~/.local/share/opencode/opencode.db)
//   5. Pi           (~/.pi/agent/sessions/**/*.jsonl)
//   6. Gemini CLI   (~/.gemini/tmp/*/chats/*.json)
//   7. Kimi Code    (~/.kimi-code/sessions/**/*.jsonl + ~/.kimi/sessions/**/*.jsonl)
//   8. Copilot CLI  (${COPILOT_HOME:-~/.copilot}/session-state/**/*.jsonl)
//   9. Hermes Agent (${HERMES_HOME:-~/.hermes}/logs/agent.log + local session metadata)

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const HOME = os.homedir();
const ARGS = new Set(process.argv.slice(2));
const FAST = ARGS.has("--fast");
const CACHE_VERSION = 3; // Invalidate empty Antigravity entries cached after SQLite read failures.

function dataStore() {
  if (process.env.HERDR_SESSIONS_DIR) return process.env.HERDR_SESSIONS_DIR;
  if (process.platform === "win32") return path.join(process.env.LOCALAPPDATA || HOME, "herdr-sessions");
  if (process.platform === "darwin") return path.join(HOME, "Library", "Caches", "herdr-sessions");
  return path.join(process.env.XDG_DATA_HOME || path.join(HOME, ".local", "share"), "herdr-sessions");
}

// Public list prices ($ per 1M tokens): [freshInput, output, cacheWrite, cacheRead]
const LIST_PRICES = [
  ["claude-opus-4", [15, 75, 18.75, 1.5]],
  ["claude-opus-5", [15, 75, 18.75, 1.5]],
  ["claude-sonnet-4", [3, 15, 3.75, 0.3]],
  ["claude-sonnet-5", [3, 15, 3.75, 0.3]],
  ["claude-3-7-sonnet", [3, 15, 3.75, 0.3]],
  ["claude-3-5-sonnet", [3, 15, 3.75, 0.3]],
  ["claude-haiku-4", [0.8, 4, 1, 0.08]],
  ["claude-3-5-haiku", [0.8, 4, 1, 0.08]],
  ["gpt-5", [2, 10, 2, 0.25]],
  ["gpt-6", [2, 10, 2, 0.25]],
  ["gpt-4.1", [2, 8, 2, 0.5]],
  ["gpt-4o", [2.5, 10, 2.5, 1.25]],
  ["o3", [2, 8, 2, 0.5]],
  ["o4-mini", [1.1, 4.4, 1.1, 0.275]],
  ["gemini-3", [2, 12, 2, 0.2]],
  ["gemini-4", [2, 12, 2, 0.2]],
  ["gemini-2.5-pro", [1.25, 10, 1.25, 0.31]],
  ["gemini-2.5-flash", [0.15, 0.6, 0.15, 0.0375]],
  ["gemini-", [1.25, 10, 1.25, 0.2]],
  ["deepseek-chat", [0.27, 1.1, 0.27, 0.07]],
  ["deepseek-reasoner", [0.55, 2.19, 0.55, 0.14]],
  ["deepseek-flash", [0.14, 0.55, 0.14, 0.035]],
  ["deepseek-", [0.27, 1.1, 0.27, 0.07]],
  ["kimi-k2", [0.6, 2.5, 0.6, 0.15]],
  ["kimi-", [0.6, 2.5, 0.6, 0.15]],
  ["moonshot-", [0.6, 2.5, 0.6, 0.15]],
  ["glm-4", [0.5, 2.0, 0.5, 0.12]],
  ["qwen", [0.4, 1.6, 0.4, 0.1]],
];

function estimateCost(model, freshIn, out, cw, cr) {
  const m = String(model ?? "").toLowerCase();
  if (!m) return 0;
  let best = null;
  for (const [prefix, rates] of LIST_PRICES) {
    if (m.includes(prefix) && (!best || prefix.length > best[0].length)) best = [prefix, rates];
  }
  if (!best) return 0;
  const [iR, oR, cwR, crR] = best[1];
  return (freshIn * iR + out * oR + cw * cwR + cr * crR) / 1e6;
}

function sqliteBin() {
  return fs.existsSync("/usr/bin/sqlite3") ? "/usr/bin/sqlite3" : "sqlite3";
}

function sigOf(p, withWal = false) {
  const one = (f) => {
    try {
      const s = fs.statSync(f);
      return `${s.size}:${Math.floor(s.mtimeMs)}`;
    } catch {
      return "-";
    }
  };
  return withWal ? `${one(p)}|${one(`${p}-wal`)}` : one(p);
}

function walkFiles(root, ext, maxDepth = 5, out = []) {
  if (!fs.existsSync(root)) return out;
  const step = (dir, d) => {
    if (d > maxDepth) return;
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) step(full, d + 1);
      else if (e.isFile() && e.name.endsWith(ext)) out.push(full);
    }
  };
  step(root, 0);
  return out;
}

// ---- 1. Claude Code JSONL ----
function parseClaudeFile(filePath) {
  let text = "";
  try { text = fs.readFileSync(filePath, "utf8"); } catch { return []; }
  const sid = path.basename(filePath, ".jsonl").slice(0, 12);
  const byMsg = new Map();
  let anonIdx = 0;
  for (const line of text.split("\n")) {
    if (!line || !line.includes('"usage"')) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    if (obj.type !== "assistant" || !obj.message?.usage) continue;
    const msg = obj.message;
    const u = msg.usage;
    const freshIn = Number(u.input_tokens) || 0;
    const out = Number(u.output_tokens) || 0;
    const cw = (Number(u.cache_creation_input_tokens) || 0)
      + (Number(u.cache_creation?.ephemeral_5m_input_tokens) || 0)
      + (Number(u.cache_creation?.ephemeral_1h_input_tokens) || 0);
    // Avoid double counting if cache_creation_input_tokens already includes ephemeral breakdown
    const cwNorm = u.cache_creation_input_tokens != null ? (Number(u.cache_creation_input_tokens) || 0) : cw;
    const cr = Number(u.cache_read_input_tokens) || 0;
    if (freshIn + out + cwNorm + cr <= 0) continue;
    const ts = Math.floor((Date.parse(obj.timestamp ?? "") || 0) / 1000);
    if (!ts) continue;
    const model = String(msg.model || "claude-unknown");
    const key = msg.id || `a${anonIdx++}`;
    const prev = byMsg.get(key);
    const total = freshIn + out + cwNorm + cr;
    if (!prev || total >= prev.total) {
      const cost = estimateCost(model, freshIn, out, cwNorm, cr);
      byMsg.set(key, {
        total,
        rec: [ts, "claude", "Anthropic", model, freshIn, out, cwNorm, cr, Math.round(cost * 1e6) / 1e6, 0, sid],
      });
    }
  }
  return [...byMsg.values()].map((v) => v.rec);
}

// ---- 2. Codex JSONL ----
function parseCodexFile(filePath) {
  let text = "";
  try { text = fs.readFileSync(filePath, "utf8"); } catch { return []; }
  const sid = path.basename(filePath, ".jsonl").slice(-12);
  let model = "codex-unknown";
  let lastTotal = 0;
  const rows = [];
  for (const line of text.split("\n")) {
    if (!line) continue;
    if (!line.includes("turn_context") && !line.includes("token_count")) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    if (obj.type === "turn_context" && obj.payload?.model) {
      model = String(obj.payload.model);
    } else if (obj.type === "event_msg" && obj.payload?.type === "token_count") {
      const info = obj.payload.info;
      if (!info) continue;
      const totAll = Number(info.total_token_usage?.total_tokens) || 0;
      if (totAll > 0 && totAll === lastTotal) continue; // duplicate status emission
      if (totAll > 0) lastTotal = totAll;
      const u = info.last_token_usage;
      if (!u) continue;
      const rawIn = Number(u.input_tokens) || 0;
      const cr = Number(u.cached_input_tokens) || 0;
      const cw = Number(u.cache_write_input_tokens) || 0;
      // Codex input_tokens includes cached_input_tokens -> normalize to fresh input (same as cc-switch).
      const freshIn = Math.max(0, rawIn - cr);
      const rawOut = Number(u.output_tokens) || 0;
      const reasoning = Number(u.reasoning_output_tokens) || 0;
      const totalTok = Number(u.total_tokens) || 0;
      // Avoid double-counting reasoning_output_tokens when output_tokens already includes reasoning (OpenAI Responses API).
      const needsReasoning = reasoning > 0 && totalTok > 0 && rawIn + rawOut + reasoning === totalTok;
      const out = rawOut + (needsReasoning ? reasoning : 0);
      if (freshIn + out + cw + cr <= 0) continue;
      const ts = Math.floor((Date.parse(obj.timestamp ?? "") || 0) / 1000);
      if (!ts) continue;
      const cost = estimateCost(model, freshIn, out, cw, cr);
      rows.push([ts, "codex", "OpenAI", model, freshIn, out, cw, cr, Math.round(cost * 1e6) / 1e6, 0, sid]);
    }
  }
  return rows;
}

// ---- 3. Pi JSONL ----
function parsePiFile(filePath) {
  let text = "";
  try { text = fs.readFileSync(filePath, "utf8"); } catch { return []; }
  const sid = path.basename(filePath, ".jsonl").slice(-12);
  const rows = [];
  for (const line of text.split("\n")) {
    if (!line || !line.includes('"assistant"')) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    if (obj.type !== "message" || obj.message?.role !== "assistant") continue;
    const msg = obj.message;
    const u = msg.usage;
    if (!u) continue;
    const freshIn = Number(u.input) || 0;
    const out = (Number(u.output) || 0) + (Number(u.reasoning) || 0);
    const cw = Number(u.cacheWrite) || 0;
    const cr = Number(u.cacheRead) || 0;
    if (freshIn + out + cw + cr <= 0) continue;
    const tsRaw = Number(msg.timestamp) || Date.parse(obj.timestamp ?? "") || 0;
    const ts = Math.floor(tsRaw > 1e12 ? tsRaw / 1000 : tsRaw);
    if (!ts) continue;
    const model = String(msg.model || "pi-unknown");
    const prov = String(msg.provider || "Pi");
    const recCost = Number(u.cost?.total) || 0;
    const cost = recCost > 0 ? recCost : estimateCost(model, freshIn, out, cw, cr);
    const dur = Math.max(0, Math.round(Number(msg.durationMs) || 0));
    rows.push([ts, "pi", prov, model, freshIn, out, cw, cr, Math.round(cost * 1e6) / 1e6, dur, sid]);
  }
  return rows;
}

// ---- 4. OpenCode SQLite ----
function parseOpenCodeDb(dbPath) {
  if (!fs.existsSync(dbPath)) return [];
  const q = `
    select m.id, m.time_created as t, json_extract(m.data,'$.providerID') as p, json_extract(m.data,'$.modelID') as model,
           m.session_id as sid, json_extract(m.data,'$.tokens') as k, json_extract(m.data,'$.cost') as c
      from message m
     where json_extract(m.data,'$.role') = 'assistant'
       and m.id not in (select id from session_message)
    union all
    select m.id, m.time_created, json_extract(m.data,'$.model.providerID'), json_extract(m.data,'$.model.id'),
           m.session_id, json_extract(m.data,'$.tokens'), json_extract(m.data,'$.cost')
      from session_message m
     where m.type = 'assistant';`;
  let rows = [];
  try {
    rows = JSON.parse(execFileSync(sqliteBin(), ["-readonly", "-json", dbPath, q], {
      encoding: "utf8",
      timeout: 10000,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    }) || "[]");
  } catch {
    try {
      const fallback = q.split("union all")[0].replace("and m.id not in (select id from session_message)", "");
      rows = JSON.parse(execFileSync(sqliteBin(), ["-readonly", "-json", dbPath, fallback], {
        encoding: "utf8",
        timeout: 10000,
        maxBuffer: 64 * 1024 * 1024,
        stdio: ["ignore", "pipe", "ignore"],
      }) || "[]");
    } catch {
      return [];
    }
  }
  const out = [];
  for (const r of rows) {
    let k = null;
    try { k = typeof r.k === "string" ? JSON.parse(r.k) : r.k; } catch { continue; }
    if (!k || !r.model) continue;
    const freshIn = Number(k.input) || 0;
    const outTok = (Number(k.output) || 0) + (Number(k.reasoning) || 0);
    const cw = Number(k.cache?.write) || 0;
    const cr = Number(k.cache?.read) || 0;
    if (freshIn + outTok + cw + cr <= 0) continue;
    const ts = Math.floor((Number(r.t) || 0) / 1000);
    if (!ts) continue;
    const prov = String(r.p || "opencode");
    const model = String(r.model);
    const cost = Number(r.c) > 0 ? Number(r.c) : estimateCost(model, freshIn, outTok, cw, cr);
    out.push([ts, "opencode", prov, model, freshIn, outTok, cw, cr, Math.round(cost * 1e6) / 1e6, 0, String(r.sid || "").slice(0, 12)]);
  }
  return out;
}

// ---- 5. Antigravity local conversation SQLite DBs ----
function pbFields(buf) {
  const out = new Map();
  let i = 0;
  const n = buf.length;
  const varint = () => {
    let r = 0;
    let mul = 1;
    for (let k = 0; k < 10; k++) {
      if (i >= n) throw new RangeError("eof");
      const c = buf[i++];
      r += (c & 0x7f) * mul;
      mul *= 128;
      if (c < 128) return r;
    }
    throw new RangeError("varint");
  };
  const push = (f, v) => {
    const a = out.get(f);
    if (a) a.push(v);
    else out.set(f, [v]);
  };
  try {
    while (i < n) {
      const key = varint();
      const f = Math.floor(key / 8);
      const w = key % 8;
      if (f === 0) break;
      if (w === 0) push(f, varint());
      else if (w === 1) { if (i + 8 > n) break; push(f, buf.readDoubleLE(i)); i += 8; }
      else if (w === 5) { if (i + 4 > n) break; push(f, buf.readUInt32LE(i)); i += 4; }
      else if (w === 2) { const l = varint(); if (i + l > n) break; push(f, buf.subarray(i, i + l)); i += l; }
      else break;
    }
  } catch {}
  return out;
}

function parseAgyDb(dbPath) {
  const query = (file) => execFileSync(sqliteBin(), [
    "-readonly", "-separator", "\t", file,
    "select 'T', 0, hex(data) from trajectory_metadata_blob where id='main';"
    + "select 'S', idx, hex(metadata) from steps where metadata is not null;"
    + "select 'G', idx, hex(data) from gen_metadata order by idx;",
  ], { encoding: "utf8", timeout: 10000, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  let text;
  try {
    text = query(dbPath);
  } catch (error) {
    // A checkpointed WAL database can have no sidecars. Some SQLite builds
    // refuse a normal read-only open then. Don't use immutable on a live WAL:
    // it skips the WAL and would silently miss uncheckpointed usage.
    if (!/unable to open database file/i.test(String(error?.stderr ?? "")) || fs.existsSync(`${dbPath}-wal`)) throw error;
    const before = sigOf(dbPath, true);
    text = query(`${pathToFileURL(dbPath).href}?mode=ro&immutable=1`);
    if (fs.existsSync(`${dbPath}-wal`) || before !== sigOf(dbPath, true)) throw error;
  }
  const first = (m, f) => m?.get(f)?.[0];
  const num = (m, f) => { const v = first(m, f); return typeof v === "number" ? v : 0; };
  const sub = (m, f) => { const v = first(m, f); return Buffer.isBuffer(v) ? pbFields(v) : null; };
  const str = (m, f) => { const v = first(m, f); return Buffer.isBuffer(v) ? v.toString("utf8") : ""; };

  let start = 0;
  const stepTs = new Map();
  const gens = [];
  for (const line of text.split("\n")) {
    if (!line) continue;
    const a = line.indexOf("\t");
    const b = line.indexOf("\t", a + 1);
    if (a < 0 || b < 0) continue;
    const tag = line.slice(0, a);
    const idx = Number(line.slice(a + 1, b));
    const hex = line.slice(b + 1);
    try {
      if (tag === "T") {
        const ts = sub(pbFields(Buffer.from(hex, "hex")), 2);
        if (ts) start = num(ts, 1);
      } else if (tag === "S") {
        const m = pbFields(Buffer.from(hex, "hex"));
        const created = sub(m, 1);
        const link = sub(m, 20);
        if (!created || !link) continue;
        const ts = num(created, 1);
        const g = first(link, 3);
        if (!ts || typeof g !== "number") continue;
        const prev = stepTs.get(g);
        if (prev === undefined || ts < prev) stepTs.set(g, ts);
      } else if (tag === "G") {
        const meta = sub(pbFields(Buffer.from(hex, "hex")), 1);
        const u = sub(meta, 4);
        if (!u) continue;
        const freshIn = num(u, 2);
        const out = num(u, 3);
        const cw = num(u, 4);
        const cr = num(u, 5);
        if (!(freshIn || out || cw || cr)) continue;
        gens.push({ gi: idx, model: str(meta, 19) || str(meta, 21) || "gemini-unknown", freshIn, out, cw, cr });
      }
    } catch {}
  }
  gens.sort((x, y) => x.gi - y.gi);
  const sid = path.basename(dbPath, ".db").slice(0, 12);
  let lastTs = start;
  const rows = [];
  for (const g of gens) {
    let ts = stepTs.get(g.gi) || 0;
    if (ts) lastTs = ts;
    else ts = lastTs || start;
    if (!ts) continue;
    const prov = /claude/i.test(g.model) ? "Antigravity (Claude)" : /gpt|o3|o4/i.test(g.model) ? "Antigravity (OpenAI)" : "Antigravity";
    const cost = estimateCost(g.model, g.freshIn, g.out, g.cw, g.cr);
    rows.push([ts, "antigravity", prov, g.model, g.freshIn, g.out, g.cw, g.cr, Math.round(cost * 1e6) / 1e6, 0, sid]);
  }
  return rows;
}

// ---- 6. Gemini CLI local chats (~/.gemini/tmp/*/chats/*.json) ----
function parseGeminiFile(filePath) {
  let obj;
  try { obj = JSON.parse(fs.readFileSync(filePath, "utf8")); } catch { return []; }
  const msgs = Array.isArray(obj?.messages) ? obj.messages : [];
  const sid = String(obj?.sessionId || path.basename(filePath, ".json")).slice(0, 12);
  const rows = [];
  for (const m of msgs) {
    const u = m?.tokens;
    if (!u || typeof u !== "object") continue;
    const rawIn = Number(u.input) || 0;
    const cr = Number(u.cached) || 0;
    const freshIn = Math.max(0, rawIn - cr);
    const out = (Number(u.output) || 0) + (Number(u.thoughts) || 0);
    if (freshIn + out + cr <= 0) continue;
    const ts = Math.floor((Date.parse(m.timestamp ?? obj.lastUpdated ?? "") || 0) / 1000);
    if (!ts) continue;
    const model = String(m.model || "gemini-unknown");
    const cost = estimateCost(model, freshIn, out, 0, cr);
    rows.push([ts, "gemini", "Google", model, freshIn, out, 0, cr, Math.round(cost * 1e6) / 1e6, 0, sid]);
  }
  return rows;
}

// ---- 7. Kimi Code CLI JSONL (~/.kimi-code/sessions & ~/.kimi/sessions) ----
function parseKimiFile(filePath) {
  let text = "";
  try { text = fs.readFileSync(filePath, "utf8"); } catch { return []; }
  const sid = path.basename(path.dirname(filePath)).slice(0, 12) || path.basename(filePath, ".jsonl").slice(0, 12);
  let fallbackModel = "kimi-k2";
  const rows = [];
  for (const line of text.split("\n")) {
    if (!line || !line.includes("token")) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    if (obj.model) fallbackModel = String(obj.model);
    const u = obj.usage || obj.payload?.usage || obj.message?.usage;
    if (!u || typeof u !== "object") continue;
    const rawIn = Number(u.input_tokens ?? u.prompt_tokens ?? u.input) || 0;
    const cr = Number(u.cache_read_input_tokens ?? u.cached_tokens ?? u.cacheRead) || 0;
    const cw = Number(u.cache_creation_input_tokens ?? u.cacheWrite) || 0;
    const freshIn = Math.max(0, rawIn - cr);
    const out = Number(u.output_tokens ?? u.completion_tokens ?? u.output) || 0;
    if (freshIn + out + cw + cr <= 0) continue;
    const tsRaw = Number(obj.timestamp) || Date.parse(obj.timestamp ?? "") || 0;
    const ts = Math.floor(tsRaw > 1e12 ? tsRaw / 1000 : tsRaw);
    if (!ts) continue;
    const model = String(obj.model || obj.message?.model || fallbackModel);
    const cost = estimateCost(model, freshIn, out, cw, cr);
    rows.push([ts, "kimi", "Moonshot", model, freshIn, out, cw, cr, Math.round(cost * 1e6) / 1e6, 0, sid]);
  }
  return rows;
}

// ---- 8. GitHub Copilot CLI JSONL (~/.copilot/session-state/*/events.jsonl) ----
function parseCopilotFile(filePath) {
  let text = "";
  try { text = fs.readFileSync(filePath, "utf8"); } catch { return []; }
  const sid = path.basename(path.dirname(filePath)).slice(0, 12) || path.basename(filePath, ".jsonl").slice(0, 12);
  let fallbackModel = "copilot";
  const rows = [];
  for (const line of text.split("\n")) {
    if (!line || !line.includes("token")) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    if (obj.model || obj.data?.model) fallbackModel = String(obj.model || obj.data.model);
    const u = obj.usage || obj.data?.usage || obj.metrics;
    if (!u || typeof u !== "object") continue;
    const rawIn = Number(u.inputTokens ?? u.input_tokens ?? u.prompt_tokens) || 0;
    const cr = Number(u.cachedInputTokens ?? u.cache_read_input_tokens ?? u.cached_tokens) || 0;
    const cw = Number(u.cacheWriteTokens ?? u.cache_creation_input_tokens) || 0;
    const freshIn = Math.max(0, rawIn - cr);
    const out = Number(u.outputTokens ?? u.output_tokens ?? u.completion_tokens) || 0;
    if (freshIn + out + cw + cr <= 0) continue;
    const ts = Math.floor((Date.parse(obj.timestamp ?? "") || 0) / 1000);
    if (!ts) continue;
    const model = String(obj.model || obj.data?.model || fallbackModel);
    const cost = estimateCost(model, freshIn, out, cw, cr);
    rows.push([ts, "copilot", "GitHub Copilot", model, freshIn, out, cw, cr, Math.round(cost * 1e6) / 1e6, 0, sid]);
  }
  return rows;
}

function wrapperConfigDirs(prefix, envVar) {
  const dirs = [];
  const binDir = path.join(HOME, ".local", "bin");
  let names = [];
  try { names = fs.readdirSync(binDir).filter((n) => n.startsWith(prefix)); } catch { return dirs; }
  const re = new RegExp(`(?:^|\\s)(?:export\\s+)?${envVar}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s#;&]+))`, "m");
  for (const n of names) {
    const full = path.join(binDir, n);
    try {
      const st = fs.statSync(full);
      if (!st.isFile() || st.size > 256_000) continue;
      const text = fs.readFileSync(full, "utf8");
      const m = text.match(re);
      if (!m) continue;
      const raw = (m[1] ?? m[2] ?? m[3] ?? "").replace(/\$HOME|\$\{HOME\}|%USERPROFILE%|%HOME%/g, HOME);
      const resolved = raw.startsWith("~") ? path.join(HOME, raw.slice(1)) : path.resolve(raw);
      if (fs.existsSync(resolved)) dirs.push(resolved);
    } catch {}
  }
  return dirs;
}

function packDataset(entriesByKey, syncedAt) {
  const apps = [];
  const providers = [];
  const models = [];
  const aMap = new Map();
  const pMap = new Map();
  const mMap = new Map();
  const intern = (map, arr, v) => {
    const s = String(v ?? "");
    let i = map.get(s);
    if (i === undefined) { i = arr.length; arr.push(s); map.set(s, i); }
    return i;
  };
  const records = [];
  for (const entry of Object.values(entriesByKey)) {
    for (const r of entry.rows ?? []) {
      records.push([
        r[0],
        intern(aMap, apps, r[1]),
        intern(pMap, providers, r[2]),
        intern(mMap, models, r[3]),
        r[4], r[5], r[6], r[7], r[8], r[9], r[10],
      ]);
    }
  }
  records.sort((a, b) => b[0] - a[0]);
  return { v: CACHE_VERSION, syncedAt, apps, providers, models, records };
}

// The Hermes DB has cumulative totals, not request timestamps. Only accept the
// timestamped usage summary emitted by the conversation loop, never other log text.
const HERMES_CALL = /^(?<date>\d{4}-\d\d-\d\d) (?<time>\d\d:\d\d:\d\d),(?<millis>\d{3}) INFO \[(?<sid>[\w.-]{1,128})\] agent\.conversation_loop: API call #\d+: model=(?<model>[\w./:@+-]{1,160}) provider=(?<provider>[\w.-]{1,80}) in=(?<input>\d+) out=(?<output>\d+) total=(?<total>\d+) latency=(?<seconds>\d+(?:\.\d+)?)s(?: cache=(?<read>\d+)\/(?<cacheInput>\d+) \(\d+%\))?(?: write=(?<write>\d+))?(?: (?:id|upstream)=[^\s]+)*\r?$/;
const HERMES_LOG_LIMIT = 8 * 1024 * 1024;

function hermesLocalSessions(db) {
  const query = (file) => execFileSync(sqliteBin(), ["-readonly", "-json", "-cmd", ".timeout 2000", file,
    "SELECT id FROM sessions WHERE source IN ('cli','local','tui','desktop','gui')"], {
    encoding: "utf8", timeout: 4000, maxBuffer: 4 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"],
  });
  let text;
  try { text = query(db); } catch (error) {
    if (!/unable to open database file/i.test(String(error?.stderr ?? "")) || fs.existsSync(`${db}-wal`)) throw error;
    const stamp = () => {
      const s = fs.statSync(db);
      return `${s.dev}:${s.ino}:${s.size}:${s.mtimeMs}:${s.ctimeMs}`;
    };
    const before = stamp();
    text = query(`${pathToFileURL(db).href}?mode=ro&immutable=1`);
    if (fs.existsSync(`${db}-wal`) || stamp() !== before) throw error;
  }
  return new Set(JSON.parse(text || "[]").map((r) => r.id));
}

function readHermesLogs(files, ids) {
  const stat = (file) => {
    try { const s = fs.lstatSync(file, { bigint: true }); return s.isFile() ? s : null; }
    catch (e) { if (e?.code === "ENOENT") return null; throw e; }
  };
  const snapshot = files.map(stat);
  const identity = (s) => s && `${s.dev}:${s.ino}:${s.birthtimeNs}`;
  const rows = [];
  const seen = new Set();
  for (const [i, file] of files.entries()) {
    const s = snapshot[i];
    if (!s || seen.has(identity(s))) continue;
    seen.add(identity(s));
    let fd;
    try { fd = fs.openSync(file, "r"); }
    catch (e) {
      if (e?.code === "ENOENT" || (process.platform === "win32" && ["EPERM", "EBUSY"].includes(e?.code))) return null;
      throw e;
    }
    let text;
    try {
      if (identity(fs.fstatSync(fd, { bigint: true })) !== identity(s)) return null;
      const size = Number(s.size);
      if (!Number.isSafeInteger(size)) continue;
      const start = Math.max(0, size - HERMES_LOG_LIMIT);
      const buf = Buffer.allocUnsafe(size - start);
      let n = 0;
      while (n < buf.length) {
        const read = fs.readSync(fd, buf, n, buf.length - n, start + n);
        if (!read) return null;
        n += read;
      }
      const first = start ? buf.indexOf(10) + 1 : 0;
      const last = buf.lastIndexOf(10);
      text = last >= first ? buf.toString("utf8", first, last) : "";
    } finally { fs.closeSync(fd); }
    for (const line of text.split("\n")) {
      const call = HERMES_CALL.exec(line)?.groups;
      if (!call || !ids.has(call.sid)) continue;
      // Python's default asctime is local wall time; parse it in the collector's timezone.
      const ts = Math.floor(Date.parse(`${call.date}T${call.time}.${call.millis}`) / 1000);
      const input = Number(call.input), output = Number(call.output), total = Number(call.total);
      const read = Number(call.read ?? 0), write = Number(call.write ?? 0), duration = Math.round(Number(call.seconds) * 1000);
      if (!(ts > 0 && total > 0) || ![input, output, total, read, write, duration].every(Number.isSafeInteger)
          || input + output !== total || read + write > input || (call.cacheInput !== undefined && Number(call.cacheInput) !== input)) continue;
      rows.push([ts, "hermes", call.provider, call.model, input - read - write, output, write, read, null, duration, ""]);
    }
  }
  // A concurrent rollover can move one file to a second path mid-scan. Accept
  // append-only growth, but retry instead of returning a mixed generation.
  const after = files.map(stat);
  return after.every((s, i) => identity(s) === identity(snapshot[i]) && (!s || s.size >= snapshot[i].size)) ? rows : null;
}

function hermesLogs(root) {
  const files = ["agent.log", "agent.log.1", "agent.log.2", "agent.log.3"].map((name) => path.join(root, "logs", name));
  if (!files.some((file) => fs.existsSync(file))) return [];
  const ids = hermesLocalSessions(path.join(root, "state.db"));
  return ids.size ? readHermesLogs(files, ids) ?? readHermesLogs(files, ids) ?? [] : [];
}

function main() {
  const store = dataStore();
  const cachePath = path.join(store, "usagi-usage-cache-v1.json");
  const packedPath = path.join(store, "usagi-usage-packed-v1.json");

  if (FAST && fs.existsSync(packedPath)) {
    try {
      const raw = fs.readFileSync(packedPath, "utf8");
      if (raw.trim().startsWith("{")) {
        process.stdout.write(raw);
        return;
      }
    } catch {}
  }

  let cache = { v: CACHE_VERSION, files: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    if (parsed?.v === CACHE_VERSION && parsed.files) cache = parsed;
  } catch {}

  const nextFiles = {};
  let dirty = false;

  const syncFile = (key, filePath, withWal, parser) => {
    const sig = sigOf(filePath, withWal);
    const hit = cache.files[key];
    if (hit && hit.sig === sig) {
      nextFiles[key] = hit;
      return;
    }
    try {
      const rows = parser(filePath);
      nextFiles[key] = { sig, rows };
      dirty = true;
    } catch {
      if (hit) nextFiles[key] = hit;
    }
  };

  const claudeRoots = new Set([path.join(HOME, ".claude"), ...wrapperConfigDirs("claude", "CLAUDE_CONFIG_DIR")]);
  for (const root of claudeRoots) {
    for (const f of walkFiles(path.join(root, "projects"), ".jsonl", 4)) {
      syncFile(`cl:${f}`, f, false, parseClaudeFile);
    }
  }
  const codexRoots = new Set([
    process.env.CODEX_HOME || path.join(HOME, ".codex"),
    ...wrapperConfigDirs("codex", "CODEX_HOME"),
  ]);
  const codexExtra = path.join(HOME, ".local", "share", "codex-accounts");
  if (fs.existsSync(codexExtra)) {
    try {
      for (const n of fs.readdirSync(codexExtra)) codexRoots.add(path.join(codexExtra, n));
    } catch {}
  }
  for (const root of codexRoots) {
    for (const f of walkFiles(path.join(root, "sessions"), ".jsonl", 5)) {
      syncFile(`cx:${f}`, f, false, parseCodexFile);
    }
  }
  const piRoot = process.env.PI_CODING_AGENT_SESSION_DIR || process.env.PI_SESSIONS_DIR || path.join(HOME, ".pi", "agent", "sessions");
  for (const f of walkFiles(piRoot, ".jsonl", 4)) {
    syncFile(`pi:${f}`, f, false, parsePiFile);
  }
  const ocDb = path.join(HOME, ".local", "share", "opencode", "opencode.db");
  if (fs.existsSync(ocDb)) {
    syncFile(`oc:${ocDb}`, ocDb, true, parseOpenCodeDb);
  }
  const agyDir = path.join(HOME, ".gemini", "antigravity-cli", "conversations");
  if (fs.existsSync(agyDir)) {
    let dbs = [];
    try { dbs = fs.readdirSync(agyDir).filter((n) => n.endsWith(".db")).map((n) => path.join(agyDir, n)); } catch {}
    for (const db of dbs) {
      syncFile(`ag:${db}`, db, true, parseAgyDb);
    }
  }
  for (const f of walkFiles(path.join(HOME, ".gemini", "tmp"), ".json", 4)) {
    if (f.includes(`${path.sep}chats${path.sep}`)) syncFile(`gm:${f}`, f, false, parseGeminiFile);
  }
  for (const kDir of [path.join(HOME, ".kimi-code", "sessions"), path.join(HOME, ".kimi", "sessions")]) {
    for (const f of walkFiles(kDir, ".jsonl", 5)) {
      syncFile(`km:${f}`, f, false, parseKimiFile);
    }
  }
  const copilotHome = process.env.COPILOT_HOME || path.join(HOME, ".copilot");
  for (const f of walkFiles(path.join(copilotHome, "session-state"), ".jsonl", 4)) {
    syncFile(`cp:${f}`, f, false, parseCopilotFile);
  }

  if (Object.keys(nextFiles).length !== Object.keys(cache.files).length) dirty = true;
  const nowMs = Date.now();
  const packed = packDataset(nextFiles, nowMs);
  const packedStr = JSON.stringify(packed);

  try {
    fs.mkdirSync(store, { recursive: true });
    if (dirty || !fs.existsSync(cachePath)) {
      const tmp = `${cachePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ v: CACHE_VERSION, files: nextFiles }));
      fs.renameSync(tmp, cachePath);
    }
    const tmpP = `${packedPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpP, packedStr);
    fs.renameSync(tmpP, packedPath);
  } catch {}

  // Keep the cross-profile fast cache unchanged. Discover Hermes only for this
  // invocation's profile; neither session IDs nor Hermes rows are cached globally.
  let hermesRows = [];
  const hermesHome = process.env.HERMES_HOME || path.join(HOME, ".hermes");
  try { hermesRows = hermesLogs(hermesHome); } catch {}
  process.stdout.write(hermesRows.length
    ? JSON.stringify(packDataset({ ...nextFiles, hermes: { rows: hermesRows } }, nowMs)) : packedStr);
}

main();
