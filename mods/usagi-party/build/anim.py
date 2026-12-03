"""Compose per-character 1:1 native-HD (64-row) pixel animations (Nagano Usagi/Chiikawa sprites + procedural effects)
into COLRv0 + macOS-layered fonts (UsagiDot2).

Exports H=32, STAGE_W=80, SOLO_W=36, SX=16, Canvas(w) for stage_art.py / special_art.py (which stay on the 32-row
stage grid), while character fonts compile at CH=64 (UPM=2048) so every 1px eyebrow, pink inner ear, blush hatch,
and Usagi lower-lip pout renders 1:1 razor-sharp at text_size(64) with identical em-widths!

usage: python anim.py <spr_hd_dir> <fonts_out_dir> <faces_out_dir> <manifest.json> [preview_dir]
"""
import sys, os, json
import numpy as np
from PIL import Image
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import colrfont

NAMES = ['usagi', 'usagi-devil', 'usagi-pajama', 'usagi-angel', 'usagi-magical', 'usagi-chef',
         'usagi-lop', 'usagi-pumpkin', 'usagi-squid', 'usagi-king',
         'chiikawa', 'hachiware', 'rakko', 'momonga', 'kurimanju', 'shisa', 'furuhonya', 'yoroi']
FONT_VERSION = 3  # bumped to v3 for 18-character native-HD H=64 roster
FAMILY = {n: f'UsagiDot{FONT_VERSION} {n}' for n in NAMES}

# magic per character: style (bolt | slash | holy) and colors (core, glow, deep)
MAGIC = {
    'usagi':         ('bolt',  '#fffce0', '#ffe066', '#e6951c'),
    'usagi-devil':   ('slash', '#ffe4ee', '#ff6495', '#a81c4a'),
    'usagi-pajama':  ('holy',  '#e8fff2', '#8cf0b8', '#2fa072'),
    'usagi-angel':   ('holy',  '#ffffff', '#b8e8ff', '#5c9ee6'),
    'usagi-magical': ('bolt',  '#fff0fa', '#ff94dc', '#c63d9a'),
    'usagi-chef':    ('slash', '#fff4dc', '#ffae52', '#d45a1c'),
    'usagi-lop':     ('bolt',  '#fff8e2', '#ffd278', '#d47f2a'),
    'usagi-pumpkin': ('bolt',  '#fff2d0', '#ff8e3c', '#c83a14'),
    'usagi-squid':   ('bolt',  '#f2ffff', '#96ecff', '#3c98d4'),
    'usagi-king':    ('bolt',  '#fffbe0', '#ffd85a', '#c8323c'),
    'chiikawa':      ('slash', '#fff0f6', '#ff9ec2', '#d45082'),
    'hachiware':     ('slash', '#eaf6ff', '#7cc4ff', '#2c72d4'),
    'rakko':         ('slash', '#ffffff', '#e6d8b8', '#8a7652'),
    'momonga':       ('bolt',  '#f4eeff', '#c4a8ff', '#7852d8'),
    'kurimanju':     ('holy',  '#fff8e0', '#f6c252', '#b8681c'),
    'shisa':         ('slash', '#fff6dc', '#ffbc5c', '#d86620'),
    'furuhonya':     ('bolt',  '#fff0f6', '#ff94b8', '#d84266'),
    'yoroi':         ('slash', '#f2f6ff', '#c2d0e6', '#6b7a98'),
}

# 32-row stage grid constants (shared with stage_art.py / special_art.py / lib.js)
H = 32
STAGE_W = 80
SOLO_W = 36
SX = 16
# 64-row native-HD character font constants (exact 2x of the 32-row grid -> identical em-square metrics!)
CH = 64
C_STAGE_W = STAGE_W * 2  # 160
C_SOLO_W = SOLO_W * 2    # 72
C_SX = SX * 2            # 32

STAGE_BASE, SOLO_BASE = 0xE000, 0xE400
BATTLE_BASE = 0xEC00
BATTLE = [('attack', 80, 1), ('hurt', 80, 2), ('guard', 80, 2), ('run', 80, 2), ('swing', 80, 3), ('jump', 80, 1),
          ('beam', 16, 2), ('head', 12, 2), ('wave', 12, 2), ('orb', 12, 2), ('burst', 24, 3), ('arc', 32, 2)]
FLIPPED = {'rest_l', 'eat_l', 'stand_l', 'alert_l'}


def hexc(h, a=255):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


