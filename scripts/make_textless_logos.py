"""Felirat nélküli sportlogók készítése: data/<liga> -> data/<liga>_notext.

Csak a stilizált kezdőbetű vagy monogram marad meg (pl. B, KC, NY); a csapatnév,
a városnév és a TM/® jel eltűnik. Az eredeti képek nem változnak.
Kell hozzá: pillow, numpy, scipy, svgelements és az rsvg-convert parancs.
"""
import io
import json
import re
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from svgelements import Path as SvgPath

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
WHITE = (255, 255, 255)
S = 8  # túlmintavételezés az élsimításhoz


class Logo:
    def __init__(self, img):
        self.a = np.array(img.convert("RGBA")).astype(float)
        self.h, self.w = self.a.shape[:2]

    def image(self):
        return Image.fromarray(np.clip(self.a.round(), 0, 255).astype("uint8"), "RGBA")

    # --- maszkok ---
    def _mask(self, draw):
        im = Image.new("L", (self.w * S, self.h * S))
        draw(ImageDraw.Draw(im))
        return np.asarray(im.resize((self.w, self.h), Image.BOX)) / 255

    def poly(self, *pts):
        return self._mask(lambda d: d.polygon([(x * S, y * S) for x, y in pts], fill=255))

    def circle(self, cx, cy, r):
        return self._mask(lambda d: d.ellipse([(cx - r) * S, (cy - r) * S, (cx + r) * S, (cy + r) * S], fill=255))

    def line(self, width, *pts):
        def draw(d):
            d.line([(x * S, y * S) for x, y in pts], fill=255, width=round(width * S), joint="curve")
        return self._mask(draw)

    # --- festés ---
    def paint(self, mask, color):
        m = mask[..., None]
        alpha = self.a[..., 3:] / 255
        out = m + alpha * (1 - m)
        rgb = (np.array(color[:3]) * m + self.a[..., :3] * alpha * (1 - m)) / np.maximum(out, 1e-6)
        self.a = np.concatenate([rgb, out * 255], 2)

    def erase(self, mask):
        self.a[..., 3] *= 1 - mask

    def near(self, color, tol):
        return (np.abs(self.a[..., :3] - np.array(color)).max(2) < tol) & (self.a[..., 3] > 128)

    def drop(self, mask, box=None, ring=None, skip=None, grow=2, clear=False, keep_white=False):
        """A dobozba/gyűrűbe teljesen beleeső foltokat a környezetük színére festi."""
        lab, _ = nd.label(mask, np.ones((3, 3)))
        n = 0
        self.dropped = np.zeros(mask.shape, bool)
        for k, (sy, sx) in enumerate(nd.find_objects(lab), 1):
            x0, x1, y0, y1 = sx.start, sx.stop - 1, sy.start, sy.stop - 1
            if box and not (box[0] <= x0 and box[1] <= y0 and x1 <= box[2] and y1 <= box[3]):
                continue
            if skip and skip(x0, y0, x1, y1):
                continue
            m = lab == k
            if ring:
                ys, xs = np.nonzero(m)
                r = np.hypot(xs + .5 - ring[0], ys + .5 - ring[1])
                if r.min() < ring[2] or r.max() > ring[3]:
                    continue
            n += 1
            big = nd.binary_dilation(m, np.ones((3, 3)), grow)
            if clear:
                self.a[big & ((lab == 0) | m)] = 0
            else:
                edge = nd.binary_dilation(big, np.ones((3, 3)), 2) & ~big & ~mask
                color = np.median(self.a[edge], 0)
                if keep_white:
                    big &= m | (self.a[..., :3].min(2) < 225)
                self.a[big] = color
            self.dropped |= big
        assert n, "nincs törölhető folt"
        return n

    def below(self, y):
        self.a[y:] = 0


def by_ring(color, tol, r0, r1, skip=None, box=None):
    return lambda g: g.drop(g.near(color, tol), ring=(200, 200, r0, r1), skip=skip, box=box)


def by_box(color, tol, *box):
    return lambda g: g.drop(g.near(color, tol), box=box)


def raiders(g):
    g.drop(g.near(WHITE, 110), box=(105, 110, 395, 158))


def pistons(g):
    g.drop(g.near(WHITE, 110), box=(108, 150, 292, 243))
    g.paint(g.poly((104, 196.4), (295, 196.4), (295, 203.6), (104, 203.6)), WHITE)


def warriors(g):
    g.erase(1 - g.circle(200, 195, 137.5))


def rockets(g):
    m = g.near(WHITE, 110)
    g.drop(m, box=(24, 130, 160, 214))
    zone = g.dropped
    g.drop(m, box=(235, 130, 376, 214))
    zone = zone | g.dropped  # a labda széle a betűk alatt is köríves
    disc = g.circle(201.7, 199.5, 115.8)[..., None]
    mix = np.array((6, 25, 34, 255)) * (1 - disc) + np.array((55, 58, 54, 255)) * disc
    g.a[zone] = mix[zone]


