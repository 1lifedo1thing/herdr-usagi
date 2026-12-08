// Usagi Quota: default-ON stacked quota cards styled in 16-bit Usagi pixel RPG aesthetics.
// Matches the uploaded reference layout: product pixel logo header + account subtitle + Active pill,
// followed by 5-hour / Weekly rows with reset countdown, percentage, and color-coded pixel progress bars.
// 100% legal/official data via fetch.mjs (official `agy usage --json`, `codex app-server`, statusLine, opencode.db).
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, run, theme, settings, appHome, home, shared, setShared, checking, window } from "herdr";
import {
  FORCE_MIN_MS,
  barTone,
  formatWindowLabel,
  formatResetCountdown,
  formatAgo,
  localizeUsageMessage,
  filterQuotaCards,
  summarizeQuota,
} from "./logic.js";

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
const mix = (a, b, k) => {
  const ch = (c, i) => parseInt(String(c).slice(1 + i * 2, 3 + i * 2), 16) || 0;
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - k) + ch(b, i) * k).toString(16).padStart(2, "0")).join("")}`;
};
const fmtTok = (n, zh) => {
  if (!(n > 0)) return "0";
  if (zh) return n >= 1e8 ? `${(n / 1e8).toFixed(2)}亿` : n >= 1e4 ? `${(n / 1e4).toFixed(1)}万` : String(Math.round(n));
  return n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n));
};

const PRODUCT_LOGO = {
  antigravity: AGENT_ICON("antigravity"),
  claude: AGENT_ICON("claude"),
  codex: AGENT_ICON("codex"),
  opencode: AGENT_ICON("opencode"),
  pi: AGENT_ICON("pi"),
  gemini: AGENT_ICON("gemini"),
  kimi: AGENT_ICON("kimi"),
  copilot: AGENT_ICON("copilot"),
};

const SECTION_ZH = {
  "Gemini Models": "Gemini 模型",
  "Claude & GPT": "Claude 与 GPT",
  Models: "模型组",
};
const SUBTITLE_ZH = {
  "Local SQLite activity (7d)": "本地 SQLite 记录 (7天)",
  "Local session logs (7d)": "本地会话日志 (7天)",
  "Local chat logs (7d)": "本地聊天日志 (7天)",
  "Local wire transcripts (7d)": "本地会话日志 (7天)",
  "OpenCode Go (local estimate)": "OpenCode Go (本地估算)",
};
const localizeSecTitle = (title, zh) => (zh ? (SECTION_ZH[title] ?? title) : title);
const localizeSubtitle = (c, zh) => {
  if (!zh) return c.subtitle || "";
  if (c.subtitle && SUBTITLE_ZH[c.subtitle]) return SUBTITLE_ZH[c.subtitle];
  if (Array.isArray(c.sections) && c.sections.length && c.subtitle === c.sections.map((s) => s.title).join(" · ")) {
    return c.sections.map((s) => localizeSecTitle(s.title, true)).join(" · ");
  }
  return c.subtitle || "";
};

const REFRESH_MS = 5 * 60 * 1000;
async function findNode() {
  try { if ((await exec("node", ["-v"], { timeout: 3000 })).code === 0) return "node"; } catch {}
  if (settings()?.wsl || platform() !== "windows") {
    try {
      const r = await exec("sh", ["-c", 'ls -d "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.volta/bin/node /opt/homebrew/bin/node /usr/local/bin/node 2>/dev/null | sort -V | tail -1'], { timeout: 4000 });
      if (r.code === 0 && r.stdout.trim()) return r.stdout.trim();
    } catch {}
  }
  return "node";
}

export default class UsagiQuota extends View {
  init(_props, cx) {
    this.cards = [];
    this.checkedAt = 0;
    this.loading = false;
    this.lastForceAt = 0;
    this.nodeBin = null;
    this.alive = true;
    if (checking()) return;
    // Step 1: instant read of local caches (<50ms) so cards appear immediately.
    this.runFetch(cx, ["--fast"], () => {
      // Step 2: refresh official CLI caches if stale (respects 5-min TTL inside fetch.mjs).
      this.runFetch(cx, []);
    });
    cx.timer.every(REFRESH_MS, (cx) => {
      if (this.alive) this.runFetch(cx, []);
    });
    // Refresh countdown text once per minute cleanly without re-running CLIs.
    cx.timer.every(60000, (cx) => {
      if (this.alive && window()?.visible !== false) cx.notify();
    });
  }

  close() {
    this.alive = false;
  }

  runFetch(cx, flags, after = null) {
    if (this.loading) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        this.nodeBin ??= await findNode();
        const wsl = Boolean(settings()?.wsl);
        const rawHome = String(appHome() ?? "");
        const homeDir = !rawHome || rawHome === "/" || /^[A-Za-z]:[\\/]+$/.test(rawHome) ? rawHome : rawHome.replace(/[\\/]+$/, "");
        const script = wsl ? "./mods/usagi-quota/fetch.mjs" : `${homeDir.replace(/[\\/]+$/, "")}/mods/usagi-quota/fetch.mjs`;
        const r = await exec(this.nodeBin, ["--no-warnings", script, ...flags], wsl ? { cwd: homeDir, timeout: 30000 } : { timeout: 30000 });
        if (this.alive && r.code === 0 && r.stdout.trim()) {
          const parsed = JSON.parse(r.stdout);
          if (Array.isArray(parsed.cards)) {
            this.cards = parsed.cards;
            this.checkedAt = parsed.checkedAt || parsed.at || Date.now();
            const prefs = shared("usagi.prefs") ?? {};
            const mode = prefs.quotaDisplayMode === "used" ? "used" : "remaining";
            const summary = summarizeQuota(filterQuotaCards(this.cards, prefs.quotaProviders), mode);
            if (JSON.stringify(shared("usagi.quota.summary")) !== JSON.stringify(summary)) {
              setShared("usagi.quota.summary", summary);
            }
          }
        }
      } catch {}
      this.loading = false;
      if (this.alive) cx.notify();
      if (this.alive && after) after();
    });
  }

  manualRefresh(cx) {
    const now = Date.now();
    const force = now - this.lastForceAt >= FORCE_MIN_MS;
    const flags = force ? ["--force"] : [];
    this.lastForceAt = now;
    this.runFetch(cx, flags);
    if (force && !checking()) run("usage-gauge.refresh");
  }

  render(cx) {
    const t = theme();
    const prefs = shared("usagi.prefs") ?? {};
    const nf = Boolean(prefs.normalFont);
    const lang = prefs.lang === "zh-CN" ? "zh-CN" : "en";
    const zh = lang === "zh-CN";
    const mode = prefs.quotaDisplayMode === "used" ? "used" : "remaining";
    const isRemaining = mode === "remaining";
    const now = Date.now();
    const visibleCards = filterQuotaCards(this.cards, prefs.quotaProviders);
    if (!checking() && this.cards.length) {
      const summary = summarizeQuota(visibleCards, mode);
      const sumJson = JSON.stringify(summary);
      if (sumJson !== this.lastSummaryJson) {
        this.lastSummaryJson = sumJson;
        if (JSON.stringify(shared("usagi.quota.summary")) !== sumJson) {
          setShared("usagi.quota.summary", summary);
        }
      }
    }

    const toneColor = (pct) => {
      const tone = barTone(pct, mode);
      if (tone === "danger") return "#ff6b6b";
      if (tone === "warn") return "#ffbe55";
      if (tone === "ok") return isRemaining ? "#6ee7b7" : "#8bb8ff";
      return t.dim;
    };

    const meterRow = (m) => {
      const rawUsed = m.usedPct;
      const rawRem = m.remainingPct != null ? m.remainingPct : (rawUsed != null ? 100 - rawUsed : null);
      const pct = isRemaining ? rawRem : rawUsed;
      const fill = toneColor(pct);
      const highlight = mix(fill, "#ffffff", 0.35);
      const label = formatWindowLabel(m.window, lang);
      const resetText = m.resetMs ? formatResetCountdown(m.resetMs, now, lang) : "";
      const pctText = pct == null ? "—" : `${pct}%`;
      const pctW = pct == null ? 0 : Math.max(pct > 0 ? 3 : 0, Math.min(100, pct));
      const warnText = pct != null && (isRemaining ? pct <= 30 : pct >= 70);

      return v_flex().w_full().gap(3)
        .child(h_flex().w_full().min_w(0).h(15).gap(4).items_center()
          .child(div().flex_none().font_family(uiFont("Galmuri9", label, nf)).text_size(10).line_height(1.2).text_color(t.foreground).child(label))
          .child(div().flex_1().min_w(0).truncate().text_right().font_family(uiFont("Galmuri9", resetText, nf)).text_size(9.5).line_height(1.2).text_color(t.dim).child(resetText))
          .child(div().w(30).flex_none().text_right().font_family(uiFont("Galmuri9", pctText, nf)).text_size(10).line_height(1.2).font_semibold().text_color(warnText ? fill : t.foreground).child(pctText)))
        .child(div().relative().w_full().h(6).border(1).border_color(alpha(t.border, "55")).bg(alpha(t.background, "c8")).overflow_hidden()
          .when(pctW > 0, (el) => el.child(
            div().relative().h_full().w(`${pctW}%`).bg(fill)
              .child(div().absolute().top(0).left(0).right(0).h(1).bg(highlight)),
          )));
    };

    const card = (c) => {
      const logoPath = PRODUCT_LOGO[c.product] ?? AGENT_ICON("agent");
      const active = Boolean(c.active) && !c.error && !c.localOnly;
      const borderCol = active ? alpha(t.accent, "b5") : alpha(t.border, "72");
      const badgeCol = c.product === "antigravity" ? "#7ce0ff" : c.product === "codex" ? "#9cb4ff" : t.accent;
      const hasSections = Array.isArray(c.sections) && c.sections.length > 0;

      const retryLeft = c.retryAt && c.retryAt > now ? Math.max(1, Math.round((c.retryAt - now) / 60000)) : null;
      const staleTag = retryLeft ? (zh ? `限流 ${retryLeft}分` : `wait ${retryLeft}m`) : (zh ? "缓存" : "stale");
      const localTag = zh ? "本地" : "Local";
      const activeTag = zh ? "使用中" : "Active";
      const subText = localizeSubtitle(c, zh);
      const fallbackMsg = retryLeft
        ? (zh ? `接口限流保护中，约 ${retryLeft} 分钟后自动重试` : `Rate limited; retrying in ${retryLeft}m`)
        : (c.error ? localizeUsageMessage(c.error, lang) : (zh ? "暂无周期额度数据" : "No quota windows reported yet"));

      return v_flex().id(`uq-card-${c.id}`).w_full().flex_none().px(8).py(6).gap(5)
        .border(2).border_color(borderCol)
        .bg(active ? alpha(t.surface, "cc") : alpha(t.background, "88"))
        .child(h_flex().w_full().min_w(0).gap(7).items_center()
          .child(div().size(22).flex_none().border(1).border_color(alpha(badgeCol, "80")).bg(alpha(t.background, "d0"))
            .flex().items_center().justify_center()
            .child(image(logoPath).size(15)))
          .child(v_flex().flex_1().min_w(0).gap(1)
            .child(div().w_full().truncate().font_family(uiFont("Galmuri11", c.title, nf)).text_size(11).line_height(1.15).font_semibold().text_color(t.foreground).child(c.title))
            .child(div().w_full().truncate().font_family(uiFont("Galmuri9", subText, nf)).text_size(9).line_height(1.15).text_color(t.dim).child(subText)))
          .when(Boolean(c.localOnly), (el) => el.child(
            div().flex_none().px(5).h(15).flex().items_center()
              .border(1).border_color(alpha(t.border, "90")).bg(alpha(t.background, "80"))
              .font_family(uiFont("Galmuri9", localTag, nf)).text_size(8.5).line_height(1.15).text_color(t.muted)
              .child(localTag),
          ))
          .when(Boolean(c.stale), (el) => el.child(
            div().flex_none().px(5).h(15).flex().items_center()
              .border(1).border_color(alpha(t.working, "99")).bg(alpha(t.working, "1e"))
              .font_family(uiFont("Galmuri9", staleTag, nf)).text_size(8.5).line_height(1.15).text_color(t.working)
              .child(staleTag),
          ))
          .when(active, (el) => el.child(
            div().flex_none().px(6).h(16).flex().items_center()
              .border(1).border_color(alpha("#8bb8ff", "b0")).bg(alpha("#8bb8ff", "22"))
              .font_family(uiFont("Galmuri9", activeTag, nf)).text_size(8.5).line_height(1.15).font_semibold().text_color("#a9ccff")
              .child(activeTag),
          )))
        .when(hasSections, (el) => el.child(v_flex().w_full().gap(6).children(
          c.sections.map((sec, idx) => {
            const secTitle = localizeSecTitle(sec.title, zh);
            return v_flex().id(`uq-sec-${c.id}-${sec.key ?? idx}`).w_full().gap(4)
              .when(idx > 0, (sEl) => sEl.pt(4).border_t(1).border_color(alpha(t.border, "40")))
              .child(h_flex().w_full().h(14).gap(4).items_center()
                .child(div().flex_none().font_family(uiFont("Galmuri9", "▸", nf)).text_size(9).line_height(1.15).text_color(badgeCol).child("▸"))
                .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", secTitle, nf)).text_size(9.5).line_height(1.15).font_semibold().text_color(t.muted).child(secTitle)))
              .children((sec.meters ?? []).map(meterRow));
          }),
        )))
        .when(!hasSections && c.meters.length > 0, (el) => el.child(v_flex().w_full().gap(5).children(c.meters.map(meterRow))))
        .when(!hasSections && c.meters.length === 0 && Boolean(c.localOnly) && Boolean(c.stats), (el) => {
          const left5h = zh ? "近5小时" : "5-hour";
          const val5h = `${fmtTok(c.stats.tokens5h, zh)} tok · ${c.stats.reqs5h}${zh ? "次" : " req"}`;
          const left7d = zh ? "近7天" : "7-day";
          const val7d = `${fmtTok(c.stats.tokens7d, zh)} tok${c.stats.cost7d > 0 ? ` · $${c.stats.cost7d.toFixed(2)}` : ""}`;
          return el.child(v_flex().w_full().gap(3)
            .child(h_flex().w_full().h(14).items_center().justify_between().gap(4)
              .child(div().flex_none().font_family(uiFont("Galmuri9", left5h, nf)).text_size(9.5).line_height(1.2).text_color(t.muted).child(left5h))
              .child(div().min_w(0).truncate().text_right().font_family(uiFont("Galmuri9", val5h, nf)).text_size(9.5).line_height(1.2).text_color(t.foreground).child(val5h)))
            .child(h_flex().w_full().h(14).items_center().justify_between().gap(4)
              .child(div().flex_none().font_family(uiFont("Galmuri9", left7d, nf)).text_size(9.5).line_height(1.2).text_color(t.muted).child(left7d))
              .child(div().min_w(0).truncate().text_right().font_family(uiFont("Galmuri9", val7d, nf)).text_size(9.5).line_height(1.2).text_color(t.accent).child(val7d))));
        })
        .when(!hasSections && c.meters.length === 0 && !c.localOnly, (el) => el.child(
          div().w_full().py(2).font_family(uiFont("Galmuri9", fallbackMsg, nf)).text_size(9.5).line_height(1.25).text_color(t.dim)
            .child(fallbackMsg),
        ));
    };

    const modeTag = isRemaining ? (zh ? "剩余" : "Left") : (zh ? "已用" : "Used");
    const statusLine = this.loading
      ? (zh ? "正在同步官方额度…" : "Syncing official quotas…")
      : this.checkedAt
        ? `${modeTag} · ${zh ? "更新于 " : "Updated "}${formatAgo(this.checkedAt, now, lang)}`
        : (zh ? `${modeTag}额度` : `Quota (${modeTag})`);

    const header = h_flex().flex_none().w_full().h(22).px(7).gap(6).items_center()
      .border_b(1).border_color(alpha(t.border, "48")).bg(alpha(t.background, "42"))
      .child(this.loading
        ? div().flex_none().font_family(uiFont("Galmuri9", "◐", nf)).text_size(9.5).text_color(t.accent).frames(["◐", "◓", "◑", "◒"], 180)
        : div().flex_none().font_family(uiFont("Galmuri9", "✦", nf)).text_size(9.5).text_color(t.accent).child("✦"))
      .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", statusLine, nf)).text_size(9.5).line_height(1.2).text_color(t.muted)
        .child(statusLine))
      .child(div().id("uq-refresh").size(18).flex_none().flex().items_center().justify_center()
        .border(1).border_color(alpha(t.border, "65")).bg(alpha(t.background, "60"))
        .text_color(this.loading ? t.accent : t.dim)
        .cursor_pointer().hover((s) => s.border_color(t.accent).text_color(t.accent).bg(t.hover))
        .tooltip(zh ? "刷新官方额度（至少间隔 30 秒防限流）" : "Refresh official quotas (30s rate-limit guard)")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => this.manualRefresh(cx))
        .child(svg(ICON("refresh")).size(10).when(this.loading, (s) => s.spin(900))));

    const inner = v_flex().w_full().p(6).gap(6);
    if (!visibleCards.length) {
      const emptyTitle = this.loading
        ? (zh ? "正在读取本机与官方额度…" : "Reading official quotas…")
        : this.cards.length
          ? (zh ? "已勾选的 AI 暂无额度数据" : "No quota data for checked AIs")
          : (zh ? "暂未检测到可用额度账号" : "No quota accounts detected");
      const emptySub = zh ? "可在「乌萨奇设置 → 额度与历史区」自由勾选展示项" : "Pick AI providers in Usagi Settings → Quota & History";
      inner.child(v_flex().w_full().py(18).px(8).gap(6).items_center()
        .child(div().font_family(uiFont("Galmuri9", emptyTitle, nf)).text_size(10.5).line_height(1.25).text_color(t.muted).child(emptyTitle))
        .child(div().font_family(uiFont("Galmuri9", emptySub, nf)).text_size(9).line_height(1.25).text_color(t.dim).child(emptySub)));
    } else {
      inner.children(visibleCards.map(card));
    }
    const body = div().id("uq-list").flex_1().min_h(0).w_full().overflow_y_scrollbar().child(inner);

    return v_flex().id("usagi-quota").size_full().min_h(0).overflow_hidden()
      .child(header)
      .child(body);
  }
}
