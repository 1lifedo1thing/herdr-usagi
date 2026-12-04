// Usagi Pane: two views of the shown tab's Usagi/Chiikawa squad:
//   { "mod": "usagi-pane", "props": { "stage": true } }  76px live Tōbatsu battle stage + battle log
//   pane header ({ pane, terminal }): slim 28px header with character badge, 16x16 pixel CLI vendor logo (agentIconFor),
//       battle line + real chronicle flash/question, folder, account/model/MEM chip, HELP!/Asks you/Done, hover buttons.
// Supports both macOS (layered fonts via .ttf.layers.json + python3) and Windows (native COLRv0 + python).
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { panes, agents, props, run, theme, home, appHome, terminals, shared, exec, checking, focused, spaces, layout, openOverlay, readTextFile, window } from "herdr";
import { battleLine, partyFor, isAgentPane, launched, modelName, ART, alpha, mix, ACTING, ROSTER, LEGACY_SCENES, character, protagonistOf, facePath, agentKey, layerFile, layered } from "./lib.js";
import { STAGE } from "./stage.js";
import { plan, glyphs, isNight, hash, MAX_PARTY, STEP, SLOT_MS } from "./plan.js";
import { agentIconFor } from "./agent-icons.js";

const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const platform = () => window()?.platform ?? (/^[A-Za-z]:[\\/]/.test(home()) ? "windows" : home().startsWith("/Users/") ? "macos" : "linux");
const PY = () => (platform() === "windows" ? "python" : "python3");
const Z = ART.scale;
const STAGE_H = STAGE.height * Z;
const GLYPH_H = STAGE.glyphHeight * Z;
const LOG_W = 300;
const KIND_MS = 5 * 60 * 1000;
const REPLAN_MS = 60 * 1000;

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
  if (platform() !== "macos") return false;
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
  // Never hoard 400-500 frame battle timelines in the global cache; only memoize short camp/card loops.
  if (list.length > 24) return layered(map, list);
  const key = `${family}|${ms}|${list.join("\u0001")}`;
  let stack = STACKS.get(key);
  if (!stack) {
    if (STACKS.size > 64) STACKS.clear();
    STACKS.set(key, (stack = layered(map, list)));
  }
  return stack;
}
function drawGlyphs(el, list, ms, stack) {
  if (!stack) return list.length > 1 ? el.frames(list, ms) : el.child(list[0] ?? "");
  return el.children(stack.map((l, i) => {
    const d = div().id(`l${i}`).absolute().left(0).top(0).whitespace_nowrap().text_color(l.color);
    return l.list.length > 1 ? d.frames(l.list, ms) : d.child(l.list[0] ?? "");
  }));
}

const STAGE_DATA = new Map();
let NEXT_SID = 0;

class StageSprite extends View {
  init(p) { this.sid = p?.sid ?? 0; this.idx = p?.idx ?? -1; this.cachedRaw = null; this.cachedStack = null; }
  update(p) { this.sid = p?.sid ?? 0; this.idx = p?.idx ?? -1; }
  close() { this.cachedRaw = null; this.cachedStack = null; }
  render() {
    const raw = STAGE_DATA.get(this.sid)?.[this.idx];
    if (!raw) { this.cachedRaw = null; this.cachedStack = null; return div(); }
    const list = glyphs(raw);
    const isMacDot = !raw.text && platform() === "macos" && raw.family?.startsWith("UsagiDot");
    let stack = null;
    if (!raw.text) {
      if (this.cachedRaw === raw && this.cachedStack) {
        stack = this.cachedStack;
      } else {
        stack = stackOf(raw.family, list, raw.ms);
        this.cachedRaw = raw;
        this.cachedStack = stack;
      }
    }
    if (isMacDot && !stack) return div();
    let el = div().id("sprite").absolute().left(raw.x * Z).top(raw.y * Z).w(raw.w * Z).h(GLYPH_H).overflow_hidden()
      .font_family(raw.family).text_size(raw.text ? raw.size * Z : GLYPH_H).line_height(1).whitespace_nowrap();
    if (raw.text) el = el.text_color(raw.color ?? "#ffd35a").font_semibold();
    return drawGlyphs(el, list, raw.ms, stack);
  }
}
const spriteItem = (it) => {
  const frames = glyphs(it);
  return {
    x: it.x, y: it.y, w: it.w, family: it.family, frames, ms: it.ms,
    text: Boolean(it.text), color: it.color ?? null, size: it.size ?? null,
    stack: it.text ? null : stackOf(it.family, frames, it.ms),
  };
};

