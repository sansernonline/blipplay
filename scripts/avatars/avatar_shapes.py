"""Flat family avatars, viewBox 0 0 120 120.
F1 = sharp geometric: every shape a straight-edged polygon, hair thinned to chunky blocks.
F2 = soft: every shape smoothed through point midpoints; only points flagged 'c' stay sharp.
Each part uses at most 2 flat tones (main + one hard-edged shadow, light from top-left)."""
import colorsys, pathlib

D = pathlib.Path(__file__).resolve().parent


def hx(c):
    return tuple(int(c[i:i + 2], 16) / 255 for i in (1, 3, 5))


def tohex(r, g, b):
    return "#%02X%02X%02X" % tuple(round(max(0, min(1, v)) * 255) for v in (r, g, b))


def desat(c, k=0.13):
    h, l, s = colorsys.rgb_to_hls(*hx(c))
    return tohex(*colorsys.hls_to_rgb(h, l, s * (1 - k)))


def dark(c, k=0.14):
    h, l, s = colorsys.rgb_to_hls(*hx(c))
    return tohex(*colorsys.hls_to_rgb(h, l * (1 - k), s))


def f(v):
    return ("%.2f" % v).rstrip("0").rstrip(".")


def mid(a, b):
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)


def d_poly(pts):
    return "M" + " L".join(f"{f(p[0])},{f(p[1])}" for p in pts) + "Z"


def d_smooth(pts):
    n = len(pts)
    corner = [len(p) > 2 for p in pts]
    start = pts[0] if corner[0] else mid(pts[-1], pts[0])
    out = [f"M{f(start[0])},{f(start[1])}"]
    for i in range(n):
        p, q = pts[i], pts[(i + 1) % n]
        if corner[i]:
            out.append(f"L{f(p[0])},{f(p[1])}")
        else:
            m = mid(p, q)
            out.append(f"Q{f(p[0])},{f(p[1])} {f(m[0])},{f(m[1])}")
    return " ".join(out) + "Z"


def mirror(pts, cx=60):
    return [(2 * cx - p[0], p[1]) + tuple(p[2:]) for p in pts][::-1]


class Pic:
    def __init__(s, style):
        s.style, s.parts = style, []

    def add(s, pts, fill, sharp=False, block=False):
        """block=True (hair): F1 keeps every other point plus flagged ones -> chunky blocks."""
        if s.style == "F1" or sharp:
            if block and s.style == "F1":
                pts = [p for i, p in enumerate(pts) if i % 2 == 0 or len(p) > 2]
            d = d_poly(pts)
        else:
            d = d_smooth(pts)
        s.parts.append(f'<path d="{d}" fill="{fill}"/>')


# ---------- palette ----------
BG = {"dad": "#7BA3B8", "mom": "#D4878F", "kid": "#E0B054", "grandma": "#A89283"}
SKIN = {"dad": "#DDA77F", "mom": "#E6B490", "kid": "#E9B892", "grandma": "#E4B697"}
INK = "#2A211E"
MOUTH = "#7A3532"
TEETH = "#F3EEE8"

ADULT_SOFT = [(14, 122, "c"), (18, 105), (27, 95), (42, 90), (52, 88, "c"), (68, 88, "c"), (78, 90), (93, 95), (102, 105), (106, 122, "c")]
KID_SOFT = [(18, 122, "c"), (22, 104), (31, 94), (45, 90), (54, 88, "c"), (66, 88, "c"), (75, 90), (89, 94), (98, 104), (102, 122, "c")]


ADULT_SQUARE = [(13, 122, "c"), (14, 99, "c"), (22, 91.5, "c"), (52, 88, "c"), (68, 88, "c"), (98, 91.5, "c"), (106, 99, "c"), (107, 122, "c")]
KID_SQUARE = [(17, 122, "c"), (18, 99, "c"), (26, 92, "c"), (54, 88, "c"), (66, 88, "c"), (94, 92, "c"), (102, 99, "c"), (103, 122, "c")]


