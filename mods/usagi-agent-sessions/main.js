// Usagi Agent Sessions: pixel-art session history list for mainstream AI CLIs inside the collapsible History sub-bar.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, terminals, agents, layout, run, theme, appHome, home, shared, setShared, props, checking, window } from "herdr";
import { FILTERS, formatShortAge, folderName, resumeArgv, filterAndGroup, shouldAutoRefreshOnRender, resolveSessionsAfterAttempt } from "./logic.js";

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

function findBlock(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findBlock(child, id);
    if (found) return found;
  }
  return null;
}

const AGENT_ORDER = ["antigravity", "pi", "opencode", "gemini", "kimi", "copilot"];

const META = {
  antigravity: { title: "Antigravity sessions", titleZh: "Antigravity 会话", logo: AGENT_ICON("antigravity"), emptyEn: "No Antigravity conversations found via `agy conversations list`.", emptyZh: "未通过 `agy conversations list` 发现会话。" },
  pi: { title: "Pi sessions", titleZh: "Pi 会话", logo: AGENT_ICON("pi"), emptyEn: "No Pi sessions found in ~/.pi/agent/sessions.", emptyZh: "未在 ~/.pi/agent/sessions 发现 Pi 会话。" },
  opencode: { title: "OpenCode sessions", titleZh: "OpenCode 会话", logo: AGENT_ICON("opencode"), emptyEn: "No OpenCode sessions found in opencode.db.", emptyZh: "未在 opencode.db 发现 OpenCode 会话。" },
  gemini: { title: "Gemini CLI sessions", titleZh: "Gemini CLI 会话", logo: AGENT_ICON("gemini"), emptyEn: "No Gemini CLI chats found in ~/.gemini/tmp/*/chats.", emptyZh: "未在 ~/.gemini/tmp/*/chats 发现 Gemini 会话。" },
  kimi: { title: "Kimi Code sessions", titleZh: "Kimi Code 会话", logo: AGENT_ICON("kimi"), emptyEn: "No Kimi Code sessions found in ~/.kimi-code or ~/.kimi.", emptyZh: "未在 ~/.kimi-code / ~/.kimi 发现 Kimi 会话。" },
  copilot: { title: "Copilot CLI sessions", titleZh: "Copilot CLI 会话", logo: AGENT_ICON("copilot"), emptyEn: "No Copilot CLI sessions found in ~/.copilot/session-state.", emptyZh: "未在 ~/.copilot/session-state 发现 Copilot 会话。" },
};
const FILTER_ZH = { all: "全部", "7d": "7天", "30d": "30天", older: "更早" };
const GROUP_ZH = { Today: "今天", Yesterday: "昨天", "Last 7 days": "近 7 天", "Last 30 days": "近 30 天", Older: "更早" };
const ageText = (ms, now, zh) => {
  const s = formatShortAge(ms, now);
  if (!zh) return s;
  if (s === "now") return "刚刚";
  return s.replace(/m$/, "分").replace(/h$/, "时").replace(/d$/, "天");
};

function savedFilter(agent) {
  try {
    const id = localStorage.getItem(`usagi.filter.${agent}`);
    return FILTERS.some((f) => f.id === id) ? id : "all";
  } catch {
    return "all";
  }
}

async function findNode() {
  try { if ((await exec("node", ["-v"], { timeout: 3000 })).code === 0) return "node"; } catch {}
  try {
    const r = await exec("sh", ["-c", 'ls -d "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.volta/bin/node /opt/homebrew/bin/node /usr/local/bin/node 2>/dev/null | sort -V | tail -1'], { timeout: 4000 });
    if (r.code === 0 && r.stdout.trim()) return r.stdout.trim();
  } catch {}
  return "node";
}

export default class UsagiAgentSessions extends View {
  init(_props, cx) {
    const rawAgent = props()?.agent ?? _props?.agent;
    this.agent = rawAgent in META ? rawAgent : "pi";
    this.sessions = null;
    this.initialTried = false;
    this.loading = false;
    this.nodeBin = null;
    this.filter = savedFilter(this.agent);
    this.alive = true;
    if (checking()) return;
    const idx = Math.max(0, AGENT_ORDER.indexOf(this.agent));
    cx.timer.after(300 + idx * 350, (cx) => {
      if (this.alive && this.shouldPollInBackground()) this.refresh(cx);
    });
    cx.timer.every(60000 + idx * 450, (cx) => {
      if (this.alive && this.shouldPollInBackground()) this.refresh(cx);
    });
  }

  close() {
    this.alive = false;
  }

  agentKey() {
    const raw = props()?.agent;
    return raw in META ? raw : (this.agent || "pi");
  }

