// Usagi Party: each of agents() as an 18-character Nagano-accurate HD Usagi/Chiikawa squad member.
// Synced with CHO-kr/frieren:main (MEM gauge, INN /compact, Asks you ?, real outcome chips HIT/CLEAR/WOUNDED/RAGE,
// HELP! dialog, Journey Log quill) + dual-platform macOS (layered fonts + python3) and Windows (COLRv0 + python).
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, panes, spaces, terminals, focused, appHome, home, readTextFile, exec, hc, run, nextCommand, setAgentOrder, theme, settings, shared, setShared, layout, checking, openOverlay, window } from "herdr";
import { FONT_VERSION, character, charName, charRole, protagonistOf, groupOf, facePath, familyOf, frames, battleLine, classify, screenStatus, detectScreenHook, hasPendingScreenConfirmation, isHelpDialogOpenOrArmed, mergeHelpOpenState, reconcileSettledHelp, effectiveAgentStatus, isAgentPane, entriesFor, agentKey, canCommitParty, settle, launched, modelName, cleanText, gauges, ART, alpha, backdrop, actingLabel, layerFile, layered } from "./lib.js";
import { agentIconFor, displayNameFor } from "./agent-icons.js";
import { detectUnsentDraft, summarizeDrafts, flashTargetsForAgent, pickNextDraftAgent, shouldExpandSquadCard, applySingleDraftUpdate, pruneFlashTargets, nextFocusedProbeDelayMs, shouldAcceptDraftProbe, mergeDraftResultsWithSeq, idleAgentScanSig, shouldScanIdleAgent } from "./draft.js";
import { DONE_FLOW_STEPS, reconcileUnseenDone, markDoneViewed, applyExternalDoneDismissals, mergeCarriedActivity, reconcileSeenQuestions, markQuestionSeen, isQuestionUnseen, flowingBorderGeometry, completionSparkleGlyph, completionHopOffset } from "./completion.js";

const HOME = appHome();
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
const usesSpriteLayers = () => ["macos", "linux"].includes(platform());
const isHermes = (a) => a?.app === "hermes" || (!a?.app && a?.program?.key === "hermes");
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
const PARTY_QUANTUM_MS = 400;
const nextQuantumDelay = (q = PARTY_QUANTUM_MS) => {
  const rem = Date.now() % q;
  const d = q - rem;
  return d < 25 ? d + q : d;
};
const JOBS_FILE = `${HOME}/mods/usagi-party/jobs.json`;
const WHO = `${HOME}/mods/pane-account/who.py`;
const DATA = () => platform() === "windows" ? `${home()}/AppData/Local/herdr-sessions`
  : platform() === "macos" ? `${home()}/Library/Caches/herdr-sessions`
    : `${home()}/.local/share/herdr-sessions`;
const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const STATUS_EN = { working: "Acting", blocked: "Needs help", done: "Done", idle: "Resting", asks: "Asks you" };
const STATUS_ZH = { working: "行动中", blocked: "需要帮助", done: "已完成", idle: "休息中", asks: "向你提问" };
const statusTextFor = (st, zh) => (zh ? (STATUS_ZH[st] ?? (st ? st : "终端")) : (STATUS_EN[st] ?? (st ? st : "Shell")));
const ORDER = { blocked: 0, hook: 1, asks: 2, working: 2, done: 3 };
const ASK = "#ffd35a";
const DRAFT_COLOR = "#ffb347";
const DONE_COLOR = "#6ee7b7";
const DRAFT_FLASH_MS = 3800;
const MEM = "#c49bff";
const kTok = (n) => (n >= 1000000 ? `${(n / 1000000).toFixed(n % 1000000 ? 1 : 0)}M` : `${Math.round(n / 1000)}k`);
const deedsOf = (address, deedsMap = undefined) => (deedsMap !== undefined ? (deedsMap?.[address] ?? null) : (shared("usagi.deeds")?.terminals?.[address] ?? null));
const asks = (a, d, seenQuestions = undefined) => (a.status === "done" || a.status === "idle")
  && isQuestionUnseen(a.address, d, seenQuestions !== undefined ? seenQuestions : shared("usagi.seenQuestions"));

const isZh = () => shared("usagi.prefs")?.lang === "zh-CN";
const FX_FAMILY = `UsagiDot${FONT_VERSION} Fx`;
const HOOK_FX = {
  blocked: {
    anim: "hurt", color: "#ff6b7f", glow: "#ff3b5c42", bg: "#1e0a16e6",
    chip: (zh) => (zh ? "! 被拦截" : "! BLOCKED"),
    banner: (zh) => (zh ? ["! Hook 拦截!", "⚡ 已拦下!"] : ["! HOOK HIT!", "! BLOCKED!"]),
    pop: ["HAA?!", "!!"],
    status: (zh) => (zh ? "被拦截!" : "Blocked!"),
    shake: "x",
    fxLayer: { cps: [57675, 57676, 57677], w: 44, x: -8, y: 0, ms: 150 },
    wordLayer: { cps: [57588, 57589, 57590, 57591], w: 19, x: 18, y: -2, ms: 160 },
    line: (h, zh) => (zh
      ? `Haa?! ${h.hook} 拦截了!${h.detail ? ` · ${hookDetailDisp(h.detail, true)}` : ""}`
      : `Haa?! ${h.hook} blocked!${h.detail ? ` · ${h.detail}` : ""}`),
  },
  error: {
    anim: "hurt", color: "#ff6b7f", glow: "#ff3b5c42", bg: "#1e0a16e6",
    chip: (zh) => (zh ? "! 报错" : "! ERROR"),
    banner: (zh) => (zh ? ["! Hook 报错!", "⚡ 执行失败!"] : ["! HOOK ERR!", "! FAILED!"]),
    pop: (zh) => (zh ? ["报错!", "!!"] : ["ERR!", "!!"]),
    status: (zh) => (zh ? "Hook报错" : "Hook err"),
    shake: "x",
    fxLayer: { cps: [57653, 57654], w: 16, x: 20, y: 8, ms: 130 },
    wordLayer: { cps: [57568, 57569, 57570, 57571], w: 21, x: 14, y: -2, ms: 160 },
    line: (h, zh) => (zh
      ? `${h.hook} 报错!${h.detail ? ` · ${hookDetailDisp(h.detail, true)}` : ""}`
      : `${h.hook} failed!${h.detail ? ` · ${h.detail}` : ""}`),
  },
  running: {
    anim: "alert", color: "#ffd35a", glow: "#ffd35a38", bg: "#1c152ae6",
    chip: (zh) => (zh ? "⚡ 触发中" : "⚡ FIRING"),
    banner: (zh) => (zh ? ["✦ Hook 触发!", "✧ 校验中…"] : ["✦ HOOK FIRE!", "✧ CHECKING…"]),
    pop: ["⚡", "✦"],
    status: (zh) => (zh ? "触发中!" : "Firing!"),
    shake: "y",
    fxLayer: { cps: [57668, 57669, 57670], w: 28, x: 8, y: 2, ms: 140 },
    wordLayer: { cps: [57642, 57643], w: 28, x: 8, y: 0, ms: 180 },
    line: (h, zh) => (zh
      ? `触发 Hook: ${h.hook} (${h.event})…`
      : `Running hook: ${h.hook} (${h.event})…`),
  },
  allow: {
    anim: "guard", color: "#7fe0b8", glow: "#7fe0b834", bg: "#0d2024e6",
    chip: (zh) => (zh ? "✦ 放行" : "✦ PASS"),
    banner: (zh) => (zh ? ["✦ 护盾放行!", "★ 校验通过!"] : ["✦ SHIELD OK!", "★ HOOK PASS"]),
    pop: ["✦", "✧"],
    status: (zh) => (zh ? "已放行" : "Passed"),
    shake: "float",
    fxLayer: { cps: [57650, 57651, 57652], w: 24, x: 12, y: 2, ms: 160 },
    wordLayer: { cps: [57580, 57581, 57582, 57583], w: 19, x: 18, y: -2, ms: 180 },
    line: (h, zh) => (zh
      ? `Hook 放行: ${h.hook}${h.ms != null ? ` (${h.ms}ms)` : ""}`
      : `Hook passed: ${h.hook}${h.ms != null ? ` (${h.ms}ms)` : ""}`),
  },
};

function fxOverlay(spec, key, layers) {
  if (!spec) return null;
  const list = spec.cps.map((cp) => String.fromCodePoint(cp));
  const w = spec.w * ART.scale;
  const map = layers?.[FX_FAMILY];
  if (map) {
    const sk = `fx|${spec.cps.join(",")}|${spec.ms}`;
    let stack = PARTY_STACKS.get(sk);
    if (!stack) {
      if (PARTY_STACKS.size > 64) PARTY_STACKS.clear();
      PARTY_STACKS.set(sk, (stack = layered(map, list)));
    }
    return div().id(key).absolute().left(spec.x).top(spec.y).w(w).h(SPR_H).overflow_hidden()
      .children(stack.map((l, i) => {
        const d = div().id(`${key}-${i}`).absolute().left(0).top(0).w(w).h(SPR_H)
          .font_family(FX_FAMILY).text_size(SPR_H).line_height(1).whitespace_nowrap()
          .text_color(l.color);
        return l.list.length > 1 ? d.frames(l.list, spec.ms) : d.child(l.list[0] ?? "");
      }));
  }
  if (usesSpriteLayers()) return null;
  return div().id(key).absolute().left(spec.x).top(spec.y).w(w).h(SPR_H).overflow_hidden()
    .font_family(FX_FAMILY).text_size(SPR_H).line_height(1).whitespace_nowrap()
    .frames(list, spec.ms);
}

function hookOf(address, now, ctx = null) {
  if (!address) return null;
  if (ctx) {
    if (ctx.hookEffectsOff) return null;
    const h = ctx.hooksActive?.[address];
    return h && Number(h.until) > now ? h : null;
  }
  if (shared("usagi.prefs")?.hookEffects === false) return null;
  const h = shared("usagi.hooks")?.active?.[address];
  return h && Number(h.until) > now ? h : null;
}

const HOOK_STATUS_ZH = { blocked: "被拦截", error: "报错", running: "触发中", allow: "已放行" };
function hookDetailDisp(detail, zh) {
  if (!zh || !detail) return detail;
  if (detail === "Hook blocked termination") return "Hook 拦截了操作";
  if (detail === "Running hook…") return "Hook 执行中…";
  return detail;
}

function hookTip(h, zhOpt = undefined) {
  const zh = zhOpt !== undefined ? zhOpt : isZh();
  const rawSt = String(h.status ?? "allow").toLowerCase();
  const stDisp = zh ? (HOOK_STATUS_ZH[rawSt] ?? rawSt.toUpperCase()) : rawSt.toUpperCase();
  return [
    `Hook: ${h.hook} (${h.event})`,
    `${zh ? "结果" : "Result"}: ${stDisp}${h.ms != null ? ` · ${h.ms}ms` : ""}`,
    h.detail ? hookDetailDisp(h.detail, zh) : null,
  ].filter(Boolean).join("\n");
}

function memGauge(c, zh = false) {
  if (!c) return { pct: null, text: "—", tip: zh ? "MEM (上下文)：暂未读取" : "MEM (context): not read yet" };
  const left = Math.max(0, 100 - c.pct);
  return {
    pct: left,
    text: `${left}%`,
    tip: zh
      ? `MEM (上下文)：已用 ${kTok(c.used)} / ${kTok(c.full)} · 剩余 ${left}%\n达到 ${kTok(c.full)} 时对话会被压缩，早期细节可能遗忘。`
      : `MEM (context): ${kTok(c.used)} of ${kTok(c.full)} used · ${left}% left\nAt ${kTok(c.full)} the conversation is summarized and its details are forgotten.`,
  };
}

function outcomeChip(d, t, now, zh = false) {
  if (!d) return null;
  if (d.streak >= 3 && d.hit) {
    return [
      zh ? `狂暴 ×${d.streak}` : `RAGE ×${d.streak}`,
      t.blocked,
      zh ? `连续失败 ${d.streak} 次。最近一次：${d.hit.detail}` : `${d.streak} failures in a row. Latest: ${d.hit.detail}`,
    ];
  }
  const tests = d.tests;
  if (tests && now - tests.at < 10 * 60000) {
    const n = tests.passed != null || tests.failed
      ? (zh ? ` (${tests.passed ?? 0} 通过${tests.failed ? `，${tests.failed} 失败` : ""})` : ` (${tests.passed ?? 0} passed${tests.failed ? `, ${tests.failed} failed` : ""})`)
      : "";
    if (!tests.ok) return [zh ? "测试失败" : "WOUNDED", t.blocked, `${zh ? "检查失败" : "The check failed"}${n}\n${tests.detail}`];
    if (!d.hit || d.hit.at < tests.at) return [zh ? "通过" : "CLEAR", t.done, `${zh ? "全部通过：检查已通过" : "ALL CLEAR: the check passed"}${n}\n${tests.detail}`];
  }
  if (d.hit && now - d.hit.at < 3 * 60000) {
    return [
      d.wounds > 1 ? (zh ? `受击 ×${d.wounds}` : `HIT ×${d.wounds}`) : (zh ? "受击" : "HIT"),
      t.blocked,
      `${d.hit.what === "edit" ? (zh ? "编辑失败" : "An edit failed") : (zh ? "命令失败" : "A command failed")}: ${d.hit.detail}`,
    ];
  }
  return null;
}

