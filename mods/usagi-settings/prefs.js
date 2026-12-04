// Pure preferences logic for Usagi Settings (tested by `node prefs.test.mjs`).
// Persisted under the "usagi" key in `${appHome()}/settings.json`, preserving all Herdr keys.

export const SCENE_LIST = Object.freeze([
  { id: "starry-meadow", name: "星夜除草草原", en: "Starry Weeding Meadow", bg: "#152049", accent: "#ffe066", frame: "#f6ebc4" },
  { id: "rou-ramen", name: "郎拉面灯笼巷", en: "Ramen Rou Lantern Alley", bg: "#43271b", accent: "#ffbe55", frame: "#fae5c6" },
  { id: "pudding-hill", name: "巨型布丁黄昏", en: "Giant Pudding Twilight", bg: "#3d1e40", accent: "#ffc864", frame: "#fae4d4" },
  { id: "pajama-stage", name: "睡衣派对夜舞台", en: "Pajama Party Night Stage", bg: "#291945", accent: "#95f0c0", frame: "#ece4ff" },
  { id: "magical-forest", name: "魔法星光森林", en: "Magical Starlight Forest", bg: "#173d47", accent: "#86f2d4", frame: "#e2f6f0" },
  { id: "festival-fireworks", name: "呀哈夏日烟火祭", en: "Yaha Fireworks Festival", bg: "#201648", accent: "#ffa466", frame: "#f9ebd8" },
  { id: "starlight-onsen", name: "栗子馒头星空温泉", en: "Kurimanju Starlight Onsen", bg: "#183846", accent: "#ffd478", frame: "#e4f2f8" },
  { id: "omurice-dawn", name: "巨型蛋包饭晨曦", en: "Giant Omurice Dawn Meadow", bg: "#411d2c", accent: "#ffd86a", frame: "#fce8dc" },
  { id: "matcha-library", name: "抹茶书店庭院", en: "Matcha Bookshop Courtyard", bg: "#1c2c24", accent: "#e6c87a", frame: "#efe9d4" },
  { id: "obsidian-gold", name: "黑曜金月露台", en: "Obsidian Moon Terrace", bg: "#211f1b", accent: "#e8c468", frame: "#ede6d6" },
  { id: "nordic-snow", name: "银松雪夜木屋", en: "Silver Pine Snow Cabin", bg: "#1e262f", accent: "#f2b086", frame: "#e4ecf2" },
  { id: "amber-cafe", name: "琥珀深夜咖啡馆", en: "Nocturne Espresso Café", bg: "#2d2219", accent: "#e8b272", frame: "#f2e7d5" },
  { id: "sakura-mist", name: "暮樱庭院微雾", en: "Dusk Sakura Courtyard", bg: "#2b1f25", accent: "#efb0be", frame: "#f3e8ea" },
]);

const VALID_SCENES = new Set(SCENE_LIST.map((s) => s.id));
export const VALID_LANGS = Object.freeze(["en", "zh-CN"]);
const VALID_LANG_SET = new Set(VALID_LANGS);
export const HISTORY_TAB_KEYS = Object.freeze(["herdrTab", "claudeTab", "codexTab", "hooksTab"]);

export const DEFAULT_PREFS = Object.freeze({
  lang: "en",
  historyMenu: true,
  historyFoldButton: true,
  herdrTab: true,
  claudeTab: true,
  codexTab: true,
  hooksTab: true,
  hookEffects: true,
  hookStageCutin: true,
  hookPaneFlash: true,
  scene: null,
});

export function normalizePrefs(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const bool = (k) => (typeof src[k] === "boolean" ? src[k] : DEFAULT_PREFS[k]);
  const scene = typeof src.scene === "string" && VALID_SCENES.has(src.scene) ? src.scene : null;
  const lang = typeof src.lang === "string" && VALID_LANG_SET.has(src.lang) ? src.lang : DEFAULT_PREFS.lang;
  return {
    lang,
    historyMenu: bool("historyMenu"),
    historyFoldButton: bool("historyFoldButton"),
    herdrTab: bool("herdrTab"),
    claudeTab: bool("claudeTab"),
    codexTab: bool("codexTab"),
    hooksTab: bool("hooksTab"),
    hookEffects: bool("hookEffects"),
    hookStageCutin: bool("hookStageCutin"),
    hookPaneFlash: bool("hookPaneFlash"),
    scene,
  };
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
