"""12 profile pictures in the chibi anime style the owner picked (direction A, 2026-12-15).
Big round head, big eyes with 2 highlights, soft hair bumps. Flat fills only, no outlines, no gradients.
Writes public/img/avatars/<key>.svg. Run: python scripts/avatars/draw_anime.py"""
import math
from avatar_shapes import D, d_smooth, d_poly, mirror, dark, desat

OUT = D.parent.parent / "public" / "img" / "avatars"
WHITE, INK, MOUTH, TONGUE, RED = "#FFFCF7", "#2B2230", "#8A3540", "#E2787C", "#E5262B"

# head geometry (viewBox 120, drawn at 1.2x then clipped to the circle)
HX, HW, TY, RY = 60, 38, 60, 41          # skull ellipse
FTOP, FHALF, CHEEK, CHIN = 40, 30, 72, 96  # face
ECY, EDX, EW, EH, BROW, MY = 71, 15.5, 15, 17, 55, 87
SW, SY = 32, 103                           # shoulders


def cel(c, k=.13):
    """rosy shadow tone, like anime skin shading"""
    r, g, b = (int(c[i:i + 2], 16) for i in (1, 3, 5))
    m = [round(v * (1 - k) - (v - t) * k * .6) for v, t in zip((r, g, b), (205, 120, 120))]
    return "#%02X%02X%02X" % tuple(max(0, min(255, v)) for v in m)


class Pic:
    def __init__(s):
        s.parts, s.defs = [], []

    def add(s, pts, fill, sharp=False, clip=None):
        d = d_poly(pts) if sharp else d_smooth(pts)
        s.parts.append(f'<path d="{d}" fill="{fill}"' + (f' clip-path="url(#{clip})"' if clip else "") + "/>")
        return d

    def ring(s, outer, inner, fill, sharp=False):
        d = d_poly if sharp else d_smooth
        s.parts.append(f'<path d="{d(outer)} {d(inner)}" fill="{fill}" fill-rule="evenodd"/>')

    def clipdef(s, cid, d):
        s.defs.append(f'<clipPath id="{cid}"><path d="{d}"/></clipPath>')


def arc(grow=0, a0=180, a1=360, n=10, cx=HX, cy=TY):
    return [(cx + (HW + grow) * math.cos(math.radians(a0 + (a1 - a0) * i / (n - 1))),
             cy + (RY + grow) * math.sin(math.radians(a0 + (a1 - a0) * i / (n - 1)))) for i in range(n)]


def corner(pts):
    return [pts[0] + ("c",)] + pts[1:-1] + [pts[-1] + ("c",)]


def zig(tips, notch):
    """bangs tips [(u, v)] right to left -> tips with notches between them at v=notch"""
    out = []
    for i, (u, v) in enumerate(tips):
        out.append((u, v, "t"))
        if i + 1 < len(tips):
            out.append(((u + tips[i + 1][0]) / 2, notch, "n"))
    return out


def edge(spec, spiky):
    """bangs bottom edge: x = HX + u*HW, y = BROW + v. spiky = sharp tips (boys)"""
    return [(HX + u * HW, BROW + v + 2.5) + (("c",) if k == "n" or spiky else ()) for u, v, k in spec]


def crown_edge(grow=0, bump=2.2, n=13):
    return [(HX + (HW + grow + (bump if i % 2 and 0 < i < n - 1 else 0)) * math.cos(math.radians(180 + 180 * i / (n - 1))),
             TY + (RY + grow + (bump if i % 2 and 0 < i < n - 1 else 0)) * math.sin(math.radians(180 + 180 * i / (n - 1)))) for i in range(n)]


def fringe(p, spec, fill, spiky=False, side_y=TY + 10, bump=2.2):
    top = crown_edge(bump=bump)
    side = [(HX + HW - .6, side_y), (HX + HW * .84, BROW - 2, "c")]
    return p.add(corner(top) + side + edge(spec, spiky) + mirror(side, HX), fill)


def back_hair(p, fill, bottom, flare=0, tips=None):
    top = arc(-1, 170, 370, 12)
    pts = [(top[0][0] - flare, bottom, "c")] + top + [(top[-1][0] + flare, bottom, "c")]
    p.add(pts + [(HX + u, bottom + v, "c") for u, v in (tips or [])], fill)


def ears(p, sk, y=TY + 3):
    for s in (-1, 1):
        x = HX + s * (FHALF - .5)
        p.add([(x, y, "c"), (x + s * 4.4, y - 1), (x + s * 5, y + 4.5), (x + s * 3, y + 10), (x, y + 11, "c")], sk if s < 0 else cel(sk))
        p.add([(x + s * .3, y + 2.4, "c"), (x + s * 2.6, y + 2.6), (x + s * 2.4, y + 7.6), (x + s * .3, y + 8, "c")], cel(sk, .2))