const makePlan = (job) => {
  const sc = job.args ? plan(...job.args) : null;
  if (sc) sc.turns = null;
  return { base: job.base, full: job.full, at: job.at, sc };
};
const ASK = "#ffd35a";
const deedsOf = (terminal) => shared("usagi.deeds")?.terminals?.[terminal] ?? null;
function hookOf(terminal, now) {
  const prefs = shared("usagi.prefs");
  if (!terminal || prefs?.hookEffects === false || prefs?.hookPaneFlash === false) return null;
  const h = shared("usagi.hooks")?.active?.[terminal];
  return h && Number(h.until) > now ? h : null;
}
function latestActiveHook(now) {
  const prefs = shared("usagi.prefs");
  if (prefs?.hookEffects === false || prefs?.hookStageCutin === false) return null;
  let best = null;
  for (const h of Object.values(shared("usagi.hooks")?.active ?? {})) {
    if (h?.terminal && Number(h.until) > now && (!best || Number(h.at) >= Number(best.at))) best = h;
  }
  return best;
}
function hookFlash(name, h) {
  if (!h) return null;
  const zh = shared("usagi.prefs")?.lang === "zh-CN";
  if (h.status === "blocked" || h.status === "error") {
    return zh
      ? [`! HOOK 拦截! ${name} 被 ${h.hook} 拦下${h.detail ? `: ${short(h.detail, 36)}` : ""}`, "#ff6b7f", h.status === "error" ? "! 报错" : "! 拦截"]
      : [`! HOOK BLOCKED! ${name} stopped by ${h.hook}${h.detail ? `: ${short(h.detail, 36)}` : ""}`, "#ff6b7f", h.status === "error" ? "! ERR" : "! BLOCK"];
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

function flash(name, d, t, now) {
  if (!d) return null;
  const fresh = [];
  if (d.hit && now - d.hit.at < 30000) fresh.push([d.hit.at, `${name} takes a hit! ${d.hit.what === "edit" ? "An edit failed" : "Failed"}: ${short(d.hit.detail)}`, t.blocked]);
  if (d.tests && now - d.tests.at < 60000) {
    const n = d.tests.passed != null || d.tests.failed ? ` (${d.tests.passed ?? 0} passed${d.tests.failed ? `, ${d.tests.failed} failed` : ""})` : "";
    fresh.push([d.tests.at, d.tests.ok ? `ALL CLEAR! ${name}'s check passed${n}: ${short(d.tests.detail, 36)}` : `WOUNDED! ${name}'s check failed${n}: ${short(d.tests.detail, 36)}`, d.tests.ok ? t.done : t.blocked]);
  }
  const loot = (d.loot ?? [])[0];
  if (loot && now - loot.at < 60000) fresh.push([loot.at, `Loot dropped: ${baseName(loot.path)}`, "#ffc25c"]);
  fresh.sort((a, b) => b[0] - a[0]);
  return fresh[0] ? [fresh[0][1], fresh[0][2]] : null;
}
const sceneNow = () => {
  const raw = shared("usagi.scene");
  const s = LEGACY_SCENES[raw] ?? raw;
  return STAGE.scenes[s] ? s : "starry-meadow";
};
const tabParty = (tab, ownPane) => partyFor(panes().filter((q) => q.tab === tab), agents(), shared("usagi.party") ?? {},
  shared("usagi.activity") ?? {}, ownPane, MAX_PARTY, shared("usagi.prefs")?.protagonist);

export default class UsagiPane extends View {
  init(_props, cx) {
    this.hovered = false;
    this.found = null;
    this.asking = false;
    this.cache = null;
    this.seen = new Map();
    this.pending = false;
    this.want = null;
    this.timed = false;
    if (checking()) return;
    if (props()?.stage) {
      this.sid = ++NEXT_SID;
      this.pool = [];
      this.slots = [];
      STAGE_DATA.set(this.sid, this.slots);
      while (STAGE_DATA.size > 4) STAGE_DATA.delete(STAGE_DATA.keys().next().value);
      this.feeding = 0;
      this.ringX = null;
      this.timed = true;
      cx.timer.every(150, (cx) => {
        const job = this.want;
        if (job) {
          this.want = null;
          this.ringX = null;
          this.cache = makePlan(job);
          this.feed(cx);
          cx.notify();
          return;
        }
        if (this.ringX != null && this.slots[0]?.key === "ring" && this.pool[0] && this.slots[0].x !== this.ringX) {
          this.slots[0] = { ...this.slots[0], x: this.ringX };
          cx.notify(this.pool[0]);
        }
      });
      this.size = null;
      cx.timer.every(2000, (cx) => {
        const w = globalThis.window?.viewport_size?.()?.width ?? null;
        const slot = Math.floor(Date.now() / SLOT_MS);
        const due = this.pending && Date.now() - (this.cache?.at ?? 0) >= REPLAN_MS;
        if (due || this.newsShown || w !== this.size?.w || slot !== this.size?.slot || isNight() !== this.size?.night) {
          this.size = { w, slot, night: isNight() };
          cx.notify();
        }
      });
      return;
    }
    cx.spawn(async (cx) => this.check(cx));
    cx.timer.every(3000, (cx) => {
      if (this.newsShown) cx.notify();
      this.check(cx);
    });
  }

  feed(cx) {
    const items = this.cache?.sc?.items ?? [];
    const needed = [...new Set(items.filter((it) => !it.text && it.family?.startsWith("UsagiDot")).map((it) => it.family))];
    STAGE_DATA.delete(this.sid);
    STAGE_DATA.set(this.sid, this.slots);
    while (STAGE_DATA.size > 4) STAGE_DATA.delete(STAGE_DATA.keys().next().value);
    const oldLen = this.pool.length;
    if (oldLen > items.length) {
      const excess = this.pool.splice(items.length);
      cx.timer.after(100, () => {
        for (const e of excess) {
          try { e.release(); } catch {}
        }
      });
    }
    while (this.pool.length < items.length) {
      this.pool.push(cx.new(StageSprite, { sid: this.sid, idx: this.pool.length }));
    }
    this.slots.length = items.length;
    this.slots.fill(null);
    const clearCount = Math.min(oldLen, items.length);
    for (let i = 0; i < clearCount; i++) cx.notify(this.pool[i]);
    const runId = ++this.feeding;
    cx.spawn(async (cx) => {
      if (needed.length) await loadLayers(needed);
      if (runId !== this.feeding) return;
      const batch = items.length > 24 ? 4 : items.length;
      for (let i = 0; i < items.length; i++) {
        if (runId !== this.feeding) return;
        const item = i === 0 && items[0]?.key === "ring" && this.ringX != null && items[0].x !== this.ringX
          ? { ...items[0], x: this.ringX }
          : items[i];
        this.slots[i] = item;
        cx.notify(this.pool[i]);
        const heavy = (item.frames?.length ?? 0) > 120 && !item.text;
        if (i + 1 < items.length && (heavy || (batch < items.length && (i + 1) % batch === 0))) {
          await cx.sleep(16);
        }
      }
      if (runId === this.feeding && this.cache?.sc) this.cache.sc.items = null;
    });
  }

  close() {
    this.feeding++;
    if (this.pool) {
      for (const e of this.pool) {
        try { e.release(); } catch {}
      }
      this.pool.length = 0;
    }
    if (this.slots) this.slots.length = 0;
    if (this.sid != null) STAGE_DATA.delete(this.sid);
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
    return div().id(id).p(3).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.accent)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); run(command, args); })
      .child(svg(ICON(icon)).size(13));
  }

  chip(t, id, text, color, tip) {
    return div().id(id).flex_none().px(5).h(16).flex().items_center().border(1).border_color(color)
      .font_family("Galmuri9").text_size(10).text_color(color).when(Boolean(tip), (el) => el.tooltip(tip)).child(text);
  }

  account(t, p) {
    if (!isAgentPane(p)) return null;
    const key = `${p.terminal}|${p.app ?? p.program?.key}`;
    const found = this.found?.key === key ? this.found : null;
    const start = launched(terminals().find((k) => k.address === p.terminal)?.argv) ?? (found?.account ? { account: found.account, model: found.model } : null);
    if (!start) {
      const why = found?.error ? `Started by hand in a shell, so its account couldn't be read.\n(${found.error})` : "Checking account…";
      return this.chip(t, `pa-${p.pane}`, "account ?", t.dim, why);
    }
    const info = (shared(start.account.startsWith("codex") ? "sessions.codex" : "sessions.claude")?.accounts ?? []).find((a) => a.name === start.account);
    const usage = shared("usage.accounts")?.[start.account];
    const model = start.model ?? (start.account.startsWith("claude") ? info?.model : null);
    const used = usage?.used;
    const level = used == null ? t.dim : used >= 90 ? t.blocked : used >= 70 ? t.working : t.muted;
    const c = deedsOf(p.terminal)?.context;
    const memLeft = c ? Math.max(0, 100 - c.pct) : null;
    const parts = [start.account, modelName(model), used != null ? `${usage.window ?? "weekly"} ${used}%` : null,
      memLeft != null && memLeft <= 30 ? `MEM ${memLeft}%` : null].filter(Boolean);
    const tip = [
      `Account: ${start.account}${usage?.login || info?.email ? ` · ${usage?.login || info?.email}` : ""}`,
      model ? `Model: ${model}` : "Model: the one saved with the task",
      used != null ? `${usage.window ?? "weekly"} usage: ${used}%` : null,
      c ? `MEM (context): ${Math.round(c.used / 1000)}k of ${Math.round(c.full / 1000)}k used · ${memLeft}% left` : null,
      usage?.warning ? `⚠ ${usage.warning}` : null,
    ].filter(Boolean).join("\n");
    return this.chip(t, `pa-${p.pane}`, parts.join(" · "), usage?.warning ? t.working : memLeft != null && memLeft <= 15 ? t.blocked : level, tip);
  }

  header(t, p) {
    const party = tabParty(p.tab, p.pane);
    const mine = party.find((m) => m.own) ?? party[0];
    const pane = p.pane;
    if (!mine) return div().id(`pane-head-${pane}`).size_full().bg(alpha(t.chrome, "f0"));
    const { ch, st, act } = mine;
    const d = deedsOf(p.terminal);
    const now = Date.now();
    const hk = hookOf(p.terminal, now);
    const hfl = hookFlash(ch.name, hk);
    const asks = Boolean(d?.question) && (st === "done" || st === "idle");
    const news = hfl ? [hfl[0], hfl[1]] : flash(ch.name, d, t, now);
    this.newsShown = Boolean(news);
    const base = battleLine(ch, st, act);
    const line = hfl ? { ...base, text: hfl[0], detail: null } : asks ? { ...base, text: `${ch.name} asks you:`, detail: d.question.text } : news ? { ...base, text: news[0], detail: null } : base;
    const name = ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell";
    const agentIcon = agentIconFor(p);
    const focusedHere = p.focused;
    const chip = this.account(t, p);
    const lineColor = hfl ? hfl[1] : asks ? ASK : news ? news[1] : st === "blocked" ? t.blocked : st === "done" ? t.done : st === "working" ? mix(t.working, "#ffffff", 0.45) : t.muted;
    return h_flex().id(`pane-head-${pane}`).size_full().pl(6).pr(4).gap(6).items_center()
      .bg(hfl ? alpha(hfl[1], "18") : focusedHere ? alpha(t.surface, "f2") : alpha(t.chrome, "f0"))
      .border_b(2).border_color(hfl ? hfl[1] : focusedHere ? t.accent : alpha(t.border, "80")).text_size(12)
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      .when(focusedHere, (el) => el.child(svg(ICON("cursor")).size(10).flex_none().text_color(t.accent)))
      .child(div().flex_none().size(8).bg(ch.color).border(1).border_color(alpha(t.background, "")))
      .child(div().flex_none().text_color(ch.color).child(ch.name))
      .when(Boolean(agentIcon), (el) => el.child(agentIcon.tint ? svg(agentIcon.path).size(14).flex_none().text_color(t.muted) : image(agentIcon.path).size(16).flex_none()))
      .child(div().flex_none().truncate().max_w(200).text_color(t.foreground).child(name))
      .child(div().flex_1().min_w(0).truncate().font_family("Galmuri9").text_size(10).text_color(lineColor)
        .tooltip(line.detail ? `${line.text}\n${line.detail}` : line.text)
        .child(line.detail ? `${line.text}  ${line.detail}` : line.text))
      .child(div().flex_none().max_w(220).truncate().font_family("Galmuri9").text_size(10).text_color(t.dim).child(folder(p.cwd)))
      .when(Boolean(hfl), (el) => el.child(this.chip(t, `hk-${pane}`, hfl[2], hfl[1], `${hk.hook} (${hk.event})${hk.detail ? `\n${hk.detail}` : ""}`)))
      .when(Boolean(chip), (el) => el.child(chip))
      .when(st === "blocked", (el) => el.child(this.chip(t, `need-${pane}`, "Needs you", t.blocked, "Answer it here (HELP!, Ctrl+Shift+H)")
        .cursor_pointer().hover((s) => s.bg(alpha(t.blocked, "30")))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          openOverlay({ mod: "usagi-help", kind: "dialog", width: 620, height: 470, frame: "none", props: { terminal: p.terminal } });
        })))
      .when(asks, (el) => el.child(this.chip(t, `ask-${pane}`, "Asks you", ASK, d.question.text)))
      .when(st === "done" && !asks, (el) => el.child(this.chip(t, `done-${pane}`, "Done", t.done)))
      .when(this.hovered, (el) => el
        .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }, "Split right"))
        .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }, "Split down"))
        .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }, p.zoomed ? "Restore size" : "Zoom"))
        .child(this.button(t, `ph-x-${pane}`, "close", "pane.close", { pane }, "Close")));
  }

  stageWidth() {
    const vw = globalThis.window?.viewport_size?.()?.width ?? 1600;
    const side = find(layout(), "sidebar")?.size?.px ?? 292;
    const work = vw - 16 - side - 8 - 4;
    return Math.max(200, Math.min(STAGE.stripWidth, Math.floor((work - LOG_W) / Z)));
  }

  stage(t, cx) {
    const f = focused();
    const tabId = f?.tab ?? null;
    const tab = spaces().flatMap((s) => s.tabs ?? []).find((x) => x.id === tabId) ?? null;
    const party = tabId ? tabParty(tabId, f?.pane ?? null) : [];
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
      const d = deedsOf(m.terminal);
      const tests = d?.tests && ms - d.tests.at < 10 * 60000 ? d.tests : null;
      const loot = (d?.loot ?? []).filter((x) => ms - x.at < 30 * 60000);
      return { ...m, kinds: kindsOf(m), wounds: d?.wounds ?? 0, streak: d?.streak ?? 0, hit: d?.hit ?? null, tests,
        asks: Boolean(d?.question) && (m.st === "done" || m.st === "idle"), q: d?.question?.text ?? null,
        lootName: loot[0] ? baseName(loot[0].path) : null, lootCount: loot.length };
    });
    const real = members.map((m) => [m.wounds > 0, m.streak >= 3, m.tests ? (m.tests.ok ? 1 : -1) : 0, m.asks && m.q, m.lootName]);
    const working = party.some((m) => m.st === "working");
    const ownAt = party.findIndex((m) => m.own);
    const base = JSON.stringify([
      party.map((m) => (working ? [m.ch.id, m.st] : [m.ch.id, m.st, m.own])),
      working && party.length > 1 && ownAt >= 0,
      real, sceneId, night, W, pick,
    ]);
    const full = JSON.stringify([base, members.map((m) => [m.kinds, m.summons ?? 0])]);
    if (!this.cache || this.cache.base !== base || (this.cache.full !== full && ms - this.cache.at >= REPLAN_MS)) {
      const job = { base, full, at: ms, args: party.length ? [members, sceneId, night, W, pick] : null };
      if (this.timed) this.want = job;
      else this.cache = makePlan(job);
    }
    this.pending = (this.cache?.full ?? null) !== full;
    const sc = this.cache?.sc ?? null;
    if (this.timed) {
      this.ringX = !this.want && working && sc?.mode === "battle" && Array.isArray(sc.heads) && party.length > 1 && ownAt >= 0 && sc.heads[ownAt] != null
        ? sc.heads[ownAt] - 11
        : null;
    }
    const off = Math.round((STAGE.stripWidth - W) * (STAGE.anchor[sceneId] ?? 0.5));
    const rim = alpha(t.foreground, "60");
    const activeHk = latestActiveHook(ms);
    const cutin = (() => {
      if (!activeHk) return null;
      const allA = agents();
      const allP = panes();
      const ag = allA.find((x) => x.address === activeHk.terminal);
      const pn = allP.find((x) => x.terminal === activeHk.terminal);
      const hkTab = ag?.tab ?? pn?.tab ?? null;
      const picks = shared("usagi.party") ?? {};
      const ch = character(ag ? picks[agentKey(ag, allA)] : picks[`agent:${activeHk.terminal}`] ?? (hkTab ? picks[`tab:${hkTab}`] : null)) ?? protagonistOf(shared("usagi.prefs")?.protagonist);
      const spObj = spaces().find((s) => (s.tabs ?? []).some((tb) => tb.id === hkTab));
      const where = [ag?.space_name || spObj?.name, ag?.tab_name || spObj?.tabs?.find((x) => x.id === hkTab)?.name].filter(Boolean).join(" · ");
      const fl = hookFlash(ch.name, activeHk);
      const color = fl[1];
      const bg = activeHk.status === "blocked" || activeHk.status === "error" ? "#1e0a16ec" : activeHk.status === "running" ? "#1b142aec" : "#0c1f24ec";
      const goHook = () => {
        if (ag) run("agent.focus", { terminal: ag.address });
        else if (pn) run("pane.focus", { pane: pn.pane });
      };
      const zh = shared("usagi.prefs")?.lang === "zh-CN";
      const cutinTip = zh
        ? `点击跳转到触发 Hook 的 SQUAD 窗口 (${ch.name}${where ? ` · ${where}` : ""})`
        : `Click to focus the SQUAD window that fired this hook (${ch.name}${where ? ` · ${where}` : ""})`;
      return h_flex().id("stage-hook-cutin").absolute().left(10).top(14).max_w(Math.max(220, W * Z - 20)).h(44).px(8).gap(8).items_center()
        .bg(bg).border(2).border_color(color).cursor_pointer().hover((s) => s.bg(alpha(color, "28")))
        .tooltip(cutinTip)
        .on_click(goHook)
        .child(div().id("cutin-face").relative().size(30).flex_none().border(2).border_color(ch.color)
          .when(activeHk.status === "blocked" || activeHk.status === "error", (el) => el.loop("left", { from: -2, to: 2, period: 120 }))
          .when(activeHk.status === "running", (el) => el.loop("top", { from: -2, to: 1, period: 220 }))
          .child(image(facePath(ch)).size(26)))
        .child(v_flex().flex_1().min_w(0).gap(1).overflow_hidden()
          .child(h_flex().w_full().min_w(0).gap(5).items_center()
            .child(div().flex_none().px(4).h(13).flex().items_center().bg(color).text_color("#141020").font_family("Galmuri9").text_size(9).child(fl[2]))
            .child(div().flex_none().font_family("Galmuri9").text_size(10).text_color(ch.color).child(ch.name))
            .when(Boolean(where), (el) => el.child(div().flex_1().min_w(0).truncate().font_family("Galmuri9").text_size(9).text_color(t.muted).child(`(${where})`))))
          .child(div().w_full().min_w(0).truncate().font_family("Galmuri9").text_size(10).text_color(color).child(fl[0])));
    })();
    const strip = div().id("stage-strip").relative().flex_none().w(W * Z).h(STAGE_H).overflow_hidden().border_r(2).border_color(rim)
      .child(image(`mods/usagi-party/scenes/${sceneId}.png`).absolute().left(-off * Z).top(0).w(STAGE.stripWidth * Z).h(STAGE_H))
      .map((el) => (this.pool ? el.children(this.pool) : el.children((sc?.items ?? []).map((item) => {
        const it = spriteItem(item);
        if (!it.text && platform() === "macos" && it.family?.startsWith("UsagiDot") && !it.stack) return div().id(`st-${item.key}`);
        let box = div().id(`st-${item.key}`).absolute().left(it.x * Z).top(it.y * Z).w(it.w * Z).h(GLYPH_H).overflow_hidden()
          .font_family(it.family).text_size(it.text ? it.size * Z : GLYPH_H).line_height(1).whitespace_nowrap();
        if (it.text) box = box.text_color(it.color ?? t.foreground).font_semibold();
        return drawGlyphs(box, it.frames, it.ms, it.stack);
      }))))
      .when(Boolean(cutin), (el) => el.child(cutin));
    const title = !sc ? "No squad here" : sc.mode === "battle" ? `TŌBATSU · vs ${sc.foe}` : sc.mode === "victory" ? "VICTORY!"
      : sc.mode === "question" ? "A QUESTION FOR YOU" : `CAMP · ${night ? "night" : "day"}`;
    const color = !sc ? t.dim : sc.mode === "battle" ? t.working : sc.mode === "victory" ? t.done : sc.mode === "question" ? ASK : t.muted;
    const news = members.map((m) => flash(m.ch.name, deedsOf(m.terminal), t, ms)).find(Boolean) ?? null;
    this.newsShown = Boolean(news);
    const lead = protagonistOf(shared("usagi.prefs")?.protagonist);
    const [now, before] = sc?.log ?? [[`${lead.cry} Open a terminal to assemble the Chiikawa squad.`], [""]];
    const text = (id, list, el) => (list.length > 1 ? el.id(id).frames(list, STEP) : el.id(id).child(list[0] ?? ""));
    const doing = party.filter((m) => m.st === "working" || m.st === "blocked").map((m) =>
      `${m.ch.name}: ${m.st === "blocked" ? "needs you" : ACTING[m.anim] ?? "Acting"}${m.act?.detail && m.st === "working" ? ` ${m.act.detail}` : ""}`);
    const tip = party.length ? party.map((m) => `${m.ch.name}${m.own ? " (focused pane)" : ""} · ${m.st ?? "shell"}${m.act?.detail ? ` · ${m.act.detail}` : ""}`).join("\n") : "";
    return h_flex().id("usagi-stage").size_full().items_start().overflow_hidden().text_color(t.foreground)
      .child(strip)
      .child(v_flex().id("stage-log").flex_1().min_w(0).h(STAGE_H).px(10).py(2).gap(1).tooltip(tip)
        .child(h_flex().flex_none().w_full().min_w(0).h(17).gap(8).items_center()
          .child(sc?.title ? text("log-title", sc.title, div().flex_none().text_size(12).text_color(color))
            : div().flex_none().text_size(12).text_color(color).child(title))
          .child(div().flex_1().min_w(0).truncate().font_family("Galmuri9").text_size(10).text_color(t.dim)
            .child([tab ? tab.name : "", party.map((m) => m.ch.name).join(" · ")].filter(Boolean).join("  —  "))))
        .child(text("log-now", now, div().flex_none().w_full().h(17).truncate().text_size(12).text_color(t.foreground)))
        .child(text("log-before", before, div().flex_none().w_full().h(15).truncate().font_family("Galmuri9").text_size(10).text_color(t.muted)))
        .child(div().flex_none().w_full().h(15).truncate().font_family("Galmuri9").text_size(10).text_color(news ? news[1] : t.dim)
          .child(news ? news[0] : doing.join("  ·  "))));
  }

  render(cx) {
    const t = theme();
    if (props()?.stage) return this.stage(t, cx);
    const p = this.me();
    return p ? this.header(t, p) : div();
  }
}
