// Usagi Chrome: top of the sidebar (Usagi's pixel portrait, "HERDR", day counter + 13-scene hourly rotator)
// and bottom command menu (Settings, Add machine). Carries Galmuri fonts, pixel UI icons, and 21 pixel CLI vendor logos.
import * as fs from "fs/promises";
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, props, window, settings, shared, setShared, updates, layout, appHome, home, exec, readTextFile, writeTextFile, checking, nextCommand, openOverlay } from "herdr";
import { THEME_VERSION, SCENES, LEGACY_SCENES, DEFAULT_PROTAGONIST, protagonistOf } from "./scenes.js";
import { SCENE_RE, TIMEOUT, raceTimeout, isApplyLocked, retiredSceneIds, joinAppPath, isTimeoutFailure, blurExecCandidates, updaterExecCandidates, normalizeBlur, scenePath, paintLayout } from "./bg.js";

const BG_CACHE_REV = "2";

const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;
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
const HAS_CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
const uiFont = (pixel, text = "", normalFont = undefined) => {
  const useNorm = normalFont !== undefined ? normalFont : Boolean(shared("usagi.prefs")?.normalFont);
  return useNorm || HAS_CJK.test(String(text)) ? NORMAL_FONT() : pixel;
};

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
const FOLDED = 64;
const FOLDED_MAC = 108;
const RAIL_HIDES = ["sessions", "herdr-sessions", "claude-sessions", "codex-sessions"];

function setCollapsedState(folding) {
  setShared("sidebar.collapsed", folding);
  try { localStorage.setItem("usagi.sidebar.collapsed", folding ? "1" : "0"); } catch {}
}
function wasCollapsedByToggle() {
  if (shared("sidebar.collapsed") === true) return true;
  try { return localStorage.getItem("usagi.sidebar.collapsed") === "1"; } catch { return false; }
}

function showSessionsAllowed() {
  const check = (p) => Boolean(p?.quotaPanel !== false || p?.historyMenu === true || p?.hooksTab !== false);
  const prefs = shared("usagi.prefs");
  if (prefs !== undefined) return check(prefs);
  try {
    const raw = localStorage.getItem("usagi.prefs");
    if (raw) return check(JSON.parse(raw));
  } catch {}
  return true;
}

function toggleSidebar() {
  const folding = !narrow();
  const width = find(layout(), "sidebar")?.size?.px;
  if (folding && typeof width === "number" && width >= 160) setShared("usagi.sidebar.width", width);
  setCollapsedState(folding);
  for (const id of RAIL_HIDES) {
    if (!find(layout(), id)) continue;
    if (!folding && id === "sessions" && !showSessionsAllowed()) continue;
    run(folding ? "layout.hide" : "layout.show", { id });
  }
  const restore = Math.max(168, Math.min(480, Number(shared("usagi.sidebar.width")) || 292));
  run("layout.resize", { id: "sidebar", px: folding ? (platform() === "macos" ? FOLDED_MAC : FOLDED) : restore });
}

const SCENE_EVERY = 3600000;
function readUsagiPrefsObj() {
  const prefs = shared("usagi.prefs");
  if (prefs !== undefined) return prefs;
  try {
    const raw = localStorage.getItem("usagi.prefs");
    if (raw) return JSON.parse(raw);
  } catch {}
  return null;
}
function readUsagiPref(key, prefsObj = undefined) {
  const prefs = prefsObj !== undefined ? prefsObj : readUsagiPrefsObj();
  return prefs?.[key];
}
function pinnedScene(prefsObj = undefined) {
  const rawScene = readUsagiPref("scene", prefsObj) ?? null;
  return rawScene ? (LEGACY_SCENES[rawScene] ?? rawScene) : null;
}

function currentProtagonist(prefsObj = undefined) {
  const rawId = readUsagiPref("protagonist", prefsObj) ?? null;
  return protagonistOf(rawId ?? DEFAULT_PROTAGONIST);
}

