// Reading an agent's question from its screen (`hc read <terminal>` text). Pure functions only.
//
// Claude Code, a permission prompt (a solid rule on top, maybe a box):
//   ─────────────────────────────
//    Bash command                                  heading
//      git push origin main                        body: the command or file it is about
//    Do you want to proceed?                       question
//    ❯ 1. Yes                                      options, ❯ on the one the terminal has selected
//      2. Yes, and don't ask again for git push commands in C:\repo
//      3. No, and tell Claude what to do differently (esc)
//    Esc to cancel · Tab to amend                  hints (ignored)
// Claude Code's question tool: a tab line (☐ Topic), the question, options with a description under each,
//   "Type something." (free text) and, after a rule, "Chat about this". Multi-select options start with [ ] / [✔].
// Codex: "Would you like to run the following command?", "Reason: …", "$ cmd", then "› 1. Yes, proceed (y)",
//   "2. Yes, and don't ask again for this command (a)", "3. No, and tell Codex what to do differently (esc)".
// Anything else: the last block of numbered options near the bottom and the lines above it.

const RULE = /^\s*[─━═]{8,}\s*$/; // the top of a Claude prompt
const DASH = /^\s*[╌┄┈╍┅┉]{8,}\s*$/; // a dashed rule inside one (around an edit's diff)
const BOX_TOP = /^\s*[╭┌╔]/;
const OPTION = /^(\s*)([❯›▶▸➤→>●]\s*)?(\d{1,2})[.)]\s+(\S.*?)\s*$/;
// A line that asks: where a prompt without a rule starts (Codex)
const ASKS = /^(?:Would you like to|Do you want to|Allow\b|Approve\b)|needs your (?:approval|permission)/i;
// Options that need the person to type: answered in the terminal itself
const FREE = /tell \S+ what to do|type something|type here|chat about this|^other\b|something else|give feedback|let me (?:type|explain)/i;
const CHECK = /^(?:\[([ xX✓✔✗*]?)\]|([☐☑☒◻◼□■]))\s*/;
const HINT = /\s*\(([^()]{1,12})\)\s*$/;
// Live volatile parts of a prompt (countdowns, spinners, token/speed counters) that don't make it another question
const LIVE = /\b\d+\s*s\b|\b\d+m\s*\d+s\b|\bseconds?\b|remaining|\d+(?:\.\d+)?\s*t\/s\b|(?:上下文|context)\s*\d+%|^[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏◐◓◑◒⣿⣷⣯⣟⡿⢿⣻⣽]\s/i;
// Multi-step wizard tab bar (Claude Code AskUserQuestion / Antigravity ask_question):
// e.g. "←  ☐ Theme  ☑ Layout  ☐ Review  ✓ Submit  →" or "Question 2 of 4" / "Step 2/4" / "第 2/4 题"
const WIZARD_TAB_RE = /[☐☑☒✓✔]\s*\S+/g;
const WIZARD_COUNTER_RE = /(?:Question|Step|第)\s*(\d+)\s*(?:of|\/)\s*(\d+)\s*(?:题|步)?/i;
const WIZARD_NAV_HINT_RE = /(?:←\s*\/\s*→|left\s*\/\s*right|prev(?:ious)?\s*\/\s*next|shift\+tab|tab\s+to\s+(?:switch|next)|上一步|下一步)/i;
const SUBMIT_ROW_RE = /^\s*([❯›▶▸➤→>]\s*)?(?:✓\s*)?(Submit(?:\s+answers?)?|确认提交|提交答案?)\s*$/i;

const BAD = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g;
// A screen line without colors, control characters and a box's side borders
function plain(line) {
  return String(line).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(BAD, "")
    .replace(/^(\s*)[│┃║]\s?/, "$1").replace(/\s?[│┃║]\s*$/, "").replace(/\s+$/, "");
}
const len = (s) => [...s].length;
const indent = (s) => s.length - s.trimStart().length;

