#!/usr/bin/env python3
"""Universal transparent Hook logger for Herdr's usagi-hooks mod.

Usage:
  1. Wrapper mode (zero change to the target hook script):
     python3 hook-tap.py --name discipline-stop --event Stop -- python3 ./discipline_stop.py

  2. Direct emit mode (1-line event from any script):
     python3 hook-tap.py --emit --name my-hook --event Stop --status blocked --detail "Missing test"

Reads HC_TERMINAL_ID automatically when running inside Herdr and appends 1-line JSON
records (including captured stdout/stderr snippets up to 32 KiB) to <herdr-sessions>/hooks.jsonl.
"""
import argparse
import json
import os
import subprocess
import sys
import time
import uuid

MAX_LINES = 200
TRIM_AT = 300
MAX_LOG_CHARS = 32768


def store_dir():
    override = os.environ.get("USAGI_HOOKS_STORE")
    if override:
        return override
    home = os.path.expanduser("~")
    if os.name == "nt":
        return os.path.join(os.environ.get("LOCALAPPDATA", home), "herdr-sessions")
    if sys.platform == "darwin":
        return os.path.join(home, "Library", "Caches", "herdr-sessions")
    return os.path.join(os.environ.get("XDG_DATA_HOME", os.path.join(home, ".local", "share")), "herdr-sessions")


def log_path():
    d = store_dir()
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, "hooks.jsonl")


def clip_str(text):
    if not text:
        return None
    s = str(text).strip()
    if not s:
        return None
    if len(s) > MAX_LOG_CHARS:
        return s[:MAX_LOG_CHARS] + "\n…(truncated)"
    return s


def clip_text(raw_bytes):
    if not raw_bytes:
        return None
    return clip_str(raw_bytes.decode("utf-8", errors="replace"))


def append_event(rec):
    p = log_path()
    line = json.dumps(rec, ensure_ascii=False, separators=(",", ":")) + "\n"
    tmp = None
    try:
        with open(p, "a", encoding="utf-8") as f:
            f.write(line)
        with open(p, "r", encoding="utf-8") as f:
            lines = f.readlines()
        if len(lines) > TRIM_AT:
            tmp = p + f".{os.getpid()}.tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                f.writelines(lines[-MAX_LINES:])
            os.replace(tmp, p)
            tmp = None
    except OSError:
        if tmp:
            try:
                os.unlink(tmp)
            except OSError:
                pass


def classify_result(code, stdout_bytes, stderr_bytes):
    text = stdout_bytes.decode("utf-8", errors="replace").strip()
    err = stderr_bytes.decode("utf-8", errors="replace").strip()
    detail = ""
    status = "allow" if code == 0 else ("blocked" if code == 2 else "error")

    candidates = []
    if text.startswith("{") and text.endswith("}"):
        candidates.append(text)
    for cand in reversed(text.splitlines()):
        cand = cand.strip()
        if cand.startswith("{"):
            candidates.append(cand)

    for cand in candidates:
        try:
            obj = json.loads(cand)
        except ValueError:
            continue
        if isinstance(obj, dict):
            decision = str(obj.get("decision", "")).lower()
            raw_hso = obj.get("hookSpecificOutput")
            hso = raw_hso if isinstance(raw_hso, dict) else {}
            perm = str(hso.get("permissionDecision", "")).lower()
            if decision in ("block", "deny") or perm == "deny" or obj.get("continue") is False:
                status = "blocked"
            detail = str(
                obj.get("reason")
                or obj.get("stopReason")
                or hso.get("permissionDecisionReason")
                or obj.get("systemMessage")
                or obj.get("message")
                or ""
            ).strip()
            break

    if not detail and err:
        detail = err.splitlines()[-1].strip()
    if len(detail) > 180:
        detail = detail[:179] + "…"
    return status, detail or None


def main(argv=None):
    ap = argparse.ArgumentParser(add_help=True)
    ap.add_argument("--name", default="hook")
    ap.add_argument("--event", default="Hook")
    ap.add_argument("--terminal", default=os.environ.get("HC_TERMINAL_ID") or "")
    ap.add_argument("--cwd", default=os.getcwd())
    ap.add_argument("--emit", action="store_true")
    ap.add_argument("--status", default="allow")
    ap.add_argument("--detail", default="")
    ap.add_argument("--log", default="")
    ap.add_argument("--ms", type=int, default=None)
    ap.add_argument("cmd", nargs=argparse.REMAINDER)
    args = ap.parse_args(argv)

    cmd = list(args.cmd)
    if cmd and cmd[0] == "--":
        cmd = cmd[1:]

    now = int(time.time() * 1000)
    ev_id = uuid.uuid4().hex[:12]

    if args.emit or not cmd:
        rec = {
            "id": ev_id,
            "ts": now,
            "phase": "end",
            "terminal": args.terminal or None,
            "cwd": args.cwd,
            "hook": args.name,
            "event": args.event,
            "status": args.status,
            "ms": args.ms,
            "detail": args.detail or None,
            "stdout": clip_str(args.log),
        }
        append_event(rec)
        return 0

    cmd_str = " ".join(cmd)
    append_event({
        "id": ev_id,
        "ts": now,
        "phase": "start",
        "terminal": args.terminal or None,
        "cwd": args.cwd,
        "hook": args.name,
        "event": args.event,
        "status": "running",
        "cmd": cmd_str,
    })

    stdin_data = b""
    if not sys.stdin.isatty():
        try:
            stdin_data = sys.stdin.buffer.read()
        except OSError:
            stdin_data = b""

    t0 = time.monotonic()
    try:
        proc = subprocess.run(cmd, input=stdin_data, capture_output=True)
        code = proc.returncode
        out_b, err_b = proc.stdout, proc.stderr
    except OSError as exc:
        code = 127
        out_b, err_b = b"", str(exc).encode("utf-8")
    elapsed = int(round((time.monotonic() - t0) * 1000))

    status, detail = classify_result(code, out_b, err_b)
    append_event({
        "id": ev_id,
        "ts": int(time.time() * 1000),
        "phase": "end",
        "terminal": args.terminal or None,
        "cwd": args.cwd,
        "hook": args.name,
        "event": args.event,
        "status": status,
        "ms": elapsed,
        "exitCode": code,
        "cmd": cmd_str,
        "detail": detail,
        "stdout": clip_text(out_b),
        "stderr": clip_text(err_b),
    })

    if out_b:
        sys.stdout.buffer.write(out_b)
        sys.stdout.buffer.flush()
    if err_b:
        sys.stderr.buffer.write(err_b)
        sys.stderr.buffer.flush()
    return code


if __name__ == "__main__":
    sys.exit(main())
