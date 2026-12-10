// Usagi Chronicle: the squad's scribe. Reads live agent transcripts incrementally every 6s via chronicle.py
// (both macOS and Windows), sharing usagi.deeds (MEM context, real hits/tests/questions/loot) and usagi.loot,
// plus the "Since you left" away report and "Usagi Log" journal window (Ctrl+Shift+J).
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, panes, spaces, terminals, appHome, home, exec, readTextFile, run, theme, settings, shared, setShared, props, openOverlay, closeOverlay, checking, window } from "herdr";
import { ROSTER, character, charName, protagonistOf, facePath, agentKey, mergeHelpOpenState, effectiveAgentStatus, isAgentPane, alpha } from "./lib.js";

let _plat = null;
let _normFont = null;
const platform = () => {
  if (_plat) return _plat;
  const wp = window()?.platform;
  if (wp) return (_plat = wp);
  const h = home();
  return /^[A-Za-z]:[\\/]/.test(h) ? "windows" : h.startsWith("/Users/") ? "macos" : "linux";
};
const PY = () => (platform() === "windows" ? "python" : "python3");
const STORE = () => settings()?.wsl ? `${home()}/.local/share/herdr-sessions`
  : platform() === "windows" ? `${home()}/AppData/Local/herdr-sessions`
  : platform() === "macos" ? `${home()}/Library/Caches/herdr-sessions`
    : `${home()}/.local/share/herdr-sessions`;
function runHelper(file, args, timeout) {
  const script = `mods/usagi-chronicle/${file}`;
  // appHome() stays on Windows. Herdr translates cwd for guest exec, not argv.
  if (settings()?.wsl) return exec("python3", ["-X", "utf8", `./${script}`, ...args], { cwd: appHome(), timeout });
  return exec(PY(), ["-X", "utf8", `${appHome()}/${script}`, ...args], { timeout });
}
const HERMES_BATCH = 96;
const JOURNAL = () => `${STORE()}/journal.jsonl`;
const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const NORMAL_FONT = () => {
  if (_normFont) return _normFont;
  const p = platform();
  const f = p === "windows" ? "Segoe UI" : p === "macos" ? ".SystemUIFont" : "sans-serif";
  return _plat ? (_normFont = f) : f;
};
const HAS_CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
const uiFont = (pixel, text = "", normalFont = undefined) => {
  const useNorm = normalFont !== undefined ? normalFont : Boolean(shared("usagi.prefs")?.normalFont);
  return useNorm || HAS_CJK.test(String(text)) ? NORMAL_FONT() : pixel;
};
const EVERY = 6000;
const IDLE_CHECK_MS = 30000;
const SHOWN = 400;

