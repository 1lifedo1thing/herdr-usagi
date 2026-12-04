# Herdr Usagi

A macOS and Windows 16-bit pixel-art layout for people who use Herdr together with Claude Code, Codex, Antigravity, and other CLI agents: every desktop app session and every session started in Herdr sits in one adaptive sidebar, one click from a Herdr tab, with your Claude and Codex accounts, plan usage gauges, and 21 crisp pixel vendor logos in view. Dressed as an 18-member *Chiikawa* & Usagi Tōbatsu squad: every agent is a native-HD pixel squad member who fights 3-wave battles, unleashes its signature special move, celebrates victories, and relaxes at camp across 13 hourly rotating scenes and dynamic palettes.

![Herdr Usagi](preview.png)

Adapted from [CHO-kr/frieren](https://github.com/CHO-kr/frieren) (`main`, Apache-2.0) and [CHO-kr/frieren#1](https://github.com/CHO-kr/frieren/pull/1) (`@HSUNEH` macOS/POSIX support), running natively on **both macOS and Windows** (COLRv0 on Windows; deduplicated layered fonts + POSIX helpers on macOS). All `usagi-*` mods use an independent namespace so `usagi-pixel` coexists cleanly alongside `frieren-pixel` or built-in layouts.

## Files to install into `~/.config/herdr-app/`

- `layouts/usagi-pixel.json` & `layouts/usagi-pixel.png`
- `themes/usagi-pixel.json`
- `backgrounds/usagi-pixel-{starry-meadow,rou-ramen,pudding-hill,pajama-stage,magical-forest,festival-fireworks,starlight-onsen,omurice-dawn,hachiware-cave,yoroi-bureau,furuhonya-stall,rice-fountain,siren-cove}.png`
- **11 Usagi core mods** (independent `usagi-*` namespace — never conflicts with `pixel-*` / `frieren-pixel`):
  - `mods/usagi-chrome` (brand header, day counter, 13-scene hourly rotator + on-demand 0%–100% background blur engine `blur.py`, Galmuri fonts, pixel UI icons, 21 pixel agent logos)
  - `mods/usagi-spaces` (Chiikawa Spots destination tiles + git status + dynamic 1-space compact height)
  - `mods/usagi-party` (18 native-HD `UsagiDot4` canonical Chiikawa character fonts + `.layers.json`, portraits, 13 stage strips, 26 card backdrops, HP/MP/MEM bars, `INN`, outcome chips, screen activity watcher)
  - `mods/usagi-tabs` (inventory slot tabs with portraits, project color bar, `+N` overflow picker, unnamed tab derivation)
  - `mods/usagi-pane` (76px live 3-wave battle stage + 18 specials + 8 pastimes + 4 victories + 28px pane header with 21 pixel vendor logos)
  - `mods/usagi-new-menu` (`+` agent menu ordered by `★` roomiest usage)
  - `mods/usagi-chronicle` (incremental transcript watcher for MEM, hits, tests, questions, loot, away report, `Ctrl+Shift+J` Usagi Log)
  - `mods/usagi-help` (`Ctrl+Shift+H` Tōbatsu Quest Board RPG prompt answerer)
  - `mods/usagi-session-tabs` (`[Herdr] [Claude] [Codex] [Hooks]` tabbed session header with live badges and fold toggle)
  - `mods/usagi-hooks` (hook log watcher, zero-config screen hook detector, `[Hooks]` list & copyable Hook Log popup)
  - `mods/usagi-settings` (`Ctrl+Shift+U` two-column theme settings: protagonist picker, cast & org, 13 scenes & background blur, hook effects, history panel, EN/zh-CN)
- **9 cross-platform (macOS + Windows) tool mods**:
  - `mods/herdr-sessions`, `mods/claude-sessions`, `mods/codex-sessions`, `mods/usage-gauge`, `mods/results-panel`, `mods/session-menu`, `mods/session-search`, `mods/pane-account`, `mods/smart-paste`

## Safe installation order

1. Copy `mod.json` FIRST for every mod (all 20 declare `"place": "none"` so Herdr never auto-docks them into the active layout).
2. Copy the remaining files of each mod, plus `layouts/`, `themes/`, and `backgrounds/`.
3. Merge `keys.json` into `~/.config/herdr-app/keys.json` (merge only `"layout:usagi-pixel"` and `"terminal"` without removing existing bindings).
4. Run `herdr-app check` on every installed mod directory.
5. Switch via `herdr-app do layout.switch --name usagi-pixel`.

## Layout geometry & visual contract

- Root: `row`, `padding: 8`, `gap: 8`, `resizable: true`, `titlebar: "none"`, `ui_font: "Galmuri11"`, `terminal_opacity: 0.55`.
- Left `sidebar` (`292px`, resizable `64–480px`; collapses to `108px` on macOS with visible unfold button / `64px` on Windows): `brand` (`52px`) → `spaces` (`weight 1.05`, min `64`) → `agents` (`weight 1.85`, min `140`) → `sessions` tabbed stack (`header 28px`, `weight 1.85`, min `200`, `herdr-sessions` / `claude-sessions` / `codex-sessions` with `props: { pixel: true, icons: "usagi-chrome" }`) → `sidebar-footer` (`64px`).
- Right `work` column: `topbar` (`52px`: `usage-gauge` `weight 1` + `tabs-wrap` `weight 1.3` containing `usagi-tabs`, zero-width `smart-paste`, zero-width `usagi-chronicle`) → `stage` (`76px`, `usagi-pane` `{ stage: true }`) → `work-body` (`main` panes with `28px` `usagi-pane` headers, hidden `panel` & `results`) → `status` (`28px`, `workspace-status`).
- Every `UsagiDot4-*.ttf` has a paired `.ttf.layers.json` (`colrfont.mac_layers()`); macOS renders layered sprites using unique-frame string interning (`layered()` in `lib.js`), on-demand layer loading, and a retained `StageSprite` pool with no cross-battle `STACKS` hoarding so QuickJS heap stays minimal. Single source of truth: `tools/chiikawa-manifest.json` + `tools/sync_theme.py`.
