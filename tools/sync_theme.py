#!/usr/bin/env python3
"""Single-source-of-truth generator & drift checker for herdr-usagi.

Reads ONLY `tools/chiikawa-manifest.json` (plus `mods/usagi-party/lib.js` as the
canonical pure-logic template for the 4 sandboxed mods that cannot import outside
their folder) and generates/syncs every derived data module cleanly.

Usage:
  python3 tools/sync_theme.py --write   # generate & sync all derived mod files
  python3 tools/sync_theme.py --check   # exit non-zero if any file drifted
"""
import argparse
import json
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ART_DIR = os.path.join(SCRIPT_DIR, "art")
sys.path.insert(0, ART_DIR)
from manifest_loader import REPO_ROOT, load_manifest  # noqa: E402
from palettes import compute_all_palettes  # noqa: E402

HEADER = "// AUTO-GENERATED from tools/chiikawa-manifest.json by tools/sync_theme.py — DO NOT HAND-EDIT.\n"


def js_str(v):
    return json.dumps(v, ensure_ascii=False)


def one_line_obj(d):
    return "{ " + ", ".join(f'{js_str(k)}: {js_str(v)}' for k, v in d.items()) + " }"


def collect_legacy_scenes(man):
    out = {}
    for sc in man["scenes"]:
        ids = []
        if sc.get("legacyId"):
            ids.append(sc["legacyId"])
        for extra in sc.get("legacyIds") or []:
            if extra not in ids:
                ids.append(extra)
        for old_id in ids:
            out[old_id] = sc["id"]
    return out


def render_chrome_scenes(man, pals):
    rows = []
    for sc in man["scenes"]:
        p = pals[sc["id"]]
        rows.append(
            f'  {{\n'
            f'    id: {js_str(sc["id"])}, name: {js_str(sc["en"])}, zh: {js_str(sc["zh"])},\n'
            f'    layout: {one_line_obj(p["layout"])},\n'
            f'    colors: {one_line_obj(p["colors"])},\n'
            f'  }},'
        )
    legacy_scenes = collect_legacy_scenes(man)
    default_lead = man["prefsSchema"]["defaults"]["protagonist"]
    leads = {
        c["id"]: {
            "id": c["id"],
            "name": c["name"],
            "zh": c["zh"],
            "cry": c["cry"],
            "color": c["color"],
        }
        for c in man["characters"]
    }
    legacy_chars = man.get("legacyCharacters", {})
    blur_range = man["prefsSchema"]["bgBlurRange"]
    theme_ver = man.get("themeVersion", "1.0.0")
    theme_repo = man.get("repo", "cainevoss/herdr-usagi")
    return (
        HEADER
        + f"export const THEME_VERSION = {js_str(theme_ver)};\n"
        + f"export const THEME_REPO = {js_str(theme_repo)};\n"
        + "export const SCENES = [\n"
        + "\n".join(rows)
        + "\n];\n"
        + f"export const LEGACY_SCENES = Object.freeze({json.dumps(legacy_scenes, ensure_ascii=False)});\n"
        + f"export const BG_BLUR_RANGE = Object.freeze({json.dumps(blur_range, ensure_ascii=False)});\n"
        + f"export const DEFAULT_PROTAGONIST = {js_str(default_lead)};\n"
        + f"export const PROTAGONISTS = Object.freeze({json.dumps(leads, ensure_ascii=False, indent=2)});\n"
        + f"export const LEGACY_CHARACTERS = Object.freeze({json.dumps(legacy_chars, ensure_ascii=False)});\n"
        + "export const protagonistOf = (id) => PROTAGONISTS[LEGACY_CHARACTERS[id] ?? id] ?? PROTAGONISTS[DEFAULT_PROTAGONIST];\n"
    )


