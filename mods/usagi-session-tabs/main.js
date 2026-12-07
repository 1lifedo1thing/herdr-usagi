// Usagi Session Tabs:
//   Main header mode (!props.sub): displays compact top-level tabs [Quota] [History ▾] [Hooks] + fold button.
//     History defaults OFF; when enabled and clicked, switches the stack to `sessions-history` which unfolds
//     the History sub-bar right underneath.
//   Sub header mode (props.sub === true): displays [Herdr] [Claude] [Codex] [Pi] [OpenCode] with pixel logos
//     and live status badges directly below the top header when History is active.
import * as fs from "fs/promises";
import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, spaces, layout, theme, run, shared, props, home, knownAgents, checking, window } from "herdr";

const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const AGENT_ICON = (n) => `mods/usagi-chrome/icons/agents/${n}.svg`;
const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;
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

const TOP_PANELS = {
  "sessions-quota": { kind: "quota", prefKey: "quotaPanel", labelEn: "Quota", labelZh: "额度", aboutEn: "Official plan usage limits", aboutZh: "官方/合法渠道额度监控", svg: ICON("quota") },
  "sessions-history": { kind: "history", prefKey: "historyMenu", labelEn: "History", labelZh: "历史", aboutEn: "Expand mainstream AI session history below", aboutZh: "点开下方切换主流 AI 历史记录", svg: ICON("history") },
  "sessions-hooks": { kind: "hooks", prefKey: "hooksTab", labelEn: "Hooks", labelZh: "钩子", aboutEn: "Triggered agent hooks & logs", aboutZh: "已触发的 Hook 与日志", svg: ICON("bolt") },
};

const SUB_PANELS = {
  "sessions-herdr": { kind: "herdr", prefKey: "herdrTab", label: "Herdr", about: "Claude and Codex sessions started in Herdr tabs", aboutZh: "在 Herdr 标签页启动的 Claude 与 Codex 会话", svg: ICON("monitor") },
  "sessions-claude": { kind: "claude", prefKey: "claudeTab", label: "Claude", about: "Claude desktop app & CLI sessions", aboutZh: "Claude 桌面端与 CLI 本地会话", image: AGENT_ICON("claude") },
  "sessions-codex": { kind: "codex", prefKey: "codexTab", label: "Codex", about: "Codex app threads", aboutZh: "Codex 线程历史记录", image: AGENT_ICON("codex") },
  "sessions-antigravity": { kind: "antigravity", prefKey: "antigravityTab", optional: true, label: "Agy", about: "Antigravity conversations (`agy conversations list`)", aboutZh: "Antigravity 会话（`agy conversations list`）", image: AGENT_ICON("antigravity") },
  "sessions-hermes": { kind: "hermes", prefKey: "hermesTab", label: "Hermes", about: "Saved Hermes sessions on this machine", aboutZh: "本机的 Hermes 已保存会话", image: AGENT_ICON("hermes") },
  "sessions-pi": { kind: "pi", prefKey: "piTab", optional: true, label: "Pi", about: "Pi coding agent sessions (~/.pi/agent/sessions)", aboutZh: "Pi Coding Agent 本地会话 (~/.pi/agent/sessions)", image: AGENT_ICON("pi") },
  "sessions-opencode": { kind: "opencode", prefKey: "opencodeTab", optional: true, label: "OpenCode", about: "OpenCode local sessions (opencode.db)", aboutZh: "OpenCode 本地会话 (opencode.db)", image: AGENT_ICON("opencode") },
  "sessions-gemini": { kind: "gemini", prefKey: "geminiTab", optional: true, label: "Gemini", about: "Gemini CLI local chats (~/.gemini/tmp/*/chats)", aboutZh: "Gemini CLI 本地对话 (~/.gemini/tmp/*/chats)", image: AGENT_ICON("gemini") },
  "sessions-kimi": { kind: "kimi", prefKey: "kimiTab", optional: true, label: "Kimi", about: "Kimi Code CLI sessions (~/.kimi-code / ~/.kimi)", aboutZh: "Kimi Code CLI 会话 (~/.kimi-code / ~/.kimi)", image: AGENT_ICON("kimi") },
  "sessions-copilot": { kind: "copilot", prefKey: "copilotTab", optional: true, label: "Copilot", about: "GitHub Copilot CLI sessions (~/.copilot/session-state)", aboutZh: "GitHub Copilot CLI 会话 (~/.copilot/session-state)", image: AGENT_ICON("copilot") },
};

