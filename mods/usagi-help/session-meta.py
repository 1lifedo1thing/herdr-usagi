#!/usr/bin/env python3
"""Resolve exact session metadata (tool, sessionId, packageName, git worktree & branch)
and optional tail-read last assistant Markdown message for a live Herdr terminal.

Usage:
    python3 -X utf8 session-meta.py <terminal_address> [--with-last-msg]
"""

import glob
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys

WIN = os.name == "nt"
HOME = os.path.expanduser("~")
BIN = os.path.join(HOME, ".local", "bin")


def data_store():
    if os.environ.get("HERDR_SESSIONS_DIR"):
        return os.environ["HERDR_SESSIONS_DIR"]
    if WIN:
        return os.path.join(os.environ.get("LOCALAPPDATA", HOME), "herdr-sessions")
    if sys.platform == "darwin":
        return os.path.join(HOME, "Library", "Caches", "herdr-sessions")
    return os.path.join(os.environ.get("XDG_DATA_HOME", os.path.join(HOME, ".local", "share")), "herdr-sessions")


def hc_path():
    found = shutil.which("hc")
    if found:
        return found
    if WIN:
        return os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "herdr-core", "hc.exe")
    for cand in ("/Applications/Herdr.app/Contents/MacOS/hc", os.path.join(BIN, "hc"), "/usr/local/bin/hc", "/opt/homebrew/bin/hc"):
        if os.path.isfile(cand):
            return cand
    return "hc"


