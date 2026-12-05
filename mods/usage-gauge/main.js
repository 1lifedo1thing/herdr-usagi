// Plan usage of every Claude and Codex account, as small gauges in the top bar. A Claude account
// shows its weekly limit; a Codex account its plan's windows (fullest percent, a thin bar each).
// Hovering tells every window and when it resets, a click reads again. usage.py reads, every 5 minutes.
// Props (optional): { "font": "Galmuri9", "size": 10 } sets the chips' font and size; a wide pixel font
// otherwise runs the name into the percent ("claude2" + "29%"), as in frieren-pixel.
// The Claude account and the Codex account to start new work on (fresh numbers only; leftover that resets soon first,
// never one about to hit a limit: roomiest.js) get a ★ and an accent edge, and are shared as "usage.roomiest"
// ({ claude, codex }: { name, used, left, why, tag, order } | null) for the + menu (pixel-new-menu).
// A bar's thin tick marks how much of its window's time has gone; a bar whose use runs ahead of that tick (it would
// run out before the reset) turns amber, unless it is at 90% or more (red wins).

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, theme, appHome, home, readTextFile, shared, setShared, nextCommand, openOverlay, notify, run, layout, props, checking, window } from "herdr";
import { roomiest, isRoomiest, pace, spanName, localizeWindowLabel, localizeUsageMessage } from "./roomiest.js";

const platform = () => window()?.platform ?? (/^[A-Za-z]:[\\/]/.test(home()) ? "windows" : home().startsWith("/Users/") ? "macos" : "linux");
const PY = () => (platform() === "windows" ? "python" : "python3");
const STORE = () => platform() === "windows" ? `${home()}/AppData/Local/herdr-sessions`
  : platform() === "macos" ? `${home()}/Library/Caches/herdr-sessions`
    : `${home()}/.local/share/herdr-sessions`;

const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;
const isUsagiZh = () => shared("layout") === "usagi-pixel" && shared("usagi.prefs")?.lang === "zh-CN";
const winLabelOf = (l, zh) => localizeWindowLabel(l, zh);
function localizeWhy(text, zh) {
  const s = String(text ?? "");
  if (!zh || !s) return s;
  let m = s.match(/^(.+?):\s*(\d+)%\s+left resets in\s+(\d+)([mhd])\s*—\s*spend it first$/);
  if (m) {
    const unit = m[4] === "m" ? "分钟" : m[4] === "h" ? "小时" : "天";
    return `${m[1]}：剩余 ${m[2]}% 将在 ${m[3]}${unit}后重置 — 建议优先使用`;
  }
  m = s.match(/^(.+?):\s*most left \((\d+)%\)$/);
  if (m) return `${m[1]}：当前余量最多（剩余 ${m[2]}%）`;
  m = s.match(/^(.+?):\s*every account is near a limit; most left here \((\d+)%\)$/);
  if (m) return `${m[1]}：各账号均接近上限，此账号余量最多（剩余 ${m[2]}%）`;
  return s;
}
const NORMAL_FONT = () => (platform() === "windows" ? "Segoe UI" : platform() === "macos" ? ".SystemUIFont" : "sans-serif");
const useNormalFont = () => shared("layout") === "usagi-pixel" && Boolean(shared("usagi.prefs")?.normalFont);

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Each account's weekly use and real login (shared "usage.accounts") plus ★ roomiest ranking
// (shared "usage.roomiest"), published from init/refresh/timer so headless (px: 0) blocks never rely on render().
function share(data) {
  const accounts = data?.accounts ?? [];
  const brief = {};
  for (const a of accounts) {
    const weekly = (a.windows ?? []).find((w) => w.label === "weekly") ?? (a.windows ?? []).at(-1);
    brief[a.name] = { used: weekly?.used ?? null, window: weekly?.label ?? null, login: a.login || a.email || null, warning: a.warning ?? null };
  }
  if (JSON.stringify(shared("usage.accounts")) !== JSON.stringify(brief)) setShared("usage.accounts", brief);
  const best = roomiest(accounts, Date.now());
  if (JSON.stringify(shared("usage.roomiest") ?? null) !== JSON.stringify(best)) setShared("usage.roomiest", best);
}

const CACHE = () => `${STORE()}/usage.json`;

