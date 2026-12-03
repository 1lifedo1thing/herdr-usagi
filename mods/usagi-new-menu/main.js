// Usagi New Menu: + menu listing Claude Code and Codex once per account in usage-gauge's ★ roomiest order,
// with crisp pixel vendor icons.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, spaces, panes, knownAgents, run, openOverlay, closeOverlay, props, window, keys, shared, setShared, checking } from "herdr";
import { agentRows, MOST_LEFT } from "./accounts.js";

const KNOWN = "new-menu.agents";
const PIXEL_ICON = {
  claude: "mods/usagi-chrome/icons/agents/claude.svg",
  codex: "mods/usagi-chrome/icons/agents/codex.svg",
  antigravity: "mods/usagi-chrome/icons/agents/antigravity.svg",
  gemini: "mods/usagi-chrome/icons/agents/gemini.svg",
  pi: "mods/usagi-chrome/icons/agents/pi.svg",
  grok: "mods/usagi-chrome/icons/agents/grok.svg",
  cursor: "mods/usagi-chrome/icons/agents/cursor.svg",
  copilot: "mods/usagi-chrome/icons/agents/copilot.svg",
  opencode: "mods/usagi-chrome/icons/agents/opencode.svg",
  amp: "mods/usagi-chrome/icons/agents/amp.svg",
  kimi: "mods/usagi-chrome/icons/agents/kimi.svg",
  kiro: "mods/usagi-chrome/icons/agents/kiro.svg",
  "dsh-tui": "mods/usagi-chrome/icons/agents/dsh-tui.svg",
  crush: "mods/usagi-chrome/icons/agents/crush.svg",
  goose: "mods/usagi-chrome/icons/agents/goose.svg",
  hermes: "mods/usagi-chrome/icons/agents/hermes.svg",
  omp: "mods/usagi-chrome/icons/agents/omp.svg",
  pig: "mods/usagi-chrome/icons/agents/pig.svg",
  qoder: "mods/usagi-chrome/icons/agents/qoder.svg",
};

const SAMPLE = {
  agents: [
    { key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false, run: ["claude"], installed: true },
    { key: "codex", name: "Codex", icon: "icons/codex.svg", tint: true, run: ["codex", "--no-daemon"], installed: true },
  ],
  accounts: { claude: [{ name: "claude", cmd: "claude", main: true }, { name: "claude2", cmd: "claude2" }], codex: [{ name: "codex", cmd: "codex", main: true }, { name: "codex2", cmd: "codex2" }] },
  best: { claude: { name: "claude2", used: 70, left: 30, why: "claude2: 30% left resets in 3h — spend it first", tag: "spend first", order: ["claude2", "claude"] }, codex: null },
};

function shortcut(name) {
  const k = keys().find(b => b.section === "global" && b.action === name);
  if (!k?.keys.trim()) return "";
  const mac = window()?.platform === "macos";
  const names = mac ? { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘", fn: "fn" } : { ctrl: "Ctrl", alt: "Alt", shift: "Shift", cmd: "Super", fn: "Fn" };
  const alias = { secondary: mac ? "cmd" : "ctrl", super: "cmd", win: "cmd" };
  return k.keys.trim().split(/\s+/).map(stroke => {
    const parts = stroke.split("-");
    let key = parts.pop();
    if (key === "") { key = "-"; parts.pop(); }
    const held = new Set(parts.map(m => alias[m.toLowerCase()] ?? m.toLowerCase()));
    if (/^[A-Z]$/.test(key)) held.add("shift");
    const label = key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1).toLowerCase();
    return [...Object.keys(names).filter(m => held.has(m)).map(m => names[m]), label].join(mac ? "" : "+");
  }).join(" ");
}

export default class UsagiNewMenu extends View {
  init(_props, cx) {
    const machine = spaces().find(s => s.active)?.machine;
    const where = machine ?? "";
    this.agents = shared(KNOWN)?.[where] ?? [];
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (checking()) {
      this.agents = SAMPLE.agents;
      this.sample = SAMPLE;
      return;
    }
    cx.spawn(async cx => {
      try {
        this.agents = await knownAgents({ on: machine });
        setShared(KNOWN, { ...shared(KNOWN), [where]: this.agents });
      } catch { this.failed = true; }
      cx.notify();
    });
  }