// The last ~n lines with text, for when no question can be read.
export function tailLines(text, n = 12) {
  const lines = String(text ?? "").split(/\r?\n/).map(plain);
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  return lines.slice(-n);
}

// { heading, question, body[], options[{ n, label, details[], hint, key, free, checked }], selected, multi,
//   answerable, marker } or null when the bottom of the screen shows no numbered options.
export function readPrompt(text) {
  const lines = String(text ?? "").split(/\r?\n/).map(plain);
  let end = lines.length;
  while (end > 0 && !lines[end - 1].trim()) end--;
  if (!end) return null;

  // the lowest option line: only hints and a description may follow it
  let last = -1;
  for (let i = end - 1; i >= Math.max(0, end - 14); i--) {
    if (OPTION.test(lines[i])) { last = i; break; }
  }
  if (last < 0) return null;
  // up through n-1 … 1, each at most 6 lines above the one below it (descriptions, a rule between them)
  const rows = [{ i: last, m: lines[last].match(OPTION) }];
  let n = Number(rows[0].m[3]);
  for (let i = last - 1; n > 1 && i >= 0 && rows[0].i - i <= 6; i--) {
    const m = lines[i].match(OPTION);
    if (m && Number(m[3]) === n - 1 && indent(lines[i]) <= indent(lines[rows[0].i]) + 2) {
      rows.unshift({ i, m });
      n--;
    }
  }
  if (n !== 1 || rows.length < 2) return null;

  // Compute wrap width strictly from the prompt region so scrollback above never alters option labels.
  const width = Math.max(...lines.slice(Math.max(0, rows[0].i - 30), end).map(len));

  const options = rows.map(({ i, m }, k) => {
    const col = lines[i].indexOf(m[4]);
    let label = m[4];
    // lines under it: the rest of a wrapped label (its first word didn't fit on the line above) or its description
    const lastOne = k + 1 >= rows.length;
    const stop = lastOne ? Math.min(end, i + 4) : rows[k + 1].i;
    const details = [];
    let prev = lines[i];
    for (let j = i + 1; j < stop; j++) {
      const l = lines[j];
      if (!l.trim() || RULE.test(l) || DASH.test(l)) { if (lastOne) break; prev = l; continue; }
      if (lastOne && indent(l) < col - 1) break; // hints under the last option
      if (SUBMIT_ROW_RE.test(l)) continue; // the multi-select submit row
      const word = len(l.trim().split(/\s+/)[0]);
      if (!details.length && len(prev) + 1 + word >= width - 3) label = `${label} ${l.trim()}`;
      else details.push(l.trim());
      prev = l;
    }
    // Codex forms put a description in a column beside the label: "1. Allow      Run the tool and continue"
    const cols = label.split(/\s{2,}/);
    if (cols.length > 1) {
      label = cols[0];
      details.unshift(cols.slice(1).join(" "));
    }
    const hint = label.match(HINT)?.[1]?.trim() ?? null;
    if (hint) label = label.replace(HINT, "");
    const box = label.match(CHECK);
    const checked = box ? Boolean((box[1] ?? "").trim() || box[2] === "☑" || box[2] === "☒" || box[2] === "◼" || box[2] === "■") : null;
    if (box) label = label.slice(box[0].length);
    return {
      n: Number(m[3]),
      label,
      details: details.slice(0, 2),
      hint,
      // a one-letter shortcut the prompt shows, as Codex does: "Yes, proceed (y)"
      shortcut: hint && /^[a-z]$/i.test(hint) ? hint.toLowerCase() : null,
      free: FREE.test(label),
      checked,
      marked: Boolean(m[2]),
      line: i,
    };
  });
  const marked = options.filter((o) => o.marked);
  const multi = options.some((o) => o.checked !== null);
  // a prompt shows its own selection (❯ / ›); a numbered list in the agent's prose has none
  if (marked.length !== 1 && !multi) return null;

  // Detect multi-step wizard tabs / counters above the options and navigation/submit rows below.
  let wizard = null;
  const headerSlice = lines.slice(Math.max(0, rows[0].i - 22), rows[0].i);
  const footerSlice = lines.slice(last + 1, Math.min(end, last + 6));
  const hasSubmitRow = lines.slice(rows[0].i, Math.min(end, last + 5)).some((l) => SUBMIT_ROW_RE.test(l));
  const submitSelected = lines.slice(rows[0].i, Math.min(end, last + 5)).some((l) => {
    const sm = l.match(SUBMIT_ROW_RE);
    return Boolean(sm && sm[1]);
  });
  let stepLineIdx = -1;
  for (let idx = 0; idx < headerSlice.length; idx++) {
    const raw = headerSlice[idx];
    const tabs = [...raw.matchAll(WIZARD_TAB_RE)];
    if (tabs.length >= 2) {
      stepLineIdx = Math.max(0, rows[0].i - 22) + idx;
      const steps = tabs.map((tm) => {
        const token = tm[0].trim();
        const mark = token[0];
        const title = token.slice(1).trim();
        return {
          title,
          done: mark === "☑" || mark === "✓" || mark === "✔",
          isSubmit: /^submit/i.test(title) || /提交/.test(title),
        };
      });
      const firstUnchecked = steps.findIndex((s) => !s.done && !s.isSubmit);
      const curIdx = firstUnchecked >= 0 ? firstUnchecked : Math.max(0, steps.length - 1);
      wizard = {
        steps,
        currentIndex: curIdx,
        total: steps.length,
        canPrev: curIdx > 0 || /←/.test(raw),
        canNext: curIdx < steps.length - 1 || /→/.test(raw),
        hasSubmit: hasSubmitRow || steps.some((s) => s.isSubmit),
        submitSelected,
        prevKey: "left",
        nextKey: "right",
      };
      break;
    }
    const cm = raw.match(WIZARD_COUNTER_RE);
    if (cm) {
      const cur = Math.max(1, Number(cm[1]));
      const total = Math.max(cur, Number(cm[2]));
      if (total >= 2) {
        stepLineIdx = Math.max(0, rows[0].i - 22) + idx;
        wizard = {
          steps: Array.from({ length: total }, (_, k) => ({ title: `${k + 1}`, done: k < cur - 1, isSubmit: false })),
          currentIndex: cur - 1,
          total,
          canPrev: cur > 1,
          canNext: cur < total,
          hasSubmit: hasSubmitRow || cur === total,
          submitSelected,
          prevKey: "left",
          nextKey: "right",
        };
        break;
      }
    }
  }
  const hasFooterNav = footerSlice.some((l) => WIZARD_NAV_HINT_RE.test(l));
  if (!wizard && (hasFooterNav || (multi && hasSubmitRow))) {
    wizard = {
      steps: [],
      currentIndex: 0,
      total: 0,
      canPrev: hasFooterNav,
      canNext: hasFooterNav,
      hasSubmit: hasSubmitRow || multi,
      submitSelected,
      prevKey: "left",
      nextKey: "right",
    };
  }

  // the prompt's own lines above its options: up to a solid rule or a box's top, at most 30 lines (an edit's diff)
  const top = rows[0].i;
  let start = Math.max(0, top - 16);
  let ruled = false;
  for (let j = top - 1; j >= Math.max(0, top - 30); j--) {
    if (RULE.test(lines[j]) || BOX_TOP.test(lines[j])) { start = j + 1; ruled = true; break; }
  }
  if (stepLineIdx >= start && stepLineIdx < top) {
    start = stepLineIdx + 1;
  }
  let block = lines.slice(start, top);
  if (!ruled) {
    // no rule (Codex): from its asking line, else the paragraph right above the options
    const q = block.findIndex((l) => ASKS.test(l.trim()));
    if (q >= 0) block = block.slice(q);
    else {
      let k = block.length - 1;
      while (k >= 0 && !block[k].trim()) k--;
      let s = k;
      while (s > 0 && block[s - 1].trim() && k - s < 3) s--;
      block = block.slice(Math.max(0, s), k + 1);
    }
  }
  const said = block.filter((l) => l.trim() && !DASH.test(l)).map((l) => l.trim());
  // Guard against false positives when the user's own multi-line numbered draft sits inside
  // an agent's ruled input box (`────\n> 1. ...\n  2. ...\n────`) with no question/header above it.
  if (ruled && !said.length && !wizard && !multi) return null;
  let heading = null;
  let question = null;
  let body = [];
  let questionFirst = false; // Codex asks first, then shows the reason and the command
  if (said.length === 1) question = said[0];
  else if (said.length > 1) {
    if (ASKS.test(said[0]) && !ASKS.test(said.at(-1))) { question = said[0]; body = said.slice(1); questionFirst = true; }
    else { heading = said[0]; question = said.at(-1); body = said.slice(1, -1); }
  }
  return {
    heading,
    question,
    body,
    questionFirst,
    options: options.map(({ marked: _m, line: _l, ...o }) => o),
    selected: marked.length === 1 ? options.indexOf(marked[0]) : null,
    multi,
    wizard,
    toggleable: multi,
    // why keys can't single-key-answer it: several can be picked, or the terminal sits on a text box (a digit would be typed)
    why: multi ? "multi" : marked[0]?.free ? "typing" : null,
    answerable: !multi && Boolean(marked[0] && !marked[0].free),
    marker: marked[0] ? lines[marked[0].line].trim()[0] : null,
  };
}

