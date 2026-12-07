#!/usr/bin/env python3
"""Zero-dependency cross-platform version checker & atomic hot-updater for herdr-usagi.

Supports macOS, Linux, and Windows using only the Python 3 standard library.
Validates downloaded archives and JSON files completely inside a temporary staging
directory before atomically replacing target files via `os.replace` (`mod.json` first,
`usagi-settings` last), while preserving user preferences, custom keybindings,
party assignments (`jobs.json`), cached blurred wallpapers, and active scene colors.
"""
from __future__ import annotations

import argparse
import errno
import json
import os
import re
import shutil
import ssl
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

DEFAULT_REPO = "cainevoss/herdr-usagi"
DEFAULT_VERSION_URLS = (
    f"https://raw.githubusercontent.com/{DEFAULT_REPO}/main/version.json",
    f"https://api.github.com/repos/{DEFAULT_REPO}/contents/version.json?ref=main",
)
DEFAULT_ARCHIVE_URLS = (
    f"https://codeload.github.com/{DEFAULT_REPO}/zip/refs/heads/main",
    f"https://github.com/{DEFAULT_REPO}/archive/refs/heads/main.zip",
)
USER_AGENT = "herdr-usagi-updater/1.2"
SSL_CA_FALLBACKS = (
    "/etc/ssl/cert.pem",
    "/etc/ssl/certs/ca-certificates.crt",
    "/etc/pki/tls/certs/ca-bundle.crt",
    "/etc/ssl/ca-bundle.pem",
)
PRESERVED_MOD_FILES = frozenset({"gpui-kit.d.ts", "herdr.d.ts", "jobs.json", "places.json", ".DS_Store"})
LEGACY_KEY_UPGRADES = {
    ("layout:usagi-pixel", "cmd-w"): frozenset({"mod.open:close-session", "tab.close"}),
}
RETIRED_KEY_ACTIONS = frozenset({
    "usagi-pane.split-right",
    "usagi-pane.split-down",
    "usagi-pane.toggle-collapse",
    "usagi-pane.expand-collapsed",
})
SEMVER_RE = re.compile(r"^\s*v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?\s*$")


def parse_semver(raw: str) -> tuple[int, int, int]:
    if not isinstance(raw, str):
        return (0, 0, 0)
    m = SEMVER_RE.match(raw)
    if not m:
        nums = [int(x) for x in re.findall(r"\d+", raw)[:3]]
        while len(nums) < 3:
            nums.append(0)
        return (nums[0], nums[1], nums[2])
    return (int(m.group(1)), int(m.group(2)), int(m.group(3)))


def clean_version_str(raw: str) -> str:
    v = str(raw or "").strip()
    return v[1:] if v.lower().startswith("v") else v


def is_newer_version(candidate: str, current: str) -> bool:
    return parse_semver(candidate) > parse_semver(current)


def ordered_mod_names(names: list[str]) -> list[str]:
    unique = sorted(set(names))
    if "usagi-settings" in unique:
        unique.remove("usagi-settings")
        unique.append("usagi-settings")
    return unique


def _open_url_bytes(url: str, timeout: float = 15.0) -> bytes:
    headers = {"User-Agent": USER_AGENT}
    if "api.github.com/" in url:
        headers["Accept"] = "application/vnd.github.raw+json"
    req = urllib.request.Request(url, headers=headers)
    if url.startswith("file:"):
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read()
    try:
        ctx = ssl.create_default_context()
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            return resp.read()
    except urllib.error.URLError as exc:
        if isinstance(getattr(exc, "reason", None), ssl.SSLCertVerificationError):
            for ca_path in SSL_CA_FALLBACKS:
                if not os.path.exists(ca_path):
                    continue
                try:
                    ctx_ca = ssl.create_default_context(cafile=ca_path)
                    with urllib.request.urlopen(req, timeout=timeout, context=ctx_ca) as resp:
                        return resp.read()
                except (urllib.error.URLError, ssl.SSLError, OSError):
                    continue
        raise


def fetch_first_ok(urls: tuple[str, ...], timeout: float = 15.0) -> bytes:
    last_err = None
    for url in urls:
        try:
            return _open_url_bytes(url, timeout=timeout)
        except Exception as exc:  # noqa: BLE001
            last_err = exc
    raise RuntimeError(str(last_err or "download failed"))