def torso(p, c, kid=False):
    if p.style == "F1":
        p.add(KID_SQUARE if kid else ADULT_SQUARE, c)
    else:
        p.add(KID_SOFT if kid else ADULT_SOFT, c)


def soft(pts):
    """F2: drop corner flags so the outline is rounded everywhere"""
    return [q[:2] for q in pts]


def fold_right(p, c, top=94):
    """one hard-edged shadow plane down the right side of the torso + a seam on the left shoulder"""
    if p.style == "F1":
        p.add([(82, 89.5, "c"), (98, 91.5, "c"), (106, 99, "c"), (107, 122, "c"), (86, 122, "c"), (85, 104, "c")], dark(c, .16))
    else:
        p.add([(80, top - 2), (93, 95), (102, 105), (106, 122, "c"), (85, 122, "c"), (84, 106)], dark(c, .16))
    p.add([(30.5, 94.5, "c"), (33, 93.6, "c"), (31.6, 112, "c"), (30, 112, "c")], dark(c, .16), sharp=True)


def skin_shadow(sk):
    return dark(sk, .13)


def face(p, sk, pts):
    """face + thin hard shadows: under the hairline and a narrow strip on the right cheek/jaw"""
    pts = pts if p.style == "F1" else soft(pts)
    p.add(pts, sk)
    sh = skin_shadow(sk)
    top = pts[0][1]
    p.add([(pts[0][0], top, "c"), (pts[1][0], top, "c"), (pts[1][0] + .4, top + 5.4, "c"), (60, top + 4.2), (pts[0][0] - .4, top + 5.4, "c")], sh)
    right = [q for q in pts if q[0] > 63 and q[1] >= top + 12]
    p.add(right + [(q[0] - 3, q[1] - .6) for q in reversed(right)], sh)


def ears(p, sk, y=53, h=11, xl=None):
    xl = xl or 44
    e = [(xl, y, "c"), (xl - 3.6, y + 1), (xl - 4.4, y + h * .45), (xl - 2.8, y + h), (xl, y + h + .5, "c")]
    p.add(e, sk)
    p.add([(xl - .5, y + 2.6, "c"), (xl - 2.7, y + 3.2), (xl - 2.5, y + h * .7), (xl - .5, y + h * .75, "c")], skin_shadow(sk))
    p.add(mirror(e), skin_shadow(sk))


def neck(p, sk, top=72, bot=92, w=7):
    p.add([(60 - w, top, "c"), (60 + w, top, "c"), (60 + w + 1, bot, "c"), (60 - w - 1, bot, "c")], sk, sharp=True)
    p.add([(60 - w, top, "c"), (60 + w, top, "c"), (60 + w + .5, top + 11), (60, top + 13.5), (60 - w, top + 8, "c")], skin_shadow(sk))


SCLERA = "#F5F0EA"
IRIS = "#3A2A22"


def eye(p, cx, cy, w=6.4, h=3.2, lash=0, look=.3):
    p.add([(cx - w / 2, cy + .2, "c"), (cx - w / 4, cy - h * .55), (cx + w / 4, cy - h * .6), (cx + w / 2, cy, "c"), (cx + w / 4, cy + h * .45), (cx - w / 4, cy + h * .45)], SCLERA)
    ix, r = cx + look, h * .5
    p.add([(ix - r * .6, cy - h * .58, "c"), (ix + r * .6, cy - h * .58, "c"), (ix + r, cy - h * .05), (ix + r * .6, cy + h * .44, "c"), (ix - r * .6, cy + h * .44, "c"), (ix - r, cy - h * .05)], IRIS)
    p.add([(cx - w / 2 - .4, cy + .3, "c"), (cx - w / 4, cy - h * .72), (cx + w / 4, cy - h * .78), (cx + w / 2 + .4, cy - .1, "c"), (cx + w / 4, cy - h * .5), (cx - w / 4, cy - h * .45)], INK)
    if lash:
        o = cx + lash * w / 2
        p.add([(o, cy - .5, "c"), (o + lash * 1.9, cy - 2, "c"), (o + lash * .3, cy + .6, "c")], INK, sharp=True)


