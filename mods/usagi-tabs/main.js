// Usagi Tabs: pixel inventory tab bar with 18 Usagi/Chiikawa faces, project color bar, smart unnamed titles (names.js),
// "+N" overflow popup, Files/Changes toggles, and cross-platform macOS + Windows session cache paths.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, spaces, panes, terminals, run, openOverlay, closeOverlay, props, theme, window, shared, setShared, layout, settings, appHome, home, readTextFile, exec, checking } from "herdr";
import { character, facePath, entriesFor, canCommitParty, settle, alpha, mix } from "./lib.js";
import { isUnnamed, tabFacts, projectColor, unnamedTip } from "./names.js";

const platform = () => window()?.platform ?? (/^[A-Za-z]:[\\/]/.test(home()) ? "windows" : home().startsWith("/Users/") ? "macos" : "linux");
const JOBS_FILE = `${appHome()}/mods/usagi-party/jobs.json`;
const DATA = () => platform() === "windows" ? `${home()}/AppData/Local/herdr-sessions`
  : platform() === "macos" ? `${home()}/Library/Caches/herdr-sessions`
    : `${home()}/.local/share/herdr-sessions`;
const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const ROOT_AGAIN = 10 * 60000;
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const GAP = 5;
const MORE_W = 58;
const TAB_GUESS = 200;
const STATUS_MARK = { working: "◐", blocked: "!", done: "★" };
const moreListHeight = (n) => Math.min(n, 12) * 40;

