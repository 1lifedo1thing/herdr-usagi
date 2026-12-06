// Usagi Help: Tōbatsu Quest Board (Ctrl+Shift+H) & SQUAD HELP! dialog.
// - AI replies / prompts (expanded 860×680):
//   * Top row: strictly height-aligned 96×96 interactive Usagi/Chiikawa portrait === 96px right summary card.
//   * Middle area (`flex_1`): beautified Markdown conversation read from the terminal's REAL screen (with Raw toggle).
//   * Bottom interaction slot (1:1 mirror of the terminal's real state — NEVER coexists an unrelated choice box & chat input):
//       - Choice/permission mode: tight, zero-whitespace options box (+ full reason/command + multi-step Prev/Next/Submit).
//       - Free-text option / Open AI reply mode: Textarea + InlineToken image-paste composer (Enter=newline, ⌘Enter/Send=submit).
//   * Footer: [ Go to terminal ] [ Send ] [ Copy Session ID ] [ Copy Log ] [ Copy JSON ].
// - Hook-blocked entries (`hookOnly` / Hook block without AI prompt): keeps original compact 620×470 Hook log view
//   and 3-button footer untouched so Hooks alerts are never affected.
import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex, Editor, EditorState, Textarea, TextareaState, TextView, ScrollHandle } from "gpui-base";
import { agents, panes, spaces, terminals, hc, exec, run, pickFiles, theme, shared, setShared, props, closeOverlay, checking, home, appHome, window } from "herdr";
import { character, protagonistOf, facePath, isAgentPane, agentKey, alpha, mix, hasPendingScreenConfirmation, mergeHelpOpenState } from "./party.js";
import { readPrompt, sameAsk, askKey, keyFor, initialChoiceKeys, shouldWizardSubmit, resolveStillBlocked, nextChoiceFallback, reconcileHelpDialogTarget, tailLines, cut, formatHelpLog } from "./prompt.js";
import { formatConversation, resolveInteractionMode, isHookOnlyHelp, formatSessionCopyText, composeReplyPayload, classifyFreeEntryState, classifyHcSendResult } from "./conversation.js";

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
const currentLang = () => (shared("usagi.prefs")?.lang === "zh-CN" ? "zh-CN" : "en");
const READ_MS = 1500;
const AFTER_MS = [25, 90, 140, 220, 380, 650, 1000];
const BODY_LINES = 4;
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp)$/i;
const RECT = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
const sceneBackdrop = (sceneId) => `mods/usagi-party/backdrops/${sceneId || "starry-meadow"}-solo.png`;

const POKE_LINES = {
  en: [
    (c) => `${c.cry} Ready to deliver!`,
    (c) => `${c.cry} I've got your back!`,
    (c) => `★ ${c.cry} Type & send anytime!`,
  ],
  "zh-CN": [
    (c) => `${c.cry} 交给我传达!`,
    (c) => `${c.cry} 随时待命啦!`,
    (c) => `★ ${c.cry} 贴图留言都行!`,
  ],
};

const STR = {
  en: {
    needsHelp: (name, cry) => `${name}: "${cry}" Needs your help!`,
    questBoard: "Tōbatsu Quest Board",
    cantRead: "Waiting for your reply — type below or jump to terminal.",
    hookBlocked: (hook) => `Hook log (${hook}) — selectable & copyable:`,
    reading: "Reading the window…",
    multiNote: "Multi-select — click options to toggle, then Submit",
    typingNote: "Custom reply — type below & click Send",
    typeInTerm: "custom reply",
    checkingAgain: "Reading the question again…",
    goTerm: "Go to terminal",
    hermesPrompt: "Hermes is waiting for input. Respond in its terminal.",
    sendReply: "Send",
    sending: "Sending…",
    copySid: "Copy Session ID",
    copyLog: "Copy Log",
    copyJson: "Copy JSON",
    copiedSid: "✓ Copied Session ID & Git info",
    copiedLog: "✓ Copied log to clipboard",
    copiedJson: "✓ Copied JSON to clipboard",
    copyFail: (m) => `Copy failed: ${m}`,
    cantReadTerm: "Can't read this terminal.",
    hintAnswer: "1–9 · ↑↓ Enter · Send · Esc",
    hintLog: "Selectable · Esc close",
    hintReply: "Enter newline · ⌘Enter send · Esc close",
    nobodyTitle: (cry) => `${cry} No one needs you right now`,
    nobodySub: "The Chiikawa squad is vibing at camp — Esc to close.",
    escClose: "Esc close",
    moreLines: (n) => `… ${n} more line${n > 1 ? "s" : ""}`,
    qChanged: "The question changed — read it again",
    qGone: "The question is gone — read the screen again",
    sendFail: (m) => `Couldn't send: ${m}`,
    sentKey: (k, l) => `Sent “${k}” · ${l}`,
    sentEnter: (k, l) => `Sent “${k}”, then Enter · ${l}`,
    sentReply: "✓ Reply delivered to agent window!",
    sentReplyImgs: (n) => `✓ Reply + ${n} image${n > 1 ? "s" : ""} delivered!`,
    sendNotTaken: "Message pasted but agent did not start — draft kept, check terminal or retry",
    nextQ: "Next question",
    noChange: "No change yet — it may not have taken the answer",
    answeredNext: "Answered · next one",
    convTitle: "Conversation",
    prettyView: "Formatted",
    rawView: "Raw screen",
    replyPlaceholder: "Type a reply for this agent… (Enter = newline, ⌘V paste image, ⌘Enter send)",
    attachImg: "Attach image",
    imgPasted: (l) => `★ Pasted ${l}`,
    noClipImg: "No image found in clipboard",
    prevStep: "← Prev",
    nextStep: "Next →",
    submitStep: "✓ Submit",
    backToOptions: "← Back to options",
    stepNavSent: (dir) => (dir < 0 ? "Moved to previous step" : "Moved to next step"),
    freeReplyBanner: (n, label) => `Replying to option ${n}${label ? ` (${cut(label, 32)})` : ""}`,
    patTip: "Click to pat ✨",
    moodListening: "Listening…",
    moodGotPic: "Got pic!",
    moodDelivering: "Delivering!",
    moodWaiting: "Waiting!",
    emptyReply: "Type a message or paste an image first",
    sessionLoading: "Loading session…",
    closePreview: "Close preview",
  },
  "zh-CN": {
    needsHelp: (name, cry) => `${name}: "${cry}" 需要你处理!`,
    questBoard: "讨伐任务板",
    cantRead: "等待你的回复 — 可在下方直接输入或粘贴图片发送。",
    hookBlocked: (hook) => `Hook 触发日志 (${hook}) — 可划选并复制：`,
    reading: "正在读取终端内容…",
    multiNote: "多选模式 — 点击勾选项目，再点下一步或确认提交",
    typingNote: "自由输入模式 — 在下方输入内容后点击发送",
    typeInTerm: "自定义回复",
    checkingAgain: "正在重新读取问题…",
    goTerm: "跳转窗口",
    hermesPrompt: "Hermes 正在等待输入，请在终端中回复。",
    sendReply: "发送",
    sending: "发送中…",
    copySid: "复制 Session ID",
    copyLog: "复制日志",
    copyJson: "复制 JSON",
    copiedSid: "✓ 已复制 Session ID 与项目分支信息",
    copiedLog: "✓ 已复制日志到剪贴板",
    copiedJson: "✓ 已复制 JSON 到剪贴板",
    copyFail: (m) => `复制失败: ${m}`,
    cantReadTerm: "无法读取该终端屏幕。",
    hintAnswer: "1–9 · ↑↓ 回车 · 发送 · Esc",
    hintLog: "可划选 · Esc 关闭",
    hintReply: "Enter 换行 · ⌘Enter 发送 · Esc 关闭",
    nobodyTitle: (cry) => `${cry} 当前没有窗口需要你处理`,
    nobodySub: "吉伊卡哇小队正在营地摸鱼 — 按 Esc 关闭。",
    escClose: "Esc 关闭",
    moreLines: (n) => `… 还有 ${n} 行`,
    qChanged: "问题已更新 — 请重新阅读",
    qGone: "问题已消失 — 请重新查看屏幕",
    sendFail: (m) => `发送失败: ${m}`,
    sentKey: (k, l) => `已发送 “${k}” · ${l}`,
    sentEnter: (k, l) => `已发送 “${k}” 并回车 · ${l}`,
    sentReply: "✓ 已发送给对应 Agent 窗口!",
    sentReplyImgs: (n) => `✓ 已发送消息与 ${n} 张图片!`,
    sendNotTaken: "消息未触发提交（目标终端可能被拦截或未响应），内容已保留可重试",
    nextQ: "下一个问题",
    noChange: "尚未检测到变化 — 可能未接收该按键",
    answeredNext: "已回复 · 下一个",
    convTitle: "对话内容",
    prettyView: "美化对话",
    rawView: "原始终端",
    replyPlaceholder: "在此直接回复该 Agent…（回车换行 · ⌘V 粘贴图片 · ⌘Enter 或点发送提交）",
    attachImg: "添加图片",
    imgPasted: (l) => `★ 已贴入 ${l}`,
    noClipImg: "剪贴板里没有检测到图片",
    prevStep: "← 上一步",
    nextStep: "下一步 →",
    submitStep: "✓ 确认提交",
    backToOptions: "← 返回选项",
    stepNavSent: (dir) => (dir < 0 ? "已切换到上一步" : "已切换到下一步"),
    freeReplyBanner: (n, label) => `自定义回复选项 ${n}${label ? `（${cut(label, 28)}）` : ""}`,
    patTip: "点击摸摸头互动 ✨",
    moodListening: "认真听写中…",
    moodGotPic: "收到截图!",
    moodDelivering: "飞奔传达中!",
    moodWaiting: "等你指示!",
    emptyReply: "请先输入内容或粘贴图片",
    sessionLoading: "读取会话中…",
    closePreview: "收起大图",
  },
};

function unreported() {
  const known = new Set(agents().map((a) => a.address));
  const where = new Map(spaces().flatMap((s) => (s.tabs ?? []).map((t) => [t.id, { t, s }])));
  return panes().filter((q) => q.terminal && isAgentPane(q) && !known.has(q.terminal)).map((q) => {
    const at = where.get(q.tab);
    return { address: q.terminal, pane: q.pane, space: at?.s.id ?? null, space_name: at?.s.name ?? "", tab: q.tab, tab_index: at?.t.index ?? 0,
      tab_name: at?.t.name ?? "", status: null, app: q.app, program: q.program, title: q.title, seq: 0, unreported: true };
  });
}

function dockedList() {
  const raw = shared("usagi.collapsedDocked");
  if (!Array.isArray(raw) || !raw.length) return [];
  const known = new Set([...agents().map((a) => a.address), ...panes().filter((q) => q.terminal).map((q) => q.terminal)]);
  const liveTerms = new Map(terminals().filter((t) => t?.address && t.state !== "exited").map((t) => [t.address, t]));
  const where = new Map(spaces().flatMap((s) => (s.tabs ?? []).map((t) => [t.id, { t, s }])));
  const out = [];
  for (const e of raw) {
    if (!e?.terminal || known.has(e.terminal)) continue;
    const term = liveTerms.get(e.terminal);
    if (!term) continue;
    const at = e.tab ? where.get(e.tab) : null;
    out.push({
      address: e.terminal,
      pane: e.pane ?? null,
      space: at?.s.id ?? e.space ?? null,
      space_name: at?.s.name ?? e.spaceName ?? "",
      tab: at?.t.id ?? e.tab ?? null,
      tab_index: at?.t.index ?? e.tabIndex ?? 0,
      tab_name: at?.t.name ?? e.tabName ?? "",
      status: term.status && term.status !== "unknown" ? term.status : (shared("usagi.activity")?.[e.terminal]?.status ?? "idle"),
      app: e.app ?? term.report?.app ?? null,
      program: term.program ?? e.program ?? null,
      title: term.title || e.title || "",
      seq: null,
      docked: true,
    });
  }
  return out;
}