def face_pts(boy):
    """girls: round chibi chin · boys: slimmer cheeks and a short squared chin (owner 2026-12-15)"""
    c, h = HX, FHALF
    if boy:  # slim cheeks, short squared chin (owner 2026-12-15: เหลี่ยมๆ หน่อย)
        right = [(c + h + .4, CHEEK - 12), (c + h - 1.6, CHEEK), (c + h * .68, CHIN - 6), (c + h * .38, CHIN - .4, "c"), (c + h * .2, CHIN + .6)]
        return [(c - h, FTOP), (c + h, FTOP)] + right + mirror(right, c)
    right = [(c + h + .6, CHEEK - 10), (c + h - .4, CHEEK), (c + h * .78, CHIN - 10), (c + h * .42, CHIN - 1.5)]
    return [(c - h, FTOP), (c + h, FTOP)] + right + [(c, CHIN)] + mirror(right, c)


# ---------- clothes ----------
def torso(p, sk, cloth, kind):
    c, nw = HX, 7.5
    p.add([(c - nw, CHIN - 12, "c"), (c + nw, CHIN - 12, "c"), (c + nw + .6, SY + 4, "c"), (c - nw - .6, SY + 4, "c")], sk, sharp=True)
    p.add([(c - nw, CHIN - 4, "c"), (c + nw, CHIN - 4, "c"), (c + nw, CHIN + 3.4), (c, CHIN + 5.4), (c - nw, CHIN + 2.4, "c")], cel(sk, .16))
    if kind == "hijab":
        return
    sw, sy, d = SW + (3 if kind in ("jacket", "polo") else 0), SY, dark(cloth, .22)
    p.add([(c - sw - 6, 122, "c"), (c - sw, sy + 9), (c - sw * .55, sy + 1), (c - 8, sy - 1, "c"), (c + 8, sy - 1, "c"), (c + sw * .55, sy + 1), (c + sw, sy + 9), (c + sw + 6, 122, "c")], cloth)
    p.add([(c + sw * .62, sy + 2), (c + sw, sy + 9), (c + sw + 6, 122, "c"), (c + sw * .66, 122, "c")], dark(cloth, .16))
    lap = [(c - 9, sy - 1.5, "c"), (c - 3, sy + 1), (c, sy + 13, "c"), (c - 6, sy + 15, "c"), (c - 12, sy + 4)]
    if kind == "jacket":  # lapels over a white shirt V
        p.add([(c - 8, sy - 1, "c"), (c + 8, sy - 1, "c"), (c, sy + 13, "c")], WHITE, sharp=True)
        p.add(lap, d), p.add(mirror(lap, c), d)
    elif kind == "polo":  # pointed collar + placket buttons
        col = [(c - 9, sy - 2, "c"), (c - 1, sy + 1, "c"), (c - 3, sy + 7, "c"), (c - 11, sy + 4, "c")]
        p.add(col, light(cloth)), p.add(mirror(col, c), light(cloth, .12))
        p.add([(c - 1.4, sy + 1, "c"), (c + 1.4, sy + 1, "c"), (c + 1.4, sy + 14, "c"), (c - 1.4, sy + 14, "c")], d, sharp=True)
    elif kind == "knit":
        p.add([(c - 9.5, sy - 1.5, "c"), (c + 9.5, sy - 1.5, "c"), (c + 8, sy + 3.2), (c, sy + 5.6), (c - 8, sy + 3.2)], d)
        p.add([(c - 7.6, sy - 1, "c"), (c + 7.6, sy - 1, "c"), (c + 6, sy + 1.8), (c, sy + 3.4), (c - 6, sy + 1.8)], sk)
    elif kind == "hoodie":  # hood rim + strings
        p.add([(c - sw * .7, sy + 6, "c"), (c - 14, sy - 3), (c, sy - 4.5), (c + 14, sy - 3), (c + sw * .7, sy + 6, "c"), (c + 9, sy + 4), (c, sy + 6.4), (c - 9, sy + 4)], d)
        for x in (c - 4.5, c + 3.3):
            p.add([(x, sy + 5, "c"), (x + 1.3, sy + 5, "c"), (x + 1.3, sy + 15, "c"), (x, sy + 15, "c")], WHITE, sharp=True)
    elif kind == "cardigan":  # V over cream blouse with round collar tips
        p.add([(c - 9, sy - 1.5, "c"), (c + 9, sy - 1.5, "c"), (c, sy + 16, "c")], "#F1E8D8", sharp=True)
        tip = [(c - 9.5, sy - 1.5, "c"), (c - 2, sy + 1.5), (c - .6, sy + 5.6), (c - 6, sy + 7.4)]
        p.add(tip, WHITE), p.add(mirror(tip, c), "#E6DED2")
        side = [(c - 11, sy - 1, "c"), (c - 9, sy - 1.5, "c"), (c, sy + 16, "c"), (c - 3, sy + 24, "c")]
        p.add(side, d), p.add(mirror(side, c), d)
    else:  # crew: round neck rib in a contrast colour
        p.add([(c - 9.5, sy - 1.5, "c"), (c + 9.5, sy - 1.5, "c"), (c + 8, sy + 3.4), (c, sy + 5.8), (c - 8, sy + 3.4)], kind)


def light(c, k=.25):
    r, g, b = (int(c[i:i + 2], 16) for i in (1, 3, 5))
    return "#%02X%02X%02X" % tuple(round(v + (255 - v) * k) for v in (r, g, b))


