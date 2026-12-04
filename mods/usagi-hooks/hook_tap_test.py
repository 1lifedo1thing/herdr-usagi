import json
import os
import subprocess
import sys
import tempfile

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "hook-tap.py")


def run_tap(args, store, stdin_text="", extra_env=None):
    env = {**os.environ, "USAGI_HOOKS_STORE": store, "HC_TERMINAL_ID": "t9x"}
    if extra_env:
        env.update(extra_env)
    return subprocess.run(
        [sys.executable, SCRIPT, *args],
        input=stdin_text.encode("utf-8"),
        capture_output=True,
        env=env,
    )


def main():
    with tempfile.TemporaryDirectory() as tmp:
        # 1. Direct emit mode with >4KiB --log (must not truncate at 4096)
        long_log = "line\n" * 1200  # 6000 chars
        r = run_tap(["--emit", "--name", "doc-hook", "--event", "SessionStart", "--status", "allow", "--ms", "15", "--log", long_log], tmp)
        assert r.returncode == 0, r.stderr

        # 2. Wrapper mode with pretty-printed multiline JSON decision: block (exit 0)
        py_block = 'import json, sys; data = json.load(sys.stdin); print(json.dumps({"decision": "block", "reason": "needs review for " + data["x"]}, indent=2))'
        r = run_tap(["--name", "discipline-stop", "--event", "Stop", "--", sys.executable, "-c", py_block], tmp, stdin_text='{"x":"foo"}')
        assert r.returncode == 0, r.stderr
        assert "needs review for foo" in r.stdout.decode("utf-8")

        # 3. Wrapper mode with Claude PreToolUse permissionDecision: deny
        py_deny = 'import json; print(json.dumps({"hookSpecificOutput": {"permissionDecision": "deny", "permissionDecisionReason": "unsafe shell"}}))'
        r = run_tap(["--name", "perm-guard", "--event", "PreToolUse", "--", sys.executable, "-c", py_deny], tmp)
        assert r.returncode == 0, r.stderr

        # 4. Wrapper mode with non-dict hookSpecificOutput must not crash before forwarding stdout
        py_nondict = 'import json; print(json.dumps({"hookSpecificOutput": "unexpected-string", "message": "ok"}))'
        r = run_tap(["--name", "safe-guard", "--event", "PreToolUse", "--", sys.executable, "-c", py_nondict], tmp)
        assert r.returncode == 0, r.stderr
        assert "unexpected-string" in r.stdout.decode("utf-8")

        # 5. Wrapper mode with exit 2 (block convention)
        r = run_tap(["--name", "lint-hook", "--event", "PreToolUse", "--", sys.executable, "-c", "import sys; sys.stderr.write('bad edit\\n'); sys.exit(2)"], tmp)
        assert r.returncode == 2

        log_file = os.path.join(tmp, "hooks.jsonl")
        rows = [json.loads(line) for line in open(log_file, encoding="utf-8") if line.strip()]
        assert len(rows) == 9, f"expected 9 events, got {len(rows)}"
        assert rows[0]["status"] == "allow" and rows[0]["terminal"] == "t9x" and len(rows[0]["stdout"]) >= 5990
        assert rows[1]["phase"] == "start" and rows[2]["phase"] == "end" and rows[1]["id"] == rows[2]["id"]
        assert rows[2]["status"] == "blocked" and "needs review for foo" in rows[2]["detail"]
        assert rows[4]["status"] == "blocked" and rows[4]["detail"] == "unsafe shell"
        assert rows[6]["status"] == "allow" and rows[6]["detail"] == "ok"
        assert rows[8]["status"] == "blocked" and rows[8]["exitCode"] == 2 and rows[8]["stderr"] == "bad edit"
    print("ok")


if __name__ == "__main__":
    main()
