#!/usr/bin/env python3
"""Cut the 7 new real Chiikawa character portraits & 4x2 sprite sheets, 4 canonical bosses,
and snap the 5 redesigned 16:9 canonical Chiikawa backgrounds to 2560x1440 (5x of 512x288).

Usage:
  python tools/art/cut_new_assets.py <artifact_dir> <spr_hd_dir> <spr_scene_dir> <preview_dir>
"""
import glob
import os
import shutil
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from manifest_loader import REPO_ROOT  # noqa: E402

POSES = ["idle", "walk", "attack", "read", "write", "sleep", "cheer", "alert"]

NEW_PORTRAIT_SHEETS = [
    ("chiikawa_pals_2x2_sheet_*.jpg", ["pajama-green", "pajama-pink", "chiikabu", "ode"]),
    ("yoroi_portraits_sheet_*.jpg", ["yoroi-labor", "yoroi-ramen", "yoroi-great", "_reward_pouch"]),
]

NEW_CHAR_SHEETS = [
    ("pajama-green", "pajama_party_green_sprite_sheet_*.jpg"),
    ("pajama-pink", "pajama_parties_pink_4x2_spritesheet_v2_*.jpg"),
    ("chiikabu", "chiikabu_sprite_sheet_4x2_v3_*.jpg"),
    ("ode", "ode_sprite_sheet_4x2_v2_*.jpg"),
    ("yoroi-labor", "labor_yoroi_sprite_sheet_v2_*.jpg"),
    ("yoroi-ramen", "ramen_yoroi_spritesheet_*.jpg"),
    ("yoroi-great", "great_yoroi_sprite_sheet_*.jpg"),
]

NEW_MONSTER_SHEET = ("chiikawa_monsters_2x2_*.jpg", ["anoko", "chimera", "dekatsuyo", "siren"])

NEW_BGS = [
    ("hachiware-cave", "hachiware_pixel_starry_cave_v2_*.jpg"),
    ("yoroi-bureau", "yoroi_labor_plaza_pixel_*.jpg"),
    ("furuhonya-stall", "furuhonya_moonlit_bookstall_*.jpg"),
    ("rice-fountain", "infinite_white_rice_spring_*.jpg"),
    ("siren-cove", "siren_island_moonlit_cove_*.jpg"),
]


def find_latest(art_dir, pattern):
    matches = sorted(glob.glob(os.path.join(art_dir, pattern)))
    assert matches, f"No file matching {pattern} in {art_dir}"
    return matches[-1]


def detect_bg_mode(rgb):
    corners = np.array([rgb[4, 4], rgb[4, -5], rgb[-5, 4], rgb[-5, -5]], dtype=int)
    med = np.median(corners, axis=0)
    if med[1] > med[0] + 60 and med[1] > med[2] + 60:
        return "green"
    if med[0] > med[1] + 60 and med[2] > med[1] + 60:
        return "magenta"
    return "navy"


def detect_pitch_and_snap(rgb, pitch_range=(5, 14)):
    h, w = rgb.shape[:2]
    f = rgb.astype(float)
    gx = np.abs(np.diff(f, axis=1)).mean(axis=(0, 2))
    gy = np.abs(np.diff(f, axis=0)).mean(axis=(1, 2))

    def best_square_grid(gx_, gy_, w_, h_):
        best_p, best_score = pitch_range[0], -1e9
        for p in np.linspace(pitch_range[0], pitch_range[1], (pitch_range[1] - pitch_range[0]) * 20 + 1):
            nx, ny = int(np.floor(w_ / p)), int(np.floor(h_ / p))
            if nx < 16 or ny < 16:
                continue
            offs = np.linspace(0, p, 24, endpoint=False)
            kx, ky = np.arange(1, nx), np.arange(1, ny)
            sx = max(gx_[np.clip(np.round(o + kx * p - 1).astype(int), 0, len(gx_) - 1)].mean() for o in offs)
            sy = max(gy_[np.clip(np.round(o + ky * p - 1).astype(int), 0, len(gy_) - 1)].mean() for o in offs)
            sc = sx + sy
            if sc > best_score:
                best_score = sc
                best_p = p
        offs = np.linspace(0, best_p, 60, endpoint=False)
        kx, ky = np.arange(1, int(np.floor(w_ / best_p))), np.arange(1, int(np.floor(h_ / best_p)))
        ox = max(offs, key=lambda o: gx_[np.clip(np.round(o + kx * best_p - 1).astype(int), 0, len(gx_) - 1)].mean())
        oy = max(offs, key=lambda o: gy_[np.clip(np.round(o + ky * best_p - 1).astype(int), 0, len(gy_) - 1)].mean())
        return best_p, ox, oy

    p, ox, oy = best_square_grid(gx, gy, w, h)
    px = py = p
    xs = np.arange(ox + px * 0.5, w - px * 0.25, px)
    ys = np.arange(oy + py * 0.5, h - py * 0.25, py)
    rx = max(1, int(round(px * 0.22)))
    ry = max(1, int(round(py * 0.22)))
    W, H = len(xs), len(ys)
    out = np.zeros((H, W, 3), np.uint8)
    for j, cy in enumerate(ys):
        y0 = max(0, int(round(cy)) - ry)
        y1 = min(h, int(round(cy)) + ry + 1)
        for i, cx in enumerate(xs):
            x0 = max(0, int(round(cx)) - rx)
            x1 = min(w, int(round(cx)) + rx + 1)
            blk = rgb[y0:y1, x0:x1].reshape(-1, 3)
            out[j, i] = np.median(blk, axis=0).astype(np.uint8)
    return out, (px, py)


