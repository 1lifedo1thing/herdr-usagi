// The right-click menu and the questions the Claude and Codex session panels open. Props are
// {menu: {title, groups: [{label, items: [{label, note, action}]}]}} or
// {confirm: {heading, body, hint, actions: [{label, primary, action}]}}.
// An action is data, so it travels in props:
//   {tab: tab.new args, key?}          open it (in the space of session `key`, as the panels do)
//   {assign: {key, space}}             sort session `key` into a space (null: back to its words)
//   {focus: pane}                      go to the tab that has the session open
//   {request: {panel, id, account?, alone?}}  hand the opening back to that panel (a main
//                 session opens with its panes in steps, which a closed menu can't wait for)
//   {confirm: …}                       ask first, in a dialog
//   {toCodex: {path, cwd, title, perm, account, home}}   hand a Claude session to its Codex pair
//   {toClaude: {thread, bypass, account}}                hand a Codex thread to its Claude pair
//                 (bridge.py: the first move makes the pair, later ones reopen it with what's new)
//   {hide: {key, id, hidden}}          hide it from its panel, or show it again (a shared list)
//   {resetPass: {account}}             spend one Codex "Full reset" pass (after a confirm), then refresh the gauges
//   {forget: {kind, id, home, title}}  delete a session (after a confirm): forget.py, then it leaves every list
//                 (Claude: to the Recycle Bin; Codex: `codex delete`, for good)

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, run, spaces, theme, props, openOverlay, closeOverlay, notify, appHome, home, shared, setShared, window } from "herdr";

const platform = () => window()?.platform ?? (/^[A-Za-z]:[\\/]/.test(home()) ? "windows" : home().startsWith("/Users/") ? "macos" : "linux");
const PY_BIN = () => (platform() === "windows" ? "python" : "python3");
const NORMAL_FONT = () => (platform() === "windows" ? "Segoe UI" : platform() === "macos" ? ".SystemUIFont" : "sans-serif");
const isUsagiZh = () => shared("layout") === "usagi-pixel" && shared("usagi.prefs")?.lang === "zh-CN";

// The session panels' spaces (see claude-sessions/main.js): a session opens in its space.
const SPACES = "sessions.spaces";
const ASSIGN = "sessions.space.assign";
const sortedSpaces = () => shared(SPACES)?.spaces ?? [];
// Deleted sessions ("claude:<id>" | "codex:<id>"): the panels and the search leave them out at
// once, before their next refresh.
const DELETED = "sessions.deleted";
const spaceOf = (key) => (shared(ASSIGN) ?? {})[key] ?? shared(SPACES)?.map?.[key] ?? null;
function openTab(tab, key) {
  const name = key ? spaceOf(key) : null;
  const sp = name && spaces().find((p) => p.name === name);
  if (sp) return run("tab.new", { ...tab, space: sp.id });
  if (name && sortedSpaces().some((s) => s.name === name)) return run("space.new", { name, folder: tab.folder, tab: tab.name, argv: tab.argv });
  return run("tab.new", tab);
}

// Codex under another account reads this account's threads from its databases.
function codexArgv(account, home, thread, verb = "resume", model = null) {
  const argv = [account.cmd, verb, thread];
  if (!account.main) argv.push("-c", `sqlite_home=${home.replace(/\\/g, "/")}`);
  if (model) argv.push("-m", model);
  return argv;
}

const PY = ["-X", "utf8"];

export default class SessionMenu extends View {
  init() {
    this.busy = null;
  }

  done() {
    closeOverlay(props().overlay);
  }

