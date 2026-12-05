// Pure conversation beautifier, interaction-slot state planner, Session ID formatter,
// and inline-token reply payload composer for the Usagi HELP! AI reply dialog.
// Zero Herdr / GPUI calls — tested by `node conversation.test.mjs`.

const ANSI_RE = /\x1b(?:\[[0-9;?]*[A-Za-z]|\][^\x07\x1b]*(?:\x07|\x1b\\))/g;
const CTRL_RE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g;
const RULE_RE = /^\s*[─━═╌┄┈╍┅┉]{6,}\s*$/;
const BOX_TOP_RE = /^\s*[╭┌╔][─━═]{4,}[╮┐╗]?\s*$/;
const BOX_BOT_RE = /^\s*[╰└╚][─━═]{4,}[╯┘╝]?\s*$/;
const CURSOR_RE = /[█▌▎▏▉▊▋▍▁]/g;

// TUI chrome / footer / key-hint lines to strip so only clean conversation remains.
const CHROME_LINE_RES = [
  /^\?\s*for\s+shortcuts\b/i,
  /^[⏵▸●○◐◓◑◒]\s*(?:auto mode|bypass permissions|plan mode|\d+\s*运行中|Agent\()/i,
  /^(?:shift\+tab|ctrl\+[a-z]|esc\s+to\s+(?:cancel|close|interrupt)|alt\+m\s+to\s+send)/i,
  /^(?:↑\/↓\s*Navigate|←\/→|Space\s+to\s+(?:toggle|select)|Enter\s+to\s+(?:confirm|submit|continue))/i,
  /^Jump\s+to\s+bottom\b/i,
  /上下文\s*\d+%/,
  /\d+(?:\.\d+)?\s*t\/s\s*\|/i,
  /^\s*(?:auto|fast|manual)\s*·\s*(?:Gemini|Claude|GPT|Codex|Opus|Sonnet)/i,
  /^\s*(?:\d+[hms][\s\dhm]*)\s*·\s*[\d.]+[kM]?\s*tokens?\b/i,
  /^[⣿⣷⣯⣟⡿⢿⣻⣽⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]\s*\d+\/\d+\s*steps\b/i,
  /^[└├]\s*[✓✔●○]\s+\S/,
  /^(?:[✓✔●○]\s+\S.+?){2,}$/,
];

// CLI internal progress / tool-call summary lines (Antigravity, Claude Code, Codex, Pi).
const TOOL_ACTIVITY_RE = /^(?:[•●○◦▪▸▶⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏⢿⣻⣽⣾⣷⣯⣟⡿*…]\s*)?(?:Ran\s+(?:\d+\s+(?:shell\s+)?commands?|\([^)]*\))|Explored\s+\d+\s+files?|Read\s+\d+\s+files?|Edited\s+\d+\s+files?|Edited\s+\S+|Created\s+\S+|Searched\s+\S+|Thought\s+for\s+\S+|Crunched\s+for\s+\S+|Messaged\s+\d+\s+subagent|Agent\s+"[^"]+"\s+finished|Running\s*(?:command|\()|Conversation\s+compacted|\d+\s+more\s+actions?\b|Message\s+from\s+@\S+)/i;

// Option / prompt lines at the bottom of a terminal screen when a choice/permission box is open.
const OPTION_LINE_RE = /^\s*(?:[❯›▶▸➤→>●]\s*)?\d{1,2}[.)]\s+\S/;
const PROMPT_ASK_RE = /^(?:Would you like to|Do you want to|Run this command\??|Allow\b|Approve\b|Reason:|Requesting permission for:|Command$)/i;

// Natural Chinese/emoji section heading lines printed without `#` in CLI output.
const VISUAL_HEADING_RE = /^(?:[✅⚠️❌🔍📌🎯🚀💡🔧✨📋]\s*\S.{1,80}|[一二三四五六七八九十]+[、.．]\s*\S.{1,60})$/;