// What makes two readings the same question (not which option the terminal has selected, not a countdown).
export function askKey(ask) {
  if (!ask) return null;
  const quiet = (l) => !LIVE.test(l);
  const heading = ask.heading && quiet(ask.heading) ? ask.heading : null;
  return JSON.stringify([heading, ask.question, ask.body.filter(quiet), ask.options.map((o) => [o.n, o.label, o.hint, o.checked]), ask.wizard?.currentIndex ?? null]);
}
export const sameAsk = (a, b) => Boolean(a && b) && askKey(a) === askKey(b);

// The key that picks an option: Codex's own letter when the prompt shows one, else its number (Claude Code picks on
// a digit at once). Null when it can't be picked with one key (10 and up).
export function keyFor(o, codex) {
  if (!o) return null;
  if (codex && o.shortcut) return o.shortcut;
  return o.n >= 1 && o.n <= 9 ? String(o.n) : null;
}

// Fast initial keystroke(s) to confirm a single-select choice prompt:
// - When the terminal's cursor is ALREADY on `index` (e.g. `> 1. Yes, run command`),
//   sending `enter` confirms in one keystroke across Antigravity, Claude Code, Codex, and Pi.
// - Otherwise prefer the option's direct key (`2`, Codex letter shortcut) or arrow movement.
export function initialChoiceKeys(ask, index, codex = false) {
  const o = ask?.options?.[index];
  if (!o || ask?.multi || o.free) return [];
  if (ask.selected === index) return ["enter"];
  const k = keyFor(o, codex);
  if (k) return [k];
  if (ask.selected != null) {
    const d = index - ask.selected;
    if (d !== 0) return Array(Math.abs(d)).fill(d > 0 ? "down" : "up");
  }
  return [];
}

