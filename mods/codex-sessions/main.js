// Codex app threads (ChatGPT/Codex desktop), pinned first and then newest first. A click
// resumes one in a new tab with the thread's sandbox and approvals; Codex restores its model
// itself and, for a thread another app holds, offers retry or fork on its own screen.
// A right click offers the other Codex accounts and Claude.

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
const GROUP_ZH = { Pinned: "已置顶", Today: "今天", Yesterday: "昨天", "Last 7 days": "近 7 天", "Last 30 days": "近 30 天", Older: "更早", "Not sorted": "未分类", Hidden: "已隐藏" };
const groupDisp = (label, zh) => (zh ? (GROUP_ZH[label] ?? label) : label);

const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;

// Spaces. herdr-sessions/spaces.py sorts every session into one of the spaces in spaces.json
// (none: no sorting, every session listed); the Herdr sessions panel shares the answer as "sessions.spaces"
// ({spaces: [{name, folder, about}], map: {"claude:<id>" | "codex:<id>": name}}), and a pick in
// the right-click menu ("sessions.space.assign", {key: name}) wins. While one of those spaces is
// shown, the list keeps its sessions and any open in its tabs; unsorted ones fold under "Not
// sorted". A session opens in its space. The same few lines are in the Claude, Herdr and menu mods.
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
// every space's threads in one, each row naming its space, the unsorted ones folded at the bottom.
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
// Pinned threads and ones open in a Herdr tab show under every filter. The pick is kept in localStorage.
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

// Another account keeps its own login but reads this account's threads from its databases
// (sqlite_home), and gets a model its plan offers when the thread's own isn't.
// A thread forked in a Herdr tab under another account stays in that account's databases (s.home).
function argvFor(s, account, home, verb = "resume") {
  const argv = [account.cmd, verb, s.id];
  if (!account.main || s.home) {
    argv.push("-c", `sqlite_home=${(s.home ?? home).replace(/\\/g, "/")}`);
    if (account.models?.length && !account.models.includes(s.model) && account.best) argv.push("-m", account.best);
  }
  if (s.sandbox === "disabled") argv.push("-s", "danger-full-access");
  if (s.approval === "never" || s.approval === "on-request") argv.push("-a", s.approval);
  return argv;
}

const MAIN = { name: "codex", cmd: "codex", main: true };

// Threads hidden from the list (ids, kept in shared state; the menu adds and removes them).
const HIDDEN = "sessions.hidden.codex";
const HIDDEN_GROUP = "Hidden";
const REQUEST = "sessions.request.codex";
// For the tab strip over the session panels (pixel-session-tabs): the terminals of this list's
// threads open in a Herdr tab, and how many threads it lists (hidden ones left out).
const OPEN = "sessions.open.codex";
// Sessions deleted from a right-click menu ("claude:<id>" | "codex:<id>"), left out until the list
// catches up. The same few lines are in the Herdr and Claude panels.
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

// A tab started here runs `& 'codex' 'resume' '<id>' ...` in its shell, so the id finds it.
// A thread forked in a Herdr tab has a new id; the Herdr sessions panel says which tab runs it.
const terminalFor = (s, all) =>
  all.find((k) => k.state === "live" && k.labels?.["herdr.space"] && (k.argv ?? []).some((a) => String(a).includes(s.id))) ??
  (s.current && s.terminal ? all.find((k) => k.state === "live" && k.address === s.terminal) : undefined);

// Idle: a ring; working: the spinner; blocked and done: a dot in their color; not open: room only.
function dot(t, status, pixel = false) {
  if (status === "working") return svg("mods/workspace-chrome/spinner.svg").size(pixel ? 10 : 12).mx(1).flex_none().text_color(t.working).spin(900);
  if (status === "idle") return div().size(pixel ? 6 : 7).mx(pixel ? 2 : 3).flex_none().rounded(pixel ? 0 : 4).border(1.5).border_color(t.idle ?? t.dim);
  return div().size(pixel ? 6 : 7).mx(pixel ? 2 : 3).flex_none().rounded(pixel ? 0 : 4).when(Boolean(t[status]), (el) => el.bg(t[status]));
}