def remove_bg(rgb, mode):
    r, g, b = rgb[..., 0].astype(int), rgb[..., 1].astype(int), rgb[..., 2].astype(int)
    if mode == "green":
        strong = (g - r > 75) & (g - b > 75) & (g > 165) & (r < 110) & (b < 110)
        soft = (g - r > 38) & (g - b > 38) & (g > 110) & (r < 140) & (b < 140)
    elif mode == "magenta":
        strong = (r - g > 65) & (b - g > 65) & (np.abs(r - b) < 85) & (g < 110)
        soft = (r - g > 30) & (b - g > 30) & (np.abs(r - b) < 105) & (g < 130)
    else:
        ref = np.median(np.array([rgb[2, 2], rgb[2, -3], rgb[-3, 2], rgb[-3, -3]]), axis=0)
        dist = np.sqrt(((rgb.astype(float) - ref) ** 2).sum(-1))
        strong = dist < 16
        soft = dist < 32
    labeled, _ = ndimage.label(soft)
    border = set(labeled[0, :]) | set(labeled[-1, :]) | set(labeled[:, 0]) | set(labeled[:, -1])
    border.discard(0)
    bg = np.isin(labeled, list(border)) | strong
    rgba = np.zeros((rgb.shape[0], rgb.shape[1], 4), np.uint8)
    rgba[..., :3] = rgb
    rgba[..., 3] = np.where(bg, 0, 255)
    if mode in ("green", "magenta"):
        a = rgba[..., 3] > 0
        edge = a & ~ndimage.binary_erosion(a)
        if mode == "green":
            bleed = edge & (g > r + 35) & (g > b + 35) & (b < 130)
            drop = bleed & (g > 140) & ((r + b) < 170)
            rgba[drop, 3] = 0
            rgba[bleed & ~drop, :3] = [46, 30, 22]
        else:
            bleed = edge & (r > g + 18) & (b > g + 18) & (np.abs(r - b) < 95)
            drop = bleed & (r > 130) & (b > 130) & (g < 105)
            rgba[drop, 3] = 0
            rgba[bleed & ~drop, :3] = [46, 30, 22]
    return rgba


def gaps(profile, min_len):
    out, start = [], None
    for i, v in enumerate(profile):
        if v == 0 and start is None:
            start = i
        elif v != 0 and start is not None:
            if i - start >= min_len:
                out.append((start, i, i - start))
            start = None
    if start is not None and len(profile) - start >= min_len:
        out.append((start, len(profile), len(profile) - start))
    return out