def mavericks(g):
    g.drop(g.near((4, 20, 30), 110), box=(130, 40, 268, 80))
    g.paint(g.poly((52, 218), (80, 231), (110, 241), (140, 249), (160, 252.5), (180, 255), (200, 255.7), (220, 255),
                   (240, 252.5), (260, 249), (290, 241), (320, 231), (347, 218), (304, 321), (270, 312), (235, 307),
                   (206, 306), (200, 300), (194, 306), (165, 307), (130, 312), (93, 321)), (0, 100, 177))
    yy, xx = np.mgrid[:g.h, :g.w]
    dx = abs(xx - 200)
    g.a[(g.a[..., 0] > 40) & (((dx < 42) & (yy > 249)) | ((dx >= 42) & (dx < 72) & (yy > 241))) & (yy < 262)] = (0, 100, 177, 255)


def kings_sac(g):
    g.drop(g.near(WHITE, 90), box=(74, 130, 326, 163))
    g.drop(g.near((91, 43, 130), 90), box=(66, 170, 334, 237))


def sixers(g):
    g.drop(g.near(WHITE, 110), ring=(200, 200, 112, 140), skip=lambda x0, y0, x1, y1: y0 > 210)
    blue = g.near((29, 66, 138), 90)
    g.drop(blue, box=(162, 172, 216, 254))
    g.drop(blue, box=(214, 212, 289, 250))
    c = (29, 66, 138)
    g.paint(g.line(4.8, (159, 236.8), (175, 218.5), (195, 199), (215, 180.3)), c)
    g.paint(g.line(5.2, (245.2, 212), (243.8, 224), (241, 237), (236, 250.5)), c)
    g.paint(g.line(4.4, (283, 213), (284.2, 225), (284, 238), (282, 251)), c)


def lakers(g):
    orig = g.a.copy()
    left = orig.copy()  # az L mögötti fehér sávok
    keep_l = g.poly((0, 143), (136, 143), (134, 152), (121, 156), (92, 226), (86, 232), (84, 244), (98, 238), (105, 231),
                    (117, 219), (119, 222), (103, 254), (0, 254))
    purple = np.clip((230 - orig[..., 0]) / 145, 0, 1) * (orig[..., 2] > 60) * keep_l
    lab, _ = nd.label(purple > .3, np.ones((3, 3)))
    main = lab == np.bincount(lab[lab > 0]).argmax()
    purple *= nd.binary_dilation(main, np.ones((3, 3)))
    black = np.clip((250 - orig[..., :3].max(2)) / 215, 0, 1) * (orig[..., 3] / 255)
    black[139:237] = 0
    black[:, :104][:270] = 0
    black[237:264, 280:] *= orig[237:264, 280:, 2] < 60
    left[..., :3] = 255
    left[:, 125:, 3] = 0
    g.a = left
    g.paint(g.circle(194, 201.5, 120), WHITE)
    g.paint(g.circle(194, 201.6, 108.4), (253, 185, 39))
    g.paint(black, (6, 25, 34))
    g.paint(purple, (85, 37, 130))


def knicks(g):
    orig = g.a.copy()
    blue, grey = (29, 66, 138), (160, 163, 166)
    halo, disc = g.circle(255.5, 312.5, 109), g.circle(255.5, 312.5, 100)
    g.a[:] = 0
    g.paint(g.poly((3, 133), (508, 133), (255.5, 462)), WHITE)
    g.paint(halo, WHITE)
    g.paint(g.poly((22, 143), (489, 143), (255.5, 447)), blue)
    g.paint(g.poly((40, 152), (471, 152), (255.5, 432)), grey)
    g.paint(disc, blue)
    m = disc[..., None] * 1.0
    g.a = g.a * (1 - m) + orig * m


def magic(g):
    keep = np.maximum(g.poly(
        (62, 286), (71, 274), (88, 252), (106, 235), (122, 223), (138, 214), (149, 209.5), (148, 212), (172, 206.3), (200, 204),
        (228, 204), (260, 206.5), (262, 205.5), (255, 198), (268, 199.5), (274, 193), (278.5, 202), (292.5, 208.5), (281, 214),
        (281.5, 215.5), (296, 224), (309, 235), (318, 247), (322, 260), (300, 300), (240, 300), (215, 275), (180, 258), (130, 262)),
        g.circle(271, 273, 56.5))
    yy, xx = np.mgrid[:g.h, :g.w]
    blue = (g.a[..., 2] - g.a[..., 0] > 40)
    light = g.a[..., :3].max(2) > 40
    g.a[light & (yy < 218) & (xx > 95) & (xx < 252) & ~((xx > 217) & (xx < 238) & (yy > 206)), :3] = 0
    g.a[blue & (yy < 222) & (xx >= 252), 3] = 0
    g.erase(1 - keep)