  row(id, icon, name, action, hint = "", enabled = true, note = null, tip = null) {
    const t = theme();
    return h_flex().id(id).h(31).px(9).gap(10).rounded(0).items_center().flex_none()
      .text_color(enabled ? t.foreground : t.dim).when(enabled, el => el.hover(s => s.bg(t.selected)))
      .when(Boolean(tip), el => el.tooltip(tip))
      .on_click(() => { if (enabled) { closeOverlay(props().overlay); action(); } })
      .child(icon).child(div().flex_1().min_w(0).truncate().child(name))
      .when(Boolean(note), el => el.child(div().flex_none().px(4).border(1).border_color(t.accent).font_family("Galmuri9").text_size(10).text_color(t.accent).child(note)))
      .child(div().flex_none().font_family("Galmuri9").text_size(10).text_color(t.dim).child(hint));
  }

  render() {
    const t = theme();
    const space = spaces().find(s => s.active);
    const installed = this.agents.filter(a => a.installed);
    const choices = this.failed ? installed : [...installed, ...this.agents.filter(a => !a.installed).slice(0, 2)];
    const accounts = space?.machine ? null : this.sample?.accounts ?? { claude: shared("sessions.claude")?.accounts, codex: shared("sessions.codex")?.accounts };
    const rows = agentRows(choices, accounts, this.sample?.best ?? shared("usage.roomiest"));
    const startable = rows.filter(r => r.installed);
    const start = (r) => run("tab.new", { name: r.tab, space: space?.id, argv: r.run });
    const tipOf = (r) => (r.account ? `${r.agent} · ${r.account}${r.most ? `\n${r.why ?? "Most left: start new work here"}` : ""}` : null);
    const iconOf = (r) => {
      const baseKey = String(r.key ?? "").split(":")[0].toLowerCase();
      const px = PIXEL_ICON[baseKey];
      if (px) return image(px).size(16).flex_none();
      return r.tint ? svg(r.icon).size(14).text_color(t.foreground) : image(r.icon).size(14);
    };
    return v_flex().min_h(0).w_full().h(Math.min(539, 167 + Math.max(1, rows.length + (this.failed ? 1 : 0)) * 31)).bg(t.popover).p(5).text_size(12)
      .id("new-menu").track_focus(this.handle)
      .on_key_down((e) => {
        if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
        const r = /^[1-9]$/.test(e.key) ? startable[Number(e.key) - 1] : null;
        if (!r) return;
        closeOverlay(props().overlay);
        start(r);
      })
      .child(this.row("terminal", image("mods/usagi-chrome/icons/agents/shell.svg").size(16).flex_none(), "Terminal", () => run("tab.new", { space: space?.id }), shortcut("tab.new")))
      .child(div().px(9).pt(8).pb(4).font_family("Galmuri9").text_size(10).text_color(t.dim).child("Start an agent"))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar()
        .children(rows.map((r) => {
          const n = startable.indexOf(r);
          return this.row(r.key, iconOf(r), r.name,
            () => start(r), r.installed ? (n >= 0 && n < 9 ? String(n + 1) : "") : "not installed", r.installed, r.most ? r.note ?? MOST_LEFT : null, tipOf(r));
        }))
        .when(this.failed || this.agents.length === 0, el => el.child(div().px(9).py(6).text_color(t.dim).child(this.failed ? "Could not check installed agents" : "Checking installed agents…"))))
      .child(div().h(1).mx(4).my(5).bg(t.border))
      .child(this.row("space", svg("mods/usagi-chrome/icons/plus.svg").size(14).text_color(t.accent), "New space", () => run("space.new"), shortcut("space.new")))
      .child(this.row("worktree", svg("mods/usagi-chrome/icons/branch.svg").size(14).text_color(t.muted), "New worktree…", () => openOverlay({ mod: "worktree", kind: "dialog", width: 460, height: 280, props: { space: space?.id, folder: panes().find(p => p.focused)?.cwd, action: "new" } }), "", Boolean(space)))
      .child(this.row("worktree-open", svg("mods/usagi-chrome/icons/branch.svg").size(14).text_color(t.muted), "Open worktree…", () => openOverlay({ mod: "worktree", kind: "dialog", width: 560, height: 480, props: { space: space?.id, folder: panes().find(p => p.focused)?.cwd, action: "open" } }), "", Boolean(space)));
  }
}
