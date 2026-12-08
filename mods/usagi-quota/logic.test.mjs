import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  barTone,
  formatWindowLabel,
  formatResetCountdown,
  localizeUsageMessage,
  parseAgyUsage,
  parseAgyStatusLine,
  parseClaudeStatusLine,
  parseGenericStatusLine,
  makeLocalActivityCard,
  parseUsageGaugeCache,
  hasExpiredWindow,
  filterQuotaCards,
  mergeAndSortCards,
  summarizeQuota,
} from "./logic.js";

let ok = 0;
async function test(name, fn) {
  await fn();
  console.log(`ok   ${name}`);
  ok++;
}

await test("barTone and formatWindowLabel match reference thresholds and bilingual labels", () => {
  assert.equal(barTone(null), "dim");
  assert.equal(barTone(8, "used"), "ok");
  assert.equal(barTone(69, "used"), "ok");
  assert.equal(barTone(70, "used"), "warn");
  assert.equal(barTone(89, "used"), "warn");
  assert.equal(barTone(90, "used"), "danger");
  assert.equal(barTone(94, "used"), "danger");
  assert.equal(barTone(94, "remaining"), "ok");
  assert.equal(barTone(31, "remaining"), "ok");
  assert.equal(barTone(30, "remaining"), "warn");
  assert.equal(barTone(11, "remaining"), "warn");
  assert.equal(barTone(10, "remaining"), "danger");
  assert.equal(barTone(0, "remaining"), "danger");
  assert.equal(formatWindowLabel("5h", "en"), "5-hour");
  assert.equal(formatWindowLabel("5h", "zh-CN"), "5小时");
  assert.equal(formatWindowLabel("weekly", "en"), "Weekly");
  assert.equal(formatWindowLabel("weekly", "zh-CN"), "每周");
  assert.equal(formatWindowLabel("30d", "zh-CN"), "30天");
});

await test("formatResetCountdown prints human countdown in EN and zh-CN", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  assert.equal(formatResetCountdown(now + (2 * 60 + 22) * 60000, now, "en"), "resets in 2h 22m");
  assert.equal(formatResetCountdown(now + (32 * 60) * 60000, now, "en"), "resets in 1d 8h");
  assert.equal(formatResetCountdown(now + (2 * 60 + 22) * 60000, now, "zh-CN"), "2小时22分后重置");
  assert.equal(formatResetCountdown(now + (32 * 60) * 60000, now, "zh-CN"), "1天8小时后重置");
  assert.equal(formatResetCountdown(now - 1000, now, "en"), "resetting");
});

await test("parseAgyUsage unifies all Antigravity groups into one sectioned card with 5h before weekly", () => {
  const sample = {
    status: "SUCCESS",
    command: {
      name: "usage",
      data: {
        groups: [
          {
            name: "Gemini Models",
            description: "Models within this group: Gemini 4 Neon",
            buckets: [
              { id: "gemini-weekly", window: "weekly", remaining_fraction: 0.489, reset_time: "2026-12-08T06:04:04Z" },
              { id: "gemini-5h", window: "5h", remaining_fraction: 0.821, reset_time: "2026-12-04T15:03:10Z" },
            ],
          },
          {
            name: "Claude and GPT models",
            buckets: [
              { id: "3p-weekly", window: "weekly", remaining_fraction: 0.06, reset_time: "2026-12-10T03:30:42Z" },
              { id: "3p-5h", window: "5h", remaining_fraction: 0.92, reset_time: "2026-12-04T17:47:11Z" },
            ],
          },
        ],
      },
    },
  };
  const cards = parseAgyUsage(sample, Date.parse("2026-12-04T12:00:00Z"));
  assert.equal(cards.length, 1);
  assert.equal(cards[0].id, "antigravity:all");
  assert.equal(cards[0].sections.length, 2);
  assert.equal(cards[0].sections[0].title, "Gemini Models");
  assert.deepEqual(cards[0].sections[0].meters.map((m) => m.window), ["5h", "weekly"]);
  assert.equal(cards[0].sections[0].meters[0].remainingPct, 82);
  assert.equal(cards[0].sections[0].meters[0].usedPct, 18);
  assert.equal(cards[0].sections[0].meters[1].remainingPct, 49);
  assert.equal(cards[0].sections[0].meters[1].usedPct, 51);
  assert.equal(cards[0].sections[1].title, "Claude & GPT");
  assert.equal(cards[0].sections[1].meters[0].remainingPct, 92);
  assert.equal(cards[0].sections[1].meters[0].usedPct, 8);
  assert.equal(cards[0].sections[1].meters[1].remainingPct, 6);
  assert.equal(cards[0].sections[1].meters[1].usedPct, 94);
  assert.equal(barTone(cards[0].sections[1].meters[1].usedPct, "used"), "danger");
  assert.equal(barTone(cards[0].sections[1].meters[1].remainingPct, "remaining"), "danger");
  assert.equal(summarizeQuota(cards, "remaining").displayPct, 6);
  assert.equal(summarizeQuota(cards, "used").displayPct, 94);
});

