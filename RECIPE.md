# Herdr Usagi (`usagi-pixel`) Recipe

A self-contained **macOS & Windows** 16-bit pixel-art layout for [Herdr](https://herdr.dev) featuring an 18-member *Chiikawa* & Usagi Tōbatsu squad, live battle stage, 13 hourly rotating scenes, 21 pixel CLI vendor icons, and full session/usage/chronicle tooling.

Adapted from [CHO-kr/frieren](https://github.com/CHO-kr/frieren) (`main`) and [CHO-kr/frieren#1](https://github.com/CHO-kr/frieren/pull/1) (`@HSUNEH` macOS/POSIX support).

![Herdr Usagi](preview.png)

## Files to install into `~/.config/herdr-app/`

- `layouts/usagi-pixel.json` & `layouts/usagi-pixel.png`
- `themes/usagi-pixel.json`
- `backgrounds/usagi-pixel-{starry-meadow,rou-ramen,pudding-hill,pajama-stage,magical-forest,festival-fireworks,starlight-onsen,omurice-dawn,matcha-library,obsidian-gold,nordic-snow,amber-cafe,sakura-mist}.png`
- **9 Usagi core mods** (independent `usagi-*` namespace — never conflicts with `pixel-*` / `frieren-pixel`):
  - `mods/usagi-chrome` (brand header, day counter, 13-scene hourly rotator, Galmuri fonts, pixel UI icons, 21 pixel agent logos)
  - `mods/usagi-spaces` (Chiikawa Spots destination tiles + git status + dynamic 1-space compact height)
  - `mods/usagi-party` (18 native-HD `UsagiDot3` character fonts + `.layers.json`, portraits, 13 stage strips, 26 card backdrops, HP/MP/MEM bars, `INN`, outcome chips, screen activity watcher)
  - `mods/usagi-tabs` (inventory slot tabs with portraits, project color bar, `+N` overflow picker, unnamed tab derivation)
  - `mods/usagi-pane` (76px live 3-wave battle stage + 18 specials + 8 pastimes + 4 victories + 28px pane header with 21 pixel vendor logos)
  - `mods/usagi-new-menu` (`+` agent menu ordered by `★` roomiest usage)
  - `mods/usagi-chronicle` (incremental transcript watcher for MEM, hits, tests, questions, loot, away report, `Ctrl+Shift+J` Usagi Log)
  - `mods/usagi-help` (`Ctrl+Shift+H` Tōbatsu Quest Board RPG prompt answerer)
  - `mods/usagi-session-tabs` (`[Herdr] [Claude] [Codex]` tabbed session header with live badges)
- **9 cross-platform (macOS + Windows) tool mods**:
  - `mods/herdr-sessions`, `mods/claude-sessions`, `mods/codex-sessions`, `mods/usage-gauge`, `mods/results-panel`, `mods/session-menu`, `mods/session-search`, `mods/pane-account`, `mods/smart-paste`

## Safe installation order

1. Copy `mod.json` FIRST for every mod (all 18 declare `"place": "none"` so Herdr never auto-docks them into the active layout).
2. Copy the remaining files of each mod, plus `layouts/`, `themes/`, and `backgrounds/`.
3. Merge `keys.json` into `~/.config/herdr-app/keys.json` (merge only `"layout:usagi-pixel"` and `"terminal"` without removing existing bindings).
4. Run `herdr-app check` on every installed mod directory.
5. Switch via `herdr-app do layout.switch --name usagi-pixel`.

## Layout geometry & visual contract

- Root: `row`, `padding: 8`, `gap: 8`, `resizable: true`, `titlebar: "none"`, `ui_font: "Galmuri11"`, `terminal_opacity: 0.55`.
- Left `sidebar` (`292px`, resizable `64–480px`; collapses to `108px` on macOS with visible unfold button / `64px` on Windows): `brand` (`52px`) → `spaces` (`weight 1.6`, min `76`) → `agents` (`weight 1.85`, min `140`) → `sessions` tabbed stack (`header 28px`, `weight 1.85`, min `200`, `herdr-sessions` / `claude-sessions` / `codex-sessions` with `props: { pixel: true, icons: "usagi-chrome" }`) → `sidebar-footer` (`64px`).
- Right `work` column: `topbar` (`52px`: `usage-gauge` `weight 1` + `tabs-wrap` `weight 1.3` containing `usagi-tabs`, zero-width `smart-paste`, zero-width `usagi-chronicle`) → `stage` (`76px`, `usagi-pane` `{ stage: true }`) → `work-body` (`main` panes with `28px` `usagi-pane` headers, hidden `panel` & `results`) → `status` (`28px`, `workspace-status`).
- Every `UsagiDot3-*.ttf` has a paired `.ttf.layers.json` (`colrfont.mac_layers()`); macOS renders layered sprites using unique-frame string interning (`layered()` in `lib.js`), on-demand layer loading, and a retained `StageSprite` pool with no cross-battle `STACKS` hoarding so QuickJS heap stays minimal.
