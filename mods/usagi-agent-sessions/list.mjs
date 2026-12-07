#!/usr/bin/env node
// Local read-only session lister for mainstream AI CLIs:
// Antigravity (`agy conversations list`), Pi (~/.pi/agent/sessions), OpenCode (opencode.db),
// Gemini CLI (~/.gemini/tmp/*/chats), Kimi Code (~/.kimi-code / ~/.kimi), and Copilot CLI (~/.copilot/session-state).

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { cleanTitle, folderName, sessionIdFromPath, parseAgyConversationsTable } from "./logic.js";

const HOME = os.homedir();
const agentIdx = process.argv.indexOf("--agent");
const AGENT = agentIdx >= 0 ? process.argv[agentIdx + 1] : "pi";

function extractUserText(msg) {
  const c = msg?.content;
  if (typeof c === "string") return c;
  if (Array.isArray(c)) {
    const parts = c.filter((x) => x?.type === "text" && typeof x.text === "string").map((x) => x.text);
    return parts.join(" ");
  }
  return "";
}

function listPi() {
  const root = process.env.PI_CODING_AGENT_SESSION_DIR
    || process.env.PI_SESSIONS_DIR
    || path.join(HOME, ".pi", "agent", "sessions");
  if (!fs.existsSync(root)) return [];

  const files = [];
  const walk = (dir, depth = 0) => {
    if (depth > 3) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else if (e.isFile() && e.name.endsWith(".jsonl")) {
        try {
          const st = fs.statSync(full);
          files.push({ full, mtimeMs: st.mtimeMs, size: st.size });
        } catch {}
      }
    }
  };
  walk(root);
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const sessions = [];
  for (const f of files.slice(0, 200)) {
    let text = "";
    try {
      // Read whole file if <= 2MB, else first 256KB to find header, user prompt & initial model fast.
      if (f.size <= 2 * 1024 * 1024) {
        text = fs.readFileSync(f.full, "utf8");
      } else {
        const fd = fs.openSync(f.full, "r");
        try {
          const head = Buffer.alloc(Math.min(262144, f.size));
          fs.readSync(fd, head, 0, head.length, 0);
          text = head.toString("utf8");
        } finally {
          fs.closeSync(fd);
        }
      }
    } catch {
      continue;
    }

    let id = path.basename(f.full, ".jsonl");
    let cwd = "";
    let createdAt = f.mtimeMs;
    let model = "";
    let provider = "";
    let title = "";
    let turns = 0;

    for (const line of text.split("\n")) {
      if (!line) continue;
      let obj;
      try { obj = JSON.parse(line); } catch { continue; }
      if (obj.type === "session") {
        if (obj.id) id = obj.id;
        if (obj.cwd) cwd = obj.cwd;
        const ts = Date.parse(obj.timestamp ?? "");
        if (Number.isFinite(ts)) createdAt = ts;
      } else if (obj.type === "model_change") {
        if (obj.modelId) model = obj.modelId;
        if (obj.provider) provider = obj.provider;
      } else if (obj.type === "message" && obj.message) {
        if (obj.message.role === "user") {
          turns++;
          if (!title) {
            const candidate = cleanTitle(extractUserText(obj.message), "");
            if (candidate) title = candidate;
          }
        } else if (obj.message.role === "assistant") {
          if (obj.message.model) model = obj.message.model;
          if (obj.message.provider) provider = obj.message.provider;
        }
      }
    }

    sessions.push({
      id,
      path: f.full,
      cwd: cwd || HOME,
      title: title || folderName(cwd || HOME),
      model: model || null,
      provider: provider || null,
      turns,
      createdAt,
      updatedAt: f.mtimeMs,
    });
  }
  return sessions;
}

function listOpenCode() {
  const db = path.join(HOME, ".local", "share", "opencode", "opencode.db");
  if (!fs.existsSync(db)) return [];
  const sqlite = fs.existsSync("/usr/bin/sqlite3") ? "/usr/bin/sqlite3" : "sqlite3";
  const q = `
    select s.id, s.title, s.directory as cwd, s.time_created as createdAt, s.time_updated as updatedAt,
           (select count(*) from message m where m.session_id = s.id and json_extract(m.data,'$.role') = 'user') as turns,
           (select json_extract(m.data,'$.modelID') from message m where m.session_id = s.id and json_extract(m.data,'$.role') = 'assistant' order by m.time_created desc limit 1) as model
      from session s
     order by s.time_updated desc
     limit 200;`;
  let rows = [];
  try {
    rows = JSON.parse(execFileSync(sqlite, ["-readonly", "-json", db, q], {
      encoding: "utf8",
      timeout: 8000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    }) || "[]");
  } catch {
    return [];
  }
  return rows.map((r) => ({
    id: r.id,
    path: null,
    cwd: r.cwd || HOME,
    title: cleanTitle(r.title, folderName(r.cwd || HOME)),
    model: r.model || null,
    provider: "opencode",
    turns: Number(r.turns) || 0,
    createdAt: Number(r.createdAt) || 0,
    updatedAt: Number(r.updatedAt) || Number(r.createdAt) || 0,
  }));
}

