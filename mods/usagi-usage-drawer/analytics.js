// Pure cc-switch usage analytics engine for Usagi Usage Drawer.
// Implements cc-switch's exact range presets, KPI math, hitRateAxisFloor, 53-week Monday-first heatmap
// with quartile thresholds, day drilldown, provider/model ranking, and pagination.
// Tested by `node analytics.test.mjs`.

export const RANGE_PRESETS = Object.freeze(["today", "1d", "7d", "14d", "30d", "all"]);
export const APP_FILTERS = Object.freeze(["all", "claude", "codex", "antigravity", "hermes", "opencode", "pi", "gemini", "kimi", "copilot"]);
export const METRICS = Object.freeze(["cost", "requests", "tokens", "hitRate"]);
export const DETAIL_TABS = Object.freeze(["logs", "providers", "models"]);
export const HEATMAP_WEEKS = 53;
const DAY_SEC = 86400;
const HOUR_SEC = 3600;

const pad2 = (n) => String(n).padStart(2, "0");

export function localDayKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function startOfLocalDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Monday = 0 ... Sunday = 6 (exact cc-switch UsageHeatmap weekdayIndex). */
export function weekdayIndex(date) {
  return (date.getDay() + 6) % 7;
}

export function resolveRangeBounds(preset, nowSec = Math.floor(Date.now() / 1000)) {
  const now = new Date(nowSec * 1000);
  const dayStart = Math.floor(startOfLocalDay(now).getTime() / 1000);
  if (preset === "today") return { startSec: dayStart, endSec: nowSec, isHourly: true };
  if (preset === "1d") return { startSec: nowSec - DAY_SEC, endSec: nowSec, isHourly: true };
  if (preset === "7d") return { startSec: dayStart - 6 * DAY_SEC, endSec: nowSec, isHourly: false };
  if (preset === "14d") return { startSec: dayStart - 13 * DAY_SEC, endSec: nowSec, isHourly: false };
  if (preset === "30d") return { startSec: dayStart - 29 * DAY_SEC, endSec: nowSec, isHourly: false };
  return { startSec: 0, endSec: nowSec, isHourly: false };
}

/** Unpack compact dataset records into uniform objects once on load. */
export function unpackDataset(raw) {
  if (!raw || !Array.isArray(raw.records)) return [];
  const apps = raw.apps ?? [];
  const providers = raw.providers ?? [];
  const models = raw.models ?? [];
  return raw.records.map((r, idx) => ({
    id: `${r[0]}:${idx}`,
    ts: Number(r[0]) || 0,
    app: apps[r[1]] ?? "unknown",
    provider: providers[r[2]] ?? "unknown",
    model: models[r[3]] ?? "unknown",
    freshInput: Number(r[4]) || 0,
    output: Number(r[5]) || 0,
    cacheWrite: Number(r[6]) || 0,
    cacheRead: Number(r[7]) || 0,
    cost: r[8] === null ? null : Number(r[8]) || 0,
    durationMs: Number(r[9]) || 0,
    sid: String(r[10] ?? ""),
  }));
}

export function filterRecords(records, { range = "7d", app = "all", provider = null, model = null, dayKey = null, excludedProviders = null } = {}, nowSec = Math.floor(Date.now() / 1000)) {
  const bounds = resolveRangeBounds(range, nowSec);
  const excluded = excludedProviders instanceof Set
    ? (excludedProviders.size > 0 ? excludedProviders : null)
    : Array.isArray(excludedProviders) && excludedProviders.length > 0
      ? new Set(excludedProviders)
      : null;
  return (records ?? []).filter((r) => {
    if (dayKey) {
      if (localDayKey(new Date(r.ts * 1000)) !== dayKey) return false;
    } else if (range !== "all") {
      if (r.ts < bounds.startSec || r.ts > bounds.endSec) return false;
    }
    if (app && app !== "all" && r.app !== app) return false;
    if (excluded && excluded.has(r.provider)) return false;
    if (provider && r.provider !== provider) return false;
    if (model && r.model !== model) return false;
    return true;
  });
}

