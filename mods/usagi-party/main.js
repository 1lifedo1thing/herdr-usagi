// Usagi Party: each of agents() as an 18-character Nagano-accurate HD Usagi/Chiikawa squad member.
// Synced with CHO-kr/frieren:main (MEM gauge, INN /compact, Asks you ?, real outcome chips HIT/CLEAR/WOUNDED/RAGE,
// HELP! dialog, Journey Log quill) + dual-platform macOS (layered fonts + python3) and Windows (COLRv0 + python).
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, panes, spaces, terminals, appHome, home, readTextFile, exec, hc, run, setAgentOrder, theme, shared, setShared, layout, checking, openOverlay, window } from "herdr";
import { FONT_VERSION, ROSTER, character, protagonistOf, groupOf, facePath, familyOf, frames, battleLine, classify, screenStatus, detectScreenHook, isAgentPane, entriesFor, agentKey, canCommitParty, settle, launched, modelName, cleanText, gauges, ART, alpha, backdrop, ACTING, layerFile, layered } from "./lib.js";
import { agentIconFor, displayNameFor } from "./agent-icons.js";

const HOME = appHome();
const platform = () => window()?.platform ?? (/^[A-Za-z]:[\\/]/.test(home()) ? "windows" : home().startsWith("/Users/") ? "macos" : "linux");
const PY = () => (platform() === "windows" ? "python" : "python3");
const JOBS_FILE = `${HOME}/mods/usagi-party/jobs.json`;
const WHO = `${HOME}/mods/pane-account/who.py`;
const DATA = () => platform() === "windows" ? `${home()}/AppData/Local/herdr-sessions`
  : platform() === "macos" ? `${home()}/Library/Caches/herdr-sessions`
    : `${home()}/.local/share/herdr-sessions`;
const ICON = (n) => `mods/usagi-chrome/icons/${n}.svg`;
const STATUS = { working: "Acting", blocked: "Needs help", done: "Done", idle: "Resting", asks: "Asks you" };
const ORDER = { blocked: 0, hook: 1, asks: 2, working: 2, done: 3 };
const ASK = "#ffd35a";
const MEM = "#c49bff";
const kTok = (n) => (n >= 1000000 ? `${(n / 1000000).toFixed(n % 1000000 ? 1 : 0)}M` : `${Math.round(n / 1000)}k`);
const deedsOf = (address) => shared("usagi.deeds")?.terminals?.[address] ?? null;
const asks = (a, d) => Boolean(d?.question) && (a.status === "done" || a.status === "idle");

