// Usagi Settings: two-column 16-bit JRPG settings center modeled on Herdr Settings & over9k-options.
// Uses crisp normal system font for all settings navigation/options/descriptions while preserving the
// Usagi RPG frame, portrait, and emblem header. Supports English (default) & Simplified Chinese live switch.
import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layout, run, theme, shared, setShared, props, openOverlay, closeOverlay, appHome, home, readTextFile, writeTextFile, checking, window } from "herdr";
import { DEFAULT_PREFS, SCENE_LIST, normalizePrefs, canToggleTab, readPrefsFromSettingsText, mergeSettingsText } from "./prefs.js";
import { SETTINGS_STR } from "./i18n.js";

const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const AGENT_ICON = (n) => `mods/usagi-chrome/icons/agents/${n}.svg`;
const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;
const mix = (a, b, k) => {
  const ch = (c, i) => parseInt(String(c).slice(1 + i * 2, 3 + i * 2), 16) || 0;
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - k) + ch(b, i) * k).toString(16).padStart(2, "0")).join("")}`;
};
const RECT = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
const platform = () => window()?.platform ?? (/^[A-Za-z]:[\\/]/.test(home()) ? "windows" : home().startsWith("/Users/") ? "macos" : "linux");
const NORMAL_FONT = () => (platform() === "windows" ? "Segoe UI" : platform() === "macos" ? ".SystemUIFont" : "sans-serif");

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

const PAGE_DEFS = [
  { id: "history",   icon: "monitor" },
  { id: "tabs",      icon: "chevron-down" },
  { id: "hooks",     icon: "bolt" },
  { id: "hook-log",  icon: "quill" },
  { id: "lang",      icon: "cursor" },
  { id: "scenes",    icon: "sun" },
  { id: "shortcuts", icon: "settings" },
];

export default class UsagiSettings extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.prefs = loadLocalPrefs();
    const initial = props()?.page;
    this.page = PAGE_DEFS.some((p) => p.id === initial) ? initial : "history";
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

  s() {
    return SETTINGS_STR[this.prefs.lang === "zh-CN" ? "zh-CN" : "en"];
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
          if (!this.pendingSave) this.flashNote(this.s().savedOk, "ok", cx);
        } catch (e) {
          if (!this.pendingSave) this.flashNote(this.s().saveSkipped(String(e?.message ?? e).slice(0, 42)), "warn", cx);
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
      this.flashNote(this.s().keepOneTab, "warn", cx);
      return;
    }
    this.applyPrefs({ [key]: !this.prefs[key] }, cx);
  }

  pickLang(lang, cx) {
    if (this.prefs.lang === lang) return;
    this.applyPrefs({ lang }, cx);
  }

  pickScene(sceneId, cx) {
    setShared("usagi.scene.offset", 0);
    this.applyPrefs({ scene: sceneId }, cx);
  }

  stepPage(delta, cx) {
    const idx = Math.max(0, PAGE_DEFS.findIndex((p) => p.id === this.page));
    this.page = PAGE_DEFS[(idx + delta + PAGE_DEFS.length) % PAGE_DEFS.length].id;
    cx.notify();
  }

  copySnippet(text, cx) {
    try {
      cx.write_to_clipboard(text);
      this.flashNote(this.s().copiedCmd, "ok", cx);
    } catch (e) {
      this.flashNote(this.s().copyFail(String(e?.message ?? e).slice(0, 42)), "warn", cx);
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
    const s = this.s();
    const col = v_flex().id("us-nav").w(176).flex_none().h_full().pr(10).gap(2).overflow_y_scrollbar()
      .border_r(1).border_color(alpha(t.border, "60"));
    const items = [];
    let lastPart = null;
    PAGE_DEFS.forEach((p, i) => {
      const meta = s.pages[p.id];
      if (meta.part !== lastPart) {
        lastPart = meta.part;
        items.push(div().px(6).pt(i === 0 ? 2 : 10).pb(3).text_size(10.5).font_semibold().text_color(t.dim).child(meta.part));
      }
      const on = this.page === p.id;
      items.push(
        h_flex().id(`us-nav-${p.id}`).h(29).px(7).gap(6).items_center().cursor_pointer()
          .border(1).border_color(on ? alpha(t.accent, "b0") : alpha(t.border, "00"))
          .bg(on ? alpha(t.accent, "20") : alpha(t.background, "00"))
          .text_color(on ? t.accent : t.muted)
          .hover((st) => st.bg(on ? alpha(t.accent, "28") : t.hover).text_color(on ? t.accent : t.foreground))
          .on_click((_e, cx) => { this.page = p.id; cx.notify(); })
          .child(div().w(8).flex_none().flex().items_center().justify_center()
            .when(on, (el) => el.child(svg(ICON("cursor")).size(8).text_color(t.accent))))
          .child(svg(ICON(p.icon)).size(12).flex_none().text_color(on ? t.accent : t.dim))
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).when(on, (el) => el.font_medium()).child(meta.title)),
      );
    });
    return col.children(items);
  }

  pageHead(t, badge, title, desc) {
    return v_flex().w_full().pb(8).gap(3).border_b(1).border_color(alpha(t.border, "45"))
      .child(div().text_size(10.5).font_semibold().text_color(t.accent).child(badge))
      .child(div().text_size(16).font_semibold().text_color(t.foreground).child(title))
      .child(div().text_size(12).text_color(t.dim).child(desc));
  }

  toggleRow(t, key, title, desc, dimmed = false, iconSpec = null) {
    const s = this.s();
    const on = Boolean(this.prefs[key]);
    return h_flex().id(`us-opt-${key}`).w_full().min_w(0).px(10).py(8).gap(10).items_center()
      .border(1).border_color(on ? alpha(t.accent, "66") : alpha(t.border, "55"))
      .bg(on ? alpha(t.accent, "12") : alpha(t.background, "55"))
      .when(dimmed, (el) => el.opacity(0.5))
      .cursor_pointer().hover((st) => st.bg(alpha(t.accent, "20")).border_color(t.accent))
      .on_click((_e, cx) => this.toggle(key, cx))
      .when(Boolean(iconSpec), (el) => el.child(
        iconSpec.svg
          ? svg(iconSpec.svg).size(14).flex_none().text_color(iconSpec.color ?? t.accent)
          : image(iconSpec.image).size(14).flex_none(),
      ))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(13).font_medium().text_color(on ? t.foreground : t.muted).child(title))
        .child(div().text_size(11.5).text_color(t.dim).child(desc)))
      .child(h_flex().flex_none().w(48).h(22).px(4).items_center().justify_center().border(2)
        .border_color(on ? t.accent : alpha(t.border, "80"))
        .bg(on ? t.accent : alpha(t.background, "80"))
        .text_size(11).font_semibold()
        .text_color(on ? t.accent_foreground : t.dim)
        .child(on ? s.on : s.off));
  }

  historyBarPreview(t) {
    const p = this.prefs;
    const h = this.s().history;
    const chip = (label, iconSpec, active = false) => h_flex().h(20).px(5).gap(4).items_center().border(1)
      .border_color(active ? t.accent : alpha(t.border, "70"))
      .bg(active ? alpha(t.accent, "20") : alpha(t.background, "70"))
      .text_size(11).text_color(active ? t.foreground : t.muted)
      .child(iconSpec.svg ? svg(iconSpec.svg).size(10).text_color(iconSpec.color ?? t.accent) : image(iconSpec.image).size(10))
      .child(label);
    const enabledSpecs = [
      p.herdrTab && { label: "Herdr", icon: { svg: ICON("monitor") } },
      p.claudeTab && { label: "Claude", icon: { image: AGENT_ICON("claude") } },
      p.codexTab && { label: "Codex", icon: { image: AGENT_ICON("codex") } },
      p.hooksTab && { label: "Hooks", icon: { svg: ICON("bolt"), color: "#ffd35a" } },
    ].filter(Boolean);
    const tabs = enabledSpecs.map((item, idx) => chip(item.label, item.icon, idx === 0));

    return v_flex().w_full().p(9).gap(6).border(1).border_color(alpha(t.border, "60")).bg(alpha(t.background, "75"))
      .child(div().text_size(11).text_color(t.dim).child(h.previewLabel))
      .when(!p.historyMenu, (el) => el.child(div().py(4).text_size(12).text_color(t.muted).child(h.previewHidden)))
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
    const h = this.s().history;
    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, h.badge, h.title, h.desc))
      .child(this.toggleRow(t, "historyMenu", h.menuTitle, h.menuDesc))
      .child(this.toggleRow(t, "historyFoldButton", h.foldTitle, h.foldDesc, !this.prefs.historyMenu))
      .child(this.historyBarPreview(t));
  }

  pageTabs(t) {
    const tb = this.s().tabs;
    const dim = !this.prefs.historyMenu;
    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, tb.badge, tb.title, tb.desc))
      .child(this.toggleRow(t, "herdrTab", tb.herdrTitle, tb.herdrDesc, dim, { svg: ICON("monitor"), color: t.accent }))
      .child(this.toggleRow(t, "claudeTab", tb.claudeTitle, tb.claudeDesc, dim, { image: AGENT_ICON("claude") }))
      .child(this.toggleRow(t, "codexTab", tb.codexTitle, tb.codexDesc, dim, { image: AGENT_ICON("codex") }))
      .child(this.toggleRow(t, "hooksTab", tb.hooksTitle, tb.hooksDesc, dim, { svg: ICON("bolt"), color: "#ffd35a" }))
      .child(this.historyBarPreview(t));
  }

  pageHooks(t) {
    const hk = this.s().hooks;
    const dim = !this.prefs.hookEffects;
    const legend = (face, badge, color, title, desc) => h_flex().w_full().px(8).py(6).gap(8).items_center()
      .border(1).border_color(alpha(color, "70")).bg(alpha(color, "12"))
      .child(div().size(26).flex_none().border(1).border_color(color).bg(alpha(t.background, "c0"))
        .child(image(`mods/usagi-party/faces/${face}.png`).size(24)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().gap(6).items_center()
          .child(div().px(5).h(16).flex().items_center().border(1).border_color(color).text_size(10.5).font_medium().text_color(color).child(badge))
          .child(div().text_size(12.5).font_medium().text_color(t.foreground).child(title)))
        .child(div().text_size(11.5).text_color(t.dim).child(desc)));

    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, hk.badge, hk.title, hk.desc))
      .child(this.toggleRow(t, "hookEffects", hk.masterTitle, hk.masterDesc))
      .child(this.toggleRow(t, "hookStageCutin", hk.cutinTitle, hk.cutinDesc, dim))
      .child(this.toggleRow(t, "hookPaneFlash", hk.paneTitle, hk.paneDesc, dim))
      .child(v_flex().w_full().pt(2).gap(5)
        .child(div().text_size(11).font_semibold().text_color(t.accent).child(hk.legendTitle))
        .child(legend("usagi-magical", hk.firingBadge, "#ffd35a", hk.firingTitle, hk.firingDesc))
        .child(legend("usagi-pajama", hk.blockedBadge, "#ff6b7f", hk.blockedTitle, hk.blockedDesc))
        .child(legend("usagi-chef", hk.passBadge, "#7fe0b8", hk.passTitle, hk.passDesc)));
  }

  pageHookLog(t) {
    const hl = this.s().hookLog;
    const py = platform() === "windows" ? "python" : "python3";
    const wrapCmd = `${py} "${TAP_PATH()}" --name my-hook --event Stop -- <your-hook-cmd>`;
    const recentCount = shared("usagi.hooks")?.recent?.length ?? 0;

    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, hl.badge, hl.title, hl.desc))
      .child(v_flex().w_full().p(10).gap(6).border(1).border_color(alpha(t.accent, "60")).bg(alpha(t.background, "70"))
        .child(div().text_size(13).font_medium().text_color(t.foreground).child(hl.popupTitle))
        .child(div().text_size(11.5).text_color(t.dim).child(hl.popupDesc))
        .child(h_flex().pt(2).gap(8).items_center()
          .child(h_flex().id("us-open-latest-log").h(26).px(10).gap(5).items_center().cursor_pointer()
            .border(1).border_color(t.accent).bg(alpha(t.accent, "20")).text_size(12).font_medium().text_color(t.accent)
            .hover((st) => st.bg(alpha(t.accent, "36")))
            .on_click(() => {
              this.dismiss();
              openOverlay({ mod: "usagi-hooks", kind: "dialog", width: 580, height: 440, frame: "none", props: {} });
            })
            .child(svg(ICON("quill")).size(11))
            .child(hl.openLatest(recentCount)))
          .child(div().text_size(11).text_color(t.dim).child(hl.openHint))))
      .child(v_flex().w_full().p(10).gap(6).border(1).border_color(alpha(t.border, "60")).bg(alpha(t.background, "60"))
        .child(div().text_size(13).font_medium().text_color(t.foreground).child(hl.tapTitle))
        .child(div().text_size(11.5).text_color(t.dim).child(hl.tapDesc))
        .child(div().w_full().p(8).border(1).border_color(alpha(t.border, "70")).bg(alpha(t.background, "b0"))
          .text_size(11.5).text_color(t.foreground).child(wrapCmd))
        .child(h_flex().gap(6).items_center()
          .child(h_flex().id("us-copy-tap").h(26).px(10).gap(5).items_center().cursor_pointer()
            .border(1).border_color(alpha(t.foreground, "65")).bg(alpha(t.background, "80"))
            .text_size(12).text_color(t.foreground)
            .hover((st) => st.border_color(t.accent).text_color(t.accent))
            .on_click((_e, cx) => this.copySnippet(wrapCmd, cx))
            .child(hl.copyCmd))));
  }

  pageLang(t) {
    const lp = this.s().langPage;
    const opt = (id, title, tag, desc) => {
      const on = this.prefs.lang === id;
      return h_flex().id(`us-lang-${id}`).w_full().px(10).py(9).gap(10).items_center().cursor_pointer()
        .border(on ? 2 : 1).border_color(on ? t.accent : alpha(t.border, "60"))
        .bg(on ? alpha(t.accent, "18") : alpha(t.background, "55"))
        .hover((st) => st.bg(alpha(t.accent, "24")).border_color(t.accent))
        .on_click((_e, cx) => this.pickLang(id, cx))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().gap(6).items_center()
            .child(div().text_size(13).font_semibold().text_color(on ? t.accent : t.foreground).child(title))
            .when(Boolean(tag), (el) => el.child(div().px(5).h(16).flex().items_center()
              .border(1).border_color(alpha(t.border, "80")).text_size(10).text_color(t.dim).child(tag))))
          .child(div().text_size(11.5).text_color(t.dim).child(desc)))
        .child(div().flex_none().px(8).h(22).flex().items_center().border(1)
          .border_color(on ? t.accent : alpha(t.border, "70"))
          .bg(on ? t.accent : alpha(t.background, "60"))
          .text_size(11).font_semibold().text_color(on ? t.accent_foreground : t.dim)
          .child(on ? lp.active : lp.select));
    };

    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, lp.badge, lp.title, lp.desc))
      .child(opt("en", lp.enTitle, lp.enTag, lp.enDesc))
      .child(opt("zh-CN", "简体中文", null, lp.zhDesc))
      .child(div().w_full().p(9).border(1).border_color(alpha(t.border, "50")).bg(alpha(t.background, "50"))
        .text_size(11.5).text_color(t.dim).child(lp.scopeNote));
  }

  pageScenes(t) {
    const scStr = this.s().scenes;
    const zh = this.prefs.lang === "zh-CN";
    const picked = this.prefs.scene;
    const liveScene = shared("usagi.scene") ?? "starry-meadow";
    const rows = [];
    for (let i = 0; i < SCENE_LIST.length; i += 2) rows.push(SCENE_LIST.slice(i, i + 2));

    const card = (sc) => {
      const selected = picked === sc.id;
      const liveNow = liveScene === sc.id;
      const primary = zh ? sc.name : sc.en;
      const secondary = zh ? sc.en : sc.id;
      return h_flex().id(`us-sc-${sc.id}`).flex_1().min_w(0).px(8).py(6).gap(8).items_center().cursor_pointer()
        .border(selected ? 2 : 1).border_color(selected ? t.accent : liveNow ? alpha(sc.accent, "99") : alpha(t.border, "55"))
        .bg(selected ? alpha(t.accent, "1c") : alpha(t.background, "55"))
        .hover((st) => st.bg(alpha(t.accent, "24")).border_color(t.accent))
        .on_click((_e, cx) => this.pickScene(sc.id, cx))
        .child(h_flex().flex_none().p(2).gap(2).border(1).border_color(sc.frame).bg(sc.bg)
          .child(div().size(8).bg(sc.accent))
          .child(div().size(8).bg(sc.frame)))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().w_full().truncate().text_size(12).font_medium().text_color(selected ? t.accent : t.foreground).child(primary))
          .child(div().w_full().truncate().text_size(10.5).text_color(t.dim).child(secondary)))
        .when(selected || liveNow, (el) => el.child(div().flex_none().px(5).h(16).flex().items_center()
          .border(1).border_color(selected ? t.accent : sc.accent).text_size(10)
          .text_color(selected ? t.accent : sc.accent).child(selected ? scStr.pinned : scStr.current)));
    };

    const autoOn = picked === null;
    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, scStr.badge, scStr.title, scStr.desc))
      .child(h_flex().id("us-sc-auto").w_full().px(10).py(8).gap(10).items_center().cursor_pointer()
        .border(autoOn ? 2 : 1).border_color(autoOn ? t.accent : alpha(t.border, "60"))
        .bg(autoOn ? alpha(t.accent, "18") : alpha(t.background, "55"))
        .hover((st) => st.bg(alpha(t.accent, "24")).border_color(t.accent))
        .on_click((_e, cx) => this.pickScene(null, cx))
        .child(svg(ICON("sun")).size(14).flex_none().text_color(autoOn ? t.accent : t.dim))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().text_size(13).font_medium().text_color(autoOn ? t.accent : t.foreground).child(scStr.autoTitle))
          .child(div().text_size(11.5).text_color(t.dim).child(scStr.autoDesc)))
        .child(div().flex_none().px(7).h(20).flex().items_center().border(1)
          .border_color(autoOn ? t.accent : alpha(t.border, "70"))
          .bg(autoOn ? t.accent : alpha(t.background, "60"))
          .text_size(10.5).font_semibold().text_color(autoOn ? t.accent_foreground : t.dim)
          .child(autoOn ? scStr.autoOn : scStr.autoOff)))
      .children(rows.map((pair, rIdx) => h_flex().id(`us-sc-row-${rIdx}`).w_full().gap(6)
        .children(pair.map(card))
        .when(pair.length === 1, (el) => el.child(div().flex_1()))));
  }

  pageShortcuts(t) {
    const sh = this.s().shortcuts;
    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, sh.badge, sh.title, sh.desc))
      .children(sh.list.map((item, i) => h_flex().id(`us-key-${i}`).w_full().px(10).py(8).gap(10).items_center()
        .border(1).border_color(alpha(t.border, "55")).bg(alpha(t.background, "55"))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(13).font_medium().text_color(t.foreground).child(item.label))
          .child(div().text_size(11.5).text_color(t.dim).child(item.sub)))
        .child(div().flex_none().px(8).h(22).flex().items_center().border(1).border_color(alpha(t.accent, "90"))
          .bg(alpha(t.accent, "16")).text_size(11).font_medium().text_color(t.accent).child(item.key))))
      .child(h_flex().w_full().mt(4).p(10).gap(10).items_center()
        .border(1).border_color(alpha(t.border, "65")).bg(alpha(t.background, "65"))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(13).font_medium().text_color(t.foreground).child(sh.sysTitle))
          .child(div().text_size(11.5).text_color(t.dim).child(sh.sysDesc)))
        .child(h_flex().id("us-sys-btn").h(28).px(10).gap(6).items_center().cursor_pointer()
          .border(2).border_color(t.accent).bg(alpha(t.accent, "20"))
          .text_size(12).font_medium().text_color(t.accent)
          .hover((st) => st.bg(alpha(t.accent, "36")))
          .on_click(() => { this.dismiss(); run("app.settings"); })
          .child(svg(ICON("settings")).size(11))
          .child(sh.sysBtn)));
  }

  pageBody(t) {
    if (this.page === "tabs") return this.pageTabs(t);
    if (this.page === "hooks") return this.pageHooks(t);
    if (this.page === "hook-log") return this.pageHookLog(t);
    if (this.page === "lang") return this.pageLang(t);
    if (this.page === "scenes") return this.pageScenes(t);
    if (this.page === "shortcuts") return this.pageShortcuts(t);
    return this.pageHistory(t);
  }

  render() {
    const t = theme();
    const s = this.s();
    const zh = this.prefs.lang === "zh-CN";
    const root = v_flex().id("usagi-settings").track_focus(this.handle).size_full().min_h(0).p(14).gap(10)
      .font_family(NORMAL_FONT()).text_color(t.foreground).text_size(12.5)
      .on_key_down((e, cx) => {
        if (e.key === "escape") { cx.stop_propagation(); this.dismiss(); }
        else if (e.key === "down" && !e.modifiers?.control && !e.modifiers?.alt && !e.modifiers?.platform) { cx.stop_propagation(); this.stepPage(1, cx); }
        else if (e.key === "up" && !e.modifiers?.control && !e.modifiers?.alt && !e.modifiers?.platform) { cx.stop_propagation(); this.stepPage(-1, cx); }
      });

    const langPill = (code, label) => {
      const on = this.prefs.lang === code;
      return div().id(`us-q-lang-${code}`).h(22).px(7).flex().items_center().cursor_pointer()
        .bg(on ? t.accent : alpha(t.background, "60"))
        .text_size(11).font_medium().text_color(on ? t.accent_foreground : t.dim)
        .hover((st) => st.text_color(on ? t.accent_foreground : t.foreground))
        .on_click((_e, cx) => this.pickLang(code, cx))
        .child(label);
    };

    const head = h_flex().flex_none().h(40).pb(6).gap(8).items_center().border_b(1).border_color(alpha(t.border, "55"))
      .child(div().size(32).flex_none().border(2).border_color(t.accent).child(image("mods/usagi-party/faces/usagi.png").size(28)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().font_family("Galmuri14").text_size(14).text_color(t.accent).child("USAGI SETTINGS"))
        .child(div().truncate().text_size(11).text_color(t.muted).child(s.subtitle)))
      .child(h_flex().flex_none().border(1).border_color(alpha(t.border, "85")).overflow_hidden()
        .child(langPill("en", "EN"))
        .child(langPill("zh-CN", "中文")))
      .child(h_flex().id("us-sys-top").h(24).px(8).gap(5).items_center().cursor_pointer()
        .border(1).border_color(alpha(t.border, "85")).bg(alpha(t.background, "70"))
        .text_size(11.5).text_color(t.foreground)
        .hover((st) => st.border_color(t.accent).text_color(t.accent))
        .on_click(() => { this.dismiss(); run("app.settings"); })
        .child(svg(ICON("settings")).size(10).flex_none())
        .child(s.herdrBtn))
      .child(div().id("us-esc").flex_none().px(7).h(24).flex().items_center().border(1).border_color(alpha(t.border, "85"))
        .text_size(11.5).text_color(t.dim).cursor_pointer()
        .hover((st) => st.border_color(t.accent).text_color(t.accent))
        .on_click(() => this.dismiss()).child(s.esc));

    const split = h_flex().flex_1().min_h(0).min_w(0).items_start()
      .child(this.nav(t))
      .child(v_flex().id(`us-body-${this.page}-${zh ? "zh" : "en"}`).flex_1().min_w(0).h_full().pl(14).pr(4).overflow_y_scrollbar()
        .child(div().pb(8).child(this.pageBody(t))));

    const foot = h_flex().h(20).flex_none().pt(4).gap(8).items_center().border_t(1).border_color(alpha(t.border, "45"))
      .child(div().flex_1().min_w(0).truncate().text_size(11)
        .text_color(this.note?.tone === "warn" ? t.blocked : t.done)
        .child(this.note?.text ?? ""))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(s.footerHint));

    return this.frame(t, root).child(head).child(split).child(foot);
  }
}