function findBin(name, extras = []) {
  for (const c of extras) {
    try { if (c && fs.existsSync(c)) return c; } catch {}
  }
  try {
    const out = execFileSync(process.platform === "win32" ? "where" : "which", [name], {
      encoding: "utf8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim().split(/\r?\n/)[0];
    return out || null;
  } catch {
    return null;
  }
}

function listAntigravity() {
  const bin = findBin("agy", [
    process.env.AGY_BIN,
    "/usr/local/bin/agy",
    "/opt/homebrew/bin/agy",
    path.join(HOME, ".local", "bin", "agy"),
    path.join(HOME, ".antigravity", "bin", "agy"),
  ]);
  if (!bin) return [];
  try {
    const stdout = execFileSync(bin, ["conversations", "list", "--limit", "0"], {
      encoding: "utf8",
      timeout: 10000,
      maxBuffer: 8 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return parseAgyConversationsTable(stdout, HOME).slice(0, 200);
  } catch {
    return [];
  }
}

function walkFiles(root, ext, maxDepth = 4) {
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
          out.push({ full, mtimeMs: st.mtimeMs, size: st.size });
        } catch {}
      }
    }
  };
  walk(root, 0);
  out.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return out;
}

function listGemini() {
  const root = path.join(HOME, ".gemini", "tmp");
  const files = walkFiles(root, ".json", 4).filter((f) => f.full.includes(`${path.sep}chats${path.sep}`));
  const sessions = [];
  for (const f of files.slice(0, 150)) {
    let obj;
    try { obj = JSON.parse(fs.readFileSync(f.full, "utf8")); } catch { continue; }
    const msgs = Array.isArray(obj?.messages) ? obj.messages : [];
    const firstUser = msgs.find((m) => m?.type === "user" || m?.role === "user");
    const lastModel = [...msgs].reverse().find((m) => m?.model)?.model ?? null;
    const id = String(obj?.sessionId || path.basename(f.full, ".json"));
    const cwd = obj?.cwd || HOME;
    const title = cleanTitle(
      typeof firstUser?.content === "string" ? firstUser.content : extractUserText(firstUser),
      folderName(cwd),
    );
    sessions.push({
      id,
      path: f.full,
      cwd,
      title,
      model: lastModel,
      provider: "Google",
      turns: msgs.filter((m) => m?.type === "user" || m?.role === "user").length,
      createdAt: Date.parse(obj?.startTime ?? "") || f.mtimeMs,
      updatedAt: Date.parse(obj?.lastUpdated ?? "") || f.mtimeMs,
    });
  }
  return sessions;
}

function listKimi() {
  const files = [
    ...walkFiles(path.join(HOME, ".kimi-code", "sessions"), ".jsonl", 5),
    ...walkFiles(path.join(HOME, ".kimi", "sessions"), ".jsonl", 5),
  ];
  const sessions = [];
  for (const f of files.slice(0, 150)) {
    let text = "";
    try { text = fs.readFileSync(f.full, "utf8").slice(0, 262144); } catch { continue; }
    const dir = path.basename(path.dirname(f.full));
    const stem = path.basename(f.full, ".jsonl");
    const id = sessionIdFromPath(dir, stem, "sessions");
    let cwd = HOME;
    let title = "";
    let model = null;
    let turns = 0;
    for (const line of text.split("\n")) {
      if (!line) continue;
      let obj;
      try { obj = JSON.parse(line); } catch { continue; }
      if (obj.cwd) cwd = obj.cwd;
      if (obj.model) model = obj.model;
      const role = obj.role || obj.message?.role || obj.payload?.role;
      if (role === "user") {
        turns++;
        if (!title) title = cleanTitle(extractUserText(obj.message || obj.payload || obj), "");
      }
    }
    sessions.push({
      id,
      path: f.full,
      cwd,
      title: title || folderName(cwd),
      model,
      provider: "Moonshot",
      turns,
      createdAt: f.mtimeMs,
      updatedAt: f.mtimeMs,
    });
  }
  return sessions;
}

