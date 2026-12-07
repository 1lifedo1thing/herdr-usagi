# Hermes Adventure Log observer

1. Copy this folder into the active Hermes profile's `plugins/` directory as `usagi-hermes-log`.
2. In that profile, run `hermes plugins enable usagi-hermes-log`. The observer needs in-process plugin mode.
3. Add `USAGI_HERMES_LOG` to `terminal.client_env_passthrough` without removing existing entries. If the list is empty: `hermes config set terminal.client_env_passthrough '["USAGI_HERMES_LOG"]'`.

Start a new local Hermes session from Usagi's `+` menu. The observer does not read transcripts or backfill older activity. Unbound sessions, including older sessions resumed without a binding and remote sessions, show status only. For a manual launch from a local Herdr shell, use `python3 /path/to/hermes_log_launch.py` (`python` on native Windows); add `--previews` to include excerpts.

Short prompt and reply excerpts stay in the local journal. Hermes redacts recognized credentials but other private text can remain. Turn off previews for future menu launches in Usagi Settings → Hooks. This does not erase past entries or change already-running sessions.