function partyList() {
  const spaceAt = new Map(spaces().map((s, i) => [s.id, i]));
  return [...agents(), ...unreported(), ...dockedList()].map((a, i) => [a, i])
    .sort(([a, i], [b, j]) => (spaceAt.get(a.space) ?? 0) - (spaceAt.get(b.space) ?? 0) || a.tab_index - b.tab_index || i - j)
    .map(([a]) => a);
}

function activeHookForTerminal(address) {
  if (!address) return null;
  const active = shared("usagi.hooks")?.active?.[address];
  return active && Number(active.until) > Date.now() ? active : null;
}

function hookForTerminal(address) {
  if (!address) return null;
  const active = activeHookForTerminal(address);
  if (active) return active;
  const data = shared("usagi.hooks");
  const now = Date.now();
  const recent = (data?.recent ?? []).find(
    (h) => h?.terminal === address
      && (h.status === "blocked" || h.status === "error" || h.status === "running")
      && now - (Number(h.at) || 0) < 5 * 60000,
  );
  return recent ?? null;
}

export default class UsagiHelp extends View {
  init(_props, cx) {
    this.alive = true;
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.pinned = props()?.terminal ?? null;
    this.hookOnlyProp = Boolean(props()?.hookOnly);
    this.helpOpenNonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    if (!checking()) {
      setShared("usagi.helpOpen", mergeHelpOpenState(shared("usagi.helpOpen"), {
        open: true,
        nonce: this.helpOpenNonce,
        armUntil: 0,
        terminal: this.pinned,
        at: Date.now(),
      }));
    }
    const initActs = shared("usagi.activity") ?? {};
    const initSettled = shared("usagi.settledHelp") ?? null;
    const isInitSettled = (addr, seq) => Boolean(addr && initSettled?.[addr] != null && (seq == null || initSettled[addr] === "*" || String(seq) === String(initSettled[addr])));
    this.pinnedBlocked = Boolean(this.pinned) && (
      partyList().some((a) => a.address === this.pinned && a.status === "blocked" && !isInitSettled(a.address, a.seq))
      || (initActs[this.pinned]?.status === "blocked" && !isInitSettled(this.pinned, null))
    );
    this.current = this.pinned ?? this.queue()[0] ?? null;
    this.dismissSyncQueued = false;
    this.reads = {};
    this.metas = {};
    this.metaLoading = new Set();
    this.sel = null;
    this.note = null;
    this.noteGen = 0;
    this.busy = null;
    this.reading = false;
    this.answered = new Map();
    this.logEditor = null;
    this.lastLogText = null;
    this.convScroll = null;
    this.convScrolledKey = null;
    this.rawMode = false;
    this.convCache = { key: null, value: null };
    this.replyInput = null;
    this.replyFocused = false;
    this.replyHasContent = false;
    this.replyHasRawText = false;
    this.replyTokenSig = "";
    this.replyDrafts = {};
    this.attachments = {};
    this.attSeq = 0;
    this.previewImgId = null;
    this.pendingFreeOption = null;
    this.lastSendTriggerAt = 0;
    this.pokeCount = 0;
    this.pokeBubble = null;
    this.pokeGen = 0;
    this.avatarHovered = false;
    this.imageFlashUntil = 0;
    this.imageFlashGen = 0;
    if (checking()) return;
    this.logEditor = EditorState.new({
      language: "text",
      value: "",
      font_family: NORMAL_FONT(),
      font_size: 12.5,
      line_numbers: false,
      folding: false,
      readonly: true,
      soft_wrap: true,
    });
    if (!this.hookOnlyProp) {
      this.convScroll = ScrollHandle.new();
      this.replyInput = TextareaState.new({ rows: 2 });
      this.replyInput.set_auto_grow(2, 5);
      this.replyInput.set_soft_wrap(true);
      this.replyInput.on("change", (_e, cx2) => {
        if (!this.alive || !this.replyInput) return;
        const content = this.replyInput.content();
        if (this.current) this.replyDrafts[this.current] = content;
        const nextHas = Boolean(content.text.trim() || content.tokens.length);
        const nextRaw = Boolean(content.text.length || content.tokens.length);
        const nextTokSig = content.tokens.map((s) => s.token?.id).join(",");
        if (nextHas !== this.replyHasContent || nextRaw !== this.replyHasRawText || nextTokSig !== this.replyTokenSig) {
          this.replyHasContent = nextHas;
          this.replyHasRawText = nextRaw;
          this.replyTokenSig = nextTokSig;
          this.pruneUnusedAttachments();
          cx2.notify();
        }
      });
      // Enter stays a normal newline; only Cmd+Enter / Ctrl+Enter (`secondary: true`) submits.
      this.replyInput.on("submit", (e, cx2) => {
        if (e?.secondary) this.triggerSend(cx2);
      });
      this.replyInput.on("paste_other", (_e, cx2) => this.pasteClipboardImage(cx2));
      this.replyInput.on("focus", (_e, cx2) => {
        if (!this.replyFocused) {
          this.replyFocused = true;
          cx2.notify();
        }
      });
      this.replyInput.on("blur", (_e, cx2) => {
        if (this.replyFocused) {
          this.replyFocused = false;
          cx2.notify();
        }
      });
    }
    cx.timer.after(220, () => { if (this.alive && !this.replyFocused) this.handle.focus(); });
    this.syncLogEditor();
    if (this.current) {
      this.read(cx, this.current);
      if (!this.hookOnlyProp) this.fetchSessionMeta(cx, this.current, true);
    }
    cx.timer.every(READ_MS, (cx2) => { if (this.alive) this.tick(cx2); });
  }

  clearHelpOpen() {
    if (checking()) return;
    const cur = shared("usagi.helpOpen");
    if (!cur || !cur.nonce || cur.nonce === this.helpOpenNonce) {
      setShared("usagi.helpOpen", null);
    }
  }

  findLiveOrDocked(address) {
    if (!address) return null;
    return agents().find((x) => x.address === address)
      ?? dockedList().find((x) => x.address === address)
      ?? null;
  }

  settleIfFinishedAtPrompt(address, screenText, expectedSeq = undefined) {
    if (checking() || !address || screenText == null) return false;
    const liveAg = this.findLiveOrDocked(address);
    if (!liveAg || liveAg.status !== "blocked") return false;
    if (expectedSeq !== undefined && liveAg.seq !== expectedSeq) return false;
    if (hasPendingScreenConfirmation(screenText)) return false;
    const tok = liveAg.seq != null ? String(liveAg.seq) : "*";
    const prev = shared("usagi.settledHelp") ?? {};
    if (prev[address] !== tok) {
      setShared("usagi.settledHelp", { ...prev, [address]: tok });
    }
    return true;
  }

  close() {
    this.alive = false;
    this.clearHelpOpen();
    try { this.logEditor?.release(); } catch {}
    try { this.replyInput?.release(); } catch {}
    try { this.convScroll?.release(); } catch {}
    this.logEditor = null;
    this.replyInput = null;
    this.convScroll = null;
  }

  dismiss() {
    this.clearHelpOpen();
    closeOverlay(props().overlay);
  }

  isHookOnly(address = this.current) {
    const r = address ? this.reads[address] : null;
    const hk = address ? activeHookForTerminal(address) : null;
    return isHookOnlyHelp({ hookOnlyProp: this.hookOnlyProp, hook: hk, ask: r?.ask });
  }

  currentInteractionMode(address = this.current) {
    const ask = address ? this.reads[address]?.ask : null;
    return resolveInteractionMode({ ask, freeReplyActive: Boolean(this.pendingFreeOption) });
  }

  syncReplyFlags() {
    if (!this.replyInput) {
      this.replyHasContent = false;
      this.replyHasRawText = false;
      this.replyTokenSig = "";
      return;
    }
    const content = this.replyInput.content();
    if (this.current) this.replyDrafts[this.current] = content;
    this.replyHasContent = Boolean(content.text.trim() || content.tokens.length);
    this.replyHasRawText = Boolean(content.text.length || content.tokens.length);
    this.replyTokenSig = content.tokens.map((s) => s.token?.id).join(",");
    this.pruneUnusedAttachments();
  }

  pruneUnusedAttachments() {
    const used = new Set();
    for (const draft of Object.values(this.replyDrafts)) {
      for (const s of draft?.tokens ?? []) if (s.token?.id) used.add(s.token.id);
    }
    if (this.replyInput) {
      for (const s of this.replyInput.tokens?.() ?? []) if (s.token?.id) used.add(s.token.id);
    }
    for (const id of Object.keys(this.attachments)) {
      if (!used.has(id)) {
        delete this.attachments[id];
        if (this.previewImgId === id) this.previewImgId = null;
      }
    }
  }

  switchTarget(nextAddr, cx) {
    if (this.replyInput && this.current) {
      this.replyDrafts[this.current] = this.replyInput.content();
    }
    this.current = nextAddr;
    if (this.isHermes(nextAddr)) {
      this.replyInput?.blur();
      this.replyFocused = false;
      this.handle.focus();
    }
    this.pendingFreeOption = null;
    this.previewImgId = null;
    this.convScrolledKey = null;
    this.sel = this.reads[nextAddr]?.ask?.selected ?? 0;
    if (this.replyInput) {
      const saved = nextAddr ? this.replyDrafts[nextAddr] : null;
      this.replyInput.set_value(saved ?? "");
      this.syncReplyFlags();
    }
    if (nextAddr && (this.rawMode || this.isHookOnly(nextAddr))) this.syncLogEditor();
    if (nextAddr && !this.hookOnlyProp) this.fetchSessionMeta(cx, nextAddr, true);
  }

  syncLogEditor() {
    if (!this.logEditor || !this.current || this.isHermes()) return;
    const r = this.reads[this.current] ?? null;
    const hk = hookForTerminal(this.current);
    if (!r?.tail?.length && !hk && !r?.error) return;
    const log = formatHelpLog({
      address: this.current,
      who: this.who(this.current),
      read: r,
      hook: hk,
      lang: currentLang(),
    });
    if (this.lastLogText !== log.plain) {
      this.lastLogText = log.plain;
      this.logEditor.set_value(log.plain);
    }
  }

  fetchSessionMeta(cx, address, withLastMsg = true, force = false) {
    if (!address || checking() || this.isHermes(address)) return;
    const prev = this.metas[address];
    if (!force && prev && Date.now() - prev._at < 15000) return;
    if (this.metaLoading.has(address)) return;
    this.metaLoading.add(address);
    const script = `${appHome()}/mods/usagi-help/session-meta.py`;
    const args = ["-X", "utf8", script, address, ...(withLastMsg ? ["--with-last-msg"] : [])];
    cx.spawn(async (cx2) => {
      try {
        const r = await exec(PY(), args, { timeout: 10000 });
        if (this.alive && r.code === 0 && r.stdout.trim()) {
          const parsed = JSON.parse(r.stdout);
          if (parsed && !parsed.error) {
            this.metas[address] = { ...parsed, _at: Date.now() };
            cx2.notify();
          }
        }
      } catch {}
      this.metaLoading.delete(address);
    });
  }