function listCopilot() {
  const copilotHome = process.env.COPILOT_HOME || path.join(HOME, ".copilot");
  const files = walkFiles(path.join(copilotHome, "session-state"), ".jsonl", 4);
  const sessions = [];
  for (const f of files.slice(0, 150)) {
    let text = "";
    try { text = fs.readFileSync(f.full, "utf8").slice(0, 262144); } catch { continue; }
    const dir = path.basename(path.dirname(f.full));
    const stem = path.basename(f.full, ".jsonl");
    const id = sessionIdFromPath(dir, stem, "session-state");
    let cwd = HOME;
    let title = "";
    let model = null;
    let turns = 0;
    for (const line of text.split("\n")) {
      if (!line) continue;
      let obj;
      try { obj = JSON.parse(line); } catch { continue; }
      if (obj.cwd || obj.data?.cwd) cwd = obj.cwd || obj.data.cwd;
      if (obj.model || obj.data?.model) model = obj.model || obj.data.model;
      const ev = String(obj.type || obj.event || "").toLowerCase();
      if (ev.includes("user") || obj.role === "user") {
        turns++;
        if (!title) title = cleanTitle(obj.prompt || obj.data?.prompt || obj.content || obj.data?.content || "", "");
      }
    }
    sessions.push({
      id,
      path: f.full,
      cwd,
      title: title || folderName(cwd),
      model,
      provider: "GitHub",
      turns,
      createdAt: f.mtimeMs,
      updatedAt: f.mtimeMs,
    });
  }
  return sessions;
}

function listHermes() {
  const db = path.join(process.env.HERMES_HOME || path.join(HOME, ".hermes"), "state.db");
  if (!fs.existsSync(db)) return [];
  const sqlite = fs.existsSync("/usr/bin/sqlite3") ? "/usr/bin/sqlite3" : "sqlite3";
  const signature = () => {
    const { dev, ino, size, mtimeMs, ctimeMs } = fs.statSync(db);
    return `${dev}:${ino}:${size}:${mtimeMs}:${ctimeMs}`;
  };
  const query = (sql) => {
    const read = (location) => execFileSync(sqlite, ["-readonly", "-json", location, sql], {
      encoding: "utf8", timeout: 4000, maxBuffer: 2 << 20, stdio: ["ignore", "pipe", "pipe"],
    });
    let out;
    try { out = read(db); } catch (error) {
      if (!/unable to open database file/i.test(String(error?.stderr ?? "")) || fs.existsSync(`${db}-wal`)) throw error;
      // A closed, checkpointed WAL database has no sidecars; immutable must
      // not be used on a live WAL, as it would ignore uncheckpointed rows.
      const before = signature();
      out = read(`${pathToFileURL(db).href}?mode=ro&immutable=1`);
      if (fs.existsSync(`${db}-wal`) || signature() !== before) throw error;
    }
    return JSON.parse(out || "[]");
  };
  try {
    // Only browse resumable local conversations. Never query `messages`,
    // gateway records, or credential/config tables to build this list.
    const columns = new Set(query("pragma table_info(sessions)").map((row) => row.name));
    const column = (name) => columns.has(name) ? name : "NULL";
    const visible = ["archived", "auto_archived", "hidden"].filter((k) => columns.has(k))
      .map((k) => `AND coalesce(${k}, 0) = 0`).join(" ");
    const rows = query(`SELECT id, ${column("title")} AS title, ${column("cwd")} AS cwd,
      ${column("model")} AS model, started_at,
      coalesce(${column("last_activity_at")}, ${column("ended_at")}, started_at) AS updated_at
      FROM sessions WHERE source IN ('cli','local','tui','desktop','gui') AND message_count > 0
      ${visible} ${columns.has("parent_session_id") ? "AND parent_session_id IS NULL" : ""}
      ORDER BY updated_at DESC LIMIT 200`);
    return rows.filter((r) => typeof r.id === "string" && /^[\w][\w-]{0,127}$/.test(r.id)).map((r) => ({
      id: r.id, cwd: r.cwd || null, title: cleanTitle(r.title, `Session ${r.id.slice(0, 12)}`),
      model: r.model, createdAt: Number(r.started_at) * 1000, updatedAt: Number(r.updated_at) * 1000,
    }));
  } catch {
    return [];
  }
}

const LISTERS = {
  antigravity: listAntigravity,
  hermes: listHermes,
  pi: listPi,
  opencode: listOpenCode,
  gemini: listGemini,
  kimi: listKimi,
  copilot: listCopilot,
};
const sessions = (LISTERS[AGENT] ?? listPi)();
process.stdout.write(JSON.stringify({ agent: AGENT, sessions }));
