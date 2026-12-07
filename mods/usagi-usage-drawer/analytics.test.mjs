import assert from "node:assert/strict";
import {
  unpackDataset,
  filterRecords,
  computeSummary,
  hitRateAxisFloor,
  buildTrendSeries,
  buildDayHourlySeries,
  buildHeatmapThresholds,
  heatmapLevel,
  buildHeatmapGrid,
  buildProviderStats,
  buildScopeProviders,
  buildModelStats,
  formatCompactTokens,
  formatUsd,
  formatHitRate,
  formatLogTime,
  localDayKey,
} from "./analytics.js";

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

const NOW = Math.floor(new Date(2026, 11, 4, 18, 30, 0).getTime() / 1000);

const SAMPLE_PACKED = {
  v: 1,
  syncedAt: NOW * 1000,
  apps: ["claude", "codex", "antigravity", "pi"],
  providers: ["Anthropic", "OpenAI", "Antigravity", "deepseek-official"],
  models: ["claude-sonnet-4", "gpt-6-luna", "gemini-4-neon", "deepseek-flash"],
  records: [
    [NOW - 1800, 0, 0, 0, 1000, 500, 200, 8800, 0.015, 1200, "s1"],
    [NOW - 3600, 2, 2, 2, 2000, 800, 0, 6000, 0.02, 800, "s2"],
    [NOW - 86400 * 2, 1, 1, 1, 5000, 1000, 0, 5000, 0.03, 900, "s3"],
    [NOW - 86400 * 20, 3, 3, 3, 4000, 400, 0, 1000, 0.004, 500, "s4"],
  ],
};

test("unavailable Hermes cost remains unknown in every scope without dropping requests or tokens", () => {
  const rows = unpackDataset({ apps: ['hermes', 'codex'], models: ['hermes-model', 'codex-model'], providers: ['one'], records: [
    [NOW - 120, 0, 0, 0, 10, 5, 0, 4, null, 900, ''],
    [NOW - 180, 1, 0, 1, 20, 6, 0, 0, 0.02, 800, ''],
  ] });
  const [hermes, codex] = rows;
  assert.equal(hermes.cost, null);
  assert.equal(formatUsd(hermes.cost), '—');
  const summary = computeSummary(rows);
  assert.equal(summary.totalRequests, 2);
  assert.equal(summary.realTotalTokens, 45);
  assert.equal(summary.totalCost, null);
  assert.equal(computeSummary([codex]).totalCost, 0.02);
  assert.equal(buildTrendSeries(rows, 'today', NOW).points.find(r => r.requests).cost, null);
  const day = localDayKey(new Date(NOW * 1000));
  assert.equal(buildDayHourlySeries(rows, day).find(r => r.requests).cost, null);
  const heatmap = buildHeatmapGrid(rows, 'cost', NOW);
  assert.equal(heatmap.weeks.flat().find(r => r.key === day).cost, null);
  assert.equal(heatmap.totals.cost, null);
  assert.equal(buildProviderStats(rows).find(r => r.app === 'hermes').totalCost, null);
  assert.equal(buildModelStats(rows).find(r => r.app === 'hermes').avgCost, null);
  assert.equal(buildModelStats(rows).find(r => r.app === 'codex').avgCost, 0.02);
});

test("unpackDataset, filterRecords, and computeSummary match exact cc-switch Hero KPI formulas", () => {
  const all = unpackDataset(SAMPLE_PACKED);
  assert.equal(all.length, 4);
  const today = filterRecords(all, { range: "today" }, NOW);
  assert.equal(today.length, 2);
  const sum = computeSummary(today);
  assert.equal(sum.totalRequests, 2);
  assert.equal(sum.freshInput, 3000);
  assert.equal(sum.output, 1300);
  assert.equal(sum.cacheWrite, 200);
  assert.equal(sum.cacheRead, 14800);
  assert.equal(sum.realTotalTokens, 19300);
  assert.ok(Math.abs(sum.cacheHitRate - 14800 / (3000 + 200 + 14800)) < 1e-9);
  assert.equal(filterRecords(all, { range: "all", app: "pi" }, NOW).length, 1);
  assert.equal(filterRecords(all, { range: "all", model: "gemini-4-neon" }, NOW).length, 1);

  // Provider exclusion removes excluded provider from filtered logs, Hero KPI totals, and rankings.
  const exclToday = filterRecords(all, { range: "today", excludedProviders: new Set(["Antigravity"]) }, NOW);
  assert.equal(exclToday.length, 1);
  assert.equal(exclToday[0].provider, "Anthropic");
  const exclSum = computeSummary(exclToday);
  assert.equal(exclSum.totalRequests, 1);
  assert.equal(exclSum.totalCost, 0.015);
  assert.equal(exclSum.realTotalTokens, 10500);
  const exclAll = filterRecords(all, { range: "all", excludedProviders: ["Anthropic", "OpenAI"] }, NOW);
  assert.deepEqual(buildProviderStats(exclAll).map((p) => p.provider).sort(), ["Antigravity", "deepseek-official"]);
});

