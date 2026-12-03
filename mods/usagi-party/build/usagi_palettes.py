#!/usr/bin/env python3
"""Generate Usagi Pixel UI palettes (scenes.js, theme JSON) and party card backdrops."""
import os
import sys
import json
import math
import random
import colorsys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ART_DIR = os.environ.get("USAGI_ART_DIR", HERE)
OUT_ROOT = os.environ.get("USAGI_BUILD_DIR", os.path.join(HERE, "generated"))

# Proven dark-mode lightness template (keeps text crisp and readable across all 6 scenes)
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

SCENES = {
    "starry-meadow": dict(
        name="Starry Weeding Meadow", hue=228, sat=0.90,
        frame="#f6ebc4", accent="#ffe066", working="#8ec5ff",
    ),
    "rou-ramen": dict(
        name="Ramen Rou Lantern Alley", hue=18, sat=0.68,
        frame="#fae5c6", accent="#ffbe55", working="#86e0c8",
    ),
    "pudding-hill": dict(
        name="Giant Pudding Twilight", hue=296, sat=0.58,
        frame="#fae4d4", accent="#ffc864", working="#a6c4ff",
    ),
    "pajama-stage": dict(
        name="Pajama Party Night Stage", hue=262, sat=0.76,
        frame="#ece4ff", accent="#95f0c0", working="#9ec4ff",
    ),
    "magical-forest": dict(
        name="Magical Starlight Forest", hue=192, sat=0.82,
        frame="#e2f6f0", accent="#86f2d4", working="#ffe07a",
    ),
    "festival-fireworks": dict(
        name="Yaha Fireworks Festival", hue=252, sat=0.86,
        frame="#f9ebd8", accent="#ffa466", working="#8cb8ff",
    ),
    "starlight-onsen": dict(
        name="Kurimanju Starlight Onsen", hue=198, sat=0.78,
        frame="#e4f2f8", accent="#ffd478", working="#8ce8f0",
    ),
    "omurice-dawn": dict(
        name="Giant Omurice Dawn Meadow", hue=336, sat=0.62,
        frame="#fce8dc", accent="#ffd86a", working="#96c4ff",
    ),
}