const HISTORY_KINDS = ["herdr", "claude", "codex", "antigravity", "hermes", "pi", "opencode", "gemini", "kimi", "copilot"];
const REQUEST_KINDS = ["herdr", "claude", "codex"];
const PICK_FOR = 15000;
const FOLDED_H = 32;
const DEFAULT_WEIGHT = 1.85;

function hasActiveSessionRequest(now = Date.now()) {
  for (const kind of REQUEST_KINDS) {
    const req = shared(`sessions.request.${kind}`);
    if (req?.at && now - req.at <= PICK_FOR) return true;
  }
  return false;
}

function findNode(node, test) {
  if (!node) return null;
  if (test(node)) return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, test);
    if (found) return found;
  }
  return null;
}

function mainStack(root = layout()) {
  const named = props()?.stack;
  return findNode(root, (n) => n.type === "stack" && (typeof named === "string" ? n.id === named : n.id === "sessions"));
}

function historyStack(root = layout()) {
  return findNode(root, (n) => n.type === "stack" && n.id === "sessions-history");
}

function effectiveLiveAgents() {
  const settled = shared("usagi.settledHelp");
  return new Map(agents().map((a) => {
    const tok = settled?.[a.address];
    const st = a.status === "blocked" && tok != null && (a.seq == null || tok === "*" || String(a.seq) === String(tok)) ? "idle" : a.status;
    return [a.address, st === a.status ? a : { ...a, status: st }];
  }));
}

function countsForKind(kind, live, prefs = null) {
  if (kind === "quota") {
    const q = shared("usagi.quota.summary");
    const prefMode = (prefs ?? shared("usagi.prefs"))?.quotaDisplayMode === "used" ? "used" : "remaining";
    const mode = q?.mode ?? prefMode;
    const displayPct = q?.displayPct != null
      ? q.displayPct
      : (mode === "used" ? (q?.maxPct ?? null) : (q?.minRemainingPct ?? (q?.maxPct != null ? 100 - q.maxPct : null)));
    return { loaded: Boolean(q), listed: q?.cards ?? 0, open: [], blocked: [], working: [], done: [], maxPct: displayPct, mode };
  }
  if (kind === "hooks") {
    const data = shared("usagi.hooks");
    const now = Date.now();
    const active = Object.values(data?.active ?? {}).filter((h) => Number(h?.until) > now);
    const toAgent = (h) => live.get(h.terminal) ?? { address: h.terminal, tab_name: h.hook, space: null, space_name: h.event };
    return {
      loaded: Boolean(data),
      listed: data?.recent?.length ?? 0,
      open: active.map(toAgent),
      blocked: active.filter((h) => h.status === "blocked" || h.status === "error").map(toAgent),
      working: active.filter((h) => h.status === "running").map(toAgent),
      done: active.filter((h) => h.status === "allow").map(toAgent),
    };
  }
  if (kind === "history") {
    const seen = new Set();
    let listed = 0;
    let loaded = false;
    for (const k of HISTORY_KINDS) {
      const open = shared(`sessions.open.${k}`);
      if (!open) continue;
      loaded = true;
      listed += open.listed ?? 0;
      for (const t of open.terminals ?? []) seen.add(t);
    }
    const mine = [...seen].map((addr) => live.get(addr)).filter(Boolean);
    const by = (status) => mine.filter((a) => a.status === status);
    return { loaded, listed, open: mine, blocked: by("blocked"), working: by("working"), done: by("done") };
  }
  const open = shared(`sessions.open.${kind}`);
  const mine = [...new Set(open?.terminals ?? [])].map((address) => live.get(address)).filter(Boolean);
  const by = (status) => mine.filter((a) => a.status === status);
  return { loaded: Boolean(open), listed: open?.listed ?? 0, open: mine, blocked: by("blocked"), working: by("working"), done: by("done") };
}

