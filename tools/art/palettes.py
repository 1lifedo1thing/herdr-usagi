#!/usr/bin/env python3
"""Manifest-driven palette calculator + party card backdrop generator for Usagi Pixel."""
import colorsys
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from manifest_loader import REPO_ROOT, load_manifest  # noqa: E402

REF_HUE = 232
BASE = {
    "headTop": "#22307c", "headBottom": "#0e1546", "bodyTop": "#1c2a74", "bodyBottom": "#0c123f",
    "chrome": "#121a4c", "surface": "#1a2462", "popover": "#151d50", "raised": "#28327e", "input": "#3c4696",
    "border": "#7880c8", "selection": "#3a3f8a", "term": "#0b1030", "dim": "#a3a3d0", "idle": "#8890bc",
    "accentFg": "#141a3c", "ansi8": "#6e74a8",
}
REF_FRAME = "#efe6c8"
LIGHT = {"foreground": "#f4eedc", "muted": "#d5cba9", "hover": "#fff5d4"}
ALPHA = {
    "headTop": "f2", "headBottom": "f2", "bodyTop": "f0", "bodyBottom": "f0",
    "chrome": "f0", "surface": "e6", "popover": "fa", "term": "c4",
    "hover": "1c", "selected": "2e", "paneBorder": "a8",
}


def hx(c):
    c = c.lstrip("#")
    return tuple(int(c[i : i + 2], 16) / 255 for i in (0, 2, 4))


def hx255(c):
    c = c.lstrip("#")
    return tuple(int(c[i : i + 2], 16) for i in (0, 2, 4))


def hexc(rgb):
    return "#%02x%02x%02x" % tuple(max(0, min(255, round(v * 255))) for v in rgb)


def shift(c, hue, sat_mul=1.0, ref_hue=REF_HUE):
    h, l, s = colorsys.rgb_to_hls(*hx(c))
    nh = ((hue + (h * 360 - ref_hue)) % 360) / 360
    ns = min(1.0, s * sat_mul)
    return hexc(colorsys.hls_to_rgb(nh, l, ns))


def palette_for(scene):
    base = {k: shift(v, scene["hue"], scene["sat"]) for k, v in BASE.items()}
    fh, _, fs = colorsys.rgb_to_hls(*hx(scene["frame"]))
    _, _, ns = colorsys.rgb_to_hls(*hx(REF_FRAME))
    light = {}
    for k, v in LIGHT.items():
        _, l, s = colorsys.rgb_to_hls(*hx(v))
        light[k] = hexc(colorsys.hls_to_rgb(fh, l, min(1.0, s * (fs / ns if ns else 1))))
    frame, accent, working = scene["frame"], scene["accent"], scene["working"]
    layout = {
        "frame": frame, "paneBorder": frame + ALPHA["paneBorder"], "focus": accent,
        "headTop": base["headTop"] + ALPHA["headTop"], "headBottom": base["headBottom"] + ALPHA["headBottom"],
        "bodyTop": base["bodyTop"] + ALPHA["bodyTop"], "bodyBottom": base["bodyBottom"] + ALPHA["bodyBottom"],
    }
    colors = {
        "background": base["term"] + ALPHA["term"], "foreground": light["foreground"], "muted": light["muted"],
        "dim": base["dim"], "accent": accent, "accent_foreground": base["accentFg"], "selection": base["selection"],
        "selected": accent + ALPHA["selected"], "working": working, "idle": base["idle"],
        "chrome": base["chrome"] + ALPHA["chrome"], "surface": base["surface"] + ALPHA["surface"],
        "popover": base["popover"] + ALPHA["popover"], "raised": base["raised"], "hover": light["hover"] + ALPHA["hover"],
        "border": base["border"], "input": base["input"], "ring": accent,
        "ansi0": base["term"], "ansi8": base["ansi8"],
    }
    return {"layout": layout, "colors": colors, "bgSwatch": base["chrome"]}


def compute_all_palettes(manifest=None):
    manifest = manifest or load_manifest()
    return {sc["id"]: palette_for(sc) for sc in manifest["scenes"]}


