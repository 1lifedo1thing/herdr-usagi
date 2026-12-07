"""The small, local spool shared by the Hermes observer and Usagi's reader."""
from contextlib import contextmanager
import errno
import json
import os
from pathlib import Path
import re
import secrets
import sys
import time
import unicodedata

ENV = "USAGI_HERMES_LOG"
LABEL = "usagi.hermes-log"
TOKEN = re.compile(r"(?:summary|previews)-[a-f0-9]{32}\Z")
TERMINAL = re.compile(r"[A-Za-z0-9_-]{1,32}\Z")
FIELDS = ("edits", "edit_errors", "tests_ok", "tests_failed", "passed", "failed", "builds_failed")
RECORD = re.compile(r"[a-f0-9]{32}\.json\Z")
PENDING = re.compile(r"[a-f0-9]{32}\Z")
MAX_RECORDS = 32
MAX_BYTES = 4096
MAX_AGE = 15 * 60


if os.name == "nt":
    import ctypes
    from ctypes import wintypes
    import msvcrt

    class _Overlapped(ctypes.Structure):
        _fields_ = [("internal", ctypes.c_size_t), ("internal_high", ctypes.c_size_t),
                    ("offset", wintypes.DWORD), ("offset_high", wintypes.DWORD), ("event", wintypes.HANDLE)]

    _lock_file = ctypes.WinDLL("kernel32", use_last_error=True).LockFileEx
    _lock_file.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD,
                           wintypes.DWORD, ctypes.POINTER(_Overlapped)]
    _lock_file.restype = wintypes.BOOL


def default_store():
    home = Path.home()
    if os.name == "nt":
        return Path(os.environ.get("LOCALAPPDATA") or home / "AppData/Local") / "herdr-sessions"
    if sys.platform == "darwin":
        return home / "Library/Caches/herdr-sessions"
    return Path(os.environ.get("XDG_DATA_HOME") or home / ".local/share") / "herdr-sessions"


def valid_token(token):
    return isinstance(token, str) and TOKEN.fullmatch(token) is not None


def spool(store, token):
    return store / "hermes-log-v2" / token


def _try_lock(file, *, exclusive):
    """Shared probes never impersonate an exclusive launcher lease."""
    if os.name == "nt":
        flags = 1 | (2 if exclusive else 0)  # FAIL_IMMEDIATELY | EXCLUSIVE_LOCK
        if _lock_file(msvcrt.get_osfhandle(file.fileno()), flags, 0, 1, 0, ctypes.byref(_Overlapped())):
            return True
        error = ctypes.get_last_error()
        if error == 33:  # ERROR_LOCK_VIOLATION (not an unrelated access error)
            return False
        raise ctypes.WinError(error)
    import fcntl
    try:
        fcntl.flock(file, (fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH) | fcntl.LOCK_NB)
    except OSError as exc:
        if exc.errno in (errno.EACCES, errno.EAGAIN):
            return False
        raise
    return True


@contextmanager
def launch_binding(folder, address):
    """Hold an OS lease even if the terminal or launcher is killed."""
    path = folder / "owner"
    with os.fdopen(os.open(path, os.O_RDWR | os.O_CREAT | os.O_EXCL, 0o600), "w+b") as file:
        # Windows locks byte zero; readers can still read the address after it.
        file.write(b"\0" + address.encode("ascii"))
        file.flush()
        if not _try_lock(file, exclusive=True):
            raise OSError("launch binding is busy")
        yield


def live_terminal(folder):
    """An existing directory or a gateway's frozen token is not a live lease."""
    try:
        owner = folder / "owner"
        if folder.is_symlink() or owner.is_symlink():
            return None
        with owner.open("rb", buffering=0) as file:
            if not _try_lock(file, exclusive=False):
                file.seek(1)
                address = file.read(33).decode("ascii")
                return address if TERMINAL.fullmatch(address) else None
    except (OSError, UnicodeError):
        pass
    return None


def clean_preview(text, limit):
    if not isinstance(text, str):
        return ""
    text = " ".join("".join(c for c in text if c.isspace() or unicodedata.category(c)[0] != "C").split())
    return text if len(text) <= limit else text[:limit - 1] + "…"


def publish(store, token, record):
    folder = spool(store, token)
    address = live_terminal(folder)
    if address is None:
        return
    pending = folder / secrets.token_hex(16)
    try:
        data = json.dumps({**record, "terminal": address}, ensure_ascii=False, separators=(",", ":"))
        with os.fdopen(os.open(pending, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w", encoding="utf-8") as out:
            out.write(data)
        if live_terminal(folder) == address:
            pending.replace(pending.with_suffix(".json"))
        prune(folder)
    finally:
        pending.unlink(missing_ok=True)


def prune(folder):
    records = []
    cutoff = time.time() - MAX_AGE
    for p in folder.iterdir():
        record = RECORD.fullmatch(p.name)
        if record or PENDING.fullmatch(p.name):
            try:
                modified = p.lstat().st_mtime
                if record:
                    records.append((modified, p))
                elif modified < cutoff:
                    p.unlink(missing_ok=True)
            except FileNotFoundError:
                continue
    records.sort(reverse=True)
    for index, (modified, path) in enumerate(records):
        if index >= MAX_RECORDS or modified < cutoff:
            path.unlink(missing_ok=True)


def retire(folder):
    """Remove empty inactive spools; leave completed records for buffered readers."""
    if folder.is_symlink() or live_terminal(folder) is not None:
        return
    files = list(folder.iterdir())
    if all(p.name == "owner" for p in files):
        (folder / "owner").unlink(missing_ok=True)
        folder.rmdir()
