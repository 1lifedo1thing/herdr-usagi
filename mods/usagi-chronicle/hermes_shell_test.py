"""Exercise the shipped shell functions without loading user profiles or running Hermes."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

MOD = Path(__file__).resolve().parent
UNIX_SHELLS = {
    'bash': ('hermes-shell.sh', ['--noprofile', '--norc'], '. "$USAGI_FIXTURE"; hermes "$@"'),
    'zsh': ('hermes-shell.sh', ['-f'], '. "$USAGI_FIXTURE"; hermes "$@"'),
    'fish': ('hermes-shell.fish', ['--no-config'], 'source "$USAGI_FIXTURE"; hermes $argv'),
}
PS_SCRIPT = "Set-StrictMode -Version Latest; $ErrorActionPreference = 'Stop'; . $env:USAGI_FIXTURE; hermes @args; exit $LASTEXITCODE"


@unittest.skipIf(os.name == 'nt', 'the interactive fixture uses a POSIX PTY')
class HermesShellTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='usagi shell ')
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.receipt = self.home / 'receipt.json'
        self.app = self.home / 'app with spaces'
        self.launcher = self.app / 'mods/usagi-chronicle/hermes_log_launch.py'
        self.launcher.parent.mkdir(parents=True)
        self.launcher.write_text(
            'import json, os, sys\n'
            'with open(os.environ["RECEIPT"], "w") as f: json.dump(["launcher", *sys.argv[1:]], f)\n'
            'raise SystemExit(23)\n', encoding='utf-8')
        bin_dir = self.home / 'bin'
        bin_dir.mkdir()
        # Make both the per-app interpreter and a PATH interpreter available.
        self.private_python = self.app / '.usagi-python/bin/python'
        self.private_python.parent.mkdir(parents=True)
        self.private_python.symlink_to(sys.executable)
        (bin_dir / 'python3').symlink_to(sys.executable)
        hermes = bin_dir / 'hermes'
        hermes.write_text(
            '#!/bin/sh\nexec python3 -c \'import json, os, sys; '
            'json.dump(["hermes", *sys.argv[1:]], open(os.environ["RECEIPT"], "w")); '\
            'sys.exit(23)\' "$@"\n', encoding='utf-8')
        hermes.chmod(0o700)
        self.env = {
            'PATH': f'{bin_dir}{os.pathsep}{os.defpath}', 'HOME': str(self.home), 'TERM': 'dumb',
            'RECEIPT': str(self.receipt), 'HERDR_APP_HOME': str(self.app),
        }

    def dispatch(self, shell, terminal='t1', args=(), tty=True, *, override=None):
        import pty
        exe = shutil.which(shell)
        if exe is None:
            self.skipTest(f'{shell} is not installed')
        if shell == 'pwsh':
            script = MOD / 'hermes-shell.ps1'
            # Use a script file: on PowerShell, -Command can reparse argument text.
            driver = self.home / 'driver.ps1'
            driver.write_text(override or PS_SCRIPT, encoding='utf-8')
            argv = [exe, '-NoProfile', '-NoLogo', '-File', str(driver), *args]
        else:
            file, switches, code = UNIX_SHELLS[shell]
            script = MOD / file
            argv = [exe, *switches, '-ic' if tty else '-c', override or code]
            argv.append('--' if shell == 'fish' else 'fixture')  # Stop flag parsing / set sh argv[0].
            argv.extend(args)
        self.receipt.unlink(missing_ok=True)
        with tempfile.TemporaryFile() as stderr:
            if tty:
                master, slave = pty.openpty()
                try:
                    result = subprocess.run(argv, env={**self.env, 'HC_TERMINAL_ID': terminal,
                                            'USAGI_FIXTURE': str(script)}, stdin=slave, stdout=slave,
                                            stderr=stderr, timeout=15)
                finally:
                    os.close(slave)
                    os.close(master)
            else:
                result = subprocess.run(argv, env={**self.env, 'HC_TERMINAL_ID': terminal,
                                        'USAGI_FIXTURE': str(script)}, stdin=subprocess.DEVNULL,
                                        stdout=subprocess.DEVNULL, stderr=stderr, timeout=15)
            stderr.seek(0)
            self.assertEqual(result.returncode, 23, stderr.read().decode(errors='replace'))
        return json.loads(self.receipt.read_text(encoding='utf-8'))

    def check_dispatch(self, shell):
        routed = ['launcher', '--previews', '--menu-settings', str(self.app / 'settings.json')]
        self.assertEqual(self.dispatch(shell), routed)
        self.assertEqual(self.dispatch(shell, terminal=''), ['hermes'])
        self.assertEqual(self.dispatch(shell, terminal='host/t1'), ['hermes'])
        self.assertEqual(self.dispatch(shell, args=('-c',)), ['hermes', '-c'])
        self.assertEqual(self.dispatch(shell, args=('--resume', 'title with spaces')),
                         ['hermes', '--resume', 'title with spaces'])
        self.assertEqual(self.dispatch(shell, tty=False), ['hermes'])
        self.private_python.unlink()
        self.assertEqual(self.dispatch(shell), routed)
        (self.home / 'bin/python3').unlink()
        self.env['PATH'] = str(self.home / 'bin')
        # Use an independent stand-in: fallback must work even when Python is absent.
        (self.home / 'bin/hermes').write_text(
            '#!/bin/sh\nprintf \'["no python"]\' > "$RECEIPT"\nexit 23\n', encoding='utf-8')
        self.assertEqual(self.dispatch(shell), ['no python'])
        self.launcher.unlink()
        self.assertEqual(self.dispatch(shell), ['no python'])

    def test_bash(self):
        self.check_dispatch('bash')

    def test_zsh(self):
        self.check_dispatch('zsh')

    def test_fish(self):
        self.check_dispatch('fish')

    def test_powershell(self):
        self.check_dispatch('pwsh')

    def test_powershell_forwards_pipeline(self):
        (self.home / 'bin/hermes').write_text(
            '#!/bin/sh\nexec python3 -c \'import json, os, sys; '
            'json.dump([sys.stdin.read(), *sys.argv[1:]], open(os.environ["RECEIPT"], "w")); '
            'sys.exit(23)\' "$@"\n', encoding='utf-8')
        result = self.dispatch('pwsh', args=('-c', 'title with spaces'), tty=False, override=PS_SCRIPT.replace(
            'hermes @args', "'fixture prompt' | hermes @args"))
        self.assertEqual(result, ['fixture prompt\n', '-c', 'title with spaces'])


if __name__ == '__main__':
    unittest.main()
