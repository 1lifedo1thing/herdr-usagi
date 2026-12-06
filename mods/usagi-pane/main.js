// Usagi Pane: four views of the shown tab's Usagi/Chiikawa squad:
//   { "mod": "usagi-pane", "props": { "stage": true } }          76px live Tōbatsu battle stage + battle log + collapse reconciliation
//   { "mod": "usagi-pane", "props": { "spacer": true } }         zero-PTY transparent in-place spacer beneath collapsed horizontal/solo panes
//   { "mod": "usagi-pane", "props": { "collapsedDock": true } }  legacy bottom title-bar tray (hidden at 0px unless pre-upgrade docked panes exist)
//   pane header ({ pane, terminal }): slim 28px header with character badge, 16x16 pixel CLI vendor logo (agentIconFor),
//       battle line + real chronicle flash/question, folder, account/model/MEM chip, HELP!/Asks you/Done, collapse/zoom hover buttons.
// Supports both macOS (layered fonts via .ttf.layers.json + python3) and Windows (native COLRv0 + python).
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { panes, agents, props, run, theme, home, appHome, terminals, shared, setShared, settings, hc, exec, checking, focused, spaces, layout, openOverlay, readTextFile, nextCommand, window } from "herdr";
import { battleLine, partyFor, mergeHelpOpenState, effectiveAgentStatus, isAgentPane, launched, modelName, ART, alpha, mix, actingLabel, LEGACY_SCENES, character, charName, protagonistOf, facePath, agentKey, layerFile, layered } from "./lib.js";
import { STAGE } from "./stage.js";
import { plan, glyphs, isNight, hash, MAX_PARTY, SLOT_MS } from "./plan.js";
import { agentIconFor } from "./agent-icons.js";
import {
  DOCK_ROW_H,
  DOCK_ROW_GAP,
  PANE_HEADER_H,
  INLINE_EXPAND_GRACE_MS,
  ORBIT_STEPS,
  estimatePanePx,
  collapsedHeaderBumpPx,
  isSpacerPane,
  shouldCacheCollapseMode,
  tabLayoutSig,
  inferCollapseModeFromWidths,
  classifyVerticalProbe,
  canCollapsePane,
  pickFallbackFocusPane,
  planSplitFromCollapsed,
  resolveReclampCollapseTarget,
  dockHeightPx,
  paneOrbitSegments,
  workingHopOffset,
  workingSparkGlyph,
  doneSparkGlyph,
  reconcileCollapsedState,
  dockedForTab,
} from "./collapse.js";

const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
let _plat = null;
let _normFont = null;
const platform = () => {
  if (_plat) return _plat;
  const wp = window()?.platform;
  if (wp) return (_plat = wp);
  const h = home();
  return /^[A-Za-z]:[\\/]/.test(h) ? "windows" : h.startsWith("/Users/") ? "macos" : "linux";
};
const PY = () => (platform() === "windows" ? "python" : "python3");
// Use the bundled color layers where Herdr draws COLRv0 as a silhouette.
const usesSpriteLayers = () => ["macos", "linux"].includes(platform());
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
const Z = ART.scale;
const STAGE_H = STAGE.height * Z;
const GLYPH_H = STAGE.glyphHeight * Z;
const LOG_W = 300;
const KIND_MS = 5 * 60 * 1000;
const REPLAN_MS = 60 * 1000;
const STAGE_BATTLE_MS = 400;
const STAGE_CAMP_MS = 800;
const ORBIT_ACTIVE_MS = 400;
const ORBIT_IDLE_MS = 800;
const nextQuantumDelay = (q = STAGE_BATTLE_MS) => {
  const rem = Date.now() % q;
  const d = q - rem;
  return d < 25 ? d + q : d;
};

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}
function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
const LAYERS = new Map();
const STACKS = new Map();
async function loadLayers(families) {
  if (!usesSpriteLayers()) return false;
  let added = false;
  for (const family of families) {
    if (LAYERS.has(family)) continue;
    const map = parse(await readTextFile(`${appHome()}/mods/usagi-party/fonts/${layerFile(family)}`).catch(() => null));
    if (map?.g && map.palette) { LAYERS.set(family, map); added = true; }
  }
  return added;
}
function stackOf(family, list, ms) {
  const map = LAYERS.get(family);
  if (!map) return null;
  // Never hoard long multi-frame timelines; only memoize single-glyph static frames for StageCanvas.
  if (list.length > 4) return layered(map, list);
  const key = `${family}|${ms}|${list.join("\u0001")}`;
  let stack = STACKS.get(key);
  if (!stack) {
    if (STACKS.size > 256) STACKS.clear();
    STACKS.set(key, (stack = layered(map, list)));
  }
  return stack;
}

// Single sparse step-based stage renderer:
// Instead of mounting 161 StageSprite Views × ~29 macOS color layers = 2,101 concurrent `.frames(418_strings, 90)` GPUI animations
// (which kept ~878k strings live in Rust and burned ~50% CPU + 1.7 GB RAM), StageRunner indexes ONLY the 3–8 non-blank items
// visible at each step `t`, draws static single-glyph layers with ZERO `.frames()` timers, and auto-pauses when backgrounded.
const STAGE_STATE = new Map();
let NEXT_SID = 0;

function buildSparsePlan(sc) {
  if (!sc) return { len: 0, byStep: [], title: null, logNow: null, logBefore: null, mode: null };
  const items = sc.items ?? [];
  let len = 1;
  for (const it of items) {
    const f = glyphs(it);
    if (f.length > len) len = f.length;
  }
  const byStep = Array.from({ length: len }, () => []);
  for (const it of items) {
    const f = glyphs(it);
    if (!f.length) continue;
    const isRing = it.key === "ring";
    const meta = {
      key: it.key,
      x: it.x,
      y: it.y,
      w: it.w,
      family: it.family,
      text: Boolean(it.text),
      color: it.color ?? null,
      size: it.size ?? null,
      isRing,
    };
    if (f.length === 1) {
      if (f[0] && f[0] !== " ") {
        for (let t = 0; t < len; t++) byStep[t].push({ meta, glyph: f[0] });
      }
    } else {
      for (let t = 0; t < len; t++) {
        const g = f[t % f.length];
        if (g && g !== " ") byStep[t].push({ meta, glyph: g });
      }
    }
  }
  return {
    len,
    byStep,
    title: sc.title ?? null,
    logNow: sc.log?.[0] ?? null,
    logBefore: sc.log?.[1] ?? null,
    mode: sc.mode ?? null,
  };
}

function drawStaticGlyph(el, family, glyph, isText, color, size, nf = undefined) {
  if (isText) {
    return el.font_family(uiFont(family || "Galmuri9", glyph, nf)).text_size(size * Z).text_color(color ?? "#ffd35a").font_semibold().child(glyph);
  }
  if (!usesSpriteLayers() || !family?.startsWith("UsagiDot")) {
    return el.font_family(family).text_size(GLYPH_H).child(glyph);
  }
  const stack = stackOf(family, [glyph], 0);
  if (!stack) return null;
  return el.font_family(family).text_size(GLYPH_H).children(
    stack.map((l, i) => div().id(`l${i}`).absolute().left(0).top(0).whitespace_nowrap().text_color(l.color).child(l.list[0] ?? "")),
  );
}

