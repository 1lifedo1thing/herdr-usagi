import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from hermes_events import StatusEvents, hc_path, read_events


def status(state, when, addr="t2", app="hermes", **fields):
    return {"method": "event", "params": {"type": "status", "terminal": addr, "data": {
        "reported": True, "status_ms": when, "status": {"app": app, "state": state, **fields},
    }}}


class StatusEventsTest(unittest.TestCase):
    def test_custom_core_is_used_before_the_path_default(self):
        with patch("hermes_events.shutil.which", return_value="/default/hc"), \
             patch("hermes_events.subprocess.check_output", return_value="hc 0.1.23\n") as version:
            self.assertEqual(hc_path("~/custom/herdr-core"), str(Path.home() / "custom/herdr-core"))
            self.assertEqual(version.call_args.args[0], [str(Path.home() / "custom/herdr-core"), "--version"])

    def test_not_a_core_falls_back_to_normal_discovery(self):
        with patch("hermes_events.shutil.which", return_value="/default/hc"), \
             patch("hermes_events.subprocess.check_output", return_value="unrelated executable\n"):
            self.assertEqual(hc_path("/custom/not-herdr"), "/default/hc")

    def test_core_on_path_without_hc_alias(self):
        with tempfile.TemporaryDirectory() as tmp:
            name = "herdr-core.exe" if os.name == "nt" else "herdr-core"
            core = Path(tmp) / name
            core.touch(mode=0o700)
            with patch.dict(os.environ, {"PATH": tmp}):
                self.assertEqual(hc_path(), str(core))

    @unittest.skipIf(os.name == "nt", "the default Windows installer uses LOCALAPPDATA")
    def test_local_core_without_hc_alias_or_path_entry(self):
        with tempfile.TemporaryDirectory() as tmp:
            core = Path(tmp) / ".local/bin/herdr-core"
            core.parent.mkdir(parents=True)
            core.touch(mode=0o700)
            with patch("hermes_events.Path.home", return_value=Path(tmp)), \
                 patch.dict(os.environ, {"PATH": tmp}):
                self.assertEqual(hc_path(), str(core))

    @unittest.skipUnless(os.name == "posix", "the managed Core bundle uses POSIX paths")
    def test_managed_macos_core_without_hc_alias_or_path_entry(self):
        with tempfile.TemporaryDirectory() as tmp:
            core = Path(tmp) / ".local/share/herdr-core/current/Contents/MacOS/herdr-core"
            core.parent.mkdir(parents=True)
            core.touch(mode=0o700)
            with patch("hermes_events.Path.home", return_value=Path(tmp)), \
                 patch("hermes_events.sys.platform", "darwin"), \
                 patch.dict(os.environ, {"PATH": tmp}):
                self.assertEqual(hc_path(), str(core))

    def test_local_and_remote_can_have_the_same_terminal_id(self):
        src = StatusEvents()
        addresses = ["t2", "farside/t2"]
        got = [src.feed(status(state, i + 100, addr))
               for i, state in enumerate(("working", "done")) for addr in addresses]
        self.assertEqual([(r["t"], r["kind"]) for r in got],
                         [(a, k) for k in ("start", "done") for a in addresses])

    def test_help_resume_repetition_failure_and_cancel(self):
        src = StatusEvents()
        seen = [src.feed(status(s, i + 100, msg="private text")) for i, s in enumerate((
            "working", "blocked", "blocked", "working", "done", "done",
            "working", "error", "working", "idle", "done",
        ))]
        self.assertEqual([e["kind"] for e in seen if e and e["kind"] not in ("active", "reset")],
                         ["start", "help", "done", "start", "fail", "start"])
        self.assertNotIn("private text", json.dumps(seen))

    def test_blocked_reports_preserve_only_known_reasons(self):
        src = StatusEvents()
        src.feed(status("working", 100))
        reasons = ["permission", "question", "auth", "PRIVATE", ["permission"], None]
        for i, reason in enumerate(reasons):
            with self.subTest(reason=reason):
                src.feed(status("working", 100 + i * 2))
                row = src.feed(status("blocked", 101 + i * 2, kind=reason, msg="PRIVATE")) or {}
                self.assertEqual(row.get("kind"), "help")
                self.assertEqual(row.get("reason"), reason if i < 3 else None)
                self.assertNotIn("PRIVATE", json.dumps(row))

    def test_initial_snapshot_and_reconnect_only_seed_state(self):
        src = StatusEvents()
        def snapshot(raw_state, at):
            return {"seq": 42, "terminals": [{"address": "t2", "reported": True, "state": "live",
                     "status": {"app": "hermes", "state": raw_state}, "status_ms": at}]}

        self.assertIsNone(src.feed(snapshot("blocked", 100)))
        self.assertEqual((src.feed(status("working", 110)) or {}).get("kind"), "active")
        self.assertEqual(src.feed(status("done", 120))["kind"], "done")
        self.assertIsNone(src.feed({"method": "missed", "params": {}}))
        self.assertIsNone(src.feed(status("working", 130)))  # ignore until the new snapshot
        self.assertIsNone(src.feed(snapshot("done", 140)))
        self.assertIsNone(src.feed(status("done", 140)))
        self.assertEqual(src.feed(status("working", 150))["kind"], "start")

    def test_unknown_records_stale_updates_and_turn_messages_do_not_emit(self):
        src = StatusEvents()
        self.assertIsNone(src.feed(status("working", 100, app="codex")))
        self.assertIsNone(src.feed(status("working", None)))
        self.assertIsNone(src.feed(status("working", 100, addr="machine/a/b")))
        self.assertEqual(src.feed(status("working", 120))["kind"], "start")
        self.assertIsNone(src.feed(status("done", 119)))
        self.assertIsNone(src.feed({"method": "event", "params": {"type": "turn", "terminal": "t2",
                          "data": {"turn": 1, "state": "done"}}}))
        self.assertEqual(src.feed(status("done", 120))["kind"], "done")  # multiple states can arrive in a millisecond

    def test_restart_clears_state_for_reused_address(self):
        src = StatusEvents()
        self.assertEqual(src.feed(status("working", 100))["kind"], "start")
        self.assertIsNone(src.feed({"method": "event", "params": {"type": "restarted", "terminal": "t2"}}))
        self.assertEqual(src.feed(status("working", 200))["kind"], "start")

    def test_completion_carries_only_the_binding_seen_on_the_wire(self):
        src = StatusEvents()
        token = "previews-" + "a" * 32
        def labels(values, addr="t2"):
            return {"method": "event", "params": {"type": "labels", "terminal": addr,
                    "data": {"labels": values}}}
        src.feed({"terminals": [{"address": "t2", "state": "live", "labels": {"usagi.hermes-log": token}}]})
        self.assertEqual((src.feed(status("working", 100)) or {}).get("detail"), token)
        src.feed(labels({"usagi.hermes-log": token}, "t3"))
        self.assertNotIn("detail", src.feed(status("working", 101, "t3")) or {})
        src.feed(labels({}, "t3"))
        done = src.feed(status("done", 102)) or {}
        src.feed(labels({}))
        src.feed(labels({"usagi.hermes-log": token}, "remote/t2"))
        self.assertEqual(done.get("detail"), token)
        self.assertNotIn("detail", src.feed(status("working", 103)) or {})
        self.assertNotIn("detail", src.feed(status("working", 104, "remote/t2")) or {})

    def test_snapshot_watermark_rejects_replayed_reports(self):
        src = StatusEvents()
        src.feed({"seq": 50, "terminals": []})
        stale = status("blocked", 120)
        stale["params"]["seq"] = 49
        self.assertIsNone(src.feed(stale))
        fresh = status("working", 121)
        fresh["params"]["seq"] = 51
        self.assertEqual((src.feed(fresh) or {}).get("kind"), "start")

    def test_overlapping_reader_seeds_remote_turn_without_status_time(self):
        first, second = StatusEvents(), StatusEvents()
        addr = "farside/t2"
        start = first.feed(status("working", 100, addr))
        self.assertEqual((start or {}).get("kind"), "start")
        second.feed({"seq": 1036, "terminals": [{"address": addr, "reported": True, "state": "live",
                     "status": {"app": "hermes", "state": "working"}, "status_ms": None}]})
        finish = status("done", 200, addr)
        finish["params"]["seq"] = 1037  # the same local stream sequence space as the snapshot
        self.assertEqual((second.feed(finish) or {}).get("kind"), "done")

    def test_a_seeded_reader_attaches_previous_status_to_completion(self):
        reader = StatusEvents()
        reader.feed({"seq": 10, "terminals": [{"address": "t2", "state": "live", "reported": True,
                     "status": {"app": "hermes", "state": "working"}, "status_ms": 5000}]})
        row = reader.feed(status("done", 42000)) or {}
        self.assertEqual(row.get("from_status"), ["working", 5000])

    def test_resume_and_progress_link_successive_active_statuses(self):
        reader = StatusEvents()
        reader.feed(status("working", 100))
        blocked = reader.feed(status("blocked", 150, kind="permission")) or {}
        resumed = reader.feed(status("working", 170)) or {}
        progress = reader.feed(status("working", 190, progress=50)) or {}
        self.assertEqual(blocked.get("from_status"), ["working", 100])
        self.assertEqual((resumed.get("kind"), resumed.get("from_status")), ("active", ["blocked", 150]))
        self.assertEqual((progress.get("kind"), progress.get("from_status")), ("active", ["working", 170]))

    def test_wire_reader_ignores_large_and_invalid_lines_and_never_hands_off_payload(self):
        lines = [b"{invalid}\n", b"x" * 520 + b"\n", json.dumps(status("working", 100, msg="private")).encode() + b"\n"]
        got = list(read_events(io.BytesIO(b"".join(lines)), max_line=512))
        self.assertEqual([(e["t"], e["kind"]) for e in got], [("t2", "start")])
        self.assertNotIn("private", json.dumps(got))


if __name__ == "__main__":
    unittest.main()
