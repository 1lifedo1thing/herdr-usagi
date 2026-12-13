# Changelog

<p align="center">
  <strong>English</strong> | <a href="CHANGELOG.zh-CN.md">简体中文</a> · <a href="README.md">README</a>
</p>

All notable changes to **Herdr Usagi (`herdr-usagi`)** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.3.0] - 2026-12-13

### Added

- **[Usagi Editor](mods/usagi-editor/README.md)** ([#9](https://github.com/cainevoss/herdr-usagi/pull/9) by `@marchcat`): Browse and edit local files and files on paired Linux machines beside your terminal. Find and replace text, preview images, and keep your draft if the file changes on disk. The editor is available on macOS and Linux, not Windows or WSL.
- **Terminal file links**: Cmd-click on macOS or Ctrl-click on Linux to open a recognized path on the terminal's machine. Links with line and column numbers jump to that position. Ranges jump to the start.

### Documentation

- **Hermes Quest Log** ([#8](https://github.com/cainevoss/herdr-usagi/pull/8) by `@marchcat`): Clarified how to install and verify the optional [Hermes observer](mods/usagi-chronicle/usagi_hermes_log/README.md) when the toggle is disabled.

---

## [1.2.4] - 2026-12-10

Integrates community **PR [#7](https://github.com/cainevoss/herdr-usagi/pull/7)** by `@marchcat`, replacing the per-shell wrapper and `+`-menu launcher workarounds from `v1.2.3` with a cleaner, profile-wide opt-in **Hermes Quest Log** (`usagi-hermes-log` `v0.4.1`).

### Added

- **Profile-Wide Opt-In Hermes Quest Log (`usagi-chronicle`, `usagi-settings`)** ([#7](https://github.com/cainevoss/herdr-usagi/pull/7)): Adds a single **Enable Hermes Quest Log** toggle (off by default) under **Usagi Settings → Hooks** backed by `hermes_follow.py` and the updated `usagi-hermes-log` `v0.4.1` observer (`follow.py`). Once enabled, newly created local Hermes conversations — including plain `command hermes` launches inside or outside Herdr — record completed turns with short local prompt and final-reply previews in the regular Adventure Log without backfilling existing sessions, and automatically deduplicate status-only terminal start/completion rows during each logging period while keeping terminal help/error events visible.

### Changed / Removed

- **Removed Legacy Shell Wrappers & Launch Workarounds (`usagi-chronicle`, `usagi-new-menu`, `usagi-settings`)** ([#7](https://github.com/cainevoss/herdr-usagi/pull/7)): Removed `hermes-shell.{sh,fish,ps1}`, `hermes_log_launch.py`, `+`-menu launch wrapping, and the legacy `hermesLogPreviews` preference key in favor of the unified profile-wide toggle (hot-updating via `updater.py` automatically prunes removed files inside `mods/usagi-chronicle/`).

---

## [1.2.3] - 2026-12-08

Integrates community **PR [#6](https://github.com/cainevoss/herdr-usagi/pull/6)** by `@marchcat` (*Hermes Adventure Log*, Quest Board approval context, opt-in shell launchers, and History rendering fix) and ships as the unified **Latest** GitHub Release covering all `v1.2.1`–`v1.2.3` updates.

### Added

- **Rich Hermes Adventure Log & Quest Board Context** ([#6](https://github.com/cainevoss/herdr-usagi/pull/6)): Adds turn duration, edit/test tool outcomes, short local prompt/reply previews, and Hermes approval reasons in the Quest Board (with jump-to-tab navigation) for new local Hermes sessions launched via the `+` menu when the bundled `usagi_hermes_log` observer is configured, plus an opt-in shell wrapper for **Bash, Zsh, Fish, and PowerShell** and a **Hermes Adventure Log previews** privacy toggle under **Usagi Settings → Hooks**.

### Fixed

- **History Rendering Regression (`usagi-agent-sessions`)** ([#6](https://github.com/cainevoss/herdr-usagi/pull/6)): Restored the missing `setShared` import in `mods/usagi-agent-sessions/main.js` so loaded Hermes and Antigravity History lists render cleanly without `setShared is not defined` errors, backed by a new regression test (`history-render.test.mjs`).

---

## [1.2.2] - 2026-12-08

Hardens **Linux**, **native Windows**, and **Windows WSL** compatibility across background blur, one-click hot updates, quota cards, tab session caches, hooks, and cross-platform tests, aligning `main`, `version.json`, and the `v1.2.2` release tag cleanly without modifying historical `v1.2.1` or any community PR #1–#5 code.

### Fixed

- **Windows WSL Runtime Paths (`usagi-chrome`, `usagi-settings`, `usagi-hooks`, `usagi-quota`, `usagi-tabs`)**: Fixed `usagi-chrome` `ensureBlurredFile()` and `usagi-quota` `runFetch()` in Windows WSL mode to execute relative `./mods/...` scripts with `cwd: appHome()` (`python3 -X utf8` / `node`), translated WSL hook-tap snippets in `usagi-settings` to `/mnt/<drive>/...`, and aligned `DATA()` in `usagi-hooks` and `usagi-tabs` with WSL's `~/.local/share/herdr-sessions`.
- **Native Windows Python Fallbacks, Console Flash & File-Lock Resilience (`usagi-chrome`, `usagi-settings`, `blur.py`, `updater.py`, `usagi-quota`)**: Added `python` → `py -3` → `python3` fallbacks with `-X utf8` and `isTimeoutFailure` short-circuiting for blur and hot-updates (stopping immediately on timeout or valid JSON responses), skipped POSIX `sh -c` probing on native Windows in `usagi-quota`, suppressed Windows console flashes in `blur.py`'s `ffmpeg` fallback (`CREATE_NO_WINDOW`), added transient `PermissionError`/`EACCES`/`EBUSY` retries for atomic file replacement, and handled Windows CRLF / backslash paths in `paintLayout`, `SCENE_RE`, and `merge_layout_preserving_look`.
- **Linux & Older Python Compatibility (`updater.py`, tests)**: Added `from __future__ import annotations` in `updater.py` so hot-updates work on Python 3.8/3.9 (e.g. Debian 11, Ubuntu 20.04, RHEL 9, stock macOS `/usr/bin/python3`), guarded POSIX `os.chmod` on both fast and write paths for WSL DrvFs mounts, added Linux distro SSL CA bundle fallbacks (`/etc/ssl/cert.pem`, `/etc/ssl/certs/ca-certificates.crt`, `/etc/pki/tls/certs/ca-bundle.crt`, `/etc/ssl/ca-bundle.pem`), made parity/blur/help tests select `python` on `win32` and tolerate CRLF checkouts, and added mock-`exec` integration tests for the real `main.js` retry/WSL loops.

---

## [1.2.1] - 2026-12-08

Eliminates the 12–20 second input freeze and synthetic scroll-capture hijack on full-screen alt-screen TUI agents (**Pi**, **oh-my-pi**, **OpenCode**), fixes the scene-switcher deadlock after switching between Herdr layouts, upgrades all **13 pixel scenes** and expands **SPACES** landmark icons from **8 to 20**, and hardens hot-update background/blur-cache migration for existing `v1.2.0` users.

### Added

- **Hermes Agent Usage in USAGE CHRONICLE** ([#5](https://github.com/cainevoss/herdr-usagi/pull/5)): Displays recorded local Hermes Agent calls with token counts in **USAGE CHRONICLE** (`usagi-usage-drawer`) by reading recent `logs/agent.log` files and matching local sessions via `sqlite3` (without reading conversations or including gateway sessions).
- **12 New `SPACES` Pixel Landmark Avatars (`usagi-spaces`, 8 → 20)**: Added `cave` (*Hachiware Cave*), `bookshop` (*Furuhonya Books*), `omurice` (*Giant Omurice*), `rice` (*White Rice Spring*), `fireworks` (*Fireworks Pier*), `cove` (*Siren Cove*), `pouch` (*Pochette Stall*), `bureau` (*Quest Notice*), `reward` (*Reward Booth*), `greenhouse` (*Starlit Glasshouse*), `camp` (*Autumn Campfire*), and `sakura` (*Sakura Moon Bridge*) alongside the existing 8 landmarks and World Map (`21` `64×64` icons total), backed by full EN/zh-CN labels and automated manifest-parity coverage.

### Changed

- **All 13 Pixel Scenes Upgraded (`backgrounds/`, `usagi-party`, `usagi-pane`, `usagi-chrome`)**: Replaced 9 backgrounds with freshly quantized 96-color `2560×1440` pixel scenes and upgraded the remaining 4 (`pudding-hill` refreshed in place; `rou-ramen` → **Golden Maple Autumn Camp** `autumn-camp`, `omurice-dawn` → **Sakura Moonlit Parade** `sakura-parade`, `rice-fountain` → **Starlit Garden Banquet** `grand-banquet`), regenerating all 13 stage strips and 26 party card backdrops while preserving seamless `LEGACY_SCENES` migration for `rou-ramen`, `omurice-dawn`, `rice-fountain`, and `amber-cafe`.

### Fixed

- **Full-Screen TUI Input Freeze & Scroll Hijack (`usagi-party`, `usagi-help`)**: In `herdr-core`, `hc read --lines N` (`N > 0`) means *N lines of scrollback history above the visible screen* and injects synthetic scroll-up / restore input into idle full-screen alt-screen apps. `UsagiParty`'s 2.5s focused draft probe and 3.5s background watcher now use default `--lines 0` (visible screen only, ~5–9ms, zero scroll input) while keeping unsent draft detection, confirmation checks, and battle action classification intact. `UsagiHelp` (`Ctrl+Shift+H`) now requests `--lines 160` only while a terminal is `working`, `blocked`, or `error` (where `herdr-core` suppresses scroll input) and reads the visible screen on `idle` / `done` terminals — cutting warm-shell `pi` startup in `usagi-pixel` from ~3.1s to ~0.86s and immediate keystroke echo from ~20.4s to instantaneous.
- **Scene-Switcher Deadlock After Switching Herdr Layouts (`usagi-chrome`)**: When switching back to `usagi-pixel` from another Herdr layout, an immediate tick-0 `readTextFile()` call during view mount could stall indefinitely, leaving `this.applying` permanently `true` and blocking clicks on the brand day line, Usagi Settings scene/font/blur controls, and hourly rotation. `UsagiChrome` now defers initial mount apply by `150ms`, guards `readTextFile` / `writeTextFile` / blur I/O with explicit timeouts (`raceTimeout`) and an `fs.readFile` fallback, cleans up lifecycle timers in `close()`, and uses a self-healing generation lock (`applyGen` + TTL deadline in `try...finally`).
- **Seamless `v1.2.0` → `v1.2.1` Hot-Update Asset & Blur Cache Migration (`usagi-settings/updater.py`, `usagi-chrome`, `usagi-help`)**: `updater.py` now prunes retired `usagi-pixel-*.png` wallpapers (without touching `frieren-pixel-*` or other themes), clears stale `backgrounds/.usagi-blur/` caches whenever backgrounds update, remaps retired or cleared layout background paths via `LEGACY_SCENES`, preserves user `mods/usagi-spaces/places.json`, and touches `main.js` when helper/data submodules change so Herdr always hot-reloads updated mods. `usagi-chrome` also runs a one-shot upgrade cache cleanup (`usagi.bgCacheRev`) so existing `v1.2.0` users updating via the older `v1.2.0` updater automatically purge stale blur caches and retired wallpapers; `usagi-help` now resolves portrait backdrops through `LEGACY_SCENES`.
- **Stage Strip Generator Dependency Isolation (`tools/art/stage_art.py`, `tools/art/anim.py`)**: Lazy-imported `colrfont` (`fontTools`) only inside font-building functions and added `--strips-only` so regenerating stage strips works without `fontTools`.

---

## [1.2.0] - 2026-12-07

Introduces built-in semantic versioning and an atomic one-click hot updater inside **Usagi Settings**, integrates **Hermes Agent** across Chronicle, History, and Quest Board ([#4](https://github.com/cainevoss/herdr-usagi/pull/4)), restores **Antigravity** usage collection in USAGE CHRONICLE ([#3](https://github.com/cainevoss/herdr-usagi/pull/3)), enables color sprite layers on **Linux** ([#1](https://github.com/cainevoss/herdr-usagi/pull/1)) and local space targeting ([#2](https://github.com/cainevoss/herdr-usagi/pull/2)), restores smooth battle/camp stage cadence and genuine idle camp resting, adds pointer-aware `Cmd+W` / `Cmd+Shift+W` close shortcuts, and removes experimental in-place pane collapse.

### Added

- **Built-In Version Badge & One-Click Atomic Hot Updater (`usagi-settings`, `usagi-chrome`)**: **Usagi Settings (`Ctrl+Shift+U`) → Updates & Shortcuts** now displays the installed theme version (`v1.2.0+`), checks GitHub for new releases, and hot-updates all 23 mods, layouts, themes, and backgrounds in place (`updater.py` validates every JSON archive entry in a temporary staging directory and writes `mod.json` first, `main.js` last, and `usagi-settings` last) without closing open terminals or overwriting `settings.json`, custom `keys.json` bindings, `jobs.json`, or blurred wallpapers — including Windows WSL path translation. A low-frequency 6-hour check lights an emerald badge on the sidebar footer bolt button when a new release is available.
- **Hermes Agent Integration** ([#4](https://github.com/cainevoss/herdr-usagi/pull/4)):
  - **Usagi Log (`Ctrl+Shift+J` → `Hermes`)**: Records new turn starts, completions, failures, and requests for input from local and connected remote Hermes terminals using Herdr's status stream (`hermes_events.py`), without scraping terminal conversation text.
  - **History → Hermes**: Lists saved local sessions from `state.db` and resumes them accurately across POSIX, PowerShell, and fish launch wrappers as well as Windows WSL.
  - **Quest Board (`Ctrl+Shift+H`) & Settings**: Links safely to blocked Hermes terminals without exposing secret/permission screen text, and adds a **Hermes Sessions** toggle under **Usagi Settings → History Sources**.
- **Pointer-Aware Close Shortcuts (`Cmd+W` / `Cmd+Shift+W`)**: Closes the pane directly under the mouse pointer (or the focused pane when not hovering), dismisses front overlays (`USAGE CHRONICLE`, `HELP!`, `Usagi Settings`, `Hooks Log`, etc.) before touching background terminals, and cleanly replaces the last tab in single-tab spaces.

### Changed

- **Smooth Battle & Camp Stage Cadence + Genuine Idle Resting (`usagi-pane`)**: Restored crisp `95ms` battle and `160ms` camp stage stepping (throttling to `600ms` when unfocused and pausing when hidden) with per-item camp motion timing, while ensuring idle agents, viewed completed panes, and plain shells genuinely rest in camp (and rest on the sidelines during mixed-tab battles).

### Removed

- **Experimental In-Place Pane Collapse**: Removed header collapse/expand buttons, transparent spacer panes, the `collapsed-panes` dock, and `usagi-pane.split-right` / `split-down` key wrappers in favor of instant 0ms native Herdr splits and zoom, with automatic one-shot cleanup of legacy spacers and retired keybindings on upgrade.

### Fixed

- **Antigravity Usage Missing in USAGE CHRONICLE** ([#3](https://github.com/cainevoss/herdr-usagi/pull/3)): Falls back to checkpoint-safe read-only `?mode=ro&immutable=1` SQLite reads when `-wal` is absent and the database file signature is unchanged, and bumps collector `CACHE_VERSION` so previously missed Antigravity usage refreshes automatically.
- **Local Space Creation Alongside Remote Machines** ([#2](https://github.com/cainevoss/herdr-usagi/pull/2)): Passes `{ machine: m ?? "" }` explicitly when creating a space so clicking `+` on "This computer" always opens a local space even while focused on a remote machine.
- **Color Sprite Rendering on Linux** ([#1](https://github.com/cainevoss/herdr-usagi/pull/1)): Enables bundled `.ttf.layers.json` color sprite layers on Linux alongside macOS (`usesSpriteLayers()`), fixing monochrome COLRv0 silhouettes on Linux builds of Herdr.

### Contributors

- Special thanks to [@marchcat](https://github.com/marchcat) for Linux layered color sprites ([#1](https://github.com/cainevoss/herdr-usagi/pull/1)), local space machine targeting ([#2](https://github.com/cainevoss/herdr-usagi/pull/2)), Antigravity SQLite usage recovery ([#3](https://github.com/cainevoss/herdr-usagi/pull/3)), and full Hermes Agent integration ([#4](https://github.com/cainevoss/herdr-usagi/pull/4)).

---

## [1.1.0] - 2026-12-06

Major feature expansion adding the **USAGE CHRONICLE** floating multi-agent analytics drawer, stacked multi-provider **Quota** cards, interactive **`HELP!` Quest Board** with image paste & confirmation-accurate 0ms clearance, unsent **Draft** tracking, RPG **Hooks Monitor**, **0%–100% live background blur**, the canonical **18-character Chiikawa roster** across **13 scenes**, and live **English / 简体中文** UI switching.

### Added

- **USAGE CHRONICLE Analytics Drawer (`usagi-usage-drawer`)**: Right-edge floating overlay drawer aggregating local usage across Claude Code, Codex, Antigravity, OpenCode, Pi, Gemini, Kimi, and Copilot with `Today / 24h / 7d / 14d / 30d / All` ranges, per-app & Provider/Model filters, **Total Cost / Requests / Real Total Tokens / Cache Hit Rate** Hero KPIs with expandable 4-column token breakdown (`Fresh Input / Output / Cache Write / Cache Read`), **Area / Bar** trend charts, a **53-week interactive activity heatmap** with 24-hour day drilldown, and paginated **Request Logs / Providers / Models** tables.
- **Stacked Multi-Provider Quota Panel (`usagi-quota`)**: Default-ON sidebar quota cards with **Remaining / Used** toggle, 5-hour & Weekly progress bars + live reset countdowns, and automatic local 5h/7d activity fallback cards.
- **Interactive `HELP!` Quest Board (`usagi-help`, `Ctrl+Shift+H`)**: Cleaned Markdown conversation & Raw toggle, multi-line replies (`Cmd/Ctrl+Enter`), clipboard image paste & file attachment (`hc put`), interactive choice wizards, `Copy Session ID`, and confirmation-accurate 0ms sync (preserving `HELP!` across navigation when a confirmation prompt is still pending and settling post-answer idle `blocked` states on view).
- **Unsent Draft Detection & Completed-Task Alerts (`usagi-party`)**: Detects typed-but-unsent messages across mainstream AI CLIs (`×N` Usagi badge, `Draft` chip, and multi-pane rotating highlight border) and highlights background completions (`★ Done`) and follow-up questions (`? Asks you`) with clear-on-view dismissal.
- **Two-Column Usagi Settings (`usagi-settings`, `Ctrl+Shift+U`) & Live Bilingual UI**: Instant **English ↔ 简体中文** switching, Normal-Font (`normalFont`) mode, selectable protagonist across **18 canonical Chiikawa characters** (`tools/chiikawa-manifest.json` + `tools/sync_theme.py`), **13 hourly pixel scenes** with an on-demand **0%–100% background blur engine** (`blur.py`), floating 16-bit **Zoom % HUD**, **21 pixel agent & shell icons**, multi-CLI **History Browser**, and RPG **Hooks Monitor** (`usagi-hooks`).

### Fixed

- **Sparse `StageCanvas` Renderer & Typing Responsiveness (`usagi-pane`, `usagi-party`)**: Replaced concurrent per-layer GPUI `.frames()` sprite animations with a single sparse step-indexed renderer (`StageCanvas`) that mounts only visible non-blank glyphs and pauses when hidden, eliminating QuickJS memory growth and CLI typing stalls.

---

## [1.0.0] - 2026-12-03

Initial public release of **Herdr Usagi (`herdr-usagi`)**, adapted from [CHO-kr/frieren](https://github.com/CHO-kr/frieren) (Apache-2.0) and [CHO-kr/frieren#1](https://github.com/CHO-kr/frieren/pull/1) (`@HSUNEH`) into an independent 16-bit *Chiikawa* & Usagi pixel universe for Herdr.

### Added

- **Usagi Pixel Layout & Theme (`usagi-pixel`)**: Independent `usagi-*` mod namespace (`usagi-chrome`, `usagi-spaces`, `usagi-party`, `usagi-tabs`, `usagi-pane`, `usagi-new-menu`, `usagi-chronicle`, `usagi-help`) coexisting cleanly alongside built-in layouts and `frieren-pixel`.
- **76px Live 3-Wave Tōbatsu Battle Stage & `SQUAD` Cards**: Native-HD (`H=64`) `UsagiDot4` pixel character sprites with paired `.ttf.layers.json` color layer maps, 15 classified tool animations, signature special moves, camp pastimes, victory scenes, `HP / MP / MEM` gauges, `INN` (`/compact`), and **Usagi Chronicle** (`Ctrl+Shift+J` adventure journal & away report) across macOS and Windows.

[1.3.0]: https://github.com/cainevoss/herdr-usagi/compare/v1.2.4...v1.3.0
[1.2.4]: https://github.com/cainevoss/herdr-usagi/compare/v1.2.3...v1.2.4
[1.2.3]: https://github.com/cainevoss/herdr-usagi/compare/v1.2.2...v1.2.3
[1.2.2]: https://github.com/cainevoss/herdr-usagi/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/cainevoss/herdr-usagi/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/cainevoss/herdr-usagi/compare/4659d70...v1.2.0
[1.1.0]: https://github.com/cainevoss/herdr-usagi/compare/d58281a...4659d70
[1.0.0]: https://github.com/cainevoss/herdr-usagi/commit/9ec0896