  queue(includePinned = true) {
    const settled = shared("usagi.settledHelp") ?? null;
    const isSettled = (addr, seq) => Boolean(addr && settled?.[addr] != null && (seq == null || settled[addr] === "*" || String(seq) === String(settled[addr])));
    const recent = (addr, seq) => {
      const done = this.answered?.get(addr);
      return Boolean(done) && (seq == null ? Date.now() - done.at < 8000 : done.seq === seq);
    };
    const blocked = agents().filter((a) => a.status === "blocked" && !isSettled(a.address, a.seq) && !recent(a.address, a.seq)).sort((a, b) => a.seq - b.seq).map((a) => a.address);
    const acts = shared("usagi.activity") ?? {};
    const quiet = unreported().filter((a) => acts[a.address]?.status === "blocked" && !isSettled(a.address, null) && !recent(a.address, null)).map((a) => a.address);
    const dockedBlocked = dockedList().filter((a) => (a.status === "blocked" || acts[a.address]?.status === "blocked") && !isSettled(a.address, null) && !recent(a.address, null)).map((a) => a.address);
    const list = [...new Set([...blocked, ...quiet, ...dockedBlocked])];
    return includePinned && this.pinned ? [this.pinned, ...list.filter((x) => x !== this.pinned)] : list;
  }

  who(address) {
    const list = partyList();
    const a = list.find((x) => x.address === address) ?? null;
    const pane = panes().find((q) => q.terminal === address) ?? null;
    const tabId = a?.tab ?? pane?.tab ?? null;
    const space = spaces().find((s) => (s.tabs ?? []).some((t) => t.id === tabId)) ?? null;
    const tab = space?.tabs.find((t) => t.id === tabId) ?? null;
    const picks = shared("usagi.party") ?? {};
    const key = a ? agentKey(a, list) : address && picks[`agent:${address}`] ? `agent:${address}` : tabId ? `tab:${tabId}` : null;
    const ch = character(picks[key]) ?? protagonistOf(shared("usagi.prefs")?.protagonist);
    const app = a?.app ?? pane?.app ?? null;
    const program = a?.program?.name ?? pane?.program?.name ?? null;
    return { a, pane, ch, space: a?.space_name || space?.name || "", tab: a?.tab_name || tab?.name || "", app, program, agent: Boolean(a && !a.unreported) };
  }

  isHermes(address = this.current) {
    if (!address) return false;
    const target = agents().find((entry) => entry.address === address)
      ?? panes().find((entry) => entry.terminal === address)
      ?? dockedList().find((entry) => entry.address === address);
    return target?.app === "hermes" || (!target?.app && target?.program?.key === "hermes");
  }

  async screen(address, lines = 160) {
    // The generic parser cannot distinguish all Hermes permission/secret prompts.
    // Don't copy or inspect their screen here, even for a directly opened card.
    if (this.isHermes(address)) return {};
    try {
      const r = await hc(["read", address, "--lines", String(lines)]);
      return r.code === 0 ? { text: r.stdout } : { error: (r.stderr || r.stdout).trim() || STR[currentLang()].cantReadTerm };
    } catch (e) {
      return { error: String(e?.message ?? e) };
    }
  }

  setNote(note, autoClearMs = 0, cx = null) {
    const gen = ++this.noteGen;
    this.note = note;
    if (autoClearMs > 0 && cx && !checking()) {
      cx.timer.after(autoClearMs, (cx2) => {
        if (this.alive && gen === this.noteGen) {
          this.note = null;
          cx2.notify();
        }
      });
    }
  }

  store(address, got) {
    const before = this.reads[address];
    const ask = got.text != null ? readPrompt(got.text) : null;
    const entry = { text: got.text ?? null, error: got.error ?? null, ask, tail: got.text != null ? tailLines(got.text, 80) : [], key: askKey(ask) };
    this.reads[address] = entry;
    if (address === this.current && entry.key !== before?.key) {
      this.sel = ask?.selected ?? 0;
      const typingNow = this.replyFocused || this.replyHasRawText;
      if (!ask || !typingNow) this.pendingFreeOption = null;
      if (ask && this.note?.tone === "warn" && !typingNow) this.setNote({ text: STR[currentLang()].qChanged, tone: "warn" });
    }
    if (address === this.current && (this.rawMode || this.isHookOnly(address))) this.syncLogEditor();
    return !before || before.text !== entry.text || before.error !== entry.error;
  }

  read(cx, address) {
    if (this.reading || this.isHermes(address)) return;
    this.reading = true;
    cx.spawn(async (cx2) => {
      const got = await this.screen(address);
      this.reading = false;
      if (this.alive && this.store(address, got)) cx2.notify();
    });
  }

  tick(cx) {
    if (this.busy) return;
    const userTyping = this.replyFocused || this.replyHasRawText || Boolean(this.pendingFreeOption);
    const acts = shared("usagi.activity") ?? {};
    const liveTerms = new Map(terminals().filter((t) => t?.address && t.state !== "exited").map((t) => [t.address, t]));
    const checkAddr = this.pinned ?? this.current;
    const checkAg = checkAddr ? (agents().find((a) => a.address === checkAddr) ?? dockedList().find((a) => a.address === checkAddr) ?? null) : null;
    const checkTm = checkAddr ? (liveTerms.get(checkAddr) ?? null) : null;
    const settled = shared("usagi.settledHelp") ?? null;
    const isSettled = Boolean(checkAddr && settled?.[checkAddr] != null && (checkAg?.seq == null || settled[checkAddr] === "*" || String(checkAg.seq) === String(settled[checkAddr])));
    const stillBlocked = Boolean(checkAddr) && !isSettled && (
      checkAg?.status === "blocked"
      || checkTm?.status === "blocked"
      || acts[checkAddr]?.status === "blocked"
    );
    const plan = reconcileHelpDialogTarget({
      current: this.current,
      pinned: this.pinned,
      pinnedBlocked: this.pinnedBlocked,
      queue: this.queue(false),
      userTyping,
      stillBlocked,
    });
    this.pinned = plan.nextPinned;
    if (plan.action === "dismiss") {
      this.dismiss();
      return;
    }
    if (plan.action === "switch" && plan.nextTarget !== this.current) {
      this.switchTarget(plan.nextTarget, cx);
      this.setNote(null);
      cx.notify();
    }
    if (this.current) this.read(cx, this.current);
  }

  step(by, cx) {
    const q = this.queue();
    if (q.length < 2 || this.busy) return;
    const at = Math.max(0, q.indexOf(this.current));
    const next = q[(at + by + q.length) % q.length];
    this.switchTarget(next, cx);
    this.setNote(null);
    this.read(cx, next);
    cx.notify();
  }

  goTo(address) {
    if (!checking()) setShared("usagi.helpOpen", null);
    const w = this.who(address);
    const docked = Array.isArray(shared("usagi.collapsedDocked")) && shared("usagi.collapsedDocked").some((e) => e?.terminal === address);
    const inlineMap = shared("usagi.collapsedInline");
    const isInline = Boolean(inlineMap && typeof inlineMap === "object" && ((w.pane?.pane && w.pane.pane in inlineMap) || Object.values(inlineMap).some((e) => e?.terminal === address)));
    if ((docked || isInline) && !checking()) {
      setShared("usagi.expandRequest", { terminal: address, pane: w.pane?.pane ?? null, nonce: Date.now() });
    } else if (w.agent) {
      run("agent.focus", { terminal: address });
    } else if (w.pane) {
      run("pane.focus", { pane: w.pane.pane });
    }
    this.dismiss();
  }

  copyLog(kind, cx) {
    const s = STR[currentLang()];
    const address = this.current;
    if (!address || this.isHermes(address)) return;
    const log = formatHelpLog({
      address,
      who: this.who(address),
      read: this.reads[address] ?? null,
      hook: hookForTerminal(address),
      lang: currentLang(),
    });
    try {
      cx.write_to_clipboard(kind === "json" ? log.rawJson : log.plain);
      this.setNote({ text: kind === "json" ? s.copiedJson : s.copiedLog, tone: "ok" }, 2200, cx);
    } catch (e) {
      this.setNote({ text: s.copyFail(String(e?.message ?? e).slice(0, 48)), tone: "warn" }, 2600, cx);
    }
    cx.notify();
  }

  copySessionId(cx) {
    const lang = currentLang();
    const s = STR[lang];
    const address = this.current;
    if (!address || this.isHermes(address)) return;
    const cached = this.metas[address];
    const writeMeta = (meta, cxTarget) => {
      const w = this.who(address);
      const merged = {
        tool: meta?.tool || w.app || w.program || "agent",
        packageName: meta?.packageName || (w.pane?.cwd ? w.pane.cwd.split(/[\\/]/).filter(Boolean).pop() : w.space || null),
        sessionId: meta?.sessionId ?? null,
        worktree: meta?.worktree ?? null,
        cwd: meta?.cwd || w.pane?.cwd || null,
        branch: meta?.branch ?? w.pane?.branch ?? null,
      };
      const text = formatSessionCopyText(merged, lang);
      try {
        cxTarget.write_to_clipboard(text);
        this.setNote({ text: s.copiedSid, tone: "ok" }, 2400, cxTarget);
      } catch (e) {
        this.setNote({ text: s.copyFail(String(e?.message ?? e).slice(0, 48)), tone: "warn" }, 2600, cxTarget);
      }
      cxTarget.notify();
    };
    if (cached && cached.sessionId) {
      writeMeta(cached, cx);
      return;
    }
    this.setNote({ text: s.sessionLoading, tone: "info" });
    cx.notify();
    const script = `${appHome()}/mods/usagi-help/session-meta.py`;
    cx.spawn(async (cx2) => {
      let parsed = cached ?? null;
      try {
        const r = await exec(PY(), ["-X", "utf8", script, address], { timeout: 10000 });
        if (r.code === 0 && r.stdout.trim()) {
          const j = JSON.parse(r.stdout);
          if (j && !j.error) {
            parsed = { ...j, _at: Date.now() };
            this.metas[address] = { ...(this.metas[address] ?? {}), ...parsed };
          }
        }
      } catch {}
      if (this.alive) writeMeta(parsed, cx2);
    });
  }

  nextImageIndex() {
    const curTokens = this.replyInput?.tokens?.() ?? [];
    let maxIdx = 0;
    for (const s of curTokens) {
      const att = this.attachments[s.token?.id];
      if (att && att.index > maxIdx) maxIdx = att.index;
    }
    return maxIdx + 1;
  }

  insertImagePaths(paths, cx) {
    if (!this.replyInput) return;
    const valid = (paths ?? []).filter((p) => typeof p === "string" && IMAGE_EXT_RE.test(p.trim()));
    if (!valid.length) return;
    const zh = currentLang() === "zh-CN";
    const s = STR[currentLang()];
    let lastLabel = "";
    for (const rawPath of valid) {
      const id = `img-${++this.attSeq}`;
      const index = this.nextImageIndex();
      const label = zh ? `图片${index}` : `Image ${index}`;
      lastLabel = label;
      this.attachments[id] = { id, index, path: rawPath.trim(), label };
      this.replyInput.replace_with_token({ id, text: `[${label}]`, label });
    }
    this.syncReplyFlags();
    const flashGen = ++this.imageFlashGen;
    this.imageFlashUntil = Date.now() + 1800;
    this.setNote({ text: s.imgPasted(lastLabel), tone: "ok" }, 2000, cx);
    cx.notify();
    if (!checking()) {
      cx.timer.after(1850, (cx2) => {
        if (this.alive && flashGen === this.imageFlashGen) {
          this.imageFlashUntil = 0;
          cx2.notify();
        }
      });
    }
  }

  pasteClipboardImage(cx) {
    if (!this.replyInput || checking()) return;
    const script = `${appHome()}/mods/usagi-help/clip-image.py`;
    cx.spawn(async (cx2) => {
      try {
        const r = await exec(PY(), ["-X", "utf8", script], { timeout: 12000 });
        if (!this.alive) return;
        const parsed = r.code === 0 && r.stdout.trim() ? JSON.parse(r.stdout) : null;
        if (parsed?.ok && parsed.path) {
          this.insertImagePaths([parsed.path], cx2);
        } else {
          this.setNote({ text: STR[currentLang()].noClipImg, tone: "warn" }, 2200, cx2);
          cx2.notify();
        }
      } catch (e) {
        if (!this.alive) return;
        this.setNote({ text: STR[currentLang()].sendFail(cut(String(e?.message ?? e), 48)), tone: "warn" }, 2400, cx2);
        cx2.notify();
      }
    });
  }