def detect_installed_version(app_home: Path, cli_version: str | None) -> str:
    if cli_version and clean_version_str(cli_version):
        return clean_version_str(cli_version)
    stamp = app_home / "usagi-version.json"
    if stamp.is_file():
        try:
            data = json.loads(stamp.read_text(encoding="utf-8"))
            if data.get("version"):
                return clean_version_str(data["version"])
        except Exception:  # noqa: BLE001
            pass
    schema = app_home / "mods" / "usagi-settings" / "prefs-schema.js"
    if schema.is_file():
        try:
            text = schema.read_text(encoding="utf-8")
            m = re.search(r'THEME_VERSION\s*=\s*"([^"]+)"', text)
            if m:
                return clean_version_str(m.group(1))
        except Exception:  # noqa: BLE001
            pass
    return "1.0.0"


def _replace_with_retry(src_path: Path, dst_path: Path, retries: int = 6, delay: float = 0.05) -> None:
    for attempt in range(retries):
        try:
            os.replace(str(src_path), str(dst_path))
            return
        except OSError as exc:
            retryable = isinstance(exc, PermissionError) or exc.errno in (errno.EACCES, errno.EBUSY)
            if not retryable or attempt + 1 >= retries:
                raise
            time.sleep(delay * (attempt + 1))


def _rewrite_in_place(dst: Path, data: bytes, retries: int = 3, delay: float = 0.04) -> None:
    for attempt in range(retries):
        try:
            with open(dst, "r+b") as fh:
                fh.seek(0)
                fh.write(data)
                fh.truncate()
                fh.flush()
            return
        except OSError as exc:
            retryable = isinstance(exc, PermissionError) or exc.errno in (errno.EACCES, errno.EBUSY)
            if not retryable or attempt + 1 >= retries:
                return
            time.sleep(delay * (attempt + 1))