def brows(p, pts, c):
    p.add(pts, c)
    p.add(mirror(pts), c)


def nose(p, sk, y=57, h=10):
    p.add([(60.8, y, "c"), (63.4, y + h - 1), (62, y + h, "c"), (58, y + h + .2, "c"), (61.2, y + h - 2.4)], skin_shadow(sk))


def button(p, x, y, c, r=1.1):
    p.add([(x - r, y - r, "c"), (x + r, y - r, "c"), (x + r, y + r, "c"), (x - r, y + r, "c")] if p.style == "F1"
          else [(x, y - r * 1.2), (x + r * 1.2, y), (x, y + r * 1.2), (x - r * 1.2, y)], c)


# ---------- people ----------
def dad(p):
    sk, hair, hs = SKIN["dad"], "#2B2420", "#191412"
    shirt = "#EFE6D3"
    ss = dark(shirt, .14)
    torso(p, shirt)
    fold_right(p, shirt)
    neck(p, sk, top=74)
    # shirt collar: stand band in shadow + two pointed collar leaves
    p.add([(48, 86, "c"), (60, 93), (72, 86, "c"), (73, 89.5, "c"), (60, 97), (47, 89.5, "c")], ss)
    p.add([(46.5, 86.5, "c"), (52.5, 88.5), (59.6, 98.5, "c"), (49.5, 101, "c"), (44, 93)], shirt)
    p.add([(73.5, 86.5, "c"), (67.5, 88.5), (60.4, 98.5, "c"), (70.5, 101, "c"), (76, 93)], ss)
    # placket + buttons + chest pocket
    p.add([(59, 98, "c"), (61, 98, "c"), (61, 122, "c"), (59, 122, "c")], ss, sharp=True)
    for y in (103, 110, 117):
        button(p, 60, y, "#8C7A62", .95)
    p.add([(41, 104, "c"), (50, 104, "c"), (50, 113, "c"), (45.5, 114.6), (41, 113, "c")], ss)
    ears(p, sk, y=52)
    jaw = [(45, 35), (75, 35), (76.8, 50), (76.8, 66, "c"), (72.2, 75), (64.5, 81, "c"), (55.5, 81, "c"), (47.8, 75), (43.2, 66, "c"), (43.2, 50)]
    face(p, sk, jaw)
    beard = "#4E3C33"
    bd = [(43.2, 63, "c"), (47.8, 75), (55.5, 81, "c"), (64.5, 81, "c"), (72.2, 75), (76.8, 63, "c"), (74.6, 63.6, "c"), (71, 72), (64, 77), (60, 77.6, "c"), (56, 77), (49, 72), (45.4, 63.6, "c")]
    if p.style == "F1":  # owner picked F2 clean-shaven; F1 keeps the short beard
        p.add(bd, beard)
        p.add([(53.4, 70.6, "c"), (56.8, 68.4), (60, 69, "c"), (63.2, 68.4), (66.6, 70.6, "c"), (63.6, 70.8), (60, 70.4, "c"), (56.4, 70.8)], beard)
    p.add([(55.4, 71.6, "c"), (64.6, 71.6, "c"), (63.2, 75), (60, 76), (56.8, 75)], MOUTH)
    p.add([(56, 71.6, "c"), (64, 71.6, "c"), (63.5, 72.9, "c"), (56.5, 72.9, "c")], TEETH, sharp=True)
    nose(p, sk, y=56, h=10)
    eye(p, 52, 57.4)
    eye(p, 68, 57.4)
    brows(p, [(46.4, 52.4, "c"), (51, 50.8), (56, 51.4, "c"), (55.8, 53.6, "c"), (51, 53.1), (46.8, 54.4, "c")] if p.style == "F1"
          else [(46, 52.2, "c"), (51, 50.2), (56.2, 50.8, "c"), (56, 54, "c"), (51, 53.6), (46.4, 55, "c")], hair)
    if p.style == "F1":  # angular crop with a pointed quiff
        p.add([(42.4, 54, "c"), (41.2, 40), (45.8, 29), (56, 23.6), (68, 24), (77, 29.6), (79, 40), (77.8, 54, "c"), (76.2, 54, "c"), (75.2, 42), (70, 36.4, "c"), (51, 36.4, "c"), (46, 41), (44.2, 54, "c")], hair, block=True)
        p.add([(45.6, 41, "c"), (48.6, 30), (58.4, 24), (70.6, 24.2), (78, 30.6), (77.6, 38.4, "c"), (70.4, 33.8), (61.4, 35), (53.4, 34.4), (48.6, 38.4)], hair, block=True)
        p.add([(57, 25, "c"), (64, 20.6, "c"), (72.6, 22, "c"), (77.4, 28.4, "c"), (70, 26.4, "c")], hair)
        p.add([(65, 25.4, "c"), (72, 25.6), (78, 30.6), (77.6, 38.4, "c"), (72.6, 33.2), (68.6, 29.2)], hs, block=True)
    else:  # soft side-swept comb, low flat top
        p.add([(42.6, 54, "c"), (41.6, 43), (44.4, 33), (52, 27), (63, 25.4), (73, 27.4), (78.4, 34), (79, 44), (77.6, 54, "c"), (76, 54, "c"), (75, 45), (71, 39), (60, 38), (50, 38.6), (46, 43.4), (44.2, 54, "c")], hair)
        p.add([(46, 40), (49, 32), (57, 27.2), (68, 26.2), (76, 29.6), (79.6, 36), (78.6, 41.6, "c"), (73, 37.4), (64, 36), (55, 37.6), (49.6, 41.4), (46.4, 45, "c")], hair)
        p.add([(47.6, 36.4), (52, 31.2), (58, 29.2), (53.6, 33.6), (50, 39.4, "c")], hs)
        p.add([(68, 27.6), (75, 30.2), (79.2, 36), (78.4, 40.6, "c"), (74, 35.4)], hs)


