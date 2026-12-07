// Pure layout background + palette painting helpers for usagi-chrome (zero Herdr / GPUI calls).
import { BG_BLUR_RANGE } from "./scenes.js";

export const BLUR_RANGE = BG_BLUR_RANGE;
export const TIMEOUT = Symbol("timeout");
const LEGACY_BLUR_PCT = Object.freeze({ off: 0, soft: 35, strong: 80 });
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function raceTimeout(promise, ms, sleepFn) {
  return Promise.race([
    Promise.resolve(promise),
    Promise.resolve(sleepFn(ms)).then(() => TIMEOUT),
  ]);
}

export function isApplyLocked(applying, applyingUntil, now = Date.now()) {
  return Boolean(applying && now < applyingUntil);
}

export function retiredSceneIds(legacyScenes, scenes) {
  const active = new Set((scenes ?? []).map((s) => s.id));
  return Object.keys(legacyScenes ?? {}).filter((id) => !active.has(id));
}

export function normalizeAppHome(base) {
  const s = String(base ?? "");
  if (!s || s === "/" || /^[A-Za-z]:[\\/]+$/.test(s)) return s;
  return s.replace(/[\\/]+$/, "");
}

export function joinAppPath(base, rel) {
  const norm = normalizeAppHome(base);
  const cleanRel = String(rel ?? "").replace(/^[\\/]+/, "");
  if (!norm) return cleanRel;
  if (norm === "/") return `/${cleanRel}`;
  return `${norm.replace(/[\\/]+$/, "")}/${cleanRel}`;
}

export function isTimeoutFailure(err, elapsedMs = 0, timeoutMs = 0) {
  const msg = String(err?.message ?? err ?? "");
  if (/\b(?:timed?\s*out|timeout)\b/i.test(msg)) return true;
  return timeoutMs > 0 && elapsedMs >= Math.max(2000, timeoutMs - 1000);
}

export function pythonExecCandidates(args, opts = {}, wsl = false, plat = "macos") {
  const baseArgs = ["-X", "utf8", ...args];
  if (wsl || plat !== "windows") {
    return [{ cmd: "python3", args: baseArgs, opts }];
  }
  return [
    { cmd: "python", args: baseArgs, opts },
    { cmd: "py", args: ["-3", ...baseArgs], opts },
    { cmd: "python3", args: baseArgs, opts },
  ];
}

export function blurExecCandidates(appHomeDir, sc, blurPct, wsl = false, plat = "macos") {
  const pct = String(blurPct);
  const srcRel = crispScenePath(sc);
  const dstRel = scenePath(sc, blurPct);
  if (wsl) {
    return pythonExecCandidates(
      ["./mods/usagi-chrome/blur.py", `./${srcRel}`, `./${dstRel}`, pct],
      { cwd: normalizeAppHome(appHomeDir), timeout: 15000 },
      true,
      plat,
    );
  }
  return pythonExecCandidates(
    [joinAppPath(appHomeDir, "mods/usagi-chrome/blur.py"), joinAppPath(appHomeDir, srcRel), joinAppPath(appHomeDir, dstRel), pct],
    { timeout: 15000 },
    false,
    plat,
  );
}

export function updaterExecCandidates(appHomeDir, mode, currentVersion, timeout = 12000, wsl = false, plat = "macos") {
  const cleanHome = normalizeAppHome(appHomeDir);
  if (wsl) {
    return pythonExecCandidates(
      ["./mods/usagi-settings/updater.py", mode, "--app-home", ".", "--current-version", currentVersion],
      { cwd: cleanHome, timeout },
      true,
      plat,
    );
  }
  return pythonExecCandidates(
    [joinAppPath(cleanHome, "mods/usagi-settings/updater.py"), mode, "--app-home", cleanHome, "--current-version", currentVersion],
    { timeout },
    false,
    plat,
  );
}

// Matches crisp 2560x1440 PNGs, dynamic on-demand blurred cache PNGs under backgrounds/.usagi-blur/,
// and any legacy backgrounds/blur/*-soft|strong.jpg (both POSIX `/` and Windows-escaped `\\` separators)
// so toggling blur or stepping scenes never locks out updates.
export const SCENE_RE = /"image":\s*"backgrounds(?:\/|\\\\)(?:\.usagi-blur(?:\/|\\\\)usagi-pixel-[a-z-]+-b\d{1,3}\.png|blur(?:\/|\\\\)usagi-pixel-[a-z-]+-(?:soft|strong)\.jpg|usagi-pixel-[a-z-]+\.png)"/;
export const UI_FONT_RE = /"ui_font":\s*"[^"]*"/;