export default class UsagiSessionTabs extends View {
  init(_props, cx) {
    this.width = null;
    this.handed = new Set();
    this.avail = { antigravity: false, pi: false, opencode: false, gemini: false, kimi: false, copilot: false };
    if (checking()) return;
    if (props()?.sub || _props?.sub) {
      cx.spawn(async (cx) => {
        const h = home();
        let installed = [];
        try { installed = (await knownAgents()).filter((a) => a.installed).map((a) => a.key); } catch {}
        const [hasAgy, hasPiDir, hasOcDb, hasGem, hasKimiA, hasKimiB, hasCopilot] = await Promise.all([
          fs.exists(`${h}/.gemini/antigravity-cli/conversations`).catch(() => false),
          fs.exists(`${h}/.pi/agent/sessions`).catch(() => false),
          fs.exists(`${h}/.local/share/opencode/opencode.db`).catch(() => false),
          fs.exists(`${h}/.gemini/tmp`).catch(() => false),
          fs.exists(`${h}/.kimi-code/sessions`).catch(() => false),
          fs.exists(`${h}/.kimi/sessions`).catch(() => false),
          fs.exists(`${h}/.copilot/session-state`).catch(() => false),
        ]);
        this.avail = {
          antigravity: Boolean(hasAgy || installed.includes("antigravity")),
          pi: Boolean(hasPiDir || installed.includes("pi")),
          opencode: Boolean(hasOcDb || installed.includes("opencode")),
          gemini: Boolean(hasGem || installed.includes("gemini")),
          kimi: Boolean(hasKimiA || hasKimiB || installed.includes("kimi")),
          copilot: Boolean(hasCopilot || installed.includes("copilot")),
        };
        cx.notify();
      });
    }
  }

  forward(topStack, subStack, cx) {
    if (!topStack || !subStack) return;
    const subChildren = subStack.children ?? [];
    for (const child of subChildren) {
      const meta = SUB_PANELS[child.id];
      if (!meta || meta.optional) continue;
      const key = `sessions.request.${meta.kind}`;
      const req = shared(key);
      if (!req?.at || Date.now() - req.at > PICK_FOR) continue;
      const id = `${meta.kind}:${req.at}`;
      if (this.handed.has(id)) continue;
      if (this.handed.size > 50) this.handed.clear();
      this.handed.add(id);
      cx.spawn(async (cx) => {
        if (topStack.active !== "sessions-history") run("layout.select", { stack: topStack.id, child: "sessions-history" });
        if (subStack.active !== child.id) run("layout.select", { stack: subStack.id, child: child.id });
        for (let wait = 150; Date.now() - req.at < PICK_FOR; wait = 500) {
          await cx.sleep(wait);
          if (shared(key)?.at !== req.at) return;
          run(`${meta.kind}-sessions.request`);
        }
      });
    }
  }

