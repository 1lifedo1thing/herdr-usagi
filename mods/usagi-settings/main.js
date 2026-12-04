// Usagi Settings: two-column 16-bit JRPG settings center modeled on Herdr Settings & over9k-options.
// Left navigation sidebar switches between History Panel, History Tabs, Hook RPG Effects, Hook Logs & Tap,
// 13 Usagi Scenes, and Shortcuts & System. Changes take effect live and persist to `${appHome()}/settings.json`.
import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layout, run, theme, shared, setShared, props, openOverlay, closeOverlay, appHome, home, readTextFile, writeTextFile, checking, window } from "herdr";
import { DEFAULT_PREFS, SCENE_LIST, normalizePrefs, canToggleTab, readPrefsFromSettingsText, mergeSettingsText } from "./prefs.js";

const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const AGENT_ICON = (n) => `mods/usagi-chrome/icons/agents/${n}.svg`;
const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;
const mix = (a, b, k) => {
  const ch = (c, i) => parseInt(String(c).slice(1 + i * 2, 3 + i * 2), 16) || 0;
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - k) + ch(b, i) * k).toString(16).padStart(2, "0")).join("")}`;
};
const RECT = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
const platform = () => window()?.platform ?? (/^[A-Za-z]:[\\/]/.test(home()) ? "windows" : home().startsWith("/Users/") ? "macos" : "linux");

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
const SETTINGS_FILE = () => `${appHome()}/settings.json`;
const TAP_PATH = () => `${appHome().replace(/\\/g, "/")}/mods/usagi-hooks/hook-tap.py`;

function loadLocalPrefs() {
  if (shared("usagi.prefs")) return normalizePrefs(shared("usagi.prefs"));
  try {
    const raw = localStorage.getItem("usagi.prefs");
    if (raw) return normalizePrefs(JSON.parse(raw));
  } catch {}
  return { ...DEFAULT_PREFS };
}

const PAGES = [
  { id: "history",  title: "历史会话区",   part: "侧边栏 · SIDEBAR", icon: "monitor" },
  { id: "tabs",     title: "页签显示内容", part: "侧边栏 · SIDEBAR", icon: "chevron-down" },
  { id: "hooks",    title: "Hook 视觉特效", part: "钩子 · HOOKS",    icon: "bolt" },
  { id: "hook-log", title: "日志与接入",   part: "钩子 · HOOKS",    icon: "quill" },
  { id: "scenes",   title: "场景与配色",   part: "主题 · THEME",    icon: "sun" },
  { id: "shortcuts",title: "快捷键与系统", part: "帮助 · HELP",     icon: "settings" },
];

const SHORTCUTS = [
  { key: "Ctrl + Shift + U", label: "打开乌萨奇主题设置中心", sub: "Usagi Settings (本页面)" },
  { key: "Ctrl + Shift + H", label: "打开 Tōbatsu HELP! 快捷回复窗", sub: "无需切窗口即可直接回复被阻塞的 Agent" },
  { key: "Ctrl + Shift + J", label: "打开 Usagi 冒险日志 (Chronicle)", sub: "查看全空间的任务完成、测试与报错轨迹" },
  { key: "Ctrl + Shift + B", label: "隐藏 / 显示左侧边栏", sub: "快速获得更大终端视野" },
];

export default class UsagiSettings extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.prefs = loadLocalPrefs();
    const initial = props()?.page;
    this.page = PAGES.some((p) => p.id === initial) ? initial : "history";
    this.note = null;
    this.noteGen = 0;
    this.dirty = false;
    this.alive = true;
    this.saving = false;
    this.pendingSave = false;
    if (checking()) return;
    cx.timer.after(200, () => { if (this.alive) this.handle.focus(); });
    cx.spawn(async (cx) => {
      const text = await readTextFile(SETTINGS_FILE()).catch(() => null);
      if (text && !this.dirty && this.alive) {
        this.prefs = readPrefsFromSettingsText(text);
        setShared("usagi.prefs", this.prefs);
        try { localStorage.setItem("usagi.prefs", JSON.stringify(this.prefs)); } catch {}
        cx.notify();
      }
    });
  }

  close() {
    this.alive = false;
  }

  dismiss() {
    closeOverlay(props()?.overlay);
  }

  flashNote(text, tone, cx) {
    if (!this.alive) return;
    this.note = { text, tone };
    const gen = ++this.noteGen;
    cx.notify();
    if (!checking()) {
      cx.timer.after(2600, (cx) => {
        if (this.alive && gen === this.noteGen) {
          this.note = null;
          cx.notify();
        }
      });
    }
  }

  async flushPersist(cx) {
    if (this.saving) return;
    this.saving = true;
    try {
      while (this.pendingSave) {
        this.pendingSave = false;
        const target = this.prefs;
        try {
          const file = SETTINGS_FILE();
          const raw = await readTextFile(file).catch(() => null);
          const merged = mergeSettingsText(raw ?? "", target);
          await writeTextFile(file, merged, raw ?? undefined);
          if (!this.pendingSave) this.flashNote("✓ 已保存到 settings.json", "ok", cx);
        } catch (e) {
          if (!this.pendingSave) this.flashNote(`已即时生效 (settings.json 写入跳过: ${String(e?.message ?? e).slice(0, 42)})`, "warn", cx);
        }
      }
    } finally {
      this.saving = false;
    }
  }

  applyPrefs(patch, cx) {
    this.dirty = true;
    const next = normalizePrefs({ ...this.prefs, ...patch });
    this.prefs = next;
    setShared("usagi.prefs", next);
    try { localStorage.setItem("usagi.prefs", JSON.stringify(next)); } catch {}
    if ("historyMenu" in patch && !narrow() && find(layout(), "sessions")) {
      run(next.historyMenu ? "layout.show" : "layout.hide", { id: "sessions" });
    }
    this.pendingSave = true;
    cx.notify();
    if (!this.saving) cx.spawn(async (cx) => this.flushPersist(cx));
  }

  toggle(key, cx) {
    if (!canToggleTab(this.prefs, key)) {
      this.flashNote("至少保留 1 个历史页签；如需隐藏整个区域请关闭「启用历史会话菜单」", "warn", cx);
      return;
    }
    this.applyPrefs({ [key]: !this.prefs[key] }, cx);
  }

  pickScene(sceneId, cx) {
    setShared("usagi.scene.offset", 0);
    this.applyPrefs({ scene: sceneId }, cx);
  }

  stepPage(delta, cx) {
    const idx = Math.max(0, PAGES.findIndex((p) => p.id === this.page));
    this.page = PAGES[(idx + delta + PAGES.length) % PAGES.length].id;
    cx.notify();
  }

  copySnippet(text, label, cx) {
    try {
      cx.write_to_clipboard(text);
      this.flashNote(`✓ 已复制${label}到剪贴板`, "ok", cx);
    } catch (e) {
      this.flashNote(`复制失败: ${String(e?.message ?? e).slice(0, 42)}`, "warn", cx);
    }
  }

  frame(t, el) {
    const edge = mix(t.foreground, "#ffffff", 0.45);
    const out = el.relative().bg(t.popover).border(2).border_color(edge);
    if (globalThis.window?.paint_path) {
      out.child(globalThis.window.paint_path(RECT(), Background.linear_gradient(180, mix(t.popover, t.accent, 0.1), mix(t.popover, "#000000", 0.35)))
        .absolute().top(0).left(0).size_full());
    }
    return out.child(div().absolute().top(2).left(2).right(2).bottom(2).border(1).border_color(alpha(edge, "40")));
  }

  nav(t) {
    const col = v_flex().id("us-nav").w(176).flex_none().h_full().pr(10).gap(2).overflow_y_scrollbar()
      .border_r(1).border_color(alpha(t.border, "60"));
    const items = [];
    PAGES.forEach((p, i) => {
      if (i === 0 || PAGES[i - 1].part !== p.part) {
        items.push(div().px(6).pt(i === 0 ? 2 : 10).pb(3).font_family("Galmuri9").text_size(9).text_color(t.dim).child(p.part));
      }
      const on = this.page === p.id;
      items.push(
        h_flex().id(`us-nav-${p.id}`).h(28).px(7).gap(6).items_center().cursor_pointer()
          .border(1).border_color(on ? alpha(t.accent, "b0") : alpha(t.border, "00"))
          .bg(on ? alpha(t.accent, "20") : alpha(t.background, "00"))
          .text_color(on ? t.accent : t.muted)
          .hover((s) => s.bg(on ? alpha(t.accent, "28") : t.hover).text_color(on ? t.accent : t.foreground))
          .on_click((_e, cx) => { this.page = p.id; cx.notify(); })
          .child(div().w(8).flex_none().flex().items_center().justify_center()
            .when(on, (el) => el.child(svg(ICON("cursor")).size(8).text_color(t.accent))))
          .child(svg(ICON(p.icon)).size(12).flex_none().text_color(on ? t.accent : t.dim))
          .child(div().flex_1().min_w(0).truncate().text_size(12).child(p.title)),
      );
    });
    return col.children(items);
  }

  pageHead(t, badge, title, desc) {
    return v_flex().w_full().pb(8).gap(3).border_b(1).border_color(alpha(t.border, "45"))
      .child(div().font_family("Galmuri9").text_size(9).text_color(t.accent).child(badge))
      .child(div().font_family("Galmuri14").text_size(14).text_color(t.foreground).child(title))
      .child(div().font_family("Galmuri9").text_size(10).text_color(t.dim).child(desc));
  }

  toggleRow(t, key, title, desc, dimmed = false, iconSpec = null) {
    const on = Boolean(this.prefs[key]);
    return h_flex().id(`us-opt-${key}`).w_full().min_w(0).px(10).py(7).gap(10).items_center()
      .border(1).border_color(on ? alpha(t.accent, "66") : alpha(t.border, "55"))
      .bg(on ? alpha(t.accent, "12") : alpha(t.background, "55"))
      .when(dimmed, (el) => el.opacity(0.5))
      .cursor_pointer().hover((s) => s.bg(alpha(t.accent, "20")).border_color(t.accent))
      .on_click((_e, cx) => this.toggle(key, cx))
      .when(Boolean(iconSpec), (el) => el.child(
        iconSpec.svg
          ? svg(iconSpec.svg).size(14).flex_none().text_color(iconSpec.color ?? t.accent)
          : image(iconSpec.image).size(14).flex_none(),
      ))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(12).text_color(on ? t.foreground : t.muted).child(title))
        .child(div().font_family("Galmuri9").text_size(10).text_color(t.dim).child(desc)))
      .child(h_flex().flex_none().w(48).h(22).px(4).items_center().justify_center().border(2)
        .border_color(on ? t.accent : alpha(t.border, "80"))
        .bg(on ? t.accent : alpha(t.background, "80"))
        .font_family("Galmuri9").text_size(10)
        .text_color(on ? t.accent_foreground : t.dim)
        .child(on ? "ON" : "OFF"));
  }

  historyBarPreview(t) {
    const p = this.prefs;
    const chip = (label, iconSpec, active = false) => h_flex().h(20).px(5).gap(4).items_center().border(1)
      .border_color(active ? t.accent : alpha(t.border, "70"))
      .bg(active ? alpha(t.accent, "20") : alpha(t.background, "70"))
      .font_family("Galmuri9").text_size(9).text_color(active ? t.foreground : t.muted)
      .child(iconSpec.svg ? svg(iconSpec.svg).size(10).text_color(iconSpec.color ?? t.accent) : image(iconSpec.image).size(10))
      .child(label);
    const enabledSpecs = [
      p.herdrTab && { label: "Herdr", icon: { svg: ICON("monitor") } },
      p.claudeTab && { label: "Claude", icon: { image: AGENT_ICON("claude") } },
      p.codexTab && { label: "Codex", icon: { image: AGENT_ICON("codex") } },
      p.hooksTab && { label: "Hooks", icon: { svg: ICON("bolt"), color: "#ffd35a" } },
    ].filter(Boolean);
    const tabs = enabledSpecs.map((item, idx) => chip(item.label, item.icon, idx === 0));

    return v_flex().w_full().p(8).gap(6).border(1).border_color(alpha(t.border, "60")).bg(alpha(t.background, "75"))
      .child(div().font_family("Galmuri9").text_size(9).text_color(t.dim).child("当前左下角历史区顶栏结构预览"))
      .when(!p.historyMenu, (el) => el.child(div().py(4).font_family("Galmuri9").text_size(10).text_color(t.muted).child("已隐藏整个历史会话区（SQUAD 区域自动占满下方空间）")))
      .when(p.historyMenu, (el) => el.child(
        h_flex().w_full().h(28).px(6).gap(4).items_center().border(1).border_color(alpha(t.foreground, "55")).bg(alpha(t.chrome, "c0"))
          .children(tabs)
          .child(div().flex_1())
          .when(p.historyFoldButton, (b) => b.child(
            div().size(20).flex().items_center().justify_center().border(1).border_color(alpha(t.border, "80")).bg(alpha(t.background, "60"))
              .child(svg(ICON("chevron-down")).size(9).text_color(t.accent)),
          )),
      ));
  }

  pageHistory(t) {
    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, "SIDEBAR · 侧边栏", "历史会话区", "控制左下角历史会话面板的整体开关与顶部右侧的折叠按钮。"))
      .child(this.toggleRow(t, "historyMenu", "启用历史会话菜单", "开启或隐藏左下角整个历史会话区（关闭后 SQUAD 列表自动扩展）。"))
      .child(this.toggleRow(t, "historyFoldButton", "顶部右侧展开 / 收起按钮", "在历史区顶栏最右侧显示 ▼/▲ 按钮，一键收起到单行高度。", !this.prefs.historyMenu))
      .child(this.historyBarPreview(t));
  }

  pageTabs(t) {
    const dim = !this.prefs.historyMenu;
    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, "SIDEBAR · 侧边栏", "页签显示内容", "自由决定左下角历史会话区显示哪些页签，不需要的页签可直接关闭。"))
      .child(this.toggleRow(t, "herdrTab", "Herdr 会话", "显示在 Herdr 标签页中启动过的 Claude / Codex 会话记录。", dim, { svg: ICON("monitor"), color: t.accent }))
      .child(this.toggleRow(t, "claudeTab", "Claude 历史", "显示本机 Claude Code / 桌面端会话历史。", dim, { image: AGENT_ICON("claude") }))
      .child(this.toggleRow(t, "codexTab", "Codex 历史", "显示本机 Codex 线程历史记录。", dim, { image: AGENT_ICON("codex") }))
      .child(this.toggleRow(t, "hooksTab", "Hooks 触发记录", "显示实时触发的 Hook 列表，点击每条右侧按钮可弹窗查看并复制日志。", dim, { svg: ICON("bolt"), color: "#ffd35a" }))
      .child(this.historyBarPreview(t));
  }

  pageHooks(t) {
    const dim = !this.prefs.hookEffects;
    const legend = (face, badge, color, title, desc) => h_flex().w_full().px(8).py(6).gap(8).items_center()
      .border(1).border_color(alpha(color, "70")).bg(alpha(color, "12"))
      .child(div().size(26).flex_none().border(1).border_color(color).bg(alpha(t.background, "c0"))
        .child(image(`mods/usagi-party/faces/${face}.png`).size(24)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(6).items_center()
          .child(div().px(4).h(14).flex().items_center().border(1).border_color(color).font_family("Galmuri9").text_size(9).text_color(color).child(badge))
          .child(div().text_size(11).text_color(t.foreground).child(title)))
        .child(div().font_family("Galmuri9").text_size(9).text_color(t.dim).child(desc)));

    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, "HOOKS · 钩子监控", "Hook 视觉特效", "当任意终端窗口触发 Hook 时，用乌萨奇像素 RPG 动效直观提示对应 SQUAD 窗口。"))
      .child(this.toggleRow(t, "hookEffects", "启用乌萨奇 Hook 视觉特效（总开关）", "在触发 Hook 的 SQUAD 头像卡片上播放惊讶 / 受击 / 护盾动作与像素特效。"))
      .child(this.toggleRow(t, "hookStageCutin", "顶部战斗舞台 Cut-in 播报横幅", "Hook 触发时在顶部战斗舞台左上角弹出角色头像与事件横幅，点击可直达窗口。", dim))
      .child(this.toggleRow(t, "hookPaneFlash", "终端顶栏 Hook 状态闪现", "在触发 Hook 的终端窗格标题栏高亮提示 Hook 名称、状态与耗时。", dim))
      .child(v_flex().w_full().pt(2).gap(5)
        .child(div().font_family("Galmuri9").text_size(9).text_color(t.accent).child("像素 RPG 动效图鉴"))
        .child(legend("usagi-magical", "⚡ 触发中", "#ffd35a", "惊讶跳起 + 光环扫描", "Hook 正在执行（PreToolUse / Stop 等），SQUAD 卡片自动顶置并播报。"))
        .child(legend("usagi-pajama", "! 被拦截", "#ff6b7f", "受击震动 + HAA?! 爆裂特效", "Hook 拦下操作或返回报错时触发红框受击动作与舞台警报。"))
        .child(legend("usagi-chef", "✦ 已放行", "#7fe0b8", "护盾防御 + YAHA! 放行特效", "Hook 校验通过并放行，显示绿色护盾特效与耗时。")));
  }

  pageHookLog(t) {
    const py = platform() === "windows" ? "python" : "python3";
    const wrapCmd = `${py} "${TAP_PATH()}" --name my-hook --event Stop -- <你的Hook命令>`;
    const recentCount = shared("usagi.hooks")?.recent?.length ?? 0;

    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, "HOOKS · 钩子监控", "日志与接入", "查看 Hook 触发日志弹窗说明，或通过 hook-tap.py 记录完整 stdout / stderr 输出。"))
      .child(v_flex().w_full().p(9).gap(5).border(1).border_color(alpha(t.accent, "60")).bg(alpha(t.background, "70"))
        .child(div().text_size(12).text_color(t.foreground).child("在 [Hooks] 页签查看触发日志"))
        .child(div().font_family("Galmuri9").text_size(10).text_color(t.dim)
          .child("每条触发记录右侧带有羽毛笔日志按钮，点击即可弹出乌萨奇主题日志弹窗，支持鼠标划选任意片段、一键「复制日志」、一键「复制 JSON」或「跳转窗口」。"))
        .child(h_flex().pt(2).gap(8).items_center()
          .child(h_flex().id("us-open-latest-log").h(24).px(8).gap(5).items_center().cursor_pointer()
            .border(1).border_color(t.accent).bg(alpha(t.accent, "20")).font_family("Galmuri9").text_size(10).text_color(t.accent)
            .hover((s) => s.bg(alpha(t.accent, "36")))
            .on_click(() => {
              this.dismiss();
              openOverlay({ mod: "usagi-hooks", kind: "dialog", width: 580, height: 440, frame: "none", props: {} });
            })
            .child(svg(ICON("quill")).size(11))
            .child(recentCount ? `打开最新 Hook 日志 (${recentCount} 条记录)` : "打开 Hook 日志弹窗"))
          .child(div().font_family("Galmuri9").text_size(9).text_color(t.dim).child("也可从左下角 [Hooks] 页签逐条打开"))))
      .child(v_flex().w_full().p(9).gap(6).border(1).border_color(alpha(t.border, "60")).bg(alpha(t.background, "60"))
        .child(div().text_size(12).text_color(t.foreground).child("零改动接入任意 Hook 脚本（捕获完整 stdout / stderr）"))
        .child(div().font_family("Galmuri9").text_size(10).text_color(t.dim)
          .child("内置屏幕识别已支持零配置捕获常见 Stop / PreToolUse 拦截提示；如需精准记录耗时、退出码与完整输出，在原命令前套一层 hook-tap.py 即可："))
        .child(div().w_full().p(6).border(1).border_color(alpha(t.border, "70")).bg(alpha(t.background, "b0"))
          .font_family("Galmuri9").text_size(9).text_color(t.foreground).child(wrapCmd))
        .child(h_flex().gap(6).items_center()
          .child(h_flex().id("us-copy-tap").h(24).px(8).gap(5).items_center().cursor_pointer()
            .border(1).border_color(alpha(t.foreground, "65")).bg(alpha(t.background, "80"))
            .font_family("Galmuri9").text_size(10).text_color(t.foreground)
            .hover((s) => s.border_color(t.accent).text_color(t.accent))
            .on_click((_e, cx) => this.copySnippet(wrapCmd, "包装命令", cx))
            .child("复制包装命令"))));
  }

  pageScenes(t) {
    const picked = this.prefs.scene;
    const liveScene = shared("usagi.scene") ?? "starry-meadow";
    const rows = [];
    for (let i = 0; i < SCENE_LIST.length; i += 2) rows.push(SCENE_LIST.slice(i, i + 2));

    const card = (sc) => {
      const selected = picked === sc.id;
      const liveNow = liveScene === sc.id;
      return h_flex().id(`us-sc-${sc.id}`).flex_1().min_w(0).px(8).py(6).gap(8).items_center().cursor_pointer()
        .border(selected ? 2 : 1).border_color(selected ? t.accent : liveNow ? alpha(sc.accent, "99") : alpha(t.border, "55"))
        .bg(selected ? alpha(t.accent, "1c") : alpha(t.background, "55"))
        .hover((s) => s.bg(alpha(t.accent, "24")).border_color(t.accent))
        .on_click((_e, cx) => this.pickScene(sc.id, cx))
        .child(h_flex().flex_none().p(2).gap(2).border(1).border_color(sc.frame).bg(sc.bg)
          .child(div().size(8).bg(sc.accent))
          .child(div().size(8).bg(sc.frame)))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().w_full().truncate().text_size(11).text_color(selected ? t.accent : t.foreground).child(sc.name))
          .child(div().w_full().truncate().font_family("Galmuri9").text_size(9).text_color(t.dim).child(sc.en)))
        .when(selected || liveNow, (el) => el.child(div().flex_none().px(4).h(14).flex().items_center()
          .border(1).border_color(selected ? t.accent : sc.accent).font_family("Galmuri9").text_size(8)
          .text_color(selected ? t.accent : sc.accent).child(selected ? "已固定" : "当前")));
    };

    const autoOn = picked === null;
    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, "THEME · 主题外观", "场景与配色", "固定任意一套乌萨奇像素场景背景与配色，或保持每小时自动轮换。"))
      .child(h_flex().id("us-sc-auto").w_full().px(10).py(7).gap(10).items_center().cursor_pointer()
        .border(autoOn ? 2 : 1).border_color(autoOn ? t.accent : alpha(t.border, "60"))
        .bg(autoOn ? alpha(t.accent, "18") : alpha(t.background, "55"))
        .hover((s) => s.bg(alpha(t.accent, "24")).border_color(t.accent))
        .on_click((_e, cx) => this.pickScene(null, cx))
        .child(svg(ICON("sun")).size(14).flex_none().text_color(autoOn ? t.accent : t.dim))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().text_size(12).text_color(autoOn ? t.accent : t.foreground).child("自动轮换 · 每小时切换 13 套场景"))
          .child(div().font_family("Galmuri9").text_size(9).text_color(t.dim).child("默认模式；点击侧边栏顶部「Usagi · Day N」也可随时切到下一套。")))
        .child(div().flex_none().px(6).h(18).flex().items_center().border(1)
          .border_color(autoOn ? t.accent : alpha(t.border, "70"))
          .bg(autoOn ? t.accent : alpha(t.background, "60"))
          .font_family("Galmuri9").text_size(9).text_color(autoOn ? t.accent_foreground : t.dim)
          .child(autoOn ? "AUTO" : "启用")))
      .children(rows.map((pair, rIdx) => h_flex().id(`us-sc-row-${rIdx}`).w_full().gap(6)
        .children(pair.map(card))
        .when(pair.length === 1, (el) => el.child(div().flex_1()))));
  }

  pageShortcuts(t) {
    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, "帮助 · HELP", "快捷键与系统设置", "乌萨奇像素主题快捷键一览，以及 Herdr 全局系统设置入口。"))
      .children(SHORTCUTS.map((s, i) => h_flex().id(`us-key-${i}`).w_full().px(10).py(7).gap(10).items_center()
        .border(1).border_color(alpha(t.border, "55")).bg(alpha(t.background, "55"))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(12).text_color(t.foreground).child(s.label))
          .child(div().font_family("Galmuri9").text_size(9).text_color(t.dim).child(s.sub)))
        .child(div().flex_none().px(7).h(20).flex().items_center().border(1).border_color(alpha(t.accent, "90"))
          .bg(alpha(t.accent, "16")).font_family("Galmuri9").text_size(9).text_color(t.accent).child(s.key))))
      .child(h_flex().w_full().mt(4).p(10).gap(10).items_center()
        .border(1).border_color(alpha(t.border, "65")).bg(alpha(t.background, "65"))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(12).text_color(t.foreground).child("Herdr 全局系统设置"))
          .child(div().font_family("Galmuri9").text_size(9).text_color(t.dim).child("切换布局 (Layout)、全局字体字号、远程机器 (Machines)、提示音与更新。")))
        .child(h_flex().id("us-sys-btn").h(26).px(10).gap(6).items_center().cursor_pointer()
          .border(2).border_color(t.accent).bg(alpha(t.accent, "20"))
          .font_family("Galmuri9").text_size(10).text_color(t.accent)
          .hover((s) => s.bg(alpha(t.accent, "36")))
          .on_click(() => { this.dismiss(); run("app.settings"); })
          .child(svg(ICON("settings")).size(11))
          .child("打开 Herdr 设置 ↗")));
  }

  pageBody(t) {
    if (this.page === "tabs") return this.pageTabs(t);
    if (this.page === "hooks") return this.pageHooks(t);
    if (this.page === "hook-log") return this.pageHookLog(t);
    if (this.page === "scenes") return this.pageScenes(t);
    if (this.page === "shortcuts") return this.pageShortcuts(t);
    return this.pageHistory(t);
  }

  render() {
    const t = theme();
    const root = v_flex().id("usagi-settings").track_focus(this.handle).size_full().min_h(0).p(14).gap(10)
      .text_color(t.foreground).text_size(12)
      .on_key_down((e, cx) => {
        if (e.key === "escape") { cx.stop_propagation(); this.dismiss(); }
        else if (e.key === "down" && !e.modifiers?.control && !e.modifiers?.alt && !e.modifiers?.platform) { cx.stop_propagation(); this.stepPage(1, cx); }
        else if (e.key === "up" && !e.modifiers?.control && !e.modifiers?.alt && !e.modifiers?.platform) { cx.stop_propagation(); this.stepPage(-1, cx); }
      });

    const head = h_flex().flex_none().h(38).pb(6).gap(10).items_center().border_b(1).border_color(alpha(t.border, "55"))
      .child(div().size(32).flex_none().border(2).border_color(t.accent).child(image("mods/usagi-party/faces/usagi.png").size(28)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().font_family("Galmuri14").text_size(14).text_color(t.accent).child("USAGI SETTINGS"))
        .child(div().font_family("Galmuri9").text_size(9).text_color(t.muted).child("乌萨奇像素主题设置中心 · 配置即时生效并保存到 settings.json")))
      .child(h_flex().id("us-sys-top").h(24).px(8).gap(5).items_center().cursor_pointer()
        .border(1).border_color(alpha(t.border, "85")).bg(alpha(t.background, "70"))
        .font_family("Galmuri9").text_size(9).text_color(t.foreground)
        .hover((s) => s.border_color(t.accent).text_color(t.accent))
        .on_click(() => { this.dismiss(); run("app.settings"); })
        .child(svg(ICON("settings")).size(10).flex_none())
        .child("Herdr 设置 ↗"))
      .child(div().id("us-esc").flex_none().px(6).h(24).flex().items_center().border(1).border_color(alpha(t.border, "85"))
        .font_family("Galmuri9").text_size(10).text_color(t.dim).cursor_pointer()
        .hover((s) => s.border_color(t.accent).text_color(t.accent))
        .on_click(() => this.dismiss()).child("Esc"));

    const split = h_flex().flex_1().min_h(0).min_w(0).items_start()
      .child(this.nav(t))
      .child(v_flex().id(`us-body-${this.page}`).flex_1().min_w(0).h_full().pl(14).pr(4).overflow_y_scrollbar()
        .child(div().pb(8).child(this.pageBody(t))));

    const foot = h_flex().h(20).flex_none().pt(4).gap(8).items_center().border_t(1).border_color(alpha(t.border, "45"))
      .child(div().flex_1().min_w(0).truncate().font_family("Galmuri9").text_size(9)
        .text_color(this.note?.tone === "warn" ? t.blocked : t.done)
        .child(this.note?.text ?? ""))
      .child(div().flex_none().font_family("Galmuri9").text_size(9).text_color(t.dim).child("↑↓ 切换分类 · Ctrl+Shift+U · Esc 关闭"));

    return this.frame(t, root).child(head).child(split).child(foot);
  }
}
