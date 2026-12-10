"""Private, profile-local consent and metadata handoff for followed Hermes conversations."""
from contextlib import closing, contextmanager
from hashlib import sha256
import os
from pathlib import Path
import re
import secrets
import sqlite3
from threading import Lock
import time

from .wire import try_import_lock, clean_preview

SESSION = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_-]{0,127}\Z")
TURN = re.compile(r"[A-Za-z0-9_:-]{1,180}\Z")
LOCAL = frozenset(("cli", "tui", "desktop", "gui", "local"))
KEEP = 2048  # Includes acknowledged IDs to absorb observer replays after a reader restart.
BATCH = 48
LIMITS = {"prompt": 90, "reply": 110}


def history_profile():
    # Match the environment of the local History lister, not the active Herdr tab.
    return Path(os.environ.get("HERMES_HOME") or Path.home() / ".hermes")


def _digest(*parts):
    return sha256("\0".join(parts).encode("utf-8")).hexdigest()


def conversation_tag(profile, session):
    return _digest(os.path.normcase(str(profile.resolve())), session)[:12]


def _path(profile):
    return profile / "usagi-adventure" / "follows-v1.sqlite3"


@contextmanager
def _db(profile, *, create=False):
    path = _path(profile)
    if create:
        path.parent.mkdir(exist_ok=True, mode=0o700)
        try:
            os.close(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600))
        except FileExistsError:
            pass
    if not path.is_file() or path.is_symlink() or path.parent.is_symlink():
        raise FileNotFoundError(path)
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=rw", uri=True, timeout=0.4)) as db, db:
        yield db


def _has_preview_columns(db):
    return any(column[1] == "prompt" for column in db.execute("PRAGMA table_info(completions)"))


def _ensure_completions(db):
    db.execute("CREATE TABLE IF NOT EXISTS completions (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, "
               "tag TEXT NOT NULL, ended INTEGER NOT NULL, duration INTEGER NOT NULL, sent INTEGER DEFAULT 0)")


def _ensure_preview_columns(db):
    if not _has_preview_columns(db):
        db.execute("ALTER TABLE completions ADD COLUMN prompt TEXT")
        db.execute("ALTER TABLE completions ADD COLUMN reply TEXT")


def _auto_policy(db):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='auto_capture'").fetchone():
        return None
    columns = {row[1] for row in db.execute("PRAGMA table_info(auto_capture)")}
    if not columns:
        return None
    row = db.execute("SELECT * FROM auto_capture WHERE id=1").fetchone()
    if row is None:
        return None
    names = [row[1] for row in db.execute("PRAGMA table_info(auto_capture)")]
    record = dict(zip(names, row))
    enabled_at = record.get("enabled_at")
    enabled = bool(record.get("enabled", 1))
    return (record.get("generation"), enabled_at, record.get("first_enabled_at", enabled_at),
            enabled, record.get("disabled_at"))


def _ensure_auto_schema(db):
    db.execute("CREATE TABLE IF NOT EXISTS auto_capture (id INTEGER PRIMARY KEY CHECK (id=1), "
               "generation TEXT NOT NULL, enabled_at REAL NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, "
               "first_enabled_at REAL, disabled_at REAL)")
    columns = {row[1] for row in db.execute("PRAGMA table_info(auto_capture)")}
    if "enabled" not in columns:
        db.execute("ALTER TABLE auto_capture ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1")
    if "first_enabled_at" not in columns:
        db.execute("ALTER TABLE auto_capture ADD COLUMN first_enabled_at REAL")
    if "disabled_at" not in columns:
        db.execute("ALTER TABLE auto_capture ADD COLUMN disabled_at REAL")
    db.execute("UPDATE auto_capture SET first_enabled_at=enabled_at WHERE first_enabled_at IS NULL")


def auto_state(profile):
    try:
        with _db(profile) as db:
            row = _auto_policy(db)
            return bool(row and row[3])
    except (OSError, sqlite3.Error):
        return False


