import assert from "node:assert/strict";
import {
  cleanScreenToMarkdown,
  formatConversation,
  resolveInteractionMode,
  isHookOnlyHelp,
  normalizeToolName,
  formatSessionCopyText,
  composeReplyPayload,
  classifyFreeEntryState,
  classifyHcSendResult,
} from "./conversation.js";

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("cleanScreenToMarkdown strips ANSI, TUI status bars, Thought noise, and active bottom permission prompt", () => {
  const screen = [
    "  ✅ 动画铁律确认",
    "",
    "  • 动画代码 0 改动。",
    "  1. **保持极简与通用**：",
    "     在不牺牲 `hardline` **极简、100%",
    "     通用、零领域硬编码**的前提下优化体验。",
    "",
    "○ Thought for 4m 12s (All test suites pass...)",
    "▸ Thought for 5s, 241 tokens",
    "● Edited 1 file (page_shot.py)",
    "● Ran 3 commands (git status · pytest)",
    "⣿ 4/6 steps · Running command... 12s",
    "Command",
    "──────────────────────────────────────────────",
    "Reason: Pushing to origin/main updates remote.",
    "Requesting permission for:",
    "   git push origin main",
    "Run this command?",
    "> 1. Yes, run command",
    "  2. No, cancel",
    "  ↑/↓ Navigate · tab Amend",
    "? for shortcuts   ● 1 运行中   82.6 t/s | 上下文 76%   auto · Gemini 4 Neon",
  ].join("\n");

  const res = cleanScreenToMarkdown(screen, { lang: "zh-CN", hasAsk: true });
  assert.match(res.markdown, /### ✅ 动画铁律确认/);
  assert.match(res.markdown, /> \*⚙ Edited 1 file \(page_shot\.py\)\*\n>\n> \*⚙ Ran 3 commands/);
  assert.match(res.markdown, /100% 通用、零领域硬编码|100%通用、零领域硬编码/);
  assert.doesNotMatch(res.markdown, /Thought for 4m 12s/, "verbose Thought lines should not clutter prose");
  assert.doesNotMatch(res.markdown, /Thought for 5s/, "▸ Thought lines should not clutter prose");
  assert.doesNotMatch(res.markdown, /4\/6 steps/, "spinner step status should not clutter prose");
  assert.doesNotMatch(res.markdown, /Yes, run command/, "active bottom choice block must not duplicate inside conversation");
  assert.doesNotMatch(res.markdown, /\? for shortcuts/);
  assert.doesNotMatch(res.markdown, /↑\/↓ Navigate/);

  const geminiScreen = [
    "Here is my analysis of the bug.",
    "Allow tool execution?",
    "● 1. Allow once",
    "  2. Allow always",
    "  3. Cancel",
  ].join("\n");
  const gRes = cleanScreenToMarkdown(geminiScreen, { lang: "en", hasAsk: true });
  assert.match(gRes.markdown, /Here is my analysis of the bug\./);
  assert.doesNotMatch(gRes.markdown, /Allow once|Allow tool execution/, "Gemini ● choice block must not duplicate inside conversation");
});

test("formatConversation preserves rich real screen conversation instead of overwriting with tiny tool preamble", () => {
  const richScreen = [
    "  ✅ 核心方案拆解",
    "  • 第一步：解耦展示标题与内部语义字段，避免口播选句退化。",
    "  • 第二步：同步升级版本号并验证全部 150 个离线单测。",
    "  Command",
    "  ──────────────────────────────",
    "  Run this command?",
    "  > 1. Yes",
    "    2. No",
  ].join("\n");
  const tinyPreamble = "Running final test before push.";
  const res = formatConversation({
    screenText: richScreen,
    transcriptMsg: tinyPreamble,
    ask: { question: "Run this command?", options: [{ n: 1, label: "Yes" }] },
    lang: "zh-CN",
  });
  assert.equal(res.source, "screen", "rich screen content must win over short mid-turn preamble");
  assert.match(res.markdown, /### ✅ 核心方案拆解/);
  assert.doesNotMatch(res.markdown, /Run this command\?/);

  // When screen is empty/short, transcript fills cleanly
  const emptyScr = formatConversation({
    screenText: "",
    transcriptMsg: "### Full Markdown Reply\n\nDetailed answer here.",
    ask: null,
    lang: "en",
  });
  assert.equal(emptyScr.source, "transcript");
  assert.match(emptyScr.markdown, /### Full Markdown Reply/);
});

test("resolveInteractionMode never coexists unrelated choice panel with chat input box", () => {
  assert.equal(resolveInteractionMode({ ask: null, freeReplyActive: false }), "reply");
  assert.equal(resolveInteractionMode({ ask: { options: [{ n: 1 }], why: null }, freeReplyActive: false }), "choice");
  assert.equal(resolveInteractionMode({ ask: { options: [{ n: 1 }], why: "multi" }, freeReplyActive: false }), "choice");
  assert.equal(resolveInteractionMode({ ask: { options: [{ n: 1, free: true }], why: null }, freeReplyActive: true }), "free_choice");
  assert.equal(resolveInteractionMode({ ask: { options: [{ n: 1, free: true }], why: "typing" }, freeReplyActive: false }), "free_choice");
});

test("isHookOnlyHelp isolates live Hook blocks from AI replies strictly and ignores expired hooks", () => {
  const now = 1_700_000_000_000;
  assert.equal(isHookOnlyHelp({ hookOnlyProp: true, now }), true);
  assert.equal(isHookOnlyHelp({ hook: { status: "blocked", until: now + 5000 }, ask: null, now }), true);
  assert.equal(isHookOnlyHelp({ hook: { status: "error", until: now + 5000 }, ask: null, now }), true);
  assert.equal(isHookOnlyHelp({ hook: { status: "blocked", until: now - 1 }, ask: null, now }), false, "expired hook must not hijack AI HELP");
  assert.equal(isHookOnlyHelp({ hook: { status: "error", until: now }, ask: null, now }), false, "hook at exact expiry must not hijack AI HELP");
  assert.equal(isHookOnlyHelp({ hook: { status: "allow", until: now + 5000 }, ask: null, now }), false);
  assert.equal(isHookOnlyHelp({ hook: { status: "blocked", until: now + 5000 }, ask: { options: [] }, now }), false);
  assert.equal(isHookOnlyHelp({ hook: null, ask: null, now }), false);
});

test("formatSessionCopyText formats exact 4-line copy output across all supported agent tools", () => {
  assert.equal(normalizeToolName("agy"), "antigravity");
  assert.equal(normalizeToolName("claude-code"), "claude");
  assert.equal(normalizeToolName("Codex"), "codex");

  const zhOut = formatSessionCopyText({
    tool: "antigravity",
    packageName: "herdr-usagi",
    sessionId: "00000000-0000-4000-8000-000000000001",
    worktree: "/Users/demo/workspace/herdr-usagi",
    branch: "main",
  }, "zh-CN");
  assert.equal(zhOut, [
    "项目包名: herdr-usagi",
    "antigravity session id: 00000000-0000-4000-8000-000000000001",
    "git worktree: /Users/demo/workspace/herdr-usagi",
    "git branch: main",
  ].join("\n"));

  const fallbackOut = formatSessionCopyText({
    app: "claude-code",
    packageName: "demo",
    sessionId: null,
    cwd: "/Users/demo",
    worktree: null,
    branch: null,
  }, "en");
  assert.equal(fallbackOut, [
    "Project package: demo",
    "claude session id: (unknown)",
    "git worktree: /Users/demo",
    "git branch: N/A",
  ].join("\n"));
});

test("composeReplyPayload replaces inline image tokens in-place while preserving newlines and spacing", () => {
  const content = {
    text: "请看这里[图片1]布局\n还有第二张[图片2]",
    tokens: [
      { range: { start: 4, end: 9 }, token: { id: "img-1", text: "[图片1]", label: "图片1" } },
      { range: { start: 17, end: 22 }, token: { id: "img-2", text: "[图片2]", label: "图片2" } },
    ],
  };
  const att = {
    "img-1": { path: "/local/a.png" },
    "img-2": { path: "/local/b.png" },
  };
  const remote = { "img-1": "/remote/a.png" };
  const out = composeReplyPayload(content, att, remote);
  assert.equal(out.hasContent, true);
  assert.deepEqual(out.usedIds, ["img-1", "img-2"]);
  assert.deepEqual(out.imagePaths, ["/remote/a.png", "/local/b.png"]);
  assert.equal(out.text, "请看这里 /remote/a.png 布局\n还有第二张 /local/b.png");
  assert.equal(composeReplyPayload({ text: "  \n  ", tokens: [] }, {}, {}).hasContent, false);
});

test("classifyFreeEntryState allows typing transition (even when option label changes) and classifyHcSendResult catches started:false", () => {
  const orig = { question: "Proceed?", options: [{ n: 1, label: "Yes" }, { n: 3, label: "No, and tell Claude..." }], why: null };
  // Pressing "3" turns row 3 into inline typing input (`why: "typing"`) with a new label -> MUST be "ready", never aborted!
  const typingNow = { question: "Proceed?", options: [{ n: 1, label: "Yes" }, { n: 3, label: "Type here..." }], why: "typing" };
  const sameStub = (a, b) => a?.options?.[1]?.label === b?.options?.[1]?.label;
  assert.equal(classifyFreeEntryState(typingNow, orig, sameStub), "ready");
  assert.equal(classifyFreeEntryState(null, orig, sameStub), "ready");
  assert.equal(classifyFreeEntryState({ ...orig, selected: 0 }, orig, sameStub), "still_menu");
  assert.equal(classifyFreeEntryState({ question: "Other?", options: [{ n: 1, label: "A" }, { n: 2, label: "B" }], why: null, selected: 0 }, orig, sameStub), "changed");

  // `hc send --force --json` returning code 0 with started:false must NOT report ok
  assert.deepEqual(classifyHcSendResult({ code: 0, stdout: '{"started":false,"status":"idle","turn":5}' }, 5, { turn: 5, status: { state: "idle" } }), { ok: false, retryEnter: true, status: "idle" });
  // If turn advanced or agent moved to working, confirm ok
  assert.equal(classifyHcSendResult({ code: 0, stdout: '{"started":false,"status":"idle","turn":5}' }, 5, { turn: 6, status: { state: "working" } }).ok, true);
  // Non-status programs return started:null -> ok
  assert.equal(classifyHcSendResult({ code: 0, stdout: '{"started":null,"status":null,"turn":0}' }, 0, null).ok, true);
  // Non-zero exit -> error, no retryEnter
  const fail = classifyHcSendResult({ code: 1, stderr: "terminal gone", stdout: "" });
  assert.equal(fail.ok, false);
  assert.equal(fail.retryEnter, false);
  assert.match(fail.error, /terminal gone/);
});

console.log(`all passed (${ok})`);