def atomic_write_bytes(dst: Path, data: bytes) -> bool:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.is_file():
        try:
            if dst.read_bytes() == data:
                if os.name != "nt" and (dst.stat().st_mode & 0o777) != 0o644:
                    try:
                        os.chmod(dst, 0o644)
                    except OSError:
                        pass
                return False
        except OSError:
            pass

    fd, tmp_name = tempfile.mkstemp(prefix=".usagi-tmp-", dir=str(dst.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
            try:
                os.fsync(fh.fileno())
            except OSError:
                pass
        if os.name != "nt":
            try:
                os.chmod(tmp_path, 0o644)
            except OSError:
                pass
        _replace_with_retry(tmp_path, dst)
        # Emit an explicit non-hidden Modify(Data) write event on live-watched code/config/SVG files
        # so Herdr's file watcher (which ignores hidden `.usagi-tmp-*` paths) reloads every updated mod in place.
        if dst.suffix.lower() in {".js", ".mjs", ".json", ".svg"}:
            _rewrite_in_place(dst, data)
        return True
    except Exception:
        try:
            tmp_path.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def atomic_copy_file(src: Path, dst: Path) -> bool:
    return atomic_write_bytes(dst, src.read_bytes())


def touch_watched_file(dst: Path) -> None:
    if not dst.is_file():
        return
    try:
        data = dst.read_bytes()
    except OSError:
        return
    _rewrite_in_place(dst, data)


def load_legacy_scenes_from_pkg(pkg_root: Path) -> dict[str, str]:
    for rel in ("mods/usagi-chrome/scenes.js", "mods/usagi-settings/prefs-schema.js"):
        p = pkg_root / rel
        if not p.is_file():
            continue
        try:
            text = p.read_text(encoding="utf-8")
            m = re.search(r"export const LEGACY_SCENES = Object\.freeze\((\{.*?\})\);", text)
            if m:
                parsed = json.loads(m.group(1))
                if isinstance(parsed, dict):
                    return {str(k): str(v) for k, v in parsed.items()}
        except Exception:  # noqa: BLE001
            pass
    return {}


def safe_extract_zip(zip_bytes: bytes, dest_dir: Path) -> Path:
    dest_real = os.path.realpath(str(dest_dir))
    with zipfile.ZipFile(io_bytes(zip_bytes)) as zf:
        for member in zf.infolist():
            norm_name = member.filename.replace("\\", "/")
            if norm_name.startswith("/") or ".." in norm_name.split("/"):
                raise ValueError(f"Refusing unsafe archive path: {member.filename}")
            target = os.path.realpath(os.path.join(dest_real, norm_name))
            if os.path.commonpath([dest_real, target]) != dest_real:
                raise ValueError(f"Archive path escapes staging root: {member.filename}")
        zf.extractall(dest_real)

    candidates = [dest_dir] + [p for p in dest_dir.iterdir() if p.is_dir()]
    for cand in candidates:
        if (cand / "layouts" / "usagi-pixel.json").is_file() and (cand / "mods" / "usagi-pane" / "mod.json").is_file():
            return cand
    raise RuntimeError("Archive does not contain a valid herdr-usagi release tree")


def io_bytes(raw: bytes):
    import io

    return io.BytesIO(raw)


def validate_release_tree(pkg_root: Path) -> dict:
    required_files = [
        pkg_root / "layouts" / "usagi-pixel.json",
        pkg_root / "themes" / "usagi-pixel.json",
        pkg_root / "mods" / "usagi-pane" / "mod.json",
        pkg_root / "mods" / "usagi-settings" / "mod.json",
    ]
    for req in required_files:
        if not req.is_file():
            raise RuntimeError(f"Missing required file in release archive: {req.name}")

    for folder_name in ("layouts", "themes", "mods"):
        for json_file in (pkg_root / folder_name).rglob("*.json"):
            json.loads(json_file.read_text(encoding="utf-8"))

    for top_json in ("version.json", "keys.json"):
        p = pkg_root / top_json
        if p.is_file():
            json.loads(p.read_text(encoding="utf-8"))

    ver_path = pkg_root / "version.json"
    if ver_path.is_file():
        return json.loads(ver_path.read_text(encoding="utf-8"))
    return {"version": "1.0.0", "notes": {}}


def merge_layout_preserving_look(
    src_layout_path: Path,
    dst_layout_path: Path,
    valid_bg_names: set[str] | None = None,
    legacy_scenes: dict[str, str] | None = None,
    app_home: Path | None = None,
) -> bytes:
    incoming = json.loads(src_layout_path.read_text(encoding="utf-8"))
    if dst_layout_path.is_file():
        try:
            existing = json.loads(dst_layout_path.read_text(encoding="utf-8"))
            if isinstance(existing, dict):
                bg = existing.get("background")
                if isinstance(bg, dict) and isinstance(bg.get("image"), str) and "usagi-pixel-" in bg["image"]:
                    img = bg["image"]
                    img_norm = img.replace("\\", "/")
                    rewritten = None
                    if valid_bg_names:
                        m = re.match(
                            r"^backgrounds/(?:(\.usagi-blur|blur)/)?usagi-pixel-([a-z-]+?)(?:-b\d{1,3}|-(?:soft|strong))?\.(?:png|jpg)$",
                            img_norm,
                        )
                        if m:
                            subdir, sid = m.group(1), m.group(2)
                            mapped = (legacy_scenes or {}).get(sid, sid)
                            crisp_name = f"usagi-pixel-{mapped}.png"
                            missing_on_disk = app_home is not None and not (app_home / Path(*img_norm.split("/"))).is_file()
                            if mapped != sid or (subdir is not None and missing_on_disk) or f"usagi-pixel-{sid}.png" not in valid_bg_names:
                                if crisp_name in valid_bg_names:
                                    rewritten = {**bg, "image": f"backgrounds/{crisp_name}"}
                                else:
                                    rewritten = incoming.get("background")
                            elif img != img_norm:
                                rewritten = {**bg, "image": img_norm}
                    incoming["background"] = rewritten if rewritten is not None else bg
                cols = existing.get("colors")
                if isinstance(cols, dict) and cols.get("accent") and cols.get("background"):
                    incoming["colors"] = cols
                ui_font = existing.get("ui_font")
                if isinstance(ui_font, str) and ui_font.strip():
                    incoming["ui_font"] = ui_font
        except Exception:  # noqa: BLE001
            pass
    return (json.dumps(incoming, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def merge_keys_preserving_user(pkg_keys_path: Path, dst_keys_path: Path) -> bytes | None:
    if not pkg_keys_path.is_file():
        return None
    incoming = json.loads(pkg_keys_path.read_text(encoding="utf-8"))
    existing = {}
    if dst_keys_path.is_file():
        try:
            parsed = json.loads(dst_keys_path.read_text(encoding="utf-8"))
            if isinstance(parsed, dict):
                existing = parsed
        except Exception:  # noqa: BLE001
            return None
    merged = dict(existing)
    for section, bindings in incoming.items():
        if not isinstance(bindings, dict):
            continue
        cur_sec = merged.get(section)
        next_sec = {
            k: v
            for k, v in (cur_sec.items() if isinstance(cur_sec, dict) else ())
            if k in bindings or v not in RETIRED_KEY_ACTIONS
        }
        for chord, action in bindings.items():
            upgradable = LEGACY_KEY_UPGRADES.get((section, chord), frozenset())
            if chord not in next_sec or next_sec[chord] in upgradable:
                next_sec[chord] = action
        merged[section] = next_sec
    return (json.dumps(merged, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def sync_mod_dir(src_mod: Path, dst_mod: Path) -> None:
    dst_mod.mkdir(parents=True, exist_ok=True)
    changed = False
    # CRITICAL Herdr rule: write `mod.json` FIRST so `"place": "none"` is registered before any main.js watch triggers!
    mod_json = src_mod / "mod.json"
    if mod_json.is_file():
        changed = atomic_copy_file(mod_json, dst_mod / "mod.json") or changed

    expected_rel: set[str] = set()
    main_js: Path | None = None
    for item in sorted(src_mod.rglob("*")):
        if item.is_dir():
            continue
        if "__pycache__" in item.parts or item.suffix == ".pyc" or item.name.endswith(".test.mjs") or item.name.endswith("_test.py"):
            continue
        rel = item.relative_to(src_mod).as_posix()
        expected_rel.add(rel)
        if rel == "mod.json":
            continue
        if rel == "main.js":
            main_js = item
            continue
        changed = atomic_copy_file(item, dst_mod / rel) or changed

    # Prune deleted files ONLY inside `usagi-*` mods while preserving runtime state (`jobs.json`, `places.json`, `.d.ts`).
    if src_mod.name.startswith("usagi-"):
        for existing in sorted(dst_mod.rglob("*"), reverse=True):
            if existing.is_file():
                rel = existing.relative_to(dst_mod).as_posix()
                if existing.name in PRESERVED_MOD_FILES or "__pycache__" in existing.parts:
                    continue
                if rel not in expected_rel:
                    try:
                        existing.unlink()
                        changed = True
                    except OSError:
                        pass
            elif existing.is_dir():
                try:
                    if not any(existing.iterdir()):
                        existing.rmdir()
                except OSError:
                    pass

    if main_js is not None:
        main_changed = atomic_copy_file(main_js, dst_mod / "main.js")
        # If only helper/data/art submodules changed (e.g. scenes.js, manifest-data.js, stage.js),
        # touch main.js with a non-hidden Modify(Data) write so Herdr always hot-reloads the mod.
        if changed and not main_changed:
            touch_watched_file(dst_mod / "main.js")


def run_check(app_home: Path, current_version: str, version_url: str | None) -> dict:
    urls = (version_url,) if version_url else DEFAULT_VERSION_URLS
    raw = fetch_first_ok(urls, timeout=10.0)
    meta = json.loads(raw.decode("utf-8"))
    if not isinstance(meta, dict) or not meta.get("version"):
        raise RuntimeError("Invalid version.json response")
    latest = clean_version_str(meta["version"])
    cur = clean_version_str(current_version)
    return {
        "ok": True,
        "currentVersion": cur,
        "latestVersion": latest,
        "hasUpdate": is_newer_version(latest, cur),
        "notes": meta.get("notes") if isinstance(meta.get("notes"), dict) else {},
        "checkedAt": int(time.time() * 1000),
    }


def run_apply(app_home: Path, current_version: str, archive_url: str | None) -> dict:
    urls = (archive_url,) if archive_url else DEFAULT_ARCHIVE_URLS
    zip_bytes = fetch_first_ok(urls, timeout=45.0)
    staging_dir = Path(tempfile.mkdtemp(prefix="usagi-upd-stage-"))
    try:
        pkg_root = safe_extract_zip(zip_bytes, staging_dir)
        ver_meta = validate_release_tree(pkg_root)
        new_ver = clean_version_str(ver_meta.get("version") or current_version)

        # 1. Themes & crisp backgrounds (prune retired usagi-pixel-*.png and clear stale .usagi-blur/ on bg update)
        if (pkg_root / "themes").is_dir():
            for f in (pkg_root / "themes").iterdir():
                if f.is_file():
                    atomic_copy_file(f, app_home / "themes" / f.name)
        valid_bg_names: set[str] = set()
        bg_changed = False
        bg_dst = app_home / "backgrounds"
        if (pkg_root / "backgrounds").is_dir():
            for f in (pkg_root / "backgrounds").iterdir():
                if f.is_file():
                    valid_bg_names.add(f.name)
                    bg_changed = atomic_copy_file(f, bg_dst / f.name) or bg_changed
        if valid_bg_names and bg_dst.is_dir():
            for existing_bg in bg_dst.glob("usagi-pixel-*.png"):
                if existing_bg.is_file() and existing_bg.name not in valid_bg_names:
                    try:
                        existing_bg.unlink()
                        bg_changed = True
                    except OSError:
                        pass
            if bg_changed:
                blur_dir = bg_dst / ".usagi-blur"
                if blur_dir.is_dir():
                    for cached in blur_dir.glob("*.png"):
                        try:
                            cached.unlink()
                        except OSError:
                            pass
                legacy_blur = bg_dst / "blur"
                if legacy_blur.is_dir():
                    shutil.rmtree(legacy_blur, ignore_errors=True)

        # 2. Layouts (preserving active scene/blur/ui_font in `usagi-pixel.json`, remapping retired/purged scenes)
        legacy_scenes = load_legacy_scenes_from_pkg(pkg_root)
        if (pkg_root / "layouts").is_dir():
            for f in (pkg_root / "layouts").iterdir():
                if not f.is_file():
                    continue
                dst_l = app_home / "layouts" / f.name
                if f.name == "usagi-pixel.json":
                    atomic_write_bytes(
                        dst_l,
                        merge_layout_preserving_look(
                            f,
                            dst_l,
                            valid_bg_names=valid_bg_names,
                            legacy_scenes=legacy_scenes,
                            app_home=app_home,
                        ),
                    )
                else:
                    atomic_copy_file(f, dst_l)

        # 3. Non-destructive `keys.json` merge
        merged_keys = merge_keys_preserving_user(pkg_root / "keys.json", app_home / "keys.json")
        if merged_keys is not None:
            atomic_write_bytes(app_home / "keys.json", merged_keys)

        # 4. Mods (`mod.json` first for every mod; `usagi-settings` updated LAST!)
        mods_src = pkg_root / "mods"
        mod_dirs = [d.name for d in mods_src.iterdir() if d.is_dir()]
        ordered = ordered_mod_names(mod_dirs)
        for mod_name in ordered:
            sync_mod_dir(mods_src / mod_name, app_home / "mods" / mod_name)

        # 5. Record installed version stamp
        stamp = {
            "version": new_ver,
            "previousVersion": clean_version_str(current_version),
            "updatedAt": int(time.time() * 1000),
            "notes": ver_meta.get("notes") if isinstance(ver_meta.get("notes"), dict) else {},
        }
        atomic_write_bytes(app_home / "usagi-version.json", (json.dumps(stamp, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
        return {
            "ok": True,
            "previousVersion": clean_version_str(current_version),
            "installedVersion": new_ver,
            "modsUpdated": len(ordered),
            "notes": stamp["notes"],
            "updatedAt": stamp["updatedAt"],
        }
    finally:
        shutil.rmtree(staging_dir, ignore_errors=True)


def main() -> int:
    ap = argparse.ArgumentParser(description="Herdr Usagi version checker and atomic hot updater")
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--apply", action="store_true")
    ap.add_argument("--app-home", required=True)
    ap.add_argument("--current-version", default=None)
    ap.add_argument("--version-url", default=None)
    ap.add_argument("--archive-url", default=None)
    args = ap.parse_args()

    app_home = Path(os.path.expanduser(args.app_home)).resolve()
    cur_ver = detect_installed_version(app_home, args.current_version)
    try:
        if args.check:
            res = run_check(app_home, cur_ver, args.version_url)
        else:
            res = run_apply(app_home, cur_ver, args.archive_url)
    except Exception as exc:  # noqa: BLE001
        res = {
            "ok": False,
            "currentVersion": cur_ver,
            "error": str(exc),
        }
    sys.stdout.write(json.dumps(res, ensure_ascii=False) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
