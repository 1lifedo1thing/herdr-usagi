import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import Mock, patch

import hermes_log_launch as launcher
from usagi_hermes_log import Recorder
from usagi_hermes_log.wire import MAX_AGE, launch_binding, live_terminal, spool

MOD = Path(__file__).resolve().parent
TOKEN = 'summary-' + 'a' * 32
PREVIEWS = 'previews-' + 'b' * 32


class HermesDetailTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Path(tmp.name)
        for token in (TOKEN, PREVIEWS):
            folder = spool(self.store, token)
            folder.mkdir(parents=True)
            lease = launch_binding(folder, 't2')
            lease.__enter__()
            self.addCleanup(lease.__exit__, None, None, None)
        self.base = int(time.time() * 1000) - 10_000
        self.time = self.base + 1100
        self.key = {'session_id': 'session-a', 'turn_id': 'turn-one'}
        self.token = TOKEN
        self.rec = Recorder(self.store, lambda: self.token, self.preview, lambda: self.time)

    @staticmethod
    def preview(text):
        return text.replace('secret-value', '[redacted]')

    def turn(self, token=TOKEN):
        self.token = token
        self.time = self.base + 1100
        self.rec.begin(**self.key, platform='tui', user_message='prompt secret-value')
        self.rec.tool(**self.key, tool_call_id='1', tool_name='terminal', args={'command': 'node --test fixture.mjs'},
                      result='{"output":"# pass 3\\n# fail 0\\nRAW OUTPUT","exit_code":0,"error":null}')
        self.rec.tool(**self.key, tool_call_id='1', tool_name='terminal', args={'command': 'node --test fixture.mjs'},
                      result='{"exit_code":0}')  # replay must not count twice
        self.rec.tool(**self.key, tool_call_id='2', tool_name='patch', args={'path': 'SECRET/PATH'},
                      result={'success': True, 'files_modified': ['SECRET/PATH']})
        self.rec.tool(**{**self.key, 'session_id': 'other-session'}, tool_call_id='3', tool_name='patch',
                      args={}, result={'success': True})
        self.rec.reply(**self.key, assistant_response='reply secret-value ' + 'x' * 500)
        self.time = self.base + 1900
        self.rec.end(**self.key, completed=True, failed=False, interrupted=False)

    def collect(self, rows, terms):
        return json.loads(subprocess.check_output([
            sys.executable, str(MOD / 'chronicle.py'), json.dumps({'hermesEvents': rows, 'hermesTerms': terms}),
        ], env={**os.environ, 'CHRONICLE_STORE': str(self.store)}, text=True))

    def test_verified_outcomes_enrich_only_the_matched_local_turn(self):
        self.turn()
        row = {'t': 't2', 'at': self.base + 2000, 'kind': 'done', 'seq': 4, 'duration_ms': 1000, 'detail': TOKEN}
        result = self.collect([row, {**row, 't': 'other/t2'}, {**row, 't': 't3'}, {**row, 'at': self.base + 5000}], {})
        done, remote, wrong_local, stale = result['events']
        self.assertEqual(done['outcomes'], {'edits': 1, 'tests_ok': 1, 'passed': 3})
        for event in (remote, wrong_local, stale):
            self.assertNotIn('outcomes', event)
        for path in self.store.rglob('*.json*'):
            data = path.read_text(encoding='utf-8')
            for private in ('RAW OUTPUT', 'SECRET/PATH', 'secret-value', 'node --test', 'session-a'):
                self.assertNotIn(private, data)
        self.assertEqual(self.collect([row], {})['events'], [])

    def test_only_opt_in_redacted_bounded_previews_reach_the_journal(self):
        self.turn(PREVIEWS)
        row = {'t': 't2', 'at': self.base + 2000, 'kind': 'done', 'seq': 4, 'duration_ms': 1000, 'detail': PREVIEWS}
        result = self.collect([row], {})
        event, = [json.loads(s) for s in (self.store / 'journal.jsonl').read_text(encoding='utf-8').splitlines()]
        self.assertEqual(event['prompt'], 'prompt [redacted]')
        self.assertTrue(event['reply'].startswith('reply [redacted] '))
        self.assertEqual(len(event['reply']), 110)
        self.assertNotIn('prompt', result['events'][0])
        self.assertNotIn('reply [redacted]', (self.store / 'chronicle-state.json').read_text(encoding='utf-8'))

    def test_no_pending_or_cancelled_turn_is_published(self):
        self.rec.begin(**self.key, platform='cli', user_message='prompt')
        for n, args, result, status in (
            (1, {'command': 'pytest'}, {'exit_code': None}, 'ok'),
            (2, {'command': 'pytest'}, {'exit_code': 1}, 'blocked'),
            (3, {'command': 'echo pytest'}, {'exit_code': 0}, 'ok'),
            (4, {'command': 'pytest && echo done'}, {'exit_code': 0}, 'ok'),
        ):
            self.rec.tool(**self.key, tool_call_id=str(n), tool_name='terminal', args=args, result=result, status=status)
        self.rec.end(**self.key, completed=True, failed=False, interrupted=False)
        self.assertEqual(list(spool(self.store, TOKEN).glob('*.json')), [])
        self.rec.begin(**self.key, platform='cli', user_message='prompt')
        self.rec.tool(**self.key, tool_call_id='1', tool_name='terminal', args={'command': 'make'}, result={'exit_code': 1})
        self.rec.end(**self.key, completed=False, failed=False, interrupted=True)
        self.assertEqual(list(spool(self.store, TOKEN).glob('*.json')), [])

    def test_no_mapping_without_an_observed_turn_or_with_ambiguity(self):
        self.turn()
        self.key = {**self.key, 'turn_id': 'turn-two'}
        self.turn()
        row = {'t': 't2', 'at': self.base + 2000, 'kind': 'done', 'seq': 4, 'duration_ms': 1000, 'detail': TOKEN}
        events = self.collect([row, {**row, 'at': self.base + 2001, 'duration_ms': None}], {})['events']
        self.assertEqual(len(events), 2)
        self.assertTrue(all('outcomes' not in e for e in events))

    def test_post_exit_resume_does_not_publish_but_old_completion_survives(self):
        captured = {}
        def core(argv, **_):
            if argv[1] == 'label':
                captured['label'] = argv[3].split('=', 1)[1]
            return json.dumps({'address': 't2', 'labels': {'usagi.hermes-log': captured.get('label')}})

        def hermes(_argv, *, env):
            captured['token'] = env['USAGI_HERMES_LOG']
            self.turn(captured['token'])
            child = Mock()
            child.wait.side_effect = [KeyboardInterrupt, 0]
            captured['child'] = child
            return child

        with patch.object(sys, 'argv', ['launcher', '--previews']), patch.dict(os.environ, {'HC_TERMINAL_ID': 't2'}), \
             patch.object(launcher, 'default_store', return_value=self.store), patch.object(launcher, 'hc_path', return_value='hc'), \
             patch.object(launcher.subprocess, 'check_output', side_effect=core), patch.object(launcher.subprocess, 'Popen', side_effect=hermes):
            self.assertEqual(launcher.main(), 0)
        self.assertEqual(captured['child'].wait.call_count, 2)
        captured['child'].kill.assert_not_called()
        token = captured['token']
        self.assertTrue(token.startswith('previews-'))
        folder = spool(self.store, token)
        before = set(folder.glob('*.json'))
        self.assertEqual(len(before), 1)
        self.key = {**self.key, 'turn_id': 'resumed-elsewhere'}
        self.turn(token)  # Shared gateway retained the session's launch-time token.
        self.assertEqual(set(folder.glob('*.json')), before)
        self.assertEqual(captured['label'], '')
        row = {'t': 't2', 'at': self.base + 2000, 'kind': 'done', 'seq': 4, 'duration_ms': 1000, 'detail': token}
        result = self.collect([row], {})
        self.assertEqual(result['events'][0]['outcomes']['edits'], 1)

    def test_manual_default_and_no_previews_pass_an_outcomes_only_binding(self):
        def core(argv, **_):
            token = argv[3].split('=', 1)[1] if argv[1] == 'label' else ''
            return json.dumps({'address': 't2', 'labels': {'usagi.hermes-log': token}})

        for flags in ([], ['--no-previews']):
            with self.subTest(flags=flags), patch.object(sys, 'argv', ['launcher', *flags]), \
                 patch.dict(os.environ, {'HC_TERMINAL_ID': 't2'}), patch.object(launcher, 'default_store', return_value=self.store), \
                 patch.object(launcher, 'hc_path', return_value='hc'), patch.object(launcher.subprocess, 'check_output', side_effect=core), \
                 patch.object(launcher.subprocess, 'Popen') as child:
                child.return_value.wait.return_value = 0
                self.assertEqual(launcher.main(), 0)
                self.assertTrue(child.call_args.kwargs['env']['USAGI_HERMES_LOG'].startswith('summary-'))

    def test_unavailable_core_binding_does_not_block_hermes(self):
        with patch.object(sys, 'argv', ['launcher']), patch.dict(os.environ, {'HC_TERMINAL_ID': 't2', 'USAGI_HERMES_LOG': PREVIEWS}), \
             patch.object(launcher, 'default_store', return_value=self.store), patch.object(launcher, 'hc_path', return_value='hc'), \
             patch.object(launcher.subprocess, 'check_output', side_effect=FileNotFoundError('fixture Core')), \
             patch.object(launcher.subprocess, 'Popen') as child, patch.object(sys, 'stderr'):
            child.return_value.wait.return_value = 17
            self.assertEqual(launcher.main(), 17)
        self.assertNotIn('USAGI_HERMES_LOG', child.call_args.kwargs['env'])

    def test_missing_or_remote_terminal_still_starts_hermes_without_binding(self):
        for address in ('', 'remote/t2'):
            with self.subTest(address=address), patch.object(sys, 'argv', ['launcher', '--previews']), \
                 patch.dict(os.environ, {'HC_TERMINAL_ID': address, 'USAGI_HERMES_LOG': PREVIEWS}), \
                 patch.object(launcher, 'hc_path') as core, patch.object(launcher.subprocess, 'Popen') as child, patch.object(sys, 'stderr'):
                child.return_value.wait.return_value = 17
                self.assertEqual(launcher.main(), 17)
                core.assert_not_called()
                self.assertNotIn('USAGI_HERMES_LOG', child.call_args.kwargs['env'])

    def test_unresolvable_spool_home_still_starts_hermes(self):
        with patch.object(sys, 'argv', ['launcher', '--previews']), patch.dict(os.environ, {'HC_TERMINAL_ID': 't2'}), \
             patch.object(launcher, 'default_store', side_effect=RuntimeError('cannot determine home')), \
             patch.object(launcher, 'hc_path', return_value='hc'), patch.object(launcher.subprocess, 'Popen') as child, patch.object(sys, 'stderr'):
            child.return_value.wait.return_value = 17
            self.assertEqual(launcher.main(), 17)
            self.assertNotIn('USAGI_HERMES_LOG', child.call_args.kwargs['env'])

    def test_menu_reads_persisted_opt_out_before_creating_a_binding(self):
        settings = self.store / 'settings.json'

        def core(argv, **_):
            token = argv[3].split('=', 1)[1] if argv[1] == 'label' else ''
            return json.dumps({'address': 't2', 'labels': {'usagi.hermes-log': token}})

        for text, mode in ((None, 'previews'), ('{}', 'previews'), ('{"usagi":{"hermesLogPreviews":true}}', 'previews'),
                           ('{"usagi":{"hermesLogPreviews":false}}', 'summary'), ('{"usagi":', 'summary')):
            if text is not None:
                settings.write_text(text, encoding='utf-8')
            with self.subTest(text=text), patch.object(sys, 'argv', ['launcher', '--previews', '--menu-settings', str(settings)]), \
                 patch.dict(os.environ, {'HC_TERMINAL_ID': 't2'}), patch.object(launcher, 'default_store', return_value=self.store), \
                 patch.object(launcher, 'hc_path', return_value='hc'), patch.object(launcher.subprocess, 'check_output', side_effect=core), \
                 patch.object(launcher.subprocess, 'Popen') as child:
                child.return_value.wait.return_value = 0
                self.assertEqual(launcher.main(), 0)
                self.assertTrue(child.call_args.kwargs['env']['USAGI_HERMES_LOG'].startswith(mode + '-'))

    def test_killed_launcher_no_longer_grants_publish_access(self):
        token = 'previews-' + 'c' * 32
        folder = spool(self.store, token)
        folder.mkdir()
        code = ('import sys; from pathlib import Path\n'
                'from usagi_hermes_log.wire import launch_binding\n'
                'with launch_binding(Path(sys.argv[1]), "t2"):\n'
                ' print("ready", flush=True); sys.stdin.read()\n')
        with subprocess.Popen([sys.executable, '-c', code, str(folder)], cwd=MOD, stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, text=True) as child:
            try:
                assert child.stdout is not None
                self.assertEqual(child.stdout.readline(), 'ready\n')
                self.assertEqual(live_terminal(folder), 't2')
            finally:
                child.kill()
                child.wait(timeout=5)
        self.assertIsNone(live_terminal(folder))
        self.turn(token)
        self.assertEqual(list(folder.glob('*.json')), [])

    def test_failed_launch_cleans_its_binding_and_old_abandoned_spools(self):
        abandoned = spool(self.store, 'summary-' + 'd' * 32)
        abandoned.mkdir()
        (abandoned / ('1' * 32)).touch()
        old = time.time() - MAX_AGE - 2
        for p in (*abandoned.iterdir(), abandoned):
            os.utime(p, (old, old))
        label = None
        def core(argv, **_):
            nonlocal label
            if argv[1] == 'label':
                label = argv[3].split('=', 1)[1]
            return json.dumps({'address': 't2', 'labels': {'usagi.hermes-log': label}})

        with patch.object(sys, 'argv', ['launcher']), patch.dict(os.environ, {'HC_TERMINAL_ID': 't2'}), \
             patch.object(launcher, 'default_store', return_value=self.store), patch.object(launcher, 'hc_path', return_value='hc'), \
             patch.object(launcher.subprocess, 'check_output', side_effect=core), \
             patch.object(launcher.subprocess, 'Popen', side_effect=FileNotFoundError('fixture executable')), \
             patch.object(sys, 'stderr'):
            self.assertEqual(launcher.main(), 1)
        self.assertEqual(label, '')
        self.assertEqual(set(abandoned.parent.iterdir()), {spool(self.store, TOKEN), spool(self.store, PREVIEWS)})

    @unittest.skipUnless(os.name == 'posix', 'POSIX shared-lock fixture')
    def test_concurrent_probe_is_not_a_live_launcher(self):
        import fcntl
        folder = spool(self.store, 'summary-' + 'e' * 32)
        folder.mkdir()
        with launch_binding(folder, 't2'):
            self.assertEqual(live_terminal(folder), 't2')
        with (folder / 'owner').open('rb') as probe:
            fcntl.flock(probe, fcntl.LOCK_SH | fcntl.LOCK_NB)
            self.assertIsNone(live_terminal(folder))


if __name__ == '__main__':
    unittest.main()