def split_grid(fg, rows=2, cols=4):
    h, w = fg.shape
    r_prof = fg.sum(1)
    r_gaps = [g for g in gaps(r_prof, 2) if g[0] > 0 and g[1] < h]
    if rows == 2 and r_gaps:
        mid_g = [g for g in r_gaps if h * 0.25 < (g[0] + g[1]) / 2 < h * 0.75]
        ry = (max(mid_g, key=lambda x: x[2])[0] + max(mid_g, key=lambda x: x[2])[1]) // 2 if mid_g else h // 2
        row_ranges = [(0, ry), (ry, h)]
    else:
        row_ranges = [(i * h // rows, (i + 1) * h // rows) for i in range(rows)]
    cells = []
    for y0, y1 in row_ranges:
        sub = fg[y0:y1]
        lbl, n = ndimage.label(sub, structure=np.ones((3, 3)))
        comps = []
        for idx in range(1, n + 1):
            ys, xs = np.nonzero(lbl == idx)
            comps.append((len(ys), float(xs.mean()), int(xs.min()), int(ys.min()), int(xs.max() + 1), int(ys.max() + 1), idx))
        majors = sorted(sorted(comps, key=lambda c: -c[0])[:cols], key=lambda c: c[1])
        if len(majors) == cols and all(m[0] > 80 for m in majors):
            buckets = [[m[6]] for m in majors]
            major_ids = {m[6] for m in majors}
            for c in comps:
                if c[6] in major_ids or c[0] < 3:
                    continue
                best_k = min(range(cols), key=lambda k: max(0, majors[k][2] - c[4], c[2] - majors[k][4]))
                if max(0, majors[best_k][2] - c[4], c[2] - majors[best_k][4]) <= 8:
                    buckets[best_k].append(c[6])
            for b in buckets:
                mask = np.isin(lbl, b)
                ys, xs = np.nonzero(mask)
                cells.append((int(xs.min()), int(y0 + ys.min()), int(xs.max() + 1), int(y0 + ys.max() + 1), mask[ys.min():ys.max()+1, xs.min():xs.max()+1]))
        else:
            c_prof = sub.sum(0)
            c_gaps = [g for g in gaps(c_prof, 1) if g[0] > 0 and g[1] < w]
            if len(c_gaps) >= cols - 1:
                top = sorted(sorted(c_gaps, key=lambda x: -x[2])[: cols - 1], key=lambda x: x[0])
                cuts = [0] + [(g[0] + g[1]) // 2 for g in top] + [w]
            else:
                cuts = [i * w // cols for i in range(cols + 1)]
            for x0, x1 in zip(cuts[:-1], cuts[1:]):
                m = sub[:, x0:x1]
                ys, xs = np.nonzero(m)
                assert len(ys) > 0, f"Empty cell ({x0},{y0})-({x1},{y1})"
                cells.append((int(x0 + xs.min()), int(y0 + ys.min()), int(x0 + xs.max() + 1), int(y0 + ys.max() + 1), m[ys.min():ys.max()+1, xs.min():xs.max()+1]))
    return cells


def quantize_list(sprites, colors=26):
    fg = np.concatenate([p[p[..., 3] > 0][:, :3] for p in sprites])
    strip = Image.fromarray(fg.reshape(1, -1, 3).astype(np.uint8))
    q = strip.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = np.array(q.getpalette()[: colors * 3]).reshape(-1, 3)
    out = []
    for p in sprites:
        o = p.copy()
        m = o[..., 3] > 0
        px = o[m][:, :3].astype(int)
        d = ((px[:, None, :] - pal[None, :, :]) ** 2).sum(-1)
        o[m, :3] = pal[d.argmin(1)]
        out.append(o)
    return out


def head_anchor(p):
    h, w = p.shape[:2]
    band = p[int(h * 0.28):int(h * 0.58)]
    xs = np.nonzero(band[..., 3] > 0)[1]
    return float(np.median(xs)) if len(xs) else w / 2.0


def process_portraits(art_dir, faces_out):
    os.makedirs(faces_out, exist_ok=True)
    faces = {}
    for pat, ids in NEW_PORTRAIT_SHEETS:
        src = find_latest(art_dir, pat)
        rgb = np.asarray(Image.open(src).convert("RGB"))
        nat, pitch = detect_pitch_and_snap(rgb, (8, 15))
        rgba = remove_bg(nat, "navy")
        lbl, n = ndimage.label(rgba[..., 3] > 0, structure=np.ones((3, 3)))
        if n > 1:
            sizes = ndimage.sum(rgba[..., 3] > 0, lbl, range(1, n + 1))
            for idx, sz in enumerate(sizes, start=1):
                if sz < 15:
                    rgba[lbl == idx] = 0
        cells = split_grid(rgba[..., 3] > 0, rows=2, cols=2)
        assert len(cells) == 4, f"Expected 4 portraits in {src}, got {len(cells)}"
        for cid, (x0, y0, x1, y1, mask) in zip(ids, cells):
            sub = rgba[y0:y1, x0:x1].copy()
            sub[~mask, 3] = 0
            sub = quantize_list([sub], colors=24)[0]
            h, w = sub.shape[:2]
            S = 52
            if h > S - 2 or w > S - 2:
                S = max(h + 2, w + 2)
                if S % 2:
                    S += 1
            canvas = np.zeros((S, S, 4), np.uint8)
            ox, oy = (S - w) // 2, S - h
            canvas[oy : oy + h, ox : ox + w] = sub
            faces[cid] = canvas
            if not cid.startswith("_"):
                Image.fromarray(canvas, "RGBA").resize((S * 2, S * 2), Image.Resampling.NEAREST).save(
                    os.path.join(faces_out, f"{cid}.png"), optimize=True
                )
            print(f"  face {cid:16s}: {w}x{h} -> {S}x{S} (pitch={pitch[0]:.2f})")
    # Rename/copy existing yoroi.png -> yoroi-pochette.png
    yoroi_src = os.path.join(faces_out, "yoroi.png")
    pochette_dst = os.path.join(faces_out, "yoroi-pochette.png")
    if os.path.exists(yoroi_src):
        shutil.copy2(yoroi_src, pochette_dst)
    return faces


def process_chars(art_dir, spr_hd):
    os.makedirs(spr_hd, exist_ok=True)
    # Copy yoroi.npz -> yoroi-pochette.npz
    yoroi_npz = os.path.join(spr_hd, "yoroi.npz")
    pochette_npz = os.path.join(spr_hd, "yoroi-pochette.npz")
    if os.path.exists(yoroi_npz):
        shutil.copy2(yoroi_npz, pochette_npz)
    rows = []
    for cid, pat in NEW_CHAR_SHEETS:
        src = find_latest(art_dir, pat)
        rgb = np.asarray(Image.open(src).convert("RGB"))
        mode = detect_bg_mode(rgb)
        nat, pitch = detect_pitch_and_snap(rgb, (5, 7))
        rgba = remove_bg(nat, mode)
        lbl, n = ndimage.label(rgba[..., 3] > 0, structure=np.ones((3, 3)))
        if n > 1:
            sizes = ndimage.sum(rgba[..., 3] > 0, lbl, range(1, n + 1))
            for idx, sz in enumerate(sizes, start=1):
                if sz < 12:
                    rgba[lbl == idx] = 0
        cells = split_grid(rgba[..., 3] > 0, rows=2, cols=4)
        assert len(cells) == 8, f"Expected 8 poses for {cid}, got {len(cells)}"
        poses = []
        for x0, y0, x1, y1, mask in cells:
            p = rgba[y0:y1, x0:x1].copy()
            p[~mask, 3] = 0
            if p.shape[0] > 64:
                scale = 62 / p.shape[0]
                nw = max(1, int(round(p.shape[1] * scale)))
                p = np.asarray(Image.fromarray(p, "RGBA").resize((nw, 62), Image.Resampling.NEAREST))
            poses.append(p)
        poses = quantize_list(poses, colors=26)
        anchors = [head_anchor(p) for p in poses]
        np.savez_compressed(
            os.path.join(spr_hd, f"{cid}.npz"),
            k=1.0,
            anchors=np.array(anchors),
            **{POSES[i]: poses[i] for i in range(8)},
        )
        print(f"  char {cid:16s} [{mode:7s}] pitch={pitch[0]:.2f}: {[p.shape[:2] for p in poses]}")
        rows.append((cid, poses))
    return rows


def process_monsters(art_dir, spr_scene, preview_dir):
    pat, ids = NEW_MONSTER_SHEET
    src = find_latest(art_dir, pat)
    rgb = np.asarray(Image.open(src).convert("RGB"))
    nat, pitch = detect_pitch_and_snap(rgb, (6, 13))
    rgba = remove_bg(nat, "green")
    lbl, n = ndimage.label(rgba[..., 3] > 0, structure=np.ones((3, 3)))
    if n > 1:
        sizes = ndimage.sum(rgba[..., 3] > 0, lbl, range(1, n + 1))
        for idx, sz in enumerate(sizes, start=1):
            if sz < 15:
                rgba[lbl == idx] = 0
    cells = split_grid(rgba[..., 3] > 0, rows=2, cols=2)
    assert len(cells) == 4, f"Expected 4 monsters in {src}, got {len(cells)}"

    old = dict(np.load(os.path.join(spr_scene, "monsters.npz")))
    merged = {k: old[k] for k in ("goblin", "mimic_bug", "parasite", "witch") if k in old}

    # Target heights on 2x pre-halve grid (halve() divides by 2 -> ~24-30px tall on 32px stage!)
    target_h = {"anoko": 60, "chimera": 50, "dekatsuyo": 58, "siren": 54}
    for mid, (x0, y0, x1, y1, mask) in zip(ids, cells):
        sub = rgba[y0:y1, x0:x1].copy()
        sub[~mask, 3] = 0
        th = target_h[mid]
        scale = th / sub.shape[0]
        nw = max(1, int(round(sub.shape[1] * scale)))
        resized = np.asarray(Image.fromarray(sub, "RGBA").resize((nw, th), Image.Resampling.NEAREST))
        resized = quantize_list([resized], colors=24)[0]
        merged[mid] = resized
        print(f"  mon  {mid:16s}: {sub.shape[1]}x{sub.shape[0]} -> {nw}x{th} (pitch={pitch[0]:.2f})")

    out_npz = os.path.join(spr_scene, "monsters_v4.npz")
    np.savez_compressed(out_npz, **merged)

    # Preview all 8 sprite monsters side-by-side at 2x
    order = ["chimera", "goblin", "mimic_bug", "parasite", "witch", "dekatsuyo", "siren", "anoko"]
    cw, ch = 72, 68
    board = Image.new("RGBA", (len(order) * cw + 16, ch + 16), (22, 28, 58, 255))
    for i, k in enumerate(order):
        s = merged[k]
        sh, sw = s.shape[:2]
        board.alpha_composite(Image.fromarray(s, "RGBA"), (8 + i * cw + (cw - sw) // 2, 8 + ch - sh))
    prev = os.path.join(preview_dir, "preview_monsters_v4.png")
    board.resize((board.width * 2, board.height * 2), Image.Resampling.NEAREST).save(prev)
    print(f"SAVED MONSTERS PREVIEW: {prev}")


def process_backgrounds(art_dir):
    bg_dir = os.path.join(REPO_ROOT, "backgrounds")
    os.makedirs(bg_dir, exist_ok=True)
    for sid, pat in NEW_BGS:
        src = find_latest(art_dir, pat)
        im = Image.open(src).convert("RGB")
        w, h = im.size
        target_ratio = 16 / 9
        if abs((w / h) - target_ratio) > 0.01:
            if w / h > target_ratio:
                nw = int(round(h * target_ratio))
                x0 = (w - nw) // 2
                im = im.crop((x0, 0, x0 + nw, h))
            else:
                nh = int(round(w / target_ratio))
                y0 = (h - nh) // 2
                im = im.crop((0, y0, w, y0 + nh))
        small = im.resize((512, 288), Image.Resampling.BOX)
        q = small.quantize(colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
        big = q.resize((2560, 1440), Image.Resampling.NEAREST)
        out_path = os.path.join(bg_dir, f"usagi-pixel-{sid}.png")
        big.save(out_path, optimize=True)
        print(f"  bg   {sid:16s} -> {out_path} ({big.size})")


def build_new7_preview(faces, rows, preview_dir):
    cell_w, cell_h, face_w = 74, 70, 64
    W = face_w + 16 + 8 * cell_w + 12
    H = len(rows) * cell_h + 16
    board = Image.new("RGBA", (W, H), (22, 28, 58, 255))
    dr = ImageDraw.Draw(board)
    for r, (cid, poses) in enumerate(rows):
        y_top = 8 + r * cell_h
        f = faces[cid]
        fh, fw = f.shape[:2]
        dr.rectangle([6, y_top + 4, 6 + face_w + 2, y_top + cell_h - 4], fill=(26, 34, 68, 255), outline=(246, 235, 196, 255))
        board.alpha_composite(Image.fromarray(f, "RGBA"), (8 + (face_w - fw) // 2, y_top + (cell_h - fh) // 2))
        for c, p in enumerate(poses):
            ph, pw = p.shape[:2]
            board.alpha_composite(Image.fromarray(p, "RGBA"), (face_w + 20 + c * cell_w + (cell_w - pw) // 2, y_top + cell_h - 4 - ph))
    prev = os.path.join(preview_dir, "preview_new7_hd.png")
    board.resize((W * 2, H * 2), Image.Resampling.NEAREST).save(prev)
    print(f"SAVED NEW 7-CHAR PREVIEW: {prev}")


def main():
    art_dir, spr_hd, spr_scene, preview_dir = sys.argv[1:5]
    faces_out = os.path.join(REPO_ROOT, "mods", "usagi-party", "faces")
    os.makedirs(preview_dir, exist_ok=True)
    faces = process_portraits(art_dir, faces_out)
    rows = process_chars(art_dir, spr_hd)
    process_monsters(art_dir, spr_scene, preview_dir)
    process_backgrounds(art_dir)
    build_new7_preview(faces, rows, preview_dir)
    print("ALL NEW ASSETS CUT & SNAPPED OK!")


if __name__ == "__main__":
    main()
