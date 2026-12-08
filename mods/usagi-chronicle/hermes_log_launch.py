"""Launch Hermes with a fresh Usagi binding in this local Herdr terminal."""
import argparse
import json
import os
import secrets
import shutil
import subprocess
import sys
import time
from contextlib import ExitStack
from pathlib import Path

from hermes_events import hc_path
from usagi_hermes_log.wire import default_store, ENV, LABEL, MAX_AGE, TERMINAL, launch_binding, prune, retire, spool, valid_token


def menu_previews(path):
    """Respect a saved opt-out even before the layout publishes shared prefs."""
    try:
        with path.open("r", encoding="utf-8-sig") as file:
            settings = json.loads(file.read((1 << 20) + 1))
    except FileNotFoundError:
        return True  # Fresh install, no preferences saved yet.
    except (OSError, ValueError, RecursionError):
        return False
    prefs = settings.get("usagi", {}) if isinstance(settings, dict) else None
    return isinstance(prefs, dict) and prefs.get("hermesLogPreviews", True) is True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--previews", action=argparse.BooleanOptionalAction, default=False,
                        help="save short local prompt/reply previews")
    parser.add_argument("--core", default="", help="path to hc or herdr-core, if not on PATH")
    parser.add_argument("--menu-settings", type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    address = os.environ.get("HC_TERMINAL_ID", "")
    token = ""
    owned = None
    core = ""
    env = dict(os.environ)
    env.pop(ENV, None)  # Never reuse a binding inherited from a parent session.
    def owns_label(record):
        labels = record.get("labels") if isinstance(record, dict) else None
        return isinstance(labels, dict) and record.get("address") == address and labels.get(LABEL) == token

    def label(value):
        return json.loads(subprocess.check_output([core, "label", address, f"{LABEL}={value}", "--json"],
                                                  timeout=5, stdin=subprocess.DEVNULL))
    try:
        with ExitStack() as lease:
            try:
                if not TERMINAL.fullmatch(address):
                    raise ValueError("no local Herdr terminal")
                previews = args.previews and (args.menu_settings is None or menu_previews(args.menu_settings))
                token = ("previews-" if previews else "summary-") + secrets.token_hex(16)
                folder = spool(default_store(), token)
                core = hc_path(args.core)
                folder.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                folder.mkdir(mode=0o700, exist_ok=False)
                owned = folder
                lease.enter_context(launch_binding(folder, address))
                record = label(token)
                if not owns_label(record):
                    raise ValueError("binding not acknowledged")
                env[ENV] = token
            except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
                lease.close()
                print(f"Hermes Adventure Log details unavailable: {exc}", file=sys.stderr)
            child = subprocess.Popen([shutil.which("hermes") or "hermes"], env=env)
            # Ctrl+C goes to the terminal's foreground group. Hermes owns that
            # interrupt; subprocess.call would kill it when our wait is interrupted.
            while True:
                try:
                    return child.wait()
                except KeyboardInterrupt:
                    continue
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        print(f"Cannot start Hermes: {exc}", file=sys.stderr)
        return 1
    finally:
        if owned is not None:
            # Revoke writes before clearing the label. A collector that saw the
            # completion uses the captured label, not this terminal's new state.
            try:
                record = json.loads(subprocess.check_output([core, "get", address, "--json"], timeout=5,
                                                           stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
                if owns_label(record):
                    label("")
            except (OSError, ValueError, subprocess.SubprocessError):
                pass
            try:
                retire(owned)
                cutoff = time.time() - MAX_AGE
                for path in owned.parent.iterdir():
                    if not valid_token(path.name) or path.is_symlink() or not path.is_dir():
                        continue
                    try:
                        old = path.stat().st_mtime < cutoff
                        prune(path)
                        if old:
                            retire(path)
                    except OSError:
                        continue
            except OSError:
                pass


if __name__ == "__main__":
    sys.exit(main())