const CJK_RE = /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;
const MD_STRUCT_RE = /^(?:#{1,6}\s|[-*+•]\s|\d+[.)]\s|>\s?|```|~~~|\|.*\|)/;
const SENTENCE_END_RE = /[。！？.!?:：;；】」』）)"']$/;

function cleanLine(raw) {
  return String(raw ?? "")
    .replace(ANSI_RE, "")
    .replace(CTRL_RE, "")
    .replace(CURSOR_RE, "")
    .replace(/^(\s*)[│┃║]\s?/, "$1")
    .replace(/\s?[│┃║]\s*$/, "")
    .replace(/\s+$/, "");
}

function isChromeNoise(trimmed) {
  if (!trimmed) return false;
  return CHROME_LINE_RES.some((re) => re.test(trimmed));
}

/**
 * Strip bottom TUI status chrome, trailing empty input boxes, AND (when `hasAsk` is true)
 * the bottom interactive choice/permission prompt block so the conversation panel shows ONLY
 * the actual dialogue above the prompt without duplicating the options box.
 */
function stripBottomPromptAndChrome(lines, hasAsk = false) {
  const out = [...lines];

  const trimTailChrome = () => {
    while (out.length) {
      const t = out[out.length - 1].trim();
      if (!t || isChromeNoise(t) || BOX_BOT_RE.test(t) || RULE_RE.test(t)) {
        out.pop();
        continue;
      }
      break;
    }
  };

  trimTailChrome();

  // When an interactive choice/permission prompt is active at the bottom of the screen,
  // cut off the bottom prompt block (from its top divider / `Command` / asking line down).
  if (hasAsk && out.length) {
    let lastOpt = -1;
    for (let i = out.length - 1; i >= Math.max(0, out.length - 16); i--) {
      if (OPTION_LINE_RE.test(out[i])) {
        lastOpt = i;
        break;
      }
    }
    if (lastOpt >= 0) {
      let firstOpt = lastOpt;
      for (let i = lastOpt - 1; i >= Math.max(0, lastOpt - 20); i--) {
        const t = out[i].trim();
        if (OPTION_LINE_RE.test(out[i]) || (!t && firstOpt - i <= 2)) {
          if (OPTION_LINE_RE.test(out[i])) firstOpt = i;
        } else if (firstOpt - i > 4) {
          break;
        }
      }
      // Walk upward past the prompt's Reason/Command/Question lines up to its divider rule.
      let cutAt = firstOpt;
      for (let j = firstOpt - 1; j >= Math.max(0, firstOpt - 18); j--) {
        const t = out[j].trim();
        if (RULE_RE.test(t) || BOX_TOP_RE.test(t)) {
          cutAt = j;
          // Also strip a 1-line title directly above the divider (e.g. "Command")
          if (j > 0 && /^(?:Command|Permission|Question|Confirm|Tool|Action)$/i.test(out[j - 1].trim())) {
            cutAt = j - 1;
          }
          break;
        }
        if (PROMPT_ASK_RE.test(t) || /^\s{2,}\S/.test(out[j])) {
          cutAt = j;
          continue;
        }
        if (!t) continue;
        break;
      }
      out.splice(cutAt);
      trimTailChrome();
    }
  }

  // Remove a trailing agent input box (`────\n> [draft or empty]\n────`) if present near the bottom.
  const scanLimit = Math.max(0, out.length - 18);
  const rules = [];
  for (let i = scanLimit; i < out.length; i++) {
    if (RULE_RE.test(out[i]) || BOX_TOP_RE.test(out[i]) || BOX_BOT_RE.test(out[i])) rules.push(i);
  }
  if (rules.length >= 1) {
    const topIdx = rules[rules.length - 1];
    const below = out.slice(topIdx + 1).map((l) => l.trim()).filter(Boolean);
    const looksLikePrompt = !below.length || /^[>❯›»](?:\s|$)/.test(below[0]);
    if (looksLikePrompt && out.length - topIdx <= 12) {
      out.splice(topIdx);
    }
  }

  trimTailChrome();
  return out;
}

/** Join two soft-wrapped terminal lines cleanly (no extra space across CJK boundaries). */
function joinWrappedLines(prev, next) {
  if (!prev) return next;
  if (!next) return prev;
  const lastChar = prev[prev.length - 1];
  const firstChar = next[0];
  if (CJK_RE.test(lastChar) && CJK_RE.test(firstChar)) return `${prev}${next}`;
  if (/[（(\[「『【`]$/.test(prev) || /^[，。、；：！？）)\]」』】.,;:!?]/.test(next)) return `${prev}${next}`;
  return `${prev} ${next}`;
}

function isHardWrapContinuation(prevLine, nextLine, prevWasList) {
  const pt = prevLine.trim();
  const nt = nextLine.trim();
  if (!pt || !nt) return false;
  if (MD_STRUCT_RE.test(nt) || RULE_RE.test(nt) || TOOL_ACTIVITY_RE.test(nt) || VISUAL_HEADING_RE.test(nt)) return false;
  if (/^#{1,6}\s/.test(pt) || /^>\s?/.test(pt) || /^\|.*\|$/.test(pt)) return false;
  if (SENTENCE_END_RE.test(pt) && pt.length < 48) return false;
  const pIndent = prevLine.length - prevLine.trimStart().length;
  const nIndent = nextLine.length - nextLine.trimStart().length;
  if (prevWasList) {
    return nIndent >= pIndent + 1 && nIndent <= pIndent + 10;
  }
  return Math.abs(nIndent - pIndent) <= 2;
}

/**
 * Convert raw terminal screen output into clean, well-structured Markdown for GPUI TextView.markdown.
 */
export function cleanScreenToMarkdown(screenText, { lang = "en", hasAsk = false } = {}) {
  const zh = lang === "zh-CN";
  const rawLines = String(screenText ?? "").split(/\r?\n/).map(cleanLine);
  const body = stripBottomPromptAndChrome(rawLines, hasAsk);
  if (!body.length) return { markdown: "", toolSummary: [], rawClean: "" };

  const rawClean = body.join("\n").trim();
  const outBlocks = [];
  const toolSummary = [];
  let inFence = false;
  let fenceBuf = [];
  let curLine = null;
  let curIndent = 0;
  let curIsList = false;

  const flushCur = () => {
    if (curLine != null) {
      outBlocks.push(curLine);
      curLine = null;
      curIsList = false;
    }
  };

  for (let i = 0; i < body.length; i++) {
    const raw = body[i];
    const trimmed = raw.trim();

    if (/^(?:```|~~~)/.test(trimmed)) {
      flushCur();
      if (!inFence) {
        inFence = true;
        fenceBuf = [trimmed];
      } else {
        fenceBuf.push(trimmed);
        outBlocks.push(fenceBuf.join("\n"));
        fenceBuf = [];
        inFence = false;
      }
      continue;
    }
    if (inFence) {
      fenceBuf.push(raw);
      continue;
    }

    if (!trimmed) {
      flushCur();
      if (outBlocks.length && outBlocks[outBlocks.length - 1] !== "") outBlocks.push("");
      continue;
    }

    if (isChromeNoise(trimmed)) continue;

    if (RULE_RE.test(trimmed) || BOX_TOP_RE.test(trimmed) || BOX_BOT_RE.test(trimmed)) {
      flushCur();
      if (outBlocks.length && outBlocks[outBlocks.length - 1] !== "---") outBlocks.push("---");
      continue;
    }

    // Separate verbose CLI tool-activity / thought summary lines so they never clutter the prose.
    if (TOOL_ACTIVITY_RE.test(trimmed)) {
      flushCur();
      const cleanedTool = trimmed
        .replace(/^[•●○◦▪▸▶⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏⢿⣻⣽⣾⣷⣯⣟⡿*…]\s*/, "")
        .replace(/\s*\(ctrl\+o to expand\)\s*$/i, "")
        .trim();
      if (cleanedTool) {
        const shortTool = cleanedTool.length > 96 ? `${cleanedTool.slice(0, 95)}…` : cleanedTool;
        toolSummary.push(shortTool);
        // Collapse Thought lines out of the main prose; keep concise executed-command markers subtle.
        if (!/^Thought\s+for\b/i.test(cleanedTool)) {
          outBlocks.push(`> *⚙ ${shortTool}*`);
        }
      }
      continue;
    }

    // Recognize user prompt echoes (`> ...` or `❯ ...`) when preceded by blank/divider/start.
    const prevBlock = outBlocks.length ? outBlocks[outBlocks.length - 1] : null;
    const atTurnStart = curLine == null && (prevBlock === null || prevBlock === "" || prevBlock === "---");
    const userTurnMatch = atTurnStart ? trimmed.match(/^[>❯›]\s+(.+)$/) : null;
    if (userTurnMatch && !/^>\s*(?:\*\*|\*)/.test(trimmed)) {
      flushCur();
      const whoTag = zh ? "你" : "You";
      outBlocks.push(`> **${whoTag}:** ${userTurnMatch[1].trim()}`);
      continue;
    }

    // Promote standalone visual section headings (`✅ ...`, `⚠️ ...`, `四、...`) to crisp Markdown headings.
    if (curLine == null && VISUAL_HEADING_RE.test(trimmed) && !/^#{1,6}\s/.test(trimmed)) {
      outBlocks.push(`### ${trimmed}`);
      continue;
    }

    // Normalize CLI bullet glyphs (`• foo` -> `- foo`) so TextView.markdown renders true lists.
    const bulletNorm = raw.replace(/^(\s*)[•◦▪]\s+/, "$1- ");
    const normTrim = bulletNorm.trim();
    const isListStart = /^(?:[-*+]\s|\d+[.)]\s)/.test(normTrim);
    const isHeading = /^#{1,6}\s/.test(normTrim);
    const isTable = /^\|.*\|$/.test(normTrim);
    const isQuote = /^>\s?/.test(normTrim);

    if (curLine != null && !isHeading && !isListStart && !isTable && !isQuote
      && isHardWrapContinuation(`${" ".repeat(curIndent)}${curLine}`, bulletNorm, curIsList)) {
      curLine = joinWrappedLines(curLine, normTrim);
      continue;
    }

    flushCur();
    if (isHeading || isTable || isQuote) {
      outBlocks.push(normTrim);
    } else if (isListStart) {
      curIndent = bulletNorm.length - bulletNorm.trimStart().length;
      const nestedPrefix = curIndent >= 6 ? "  " : "";
      curLine = `${nestedPrefix}${normTrim}`;
      curIsList = true;
    } else {
      curIndent = bulletNorm.length - bulletNorm.trimStart().length;
      curLine = normTrim;
      curIsList = false;
    }
  }
  if (inFence && fenceBuf.length) {
    fenceBuf.push("```");
    outBlocks.push(fenceBuf.join("\n"));
  }
  flushCur();

  // Merge consecutive list items with single newline and paragraphs with double newline for clean Markdown density.
  const compacted = [];
  for (const b of outBlocks) {
    if (b === "" && (!compacted.length || compacted[compacted.length - 1] === "")) continue;
    compacted.push(b);
  }
  while (compacted.length && (compacted[compacted.length - 1] === "" || compacted[compacted.length - 1] === "---")) {
    compacted.pop();
  }
  while (compacted.length && (compacted[0] === "" || compacted[0] === "---")) {
    compacted.shift();
  }

  const linesOut = [];
  for (let i = 0; i < compacted.length; i++) {
    const cur = compacted[i];
    if (cur === "") {
      if (linesOut.length && linesOut[linesOut.length - 1] !== "") linesOut.push("");
      continue;
    }
    const prev = linesOut.length ? linesOut[linesOut.length - 1] : null;
    const curIsTool = cur.startsWith("> *⚙");
    const prevIsTool = prev != null && prev.startsWith("> *⚙");
    const curIsItem = /^(?:\s*[-*+]\s|\s*\d+[.)]\s)/.test(cur);
    const prevIsItem = prev != null && /^(?:\s*[-*+]\s|\s*\d+[.)]\s)/.test(prev);
    if (curIsTool && prevIsTool) {
      linesOut.push(">");
    } else if (prev != null && prev !== "" && !(curIsItem && prevIsItem)) {
      linesOut.push("");
    }
    linesOut.push(cur);
  }

  const markdown = linesOut.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { markdown, toolSummary, rawClean };
}