  renderSub(t, prefs) {
    const stack = historyStack();
    if (!stack) return div().size_full();
    const tabs = (stack.children ?? [])
      .filter((c) => {
        const meta = SUB_PANELS[c.id];
        if (!meta || c.hidden) return false;
        if (prefs[meta.prefKey] === false) return false;
        if (meta.optional && this.avail[meta.kind] === false) return false;
        return true;
      })
      .map((c) => ({ child: c.id, ...SUB_PANELS[c.id] }));

    const active = tabs.find((x) => x.child === stack.active)?.child ?? tabs[0]?.child;
    if (active && stack.active !== active && !tabs.some((x) => x.child === stack.active) && !hasActiveSessionRequest()) {
      run("layout.select", { stack: stack.id, child: active });
    }

    const live = effectiveLiveAgents();
    const here = spaces().find((s) => s.active)?.id;
    const zh = prefs.lang === "zh-CN";
    const nf = Boolean(prefs.normalFont);
    const names = (list) => list.slice(0, 3).map((a) => `${a.tab_name || a.address}${a.space && a.space !== here ? ` (${a.space_name})` : ""}`).join(", ") + (list.length > 3 ? ` +${list.length - 3}` : "");
    const iconOf = (tab, size) => (tab.svg ? svg(tab.svg).size(size).flex_none().text_color(t.accent) : image(tab.image).w(size).h(size).flex_none());
    const items = tabs.map((tab) => ({ tab, c: countsForKind(tab.kind, live, prefs), on: tab.child === active }));

    const badges = (c) => [
      c.blocked.length ? div().flex_none().h(13).min_w(13).px(2).flex().items_center().justify_center().bg(t.blocked)
        .text_color(t.accent_foreground).font_family(uiFont("Galmuri9", "1", nf)).text_size(9).line_height(1.15).child(String(c.blocked.length)) : null,
      c.working.length ? h_flex().flex_none().gap(1).items_center().text_color(t.working).font_family(uiFont("Galmuri9", "1", nf)).text_size(9).line_height(1.15)
        .child(div().frames(["◐", "◓", "◑", "◒"], 800)).child(String(c.working.length)) : null,
      c.done.length ? h_flex().flex_none().gap(1).items_center().text_color(t.done).font_family(uiFont("Galmuri9", "1", nf)).text_size(9).line_height(1.15)
        .child("★").child(String(c.done.length)) : null,
    ].filter(Boolean);

    const digits = (n) => 6 * String(n).length;
    const badgeW = (c) => (c.blocked.length ? 12 + digits(c.blocked.length) : 0) + (c.working.length ? 14 + digits(c.working.length) : 0) + (c.done.length ? 14 + digits(c.done.length) : 0);
    const tabW = (x, label) => 22 + (label ? 5 + 7 * x.tab.label.length : 0) + badgeW(x.c);
    const room = (this.width ?? Infinity) - 10 - 3 * Math.max(0, items.length - 1);
    const fits = (labelFn) => items.reduce((n, x) => n + tabW(x, labelFn(x)), 0) <= room;
    const all = () => true, shownOnly = (x) => x.on, none = () => false;
    const labelled = fits(all) ? all : fits(shownOnly) ? shownOnly : none;

    return h_flex().id("st-sub-root")
      .on_size_change((size, cx) => { if (this.width !== size.width) { this.width = size.width; cx.notify(); } })
      .size_full().min_w(0).px(5).gap(3).items_center().overflow_x_scrollbar()
      .bg(alpha(t.background, "55")).border_b(1).border_color(alpha(t.border, "50"))
      .text_size(11)
      .children(items.map((x) => {
        const { tab, c, on } = x;
        const pip = c.blocked.length ? t.blocked : c.working.length ? t.working : c.done.length ? t.done : null;
        const tip = [
          `${tab.label} · ${zh ? (tab.aboutZh ?? tab.about) : tab.about}`,
          c.loaded ? (zh ? `共 ${c.listed} 条 · ${c.open.length} 个已打开` : `${c.listed} listed · ${c.open.length} open`) : null,
          c.blocked.length ? `${zh ? "需要你处理" : "Needs you"}: ${names(c.blocked)}` : null,
          c.working.length ? `${zh ? "运行中" : "Working"}: ${names(c.working)}` : null,
          c.done.length ? `${zh ? "已完成" : "Finished"}: ${names(c.done)}` : null,
        ].filter(Boolean).join("\n");
        return h_flex().id(`st-sub-${tab.child}`).relative().h(20).px(5).gap(4).flex_none().items_center()
          .border(1).border_color(on ? t.accent : alpha(t.border, "55"))
          .bg(on ? alpha(t.accent, "22") : alpha(t.background, "60"))
          .text_color(on ? t.foreground : t.muted)
          .cursor_pointer().hover((el) => el.bg(t.hover).text_color(t.foreground).border_color(alpha(t.accent, "aa")))
          .tooltip(tip)
          .on_click(() => { if (tab.child !== active) run("layout.select", { stack: stack.id, child: tab.child }); })
          .child(iconOf(tab, 12))
          .when(labelled(x), (el) => el.child(div().flex_none().font_family(uiFont("Galmuri9", tab.label, nf)).text_size(10).line_height(1.15).child(tab.label)))
          .when(labelled(x), (el) => el.children(badges(c)))
          .when(!labelled(x) && Boolean(pip), (el) => el.child(div().absolute().top(1).right(1).size(4).bg(pip)));
      }));
  }