def cubs(g):
    g.drop(g.near((204, 52, 51), 80), box=(80, 92, 192, 140))
    g.drop(g.near((14, 51, 134), 110), box=(160, 135, 192, 152))


def orioles(g):
    g.drop(g.near((223, 70, 1), 110), box=(83, 24, 95, 42), grow=1)


def beyond_alpha(*box):
    return lambda g: g.drop(g.a[..., 3] > 25, box=box, clear=True)


RASTER = {
    "LV_Raiders": raiders,
    "NYJ_Jets": by_box(WHITE, 110, 140, 215, 440, 292),
    "PIT_Steelers": by_box((0, 0, 0), 110, 108, 222, 243, 265),
    "ATL_Hawks": by_ring(WHITE, 90, 101, 130),
    "BOS_Celtics": by_ring(WHITE, 90, 108, 141, box=(60, 90, 340, 298)),
    "BKN_Nets": by_ring(WHITE, 110, 106, 141),
    "CHA_Hornets": by_box(WHITE, 90, 86, 183, 318, 255),
    "CHI_Bulls": beyond_alpha(38, 36, 368, 158),
    "CLE_Cavaliers": by_box((190, 150, 92), 80, 104, 95, 296, 173),
    "DAL_Mavericks": mavericks,
    "DEN_Nuggets": by_ring(WHITE, 90, 103, 131),
    "DET_Pistons": pistons,
    "GSW_Warriors": warriors,
    "HOU_Rockets": rockets,
    "IND_Pacers": by_ring((0, 45, 98), 80, 97, 131),
    "LAC_Clippers": by_ring(WHITE, 90, 112, 135),
    "LAL_Lakers": lakers,
    "MEM_Grizzlies": lambda g: g.below(275),
    "MIA_Heat": lambda g: g.below(295),
    "MIL_Bucks": by_box(WHITE, 45, 70, 240, 330, 355),
    "MIN_Timberwolves": by_ring(WHITE, 90, 115, 138),
    "NOP_Pelicans": lambda g: g.below(163),
    "NYK_Knicks": knicks,
    "OKC_Thunder": beyond_alpha(30, 40, 370, 190),
    "ORL_Magic": magic,
    "PHI_76ers": sixers,
    "PHX_Suns": lambda g: g.drop((g.a[..., :3].max(2) > 45) & (g.a[..., 3] > 128), box=(40, 250, 320, 354)),
    "POR_Trail Blazers": lambda g: g.below(210),
    "SAC_Kings": kings_sac,
    "SAS_Spurs": lambda g: g.drop(g.a[..., 3] > 60, skip=lambda x0, y0, x1, y1: y1 > 265, clear=True, grow=3),
    "TOR_Raptors": by_ring(WHITE, 90, 88, 135),
    "UTA_Jazz": lambda g: g.below(272),
    "WAS_Wizards": by_ring(WHITE, 90, 106, 139, skip=lambda x0, y0, x1, y1: 145 < y0 < 180),
    "112_Cubs": cubs,
    "110_Orioles": orioles,
    "111_Red Sox": lambda g: g.a.__setitem__((slice(167, 176), slice(97, 107)), 0),
    "134_Pirates": lambda g: g.a.__setitem__((slice(204, 216), slice(48, 70)), 0),
    "133_Athletics": beyond_alpha(37, 9, 61, 34),
}

# SVG-ből: {csapat: {path sorszáma: törlendő részpath-ok, None = mind}}
VECTOR = {
    "EDM": {3: None, 4: None, 5: None, 6: None},
    "FLA": {0: [0, 1], 7: None},
    "LAK": {11: None, 12: None, 13: None, 14: None},
    "NYR": {3: list(range(4, 23))},
    "TOR": {0: None, 2: list(range(4, 28))},
    "WSH": {0: list(range(7, 19)), 1: None, 2: list(range(1, 10))},
    "SEA": {4: [0, 1]},
    "CGY": {4: None},
}


# Fehér logók: az oldal fehér képkeretén háttér nélkül nem látszanának.
BACKDROP = {"TOR": "#00205B", "TBL": "#00205B", "WSH": "#041E42"}


def subpaths(d):
    out = []
    for sp in SvgPath(d).as_subpaths():
        p = SvgPath(sp)
        out.append((p.d(relative=False), p.bbox()))
    return out


