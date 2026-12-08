"""Decode Hermes' root status reports from `hc events --json`. No transcript access."""

import json
import os
import re
import shutil
import subprocess
import sys
from collections import OrderedDict, deque
from pathlib import Path
from threading import Timer

from usagi_hermes_log.wire import LABEL, TERMINAL, valid_token

ADDRESS = re.compile(r"(?:[A-Za-z0-9_.-]{1,80}/)?[A-Za-z0-9_-]{1,32}\Z")
STATES = {"idle", "working", "blocked", "done", "error"}
BLOCK_REASONS = ("permission", "question", "auth")
TEXT = {
    "start": "Hermes started a turn",
    "done": "Hermes finished a turn",
    "help": "Hermes is waiting for input",
    "fail": "Hermes reported an error",
}


class StatusEvents:
    def __init__(self):
        self.states = OrderedDict()
        self.bindings = OrderedDict()
        self.awaiting_snapshot = False
        self.watermark = None

    def _labels(self, address, labels):
        if not isinstance(address, str) or not TERMINAL.fullmatch(address):
            return
        self.bindings.pop(address, None)
        token = labels.get(LABEL) if isinstance(labels, dict) else None
        if valid_token(token):
            self.bindings[address] = token
            if len(self.bindings) > 4096:
                self.bindings.popitem(last=False)

    def _detail(self, address):
        token = self.bindings.get(address)
        return {"detail": token} if token and not any(t != address and v == token for t, v in self.bindings.items()) else {}

    def _remember(self, address, state, at, reason):
        self.states[address] = (state, at, reason)
        self.states.move_to_end(address)
        if len(self.states) > 4096:
            self.states.popitem(last=False)

    def _status(self, address, data, seed=False):
        if not isinstance(address, str) or not ADDRESS.fullmatch(address) or not isinstance(data, dict):
            return None
        old, last_at, old_reason = self.states.get(address, (None, 0, None))
        report = data.get("status")
        if data.get("reported") is not True or not isinstance(report, dict) or report.get("app") != "hermes":
            self.states.pop(address, None)
            return None
        state, at = report.get("state"), data.get("status_ms")
        if not isinstance(state, str) or state not in STATES:
            return None
        if seed and at is None:
            at = 0  # Older remote cores can report state without an initial timestamp.
        if type(at) is not int or not max(last_at, int(not seed)) <= at < 10**14:
            return None
        active = old in ("working", "blocked")
        reason = report.get("kind") if state == "blocked" else None
        if reason not in BLOCK_REASONS:
            reason = None
        self._remember(address, state, at, reason)
        if seed or (old == state and last_at == at and old_reason == reason):
            return None
        if state == "working" and not active:
            return {"t": address, "at": at, "kind": "start", **self._detail(address)}
        if state == "blocked" and (old != state or reason != old_reason):
            row = {"t": address, "at": at, "kind": "help"}
            if reason is not None:
                row["reason"] = reason
        elif state in ("done", "error") and active:
            row = {"t": address, "at": at, "kind": "done" if state == "done" else "fail"}
        elif active and state in ("working", "blocked", "idle"):
            # These transitions carry timing forward (or clear it), but are not log entries.
            row = {"t": address, "at": at, "kind": "reset" if state == "idle" else "active", "state": state}
        else:
            return None
        if active and last_at:
            row["from_status"] = [old, last_at]
        row.update(self._detail(address))
        return row

    def feed(self, message):
        if not isinstance(message, dict):
            return None
        if isinstance(message.get("terminals"), list):
            self.states.clear()
            self.bindings.clear()
            self.awaiting_snapshot = False
            self.watermark = message.get("seq")
            for entry in message["terminals"]:
                if isinstance(entry, dict) and entry.get("state") == "live":
                    self._labels(entry.get("address"), entry.get("labels"))
                    self._status(entry.get("address"), entry, seed=True)
            return None
        if message.get("method") == "missed":
            self.states.clear()
            self.bindings.clear()
            self.awaiting_snapshot = True
            return None
        params = message.get("params")
        if self.awaiting_snapshot or message.get("method") != "event" or not isinstance(params, dict):
            return None
        seq = params.get("seq")
        if type(seq) is int and type(self.watermark) is int and seq <= self.watermark:
            return None
        address, event = params.get("terminal"), params.get("type")
        if event == "status":
            row = self._status(address, params.get("data"))
            if row is not None:
                if seq is None or (type(seq) is int and seq >= 0):
                    return {**row, "seq": seq or 0}
        if event in ("created", "restarted", "lost", "finished", "removed") and isinstance(address, str):
            self.states.pop(address, None)
            self.bindings.pop(address, None)
        if event == "labels" and isinstance(params.get("data"), dict):
            self._labels(address, params["data"].get("labels"))
        return None


def read_events(stream, max_line=8 << 20):
    """Discard oversized frames entirely, not just the first chunk of a frame."""
    normalizer = StatusEvents()
    oversized = False
    while line := stream.readline(max_line + 1):
        if oversized or len(line) > max_line:
            oversized = not line.endswith(b"\n")
            continue
        try:
            row = normalizer.feed(json.loads(line))
        except (ValueError, RecursionError):
            continue
        if row is not None:
            yield row


def capture_events(command, seconds=20):
    """The app's exec is buffered, so use finite, overlapping subscriptions."""
    with subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)) as child:
        # This deadline also works for a quiet pipe on Windows (select() doesn't).
        def kill_child():
            try:
                child.kill()
            except OSError:
                pass  # The process may exit while the timeout is firing (notably on Windows).

        stop = Timer(seconds, kill_child)
        stop.start()
        try:
            assert child.stdout is not None
            rows = list(deque(read_events(child.stdout), maxlen=96))
        finally:
            stop.cancel()
            stop.join()
            if child.poll() is None:
                kill_child()
        return rows


def hc_path(configured=""):
    if configured:
        candidate = os.path.expanduser(configured)
        try:
            version = subprocess.check_output([candidate, "--version"], text=True, timeout=3,
                                              stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if version.startswith("hc "):
                return candidate
        except (OSError, subprocess.SubprocessError):
            pass  # Herdr itself also falls back if the configured executable is invalid.
    # Core can be installed without the shorter `hc` launcher.
    names = ("hc", "herdr-core")
    for name in names:
        if found := shutil.which(name):
            return found
    home = Path.home()
    if os.name == "nt":
        appdata = Path(os.environ.get("LOCALAPPDATA") or home / "AppData/Local")
        folders = [appdata / "Programs/herdr-core", home / ".cargo/bin"]
        names = ("herdr-core.exe", "hc.exe")
    else:
        folders = [home / ".local/bin", Path("/opt/homebrew/bin"), Path("/usr/local/bin")]
        if sys.platform == "darwin":
            managed = home / ".local/share/herdr-core"
            folders[1:1] = [Path("/Applications/Herdr.app/Contents/MacOS")]
            folders += [managed / "current/Contents/MacOS", managed / "Herdr Core.app/Contents/MacOS"]
    for folder in folders:
        for name in names:
            candidate = folder / name
            if candidate.is_file() and os.access(candidate, os.X_OK):
                return str(candidate)
    return "hc"


if __name__ == "__main__":
    try:
        configured = sys.argv[1] if len(sys.argv) > 1 else ""
        print(json.dumps(capture_events([hc_path(configured), "events", "--json"]), separators=(",", ":")))
    except OSError as e:
        sys.exit(f"Cannot subscribe to Herdr status: {e}")
