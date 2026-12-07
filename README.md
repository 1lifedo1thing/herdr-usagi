# Herdr Usagi (`herdr-usagi`)

<p align="center">
  <strong>English</strong> | <a href="README.zh-CN.md">简体中文</a> · <a href="CHANGELOG.md">Changelog</a>
</p>

A 16-bit pixel-art layout for the [Herdr](https://herdr.dev) desktop app (**macOS, Linux & Windows**), built for running multiple **Claude Code**, **Codex**, **Antigravity**, and other CLI agents side by side — dressed as an 18-member *Chiikawa* & Usagi Tōbatsu squad, with full **English / 简体中文** live UI switching and a built-in **one-click hot updater**.

> Built upon and adapted from [**CHO-kr/frieren**](https://github.com/CHO-kr/frieren) (Apache-2.0) and [**CHO-kr/frieren#1**](https://github.com/CHO-kr/frieren/pull/1) (`@HSUNEH`'s macOS/POSIX compatibility), expanded into an independent *Chiikawa* / Usagi pixel universe with **18 native-HD characters**, **18 signature special moves**, **13 hourly rotating scenes with 0%–100% live blur**, **9 monsters**, **8 camp pastimes**, **4 victory scenes**, **21 pixel agent & shell icons (19 CLI vendor logos + 2 fallbacks)**, **multi-agent Usage Chronicle analytics**, **stacked multi-provider Quota cards**, **interactive `HELP!` reply modal with confirmation-driven 0ms sync**, **unsent draft tracking**, **pointer-aware close shortcuts**, and full **macOS, Linux + Windows** + **EN / 简体中文** support.

![Usagi Pixel layout in Herdr](docs/usagi-pixel.png)

## What It Brings to Herdr

- **18 native-HD (`H=64`) canonical Chiikawa & Usagi squad members** (16 distinct canonical characters across 4 worldbuilding groups + 2 classic Usagi variants at slots #17–18, with selectable protagonist defaulting to **Chiikawa** — e.g. **Hachiware** shown above), each with 10+ animated motions, custom portraits, Chinese/Japanese/English tab-name aliases, and a unique signature special move.
- **USAGE CHRONICLE — Multi-Agent Local Usage & Trend Analytics (`usagi-usage-drawer`)**: click the top-right bar-chart icon in the tab bar to open a non-squeezing right-edge floating analytics drawer covering local usage across Claude Code, Codex, Antigravity, OpenCode, Pi, Gemini, Kimi, and Copilot — complete with `Today / 24h / 7d / 14d / 30d / All` ranges, per-app & Provider/Model filters, **Total Cost / Requests / Real Total Tokens / Cache Hit Rate** Hero KPIs (click any KPI card to switch the plotted metric, and toggle `▾` for the 4-column **Fresh Input / Output / Cache Write / Cache Read** breakdown), header **Area / Bar** trend charts for `24h–30d`, a **53-week interactive activity heatmap** on `All` (click any day for 24h hourly drilldown), and tabbed **Request Logs / Providers / Models** tables.
- **Refreshed `SPACES` & Smart `SQUAD` Sidebar**:
  - Compact `SPACES` panel with pixel-house header, 20 Chiikawa landmark tiles, live git uncommitted status, and dynamic 1-space compact height.
  - Adaptive `SQUAD` list showing animated native-HD cards for active/blocked/hooked/asking agents and sleek single-line rows for resting pals.
  - **Unsent Draft Detection & Multi-Pane Highlight (`×N` Usagi badge & inline `Draft` chip)**: automatically detects typed-but-unsent messages in agent prompt boxes across Antigravity, Claude Code, Codex, OpenCode, Pi, Gemini, Kimi, and Copilot; click the header `×N` badge or row to jump straight to that space/tab and flash a rotating border on all unsent panes.
  - **Completed-Task & Question Alerts (`★ Done` / `? Asks you`)**: background or unfocused agents that finish work or ask a follow-up question highlight with a flowing emerald `★ Done` row (plus header `★ N done` jump pill) or `? Asks you` card, and clear immediately once you view that pane (never hanging sticky badges on the open pane you are already watching).
  - **Confirmation-Accurate 0ms `HELP!`**: jumping into a blocked agent's terminal keeps `HELP!` visible whenever a permission/choice prompt is awaiting your confirmation (and closing the `usagi-help` popup without replying also preserves `HELP!`); once you confirm in the terminal, reply via `usagi-help`, or view a terminal whose CLI already finished its answer at an ordinary `>` prompt, `HELP!` clears immediately and any open `usagi-help` dialog auto-closes or advances.
- **Interactive Tōbatsu Quest Board (`usagi-help`, `Ctrl+Shift+H`)**: answer waiting agents across all spaces without leaving your current terminal — renders cleaned Markdown conversation + Raw screen toggle, supports multi-line replies (`Enter` newline, `Cmd/Ctrl+Enter` send), clipboard image paste (`Cmd/Ctrl+V`) and file attachment (`hc put`), interactive single/multi-select wizards, `Copy Session ID`, `Copy Log`, `Copy JSON`, and `[Go to terminal]`.
- **Unified Sidebar Stack (`[Quota %] [History ▾] [Hooks]` + Fold Toggle)**:
  - **Multi-Provider Quota (`usagi-quota`, default ON)**: stacked quota cards for selectable mainstream AI providers (Antigravity, Claude, Codex, OpenCode, Pi, Gemini, Kimi, Copilot) reading official local CLIs/caches, with **Remaining (`Left`) / Used** mode toggle, 5-hour & Weekly percentage bars + live reset countdowns (for quota-reporting providers such as Antigravity, Claude, Codex, OpenCode Go), and automatic `Local` 5h/7d activity fallback cards for local-only CLIs.
  - **Hooks Monitor (`usagi-hooks`)**: hook log watcher + zero-config screen hook detector + live RPG card/stage cut-in effects + copyable Hook Log popup.
  - **10-Source History Browser (`usagi-session-tabs` + `usagi-agent-sessions`, optional toggle in Settings)**: nested `[Herdr] [Claude] [Codex] [Agy] [Hermes] [Pi] [OpenCode] [Gemini] [Kimi] [Copilot]` session lists with date groups, live status badges, Remote Control, pane-set restoration (`◫ +N`), Claude↔Codex handover (`⇄`), and 1-click resume.
- **13 Hourly Rotating Pixel Scenes + 0%–100% Live Background Blur (`usagi-chrome`)**: every hour (or click `<Protagonist> · Day N` top-left), the `2560×1440` background, RPG panel gradients, accent palette, stage strip, card backdrop, and scene monster shift together; drag the **0%–100% Blur slider** in Usagi Settings for crisp pixel art or soft atmospheric depth behind translucent terminals.
- **Full Live Bilingual UI (`English` ↔ `简体中文`), Built-In Version Badge & One-Click Hot Updater (`usagi-settings`, `Ctrl+Shift+U`)**: switch the entire layout between English and Simplified Chinese on the fly without restarting Herdr, check for new theme releases & hot-update in one click while keeping all terminals and personal settings intact, switch pixel fonts to clean system UI fonts (`normalFont`), pick any of the 18 protagonists, and toggle scenes, blur, quota providers, history sources, and hook RPG effects.
- **Live Tōbatsu Battle Stage + Floating 16-Bit Zoom HUD + 21 Pixel Agent & Shell Icons**: 76px 3-wave battle stage (8 scene monsters + Boss **Anoko**, 15 tool animations, 18 specials, 8 camp pastimes, 4 victory scenes), full-width 52px tab strip with floating Zoom % HUD (`Cmd/Ctrl +/-/0`), 28px single-row sidebar footer, `usagi-chronicle` (`Ctrl+Shift+J` Usagi Log, MEM bar, `INN` `/compact`), `usagi-new-menu` (`★` roomiest `+`), `results-panel` (`Ctrl+Shift+R`), `session-search` (`Ctrl+Shift+S`), and `smart-paste` (`Ctrl+V`).

---

## Featured Showcase: USAGE CHRONICLE (`usagi-usage-drawer`)

Click the **Usage Chart** button in the top-right corner of the tab bar to slide open **USAGE CHRONICLE** — a non-squeezing right-edge overlay drawer that aggregates your local multi-agent token usage, cache efficiency, and cost trends without disturbing your terminal layout:

![USAGE CHRONICLE multi-agent analytics drawer in Herdr Usagi](docs/usage-chronicle.png)

- **Time Range Presets & Instant Refresh**: switch between `Today`, `24h`, `7d`, `14d`, `30d`, and `All`, or click `Just synced` to re-scan local session caches on demand.
- **Multi-App & Provider / Model Filtering**: view `All` agents combined or filter by pixel app icon (**Claude Code**, **Codex**, **Antigravity**, **OpenCode**, **Pi**, **Gemini**, **Kimi**, **Copilot**) and drill down with the `Provider / Model` selector.
- **Hero KPIs, Token Breakdown & Trend Charts**: at-a-glance **Total Cost**, **Requests**, **Real Total Tokens**, and **Cache Hit Rate** cards — click any KPI card to switch the plotted metric, click the centered `▾` chevron to expand/collapse the 4-column token breakdown (**Fresh Input / Output / Cache Write / Cache Read**), and use the header **Area / Bar** toggle to switch trend chart styles across `24h–30d` (`Today` shows KPIs + tables without a chart; `All` switches to the 53-week heatmap).
- **53-Week Interactive Activity Heatmap**: Monday-first annual heatmap with quartile intensity levels (`Less → More`); click any day cell to inspect its 24-hour hourly breakdown.
- **Tabbed Detail Tables**: inspect paginated **`Request Logs`** (timestamp, app, provider, model, In/Out tokens, cache hit %, cost, expandable row details), **`Providers`**, and **`Models`** leaderboards.

---

## Comparison with Upstream (`CHO-kr/frieren`)

| Dimension | `CHO-kr/frieren` (`main`) | `herdr-usagi` |
|---|---|---|
| Platforms | Windows only | **macOS, Linux & Windows** (COLRv0 + sparse macOS/Linux layered renderer & cross-platform scripts) |
| Language & Typography | English only, pixel font | **Live `English` / `简体中文` UI switch** + optional Normal-Font (`normalFont`) mode |
| Characters & Protagonist | 16 (Frieren party) | **18** (16 distinct canonical Chiikawa cast + 2 Usagi variants, native `H=64` HD, selectable lead) |
| Signature Specials | 16 | **18** unique specials with custom banners & FX |
| Hourly Scenes & Blur | 7 scenes | **13** (`2560×1440`) scenes + **0%–100% on-demand background blur engine** (`blur.py`) |
| Monsters / Pastimes / Victories | 8 / 7 / 3 | **9** (incl. Boss **Anoko**) / **8** (incl. **Ramen Rou Feast**) / **4** (incl. **Giant Caramel Pudding**) |
| Usage Analytics & Quota | Top-bar Claude/Codex gauge | **USAGE CHRONICLE** right-edge analytics drawer + default-ON stacked multi-provider **Quota** cards |
| Session History & Hooks | Herdr / Claude / Codex | **10 history sources** (adds Antigravity, Hermes, Pi, OpenCode, Gemini, Kimi, Copilot) + **RPG Hooks Monitor** |
| Interactive `HELP!` & Drafts | Single-choice prompt dialog | **Full chat/reply + image paste/attach + Copy Session ID + 0ms confirmation sync** + **Unsent Draft tracking** |
| Pane Management & HUD | Standard panes | **Pointer-aware `Cmd+W` / `Cmd+Shift+W` close**, **completed-task flowing glow**, **floating 16-bit Zoom HUD** |
| Pixel Agent & Shell Icons | — | **21** 16×16 pixel icons (19 CLI vendor logos + 2 fallbacks) across SQUAD, pane headers, sessions, and analytics |

---

## Usagi Pixel

### The squad acts out what each agent is doing

`usagi-party` polls active agents every 3.5 seconds (plus an adaptive fast probe for focused draft & status updates) and classifies work into 15 tool kinds, driving both the native-HD party card animations and the battle stage moves below.

![10 animated motions for Usagi, Chiikawa, Hachiware and Kurimanju](docs/motions.gif)

### The Tōbatsu battle stage: your tab's squad in one scene

Above the terminals sits a 76px battle stage cut directly from the active background's pixel art, paired with a live battle log. Up to 4 panes in the active tab fight side by side, with a golden ring marking the focused pane.

![Live battle stage strip with specials and Boss Anoko](docs/stage.gif)

While any agent in the tab is working, the squad battles through 3 waves (the scene's monster, a second monster, and Boss **Anoko**, who enters `RAGE!` halfway through):

![Four Chiikawa squads fighting across four scenes](docs/battles.gif)

Every one of the 15 kinds of agent work triggers its own battle turn:

![All 15 kinds of agent work on the battle stage](docs/kinds.gif)

| The agent is… | Detected from screen | Its turn on the stage |
|---|---|---|
| thinking | no tool running | hops forward (`…`) or charges up, then strikes |
| running a command | `Bash`, `PowerShell`, `Ran …` | rotating normal attacks (fireworks, sasumata slash, holy light) |
| running tests / linter | `test`, `pytest`, `jest`, `lint`, `check` … | 4-hit melee combo or 5-shot volley (`COMBO!`) |
| building / rendering | `build`, `make`, `tsc`, `cargo`, `ffmpeg` … | hammers a blade at an anvil (`FORGED!`) and drops it on the foe |
| using git | `git`, `gh` | raises the squad banner (`RALLY!`); everyone charges together |
| installing | `npm install`, `pip install`, `brew` … | drinks a potion (`ATK UP`) and lands a crit |
| deleting | `rm`, `Remove-Item`, `clean`, `prune` … | calls down a meteor storm (`BOOM!`) |
| reading files | `Read`, `cat`, `Get-Content`, `Skill` | scans the monster's weak point (`WEAK!`) and strikes |
| searching | `Grep`, `Glob`, `Search`, `rg`, `ls` … | tracks footprints with a magnifying glass (`FOUND!`) |
| editing files | `Edit`, `Write`, `Update`, `apply_patch` | erupts a golden rune circle under the foe |
| planning | `Update Todos`, `TodoWrite`, `Plan` | unrolls a battle map (`TACTICS`: next strike crits) |
| waiting | `Monitor`, `sleep`, `hc wait` … | guards with an hourglass and counters (`COUNTER`) |
| on the web | `WebSearch`, `WebFetch`, `curl` … | leaps into the sky and dives on the monster |
| making images / audio | `gen_image`, `tts`, `grok` … | conjures two illusions; all three strike together |
| starting subagents | `Agent`, `Task`, `Explore` | opens a summoning circle to call up to 2 extra Chiikawa allies |

### All 18 signature special moves

Every turn fills each member's **SP gauge**. When full (blinking) or on a wave's finishing blow, the stage dims, the golden move banner unfurls, and the character unleashes its signature move:

![All 18 signature special moves in action](docs/specials.gif)

All 18 at once as peak-impact stills: [docs/specials.png](docs/specials.png).

| Character | Org Group | Role | Signature Special | What happens |
|---|---|---|---|---|
| **Chiikawa** | Core Trio | Brave Heart | **PINK SASUMATA!** | sky-high leap & downward sasumata finisher |
| **Usagi** | Core Trio | Tōbatsu Ace | **YAHA FIREWORKS!** | barrage of exploding golden fireworks |
| **Hachiware** | Core Trio | Loyal Friend | **NANTOKA NARE!** | vanishes in a flash; delayed slash bursts open |
| **Momonga** | Tōbatsu Pals & Allies | Fluffy Menace | **LOOK AT ME!** | giant whirlwind tempest swallowing the foe |
| **Rakko** | Tōbatsu Pals & Allies | Rank #1 Hunter | **HUNTER SLASH!** | master swordsman sky-splitting downward cleave |
| **Kurimanju** | Tōbatsu Pals & Allies | Snack Senior | **SODA SPLASH!** | fizzy tidal wave crashing across the stage |
| **Shisa** | Tōbatsu Pals & Allies | Ramen Apprentice | **LION THUNDER!** | triple golden lightning bolts from above |
| **Furuhonya** | Tōbatsu Pals & Allies | Bookshop Pal | **CRAB RIBBON!** | binds the monster in ribbons, then fires bolts |
| **Pajama Green** | Tōbatsu Pals & Allies | Pajama Leader | **PAJAMA GROOVE!** | sanctuary circle heals the squad & rains starlight |
| **Chiikabu** | Tōbatsu Pals & Allies | Horned Tiny Friend | **BEETLE BONK!** | earth-shaking ground slam shockwave |
| **Ode** | Tōbatsu Pals & Allies | Gentle Prison Ally | **ODE SMASH!** | earth-shaking boulder shockwave |
| **Pochette Yoroi** | Yoroi Management Bureau | Crafts & Pouches | **POCHETTE FLASH!** | lightning-fast dash & delayed cross-cut |
| **Labor Yoroi** | Yoroi Management Bureau | Quests & Rewards | **PAYDAY STAMP!** | pillar of golden justice & squad heal |
| **Ramen Yoroi** | Yoroi Management Bureau | Ramen Rou Master | **GARLIC MAX!** | blazing garlic broth fire pillars |
| **Great Yoroi** | Yoroi Management Bureau | Chief Supervisor | **ROYAL ORDER!** | pillar of golden authority & squad heal |
| **Pajama Pink** | Tōbatsu Pals & Allies | Pajama Chorus | **STAR CHORUS!** | rain of glowing starlight spears from above |
| **Lop Usagi** | Special Usagi Variants | Fluffy Lop-Ear | **FLOPPY METEOR!** | rain of glowing light spears from the sky |
| **Magical Usagi** | Special Usagi Variants | Super Magical | **MAGICAL YAHA!** | giant magic circle & full-width pink laser beam |

### 8 camp pastimes, 4 victory scenes, and "Asks you `?`"

When no agent is actively working, the squad relaxes through 8 camp pastimes (rotating every 20 minutes) — including a Chiikawa-exclusive **Ramen Rou Feast** — or celebrates with 4 victory scenes (including **Giant Caramel Pudding**, **Weeding Exam Lv.3**, and **Giant Beetle Mimic**), or waits with a golden **`?`** when an agent's last message asked you a question:

![Camp pastimes, victories, and question state](docs/pastimes.png)

### 18 squad members

Characters are assigned in canonical Chiikawa roster order (default protagonist: **Chiikawa**; configurable in **Usagi Settings → Protagonist & Cast** to any of the 18 characters; slots #1–#16 are all distinct characters before the 2 Usagi variants appear) and persist per tab. Rename any tab to an English, Chinese, or Japanese name/alias (e.g. `Chiikawa` / `吉伊`, `Usagi` / `乌萨奇`, `Hachiware` / `小八`, `Kurimanju` / `栗子馒头`, `Shisa` / `狮萨`, `Furuhonya` / `古本屋`, `Ode` / `奥德`, `Pochette Yoroi` / `铠甲先生`, `Ramen Yoroi` / `拉面铠甲`, `Pajama Green` / `睡衣派对`) to pick that character!

![All 18 squad members animated](docs/roster.gif)

### 13 hourly rotating pixel scenes

Thirteen `2560×1440` pixel-art scenes rotate automatically every hour (click **Chiikawa · Day N** / `<Protagonist> · Day N` in the top-left corner or bind `usagi-chrome.next-scene` to cycle manually), with a live **0%–100% background blur** slider in Usagi Settings. Every panel gradient, border, accent color, stage strip, card backdrop, and scene monster follows the active scene:

![Pixel scenes and dynamic palettes](docs/scenes.gif)

1. **Starry Weeding Meadow** (`starry-meadow`) — Pink Chimera
2. **Golden Maple Autumn Camp** (`autumn-camp`) — Prison Goblin
3. **Giant Pudding Twilight** (`pudding-hill`) — Giant Beetle
4. **Pajama Party Night Stage** (`pajama-stage`) — Mushroom Fiend
5. **Magical Starlight Forest** (`magical-forest`) — Doll Witch
6. **Yaha Fireworks Festival** (`festival-fireworks`) — Dekatsuyo
7. **Kurimanju Starlight Onsen** (`starlight-onsen`) — Island Siren
8. **Sakura Moonlit Parade** (`sakura-parade`) — Mimic Pudding
9. **Hachiware's Starry Cave** (`hachiware-cave`) — Starlight cobalt & Hachiware sky-blue — Dekatsuyo
10. **Yoroi Labor & Quest Plaza** (`yoroi-bureau`) — Twilight indigo, warm lantern gold & mint — Pink Chimera
11. **Furuhonya's Moonlit Bookshop** (`furuhonya-stall`) — Plum velvet night & crab-blossom rose — Doll Witch
12. **Starlit Garden Banquet** (`grand-banquet`) — Emerald garden twilight, warm starlight gold & blossom pink — Mimic Pudding
13. **Siren Island Moonlit Cove** (`siren-cove`) — Deep sapphire cove, seafoam aqua & shell coral — Island Siren
*(Wave 3 Boss across all scenes: **Anoko**)*

### Top bar, Quota/Hooks/History stack & Chronicle

- **Clean full-width tab strip (`usagi-tabs`)**: the 52px top bar is dedicated to tabs (character portraits, project color bars, `+N` overflow, floating Zoom % HUD) plus `+` new menu, top-right **Usage Chronicle** chart button, and `Files` / `Changes` panel toggles. Per-provider quota cards live cleanly in the sidebar `[Quota]` tab.
- **Adaptive `SPACES`, `SQUAD` & Bottom Stack**: compact landmark `SPACES`, active/resting `SQUAD` cards (with `HP / MP / MEM`, `INN` `/compact`, unsent `Draft` badge, `★ Done` flowing glow, and Chronicle chips `HIT`, `CLEAR`, `WOUNDED`, `RAGE ×3`), and the foldable `[Quota] [History ▾] [Hooks]` stack.
- **Usagi Chronicle (`usagi-chronicle`)**: incrementally reads live agent transcripts every 6s for MEM context bars, `INN` (`/compact`), `Asks you ?`, real battle hits/tests/loot, **Since you left** away report, and **Usagi Log** (`Ctrl+Shift+J`).
  - **Hermes Agent:** Usagi Log (`Ctrl+Shift+J` → **Hermes**) automatically records new turn starts, completions, failures, and requests for input from local and connected remote terminals. Allow about 20 seconds for entries to appear. **History → Hermes** lists saved local sessions and supports resume; **History Sources → Hermes Sessions** controls only that tab. The activity log uses Herdr's status stream, not conversation text, and does not backfill turns. Quest Board (`Ctrl+Shift+H`) links to blocked Hermes terminals. Usage Chronicle does not yet include Hermes token usage.

---

## Requirements

| What | Why |
|---|---|
| [Herdr](https://herdr.dev) desktop app with `hc` on PATH | the app itself (macOS, Linux or Windows) |
| Python 3.10+ (`python3` on macOS/Linux, `python` on Windows) + [Pillow](https://pypi.org/project/pillow/) | usage gauges, session lists, Chronicle, background blur (`blur.py`), clipboard image paste, thumbnails, smart paste |
| Node.js 18+ (`node` on PATH) | multi-provider quota (`usagi-quota`), Usage Chronicle collector (`usagi-usage-drawer`), and extra CLI session scanners (`usagi-agent-sessions`) |
| SQLite CLI (`sqlite3` on PATH; install separately on Windows if missing) | Hermes and OpenCode saved history; SQLite-backed usage sources. In WSL mode install the CLI in the selected distribution. |
| `git` on PATH | git status summary in `SPACES` & repo color bars |
| Claude Code / Codex / Antigravity / other CLI agents (optional) | session lists, quota cards, and Usage Chronicle analytics |
| `ffmpeg` (optional) | video poster thumbnails in `results-panel` |
| `zstandard` (optional) | reading compressed Codex transcripts (`.jsonl.zst`) for `spaces.py` |

For Hermes in Windows WSL mode, install Python 3.10+ (`python3`), Node.js, SQLite CLI, Hermes, and Herdr Core in the active distribution. If you override `core` in Herdr's `settings.json`, use a path as seen from inside the distribution (for example, `~/.local/bin/herdr-core`).

```bash
python3 -m pip install pillow zstandard   # Windows: python -m pip install pillow zstandard
```

---

## Install

### Option 1 — Ask your agent (easiest)

In a Herdr terminal, ask Claude Code, Codex, or Antigravity:

```
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/cainevoss/herdr-usagi/tree/main
```

### Option 2 — Manual install (macOS / Linux)

```bash
git clone https://github.com/cainevoss/herdr-usagi /tmp/herdr-usagi
SRC=/tmp/herdr-usagi
H="$HOME/.config/herdr-app"
mkdir -p "$H/layouts" "$H/themes" "$H/backgrounds" "$H/mods"

# Copy mod.json FIRST for each mod so Herdr never auto-docks it into your active layout
for m in "$SRC"/mods/*/; do
  name=$(basename "$m")
  mkdir -p "$H/mods/$name"
  cp "$m/mod.json" "$H/mods/$name/mod.json"
  cp -R "$m"/* "$H/mods/$name/"
done

cp "$SRC"/layouts/* "$H/layouts/"
cp "$SRC"/themes/* "$H/themes/"
cp "$SRC"/backgrounds/* "$H/backgrounds/"
```

### Option 3 — Manual install (Windows PowerShell)

```powershell
git clone https://github.com/cainevoss/herdr-usagi "$env:TEMP\herdr-usagi"
$src = "$env:TEMP\herdr-usagi"; $h = "$HOME\.config\herdr-app"
foreach ($d in 'layouts','themes','backgrounds','mods') { New-Item -ItemType Directory -Force "$h\$d" | Out-Null }
foreach ($m in Get-ChildItem "$src\mods" -Directory) {
  New-Item -ItemType Directory -Force "$h\mods\$($m.Name)" | Out-Null
  Copy-Item "$($m.FullName)\mod.json" "$h\mods\$($m.Name)" -Force
  Copy-Item "$($m.FullName)\*" "$h\mods\$($m.Name)" -Exclude mod.json -Recurse -Force
}
Copy-Item "$src\layouts\*" "$h\layouts" -Force
Copy-Item "$src\themes\*" "$h\themes" -Force
Copy-Item "$src\backgrounds\*" "$h\backgrounds" -Force
```

Then **merge** `keys.json` into `~/.config/herdr-app/keys.json` (do not overwrite your existing keys):

```json
{
  "layout:usagi-pixel": {
    "cmd-w": "usagi-pane.close-session",
    "cmd-shift-w": "usagi-pane.close-pane",
    "ctrl-shift-s": "mod.open:session-search",
    "ctrl-shift-r": "layout.toggle:results",
    "ctrl-shift-h": "mod.open:usagi-help",
    "ctrl-shift-j": "mod.open:usagi-chronicle",
    "ctrl-shift-u": "mod.open:usagi-settings"
  },
  "terminal": {
    "ctrl-v": "smart-paste.paste"
  }
}
```

> **Updating later (`v1.2.0+`)**: once installed, open **Usagi Settings (`Ctrl+Shift+U`) → Updates & Shortcuts** and click **Check for Updates / Update Now** to hot-update in place without closing any terminals (an emerald dot also lights up on the footer bolt icon when a new release is available).

Verify mods and switch to `usagi-pixel`:

```bash
for m in "$HOME/.config/herdr-app"/mods/usagi-*/; do herdr-app check "$m"; done
herdr-app do layout.switch --name usagi-pixel
```

---

## Quick Start

| Shortcut / Action | What happens |
|---|---|
| `Cmd+Shift+L` (macOS) / `Ctrl+Shift+L` (Win) | Switch layouts (`usagi-pixel`, `main`, or alongside `frieren-pixel`!) |
| Click **`<Protagonist> · Day N`** (top-left) | Cycle immediately through all 13 pixel scenes & dynamic palettes |
| `Ctrl+Shift+U` or **Usagi Settings** (footer) | Open two-column settings: **EN / 简体中文** language switch, protagonist picker, 13 scenes & 0%–100% blur slider, Normal-Font toggle, Quota providers, History sources, Hook RPG effects |
| Click **Usage Chart** button (top-right) | Open **USAGE CHRONICLE** floating multi-agent analytics drawer (KPIs, trend charts, 53-week heatmap, logs/providers/models) |
| Click **`×N`** draft pill or **`Draft`** row in `SQUAD` | Jump to unsent-draft terminal and flash a rotating highlight border on all unsent panes |
| Click **`★ N done`** pill or glowing completed row | Jump to unviewed finished agent and clear its completion glow |
| `Ctrl+Shift+H` or red `HELP!` chip | Open interactive **Tōbatsu Quest Board** (Markdown view, reply, image paste/attach, Copy Session ID); `HELP!` stays pinned on navigation until confirmed, then clears & auto-closes in 0ms |
| `Cmd+W` / `Cmd+Shift+W` | Close the pane under the mouse pointer (or the focused pane when not hovering), dismissing front overlays first |
| Rename a tab to `Usagi` / `乌萨奇` / `Chiikawa` / `小八` / `栗子馒头` … | Pin that tab to that squad member |
| `Ctrl+Shift+J` or quill icon in `SQUAD` | Open **Usagi Log** (quests, hits, tests, questions, loot) |
| Click **`INN`** on a resting card | Send `/compact` to free conversation context |
| `Ctrl+Shift+S` | Search across Herdr / Claude / Codex sessions |
| `Ctrl+Shift+R` | Toggle Results & `LOOT DROPPED` file preview panel |
| Click `+N` at the end of tabs | Open overflow tab picker with portraits & live status |

---

## Credits & Attribution

- **Upstream Foundation**: Built upon [**CHO-kr/frieren**](https://github.com/CHO-kr/frieren) (Apache-2.0) and [**CHO-kr/frieren#1**](https://github.com/CHO-kr/frieren/pull/1) (`@HSUNEH`'s macOS/POSIX support), which in turn derive from [herdr-traveler](https://github.com/franky5440-afk/herdr-traveler) and Herdr's built-in mods (Apache-2.0). Full legal notices are in [`NOTICE`](NOTICE) and [`LICENSES/`](LICENSES/).
- **Pixel Font**: [Galmuri](https://github.com/quiple/galmuri) by Lee Minseo (`quiple`), licensed under SIL Open Font License 1.1 (`LICENSES/OFL-1.1-Galmuri.txt`).
- **Fan-Art Disclaimer**: *Chiikawa* (ちいかわ), Usagi, and all depicted characters are © Nagano. All character sprites, portraits, and background illustrations in this repository are non-commercial fan-art creations made strictly for personal desktop customization and are **not** covered by the Apache-2.0 license. If you hold rights to any visual asset and wish it removed, please open an issue.

---

## 中文说明

完整简体中文介绍与安装指南请参阅 [**README.zh-CN.md**](README.zh-CN.md)（点击顶部 `English | 简体中文` 随时一键切换）。

`herdr-usagi` 是一套专为 [Herdr](https://herdr.dev) 桌面端打造的 **乌萨奇 & 吉伊卡哇 16-bit 像素风主题布局**，同时原生支持 **macOS 与 Windows** 及主题内 **English / 简体中文一键切换**：

- **18 位原生高清 (`H=64`) 正统吉伊卡哇角色 + 13 套 2560×1440 场景与 0%–100% 实时背景模糊**：支持在「乌萨奇设置（`Ctrl+Shift+U`）」中任选主角、切换场景与拖动背景模糊滑块、开启常规字体（`normalFont`）及中英界面即时切换。
- **USAGE CHRONICLE 多 Agent 本地用量分析抽屉（`usagi-usage-drawer`）**：点击顶栏右上角柱状图按钮打开，悬浮不挤压终端，支持 `Today / 24h / 7d / 14d / 30d / All` 时间范围、按应用图标与 Provider/Model 筛选、**Total Cost / Requests / Real Total Tokens / Cache Hit Rate** 核心指标（点 `▾` 展开 4 列 Token 细分、点 KPI 卡片切换指标）、`24h–30d` 顶栏 Area/Bar 趋势图、**`All` 视图 53 周交互式活动热力图（点任意一天看 24h 分时明细）** 及 `Request Logs / Providers / Models` 分页明细表。
- **清爽 `SPACES` + 智能 `SQUAD` + 底部 `[Quota] [History ▾] [Hooks]` 标签栈**：支持多模型额度堆叠卡片（剩余/已用切换与倒计时，本地型 CLI 自动回退本地活跃卡片）、未发送草稿自动识别（`×N` 徽章 + `Draft` 标签 + 跳转旋转高亮框）、后台完成/提问提醒（`★ Done` / `? 向你提问`，查看即消）、交互式 `HELP!` 快捷回复弹窗（支持多行输入、剪贴板贴图/选图发送、复制 Session ID，切窗未确认保留提醒、确认后 0ms 即时清除关闭），以及主流 AI CLI 历史会话与 Hook RPG 特效监控。
- **与 `frieren-pixel` 完全解耦并行**：所有专属 mod 均采用 `usagi-*` 独立命名和独立共享键（`usagi.*`），可与 `frieren-pixel` 或内置布局并存随时切换，互不覆盖。