const isZh = () => shared("usagi.prefs")?.lang === "zh-CN";
const FX_FAMILY = `UsagiDot${FONT_VERSION} Fx`;
const HOOK_FX = {
  blocked: {
    anim: "hurt", color: "#ff6b7f", glow: "#ff3b5c42", bg: "#1e0a16e6",
    chip: (zh) => (zh ? "! 被拦截" : "! BLOCKED"),
    banner: (zh) => (zh ? ["! HOOK HIT!", "⚡ 被拦截!"] : ["! HOOK HIT!", "! BLOCKED!"]),
    pop: ["HAA?!", "!!"],
    status: (zh) => (zh ? "被拦截!" : "Blocked!"),
    shake: "x",
    fxLayer: { cps: [57675, 57676, 57677], w: 44, x: -8, y: 0, ms: 150 },
    wordLayer: { cps: [57588, 57589, 57590, 57591], w: 19, x: 18, y: -2, ms: 160 },
    line: (h, zh) => (zh
      ? `Haa?! ${h.hook} 拦截了!${h.detail ? ` · ${h.detail}` : ""}`
      : `Haa?! ${h.hook} blocked!${h.detail ? ` · ${h.detail}` : ""}`),
  },
  error: {
    anim: "hurt", color: "#ff6b7f", glow: "#ff3b5c42", bg: "#1e0a16e6",
    chip: (zh) => (zh ? "! 报错" : "! ERROR"),
    banner: (zh) => (zh ? ["! HOOK ERR!", "⚡ 执行失败!"] : ["! HOOK ERR!", "! FAILED!"]),
    pop: ["ERR!", "!!"],
    status: (zh) => (zh ? "Hook报错" : "Hook err"),
    shake: "x",
    fxLayer: { cps: [57653, 57654], w: 16, x: 20, y: 8, ms: 130 },
    wordLayer: { cps: [57568, 57569, 57570, 57571], w: 21, x: 14, y: -2, ms: 160 },
    line: (h, zh) => (zh
      ? `${h.hook} 报错!${h.detail ? ` · ${h.detail}` : ""}`
      : `${h.hook} failed!${h.detail ? ` · ${h.detail}` : ""}`),
  },
  running: {
    anim: "alert", color: "#ffd35a", glow: "#ffd35a38", bg: "#1c152ae6",
    chip: (zh) => (zh ? "⚡ 触发中" : "⚡ FIRING"),
    banner: (zh) => (zh ? ["✦ HOOK 触发!", "✧ 校验中…"] : ["✦ HOOK FIRE!", "✧ CHECKING…"]),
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
    banner: (zh) => (zh ? ["✦ 护盾放行!", "★ HOOK PASS"] : ["✦ SHIELD OK!", "★ HOOK PASS"]),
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
  if (platform() === "macos") return null;
  return div().id(key).absolute().left(spec.x).top(spec.y).w(w).h(SPR_H).overflow_hidden()
    .font_family(FX_FAMILY).text_size(SPR_H).line_height(1).whitespace_nowrap()
    .frames(list, spec.ms);
}

function hookOf(address, now) {
  if (!address || shared("usagi.prefs")?.hookEffects === false) return null;
  const h = shared("usagi.hooks")?.active?.[address];
  return h && Number(h.until) > now ? h : null;
}

function hookTip(h) {
  const zh = isZh();
  return [
    `Hook: ${h.hook} (${h.event})`,
    `${zh ? "结果" : "Result"}: ${String(h.status ?? "allow").toUpperCase()}${h.ms != null ? ` · ${h.ms}ms` : ""}`,
    h.detail ? h.detail : null,
  ].filter(Boolean).join("\n");
}

function memGauge(c) {
  if (!c) return { pct: null, text: "—", tip: "MEM (context): not read yet" };
  const left = Math.max(0, 100 - c.pct);
  return { pct: left, text: `${left}%`, tip: `MEM (context): ${kTok(c.used)} of ${kTok(c.full)} used · ${left}% left\nAt ${kTok(c.full)} the conversation is summarized and its details are forgotten.` };
}

function outcomeChip(d, t, now) {
  if (!d) return null;
  if (d.streak >= 3 && d.hit) return [`RAGE ×${d.streak}`, t.blocked, `${d.streak} failures in a row. Latest: ${d.hit.detail}`];
  const tests = d.tests;
  if (tests && now - tests.at < 10 * 60000) {
    const n = tests.passed != null || tests.failed ? ` (${tests.passed ?? 0} passed${tests.failed ? `, ${tests.failed} failed` : ""})` : "";
    if (!tests.ok) return ["WOUNDED", t.blocked, `The check failed${n}\n${tests.detail}`];
    if (!d.hit || d.hit.at < tests.at) return ["CLEAR", t.done, `ALL CLEAR: the check passed${n}\n${tests.detail}`];
  }
  if (d.hit && now - d.hit.at < 3 * 60000) return [d.wounds > 1 ? `HIT ×${d.wounds}` : "HIT", t.blocked, `${d.hit.what === "edit" ? "An edit failed" : "A command failed"}: ${d.hit.detail}`];
  return null;
}

function unreported() {
  const known = new Set(agents().map((a) => a.address));
  const where = new Map(spaces().flatMap((s) => (s.tabs ?? []).map((t) => [t.id, { t, s }])));
  return panes().filter((q) => q.terminal && isAgentPane(q) && !known.has(q.terminal)).map((q) => {
    const at = where.get(q.tab);
    return { address: q.terminal, pane: q.pane, space: at?.s.id ?? null, space_name: at?.s.name ?? "", tab: q.tab, tab_index: at?.t.index ?? 0,
      tab_name: at?.t.name ?? "", status: null, app: q.app, program: q.program, title: q.title, seq: 0, pinned: false, focused: q.focused, unreported: true };
  });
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

const PARTY_STACKS = new Map();
export function sprite(ch, anim, solo, key, layers = null) {
  const f = frames(anim, solo);
  const w = (solo ? ART.solo : ART.stage) * ART.scale;
  const fam = familyOf(ch);
  const map = layers?.[fam];
  if (map) {
    const sk = `${fam}|${anim}|${solo ? 1 : 0}`;
    let stack = PARTY_STACKS.get(sk);
    if (!stack) {
      if (PARTY_STACKS.size > 64) PARTY_STACKS.clear();
      PARTY_STACKS.set(sk, (stack = layered(map, f.list)));
    }
    return div().id(key).relative().flex_none().h(SPR_H).w(w).overflow_hidden()
      .children(stack.map((l, i) => {
        const d = div().id(`${key}-${i}`).absolute().left(0).top(0).w(w).h(SPR_H)
          .font_family(fam).text_size(SPR_H).line_height(1).whitespace_nowrap()
          .text_color(l.color);
        return l.list.length > 1 ? d.frames(l.list, f.ms) : d.child(l.list[0] ?? "");
      }));
  }
  if (platform() === "macos") return div().id(key).flex_none().h(SPR_H).w(w).overflow_hidden();
  return div().id(key).flex_none().h(SPR_H).w(w).overflow_hidden()
    .font_family(fam).text_size(SPR_H).line_height(1).whitespace_nowrap()
    .frames(f.list, f.ms);
}

export default class UsagiParty extends View {
  init(_props, cx) {
    this.jobs = {};
    this.jobsLoaded = false;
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
    this.layers = {};
    this.loadingLayers = new Set();
    cx.spawn(async (cx) => {
      this.jobs = parse(await readTextFile(JOBS_FILE).catch(() => null)) ?? {};
      this.jobsLoaded = true;
      cx.notify();
    });
    this.load(cx);
    cx.timer.every(60000, (cx) => this.load(cx));
    cx.timer.every(5000, (cx) => this.ask(cx));
    cx.timer.every(30000, (cx) => { if (shared("usagi.deeds")) cx.notify(); });
    this.resting = new Set();
    if (checking()) return;
    cx.timer.after(600, (cx) => { this.prefsWaitDone = true; cx.notify(); });
    cx.timer.every(1500, (cx) => this.watch(cx));
  }

  ensureFamily(fam, cx) {
    if (platform() !== "macos") return;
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

  watch(cx) {
    if (this.reading) return;
    const busy = agents().filter((a) => a.status === "working");
    const quiet = unreported();
    const known = Object.keys(this.activity);
    if (!busy.length && !quiet.length && !known.length) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      const next = {};
      const screenHooks = {};
      this.seenScreenHooks ??= new Map();
      const liveAddrs = new Set([...busy, ...quiet].map((a) => a.address));
      for (const addr of this.seenScreenHooks.keys()) {
        if (!liveAddrs.has(addr)) this.seenScreenHooks.delete(addr);
      }
      const now = Date.now();
      await Promise.all(busy.map(async (a) => {
        try {
          const r = await hc(["read", a.address, "--lines", "80"]);
          if (r.code === 0) {
            next[a.address] = classify(r.stdout);
            this.recordScreenHook(a.address, r.stdout, now, screenHooks);
          }
        } catch {}
        next[a.address] ??= this.activity[a.address] ?? { kind: "think", detail: null };
      }));
      await Promise.all(quiet.map(async (a) => {
        try {
          const r = await hc(["read", a.address, "--lines", "80"]);
          if (r.code !== 0) return;
          const status = screenStatus(r.stdout);
          next[a.address] = { ...(status === "working" ? classify(r.stdout) : { kind: "think", detail: null }), status };
          this.recordScreenHook(a.address, r.stdout, now, screenHooks);
        } catch {}
      }));
      this.reading = false;
      if (JSON.stringify(next) !== JSON.stringify(this.activity)) {
        this.activity = next;
        setShared("usagi.activity", next);
      }
      const hkJson = JSON.stringify(screenHooks);
      if (hkJson !== this.lastScreenHooks) {
        this.lastScreenHooks = hkJson;
        setShared("usagi.hooks.screen", screenHooks);
      }
    });
  }

  load(cx) {
    cx.spawn(async (cx) => {
      const [u, c, x] = await Promise.all([
        readTextFile(`${DATA()}/usage.json`).catch(() => null),
        readTextFile(`${DATA()}/claude-list.json`).catch(() => null),
        readTextFile(`${DATA()}/codex-list.json`).catch(() => null),
      ]);
      this.usage = parse(u) ?? this.usage;
      this.claude = parse(c)?.sessions ?? this.claude;
      this.codex = parse(x)?.threads ?? this.codex;
      cx.notify();
    });
  }

  ask(cx) {
    const all = terminals();
    if (Object.keys(this.who).length > 32) {
      const liveTerms = new Set(all.map((k) => k.address));
      for (const k of Object.keys(this.who)) if (!liveTerms.has(k.split("|")[0])) delete this.who[k];
    }
    for (const a of agents()) {
      if (!isAgent(a) || a.address.includes("/")) continue;
      if (launched(all.find((k) => k.address === a.address)?.argv)) continue;
      const key = `${a.address}|${a.app ?? a.program?.key}`;
      const known = this.who[key];
      if ((known && Date.now() - known.at < 120000) || this.asking.has(key)) continue;
      this.asking.add(key);
      cx.spawn(async (cx) => {
        let found = { at: Date.now(), error: "lookup failed" };
        try {
          const r = await exec(PY(), ["-X", "utf8", WHO, a.address]);
          const out = parse(r.stdout || "{}") ?? {};
          found = out.account ? { at: Date.now(), account: out.account, model: out.model ?? null } : { at: Date.now(), error: out.error || "lookup failed" };
        } catch (e) {
          found.error = String(e?.message ?? e);
        }
        this.asking.delete(key);
        const changed = JSON.stringify({ ...found, at: 0 }) !== JSON.stringify({ ...(this.who[key] ?? {}), at: 0 });
        this.who[key] = found;
        if (changed) cx.notify();
      });
    }
  }

  facts(a) {
    const start = launched(terminals().find((k) => k.address === a.address)?.argv);
    const found = this.who[`${a.address}|${a.app ?? a.program?.key}`];
    const account = start?.account ?? found?.account ?? null;
    const codex = /codex/i.test(`${a.app ?? ""} ${account ?? ""}`);
    let session = null;
    if (start?.resume) {
      session = codex
        ? this.codex.find((s) => s.id === start.resume)
        : this.claude.find((s) => s.cli === start.resume || s.path === start.resume || s.id === start.resume);
    }
    const accountInfo = (shared(codex ? "sessions.codex" : "sessions.claude")?.accounts ?? []).find((x) => x.name === account);
    const model = start?.model ?? found?.model ?? session?.model ?? (!codex ? accountInfo?.model : null) ?? null;
    const usage = (this.usage?.accounts ?? []).find((x) => x.name === account) ?? null;
    return { account, codex, model: modelName(model), title: cleanText(session?.title, 60), usage, pending: isAgent(a) && !a.address.includes("/") && !account && !found };
  }

  panelWidth() {
    return this.width ?? ((find(layout(), "sidebar")?.size?.px ?? 292) - 4);
  }

  agentLogo(icon, size, t) {
    if (!icon) return div();
    return icon.tint ? svg(icon.path).size(size).flex_none().text_color(t.muted) : image(icon.path).size(size).flex_none();
  }

  barCellW(textW, hasExtra) {
    const trackW = textW - (hasExtra ? 92 : 60);
    return trackW >= 120 ? 8 : trackW >= 72 ? 6 : trackW >= 52 ? 4 : 0;
  }

  bar(id, label, g, color, t, extra = null, cellW = 6) {
    const lit = g.pct == null ? 0 : Math.round(g.pct / 10);
    const low = g.pct != null && g.pct <= 20;
    const fillColor = low ? t.blocked : color;
    const meter = cellW > 0
      ? h_flex().flex_none().gap(1).children(Array.from({ length: 10 }, (_, i) =>
          div().w(cellW).h(6).bg(i < lit ? fillColor : `${t.raised}`).when(i < lit, (el) => el.border_t(1).border_color("#ffffff40"))))
      : div().flex_1().min_w(14).h(6).bg(`${t.raised}`).overflow_hidden()
          .child(div().h_full().w(`${Math.min(100, Math.max(0, g.pct ?? 0))}%`).bg(fillColor));
    return h_flex().id(id).w_full().min_w(0).h(12).gap(4).items_center().overflow_hidden().tooltip(g.tip)
      .child(div().w(22).flex_none().font_family("Galmuri9").text_size(10).text_color(color).child(label))
      .child(meter)
      .child(div().flex_none().min_w(22).font_family("Galmuri9").text_size(10).text_color(g.stale ? t.dim : t.foreground).child(g.text))
      .when(cellW > 0 && Boolean(extra), (el) => el.child(div().flex_1().min_w(0)))
      .when(Boolean(extra), (el) => el.child(extra));
  }

  inn(a, d, t) {
    const c = d?.context;
    if (!c || c.pct < 50 || (a.status !== "idle" && a.status !== "done") || !d.kind) return null;
    const busy = this.resting.has(a.address);
    return div().id(`inn-${a.address}`).flex_none().px(3).h(11).flex().items_center().border(1)
      .border_color(busy ? alpha(t.border, "60") : MEM).font_family("Galmuri9").text_size(9).text_color(busy ? t.dim : MEM)
      .cursor_pointer().hover((s) => s.bg(alpha(MEM, "24")))
      .tooltip(busy ? "Resting at the inn… (/compact sent)"
        : `Rest at the inn: types /compact into this ${d.kind === "codex" ? "Codex" : "Claude"} session (${100 - c.pct}% context left).`)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (busy) return;
        const now = agents().find((x) => x.address === a.address);
        if (now && now.status !== "idle" && now.status !== "done") return;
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
      .child("INN");
  }

  card(a, ch, now, t, act, cx, width, pane, tab) {
    const compact = width < 244;
    const tiny = width < 194;
    if (!compact) this.ensureLayers(ch, cx);
    const f = this.facts(a);
    const d = deedsOf(a.address);
    const hk = hookOf(a.address, now);
    const hfx = hk ? (HOOK_FX[hk.status] ?? HOOK_FX.allow) : null;
    if (!compact && hfx) this.ensureFamily(FX_FAMILY, cx);
    const q = asks(a, d);
    const info = pane ? { ...a, ...pane, app: pane.app || a.app, program: pane.program ?? a.program } : a;
    const icon = agentIconFor(info);
    const label = displayNameFor(a, pane, tab, f.title);
    const frame = a.status === "blocked" ? t.blocked : hfx ? hfx.color : q ? ASK : a.focused ? t.accent : alpha(t.border, "80");
    const statusColor = hfx && a.status !== "blocked" ? hfx.color : q ? ASK : t[a.status] ?? t.dim;
    const tagColor = f.codex ? t.unknown : t.accent;
    const g = gauges(f.usage, now);
    const who = [f.account ?? (f.pending ? "checking account" : null), f.model].filter(Boolean).join(" · ");
    const line = battleLine(ch, a.status, act);
    const zh = isZh();
    const animName = hfx ? hfx.anim : line.anim;
    const statusText = hfx && a.status !== "blocked" ? hfx.status(zh)
      : a.status === "working" ? (ACTING[line.anim] ?? STATUS.working) : q ? STATUS.asks : (STATUS[a.status] ?? a.status ?? "");
    const out = hfx ? [hfx.chip(zh), hfx.color, hookTip(hk)] : outcomeChip(d, t, now);
    const visualW = tiny ? 32 : compact ? 44 : SOLO_W;
    const gapX = compact ? 6 : 7;
    const textW = Math.max(72, width - 20 - 12 - visualW - gapX);
    const shortAction = line.text.startsWith(`${ch.name} · `) ? line.text.slice(ch.name.length + 3)
      : line.text.startsWith(`${ch.name}: `) ? line.text.slice(ch.name.length + 2)
        : line.text.startsWith(`${ch.name} `) ? line.text.slice(ch.name.length + 1) : line.text;
    const subLine = hfx ? hfx.line(hk, zh) : (who || (isAgent(a) ? "" : shortAction));
    const innBtn = !tiny && d?.context ? this.inn(a, d, t) : null;
    const cellW = this.barCellW(textW, Boolean(innBtn));
    const showTag = !hfx && isAgent(a) && textW >= 200 && !/claude|codex/i.test(label);
    const grp = groupOf(ch);
    const roleText = zh && ch.zhRole ? ch.zhRole : ch.role;
    const grpText = grp ? ` · ${zh ? grp.zh : grp.en}` : "";
    const tip = `${label} · ${ch.name} (${roleText}${grpText}) "${ch.cry}"\n${hfx ? hookTip(hk) : q ? `Asks you: ${d.question.text}` : line.detail ? `${line.text}  ${line.detail}` : line.text}`;
    const avatar = compact
      ? div().relative().flex_none().size(visualW).border(hfx ? 2 : 1).border_color(hfx ? hfx.color : alpha(frame, "a0")).overflow_hidden()
        .child(image(facePath(ch)).size(visualW - (hfx ? 4 : 2)))
        .when(Boolean(hfx), (el) => el.child(div().id(`hk-pop-${a.address}`).absolute().right(0).top(0).px(2)
          .bg(hfx.bg).border_l(1).border_b(1).border_color(hfx.color).font_family("Galmuri9").text_size(9).text_color(hfx.color)
          .frames(hfx.pop, 260)))
        .when(!hfx && q, (el) => el.child(div().id(`ask-${a.address}`).absolute().right(1).top(0).text_size(12).font_semibold().text_color(ASK)
          .loop("opacity", { from: 0.35, to: 1, period: 1100 }).child("?")))
      : div().relative().flex_none().w(SOLO_W).h(SPR_H).border(0).overflow_hidden()
        .child(image(backdrop(shared("usagi.scene"), true)).absolute().left(0).top(0).w(SOLO_W).h(SPR_H).when(!hfx && a.status === "idle" && !q, (el) => el.opacity(0.7)))
        .when(Boolean(hfx), (el) => el.child(div().id(`hk-glow-${a.address}`).absolute().inset(0).bg(hfx.glow)
          .loop("opacity", { from: 0.08, to: 0.65, period: hk.status === "allow" ? 560 : 240 })))
        .child(div().id(`spr-wrap-${a.address}`).absolute().left(0).top(0)
          .when(hfx?.shake === "x", (el) => el.loop("left", { from: -3, to: 3, period: 110 }))
          .when(hfx?.shake === "y", (el) => el.loop("top", { from: -3, to: 1, period: 220 }))
          .when(hfx?.shake === "float", (el) => el.loop("top", { from: -2, to: 0, period: 420 }))
          .child(sprite(ch, animName, true, `spr-${a.address}`, this.layers)))
        .when(Boolean(hfx), (el) => {
          const fx1 = fxOverlay(hfx.fxLayer, `hk-fx1-${a.address}`, this.layers);
          const fx2 = fxOverlay(hfx.wordLayer, `hk-fx2-${a.address}`, this.layers);
          return el
            .when(Boolean(fx1), (e) => e.child(fx1))
            .when(Boolean(fx2), (e) => e.child(fx2))
            .child(div().id(`hk-aura-${a.address}`).absolute().inset(0).border(2).border_color(hfx.color)
              .loop("opacity", { from: 0.3, to: 1, period: hk.status === "allow" ? 600 : 300 }))
            .child(div().id(`hk-bar-${a.address}`).absolute().left(1).right(1).bottom(1).h(13).flex().items_center().justify_center()
              .bg(hfx.bg).border_t(1).border_color(alpha(hfx.color, "c0")).font_family("Galmuri9").text_size(9).text_color(hfx.color)
              .frames(hfx.banner(zh), 420));
        })
        .when(!hfx && q, (el) => el.child(div().id(`ask-${a.address}`).absolute().right(2).top(0).text_size(16).font_semibold().text_color(ASK)
          .loop("opacity", { from: 0.35, to: 1, period: 1100 }).child("?")));
    return h_flex().id(`party-${a.address}`).w_full().min_w(0).flex_none().p(4).gap(gapX).items_center().overflow_hidden().tooltip(tip)
      .bg(hfx ? alpha(hfx.color, "18") : a.focused ? alpha(t.accent, "14") : alpha(t.background, "4d")).border(2).border_color(frame)
      .cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => this.go(a))
      .child(avatar)
      .child(
        v_flex().flex_1().min_w(0).gap(3).overflow_hidden()
          .child(h_flex().w_full().min_w(0).gap(5).items_center().overflow_hidden()
            .when(a.focused, (el) => el.child(svg(ICON("cursor")).size(10).flex_none().text_color(t.accent)))
            .when(Boolean(icon), (el) => el.child(this.agentLogo(icon, 14, t)))
            .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(label))
            .when(Boolean(out) && textW >= 100, (el) => el.child(div().id(`out-${a.address}`).flex_none().px(3).border(1).border_color(out[1])
              .bg(hfx ? alpha(out[1], "1e") : alpha(t.background, "00"))
              .font_family("Galmuri9").text_size(9).text_color(out[1]).tooltip(out[2]).child(out[0])))
            .when(!hfx || a.status === "blocked" || textW < 100, (el) => el.child(a.status === "blocked"
              ? div().id(`help-${a.address}`).flex_none().px(3).border(1).border_color(t.blocked).font_family("Galmuri9").text_size(10)
                .text_color(t.blocked).cursor_pointer().hover((s) => s.bg(alpha(t.blocked, "30"))).tooltip("Answer it here (HELP!, Ctrl+Shift+H)")
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  openOverlay({ mod: "usagi-help", kind: "dialog", width: 620, height: 470, frame: "none", props: { terminal: a.address } });
                })
                .child("HELP!")
              : tiny
                ? div().flex_none().size(7).bg(hfx ? hfx.color : a.status === "working" ? t.working : statusColor)
                : div().flex_none().font_family("Galmuri9").text_size(10).text_color(hfx ? hfx.color : a.status === "working" ? t.working : statusColor).child(statusText))))
          .child(h_flex().w_full().min_w(0).gap(5).items_center().overflow_hidden().font_family("Galmuri9").text_size(10)
            .child((textW >= 165 ? div().flex_none() : div().flex_shrink(1).min_w(0).truncate()).text_color(ch.color).child(ch.name))
            .when(Boolean(subLine), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(hfx ? hfx.color : t.dim).child(subLine)))
            .when(showTag, (el) => el.child(div().flex_none().px(3).border(1).border_color(tagColor).text_color(tagColor).child(f.codex ? "Codex" : "Claude"))))
          .when(isAgent(a), (el) => el
            .child(this.bar(`hp-${a.address}`, "HP", g.hp, "#7fe0b8", t, null, cellW))
            .child(this.bar(`mp-${a.address}`, "MP", g.mp, "#86b4ff", t, null, cellW))
            .when(Boolean(d?.context), (el) => el.child(this.bar(`mem-${a.address}`, "MEM", memGauge(d.context), MEM, t, innBtn, cellW)))),
      );
  }

  go(a) {
    if (a.unreported) run("pane.focus", { pane: a.pane });
    else run("agent.focus", { terminal: a.address });
  }

  row(a, ch, now, t, width, pane, tab) {
    const f = this.facts(a);
    const g = gauges(f.usage, now);
    const d = deedsOf(a.address);
    const m = d?.context ? memGauge(d.context) : null;
    const info = pane ? { ...a, ...pane, app: pane.app || a.app, program: pane.program ?? a.program } : a;
    const icon = agentIconFor(info);
    const label = displayNameFor(a, pane, tab, f.title);
    const inn = width >= 205 ? this.inn(a, d, t) : null;
    const showName = width >= 244;
    const showMetrics = width >= 340;
    const showStatus = width >= 195;
    const zh = isZh();
    const grp = groupOf(ch);
    const roleText = zh && ch.zhRole ? ch.zhRole : ch.role;
    const grpText = grp ? ` · ${zh ? grp.zh : grp.en}` : "";
    const tip = `${label} · ${ch.name} (${roleText}${grpText})\n${[f.account, f.model].filter(Boolean).join(" · ") || battleLine(ch, a.status, null).text}${g.hp?.tip ? `\n${g.hp.tip}` : ""}${m ? `\n${m.tip}` : ""}`;
    return h_flex().id(`party-${a.address}`).w_full().min_w(0).flex_none().h(26).px(4).gap(5).items_center().overflow_hidden().tooltip(tip)
      .bg(a.focused ? alpha(t.accent, "14") : alpha(t.background, "33")).border(1).border_color(a.focused ? t.accent : alpha(t.border, "50"))
      .cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => this.go(a))
      .child(image(facePath(ch)).size(18).flex_none())
      .when(Boolean(icon), (el) => el.child(this.agentLogo(icon, 14, t)))
      .child(div().flex_1().min_w(0).truncate().text_color(a.status === "idle" ? t.muted : t.foreground).child(label))
      .when(showName, (el) => el.child(div().flex_none().max_w(84).truncate().font_family("Galmuri9").text_size(10).text_color(ch.color).child(ch.name)))
      .when(showMetrics && g.hp?.pct != null, (el) => el.child(div().flex_none().font_family("Galmuri9").text_size(10).text_color(g.hp.pct <= 20 ? t.blocked : t.dim).child(`HP ${g.hp.pct}%`)))
      .when(showMetrics && m?.pct != null && m.pct <= 50, (el) => el.child(div().flex_none().font_family("Galmuri9").text_size(10).text_color(m.pct <= 20 ? t.blocked : MEM).child(`MEM ${m.pct}%`)))
      .when(Boolean(inn), (el) => el.child(inn))
      .child(showStatus
        ? div().flex_none().font_family("Galmuri9").text_size(10).text_color(t.dim).child(STATUS[a.status] ?? "Shell")
        : div().flex_none().size(6).bg(t[a.status] ?? t.dim));
  }

  compact(a, ch, now, t, pane, tab) {
    const f = this.facts(a);
    const hk = hookOf(a.address, now);
    const hfx = hk ? (HOOK_FX[hk.status] ?? HOOK_FX.allow) : null;
    const info = pane ? { ...a, ...pane, app: pane.app || a.app, program: pane.program ?? a.program } : a;
    const icon = agentIconFor(info);
    const label = displayNameFor(a, pane, tab, f.title);
    const color = hfx ? hfx.color : asks(a, deedsOf(a.address)) ? ASK : t[a.status] ?? null;
    const tip = `${label} · ${ch.name}\n${hfx ? hookTip(hk) : (STATUS[a.status] ?? a.status ?? "Shell")}`;
    return div().id(`party-${a.address}`).relative().size(36).flex_none().border(2).tooltip(tip)
      .border_color(a.status === "blocked" ? t.blocked : hfx ? hfx.color : a.focused ? t.accent : alpha(t.border, "80"))
      .cursor_pointer().on_click(() => this.go(a))
      .child(image(facePath(ch)).size(32))
      .when(Boolean(hfx), (el) => el.child(div().id(`hk-rail-${a.address}`).absolute().right(0).top(0).px(2)
        .bg(hfx.bg).border_l(1).border_b(1).border_color(hfx.color).font_family("Galmuri9").text_size(8).text_color(hfx.color)
        .frames(hfx.pop, 260)))
      .when(Boolean(icon), (el) => el.child(div().absolute().left(0).bottom(0).size(13).flex().items_center().justify_center()
        .bg(alpha(t.background, "d8")).border_t(1).border_r(1).border_color(alpha(t.border, "90"))
        .child(this.agentLogo(icon, 11, t))))
      .when(Boolean(color) && (Boolean(hfx) || a.status !== "idle"), (el) => el.child(div().absolute().right(0).bottom(0).size(8).bg(color).border(1).border_color(alpha(t.background, ""))));
  }

  render(cx) {
    const t = theme();
    const sp = spaces();
    const reported = agents();
    const ps = panes();
    const paneByPane = new Map(ps.map((q) => [q.pane, q]));
    const paneByTerm = new Map(ps.filter((q) => q.terminal).map((q) => [q.terminal, q]));
    const tabById = new Map(sp.flatMap((s) => (s.tabs ?? []).map((tb) => [tb.id, tb])));
    const paneOf = (a) => paneByPane.get(a.pane) ?? paneByTerm.get(a.address) ?? null;
    const tabOf = (a) => tabById.get(a.tab) ?? null;
    const spaceAt = new Map(sp.map((s, i) => [s.id, i]));
    const list = [...reported, ...unreported().map((a) => ({ ...a, status: this.activity[a.address]?.status ?? shared("usagi.activity")?.[a.address]?.status ?? "idle" }))]
      .map((a, i) => [a, i]).sort(([a, i], [b, j]) => (spaceAt.get(a.space) ?? 0) - (spaceAt.get(b.space) ?? 0) || a.tab_index - b.tab_index || i - j).map(([a]) => a);
    setAgentOrder(reported.map((a) => a.address));
    const prefs = shared("usagi.prefs");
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
    const now = Date.now();
    const chOf = (a) => character(picks[agentKey(a, list)]) ?? lead;
    const onResize = (size, cx) => { if (Math.abs((this.width ?? -9) - size.width) > 0.5) { this.width = size.width; cx.notify(); } };
    if (narrow()) {
      return v_flex().id("usagi-party").size_full().min_h(0).items_center().gap(5).py(6).overflow_y_scrollbar()
        .on_size_change(onResize)
        .children(list.map((a) => this.compact(a, chOf(a), now, t, paneOf(a), tabOf(a))));
    }
    const width = this.panelWidth();
    const working = list.filter((a) => a.status === "working").length;
    const blocked = list.filter((a) => a.status === "blocked").length;
    const hooked = list.filter((a) => Boolean(hookOf(a.address, now))).length;
    const asking = list.filter((a) => asks(a, deedsOf(a.address))).length;
    const rank = (a) => (a.status === "blocked" ? "blocked" : hookOf(a.address, now) ? "hook" : asks(a, deedsOf(a.address)) ? "asks" : a.status);
    const badgeCount = (blocked > 0 ? 1 : 0) + (hooked > 0 ? 1 : 0) + (asking > 0 ? 1 : 0) + (working > 0 ? 1 : 0);
    const compactHead = width < 205 + Math.max(0, badgeCount - 1) * 44;
    const showPals = width >= 235 + Math.max(0, badgeCount - 1) * 40;
    return v_flex().id("usagi-party").size_full().min_h(0).min_w(0).overflow_hidden().text_color(t.foreground).text_size(12)
      .on_size_change(onResize)
      .child(h_flex().h(28).flex_none().px(compactHead ? 6 : 10).gap(compactHead ? 4 : 5).items_center().overflow_hidden().border_b(2).border_color(alpha(t.border, "60"))
        .child(svg(ICON("heart")).size(12).flex_none().text_color("#ff7a8a"))
        .child(div().flex_none().text_color(t.accent).child("SQUAD"))
        .when(showPals, (el) => el.child(div().flex_none().font_family("Galmuri9").text_size(10).text_color(t.muted).child(`${list.length} ${list.length === 1 ? "pal" : "pals"}`)))
        .child(div().flex_1().min_w(0))
        .when(blocked > 0, (el) => el.child(div().flex_none().font_family("Galmuri9").text_size(10).text_color(t.blocked).child(compactHead ? `${blocked}!` : `${blocked} help!`)))
        .when(hooked > 0, (el) => el.child(div().flex_none().font_family("Galmuri9").text_size(10).text_color("#ffd35a").child(compactHead ? `⚡${hooked}` : `⚡${hooked} hook`)))
        .when(asking > 0, (el) => el.child(div().flex_none().font_family("Galmuri9").text_size(10).text_color(ASK).child(compactHead ? `${asking}?` : `${asking} ask${asking > 1 ? "" : "s"}`)))
        .when(working > 0, (el) => el.child(div().flex_none().font_family("Galmuri9").text_size(10).text_color(t.working).child(compactHead ? `${working}▶` : `${working} yaha!`)))
        .child(div().id("party-log").flex_none().p(2).text_color(t.dim).cursor_pointer().hover((s) => s.text_color("#ffc25c"))
          .tooltip("Usagi Log: every space's quests, calls for help, hits and loot (Ctrl+Shift+J)")
          .on_click(() => openOverlay({ mod: "usagi-chronicle", kind: "window", key: "usagi-log", width: 700, height: 560, props: {} }))
          .child(svg(ICON("quill")).size(12))))
      .child(
        v_flex().flex_1().min_h(0).min_w(0).gap(4).p(6).overflow_y_scrollbar()
          .children(list.map((a, i) => [a, i]).sort(([a, i], [b, j]) => (ORDER[rank(a)] ?? 3) - (ORDER[rank(b)] ?? 3) || i - j)
            .map(([a]) => (rank(a) in ORDER
              ? this.card(a, chOf(a), now, t, this.activity[a.address] ?? shared("usagi.activity")?.[a.address], cx, width, paneOf(a), tabOf(a))
              : this.row(a, chOf(a), now, t, width, paneOf(a), tabOf(a)))))
          .when(list.length === 0, (el) => el.child(div().p(10).text_size(12).text_color(t.dim).child(`${lead.cry} Start an agent in a tab to join the Chiikawa squad.`))),
      );
  }
}
