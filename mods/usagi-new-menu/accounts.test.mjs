// node accounts.test.mjs: checks accounts.js with knownAgents() / shared state shaped like this PC's.
import assert from "node:assert/strict";
import { agentRows, runFor, MOST_LEFT, launchArgv } from "./accounts.js";

let failures = 0;
const test = (name, fn) => {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failures++;
    console.log(`FAIL ${name}\n     ${e.message}`);
  }
};

const agents = [
  { key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false, run: ["claude"], installed: true },
  { key: "codex", name: "Codex", icon: "icons/codex.svg", tint: true, run: ["codex", "--no-daemon"], installed: true },
  { key: "grok", name: "Grok", icon: "icons/grok.svg", tint: true, run: ["grok"], installed: true },
  { key: "pi", name: "Pi", icon: "icons/pi.svg", tint: true, run: ["pi"], installed: false },
];
const accounts = {
  claude: [{ name: "claude", cmd: "claude", main: true }, { name: "claude2", cmd: "claude2" }, { name: "claude3", cmd: "claude3" }],
  codex: [{ name: "codex", cmd: "codex", main: true }, { name: "codex2", cmd: "codex2" }, { name: "codex3", cmd: "codex3" }],
};

test("main account runs as the menu would, others by their own command", () => {
  assert.deepEqual(runFor(agents[1], accounts.codex[0]), ["codex", "--no-daemon"]);
  assert.deepEqual(runFor(agents[1], accounts.codex[2]), ["codex3"]);
  assert.deepEqual(runFor(agents[0], accounts.claude[1]), ["claude2"]);
});

test("the main Claude account starts with Remote Control (the desktop app's login), once", () => {
  const remote = ["claude", "--remote-control", "--remote-control-session-name-prefix", "herdr"];
  assert.deepEqual(runFor(agents[0], accounts.claude[0]), remote);
  assert.deepEqual(runFor({ ...agents[0], run: ["claude", "--remote-control"] }, accounts.claude[0]), ["claude", "--remote-control"]);
  assert.deepEqual(agentRows(agents, { claude: [accounts.claude[0]] }, null)[0].run, remote);
  assert.deepEqual(agentRows(agents, accounts, null)[0].run, remote);
  assert.equal(agents[0].run.length, 1);
});

test("the account with the most left comes first, noted", () => {
  const rows = agentRows(agents, accounts, { claude: { name: "claude3", used: 13 }, codex: { name: "codex2", used: 1 } });
  assert.deepEqual(rows.map((r) => r.key), ["claude:claude3", "claude:claude", "claude:claude2", "codex:codex2", "codex:codex", "codex:codex3", "grok", "pi"]);
  assert.deepEqual(rows.filter((r) => r.most).map((r) => r.name), ["claude3", "codex2"]);
  assert.equal(rows[0].tab, "Claude Code");
  assert.deepEqual(rows[0].run, ["claude3"]);
  assert.deepEqual(rows[4].run, ["codex", "--no-daemon"]);
  assert.equal(rows.at(-1).installed, false);
});

test("usage-gauge's ranking orders every account, the ★ one first with its note and reason", () => {
  const best = {
    claude: { name: "claude2", used: 70, why: "claude2: 30% left resets in 3h — spend it first", tag: "spend first", order: ["claude2", "claude3"] },
    codex: { name: "codex3", used: 0, why: "codex3: most left (100%)", tag: "most left", order: ["codex3", "codex2", "codex"] },
  };
  const rows = agentRows(agents, accounts, best);
  // claude isn't ranked (no fresh numbers): after the ranked ones.
  assert.deepEqual(rows.map((r) => r.key), ["claude:claude2", "claude:claude3", "claude:claude", "codex:codex3", "codex:codex2", "codex:codex", "grok", "pi"]);
  assert.deepEqual(rows.filter((r) => r.most).map((r) => [r.name, r.note, r.why]), [
    ["claude2", "spend first", "claude2: 30% left resets in 3h — spend it first"],
    ["codex3", "most left", "codex3: most left (100%)"],
  ]);
  assert.equal(rows[1].note, null);
  assert.equal(rows[1].why, null);
});

test("an order that disagrees with the name, or names unknown accounts, still puts the ★ one first", () => {
  const rows = agentRows(agents, accounts, { claude: { name: "claude3", order: ["claude9", "claude2", "claude3", "claude2"] }, codex: { name: "codex2", order: "nope" } });
  assert.deepEqual(rows.slice(0, 6).map((r) => r.name), ["claude3", "claude2", "claude", "codex2", "codex", "codex3"]);
  assert.equal(rows[0].note, MOST_LEFT);
});

test("no usage data: accounts in their own order, nothing noted", () => {
  const rows = agentRows(agents, accounts, null);
  assert.deepEqual(rows.slice(0, 3).map((r) => r.name), ["claude", "claude2", "claude3"]);
  assert.equal(rows.some((r) => r.most), false);
});

test("an unknown best name or a single account changes nothing", () => {
  const rows = agentRows(agents, { claude: [accounts.claude[0]] }, { claude: { name: "claude9" }, codex: { name: "codex9" } });
  assert.deepEqual(rows.map((r) => r.key), ["claude", "codex", "grok", "pi"]);
  assert.equal(rows[0].tab, "Claude Code");
});

test("bad shared values are ignored", () => {
  const rows = agentRows(agents, { claude: [null, { name: "x" }, { name: "claude2", cmd: "claude2" }], codex: "nope" }, undefined);
  assert.deepEqual(rows.map((r) => r.key), ["claude", "codex", "grok", "pi"]);
  assert.deepEqual(agentRows(undefined, undefined, undefined), []);
});

test("the local Hermes menu requests previews by default", () => {
  assert.deepEqual(launchArgv({ key: "hermes", run: ["hermes"] }, { appHome: "/Some Folder/Herdr", platform: "macos" }), [
    "python3", "/Some Folder/Herdr/mods/usagi-chronicle/hermes_log_launch.py", "--previews", "--menu-settings", "/Some Folder/Herdr/settings.json",
  ]);
});

test("an explicit preview opt-out keeps outcomes for new local Hermes launches", () => {
  assert.deepEqual(launchArgv({ key: "hermes", run: ["hermes"] }, { appHome: "C:/App", platform: "windows", previews: false }), [
    "python", "C:/App/mods/usagi-chronicle/hermes_log_launch.py", "--no-previews",
  ]);
});

test("other agents, custom commands, remote hosts and WSL keep their original command", () => {
  for (const [row, opts] of [
    [{ key: "codex", run: ["codex", "--no-daemon"] }, {}],
    [{ key: "hermes", run: ["my-hermes", "-p", "work"] }, {}],
    [{ key: "hermes", run: ["hermes"] }, { machine: "farside" }],
    [{ key: "hermes", run: ["hermes"] }, { wsl: true }],
  ]) assert.equal(launchArgv(row, { appHome: "/herdr", ...opts }), row.run);
});

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log("all passed");
