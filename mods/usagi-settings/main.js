// Usagi Settings: two-column 16-bit JRPG settings center modeled on Herdr Settings & over9k-options.
// Uses crisp normal system font for all settings navigation/options/descriptions while preserving the
// Usagi RPG frame, portrait, and emblem header. Supports English (default) & Simplified Chinese live switch.
import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, spaces, layout, run, theme, settings, shared, setShared, props, openOverlay, closeOverlay, appHome, home, exec, readTextFile, writeTextFile, checking, window } from "herdr";
import { THEME_VERSION, DEFAULT_PREFS, BG_BLUR_RANGE, QUOTA_PROVIDER_KEYS, SCENE_LIST, GROUPS, ROSTER_META, LEGACY_CHARACTERS, normalizePrefs, normalizeProtagonist, normalizeBgBlur, normalizeQuotaDisplayMode, normalizeQuotaProviders, blurFromRatio, promoteProtagonist, canToggleTab, hasBottomPanel, readPrefsFromSettingsText, mergeSettingsText, hasThemeUpdate, joinAppPath, isTimeoutFailure, formatTapPath, updaterExecCandidates } from "./prefs.js";
import { SETTINGS_STR } from "./i18n.js";

const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const AGENT_ICON = (n) => `mods/usagi-chrome/icons/agents/${n}.svg`;
const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;
const mix = (a, b, k) => {
  const ch = (c, i) => parseInt(String(c).slice(1 + i * 2, 3 + i * 2), 16) || 0;
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - k) + ch(b, i) * k).toString(16).padStart(2, "0")).join("")}`;
};
const RECT = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
let _plat = null;
let _normFont = null;
const platform = () => {
  if (_plat) return _plat;
  const wp = window()?.platform;
  if (wp) return (_plat = wp);
  const h = home();
  return /^[A-Za-z]:[\\/]/.test(h) ? "windows" : h.startsWith("/Users/") ? "macos" : "linux";
};
const NORMAL_FONT = () => {
  if (_normFont) return _normFont;
  const p = platform();
  const f = p === "windows" ? "Segoe UI" : p === "macos" ? ".SystemUIFont" : "sans-serif";
  return _plat ? (_normFont = f) : f;
};
const SPECIAL_ZH = {
  "YAHA FIREWORKS!": "呀哈烟花连射！",
  "PINK SASUMATA!": "粉色讨伐棒！",
  "NANTOKA NARE!": "总会有办法的！",
  "LOOK AT ME!": "快夸我可爱！",
  "HUNTER SLASH!": "讨伐一闪！",
  "SODA SPLASH!": "气泡痛饮冲击！",
  "LION THUNDER!": "风狮雷鸣！",
  "CRAB RIBBON!": "螃蟹发箍束缚！",
  "PAJAMA GROOVE!": "睡衣律动圣域！",
  "BEETLE BONK!": "独角仙重撞！",
  "ODE SMASH!": "奥德重击！",
  "POCHETTE FLASH!": "手工小包闪斩！",
  "PAYDAY STAMP!": "发薪盖章制裁！",
  "GARLIC MAX!": "蒜蓉加满烈焰！",
  "ROYAL ORDER!": "伟大敕令！",
  "STAR CHORUS!": "星光合唱！",
  "FLOPPY METEOR!": "垂耳流星雨！",
  "MAGICAL YAHA!": "魔法呀哈光束！",
};
const specialLabel = (name, zh) => (zh ? (SPECIAL_ZH[name] ?? name) : name);

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
const SETTINGS_FILE = () => joinAppPath(appHome(), "settings.json");
const TAP_PATH = () => formatTapPath(appHome(), Boolean(settings()?.wsl));
async function questLogCommand(action) {
  const wsl = Boolean(settings()?.wsl);
  const name = "mods/usagi-chronicle/hermes_follow.py";
  const result = await exec(!wsl && platform() === "windows" ? "python" : "python3",
    ["-X", "utf8", wsl ? `./${name}` : joinAppPath(appHome(), name), action],
    wsl ? { cwd: appHome(), timeout: 4000 } : { timeout: 4000 });
  if (result.code !== 0) throw new Error("Hermes quest log helper failed");
  const state = JSON.parse(result.stdout);
  if (typeof state.enabled !== "boolean" || typeof state.available !== "boolean"
      || !(state.cutoff === null || Number.isFinite(state.cutoff))
      || !(state.disabledAt === null || Number.isFinite(state.disabledAt))) throw new Error("Invalid Hermes quest log state");
  return state;
}
const runUpdater = async (mode, timeout) => {
  const candidates = updaterExecCandidates(appHome(), mode, THEME_VERSION, timeout, Boolean(settings()?.wsl), platform());
  let lastRes = null;
  let lastErr = null;
  for (const c of candidates) {
    const t0 = Date.now();
    let err = null;
    try {
      const res = await exec(c.cmd, c.args, c.opts);
      lastRes = res;
      const raw = (res?.stdout || "").trim();
      if (res?.code === 0 && raw) {
        try {
          JSON.parse(raw);
          return res;
        } catch {}
      }
    } catch (e) {
      err = e;
      lastErr = e;
    }
    if (isTimeoutFailure(err, Date.now() - t0, c.opts?.timeout ?? timeout)) {
      if (err) throw err;
      break;
    }
  }
  if (lastRes) return lastRes;
  throw lastErr ?? new Error("python interpreter not found");
};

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
  { id: "cast",      icon: "heart" },
  { id: "shortcuts", icon: "settings" },
];

export default class UsagiSettings extends View {
  init(_props, cx) {
    if (!checking()) this.updateQuestLog(cx, "list");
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
    this.draggingBlur = false;
    this.blurTrackW = null;
    this.checkingUpdate = false;
    this.applyingUpdate = false;
    this.updError = null;
    this.updApplyError = null;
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
    if (("historyMenu" in patch || "quotaPanel" in patch || "hooksTab" in patch) && !narrow() && find(layout(), "sessions")) {
      run(hasBottomPanel(next) ? "layout.show" : "layout.hide", { id: "sessions" });
      if (patch.quotaPanel === true) run("layout.select", { stack: "sessions", child: "sessions-quota" });
      else if (patch.historyMenu === true) run("layout.select", { stack: "sessions", child: "sessions-history" });
      else if (patch.hooksTab === true) run("layout.select", { stack: "sessions", child: "sessions-hooks" });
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

  toggleQuotaProvider(providerId, cx) {
    const cur = normalizeQuotaProviders(this.prefs.quotaProviders);
    this.applyPrefs({ quotaProviders: { ...cur, [providerId]: !cur[providerId] } }, cx);
  }

  selectAllQuotaProviders(cx) {
    const all = {};
    for (const k of QUOTA_PROVIDER_KEYS) all[k] = true;
    this.applyPrefs({ quotaProviders: all }, cx);
  }

  pickLang(lang, cx) {
    if (this.prefs.lang === lang) return;
    this.applyPrefs({ lang }, cx);
  }

  pickScene(sceneId, cx) {
    setShared("usagi.scene.offset", 0);
    this.applyPrefs({ scene: sceneId }, cx);
  }

  pickBgBlur(value, cx) {
    const next = normalizeBgBlur(value);
    if (this.prefs.bgBlur === next) return;
    this.applyPrefs({ bgBlur: next }, cx);
  }

  slideBlur(localX, boundsW, cx) {
    const w = (typeof boundsW === "number" && boundsW > 0) ? boundsW : this.blurTrackW;
    if (!w) return;
    const ratio = (Number(localX) || 0) / w;
    this.pickBgBlur(blurFromRatio(ratio), cx);
  }

  focusPartyKey() {
    const all = agents();
    const focusedAg = all.find((a) => a.focused);
    if (focusedAg) {
      const first = all.find((a) => a.tab === focusedAg.tab);
      return first && first.address !== focusedAg.address ? `agent:${focusedAg.address}` : `tab:${focusedAg.tab}`;
    }
    const activeTab = spaces().find((s) => s.active)?.tabs?.find((tb) => tb.active);
    return activeTab ? `tab:${activeTab.id}` : null;
  }

  pickProtagonist(charId, cx) {
    const id = normalizeProtagonist(charId);
    const currentParty = shared("usagi.party");
    if (currentParty && typeof currentParty === "object") {
      const nextParty = promoteProtagonist(currentParty, id, this.focusPartyKey());
      if (JSON.stringify(nextParty) !== JSON.stringify(currentParty)) setShared("usagi.party", nextParty);
    }
    if (this.prefs.protagonist !== id) this.applyPrefs({ protagonist: id }, cx);
    else cx.notify();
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

  checkThemeUpdate(cx) {
    if (checking() || this.checkingUpdate || this.applyingUpdate) return;
    this.checkingUpdate = true;
    this.updError = null;
    this.updApplyError = null;
    cx.notify();
    cx.spawn(async (asyncCx) => {
      try {
        const res = await runUpdater("--check", 15000);
        const out = JSON.parse((res.stdout || "").trim() || "{}");
        if (out?.ok) {
          setShared("usagi.update", out);
          try { localStorage.setItem("usagi.update.checkedAt", String(Date.now())); } catch {}
          const sh = this.s().shortcuts;
          this.flashNote(hasThemeUpdate(out, THEME_VERSION) ? sh.updAvailable(out.latestVersion) : sh.updUpToDate(THEME_VERSION), "ok", asyncCx);
        } else {
          const msg = String(out?.error || res.stderr || "network error").slice(0, 110);
          this.updError = msg;
          this.flashNote(this.s().shortcuts.updFail(msg), "warn", asyncCx);
        }
      } catch (e) {
        const msg = String(e?.message ?? e).slice(0, 110);
        this.updError = msg;
        if (this.alive) this.flashNote(this.s().shortcuts.updFail(msg), "warn", asyncCx);
      } finally {
        this.checkingUpdate = false;
        if (this.alive) asyncCx.notify();
      }
    });
  }

  applyThemeUpdate(cx) {
    if (checking() || this.applyingUpdate) return;
    this.applyingUpdate = true;
    this.updError = null;
    this.updApplyError = null;
    cx.notify();
    const runTask = async (asyncCx) => {
      try {
        const res = await runUpdater("--apply", 90000);
        const out = JSON.parse((res.stdout || "").trim() || "{}");
        if (out?.ok) {
          const installed = out.installedVersion || THEME_VERSION;
          setShared("usagi.update", {
            ok: true,
            currentVersion: installed,
            latestVersion: installed,
            hasUpdate: false,
            notes: out.notes ?? {},
            checkedAt: Date.now(),
            justUpdatedTo: installed,
          });
          try { localStorage.setItem("usagi.update.checkedAt", String(Date.now())); } catch {}
          if (this.alive) this.flashNote(this.s().shortcuts.updAppliedOk(installed), "ok", asyncCx);
        } else {
          const msg = String(out?.error || res.stderr || "apply failed").slice(0, 110);
          this.updApplyError = msg;
          if (this.alive) this.flashNote(this.s().shortcuts.updApplyFail(msg), "warn", asyncCx);
        }
      } catch (e) {
        const msg = String(e?.message ?? e).slice(0, 110);
        this.updApplyError = msg;
        if (this.alive) this.flashNote(this.s().shortcuts.updApplyFail(msg), "warn", asyncCx);
      } finally {
        this.applyingUpdate = false;
        if (this.alive) {
          try { asyncCx.notify(); } catch {}
        }
      }
    };
    try {
      cx.spawn(runTask, { owner: null });
    } catch {
      cx.spawn(runTask);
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
    const col = v_flex().id("us-nav").w(200).flex_none().h_full().pr(12).gap(2).overflow_y_scrollbar()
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
      const showUpdDot = p.id === "shortcuts" && hasThemeUpdate(shared("usagi.update"), THEME_VERSION);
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
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).when(on, (el) => el.font_medium()).child(meta.title))
          .when(showUpdDot, (el) => el.child(div().size(6).flex_none().bg("#6ee7b7"))),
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

  updateQuestLog(cx, action) {
    if (this.questLogBusy) return;
    this.questLogBusy = true;
    return cx.spawn(async (cx) => {
      try {
        this.questLog = await questLogCommand(action);
        setShared("usagi.questLogEnabled", this.questLog.enabled);
        setShared("usagi.questLogCutoff", this.questLog.cutoff);
        setShared("usagi.questLogDisabledAt", this.questLog.disabledAt);
        setShared("usagi.logRevision", Date.now());
        this.questLogError = false;
      } catch {
        this.questLogError = true;
      } finally {
        this.questLogBusy = false;
        if (this.alive) cx.notify();
      }
    });
  }

  toggleRow(t, key, title, desc, dimmed = false, iconSpec = null, override = null) {
    const s = this.s();
    const on = override?.on ?? Boolean(this.prefs[key]);
    return h_flex().id(`us-opt-${key}`).w_full().min_w(0).px(10).py(8).gap(10).items_center()
      .border(1).border_color(on ? alpha(t.accent, "66") : alpha(t.border, "55"))
      .bg(on ? alpha(t.accent, "12") : alpha(t.background, "55"))
      .when(dimmed, (el) => el.opacity(0.5))
      .when(Boolean(override?.tooltip), (el) => el.tooltip(override.tooltip))
      .when(!override?.disabled, (el) => el.cursor_pointer().hover((st) => st.bg(alpha(t.accent, "20")).border_color(t.accent))
        .on_click((_e, cx) => override ? override.click(cx) : this.toggle(key, cx)))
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
    const zh = p.lang === "zh-CN";
    const h = this.s().history;
    const visible = hasBottomPanel(p);
    const chip = (label, iconSpec, active = false) => h_flex().h(20).px(5).gap(4).items_center().border(1)
      .border_color(active ? t.accent : alpha(t.border, "70"))
      .bg(active ? alpha(t.accent, "20") : alpha(t.background, "70"))
      .text_size(11).text_color(active ? t.foreground : t.muted)
      .child(iconSpec.svg ? svg(iconSpec.svg).size(10).text_color(iconSpec.color ?? t.accent) : image(iconSpec.image).size(10))
      .child(label);
    const topSpecs = [
      p.quotaPanel && { label: zh ? "额度" : "Quota", icon: { svg: ICON("quota"), color: t.accent } },
      p.historyMenu && { label: zh ? "历史" : "History", icon: { svg: ICON("history"), color: t.accent } },
      p.hooksTab && { label: zh ? "钩子" : "Hooks", icon: { svg: ICON("bolt"), color: "#ffd35a" } },
    ].filter(Boolean);
    const subSpecs = [
      p.herdrTab && { label: "Herdr", icon: { svg: ICON("monitor") } },
      p.claudeTab && { label: "Claude", icon: { image: AGENT_ICON("claude") } },
      p.codexTab && { label: "Codex", icon: { image: AGENT_ICON("codex") } },
      p.antigravityTab && { label: "Agy", icon: { image: AGENT_ICON("antigravity") } },
      p.hermesTab && { label: "Hermes", icon: { image: AGENT_ICON("hermes") } },
      p.piTab && { label: "Pi", icon: { image: AGENT_ICON("pi") } },
      p.opencodeTab && { label: "OpenCode", icon: { image: AGENT_ICON("opencode") } },
      p.geminiTab && { label: "Gemini", icon: { image: AGENT_ICON("gemini") } },
      p.kimiTab && { label: "Kimi", icon: { image: AGENT_ICON("kimi") } },
      p.copilotTab && { label: "Copilot", icon: { image: AGENT_ICON("copilot") } },
    ].filter(Boolean);

    return v_flex().w_full().p(9).gap(6).border(1).border_color(alpha(t.border, "60")).bg(alpha(t.background, "75"))
      .child(div().text_size(11).text_color(t.dim).child(h.previewLabel))
      .when(!visible, (el) => el.child(div().py(4).text_size(12).text_color(t.muted).child(h.previewHidden)))
      .when(visible, (el) => el.child(
        h_flex().w_full().h(28).px(6).gap(4).items_center().border(1).border_color(alpha(t.foreground, "55")).bg(alpha(t.chrome, "c0"))
          .children(topSpecs.map((item, idx) => chip(item.label, item.icon, idx === 0)))
          .child(div().flex_1())
          .when(p.historyFoldButton, (b) => b.child(
            div().size(20).flex().items_center().justify_center().border(1).border_color(alpha(t.border, "80")).bg(alpha(t.background, "60"))
              .child(svg(ICON("chevron-down")).size(9).text_color(t.accent)),
          )),
      ))
      .when(p.historyMenu, (el) => el
        .child(div().pt(2).text_size(10.5).text_color(t.dim).child(h.previewSubLabel))
        .child(h_flex().w_full().min_h(26).px(6).py(3).gap(4).items_center().flex_wrap().border(1).border_color(alpha(t.border, "55")).bg(alpha(t.background, "90"))
          .children(subSpecs.map((item, idx) => chip(item.label, item.icon, idx === 0)))));
  }

  quotaProvidersPicker(t) {
    const h = this.s().history;
    const qp = normalizeQuotaProviders(this.prefs.quotaProviders);
    const dimmed = !this.prefs.quotaPanel;
    const enabledCount = QUOTA_PROVIDER_KEYS.filter((k) => qp[k]).length;
    const rows = [];
    for (let i = 0; i < QUOTA_PROVIDER_KEYS.length; i += 2) rows.push(QUOTA_PROVIDER_KEYS.slice(i, i + 2));

    const item = (id) => {
      const on = Boolean(qp[id]);
      const meta = h.quotaProviders[id] ?? { name: id, src: "" };
      return h_flex().id(`us-qp-${id}`).flex_1().min_w(0).px(9).py(7).gap(8).items_center().cursor_pointer()
        .border(1).border_color(on ? alpha(t.accent, "88") : alpha(t.border, "50"))
        .bg(on ? alpha(t.accent, "16") : alpha(t.background, "50"))
        .hover((st) => st.bg(alpha(t.accent, "24")).border_color(t.accent))
        .on_click((_e, cx) => this.toggleQuotaProvider(id, cx))
        .child(div().size(16).flex_none().flex().items_center().justify_center()
          .border(1).border_color(on ? t.accent : alpha(t.border, "85"))
          .bg(on ? t.accent : alpha(t.background, "90"))
          .text_size(10.5).font_semibold().text_color(t.accent_foreground)
          .child(on ? "✓" : ""))
        .child(image(AGENT_ICON(id)).size(15).flex_none())
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().w_full().truncate().text_size(12.5).font_medium().text_color(on ? t.foreground : t.muted).child(meta.name))
          .child(div().w_full().truncate().text_size(10.5).text_color(t.dim).child(meta.src)));
    };

    return v_flex().id("us-quota-providers").w_full().p(10).gap(7)
      .border(1).border_color(alpha(t.border, "60")).bg(alpha(t.background, "55"))
      .when(dimmed, (el) => el.opacity(0.5))
      .child(h_flex().w_full().gap(8).items_center()
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(h_flex().gap(6).items_center()
            .child(div().text_size(13).font_medium().text_color(t.foreground).child(h.quotaPickTitle))
            .child(div().px(5).h(16).flex().items_center().border(1).border_color(alpha(t.accent, "70"))
              .bg(alpha(t.accent, "16")).text_size(10).text_color(t.accent)
              .child(`${enabledCount}/${QUOTA_PROVIDER_KEYS.length}`)))
          .child(div().text_size(11.5).text_color(t.dim).child(h.quotaPickDesc)))
        .when(enabledCount < QUOTA_PROVIDER_KEYS.length, (el) => el.child(
          div().id("us-qp-all").flex_none().px(8).h(22).flex().items_center().cursor_pointer()
            .border(1).border_color(alpha(t.accent, "85")).bg(alpha(t.accent, "18"))
            .text_size(11).text_color(t.accent)
            .hover((st) => st.bg(alpha(t.accent, "32")))
            .on_click((_e, cx) => this.selectAllQuotaProviders(cx))
            .child(h.quotaSelectAll),
        )))
      .children(rows.map((pair, rIdx) => h_flex().id(`us-qp-row-${rIdx}`).w_full().gap(6)
        .children(pair.map(item))
        .when(pair.length === 1, (el) => el.child(div().flex_1()))));
  }

  pickQuotaDisplayMode(mode, cx) {
    const clean = normalizeQuotaDisplayMode(mode);
    if (this.prefs.quotaDisplayMode === clean) return;
    this.applyPrefs({ quotaDisplayMode: clean }, cx);
  }

  quotaModeRow(t) {
    const h = this.s().history;
    const mode = normalizeQuotaDisplayMode(this.prefs.quotaDisplayMode);
    const dimmed = !this.prefs.quotaPanel;
    const btn = (id, label) => {
      const on = mode === id;
      return div().id(`us-qm-${id}`).h(24).px(9).flex().items_center().justify_center().cursor_pointer()
        .border(1).border_color(on ? t.accent : alpha(t.border, "75"))
        .bg(on ? t.accent : alpha(t.background, "80"))
        .text_size(11).font_semibold()
        .text_color(on ? t.accent_foreground : t.muted)
        .hover((st) => st.border_color(t.accent).text_color(on ? t.accent_foreground : t.foreground))
        .on_click((_e, cx) => this.pickQuotaDisplayMode(id, cx))
        .child(label);
    };
    return h_flex().id("us-quota-mode").w_full().min_w(0).px(10).py(8).gap(10).items_center()
      .border(1).border_color(alpha(t.border, "60")).bg(alpha(t.background, "55"))
      .when(dimmed, (el) => el.opacity(0.5))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(13).font_medium().text_color(t.foreground).child(h.quotaModeTitle))
        .child(div().text_size(11.5).text_color(t.dim).child(h.quotaModeDesc)))
      .child(h_flex().flex_none().gap(4).items_center()
        .child(btn("remaining", h.quotaModeRemaining))
        .child(btn("used", h.quotaModeUsed)));
  }

  pageHistory(t) {
    const h = this.s().history;
    const anyOn = hasBottomPanel(this.prefs);
    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, h.badge, h.title, h.desc))

      .child(this.toggleRow(t, "quotaPanel", h.quotaTitle, h.quotaDesc, false, { svg: ICON("quota"), color: t.accent }))
      .child(this.quotaModeRow(t))
      .child(this.quotaProvidersPicker(t))
      .child(this.toggleRow(t, "historyMenu", h.menuTitle, h.menuDesc, false, { svg: ICON("history"), color: t.accent }))
      .child(this.toggleRow(t, "hooksTab", h.hooksTopTitle, h.hooksTopDesc, false, { svg: ICON("bolt"), color: "#ffd35a" }))
      .child(this.toggleRow(t, "historyFoldButton", h.foldTitle, h.foldDesc, !anyOn))
      .child(this.historyBarPreview(t));
  }

  pageTabs(t) {
    const tb = this.s().tabs;
    const dim = !this.prefs.historyMenu;
    const defs = [
      ["herdrTab", tb.herdrTitle, tb.herdrDesc, { svg: ICON("monitor"), color: t.accent }],
      ["claudeTab", tb.claudeTitle, tb.claudeDesc, { image: AGENT_ICON("claude") }],
      ["codexTab", tb.codexTitle, tb.codexDesc, { image: AGENT_ICON("codex") }],
      ["antigravityTab", tb.antigravityTitle, tb.antigravityDesc, { image: AGENT_ICON("antigravity") }],
      ["hermesTab", tb.hermesTitle, tb.hermesDesc, { image: AGENT_ICON("hermes") }],
      ["piTab", tb.piTitle, tb.piDesc, { image: AGENT_ICON("pi") }],
      ["opencodeTab", tb.opencodeTitle, tb.opencodeDesc, { image: AGENT_ICON("opencode") }],
      ["geminiTab", tb.geminiTitle, tb.geminiDesc, { image: AGENT_ICON("gemini") }],
      ["kimiTab", tb.kimiTitle, tb.kimiDesc, { image: AGENT_ICON("kimi") }],
      ["copilotTab", tb.copilotTitle, tb.copilotDesc, { image: AGENT_ICON("copilot") }],
    ];
    return v_flex().w_full().gap(7)
      .child(this.pageHead(t, tb.badge, tb.title, tb.desc))
      .children(defs.map(([k, title, desc, icon]) => this.toggleRow(t, k, title, desc, dim, icon)))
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
      .child(this.toggleRow(t, "hermesQuestLog", hk.hermesPreviewsTitle,
        this.questLogError ? hk.hermesQuestError : hk.hermesPreviewsDesc, false, null, {
          on: this.questLog?.enabled === true,
          disabled: Boolean(this.questLogBusy || (this.questLog && !this.questLog.available && !this.questLog.enabled)),
          tooltip: this.questLog && !this.questLog.available ? hk.hermesQuestUnavailable : hk.hermesPreviewsDesc,
          click: (cx) => this.updateQuestLog(cx, this.questLog ? (this.questLog.enabled ? "disable" : "enable") : "list"),
        }))
      .child(v_flex().w_full().pt(2).gap(5)
        .child(div().text_size(11).font_semibold().text_color(t.accent).child(hk.legendTitle))
        .child(legend("usagi", hk.firingBadge, "#ffd35a", hk.firingTitle, hk.firingDesc))
        .child(legend("chiikawa", hk.blockedBadge, "#ff6b7f", hk.blockedTitle, hk.blockedDesc))
        .child(legend("hachiware", hk.passBadge, "#7fe0b8", hk.passTitle, hk.passDesc)));
  }

  pageHookLog(t) {
    const hl = this.s().hookLog;
    const py = !settings()?.wsl && platform() === "windows" ? "python" : "python3";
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
    const blurPct = normalizeBgBlur(this.prefs.bgBlur);
    const steps = Math.round((BG_BLUR_RANGE.max - BG_BLUR_RANGE.min) / BG_BLUR_RANGE.step);
    const activeSeg = Math.round((blurPct - BG_BLUR_RANGE.min) / BG_BLUR_RANGE.step);
    const segs = [];
    for (let i = 1; i <= steps; i++) {
      const lit = i <= activeSeg;
      const isThumb = i === activeSeg && blurPct > 0;
      segs.push(
        div().id(`us-blur-seg-${i}`).flex_1().h(isThumb ? 12 : 8)
          .bg(lit ? t.accent : alpha(t.foreground, "22"))
          .when(isThumb, (el) => el.border(1).border_color("#fff9e0")),
      );
    }
    const blurCard = v_flex().id("us-sc-blur").w_full().px(10).py(9).gap(8)
      .border(blurPct > 0 ? 2 : 1).border_color(blurPct > 0 ? t.accent : alpha(t.border, "60"))
      .bg(blurPct > 0 ? alpha(t.accent, "14") : alpha(t.background, "55"))
      .child(h_flex().w_full().gap(10).items_center()
        .child(svg(ICON("monitor")).size(14).flex_none().text_color(blurPct > 0 ? t.accent : t.dim))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().text_size(13).font_medium().text_color(blurPct > 0 ? t.accent : t.foreground).child(scStr.blurTitle))
          .child(div().text_size(11.5).text_color(t.dim).child(scStr.blurDesc)))
        .child(div().flex_none().px(7).h(20).flex().items_center()
          .border(1).border_color(blurPct > 0 ? t.accent : alpha(t.border, "70"))
          .bg(blurPct > 0 ? alpha(t.accent, "24") : alpha(t.background, "70"))
          .text_size(11).font_semibold().text_color(blurPct > 0 ? t.accent : t.muted)
          .child(blurPct === 0 ? scStr.blurOffTag : `${blurPct}%`)))
      .child(v_flex().w_full().gap(4)
        .child(h_flex().id("us-blur-slider").w_full().h(20).items_center().gap(2).cursor_pointer()
          .on_size_change((size) => { this.blurTrackW = size.width; })
          .on_mouse_down("left", (e, cx) => {
            cx.stop_propagation();
            this.draggingBlur = true;
            this.slideBlur(e.local_position?.x, e.bounds?.width, cx);
          })
          .on_window_mouse_move((e, cx) => {
            if (!this.draggingBlur) return;
            if (e.pressed_button !== "left") { this.draggingBlur = false; return; }
            this.slideBlur(e.local_position?.x, e.bounds?.width, cx);
          })
          .on_window_mouse_up("left", () => { if (this.draggingBlur) this.draggingBlur = false; })
          .children(segs))
        .child(h_flex().w_full().justify_between().text_size(10).text_color(t.dim)
          .child(scStr.blurMinLabel)
          .child(scStr.blurMidLabel)
          .child(scStr.blurMaxLabel)));

    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, scStr.badge, scStr.title, scStr.desc))
      .child(this.toggleRow(t, "normalFont", scStr.normalFontTitle, scStr.normalFontDesc, false, { svg: ICON("quill"), color: t.accent }))
      .child(blurCard)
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

  activeCharWindows() {
    const picks = shared("usagi.party") ?? {};
    const tabNames = new Map();
    for (const s of spaces()) {
      for (const tb of s.tabs ?? []) tabNames.set(tb.id, tb.name || s.name || "");
    }
    const agentByAddr = new Map(agents().map((a) => [a.address, a.tab_name || a.space_name || a.address]));
    const liveTabs = new Set(tabNames.keys());
    const liveAgents = new Set(agentByAddr.keys());
    const active = new Map();
    for (const [k, rawId] of Object.entries(picks)) {
      const id = LEGACY_CHARACTERS[rawId] ?? rawId;
      let where = null;
      if (k.startsWith("tab:")) {
        const tid = k.slice(4);
        if (!liveTabs.has(tid)) continue;
        where = tabNames.get(tid) || tid;
      } else if (k.startsWith("agent:")) {
        const addr = k.slice(6);
        if (!liveAgents.has(addr)) continue;
        where = agentByAddr.get(addr) || addr;
      }
      if (where && !active.has(id)) active.set(id, where);
    }
    return active;
  }

  pageCast(t) {
    const cs = this.s().cast;
    const zh = this.prefs.lang === "zh-CN";
    const leadId = normalizeProtagonist(this.prefs.protagonist);
    const leadMeta = ROSTER_META.find((c) => c.id === leadId) ?? ROSTER_META[0];
    const activeMap = this.activeCharWindows();
    const byGroup = new Map(GROUPS.map((g) => [g.id, []]));
    ROSTER_META.forEach((c, idx) => {
      const list = byGroup.get(c.group);
      if (list) list.push({ ...c, slot: idx + 1 });
    });

    const leadBanner = h_flex().id("us-cast-lead").w_full().px(10).py(8).gap(10).items_center()
      .border(2).border_color(leadMeta.color).bg(alpha(leadMeta.color, "16"))
      .child(div().size(38).flex_none().border(2).border_color(leadMeta.color).bg(alpha(t.background, "d0"))
        .child(image(`mods/usagi-party/faces/${leadMeta.id}.png`).size(34)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().gap(6).items_center()
          .child(div().text_size(10).font_semibold().text_color(leadMeta.color).child(cs.leadLabel))
          .when(leadMeta.id === DEFAULT_PREFS.protagonist, (el) => el.child(div().px(5).h(15).flex().items_center()
            .border(1).border_color(alpha(leadMeta.color, "90")).text_size(9.5).text_color(leadMeta.color).child(cs.leadDefault))))
        .child(div().w_full().truncate().text_size(13.5).font_semibold().text_color(t.foreground)
          .child(zh ? `${leadMeta.zh} · ${leadMeta.name}` : leadMeta.name))
        .child(div().w_full().truncate().text_size(11).text_color(t.muted)
          .child(`${zh ? leadMeta.zhRole : leadMeta.role} · "${leadMeta.cry}" · ${cs.specialLabel}: ${specialLabel(leadMeta.special, zh)}`)))
      .when(leadMeta.id !== DEFAULT_PREFS.protagonist, (el) => el.child(
        div().id("us-cast-reset").flex_none().px(8).h(24).flex().items_center().cursor_pointer()
          .border(1).border_color(alpha(t.accent, "90")).bg(alpha(t.accent, "18"))
          .text_size(11).font_medium().text_color(t.accent)
          .hover((st) => st.bg(alpha(t.accent, "32")).border_color(t.accent))
          .on_click((_e, cx) => this.pickProtagonist(DEFAULT_PREFS.protagonist, cx))
          .child(cs.resetDefault),
      ));

    const charCard = (c) => {
      const isLead = c.id === leadId;
      const liveWhere = activeMap.get(c.id) ?? null;
      const title = zh ? `${c.zh} · ${c.name}` : c.name;
      const role = zh ? c.zhRole : c.role;
      const spName = specialLabel(c.special, zh);
      return h_flex().id(`us-cast-${c.id}`).flex_1().min_w(0).px(8).py(6).gap(8).items_center().cursor_pointer()
        .border(isLead ? 2 : 1).border_color(isLead ? t.accent : liveWhere ? alpha(c.color, "b0") : alpha(t.border, "55"))
        .bg(isLead ? alpha(t.accent, "1c") : liveWhere ? alpha(c.color, "12") : alpha(t.background, "55"))
        .hover((st) => st.bg(alpha(c.color, "24")).border_color(c.color))
        .on_click((_e, cx) => this.pickProtagonist(c.id, cx))
        .tooltip(`${title} (#${c.slot})\n${role} · "${c.cry}"\n${cs.specialLabel}: ${spName}${liveWhere ? `\n${cs.activeInSquad}: ${liveWhere}` : ""}\n${cs.clickToPick}`)
        .child(div().size(32).flex_none().border(2).border_color(c.color).bg(alpha(t.background, "c8"))
          .child(image(`mods/usagi-party/faces/${c.id}.png`).size(28)))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().w_full().min_w(0).gap(4).items_center()
            .child(div().flex_none().text_size(10).text_color(t.dim).child(`#${c.slot}`))
            .child(div().flex_1().min_w(0).truncate().text_size(12).font_semibold().text_color(c.color).child(title))
            .when(isLead, (el) => el.child(div().flex_none().px(4).h(15).flex().items_center()
              .border(1).border_color(t.accent).bg(t.accent).text_size(9.5).font_semibold().text_color(t.accent_foreground)
              .child(cs.leadBadge)))
            .when(!isLead && Boolean(liveWhere), (el) => el.child(div().flex_none().px(4).h(15).flex().items_center()
              .border(1).border_color(c.color).bg(alpha(c.color, "22")).text_size(9.5).font_semibold().text_color(c.color)
              .child(cs.activeInSquad))))
          .child(div().w_full().truncate().text_size(11).text_color(t.muted).child(`${role} · "${c.cry}"`))
          .child(h_flex().w_full().min_w(0).gap(4).items_center()
            .child(div().flex_none().px(4).h(14).flex().items_center().border(1).border_color(alpha(t.border, "70"))
              .text_size(9.5).text_color(t.dim).child(cs.specialLabel))
            .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(spName))));
    };

    const groupBlock = (g) => {
      const members = byGroup.get(g.id) ?? [];
      const rows = [];
      for (let i = 0; i < members.length; i += 2) rows.push(members.slice(i, i + 2));
      return v_flex().id(`us-grp-${g.id}`).w_full().gap(5).pt(2)
        .child(h_flex().w_full().gap(6).items_center()
          .child(div().size(8).flex_none().bg(g.color))
          .child(div().text_size(12.5).font_semibold().text_color(g.color).child(zh ? g.zh : g.en))
          .child(div().flex_none().px(5).h(16).flex().items_center().border(1).border_color(alpha(g.color, "80"))
            .text_size(10).text_color(g.color).child(cs.members(members.length))))
        .child(div().w_full().text_size(11).text_color(t.dim).child(zh ? g.descZh : g.descEn))
        .children(rows.map((pair, rIdx) => h_flex().id(`us-grp-${g.id}-r${rIdx}`).w_full().gap(6)
          .children(pair.map(charCard))
          .when(pair.length === 1, (el) => el.child(div().flex_1()))));
    };

    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, cs.badge, cs.title, cs.desc))
      .child(leadBanner)
      .child(div().w_full().px(9).py(6).border(1).border_color(alpha(t.border, "55")).bg(alpha(t.background, "55"))
        .text_size(11.5).text_color(t.dim).child(cs.tip))
      .children(GROUPS.map(groupBlock));
  }

  pageShortcuts(t) {
    const sh = this.s().shortcuts;
    const zh = this.prefs.lang === "zh-CN";
    const upd = shared("usagi.update");
    const updAvail = hasThemeUpdate(upd, THEME_VERSION);
    const notesObj = upd?.notes && typeof upd.notes === "object" ? upd.notes : null;
    const noteLine = notesObj ? (zh ? (notesObj.zh || notesObj.en || "") : (notesObj.en || notesObj.zh || "")) : "";
    const statusText = this.applyingUpdate
      ? sh.updApplying
      : this.checkingUpdate
        ? sh.updChecking
        : this.updApplyError
          ? sh.updApplyFail(this.updApplyError)
          : this.updError
            ? sh.updFail(this.updError)
            : updAvail
              ? sh.updAvailable(upd.latestVersion)
              : upd?.justUpdatedTo
                ? sh.updAppliedOk(upd.justUpdatedTo)
                : upd?.ok
                  ? sh.updUpToDate(THEME_VERSION)
                  : sh.updNeverChecked;
    const statusColor = (this.updError || this.updApplyError)
      ? t.blocked
      : (updAvail || upd?.justUpdatedTo)
        ? "#6ee7b7"
        : upd?.ok
          ? t.done
          : t.dim;

    const updateCard = v_flex().id("us-upd-card").w_full().p(10).gap(8)
      .border(updAvail ? 2 : 1)
      .border_color(updAvail ? "#6ee7b7" : alpha(t.accent, "75"))
      .bg(updAvail ? "#0e2b24d8" : alpha(t.background, "68"))
      .child(h_flex().w_full().gap(10).items_center()
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().gap(8).items_center()
            .child(div().text_size(13.5).font_semibold().text_color(updAvail ? "#b9fce1" : t.foreground).child(sh.updTitle))
            .child(div().flex_none().px(6).h(18).flex().items_center()
              .border(1).border_color(alpha(t.accent, "90")).bg(alpha(t.accent, "18"))
              .text_size(10.5).font_semibold().text_color(t.accent).child(sh.updCurrent(THEME_VERSION))))
          .child(div().w_full().text_size(11.5).text_color(statusColor).child(statusText)))
        .child(h_flex().flex_none().gap(6).items_center()
          .child(h_flex().id("us-upd-check").h(28).px(10).gap(5).items_center()
            .cursor_pointer()
            .when(this.checkingUpdate || this.applyingUpdate, (el) => el.opacity(0.6))
            .border(1).border_color(alpha(t.accent, "95")).bg(alpha(t.accent, "18"))
            .text_size(11.5).font_medium().text_color(t.accent)
            .hover((st) => st.bg(alpha(t.accent, "34")).border_color(t.accent))
            .on_click((_e, cx) => this.checkThemeUpdate(cx))
            .child(this.checkingUpdate ? sh.updCheckingBtn : sh.updCheckBtn))
          .when(updAvail || this.applyingUpdate, (el) => el.child(
            h_flex().id("us-upd-apply").h(28).px(11).gap(5).items_center()
              .cursor_pointer()
              .when(this.applyingUpdate, (b) => b.opacity(0.7))
              .border(2).border_color("#6ee7b7").bg("#164a3be8")
              .text_size(11.5).font_semibold().text_color("#ecfff8")
              .hover((st) => st.bg("#1e634ff0"))
              .on_click((_e, cx) => this.applyThemeUpdate(cx))
              .child(this.applyingUpdate ? sh.updApplyingBtn : sh.updApplyBtn(upd?.latestVersion || THEME_VERSION)),
          ))))
      .when(Boolean(noteLine), (el) => el.child(
        div().w_full().px(8).py(6).border(1).border_color(alpha(t.border, "50")).bg(alpha(t.background, "60"))
          .text_size(11).text_color(t.muted).child(noteLine),
      ));

    return v_flex().w_full().gap(8)
      .child(this.pageHead(t, sh.badge, sh.title, sh.desc))
      .child(updateCard)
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
    if (this.page === "cast") return this.pageCast(t);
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

    const headLead = normalizeProtagonist(this.prefs.protagonist);
    const updHead = shared("usagi.update");
    const updHeadAvail = hasThemeUpdate(updHead, THEME_VERSION);
    const head = h_flex().flex_none().h(40).pb(6).gap(8).items_center().border_b(1).border_color(alpha(t.border, "55"))
      .child(div().size(32).flex_none().border(2).border_color(t.accent).child(image(`mods/usagi-party/faces/${headLead}.png`).size(28)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(7).items_center()
          .child(div().font_family(NORMAL_FONT()).text_size(14).font_semibold().text_color(t.accent).child(zh ? "乌萨奇主题设置" : "USAGI SETTINGS"))
          .child(div().id("us-ver-pill").flex_none().px(6).h(17).flex().items_center().cursor_pointer()
            .border(1).border_color(alpha(t.accent, "85")).bg(alpha(t.accent, "16"))
            .text_size(10.5).font_semibold().text_color(t.accent)
            .hover((st) => st.bg(alpha(t.accent, "30")))
            .on_click((_e, cx) => { this.page = "shortcuts"; cx.notify(); })
            .child(`v${THEME_VERSION}`))
          .when(updHeadAvail, (el) => el.child(
            div().id("us-ver-new").flex_none().px(6).h(17).flex().items_center().cursor_pointer()
              .border(1).border_color("#6ee7b7").bg("#144235ee")
              .text_size(10.5).font_semibold().text_color("#b9fce1")
              .hover((st) => st.bg("#1d5a49f5"))
              .on_click((_e, cx) => { this.page = "shortcuts"; cx.notify(); })
              .child(s.shortcuts.updNewBadge(updHead.latestVersion)),
          )))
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