  pickImageFiles(cx) {
    if (!this.replyInput || checking()) return;
    const zh = currentLang() === "zh-CN";
    cx.spawn(async (cx2) => {
      try {
        const picked = await pickFiles({ prompt: zh ? "选择图片" : "Choose images", multiple: true });
        if (this.alive && Array.isArray(picked) && picked.length) {
          this.insertImagePaths(picked, cx2);
          this.replyInput?.focus();
        }
      } catch {}
    });
  }

  removeAttachment(id, cx) {
    if (!this.replyInput || !id) return;
    const content = this.replyInput.content();
    const span = (content.tokens ?? []).find((s) => s.token?.id === id);
    if (span) {
      const start = span.range.start;
      const end = span.range.end;
      const delta = end - start;
      const nextText = content.text.slice(0, start) + content.text.slice(end);
      const nextTokens = content.tokens
        .filter((s) => s.token?.id !== id)
        .map((s) => (s.range.start >= end
          ? { ...s, range: { start: s.range.start - delta, end: s.range.end - delta } }
          : s));
      this.replyInput.set_value({ text: nextText, tokens: nextTokens });
    }
    delete this.attachments[id];
    if (this.previewImgId === id) this.previewImgId = null;
    this.syncReplyFlags();
    cx.notify();
  }

  pokeAvatar(ch, cx) {
    const lang = currentLang();
    const lines = POKE_LINES[lang] ?? POKE_LINES.en;
    const text = lines[this.pokeCount % lines.length](ch);
    this.pokeCount++;
    const gen = ++this.pokeGen;
    this.pokeBubble = text;
    cx.notify();
    if (!checking()) {
      cx.timer.after(1650, (cx2) => {
        if (this.alive && gen === this.pokeGen) {
          this.pokeBubble = null;
          cx2.notify();
        }
      });
    }
  }

  triggerSend(cx) {
    if (this.isHermes()) return;
    const now = Date.now();
    if (now - this.lastSendTriggerAt < 180) return;
    this.lastSendTriggerAt = now;
    const mode = this.currentInteractionMode();
    if (mode === "choice") {
      const ask = this.reads[this.current]?.ask;
      if (shouldWizardSubmit(ask)) {
        this.wizardNav("submit", cx);
      } else if (ask && this.sel != null) {
        this.choose(this.sel, cx);
      }
      return;
    }
    this.sendReply(cx);
  }

  sendReply(cx) {
    const address = this.current;
    const s = STR[currentLang()];
    if (!address || !this.replyInput || this.busy || this.isHermes(address)) return;
    const content = this.replyInput.content();
    const pre = composeReplyPayload(content, this.attachments, {});
    if (!pre.hasContent) {
      this.setNote({ text: s.emptyReply, tone: "warn" }, 2000, cx);
      this.replyInput.focus();
      cx.notify();
      return;
    }

    this.busy = "sending";
    this.setNote({ text: s.sending, tone: "info" });
    cx.notify();

    cx.spawn(async (cx2) => {
      try {
        // 1. Stage attached images via canonical `hc put` (works cleanly on both local & remote SSH terminals).
        const remoteMap = {};
        await Promise.all(pre.usedIds.map(async (id) => {
          const localPath = this.attachments[id]?.path;
          if (!localPath) return;
          try {
            const putRes = await hc(["put", address, "--json", localPath]);
            if (putRes.code === 0 && putRes.stdout.trim()) {
              let landed = null;
              try { landed = JSON.parse(putRes.stdout)?.path ?? null; } catch { landed = putRes.stdout.trim(); }
              if (landed) remoteMap[id] = landed;
            }
          } catch {}
        }));

        const finalPayload = composeReplyPayload(content, this.attachments, remoteMap);

        // 2. If replying to a choice prompt's free-text option, enter that option's input box first
        //    (handles both direct-key CLIs like Claude/Codex and arrow+Enter CLIs like Antigravity/Gemini/Pi).
        const ask = this.reads[address]?.ask;
        if (ask && ask.options?.length && ask.why !== "typing") {
          const freeOpt = this.pendingFreeOption ?? ask.options.find((o) => o.free);
          const freeIdx = freeOpt ? ask.options.findIndex((o) => o.n === freeOpt.n) : -1;
          if (freeOpt && freeIdx >= 0) {
            const codex = /codex/i.test(this.who(address).app ?? "") || ask.marker === "›";
            const k = keyFor(freeOpt, codex);
            const firstKeys = ask.selected === freeIdx
              ? ["enter"]
              : k
                ? [k]
                : ask.selected != null
                  ? Array(Math.abs(freeIdx - ask.selected)).fill(freeIdx > ask.selected ? "down" : "up")
                  : [];
            if (firstKeys.length) {
              await this.send(address, firstKeys);
              await cx2.sleep(180);
              if (!this.alive) return;
              const after = await this.screen(address);
              if (!this.alive) return;
              const nowAsk = after.text != null ? readPrompt(after.text) : null;
              const freeState = classifyFreeEntryState(nowAsk, ask, sameAsk);
              if (freeState === "changed") {
                this.store(address, after);
                this.busy = null;
                this.setNote({ text: s.qChanged, tone: "warn" }, 3200, cx2);
                cx2.notify();
                return;
              }
              if (freeState === "still_menu") {
                const diff = freeIdx - nowAsk.selected;
                const moveKeys = diff !== 0 ? [...Array(Math.abs(diff)).fill(diff > 0 ? "down" : "up"), "enter"] : ["enter"];
                await this.send(address, moveKeys);
                await cx2.sleep(180);
                if (!this.alive) return;
              }
            }
          }
        }

        // 3. Deliver multi-line UTF-8 text + image paths via `hc send --force --json --`
        //    and verify actual delivery (never claim success when `started: false`).
        let preTurn = null;
        try {
          const preInfo = await hc(["get", address, "--json"]);
          if (preInfo.code === 0 && preInfo.stdout.trim()) {
            const pi = JSON.parse(preInfo.stdout);
            if (Number.isFinite(Number(pi?.turn))) preTurn = Number(pi.turn);
          }
        } catch {}

        const sendRes = await hc(["send", "--force", "--json", "--", address, finalPayload.text]);
        if (!this.alive) return;
        let outcome = classifyHcSendResult(sendRes, preTurn, null);

        // If TUI swallowed the trailing `\r` right after bracketed paste (`started: false`),
        // re-check terminal state and nudge Enter once if the pasted text is sitting unsent on screen.
        if (!outcome.ok && outcome.retryEnter) {
          await cx2.sleep(220);
          if (!this.alive) return;
          let postInfo = null;
          try {
            const g1 = await hc(["get", address, "--json"]);
            if (g1.code === 0 && g1.stdout.trim()) postInfo = JSON.parse(g1.stdout);
          } catch {}
          outcome = classifyHcSendResult(sendRes, preTurn, postInfo);
          if (!outcome.ok) {
            const checkScr = await this.screen(address);
            if (!this.alive) return;
            const probeSnippet = finalPayload.text.split("\n")[0].trim().slice(0, 24);
            const tailStr = String(checkScr.text ?? "").slice(-1200);
            if (probeSnippet && tailStr.includes(probeSnippet)) {
              await this.send(address, ["enter"]);
              await cx2.sleep(320);
              if (!this.alive) return;
              try {
                const g2 = await hc(["get", address, "--json"]);
                if (g2.code === 0 && g2.stdout.trim()) postInfo = JSON.parse(g2.stdout);
              } catch {}
              outcome = classifyHcSendResult(sendRes, preTurn, postInfo);
            }
          }
        }

        if (!outcome.ok) {
          this.busy = null;
          this.setNote({ text: outcome.error ? s.sendFail(cut(outcome.error, 64)) : s.sendNotTaken, tone: "warn" }, 4500, cx2);
          cx2.notify();
          return;
        }

        // 4. Verified delivery: clear composer & draft cache for this terminal.
        this.replyInput?.set_value("");
        this.replyDrafts[address] = { text: "", tokens: [] };
        this.pendingFreeOption = null;
        this.previewImgId = null;
        this.syncReplyFlags();
        this.busy = null;
        const imgN = finalPayload.imagePaths.length;
        this.setNote({ text: imgN > 0 ? s.sentReplyImgs(imgN) : s.sentReply, tone: "ok" }, 3000, cx2);
        cx2.notify();

        // 5. Refresh screen shortly after delivery; if opened for a blocked prompt that is now unblocked, advance/close.
        await cx2.sleep(320);
        if (!this.alive) return;
        const seqBeforeRead = this.findLiveOrDocked(address)?.seq ?? null;
        const got = await this.screen(address);
        if (!this.alive) return;
        if (this.store(address, got)) cx2.notify();
        const settledNow = !got.error && !this.reads[address]?.ask
          ? this.settleIfFinishedAtPrompt(address, got.text, seqBeforeRead)
          : false;
        const aNow = partyList().find((x) => x.address === address);
        const stillBlk = settledNow ? false : resolveStillBlocked(aNow, shared("usagi.activity")?.[address]?.status ?? null);
        if (this.pinnedBlocked && stillBlk === false && !this.reads[address]?.ask) {
          this.advance(cx2, address);
          return;
        }
        if (this.alive) this.fetchSessionMeta(cx2, address, true, true);
      } catch (e) {
        if (!this.alive) return;
        this.busy = null;
        this.setNote({ text: s.sendFail(cut(String(e?.message ?? e), 64)), tone: "warn" }, 4000, cx2);
        cx2.notify();
      }
    });
  }

  toggleMultiOption(i, cx) {
    const address = this.current;
    const ask = this.reads[address]?.ask;
    const o = ask?.options?.[i];
    if (!address || !ask || !o || this.busy) return;
    this.sel = i;
    this.busy = "waiting";
    cx.notify();
    cx.spawn(async (cx2) => {
      const curIdx = ask.selected ?? 0;
      const diff = i - curIdx;
      const keys = [...Array(Math.abs(diff)).fill(diff > 0 ? "down" : "up"), "space"];
      const failed = await this.send(address, keys);
      if (!this.alive) return;
      if (failed) {
        this.busy = null;
        this.setNote({ text: STR[currentLang()].sendFail(cut(failed, 60)), tone: "warn" }, 2800, cx2);
        cx2.notify();
        return;
      }
      await cx2.sleep(120);
      if (!this.alive) return;
      const got = await this.screen(address);
      this.busy = null;
      if (this.alive) {
        this.store(address, got);
        cx2.notify();
      }
    });
  }

