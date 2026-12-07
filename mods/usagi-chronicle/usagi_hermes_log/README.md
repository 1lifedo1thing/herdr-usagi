# Hermes Adventure Log observer

1. Copy this folder into the active Hermes profile's `plugins/` directory as `usagi-hermes-log`.
2. In that profile, run `hermes plugins enable usagi-hermes-log`. The observer needs in-process plugin mode.
3. Add `USAGI_HERMES_LOG` to `terminal.client_env_passthrough` without removing existing entries. If the list is empty: `hermes config set terminal.client_env_passthrough '["USAGI_HERMES_LOG"]'`.

Start a new local Hermes session from Usagi's `+` menu. The observer does not read transcripts or backfill older activity. Unbound sessions, including older sessions resumed without a binding and remote sessions, show status only.

Short prompt and reply excerpts stay in the local journal. Hermes redacts recognized credentials but other private text can remain. Turn off previews for future launches from the menu or the opt-in function below in Usagi Settings → Hooks. This does not erase past entries or change already-running sessions.

## Optional: start Hermes from a shell

Herdr Core reports Hermes activity but does not expose the conversation identity for a plain launch through its terminal API. The shell function is a workaround for that: it uses the same launcher as the `+` menu to bind a new session to its local tab. It does not change either program or edit your shell profile.

With the observer set up, source the file from the installed `mods/usagi-chronicle` folder in a Herdr tab. If your app directory isn't the default below, use its path in the source command and set `HERDR_APP_HOME` to that same app directory in your shell (`export HERDR_APP_HOME=/path` in Bash/Zsh, `set -gx HERDR_APP_HOME /path` in Fish, or `$env:HERDR_APP_HOME = 'C:\path'` in PowerShell). The function reads previews from that directory's `settings.json`.

```bash
# Bash or Zsh (macOS/Linux)
. "$HOME/.config/herdr-app/mods/usagi-chronicle/hermes-shell.sh"
```

```fish
# Fish (macOS/Linux)
source "$HOME/.config/herdr-app/mods/usagi-chronicle/hermes-shell.fish"
```

```powershell
# PowerShell (Windows/macOS/Linux)
. "$HOME/.config/herdr-app/mods/usagi-chronicle/hermes-shell.ps1"
```

Then type `hermes` with no arguments. `hermes -c`, `hermes --resume …`, and any other arguments still go to the regular command; the function does not add rich logging to resumed sessions. Outside Herdr the regular command is used. Bash, Zsh and Fish users can bypass it with `command hermes`; in PowerShell, invoke the installed Hermes executable or shim by its full path. Close the shell to undo the change, or add the source line to your shell profile to keep it. If you already define `hermes` in your profile, use the one-off command below instead of replacing your definition.

For a one-off launch without the function, run `python3 /path/to/hermes_log_launch.py` (`python` on native Windows) in a local Herdr tab. That records outcomes without excerpts unless you pass `--previews`. Python 3.9 or later is required.
