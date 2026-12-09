from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import threading
import unittest

from usagi_hermes_log import FollowRecorder
from usagi_hermes_log.follow import change_auto, auto_state, auto_cutoff, auto_disabled_at, conversation_tag, deliver

MOD = Path(__file__).resolve().parent
SID = '20261209_123456_abcdef'
SECRET = 'fixture-private-text'


class FollowTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.profile = self.root / 'profile'
        self.profile.mkdir()
        self.store = self.root / 'cache'
        self.now = 1760000000000
        with closing(sqlite3.connect(self.profile / 'state.db')) as db, db:
            db.execute('CREATE TABLE sessions(id TEXT PRIMARY KEY, started_at REAL, source TEXT, parent_session_id TEXT)')
            db.execute('INSERT INTO sessions VALUES (?,101,?,NULL)', (SID, 'cli'))
        self.rec = FollowRecorder(lambda: self.profile, clock=lambda: self.now)

    def begin(self, turn='turn-one', session=SID, platform='cli', **extra):
        self.rec.begin(session_id=session, turn_id=turn, platform=platform, user_message=SECRET, **extra)

    def end(self, turn='turn-one', session=SID, **extra):
        self.now += 2600
        self.rec.end(session_id=session, turn_id=turn, assistant_response=SECRET, **{'completed': True, **extra})

    def collect(self, profile=None):
        return json.loads(subprocess.check_output([
            sys.executable, str(MOD / 'chronicle.py'), '{}',
        ], env={**os.environ, 'HERMES_HOME': str(profile or self.profile), 'CHRONICLE_STORE': str(self.store)}, text=True))

    def journal(self):
        path = self.store / 'journal.jsonl'
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []

    def test_named_completion_reaches_real_chronicle_once_without_text(self):
        change_auto(self.profile, True, now=100)
        self.begin()
        self.end()
        result = self.collect()
        event, = self.journal()
        self.assertEqual(event['source'], 'hermes')
        self.assertEqual(event['scope'], 'conversation')
        self.assertEqual(event['conversation'], conversation_tag(self.profile, SID))
        self.assertEqual(event['kind'], 'done')
        self.assertEqual(event['duration_ms'], 2600)
        self.assertNotIn('t', event)
        self.assertNotIn('prompt', event)
        self.assertNotIn('reply', event)
        self.assertNotIn(SID, json.dumps(event))
        self.assertEqual(result['events'], [])  # no duplicate in the terminal report/state
        self.assertTrue(result['followChanged'])
        self.assertFalse(self.collect()['followChanged'])
        self.assertEqual(self.journal(), [event])
        for file in self.root.rglob('*'):
            if file.is_file():
                self.assertNotIn(SECRET.encode(), file.read_bytes())

    def test_follow_generation_and_interruption_are_exact(self):
        self.begin('before')
        change_auto(self.profile, True, now=100)
        self.end('before')
        self.begin('during')
        change_auto(self.profile, False)
        change_auto(self.profile, True, now=100)
        self.end('during')
        self.begin('interrupt')
        self.end('interrupt', interrupted=True)
        self.begin('failure')
        self.end('failure', failed=True)
        self.begin('remote', platform='telegram')
        self.end('remote')
        self.begin('child', parent_session_id='parent')
        self.end('child')
        self.begin('other', session='other-session')
        self.end('other', session='other-session')
        self.collect()
        self.assertEqual(self.journal(), [])

    def test_failed_append_retries_without_ack_and_profiles_do_not_mix(self):
        other = self.root / 'other-profile'
        other.mkdir()
        change_auto(self.profile, True, now=100)
        self.begin()
        self.end()
        self.collect(other)
        self.assertEqual(self.journal(), [])
        blocked = self.store / 'journal.jsonl'
        blocked.mkdir()
        self.assertFalse(self.collect()['followChanged'])
        blocked.rmdir()
        self.assertTrue(self.collect()['followChanged'])
        self.assertEqual(len(self.journal()), 1)

    def test_replayed_hook_id_is_not_written_again_after_import(self):
        change_auto(self.profile, True, now=100)
        self.begin()
        self.end()
        self.collect()
        self.begin()
        self.end()
        self.assertFalse(self.collect()['followChanged'])
        self.assertEqual(len(self.journal()), 1)


    def test_slow_journal_does_not_block_consent_or_lose_a_completion(self):
        change_auto(self.profile, True, now=100)
        self.begin('first')
        self.end('first')
        entered = threading.Event()
        release = threading.Event()
        batches = []
        delivered = []

        def write(batch):
            batches.append(batch)
            entered.set()
            return release.wait(5)

        reader = threading.Thread(target=lambda: delivered.append(deliver(self.profile, write)))
        reader.start()
        try:
            self.assertTrue(entered.wait(5))
            self.begin('second')
            self.end('second')
            change_auto(self.profile, False)
            self.assertFalse(deliver(self.profile, lambda batch: self.fail('overlapping reader imported the same batch')))
        finally:
            release.set()
            reader.join(5)

        self.assertEqual(delivered, [True])
        self.assertTrue(deliver(self.profile, lambda batch: batches.append(batch) or True))
        first, second = (batch[0]['id'] for batch in batches if len(batch) == 1)
        self.assertNotEqual(first, second)
        self.assertFalse(deliver(self.profile, lambda batch: self.fail('acknowledged row was replayed')))

    def test_hermes_veto_is_not_a_completed_quest(self):
        change_auto(self.profile, True, now=100)
        self.begin()
        self.end(turn_exit_reason='blocked_by_plugin_pre_llm_call')
        self.assertFalse(self.collect()['followChanged'])
        self.assertEqual(self.journal(), [])

    def test_uninitialized_store_does_not_prevent_toggling(self):
        db = self.profile / 'usagi-adventure/follows-v1.sqlite3'
        change_auto(self.profile, False)  # A missing directory is already unfollowed.
        db.parent.mkdir(exist_ok=True)
        db.touch()  # A crash can leave the empty inode before the first schema commit.
        self.assertFalse(auto_state(self.profile))
        change_auto(self.profile, False)
        change_auto(self.profile, True, now=100)
        self.assertTrue(auto_state(self.profile))

    def test_legacy_auto_setting_migrates_and_retains_first_enable_cutoff(self):
        db_path = self.profile / 'usagi-adventure/follows-v1.sqlite3'
        db_path.parent.mkdir()
        with closing(sqlite3.connect(db_path)) as db, db:
            db.execute('CREATE TABLE auto_capture (id INTEGER PRIMARY KEY, generation TEXT NOT NULL, enabled_at REAL NOT NULL)')
            db.execute('INSERT INTO auto_capture VALUES (1, ?, ?)', ('old-generation', 42.0))
        self.assertTrue(auto_state(self.profile))  # Old two-column schema defaults to enabled.
        self.assertEqual(auto_cutoff(self.profile), 42.0)
        change_auto(self.profile, False)
        self.assertFalse(auto_state(self.profile))
        self.assertEqual(auto_cutoff(self.profile), 42.0)
        change_auto(self.profile, True, now=100.0)
        self.assertTrue(auto_state(self.profile))
        self.assertEqual(auto_cutoff(self.profile), 42.0)

    def test_enabled_legacy_store_records_turn_before_settings_migrate_it(self):
        db_path = self.profile / 'usagi-adventure/follows-v1.sqlite3'
        db_path.parent.mkdir()
        with closing(sqlite3.connect(db_path)) as db, db:
            db.execute('CREATE TABLE auto_capture (id INTEGER PRIMARY KEY, generation TEXT NOT NULL, enabled_at REAL NOT NULL)')
            db.execute('INSERT INTO auto_capture VALUES (1, ?, ?)', ('old-generation', 100.0))
            db.execute('CREATE TABLE completions (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, tag TEXT NOT NULL, ended INTEGER NOT NULL, duration INTEGER NOT NULL, sent INTEGER DEFAULT 0, prompt TEXT, reply TEXT)')
        self.assertTrue(auto_state(self.profile))
        self.begin('legacy-upgrade')
        self.end('legacy-upgrade')
        with closing(sqlite3.connect(db_path)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM completions').fetchone()[0], 1)

    def test_preview_opt_in_migrates_store_and_delivers_sanitized_pair_once(self):
        legacy = self.profile / 'usagi-adventure/follows-v1.sqlite3'
        legacy.parent.mkdir()
        with closing(sqlite3.connect(legacy)) as db, db:
            db.execute('CREATE TABLE follows (session TEXT PRIMARY KEY, generation TEXT NOT NULL)')
            db.execute('INSERT INTO follows VALUES (?,?)', (SID, 'preview-old-choice'))
            db.execute('CREATE TABLE completions (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, tag TEXT NOT NULL, ended INTEGER NOT NULL, duration INTEGER NOT NULL, sent INTEGER DEFAULT 0)')
        self.assertFalse(auto_state(self.profile))
        self.rec = FollowRecorder(lambda: self.profile, clock=lambda: self.now,
                                  redact=lambda text: text.replace(SECRET, '[redacted]'))
        change_auto(self.profile, True, now=100)
        self.rec.begin(session_id=SID, turn_id='preview', platform='cli', user_message=SECRET + ' p' * 100)
        self.rec.reply(session_id=SID, turn_id='preview', assistant_response=SECRET + ' r' * 100)
        self.end('preview')
        self.assertTrue(self.collect()['followChanged'])
        self.assertFalse(self.collect()['followChanged'])
        event, = self.journal()
        for field, cap in [('prompt', 90), ('reply', 110)]:
            self.assertTrue(event[field].startswith('[redacted]'))
            self.assertLessEqual(len(event[field]), cap)
        with closing(sqlite3.connect(self.profile / 'usagi-adventure/follows-v1.sqlite3')) as db:
            self.assertEqual(db.execute('SELECT prompt, reply FROM completions').fetchall(), [(None, None)])
        for file in self.root.rglob('*'):
            if file.is_file():
                self.assertNotIn(SECRET.encode(), file.read_bytes())

    def test_preview_mode_change_and_unsuccessful_turns_do_not_leak(self):
        change_auto(self.profile, True, now=100)
        self.begin('switch')
        self.rec.reply(session_id=SID, turn_id='switch', assistant_response=SECRET)
        change_auto(self.profile, False)
        self.end('switch')
        self.begin('off')
        self.rec.reply(session_id=SID, turn_id='off', assistant_response=SECRET)
        self.end('off')
        change_auto(self.profile, True, now=100)
        for turn, flags in [('cancel', {'interrupted': True}), ('veto', {'turn_exit_reason': 'blocked_by_plugin_pre_llm_call'})]:
            self.begin(turn)
            self.rec.reply(session_id=SID, turn_id=turn, assistant_response=SECRET)
            self.end(turn, **flags)
        self.collect()
        self.assertEqual(self.journal(), [])
        for file in self.root.rglob('*'):
            if file.is_file():
                self.assertNotIn(SECRET.encode(), file.read_bytes())

    def test_global_switch_tracks_only_new_local_conversations_and_stops_inflight(self):
        old, new, branch, remote = 'old', 'new', 'branch', 'remote'
        with closing(sqlite3.connect(self.profile / 'state.db')) as db, db:
            db.executemany('INSERT INTO sessions VALUES (?,?,?,?)', [
                (old, 99, 'cli', None), (new, 101, 'cli', None),
                (branch, 101, 'cli', old), (remote, 101, 'telegram', None),
            ])
        self.rec = FollowRecorder(lambda: self.profile, clock=lambda: self.now, redact=lambda t: t)
        self.assertFalse(auto_state(self.profile))
        change_auto(self.profile, True, now=100)
        change_auto(self.profile, True, now=150)  # Idempotent enable does not move the cutoff.
        self.assertTrue(auto_state(self.profile))
        first_cutoff = auto_cutoff(self.profile)
        for sid in (old, new, branch, remote):
            self.begin('first', session=sid)
            self.rec.reply(session_id=sid, turn_id='first', assistant_response='new reply')
            self.end('first', session=sid)
        self.begin('second', session=new)
        change_auto(self.profile, False, now=175)
        disabled_at = auto_disabled_at(self.profile)
        self.assertEqual(disabled_at, 175)
        change_auto(self.profile, True, now=200)
        self.assertEqual(auto_cutoff(self.profile), first_cutoff)
        self.assertIsNone(auto_disabled_at(self.profile))
        self.end('second', session=new)
        self.collect()
        event, = self.journal()
        self.assertEqual(event['conversation'], conversation_tag(self.profile, new))
        self.assertEqual((event['prompt'], event['reply']), (SECRET, 'new reply'))

    def test_recovery_after_journal_append_before_ack_repairs_missing_newline(self):
        change_auto(self.profile, True, now=100)
        self.begin()
        self.end()
        self.collect()
        event, = self.journal()
        with closing(sqlite3.connect(self.profile / 'usagi-adventure/follows-v1.sqlite3')) as db, db:
            db.execute('UPDATE completions SET sent=0')
        journal = self.store / 'journal.jsonl'
        journal.write_text(json.dumps(event))  # valid final row, interrupted before its trailing newline
        self.assertTrue(self.collect()['followChanged'])
        self.assertTrue(journal.read_bytes().endswith(b'\n'))
        self.assertEqual(self.journal(), [event])


if __name__ == '__main__':
    unittest.main()