await test("parseUsageGaugeCache, statusLine parsers, and mergeAndSortCards prefer live data and keep stable ordering", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  const gauge = parseUsageGaugeCache({
    at: now,
    accounts: [
      { agent: "claude", name: "claude", windows: [], stale: true, error: "Rate limited", retry_at: now + 600000 },
      { agent: "codex", name: "codex", email: "user@example.com", plan: "free", windows: [{ label: "30d", used: 1, resets: now + 86400000 }], checked: now },
    ],
  }, now, "me@work.com");
  const slClaude = parseClaudeStatusLine({
    t1: { at: now / 1000, account: { dir: "~/.claude", email: "me@work.com", plan: "Max" }, rate_limits: { five_hour: { used_percentage: 27, resets_at: (now + 7200000) / 1000 } } },
  }, now);
  const slAgy = parseAgyStatusLine({
    t2: { at: now / 1000, quota: { "gemini-5h": { remaining_fraction: 0.75, reset_time: "2026-12-04T15:00:00Z" } } },
  }, now);

  const merged = mergeAndSortCards([gauge, slClaude, slAgy]);
  // Blocker #4 regression check: live Claude statusLine card replaces rate-limited usage.json duplicate for the same email.
  assert.equal(merged.length, 3);
  assert.equal(merged[0].product, "antigravity");
  const claudeCards = merged.filter((c) => c.product === "claude");
  assert.equal(claudeCards.length, 1);
  assert.equal(claudeCards[0].error, null);
  assert.equal(claudeCards[0].meters[0].usedPct, 27);
  assert.equal(merged.some((c) => c.product === "codex" && c.meters[0].usedPct === 1), true);
  assert.equal(summarizeQuota(merged, "used").displayPct, 27);
  assert.equal(summarizeQuota(merged, "remaining").displayPct, 73);
});

await test("hasExpiredWindow, filterQuotaCards, parseGenericStatusLine, and makeLocalActivityCard behave strictly", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  const expiredCard = { id: "antigravity:gemini", product: "antigravity", meters: [{ window: "5h", usedPct: 20, resetMs: now - 1000 }] };
  const freshCard = { id: "codex:codex", product: "codex", meters: [{ window: "30d", usedPct: 1, resetMs: now + 3600000 }] };
  const localPi = makeLocalActivityCard({ id: "pi:local", product: "pi", title: "Pi", subtitle: "Local", source: "log", stats: { tokens7d: 5000, reqs7d: 3 }, checkedAt: now });
  const gemSl = parseGenericStatusLine("gemini", "Gemini CLI", { a: { at: now / 1000, rate_limits: { daily: { used_percentage: 42 } } } }, now);

  assert.equal(hasExpiredWindow([expiredCard], now), true);
  assert.equal(hasExpiredWindow([freshCard], now), false);
  assert.equal(gemSl.length, 1);
  assert.equal(gemSl[0].meters[0].usedPct, 42);
  assert.equal(localPi.localOnly, true);
  assert.equal(localPi.meters.length, 0);

  const filtered = filterQuotaCards([expiredCard, freshCard, localPi], { antigravity: true, codex: false, pi: true });
  assert.deepEqual(filtered.map((c) => c.product), ["antigravity", "pi"]);
});

