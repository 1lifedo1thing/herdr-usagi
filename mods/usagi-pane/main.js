// Usagi Pane: two views of the shown tab's Usagi/Chiikawa squad:
//   { "mod": "usagi-pane", "props": { "stage": true } }  76px live Tōbatsu battle stage + battle log
//   pane header ({ pane, terminal }): slim 28px header with character badge, 16x16 pixel CLI vendor logo (agentIconFor),
//       battle line + real chronicle flash/question, folder, account/model/MEM chip, HELP!/Asks you/Done, split/zoom/close hover buttons.
// Supports macOS and Linux (layered fonts via .ttf.layers.json + python3) and Windows (native COLRv0 + python).
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { panes, agents, props, run, theme, home, appHome, terminals, shared, setShared, settings, exec, checking, focused, spaces, layout, openOverlay, closeOverlay, readTextFile, nextCommand, window } from "herdr";
import { battleLine, partyFor, isHelpDialogOpenOrArmed, mergeHelpOpenState, isAgentPane, launched, modelName, ART, alpha, mix, actingLabel, LEGACY_SCENES, character, charName, protagonistOf, facePath, agentKey, layerFile, layered } from "./lib.js";
import { STAGE } from "./stage.js";
import { plan, glyphs, isNight, hash, MAX_PARTY, SLOT_MS } from "./plan.js";
import { agentIconFor } from "./agent-icons.js";
import {
  PANE_HEADER_H,
  ORBIT_STEPS,
  paneOrbitSegments,
  resolveCloseTargetPane,
  planCloseAction,
} from "./close-plan.js";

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
const STAGE_BATTLE_MS = 95;
const STAGE_CAMP_MS = 160;
const STAGE_BG_MS = 600;
const ORBIT_ACTIVE_MS = 400;
const ORBIT_IDLE_MS = 800;
const nextQuantumDelay = (q = STAGE_BATTLE_MS) => {
  const rem = Date.now() % q;
  const d = q - rem;
  return d < 18 ? d + q : d;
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
// Indexes ONLY the 3–8 non-blank items visible at each step `t`, draws static single-glyph layers
// with ZERO `.frames()` timers, and auto-pauses when backgrounded.
const STAGE_STATE = new Map();
let NEXT_SID = 0;

function buildSparsePlan(sc) {
  if (!sc) return { len: 0, byStep: [], stillItems: null, animated: false, title: null, logNow: null, logBefore: null, mode: null };
  const items = sc.items ?? [];
  if (sc.mode !== "battle") {
    const stillItems = [];
    let animated = false;
    for (const it of items) {
      const f = glyphs(it);
      if (!f.length) continue;
      if (f.length === 1 && (!f[0] || f[0] === " ")) continue;
      if (f.length > 1) animated = true;
      stillItems.push({
        meta: {
          key: it.key,
          x: it.x,
          y: it.y,
          w: it.w,
          family: it.family,
          text: Boolean(it.text),
          color: it.color ?? null,
          size: it.size ?? null,
          isRing: it.key === "ring",
        },
        frames: f,
        ms: Math.max(90, Number(it.ms) || 220),
      });
    }
    return {
      len: animated ? 2 : 1,
      byStep: [],
      stillItems,
      animated,
      title: sc.title ?? null,
      logNow: sc.log?.[0] ?? null,
      logBefore: sc.log?.[1] ?? null,
      mode: sc.mode ?? null,
    };
  }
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
    stillItems: null,
    animated: len > 1,
    title: sc.title ?? null,
    logNow: sc.log?.[0] ?? null,
    logBefore: sc.log?.[1] ?? null,
    mode: sc.mode ?? null,
  };
}

