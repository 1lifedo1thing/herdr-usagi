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

test("reduceHooks merges start+end pairs, preserves stdout/stderr/cmd/log, resolves cwd fallback, and respects TTL expiry", () => {
  const now = 100000;
  const panes = [
    { pane: "p1", terminal: "t1", cwd: "/Users/me/proj", focused: true },
    { pane: "p2", terminal: "t2", cwd: "/Users/me/other", focused: false },
  ];
  const events = [
    { id: "a", ts: now - 2000, phase: "start", terminal: "t1", hook: "discipline-stop", event: "Stop", cmd: "python3 stop.py" },
    { id: "a", ts: now - 1950, phase: "end", terminal: "t1", hook: "discipline-stop", event: "Stop", status: "blocked", detail: "Missing review", exitCode: 2, stdout: '{"decision":"block"}', stderr: "check failed" },
    { id: "b", ts: now - 1000, phase: "start", cwd: "/Users/me/other/", hook: "lint-guard", event: "PreToolUse", log: "Running PreToolUse hook" },
    { id: "old", ts: now - 20000, phase: "end", terminal: "t2", hook: "old-hook", event: "Stop", status: "allow" },
  ];
  const res = reduceHooks(events, now, panes);
  assert.equal(res.recent.length, 3);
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

test("formatHookLog formats plain copy text, safe fenced markdown, and structured JSON", () => {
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
    stdout: "line1\n```js\nconst x = 1;\n```",
    stderr: "ERR: check failed",
  };
  const out = formatHookLog(ev, { name: "Usagi", where: "shmily › Tab 1" });
  assert.match(out.plain, /Hook: discipline-stop \(Stop\)/);
  assert.match(out.plain, /Status: BLOCKED · 42ms · exit 2/);
  assert.match(out.plain, /Window: Usagi · shmily › Tab 1 \(t2j\)/);
  assert.match(out.plain, /--- stdout ---/);
  assert.match(out.plain, /--- stderr ---/);
  // Fence must be longer than triple backticks inside stdout
  assert.ok(out.markdown.startsWith("````text\n"));
  assert.ok(out.markdown.endsWith("\n````"));
  const parsed = JSON.parse(out.rawJson);
  assert.equal(parsed.hook, "discipline-stop");
  assert.equal(parsed.window.name, "Usagi");
  assert.equal(parsed.stderr, "ERR: check failed");
  assert.deepEqual(normalizePrefs(undefined), DEFAULT_PREFS);
});

console.log(`all passed (${ok})`);