// Whether footer [Send] should submit a multi-select / Submit-step wizard directly
// instead of choosing the currently highlighted single-select option `this.sel`.
export function shouldWizardSubmit(ask) {
  if (!ask) return false;
  if (ask.multi) return true;
  const wiz = ask.wizard;
  if (!wiz) return false;
  return Boolean(wiz.submitSelected || wiz.steps?.[wiz.currentIndex]?.isSubmit);
}

// Resolve whether an agent is still blocked (`true` / `false`), or `null` when unknown
// (e.g. unreported agents with `status: null` so screen prompt state governs dismissal).
export function resolveStillBlocked(agentEntry, activityStatus = null) {
  const st = agentEntry?.status ?? activityStatus ?? null;
  return st == null ? null : st === "blocked";
}

/**
 * Reconcile the open `usagi-help` dialog's target on live status updates or ticks:
 * - Never interrupts while the user is actively typing (`userTyping`).
 * - Keeps an intentionally opened empty dialog (`current === null`) open until Esc.
 * - Keeps a blocked target pinned until the user actually confirms/resolves it (`stillBlocked === false`),
 *   then immediately switches to the next queued blocked agent or auto-closes the dialog.
 */
export function reconcileHelpDialogTarget({
  current = null,
  pinned = null,
  pinnedBlocked = false,
  queue = [],
  userTyping = false,
  stillBlocked = false,
} = {}) {
  if (userTyping) {
    return { action: "keep", nextTarget: current, nextPinned: pinned };
  }
  const nextPinned = pinned && pinnedBlocked && !stillBlocked ? null : pinned;
  const baseQ = Array.isArray(queue) ? queue : [];
  const effectiveQ = nextPinned ? [nextPinned, ...baseQ.filter((x) => x !== nextPinned)] : baseQ;

  if (current && !effectiveQ.includes(current)) {
    const next = effectiveQ[0] ?? null;
    if (!next) return { action: "dismiss", nextTarget: null, nextPinned: null };
    return { action: "switch", nextTarget: next, nextPinned };
  }
  if (!current && effectiveQ.length > 0) {
    return { action: "switch", nextTarget: effectiveQ[0], nextPinned };
  }
  return { action: "keep", nextTarget: current, nextPinned };
}