  wizardNav(action, cx) {
    const address = this.current;
    const ask = this.reads[address]?.ask;
    if (!address || !ask || this.busy) return;
    this.busy = "waiting";
    cx.notify();
    cx.spawn(async (cx2) => {
      let keys = [];
      if (action === "prev") {
        keys = [ask.wizard?.prevKey || "left"];
      } else if (action === "next") {
        keys = [ask.wizard?.nextKey || "right"];
      } else if (action === "submit") {
        if (ask.multi && !ask.wizard?.submitSelected) {
          const curIdx = ask.selected ?? 0;
          const downSteps = Math.max(0, (ask.options?.length ?? 0) - curIdx);
          keys = [...Array(downSteps).fill("down"), "enter"];
        } else {
          keys = ["enter"];
        }
      }
      const failed = await this.send(address, keys);
      if (!this.alive) return;
      if (failed) {
        this.busy = null;
        this.setNote({ text: STR[currentLang()].sendFail(cut(failed, 60)), tone: "warn" }, 2800, cx2);
        cx2.notify();
        return;
      }
      if (action === "prev" || action === "next") {
        this.setNote({ text: STR[currentLang()].stepNavSent(action === "prev" ? -1 : 1), tone: "info" }, 1800, cx2);
      }
      if (action === "submit") {
        for (const ms of [100, 140, 220]) {
          await cx2.sleep(ms);
          if (!this.alive) return;
          const seqBeforeRead = this.findLiveOrDocked(address)?.seq ?? null;
          const fast = await this.screen(address);
          if (fast.error) continue;
          const nextAsk = fast.text != null ? readPrompt(fast.text) : null;
          const a = partyList().find((x) => x.address === address);
          const stillBlocked = resolveStillBlocked(a, shared("usagi.activity")?.[address]?.status ?? null);
          if (!nextAsk || stillBlocked === false) {
            if (!nextAsk) this.settleIfFinishedAtPrompt(address, fast.text, seqBeforeRead);
            this.busy = null;
            this.advance(cx2, address);
            return;
          }
        }
      } else {
        await cx2.sleep(150);
      }
      if (!this.alive) return;
      const seqBeforeRead = this.findLiveOrDocked(address)?.seq ?? null;
      const got = await this.screen(address);
      this.busy = null;
      if (this.alive) {
        this.store(address, got);
        if (action === "submit" && !got.error && !this.reads[address]?.ask) {
          this.settleIfFinishedAtPrompt(address, got.text, seqBeforeRead);
          this.advance(cx2, address);
        } else {
          cx2.notify();
        }
      }
    });
  }

  choose(i, cx) {
    const address = this.current;
    const ask = this.reads[address]?.ask;
    const o = ask?.options[i];
    if (!o || this.busy) return;
    this.sel = i;
    if (ask.multi) return this.toggleMultiOption(i, cx);
    const codex = /codex/i.test(this.who(address).app ?? "") || ask.marker === "›";
    if (o.free && this.replyInput && !this.isHookOnly(address)) {
      this.pendingFreeOption = o;
      this.setNote({ text: STR[currentLang()].freeReplyBanner(o.n, o.label), tone: "info" });
      this.replyInput.focus();
      cx.notify();
      return;
    }
    if (!ask.answerable || o.free || !initialChoiceKeys(ask, i, codex).length) return this.goTo(address);
    this.busy = "checking";
    this.setNote(null);
    cx.notify();
    cx.spawn(async (cx2) => {
      const got = await this.screen(address);
      if (!this.alive) return;
      const now = got.text != null ? readPrompt(got.text) : null;
      if (!sameAsk(now, ask)) {
        const s = STR[currentLang()];
        this.store(address, got);
        this.busy = null;
        this.setNote({ text: now ? s.qChanged : s.qGone, tone: "warn" });
        cx2.notify();
        return;
      }
      const key = keyFor(now.options[i], codex);
      const initKeys = initialChoiceKeys(now, i, codex);
      const sentEnterFirst = initKeys.length === 1 && initKeys[0] === "enter";
      const label = now.options[i].label;
      const failed = await this.send(address, initKeys);
      if (!this.alive) return;
      if (failed) {
        this.busy = null;
        this.setNote({ text: STR[currentLang()].sendFail(cut(failed, 60)), tone: "warn" });
        cx2.notify();
        return;
      }
      const seq = this.findLiveOrDocked(address)?.seq ?? null;
      this.answered.set(address, { seq, at: Date.now() });
      this.busy = "waiting";
      this.setNote({ text: STR[currentLang()].sentKey(sentEnterFirst ? "Enter" : (key || initKeys[0]), label), tone: "info" });
      cx2.notify();
      let nudged = false;
      let entered = sentEnterFirst;
      let triedKeyFallback = !sentEnterFirst;
      let elapsedMs = 0;
      for (const ms of AFTER_MS) {
        await cx2.sleep(ms);
        elapsedMs += ms;
        if (!this.alive) return;
        const aFast = partyList().find((x) => x.address === address);
        if (resolveStillBlocked(aFast, shared("usagi.activity")?.[address]?.status ?? null) === false) {
          this.busy = null;
          this.advance(cx2, address);
          return;
        }
        const seqBeforeRead = this.findLiveOrDocked(address)?.seq ?? null;
        const again = await this.screen(address);
        if (again.error) continue;
        const next = again.text != null ? readPrompt(again.text) : null;
        const a = partyList().find((x) => x.address === address);
        const stillBlocked = resolveStillBlocked(a, shared("usagi.activity")?.[address]?.status ?? null);
        if (next && !sameAsk(next, ask) && stillBlocked !== false) {
          this.answered.delete(address);
          this.store(address, again);
          this.busy = null;
          this.setNote({ text: STR[currentLang()].nextQ, tone: "info" });
          cx2.notify();
          return;
        }
        if (!next || stillBlocked === false) {
          if (!next) this.settleIfFinishedAtPrompt(address, again.text, seqBeforeRead);
          this.busy = null;
          this.advance(cx2, address);
          return;
        }
        const fb = nextChoiceFallback({
          elapsedMs,
          next,
          targetIndex: i,
          key,
          sentEnterFirst,
          nudged,
          triedKeyFallback,
          entered,
        });
        if (fb) {
          if (fb.needsDoubleCheck) {
            const check = await this.screen(address);
            if (!this.alive) return;
            if (check.error) continue;
            const sure = check.text != null ? readPrompt(check.text) : null;
            if (!sure || !sameAsk(sure, ask) || !sure.answerable || sure.selected !== i) continue;
          }
          if (fb.kind === "nudge") {
            nudged = true;
            await this.send(address, fb.keys);
          } else if (fb.kind === "key") {
            triedKeyFallback = true;
            await this.send(address, fb.keys);
            this.setNote({ text: STR[currentLang()].sentKey(fb.keys[0], label), tone: "info" });
            cx2.notify();
          } else if (fb.kind === "enter") {
            entered = true;
            await this.send(address, fb.keys);
            this.setNote({ text: STR[currentLang()].sentEnter(key || String(i + 1), label), tone: "info" });
            cx2.notify();
          }
        }
      }
      this.answered.delete(address);
      this.busy = null;
      this.setNote({ text: STR[currentLang()].noChange, tone: "warn" });
      this.read(cx2, address);
      cx2.notify();
    });
  }

  async send(address, keys) {
    if (!keys.length) return null;
    if (this.isHermes(address)) return STR[currentLang()].hermesPrompt;
    try {
      const r = await hc(["keys", address, ...keys]);
      return r.code === 0 ? null : (r.stderr || r.stdout || "").trim() || "hc keys failed";
    } catch (e) {
      return String(e?.message ?? e);
    }
  }

  advance(cx, done) {
    if (this.pinned === done) this.pinned = null;
    const q = this.queue().filter((x) => x !== done);
    if (!q.length) return this.dismiss();
    this.switchTarget(q[0], cx);
    this.setNote({ text: STR[currentLang()].answeredNext, tone: "info" });
    this.read(cx, q[0]);
    cx.notify();
  }

  onKey(e, cx) {
    if (!this.press(e.key, e.modifiers ?? {}, cx)) return;
    cx.stop_propagation();
    cx.notify();
  }

  press(k, m, cx) {
    if (k === "escape") {
      if (this.previewImgId) {
        this.previewImgId = null;
        return true;
      }
      if (this.pendingFreeOption) {
        this.pendingFreeOption = null;
        this.replyInput?.blur();
        this.handle.focus();
        return true;
      }
      this.dismiss();
      return true;
    }
    if ((m.platform || m.control) && k === "enter" && this.replyFocused) {
      this.triggerSend(cx);
      return true;
    }
    if (m.control || m.alt || m.platform) return false;
    // Only handle dialog shortcuts when the dialog itself owns keyboard focus;
    // when the reply Textarea or readonly log Editor is focused, let all typing/Enter/arrow keys stay inside it.
    if (!this.handle.is_focused()) return false;
    const hookOnly = this.isHookOnly();
    const ask = hookOnly || this.isHermes() ? null : this.reads[this.current]?.ask;
    const count = ask?.options.length ?? 0;
    if (/^[1-9]$/.test(k) && !m.shift) {
      const i = ask?.options.findIndex((o) => o.n === Number(k)) ?? -1;
      if (i >= 0) this.choose(i, cx);
    } else if (k === "down" && count) { this.sel = ((this.sel ?? -1) + 1) % count; this.setNote(null); }
    else if (k === "up" && count) { this.sel = ((this.sel ?? 0) - 1 + count) % count; this.setNote(null); }
    else if (k === "enter") {
      if (ask && shouldWizardSubmit(ask)) this.wizardNav("submit", cx);
      else if (ask && this.sel != null) this.choose(this.sel, cx);
      else if (this.current) this.goTo(this.current);
    } else if (k === "tab") this.step(m.shift ? -1 : 1, cx);
    else if (k === "right" && !m.shift) this.step(1, cx);
    else if (k === "left" && !m.shift) this.step(-1, cx);
    else return false;
    return true;
  }

  window(t, el) {
    const edge = mix(t.foreground, "#ffffff", 0.45);
    const out = el.relative().bg(t.popover).border(2).border_color(edge);
    if (globalThis.window?.paint_path) {
      out.child(globalThis.window.paint_path(RECT(), Background.linear_gradient(180, mix(t.popover, t.accent, 0.1), mix(t.popover, "#000000", 0.35)))
        .absolute().top(0).left(0).size_full());
    }
    return out.child(div().absolute().top(2).left(2).right(2).bottom(2).border(1).border_color(alpha(edge, "40")));
  }

