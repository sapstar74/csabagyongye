"""A Csillagképek témakör térképeinek kirajzolása (data/csillagkepek/*.png).

    python scripts/rajzol_csillagkepek.py <d3-celestial/data mappa>

Csillagok (6 magnitúdóig) és alakzatvonalak: d3-celestial (BSD-licenc, Olaf Frohn),
`npm pack d3-celestial`. Függőség: cairocffi, Pillow. Észak felül, kelet balra, ahogy az égen látszik.
"""
import json
import math
import sys
from pathlib import Path

import cairocffi as cairo
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "data" / "csillagkepek"
W, H = 800, 600
LINES = ("UMa UMi Cas Cyg Lyr Aql Ori Leo Tau Gem Peg And Per Aur Boo CrB Her Dra Cep Del Tri "
         "Cru Sco Cen Car Vel CMa Sgr Cap Aqr Lib Crv Gru Pav TrA CrA Lep Eri Phe Tuc PsA").split()
BARE = "Ori UMa Cas Cru Sco".split()   # vonalak nélkül is


def vec(lon, lat):
    a, d = math.radians(lon), math.radians(lat)
    return (math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d))


def projector(lon0, lat0):
    a0, d0 = math.radians(lon0), math.radians(lat0)

    def f(lon, lat):
        a, d = math.radians(lon) - a0, math.radians(lat)
        c = math.sin(d0) * math.sin(d) + math.cos(d0) * math.cos(d) * math.cos(a)
        if c < -0.2:
            return None
        k = 2 / (1 + c)
        return (-k * math.cos(d) * math.sin(a),
                -k * (math.cos(d0) * math.sin(d) - math.sin(d0) * math.cos(d) * math.cos(a)))
    return f


def color(bv):
    try:
        bv = float(bv)
    except (TypeError, ValueError):
        return (1, 1, 1)
    if bv < 0.1:
        return (.80, .88, 1)
    if bv < 0.6:
        return (1, 1, 1)
    return (1, .93, .78) if bv < 1.2 else (1, .80, .60)


def draw(lines, stars, bare, path):
    pts = [p for seg in lines for p in seg]
    v = [sum(c) for c in zip(*(vec(*p) for p in pts))]
    f = projector(math.degrees(math.atan2(v[1], v[0])), math.degrees(math.atan2(v[2], math.hypot(v[0], v[1]))))
    xy = [f(*p) for p in pts]
    x0, x1 = min(p[0] for p in xy), max(p[0] for p in xy)
    y0, y1 = min(p[1] for p in xy), max(p[1] for p in xy)
    # Az alakzat a kép kb. 70%-a; az apró csillagképek nem nőnek a végtelenbe.
    s = min(.72 * W / max(x1 - x0, 1e-6), .72 * H / max(y1 - y0, 1e-6), H / math.radians(16))
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2

    def px(p):
        q = f(*p)
        return q and (W / 2 + (q[0] - cx) * s, H / 2 + (q[1] - cy) * s)

    surf = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H)
    c = cairo.Context(surf)
    c.set_source_rgb(.035, .055, .13)
    c.paint()
    if not bare:
        c.set_source_rgb(.85, .66, .28)
        c.set_line_width(2.6)
        c.set_line_join(cairo.LINE_JOIN_ROUND)
        for seg in lines:
            for i, p in enumerate(seg):
                (c.line_to if i else c.move_to)(*px(p))
            c.stroke()
    for lon, lat, mag, bv in stars:
        q = px((lon, lat))
        if not q or not (-20 < q[0] < W + 20 and -20 < q[1] < H + 20):
            continue
        r = max(1, 9 - 1.7 * mag) if mag < 4.6 else .9
        c.arc(*q, min(r, 10) + 2, 0, 7)           # sötét udvar, hogy a vonal ne nyelje el
        c.set_source_rgb(.035, .055, .13)
        c.fill()
        c.arc(*q, min(r, 10), 0, 7)
        c.set_source_rgba(*color(bv), 1 if mag < 4.6 else .6)
        c.fill()
    surf.write_to_png(str(path))
    Image.open(path).convert("RGB").quantize(64, dither=0).save(path)   # kisebb fájl


def main(src):
    src = Path(src)
    load = lambda n: json.loads((src / n).read_text(encoding="utf-8"))["features"]  # noqa: E731
    fig = {f["id"]: f["geometry"]["coordinates"] for f in load("constellations.lines.json")}
    stars = sorted(((*f["geometry"]["coordinates"], f["properties"]["mag"], f["properties"]["bv"])
                    for f in load("stars.6.json")), key=lambda s: -s[2])
    OUT.mkdir(parents=True, exist_ok=True)
    for k in LINES:
        draw(fig[k], stars, False, OUT / f"{k.lower()}.png")
    for k in BARE:
        draw(fig[k], stars, True, OUT / f"{k.lower()}-csillagok.png")


if __name__ == "__main__":
    main(sys.argv[1])