function until(ms, now, zh = false) {
  const m = Math.max(0, Math.round((ms - now) / 60000));
  if (m < 60) return zh ? `${m} 分钟后` : `in ${m}m`;
  if (m < 24 * 60) return zh ? `${Math.floor(m / 60)} 小时 ${m % 60} 分后` : `in ${Math.floor(m / 60)}h ${m % 60}m`;
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// "Tue 14:00" within the next 6 days, else "11/30 14:00".
function clock(ms, now, zh = false) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  const days = zh ? ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const day = ms - now < 6 * 86400000 ? days[d.getDay()] : `${d.getMonth() + 1}/${d.getDate()}`;
  return `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 43011.06 → "43.0k"; the exact number is in the tooltip.
function compact(n) {
  if (n == null) return "";
  return n >= 10000 ? `${(n / 1000).toFixed(1)}k` : n >= 1000 ? `${(n / 1000).toFixed(2)}k` : String(Math.round(n));
}

function ago(ms, now, zh = false) {
  const m = Math.floor((now - ms) / 60000);
  if (zh) return m < 1 ? "刚刚" : m < 60 ? `${m} 分钟前` : `${Math.floor(m / 60)} 小时前`;
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`;
}

// How often usage.py reads the providers. A start (a reload of this file, a `herdr-app check`, another layout) reads
// only when the last reading is this old, so saving the mod doesn't ask the providers again (Claude answers 429 then).
const EVERY = 5 * 60000;

export default class UsageGauge extends View {
  init(_props, cx) {
    this.data = null;
    this.busy = false;
    cx.spawn(async (cx) => {
      // The last reading first, so the bar isn't empty while the new one comes in. The file may start with a BOM.
      try {
        const text = await readTextFile(CACHE());
        if (text && !this.data) {
          this.data = JSON.parse(text.replace(/^﻿/, ""));
          share(this.data);
        }
      } catch {}
      cx.notify();
      if (!checking() && this.due()) this.refresh(cx);
    });
    if (checking()) return;
    cx.timer.every(60000, (cx) => {
      if (this.due()) this.refresh(cx);
      else if (this.data) share(this.data);
    });
    // "usage-gauge.refresh": read now (after a reset pass is spent).
    cx.spawn(async (cx) => {
      for (;;) {
        if (String(await nextCommand()).endsWith("refresh")) this.refresh(cx);
      }
    });
  }

  // A right click on a Codex chip offers its reset pass, behind a confirm.
  askReset(a, windows) {
    const zh = isUsagiZh();
    const count = a.resets?.count ?? 0;
    if (!count) return notify({ title: zh ? "没有可用的重置券" : "No reset passes left", body: a.name, level: "info" });
    const w = windows[0];
    const used = w?.used ?? 0;
    const wl = winLabelOf(w?.label, zh);
    openOverlay({
      mod: "session-menu", kind: "dialog", width: 440, height: 250, props: {
        confirm: {
          heading: zh ? `要对 ${a.name} 使用重置券吗？` : `Use a reset pass on ${a.name}?`,
          body: zh
            ? `将消耗你剩余 ${count} 张中最快过期的一张重置券，把 ${wl} 用量 (${used}%) 清零。`
            : `Spends the soonest-expiring of your ${count} reset passes to set ${w?.label ?? ""} usage (${used}%) back to 0%.`,
          hint: zh
            ? `重置券一旦使用无法撤销。${used < 70 ? `当前仅用 ${used}%，建议留着之后再用。` : ""}`
            : `A spent pass can't be undone.${used < 70 ? ` At ${used}% it may be worth saving.` : ""}`,
          actions: [
            { label: zh ? "取消" : "Cancel", action: null },
            { label: zh ? "使用重置券" : "Use reset pass", primary: true, action: { resetPass: { account: a.name } } },
          ],
        },
      },
    });
  }

  // The last reading (and the last try, if it failed) is about EVERY old, or there is none.
  due() {
    const last = Math.max(typeof this.data?.at === "number" ? this.data.at : 0, this.tried ?? 0);
    return Date.now() - last >= EVERY - 30000;
  }