class Canvas:
    """32-row canvas (used by stage_art.py, special_art.py, and 2x-upscaled procedural effects)."""
    def __init__(self, w, h=H):
        self.w = w
        self.h = h
        self.a = np.zeros((h, w, 4), np.float32)

    def px(self, x, y, c):
        x, y = int(round(x)), int(round(y))
        if 0 <= x < self.w and 0 <= y < self.h:
            r, g, b, al = c
            al /= 255.0
            d = self.a[y, x]
            da = d[3]
            oa = al + da * (1 - al)
            if oa <= 0:
                return
            for i, v in enumerate((r, g, b)):
                d[i] = (v * al + d[i] * da * (1 - al)) / oa
            d[3] = oa

    def blit(self, spr, x, y):
        sh, sw = spr.shape[:2]
        for j in range(sh):
            yy = y + j
            if yy < 0 or yy >= self.h:
                continue
            for i in range(sw):
                xx = x + i
                if 0 <= xx < self.w and spr[j, i, 3] > 0:
                    self.px(xx, yy, tuple(int(v) for v in spr[j, i]))

    def blit_2x(self, fx32):
        """Composite a 32-row RGBA array upscaled 2x nearest-neighbor onto this 64-row canvas."""
        up = np.repeat(np.repeat(fx32, 2, axis=0), 2, axis=1)
        self.blit(up, 0, 0)

    def bitmap(self, rows, x, y, cmap):
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch in cmap:
                    self.px(x + i, y + j, cmap[ch])

    def out(self):
        o = np.clip(self.a, 0, 255)
        o[..., 3] = np.clip(self.a[..., 3] * 255, 0, 255)
        return o.round().astype(np.uint8)


# ---------- effects (drawn on 32-row Canvas, upscaled 2x cleanly onto 64-row frames) ----------
def sparkle(cv, x, y, size, c, glow=None):
    if size <= 0:
        return
    cv.px(x, y, c)
    if size >= 2:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            cv.px(x + dx, y + dy, glow or c)
    if size >= 3:
        for dx, dy in ((2, 0), (-2, 0), (0, 2), (0, -2)):
            cv.px(x + dx, y + dy, glow or c)


def bolt(cv, x0, x1, y, m):
    core, glow, deep = hexc(m[1]), hexc(m[2], 230), hexc(m[3], 170)
    for x in range(int(x0), int(x1)):
        cv.px(x, y, core)
        cv.px(x, y - 1, core if x > x0 + 2 else glow)
        cv.px(x, y + 1, glow)
        cv.px(x, y - 2, glow)
        if (x - x0) % 2 == 0:
            cv.px(x, y + 2, deep)
        if (x - x0) % 4 == 1:
            cv.px(x, y - 3, deep)
            cv.px(x, y + 3, (deep[0], deep[1], deep[2], 100))
    for dy in range(-3, 4):
        cv.px(x1, y + dy, core if abs(dy) < 2 else glow)
    for dy in range(-2, 3):
        cv.px(x1 + 1, y + dy, core if abs(dy) < 1 else glow)
    cv.px(x1 + 2, y, core)
    cv.px(x1 + 2, y - 1, glow)
    cv.px(x1 + 3, y, glow)


def slash(cv, x, y, m, big=True):
    core, glow = hexc(m[1]), hexc(m[2], 210)
    arc = [(0, -7), (1, -6), (2, -5), (2, -4), (3, -3), (3, -2), (4, -1), (4, 0), (4, 1), (3, 2), (3, 3), (2, 4), (2, 5), (1, 6), (0, 7)]
    for dx, dy in arc:
        cv.px(x + dx, y + dy, core)
        cv.px(x + dx - 1, y + dy, glow)
        if big:
            cv.px(x + dx - 2, y + dy, hexc(m[3], 140))


def holy(cv, x, y, m, r=2):
    core, glow, deep = hexc(m[1]), hexc(m[2], 220), hexc(m[3], 150)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            d = abs(dx) + abs(dy)
            if d <= r - 1:
                cv.px(x + dx, y + dy, core)
            elif d == r:
                cv.px(x + dx, y + dy, glow)
    for t in (r + 1, r + 2):
        cv.px(x + t, y, deep)
        cv.px(x - t, y, deep)
        cv.px(x, y + t, deep)
        cv.px(x, y - t, deep)


def burst(cv, x, y, m, stage):
    core, glow, deep = hexc(m[1]), hexc(m[2], 230), hexc(m[3], 170)
    if stage == 0:
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                if abs(dx) + abs(dy) <= 2:
                    cv.px(x + dx, y + dy, core if abs(dx) + abs(dy) <= 1 else glow)
        for t in (3, 4, 5):
            for dx, dy in ((t, 0), (-t, 0), (0, t), (0, -t)):
                cv.px(x + dx, y + dy, glow if t < 5 else deep)
        for dx, dy in ((2, 2), (-2, 2), (2, -2), (-2, -2), (3, 3), (-3, 3), (3, -3), (-3, -3)):
            cv.px(x + dx, y + dy, deep)
    else:
        for t in np.linspace(0, 2 * np.pi, 20, endpoint=False):
            cv.px(x + round(6 * np.cos(t)), y + round(5 * np.sin(t)), glow)
        for dx, dy in ((7, 0), (-7, 0), (0, 6), (0, -6)):
            cv.px(x + dx, y + dy, core)
        cv.px(x, y, deep)


def charge(cv, x, y, m, n):
    core, glow = hexc(m[1]), hexc(m[2], 220)
    sparkle(cv, x, y, n, core, glow)


Z4 = ['####', '..#.', '.#..', '####']
Z3 = ['###', '.#.', '###']