# ---------- face ----------
def eye(p, cx, s, iris, boy):
    """s = -1 left eye on screen, +1 right. Boys get shorter, narrower eyes with a flat lash line"""
    w, h = EW * (.94 if boy else 1), EH * (.76 if boy else 1)
    cy = ECY + (1.6 if boy else 0)
    q = lambda u, v: (cx + s * w * u, cy + h * v)
    p.add([q(-.48, -.2), q(-.2, -.38), q(.15, -.4), q(.45, -.22), q(.42, .28), q(0, .48), q(-.4, .3)], WHITE)
    iw, ix, top = w * (.6 if boy else .68), cx + s * w * .03, cy - h * .42
    p.add([(ix - iw / 2, top, "c"), (ix + iw / 2, top, "c"), (ix + iw / 2 + .3, cy + h * .1), (ix + iw * .32, cy + h * .45), (ix - iw * .32, cy + h * .45), (ix - iw / 2 - .3, cy + h * .1)], iris)
    p.add([(ix - iw / 2, top, "c"), (ix + iw / 2, top, "c"), (ix + iw / 2 + .2, cy - h * .02), (ix, cy + h * .06), (ix - iw / 2 - .2, cy - h * .02)], dark(iris, .38))
    pr, py = iw * .24, cy + h * .02
    p.add([(ix, py - h * .2), (ix + pr, py - h * .06), (ix + pr * .9, py + h * .14), (ix, py + h * .2), (ix - pr * .9, py + h * .14), (ix - pr, py - h * .06)], dark(iris, .62))
    hx0, r = ix - iw * .2, iw * .2
    p.add([(hx0, cy - h * .26), (hx0 + r, cy - h * .16), (hx0 + r * .8, cy), (hx0 - r * .1, cy + h * .04), (hx0 - r, cy - h * .06), (hx0 - r * .9, cy - h * .2)], WHITE)
    r2, x2, y2 = iw * .1, ix + iw * .22, cy + h * .25
    p.add([(x2, y2 - r2), (x2 + r2, y2), (x2, y2 + r2), (x2 - r2, y2)], WHITE)
    th = .2 if boy else .17
    flick = -.22 if boy else -.3
    lash = [q(-.5, -.18), q(-.22, -.5), q(.16, -.54), q(.5, -.36), q(.6, flick), q(.52, -.16), q(.4, -.22), q(.15, -.54 + th), q(-.2, -.5 + th), q(-.47, -.1)]
    p.add(corner(lash[:5]) + lash[5:], INK)


def closed_eye(p, cx, s):
    w, h, cy, t = EW, EH, ECY + EH * .05, 2.7
    x0, x1 = cx - w * .44, cx + w * .44
    p.add([(x0, cy + 1.2, "c"), (cx - w * .12, cy - h * .2), (cx + w * .12, cy - h * .2), (x1, cy + 1.2, "c"),
           (x1 - .9, cy + 1.2 + t * .5, "c"), (cx + w * .1, cy - h * .2 + t), (cx - w * .1, cy - h * .2 + t), (x0 + .9, cy + 1.2 + t * .5, "c")], INK)
    o = cx + s * w * .44
    p.add([(o, cy + 1, "c"), (o + s * 2.4, cy - .6, "c"), (o + s * 1, cy + 1.8, "c")], INK, sharp=True)


def brows(p, lift, c, boy):
    """boys: thick, straight, slightly angled up at the outer end"""
    for s in (-1, 1):
        x0, x1 = HX + s * (EDX - EW * .44), HX + s * (EDX + EW * .42)
        y = BROW + lift + (2.6 if boy else 0)
        if boy:
            p.add([(x0, y + .6, "c"), (x1, y - 1.6, "c"), (x1 - s * .4, y + 1.2, "c"), (x0 + s * .2, y + 3.2, "c")], c, sharp=True)
        else:
            p.add([(x0, y + 1.2, "c"), ((x0 + x1) / 2, y - 1 - (lift < 0) * .6), (x1, y + .4, "c"), (x1 - s * .4, y + 1.4, "c"), ((x0 + x1) / 2, y + .5), (x0 + s * .2, y + 2.2, "c")], c)


def mouth(p, kind):
    c, y, k = HX, MY, .85
    X = lambda u: c + u * k
    if kind == "smirk":
        p.add([(X(-3.2), y - .2, "c"), (X(.4), y + 1.4), (X(3.8), y - 1.2, "c"), (X(3.6), y - .1), (X(.4), y + 2.6), (X(-2.8), y + .7, "c")], MOUTH)
    elif kind == "open":
        p.add([(X(-2.6), y, "c"), (X(2.6), y, "c"), (X(2), y + 2.4), (X(0), y + 3.4), (X(-2), y + 2.4)], MOUTH)
        p.add([(X(-1.4), y + 2.4, "c"), (X(1.4), y + 2.4, "c"), (X(.8), y + 3.2), (X(-.8), y + 3.2)], TONGUE)
    elif kind == "grin":
        p.add([(X(-4), y - .6, "c"), (X(4), y - .6, "c"), (X(3), y + 3), (X(0), y + 4.8), (X(-3), y + 3)], MOUTH)
        p.add([(X(-2.4), y + 2.8, "c"), (X(2.4), y + 2.8, "c"), (X(1.4), y + 4.2), (X(-1.4), y + 4.2)], TONGUE)
    else:  # gentle closed smile
        p.add([(X(-3.4), y - .8, "c"), (X(0), y + 1.2), (X(3.4), y - .8, "c"), (X(3.1), y + .3), (X(0), y + 2.4), (X(-3.1), y + .3)], MOUTH)


