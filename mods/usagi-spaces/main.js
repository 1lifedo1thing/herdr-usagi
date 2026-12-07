// Usagi Spaces: each space is a Chiikawa destination tile with git summary & worktree nesting;
// shrinks cleanly to one slim 76px row when there is exactly one space (fit.js) and supports the World Map "all" space chip.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, spaces, machines, panes, run, openOverlay, exec, hc, theme, shared, setShared, watchFolder, window, layout, appHome, home, readTextFile, props, checking } from "herdr";
import { fitHeight, plan, H } from "./fit.js";

let _plat = null;
let _normFont = null;
const platform = () => {
  if (_plat) return _plat;
  const wp = window()?.platform;
  if (wp) return (_plat = wp);
  const h = home();
  return /^[A-Za-z]:[\\/]/.test(h) ? "windows" : h.startsWith("/Users/") ? "macos" : "linux";
};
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

const isZh = () => shared("usagi.prefs")?.lang === "zh-CN";
const PLACES = {
  meadow: "Weeding Meadow",
  ramen: "Ramen Rou",
  pudding: "Pudding Hill",
  stage: "Pajama Stage",
  forest: "Starlight Forest",
  house: "Chiikawa House",
  market: "Yoroi Market",
  onsen: "Kurimanju Onsen",
  cave: "Hachiware Cave",
  bookshop: "Furuhonya Books",
  omurice: "Giant Omurice",
  rice: "White Rice Spring",
  fireworks: "Fireworks Pier",
  cove: "Siren Cove",
  pouch: "Pochette Stall",
  bureau: "Quest Notice",
  reward: "Reward Booth",
  greenhouse: "Starlit Glasshouse",
  camp: "Autumn Campfire",
  sakura: "Sakura Moon Bridge",
  map: "Chiikawa World Map",
};
const PLACES_ZH = {
  meadow: "除草草原",
  ramen: "郎拉面",
  pudding: "布丁山丘",
  stage: "睡衣舞台",
  forest: "星光森林",
  house: "吉伊小屋",
  market: "铠甲集市",
  onsen: "栗子温泉",
  cave: "小八洞穴",
  bookshop: "古本屋书摊",
  omurice: "巨型蛋包饭",
  rice: "无限白米泉",
  fireworks: "烟火祭河岸",
  cove: "人鱼星海湾",
  pouch: "铠甲手工铺",
  bureau: "讨伐任务板",
  reward: "报酬兑换屋",
  greenhouse: "星光花房",
  camp: "金秋营火",
  sakura: "樱花月桥",
  map: "吉伊世界地图",
};
const placeLabel = (id, zh) => (zh ? (PLACES_ZH[id] ?? PLACES[id] ?? id) : (PLACES[id] ?? id));
const PLACE_IDS = [
  "meadow", "ramen", "pudding", "stage", "forest", "house", "market", "onsen",
  "cave", "bookshop", "omurice", "rice", "fireworks", "cove", "pouch", "bureau",
  "reward", "greenhouse", "camp", "sakura",
];
const PLACES_FILE = `${appHome()}/mods/usagi-spaces/places.json`;
const allName = () => shared("sessions.spaces")?.all ?? null;
const placeOf = (name, places, everyName = allName()) => (name === everyName ? "map"
  : PLACE_IDS.includes(places[name]) ? places[name] : PLACE_IDS[[...name].reduce((n, c) => n + c.codePointAt(0), 0) % PLACE_IDS.length]);
const placeFor = (name, places, everyName = allName()) => `mods/usagi-spaces/art/${placeOf(name, places, everyName)}.png`;
const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
function findWhere(node, test) {
  if (node && test(node)) return node;
  for (const child of node?.children ?? []) {
    const found = findWhere(child, test);
    if (found) return found;
  }
  return null;
}

function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}
function keysOf(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  const dirs = new Set(ps.filter((p) => tabs.has(p.tab) && p.cwd).map((p) => p.cwd));
  if (!dirs.size && s.folder) dirs.add(s.folder);
  return [...dirs].map((d) => JSON.stringify([s.machine ?? null, d]));
}
const rowHeight = ({ tree }) => (tree ? 24 : 50);
const where = (s, ps) => JSON.stringify([s.machine ?? null, place(s, ps)]);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
const FALLBACK = 60000;

