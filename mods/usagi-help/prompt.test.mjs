import assert from "node:assert/strict";
import { tailLines, formatHelpLog } from "./prompt.js";

let ok = 0;
function test(name, fn) {
  fn();
  console.log(`ok   ${name}`);
  ok++;
}

test("tailLines preserves up to 60 lines without truncating long lines", () => {
  const longLine = "X".repeat(220);
  const text = Array.from({ length: 70 }, (_, i) => (i === 69 ? longLine : `line-${i}`)).join("\n");
  const tail = tailLines(text, 60);
  assert.equal(tail.length, 60);
  assert.equal(tail[0], "line-10");
  assert.equal(tail.at(-1), longLine);
});

test("formatHelpLog outputs pure English by default, merges hook + screen, preserves literal chars, and supports zh-CN", () => {
  const resEn = formatHelpLog({
    address: "t2n",
    who: { ch: { name: "Pajama Usagi" }, space: "music-video", tab: "1", program: "Antigravity" },
    read: { tail: ["Stop hook blocked: <check> & verify", "  detail line 2"], ask: null, error: null },
    hook: { hook: "discipline-stop", event: "Stop", status: "blocked", at: 1700000000000, ms: 32, stdout: '{"decision":"block"}' },
    lang: "en",
  });
  assert.match(resEn.plain, /Hook: discipline-stop \(Stop\)/);
  assert.match(resEn.plain, /--- stdout ---/);
  assert.match(resEn.plain, /--- terminal screen ---/);
  assert.match(resEn.plain, /Stop hook blocked: <check> & verify\n  detail line 2/);
  assert.doesNotMatch(resEn.plain, /[\u4e00-\u9fff]/, "English help log must not contain stray CJK");
  const parsed = JSON.parse(resEn.rawJson);
  assert.equal(parsed.terminal, "t2n");
  assert.equal(parsed.hook.hook, "discipline-stop");

  const resZh = formatHelpLog({
    address: "t2n",
    who: { ch: { name: "Pajama Usagi" }, space: "music-video", tab: "1", program: "Antigravity" },
    read: { tail: ["line A"], ask: null, error: null },
    hook: null,
    lang: "zh-CN",
  });
  assert.match(resZh.plain, /窗口: Pajama Usagi/);
  assert.match(resZh.plain, /--- 终端屏幕日志 ---/);
});

console.log(`all passed (${ok})`);