function bgBlurMode(prefsObj = undefined) {
  return normalizeBlur(readUsagiPref("bgBlur", prefsObj));
}

function normalFontEnabled(prefsObj = undefined) {
  return readUsagiPref("normalFont", prefsObj) === true;
}

const sceneIndex = (prefsObj = undefined) => {
  const offset = Number(shared("usagi.scene.offset")) || 0;
  const picked = pinnedScene(prefsObj);
  const base = picked ? SCENES.findIndex((s) => s.id === picked) : -1;
  const n = (base >= 0 ? base : Math.floor(Date.now() / SCENE_EVERY)) + offset;
  return ((n % SCENES.length) + SCENES.length) % SCENES.length;
};
const desiredSceneKey = (prefsObj = undefined) => {
  const p = prefsObj !== undefined ? prefsObj : readUsagiPrefsObj();
  return `${SCENES[sceneIndex(p)]?.id ?? "starry-meadow"}:${bgBlurMode(p)}:${normalFontEnabled(p) ? 1 : 0}`;
};

const DAY = 86400000;
const UPDATE_CHECK_INTERVAL = 6 * 3600 * 1000; // 6 hours
const semverParts = (raw) => {
  const nums = (String(raw ?? "").trim().replace(/^[vV]/, "").match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n) || 0);
  while (nums.length < 3) nums.push(0);
  return nums;
};
const hasNewerThemeVersion = (upd) => {
  if (!upd?.latestVersion) return false;
  const a = semverParts(upd.latestVersion);
  const b = semverParts(THEME_VERSION);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
};
const dayOf = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const ymd = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default class UsagiChrome extends View {
  init(_props, cx) {
    let start = null;
    try { start = Number(localStorage.getItem("usagi.start")) || null; } catch {}
    if (!start) {
      start = dayOf(Date.now());
      try { localStorage.setItem("usagi.start", String(start)); } catch {}
    }
    this.start = start;
    this.width = null;
    this.alive = true;
    if (checking()) return;
    cx.timer.every(600000, (cx) => { if (this.alive) cx.notify(); });
    if (_props?.footer || props()?.footer) return;
    this.applied = null;
    this.applying = false;
    this.applyingUntil = 0;
    this.applyGen = 0;
    this.readyAt = Date.now() + 150;
    this.bgCachePurged = false;
    this.bgCacheMigrated = false;
    this.checkingThemeUpdate = false;
    // Wait 150ms past layout-switch mount burst so host readTextFile() never collides with view teardown/setup.
    cx.timer.after(150, (c2) => {
      if (this.alive && !isApplyLocked(this.applying, this.applyingUntil)) {
        c2.spawn(async (c3) => this.applyScene(c3));
      }
    });
    cx.timer.every(60000, (cx) => {
      if (this.alive && window()?.visible !== false && !isApplyLocked(this.applying, this.applyingUntil) && desiredSceneKey() !== this.applied) {
        cx.spawn(async (cx) => this.applyScene(cx));
      }
    });
    // Quiet 25s-delayed / 6h-interval theme version check (0 cold-start / CLI typing overhead)
    cx.timer.after(25000, (c2) => this.maybeCheckThemeUpdate(c2));
    cx.timer.every(3600000, (c2) => this.maybeCheckThemeUpdate(c2));
    cx.spawn(async (cx) => {
      for (;;) {
        const cmd = await nextCommand();
        if (!this.alive) break;
        if (String(cmd).endsWith("next-scene")) this.nextScene(cx);
      }
    });
  }

  close() {
    this.alive = false;
  }

  maybeCheckThemeUpdate(cx) {
    if (checking() || this.checkingThemeUpdate || window()?.visible === false) return;
    let lastAt = Number(shared("usagi.update")?.checkedAt) || 0;
    try {
      const ls = Number(localStorage.getItem("usagi.update.checkedAt")) || 0;
      if (ls > lastAt) lastAt = ls;
    } catch {}
    if (Date.now() - lastAt < UPDATE_CHECK_INTERVAL) return;
    this.checkingThemeUpdate = true;
    cx.spawn(async (asyncCx) => {
      try {
        const script = joinAppPath(appHome(), "mods/usagi-settings/updater.py");
        if (!(await fs.exists(script))) return;
        const candidates = updaterExecCandidates(appHome(), "--check", THEME_VERSION, 12000, Boolean(settings()?.wsl), platform());
        let out = null;
        for (const c of candidates) {
          const t0 = Date.now();
          let err = null;
          try {
            const res = await exec(c.cmd, c.args, c.opts);
            const raw = (res?.stdout || "").trim();
            if (res?.code === 0 && raw) {
              try {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === "object") { out = parsed; break; }
              } catch {}
            }
          } catch (e) {
            err = e;
          }
          if (isTimeoutFailure(err, Date.now() - t0, c.opts?.timeout ?? 12000)) break;
        }
        if (out?.ok) {
          setShared("usagi.update", out);
          try { localStorage.setItem("usagi.update.checkedAt", String(Date.now())); } catch {}
          if (this.alive) asyncCx.notify();
        }
      } catch {}
      finally {
        this.checkingThemeUpdate = false;
      }
    });
  }

  async readLayoutText(file, cx) {
    const sleep = (ms) => cx.sleep(ms);
    try {
      const res = await raceTimeout(readTextFile(file), 1500, sleep);
      if (res !== TIMEOUT && typeof res === "string") return res;
    } catch {}
    try {
      const res = await raceTimeout(fs.readFile(file, "utf8"), 1500, sleep);
      if (res !== TIMEOUT && typeof res === "string") return res;
    } catch {}
    return null;
  }

  needsBgCacheMigration() {
    try { return localStorage.getItem("usagi.bgCacheRev") !== BG_CACHE_REV; } catch { return false; }
  }

  async purgeStaleBlurOnce(cx) {
    if (this.bgCachePurged) return;
    this.bgCachePurged = true;
    if (!this.needsBgCacheMigration()) {
      this.bgCacheMigrated = true;
      return;
    }
    const sleep = (ms) => cx.sleep(ms);
    const blurDir = joinAppPath(appHome(), "backgrounds/.usagi-blur");
    try {
      const entries = await raceTimeout(fs.readdir(blurDir), 1500, sleep);
      if (Array.isArray(entries)) {
        for (const name of entries) {
          if (typeof name === "string" && name.endsWith(".png")) {
            await raceTimeout(fs.unlink(joinAppPath(blurDir, name)), 1000, sleep).catch(() => {});
          }
        }
      }
    } catch {}
  }

  async pruneRetiredBgsOnce(cx) {
    if (this.bgCacheMigrated) return;
    this.bgCacheMigrated = true;
    if (!this.needsBgCacheMigration()) return;
    const sleep = (ms) => cx.sleep(ms);
    for (const oldId of retiredSceneIds(LEGACY_SCENES, SCENES)) {
      const p = joinAppPath(appHome(), `backgrounds/usagi-pixel-${oldId}.png`);
      try {
        const exists = await raceTimeout(fs.exists(p), 1000, sleep);
        if (exists === true) await raceTimeout(fs.unlink(p), 1000, sleep).catch(() => {});
      } catch {}
    }
    try { localStorage.setItem("usagi.bgCacheRev", BG_CACHE_REV); } catch {}
  }

  async ensureBlurredFile(sc, blurPct, cx) {
    if (blurPct <= 0) return 0;
    const sleep = (ms) => cx.sleep(ms);
    const dst = joinAppPath(appHome(), scenePath(sc, blurPct));
    try {
      if ((await raceTimeout(fs.exists(dst), 1500, sleep)) === true) return blurPct;
    } catch {}
    const candidates = blurExecCandidates(appHome(), sc, blurPct, Boolean(settings()?.wsl), platform());
    for (const c of candidates) {
      const t0 = Date.now();
      let err = null;
      try {
        const res = await raceTimeout(exec(c.cmd, c.args, c.opts), 16500, sleep);
        if (res === TIMEOUT) break;
        if (res?.code === 0 && (await raceTimeout(fs.exists(dst), 1500, sleep)) === true) return blurPct;
      } catch (e) {
        err = e;
      }
      if (isTimeoutFailure(err, Date.now() - t0, c.opts?.timeout ?? 15000)) break;
    }
    return 0;
  }

  async applyScene(cx) {
    if (!this.alive || isApplyLocked(this.applying, this.applyingUntil)) return;
    const gen = ++this.applyGen;
    const sleep = (ms) => cx.sleep(ms);
    this.applying = true;
    this.applyingUntil = Date.now() + 6000;
    try {
      for (let iter = 0; iter < 8; iter++) {
        if (!this.alive || this.applyGen !== gen) break;
        const sc = SCENES[sceneIndex()];
        const blur = bgBlurMode();
        const normalFont = normalFontEnabled();
        const key = `${sc.id}:${blur}:${normalFont ? 1 : 0}`;
        if (this.applied === key) break;
        const name = shared("layout");
        if (!name) break;
        this.applyingUntil = Date.now() + (blur > 0 ? 20000 : 6000);
        if (!this.bgCachePurged) await this.purgeStaleBlurOnce(cx);
        const effectiveBlur = await this.ensureBlurredFile(sc, blur, cx);
        if (!this.alive || this.applyGen !== gen) break;
        // If user dragged the slider or toggled font while blur.py was running, jump straight to the latest target.
        if (desiredSceneKey() !== key) continue;
        const file = joinAppPath(appHome(), `layouts/${name}.json`);
        const text = await this.readLayoutText(file, cx);
        if (!this.alive || this.applyGen !== gen) break;
        if (text && SCENE_RE.test(text)) {
          const next = paintLayout(text, sc, SCENES, effectiveBlur, normalFont, platform());
          if (next !== text) {
            const wr = await raceTimeout(writeTextFile(file, next, text), 2500, sleep);
            if (wr === TIMEOUT) break;
          }
          this.applied = key;
          if (shared("usagi.scene") !== sc.id) setShared("usagi.scene", sc.id);
          if (!this.bgCacheMigrated) await this.pruneRetiredBgsOnce(cx);
          cx.notify();
        } else {
          break;
        }
      }
    } catch {}
    finally {
      if (this.applyGen === gen) {
        this.applying = false;
        this.applyingUntil = 0;
      }
    }
  }

  nextScene(cx) {
    this.readyAt = 0;
    setShared("usagi.scene.offset", (Number(shared("usagi.scene.offset")) || 0) + 1);
    cx.spawn(async (cx) => this.applyScene(cx));
  }

  button(id, icon, action, tip, accented = false) {
    const t = theme();
    return div().id(id).size(28).flex_none().flex().items_center().justify_center()
      .text_color(accented ? t.accent : t.dim)
      .when(accented, (el) => el.border(1).border_color(alpha(t.accent, "66")).bg(alpha(t.accent, "16")))
      .hover((s) => s.bg(t.hover).text_color(t.accent))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(svg(ICON(icon)).size(16));
  }

  render(cx) {
    const t = theme();
    const root = layout();
    const sidePx = find(root, "sidebar")?.size?.px;
    const collapsed = (sidePx ?? Infinity) < 160;
    const win = window();
    const macos = platform() === "macos";
    const prefs = readUsagiPrefsObj();
    const nf = Boolean(prefs?.normalFont);
    if (!checking() && !props()?.footer && Date.now() >= (this.readyAt ?? 0) && !isApplyLocked(this.applying, this.applyingUntil) && desiredSceneKey(prefs) !== this.applied) {
      cx.spawn(async (cx) => this.applyScene(cx));
    }
    if (!checking() && !collapsed && wasCollapsedByToggle() && !props()?.footer) {
      setCollapsedState(false);
      for (const id of RAIL_HIDES) {
        if (!find(root, id)) continue;
        if (id === "sessions" && !showSessionsAllowed()) continue;
        run("layout.show", { id });
      }
    }
    if (!checking() && collapsed && macos && !props()?.footer && sidePx === 92) {
      run("layout.resize", { id: "sidebar", px: FOLDED_MAC });
    }
    if (props()?.footer) {
      const fxOn = prefs?.hookEffects !== false;
      const zh = prefs?.lang === "zh-CN";
      const upd = shared("usagi.update");
      const updReady = hasNewerThemeVersion(upd);
      const openUsagiSettings = () => {
        const zoom = Number(settings()?.zoom) || 1;
        const vp = globalThis.window?.viewport_size?.();
        const vw = Number.isFinite(vp?.width) && vp.width > 0 ? vp.width / zoom : 1440;
        const vh = Number.isFinite(vp?.height) && vp.height > 0 ? vp.height / zoom : 900;
        const width = Math.max(760, Math.min(960, Math.round(vw - 48)));
        const height = Math.max(540, Math.min(680, Math.round(vh - 64)));
        openOverlay({ mod: "usagi-settings", kind: "dialog", width, height, frame: "none", props: updReady ? { page: "shortcuts" } : {} });
      };
      const iconBtn = (id, icon, tip, action, dotColor = null, dotBig = false) => div().id(id)
        .relative().flex_1().min_w(0).h(20).flex().items_center().justify_center().cursor_pointer()
        .border(1).border_color(dotBig ? "#6ee7b7" : alpha(t.border, "48")).bg(alpha(t.background, "55"))
        .text_color(dotBig ? "#b9fce1" : t.muted).hover((s) => s.bg(t.hover).border_color(t.accent).text_color(t.accent))
        .tooltip(tip)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(action)
        .child(svg(ICON(icon)).size(collapsed ? 11 : 12).flex_none())
        .when(Boolean(dotColor), (el) => el.child(div().absolute().top(2).right(3).size(dotBig ? 5 : 4).bg(dotColor)));
      const usagiTip = zh
        ? `乌萨奇主题设置 v${THEME_VERSION} (Ctrl+Shift+U)${updReady ? `\n★ 发现新版本 v${upd.latestVersion}（点击一键更新）` : ""}`
        : `Usagi Settings v${THEME_VERSION} (Ctrl+Shift+U)${updReady ? `\n★ Update v${upd.latestVersion} available (click to update)` : ""}`;
      return h_flex().id("usagi-footer").size_full().px(collapsed ? 2 : 4).py(2).gap(collapsed ? 2 : 4)
        .items_center().justify_center().overflow_hidden()
        .child(iconBtn("settings", "settings", zh ? "Herdr 全局设置" : "Settings", () => run("app.settings"), updates().app.ready ? t.accent : null))
        .child(iconBtn("usagi-settings", "bolt", usagiTip, openUsagiSettings, updReady ? "#6ee7b7" : (fxOn ? "#ffd35a" : null), updReady))
        .child(iconBtn("machine", "plus", zh ? "添加远程机器" : "Add machine", () => run("mod.open", { name: "machine-add" })));
    }
    const day = Math.floor((dayOf(Date.now()) - this.start) / DAY) + 1;
    const hour = new Date().getHours();
    const night = hour < 6 || hour >= 18;
    const sc = SCENES[sceneIndex(prefs)];
    const w = this.width ?? ((sidePx ?? 292) - 4);
    const showLights = macos && !win?.fullscreen;
    if (collapsed) {
      const zhCol = prefs?.lang === "zh-CN";
      const macPl = Math.max(4, Math.min(68, Math.floor(w - 34)));
      return h_flex().id("usagi-brand").size_full().items_center().text_size(12).overflow_hidden()
        .on_size_change((size, cx) => { if (Math.abs((this.width ?? -9) - size.width) > 0.5) { this.width = size.width; cx.notify(); } })
        .when(showLights, (el) => el.pl(macPl).pr(6).justify_end())
        .when(!showLights, (el) => el.px(4).justify_center())
        .child(this.button("sidebar-toggle", "sidebar", toggleSidebar, zhCol ? "展开侧边栏" : "Unfold sidebar", true));
    }
    const tlX = root?.traffic_lights?.[0] ?? 20;
    const leftPad = showLights ? Math.max(8, Math.ceil((tlX + 56) / (Number(settings()?.zoom) || 1) - 10)) : 6;
    const avail = w - leftPad - 4;
    const showSearch = avail >= 172;
    const showFace = avail >= 126;
    const showTitle = avail >= 72;
    const lead = currentProtagonist(prefs);
    const zh = prefs?.lang === "zh-CN";
    const blur = bgBlurMode(prefs);
    const isPinned = Boolean(pinnedScene(prefs));
    const blurTagZh = blur > 0 ? ` · 模糊 ${blur}%` : "";
    const blurTagEn = blur > 0 ? ` · Blur ${blur}%` : "";
    const dayLine = zh ? `${lead.zh || lead.name} · 第 ${day} 天` : `${lead.name} · Day ${day}`;
    return h_flex().id("usagi-brand").size_full().pl(leftPad).pr(4).gap(4).items_center().text_size(12).overflow_hidden()
      .on_size_change((size, cx) => { if (Math.abs((this.width ?? -9) - size.width) > 0.5) { this.width = size.width; cx.notify(); } })
      .child(h_flex().flex_1().min_w(0).gap(6).items_center().overflow_hidden()
        .when(showFace, (el) => el.child(div().size(36).flex_none().border(2).border_color(t.accent).child(image(`mods/usagi-party/faces/${lead.id}.png`).size(32))))
        .when(showTitle, (el) => el.child(v_flex().flex_1().min_w(0).gap(2).overflow_hidden()
          .child(div().min_w(0).truncate().font_family(uiFont("Galmuri14", "HERDR", nf)).text_size(15).line_height(1.15).text_color(t.foreground).child("HERDR"))
          .child(h_flex().id("usagi-days").min_w(0).gap(4).items_center().cursor_pointer().hover((s) => s.opacity(0.8))
            .tooltip(zh
              ? `${lead.cry} 主角: ${lead.zh} · 旅程始于 ${ymd(this.start)}\n当前场景: ${sc.zh || sc.name} (${isPinned ? "已在乌萨奇设置固定" : "每小时自动轮换"}${blurTagZh})\n点击切换下一套场景`
              : `${lead.cry} Lead: ${lead.name} · Journey began ${ymd(this.start)}\nScene: ${sc.name} (${isPinned ? "pinned in Usagi Settings" : "changes every hour"}${blurTagEn})\nClick: next scene`)
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => this.nextScene(cx))
            .child(svg(ICON(night ? "moon" : "sun")).size(10).flex_none().text_color(night ? "#c8d4ff" : t.accent))
            .child(div().min_w(0).truncate().font_family(uiFont("Galmuri9", dayLine, nf)).text_size(10).line_height(1.15).text_color(t.accent).child(dayLine))))))
      .when(showSearch, (el) => el.child(this.button("search", "search", () => run("mod.open", { name: "picker" }), zh ? "搜索" : "Search")))
      .child(this.button("sidebar-toggle", "sidebar", toggleSidebar, zh ? "收起侧边栏 (Ctrl+Shift+B 隐藏)" : "Fold sidebar (Ctrl+Shift+B hides it)"));
  }
}