def mom(p):
    sk, hair, hs = SKIN["mom"], "#5C3528", "#41241A"
    cardi, inner = "#D39A36", "#F1E6D6"
    if p.style == "F1":
        p.add([(39.6, 46), (43.6, 30), (54, 23), (68, 23), (78.4, 30), (82.4, 46), (83, 62), (85.4, 78), (88, 97, "c"), (77, 98), (70, 92, "c"), (50, 92, "c"), (43, 98), (32, 97, "c"), (34.6, 78), (37, 62)], hs)
    else:
        p.add([(39.4, 46), (43.4, 31), (54, 23.2), (68, 23.2), (78.6, 31), (82.4, 46), (83, 60), (81.4, 71), (76.6, 77.6, "c"), (70, 75.6), (50, 75.6), (43.4, 77.6, "c"), (38.6, 71), (37, 60)], hs)
    torso(p, cardi)
    fold_right(p, cardi)
    # inner top (V of cardigan) with neckline shadow
    p.add([(48, 88.5, "c"), (72, 88.5, "c"), (63, 122, "c"), (57, 122, "c")], inner, sharp=True)
    p.add([(52, 88, "c"), (68, 88, "c"), (60, 93.5, "c")], dark(inner, .14), sharp=True)
    # cardigan fronts: left lit, right in shadow, button on the left front edge
    p.add([(44, 89.4, "c"), (49, 88.6, "c"), (57.4, 122, "c"), (48, 122, "c"), (48.6, 104)], cardi)
    p.add([(76, 89.4, "c"), (71, 88.6, "c"), (62.6, 122, "c"), (72, 122, "c"), (71.4, 104)], dark(cardi, .16))
    for y in (108, 116):
        button(p, 55.6, y, "#7B4E1C", 1.0)
    neck(p, sk, top=71, bot=90, w=6)
    ears(p, sk, y=53, h=10.5)
    oval = [(47.4, 37), (72.6, 37), (76, 48), (75.6, 61), (71.2, 71.6), (64.4, 78.2), (62, 79.4, "c"), (58, 79.4, "c"), (55.6, 78.2), (48.8, 71.6), (44.4, 61), (44, 48)]
    face(p, sk, oval)
    # earring: gold drop
    p.add([(41.6, 64.6, "c"), (42.4, 64.6, "c"), (42.4, 66.6, "c"), (41.6, 66.6, "c")], "#B98A30", sharp=True)
    p.add([(42, 66.2, "c"), (44.3, 69.4), (42, 73, "c"), (39.7, 69.4)], "#D9AB4A")
    # lips: lower lip + darker upper lip line
    p.add([(55.6, 70.8, "c"), (58, 69.8), (60, 70.4, "c"), (62, 69.8), (64.4, 70.8, "c"), (62.8, 74), (60, 74.8), (57.2, 74)], "#B4545B")
    p.add([(55.6, 70.8, "c"), (58, 69.8), (60, 70.4, "c"), (62, 69.8), (64.4, 70.8, "c"), (60, 72, "c")], "#8A3A42")
    nose(p, sk, y=56.6, h=9)
    eye(p, 52.2, 57.8, w=5.4, lash=-1)
    eye(p, 67.8, 57.8, w=5.4, lash=1)
    brows(p, [(47.4, 53.2, "c"), (51.4, 50.6), (56, 51.2, "c"), (55.8, 52.6, "c"), (51.4, 52.2), (47.8, 54.4, "c")], hs)
    if p.style == "F1":  # long layers in angular blocks
        p.add([(44.4, 52, "c"), (42.8, 40), (47.4, 30), (57.4, 25), (67, 25.8, "c"), (57, 31.4), (50.6, 38.4), (46.4, 45.6)], hair, block=True)
        p.add([(56.6, 25.6), (70, 25.2), (78.2, 31.6), (80.8, 45), (81, 60), (82.8, 74), (85.6, 89, "c"), (78.8, 81), (76.6, 66), (75.4, 50), (71.8, 40), (63.6, 33.2, "c"), (54.6, 36.6, "c")], hair, block=True)
        p.add([(68, 27.6, "c"), (75, 31.4), (79, 41), (79.4, 52, "c"), (75.6, 42), (71.6, 34.4)], hs, block=True)
        p.add([(38.4, 69, "c"), (41.6, 74), (43.4, 86), (41.4, 96, "c"), (36.2, 88)], hair, block=True)
    else:  # chin-length bob, curved side fringe, tucked behind the left ear
        p.add([(44.2, 52), (43.4, 40), (48, 31), (58, 25.8), (69, 25.6), (77.4, 30.8), (80.8, 41), (81.6, 54), (81, 66), (77.4, 75.4, "c"), (76.4, 64), (75.4, 51), (71.6, 41.6), (64, 35.6), (55.6, 37.6), (49.4, 43), (46, 52, "c")], hair)
        p.add([(68.6, 27.6), (76, 31.6), (80, 41), (80.6, 54), (79.4, 64, "c"), (76.8, 53), (75, 43), (71.6, 35.6)], hs)
        p.add([(47.6, 37), (53, 30.6), (60, 28.4), (55.6, 33), (51, 40.6, "c")], hs)


