// Usagi & Chiikawa pixel party: pure functions only (no herdr / gpui-kit calls).
// usagi-party, usagi-tabs, usagi-pane and usagi-chronicle each keep a copy of this file (a mod can't import outside its folder). Change all four.
// usagi-help/party.js holds a subset (ROSTER, character, facePath, agentKey, isAgentPane, alpha, mix): change it too.
// Character picks use shared("usagi.party") and mods/usagi-party/jobs.json so they never collide with frieren-pixel.

export const ROSTER = [
  { id: "usagi",         name: "Usagi",         role: "Tōbatsu Ace",      color: "#ffe066", style: "bolt",  cry: "Yaha!",    aliases: ["乌萨奇", "兔兔", "うさぎ", "537"] },
  { id: "usagi-devil",   name: "Devil Usagi",   role: "Mischief Imp",     color: "#ff7aa8", style: "slash", cry: "Ura!",     aliases: ["恶魔乌萨奇", "小恶魔", "devil", "akuma"] },
  { id: "usagi-pajama",  name: "Pajama Usagi",  role: "Pajama Party",     color: "#8ef0b8", style: "holy",  cry: "Puruya!",  aliases: ["睡衣乌萨奇", "睡衣", "pajama"] },
  { id: "usagi-angel",   name: "Angel Usagi",   role: "Chaos Angel",      color: "#b8e8ff", style: "holy",  cry: "Fuun!",    aliases: ["天使乌萨奇", "天使", "angel", "tenshi"] },
  { id: "usagi-magical", name: "Magical Usagi", role: "Super Magical",    color: "#ff98de", style: "bolt",  cry: "Yaha!",    aliases: ["魔法乌萨奇", "魔法少女", "magical"] },
  { id: "usagi-chef",    name: "Chef Usagi",    role: "Ramen Master",     color: "#ffae5c", style: "slash", cry: "Haa?!",    aliases: ["厨师乌萨奇", "拉面", "chef", "ramen"] },
  { id: "usagi-lop",     name: "Lop Usagi",     role: "Fluffy Lop-Ear",   color: "#ffd68c", style: "bolt",  cry: "Puruya!",  aliases: ["垂耳乌萨奇", "垂耳", "lop", "taremimi"] },
  { id: "usagi-pumpkin", name: "Pumpkin Usagi", role: "Halloween Imp",    color: "#ff9248", style: "bolt",  cry: "Ura!",     aliases: ["南瓜乌萨奇", "南瓜", "pumpkin"] },
  { id: "usagi-squid",   name: "Squid Usagi",   role: "Ocean Chaos",      color: "#96ecff", style: "bolt",  cry: "Ika Yaha!", aliases: ["乌贼乌萨奇", "鱿鱼乌萨奇", "イカうさぎ", "squid", "ika"] },
  { id: "usagi-king",    name: "Crown Usagi",   role: "Chaos Monarch",    color: "#ffd85a", style: "bolt",  cry: "Yahaha!",  aliases: ["王冠乌萨奇", "国王乌萨奇", "王様うさぎ", "king", "crown"] },
  { id: "chiikawa",      name: "Chiikawa",      role: "Brave Heart",      color: "#ffb8cf", style: "slash", cry: "Wa!",      aliases: ["吉伊", "吉伊卡哇", "ちいかわ"] },
  { id: "hachiware",     name: "Hachiware",     role: "Loyal Friend",     color: "#7cc4ff", style: "slash", cry: "Eii!",     aliases: ["小八", "ハチワレ"] },
  { id: "rakko",         name: "Rakko",         role: "Rank #1 Hunter",   color: "#e2cca6", style: "slash", cry: "Hah!",     aliases: ["海獭", "海獭师傅", "ラッコ"] },
  { id: "momonga",       name: "Momonga",       role: "Fluffy Menace",    color: "#c8b4ff", style: "bolt",  cry: "Mite!",    aliases: ["飞鼠", "モモンガ"] },
  { id: "kurimanju",     name: "Kurimanju",     role: "Snack Senior",     color: "#f6c252", style: "holy",  cry: "Haa~!",    aliases: ["栗子馒头", "くりまんじゅう", "kuri"] },
  { id: "shisa",         name: "Shisa",         role: "Ramen Apprentice", color: "#ffbc5c", style: "slash", cry: "Rou!",     aliases: ["狮萨", "シーサー", "ramen-apprentice"] },
  { id: "furuhonya",     name: "Furuhonya",     role: "Bookshop Pal",     color: "#ff94b8", style: "bolt",  cry: "Kani!",    aliases: ["古本屋", "螃蟹酱", "カニちゃん", "kani"] },
  { id: "yoroi",         name: "Yoroi-san",     role: "Craft Knight",     color: "#c2d0e6", style: "slash", cry: "Yosh!",    aliases: ["铠甲先生", "小包铠甲", "鎧さん", "pochette"] },
];