// A total with missing prices is unknown, not a complete sum of the priced calls.
const addCost = (sum, cost) => sum === null || cost === null ? null : sum + cost;

/** Exact cc-switch UsageHero KPI calculation for records with known prices. */
export function computeSummary(records) {
  let totalRequests = 0;
  let totalCost = 0;
  let freshInput = 0;
  let output = 0;
  let cacheWrite = 0;
  let cacheRead = 0;
  for (const r of records ?? []) {
    totalRequests++;
    totalCost = addCost(totalCost, r.cost);
    freshInput += r.freshInput;
    output += r.output;
    cacheWrite += r.cacheWrite;
    cacheRead += r.cacheRead;
  }
  const realTotalTokens = freshInput + output + cacheWrite + cacheRead;
  const cacheable = freshInput + cacheWrite + cacheRead;
  const cacheHitRate = cacheable > 0 ? cacheRead / cacheable : null;
  return { totalRequests, totalCost, freshInput, output, cacheWrite, cacheRead, realTotalTokens, cacheHitRate };
}

/** Exact cc-switch UsageTrendChart hitRateAxisFloor (5% snapped floor >= 0.5, else 0). */
export function hitRateAxisFloor(rates) {
  const known = (rates ?? []).filter((r) => typeof r === "number" && Number.isFinite(r));
  if (!known.length) return 0;
  const min = Math.min(...known);
  const padded = min - Math.max((1 - min) / 2, 0.02);
  const floor = Math.floor(padded * 20 + 1e-9) / 20;
  return floor < 0.5 ? 0 : Math.min(0.95, floor);
}

function makeBucket(key, label, tooltipLabel) {
  return { key, label, tooltipLabel, requests: 0, cost: 0, freshInput: 0, output: 0, cacheWrite: 0, cacheRead: 0, tokens: 0, hitRate: null };
}

function finalizeBucket(b) {
  b.tokens = b.freshInput + b.output + b.cacheWrite + b.cacheRead;
  const cacheable = b.freshInput + b.cacheWrite + b.cacheRead;
  b.hitRate = cacheable > 0 ? b.cacheRead / cacheable : null;
  return b;
}

export function buildTrendSeries(records, preset, nowSec = Math.floor(Date.now() / 1000)) {
  const { startSec, endSec, isHourly } = resolveRangeBounds(preset, nowSec);
  const buckets = new Map();
  const order = [];

  if (isHourly) {
    const startH = Math.floor(startSec / HOUR_SEC);
    const endH = Math.floor(endSec / HOUR_SEC);
    const spansDays = new Date(startSec * 1000).toDateString() !== new Date(endSec * 1000).toDateString();
    for (let h = startH; h <= endH; h++) {
      const d = new Date(h * HOUR_SEC * 1000);
      const key = `h:${h}`;
      const label = spansDays && d.getHours() === 0
        ? `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`
        : `${pad2(d.getHours())}:00`;
      const tip = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:00`;
      const b = makeBucket(key, label, tip);
      buckets.set(key, b);
      order.push(b);
    }
    for (const r of records ?? []) {
      const h = Math.floor(r.ts / HOUR_SEC);
      const b = buckets.get(`h:${h}`);
      if (!b) continue;
      b.requests++;
      b.cost = addCost(b.cost, r.cost);
      b.freshInput += r.freshInput;
      b.output += r.output;
      b.cacheWrite += r.cacheWrite;
      b.cacheRead += r.cacheRead;
    }
  } else {
    const days = preset === "7d" ? 7 : preset === "14d" ? 14 : 30;
    const today = startOfLocalDay(new Date(nowSec * 1000));
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = localDayKey(d);
      const label = `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
      const b = makeBucket(key, label, key);
      buckets.set(key, b);
      order.push(b);
    }
    for (const r of records ?? []) {
      const key = localDayKey(new Date(r.ts * 1000));
      const b = buckets.get(key);
      if (!b) continue;
      b.requests++;
      b.cost = addCost(b.cost, r.cost);
      b.freshInput += r.freshInput;
      b.output += r.output;
      b.cacheWrite += r.cacheWrite;
      b.cacheRead += r.cacheRead;
    }
  }

  return { isHourly, points: order.map(finalizeBucket) };
}