  act(action, cx) {
    if (!action) return this.done();
    if (action.tab) {
      this.done();
      return openTab(action.tab, action.key);
    }
    if (action.assign) {
      const { key, space } = action.assign;
      const picks = { ...(shared(ASSIGN) ?? {}) };
      if (space) picks[key] = space;
      else delete picks[key];
      setShared(ASSIGN, picks);
      return this.done();
    }
    if (action.focus) {
      this.done();
      return run("pane.focus", { pane: action.focus });
    }
    if (action.request) {
      const { panel, ...req } = action.request;
      this.done();
      setShared(`sessions.request.${panel}`, { what: "open", ...req, at: Date.now() });
      return run(`${panel}-sessions.request`);
    }
    if (action.hide) {
      const { key, id, hidden } = action.hide;
      const ids = new Set(shared(key) ?? []);
      hidden ? ids.add(id) : ids.delete(id);
      setShared(key, [...ids]);
      return this.done();
    }
    if (action.confirm) {
      this.done();
      const rows = Math.ceil((action.confirm.body.length + action.confirm.hint.length) / 46);
      return openOverlay({ mod: "session-menu", kind: "dialog", width: 420, height: 150 + rows * 19, props: { confirm: action.confirm } });
    }
    const zh = isUsagiZh();
    if (action.toCodex) return this.work(cx, zh ? "正在转交 Codex…" : "Handing over to Codex…", zh ? "转交失败" : "Couldn't hand over", async () => ({ tab: await this.toCodex(action.toCodex) }));
    if (action.toClaude) return this.work(cx, zh ? "正在准备转交 Claude…" : "Preparing the handover to Claude…", zh ? "转交失败" : "Couldn't hand over", async () => ({ tab: await this.toClaude(action.toClaude) }));
    if (action.resetPass) return this.work(cx, zh ? "正在使用重置券…" : "Using a reset pass…", zh ? "无法使用重置券" : "Couldn't use the reset pass", () => this.resetPass(action.resetPass));
    if (action.forget) return this.work(cx, zh ? "正在删除…" : "Deleting…", zh ? "删除失败" : "Couldn't delete", () => this.forget(action.forget));
  }

  // Deletes it, then takes it out of the lists, the hidden lists and the space picks.
  async forget({ kind, id, home, title }) {
    const zh = isUsagiZh();
    await this.python("session-menu/forget.py", kind === "codex" ? [kind, id, home] : [kind, id]);
    const key = `${kind}:${id}`;
    setShared(DELETED, [...(shared(DELETED) ?? []).filter((k) => k !== key), key].slice(-300));
    for (const [list, item] of [["sessions.hidden.herdr", key], [`sessions.hidden.${kind}`, id]]) {
      const ids = shared(list) ?? [];
      if (ids.includes(item)) setShared(list, ids.filter((x) => x !== item));
    }
    const picks = shared(ASSIGN) ?? {};
    if (key in picks) {
      const { [key]: _gone, ...rest } = picks;
      setShared(ASSIGN, rest);
    }
    const where = kind === "claude"
      ? (platform() === "macos" ? (zh ? "会话记录已移入废纸篓。" : "Its conversation is in the Trash.") : (zh ? "会话记录已移入回收站。" : "Its conversation is in the Recycle Bin."))
      : (zh ? "Codex 已永久删除该记录。" : "Codex deleted it.");
    return { notice: { title: zh ? "已删除" : "Deleted", body: `${title || (zh ? "（无标题）" : "(untitled)")} · ${where}`, level: "success", timeout: 8000 } };
  }