def blush(p, sk, boy):
    c = cel(sk, .1) if boy else "#F1A097"
    y = ECY + EH * .62
    for s in (-1, 1):
        x = HX + s * (EDX + 2)
        p.add([(x - 4.6, y + .4), (x - 1.6, y - 1.6), (x + 4.4, y - 1.2), (x + 4.6, y + .6), (x + 1.4, y + 2.2), (x - 4.2, y + 2)], c)


def shine(p, hl, clip):
    for a0, a1, r0 in ((205, 232, .74), (240, 256, .76)):
        out = arc(-HW * (1 - r0 - .1), a0, a1, 4)
        inn = arc(-HW * (1 - r0 + .02), a0, a1, 4)[::-1]
        p.add(corner(out) + inn[1:-1], hl, clip=clip)


def bangs_shadow(p, sk, spec, spiky):
    top = arc()
    p.add(corner(top) + edge([(u, v + 3, k) for u, v, k in spec], spiky), cel(sk, .15), clip="face")


# ---------- extras per person ----------
def cap_hat(p, sk):
    """baseball cap worn a little turned: 6-panel crown that covers all the hair, eyelets,
    top button, and a curved peak that sticks out past the head on the left with a shadow under it"""
    c, cb, ct, hw = HX, BROW - 4, TY - RY - 2, HW + 1.6  # owner 2026-12-15: smaller cap, still covering the hair
    crown = [(c - hw, cb, "c"), (c - hw - .6, cb - 12), (c - hw + 6, ct + 12), (c - 16, ct + 1.6), (c, ct), (c + 16, ct + 1.6), (c + hw - 6, ct + 12), (c + hw + .6, cb - 12), (c + hw, cb, "c")]
    dc = p.add(crown, RED)
    p.clipdef("capc", dc)
    p.add([(c + 12, ct - 2), (c + hw + 4, ct + 8), (c + hw + 4, cb + 2, "c"), (c + 20, cb + 2, "c"), (c + 21, ct + 14)], dark(RED, .16), clip="capc")
    for s in (-1, 1):  # panel seams curving from the button to the band
        p.add([(c + s * .8, ct + .4), (c + s * 13, ct + 8), (c + s * 21, cb - 1, "c"), (c + s * 19.4, cb - 1, "c"), (c + s * 11.6, ct + 9), (c - s * .2, ct + 1.6)], dark(RED, .32), clip="capc")
        p.add([(c + s * 8.6, ct + 15), (c + s * 10, ct + 16.4), (c + s * 8.6, ct + 17.8), (c + s * 7.2, ct + 16.4)], dark(RED, .4))
    p.add([(c - 3, ct + 1, "c"), (c - 2, ct - 2.2), (c + 2, ct - 2.2), (c + 3, ct + 1, "c")], dark(RED, .3))
    # shadow of the peak on the forehead and bangs
    p.add([(c - FHALF, cb + 1, "c"), (c + FHALF, cb + 1, "c"), (c + FHALF, cb + 7), (c, cb + 10.4), (c - FHALF, cb + 7)], cel(sk, .2), clip="face")
    peak = [(c - hw - 6, cb + 4, "c"), (c - hw + 4, cb - 3), (c, cb - 3.6), (c + hw - 6, cb - 2), (c + hw - 2, cb + 1, "c"),
            (c + hw - 10, cb + 4.6), (c, cb + 8), (c - hw + 2, cb + 9.4), (c - hw - 4.6, cb + 7.4, "c")]
    p.add(peak, dark(RED, .06))
    p.add([(c - hw - 4.6, cb + 7.4, "c"), (c - hw - 6, cb + 4, "c"), (c - hw + 2, cb + 5.6), (c, cb + 4.6), (c + hw - 2, cb + 1, "c"),
           (c + hw - 10, cb + 4.6), (c, cb + 8), (c - hw + 2, cb + 9.4)], dark(RED, .45))


def cap_hair(p, hair):
    """only short tufts below the band: sideburns and a few locks under the peak"""
    for s in (-1, 1):
        x = HX + s * (FHALF + 1)
        p.add([(x + s * 2.6, BROW - 6, "c"), (x - s * 7, BROW - 4), (x - s * 6, BROW + 4, "c"), (x - s * 3.4, BROW + 1.6), (x - s * 1.6, TY + 8, "c"), (x + s * 1.2, TY + 6)], hair)
    for u in (-.42, -.1, .24):
        x = HX + u * HW
        p.add([(x - 4, BROW - 3, "c"), (x + 5, BROW - 3, "c"), (x + 1.4, BROW + 4.6, "c")], hair, sharp=True)