export default class CodexSessions extends View {
  init(_props, cx) {
    this.threads = null;
    this.accounts = [MAIN];
    this.home = "";
    this.error = null;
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
        if (!String(command).endsWith("request") || !req || !this.threads) continue;
        setShared(REQUEST, null);
        const s = (this.threads ?? []).find((x) => x.id === req.id);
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
        const r = await exec(PY(), ["-X", "utf8", `${appHome()}/mods/codex-sessions/list.py`]);
        if (r.code !== 0) throw new Error(r.stderr.trim() || `list.py exited with ${r.code}`);
        const data = JSON.parse(r.stdout);
        this.threads = data.threads;
        this.accounts = data.accounts?.length ? data.accounts : [MAIN];
        this.home = data.home;
        // The Claude panel's menu offers these accounts too.
        const mine = { home: this.home, accounts: this.accounts };
        if (JSON.stringify(shared("sessions.codex")) !== JSON.stringify(mine)) setShared("sessions.codex", mine);
        this.error = null;
        const all = terminals();
        this.shareOpen((s) => terminalFor(s, all));
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.busy = false;
      this.spin = false;
      cx.notify();
    });
  }

  // Shares OPEN when it changed; `term` gives a thread's live terminal.
  shareOpen(term) {
    if (!this.threads) return;
    const hiddenIds = new Set(shared(HIDDEN) ?? []);
    const gone = deletedKeys();
    const kept = this.threads.filter((s) => !hiddenIds.has(s.id) && !gone.has(`codex:${s.id}`));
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

  // What opening the thread with an account does: go to its tab, ask first, or open it.
  // This account's Codex checks the app's lock itself; another one can't see it, so we ask.
  action(s, account) {
    const zh = isUsagiZh();
    const k = terminalFor(s, terminals());
    const a = k && agents().find((a) => a.address === k.address);
    if (a) return { focus: a.pane };
    if (!s.folder) return { problem: zh ? `工作目录不存在：${s.cwd ?? ""}` : `Working folder is missing: ${s.cwd ?? ""}` };
    const key = `codex:${s.id}`;
    const name = account.main ? s.title : `${s.title} · ${account.name}`;
    const tab = { name, folder: s.cwd, argv: argvFor(s, account, this.home) };
    if (account.main || !s.open) return { tab, key };
    return {
      confirm: {
        heading: zh ? "任务已在别处打开" : "Task open somewhere else",
        body: zh
          ? `「${s.title}」已在桌面端或其他终端中打开。${account.name} 无法感知其占用，两边交替操作可能弄乱记录。`
          : `‘${s.title}’ is open in the desktop app or another terminal. ${account.name} can't tell, so using both in turn can mix up the history.`,
        hint: zh
          ? "继续：请先停止在别处输入。打开副本：分支出一条新任务，两边互不影响。"
          : "Continue: stop typing in the other place. Copy: forks into a new task, so neither affects the other.",
        actions: [
          { label: zh ? "取消" : "Cancel", action: null },
          { label: zh ? "打开副本" : "Open a copy", action: { tab: { name: `${name} ${zh ? "(副本)" : "(copy)"}`, folder: s.cwd, argv: argvFor(s, account, this.home, "fork") }, key } },
          { label: zh ? `以 ${account.name} 继续` : `Continue as ${account.name}`, primary: true, action: { tab, key } },
        ],
      },
    };
  }

  // The panel does the simple ones itself; a question goes to the session-menu dialog.
  perform(action) {
    const zh = isUsagiZh();
    if (action.problem) return notify({ title: zh ? "无法打开此任务" : "Can't open this task", body: action.problem, level: "warning" });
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
    const model = (a) => (a.main || !a.models?.length || a.models.includes(s.model) ? s.model : a.best) ?? "";
    const groups = [{
      label: zh ? "使用 Codex 账号继续" : "Continue with a Codex account",
      items: this.accounts.map((a) => ({ label: a.name, note: `${mail(a)} · ${model(a)}`, action: usable(this.action(s, a)) })),
    }];
    const claude = shared("sessions.claude");
    if (s.folder && claude?.accounts?.length) {
      groups.push({
        label: s.link ? (zh ? "转交 Claude · 继续已关联会话" : "Hand over to Claude · continue the paired session") : (zh ? "转交 Claude · 作为新会话开启" : "Hand over to Claude · as a new session"),
        items: claude.accounts.map((a) => ({
          label: a.name,
          note: mail(a),
          action: { toClaude: { thread: s.id, bypass: s.sandbox === "disabled" && s.approval === "never", account: a } },
        })),
      });
    }
    const hidden = (shared(HIDDEN) ?? []).includes(s.id);
    groups.push({
      label: zh ? "列表" : "List",
      items: [hidden
        ? { label: zh ? "恢复显示" : "Show again", note: zh ? "从「已隐藏」移回原列表" : "Back from Hidden to its place", action: { hide: { key: HIDDEN, id: s.id, hidden: false } } }
        : { label: zh ? "从面板隐藏" : "Hide from panel", note: zh ? "折叠到底部的「已隐藏」分组" : "Collects it under 'Hidden' at the bottom", action: { hide: { key: HIDDEN, id: s.id, hidden: true } } },
        deleteItem("codex", s.id, s.title, s.home || this.home, terminalFor(s, terminals()) ? (zh ? " Herdr 标签页" : "in a Herdr tab") : s.open ? (zh ? "别处（桌面端或其他终端）" : "elsewhere (desktop app or a terminal)") : null, zh)],
    });
    if (sortedSpaces().length) groups.push(spaceGroup(`codex:${s.id}`, zh));
    const rows = groups.reduce((n, g) => n + g.items.length, 0);
    openOverlay({ mod: "session-menu", kind: "popup", width: 320, height: 40 + groups.length * 26 + rows * 32, props: { menu: { title: s.title, groups } } });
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
    const always = (s) => s.pin != null || Boolean(term(s));
    const shows = (s) => filter.keep(when(s)) || always(s);
    // The shown space's threads, and the ones open in its tabs; unsorted ones fold at the bottom.
    const shownSorted = shownSpace();
    const every = everySpace();
    const here = this.scope === "all" || every ? null : shownSorted;
    const spaceIn = spaceLookup();
    const sorted = once((s) => spaceIn(`codex:${s.id}`));
    // The all-space has what any space lists: sorted into one, or open in a Herdr tab.
    const inHere = once((s) => (every ? Boolean(sorted(s) || term(s)) : !here || sorted(s) === here.name || term(s)?.labels?.["herdr.space"] === here.id));
    const loose = (s) => Boolean(here || every) && !inHere(s) && !sorted(s);
    const gone = deletedKeys();
    const threads = (this.threads ?? []).filter((s) => !gone.has(`codex:${s.id}`));
    const listed = threads.filter((s) => !hiddenIds.has(s.id) && inHere(s));
    const list = listed.filter(shows);
    const unsorted = threads.filter((s) => !hiddenIds.has(s.id) && loose(s) && shows(s));
    const hidden = threads.filter((s) => hiddenIds.has(s.id) && (every || inHere(s)) && shows(s));

    const row = (s) => {
      const k = term(s);
      const a = k && live.get(k.address);
      // A held lock with no tab of ours: the desktop app or another terminal has it.
      const elsewhere = s.open && !k;
      const tip = [s.cwd, every ? (zh ? `空间：${sorted(s) ?? "未分类"}` : `Space: ${sorted(s) ?? "not sorted"}`) : null, `${s.model ?? ""} · ${s.effort ?? ""}`, s.pin != null ? (zh ? "已置顶" : "Pinned") : null,
        s.origin === "derived" && s.how === "outside" ? (zh ? `在 Herdr 外部创建，后在 Herdr 标签页重新打开${s.account ? ` · ${s.account}` : ""}` : `Made outside Herdr, reopened in a Herdr tab${s.account ? ` · ${s.account}` : ""}`)
          : s.origin === "derived" ? (zh ? `在 Herdr 标签页中分支创建${s.parent ? `（来自「${s.parent}」）` : ""}${s.account ? ` · ${s.account}` : ""}` : `Forked in a Herdr tab${s.parent ? ` from «${s.parent}»` : ""}${s.account ? ` · ${s.account}` : ""}`) : null,
        s.link ? (zh ? `⇄ 已关联 Claude 会话「${s.link.title}」：每次转交双向同步` : `⇄ Paired with Claude session «${s.link.title}»: each handover adds to both`) : null, elsewhere ? (zh ? "已在别处打开（桌面端或其他终端）" : "Open elsewhere (desktop app or another terminal)") : null, a ? (zh ? "已在 Herdr 标签页中打开" : "Open in a Herdr tab") : null, zh ? "右键：切换账号或转交 Claude、隐藏或删除" : "Right-click: open with another account or in Claude, hide or delete"]
        .filter(Boolean)
        .join("\n");
      const right = (el) => el.on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.menu(s);
      });
      if (rail) {
        return right(h_flex()
          .id(`cx-${s.id}`)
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
        .id(`cx-${s.id}`)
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
        .child(div().flex_1().min_w(0).truncate().when(pixel && (useNormalFont() || CJK_RE.test(s.title || (zh ? "（无标题）" : ""))), (d) => d.font_family(NORMAL_FONT())).text_color(s.folder ? t.foreground : t.dim).child(s.title || (zh ? "（无标题）" : "(untitled)")))
        .when(Boolean(s.link), (el) => el.child(div().flex_none().when(pixelFont, (d) => d.font_family("Galmuri9")).text_size(pixel ? 10 : 11).text_color(t.accent).child("⇄")))
        .when(elsewhere, (el) => el.child(labelFont(div().flex_none().px(pixel ? 4 : 5).h(pixel ? 14 : 16).rounded(pixel ? 0 : 4).bg(t.raised).text_size(10).text_color(t.dim).flex().items_center(), zh ? "已开" : "open").child(zh ? "已开" : "open")))
        .when(Boolean(every && sorted(s)), (el) => el.child(div().flex_none().max_w(52).truncate().when(pixelFont && !CJK_RE.test(sorted(s) || ""), (d) => d.font_family("Galmuri9")).text_size(10).text_color(t.muted).child(sorted(s))))
        .child(labelFont(div().flex_none().text_size(pixel ? 10 : 11).text_color(t.dim), ago(now - (s.last ?? 0), zh)).child(ago(now - (s.last ?? 0), zh))));
    };

    // Pinned in the app's order, then date groups in list order. A header folds its group
    // and, folded, says how many.
    const pinned = list.filter((s) => s.pin != null).sort((x, y) => x.pin - y.pin);
    const groups = pinned.length ? [{ label: "Pinned", members: pinned }] : [];
    for (const s of list) {
      if (s.pin != null) continue;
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
        .id(`cx-group-${i}`)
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
        .when(g.label === NOT_SORTED, (el) => el.tooltip(zh ? "关键词过少且不在已知目录中的会话。\n右键可手动指定归属空间。" : "Threads with too few words to sort, and in no known folder.\nRight-click one to pick its space."))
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

    // A slim row of the filters, each with how many threads it has (left out when too narrow).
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
            .id(`cx-filter-${f.id}`)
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
            .tooltip(`${zh ? (f.tipZh ?? f.tip) : f.tip} · ${counts[i]}${f.empty ? `\n${zh ? "已置顶及在 Herdr 标签页中打开的会话始终显示" : "Pinned and open in a Herdr tab: always shown"}${extra[i] ? ` (+${extra[i]})` : ""}` : ""}`)
            .on_click((_e, cx) => {
              this.setFilter(f.id);
              cx.notify();
            })
            .child(div().child(lbl))
            .when(numbers, (el) => el.child(div().text_size(10).text_color(t.dim).child(String(counts[i]))));
        }));
    };

    // The header chip: the shown space (its threads only) or every space; a click switches.
    const scopeChip = () => {
      const on = Boolean(here);
      const text = on ? shownSorted.name : (zh ? "全部空间" : "All spaces");
      return labelFont(div()
        .id("cx-scope")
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
        .when(Boolean(every), (el) => el.tooltip(zh ? `${every.name}：汇集全部空间的线程，每行标注归属空间\n未分类线程折叠在底部` : `${every.name}: every space's threads in one list, each row naming its space\nNot sorted ones fold at the bottom`))
        .when(!every, (el) => el
          .cursor_pointer()
          .hover((el) => el.text_color(t.foreground))
          .tooltip(on ? (zh ? `归属「${shownSorted.name}」的线程及其标签页中打开的线程\n点击切换到全部空间` : `Threads sorted into ${shownSorted.name}, and any open in its tabs\nClick: every space`) : (zh ? `全部空间的线程\n点击仅看「${shownSorted.name}」` : `Every space's threads\nClick: only ${shownSorted.name}'s`))
          .on_click((_e, cx) => {
            this.setScope(on ? "all" : "space");
            cx.notify();
          }))
        .child(text);
    };

    const note = (text, color) => labelFont(div().px(pixel ? 10 : 16).py(4), text).text_size(pixel ? 10 : 12).text_color(color).child(text);
    return v_flex()
      .id("cx-root")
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
          .when(pixel, (el) => el.child(image(`mods/${agentIconMod()}/icons/agents/codex.svg`).size(16).flex_none()))
          .child(labelFont(div().flex_1().min_w(0).truncate().text_size(pixel ? 11 : 11.5).font_medium().text_color(pixel ? t.accent : t.dim), zh ? "Codex 会话" : "Codex sessions").child(zh ? "Codex 会话" : "Codex sessions"))
          .when(Boolean(shownSorted || every), (el) => el.child(scopeChip()))
          .child(div()
            .id("cx-search")
            .mr(pixel ? 0 : 10)
            .text_color(t.dim)
            .hover((el) => el.text_color(pixel ? t.accent : t.foreground))
            .tooltip(zh ? "查找会话 (Ctrl+Shift+S)" : "Find a session (Ctrl+Shift+S)")
            .on_click(() => {
              setShared("sessions.search.kind", "codex");
              run("mod.open", { name: "session-search" });
            })
            .child(svg(pixel ? `mods/${chromeIcons}/icons/search.svg` : "mods/workspace-chrome/search.svg").size(pixel ? 12 : 13)))
          .child(this.spin
            ? svg("mods/workspace-chrome/spinner.svg").size(pixel ? 12 : 13).flex_none().text_color(t.dim).spin(900)
            : div()
              .id("cx-refresh")
              .text_color(t.dim)
              .hover((el) => el.text_color(pixel ? t.accent : t.foreground))
              .tooltip(zh ? "刷新" : "Refresh")
              .on_click((_e, cx) => {
                this.spin = true;
                this.refresh(cx);
                cx.notify();
              })
              .child(svg("mods/codex-sessions/refresh.svg").size(pixel ? 12 : 13))))
        .child(filterBar())
        .when(Boolean(this.error), (el) => el.child(note(this.error, t.blocked)))
        .when(this.threads?.length === 0, (el) => el.child(note(zh ? "暂无 Codex 桌面端会话。" : "No Codex app sessions.", t.dim)))
        .when(Boolean(here) && this.threads?.length > 0 && listed.length === 0, (el) => el.child(note(zh ? `「${here.name}」下暂无已分类线程。` : `No threads sorted into ${here.name}.`, t.dim)))
        .when(Boolean(filter.empty) && listed.length > 0 && list.length === 0, (el) => el.child(note(zh ? (filter.emptyZh ?? "暂无会话。") : `No sessions ${filter.empty}.`, t.dim))))
      .child(v_flex().id("cx-list").flex_1().min_h(0).px(rail ? 0 : (pixel ? 6 : 8)).overflow_y_scrollbar().mode("always").children(rows));
  }
}
