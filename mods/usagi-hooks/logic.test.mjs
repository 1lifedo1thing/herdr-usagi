import assert from "node:assert/strict";
import { parseHookLines, reduceHooks, formatHookLog, normalizePrefs, DEFAULT_PREFS } from "./logic.js";

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("parseHookLines ignores blank and malformed lines", () => {
  const lines = parseHookLines('\n{"id":"1","ts":1000}\n{bad json\n[]\n{"id":"2","ts":2000,"status":"blocked"}\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0].id, "1");
  assert.equal(lines[1].status, "blocked");
});

test("reduceHooks merges start+end pairs, preserves stdout/stderr/cmd/log, resolves cwd fallback, and keeps latest active per terminal", () => {
  const now = 100000;
  const panes = [
    { pane: "p1", terminal: "t1", cwd: "/Users/me/proj", focused: true },
    { pane: "p2", terminal: "t2", cwd: "/Users/me/other", focused: false },
  ];
  const events = [
    { id: "a-old", ts: now - 3000, phase: "end", terminal: "t1", hook: "old-active", event: "PreToolUse", status: "allow" },
    { id: "a", ts: now - 2000, phase: "start", terminal: "t1", hook: "discipline-stop", event: "Stop", cmd: "python3 stop.py" },
    { id: "a", ts: now - 1950, phase: "end", terminal: "t1", hook: "discipline-stop", event: "Stop", status: "blocked", detail: "Missing review", exitCode: 2, stdout: '{"decision":"block"}', stderr: "check failed" },
    { id: "b", ts: now - 1000, phase: "start", cwd: "/Users/me/other/", hook: "lint-guard", event: "PreToolUse", log: "Running PreToolUse hook" },
    { id: "old", ts: now - 20000, phase: "end", terminal: "t2", hook: "old-hook", event: "Stop", status: "allow" },
  ];
  const res = reduceHooks(events, now, panes);
  assert.equal(res.recent.length, 4);
  assert.equal(res.active.t1.id, "a");
  assert.equal(res.active.t1.status, "blocked");
  assert.equal(res.active.t1.ms, 50);
  assert.equal(res.active.t1.detail, "Missing review");
  assert.equal(res.active.t1.exitCode, 2);
  assert.equal(res.active.t1.cmd, "python3 stop.py");
  assert.equal(res.active.t1.stdout, '{"decision":"block"}');
  assert.equal(res.active.t1.stderr, "check failed");
  assert.equal(res.active.t2.status, "running");
  assert.equal(res.active.t2.hook, "lint-guard");
  assert.equal(res.active.t2.log, "Running PreToolUse hook");
  assert.ok(res.nextExpiryMs > 0 && res.nextExpiryMs <= 12000);
});

test("formatHookLog defaults to pure English (zero stray CJK), preserves literal lines, and supports zh-CN", () => {
  const ev = {
    id: "hk-1",
    hook: "discipline-stop",
    event: "Stop",
    status: "blocked",
    at: 1700000000000,
    ms: 42,
    exitCode: 2,
    terminal: "t2j",
    cwd: "/Users/me/app",
    cmd: "python3 stop.py",
    detail: "Missing test",
    stdout: "line1\n  <tag>&ok\n```js\nconst x = 1;\n```",
    stderr: "ERR: check failed",
  };
  const en = formatHookLog(ev, { name: "Usagi", where: "demo › Tab 1" }, "en");
  assert.match(en.plain, /Hook: discipline-stop \(Stop\)/);
  assert.match(en.plain, /Status: BLOCKED · 42ms · exit 2/);
  assert.match(en.plain, /Window: Usagi · demo › Tab 1 \(t2j\)/);
  assert.match(en.plain, /--- stdout ---/);
  assert.match(en.plain, /  <tag>&ok/);
  assert.match(en.plain, /--- stderr ---/);
  assert.doesNotMatch(en.plain, /[\u4e00-\u9fff]/, "English log must not contain stray CJK");

  const emptyEn = formatHookLog({ hook: "h", event: "Stop", status: "allow", at: 1700000000000 }, null, "en");
  assert.doesNotMatch(emptyEn.plain, /[\u4e00-\u9fff]/, "English empty fallback must not contain stray CJK");

  const zh = formatHookLog({ hook: "h", event: "Stop", status: "allow", exitCode: 0, at: 1700000000000 }, { name: "Usagi", zh: "乌萨奇", where: "demo · 1" }, "zh-CN");
  assert.match(zh.plain, /状态: 已放行 · 退出码 0/);
  assert.match(zh.plain, /窗口: 乌萨奇 · demo · 1/);
  assert.match(zh.plain, /未捕获到额外/);

  const parsed = JSON.parse(en.rawJson);
  assert.equal(parsed.hook, "discipline-stop");
  assert.equal(parsed.window.name, "Usagi");
  assert.equal(parsed.stderr, "ERR: check failed");
  assert.deepEqual(normalizePrefs(undefined), DEFAULT_PREFS);
  assert.equal(DEFAULT_PREFS.lang, "en");
  assert.equal(DEFAULT_PREFS.protagonist, "chiikawa");
  assert.equal(normalizePrefs({ lang: "zh-CN", protagonist: "hachiware" }).lang, "zh-CN");
  assert.equal(normalizePrefs({ lang: "zh-CN", protagonist: "hachiware" }).protagonist, "hachiware");
  assert.equal(normalizePrefs({ protagonist: "yoroi" }).protagonist, "yoroi-pochette");
  assert.equal(normalizePrefs({ protagonist: "unknown" }).protagonist, "chiikawa");
  assert.equal(normalizePrefs({ lang: "fr" }).lang, "en");
  assert.equal(normalizePrefs({ scene: "sakura-mist" }).scene, "siren-cove");
  assert.equal(normalizePrefs({ scene: "obsidian-gold" }).scene, "yoroi-bureau");
  assert.equal(normalizePrefs({ scene: "hachiware-cave" }).scene, "hachiware-cave");
  assert.equal(DEFAULT_PREFS.bgBlur, 0);
  assert.equal(normalizePrefs({ bgBlur: 40 }).bgBlur, 40);
  assert.equal(normalizePrefs({ bgBlur: "soft" }).bgBlur, 35);
  assert.equal(normalizePrefs({ bgBlur: "strong" }).bgBlur, 80);
  assert.equal(normalizePrefs({ bgBlur: "unknown" }).bgBlur, 0);
});

console.log(`all passed (${ok})`);