export function buildDayHourlySeries(records, dayKey) {
  const [y, m, d] = String(dayKey).split("-").map(Number);
  const buckets = [];
  for (let h = 0; h < 24; h++) {
    buckets.push(makeBucket(`dh:${h}`, `${pad2(h)}:00`, `${dayKey} ${pad2(h)}:00`));
  }
  for (const r of records ?? []) {
    const dt = new Date(r.ts * 1000);
    if (dt.getFullYear() !== y || dt.getMonth() + 1 !== m || dt.getDate() !== d) continue;
    const b = buckets[dt.getHours()];
    if (!b) continue;
    b.requests++;
    b.cost = addCost(b.cost, r.cost);
    b.freshInput += r.freshInput;
    b.output += r.output;
    b.cacheWrite += r.cacheWrite;
    b.cacheRead += r.cacheRead;
  }
  return buckets.map(finalizeBucket);
}

/** Exact cc-switch UsageHeatmap quartile thresholds `[Q25, Q50, Q75]`. */
export function buildHeatmapThresholds(values) {
  const sorted = (values ?? []).filter((v) => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return [Infinity, Infinity, Infinity];
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))];
  return [at(0.25), at(0.5), at(0.75)];
}

export function heatmapLevel(value, thresholds) {
  if (value == null || !Number.isFinite(value)) return 0;
  if (value <= thresholds[0]) return 1;
  if (value <= thresholds[1]) return 2;
  if (value <= thresholds[2]) return 3;
  return 4;
}

/** Build 53-week Monday-first heatmap grid matching cc-switch/UsageHeatmap.tsx. */
export function buildHeatmapGrid(records, metric = "tokens", nowSec = Math.floor(Date.now() / 1000)) {
  const today = startOfLocalDay(new Date(nowSec * 1000));
  const thisMonday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - weekdayIndex(today));
  const gridStart = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - (HEATMAP_WEEKS - 1) * 7);

  const byDay = new Map();
  for (const r of records ?? []) {
    const k = localDayKey(new Date(r.ts * 1000));
    let b = byDay.get(k);
    if (!b) { b = makeBucket(k, k, k); byDay.set(k, b); }
    b.requests++;
    b.cost = addCost(b.cost, r.cost);
    b.freshInput += r.freshInput;
    b.output += r.output;
    b.cacheWrite += r.cacheWrite;
    b.cacheRead += r.cacheRead;
  }
  for (const b of byDay.values()) finalizeBucket(b);

  const weeks = [];
  const monthLabels = [];
  const allMetricVals = [];
  let spanTokens = 0;
  let spanRequests = 0;
  let spanCost = 0;
  let lastMonth = -1;

  for (let w = 0; w < HEATMAP_WEEKS; w++) {
    const col = [];
    let monthMark = null;
    for (let d = 0; d < 7; d++) {
      const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + w * 7 + d);
      const future = dt.getTime() > today.getTime();
      const key = localDayKey(dt);
      const stat = future ? null : byDay.get(key) ?? null;
      const val = !stat ? null : metric === "hitRate" ? stat.hitRate : (stat[metric] > 0 ? stat[metric] : null);
      if (val != null) allMetricVals.push(val);
      if (stat) {
        spanTokens += stat.tokens;
        spanRequests += stat.requests;
        spanCost = addCost(spanCost, stat.cost);
      }
      if (d === 0 && (dt.getDate() <= 7 || w === 0)) {
        const mo = dt.getMonth();
        if (mo !== lastMonth) { monthMark = mo; lastMonth = mo; }
      }
      col.push({
        key,
        dateMs: dt.getTime(),
        future,
        value: val,
        tokens: stat?.tokens ?? 0,
        requests: stat?.requests ?? 0,
        cost: stat ? stat.cost : 0,
        hitRate: stat?.hitRate ?? null,
      });
    }
    weeks.push(col);
    monthLabels.push(monthMark);
  }

  const thresholds = buildHeatmapThresholds(allMetricVals);
  for (const col of weeks) {
    for (const cell of col) {
      cell.level = cell.future ? -1 : heatmapLevel(cell.value, thresholds);
    }
  }

  return {
    startKey: localDayKey(gridStart),
    endKey: localDayKey(today),
    weeks,
    monthLabels,
    thresholds,
    totals: { tokens: spanTokens, requests: spanRequests, cost: spanCost },
    byDay,
  };
}