STAGES = {
    "starry-meadow": dict(
        sky=["#283078", "#3e489a", "#6e62a8"], glow="#f2b8a0", ridge="#2e5468", hill="#1e3c52",
        ground=["#1e5a54", "#297062"], tuft="#4fa67a", star="#fff2b8", flowers=["#ffe066", "#ffffff", "#9ef0c8"],
    ),
    "rou-ramen": dict(
        sky=["#4a221c", "#6c3424", "#985030"], glow="#ffc468", ridge="#542c24", hill="#3c1e1a",
        ground=["#6e4230", "#7e4e36"], tuft="#b87644", star="#ffe08a", flowers=["#ffbe55", "#ff7854", "#fff0c8"],
    ),
    "pudding-hill": dict(
        sky=["#4c2c6e", "#764688", "#b26894"], glow="#ffd088", ridge="#5e3c68", hill="#42284e",
        ground=["#3e4c52", "#4e6058"], tuft="#88a678", star="#ffe8c4", flowers=["#ffe066", "#ff9ec4", "#ffffff"],
    ),
    "pajama-stage": dict(
        sky=["#261c68", "#3d2c8a", "#5c42a8"], glow="#9ef0c8", ridge="#2e2a6e", hill="#1c1a50",
        ground=["#1e4c58", "#2a6066"], tuft="#64b89a", star="#fff4cc", flowers=["#95f0c0", "#ffe066", "#ffffff"],
        extra="aurora", aurora=["#95f0c0", "#a69cff"],
    ),
    "magical-forest": dict(
        sky=["#143652", "#1e506e", "#2e728a"], glow="#90f2dc", ridge="#1c4a52", hill="#12363e",
        ground=["#18524a", "#226858"], tuft="#50b48c", star="#d8fff6", flowers=["#86f2d4", "#ffe066", "#ffffff"],
    ),
    "festival-fireworks": dict(
        sky=["#1e1658", "#342274", "#542e88"], glow="#ff9e66", ridge="#2c1e5c", hill="#1c1442",
        ground=["#4e3852", "#624658"], tuft="#b88472", star="#ffe8a8", flowers=["#ffa466", "#ffe066", "#ff8eb8"],
        extra="fireworks",
    ),
    "starlight-onsen": dict(
        sky=["#10283c", "#1a3c54", "#28586e"], glow="#7ce8e0", ridge="#1e3c4c", hill="#142a38",
        ground=["#4a3e38", "#5c4c42"], tuft="#78a69a", star="#e4f8ff", flowers=["#ffffff", "#ffd478", "#8ce8f0"],
    ),
    "omurice-dawn": dict(
        sky=["#301e4a", "#5c345c", "#a4586a"], glow="#ffc484", ridge="#4e624e", hill="#34483a",
        ground=["#446c44", "#588250"], tuft="#8ec074", star="#fff0cc", flowers=["#ffffff", "#ffe066", "#ff9eb8"],
    ),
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


def palette(sc):
    p = SCENES[sc]
    base = {k: shift(v, p["hue"], p["sat"]) for k, v in BASE.items()}
    fh, _, fs = colorsys.rgb_to_hls(*hx(p["frame"]))
    _, _, ns = colorsys.rgb_to_hls(*hx(REF_FRAME))
    light = {}
    for k, v in LIGHT.items():
        _, l, s = colorsys.rgb_to_hls(*hx(v))
        light[k] = hexc(colorsys.hls_to_rgb(fh, l, min(1.0, s * (fs / ns if ns else 1))))
    frame, accent, working = p["frame"], p["accent"], p["working"]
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
    return {"layout": layout, "colors": colors}


def draw_backdrop(W, seed, st):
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


def main():
    pals = {sc: palette(sc) for sc in SCENES}
    one = lambda d: "{ " + ", ".join(f'"{k}": "{v}"' for k, v in d.items()) + " }"
    rows = []
    for sc, p in pals.items():
        rows.append(
            f'  {{\n    id: "{sc}", name: "{SCENES[sc]["name"]}",\n'
            f'    layout: {one(p["layout"])},\n'
            f'    colors: {one(p["colors"])},\n  }},'
        )
    js = (
        "// Generated by usagi_palettes.py: the 8 Chiikawa / Usagi background scenes in rotation order,\n"
        "// each with layout block colors (layout) and theme root color overrides (colors).\n"
        "export const SCENES = [\n" + "\n".join(rows) + "\n];\n"
    )
    os.makedirs(os.path.join(OUT_ROOT, "generated/backdrops"), exist_ok=True)
    with open(os.path.join(OUT_ROOT, "generated/scenes.js"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write(js)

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
    with open(os.path.join(OUT_ROOT, "generated/usagi-pixel-theme.json"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(theme_obj, fh, indent=2)
        fh.write("\n")

    # Party card backdrops
    bd = os.path.join(OUT_ROOT, "generated/backdrops")
    draw_backdrop(80, 3, STAGES["starry-meadow"]).resize((160, 64), Image.Resampling.NEAREST).save(
        os.path.join(OUT_ROOT, "generated/backdrop-stage.png")
    )
    draw_backdrop(36, 5, STAGES["starry-meadow"]).resize((72, 64), Image.Resampling.NEAREST).save(
        os.path.join(OUT_ROOT, "generated/backdrop-solo.png")
    )
    for sc, st in STAGES.items():
        draw_backdrop(80, 3, st).resize((160, 64), Image.Resampling.NEAREST).save(os.path.join(bd, f"{sc}-stage.png"))
        draw_backdrop(36, 5, st).resize((72, 64), Image.Resampling.NEAREST).save(os.path.join(bd, f"{sc}-solo.png"))
    print("Palettes + theme + backdrops generated OK:", ", ".join(pals))


if __name__ == "__main__":
    main()