def auto_cutoff(profile):
    try:
        with _db(profile) as db:
            row = _auto_policy(db)
            return row[2] if row else None
    except (OSError, sqlite3.Error):
        return None


def auto_disabled_at(profile):
    try:
        with _db(profile) as db:
            row = _auto_policy(db)
            return row[4] if row and not row[3] else None
    except (OSError, sqlite3.Error):
        return None


def change_auto(profile, enabled, *, now=None):
    try:
        with _db(profile, create=enabled) as db:
            db.execute("BEGIN IMMEDIATE")
            _ensure_auto_schema(db)
            row = _auto_policy(db)
            if enabled:
                _ensure_completions(db)
                _ensure_preview_columns(db)
                if row is None or not row[3]:
                    timestamp = time.time() if now is None else now
                    first = row[2] if row else timestamp
                    db.execute("INSERT INTO auto_capture(id,generation,enabled_at,enabled,first_enabled_at,disabled_at) "
                               "VALUES (1,?,?,1,?,NULL) ON CONFLICT(id) DO UPDATE SET "
                               "generation=excluded.generation,enabled_at=excluded.enabled_at,enabled=1, "
                               "first_enabled_at=excluded.first_enabled_at,disabled_at=NULL",
                               (secrets.token_hex(16), timestamp, first))
            elif row is not None and row[3]:
                disabled_at = time.time() if now is None else now
                db.execute("UPDATE auto_capture SET generation=?,enabled=0,disabled_at=? WHERE id=1",
                           (secrets.token_hex(16), disabled_at))
    except FileNotFoundError:
        if enabled:
            raise


def _new_local_session(profile, session, cutoff):
    # Consult only the exact session's creation metadata, never its messages.
    # An unknown schema/identity or a fork/compaction child fails closed.
    state = (profile / "state.db").resolve()
    with closing(sqlite3.connect(state.as_uri() + "?mode=ro", uri=True, timeout=0.2)) as db:
        row = db.execute("SELECT started_at,source,parent_session_id FROM sessions WHERE id=?", (session,)).fetchone()
    return bool(row and isinstance(row[0], (float, int)) and row[0] > cutoff and row[1] in LOCAL and row[2] is None)