def kid(p):
    sk, hair, hs = SKIN["kid"], "#3A2A22", "#241913"
    hood = "#3E62A6"
    hd = dark(hood, .2)
    torso(p, hood, kid=True)
    if p.style == "F1":
        p.add([(80, 89.5, "c"), (94, 92, "c"), (102, 99, "c"), (103, 122, "c"), (84, 122, "c"), (83, 104, "c")], hd)
    else:
        p.add([(80, 91), (89, 94), (98, 104), (102, 122, "c"), (84, 122, "c"), (83, 105)], hd)
    p.add([(33.6, 93.4, "c"), (36, 92.6, "c"), (34.4, 112, "c"), (32.8, 112, "c")], hd, sharp=True)
    p.add([(39, 95, "c"), (44.6, 87.6), (60, 84.8), (75.4, 87.6), (81, 95, "c"), (72.4, 92.6), (60, 91), (47.6, 92.6)], hd)
    neck(p, sk, top=73, bot=90, w=6)
    # hood opening rim: left lit, right shadow
    p.add([(44.4, 91.8, "c"), (51.6, 89.2), (60, 96.4, "c"), (53.6, 99.6), (46.6, 96.6)], hood)
    p.add([(75.6, 91.8, "c"), (68.4, 89.2), (60, 96.4, "c"), (66.4, 99.6), (73.4, 96.6)], hd)
    # drawstrings with aglets + pocket top edge
    for x in (55, 64):
        p.add([(x, 97.5, "c"), (x + 1.3, 97.5, "c"), (x + 1.3, 106.5, "c"), (x, 106.5, "c")], "#F3EEE6", sharp=True)
        p.add([(x - .2, 106.5, "c"), (x + 1.5, 106.5, "c"), (x + 1.5, 109, "c"), (x - .2, 109, "c")], "#C9C2B6", sharp=True)
    p.add([(40, 113, "c"), (80, 113, "c"), (82, 115.6, "c"), (38, 115.6, "c")], hd, sharp=True)
    ears(p, sk, y=56.5, h=9.6, xl=45.4)
    short = [(46.4, 43), (73.6, 43), (76.4, 55), (75, 65), (69.6, 72.6), (63, 76.6), (57, 76.6), (50.4, 72.6), (45, 65), (43.6, 55)]
    face(p, sk, short)
    p.add([(54.8, 67.8, "c"), (65.2, 67.8, "c"), (63.8, 71.8), (60, 73.4), (56.2, 71.8)], MOUTH)
    p.add([(55.4, 67.8, "c"), (64.6, 67.8, "c"), (64.1, 69.2, "c"), (55.9, 69.2, "c")], TEETH, sharp=True)
    nose(p, sk, y=59.6, h=6.6)
    eye(p, 52.6, 60.4, w=5.0, h=2.7)
    eye(p, 67.4, 60.4, w=5.0, h=2.7)
    brows(p, [(49, 55.4, "c"), (52.6, 54), (56, 54.6, "c"), (55.8, 56, "c"), (52.6, 55.5), (49.2, 56.6, "c")], hair)
    if p.style == "F1":  # spiky blocks + cowlick
        p.add([(44.4, 59, "c"), (42.2, 46), (46, 35), (55, 29.4), (66, 29.4), (74.6, 35), (78, 46), (75.8, 59, "c"), (74, 50), (70, 45, "c"), (50, 45, "c"), (46.4, 50)], hair, block=True)
        p.add([(45.4, 49, "c"), (47.6, 38), (57, 31.6), (69, 32.4), (75.6, 40.6), (74.6, 48.4, "c"), (70.4, 43.6), (67.6, 48.8, "c"), (64.4, 43.2), (59.6, 49.4, "c"), (56.4, 43.8), (52, 49.6, "c"), (49.6, 44)], hair)
        p.add([(56.6, 30.8, "c"), (60.2, 22.6, "c"), (63.2, 28.2), (66.8, 24.4, "c"), (66, 31.4, "c")], hair)
        p.add([(64, 32.4, "c"), (69, 32.4), (75.6, 40.6), (74.6, 48.4, "c"), (71.4, 41.4), (67, 37)], hs, block=True)
    else:  # rounded bowl with a curved, scalloped fringe
        p.add([(44.2, 59, "c"), (42, 46), (45.6, 34.6), (55, 28.8), (66, 28.8), (75, 34.6), (78.4, 46), (76, 59, "c"), (74.4, 51), (70, 47.6), (50, 47.6), (46, 51)], hair)
        p.add([(44.8, 51, "c"), (46, 40), (53, 32.6), (64, 31.4), (73.4, 35), (76.6, 44), (75.8, 51.6, "c"), (72.4, 48), (67.6, 50.4), (62.6, 48.6), (57.4, 50.4), (52.4, 48.6), (48, 50.4)], hair)
        p.add([(63, 31.8), (71, 33.6), (76, 40.6), (76.4, 48.6, "c"), (72.6, 42), (67.6, 36.4)], hs)