export default class UsagiTabs extends View {
  init(_props, cx) {
    if (_props?.overflow) return;
    this.pressed = null;
    this.stripW = null;
    this.tabW = {};
    this.jobs = {};
    this.jobsLoaded = false;
    this.prefsWaitDone = false;
    if (!checking()) cx.timer.after(600, (cx) => { this.prefsWaitDone = true; cx.notify(); });
    cx.spawn(async (cx) => {
      const text = await readTextFile(JOBS_FILE).catch(() => null);
      try { const parsed = JSON.parse(text); if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) this.jobs = parsed; } catch {}
      this.jobsLoaded = true;
      cx.notify();
    });
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}"); } catch { this.panels = {}; }
    this.claude = [];
    this.codex = [];
    this.roots = {};
    this.asking = new Set();
    this.loadSessions(cx);
    cx.timer.every(60000, (cx) => this.loadSessions(cx));
  }

  loadSessions(cx) {
    cx.spawn(async (cx) => {
      const [c, x] = await Promise.all([
        readTextFile(`${DATA()}/claude-list.json`).catch(() => null),
        readTextFile(`${DATA()}/codex-list.json`).catch(() => null),
      ]);
      if (c === this.claudeText && x === this.codexText) return;
      this.claudeText = c;
      this.codexText = x;
      const claude = parse(c)?.sessions, codex = parse(x)?.threads;
      if (Array.isArray(claude)) this.claude = claude;
      if (Array.isArray(codex)) this.codex = codex;
      cx.notify();
    });
  }

  rootOf(machine, cwd, cx) {
    const key = JSON.stringify([machine ?? null, cwd]);
    const known = this.roots[key];
    if ((!known || Date.now() - known.at > ROOT_AGAIN) && !this.asking.has(key) && !checking()) {
      this.asking.add(key);
      cx.spawn(async (cx) => {
        let root = known?.root ?? null;
        try {
          const r = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on: machine ?? null, timeout: 10000 });
          root = r.code === 0 ? r.stdout.trim() || null : null;
        } catch {}
        this.asking.delete(key);
        this.roots[key] = { root, at: Date.now() };
        if (!known || known.root !== root) cx.notify();
      });
    }
    return known?.root;
  }

  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    try { localStorage.setItem("panels", JSON.stringify(this.panels)); } catch {}
  }

  overflowList(t, { tabs }) {
    const row = (x) => h_flex().id(`more-${x.id}`).h(40).px(8).gap(7).items_center().flex_none().cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip(x.tip)
      .on_click(() => { closeOverlay(props().overlay); run("tab.select", { id: x.id }); })
      .child(div().w(4).h(26).flex_none().when(Boolean(x.mark), (el) => el.bg(x.mark)))
      .child(x.face ? image(x.face).size(30).flex_none() : div().size(30).flex_none())
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(x.name))
      .when(Boolean(STATUS_MARK[x.status]), (el) => el.child(div().flex_none().text_color(t[x.status] ?? t.muted).child(STATUS_MARK[x.status])));
    return v_flex().w_full().p(4).bg(t.popover).text_size(12.5)
      .child(div().px(8).pt(4).pb(4).flex_none().font_family("Galmuri9").text_size(10).text_color(t.dim).child(`${tabs.length} more ${tabs.length === 1 ? "tab" : "tabs"}`))
      .child(v_flex().id("more-list").h(moreListHeight(tabs.length)).flex_none().overflow_y_scrollbar().children(tabs.map(row)));
  }

  render(cx) {
    const t = theme();
    if (props()?.overflow) return this.overflowList(t, props().overflow);
    const sp = spaces();
    if (Object.keys(this.tabW).length > 64) {
      const liveTabs = new Set(sp.flatMap((s) => (s.tabs ?? []).map((tb) => tb.id)));
      for (const id of Object.keys(this.tabW)) if (!liveTabs.has(id)) delete this.tabW[id];
    }
    if (Object.keys(this.roots).length > 64) {
      const now = Date.now();
      for (const [k, v] of Object.entries(this.roots)) if (now - (v?.at ?? 0) > ROOT_AGAIN) delete this.roots[k];
    }
    const list = agents();
    const space = sp.find((p) => p.active);
    const shown = space?.tabs ?? [];
    const ps = panes();
    const argvs = new Map(terminals().map((k) => [k.address, k.argv]));
    const machine = space?.machine ?? null;
    const factsOf = (c) => tabFacts(ps.filter((p) => p.tab === c.id), {
      argvOf: (a) => argvs.get(a), rootOf: (cwd) => this.rootOf(machine, cwd, cx),
      claude: this.claude, codex: this.codex, home: machine ? null : home(), machine,
    });
    const prefs = shared("usagi.prefs");
    const stored = shared("usagi.party") ?? {};
    const picks = settle(stored, entriesFor(sp, list), this.jobs, prefs?.protagonist);
    if (canCommitParty(this.jobsLoaded, stored, prefs, this.prefsWaitDone) && JSON.stringify(picks) !== JSON.stringify(stored)) {
      setShared("usagi.party", picks);
    }
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, icon, action, tip) => div().id(id).size(30).flex_none().flex().items_center().justify_center().text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.accent)).when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", stop).on_click(action).child(svg(ICON(icon)).size(16));
    const look = (c) => {
      const program = ps.find((p) => p.tab === c.id && p.program?.agent)?.program ?? ps.find((p) => p.tab === c.id)?.program;
      const facts = factsOf(c);
      const derived = isUnnamed(c) ? facts.name : null;
      const name = derived ? `${c.index} · ${derived.text}` : /^tb\d+$/.test(c.name) ? program?.name ?? "Terminal" : c.name;
      const ch = character(picks[`tab:${c.id}`]);
      const mark = facts.project ? projectColor(facts.project.key, t) : null;
      const tip = [
        ch ? `${name} · ${ch.name} (${ch.role}) "${ch.cry}"` : name,
        derived ? unnamedTip(derived.source) : null,
        facts.project?.name ? `Project: ${facts.project.name}` : null,
      ].filter(Boolean).join("\n");
      return { program, derived, name, ch, mark, tip };
    };
    const item = (c, i) => {
      const { program, derived, name, ch, mark, tip } = look(c);
      const text = c.active ? t.foreground : t.muted;
      const label = derived
        ? h_flex().max_w(170).min_w(0).gap(5).items_center()
          .child(div().flex_none().child(String(c.index)))
          .child(div().min_w(0).truncate().text_color(mix(text, t.background, 0.3)).child(`· ${derived.text}${c.zoomed ? " Z" : ""}`))
        : div().max_w(180).truncate().child(c.zoomed ? `${name} Z` : name);
      return h_flex().id(`tab-${c.id}`).h(40).pl(2).pr(9).gap(7).items_center().flex_none()
        .border(2).border_color(c.active ? t.accent : alpha(t.border, "70")).bg(c.active ? alpha(t.accent, "1c") : alpha(t.background, "6b")).text_color(text)
        .hover((s) => s.bg(t.hover))
        .on_size_change((size, cx) => { if (Math.abs((this.tabW[c.id] ?? -9) - size.width) > 0.5) { this.tabW[c.id] = size.width; cx.notify(); } })
        .tooltip(tip)
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from !== null && from !== i) run("tab.move", { id: shown[from].id, index: space.tabs.findIndex((x) => x.id === c.id) + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(mark) || Boolean(ch), (el) => el.child(h_flex().flex_none().gap(3).items_center()
          .when(Boolean(mark), (g) => g.child(div().w(4).h(28).flex_none().bg(mark).border_t(1).border_color("#ffffff59")))
          .when(Boolean(ch), (g) => g.child(div().size(32).flex_none().child(image(facePath(ch)).size(32).when(!c.active, (img) => img.opacity(0.8)))))))
        .when(!ch && Boolean(program?.icon), (el) => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
        .when(c.active, (el) => el.child(svg(ICON("cursor")).size(10).flex_none().text_color(t.accent)))
        .child(label)
        .when(c.status === "working", (el) => el.child(div().flex_none().text_color(t.working).frames(["◐", "◓", "◑", "◒"], 160)))
        .when(c.status === "blocked", (el) => el.child(div().flex_none().text_color(t.blocked).frames(["!", " "], 400)))
        .when(c.status === "done", (el) => el.child(div().flex_none().text_color(t.done).child("★")))
        .when(c.active, (el) => el.child(div().id(`close-${c.id}`).text_color(t.dim).hover((s) => s.text_color(t.blocked)).on_mouse_down("left", stop)
          .on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg(ICON("close")).size(12))));
    };
    const root = layout(), sidebar = find(root, "sidebar"), w = window();
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(10, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 8;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    this.syncPanel(space, panel, body, enabled);
    const panelButton = (id, label, icon) => {
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(`panel-${id}`).h(30).px(9).gap(6).flex_shrink(1).min_w(38).overflow_hidden().items_center().tooltip(label)
        .border(2).border_color(on ? t.accent : alpha(t.border, "70")).bg(on ? t.selected : alpha(t.background, "6b")).text_color(on ? t.foreground : t.muted)
        .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click(() => {
          if (on) run("layout.hide", { id: "panel" });
          else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
        }).child(svg(icon).size(16).flex_none().text_color(t.accent)).child(div().min_w(0).truncate().child(label));
    };
    const width = (c) => this.tabW[c.id] ?? TAB_GUESS;
    const total = shown.reduce((n, c) => n + width(c), 0) + GAP * Math.max(0, shown.length - 1);
    let fits = shown.map((_c, i) => i);
    if (this.stripW != null && total > this.stripW + 0.5) {
      const room = this.stripW - MORE_W - GAP;
      const at = shown.findIndex((c) => c.active);
      const keep = new Set(at >= 0 ? [at] : []);
      let used = at >= 0 ? width(shown[at]) : -GAP;
      for (let i = 0; i < shown.length; i++) {
        if (keep.has(i)) continue;
        if (used + GAP + width(shown[i]) > room) break;
        used += GAP + width(shown[i]);
        keep.add(i);
      }
      fits = [...keep].sort((a, b) => a - b);
    }
    const left = shown.filter((_c, i) => !fits.includes(i));
    const loudest = ["blocked", "done", "working"].find((s) => left.some((c) => c.status === s));
    const openMore = () => openOverlay({
      mod: "usagi-tabs", kind: "popup", width: 300, height: 38 + moreListHeight(left.length),
      props: { overflow: { tabs: left.map((c) => {
        const l = look(c);
        return { id: c.id, name: c.zoomed ? `${l.name} Z` : l.name, tip: l.tip, face: l.ch ? facePath(l.ch) : null, mark: l.mark, status: c.status };
      }) } },
    });
    const more = () => h_flex().id("tab-more").h(40).w(MORE_W).flex_none().gap(4).items_center().justify_center()
      .border(2).border_color(loudest === "blocked" ? t.blocked : alpha(t.border, "70")).bg(alpha(t.background, "6b")).text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.accent))
      .tooltip(`${left.length} more ${left.length === 1 ? "tab" : "tabs"}: click to pick one`)
      .on_mouse_down("left", stop)
      .on_click(() => openMore())
      .child(div().child(`+${left.length}`))
      .child(loudest ? div().text_color(t[loudest]).child(STATUS_MARK[loudest]) : svg(ICON("chevron-down")).size(12).flex_none());
    return h_flex().size_full().min_w(0).pr(6).pl(lightsPadding).gap(5).items_center().text_size(12)
      .on_mouse_up("left", () => { this.pressed = null; })
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(GAP).overflow_hidden()
        .on_size_change((size, cx) => { if (Math.abs((this.stripW ?? -9) - size.width) > 0.5) { this.stripW = size.width; cx.notify(); } })
        .children(fits.map((i) => item(shown[i], i)))
        .when(left.length > 0, (el) => el.child(more())))
      .child(button("tab-new", "plus", () => openOverlay({ mod: "usagi-new-menu", kind: "popup", width: 250, height: 560 }), "New tab"))
      .when(enabled.includes("files"), (el) => el.child(panelButton("files", "Files", ICON("grimoire"))))
      .when(enabled.includes("changes"), (el) => el.child(panelButton("changes", "Changes", ICON("quill"))))
      .when(w?.buttons, (el) => el.child(div().w(6))
        .child(button("minimize", "win-min", () => run("window.minimize")))
        .child(button("maximize", w.maximized ? "win-restore" : "win-max", () => run("window.maximize")))
        .child(button("close-window", "win-close", () => run("window.close"))));
  }
}
