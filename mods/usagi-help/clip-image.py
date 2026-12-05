#!/usr/bin/env python3
"""Save an image from the system clipboard into herdr-sessions/help-attachments/ as PNG
without mutating the user's clipboard.

Usage:
    python3 -X utf8 clip-image.py

Prints one JSON line:
    {"ok": true, "path": "/.../img-....png", "name": "img-....png"}
    or {"ok": false, "reason": "no_image"}
"""

import datetime
import json
import os
import secrets
import shutil
import subprocess
import sys
import time

HOME = os.path.expanduser("~")
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".tif", ".tiff", ".heic"}


def data_store():
    if os.environ.get("HERDR_SESSIONS_DIR"):
        return os.environ["HERDR_SESSIONS_DIR"]
    if os.name == "nt":
        return os.path.join(os.environ.get("LOCALAPPDATA", HOME), "herdr-sessions")
    if sys.platform == "darwin":
        return os.path.join(HOME, "Library", "Caches", "herdr-sessions")
    return os.path.join(os.environ.get("XDG_DATA_HOME", os.path.join(HOME, ".local", "share")), "herdr-sessions")


FOLDER = os.path.join(data_store(), "help-attachments")


def prune_old():
    if not os.path.isdir(FOLDER):
        return
    cutoff = time.time() - 7 * 86400
    for fn in os.listdir(FOLDER):
        full = os.path.join(FOLDER, fn)
        try:
            if os.path.isfile(full) and os.path.getmtime(full) < cutoff:
                os.remove(full)
        except OSError:
            pass


def make_target(ext=".png"):
    os.makedirs(FOLDER, exist_ok=True)
    prune_old()
    stamp = datetime.datetime.now().strftime("img-%Y%m%d-%H%M%S")
    tag = secrets.token_hex(3)
    name = f"{stamp}-{tag}{ext}"
    return os.path.join(FOLDER, name), name


def mac_file_url():
    script = """try
set u to POSIX path of (the clipboard as «class furl»)
return u
on error
return ""
end try"""
    try:
        r = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, encoding="utf-8", timeout=6)
        p = r.stdout.strip()
        if r.returncode == 0 and p and os.path.isfile(p):
            return p
    except (OSError, subprocess.SubprocessError):
        pass
    return None


def mac_convert_to_png(src_path, dst_path):
    try:
        r = subprocess.run(["sips", "-s", "format", "png", src_path, "--out", dst_path],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
        return r.returncode == 0 and os.path.isfile(dst_path) and os.path.getsize(dst_path) > 0
    except (OSError, subprocess.SubprocessError):
        return False


def mac_save_raw(dst_path):
    script = """on run argv
set outPath to item 1 of argv
set fmt to "png"
try
  set imgData to the clipboard as «class PNGf»
on error
  try
    set imgData to the clipboard as TIFF picture
    set fmt to "tiff"
  on error
    return "none"
  end try
end try
set realPath to outPath
if fmt is "tiff" then set realPath to outPath & ".tiff"
set f to open for access POSIX file realPath with write permission
try
  set eof f to 0
  write imgData to f
  close access f
on error msg
  try
    close access f
  end try
  return "err:" & msg
end try
return fmt
end run"""
    try:
        r = subprocess.run(["osascript", "-e", script, dst_path], capture_output=True, text=True, encoding="utf-8", timeout=10)
        ans = r.stdout.strip()
        if r.returncode != 0 or ans == "none" or ans.startswith("err:"):
            return False
        if ans == "tiff":
            tiff_path = dst_path + ".tiff"
            ok = mac_convert_to_png(tiff_path, dst_path)
            try:
                os.remove(tiff_path)
            except OSError:
                pass
            return ok
        return os.path.isfile(dst_path) and os.path.getsize(dst_path) > 0
    except (OSError, subprocess.SubprocessError):
        return False


def grab_macos():
    # 1. Copied image file in Finder
    furl = mac_file_url()
    if furl:
        ext = os.path.splitext(furl)[1].lower()
        if ext in IMAGE_EXTS:
            dst, name = make_target(".png")
            if ext == ".png":
                shutil.copy2(furl, dst)
                return {"ok": True, "path": dst, "name": name}
            if mac_convert_to_png(furl, dst):
                return {"ok": True, "path": dst, "name": name}
    # 2. Clipboard bitmap (PNG / TIFF)
    dst, name = make_target(".png")
    if mac_save_raw(dst):
        return {"ok": True, "path": dst, "name": name}
    # 3. Pillow fallback
    try:
        from PIL import ImageGrab
        pic = ImageGrab.grabclipboard()
        if pic is not None and not isinstance(pic, list):
            pic.save(dst, format="PNG")
            return {"ok": True, "path": dst, "name": name}
    except Exception:
        pass
    return {"ok": False, "reason": "no_image"}


def grab_windows():
    dst, name = make_target(".png")
    try:
        from PIL import ImageGrab
        pic = ImageGrab.grabclipboard()
        if isinstance(pic, list):
            for p in pic:
                if os.path.isfile(p) and os.path.splitext(p)[1].lower() in IMAGE_EXTS:
                    if p.lower().endswith(".png"):
                        shutil.copy2(p, dst)
                        return {"ok": True, "path": dst, "name": name}
                    from PIL import Image
                    Image.open(p).save(dst, format="PNG")
                    return {"ok": True, "path": dst, "name": name}
        elif pic is not None:
            pic.save(dst, format="PNG")
            return {"ok": True, "path": dst, "name": name}
    except Exception:
        pass
    ps = (
        "Add-Type -AssemblyName System.Windows.Forms; "
        "$img = [System.Windows.Forms.Clipboard]::GetImage(); "
        "if ($img -ne $null) { $img.Save($args[0], [System.Drawing.Imaging.ImageFormat]::Png); 'ok' }"
    )
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-Command", ps, dst],
                           capture_output=True, text=True, timeout=10,
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        if r.returncode == 0 and "ok" in r.stdout and os.path.isfile(dst):
            return {"ok": True, "path": dst, "name": name}
    except (OSError, subprocess.SubprocessError):
        pass
    return {"ok": False, "reason": "no_image"}


def grab_linux():
    dst, name = make_target(".png")
    for cmd in (["wl-paste", "--type", "image/png"], ["xclip", "-selection", "clipboard", "-t", "image/png", "-o"]):
        try:
            r = subprocess.run(cmd, capture_output=True, timeout=8)
            if r.returncode == 0 and len(r.stdout) > 8:
                with open(dst, "wb") as f:
                    f.write(r.stdout)
                return {"ok": True, "path": dst, "name": name}
        except (OSError, subprocess.SubprocessError):
            pass
    return {"ok": False, "reason": "no_image"}


def main():
    if os.name == "nt":
        res = grab_windows()
    elif sys.platform == "darwin":
        res = grab_macos()
    else:
        res = grab_linux()
    print(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main()