const isZh = () => shared("usagi.prefs")?.lang === "zh-CN";
const KINDS = {
  start: { label: "SET OUT", labelZh: "出发", color: "muted" },
  done: { label: "QUEST", labelZh: "完成", color: "done" },
  question: { label: "ASKS", labelZh: "提问", color: "#ffd35a" },
  help: { label: "HELP!", labelZh: "求助!", color: "blocked" },
  tests: { label: "TESTS", labelZh: "测试", color: "done" },
  fail: { label: "HIT", labelZh: "受击", color: "blocked" },
  rage: { label: "RAGE", labelZh: "狂暴", color: "blocked" },
  loot: { label: "LOOT", labelZh: "战利品", color: "#ffc25c" },
  inn: { label: "INN", labelZh: "旅馆", color: "#86b4ff" },
};
const FILTERS = [
  { id: "all", label: "All", labelZh: "全部", has: () => true },
  { id: "quests", label: "Quests", labelZh: "任务", has: (e) => e.kind === "done" || e.kind === "question" || e.kind === "start" },
  { id: "trouble", label: "Trouble", labelZh: "异常", has: (e) => e.kind === "help" || e.kind === "rage" || e.kind === "fail"
    || (e.kind === "tests" && !e.ok) || Boolean(e.outcomes?.tests_failed || e.outcomes?.builds_failed || e.outcomes?.edit_errors) },
  { id: "loot", label: "Loot", labelZh: "战利品", has: (e) => e.kind === "loot" },
];
const byName = new Map(ROSTER.map((c) => [c.name, c]));
function resolveChar(name) {
  if (!name) return null;
  const exact = byName.get(name);
  if (exact) return exact;
  const low = String(name).toLowerCase();
  const fuzzy = ROSTER.find((c) => low.includes(c.name.toLowerCase()) || low.includes(c.id.toLowerCase()));
  return fuzzy ?? protagonistOf(shared("usagi.prefs")?.protagonist);
}
const pad = (n) => String(n).padStart(2, "0");
const clock = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dayOf = (ms, zh = false) => {
  const d = new Date(ms);
  const today = new Date();
  const y = new Date(today.getTime() - 86400000);
  const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (same(d, today)) return zh ? "今天" : "Today";
  if (same(d, y)) return zh ? "昨天" : "Yesterday";
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
const span = (ms, zh = false) => {
  const m = Math.max(1, Math.round(ms / 60000));
  if (zh) return m < 60 ? `${m} 分钟` : `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
};
const parseLines = (text) => String(text ?? "").split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);

function terminalHermesDuplicate(event, cutoff, disabledAt) {
  if (!Number.isFinite(cutoff) || !Number.isFinite(event.at) || event.at < cutoff
      || (Number.isFinite(disabledAt) && event.at >= disabledAt)
      || event.source !== "hermes" || event.scope === "conversation"
      || (event.kind !== "start" && event.kind !== "done")) return false;
  // Preserve legacy rows that carry outcomes or excerpts. Hide only the
  // status-only rows that would duplicate the session-owned quest.
  return !event.prompt && !event.reply && !(event.outcomes && Object.keys(event.outcomes).length);
}

function readLogEvents(text, cutoff = null, disabledAt = null) {
  return parseLines(text).filter((event) => !terminalHermesDuplicate(event, cutoff, disabledAt))
    .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0)).slice(0, SHOWN);
}

function visibleLogEvents(events, filter, onlySpace, shown) {
  return events.filter((event) => filter.has(event) && (!onlySpace || !shown || event.space === shown));
}

const isAgentLike = (a) => /claude|codex/i.test(`${a.app ?? ""} ${a.program?.key ?? ""}`);
const isHermes = (a) => a?.app === "hermes" || (!a?.app && a?.program?.key === "hermes");

function linkHermesTurns(turns, rows) {
  const visible = [];
  for (const row of rows) {
    const { t, at, kind, seq = 0, from_status: from, state, detail, ...rest } = row;
    const last = turns.get(t);
    // Readers overlap. Don't let an older copy resurrect a completed turn.
    if (last && (at < last.at || (at === last.at && seq <= last.seq))) continue;
    const active = kind === "start" || kind === "active" || kind === "help";
    // Match the exact preceding status, not just a terminal or a recent timestamp.
    // A seeded reader cannot tell whether a working snapshot is a start or a resume.
    const linked = last && from?.[0] === last.state && from?.[1] === last.at;
    const started = kind === "start" ? at : linked ? last.started : null;
    turns.delete(t);
    turns.set(t, { at, seq, state: kind === "help" ? "blocked" : kind === "start" ? "working" : state,
      started: active ? started : null });
    if (turns.size > 4096) turns.delete(turns.keys().next().value);
    if (kind === "active" || kind === "reset") continue;
    const entry = { t, at, kind, seq, from_status: from, state, ...rest };
    if ((kind === "done" || kind === "fail") && started != null) {
      entry.duration_ms = at - started;
    }
    visible.push(entry);
  }
  return visible;
}
const openFile = (path) => platform() === "windows"
  ? exec("powershell", ["-NoProfile", "-Command", "& { param($p) Invoke-Item -LiteralPath $p }", path])
  : platform() === "macos" ? exec("open", [path]) : exec("xdg-open", [path]);

function localizeTestCounts(s) {
  return s
    .replace(/\((\d+) passed,\s*(\d+) failed\)/g, "（$1 通过，$2 失败）")
    .replace(/\((\d+) passed\)/g, "（$1 通过）")
    .replace(/\((\d+) failed\)/g, "（$1 失败）");
}

function localizeEventText(text, zh) {
  const s = String(text ?? "");
  if (!zh || !s) return s;
  if (s === "Called for help") return "发起了求助";
  if (s === "Quest complete") return "任务完成";
  if (s === "Hermes is waiting for input") return "Hermes 正在等待输入";
  if (s === "Hermes reported an error") return "Hermes 报告了错误";
  if (s.startsWith("ALL CLEAR: the check passed")) return localizeTestCounts(s.replace(/^ALL CLEAR: the check passed/, "全数通过：校验通过"));
  if (s.startsWith("WOUNDED: the check failed")) return localizeTestCounts(s.replace(/^WOUNDED: the check failed/, "受击报错：校验失败"));
  if (s.startsWith("3 failures in a row · ")) return `连续 3 次失败 · ${s.slice(22)}`;
  if (s.startsWith("Build failed · ")) return `构建失败 · ${s.slice(15)}`;
  if (s.startsWith("Loot dropped: ")) return `掉落战利品：${s.slice(14)}`;
  const inn = s.match(/^Rested at the inn: the conversation was summarized \((.*)\)$/);
  if (inn) return `在营地休整：上下文已自动压缩（${inn[1]}）`;
  return s;
}

function followedPrompt(event, zh) {
  return event.scope === "conversation" && typeof event.prompt === "string" && event.prompt
    ? `${zh ? "提问：" : "Prompt: "}${event.prompt}` : "";
}

function eventText(event, zh) {
  const text = localizeEventText(event.text, zh);
  if (event.source !== "hermes") return text;
  if (event.kind === "start") return event.prompt || (zh ? "任务开始" : "Quest started");
  if (event.kind === "help") {
    switch (event.reason) {
      case "permission": return zh ? "Hermes 正在等待批准" : "Hermes is waiting for approval";
      case "question": return zh ? "Hermes 有一个问题" : "Hermes has a question";
      case "auth": return zh ? "Hermes 需要身份验证" : "Hermes needs authentication";
    }
  }
  if (event.kind !== "done" && event.kind !== "fail") return text;
  const parts = [event.kind === "done" ? (event.reply || localizeEventText("Quest complete", zh)) : text];
  const { edits, edit_errors, tests_ok, tests_failed, passed, failed, builds_failed } = event.outcomes ?? {};
  if (edits) parts.push(zh ? `${edits} 次编辑` : `${edits} edit${edits === 1 ? "" : "s"}`);
  if (edit_errors) parts.push(zh ? `${edit_errors} 次编辑失败` : `${edit_errors} edit${edit_errors === 1 ? "" : "s"} failed`);
  const counts = [passed && (zh ? `${passed} 通过` : `${passed} passed`), failed && (zh ? `${failed} 失败` : `${failed} failed`)].filter(Boolean);
  const runs = [tests_ok && (zh ? `${tests_ok} 次测试运行通过` : `${tests_ok} test run${tests_ok === 1 ? "" : "s"} passed`),
    tests_failed && (zh ? `${tests_failed} 次测试运行失败` : `${tests_failed} test run${tests_failed === 1 ? "" : "s"} failed`)].filter(Boolean);
  if (runs.length) parts.push(runs.join(zh ? "，" : ", ") + (counts.length ? ` (${counts.join(zh ? "，" : ", ")})` : ""));
  if (builds_failed) parts.push(zh ? `${builds_failed} 次构建失败` : `${builds_failed} build${builds_failed === 1 ? "" : "s"} failed`);
  const ms = event.duration_ms;
  if (Number.isSafeInteger(ms) && ms >= 0) {
    const seconds = Math.floor(ms / 1000);
    const units = [[Math.floor(seconds / 3600), zh ? "小时" : "h"],
      [Math.floor(seconds / 60) % 60, zh ? "分" : "m"], [seconds % 60, zh ? "秒" : "s"]];
    parts.push(seconds ? units.filter(([n]) => n).map(([n, unit]) => `${n}${unit}`).join(" ") : zh ? "不到 1 秒" : "<1s");
  }
  return parts.join(" · ");
}

export default class UsagiChronicle extends View {
  async configuredCore() {
    try {
      // The active settings() view exposes the WSL distro, but not the binary path.
      const raw = await readTextFile(`${appHome()}/settings.json`);
      const core = JSON.parse(raw)?.core;
      return typeof core === "string" ? core.trim() : "";
    } catch {
      return "";
    }
  }

  init(_props, cx) {
    this.alive = true;
    this.filter = "all";
    this.here = false;
    this.events = null;
    this.running = false;
    this.lastDeeds = null;
    this.lastLoot = null;
    if (props()?.overlay) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      if (!checking()) {
        cx.timer.after(120, () => { if (this.alive) this.handle.focus(); });
        if (!props()?.report) {
          this.logRevision = shared("usagi.logRevision");
          this.loadLog(cx);
          cx.timer.every(1500, (cx) => {
            const next = shared("usagi.logRevision");
            if (!this.alive || next === this.logRevision) return;
            this.logRevision = next;
            this.loadLog(cx);
          });
        }
      }
      return;
    }
    if (checking()) return;
    this.hermesEvents = [];
    this.hermesTurns = new Map();
    this.hermesReaders = 0;
    this.corePath = this.configuredCore();
    this.collectHermes(cx);
    cx.timer.every(10000, (cx) => this.collectHermes(cx));
    cx.timer.every(EVERY, (cx) => this.tick(cx));
    this.tick(cx);
  }

  close() {
    this.alive = false;
  }

  acceptHermesCapture(capture, cx) {
    // Start all readers immediately, but apply their results in launch order.
    // A newer reader that exits early may only have seen the end of a turn.
    const ready = capture.catch(() => []);
    this.hermesCapture = Promise.resolve(this.hermesCapture).then(async () => {
      const rows = await ready;
      if (!this.alive || !Array.isArray(rows)) return;
      const visible = linkHermesTurns(this.hermesTurns, rows);
      if (!visible.length) return;
      this.hermesEvents = [...this.hermesEvents, ...visible].slice(-192);
      this.tick(cx);
    }).catch(() => {
      // Missing Core or a malformed result must not stop transcript collection.
    });
    return this.hermesCapture;
  }

  collectHermes(cx) {
    // Allow the third launch if the oldest reader is just about to return.
    if (!this.alive || this.hermesReaders >= 3) return;
    if (!agents().some(isHermes) && !panes().some(isHermes)
        && !terminals().some((t) => t.state === "live" && (t.report?.app === "hermes" || isHermes(t)))) return;
    this.lastHermesLaunch = Date.now();
    this.hermesReaders++;
    cx.spawn(async (cx) => {
      const capture = (async () => {
        // exec() delivers output at exit, not as a stream. Overlap 20 s
        // readers by 10 s so a short turn can't slip between subscriptions.
        // Each helper reaps its own hc child even if the view/app goes away.
        const core = await this.corePath;
        if (!this.alive) return [];
        const r = await runHelper("hermes_events.py", [core], 28000);
        return r.code === 0 ? JSON.parse(r.stdout || "[]") : [];
      })();
      try {
        await this.acceptHermesCapture(capture, cx);
      } finally {
        this.hermesReaders--;
      }
    });
  }

  hermesTerms(rows) {
    const addresses = new Set(rows.map((row) => row.t));
    const all = agents();
    const picks = shared("usagi.party") ?? {};
    return Object.fromEntries(all.filter((a) => addresses.has(a.address)).map((a) => [a.address, {
      space: a.space_name, tab: a.tab_name, ch: character(picks[agentKey(a, all)])?.name ?? null,
    }]));
  }

  termsNow() {
    const where = new Map(spaces().flatMap((s) => (s.tabs ?? []).map((t) => [t.id, { s, t }])));
    const all = agents();
    const picks = shared("usagi.party") ?? {};
    const settled = shared("usagi.settledHelp");
    const out = {};
    for (const a of all) {
      if (!isAgentLike(a) || a.address.includes("/")) continue;
      out[a.address] = {
        st: effectiveAgentStatus(a.address, a.status, a.seq, settled),
        space: a.space_name,
        tab: a.tab_name,
        ch: character(picks[agentKey(a, all)])?.name ?? null,
      };
    }
    const known = new Set(all.map((a) => a.address));
    for (const q of panes()) {
      if (!q.terminal || known.has(q.terminal) || !isAgentPane(q) || q.terminal.includes("/")) continue;
      const at = where.get(q.tab);
      known.add(q.terminal);
      out[q.terminal] = { st: shared("usagi.activity")?.[q.terminal]?.status ?? "idle", space: at?.s.name ?? "", tab: at?.t.name ?? "",
        ch: character(picks[`tab:${q.tab}`])?.name ?? null };
    }
    return out;
  }

  tick(cx) {
    if (this.running || !this.alive) return;
    const now = Date.now();
    const hermesEvents = this.hermesEvents.slice(0, HERMES_BATCH);
    if (window()?.visible === false) {
      if (!hermesEvents.length && this.lastHiddenAt && now - this.lastHiddenAt < IDLE_CHECK_MS) return;
      this.lastHiddenAt = now;
    } else {
      this.lastHiddenAt = 0;
    }
    const terms = this.termsNow();
    // Skip spawning python3 + ioreg every 6s when zero Claude/Codex agents exist (run at most every 30s for away-report).
    if (!Object.keys(terms).length) {
      if (!hermesEvents.length && this.lastEmptyAt && now - this.lastEmptyAt < IDLE_CHECK_MS) return;
      this.lastEmptyAt = now;
    } else {
      this.lastEmptyAt = 0;
    }
    this.running = true;
    this.hermesEvents = this.hermesEvents.slice(hermesEvents.length);
    const input = JSON.stringify({ terms, hermesEvents, hermesTerms: this.hermesTerms(hermesEvents) });
    cx.spawn(async (cx) => {
      try {
        const r = await runHelper("chronicle.py", [input], 60000);
        if (r.code !== 0) throw new Error("Chronicle helper failed");
        const d = JSON.parse(r.stdout || "null");
        if (!d) throw new Error("Chronicle helper returned no data");
        if (this.alive) this.take(d);
      } catch {
        this.hermesEvents = [...hermesEvents, ...this.hermesEvents].slice(-192);
      }
      this.running = false;
    });
  }

  take(d) {
    const questLogEnabled = d.questLogEnabled === true;
    const questLogCutoff = Number.isFinite(d.questLogCutoff) ? d.questLogCutoff : null;
    const questLogDisabledAt = Number.isFinite(d.questLogDisabledAt) ? d.questLogDisabledAt : null;
    const questLogChanged = shared("usagi.questLogEnabled") !== questLogEnabled
      || shared("usagi.questLogCutoff") !== questLogCutoff
      || shared("usagi.questLogDisabledAt") !== questLogDisabledAt;
    if (questLogChanged) {
      setShared("usagi.questLogEnabled", questLogEnabled);
      setShared("usagi.questLogCutoff", questLogCutoff);
      setShared("usagi.questLogDisabledAt", questLogDisabledAt);
    }
    if (d.events?.length || d.followChanged || questLogChanged) setShared("usagi.logRevision", Date.now());
    const terminals = {};
    for (const [t, s] of Object.entries(d.terminals ?? {})) {
      terminals[t] = s.context ? { ...s, context: { ...s.context, used: Math.round(s.context.used / 1000) * 1000 } } : s;
    }
    const key = JSON.stringify(terminals);
    if (key !== this.lastDeeds) {
      this.lastDeeds = key;
      setShared("usagi.deeds", { at: d.at, terminals });
    }
    const loot = JSON.stringify(d.loot ?? []);
    if (loot !== this.lastLoot) {
      this.lastLoot = loot;
      setShared("usagi.loot", d.loot ?? []);
    }
    if (d.report?.events?.length) {
      openOverlay({ mod: "usagi-chronicle", kind: "window", key: "since-you-left", width: 620, height: 460, props: { report: d.report } });
    }
  }

  loadLog(cx) {
    cx.spawn(async (cx) => {
      const text = await readTextFile(JOURNAL()).catch(() => "");
      if (!this.alive) return;
      this.events = readLogEvents(text, shared("usagi.questLogCutoff"), shared("usagi.questLogDisabledAt"));
      cx.notify();
    });
  }

  go(e) {
    if (e.kind === "loot" && e.path) return openFile(e.path);
    if (!e.t) return;
    if (agents().some((a) => a.address === e.t)) run("agent.focus", { terminal: e.t });
    else {
      const pane = panes().find((q) => q.terminal === e.t);
      if (pane) run("pane.focus", { pane: pane.pane });
    }
  }

  color(t, name) {
    return name?.startsWith("#") ? name : t[name] ?? t.muted;
  }

  row(t, e, i, withDay, zh = false) {
    const lang = zh ? "zh-CN" : "en";
    const k = KINDS[e.kind] ?? { label: e.kind?.toUpperCase() ?? "?", labelZh: e.kind?.toUpperCase() ?? "?", color: "muted" };
    const c = this.color(t, e.kind === "tests" && !e.ok ? "blocked" : k.color);
    const label = e.kind === "tests"
      ? (e.ok ? (zh ? "通过" : "CLEAR") : (zh ? "失败" : "WOUNDED"))
      : (zh ? (k.labelZh ?? k.label) : k.label);
    const ch = resolveChar(e.ch);
    const chDisp = ch ? charName(ch, lang) : (e.ch ?? "—");
    const live = e.t && (agents().some((a) => a.address === e.t) || panes().some((q) => q.terminal === e.t));
    const followed = e.scope === "conversation";
    const where = followed ? `${zh ? "会话" : "Conversation"} #${String(e.conversation ?? "").slice(0, 6)}`
      : [e.space, e.tab].filter(Boolean).join(" · ") || (e.source === "hermes" ? e.t : "");
    const textDisp = eventText(e, zh);
    const prompt = followedPrompt(e, zh);
    const actionTip = followed ? "" : live
      ? (e.kind === "loot" ? (zh ? "点击：打开文件" : "Click: open the file") : (zh ? "点击：跳转到该伙伴窗口" : "Click: go to this member"))
      : e.kind === "loot" ? (zh ? "点击：打开文件" : "Click: open the file") : (zh ? "该终端窗口已关闭" : "Its terminal is closed");
    return h_flex().id(`ev-${i}`).w_full().flex_none().h(prompt ? 42 : 26).px(8).gap(7).items_center()
      .when(withDay, (el) => el.border_t(1).border_color(alpha(t.border, "30")))
      .hover((s) => s.bg(t.hover))
      .when(Boolean(live || (e.kind === "loot" && e.path)), (el) => el.cursor_pointer().on_click(() => this.go(e)))
      .tooltip([textDisp, e.source === "hermes" && e.kind !== "start" && e.prompt ? `${zh ? "提示：" : "Prompt: "}${e.prompt}` : null,
        where, e.source === "hermes" ? ["Hermes", e.t !== where ? e.t : null].filter(Boolean).join(" · ") : null,
        e.path, actionTip].filter(Boolean).join("\n"))
      .child(div().flex_none().w(34).font_family(uiFont("Galmuri9", "0")).text_size(10).line_height(1.15).text_color(t.dim).child(clock(e.at)))
      .child(ch ? image(facePath(ch)).size(18).flex_none() : div().size(18).flex_none())
      .child(div().flex_none().w(68).truncate().font_family(uiFont("Galmuri9", chDisp)).text_size(10).line_height(1.15).text_color(ch?.color ?? t.muted).child(chDisp))
      .child(div().flex_none().px(3).border(1).border_color(c).font_family(uiFont("Galmuri9", label)).text_size(10).line_height(1.15).text_color(c).child(label))
      .child(v_flex().flex_1().min_w(0)
        .when(Boolean(prompt), (el) => el.child(div().truncate().font_family(uiFont("Galmuri9", prompt))
          .text_size(10).line_height(1.15).text_color(t.dim).child(prompt)))
        .child(div().truncate().font_family(uiFont("Galmuri11", textDisp)).text_size(12).line_height(1.15).text_color(t.foreground).child(textDisp)))
      .child(div().flex_none().max_w(150).truncate().font_family(uiFont("Galmuri9", where)).text_size(10).line_height(1.15).text_color(t.dim).child(where));
  }

  list(t, events, zh = false) {
    let day = null;
    const rows = [];
    events.forEach((e, i) => {
      const d = dayOf(e.at, zh);
      if (d !== day) {
        rows.push(div().id(`day-${i}`).flex_none().px(8).pt(i ? 8 : 2).pb(2).font_family(uiFont("Galmuri9", d)).text_size(10).line_height(1.15).text_color(t.accent).child(d));
        day = d;
      }
      rows.push(this.row(t, e, i, false, zh));
    });
    return rows;
  }

  chip(t, id, label, on, click) {
    return div().id(id).flex_none().px(6).h(18).flex().items_center().border(1)
      .border_color(on ? t.accent : alpha(t.border, "80")).when(on, (el) => el.bg(alpha(t.accent, "18")))
      .font_family(uiFont("Galmuri9", label)).text_size(10).line_height(1.15).text_color(on ? t.accent : t.muted)
      .cursor_pointer().hover((s) => s.border_color(t.accent))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { click(cx); cx.notify(); })
      .child(label);
  }

  button(t, id, label, click, mouseDown = null) {
    return div().id(id).flex_none().px(8).h(22).flex().items_center().border(1).border_color(alpha(t.border, "a0"))
      .font_family(uiFont("Galmuri11", label)).text_size(12).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover).border_color(t.accent))
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); mouseDown?.(); })
      .on_click(() => click()).child(label);
  }

  frame(t, title, sub, body, foot) {
    return v_flex().id("chronicle-window").when(Boolean(this.handle), (el) => el.track_focus(this.handle))
      .size_full().bg(alpha(t.popover, "")).text_color(t.foreground)
      .on_mouse_down("left", () => this.handle?.focus())
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); closeOverlay(props().overlay); } })
      .child(h_flex().flex_none().h(34).px(10).gap(8).items_center().border_b(2).border_color(alpha(t.border, "60"))
        .bg(alpha(t.chrome, ""))
        .child(svg(ICON("quill")).size(14).text_color("#ffc25c"))
        .child(div().flex_none().font_family(uiFont("Galmuri14", title)).text_color(t.accent).child(title))
        .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", sub)).text_size(10).line_height(1.15).text_color(t.muted).child(sub))
        .child(div().id("cw-close").flex_none().p(3).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.accent))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => closeOverlay(props().overlay))
          .child(svg(ICON("close")).size(13))))
      .child(body)
      .when(Boolean(foot), (el) => el.child(foot));
  }

  report(t) {
    const zh = isZh();
    const r = props().report;
    const ev = [...(r.events ?? [])].reverse();
    const count = (f) => ev.filter(f).length;
    const quests = count((e) => e.kind === "done");
    const asks = count((e) => e.kind === "question");
    const settled = shared("usagi.settledHelp");
    const helpNow = agents().filter((a) => effectiveAgentStatus(a.address, a.status, a.seq, settled) === "blocked");
    const trouble = count((e) => e.kind !== "help" && FILTERS.find((f) => f.id === "trouble").has(e));
    const loot = count((e) => e.kind === "loot");
    const parts = zh
      ? [
        quests && `完成 ${quests} 项任务`,
        asks && `${asks} 次向你提问`,
        helpNow.length && `${helpNow.length} 个仍需处理`,
        trouble && `${trouble} 次受击报错`,
        loot && `掉落 ${loot} 份战利品`,
      ].filter(Boolean)
      : [
        quests && `${quests} quest${quests > 1 ? "s" : ""} complete`,
        asks && `${asks} asked you something`,
        helpNow.length && `${helpNow.length} still need${helpNow.length > 1 ? "" : "s"} you`,
        trouble && `${trouble} took hits`,
        loot && `${loot} loot`,
      ].filter(Boolean);
    const summaryText = parts.length
      ? (zh ? `你离开期间：${parts.join(" · ")}` : `While you were away: ${parts.join(" · ")}`)
      : (zh ? "你离开期间，吉伊卡哇小队一直在认真探索。" : "While you were away, the Chiikawa squad kept exploring.");
    const clickHint = zh ? "点击任意一行即可跳转到对应窗口" : "Click a line to go there";
    const body = v_flex().flex_1().min_h(0)
      .child(div().flex_none().px(12).py(8).font_family(uiFont("Galmuri11", summaryText)).text_size(13).text_color(t.foreground).child(summaryText))
      .child(v_flex().id("report-list").flex_1().min_h(0).overflow_y_scrollbar().pb(6).children(this.list(t, ev, zh)));
    const foot = h_flex().flex_none().h(38).px(10).gap(8).items_center().border_t(2).border_color(alpha(t.border, "60"))
      .child(div().flex_1().font_family(uiFont("Galmuri9", clickHint)).text_size(10).line_height(1.15).text_color(t.dim).child(clickHint))
      .when(helpNow.length > 0, (el) => el.child(this.button(
        t,
        "cw-help",
        zh ? `回复求助! (${helpNow.length})` : `Answer HELP! (${helpNow.length})`,
        () => {
          if (!checking()) setShared("usagi.helpOpen", mergeHelpOpenState(shared("usagi.helpOpen"), { open: true, terminal: null, at: Date.now() }));
          closeOverlay(props().overlay);
          const vp = globalThis.window?.viewport_size?.();
          const z = Number(settings()?.zoom) || 1;
          const vw = vp?.width ? vp.width / z : 1440;
          const vh = vp?.height ? vp.height / z : 900;
          const width = Math.max(660, Math.min(860, Math.round(vw * 0.86)));
          const height = Math.max(520, Math.min(680, Math.round(vh * 0.86)));
          openOverlay({ mod: "usagi-help", kind: "dialog", width, height, frame: "none", props: {} });
        },
        () => {
          if (!checking()) setShared("usagi.helpOpen", mergeHelpOpenState(shared("usagi.helpOpen"), { armUntil: Date.now() + 800, terminal: null }));
        },
      )))
      .child(this.button(t, "cw-log", zh ? "冒险日志" : "Usagi log", () => {
        closeOverlay(props().overlay);
        openOverlay({ mod: "usagi-chronicle", kind: "window", key: "usagi-log", width: 700, height: 560, props: {} });
      }))
      .child(this.button(t, "cw-ok", zh ? "知道了" : "Got it", () => closeOverlay(props().overlay)));
    return this.frame(
      t,
      zh ? "离开期间动态" : "SINCE YOU LEFT",
      `${clock(r.since)} – ${clock(r.until)} · ${zh ? `离开 ${span(r.until - r.since, true)}` : `away ${span(r.until - r.since, false)}`}`,
      body,
      foot,
    );
  }

  log(t) {
    const zh = isZh();
    const shown = spaces().find((s) => s.active)?.name ?? null;
    const f = FILTERS.find((x) => x.id === this.filter) ?? FILTERS[0];
    const all = this.events ?? [];
    const ev = visibleLogEvents(all, f, this.here, shown);
    const hereLabel = shown ? (zh ? `仅看 ${shown}` : `Only ${shown}`) : (zh ? "仅看当前空间" : "Only this space");
    const emptyText = all.length
      ? (zh ? "此分类下暂无记录。" : "Nothing of this kind yet.")
      : (zh
        ? `${protagonistOf(shared("usagi.prefs")?.protagonist).cry} 当小队开始行动后，冒险日志会自动记录在此。`
        : `${protagonistOf(shared("usagi.prefs")?.protagonist).cry} The adventure log starts filling as your squad works.`);
    const bar = h_flex().flex_none().h(30).px(10).gap(5).items_center().border_b(1).border_color(alpha(t.border, "40"))
      .children(FILTERS.map((x) => this.chip(t, `f-${x.id}`, zh ? x.labelZh : x.label, this.filter === x.id, () => { this.filter = x.id; })))
      .child(div().flex_1())
      .child(this.chip(t, "f-here", hereLabel, this.here, () => { this.here = !this.here; }))
      .child(this.chip(t, "f-reload", zh ? "刷新" : "Reload", false, (cx) => { this.events = null; this.loadLog(cx); }));
    const body = v_flex().flex_1().min_h(0).child(bar)
      .child(v_flex().id("log-list").flex_1().min_h(0).overflow_y_scrollbar().pb(6)
        .children(ev.length ? this.list(t, ev, zh)
          : [div().p(16).font_family(uiFont("Galmuri11", emptyText)).text_size(12).text_color(t.dim).child(emptyText)]));
    return this.frame(
      t,
      zh ? "乌萨奇冒险日志" : "USAGI ADVENTURE LOG",
      zh ? `共 ${all.length} 条记录 · 全部空间` : `${all.length} events · every space`,
      body,
      null,
    );
  }

  render(cx) {
    const t = theme();
    if (!props()?.overlay) {
      // Kick off promptly when the first Hermes terminal appears.
      if (!checking() && !this.hermesReaders && Date.now() - (this.lastHermesLaunch ?? 0) >= 10000) this.collectHermes(cx);
      return div();
    }
    if (props().report) return this.report(t);
    return this.log(t);
  }
}