// Pure fallback decision for `choose()`'s fast poll loop:
// Fast polls (< 340ms) only observe dismissal (`!next`); fallback keystrokes wait until
// `elapsedMs >= minFallbackMs` so slower TUIs (120-300ms) never receive stray extra keys.
export function nextChoiceFallback({
  elapsedMs = 0,
  minFallbackMs = 340,
  next = null,
  targetIndex = 0,
  key = null,
  sentEnterFirst = false,
  nudged = false,
  triedKeyFallback = false,
  entered = false,
} = {}) {
  if (elapsedMs < minFallbackMs) return null;
  if (!next?.answerable || next.selected == null) return null;
  if (next.selected !== targetIndex && !nudged) {
    const d = targetIndex - next.selected;
    return { kind: "nudge", keys: Array(Math.abs(d)).fill(d > 0 ? "down" : "up"), needsDoubleCheck: false };
  }
  if (next.selected === targetIndex && sentEnterFirst && !triedKeyFallback && key) {
    return { kind: "key", keys: [key], needsDoubleCheck: true };
  }
  if (next.selected === targetIndex && !entered) {
    return { kind: "enter", keys: ["enter"], needsDoubleCheck: true };
  }
  return null;
}

// A long line cut to fit
export function cut(s, max) {
  const t = [...String(s ?? "")];
  return t.length > max ? t.slice(0, max - 1).join("") + "…" : t.join("");
}

