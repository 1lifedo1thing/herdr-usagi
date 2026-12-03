import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { agentIconFor, PIXEL_AGENTS } from "./agent-icons.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.resolve(here, "../usagi-chrome/icons/agents");

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("all declared pixel agent and fallback SVGs exist on disk", () => {
  for (const id of [...PIXEL_AGENTS, "shell", "agent"]) {
    const file = path.join(iconsDir, `${id}.svg`);
    assert.equal(fs.existsSync(file), true, `missing ${file}`);
    const content = fs.readFileSync(file, "utf8");
    assert.match(content, /viewBox="0 0 16 16"/, `${id}.svg should use 16x16 pixel grid`);
    assert.match(content, /crispEdges/, `${id}.svg should use crispEdges`);
  }
});

test("matches every CLI vendor by program.key", () => {
  for (const id of PIXEL_AGENTS) {
    const res = agentIconFor({ program: { key: id, name: id, agent: true } });
    assert.equal(res.id, id);
    assert.equal(res.path, `mods/usagi-chrome/icons/agents/${id}.svg`);
    assert.equal(res.tint, false);
  }
});

test("matches OSC 7501 app and alias names (Antigravity, Claude Code, Codex, Pi, Grok, etc.)", () => {
  assert.equal(agentIconFor({ app: "antigravity", program: { key: "antigravity", name: "Antigravity", agent: true } }).id, "antigravity");
  assert.equal(agentIconFor({ app: "agy" }).id, "antigravity");
  assert.equal(agentIconFor({ app: "claude-code" }).id, "claude");
  assert.equal(agentIconFor({ app: "claude2" }).id, "claude");
  assert.equal(agentIconFor({ app: "claude2.cmd" }).id, "claude");
  assert.equal(agentIconFor({ app: "codex3" }).id, "codex");
  assert.equal(agentIconFor({ app: "codex3.exe" }).id, "codex");
  assert.equal(agentIconFor({ app: "pi" }).id, "pi");
  assert.equal(agentIconFor({ app: "grok" }).id, "grok");
  assert.equal(agentIconFor({ program: { name: "DeepSeek Harness", agent: true } }).id, "dsh-tui");
  assert.equal(agentIconFor({ program: { name: "oh-my-pi", agent: true } }).id, "omp");
  assert.equal(agentIconFor({ program: { key: "agent", name: "GitHub Copilot", agent: true } }).id, "copilot");
  assert.equal(agentIconFor({ program: { key: "agent", name: "Gemini CLI", agent: true } }).id, "gemini");
  assert.equal(agentIconFor({ program: { icon: "icons/kimi.svg", agent: true } }).id, "kimi");
});

test("falls back cleanly for shells, unknown agents, and non-agent programs", () => {
  const sh = agentIconFor({ program: { key: "shell", name: "zsh", shell: true, icon: "icons/shell.svg", tint: true } });
  assert.equal(sh.id, "shell");
  assert.equal(sh.path, "mods/usagi-chrome/icons/agents/shell.svg");

  const unknownAgent = agentIconFor({ program: { key: "agent", name: "MyAgent", agent: true } });
  assert.equal(unknownAgent.id, "agent");
  assert.equal(unknownAgent.path, "mods/usagi-chrome/icons/agents/agent.svg");

  const nvim = agentIconFor({ program: { key: "nvim", name: "Neovim", icon: "icons/nvim.svg", tint: false } });
  assert.equal(nvim.id, "nvim");
  assert.equal(nvim.path, "icons/nvim.svg");
  assert.equal(nvim.tint, false);

  const modPane = agentIconFor({ pane: "p1", terminal: null, mod: "files", title: "files" });
  assert.equal(modPane, null);

  const empty = agentIconFor({});
  assert.equal(empty.id, "shell");
});

console.log(`all passed (${ok})`);