  button(t, id, label, icon, onClick, strong, disabled = false) {
    return h_flex().id(id).h(26).px(8).gap(5).items_center().flex_none()
      .when(!disabled, (el) => el.cursor_pointer())
      .when(disabled, (el) => el.opacity(0.45))
      .border(2).border_color(strong ? t.accent : alpha(t.foreground, "70")).bg(strong ? alpha(t.accent, "22") : alpha(t.background, "80"))
      .font_family(uiFont("Galmuri9", label)).text_size(10).line_height(1.15).text_color(strong ? t.accent : t.foreground)
      .when(!disabled, (el) => el.hover((s) => s.bg(alpha(t.accent, "33")).border_color(t.accent).text_color(t.accent))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }))
      .when(Boolean(icon), (el) => el.child(svg(ICON(icon)).size(11).flex_none()))
      .child(label);
  }

  small(t, text, color) {
    return div().flex_none().px(4).h(15).flex().items_center().border(1).border_color(alpha(color, "a0"))
      .font_family(uiFont("Galmuri9", text)).text_size(9.5).line_height(1.15).text_color(color).child(text);
  }

  header(t, w, q) {
    const lang = currentLang();
    const zh = lang === "zh-CN";
    const s = STR[lang];
    const at = q.indexOf(this.current);
    const many = q.length > 1;
    const cName = w ? (zh ? (w.ch.zh || w.ch.name) : w.ch.name) : "";
    const helpTag = zh ? "求助!" : "HELP!";
    const campTag = zh ? "营地" : "CAMP";
    const chip = div().flex_none().px(6).h(18).flex().items_center().font_family(uiFont("Galmuri11", w ? helpTag : campTag)).text_size(12);
    const titleStr = w ? s.needsHelp(cName, w.ch.cry) : s.questBoard;
    return h_flex().h(22).flex_none().gap(8).items_center()
      .child(w
        ? chip.bg(t.blocked).text_color("#1a0f2e").child(helpTag)
        : chip.border(1).border_color(t.idle ?? t.dim).text_color(t.idle ?? t.dim).child(campTag))
      .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri11", titleStr)).text_size(13).text_color(t.foreground)
        .child(titleStr))
      .when(many, (el) => el
        .child(div().id("ph-prev").px(4).text_color(t.dim).cursor_pointer().hover((s2) => s2.text_color(t.accent))
          .on_click((_e, cx) => this.step(-1, cx)).child("◀"))
        .child(div().flex_none().font_family(uiFont("Galmuri9", "1")).text_size(10).text_color(t.muted).child(`${at < 0 ? 1 : at + 1} / ${q.length}`))
        .child(div().id("ph-next").px(4).text_color(t.dim).cursor_pointer().hover((s2) => s2.text_color(t.accent))
          .on_click((_e, cx) => this.step(1, cx)).child("▶")))
      .child(div().id("ph-esc").flex_none().px(5).font_family(uiFont("Galmuri9", "Esc")).text_size(10).text_color(t.dim).cursor_pointer()
        .hover((s2) => s2.text_color(t.accent)).on_click(() => this.dismiss()).child("Esc"));
  }

  portrait(t, ch, hookOnly = false) {
    const lang = currentLang();
    const zh = lang === "zh-CN";
    const s = STR[lang];
    const roleStr = zh ? (ch.zhRole || ch.role) : ch.role;
    if (hookOnly) {
      return v_flex().flex_none().w(84).gap(4).items_center()
        .child(div().relative().size(84).flex_none().border(2).border_color(ch.color).bg(alpha(t.background, "c0"))
          .child(image(facePath(ch)).absolute().left(4).top(4).size(72))
          .child(div().absolute().right(3).top(1).text_size(14).text_color(t.blocked).child("!").loop("opacity", { from: 0.2, to: 1, period: 700 })))
        .child(div().max_w(84).truncate().font_family(uiFont("Galmuri9", roleStr)).text_size(10).text_color(t.dim).child(roleStr));
    }

    const now = Date.now();
    const imgFlash = this.imageFlashUntil > now;
    const excited = Boolean(this.pokeBubble) || imgFlash || this.busy === "sending";
    const listening = this.replyFocused || this.replyHasContent;
    const frameCol = excited ? t.accent : this.avatarHovered ? mix(ch.color, "#ffffff", 0.35) : ch.color;
    const moodText = this.pokeBubble
      ? this.pokeBubble
      : this.busy === "sending"
        ? s.moodDelivering
        : imgFlash
          ? s.moodGotPic
          : listening
            ? s.moodListening
            : s.moodWaiting;
    const moodColor = excited ? t.accent : listening ? "#7fe0b8" : t.blocked;
    const badgeGlyph = this.busy === "sending" ? "⚡" : imgFlash ? "★" : this.pokeBubble ? "♥" : listening ? "✎" : "!";
    const bgImg = sceneBackdrop(shared("usagi.scene"));

    // Exact 96×96 frame — aligns flush top-and-bottom with the 96px right-hand speech panel.
    return div().id("ph-avatar-card").relative().size(96).flex_none().cursor_pointer().overflow_hidden()
      .border(2).border_color(frameCol).bg(alpha(t.background, "cc"))
      .tooltip(`${roleStr}\n${s.patTip}`)
      .on_hover((h, cx) => { if (Boolean(h) !== this.avatarHovered) { this.avatarHovered = Boolean(h); cx.notify(); } })
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => this.pokeAvatar(ch, cx))
      .child(image(bgImg).absolute().inset(0).size_full().opacity(0.68))
      .child(div().absolute().inset(0).bg(alpha(ch.color, excited ? "22" : "10")))
      .child(div().absolute().top(2).left(2).size(3).bg(frameCol))
      .child(div().absolute().top(2).right(2).size(3).bg(frameCol))
      .child(div().absolute().bottom(2).left(2).size(3).bg(frameCol))
      .child(div().absolute().bottom(2).right(2).size(3).bg(frameCol))
      .child(div().id("ph-avatar-bob").absolute().left(11).top(excited || this.avatarHovered ? 3 : 6).size(72)
        .when(excited, (el) => el.loop("top", { from: 2, to: 7, period: 260 }))
        .child(image(facePath(ch)).size(72)))
      .child(div().id("ph-av-star").absolute().left(5).top(3).font_family(uiFont("Galmuri9", "✦")).text_size(9.5).line_height(1)
        .text_color(excited ? "#ffe066" : alpha(ch.color, "d0"))
        .frames(excited ? ["★", "✦", "✧"] : ["✦", "·"], excited ? 240 : 950))
      .child(div().id("ph-av-badge").absolute().right(4).top(3).px(3).h(15).flex().items_center().justify_center()
        .border(1).border_color(moodColor).bg(alpha(t.background, "d8"))
        .font_family(uiFont("Galmuri9", badgeGlyph)).text_size(10).line_height(1).text_color(moodColor)
        .child(badgeGlyph))
      .child(div().absolute().left(2).right(2).bottom(2).h(16).px(3).flex().items_center().justify_center()
        .bg(alpha(t.background, "dc")).border_t(1).border_color(alpha(moodColor, "90"))
        .child(div().max_w(86).truncate().font_family(uiFont("Galmuri9", moodText)).text_size(8.5).line_height(1.1)
          .text_color(excited ? "#ffe066" : moodColor).child(moodText)));
  }

  speech(t, w, r, hk, hookOnly = false) {
    const lang = currentLang();
    const zh = lang === "zh-CN";
    const s = STR[lang];
    const cName = zh ? (w.ch.zh || w.ch.name) : w.ch.name;
    const roleStr = zh ? (w.ch.zhRole || w.ch.role) : w.ch.role;
    const ask = r?.ask;
    const meta = this.current ? this.metas[this.current] : null;
    const where = [w.space, w.tab].filter(Boolean).join(" › ");

    if (hookOnly) {
      const lines = [];
      if (r?.error) {
        lines.push(div().font_family(uiFont("Galmuri11", r.error)).text_size(12).text_color(t.blocked).child(cut(r.error, 120)));
      } else if (hk) {
        const hkMsg = s.hookBlocked(hk.hook || "hook");
        const hkDet = zh && hk.detail === "Hook blocked termination" ? "Hook 拦截了操作" : zh && hk.detail === "Running hook…" ? "Hook 执行中…" : hk.detail;
        lines.push(div().font_family(uiFont("Galmuri11", hkMsg)).text_size(12).text_color(t.accent).child(hkMsg));
        if (hkDet) lines.push(div().w_full().truncate().font_family(NORMAL_FONT()).text_size(12).text_color(t.foreground).child(hkDet));
      } else {
        lines.push(div().font_family(uiFont("Galmuri11", s.reading)).text_size(12).text_color(t.dim).child(s.reading));
      }
      return v_flex().flex_1().min_w(0).gap(4)
        .child(h_flex().w_full().min_w(0).gap(6).items_center()
          .child(div().flex_none().font_family(uiFont("Galmuri11", cName)).text_size(14).text_color(w.ch.color).child(cName))
          .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", where || this.current || "")).text_size(10).text_color(t.muted).child(where || this.current || ""))
          .when(Boolean(w.program), (el) => el.child(this.small(t, w.program, /codex/i.test(w.app ?? "") ? t.unknown ?? t.muted : t.accent))))
        .child(this.window(t, v_flex().w_full().min_h(64).px(10).py(7).gap(3))
          .children(lines)
          .child(div().absolute().right(6).bottom(2).text_size(10).text_color(t.accent).child("▼").loop("opacity", { from: 0, to: 1, period: 800 })));
    }

    // AI mode: strictly 96px tall (`h(20)` title row + `4px` gap + `h(72)` RPG dialogue box) so top & bottom align 100% flush with the 96×96 avatar!
    const lines = [];
    if (ask) {
      const headline = ask.question || ask.heading || (zh ? "等待你的确认" : "Awaiting your choice");
      const summaryLine = ask.body?.length
        ? ask.body[ask.body.length - 1]
        : (ask.heading && ask.heading !== headline ? ask.heading : null);
      lines.push(div().w_full().truncate().font_family(uiFont("Galmuri11", headline)).text_size(13).text_color(t.foreground).child(headline));
      if (summaryLine) {
        lines.push(div().w_full().truncate().font_family(NORMAL_FONT()).text_size(11.5).text_color(t.accent).child(summaryLine));
      }
    } else if (r?.error) {
      lines.push(div().w_full().truncate().font_family(uiFont("Galmuri11", r.error)).text_size(12).text_color(t.blocked).child(cut(r.error, 110)));
    } else if (r) {
      lines.push(div().w_full().truncate().font_family(uiFont("Galmuri11", s.cantRead)).text_size(12).text_color(t.foreground).child(s.cantRead));
      lines.push(div().w_full().truncate().font_family(uiFont("Galmuri9", roleStr)).text_size(10).text_color(t.muted).child(`${cName} · ${roleStr}`));
    } else {
      lines.push(div().w_full().truncate().font_family(uiFont("Galmuri11", s.reading)).text_size(12).text_color(t.dim).child(s.reading));
    }

    const branchBadge = meta?.branch ? `⎇ ${meta.branch}` : null;
    const pkgBadge = meta?.packageName && meta.packageName !== w.space ? meta.packageName : null;
    return v_flex().flex_1().min_w(0).h(96).gap(4)
      .child(h_flex().w_full().h(20).flex_none().min_w(0).gap(6).items_center()
        .child(div().flex_none().font_family(uiFont("Galmuri11", cName)).text_size(13.5).text_color(w.ch.color).child(cName))
        .child(div().flex_none().max_w(160).truncate().font_family(uiFont("Galmuri9", roleStr)).text_size(9.5).text_color(t.dim).child(roleStr))
        .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", where || this.current || "")).text_size(10).text_color(t.muted).child(where || this.current || ""))
        .when(Boolean(pkgBadge), (el) => el.child(this.small(t, pkgBadge, t.muted)))
        .when(Boolean(branchBadge), (el) => el.child(this.small(t, branchBadge, "#7fe0b8")))
        .when(Boolean(w.program), (el) => el.child(this.small(t, w.program, /codex/i.test(w.app ?? "") ? t.unknown ?? t.muted : t.accent))))
      .child(this.window(t, v_flex().w_full().h(72).flex_none().px(12).py(8).gap(4).justify_center().overflow_hidden())
        .children(lines)
        .child(div().absolute().right(7).bottom(3).text_size(9).text_color(t.accent).frames(["▼", "▽"], 900)));
  }

  option(t, o, i, ask, on) {
    const s = STR[currentLang()];
    const free = o.free || (!ask.multi && !ask.answerable);
    const fg = on ? t.foreground : free ? t.muted : mix(t.foreground, t.muted, 0.25);
    const box = o.checked === null ? null : o.checked ? "☑" : "☐";
    return h_flex().id(`ph-opt-${o.n}`).w_full().min_w(0).flex_none().px(6).py(3).gap(6).items_start().cursor_pointer()
      .border(1).border_color(on ? alpha(t.accent, "c0") : alpha(t.accent, "00")).bg(on ? alpha(t.accent, "1f") : alpha(t.accent, "00"))
      .hover((s2) => s2.bg(alpha(t.accent, "14")))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => this.choose(i, cx))
      .child(div().w(10).h(16).flex_none().flex().items_center()
        .when(on, (el) => el.child(svg(ICON("cursor")).size(9).text_color(t.accent))))
      .child(div().w(18).h(16).flex_none().flex().items_center().text_size(12).text_color(on ? t.accent : t.dim).child(`${o.n}.`))
      .child(v_flex().flex_1().min_w(0)
        .child(h_flex().w_full().min_w(0).h(16).gap(6).items_center()
          .when(Boolean(box), (el) => el.child(div().flex_none().font_family(uiFont("Galmuri9", box)).text_size(11).text_color(o.checked ? t.done : t.dim).child(box)))
          .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri11", o.label)).text_size(12).text_color(fg).child(o.label))
          .when(o.free, (el) => el.child(this.small(t, s.typeInTerm, t.accent)))
          .when(Boolean(o.hint) && !o.free, (el) => el.child(this.small(t, o.hint, t.dim))))
        .children(o.details.map((d) => div().w_full().truncate().font_family(uiFont("Galmuri9", d)).text_size(10).text_color(t.dim).child(d))));
  }

  wizardBar(t, ask) {
    const s = STR[currentLang()];
    const wiz = ask?.wizard;
    if (!wiz && !ask?.multi) return null;
    const steps = wiz?.steps ?? [];
    return v_flex().w_full().flex_none().gap(4).pt(4).border_t(1).border_color(alpha(t.border, "50"))
      .when(steps.length >= 2, (el) => el.child(
        h_flex().w_full().gap(4).flex_wrap().items_center()
          .children(steps.map((st, idx) => {
            const cur = idx === wiz.currentIndex;
            const col = cur ? t.accent : st.done ? t.done : t.dim;
            const mark = st.done ? "✓" : cur ? "▶" : "☐";
            return h_flex().id(`ph-step-${idx}`).px(5).h(17).gap(3).items_center()
              .border(1).border_color(cur ? t.accent : alpha(col, "60"))
              .bg(cur ? alpha(t.accent, "20") : alpha(t.background, "60"))
              .font_family(uiFont("Galmuri9", st.title)).text_size(9.5).text_color(col)
              .child(mark).child(st.title);
          })),
      ))
      .child(h_flex().w_full().gap(6).items_center()
        .when(Boolean(wiz?.canPrev), (el) => el.child(this.button(t, "ph-wiz-prev", s.prevStep, null, (cx) => this.wizardNav("prev", cx), false, Boolean(this.busy))))
        .when(Boolean(wiz?.canNext), (el) => el.child(this.button(t, "ph-wiz-next", s.nextStep, null, (cx) => this.wizardNav("next", cx), false, Boolean(this.busy))))
        .when(Boolean(wiz?.hasSubmit || ask.multi), (el) => el.child(this.button(t, "ph-wiz-submit", s.submitStep, null, (cx) => this.wizardNav("submit", cx), true, Boolean(this.busy)))));
  }

  cachedConversation(r, meta, lang) {
    const key = `${this.current ?? ""}|${r?.text ?? ""}|${meta?.lastAssistantMarkdown ?? ""}|${Boolean(r?.ask)}|${lang}`;
    if (this.convCache.key === key && this.convCache.value) return this.convCache.value;
    const val = formatConversation({
      screenText: r?.text ?? "",
      transcriptMsg: meta?.lastAssistantMarkdown ?? "",
      ask: r?.ask ?? null,
      lang,
    });
    this.convCache = { key, value: val };
    return val;
  }

  conversationView(t, w, r, hk, cx) {
    const lang = currentLang();
    const s = STR[lang];
    const meta = this.current ? this.metas[this.current] : null;
    const conv = this.cachedConversation(r, meta, lang);
    const hasPretty = Boolean(conv.markdown);
    const showRaw = this.rawMode || !hasPretty;

    if (showRaw && this.logEditor && !checking() && cx) {
      const log = formatHelpLog({ address: this.current, who: w, read: r, hook: hk, lang });
      if (this.lastLogText !== log.plain) {
        const nextText = log.plain;
        this.lastLogText = nextText;
        cx.spawn(async () => {
          if (this.alive && this.logEditor) this.logEditor.set_value(nextText);
        });
      }
    }

    // Auto-scroll to latest message once per loaded terminal snapshot so user sees recent output first.
    const scrollKey = `${this.current ?? ""}|${conv.markdown.length}|${showRaw ? 1 : 0}`;
    if (!showRaw && hasPretty && this.convScroll && this.convScrolledKey !== scrollKey && !checking() && cx) {
      this.convScrolledKey = scrollKey;
      cx.spawn(async (cx2) => {
        await cx2.sleep(40);
        if (this.alive && this.convScroll) {
          try { this.convScroll.scroll_to_item(1); } catch {}
        }
      });
    }

    const toggleLabel = showRaw ? s.prettyView : s.rawView;
    const topBar = h_flex().w_full().h(24).flex_none().px(10).gap(6).items_center()
      .border_b(1).border_color(alpha(t.border, "55")).bg(alpha(t.background, "88"))
      .child(div().flex_none().font_family(uiFont("Galmuri9", s.convTitle)).text_size(10).text_color(t.accent).child(`✦ ${s.convTitle}`))
      .child(div().flex_1().min_w(0))
      .when(hasPretty, (el) => el.child(
        div().id("ph-raw-toggle").flex_none().px(6).h(16).flex().items_center().cursor_pointer()
          .border(1).border_color(alpha(t.border, "80")).bg(alpha(t.surface, "90"))
          .font_family(uiFont("Galmuri9", toggleLabel)).text_size(9).text_color(t.muted)
          .hover((s2) => s2.border_color(t.accent).text_color(t.accent))
          .on_mouse_down("left", (_e, cx2) => cx2.stop_propagation())
          .on_click((_e, cx2) => { cx2.stop_propagation(); this.rawMode = !this.rawMode; cx2.notify(); })
          .child(toggleLabel),
      ));

    const scrollArea = v_flex().id("ph-conv-scroll").flex_1().min_h(0).w_full().overflow_y_scrollbar().px(12).py(10).gap(4)
      .font_family(NORMAL_FONT()).text_size(13).text_color(t.foreground)
      .when(Boolean(this.convScroll), (el) => el.track_scroll(this.convScroll))
      .on_mouse_down("left", (_e, cx2) => cx2.stop_propagation())
      .child(TextView.markdown(`ph-md-${this.current ?? "none"}-${conv.source}`, conv.markdown)
        .selectable(true).raw_html(false).w_full())
      .child(div().h(1).flex_none());

    const body = showRaw
      ? div().id("ph-raw-box").flex_1().min_h(0).w_full().overflow_hidden()
        .on_mouse_down("left", (_e, cx2) => cx2.stop_propagation())
        .child(this.logEditor
          ? Editor.new(this.logEditor).size_full()
          : div().p(10).font_family(NORMAL_FONT()).text_size(12.5).text_color(t.foreground).child(conv.rawClean || r?.error || s.reading))
      : scrollArea;

    return v_flex().id("ph-conv-card").w_full().flex_1().min_h(0).overflow_hidden()
      .border(1).border_color(alpha(t.border, "72")).bg(alpha(t.background, "d4"))
      .child(topBar)
      .child(body);
  }

  renderImageToken(tokCtx, t) {
    const id = tokCtx?.token?.id;
    const att = id ? this.attachments[id] : null;
    const label = att?.label || tokCtx?.token?.label || tokCtx?.token?.text || "img";
    return h_flex().h(20).px(5).gap(4).items_center().cursor_pointer()
      .border(1).border_color(tokCtx?.selected ? t.accent : alpha(t.accent, "95"))
      .bg(tokCtx?.selected ? alpha(t.accent, "32") : alpha(t.accent, "1c"))
      .when(Boolean(att?.path), (el) => el.child(image(att.path).size(15).flex_none()))
      .child(div().flex_none().font_family(uiFont("Galmuri9", label)).text_size(10).line_height(1.1).text_color("#ffe066").child(label));
  }

  composerPanel(t, ask = null) {
    const lang = currentLang();
    const s = STR[lang];
    const activeTokens = this.replyInput?.tokens?.() ?? [];
    const activeAtts = activeTokens.map((sp) => this.attachments[sp.token?.id]).filter(Boolean);
    const previewAtt = this.previewImgId ? this.attachments[this.previewImgId] : null;

    // When replying inside a choice prompt's free-text option, show a compact bar allowing return to choices.
    const freeBar = ask
      ? h_flex().id("ph-free-bar").w_full().flex_none().h(24).px(8).gap(8).items_center()
        .border_b(1).border_color(alpha(t.accent, "55")).bg(alpha(t.accent, "14"))
        .child(div().flex_1().min_w(0).truncate().font_family(uiFont("Galmuri9", s.typingNote)).text_size(9.5).text_color(t.accent)
          .child(this.pendingFreeOption ? s.freeReplyBanner(this.pendingFreeOption.n, this.pendingFreeOption.label) : s.typingNote))
        .when(Boolean(this.pendingFreeOption), (el) => el.child(
          div().id("ph-back-opts").flex_none().px(6).h(16).flex().items_center().cursor_pointer()
            .border(1).border_color(alpha(t.border, "80")).bg(alpha(t.background, "90"))
            .font_family(uiFont("Galmuri9", s.backToOptions)).text_size(9).text_color(t.muted)
            .hover((s2) => s2.border_color(t.accent).text_color(t.accent))
            .on_mouse_down("left", (_e, cx2) => cx2.stop_propagation())
            .on_click((_e, cx2) => {
              cx2.stop_propagation();
              this.pendingFreeOption = null;
              this.replyInput?.blur();
              this.handle.focus();
              cx2.notify();
            })
            .child(s.backToOptions),
        ))
      : null;

    const previewLightbox = previewAtt
      ? h_flex().id("ph-img-lightbox").w_full().flex_none().p(6).gap(8).items_center()
        .border_b(1).border_color(alpha(t.accent, "70")).bg(alpha(t.background, "e8"))
        .child(image(previewAtt.path).h(120).w(180).flex_none())
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(div().font_family(uiFont("Galmuri11", previewAtt.label)).text_size(11).text_color(t.accent).child(previewAtt.label))
          .child(div().w_full().truncate().font_family(NORMAL_FONT()).text_size(10.5).text_color(t.dim).child(previewAtt.path))
          .child(h_flex().gap(6).pt(2)
            .child(this.button(t, "ph-lb-close", s.closePreview, null, (cx2) => { this.previewImgId = null; cx2.notify(); }, false))
            .child(this.button(t, "ph-lb-rm", lang === "zh-CN" ? "移除图片" : "Remove", "close", (cx2) => this.removeAttachment(previewAtt.id, cx2), false))))
      : null;

    const thumbStrip = activeAtts.length
      ? h_flex().id("ph-img-strip").w_full().flex_none().px(8).py(5).gap(6).flex_wrap().items_center()
        .border_b(1).border_color(alpha(t.border, "48")).bg(alpha(t.surface, "60"))
        .children(activeAtts.map((att) => h_flex().id(`ph-att-${att.id}`).h(42).pl(4).pr(5).gap(6).items_center()
          .border(1).border_color(this.previewImgId === att.id ? t.accent : alpha(t.accent, "75"))
          .bg(alpha(t.background, "c8"))
          .child(div().id(`ph-att-img-${att.id}`).size(34).flex_none().cursor_pointer().overflow_hidden()
            .border(1).border_color(alpha(t.border, "70"))
            .on_mouse_down("left", (_e, cx2) => cx2.stop_propagation())
            .on_click((_e, cx2) => { cx2.stop_propagation(); this.previewImgId = this.previewImgId === att.id ? null : att.id; cx2.notify(); })
            .child(image(att.path).size(34)))
          .child(div().font_family(uiFont("Galmuri9", att.label)).text_size(10).text_color("#ffe066").child(att.label))
          .child(div().id(`ph-att-x-${att.id}`).size(16).flex_none().flex().items_center().justify_center().cursor_pointer()
            .text_color(t.dim).hover((s2) => s2.text_color(t.blocked))
            .on_mouse_down("left", (_e, cx2) => cx2.stop_propagation())
            .on_click((_e, cx2) => { cx2.stop_propagation(); this.removeAttachment(att.id, cx2); })
            .child(svg(ICON("close")).size(9)))))
      : null;

    const field = this.replyInput
      ? div().relative().flex_1().min_w(0).px(8).py(6)
        .when(!this.replyHasRawText, (el) => el.child(
          div().absolute().left(8).top(7).right(8).truncate().font_family(NORMAL_FONT()).text_size(12.5).text_color(t.dim).child(s.replyPlaceholder),
        ))
        .child(Textarea.new(this.replyInput).w_full().font_family(NORMAL_FONT()).text_size(13).text_color(t.foreground)
          .token((tokCtx, _cx) => this.renderImageToken(tokCtx, t))
          .on_token_click((ev, cx2) => {
            const id = ev?.token?.id;
            if (id && this.attachments[id]) {
              this.previewImgId = this.previewImgId === id ? null : id;
              cx2.notify();
            }
          }))
      : div().flex_1().min_w(0).px(8).py(6).font_family(NORMAL_FONT()).text_size(12.5).text_color(t.dim).child(s.replyPlaceholder);

    const attachBtn = div().id("ph-attach-img").size(28).flex_none().mr(6).mb(6).flex().items_center().justify_center().cursor_pointer()
      .border(1).border_color(alpha(t.border, "70")).bg(alpha(t.background, "80")).text_color(t.muted)
      .hover((s2) => s2.border_color(t.accent).text_color(t.accent).bg(alpha(t.accent, "1e")))
      .tooltip(s.attachImg)
      .on_mouse_down("left", (_e, cx2) => cx2.stop_propagation())
      .on_click((_e, cx2) => { cx2.stop_propagation(); this.pickImageFiles(cx2); })
      .child(svg(ICON("image-attach")).size(14));

    return v_flex().id("ph-composer").w_full().flex_none().overflow_hidden()
      .border(2).border_color(this.replyFocused ? t.accent : alpha(t.border, "85"))
      .bg(alpha(t.background, "d8"))
      .on_mouse_down("left", (_e, cx2) => cx2.stop_propagation())
      .on_drop((e, cx2) => this.insertImagePaths(e?.paths ?? [], cx2))
      .when(Boolean(freeBar), (el) => el.child(freeBar))
      .when(Boolean(previewLightbox), (el) => el.child(previewLightbox))
      .when(Boolean(thumbStrip), (el) => el.child(thumbStrip))
      .child(h_flex().w_full().items_end().gap(4)
        .child(field)
        .child(attachBtn));
  }

  /** Tight, zero-whitespace choice panel rendered ONLY when the target terminal is on a choice/permission menu. */
  choicePanel(t, ask) {
    const s = STR[currentLang()];
    const note = ask.why === "multi" ? s.multiNote : null;
    const wizBar = this.wizardBar(t, ask);
    const detailLines = [
      ...(ask.heading && ask.heading !== ask.question ? [ask.heading] : []),
      ...(ask.body ?? []).slice(0, BODY_LINES),
    ];
    const needsScroll = ask.options.length > 6;

    const optionsList = v_flex().w_full().gap(2)
      .when(needsScroll, (el) => el.max_h(190).overflow_y_scrollbar())
      .children(ask.options.map((o, i) => this.option(t, o, i, ask, i === this.sel)));

    return v_flex().id("ph-opt-card").w_full().flex_none().p(8).gap(4)
      .border(2).border_color(alpha(t.accent, "80")).bg(alpha(t.background, "dc"))
      .when(detailLines.length > 0, (el) => el.child(
        v_flex().w_full().pb(4).gap(2).border_b(1).border_color(alpha(t.border, "48"))
          .children(detailLines.map((l, idx) => div().w_full().font_family(NORMAL_FONT())
            .text_size(idx === 0 ? 11.5 : 11)
            .text_color(idx === 0 ? t.accent : mix(t.foreground, "#ffffff", 0.25))
            .child(l))),
      ))
      .when(Boolean(note), (el) => el.child(div().font_family(uiFont("Galmuri9", note)).text_size(10).text_color(t.working).child(note)))
      .child(optionsList)
      .when(Boolean(wizBar), (el) => el.child(wizBar));
  }

  /** Unified bottom interaction slot mirroring the target terminal's real state 1:1 (never coexists choice + input). */
  interactionPanel(t, r) {
    const ask = r?.ask ?? null;
    const mode = resolveInteractionMode({ ask, freeReplyActive: Boolean(this.pendingFreeOption) });
    if (mode === "choice") return this.choicePanel(t, ask);
    return this.composerPanel(t, mode === "free_choice" ? ask : null);
  }

  hookBody(t, w, r, hk, cx) {
    const lang = currentLang();
    if (!r?.tail?.length && !hk && !r?.error) return div().flex_1();
    const log = formatHelpLog({ address: this.current, who: w, read: r, hook: hk, lang });
    if (this.logEditor && this.lastLogText !== log.plain && !checking() && cx) {
      const nextText = log.plain;
      this.lastLogText = nextText;
      cx.spawn(async () => {
        if (this.alive && this.logEditor) this.logEditor.set_value(nextText);
      });
    }
    return div().id("ph-log-box").w_full().flex_1().min_h(0).overflow_hidden()
      .border(1).border_color(alpha(t.border, "60")).bg(alpha(t.background, "c8"))
      .on_mouse_down("left", (_e, cx2) => cx2.stop_propagation())
      .child(this.logEditor
        ? Editor.new(this.logEditor).size_full()
        : div().p(8).font_family(NORMAL_FONT()).text_size(12.5).text_color(t.foreground).child(log.plain));
  }

  status(t) {
    const s = STR[currentLang()];
    const text = this.busy === "checking" ? s.checkingAgain : this.note?.text ?? null;
    if (!text) return div().h(14).flex_none();
    const color = this.busy !== "checking" && this.note?.tone === "warn" ? t.blocked : this.note?.tone === "ok" ? t.done : t.accent;
    return h_flex().h(14).flex_none().gap(6).items_center().font_family(uiFont("Galmuri9", text)).text_size(10).text_color(color)
      .when(Boolean(this.busy), (el) => el.child(div().id("ph-wait").w(10).frames(["◐", "◓", "◑", "◒"], 160)))
      .child(div().flex_1().min_w(0).truncate().child(text));
  }

  footer(t, hookOnly = false) {
    const s = STR[currentLang()];
    const ask = this.reads[this.current]?.ask;
    if (hookOnly) {
      const hint = s.hintLog;
      return h_flex().h(28).flex_none().gap(6).items_center()
        .child(this.button(t, "ph-go", s.goTerm, "monitor", () => this.goTo(this.current), true))
        .child(this.button(t, "ph-copy-log", s.copyLog, "quill", (cx) => this.copyLog("log", cx), false))
        .child(this.button(t, "ph-copy-json", s.copyJson, null, (cx) => this.copyLog("json", cx), false))
        .child(div().flex_1().min_w(0))
        .child(div().flex_none().font_family(uiFont("Galmuri9", hint)).text_size(9).line_height(1.15).text_color(t.dim).child(hint));
    }

    // Confirmed AI HELP button order:
    // [ Go to terminal ] [ Send ] [ Copy Session ID ] [ Copy Log ] [ Copy JSON ]
    const mode = this.currentInteractionMode();
    const hint = mode === "choice" ? s.hintAnswer : s.hintReply;
    const sending = Boolean(this.busy);
    const sendReady = mode === "choice" ? Boolean(ask && (this.sel != null || ask.multi)) : this.replyHasContent;
    return h_flex().h(28).flex_none().gap(6).items_center()
      .child(this.button(t, "ph-go", s.goTerm, "monitor", () => this.goTo(this.current), false))
      .child(this.button(t, "ph-send", sending ? s.sending : s.sendReply, "send", (cx) => this.triggerSend(cx), sendReady && !sending, sending))
      .child(this.button(t, "ph-copy-sid", s.copySid, "session-id", (cx) => this.copySessionId(cx), false))
      .child(this.button(t, "ph-copy-log", s.copyLog, "quill", (cx) => this.copyLog("log", cx), false))
      .child(this.button(t, "ph-copy-json", s.copyJson, null, (cx) => this.copyLog("json", cx), false))
      .child(div().flex_1().min_w(0))
      .child(div().flex_none().font_family(uiFont("Galmuri9", hint)).text_size(9).line_height(1.15).text_color(t.dim).child(hint));
  }

  nobody(t) {
    const s = STR[currentLang()];
    const ch = protagonistOf(shared("usagi.prefs")?.protagonist);
    return v_flex().flex_1().min_h(0).gap(10).items_center().justify_center()
      .child(div().relative().size(84).border(2).border_color(alpha(ch.color, "a0")).bg(alpha(t.background, "c0"))
        .child(image(facePath(ch)).absolute().left(4).top(4).size(72).opacity(0.9)))
      .child(div().font_family(uiFont("Galmuri11", s.nobodyTitle(ch.cry))).text_size(14).text_color(t.foreground).child(s.nobodyTitle(ch.cry)))
      .child(div().font_family(uiFont("Galmuri9", s.nobodySub)).text_size(10).text_color(t.dim).child(s.nobodySub));
  }

  render(cx) {
    const s = STR[currentLang()];
    const t = theme();
    const q = this.queue();
    const rawQ = (!this.pinned || this.pinnedBlocked) ? this.queue(false) : q;
    const address = this.current;
    if (!checking() && !this.busy && address && !this.dismissSyncQueued) {
      const userTyping = this.replyFocused || this.replyHasRawText || Boolean(this.pendingFreeOption);
      if (!userTyping && (!this.pinned || this.pinnedBlocked) && !rawQ.includes(address)) {
        this.dismissSyncQueued = true;
        cx.timer.after(0, (cx2) => {
          this.dismissSyncQueued = false;
          if (this.alive) this.tick(cx2);
        });
      }
    }
    const w = address ? this.who(address) : null;
    const r = address ? this.reads[address] : null;
    const hk = address ? hookForTerminal(address) : null;
    const hookOnly = address ? this.isHookOnly(address) : this.hookOnlyProp;

    const root = v_flex().id("usagi-help").track_focus(this.handle).size_full().min_h(0).p(14).gap(8)
      .text_color(t.foreground).text_size(12)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx2) => this.onKey(e, cx2));
    const framed = this.window(t, root);
    if (!address) {
      return framed.child(this.header(t, null, q)).child(this.nobody(t))
        .child(h_flex().h(20).flex_none().justify_end().font_family(uiFont("Galmuri9", s.escClose)).text_size(10).text_color(t.dim).child(s.escClose));
    }
    if (this.isHermes(address)) {
      const location = [w.space, w.tab, address].filter(Boolean).join(" · ");
      return framed.child(this.header(t, w, q))
        .child(v_flex().flex_1().min_h(0).gap(10).items_center().justify_center()
          .child(this.portrait(t, w.ch, true))
          .child(div().font_family(uiFont("Galmuri9", location)).text_size(11).text_color(t.dim).child(location))
          .child(div().font_family(uiFont("Galmuri11", s.hermesPrompt)).text_size(13).child(s.hermesPrompt))
          .child(this.button(t, "ph-go", s.goTerm, "monitor", () => this.goTo(address), true)));
    }
    if (hookOnly) {
      return framed
        .child(this.header(t, w, q))
        .child(h_flex().w_full().min_w(0).flex_none().gap(12).items_start()
          .child(this.portrait(t, w.ch, true))
          .child(this.speech(t, w, r, hk, true)))
        .child(this.hookBody(t, w, r, hk, cx))
        .child(this.status(t))
        .child(this.footer(t, true));
    }
    return framed
      .child(this.header(t, w, q))
      .child(h_flex().w_full().min_w(0).flex_none().gap(12).items_start()
        .child(this.portrait(t, w.ch, false))
        .child(this.speech(t, w, r, hk, false)))
      .child(this.conversationView(t, w, r, hk, cx))
      .child(this.interactionPanel(t, r))
      .child(this.status(t))
      .child(this.footer(t, false));
  }
}