function unreported(reportedList = null, spacesList = null, panesList = null) {
  const rep = reportedList ?? agents();
  const sp = spacesList ?? spaces();
  const ps = panesList ?? panes();
  const known = new Set(rep.map((a) => a.address));
  const where = new Map(sp.flatMap((s) => (s.tabs ?? []).map((t) => [t.id, { t, s }])));
  return ps.filter((q) => q.terminal && isAgentPane(q) && !known.has(q.terminal)).map((q) => {
    const at = where.get(q.tab);
    return { address: q.terminal, pane: q.pane, space: at?.s.id ?? null, space_name: at?.s.name ?? "", tab: q.tab, tab_index: at?.t.index ?? 0,
      tab_name: at?.t.name ?? "", status: null, app: q.app, program: q.program, title: q.title, seq: null, pinned: false, focused: q.focused, unreported: true };
  });
}

function dockedAgents(excludeAddrs, activityMap = {}, rawDocked = undefined, liveTermsList = null, spacesList = null, sharedActs = undefined) {
  const raw = rawDocked !== undefined ? rawDocked : shared("usagi.collapsedDocked");
  if (!Array.isArray(raw) || !raw.length) return [];
  const terms = liveTermsList ?? terminals();
  const sp = spacesList ?? spaces();
  const fallbackActs = sharedActs !== undefined ? sharedActs : shared("usagi.activity");
  const liveTerms = new Map(terms.filter((t) => t?.address && t.state !== "exited").map((t) => [t.address, t]));
  const where = new Map(sp.flatMap((s) => (s.tabs ?? []).map((t) => [t.id, { t, s }])));
  const out = [];
  for (const entry of raw) {
    const addr = entry?.terminal;
    if (!addr || excludeAddrs?.has(addr)) continue;
    const term = liveTerms.get(addr);
    if (!term) continue;
    const hasStatus = Boolean(term.status && term.status !== "unknown");
    if (!entry.isAgent && !term.program?.agent && !hasStatus) continue;
    const at = entry.tab ? where.get(entry.tab) : null;
    const st = hasStatus ? term.status : (activityMap?.[addr]?.status ?? fallbackActs?.[addr]?.status ?? "idle");
    out.push({
      address: addr,
      pane: entry.pane ?? null,
      space: at?.s.id ?? entry.space ?? null,
      space_name: at?.s.name ?? entry.spaceName ?? "",
      tab: at?.t.id ?? entry.tab ?? null,
      tab_index: at?.t.index ?? entry.tabIndex ?? 0,
      tab_name: at?.t.name ?? entry.tabName ?? "",
      status: st,
      app: entry.app ?? term.report?.app ?? null,
      program: term.program ?? entry.program ?? null,
      title: term.title || entry.title || "",
      pane_name: entry.name ?? null,
      seq: null,
      pinned: false,
      focused: false,
      unreported: !hasStatus,
      docked: true,
      dockEntry: entry,
    });
  }
  return out;
}

function isCollapsedAgent(a, pane = null, ctx = null) {
  if (!a) return false;
  if (a.collapsed !== undefined) return Boolean(a.collapsed);
  if (a.docked) return true;
  if (ctx) {
    if (a.address && ctx.collapsedDockedSet.has(a.address)) return true;
    const inlineMap = ctx.collapsedInlineMap;
    if (!inlineMap || typeof inlineMap !== "object") return false;
    const pid = pane?.pane ?? a.pane;
    if (pid && pid in inlineMap) return true;
    return Boolean(a.address && ctx.collapsedInlineTerms.has(a.address));
  }
  const docked = shared("usagi.collapsedDocked");
  if (Array.isArray(docked) && docked.some((e) => e?.terminal === a.address)) return true;
  const inlineMap = shared("usagi.collapsedInline");
  if (!inlineMap || typeof inlineMap !== "object") return false;
  const pid = pane?.pane ?? a.pane;
  if (pid && pid in inlineMap) return true;
  return Boolean(a.address && Object.values(inlineMap).some((e) => e?.terminal === a.address));
}

const SOLO_W = ART.solo * ART.scale;
const SPR_H = ART.height * ART.scale;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
const isAgent = (a) => /claude|codex/i.test(`${a.app ?? ""} ${a.program?.key ?? ""}`);
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

// Single-frame layered sprite driven by UsagiParty's shared lightweight tick (0 `.frames()` timers per card).
const PARTY_STACKS = new Map();
export function sprite(ch, anim, solo, key, layers = null, tick = 0) {
  const f = frames(anim, solo);
  const glyph = f.list[tick % Math.max(1, f.list.length)] ?? f.list[0] ?? "";
  const w = (solo ? ART.solo : ART.stage) * ART.scale;
  const fam = familyOf(ch);
  const map = layers?.[fam];
  if (map) {
    const sk = `${fam}|${glyph}`;
    let stack = PARTY_STACKS.get(sk);
    if (!stack) {
      if (PARTY_STACKS.size > 128) PARTY_STACKS.clear();
      PARTY_STACKS.set(sk, (stack = layered(map, [glyph])));
    }
    return div().id(key).relative().flex_none().h(SPR_H).w(w).overflow_hidden()
      .children(stack.map((l, i) => div().id(`${key}-${i}`).absolute().left(0).top(0).w(w).h(SPR_H)
        .font_family(fam).text_size(SPR_H).line_height(1).whitespace_nowrap()
        .text_color(l.color).child(l.list[0] ?? "")));
  }
  if (usesSpriteLayers()) return div().id(key).flex_none().h(SPR_H).w(w).overflow_hidden();
  return div().id(key).flex_none().h(SPR_H).w(w).overflow_hidden()
    .font_family(fam).text_size(SPR_H).line_height(1).whitespace_nowrap()
    .child(glyph);
}

export default class UsagiParty extends View {
  init(_props, cx) {
    this.jobs = {};
    this.jobsLoaded = false;
    this.alive = true;
    this.prefsWaitDone = false;
    this.width = null;
    this.usage = null;
    this.claude = [];
    this.codex = [];
    this.who = {};
    this.asking = new Set();
    this.lastShared = null;
    this.activity = {};
    this.reading = false;
    this.pendingWatch = false;
    this.layers = {};
    this.loadingLayers = new Set();
    this.animTick = 0;
    this.hasCards = false;
    this.unseenDone = { ...(shared("usagi.unseenDone") ?? {}) };
    this.dismissedDone = { ...(shared("usagi.dismissedDone") ?? {}) };
    this.seenQuestions = { ...(shared("usagi.seenQuestions") ?? {}) };
    this.settledHelp = { ...(shared("usagi.settledHelp") ?? {}) };
    this.probedBlockedSig = {};
    this.inFlightBlockedProbe = new Set();
    this.prevStatusByAddr = {};
    this.prevFocusedAddr = null;
    this.prevWindowActive = true;
    this.reconcileReady = false;
    this.usageText = null;
    this.claudeText = null;
    this.codexText = null;
    this.askingBusy = false;
    this.doneFlowPhase = 0;
    this.doneFlowSkip = false;
    this.hasUnseenDone = Object.keys(this.unseenDone).length > 0;
    this.drafts = summarizeDrafts({});
    this.draftsSynced = false;
    this.lastDraftsJson = null;
    this.lastFocusSig = null;
    this.lastDraftTab = null;
    this.fastReading = false;
    this.pendingFastAddrs = new Set();
    this.draftSeqCounter = 0;
    this.draftAppliedSeq = {};
    this.focusedScreenText = {};
    this.focusedUnchangedStreak = 0;
    this.fastProbeTimerGen = 0;
    this.partyTickGen = 0;
    this.reactiveDebounceGen = 0;
    this.pendingReactiveAddrs = new Set();
    this.idleDraftScannedSig = {};
    this.lastAgentOrderKey = null;
    this.reactiveFocusReady = false;
    this.reactiveFocusedTerm = null;
    this.reactiveDraftSig = null;
    this.resting = new Set();
    if (checking()) return;
    cx.spawn(async (cx) => {
      this.jobs = parse(await readTextFile(JOBS_FILE).catch(() => null)) ?? {};
      this.jobsLoaded = true;
      cx.notify();
    });
    this.load(cx);
    cx.timer.every(60000, (cx) => { if (window()?.visible !== false) this.load(cx); });
    cx.timer.after(400, (cx) => this.ask(cx));
    cx.timer.every(10000, (cx) => this.ask(cx));
    cx.timer.every(30000, (cx) => { if (window()?.visible !== false && shared("usagi.deeds")) cx.notify(); });
    cx.timer.after(600, (cx) => { this.prefsWaitDone = true; cx.notify(); });
    cx.timer.after(250, (cx) => this.watch(cx));
    cx.timer.every(3500, (cx) => this.watch(cx));
    // Gentle self-rescheduling focused-agent draft watcher:
    // - Reactive 120ms-debounced triggers in render() handle focus switches & send-triggered status/seq flips immediately.
    // - Background settle polling runs at 2.5s (relaxing to 6s) so active typing never hits sub-second fork() lock stalls.
    this.scheduleFastProbe(cx, nextFocusedProbeDelayMs(0));
    // Allow keybinding or `herdr-app do usagi-party.jump-draft` to trigger the exact same jump + multi-pane rotating flash as clicking the SQUAD ×N badge.
    cx.spawn(async () => {
      for (;;) {
        const cmd = String(await nextCommand());
        if (cmd.endsWith("jump-draft")) {
          const rep = agents();
          const sp = spaces();
          const ps = panes();
          const unrep = unreported(rep, sp, ps);
          const docked = dockedAgents(new Set([...rep, ...unrep].map((a) => a.address)), this.activity, undefined, null, sp);
          const all = [...rep, ...unrep, ...docked];
          this.jumpDraft(all);
        }
      }
    });
    // Single phase-aligned 400ms quantum clock shared across SQUAD sprites and unviewed completed rows:
    // pure-JS fast exit (0 FFI calls) when idle, and coalesced onto the exact same 400ms wall-clock boundary as StageCanvas.
    this.schedulePartyTick(cx);
  }

  close() {
    this.alive = false;
    this.fastProbeTimerGen++;
    this.partyTickGen++;
    this.reactiveDebounceGen++;
    this.inFlightBlockedProbe.clear();
  }

  schedulePartyTick(cx) {
    if (checking() || !this.alive) return;
    const gen = ++this.partyTickGen;
    cx.timer.after(nextQuantumDelay(PARTY_QUANTUM_MS), (cx2) => {
      if (!this.alive || gen !== this.partyTickGen) return;
      this.onPartyTick(cx2);
      this.schedulePartyTick(cx2);
    });
  }

  onPartyTick(cx) {
    if (!this.hasCards && !this.hasUnseenDone) return;
    const win = window();
    if (win?.visible === false || narrow()) return;
    const active = win?.active !== false;
    let dirty = false;
    if (this.hasCards && active) {
      this.animTick = (this.animTick + 1) % 60;
      dirty = true;
    }
    if (this.hasUnseenDone) {
      if (!active) {
        this.doneFlowSkip = !this.doneFlowSkip;
        if (!this.doneFlowSkip) {
          this.doneFlowPhase = Math.floor(Date.now() / PARTY_QUANTUM_MS) % DONE_FLOW_STEPS;
          dirty = true;
        }
      } else {
        this.doneFlowPhase = Math.floor(Date.now() / PARTY_QUANTUM_MS) % DONE_FLOW_STEPS;
        dirty = true;
      }
    }
    if (dirty) cx.notify();
  }

  scheduleFastProbe(cx, delayMs) {
    if (checking() || !this.alive) return;
    const gen = ++this.fastProbeTimerGen;
    cx.timer.after(delayMs, (cx2) => {
      if (!this.alive || gen !== this.fastProbeTimerGen) return;
      this.onFastProbeTimer(cx2);
    });
  }

  queueReactiveProbe(cx, addrs) {
    if (checking() || !this.alive) return;
    for (const a of addrs ?? []) if (a) this.pendingReactiveAddrs.add(a);
    if (!this.pendingReactiveAddrs.size) return;
    const gen = ++this.reactiveDebounceGen;
    cx.timer.after(120, (cx2) => {
      if (!this.alive || gen !== this.reactiveDebounceGen) return;
      const batch = [...this.pendingReactiveAddrs];
      this.pendingReactiveAddrs.clear();
      this.queueFastProbe(cx2, batch, false);
    });
  }