def run_cmd(argv, cwd=None, timeout=5):
    try:
        r = subprocess.run(
            argv,
            cwd=cwd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return r.returncode, r.stdout, r.stderr
    except (OSError, subprocess.SubprocessError):
        return -1, "", ""


def hc_get(addr):
    rc, out, _ = run_cmd([hc_path(), "get", addr, "--json"], timeout=5)
    if rc != 0 or not out.strip():
        return None
    try:
        return json.loads(out)
    except ValueError:
        return None


def normalize_tool(raw_app, fg_name, fg_argv):
    cand = " ".join([
        str(raw_app or ""),
        str(fg_name or ""),
        " ".join(str(x) for x in (fg_argv or [])[:2]),
    ]).lower()
    if "antigravity" in cand or re.search(r"(?:^|[/\\\s])agy(?:\.exe)?(?:\s|$)", cand):
        return "antigravity"
    if "claude" in cand:
        return "claude"
    if "codex" in cand:
        return "codex"
    if "opencode" in cand:
        return "opencode"
    if re.search(r"(?:^|[/\\\s])pi(?:\.exe)?(?:\s|$)", cand) or "pi-coding" in cand:
        return "pi"
    if "gemini" in cand:
        return "gemini"
    if "kimi" in cand:
        return "kimi"
    if "copilot" in cand:
        return "copilot"
    clean = str(raw_app or fg_name or "agent").strip().lower()
    return re.sub(r"\s+", "-", clean) or "agent"


def descendant_pids(root_pids):
    roots = [int(p) for p in root_pids if isinstance(p, int) and p > 0]
    if not roots:
        return []
    if WIN:
        return roots
    rc, out, _ = run_cmd(["ps", "-eo", "pid=,ppid="], timeout=4)
    if rc != 0:
        return roots
    kids = {}
    for line in out.splitlines():
        parts = line.split()
        if len(parts) == 2:
            try:
                p, pp = int(parts[0]), int(parts[1])
                kids.setdefault(pp, []).append(p)
            except ValueError:
                pass
    seen = []
    stack = list(roots)
    visited = set()
    while stack:
        cur = stack.pop(0)
        if cur in visited:
            continue
        visited.add(cur)
        seen.append(cur)
        for ch in kids.get(cur, []):
            if ch not in visited:
                stack.append(ch)
    return seen


def open_file_paths(pids):
    if not pids or WIN:
        return []
    if sys.platform.startswith("linux"):
        paths = []
        for pid in pids:
            fd_dir = f"/proc/{pid}/fd"
            try:
                for entry in os.listdir(fd_dir):
                    try:
                        paths.append(os.readlink(os.path.join(fd_dir, entry)))
                    except OSError:
                        pass
            except OSError:
                pass
        return paths
    # -n -P disables DNS & port name lookups (10x-20x faster on processes with MCP/HTTP sockets).
    pid_arg = ",".join(str(p) for p in pids[:12])
    rc, out, _ = run_cmd(["lsof", "-n", "-P", "-Fn", "-p", pid_arg], timeout=5)
    if rc != 0:
        return []
    return [line[1:] for line in out.splitlines() if line.startswith("n/")]


def flag_value(argv, flags):
    arr = [str(x) for x in (argv or [])]
    for i, tok in enumerate(arr):
        for fl in flags:
            if tok == fl and i + 1 < len(arr):
                return arr[i + 1].strip()
            if tok.startswith(fl + "="):
                return tok.split("=", 1)[1].strip()
    return None


def resolve_antigravity(pids, argv, cwd):
    paths = open_file_paths(pids)
    # 1. Exact 1-to-1 presence lock file held by this agy process.
    for p in paths:
        m = re.search(r"antigravity-cli/presence/([0-9a-fA-F-]{8,})\.lock$", p)
        if m:
            cid = m.group(1)
            tx = os.path.join(HOME, ".gemini", "antigravity-cli", "brain", cid, ".system_generated", "logs", "transcript_full.jsonl")
            if not os.path.isfile(tx):
                tx = os.path.join(HOME, ".gemini", "antigravity-cli", "brain", cid, ".system_generated", "logs", "transcript.jsonl")
            return cid, (tx if os.path.isfile(tx) else None)
    # 2. Fallback: open conversations/<uuid>.db
    for p in paths:
        m = re.search(r"antigravity-cli/conversations/([0-9a-fA-F-]{8,})\.db", p)
        if m:
            cid = m.group(1)
            tx = os.path.join(HOME, ".gemini", "antigravity-cli", "brain", cid, ".system_generated", "logs", "transcript_full.jsonl")
            if not os.path.isfile(tx):
                tx = os.path.join(HOME, ".gemini", "antigravity-cli", "brain", cid, ".system_generated", "logs", "transcript.jsonl")
            return cid, (tx if os.path.isfile(tx) else None)
    # 3. Fallback: argv flag
    arg_id = flag_value(argv, ("--conversation", "--resume", "-c", "-r"))
    if arg_id and len(arg_id) >= 6:
        return arg_id, None
    # 4. Fallback: read-only SQLite match on cwd
    db = os.path.join(HOME, ".gemini", "antigravity-cli", "conversation_summaries.db")
    if cwd and os.path.isfile(db):
        try:
            con = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=2)
            rows = con.execute(
                "SELECT conversation_id, workspace_uris FROM conversation_summaries ORDER BY last_modified_time DESC LIMIT 40"
            ).fetchall()
            con.close()
            norm_cwd = os.path.realpath(cwd)
            for cid, uris in rows:
                if norm_cwd in (uris or "") or cwd in (uris or ""):
                    tx = os.path.join(HOME, ".gemini", "antigravity-cli", "brain", cid, ".system_generated", "logs", "transcript_full.jsonl")
                    if not os.path.isfile(tx):
                        tx = os.path.join(HOME, ".gemini", "antigravity-cli", "brain", cid, ".system_generated", "logs", "transcript.jsonl")
                    return cid, (tx if os.path.isfile(tx) else None)
        except sqlite3.Error:
            pass
    return None, None


def claude_session_dirs():
    dirs = [os.path.join(HOME, ".claude", "sessions")]
    for d in glob.glob(os.path.join(HOME, ".rec", "claude", "accounts", "*", "config", "sessions")):
        if os.path.isdir(d):
            dirs.append(d)
    for wrapper in glob.glob(os.path.join(BIN, "claude*")):
        try:
            if not os.path.isfile(wrapper) or os.path.getsize(wrapper) > 256_000:
                continue
            txt = open(wrapper, encoding="utf-8", errors="replace").read()
            m = re.search(r'CLAUDE_CONFIG_DIR\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s#;&]+))', txt, re.I)
            if m:
                raw = next((v for v in m.groups() if v is not None), "").strip()
                raw = raw.replace("$HOME", HOME).replace("%HOME%", HOME).replace("%USERPROFILE%", HOME)
                sdir = os.path.join(os.path.expanduser(raw), "sessions")
                if os.path.isdir(sdir) and sdir not in dirs:
                    dirs.append(sdir)
        except OSError:
            pass
    return dirs