  refresh(cx) {
    if (this.busy) return;
    this.busy = true;
    this.tried = Date.now();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await exec(PY(), ["-X", "utf8", `${appHome()}/mods/usage-gauge/usage.py`]);
        if (r.code === 0) {
          this.data = JSON.parse(r.stdout);
          share(this.data);
        }
      } catch {}
      this.busy = false;
      cx.notify();
    });
  }

  render(cx) {
    if (props()?.headless) {
      return div();
    }
    const t = theme();
    const zh = isUsagiZh();
    const normalFont = useNormalFont();
    const now = Date.now();
    const level = (used) => (used >= 90 ? t.blocked : used >= 70 ? t.working : t.done);
    // A window's bar: the fill, amber when ahead of pace (red at 90% still wins), and a tick where the window's time
    // stands. `at` is when the numbers were read.
    const bar = (w, at) => {
      const p = pace(w, now, at);
      const color = w.used == null ? t.dim : w.used < 90 && p?.ahead ? t.ansi3 : level(w.used);
      return div().relative().w_full().h(3).rounded(2).bg(t.raised)
        .child(div().h_full().rounded(2).min_w(2).w(`${Math.min(100, Math.max(0, w.used ?? 0))}%`).bg(color))
        .when(Boolean(p), (el) => el.child(div().absolute().top(-2).left(`${Math.round(p.elapsed * 1000) / 10}%`).w(1).h(7).bg(t.foreground)));
    };
    const winName = (l) => localizeWindowLabel(l, zh);
    // A window's tooltip line: its use, how much of its time has gone, and when it runs out if it is ahead of pace.
    const line = (w, at) => {
      const wl = winName(w.label);
      if (w.used == null) return zh ? `${wl}：未知（自上次读取后已重置，原 ${w.was}%）` : `${w.label}: unknown (reset since the last reading, ${w.was}%)`;
      const resets = w.resets ? (zh ? ` · ${until(w.resets, now, true)}重置` : ` · resets ${until(w.resets, now)}`) : "";
      const p = pace(w, now, at);
      if (!p) return zh ? `${wl}：${w.used}%${resets}` : `${wl}: ${w.used}%${resets}`;
      const gone = zh ? `周期已过 ${Math.round(p.elapsed * 100)}%` : `${Math.round(p.elapsed * 100)}% of the ${spanName(p.minutes)} gone`;
      if (w.used >= 100) return zh ? `${wl}：已达上限，${gone}${resets}` : `${w.label}: limit reached, ${gone}${resets}`;
      const ahead = p.ahead
        ? (zh ? ` — 消耗偏快；按当前速率约在 ${clock(p.runsOut, now, true)} 用完` : ` — ahead of pace; at this rate it runs out around ${clock(p.runsOut, now)}`)
        : "";
      return zh ? `${wl}：已用 ${w.used}%，${gone}${ahead}${resets}` : `${w.label}: ${w.used}% used, ${gone}${ahead}${resets}`;
    };
    const accounts = this.data?.accounts ?? [];
    const best = roomiest(accounts, now);
    if (JSON.stringify(shared("usage.roomiest") ?? null) !== JSON.stringify(best)) setShared("usage.roomiest", best);

    const chip = (a) => {
      const most = isRoomiest(best, a);
      const star = most ? `★ ${localizeWhy(best[a.agent].why, zh)}` : null;
      const at = typeof a.checked === "number" ? a.checked : now;
      const expired = (w) => a.stale && w.resets != null && w.resets <= now;
      const all = (a.windows ?? []).map((w) => (expired(w) ? { ...w, used: null, was: w.used } : w));
      const weekly = all.filter((w) => w.label === "weekly");
      const windows = a.agent === "claude" && weekly.length ? weekly : all;
      const known = windows.filter((w) => w.used != null);
      const top = known.reduce((m, w) => Math.max(m, w.used), 0);
      const tip = [
        star,
        `${a.name}${a.login || a.email ? ` · ${a.login || a.email}` : ""}${a.plan ? ` (${a.plan})` : ""}`,
        a.warning ? `⚠ ${localizeUsageMessage(a.warning, zh)}` : null,
        a.credits ? `${zh ? "额度点" : "Credits"}: ${a.credits.unlimited ? (zh ? "无限" : "unlimited") : a.credits.balance != null ? Math.round(a.credits.balance).toLocaleString() : (zh ? "无" : "none")}` : null,
        a.resets?.count ? `${zh ? "重置券" : "Reset passes"}: ${a.resets.count}${a.resets.expires ? (zh ? `（首张 ${until(a.resets.expires, now, true)}过期）` : ` (first expires ${until(a.resets.expires, now)})`) : ""}` : null,
        ...[...windows, ...all.filter((w) => !windows.includes(w))].map((w) => line(w, at)),
        a.error ? `${zh ? "读取失败" : "Couldn't read"}: ${localizeUsageMessage(a.error, zh)}` : null,
        a.checked ? `${zh ? "更新时间" : "Checked"}: ${ago(a.checked, now, zh)}${a.stale ? (zh ? "（旧缓存）" : " (old value)") : ""}` : null,
        zh ? "点击：刷新" : "Click: refresh",
        a.resets?.count ? (zh ? "右键：使用重置券（需确认）" : "Right-click: use a reset pass (asks first)") : null,
      ].filter(Boolean).join("\n");
      const money = a.credits ? `${a.credits.unlimited ? "∞" : compact(a.credits.balance)}${a.resets?.count ? ` ↺${a.resets.count}` : ""}` : null;
      const width = (money ? 104 : 78) + (most ? 12 : 0);
      const loginTxt = zh ? "登录" : "login";
      const waitTxt = zh ? "限流" : "wait";
      return v_flex()
        .id(`ug-${a.agent}-${a.name}`)
        .w(width)
        .h(32)
        .px(6)
        .gap(3)
        .justify_center()
        .rounded(6)
        .when(most, (el) => el.border(1).border_color(alpha(t.accent, "a0")).bg(alpha(t.accent, "14")))
        .cursor_pointer()
        .hover((el) => el.bg(t.hover))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => this.refresh(cx))
        .when(a.agent === "codex", (el) => el.on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          this.askReset(a, windows);
        }))
        .tooltip(tip)
        .child(h_flex()
          .justify_between()
          .gap(4)
          .when(Boolean(props()?.font) && !normalFont && !zh, (el) => el.font_family(props().font))
          .when(zh, (el) => el.font_family(NORMAL_FONT()))
          .text_size(normalFont || zh ? 11 : (props()?.size ?? 10.5))
          .child(h_flex().min_w(0).gap(2).items_center()
            .when(most, (el) => el.child(div().id(`ug-most-${a.agent}-${a.name}`).flex_none().text_color(t.accent).tooltip(star ?? "").child("★")))
            .child(div().min_w(0).truncate().text_color(a.warning ? t.working : a.stale ? t.dim : t.muted).child(a.warning ? `${a.name}!` : a.name)))
          .child(a.login_needed
            ? div().font_medium().text_color(t.working).child(loginTxt)
            : div().font_medium().text_color(known.length ? (a.stale ? t.dim : level(top)) : t.dim).child(known.length ? `${top}%` : a.retry_at ? waitTxt : "—")))
        .when(!money, (el) => el.children(windows.slice(0, 2).map((w) => bar(w, at))))
        .when(Boolean(money), (el) => el.child(h_flex().gap(5).items_center()
          .child(div().flex_1().min_w(0).children(windows.slice(0, 1).map((w) => bar(w, at))))
          .child(div().flex_none().when(Boolean(props()?.font) && !normalFont, (el) => el.font_family(props().font)).text_size(normalFont ? 10.5 : (props()?.size ?? 9.5)).text_color(a.stale ? t.dim : t.muted).child(money))));
    };

    const group = (agent) => {
      const mine = accounts.filter((a) => a.agent === agent);
      if (!mine.length) return null;
      return h_flex().gap(2).items_center().children(mine.map(chip));
    };
    const results = find(layout(), "results");
    const open = results && results.hidden !== true;
    const resultsLabel = zh ? "成果" : "Results";
    const resultsButton = results && div()
      .id("ug-results")
      .ml(4)
      .h(26)
      .px(9)
      .gap(5)
      .rounded(7)
      .flex()
      .items_center()
      .when(zh, (el) => el.font_family(NORMAL_FONT()))
      .text_size(11.5)
      .cursor_pointer()
      .bg(open ? t.selected : t.raised)
      .text_color(open ? t.foreground : t.muted)
      .hover((el) => el.text_color(t.foreground))
      .tooltip(open
        ? (zh ? "关闭成果面板 (Ctrl+Shift+R)" : "Close the results panel (Ctrl+Shift+R)")
        : (zh ? "打开成果面板 (Ctrl+Shift+R)" : "Open the results panel (Ctrl+Shift+R)"))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => run("layout.toggle", { id: "results" }))
      .child(svg("mods/workspace-chrome/files.svg").size(13))
      .child(resultsLabel);
    return h_flex()
      .size_full()
      .px(10)
      .gap(12)
      .items_center()
      .bg(t.chrome)
      .when(!accounts.length, (el) => el.child(div().text_size(11).text_color(t.dim).child(this.busy ? (zh ? "读取用量中…" : "Reading usage…") : (zh ? "暂无用量数据" : "No usage data"))))
      .child(h_flex().id("ug-chips").flex_initial().min_w(0).h_full().gap(12).items_center().overflow_x_scrollbar()
        .children([group("claude"), group("codex")].filter(Boolean)))
      .when(Boolean(resultsButton), (el) => el.child(resultsButton.flex_none()));
  }
}
