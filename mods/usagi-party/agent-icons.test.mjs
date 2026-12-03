// node agent-icons.test.mjs: checks usagi-party's pixel agent logo resolver and unnamed tab label replacement.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PIXEL_AGENTS, AGENT_LABELS, agentIconFor, isUnnamedTab, displayNameFor } from "./agent-icons.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
let failures = 0;
let passed = 0;

const test = (name, fn) => {
  try {
    fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (e) {
    failures++;
    console.log(`FAIL ${name}\n     ${e.message}`);
  }
};

test("all pixel agent SVGs exist on disk and have labels", () => {
  for (const id of [...PIXEL_AGENTS, "agent", "shell"]) {
    assert.ok(existsSync(resolve(ROOT, "mods/usagi-chrome/icons/agents", `${id}.svg`)), `missing ${id}.svg`);
    assert.ok(AGENT_LABELS[id], `missing label for ${id}`);
  }
});

test("resolves pixel product logos for Antigravity, Claude Code, Codex, and multi-account wrappers", () => {
  assert.equal(agentIconFor({ app: "antigravity" }).id, "antigravity");
  assert.equal(agentIconFor({ app: "claude-code" }).id, "claude");
  assert.equal(agentIconFor({ app: "claude2" }).id, "claude");
  assert.equal(agentIconFor({ app: "codex-work" }).id, "codex");
  assert.equal(agentIconFor({ program: { key: "pi", agent: true } }).id, "pi");
  assert.equal(agentIconFor({ app: "unknown-ai-cli" }).id, "agent");
  assert.equal(agentIconFor({ program: { key: "zsh", shell: true } }).id, "shell");
});

test("replaces unnamed tab number '1' with session title or agent product name", () => {
  const agy = { address: "t2h", tab_name: "1", app: "antigravity" };
  const claude = { address: "t2q", tab_name: "1", app: "claude-code" };
  assert.equal(displayNameFor(agy, null, { id: "tb1", name: "1", named: false }, null), "Antigravity");
  assert.equal(displayNameFor(claude, null, { id: "tb1", name: "1", named: false }, null), "Claude Code");
  assert.equal(displayNameFor(claude, null, { id: "tb1", name: "1", named: false }, "Fix layout alignment"), "Fix layout alignment");
  assert.equal(displayNameFor(agy, { program: { key: "antigravity", name: "Antigravity" } }, null, null), "Antigravity");
  assert.equal(displayNameFor({ address: "t9", tab_name: "tb42", app: "codex" }, null, null, null), "Codex");
});

test("preserves explicit user-defined tab names", () => {
  const custom = { address: "t1", tab_name: "Auth PR", app: "claude-code" };
  assert.equal(displayNameFor(custom, null, { id: "tb1", name: "Auth PR", named: true }, "Session title"), "Auth PR");
  assert.equal(isUnnamedTab("1", { named: true }), false);
  assert.equal(displayNameFor({ address: "t1", tab_name: "1", app: "claude-code" }, null, { named: true }, null), "1");
});

test("handles shell-wrapped agents, unlisted OSC 7501 agents, and empty strings", () => {
  const wrapped = { address: "t5", tab_name: "", app: "claude-code" };
  const shellPane = { app: "", program: { key: "zsh", name: "zsh", shell: true } };
  assert.equal(displayNameFor(wrapped, shellPane, { name: "1", named: false }, null), "Claude Code");
  assert.equal(agentIconFor({ app: "aider", program: { key: "zsh", name: "zsh", shell: true } }).id, "agent");
  assert.equal(displayNameFor({ address: "t6", tab_name: "", app: "aider" }, shellPane, { name: "2", named: false }, null), "aider");
  assert.equal(displayNameFor({ address: "t7", tab_name: "", app: "codex" }, null, { name: "Backend", named: true }, null), "Backend");
});

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log(`all passed (${passed})`);
