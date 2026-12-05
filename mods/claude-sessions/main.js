// Claude desktop app sessions, newest first. A click resumes one in a new tab with the app's
// own model, effort and permission mode; a right click offers the other accounts and Codex.
// One the app still runs asks first.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, terminals, agents, spaces, run, theme, notify, appHome, home, layout, openOverlay, shared, setShared, nextCommand, props, window } from "herdr";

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

// Spaces. herdr-sessions/spaces.py sorts every session into one of the spaces in spaces.json
// (none: no sorting, every session listed); the Herdr sessions panel shares the answer as "sessions.spaces"
// ({spaces: [{name, folder, about}], map: {"claude:<id>" | "codex:<id>": name}}), and a pick in
// the right-click menu ("sessions.space.assign", {key: name}) wins. While one of those spaces is
// shown, the list keeps its sessions and any open in its tabs; unsorted ones fold under "Not
// sorted". A session opens in its space. The same few lines are in the Codex, Herdr and menu mods.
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

// The date filter under the header keeps whole date groups, so it agrees with their headers.
// Sessions open in a Herdr tab show under every filter. The pick is kept in localStorage.
const FILTERS = [
  { id: "all", label: "All", labelZh: "全部", tip: "All sessions", tipZh: "全部会话", keep: () => true },
  { id: "7d", label: "7d", labelZh: "7天", tip: "Last 7 days", tipZh: "近 7 天", empty: "in the last 7 days", emptyZh: "近 7 天暂无会话。", keep: (g) => g === "Today" || g === "Yesterday" || g === "Last 7 days" },
  { id: "30d", label: "30d", labelZh: "30天", tip: "Last 30 days", tipZh: "近 30 天", empty: "in the last 30 days", emptyZh: "近 30 天暂无会话。", keep: (g) => g !== "Older" },
  { id: "older", label: "Older", labelZh: "更早", tip: "Older than 30 days", tipZh: "30 天以前", empty: "older than 30 days", emptyZh: "30 天以前暂无会话。", keep: (g) => g === "Older" },
];
function savedFilter() {
  try {
    const id = localStorage.getItem("filter");
    return FILTERS.some((f) => f.id === id) ? id : "all";
  } catch {
    return "all";
  }
}

