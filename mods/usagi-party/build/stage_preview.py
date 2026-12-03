"""Draws the Usagi battle stage at native HD (H=64 characters + 2x H=32 stage sprites) from
stage_dump.mjs's output and the UsagiDot3 glyph atlases (atlas_<id>.npz, atlas_monsters|fx|props|special.npz).

usage: python stage_preview.py <repo or herdr home> <plans.json> <atlas dir> <out dir> [gif]
  out: stage_<i>.png (a contact sheet of steps) and, with gif, stage_<i>.gif (every step at its own pace)
"""
import sys, os, json
import numpy as np
from PIL import Image, ImageDraw, ImageFont

Z = 2


class StageRenderer:
    def __init__(self, home, atlas_dir):
        self.home = home
        self.atlas_dir = atlas_dir
        self._atl = {}
        self._strips = {}
        js = open(f'{home}/mods/usagi-pane/stage.js', encoding='utf-8').read()
        self.spec = json.loads(js[js.index('{'):js.rindex('}') + 1])
        self.font12 = ImageFont.truetype(f'{home}/mods/usagi-chrome/fonts/Galmuri11.ttf', 12)
        self.font10 = ImageFont.truetype(f'{home}/mods/usagi-chrome/fonts/Galmuri9.ttf', 10)
        self.font_q = ImageFont.truetype(f'{home}/mods/usagi-chrome/fonts/Galmuri11-Bold.ttf', 22)

    def atlas(self, family):
        name = family.split(' ', 1)[1].lower()
        if name not in self._atl:
            self._atl[name] = np.load(f'{self.atlas_dir}/atlas_{name}.npz')
        return self._atl[name]

    def strip(self, scene, W):
        key = (scene, W)
        if key not in self._strips:
            im = Image.open(f'{self.home}/mods/usagi-party/scenes/{scene}.png').convert('RGBA')
            off = round((self.spec['stripWidth'] - W) * self.spec['anchor'].get(scene, 0.5))
            off = max(0, min(self.spec['stripWidth'] - W, off))
            self._strips[key] = im.crop((off * Z, 0, (off + W) * Z, self.spec['height'] * Z))
        return self._strips[key]

    def frame_at(self, p, t_ms, bg=None):
        if bg is None:
            bg = self.strip(p['scene'], p['W'])
        im = bg.copy()
        W_hd = p['W'] * Z
        H_hd = bg.height
        layer = Image.new('RGBA', (W_hd, H_hd), (0, 0, 0, 0))
        texts = []
        for it in p['items']:
            idx = (t_ms // it['ms']) % len(it['frames'])
            if it.get('text'):
                txt = (it.get('rawFrames') or [''])[idx]
                if txt.strip():
                    texts.append((it['x'] * Z, max(0, it['y'] * Z), txt, it.get('color') or '#ffd35a'))
                continue
            fr = it['frames'][idx]
            at = self.atlas(it['family'])
            box_w = it['w'] * Z
            box_h = 32 * Z
            box = Image.new('RGBA', (box_w, box_h), (0, 0, 0, 0))
            bx = 0
            for cp in fr:
                if cp == 0x20:
                    bx += 8 * Z
                    continue
                k = f'{cp:x}'
                if k not in at.files:
                    continue
                g = at[k]
                if g.shape[0] == 64:
                    gi = Image.fromarray(g, 'RGBA')
                    adv = gi.width
                else:
                    gi = Image.fromarray(g, 'RGBA').resize((g.shape[1] * Z, g.shape[0] * Z), Image.NEAREST)
                    adv = (4 * Z) if (len(fr) > 1 and it['family'].endswith(' Fx')) else gi.width
                if bx < box_w:
                    part_g = gi if bx + gi.width <= box_w else gi.crop((0, 0, box_w - bx, min(gi.height, box_h)))
                    if part_g.width > 0 and part_g.height > 0:
                        box.alpha_composite(part_g, (bx, 0))
                bx += adv
            x_hd, y_hd = it['x'] * Z, it['y'] * Z
            sx, sy = max(0, x_hd), max(0, y_hd)
            cx, cy = sx - x_hd, sy - y_hd
            if cx < box_w and cy < box_h:
                ex = min(box_w, W_hd - x_hd)
                ey = min(box_h, H_hd - y_hd)
                if ex > cx and ey > cy:
                    part = box.crop((cx, cy, ex, ey))
                    if part.width > 0 and part.height > 0:
                        layer.alpha_composite(part, (sx, sy))
        im.alpha_composite(layer)
        if texts:
            dt = ImageDraw.Draw(im)
            dt.fontmode = '1'
            for tx, ty, txt, col in texts:
                for ox, oy in ((-2, 0), (2, 0), (0, -2), (0, 2), (-1, -1), (1, 1), (-1, 1), (1, -1)):
                    dt.text((tx + ox, ty + oy), txt, font=self.font_q, fill=(16, 22, 54, 255))
                dt.text((tx, ty), txt, font=self.font_q, fill=col)
        return im

    def with_log(self, p, im, step, badge=None):
        W = im.width
        panel = Image.new('RGBA', (W, im.height + 34), (20, 26, 60, 255))
        panel.paste(im, (0, 0))
        d = ImageDraw.Draw(panel)
        d.fontmode = '1'
        now, before = p['log']
        i = min(step, len(now) - 1)
        title = p.get('title') or []
        if title:
            tt = title[min(step, len(title) - 1)]
            d.text((W - 8 - d.textlength(tt, font=self.font10), im.height + 19), tt, font=self.font10, fill=(127, 216, 200))
        if badge:
            tw = int(d.textlength(badge, font=self.font10))
            bx0 = W - 8 - tw - 10
            d.rectangle((bx0, im.height + 2, W - 8, im.height + 16), fill=(36, 42, 86, 255), outline=(182, 160, 212, 255))
            d.text((bx0 + 5, im.height + 4), badge, font=self.font10, fill=(255, 224, 102))
        d.text((8, im.height + 3), now[i], font=self.font12, fill=(242, 236, 216))
        d.text((8, im.height + 19), before[i], font=self.font10, fill=(163, 163, 208))
        return panel


if __name__ == '__main__':
    home, plans_path, atlas_dir, out = sys.argv[1:5]
    gif = len(sys.argv) > 5
    os.makedirs(out, exist_ok=True)
    plans = json.load(open(plans_path, encoding='utf-8-sig'))
    ren = StageRenderer(home, atlas_dir)
    for n, p in enumerate(plans):
        bg = ren.strip(p['scene'], p['W'])
        step = p['step']
        L = p['L'] if p['mode'] == 'battle' else 24
        ms_per = step if p['mode'] == 'battle' else 100
        shots = [ren.with_log(p, ren.frame_at(p, s * ms_per, bg), s if p['mode'] == 'battle' else 0) for s in range(L)]
        print(f"{n}: {p['scene']} {p['mode']} {p.get('monster')} L={p['L']} boxes={p['boxes']}")
        cols = 4
        sel = shots[::max(1, len(shots) // 24)][:24]
        sheet = Image.new('RGBA', (cols * sel[0].width, ((len(sel) + cols - 1) // cols) * sel[0].height), (0, 0, 0, 255))
        for i, s in enumerate(sel):
            sheet.paste(s, ((i % cols) * s.width, (i // cols) * s.height))
        sheet.convert('RGB').save(f'{out}/stage_{n}.png')
        if gif:
            fr = [s.convert('RGB').quantize(255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE) for s in shots]
            fr[0].save(f'{out}/stage_{n}.gif', save_all=True, append_images=fr[1:], duration=ms_per, loop=0)
