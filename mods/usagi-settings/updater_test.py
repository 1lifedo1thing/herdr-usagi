#!/usr/bin/env python3
"""Unit and integration tests for mods/usagi-settings/updater.py."""
import io
import json
import os
import ssl
import subprocess
import sys
import tempfile
import unittest
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import updater  # noqa: E402


def build_release_zip(zip_path: Path, version: str = "1.2.0", corrupt_json: bool = False, zip_slip: bool = False) -> None:
    root = f"herdr-usagi-{version}"
    files = {
        f"{root}/version.json": json.dumps({
            "version": version,
            "repo": "cainevoss/herdr-usagi",
            "branch": "main",
            "notes": {"en": f"Release {version}", "zh": f"版本 {version}"},
        }),
        f"{root}/keys.json": json.dumps({
            "layout:usagi-pixel": {
                "cmd-w": "usagi-pane.close-session",
                "cmd-shift-w": "usagi-pane.close-pane",
                "ctrl-shift-u": "mod.open:usagi-settings",
            },
            "mod:usagi-settings": {"cmd-w": "overlay.close"},
            "terminal": {"ctrl-v": "smart-paste.paste"},
        }),
        f"{root}/layouts/usagi-pixel.json": "{bad" if corrupt_json else json.dumps({
            "id": "root",
            "type": "row",
            "children": [],
            "background": {"image": "backgrounds/usagi-pixel-starry-meadow.png", "fit": "cover"},
            "theme": "usagi-pixel",
            "colors": {"accent": "#ffe066", "background": "#0d142ec4"},
            "ui_font": "Galmuri11",
        }),
        f"{root}/layouts/usagi-pixel.png": b"PNG_PREVIEW",
        f"{root}/themes/usagi-pixel.json": json.dumps({"name": "usagi-pixel", "light": False, "colors": {"accent": "#ffe066"}}),
        f"{root}/backgrounds/usagi-pixel-starry-meadow.png": b"BG_STARRY",
        f"{root}/mods/usagi-pane/mod.json": json.dumps({"place": "none"}),
        f"{root}/mods/usagi-pane/main.js": f"// usagi-pane {version}\n",
        f"{root}/mods/usagi-party/mod.json": json.dumps({"place": "none"}),
        f"{root}/mods/usagi-party/main.js": f"// usagi-party {version}\n",
        f"{root}/mods/usagi-settings/mod.json": json.dumps({"place": "none"}),
        f"{root}/mods/usagi-settings/main.js": f"// usagi-settings {version}\n",
        f"{root}/mods/smart-paste/mod.json": json.dumps({"place": "none"}),
        f"{root}/mods/smart-paste/main.js": "// smart-paste\n",
    }
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel, content in files.items():
            data = content.encode("utf-8") if isinstance(content, str) else content
            zf.writestr(rel, data)
        if zip_slip:
            zf.writestr(f"{root}/../../escaped.txt", b"evil")


