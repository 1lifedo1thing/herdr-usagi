"""Local Settings helper for Hermes Quest Log consent. Never starts Hermes."""
import json
import re
import sqlite3
import sys

from usagi_hermes_log.follow import auto_cutoff, auto_disabled_at, auto_state, change_auto, history_profile


def main(args):
    profile = history_profile()
    plugin = profile / 'plugins' / 'usagi-hermes-log'
    try:
        with (plugin / 'plugin.yaml').open(encoding='utf-8') as fh:
            version = re.search(r'^version: (\d+)\.(\d+)\.(\d+)\s*$', fh.read(4096), re.M)
        available = bool((plugin / 'follow.py').is_file() and version and tuple(map(int, version.groups())) >= (0, 4, 0))
    except (OSError, UnicodeError, ValueError):
        available = False
    try:
        if args == ['enable'] or args == ['disable']:
            if args == ['enable'] and not available:
                return 3
            change_auto(profile, args == ['enable'])
        elif args != ['list']:
            return 2
        cutoff = auto_cutoff(profile)
        disabled_at = auto_disabled_at(profile)
        print(json.dumps({'available': available, 'enabled': auto_state(profile),
                          'cutoff': cutoff * 1000 if cutoff is not None else None,
                          'disabledAt': disabled_at * 1000 if disabled_at is not None else None}))
    except (OSError, ValueError, sqlite3.Error):
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
