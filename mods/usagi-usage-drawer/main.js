// Usagi Usage Drawer: right-edge floating overlay replicating farion1231/cc-switch's exact Usage Statistics
// layout (Header -> Unified Filter Row -> Overview Panel [4-col UsageHero + expandable token sub-row +
// smooth Area/Bar Trend Chart OR interactive 53-week Heatmap with in-place day hourly drawer] ->
// Detail Panel [Request Logs / Providers / Models with counts & pagination]), styled in 16-bit Usagi RPG
// aesthetics with lively native GPUI animations. Floats ABOVE workspace without squeezing left content.
import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, theme, appHome, home, readTextFile, shared, setShared, props, closeOverlay, checking, window } from "herdr";
import {
  RANGE_PRESETS,
  APP_FILTERS,
  METRICS,
  DETAIL_TABS,
  unpackDataset,
  filterRecords,
  computeSummary,
  hitRateAxisFloor,
  buildTrendSeries,
  buildDayHourlySeries,
  buildHeatmapGrid,
  buildProviderStats,
  buildScopeProviders,
  buildModelStats,
  formatCompactTokens,
  formatUsd,
  formatHitRate,
  formatLogTime,
} from "./analytics.js";

const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const AGENT_ICON = (n) => `mods/usagi-chrome/icons/agents/${n}.svg`;
const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;
const mix = (a, b, k) => {
  const ch = (c, i) => parseInt(String(c).slice(1 + i * 2, 3 + i * 2), 16) || 0;
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - k) + ch(b, i) * k).toString(16).padStart(2, "0")).join("")}`;
};
const P = (v) => `${Math.round(v * 100) / 100}%`;
const RECT = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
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
const PACKED_CACHE = () => platform() === "windows" ? `${home()}/AppData/Local/herdr-sessions/usagi-usage-packed-v1.json`
  : platform() === "macos" ? `${home()}/Library/Caches/herdr-sessions/usagi-usage-packed-v1.json`
    : `${home()}/.local/share/herdr-sessions/usagi-usage-packed-v1.json`;

const APP_META = {
  claude: { name: "Claude Code", short: "Claude", logo: AGENT_ICON("claude") },
  codex: { name: "Codex", short: "Codex", logo: AGENT_ICON("codex") },
  antigravity: { name: "Antigravity", short: "Agy", logo: AGENT_ICON("antigravity") },
  hermes: { name: "Hermes Agent", short: "Hermes", logo: AGENT_ICON("hermes") },
  opencode: { name: "OpenCode", short: "OpenCode", logo: AGENT_ICON("opencode") },
  pi: { name: "Pi", short: "Pi", logo: AGENT_ICON("pi") },
  gemini: { name: "Gemini CLI", short: "Gemini", logo: AGENT_ICON("gemini") },
  kimi: { name: "Kimi Code", short: "Kimi", logo: AGENT_ICON("kimi") },
  copilot: { name: "GitHub Copilot", short: "Copilot", logo: AGENT_ICON("copilot") },
};

const RANGE_LABELS = {
  en: { today: "Today", "1d": "24h", "7d": "7d", "14d": "14d", "30d": "30d", all: "All" },
  "zh-CN": { today: "今天", "1d": "24h", "7d": "7天", "14d": "14天", "30d": "30天", all: "全部" },
};

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_ZH = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];
const WEEKDAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAYS_ZH = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

const STR = {
  en: {
    title: "USAGE CHRONICLE",
    subtitle: "Multi-agent local usage & trend analytics",
    hermesCoverage: "Hermes: recorded local calls with token counts; costs unavailable",
    unknownCost: "Some calls have no recorded cost",
    syncNow: "Sync",
    syncing: "Syncing…",
    justNow: "Just synced",
    minsAgo: (m) => `${m}m ago`,
    area: "Area",
    bar: "Bar",
    allApps: "All",
    scopeAll: "Provider / Model",
    allProviders: "All providers",
    allModels: "All models",
    clearScope: "Reset",
    providerCheckHead: "Providers (check to include)",
    includeAll: "Include all",
    excludedPill: (n) => `${n} excluded`,
    excludedTag: "Excluded",
    excludeTip: "Uncheck to hide this provider and exclude it from all totals & charts",
    cost: "Total Cost",
    requests: "Requests",
    tokens: "Real Total Tokens",
    hitRate: "Cache Hit Rate",
    freshInput: "Fresh Input",
    output: "Output",
    cacheWrite: "Cache Write",
    cacheRead: "Cache Read",
    moreTip: "Expand / collapse token breakdown",
    hourly: "Hourly",
    daily: "Daily",
    trendTitle: (m, g) => `${m} Trend · ${g}`,
    heatmapTitle: "Activity Heatmap",
    heatmapSub: "53-week local usage distribution (Mon–Sun)",
    heatmapHint: "Click any day for 24h breakdown",
    less: "Less",
    more: "More",
    dayDetailHourly: "24h Breakdown",
    applyDay: "Filter logs",
    tabLogs: "Request Logs",
    tabProviders: "Providers",
    tabModels: "Models",
    colTime: "Time",
    colApp: "App",
    colProvider: "Provider",
    colModel: "Model",
    colIO: "In / Out",
    colHit: "Cache Hit",
    colCost: "Cost",
    colReqs: "Reqs",
    colTokens: "Tokens",
    colShare: "Share",
    colAvg: "Avg/Req",
    noData: "No matching local usage records for this filter.",
    loading: "Scanning local transcripts & SQLite caches…",
    pageInfo: (p, tp, tot) => `${tot.toLocaleString("en-US")} rows · Page ${p}/${tp}`,
    prev: "Prev",
    next: "Next",
  },
  "zh-CN": {
    title: "用量统计",
    subtitle: "本机多 Agent 使用记录与趋势分析",
    hermesCoverage: "Hermes：仅统计本机有 Token 记录的调用，费用未知",
    unknownCost: "部分调用没有费用记录",
    syncNow: "立即同步",
    syncing: "同步中…",
    justNow: "刚刚同步",
    minsAgo: (m) => `${m}分钟前`,
    area: "面积",
    bar: "柱形",
    allApps: "全部",
    scopeAll: "供应商 / 模型",
    allProviders: "全部供应商",
    allModels: "全部模型",
    clearScope: "重置",
    providerCheckHead: "供应商（勾选计入统计）",
    includeAll: "全选计入",
    excludedPill: (n) => `已排除 ${n} 家`,
    excludedTag: "不计入",
    excludeTip: "取消勾选即不看该供应商，且不计入总成本、请求数、Tokens 与图表",
    cost: "总成本",
    requests: "总请求数",
    tokens: "真实消耗 Tokens",
    hitRate: "缓存命中率",
    freshInput: "新增输入",
    output: "输出",
    cacheWrite: "缓存写入",
    cacheRead: "缓存命中",
    moreTip: "展开 / 收起 Token 构成明细",
    hourly: "按小时",
    daily: "按天",
    trendTitle: (m, g) => `${m}趋势 · ${g}`,
    heatmapTitle: "活跃热力图",
    heatmapSub: "近 53 周本机调用分布（周一至周日）",
    heatmapHint: "点击任意日期查看 24 小时明细",
    less: "少",
    more: "多",
    dayDetailHourly: "当日 24 小时走势",
    applyDay: "仅看此日",
    tabLogs: "请求日志",
    tabProviders: "供应商",
    tabModels: "模型",
    colTime: "时间",
    colApp: "应用",
    colProvider: "供应商",
    colModel: "模型",
    colIO: "输入 / 输出",
    colHit: "命中率",
    colCost: "费用",
    colReqs: "请求数",
    colTokens: "Tokens",
    colShare: "占比",
    colAvg: "均价/次",
    noData: "当前筛选条件下暂无本机使用记录。",
    loading: "正在扫描本机会话日志与数据库…",
    pageInfo: (p, tp, tot) => `共 ${tot.toLocaleString("en-US")} 条 · 第 ${p}/${tp} 页`,
    prev: "上一页",
    next: "下一页",
  },
};

async function findNode() {
  try { if ((await exec("node", ["-v"], { timeout: 3000 })).code === 0) return "node"; } catch {}
  try {
    const r = await exec("sh", ["-c", 'ls -d "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.volta/bin/node /opt/homebrew/bin/node /usr/local/bin/node 2>/dev/null | sort -V | tail -1'], { timeout: 4000 });
    if (r.code === 0 && r.stdout.trim()) return r.stdout.trim();
  } catch {}
  return "node";
}

function niceCeil(peak) {
  if (!(peak > 0)) return 1;
  const p10 = Math.pow(10, Math.floor(Math.log10(peak)));
  for (const k of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
    if (k * p10 >= peak) return k * p10;
  }
  return peak;
}

const USAGE_PREFS_KEY = "usagi.usage.prefs";

function readUsagePrefs() {
  const s = shared(USAGE_PREFS_KEY);
  return s && typeof s === "object" && !Array.isArray(s) ? s : {};
}

function writeUsagePrefs(patch) {
  if (checking()) return;
  const next = { ...readUsagePrefs(), ...patch };
  setShared(USAGE_PREFS_KEY, next);
}

function loadChoice(key, allowed, fallback) {
  const fromShared = readUsagePrefs()[key];
  if (allowed.includes(fromShared)) return fromShared;
  try {
    const v = localStorage.getItem(`usagi.usage.${key}`);
    return allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function saveChoice(key, value) {
  writeUsagePrefs({ [key]: value });
  try { localStorage.setItem(`usagi.usage.${key}`, value); } catch {}
}

function loadExcludedProviders() {
  const fromShared = readUsagePrefs().excludedProviders;
  if (Array.isArray(fromShared)) {
    return new Set(fromShared.filter((x) => typeof x === "string" && x));
  }
  try {
    const raw = localStorage.getItem("usagi.usage.excludedProviders");
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string" && x) : []);
  } catch {
    return new Set();
  }
}

function saveExcludedProviders(set) {
  const list = [...set].sort();
  writeUsagePrefs({ excludedProviders: list });
  try { localStorage.setItem("usagi.usage.excludedProviders", JSON.stringify(list)); } catch {}
}

export default class UsagiUsageDrawer extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.alive = true;
    this.overlayId = props()?.overlay ?? _props?.overlay ?? null;
    if (!checking() && this.overlayId) setShared("usagi.usageDrawer.overlay", this.overlayId);

    this.range = loadChoice("range", RANGE_PRESETS, "7d");
    this.metric = loadChoice("metric", METRICS, "tokens");
    this.tab = loadChoice("tab", DETAIL_TABS, "logs");
    this.chartMode = loadChoice("chartMode", ["area", "bar"], "area");
    this.app = "all";
    this.provider = null;
    this.model = null;
    this.excludedProviders = loadExcludedProviders();
    this.moreOpen = false;
    this.scopeOpen = false;
    this.selectedDay = null;
    this.dayFilterOnly = false;
    this.expandedLogId = null;
    this.page = 0;
    this.pageSize = 15;
    this.drawerW = 720;

    this.records = [];
    this.dataVer = 0;
    this.memo = { base: null, view: null, chart: null, day: null };
    this.syncedAt = null;
    this.loading = false;
    this.nodeBin = null;
    this.error = null;

    if (checking()) return;
    cx.timer.after(120, () => { if (this.alive) this.handle.focus(); });
    this.syncData(cx, true);
    cx.timer.every(60000, (cx) => { if (this.alive) cx.notify(); });
  }

  close() {
    this.alive = false;
    const id = this.overlayId ?? props()?.overlay;
    if (shared("usagi.usageDrawer.overlay") === id) {
      setShared("usagi.usageDrawer.overlay", null);
    }
  }

  dismiss() {
    const id = this.overlayId ?? props()?.overlay;
    if (shared("usagi.usageDrawer.overlay") === id) {
      setShared("usagi.usageDrawer.overlay", null);
    }
    if (id) closeOverlay(id);
  }

  toggleExcludedProvider(name, cx) {
    if (!name) return;
    if (this.excludedProviders.has(name)) {
      this.excludedProviders.delete(name);
    } else {
      this.excludedProviders.add(name);
      if (this.provider === name) {
        this.provider = null;
        this.model = null;
      }
    }
    saveExcludedProviders(this.excludedProviders);
    this.page = 0;
    cx.notify();
  }

  clearExcludedProviders(cx) {
    if (!this.excludedProviders.size) return;
    this.excludedProviders.clear();
    saveExcludedProviders(this.excludedProviders);
    this.page = 0;
    cx.notify();
  }

  syncData(cx, fastFirst = false) {
    if (this.loading) return;
    this.loading = true;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (fastFirst && !this.records.length) {
          const cachedText = await readTextFile(PACKED_CACHE()).catch(() => null);
          if (this.alive && cachedText && cachedText.trim().startsWith("{")) {
            const parsed = JSON.parse(cachedText);
            this.records = unpackDataset(parsed);
            this.dataVer++;
            this.syncedAt = parsed.syncedAt || Date.now();
            cx.notify();
          }
        }
        this.nodeBin ??= await findNode();
        const script = `${appHome()}/mods/usagi-usage-drawer/collect.mjs`;
        const fullRes = await exec(this.nodeBin, ["--no-warnings", script], { timeout: 45000 });
        if (this.alive && fullRes.code === 0 && fullRes.stdout.trim()) {
          const parsed = JSON.parse(fullRes.stdout);
          this.records = unpackDataset(parsed);
          this.dataVer++;
          this.syncedAt = parsed.syncedAt || Date.now();
        } else if (this.alive && fullRes.code !== 0 && !this.records.length) {
          const zh = shared("usagi.prefs")?.lang === "zh-CN";
          this.error = fullRes.stderr?.trim()?.slice(0, 120) || (zh ? "用量采集失败" : "Collector failed");
        }
      } catch (e) {
        if (this.alive && !this.records.length) this.error = String(e?.message ?? e).slice(0, 120);
      }
      this.loading = false;
      if (this.alive) cx.notify();
    });
  }

  renderTrendPlot(t, points, metric, lang, chartColor, height = 136, keyPrefix = "tr") {
    const isHit = metric === "hitRate";
    const vals = points.map((p) => {
      if (metric === "cost") return p.cost;
      if (metric === "requests") return p.requests;
      if (metric === "hitRate") return p.hitRate;
      return p.tokens;
    });
    const floor = isHit ? hitRateAxisFloor(vals) : 0;
    const rawPeak = isHit ? 1 : Math.max(0, ...vals.map((v) => v ?? 0));
    const ceil = isHit ? 1 : (rawPeak > 0 ? niceCeil(rawPeak) : 2);
    const span = Math.max(1e-9, ceil - floor);
    const mid = floor + span / 2;

    const fmtTick = (v) => {
      if (metric === "cost") return formatUsd(v, v < 1 ? 2 : 0);
      if (metric === "hitRate") return `${Math.round(v * 1000) / 10}%`;
      return formatCompactTokens(v, lang);
    };

    const yPct = (v) => {
      if (v == null) return null;
      const ratio = Math.max(0, Math.min(1, (v - floor) / span));
      return 96 - ratio * 88; // 8% top headroom, 4% bottom padding
    };

    const LAB = 48;
    const n = points.length;
    const coords = points.map((p, i) => ({
      x: n <= 1 ? 50 : ((i + 0.5) / n) * 100,
      y: yPct(vals[i]),
      v: vals[i],
      p,
    }));

    let peakIdx = -1;
    let peakVal = -1;
    vals.forEach((v, i) => {
      if (typeof v === "number" && v > peakVal) { peakVal = v; peakIdx = i; }
    });

    const plotArea = div().relative().flex_1().min_w(0).h(height);
    // Horizontal subtle gridlines (top, mid, baseline)
    plotArea
      .child(div().absolute().left(0).right(0).top("8%").h(1).bg(alpha(t.border, "36")))
      .child(div().absolute().left(0).right(0).top("52%").h(1).bg(alpha(t.border, "36")))
      .child(div().absolute().left(0).right(0).top("96%").h(1).bg(alpha(t.border, "72")));

    if (this.chartMode === "area" && globalThis.window?.paint_path) {
      // Split into contiguous defined segments so null hitRate buckets don't artificially drop to the axis floor.
      const segments = [];
      let cur = [];
      for (const c of coords) {
        if (c.y != null) cur.push(c);
        else if (cur.length) { segments.push(cur); cur = []; }
      }
      if (cur.length) segments.push(cur);

      for (const seg of segments) {
        if (seg.length >= 2) {
          const fillPath = PathBuilder.fill().move_to(P(seg[0].x), "96%").line_to(P(seg[0].x), P(seg[0].y));
          const strokePath = PathBuilder.stroke(2).move_to(P(seg[0].x), P(seg[0].y));
          for (let i = 0; i < seg.length - 1; i++) {
            const a = seg[i];
            const b = seg[i + 1];
            const cxMid = (a.x + b.x) / 2;
            fillPath.cubic_bezier_to(P(b.x), P(b.y), P(cxMid), P(a.y), P(cxMid), P(b.y));
            strokePath.cubic_bezier_to(P(b.x), P(b.y), P(cxMid), P(a.y), P(cxMid), P(b.y));
          }
          fillPath.line_to(P(seg.at(-1).x), "96%").close();
          plotArea
            .child(globalThis.window.paint_path(
              fillPath.build(),
              Background.linear_gradient(180, alpha(chartColor, "4a"), alpha(chartColor, "05")),
            ).absolute().top(0).left(0).size_full())
            .child(globalThis.window.paint_path(strokePath.build(), chartColor).absolute().top(0).left(0).size_full());
        } else if (seg.length === 1 && seg[0].v > 0) {
          const only = seg[0];
          plotArea
            .child(div().absolute().left(P(only.x)).top(P(only.y)).bottom("4%").w(2).ml(-1).bg(alpha(chartColor, "55")))
            .child(div().absolute().left(P(only.x)).top(P(only.y)).ml(-3).mt(-3).size(6).bg(chartColor).border(1).border_color("#fff9e0"));
        }
      }

      if (peakIdx >= 0 && peakVal > 0 && coords[peakIdx]?.y != null) {
        const pk = coords[peakIdx];
        plotArea.child(div().absolute().left(P(pk.x)).top(P(pk.y)).ml(-3).mt(-3).size(6)
          .bg(chartColor).border(1).border_color("#fff9e0"));
      }
    }

    // Interactive hover columns (or crisp pixel bars in bar mode)
    const barRow = h_flex().absolute().top(0).left(0).right(0).bottom(0).items_end().gap(this.chartMode === "bar" ? (n > 20 ? 2 : 5) : 0);
    const barBaseH = Math.round(height * 0.88);
    points.forEach((pt, idx) => {
      const v = vals[idx];
      const ratio = v == null ? 0 : Math.max(0, Math.min(1, (v - floor) / span));
      const barH = v != null && v > 0 ? Math.max(3, Math.round(ratio * barBaseH)) : 0;
      const tip = [
        pt.tooltipLabel,
        `${metric === "cost" ? "★ " : ""}${STR[lang].cost}: ${formatUsd(pt.cost, 4)}`,
        `${metric === "requests" ? "★ " : ""}${STR[lang].requests}: ${pt.requests.toLocaleString("en-US")}`,
        `${metric === "tokens" ? "★ " : ""}${STR[lang].tokens}: ${formatCompactTokens(pt.tokens, lang)}`,
        `${metric === "hitRate" ? "★ " : ""}${STR[lang].hitRate}: ${formatHitRate(pt.hitRate)}`,
      ].join("\n");

      if (this.chartMode === "bar") {
        barRow.child(v_flex().id(`${keyPrefix}-b-${idx}`).flex_1().min_w(0).h_full().pb(Math.round(height * 0.04)).justify_end()
          .hover((s) => s.bg(alpha(chartColor, "14")))
          .tooltip(tip)
          .when(barH > 0, (el) => el.child(
            div().relative().w_full().h(barH).bg(alpha(chartColor, idx === peakIdx ? "ee" : "b8"))
              .child(div().absolute().top(0).left(0).right(0).h(1).bg(mix(chartColor, "#ffffff", 0.35))),
          ))
          .when(barH === 0, (el) => el.child(div().w_full().h(1).bg(alpha(t.border, "44")))));
      } else {
        barRow.child(div().id(`${keyPrefix}-a-${idx}`).flex_1().min_w(0).h_full()
          .hover((s) => s.bg(alpha(chartColor, "18")).border_x(1).border_color(alpha(chartColor, "55")))
          .tooltip(tip));
      }
    });
    plotArea.child(barRow);

    // X-axis tick row aligned cleanly to the exact column center of every bar/point.
    const tickEvery = Math.max(1, Math.ceil(n / 6));
    const xTicks = h_flex().w_full().pl(LAB).pt(4).items_center()
      .children(points.map((pt, idx) => div().flex_1().min_w(0).flex().justify_center()
        .font_family(uiFont("Galmuri9", pt.label)).text_size(9).line_height(1.15).text_color(t.dim).whitespace_nowrap()
        .child((idx % tickEvery === 0 || idx === n - 1) ? pt.label : "")));

    const yCol = div().relative().w(LAB).h(height).flex_none().pr(6)
      .child(div().absolute().right(6).top("2%").font_family(uiFont("Galmuri9", fmtTick(ceil))).text_size(9).line_height(1.15).text_color(t.dim).child(fmtTick(ceil)))
      .child(div().absolute().right(6).top("46%").font_family(uiFont("Galmuri9", fmtTick(mid))).text_size(9).line_height(1.15).text_color(t.dim).child(fmtTick(mid)))
      .child(div().absolute().right(6).top("88%").font_family(uiFont("Galmuri9", fmtTick(floor))).text_size(9).line_height(1.15).text_color(t.dim).child(fmtTick(floor)));

    return v_flex().w_full()
      .child(h_flex().w_full().items_start().child(yCol).child(plotArea))
      .child(xTicks);
  }

  renderHeatmap(t, grid, scopedRecords, metric, lang, s, chartColor, exclKey = "") {
    const months = lang === "zh-CN" ? MONTHS_ZH : MONTHS_EN;
    const weekdays = lang === "zh-CN" ? WEEKDAYS_ZH : WEEKDAYS_EN;
    const LAB = 28;
    const availW = Math.max(420, this.drawerW - 76 - LAB);
    const pitch = Math.max(8, Math.min(13, Math.floor(availW / 53)));
    const gap = 2;
    const cell = Math.max(6, pitch - gap);
    const levelColors = [
      alpha(t.background, "aa"),
      alpha(chartColor, "34"),
      alpha(chartColor, "62"),
      alpha(chartColor, "9e"),
      chartColor,
    ];

    const monthRow = div().relative().h(15).ml(LAB);
    grid.monthLabels.forEach((mo, w) => {
      if (mo != null) {
        const mLabel = months[mo];
        monthRow.child(div().absolute().left(w * pitch).top(0).font_family(uiFont("Galmuri9", mLabel)).text_size(8.5).line_height(1.15).text_color(t.dim).child(mLabel));
      }
    });

    const dayLabels = div().relative().w(LAB).h(pitch * 7).flex_none();
    for (const dIdx of [0, 2, 4, 6]) {
      const dLabel = weekdays[dIdx];
      dayLabels.child(div().absolute().left(0).top(dIdx * pitch).font_family(uiFont("Galmuri9", dLabel)).text_size(8.5).line_height(1.15).text_color(t.dim).child(dLabel));
    }

    const cellsRow = h_flex().gap(0).children(grid.weeks.map((col, w) =>
      v_flex().w(pitch).flex_none().gap(0).children(col.map((c) => {
        if (c.future) return div().w(pitch).h(pitch).flex_none();
        const selected = this.selectedDay === c.key;
        const tip = [
          c.key,
          `${s.tokens}: ${formatCompactTokens(c.tokens, lang)}`,
          `${s.requests}: ${c.requests.toLocaleString("en-US")}`,
          `${s.cost}: ${formatUsd(c.cost, 4)}`,
          c.hitRate != null ? `${s.hitRate}: ${formatHitRate(c.hitRate)}` : null,
          s.heatmapHint,
        ].filter(Boolean).join("\n");
        return div().id(`hm-${w}-${c.key}`).w(pitch).h(pitch).flex_none().flex().items_center().justify_center()
          .child(div().size(cell).bg(levelColors[Math.max(0, Math.min(4, c.level))])
            .border(selected ? 1.5 : 1).border_color(selected ? "#ffffff" : c.level === 0 ? alpha(t.border, "30") : alpha(chartColor, "40"))
            .cursor_pointer().hover((el) => el.border_color(t.accent))
            .tooltip(tip)
            .on_click((_e, cx) => {
              this.selectedDay = this.selectedDay === c.key ? null : c.key;
              if (!this.selectedDay) this.dayFilterOnly = false;
              cx.notify();
            }));
      }))));

    const summaryStr = `${grid.startKey} – ${grid.endKey} · ${formatCompactTokens(grid.totals.tokens, lang)} · ${grid.totals.requests.toLocaleString("en-US")} ${s.colReqs} · ${formatUsd(grid.totals.cost, 2)}`;
    const legend = h_flex().w_full().pt(4).gap(5).items_center()
      .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", summaryStr)).text_size(9).line_height(1.2).text_color(t.dim)
        .child(summaryStr))
      .child(div().font_family(uiFont("Galmuri9", s.less)).text_size(8.5).line_height(1.2).text_color(t.dim).child(s.less))
      .children([0, 1, 2, 3, 4].map((lv) => div().size(9).bg(levelColors[lv]).border(1).border_color(alpha(t.border, "40"))))
      .child(div().font_family(uiFont("Galmuri9", s.more)).text_size(8.5).line_height(1.2).text_color(t.dim).child(s.more));

    const out = v_flex().w_full().px(12).pt(12).pb(10).gap(6)
      .child(h_flex().w_full().items_center().justify_between().gap(8)
        .child(h_flex().gap(8).items_center()
          .child(div().font_family(uiFont("Galmuri11", s.heatmapTitle)).text_size(12).line_height(1.2).font_semibold().text_color(t.foreground).child(s.heatmapTitle))
          .child(div().font_family(uiFont("Galmuri9", s.heatmapSub)).text_size(9.5).line_height(1.2).text_color(t.dim).child(s.heatmapSub)))
        .child(div().font_family(uiFont("Galmuri9", s.heatmapHint)).text_size(9).line_height(1.2).text_color(t.accent).child(s.heatmapHint)))
      .child(v_flex().w_full().gap(0).child(monthRow).child(h_flex().items_start().child(dayLabels).child(cellsRow)))
      .child(legend);

    // In-place collapsible Day Detail Drawer (exact cc-switch UsageHeatmap feature!)
    if (this.selectedDay) {
      const dayKeySig = `${this.dataVer}|${this.app}|${this.provider ?? ""}|${this.model ?? ""}|${exclKey}|${this.selectedDay}`;
      if (this.memo.day?.key !== dayKeySig) {
        const dayRecs = filterRecords(scopedRecords, { range: "all", dayKey: this.selectedDay });
        this.memo.day = {
          key: dayKeySig,
          daySum: computeSummary(dayRecs),
          dayHours: buildDayHourlySeries(dayRecs, this.selectedDay),
        };
      }
      const { daySum, dayHours } = this.memo.day;
      const pill = (k, v) => h_flex().px(7).h(20).gap(5).items_center().border(1).border_color(alpha(t.border, "55")).bg(alpha(t.background, "88"))
        .child(div().font_family(uiFont("Galmuri9", k)).text_size(9).line_height(1.2).text_color(t.dim).child(k))
        .child(div().font_family(uiFont("Galmuri9", v)).text_size(9.5).line_height(1.2).font_semibold().text_color(t.foreground).child(v));
      const dayHeading = `${this.selectedDay} · ${s.dayDetailHourly}`;

      out.child(v_flex().id("hm-day-drawer").w_full().mt(4).pt(10).gap(8).border_t(1).border_color(alpha(t.accent, "66"))
        .child(h_flex().w_full().gap(6).items_center().flex_wrap()
          .child(div().font_family(uiFont("Galmuri11", dayHeading)).text_size(12).line_height(1.2).font_semibold().text_color(t.accent).child(dayHeading))
          .child(pill(s.cost, formatUsd(daySum.totalCost, 2)))
          .child(pill(s.requests, String(daySum.totalRequests)))
          .child(pill(s.tokens, formatCompactTokens(daySum.realTotalTokens, lang)))
          .child(pill(s.hitRate, formatHitRate(daySum.cacheHitRate)))
          .child(div().flex_1())
          .child(div().id("hm-day-apply").h(20).px(7).flex().items_center().cursor_pointer()
            .border(1).border_color(this.dayFilterOnly ? t.accent : alpha(t.border, "70"))
            .bg(this.dayFilterOnly ? alpha(t.accent, "28") : alpha(t.background, "70"))
            .font_family(uiFont("Galmuri9", s.applyDay)).text_size(9).line_height(1.2).text_color(this.dayFilterOnly ? t.accent : t.muted)
            .hover((el) => el.border_color(t.accent).text_color(t.accent))
            .on_click((_e, cx) => { this.dayFilterOnly = !this.dayFilterOnly; this.page = 0; cx.notify(); })
            .child(s.applyDay))
          .child(div().id("hm-day-close").size(20).flex().items_center().justify_center().cursor_pointer()
            .border(1).border_color(alpha(t.border, "70")).bg(alpha(t.background, "70")).text_color(t.dim)
            .hover((el) => el.border_color(t.accent).text_color(t.accent))
            .on_click((_e, cx) => { this.selectedDay = null; this.dayFilterOnly = false; cx.notify(); })
            .child(svg(ICON("close")).size(9))))
        .child(this.renderTrendPlot(t, dayHours, metric, lang, chartColor, 96, "hmh")));
    }

    return out;
  }

  render() {
    const t = theme();
    const prefs = shared("usagi.prefs") ?? {};
    const lang = prefs.lang === "zh-CN" ? "zh-CN" : "en";
    const s = STR[lang];
    const rLabels = RANGE_LABELS[lang];
    const leadId = prefs.protagonist || "chiikawa";
    const nowMin = Math.floor(Date.now() / 60000);
    const nowSec = nowMin * 60 + 59;
    const stop = (_e, cx) => cx.stop_propagation();

    // Memoize base pool + scope pickers (keyed by data version, range, app, provider, exclusions, minute) so hover/scroll/pagination is O(1).
    const exclKey = [...this.excludedProviders].sort().join("\u0001");
    const baseKey = `${this.dataVer}|${this.range}|${this.app}|${this.provider ?? ""}|${exclKey}|${nowMin}`;
    if (this.memo.base?.key !== baseKey) {
      const basePool = filterRecords(this.records, { range: this.range, app: this.app }, nowSec);
      const providerPool = buildScopeProviders(basePool);
      const includedPool = this.excludedProviders.size
        ? basePool.filter((r) => !this.excludedProviders.has(r.provider))
        : basePool;
      const modelPool = buildModelStats(this.provider ? includedPool.filter((r) => r.provider === this.provider) : includedPool);
      this.memo.base = { key: baseKey, basePool, includedPool, providerPool, modelPool };
    }
    const { includedPool, providerPool, modelPool } = this.memo.base;

    // Separate rangeScoped (never restricted by dayFilterOnly -> keeps 53-week Heatmap intact!) vs filtered (Hero + Detail tables).
    const activeDayKey = this.range === "all" && this.dayFilterOnly && this.selectedDay ? this.selectedDay : null;
    const viewKey = `${this.dataVer}|${this.range}|${this.app}|${this.provider ?? ""}|${this.model ?? ""}|${activeDayKey ?? ""}|${exclKey}|${nowMin}`;
    if (this.memo.view?.key !== viewKey) {
      const rangeScoped = filterRecords(this.records, {
        range: this.range,
        app: this.app,
        provider: this.provider,
        model: this.model,
        excludedProviders: this.excludedProviders,
      }, nowSec);
      const filtered = activeDayKey ? filterRecords(rangeScoped, { range: "all", dayKey: activeDayKey }, nowSec) : rangeScoped;
      const summary = computeSummary(filtered);
      const provStats = buildProviderStats(filtered);
      const allProvBase = filterRecords(this.records, {
        range: this.range,
        app: this.app,
        provider: this.provider,
        model: this.model,
        dayKey: activeDayKey,
      }, nowSec);
      const allProvStats = buildProviderStats(allProvBase).sort((a, b) => {
        const ae = this.excludedProviders.has(a.provider) ? 1 : 0;
        const be = this.excludedProviders.has(b.provider) ? 1 : 0;
        if (ae !== be) return ae - be;
        return b.requestCount - a.requestCount || (b.totalCost ?? -1) - (a.totalCost ?? -1);
      });
      const modelStats = buildModelStats(filtered);
      this.memo.view = { key: viewKey, rangeScoped, filtered, summary, provStats, allProvStats, modelStats };
    }
    const { rangeScoped, filtered, summary, provStats, allProvStats, modelStats } = this.memo.view;
    const hideChart = this.range === "today";
    const activeExcludedCount = providerPool.filter((p) => this.excludedProviders.has(p.provider)).length;

    const metricColors = {
      cost: "#ffd866",
      requests: "#8bb8ff",
      tokens: "#7fe0b8",
      hitRate: "#c8b4ff",
    };
    const chartColor = metricColors[this.metric] ?? t.accent;
    const metricTitleMap = { cost: s.cost, requests: s.requests, tokens: s.tokens, hitRate: s.hitRate };

    // Synced label
    const syncText = this.loading
      ? s.syncing
      : this.syncedAt
        ? (Math.floor((Date.now() - this.syncedAt) / 60000) < 1 ? s.justNow : s.minsAgo(Math.floor((Date.now() - this.syncedAt) / 60000)))
        : s.syncNow;

    // 1. HEADER (Usagi protagonist portrait animates while actively syncing; stays calm at idle to save GPU/CPU)
    const header = h_flex().flex_none().w_full().h(46).px(14).gap(10).items_center()
      .border_b(1).border_color(alpha(t.border, "65"))
      .child(div().id("ud-mascot").relative().size(34).flex_none().border(2).border_color(t.accent).bg(alpha(t.background, "c8"))
        .flex().items_center().justify_center()
        .when(this.loading, (el) => el.loop("top", { from: -2, to: 1, period: 280 }))
        .child(image(`mods/usagi-party/faces/${leadId}.png`).size(28)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(6).items_center()
          .child(svg(ICON("usage-chart")).size(13).text_color(t.accent))
          .child(div().font_family(uiFont("Galmuri14", s.title)).text_size(14).line_height(1.15).font_semibold().text_color(t.accent).child(s.title))
          .child(this.loading
            ? div().id("ud-spark").font_family(uiFont("Galmuri9", "◐")).text_size(10).text_color(chartColor).frames(["◐", "◓", "◑", "◒"], 160)
            : div().id("ud-spark").font_family(uiFont("Galmuri9", "✦")).text_size(10).text_color(chartColor).child("✦")))
        .child(div().truncate().text_size(11).text_color(t.dim).child(this.app === "hermes" ? s.hermesCoverage : s.subtitle)))
      .child(h_flex().flex_none().border(1).border_color(alpha(t.border, "85")).bg(alpha(t.background, "70"))
        .child(h_flex().id("ud-sync").h(26).px(9).gap(5).items_center().cursor_pointer()
          .text_size(11).text_color(this.loading ? t.accent : t.foreground)
          .hover((el) => el.bg(t.hover).text_color(t.accent))
          .on_click((_e, cx) => this.syncData(cx, false))
          .child(svg(ICON("refresh")).size(11).when(this.loading, (el) => el.spin(900)))
          .child(syncText))
        .when(!hideChart && this.range !== "all", (el) => el
          .child(div().w(1).h(16).bg(alpha(t.border, "60")))
          .child(div().id("ud-mode-area").h(26).px(8).flex().items_center().cursor_pointer()
            .bg(this.chartMode === "area" ? alpha(t.accent, "24") : "#00000000")
            .text_size(11).text_color(this.chartMode === "area" ? t.accent : t.dim)
            .hover((el) => el.text_color(t.foreground))
            .on_click((_e, cx) => { this.chartMode = "area"; saveChoice("chartMode", "area"); cx.notify(); })
            .child(s.area))
          .child(div().id("ud-mode-bar").h(26).px(8).flex().items_center().cursor_pointer()
            .bg(this.chartMode === "bar" ? alpha(t.accent, "24") : "#00000000")
            .text_size(11).text_color(this.chartMode === "bar" ? t.accent : t.dim)
            .hover((el) => el.text_color(t.foreground))
            .on_click((_e, cx) => { this.chartMode = "bar"; saveChoice("chartMode", "bar"); cx.notify(); })
            .child(s.bar))))
      .child(div().id("ud-close").size(26).flex_none().flex().items_center().justify_center().cursor_pointer()
        .border(1).border_color(alpha(t.border, "85")).bg(alpha(t.background, "75")).text_color(t.dim)
        .hover((el) => el.border_color(t.accent).text_color(t.accent).bg(t.hover))
        .tooltip("Esc")
        .on_click(() => this.dismiss())
        .child(svg(ICON("close")).size(11)));

    // 2. UNIFIED FILTER ROW (Time Presets | App Icon Strip | Provider / Model Scope)
    const scopeLabel = this.provider || this.model
      ? `${this.provider ?? s.allProviders} / ${this.model ?? s.allModels}`
      : s.scopeAll;

    const filterRow = h_flex().flex_none().w_full().px(14).py(8).gap(8).items_center().flex_wrap()
      .border_b(1).border_color(alpha(t.border, "40"))
      // Time range preset segmented group
      .child(h_flex().gap(2).p(2).border(1).border_color(alpha(t.border, "75")).bg(alpha(t.background, "75"))
        .children(RANGE_PRESETS.map((preset) => {
          const on = this.range === preset;
          const label = rLabels[preset];
          return div().id(`ud-r-${preset}`).h(22).px(7).flex().items_center().cursor_pointer()
            .border(1).border_color(on ? t.accent : "#00000000")
            .bg(on ? alpha(t.accent, "24") : "#00000000")
            .font_family(uiFont("Galmuri9", label)).text_size(10).line_height(1.2).text_color(on ? t.accent : t.muted)
            .hover((el) => el.bg(on ? alpha(t.accent, "2e") : t.hover).text_color(t.foreground))
            .on_click((_e, cx) => {
              this.range = preset;
              saveChoice("range", preset);
              this.selectedDay = null;
              this.dayFilterOnly = false;
              this.page = 0;
              cx.notify();
            })
            .child(label);
        })))
      .child(div().w(1).h(16).bg(alpha(t.border, "65")))
      // App icon-only filter strip (exact cc-switch design!)
      .child(h_flex().gap(2).p(2).border(1).border_color(alpha(t.border, "75")).bg(alpha(t.background, "75"))
        .children(APP_FILTERS.map((appId) => {
          const on = this.app === appId;
          const meta = APP_META[appId];
          return div().id(`ud-app-${appId}`).h(22).when(appId === "all", (el) => el.px(8)).when(appId !== "all", (el) => el.w(24))
            .flex().items_center().justify_center().cursor_pointer()
            .border(1).border_color(on ? t.accent : "#00000000")
            .bg(on ? alpha(t.accent, "24") : "#00000000")
            .font_family(uiFont("Galmuri9", s.allApps)).text_size(10).line_height(1.2).text_color(on ? t.accent : t.muted)
            .hover((el) => el.bg(on ? alpha(t.accent, "2e") : t.hover))
            .tooltip(appId === "all" ? s.allApps : meta.name)
            .on_click((_e, cx) => {
              if (this.app !== appId) {
                this.app = appId;
                this.provider = null;
                this.model = null;
                this.page = 0;
                cx.notify();
              }
            })
            .child(appId === "all" ? s.allApps : image(meta.logo).size(13));
        })))
      // Provider / Model scope trigger + excluded provider restore chip
      .child(h_flex().id("ud-scope-btn").h(28).px(9).gap(6).items_center().cursor_pointer().max_w(230)
        .border(1).border_color((this.scopeOpen || this.provider || this.model || this.excludedProviders.size > 0) ? t.accent : alpha(t.border, "75"))
        .bg((this.provider || this.model || this.excludedProviders.size > 0) ? alpha(t.accent, "1c") : alpha(t.background, "75"))
        .text_size(11).text_color((this.provider || this.model) ? t.foreground : t.muted)
        .hover((el) => el.border_color(t.accent).text_color(t.foreground))
        .on_click((_e, cx) => { this.scopeOpen = !this.scopeOpen; cx.notify(); })
        .child(div().min_w(0).truncate().child(scopeLabel))
        .child(svg(ICON(this.scopeOpen ? "chevron-up" : "chevron-down")).size(9).flex_none().text_color(t.dim)))
      .when(this.excludedProviders.size > 0, (el) => el.child(
        h_flex().id("ud-excl-chip").h(28).px(8).gap(5).items_center().cursor_pointer()
          .border(1).border_color("#ffb347").bg("#2b1908dd")
          .text_size(10.5).text_color("#ffe066")
          .hover((sEl) => sEl.border_color("#ffe066").bg("#45270ce6"))
          .tooltip(`${s.includeAll}: ${[...this.excludedProviders].join(", ")}`)
          .on_click((_e, cx) => this.clearExcludedProviders(cx))
          .child(s.excludedPill(activeExcludedCount || this.excludedProviders.size))
          .child(div().text_color("#ffb347").child("×")),
      ));

    // Optional inline Provider / Model cascade picker panel (checkboxes exclude providers from totals & charts!)
    const scopeDrawer = this.scopeOpen ? h_flex().flex_none().mx(14).mt(6).p(8).gap(10)
      .border(1).border_color(alpha(t.accent, "80")).bg(alpha(t.surface, "ee"))
      .child(v_flex().flex_1().min_w(0).gap(3).max_h(170).overflow_y_scrollbar()
        .child(h_flex().justify_between().items_center().gap(6)
          .child(div().font_family(uiFont("Galmuri9", s.providerCheckHead)).text_size(9.5).line_height(1.2).text_color(t.accent).child(s.providerCheckHead))
          .when(this.excludedProviders.size > 0, (el) => el.child(
            div().id("ud-p-incl-all").cursor_pointer()
              .font_family(uiFont("Galmuri9", s.includeAll)).text_size(9).line_height(1.2).text_color(t.working)
              .hover((sEl) => sEl.text_color(t.accent))
              .on_click((_e, cx) => this.clearExcludedProviders(cx))
              .child(s.includeAll),
          )))
        .child(h_flex().id("ud-p-all").h(22).px(6).items_center().justify_between().cursor_pointer()
          .bg(!this.provider ? alpha(t.accent, "22") : "#00000000").hover((e) => e.bg(t.hover))
          .on_click((_e, cx) => { this.provider = null; this.model = null; this.page = 0; cx.notify(); })
          .child(div().text_size(11).text_color(!this.provider ? t.accent : t.foreground).child(s.allProviders))
          .child(div().font_family(uiFont("Galmuri9", "0")).text_size(9).line_height(1.2).text_color(t.dim).child(String(includedPool.length))))
        .children(providerPool.slice(0, 24).map((p) => {
          const isExcluded = this.excludedProviders.has(p.provider);
          const isFocused = this.provider === p.provider && !isExcluded;
          return h_flex().id(`ud-p-${p.provider}`).h(23).px(5).gap(6).items_center()
            .bg(isFocused ? alpha(t.accent, "22") : "#00000000")
            .when(isExcluded, (el) => el.opacity(0.55))
            .hover((e) => e.bg(t.hover))
            .child(div().id(`ud-p-chk-${p.provider}`).size(14).flex_none().flex().items_center().justify_center().cursor_pointer()
              .border(1).border_color(isExcluded ? alpha(t.border, "80") : t.accent)
              .bg(isExcluded ? alpha(t.background, "95") : t.accent)
              .text_size(9.5).font_semibold().text_color(t.accent_foreground)
              .tooltip(s.excludeTip)
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => { cx.stop_propagation(); this.toggleExcludedProvider(p.provider, cx); })
              .child(isExcluded ? "" : "✓"))
            .child(div().flex_1().min_w(0).truncate().cursor_pointer().text_size(11)
              .text_color(isExcluded ? t.dim : isFocused ? t.accent : t.foreground)
              .on_click((_e, cx) => {
                if (isExcluded) {
                  this.excludedProviders.delete(p.provider);
                  saveExcludedProviders(this.excludedProviders);
                }
                this.provider = p.provider;
                this.model = null;
                this.page = 0;
                cx.notify();
              })
              .child(p.provider))
            .when(isExcluded, (el) => el.child(div().flex_none().px(4).h(14).flex().items_center()
              .border(1).border_color(alpha("#ffb347", "80")).bg("#2b1908aa")
              .font_family(uiFont("Galmuri9", s.excludedTag)).text_size(8.5).line_height(1.1).text_color("#ffe066").child(s.excludedTag)))
            .child(div().flex_none().font_family(uiFont("Galmuri9", "0")).text_size(9).line_height(1.2).text_color(t.dim).child(String(p.requestCount)));
        })))
      .child(div().w(1).bg(alpha(t.border, "55")))
      .child(v_flex().flex_1().min_w(0).gap(3).max_h(170).overflow_y_scrollbar()
        .child(h_flex().justify_between().items_center()
          .child(div().font_family(uiFont("Galmuri9", s.colModel)).text_size(9.5).line_height(1.2).text_color(t.accent).child(s.colModel))
          .when(Boolean(this.provider || this.model), (el) => el.child(div().id("ud-scope-clear").cursor_pointer()
            .font_family(uiFont("Galmuri9", s.clearScope)).text_size(9).line_height(1.2).text_color(t.working)
            .on_click((_e, cx) => { this.provider = null; this.model = null; this.scopeOpen = false; this.page = 0; cx.notify(); })
            .child(s.clearScope))))
        .child(h_flex().id("ud-m-all").h(22).px(6).items_center().justify_between().cursor_pointer()
          .bg(!this.model ? alpha(t.accent, "22") : "#00000000").hover((e) => e.bg(t.hover))
          .on_click((_e, cx) => { this.model = null; this.scopeOpen = false; this.page = 0; cx.notify(); })
          .child(div().text_size(11).text_color(!this.model ? t.accent : t.foreground).child(s.allModels)))
        .children(modelPool.slice(0, 20).map((m) => h_flex().id(`ud-m-${m.model}`).h(22).px(6).gap(6).items_center().cursor_pointer()
          .bg(this.model === m.model ? alpha(t.accent, "22") : "#00000000").hover((e) => e.bg(t.hover))
          .on_click((_e, cx) => { this.model = m.model; this.scopeOpen = false; this.page = 0; cx.notify(); })
          .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(this.model === m.model ? t.accent : t.foreground).child(m.model))
          .child(div().font_family(uiFont("Galmuri9", "0")).text_size(9).line_height(1.2).text_color(t.dim).child(String(m.requestCount)))))) : null;

    // 3. OVERVIEW PANEL (UsageHero 4-col interactive strip + expandable sub-row + Trend Chart OR Heatmap)
    const emptyVal = summary.totalRequests === 0 ? "—" : null;
    const heroCell = (key, label, value, exactTip) => {
      const on = this.metric === key;
      const col = metricColors[key] ?? t.accent;
      return v_flex().id(`ud-hero-${key}`).flex_1().min_w(0).px(12).pt(10).pb(12).gap(3).cursor_pointer()
        .border_b(2).border_color(on ? col : alpha(t.border, "35"))
        .bg(on ? alpha(col, "14") : "#00000000")
        .hover((el) => el.bg(alpha(col, on ? "1c" : "0e")))
        .when(Boolean(exactTip), (el) => el.tooltip(exactTip))
        .on_click((_e, cx) => { this.metric = key; saveChoice("metric", key); cx.notify(); })
        .child(div().truncate().text_size(11).text_color(on ? t.foreground : t.dim).child(label))
        .child(div().truncate().font_family(uiFont("Galmuri14", value)).text_size(18).line_height(1.15).font_semibold().text_color(on ? col : t.foreground).child(value));
    };

    const subCell = (label, value, exactTip) => v_flex().flex_1().min_w(0).px(12).py(8).gap(2)
      .when(Boolean(exactTip), (el) => el.tooltip(exactTip))
      .child(div().truncate().text_size(10.5).text_color(t.dim).child(label))
      .child(div().truncate().font_family(uiFont("Galmuri11", value)).text_size(13).line_height(1.2).text_color(t.muted).child(value));

    const heroSection = v_flex().w_full().border_b(1).border_color(alpha(t.border, "55"))
      .child(h_flex().w_full()
        .child(heroCell("cost", s.cost, emptyVal ?? formatUsd(summary.totalCost, 2),
          emptyVal ? null : summary.totalCost === null ? s.unknownCost : formatUsd(summary.totalCost, 6)))
        .child(heroCell("requests", s.requests, emptyVal ?? summary.totalRequests.toLocaleString("en-US"), null))
        .child(heroCell("tokens", s.tokens, emptyVal ?? formatCompactTokens(summary.realTotalTokens, lang), emptyVal ? null : summary.realTotalTokens.toLocaleString("en-US")))
        .child(heroCell("hitRate", s.hitRate, emptyVal ?? formatHitRate(summary.cacheHitRate), null)))
      .when(this.moreOpen, (el) => el.child(
        h_flex().w_full().border_t(1).border_color(alpha(t.border, "40")).bg(alpha(t.background, "50"))
          .child(subCell(s.freshInput, emptyVal ?? formatCompactTokens(summary.freshInput, lang), emptyVal ? null : summary.freshInput.toLocaleString("en-US")))
          .child(subCell(s.output, emptyVal ?? formatCompactTokens(summary.output, lang), emptyVal ? null : summary.output.toLocaleString("en-US")))
          .child(subCell(s.cacheWrite, emptyVal ?? formatCompactTokens(summary.cacheWrite, lang), emptyVal ? null : summary.cacheWrite.toLocaleString("en-US")))
          .child(subCell(s.cacheRead, emptyVal ?? formatCompactTokens(summary.cacheRead, lang), emptyVal ? null : summary.cacheRead.toLocaleString("en-US"))),
      ));

    // Centered expand chevron cleanly bridging heroSection and chartSection (or sitting cleanly below heroSection in Today view).
    const moreBtn = () => div().id("ud-hero-more").size(20).flex().items_center().justify_center().cursor_pointer()
      .border(1).border_color(this.moreOpen ? t.accent : alpha(t.border, "90"))
      .bg(t.popover).text_color(this.moreOpen ? t.accent : t.muted)
      .hover((el) => el.border_color(t.accent).text_color(t.accent))
      .tooltip(s.moreTip)
      .on_click((_e, cx) => { this.moreOpen = !this.moreOpen; cx.notify(); })
      .child(svg(ICON(this.moreOpen ? "chevron-up" : "chevron-down")).size(9));
    const heroDividerToggle = h_flex().w_full().h(10).justify_center().items_center().mt(-6).child(moreBtn());

    let chartSection = null;
    if (!hideChart) {
      if (this.range === "all") {
        const hmKey = `hm|${this.dataVer}|${this.app}|${this.provider ?? ""}|${this.model ?? ""}|${exclKey}|${this.metric}|${nowMin}`;
        if (this.memo.chart?.key !== hmKey) {
          this.memo.chart = { key: hmKey, grid: buildHeatmapGrid(rangeScoped, this.metric, nowSec) };
        }
        chartSection = this.renderHeatmap(t, this.memo.chart.grid, rangeScoped, this.metric, lang, s, chartColor, exclKey);
      } else {
        const trKey = `tr|${viewKey}`;
        if (this.memo.chart?.key !== trKey) {
          this.memo.chart = { key: trKey, series: buildTrendSeries(filtered, this.range, nowSec) };
        }
        const series = this.memo.chart.series;
        const trHeading = s.trendTitle(metricTitleMap[this.metric], series.isHourly ? s.hourly : s.daily);
        const modeBadge = this.chartMode === "area" ? `◆ ${s.area}` : `▮ ${s.bar}`;
        chartSection = v_flex().w_full().px(12).pt(14).pb(10).gap(6)
          .child(h_flex().w_full().items_center().justify_between()
            .child(div().font_family(uiFont("Galmuri11", trHeading)).text_size(12).line_height(1.2).font_semibold().text_color(t.foreground)
              .child(trHeading))
            .child(div().font_family(uiFont("Galmuri9", modeBadge)).text_size(9.5).line_height(1.2).text_color(chartColor)
              .child(modeBadge)))
          .child(this.renderTrendPlot(t, series.points, this.metric, lang, chartColor, 132, "main"));
      }
    }

    const overviewPanel = v_flex().w_full().border(2).border_color(alpha(t.border, "80")).bg(alpha(t.surface, "b8"))
      .child(heroSection)
      .when(hideChart, (el) => el.child(h_flex().w_full().h(24).justify_center().items_center().bg(alpha(t.background, "35")).child(moreBtn())))
      .when(!hideChart, (el) => el.child(heroDividerToggle).child(chartSection));

    // 4. DETAIL PANEL (Request Logs / Providers / Models with count badges!)
    const tabCounts = {
      logs: filtered.length,
      providers: provStats.length < allProvStats.length ? `${provStats.length}/${allProvStats.length}` : provStats.length,
      models: modelStats.length,
    };
    const tabLabels = { logs: s.tabLogs, providers: s.tabProviders, models: s.tabModels };

    const tabBar = h_flex().w_full().h(36).px(10).gap(4).items_center()
      .border_b(1).border_color(alpha(t.border, "55")).bg(alpha(t.background, "55"))
      .children(DETAIL_TABS.map((tid) => {
        const on = this.tab === tid;
        return h_flex().id(`ud-tab-${tid}`).h(28).px(10).gap(6).items_center().cursor_pointer()
          .border_b(2).border_color(on ? t.accent : "#00000000")
          .bg(on ? alpha(t.accent, "18") : "#00000000")
          .text_size(12).text_color(on ? t.accent : t.muted)
          .when(on, (el) => el.font_semibold())
          .hover((el) => el.text_color(t.foreground))
          .on_click((_e, cx) => { this.tab = tid; saveChoice("tab", tid); this.page = 0; cx.notify(); })
          .child(tabLabels[tid])
          .child(div().px(5).h(16).flex().items_center().bg(alpha(t.background, "95")).border(1).border_color(alpha(t.border, "55"))
            .font_family(uiFont("Galmuri9", "0")).text_size(9.5).line_height(1.2).text_color(on ? t.accent : t.dim)
            .child(String(tabCounts[tid])));
      }));

    const tableBody = v_flex().w_full();
    const headCell = (text, w, right = false) => div().when(w != null, (e) => e.w(w).flex_none()).when(w == null, (e) => e.flex_1().min_w(0))
      .when(right, (e) => e.text_right()).font_family(uiFont("Galmuri9", text)).text_size(9.5).line_height(1.2).text_color(t.dim).truncate().child(text);

    if (this.tab === "logs") {
      const totalPages = Math.max(1, Math.ceil(filtered.length / this.pageSize));
      const page = Math.min(this.page, totalPages - 1);
      const slice = filtered.slice(page * this.pageSize, (page + 1) * this.pageSize);
      tableBody.child(h_flex().w_full().h(26).px(10).gap(8).items_center().border_b(1).border_color(alpha(t.border, "48")).bg(alpha(t.background, "42"))
        .child(headCell(s.colTime, 76))
        .child(headCell(s.colApp, 64))
        .child(headCell(s.colProvider, 92))
        .child(headCell(s.colModel, null))
        .child(headCell(s.colIO, 94, true))
        .child(headCell(s.colHit, 52, true))
        .child(headCell(s.colCost, 58, true)));

      if (!slice.length) {
        tableBody.child(div().py(18).px(12).text_size(12).text_color(t.dim).child(this.loading ? s.loading : s.noData));
      } else {
        for (const r of slice) {
          const appMeta = APP_META[r.app] ?? { short: r.app, logo: AGENT_ICON("agent") };
          const cacheable = r.freshInput + r.cacheWrite + r.cacheRead;
          const hr = cacheable > 0 ? r.cacheRead / cacheable : null;
          const open = this.expandedLogId === r.id;
          tableBody.child(h_flex().id(`ud-log-${r.id}`).w_full().h(28).px(10).gap(8).items_center().cursor_pointer()
            .border_b(1).border_color(alpha(t.border, "28"))
            .bg(open ? alpha(t.accent, "16") : "#00000000")
            .hover((el) => el.bg(t.hover))
            .on_click((_e, cx) => { this.expandedLogId = open ? null : r.id; cx.notify(); })
            .child(div().w(76).flex_none().font_family(uiFont("Galmuri9", "0")).text_size(9.5).line_height(1.2).text_color(t.dim).child(formatLogTime(r.ts, nowSec)))
            .child(h_flex().w(64).flex_none().gap(4).items_center()
              .child(image(appMeta.logo).size(12).flex_none())
              .child(div().truncate().text_size(11).text_color(t.muted).child(appMeta.short)))
            .child(div().w(92).flex_none().truncate().text_size(11).text_color(t.muted).child(r.provider))
            .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.foreground).child(r.model))
            .child(div().w(94).flex_none().text_right().font_family(uiFont("Galmuri9", formatCompactTokens(r.freshInput, lang))).text_size(9.5).line_height(1.2).text_color(t.muted)
              .child(`${formatCompactTokens(r.freshInput, lang)}/${formatCompactTokens(r.output, lang)}`))
            .child(div().w(52).flex_none().text_right().font_family(uiFont("Galmuri9", "0")).text_size(9.5).line_height(1.2).text_color(hr != null && hr >= 0.7 ? "#7fe0b8" : t.dim).child(formatHitRate(hr)))
            .child(div().w(58).flex_none().text_right().font_family(uiFont("Galmuri9", "0")).text_size(9.5).line_height(1.2).text_color(t.accent).child(formatUsd(r.cost, 2))));

          if (open) {
            tableBody.child(h_flex().w_full().px(12).py(6).gap(12).flex_wrap().bg(alpha(t.background, "88")).border_b(1).border_color(alpha(t.accent, "50"))
              .font_family(uiFont("Galmuri9", s.freshInput)).text_size(9.5).line_height(1.25).text_color(t.muted)
              .child(`${s.freshInput}: ${r.freshInput.toLocaleString("en-US")}`)
              .child(`${s.output}: ${r.output.toLocaleString("en-US")}`)
              .child(`${s.cacheWrite}: ${r.cacheWrite.toLocaleString("en-US")}`)
              .child(`${s.cacheRead}: ${r.cacheRead.toLocaleString("en-US")}`)
              .child(`${s.colCost}: ${formatUsd(r.cost, 6)}`)
              .when(r.durationMs > 0, (e) => e.child(`${(r.durationMs / 1000).toFixed(1)}s`))
              .when(Boolean(r.sid), (e) => e.child(`sid:${r.sid}`)));
          }
        }
        const pgInfoStr = s.pageInfo(page + 1, totalPages, filtered.length);
        tableBody.child(h_flex().w_full().h(32).px(10).gap(8).items_center().justify_between().bg(alpha(t.background, "45"))
          .child(div().font_family(uiFont("Galmuri9", pgInfoStr)).text_size(9.5).line_height(1.2).text_color(t.dim).child(pgInfoStr))
          .child(h_flex().gap(6).items_center()
            .child(div().id("ud-pg-prev").h(20).px(8).flex().items_center().cursor_pointer()
              .border(1).border_color(alpha(t.border, "70")).bg(alpha(t.background, "80"))
              .font_family(uiFont("Galmuri9", s.prev)).text_size(9.5).line_height(1.2).text_color(page > 0 ? t.foreground : t.dim)
              .on_click((_e, cx) => { if (page > 0) { this.page = page - 1; cx.notify(); } })
              .child(s.prev))
            .child(div().id("ud-pg-next").h(20).px(8).flex().items_center().cursor_pointer()
              .border(1).border_color(alpha(t.border, "70")).bg(alpha(t.background, "80"))
              .font_family(uiFont("Galmuri9", s.next)).text_size(9.5).line_height(1.2).text_color(page + 1 < totalPages ? t.foreground : t.dim)
              .on_click((_e, cx) => { if (page + 1 < totalPages) { this.page = page + 1; cx.notify(); } })
              .child(s.next))));
      }
    } else if (this.tab === "providers") {
      const totalReqs = Math.max(1, summary.totalRequests);
      tableBody.child(h_flex().w_full().h(26).px(10).gap(8).items_center().border_b(1).border_color(alpha(t.border, "48")).bg(alpha(t.background, "42"))
        .child(headCell(s.providerCheckHead, null))
        .child(headCell(`${s.colReqs} ↓`, 64, true))
        .child(headCell(s.colCost, 66, true))
        .child(headCell(s.colTokens, 76, true))
        .child(headCell(s.colHit, 56, true))
        .child(headCell(s.colShare, 76, true)));
      if (!allProvStats.length) {
        tableBody.child(div().py(18).px(12).text_size(12).text_color(t.dim).child(s.noData));
      } else {
        for (const p of allProvStats.slice(0, 30)) {
          const appMeta = APP_META[p.app] ?? { short: p.app, logo: AGENT_ICON("agent") };
          const isExcluded = this.excludedProviders.has(p.provider);
          const pct = isExcluded ? 0 : Math.round((p.requestCount / totalReqs) * 100);
          tableBody.child(h_flex().id(`ud-ps-${p.app}-${p.provider}`).w_full().h(30).px(10).gap(8).items_center().cursor_pointer()
            .border_b(1).border_color(alpha(t.border, "28"))
            .when(isExcluded, (el) => el.opacity(0.5))
            .hover((el) => el.bg(t.hover))
            .tooltip(s.excludeTip)
            .on_click((_e, cx) => this.toggleExcludedProvider(p.provider, cx))
            .child(h_flex().flex_1().min_w(0).gap(6).items_center()
              .child(div().size(14).flex_none().flex().items_center().justify_center()
                .border(1).border_color(isExcluded ? alpha(t.border, "80") : t.accent)
                .bg(isExcluded ? alpha(t.background, "95") : t.accent)
                .text_size(9.5).font_semibold().text_color(t.accent_foreground)
                .child(isExcluded ? "" : "✓"))
              .child(image(appMeta.logo).size(13).flex_none())
              .child(div().min_w(0).truncate().text_size(11.5).text_color(isExcluded ? t.dim : t.foreground).child(p.provider))
              .when(isExcluded, (el) => el.child(div().flex_none().px(4).h(14).flex().items_center()
                .border(1).border_color(alpha("#ffb347", "80")).bg("#2b1908aa")
                .font_family(uiFont("Galmuri9", s.excludedTag)).text_size(8.5).line_height(1.1).text_color("#ffe066").child(s.excludedTag))))
            .child(div().w(64).flex_none().text_right().font_family(uiFont("Galmuri9", "0")).text_size(10).line_height(1.2).text_color(isExcluded ? t.dim : t.foreground).child(p.requestCount.toLocaleString("en-US")))
            .child(div().w(66).flex_none().text_right().font_family(uiFont("Galmuri9", "0")).text_size(10).line_height(1.2).text_color(isExcluded ? t.dim : t.accent).child(formatUsd(p.totalCost, 2)))
            .child(div().w(76).flex_none().text_right().font_family(uiFont("Galmuri9", formatCompactTokens(p.totalTokens, lang))).text_size(10).line_height(1.2).text_color(t.muted).child(formatCompactTokens(p.totalTokens, lang)))
            .child(div().w(56).flex_none().text_right().font_family(uiFont("Galmuri9", "0")).text_size(10).line_height(1.2).text_color(!isExcluded && p.cacheHitRate >= 0.7 ? "#7fe0b8" : t.dim).child(formatHitRate(p.cacheHitRate)))
            .child(isExcluded
              ? div().w(76).flex_none().text_right().font_family(uiFont("Galmuri9", "—")).text_size(9.5).line_height(1.2).text_color(t.dim).child("—")
              : h_flex().w(76).flex_none().gap(4).items_center()
                .child(div().flex_1().h(5).bg(alpha(t.background, "c0")).border(1).border_color(alpha(t.border, "40"))
                  .child(div().h_full().w(`${Math.max(2, pct)}%`).bg(t.accent)))
                .child(div().w(26).flex_none().text_right().font_family(uiFont("Galmuri9", "0")).text_size(9).line_height(1.2).text_color(t.dim).child(`${pct}%`))));
        }
      }
    } else {
      tableBody.child(h_flex().w_full().h(26).px(10).gap(8).items_center().border_b(1).border_color(alpha(t.border, "48")).bg(alpha(t.background, "42"))
        .child(headCell(s.colModel, null))
        .child(headCell(`${s.colReqs} ↓`, 64, true))
        .child(headCell(s.colCost, 66, true))
        .child(headCell(s.colTokens, 76, true))
        .child(headCell(s.colHit, 56, true))
        .child(headCell(s.colAvg, 68, true)));
      if (!modelStats.length) {
        tableBody.child(div().py(18).px(12).text_size(12).text_color(t.dim).child(s.noData));
      } else {
        for (const m of modelStats.slice(0, 30)) {
          const appMeta = APP_META[m.app] ?? { logo: AGENT_ICON("agent") };
          tableBody.child(h_flex().id(`ud-ms-${m.model}`).w_full().h(29).px(10).gap(8).items_center()
            .border_b(1).border_color(alpha(t.border, "28")).hover((el) => el.bg(t.hover))
            .child(h_flex().flex_1().min_w(0).gap(6).items_center()
              .child(image(appMeta.logo).size(13).flex_none())
              .child(div().min_w(0).truncate().text_size(11.5).text_color(t.foreground).child(m.model)))
            .child(div().w(64).flex_none().text_right().font_family(uiFont("Galmuri9", "0")).text_size(10).line_height(1.2).text_color(t.foreground).child(m.requestCount.toLocaleString("en-US")))
            .child(div().w(66).flex_none().text_right().font_family(uiFont("Galmuri9", "0")).text_size(10).line_height(1.2).text_color(t.accent).child(formatUsd(m.totalCost, 2)))
            .child(div().w(76).flex_none().text_right().font_family(uiFont("Galmuri9", formatCompactTokens(m.totalTokens, lang))).text_size(10).line_height(1.2).text_color(t.muted).child(formatCompactTokens(m.totalTokens, lang)))
            .child(div().w(56).flex_none().text_right().font_family(uiFont("Galmuri9", "0")).text_size(10).line_height(1.2).text_color(m.cacheHitRate >= 0.7 ? "#7fe0b8" : t.dim).child(formatHitRate(m.cacheHitRate)))
            .child(div().w(68).flex_none().text_right().font_family(uiFont("Galmuri9", "0")).text_size(9.5).line_height(1.2).text_color(t.dim).child(formatUsd(m.avgCost, 4))));
        }
      }
    }

    const detailPanel = v_flex().w_full().border(2).border_color(alpha(t.border, "80")).bg(alpha(t.surface, "b8"))
      .child(tabBar)
      .child(tableBody);

    const edge = mix(t.foreground, "#ffffff", 0.45);
    const root = v_flex().id("usagi-usage-drawer").track_focus(this.handle)
      .size_full().min_h(0).relative().overflow_hidden()
      .bg(t.popover).border(2).border_color(edge)
      .font_family(NORMAL_FONT()).text_color(t.foreground).text_size(12)
      .on_size_change((sz, cx) => { if (Math.abs((this.drawerW ?? 0) - sz.width) > 4) { this.drawerW = sz.width; cx.notify(); } })
      .on_mouse_down("left", stop)
      .on_key_down((e, cx) => {
        if (e.key === "escape" || (e.modifiers?.platform && String(e.key ?? "").toLowerCase() === "w")) {
          cx.stop_propagation();
          this.dismiss();
        }
      });

    if (globalThis.window?.paint_path) {
      root.child(globalThis.window.paint_path(
        RECT(),
        Background.linear_gradient(180, mix(t.popover, t.accent, 0.08), mix(t.popover, "#000000", 0.34)),
      ).absolute().top(0).left(0).size_full());
    }

    const scrollBody = div().id("ud-scroll").flex_1().min_h(0).w_full().overflow_y_scrollbar()
      .child(v_flex().w_full().px(14).py(12).gap(14)
        .when(Boolean(this.error), (el) => el.child(div().p(8).border(1).border_color(t.blocked).text_color(t.blocked).child(this.error)))
        .child(overviewPanel)
        .child(detailPanel));

    return root
      .child(div().absolute().top(2).left(2).right(2).bottom(2).border(1).border_color(alpha(edge, "38")))
      .child(div().absolute().top(3).left(3).size(3).bg(t.accent))
      .child(div().absolute().top(3).right(3).size(3).bg(t.accent))
      .child(div().absolute().bottom(3).left(3).size(3).bg(t.accent))
      .child(div().absolute().bottom(3).right(3).size(3).bg(t.accent))
      .child(header)
      .child(filterRow)
      .when(Boolean(scopeDrawer), (el) => el.child(scopeDrawer))
      .child(scrollBody);
  }
}