  onFastProbeTimer(cx) {
    if (this.reading) {
      this.scheduleFastProbe(cx, nextFocusedProbeDelayMs(this.focusedUnchangedStreak));
      return;
    }
    const win = window();
    if (win?.visible === false || win?.active === false) {
      this.scheduleFastProbe(cx, nextFocusedProbeDelayMs(99));
      return;
    }
    const f = focused();
    const sig = `${f?.space ?? ""}|${f?.tab ?? ""}|${f?.pane ?? ""}`;
    if (this.lastFocusSig !== null && sig !== this.lastFocusSig) {
      this.lastFocusSig = sig;
      this.focusedUnchangedStreak = 0;
    } else if (this.lastFocusSig === null) {
      this.lastFocusSig = sig;
    }
    const ps = panes();
    const addr = f?.terminal ?? (f?.pane ? ps.find((p) => p.pane === f.pane)?.terminal : null) ?? null;
    if (!addr) {
      this.scheduleFastProbe(cx, nextFocusedProbeDelayMs(99));
      return;
    }
    const isKnownAgent = agents().some((a) => a.address === addr)
      || ps.some((q) => q.terminal === addr && isAgentPane(q));
    if (!isKnownAgent) {
      this.scheduleFastProbe(cx, nextFocusedProbeDelayMs(99));
      return;
    }
    if (this.fastReading) {
      this.pendingFastAddrs.add(addr);
      return;
    }
    this.runFastProbe(cx, [addr], true);
  }

  ensureFamily(fam, cx) {
    if (!usesSpriteLayers()) return;
    if (this.layers[fam] || this.loadingLayers.has(fam)) return;
    this.loadingLayers.add(fam);
    cx.spawn(async (cx) => {
      const text = await readTextFile(`${HOME}/mods/usagi-party/fonts/${layerFile(fam)}`).catch(() => null);
      const parsed = parse(text);
      if (parsed) {
        this.layers[fam] = parsed;
        cx.notify();
      }
      this.loadingLayers.delete(fam);
    });
  }

  ensureLayers(ch, cx) {
    this.ensureFamily(familyOf(ch), cx);
  }

  recordScreenHook(address, stdout, now, screenHooks) {
    const hk = detectScreenHook(stdout);
    if (!hk) {
      this.seenScreenHooks.delete(address);
      return;
    }
    const sig = `${hk.hook}|${hk.event}|${hk.status}|${hk.detail}`;
    const prev = this.seenScreenHooks.get(address);
    if (!prev || prev.sig !== sig) {
      const rec = { id: `scr-${address}-${now}`, sig, terminal: address, ...hk, ts: now, at: now };
      this.seenScreenHooks.set(address, rec);
      screenHooks[address] = rec;
    } else if (now - prev.at < 12000) {
      screenHooks[address] = prev;
    }
  }

  publishDrafts(mergedByTerminal, cx) {
    const summary = summarizeDrafts(mergedByTerminal);
    const dJson = JSON.stringify(summary);
    this.draftsSynced = true;
    const curFlash = shared("usagi.draftFlash");
    if (curFlash) {
      const pruned = pruneFlashTargets(curFlash, summary.byTerminal);
      if (pruned !== curFlash) setShared("usagi.draftFlash", pruned);
    }
    if (dJson !== this.lastDraftsJson || (summary.total === 0 && (shared("usagi.drafts")?.total ?? 0) > 0)) {
      this.lastDraftsJson = dJson;
      this.drafts = summary;
      setShared("usagi.drafts", summary);
      cx.notify();
    }
  }

  drainPendingScan(cx) {
    if (this.pendingWatch && !this.reading) {
      this.pendingWatch = false;
      this.watch(cx);
    }
  }

  queueFastProbe(cx, addrs, fromFocusedTimer = false) {
    const clean = [...new Set((addrs ?? []).filter(Boolean))];
    if (!clean.length) return;
    if (this.fastReading) {
      for (const a of clean) this.pendingFastAddrs.add(a);
      return;
    }
    this.runFastProbe(cx, clean, fromFocusedTimer);
  }

  runFastProbe(cx, addrs, fromFocusedTimer = false) {
    const rep = agents();
    const sp = spaces();
    const ps = panes();
    const fNow = focused();
    const winNow = window();
    const winActive = winNow?.active !== false && winNow?.visible !== false;
    const helpOverlayOpen = isHelpDialogOpenOrArmed(shared("usagi.helpOpen"));
    const curFocusAddr = fNow?.terminal ?? (fNow?.pane ? ps.find((q) => q.pane === fNow.pane)?.terminal : null) ?? rep.find((a) => a.focused)?.address ?? null;
    const unrep = unreported(rep, sp, ps);
    const docked = dockedAgents(new Set([...rep, ...unrep].map((a) => a.address)), this.activity, undefined, null, sp);
    const byAddr = new Map([...rep, ...unrep, ...docked].map((a) => [a.address, a]));
    const seq = ++this.draftSeqCounter;
    this.fastReading = true;
    cx.spawn(async (cx) => {
      const updates = new Map();
      let anyScreenChanged = false;
      let activityChanged = false;
      let hasSettledPatch = false;
      const settledPatch = {};
      const nextActivity = { ...this.activity };
      try {
        for (const addr of addrs) {
          if (!this.alive) break;
          const target = byAddr.get(addr) ?? null;
          // Hermes uses its reported status, not screen-derived activity or drafts.
          if (isHermes(target)) {
            updates.set(addr, null);
            continue;
          }
          const targetPane = target ? (ps.find((q) => q.pane === target.pane || q.terminal === addr) ?? null) : null;
          const canSettleHere = Boolean(winActive && !helpOverlayOpen && addr === curFocusAddr && !isCollapsedAgent(target, targetPane));
          const rawBlocked = Boolean(target && !target.unreported && target.status === "blocked");
          const curSettledMap = { ...(this.settledHelp ?? {}), ...(shared("usagi.settledHelp") ?? {}) };
          if (!target || (rawBlocked && !canSettleHere && curSettledMap[addr] == null)) {
            if (rawBlocked && curSettledMap[addr] == null) updates.set(addr, null);
            continue;
          }
          try {
            const r = await hc(["read", addr, "--lines", rawBlocked ? "48" : "30"]);
            if (r.code !== 0) continue;
            if (this.focusedScreenText[addr] !== r.stdout) {
              this.focusedScreenText[addr] = r.stdout;
              anyScreenChanged = true;
            }
            // Re-verify live window, overlay, focus, collapse, and agent status/seq after async `hc read`
            // so switching away, collapsing, opening `usagi-help`, or advancing to a new turn mid-read never settles stale state.
            const liveWin = window();
            const liveRep = agents();
            const livePs = panes();
            const liveF = focused();
            const liveFocusAddr = liveF?.terminal ?? (liveF?.pane ? livePs.find((q) => q.pane === liveF.pane)?.terminal : null) ?? liveRep.find((a) => a.focused)?.address ?? null;
            const liveAg = liveRep.find((a) => a.address === addr) ?? null;
            const livePane = livePs.find((q) => (liveAg?.pane && q.pane === liveAg.pane) || q.terminal === addr) ?? null;
            const liveRawBlocked = Boolean(liveAg && liveAg.status === "blocked");
            const liveTok = liveAg ? (liveAg.seq != null ? String(liveAg.seq) : "*") : null;
            const preTok = target.seq != null ? String(target.seq) : "*";
            const stillViewingOpen = Boolean(
              rawBlocked
              && canSettleHere
              && liveRawBlocked
              && liveTok === preTok
              && liveWin?.active !== false
              && liveWin?.visible !== false
              && !isHelpDialogOpenOrArmed(shared("usagi.helpOpen"))
              && addr === liveFocusAddr
              && !isCollapsedAgent(liveAg, livePane),
            );
            const liveSettledNow = { ...(this.settledHelp ?? {}), ...(shared("usagi.settledHelp") ?? {}) };
            if (stillViewingOpen && !isHermes(liveAg)) {
              this.probedBlockedSig[addr] = liveTok;
              const pendingConfirm = hasPendingScreenConfirmation(r.stdout);
              if (!pendingConfirm) {
                settledPatch[addr] = liveTok;
                liveSettledNow[addr] = liveTok;
                hasSettledPatch = true;
              } else if (addr in liveSettledNow) {
                settledPatch[addr] = null;
                delete liveSettledNow[addr];
                hasSettledPatch = true;
              }
            }
            const rawSt = target.unreported ? screenStatus(r.stdout) : (liveAg?.status ?? target.status);
            const effSeq = liveAg ? (liveAg.seq ?? null) : (target.seq ?? null);
            const effSt = effectiveAgentStatus(addr, rawSt, effSeq, liveSettledNow);
            if (!target.unreported && effSt !== "working" && effSt !== "blocked") {
              this.idleDraftScannedSig[addr] = idleAgentScanSig({ ...(liveAg ?? target), status: effSt });
            }
            if (target.unreported) {
              const nextEntry = { ...(rawSt === "working" ? classify(r.stdout) : { kind: "think", detail: null }), status: rawSt };
              if (JSON.stringify(nextActivity[addr]) !== JSON.stringify(nextEntry)) {
                nextActivity[addr] = nextEntry;
                activityChanged = true;
              }
            }
            const d = detectUnsentDraft(r.stdout, effSt);
            updates.set(addr, d
              ? {
                hasDraft: true,
                space: target.space ?? null,
                spaceName: target.space_name ?? null,
                tab: target.tab ?? null,
                tabName: target.tab_name ?? null,
              }
              : null);
          } catch {}
        }
      } finally {
        for (const addr of addrs) {
          if (!this.pendingFastAddrs.has(addr)) this.inFlightBlockedProbe.delete(addr);
        }
        this.fastReading = false;
      }
      if (!this.alive) return;
      if (hasSettledPatch) {
        const liveRepAll = agents();
        const liveSpAll = spaces();
        const livePsAll = panes();
        const liveActs = shared("usagi.activity");
        const liveUnrep = unreported(liveRepAll, liveSpAll, livePsAll).map((a) => ({
          ...a,
          status: nextActivity[a.address]?.status ?? liveActs?.[a.address]?.status ?? "idle",
        }));
        const liveDocked = dockedAgents(
          new Set([...liveRepAll, ...liveUnrep].map((a) => a.address)),
          nextActivity,
          shared("usagi.collapsedDocked"),
          terminals(),
          liveSpAll,
          liveActs,
        );
        const sRec = reconcileSettledHelp(this.settledHelp, shared("usagi.settledHelp"), [...liveRepAll, ...liveUnrep, ...liveDocked], settledPatch);
        this.settledHelp = sRec.settled;
        for (const pruned of sRec.prunedAddrs) delete this.probedBlockedSig[pruned];
        if (!checking() && sRec.sharedChanged) {
          setShared("usagi.settledHelp", { ...this.settledHelp });
          cx.notify();
        }
      }
      if (activityChanged) {
        this.activity = nextActivity;
        setShared("usagi.activity", nextActivity);
      }
      let nextByTerm = this.drafts?.byTerminal ?? {};
      let changed = false;
      for (const [addr, entry] of updates.entries()) {
        if (!shouldAcceptDraftProbe(seq, this.draftAppliedSeq[addr])) continue;
        this.draftAppliedSeq[addr] = seq;
        if (entry || nextByTerm[addr]) {
          nextByTerm = applySingleDraftUpdate(nextByTerm, addr, entry);
          changed = true;
        }
      }
      if (fromFocusedTimer) {
        this.focusedUnchangedStreak = anyScreenChanged ? 0 : (this.focusedUnchangedStreak + 1);
      } else {
        this.focusedUnchangedStreak = 0;
      }
      if (changed) this.publishDrafts(nextByTerm, cx);
      if (this.pendingFastAddrs.size > 0) {
        const queued = [...this.pendingFastAddrs];
        this.pendingFastAddrs.clear();
        this.runFastProbe(cx, queued, false);
      } else {
        this.scheduleFastProbe(cx, nextFocusedProbeDelayMs(this.focusedUnchangedStreak));
      }
    });
  }