function buildGroupedStats(records, keyFn, metaFn) {
  const map = new Map();
  for (const r of records ?? []) {
    const key = keyFn(r);
    let g = map.get(key);
    if (!g) {
      g = { ...metaFn(r), requestCount: 0, totalCost: 0, freshInput: 0, output: 0, cacheWrite: 0, cacheRead: 0, durSum: 0, durCount: 0 };
      map.set(key, g);
    }
    g.requestCount++;
    g.totalCost = addCost(g.totalCost, r.cost);
    g.freshInput += r.freshInput;
    g.output += r.output;
    g.cacheWrite += r.cacheWrite;
    g.cacheRead += r.cacheRead;
    if (r.durationMs > 0) { g.durSum += r.durationMs; g.durCount++; }
  }
  return [...map.values()]
    .map((g) => {
      const totalTokens = g.freshInput + g.output + g.cacheWrite + g.cacheRead;
      const cacheable = g.freshInput + g.cacheWrite + g.cacheRead;
      return {
        ...g,
        totalTokens,
        avgCost: g.totalCost === null ? null : g.totalCost / g.requestCount,
        cacheHitRate: cacheable > 0 ? g.cacheRead / cacheable : null,
        avgDurationMs: g.durCount > 0 ? Math.round(g.durSum / g.durCount) : null,
      };
    })
    .sort((a, b) => b.requestCount - a.requestCount || b.totalTokens - a.totalTokens);
}

export const buildProviderStats = (records) =>
  buildGroupedStats(records, (r) => `${r.app}::${r.provider}`, (r) => ({ app: r.app, provider: r.provider }));

/** Cross-app provider aggregation for the scope picker (guarantees unique provider IDs & total counts). */
export const buildScopeProviders = (records) =>
  buildGroupedStats(records, (r) => r.provider, (r) => ({ provider: r.provider }));

export const buildModelStats = (records) =>
  buildGroupedStats(records, (r) => r.model, (r) => ({ model: r.model, app: r.app }));

export function formatCompactTokens(n, lang = "en") {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (lang === "zh-CN") {
    if (abs >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
    if (abs >= 1e4) return `${(n / 1e4).toFixed(abs >= 1e6 ? 0 : 1)}万`;
    return Math.round(n).toLocaleString("en-US");
  }
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(abs >= 1e8 ? 1 : 2)}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(Math.round(n));
}

export function formatUsd(n, digits = 2) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  if (n > 0 && n < 0.01 && digits === 2) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(digits)}`;
}

export function formatHitRate(rate) {
  if (typeof rate !== "number" || !Number.isFinite(rate)) return "—";
  const pct = Math.max(0, Math.min(100, rate * 100));
  if (pct >= 100) return "100%";
  return `${(Math.floor(pct * 10) / 10).toFixed(1)}%`;
}

export function formatLogTime(tsSec, nowSec = Math.floor(Date.now() / 1000)) {
  const d = new Date(tsSec * 1000);
  const now = new Date(nowSec * 1000);
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return sameDay ? `${hm}:${pad2(d.getSeconds())}` : `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hm}`;
}