function renderCutin(c, W, t, nf = undefined) {
  if (!c) return null;
  return h_flex().id("stage-hook-cutin").absolute().left(10).top(14).max_w(Math.max(220, W * Z - 20)).h(44).px(8).gap(8).items_center()
    .bg(c.bg).border(2).border_color(c.color).cursor_pointer().hover((s) => s.bg(alpha(c.color, "28")))
    .tooltip(c.cutinTip)
    .on_click(c.goHook)
    .child(div().id("cutin-face").relative().size(30).flex_none().border(2).border_color(c.chColor)
      .when(c.status === "blocked" || c.status === "error", (el) => el.loop("left", { from: -2, to: 2, period: 120 }))
      .when(c.status === "running", (el) => el.loop("top", { from: -2, to: 1, period: 220 }))
      .child(image(c.face).size(26)))
    .child(v_flex().flex_1().min_w(0).gap(1).overflow_hidden()
      .child(h_flex().w_full().min_w(0).gap(5).items_center()
        .child(div().flex_none().px(4).h(13).flex().items_center().bg(c.color).text_color("#141020").font_family(uiFont("Galmuri9", c.badge, nf)).text_size(9).line_height(1.15).child(c.badge))
        .child(div().flex_none().font_family(uiFont("Galmuri9", c.chName, nf)).text_size(10).line_height(1.15).text_color(c.chColor).child(c.chName))
        .when(Boolean(c.where), (el) => el.child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", c.where, nf)).text_size(9).line_height(1.15).text_color(t.muted).child(`(${c.where})`))))
      .child(div().w_full().min_w(0).truncate().font_family(uiFont("Galmuri9", c.text, nf)).text_size(10).line_height(1.15).text_color(c.color).child(c.text)));
}

class StageCanvas extends View {
  init(p, cx) {
    this.sid = p?.sid ?? 0;
    this.step = 0;
    this.lastRev = -1;
    this.alive = true;
    this.tickGen = 0;
    this.lastTickMs = Date.now();
    if (checking()) return;
    // Phase-aligned 400ms battle / 800ms camp clock synchronized to Date.now() % 400 so StageCanvas and UsagiParty coalesce into 1 GPUI frame!
    this.scheduleTick(cx);
  }
  scheduleTick(cx) {
    if (checking() || !this.alive) return;
    const gen = ++this.tickGen;
    cx.timer.after(nextQuantumDelay(STAGE_BATTLE_MS), (cx2) => {
      if (!this.alive || gen !== this.tickGen) return;
      this.onTick(cx2);
      this.scheduleTick(cx2);
    });
  }
  onTick(cx) {
    const st = STAGE_STATE.get(this.sid);
    if (!st) return;
    const revChanged = st.rev !== this.lastRev;
    if (!revChanged && st.sparse.len <= 1) return;
    const now = Date.now();
    const cadence = st.sparse.mode === "battle" ? STAGE_BATTLE_MS : STAGE_CAMP_MS;
    if (!revChanged && now - this.lastTickMs < cadence - 25) return;
    const win = window();
    if (win?.visible === false) return;
    if (revChanged) {
      this.lastRev = st.rev;
      this.lastTickMs = now;
      cx.notify();
      return;
    }
    if (win?.active === false) return;
    this.lastTickMs = now;
    this.step = (this.step + 1) % st.sparse.len;
    cx.notify();
  }
  update(p) { this.sid = p?.sid ?? 0; }
  close() { this.alive = false; this.tickGen++; }

  render() {
    const st = STAGE_STATE.get(this.sid);
    if (!st) return div().size_full();
    this.lastRev = st.rev;
    const t = theme();
    const { W, off, sceneId, rim, cutinData, sparse, ringX, titleFallback, emptyLogFallback, titleColor, subMeta, news, doing, tip, nf } = st;
    const len = Math.max(1, sparse.len);
    const step = this.step % len;
    const activeEntries = sparse.byStep[step] ?? [];
    const spriteEls = [];
    for (let i = 0; i < activeEntries.length; i++) {
      const { meta, glyph } = activeEntries[i];
      const x = meta.isRing && ringX != null ? ringX : meta.x;
      const box = div().id(`sp-${i}-${meta.key}`).absolute().left(x * Z).top(meta.y * Z).w(meta.w * Z).h(GLYPH_H)
        .overflow_hidden().line_height(1).whitespace_nowrap();
      const drawn = drawStaticGlyph(box, meta.family, glyph, meta.text, meta.color ?? t.foreground, meta.size ?? 8, nf);
      if (drawn) spriteEls.push(drawn);
    }

    const pickStr = (list, fallback) => (Array.isArray(list) && list.length ? (list[step % list.length] ?? fallback) : fallback);
    const titleStr = pickStr(sparse.title, titleFallback);
    const nowStr = pickStr(sparse.logNow, emptyLogFallback);
    const beforeStr = pickStr(sparse.logBefore, "");
    const bottomStr = news ? news[0] : doing;
    const cutin = renderCutin(cutinData, W, t, nf);

    const strip = div().id("stage-strip").relative().flex_none().w(W * Z).h(STAGE_H).overflow_hidden().border_r(2).border_color(rim)
      .child(image(`mods/usagi-party/scenes/${sceneId}.png`).absolute().left(-off * Z).top(0).w(STAGE.stripWidth * Z).h(STAGE_H))
      .children(spriteEls)
      .when(Boolean(cutin), (el) => el.child(cutin));

    return h_flex().id("usagi-stage").size_full().items_start().overflow_hidden().text_color(t.foreground)
      .child(strip)
      .child(v_flex().id("stage-log").flex_1().min_w(0).h(STAGE_H).px(10).py(2).gap(1).tooltip(tip)
        .child(h_flex().flex_none().w_full().min_w(0).h(17).gap(8).items_center()
          .child(div().flex_none().font_family(uiFont("Galmuri11", titleStr, nf)).text_size(12).line_height(1.15).text_color(titleColor).child(titleStr))
          .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", subMeta, nf)).text_size(10).line_height(1.15).text_color(t.dim).child(subMeta)))
        .child(div().flex_none().w_full().h(17).truncate().font_family(uiFont("Galmuri11", nowStr, nf)).text_size(12).line_height(1.15).text_color(t.foreground).child(nowStr))
        .child(div().flex_none().w_full().h(15).truncate().font_family(uiFont("Galmuri9", beforeStr, nf)).text_size(10).line_height(1.15).text_color(t.muted).child(beforeStr))
        .child(div().flex_none().w_full().h(15).truncate().font_family(uiFont("Galmuri9", bottomStr, nf)).text_size(10).line_height(1.15).text_color(news ? news[1] : t.dim).child(bottomStr)));
  }
}

const makePlan = (job) => {
  const sc = job.args ? plan(...job.args) : null;
  if (sc) sc.turns = null;
  const sparse = buildSparsePlan(sc);
  if (sc) sc.items = null;
  return { base: job.base, full: job.full, at: job.at, sc, sparse };
};
const ASK = "#ffd35a";
const DRAFT_COLOR = "#ffb347";
const DONE_COLOR = "#6ee7b7";
const WORK_COLOR = "#7dd3fc";
const COLLAPSED_INLINE_KEY = "usagi.collapsedInline";
const COLLAPSED_DOCKED_KEY = "usagi.collapsedDocked";
const EXPAND_REQUEST_KEY = "usagi.expandRequest";
let COLLAPSE_BUSY_UNTIL = 0;
let SPACER_PROTECT_UNTIL = 0;
const EXPANDING_TERMS = new Set();
const REPLACING_SPACERS = new Set();
const PANE_WIDTHS = Object.create(null);
const PANE_HEIGHTS = Object.create(null);
const COLLAPSE_MODE_CACHE = new Map();
const isCollapseBusy = () => Date.now() < COLLAPSE_BUSY_UNTIL;
const recordPaneSize = (paneId, logicalW, logicalH) => {
  if (!paneId) return;
  if (Number.isFinite(logicalW) && logicalW > 0) {
    const keys = Object.keys(PANE_WIDTHS);
    if (keys.length > 48) {
      const live = new Set(panes().map((q) => q.pane));
      for (const k of keys) {
        if (!live.has(k)) {
          delete PANE_WIDTHS[k];
          delete PANE_HEIGHTS[k];
        }
      }
    }
    PANE_WIDTHS[paneId] = logicalW;
  }
  if (Number.isFinite(logicalH) && logicalH > 0) {
    PANE_HEIGHTS[paneId] = logicalH;
  }
};
const mainWorkWidth = () => {
  const z = currentZoom();
  const vw = (globalThis.window?.viewport_size?.()?.width ?? 1512 * z) / z;
  const root = layout();
  const sideNode = find(root, "sidebar");
  const sideW = sideNode && !sideNode.hidden ? (sideNode.size?.px ?? 292) : 0;
  const panelNode = find(root, "panel");
  const panelW = panelNode && !panelNode.hidden ? (panelNode.size?.px ?? 368) + 8 : 0;
  const resNode = find(root, "results");
  const resW = resNode && !resNode.hidden ? (resNode.size?.px ?? 400) + 8 : 0;
  return Math.max(240, vw - 16 - (sideW > 0 ? sideW + 8 : 0) - panelW - resW);
};
const cacheModeKey = (tabId, paneId, sig) => `${tabId ?? ""}|${paneId ?? ""}|${sig ?? ""}`;
const setCachedMode = (tabId, paneId, sig, mode) => {
  if (!tabId || !paneId || !sig || !mode) return;
  if (COLLAPSE_MODE_CACHE.size > 48) COLLAPSE_MODE_CACHE.clear();
  COLLAPSE_MODE_CACHE.set(cacheModeKey(tabId, paneId, sig), mode);
};
const inlineCollapsedMap = () => {
  const v = shared(COLLAPSED_INLINE_KEY);
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
};
const dockedCollapsedList = () => {
  const v = shared(COLLAPSED_DOCKED_KEY);
  return Array.isArray(v) ? v : [];
};
const unseenDoneOf = (terminal, unseenMap = undefined) => Boolean(
  terminal && (unseenMap !== undefined ? unseenMap?.[terminal] : shared("usagi.unseenDone")?.[terminal]),
);
const questionUnseenOf = (terminal, d, seenMap = undefined) => {
  const q = d?.question;
  if (!q) return false;
  const stamp = q.at != null && q.at !== "" ? String(q.at) : String(q.text ?? "").trim();
  if (!stamp) return false;
  const map = seenMap !== undefined ? seenMap : shared("usagi.seenQuestions");
  if (!terminal || !map) return true;
  return map[terminal] !== stamp;
};
const currentZoom = () => {
  const z = Number(settings()?.zoom);
  return Number.isFinite(z) && z > 0 ? z : 1;
};
const clampInlinePaneHeight = async (
  paneId,
  collapseDir,
  restoreDir,
  asyncCx,
  focusPaneId = null,
  collapseResizePaneId = paneId,
  restoreResizePaneId = paneId,
) => {
  const colTarget = collapseResizePaneId || paneId;
  const resTarget = restoreResizePaneId || paneId;
  run("pane.resize", { direction: collapseDir, pane: colTarget, px: 3000 });
  if (focusPaneId) run("pane.focus", { pane: focusPaneId });
  if (!asyncCx) return;
  await waitMs(asyncCx, 45);
  if (!inlineCollapsedMap()[paneId]) return;
  const measured = PANE_HEIGHTS[paneId];
  const bump = collapsedHeaderBumpPx(Number.isFinite(measured) && measured > 0 && measured < PANE_HEADER_H - 0.5 ? measured : null);
  if (bump <= 0) return;
  run("pane.resize", { direction: restoreDir, pane: resTarget, px: bump });
  await waitMs(asyncCx, 45);
  if (!inlineCollapsedMap()[paneId]) return;
  const afterH = PANE_HEIGHTS[paneId];
  if (Number.isFinite(afterH) && afterH > 0 && afterH < PANE_HEADER_H - 0.5) {
    const topUp = collapsedHeaderBumpPx(afterH);
    if (topUp > 0) run("pane.resize", { direction: restoreDir, pane: resTarget, px: topUp });
  }
};
const waitMs = (cx, ms) => new Promise((resolve) => cx.timer.after(ms, () => resolve()));
async function readTerminalDims(terminal) {
  if (!terminal) return null;
  try {
    const r = await hc(["get", terminal, "--json"]);
    if (r.code !== 0) return null;
    const d = parse(r.stdout || "{}");
    return {
      cols: Number.isFinite(d?.cols) ? d.cols : null,
      rows: Number.isFinite(d?.rows) ? d.rows : null,
    };
  } catch {
    return null;
  }
}
async function readPaneRowsMap(paneObjs) {
  const out = new Map();
  const liveById = new Map(panes().map((q) => [q.pane, q]));
  const needHc = [];
  for (const q of paneObjs ?? []) {
    if (!q?.pane) continue;
    const live = liveById.get(q.pane) ?? q;
    const sl = live?.scroll?.len;
    if (Number.isFinite(sl) && sl > 0) {
      out.set(q.pane, sl);
    } else if (live?.terminal) {
      needHc.push(live);
    }
  }
  if (needHc.length) {
    const dims = await Promise.all(needHc.map((q) => readTerminalDims(q.terminal)));
    for (let i = 0; i < needHc.length; i++) {
      if (dims[i]?.rows != null) out.set(needHc[i].pane, dims[i].rows);
    }
  }
  return out;
}
const deedsOf = (terminal, deedsMap = undefined) => (deedsMap !== undefined ? (deedsMap?.[terminal] ?? null) : (shared("usagi.deeds")?.terminals?.[terminal] ?? null));
const draftOf = (terminal, draftsByTerm = undefined) => {
  if (!terminal) return null;
  return draftsByTerm !== undefined ? (draftsByTerm?.[terminal] ?? null) : (shared("usagi.drafts")?.byTerminal?.[terminal] ?? null);
};
function isDraftFlashing(terminal, now = Date.now(), flOpt = undefined) {
  if (!terminal) return false;
  const fl = flOpt !== undefined ? flOpt : shared("usagi.draftFlash");
  return Boolean(fl && Number(fl.until) > now && Array.isArray(fl.terminals) && fl.terminals.includes(terminal));
}
function renderOrbitEls(W, phase, kind, idPrefix, height = PANE_HEADER_H) {
  return paneOrbitSegments(W, height, phase, kind, ORBIT_STEPS).map((s) => {
    let el = div().id(`${idPrefix}-${s.key}`).absolute().w(s.w).h(s.h).bg(s.color);
    if (s.left != null) el = el.left(s.left);
    if (s.right != null) el = el.right(s.right);
    if (s.top != null) el = el.top(s.top);
    if (s.bottom != null) el = el.bottom(s.bottom);
    return el;
  });
}
function hookOf(terminal, now, prefsOpt = undefined) {
  const prefs = prefsOpt !== undefined ? prefsOpt : shared("usagi.prefs");
  if (!terminal || prefs?.hookEffects === false || prefs?.hookPaneFlash === false) return null;
  const h = shared("usagi.hooks")?.active?.[terminal];
  return h && Number(h.until) > now ? h : null;
}
function latestActiveHook(now, prefsOpt = undefined) {
  const prefs = prefsOpt !== undefined ? prefsOpt : shared("usagi.prefs");
  if (prefs?.hookEffects === false || prefs?.hookStageCutin === false) return null;
  let best = null;
  for (const h of Object.values(shared("usagi.hooks")?.active ?? {})) {
    if (h?.terminal && Number(h.until) > now && (!best || Number(h.at) >= Number(best.at))) best = h;
  }
  return best;
}
function hookDetailDisp(detail, zh) {
  if (!zh || !detail) return detail;
  if (detail === "Hook blocked termination") return "Hook 拦截了操作";
  if (detail === "Running hook…") return "Hook 执行中…";
  return detail;
}
function hookFlash(name, h, zhOpt = undefined) {
  if (!h) return null;
  const zh = zhOpt !== undefined ? zhOpt : (shared("usagi.prefs")?.lang === "zh-CN");
  const det = hookDetailDisp(h.detail, zh);
  if (h.status === "blocked" || h.status === "error") {
    return zh
      ? [`! HOOK 拦截! ${name} 被 ${h.hook} 拦下${det ? `: ${short(det, 36)}` : ""}`, "#ff6b7f", h.status === "error" ? "! 报错" : "! 拦截"]
      : [`! HOOK BLOCKED! ${name} stopped by ${h.hook}${det ? `: ${short(det, 36)}` : ""}`, "#ff6b7f", h.status === "error" ? "! ERR" : "! BLOCK"];
  }
  if (h.status === "running") {
    return zh
      ? [`⚡ HOOK 触发中: ${h.hook} (${h.event})…`, "#ffd35a", "✦ HOOK"]
      : [`⚡ HOOK FIRING: ${h.hook} (${h.event})…`, "#ffd35a", "✦ HOOK"];
  }
  return zh
    ? [`✦ HOOK 放行: ${h.hook}${h.ms != null ? ` (${h.ms}ms)` : ""}`, "#7fe0b8", "✦ 放行"]
    : [`✦ HOOK PASSED: ${h.hook}${h.ms != null ? ` (${h.ms}ms)` : ""}`, "#7fe0b8", "✦ PASS"];
}
const baseName = (p) => String(p ?? "").split(/[\\/]/).filter(Boolean).at(-1) ?? "";
const short = (s, n = 48) => (String(s ?? "").length > n ? `${String(s).slice(0, n - 1)}…` : String(s ?? ""));

function flash(name, d, t, now, zh = false) {
  if (!d) return null;
  const fresh = [];
  if (d.hit && now - d.hit.at < 30000) {
    fresh.push([
      d.hit.at,
      zh
        ? `${name} 受击！${d.hit.what === "edit" ? "编辑失败" : "执行失败"}：${short(d.hit.detail)}`
        : `${name} takes a hit! ${d.hit.what === "edit" ? "An edit failed" : "Failed"}: ${short(d.hit.detail)}`,
      t.blocked,
    ]);
  }
  if (d.tests && now - d.tests.at < 60000) {
    const n = d.tests.passed != null || d.tests.failed
      ? (zh ? ` (${d.tests.passed ?? 0} 通过${d.tests.failed ? `，${d.tests.failed} 失败` : ""})` : ` (${d.tests.passed ?? 0} passed${d.tests.failed ? `, ${d.tests.failed} failed` : ""})`)
      : "";
    fresh.push([
      d.tests.at,
      d.tests.ok
        ? (zh ? `全员通过！${name} 的检查通过${n}：${short(d.tests.detail, 36)}` : `ALL CLEAR! ${name}'s check passed${n}: ${short(d.tests.detail, 36)}`)
        : (zh ? `测试失败！${name} 的检查未通过${n}：${short(d.tests.detail, 36)}` : `WOUNDED! ${name}'s check failed${n}: ${short(d.tests.detail, 36)}`),
      d.tests.ok ? t.done : t.blocked,
    ]);
  }
  const loot = (d.loot ?? [])[0];
  if (loot && now - loot.at < 60000) fresh.push([loot.at, zh ? `掉落战利品：${baseName(loot.path)}` : `Loot dropped: ${baseName(loot.path)}`, "#ffc25c"]);
  fresh.sort((a, b) => b[0] - a[0]);
  return fresh[0] ? [fresh[0][1], fresh[0][2]] : null;
}
const sceneNow = () => {
  const raw = shared("usagi.scene");
  const s = LEGACY_SCENES[raw] ?? raw;
  return STAGE.scenes[s] ? s : "starry-meadow";
};
const tabParty = (tab, ownPane, includeDocked = false, snap = null) => {
  const allPanes = snap?.allPanes ?? panes();
  const tabPanes = allPanes.filter((q) => q.tab === tab && !isSpacerPane(q));
  const allAgents = snap?.allAgents ?? agents();
  const prefs = snap?.prefs !== undefined ? snap.prefs : shared("usagi.prefs");
  const picks = snap?.picks ?? shared("usagi.party") ?? {};
  const acts = snap?.acts ?? shared("usagi.activity") ?? {};
  const settledHelp = snap?.settledHelp !== undefined ? snap.settledHelp : shared("usagi.settledHelp");
  if (!includeDocked) {
    return partyFor(tabPanes, allAgents, picks, acts, ownPane, MAX_PARTY, prefs?.protagonist, settledHelp);
  }
  const rawDocked = snap?.rawDocked ?? dockedCollapsedList();
  if (!rawDocked.length) {
    return partyFor(tabPanes, allAgents, picks, acts, ownPane, MAX_PARTY, prefs?.protagonist, settledHelp);
  }
  const liveTerms = new Map((snap?.liveTerms ?? terminals()).filter((t) => t?.address && t.state !== "exited").map((t) => [t.address, t]));
  const termSet = new Set(tabPanes.map((q) => q.terminal).filter(Boolean));
  const extraPanes = [];
  const extraAgents = [];
  for (const e of rawDocked) {
    if (!e?.terminal || e.tab !== tab || termSet.has(e.terminal)) continue;
    const term = liveTerms.get(e.terminal);
    if (!term) continue;
    const st = term.status && term.status !== "unknown" ? term.status : (acts[e.terminal]?.status ?? null);
    const paneId = e.pane || `dock:${e.terminal}`;
    extraPanes.push({
      pane: paneId,
      terminal: e.terminal,
      tab: e.tab,
      status: st,
      app: e.app ?? term.report?.app ?? null,
      program: term.program ?? e.program ?? null,
    });
    if (!allAgents.some((a) => a.address === e.terminal)) {
      extraAgents.push({ address: e.terminal, tab: e.tab, status: st });
    }
  }
  const mergedAgents = [...allAgents, ...extraAgents];
  return partyFor([...tabPanes, ...extraPanes], mergedAgents, picks, acts, ownPane, MAX_PARTY, prefs?.protagonist, settledHelp);
};

export default class UsagiPane extends View {
  init(_props, cx) {
    this.hovered = false;
    this.found = null;
    this.asking = false;
    this.cache = null;
    this.seen = new Map();
    this.pending = false;
    this.paneW = null;
    this.dockW = null;
    this.orbitPhase = 0;
    this.lastOrbitTick = 0;
    this.headerAnimMode = null;
    this.flashUntil = 0;
    this.dockAnimMode = null;
    this.dockShown = null;
    this.lastDockPx = 0;
    this.lastExpandNonce = shared(EXPAND_REQUEST_KEY)?.nonce ?? 0;
    this.prevFocusedPane = focused()?.pane ?? null;
    this.alive = true;
    this.orbitGen = 0;
    this.lastStageSig = null;
    if (checking()) return;
    if (props()?.spacer) return;
    if (props()?.collapsedDock) {
      // Zero-idle-CPU coalesced orbit clock for docked bars aligned to Date.now() % 400:
      // pure-JS early return when no docked pane is animating; pauses completely when window is hidden/minimized.
      this.scheduleDockOrbit(cx);
      return;
    }
    if (props()?.stage) {
      this.sid = ++NEXT_SID;
      this.stageRev = 0;
      this.canvas = cx.new(StageCanvas, { sid: this.sid });
      this.loadedFams = new Set();
      this.ringX = null;
      this.size = null;
      cx.timer.every(3000, (cx) => {
        const win = window();
        if (win?.visible === false || win?.active === false) return;
        const w = globalThis.window?.viewport_size?.()?.width ?? null;
        const slot = Math.floor(Date.now() / SLOT_MS);
        const due = this.pending && Date.now() - (this.cache?.at ?? 0) >= REPLAN_MS;
        if (due || this.newsShown || w !== this.size?.w || slot !== this.size?.slot || isNight() !== this.size?.night) {
          this.size = { w, slot, night: isNight() };
          cx.notify();
        }
      });
      cx.spawn(async (cx) => {
        for (;;) {
          const cmd = String(await nextCommand());
          const f = focused();
          const activeTab = f?.tab ?? spaces().find((s) => s.active)?.tabs?.find((tb) => tb.active)?.id ?? null;
          if (!activeTab) continue;
          const tabPanes = panes().filter((q) => q.tab === activeTab);
          const inlineMap = inlineCollapsedMap();
          const allTabIds = new Set(spaces().flatMap((s) => (s.tabs ?? []).map((tb) => tb.id)));
          if (cmd.endsWith("expand-collapsed")) {
            const withSpacer = tabPanes.filter((q) => Boolean(inlineMap[q.pane]?.spacerPane));
            const withoutSpacer = tabPanes.filter((q) => Boolean(inlineMap[q.pane]) && !inlineMap[q.pane].spacerPane);
            for (const q of withSpacer) this.expandInlinePane(q, cx);
            if (withSpacer.length && withoutSpacer.length) await waitMs(cx, 60);
            for (const q of withoutSpacer) this.expandInlinePane(q, cx);
            for (const entry of dockedForTab(dockedCollapsedList(), activeTab, terminals(), allTabIds)) {
              this.expandDockedEntry(entry, cx);
            }
            continue;
          }
          if (cmd.endsWith("split-down")) {
            const fp = tabPanes.find((q) => q.pane === f?.pane) ?? null;
            const spacerOwner = fp && isSpacerPane(fp)
              ? (tabPanes.find((q) => inlineMap[q.pane]?.spacerPane === fp.pane) ?? null)
              : null;
            const target = spacerOwner ?? fp ?? tabPanes.find((q) => Boolean(inlineMap[q.pane])) ?? null;
            if (target) this.splitFromPane(target, "down", cx);
            continue;
          }
          if (cmd.endsWith("toggle-collapse")) {
            const fp = tabPanes.find((q) => q.pane === f?.pane) ?? null;
            const spacerOwner = fp && isSpacerPane(fp)
              ? (tabPanes.find((q) => inlineMap[q.pane]?.spacerPane === fp.pane) ?? null)
              : null;
            if (spacerOwner) {
              this.expandInlinePane(spacerOwner, cx);
            } else if (fp && inlineMap[fp.pane]) {
              this.expandInlinePane(fp, cx);
            } else if (fp && canCollapsePane(fp, tabPanes, inlineMap)) {
              this.collapsePane(fp, cx);
            } else {
              const docked = dockedForTab(dockedCollapsedList(), activeTab, terminals(), allTabIds);
              if (docked.length) {
                this.expandDockedEntry(docked[docked.length - 1], cx);
              } else {
                const firstIn = tabPanes.find((q) => Boolean(inlineMap[q.pane]));
                if (firstIn) this.expandInlinePane(firstIn, cx);
              }
            }
          }
        }
      });
      return;
    }
    cx.timer.after(2500, (cx) => {
      if (this.alive && window()?.visible !== false) this.check(cx);
    });
    cx.timer.every(15000, (cx) => {
      if (window()?.visible === false) return;
      if (this.newsShown) cx.notify();
      this.check(cx);
    });
    // Zero-idle-CPU coalesced orbit clock for draftFlash + collapsed working/done highlights aligned to Date.now() % 400:
    // pure-JS early return when idle (ZERO host FFI calls per tick!), pauses when window hidden.
    this.scheduleHeaderOrbit(cx);
  }

  scheduleDockOrbit(cx) {
    if (checking() || !this.alive) return;
    const gen = ++this.orbitGen;
    cx.timer.after(nextQuantumDelay(ORBIT_ACTIVE_MS), (cx2) => {
      if (!this.alive || gen !== this.orbitGen) return;
      if (this.dockAnimMode) {
        const now = Date.now();
        const win = window();
        if (win?.visible !== false) {
          const cadence = win?.active === false ? ORBIT_IDLE_MS : ORBIT_ACTIVE_MS;
          if (now - this.lastOrbitTick >= cadence - 25) {
            this.lastOrbitTick = now;
            this.orbitPhase = Math.floor(now / ORBIT_ACTIVE_MS) % ORBIT_STEPS;
            cx2.notify();
          }
        }
      }
      this.scheduleDockOrbit(cx2);
    });
  }

  scheduleHeaderOrbit(cx) {
    if (checking() || !this.alive) return;
    const gen = ++this.orbitGen;
    cx.timer.after(nextQuantumDelay(ORBIT_ACTIVE_MS), (cx2) => {
      if (!this.alive || gen !== this.orbitGen) return;
      const now = Date.now();
      const liveFlash = this.flashUntil > now;
      const mode = liveFlash ? "draft" : this.headerAnimMode;
      if (!mode) {
        if (this.orbitActive) {
          this.orbitActive = false;
          cx2.notify();
        }
      } else {
        const win = window();
        if (win?.visible !== false) {
          const cadence = win?.active === false ? ORBIT_IDLE_MS : ORBIT_ACTIVE_MS;
          if (now - this.lastOrbitTick >= cadence - 25) {
            this.lastOrbitTick = now;
            this.orbitActive = true;
            this.orbitPhase = Math.floor(now / ORBIT_ACTIVE_MS) % ORBIT_STEPS;
            cx2.notify();
          }
        }
      }
      this.scheduleHeaderOrbit(cx2);
    });
  }

  ensureStageLayers(sparse, cx) {
    if (!usesSpriteLayers() || !sparse?.byStep?.length) return;
    const needed = new Set();
    for (const stepList of sparse.byStep) {
      for (const e of stepList) {
        if (!e.meta.text && e.meta.family?.startsWith("UsagiDot") && !LAYERS.has(e.meta.family) && !this.loadedFams?.has(e.meta.family)) {
          needed.add(e.meta.family);
        }
      }
    }
    if (!needed.size) return;
    for (const f of needed) this.loadedFams?.add(f);
    cx.spawn(async (cx) => {
      const added = await loadLayers([...needed]);
      if (added) {
        const st = STAGE_STATE.get(this.sid);
        if (st) st.rev = ++this.stageRev;
        cx.notify();
      }
    });
  }

  close() {
    this.alive = false;
    this.orbitGen++;
    if (this.canvas) {
      try { this.canvas.release(); } catch {}
      this.canvas = null;
    }
    if (this.sid != null) STAGE_STATE.delete(this.sid);
  }

  me() {
    return panes().find((p) => p.pane === props()?.pane);
  }

  check(cx) {
    const p = this.me();
    if (!p?.terminal || !isAgentPane(p) || launched(terminals().find((k) => k.address === p.terminal)?.argv)) {
      if (this.found) { this.found = null; cx.notify(); }
      return;
    }
    const key = `${p.terminal}|${p.app ?? p.program?.key}`;
    const sharedFound = shared("usagi.who")?.[key];
    const partyActive = Boolean(find(layout(), "agents")) && find(layout(), "sidebar")?.hidden !== true;
    if (sharedFound && (partyActive || Date.now() - (sharedFound.at ?? 0) < 135000)) {
      if (!sharedFound.error || !this.found?.account) return;
    }
    const fresh = this.found && this.found.key === key && Date.now() - this.found.at < 120000;
    if (fresh || this.asking) return;
    this.asking = true;
    cx.spawn(async (cx) => {
      let found = { key, at: Date.now(), error: "lookup failed" };
      try {
        const r = await exec(PY(), ["-X", "utf8", `${appHome()}/mods/pane-account/who.py`, p.terminal]);
        const out = JSON.parse(r.stdout || "{}");
        found = out.account ? { key, at: Date.now(), account: out.account, model: out.model ?? null } : { key, at: Date.now(), error: out.error || "lookup failed" };
      } catch (e) {
        found.error = String(e?.message ?? e);
      }
      this.asking = false;
      if (JSON.stringify({ ...found, at: 0 }) !== JSON.stringify({ ...(this.found ?? {}), at: 0 })) {
        this.found = found;
        cx.notify();
      } else {
        this.found.at = found.at;
      }
    });
  }

  button(t, id, icon, command, args, tip) {
    return this.actionButton(t, id, icon, () => run(command, args), tip);
  }

  actionButton(t, id, icon, onClick, tip, accent = false) {
    return div().id(id).p(3).cursor_pointer()
      .text_color(accent ? t.accent : t.dim)
      .when(accent, (el) => el.bg(alpha(t.accent, "20")).border(1).border_color(alpha(t.accent, "88")))
      .hover((s) => s.bg(t.hover).text_color(t.accent))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((e, cx) => { cx.stop_propagation(); onClick(e, cx); })
      .child(svg(ICON(icon)).size(13));
  }

  clearDoneBadge(terminal) {
    if (!terminal || checking()) return;
    const unseen = shared("usagi.unseenDone");
    if (unseen && typeof unseen === "object" && terminal in unseen) {
      const now = Date.now();
      const next = { ...unseen };
      delete next[terminal];
      setShared("usagi.unseenDone", next);
      const dismissed = shared("usagi.dismissedDone");
      const nextDis = dismissed && typeof dismissed === "object" ? { ...dismissed, [terminal]: true } : { [terminal]: true };
      setShared("usagi.dismissedDone", nextDis);
      // Stamp dismissal timestamp so UsagiParty reconciles external multi-pane dismissals without resurrecting badges.
      const ext = shared("usagi.doneDismissedAt");
      const nextExt = {};
      const liveSet = new Set(terminals().map((k) => k.address));
      if (ext && typeof ext === "object") {
        for (const [k, v] of Object.entries(ext)) if (liveSet.has(k)) nextExt[k] = v;
      }
      nextExt[terminal] = now;
      setShared("usagi.doneDismissedAt", nextExt);
    }
    const d = deedsOf(terminal);
    const q = d?.question;
    const stamp = q ? (q.at != null && q.at !== "" ? String(q.at) : String(q.text ?? "").trim()) : "";
    if (stamp) {
      const curSeen = shared("usagi.seenQuestions");
      if (!curSeen || curSeen[terminal] !== stamp) {
        setShared("usagi.seenQuestions", { ...(curSeen && typeof curSeen === "object" ? curSeen : {}), [terminal]: stamp });
      }
    }
  }

  clearInlineCollapsed(paneId) {
    const cur = inlineCollapsedMap();
    if (!paneId || !(paneId in cur)) return null;
    const info = cur[paneId];
    const next = { ...cur };
    delete next[paneId];
    if (!checking()) setShared(COLLAPSED_INLINE_KEY, next);
    return info;
  }

  expandInlinePane(p, cx = null) {
    if (!p?.pane) return;
    const info = this.clearInlineCollapsed(p.pane);
    // Guard against double-invocation (e.g. mouse_down focus auto-expand + click release) so we NEVER resize twice!
    if (!info) return;
    this.clearDoneBadge(p.terminal);
    const restoreDir = info.restoreDir || "down";
    const fallbackDir = info.collapseDir || (restoreDir === "down" ? "up" : "down");
    const restorePx = info.restorePx || 340;
    const allLivePanes = panes();
    const liveP = allLivePanes.find((q) => q.pane === p.pane) ?? p;
    const liveSpacer = info.spacerPane && allLivePanes.some((q) => q.pane === info.spacerPane) ? info.spacerPane : null;
    const curSig = tabLayoutSig(allLivePanes.filter((q) => q.tab === liveP.tab));
    const layoutChanged = Boolean(info.layoutSig && info.layoutSig !== curSig);
    const f = focused();
    const spObj = spaces().find((s) => (s.tabs ?? []).some((tb) => tb.id === liveP.tab)) ?? null;
    const needSpace = Boolean(spObj && f?.space !== spObj.id);
    const needTab = Boolean(liveP.tab && f?.tab !== liveP.tab);
    const zoomedPeer = allLivePanes.find((q) => q.tab === liveP.tab && q.zoomed && q.pane !== liveP.pane) ?? null;

    const doRestore = (asyncCx) => {
      if (liveSpacer) {
        run("pane.close", { pane: liveSpacer });
        run("pane.focus", { pane: liveP.pane });
        return;
      }
      run("pane.resize", { direction: restoreDir, pane: liveP.pane, px: restorePx });
      run("pane.focus", { pane: liveP.pane });
      scheduleFallbackVerify(asyncCx);
    };

    const scheduleFallbackVerify = (asyncCx) => {
      // Skip fallback `hc get` probe completely when the tab's pane structure hasn't changed since collapsing!
      if (!layoutChanged || !asyncCx || !liveP.terminal) return;
      asyncCx.timer.after(75, (cbCx) => {
        const nowP = panes().find((q) => q.pane === liveP.pane);
        if (!nowP) return;
        if (nowP.scroll && Number.isFinite(nowP.scroll.len)) {
          if (nowP.scroll.len <= 2) {
            run("pane.resize", { direction: fallbackDir, pane: liveP.pane, px: restorePx });
            run("pane.focus", { pane: liveP.pane });
          }
          return;
        }
        cbCx.spawn(async () => {
          const after = await readTerminalDims(liveP.terminal);
          if (after?.rows != null && after.rows <= 2) {
            run("pane.resize", { direction: fallbackDir, pane: liveP.pane, px: restorePx });
            run("pane.focus", { pane: liveP.pane });
          }
        });
      });
    };

    // Zero-lag same-tab fast path: close spacer (or resize) & focus synchronously on the click frame (0ms delay, 0 subprocesses!).
    if (!cx || (!needSpace && !needTab && !zoomedPeer)) {
      doRestore(cx);
      return;
    }

    cx.spawn(async (cx) => {
      if (needSpace) {
        run("space.select", { id: spObj.id });
        await waitMs(cx, 55);
      }
      if (needTab) {
        run("tab.select", { id: liveP.tab });
        await waitMs(cx, 55);
      }
      if (zoomedPeer) {
        run("pane.zoom", { pane: zoomedPeer.pane });
        await waitMs(cx, 45);
      }
      doRestore(cx);
    });
  }

  openTerminalInSpacer(ownerPaneId, spacerPaneId, cx) {
    if (!ownerPaneId || !spacerPaneId || REPLACING_SPACERS.has(spacerPaneId)) return;
    REPLACING_SPACERS.add(spacerPaneId);
    SPACER_PROTECT_UNTIL = Date.now() + 1500;
    COLLAPSE_BUSY_UNTIL = Date.now() + 1500;
    const ownerTab = panes().find((q) => q.pane === ownerPaneId)?.tab ?? inlineCollapsedMap()[ownerPaneId]?.tab ?? null;
    const beforeIds = new Set(panes().map((q) => q.pane));
    cx.spawn(async (cx) => {
      try {
        run("pane.split", { direction: "down", pane: spacerPaneId });
        let newPane = null;
        for (let i = 0; i < 16; i++) {
          await waitMs(cx, 25);
          newPane = panes().find((q) => (!ownerTab || q.tab === ownerTab) && !beforeIds.has(q.pane) && !isSpacerPane(q));
          if (newPane) break;
        }
        // Clear `spacerPane` AFTER `newPane` exists (so solo-pane tabs have >=2 real panes and reconcile never prunes `ownerPaneId`)
        // and BEFORE closing `spacerPaneId`.
        const cur = inlineCollapsedMap();
        const info = cur[ownerPaneId];
        if (info && newPane && !checking()) {
          setShared(COLLAPSED_INLINE_KEY, {
            ...cur,
            [ownerPaneId]: {
              ...info,
              spacerPane: null,
              collapseResizePaneId: newPane.pane,
              collapseDir: "up",
              restoreDir: "down",
              // Cap restorePx when a new terminal shares the column so later expanding balances both panes cleanly.
              restorePx: Math.min(info.restorePx || 340, 380),
              collapsedAt: Date.now(),
            },
          });
        }
        if (newPane) {
          run("pane.close", { pane: spacerPaneId });
          // Closing the middle spacer hands part of its split weight upward to `ownerPaneId`,
          // so re-clamp `ownerPaneId` right back to exact 32-33px directly above `newPane` (`8px` gap)!
          await waitMs(cx, 45);
          if (inlineCollapsedMap()[ownerPaneId]) {
            // Shrink via `newPane` ("up") so any pane ABOVE `ownerPaneId` is untouched, then unclip via `ownerPaneId` ("down")
            // so any pane BELOW `newPane` is untouched!
            await clampInlinePaneHeight(ownerPaneId, "up", "down", cx, newPane.pane, newPane.pane, ownerPaneId);
          } else {
            run("pane.focus", { pane: newPane.pane });
          }
        }
      } finally {
        REPLACING_SPACERS.delete(spacerPaneId);
        SPACER_PROTECT_UNTIL = 0;
        COLLAPSE_BUSY_UNTIL = 0;
      }
    });
  }

  splitFromPane(p, direction, cx) {
    if (!p?.pane) return;
    const inlineMap = inlineCollapsedMap();
    const info = inlineMap[p.pane];
    const step = planSplitFromCollapsed(info, direction);
    if (step.action === "normal-split") {
      run("pane.split", { direction, pane: p.pane });
      return;
    }
    if (step.action === "replace-spacer-with-terminal") {
      this.openTerminalInSpacer(p.pane, step.spacerPane, cx);
      return;
    }
    if (step.action === "expand-then-split-right") {
      this.clearInlineCollapsed(p.pane);
      this.clearDoneBadge(p.terminal);
      if (step.spacerPane && panes().some((q) => q.pane === step.spacerPane)) {
        run("pane.close", { pane: step.spacerPane });
      } else {
        run("pane.resize", { direction: info.restoreDir || "down", pane: p.pane, px: info.restorePx || 340 });
      }
      cx.spawn(async (cx) => {
        await waitMs(cx, 45);
        run("pane.split", { direction: "right", pane: p.pane });
      });
      return;
    }
    // Splitting downward below an inline-collapsed pane:
    // keep `p` collapsed in-place at exact 32-33px directly above the newly opened terminal (`8px` default gap)!
    if (isCollapseBusy()) return;
    COLLAPSE_BUSY_UNTIL = Date.now() + 1500;
    const beforeIds = new Set(panes().filter((q) => q.tab === p.tab).map((q) => q.pane));
    cx.spawn(async (cx) => {
      try {
        run("pane.split", { direction: "down", pane: p.pane });
        let newPane = null;
        for (let i = 0; i < 16; i++) {
          await waitMs(cx, 25);
          newPane = panes().find((q) => q.tab === p.tab && !beforeIds.has(q.pane) && !isSpacerPane(q));
          if (newPane) break;
        }
        if (!newPane) return;
        // For a bottom-collapsed pane (`split-down-keep-middle`), `p.pane`'s top edge touches the pane above (`Top`),
        // whereas `newPane`'s top edge only touches `p.pane`. Pull `p.pane` upward first to carve `wantPx` from `Top`,
        // then shrink `p.pane` via `newPane.pane` ("up") and unclip via `p.pane` ("down") so neither panes above `p.pane`
        // nor panes below `newPane` are disturbed (safe even on repeated `split-down` in a middle slot!).
        const growTarget = step.action === "split-down-keep-middle" ? p.pane : newPane.pane;
        run("pane.resize", { direction: step.newPaneGrowDir, pane: growTarget, px: step.wantPx });
        await waitMs(cx, 50);
        const next = {
          ...inlineCollapsedMap(),
          [p.pane]: { ...info, spacerPane: null, collapseResizePaneId: newPane.pane, collapseDir: "up", restoreDir: "down", collapsedAt: Date.now() },
        };
        if (!checking()) setShared(COLLAPSED_INLINE_KEY, next);
        await clampInlinePaneHeight(p.pane, "up", "down", cx, newPane.pane, newPane.pane, p.pane);
      } finally {
        COLLAPSE_BUSY_UNTIL = 0;
      }
    });
  }

  zoomFromPane(p, cx) {
    if (!p?.pane) return;
    const info = this.clearInlineCollapsed(p.pane);
    if (!info) {
      run("pane.zoom", { pane: p.pane });
      return;
    }
    // Restore the pane's split height BEFORE zooming so unzooming never traps it as a 1-row zombie bar!
    this.clearDoneBadge(p.terminal);
    if (info.spacerPane && panes().some((q) => q.pane === info.spacerPane)) {
      run("pane.close", { pane: info.spacerPane });
    } else {
      run("pane.resize", { direction: info.restoreDir || "down", pane: p.pane, px: info.restorePx || 340 });
    }
    if (cx) {
      cx.timer.after(45, () => run("pane.zoom", { pane: p.pane }));
    } else {
      run("pane.zoom", { pane: p.pane });
    }
  }

  expandTarget(req, cx) {
    const term = req?.terminal ?? null;
    const paneId = req?.pane ?? null;
    if (!term && !paneId) return;
    if (term) {
      this.clearDoneBadge(term);
    }
    const docked = dockedCollapsedList().find((e) => (term && e?.terminal === term) || (paneId && e?.pane === paneId));
    if (docked) {
      this.expandDockedEntry(docked, cx);
      return;
    }
    const inlineMap = inlineCollapsedMap();
    const inlineEntry = (paneId && inlineMap[paneId])
      || Object.values(inlineMap).find((e) => term && e?.terminal === term)
      || null;
    if (inlineEntry) {
      const liveP = panes().find((q) => q.pane === inlineEntry.pane) ?? { pane: inlineEntry.pane, terminal: inlineEntry.terminal, tab: inlineEntry.tab };
      this.expandInlinePane(liveP, cx);
      return;
    }
    if (term && agents().some((a) => a.address === term)) run("agent.focus", { terminal: term });
    else if (paneId && panes().some((q) => q.pane === paneId)) run("pane.focus", { pane: paneId });
    else if (term && panes().some((q) => q.terminal === term)) run("pane.focus", { terminal: term });
  }

  async collapseWithSpacer(p, layoutSig, beforeRows, asyncCx, canCache = true) {
    if (canCache) setCachedMode(p.tab, p.pane, layoutSig, "spacer");
    SPACER_PROTECT_UNTIL = Date.now() + 1500;
    try {
      const beforeIds = new Set(panes().filter((q) => q.tab === p.tab).map((q) => q.pane));
      run("pane.split", {
        direction: "down",
        pane: p.pane,
        mod: "usagi-pane",
        props: { spacer: true, ownerPane: p.pane, ownerTerminal: p.terminal },
      });
      let spacerPane = null;
      for (let i = 0; i < 16; i++) {
        await waitMs(asyncCx, 25);
        spacerPane = panes().find((q) => q.tab === p.tab && !beforeIds.has(q.pane) && isSpacerPane(q));
        if (spacerPane) break;
      }
      if (!spacerPane) return;
      const next = {
        ...inlineCollapsedMap(),
        [p.pane]: {
          pane: p.pane,
          terminal: p.terminal,
          tab: p.tab,
          collapseDir: "up",
          restoreDir: "down",
          restorePx: estimatePanePx(beforeRows, settings()),
          prevRows: beforeRows,
          spacerPane: spacerPane.pane,
          layoutSig,
          collapsedAt: Date.now(),
        },
      };
      if (!checking()) setShared(COLLAPSED_INLINE_KEY, next);
      const fb = pickFallbackFocusPane(p.pane, panes().filter((q) => q.tab === p.tab), next);
      // Shrink via `spacerPane.pane` ("up") so panes ABOVE `p` are never disturbed, then unclip via `p.pane` ("down")
      // so panes BELOW `spacerPane` (e.g. middle of 3-stack `A/B/C` or `[L|R]/Bot`) are never disturbed!
      await clampInlinePaneHeight(p.pane, "up", "down", asyncCx, fb?.pane ?? spacerPane.pane, spacerPane.pane, p.pane);
    } finally {
      SPACER_PROTECT_UNTIL = 0;
    }
  }

  collapsePane(p, cx) {
    if (isCollapseBusy() || !p?.pane || !p.terminal) return;
    const initialTabPanes = panes().filter((q) => q.tab === p.tab);
    const initialInline = inlineCollapsedMap();
    if (!canCollapsePane(p, initialTabPanes, initialInline)) return;

    const layoutSig = tabLayoutSig(initialTabPanes);
    const canCache = shouldCacheCollapseMode(initialTabPanes, initialInline);
    const cachedMode = COLLAPSE_MODE_CACHE.get(cacheModeKey(p.tab, p.pane, layoutSig)) ?? null;
    const inferredMode = inferCollapseModeFromWidths({
      paneId: p.pane,
      tabPanes: initialTabPanes,
      inlineMap: initialInline,
      widthsByPane: PANE_WIDTHS,
      mainWidth: mainWorkWidth(),
      cachedMode,
    });

    const finishInline = async (mode, beforeRows, asyncCx) => {
      if (canCache) setCachedMode(p.tab, p.pane, layoutSig, mode);
      const collapseDir = mode === "inline-up" ? "up" : "down";
      const restoreDir = collapseDir === "up" ? "down" : "up";
      const next = {
        ...inlineCollapsedMap(),
        [p.pane]: {
          pane: p.pane,
          terminal: p.terminal,
          tab: p.tab,
          collapseDir,
          restoreDir,
          restorePx: estimatePanePx(beforeRows, settings()),
          prevRows: beforeRows,
          spacerPane: null,
          layoutSig,
          collapsedAt: Date.now(),
        },
      };
      if (!checking()) setShared(COLLAPSED_INLINE_KEY, next);
      const fb = pickFallbackFocusPane(p.pane, panes().filter((q) => q.tab === p.tab), next);
      await clampInlinePaneHeight(p.pane, collapseDir, restoreDir, asyncCx, fb?.pane ?? null);
    };

    // Zero-probe instant path (0 `hc get` spawns, 0 probe SIGWINCH storms on TUI apps like Claude Code / Antigravity!):
    if (inferredMode === "spacer") {
      const fastRows = Number.isFinite(p.scroll?.len) && p.scroll.len > 2 ? p.scroll.len : null;
      COLLAPSE_BUSY_UNTIL = Date.now() + 900;
      cx.spawn(async (asyncCx) => {
        try {
          await this.collapseWithSpacer(p, layoutSig, fastRows, asyncCx, canCache);
        } finally {
          COLLAPSE_BUSY_UNTIL = 0;
        }
      });
      return;
    }
    if (inferredMode === "inline-up" || inferredMode === "inline-down") {
      const fastRows = Number.isFinite(p.scroll?.len) && p.scroll.len > 2 ? p.scroll.len : null;
      COLLAPSE_BUSY_UNTIL = Date.now() + 300;
      cx.spawn(async (asyncCx) => {
        try {
          await finishInline(inferredMode, fastRows, asyncCx);
        } finally {
          COLLAPSE_BUSY_UNTIL = 0;
        }
      });
      return;
    }

    // Ambiguous topology (e.g. 4+ panes, exact 50/50 3-pane split, or existing inline-collapsed sibling):
    // probe ONCE, cache the outcome for subsequent zero-probe collapses.
    COLLAPSE_BUSY_UNTIL = Date.now() + 2500;
    cx.spawn(async (cx) => {
      try {
        const probeTargets = initialTabPanes.filter((q) => Boolean(q?.terminal));
        const beforeMap = await readPaneRowsMap(probeTargets);
        const beforeRows = beforeMap.get(p.pane) ?? null;
        const otherInlinePanes = initialTabPanes.filter((q) => q.pane !== p.pane && Boolean(initialInline[q.pane]));
        const otherOpenBefore = initialTabPanes
          .filter((q) => q.pane !== p.pane && !initialInline[q.pane] && beforeMap.has(q.pane))
          .map((q) => ({ pane: q.pane, terminal: q.terminal, rows: beforeMap.get(q.pane) }));
        const expandedSiblings = [];
        const checkState = async () => {
          const curMap = await readPaneRowsMap(probeTargets);
          expandedSiblings.length = 0;
          for (const q of otherInlinePanes) {
            const r = curMap.get(q.pane);
            if (r != null && r > 3) expandedSiblings.push(q);
          }
          let collateral = false;
          for (const q of otherOpenBefore) {
            const r = curMap.get(q.pane);
            if (r != null && r < q.rows - 1) { collateral = true; break; }
          }
          return {
            rows: curMap.get(p.pane) ?? null,
            inlineExpanded: expandedSiblings.length > 0,
            collateral,
          };
        };

        let mode = "spacer";
        if (beforeRows != null && beforeRows > 2) {
          run("pane.resize", { direction: "up", pane: p.pane, px: 80 });
          await waitMs(cx, 45);
          const up = await checkState();
          const upShrank = up.rows != null && up.rows < beforeRows;
          if (upShrank && up.collateral) {
            run("pane.resize", { direction: "down", pane: p.pane, px: 80 });
            mode = "spacer";
          } else if (!up.inlineExpanded && upShrank) {
            mode = "inline-up";
          } else {
            const downPx = up.rows != null && up.rows > beforeRows ? 160 : 80;
            run("pane.resize", { direction: "down", pane: p.pane, px: downPx });
            await waitMs(cx, 45);
            const dn = await checkState();
            const dnShrank = dn.rows != null && dn.rows < beforeRows;
            if (dnShrank && dn.collateral) {
              run("pane.resize", { direction: "up", pane: p.pane, px: 80 });
            }
            mode = classifyVerticalProbe({
              beforeRows,
              afterUpRows: up.rows,
              afterDownRows: dn.rows,
              inlineSiblingExpanded: up.inlineExpanded || dn.inlineExpanded,
              collateralShrink: dnShrank && dn.collateral,
            });
          }
        }

        if (mode === "inline-up" || mode === "inline-down") {
          await finishInline(mode, beforeRows, cx);
          return;
        }

        // If our vertical probe nudged an already inline-collapsed sibling, clamp it right back in place first
        // using dual targets so middle-collapsed siblings shrink via their below neighbor without crushing panes above.
        const curInlineNow = inlineCollapsedMap();
        const liveIdsNow = new Set(panes().map((q) => q.pane));
        for (const sib of expandedSiblings) {
          const sInfo = curInlineNow[sib.pane];
          if (!sInfo) continue;
          const colTarget = resolveReclampCollapseTarget(sib.pane, sInfo, liveIdsNow, p.pane);
          await clampInlinePaneHeight(sib.pane, sInfo.collapseDir || "up", sInfo.restoreDir || "down", cx, null, colTarget, sib.pane);
        }
        // Horizontal-only split, middle of 3+ stack, or last open pane in a column -> collapse IN-PLACE via transparent spacer!
        await this.collapseWithSpacer(p, layoutSig, beforeRows, cx, canCache);
      } finally {
        COLLAPSE_BUSY_UNTIL = 0;
      }
    });
  }

  expandDockedEntry(entry, cx) {
    if (!entry?.terminal || EXPANDING_TERMS.has(entry.terminal)) return;
    EXPANDING_TERMS.add(entry.terminal);
    this.clearDoneBadge(entry.terminal);
    const next = dockedCollapsedList().filter((e) => e?.terminal !== entry.terminal);
    if (!checking()) setShared(COLLAPSED_DOCKED_KEY, next);
    const termAddr = entry.terminal;
    const allSpaces = spaces();
    const ownerSpace = entry.tab
      ? allSpaces.find((s) => (s.tabs ?? []).some((tb) => tb.id === entry.tab))
      : (entry.space ? allSpaces.find((s) => s.id === entry.space) : null);
    const hasTab = Boolean(entry.tab && ownerSpace);
    const f = focused();
    const needSpace = Boolean(ownerSpace && f?.space !== ownerSpace.id);
    const needTab = Boolean(hasTab && f?.tab !== entry.tab);
    const zoomedPeer = hasTab ? (panes().find((q) => q.tab === entry.tab && q.zoomed) ?? null) : null;
    const hasSibling = Boolean(hasTab && entry.siblingPane && panes().some((q) => q.pane === entry.siblingPane && q.tab === entry.tab));

    // Zero-lag same-tab fast path: run `pane.focus` (if needed) + `terminal.keep` synchronously in queue order!
    if (hasTab && !needSpace && !needTab && !zoomedPeer) {
      if (hasSibling) run("pane.focus", { pane: entry.siblingPane });
      run("terminal.keep", { terminal: termAddr, place: entry.place || "right" });
      if (cx) cx.timer.after(120, () => EXPANDING_TERMS.delete(termAddr));
      else EXPANDING_TERMS.delete(termAddr);
      return;
    }

    cx.spawn(async (cx) => {
      try {
        if (hasTab) {
          if (needSpace) {
            run("space.select", { id: ownerSpace.id });
            await waitMs(cx, 55);
          }
          if (needTab) {
            run("tab.select", { id: entry.tab });
            await waitMs(cx, 55);
          }
          if (zoomedPeer) {
            run("pane.zoom", { pane: zoomedPeer.pane });
            await waitMs(cx, 45);
          }
          if (entry.siblingPane && panes().some((q) => q.pane === entry.siblingPane && q.tab === entry.tab) && focused()?.pane !== entry.siblingPane) {
            run("pane.focus", { pane: entry.siblingPane });
            await waitMs(cx, 30);
          }
          run("terminal.keep", { terminal: termAddr, place: entry.place || "right" });
        } else {
          if (needSpace) {
            run("space.select", { id: ownerSpace.id });
            await waitMs(cx, 55);
          }
          run("terminal.keep", { terminal: termAddr, place: "tab" });
        }
      } finally {
        await waitMs(cx, 120);
        EXPANDING_TERMS.delete(termAddr);
      }
    });
  }

  closeDockedEntry(entry) {
    if (!entry?.terminal) return;
    this.clearDoneBadge(entry.terminal);
    const next = dockedCollapsedList().filter((e) => e?.terminal !== entry.terminal);
    if (!checking()) setShared(COLLAPSED_DOCKED_KEY, next);
    run("terminal.kill", { terminal: entry.terminal });
  }

  syncCollapsedDock(cx, snap = null) {
    if (checking()) return;
    const f = snap?.f ?? focused();
    const curFocusedPane = f?.pane ?? null;
    const livePanesQuick = snap?.allPanes ?? panes();
    const dockedBefore = snap?.rawDocked ?? dockedCollapsedList();

    // Handle cross-mod expand requests (SQUAD / HELP! / Hooks / Chronicle / Stage cut-in).
    const req = shared(EXPAND_REQUEST_KEY);
    const hasNewReq = Boolean(req?.nonce && req.nonce !== this.lastExpandNonce);
    if (hasNewReq) {
      this.lastExpandNonce = req.nonce;
      this.expandTarget(req, cx);
    }

    const inlineBeforeFocus = inlineCollapsedMap();
    const hasSpacers = livePanesQuick.some(isSpacerPane);
    // Ultra-fast idle short-circuit: when no panes are collapsed anywhere and no spacers exist, skip terminals/layout walks.
    if (!hasNewReq && Object.keys(inlineBeforeFocus).length === 0 && dockedBefore.length === 0 && !hasSpacers) {
      this.prevFocusedPane = curFocusedPane;
      if (this.dockShown !== false) {
        const dockNode = find(layout(), "collapsed-panes");
        if (dockNode && !dockNode.hidden) run("layout.hide", { id: "collapsed-panes" });
        this.dockShown = false;
        this.lastDockPx = 0;
      }
      return;
    }

    const allSpaces = spaces();
    const activeTab = f?.tab ?? allSpaces.find((s) => s.active)?.tabs?.find((tb) => tb.active)?.id ?? null;
    const allTabIds = new Set(allSpaces.flatMap((s) => (s.tabs ?? []).map((tb) => tb.id)));
    const livePanes = livePanesQuick;
    const liveTerms = terminals();
    const now = Date.now();

    // Auto-expand an inline-collapsed pane if focus explicitly transitions onto it (e.g. pane.go / agent.next / toast).
    if (curFocusedPane && curFocusedPane !== this.prevFocusedPane && inlineBeforeFocus[curFocusedPane]) {
      const info = inlineBeforeFocus[curFocusedPane];
      if (now - (Number(info.collapsedAt) || 0) >= INLINE_EXPAND_GRACE_MS) {
        const liveP = livePanes.find((q) => q.pane === curFocusedPane);
        if (liveP) this.expandInlinePane(liveP, cx);
      }
    }
    this.prevFocusedPane = curFocusedPane;

    // Re-read fresh shared maps AFTER request / focus-entry expansion so reconciliation never restores a just-expanded entry.
    const curInline = inlineCollapsedMap();
    const curDocked = dockedCollapsedList();
    const protectedSpacers = now < SPACER_PROTECT_UNTIL
      ? new Set(livePanes.filter(isSpacerPane).map((q) => q.pane))
      : REPLACING_SPACERS;
    const rec = reconcileCollapsedState({
      inlineMap: curInline,
      dockedList: curDocked,
      livePanes,
      liveTerminals: liveTerms,
      activeTabId: activeTab,
      protectedSpacers,
      skipManualExpandCheck: isCollapseBusy(),
      now,
    });
    if (rec.inlineChanged) setShared(COLLAPSED_INLINE_KEY, rec.inlineMap);
    if (rec.dockedChanged) setShared(COLLAPSED_DOCKED_KEY, rec.dockedList);
    for (const spId of rec.orphanSpacers) {
      run("pane.close", { pane: spId });
    }

    const activeDocked = dockedForTab(rec.dockedList, activeTab, liveTerms, allTabIds);
    const wantPx = dockHeightPx(activeDocked.length);
    const dockNode = find(layout(), "collapsed-panes");
    if (!dockNode) return;
    if (wantPx > 0) {
      if (dockNode.hidden && (this.dockShown !== true || now - (this.lastDockCmdAt ?? 0) > 150)) {
        run("layout.show", { id: "collapsed-panes" });
        this.lastDockCmdAt = now;
      }
      if (Math.abs((dockNode.size?.px ?? 0) - wantPx) > 0.5 && (this.lastDockPx !== wantPx || now - (this.lastDockCmdAt ?? 0) > 150)) {
        run("layout.resize", { id: "collapsed-panes", px: wantPx });
        this.lastDockCmdAt = now;
      }
      this.dockShown = true;
      this.lastDockPx = wantPx;
    } else {
      if (!dockNode.hidden && (this.dockShown !== false || now - (this.lastDockCmdAt ?? 0) > 150)) {
        run("layout.hide", { id: "collapsed-panes" });
        this.lastDockCmdAt = now;
      }
      this.dockShown = false;
      this.lastDockPx = 0;
    }
  }

  chip(t, id, text, color, tip, nf = undefined) {
    return div().id(id).flex_none().px(5).h(16).flex().items_center().border(1).border_color(color)
      .font_family(uiFont("Galmuri9", text, nf)).text_size(10).line_height(1.15).text_color(color).when(Boolean(tip), (el) => el.tooltip(tip)).child(text);
  }

  account(t, p, zh = false, deed = undefined, nf = undefined, liveTermsOpt = null) {
    if (!isAgentPane(p)) return null;
    const key = `${p.terminal}|${p.app ?? p.program?.key}`;
    const sharedFound = shared("usagi.who")?.[key] ?? null;
    const localFound = this.found?.key === key ? this.found : null;
    const found = localFound?.account ? localFound
      : sharedFound?.account ? sharedFound
        : ((localFound?.at ?? 0) >= (sharedFound?.at ?? 0) ? (localFound ?? sharedFound) : sharedFound);
    const termsPool = liveTermsOpt ?? terminals();
    const start = launched(termsPool.find((k) => k.address === p.terminal)?.argv) ?? (found?.account ? { account: found.account, model: found.model } : null);
    if (!start) {
      const why = found?.error
        ? (zh ? `由终端手动启动，无法读取所属账号。\n(${found.error})` : `Started by hand in a shell, so its account couldn't be read.\n(${found.error})`)
        : (zh ? "正在检查账号…" : "Checking account…");
      return this.chip(t, `pa-${p.pane}`, zh ? "未知账号" : "account ?", t.dim, why, nf);
    }
    const info = (shared(start.account.startsWith("codex") ? "sessions.codex" : "sessions.claude")?.accounts ?? []).find((a) => a.name === start.account);
    const usage = shared("usage.accounts")?.[start.account];
    const model = start.model ?? (start.account.startsWith("claude") ? info?.model : null);
    const used = usage?.used;
    const level = used == null ? t.dim : used >= 90 ? t.blocked : used >= 70 ? t.working : t.muted;
    const c = (deed !== undefined ? deed : deedsOf(p.terminal))?.context;
    const memLeft = c ? Math.max(0, 100 - c.pct) : null;
    const rawWin = usage?.window ?? "weekly";
    const winLabel = (() => {
      if (!zh) return rawWin;
      const k = String(rawWin ?? "").toLowerCase().trim();
      if (k === "weekly" || k === "7d") return "每周";
      if (k === "limit") return "额度";
      const hm = k.match(/^(\d+(?:\.\d+)?)h$/);
      if (hm) return `${hm[1]}小时`;
      const dm = k.match(/^(\d+(?:\.\d+)?)d$/);
      if (dm) return `${dm[1]}天`;
      return rawWin;
    })();
    const warnText = (() => {
      const s = String(usage?.warning ?? "");
      if (!zh || !s) return s;
      const m = s.match(/^Actually logged in as (.+?) \(the profile says (.+?)\)\.$/);
      if (m) return `当前实际登录账号为 ${m[1]}（配置文件记录为 ${m[2]}）。`;
      return s;
    })();
    const parts = [start.account, modelName(model), used != null ? `${winLabel} ${used}%` : null,
      memLeft != null && memLeft <= 30 ? `MEM ${memLeft}%` : null].filter(Boolean);
    const tip = [
      `${zh ? "账号" : "Account"}: ${start.account}${usage?.login || info?.email ? ` · ${usage?.login || info?.email}` : ""}`,
      model ? `${zh ? "模型" : "Model"}: ${model}` : (zh ? "模型：跟随任务默认配置" : "Model: the one saved with the task"),
      used != null ? (zh ? `${winLabel}已用：${used}%` : `${usage.window ?? "weekly"} usage: ${used}%`) : null,
      c ? (zh ? `MEM (上下文)：已用 ${Math.round(c.used / 1000)}k / ${Math.round(c.full / 1000)}k · 剩余 ${memLeft}%` : `MEM (context): ${Math.round(c.used / 1000)}k of ${Math.round(c.full / 1000)}k used · ${memLeft}% left`) : null,
      warnText ? `⚠ ${warnText}` : null,
    ].filter(Boolean).join("\n");
    return this.chip(t, `pa-${p.pane}`, parts.join(" · "), usage?.warning ? t.working : memLeft != null && memLeft <= 15 ? t.blocked : level, tip, nf);
  }

  header(t, p, allPanesOpt = null) {
    if (isSpacerPane(p)) return div().id(`pane-head-sp-${p.pane}`).size_full();
    const allPanes = allPanesOpt ?? panes();
    const prefs = shared("usagi.prefs");
    const zh = prefs?.lang === "zh-CN";
    const nf = Boolean(prefs?.normalFont);
    const liveTerms = isAgentPane(p) ? terminals() : null;
    const party = tabParty(p.tab, p.pane, false, { allPanes, prefs, liveTerms });
    const mine = party.find((m) => m.own) ?? party[0];
    const pane = p.pane;
    if (!mine) return div().id(`pane-head-${pane}`).size_full().bg(alpha(t.chrome, "f0"));
    const { ch, st, act } = mine;
    const lang = zh ? "zh-CN" : "en";
    const cName = charName(ch, lang);
    const d = deedsOf(p.terminal);
    const now = Date.now();
    const hk = hookOf(p.terminal, now, prefs);
    const hfl = hookFlash(cName, hk, zh);
    const asks = (st === "done" || st === "idle") && questionUnseenOf(p.terminal, d);
    const news = hfl ? [hfl[0], hfl[1]] : flash(cName, d, t, now, zh);
    this.newsShown = Boolean(news);
    const base = battleLine(ch, st, act, lang);
    const line = hfl ? { ...base, text: hfl[0], detail: null } : asks ? { ...base, text: zh ? `${cName} 向你提问：` : `${cName} asks you:`, detail: d.question.text } : news ? { ...base, text: news[0], detail: null } : base;
    const name = ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || (zh ? "终端" : "shell");
    const agentIcon = agentIconFor(p);
    const focusedHere = p.focused;
    const chip = this.account(t, p, zh, d, nf, liveTerms);
    const draftsByTerm = shared("usagi.drafts")?.byTerminal ?? null;
    const draft = draftOf(p.terminal, draftsByTerm);
    const fl = draft ? (shared("usagi.draftFlash") ?? null) : null;
    const flashing = Boolean(draft) && isDraftFlashing(p.terminal, now, fl);
    this.flashUntil = flashing ? Number(fl.until) : 0;
    const draftLabel = zh ? "未发送" : "DRAFT";
    const draftInline = zh ? "✎ 有未发送消息" : "✎ Unsent draft";
    const draftTip = draft
      ? (zh ? "✎ 当前窗口有未发送的消息" : "✎ Unsent draft in prompt")
      : "";
    const lineColor = hfl ? hfl[1] : draft ? "#ffd99a" : asks ? ASK : news ? news[1] : st === "blocked" ? t.blocked : st === "done" ? t.done : st === "working" ? mix(t.working, "#ffffff", 0.45) : t.muted;
    const shownLine = draft ? draftInline : (line.detail ? `${line.text}  ${line.detail}` : line.text);
    const inlineMap = inlineCollapsedMap();
    const isCollapsed = Boolean(inlineMap[pane]);
    const tabPanes = allPanes.filter((q) => q.tab === p.tab);
    const canCollapse = canCollapsePane(p, tabPanes, inlineMap);
    const doneAlert = isCollapsed && unseenDoneOf(p.terminal);
    const workFx = isCollapsed && st === "working";
    const orbitKind = flashing ? "draft" : workFx ? "working" : doneAlert ? "done" : null;
    this.headerAnimMode = workFx ? "working" : doneAlert ? "done" : null;
    const collapsedLabel = zh ? "已收起" : "Collapsed";
    const workLabel = actingLabel(act?.kind, lang) || (zh ? "行动中" : "Working");
    const doneLabel = zh ? "已完成" : "Done";
    const cwdStr = folder(p.cwd);
    const bgColor = flashing
      ? "#3a240cf5"
      : hfl
        ? alpha(hfl[1], "18")
        : isCollapsed && st === "blocked"
          ? "#2c0e1cf2"
          : workFx
            ? "#13294af2"
            : doneAlert
              ? "#0e2b24f2"
              : draft
                ? "#2a1b0af0"
                : isCollapsed
                  ? alpha(t.surface, "de")
                  : focusedHere
                    ? alpha(t.surface, "f2")
                    : alpha(t.chrome, "f0");
    const borderCol = flashing
      ? (this.orbitPhase % 4 < 2 ? "#ffe066" : DRAFT_COLOR)
      : hfl
        ? hfl[1]
        : isCollapsed && st === "blocked"
          ? t.blocked
          : workFx
            ? WORK_COLOR
            : doneAlert
              ? DONE_COLOR
              : draft
                ? DRAFT_COLOR
                : isCollapsed && asks
                  ? ASK
                  : isCollapsed
                    ? alpha(t.accent, "99")
                    : focusedHere
                      ? t.accent
                      : alpha(t.border, "80");
    const badgeVisual = (workFx || doneAlert)
      ? div().id(`ph-av-${pane}`).relative().size(20).flex_none()
        .border(1).border_color(workFx ? WORK_COLOR : DONE_COLOR).bg(alpha(t.background, "cc")).overflow_hidden()
        .child(div().id(`ph-hop-${pane}`).absolute().left(1).top(workingHopOffset(this.orbitPhase)).size(16)
          .child(image(facePath(ch)).size(16)))
        .when(doneAlert, (el) => el.child(div().absolute().right(-1).top(-2).font_family(uiFont("Galmuri9", "★", nf)).text_size(8).line_height(1).text_color("#ffe066").child(doneSparkGlyph(this.orbitPhase))))
      : div().flex_none().size(8).bg(ch.color).border(1).border_color(alpha(t.background, ""));
    const fullBorder = Boolean(orbitKind) || (isCollapsed && (st === "blocked" || Boolean(hfl) || Boolean(draft) || asks));
    const row = h_flex().id(`pane-head-${pane}`).relative().size_full().pl(6).pr(4).gap(6).items_center().overflow_hidden()
      .on_size_change((size) => {
        const z = currentZoom();
        const lw = size.width / z;
        const lh = size.height / z;
        recordPaneSize(pane, lw, lh);
        if (Math.abs((this.paneW ?? -9) - lw) > 1) this.paneW = lw;
      })
      .bg(bgColor)
      .when(fullBorder, (el) => el.border(2).border_color(borderCol))
      .when(!fullBorder && !isCollapsed && Boolean(draft), (el) => el.border(1).border_color(DRAFT_COLOR))
      .when(!fullBorder && !(!isCollapsed && Boolean(draft)), (el) => el.border_b(2).border_color(borderCol))
      .text_size(12)
      .when(isCollapsed, (el) => el.cursor_pointer().on_mouse_down("left", (_e, cx) => cx.stop_propagation()))
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click((_e, cx) => {
        if (isCollapsed) this.expandInlinePane(p, cx);
        else {
          this.clearDoneBadge(p.terminal);
          run("pane.focus", { pane });
        }
      })
      .when(focusedHere && !isCollapsed, (el) => el.child(svg(ICON("cursor")).size(10).flex_none().text_color(t.accent)))
      .child(badgeVisual)
      .child(div().flex_none().font_family(uiFont("Galmuri11", cName, nf)).line_height(1.15).text_color(ch.color).child(cName))
      .when(Boolean(agentIcon), (el) => el.child(agentIcon.tint ? svg(agentIcon.path).size(14).flex_none().text_color(t.muted) : image(agentIcon.path).size(16).flex_none()))
      .child(div().flex_none().truncate().max_w(200).font_family(uiFont("Galmuri11", name, nf)).line_height(1.15).text_color(t.foreground).child(name))
      .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", shownLine, nf)).text_size(10).line_height(1.15).text_color(lineColor)
        .tooltip(isCollapsed ? (zh ? "点击展开窗格" : "Click to expand pane") : (draft ? draftTip : (line.detail ? `${line.text}\n${line.detail}` : line.text)))
        .child(shownLine))
      .child(div().flex_none().max_w(220).truncate().font_family(uiFont("Galmuri9", cwdStr, nf)).text_size(10).line_height(1.15).text_color(t.dim).child(cwdStr))
      .when(Boolean(draft), (el) => el.child(
        h_flex().id(`dr-pane-${pane}`).flex_none().h(18).px(4).gap(3).items_center()
          .border(1).border_color(flashing ? "#ffe066" : DRAFT_COLOR).bg("#2b1908ee")
          .tooltip(draftTip)
          .child(image(ICON("draft-usagi")).size(13).flex_none())
          .child(div().flex_none().font_family(uiFont("Galmuri9", draftLabel, nf)).text_size(9.5).line_height(1.1).font_semibold().text_color("#ffe066").child(draftLabel)),
      ))
      .when(Boolean(hfl), (el) => el.child(this.chip(t, `hk-${pane}`, hfl[2], hfl[1], `${hk.hook} (${hk.event})${hk.detail ? `\n${hookDetailDisp(hk.detail, zh)}` : ""}`, nf)))
      .when(Boolean(chip), (el) => el.child(chip))
      .when(st === "blocked", (el) => el.child(this.chip(t, `need-${pane}`, zh ? "需要你" : "Needs you", t.blocked, zh ? "在此快捷回复 (求助!, Ctrl+Shift+H)" : "Answer it here (HELP!, Ctrl+Shift+H)", nf)
        .cursor_pointer().hover((s) => s.bg(alpha(t.blocked, "30")))
        .on_mouse_down("left", (_e, cx) => {
          cx.stop_propagation();
          if (!checking()) setShared("usagi.helpOpen", mergeHelpOpenState(shared("usagi.helpOpen"), { armUntil: Date.now() + 800, terminal: p.terminal }));
        })
        .on_click((_e, cx) => {
          cx.stop_propagation();
          if (!checking()) setShared("usagi.helpOpen", mergeHelpOpenState(shared("usagi.helpOpen"), { open: true, terminal: p.terminal, at: Date.now() }));
          const hookBlocked = Boolean(hk && (hk.status === "blocked" || hk.status === "error"));
          const vp = globalThis.window?.viewport_size?.();
          const z = currentZoom();
          const vw = vp?.width ? vp.width / z : 1440;
          const vh = vp?.height ? vp.height / z : 900;
          const width = hookBlocked ? 620 : Math.max(660, Math.min(860, Math.round(vw * 0.86)));
          const height = hookBlocked ? 470 : Math.max(520, Math.min(680, Math.round(vh * 0.86)));
          openOverlay({ mod: "usagi-help", kind: "dialog", width, height, frame: "none", props: { terminal: p.terminal, ...(hookBlocked ? { hookOnly: true } : {}) } });
        })))
      .when(workFx, (el) => el.child(
        h_flex().id(`wk-pane-${pane}`).flex_none().h(17).px(5).gap(3).items_center()
          .border(1).border_color(WORK_COLOR).bg("#102948ee")
          .tooltip(zh ? `${cName} 正在后台工作 · 点击展开窗格` : `${cName} is working · click to expand`)
          .child(div().flex_none().font_family(uiFont("Galmuri9", "⚔", nf)).text_size(9.5).line_height(1.05).text_color("#ffe066").child(workingSparkGlyph(this.orbitPhase)))
          .child(div().flex_none().font_family(uiFont("Galmuri9", workLabel, nf)).text_size(9.5).line_height(1.1).font_semibold().text_color("#c8ebff").child(workLabel)),
      ))
      .when(asks, (el) => el.child(this.chip(t, `ask-${pane}`, zh ? "向你提问" : "Asks you", ASK, d.question.text, nf)))
      .when(doneAlert && !asks, (el) => el.child(
        h_flex().id(`dn-pane-${pane}`).flex_none().h(17).px(5).gap(3).items_center()
          .border(1).border_color(DONE_COLOR).bg("#0c2a21ee")
          .tooltip(zh ? "★ 任务已完成 · 点击展开并查看" : "★ Task completed · click to expand")
          .child(div().flex_none().font_family(uiFont("Galmuri9", "★", nf)).text_size(9).line_height(1.05).text_color("#ffe066").child(doneSparkGlyph(this.orbitPhase)))
          .child(div().flex_none().font_family(uiFont("Galmuri9", doneLabel, nf)).text_size(9.5).line_height(1.1).font_semibold().text_color("#b9fce1").child(doneLabel)),
      ))
      .when(!doneAlert && st === "done" && !asks, (el) => el.child(this.chip(t, `done-${pane}`, doneLabel, t.done, null, nf)))
      .when(isCollapsed && !workFx && !doneAlert && st !== "blocked", (el) => el.child(this.chip(t, `col-${pane}`, collapsedLabel, t.accent, zh ? "点击展开窗格" : "Click to expand pane", nf)))
      .when(this.hovered, (el) => el
        .child(this.actionButton(t, `ph-r-${pane}`, "split-right", (_e, cx) => this.splitFromPane(p, "right", cx), zh ? "向右分屏" : "Split right"))
        .child(this.actionButton(t, `ph-d-${pane}`, "split-down", (_e, cx) => this.splitFromPane(p, "down", cx), zh ? "向下分屏" : "Split down"))
        .when(isCollapsed, (b) => b.child(this.actionButton(t, `ph-c-${pane}`, "pane-expand", (_e, cx) => this.expandInlinePane(p, cx), zh ? "展开窗格" : "Expand pane", true)))
        .when(!isCollapsed && canCollapse, (b) => b.child(this.actionButton(t, `ph-c-${pane}`, "pane-collapse", (_e, cx) => this.collapsePane(p, cx), zh ? "收起为标题栏" : "Collapse to title bar")))
        .child(this.actionButton(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", (_e, cx) => this.zoomFromPane(p, cx), p.zoomed ? (zh ? "还原大小" : "Restore size") : (zh ? "放大窗格" : "Zoom")))
        .child(this.button(t, `ph-x-${pane}`, "close", "pane.close", { pane }, zh ? "关闭" : "Close")))
      .when(!this.hovered && isCollapsed, (el) => el
        .child(this.actionButton(t, `ph-c-${pane}`, "pane-expand", (_e, cx) => this.expandInlinePane(p, cx), zh ? "展开窗格" : "Expand pane", true)));
    if (!orbitKind) return row;
    return div().id(`pane-head-orbit-${pane}`).relative().size_full().overflow_hidden()
      .child(row)
      .children(renderOrbitEls(this.paneW, this.orbitPhase, orbitKind, `orb-${pane}`));
  }

  stageWidth() {
    const vw = globalThis.window?.viewport_size?.()?.width ?? 1600;
    const side = find(layout(), "sidebar")?.size?.px ?? 292;
    const work = vw - 16 - side - 8 - 4;
    return Math.max(200, Math.min(STAGE.stripWidth, Math.floor((work - LOG_W) / Z)));
  }

  collapsedDock(t) {
    const allSpaces = spaces();
    const activeTab = focused()?.tab ?? allSpaces.find((s) => s.active)?.tabs?.find((tb) => tb.active)?.id ?? null;
    const allTabIds = new Set(allSpaces.flatMap((s) => (s.tabs ?? []).map((tb) => tb.id)));
    const liveTerms = terminals();
    const termByAddr = new Map(liveTerms.map((k) => [k.address, k]));
    const items = dockedForTab(dockedCollapsedList(), activeTab, liveTerms, allTabIds);
    if (!items.length) {
      this.dockAnimMode = null;
      return div().id("usagi-collapsed-dock-empty").size_full();
    }
    const prefs = shared("usagi.prefs");
    const zh = prefs?.lang === "zh-CN";
    const nf = Boolean(prefs?.normalFont);
    const lang = zh ? "zh-CN" : "en";
    const picks = shared("usagi.party") ?? {};
    const acts = shared("usagi.activity") ?? null;
    const deedsMap = shared("usagi.deeds")?.terminals ?? null;
    const draftsByTerm = shared("usagi.drafts")?.byTerminal ?? null;
    const flOpt = shared("usagi.draftFlash") ?? null;
    const unseenMap = shared("usagi.unseenDone") ?? null;
    const seenQuestions = shared("usagi.seenQuestions") ?? null;
    const settledHelp = shared("usagi.settledHelp") ?? null;
    const lead = protagonistOf(prefs?.protagonist);
    const now = Date.now();
    const collapsedLabel = zh ? "已收起" : "Collapsed";
    const draftLabel = zh ? "未发送" : "DRAFT";
    const draftInline = zh ? "✎ 有未发送消息" : "✎ Unsent draft";
    const doneLabel = zh ? "已完成" : "Done";
    let nextAnimMode = null;

    const dockRow = (entry) => {
      const term = termByAddr.get(entry.terminal) ?? null;
      const act = acts?.[entry.terminal] ?? null;
      const rawSt = term?.status && term.status !== "unknown" ? term.status : (act?.status ?? "idle");
      const st = effectiveAgentStatus(entry.terminal, rawSt, null, settledHelp);
      const ch = character(entry.charId ?? picks[`agent:${entry.terminal}`] ?? picks[`tab:${entry.tab}`]) ?? lead;
      const cName = charName(ch, lang);
      const prog = term?.program ?? entry.program ?? null;
      const info = { ...entry, program: prog, app: entry.app ?? term?.report?.app ?? null, title: term?.title || entry.title };
      const agentIcon = agentIconFor(info);
      const name = entry.name || ((prog?.agent || prog?.shell) && prog.name) || term?.title || entry.title || prog?.name || (zh ? "终端" : "shell");
      const hk = hookOf(entry.terminal, now, prefs);
      const hfl = hookFlash(cName, hk, zh);
      const d = deedsOf(entry.terminal, deedsMap);
      const asks = (st === "done" || st === "idle") && questionUnseenOf(entry.terminal, d, seenQuestions);
      const news = hfl ? [hfl[0], hfl[1]] : flash(cName, d, t, now, zh);
      const draft = draftOf(entry.terminal, draftsByTerm);
      const flashing = Boolean(draft) && isDraftFlashing(entry.terminal, now, flOpt);
      const doneAlert = unseenDoneOf(entry.terminal, unseenMap);
      const workFx = st === "working";
      const orbitKind = flashing ? "draft" : workFx ? "working" : doneAlert ? "done" : null;
      if (orbitKind === "draft") nextAnimMode = "draft";
      else if (orbitKind && nextAnimMode !== "draft") nextAnimMode = orbitKind;

      const base = battleLine(ch, st, act, lang);
      const rawLine = hfl ? hfl[0] : asks ? `${zh ? `${cName} 向你提问：` : `${cName} asks you:`} ${d.question.text}` : news ? news[0] : (base.detail ? `${base.text}  ${base.detail}` : base.text);
      const shownLine = draft ? draftInline : rawLine;
      const lineColor = hfl ? hfl[1] : draft ? "#ffd99a" : asks ? ASK : news ? news[1] : st === "blocked" ? t.blocked : doneAlert || st === "done" ? t.done : workFx ? mix(t.working, "#ffffff", 0.45) : t.muted;
      const cwd = term?.cwd ?? entry.cwd ?? "";
      const cwdStr = folder(cwd);
      const workLabel = actingLabel(act?.kind, lang) || (zh ? "行动中" : "Working");
      const draftTip = zh ? "✎ 当前窗口有未发送的消息" : "✎ Unsent draft in prompt";
      const bgColor = flashing
        ? "#3a240cf5"
        : hfl
          ? alpha(hfl[1], "18")
          : st === "blocked"
            ? "#2c0e1cf2"
            : workFx
              ? "#13294af2"
              : doneAlert
                ? "#0e2b24f2"
                : draft
                  ? "#2a1b0af0"
                  : alpha(t.surface, "e6");
      const borderCol = flashing
        ? (this.orbitPhase % 4 < 2 ? "#ffe066" : DRAFT_COLOR)
        : hfl
          ? hfl[1]
          : st === "blocked"
            ? t.blocked
            : workFx
              ? WORK_COLOR
              : doneAlert
                ? DONE_COLOR
                : draft
                  ? DRAFT_COLOR
                  : asks
                    ? ASK
                    : alpha(t.accent, "95");
      const badgeVisual = (workFx || doneAlert)
        ? div().id(`dk-av-${entry.terminal}`).relative().size(20).flex_none()
          .border(1).border_color(workFx ? WORK_COLOR : DONE_COLOR).bg(alpha(t.background, "cc")).overflow_hidden()
          .child(div().id(`dk-hop-${entry.terminal}`).absolute().left(1).top(workingHopOffset(this.orbitPhase)).size(16)
            .child(image(facePath(ch)).size(16)))
          .when(doneAlert, (el) => el.child(div().absolute().right(-1).top(-2).font_family(uiFont("Galmuri9", "★", nf)).text_size(8).line_height(1).text_color("#ffe066").child(doneSparkGlyph(this.orbitPhase))))
        : div().flex_none().size(8).bg(ch.color).border(1).border_color(alpha(t.background, ""));

      const inner = h_flex().id(`dock-pane-${entry.terminal}`).relative().w_full().h(DOCK_ROW_H).flex_none().pl(6).pr(4).gap(6).items_center().overflow_hidden()
        .bg(bgColor)
        .border(2).border_color(borderCol)
        .cursor_pointer().hover((s) => s.bg(alpha(t.surface, "fa")).border_color(t.accent))
        .tooltip(zh ? `点击展开 ${name}` : `Click to expand ${name}`)
        .on_click((_e, cx) => this.expandDockedEntry(entry, cx))
        .child(badgeVisual)
        .child(div().flex_none().font_family(uiFont("Galmuri11", cName, nf)).text_size(12).line_height(1.15).text_color(ch.color).child(cName))
        .when(Boolean(agentIcon), (el) => el.child(agentIcon.tint ? svg(agentIcon.path).size(14).flex_none().text_color(t.muted) : image(agentIcon.path).size(16).flex_none()))
        .child(div().flex_none().truncate().max_w(200).font_family(uiFont("Galmuri11", name, nf)).text_size(12).line_height(1.15).text_color(t.foreground).child(name))
        .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", shownLine, nf)).text_size(10).line_height(1.15).text_color(lineColor).child(shownLine))
        .child(div().flex_none().max_w(200).truncate().font_family(uiFont("Galmuri9", cwdStr, nf)).text_size(10).line_height(1.15).text_color(t.dim).child(cwdStr))
        .when(Boolean(draft), (el) => el.child(
          h_flex().id(`ddr-${entry.terminal}`).flex_none().h(18).px(4).gap(3).items_center()
            .border(1).border_color(flashing ? "#ffe066" : DRAFT_COLOR).bg("#2b1908ee")
            .tooltip(draftTip)
            .child(image(ICON("draft-usagi")).size(13).flex_none())
            .child(div().flex_none().font_family(uiFont("Galmuri9", draftLabel, nf)).text_size(9.5).line_height(1.1).font_semibold().text_color("#ffe066").child(draftLabel)),
        ))
        .when(Boolean(hfl), (el) => el.child(this.chip(t, `dhk-${entry.terminal}`, hfl[2], hfl[1], `${hk.hook} (${hk.event})${hk.detail ? `\n${hookDetailDisp(hk.detail, zh)}` : ""}`, nf)))
        .when(st === "blocked", (el) => el.child(this.chip(t, `dneed-${entry.terminal}`, zh ? "需要你" : "Needs you", t.blocked, zh ? "在此快捷回复 (求助!, Ctrl+Shift+H)" : "Answer it here (HELP!, Ctrl+Shift+H)", nf)
          .cursor_pointer().hover((s) => s.bg(alpha(t.blocked, "30")))
          .on_mouse_down("left", (_e, cx) => {
            cx.stop_propagation();
            if (!checking()) setShared("usagi.helpOpen", mergeHelpOpenState(shared("usagi.helpOpen"), { armUntil: Date.now() + 800, terminal: entry.terminal }));
          })
          .on_click((_e, cx) => {
            cx.stop_propagation();
            if (!checking()) setShared("usagi.helpOpen", mergeHelpOpenState(shared("usagi.helpOpen"), { open: true, terminal: entry.terminal, at: Date.now() }));
            const hookBlocked = Boolean(hk && (hk.status === "blocked" || hk.status === "error"));
            const vp = globalThis.window?.viewport_size?.();
            const z = currentZoom();
            const vw = vp?.width ? vp.width / z : 1440;
            const vh = vp?.height ? vp.height / z : 900;
            const width = hookBlocked ? 620 : Math.max(660, Math.min(860, Math.round(vw * 0.86)));
            const height = hookBlocked ? 470 : Math.max(520, Math.min(680, Math.round(vh * 0.86)));
            openOverlay({ mod: "usagi-help", kind: "dialog", width, height, frame: "none", props: { terminal: entry.terminal, ...(hookBlocked ? { hookOnly: true } : {}) } });
          })))
        .when(workFx, (el) => el.child(
          h_flex().id(`dwk-${entry.terminal}`).flex_none().h(17).px(5).gap(3).items_center()
            .border(1).border_color(WORK_COLOR).bg("#102948ee")
            .tooltip(zh ? `${cName} 正在后台工作 · 点击展开窗格` : `${cName} is working · click to expand`)
            .child(div().flex_none().font_family(uiFont("Galmuri9", "⚔", nf)).text_size(9.5).line_height(1.05).text_color("#ffe066").child(workingSparkGlyph(this.orbitPhase)))
            .child(div().flex_none().font_family(uiFont("Galmuri9", workLabel, nf)).text_size(9.5).line_height(1.1).font_semibold().text_color("#c8ebff").child(workLabel)),
        ))
        .when(asks, (el) => el.child(this.chip(t, `dask-${entry.terminal}`, zh ? "向你提问" : "Asks you", ASK, d.question.text, nf)))
        .when(doneAlert && !asks, (el) => el.child(
          h_flex().id(`ddn-${entry.terminal}`).flex_none().h(17).px(5).gap(3).items_center()
            .border(1).border_color(DONE_COLOR).bg("#0c2a21ee")
            .tooltip(zh ? "★ 任务已完成 · 点击展开并查看" : "★ Task completed · click to expand")
            .child(div().flex_none().font_family(uiFont("Galmuri9", "★", nf)).text_size(9).line_height(1.05).text_color("#ffe066").child(doneSparkGlyph(this.orbitPhase)))
            .child(div().flex_none().font_family(uiFont("Galmuri9", doneLabel, nf)).text_size(9.5).line_height(1.1).font_semibold().text_color("#b9fce1").child(doneLabel)),
        ))
        .when(!doneAlert && st === "done" && !asks, (el) => el.child(this.chip(t, `ddone-${entry.terminal}`, doneLabel, t.done, null, nf)))
        .when(!workFx && !doneAlert && st !== "blocked", (el) => el.child(this.chip(t, `dcol-${entry.terminal}`, collapsedLabel, t.accent, zh ? "点击展开窗格" : "Click to expand pane", nf)))
        .child(this.actionButton(t, `dock-exp-${entry.terminal}`, "pane-expand", (_e, cx) => this.expandDockedEntry(entry, cx), zh ? "展开窗格" : "Expand pane", true))
        .child(this.actionButton(t, `dock-cls-${entry.terminal}`, "close", () => this.closeDockedEntry(entry), zh ? "关闭" : "Close"));

      if (!orbitKind) return inner;
      return div().id(`dock-orbit-${entry.terminal}`).relative().w_full().h(DOCK_ROW_H).flex_none().overflow_hidden()
        .child(inner)
        .children(renderOrbitEls(this.dockW, this.orbitPhase, orbitKind, `dorb-${entry.terminal}`, DOCK_ROW_H));
    };

    const rows = items.map(dockRow);
    this.dockAnimMode = nextAnimMode;
    return v_flex().id("usagi-collapsed-dock").size_full().gap(DOCK_ROW_GAP)
      .when(items.length > 5, (el) => el.overflow_y_scrollbar())
      .on_size_change((size) => {
        const lw = size.width / currentZoom();
        if (Math.abs((this.dockW ?? -9) - lw) > 1) this.dockW = lw;
      })
      .children(rows);
  }

  stage(t, cx) {
    const f = focused();
    const allPanes = panes();
    const allAgents = agents();
    const allSpaces = spaces();
    const prefs = shared("usagi.prefs");
    const zh = prefs?.lang === "zh-CN";
    const nf = Boolean(prefs?.normalFont);
    const picks = shared("usagi.party") ?? {};
    const acts = shared("usagi.activity") ?? {};
    const rawDocked = dockedCollapsedList();
    const deedsMap = shared("usagi.deeds")?.terminals ?? null;
    const seenQuestions = shared("usagi.seenQuestions") ?? null;
    const settledHelp = shared("usagi.settledHelp") ?? null;
    this.syncCollapsedDock(cx, { f, allPanes, rawDocked });
    const tabId = f?.tab ?? null;
    const tab = allSpaces.flatMap((s) => s.tabs ?? []).find((x) => x.id === tabId) ?? null;
    const party = tabId ? tabParty(tabId, f?.pane ?? null, true, { allPanes, allAgents, prefs, picks, acts, rawDocked, settledHelp }) : [];
    const sceneId = sceneNow();
    const night = isNight();
    const W = this.stageWidth();
    const ms = Date.now();
    const pick = hash(tabId ?? "") + Math.floor(ms / SLOT_MS);
    for (const m of party) {
      if (m.st !== "working" || !m.anim) continue;
      const list = (this.seen.get(m.key) ?? []).filter((e) => ms - e.at < KIND_MS);
      const e = list.find((x) => x.kind === m.anim);
      if (e) e.at = ms;
      else list.push({ kind: m.anim, at: ms });
      this.seen.set(m.key, list);
    }
    if (this.seen.size > 16) {
      const activeKeys = new Set(party.map((m) => m.key));
      for (const [k, list] of this.seen) {
        if (!activeKeys.has(k) && list.every((e) => ms - e.at >= KIND_MS)) this.seen.delete(k);
      }
    }
    const kindsOf = (m) => {
      if (m.st !== "working") return [m.anim];
      const ks = (this.seen.get(m.key) ?? []).map((e) => e.kind);
      const real = ks.filter((k) => k !== "think");
      return (real.length ? real : ks).slice(-4);
    };
    const members = party.map((m) => {
      const d = deedsOf(m.terminal, deedsMap);
      const tests = d?.tests && ms - d.tests.at < 10 * 60000 ? d.tests : null;
      const loot = (d?.loot ?? []).filter((x) => ms - x.at < 30 * 60000);
      return { ...m, kinds: kindsOf(m), wounds: d?.wounds ?? 0, streak: d?.streak ?? 0, hit: d?.hit ?? null, tests,
        asks: (m.st === "done" || m.st === "idle") && questionUnseenOf(m.terminal, d, seenQuestions), q: d?.question?.text ?? null,
        lootName: loot[0] ? baseName(loot[0].path) : null, lootCount: loot.length };
    });
    const real = members.map((m) => [m.wounds > 0, m.streak >= 3, m.tests ? (m.tests.ok ? 1 : -1) : 0, m.asks && m.q, m.lootName]);
    const working = party.some((m) => m.st === "working");
    const ownAt = party.findIndex((m) => m.own);
    const lang = zh ? "zh-CN" : "en";
    const base = JSON.stringify([
      party.map((m) => (working ? [m.ch.id, m.st] : [m.ch.id, m.st, m.own])),
      working && party.length > 1 && ownAt >= 0,
      real, sceneId, night, W, pick, lang,
    ]);
    const full = JSON.stringify([base, members.map((m) => [m.kinds, m.summons ?? 0])]);
    if (!this.cache || this.cache.base !== base || (this.cache.full !== full && ms - this.cache.at >= REPLAN_MS)) {
      const job = { base, full, at: ms, args: party.length ? [members, sceneId, night, W, pick, lang] : null };
      this.cache = makePlan(job);
      if (!checking()) this.ensureStageLayers(this.cache.sparse, cx);
    }
    this.pending = (this.cache?.full ?? null) !== full;
    const sc = this.cache?.sc ?? null;
    const sparse = this.cache?.sparse ?? { len: 0, byStep: [], title: null, logNow: null, logBefore: null, mode: null };
    const ringX = working && sc?.mode === "battle" && Array.isArray(sc.heads) && party.length > 1 && ownAt >= 0 && sc.heads[ownAt] != null
      ? sc.heads[ownAt] - 11
      : null;
    const off = Math.round((STAGE.stripWidth - W) * (STAGE.anchor[sceneId] ?? 0.5));
    const rim = alpha(t.foreground, "60");
    const activeHk = latestActiveHook(ms, prefs);
    const cutinData = (() => {
      if (!activeHk) return null;
      const ag = allAgents.find((x) => x.address === activeHk.terminal);
      const pn = allPanes.find((x) => x.terminal === activeHk.terminal);
      const hkTab = ag?.tab ?? pn?.tab ?? null;
      const ch = character(ag ? picks[agentKey(ag, allAgents)] : picks[`agent:${activeHk.terminal}`] ?? (hkTab ? picks[`tab:${hkTab}`] : null)) ?? protagonistOf(prefs?.protagonist);
      const spObj = allSpaces.find((s) => (s.tabs ?? []).some((tb) => tb.id === hkTab));
      const where = [ag?.space_name || spObj?.name, ag?.tab_name || spObj?.tabs?.find((x) => x.id === hkTab)?.name].filter(Boolean).join(" · ");
      const cName = charName(ch, lang);
      const fl = hookFlash(cName, activeHk, zh);
      const color = fl[1];
      const bg = activeHk.status === "blocked" || activeHk.status === "error" ? "#1e0a16ec" : activeHk.status === "running" ? "#1b142aec" : "#0c1f24ec";
      const goHook = (_e, clickCx) => {
        this.expandTarget({ terminal: activeHk.terminal, pane: pn?.pane ?? ag?.pane ?? null }, clickCx);
      };
      const cutinTip = zh
        ? `点击跳转到触发 Hook 的小队窗口 (${cName}${where ? ` · ${where}` : ""})`
        : `Click to focus the SQUAD window that fired this hook (${cName}${where ? ` · ${where}` : ""})`;
      return { color, bg, cutinTip, goHook, face: facePath(ch), chColor: ch.color, chName: cName, badge: fl[2], where, text: fl[0], status: activeHk.status };
    })();
    const titleFallback = !sc
      ? (zh ? "当前暂无小队" : "No squad here")
      : sc.mode === "battle"
        ? (zh ? `讨伐战 · 对战 ${sc.foe}` : `TŌBATSU · vs ${sc.foe}`)
        : sc.mode === "victory"
          ? (zh ? "讨伐胜利！" : "VICTORY!")
          : sc.mode === "question"
            ? (zh ? "伙伴向你提问" : "A QUESTION FOR YOU")
            : (zh ? `营地 · ${night ? "夜晚" : "白昼"}` : `CAMP · ${night ? "night" : "day"}`);
    const titleColor = !sc ? t.dim : sc.mode === "battle" ? t.working : sc.mode === "victory" ? t.done : sc.mode === "question" ? ASK : t.muted;
    const news = members.map((m) => flash(charName(m.ch, lang), deedsOf(m.terminal, deedsMap), t, ms, zh)).find(Boolean) ?? null;
    this.newsShown = Boolean(news);
    const lead = protagonistOf(prefs?.protagonist);
    const emptyLogFallback = zh
      ? `${lead.cry} 打开一个终端即可集结吉伊卡哇小队。`
      : `${lead.cry} Open a terminal to assemble the Chiikawa squad.`;
    const doing = party.filter((m) => m.st === "working" || m.st === "blocked").map((m) =>
      `${charName(m.ch, lang)}${zh ? "：" : ": "}${m.st === "blocked" ? (zh ? "需要你处理" : "needs you") : actingLabel(m.anim, lang)}${m.act?.detail && m.st === "working" ? ` ${m.act.detail}` : ""}`).join("  ·  ");
    const subMeta = [tab ? tab.name : "", party.map((m) => charName(m.ch, lang)).join(" · ")].filter(Boolean).join("  —  ");
    const stText = (s) => (zh ? ({ working: "行动中", blocked: "需要你", done: "已完成", idle: "休息中" }[s] ?? "终端") : (s ?? "shell"));
    const tip = party.length ? party.map((m) => `${charName(m.ch, lang)}${m.own ? (zh ? " (当前焦点)" : " (focused pane)") : ""} · ${stText(m.st)}${m.act?.detail ? ` · ${m.act.detail}` : ""}`).join("\n") : "";

    if (this.canvas) {
      const stageSig = JSON.stringify([
        W, off, sceneId, rim, this.cache?.full ?? null, ringX, titleFallback, emptyLogFallback,
        titleColor, subMeta, news, doing, tip, nf,
        activeHk?.id ?? null, activeHk?.status ?? null, activeHk?.detail ?? null, LAYERS.size,
      ]);
      if (stageSig !== this.lastStageSig) {
        this.lastStageSig = stageSig;
        this.stageRev++;
      }
      STAGE_STATE.set(this.sid, {
        rev: this.stageRev,
        W, off, sceneId, rim, cutinData, sparse, ringX, titleFallback, emptyLogFallback, titleColor, subMeta, news, doing, tip, nf,
      });
      while (STAGE_STATE.size > 4) STAGE_STATE.delete(STAGE_STATE.keys().next().value);
      return div().id("usagi-stage-host").size_full().child(this.canvas);
    }

    // Checking / static fallback (renders step 0 directly with zero timers)
    const activeEntries = sparse.byStep[0] ?? [];
    const spriteEls = [];
    for (let i = 0; i < activeEntries.length; i++) {
      const { meta, glyph } = activeEntries[i];
      const box = div().id(`sp-${i}-${meta.key}`).absolute().left(meta.x * Z).top(meta.y * Z).w(meta.w * Z).h(GLYPH_H)
        .overflow_hidden().line_height(1).whitespace_nowrap();
      const drawn = drawStaticGlyph(box, meta.family, glyph, meta.text, meta.color ?? t.foreground, meta.size ?? 8, nf);
      if (drawn) spriteEls.push(drawn);
    }
    const cutin = renderCutin(cutinData, W, t, nf);
    const strip = div().id("stage-strip").relative().flex_none().w(W * Z).h(STAGE_H).overflow_hidden().border_r(2).border_color(rim)
      .child(image(`mods/usagi-party/scenes/${sceneId}.png`).absolute().left(-off * Z).top(0).w(STAGE.stripWidth * Z).h(STAGE_H))
      .children(spriteEls)
      .when(Boolean(cutin), (el) => el.child(cutin));
    const titleStr = sparse.title?.[0] ?? titleFallback;
    const nowStr = sparse.logNow?.[0] ?? emptyLogFallback;
    const beforeStr = sparse.logBefore?.[0] ?? "";
    const bottomStr = news ? news[0] : doing;
    return h_flex().id("usagi-stage").size_full().items_start().overflow_hidden().text_color(t.foreground)
      .child(strip)
      .child(v_flex().id("stage-log").flex_1().min_w(0).h(STAGE_H).px(10).py(2).gap(1).tooltip(tip)
        .child(h_flex().flex_none().w_full().min_w(0).h(17).gap(8).items_center()
          .child(div().flex_none().font_family(uiFont("Galmuri11", titleStr, nf)).text_size(12).line_height(1.15).text_color(titleColor).child(titleStr))
          .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", subMeta, nf)).text_size(10).line_height(1.15).text_color(t.dim).child(subMeta)))
        .child(div().flex_none().w_full().h(17).truncate().font_family(uiFont("Galmuri11", nowStr, nf)).text_size(12).line_height(1.15).text_color(t.foreground).child(nowStr))
        .child(div().flex_none().w_full().h(15).truncate().font_family(uiFont("Galmuri9", beforeStr, nf)).text_size(10).line_height(1.15).text_color(t.muted).child(beforeStr))
        .child(div().flex_none().w_full().h(15).truncate().font_family(uiFont("Galmuri9", bottomStr, nf)).text_size(10).line_height(1.15).text_color(news ? news[1] : t.dim).child(bottomStr)));
  }

  spacerView(t, cx) {
    const ownerPaneId = props()?.ownerPane ?? null;
    const ownerTerm = props()?.ownerTerminal ?? null;
    const zh = shared("usagi.prefs")?.lang === "zh-CN";
    const lang = zh ? "zh-CN" : "en";
    const livePanes = panes();
    const owner = ownerPaneId ? (livePanes.find((q) => q.pane === ownerPaneId) ?? null) : null;
    const inlineInfo = ownerPaneId ? (inlineCollapsedMap()[ownerPaneId] ?? null) : null;
    const spacerPaneId = props()?.pane ?? inlineInfo?.spacerPane ?? null;
    const party = owner?.tab ? tabParty(owner.tab, owner.pane) : [];
    const mine = party.find((m) => m.own) ?? null;
    const labelName = mine ? charName(mine.ch, lang) : (owner?.program?.name || owner?.title || (zh ? "已收起窗口" : "Collapsed pane"));
    const openLabel = zh ? "+ 在下方新建终端" : "+ New terminal below";
    const expandLabel = zh ? `▾ 展开 ${labelName}` : `▾ Expand ${labelName}`;
    const subText = zh ? `${labelName} 已收起在上方 · 可直接在下方打开新窗口` : `${labelName} collapsed above · open a new pane right below`;
    return v_flex().id(`usagi-spacer-${ownerPaneId ?? "x"}`).size_full().items_center().justify_center()
      .child(
        v_flex().px(16).py(12).gap(10).items_center()
          .bg(alpha(t.chrome, "b8")).border(1).border_color(alpha(t.border, "66"))
          .child(div().font_family(uiFont("Galmuri9", subText)).text_size(10).line_height(1.2).text_color(t.muted)
            .child(subText))
          .child(
            h_flex().gap(8).items_center()
              .child(
                div().id(`sp-new-${ownerPaneId ?? "x"}`).px(10).py(5).cursor_pointer()
                  .bg(alpha(t.accent, "24")).border(1).border_color(alpha(t.accent, "99"))
                  .hover((s) => s.bg(alpha(t.accent, "40")).border_color(t.accent))
                  .font_family(uiFont("Galmuri11", openLabel)).text_size(11).line_height(1.15).text_color(t.accent)
                  .on_click((_e, clickCx) => {
                    if (ownerPaneId && spacerPaneId) this.openTerminalInSpacer(ownerPaneId, spacerPaneId, clickCx ?? cx);
                  })
                  .child(openLabel),
              )
              .child(
                div().id(`sp-exp-${ownerPaneId ?? "x"}`).px(10).py(5).cursor_pointer()
                  .bg(alpha(t.surface, "cc")).border(1).border_color(alpha(t.border, "88"))
                  .hover((s) => s.bg(alpha(t.raised, "ee")).border_color(t.foreground))
                  .font_family(uiFont("Galmuri11", expandLabel)).text_size(11).line_height(1.15).text_color(t.foreground)
                  .on_click((_e, clickCx) => {
                    if (ownerPaneId) this.expandInlinePane(owner ?? { pane: ownerPaneId, terminal: ownerTerm }, clickCx ?? cx);
                  })
                  .child(expandLabel),
              ),
          ),
      );
  }

  render(cx) {
    const t = theme();
    if (props()?.spacer) return this.spacerView(t, cx);
    if (props()?.collapsedDock) return this.collapsedDock(t);
    if (props()?.stage) return this.stage(t, cx);
    const allPanes = panes();
    const p = allPanes.find((q) => q.pane === props()?.pane);
    return p ? this.header(t, p, allPanes) : div();
  }
}