  watch(cx) {
    if (this.reading) {
      this.pendingWatch = true;
      return;
    }
    const win = window();
    if (win?.visible === false && this.draftsSynced) return;
    const winActive = win?.active !== false && win?.visible !== false;
    const allReported = agents();
    const sp = spaces();
    const ps = panes();
    const unrep = unreported(allReported, sp, ps);
    const docked = dockedAgents(new Set([...allReported, ...unrep].map((a) => a.address)), this.activity, undefined, null, sp);
    const dockedReported = docked.filter((a) => !a.unreported);
    const dockedQuiet = docked.filter((a) => a.unreported);
    const allVisibleReported = [...allReported, ...dockedReported].map((a) => ({
      ...a,
      status: effectiveAgentStatus(a.address, a.status, a.seq ?? null, this.settledHelp),
    }));
    const allQuiet = [...unrep, ...dockedQuiet];
    const busy = allVisibleReported.filter((a) => a.status === "working" && !isHermes(a));
    const blockedReported = allVisibleReported.filter((a) => a.status === "blocked");
    const idleReported = winActive
      ? allVisibleReported.filter((a) => !isHermes(a) && a.status !== "working" && a.status !== "blocked" && shouldScanIdleAgent(a, this.idleDraftScannedSig))
      : [];
    const quiet = winActive ? allQuiet.filter((a) => !isHermes(a)) : [];
    const known = Object.keys(this.activity);
    const allLiveNow = new Set([...allVisibleReported, ...allQuiet].map((a) => a.address));
    const hermesAddrs = new Set([...allVisibleReported, ...allQuiet].filter(isHermes).map((a) => a.address));
    const hasDeadDrafts = Boolean(this.drafts?.total && Object.keys(this.drafts?.byTerminal ?? {}).some((addr) => !allLiveNow.has(addr) || hermesAddrs.has(addr)));
    const hasBlockedDrafts = Boolean(this.drafts?.total && blockedReported.some((a) => Boolean(this.drafts?.byTerminal?.[a.address])));
    const hasStaleSharedDrafts = !this.draftsSynced && (shared("usagi.drafts")?.total ?? 0) > 0;
    if (!busy.length && !idleReported.length && !quiet.length && !known.length && !hasDeadDrafts && !hasBlockedDrafts && !hasStaleSharedDrafts) {
      this.draftsSynced = true;
      return;
    }
    this.reading = true;
    const watchSeq = ++this.draftSeqCounter;
    cx.spawn(async (cx) => {
      const next = {};
      const screenHooks = {};
      const scannedDrafts = {};
      this.seenScreenHooks ??= new Map();
      const liveAddrs = allLiveNow;
      // Pre-mark blocked agents as scanned so entering HELP! clears any stale draft immediately;
      // polled terminals are added to scannedAddrs only when `hc read` succeeds so transient read failures preserve drafts.
      const scannedAddrs = new Set([...blockedReported.map((a) => a.address), ...hermesAddrs]);
      for (const addr of this.seenScreenHooks.keys()) {
        if (!liveAddrs.has(addr)) this.seenScreenHooks.delete(addr);
      }
      for (const addr of Object.keys(this.idleDraftScannedSig)) {
        if (!liveAddrs.has(addr)) delete this.idleDraftScannedSig[addr];
      }
      for (const a of blockedReported) {
        delete this.idleDraftScannedSig[a.address];
      }
      const now = Date.now();
      const recordDraft = (a, stdout, st) => {
        const d = detectUnsentDraft(stdout, st ?? a.status);
        if (d) {
          scannedDrafts[a.address] = {
            hasDraft: true,
            space: a.space ?? null,
            spaceName: a.space_name ?? null,
            tab: a.tab ?? null,
            tabName: a.tab_name ?? null,
          };
        }
      };
      const liveQuietAddrs = new Set(allQuiet.map((a) => a.address));
      const polledQuietAddrs = new Set();
      // Run `hc read` sequentially (1 process at a time) instead of Promise.all so multi-pane scans never create macOS fork() lock convoys.
      for (const a of busy) {
        if (!this.alive) break;
        delete this.idleDraftScannedSig[a.address];
        try {
          const r = await hc(["read", a.address, "--lines", "80"]);
          if (r.code === 0) {
            scannedAddrs.add(a.address);
            next[a.address] = classify(r.stdout);
            this.recordScreenHook(a.address, r.stdout, now, screenHooks);
            recordDraft(a, r.stdout, a.status);
          }
        } catch {}
        next[a.address] ??= this.activity[a.address] ?? { kind: "think", detail: null };
      }
      for (const a of idleReported) {
        if (!this.alive) break;
        try {
          const r = await hc(["read", a.address, "--lines", "40"]);
          if (r.code === 0) {
            scannedAddrs.add(a.address);
            this.idleDraftScannedSig[a.address] = idleAgentScanSig(a);
            recordDraft(a, r.stdout, a.status);
          }
        } catch {}
      }
      for (const a of quiet) {
        if (!this.alive) break;
        try {
          const r = await hc(["read", a.address, "--lines", "80"]);
          if (r.code !== 0) continue;
          scannedAddrs.add(a.address);
          polledQuietAddrs.add(a.address);
          const status = screenStatus(r.stdout);
          next[a.address] = { ...(status === "working" ? classify(r.stdout) : { kind: "think", detail: null }), status };
          this.recordScreenHook(a.address, r.stdout, now, screenHooks);
          recordDraft(a, r.stdout, status);
        } catch {}
      }
      const mergedActivity = mergeCarriedActivity(this.activity, next, polledQuietAddrs, liveQuietAddrs);
      this.reading = false;
      if (JSON.stringify(mergedActivity) !== JSON.stringify(this.activity)) {
        this.activity = mergedActivity;
        setShared("usagi.activity", mergedActivity);
      }
      const hkJson = JSON.stringify(screenHooks);
      if (hkJson !== this.lastScreenHooks) {
        this.lastScreenHooks = hkJson;
        setShared("usagi.hooks.screen", screenHooks);
      }
      const liveMetaByAddr = new Map([...allVisibleReported, ...allQuiet].map((a) => [a.address, a]));
      const seqMerged = mergeDraftResultsWithSeq({
        prevByTerminal: this.drafts?.byTerminal,
        scannedAddrs,
        scannedDrafts,
        liveAddrs,
        probeSeq: watchSeq,
        appliedSeqByAddr: this.draftAppliedSeq,
        liveMetaByAddr,
      });
      this.draftAppliedSeq = seqMerged.appliedSeqByAddr;
      for (const k of Object.keys(this.focusedScreenText)) {
        if (!liveAddrs.has(k)) delete this.focusedScreenText[k];
      }
      this.publishDrafts(seqMerged.merged, cx);
      this.drainPendingScan(cx);
    });
  }

  load(cx) {
    cx.spawn(async (cx) => {
      const [u, c, x] = await Promise.all([
        readTextFile(`${DATA()}/usage.json`).catch(() => null),
        readTextFile(`${DATA()}/claude-list.json`).catch(() => null),
        readTextFile(`${DATA()}/codex-list.json`).catch(() => null),
      ]);
      if (!this.alive || (u === this.usageText && c === this.claudeText && x === this.codexText)) return;
      if (u !== this.usageText) {
        this.usageText = u;
        this.usage = parse(u) ?? this.usage;
      }
      if (c !== this.claudeText) {
        this.claudeText = c;
        this.claude = parse(c)?.sessions ?? this.claude;
      }
      if (x !== this.codexText) {
        this.codexText = x;
        this.codex = parse(x)?.threads ?? this.codex;
      }
      cx.notify();
    });
  }

  ask(cx) {
    if (this.askingBusy || window()?.visible === false) return;
    const all = terminals();
    const termByAddr = new Map(all.map((k) => [k.address, k]));
    let pruned = false;
    for (const k of Object.keys(this.who)) {
      if (!termByAddr.has(k.split("|")[0])) {
        delete this.who[k];
        pruned = true;
      }
    }
    const repList = agents();
    const dockedList = dockedAgents(new Set(repList.map((a) => a.address)), this.activity, undefined, all);
    const due = [];
    for (const a of [...repList, ...dockedList]) {
      if (!isAgent(a) || a.address.includes("/")) continue;
      if (launched(termByAddr.get(a.address)?.argv)) continue;
      const key = `${a.address}|${a.app ?? a.program?.key}`;
      const known = this.who[key];
      if ((known && Date.now() - known.at < 120000) || this.asking.has(key)) continue;
      this.asking.add(key);
      due.push({ addr: a.address, key });
    }
    if (!due.length) {
      if (pruned && !checking()) setShared("usagi.who", { ...this.who });
      return;
    }
    this.askingBusy = true;
    cx.spawn(async (cx) => {
      let anyChanged = false;
      for (const { addr, key } of due) {
        if (!this.alive) break;
        let found = { at: Date.now(), error: "lookup failed" };
        try {
          const r = await exec(PY(), ["-X", "utf8", WHO, addr]);
          const out = parse(r.stdout || "{}") ?? {};
          found = out.account ? { at: Date.now(), account: out.account, model: out.model ?? null } : { at: Date.now(), error: out.error || "lookup failed" };
        } catch (e) {
          found.error = String(e?.message ?? e);
        }
        this.asking.delete(key);
        const prev = this.who[key];
        if (found.error && prev?.account) {
          this.who[key] = { ...prev, at: found.at };
          continue;
        }
        const changed = JSON.stringify({ ...found, at: 0 }) !== JSON.stringify({ ...(prev ?? {}), at: 0 });
        this.who[key] = found;
        if (changed) anyChanged = true;
      }
      this.askingBusy = false;
      if (!this.alive) return;
      if (!checking()) {
        setShared("usagi.who", { ...this.who });
      }
      if (anyChanged) cx.notify();
    });
  }

  facts(a, ctx = null) {
    const argv = ctx ? ctx.termByAddr.get(a.address)?.argv : terminals().find((k) => k.address === a.address)?.argv;
    const start = launched(argv);
    const found = this.who[`${a.address}|${a.app ?? a.program?.key}`];
    const account = start?.account ?? found?.account ?? null;
    const codex = /codex/i.test(`${a.app ?? ""} ${account ?? ""}`);
    let session = null;
    if (start?.resume) {
      session = codex
        ? this.codex.find((s) => s.id === start.resume)
        : this.claude.find((s) => s.cli === start.resume || s.path === start.resume || s.id === start.resume);
    }
    const accountsPool = ctx
      ? (codex ? ctx.codexAccounts : ctx.claudeAccounts)
      : (shared(codex ? "sessions.codex" : "sessions.claude")?.accounts ?? []);
    const accountInfo = accountsPool.find((x) => x.name === account);
    const model = start?.model ?? found?.model ?? session?.model ?? (!codex ? accountInfo?.model : null) ?? null;
    const usage = (this.usage?.accounts ?? []).find((x) => x.name === account) ?? null;
    return { account, codex, model: modelName(model), title: cleanText(session?.title, 60), usage, pending: isAgent(a) && !a.address.includes("/") && !account && !found };
  }

  agentLogo(icon, size, t) {
    if (!icon) return div();
    return icon.tint ? svg(icon.path).size(size).flex_none().text_color(t.muted) : image(icon.path).size(size).flex_none();
  }

  barCellW(textW, hasExtra) {
    const trackW = textW - (hasExtra ? 92 : 60);
    return trackW >= 120 ? 8 : trackW >= 72 ? 6 : trackW >= 52 ? 4 : 0;
  }

  bar(id, label, g, color, t, extra = null, cellW = 6, nf = undefined) {
    const lit = g.pct == null ? 0 : Math.round(g.pct / 10);
    const low = g.pct != null && g.pct <= 20;
    const fillColor = low ? t.blocked : color;
    const meter = cellW > 0
      ? h_flex().flex_none().gap(1).children(Array.from({ length: 10 }, (_, i) =>
          div().w(cellW).h(6).bg(i < lit ? fillColor : `${t.raised}`).when(i < lit, (el) => el.border_t(1).border_color("#ffffff40"))))
      : div().flex_1().min_w(14).h(6).bg(`${t.raised}`).overflow_hidden()
          .child(div().h_full().w(`${Math.min(100, Math.max(0, g.pct ?? 0))}%`).bg(fillColor));
    return h_flex().id(id).w_full().min_w(0).h(12).gap(4).items_center().overflow_hidden().tooltip(g.tip)
      .child(div().w(22).flex_none().font_family(uiFont("Galmuri9", label, nf)).text_size(10).line_height(1.15).text_color(color).child(label))
      .child(meter)
      .child(div().flex_none().min_w(22).font_family(uiFont("Galmuri9", g.text, nf)).text_size(10).line_height(1.15).text_color(g.stale ? t.dim : t.foreground).child(g.text))
      .when(cellW > 0 && Boolean(extra), (el) => el.child(div().flex_1().min_w(0)))
      .when(Boolean(extra), (el) => el.child(extra));
  }