  // Shows what's happening, then closes. The job returns what to do next: open a tab, say
  // something, or tell another mod (`<mod>.<command>`). A failure becomes a notification.
  work(cx, label, failure, job) {
    if (this.busy) return;
    this.busy = label;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const next = await job();
        if (next?.tab) run("tab.new", next.tab);
        if (next?.notice) notify(next.notice);
        if (next?.command) run(next.command);
      } catch (e) {
        notify({ title: failure, body: String(e?.message ?? e), level: "error", timeout: 12000 });
      }
      this.done();
    });
  }

  async resetPass({ account }) {
    const zh = isUsagiZh();
    const r = await this.python("usage-gauge/reset.py", [account]);
    const said = {
      reset: { title: zh ? `已重置 ${account} 的额度` : `Reset ${account}'s limit`, body: zh ? `剩余重置券：${r.left}` : `Reset passes left: ${r.left}`, level: "success" },
      nothingToReset: { title: zh ? "无需重置" : "Nothing to reset", body: zh ? "未消耗重置券。" : "No reset pass was used.", level: "info" },
      noCredit: { title: zh ? "没有可用的重置券" : "No reset passes left", body: account, level: "warning" },
      alreadyRedeemed: { title: zh ? "该重置券已使用过" : "That pass was already used", body: zh ? "请刷新用量条查看。" : "Refresh the gauge to check.", level: "warning" },
    }[r.outcome] ?? { title: zh ? `结果：${r.outcome}` : `Result: ${r.outcome}`, level: "info" };
    return { notice: { ...said, timeout: 10000 }, command: "usage-gauge.refresh" };
  }

  async python(script, args) {
    const r = await exec(PY_BIN(), [...PY, `${appHome()}/mods/${script}`, ...args]);
    if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").at(-1) || `${script} exited with ${r.code}`);
    return JSON.parse(r.stdout);
  }

  // The pair's Codex thread (made by Codex's own importer the first time), with what Claude did
  // since the last move as its first message.
  async toCodex({ path, cwd, title, perm, account, home }) {
    const r = await this.python("session-menu/bridge.py", ["to-codex", path, cwd, title]);
    const argv = codexArgv(account, home, r.thread, "resume", account.main ? null : account.best);
    if (r.prompt) argv.splice(3, 0, r.prompt);
    if (perm === "bypassPermissions") argv.push("-s", "danger-full-access", "-a", "never");
    return { name: `${r.title} · ${account.name}`, folder: r.cwd, argv };
  }

  // The pair's Claude session (a new one with a fixed id the first time), with what Codex did
  // since the last move as its first message.
  async toClaude({ thread, bypass, account }) {
    const r = await this.python("session-menu/bridge.py", ["to-claude", thread, account.config]);
    const argv = r.mode === "new" ? [account.cmd, "--session-id", r.session] : [account.cmd, "--resume", r.path];
    if (bypass) argv.push("--dangerously-skip-permissions");
    if (r.prompt) argv.push(r.prompt);
    return { name: `${r.title} · ${account.name}`, folder: r.cwd, argv };
  }

  menu(t, m) {
    const zh = isUsagiZh();
    if (this.busy) {
      return h_flex().size_full().p(14).gap(10).items_center().bg(t.popover).when(zh, (el) => el.font_family(NORMAL_FONT())).text_size(12.8).text_color(t.muted)
        .child(svg("mods/workspace-chrome/spinner.svg").size(14).flex_none().text_color(t.working).spin(900))
        .child(div().child(this.busy));
    }
    const row = (item, id) => h_flex()
      .id(id)
      .h(32)
      .px(8)
      .gap(8)
      .rounded(7)
      .items_center()
      .cursor_pointer()
      .text_color(t.foreground)
      .hover((el) => el.bg(t.hover))
      .on_click((_e, cx) => this.act(item.action, cx))
      .child(div().flex_none().font_medium().child(item.label))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(item.note ?? ""));
    return v_flex()
      .w_full()
      .p(5)
      .bg(t.popover)
      .when(zh, (el) => el.font_family(NORMAL_FONT()))
      .text_size(12.8)
      .child(div().px(8).pt(4).pb(4).text_size(11).text_color(t.dim).truncate().child(m.title))
      .children(m.groups.flatMap((g, gi) => [
        div().px(8).pt(8).pb(2).text_size(11).font_medium().text_color(t.muted).child(g.label),
        ...g.items.map((item, ii) => row(item, `sm-${gi}-${ii}`)),
      ]));
  }

  confirm(t, c) {
    const zh = isUsagiZh();
    const button = (a, i) => div()
      .id(`sm-c-${i}`)
      .h(30)
      .px(12)
      .rounded(7)
      .flex()
      .items_center()
      .text_size(12.5)
      .font_medium()
      .cursor_pointer()
      .bg(a.danger ? (t.blocked ?? t.solid) : a.primary ? t.solid : t.raised)
      .text_color(a.primary || a.danger ? t.solid_foreground : t.foreground)
      .when(!a.primary, (el) => el.hover((el) => el.bg(t.hover)))
      .on_click((_e, cx) => this.act(a.action, cx))
      .child(a.label);
    return v_flex()
      .size_full()
      .p(18)
      .gap(10)
      .bg(t.popover)
      .when(zh, (el) => el.font_family(NORMAL_FONT()))
      .text_size(13)
      .text_color(t.foreground)
      .child(div().font_semibold().child(c.heading))
      .child(div().text_color(t.muted).child(c.body))
      .child(div().text_size(12).text_color(t.dim).child(c.hint))
      .child(div().flex_1())
      .child(h_flex().gap(8).justify_end().children(c.actions.map(button)));
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    // A job started from a dialog (Delete, a reset pass) shows its spinner there too.
    if (this.busy) return this.menu(t, null);
    if (p.confirm) return this.confirm(t, p.confirm);
    if (p.menu) return this.menu(t, p.menu);
    return div();
  }
}
