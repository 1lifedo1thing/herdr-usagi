// Usagi Chrome: top of the sidebar (Usagi's pixel portrait, "HERDR", day counter + 13-scene hourly rotator)
// and bottom command menu (Settings, Add machine). Carries Galmuri fonts, pixel UI icons, and 21 pixel CLI vendor logos.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, props, window, shared, setShared, updates, layout, appHome, readTextFile, writeTextFile, checking, nextCommand, openOverlay } from "herdr";
import { SCENES, LEGACY_SCENES, DEFAULT_PROTAGONIST, protagonistOf } from "./scenes.js";

const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;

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
  const prefs = shared("usagi.prefs");
  if (prefs !== undefined) return prefs?.historyMenu !== false;
  try {
    const raw = localStorage.getItem("usagi.prefs");
    if (raw) return JSON.parse(raw)?.historyMenu !== false;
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
  run("layout.resize", { id: "sidebar", px: folding ? (window()?.platform === "macos" ? FOLDED_MAC : FOLDED) : restore });
}

const SCENE_EVERY = 3600000;
const SCENE_RE = /"image":\s*"backgrounds\/usagi-pixel-[a-z-]+\.png"/;
function pinnedScene() {
  const prefs = shared("usagi.prefs");
  let rawScene = null;
  if (prefs !== undefined) rawScene = prefs?.scene ?? null;
  else {
    try {
      const raw = localStorage.getItem("usagi.prefs");
      if (raw) rawScene = JSON.parse(raw)?.scene ?? null;
    } catch {}
  }
  return rawScene ? (LEGACY_SCENES[rawScene] ?? rawScene) : null;
}

function currentProtagonist() {
  const prefs = shared("usagi.prefs");
  let rawId = null;
  if (prefs !== undefined) rawId = prefs?.protagonist ?? null;
  else {
    try {
      const raw = localStorage.getItem("usagi.prefs");
      if (raw) rawId = JSON.parse(raw)?.protagonist ?? null;
    } catch {}
  }
  return protagonistOf(rawId ?? DEFAULT_PROTAGONIST);
}

const sceneIndex = () => {
  const offset = Number(shared("usagi.scene.offset")) || 0;
  const picked = pinnedScene();
  const base = picked ? SCENES.findIndex((s) => s.id === picked) : -1;
  const n = (base >= 0 ? base : Math.floor(Date.now() / SCENE_EVERY)) + offset;
  return ((n % SCENES.length) + SCENES.length) % SCENES.length;
};
const scenePath = (sc) => `backgrounds/usagi-pixel-${sc.id}.png`;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const oneLine = (o) => `{ ${Object.entries(o).map(([k, v]) => `"${k}": "${v}"`).join(", ")} }`;

