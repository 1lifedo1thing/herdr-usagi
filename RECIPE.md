# Herdr Usagi

A macOS, Linux, and Windows 16-bit pixel-art layout for people who use Herdr together with Claude Code, Codex, Antigravity, Hermes Agent, and other CLI agents — featuring live **English / 简体中文** UI switching, built-in semantic versioning & one-click hot updating (`updater.py`), a floating **USAGE CHRONICLE** multi-agent local analytics drawer, stacked multi-provider **Quota** cards, unsent-draft tracking, interactive `HELP!` replies with confirmation-driven 0ms clearance, pointer-aware close shortcuts, and 21 crisp pixel agent & shell icons (19 CLI vendor logos + 2 fallbacks). Dressed as an 18-member *Chiikawa* & Usagi Tōbatsu squad across 13 hourly rotating scenes with 0%–100% live background blur.

![Herdr Usagi](preview.png)

Adapted from [CHO-kr/frieren](https://github.com/CHO-kr/frieren) (`main`, Apache-2.0) and [CHO-kr/frieren#1](https://github.com/CHO-kr/frieren/pull/1) (`@HSUNEH` macOS/POSIX support), running natively on **macOS, Linux, and Windows** (COLRv0 on Windows; deduplicated layered fonts + POSIX helpers on macOS & Linux). All `usagi-*` mods use an independent namespace so `usagi-pixel` coexists cleanly alongside `frieren-pixel` or built-in layouts.

## Files to install into `~/.config/herdr-app/`

- `layouts/usagi-pixel.json` & `layouts/usagi-pixel.png`
- `themes/usagi-pixel.json`
- `backgrounds/usagi-pixel-{starry-meadow,autumn-camp,pudding-hill,pajama-stage,magical-forest,festival-fireworks,starlight-onsen,sakura-parade,hachiware-cave,yoroi-bureau,furuhonya-stall,grand-banquet,siren-cove}.png`
- **15 Usagi core mods** (independent `usagi-*` namespace — never conflicts with `pixel-*` / `frieren-pixel`):
  - `mods/usagi-chrome` (brand header, day counter, 13-scene hourly rotator + on-demand 0%–100% background blur engine `blur.py`, Galmuri fonts, pixel UI icons, 21 pixel agent logos including official `pi` & `opencode` pixel marks)
  - `mods/usagi-spaces` (compact `SPACES` panel with pixel-house header, landmark tiles, git status, and dynamic 1-space compact height)
  - `mods/usagi-party` (18 native-HD `UsagiDot4` canonical Chiikawa character fonts + `.layers.json`, portraits, 13 stage strips, 26 card backdrops, HP/MP/MEM bars, `INN`, outcome chips, unsent-draft tracking & rotating highlight, unviewed completed/question alerts with instant clear-on-view, screen-aware `HELP!` status that stays pinned on pending confirmations and clears post-answer idle `blocked` states on view, screen activity watcher)
  - `mods/usagi-editor` (native editor for local and paired Linux files on macOS and Linux; keep `usagi-editor` in the Usagi layout’s `link_handlers` for terminal file links)
  - `mods/usagi-tabs` (clean full-width inventory slot tabs with portraits, project color bar, `+N` overflow picker, unnamed tab derivation, floating Zoom % HUD, and top-right Usage Chronicle drawer trigger)
  - `mods/usagi-pane` (76px live 3-wave battle stage + 18 specials + 8 pastimes + 4 victories + 28px pane header with 21 pixel agent & shell icons + pointer-aware `Cmd+W` / `Cmd+Shift+W` close)
  - `mods/usagi-new-menu` (`+` agent menu ordered by `★` roomiest usage)
  - `mods/usagi-chronicle` (incremental transcript watcher for MEM, hits, tests, questions, loot, away report, `Ctrl+Shift+J` Usagi Log)
  - `mods/usagi-help` (`Ctrl+Shift+H` interactive Tōbatsu Quest Board: cleaned Markdown + raw view, multi-line reply, clipboard/file image attach via `hc put`, interactive prompt wizards, Copy Session ID/Log/JSON, 0ms auto-close/advance upon confirmation)
  - `mods/usagi-session-tabs` (`[Quota] [History ▾] [Hooks]` header with responsive compaction, nested `[Herdr] [Claude] [Codex] [Antigravity] [Hermes] [Pi] [OpenCode] [Gemini] [Kimi] [Copilot]` history sub-bar, and fold toggle)
  - `mods/usagi-quota` (default-ON stacked multi-provider quota cards with Remaining/Used toggle, percentage bars & live reset countdowns for quota-reporting providers, and local 5h/7d activity fallback cards via official CLIs & local read-only caches)
  - `mods/usagi-agent-sessions` (local Antigravity, Hermes Agent, Pi, OpenCode, Gemini CLI, Kimi CLI & Copilot CLI session lists with date groups and 1-click resume)
  - `mods/usagi-usage-drawer` (non-squeezing right-edge overlay drawer with `cc-switch`-style UsageHero KPIs, expandable 4-column token breakdown `▾`, header Area/Bar trend charts for `24h–30d`, 53-week interactive heatmap with 24h day drilldown on `All`, and tabbed Request Logs / Providers / Models tables across mainstream AIs)
  - `mods/usagi-hooks` (hook log watcher, zero-config screen hook detector, `[Hooks]` list & copyable Hook Log popup)
  - `mods/usagi-settings` (`Ctrl+Shift+U` `960×680` two-column theme settings: version pill & atomic hot updater `updater.py`, live `English` / `简体中文` language switch, protagonist picker, cast & org, 13 scenes & 0%–100% background blur slider, normal-font mode, selectable quota providers & history sources, hook effects)
- **9 cross-platform (macOS, Linux + Windows) tool mods**:
  - `mods/herdr-sessions`, `mods/claude-sessions`, `mods/codex-sessions`, `mods/usage-gauge`, `mods/results-panel`, `mods/session-menu`, `mods/session-search`, `mods/pane-account`, `mods/smart-paste`

## Safe installation order

1. Copy `mod.json` FIRST for every mod (all 24 declare `"place": "none"` so Herdr never auto-docks them into the active layout).
2. Copy the remaining files of each mod, plus `layouts/`, `themes/`, and `backgrounds/`.
3. Merge `keys.json` into `~/.config/herdr-app/keys.json` (merge only `"layout:usagi-pixel"` and `"terminal"` without removing existing bindings).
4. Run `herdr-app check` on every installed mod directory.
5. Switch via `herdr-app do layout.switch --name usagi-pixel`.

## Layout geometry & visual contract

- Root: `row`, `padding: 8`, `gap: 8`, `resizable: true`, `titlebar: "none"`, `ui_font: "Galmuri11"` (switches live to system font when `normalFont` is enabled), `terminal_opacity: 0.55`.
- Left `sidebar` (`292px`, resizable `64–480px`; collapses to `108px` on macOS with visible unfold button / `64px` on Windows): `brand` (`52px`) → `spaces` (`weight 1.05`, min `64`) → `agents` (`weight 1.85`, min `140`) → `sessions` tabbed stack (`header 28px`, `weight 1.85`, min `32`, active `sessions-quota` + nested `sessions-history` sub-stack + `sessions-hooks`) → `sidebar-footer` (`28px` single-row 3-icon toolbar aligned flush with the right `status` bar).
- Right `work` column: `topbar` (`52px`, full-width `usagi-tabs`, plus zero-width `smart-paste`, `usagi-chronicle`, `usagi-hooks` watch, and headless `usage-gauge` publishing `usage.accounts` / `usage.roomiest`) → `stage` (`76px`, `usagi-pane` `{ stage: true }`) → `work-body` (`main` panes with `28px` `usagi-pane` headers, hidden `panel` & `results`) → `status` (`28px`, `workspace-status`).
- Every `UsagiDot4-*.ttf` has a paired `.ttf.layers.json` (`colrfont.mac_layers()`); macOS and Linux render layered sprites via a single sparse `StageCanvas` step renderer (mounting only active non-blank sprites at the current step and auto-pausing when backgrounded) so CPU and memory stay low. Single source of truth: `tools/chiikawa-manifest.json` + `tools/sync_theme.py`.