const BY_ID = new Map(ROSTER.map((c) => [c.id, c]));
export const character = (id) => BY_ID.get(id) ?? null;
export const facePath = (c) => (c ? `mods/usagi-party/faces/${c.id}.png` : null);
// Each character's native-HD (H=64) animations live in mods/usagi-party/fonts/UsagiDot<v>-<id>.ttf (+ .layers.json for macOS).
export const FONT_VERSION = 3;
export const familyOf = (c) => `UsagiDot${FONT_VERSION} ${c.id}`;

// Sprite animations: one glyph per frame. Stage glyphs are 80x32 art-grid units (160x64 native HD),
// solo glyphs 36x32 art-grid units (72x64 native HD). Shown at text_size 64 with line_height 1.
const ANIMS = {
  rest: [0xe000, 4, 450],
  stand: [0xe004, 2, 650],
  think: [0xe006, 4, 170],
  cast: [0xe00a, 12, 90],
  read: [0xe016, 6, 220],
  write: [0xe01c, 8, 150],
  fly: [0xe024, 6, 140],
  summon: [0xe02a, 8, 130],
  alert: [0xe032, 2, 380],
  victory: [0xe034, 8, 170],
  eat: [0xe03c, 4, 320],
  eat_l: [0xe040, 4, 320],
  rest_l: [0xe044, 4, 450],
  stand_l: [0xe048, 2, 650],
  alert_l: [0xe04a, 2, 380],
};
const LOOKS = { test: "cast", build: "write", git: "cast", install: "read", delete: "cast", search: "read", plan: "read", wait: "stand", media: "summon" };
const BATTLE_ANIMS = {
  hurt: [0xec01, 2, 140],
  guard: [0xec03, 2, 220],
};
export const ART = { height: 32, stage: 80, solo: 36, scale: 2 };

export function frames(anim, solo) {
  if (BATTLE_ANIMS[anim]) {
    const [base, n, ms] = BATTLE_ANIMS[anim];
    return { list: Array.from({ length: n }, (_, i) => String.fromCodePoint(base + i)), ms };
  }
  const [base, n, ms] = ANIMS[anim] ?? ANIMS[LOOKS[anim]] ?? ANIMS.stand;
  const first = base + (solo ? 0x400 : 0);
  return { list: Array.from({ length: n }, (_, i) => String.fromCodePoint(first + i)), ms };
}

// macOS CoreText does not paint COLRv0 tables in GPUI; colrfont.mac_layers() builds monochrome layer fonts
// alongside each COLRv0 TTF so macOS composites every color layer identically to Windows COLRv0.
export const layerFile = (family) => `UsagiDot${FONT_VERSION}-${family.split(" ").pop().toLowerCase()}.ttf.layers.json`;

export function layered(map, list) {
  // Deduplicate by unique input frame string so long battle timelines (400-500 frames)
  // share a single JSString per unique frame instead of allocating ~600k+ duplicate strings.
  const uniq = [...new Set(list)];
  const parsed = new Map();
  const used = new Set();
  for (const s of uniq) {
    const arr = [...s].map((ch) => map.g[ch.codePointAt(0)] ?? ch);
    parsed.set(s, arr);
    for (const e of arr) if (typeof e !== "string") for (let i = 1; i < e.length; i++) used.add(e[i]);
  }
  return [...used].sort((a, b) => a - b).map((c) => {
    const outBy = new Map();
    let first = null, same = true;
    for (const [s, arr] of parsed) {
      let out;
      if (arr.length === 1) {
        const e = arr[0];
        if (typeof e === "string") out = e;
        else {
          const i = e.indexOf(c, 1);
          out = String.fromCodePoint(e[0] + (i > 0 ? i - 1 : e.length - 1));
        }
      } else {
        out = arr.map((e) => {
          if (typeof e === "string") return e;
          const i = e.indexOf(c, 1);
          return String.fromCodePoint(e[0] + (i > 0 ? i - 1 : e.length - 1));
        }).join("");
      }
      outBy.set(s, out);
      if (first === null) first = out;
      else if (out !== first) same = false;
    }
    return { color: map.palette[c], list: same ? [first ?? ""] : list.map((s) => outBy.get(s)) };
  });
}

