// Claude and Codex sessions started in Herdr tabs, with every account: claude, claude2, claude3,
// codex and codex2..codex5, and the copies made from them. list.py finds them under the tabs'
// processes every 30 seconds and remembers them, so a session stays listed after its tab is
// closed. Sessions the desktop apps made (and copies of them), and sessions made in another
// terminal, go to the Claude and Codex panels. A click goes to the session's tab, or resumes it in
// a new tab with the account that made it; a right click offers the other accounts, a copy,
// hiding and deleting. A session in a pane added to a tab is folded into the tab's main session:
// opening that brings the panes back beside it (see openWithPanes).
// This panel also runs spaces.py every minute and shares its answer with the other panels.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, terminals, agents, panes, spaces, run, theme, notify, appHome, home, layout, openOverlay, shared, setShared, nextCommand, props, window } from "herdr";

const platform = () => window()?.platform ?? (/^[A-Za-z]:[\\/]/.test(home()) ? "windows" : home().startsWith("/Users/") ? "macos" : "linux");
const PY = () => (platform() === "windows" ? "python" : "python3");
const iconMod = () => props()?.icons ?? (shared("layout") === "usagi-pixel" ? "usagi-chrome" : "pixel-chrome");
const agentIconMod = () => props()?.icons ?? "usagi-chrome";
const NORMAL_FONT = () => (platform() === "windows" ? "Segoe UI" : platform() === "macos" ? ".SystemUIFont" : "sans-serif");
const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;
const useNormalFont = () => shared("layout") === "usagi-pixel" && Boolean(shared("usagi.prefs")?.normalFont);
const isUsagiZh = () => shared("layout") === "usagi-pixel" && shared("usagi.prefs")?.lang === "zh-CN";
const GROUP_ZH = { Today: "今天", Yesterday: "昨天", "Last 7 days": "近 7 天", "Last 30 days": "近 30 天", Older: "更早", "Not sorted": "未分类", Hidden: "已隐藏" };
const groupDisp = (label, zh) => (zh ? (GROUP_ZH[label] ?? label) : label);

const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;

// The session-search window (Ctrl+Shift+S) hands its pick here, to open as if clicked in this list.
const REQUEST = "sessions.request.herdr";

// Spaces. spaces.py sorts every session into one of the spaces in spaces.json (none: no
// sorting, every session listed); this panel shares the answer as "sessions.spaces" ({spaces: [{name, folder, about}],
// map: {"claude:<id>" | "codex:<id>": name}}), and a pick in the right-click menu
// ("sessions.space.assign", {key: name}) wins. While one of those spaces is shown, the list keeps
// its sessions and any open in its tabs; unsorted ones fold under "Not sorted". A session opens
// in its space. The same few lines are in the Claude, Codex and menu mods.
const SPACES = "sessions.spaces";
const ASSIGN = "sessions.space.assign";
const NOT_SORTED = "Not sorted";
const sortedSpaces = () => shared(SPACES)?.spaces ?? [];
const spaceOf = (key) => (shared(ASSIGN) ?? {})[key] ?? shared(SPACES)?.map?.[key] ?? null;

// One read of the shared lists for a whole draw.
function spaceLookup() {
  const picks = shared(ASSIGN) ?? {};
  const map = shared(SPACES)?.map ?? {};
  return (key) => picks[key] ?? map[key] ?? null;
}
// Worked out once per session per draw: asking again in every filter of a draw runs past the
// time Herdr gives one with a few hundred sessions ("This view could not be re-rendered").
const once = (f) => {
  const seen = new Map();
  return (s) => {
    if (!seen.has(s)) seen.set(s, f(s));
    return seen.get(s);
  };
};
function shownSpace() {
  const shown = spaces().find((p) => p.active);
  return shown && sortedSpaces().some((s) => s.name === shown.name) ? shown : null;
}
// The space spaces.json names "all" (it sorts nothing), when it is the shown one: the list then has
// every space's sessions in one, each row naming its space, the unsorted ones folded at the bottom.
function everySpace() {
  const name = shared(SPACES)?.all;
  return name ? spaces().find((p) => p.active && p.name === name) ?? null : null;
}
// In the session's space when it has one (made if it was closed), else in the shown one.
function openTab(tab, key) {
  const name = key ? spaceOf(key) : null;
  const sp = name && spaces().find((p) => p.name === name);
  if (sp) return run("tab.new", { ...tab, space: sp.id });
  if (name && sortedSpaces().some((s) => s.name === name)) return run("space.new", { name, folder: tab.folder, tab: tab.name, argv: tab.argv });
  return run("tab.new", tab);
}
// Opens a tab (`open`), then `extra` panes beside its first one: the first on the right, the rest
// under that one, each in its own folder; then focuses pane `focusAt` (0: the first). Herdr runs a
// command when the mod yields, so each step waits for the pane it made (up to 5 s).
async function openWithPanes(cx, open, extra, focusAt = 0) {
  try {
    const known = new Set(panes().map((p) => p.pane));
    const made = async () => {
      for (let i = 0; i < 100; i++) {
        const p = panes().find((x) => !known.has(x.pane) && x.terminal);
        if (p) {
          known.add(p.pane);
          return p;
        }
        await cx.sleep(50);
      }
      return null;
    };
    open();
    const opened = [await made()];
    if (!opened[0]) return;
    for (const [i, x] of extra.entries()) {
      run("pane.focus", { pane: opened.at(-1).pane });
      run("terminal.open", { argv: x.argv, folder: x.folder, place: i === 0 ? "right" : "down" });
      const p = await made();
      if (!p) break;
      opened.push(p);
    }
    run("pane.focus", { pane: (opened[focusAt] ?? opened[0]).pane });
  } catch (e) {
    const zh = isUsagiZh();
    notify({ title: zh ? "无法打开关联分屏" : "Couldn't open its panes", body: String(e?.message ?? e), level: "warning" });
  }
}