  inn(a, d, t, ctx = null) {
    const c = d?.context;
    if (!c || c.pct < 50 || (a.status !== "idle" && a.status !== "done") || !d.kind) return null;
    const busy = this.resting.has(a.address);
    const zh = ctx ? ctx.zh : isZh();
    const nf = ctx ? ctx.nf : undefined;
    const label = zh ? "旅馆" : "INN";
    return div().id(`inn-${a.address}`).flex_none().px(3).h(11).flex().items_center().border(1)
      .border_color(busy ? alpha(t.border, "60") : MEM).font_family(uiFont("Galmuri9", label, nf)).text_size(9).line_height(1.1).text_color(busy ? t.dim : MEM)
      .cursor_pointer().hover((s) => s.bg(alpha(MEM, "24")))
      .tooltip(busy
        ? (zh ? "正在旅馆休息…（已发送 /compact）" : "Resting at the inn… (/compact sent)")
        : (zh
          ? `在旅馆休整：向该 ${d.kind === "codex" ? "Codex" : "Claude"} 会话发送 /compact（剩余上下文 ${100 - c.pct}%）。`
          : `Rest at the inn: types /compact into this ${d.kind === "codex" ? "Codex" : "Claude"} session (${100 - c.pct}% context left).`))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (busy) return;
        const now = agents().find((x) => x.address === a.address);
        const nowSt = now ? effectiveAgentStatus(now.address, now.status, now.seq, this.settledHelp) : null;
        if (now && nowSt !== "idle" && nowSt !== "done") return;
        this.resting.add(a.address);
        cx.spawn(async (cx) => {
          try {
            await hc(["keys", a.address, "--", ..."/compact".split("")]);
            await hc(["keys", a.address, "enter"]);
          } catch {}
          cx.notify();
        });
        cx.timer.after(120000, (cx) => { this.resting.delete(a.address); cx.notify(); });
        cx.notify();
      })
      .child(label);
  }

  draftOf(address, dSum = null) {
    if (dSum) return dSum.byTerminal?.[address] ?? null;
    if (this.draftsSynced) return this.drafts?.byTerminal?.[address] ?? null;
    return this.drafts?.byTerminal?.[address] ?? shared("usagi.drafts")?.byTerminal?.[address] ?? null;
  }

  draftSummary() {
    if (this.draftsSynced) return this.drafts;
    return this.drafts?.total ? this.drafts : (shared("usagi.drafts") ?? summarizeDrafts({}));
  }

  draftBadge(id, count, headSize, tip, onClick = null, nf = undefined) {
    const label = `×${count}`;
    return h_flex().id(id).flex_none().h(headSize + 4).pl(4).pr(3).gap(2).items_center()
      .border(1).border_color(DRAFT_COLOR).bg("#2b1908ee")
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .when(Boolean(onClick), (el) => el.cursor_pointer().hover((s) => s.bg("#46280cf5").border_color("#ffe066"))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }))
      .child(div().flex_none().font_family(uiFont("Galmuri9", label, nf)).text_size(headSize >= 18 ? 10 : 9).line_height(1.05).font_semibold().text_color("#ffe066").child(label))
      .child(image(ICON("draft-usagi")).size(headSize).flex_none());
  }

  card(a, ch, now, t, act, cx, width, pane, tab, ctx = null) {
    const compact = width < 244;
    const tiny = width < 194;
    if (!compact) this.ensureLayers(ch, cx);
    const zh = ctx ? ctx.zh : isZh();
    const nf = ctx ? ctx.nf : undefined;
    const lang = zh ? "zh-CN" : "en";
    const cName = charName(ch, lang);
    const f = this.facts(a, ctx);
    const d = deedsOf(a.address, ctx ? ctx.deedsMap : undefined);
    const hk = hookOf(a.address, now, ctx);
    const hfx = hk ? (HOOK_FX[hk.status] ?? HOOK_FX.allow) : null;
    const dSum = ctx ? ctx.dSum : this.draftSummary();
    const draft = this.draftOf(a.address, dSum);
    const tabDraftCount = draft ? Math.max(1, (dSum.byTab?.[a.tab] ?? []).length) : 0;
    const activeSpaceId = ctx ? ctx.activeSpaceId : (focused()?.space ?? spaces().find((s) => s.active)?.id ?? null);
    const otherSpace = Boolean(draft && a.space && activeSpaceId && a.space !== activeSpaceId);
    if (!compact && hfx) this.ensureFamily(FX_FAMILY, cx);
    const q = asks(a, d, ctx ? ctx.seenQuestions : this.seenQuestions);
    const askOpacity = this.animTick % 2 === 0 ? 1 : 0.45;
    const info = pane ? { ...a, ...pane, app: pane.app || a.app, program: pane.program ?? a.program } : a;
    const icon = agentIconFor(info);
    const label = displayNameFor(a, pane, tab, f.title);
    const frame = a.status === "blocked" ? t.blocked : hfx ? hfx.color : draft ? DRAFT_COLOR : q ? ASK : a.focused ? t.accent : alpha(t.border, "80");
    const statusColor = hfx && a.status !== "blocked" ? hfx.color : draft && a.status !== "blocked" ? DRAFT_COLOR : q ? ASK : t[a.status] ?? t.dim;
    const tagColor = f.codex ? t.unknown : t.accent;
    const g = gauges(f.usage, now, lang);
    const who = [f.account ?? (f.pending ? (zh ? "检查账号中" : "checking account") : null), f.model].filter(Boolean).join(" · ");
    const line = battleLine(ch, a.status, act, lang);
    const animName = hfx ? hfx.anim : draft && a.status !== "working" ? "alert" : line.anim;
    const statusText = hfx && a.status !== "blocked" ? hfx.status(zh)
      : draft && a.status !== "blocked" && a.status !== "working" ? (zh ? "未发送" : "Draft")
      : a.status === "working" ? actingLabel(line.anim, lang) : q ? statusTextFor("asks", zh) : statusTextFor(a.status, zh);
    const out = hfx ? [hfx.chip(zh), hfx.color, hookTip(hk, zh)] : outcomeChip(d, t, now, zh);
    const visualW = tiny ? 32 : compact ? 44 : SOLO_W;
    const gapX = compact ? 6 : 7;
    const textW = Math.max(72, width - 20 - 12 - visualW - gapX);
    const shortAction = line.text.startsWith(`${cName} · `) ? line.text.slice(cName.length + 3)
      : line.text.startsWith(`${cName}: `) ? line.text.slice(cName.length + 2)
        : line.text.startsWith(`${cName}：`) ? line.text.slice(cName.length + 1)
          : line.text.startsWith(`${cName} `) ? line.text.slice(cName.length + 1) : line.text;
    const draftLine = draft
      ? `${otherSpace && a.space_name ? `[${a.space_name}] ` : ""}${zh ? "✎ 有未发送消息" : "✎ Unsent draft"}`
      : "";
    const isCollapsedHere = isCollapsedAgent(a, pane, ctx);
    const collapsedSuffix = isCollapsedHere ? (zh ? " · 已收起" : " · Collapsed") : "";
    const subBase = hfx ? hfx.line(hk, zh) : draft ? draftLine : (who || (isAgent(a) ? "" : shortAction));
    const subLine = isCollapsedHere && !hfx && !draft ? `${subBase}${subBase ? collapsedSuffix : (zh ? "已收起 · 点击展开" : "Collapsed · click to expand")}` : subBase;
    const innBtn = !tiny && d?.context ? this.inn(a, d, t, ctx) : null;
    const cellW = this.barCellW(textW, Boolean(innBtn));
    const showTag = !hfx && !draft && isAgent(a) && textW >= 200 && !/claude|codex/i.test(label);
    const grp = groupOf(ch);
    const roleText = charRole(ch, lang);
    const grpText = grp ? ` · ${zh ? grp.zh : grp.en}` : "";
    const collapsedCardTip = isCollapsedHere
      ? (zh ? "\n▼ 该窗口已收起 · 点击卡片自动展开并跳转" : "\n▼ Window collapsed · click card to auto-expand & focus")
      : "";
    const draftTip = draft
      ? (zh
        ? `\n✎ 未发送消息 (${tabDraftCount} 个窗口待发送)\n点击跳转到该窗口并旋转高亮全部未发送窗格`
        : `\n✎ Unsent draft (${tabDraftCount} pane${tabDraftCount > 1 ? "s" : ""} in tab)\nClick to jump and highlight all unsent panes`)
      : "";
    const tip = `${label} · ${cName} (${roleText}${grpText}) "${ch.cry}"\n${hfx ? hookTip(hk, zh) : q ? `${zh ? "向你提问" : "Asks you"}: ${d.question.text}` : line.detail ? `${line.text}  ${line.detail}` : line.text}${collapsedCardTip}${draftTip}`;
    const helpLabel = zh ? "求助!" : "HELP!";
    const helpTip = zh ? "在此快捷回复 (求助!, Ctrl+Shift+H)" : "Answer it here (HELP!, Ctrl+Shift+H)";
    const sceneId = ctx ? ctx.sceneId : shared("usagi.scene");
    const avatar = compact
      ? div().relative().flex_none().size(visualW).border(hfx || draft ? 2 : 1).border_color(hfx ? hfx.color : draft ? DRAFT_COLOR : alpha(frame, "a0")).overflow_hidden()
        .child(image(facePath(ch)).size(visualW - (hfx || draft ? 4 : 2)))
        .when(Boolean(hfx), (el) => {
          const pop = typeof hfx.pop === "function" ? hfx.pop(zh) : hfx.pop;
          return el.child(div().id(`hk-pop-${a.address}`).absolute().right(0).top(0).px(2)
            .bg(hfx.bg).border_l(1).border_b(1).border_color(hfx.color).font_family(uiFont("Galmuri9", pop[0], nf)).text_size(9).text_color(hfx.color)
            .frames(pop, 260));
        })
        .when(!hfx && Boolean(draft) && tiny, (el) => el.child(div().absolute().left(0).top(0)
          .child(this.draftBadge(`dr-av-${a.address}`, tabDraftCount, 13, null, null, nf))))
        .when(!hfx && !draft && q, (el) => el.child(div().id(`ask-${a.address}`).absolute().right(1).top(0).text_size(12).font_semibold().text_color(ASK)
          .opacity(askOpacity).child("?")))
      : div().relative().flex_none().w(SOLO_W).h(SPR_H).border(0).overflow_hidden()
        .child(image(backdrop(sceneId, true)).absolute().left(0).top(0).w(SOLO_W).h(SPR_H).when(!hfx && !draft && a.status === "idle" && !q, (el) => el.opacity(0.7)))
        .when(Boolean(hfx), (el) => el.child(div().id(`hk-glow-${a.address}`).absolute().inset(0).bg(hfx.glow)
          .loop("opacity", { from: 0.08, to: 0.65, period: hk.status === "allow" ? 560 : 240 })))
        .when(!hfx && Boolean(draft), (el) => el.child(div().id(`dr-glow-${a.address}`).absolute().inset(0).bg(alpha(DRAFT_COLOR, "1a")).border(1).border_color(alpha(DRAFT_COLOR, "b8"))))
        .child(div().id(`spr-wrap-${a.address}`).absolute().left(0).top(0)
          .when(hfx?.shake === "x", (el) => el.loop("left", { from: -3, to: 3, period: 110 }))
          .when(hfx?.shake === "y", (el) => el.loop("top", { from: -3, to: 1, period: 220 }))
          .when(hfx?.shake === "float", (el) => el.loop("top", { from: -2, to: 0, period: 420 }))
          .child(sprite(ch, animName, true, `spr-${a.address}`, this.layers, this.animTick)))
        .when(Boolean(hfx), (el) => {
          const fx1 = fxOverlay(hfx.fxLayer, `hk-fx1-${a.address}`, this.layers);
          const fx2 = fxOverlay(hfx.wordLayer, `hk-fx2-${a.address}`, this.layers);
          return el
            .when(Boolean(fx1), (e) => e.child(fx1))
            .when(Boolean(fx2), (e) => e.child(fx2))
            .child(div().id(`hk-aura-${a.address}`).absolute().inset(0).border(2).border_color(hfx.color)
              .loop("opacity", { from: 0.3, to: 1, period: hk.status === "allow" ? 600 : 300 }))
            .child(div().id(`hk-bar-${a.address}`).absolute().left(1).right(1).bottom(1).h(13).flex().items_center().justify_center()
              .bg(hfx.bg).border_t(1).border_color(alpha(hfx.color, "c0")).font_family(uiFont("Galmuri9", hfx.banner(zh)[0], nf)).text_size(9).text_color(hfx.color)
              .frames(hfx.banner(zh), 420));
        })
        .when(!hfx && Boolean(draft), (el) => el.child(div().id(`dr-bar-${a.address}`).absolute().left(1).right(1).bottom(1).h(13).flex().items_center().justify_center()
          .bg("#2b1908e6").border_t(1).border_color(alpha(DRAFT_COLOR, "c0")).font_family(uiFont("Galmuri9", zh ? "未发送" : "DRAFT", nf)).text_size(9).line_height(1.1).text_color("#ffe066")
          .child(zh ? "✎ 未发送" : "✎ DRAFT")))
        .when(!hfx && !draft && q, (el) => el.child(div().id(`ask-${a.address}`).absolute().right(2).top(0).text_size(16).font_semibold().text_color(ASK)
          .opacity(askOpacity).child("?")));
    return h_flex().id(`party-${a.address}`).w_full().min_w(0).flex_none().p(4).gap(gapX).items_center().overflow_hidden().tooltip(tip)
      .bg(hfx ? alpha(hfx.color, "18") : draft ? alpha(DRAFT_COLOR, "18") : a.focused ? alpha(t.accent, "14") : alpha(t.background, "4d")).border(2).border_color(frame)
      .cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.go(a, cx))
      .child(avatar)
      .child(
        v_flex().flex_1().min_w(0).gap(3).overflow_hidden()
          .child(h_flex().w_full().min_w(0).gap(5).items_center().overflow_hidden()
            .when(a.focused, (el) => el.child(svg(ICON("cursor")).size(10).flex_none().text_color(t.accent)))
            .when(Boolean(icon), (el) => el.child(this.agentLogo(icon, 14, t)))
            .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri11", label, nf)).line_height(1.15).text_color(t.foreground).child(label))
            .when(!hfx && Boolean(draft) && !tiny, (el) => el.child(this.draftBadge(`dr-chip-${a.address}`, tabDraftCount, 15, null, null, nf)))
            .when(Boolean(out) && textW >= 100 && !draft, (el) => el.child(div().id(`out-${a.address}`).flex_none().px(3).border(1).border_color(out[1])
              .bg(hfx ? alpha(out[1], "1e") : alpha(t.background, "00"))
              .font_family(uiFont("Galmuri9", out[0], nf)).text_size(9).line_height(1.15).text_color(out[1]).tooltip(out[2]).child(out[0])))
            .when(!hfx || a.status === "blocked" || textW < 100, (el) => el.child(a.status === "blocked"
              ? div().id(`help-${a.address}`).flex_none().px(3).border(1).border_color(t.blocked).font_family(uiFont("Galmuri9", helpLabel, nf)).text_size(10).line_height(1.15)
                .text_color(t.blocked).cursor_pointer().hover((s) => s.bg(alpha(t.blocked, "30"))).tooltip(helpTip)
                .on_mouse_down("left", (_e, cx) => {
                  cx.stop_propagation();
                  if (!checking()) setShared("usagi.helpOpen", mergeHelpOpenState(shared("usagi.helpOpen"), { armUntil: Date.now() + 800, terminal: a.address }));
                })
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  this.openHelpDialog(a, hk);
                })
                .child(helpLabel)
              : tiny
                ? div().flex_none().size(7).bg(hfx ? hfx.color : draft ? DRAFT_COLOR : a.status === "working" ? t.working : statusColor)
                : div().flex_none().font_family(uiFont("Galmuri9", statusText, nf)).text_size(10).line_height(1.15).text_color(hfx ? hfx.color : draft && a.status !== "working" ? DRAFT_COLOR : a.status === "working" ? t.working : statusColor).child(statusText))))
          .child(h_flex().w_full().min_w(0).gap(5).items_center().overflow_hidden().font_family(uiFont("Galmuri9", subLine, nf)).text_size(10).line_height(1.15)
            .child((textW >= 165 ? div().flex_none() : div().flex_shrink(1).min_w(0).truncate()).font_family(uiFont("Galmuri9", cName, nf)).text_color(ch.color).child(cName))
            .when(Boolean(subLine), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(hfx ? hfx.color : draft ? "#ffd99a" : t.dim).child(subLine)))
            .when(showTag, (el) => el.child(div().flex_none().px(3).border(1).border_color(tagColor).text_color(tagColor).child(f.codex ? "Codex" : "Claude"))))
          .when(isAgent(a), (el) => el
            .child(this.bar(`hp-${a.address}`, "HP", g.hp, "#7fe0b8", t, null, cellW, nf))
            .child(this.bar(`mp-${a.address}`, "MP", g.mp, "#86b4ff", t, null, cellW, nf))
            .when(Boolean(d?.context), (el) => el.child(this.bar(`mem-${a.address}`, "MEM", memGauge(d.context, zh), MEM, t, innBtn, cellW, nf)))),
      );
  }

  openHelpDialog(a, hk) {
    if (!a?.address) return;
    if (!checking()) setShared("usagi.helpOpen", mergeHelpOpenState(shared("usagi.helpOpen"), { open: true, terminal: a.address, at: Date.now() }));
    const hookBlocked = Boolean(hk && (hk.status === "blocked" || hk.status === "error"));
    const vp = globalThis.window?.viewport_size?.();
    const z = Number(settings()?.zoom) || 1;
    const vw = vp?.width ? vp.width / z : 1440;
    const vh = vp?.height ? vp.height / z : 900;
    const width = hookBlocked ? 620 : Math.max(660, Math.min(860, Math.round(vw * 0.86)));
    const height = hookBlocked ? 470 : Math.max(520, Math.min(680, Math.round(vh * 0.86)));
    openOverlay({ mod: "usagi-help", kind: "dialog", width, height, frame: "none", props: { terminal: a.address, ...(hookBlocked ? { hookOnly: true } : {}) } });
  }

  clearDoneAlert(addr, cx = null) {
    let dirty = false;
    if (addr && this.unseenDone?.[addr]) {
      this.unseenDone = markDoneViewed(this.unseenDone, addr);
      if (this.prevStatusByAddr?.[addr] === "done") {
        this.dismissedDone = { ...(this.dismissedDone ?? {}), [addr]: true };
        if (!checking()) setShared("usagi.dismissedDone", this.dismissedDone);
      }
      this.hasUnseenDone = Object.keys(this.unseenDone).length > 0;
      if (!checking()) setShared("usagi.unseenDone", this.unseenDone);
      dirty = true;
    }
    if (addr) {
      const nextSeenQ = markQuestionSeen(this.seenQuestions, addr, deedsOf(addr));
      if (nextSeenQ !== this.seenQuestions) {
        this.seenQuestions = nextSeenQ;
        if (!checking()) setShared("usagi.seenQuestions", this.seenQuestions);
        dirty = true;
      }
    }
    if (dirty && cx) cx.notify();
  }

  go(a, cx = null) {
    if (a?.address) delete this.probedBlockedSig[a.address];
    this.clearDoneAlert(a.address, cx);
    const liveP = panes().find((q) => (a.pane && q.pane === a.pane) || (a.address && q.terminal === a.address)) ?? null;
    if (isCollapsedAgent(a, liveP)) {
      if (!checking()) {
        setShared("usagi.expandRequest", { terminal: a.address, pane: liveP?.pane ?? a.pane ?? null, nonce: Date.now() });
      }
    } else if (a.unreported) {
      run("pane.focus", { pane: liveP?.pane ?? a.pane });
    } else {
      run("agent.focus", { terminal: a.address });
    }
    if (cx) cx.notify();
    const dSum = this.draftSummary();
    const targets = flashTargetsForAgent(a, dSum);
    if (targets.length > 0) {
      const now = Date.now();
      setShared("usagi.draftFlash", {
        terminals: targets,
        tab: a.tab ?? null,
        until: now + DRAFT_FLASH_MS,
        nonce: now,
      });
    }
  }

  jumpDraft(list, cx = null) {
    const dSum = this.draftSummary();
    const activeSpaceId = focused()?.space ?? spaces().find((s) => s.active)?.id ?? null;
    const target = pickNextDraftAgent(list, dSum, activeSpaceId, this.lastDraftTab);
    if (!target) return;
    this.lastDraftTab = target.tab ?? target.address;
    this.go(target, cx);
  }

  jumpDone(list, cx = null, targetList = null) {
    const pool = targetList ?? list.filter((a) => Boolean(this.unseenDone?.[a.address]));
    const target = pool[0] ?? null;
    if (!target) return;
    this.go(target, cx);
  }

  flowingBorderEls(width, idPrefix) {
    const segs = flowingBorderGeometry(width, 26, this.doneFlowPhase, DONE_FLOW_STEPS);
    return segs.map((s) => {
      let el = div().id(`${idPrefix}-${s.key}`).absolute().w(s.w).h(s.h).bg(s.color);
      if (s.left != null) el = el.left(s.left);
      if (s.right != null) el = el.right(s.right);
      if (s.top != null) el = el.top(s.top);
      if (s.bottom != null) el = el.bottom(s.bottom);
      return el;
    });
  }

  row(a, ch, now, t, width, pane, tab, ctx = null) {
    const zh = ctx ? ctx.zh : isZh();
    const nf = ctx ? ctx.nf : undefined;
    const lang = zh ? "zh-CN" : "en";
    const cName = charName(ch, lang);
    const f = this.facts(a, ctx);
    const g = gauges(f.usage, now, lang);
    const d = deedsOf(a.address, ctx ? ctx.deedsMap : undefined);
    const m = d?.context ? memGauge(d.context, zh) : null;
    const dSum = ctx ? ctx.dSum : this.draftSummary();
    const draft = this.draftOf(a.address, dSum);
    const doneAlert = Boolean(this.unseenDone?.[a.address]);
    const tabDraftCount = draft ? Math.max(1, (dSum.byTab?.[a.tab] ?? []).length) : 0;
    const info = pane ? { ...a, ...pane, app: pane.app || a.app, program: pane.program ?? a.program } : a;
    const icon = agentIconFor(info);
    const label = displayNameFor(a, pane, tab, f.title);
    const inn = !draft && !doneAlert && width >= 205 ? this.inn(a, d, t, ctx) : null;
    const showName = !draft && width >= (doneAlert ? 268 : 244);
    const showMetrics = !draft && !doneAlert && width >= 340;
    const showStatus = width >= 195;
    const grp = groupOf(ch);
    const roleText = charRole(ch, lang);
    const grpText = grp ? ` · ${zh ? grp.zh : grp.en}` : "";
    const draftLabel = zh ? "未发送" : "Draft";
    const doneLabel = zh ? "已完成" : "Done";
    const isRowCollapsed = isCollapsedAgent(a, pane, ctx);
    const statusLabel = isRowCollapsed && a.status === "idle" ? (zh ? "已收起" : "Collapsed") : statusTextFor(a.status, zh);
    const doneTip = doneAlert
      ? (zh ? "\n★ 任务已完成 · 点击查看后提醒消失" : "\n★ Task completed · click to view and dismiss")
      : "";
    const dockTip = a.docked
      ? (zh ? "\n▼ 已收起至底部标题栏 · 点击展开并聚焦" : "\n▼ Collapsed in bottom bar · click to expand & focus")
      : isRowCollapsed
        ? (zh ? "\n▼ 已收起为标题栏 · 点击展开并聚焦" : "\n▼ Collapsed to title bar · click to expand & focus")
        : "";
    const draftTip = draft
      ? (zh
        ? `\n✎ 未发送消息 (${tabDraftCount} 个窗口待发送)\n点击跳转到该窗口并旋转高亮全部未发送窗格`
        : `\n✎ Unsent draft (${tabDraftCount} pane${tabDraftCount > 1 ? "s" : ""} in tab)\nClick to jump and highlight all unsent panes`)
      : "";
    const tip = `${label} · ${cName} (${roleText}${grpText})\n${[f.account, f.model].filter(Boolean).join(" · ") || battleLine(ch, a.status, null, lang).text}${g.hp?.tip ? `\n${g.hp.tip}` : ""}${m ? `\n${m.tip}` : ""}${doneTip}${dockTip}${draftTip}`;
    const hopY = doneAlert ? completionHopOffset(this.doneFlowPhase) : 0;
    const avatarEl = doneAlert
      ? div().id(`dn-av-${a.address}`).relative().size(20).flex_none()
        .child(div().id(`dn-hop-${a.address}`).absolute().left(1).top(hopY).size(18)
          .child(image(facePath(ch)).size(18)))
        .child(div().absolute().right(-1).top(-1).font_family(uiFont("Galmuri9", "★", nf)).text_size(8.5).line_height(1).text_color("#ffe066")
          .child(completionSparkleGlyph(this.doneFlowPhase)))
      : image(facePath(ch)).size(18).flex_none();

    const inner = h_flex().id(`party-${a.address}`).w_full().min_w(0).flex_none().h(26).px(4).gap(5).items_center().overflow_hidden().tooltip(tip)
      .bg(doneAlert ? alpha(DONE_COLOR, "1a") : draft ? alpha(DRAFT_COLOR, "1a") : a.focused ? alpha(t.accent, "14") : alpha(t.background, "33"))
      .border(doneAlert || draft ? 2 : 1)
      .border_color(doneAlert ? alpha(DONE_COLOR, "c8") : draft ? DRAFT_COLOR : a.focused ? t.accent : alpha(t.border, "50"))
      .cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.go(a, cx))
      .child(avatarEl)
      .when(Boolean(icon), (el) => el.child(this.agentLogo(icon, 14, t)))
      .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri11", label, nf)).line_height(1.15).text_color(doneAlert || draft ? t.foreground : a.status === "idle" ? t.muted : t.foreground).child(label))
      .when(Boolean(draft), (el) => el.child(
        h_flex().id(`dr-row-${a.address}`).flex_none().h(17).px(4).gap(3).items_center()
          .border(1).border_color(DRAFT_COLOR).bg("#2b1908ee")
          .when(tabDraftCount > 1, (b) => b.child(div().flex_none().font_family(uiFont("Galmuri9", `×${tabDraftCount}`, nf)).text_size(9).line_height(1.05).font_semibold().text_color("#ffe066").child(`×${tabDraftCount}`)))
          .child(image(ICON("draft-usagi")).size(13).flex_none())
          .child(div().flex_none().font_family(uiFont("Galmuri9", draftLabel, nf)).text_size(9.5).line_height(1.1).font_semibold().text_color("#ffe066").child(draftLabel)),
      ))
      .when(showName, (el) => el.child(div().flex_none().max_w(84).truncate().font_family(uiFont("Galmuri9", cName, nf)).text_size(10).line_height(1.15).text_color(ch.color).child(cName)))
      .when(showMetrics && g.hp?.pct != null, (el) => el.child(div().flex_none().font_family(uiFont("Galmuri9", "HP", nf)).text_size(10).line_height(1.15).text_color(g.hp.pct <= 20 ? t.blocked : t.dim).child(`HP ${g.hp.pct}%`)))
      .when(showMetrics && m?.pct != null && m.pct <= 50, (el) => el.child(div().flex_none().font_family(uiFont("Galmuri9", "MEM", nf)).text_size(10).line_height(1.15).text_color(m.pct <= 20 ? t.blocked : MEM).child(`MEM ${m.pct}%`)))
      .when(Boolean(inn), (el) => el.child(inn))
      .when(doneAlert, (el) => el.child(
        h_flex().id(`dn-pill-${a.address}`).flex_none().h(17).px(5).gap(3).items_center()
          .border(1).border_color(DONE_COLOR).bg("#0c2a21ee")
          .child(div().flex_none().font_family(uiFont("Galmuri9", "★", nf)).text_size(9).line_height(1.05).text_color("#ffe066").child("★"))
          .child(div().flex_none().font_family(uiFont("Galmuri9", doneLabel, nf)).text_size(9.5).line_height(1.1).font_semibold().text_color("#b9fce1").child(doneLabel)),
      ))
      .when(!doneAlert, (el) => el.child(showStatus
        ? div().flex_none().font_family(uiFont("Galmuri9", statusLabel, nf)).text_size(10).line_height(1.15).text_color(t.dim).child(statusLabel)
        : div().flex_none().size(6).bg(draft ? DRAFT_COLOR : (t[a.status] ?? t.dim))));

    if (!doneAlert) return inner;
    const rowW = Math.max(120, Math.round(width - 12));
    return div().id(`party-done-flow-${a.address}`).relative().w_full().min_w(0).h(26).flex_none().overflow_hidden()
      .child(inner)
      .children(this.flowingBorderEls(rowW, `dnf-${a.address}`));
  }

  compact(a, ch, now, t, pane, tab, ctx = null) {
    const zh = ctx ? ctx.zh : isZh();
    const nf = ctx ? ctx.nf : undefined;
    const lang = zh ? "zh-CN" : "en";
    const cName = charName(ch, lang);
    const f = this.facts(a, ctx);
    const hk = hookOf(a.address, now, ctx);
    const hfx = hk ? (HOOK_FX[hk.status] ?? HOOK_FX.allow) : null;
    const dSum = ctx ? ctx.dSum : this.draftSummary();
    const draft = this.draftOf(a.address, dSum);
    const doneAlert = Boolean(this.unseenDone?.[a.address]);
    const tabDraftCount = draft ? Math.max(1, (dSum.byTab?.[a.tab] ?? []).length) : 0;
    const info = pane ? { ...a, ...pane, app: pane.app || a.app, program: pane.program ?? a.program } : a;
    const icon = agentIconFor(info);
    const label = displayNameFor(a, pane, tab, f.title);
    const d = deedsOf(a.address, ctx ? ctx.deedsMap : undefined);
    const color = hfx ? hfx.color : doneAlert ? DONE_COLOR : draft ? DRAFT_COLOR : asks(a, d, ctx ? ctx.seenQuestions : this.seenQuestions) ? ASK : t[a.status] ?? null;
    const tip = `${label} · ${cName}\n${hfx ? hookTip(hk, zh) : doneAlert ? (zh ? "★ 已完成（点击查看）" : "★ Done (click to view)") : draft ? (zh ? `✎ 未发送消息 (×${tabDraftCount})` : `✎ Unsent draft (×${tabDraftCount})`) : statusTextFor(a.status, zh)}`;
    return div().id(`party-${a.address}`).relative().size(36).flex_none().border(2).tooltip(tip)
      .border_color(a.status === "blocked" ? t.blocked : hfx ? hfx.color : doneAlert ? DONE_COLOR : draft ? DRAFT_COLOR : a.focused ? t.accent : alpha(t.border, "80"))
      .cursor_pointer().on_click((_e, cx) => this.go(a, cx))
      .child(doneAlert
        ? div().id(`dn-rail-hop-${a.address}`).relative().size(32).top(completionHopOffset(this.doneFlowPhase)).child(image(facePath(ch)).size(32))
        : image(facePath(ch)).size(32))
      .when(Boolean(hfx), (el) => {
        const pop = typeof hfx.pop === "function" ? hfx.pop(zh) : hfx.pop;
        return el.child(div().id(`hk-rail-${a.address}`).absolute().right(0).top(0).px(2)
          .bg(hfx.bg).border_l(1).border_b(1).border_color(hfx.color).font_family(uiFont("Galmuri9", pop[0], nf)).text_size(8).text_color(hfx.color)
          .frames(pop, 260));
      })
      .when(!hfx && doneAlert, (el) => el.child(div().id(`dn-rail-${a.address}`).absolute().right(0).top(0).px(2)
        .bg("#0c2a21ee").border_l(1).border_b(1).border_color(DONE_COLOR).font_family(uiFont("Galmuri9", "★", nf)).text_size(8).text_color("#ffe066")
        .child("★")))
      .when(!hfx && Boolean(draft), (el) => el.child(div().id(`dr-rail-${a.address}`).absolute().left(0).top(0).px(2)
        .bg("#2b1908ee").border_r(1).border_b(1).border_color(DRAFT_COLOR).font_family(uiFont("Galmuri9", `×${tabDraftCount}`, nf)).text_size(8).text_color("#ffe066")
        .child(`×${tabDraftCount}`)))
      .when(Boolean(icon), (el) => el.child(div().absolute().left(0).bottom(0).size(13).flex().items_center().justify_center()
        .bg(alpha(t.background, "d8")).border_t(1).border_r(1).border_color(alpha(t.border, "90"))
        .child(this.agentLogo(icon, 11, t))))
      .when(Boolean(color) && (Boolean(hfx) || doneAlert || Boolean(draft) || a.status !== "idle"), (el) => el.child(div().absolute().right(0).bottom(0).size(8).bg(color).border(1).border_color(alpha(t.background, ""))));
  }

  render(cx) {
    const t = theme();
    const sp = spaces();
    const reported = agents();
    const ps = panes();
    const liveTerms = terminals();
    const fNow = focused();
    const winNow = window();
    const paneByPane = new Map(ps.map((q) => [q.pane, q]));
    const paneByTerm = new Map(ps.filter((q) => q.terminal).map((q) => [q.terminal, q]));
    const tabById = new Map(sp.flatMap((s) => (s.tabs ?? []).map((tb) => [tb.id, tb])));
    const paneOf = (a) => paneByPane.get(a.pane) ?? paneByTerm.get(a.address) ?? null;
    const tabOf = (a) => tabById.get(a.tab) ?? null;
    const spaceAt = new Map(sp.map((s, i) => [s.id, i]));
    const focusedPaneId = fNow?.pane ?? null;
    const sharedActs = shared("usagi.activity") ?? null;
    const rawDocked = shared("usagi.collapsedDocked");
    const collapsedInlineMap = shared("usagi.collapsedInline");
    const collapsedDockedSet = new Set(Array.isArray(rawDocked) ? rawDocked.map((e) => e?.terminal).filter(Boolean) : []);
    const collapsedInlineTerms = new Set(
      collapsedInlineMap && typeof collapsedInlineMap === "object"
        ? Object.values(collapsedInlineMap).map((e) => e?.terminal).filter(Boolean)
        : [],
    );
    const isCollapsedQuick = (a) => {
      if (a.docked || (a.address && collapsedDockedSet.has(a.address))) return true;
      if (!collapsedInlineMap || typeof collapsedInlineMap !== "object") return false;
      const pid = paneOf(a)?.pane ?? a.pane;
      return Boolean((pid && pid in collapsedInlineMap) || (a.address && collapsedInlineTerms.has(a.address)));
    };
    const unrep = unreported(reported, sp, ps).map((a) => ({ ...a, status: this.activity[a.address]?.status ?? sharedActs?.[a.address]?.status ?? "idle" }));
    const docked = dockedAgents(new Set([...reported, ...unrep].map((a) => a.address)), this.activity, rawDocked, liveTerms, sp, sharedActs);
    const rawItems = [...reported, ...unrep, ...docked];
    const sRec = reconcileSettledHelp(this.settledHelp, shared("usagi.settledHelp"), rawItems);
    this.settledHelp = sRec.settled;
    for (const pruned of sRec.prunedAddrs) delete this.probedBlockedSig[pruned];
    if (!checking() && sRec.sharedChanged) {
      setShared("usagi.settledHelp", { ...this.settledHelp });
    }
    const list = rawItems
      .map((a, i) => [{
        ...a,
        rawStatus: a.status,
        status: effectiveAgentStatus(a.address, a.status, a.seq ?? null, this.settledHelp),
        focused: Boolean(a.focused || (focusedPaneId && a.pane === focusedPaneId)),
        collapsed: isCollapsedQuick(a),
      }, i])
      .sort(([a, i], [b, j]) => (spaceAt.get(a.space) ?? 0) - (spaceAt.get(b.space) ?? 0) || a.tab_index - b.tab_index || i - j).map(([a]) => a);
    const orderList = reported.map((a) => a.address);
    const orderKey = orderList.join("\u0001");
    if (orderKey !== this.lastAgentOrderKey) {
      this.lastAgentOrderKey = orderKey;
      setAgentOrder(orderList);
    }
    const now = Date.now();
    const winActive = winNow?.active !== false && winNow?.visible !== false;
    const curFocusedTerm = fNow?.terminal
      ?? (fNow?.pane ? paneByPane.get(fNow.pane)?.terminal : null)
      ?? list.find((a) => a.focused && !a.collapsed)?.address
      ?? null;
    const wasReconcileReady = this.reconcileReady;
    const prevFocusBefore = this.prevFocusedAddr;
    const prevWinBefore = this.prevWindowActive;
    const curStatusMap = Object.fromEntries(list.filter((a) => a?.address).map((a) => [a.address, a.status ?? null]));
    const ext = applyExternalDoneDismissals({
      unseen: this.unseenDone,
      dismissed: this.dismissedDone,
      externalDismissedAt: shared("usagi.doneDismissedAt"),
      statusByAddr: curStatusMap,
    });
    if (ext.changed) {
      this.unseenDone = ext.unseen;
      this.dismissedDone = ext.dismissed;
    }
    const rec = reconcileUnseenDone({
      prevStatusByAddr: this.prevStatusByAddr,
      prevUnseen: this.unseenDone,
      prevDismissed: this.dismissedDone,
      prevFocusedAddr: prevFocusBefore,
      prevWindowActive: prevWinBefore,
      windowActive: winActive,
      focusedAddr: curFocusedTerm,
      initialized: wasReconcileReady,
      agentsList: list,
      now,
    });
    this.reconcileReady = true;
    this.prevStatusByAddr = rec.statusByAddr;
    this.prevFocusedAddr = rec.focusedAddr;
    this.prevWindowActive = rec.windowActive;
    this.unseenDone = rec.unseen;
    this.dismissedDone = rec.dismissed;
    if (!checking() && (rec.changed || ext.changed) && JSON.stringify(shared("usagi.unseenDone") ?? {}) !== JSON.stringify(this.unseenDone)) {
      setShared("usagi.unseenDone", this.unseenDone);
    }
    if (!checking() && (rec.dismissedChanged || ext.changed) && JSON.stringify(shared("usagi.dismissedDone") ?? {}) !== JSON.stringify(this.dismissedDone)) {
      setShared("usagi.dismissedDone", this.dismissedDone);
    }

    const deedsMap = shared("usagi.deeds")?.terminals ?? null;
    const sharedSeenQ = shared("usagi.seenQuestions");
    const baseSeenQ = sharedSeenQ && typeof sharedSeenQ === "object"
      ? { ...this.seenQuestions, ...sharedSeenQ }
      : this.seenQuestions;
    const qRec = reconcileSeenQuestions({
      prevSeen: baseSeenQ,
      prevFocusedAddr: prevFocusBefore,
      prevWindowActive: prevWinBefore,
      windowActive: winActive,
      focusedAddr: curFocusedTerm,
      initialized: wasReconcileReady,
      agentsList: list,
      deedsMap,
    });
    this.seenQuestions = qRec.seen;
    if (!checking() && (qRec.changed || JSON.stringify(sharedSeenQ ?? {}) !== JSON.stringify(this.seenQuestions))) {
      setShared("usagi.seenQuestions", this.seenQuestions);
    }

    const termByAddr = new Map(liveTerms.filter((k) => k?.address && k.state !== "exited").map((k) => [k.address, k]));

    const prefs = shared("usagi.prefs");
    const zh = prefs?.lang === "zh-CN";
    const nf = Boolean(prefs?.normalFont);
    const leadId = prefs?.protagonist;
    const lead = protagonistOf(leadId);
    const stored = shared("usagi.party") ?? {};
    const picks = settle(stored, entriesFor(sp, list), this.jobs, leadId);
    if (canCommitParty(this.jobsLoaded, stored, prefs, this.prefsWaitDone) && JSON.stringify(picks) !== JSON.stringify(stored)) {
      setShared("usagi.party", picks);
    }
    const brief = JSON.stringify(shared("usage.accounts") ?? null);
    if (this.lastShared !== null && brief !== this.lastShared) this.load(cx);
    this.lastShared = brief;
    const helpOverlayOpen = isHelpDialogOpenOrArmed(shared("usagi.helpOpen"), now);
    if (!checking() && winNow?.visible !== false) {
      for (const addr of Object.keys(this.probedBlockedSig)) {
        if (!winActive || helpOverlayOpen || addr !== rec.focusedAddr) delete this.probedBlockedSig[addr];
      }
      // Immediate 0ms-dispatch 1-shot screen check when an open focused terminal in an active window reports raw `status === "blocked"`
      // (while `usagi-help` overlay is NOT open): clears sticky post-answer `HELP!` in ~8ms while keeping genuine confirmation prompts intact.
      if (winActive && !helpOverlayOpen && rec.focusedAddr) {
        const focItem = list.find((a) => a.address === rec.focusedAddr);
        const tok = focItem ? (focItem.seq != null ? String(focItem.seq) : "*") : null;
        if (
          focItem
          && !isHermes(focItem)
          && !focItem.unreported
          && !focItem.docked
          && focItem.rawStatus === "blocked"
          && this.settledHelp[rec.focusedAddr] !== tok
          && this.probedBlockedSig[rec.focusedAddr] !== tok
          && !this.inFlightBlockedProbe.has(rec.focusedAddr)
        ) {
          this.inFlightBlockedProbe.add(rec.focusedAddr);
          this.queueFastProbe(cx, [rec.focusedAddr], false);
        }
      }
      const reactiveTargets = [];
      if (this.reactiveFocusReady && curFocusedTerm !== this.reactiveFocusedTerm) {
        if (this.reactiveFocusedTerm) reactiveTargets.push(this.reactiveFocusedTerm);
        if (curFocusedTerm) reactiveTargets.push(curFocusedTerm);
      }
      this.reactiveFocusReady = true;
      this.reactiveFocusedTerm = curFocusedTerm;
      const draftByTerm = this.drafts?.byTerminal;
      const draftAddrs = draftByTerm ? Object.keys(draftByTerm) : [];
      if (draftAddrs.length) {
        const listByAddr = new Map(list.map((a) => [a.address, a]));
        const nextDraftSig = draftAddrs.map((addr) => {
          const a = listByAddr.get(addr);
          return `${addr}:${a?.status ?? ""}:${a?.seq ?? ""}:${a?.docked ? "d" : ""}`;
        }).join("|");
        if (this.reactiveDraftSig !== null && nextDraftSig !== this.reactiveDraftSig) {
          for (const addr of draftAddrs) reactiveTargets.push(addr);
        }
        this.reactiveDraftSig = nextDraftSig;
      } else {
        this.reactiveDraftSig = null;
      }
      if (reactiveTargets.length) {
        this.focusedUnchangedStreak = 0;
        this.queueReactiveProbe(cx, reactiveTargets);
      }
    }
    const dSum = this.draftSummary();
    const hookEffectsOff = prefs?.hookEffects === false;
    const ctx = {
      zh,
      nf,
      dSum,
      sceneId: shared("usagi.scene"),
      activeSpaceId: fNow?.space ?? sp.find((s) => s.active)?.id ?? null,
      termByAddr,
      claudeAccounts: shared("sessions.claude")?.accounts ?? [],
      codexAccounts: shared("sessions.codex")?.accounts ?? [],
      deedsMap,
      seenQuestions: this.seenQuestions,
      hookEffectsOff,
      hooksActive: hookEffectsOff ? null : (shared("usagi.hooks")?.active ?? null),
      collapsedDockedSet,
      collapsedInlineMap,
      collapsedInlineTerms,
    };
    const chOf = (a) => character(picks[agentKey(a, list)]) ?? lead;
    const rootLayout = layout();
    const isNarrow = (find(rootLayout, "sidebar")?.size?.px ?? Infinity) < 160;
    const onResize = (size, cx) => { if (Math.abs((this.width ?? -9) - size.width) > 0.5) { this.width = size.width; cx.notify(); } };
    if (isNarrow) {
      return v_flex().id("usagi-party").size_full().min_h(0).items_center().gap(5).py(6).overflow_y_scrollbar()
        .on_size_change(onResize)
        .children(list.map((a) => this.compact(a, chOf(a), now, t, paneOf(a), tabOf(a), ctx)));
    }
    const width = this.width ?? ((find(rootLayout, "sidebar")?.size?.px ?? 292) - 4);
    const draftTotal = dSum.total ?? 0;
    const working = list.filter((a) => a.status === "working").length;
    const blocked = list.filter((a) => a.status === "blocked").length;
    const hooked = list.filter((a) => Boolean(hookOf(a.address, now, ctx))).length;
    const asking = list.filter((a) => asks(a, deedsOf(a.address, ctx.deedsMap), ctx.seenQuestions)).length;
    const rank = (a) => (a.status === "blocked" ? "blocked" : hookOf(a.address, now, ctx) ? "hook" : asks(a, deedsOf(a.address, ctx.deedsMap), ctx.seenQuestions) ? "asks" : a.status === "working" ? "working" : this.unseenDone?.[a.address] ? "done" : a.status);
    const expanded = (a) => shouldExpandSquadCard(a.status, { hasHook: Boolean(hookOf(a.address, now, ctx)), hasQuestion: asks(a, deedsOf(a.address, ctx.deedsMap), ctx.seenQuestions) });
    const collapsedUnseen = list.filter((a) => Boolean(this.unseenDone?.[a.address]) && !expanded(a));
    const unseenDoneCount = collapsedUnseen.length;
    this.hasUnseenDone = unseenDoneCount > 0;
    this.hasCards = list.some(expanded);
    const lang = zh ? "zh-CN" : "en";
    const squadTitle = zh ? "小队" : "SQUAD";
    const palsLabel = zh ? `${list.length} 位伙伴` : `${list.length} ${list.length === 1 ? "pal" : "pals"}`;
    const draftHeadTip = draftTotal > 0
      ? [
        zh ? `共有 ${draftTotal} 个 Agent 窗口有未发送消息：` : `${draftTotal} agent window${draftTotal > 1 ? "s" : ""} with unsent messages:`,
        ...list.filter((a) => Boolean(dSum.byTerminal?.[a.address])).map((a) => `· ${a.space_name || (zh ? "空间" : "Space")} / ${charName(chOf(a), lang)}`),
        zh ? "点击跳转到对应窗口并旋转高亮全部未发送窗格（未发送前保持提醒）" : "Click to jump & flash rotating highlight border on all unsent panes",
      ].join("\n")
      : "";
    const doneHeadLabel = compactHead => (compactHead ? `★${unseenDoneCount}` : (zh ? `★ ${unseenDoneCount} 已完成` : `★ ${unseenDoneCount} done`));
    const doneHeadTip = unseenDoneCount > 0
      ? [
        zh ? `有 ${unseenDoneCount} 个窗口已完成工作（点击查看后消失）：` : `${unseenDoneCount} completed agent${unseenDoneCount > 1 ? "s" : ""} awaiting review:`,
        ...collapsedUnseen.map((a) => `· ${a.space_name || (zh ? "空间" : "Space")} / ${charName(chOf(a), lang)}`),
        zh ? "点击跳转到第一个已完成窗口" : "Click to jump to the first completed window",
      ].join("\n")
      : "";
    const badgeCount = (blocked > 0 ? 1 : 0) + (hooked > 0 ? 1 : 0) + (draftTotal > 0 ? 1 : 0) + (unseenDoneCount > 0 ? 1 : 0) + (asking > 0 ? 1 : 0) + (working > 0 ? 1 : 0);
    const compactHead = width < 205 + Math.max(0, badgeCount - 1) * 44;
    const showPals = width >= 235 + Math.max(0, badgeCount - 1) * 40;
    const blockedLabel = compactHead ? `${blocked}!` : (zh ? `${blocked} 求助!` : `${blocked} help!`);
    const hookLabel = compactHead ? `⚡${hooked}` : (zh ? `⚡${hooked} 钩子` : `⚡${hooked} hook${hooked > 1 ? "s" : ""}`);
    const askLabel = compactHead ? `${asking}?` : (zh ? `${asking} 提问` : `${asking} ask${asking > 1 ? "" : "s"}`);
    const workLabel = compactHead ? `${working}▶` : (zh ? `${working} 讨伐中` : `${working} yaha!`);
    const doneLbl = doneHeadLabel(compactHead);
    const logTip = zh
      ? "乌萨奇冒险日志：查看全部空间的任务、求助、受击与战利品 (Ctrl+Shift+J)"
      : "Usagi Log: every space's quests, calls for help, hits and loot (Ctrl+Shift+J)";
    const emptyMsg = zh
      ? `${lead.cry} 在标签页中启动一个 Agent 即可加入吉伊卡哇小队。`
      : `${lead.cry} Start an agent in a tab to join the Chiikawa squad.`;

    return v_flex().id("usagi-party").size_full().min_h(0).min_w(0).overflow_hidden().text_color(t.foreground).text_size(12)
      .on_size_change(onResize)
      .child(h_flex().h(28).flex_none().px(compactHead ? 6 : 10).gap(compactHead ? 4 : 5).items_center().overflow_hidden().border_b(2).border_color(alpha(t.border, "60"))
        .child(svg(ICON("heart")).size(12).flex_none().text_color("#ff7a8a"))
        .child(div().flex_none().font_family(uiFont("Galmuri11", squadTitle, nf)).line_height(1.15).text_color(t.accent).child(squadTitle))
        .when(showPals, (el) => el.child(div().flex_none().font_family(uiFont("Galmuri9", palsLabel, nf)).text_size(10).line_height(1.15).text_color(t.muted).child(palsLabel)))
        .child(div().flex_1().min_w(0))
        .when(draftTotal > 0, (el) => el.child(this.draftBadge("party-draft-head", draftTotal, 18, draftHeadTip, (cx2) => this.jumpDraft(list, cx2), nf)))
        .when(unseenDoneCount > 0, (el) => el.child(div().id("party-done-head").flex_none().px(4).h(18).flex().items_center()
          .border(1).border_color(DONE_COLOR).bg("#0c2a21ee")
          .font_family(uiFont("Galmuri9", doneLbl, nf)).text_size(9.5).line_height(1.1).font_semibold().text_color("#b9fce1")
          .cursor_pointer().hover((s) => s.bg("#134234f5").border_color("#ffe066"))
          .tooltip(doneHeadTip)
          .on_mouse_down("left", (_e, cx2) => cx2.stop_propagation())
          .on_click((_e, cx2) => { cx2.stop_propagation(); this.jumpDone(list, cx2, collapsedUnseen); })
          .child(doneLbl)))
        .when(blocked > 0, (el) => el.child(div().flex_none().font_family(uiFont("Galmuri9", blockedLabel, nf)).text_size(10).line_height(1.15).text_color(t.blocked).child(blockedLabel)))
        .when(hooked > 0, (el) => el.child(div().flex_none().font_family(uiFont("Galmuri9", hookLabel, nf)).text_size(10).line_height(1.15).text_color("#ffd35a").child(hookLabel)))
        .when(asking > 0, (el) => el.child(div().flex_none().font_family(uiFont("Galmuri9", askLabel, nf)).text_size(10).line_height(1.15).text_color(ASK).child(askLabel)))
        .when(working > 0, (el) => el.child(div().flex_none().font_family(uiFont("Galmuri9", workLabel, nf)).text_size(10).line_height(1.15).text_color(t.working).child(workLabel)))
        .child(div().id("party-log").flex_none().p(2).text_color(t.dim).cursor_pointer().hover((s) => s.text_color("#ffc25c"))
          .tooltip(logTip)
          .on_click(() => openOverlay({ mod: "usagi-chronicle", kind: "window", key: "usagi-log", width: 700, height: 560, props: {} }))
          .child(svg(ICON("quill")).size(12))))
      .child(
        v_flex().flex_1().min_h(0).min_w(0).gap(4).p(6).overflow_y_scrollbar()
          .children(list.map((a, i) => [a, i]).sort(([a, i], [b, j]) => (ORDER[rank(a)] ?? 4) - (ORDER[rank(b)] ?? 4) || i - j)
            .map(([a]) => (expanded(a)
              ? this.card(a, chOf(a), now, t, this.activity[a.address] ?? sharedActs?.[a.address], cx, width, paneOf(a), tabOf(a), ctx)
              : this.row(a, chOf(a), now, t, width, paneOf(a), tabOf(a), ctx))))
          .when(list.length === 0, (el) => el.child(div().p(10).font_family(uiFont("Galmuri11", emptyMsg, nf)).text_size(12).text_color(t.dim).child(emptyMsg))),
      );
  }
}