test("hitRateAxisFloor matches cc-switch UsageTrendChart 5%-snapped floor rules", () => {
  assert.equal(hitRateAxisFloor([]), 0);
  assert.equal(hitRateAxisFloor([0.92, 0.98]), 0.85);
  assert.equal(hitRateAxisFloor([0.98, 0.99]), 0.95);
  assert.equal(hitRateAxisFloor([0.2, 0.9]), 0);
});

test("buildTrendSeries switches hourly for today/1d and daily for 7d/30d", () => {
  const all = unpackDataset(SAMPLE_PACKED);
  const h = buildTrendSeries(filterRecords(all, { range: "today" }, NOW), "today", NOW);
  assert.equal(h.isHourly, true);
  assert.ok(h.points.length >= 18);
  assert.equal(h.points.reduce((a, p) => a + p.requests, 0), 2);

  const d7 = buildTrendSeries(filterRecords(all, { range: "7d" }, NOW), "7d", NOW);
  assert.equal(d7.isHourly, false);
  assert.equal(d7.points.length, 7);
  assert.equal(d7.points.reduce((a, p) => a + p.requests, 0), 3);
});

test("buildHeatmapGrid produces 53 Monday-first weeks with quartile levels and day hourly drilldown", () => {
  const all = unpackDataset(SAMPLE_PACKED);
  const grid = buildHeatmapGrid(all, "tokens", NOW);
  assert.equal(grid.weeks.length, 53);
  assert.equal(grid.weeks[0].length, 7);
  assert.equal(grid.totals.requests, 4);
  const todayKey = localDayKey(new Date(NOW * 1000));
  const dayHours = buildDayHourlySeries(all, todayKey);
  assert.equal(dayHours.length, 24);
  assert.equal(dayHours.reduce((a, b) => a + b.requests, 0), 2);

  const th = buildHeatmapThresholds([10, 20, 30, 40]);
  assert.equal(heatmapLevel(null, th), 0);
  assert.equal(heatmapLevel(10, th), 1);
  assert.equal(heatmapLevel(40, th), 4);
});

test("provider/model rankings, cross-app scope provider dedup, and formatters work cleanly", () => {
  const all = unpackDataset(SAMPLE_PACKED);
  const provs = buildProviderStats(all);
  const mods = buildModelStats(all);
  assert.equal(provs.length, 4);
  assert.equal(mods.length, 4);

  // Blocker #5 regression check: two apps sharing the same provider merge into one unique scope picker entry.
  const crossApp = [
    ...all,
    { ...all[3], id: "dup", app: "opencode", provider: "deepseek-official" },
  ];
  const scopeProvs = buildScopeProviders(crossApp);
  const ds = scopeProvs.filter((p) => p.provider === "deepseek-official");
  assert.equal(ds.length, 1);
  assert.equal(ds[0].requestCount, 2);

  assert.equal(formatCompactTokens(1500000, "en"), "1.50M");
  assert.equal(formatCompactTokens(150000, "zh-CN"), "15.0万");
  assert.equal(formatUsd(0.0042, 2), "$0.0042");
  assert.equal(formatUsd(12.345, 2), "$12.35");
  assert.equal(formatHitRate(0.9996), "99.9%");
  assert.equal(formatHitRate(1), "100%");
  assert.match(formatLogTime(NOW - 60, NOW), /^\d{2}:\d{2}:\d{2}$/);
  assert.match(formatLogTime(NOW - 86400 * 3, NOW), /^\d{2}-\d{2} \d{2}:\d{2}$/);
});

console.log(`all passed (${ok})`);
