// Pure preferences logic for Usagi Settings (tested by `node prefs.test.mjs`).
// Persisted under the "usagi" key in `${appHome()}/settings.json`, preserving all Herdr keys.
import {
  THEME_VERSION,
  THEME_REPO,
  SCENE_LIST,
  LEGACY_SCENES,
  VALID_LANGS,
  VALID_QUOTA_DISPLAY_MODES,
  BG_BLUR_RANGE,
  QUOTA_PROVIDER_KEYS,
  HISTORY_TAB_KEYS,
  DEFAULT_PREFS,
  GROUPS,
  ROSTER_META,
  LEGACY_CHARACTERS,
  normalizeProtagonist,
  normalizeBgBlur,
  normalizeQuotaDisplayMode,
  normalizeQuotaProviders,
  normalizePrefs,
  hasBottomPanel,
} from "./prefs-schema.js";
export {
  THEME_VERSION,
  THEME_REPO,
  SCENE_LIST,
  LEGACY_SCENES,
  VALID_LANGS,
  VALID_QUOTA_DISPLAY_MODES,
  BG_BLUR_RANGE,
  QUOTA_PROVIDER_KEYS,
  HISTORY_TAB_KEYS,
  DEFAULT_PREFS,
  GROUPS,
  ROSTER_META,
  LEGACY_CHARACTERS,
  normalizeProtagonist,
  normalizeBgBlur,
  normalizeQuotaDisplayMode,
  normalizeQuotaProviders,
  normalizePrefs,
  hasBottomPanel,
};

export function blurFromRatio(ratio) {
  const t = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const { min, max, step } = BG_BLUR_RANGE;
  const raw = min + t * (max - min);
  const snapped = Math.round(raw / step) * step;
  return normalizeBgBlur(snapped);
}

export function promoteProtagonist(picks, leadId, focusKey = null) {
  const lead = normalizeProtagonist(leadId);
  const src = picks && typeof picks === "object" && !Array.isArray(picks) ? picks : {};
  const next = { ...src };
  const keys = Object.keys(next);
  const target = focusKey && focusKey in next ? focusKey : (keys[0] ?? null);
  if (!target) return next;
  const currentAtTarget = next[target];
  if (currentAtTarget === lead) return next;
  const holder = keys.find((k) => k !== target && (LEGACY_CHARACTERS[next[k]] ?? next[k]) === lead);
  if (holder) next[holder] = currentAtTarget;
  next[target] = lead;
  return next;
}

export function countEnabledTabs(prefs) {
  const p = normalizePrefs(prefs);
  return HISTORY_TAB_KEYS.filter((k) => p[k]).length;
}

export function canToggleTab(prefs, key) {
  if (!HISTORY_TAB_KEYS.includes(key)) return true;
  const p = normalizePrefs(prefs);
  if (!p[key]) return true; // turning ON is always allowed
  return countEnabledTabs(p) > 1;
}

export function readPrefsFromSettingsText(text) {
  if (typeof text !== "string" || !text.trim()) return { ...DEFAULT_PREFS };
  try {
    const parsed = JSON.parse(text);
    return normalizePrefs(parsed?.usagi);
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function mergeSettingsText(text, nextPrefs) {
  let base = {};
  if (typeof text === "string" && text.trim()) {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("settings.json root must be a JSON object");
    }
    base = parsed;
  }
  const merged = { ...base, usagi: normalizePrefs(nextPrefs) };
  return JSON.stringify(merged, null, 2) + "\n";
}

function semverTuple(raw) {
  const s = String(raw ?? "").trim().replace(/^[vV]/, "");
  const parts = (s.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n) || 0);
  while (parts.length < 3) parts.push(0);
  return parts;
}

export function compareSemver(a, b) {
  const pa = semverTuple(a);
  const pb = semverTuple(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export function hasThemeUpdate(updState, currentVer = THEME_VERSION) {
  if (!updState || typeof updState !== "object") return false;
  if (!updState.latestVersion) return false;
  return compareSemver(updState.latestVersion, currentVer) > 0;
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

export function formatTapPath(appHomeDir, wsl = false) {
  let p = joinAppPath(appHomeDir, "mods/usagi-hooks/hook-tap.py").replace(/\\/g, "/");
  if (wsl) {
    const m = /^([A-Za-z]):\/(.*)$/.exec(p);
    if (m) p = `/mnt/${m[1].toLowerCase()}/${m[2]}`;
  }
  return p;
}

export function updaterExecCandidates(appHomeDir, mode, currentVersion = THEME_VERSION, timeout = 15000, wsl = false, plat = "macos") {
  const cleanHome = normalizeAppHome(appHomeDir);
  if (wsl) {
    return [{
      cmd: "python3",
      args: ["-X", "utf8", "./mods/usagi-settings/updater.py", mode, "--app-home", ".", "--current-version", currentVersion],
      opts: { cwd: cleanHome, timeout },
    }];
  }
  const baseArgs = ["-X", "utf8", joinAppPath(cleanHome, "mods/usagi-settings/updater.py"), mode, "--app-home", cleanHome, "--current-version", currentVersion];
  if (plat !== "windows") {
    return [{ cmd: "python3", args: baseArgs, opts: { timeout } }];
  }
  return [
    { cmd: "python", args: baseArgs, opts: { timeout } },
    { cmd: "py", args: ["-3", ...baseArgs], opts: { timeout } },
    { cmd: "python3", args: baseArgs, opts: { timeout } },
  ];
}
