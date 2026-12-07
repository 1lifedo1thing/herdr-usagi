#!/usr/bin/env python3
"""On-demand Gaussian blur generator for Usagi Pixel scene wallpapers.

Usage:
  python3 blur.py <src_png> <dst_png> <blur_pct> [--stdlib]

Produces a smooth blurred PNG at <dst_png> atomically and prunes older cached
files in the same directory (keeping the newest 16). Backend order:
  1. Pillow (PIL) if installed
  2. ffmpeg (`gblur`) if available on PATH
  3. Pure Python 3 stdlib (zlib + struct): 3-pass separable box blur on 320x180
     RGB image (zero third-party dependencies on macOS, Windows, and Linux).
"""
import errno
import math
import os
import shutil
import struct
import subprocess
import sys
import time
import zlib

CACHE_KEEP = 16
FAST_W = 640
STDLIB_W = 320


def sigma_for_pct(pct, target_w=FAST_W):
    """Map blur percent (1..100) to Gaussian sigma scaled to target_w."""
    p = max(1, min(100, int(round(float(pct)))))
    # Reference sigma at 640px width: ~0.8px (5%) up to ~18px (100%)
    ref_sigma = 0.6 + 17.4 * ((p / 100.0) ** 1.15)
    return max(0.5, round(ref_sigma * (target_w / float(FAST_W)), 2))


def atomic_replace(tmp_path, dst_path, retries=6, delay=0.05):
    for attempt in range(retries):
        try:
            os.replace(tmp_path, dst_path)
            return
        except OSError as exc:
            retryable = isinstance(exc, PermissionError) or exc.errno in (errno.EACCES, errno.EBUSY)
            if not retryable or attempt + 1 >= retries:
                raise
            time.sleep(delay * (attempt + 1))


def prune_cache(dst_path, keep=CACHE_KEEP):
    folder = os.path.dirname(os.path.abspath(dst_path))
    if not os.path.isdir(folder):
        return
    entries = []
    for name in os.listdir(folder):
        if not name.endswith(".png"):
            continue
        full = os.path.join(folder, name)
        try:
            entries.append((os.path.getmtime(full), full))
        except OSError:
            pass
    entries.sort(reverse=True)
    for _, old_path in entries[keep:]:
        if os.path.abspath(old_path) == os.path.abspath(dst_path):
            continue
        try:
            os.remove(old_path)
        except OSError:
            pass


def blur_with_pil(src, tmp, pct):
    from PIL import Image, ImageFilter

    im = Image.open(src).convert("RGB")
    h = max(2, int(round(im.height * (FAST_W / float(im.width)))))
    small = im.resize((FAST_W, h), Image.Resampling.LANCZOS)
    sigma = sigma_for_pct(pct, FAST_W)
    out = small.filter(ImageFilter.GaussianBlur(radius=sigma))
    out.save(tmp, format="PNG", compress_level=3)
    return True


