# Source in Fish to opt in. `command hermes` bypasses this function.
function hermes
    # Leave explicit flags (including resume) and non-interactive commands alone.
    if not status is-interactive; or not test -t 0; or not test -t 1; or set -q argv[1]; or not string match -qr '\A[a-zA-Z0-9_-]{1,32}\z' -- "$HC_TERMINAL_ID"
        command hermes $argv
        return
    end

    set -l app "$HERDR_APP_HOME"
    if test -z "$app"
        set -l config "$XDG_CONFIG_HOME"
        if test -z "$config"
            set config "$HOME/.config"
        end
        set app "$config/herdr-app"
    end
    set -l launcher "$app/mods/usagi-chronicle/hermes_log_launch.py"
    set -l python "$app/.usagi-python/bin/python"
    if test -f "$launcher"; and test -r "$launcher"
        if test -x "$python"
            "$python" "$launcher" --previews --menu-settings "$app/settings.json"
            return
        else if command -q python3
            command python3 "$launcher" --previews --menu-settings "$app/settings.json"
            return
        end
    end
    command hermes
end
