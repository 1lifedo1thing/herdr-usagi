"""Local Hermes observer. Never reads a transcript or writes raw hook payloads."""
from collections import OrderedDict
import json
import re
from threading import Lock
import time

from .wire import clean_preview, default_store, live_terminal, publish, spool, valid_token, ENV

LOCAL = ("cli", "tui")
# Classify single supported foreground commands only. A shell chain's exit status
# may describe a later command, not the check we want to report.
TEST = re.compile(r"(?:pytest|python(?:3(?:\.\d+)?)? -m (?:pytest|unittest)|node --test|(?:npm|pnpm|yarn|bun)(?: run)? test|cargo test|go test)(?: |$)")
BUILD = re.compile(r"(?:make|cargo build|(?:npm|pnpm|yarn|bun)(?: run)? build|cmake --build)(?: |$)")
SHELL = re.compile(r"[;&|`$<>\\\r\n]")
PASSED = re.compile(r"(?:^# pass (\d{1,7})$|\b(\d{1,7}) passed\b)", re.M)
FAILED = re.compile(r"(?:^# fail (\d{1,7})$|\b(\d{1,7}) failed\b)", re.M)


def _outcome(name, args, result, status):
    if name not in ("terminal", "write_file", "patch") or status in ("blocked", "cancelled", "canceled", "denied", "timeout"):
        return {}
    if isinstance(result, str) and len(result) <= 512 << 10:
        try:
            result = json.loads(result)
        except (ValueError, RecursionError):
            return {}
    if not isinstance(result, dict):
        return {}
    if name in ("write_file", "patch"):
        if result.get("no_change") or result.get("partial"):
            return {}
        if result.get("success") is True and not result.get("error"):
            return {"edits": 1}
        return {"edit_errors": 1} if result.get("success") is False and status in (None, "error") else {}
    cmd = args.get("command") if isinstance(args, dict) else None
    code = result.get("exit_code")
    if not isinstance(cmd, str) or len(cmd) > 4096 or SHELL.search(cmd) or type(code) is not int or result.get("error"):
        return {}
    cmd = cmd.strip()
    if TEST.match(cmd):
        output = result.get("output")
        counts = {}
        if isinstance(output, str):
            for key, regex in (("passed", PASSED), ("failed", FAILED)):
                vals = [int(a or b) for a, b in regex.findall(output[-8192:])]
                if vals:
                    counts[key] = max(vals)
        return {"tests_failed" if code or counts.get("failed") else "tests_ok": 1, **counts}
    return {"builds_failed": 1} if code and BUILD.match(cmd) else {}


class Recorder:
    def __init__(self, store, binding, redact, clock=lambda: time.time_ns() // 1_000_000):
        self.store, self.binding, self.redact, self.clock = store, binding, redact, clock
        self.turns = OrderedDict()
        self.lock = Lock()

    def _preview(self, text, limit):
        # Drop oversized and non-text payloads rather than cut before redaction.
        if not isinstance(text, str) or len(text) > 32768:
            return ""
        return clean_preview(self.redact(text), limit)

    def begin(self, *, session_id="", turn_id="", platform="", parent_session_id="", user_message=None, **_):
        if platform not in LOCAL or parent_session_id or not session_id or not turn_id:
            return
        token = self.binding()
        if not valid_token(token) or live_terminal(spool(self.store, token)) is None:
            return
        key = session_id, turn_id
        with self.lock:
            if key in self.turns:
                return
            record = {"begin": self.clock(), "outcomes": {}}
            if token.startswith("previews-"):
                record["prompt"] = self._preview(user_message, 90)
            self.turns[key] = (token, record, set())
            if len(self.turns) > 64:
                self.turns.popitem(last=False)

    def tool(self, *, session_id="", turn_id="", tool_call_id="", tool_name="", args=None, result=None, status=None, **_):
        key = session_id, turn_id
        with self.lock:
            turn = self.turns.get(key)
            if not turn or not tool_call_id:
                return
            _, record, seen = turn
            if tool_call_id in seen or len(seen) >= 256:
                return
            seen.add(tool_call_id)
            for name, n in _outcome(tool_name, args, result, status).items():
                counts = record["outcomes"]
                counts[name] = min(counts.get(name, 0) + n, 9_999_999)

    def reply(self, *, session_id="", turn_id="", assistant_response=None, **_):
        with self.lock:
            turn = self.turns.get((session_id, turn_id))
            if turn and turn[0].startswith("previews-"):
                turn[1]["reply"] = self._preview(assistant_response, 110)

    def end(self, *, session_id="", turn_id="", completed=False, failed=False, interrupted=False, **_):
        with self.lock:
            turn = self.turns.pop((session_id, turn_id), None)
        if not turn or interrupted or (completed is not True and failed is not True):
            return
        token, record, _ = turn
        if not any(record.get(k) for k in ("outcomes", "prompt", "reply")):
            return
        record.update(end=self.clock(), ok=completed is True and failed is not True)
        if not record["ok"]:
            record.pop("reply", None)
        try:
            publish(self.store, token, record)
        except OSError:
            pass  # Logging must not affect the turn.


def register(ctx):
    from agent.redact import redact_sensitive_text
    from agent.session_client_env import tool_env

    # Only the local client policy may supply a binding. The shared gateway's
    # process environment can belong to the terminal that happened to start it.
    recorder = Recorder(default_store(), lambda: tool_env().get(ENV),
                        lambda s: redact_sensitive_text(s, force=True, redact_url_credentials=True))
    for name, hook in (("pre_llm_call", recorder.begin), ("post_tool_call", recorder.tool),
                       ("post_llm_call", recorder.reply), ("on_session_end", recorder.end)):
        ctx.register_hook(name, hook)