function paint(text, sc) {
  const count = (s) => Object.values(s.layout).filter((c) => text.toLowerCase().includes(`"${c.toLowerCase()}"`)).length;
  const from = SCENES.reduce((best, s) => (count(s) > count(best) ? s : best), SCENES[0]);
  let out = text;
  if (count(from) >= 4) {
    if (from !== sc) {
      const map = new Map(Object.entries(from.layout).map(([role, c]) => [c.toLowerCase(), sc.layout[role]]));
      const re = new RegExp(`"(${[...map.keys()].sort((a, b) => b.length - a.length).map(esc).join("|")})"`, "gi");
      out = out.replace(re, (m, c) => `"${map.get(c.toLowerCase()) ?? c}"`);
    }
  } else {
    out = out
      .replace(/"gradient":\s*\[\s*"#[0-9a-f]{6}f2",\s*"#[0-9a-f]{6}f2"\s*\]/gi, `"gradient": ["${sc.layout.headTop}", "${sc.layout.headBottom}"]`)
      .replace(/"gradient":\s*\[\s*"#[0-9a-f]{6}f0",\s*"#[0-9a-f]{6}f0"\s*\]/gi, `"gradient": ["${sc.layout.bodyTop}", "${sc.layout.bodyBottom}"]`)
      .replace(/"background":\s*"#[0-9a-f]{6}f0"/gi, `"background": "${sc.layout.bodyBottom}"`)
      .replace(/("border":\s*\{\s*"width":\s*2,\s*"color":\s*)"#[0-9a-f]{6}a8"/gi, `$1"${sc.layout.paneBorder}"`)
      .replace(/("border":\s*\{\s*"width":\s*2,\s*"color":\s*)"#[0-9a-f]{6}"/gi, `$1"${sc.layout.frame}"`)
      .replace(/("focus":\s*\{\s*"width":\s*2,\s*"color":\s*)"#[0-9a-f]{6}"/gi, `$1"${sc.layout.focus}"`);
  }
  const colors = `"colors": ${oneLine(sc.colors)}`;
  if (/"colors":\s*\{[^{}]*\}/.test(out)) out = out.replace(/"colors":\s*\{[^{}]*\}/, colors);
  else out = out.replace(/^([ \t]*)"theme":\s*"[^"]*",[ \t]*$/m, (line, indent) => `${line}\n${indent}${colors},`);
  return out.replace(SCENE_RE, `"image": "${scenePath(sc)}"`);
}

const DAY = 86400000;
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
    cx.timer.every(600000, (cx) => cx.notify());
    if (checking()) return;
    if (_props?.footer || props()?.footer) return;
    this.applied = null;
    this.applying = false;
    cx.spawn(async (cx) => this.applyScene(cx));
    cx.timer.every(60000, (cx) => cx.spawn(async (cx) => this.applyScene(cx)));
    cx.timer.every(500, (cx) => {
      if (SCENES[sceneIndex()]?.id !== this.applied) cx.spawn(async (cx) => this.applyScene(cx));
    });
    cx.spawn(async (cx) => {
      for (;;) if (String(await nextCommand()).endsWith("next-scene")) this.nextScene(cx);
    });
  }

  async applyScene(cx) {
    const sc = SCENES[sceneIndex()];
    if (this.applying || this.applied === sc.id) return;
    const name = shared("layout");
    if (!name) return;
    this.applying = true;
    try {
      const file = `${appHome()}/layouts/${name}.json`;
      const text = await readTextFile(file);
      if (text && SCENE_RE.test(text)) {
        const next = paint(text, sc);
        if (next !== text) await writeTextFile(file, next, text);
        this.applied = sc.id;
        if (shared("usagi.scene") !== sc.id) setShared("usagi.scene", sc.id);
        cx.notify();
      }
    } catch {}
    this.applying = false;
  }

  nextScene(cx) {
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

  render() {
    const t = theme();
    const collapsed = narrow();
    const macos = window()?.platform === "macos";
    if (!checking() && !collapsed && wasCollapsedByToggle() && !props()?.footer) {
      setCollapsedState(false);
      for (const id of RAIL_HIDES) {
        if (!find(layout(), id)) continue;
        if (id === "sessions" && !showSessionsAllowed()) continue;
        run("layout.show", { id });
      }
    }
    if (!checking() && collapsed && macos && !props()?.footer && find(layout(), "sidebar")?.size?.px === 92) {
      run("layout.resize", { id: "sidebar", px: FOLDED_MAC });
    }
    if (props()?.footer) {
      const fxOn = shared("usagi.prefs")?.hookEffects !== false;
      const zh = shared("usagi.prefs")?.lang === "zh-CN";
      const row = (id, icon, label, action) => h_flex().id(id).h(24).px(collapsed ? 0 : 6).gap(collapsed ? 0 : 8).items_center()
        .when(collapsed, (el) => el.justify_center().tooltip(label))
        .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.accent)).cursor_pointer()
        .on_click(action)
        .child(svg(ICON(icon)).size(14).flex_none())
        .when(!collapsed, (el) => el.child(div().flex_1().min_w(0).truncate().child(label)));
      return v_flex().size_full().px(collapsed ? 4 : 6).py(4).gap(2).text_size(12).justify_center().overflow_hidden()
        .child(row("settings", "settings", "Settings", () => run("app.settings"))
          .when(Boolean(updates().app.ready), (el) => el.child(div().size(6).flex_none().bg(t.accent))))
        .child(row("usagi-settings", "bolt", zh ? "乌萨奇设置" : "Usagi Settings", () => openOverlay({ mod: "usagi-settings", kind: "dialog", width: 740, height: 540, frame: "none", props: {} }))
          .when(fxOn && !collapsed, (el) => el.child(div().size(5).flex_none().bg("#ffd35a"))))
        .child(row("machine", "plus", "Add machine", () => run("mod.open", { name: "machine-add" })));
    }
    const day = Math.floor((dayOf(Date.now()) - this.start) / DAY) + 1;
    const hour = new Date().getHours();
    const night = hour < 6 || hour >= 18;
    const sc = SCENES[sceneIndex()];
    const w = this.width ?? ((find(layout(), "sidebar")?.size?.px ?? 292) - 4);
    if (collapsed) {
      const macPl = Math.max(4, Math.min(68, Math.floor(w - 34)));
      return h_flex().id("usagi-brand").size_full().items_center().text_size(12).overflow_hidden()
        .on_size_change((size, cx) => { if (Math.abs((this.width ?? -9) - size.width) > 0.5) { this.width = size.width; cx.notify(); } })
        .when(macos, (el) => el.pl(macPl).pr(6).justify_end())
        .when(!macos, (el) => el.px(4).justify_center())
        .child(this.button("sidebar-toggle", "sidebar", toggleSidebar, "Unfold sidebar", true));
    }
    const leftPad = macos ? 74 : 8;
    const avail = w - leftPad - 4;
    const showSearch = avail >= 172;
    const showFace = avail >= 126;
    const showTitle = avail >= 72;
    const lead = currentProtagonist();
    const zh = shared("usagi.prefs")?.lang === "zh-CN";
    return h_flex().id("usagi-brand").size_full().pl(leftPad).pr(4).gap(4).items_center().text_size(12).overflow_hidden()
      .on_size_change((size, cx) => { if (Math.abs((this.width ?? -9) - size.width) > 0.5) { this.width = size.width; cx.notify(); } })
      .child(h_flex().flex_1().min_w(0).gap(6).items_center().overflow_hidden()
        .when(showFace, (el) => el.child(div().size(36).flex_none().border(2).border_color(t.accent).child(image(`mods/usagi-party/faces/${lead.id}.png`).size(32))))
        .when(showTitle, (el) => el.child(v_flex().flex_1().min_w(0).gap(2).overflow_hidden()
          .child(div().min_w(0).truncate().font_family("Galmuri14").text_size(15).text_color(t.foreground).child("HERDR"))
          .child(h_flex().id("usagi-days").min_w(0).gap(4).items_center().cursor_pointer().hover((s) => s.opacity(0.8))
            .tooltip(zh
              ? `${lead.cry} 主角: ${lead.zh} · 旅程始于 ${ymd(this.start)}\n当前场景: ${sc.zh || sc.name} (${pinnedScene() ? "已在乌萨奇设置固定" : "每小时自动轮换"})\n点击切换下一套场景`
              : `${lead.cry} Lead: ${lead.name} · Journey began ${ymd(this.start)}\nScene: ${sc.name} (${pinnedScene() ? "pinned in Usagi Settings" : "changes every hour"})\nClick: next scene`)
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => this.nextScene(cx))
            .child(svg(ICON(night ? "moon" : "sun")).size(10).flex_none().text_color(night ? "#c8d4ff" : t.accent))
            .child(div().min_w(0).truncate().font_family("Galmuri9").text_size(10).text_color(t.accent).child(`${lead.name} · Day ${day}`))))))
      .when(showSearch, (el) => el.child(this.button("search", "search", () => run("mod.open", { name: "picker" }), "Search")))
      .child(this.button("sidebar-toggle", "sidebar", toggleSidebar, "Fold sidebar (Ctrl+Shift+B hides it)"));
  }
}