def draw_backdrop(W, seed, st):
    from PIL import Image

    random.seed(seed)
    H = 32
    im = Image.new("RGB", (W, H))
    p = im.load()
    sky1, sky2, sky3 = map(hx255, st["sky"])
    glow, hill, ridge_top = hx255(st["glow"]), hx255(st["hill"]), hx255(st["ridge"])
    grass, grass2 = map(hx255, st["ground"])
    tuft = hx255(st["tuft"])
    for y in range(H):
        for x in range(W):
            if y < 9:
                c = sky1
            elif y < 14:
                c = sky2 if (x + y) % 2 == 0 or y >= 12 else sky1
            elif y < 18:
                c = sky3 if (x + y) % 2 == 0 or y >= 16 else sky2
            elif y == 18:
                c = glow
            else:
                c = sky3
            p[x, y] = c
    for _ in range(W // 9):
        x, y = random.randrange(W), random.randrange(8)
        if st.get("star"):
            p[x, y] = hx255(st["star"])
    if st.get("extra") == "aurora":
        a1, a2 = map(hx255, st["aurora"])
        for x in range(W):
            y = 3 + round(1.5 * math.sin(x / 5.0 + 0.5))
            p[x, y] = a1
            if (x + y) % 2 == 0:
                p[x, y + 1] = a2
    if st.get("extra") == "fireworks":
        for cx, cy, col in ((W - 10, 6, "#ffe066"), (W // 3, 5, "#ff8eb8"))[: max(1, W // 30)]:
            c = hx255(col)
            p[cx, cy] = (255, 255, 255)
            for dx, dy in ((-2, 0), (2, 0), (0, -2), (0, 2), (-2, -2), (2, -2), (-2, 2), (2, 2)):
                if 0 <= cx + dx < W and 0 <= cy + dy < 16:
                    p[cx + dx, cy + dy] = c
    ridge = [19 + int(2.1 * (1 + math.sin(x / 6.0 + 1.1)) + (1 if (x // 5) % 3 == 0 else 0)) for x in range(W)]
    for x in range(W):
        for y in range(ridge[x], 25):
            p[x, y] = hill if y > ridge[x] else ridge_top
    for y in range(25, H):
        for x in range(W):
            p[x, y] = grass2 if y == 25 else (grass if (x + y) % 3 else grass2)
    for _ in range(W // 4):
        p[random.randrange(W), random.randrange(26, H)] = tuft
    for _ in range(W // 9):
        p[random.randrange(1, W - 1), random.randrange(27, H - 1)] = hx255(random.choice(st["flowers"]))
    return im


def build_backdrops_and_theme():
    from PIL import Image

    manifest = load_manifest()
    pals = compute_all_palettes(manifest)

    # Default theme JSON (starry-meadow)
    def_pal = pals["starry-meadow"]["colors"]
    theme_obj = {
        "background": def_pal["ansi0"],
        "foreground": def_pal["foreground"],
        "selection": def_pal["selection"],
        "cursor": def_pal["accent"],
        "ansi": [
            def_pal["ansi0"], "#ff7a7a", "#8fe6a4", "#ffe066", "#8ec5ff", "#cca0ff", "#76e6d0", "#f6f0dc",
            def_pal["ansi8"], "#ff9e9e", "#aef2be", "#ffea8f", "#b0d8ff", "#dec0ff", "#9df2e2", "#fffaf0",
        ],
        "colors": {
            "background": def_pal["background"],
            "foreground": def_pal["foreground"],
            "muted": def_pal["muted"],
            "dim": def_pal["dim"],
            "accent": def_pal["accent"],
            "accent_foreground": def_pal["accent_foreground"],
            "solid": "#8fe6a4",
            "solid_foreground": def_pal["ansi0"],
            "selection": def_pal["selection"],
            "selected": def_pal["selected"],
            "working": def_pal["working"],
            "blocked": "#ff6e68",
            "done": "#8fe6a4",
            "idle": def_pal["idle"],
            "unknown": "#cca0ff",
            "canvas": "#00000000",
            "chrome": def_pal["chrome"],
            "surface": def_pal["surface"],
            "popover": def_pal["popover"],
            "raised": def_pal["raised"],
            "hover": def_pal["hover"],
            "border": def_pal["border"],
            "input": def_pal["input"],
            "ring": def_pal["ring"],
        },
    }
    theme_path = os.path.join(REPO_ROOT, "themes", "usagi-pixel.json")
    with open(theme_path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(theme_obj, fh, indent=2)
        fh.write("\n")

    party_dir = os.path.join(REPO_ROOT, "mods", "usagi-party")
    bd_dir = os.path.join(party_dir, "backdrops")
    os.makedirs(bd_dir, exist_ok=True)
    first_st = manifest["scenes"][0]["stage"]
    draw_backdrop(80, 3, first_st).resize((160, 64), Image.Resampling.NEAREST).save(
        os.path.join(party_dir, "backdrop-stage.png"), optimize=True
    )
    draw_backdrop(36, 5, first_st).resize((72, 64), Image.Resampling.NEAREST).save(
        os.path.join(party_dir, "backdrop-solo.png"), optimize=True
    )
    for sc in manifest["scenes"]:
        sid = sc["id"]
        draw_backdrop(80, 3, sc["stage"]).resize((160, 64), Image.Resampling.NEAREST).save(
            os.path.join(bd_dir, f"{sid}-stage.png"), optimize=True
        )
        draw_backdrop(36, 5, sc["stage"]).resize((72, 64), Image.Resampling.NEAREST).save(
            os.path.join(bd_dir, f"{sid}-solo.png"), optimize=True
        )
    print(f"Generated theme + {len(manifest['scenes'])} scene backdrops OK")


if __name__ == "__main__":
    build_backdrops_and_theme()
