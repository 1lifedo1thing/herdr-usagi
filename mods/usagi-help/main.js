// Usagi Help: HELP! answered in place (Ctrl+Shift+H). Any blocked Chiikawa party member across every space speaks
// in a classic RPG dialogue box with its crisp pixel portrait so you can pick option 1–9 / ↑↓+Enter directly,
// or inspect & copy full hook/screen logs in a scrollable normal-font log view (size 620×470 unchanged).
import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex, Editor, EditorState } from "gpui-base";
import { agents, panes, spaces, hc, run, theme, shared, props, closeOverlay, checking, home, window } from "herdr";
import { ROSTER, character, protagonistOf, facePath, isAgentPane, agentKey, alpha, mix } from "./party.js";
import { readPrompt, sameAsk, askKey, keyFor, tailLines, cut, formatHelpLog } from "./prompt.js";

const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const platform = () => window()?.platform ?? (/^[A-Za-z]:[\\/]/.test(home()) ? "windows" : home().startsWith("/Users/") ? "macos" : "linux");
const NORMAL_FONT = () => (platform() === "windows" ? "Segoe UI" : platform() === "macos" ? ".SystemUIFont" : "sans-serif");
const currentLang = () => (shared("usagi.prefs")?.lang === "zh-CN" ? "zh-CN" : "en");
const READ_MS = 1500;
const AFTER_MS = [1000, 800, 800, 1000, 1200, 1500];
const BODY_LINES = 4;
const RECT = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();

const STR = {
  en: {
    needsHelp: (name, cry) => `${name}: "${cry}" Needs your help!`,
    questBoard: "Tōbatsu Quest Board",
    cantRead: "I can't read a question here. Full screen & hook log (selectable):",
    hookBlocked: (hook) => `Hook log (${hook}) — selectable & copyable:`,
    reading: "Reading the screen…",
    multiNote: "Several can be picked — answer in the terminal",
    typingNote: "The terminal is on a text box — answer there",
    typeInTerm: "type in terminal",
    checkingAgain: "Reading the question again…",
    goTerm: "Go to terminal",
    copyLog: "Copy Log",
    copyJson: "Copy JSON",
    copiedLog: "✓ Copied log to clipboard",
    copiedJson: "✓ Copied JSON to clipboard",
    copyFail: (m) => `Copy failed: ${m}`,
    hintAnswer: "1–9 · ↑↓ Enter · Tab · Esc",
    hintLog: "Selectable · Enter · Tab · Esc",
    nobodyTitle: (cry) => `${cry} No one needs you right now`,
    nobodySub: "The Chiikawa squad is vibing at camp — Esc to close.",
    escClose: "Esc close",
    moreLines: (n) => `… ${n} more line${n > 1 ? "s" : ""}`,
    qChanged: "The question changed — read it again",
    qGone: "The question is gone — read the screen again",
    sendFail: (m) => `Couldn't send the answer: ${m}`,
    sentKey: (k, l) => `Sent “${k}” · ${l}`,
    sentEnter: (k, l) => `Sent “${k}”, then Enter · ${l}`,
    nextQ: "Next question",
    noChange: "No change yet — it may not have taken the answer",
    answeredNext: "Answered · next one",
  },
  "zh-CN": {
    needsHelp: (name, cry) => `${name}: "${cry}" 需要你处理!`,
    questBoard: "讨伐任务板",
    cantRead: "这里不是数字选项，下方为完整终端与 Hook 日志（可划选复制）：",
    hookBlocked: (hook) => `Hook 触发日志 (${hook}) — 可划选并复制：`,
    reading: "正在读取终端屏幕…",
    multiNote: "存在多选项目 — 请在终端中回复",
    typingNote: "终端处于文本输入状态 — 请在终端中回复",
    typeInTerm: "在终端输入",
    checkingAgain: "正在重新读取问题…",
    goTerm: "跳转窗口",
    copyLog: "复制日志",
    copyJson: "复制 JSON",
    copiedLog: "✓ 已复制日志到剪贴板",
    copiedJson: "✓ 已复制 JSON 到剪贴板",
    copyFail: (m) => `复制失败: ${m}`,
    hintAnswer: "1–9 · ↑↓ 回车 · Tab · Esc",
    hintLog: "可划选 · 回车 · Tab · Esc",
    nobodyTitle: (cry) => `${cry} 当前没有窗口需要你处理`,
    nobodySub: "吉伊卡哇小队正在营地摸鱼 — 按 Esc 关闭。",
    escClose: "Esc 关闭",
    moreLines: (n) => `… 还有 ${n} 行`,
    qChanged: "问题已更新 — 请重新阅读",
    qGone: "问题已消失 — 请重新查看屏幕",
    sendFail: (m) => `发送回复失败: ${m}`,
    sentKey: (k, l) => `已发送 “${k}” · ${l}`,
    sentEnter: (k, l) => `已发送 “${k}” 并回车 · ${l}`,
    nextQ: "下一个问题",
    noChange: "尚未检测到变化 — 可能未接收该按键",
    answeredNext: "已回复 · 下一个",
  },
};