def find_claude_transcript(cfg_dir, sid):
    if not cfg_dir or not sid:
        return None
    hits = glob.glob(os.path.join(cfg_dir, "projects", "*", f"{sid}.jsonl"))
    return hits[0] if hits else None


def resolve_claude(pids, argv, addr):
    sdirs = claude_session_dirs()
    for pid in pids:
        for sdir in sdirs:
            fp = os.path.join(sdir, f"{pid}.json")
            if os.path.isfile(fp):
                try:
                    j = json.load(open(fp, encoding="utf-8", errors="replace"))
                    sid = j.get("sessionId") or j.get("session_id")
                    if sid:
                        cfg_dir = os.path.dirname(sdir)
                        return str(sid), find_claude_transcript(cfg_dir, sid)
                except (OSError, ValueError):
                    pass
    # Fallback: herdr-made.json registry
    reg_file = os.path.join(data_store(), "herdr-made.json")
    if os.path.isfile(reg_file):
        try:
            reg = json.load(open(reg_file, encoding="utf-8", errors="replace")).get("sessions", {})
            best = None
            for e in reg.values():
                if e.get("terminal") == addr and e.get("kind") == "claude" and e.get("id"):
                    seen = int(e.get("last_seen") or 0)
                    if not best or seen > best[0]:
                        best = (seen, e)
            if best:
                return str(best[1]["id"]), best[1].get("path")
        except (OSError, ValueError):
            pass
    arg_id = flag_value(argv, ("--resume", "-r", "--session-id"))
    if arg_id:
        return arg_id, None
    return None, None


def resolve_codex(pids, argv, addr, cwd):
    # 1. Registry
    reg_file = os.path.join(data_store(), "herdr-made.json")
    if os.path.isfile(reg_file):
        try:
            reg = json.load(open(reg_file, encoding="utf-8", errors="replace")).get("sessions", {})
            best = None
            for e in reg.values():
                if e.get("terminal") == addr and e.get("kind") == "codex" and e.get("id"):
                    seen = int(e.get("last_seen") or 0)
                    if not best or seen > best[0]:
                        best = (seen, e)
            if best:
                return str(best[1]["id"]), best[1].get("path")
        except (OSError, ValueError):
            pass
    # 2. Open rollout file
    for p in open_file_paths(pids):
        m = re.search(r"rollout-.*?-([0-9a-fA-F-]{8,})\.jsonl$", p)
        if m:
            return m.group(1), p
    # 3. argv
    arr = [str(x) for x in (argv or [])]
    for i, tok in enumerate(arr):
        if tok in ("resume", "fork") and i + 1 < len(arr) and not arr[i + 1].startswith("-"):
            return arr[i + 1], None
    # 4. SQLite fallback by cwd
    db = os.path.join(os.environ.get("CODEX_HOME") or os.path.join(HOME, ".codex"), "state_5.sqlite")
    if cwd and os.path.isfile(db):
        try:
            con = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=2)
            row = con.execute("SELECT id, rollout_path FROM threads WHERE cwd = ? ORDER BY updated_at DESC LIMIT 1", (cwd,)).fetchone()
            con.close()
            if row:
                return str(row[0]), row[1]
        except sqlite3.Error:
            pass
    return None, None