  shouldPollInBackground() {
    if (window()?.visible === false) return false;
    const prefs = shared("usagi.prefs");
    if (prefs?.historyMenu !== true) return false;
    const key = `${this.agentKey()}Tab`;
    if (prefs?.[key] === false) return false;
    // Once initial badge counts are loaded, only re-poll every 60s when the History stack is actually active.
    if (this.sessions !== null && findBlock(layout(), "sessions")?.active !== "sessions-history") return false;
    return true;
  }

  refresh(cx, fromRender = false) {
    if (this.loading) return;
    this.initialTried = true;
    this.loading = true;
    if (!fromRender) cx.notify();
    const agent = this.agentKey();
    cx.spawn(async (cx) => {
      let loaded = null;
      try {
        this.nodeBin ??= await findNode();
        const script = `${appHome()}/mods/usagi-agent-sessions/list.mjs`;
        const r = await exec(this.nodeBin, ["--no-warnings", script, "--agent", agent], { timeout: 15000 });
        if (this.alive && r.code === 0 && r.stdout.trim()) {
          const parsed = JSON.parse(r.stdout);
          if (Array.isArray(parsed.sessions)) loaded = parsed.sessions;
        }
      } catch {}
      if (this.alive) {
        this.sessions = resolveSessionsAfterAttempt(this.sessions, loaded);
      }
      this.loading = false;
      if (this.alive) cx.notify();
    });
  }

  liveTerminalFor(s, allTerms) {
    const needle = s.path || s.id;
    return allTerms.find((k) => k.state === "live" && k.labels?.["herdr.space"]
      && (k.argv ?? []).some((a) => String(a).includes(s.id) || (needle && String(a).includes(needle))));
  }

  openSession(s, allTerms) {
    const existing = this.liveTerminalFor(s, allTerms);
    if (existing) {
      const docked = Array.isArray(shared("usagi.collapsedDocked")) && shared("usagi.collapsedDocked").some((e) => e?.terminal === existing.address);
      const inlineMap = shared("usagi.collapsedInline");
      const inlined = inlineMap && typeof inlineMap === "object" && Object.values(inlineMap).some((e) => e?.terminal === existing.address);
      if (docked || inlined) {
        setShared("usagi.expandRequest", { terminal: existing.address, pane: null, nonce: Date.now() });
      } else {
        run("agent.focus", { terminal: existing.address });
      }
      return;
    }
    const agent = this.agentKey();
    const argv = resumeArgv(agent, s);
    run("tab.new", {
      name: s.title.slice(0, 24),
      folder: s.cwd || home(),
      argv,
    });
  }