const pad2 = (n) => String(n).padStart(2, "0");
function fmtTime(ms) {
  const num = Number(ms);
  if (!Number.isFinite(num) || num <= 0) return "—";
  const d = new Date(num);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

const HOOK_STATUS_ZH = { blocked: "被拦截", error: "报错", running: "触发中", allow: "已放行" };
function hookDetailDisp(detail, zh) {
  if (!zh || !detail) return detail;
  if (detail === "Hook blocked termination") return "Hook 拦截了操作";
  if (detail === "Running hook…") return "Hook 执行中…";
  return detail;
}

// Formats full copyable plain text (for normal-font selectable Editor) and JSON
// for a SQUAD HELP! dialog entry, merging any matching hook event with the full screen tail.
export function formatHelpLog({ address, who, read, hook, lang = "en" }) {
  const zh = lang === "zh-CN";
  const where = [who?.space, who?.tab].filter(Boolean).join(" › ");
  const chDisp = zh ? (who?.ch?.zh || who?.ch?.name) : who?.ch?.name;
  const winLabel = chDisp
    ? `${chDisp}${where ? ` · ${where}` : ""}`
    : (zh ? "未知窗口" : "Unknown window");
  const lines = [];

  if (hook) {
    const rawSt = String(hook.status || "blocked").toLowerCase();
    const stDisp = zh ? (HOOK_STATUS_ZH[rawSt] ?? rawSt.toUpperCase()) : rawSt.toUpperCase();
    const exitPart = hook.exitCode != null ? (zh ? ` · 退出码 ${hook.exitCode}` : ` · exit ${hook.exitCode}`) : "";
    lines.push(`Hook: ${hook.hook || "hook"} (${hook.event || "Hook"})`);
    lines.push(`${zh ? "状态" : "Status"}: ${stDisp}${hook.ms != null ? ` · ${hook.ms}ms` : ""}${exitPart}`);
    if (hook.at ?? hook.ts) lines.push(`${zh ? "时间" : "Time"}: ${fmtTime(hook.at ?? hook.ts)}`);
    lines.push(`${zh ? "窗口" : "Window"}: ${winLabel}${address ? ` (${address})` : ""}`);
    if (hook.cwd) lines.push(`${zh ? "目录" : "CWD"}: ${hook.cwd}`);
    if (hook.cmd) lines.push(`${zh ? "命令" : "Command"}: ${hook.cmd}`);
    if (hook.detail) lines.push(`${zh ? "说明" : "Detail"}: ${hookDetailDisp(hook.detail, zh)}`);
  } else {
    lines.push(`${zh ? "窗口" : "Window"}: ${winLabel}${address ? ` (${address})` : ""}`);
    if (who?.program) lines.push(`${zh ? "程序" : "Program"}: ${who.program}`);
  }

  const blocks = [];
  if (hook?.stdout) blocks.push(`--- stdout ---\n${hook.stdout}`);
  if (hook?.stderr) blocks.push(`--- stderr ---\n${hook.stderr}`);
  if (read?.ask) {
    const a = read.ask;
    const askLines = [
      a.heading,
      a.question,
      ...(a.body ?? []),
      ...(a.options ?? []).map((o) => `${o.n}. ${o.label}${o.details?.length ? ` (${o.details.join(" ")})` : ""}`),
    ].filter(Boolean);
    if (askLines.length) blocks.push(`--- ${zh ? "当前询问" : "prompt"} ---\n${askLines.join("\n")}`);
  }
  const tailText = (read?.tail ?? []).join("\n").trim();
  if (tailText && tailText !== hook?.stdout && tailText !== hook?.stderr) {
    blocks.push(`--- ${zh ? "终端屏幕日志" : "terminal screen"} ---\n${tailText}`);
  } else if (hook?.log && hook.log !== hook.stdout && hook.log !== hook.stderr) {
    blocks.push(`--- ${zh ? "终端日志" : "screen log"} ---\n${hook.log}`);
  }
  if (!blocks.length && read?.error) {
    blocks.push(`--- ${zh ? "错误" : "error"} ---\n${read.error}`);
  }

  const plain = blocks.length ? `${lines.join("\n")}\n\n${blocks.join("\n\n")}` : lines.join("\n");
  const rawJson = JSON.stringify({
    terminal: address ?? null,
    window: { name: who?.ch?.name ?? null, space: who?.space ?? null, tab: who?.tab ?? null, program: who?.program ?? null },
    hook: hook ?? null,
    ask: read?.ask ?? null,
    screen: tailText || null,
    error: read?.error ?? null,
  }, null, 2);

  return { plain, rawJson };
}