function spaceGroup(key, zh = isUsagiZh()) {
  const mine = (shared(ASSIGN) ?? {})[key];
  const auto = shared(SPACES)?.map?.[key] ?? null;
  const now = mine ?? auto;
  const items = sortedSpaces().map((s) => ({
    label: s.name,
    note: s.name === now
      ? (mine ? (zh ? "当前所在 · 手动指定" : "Here now · your pick") : (zh ? "当前所在 · 按内容自动归类" : "Here now · sorted by its words"))
      : s.about,
    action: s.name === now ? null : { assign: { key, space: s.name } },
  }));
  if (mine) items.push({ label: zh ? "恢复按内容自动归类" : "Sort by its words", note: auto ? (zh ? `将归入「${auto}」` : `That gives ${auto}`) : (zh ? "将归为未分类" : "That leaves it unsorted"), action: { assign: { key, space: null } } });
  return { label: zh ? "归属空间" : "Space", items };
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, as the agents list reads it.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

const DAY = 86400000;
function group(ms, now) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const start = today.getTime();
  if (ms >= start) return "Today";
  if (ms >= start - DAY) return "Yesterday";
  if (ms >= start - 6 * DAY) return "Last 7 days";
  if (ms >= start - 29 * DAY) return "Last 30 days";
  return "Older";
}