def moustache(p, c, wide=1.0):
    """wide > 1 = droopy old-man moustache that runs past the mouth corners"""
    w = 8.4 * wide
    p.add([(HX - w, MY + (1.6 if wide > 1 else -.4), "c"), (HX - w * .62, MY - 4.6), (HX - 2, MY - 5.4), (HX, MY - 3.8, "c"), (HX + 2, MY - 5.4), (HX + w * .62, MY - 4.6), (HX + w, MY + (1.6 if wide > 1 else -.4), "c"),
           (HX + w * .5, MY - 1.2), (HX, MY - 1.4, "c"), (HX - w * .5, MY - 1.2)], c)


def chin_beard(p, c):
    """short beard along the jaw that fully covers the chin (owner 2026-12-15), open only around the mouth"""
    h = FHALF  # follows the boy jaw from face_pts, 1-2 units outside it
    right = [(HX + h + 1, CHEEK - 8, "c"), (HX + h - .6, CHEEK), (HX + h * .68 + 1.6, CHIN - 5.4), (HX + h * .38 + 1.4, CHIN + 1.4, "c"), (HX + h * .2, CHIN + 2.8)]
    inner = [(HX + h - 4, CHEEK + 1), (HX + 12, MY + 1), (HX + 6, MY + 4.4), (HX, MY + 5)]
    p.add(mirror(right, HX)[::-1] + right[::-1] + inner + mirror(inner, HX)[1:], c)


def glasses(p, c):
    for s in (-1, 1):
        cx, cy, w, h = HX + s * EDX, ECY + 2, 11.6, 9
        outer = [(cx - w, cy - h, "c"), (cx + w, cy - h, "c"), (cx + w, cy + h, "c"), (cx - w, cy + h, "c")]
        inner = [(cx - w + 1.8, cy - h + 1.8, "c"), (cx + w - 1.8, cy - h + 1.8, "c"), (cx + w - 1.8, cy + h - 1.8, "c"), (cx - w + 1.8, cy + h - 1.8, "c")]
        p.ring([pt[:2] for pt in outer], [pt[:2] for pt in inner], c, sharp=True)
        p.add([(cx - w + 3, cy - h + 3, "c"), (cx - w + 6.4, cy - h + 3, "c"), (cx - w + 3, cy - h + 7.6, "c")], "#FFFFFF66", sharp=True)
    p.add([(HX - 4, ECY - 4.6, "c"), (HX + 4, ECY - 4.6, "c"), (HX + 4, ECY - 2.8, "c"), (HX - 4, ECY - 2.8, "c")], c, sharp=True)


def headphones(p):
    band, bd, pad = "#2E3238", "#1C1F23", "#E0604A"
    outer = arc(5, 190, 350, 10)
    inner = arc(1.4, 350, 190, 10)
    p.add(corner(outer) + corner(inner), band)
    for s in (-1, 1):
        x = HX + s * (FHALF + 4)
        cup = [(x - 6, TY - 4, "c"), (x + 6, TY - 4, "c"), (x + 7.4, TY + 2), (x + 7.4, TY + 12), (x + 6, TY + 17, "c"), (x - 6, TY + 17, "c"), (x - 7.4, TY + 12), (x - 7.4, TY + 2)]
        p.add(cup, band if s < 0 else bd)
        p.add([(x - s * 1.6, TY + 1, "c"), (x + s * 1, TY + 1, "c"), (x + s * 1, TY + 12, "c"), (x - s * 1.6, TY + 12, "c")], pad, sharp=True)


def buns(p, hair, tie):
    for s in (-1, 1):
        cx, cy, r = HX + s * 25, TY - RY + 8, 11
        lobe = [(cx + r * math.cos(a) * (1 + .07 * math.sin(3 * a)), cy + r * .92 * math.sin(a)) for a in (2 * math.pi * i / 9 for i in range(9))]
        p.add(lobe, hair if s < 0 else dark(hair, .2))
        p.add([(cx - s * 6, cy - 4), (cx - s * 2, cy - 7.4), (cx + s * 1, cy - 6.4), (cx - s * 3.6, cy - 3)], light(hair, .22))
    return lambda: [p.add([(HX + s * 17, TY - RY + 15, "c"), (HX + s * 24, TY - RY + 11.6, "c"), (HX + s * 25.4, TY - RY + 15.6, "c"), (HX + s * 18.6, TY - RY + 19, "c")], tie, sharp=True) for s in (-1, 1)]


def ponytail(p, hair, tie):
    p.add([(HX + 26, TY - 34), (HX + 40, TY - 30), (HX + 48, TY - 12), (HX + 50, TY + 12), (HX + 46, TY + 34), (HX + 40, TY + 46, "c"), (HX + 38, TY + 30), (HX + 40, TY + 8), (HX + 36, TY - 14), (HX + 28, TY - 24)], hair)
    p.add([(HX + 42, TY - 22), (HX + 48, TY - 4), (HX + 48, TY + 20), (HX + 44, TY + 38, "c"), (HX + 43.4, TY + 14), (HX + 42, TY - 8)], dark(hair, .22))
    return lambda: p.add([(HX + 27.6, TY - 29, "c"), (HX + 34.6, TY - 34.4, "c"), (HX + 38.4, TY - 29, "c"), (HX + 31.4, TY - 23.6, "c")], tie, sharp=True)