def render_manifest_data(man):
    groups = [
        {
            "id": g["id"],
            "en": g["en"],
            "zh": g["zh"],
            "color": g["color"],
            "descEn": g["descEn"],
            "descZh": g["descZh"],
        }
        for g in man["groups"]
    ]
    roster = [
        {
            "id": c["id"],
            "group": c["group"],
            "name": c["name"],
            "zh": c["zh"],
            "role": c["role"],
            "zhRole": c["zhRole"],
            "color": c["color"],
            "style": c["style"],
            "cry": c["cry"],
            "aliases": c["aliases"],
        }
        for c in man["characters"]
    ]
    melee = {c["id"]: c["melee"] for c in man["characters"] if c.get("melee")}
    scene_ids = [sc["id"] for sc in man["scenes"]]
    water_scenes = [sc["id"] for sc in man["scenes"] if sc.get("water")]
    legacy_scenes = collect_legacy_scenes(man)
    legacy_chars = man.get("legacyCharacters", {})
    default_lead = man["prefsSchema"]["defaults"]["protagonist"]
    return (
        HEADER
        + f"export const FONT_VERSION = {int(man['version'])};\n"
        + f"export const DEFAULT_PROTAGONIST = {js_str(default_lead)};\n"
        + f"export const GROUPS = Object.freeze({json.dumps(groups, ensure_ascii=False, indent=2)});\n"
        + f"export const ROSTER = Object.freeze({json.dumps(roster, ensure_ascii=False, indent=2)});\n"
        + f"export const LEGACY_CHARACTERS = Object.freeze({json.dumps(legacy_chars, ensure_ascii=False)});\n"
        + f"export const MELEE = Object.freeze({json.dumps(melee, ensure_ascii=False)});\n"
        + f"export const SCENE_IDS = Object.freeze({json.dumps(scene_ids, ensure_ascii=False)});\n"
        + f"export const WATER_SCENES = Object.freeze({json.dumps(water_scenes, ensure_ascii=False)});\n"
        + f"export const LEGACY_SCENES = Object.freeze({json.dumps(legacy_scenes, ensure_ascii=False)});\n"
    )


def render_help_party(man, party_lib):
    begin = "// --- BEGIN SHARED HELP SETTLE ---\n"
    end = "// --- END SHARED HELP SETTLE ---"
    s_idx = party_lib.index(begin) + len(begin)
    e_idx = party_lib.index(end)
    shared_settle = party_lib[s_idx:e_idx].strip()
    roster = [
        {
            "id": c["id"],
            "group": c["group"],
            "name": c["name"],
            "zh": c["zh"],
            "role": c["role"],
            "zhRole": c["zhRole"],
            "color": c["color"],
            "cry": c["cry"],
        }
        for c in man["characters"]
    ]
    legacy_chars = man.get("legacyCharacters", {})
    default_lead = man["prefsSchema"]["defaults"]["protagonist"]
    scene_ids = [sc["id"] for sc in man["scenes"]]
    legacy_scenes = collect_legacy_scenes(man)
    return (
        HEADER
        + f"export const DEFAULT_PROTAGONIST = {js_str(default_lead)};\n"
        + f"export const ROSTER = Object.freeze({json.dumps(roster, ensure_ascii=False, indent=2)});\n"
        + f"export const LEGACY_CHARACTERS = Object.freeze({json.dumps(legacy_chars, ensure_ascii=False)});\n"
        + f"export const SCENE_IDS = Object.freeze({json.dumps(scene_ids, ensure_ascii=False)});\n"
        + f"export const LEGACY_SCENES = Object.freeze({json.dumps(legacy_scenes, ensure_ascii=False)});\n"
        + "const BY_ID = new Map(ROSTER.map((c) => [c.id, c]));\n"
        + "export const character = (id) => BY_ID.get(LEGACY_CHARACTERS[id] ?? id) ?? null;\n"
        + "export const protagonistOf = (id) => character(id) ?? character(DEFAULT_PROTAGONIST) ?? ROSTER[0];\n"
        + "export const facePath = (c) => (c ? `mods/usagi-party/faces/${c.id}.png` : null);\n"
        + "export function backdrop(scene, solo = true) {\n"
        + "  const id = LEGACY_SCENES[scene] ?? scene;\n"
        + "  return SCENE_IDS.includes(id)\n"
        + '    ? `mods/usagi-party/backdrops/${id}-${solo ? "solo" : "stage"}.png`\n'
        + '    : `mods/usagi-party/backdrop-${solo ? "solo" : "stage"}.png`;\n'
        + "}\n"
        + 'export const isAgentPane = (q) => /claude|codex/i.test(`${q?.app ?? ""} ${q?.program?.key ?? ""}`);\n'
        + "export function agentKey(a, agents) {\n"
        + "  const first = (agents ?? []).find((x) => x.tab === a.tab);\n"
        + "  return first && first.address !== a.address ? `agent:${a.address}` : `tab:${a.tab}`;\n"
        + "}\n"
        + 'export const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;\n'
        + "export function mix(a, b, k) {\n"
        + "  const ch = (c, i) => parseInt(String(c).slice(1 + i * 2, 3 + i * 2), 16) || 0;\n"
        + '  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - k) + ch(b, i) * k).toString(16).padStart(2, "0")).join("")}`;\n'
        + "}\n"
        + "const SPINNER = /^\\s*[^\\w\\s●⏺•⎿]\\s+\\S+…/;\n"
        + 'const clean = (s) => s.replace(/\\x1b\\[[0-9;?]*[A-Za-z]/g, "").replace(/\\(ctrl\\+o to expand\\)/g, "").replace(/\\s+/g, " ").trim();\n'
        + shared_settle
        + "\n"
    )


