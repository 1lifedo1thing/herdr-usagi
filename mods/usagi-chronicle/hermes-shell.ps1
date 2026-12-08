# Dot-source in PowerShell to opt in. The real command remains on PATH.
function hermes {
    # Leave explicit flags (including resume) and redirected commands alone.
    $piped = $MyInvocation.ExpectingInput
    if ($args.Count -eq 0 -and $env:HC_TERMINAL_ID -cmatch '\A[a-zA-Z0-9_-]{1,32}\z' -and
        -not [Console]::IsInputRedirected -and -not [Console]::IsOutputRedirected -and
        -not $piped -and $MyInvocation.PipelineLength -eq 1) {
        $app = $env:HERDR_APP_HOME
        if (-not $app) {
            $config = $env:XDG_CONFIG_HOME
            if (-not $config) { $config = Join-Path $HOME '.config' }
            $app = Join-Path $config 'herdr-app'
        }
        $launcher = Join-Path $app 'mods/usagi-chronicle/hermes_log_launch.py'
        if (Test-Path -LiteralPath $launcher -PathType Leaf) {
            if ($env:OS -eq 'Windows_NT') {
                $python = Join-Path $app '.usagi-python/Scripts/python.exe'
                $fallback = 'python'
            } else {
                $python = Join-Path $app '.usagi-python/bin/python'
                $fallback = 'python3'
            }
            if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
                $found = Get-Command $fallback -All -CommandType Application -ErrorAction SilentlyContinue |
                    Where-Object { $env:OS -ne 'Windows_NT' -or $_.Path -notmatch '[/\\]Microsoft[/\\]WindowsApps[/\\]' } |
                    Select-Object -First 1
                $python = if ($found) { $found.Path }
            }
            if ($python) {
                & $python $launcher --previews --menu-settings (Join-Path $app 'settings.json')
                return
            }
        }
    }
    # Ignore this function when resolving the executable or the installed shim.
    $real = Get-Command hermes -CommandType Application,ExternalScript -ErrorAction Stop
    if ($piped) { $input | & $real.Path @args }
    else { & $real.Path @args }
}