def grandma_bun(p, hair):
    c, top, r = HX, TY - RY, 9.5
    lobe = lambda x, y, rx, ry: [(x + rx * math.cos(a) * (1 + .08 * math.sin(3 * a)), y + ry * math.sin(a)) for a in (2 * math.pi * i / 8 for i in range(8))]
    p.add(lobe(c - r * .35, top - r * .3, r * .8, r * .72), hair)
    p.add(lobe(c + r * .45, top - r * .2, r * .7, r * .66), "#ABA4BE")
    p.add([(c - r * 1.5, top - r * .9, "c"), (c - r * 1.3, top - r * 1.1, "c"), (c + r * 1.4, top + r * .2, "c"), (c + r * 1.2, top + r * .4, "c")], "#8A5A3C", sharp=True)


def hijab_scarf(p, scarf):
    sd = dark(scarf, .22)
    p.add([(16, 122, "c"), (18, 104), (30, 94), (46, 90), (60, 94), (74, 90), (90, 94), (102, 104), (104, 122, "c")], scarf)
    p.add([(70, 96), (88, 92), (100, 104), (94, 110), (80, 104)], sd)
    outer = [(HX - HW - 4, TY + 6), (HX - HW, TY - 22), (HX - 22, TY - RY - 2), (HX, TY - RY - 5), (HX + 22, TY - RY - 2), (HX + HW, TY - 22), (HX + HW + 4, TY + 6), (HX + HW, TY + 30), (HX + 26, CHIN + 4), (HX, CHIN + 8), (HX - 26, CHIN + 4), (HX - HW, TY + 30)]
    inner = [(HX - FHALF + 1, FTOP + 6), (HX - 14, FTOP - 1), (HX, FTOP - 2), (HX + 14, FTOP - 1), (HX + FHALF - 1, FTOP + 6), (HX + FHALF + .4, CHEEK - 6), (HX + FHALF - 2, CHEEK + 6), (HX + FHALF * .72, CHIN - 9), (HX + FHALF * .36, CHIN - 1.6), (HX, CHIN), (HX - FHALF * .36, CHIN - 1.6), (HX - FHALF * .72, CHIN - 9), (HX - FHALF + 2, CHEEK + 6), (HX - FHALF - .4, CHEEK - 6)]
    p.add([(HX - 26, FTOP - 1, "c"), (HX + 26, FTOP - 1, "c"), (HX + FHALF, FTOP + 6), (HX, FTOP + 2.6), (HX - FHALF, FTOP + 6)], "#F1E6D6")
    p.ring(outer, inner, scarf)
    p.add([(HX + 16, TY - RY - 1), (HX + HW, TY - 20), (HX + HW + 4, TY + 6), (HX + HW, TY + 30), (HX + 26, CHIN + 4, "c"), (HX + 33, TY + 22), (HX + 34, TY - 4), (HX + 28, TY - 24)], sd)
    p.add(arc(-HW * .2, 205, 240, 5)[:1] + [(HX - 24, TY - 30), (HX - 12, TY - RY + 2), (HX - 20, TY - 28, "c")], light(scarf, .2))


