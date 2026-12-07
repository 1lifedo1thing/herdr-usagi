import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const SCRIPT = resolve(DIR, "session-meta.py");

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("session-meta.py resolves package names, git worktree/branch, and tail assistant markdown accurately", () => {
  const tmp = mkdtempSync(join(tmpdir(), "usagi-session-meta-"));
  try {
    // 1. package.json project + git repo
    const repo = join(tmp, "demo-repo");
    mkdirSync(repo);
    writeFileSync(join(repo, "package.json"), JSON.stringify({ name: "@scope/demo-pkg" }));
    execFileSync("git", ["init", "-q", "-b", "feat/help-reply"], { cwd: repo });

    // 2. pyproject.toml project
    const pyRepo = join(tmp, "py-proj");
    mkdirSync(pyRepo);
    writeFileSync(join(pyRepo, "pyproject.toml"), '[project]\nname = "voice-engine"\nversion = "1.0.0"\n');

    // 3. Synthetic Antigravity transcript_full.jsonl
    const agyTx = join(tmp, "transcript_full.jsonl");
    writeFileSync(agyTx, [
      JSON.stringify({ type: "GENERIC", content: "ignored tool output" }),
      JSON.stringify({ type: "PLANNER_RESPONSE", content: "### First Answer\n\nOld text." }),
      JSON.stringify({ type: "PLANNER_RESPONSE", content: "### Final Answer\n\n- Bullet **one**\n- Bullet `two`" }),
      JSON.stringify({ type: "GENERIC", content: "trailing hook event" }),
    ].join("\n") + "\n");

    // 4. Synthetic Claude transcript.jsonl
    const claudeTx = join(tmp, "claude.jsonl");
    writeFileSync(claudeTx, [
      JSON.stringify({ type: "user", message: { content: "hi" } }),
      JSON.stringify({ type: "assistant", message: { content: [{ type: "thinking", thinking: "hmm" }, { type: "text", text: "Claude **markdown** reply." }] } }),
    ].join("\n") + "\n");

    const pyCode = [
      "import importlib.util, json, sys",
      `spec = importlib.util.spec_from_file_location('sm', ${JSON.stringify(SCRIPT)})`,
      "sm = importlib.util.module_from_spec(spec)",
      "spec.loader.exec_module(sm)",
      `pkg1 = sm.resolve_package_name(${JSON.stringify(repo)})`,
      `pkg2 = sm.resolve_package_name(${JSON.stringify(pyRepo)})`,
      `wt, linked, br = sm.resolve_git(${JSON.stringify(repo)})`,
      `agy_md = sm.read_last_assistant_markdown('antigravity', ${JSON.stringify(agyTx)})`,
      `cl_md = sm.read_last_assistant_markdown('claude', ${JSON.stringify(claudeTx)})`,
      `t1 = sm.normalize_tool('antigravity', 'agy', ['agy'])`,
      `t2 = sm.normalize_tool('claude-code', '2.1.333', ['/usr/bin/claude'])`,
      "print(json.dumps({'pkg1': pkg1, 'pkg2': pkg2, 'wt': wt, 'linked': linked, 'br': br, 'agy_md': agy_md, 'cl_md': cl_md, 't1': t1, 't2': t2}))",
    ].join("\n");

    const pyBin = process.platform === "win32" ? "python" : "python3";
    const stdout = execFileSync(pyBin, ["-X", "utf8", "-c", pyCode], { encoding: "utf8" });
    const res = JSON.parse(stdout);
    assert.equal(res.pkg1, "@scope/demo-pkg");
    assert.equal(res.pkg2, "voice-engine");
    assert.ok(res.wt && res.wt.endsWith("demo-repo"));
    assert.equal(res.linked, false);
    assert.equal(res.br, "feat/help-reply");
    assert.match(res.agy_md, /### Final Answer/);
    assert.match(res.agy_md, /Bullet \*\*one\*\*/);
    assert.equal(res.cl_md, "Claude **markdown** reply.");
    assert.equal(res.t1, "antigravity");
    assert.equal(res.t2, "claude");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

console.log(`all passed (${ok})`);