/**
 * Produce the best readable conversation Markdown matching the ACTUAL terminal window content:
 * - Primary source is the terminal's live screen above the active prompt (so you always see the
 *   true rich conversation from that window, never replaced by a tiny 1-line tool-call preamble).
 * - Uses unwrapped `transcriptMsg` only when the screen above the prompt is empty/very short OR
 *   when `!ask` and `transcriptMsg` is substantially richer (e.g. narrow pane clipped a long final reply).
 */
export function formatConversation({ screenText = "", transcriptMsg = "", ask = null, lang = "en" } = {}) {
  const screenParsed = cleanScreenToMarkdown(screenText, { lang, hasAsk: Boolean(ask) });
  const tx = String(transcriptMsg ?? "").replace(/\r\n/g, "\n").trim();
  const scrLen = screenParsed.markdown.length;

  // Prefer transcript only when screen has no/minimal prose OR (no active prompt & transcript is much richer).
  const useTranscript = Boolean(tx) && (
    scrLen < 60
    || (!ask && tx.length >= Math.max(240, Math.round(scrLen * 1.15)))
  );

  if (useTranscript) {
    const trimmedTx = tx.length > 14000 ? `…\n\n${tx.slice(-14000)}` : tx;
    return {
      markdown: trimmedTx,
      source: "transcript",
      toolSummary: screenParsed.toolSummary,
      rawClean: screenParsed.rawClean || screenText.trim(),
    };
  }
  if (screenParsed.markdown) {
    return {
      markdown: screenParsed.markdown,
      source: "screen",
      toolSummary: screenParsed.toolSummary,
      rawClean: screenParsed.rawClean,
    };
  }
  return { markdown: "", source: "empty", toolSummary: [], rawClean: "" };
}