def blur_with_ffmpeg(src, tmp, pct):
    ff = shutil.which("ffmpeg")
    if not ff:
        return False
    sigma = sigma_for_pct(pct, FAST_W)
    # Write to a .png temp path so ffmpeg always selects PNG encoder
    proc = subprocess.run(
        [
            ff,
            "-y",
            "-loglevel",
            "error",
            "-i",
            src,
            "-vf",
            f"scale={FAST_W}:-2,gblur=sigma={sigma}",
            "-frames:v",
            "1",
            tmp,
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=12,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    return proc.returncode == 0 and os.path.exists(tmp) and os.path.getsize(tmp) > 0


def _paeth(a, b, c):
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    return b if pb <= pc else c


def _read_png_rgb(path):
    with open(path, "rb") as fh:
        data = fh.read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG")
    pos = 8
    w = h = depth = ctype = 0
    idat = bytearray()
    while pos + 8 <= len(data):
        length, kind = struct.unpack(">I4s", data[pos : pos + 8])
        chunk = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if kind == b"IHDR":
            w, h, depth, ctype = struct.unpack(">IIBB", chunk[:10])
        elif kind == b"IDAT":
            idat.extend(chunk)
        elif kind == b"IEND":
            break
    if depth != 8 or ctype not in (2, 6):
        raise ValueError(f"unsupported PNG format depth={depth} color_type={ctype}")
    bpp = 3 if ctype == 2 else 4
    stride = w * bpp
    raw = zlib.decompress(bytes(idat))
    prev = bytearray(stride)
    rows = []
    idx = 0
    for _ in range(h):
        ftype = raw[idx]
        idx += 1
        row = bytearray(raw[idx : idx + stride])
        idx += stride
        if ftype == 1:
            for i in range(bpp, stride):
                row[i] = (row[i] + row[i - bpp]) & 255
        elif ftype == 2:
            for i in range(stride):
                row[i] = (row[i] + prev[i]) & 255
        elif ftype == 3:
            for i in range(stride):
                left = row[i - bpp] if i >= bpp else 0
                row[i] = (row[i] + ((left + prev[i]) >> 1)) & 255
        elif ftype == 4:
            for i in range(stride):
                left = row[i - bpp] if i >= bpp else 0
                up = prev[i]
                up_left = prev[i - bpp] if i >= bpp else 0
                row[i] = (row[i] + _paeth(left, up, up_left)) & 255
        prev = row
        rows.append(row)
    return w, h, bpp, rows


def _downsample_rgb(w, h, bpp, rows, nw, nh):
    # Fast nearest/area subsample on 2560x1440 -> 320x180 (exact 8x8 blocks when divisible)
    sx = w / float(nw)
    sy = h / float(nh)
    out_r = [0] * (nw * nh)
    out_g = [0] * (nw * nh)
    out_b = [0] * (nw * nh)
    for y in range(nh):
        y0 = int(y * sy)
        y1 = max(y0 + 1, min(h, int((y + 1) * sy)))
        # Sample 2 rows per block for speed + antialiasing
        ys = (y0, (y0 + y1 - 1) >> 1) if y1 - y0 > 1 else (y0,)
        base = y * nw
        for x in range(nw):
            x0 = int(x * sx)
            x1 = max(x0 + 1, min(w, int((x + 1) * sx)))
            xs = (x0, (x0 + x1 - 1) >> 1) if x1 - x0 > 1 else (x0,)
            sr = sg = sb = 0
            cnt = 0
            for yy in ys:
                row = rows[yy]
                for xx in xs:
                    off = xx * bpp
                    sr += row[off]
                    sg += row[off + 1]
                    sb += row[off + 2]
                    cnt += 1
            out_r[base + x] = sr // cnt
            out_g[base + x] = sg // cnt
            out_b[base + x] = sb // cnt
    return out_r, out_g, out_b


def _box_blur_1d_h(src, dst, w, h, r):
    win = 2 * r + 1
    for y in range(h):
        base = y * w
        first = src[base]
        last = src[base + w - 1]
        acc = first * (r + 1)
        for x in range(1, r + 1):
            acc += src[base + (x if x < w else w - 1)]
        for x in range(w):
            dst[base + x] = acc // win
            rem = src[base + x - r] if x - r >= 0 else first
            add = src[base + x + r + 1] if x + r + 1 < w else last
            acc += add - rem


def _box_blur_1d_v(src, dst, w, h, r):
    win = 2 * r + 1
    for x in range(w):
        first = src[x]
        last = src[(h - 1) * w + x]
        acc = first * (r + 1)
        for y in range(1, r + 1):
            acc += src[(y if y < h else h - 1) * w + x]
        for y in range(h):
            dst[y * w + x] = acc // win
            rem = src[(y - r) * w + x] if y - r >= 0 else first
            add = src[(y + r + 1) * w + x] if y + r + 1 < h else last
            acc += add - rem


def _box_blur_channel(ch, w, h, radii):
    a = ch
    b = [0] * (w * h)
    for r in radii:
        if r <= 0:
            continue
        _box_blur_1d_h(a, b, w, h, r)
        _box_blur_1d_v(b, a, w, h, r)
    return a


def _png_chunk(kind, payload):
    return (
        struct.pack(">I", len(payload))
        + kind
        + payload
        + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)
    )


def _write_png_rgb(path, w, h, r, g, b):
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        base = y * w
        for x in range(w):
            idx = base + x
            raw.append(r[idx])
            raw.append(g[idx])
            raw.append(b[idx])
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=3)
    with open(path, "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\n")
        fh.write(_png_chunk(b"IHDR", ihdr))
        fh.write(_png_chunk(b"IDAT", idat))
        fh.write(_png_chunk(b"IEND", b""))


def blur_with_stdlib(src, tmp, pct):
    w, h, bpp, rows = _read_png_rgb(src)
    nw = min(STDLIB_W, w)
    nh = max(2, int(round(h * (nw / float(w)))))
    r, g, b = _downsample_rgb(w, h, bpp, rows, nw, nh)
    sigma = sigma_for_pct(pct, nw)
    # Standard 3-box approximation to Gaussian of variance sigma^2:
    # each box of radius rad has variance ((2*rad+1)^2 - 1) / 12.
    ideal = math.sqrt((12.0 * sigma * sigma / 3.0) + 1.0)
    wl = max(1, int(math.floor(ideal)))
    if wl % 2 == 0:
        wl -= 1
    wu = wl + 2
    m = round((12.0 * sigma * sigma - 3.0 * wl * wl - 12.0 * wl - 9.0) / (-4.0 * wl - 4.0))
    m = max(0, min(3, int(m)))
    radii = [max(1, ((wl if i < m else wu) - 1) // 2) for i in range(3)]
    r = _box_blur_channel(r, nw, nh, radii)
    g = _box_blur_channel(g, nw, nh, radii)
    b = _box_blur_channel(b, nw, nh, radii)
    _write_png_rgb(tmp, nw, nh, r, g, b)
    return True


def main():
    if len(sys.argv) < 4:
        sys.stderr.write("usage: blur.py <src_png> <dst_png> <blur_pct> [--stdlib]\n")
        return 2
    src, dst, pct_raw = sys.argv[1], sys.argv[2], sys.argv[3]
    force_stdlib = "--stdlib" in sys.argv[4:]
    pct = max(1, min(100, int(round(float(pct_raw)))))
    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    tmp = f"{dst}.{os.getpid()}.tmp.png"
    try:
        ok = False
        if not force_stdlib:
            try:
                ok = blur_with_pil(src, tmp, pct)
            except Exception:
                ok = False
            if not ok:
                try:
                    ok = blur_with_ffmpeg(src, tmp, pct)
                except Exception:
                    ok = False
        if not ok:
            ok = blur_with_stdlib(src, tmp, pct)
        if not ok or not os.path.exists(tmp):
            return 1
        atomic_replace(tmp, dst)
        prune_cache(dst)
        return 0
    finally:
        if os.path.exists(tmp):
            try:
                os.remove(tmp)
            except OSError:
                pass


if __name__ == "__main__":
    raise SystemExit(main())