await test("formatWindowLabel and localizeUsageMessage cover usage.py errors and custom spans", () => {
  assert.equal(formatWindowLabel("limit", "zh-CN"), "额度");
  assert.equal(formatWindowLabel("24h", "zh-CN"), "24小时");
  assert.equal(formatWindowLabel("14d", "zh-CN"), "14天");
  assert.equal(
    localizeUsageMessage("Usage reads for this account are rate-limited. Reading again in 5 min.", "zh-CN"),
    "该账号额度读取触发限流，约 5 分钟后自动重试。",
  );
  assert.equal(localizeUsageMessage("agy usage failed", "zh-CN"), "读取 Antigravity 额度失败");
  assert.equal(localizeUsageMessage("agy usage failed", "en"), "agy usage failed");
});

await test("UsagiQuota runFetch uses relative ./mods/usagi-quota/fetch.mjs + cwd in WSL and skips sh probe on native Windows", async () => {
  const src = readFileSync(new URL("./main.js", import.meta.url), "utf8")
    .replace(/^import[\s\S]*?from\s+["'][^"']+["'];\r?\n/gm, "")
    .replace("export default class UsagiQuota", "class UsagiQuota");
  const loadQuota = new Function(
    "View", "exec", "settings", "appHome", "home", "shared", "setShared", "checking", "window", "filterQuotaCards", "summarizeQuota",
    `${src}\nreturn UsagiQuota;`,
  );

  // 1. Windows WSL: relative script path + cwd: appHome()
  {
    const calls = [];
    let pending = null;
    const Cls = loadQuota(
      class {},
      async (cmd, args, opts) => {
        calls.push({ cmd, args, opts });
        if (cmd === "node" && args[0] === "-v") return { code: 0, stdout: "v22.0.0", stderr: "" };
        return { code: 0, stdout: '{"cards":[],"checkedAt":1}', stderr: "" };
      },
      () => ({ wsl: "Ubuntu" }),
      () => "C:\\Users\\alice\\.config\\herdr-app\\",
      () => "/home/alice",
      () => ({}),
      () => {},
      () => false,
      () => ({ platform: "windows", visible: true }),
      filterQuotaCards,
      summarizeQuota,
    );
    const view = new Cls();
    view.alive = true;
    view.loading = false;
    view.runFetch({ notify() {}, spawn: (fn) => { pending = fn({ notify() {} }); } }, ["--fast"]);
    await pending;
    assert.deepEqual(calls[1], {
      cmd: "node",
      args: ["--no-warnings", "./mods/usagi-quota/fetch.mjs", "--fast"],
      opts: { cwd: "C:\\Users\\alice\\.config\\herdr-app", timeout: 30000 },
    });
  }

  // 2. Native Windows when node -v fails: skips POSIX sh -c probe and uses absolute script path
  {
    const calls = [];
    let pending = null;
    const Cls = loadQuota(
      class {},
      async (cmd, args, opts) => {
        calls.push({ cmd, args, opts });
        if (args[0] === "-v") return { code: 1, stdout: "", stderr: "" };
        return { code: 0, stdout: '{"cards":[],"checkedAt":1}', stderr: "" };
      },
      () => ({}),
      () => "C:\\Users\\alice\\.config\\herdr-app\\",
      () => "C:\\Users\\alice",
      () => ({}),
      () => {},
      () => false,
      () => ({ platform: "windows", visible: true }),
      filterQuotaCards,
      summarizeQuota,
    );
    const view = new Cls();
    view.alive = true;
    view.loading = false;
    view.runFetch({ notify() {}, spawn: (fn) => { pending = fn({ notify() {} }); } }, []);
    await pending;
    assert.equal(calls.some((c) => c.cmd === "sh"), false, "native Windows must not invoke POSIX sh");
    assert.deepEqual(calls[1], {
      cmd: "node",
      args: ["--no-warnings", "C:\\Users\\alice\\.config\\herdr-app/mods/usagi-quota/fetch.mjs"],
      opts: { timeout: 30000 },
    });
  }
});

console.log(`all passed (${ok})`);