function sparseEntriesAt(sparse, step, elapsedMs = 0) {
  if (!sparse) return [];
  if (Array.isArray(sparse.stillItems)) {
    const out = [];
    for (const entry of sparse.stillItems) {
      const f = entry.frames;
      if (!f?.length) continue;
      const g = f.length === 1 ? f[0] : f[Math.floor(elapsedMs / entry.ms) % f.length];
      if (g && g !== " ") out.push({ meta: entry.meta, glyph: g });
    }
    return out;
  }
  const len = Math.max(1, sparse.len);
  return sparse.byStep[step % len] ?? [];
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
    this.elapsedMs = 0;
    this.lastRev = -1;
    this.alive = true;
    this.tickGen = 0;
    this.lastTickMs = Date.now();
    if (checking()) return;
    this.scheduleTick(cx);
  }
  scheduleTick(cx) {
    if (checking() || !this.alive) return;
    const gen = ++this.tickGen;
    const st = STAGE_STATE.get(this.sid);
    const win = window();
    const q = (win?.visible === false || win?.active === false)
      ? STAGE_BG_MS
      : st?.sparse?.mode === "battle"
        ? STAGE_BATTLE_MS
        : STAGE_CAMP_MS;
    cx.timer.after(nextQuantumDelay(q), (cx2) => {
      if (!this.alive || gen !== this.tickGen) return;
      this.onTick(cx2);
      this.scheduleTick(cx2);
    });
  }
  onTick(cx) {
    const st = STAGE_STATE.get(this.sid);
    if (!st) return;
    const revChanged = st.rev !== this.lastRev;
    if (!revChanged && !st.sparse.animated && st.sparse.len <= 1) return;
    const now = Date.now();
    const cadence = st.sparse.mode === "battle" ? STAGE_BATTLE_MS : STAGE_CAMP_MS;
    if (!revChanged && now - this.lastTickMs < cadence - 18) return;
    const win = window();
    if (win?.visible === false) return;
    if (revChanged) {
      this.lastRev = st.rev;
      this.lastTickMs = now;
      cx.notify();
      return;
    }
    if (win?.active === false) return;
    const dt = Math.min(400, Math.max(cadence, now - this.lastTickMs));
    this.lastTickMs = now;
    this.elapsedMs = (this.elapsedMs + dt) % 3600000;
    if (st.sparse.len > 1) this.step = (this.step + 1) % st.sparse.len;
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
    const activeEntries = sparseEntriesAt(sparse, step, this.elapsedMs);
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
const PANE_WIDTHS = Object.create(null);
const PANE_HEAD_BOXES = Object.create(null);
const CLOSING_PANES = new Map();
let LAYOUT_EPOCH = 1;
let LAST_POINTER = null;
let HOVERED_HEADER_PANE = null;

const isLegacySpacerPane = (q) => Boolean(q?.mod === "usagi-pane" && !q.terminal);

const currentZoom = () => {
  const z = Number(settings()?.zoom);
  return Number.isFinite(z) && z > 0 ? z : 1;
};

const pruneClosingPanes = (livePanesOpt = null) => {
  if (!CLOSING_PANES.size) return;
  const now = Date.now();
  const liveIds = new Set((livePanesOpt ?? panes()).map((q) => q.pane));
  for (const [id, at] of CLOSING_PANES) {
    if (now - at > 2500 || !liveIds.has(id)) CLOSING_PANES.delete(id);
  }
};

const safeClosePane = (paneId, livePanesOpt = null) => {
  if (!paneId || checking()) return false;
  const live = livePanesOpt ?? panes();
  pruneClosingPanes(live);
  if (CLOSING_PANES.has(paneId)) return false;
  if (!live.some((q) => q.pane === paneId)) return false;
  CLOSING_PANES.set(paneId, Date.now());
  LAYOUT_EPOCH++;
  run("pane.close", { pane: paneId });
  return true;
};

const recordElementBox = (paneId, e) => {
  if (!e?.position) return;
  const z = currentZoom();
  const px = e.position.x / z;
  const py = e.position.y / z;
  LAST_POINTER = { x: px, y: py, at: Date.now(), epoch: LAYOUT_EPOCH };
  if (!paneId || paneId === "__stage__" || !e.local_position || !e.bounds) return;
  const bw = e.bounds.width / z;
  const bh = e.bounds.height / z;
  if (!(bw > 0 && bh > 0)) return;
  PANE_HEAD_BOXES[paneId] = {
    left: px - e.local_position.x / z,
    top: py - e.local_position.y / z,
    width: bw,
    height: bh,
    epoch: LAYOUT_EPOCH,
    at: Date.now(),
  };
};

const recordPaneSize = (paneId, logicalW) => {
  if (!paneId || !Number.isFinite(logicalW) || logicalW <= 0) return;
  const prevW = PANE_WIDTHS[paneId];
  if (Number.isFinite(prevW) && Math.abs(prevW - logicalW) > 4) {
    LAYOUT_EPOCH++;
    delete PANE_HEAD_BOXES[paneId];
  }
  const keys = Object.keys(PANE_WIDTHS);
  if (keys.length > 48) {
    const live = new Set(panes().map((q) => q.pane));
    for (const k of keys) {
      if (!live.has(k)) {
        delete PANE_WIDTHS[k];
        delete PANE_HEAD_BOXES[k];
      }
    }
  }
  PANE_WIDTHS[paneId] = logicalW;
};

const mainWorkBottom = () => {
  const z = currentZoom();
  const vh = globalThis.window?.viewport_size?.()?.height;
  if (!Number.isFinite(vh) || vh <= 0) return null;
  const root = layout();
  const statusNode = find(root, "status");
  const statusH = statusNode && !statusNode.hidden ? (statusNode.size?.px ?? 28) + 8 : 0;
  return vh / z - 8 - statusH;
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

const tabParty = (tab, ownPane, snap = null) => {
  const allPanes = snap?.allPanes ?? panes();
  const tabPanes = allPanes.filter((q) => q.tab === tab && !isLegacySpacerPane(q));
  const allAgents = snap?.allAgents ?? agents();
  const prefs = snap?.prefs !== undefined ? snap.prefs : shared("usagi.prefs");
  const picks = snap?.picks ?? shared("usagi.party") ?? {};
  const acts = snap?.acts ?? shared("usagi.activity") ?? {};
  const settledHelp = snap?.settledHelp !== undefined ? snap.settledHelp : shared("usagi.settledHelp");
  return partyFor(tabPanes, allAgents, picks, acts, ownPane, MAX_PARTY, prefs?.protagonist, settledHelp);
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
    this.orbitPhase = 0;
    this.lastOrbitTick = 0;
    this.orbitActive = false;
    this.flashUntil = 0;
    this.alive = true;
    this.orbitGen = 0;
    this.lastStageSig = null;
    this.lastTabFullSig = null;
    this.myPaneId = props()?.pane ?? null;
    if (checking()) return;
    if (props()?.spacer || props()?.collapsedDock) return;
    if (props()?.stage) {
      this.sid = ++NEXT_SID;
      this.stageRev = 0;
      this.canvas = cx.new(StageCanvas, { sid: this.sid });
      this.loadedFams = new Set();
      this.size = null;
      // One-shot cleanup for any orphaned pre-v1.2.0 spacer panes or shared keys on hot-upgrade.
      for (const k of ["usagi.collapsedInline", "usagi.collapsedDocked", "usagi.expandRequest"]) {
        if (shared(k) != null) setShared(k, null);
      }
      for (const q of panes()) {
        if (isLegacySpacerPane(q)) safeClosePane(q.pane);
      }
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
      cx.spawn(async () => {
        for (;;) {
          const cmd = String(await nextCommand());
          if (cmd.endsWith("close-session")) {
            this.closeHoveredOrFocused("session");
          } else if (cmd.endsWith("close-pane")) {
            this.closeHoveredOrFocused("pane");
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
    // Zero-idle-CPU coalesced orbit clock for draftFlash aligned to Date.now() % 400:
    // pure-JS early return when idle (ZERO host FFI calls per tick!), pauses when window hidden.
    this.scheduleHeaderOrbit(cx);
  }

  scheduleHeaderOrbit(cx) {
    if (checking() || !this.alive) return;
    const gen = ++this.orbitGen;
    cx.timer.after(nextQuantumDelay(ORBIT_ACTIVE_MS), (cx2) => {
      if (!this.alive || gen !== this.orbitGen) return;
      const now = Date.now();
      const liveFlash = this.flashUntil > now;
      if (!liveFlash) {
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
    if (!usesSpriteLayers() || (!sparse?.byStep?.length && !sparse?.stillItems?.length)) return;
    const needed = new Set();
    const checkMeta = (meta) => {
      if (!meta?.text && meta?.family?.startsWith("UsagiDot") && !LAYERS.has(meta.family) && !this.loadedFams?.has(meta.family)) {
        needed.add(meta.family);
      }
    };
    for (const stepList of sparse.byStep ?? []) {
      for (const e of stepList) checkMeta(e.meta);
    }
    for (const e of sparse.stillItems ?? []) checkMeta(e.meta);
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
    if (this.myPaneId) {
      if (HOVERED_HEADER_PANE === this.myPaneId) HOVERED_HEADER_PANE = null;
      delete PANE_HEAD_BOXES[this.myPaneId];
    }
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

  actionButton(t, id, icon, onClick, tip) {
    return div().id(id).p(3).cursor_pointer()
      .text_color(t.dim)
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

  executeClosePlan(act, activeTab, spaceObj, f) {
    if (!act || act.kind === "noop") return;
    LAYOUT_EPOCH++;
    if (act.terminal) this.clearDoneBadge(act.terminal);
    if (act.kind === "close-pane") {
      safeClosePane(act.pane);
      return;
    }
    if (act.kind === "close-tab") {
      if (activeTab) run("tab.close", { id: activeTab });
      return;
    }
    if (act.kind === "replace-last-tab" && activeTab && spaceObj?.id) {
      const folderPath = spaceObj.folder || f?.cwd || undefined;
      run("tab.new", { space: spaceObj.id, ...(folderPath ? { folder: folderPath } : {}), focus: true });
      run("tab.close", { id: activeTab, confirmed: true });
    }
  }

  closeSpecificPane(p) {
    if (!p?.pane) return;
    const f = focused();
    const allSpaces = spaces();
    const activeTab = p.tab ?? f?.tab ?? null;
    if (!activeTab) return;
    const spaceObj = allSpaces.find((s) => (s.tabs ?? []).some((tb) => tb.id === activeTab)) ?? null;
    const tabPanes = panes().filter((q) => q.tab === activeTab);
    const act = planCloseAction({
      mode: "pane",
      targetPaneId: p.pane,
      tabPanes,
      spaceTabsCount: spaceObj?.tabs?.length ?? 1,
    });
    this.executeClosePlan(act, activeTab, spaceObj, f);
  }

  closeHoveredOrFocused(mode = "session") {
    // Never kill a background terminal if an interactive window-kind drawer or modal is open in front!
    const drawerOverlay = shared("usagi.usageDrawer.overlay");
    if (drawerOverlay) {
      closeOverlay(drawerOverlay);
      setShared("usagi.usageDrawer.overlay", null);
      return;
    }
    if (isHelpDialogOpenOrArmed(shared("usagi.helpOpen"))) {
      run("overlay.close");
      return;
    }
    const f = focused();
    const allSpaces = spaces();
    const activeSpace = (f?.space ? allSpaces.find((s) => s.id === f.space) : null) ?? allSpaces.find((s) => s.active) ?? null;
    const activeTab = f?.tab ?? activeSpace?.tabs?.find((tb) => tb.active)?.id ?? null;
    if (!activeTab) return;
    const tabPanes = panes().filter((q) => q.tab === activeTab);
    const realPanes = tabPanes.filter((q) => !isLegacySpacerPane(q));
    if (!realPanes.length) {
      if (mode === "session" && (activeSpace?.tabs?.length ?? 0) <= 1 && activeSpace?.id) {
        const folderPath = activeSpace.folder || f?.cwd || undefined;
        run("tab.new", { space: activeSpace.id, ...(folderPath ? { folder: folderPath } : {}), focus: true });
        run("tab.close", { id: activeTab, confirmed: true });
      } else {
        run("tab.close", { id: activeTab });
      }
      return;
    }
    // Zoomed pane covers the entire `#main` region, so while zoomed always target the zoomed pane!
    const zoomedPane = realPanes.find((q) => q.zoomed) ?? null;
    const targetPaneId = zoomedPane
      ? zoomedPane.pane
      : resolveCloseTargetPane({
          tabPanes,
          headerBoxes: PANE_HEAD_BOXES,
          layoutEpoch: LAYOUT_EPOCH,
          pointer: LAST_POINTER,
          hoveredHeaderPane: HOVERED_HEADER_PANE,
          mainBottom: mainWorkBottom(),
          focusedPaneId: f?.pane ?? null,
        });
    const act = planCloseAction({
      mode,
      targetPaneId,
      tabPanes,
      spaceTabsCount: activeSpace?.tabs?.length ?? 1,
    });
    this.executeClosePlan(act, activeTab, activeSpace, f);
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
    if (isLegacySpacerPane(p)) return div().id(`pane-head-sp-${p.pane}`).size_full();
    const allPanes = allPanesOpt ?? panes();
    const prefs = shared("usagi.prefs");
    const zh = prefs?.lang === "zh-CN";
    const nf = Boolean(prefs?.normalFont);
    const liveTerms = isAgentPane(p) ? terminals() : null;
    const party = tabParty(p.tab, p.pane, { allPanes, prefs, liveTerms });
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
    const doneLabel = zh ? "已完成" : "Done";
    const cwdStr = folder(p.cwd);
    const bgColor = flashing
      ? "#3a240cf5"
      : hfl
        ? alpha(hfl[1], "18")
        : draft
          ? "#2a1b0af0"
          : focusedHere
            ? alpha(t.surface, "f2")
            : alpha(t.chrome, "f0");
    const borderCol = flashing
      ? (this.orbitPhase % 4 < 2 ? "#ffe066" : DRAFT_COLOR)
      : hfl
        ? hfl[1]
        : draft
          ? DRAFT_COLOR
          : focusedHere
            ? t.accent
            : alpha(t.border, "80");

    const row = h_flex().id(`pane-head-${pane}`).relative().size_full().pl(6).pr(4).gap(6).items_center().overflow_hidden()
      .on_size_change((size) => {
        const lw = size.width / currentZoom();
        recordPaneSize(pane, lw);
        if (Math.abs((this.paneW ?? -9) - lw) > 1) this.paneW = lw;
      })
      .on_window_mouse_move((e) => recordElementBox(pane, e))
      .bg(bgColor)
      .when(flashing, (el) => el.border(2).border_color(borderCol))
      .when(!flashing && Boolean(draft), (el) => el.border(1).border_color(DRAFT_COLOR))
      .when(!flashing && !draft, (el) => el.border_b(2).border_color(borderCol))
      .text_size(12)
      .on_hover((hovered, cx) => {
        this.hovered = hovered;
        if (hovered) HOVERED_HEADER_PANE = pane;
        else if (HOVERED_HEADER_PANE === pane) HOVERED_HEADER_PANE = null;
        cx.notify();
      })
      .on_click(() => {
        this.clearDoneBadge(p.terminal);
        run("pane.focus", { pane });
      })
      .when(focusedHere, (el) => el.child(svg(ICON("cursor")).size(10).flex_none().text_color(t.accent)))
      .child(div().flex_none().size(8).bg(ch.color).border(1).border_color(alpha(t.background, "")))
      .child(div().flex_none().font_family(uiFont("Galmuri11", cName, nf)).line_height(1.15).text_color(ch.color).child(cName))
      .when(Boolean(agentIcon), (el) => el.child(agentIcon.tint ? svg(agentIcon.path).size(14).flex_none().text_color(t.muted) : image(agentIcon.path).size(16).flex_none()))
      .child(div().flex_none().truncate().max_w(200).font_family(uiFont("Galmuri11", name, nf)).line_height(1.15).text_color(t.foreground).child(name))
      .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", shownLine, nf)).text_size(10).line_height(1.15).text_color(lineColor)
        .tooltip(draft ? draftTip : (line.detail ? `${line.text}\n${line.detail}` : line.text))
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
      .when(asks, (el) => el.child(this.chip(t, `ask-${pane}`, zh ? "向你提问" : "Asks you", ASK, d.question.text, nf)))
      .when(st === "done" && !asks, (el) => el.child(this.chip(t, `done-${pane}`, doneLabel, t.done, null, nf)))
      .when(this.hovered, (el) => el
        .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }, zh ? "向右分屏" : "Split right"))
        .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }, zh ? "向下分屏" : "Split down"))
        .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }, p.zoomed ? (zh ? "还原大小" : "Restore size") : (zh ? "放大窗格" : "Zoom")))
        .child(this.actionButton(t, `ph-x-${pane}`, "close", () => this.closeSpecificPane(p), zh ? "关闭" : "Close")));

    if (!flashing) return row;
    return div().id(`pane-head-orbit-${pane}`).relative().size_full().overflow_hidden()
      .child(row)
      .children(renderOrbitEls(this.paneW, this.orbitPhase, "draft", `orb-${pane}`));
  }

  stageWidth() {
    const vw = globalThis.window?.viewport_size?.()?.width ?? 1600;
    const side = find(layout(), "sidebar")?.size?.px ?? 292;
    const work = vw - 16 - side - 8 - 4;
    return Math.max(200, Math.min(STAGE.stripWidth, Math.floor((work - LOG_W) / Z)));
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
    const deedsMap = shared("usagi.deeds")?.terminals ?? null;
    const unseenDone = shared("usagi.unseenDone") ?? null;
    const seenQuestions = shared("usagi.seenQuestions") ?? null;
    const settledHelp = shared("usagi.settledHelp") ?? null;
    const tabId = f?.tab ?? null;
    if (tabId) {
      const tabFullSig = `${tabId}:${allPanes.filter((q) => q.tab === tabId).map((q) => q.pane).join(",")}`;
      if (tabFullSig !== this.lastTabFullSig) {
        this.lastTabFullSig = tabFullSig;
        LAYOUT_EPOCH++;
      }
    }
    const tab = allSpaces.flatMap((s) => s.tabs ?? []).find((x) => x.id === tabId) ?? null;
    const rawParty = tabId ? tabParty(tabId, f?.pane ?? null, { allPanes, allAgents, prefs, picks, acts, settledHelp }) : [];
    // Once a finished terminal has already been viewed (`!unseenDoneOf`, or currently open & focused in an active window
    // even when `#sidebar` / `UsagiParty` is hidden) and has no unseen question, let its character genuinely rest in camp!
    const winNow = window();
    const winActiveNow = winNow?.active !== false && winNow?.visible !== false;
    const party = rawParty.map((m) => {
      if (m.st === "done") {
        const activelyViewingHere = Boolean(winActiveNow && m.own);
        if (activelyViewingHere && unseenDoneOf(m.terminal, unseenDone)) {
          this.clearDoneBadge(m.terminal);
        }
        if ((activelyViewingHere || !unseenDoneOf(m.terminal, unseenDone)) && !questionUnseenOf(m.terminal, deedsOf(m.terminal, deedsMap), seenQuestions)) {
          return { ...m, st: "idle", anim: "rest" };
        }
      }
      return m;
    });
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
      const goHook = () => {
        if (activeHk.terminal) this.clearDoneBadge(activeHk.terminal);
        if (ag) run("agent.focus", { terminal: activeHk.terminal });
        else if (pn) run("pane.focus", { pane: pn.pane });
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
      return div().id("usagi-stage-host").size_full()
        .on_window_mouse_move((e) => recordElementBox("__stage__", e))
        .child(this.canvas);
    }

    // Checking / static fallback (renders step 0 directly with zero timers)
    const activeEntries = sparseEntriesAt(sparse, 0, 0);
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

  render(cx) {
    const t = theme();
    if (props()?.spacer || props()?.collapsedDock) return div().size_full();
    if (props()?.stage) return this.stage(t, cx);
    const allPanes = panes();
    const p = allPanes.find((q) => q.pane === props()?.pane);
    return p ? this.header(t, p, allPanes) : div();
  }
}