def zzz(cv, x, y, f):
    c1, c2 = hexc('#e8e4ff'), hexc('#e8e4ff', 150)
    pts = [(0, 6, Z3, c2), (3, 2, Z4, c1)]
    for i, (dx, dy, bm, c) in enumerate(pts):
        yy = y + dy - f
        cv.bitmap(bm, x + dx + (f % 2), yy, {'#': c})


BANG = ['.#######.', '#wwwrwww#', '#wwwrwww#', '#wwwrwww#', '#wwwrwww#', '#wwwwwww#', '#wwwrwww#', '.#######.', '..#w#....', '..##.....', '..#......']


def bang(cv, x, y):
    cv.bitmap(BANG, x, y, {'#': hexc('#2a1a3a'), 'w': hexc('#fff8e8'), 'r': hexc('#ff4a3d')})


def flower(cv, x, y, petal, stage):
    centre = hexc('#ffe066')
    if stage <= 0:
        return
    if stage == 1:
        cv.px(x, y, hexc('#7fe0a0'))
        return
    cv.px(x, y, centre)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        cv.px(x + dx, y + dy, petal)
    if stage >= 3:
        for dx, dy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
            cv.px(x + dx, y + dy, (petal[0], petal[1], petal[2], 130))
    cv.px(x, y + 2, hexc('#4fa86a'))


def runes(cv, x, y, n, c):
    pattern = [3, 1, 2, 1, 4, 1, 2, 1, 3, 1, 2]
    done = 0
    xx = x
    for i, seg in enumerate(pattern):
        if done >= n:
            break
        if i % 2 == 0:
            for k in range(seg):
                if done >= n:
                    break
                cv.px(xx + k, y, c)
                if (xx + k) % 2 == 0:
                    cv.px(xx + k, y - 1, (c[0], c[1], c[2], 110))
                done += 1
        xx += seg


def circle(cv, cx, cy, rx, ry, c, phase=None, hi=None):
    pts = []
    for t in np.linspace(0, 2 * np.pi, 64, endpoint=False):
        pts.append((int(round(cx + rx * np.cos(t))), int(round(cy + ry * np.sin(t))), t))
    seen = set()
    for x, y, t in pts:
        if (x, y) in seen:
            continue
        seen.add((x, y))
        cv.px(x, y, c)
    if phase is not None:
        for k in range(3):
            t = phase + k * 2 * np.pi / 3
            cv.px(int(round(cx + rx * np.cos(t))), int(round(cy + ry * np.sin(t))), hi)


