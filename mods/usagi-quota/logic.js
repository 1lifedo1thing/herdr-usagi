// Pure quota normalization, countdown formatting, sorting, and bar tone helpers for Usagi Quota.
// Tested by `node logic.test.mjs`.

export const AGY_TTL_MS = 5 * 60 * 1000;
export const FORCE_MIN_MS = 30 * 1000;

export const PRODUCT_ORDER = Object.freeze({
  antigravity: 0,
  claude: 1,
  codex: 2,
  opencode: 3,
  pi: 4,
  gemini: 5,
  kimi: 6,
  copilot: 7,
});

export function clampPct(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function barTone(pct, mode = "used") {
  if (pct == null) return "dim";
  if (mode === "remaining") {
    if (pct <= 10) return "danger";
    if (pct <= 30) return "warn";
    return "ok";
  }
  if (pct >= 90) return "danger";
  if (pct >= 70) return "warn";
  return "ok";
}

export function formatWindowLabel(raw, lang = "en") {
  const k = String(raw ?? "").toLowerCase().trim();
  const zh = lang === "zh-CN";
  if (k === "5h" || k === "5-hour" || k === "five_hour" || k === "session") return zh ? "5小时" : "5-hour";
  if (k === "weekly" || k === "7d" || k === "seven_day" || k === "weekly_all") return zh ? "每周" : "Weekly";
  if (k === "30d" || k === "monthly") return zh ? "30天" : "30-day";
  if (k === "limit") return zh ? "额度" : "Limit";
  if (k === "weekly_opus" || k === "seven_day_opus") return zh ? "每周 Opus" : "Weekly Opus";
  if (k === "weekly_sonnet" || k === "seven_day_sonnet") return zh ? "每周 Sonnet" : "Weekly Sonnet";
  if (zh) {
    const hm = k.match(/^(\d+(?:\.\d+)?)h$/);
    if (hm) return `${hm[1]}小时`;
    const dm = k.match(/^(\d+(?:\.\d+)?)d$/);
    if (dm) return `${dm[1]}天`;
  }
  return String(raw || (zh ? "额度" : "Limit"));
}

export function localizeUsageMessage(msg, lang = "en") {
  const s = String(msg ?? "");
  if (lang !== "zh-CN" || !s) return s;
  let m = s.match(/^Usage reads for this account are rate-limited\. Reading again in (\d+) min\.$/);
  if (m) return `该账号额度读取触发限流，约 ${m[1]} 分钟后自动重试。`;
  m = s.match(/^Actually logged in as (.+?) \(the profile says (.+?)\)\.$/);
  if (m) return `当前实际登录账号为 ${m[1]}（配置文件记录为 ${m[2]}）。`;
  if (s === "Login expired. Open Claude Code once with this account to renew it.") {
    return "登录已过期，请用该账号打开一次 Claude Code 刷新凭据。";
  }
  m = s.match(/^Logged out, so usage can't be read\. Run `(.+?)` in a terminal to log in again\.$/);
  if (m) return `已退出登录，无法读取额度。请在终端运行 \`${m[1]}\` 重新登录。`;
  if (s === "Claude credentials were not found in the config directory or macOS Keychain.") {
    return "在配置目录与 macOS 钥匙串中均未找到 Claude 凭据。";
  }
  if (s === "Claude credentials were not found.") return "未找到 Claude 凭据。";
  if (s === "Codex executable not found.") return "未找到 Codex 可执行文件。";
  if (s === "app-server didn't answer.") return "app-server 无响应。";
  if (s === "app-server error") return "app-server 报错";
  if (s === "agy usage failed") return "读取 Antigravity 额度失败";
  return s;
}

export function windowSortRank(raw) {
  const k = String(raw ?? "").toLowerCase().trim();
  if (k === "5h" || k === "5-hour" || k === "five_hour" || k === "session") return 0;
  if (k === "weekly" || k === "7d" || k === "seven_day" || k === "weekly_all") return 1;
  if (k.includes("weekly")) return 2;
  if (k === "30d" || k === "monthly") return 3;
  return 9;
}

export function formatResetCountdown(resetMs, nowMs = Date.now(), lang = "en") {
  if (typeof resetMs !== "number" || !Number.isFinite(resetMs)) return "";
  const diffSec = Math.round((resetMs - nowMs) / 1000);
  const zh = lang === "zh-CN";
  if (diffSec <= 0) return zh ? "即将重置" : "resetting";
  const mins = Math.max(1, Math.round(diffSec / 60));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (zh) {
    const spanZh = d > 0 ? `${d}天${h > 0 ? `${h}小时` : ""}` : h > 0 ? `${h}小时${m > 0 ? `${m}分` : ""}` : `${m}分钟`;
    return `${spanZh}后重置`;
  }
  const span = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
  return `resets in ${span}`;
}

export function formatAgo(atMs, nowMs = Date.now(), lang = "en") {
  if (typeof atMs !== "number" || !Number.isFinite(atMs) || atMs <= 0) return "";
  const mins = Math.floor(Math.max(0, nowMs - atMs) / 60000);
  const zh = lang === "zh-CN";
  if (mins < 1) return zh ? "刚刚" : "just now";
  if (mins < 60) return zh ? `${mins}分钟前` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return zh ? `${hrs}小时前` : `${hrs}h ago`;
}

/** Parse official `agy usage --json` stdout payload into ONE unified Antigravity card with sub-headers per model group. */
export function parseAgyUsage(raw, nowMs = Date.now()) {
  const groups = raw?.command?.data?.groups;
  if (!Array.isArray(groups) || !groups.length) return [];
  const sections = [];
  for (const g of groups) {
    const rawName = String(g?.name ?? "").trim();
    const isGemini = /gemini/i.test(rawName);
    const is3p = /claude|gpt|3p/i.test(rawName);
    const subTitle = isGemini ? "Gemini Models" : is3p ? "Claude & GPT" : (rawName || "Models");
    const buckets = Array.isArray(g?.buckets) ? g.buckets : [];
    const meters = buckets
      .map((b) => {
        const rem = typeof b?.remaining_fraction === "number" && Number.isFinite(b.remaining_fraction)
          ? Math.max(0, Math.min(1, b.remaining_fraction))
          : null;
        const remainingPct = rem == null ? null : clampPct(rem * 100);
        const usedPct = remainingPct == null ? null : 100 - remainingPct;
        const resetMs = b?.reset_time ? Date.parse(b.reset_time) : NaN;
        const winKey = b?.window || (String(b?.id ?? "").includes("5h") ? "5h" : "weekly");
        return {
          key: String(b?.id ?? winKey),
          window: winKey,
          usedPct,
          remainingPct,
          resetMs: Number.isFinite(resetMs) && resetMs > 86400000 ? resetMs : null,
          description: b?.description ?? null,
        };
      })
      .sort((a, b) => windowSortRank(a.window) - windowSortRank(b.window));
    if (!meters.length) continue;
    sections.push({
      key: isGemini ? "gemini" : is3p ? "3p" : rawName.toLowerCase().replace(/\s+/g, "-"),
      title: subTitle,
      detail: g?.description ?? null,
      meters,
    });
  }
  if (!sections.length) return [];
  sections.sort((a, b) => (a.key === "gemini" ? 0 : a.key === "3p" ? 1 : 2) - (b.key === "gemini" ? 0 : b.key === "3p" ? 1 : 2));
  return [{
    id: "antigravity:all",
    product: "antigravity",
    title: "Antigravity",
    subtitle: sections.map((s) => s.title).join(" · "),
    detail: sections.map((s) => s.detail).filter(Boolean).join("\n") || null,
    active: true,
    stale: false,
    error: null,
    retryAt: null,
    checkedAt: nowMs,
    source: "agy usage --json",
    sections,
    meters: sections.flatMap((s) => s.meters),
  }];
}

/** Parse local read-only `~/.local/state/herdr-agent-usage/antigravity/*.json` statusLine reports into ONE unified Antigravity card. */
export function parseAgyStatusLine(filesObj, nowMs = Date.now()) {
  const entries = Object.values(filesObj ?? {}).filter((f) => f && typeof f === "object" && f.quota);
  if (!entries.length) return [];
  entries.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const latest = entries[0];
  const atMs = latest.at ? (latest.at < 1e12 ? latest.at * 1000 : latest.at) : nowMs;
  const q = latest.quota ?? {};
  const makeMeters = (pairs) =>
    pairs
      .filter(([k]) => q[k])
      .map(([k, win]) => {
        const item = q[k];
        const rem = typeof item.remaining_fraction === "number" ? Math.max(0, Math.min(1, item.remaining_fraction)) : 1;
        const remainingPct = clampPct(rem * 100);
        const usedPct = 100 - remainingPct;
        const resetMs = item.reset_time ? Date.parse(item.reset_time) : NaN;
        return {
          key: k,
          window: win,
          usedPct,
          remainingPct,
          resetMs: Number.isFinite(resetMs) && resetMs > 86400000 ? resetMs : null,
        };
      });
  const sections = [];
  const gMeters = makeMeters([["gemini-5h", "5h"], ["gemini-weekly", "weekly"]]);
  if (gMeters.length) sections.push({ key: "gemini", title: "Gemini Models", detail: null, meters: gMeters });
  const tpMeters = makeMeters([["3p-5h", "5h"], ["3p-weekly", "weekly"]]);
  if (tpMeters.length) sections.push({ key: "3p", title: "Claude & GPT", detail: null, meters: tpMeters });
  if (!sections.length) return [];
  return [{
    id: "antigravity:all",
    product: "antigravity",
    email: latest.email ?? null,
    title: "Antigravity",
    subtitle: latest.email || sections.map((s) => s.title).join(" · "),
    active: true,
    stale: nowMs - atMs > 30 * 60 * 1000,
    error: null,
    retryAt: null,
    checkedAt: atMs,
    source: "agy statusLine cache",
    sections,
    meters: sections.flatMap((s) => s.meters),
  }];
}

/** Parse local read-only Claude Code statusLine files (`~/.local/state/herdr-agent-usage/*.json`). */
export function parseClaudeStatusLine(filesObj, nowMs = Date.now()) {
  const byDir = new Map();
  for (const f of Object.values(filesObj ?? {})) {
    if (!f || typeof f !== "object") continue;
    const dir = f.account?.dir ?? "~/.claude";
    const atMs = f.at ? (f.at < 1e12 ? f.at * 1000 : f.at) : 0;
    const acc = byDir.get(dir) ?? { dir, atMs: 0, email: null, plan: null, limits: null };
    if (atMs >= acc.atMs) {
      acc.atMs = atMs;
      acc.email = f.account?.email ?? acc.email;
      acc.plan = f.account?.plan ?? acc.plan;
      if (f.rate_limits) acc.limits = f.rate_limits;
    }
    byDir.set(dir, acc);
  }
  const cards = [];
  for (const acc of byDir.values()) {
    if (!acc.limits) continue;
    const meters = [["five_hour", "5h"], ["seven_day", "weekly"]]
      .filter(([k]) => acc.limits[k])
      .map(([k, win]) => {
        const l = acc.limits[k];
        const resetMs = l.resets_at ? (l.resets_at < 1e12 ? l.resets_at * 1000 : l.resets_at) : null;
        const activeWin = resetMs != null && resetMs > nowMs;
        const usedPct = activeWin ? clampPct(l.used_percentage) : 0;
        return {
          key: k,
          window: win,
          usedPct,
          remainingPct: usedPct == null ? null : 100 - usedPct,
          resetMs: activeWin ? resetMs : null,
        };
      });
    const baseName = acc.dir === "~/.claude" ? "Claude" : acc.dir.split("/").pop() || "Claude";
    cards.push({
      id: `claude:${acc.email ?? baseName}`,
      product: "claude",
      email: acc.email ?? null,
      title: baseName === "claude" ? "Claude" : baseName,
      subtitle: acc.email ?? acc.plan ?? "~/.claude",
      plan: acc.plan,
      active: true,
      stale: nowMs - acc.atMs > 30 * 60 * 1000,
      error: null,
      retryAt: null,
      checkedAt: acc.atMs || nowMs,
      source: "statusLine cache",
      meters,
    });
  }
  return cards;
}

/** Parse optional local statusLine quota files for Gemini / Kimi / Copilot (`~/.local/state/herdr-agent-usage/<product>/*.json`). */
export function parseGenericStatusLine(product, title, filesObj, nowMs = Date.now()) {
  const entries = Object.values(filesObj ?? {}).filter((f) => f && typeof f === "object" && (f.rate_limits || f.quota));
  if (!entries.length) return [];
  entries.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const latest = entries[0];
  const atMs = latest.at ? (latest.at < 1e12 ? latest.at * 1000 : latest.at) : nowMs;
  const meters = [];
  if (latest.rate_limits && typeof latest.rate_limits === "object") {
    for (const [k, l] of Object.entries(latest.rate_limits)) {
      if (!l || typeof l !== "object") continue;
      const pct = clampPct(l.used_percentage ?? (typeof l.remaining_fraction === "number" ? (1 - l.remaining_fraction) * 100 : null));
      if (pct == null) continue;
      const rawReset = l.resets_at ?? l.reset_time;
      const resetMs = typeof rawReset === "number" ? (rawReset < 1e12 ? rawReset * 1000 : rawReset) : (rawReset ? Date.parse(rawReset) : NaN);
      meters.push({
        key: k,
        window: k,
        usedPct: pct,
        remainingPct: 100 - pct,
        resetMs: Number.isFinite(resetMs) && resetMs > 86400000 ? resetMs : null,
      });
    }
  } else if (latest.quota && typeof latest.quota === "object") {
    for (const [k, item] of Object.entries(latest.quota)) {
      if (!item || typeof item !== "object") continue;
      const rem = typeof item.remaining_fraction === "number" ? Math.max(0, Math.min(1, item.remaining_fraction)) : null;
      const pct = rem != null ? clampPct((1 - rem) * 100) : clampPct(item.used_percentage);
      if (pct == null) continue;
      const resetMs = item.reset_time ? Date.parse(item.reset_time) : NaN;
      meters.push({
        key: k,
        window: item.window || k,
        usedPct: pct,
        remainingPct: 100 - pct,
        resetMs: Number.isFinite(resetMs) && resetMs > 86400000 ? resetMs : null,
      });
    }
  }
  if (!meters.length) return [];
  meters.sort((a, b) => windowSortRank(a.window) - windowSortRank(b.window));
  return [{
    id: `${product}:statusline`,
    product,
    email: latest.email ?? latest.account?.email ?? null,
    title,
    subtitle: latest.email ?? latest.account?.email ?? latest.plan ?? `${title} statusLine`,
    active: true,
    stale: nowMs - atMs > 30 * 60 * 1000,
    error: null,
    retryAt: null,
    checkedAt: atMs,
    source: `${product} statusLine cache`,
    meters,
  }];
}

/** Honest local-activity summary card for BYOK / local-log-only tools (zero fabricated quota percentages). */
export function makeLocalActivityCard({ id, product, title, subtitle, source, stats, checkedAt }) {
  return {
    id,
    product,
    title,
    subtitle,
    active: false,
    stale: false,
    localOnly: true,
    error: null,
    retryAt: null,
    checkedAt,
    source,
    stats: {
      reqs5h: Number(stats?.reqs5h) || 0,
      tokens5h: Number(stats?.tokens5h) || 0,
      cost5h: Number(stats?.cost5h) || 0,
      reqs7d: Number(stats?.reqs7d) || 0,
      tokens7d: Number(stats?.tokens7d) || 0,
      cost7d: Number(stats?.cost7d) || 0,
    },
    meters: [],
  };
}

/** Parse shared `~/Library/Caches/herdr-sessions/usage.json` (Codex app-server + Claude OAuth cache). */
export function parseUsageGaugeCache(data, nowMs = Date.now(), liveClaudeEmail = null) {
  const list = Array.isArray(data?.accounts) ? data.accounts : [];
  return list.map((a, idx) => {
    const agent = a.agent === "codex" ? "codex" : "claude";
    const email = a.login || a.email || (agent === "claude" ? liveClaudeEmail : null) || null;
    const stale = Boolean(a.stale);
    const meters = (Array.isArray(a.windows) ? a.windows : [])
      .map((w) => {
        const resetMs = typeof w.resets === "number" ? w.resets : null;
        const expired = stale && resetMs != null && resetMs <= nowMs;
        const usedPct = expired ? null : clampPct(w.used);
        return {
          key: String(w.label ?? "limit"),
          window: String(w.label ?? "limit"),
          usedPct,
          remainingPct: usedPct == null ? null : 100 - usedPct,
          resetMs: expired ? null : resetMs,
        };
      })
      .sort((x, y) => windowSortRank(x.window) - windowSortRank(y.window));

    const label = a.name === "claude" ? "Claude" : a.name === "codex" ? "Codex" : String(a.name || agent);
    const isActive = agent === "claude"
      ? Boolean(liveClaudeEmail && email && liveClaudeEmail.toLowerCase() === email.toLowerCase()) || list.filter((x) => x.agent === "claude").length === 1
      : idx === list.findIndex((x) => x.agent === "codex");

    return {
      id: `${agent}:${a.name ?? idx}`,
      product: agent,
      email,
      title: label,
      subtitle: [email, a.plan ? `(${a.plan})` : null].filter(Boolean).join(" ") || (agent === "codex" ? "Codex CLI" : "Claude Code"),
      plan: a.plan ?? null,
      active: isActive,
      stale,
      error: a.error ?? null,
      retryAt: typeof a.retry_at === "number" ? a.retry_at : null,
      loginNeeded: Boolean(a.login_needed),
      checkedAt: typeof a.checked === "number" ? a.checked : (typeof data?.at === "number" ? data.at : nowMs),
      source: agent === "codex" ? "codex app-server" : "oauth/usage cache",
      meters,
    };
  });
}

export function hasExpiredWindow(cards, nowMs = Date.now()) {
  for (const c of cards ?? []) {
    for (const m of c.meters ?? []) {
      if (typeof m.resetMs === "number" && Number.isFinite(m.resetMs) && m.resetMs <= nowMs) {
        return true;
      }
    }
  }
  return false;
}

export function filterQuotaCards(cards, quotaProviders) {
  if (!quotaProviders || typeof quotaProviders !== "object") return cards ?? [];
  return (cards ?? []).filter((c) => quotaProviders[c.product] !== false);
}

function dedupKey(card) {
  const email = typeof card.email === "string" && card.email.includes("@") ? card.email.trim().toLowerCase() : null;
  if (email && (card.product === "claude" || card.product === "codex")) {
    return `${card.product}:email:${email}`;
  }
  return card.id;
}

/** Merge & sort quota cards, keeping higher-priority fresher readings when duplicate product/account ids or emails appear. */
export function mergeAndSortCards(cardLists) {
  const byKey = new Map();
  for (const list of cardLists) {
    for (const card of list ?? []) {
      if (!card?.id) continue;
      const key = dedupKey(card);
      const prev = byKey.get(key);
      if (!prev) {
        byKey.set(key, card);
        continue;
      }
      // Prefer cards with real non-empty meters and no error over empty/errored duplicates,
      // and prefer fresher readings when both have meters.
      const prevHas = (prev.meters?.length ?? 0) > 0 && !prev.error;
      const curHas = (card.meters?.length ?? 0) > 0 && !card.error;
      if ((curHas && !prevHas) || (curHas === prevHas && (card.checkedAt ?? 0) > (prev.checkedAt ?? 0))) {
        byKey.set(key, card);
      }
    }
  }
  return [...byKey.values()].sort((a, b) => {
    const po = (PRODUCT_ORDER[a.product] ?? 9) - (PRODUCT_ORDER[b.product] ?? 9);
    if (po !== 0) return po;
    if (Boolean(a.localOnly) !== Boolean(b.localOnly)) return a.localOnly ? 1 : -1;
    if (a.active !== b.active) return a.active ? -1 : 1;
    return String(a.id).localeCompare(String(b.id));
  });
}

export function summarizeQuota(cards, mode = "remaining") {
  let maxUsedPct = null;
  let minRemainingPct = null;
  for (const c of cards ?? []) {
    const meters = Array.isArray(c.sections) && c.sections.length
      ? c.sections.flatMap((s) => s.meters ?? [])
      : (c.meters ?? []);
    for (const m of meters) {
      if (typeof m.usedPct === "number" && (maxUsedPct == null || m.usedPct > maxUsedPct)) maxUsedPct = m.usedPct;
      const rem = typeof m.remainingPct === "number" ? m.remainingPct : (typeof m.usedPct === "number" ? 100 - m.usedPct : null);
      if (rem != null && (minRemainingPct == null || rem < minRemainingPct)) minRemainingPct = rem;
    }
  }
  const cleanMode = mode === "used" ? "used" : "remaining";
  return {
    cards: (cards ?? []).length,
    mode: cleanMode,
    displayPct: cleanMode === "used" ? maxUsedPct : minRemainingPct,
    maxPct: maxUsedPct,
    minRemainingPct,
  };
}
