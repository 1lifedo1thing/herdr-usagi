# Source in Bash or Zsh to opt in. `command hermes` bypasses this function.
hermes() {
    # Leave explicit flags (including resume) and non-interactive commands alone.
    if [ "$#" -ne 0 ] || [ ! -t 0 ] || [ ! -t 1 ]; then
        command hermes "$@"
        return
    fi
    case $- in
        *i*) ;;
        *) command hermes; return ;;
    esac
    local terminal="${HC_TERMINAL_ID:-}"
    case $terminal in
        ''|*[!a-zA-Z0-9_-]*) command hermes; return ;;
    esac
    if [ "${#terminal}" -gt 32 ]; then command hermes; return; fi

    local app="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}"
    local launcher="$app/mods/usagi-chronicle/hermes_log_launch.py"
    local python="$app/.usagi-python/bin/python"
    if [ -f "$launcher" ] && [ -r "$launcher" ]; then
        if [ -x "$python" ]; then
            "$python" "$launcher" --previews --menu-settings "$app/settings.json"
            return
        elif python=$(type -P python3 2>/dev/null) || python=$(whence -p python3 2>/dev/null); then
            "$python" "$launcher" --previews --menu-settings "$app/settings.json"
            return
        fi
    fi
    command hermes
}