def render_hooks_roster(man):
    meta = {
        c["id"]: {
            "id": c["id"],
            "group": c["group"],
            "name": c["name"],
            "zh": c["zh"],
            "role": c["role"],
            "zhRole": c["zhRole"],
            "color": c["color"],
        }
        for c in man["characters"]
    }
    legacy_chars = man.get("legacyCharacters", {})
    default_lead = man["prefsSchema"]["defaults"]["protagonist"]
    return (
        HEADER
        + f"export const DEFAULT_PROTAGONIST = {js_str(default_lead)};\n"
        + f"export const CHAR_META = Object.freeze({json.dumps(meta, ensure_ascii=False, indent=2)});\n"
        + f"export const LEGACY_CHARACTERS = Object.freeze({json.dumps(legacy_chars, ensure_ascii=False)});\n"
        + "export const charMetaFor = (id, fallbackId = DEFAULT_PROTAGONIST) =>\n"
        + "  CHAR_META[LEGACY_CHARACTERS[id] ?? id]\n"
        + "  ?? CHAR_META[LEGACY_CHARACTERS[fallbackId] ?? fallbackId]\n"
        + "  ?? CHAR_META[DEFAULT_PROTAGONIST];\n"
    )


def render_prefs_schema(man, pals):
    scenes = [
        {
            "id": sc["id"],
            "name": sc["zh"],
            "en": sc["en"],
            "bg": pals[sc["id"]]["bgSwatch"],
            "accent": sc["accent"],
            "frame": sc["frame"],
        }
        for sc in man["scenes"]
    ]
    legacy_scenes = collect_legacy_scenes(man)
    groups = [
        {
            "id": g["id"],
            "en": g["en"],
            "zh": g["zh"],
            "color": g["color"],
            "descEn": g["descEn"],
            "descZh": g["descZh"],
        }
        for g in man["groups"]
    ]
    roster = [
        {
            "id": c["id"],
            "group": c["group"],
            "name": c["name"],
            "zh": c["zh"],
            "role": c["role"],
            "zhRole": c["zhRole"],
            "color": c["color"],
            "cry": c["cry"],
            "special": c["special"]["name"],
        }
        for c in man["characters"]
    ]
    ps = man["prefsSchema"]
    theme_ver = man.get("themeVersion", "1.0.0")
    theme_repo = man.get("repo", "cainevoss/herdr-usagi")
    return (
        HEADER
        + f"export const THEME_VERSION = {js_str(theme_ver)};\n"
        + f"export const THEME_REPO = {js_str(theme_repo)};\n"
        + f"export const SCENE_LIST = Object.freeze({json.dumps(scenes, ensure_ascii=False, indent=2)});\n"
        + f"export const LEGACY_SCENES = Object.freeze({json.dumps(legacy_scenes, ensure_ascii=False)});\n"
        + f"export const VALID_LANGS = Object.freeze({json.dumps(ps['validLangs'], ensure_ascii=False)});\n"
        + f"export const VALID_QUOTA_DISPLAY_MODES = Object.freeze({json.dumps(ps['validQuotaDisplayModes'], ensure_ascii=False)});\n"
        + f"export const BG_BLUR_RANGE = Object.freeze({json.dumps(ps['bgBlurRange'], ensure_ascii=False)});\n"
        + f"export const QUOTA_PROVIDER_KEYS = Object.freeze({json.dumps(ps['quotaProviderKeys'], ensure_ascii=False)});\n"
        + f"export const HISTORY_TAB_KEYS = Object.freeze({json.dumps(ps['historyTabKeys'], ensure_ascii=False)});\n"
        + f"export const DEFAULT_PREFS = Object.freeze({json.dumps(ps['defaults'], ensure_ascii=False, indent=2)});\n"
        + f"export const GROUPS = Object.freeze({json.dumps(groups, ensure_ascii=False, indent=2)});\n"
        + f"export const ROSTER_META = Object.freeze({json.dumps(roster, ensure_ascii=False, indent=2)});\n"
        + f"export const LEGACY_CHARACTERS = Object.freeze({json.dumps(man.get('legacyCharacters', {}), ensure_ascii=False)});\n"
        + "const VALID_SCENE_SET = new Set(SCENE_LIST.map((s) => s.id));\n"
        + "const VALID_LANG_SET = new Set(VALID_LANGS);\n"
        + "const VALID_QUOTA_MODE_SET = new Set(VALID_QUOTA_DISPLAY_MODES);\n"
        + "const VALID_CHAR_SET = new Set(ROSTER_META.map((c) => c.id));\n"
        + 'const LEGACY_BLUR_PCT = Object.freeze({ off: 0, soft: 35, strong: 80 });\n'
        + "export function normalizeProtagonist(raw) {\n"
        + '  const clean = typeof raw === "string" ? raw.trim().toLowerCase() : "";\n'
        + "  const mapped = LEGACY_CHARACTERS[clean] ?? clean;\n"
        + "  return VALID_CHAR_SET.has(mapped) ? mapped : DEFAULT_PREFS.protagonist;\n"
        + "}\n"
        + "export function normalizeBgBlur(raw) {\n"
        + '  if (typeof raw === "string") {\n'
        + "    const clean = raw.trim().toLowerCase();\n"
        + "    if (clean in LEGACY_BLUR_PCT) return LEGACY_BLUR_PCT[clean];\n"
        + '    if (!clean) return DEFAULT_PREFS.bgBlur;\n'
        + "    raw = Number(clean);\n"
        + "  }\n"
        + '  if (typeof raw !== "number" || !Number.isFinite(raw)) return DEFAULT_PREFS.bgBlur;\n'
        + "  return Math.max(BG_BLUR_RANGE.min, Math.min(BG_BLUR_RANGE.max, Math.round(raw)));\n"
        + "}\n"
        + "export function normalizeQuotaDisplayMode(raw) {\n"
        + '  const clean = typeof raw === "string" ? raw.trim().toLowerCase() : "";\n'
        + "  return VALID_QUOTA_MODE_SET.has(clean) ? clean : DEFAULT_PREFS.quotaDisplayMode;\n"
        + "}\n"
        + "export function normalizeQuotaProviders(raw) {\n"
        + '  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};\n'
        + "  const out = {};\n"
        + "  for (const k of QUOTA_PROVIDER_KEYS) {\n"
        + '    out[k] = typeof src[k] === "boolean" ? src[k] : DEFAULT_PREFS.quotaProviders[k];\n'
        + "  }\n"
        + "  return out;\n"
        + "}\n"
        + "export function normalizePrefs(raw) {\n"
        + '  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};\n'
        + '  const bool = (k) => (typeof src[k] === "boolean" ? src[k] : DEFAULT_PREFS[k]);\n'
        + '  const mappedScene = typeof src.scene === "string" ? (LEGACY_SCENES[src.scene] ?? src.scene) : null;\n'
        + "  const scene = mappedScene && VALID_SCENE_SET.has(mappedScene) ? mappedScene : null;\n"
        + '  const lang = typeof src.lang === "string" && VALID_LANG_SET.has(src.lang) ? src.lang : DEFAULT_PREFS.lang;\n'
        + "  const protagonist = normalizeProtagonist(src.protagonist);\n"
        + "  const bgBlur = normalizeBgBlur(src.bgBlur);\n"
        + "  const quotaDisplayMode = normalizeQuotaDisplayMode(src.quotaDisplayMode);\n"
        + "  const quotaProviders = normalizeQuotaProviders(src.quotaProviders);\n"
        + "  return {\n"
        + "    lang,\n"
        + "    protagonist,\n"
        + '    quotaPanel: bool("quotaPanel"),\n'
        + "    quotaDisplayMode,\n"
        + "    quotaProviders,\n"
        + '    historyMenu: bool("historyMenu"),\n'
        + '    historyFoldButton: bool("historyFoldButton"),\n'
        + '    herdrTab: bool("herdrTab"),\n'
        + '    claudeTab: bool("claudeTab"),\n'
        + '    codexTab: bool("codexTab"),\n'
        + '    antigravityTab: bool("antigravityTab"),\n'
        + '    hermesTab: bool("hermesTab"),\n'
        + '    piTab: bool("piTab"),\n'
        + '    opencodeTab: bool("opencodeTab"),\n'
        + '    geminiTab: bool("geminiTab"),\n'
        + '    kimiTab: bool("kimiTab"),\n'
        + '    copilotTab: bool("copilotTab"),\n'
        + '    hooksTab: bool("hooksTab"),\n'
        + '    hookEffects: bool("hookEffects"),\n'
        + '    hermesLogPreviews: bool("hermesLogPreviews"),\n'
        + '    hookStageCutin: bool("hookStageCutin"),\n'
        + '    hookPaneFlash: bool("hookPaneFlash"),\n'
        + '    normalFont: bool("normalFont"),\n'
        + "    scene,\n"
        + "    bgBlur,\n"
        + "  };\n"
        + "}\n"
        + "export function hasBottomPanel(raw) {\n"
        + "  const p = normalizePrefs(raw);\n"
        + "  return Boolean(p.quotaPanel || p.historyMenu || p.hooksTab);\n"
        + "}\n"
    )