/**
 * Single unified bottom interaction mode mirroring the target terminal's REAL state 1:1:
 * - "choice": terminal is on a choice/permission menu (never shows an unrelated chat input box beneath it!).
 * - "free_choice": terminal is on a choice menu AND the user entered a free-text option (or terminal is already typing).
 * - "reply": terminal has no choice menu (open AI conversation waiting for a user reply).
 */
export function resolveInteractionMode({ ask = null, freeReplyActive = false } = {}) {
  if (!ask) return "reply";
  if (freeReplyActive || ask.why === "typing") return "free_choice";
  return "choice";
}

/**
 * Determine whether a HELP! dialog entry is strictly a live Hook block (non-AI reply)
 * so Hook popups stay at compact 620x470 and never show AI reply/session-copy controls.
 * Expired or historical hooks (`until <= now`) must NEVER hijack an AI HELP dialog.
 */
export function isHookOnlyHelp({ hookOnlyProp = false, hook = null, ask = null, now = Date.now() } = {}) {
  if (hookOnlyProp) return true;
  if (!hook || ask) return false;
  if (hook.until != null && Number(hook.until) <= now) return false;
  return hook.status === "blocked" || hook.status === "error";
}

/**
 * Normalize agent tool identifier for the `Copy Session ID` output line (`<tool> session id: ...`).
 */