def resolve_other(tool, pids, argv, cwd):
    arg_id = flag_value(argv, ("--session", "-s", "--resume", "-r"))
    if arg_id:
        return arg_id, None
    paths = open_file_paths(pids)
    if tool == "pi":
        for p in paths:
            if ".pi/agent/sessions" in p and p.endswith(".jsonl"):
                return os.path.splitext(os.path.basename(p))[0], p
    if tool == "opencode":
        db = os.path.join(HOME, ".local", "share", "opencode", "opencode.db")
        if cwd and os.path.isfile(db):
            try:
                con = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=2)
                row = con.execute("SELECT id FROM session WHERE directory = ? ORDER BY time_updated DESC LIMIT 1", (cwd,)).fetchone()
                con.close()
                if row:
                    return str(row[0]), None
            except sqlite3.Error:
                pass
    if tool in ("gemini", "kimi", "copilot"):
        for p in paths:
            if any(k in p for k in (".gemini/tmp", ".kimi", ".copilot/session-state")) and (p.endswith(".json") or p.endswith(".jsonl")):
                return os.path.splitext(os.path.basename(p))[0], p
    return None, None


def resolve_git(cwd):
    if not cwd or not os.path.isdir(cwd):
        return None, False, None
    rc, top, _ = run_cmd(["git", "-C", cwd, "rev-parse", "--show-toplevel"], timeout=3)
    if rc != 0 or not top.strip():
        return None, False, None
    worktree = top.strip()
    is_linked = False
    rc_gd, gd, _ = run_cmd(["git", "-C", cwd, "rev-parse", "--git-dir"], timeout=3)
    rc_cd, cd, _ = run_cmd(["git", "-C", cwd, "rev-parse", "--git-common-dir"], timeout=3)
    if rc_gd == 0 and rc_cd == 0 and gd.strip() and cd.strip():
        g_real = os.path.realpath(os.path.join(cwd, gd.strip()))
        c_real = os.path.realpath(os.path.join(cwd, cd.strip()))
        is_linked = g_real != c_real
    rc_br, br, _ = run_cmd(["git", "-C", cwd, "symbolic-ref", "--short", "HEAD"], timeout=3)
    if rc_br == 0 and br.strip():
        branch = br.strip()
    else:
        rc_sha, sha, _ = run_cmd(["git", "-C", cwd, "rev-parse", "--short", "HEAD"], timeout=3)
        branch = f"detached@{sha.strip()}" if rc_sha == 0 and sha.strip() else None
    return worktree, is_linked, branch


def resolve_package_name(root_dir):
    if not root_dir or not os.path.isdir(root_dir):
        return None
    # 1. package.json
    pkg_json = os.path.join(root_dir, "package.json")
    if os.path.isfile(pkg_json):
        try:
            name = json.load(open(pkg_json, encoding="utf-8", errors="replace")).get("name")
            if isinstance(name, str) and name.strip():
                return name.strip()
        except (OSError, ValueError):
            pass
    # 2. pyproject.toml
    pyproj = os.path.join(root_dir, "pyproject.toml")
    if os.path.isfile(pyproj):
        try:
            txt = open(pyproj, encoding="utf-8", errors="replace").read(16384)
            sec = re.search(r"(?ms)^\[(?:project|tool\.poetry)\]\s*(.*?)(?:^\[|\Z)", txt)
            if sec:
                m = re.search(r'(?m)^\s*name\s*=\s*["\']([^"\']+)["\']', sec.group(1))
                if m:
                    return m.group(1).strip()
        except OSError:
            pass
    # 3. Cargo.toml
    cargo = os.path.join(root_dir, "Cargo.toml")
    if os.path.isfile(cargo):
        try:
            txt = open(cargo, encoding="utf-8", errors="replace").read(16384)
            sec = re.search(r"(?ms)^\[package\]\s*(.*?)(?:^\[|\Z)", txt)
            if sec:
                m = re.search(r'(?m)^\s*name\s*=\s*["\']([^"\']+)["\']', sec.group(1))
                if m:
                    return m.group(1).strip()
        except OSError:
            pass
    # 4. go.mod
    gomod = os.path.join(root_dir, "go.mod")
    if os.path.isfile(gomod):
        try:
            first = open(gomod, encoding="utf-8", errors="replace").readline().strip()
            m = re.match(r"^module\s+(\S+)", first)
            if m:
                return m.group(1).rstrip("/").split("/")[-1]
        except OSError:
            pass
    # 5. Directory basename fallback
    return os.path.basename(os.path.normpath(root_dir)) or root_dir