# ---------- people ----------
# boy: shorter eyes + thick straight brows + squarer jaw + no pink blush (owner 2026-12-15: driver should read as a man)
PEOPLE = {
    "driver": dict(bg="#7BA3B8", skin="#F0C4A2", hair="#17171A", hl="#45454D", iris="#35679A", cloth="#33415C", top="jacket", mouth="smirk", brow=0, boy=True,
                   bangs=zig([(.9, -11), (.62, -7), (.34, -3), (.06, -1), (-.24, -4), (-.54, -8), (-.86, -12)], -14), back="crop", crop=True),  # owner 2026-12-16: short men's crop, open forehead, sides above the ears
    "long": dict(bg="#A497C4", skin="#F8DAC6", hair="#5E3427", hl="#8E5540", iris="#A9662F", cloth="#3D8A80", top="knit", mouth="open", brow=-1,
                 bangs=[(.86, 2, "t"), (.5, -2, "n"), (.3, 2.5, "t"), (.08, -10, "n"), (-.15, 2, "t"), (-.38, -4, "n"), (-.62, 2.5, "t"), (-.86, 0, "t")], back="long", locks=True),
    "cap": dict(bg="#E0B054", skin="#F5CEB0", hair="#4A3327", hl="#6E4D3B", iris="#7A4A2C", cloth="#4A5C7B", top="hoodie", mouth="grin", brow=-1, boy=True, back="short"),
    "grandma": dict(bg="#8A7468", skin="#F3D3BE", hair="#DCD8E4", hl="#FFFFFF", iris=None, cloth="#6E8C69", top="cardigan", mouth="gentle", brow=1,
                    bangs=zig([(.82, -6), (.3, -9), (-.3, -8), (-.82, -6)], -14), back="grandma"),
    "beard": dict(bg="#8FB39A", skin="#C58E68", hair="#4A3226", hl="#7A5638", iris="#5A3A22", cloth="#8A3B4A", top="polo", mouth="smirk", brow=0, boy=True,
                  bangs=zig([(.9, -9), (.55, -7), (.2, -8.4), (-.16, -6.4), (-.5, -8), (-.88, -10)], -13), back="short", stache="#2E1F17", beard="#3A271D"),
    "buns": dict(bg="#9ED3C3", skin="#F0C29E", hair="#2E211B", hl="#56423A", iris="#5B3A2A", cloth="#6B4FA0", top="#F0E4F2", mouth="grin", brow=-2,
                 bangs=zig([(.8, 0), (.44, 3), (.1, 1.5), (-.26, 3.4), (-.62, 1), (-.88, -2)], -6), back="short", tie="#E0708A"),
    "bob": dict(bg="#D4878F", skin="#F6D2B8", hair="#3B2A2E", hl="#6A5258", iris="#6B3F4A", cloth="#F2EDE4", top="#C9727C", mouth="gentle", brow=-.5,
                bangs=[(.92, 3.4, "t"), (.62, 1.4, "n"), (.4, 4, "t"), (.16, 1.6, "n"), (-.08, 4.2, "t"), (-.32, 1.6, "n"), (-.56, 4, "t"), (-.8, 1.4, "n"), (-.94, 3.6, "t")], back="bob", locks=True),
    "glasses": dict(bg="#8E9BB0", skin="#EDBD98", hair="#1E1A19", hl="#4A4342", iris="#3E2E26", cloth="#B5603A", top="#F2E6D6", mouth="smirk", brow=.4, boy=True,
                    bangs=[(.9, -8, "t"), (.6, -3, "n"), (.4, 2, "t"), (.12, -5, "n"), (-.16, 0, "t"), (-.46, -6, "n"), (-.86, -9, "t")], back="short", specs="#26262B"),
    "phones": dict(bg="#6FA9A6", skin="#D59C74", hair="#2B201B", hl="#5A4A40", iris="#4A3020", cloth="#D9A23A", top="hoodie", mouth="open", brow=-1, boy=True,
                   bangs=zig([(.9, -2), (.62, 3), (.34, 1), (.06, 5), (-.22, 2), (-.5, 4.6), (-.78, 1), (-.92, -4)], -7), back="short", phones=True),
    "grandpa": dict(bg="#B5AE6A", skin="#E4B696", hair="#B9B4AE", hl="#E2DED8", iris="#4E3A2C", cloth="#34466B", top="polo", mouth="gentle", brow=1.2, boy=True,
                    back="bald", stache="#E2DED8"),
    "hijab": dict(bg="#E09A7E", skin="#DDA680", hair=None, hl=None, iris="#4A2E22", cloth="#3F3552", top="hijab", mouth="open", brow=-1, scarf="#2E7470"),
    "ponytail": dict(bg="#5E7FA0", skin="#F0C09C", hair="#9A3E24", hl="#C2633F", iris="#4F7A3A", cloth="#EDE3D0", top="#2F3E66", mouth="grin", brow=-1.4,
                     bangs=[(.9, -8, "t"), (.5, -4, "n"), (.2, 1, "t"), (-.1, -3, "n"), (-.36, 3, "t"), (-.64, 1, "n"), (-.92, 3.5, "t")], back="pony", tie="#E8C04A"),
}