  render(cx) {
    const t = theme();
    const prefs = shared("usagi.prefs") ?? {};
    if (props()?.sub) return this.renderSub(t, prefs);

    const root = layout();
    const stack = mainStack(root);
    if (!stack) return div().size_full();
    const zh = prefs.lang === "zh-CN";
    const nf = Boolean(prefs.normalFont);
    const showFold = prefs.historyFoldButton !== false;
    const isEnabled = (meta) => {
      if (meta.prefKey === "historyMenu") return prefs.historyMenu === true;
      return prefs[meta.prefKey] !== false;
    };
    const tabs = (stack.children ?? [])
      .filter((c) => {
        const meta = TOP_PANELS[c.id];
        return !c.hidden && meta && isEnabled(meta);
      })
      .map((c) => ({
        child: c.id,
        ...TOP_PANELS[c.id],
        label: zh ? TOP_PANELS[c.id].labelZh : TOP_PANELS[c.id].labelEn,
        about: zh ? TOP_PANELS[c.id].aboutZh : TOP_PANELS[c.id].aboutEn,
      }));

    const active = tabs.find((x) => x.child === stack.active)?.child ?? tabs[0]?.child;
    if (active && stack.active !== active && !tabs.some((x) => x.child === stack.active) && !hasActiveSessionRequest()) {
      run("layout.select", { stack: stack.id, child: active });
    }
    this.forward(stack, historyStack(root), cx);

    const live = effectiveLiveAgents();
    const sideW = findNode(root, (n) => n.id === "sidebar")?.size?.px;
    const rail = (sideW ?? Infinity) < 160;
    const folded = typeof stack.size?.px === "number" && stack.size.px <= 44;
    const restoreWeight = () => {
      try {
        const w = Number(localStorage.getItem("usagi.sessions.weight"));
        if (Number.isFinite(w) && w > 0.2) return w;
      } catch {}
      return DEFAULT_WEIGHT;
    };
    const toggleFold = () => {
      if (folded) {
        run("layout.resize", { id: stack.id, weight: restoreWeight() });
      } else {
        const w = typeof stack.size?.weight === "number" && stack.size.weight > 0.2 ? stack.size.weight : restoreWeight();
        try { localStorage.setItem("usagi.sessions.weight", String(w)); } catch {}
        run("layout.resize", { id: stack.id, px: FOLDED_H });
      }
    };
    const select = (tab) => {
      if (folded) toggleFold();
      if (tab.child !== active) run("layout.select", { stack: stack.id, child: tab.child });
    };

    const iconOf = (tab, size) => svg(tab.svg).size(size).flex_none().text_color(tab.kind === "hooks" ? "#ffd35a" : t.accent);
    const items = tabs.map((tab) => ({ tab, c: countsForKind(tab.kind, live, prefs), on: tab.child === active }));

    if (rail) {
      return h_flex().id("st-root").size_full().px(1).gap(1).items_center()
        .children(items.map(({ tab, c, on }) => {
          const pip = c.blocked.length ? t.blocked : c.working.length ? t.working : c.done.length ? t.done : null;
          return div().id(`st-${tab.child}`).relative().flex_1().min_w(0).h(22).flex().items_center().justify_center()
            .border_b(2).border_color(on ? t.accent : alpha(t.border, "00"))
            .when(on, (el) => el.bg(alpha(t.accent, "1c")))
            .cursor_pointer().hover((el) => el.bg(t.hover))
            .tooltip(`${tab.label} · ${tab.about}`)
            .on_click(() => select(tab))
            .child(iconOf(tab, 12))
            .when(Boolean(pip), (el) => el.child(div().absolute().top(1).right(0).size(4).bg(pip)));
        }));
    }

    const badges = (tab, c) => {
      if (tab.kind === "quota" && c.maxPct != null) {
        const isRem = c.mode !== "used";
        const color = isRem
          ? (c.maxPct <= 10 ? t.blocked : c.maxPct <= 30 ? t.working : t.done)
          : (c.maxPct >= 90 ? t.blocked : c.maxPct >= 70 ? t.working : t.muted);
        const pctStr = `${Math.round(c.maxPct)}%`;
        return [div().flex_none().font_family(uiFont("Galmuri9", pctStr, nf)).text_size(9).line_height(1.15).text_color(color).child(pctStr)];
      }
      return [
        c.blocked.length ? div().flex_none().h(14).min_w(14).px(3).flex().items_center().justify_center().bg(t.blocked)
          .text_color(t.accent_foreground).font_family(uiFont("Galmuri9", "1", nf)).text_size(10).line_height(1.15).child(String(c.blocked.length)) : null,
        c.working.length ? h_flex().flex_none().gap(1).items_center().text_color(t.working).font_family(uiFont("Galmuri9", "1", nf)).text_size(10).line_height(1.15)
          .child(div().frames(["◐", "◓", "◑", "◒"], 800)).child(String(c.working.length)) : null,
        c.done.length ? h_flex().flex_none().gap(1).items_center().text_color(t.done).font_family(uiFont("Galmuri9", "1", nf)).text_size(10).line_height(1.15)
          .child("★").child(String(c.done.length)) : null,
      ].filter(Boolean);
    };

    const tipOf = (tab, c, on) => [
      `${tab.label} · ${tab.about}`,
      tab.kind === "hooks"
        ? (zh ? `共 ${c.listed} 条 Hook 记录` : `${c.listed} hook events recorded`)
        : tab.kind === "history" && c.loaded
          ? (zh ? `共 ${c.listed} 条历史 · ${c.open.length} 个已打开` : `${c.listed} sessions · ${c.open.length} open`)
          : null,
      folded ? (zh ? "点击展开面板" : "Click: expand panel") : on ? null : (zh ? "点击切换" : "Click: switch"),
    ].filter(Boolean).join("\n");

    // Responsive width fitting so English labels ("Quota / History / Hooks") and narrow sidebars NEVER clip the fold button!
    const labelPx = (str) => [...String(str)].reduce((n, ch) => n + (/[\u3400-\u9fff]/.test(ch) ? 12 : 7.5), 0);
    const digits = (n) => 6 * String(n).length;
    const badgePx = (tab, c) => {
      if (tab.kind === "quota" && c.maxPct != null) return 28;
      return (c.blocked.length ? 16 + digits(c.blocked.length) : 0)
        + (c.working.length ? 16 + digits(c.working.length) : 0)
        + (c.done.length ? 16 + digits(c.done.length) : 0);
    };
    const panelW = this.width ?? ((sideW ?? 292) - 4);
    const room = panelW - 12 - (showFold ? 26 : 0) - 4 * Math.max(0, items.length - 1);
    const calcW = (labelFn, showCursor, padX) => items.reduce((sum, x) => {
      const hasL = labelFn(x);
      const chev = x.tab.kind === "history" && hasL ? 11 : 0;
      const cur = showCursor && x.on && !folded ? 11 : 0;
      const bdg = hasL ? badgePx(x.tab, x.c) : 0;
      return sum + padX * 2 + 4 + 11 + cur + (hasL ? 4 + labelPx(x.tab.label) : 0) + chev + (bdg ? 4 + bdg : 0);
    }, 0);
    const allFn = () => true, activeOnlyFn = (x) => x.on, noneFn = () => false;
    let labelled = allFn;
    let showCursor = true;
    let padX = 6;
    if (calcW(allFn, true, 6) <= room) {
      labelled = allFn; showCursor = true; padX = 6;
    } else if (calcW(allFn, false, 4) <= room) {
      labelled = allFn; showCursor = false; padX = 4;
    } else if (calcW(activeOnlyFn, false, 5) <= room) {
      labelled = activeOnlyFn; showCursor = false; padX = 5;
    } else {
      labelled = noneFn; showCursor = false; padX = 5;
    }

    const emptyLabel = zh ? "页签已全部关闭" : "All sections hidden";
    return h_flex().id("st-root")
      .on_size_change((size, cx) => { if (this.width !== size.width) { this.width = size.width; cx.notify(); } })
      .size_full().min_w(0).px(6).gap(4).items_center().overflow_hidden().text_size(11.5)
      .children(items.map((x) => {
        const { tab, c, on } = x;
        const isHistory = tab.kind === "history";
        const showL = labelled(x);
        const pip = c.blocked.length ? t.blocked : c.working.length ? t.working : c.done.length ? t.done : null;
        return h_flex().id(`st-${tab.child}`).relative().h(22).px(padX).gap(3).flex_none().items_center().border(2)
          .border_color(on && !folded ? t.accent : alpha(t.border, "70"))
          .bg(on && !folded ? alpha(t.accent, "1c") : alpha(t.background, "6b"))
          .text_color(on ? t.foreground : t.muted)
          .cursor_pointer().hover((el) => el.bg(t.hover).text_color(t.foreground))
          .tooltip(tipOf(tab, c, on))
          .on_click(() => select(tab))
          .when(showCursor && on && !folded, (el) => el.child(svg(ICON("cursor")).size(8).flex_none().text_color(t.accent)))
          .child(iconOf(tab, 11))
          .when(showL, (el) => el.child(div().flex_none().font_family(uiFont("Galmuri11", tab.label, nf)).text_size(11).line_height(1.15).child(tab.label)))
          .when(showL && isHistory, (el) => el.child(svg(ICON(on && !folded ? "chevron-down" : "chevron-right")).size(8).flex_none().text_color(on ? t.accent : t.dim)))
          .when(showL, (el) => el.children(badges(tab, c)))
          .when(!showL && Boolean(pip), (el) => el.child(div().absolute().top(1).right(1).size(4).bg(pip)));
      }))
      .when(items.length === 0, (el) => el.child(div().id("st-empty").font_family(uiFont("Galmuri9", emptyLabel, nf)).text_size(10).line_height(1.2).text_color(t.dim).child(emptyLabel)))
      .child(div().flex_1().min_w(0))
      .when(showFold, (el) => el.child(
        div().id("st-fold").size(22).flex_none().flex().items_center().justify_center()
          .border(1).border_color(folded ? alpha(t.accent, "99") : alpha(t.border, "60"))
          .bg(folded ? alpha(t.accent, "1c") : alpha(t.background, "55"))
          .text_color(folded ? t.accent : t.dim)
          .cursor_pointer().hover((s) => s.bg(t.hover).border_color(t.accent).text_color(t.accent))
          .tooltip(folded ? (zh ? "展开面板" : "Expand panel") : (zh ? "收起面板" : "Collapse panel"))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => toggleFold())
          .child(svg(ICON(folded ? "chevron-up" : "chevron-down")).size(10)),
      ));
  }
}