function unreported() {
  const known = new Set(agents().map((a) => a.address));
  const where = new Map(spaces().flatMap((s) => (s.tabs ?? []).map((t) => [t.id, { t, s }])));
  return panes().filter((q) => q.terminal && isAgentPane(q) && !known.has(q.terminal)).map((q) => {
    const at = where.get(q.tab);
    return { address: q.terminal, pane: q.pane, space: at?.s.id ?? null, space_name: at?.s.name ?? "", tab: q.tab, tab_index: at?.t.index ?? 0,
      tab_name: at?.t.name ?? "", status: null, app: q.app, program: q.program, title: q.title, seq: 0, unreported: true };
  });
}

function partyList() {
  const spaceAt = new Map(spaces().map((s, i) => [s.id, i]));
  return [...agents(), ...unreported()].map((a, i) => [a, i])
    .sort(([a, i], [b, j]) => (spaceAt.get(a.space) ?? 0) - (spaceAt.get(b.space) ?? 0) || a.tab_index - b.tab_index || i - j)
    .map(([a]) => a);
}

function hookForTerminal(address) {
  if (!address) return null;
  const data = shared("usagi.hooks");
  const active = data?.active?.[address];
  if (active) return active;
  const now = Date.now();
  const recent = (data?.recent ?? []).find(
    (h) => h?.terminal === address
      && (h.status === "blocked" || h.status === "error" || h.status === "running")
      && now - (Number(h.at) || 0) < 5 * 60000,
  );
  return recent ?? null;
}

export default class UsagiHelp extends View {
  init(_props, cx) {
    this.alive = true;
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.pinned = props()?.terminal ?? null;
    this.pinnedBlocked = agents().some((a) => a.address === this.pinned && a.status === "blocked");
    this.current = this.pinned ?? this.queue()[0] ?? null;
    this.reads = {};
    this.sel = null;
    this.note = null;
    this.noteGen = 0;
    this.busy = null;
    this.reading = false;
    this.answered = new Map();
    this.logEditor = null;
    this.lastLogText = null;
    if (checking()) return;
    this.logEditor = EditorState.new({
      language: "text",
      value: "",
      font_family: NORMAL_FONT(),
      font_size: 12.5,
      line_numbers: false,
      folding: false,
      readonly: true,
      soft_wrap: true,
    });
    cx.timer.after(250, () => { if (this.alive) this.handle.focus(); });
    if (this.current) this.read(cx, this.current);
    cx.timer.every(READ_MS, (cx) => { if (this.alive) this.tick(cx); });
  }

  close() {
    this.alive = false;
    try { this.logEditor?.release(); } catch {}
    this.logEditor = null;
  }

  dismiss() {
    closeOverlay(props().overlay);
  }

  queue() {
    const recent = (addr, seq) => {
      const done = this.answered?.get(addr);
      return Boolean(done) && (seq == null ? Date.now() - done.at < 8000 : done.seq === seq);
    };
    const blocked = agents().filter((a) => a.status === "blocked" && !recent(a.address, a.seq)).sort((a, b) => a.seq - b.seq).map((a) => a.address);
    const acts = shared("usagi.activity") ?? {};
    const quiet = unreported().filter((a) => acts[a.address]?.status === "blocked" && !recent(a.address, null)).map((a) => a.address);
    const list = [...blocked, ...quiet];
    return this.pinned ? [this.pinned, ...list.filter((x) => x !== this.pinned)] : list;
  }