export function uiFontValue(normalFont = false, plat = "macos") {
  if (!normalFont) return "Galmuri11";
  return plat === "windows" ? "Segoe UI" : plat === "macos" ? ".SystemUIFont" : "sans-serif";
}

export function normalizeBlur(raw) {
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase();
    if (clean in LEGACY_BLUR_PCT) return LEGACY_BLUR_PCT[clean];
    if (!clean) return 0;
    raw = Number(clean);
  }
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
  return Math.max(BLUR_RANGE.min, Math.min(BLUR_RANGE.max, Math.round(raw)));
}

export function crispScenePath(sc) {
  return `backgrounds/usagi-pixel-${sc.id}.png`;
}

export function scenePath(sc, blur = 0) {
  const pct = normalizeBlur(blur);
  return pct <= 0
    ? crispScenePath(sc)
    : `backgrounds/.usagi-blur/usagi-pixel-${sc.id}-b${pct}.png`;
}

const oneLine = (o) => `{ ${Object.entries(o).map(([k, v]) => `"${k}": "${v}"`).join(", ")} }`;

export function paintLayout(text, sc, scenes, blur = 0, normalFont = false, plat = "macos") {
  const count = (s) => Object.values(s.layout).filter((c) => text.toLowerCase().includes(`"${c.toLowerCase()}"`)).length;
  const from = scenes.reduce((best, s) => (count(s) > count(best) ? s : best), scenes[0]);
  let out = text;
  if (count(from) >= 4) {
    if (from !== sc) {
      const map = new Map(Object.entries(from.layout).map(([role, c]) => [c.toLowerCase(), sc.layout[role]]));
      const re = new RegExp(`"(${[...map.keys()].sort((a, b) => b.length - a.length).map(esc).join("|")})"`, "gi");
      out = out.replace(re, (m, c) => `"${map.get(c.toLowerCase()) ?? c}"`);
    }
  } else {
    out = out
      .replace(/"gradient":\s*\[\s*"#[0-9a-f]{6}f2",\s*"#[0-9a-f]{6}f2"\s*\]/gi, `"gradient": ["${sc.layout.headTop}", "${sc.layout.headBottom}"]`)
      .replace(/"gradient":\s*\[\s*"#[0-9a-f]{6}f0",\s*"#[0-9a-f]{6}f0"\s*\]/gi, `"gradient": ["${sc.layout.bodyTop}", "${sc.layout.bodyBottom}"]`)
      .replace(/"background":\s*"#[0-9a-f]{6}f0"/gi, `"background": "${sc.layout.bodyBottom}"`)
      .replace(/("border":\s*\{\s*"width":\s*2,\s*"color":\s*)"#[0-9a-f]{6}a8"/gi, `$1"${sc.layout.paneBorder}"`)
      .replace(/("border":\s*\{\s*"width":\s*2,\s*"color":\s*)"#[0-9a-f]{6}"/gi, `$1"${sc.layout.frame}"`)
      .replace(/("focus":\s*\{\s*"width":\s*2,\s*"color":\s*)"#[0-9a-f]{6}"/gi, `$1"${sc.layout.focus}"`);
  }
  const colors = `"colors": ${oneLine(sc.colors)}`;
  if (/"colors":\s*\{[^{}]*\}/.test(out)) out = out.replace(/"colors":\s*\{[^{}]*\}/, colors);
  else out = out.replace(/^([ \t]*)"theme":\s*"[^"]*",[ \t]*(\r?)$/m, (line, indent, cr) => {
    const eol = cr ? "\r\n" : "\n";
    return `${line.replace(/\r$/, "")}${eol}${indent}${colors},${cr}`;
  });
  out = out.replace(SCENE_RE, `"image": "${scenePath(sc, blur)}"`);
  if (UI_FONT_RE.test(out)) {
    out = out.replace(UI_FONT_RE, `"ui_font": "${uiFontValue(Boolean(normalFont), plat)}"`);
  }
  return out;
}