class FollowRecorder:
    def __init__(self, profile, clock=lambda: time.time_ns() // 1_000_000, redact=None):
        self.profile = profile
        self.clock = clock
        self.redact = redact
        self.pending = {}
        self.lock = Lock()

    def _preview(self, field, text):
        if self.redact is not None and isinstance(text, str) and len(text) <= 32768:
            return clean_preview(self.redact(text), LIMITS[field]) or None
        return None

    def begin(self, *, session_id="", turn_id="", platform="", parent_session_id="", user_message=None, **_):
        if (platform not in LOCAL or parent_session_id or not isinstance(session_id, str)
                or not SESSION.fullmatch(session_id) or not isinstance(turn_id, str) or not TURN.fullmatch(turn_id)):
            return
        try:
            profile = Path(self.profile())
            with _db(profile) as db:
                row = _auto_policy(db)
            if row and row[3] and _new_local_session(profile, session_id, row[1]):
                key = profile, session_id, turn_id
                with self.lock:
                    if key not in self.pending:
                        if len(self.pending) >= 128:
                            self.pending.pop(next(iter(self.pending)))
                        previews = {"prompt": self._preview("prompt", user_message)}
                        self.pending[key] = row[0], self.clock(), previews
        except (OSError, sqlite3.Error):
            pass  # An observer or spool failure must not affect the agent turn.

    def reply(self, *, session_id="", turn_id="", assistant_response=None, **_):
        if isinstance(session_id, str) and isinstance(turn_id, str):
            with self.lock:
                turn = self.pending.get((Path(self.profile()), session_id, turn_id))
                if turn is not None:
                    turn[2]["reply"] = self._preview("reply", assistant_response)

    def end(self, *, session_id="", turn_id="", completed=False, failed=False, interrupted=False,
            turn_exit_reason=None, **_):
        if not isinstance(session_id, str) or not isinstance(turn_id, str):
            return
        try:
            profile = Path(self.profile())
            with self.lock:
                pending = self.pending.pop((profile, session_id, turn_id), None)
            # Hermes currently reports its pre-turn veto reply as completed.
            if (not pending or completed is not True or failed is not False or interrupted is not False
                    or turn_exit_reason == "blocked_by_plugin_pre_llm_call"):
                return
            generation, started, previews = pending
            ended = self.clock()
            tag = conversation_tag(profile, session_id)
            event_id = "hermes-follow:" + _digest(os.path.normcase(str(profile.resolve())), session_id, turn_id)
            with _db(profile) as db:
                # The consent check and write share one SQL statement. A re-follow
                # cannot grant consent to a turn that was already in progress.
                fields = (event_id, tag, ended, max(0, ended - started))
                db.execute("PRAGMA secure_delete=ON")  # Retention may prune a pending preview even on a metadata-only turn.
                db.execute("BEGIN IMMEDIATE")
                _ensure_auto_schema(db)  # Migrate enabled legacy rows before the atomic generation check.
                inserted = db.execute("INSERT OR IGNORE INTO completions(id,tag,ended,duration,prompt,reply) "
                                      "SELECT ?,?,?,?,?,? FROM auto_capture WHERE id=1 AND generation=? AND enabled=1",
                                      (*fields, previews.get("prompt"), previews.get("reply"), generation))
                if inserted.rowcount:
                    db.execute("DELETE FROM completions WHERE seq <= (SELECT seq FROM completions "
                               "ORDER BY seq DESC LIMIT 1 OFFSET ?)", (KEEP,))
        except (OSError, sqlite3.Error):
            pass


def deliver(profile, write_events):
    """Serialize readers; acknowledge only after the existing journal confirms the write."""
    try:
        with _db(profile) as db:
            if not db.execute("SELECT 1 FROM completions WHERE sent=0 LIMIT 1").fetchone():
                return False
        # The interprocess lease belongs only to consumers, never to writes
        # from Hermes or History. Do not keep even a read transaction open
        # during the potentially slow journal scan, append and fsync.
        lock = _path(profile).with_suffix(".import.lock")
        if lock.is_symlink():
            return False
        flags = os.O_CREAT | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_BINARY", 0)
        # Keep a stable lock inode. Closing the handle (including on exit) releases it.
        with os.fdopen(os.open(lock, flags, 0o600), "r+b", buffering=0) as file:
            if not try_import_lock(file):
                return False
            with _db(profile) as db:
                preview_schema = _has_preview_columns(db)
                sql = ("SELECT id,tag,ended,duration,prompt,reply FROM completions WHERE sent=0 ORDER BY seq LIMIT ?"
                       if preview_schema else
                       "SELECT id,tag,ended,duration,NULL,NULL FROM completions WHERE sent=0 ORDER BY seq LIMIT ?")
                rows = db.execute(sql, (BATCH,)).fetchall()
            if not rows:
                return False
            events = [{"source": "hermes", "scope": "conversation", "kind": "done", "ok": True,
                       "id": ident, "conversation": tag, "at": ended, "duration_ms": duration,
                       "text": "Quest complete", **{field: clean_preview(value, LIMITS[field])
                           for field, value in (("prompt", prompt), ("reply", reply)) if value}}
                      for ident, tag, ended, duration, prompt, reply in rows]
            if not write_events(events):
                return False
            with _db(profile) as db:
                # Retention may have pruned part of this batch while we wrote it.
                # Acknowledge only the exact IDs we tried, not a mutable sequence range.
                db.execute("PRAGMA secure_delete=ON")
                sql = ("UPDATE completions SET sent=1,prompt=NULL,reply=NULL WHERE id=?" if preview_schema
                       else "UPDATE completions SET sent=1 WHERE id=?")
                db.executemany(sql, ((row[0],) for row in rows))
            return True
    except (OSError, sqlite3.Error):
        return False
