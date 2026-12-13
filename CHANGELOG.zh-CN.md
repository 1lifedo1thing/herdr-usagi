# 更新日志（Changelog）

<p align="center">
  <a href="CHANGELOG.md">English</a> | <strong>简体中文</strong> · <a href="README.zh-CN.md">返回首页</a>
</p>

本文件记录 **Herdr Usagi（`herdr-usagi`）** 的所有重要版本演进。

格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 规范，版本号遵循 [语义化版本（SemVer 2.0.0）](https://semver.org/lang/zh-CN/)。

---

## [1.3.0] - 2026-12-13

### 新增

- **[乌萨奇编辑器](mods/usagi-editor/README.md)**（`@marchcat` 的 [#9](https://github.com/cainevoss/herdr-usagi/pull/9)）：在终端旁浏览和编辑本地或已配对 Linux 主机上的文件，支持查找替换和图片预览。若磁盘上的文件已更改，保存时会保留草稿，避免覆盖外部修改。编辑器支持 macOS 和 Linux，暂不支持 Windows 和 WSL。
- **终端文件链接**：按住 Cmd（macOS）或 Ctrl（Linux）点击终端识别的文件路径，即可打开终端所在主机上的文件。链接包含行列号时会跳到相应位置，指定范围时则跳到起点。

### 文档

- **Hermes 任务日志**（`@marchcat` 的 [#8](https://github.com/cainevoss/herdr-usagi/pull/8)）：补充了开关不可用时如何安装和验证可选的 [Hermes 观察插件](mods/usagi-chronicle/usagi_hermes_log/README.md) 的说明。

---

## [1.2.4] - 2026-12-10

合入社区贡献者 `@marchcat` 的 **PR [#7](https://github.com/cainevoss/herdr-usagi/pull/7)**，以更干净的 profile 级一键开关 **Hermes 任务日志**（`usagi-hermes-log` `v0.4.1`）取代 `v1.2.3` 中的多 Shell 包装脚本与 `+` 菜单启动变通方案。

### 新增（Added）

- **Profile 级一键开启 Hermes 任务日志（`usagi-chronicle`、`usagi-settings`）**（[#7](https://github.com/cainevoss/herdr-usagi/pull/7)）：在「乌萨奇设置 → Hook 视觉特效」中新增默认关闭的 **启用 Hermes 任务日志** 开关（由 `hermes_follow.py` 与升级后的 `usagi-hermes-log` `v0.4.1` 观察插件驱动）。开启后，当前 Hermes 配置下新创建的本地对话（无论从 Herdr 标签页还是直接终端执行 `command hermes` 启动）均可自动在冒险日志中记录每轮完成的耗时与简短本地提问/回复预览，不回溯旧会话，并在启用时段内自动隐藏重复的纯状态启动/完成行，同时保留终端协助与报错提示。

### 变更与移除（Changed / Removed）

- **移除旧版 Shell 包装与启动器变通（`usagi-chronicle`、`usagi-new-menu`、`usagi-settings`）**（[#7](https://github.com/cainevoss/herdr-usagi/pull/7)）：清理 `hermes-shell.{sh,fish,ps1}`、`hermes_log_launch.py`、`+` 菜单启动器包装以及旧 `hermesLogPreviews` 偏好项，统一收口为单一 profile 开关（通过 `updater.py` 热更新时会自动清理 `mods/usagi-chronicle/` 内的已移除旧文件）。

---

## [1.2.3] - 2026-12-08

合入社区贡献者 `@marchcat` 的 **PR [#6](https://github.com/cainevoss/herdr-usagi/pull/6)**（Hermes 冒险日志增强、讨伐任务板审批原因、多 Shell 可选包装函数及 History 列表渲染修复），并正式发布包含 `v1.2.1`–`v1.2.3` 全部更新的 **GitHub Latest Release**。

### 新增（Added）

- **Hermes 冒险日志与讨伐任务板增强**（[#6](https://github.com/cainevoss/herdr-usagi/pull/6)）：配置内置 `usagi_hermes_log` 观察插件后，从 `+` 菜单启动的新本地 Hermes 会话将记录轮次耗时、编辑/测试工具结果及简短的本地提问与回复预览；讨伐任务板新增展示 Hermes 等待审批的原因并支持一键跳转对应标签页；同步提供适用于 **Bash、Zsh、Fish、PowerShell** 的可选 Shell 函数及「乌萨奇设置 → Hook 视觉特效」中的 **Hermes 冒险日志预览**隐私开关。

### 修复（Fixed）

- **修复 History 历史列表渲染报错（`usagi-agent-sessions`）**（[#6](https://github.com/cainevoss/herdr-usagi/pull/6)）：补齐 `mods/usagi-agent-sessions/main.js` 缺失的 `setShared` 导入，解决 Hermes 与 Antigravity 历史列表加载后报 `setShared is not defined` 的问题，并补充回归测试（`history-render.test.mjs`）。

---

## [1.2.2] - 2026-12-08

全面加固 **Linux**、**原生 Windows** 与 **Windows WSL** 兼容性（覆盖背景模糊、一键热更新、额度卡片、标签页会话缓存、Hook 日志及跨平台测试），按语义化版本规范正式发布 `v1.2.2` 使 `main`、`version.json` 与最新版本标签完全对齐，不改写历史 `v1.2.1` 标签且不触碰社区 PR #1–#5 代码。

### 修复（Fixed）

- **Windows WSL 运行时路径对齐（`usagi-chrome`、`usagi-settings`、`usagi-hooks`、`usagi-quota`、`usagi-tabs`）**：修复 WSL 模式下 `usagi-chrome` 实时背景模糊与 `usagi-quota` 额度脚本未按 `settings()?.wsl` 切换相对路径 `./mods/...` 与 `cwd: appHome()` 的问题；将 `usagi-settings` 中 WSL Hook 包装命令自动转为 `/mnt/<drive>/...`；对齐 `usagi-hooks` 与 `usagi-tabs` 在 WSL 下的会话缓存目录（`~/.local/share/herdr-sessions`）。
- **原生 Windows 解释器回退、防闪黑窗与文件锁韧性（`usagi-chrome`、`usagi-settings`、`blur.py`、`updater.py`、`usagi-quota`）**：为模糊与热更新补充 `python` → `py -3` → `python3` 回退（带 `-X utf8` 与 `isTimeoutFailure` 超时短路保护，收到合法 JSON 或超时立即停止）；原生 Windows 下 `usagi-quota` 跳过无效的 POSIX `sh -c` 探测；为 `blur.py` 的 `ffmpeg` 回退补充 `CREATE_NO_WINDOW` 消除闪黑窗；为 `blur.py`/`updater.py` 原子替换增加 Windows/DrvFs 瞬时文件锁重试；兼容 Windows CRLF 换行与反斜杠布局路径。
- **Linux 与低版本 Python 兼容（`updater.py`、测试套件）**：为 `updater.py` 添加 `from __future__ import annotations` 兼容 Python 3.8/3.9（Debian 11 / Ubuntu 20.04 / RHEL 9 / macOS 系统 `/usr/bin/python3`）；在 `atomic_write_bytes` 的幂等快路径与写入路径均保护 POSIX `chmod` 避免 WSL DrvFs 报错；补充 Linux 发行版 SSL CA 证书路径回退；修复测试脚本在 `win32` 下硬编码 `python3` 与 CRLF 检出问题，并新增覆盖真实 `main.js` 回退循环与 WSL 行为的 mock-`exec` 集成测试。

---

## [1.2.1] - 2026-12-08

彻底解决全屏 Alt-Screen TUI Agent（**Pi**、**oh-my-pi**、**OpenCode**）的 12～20 秒输入卡顿与滚屏抢占问题，修复切换 Herdr 布局后主题场景切换锁死 Bug，全面升级 **13 套像素主题场景**并扩充 **20 款 `SPACES` 地标头像**，同时完善面向 `v1.2.0` 老用户的无感热更新缓存清理与旧场景迁移机制。

### 新增（Added）

- **USAGE CHRONICLE 支持展示 Hermes Agent 用量**（[#5](https://github.com/cainevoss/herdr-usagi/pull/5)）：在 **USAGE CHRONICLE**（`usagi-usage-drawer`）中新增 Hermes 筛选统计，读取本机 `HERMES_HOME`（默认 `~/.hermes`）近期 `logs/agent.log` 并通过 `sqlite3` 识别本机会话的 Token 记录（不读取对话正文，不计入网关会话）。
- **12 款全新 `SPACES` 像素地标头像（`usagi-spaces`，8 → 20 款）**：新增 `cave`（小八洞穴）、`bookshop`（古本屋书摊）、`omurice`（巨型蛋包饭）、`rice`（无限白米泉）、`fireworks`（烟火祭河岸）、`cove`（人鱼星海湾）、`pouch`（铠甲手工铺）、`bureau`（讨伐任务板）、`reward`（报酬兑换屋）、`greenhouse`（星光花房）、`camp`（金秋营火）、`sakura`（樱花月桥），与原有 8 款地标及世界地图共组成 21 张 `64×64` 图标，配齐中英双语名称与自动化一致性校验。

### 变更（Changed）

- **13 套像素主题背景全面升级（`backgrounds/`、`usagi-party`、`usagi-pane`、`usagi-chrome`）**：9 套保留场景全部替换为 96 色像素管线压制新图，另 4 套接入高完成度新图（`pudding-hill` 原地升级；`rou-ramen` → **金秋枫叶全员露营祭** `autumn-camp`、`omurice-dawn` → **樱花月夜灯会大巡游** `sakura-parade`、`rice-fountain` → **全员星光花园茶会** `grand-banquet`），同步重建全部 13 张底部舞台条与 26 张小队卡片背景，并完整保留 `rou-ramen`、`omurice-dawn`、`rice-fountain` 与 `amber-cafe` 的 `LEGACY_SCENES` 无缝迁移。

### 修复（Fixed）

- **全屏 TUI Agent（如 `pi`）启动后输入卡顿 12～20 秒与滚屏抢占（`usagi-party`, `usagi-help`）**：在 `herdr-core` 中，`hc read --lines N`（`N > 0`）表示“除当前屏幕外额外向上翻页抓取 N 行历史滚屏”，对处于 `idle` 状态的全屏 Alt-Screen 应用会向终端自动发送模拟上滚与恢复视图输入，与 `pi` 产生长达 12～20 秒的输入抢占。现将 `UsagiParty` 的 2.5s 焦点草稿探测与 3.5s 后台状态轮询统一改为默认 `--lines 0`（仅读取当前可见屏幕，单次耗时 `5~9ms`，零滚屏注入，未发送草稿检测、待确认提示识别与战斗动作分类均保持完整）；同时 `UsagiHelp`（`Ctrl+Shift+H`）仅在目标处于 `working` / `blocked` / `error`（`herdr-core` 保证不发送滚屏输入）时请求 `--lines 160` 上下文，在 `idle` / `done` 终端下只读当前可见屏幕——实测在已打开终端内启动 `pi` 至可交互耗时由 `~3.1s` 降至 `~0.86s`，启动后立即打字回显由 `~20.4s` 恢复为即时响应。
- **切换 Herdr 布局后点击左上角无法切主题的锁死问题（`usagi-chrome`）**：此前切回 `usagi-pixel` 布局时，`init()` 在挂载第 0ms 立刻发起的 `readTextFile()` 会偶发永久悬空，导致裸布尔锁 `this.applying` 永久停留在 `true`，阻塞左上角切场景、乌萨奇设置里的场景/字体/模糊切换以及每小时自动轮换。现将挂载初始同步延后 `150ms` 避开挂载高峰，为 `readTextFile` / `writeTextFile` / 模糊 I/O 加上 `raceTimeout` 超时保护与 `fs.readFile` 兜底，在 `close()` 中清理生命周期状态，并改用带超时自愈与 `try...finally` 保护的代次锁（`applyGen` + TTL 截止时间）。
- **老版本 `v1.2.0` → `v1.2.1` 无感热更新与旧缓存清理（`usagi-settings/updater.py`、`usagi-chrome`、`usagi-help`）**：`updater.py` 现会自动清理已退休的 `usagi-pixel-*.png` 背景（不碰 `frieren-pixel-*` 或其他主题图）、在背景更新时清空 `backgrounds/.usagi-blur/` 过期模糊缓存、通过 `LEGACY_SCENES` 自动修正布局文件中指向旧场景或已清空缓存的路径、将 `mods/usagi-spaces/places.json` 加入用户数据白名单，并在仅子模块变动时触发 `main.js` 写事件确保热重载；同时 `usagi-chrome` 内置一次性升级缓存迁移（`usagi.bgCacheRev`），确保经旧版 `v1.2.0` 热更新脚本升级的用户也能自动清空过期模糊图与退休背景；`usagi-help` 弹窗底图也已接入 `LEGACY_SCENES` 映射。
- **舞台条切片脚本依赖解耦（`tools/art/stage_art.py`、`tools/art/anim.py`）**：将 `colrfont`（`fontTools`）改为仅在字体构建函数内延迟导入，并新增 `--strips-only` 参数，仅重切舞台条时不再依赖 `fontTools`。

---

## [1.2.0] - 2026-12-07

新增主题语义化版本号、底栏更新提示与「乌萨奇设置」内置**一键原子热更新**；完整合入社区 **Hermes Agent** 集成（[#4](https://github.com/cainevoss/herdr-usagi/pull/4)）、**Antigravity** 用量统计修复（[#3](https://github.com/cainevoss/herdr-usagi/pull/3)）、**Linux** 彩色像素精灵渲染（[#1](https://github.com/cainevoss/herdr-usagi/pull/1)）与本机空间创建定位（[#2](https://github.com/cainevoss/herdr-usagi/pull/2)）；恢复顶部舞台流畅帧率与空闲营地休息表现，加入鼠标指向优先关闭快捷键（`Cmd+W` / `Cmd+Shift+W`），并移除实验性的窗格就地折叠功能。

### 新增（Added）

- **内置版本号标识与一键无感热更新（`usagi-settings`, `usagi-chrome`）**：「乌萨奇设置（`Ctrl+Shift+U`）→ 版本更新与快捷键」新增当前版本号徽章（`v1.2.0+`）、在线检查更新与一键热更新按钮（`updater.py` 在临时目录完整校验全部 JSON 与压缩包路径安全后，按 `mod.json` 最先写、`main.js` 最后写、`usagi-settings` 最后更新的顺序原子替换），无需关闭任何运行中的终端，完整保留个人 `settings.json`、自定义快捷键、`jobs.json` 角色分配与已缓存的模糊壁纸，并原生兼容 Windows WSL 路径转换；发现新版本时左侧底栏闪电按钮还会亮起翠绿提示点。
- **Hermes Agent 全链路支持**（[#4](https://github.com/cainevoss/herdr-usagi/pull/4)）：
  - **乌萨奇日志（`Ctrl+Shift+J` → `Hermes`）**：通过 Herdr 状态事件流（`hermes_events.py`）自动记录本机与远程连接终端的新回合开始、完成、报错与等待输入事件，不抓取终端隐私对话正文。
  - **历史会话（`History → Hermes`）**：从本地 `state.db` 读取已保存会话，支持跨 POSIX、PowerShell、fish 启动包装层及 Windows WSL 环境精准匹配与一键恢复。
  - **讨伐任务板（`Ctrl+Shift+H`）与历史源开关**：为阻塞中的 Hermes 终端提供隐私安全的跳转卡片（不读取可能含密钥提示的屏幕文本），并在「乌萨奇设置 → 历史来源」中新增 **Hermes 会话** 独立开关。
- **鼠标指向优先关闭快捷键（`Cmd+W` / `Cmd+Shift+W`）**：优先关闭鼠标当前所指向的终端窗格（未指向窗格时关闭当前焦点窗格），在前置抽屉或弹窗（`USAGE CHRONICLE`、`HELP!`、`乌萨奇设置`、`Hook 日志` 等）打开时优先关闭浮层而不误杀后台终端，并在单空间最后一个标签页按 `Cmd+W` 时平滑替换为新终端标签。

### 变更（Changed）

- **顶部讨伐舞台流畅帧率与空闲营地休息（`usagi-pane`）**：恢复 `95ms` 战斗 / `160ms` 营地的顺滑步进节奏（窗口失焦自动降频至 `600ms`、隐藏时完全暂停），保留营地各像素物件独立动画周期，并确保无任务的空闲 Agent、已查看的完成窗格与普通 Shell 终端真正在营地休息（同标签混合战斗时非工作伙伴也在场边休息）。

### 移除（Removed）

- **实验性窗格就地折叠（Pane Collapse）**：移除窗格标题栏收起/展开按钮、透明占位窗格、`collapsed-panes` 底部槽位及 `usagi-pane.split-right` / `split-down` 分屏键位包装，恢复 Herdr 原生 0ms 分屏与放大体验，并在升级启动与热更新时自动清理旧版残留占位窗格与废弃键位。

### 修复（Fixed）

- **USAGE CHRONICLE 漏统计部分 Antigravity 用量**（[#3](https://github.com/cainevoss/herdr-usagi/pull/3)）：当 SQLite 数据库不存在 `-wal` 且文件签名未变化时，安全回退至 `?mode=ro&immutable=1` 只读查询，并升级采集缓存版本号以自动补回此前漏计的 Antigravity 用量。
- **连接远程机器时新建本机空间落到远程主机**（[#2](https://github.com/cainevoss/herdr-usagi/pull/2)）：新建空间时显式传入 `{ machine: m ?? "" }`，确保焦点在远程机器上时点击「本机（This computer）」的 `+` 始终在本机创建工作空间。
- **Linux 下角色与战斗精灵显示单色剪影**（[#1](https://github.com/cainevoss/herdr-usagi/pull/1)）：在 Linux 平台启用与 macOS 相同的 `.ttf.layers.json` 分层彩色像素渲染（`usesSpriteLayers()`），修复 COLRv0 字体在 Linux 下的单色剪影问题。

### 致谢（Contributors）

- 衷心感谢 [@marchcat](https://github.com/marchcat) 贡献 Linux 彩色精灵渲染（[#1](https://github.com/cainevoss/herdr-usagi/pull/1)）、本机空间创建定位（[#2](https://github.com/cainevoss/herdr-usagi/pull/2)）、Antigravity 用量统计修复（[#3](https://github.com/cainevoss/herdr-usagi/pull/3)）与 Hermes Agent 完整集成（[#4](https://github.com/cainevoss/herdr-usagi/pull/4)）！

---

## [1.1.0] - 2026-12-06

重磅功能扩展版本：新增 **USAGE CHRONICLE** 悬浮多 Agent 用量分析抽屉、多厂商堆叠 **Quota** 额度卡片、支持贴图与确认驱动 0ms 同步的交互式 **`HELP!` 讨伐任务板**、未发送 **Draft** 草稿追踪、RPG **Hook 实时监控**、**0%–100% 实时背景模糊**、**18 位正统吉伊卡哇角色 + 13 套像素场景**，以及主题内 **English / 简体中文** 实时热切换。

### 新增（Added）

- **USAGE CHRONICLE 多 Agent 用量与趋势分析抽屉（`usagi-usage-drawer`）**：右侧悬浮浮层不挤压终端布局，聚合 Claude Code、Codex、Antigravity、OpenCode、Pi、Gemini、Kimi、Copilot 本地用量；支持 `Today / 24h / 7d / 14d / 30d / All` 时间范围、应用图标与 `Provider / Model` 筛选、**总花费 / 请求数 / 真实总 Tokens / 缓存命中率** 四大 KPI（点 `▾` 展开 4 列 Token 细分，点卡片切换指标）、**Area / Bar** 趋势图、`All` 视图 **53 周交互式活动热力图（点任意一天看 24 小时分时明细）**，以及 `Request Logs / Providers / Models` 分页排行榜。
- **多厂商额度堆叠面板（`usagi-quota`）**：侧栏默认开启，支持 **剩余（Left）/ 已用（Used）** 模式切换、5 小时与周配额进度条 + 重置倒计时，以及本地型 CLI 的 5h/7d 活跃度自动回退卡片。
- **交互式 `HELP!` 讨伐任务板（`usagi-help`, `Ctrl+Shift+H`）**：清洗后的 Markdown 对话视图与 Raw 原始屏幕切换、多行回复（`Cmd/Ctrl+Enter`）、剪贴板贴图与文件上传（`hc put`）、单选/多选交互向导、一键复制 Session ID，以及精准的确认驱动 0ms 状态同步（待确认提示未处理前切窗保留 `HELP!`，回答已结束停在普通输入框时切入即消）。
- **未发送草稿检测与后台完成提醒（`usagi-party`）**：自动识别主流 AI CLI 输入框中已打字未发送的草稿（`×N` 乌萨奇徽章、`Draft` 标签与跳转多窗格旋转高亮边框），以及未查看的后台完成（`★ Done` 流光边框）与追问（`? 向你提问`）提醒。
- **双栏乌萨奇设置中心（`usagi-settings`, `Ctrl+Shift+U`）与中英实时双语 UI**：支持 **English ↔ 简体中文** 零重启切换、常规系统字体模式（`normalFont`）、**18 位正统吉伊卡哇角色**主角选择（单源真值 `tools/chiikawa-manifest.json` + `tools/sync_theme.py`）、**13 套每小时轮换场景 + 0%–100% 实时背景模糊滑块**（`blur.py`）、右上角悬浮 16-bit **缩放百分比 HUD**、**21 款像素 CLI 图标**、多来源历史会话栈与 RPG **Hook 监控弹窗**（`usagi-hooks`）。

### 修复（Fixed）

- **稀疏 `StageCanvas` 舞台渲染器与打字零阻塞优化（`usagi-pane`, `usagi-party`）**：以单一定时器按步稀疏索引渲染器替代上千个并发分层 `.frames()` 动画（仅挂载当前步可见像素并在窗口隐藏时自动暂停），彻底解决长时间运行的 QuickJS 内存膨胀与终端打字卡顿。

---

## [1.0.0] - 2026-12-03

**Herdr Usagi（`herdr-usagi`）** 首个公开版本，基于 [CHO-kr/frieren](https://github.com/CHO-kr/frieren)（Apache-2.0）与 [CHO-kr/frieren#1](https://github.com/CHO-kr/frieren/pull/1)（`@HSUNEH`）重构扩展为面向 Herdr 的独立 16-bit 吉伊卡哇 & 乌萨奇像素宇宙主题。

### 新增（Added）

- **独立 `usagi-pixel` 主题布局与命名空间**：采用独立的 `usagi-*` 模块与 `usagi.*` 共享状态命名空间，可与内置布局及 `frieren-pixel` 并存随时切换、互不覆盖。
- **76px 实时 3 波讨伐舞台与 `SQUAD` 小队卡片**：原生高清（`H=64`）`UsagiDot4` 像素角色字体与 `.ttf.layers.json` 彩色图层映射、15 类工具动作识别、专属必杀技、营地休闲、胜利彩蛋、`HP / MP / MEM` 状态条、`INN`（`/compact`）旅馆休整与 **乌萨奇冒险日志**（`Ctrl+Shift+J`），同时支持 macOS 与 Windows。

[1.3.0]: https://github.com/cainevoss/herdr-usagi/compare/v1.2.4...v1.3.0
[1.2.4]: https://github.com/cainevoss/herdr-usagi/compare/v1.2.3...v1.2.4
[1.2.3]: https://github.com/cainevoss/herdr-usagi/compare/v1.2.2...v1.2.3
[1.2.2]: https://github.com/cainevoss/herdr-usagi/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/cainevoss/herdr-usagi/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/cainevoss/herdr-usagi/compare/4659d70...v1.2.0
[1.1.0]: https://github.com/cainevoss/herdr-usagi/compare/d58281a...4659d70
[1.0.0]: https://github.com/cainevoss/herdr-usagi/commit/9ec0896
