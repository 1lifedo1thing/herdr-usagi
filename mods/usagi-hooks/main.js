// Usagi Hooks:
//   props.watch === true (0px always-mounted slot): loads Usagi prefs from settings.json, watches hooks.jsonl
//       via watchFolder() + readTextFile(), merges zero-config screen hook events from usagi-party, and publishes
//       shared("usagi.hooks").
//   props.detail || props.overlay (dialog mode): Usagi-themed 16-bit JRPG Hook Log Detail Popup displaying full
//       hook metadata and scrollable/selectable normal-font logs with 1-click Copy Log & Copy JSON buttons.
//   default (visible [Hooks] tab in History stack): clean list of triggered Hook records linked to each SQUAD
//       character/window, with a right-side pixel log button opening the Hook Log Detail Popup.
import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex, Editor, EditorState } from "gpui-base";
import { agents, panes, spaces, terminals, appHome, home, readTextFile, watchFolder, run, theme, shared, setShared, props, layout, openOverlay, closeOverlay, checking, window } from "herdr";
import { MAX_RECENT, parseHookLines, reduceHooks, formatHookLog, formatTimestamp, normalizePrefs, hasBottomPanel, DEFAULT_PREFS } from "./logic.js";
import { charMetaFor } from "./roster-data.js";
import { DISMISSED_HELP_KEY, markHelpDismissed } from "./help-dismiss.js";

const platform = () => window()?.platform ?? (/^[A-Za-z]:[\\/]/.test(home()) ? "windows" : home().startsWith("/Users/") ? "macos" : "linux");
const NORMAL_FONT = () => (platform() === "windows" ? "Segoe UI" : platform() === "macos" ? ".SystemUIFont" : "sans-serif");
const HAS_CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
const uiFont = (pixel, text = "") => (shared("usagi.prefs")?.normalFont || HAS_CJK.test(String(text)) ? NORMAL_FONT() : pixel);
const DATA = () => platform() === "windows" ? `${home()}/AppData/Local/herdr-sessions`
  : platform() === "macos" ? `${home()}/Library/Caches/herdr-sessions`
    : `${home()}/.local/share/herdr-sessions`;
