# Herdr Usagi (`herdr-usagi`)

<p align="center">
  <a href="README.md">English</a> | <strong>简体中文</strong> · <a href="CHANGELOG.zh-CN.md">更新日志</a>
</p>

一套专为 [Herdr](https://herdr.dev) 桌面端打造的 **16-bit 吉伊卡哇 & 乌萨奇像素风主题布局**（同时原生支持 **macOS、Linux 与 Windows**），适合同时多开 **Claude Code**、**Codex**、**Antigravity** 等主流 AI 编程 CLI Agent——把每个终端化身 18 人讨伐小队成员，并内置 **English / 简体中文** 实时界面切换与**一键无感热更新**。

> 基于 [**CHO-kr/frieren**](https://github.com/CHO-kr/frieren)（Apache-2.0）与 [**CHO-kr/frieren#1**](https://github.com/CHO-kr/frieren/pull/1)（`@HSUNEH` 的 macOS/POSIX 适配）扩展重构为独立吉伊卡哇像素宇宙：**18 位原生高清角色**、**18 种专属必杀技**、**13 套每小时轮换场景 + 0%–100% 实时背景模糊**、**9 种原著怪物**、**8 种营地休闲**、**4 种胜利彩蛋**、**21 款像素 Agent 与终端图标（19 款 CLI 厂商图标 + 2 款通用兜底图标）**、**多 Agent 用量分析抽屉（USAGE CHRONICLE）**、**多厂商额度堆叠面板（Quota）**、**交互式 `HELP!` 回复弹窗（确认驱动 0ms 即时同步）**、**未发送草稿检测**、**鼠标指向关闭快捷键**，并完整支持 **macOS、Linux + Windows** 与 **中英双语切换**。

![Herdr 中的 Usagi Pixel 布局主图](docs/usagi-pixel.png)

## 核心功能与全新样式亮点

- **18 位原生高清 (`H=64`) 正统吉伊卡哇角色与组织架构**：前 16 席全部为互不重复的原著经典角色（核心三人组、讨伐伙伴与盟友、铠甲管理部），后 2 席保留经典乌萨奇形态；支持在「乌萨奇设置」中任选主角（默认吉伊卡哇，主图展示为**小八 Hachiware**），也支持通过中/日/英标签名别名固定单个窗口的角色。
- **USAGE CHRONICLE —— 多 Agent 本地用量与趋势分析抽屉（`usagi-usage-drawer`）**：点击顶栏右上角柱状图图标即可滑出，采用右侧悬浮浮层不挤压终端布局；覆盖 Claude Code、Codex、Antigravity、OpenCode、Pi、Gemini、Kimi、Copilot 本地用量，支持 `Today / 24h / 7d / 14d / 30d / All` 时间范围、按应用图标与 `Provider / Model` 筛选、**总花费 / 请求数 / 真实总 Tokens / 缓存命中率** 四大 KPI（点击任意 KPI 卡片可切换图表指标，点击中间 `▾` 按钮可展开/收起 **Fresh Input / Output / Cache Write / Cache Read** 4 列 Token 细分）、`24h–30d` 视图顶栏 **Area / Bar** 趋势图切换、`All` 视图 **53 周交互式活动热力图（点击任意一天查看 24 小时分时明细）**，以及 `Request Logs` / `Providers` / `Models` 分页排行榜。
- **全新清爽 `SPACES` + 智能 `SQUAD` 侧边栏**：
  - 紧凑版 `SPACES`：像素小房子图标标题栏、20 款吉伊卡哇原著地标缩略图、Git 未提交变更数与 `(detached)` 提示、单空间自动收紧高度。
  - 自适应 `SQUAD` 小队列表：工作/求助/Hook 触发/提问中的伙伴展开为原生高清动画卡片，空闲休息中的伙伴自动收拢为清爽单行。
  - **未发送草稿识别与多窗格旋转高亮（`×N` 乌萨奇徽章 & 行内 `Draft` 标签）**：自动检测 Antigravity、Claude Code、Codex、OpenCode、Pi、Gemini、Kimi、Copilot 输入框中已打字但未发送的内容；点击顶栏 `×N` 徽章或对应行直接跳转并给全部未发送窗格闪动旋转高亮边框。
  - **后台完成与提问提醒（`★ Done` / `? 向你提问`）**：未激活或窗口后台期间完成的 Agent 以流光翡翠边框 + 跳动小头像展示 `★ Done`（或展开 `? 向你提问` 卡片，小队标题栏同步显示 `★ N done` 快捷跳转），切入查看后立即消除，且当前正盯看的激活窗格绝不残留多余提醒。
  - **精准 0 延迟 `HELP!` 分流**：点开 `HELP!` 弹窗再直接关闭不会误清提醒；切进终端窗口时，若屏幕仍有待确认选项/授权提示则保留 `HELP!` 直至完成确认（OSC 7501 0ms 消除并自动关窗/切换），若 CLI 已输出完回答停在普通 `>` 输入框（如 Antigravity 回答完毕滞留 `blocked`）则进入窗口查看后立即消除。
- **交互式 `HELP!` 讨伐任务板（`usagi-help`, `Ctrl+Shift+H`）**：无需离开当前终端即可跨空间查看并直接回复等待中的 Agent——支持清洗后的 Markdown 对话视图与 Raw 原始屏幕切换、多行回复（`Enter` 换行、`Cmd/Ctrl+Enter` 发送）、剪贴板粘贴图片（`Cmd/Ctrl+V`）与选图上传（`hc put`）、交互式单选/多选向导、一键 **`Copy Session ID`**、`Copy Log`、`Copy JSON` 与 `[Go to terminal]`。
- **左下角统一标签栈（`[Quota %] [History ▾] [Hooks]` + 折叠收起按钮）**：
  - **多厂商额度堆叠面板（`usagi-quota`，默认开启）**：按厂商堆叠展示官方 CLI/本地只读缓存的真实配额卡片（支持 Antigravity、Claude、Codex、OpenCode、Pi、Gemini、Kimi、Copilot 自由勾选），支持 **剩余（Left）/ 已用（Used）** 显示模式切换；Antigravity / Claude / Codex / OpenCode Go 展示 5 小时与周百分比进度条及精确重置倒计时，本地型 CLI 自动回退为 5h/7d 本地活跃卡片（`Local` 标签）。
  - **Hook 实时监控与 RPG 特效（`usagi-hooks`）**：同时监听 Hook 日志与零配置屏幕 Hook 识别，触发时展示小队卡片/舞台切入动画，并内置可复制 Hook 日志弹窗。
  - **10 大 AI 历史会话栈（`usagi-session-tabs` + `usagi-agent-sessions`，可在设置中按需开启）**：嵌套 `[Herdr] [Claude] [Codex] [Agy] [Hermes] [Pi] [OpenCode] [Gemini] [Kimi] [Copilot]` 子标签，支持日期分组、实时状态角标、Remote Control、多窗格组恢复（`◫ +N`）、Claude↔Codex 交接（`⇄`）与一键恢复会话。
- **13 套每小时轮换像素场景 + 0%–100% 实时背景模糊（`usagi-chrome`）**：每小时自动切换（或点击左上角 `<主角名> · Day N` 手动切换），全窗背景、RPG 面板渐变、主题强调色、舞台条、卡片背景与场景怪物整体联动；在设置中拖动 **0%–100% 背景模糊滑块**，兼顾清晰像素画与终端文字可读性。
- **双栏乌萨奇设置（`usagi-settings`, `Ctrl+Shift+U`）、内置版本号与一键无感热更新**：支持 **English ↔ 简体中文** 即时热切换（无需重启 Herdr）、在线检查版本与一键热更新（所有终端与个人设置完整保留，有新版本时左下角闪电按钮亮起翠绿提示点）、常规字体开关（`normalFont`）、18 位主角与角色表、13 套场景与模糊滑块、额度与历史来源开关及 Hook 特效开关。
- **76px 实时讨伐舞台 + 悬浮 16-bit 缩放 HUD + 21 款像素 Agent 与终端图标**：3 波讨伐战（8 种场景怪 + 大 Boss **那孩子 Anoko**、15 种工具动作、18 种必杀技、8 种营地休闲、4 种胜利彩蛋）、52px 纯净标签顶栏 + 缩放百分比悬浮 HUD、28px 单行极简侧栏底栏、`usagi-chronicle`（`Ctrl+Shift+J` 冒险日志、MEM 条、`INN` `/compact`）、`★` 最充裕账号 `+` 新建菜单、`results-panel`（`Ctrl+Shift+R`）、会话搜索（`Ctrl+Shift+S`）与智能粘贴（`Ctrl+V`）。

---

## 特色功能展示：USAGE CHRONICLE 多 Agent 用量分析（`usagi-usage-drawer`）

点击顶部标签栏最右侧的 **柱状图按钮**，即可展开 **USAGE CHRONICLE** 悬浮分析抽屉——不挤压任何终端窗格，一站式聚合你本机所有主流 AI 编程工具的 Token、费用、缓存命中率与请求明细：

![Herdr Usagi 中的 USAGE CHRONICLE 多 Agent 用量分析抽屉](docs/usage-chronicle.png)

- **多档时间范围与手动同步**：支持 `Today`、`24h`、`7d`、`14d`、`30d`、`All` 快速切换，并可随时点击 `Just synced` 触发实时刷新。
- **按应用与 Provider / Model 精准筛选**：支持查看 `All` 汇总，或按像素图标一键筛选 **Claude Code**、**Codex**、**Antigravity**、**OpenCode**、**Pi**、**Gemini**、**Kimi**、**Copilot**，并配合 `Provider / Model` 下拉菜单深挖细分消耗。
- **核心 Hero KPI、Token 细分与趋势图**：顶部直出 **Total Cost（总花费）**、**Requests（请求数）**、**Real Total Tokens（真实总 Tokens）**、**Cache Hit Rate（缓存命中率）**——点击任意 KPI 卡片可切换图表指标，点击中间 `▾` 按钮展开/收起 4 列 Token 细分（**Fresh Input / Output / Cache Write / Cache Read**），在 `24h–30d` 视图可通过顶栏 **Area / Bar** 按钮切换面积图与柱状图（`Today` 视图仅展示 KPI 与明细表，`All` 视图展示 53 周热力图）。
- **53 周交互式活动热力图**：按周一至周日排列的年度活跃热力图（`Less → More` 四分位色阶），**点击任意一天即可下钻查看该日 24 小时分时统计**。
- **三视图明细表**：支持分页浏览 **`Request Logs`**（时间、应用、Provider、模型、In/Out Token、缓存命中率、单次费用及可展开详情）、**`Providers`** 与 **`Models`** 汇总排行。

---

## 与上游（`CHO-kr/frieren`）对比

| 维度 | `CHO-kr/frieren` (`main`) | `herdr-usagi` |
|---|---|---|
| 支持平台 | 仅 Windows | **macOS、Linux & Windows**（COLRv0 + macOS/Linux 稀疏分层彩色精灵渲染器与跨平台脚本） |
| 界面语言与字体 | 仅英文、像素字体 | **内置 `English` / `简体中文` 实时切换** + 可选常规字体（`normalFont`）模式 |
| 角色与主角 | 16（芙莉莲小队） | **18**（16 位互不重复的原著吉伊卡哇角色 + 2 款经典乌萨奇，原生 `H=64` 高清，可任选主角） |
| 专属必杀技 | 16 | **18** 种专属大招、横幅与特效 |
| 每小时场景与背景模糊 | 7 套场景 | **13 套 `2560×1440` 原著地标场景** + **0%–100% 按需实时模糊引擎**（`blur.py`） |
| 怪物 / 休闲 / 胜利彩蛋 | 8 / 7 / 3 | **9**（含 Boss **那孩子 Anoko**）/ **8**（含 **郎拉面大餐**）/ **4**（含 **巨大焦糖布丁**） |
| 用量分析与额度面板 | 顶栏 Claude/Codex 额度条 | **USAGE CHRONICLE** 悬浮分析抽屉 + 侧栏默认开启的多厂商堆叠 **Quota** 卡片 |
| 历史会话与 Hook 监控 | Herdr / Claude / Codex | **10 大历史会话源**（新增 Antigravity、Hermes、Pi、OpenCode、Gemini、Kimi、Copilot）+ **RPG Hook 监控** |
| 交互式 `HELP!` 与草稿 | 仅单选提示弹窗 | **完整对话回复 + 贴图/选图 + 复制 Session ID + 确认后 0ms 同步清除** + **未发送草稿追踪** |
| 窗格管理与 HUD | 标准分屏 | **鼠标指向 `Cmd+W` / `Cmd+Shift+W` 关闭**、**已完成流光提醒**、**悬浮 16-bit 缩放 HUD** |
| 像素 Agent 与终端图标 | — | **21** 款 16×16 像素图标（19 款 CLI 厂商图标 + 2 款通用兜底图标，覆盖 SQUAD、窗格标题栏、会话与分析抽屉） |

---

## Usagi Pixel 玩法一览

### 小队根据每个 Agent 的实时工作动态演出

`usagi-party` 每 3.5 秒轮询活跃 Agent（配合焦点窗格自适应快速探测），把屏幕输出归类为 15 种工具动作，驱动高清小队卡片动画与上方讨伐舞台招式。

![乌萨奇、吉伊卡哇、小八、栗子馒头的 10 种动画动作](docs/motions.gif)

### 76px 实时讨伐舞台：当前标签页小队同屏作战

终端上方是一条从当前背景像素画切出的 76px 讨伐舞台，右侧配实时战斗日志。当前标签页最多 4 个窗格并肩出战，金色光环标出当前焦点窗格。

![实时讨伐舞台与 Boss 那孩子 Anoko](docs/stage.gif)

只要标签页里有 Agent 在工作，小队就会依次打通 3 波战斗（当前场景怪 → 第二只怪 → 半血进入 `RAGE!` 的大 Boss **那孩子 Anoko**）：

![四支吉伊卡哇小队在不同场景作战](docs/battles.gif)

15 种 Agent 工具行为各自对应独特的舞台回合演出：

![15 种 Agent 工作对应的讨伐舞台动作](docs/kinds.gif)

| Agent 正在… | 屏幕识别特征 | 舞台演出回合 |
|---|---|---|
| 思考中 | 未运行具体工具 | 向前跳步（`…`）或蓄力后出击 |
| 执行命令 | `Bash`、`PowerShell`、`Ran …` | 轮换普通攻击（烟花、讨伐棒横扫、圣光） |
| 跑测试 / 检查 | `test`、`pytest`、`jest`、`lint`、`check` … | 4 连近战连击或 5 连齐射（`COMBO!`） |
| 构建 / 渲染 | `build`、`make`、`tsc`、`cargo`、`ffmpeg` … | 铁砧锻造武器（`FORGED!`）砸向怪物 |
| 使用 Git | `git`、`gh` | 高举小队战旗（`RALLY!`），全员冲锋 |
| 安装依赖 | `npm install`、`pip install`、`brew` … | 喝下药水（`ATK UP`）并打出暴击 |
| 删除 / 清理 | `rm`、`Remove-Item`、`clean`、`prune` … | 召唤流星雨轰炸（`BOOM!`） |
| 读取文件 | `Read`、`cat`、`Get-Content`、`Skill` | 扫描怪物弱点（`WEAK!`）精准打击 |
| 搜索代码 | `Grep`、`Glob`、`Search`、`rg`、`ls` … | 举起放大镜追踪脚印（`FOUND!`） |
| 编辑文件 | `Edit`、`Write`、`Update`、`apply_patch` | 在怪物脚下引爆金色符文法阵 |
| 制定计划 | `Update Todos`、`TodoWrite`、`Plan` | 展开作战地图（`TACTICS`：下次攻击必暴击） |
| 等待 / 监听 | `Monitor`、`sleep`、`hc wait` … | 举起沙漏防御反击（`COUNTER`） |
| 联网搜索 / 抓取 | `WebSearch`、`WebFetch`、`curl` … | 跃向高空俯冲突袭怪物 |
| 生成图片 / 音频 | `gen_image`、`tts`、`grok` … | 幻化两道分身三连合击 |
| 启动子 Agent | `Agent`、`Task`、`Explore` | 开启召唤阵呼唤最多 2 位吉伊卡哇援军 |

### 全部 18 种专属必杀技

每次行动都会积攒成员的 **SP 槽**；满 SP（闪烁）或波次终结一击时，舞台暗场、金色招式横幅展开，角色释放专属大招：

![全部 18 种专属必杀技动态演示](docs/specials.gif)

一次看全 18 招高燃瞬间静态图：[docs/specials.png](docs/specials.png)。

| 角色 | 所属阵营 | 定位 | 专属必杀技 | 演出效果 |
|---|---|---|---|---|
| **吉伊卡哇（Chiikawa）** | 核心三人组 | 勇敢之心 | **PINK SASUMATA!** | 跃向高空挥下粉色讨伐棒终结一击 |
| **乌萨奇（Usagi）** | 核心三人组 | 讨伐王牌 | **YAHA FIREWORKS!** | 漫天金色烟花连环齐射 |
| **小八（Hachiware）** | 核心三人组 | 忠实伙伴 | **NANTOKA NARE!** | 闪现消失后触发延迟爆裂斩击 |
| **飞鼠（Momonga）** | 讨伐伙伴与盟友 | 毛绒小恶魔 | **LOOK AT ME!** | 召唤巨大旋风吞噬怪物 |
| **海獭师傅（Rakko）** | 讨伐伙伴与盟友 | 讨伐榜第一 | **HUNTER SLASH!** | 剑豪一闪劈开天际的居合斩 |
| **栗子馒头（Kurimanju）** | 讨伐伙伴与盟友 | 美食前辈 | **SODA SPLASH!** | 气泡苏打巨浪席卷整个舞台 |
| **狮萨（Shisa）** | 讨伐伙伴与盟友 | 拉面学徒 | **LION THUNDER!** | 三道金色落雷从天而降 |
| **古本屋（Furuhonya）** | 讨伐伙伴与盟友 | 书店挚友 | **CRAB RIBBON!** | 丝带束缚怪物后连续发射光弹 |
| **睡衣派对·绿（Pajama Green）** | 讨伐伙伴与盟友 | 睡衣队长 | **PAJAMA GROOVE!** | 守护光阵治疗小队并降下星光 |
| **小独角仙（Chiikabu）** | 讨伐伙伴与盟友 | 独角小友 | **BEETLE BONK!** | 撼动大地的重击冲击波 |
| **奥德（Ode）** | 讨伐伙伴与盟友 | 温柔巨友 | **ODE SMASH!** | 巨石震地冲击波 |
| **便携包之铠（Pochette Yoroi）** | 铠甲管理部 | 手工与小包 | **POCHETTE FLASH!** | 疾风突进与延迟十字斩 |
| **劳动之铠（Labor Yoroi）** | 铠甲管理部 | 报酬与任务 | **PAYDAY STAMP!** | 金色正义光柱并治愈全队 |
| **拉面之铠（Ramen Yoroi）** | 铠甲管理部 | 郎拉面店主 | **GARLIC MAX!** | 炙热蒜香浓汤烈焰柱 |
| **伟大之铠（Great Yoroi）** | 铠甲管理部 | 总主管 | **ROYAL ORDER!** | 威严金色光柱并治愈全队 |
| **睡衣派对·粉（Pajama Pink）** | 讨伐伙伴与盟友 | 睡衣和声 | **STAR CHORUS!** | 璀璨星光长枪雨从天而降 |
| **垂耳乌萨奇（Lop Usagi）** | 特别收藏变体 | 软萌垂耳 | **FLOPPY METEOR!** | 闪耀光枪流星雨倾泻而下 |
| **魔法乌萨奇（Magical Usagi）** | 特别收藏变体 | 超级魔法 | **MAGICAL YAHA!** | 巨型魔法阵释放横贯全屏的粉色光束 |

### 8 种营地休闲、4 种胜利彩蛋与“向你提问 `?`”

没有 Agent 正在干活时，小队会每 20 分钟轮换 8 种营地休闲（包含吉伊卡哇独占的 **郎拉面大餐**），或触发 4 种胜利彩蛋（含 **巨大焦糖布丁**、**除草 3 级考试**、**大甲虫宝箱怪**）；当 Agent 最后一条消息向你提问时，头顶会浮现闪烁的金色 **`?`**：

![营地休闲、胜利彩蛋与提问状态](docs/pastimes.png)

### 18 位小队成员与别名指定

角色按原著阵营顺序依次分配（默认主角吉伊卡哇，可在「乌萨奇设置 → 主角与角色」切换为 18 位中的任意一位；前 16 席全部不重复）并按标签页持久记忆。将任意标签页重命名为中/日/英角色名或别名（如 `Chiikawa` / `吉伊`、`Usagi` / `乌萨奇`、`Hachiware` / `小八`、`Kurimanju` / `栗子馒头`、`Shisa` / `狮萨`、`Furuhonya` / `古本屋`、`Ode` / `奥德`、`Pochette Yoroi` / `铠甲先生`、`Ramen Yoroi` / `拉面铠甲`、`Pajama Green` / `睡衣派对`）即可指定该窗口角色！

![全部 18 位小队成员动画](docs/roster.gif)

### 13 套每小时轮换像素场景

13 张 `2560×1440` 原著地标像素画每小时自动轮换（点击左上角 `<主角名> · Day N` 或绑定 `usagi-chrome.next-scene` 立刻切下一个），并支持在设置中自由调节 **0%–100% 背景模糊**。面板渐变、边框、强调色、舞台条、卡片底图与场景怪物全部同步切换：

![13 套像素场景与动态配色](docs/scenes.gif)

1. **星夜除草草原**（`starry-meadow`）— 粉色奇美拉
2. **金秋枫叶全员露营祭**（`autumn-camp`）— 牢狱哥布林
3. **巨型布丁黄昏**（`pudding-hill`）— 讨伐大甲虫
4. **睡衣派对夜舞台**（`pajama-stage`）— 寄生蘑菇怪
5. **魔法星光森林**（`magical-forest`）— 玩偶魔女
6. **呀哈夏日烟火祭**（`festival-fireworks`）— 大强（Dekatsuyo）
7. **栗子馒头星空温泉**（`starlight-onsen`）— 塞壬人鱼
8. **樱花月夜灯会大巡游**（`sakura-parade`）— 拟态布丁怪
9. **小八的星空洞穴之家**（`hachiware-cave`）— 星夜钴蓝 × 小八天蓝 — 大强
10. **铠甲先生讨伐劳动所**（`yoroi-bureau`）— 暮蓝灯笼金 × 薄荷绿 — 粉色奇美拉
11. **古本屋暖灯旧书摊**（`furuhonya-stall`）— 梅紫天鹅绒 × 螃蟹樱粉 — 玩偶魔女
12. **全员星光花园茶会**（`grand-banquet`）— 翡翠星光花园 × 暖金樱粉 — 拟态布丁怪
13. **人鱼岛星海港湾**（`siren-cove`）— 深海蓝宝石 × 贝壳珊瑚 — 塞壬人鱼
*（全场景第 3 波大 Boss：**那孩子 Anoko**）*

### 顶栏、额度/钩子/历史栈与冒险日志

- **纯净全宽标签顶栏（`usagi-tabs`）**：52px 顶栏专注展示标签页（角色像素头像、项目色条、`+N` 溢出菜单、悬浮缩放百分比 HUD），右侧配 `+` 新建菜单、**USAGE CHRONICLE** 柱状图按钮与 `文件` / `变更` 侧栏开关；各厂商额度卡片统一收纳在侧边栏 `[Quota]` 标签中。
- **自适应 `SPACES`、`SQUAD` 与底部标签栈**：紧凑地标卡片 `SPACES`、活动/休息自适应 `SQUAD`（含 `HP / MP / MEM` 条、`INN` `/compact`、未发送 `Draft` 标签、`★ Done` 流光边框及 Chronicle 战果标签 `HIT`、`CLEAR`、`WOUNDED`、`RAGE ×3`），以及可折叠的 `[Quota] [History ▾] [Hooks]` 标签栈。
- **乌萨奇冒险日志（`usagi-chronicle`）**：每 6 秒增量读取实时 Agent 记录，驱动 MEM 上下文进度条、`INN`（`/compact`）、`Asks you ?`、真实受击/测试/掉落战利品、**离开期间报告（Since you left）** 与 **乌萨奇日志（`Ctrl+Shift+J`）**。
  - **Hermes Agent 支持**：乌萨奇日志（`Ctrl+Shift+J` → **Hermes**）自动记录本机与远程连接终端的新回合开始、完成、报错与等待输入事件（基于 Herdr 状态流，不抓取终端隐私正文，约 20 秒内写入）；**History → Hermes** 支持浏览本地保存会话并一键恢复；讨伐任务板（`Ctrl+Shift+H`）支持跳转到等待中的 Hermes 终端。

---

## 环境要求

| 依赖 | 用途 |
|---|---|
| [Herdr](https://herdr.dev) 桌面端且 `hc` 在 PATH 中 | 宿主应用（macOS、Linux 或 Windows） |
| Python 3.10+（macOS/Linux 用 `python3`，Windows 用 `python`）+ [Pillow](https://pypi.org/project/pillow/) | 额度读取、会话扫描、冒险日志 Chronicle、背景模糊引擎（`blur.py`）、剪贴板贴图、缩略图、智能粘贴 |
| Node.js 18+（`node` 在 PATH 中） | 多厂商额度（`usagi-quota`）、USAGE CHRONICLE 采集器（`usagi-usage-drawer`）、多 CLI 历史会话（`usagi-agent-sessions`） |
| SQLite CLI（`sqlite3` 在 PATH 中；Windows 若未预装需单独安装） | Hermes 与 OpenCode 历史会话读取，以及基于 SQLite 的本地用量缓存（WSL 模式下需安装在当前发行版内） |
| `git` 在 PATH 中 | `SPACES` Git 状态摘要与仓库色条 |
| Claude Code / Codex / Antigravity 等 CLI（可选） | 历史会话、额度卡片与用量分析统计 |
| `ffmpeg`（可选） | `results-panel` 视频封面缩略图 |
| `zstandard`（可选） | 读取压缩的 Codex 记录（`.jsonl.zst`） |

```bash
python3 -m pip install pillow zstandard   # Windows: python -m pip install pillow zstandard
```

---

## 安装方式

### 方式一 — 让你的 Agent 一键安装（最简单）

在 Herdr 终端中直接告诉 Claude Code、Codex 或 Antigravity：

```
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/cainevoss/herdr-usagi/tree/main
```

### 方式二 — 手动安装（macOS / Linux）

```bash
git clone https://github.com/cainevoss/herdr-usagi /tmp/herdr-usagi
SRC=/tmp/herdr-usagi
H="$HOME/.config/herdr-app"
mkdir -p "$H/layouts" "$H/themes" "$H/backgrounds" "$H/mods"

# 每个 mod 务必先拷贝 mod.json，避免 Herdr 自动将其停靠进当前布局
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

### 方式三 — 手动安装（Windows PowerShell）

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

然后将 `keys.json` **合并**进 `~/.config/herdr-app/keys.json`（不要覆盖已有快捷键）：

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

> **后续版本更新（`v1.2.0+`）**：安装后打开 **乌萨奇设置（`Ctrl+Shift+U`）→ 版本更新与快捷键**，点击 **「检查更新 / 立即更新」** 即可在线一键无感热更新（所有终端会话与个人设置完整保留；发现新版本时侧栏底栏闪电按钮也会亮起绿色提示点）。

校验全部 mod 并切换到 `usagi-pixel`：

```bash
for m in "$HOME/.config/herdr-app"/mods/usagi-*/; do herdr-app check "$m"; done
herdr-app do layout.switch --name usagi-pixel
```

---

## 快速上手

| 快捷键 / 操作 | 效果 |
|---|---|
| `Cmd+Shift+L`（macOS）/ `Ctrl+Shift+L`（Win） | 切换布局（`usagi-pixel`、`main`，且与 `frieren-pixel` 互不冲突可并存） |
| 点击左上角 **`<主角名> · Day N`** | 立刻切换下一套像素场景与整窗配色 |
| `Ctrl+Shift+U` 或侧栏底栏 **乌萨奇设置** | 打开双栏设置：**English / 简体中文**实时切换、18 位主角选择、13 套场景与 0%–100% 模糊滑块、常规字体开关、额度厂商与历史来源开关、Hook 特效开关 |
| 点击顶栏右上角 **柱状图图标** | 打开 **USAGE CHRONICLE** 悬浮多 Agent 用量分析抽屉（KPI、趋势图、53 周热力图、请求/厂商/模型明细） |
| 点击 `SQUAD` 的 **`×N`** 徽章或 **`Draft`** 行 | 跳转到有未发送草稿的终端，并对该标签下全部未发送窗格闪动旋转高亮边框 |
| 点击 **`★ N done`** 徽章或流光完成行 | 跳转到刚完成的 Agent 并清除完成流光提醒 |
| `Ctrl+Shift+H` 或红色 `HELP!` 标签 | 打开交互式 **讨伐任务板**（对话视图、多行回复、贴图/选图、复制 Session ID）；切窗未确认时保留 `HELP!`，确认后 0ms 自动清除并关闭 |
| `Cmd+W` / `Cmd+Shift+W` | 优先关闭鼠标指向的终端窗格（未指向时关闭当前焦点窗格，且会优先关闭前置抽屉/弹窗） |
| 将标签页重命名为 `乌萨奇` / `吉伊` / `小八` / `栗子馒头` … | 将该标签页固定为对应小队角色 |
| `Ctrl+Shift+J` 或 `SQUAD` 羽毛笔图标 | 打开 **乌萨奇冒险日志**（任务、受击、测试、提问、战利品） |
| 点击休息卡片上的 **`INN`** | 向该会话发送 `/compact` 压缩上下文 |
| `Ctrl+Shift+S` | 跨 Herdr / Claude / Codex 搜索历史会话 |
| `Ctrl+Shift+R` | 打开结果与 `LOOT DROPPED` 文件预览面板 |
| 点击标签栏末尾 `+N` | 打开带头像与实时状态的溢出标签选择器 |

---

## 致谢与版权声明

- **上游基础**：基于 [**CHO-kr/frieren**](https://github.com/CHO-kr/frieren)（Apache-2.0）与 [**CHO-kr/frieren#1**](https://github.com/CHO-kr/frieren/pull/1)（`@HSUNEH` 的 macOS/POSIX 兼容工作），其上游源自 [herdr-traveler](https://github.com/franky5440-afk/herdr-traveler) 及 Herdr 内置 mods（Apache-2.0）。完整声明见 [`NOTICE`](NOTICE) 与 [`LICENSES/`](LICENSES/)。
- **像素字体**：[Galmuri](https://github.com/quiple/galmuri)（作者 Lee Minseo / `quiple`），采用 SIL Open Font License 1.1（`LICENSES/OFL-1.1-Galmuri.txt`）。
- **同人素材免责声明**：*Chiikawa*（ちいかわ）、乌萨奇及所有登场角色版权均归 © Nagano 所有。本仓库中的角色精灵、头像与背景插画均为仅供个人桌面美化的非商业同人创作，**不包含在 Apache-2.0 协议范围内**。如权利人希望移除任何视觉素材，请随时提交 Issue。