function ago(ms, zh = false) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return zh ? "刚刚" : "now";
  if (m < 60) return zh ? `${m}分` : `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? (zh ? `${h}时` : `${h}h`) : (zh ? `${Math.floor(h / 24)}天` : `${Math.floor(h / 24)}d`);
}

// The filter under the header: both kinds, or one. The pick is kept in localStorage.
const KINDS = [
  { id: "all", label: "All", labelZh: "全部", tip: "Claude and Codex sessions", tipZh: "Claude 与 Codex 会话", keep: () => true },
  { id: "claude", label: "Claude", labelZh: "Claude", tip: "claude · claude2 · claude3", tipZh: "claude · claude2 · claude3", keep: (s) => s.kind === "claude" },
  { id: "codex", label: "Codex", labelZh: "Codex", tip: "codex · codex2 – codex5", tipZh: "codex · codex2 – codex5", keep: (s) => s.kind === "codex" },
];
function savedFilter() {
  try {
    const id = localStorage.getItem("filter");
    return KINDS.some((f) => f.id === id) ? id : "all";
  } catch {
    return "all";
  }
}

// Sessions hidden from the list (keys, kept in shared state; the menu adds and removes them).
const HIDDEN = "sessions.hidden.herdr";
const HIDDEN_GROUP = "Hidden";
const ICON = { claude: "icons/claude.svg", codex: "icons/codex.svg" };
const pixelIcons = (m) => ({ claude: `mods/${m}/icons/agents/claude.svg`, codex: `mods/${m}/icons/agents/codex.svg` });
// For the tab strip over the session panels (pixel-session-tabs): the terminals of this list's
// sessions open in a Herdr tab, and how many sessions it lists (hidden ones left out).
const OPEN = "sessions.open.herdr";
// Sessions deleted from a right-click menu ("claude:<id>" | "codex:<id>"), left out until the list
// catches up. The same few lines are in the Claude and Codex panels.
const DELETED = "sessions.deleted";
const deletedKeys = () => new Set(shared(DELETED) ?? []);
// "Delete…": asks first; session-menu's forget.py removes it (Claude: to the Recycle Bin; Codex:
// its own delete, for good). Not while it's open somewhere.
function deleteItem(kind, id, title, home, openWhere, zh = isUsagiZh()) {
  if (openWhere) return { label: zh ? "删除…" : "Delete…", note: zh ? `当前已在${openWhere}中打开：请先关闭` : `Open ${openWhere}: close it first`, action: null };
  const claude = kind === "claude";
  const bin = platform() === "macos" ? "废纸篓" : "回收站";
  return {
    label: zh ? "删除…" : "Delete…",
    note: claude ? (zh ? `会话记录将移入${bin}` : "Its conversation goes to the Recycle Bin") : (zh ? "Codex 将永久删除该记录" : "Codex deletes it for good"),
    action: {
      confirm: {
        heading: claude ? (zh ? "删除这条 Claude 会话？" : "Delete this Claude session?") : (zh ? "删除这条 Codex 任务？" : "Delete this Codex task?"),
        body: zh
          ? `「${title || "（无标题）"}」将从所有列表移除，且${claude ? `对话记录会移入${bin}` : "Codex 会永久删除其历史记录"}。`
          : `‘${title || "(untitled)"}’ leaves every list, and ${claude ? "its conversation goes to the Recycle Bin" : "Codex deletes its history for good"}.`,
        hint: claude
          ? (zh ? "工作目录会保留。Claude 桌面端可能在重启前仍显示该记录。" : "Its working folder stays. The Claude desktop app may list it until it restarts.")
          : (zh ? "工作目录会保留。它派生的子 Agent 任务也会一并移除。" : "Its working folder stays. Sub-agent tasks it started go too."),
        actions: [{ label: zh ? "取消" : "Cancel", action: null }, { label: zh ? "删除" : "Delete", primary: true, danger: true, action: { forget: { kind, id, home, title } } }],
      },
    },
  };
}

// Any Claude account resumes a transcript by its path and writes on there. The main account is
// the Claude desktop app's login, so it resumes with Remote Control and shows in the app's list
// under its title (claude2/claude3 are other logins and can't).
function claudeArgv(s, account, fork) {
  const argv = [account.cmd, "--resume", s.path];
  if (fork) argv.push("--fork-session");
  if (s.perm === "bypassPermissions") argv.push("--dangerously-skip-permissions");
  else if (s.perm && s.perm !== "default") argv.push("--permission-mode", s.perm);
  if (account.main) argv.push("--remote-control", fork ? `${s.title || "Herdr session"} (copy)` : s.title || "Herdr session");
  return argv;
}

// Another Codex account keeps its own login but reads the thread from its owner's databases
// (sqlite_home), with a model its plan offers. Under Herdr, Codex runs without the shared daemon;
// codex2..codex5 pass --no-daemon themselves.
function codexArgv(s, account, verb) {
  const argv = [account.cmd];
  if (account.main) argv.push("--no-daemon");
  argv.push(verb, s.id);
  if (account.name !== s.account && s.home) {
    argv.push("-c", `sqlite_home=${s.home.replace(/\\/g, "/")}`);
    const plan = (shared("sessions.codex")?.accounts ?? []).find((a) => a.name === account.name);
    if (plan?.models?.length && !plan.models.includes(s.model) && plan.best) argv.push("-m", plan.best);
  }
  if (s.sandbox === "disabled") argv.push("-s", "danger-full-access");
  if (s.approval === "never" || s.approval === "on-request") argv.push("-a", s.approval);
  return argv;
}

// Idle: a ring; working: the spinner; blocked and done: a dot in their color; not open: room only.
function dot(t, status, pixel = false) {
  if (status === "working") return svg("mods/workspace-chrome/spinner.svg").size(pixel ? 10 : 12).mx(1).flex_none().text_color(t.working).spin(900);
  if (status === "idle") return div().size(pixel ? 6 : 7).mx(pixel ? 2 : 3).flex_none().rounded(pixel ? 0 : 4).border(1.5).border_color(t.idle ?? t.dim);
  return div().size(pixel ? 6 : 7).mx(pixel ? 2 : 3).flex_none().rounded(pixel ? 0 : 4).when(Boolean(t[status]), (el) => el.bg(t[status]));
}

export default class HerdrSessions extends View {
  init(_props, cx) {
    this.sessions = null;
    this.accounts = { claude: [], codex: [] };
    this.error = null;
    this.busy = false;
    this.spin = true;
    this.folded = new Set(JSON.parse(localStorage.getItem("folded") ?? "[]"));
    this.filter = savedFilter();
    this.scope = localStorage.getItem("scope") ?? "space";
    this.width = null;
    this.sorting = false;
    this.refresh(cx);
    cx.timer.every(30000, (cx) => this.refresh(cx));
    this.sortSpaces(cx);
    cx.timer.every(60000, (cx) => this.sortSpaces(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        const req = shared(REQUEST);
        // A pick waits for the list (the tab strip hands it on again).
        if (!String(command).endsWith("request") || !req || !this.sessions) continue;
        setShared(REQUEST, null);
        // A pick from the search, or a right-click menu item ({account, alone}).
        const s = (this.sessions ?? []).find((x) => x.key === req.id);
        if (s) req.what === "menu" ? this.menu(s) : this.open(s, cx, req);
        cx.notify();
      }
    });
  }

  refresh(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec(PY(), ["-X", "utf8", `${appHome()}/mods/herdr-sessions/list.py`], { timeout: 25000 });
        if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").at(-1) || `list.py exited with ${r.code}`);
        const data = JSON.parse(r.stdout);
        this.sessions = data.sessions;
        this.accounts = data.accounts ?? this.accounts;
        this.error = null;
        const all = terminals();
        this.shareOpen((s) => this.liveTerminal(s, all));
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.busy = false;
      this.spin = false;
      cx.notify();
    });
  }

  // Sorts every panel's sessions into spaces (the first run reads all transcripts, ~20 s; later
  // ones only what was added) and shares the answer when it changed. A failure keeps the last one.
  sortSpaces(cx) {
    if (this.sorting) return;
    this.sorting = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec(PY(), ["-X", "utf8", `${appHome()}/mods/herdr-sessions/spaces.py`], { timeout: 180000 });
        if (r.code === 0) {
          const data = JSON.parse(r.stdout);
          const next = { spaces: data.spaces, map: data.map, ...(data.all ? { all: data.all } : {}) };
          if (JSON.stringify(shared(SPACES)) !== JSON.stringify(next)) setShared(SPACES, next);
        }
      } catch {}
      this.sorting = false;
      cx.notify();
    });
  }

  // Shares OPEN when it changed; `term` gives a session's live terminal.
  shareOpen(term) {
    if (!this.sessions) return;
    const hiddenKeys = new Set(shared(HIDDEN) ?? []);
    const gone = deletedKeys();
    const kept = this.sessions.filter((s) => !hiddenKeys.has(s.key) && !gone.has(s.key));
    const next = { terminals: [...new Set(kept.map((s) => term(s)?.address).filter(Boolean))].sort(), listed: kept.length };
    if (JSON.stringify(shared(OPEN)) !== JSON.stringify(next)) setShared(OPEN, next);
  }

  fold(label) {
    this.folded.has(label) ? this.folded.delete(label) : this.folded.add(label);
    localStorage.setItem("folded", JSON.stringify([...this.folded]));
  }

  setFilter(id) {
    this.filter = id;
    try {
      localStorage.setItem("filter", id);
    } catch {}
  }

  setScope(id) {
    this.scope = id;
    try {
      localStorage.setItem("scope", id);
    } catch {}
  }

  // The live terminal still running this session, if any.
  liveTerminal(s, all) {
    return s.current ? all.find((k) => k.address === s.terminal && k.state === "live") : null;
  }

  owner(s) {
    return (this.accounts[s.kind] ?? []).find((a) => a.name === s.account) ?? { name: s.account, cmd: s.account, main: false };
  }

  // What opening the session with an account does: go to its tab, or resume it in a new one with
  // the panes that were open beside it (`panes`; none for a copy or `alone`).
  action(s, account, fork = false, alone = false) {
    const zh = isUsagiZh();
    if (!fork && this.liveTerminal(s, terminals())) {
      const p = panes().find((p) => p.terminal === s.terminal);
      return p ? { focus: p.pane } : { focusTerminal: s.terminal };
    }
    if (s.kind === "claude" && !s.path) return { problem: zh ? "本机未找到该会话的记录文件 (.jsonl)。" : "This PC has no transcript (.jsonl) for it." };
    if (!s.folder) return { problem: zh ? `工作目录不存在：${s.cwd ?? ""}` : `Working folder is missing: ${s.cwd ?? ""}` };
    const title = s.title || (zh ? "（无标题）" : "(untitled)");
    const name = fork ? `${title} ${zh ? "(副本)" : "(copy)"}` : account.name === s.account ? title : `${title} · ${account.name}`;
    const argv = s.kind === "claude" ? claudeArgv(s, account, fork) : codexArgv(s, account, fork ? "fork" : "resume");
    const extra = fork || alone ? [] : this.panesOf(s).map((x) => ({ key: x.key, ...this.action(x, this.owner(x), false, true).tab })).filter((x) => x.argv);
    return { tab: { name, folder: s.cwd, argv }, key: s.key, ...(extra.length ? { panes: extra } : {}) };
  }

  // The panes that come back with main session `s` (list.py's with_panes): not deleted, hidden or
  // open somewhere now.
  panesOf(s, all = terminals()) {
    const skip = new Set([...deletedKeys(), ...(shared(HIDDEN) ?? [])]);
    const byKey = new Map((this.sessions ?? []).map((x) => [x.key, x]));
    return (s.with_panes ?? []).map((k) => byKey.get(k)).filter((x) => x && !skip.has(x.key) && !this.liveTerminal(x, all));
  }

  // The main session a pane session was added beside, when this list has it.
  mainOf(s) {
    if (!s.pane || !s.beside || s.beside === s.key || deletedKeys().has(s.beside)) return null;
    const m = (this.sessions ?? []).find((x) => x.key === s.beside);
    return m && !m.pane ? m : null;
  }

  // A tab with panes opens step by step, so it needs `cx` (any context that can sleep).
  perform(action, cx, focusAt = 0) {
    const zh = isUsagiZh();
    if (action.problem) return notify({ title: zh ? "无法打开此会话" : "Can't open this session", body: action.problem, level: "warning" });
    if (action.focus) return run("pane.focus", { pane: action.focus });
    if (action.focusTerminal) return run("pane.focus", { terminal: action.focusTerminal });
    if (action.tab && action.panes?.length && cx) return openWithPanes(cx, () => openTab(action.tab, action.key), action.panes, focusAt);
    if (action.tab) return openTab(action.tab, action.key);
  }

  // `account`: another account's name (the menu); `alone`: without its panes. A pane session
  // comes back with its main session, or beside it when that is open.
  open(s, cx, { account, alone } = {}) {
    const main = alone ? null : this.mainOf(s);
    if (main && !this.liveTerminal(s, terminals())) {
      const mainOpen = this.liveTerminal(main, terminals());
      if (mainOpen) {
        const mine = this.action(s, this.owner(s), false, true);
        const mp = panes().find((p) => p.terminal === main.terminal);
        if (!mine.tab || !mp || !cx) return this.perform(mine, cx);
        return openWithPanes(cx, () => {
          run("pane.focus", { pane: mp.pane });
          run("terminal.open", { argv: mine.tab.argv, folder: mine.tab.folder, place: "right" });
        }, []);
      }
      const whole = this.action(main, this.owner(main));
      if (!whole.tab) return this.perform(whole, cx);
      const extra = [...(whole.panes ?? [])];
      if (!extra.some((x) => x.key === s.key)) {
        const mine = this.action(s, this.owner(s), false, true).tab;
        if (mine) extra.push({ key: s.key, ...mine });
      }
      return this.perform({ ...whole, panes: extra }, cx, extra.findIndex((x) => x.key === s.key) + 1);
    }
    const chosen = account ? (this.accounts[s.kind] ?? []).find((a) => a.name === account) : null;
    return this.perform(this.action(s, chosen ?? this.owner(s), false, alone), cx);
  }

  menu(s) {
    const zh = isUsagiZh();
    const usable = (action) => (action.problem || action.focusTerminal ? null : action);
    // Opening with panes takes steps the menu can't wait for, so it hands those back here.
    const back = (req) => ({ request: { panel: "herdr", id: s.key, ...req } });
    const mails = new Map((shared(`sessions.${s.kind}`)?.accounts ?? []).map((a) => [a.name, a.email || ""]));
    const kind = s.kind === "claude" ? "Claude" : "Codex";
    const untitled = zh ? "（无标题）" : "(untitled)";
    const groups = [{
      label: zh ? `使用 ${kind} 账号继续` : `Continue with a ${kind} account`,
      items: (this.accounts[s.kind] ?? []).map((a) => {
        const action = usable(this.action(s, a));
        return {
          label: a.name,
          note: [a.name === s.account ? (zh ? "原创建账号" : "made it") : null, mails.get(a.name)].filter(Boolean).join(" · "),
          action: action?.panes ? back({ account: a.name }) : action,
        };
      }),
    }];
    // A main session's panes: it opens with the ones still open beside it at the end; any of them
    // (or an earlier one) can open alone. A pane session can come back with its main one.
    const gone = deletedKeys();
    const withIt = new Set(this.panesOf(s).map((x) => x.key));
    const kids = (this.sessions ?? []).filter((x) => x.pane && x.beside === s.key && x.key !== s.key && !gone.has(x.key) && this.mainOf(x) === s);
    const main = this.mainOf(s);
    if (kids.length && !this.liveTerminal(s, terminals())) {
      groups.push({
        label: zh ? "关联分屏" : "Panes",
        items: [
          ...(withIt.size ? [{ label: zh ? "仅打开主会话（不含分屏）" : "Open without its panes", note: zh ? `忽略旁边这 ${withIt.size} 个分屏` : `Leaves the ${withIt.size === 1 ? "pane" : `${withIt.size} panes`} out`, action: back({ alone: true }) }] : []),
          ...kids.slice(0, 5).map((x) => ({
            label: x.title || untitled,
            note: this.liveTerminal(x, terminals()) ? (zh ? "已打开：直接跳转" : "Open: go to it") : withIt.has(x.key) ? (zh ? "默认一同恢复 · 点此单独打开" : "Comes back with it · alone here") : (zh ? "此前已关闭 · 单独打开" : "Closed earlier · opens alone"),
            action: back({ id: x.key, alone: true }),
          })),
        ],
      });
    } else if (main && !this.liveTerminal(s, terminals())) {
      groups.push({
        label: zh ? "分屏" : "Pane",
        items: [{ label: zh ? "随主会话一起打开" : "Open with its main session", note: main.title || untitled, action: back({}) }],
      });
    }
    groups.push({
      label: zh ? "复制" : "Copy",
      items: [{ label: zh ? "以副本方式打开" : "Open a copy", note: zh ? "从此会话分支出新会话，原会话保持不变" : "A new session from this one; the original stays as it is", action: usable(this.action(s, this.owner(s), true)) }],
    });
    const hidden = (shared(HIDDEN) ?? []).includes(s.key);
    groups.push({
      label: zh ? "列表" : "List",
      items: [hidden
        ? { label: zh ? "恢复显示" : "Show again", note: zh ? "从「已隐藏」移回原列表" : "Back from Hidden to its place", action: { hide: { key: HIDDEN, id: s.key, hidden: false } } }
        : { label: zh ? "从面板隐藏" : "Hide from panel", note: zh ? "折叠到底部的「已隐藏」分组" : "Collects it under 'Hidden' at the bottom", action: { hide: { key: HIDDEN, id: s.key, hidden: true } } },
        deleteItem(s.kind, s.id, s.title, s.home, this.liveTerminal(s, terminals()) ? (zh ? ` Herdr 标签页（${s.where || s.terminal}）` : `in a Herdr tab (${s.where || s.terminal})`) : null, zh)],
    });
    if (sortedSpaces().length) groups.push(spaceGroup(s.key, zh));
    const rows = groups.reduce((n, g) => n + g.items.length, 0);
    openOverlay({ mod: "session-menu", kind: "popup", width: 320, height: 40 + groups.length * 26 + rows * 32, props: { menu: { title: s.title || untitled, groups } } });
  }

  render(cx) {
    const t = theme();
    const pixel = Boolean(props()?.pixel ?? (shared("layout") === "frieren-pixel" || shared("layout") === "usagi-pixel"));
    const zh = isUsagiZh();
    const pixelFont = pixel && !useNormalFont();
    const labelFont = (el, text) => (pixel ? el.when(useNormalFont() || CJK_RE.test(String(text ?? "")), (d) => d.font_family(NORMAL_FONT())).when(pixelFont && !CJK_RE.test(String(text ?? "")), (d) => d.font_family("Galmuri9")) : el);
    const chromeIcons = iconMod();
    const icons = pixel ? pixelIcons(agentIconMod()) : ICON;
    const rail = narrow();
    const now = Date.now();
    const all = terminals();
    const live = new Map(agents().map((a) => [a.address, a]));
    const hiddenKeys = new Set(shared(HIDDEN) ?? []);
    const filter = KINDS.find((f) => f.id === this.filter) ?? KINDS[0];
    // The shown space's sessions, and the ones open in its tabs; unsorted ones fold at the bottom.
    const shownSorted = shownSpace();
    const every = everySpace();
    const here = this.scope === "all" || every ? null : shownSorted;
    const term = once((s) => this.liveTerminal(s, all));
    this.shareOpen(term);
    const gone = deletedKeys();
    const sessions = (this.sessions ?? []).filter((s) => !gone.has(s.key));
    // A pane session goes with its main session: in its space, and folded into its row.
    const allByKey = new Map(sessions.map((s) => [s.key, s]));
    const mainHere = once((s) => {
      const m = s.pane && s.beside && s.beside !== s.key ? allByKey.get(s.beside) : null;
      return m && !m.pane ? m : null;
    });
    const lookup = spaceLookup();
    const spaceIn = (key) => {
      const s = allByKey.get(key);
      return lookup((s && mainHere(s)?.key) ?? key);
    };
    // The all-space has what any space lists: sorted into one, or open in a Herdr tab.
    const inHere = once((s) => (every ? Boolean(spaceIn(s.key) || term(s)) : !here || spaceIn(s.key) === here.name || term(s)?.labels?.["herdr.space"] === here.id));
    const loose = (s) => Boolean(here || every) && !inHere(s) && !spaceIn(s.key);
    const listed = sessions.filter((s) => !hiddenKeys.has(s.key) && inHere(s));
    const list = listed.filter(filter.keep);
    const unsorted = sessions.filter((s) => !hiddenKeys.has(s.key) && loose(s) && filter.keep(s));
    const hidden = sessions.filter((s) => hiddenKeys.has(s.key) && (every || inHere(s)) && filter.keep(s));

    // A session in a pane added to a tab (a split beside the session the tab was opened with) is
    // folded into that main session when both are listed: the main row counts the panes that come
    // back with it, and its right-click menu lists them all. A pane still open while its main
    // session isn't stays in sight, indented under it; one whose main session isn't listed keeps
    // its place. Those rows have the split mark.
    // `rows` (a list) folds the panes whose main session it has.
    const foldsIn = (rows) => {
      const keys = new Set(rows.map((s) => s.key));
      return (s) => {
        const m = mainHere(s);
        return Boolean(m && keys.has(m.key)) && !(term(s) && !term(m));
      };
    };
    const byKey = new Map(list.map((s) => [s.key, s]));
    const under = (s) => {
      const m = mainHere(s);
      return m && byKey.has(m.key) ? m : null;
    };
    const folded = foldsIn(list);
    const kids = new Map();
    for (const s of list) {
      const p = under(s);
      if (p && !folded(s)) kids.set(p.key, [...(kids.get(p.key) ?? []), s]);
    }
    const ordered = list.flatMap((s) => (under(s) ? [] : [s, ...(kids.get(s.key) ?? [])]));
    // The panes a main row brings back (only worked out for rows that have some).
    const coming = once((s) => (s.with_panes?.length && !term(s) ? this.panesOf(s, all) : []));

    const row = (s) => {
      const k = term(s);
      const a = k && live.get(k.address);
      const off = !k && (!s.folder || (s.kind === "claude" && !s.path));
      const nested = Boolean(under(s));
      const extra = coming(s);
      const tip = [
        s.cwd,
        every ? (zh ? `空间：${spaceIn(s.key) ?? "未分类"}` : `Space: ${spaceIn(s.key) ?? "not sorted"}`) : null,
        `${s.kind === "claude" ? "Claude" : "Codex"} · ${s.account}${s.opened_with && s.opened_with !== s.account ? (zh ? `（上次使用 ${s.opened_with} 打开）` : ` (last opened with ${s.opened_with})`) : ""}`,
        s.pane ? (s.beside_title ? (zh ? `附加分屏，位于「${s.beside_title}」旁` : `Added pane, beside «${s.beside_title}»`) : (zh ? "附加分屏（非该标签页主会话）" : "Added pane (not the session its tab was opened with)")) : null,
        extra.length ? `${zh ? `将同时恢复上次并排打开的 ${extra.length} 个分屏：` : `Opens with the ${extra.length === 1 ? "pane" : `${extra.length} panes`} open beside it last time:`}\n${extra.map((x) => `  ◫ ${x.title || (zh ? "（无标题）" : "(untitled)")}`).join("\n")}` : null,
        k ? (zh ? `已在 Herdr 标签页中打开：${s.where || k.address}` : `Open in a Herdr tab: ${s.where || k.address}`) : s.where ? (zh ? `上次位于：${s.where}` : `Was in: ${s.where}`) : null,
        extra.length ? (zh ? "右键：不含分屏打开、切换账号、复制、隐藏或删除" : "Right-click: open without them, another account, a copy, hide or delete") : (zh ? "右键：切换账号、复制、隐藏或删除" : "Right-click: another account, a copy, hide or delete"),
      ].filter(Boolean).join("\n");
      const right = (el) => el.on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.menu(s);
      });
      if (rail) {
        return right(h_flex()
          .id(`hs-${s.key}`)
          .h(26)
          .flex_none()
          .items_center()
          .justify_center()
          .hover((el) => el.bg(t.hover))
          .tooltip(`${s.title}\n${tip}`)
          .on_click((_e, cx) => cx.spawn((cx) => this.open(s, cx)))
          .child(a ? dot(t, a.status, pixel) : image(icons[s.kind]).w(12).h(12).flex_none()));
      }
      return right(h_flex()
        .id(`hs-${s.key}`)
        .px(pixel ? 6 : 8)
        .when(nested, (el) => el.pl(pixel ? 18 : 22))
        .h(pixel ? 23 : 30)
        .flex_none()
        .rounded(pixel ? 0 : 8)
        .items_center()
        .gap(pixel ? 6 : 7)
        .when(Boolean(a?.focused), (el) => el.bg(t.selected))
        .cursor_pointer()
        .hover((el) => el.bg(t.hover))
        .tooltip(tip)
        .on_click((_e, cx) => cx.spawn((cx) => this.open(s, cx)))
        .child(dot(t, a?.status, pixel))
        .when(Boolean(s.pane), (el) => el.child(svg("mods/pane/split-right.svg").size(pixel ? 11 : 12).flex_none().text_color(t.accent)))
        .child(image(icons[s.kind]).w(pixel ? 13 : 12).h(pixel ? 13 : 12).flex_none())
        .child(div().flex_1().min_w(0).truncate().when(pixel && (useNormalFont() || CJK_RE.test(s.title || (zh ? "（无标题）" : ""))), (d) => d.font_family(NORMAL_FONT())).text_color(off ? t.dim : t.foreground).child(s.title || (zh ? "（无标题）" : "(untitled)")))
        // How many panes come back with it.
        .when(extra.length > 0, (el) => el.child(h_flex().flex_none().gap(2).items_center().when(pixelFont, (d) => d.font_family("Galmuri9")).text_size(pixel ? 10 : 10.5).font_medium().text_color(t.accent)
          .child(svg("mods/pane/split-right.svg").size(pixel ? 10 : 11).flex_none())
          .child(div().child(`+${extra.length}`))))
        // In the all-space the chip names the session's space (the account stays in the tooltip).
        .when(!every, (el) => el.child(div().flex_none().px(pixel ? 4 : 5).h(pixel ? 14 : 16).rounded(pixel ? 0 : 4).bg(t.raised).when(pixelFont && !CJK_RE.test(s.account || ""), (d) => d.font_family("Galmuri9")).text_size(10).text_color(t.dim).flex().items_center().child(s.account)))
        .when(Boolean(every && spaceIn(s.key)), (el) => el.child(div().flex_none().max_w(52).truncate().when(pixelFont && !CJK_RE.test(spaceIn(s.key) || ""), (d) => d.font_family("Galmuri9")).text_size(10).text_color(t.muted).child(spaceIn(s.key))))
        .child(labelFont(div().flex_none().text_size(pixel ? 10 : 11).text_color(t.dim), ago(now - (s.last ?? 0), zh)).child(ago(now - (s.last ?? 0), zh))));
    };

    // Date groups in list order; a header folds its group and, folded, says how many.
    const groups = [];
    for (const s of ordered) {
      const label = group((under(s) ?? s).last ?? 0, now);
      if (groups.at(-1)?.label === label) groups.at(-1).members.push(s);
      else groups.push({ label, members: [s] });
    }
    if (unsorted.length) groups.push({ label: NOT_SORTED, members: unsorted });
    if (hidden.length) groups.push({ label: HIDDEN_GROUP, members: hidden });
    // The hidden and not-sorted groups start folded; the others start open.
    const startsFolded = (label) => label === HIDDEN_GROUP || label === NOT_SORTED;
    const isFolded = (label) => (startsFolded(label) ? !this.folded.has(`${label}:open`) : this.folded.has(label));
    const header = (g, i) => {
      const open = !isFolded(g.label);
      const disp = groupDisp(g.label, zh);
      return labelFont(h_flex()
        .id(`hs-group-${i}`)
        .px(pixel ? 6 : 8)
        .pt(pixel ? 3 : 8)
        .h(pixel ? 20 : 30)
        .flex_none()
        .gap(6)
        .items_center(), disp)
        .text_size(pixel ? 10 : 11)
        .font_medium()
        .text_color(t.dim)
        .cursor_pointer()
        .hover((el) => el.text_color(t.foreground))
        .when(g.label === NOT_SORTED, (el) => el.tooltip(zh ? "关键词过少且不在已知目录中的会话。\n右键可手动指定归属空间。" : "Sessions with too few words to sort, and in no known folder.\nRight-click one to pick its space."))
        .on_click((_e, cx) => {
          this.fold(startsFolded(g.label) ? `${g.label}:open` : g.label);
          cx.notify();
        })
        .child(div().truncate().child(disp))
        .when(!open, (el) => el.child(div().child(String(g.members.length))))
        .child(div().flex_1())
        .when(!open, (el) => el.child(svg(pixel ? `mods/${chromeIcons}/icons/chevron-right.svg` : "mods/workspace-chrome/chevron-right.svg").size(pixel ? 9 : 11).flex_none()));
    };
    const rows = rail ? ordered.map(row) : groups.flatMap((g, i) => [header(g, i), ...(isFolded(g.label) ? [] : g.members.map(row))]);

    // A slim row of the filters, each with how many sessions it has (left out when too narrow).
    const filterBar = () => {
      // the rows each filter shows (panes folded into their main sessions left out)
      const counts = KINDS.map((f) => {
        const rows = listed.filter(f.keep);
        const inside = foldsIn(rows);
        return rows.filter((s) => !inside(s)).length;
      });
      const need = (pixel ? 20 : 27) + KINDS.reduce((n, f, i) => n + (pixel ? 12 : 15) + (pixel ? 5.8 : 6.5) * f.label.length + (pixel ? 5.5 : 6) * String(counts[i]).length, 0);
      const numbers = this.width == null || this.width >= need;
      return h_flex()
        .px(pixel ? 8 : 11)
        .when(pixel, (el) => el.mt(4).mb(1))
        .h(pixel ? 17 : 18)
        .flex_none()
        .gap(2)
        .items_center()
        .overflow_hidden()
        .children(KINDS.map((f, i) => {
          const on = f === filter;
          const lbl = zh ? (f.labelZh ?? f.label) : f.label;
          return labelFont(h_flex()
            .id(`hs-filter-${f.id}`)
            .px(pixel ? 4 : 5)
            .h(pixel ? 15 : 16)
            .flex_none()
            .gap(3)
            .items_center()
            .rounded(pixel ? 0 : 4), lbl)
            .text_size(pixel ? 10 : 11)
            .font_medium()
            .text_color(on ? t.foreground : t.dim)
            .when(on, (el) => el.bg(t.raised))
            .cursor_pointer()
            .hover((el) => el.text_color(t.foreground))
            .tooltip(`${zh ? (f.tipZh ?? f.tip) : f.tip} · ${counts[i]}`)
            .on_click((_e, cx) => {
              this.setFilter(f.id);
              cx.notify();
            })
            .child(div().child(lbl))
            .when(numbers, (el) => el.child(div().text_size(10).text_color(t.dim).child(String(counts[i]))));
        }));
    };

    // The header chip: the shown space (its sessions only) or every space; a click switches.
    const scopeChip = () => {
      const on = Boolean(here);
      const text = on ? shownSorted.name : (zh ? "全部空间" : "All spaces");
      return labelFont(div()
        .id("hs-scope")
        .mr(pixel ? 0 : 8)
        .px(pixel ? 4 : 5)
        .h(pixel ? 15 : 16)
        .flex_none()
        .flex()
        .items_center()
        .rounded(pixel ? 0 : 4)
        .bg(t.raised), text)
        .text_size(pixel ? 10 : 10.5)
        .font_medium()
        .text_color(on || every ? t.foreground : t.dim)
        .when(Boolean(every), (el) => el.tooltip(zh ? `${every.name}：汇集全部空间的会话，每行标注归属空间\n未分类会话折叠在底部` : `${every.name}: every space's sessions in one list, each row naming its space\nNot sorted ones fold at the bottom`))
        .when(!every, (el) => el
          .cursor_pointer()
          .hover((el) => el.text_color(t.foreground))
          .tooltip(on ? (zh ? `归属「${shownSorted.name}」的会话及其标签页中打开的会话\n点击切换到全部空间` : `Sessions sorted into ${shownSorted.name}, and any open in its tabs\nClick: every space`) : (zh ? `全部空间的会话\n点击仅看「${shownSorted.name}」` : `Every space's sessions\nClick: only ${shownSorted.name}'s`))
          .on_click((_e, cx) => {
            this.setScope(on ? "all" : "space");
            cx.notify();
          }))
        .child(text);
    };

    const note = (text, color) => labelFont(div().px(pixel ? 10 : 16).py(4), text).text_size(pixel ? 10 : 12).text_color(color).child(text);
    return v_flex()
      .id("hs-root")
      .on_size_change((size, cx) => {
        if (this.width === size.width) return;
        this.width = size.width;
        cx.notify();
      })
      .size_full()
      .min_h(0)
      .when(!pixel, (el) => el.bg(t.chrome).border_t(1).border_color(t.border))
      .when(pixel, (el) => el.border_t(2).border_color(alpha(t.border, "60")))
      .text_size(pixel ? 11 : 13)
      .when(!rail, (el) => el
        .child(h_flex()
          .when(pixel, (el) => el.pl(8).pr(8).h(28).gap(6).border_b(2).border_color(alpha(t.border, "60")))
          .when(!pixel, (el) => el.px(16).h(41).pt(14).pb(5))
          .flex_none()
          .items_center()
          .justify_between()
          .when(pixel, (el) => el.child(svg(`mods/${chromeIcons}/icons/monitor.svg`).size(14).flex_none().text_color(t.accent)))
          .child(labelFont(div().flex_1().min_w(0).truncate().text_size(pixel ? 11 : 11.5).font_medium().text_color(pixel ? t.accent : t.dim), zh ? "Herdr 会话" : "Herdr sessions").child(zh ? "Herdr 会话" : "Herdr sessions"))
          .when(Boolean(shownSorted || every), (el) => el.child(scopeChip()))
          .child(div()
            .id("hs-search")
            .mr(pixel ? 0 : 10)
            .text_color(t.dim)
            .hover((el) => el.text_color(pixel ? t.accent : t.foreground))
            .tooltip(zh ? "查找会话 (Ctrl+Shift+S)" : "Find a session (Ctrl+Shift+S)")
            .on_click(() => {
              setShared("sessions.search.kind", "herdr");
              run("mod.open", { name: "session-search" });
            })
            .child(svg(pixel ? `mods/${chromeIcons}/icons/search.svg` : "mods/workspace-chrome/search.svg").size(pixel ? 12 : 13)))
          .child(this.spin
            ? svg("mods/workspace-chrome/spinner.svg").size(pixel ? 12 : 13).flex_none().text_color(t.dim).spin(900)
            : div()
              .id("hs-refresh")
              .text_color(t.dim)
              .hover((el) => el.text_color(pixel ? t.accent : t.foreground))
              .tooltip(zh ? "刷新" : "Refresh")
              .on_click((_e, cx) => {
                this.spin = true;
                this.refresh(cx);
                cx.notify();
              })
              .child(svg("mods/claude-sessions/refresh.svg").size(pixel ? 12 : 13))))
        .child(filterBar())
        .when(Boolean(this.error), (el) => el.child(note(this.error, t.blocked)))
        .when(this.sessions?.length === 0, (el) => el.child(note(zh ? "还没有在 Herdr 中启动过的会话。" : "No sessions started in Herdr yet.", t.dim)))
        .when(Boolean(here) && this.sessions?.length > 0 && listed.length === 0, (el) => el.child(note(zh ? `「${here.name}」下暂无已分类会话。` : `No sessions sorted into ${here.name}.`, t.dim)))
        .when(listed.length > 0 && list.length === 0, (el) => el.child(note(zh ? `暂无 ${filter.labelZh ?? filter.label} 会话。` : `No ${filter.label} sessions.`, t.dim))))
      .child(v_flex().id("hs-list").flex_1().min_h(0).px(rail ? 0 : (pixel ? 6 : 8)).overflow_y_scrollbar().mode("always").children(rows));
  }
}