  who(address) {
    const list = partyList();
    const a = list.find((x) => x.address === address) ?? null;
    const pane = panes().find((q) => q.terminal === address) ?? null;
    const tabId = a?.tab ?? pane?.tab ?? null;
    const space = spaces().find((s) => (s.tabs ?? []).some((t) => t.id === tabId)) ?? null;
    const tab = space?.tabs.find((t) => t.id === tabId) ?? null;
    const picks = shared("usagi.party") ?? {};
    const key = a ? agentKey(a, list) : address && picks[`agent:${address}`] ? `agent:${address}` : tabId ? `tab:${tabId}` : null;
    const ch = character(picks[key]) ?? protagonistOf(shared("usagi.prefs")?.protagonist);
    const app = a?.app ?? pane?.app ?? null;
    const program = a?.program?.name ?? pane?.program?.name ?? null;
    return { a, pane, ch, space: a?.space_name || space?.name || "", tab: a?.tab_name || tab?.name || "", app, program, agent: Boolean(a && !a.unreported) };
  }

  async screen(address) {
    try {
      const r = await hc(["read", address, "--lines", "80"]);
      return r.code === 0 ? { text: r.stdout } : { error: (r.stderr || r.stdout).trim() || "Can't read this terminal." };
    } catch (e) {
      return { error: String(e?.message ?? e) };
    }
  }

  setNote(note) {
    this.noteGen++;
    this.note = note;
  }

  store(address, got) {
    const before = this.reads[address];
    const ask = got.text != null ? readPrompt(got.text) : null;
    const entry = { text: got.text ?? null, error: got.error ?? null, ask, tail: got.text != null ? tailLines(got.text, 60) : [], key: askKey(ask) };
    this.reads[address] = entry;
    if (address === this.current && entry.key !== before?.key) {
      this.sel = ask?.selected ?? 0;
      if (ask && this.note?.tone === "warn") this.setNote({ text: STR[currentLang()].qChanged, tone: "warn" });
    }
    return !before || before.text !== entry.text || before.error !== entry.error;
  }