def grandma(p, bun=1.0):
    """bun: scale of the top bun about its base (1.0 = F2 board look)"""
    sk, hair, hs = SKIN["grandma"], "#ECE9E4", "#C6C1BA"
    cardi, blouse = "#9C4436", "#F4F0E8"
    cd = dark(cardi, .2)
    torso(p, cardi)
    fold_right(p, cardi)
    neck(p, sk, top=72, bot=90, w=6.2)
    # blouse V with pointed collar
    p.add([(49, 88, "c"), (71, 88, "c"), (60, 108, "c")], blouse, sharp=True)
    p.add([(47.6, 87, "c"), (53.6, 88), (60, 96, "c"), (52.4, 99.6, "c"), (45.8, 92.6)], blouse)
    p.add([(72.4, 87, "c"), (66.4, 88), (60, 96, "c"), (67.6, 99.6, "c"), (74.2, 92.6)], dark(blouse, .12))
    # cardigan fronts meet at a button band, 3 cream buttons
    p.add([(43, 90, "c"), (49.6, 89, "c"), (59, 108, "c"), (59.6, 122, "c"), (49, 122, "c"), (48, 104)], cardi)
    p.add([(77, 90, "c"), (70.4, 89, "c"), (61, 108, "c"), (60.4, 122, "c"), (71, 122, "c"), (72, 104)], cd)
    for y in (106, 112.5, 119):
        button(p, 57.6, y, "#EFE2C4", 1.25)
    ears(p, sk, y=53)
    taper = [(46.6, 38), (73.4, 38), (76.4, 49), (75, 60), (69.6, 71), (63, 78.6), (61.6, 79.6, "c"), (58.4, 79.6, "c"), (57, 78.6), (50.4, 71), (45, 60), (43.6, 49)]
    face(p, sk, taper)
    # smile folds (shadow tone) + closed smile
    p.add([(54.4, 65.6, "c"), (55.6, 66, "c"), (54.2, 72.4, "c"), (53.2, 71.6, "c")], skin_shadow(sk), sharp=True)
    p.add(mirror([(54.4, 65.6, "c"), (55.6, 66, "c"), (54.2, 72.4, "c"), (53.2, 71.6, "c")]), skin_shadow(sk), sharp=True)
    p.add([(55.4, 70.8, "c"), (60, 71.8), (64.6, 70.8, "c"), (63, 74), (60, 75), (57, 74)], MOUTH)
    nose(p, sk, y=56.6, h=9.2)
    # smiling squint eyes + crow's feet
    for cx in (52, 68):
        eye(p, cx, 58.4, w=5.8, h=2.8)
    for cx, s in ((52, -1), (68, 1)):
        for dy, k in ((-1.4, -1), (.6, 0), (2.4, 1)):
            a = (cx + s * 4.2, 58.6 + dy)
            p.add([a + ("c",), (a[0] + s * 2.6, a[1] + k * 1.1 - .35, "c"), (a[0] + s * 2.6, a[1] + k * 1.1 + .35, "c")], dark(sk, .3), sharp=True)
    brows(p, [(47.2, 52.4, "c"), (51.4, 50.8), (55.6, 51.6, "c"), (55.4, 52.8, "c"), (51.4, 52.2), (47.4, 53.6, "c")], "#A69D93")
    # glasses: rounded-rect rings (F2) or chamfered rings (F1), bridge + arm
    g = "#7A4B38"
    for cx in (52, 68):
        x0, x1, y0, y1 = cx - 6.2, cx + 6.2, 53.4, 63.2
        a, b, c_, e = x0 + 1.2, x1 - 1.2, y0 + 1.2, y1 - 1.2
        if p.style == "F2":
            outer, inner = d_smooth([(x0, y0), (x1, y0), (x1, y1), (x0, y1)]), d_smooth([(a, c_), (b, c_), (b, e), (a, e)])
        else:
            outer = d_poly([(x0 + 1.5, y0), (x1 - 1.5, y0), (x1, y0 + 1.5), (x1, y1 - 2), (x1 - 2, y1), (x0 + 2, y1), (x0, y1 - 2), (x0, y0 + 1.5)])
            inner = d_poly([(a + 1, c_), (b - 1, c_), (b, c_ + 1), (b, e - 1.4), (b - 1.4, e), (a + 1.4, e), (a, e - 1.4), (a, c_ + 1)])
        p.parts.append(f'<path d="{outer} {inner}" fill="{g}" fill-rule="evenodd"/>')
    p.add([(57.6, 55.8, "c"), (62.4, 55.8, "c"), (62.4, 57.1, "c"), (57.6, 57.1, "c")], g, sharp=True)
    p.add([(40.4, 55.8, "c"), (45.8, 55.2, "c"), (45.8, 56.5, "c"), (40.4, 57.2, "c")], g, sharp=True)
    # white hair: bun, mass, side sweep (shade)
    k = lambda pts: [(60 + (q[0] - 60) * bun, 31 + (q[1] - 31) * bun) + tuple(q[2:]) for q in pts]
    p.add(k([(52, 31, "c"), (51.6, 24), (55, 18.4), (60, 16.8), (65, 18.4), (68.4, 24), (68, 31, "c")]), hair)
    p.add(k([(61, 17.2, "c"), (65, 18.4), (68.4, 24), (68, 31, "c"), (62.6, 31, "c"), (64.6, 24)]), hs)
    p.add([(43, 55, "c"), (41.6, 43), (46.4, 33.4), (56, 28.6), (66, 28.6), (74, 33.4), (78.6, 43), (77, 55, "c"), (75, 47), (69.6, 41), (61, 39.4, "c"), (51, 40.4), (45.6, 46.4)], hair, block=True)
    p.add([(61, 29.6, "c"), (70.6, 31.4), (76.6, 38.8), (77.4, 48, "c"), (73.4, 41.4), (66.4, 36.8), (60.4, 37.2, "c")], hs, block=True)


PEOPLE = {"dad": dad, "mom": mom, "kid": kid, "grandma": grandma}
ZOOM = {"F1": "matrix(1.12 0 0 1.12 -7.2 -9)",  # shoulders fill the lower ~30% of the circle
        "F2": "matrix(1.4 0 0 1.4 -24 -26)"}  # owner: zoom in, Micah-like crop


def build(style, who):
    p = Pic(style)
    PEOPLE[who](p)
    body = "\n  ".join(p.parts)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">\n'
            f'<defs><clipPath id="c"><circle cx="60" cy="60" r="60"/></clipPath></defs>\n'
            f'<circle cx="60" cy="60" r="60" fill="{desat(BG[who])}"/>\n'
            f'<g clip-path="url(#c)"><g transform="{ZOOM[style]}">\n  {body}\n</g></g>\n</svg>\n')


if __name__ == "__main__":
    for style in ("F1", "F2"):
        (D / style).mkdir(exist_ok=True)
        for who in PEOPLE:
            (D / style / f"{who}.svg").write_text(build(style, who), encoding="utf-8")
    print("ok")