function ago(ms, zh = false) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return zh ? "刚刚" : "now";
  if (m < 60) return zh ? `${m}分` : `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? (zh ? `${h}时` : `${h}h`) : (zh ? `${Math.floor(h / 24)}天` : `${Math.floor(h / 24)}d`);
}

// Any account resumes the transcript by its path and writes on there (a session made by a move
// from Codex may live in another account's folder).
function argvFor(s, account, fork) {
  const argv = [account.cmd, "--resume", s.path];
  if (fork) argv.push("--fork-session");
  if (s.model) argv.push("--model", s.model);
  if (s.effort) argv.push("--effort", s.effort);
  if (s.perm === "bypassPermissions") argv.push("--dangerously-skip-permissions");
  else if (s.perm && s.perm !== "default") argv.push("--permission-mode", s.perm);
  return argv;
}

// A tab started here runs `& 'claude' '--resume' '<id or path>' ...` in its shell, so the id finds it.
// A session forked in a Herdr tab has a new id; the Herdr sessions panel says which tab runs it.
const terminalFor = (s, all) =>
  all.find((k) => k.state === "live" && k.labels?.["herdr.space"] && (k.argv ?? []).some((a) => String(a).includes(s.cli))) ??
  (s.current && s.terminal ? all.find((k) => k.state === "live" && k.address === s.terminal) : undefined);

const MAIN = { name: "claude", cmd: "claude", main: true };

// Sessions hidden from the list (ids, kept in shared state; the menu adds and removes them).
const HIDDEN = "sessions.hidden.claude";
const HIDDEN_GROUP = "Hidden";
const REQUEST = "sessions.request.claude";
// For the tab strip over the session panels (pixel-session-tabs): the terminals of this list's
// sessions open in a Herdr tab, and how many sessions it lists (hidden ones left out).
const OPEN = "sessions.open.claude";
// Sessions deleted from a right-click menu ("claude:<id>" | "codex:<id>"), left out until the list
// catches up. The same few lines are in the Herdr and Codex panels.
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

// Idle: a ring; working: the spinner; blocked and done: a dot in their color; not open: room only.
function dot(t, status, pixel = false) {
  if (status === "working") return svg("mods/workspace-chrome/spinner.svg").size(pixel ? 10 : 12).mx(1).flex_none().text_color(t.working).spin(900);
  if (status === "idle") return div().size(pixel ? 6 : 7).mx(pixel ? 2 : 3).flex_none().rounded(pixel ? 0 : 4).border(1.5).border_color(t.idle ?? t.dim);
  return div().size(pixel ? 6 : 7).mx(pixel ? 2 : 3).flex_none().rounded(pixel ? 0 : 4).when(Boolean(t[status]), (el) => el.bg(t[status]));
}

export default class ClaudeSessions extends View {
  init(_props, cx) {
    this.sessions = null;
    this.accounts = [MAIN];
    this.error = null;
    this.fails = 0;
    this.busy = false;
    this.spin = true;
    this.folded = new Set(JSON.parse(localStorage.getItem("folded") ?? "[]"));
    this.filter = savedFilter();
    this.scope = localStorage.getItem("scope") ?? "space";
    this.width = null;
    this.refresh(cx);
    cx.timer.every(60000, (cx) => this.refresh(cx));
    // The session-search window hands its pick here, to open as if clicked in this list.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        const req = shared(REQUEST);
        // A pick waits for the list (the tab strip hands it on again).
        if (!String(command).endsWith("request") || !req || !this.sessions) continue;
        setShared(REQUEST, null);
        const s = (this.sessions ?? []).find((x) => x.cli === req.id);
        if (s) req.what === "menu" ? this.menu(s) : this.open(s);
        cx.notify();
      }
    });
  }

  refresh(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const r = platform() === "windows"
          ? await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", `${appHome()}/mods/claude-sessions/list.ps1`], { timeout: 120000 })
          : await exec(PY(), ["-X", "utf8", `${appHome()}/mods/claude-sessions/list.py`], { timeout: 60000 });
        if (r.code !== 0) throw new Error(r.stderr.trim() || `session list exited with ${r.code}`);
        const data = JSON.parse(r.stdout);
        this.sessions = data.sessions.filter((s) => !s.archived);
        this.accounts = data.accounts?.length ? data.accounts : [MAIN];
        // The Codex panel's menu offers these accounts too.
        if (JSON.stringify(shared("sessions.claude")?.accounts) !== JSON.stringify(this.accounts)) setShared("sessions.claude", { accounts: this.accounts });
        this.error = null;
        const all = terminals();
        this.shareOpen((s) => terminalFor(s, all));
        this.fails = 0;
      } catch (e) {
        // One failed refresh keeps the last list quietly; the error shows when the next one fails
        // too, or when there is no list yet.
        this.fails += 1;
        if (this.fails >= 2 || !this.sessions) this.error = String(e?.message ?? e);
      }
      this.busy = false;
      this.spin = false;
      cx.notify();
    });
  }

  // Shares OPEN when it changed; `term` gives a session's live terminal.
  shareOpen(term) {
    if (!this.sessions) return;
    const hiddenIds = new Set(shared(HIDDEN) ?? []);
    const gone = deletedKeys();
    const kept = this.sessions.filter((s) => !hiddenIds.has(s.cli) && !gone.has(`claude:${s.cli}`));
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

  // What opening the session with an account does: go to its tab, ask first, or open it.
  action(s, account) {
    const zh = isUsagiZh();
    const k = terminalFor(s, terminals());
    const a = k && agents().find((a) => a.address === k.address);
    if (a) return { focus: a.pane };
    if (!s.resumable) return { problem: zh ? "本机未找到该会话的记录文件 (.jsonl)。" : "This PC has no transcript (.jsonl) for it." };
    if (!s.folder) return { problem: zh ? `工作目录不存在：${s.cwd ?? ""}` : `Working folder is missing: ${s.cwd ?? ""}` };
    const key = `claude:${s.cli}`;
    const name = account.main ? s.title : `${s.title} · ${account.name}`;
    const tab = { name, folder: s.cwd, argv: argvFor(s, account, false) };
    if (!s.desktop) return { tab, key };
    return {
      confirm: {
        heading: zh ? "该会话同时在桌面端打开" : "Session also open in the desktop app",
        body: zh
          ? `「${s.title}」正在 Claude 桌面端中打开。两边同时输入会导致对话分叉。`
          : `‘${s.title}’ is also open in the Claude desktop app. Typing in both places splits the conversation.`,
        hint: zh
          ? "继续：请先停止在桌面端输入。打开副本：分支出一条新会话，两边互不影响。"
          : "Continue: stop typing in the desktop app. Copy: forks into a new session, so neither affects the other.",
        actions: [
          { label: zh ? "取消" : "Cancel", action: null },
          { label: zh ? "打开副本" : "Open a copy", action: { tab: { name: `${name} ${zh ? "(副本)" : "(copy)"}`, folder: s.cwd, argv: argvFor(s, account, true) }, key } },
          { label: zh ? `以 ${account.name} 继续` : `Continue as ${account.name}`, primary: true, action: { tab, key } },
        ],
      },
    };
  }

  // The panel does the simple ones itself; a question goes to the session-menu dialog.
  perform(action) {
    const zh = isUsagiZh();
    if (action.problem) return notify({ title: zh ? "无法打开此会话" : "Can't open this session", body: action.problem, level: "warning" });
    if (action.focus) return run("pane.focus", { pane: action.focus });
    if (action.tab) return openTab(action.tab, action.key);
    openOverlay({ mod: "session-menu", kind: "dialog", width: 420, height: 236, props: { confirm: action.confirm } });
  }

  open(s) {
    this.perform(this.action(s, this.accounts.find((a) => a.main) ?? MAIN));
  }

  menu(s) {
    const zh = isUsagiZh();
    const usable = (action) => (action.problem ? null : action);
    const mail = (a) => a.email || "";
    const groups = [{
      label: zh ? "使用 Claude 账号继续" : "Continue with a Claude account",
      items: this.accounts.map((a) => ({ label: a.name, note: mail(a), action: usable(this.action(s, a)) })),
    }];
    const hidden = (shared(HIDDEN) ?? []).includes(s.cli);
    const codex = shared("sessions.codex");
    if (s.resumable && s.folder && codex?.accounts?.length) {
      groups.push({
        label: s.link ? (zh ? "转交 Codex · 继续已关联任务" : "Hand over to Codex · continue the paired task") : (zh ? "转交 Codex · 作为新任务开启" : "Hand over to Codex · as a new task"),
        items: codex.accounts.map((c) => ({
          label: c.name,
          note: c.main ? mail(c) : `${mail(c)} · ${c.best ?? ""}`,
          action: { toCodex: { path: s.path, cwd: s.cwd, title: s.title, perm: s.perm, account: c, home: codex.home } },
        })),
      });
    }
    groups.push({
      label: zh ? "列表" : "List",
      items: [hidden
        ? { label: zh ? "恢复显示" : "Show again", note: zh ? "从「已隐藏」移回原列表" : "Back from Hidden to its place", action: { hide: { key: HIDDEN, id: s.cli, hidden: false } } }
        : { label: zh ? "从面板隐藏" : "Hide from panel", note: zh ? "折叠到底部的「已隐藏」分组" : "Collects it under 'Hidden' at the bottom", action: { hide: { key: HIDDEN, id: s.cli, hidden: true } } },
        deleteItem("claude", s.cli, s.title, null, terminalFor(s, terminals()) ? (zh ? " Herdr 标签页" : "in a Herdr tab") : s.desktop ? (zh ? "桌面端应用" : "in the desktop app") : null, zh)],
    });
    if (sortedSpaces().length) groups.push(spaceGroup(`claude:${s.cli}`, zh));
    const rows = groups.reduce((n, g) => n + g.items.length, 0);
    openOverlay({ mod: "session-menu", kind: "popup", width: 300, height: 40 + groups.length * 26 + rows * 32, props: { menu: { title: s.title, groups } } });
  }

  render(cx) {
    const t = theme();
    const pixel = Boolean(props()?.pixel ?? (shared("layout") === "frieren-pixel" || shared("layout") === "usagi-pixel"));
    const zh = isUsagiZh();
    const pixelFont = pixel && !useNormalFont();
    const labelFont = (el, text) => (pixel ? el.when(useNormalFont() || CJK_RE.test(String(text ?? "")), (d) => d.font_family(NORMAL_FONT())).when(pixelFont && !CJK_RE.test(String(text ?? "")), (d) => d.font_family("Galmuri9")) : el);
    const chromeIcons = iconMod();
    const rail = narrow();
    const now = Date.now();
    const all = terminals();
    const live = new Map(agents().map((a) => [a.address, a]));
    const hiddenIds = new Set(shared(HIDDEN) ?? []);
    const filter = FILTERS.find((f) => f.id === this.filter) ?? FILTERS[0];
    const term = once((s) => terminalFor(s, all));
    this.shareOpen(term);
    const when = once((s) => group(s.last ?? 0, now));
    const always = (s) => Boolean(term(s));
    const shows = (s) => filter.keep(when(s)) || always(s);
    // The shown space's sessions, and the ones open in its tabs; unsorted ones fold at the bottom.
    const shownSorted = shownSpace();
    const every = everySpace();
    const here = this.scope === "all" || every ? null : shownSorted;
    const spaceIn = spaceLookup();
    const sorted = once((s) => spaceIn(`claude:${s.cli}`));
    // The all-space has what any space lists: sorted into one, or open in a Herdr tab.
    const inHere = once((s) => (every ? Boolean(sorted(s) || term(s)) : !here || sorted(s) === here.name || term(s)?.labels?.["herdr.space"] === here.id));
    const loose = (s) => Boolean(here || every) && !inHere(s) && !sorted(s);
    const gone = deletedKeys();
    const sessions = (this.sessions ?? []).filter((s) => !gone.has(`claude:${s.cli}`));
    const listed = sessions.filter((s) => !hiddenIds.has(s.cli) && inHere(s));
    const list = listed.filter(shows);
    const unsorted = sessions.filter((s) => !hiddenIds.has(s.cli) && loose(s) && shows(s));
    const hidden = sessions.filter((s) => hiddenIds.has(s.cli) && (every || inHere(s)) && shows(s));

    const row = (s) => {
      const k = term(s);
      const a = k && live.get(k.address);
      const off = !s.resumable || !s.folder;
      const tip = [s.cwd, every ? (zh ? `空间：${sorted(s) ?? "未分类"}` : `Space: ${sorted(s) ?? "not sorted"}`) : null, s.origin === "herdr" ? (zh ? "由 Codex 转交并在 Herdr 中创建的会话" : "Session made in Herdr from a Codex handover")
        : s.origin === "derived" && s.how === "outside" ? (zh ? `在 Herdr 外部创建，后在 Herdr 标签页重新打开 · ${s.account ?? ""}` : `Made outside Herdr, reopened in a Herdr tab · ${s.account ?? ""}`)
        : s.origin === "derived" ? (zh ? `在 Herdr 标签页中分支创建${s.parent ? `（来自「${s.parent}」）` : ""} · ${s.account ?? ""}` : `Forked in a Herdr tab${s.parent ? ` from «${s.parent}»` : ""} · ${s.account ?? ""}`)
        : (zh ? `${s.turns ?? 0} 轮 · ${s.model ?? ""} · ${s.effort ?? ""}` : `${s.turns ?? 0} turns · ${s.model ?? ""} · ${s.effort ?? ""}`),
        s.link ? (zh ? `⇄ 已关联 Codex 任务「${s.link.title}」：每次转交双向同步` : `⇄ Paired with Codex task «${s.link.title}»: each handover adds to both`) : null,
        s.desktop ? (zh ? "桌面端应用中已打开" : "Open in the desktop app") : null, a ? (zh ? "已在 Herdr 标签页中打开" : "Open in a Herdr tab") : null, zh ? "右键：切换账号或转交 Codex、隐藏或删除" : "Right-click: open with another account or in Codex, hide or delete"]
        .filter(Boolean)
        .join("\n");
      const right = (el) => el.on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.menu(s);
      });
      if (rail) {
        return right(h_flex()
          .id(`cs-${s.cli}`)
          .h(26)
          .flex_none()
          .items_center()
          .justify_center()
          .hover((el) => el.bg(t.hover))
          .tooltip(`${s.title}\n${tip}`)
          .on_click(() => this.open(s))
          .child(dot(t, a?.status, pixel)));
      }
      return right(h_flex()
        .id(`cs-${s.cli}`)
        .px(pixel ? 6 : 8)
        .h(pixel ? 23 : 30)
        .flex_none()
        .rounded(pixel ? 0 : 8)
        .items_center()
        .gap(pixel ? 6 : 8)
        .when(Boolean(a?.focused), (el) => el.bg(t.selected))
        .cursor_pointer()
        .hover((el) => el.bg(t.hover))
        .tooltip(tip)
        .on_click(() => this.open(s))
        .child(dot(t, a?.status, pixel))
        .child(div().flex_1().min_w(0).truncate().when(pixel && (useNormalFont() || CJK_RE.test(s.title || (zh ? "（无标题）" : ""))), (d) => d.font_family(NORMAL_FONT())).text_color(off ? t.dim : t.foreground).child(s.title || (zh ? "（无标题）" : "(untitled)")))
        .when(Boolean(s.link), (el) => el.child(div().flex_none().when(pixelFont, (d) => d.font_family("Galmuri9")).text_size(pixel ? 10 : 11).text_color(t.accent).child("⇄")))
        .when(s.desktop, (el) => el.child(labelFont(div().flex_none().px(pixel ? 4 : 5).h(pixel ? 14 : 16).rounded(pixel ? 0 : 4).bg(t.raised).text_size(10).text_color(t.dim).flex().items_center(), zh ? "桌面" : "app").child(zh ? "桌面" : "app")))
        .when(Boolean(every && sorted(s)), (el) => el.child(div().flex_none().max_w(52).truncate().when(pixelFont && !CJK_RE.test(sorted(s) || ""), (d) => d.font_family("Galmuri9")).text_size(10).text_color(t.muted).child(sorted(s))))
        .child(labelFont(div().flex_none().text_size(pixel ? 10 : 11).text_color(t.dim), ago(now - (s.last ?? 0), zh)).child(ago(now - (s.last ?? 0), zh))));
    };

    // Date groups in list order; a header folds its group and, folded, says how many.
    const groups = [];
    for (const s of list) {
      const label = when(s);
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
        .id(`cs-group-${i}`)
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
    const rows = rail ? list.map(row) : groups.flatMap((g, i) => [header(g, i), ...(isFolded(g.label) ? [] : g.members.map(row))]);

    // A slim row of the filters, each with how many sessions it has (left out when too narrow).
    const filterBar = () => {
      const counts = FILTERS.map((f) => listed.filter((s) => f.keep(when(s))).length);
      const kept = listed.filter(always);
      const extra = FILTERS.map((f) => kept.filter((s) => !f.keep(when(s))).length);
      const need = (pixel ? 20 : 27) + FILTERS.reduce((n, f, i) => n + (pixel ? 12 : 15) + (pixel ? 5.8 : 6.5) * f.label.length + (pixel ? 5.5 : 6) * String(counts[i]).length, 0);
      const numbers = this.width == null || this.width >= need;
      return h_flex()
        .px(pixel ? 8 : 11)
        .when(pixel, (el) => el.mt(4).mb(1))
        .h(pixel ? 17 : 18)
        .flex_none()
        .gap(2)
        .items_center()
        .overflow_hidden()
        .children(FILTERS.map((f, i) => {
          const on = f === filter;
          const lbl = zh ? (f.labelZh ?? f.label) : f.label;
          return labelFont(h_flex()
            .id(`cs-filter-${f.id}`)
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
            .tooltip(`${zh ? (f.tipZh ?? f.tip) : f.tip} · ${counts[i]}${f.empty ? `\n${zh ? "在 Herdr 标签页中打开的会话始终显示" : "Open in a Herdr tab: always shown"}${extra[i] ? ` (+${extra[i]})` : ""}` : ""}`)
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
        .id("cs-scope")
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
      .id("cs-root")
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
          .when(pixel, (el) => el.child(image(`mods/${agentIconMod()}/icons/agents/claude.svg`).size(16).flex_none()))
          .child(labelFont(div().flex_1().min_w(0).truncate().text_size(pixel ? 11 : 11.5).font_medium().text_color(pixel ? t.accent : t.dim), zh ? "Claude 会话" : "Claude sessions").child(zh ? "Claude 会话" : "Claude sessions"))
          .when(Boolean(shownSorted || every), (el) => el.child(scopeChip()))
          .child(div()
            .id("cs-search")
            .mr(pixel ? 0 : 10)
            .text_color(t.dim)
            .hover((el) => el.text_color(pixel ? t.accent : t.foreground))
            .tooltip(zh ? "查找会话 (Ctrl+Shift+S)" : "Find a session (Ctrl+Shift+S)")
            .on_click(() => {
              setShared("sessions.search.kind", "claude");
              run("mod.open", { name: "session-search" });
            })
            .child(svg(pixel ? `mods/${chromeIcons}/icons/search.svg` : "mods/workspace-chrome/search.svg").size(pixel ? 12 : 13)))
          .child(this.spin
            ? svg("mods/workspace-chrome/spinner.svg").size(pixel ? 12 : 13).flex_none().text_color(t.dim).spin(900)
            : div()
              .id("cs-refresh")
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
        .when(this.sessions?.length === 0, (el) => el.child(note(zh ? "暂无 Claude 桌面端会话。" : "No desktop app sessions.", t.dim)))
        .when(Boolean(here) && this.sessions?.length > 0 && listed.length === 0, (el) => el.child(note(zh ? `「${here.name}」下暂无已分类会话。` : `No sessions sorted into ${here.name}.`, t.dim)))
        .when(Boolean(filter.empty) && listed.length > 0 && list.length === 0, (el) => el.child(note(zh ? (filter.emptyZh ?? `暂无会话。`) : `No sessions ${filter.empty}.`, t.dim))))
      .child(v_flex().id("cs-list").flex_1().min_h(0).px(rail ? 0 : (pixel ? 6 : 8)).overflow_y_scrollbar().mode("always").children(rows));
  }
}