  read(cx, address) {
    if (this.reading) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      const got = await this.screen(address);
      this.reading = false;
      if (this.alive && this.store(address, got)) cx.notify();
    });
  }

  tick(cx) {
    if (this.busy) return;
    if (this.pinned && this.pinnedBlocked && !agents().some((a) => a.address === this.pinned && a.status === "blocked")) this.pinned = null;
    const q = this.queue();
    if (!this.current || !q.includes(this.current)) {
      const next = q[0] ?? null;
      if (next !== this.current) {
        this.current = next;
        this.sel = this.reads[next]?.ask?.selected ?? 0;
        this.setNote(null);
        cx.notify();
      }
    }
    if (this.current) this.read(cx, this.current);
  }

  step(by, cx) {
    const q = this.queue();
    if (q.length < 2 || this.busy) return;
    const at = Math.max(0, q.indexOf(this.current));
    this.current = q[(at + by + q.length) % q.length];
    this.sel = this.reads[this.current]?.ask?.selected ?? 0;
    this.setNote(null);
    this.read(cx, this.current);
    cx.notify();
  }

  goTo(address) {
    const w = this.who(address);
    if (w.agent) run("agent.focus", { terminal: address });
    else if (w.pane) run("pane.focus", { pane: w.pane.pane });
    this.dismiss();
  }

  copyLog(kind, cx) {
    const s = STR[currentLang()];
    const address = this.current;
    if (!address) return;
    const log = formatHelpLog({
      address,
      who: this.who(address),
      read: this.reads[address] ?? null,
      hook: hookForTerminal(address),
      lang: currentLang(),
    });
    try {
      cx.write_to_clipboard(kind === "json" ? log.rawJson : log.plain);
      this.setNote({ text: kind === "json" ? s.copiedJson : s.copiedLog, tone: "ok" });
    } catch (e) {
      this.setNote({ text: s.copyFail(String(e?.message ?? e).slice(0, 48)), tone: "warn" });
    }
    const gen = this.noteGen;
    cx.notify();
    if (!checking()) {
      cx.timer.after(2000, (cx) => {
        if (this.alive && gen === this.noteGen) {
          this.setNote(null);
          cx.notify();
        }
      });
    }
  }

  choose(i, cx) {
    const address = this.current;
    const ask = this.reads[address]?.ask;
    const o = ask?.options[i];
    if (!o || this.busy) return;
    this.sel = i;
    const codex = /codex/i.test(this.who(address).app ?? "") || ask.marker === "›";
    if (!ask.answerable || o.free || !keyFor(o, codex)) return this.goTo(address);
    this.busy = "checking";
    this.setNote(null);
    cx.notify();
    cx.spawn(async (cx) => {
      const got = await this.screen(address);
      const now = got.text != null ? readPrompt(got.text) : null;
      if (!sameAsk(now, ask)) {
        const s = STR[currentLang()];
        this.store(address, got);
        this.busy = null;
        this.setNote({ text: now ? s.qChanged : s.qGone, tone: "warn" });
        cx.notify();
        return;
      }
      const key = keyFor(now.options[i], codex);
      const label = now.options[i].label;
      const failed = await this.send(address, [key]);
      if (failed) {
        this.busy = null;
        this.setNote({ text: STR[currentLang()].sendFail(cut(failed, 60)), tone: "warn" });
        cx.notify();
        return;
      }
      const seq = agents().find((a) => a.address === address)?.seq ?? null;
      this.answered.set(address, { seq, at: Date.now() });
      this.busy = "waiting";
      this.setNote({ text: STR[currentLang()].sentKey(key, label), tone: "info" });
      cx.notify();
      let nudged = false;
      let entered = false;
      for (const [n, ms] of AFTER_MS.entries()) {
        await cx.sleep(ms);
        if (!this.alive) return;
        const again = await this.screen(address);
        this.store(address, again);
        const next = this.reads[address].ask;
        const a = agents().find((x) => x.address === address);
        const stillBlocked = a ? a.status === "blocked" : null;
        if (next && !sameAsk(next, ask) && stillBlocked !== false) {
          this.answered.delete(address);
          this.busy = null;
          this.setNote({ text: STR[currentLang()].nextQ, tone: "info" });
          cx.notify();
          return;
        }
        if (!next || stillBlocked === false) {
          this.busy = null;
          this.advance(cx, address);
          return;
        }
        if (n >= 1 && next.answerable && next.selected != null) {
          if (next.selected !== i && !nudged) {
            nudged = true;
            const d = i - next.selected;
            await this.send(address, Array(Math.abs(d)).fill(d > 0 ? "down" : "up"));
          } else if (next.selected === i && !entered) {
            const check = await this.screen(address);
            const sure = check.text != null ? readPrompt(check.text) : null;
            if (sure && sameAsk(sure, ask) && sure.answerable && sure.selected === i) {
              entered = true;
              await this.send(address, ["enter"]);
              this.setNote({ text: STR[currentLang()].sentEnter(key, label), tone: "info" });
            }
          }
        }
        cx.notify();
      }
      this.answered.delete(address);
      this.busy = null;
      this.setNote({ text: STR[currentLang()].noChange, tone: "warn" });
      cx.notify();
    });
  }

  async send(address, keys) {
    if (!keys.length) return null;
    try {
      const r = await hc(["keys", address, ...keys]);
      return r.code === 0 ? null : (r.stderr || r.stdout || "").trim() || "hc keys failed";
    } catch (e) {
      return String(e?.message ?? e);
    }
  }

  advance(cx, done) {
    if (this.pinned === done) this.pinned = null;
    const q = this.queue().filter((x) => x !== done);
    if (!q.length) return this.dismiss();
    this.current = q[0];
    this.sel = this.reads[this.current]?.ask?.selected ?? 0;
    this.setNote({ text: STR[currentLang()].answeredNext, tone: "info" });
    this.read(cx, this.current);
    cx.notify();
  }

  onKey(e, cx) {
    if (!this.press(e.key, e.modifiers ?? {}, cx)) return;
    cx.stop_propagation();
    cx.notify();
  }

  press(k, m, cx) {
    if (m.control || m.alt || m.platform) return false;
    if (k === "escape") { this.dismiss(); return true; }
    // Only handle dialog shortcuts when the dialog itself owns keyboard focus;
    // when the readonly log Editor is focused, let arrow/Enter/selection keys stay inside it.
    if (!this.handle.is_focused()) return false;
    const ask = this.reads[this.current]?.ask;
    const count = ask?.options.length ?? 0;
    if (/^[1-9]$/.test(k) && !m.shift) {
      const i = ask?.options.findIndex((o) => o.n === Number(k)) ?? -1;
      if (i >= 0) this.choose(i, cx);
    } else if (k === "down" && count) { this.sel = ((this.sel ?? -1) + 1) % count; this.setNote(null); }
    else if (k === "up" && count) { this.sel = ((this.sel ?? 0) - 1 + count) % count; this.setNote(null); }
    else if (k === "enter") {
      if (ask && this.sel != null) this.choose(this.sel, cx);
      else if (this.current) this.goTo(this.current);
    } else if (k === "tab") this.step(m.shift ? -1 : 1, cx);
    else if (k === "right" && !m.shift) this.step(1, cx);
    else if (k === "left" && !m.shift) this.step(-1, cx);
    else return false;
    return true;
  }

  window(t, el) {
    const edge = mix(t.foreground, "#ffffff", 0.45);
    const out = el.relative().bg(t.popover).border(2).border_color(edge);
    if (globalThis.window?.paint_path) {
      out.child(globalThis.window.paint_path(RECT(), Background.linear_gradient(180, mix(t.popover, t.accent, 0.1), mix(t.popover, "#000000", 0.35)))
        .absolute().top(0).left(0).size_full());
    }
    return out.child(div().absolute().top(2).left(2).right(2).bottom(2).border(1).border_color(alpha(edge, "40")));
  }

  button(t, id, label, icon, onClick, strong) {
    return h_flex().id(id).h(26).px(8).gap(5).items_center().flex_none().cursor_pointer()
      .border(2).border_color(strong ? t.accent : alpha(t.foreground, "70")).bg(strong ? alpha(t.accent, "22") : alpha(t.background, "80"))
      .font_family("Galmuri9").text_size(10).text_color(strong ? t.accent : t.foreground)
      .hover((s) => s.bg(alpha(t.accent, "33")).border_color(t.accent).text_color(t.accent))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .when(Boolean(icon), (el) => el.child(svg(ICON(icon)).size(11).flex_none()))
      .child(label);
  }

  small(t, text, color) {
    return div().flex_none().px(4).h(14).flex().items_center().border(1).border_color(alpha(color, "a0"))
      .font_family("Galmuri9").text_size(10).text_color(color).child(text);
  }

  header(t, w, q) {
    const s = STR[currentLang()];
    const at = q.indexOf(this.current);
    const many = q.length > 1;
    const chip = div().flex_none().px(6).h(18).flex().items_center().text_size(12);
    return h_flex().h(22).flex_none().gap(8).items_center()
      .child(w
        ? chip.bg(t.blocked).text_color("#1a0f2e").child("HELP!").loop("opacity", { from: 0.55, to: 1, period: 900 })
        : chip.border(1).border_color(t.idle ?? t.dim).text_color(t.idle ?? t.dim).child("CAMP"))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground)
        .child(w ? s.needsHelp(w.ch.name, w.ch.cry) : s.questBoard))
      .when(many, (el) => el
        .child(div().id("ph-prev").px(4).text_color(t.dim).cursor_pointer().hover((s2) => s2.text_color(t.accent))
          .on_click((_e, cx) => this.step(-1, cx)).child("◀"))
        .child(div().flex_none().font_family("Galmuri9").text_size(10).text_color(t.muted).child(`${at < 0 ? 1 : at + 1} / ${q.length}`))
        .child(div().id("ph-next").px(4).text_color(t.dim).cursor_pointer().hover((s2) => s2.text_color(t.accent))
          .on_click((_e, cx) => this.step(1, cx)).child("▶")))
      .child(div().id("ph-esc").flex_none().px(5).font_family("Galmuri9").text_size(10).text_color(t.dim).cursor_pointer()
        .hover((s2) => s2.text_color(t.accent)).on_click(() => this.dismiss()).child("Esc"));
  }

  portrait(t, ch) {
    return v_flex().flex_none().w(84).gap(4).items_center()
      .child(div().relative().size(84).flex_none().border(2).border_color(ch.color).bg(alpha(t.background, "c0"))
        .child(image(facePath(ch)).absolute().left(4).top(4).size(72))
        .child(div().absolute().right(3).top(1).text_size(14).text_color(t.blocked).child("!").loop("opacity", { from: 0.2, to: 1, period: 700 })))
      .child(div().max_w(84).truncate().font_family("Galmuri9").text_size(10).text_color(t.dim).child(ch.role));
  }

  speech(t, w, r, hk) {
    const s = STR[currentLang()];
    const ask = r?.ask;
    const lines = [];
    if (ask) {
      const body = ask.body.slice(0, BODY_LINES);
      const more = ask.body.length - body.length;
      const question = () => {
        if (ask.question) lines.push(div().w_full().text_size(13).text_color(t.foreground).child(cut(ask.question, 120)));
      };
      if (ask.heading) lines.push(div().w_full().truncate().text_size(12).text_color(t.accent).child(ask.heading));
      if (ask.questionFirst) question();
      body.forEach((l) => lines.push(div().w_full().truncate().pl(8).font_family("Galmuri9").text_size(10).text_color(mix(t.foreground, "#ffffff", 0.3)).child(l)));
      if (more > 0) lines.push(div().pl(8).font_family("Galmuri9").text_size(10).text_color(t.dim).child(s.moreLines(more)));
      if (!ask.questionFirst) question();
    } else if (r?.error) {
      lines.push(div().text_size(12).text_color(t.blocked).child(cut(r.error, 120)));
    } else if (hk) {
      lines.push(div().text_size(12).text_color(t.accent).child(s.hookBlocked(hk.hook || "hook")));
      if (hk.detail) lines.push(div().w_full().truncate().font_family(NORMAL_FONT()).text_size(12).text_color(t.foreground).child(hk.detail));
    } else if (r) {
      lines.push(div().text_size(12).text_color(t.muted).child(s.cantRead));
    } else {
      lines.push(div().text_size(12).text_color(t.dim).child(s.reading));
    }
    const where = [w.space, w.tab].filter(Boolean).join(" › ");
    return v_flex().flex_1().min_w(0).gap(4)
      .child(h_flex().w_full().min_w(0).gap(6).items_center()
        .child(div().flex_none().text_size(14).text_color(w.ch.color).child(w.ch.name))
        .child(div().flex_1().min_w(0).truncate().font_family("Galmuri9").text_size(10).text_color(t.muted).child(where || this.current || ""))
        .when(Boolean(w.program), (el) => el.child(this.small(t, w.program, /codex/i.test(w.app ?? "") ? t.unknown ?? t.muted : t.accent))))
      .child(this.window(t, v_flex().w_full().min_h(64).px(10).py(7).gap(3))
        .children(lines)
        .child(div().absolute().right(6).bottom(2).text_size(10).text_color(t.accent).child("▼").loop("opacity", { from: 0, to: 1, period: 800 })));
  }

  option(t, o, i, ask, on) {
    const s = STR[currentLang()];
    const free = o.free || ask.multi || !ask.answerable;
    const fg = on ? t.foreground : free ? t.muted : mix(t.foreground, t.muted, 0.25);
    const box = o.checked === null ? null : o.checked ? "■" : "□";
    return h_flex().id(`ph-opt-${o.n}`).w_full().min_w(0).flex_none().px(6).py(3).gap(6).items_start().cursor_pointer()
      .border(1).border_color(on ? alpha(t.accent, "c0") : alpha(t.accent, "00")).bg(on ? alpha(t.accent, "1f") : alpha(t.accent, "00"))
      .hover((s2) => s2.bg(alpha(t.accent, "14")))
      .on_click((_e, cx) => this.choose(i, cx))
      .child(div().w(10).h(16).flex_none().flex().items_center()
        .when(on, (el) => el.child(svg(ICON("cursor")).size(9).text_color(t.accent))))
      .child(div().w(18).h(16).flex_none().flex().items_center().text_size(12).text_color(on ? t.accent : t.dim).child(`${o.n}.`))
      .child(v_flex().flex_1().min_w(0)
        .child(h_flex().w_full().min_w(0).h(16).gap(6).items_center()
          .when(Boolean(box), (el) => el.child(div().flex_none().font_family("Galmuri9").text_size(10).text_color(t.dim).child(box)))
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(fg).child(o.label))
          .when(o.free, (el) => el.child(this.small(t, s.typeInTerm, t.dim)))
          .when(Boolean(o.hint) && !o.free, (el) => el.child(this.small(t, o.hint, t.dim))))
        .children(o.details.map((d) => div().w_full().truncate().font_family("Galmuri9").text_size(10).text_color(t.dim).child(d))));
  }

  choices(t, w, r, hk) {
    const lang = currentLang();
    const s = STR[lang];
    const ask = r?.ask;
    if (!ask) {
      if (!r?.tail?.length && !hk && !r?.error) return div().flex_1();
      const log = formatHelpLog({ address: this.current, who: w, read: r, hook: hk, lang });
      if (this.logEditor && this.lastLogText !== log.plain) {
        this.lastLogText = log.plain;
        this.logEditor.set_value(log.plain);
      }
      return div().id("ph-log-box").w_full().flex_1().min_h(0).overflow_hidden()
        .border(1).border_color(alpha(t.border, "60")).bg(alpha(t.background, "c8"))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(this.logEditor
          ? Editor.new(this.logEditor).size_full()
          : div().p(8).font_family(NORMAL_FONT()).text_size(12.5).text_color(t.foreground).child(log.plain));
    }
    const note = ask.why === "multi" ? s.multiNote
      : ask.why === "typing" ? s.typingNote : null;
    return v_flex().w_full().flex_1().min_h(0).gap(2).overflow_hidden()
      .when(Boolean(note), (el) => el.child(div().pb(2).font_family("Galmuri9").text_size(10).text_color(t.working).child(note)))
      .children(ask.options.map((o, i) => this.option(t, o, i, ask, i === this.sel)));
  }

  status(t) {
    const s = STR[currentLang()];
    const text = this.busy === "checking" ? s.checkingAgain : this.note?.text ?? null;
    if (!text) return div().h(14).flex_none();
    const color = this.busy !== "checking" && this.note?.tone === "warn" ? t.blocked : this.note?.tone === "ok" ? t.done : t.accent;
    return h_flex().h(14).flex_none().gap(6).items_center().font_family("Galmuri9").text_size(10).text_color(color)
      .when(Boolean(this.busy), (el) => el.child(div().id("ph-wait").w(10).frames(["◐", "◓", "◑", "◒"], 160)))
      .child(div().flex_1().min_w(0).truncate().child(text));
  }

  footer(t) {
    const s = STR[currentLang()];
    const ask = this.reads[this.current]?.ask;
    const hint = ask?.answerable ? s.hintAnswer : s.hintLog;
    return h_flex().h(28).flex_none().gap(6).items_center()
      .child(this.button(t, "ph-go", s.goTerm, "monitor", () => this.goTo(this.current), !ask?.answerable))
      .child(this.button(t, "ph-copy-log", s.copyLog, "quill", (cx) => this.copyLog("log", cx), false))
      .child(this.button(t, "ph-copy-json", s.copyJson, null, (cx) => this.copyLog("json", cx), false))
      .child(div().flex_1().min_w(0))
      .child(div().flex_none().font_family("Galmuri9").text_size(9).text_color(t.dim).child(hint));
  }

  nobody(t) {
    const s = STR[currentLang()];
    const ch = protagonistOf(shared("usagi.prefs")?.protagonist);
    return v_flex().flex_1().min_h(0).gap(10).items_center().justify_center()
      .child(div().relative().size(84).border(2).border_color(alpha(ch.color, "a0")).bg(alpha(t.background, "c0"))
        .child(image(facePath(ch)).absolute().left(4).top(4).size(72).opacity(0.9)))
      .child(div().text_size(14).text_color(t.foreground).child(s.nobodyTitle(ch.cry)))
      .child(div().font_family("Galmuri9").text_size(10).text_color(t.dim).child(s.nobodySub));
  }

  render() {
    const s = STR[currentLang()];
    const t = theme();
    const q = this.queue();
    const address = this.current;
    const w = address ? this.who(address) : null;
    const r = address ? this.reads[address] : null;
    const hk = address ? hookForTerminal(address) : null;
    const root = v_flex().id("usagi-help").track_focus(this.handle).size_full().min_h(0).p(14).gap(8)
      .text_color(t.foreground).text_size(12)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => this.onKey(e, cx));
    const framed = this.window(t, root);
    if (!address) {
      return framed.child(this.header(t, null, q)).child(this.nobody(t))
        .child(h_flex().h(20).flex_none().justify_end().font_family("Galmuri9").text_size(10).text_color(t.dim).child(s.escClose));
    }
    return framed
      .child(this.header(t, w, q))
      .child(h_flex().w_full().min_w(0).flex_none().gap(12).items_start()
        .child(this.portrait(t, w.ch))
        .child(this.speech(t, w, r, hk)))
      .child(this.choices(t, w, r, hk))
      .child(this.status(t))
      .child(this.footer(t));
  }
}