export function normalizeToolName(raw) {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return "agent";
  if (s.includes("antigravity") || s === "agy") return "antigravity";
  if (s.includes("claude")) return "claude";
  if (s.includes("codex")) return "codex";
  if (s.includes("opencode")) return "opencode";
  if (s === "pi" || s.includes("pi-coding") || s.includes("pi_coding")) return "pi";
  if (s.includes("gemini")) return "gemini";
  if (s.includes("kimi")) return "kimi";
  if (s.includes("copilot")) return "copilot";
  return s.replace(/\s+/g, "-");
}

/**
 * Format the 4-line `Copy Session ID` clipboard block:
 *   项目包名: <packageName>
 *   <tool> session id: <sessionId>
 *   git worktree: <worktree>
 *   git branch: <branch>
 */
export function formatSessionCopyText(meta = {}, lang = "zh-CN") {
  const zh = lang === "zh-CN";
  const tool = normalizeToolName(meta.tool || meta.app || meta.program);
  const pkg = String(meta.packageName || "").trim() || "(unknown)";
  const sid = String(meta.sessionId || "").trim() || "(unknown)";
  const worktree = String(meta.worktree || meta.cwd || "").trim() || "(unknown)";
  const branch = String(meta.branch || "").trim() || "N/A";
  const pkgLabel = zh ? "项目包名" : "Project package";
  return [
    `${pkgLabel}: ${pkg}`,
    `${tool} session id: ${sid}`,
    `git worktree: ${worktree}`,
    `git branch: ${branch}`,
  ].join("\n");
}