def shadow(cv, cx, w):
    for dx in range(-w // 2, w // 2 + 1):
        cv.px(cx + dx, H - 1, (10, 12, 30, 90))


# ---------- sprites (native 64-row HD!) ----------
def load(name, spr_dir):
    d = np.load(f'{spr_dir}/{name}.npz')
    poses = {p: d[p] for p in ['idle', 'walk', 'attack', 'read', 'write', 'sleep', 'cheer', 'alert']}
    anchors = dict(zip(['idle', 'walk', 'attack', 'read', 'write', 'sleep', 'cheer', 'alert'], d['anchors']))
    return poses, anchors


def tip_of(spr):
    a = spr[..., 3] > 0
    h, w = a.shape
    cols = np.nonzero(a[int(h * 0.15):int(h * 0.85)].any(0))[0]
    x = cols.max()
    ys = np.nonzero(a[:, x])[0]
    return int(x), int(ys.mean())


def place_hd(cv64, poses, anchors, pose, dx=0, dy=0, flip=False, head=C_SX):
    """Draw a 1:1 native-HD pose onto a 64-row Canvas with head centered at `head`."""
    spr = poses[pose]
    a = anchors[pose]
    if flip:
        spr = spr[:, ::-1]
        a = spr.shape[1] - 1 - a
        head = cv64.w - 1 - head
    x = head - int(round(a)) + dx
    if cv64.w == C_SOLO_W:
        # Keep wide sprites (e.g. Momonga's fluffy tail or Lop Usagi's waving ears) cleanly inside the 72px party card!
        x = max(0, min(cv64.w - spr.shape[1], x))
    y = CH - spr.shape[0] + dy
    if dy < 0 and y < 0:
        y = 0  # never clip tall Usagi ear tips!
    cv64.blit(spr, x, y)
    return x, y


def tip(poses, anchors):
    """Where the attack pose's weapon tip is, in 32-row STAGE coordinates: (dx from SX, row)."""
    tx, ty = tip_of(poses['attack'])
    dtx64 = C_SX - int(round(anchors['attack'])) + tx + 1 - C_SX
    ty64 = CH - poses['attack'].shape[0] + ty
    return int(round(dtx64 / 2)), int(round(ty64 / 2))


def tinted(poses, color, k):
    out = {}
    for p, s in poses.items():
        t = s.astype(float)
        t[..., :3] = t[..., :3] * (1 - k) + np.array(color, float) * k
        out[p] = t.round().astype(np.uint8)
    return out


# speech bubble (11 x 9) and icons (8 x 5)
BUBBLE = ['.#########.', '#wwwwwwwww#', '#wwwwwwwww#', '#wwwwwwwww#', '#wwwwwwwww#', '#wwwwwwwww#', '#wwwwwwwww#',
          '.##w######.', '.#w#.......', '.##........']
MEAT = ['bb......', 'bbmmmm..', '..mhmmm.', '..mmmmMbb', '...MMM.bb']
HEART = ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...']
ICON_COLORS = {'b': '#e8dfcc', 'm': '#b0582a', 'h': '#f09a5a', 'M': '#7a3418', 'r': '#ff4f6a'}


def bubble(cv, x, y, icon, flip=False):
    rows = [r[::-1] for r in BUBBLE] if flip else BUBBLE
    cv.bitmap(rows, x, y, {'#': hexc('#2a1a3a'), 'w': hexc('#fffaf0')})
    iw = max(len(r) for r in icon)
    cv.bitmap(icon, x + 1 + (9 - iw) // 2 + (1 if iw < 9 else 0), y + 1 + (6 - len(icon)) // 2,
              {k: hexc(v) for k, v in ICON_COLORS.items()})


# ---------- animations (64-row HD character + 2x-upscaled crisp effects!) ----------
def animations(name, poses, anchors):
    m = MAGIC[name]
    style = m[0]
    dtx32, TIPY = tip(poses, anchors)
    TIPX = SX + dtx32
    head_top = max(0, (CH - poses['idle'].shape[0]) // 2)
    out = {}

    def frame(w32, ops, flip=False):
        cv64 = Canvas(w32 * 2, CH)
        sh = Canvas(w32, H)
        shadow(sh, w32 - 1 - SX if flip else SX, 14)
        cv64.blit_2x(sh.out())
        for kind, fn in ops:
            if kind == 'hd':
                fn(cv64)
            else:
                fx32 = Canvas(w32, H)
                fn(fx32)
                cv64.blit_2x(fx32.out())
        return cv64.out()

    P = lambda pose, dx=0, dy=0: ('hd', lambda cv: place_hd(cv, poses, anchors, pose, dx, dy))
    PL = lambda pose, dx=0, dy=0: ('hd', lambda cv: place_hd(cv, poses, anchors, pose, dx, dy, flip=True))
    FX = lambda fn: ('fx', fn)

    # rest: asleep with z z z
    out['rest'] = (450, [[P('sleep'), FX(lambda cv, f=f: zzz(cv, SX + 9, head_top + 4, f))] for f in range(4)])

    # stand: idle breathing (gentle 1px dip on 64-row grid)
    out['stand'] = (650, [[P('idle')], [P('idle', 0, 1)]])

    # think: bouncy hop walk along grass road
    def road(cv, f):
        for k in range(0, cv.w + 8, 9):
            x = (k - f * 3) % (cv.w + 8) - 4
            cv.px(x, H - 1, (88, 150, 96, 150))
            cv.px(x + 1, H - 2, (110, 180, 110, 120))
        cv.px(SX - 7 - (f % 2), H - 2, (200, 190, 160, 110))
    out['think'] = (170, [[FX(lambda cv, f=f: road(cv, f)), P('walk' if f % 2 == 0 else 'idle', 0, -1 if f % 2 == 0 else 0)] for f in range(4)])

    # cast: charge -> projectile -> impact
    end = STAGE_W - 6
    span = max(8, end - TIPX)
    steps = [TIPX + 2, TIPX + span // 4, TIPX + span // 2, TIPX + 3 * span // 4]
    def proj(cv, x):
        if style == 'bolt':
            bolt(cv, TIPX, x, TIPY, m)
        elif style == 'slash':
            slash(cv, x, TIPY, m)
        else:
            holy(cv, x, TIPY, m)
    cast = [
        [P('idle')],
        [P('attack'), FX(lambda cv: charge(cv, TIPX, TIPY, m, 1))],
        [P('attack'), FX(lambda cv: charge(cv, TIPX, TIPY, m, 2))],
        [P('attack'), FX(lambda cv: charge(cv, TIPX, TIPY, m, 3))],
    ] + [[P('attack'), FX(lambda cv, x=x: proj(cv, x))] for x in steps] + [
        [P('attack'), FX(lambda cv: burst(cv, end, TIPY, m, 0))],
        [P('attack', -2), FX(lambda cv: burst(cv, end, TIPY, m, 1))],
        [P('idle')],
        [P('idle')],
    ]
    out['cast'] = (90, cast)

    # read: open book with rising sparkles
    rspr = poses['read']
    bx = SX + max(4, (rspr.shape[1] - int(round(anchors['read']))) // 2 - 2)
    by = max(8, (CH - rspr.shape[0] // 2) // 2)
    glow = hexc(m[2], 220)
    def motes(cv, f):
        for k in range(4):
            t = (f + k * 3) % 6
            x = bx - 3 + k * 3
            y = by - 1 - t * 2
            cv.px(x, y, hexc(m[1]) if t < 3 else glow)
            if t < 2:
                cv.px(x, y + 1, (glow[0], glow[1], glow[2], 120))
        sparkle(cv, bx + 7, by - 5 - (f % 3) * 2, 3 if f % 3 == 1 else 2, hexc(m[1]), glow)
        if f % 2 == 0:
            sparkle(cv, bx - 6, by - 9, 2, hexc(m[1]), glow)
    out['read'] = (220, [[P('read'), FX(lambda cv, f=f: motes(cv, f))] for f in range(6)])

    # write: quill writes golden runes
    gold = hexc('#ffd86a')
    wx = SX + max(6, (poses['write'].shape[1] - int(round(anchors['write']))) // 2 + 1)
    wy = max(6, (CH - poses['write'].shape[0]) // 2 + 6)
    def write(cv, f):
        n = min(f * 4, 22)
        runes(cv, wx, wy, n, gold)
        if f >= 3:
            runes(cv, wx, wy + 4, min((f - 3) * 4, 16), gold)
        if f in (2, 4, 6):
            sparkle(cv, wx + min(f * 4, 22), wy + (0 if f < 4 else 4), 2, hexc('#fff6d0'), gold)
    out['write'] = (150, [[P('write'), FX(lambda cv, f=f: write(cv, f))] for f in range(8)])

    # fly: floating with wind streaks
    lift = [0, -1, -2, -3, -2, -1]
    def wind(cv, f):
        for k, (yy, ln) in enumerate(((10, 5), (17, 3), (24, 4))):
            x0 = (SX + 18 - f * 5 + k * 9) % (cv.w + 10) - 5
            for i in range(ln):
                cv.px(x0 + i, yy, (220, 235, 255, 140))
    out['fly'] = (140, [[FX(lambda cv, f=f: wind(cv, f)), P('idle', 0, lift[f]),
                         FX(lambda cv, f=f: [cv.px(SX + dx, H - 1, (200, 220, 255, 100 + 20 * (f % 2))) for dx in (-3, -1, 1, 3)])] for f in range(6)])

    # summon: magic circle on the ground, light pillar rises
    ccx = min(SX + 30, STAGE_W - 12)
    gold2 = hexc('#ffd86a')
    def summon(cv, f):
        rx_ = [3, 6, 9, 9, 9, 9, 9, 6][f]
        circle(cv, ccx, H - 3, rx_, max(1, rx_ // 4), hexc(m[2], 230), phase=f * 0.8, hi=hexc(m[1]))
        if f >= 3:
            hgt = [0, 0, 0, 6, 14, 22, 26, 10][f]
            for yy in range(H - 3 - hgt, H - 3):
                for dx in (-2, -1, 0, 1, 2):
                    al = 160 if abs(dx) <= 1 else 80
                    cv.px(ccx + dx, yy, (gold2[0], gold2[1], gold2[2], al))
        if f >= 5:
            sparkle(cv, ccx + (f % 2) * 4 - 2, H - 3 - [0, 0, 0, 0, 0, 24, 27, 12][f], 3, hexc('#ffffff'), gold2)
    out['summon'] = (130, [[P('attack' if 1 <= f <= 5 else 'idle'), FX(lambda cv, f=f: summon(cv, f))] for f in range(8)])

    # alert: startled "HAA?!" pose + blinking "!" bubble
    ax2 = min(SX + 10, SOLO_W - 10)
    ay2 = 0
    out['alert'] = (380, [[P('alert'), FX(lambda cv: bang(cv, ax2, ay2))], [P('alert', 0, 1)]])

    # victory: jump for joy in blooming flowers!
    pet = [hexc('#ff9ad6'), hexc('#ffffff'), hexc('#a6c8ff'), hexc('#ffd0e8'), hexc('#c8b4ff')]
    spots = [(SX - 10, 27), (SX + 10, 26), (SX + 15, 29), (SX - 4, 29), (SX + 21, 24), (SX + 27, 28), (SX - 12, 22), (SX + 5, 30)]
    def flowers(cv, f):
        for k, (x, y) in enumerate(spots):
            flower(cv, x, y, pet[k % len(pet)], min(3, max(0, f - k // 2)))
    out['victory'] = (170, [[FX(lambda cv, f=f: flowers(cv, f)), P('cheer', 0, -2 if f % 2 == 1 else 0)] for f in range(8)])

    # camp facing-right / facing-left animations (order matches lib.js ANIMS)
    def bub(cv, f, flip):
        icon = None if f == 0 else MEAT if f < 3 else HEART
        if icon:
            x = (cv.w - 1 - SX) - 7 - 11 if flip else SX + 7
            bubble(cv, x, 0, icon, flip)
    out['eat'] = (320, [[P('idle', 0, 1 if f == 2 else 0), FX(lambda cv, f=f: bub(cv, f, False))] for f in range(4)])
    out['eat_l'] = (320, [[PL('idle', 0, 1 if f == 2 else 0), FX(lambda cv, f=f: bub(cv, f, True))] for f in range(4)])
    out['rest_l'] = (450, [[PL('sleep'), FX(lambda cv, f=f: zzz(cv, cv.w - 1 - SX - 15, head_top + 4, f))] for f in range(4)])
    out['stand_l'] = (650, [[PL('idle')], [PL('idle', 0, 1)]])
    def bang_l(cv):
        x = (cv.w - 1 - SX) - 18
        bang(cv, max(0, x), ay2)
    out['alert_l'] = (380, [[PL('alert'), FX(bang_l)], [PL('alert', 0, 1)]])

    return {k: (ms, [(lambda w32, ops=ops, fl=(k in FLIPPED): frame(w32, ops, fl)) for ops in frames]) for k, (ms, frames) in out.items()}


def battle_glyphs(name, poses, anchors):
    """key -> frames (BATTLE order): 64-row HD character poses + 2x-upscaled character-colored battle effects."""
    m = MAGIC[name]
    style = m[0]
    core, glow, deep = hexc(m[1]), hexc(m[2], 230), hexc(m[3], 170)
    dtx32, TY = tip(poses, anchors)
    TX = SX + dtx32
    fade = lambda c, k: (c[0], c[1], c[2], int(c[3] * k))

    def stage(ops):
        cv64 = Canvas(C_STAGE_W, CH)
        sh = Canvas(STAGE_W, H)
        shadow(sh, SX, 14)
        cv64.blit_2x(sh.out())
        for kind, fn in ops:
            if kind == 'hd':
                fn(cv64)
            else:
                fx32 = Canvas(STAGE_W, H)
                fn(fx32)
                cv64.blit_2x(fx32.out())
        return cv64.out()

    def pl(ps, pose, dx=0, dy=0):
        return ('hd', lambda cv: place_hd(cv, ps, anchors, pose, dx, dy))
    FX = lambda fn: ('fx', fn)

    out = {'attack': [stage([pl(poses, 'attack')])]}
    white, red = tinted(poses, (255, 255, 255), 0.75), tinted(poses, (255, 60, 60), 0.4)
    out['hurt'] = [stage([pl(white, 'alert', -5)]), stage([pl(red, 'alert', -2)])]

    def barrier(cv, f):
        k = 1.0 if f == 0 else 0.6
        if style == 'slash':
            for dy in range(-9, 10):
                x = SX + 14 - (abs(dy) > 5) - (abs(dy) > 8)
                y = H - 14 + dy
                cv.px(x, y, fade(core, k))
                cv.px(x - 1, y, fade(glow, k * 0.8))
                if dy % 3 == 0:
                    cv.px(x + 1, y, fade(deep, k))
        elif style == 'holy':
            for t in np.linspace(np.pi, 2 * np.pi, 40):
                cv.px(SX + round(15 * np.cos(t)), H - 1 + round(23 * np.sin(t)), fade(glow, k))
            for t in np.linspace(np.pi * 1.1, np.pi * 1.9, 5):
                sparkle(cv, SX + round(15 * np.cos(t)), H - 1 + round(23 * np.sin(t)), 2, fade(core, k), fade(glow, k))
        else:
            for dy in range(-10, 11):
                x = SX + 13 + (abs(dy) // 4)
                cv.px(x, H - 14 + dy, fade(glow, k))
                if (dy + f) % 4 == 0:
                    cv.px(x + 1, H - 14 + dy, fade(core, k))
            sparkle(cv, SX + 15, H - 14 - 6 + f * 6, 2, fade(core, k), fade(glow, k))
    out['guard'] = [stage([pl(poses, 'idle', -2), FX(lambda cv, f=f: barrier(cv, f))]) for f in range(2)]

    def dust(cv, f):
        for k, (dx, dy) in enumerate(((-8, -1), (-11, -2), (-14, -1), (-17, -3))):
            if (k + f) % 2 == 0:
                cv.px(SX + dx, H - 1 + dy, (214, 204, 176, 150))
    out['run'] = [stage([pl(poses, 'walk', 2, -2), FX(lambda cv: dust(cv, 0))]), stage([pl(poses, 'idle', 4), FX(lambda cv: dust(cv, 1))])]

    def big_arc(cv, x, y, k=1.0):
        pts = [(0, -10), (1, -9), (2, -8), (3, -7), (3, -6), (4, -5), (4, -4), (5, -3), (5, -2), (5, -1), (5, 0), (5, 1),
               (5, 2), (5, 3), (4, 4), (4, 5), (3, 6), (3, 7), (2, 8), (1, 9), (0, 10)]
        for dx, dy in pts:
            cv.px(x + dx, y + dy, fade(core, k))
            cv.px(x + dx - 1, y + dy, fade(glow, k * 0.85))
            cv.px(x + dx - 2, y + dy, fade(deep, k * 0.8))
    out['swing'] = [stage([pl(poses, 'attack', -4)]),
                    stage([pl(poses, 'attack', 4), FX(lambda cv: big_arc(cv, TX + 7, TY))]),
                    stage([pl(poses, 'attack', 2), FX(lambda cv: big_arc(cv, TX + 10, TY, 0.45))])]
    out['jump'] = [stage([pl(poses, 'cheer', 0, -6)])]

    def small2x(w32, draw):
        cv = Canvas(w32, H)
        draw(cv)
        img = cv.out()
        return np.repeat(np.repeat(img, 2, axis=0), 2, axis=1)

    def beam(cv, f):
        for x in range(16):
            cv.px(x, TY, core)
            cv.px(x, TY - 1, core)
            cv.px(x, TY + 1, glow)
            cv.px(x, TY - 2, glow)
            if (x + f) % 2 == 0:
                cv.px(x, TY + 2, deep)
            if (x + f) % 4 == 1:
                cv.px(x, TY - 3, deep)
                cv.px(x, TY + 3, fade(deep, 0.6))
    out['beam'] = [small2x(16, lambda cv, f=f: beam(cv, f)) for f in range(2)]

    def head(cv, f):
        x1 = 6
        for x in range(x1):
            cv.px(x, TY, core)
            cv.px(x, TY - 1, glow)
            cv.px(x, TY + 1, glow)
        for dy in range(-3, 4):
            cv.px(x1, TY + dy, core if abs(dy) < 2 else glow)
        for dy in range(-2, 3):
            cv.px(x1 + 1, TY + dy, core if abs(dy) < 1 else glow)
        cv.px(x1 + 2, TY, core)
        cv.px(x1 + 2, TY - 1, glow)
        cv.px(x1 + 3, TY, glow)
        if f:
            sparkle(cv, x1 - 2, TY - 4, 2, core, glow)
    out['head'] = [small2x(12, lambda cv, f=f: head(cv, f)) for f in range(2)]
    out['wave'] = [small2x(12, lambda cv: slash(cv, 6, TY, m)), small2x(12, lambda cv: slash(cv, 7, TY, m, big=False))]
    out['orb'] = [small2x(12, lambda cv: holy(cv, 6, TY, m, r=2)), small2x(12, lambda cv: holy(cv, 6, TY, m, r=3))]

    def fizzle(cv):
        for k, (dx, dy) in enumerate(((-6, -3), (5, -5), (7, 3), (-4, 5), (0, -7))):
            sparkle(cv, 12 + dx, TY + dy, 2 if k % 2 else 1, core, glow)
    out['burst'] = [small2x(24, lambda cv: burst(cv, 12, TY, m, 0)), small2x(24, lambda cv: burst(cv, 12, TY, m, 1)), small2x(24, fizzle)]

    def xslash(cv, f):
        k = 1.0 if f == 0 else 0.45
        for t in range(-11, 12):
            if f == 1 and abs(t) < 3:
                continue
            for x, y in ((16 + t, 18 + t), (16 + t, 18 - t)):
                cv.px(x, y, fade(core, k))
                cv.px(x, y - 1, fade(glow, k * 0.85))
                cv.px(x + 1, y, fade(deep, k * 0.7))
        if f == 0:
            sparkle(cv, 16, 18, 3, core, glow)
    out['arc'] = [small2x(32, lambda cv, f=f: xslash(cv, f)) for f in range(2)]
    assert [len(out[k]) for k, _, _ in BATTLE] == [n for _, _, n in BATTLE]
    return out


def build_one(args):
    name, spr_dir, fonts_dir, faces_dir, prev_dir = args
    poses, anchors = load(name, spr_dir)
    anims = animations(name, poses, anchors)
    glyphs = []  # (code point, width_64, frame_64)
    n = 0
    for k, (ms, fl) in anims.items():
        for i, f in enumerate(fl):
            glyphs.append((STAGE_BASE + n + i, C_STAGE_W, f(STAGE_W)))
            glyphs.append((SOLO_BASE + n + i, C_SOLO_W, f(SOLO_W)))
        n += len(fl)
    cp = BATTLE_BASE
    bg = battle_glyphs(name, poses, anchors)
    for key, w32, _ in BATTLE:
        for f in bg[key]:
            glyphs.append((cp, w32 * 2, f))
            cp += 1
    frames = [(w, f) for _, w, f in glyphs]
    allpx = np.concatenate([f[f[..., 3] > 0].reshape(-1, 4) for _, f in frames])
    allpx[:, 3] = (np.round(allpx[:, 3] / 17) * 17).astype(np.uint8)
    pal = np.unique(allpx, axis=0)
    if len(pal) > 255:
        rgb = Image.fromarray(allpx[:, :3].reshape(1, -1, 3))
        q = rgb.quantize(colors=200, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        qp = np.array(q.getpalette()[:600]).reshape(-1, 3)
        idx = np.asarray(q).ravel()
        allpx[:, :3] = qp[idx]
        pal = np.unique(allpx, axis=0)
    lut = {tuple(c): i for i, c in enumerate(pal)}

    def cells(f):
        d = {}
        ys, xs = np.nonzero(f[..., 3] > 0)
        for y, x in zip(ys, xs):
            c = f[y, x].copy()
            c[3] = np.uint8(round(c[3] / 17) * 17)
            key = tuple(c)
            if key not in lut:
                key = tuple(pal[((pal.astype(int) - c.astype(int)) ** 2).sum(1).argmin()])
            d.setdefault(lut[key], set()).add((int(x), int(y)))
        return d

    path = f'{fonts_dir}/UsagiDot{FONT_VERSION}-{name}.ttf'
    build_font(path, FAMILY[name], [(cp, w, cells(f)) for cp, w, f in glyphs], [tuple(int(v) for v in c) for c in pal], grid_h=CH)
    colrfont.mac_layers(path)
    if prev_dir:
        np.savez_compressed(f'{prev_dir}/atlas_{name}.npz', **{f'{cp:x}': f for cp, _, f in glyphs})
        st = [f for cp, w, f in glyphs if w == C_STAGE_W and cp < SOLO_BASE][:24]
        cols = 6
        rows = (len(st) + cols - 1) // cols
        pv = Image.new('RGBA', (cols * (C_STAGE_W + 4), rows * (CH + 4)), (22, 30, 70, 255))
        for i, f in enumerate(st):
            pv.alpha_composite(Image.fromarray(f, 'RGBA'), ((i % cols) * (C_STAGE_W + 4), (i // cols) * (CH + 4)))
        pv.save(f'{prev_dir}/{name}_anim_hd.png')
    return name, len(frames), len(pal)


def build_font(path, family, glyph_frames, palette, grid_h=CH):
    from fontTools.fontBuilder import FontBuilder
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    from fontTools.colorLib.builder import buildCOLR, buildCPAL
    U = colrfont.U
    UPM = grid_h * U
    names = ['.notdef', 'space']
    glyphs = {'.notdef': TTGlyphPen(None).glyph(), 'space': TTGlyphPen(None).glyph()}
    metrics = {'.notdef': (C_STAGE_W * U, 0), 'space': (16 * U, 0)}
    cmap = {0x20: 'space'}
    layers = {}
    for cp, w, cells in glyph_frames:
        base = f'g{cp:04X}'
        names.append(base)
        cmap[cp] = base
        metrics[base] = (w * U, 0)
        lay = []
        allc = set()
        for ci, cs in sorted(cells.items()):
            ln = f'{base}_{ci}'
            glyphs[ln] = colrfont.rects_glyph(cs, grid_h)
            names.append(ln)
            metrics[ln] = (w * U, 0)
            lay.append((ln, ci))
            allc |= cs
        glyphs[base] = colrfont.rects_glyph(allc, grid_h) if allc else TTGlyphPen(None).glyph()
        layers[base] = lay
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    glyf = fb.font['glyf']
    for n in names:
        g = glyf[n]
        g.recalcBounds(glyf)
        metrics[n] = (metrics[n][0], getattr(g, 'xMin', 0) if g.numberOfContours else 0)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=UPM, descent=0)
    ps = family.replace(' ', '')
    fb.setupNameTable({'familyName': family, 'styleName': 'Regular', 'uniqueFontIdentifier': ps + '-Regular',
                       'fullName': family + ' Regular', 'psName': ps + '-Regular', 'version': 'Version 2.000'})
    fb.setupOS2(sTypoAscender=UPM, sTypoDescender=0, sTypoLineGap=0, usWinAscent=UPM, usWinDescent=0, fsType=0)
    fb.setupPost()
    fb.font['COLR'] = buildCOLR(layers)
    fb.font['CPAL'] = buildCPAL([[tuple(c / 255 for c in col[:3]) + (col[3] / 255,) for col in palette]])
    fb.save(path)


def manifest(spr_dir):
    poses, anchors = load('usagi', spr_dir)
    anims = animations('usagi', poses, anchors)
    out = {'height': H, 'stageWidth': STAGE_W, 'soloWidth': SOLO_W, 'families': FAMILY, 'anims': {}}
    s = o = 0
    for k, (ms, fl) in anims.items():
        out['anims'][k] = {'ms': ms, 'stage': [STAGE_BASE + s + i for i in range(len(fl))],
                           'solo': [SOLO_BASE + o + i for i in range(len(fl))]}
        s += len(fl)
        o += len(fl)
    cp, out['battle'] = BATTLE_BASE, {}
    for key, w, n in BATTLE:
        out['battle'][key] = {'w': w, 'cps': list(range(cp, cp + n))}
        cp += n
    return out


if __name__ == '__main__':
    spr_dir, fonts_dir, faces_dir, man_path = sys.argv[1:5]
    prev = sys.argv[5] if len(sys.argv) > 5 else None
    only = sys.argv[6].split(',') if len(sys.argv) > 6 else NAMES
    for d in (fonts_dir, faces_dir) + ((prev,) if prev else ()):
        os.makedirs(d, exist_ok=True)
    with open(man_path, 'w', encoding='utf-8') as fh:
        json.dump(manifest(spr_dir), fh, indent=1)
    with Pool(min(12, len(only))) as p:
        for r in p.imap_unordered(build_one, [(n, spr_dir, fonts_dir, faces_dir, prev) for n in only]):
            print(*r, flush=True)