export const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;
export function mix(a, b, k) {
  const ch = (c, i) => parseInt(String(c).slice(1 + i * 2, 3 + i * 2), 16) || 0;
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - k) + ch(b, i) * k).toString(16).padStart(2, "0")).join("")}`;
}

export const SCENE_IDS = [
  "starry-meadow", "rou-ramen", "pudding-hill", "pajama-stage",
  "magical-forest", "festival-fireworks", "starlight-onsen", "omurice-dawn",
  "matcha-library", "obsidian-gold", "nordic-snow", "amber-cafe", "sakura-mist",
];
export const backdrop = (scene, solo) => (SCENE_IDS.includes(scene)
  ? `mods/usagi-party/backdrops/${scene}-${solo ? "solo" : "stage"}.png`
  : `mods/usagi-party/backdrop-${solo ? "solo" : "stage"}.png`);

export function animFor(status, activity) {
  if (status === "blocked") return "alert";
  if (status === "done") return "victory";
  if (status === "working") return activity?.kind ?? "think";
  if (status === "idle") return "rest";
  return "stand";
}

const ATTACK = {
  bolt: 'shouts "YAHA!!" & launches fireworks',
  slash: 'yells "URA!!" & swings into battle',
  holy: 'chants "PURUYA!!" & casts starlight',
};

export function battleLine(ch, status, activity) {
  const anim = animFor(status, activity);
  const who = ch.name;
  const cry = ch.cry ?? "Yaha!";
  const lines = {
    alert: `${who}: "${cry}" Needs your answer!`,
    victory: `Tōbatsu complete! Giant Pudding time!`,
    rest: `${who} is snoozing… Zzz`,
    stand: `${who} · "${cry}" standing by`,
    think: `${who} hops along, plotting…`,
    cast: `${who} ${ATTACK[ch.style] ?? ATTACK.bolt}!`,
    read: `${who} studies for Weeding Exam`,
    write: `${who} scribbles glowing runes`,
    fly: `${who} zooms across the starry sky`,
    summon: `${who} calls backup pals! "${cry}"`,
    test: `${who} unleashes a Yaha combo!`,
    build: `${who} crafts at the Yoroi anvil`,
    git: `${who} raises the Pajama Party flag`,
    install: `${who} grabs Giant Ramen refills`,
    delete: `${who} drops a firework storm!`,
    search: `${who} sniffs out snacks & clues`,
    plan: `${who} sketches the Tōbatsu map`,
    wait: `${who} guards the snacks on watch`,
    media: `${who} conjures twin Usagi clones`,
  };
  return { anim, text: lines[anim] ?? lines.stand, detail: anim === "think" || anim === "rest" || anim === "stand" ? null : activity?.detail ?? null };
}

export const ACTING = {
  think: "Plotting", cast: "Yaha!", read: "Studying", write: "Scribbling", fly: "Zooming", summon: "Calling",
  test: "Combo!", build: "Crafting", git: "Rallying", install: "Refilling", delete: "Boom!", search: "Sniffing",
  plan: "Mapping", wait: "Watching", media: "Cloning",
};

// ----- reading what an agent is doing from its screen (`hc read <terminal>`) -----
const SKIP = /esc to interrupt|⏵⏵|shift\+tab|^\s*[│╭╰─┌└]|^\s*[❯›>](?:\s|$)|^\s*$/;
const SPINNER = /^\s*[^\w\s●⏺•⎿]\s+\S+…/;
const TOP = /^(\s{0,2})([●⏺•]\s+)?(\S.*)$/;
const RULES = [
  ["summon", /^(?:Agent|Task|Explore|Spawn(?:ed|ing)?|Launch(?:ed|ing)? \S+ agents?)\b|sub-?agent/i],
  ["plan", /^(?:Plan|Update(?:d)? Todos|TodoWrite|Todos?|Updat(?:e|ed|ing) (?:the )?plan|Planning)\b/i],
  ["fly", /^(?:Web ?Search(?:ed|ing)?|Web ?Fetch|Fetch(?:ed|ing)?|Search(?:ed|ing)? the web|Brows(?:e|ed|ing)|web\.run)\b/i],
  ["write", /^(?:Update[d]?|Updating|Edit(?:ed|ing)?|MultiEdit|Write|Wrote|Writing|Creat(?:e|ed|ing)|NotebookEdit|Added|Deleted|Patch(?:ed|ing)?|Made \d+ \S*\s*edits?)\b|apply_patch/i],
  ["search", /^(?:Search(?:ed|ing)?|Grep|Glob|List(?:ed|ing)?|Explor(?:e|ed|ing)|Found|Scann(?:ed|ing))\b/i],
  ["read", /^(?:Read(?:ing)?|Skill|Look(?:ed|ing) at|View(?:ed|ing)?)\b/i],
  ["wait", /^(?:Monitor|Wait(?:ed|ing)?|Sleep(?:ing)?|BashOutput|Polling)\b/i],
  ["cast", /^(?:Bash|PowerShell|Shell|Run(?:ning)?|Ran|Exec(?:ut(?:ed|ing))?)\b/i],
];
const COMMANDS = [
  ["test", /\b(?:test|tests|pytest|jest|vitest|mocha|spec|lint|eslint|ruff|mypy|tsc --noEmit|check)\b/i],
  ["git", /^(?:git|gh)\b/i],
  ["install", /\b(?:install|i|add|upgrade|update)\b.*|^(?:pip|pipx|uv|npm|pnpm|yarn|brew|winget|choco|scoop|cargo add)\b.*\b(?:install|add|i|upgrade)\b/i],
  ["delete", /^(?:rm|del|rmdir|rd|Remove-Item|unlink|shred)\b|\b(?:clean|prune|purge|uninstall)\b/i],
  ["media", /\b(?:gen_image|image|img|tts|speech|voice|video|grok|dall-?e|imagine|katana|fish)\w*/i],
  ["build", /\b(?:build|compile|make|cmake|bundle|webpack|vite|rollup|esbuild|tsc|cargo|gradle|msbuild|dotnet|render|ffmpeg|encode|export|pack)\w*/i],
  ["wait", /^(?:sleep|Start-Sleep|timeout|wait|Wait-Job|Get-Content .* -Wait|tail -f)\b/i],
  ["fly", /^(?:curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|http|ssh|scp|ping)\b/i],
  ["search", /^(?:grep|rg|find|fd|Select-String|Get-ChildItem|ls|dir|gci|where|which|tree)\b/i],
  ["read", /^(?:cat|type|Get-Content|gc|head|tail|less|more|bat)\b/i],
];
const commandKind = (cmd) => {
  const c = String(cmd ?? "").trim().replace(/^(?:\$\s*|cd [^;&]+(?:&&|;)\s*)/, "");
  if (/^git\b/i.test(c) || /^gh\b/i.test(c)) return "git";
  return COMMANDS.find(([, re]) => re.test(c))?.[0] ?? "cast";
};
const clean = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\(ctrl\+o to expand\)/g, "").replace(/\s+/g, " ").trim();
const kindOf = (text) => RULES.find(([, re]) => re.test(text))?.[0] ?? null;
const refine = (kind, cmd) => (kind === "cast" ? commandKind(cmd) : kind);

export function classify(screen) {
  const lines = String(screen ?? "").split(/\r?\n/).slice(-80);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (SKIP.test(line) || SPINNER.test(line)) continue;
    const m = line.match(TOP);
    if (!m) continue;
    const bullet = Boolean(m[2]);
    const head = clean(m[3]).replace(/\s·\s\d+(?:\.\d+)?m?s$/, "").replace(/\s·\ssummary$/, "");
    if (/^⎿/.test(head)) continue;
    if (/^(?:Working|Thinking)\b.*\(/.test(head)) continue;
    const cmd = lines.slice(i + 1, i + 4).map(clean).map((l) => l.match(/^⎿\s*\$\s*(.+)$/)).find(Boolean);
    if (cmd) return { kind: commandKind(cmd[1]), detail: cut(/^\w[\w ]*\(.*\)$/.test(head) ? cmd[1] : head) };
    const call = head.match(/^(\w[\w ]*?)\s*\((.*)\)$/);
    if (call && kindOf(call[1])) return { kind: refine(kindOf(call[1]), call[2]), detail: cut(call[2]) };
    if (/…$/.test(head)) {
      const part = head.replace(/…$/, "").split(/,\s*/).pop();
      const k = kindOf(part);
      if (k) return { kind: k, detail: cut(head), count: Number(head.match(/(\d+)\s+(?:\S+\s+)?agents?/i)?.[1]) || undefined };
    }
    if (!bullet) {
      if (/^(?:Read|Searched|Ran|Listed|Found|Fetched|Wrote|Edited|Made|Updated|Created)\b.*\d/.test(head)) return { kind: "think", detail: null };
      continue;
    }
    const k = kindOf(head);
    if (!k) return { kind: "think", detail: null };
    const rest = head.replace(RULES.find(([n]) => n === k)[1], "").replace(/^[\s:·-]+/, "");
    return { kind: refine(k, rest), detail: cut(rest || head) };
  }
  return { kind: "think", detail: null };
}

export function screenStatus(screen) {
  const lines = String(screen ?? "").split(/\r?\n/).slice(-30);
  const tail = lines.join("\n");
  if (/Do you want to (?:proceed|make this edit|create|allow|run)|Allow (?:once|always)|❯\s*1\.\s*Yes\b/i.test(tail)) return "blocked";
  if (/esc to interrupt/i.test(tail) || lines.some((l) => SPINNER.test(l))) return "working";
  return "idle";
}

export function detectScreenHook(screen) {
  const lines = String(screen ?? "").split(/\r?\n/).slice(-60).map((l) => l.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ""));
  const excerpt = () => lines
    .map((l) => l.trimEnd())
    .filter((l) => l.trim())
    .slice(-40)
    .join("\n") || null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    const blk = line.match(/(Stop|PreToolUse|PostToolUse|SessionStart|UserPromptSubmit)\s+hook\s+blocked(?:\s+termination)?(?::\s*([^\n]{1,180}))?/i);
    if (blk) {
      const detail = clean(blk[2] ?? "");
      const tag = detail.match(/\[([A-Z0-9_-]{3,32})\]/);
      return { hook: tag ? tag[1].toLowerCase() : `${blk[1].toLowerCase()}-hook`, event: blk[1], status: "blocked", detail: detail || "Hook blocked termination", log: excerpt() };
    }
    const runM = line.match(/Running\s+(Stop|PreToolUse|PostToolUse|SessionStart|UserPromptSubmit)\s+hook(?::\s*([^\n]{1,100}))?/i);
    if (runM) {
      return { hook: clean(runM[2] ?? "") || `${runM[1].toLowerCase()}-hook`, event: runM[1], status: "running", detail: "Running hook…", log: excerpt() };
    }
  }
  return null;
}

export const isAgentPane = (q) => /claude|codex/i.test(`${q?.app ?? ""} ${q?.program?.key ?? ""}`);
const pick = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)) >>> 0, 7);

export function partyFor(qs, all, picks, acts, ownPane, max = 4) {
  const used = new Set();
  let out = (qs ?? []).filter((q) => q.terminal).map((q) => {
    const ag = (all ?? []).find((a) => a.address === q.terminal) ?? null;
    let c = character(picks?.[ag ? agentKey(ag, all) : `tab:${q.tab}`]) ?? ROSTER[0];
    if (used.has(c.id)) {
      const pool = ROSTER.filter((r) => !used.has(r.id));
      c = pool[pick(q.pane) % pool.length] ?? c;
    }
    used.add(c.id);
    const act = acts?.[q.terminal] ?? null;
    const st = ag?.status ?? q.status ?? (isAgentPane(q) ? act?.status ?? null : null);
    return { pane: q.pane, terminal: q.terminal, ch: c, st, act, anim: animFor(st, act), own: q.pane === ownPane, key: q.pane, summons: act?.count };
  });
  if (out.length > max) out = out.filter((m, i) => i < max - 1 || m.own).slice(0, max);
  return out;
}

function cut(s, max = 60) {
  const t = clean(String(s ?? ""));
  return [...t].length > max ? [...t].slice(0, max - 1).join("") + "…" : t;
}

const norm = (s) => (typeof s === "string" ? s.trim().toLowerCase() : "");

export function characterFor(name, jobs) {
  const wanted = norm(name);
  if (!wanted) return null;
  if (jobs && typeof jobs === "object" && !Array.isArray(jobs)) {
    for (const key of Object.keys(jobs)) {
      if (norm(key) !== wanted) continue;
      const c = BY_ID.get(norm(jobs[key]));
      if (c) return c.id;
    }
  }
  const named = ROSTER.find((c) => norm(c.name) === wanted || c.id === wanted || (c.aliases ?? []).some((a) => norm(a) === wanted));
  return named ? named.id : null;
}

export function entriesFor(spaces, agents) {
  const withAgent = new Set((agents ?? []).map((a) => a.tab));
  const tabs = (spaces ?? []).flatMap((s) => s.tabs ?? []);
  const entries = [
    ...tabs.filter((t) => withAgent.has(t.id)).map((t) => ({ key: `tab:${t.id}`, name: t.name })),
    ...tabs.filter((t) => !withAgent.has(t.id)).map((t) => ({ key: `tab:${t.id}`, name: t.name })),
  ];
  const first = new Map();
  for (const a of agents ?? []) {
    if (!first.has(a.tab)) first.set(a.tab, a.address);
    else entries.push({ key: `agent:${a.address}`, name: null });
  }
  return entries;
}

export function agentKey(a, agents) {
  const first = (agents ?? []).find((x) => x.tab === a.tab);
  return first && first.address !== a.address ? `agent:${a.address}` : `tab:${a.tab}`;
}

export function settle(prev, entries, jobs) {
  const next = {};
  const used = new Set();
  for (const e of entries) {
    const c = characterFor(e.name, jobs);
    if (c && !used.has(c)) { next[e.key] = c; used.add(c); }
  }
  for (const e of entries) {
    if (next[e.key]) continue;
    const c = prev?.[e.key];
    if (BY_ID.has(c) && !used.has(c)) { next[e.key] = c; used.add(c); }
  }
  for (const e of entries) {
    if (next[e.key]) continue;
    if (used.size >= ROSTER.length) used.clear();
    const c = ROSTER.find((r) => !used.has(r.id)).id;
    next[e.key] = c;
    used.add(c);
  }
  return next;
}

function words(argv) {
  return (argv ?? []).flatMap((a) => String(a).match(/'[^']*'|"[^"]*"|\S+/g) ?? []).map((w) => w.replace(/^['"]|['"]$/g, ""));
}

export function launched(argv) {
  const w = words(argv);
  const at = w.findIndex((x) => /^(claude|codex)\d*(\.cmd|\.exe)?$/i.test(x.split(/[\\/]/).pop()));
  if (at < 0) return null;
  const after = (...names) => {
    const i = w.findIndex((x, n) => n > at && names.includes(x));
    return i >= 0 ? w[i + 1] ?? null : null;
  };
  const account = w[at].split(/[\\/]/).pop().replace(/\.(cmd|exe)$/i, "").toLowerCase();
  return { account, model: after("--model", "-m"), resume: after("--resume", "resume") };
}

export function modelName(m) {
  if (typeof m !== "string" || !m.trim()) return null;
  const s = m.trim();
  const full = s.match(/^claude-([a-z]+)-(\d+)-(\d+)/);
  if (full) return `${full[1][0].toUpperCase()}${full[1].slice(1)} ${full[2]}.${full[3]}`;
  if (/^(opus|sonnet|haiku|fable)$/i.test(s)) return s[0].toUpperCase() + s.slice(1).toLowerCase();
  return s;
}

const BAD_CHARS = new RegExp("[" + [[0x00, 0x1f], [0x7f, 0x9f], [0x2028, 0x2029], [0x202a, 0x202e], [0x2066, 0x2069]].map(([a, b]) => String.fromCharCode(a) + "-" + String.fromCharCode(b)).join("") + "]", "g");
export function cleanText(value, max = 80) {
  if (typeof value !== "string") return null;
  const s = value.replace(BAD_CHARS, "").replace(/\s+/g, " ").trim();
  return s === "" ? null : [...s].slice(0, max).join("");
}

export function gauges(acc, now) {
  const ws = (acc?.windows ?? []).map((w) => (acc.stale && w.resets != null && w.resets <= now ? { ...w, used: null } : w));
  const short = ws.find((w) => /^\d+h$/.test(w.label ?? "")) ?? null;
  const long = ws.find((w) => w.label === "weekly") ?? ws.filter((w) => w !== short).at(-1) ?? null;
  const one = (w, what) => {
    if (!w) return { pct: null, text: "—", tip: `${what}: this account has no such limit.` };
    if (w.used == null) return { pct: null, text: "—", tip: `${what} (${w.label}): not known yet` };
    const left = Math.max(0, Math.min(100, 100 - w.used));
    return { pct: left, text: `${left}%`, tip: `${what} (${w.label}): ${left}% left · ${w.used}% used${w.resets ? ` · resets ${until(w.resets, now)}` : ""}`, stale: Boolean(acc.stale) };
  };
  return { hp: one(short, "HP"), mp: one(long, "MP") };
}

export function until(ms, now) {
  const m = Math.max(0, Math.round((ms - now) / 60000));
  if (m < 60) return `in ${m}m`;
  if (m < 24 * 60) return `in ${Math.floor(m / 60)}h ${m % 60}m`;
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
