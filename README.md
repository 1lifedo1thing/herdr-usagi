# Herdr Usagi (`herdr-usagi`)

A 16-bit pixel-art layout for the [Herdr](https://herdr.dev) desktop app (**macOS & Windows**), built for running multiple **Claude Code**, **Codex**, **Antigravity**, and other CLI agents side by side — dressed as an 18-member *Chiikawa* & Usagi Tōbatsu squad.

> Built upon and adapted from [**CHO-kr/frieren**](https://github.com/CHO-kr/frieren) (Apache-2.0) and [**CHO-kr/frieren#1**](https://github.com/CHO-kr/frieren/pull/1) (`@HSUNEH`'s macOS/POSIX compatibility), expanded into an independent *Chiikawa* / Usagi pixel universe with **18 native-HD characters**, **18 signature special moves**, **13 hourly rotating scenes**, **9 monsters**, **8 camp pastimes**, **4 victory scenes**, **21 pixel CLI vendor logos**, and full **macOS + Windows** support.

![Usagi Pixel layout in Herdr](docs/usagi-pixel.png)

**What it brings to Herdr:**

- **18 native-HD (`H=64`) canonical Chiikawa & Usagi squad members** (16 distinct canonical characters across 4 worldbuilding groups + 2 classic Usagi variants at slots #17–18, with selectable protagonist defaulting to **Chiikawa**), each with 10+ animated motions, custom portraits, Chinese/Japanese/English tab-name aliases, and a unique signature special move.
- **Live Tōbatsu Battle Stage** above your terminals: 3-wave fights against 8 canonical scene monsters + Boss **Anoko**, 15 distinct tool-activity animations, SP gauges, **18 signature specials**, **8 camp pastimes** (including a Chiikawa-exclusive **Ramen Rou Feast**), and **4 victory scenes** (including **Giant Caramel Pudding**, **Weeding Exam Lv.3**, and **Giant Beetle Mimic**).
- **13 hourly rotating pixel scenes & dynamic palettes**: every hour (or click **Chiikawa · Day N** / `<Protagonist> · Day N` in the top-left corner), the 2560×1440 background, every RPG window gradient, accent color, stage strip, card backdrop, and scene monster shift together.
- **Full `CHO-kr/frieren` tool parity — on BOTH macOS and Windows**:
  - **Tabbed Session Stack (`[Herdr] [Claude] [Codex]`)** with live badges, date/kind filters, space sorting (`spaces.json`), Remote Control, pane-set restoration (`◫ +N`), account switching, Claude↔Codex handover (`⇄`), and safe deletion (Trash / Recycle Bin).
  - **Usagi Chronicle (`usagi-chronicle`)**: reads live agent transcripts incrementally every 2s for **MEM** context bars, **INN** (`/compact`), **Asks you `?`**, real battle hits/tests/loot, **Since you left** away report, and **Usagi Log** (`Ctrl+Shift+J`).
  - **Tōbatsu Quest Board (`usagi-help`, `Ctrl+Shift+H`)**: answer waiting agents' single-choice prompts across all spaces.
  - **Aligned pixel chrome + 21 pixel CLI vendor logos**: crisp 16×16 pixel logos for Claude Code, Codex, Antigravity, Gemini, Cursor, Copilot, Grok, Pi, OpenCode, Amp, Kimi, Kiro, Crush, Goose, Hermes, Qoder, DeepSeek, Oh-My-Pi, Pig, Shell, and Agent.
  - **Usage gauges (`usage-gauge`)**, **★ roomiest `+` menu (`usagi-new-menu`)**, **Results & `LOOT DROPPED` (`results-panel`, `Ctrl+Shift+R`)**, **Session Search (`Ctrl+Shift+S`)**, and **Smart Paste (`Ctrl+V`)**.

---

## Comparison with Upstream (`CHO-kr/frieren`)

| Dimension | `CHO-kr/frieren` (`main`) | `herdr-usagi` |
|---|---|---|
| Platforms | Windows only | **macOS & Windows** (COLRv0 + optimized macOS layered fonts & POSIX scripts) |
| Characters | 16 (Frieren party) | **18** (16 distinct canonical Chiikawa characters + 2 Usagi variants, native `H=64` HD, selectable protagonist) |
| Signature Specials | 16 | **18** unique specials with custom banners & FX |
| Hourly Scenes & Palettes | 7 | **13** (`2560×1440` scenes + 13 stage strips + 26 card backdrops) |
| Monsters & Boss | 8 (7 + Stone Golem) | **9** (8 scene monsters + Boss **Anoko**) |
| Camp Pastimes | 7 | **8** (adds Chiikawa **Ramen Rou Feast**) |
| Victory Scenes | 3 | **4** (adds **Giant Caramel Pudding** + Weeding Exam Lv.3 + Giant Beetle) |
| Motion Showcase Rows | 9 × 3 chars | **10 × 4 chars** (adds **Feasting at camp**) |
| Pixel CLI Vendor Logos | — | **21** 16×16 pixel vendor icons on pane headers & session panels |

---

## Usagi Pixel

### The squad acts out what each agent is doing

`usagi-party` reads each agent's screen every 1.5 seconds and classifies its work into 15 tool kinds, driving both the native-HD party card animations and the battle stage moves below.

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

Thirteen `2560×1440` pixel-art scenes rotate automatically every hour (click **Chiikawa · Day N** / `<Protagonist> · Day N` in the top-left corner or bind `usagi-chrome.next-scene` to cycle manually). Every panel gradient, border, accent color, stage strip, card backdrop, and scene monster follows the active scene:

![Pixel scenes and dynamic palettes](docs/scenes.gif)

1. **Starry Weeding Meadow** (`starry-meadow`) — Pink Chimera
2. **Ramen Rou Lantern Alley** (`rou-ramen`) — Prison Goblin
3. **Giant Pudding Twilight** (`pudding-hill`) — Giant Beetle
4. **Pajama Party Night Stage** (`pajama-stage`) — Mushroom Fiend
5. **Magical Starlight Forest** (`magical-forest`) — Doll Witch
6. **Yaha Fireworks Festival** (`festival-fireworks`) — Dekatsuyo
7. **Kurimanju Starlight Onsen** (`starlight-onsen`) — Island Siren
8. **Giant Omurice Dawn Meadow** (`omurice-dawn`) — Mimic Pudding
9. **Hachiware's Starry Cave** (`hachiware-cave`) — Starlight cobalt & Hachiware sky-blue — Dekatsuyo
10. **Yoroi Labor & Quest Plaza** (`yoroi-bureau`) — Twilight indigo, warm lantern gold & mint — Pink Chimera
11. **Furuhonya's Moonlit Bookshop** (`furuhonya-stall`) — Plum velvet night & crab-blossom rose — Doll Witch
12. **Infinite White Rice Spring** (`rice-fountain`) — Jade starlight spring, warm butter cream & terracotta — Mimic Pudding
13. **Siren Island Moonlit Cove** (`siren-cove`) — Deep sapphire cove, seafoam aqua & shell coral — Island Siren
*(Wave 3 Boss across all scenes: **Anoko**)*

### Top bar, usage gauges, tabbed sessions & Chronicle

- **Usage gauges & Usagi inventory tabs**: aligned 52px top bar with per-account Claude/Codex plan usage, pace ticks, `★` roomiest highlight, `Results` toggle, `+N` tab overflow picker, project color bars, and Usagi pixel portraits.

  ![Aligned top bar with usage gauges and Usagi tabs](docs/topbar.png)

- **Chiikawa Spots, Squad Cards & Tabbed Session Stack**: 8 pixel destination tiles (Chiikawa House, Ramen Rou, Weeding Meadow, Yoroi Market, Magical Forest, Pudding Hill, Pajama Stage, Onsen Bath), native-HD squad cards (automatically adding **HP / MP / MEM** bars, **`INN`** `/compact`, and Chronicle outcome chips `HIT`, `CLEAR`, `WOUNDED`, `RAGE ×3` for active Claude/Codex accounts), and the unified `[Herdr] [Claude] [Codex]` tabbed session stack.

  ![Sidebar with Chiikawa Spots, Squad cards, and tabbed sessions](docs/spaces.png)

---

## Requirements

| What | Why |
|---|---|
| [Herdr](https://herdr.dev) desktop app with `hc` on PATH | the app itself (macOS or Windows) |
| Python 3.10+ (`python3` on macOS/Linux, `python` on Windows) + [Pillow](https://pypi.org/project/pillow/) | usage gauges, session lists, Chronicle, thumbnails, smart paste |
| `git` on PATH | git status summary in Chiikawa Spots & repo color bars |
| Claude Code / Codex desktop apps (optional) | Claude & Codex session lists and usage gauges |
| `ffmpeg` (optional) | video poster thumbnails in `results-panel` |
| `zstandard` (optional) | reading compressed Codex transcripts (`.jsonl.zst`) for `spaces.py` |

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
    "ctrl-shift-s": "mod.open:session-search",
    "ctrl-shift-r": "layout.toggle:results",
    "ctrl-shift-h": "mod.open:usagi-help",
    "ctrl-shift-j": "mod.open:usagi-chronicle"
  },
  "terminal": {
    "ctrl-v": "smart-paste.paste"
  }
}
```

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
| Click **Chiikawa · Day N** (top-left) | Cycle immediately through all 13 pixel scenes & dynamic palettes |
| `Ctrl+Shift+U` or **Usagi Settings** | Open two-column theme settings (protagonist picker, scenes, hooks, history, language) |
| Rename a tab to `Usagi` / `乌萨奇` / `Chiikawa` / `小八` / `栗子馒头` … | Pin that tab to that squad member |
| `Ctrl+Shift+H` or red `HELP!` chip | Open **Tōbatsu Quest Board** to answer waiting agents' prompts |
| `Ctrl+Shift+J` or quill icon in `SQUAD` | Open **Usagi Log** (quests, hits, tests, questions, loot) |
| Click **`INN`** on a resting card | Send `/compact` to free conversation context |
| `Ctrl+Shift+S` | Search across all Herdr / Claude / Codex sessions |
| `Ctrl+Shift+R` or `Results` button | Toggle Results & `LOOT DROPPED` file preview panel |
| Click `+N` at the end of tabs | Open overflow tab picker with portraits & live status |

---

## Credits & Attribution

- **Upstream Foundation**: Built upon [**CHO-kr/frieren**](https://github.com/CHO-kr/frieren) (Apache-2.0) and [**CHO-kr/frieren#1**](https://github.com/CHO-kr/frieren/pull/1) (`@HSUNEH`'s macOS/POSIX support), which in turn derive from [herdr-traveler](https://github.com/franky5440-afk/herdr-traveler) and Herdr's built-in mods (Apache-2.0). Full legal notices are in [`NOTICE`](NOTICE) and [`LICENSES/`](LICENSES/).
- **Pixel Font**: [Galmuri](https://github.com/quiple/galmuri) by Lee Minseo (`quiple`), licensed under SIL Open Font License 1.1 (`LICENSES/OFL-1.1-Galmuri.txt`).
- **Fan-Art Disclaimer**: *Chiikawa* (ちいかわ), Usagi, and all depicted characters are © Nagano. All character sprites, portraits, and background illustrations in this repository are non-commercial fan-art creations made strictly for personal desktop customization and are **not** covered by the Apache-2.0 license. If you hold rights to any visual asset and wish it removed, please open an issue.

---

## 中文说明

`herdr-usagi` 是一套专为 [Herdr](https://herdr.dev) 桌面端打造的 **乌萨奇 & 吉伊卡哇 16-bit 像素风主题布局**，同时原生支持 **macOS 与 Windows**，基于 [**CHO-kr/frieren**](https://github.com/CHO-kr/frieren) 与 [**CHO-kr/frieren#1**](https://github.com/CHO-kr/frieren/pull/1) 改造并全面扩容升级：

- **18 位原生高清 (`H=64`) 正统吉伊卡哇角色与组织架构**：前 16 席全部为互不重复的原著经典角色（核心三人组：吉伊卡哇、乌萨奇、小八；讨伐伙伴与盟友：飞鼠、海獭师傅、栗子馒头、狮萨、古本屋、睡衣派对·绿、小独角仙、奥德、睡衣派对·粉；铠甲管理部：便携包之铠、劳动之铠、拉面之铠、伟大之铠），后 2 席保留经典乌萨奇形态（垂耳、魔法）；支持在「乌萨奇设置 → 主角与角色」中任选主角（默认吉伊卡哇）及中/日/英标签名别名指定单窗口角色。
- **18 种专属必杀技 + 9 种原著反派怪物 + 15 种工具动作**：满 SP 或终结波次时全屏暗场拉出金色横幅释放专属必杀技，对抗粉色奇美拉、大强（Dekatsuyo）、塞壬人鱼等原著反派，Wave 3 迎战大 Boss **那孩子（Anoko）**。
- **13 张 2560×1440 吉伊卡哇原著地标像素场景每小时自动轮换**：星夜除草草地、郎拉面灯笼巷、大布丁暮色山坡、睡衣派对夜舞台、魔法星光森林、烟花祭典、栗子馒头星夜温泉、大蛋包饭晨曦草地，以及 5 套重绘原著地标场景（小八的星空洞穴之家、铠甲先生讨伐劳动所、古本屋暖灯旧书摊、无限白米涌泉广场、人鱼岛星海港湾），点击左上角 `Chiikawa · Day N`（或当前主角名）即可立刻切下一场景，全窗口配色、舞台、卡片背景与怪物同步联动。
- **8 种营地休闲 + 4 种胜利彩蛋**：独家加入 **郎拉面大餐** 与 **巨大焦糖布丁胜利**、除草 3 级考试、大甲虫宝箱怪，以及 Agent 提问时的金色 `?` 提示。
- **全功能完整同步 + 双平台支持**：`usagi-chronicle`（MEM 上下文条、`INN` `/compact`、真实报错/测试/掉落战利品、离开报告与 `Ctrl+Shift+J` 日志）、`usagi-help`（`Ctrl+Shift+H` 快速回复弹窗）、`[Herdr] [Claude] [Codex]` 标签页式会话栈、21 款 16×16 像素 CLI 厂商图标、精准对齐的 52px 顶栏与 28px 标题栏，且在 macOS 下内置分层字体去重优化避免 QuickJS 内存溢出。
- **与 `frieren-pixel` 完全解耦并行**：所有专属 mod 均采用 `usagi-*` 独立命名和独立共享键（`usagi.*`），可与 `frieren-pixel` 并存随时切换，互不覆盖。