def render_version_json(man):
    payload = {
        "version": man.get("themeVersion", "1.0.0"),
        "repo": man.get("repo", "cainevoss/herdr-usagi"),
        "branch": "main",
        "notes": man.get("releaseNotes", {}),
    }
    return json.dumps(payload, ensure_ascii=False, indent=2) + "\n"


def build_targets():
    man = load_manifest()
    pals = compute_all_palettes(man)
    manifest_data = render_manifest_data(man)
    prefs_schema = render_prefs_schema(man, pals)

    party_lib_path = os.path.join(REPO_ROOT, "mods", "usagi-party", "lib.js")
    with open(party_lib_path, "r", encoding="utf-8") as fh:
        party_lib = fh.read()

    targets = {
        "version.json": render_version_json(man),
        "mods/usagi-chrome/scenes.js": render_chrome_scenes(man, pals),
        "mods/usagi-party/manifest-data.js": manifest_data,
        "mods/usagi-pane/manifest-data.js": manifest_data,
        "mods/usagi-tabs/manifest-data.js": manifest_data,
        "mods/usagi-chronicle/manifest-data.js": manifest_data,
        "mods/usagi-pane/lib.js": party_lib,
        "mods/usagi-tabs/lib.js": party_lib,
        "mods/usagi-chronicle/lib.js": party_lib,
        "mods/usagi-help/party.js": render_help_party(man, party_lib),
        "mods/usagi-hooks/roster-data.js": render_hooks_roster(man),
        "mods/usagi-settings/prefs-schema.js": prefs_schema,
        "mods/usagi-hooks/prefs-schema.js": prefs_schema,
    }
    return targets


def main():
    ap = argparse.ArgumentParser()
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = ap.parse_args()

    targets = build_targets()
    drifted = []
    for rel, content in sorted(targets.items()):
        full = os.path.join(REPO_ROOT, rel)
        existing = None
        if os.path.exists(full):
            with open(full, "r", encoding="utf-8") as fh:
                existing = fh.read()
        if existing != content:
            drifted.append(rel)
            if args.write:
                os.makedirs(os.path.dirname(full), exist_ok=True)
                with open(full, "w", encoding="utf-8", newline="\n") as fh:
                    fh.write(content)
                print(f"wrote  {rel}")
        else:
            if args.write:
                print(f"ok     {rel}")

    if args.check:
        if drifted:
            print("DRIFT DETECTED (run `python3 tools/sync_theme.py --write`):", file=sys.stderr)
            for rel in drifted:
                print(f"  - {rel}", file=sys.stderr)
            return 1
        print(f"ALL {len(targets)} SYNCED MOD FILES MATCH MANIFEST")
    return 0


if __name__ == "__main__":
    sys.exit(main())