  render(cx) {
    const t = theme();
    const agent = this.agentKey();
    const meta = META[agent] ?? META.pi;
    const prefs = shared("usagi.prefs");
    const zh = prefs?.lang === "zh-CN";
    const nf = Boolean(prefs?.normalFont);
    if (shouldAutoRefreshOnRender({
      checkingMode: checking(),
      initialTried: this.initialTried,
      loading: this.loading,
      prefs,
      agent,
      sessionsActiveId: findBlock(layout(), "sessions")?.active ?? null,
    })) {
      this.refresh(cx, true);
    }
    const now = Date.now();
    const allTerms = terminals();
    const settled = shared("usagi.settledHelp");
    const liveAgents = new Map(agents().map((a) => {
      const tok = settled?.[a.address];
      const st = a.status === "blocked" && tok != null && (a.seq == null || tok === "*" || String(a.seq) === String(tok)) ? "idle" : a.status;
      return [a.address, st === a.status ? a : { ...a, status: st }];
    }));

    const list = this.sessions ?? [];
    const openTerms = [];
    for (const s of list) {
      const k = this.liveTerminalFor(s, allTerms);
      if (k) openTerms.push(k.address);
    }
    const openState = { listed: list.length, terminals: openTerms };
    if (!checking() && this.sessions !== null && JSON.stringify(shared(`sessions.open.${agent}`)) !== JSON.stringify(openState)) {
      setShared(`sessions.open.${agent}`, openState);
    }

    const { counts, groups } = filterAndGroup(list, this.filter, now);

    const headTitle = zh ? meta.titleZh : meta.title;
    const head = h_flex().flex_none().w_full().h(24).px(7).gap(6).items_center()
      .border_b(1).border_color(alpha(t.border, "48"))
      .child(image(meta.logo).size(13).flex_none())
      .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri11", headTitle, nf)).text_size(11).line_height(1.2).text_color(t.foreground).child(headTitle))
      .child(div().id(`uas-ref-${agent}`).size(18).flex_none().flex().items_center().justify_center()
        .text_color(this.loading ? t.accent : t.dim).cursor_pointer()
        .hover((s) => s.text_color(t.accent).bg(t.hover))
        .tooltip(zh ? "刷新会话列表" : "Refresh sessions")
        .on_click((_e, cx) => this.refresh(cx))
        .child(svg(ICON("refresh")).size(10).when(this.loading, (s) => s.spin(900))));

    const filterRow = h_flex().flex_none().w_full().h(22).px(6).gap(4).items_center()
      .border_b(1).border_color(alpha(t.border, "35"))
      .children(FILTERS.map((f) => {
        const on = this.filter === f.id;
        const fLabel = zh ? (FILTER_ZH[f.id] ?? f.label) : f.label;
        return h_flex().id(`uas-f-${agent}-${f.id}`).h(16).px(5).gap(3).items_center().cursor_pointer()
          .border(1).border_color(on ? t.accent : alpha(t.border, "00"))
          .bg(on ? alpha(t.accent, "20") : alpha(t.background, "00"))
          .font_family(uiFont("Galmuri9", fLabel, nf)).text_size(9.5).line_height(1.2).text_color(on ? t.foreground : t.dim)
          .hover((s) => s.text_color(t.foreground).bg(t.hover))
          .on_click((_e, cx) => {
            this.filter = f.id;
            try { localStorage.setItem(`usagi.filter.${agent}`, f.id); } catch {}
            cx.notify();
          })
          .child(fLabel)
          .child(div().text_color(on ? t.accent : t.dim).child(String(counts[f.id] ?? 0)));
      }));

    const inner = v_flex().w_full().px(5).py(4).gap(2);
    if (this.sessions === null) {
      const msg = zh ? "正在读取会话…" : "Loading sessions…";
      inner.child(div().p(8).font_family(uiFont("Galmuri9", msg, nf)).text_size(10).line_height(1.2).text_color(t.dim).child(msg));
    } else if (!groups.length) {
      const msg = zh ? meta.emptyZh : meta.emptyEn;
      inner.child(div().p(8).font_family(uiFont("Galmuri9", msg, nf)).text_size(10).line_height(1.25).text_color(t.dim).child(msg));
    } else {
      for (const [grpName, items] of groups) {
        const grpLabel = zh ? (GROUP_ZH[grpName] ?? grpName) : grpName;
        inner.child(div().px(4).pt(4).pb(2).font_family(uiFont("Galmuri9", grpLabel, nf)).text_size(9.5).line_height(1.2).text_color(t.dim).child(grpLabel));
        for (const s of items) {
          const term = this.liveTerminalFor(s, allTerms);
          const ag = term ? liveAgents.get(term.address) : null;
          const st = ag?.status ?? (term ? "idle" : null);
          const tip = [
            s.title,
            s.cwd ? `${zh ? "目录" : "Folder"}: ${s.cwd}` : null,
            s.model ? `${zh ? "模型" : "Model"}: ${s.model}` : null,
            s.turns ? `${zh ? "对话轮数" : "Turns"}: ${s.turns}` : null,
            term ? (zh ? "点击跳转到已打开标签页" : "Click: focus open tab") : (zh ? "点击在新标签页恢复此会话" : "Click: resume session in a new tab"),
          ].filter(Boolean).join("\n");
          const dirLabel = folderName(s.cwd).slice(0, 12);
          const ageLabel = ageText(s.updatedAt, now, zh);

          inner.child(h_flex().id(`uas-row-${agent}-${s.id}`).w_full().h(24).px(5).gap(6).items_center().cursor_pointer()
            .hover((el) => el.bg(t.hover))
            .tooltip(tip)
            .on_click(() => this.openSession(s, allTerms))
            .when(Boolean(st), (el) => el.child(
              div().size(6).flex_none().bg(st === "working" ? t.working : st === "blocked" ? t.blocked : st === "done" ? t.done : t.accent),
            ))
            .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri11", s.title, nf)).text_size(11.5).line_height(1.2).text_color(term ? t.foreground : t.muted).child(s.title))
            .child(div().flex_none().font_family(uiFont("Galmuri9", dirLabel, nf)).text_size(9).line_height(1.2).text_color(t.dim).child(dirLabel))
            .child(div().w(24).flex_none().text_right().font_family(uiFont("Galmuri9", ageLabel, nf)).text_size(9).line_height(1.2).text_color(t.dim).child(ageLabel)));
        }
      }
    }
    const body = div().id(`uas-body-${agent}`).flex_1().min_h(0).w_full().overflow_y_scrollbar().child(inner);

    return v_flex().id(`usagi-agent-sessions-${agent}`).size_full().min_h(0).overflow_hidden()
      .child(head)
      .child(filterRow)
      .child(body);
  }
}