def person(p, who):
    cf = PEOPLE[who]
    sk, hair, boy = cf["skin"], cf["hair"], cf.get("boy", False)
    hs = dark(hair, .3) if hair else None
    late = []  # pieces drawn above the front hair (hair ties)
    if who == "grandma":
        grandma_bun(p, hair)
    back = cf.get("back")
    if back == "pony":
        late.append(ponytail(p, hair, cf["tie"]))
    if who == "buns":
        late.append(buns(p, hair, cf["tie"]))
    pass
    if back == "long":
        back_hair(p, hs, 122, flare=6)
    elif back == "bob":
        back_hair(p, hs, CHIN - 2, flare=5, tips=[(30, 3), (14, 6), (-14, 6), (-30, 3)])
    elif back == "grandma":
        back_hair(p, "#ABA4BE", TY + 14, flare=1)
    elif back in ("short", "pony"):
        back_hair(p, hs, TY + 6)
    elif back == "crop":  # tight short back, ends above the ears so it never reads as a bob
        back_hair(p, hs, TY - 6)
    torso(p, sk, cf["cloth"], cf["top"])
    if boy and back != "bald":
        ears(p, sk)
    if back == "bald":  # bald crown in skin with grey hair only around the sides
        p.add(arc(0, 180, 360, 10) + [(HX + HW, TY + 6, "c"), (HX - HW, TY + 6, "c")], sk)
    fd = p.add(face_pts(boy), sk)
    p.clipdef("face", fd)
    spiky = boy and who != "beard"
    if cf.get("bangs"):
        bangs_shadow(p, sk, cf["bangs"], spiky)
    if who == "cap":
        bangs_shadow(p, sk, [(.8, -6, "t"), (-.8, -6, "t")], False)
    if boy:  # small nose hint, boys only
        p.add([(HX + 1, ECY + EH * .62, "c"), (HX + 2.2, ECY + EH * .62 + 3.2, "c"), (HX - .2, ECY + EH * .62 + 3.4, "c")], cel(sk, .22), sharp=True)
    blush(p, sk, boy)
    for s in (-1, 1):
        if cf["iris"]:
            eye(p, HX + s * EDX, s, cf["iris"], boy)
        else:
            closed_eye(p, HX + s * EDX, s)
    if cf.get("beard"):
        chin_beard(p, cf["beard"])
    mouth(p, cf["mouth"])
    if cf.get("stache"):
        moustache(p, cf["stache"], 1.3 if who == "grandpa" else 1)
    if who == "grandpa":  # crow's feet at the outer eye corners
        for s in (-1, 1):
            x = HX + s * (EDX + EW * .5)
            for dy in (-1.4, 1.6):
                p.add([(x, ECY + 1 + dy, "c"), (x + s * 4, ECY + dy * 1.8, "c"), (x + s * 4, ECY + dy * 1.8 + .9, "c")], cel(sk, .28), sharp=True)
    if cf.get("specs"):
        glasses(p, cf["specs"])
    if cf.get("locks"):
        for s in (-1, 1):  # face-framing side locks
            x = HX + s * HW
            bottom = CHIN + 4 if back != "bob" else CHIN - 4
            p.add([(x, TY - 8, "c"), (x - s * 7, TY - 6), (x - s * 7.6, CHEEK + 6), (x - s * 4, bottom, "c"), (x + s * 1, CHEEK + 8)], hair)
    if back == "bald":
        for s in (-1, 1):
            x = HX + s * (FHALF + 1)
            p.add([(HX + s * 34, TY - 17, "c"), (HX + s * 39.4, TY - 10), (HX + s * 40, TY + 3), (HX + s * 37, TY + 11, "c"), (HX + s * 29.6, TY + 9, "c"), (HX + s * 30.6, TY - 4), (HX + s * 32, TY - 12)], hair if s < 0 else dark(hair, .14))
        ears(p, sk)
        p.add([(HX - 20, TY - 34), (HX - 12, TY - 38.4), (HX - 16, TY - 33, "c")], light(sk, .35))
    elif who == "cap":
        cap_hair(p, hair)
        cap_hat(p, sk)
    elif who == "hijab":
        hijab_scarf(p, cf["scarf"])
    elif cf.get("bangs"):
        d = fringe(p, cf["bangs"], hair, spiky, side_y=TY - 4 if cf.get("crop") else TY + (4 if boy else 10), bump=1 if cf.get("crop") else 2.2)
        p.clipdef("fr", d)
        if cf.get("crop"):  # short tapered sideburns in front of the ears
            for sd in (-1, 1):
                p.add([(HX + sd * (FHALF + 2), TY - 6, "c"), (HX + sd * (FHALF - 3), TY - 6, "c"), (HX + sd * (FHALF - 1.4), TY + 6, "c"), (HX + sd * (FHALF + .4), TY + 4, "c")], hair, sharp=True)
        if who == "driver":  # crown tuft
            t = TY - RY
            p.add([(HX + 1, t + 3, "c"), (HX + 4, t - 4), (HX + 12, t - 8, "c"), (HX + 7, t - 2.4), (HX + 8, t + 3, "c")], hair, sharp=True)
        if who == "grandma":
            for s in (-1, 1):
                x = HX + s * HW
                p.add([(x - s * 6, TY - 6, "c"), (x + s * 1.4, TY - 4), (x + s * 1, TY + 10, "c"), (x - s * 3.6, TY + 8, "c")], hair if s < 0 else "#ABA4BE")
        shine(p, cf["hl"], "fr")
    if cf.get("phones"):
        headphones(p)
    for f in late:
        f()
    if cf["hair"]:
        bc = "#A69FB4" if who == "grandma" else ("#9D978F" if who == "grandpa" else dark(hair, .2))
        if who == "grandpa":  # bushy white brows that stick out past the eyes
            for s in (-1, 1):
                x0, x1, y = HX + s * (EDX - EW * .5), HX + s * (EDX + EW * .62), BROW + 2
                p.add([(x0, y + 1, "c"), (x0 + s * 3, y - 2.6), (x1 - s * 3, y - 2.4), (x1 + s * 1.6, y + 2.6, "c"), (x1 - s * 2, y + 2), (x0 + s * 2, y + 3.4, "c")], "#F1EEE9")
        else:
            brows(p, cf["brow"], bc, boy)
    else:
        brows(p, cf["brow"], "#2A1E1A", False)


def build(who):
    p = Pic()
    person(p, who)
    body = "\n  ".join(p.parts)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">\n'
            f'<defs><clipPath id="c"><circle cx="60" cy="60" r="60"/></clipPath>{"".join(p.defs)}</defs>\n'
            f'<circle cx="60" cy="60" r="60" fill="{desat(PEOPLE[who]["bg"])}"/>\n'
            f'<g clip-path="url(#c)"><g transform="matrix(1.2 0 0 1.2 -12 -8)">\n  {body}\n</g></g>\n</svg>\n')


if __name__ == "__main__":
    import sys
    out = OUT if len(sys.argv) < 2 else __import__("pathlib").Path(sys.argv[1])
    out.mkdir(exist_ok=True)
    for k in PEOPLE:
        (out / f"{k}.svg").write_text(build(k), encoding="utf-8")
    print("ok", len(PEOPLE), out)