def read_last_assistant_markdown(tool, tx_path, max_bytes=131072):
    if not tx_path or not os.path.isfile(tx_path):
        return None
    try:
        size = os.path.getsize(tx_path)
        with open(tx_path, "rb") as f:
            if size > max_bytes:
                f.seek(size - max_bytes)
                raw = f.read().decode("utf-8", "replace")
                lines = raw.splitlines()[1:]
            else:
                lines = f.read().decode("utf-8", "replace").splitlines()
    except OSError:
        return None

    for line in reversed(lines):
        if not line.strip():
            continue
        try:
            obj = json.loads(line)
        except ValueError:
            continue
        if tool == "antigravity":
            if obj.get("type") == "PLANNER_RESPONSE" and isinstance(obj.get("content"), str) and obj["content"].strip():
                return obj["content"].strip()[:16000]
        elif tool == "claude":
            if obj.get("type") == "assistant":
                content = (obj.get("message") or {}).get("content")
                if isinstance(content, list):
                    texts = [c.get("text", "") for c in content if isinstance(c, dict) and c.get("type") == "text" and c.get("text")]
                    joined = "\n\n".join(t.strip() for t in texts if t.strip())
                    if joined:
                        return joined[:16000]
                elif isinstance(content, str) and content.strip():
                    return content.strip()[:16000]
        elif tool == "codex":
            payload = obj.get("payload") if isinstance(obj.get("payload"), dict) else {}
            if payload.get("type") == "agent_message" and isinstance(payload.get("message"), str) and payload["message"].strip():
                return payload["message"].strip()[:16000]
            if obj.get("type") == "response_item" and payload.get("role") == "assistant":
                parts = payload.get("content") or []
                texts = [c.get("text", "") for c in parts if isinstance(c, dict) and c.get("text")]
                joined = "\n\n".join(t.strip() for t in texts if t.strip())
                if joined:
                    return joined[:16000]
    return None


def main():
    args = sys.argv[1:]
    if not args:
        print(json.dumps({"error": "missing terminal address"}))
        return
    addr = args[0]
    with_msg = "--with-last-msg" in args[1:]

    info = hc_get(addr)
    if not info:
        print(json.dumps({"error": "terminal not found", "address": addr}))
        return

    fg = info.get("foreground") or {}
    st = info.get("status") if isinstance(info.get("status"), dict) else {}
    cwd = fg.get("cwd") or info.get("cwd") or ""
    fg_argv = fg.get("argv") or info.get("argv") or []
    tool = normalize_tool(st.get("app"), fg.get("name"), fg_argv)

    root_pids = [p for p in (fg.get("pid"), info.get("pid")) if isinstance(p, int) and p > 0]
    pids = descendant_pids(root_pids)

    sid, tx_path = None, None
    if tool == "antigravity":
        sid, tx_path = resolve_antigravity(pids, fg_argv, cwd)
    elif tool == "claude":
        sid, tx_path = resolve_claude(pids, fg_argv, addr)
    elif tool == "codex":
        sid, tx_path = resolve_codex(pids, fg_argv, addr, cwd)
    else:
        sid, tx_path = resolve_other(tool, pids, fg_argv, cwd)

    worktree, is_linked, branch = resolve_git(cwd)
    pkg = resolve_package_name(worktree or cwd)
    last_msg = read_last_assistant_markdown(tool, tx_path) if (with_msg and tx_path) else None

    out = {
        "address": addr,
        "tool": tool,
        "sessionId": sid,
        "packageName": pkg,
        "cwd": cwd or None,
        "worktree": worktree,
        "isLinkedWorktree": is_linked,
        "branch": branch,
        "pid": fg.get("pid") or info.get("pid"),
        "turn": info.get("turn"),
        "lastAssistantMarkdown": last_msg,
    }
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
