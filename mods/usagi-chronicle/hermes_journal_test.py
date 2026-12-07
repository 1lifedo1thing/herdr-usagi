import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from hermes_events import capture_events


class HermesJournalTest(unittest.TestCase):
    def test_capture_stops_even_if_source_holds_stdout_open(self):
        # A real child with the same stdout contract as `hc events --json`.
        source = """import json, time
print(json.dumps({'method':'event','params':{'type':'status','terminal':'farside/t9','seq':7,
'data':{'reported':True,'status_ms':123,'status':{'app':'hermes','state':'working','msg':'private probe'}}}}), flush=True)
time.sleep(30)
"""
        rows = capture_events([sys.executable, "-c", source], seconds=0.8)
        self.assertEqual(rows, [{"t": "farside/t9", "at": 123, "kind": "start", "seq": 7}])

    def test_overlaps_and_restart_keep_one_row_alongside_legacy_entries(self):
        with tempfile.TemporaryDirectory() as d:
            journal = Path(d) / "journal.jsonl"
            state = Path(d) / "chronicle-state.json"
            prior = {"at": 99, "kind": "done", "text": "Previous Claude event", "t": "t2"}
            journal.write_text(json.dumps(prior) + "\n", encoding="utf-8")
            entries = [{"t": "farside/t2", "at": 100, "kind": "start", "seq": 3, "text": "private probe"},
                       {"t": "farside/t2", "at": 101, "kind": "done", "seq": 4},
                       {"t": "farside/t2", "at": 102, "kind": [], "seq": 5},
                       {"t": "not/a/terminal", "at": 102, "kind": "done", "seq": 6}]
            input_json = json.dumps({"hermesEvents": entries + entries,
                                     "hermesTerms": {"farside/t2": {"space": "Project", "tab": "Build", "cwd": "private"}}})
            cmd = [sys.executable, str(Path(__file__).with_name("chronicle.py")), input_json]
            env = dict(os.environ, CHRONICLE_STORE=d, USAGI_CHRONICLE_STORE=d)
            first = subprocess.check_output(cmd, env=env, text=True)
            self.assertEqual([e["kind"] for e in json.loads(first)["events"]], ["start", "done"])
            state.unlink()  # simulate restart between flushing the journal and saving state
            second = subprocess.check_output(cmd, env=env, text=True)
            self.assertEqual(json.loads(second)["events"], [])
            raw = journal.read_text(encoding="utf-8")
            rows = [json.loads(line) for line in raw.splitlines()]
            self.assertEqual(rows[0], prior)
            self.assertEqual([(e["t"], e["kind"], e["space"]) for e in rows[1:]],
                             [("farside/t2", "start", "Project"), ("farside/t2", "done", "Project")])
            self.assertNotIn("private", raw)


if __name__ == "__main__":
    unittest.main()