def registered(all_subs):
    """A ® jel részpath-jai: kis kör, benne koncentrikus kör és az R betű."""
    small = [(i, j, b) for i, ss in enumerate(all_subs) for j, (_, b) in enumerate(ss)
             if b and max(b[2] - b[0], b[3] - b[1]) < 34 and b[1] > 250]
    hits = set()
    for i, j, b in small:
        w, h = b[2] - b[0], b[3] - b[1]
        if w < 18 or abs(w - h) > 1.5:
            continue
        inside = [(k, m, c) for k, m, c in small if (k, m) != (i, j) and c[0] > b[0] and c[1] > b[1] and c[2] < b[2] and c[3] < b[3]]
        if len(inside) in (2, 3) and any(1 < c[0] - b[0] < 5 and abs((c[0] + c[2]) - (b[0] + b[2])) < 1.5 for _, _, c in inside):
            hits |= {(i, j)} | {(k, m) for k, m, _ in inside}
    return hits


def vector(svg, team):
    s = svg.read_text(encoding="utf-8")
    found = list(re.finditer(r'<path\b[^>]*?\bd="([^"]*)"[^>]*?>', s))
    subs = [subpaths(m.group(1)) for m in found]
    gone = registered(subs)
    for i, js in VECTOR.get(team, {}).items():
        gone |= {(i, j) for j in (range(len(subs[i])) if js is None else js)}
    for i in reversed(range(len(found))):
        if not any(k == i for k, _ in gone):
            continue
        a, b = found[i].span(1)
        s = s[:a] + " ".join(d for j, (d, _) in enumerate(subs[i]) if (i, j) not in gone) + s[b:]
    if team == "WSH":  # a fehér szegély az egész szóé volt: a megmaradó elemek újat kapnak
        kept = [m.group(0) for m in re.finditer(r"<path\b[^>]*>", s)][2:]
        halo = "".join(re.sub(r'fill="[^"]*"', 'fill="#fff" stroke="#fff" stroke-width="28"', p) for p in kept)
        s = s.replace(kept[0], halo + kept[0], 1)
    png = subprocess.run(["rsvg-convert", "-w", "960", "-h", "640"], input=s.encode(), stdout=subprocess.PIPE, check=True).stdout
    return Logo(Image.open(io.BytesIO(png))), len(gone)


def trademark(g):
    """MLB: a logótól különálló kis TM/® a jobb alsó részen."""
    lab, _ = nd.label(g.a[..., 3] > 110, np.ones((3, 3)))
    n = 0
    for k, (sy, sx) in enumerate(nd.find_objects(lab), 1):
        if sy.start > g.h * .5 and sx.start > g.w * .5 and sx.stop - sx.start < g.w * .2 and sy.stop - sy.start < g.h * .12:
            g.a[nd.binary_dilation(lab == k, np.ones((3, 3)), 3) & ((lab == k) | (lab == 0))] = 0
            n += 1
    return n


def main():
    for folder in ("nfl_logos_flat", "nba_logos_fixed", "mlb_logos_flat", "nhl_logos_new"):
        out = DATA / f"{folder}_notext"
        out.mkdir(exist_ok=True)
        for src in sorted((DATA / folder).glob("*.png")):
            note = ""
            if folder.startswith("nhl"):
                g, n = vector(src.with_suffix(".svg"), src.stem.split("_")[1])
                note = f"{n} részpath"
                back = BACKDROP.get(src.stem.split("_")[1])
                if back:
                    base = Image.new("RGBA", (g.w, g.h), back)
                    base.alpha_composite(g.image())
                    g = Logo(base)
            else:
                g = Logo(Image.open(src))
                key = src.stem.split("_", 1)[1] if folder.startswith("nba") else src.stem
                if key in RASTER:
                    note = f"felirat: {RASTER[key](g)}"
                if folder.startswith("mlb"):
                    note += f" tm: {trademark(g)}"
            if src.stem.split("_")[1] == "NYI":
                islanders(g)
            img = g.image()
            if folder.startswith("nba"):  # a felirat helyén maradt üres rész levágása
                x0, y0, x1, y1 = img.getchannel("A").point(lambda v: 255 * (v > 20)).getbbox()
                img = img.crop((max(x0 - 8, 0), max(y0 - 8, 0), min(x1 + 8, img.width), min(y1 + 8, img.height)))
                if max(img.size) < 300:
                    k = 300 / max(img.size)
                    img = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
            img.save(out / src.name, optimize=True)
            print(src.name, note)


def islanders(g):
    g.drop(g.near((242, 105, 36), 100), box=(232, 360, 740, 590), skip=lambda x0, y0, x1, y1: y1 < 440, grow=3, keep_white=True)
    g.paint(g.poly((346, 446), (353, 497), (372, 497), (490, 471), (500, 425)), WHITE)


if __name__ == "__main__":
    main()
