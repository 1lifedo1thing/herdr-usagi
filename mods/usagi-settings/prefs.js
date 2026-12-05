// Pure preferences logic for Usagi Settings (tested by `node prefs.test.mjs`).
// Persisted under the "usagi" key in `${appHome()}/settings.json`, preserving all Herdr keys.
import {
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