class UpdaterTests(unittest.TestCase):
    def test_semver_comparison(self):
        self.assertEqual(updater.parse_semver("v1.2.0"), (1, 2, 0))
        self.assertEqual(updater.parse_semver("1.10.3"), (1, 10, 3))
        self.assertTrue(updater.is_newer_version("1.2.0", "1.1.0"))
        self.assertTrue(updater.is_newer_version("1.10.0", "1.2.0"))
        self.assertFalse(updater.is_newer_version("1.2.0", "1.2.0"))
        self.assertFalse(updater.is_newer_version("1.1.9", "1.2.0"))

    def test_check_cli_detects_update_and_up_to_date(self):
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            app_home = tdir / "herdr-app"
            app_home.mkdir()
            ver_file = tdir / "version.json"
            ver_file.write_text(json.dumps({
                "version": "1.2.0",
                "notes": {"en": "New features", "zh": "新特性"},
            }), encoding="utf-8")
            url = ver_file.as_uri()

            proc = subprocess.run(
                [sys.executable, str(HERE / "updater.py"), "--check", "--app-home", str(app_home), "--current-version", "1.1.0", "--version-url", url],
                capture_output=True, text=True, check=True,
            )
            out = json.loads(proc.stdout)
            self.assertTrue(out["ok"])
            self.assertTrue(out["hasUpdate"])
            self.assertEqual(out["currentVersion"], "1.1.0")
            self.assertEqual(out["latestVersion"], "1.2.0")
            self.assertEqual(out["notes"]["zh"], "新特性")

            proc_same = subprocess.run(
                [sys.executable, str(HERE / "updater.py"), "--check", "--app-home", str(app_home), "--current-version", "1.2.0", "--version-url", url],
                capture_output=True, text=True, check=True,
            )
            out_same = json.loads(proc_same.stdout)
            self.assertTrue(out_same["ok"])
            self.assertFalse(out_same["hasUpdate"])

            missing_url = (tdir / "nonexistent.json").as_uri()
            proc_err = subprocess.run(
                [sys.executable, str(HERE / "updater.py"), "--check", "--app-home", str(app_home), "--current-version", "1.1.0", "--version-url", missing_url],
                capture_output=True, text=True, check=True,
            )
            out_err = json.loads(proc_err.stdout)
            self.assertFalse(out_err["ok"])
            self.assertTrue(bool(out_err.get("error")))

    def test_apply_preserves_user_state_prunes_stale_usagi_files_and_updates_settings_last(self):
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            app_home = tdir / "herdr-app"
            (app_home / "layouts").mkdir(parents=True)
            (app_home / "themes").mkdir(parents=True)
            (app_home / "backgrounds").mkdir(parents=True)
            (app_home / "mods" / "usagi-pane").mkdir(parents=True)
            (app_home / "mods" / "usagi-party").mkdir(parents=True)
            (app_home / "mods" / "usagi-settings").mkdir(parents=True)

            # Pre-existing user configs & runtime state that MUST survive untouched:
            (app_home / "settings.json").write_text('{"zoom": 1.1, "usagi": {"lang": "zh-CN", "bgBlur": 45}}\n', encoding="utf-8")
            (app_home / "AGENTS.local.md").write_text("# Custom user rules\n", encoding="utf-8")
            (app_home / "backgrounds" / ".usagi-blur-45-usagi-pixel-rou-ramen.png").write_bytes(b"BLURRED")
            (app_home / "mods" / "usagi-party" / "jobs.json").write_text('{"tab:1": "usagi"}\n', encoding="utf-8")
            (app_home / "mods" / "usagi-pane" / "gpui-kit.d.ts").write_text("// generated\n", encoding="utf-8")
            # Stale obsolete file inside `usagi-pane` that was deleted in 1.2.0 -> MUST be pruned!
            (app_home / "mods" / "usagi-pane" / "obsolete_v1.js").write_text("// old\n", encoding="utf-8")
            # Existing active scene/blur/normalFont in layouts/usagi-pixel.json -> MUST be preserved!
            (app_home / "layouts" / "usagi-pixel.json").write_text(json.dumps({
                "id": "root",
                "type": "row",
                "children": [],
                "background": {"image": "backgrounds/.usagi-blur-45-usagi-pixel-rou-ramen.png", "fit": "cover"},
                "theme": "usagi-pixel",
                "colors": {"accent": "#ffbe55", "background": "#43271bc4"},
                "ui_font": ".SystemUIFont",
            }), encoding="utf-8")
            # Existing keys.json with legacy cmd-w + retired split wrapper + user custom global binding + custom ctrl-shift-u override:
            (app_home / "keys.json").write_text(json.dumps({
                "global": {"cmd-k": "terminal.clear"},
                "layout:usagi-pixel": {
                    "cmd-w": "mod.open:close-session",
                    "cmd-d": "usagi-pane.split-right",
                    "ctrl-shift-u": "usagi-custom-open",
                },
            }), encoding="utf-8")

            zip_path = tdir / "release-1.2.0.zip"
            build_release_zip(zip_path, "1.2.0")

            order = updater.ordered_mod_names(["usagi-settings", "usagi-pane", "smart-paste", "usagi-party"])
            self.assertEqual(order[-1], "usagi-settings")

            proc = subprocess.run(
                [sys.executable, str(HERE / "updater.py"), "--apply", "--app-home", str(app_home), "--current-version", "1.1.0", "--archive-url", zip_path.as_uri()],
                capture_output=True, text=True, check=True,
            )
            out = json.loads(proc.stdout)
            self.assertTrue(out["ok"], out)
            self.assertEqual(out["installedVersion"], "1.2.0")

            # Verify preserved files:
            self.assertIn('"bgBlur": 45', (app_home / "settings.json").read_text(encoding="utf-8"))
            self.assertEqual((app_home / "AGENTS.local.md").read_text(encoding="utf-8"), "# Custom user rules\n")
            self.assertEqual((app_home / "backgrounds" / ".usagi-blur-45-usagi-pixel-rou-ramen.png").read_bytes(), b"BLURRED")
            self.assertEqual((app_home / "mods" / "usagi-party" / "jobs.json").read_text(encoding="utf-8"), '{"tab:1": "usagi"}\n')
            self.assertTrue((app_home / "mods" / "usagi-pane" / "gpui-kit.d.ts").exists())
            self.assertFalse((app_home / "mods" / "usagi-pane" / "obsolete_v1.js").exists())

            # Verify active background/colors/ui_font preserved in layouts/usagi-pixel.json:
            updated_layout = json.loads((app_home / "layouts" / "usagi-pixel.json").read_text(encoding="utf-8"))
            self.assertEqual(updated_layout["background"]["image"], "backgrounds/.usagi-blur-45-usagi-pixel-rou-ramen.png")
            self.assertEqual(updated_layout["colors"]["accent"], "#ffbe55")
            self.assertEqual(updated_layout["ui_font"], ".SystemUIFont")

            # Verify POSIX file permissions are normal world-readable 0o644 (never mkstemp's 0o600) and unchanged assets skip rewrite:
            if os.name != "nt":
                mode = (app_home / "mods" / "usagi-pane" / "main.js").stat().st_mode & 0o777
                self.assertEqual(mode, 0o644)
            bg_file = app_home / "backgrounds" / "usagi-pixel-starry-meadow.png"
            inode_before = bg_file.stat().st_ino
            subprocess.run(
                [sys.executable, str(HERE / "updater.py"), "--apply", "--app-home", str(app_home), "--current-version", "1.2.0", "--archive-url", zip_path.as_uri()],
                capture_output=True, text=True, check=True,
            )
            self.assertEqual(bg_file.stat().st_ino, inode_before)

            # Verify keys.json merged safely:
            merged_keys = json.loads((app_home / "keys.json").read_text(encoding="utf-8"))
            self.assertEqual(merged_keys["global"]["cmd-k"], "terminal.clear")
            self.assertEqual(merged_keys["layout:usagi-pixel"]["cmd-w"], "usagi-pane.close-session")
            self.assertEqual(merged_keys["layout:usagi-pixel"]["cmd-shift-w"], "usagi-pane.close-pane")
            self.assertNotIn("cmd-d", merged_keys["layout:usagi-pixel"])
            self.assertEqual(merged_keys["layout:usagi-pixel"]["ctrl-shift-u"], "usagi-custom-open")
            self.assertEqual(merged_keys["mod:usagi-settings"]["cmd-w"], "overlay.close")

    def test_apply_aborts_atomically_on_corrupt_json_or_zip_slip(self):
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            app_home = tdir / "herdr-app"
            (app_home / "mods" / "usagi-pane").mkdir(parents=True)
            sentinel = app_home / "mods" / "usagi-pane" / "main.js"
            sentinel.write_text("// untouched\n", encoding="utf-8")

            bad_zip = tdir / "corrupt.zip"
            build_release_zip(bad_zip, "1.2.0", corrupt_json=True)
            proc = subprocess.run(
                [sys.executable, str(HERE / "updater.py"), "--apply", "--app-home", str(app_home), "--current-version", "1.1.0", "--archive-url", bad_zip.as_uri()],
                capture_output=True, text=True, check=True,
            )
            out = json.loads(proc.stdout)
            self.assertFalse(out["ok"])
            self.assertEqual(sentinel.read_text(encoding="utf-8"), "// untouched\n")

            slip_zip = tdir / "slip.zip"
            build_release_zip(slip_zip, "1.2.0", zip_slip=True)
            proc_slip = subprocess.run(
                [sys.executable, str(HERE / "updater.py"), "--apply", "--app-home", str(app_home), "--current-version", "1.1.0", "--archive-url", slip_zip.as_uri()],
                capture_output=True, text=True, check=True,
            )
            out_slip = json.loads(proc_slip.stdout)
            self.assertFalse(out_slip["ok"])
            self.assertEqual(sentinel.read_text(encoding="utf-8"), "// untouched\n")

    def test_apply_prunes_retired_backgrounds_clears_blur_subdir_remaps_layout_preserves_places_and_touches_main_js(self):
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            app_home = tdir / "herdr-app"
            (app_home / "layouts").mkdir(parents=True)
            (app_home / "themes").mkdir(parents=True)
            (app_home / "backgrounds" / ".usagi-blur").mkdir(parents=True)
            (app_home / "backgrounds" / "blur").mkdir(parents=True)
            (app_home / "mods" / "usagi-chrome").mkdir(parents=True)
            (app_home / "mods" / "usagi-pane").mkdir(parents=True)
            (app_home / "mods" / "usagi-spaces").mkdir(parents=True)
            (app_home / "mods" / "usagi-settings").mkdir(parents=True)

            # Existing user files from v1.2.0:
            (app_home / "backgrounds" / "frieren-pixel-night.png").write_bytes(b"KEEP_FRIEREN")
            (app_home / "backgrounds" / "usagi-pixel-rou-ramen.png").write_bytes(b"RETIRED_BG")
            (app_home / "backgrounds" / "usagi-pixel-starry-meadow.png").write_bytes(b"OLD_STARRY")
            (app_home / "backgrounds" / ".usagi-blur" / "usagi-pixel-starry-meadow-b35.png").write_bytes(b"OLD_BLUR")
            (app_home / "backgrounds" / "blur" / "usagi-pixel-rou-ramen-soft.jpg").write_bytes(b"LEGACY_BLUR")
            (app_home / "mods" / "usagi-spaces" / "places.json").write_text('{"my-space":"cave"}\n', encoding="utf-8")
            (app_home / "mods" / "usagi-chrome" / "main.js").write_text("// unchanged main\n", encoding="utf-8")
            (app_home / "mods" / "usagi-chrome" / "scenes.js").write_text("// old scenes\n", encoding="utf-8")
            os.utime(app_home / "mods" / "usagi-chrome" / "main.js", (1_700_000_000, 1_700_000_000))
            (app_home / "layouts" / "usagi-pixel.json").write_text(json.dumps({
                "id": "root",
                "type": "row",
                "children": [],
                "background": {"image": "backgrounds/.usagi-blur/usagi-pixel-rou-ramen-b35.png", "fit": "cover"},
                "theme": "usagi-pixel",
                "colors": {"accent": "#ffbe55", "background": "#43271bc4"},
                "ui_font": "Galmuri11",
            }), encoding="utf-8")

            zip_path = tdir / "release-1.2.1.zip"
            root = "herdr-usagi-1.2.1"
            files = {
                f"{root}/version.json": json.dumps({"version": "1.2.1", "repo": "cainevoss/herdr-usagi", "branch": "main", "notes": {}}),
                f"{root}/layouts/usagi-pixel.json": json.dumps({
                    "id": "root", "type": "row", "children": [],
                    "background": {"image": "backgrounds/usagi-pixel-starry-meadow.png", "fit": "cover"},
                    "theme": "usagi-pixel", "colors": {"accent": "#ffe066", "background": "#0d142ec4"}, "ui_font": "Galmuri11",
                }),
                f"{root}/themes/usagi-pixel.json": json.dumps({"colors": {"accent": "#ffe066"}}),
                f"{root}/backgrounds/usagi-pixel-starry-meadow.png": b"NEW_STARRY_V2",
                f"{root}/backgrounds/usagi-pixel-autumn-camp.png": b"NEW_AUTUMN_CAMP",
                f"{root}/mods/usagi-chrome/mod.json": json.dumps({"place": "none"}),
                f"{root}/mods/usagi-chrome/main.js": "// unchanged main\n",
                f"{root}/mods/usagi-chrome/scenes.js": 'export const LEGACY_SCENES = Object.freeze({"rou-ramen": "autumn-camp"});\n',
                f"{root}/mods/usagi-pane/mod.json": json.dumps({"place": "none"}),
                f"{root}/mods/usagi-pane/main.js": "// pane\n",
                f"{root}/mods/usagi-spaces/mod.json": json.dumps({"place": "none"}),
                f"{root}/mods/usagi-spaces/main.js": "// spaces\n",
                f"{root}/mods/usagi-settings/mod.json": json.dumps({"place": "none"}),
                f"{root}/mods/usagi-settings/main.js": "// settings\n",
            }
            with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for rel, content in files.items():
                    zf.writestr(rel, content.encode("utf-8") if isinstance(content, str) else content)

            proc = subprocess.run(
                [sys.executable, str(HERE / "updater.py"), "--apply", "--app-home", str(app_home), "--current-version", "1.2.0", "--archive-url", zip_path.as_uri()],
                capture_output=True, text=True, check=True,
            )
            out = json.loads(proc.stdout)
            self.assertTrue(out["ok"], out)
            # Retired usagi-pixel-rou-ramen deleted, frieren-pixel-night untouched, blur caches cleared:
            self.assertFalse((app_home / "backgrounds" / "usagi-pixel-rou-ramen.png").exists())
            self.assertTrue((app_home / "backgrounds" / "usagi-pixel-autumn-camp.png").exists())
            self.assertEqual((app_home / "backgrounds" / "frieren-pixel-night.png").read_bytes(), b"KEEP_FRIEREN")
            self.assertEqual(list((app_home / "backgrounds" / ".usagi-blur").glob("*.png")), [])
            self.assertFalse((app_home / "backgrounds" / "blur").exists())
            # Layout remapped retired blur path -> crisp autumn-camp:
            updated_layout = json.loads((app_home / "layouts" / "usagi-pixel.json").read_text(encoding="utf-8"))
            self.assertEqual(updated_layout["background"]["image"], "backgrounds/usagi-pixel-autumn-camp.png")
            # places.json preserved:
            self.assertEqual((app_home / "mods" / "usagi-spaces" / "places.json").read_text(encoding="utf-8"), '{"my-space":"cave"}\n')
            # main.js touched even though its bytes did not change (because scenes.js changed):
            self.assertGreater((app_home / "mods" / "usagi-chrome" / "main.js").stat().st_mtime, 1_700_000_000)

    def test_cross_platform_wsl_dot_app_home_drvfs_chmod_windows_lock_retry_and_backslash_layout(self):
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            app_home = tdir / "herdr-app"
            (app_home / "layouts").mkdir(parents=True)
            (app_home / "themes").mkdir(parents=True)
            (app_home / "backgrounds").mkdir(parents=True)
            (app_home / "mods" / "usagi-pane").mkdir(parents=True)
            (app_home / "mods" / "usagi-settings").mkdir(parents=True)

            # Simulate a Windows user layout with backslash separators pointing at a retired scene:
            (app_home / "layouts" / "usagi-pixel.json").write_text(json.dumps({
                "id": "root",
                "type": "row",
                "children": [],
                "background": {"image": "backgrounds\\usagi-pixel-rou-ramen.png", "fit": "cover"},
                "theme": "usagi-pixel",
                "colors": {"accent": "#ffbe55", "background": "#43271bc4"},
                "ui_font": "Segoe UI",
            }), encoding="utf-8")

            zip_path = tdir / "release-1.2.1.zip"
            root = "herdr-usagi-1.2.1"
            files = {
                f"{root}/version.json": json.dumps({"version": "1.2.1", "repo": "cainevoss/herdr-usagi", "branch": "main", "notes": {}}),
                f"{root}/layouts/usagi-pixel.json": json.dumps({
                    "id": "root", "type": "row", "children": [],
                    "background": {"image": "backgrounds/usagi-pixel-starry-meadow.png", "fit": "cover"},
                    "theme": "usagi-pixel", "colors": {"accent": "#ffe066", "background": "#0d142ec4"}, "ui_font": "Galmuri11",
                }),
                f"{root}/themes/usagi-pixel.json": json.dumps({"colors": {"accent": "#ffe066"}}),
                f"{root}/backgrounds/usagi-pixel-starry-meadow.png": b"BG_STARRY",
                f"{root}/backgrounds/usagi-pixel-autumn-camp.png": b"BG_CAMP",
                f"{root}/mods/usagi-chrome/mod.json": json.dumps({"place": "none"}),
                f"{root}/mods/usagi-chrome/scenes.js": 'export const LEGACY_SCENES = Object.freeze({"rou-ramen": "autumn-camp"});\n',
                f"{root}/mods/usagi-pane/mod.json": json.dumps({"place": "none"}),
                f"{root}/mods/usagi-pane/main.js": "// pane\n",
                f"{root}/mods/usagi-settings/mod.json": json.dumps({"place": "none"}),
                f"{root}/mods/usagi-settings/main.js": "// settings\n",
            }
            with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for rel, content in files.items():
                    zf.writestr(rel, content.encode("utf-8") if isinstance(content, str) else content)

            # 1. WSL relative `--app-home .` with cwd=app_home remaps backslash layout path cleanly:
            proc = subprocess.run(
                [sys.executable, str(HERE / "updater.py"), "--apply", "--app-home", ".", "--current-version", "1.2.0", "--archive-url", zip_path.as_uri()],
                cwd=str(app_home), capture_output=True, text=True, check=True,
            )
            out = json.loads(proc.stdout)
            self.assertTrue(out["ok"], out)
            updated_layout = json.loads((app_home / "layouts" / "usagi-pixel.json").read_text(encoding="utf-8"))
            self.assertEqual(updated_layout["background"]["image"], "backgrounds/usagi-pixel-autumn-camp.png")
            self.assertEqual(updated_layout["ui_font"], "Segoe UI")

            # 2. WSL DrvFs chmod PermissionError and Windows transient os.replace PermissionError recover cleanly:
            target = app_home / "mods" / "usagi-pane" / "retry_probe.js"
            real_replace = os.replace
            attempts = {"replace": 0}

            def flaky_replace(src, dst):
                attempts["replace"] += 1
                if attempts["replace"] < 3:
                    raise PermissionError("simulated Windows Defender / Herdr lock")
                return real_replace(src, dst)

            with patch.object(updater.os, "chmod", side_effect=PermissionError("DrvFs chmod unsupported")), \
                 patch.object(updater.os, "replace", side_effect=flaky_replace), \
                 patch.object(updater.time, "sleep"):
                changed = updater.atomic_write_bytes(target, b"// retried ok\n")
            self.assertTrue(changed)
            self.assertEqual(attempts["replace"], 3)
            self.assertEqual(target.read_bytes(), b"// retried ok\n")
            # 3. Unchanged non-0o644 file on WSL DrvFs (where chmod raises PermissionError) MUST remain idempotent (return False):
            if os.name != "nt":
                os.chmod(target, 0o755)
            with patch.object(updater.os, "chmod", side_effect=PermissionError("DrvFs chmod unsupported")):
                unchanged = updater.atomic_write_bytes(target, b"// retried ok\n")
            self.assertFalse(unchanged)
            self.assertIn("/etc/ssl/certs/ca-certificates.crt", updater.SSL_CA_FALLBACKS)
            self.assertIn("/etc/pki/tls/certs/ca-bundle.crt", updater.SSL_CA_FALLBACKS)
            self.assertIn("/etc/ssl/ca-bundle.pem", updater.SSL_CA_FALLBACKS)

            # 4. SSL CA fallback skips broken/failing CA files and succeeds on the next valid Linux distro CA path:
            ca_calls = []

            class _Resp:
                def __enter__(self):
                    return self
                def __exit__(self, *args):
                    return False
                def read(self):
                    return b'{"version":"1.2.1"}'

            def fake_ctx(cafile=None):
                ca_calls.append(cafile)
                if cafile == "/etc/ssl/cert.pem":
                    raise ssl.SSLError("broken CA file")
                return cafile or "default"

            def fake_urlopen(req, timeout=15.0, context=None):
                if context == "default":
                    raise urllib.error.URLError(ssl.SSLCertVerificationError("missing default certs"))
                return _Resp()

            with patch.object(updater.os.path, "exists", side_effect=lambda p: p in ("/etc/ssl/cert.pem", "/etc/ssl/certs/ca-certificates.crt")), \
                 patch.object(updater.ssl, "create_default_context", side_effect=fake_ctx), \
                 patch.object(updater.urllib.request, "urlopen", side_effect=fake_urlopen):
                raw = updater._open_url_bytes("https://raw.githubusercontent.com/cainevoss/herdr-usagi/main/version.json")
            self.assertEqual(raw, b'{"version":"1.2.1"}')
            self.assertEqual(ca_calls, [None, "/etc/ssl/cert.pem", "/etc/ssl/certs/ca-certificates.crt"])


if __name__ == "__main__":
    unittest.main()