export function glyph(status) {
  return status === "blocked" || status === "done" ? "●" : "·";
}
export function tone(t, status) {
  return t[status] ?? t.unknown;
}

export default class UsagiSpaces extends View {
  init(_props, cx) {
    this.places = {};
    this.width = null;
    this.git = {};
    this.checked = {};
    this.unsure = new Set();
    this.pending = new Set();
    this.busy = {};
    this.ready = {};
    this.at = {};
    this.watching = new Set();
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    this.machines = [];
    this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]"));
    try { this.fitMem = JSON.parse(localStorage.getItem("fit") ?? "{}") ?? {}; } catch { this.fitMem = {}; }
    if (checking()) return;
    cx.spawn(async (cx) => {
      const text = await readTextFile(PLACES_FILE).catch(() => null);
      try { const parsed = JSON.parse(text); if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) this.places = parsed; } catch {}
      cx.notify();
    });
    this.refreshMachines(cx);
    cx.timer.every(20000, cx => { if (window()?.visible !== false) this.refreshMachines(cx); });
    cx.timer.every(1000, (cx) => this.checkNew(cx));
  }

  checkNew(cx) {
    const win = window();
    if (win?.visible === false) return;
    const sp = spaces();
    const hasNew = sp.some((s) => !this.shown.has(s.id));
    const winActive = win?.active !== false;
    if (!winActive && !hasNew) return;
    const now = Date.now();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, panes(), winActive);
    if (due.size) this.refreshGit(due, cx);
    if (hasNew) cx.notify();
  }

  due(now, sp, ps, winActive = true) {
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    for (const s of sp) for (const k of keysOf(s, ps)) keys.add(k);
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) {
        this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
        if (p.cwd) this.sameRepo(JSON.stringify([spaceOf[p.tab].machine ?? null, p.cwd]), keys).forEach((k) => due.add(k));
      }
    }
    this.busy = busy;
    for (const m of machines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (winActive) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.folded.has(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try {
        const r = await hc(["machine", "ls", "--json"]);
        if (r.code === 0) {
          const next = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary);
          if (JSON.stringify(next) !== JSON.stringify(this.machines)) {
            this.machines = next;
            cx.notify();
          }
        }
      } catch {}
    });
  }

  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        for (const key of keys) await this.check(key, cx);
      }
      const used = new Set(Object.values(this.git).filter(Boolean).map((g) => JSON.parse(g.repo)).filter(([on]) => !on).map(([, repo]) => repo));
      for (const repo of this.watching) if (!used.has(repo)) this.watching.delete(repo);
      this.refreshing = false;
      cx.notify();
    });
  }

  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      const r = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "safe.bareRepository=explicit", "status", "--porcelain=v2", "--branch"], { cwd, on });
      if (r.code !== 0) {
        if (!/not a git repository/i.test(r.stderr)) this.unsure.add(key);
        this.git[key] = null;
        return;
      }
      let topDir = this.git[key]?.top ?? "";
      let repo = this.git[key]?.repoPath ?? "";
      if (!topDir || !repo) {
        const rev = await exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir"], { cwd, on });
        if (rev.code !== 0) {
          this.unsure.add(key);
          this.git[key] ??= null;
          return;
        }
        const revLines = rev.stdout.trim().split(/\r?\n/);
        topDir = (revLines[0] ?? "").trim();
        repo = (revLines[1] ?? revLines[0] ?? "").trim();
      }
      const name = repo.endsWith("/.git") ? base(repo.slice(0, -5)) : base(repo).replace(/\.git$/, "");
      const info = { name, branch: null, ahead: 0, behind: 0, dirty: 0, upstream: false, top: topDir, repoPath: repo, repo: JSON.stringify([on, repo]), linked: repo !== `${topDir}/.git` };
      for (const line of r.stdout.split("\n")) {
        if (line && !line.startsWith("# ")) info.dirty++;
        else if (line.startsWith("# branch.upstream ")) info.upstream = true;
        else if (line.startsWith("# branch.head ")) info.branch = line.slice(14);
        else if (line.startsWith("# branch.ab ")) {
          const [a, b] = line.slice(12).split(" ");
          info.ahead = Math.abs(parseInt(a, 10)) || 0;
          info.behind = Math.abs(parseInt(b, 10)) || 0;
        }
      }
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    this.watching.add(repo);
    cx.spawn(async (cx) => {
      try {
        while (this.watching.has(repo)) {
          await watchFolder(repo);
          const mine = JSON.stringify([null, repo]);
          if (this.watching.has(repo)) this.refreshGit(Object.keys(this.git).filter((k) => this.git[k]?.repo === mine), cx);
        }
      } catch { this.watching.delete(repo); }
    });
  }

  menu(w) {
    openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id: w.id } } });
  }

  ordered(spOpt = null, everyName = undefined) {
    const sp = spOpt ?? spaces(), ps = panes();
    const ready = (w) => this.shown.has(w.id) || where(w, ps) in this.git || Date.now() - (this.born[w.id] ??= Date.now()) > 1500;
    for (const w of sp) if (!this.shown.has(w.id) && ready(w)) this.shown.add(w.id);
    const every = everyName !== undefined ? everyName : allName();
    const list = sp.map((w, i) => ({ w, i, g: this.git[where(w, ps)] ?? null, sum: this.sum(w, ps) })).filter((r) => this.shown.has(r.w.id) && r.w.name !== every);
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [];
    const placed = new Set();
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: null });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      const kids = list.filter((k) => nested(k) && k.g.repo === r.g.repo);
      kids.forEach((k, n) => out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }
    return out;
  }

  grouped(t, collapsed, single, width, ctx = null) {
    const rows = this.ordered(ctx?.sp, ctx?.everyName);
    const draw = (r) => (collapsed ? { el: this.compact(r, t, ctx), h: r.tree ? 0 : 36 }
      : single ? { el: this.slim(r, t, width, ctx), h: H.slim } : { el: this.row(r, t, width, ctx), h: rowHeight(r) });
    const fixed = (el, h) => ({ el, h });
    const remote = [...new Set([...rows.map(r => r.w.machine).filter(Boolean), ...this.machines.map(m => m.name)])].sort();
    const spList = ctx?.sp ?? spaces();
    const loading = m => {
      const l = machines().find(k => k.name === m)?.layout;
      return l === "loading" || (!l && this.machines.some(k => k.name === m && k.state === "connected"))
        || spList.some(s => (s.machine ?? null) === m && !this.shown.has(s.id));
    };
    const zh = ctx ? ctx.zh : isZh();
    const nf = ctx ? ctx.nf : undefined;
    const loadingRow = m => div().id(`machine-loading-${m ?? "local"}`).h(28).flex_none().px(8).text_size(12).text_color(t.dim).child(collapsed ? "…" : (zh ? "加载中…" : "Loading…"));
    if (!remote.length) return loading(null) && !rows.length ? [fixed(loadingRow(null), 28)] : rows.map(draw);
    const machineNames = [null, ...remote];
    return machineNames.flatMap((m) => {
      const mine = rows.filter((r) => (r.w.machine ?? null) === m);
      const machine = this.machines.find(k => k.name === m);
      const connected = !m || machine?.state === "connected";
      const folded = this.folded.has(m);
      const machineLabel = m ?? (zh ? "本机" : "This computer");
      // An omitted machine follows focus; an empty string explicitly means this computer.
      const newSpaceHere = () => run("space.new", { machine: m ?? "" });
      const rawState = machine?.state ? machine.state.replace(/_/g, " ") : "asleep";
      const STATE_ZH = { asleep: "休眠中", disconnected: "已断开", connecting: "连接中", offline: "离线", unreachable: "不可达" };
      const offlineState = zh ? (STATE_ZH[rawState.toLowerCase()] ?? rawState) : rawState;
      const head = h_flex().id(`machine-${m ?? "local"}`).w_full().min_w(0).h(26).flex_none().px(collapsed ? 2 : 8).gap(7).items_center().overflow_hidden().font_family(uiFont("Galmuri9", machineLabel, nf)).text_size(10).line_height(1.15).text_color(t.dim)
        .cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => {
          folded ? this.folded.delete(m) : this.folded.add(m);
          localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
          cx.notify();
        })
        .child(svg(ICON(m ? "server" : "monitor")).size(12).flex_none())
        .when(!collapsed, el => el.child(div().flex_1().min_w(0).truncate().child(machineLabel))
          .when(!connected, el => el.child(div().flex_none().child(offlineState)))
          .when(connected, el => el.child(div().id(`machine-add-${m ?? "local"}`).flex_none().px(4).hover(s => s.bg(t.hover).text_color(t.accent))
            .on_click((_e, cx) => { cx.stop_propagation(); newSpaceHere(); }).child("+")))
          .child(div().size(6).flex_none().bg(connected ? t.ansi2 : t.dim))
          .child(svg(ICON(`chevron-${folded ? "right" : "down"}`)).size(10).flex_none()));
      const empty = h_flex().id(`machine-new-${m ?? "local"}`).w_full().min_w(0).h(28).flex_none().px(8).gap(7).items_center().overflow_hidden()
        .text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.accent))
        .on_click(newSpaceHere)
        .child(svg(ICON("plus")).size(12).flex_none()).when(!collapsed, el => el.child(div().flex_1().min_w(0).truncate().child(zh ? "在此新建空间" : "New space here")));
      return [fixed(head, 26), ...(folded ? [] : mine.length ? mine.map(draw) : [fixed(loading(m) ? loadingRow(m) : empty, 28)])];
    });
  }

  tailParts(g, tree, name, zh = false) {
    if (!g) return null;
    const raw = g.branch ?? "detached";
    const same = (a) => a.toLowerCase() === name.toLowerCase();
    const dispRaw = zh && (raw === "(detached)" || raw === "detached") ? "(游离)" : raw;
    const branch = same(raw) || raw === "master" || raw === "main" ? "" : dispRaw;
    const repo = tree || same(g.name) ? "" : g.name;
    const whereStr = [repo, branch].filter(Boolean).join(" · ");
    return { whereStr, ahead: g.ahead ?? 0, behind: g.behind ?? 0 };
  }

  gitTail(parts, compact, t, nf = undefined) {
    const showWhere = !compact && Boolean(parts.whereStr);
    return h_flex().flex_1().min_w(0).gap(4).justify_end().items_center().overflow_hidden().font_family(uiFont("Galmuri9", parts.whereStr || "a", nf)).text_size(10).line_height(1.15).text_color(t.dim)
      .when(showWhere, (el) => el.child(div().min_w(0).truncate().child(parts.whereStr)))
      .when(parts.ahead > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`↑${parts.ahead}`)))
      .when(parts.behind > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`↓${parts.behind}`)));
  }

  sum(w, ps) {
    const repos = new Map();
    for (const k of keysOf(w, ps)) if (this.git[k]) repos.set(JSON.stringify([w.machine ?? null, this.git[k].top]), this.git[k]);
    const all = [...repos.values()];
    return {
      dirty: all.reduce((n, g) => n + g.dirty, 0),
      ahead: all.reduce((n, g) => n + g.ahead, 0),
      local: all.filter((g) => !g.upstream && g.branch !== "(detached)").length,
    };
  }

  gitLines(sum, t, zh = false, nf = undefined) {
    const line = (color, text) => div().min_w(0).truncate().font_family(uiFont("Galmuri9", text, nf)).text_size(10).line_height(1.15).text_color(color).child(text);
    return [
      sum.dirty > 0 && line(t.ansi3, zh ? `${sum.dirty} 个未提交文件` : `${sum.dirty} uncommitted ${sum.dirty === 1 ? "file" : "files"}`),
      sum.ahead > 0 && line(t.ansi2, zh ? `${sum.ahead} 个未推送提交` : `${sum.ahead} unpushed ${sum.ahead === 1 ? "commit" : "commits"}`),
      sum.local > 0 && line(t.ansi1, zh ? `${sum.local} 个仓库无远程` : `${sum.local} ${sum.local === 1 ? "repo" : "repos"} without a remote`),
    ].filter(Boolean);
  }

  gitCompact(sum, t, zh = false, nf = undefined) {
    if (!sum.dirty && !sum.ahead && !sum.local) return [];
    const noRem = zh ? "无远程" : "no remote";
    return [h_flex().w_full().min_w(0).gap(5).items_center().overflow_hidden().font_family(uiFont("Galmuri9", noRem, nf)).text_size(10).line_height(1.15)
      .when(sum.dirty > 0, (el) => el.child(div().flex_none().text_color(t.ansi3).child(`±${sum.dirty}`)))
      .when(sum.ahead > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`↑${sum.ahead}`)))
      .when(sum.local > 0, (el) => el.child(div().min_w(0).truncate().text_color(t.ansi1).child(noRem)))];
  }

  row({ w, i, g, sum, tree }, t, width, ctx = null) {
    const zh = ctx ? ctx.zh : isZh();
    const nf = ctx ? ctx.nf : undefined;
    const everyName = ctx ? ctx.everyName : allName();
    const on = w.active;
    const compact = width < 236;
    const tile = compact ? 32 : width < 276 ? 38 : 42;
    const padX = compact ? 5 : 6;
    const gapX = compact ? 6 : 7;
    const textW = Math.max(60, width - 24 - (padX * 2 + 4) - (tree ? 30 : tile + gapX));
    const tail = this.tailParts(g, tree, w.name, zh);
    const hasTail = Boolean(tail && (compact ? (tail.ahead > 0 || tail.behind > 0) : (tail.whereStr || tail.ahead > 0 || tail.behind > 0)));
    const pId = placeOf(w.name, this.places, everyName);
    const pl = placeLabel(pId, zh);
    const notes = [
      tail?.whereStr ? `Git: ${tail.whereStr}` : null,
      sum.dirty > 0 ? (zh ? `${sum.dirty} 个未提交文件` : `${sum.dirty} uncommitted ${sum.dirty === 1 ? "file" : "files"}`) : null,
      sum.ahead > 0 ? (zh ? `${sum.ahead} 个未推送提交` : `${sum.ahead} unpushed ${sum.ahead === 1 ? "commit" : "commits"}`) : null,
      sum.local > 0 ? (zh ? `${sum.local} 个仓库无远程` : `${sum.local} ${sum.local === 1 ? "repo" : "repos"} without a remote`) : null,
    ].filter(Boolean);
    const gitFlags = (sum.dirty > 0 ? 1 : 0) + (sum.ahead > 0 ? 1 : 0) + (sum.local > 0 ? 1 : 0);
    const gitEls = compact || gitFlags > 1 ? this.gitCompact(sum, t, zh, nf) : this.gitLines(sum, t, zh, nf);
    return v_flex().relative().id(`space-${w.id}`).w_full().min_w(0).overflow_hidden().px(padX).py(tree ? 2 : 3).min_h(tree ? 24 : compact ? 40 : 48).flex_none().justify_center().border(2)
      .tooltip([`${w.name} · ${pl}`, ...notes].join("\n"))
      .when(on, (el) => el.bg(alpha(t.accent, "14")).border_color(t.accent))
      .when(!on, (el) => el.border_color("#00000000").hover((s) => s.bg(t.hover)))
      .when(this.pressed === i && this.over !== i, (el) => el.opacity(0.5))
      .when(this.pressed !== null && this.over === i && this.pressed !== i, (el) => el.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(this.pressed < i, line => line.bottom(0))
          .when(this.pressed > i, line => line.top(0)),
      ))
      .on_mouse_down("left", () => { this.pressed = i; this.over = i; })
      .on_mouse_move((_e, cx) => {
        const source = spaces()[this.pressed];
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? i : null;
        if (this.pressed !== null && this.over !== over) { this.over = over; cx.notify(); }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed; const over = this.over;
        this.pressed = null; this.over = null;
        if (from !== null && over === i && from !== i) run("space.move", { id: spaces()[from].id, index: i + 1 });
        else if (from === i) run("space.select", { id: w.id });
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex().w_full().min_w(0).gap(gapX).items_center()
          .when(Boolean(tree), el => el.pl(compact ? 14 : 22).child(svg(ICON("branch")).size(12).flex_none().text_color(t.dim)))
          .when(!tree, el => el.child(div().id(`place-${w.id}`).size(tile).flex_none().border(2).border_color(on ? t.accent : alpha(t.border, "80"))
            .child(image(placeFor(w.name, this.places, everyName)).size(tile - 4))))
          .child(v_flex().flex_1().min_w(0).gap(1).overflow_hidden()
            .child(h_flex().w_full().min_w(0).gap(5).items_center().overflow_hidden()
              .when(on, el => el.child(svg(ICON("cursor")).size(10).flex_none().text_color(t.accent)))
              .child(hasTail
                ? div().flex_shrink(1).min_w(36).max_w(Math.max(64, Math.floor(textW * 0.62))).truncate().font_family(uiFont("Galmuri11", w.name, nf)).text_color(t.foreground).child(w.name)
                : div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri11", w.name, nf)).text_color(t.foreground).child(w.name))
              .when(hasTail, el => el.child(this.gitTail(tail, compact, t, nf))))
            .when(!tree, el => el.child(div().min_w(0).truncate().font_family(uiFont("Galmuri9", pl, nf)).text_size(9.5).line_height(1.15).text_color(t.accent).child(pl)))
            .when(!tree, el => el.children(gitEls))),
      );
  }

  slim({ w, g, sum }, t, width, ctx = null) {
    const zh = ctx ? ctx.zh : isZh();
    const nf = ctx ? ctx.nf : undefined;
    const everyName = ctx ? ctx.everyName : allName();
    const on = w.active;
    const compact = width < 236;
    const tile = compact ? 24 : 28;
    const tail = this.tailParts(g, null, w.name, zh);
    const hasTail = Boolean(tail && (compact ? (tail.ahead > 0 || tail.behind > 0) : (tail.whereStr || tail.ahead > 0 || tail.behind > 0)));
    const showLocal = sum.local > 0 && !compact;
    const badgeW = (sum.dirty > 0 ? 28 : 0) + (showLocal ? 58 : 0);
    const textW = Math.max(52, width - 20 - (compact ? 12 : 14) - tile - 16 - badgeW);
    const pId = placeOf(w.name, this.places, everyName);
    const pl = placeLabel(pId, zh);
    const notes = [
      tail?.whereStr ? `Git: ${tail.whereStr}` : null,
      sum.dirty > 0 && (zh ? `${sum.dirty} 个未提交文件` : `${sum.dirty} uncommitted ${sum.dirty === 1 ? "file" : "files"}`),
      sum.ahead > 0 && (zh ? `${sum.ahead} 个未推送提交` : `${sum.ahead} unpushed ${sum.ahead === 1 ? "commit" : "commits"}`),
      sum.local > 0 && (zh ? `${sum.local} 个仓库无远程` : `${sum.local} ${sum.local === 1 ? "repo" : "repos"} without a remote`),
    ].filter(Boolean);
    const noRem = zh ? "无远程" : "no remote";
    const small = (el, txt = "a") => el.flex_none().font_family(uiFont("Galmuri9", txt, nf)).text_size(10).line_height(1.15);
    return h_flex().id(`space-${w.id}`).w_full().min_w(0).h(H.slim).flex_none().px(compact ? 4 : 5).gap(compact ? 5 : 7).items_center().overflow_hidden().border(2)
      .when(on, (el) => el.bg(alpha(t.accent, "14")).border_color(t.accent))
      .when(!on, (el) => el.border_color("#00000000").hover((s) => s.bg(t.hover)))
      .tooltip([`${w.name} · ${pl}`, ...notes].join("\n"))
      .on_click(() => run("space.select", { id: w.id }))
      .on_mouse_down("right", () => this.menu(w))
      .child(div().size(tile).flex_none().border(1).border_color(on ? t.accent : alpha(t.border, "80")).child(image(placeFor(w.name, this.places, everyName)).size(tile - 2)))
      .when(on, (el) => el.child(svg(ICON("cursor")).size(10).flex_none().text_color(t.accent)))
      .child(hasTail
        ? div().flex_shrink(1).min_w(36).max_w(Math.max(56, Math.floor(textW * 0.6))).truncate().font_family(uiFont("Galmuri11", w.name, nf)).text_color(t.foreground).child(w.name)
        : div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri11", w.name, nf)).text_color(t.foreground).child(w.name))
      .when(hasTail, (el) => el.child(this.gitTail(tail, compact, t, nf)))
      .when(sum.dirty > 0, (el) => el.child(small(div()).text_color(t.ansi3).child(`±${sum.dirty}`)))
      .when(showLocal, (el) => el.child(small(div(), noRem).text_color(t.ansi1).child(noRem)));
  }

  fit(items, count, root = layout()) {
    const p = props() ?? {};
    if (checking() || p.fit === false || (count === 1 && !items.length)) return;
    const node = findWhere(root, typeof p.block === "string" ? (n) => n.id === p.block : (n) => n.content?.mod === "usagi-spaces");
    const chrome = 2 * (Number(node?.border?.width) || 0);
    const r = plan(node, count, count === 1 ? fitHeight(items.map((i) => i.h), chrome) : null, this.fitMem);
    if (JSON.stringify(r.mem) !== JSON.stringify(this.fitMem)) {
      this.fitMem = r.mem;
      try { localStorage.setItem("fit", JSON.stringify(r.mem)); } catch {}
    }
    if (r.resize) {
      try { run("layout.resize", r.resize); } catch {}
    }
  }

  spaceStatus(w, ctx = null) {
    const raw = w?.status ?? null;
    if (raw !== "blocked") return raw;
    const settled = ctx ? ctx.settledHelp : shared("usagi.settledHelp");
    if (!settled || !Object.keys(settled).length) return raw;
    const allAg = ctx?.allAgents ?? agents();
    const everyName = ctx ? ctx.everyName : allName();
    const pool = w?.name === everyName ? allAg : allAg.filter((a) => a.space === w?.id);
    let sawSettledBlocked = false;
    let hasWorking = false;
    let hasDone = false;
    for (const a of pool) {
      const tok = settled[a.address];
      const st = a.status === "blocked" && tok != null && (a.seq == null || tok === "*" || String(a.seq) === String(tok)) ? "idle" : a.status;
      if (st === "blocked") return "blocked";
      if (a.status === "blocked" && st !== "blocked") sawSettledBlocked = true;
      if (st === "working") hasWorking = true;
      else if (st === "done") hasDone = true;
    }
    if (!sawSettledBlocked) return raw;
    return hasWorking ? "working" : hasDone ? "done" : "idle";
  }

  compact({ w, tree }, t, ctx = null) {
    if (tree) return div();
    const zh = ctx ? ctx.zh : isZh();
    const everyName = ctx ? ctx.everyName : allName();
    const pId = placeOf(w.name, this.places, everyName);
    const st = this.spaceStatus(w, ctx);
    return div().id(`space-${w.id}`).relative().size(34).flex_none().mx_auto().border(2)
      .border_color(w.active ? t.accent : alpha(t.border, "80")).hover((s) => s.border_color(t.accent))
      .tooltip(`${w.name} · ${placeLabel(pId, zh)}`)
      .on_click(() => run("space.select", { id: w.id }))
      .child(image(placeFor(w.name, this.places, everyName)).size(30).when(!w.active, (el) => el.opacity(0.75)))
      .when(st === "working" || st === "blocked" || st === "done", (el) => el.child(div().absolute().right(0).bottom(0).size(7)
        .bg(tone(t, st)).border(1).border_color(alpha(t.background, ""))));
  }

  allChip(w, t, ctx = null) {
    const zh = ctx ? ctx.zh : isZh();
    const everyName = ctx ? ctx.everyName : allName();
    const name = w?.name ?? everyName;
    const on = Boolean(w?.active);
    const mapName = placeLabel("map", zh);
    const st = this.spaceStatus(w, ctx);
    return h_flex().id(w ? `space-${w.id}` : "space-all-closed").h(22).flex_none().px(4).gap(5).items_center().border(1)
      .border_color(on ? t.accent : alpha(t.border, w ? "80" : "40"))
      .when(on, (el) => el.bg(alpha(t.accent, "14")))
      .hover((s) => s.border_color(t.accent))
      .tooltip(w
        ? (zh ? `${name} · ${mapName}\n在一个列表中查看全部空间的会话` : `${name} · ${mapName}\nEvery space's sessions in one list`)
        : (zh ? `${name} · ${mapName}（已关闭）\n点击重新打开` : `${name} · ${mapName} (closed)\nClick to open it again`))
      .on_click(() => (w ? run("space.select", { id: w.id }) : run("space.new", { name })))
      .when(Boolean(w), (el) => el.on_mouse_down("right", () => this.menu(w)))
      .child(image(placeFor(name, this.places, everyName)).size(16))
      .child(div().text_size(11).text_color(on ? t.accent : w ? t.muted : t.dim).child(name))
      .when(st === "working" || st === "blocked" || st === "done", (el) => el.child(div().size(6).flex_none().bg(tone(t, st))));
  }

  render() {
    const t = theme();
    const prefs = shared("usagi.prefs");
    const zh = prefs?.lang === "zh-CN";
    const nf = Boolean(prefs?.normalFont);
    const root = layout();
    const sideW = find(root, "sidebar")?.size?.px;
    const collapsed = (sideW ?? Infinity) < 160;
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const sp = spaces();
    const ids = new Set(sp.map(p => p.id));
    const prevColors = shared("space.colors") ?? {};
    const kept = Object.fromEntries(Object.entries(prevColors).filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(prevColors).length;
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = c => Object.values(kept).filter(v => v === c).length;
      kept[p.id] = palette.reduce((best, c) => uses(c) < uses(best) ? c : best);
      changed = true;
    }
    if (changed) setShared("space.colors", kept);
    const everyName = allName();
    const every = sp.find((w) => w.name === everyName) ?? null;
    const real = every ? sp.filter((w) => w !== every) : sp;
    const single = real.length === 1;
    const width = this.width ?? ((sideW ?? 292) - 4);
    const hasAll = Boolean(everyName);
    const showAll = !collapsed && hasAll && width >= 200;
    const settledHelp = shared("usagi.settledHelp");
    const allAgents = settledHelp && Object.keys(settledHelp).length ? agents() : null;
    const ctx = { zh, nf, sp, everyName, settledHelp, allAgents };
    const items = [...(collapsed && every ? [{ el: this.compact({ w: every, tree: null }, t, ctx), h: 36 }] : []), ...this.grouped(t, collapsed, single, width, ctx)];
    this.fit(items, real.length, root);
    const spacesTitle = zh ? "空间" : "SPACES";
    const newSpaceTip = zh ? "新建空间" : "New space";
    return v_flex().id("usagi-spaces").size_full().min_h(0).min_w(0).overflow_hidden().text_size(12)
      .on_size_change((size, cx) => { if (Math.abs((this.width ?? -9) - size.width) > 0.5) { this.width = size.width; cx.notify(); } })
      .child(collapsed
        ? h_flex().h(H.header).flex_none().px(4).items_center().justify_center().border_b(2).border_color(alpha(t.border, "60"))
          .child(div().id("space-new").size(22).flex_none().flex().items_center().justify_center().text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.accent))
            .tooltip(newSpaceTip).on_click(() => run("space.new")).child(svg(ICON("plus")).size(12)))
        : h_flex().h(H.header).flex_none().pl(width < 210 ? 6 : 8).pr(5).gap(5).items_center().overflow_hidden().border_b(2).border_color(alpha(t.border, "60"))
          .child(svg(ICON("house")).size(12).flex_none().text_color(t.accent))
          .child(div().flex_none().font_family(uiFont("Galmuri11", spacesTitle, nf)).text_size(11.5).line_height(1.15).text_color(t.accent).child(spacesTitle))
          .child(div().flex_1().min_w(0))
          .when(showAll, (el) => el.child(this.allChip(every, t, ctx)))
          .child(div().id("space-new").size(22).flex_none().flex().items_center().justify_center().text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.accent))
            .tooltip(newSpaceTip).on_click(() => run("space.new")).child(svg(ICON("plus")).size(12))))
      .child(single
        ? v_flex().flex_1().min_h(0).min_w(0).px(collapsed ? 4 : 5).pt(H.padTop).pb(H.padBottom).gap(H.gap).when(collapsed, (el) => el.items_center()).justify_center().overflow_hidden().children(items.map((i) => i.el))
        : collapsed
          ? v_flex().flex_1().min_h(0).min_w(0).px(4).pt(4).pb(4).gap(4).items_center().overflow_y_scrollbar()
            .on_mouse_up("left", (_e, cx) => { this.pressed = null; cx.notify(); })
            .children(items.map((i) => i.el))
          : v_flex().flex_1().min_h(0).min_w(0).px(5).pt(H.padTop).pb(H.padBottom).gap(3).overflow_y_scrollbar().mode("always")
            .on_mouse_up("left", (_e, cx) => { this.pressed = null; cx.notify(); })
            .children(items.map((i) => i.el)));
  }
}