const HOOKS_LOG = () => `${DATA()}/hooks.jsonl`;
const SETTINGS_FILE = () => `${appHome()}/settings.json`;
const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;
const mix = (a, b, k) => {
  const ch = (c, i) => parseInt(String(c).slice(1 + i * 2, 3 + i * 2), 16) || 0;
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - k) + ch(b, i) * k).toString(16).padStart(2, "0")).join("")}`;
};
const RECT = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
const pad = (n) => String(n).padStart(2, "0");
const clock = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const currentLang = () => (shared("usagi.prefs")?.lang === "zh-CN" ? "zh-CN" : "en");
const leadId = () => shared("usagi.prefs")?.protagonist ?? DEFAULT_PREFS.protagonist;

const EVENT_ZH = {
  Stop: "结束检查",
  PreToolUse: "工具前",
  PostToolUse: "工具后",
  SessionStart: "会话启动",
  UserPromptSubmit: "发送提问",
  PermissionRequest: "权限审批",
  StopFailure: "异常中止",
};

const STATUS_STYLE = {
  running: { en: "⚡ Firing", zh: "⚡ 触发中", color: "#ffd35a", bg: "#ffd35a1e" },
  blocked: { en: "! Blocked", zh: "! 被拦截", color: "#ff6b7f", bg: "#ff6b7f22" },
  error: { en: "! Error", zh: "! 报错", color: "#ff6b7f", bg: "#ff6b7f22" },
  allow: { en: "✦ Passed", zh: "✦ 已放行", color: "#7fe0b8", bg: "#7fe0b81c" },
};

const STR = {
  en: {
    unknownWin: "Unknown window",
    noLogsTitle: "No hook logs yet",
    noLogsHint: "When a window fires a hook, click its right-side log button to inspect and copy.",
    noEventsTitle: "No hook events yet",
    noEventsHint: "Triggered hooks will appear here automatically.",
    event: "Event",
    time: "Time",
    duration: "Duration",
    exit: "Exit",
    copyLog: "Copy Log",
    copyJson: "Copy JSON",
    goWin: "Go to terminal",
    popupHint: "Selectable · Esc close",
    copiedLog: "✓ Copied log to clipboard",
    copiedJson: "✓ Copied JSON to clipboard",
    copyFail: (m) => `Copy failed: ${m}`,
    logBtnTip: "View & copy hook log",
    tipWindow: "SQUAD window",
    tipStatus: "Status",
    tipDetail: "Detail",
    tipLive: "Click row to focus window · Click right button to view & copy log",
    tipClosed: "Click right button to view & copy log",
  },
  "zh-CN": {
    unknownWin: "未知窗口",
    noLogsTitle: "暂无 Hook 触发日志",
    noLogsHint: "当窗口触发 Hook 后，点击记录右侧日志按钮即可查看与复制",
    noEventsTitle: "暂无 Hook 触发记录",
    noEventsHint: "当窗口触发 Hook 时会自动显示在这里",
    event: "事件",
    time: "时间",
    duration: "耗时",
    exit: "退出码",
    copyLog: "复制日志",
    copyJson: "复制 JSON",
    goWin: "跳转窗口",
    popupHint: "可划选文本 · Esc 关闭",
    copiedLog: "✓ 已复制日志到剪贴板",
    copiedJson: "✓ 已复制 JSON 到剪贴板",
    copyFail: (m) => `复制失败: ${m}`,
    logBtnTip: "查看 Hook 触发日志 · 可复制",
    tipWindow: "所属小队窗口",
    tipStatus: "状态",
    tipDetail: "说明",
    tipLive: "点击本行跳转到该乌萨奇窗口 · 点击右侧按钮查看并复制日志",
    tipClosed: "点击右侧按钮查看并复制日志",
  },
};

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

export default class UsagiHooks extends View {
  init(_props, cx) {
    this.alive = true;
    this.rawText = null;
    this.rawEvents = [];
    this.screenHistory = new Map();
    this.expiryGen = 0;
    this.lastPublished = null;
    this.lastScreenSig = null;
    this.copyNote = null;
    this.copyGen = 0;
    this.logEditor = null;
    this.lastLogText = null;
    if (props()?.detail || props()?.overlay) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      if (!checking()) {
        const initEv = props()?.detail ?? shared("usagi.hooks")?.recent?.[0] ?? null;
        const initWho = props()?.who ?? (initEv ? this.whoFor(initEv.terminal, this.squadMembers()) : null);
        const initPlain = initEv ? formatHookLog(initEv, initWho, currentLang()).plain : "";
        this.lastLogText = initPlain;
        this.logEditor = EditorState.new({
          language: "text",
          value: initPlain,
          font_family: NORMAL_FONT(),
          font_size: 12.5,
          line_numbers: false,
          folding: false,
          readonly: true,
          soft_wrap: true,
        });
        cx.timer.after(200, () => { if (this.alive) this.handle.focus(); });
      }
      return;
    }
    if (checking()) return;
    if (!props()?.watch) return;
    cx.spawn(async (cx) => {
      await this.loadPrefs();
      await this.loadLog(cx);
      this.watchLoop(cx);
    });
    cx.timer.every(15000, (cx) => {
      if (!this.alive) return;
      this.publish(cx);
      cx.spawn(async (cx) => this.loadLog(cx));
    });
    cx.timer.every(1500, (cx) => {
      if (!this.alive) return;
      const scr = shared("usagi.hooks.screen") ?? {};
      const scrSig = JSON.stringify(scr);
      if (scrSig !== this.lastScreenSig) {
        this.lastScreenSig = scrSig;
        for (const ev of Object.values(scr)) {
          if (ev?.id) this.screenHistory.set(ev.id, ev);
        }
        while (this.screenHistory.size > MAX_RECENT) {
          this.screenHistory.delete(this.screenHistory.keys().next().value);
        }
        this.publish(cx);
      }
    });
  }

  close() {
    this.alive = false;
    this.expiryGen++;
    try { this.logEditor?.release(); } catch {}
    this.logEditor = null;
  }

  dismiss() {
    closeOverlay(props()?.overlay);
  }

  async loadPrefs() {
    let prefs = null;
    const text = await readTextFile(SETTINGS_FILE()).catch(() => null);
    if (text) {
      try {
        const parsed = JSON.parse(text);
        if (parsed?.usagi) prefs = normalizePrefs(parsed.usagi);
      } catch {}
    }
    if (!prefs) {
      try {
        const local = localStorage.getItem("usagi.prefs");
        if (local) prefs = normalizePrefs(JSON.parse(local));
      } catch {}
    }
    prefs ??= { ...DEFAULT_PREFS };
    setShared("usagi.prefs", prefs);
    try { localStorage.setItem("usagi.prefs", JSON.stringify(prefs)); } catch {}
    if (!hasBottomPanel(prefs) && !narrow() && find(layout(), "sessions") && !find(layout(), "sessions")?.hidden) {
      run("layout.hide", { id: "sessions" });
    }
  }

  async loadLog(cx) {
    const text = await readTextFile(HOOKS_LOG()).catch(() => null);
    if (text !== this.rawText) {
      this.rawText = text;
      this.rawEvents = parseHookLines(text ?? "");
      this.publish(cx);
    }
  }

  watchLoop(cx) {
    const dir = DATA();
    cx.spawn(async (cx) => {
      while (this.alive) {
        try {
          await watchFolder(dir);
          if (!this.alive) return;
          await this.loadLog(cx);
        } catch {
          if (!this.alive) return;
          await cx.sleep(5000);
        }
      }
    });
  }

  publish(cx) {
    const now = Date.now();
    const merged = [...this.rawEvents, ...this.screenHistory.values()];
    const reduced = reduceHooks(merged, now, panes());
    const state = { active: reduced.active, recent: reduced.recent };
    const sig = JSON.stringify(state);
    if (sig !== this.lastPublished) {
      this.lastPublished = sig;
      setShared("usagi.hooks", state);
    }
    if (reduced.nextExpiryMs != null) {
      const gen = ++this.expiryGen;
      const wait = Math.max(80, Math.min(35000, reduced.nextExpiryMs + 60));
      cx.timer.after(wait, (cx) => {
        if (!this.alive || gen !== this.expiryGen) return;
        this.publish(cx);
      });
    }
  }

  dockedEntry(terminal) {
    if (!terminal) return null;
    const list = shared("usagi.collapsedDocked");
    if (!Array.isArray(list) || !list.length) return null;
    const entry = list.find((e) => e?.terminal === terminal);
    if (!entry) return null;
    const alive = terminals().some((k) => k?.address === terminal && k.state !== "exited");
    return alive ? entry : null;
  }

  isLive(terminal) {
    if (!terminal) return false;
    return Boolean(this.dockedEntry(terminal)) || agents().some((a) => a.address === terminal) || panes().some((p) => p.terminal === terminal);
  }

  go(terminal) {
    if (!terminal) return;
    if (!checking()) {
      const ag = agents().find((a) => a.address === terminal) ?? null;
      const tm = terminals().find((k) => k?.address === terminal && k.state !== "exited") ?? null;
      const actSt = shared("usagi.activity")?.[terminal]?.status ?? null;
      if (ag?.status === "blocked" || tm?.status === "blocked" || actSt === "blocked") {
        const res = markHelpDismissed(shared(DISMISSED_HELP_KEY), terminal, { agentEntry: ag, termEntry: tm });
        if (res.changed) setShared(DISMISSED_HELP_KEY, res.dismissed);
      }
    }
    const docked = Boolean(this.dockedEntry(terminal));
    const inlineMap = shared("usagi.collapsedInline");
    const isInline = Boolean(inlineMap && typeof inlineMap === "object" && Object.values(inlineMap).some((e) => e?.terminal === terminal));
    if ((docked || isInline) && !checking()) {
      setShared("usagi.expandRequest", { terminal, pane: null, nonce: Date.now() });
      return;
    }
    if (agents().some((a) => a.address === terminal)) run("agent.focus", { terminal });
    else if (panes().some((p) => p.terminal === terminal)) run("pane.focus", { terminal });
  }

  squadMembers() {
    const all = agents();
    const sps = spaces();
    const picks = shared("usagi.party") ?? {};
    const firstByTab = new Map();
    for (const a of all) if (!firstByTab.has(a.tab)) firstByTab.set(a.tab, a.address);
    const spaceByTab = new Map();
    for (const s of sps) for (const tb of s.tabs ?? []) spaceByTab.set(tb.id, { s, tb });
    return all.map((a) => {
      const key = firstByTab.get(a.tab) === a.address ? `tab:${a.tab}` : `agent:${a.address}`;
      const meta = charMetaFor(picks[key], leadId());
      const loc = spaceByTab.get(a.tab);
      const where = [a.space_name || loc?.s?.name, a.tab_name || loc?.tb?.name].filter(Boolean).join(" › ");
      return { address: a.address, charId: meta.id, name: meta.name, zh: meta.zh, color: meta.color, where: where || a.address, focused: Boolean(a.focused) };
    });
  }

  whoFor(terminal, squad) {
    if (!terminal) return null;
    const hit = squad.find((m) => m.address === terminal);
    if (hit) return { ...hit, live: true };
    const pn = panes().find((p) => p.terminal === terminal);
    if (pn) {
      const picks = shared("usagi.party") ?? {};
      const meta = charMetaFor(picks[`agent:${pn.terminal}`] ?? picks[`tab:${pn.tab}`], leadId());
      const sp = spaces().find((s) => (s.tabs ?? []).some((tb) => tb.id === pn.tab));
      const tb = sp?.tabs?.find((x) => x.id === pn.tab);
      const where = [sp?.name, tb?.name].filter(Boolean).join(" › ") || pn.title || terminal;
      return { live: true, charId: meta.id, name: meta.name, zh: meta.zh, color: meta.color, where };
    }
    const dk = this.dockedEntry(terminal);
    if (dk) {
      const picks = shared("usagi.party") ?? {};
      const meta = charMetaFor(dk.charId ?? picks[`agent:${dk.terminal}`] ?? picks[`tab:${dk.tab}`], leadId());
      const sp = spaces().find((s) => (s.tabs ?? []).some((tb) => tb.id === dk.tab));
      const tb = sp?.tabs?.find((x) => x.id === dk.tab);
      const where = [sp?.name || dk.spaceName, tb?.name || dk.tabName].filter(Boolean).join(" › ") || dk.title || terminal;
      return { live: true, charId: meta.id, name: meta.name, zh: meta.zh, color: meta.color, where };
    }
    return { live: false, charId: null, name: null, zh: null, color: "#a5a8ce", where: terminal };
  }

  openLog(ev, who) {
    const whoPlain = who
      ? { charId: who.charId ?? null, name: who.name ?? null, zh: who.zh ?? null, color: who.color ?? null, where: who.where ?? null, live: Boolean(who.live) }
      : null;
    openOverlay({
      mod: "usagi-hooks",
      kind: "dialog",
      width: 580,
      height: 440,
      frame: "none",
      props: { detail: ev, who: whoPlain },
    });
  }

  copyText(text, kind, cx) {
    const s = STR[currentLang()];
    try {
      cx.write_to_clipboard(text);
      this.copyNote = { text: kind === "json" ? s.copiedJson : s.copiedLog, tone: "ok" };
    } catch (e) {
      this.copyNote = { text: s.copyFail(String(e?.message ?? e).slice(0, 48)), tone: "warn" };
    }
    const gen = ++this.copyGen;
    cx.notify();
    if (!checking()) {
      cx.timer.after(2000, (cx) => {
        if (this.alive && gen === this.copyGen) {
          this.copyNote = null;
          cx.notify();
        }
      });
    }
  }

  frame(t, el) {
    const edge = mix(t.foreground, "#ffffff", 0.45);
    const out = el.relative().bg(t.popover).border(2).border_color(edge);
    if (globalThis.window?.paint_path) {
      out.child(globalThis.window.paint_path(RECT(), Background.linear_gradient(180, mix(t.popover, t.accent, 0.1), mix(t.popover, "#000000", 0.35)))
        .absolute().top(0).left(0).size_full());
    }
    return out.child(div().absolute().top(2).left(2).right(2).bottom(2).border(1).border_color(alpha(edge, "40")));
  }

  actionBtn(t, id, label, icon, onClick, strong = false) {
    return h_flex().id(id).h(26).px(10).gap(5).items_center().flex_none().cursor_pointer()
      .border(2).border_color(strong ? t.accent : alpha(t.foreground, "65"))
      .bg(strong ? alpha(t.accent, "24") : alpha(t.background, "80"))
      .font_family(uiFont("Galmuri9", label)).text_size(10).line_height(1.15).text_color(strong ? t.accent : t.foreground)
      .hover((s) => s.bg(alpha(t.accent, "36")).border_color(t.accent).text_color(t.accent))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .when(Boolean(icon), (el) => el.child(svg(ICON(icon)).size(11).flex_none()))
      .child(label);
  }

  metaChip(t, label, value, accent = null) {
    return h_flex().flex_none().px(6).h(18).gap(4).items_center()
      .border(1).border_color(accent ? alpha(accent, "88") : alpha(t.border, "60"))
      .bg(alpha(t.background, "70")).text_size(9).line_height(1.15)
      .child(div().font_family(uiFont("Galmuri9", label)).text_color(t.dim).child(label))
      .child(div().font_family(uiFont("Galmuri9", value)).text_color(accent ?? t.foreground).child(value));
  }

  renderDetail(t, cx) {
    const lang = currentLang();
    const zh = lang === "zh-CN";
    const s = STR[lang];
    const squad = this.squadMembers();
    const ev = props()?.detail ?? shared("usagi.hooks")?.recent?.[0] ?? null;
    const root = v_flex().id("usagi-hook-detail").track_focus(this.handle).size_full().min_h(0).p(14).gap(8)
      .text_color(t.foreground).text_size(12)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.dismiss(); } });

    const lead = charMetaFor(leadId());
    const hookLogTitle = zh ? "Hook 日志" : "HOOK LOG";
    if (!ev) {
      return this.frame(t, root)
        .child(h_flex().h(32).flex_none().gap(8).items_center()
          .child(div().size(30).flex_none().border(2).border_color(t.accent).child(image(`mods/usagi-party/faces/${lead.id}.png`).size(26)))
          .child(div().flex_1().font_family(uiFont("Galmuri14", hookLogTitle)).text_size(14).text_color(t.accent).child(hookLogTitle))
          .child(div().id("hkd-esc").px(6).py(2).border(1).border_color(alpha(t.border, "80"))
            .font_family(uiFont("Galmuri9", "Esc")).text_size(10).text_color(t.dim).cursor_pointer()
            .hover((s) => s.border_color(t.accent).text_color(t.accent))
            .on_click(() => this.dismiss()).child("Esc")))
        .child(v_flex().flex_1().items_center().justify_center().gap(6).font_family(NORMAL_FONT())
          .child(div().text_size(13).text_color(t.muted).child(s.noLogsTitle))
          .child(div().text_size(12).text_color(t.dim).child(s.noLogsHint)));
    }

    const st = STATUS_STYLE[ev.status] ?? STATUS_STYLE.allow;
    const stLabel = zh ? st.zh : st.en;
    const who = props()?.who ?? this.whoFor(ev.terminal, squad);
    const whoDisp = zh ? (who?.zh || who?.name || s.unknownWin) : (who?.name || s.unknownWin);
    const evLabel = zh && EVENT_ZH[ev.event] ? `${ev.event} (${EVENT_ZH[ev.event]})` : ev.event;
    const live = this.isLive(ev.terminal);
    const formatted = formatHookLog(ev, who ? { ...who, name: whoDisp } : null, lang);
    const face = who?.charId ? `mods/usagi-party/faces/${who.charId}.png` : `mods/usagi-party/faces/${lead.id}.png`;
    if (this.logEditor && this.lastLogText !== formatted.plain && !checking()) {
      const nextText = formatted.plain;
      this.lastLogText = nextText;
      cx.spawn(async () => {
        if (this.alive && this.logEditor) this.logEditor.set_value(nextText);
      });
    }

    const headTitle = `${hookLogTitle} · ${ev.hook}`;
    const head = h_flex().flex_none().h(38).gap(10).items_center()
      .child(div().size(34).flex_none().border(2).border_color(who?.color ?? st.color).bg(alpha(t.background, "c0"))
        .child(image(face).size(30)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().w_full().min_w(0).gap(6).items_center()
          .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri14", headTitle)).text_size(13).text_color(t.accent).child(headTitle))
          .child(div().flex_none().px(5).h(16).flex().items_center().border(1).border_color(st.color).bg(st.bg)
            .font_family(uiFont("Galmuri9", stLabel)).text_size(9).line_height(1.15).text_color(st.color).child(stLabel)))
        .child(div().w_full().min_w(0).truncate().font_family(uiFont("Galmuri9", `${whoDisp}${who?.where ?? ""}`)).text_size(10).line_height(1.15).text_color(who?.color ?? t.muted)
          .child(`${whoDisp}${who?.where ? ` · ${who.where}` : ""}${ev.terminal ? ` (${ev.terminal})` : ""}`)))
      .child(div().id("hkd-esc").flex_none().px(6).py(2).border(1).border_color(alpha(t.border, "80"))
        .font_family(uiFont("Galmuri9", "Esc")).text_size(10).text_color(t.dim).cursor_pointer()
        .hover((s) => s.border_color(t.accent).text_color(t.accent))
        .on_click(() => this.dismiss()).child("Esc"));

    const meta = h_flex().w_full().flex_none().gap(5).items_center().overflow_hidden()
      .child(this.metaChip(t, s.event, evLabel, t.accent))
      .child(this.metaChip(t, s.time, formatTimestamp(ev.at)))
      .when(ev.ms != null, (el) => el.child(this.metaChip(t, s.duration, `${ev.ms}ms`)))
      .when(ev.exitCode != null, (el) => el.child(this.metaChip(t, s.exit, String(ev.exitCode), ev.exitCode === 0 ? "#7fe0b8" : "#ff6b7f")));

    const logBox = div().id("hkd-log-box").flex_1().min_h(0).w_full().overflow_hidden()
      .border(1).border_color(alpha(t.border, "60")).bg(alpha(t.background, "c8"))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(this.logEditor
        ? Editor.new(this.logEditor).size_full()
        : div().p(8).font_family(NORMAL_FONT()).text_size(12.5).text_color(t.foreground).child(formatted.plain));

    const noteLine = h_flex().h(14).flex_none().items_center().font_family(uiFont("Galmuri9", this.copyNote?.text ?? "")).text_size(10).line_height(1.15)
      .text_color(this.copyNote?.tone === "warn" ? t.blocked : t.done)
      .child(this.copyNote?.text ?? "");

    const foot = h_flex().h(28).flex_none().gap(6).items_center().border_t(1).border_color(alpha(t.border, "50")).pt(6)
      .child(this.actionBtn(t, "hkd-copy-log", s.copyLog, "quill", (cx) => this.copyText(formatted.plain, "log", cx), true))
      .child(this.actionBtn(t, "hkd-copy-json", s.copyJson, null, (cx) => this.copyText(formatted.rawJson, "json", cx), false))
      .when(live, (el) => el.child(this.actionBtn(t, "hkd-go", s.goWin, "monitor", () => { this.go(ev.terminal); this.dismiss(); }, false)))
      .child(div().flex_1())
      .child(div().flex_none().font_family(uiFont("Galmuri9", s.popupHint)).text_size(9).line_height(1.15).text_color(t.dim).child(s.popupHint));

    return this.frame(t, root)
      .child(head)
      .child(meta)
      .child(logBox)
      .child(noteLine)
      .child(foot);
  }

  eventRow(t, ev, i, isActive, squad) {
    const lang = currentLang();
    const zh = lang === "zh-CN";
    const s = STR[lang];
    const st = STATUS_STYLE[ev.status] ?? STATUS_STYLE.allow;
    const stLabel = zh ? st.zh : st.en;
    const who = this.whoFor(ev.terminal, squad);
    const whoDisp = zh ? (who?.zh || who?.name || s.unknownWin) : (who?.name || s.unknownWin);
    const evShort = zh && EVENT_ZH[ev.event] ? EVENT_ZH[ev.event] : ev.event;
    const evDetail = zh && ev.detail === "Hook blocked termination" ? "Hook 拦截了操作" : zh && ev.detail === "Running hook…" ? "Hook 执行中…" : ev.detail;
    const tip = [
      `${ev.hook} (${zh && EVENT_ZH[ev.event] ? `${ev.event} · ${EVENT_ZH[ev.event]}` : ev.event})`,
      `${s.tipWindow}: ${who?.name ? `${whoDisp} · ${who.where}` : ev.terminal || s.unknownWin}`,
      `${s.tipStatus}: ${stLabel}${ev.ms != null ? ` · ${ev.ms}ms` : ""}`,
      evDetail ? `${s.tipDetail}: ${evDetail}` : null,
      who?.live ? s.tipLive : s.tipClosed,
    ].filter(Boolean).join("\n");
    return h_flex().id(`hk-ev-${i}`).w_full().min_w(0).flex_none().pr(4).py(4).gap(5).items_center().overflow_hidden()
      .border(1).border_color(isActive ? st.color : alpha(t.border, "48"))
      .bg(isActive ? st.bg : alpha(t.background, "38"))
      .when(Boolean(who?.live), (el) => el.cursor_pointer().hover((el2) => el2.bg(t.hover)).on_click(() => this.go(ev.terminal)))
      .tooltip(tip)
      .child(div().w(3).h(34).flex_none().bg(who?.color ?? st.color))
      .child(div().relative().size(24).flex_none().border(1).border_color(who?.color ?? st.color).bg(alpha(t.background, "90"))
        .when(Boolean(who?.charId), (el) => el.child(image(`mods/usagi-party/faces/${who.charId}.png`).size(22)))
        .when(!who?.charId, (el) => el.flex().items_center().justify_center().child(svg(ICON("bolt")).size(12).text_color(st.color))))
      .child(v_flex().flex_1().min_w(0).gap(2).overflow_hidden()
        .child(h_flex().w_full().min_w(0).gap(4).items_center()
          .child(div().flex_none().font_family(uiFont("Galmuri9", whoDisp)).text_size(10).line_height(1.15).text_color(who?.color ?? t.accent).child(whoDisp))
          .when(Boolean(who?.where), (el) => el.child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", who.where)).text_size(9).line_height(1.15).text_color(t.dim).child(who.where)))
          .child(h_flex().flex_none().px(4).h(13).gap(2).items_center().border(1).border_color(st.color).bg(st.bg)
            .font_family(uiFont("Galmuri9", stLabel)).text_size(9).line_height(1.15).text_color(st.color)
            .when(ev.status === "running", (el) => el.child(div().frames(["◐", "◓", "◑", "◒"], 160)))
            .child(stLabel)))
        .child(h_flex().w_full().min_w(0).gap(4).items_center().text_size(9).line_height(1.15)
          .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", `${ev.hook} · ${evShort}${evDetail ? ` — ${evDetail}` : ""}`)).text_color(t.foreground).child(`${ev.hook} · ${evShort}${evDetail ? ` — ${evDetail}` : ""}`))
          .when(ev.ms != null, (el) => el.child(div().flex_none().font_family(uiFont("Galmuri9", "0")).text_color(t.dim).child(`${ev.ms}ms`)))
          .child(div().flex_none().font_family(uiFont("Galmuri9", "0")).text_color(t.dim).child(clock(ev.at)))))
      .child(div().id(`hk-log-${i}`).size(22).flex_none().flex().items_center().justify_center()
        .border(1).border_color(alpha(t.accent, "78")).bg(alpha(t.accent, "16"))
        .text_color(t.accent).cursor_pointer()
        .hover((el2) => el2.bg(alpha(t.accent, "34")).border_color(t.accent))
        .tooltip(s.logBtnTip)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); this.openLog(ev, who); })
        .child(svg(ICON("quill")).size(11)));
  }

  render(cx) {
    if (props()?.watch) return div();
    const t = theme();
    if (props()?.detail || props()?.overlay) return this.renderDetail(t, cx);
    const s = STR[currentLang()];
    const data = shared("usagi.hooks") ?? { active: {}, recent: [] };
    const activeMap = data.active ?? {};
    const recent = data.recent ?? [];
    const squad = this.squadMembers();

    return v_flex().id("usagi-hooks").size_full().min_h(0).min_w(0).p(6).gap(5).overflow_y_scrollbar().text_size(12)
      .when(recent.length > 0, (el) => el
        .children(recent.map((ev, i) => this.eventRow(t, ev, i, Boolean(ev.terminal && activeMap[ev.terminal]?.id === ev.id), squad))))
      .when(recent.length === 0, (el) => el
        .child(v_flex().w_full().p(10).gap(4).items_center().justify_center()
          .child(div().font_family(uiFont("Galmuri9", s.noEventsTitle)).text_size(10).line_height(1.2).text_color(t.muted).child(s.noEventsTitle))
          .child(div().font_family(uiFont("Galmuri9", s.noEventsHint)).text_size(9).line_height(1.2).text_color(t.dim).child(s.noEventsHint))));
  }
}