/**
 * Compose final terminal-ready reply text from GPUI TextareaState.content() (`{ text, tokens }`),
 * replacing each inline image token in-place with its resolved path (from `hc put` or local path)
 * while preserving all user newlines (`\n`) verbatim.
 */
export function composeReplyPayload(content, attachmentsById = {}, remotePathById = {}) {
  const rawText = String(content?.text ?? "");
  const tokens = Array.isArray(content?.tokens) ? [...content.tokens] : [];
  tokens.sort((a, b) => (a?.range?.start ?? 0) - (b?.range?.start ?? 0));

  const parts = [];
  const usedIds = [];
  const imagePaths = [];
  let cursor = 0;

  for (const span of tokens) {
    const start = Math.max(cursor, Math.min(rawText.length, Number(span?.range?.start ?? 0)));
    const end = Math.max(start, Math.min(rawText.length, Number(span?.range?.end ?? start)));
    const id = span?.token?.id;
    const before = rawText.slice(cursor, start);
    if (before) parts.push(before);

    const resolved = id ? (remotePathById[id] || attachmentsById[id]?.path || null) : null;
    if (resolved) {
      usedIds.push(id);
      imagePaths.push(resolved);
      const prevChunk = parts.length ? parts[parts.length - 1] : "";
      const needLeadSpace = prevChunk.length > 0 && !/[\s\n]$/.test(prevChunk);
      const nextChar = rawText[end] ?? "";
      const needTrailSpace = nextChar.length > 0 && !/^[\s\n]$/.test(nextChar);
      parts.push(`${needLeadSpace ? " " : ""}${resolved}${needTrailSpace ? " " : ""}`);
    } else if (span?.token?.text) {
      parts.push(span.token.text);
    }
    cursor = end;
  }
  if (cursor < rawText.length) parts.push(rawText.slice(cursor));

  const text = parts.join("").replace(/[ \t]+\n/g, "\n").trim();
  return {
    text,
    usedIds,
    imagePaths,
    hasContent: text.length > 0 || imagePaths.length > 0,
  };
}

/**
 * Classify screen state after pressing the key to enter a choice prompt's free-text option:
 * - "ready": inline typing box opened (`nowAsk.why === "typing"` or prompt disappeared) -> send text!
 * - "still_menu": still on the same choice menu -> arrow+Enter fallback.
 * - "changed": switched to a completely different non-typing prompt -> abort safely.
 */
export function classifyFreeEntryState(nowAsk, origAsk, sameAskFn) {
  if (!nowAsk || nowAsk.why === "typing") return "ready";
  if (sameAskFn(nowAsk, origAsk) && nowAsk.selected != null) return "still_menu";
  return "changed";
}

/**
 * Interpret `hc send --force --json --` output honestly:
 * `hc send` exits 0 even when `{"started":false}` (e.g. TUI swallowed trailing `\r` or was blocked).
 * Never report false success when a status-reporting terminal reports `started: false` without advancing.
 */
export function classifyHcSendResult(sendRes, preTurn = null, postInfo = null) {
  if (!sendRes || sendRes.code !== 0) {
    const err = String(sendRes?.stderr || sendRes?.stdout || "hc send failed").trim();
    return { ok: false, retryEnter: false, error: err || "hc send failed" };
  }
  let parsed = null;
  try {
    const raw = String(sendRes.stdout || "").trim();
    if (raw) parsed = JSON.parse(raw);
  } catch {}
  if (!parsed || parsed.started === true || parsed.started == null) {
    return { ok: true, retryEnter: false, status: parsed?.status ?? null };
  }
  // `parsed.started === false`: check whether postInfo shows the turn actually started or moved to working.
  const preT = Number.isFinite(Number(preTurn)) ? Number(preTurn) : null;
  const postT = Number.isFinite(Number(postInfo?.turn)) ? Number(postInfo.turn) : null;
  const postState = postInfo?.status?.state ?? null;
  if ((preT != null && postT != null && postT > preT) || postState === "working") {
    return { ok: true, retryEnter: false, status: postState ?? parsed.status ?? null };
  }
  return { ok: false, retryEnter: true, status: postState ?? parsed.status ?? null };
}
