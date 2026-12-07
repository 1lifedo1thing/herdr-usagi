import assert from "node:assert/strict";
import {
  DAY_MS,
  dateGroup,
  formatShortAge,
  cleanTitle,
  folderName,
  sessionIdFromPath,
  resumeArgv,
  parseAgyConversationsTable,
  filterAndGroup,
  shouldAutoRefreshOnRender,
  resolveSessionsAfterAttempt,
} from "./logic.js";

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("dateGroup and formatShortAge bucket timestamps accurately", () => {
  const now = new Date(2026, 11, 4, 15, 0, 0).getTime();
  assert.equal(dateGroup(now - 30000, now), "Today");
  assert.equal(dateGroup(now - DAY_MS, now), "Yesterday");
  assert.equal(dateGroup(now - 4 * DAY_MS, now), "Last 7 days");
  assert.equal(dateGroup(now - 20 * DAY_MS, now), "Last 30 days");
  assert.equal(dateGroup(now - 45 * DAY_MS, now), "Older");
  assert.equal(formatShortAge(now - 10000, now), "now");
  assert.equal(formatShortAge(now - 12 * 60000, now), "12m");
  assert.equal(formatShortAge(now - 3 * 3600000, now), "3h");
  assert.equal(formatShortAge(now - 5 * DAY_MS, now), "5d");
});

test("cleanTitle, folderName, resumeArgv, and parseAgyConversationsTable handle mainstream CLIs cleanly", () => {
  assert.equal(cleanTitle("  <b>Hello</b>\n  world  "), "Hello world");
  assert.equal(cleanTitle("", "fallback"), "fallback");
  assert.equal(folderName("/tmp/workspace/demo/"), "demo");
  assert.equal(sessionIdFromPath("sessions", "abc", "sessions"), "abc");
  assert.equal(sessionIdFromPath("sess-1", "events", "sessions"), "sess-1");
  assert.equal(sessionIdFromPath("sess-1", "part2", "sessions"), "sess-1/part2");
  assert.equal(sessionIdFromPath("session-state", "flat-id", "session-state"), "flat-id");
  assert.equal(sessionIdFromPath("uuid-42", "events", "session-state"), "uuid-42");
  assert.equal(sessionIdFromPath("uuid-42", "sub", "session-state"), "uuid-42/sub");
  assert.deepEqual(resumeArgv("pi", { id: "abc", path: "/tmp/s.jsonl" }), ["pi", "--session", "/tmp/s.jsonl"]);
  assert.deepEqual(resumeArgv("opencode", { id: "ses_123" }), ["opencode", "-s", "ses_123"]);
  assert.deepEqual(resumeArgv("antigravity", { id: "11111111-1111" }), ["agy", "--resume", "11111111-1111"]);
  assert.deepEqual(resumeArgv("hermes", { id: "20261206_120000_123abc" }), ["hermes", "--resume", "20261206_120000_123abc"]);
  assert.equal(resumeArgv("hermes", { id: "--unsafe" }), null);
  assert.deepEqual(resumeArgv("gemini", { id: "gem-1" }), ["gemini", "--resume", "gem-1"]);
  assert.deepEqual(resumeArgv("kimi", { id: "kimi-1" }), ["kimi", "--session", "kimi-1"]);
  assert.deepEqual(resumeArgv("copilot", { id: "cop-1" }), ["copilot", "--resume", "cop-1"]);

  const sampleOut = [
    "Saved conversations: 2",
    "ID                                    SIZE      MODIFIED          STATUS  TITLE",
    "11111111-1111-4000-8000-000000000001  512.0 KB  2026-11-28 23:12  idle    Old task",
    "22222222-2222-4000-8000-000000000002  1.3 MB    2026-12-04 10:15  idle    (untitled)",
  ].join("\n");
  const parsed = parseAgyConversationsTable(sampleOut, "/tmp");
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].id, "22222222-2222-4000-8000-000000000002");
  assert.equal(parsed[0].title, "Conversation 22222222");
  assert.equal(parsed[1].title, "Old task");
});

test("filterAndGroup counts across ranges and keeps newest first", () => {
  const now = new Date(2026, 11, 4, 15, 0, 0).getTime();
  const rows = [
    { id: "old", updatedAt: now - 40 * DAY_MS },
    { id: "today", updatedAt: now - 1000 },
    { id: "week", updatedAt: now - 3 * DAY_MS },
  ];
  const res = filterAndGroup(rows, "7d", now);
  assert.deepEqual(res.counts, { all: 3, "7d": 2, "30d": 2, older: 1 });
  assert.deepEqual(res.groups.map(([g, items]) => [g, items.map((i) => i.id)]), [
    ["Today", ["today"]],
    ["Last 7 days", ["week"]],
  ]);
});

test("shouldAutoRefreshOnRender gates t=0 spawns and resolveSessionsAfterAttempt prevents error retry loops", () => {
  // Default settings (historyMenu off) or sessions-quota active -> never auto-spawns from render()
  assert.equal(shouldAutoRefreshOnRender({
    checkingMode: false,
    initialTried: false,
    loading: false,
    prefs: { historyMenu: false },
    agent: "pi",
    sessionsActiveId: "sessions-history",
  }), false);
  assert.equal(shouldAutoRefreshOnRender({
    checkingMode: false,
    initialTried: false,
    loading: false,
    prefs: { historyMenu: true },
    agent: "pi",
    sessionsActiveId: "sessions-quota",
  }), false);
  assert.equal(shouldAutoRefreshOnRender({
    checkingMode: false,
    initialTried: false,
    loading: false,
    prefs: { historyMenu: true, piTab: false },
    agent: "pi",
    sessionsActiveId: "sessions-history",
  }), false);
  // Active History tab, enabled source, never tried yet -> triggers once
  assert.equal(shouldAutoRefreshOnRender({
    checkingMode: false,
    initialTried: false,
    loading: false,
    prefs: { historyMenu: true, piTab: true },
    agent: "pi",
    sessionsActiveId: "sessions-history",
  }), true);
  // Once initialTried is true (even if list.mjs failed!), render() must NEVER loop-spawn
  assert.equal(shouldAutoRefreshOnRender({
    checkingMode: false,
    initialTried: true,
    loading: false,
    prefs: { historyMenu: true, piTab: true },
    agent: "pi",
    sessionsActiveId: "sessions-history",
  }), false);

  // Failed initial attempt normalizes null -> [] while failed subsequent attempt preserves loaded sessions
  assert.deepEqual(resolveSessionsAfterAttempt(null, null), []);
  assert.deepEqual(resolveSessionsAfterAttempt([{ id: "s1" }], null), [{ id: "s1" }]);
  assert.deepEqual(resolveSessionsAfterAttempt(null, [{ id: "s2" }]), [{ id: "s2" }]);
});

console.log(`all passed (${ok})`);
