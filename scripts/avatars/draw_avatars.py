"""12 avatar set in the F2 style (soft, flat, no beard, zoom 1.4). Writes set12/<key>.svg.
driver, bob and grandma reuse the F2 dad, mom and grandma from gen.py; the other 9 are drawn here."""
import math
import avatar_shapes as gen
from avatar_shapes import Pic, d_smooth, d_poly, mirror, dark, desat, ears, neck, face, eye, brows, nose, button, torso, fold_right, skin_shadow, INK, MOUTH, TEETH

OUT = gen.D.parent.parent / "public" / "img" / "avatars"

BG = {"driver": "#7BA3B8", "long": "#A497C4", "cap": "#E0B054", "grandma": "#A89283",
      "beard": "#8FB39A", "buns": "#9ED3C3", "bob": "#D4878F", "glasses": "#8E9BB0",
      "phones": "#6FA9A6", "grandpa": "#B5AE6A", "hijab": "#E09A7E", "ponytail": "#5E7FA0"}

OVAL = [(47.4, 37), (72.6, 37), (76, 48), (75.6, 61), (71.2, 71.6), (64.4, 78.2), (60, 79.4), (55.6, 78.2), (48.8, 71.6), (44.4, 61), (44, 48)]
MALE = [(45, 35), (75, 35), (76.8, 50), (76.8, 66), (72.2, 75), (64.5, 81), (60, 81.6), (55.5, 81), (47.8, 75), (43.2, 66), (43.2, 50)]
TEEN = [(45.6, 37), (74.4, 37), (76.4, 51), (75.6, 64), (71, 73), (64, 78.6), (60, 79.4), (56, 78.6), (49, 73), (44.4, 64), (43.6, 51)]
KIDF = [(46.4, 43), (73.6, 43), (76.4, 55), (75, 65), (69.6, 72.6), (63, 76.6), (57, 76.6), (50.4, 72.6), (45, 65), (43.6, 55)]
OLD = [(46.6, 38), (73.4, 38), (76.4, 49), (75, 60), (69.6, 71), (63, 78.6), (60, 79.6), (57, 78.6), (50.4, 71), (45, 60), (43.6, 49)]


def ring(p, outer, inner, fill, sharp=False):
    d = d_poly if sharp else d_smooth
    p.parts.append(f'<path d="{d(outer)} {d(inner)}" fill="{fill}" fill-rule="evenodd"/>')


def blob(cx, cy, rx, ry, n=9, wob=.09, tilt=0):
    """lumpy bun/cup outline: irregular radius so it is never a true ellipse"""
    return [(cx + rx * (1 + wob * math.sin(3 * a + tilt)) * math.cos(a), cy + ry * (1 + wob * math.sin(3 * a + tilt)) * math.sin(a))
            for a in (2 * math.pi * i / n for i in range(n))]


# ---------- shared head pieces ----------
def adult_features(p, sk, brow_c, female=False, smile="teeth"):
    nose(p, sk, y=56.6, h=9.4)
    eye(p, 52.2, 57.6, w=6.2 if not female else 6.0, lash=-1 if female else 0)
    eye(p, 67.8, 57.6, w=6.2 if not female else 6.0, lash=1 if female else 0)
    b = [(46.8, 52.6, "c"), (51.2, 50.6), (56, 51.2, "c"), (55.8, 52.8, "c"), (51.2, 52.2), (47.2, 54, "c")] if not female else \
        [(47.4, 53.2, "c"), (51.4, 50.6), (56, 51.2, "c"), (55.8, 52.6, "c"), (51.4, 52.2), (47.8, 54.4, "c")]
    brows(p, b, brow_c)
    if smile == "teeth":
        p.add([(55.6, 70.8, "c"), (64.4, 70.8, "c"), (63, 74.2), (60, 75.2), (57, 74.2)], MOUTH)
        p.add([(56.2, 70.8, "c"), (63.8, 70.8, "c"), (63.3, 72, "c"), (56.7, 72, "c")], TEETH, sharp=True)
    else:  # lips
        p.add([(55.8, 71, "c"), (58, 70), (60, 70.6, "c"), (62, 70), (64.2, 71, "c"), (62.8, 74), (60, 74.8), (57.2, 74)], smile)
        p.add([(55.8, 71, "c"), (58, 70), (60, 70.6, "c"), (62, 70), (64.2, 71, "c"), (60, 72.1, "c")], dark(smile, .22))


def kid_features(p, sk, brow_c, grin=True):
    nose(p, sk, y=59.6, h=6.6)
    eye(p, 52.6, 60.4, w=5.6, h=3.0)
    eye(p, 67.4, 60.4, w=5.6, h=3.0)
    brows(p, [(49, 55.4, "c"), (52.6, 54), (56, 54.6, "c"), (55.8, 56, "c"), (52.6, 55.5), (49.2, 56.6, "c")], brow_c)
    p.add([(54.8, 67.8, "c"), (65.2, 67.8, "c"), (63.8, 71.8), (60, 73.4), (56.2, 71.8)], MOUTH)
    if grin:
        p.add([(55.4, 67.8, "c"), (64.6, 67.8, "c"), (64.1, 69.2, "c"), (55.9, 69.2, "c")], TEETH, sharp=True)


# ---------- clothing ----------
def crew(p, c, rib=None):
    torso(p, c)
    fold_right(p, c)
    neck(p, p.sk, top=72, bot=91)
    p.add([(48, 87.6, "c"), (60, 92.6), (72, 87.6, "c"), (73.6, 90, "c"), (60, 96), (46.4, 90, "c")], rib or dark(c, .18))


def polo(p, c):
    torso(p, c)
    fold_right(p, c)
    neck(p, p.sk, top=73)
    cd = dark(c, .18)
    p.add([(48, 86, "c"), (60, 93), (72, 86, "c"), (73, 89.5, "c"), (60, 97), (47, 89.5, "c")], cd)
    p.add([(46.5, 86.5, "c"), (52.5, 88.5), (59.6, 97.6, "c"), (50, 99.4, "c"), (44, 93)], c)
    p.add([(73.5, 86.5, "c"), (67.5, 88.5), (60.4, 97.6, "c"), (70, 99.4, "c"), (76, 93)], cd)
    p.add([(59, 97, "c"), (61, 97, "c"), (61, 110, "c"), (59, 110, "c")], cd, sharp=True)
    button(p, 60, 101.6, "#EDE6DA", .95)


def hoodie(p, c, kid=False):
    torso(p, c, kid=kid)
    hd = dark(c, .2)
    p.add([(80, 91), (89, 94), (98, 104), (102, 122, "c"), (84, 122, "c"), (83, 105)], hd)
    p.add([(39, 95, "c"), (44.6, 87.6), (60, 84.8), (75.4, 87.6), (81, 95, "c"), (72.4, 92.6), (60, 91), (47.6, 92.6)], hd)
    neck(p, p.sk, top=73, bot=90, w=6)
    p.add([(44.4, 91.8, "c"), (51.6, 89.2), (60, 96.4, "c"), (53.6, 99.6), (46.6, 96.6)], c)
    p.add([(75.6, 91.8, "c"), (68.4, 89.2), (60, 96.4, "c"), (66.4, 99.6), (73.4, 96.6)], hd)
    for x in (55, 64):
        p.add([(x, 97.5, "c"), (x + 1.3, 97.5, "c"), (x + 1.3, 106.5, "c"), (x, 106.5, "c")], "#F3EEE6", sharp=True)


# ---------- the 9 new people ----------
def long(p):
    p.sk = sk = "#E6B490"
    hair, hs = "#241B18", "#120D0B"
    p.add([(39.6, 46), (43.6, 30), (54, 23), (68, 23), (78.4, 30), (82.4, 46), (83, 62), (84.4, 78), (83.6, 90, "c"), (76, 92), (70, 88, "c"), (50, 88, "c"), (44, 92), (36.4, 90, "c"), (35.6, 78), (37, 62)], hs)
    top = "#3F8A64"
    torso(p, top)
    fold_right(p, top)
    neck(p, sk, top=71, bot=90, w=6)
    p.add([(50, 87.6, "c"), (60, 99, "c"), (70, 87.6, "c")], sk, sharp=True)
    p.add([(50, 87.6, "c"), (60, 95, "c"), (70, 87.6, "c")], skin_shadow(sk), sharp=True)
    ears(p, sk, y=53, h=10.5)
    face(p, sk, OVAL)
    adult_features(p, sk, hs, female=True, smile="#B4545B")
    # center part, two long curtains falling past the shoulders
    left = [(60, 25, "c"), (55, 26), (48, 30.6), (43.6, 40), (42.6, 54), (41.6, 70), (40.8, 82), (44.4, 91, "c"), (47, 82), (46.6, 70), (46.4, 54), (49, 41), (55, 32)]
    p.add(left, hair)
    p.add(mirror(left), hair)
    p.add([(62, 26.6, "c"), (70, 28.6), (76.4, 36), (78.4, 50), (78.6, 66), (78.6, 80, "c"), (76, 70), (75.4, 52), (71.6, 39)], hs)


def cap(p):
    p.sk = sk = "#E9B892"
    hair = "#3A2A22"
    hoodie(p, "#3E62A6", kid=True)
    ears(p, sk, y=56.5, h=9.6, xl=45.4)
    face(p, sk, KIDF)
    kid_features(p, sk, hair)
    # hair tufts peeking under the cap
    tuft = [(44.2, 58, "c"), (42.8, 50), (44.6, 46), (48.6, 47), (47.6, 52.6)]
    p.add(tuft, hair)
    p.add(mirror(tuft), hair)
    red, rd = "#C8473C", dark("#C8473C", .2)
    p.add([(42.2, 48, "c"), (42.6, 38.6), (47.6, 30.8), (55.6, 26.8), (64.4, 26.8), (72.4, 30.8), (77.4, 38.6), (77.8, 48, "c")], red)
    p.add([(64.4, 26.8), (72.4, 30.8), (77.4, 38.6), (77.8, 48, "c"), (70.6, 48, "c"), (70, 38.4), (65.6, 30.4)], rd)
    p.add([(58.8, 25.6, "c"), (61.2, 25.6, "c"), (61.2, 27.6, "c"), (58.8, 27.6, "c")], rd, sharp=True)
    p.add([(54, 35, "c"), (61, 35, "c"), (61, 41, "c"), (54, 41, "c")], "#F2E6CF", sharp=True)
    p.add([(39.4, 47, "c"), (80.6, 47, "c"), (86.4, 50.6), (81, 53.6), (60, 52.2), (39, 53.6), (34, 50.6)], red)
    p.add([(41, 51.2, "c"), (79, 51.2, "c"), (81, 53.6), (60, 52.4), (39, 53.6)], rd)


def beard(p):
    p.sk = sk = "#C58E68"
    hair, stache = "#7A5638", "#4A3226"
    polo(p, "#8A3B4A")
    ears(p, sk, y=52)
    face(p, sk, MALE)
    adult_features(p, sk, hair)
    # thin neat moustache above the lip only
    p.add([(53.6, 70, "c"), (56.8, 67.4), (60, 68.2, "c"), (63.2, 67.4), (66.4, 70, "c"), (63, 70.4), (60, 70, "c"), (57, 70.4)], stache)
    # wavy short crop
    p.add([(42.6, 54, "c"), (41.6, 42), (45, 31.6), (53, 25.6), (63, 24.4), (72.4, 26.6), (78.4, 33.6), (79, 44), (77.6, 54, "c"), (76, 54, "c"), (75.2, 45), (71.4, 39), (60, 37.6), (49.6, 38.6), (45.6, 44), (44.2, 54, "c")], hair)
    for x in (48, 57, 66):
        p.add([(x, 38.6, "c"), (x + 2, 31), (x + 6.4, 28.6), (x + 4.6, 32.6), (x + 5.4, 38, "c")], dark(hair, .22))


def buns(p):
    p.sk = sk = "#E9B892"
    hair, hs, tie = "#2E211B", "#1A120E", "#E0708A"
    crew(p, "#6B4FA0", rib="#F0E4F2")
    for cx in (45.4, 74.6):  # two buns + their shadow side + hair tie
        p.add(blob(cx, 28.6, 7.4, 6.8, tilt=cx), hair)
        p.add([(cx + 1, 22.6), (cx + 6.6, 26), (cx + 6.4, 32.6), (cx + 1.6, 35.4, "c"), (cx + 3.6, 29)], hs)
    p.add([(45.6, 34, "c"), (50.4, 31.4, "c"), (51.4, 34.4, "c"), (47, 36.8, "c")], tie, sharp=True)
    p.add(mirror([(45.6, 34, "c"), (50.4, 31.4, "c"), (51.4, 34.4, "c"), (47, 36.8, "c")]), tie, sharp=True)
    ears(p, sk, y=56.5, h=9.6, xl=45.4)
    face(p, sk, KIDF)
    kid_features(p, sk, hair)
    p.add([(48.4, 64.6, "c"), (52.4, 64), (53, 66.8, "c"), (49, 67.4)], "#E79C8C")
    p.add(mirror([(48.4, 64.6, "c"), (52.4, 64), (53, 66.8, "c"), (49, 67.4)]), "#E79C8C")
    p.add([(44.2, 59, "c"), (42, 46), (45.6, 35), (55, 29.6), (60, 31, "c"), (65, 29.6), (74.4, 35), (78, 46), (75.8, 59, "c"), (74, 50), (70, 46.4), (60, 45, "c"), (50, 46.4), (46, 50)], hair)
    fr = [(45.4, 50, "c"), (47.4, 40), (54, 33.6), (60, 32.4, "c"), (58.4, 39), (54.6, 45.4), (49.6, 49.6, "c")]
    p.add(fr, hair)
    p.add(mirror(fr), hs)


def glasses(p):
    p.sk = sk = "#E2AE88"
    hair = "#1E1A19"
    crew(p, "#B5603A")
    ears(p, sk, y=52.4)
    face(p, sk, TEEN)
    adult_features(p, sk, hair)
    g = "#1F1F22"
    for cx in (52.2, 67.8):  # square frames: sharp rings
        x0, x1, y0, y1 = cx - 6.2, cx + 6.2, 53.2, 62.2
        ring(p, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], [(x0 + 1.3, y0 + 1.3), (x1 - 1.3, y0 + 1.3), (x1 - 1.3, y1 - 1.3), (x0 + 1.3, y1 - 1.3)], g, sharp=True)
    p.add([(58, 55.4, "c"), (62, 55.4, "c"), (62, 56.8, "c"), (58, 56.8, "c")], g, sharp=True)
    p.add([(41.4, 55, "c"), (46, 54.4, "c"), (46, 55.8, "c"), (41.4, 56.6, "c")], g, sharp=True)
    # neat side part, volume on top
    p.add([(42.8, 53, "c"), (41.8, 42), (45, 32), (53, 25.6), (64, 24.6), (73.4, 27.6), (78.4, 35), (78.6, 45), (77.2, 53, "c"), (75.6, 53, "c"), (75, 45), (71, 39.4), (60, 38.6), (50, 39), (46, 44), (44.4, 53, "c")], hair)
    p.add([(47.6, 37.4), (51.6, 30), (59, 26.6), (66, 26.4, "c"), (57.6, 30.6), (52, 36), (50, 40.4, "c")], "#3A3331")


def phones(p):
    p.sk = sk = "#C98F6A"
    hair = "#2B201B"
    hoodie(p, "#D9A23A")
    ears(p, sk, y=52.6)
    face(p, sk, TEEN)
    adult_features(p, sk, hair)
    # messy floppy fringe
    p.add([(42.8, 54, "c"), (41.6, 42), (45, 32), (53, 26.4), (63, 25), (72, 27.6), (78, 34), (79, 44), (77.4, 54, "c"), (75.6, 47), (72, 42), (66, 44.6, "c"), (63, 40), (58, 44.6, "c"), (55, 40), (50, 44.2, "c"), (46.4, 47.4)], hair)
    # over-ear headphones: band + two cups with cushions
    band, bd = "#2E3238", "#1C1F23"
    p.add([(38.8, 52), (38.6, 38), (44, 26.6), (54, 20.8), (66, 20.8), (76, 26.6), (81.4, 38), (81.2, 52, "c"), (78.2, 52, "c"), (78.2, 39), (73.6, 29.8), (65, 24.8), (55, 24.8), (46.4, 29.8), (41.8, 39), (41.8, 52, "c")], band)
    cup = [(35.2, 51.4, "c"), (44.4, 51.4, "c"), (45.6, 55), (45.6, 64), (44.4, 67.6, "c"), (35.2, 67.6, "c"), (34, 64), (34, 55)]
    p.add(cup, band)
    p.add([(41.6, 51.4, "c"), (44.4, 51.4, "c"), (45.6, 55), (45.6, 64), (44.4, 67.6, "c"), (41.6, 67.6, "c")], "#5A6068")
    p.add(mirror(cup), bd)
    p.add(mirror([(41.6, 51.4, "c"), (44.4, 51.4, "c"), (45.6, 55), (45.6, 64), (44.4, 67.6, "c"), (41.6, 67.6, "c")]), "#454A51")
    p.add([(36.4, 56, "c"), (38.2, 56, "c"), (38.2, 63, "c"), (36.4, 63, "c")], "#E0604A", sharp=True)


def grandpa(p):
    p.sk = sk = "#DDAE8E"
    grey, gs = "#8F8A84", "#6F6A65"
    polo(p, "#34466B")
    ears(p, sk, y=53, h=12)
    p.add([(45.6, 42), (46, 33), (51.6, 27.6), (60, 25.8), (68.4, 27.6), (74, 33), (74.4, 42)], sk)  # bald crown
    face(p, sk, OLD)
    p.add([(45, 46, "c"), (45.6, 34), (51.6, 27.6), (60, 25.8), (68.4, 27.6), (74.4, 34), (75, 46, "c"), (60, 45)], sk)  # bald forehead, no hairline shadow
    # short grey sides that hug the scalp outline from ear to crown (bald top)
    side = [(42.4, 58, "c"), (40.8, 46), (42.4, 37.4), (46.2, 31.4), (51.4, 27.6, "c"), (49.8, 31.8), (47, 37), (45.6, 45), (44.8, 58, "c")]
    p.add(side, grey)
    p.add(mirror(side), gs)
    nose(p, sk, y=56.6, h=10)
    for cx, s_ in ((52.2, -1), (67.8, 1)):
        eye(p, cx, 58.2, w=5.8, h=2.8)
        a_ = (cx + s_ * 4.2, 59.6)
        p.add([a_ + ("c",), (a_[0] + s_ * 2.8, a_[1] + .6, "c"), (a_[0] + s_ * 2.8, a_[1] + 1.2, "c")], dark(sk, .12), sharp=True)
    brows(p, [(46.8, 52.4, "c"), (51.2, 50.4), (56, 51.2, "c"), (55.8, 53, "c"), (51.2, 52.4), (47.2, 54, "c")], grey)
    p.add([(55.4, 71.8, "c"), (64.6, 71.8, "c"), (63, 74.8), (60, 75.6), (57, 74.8)], MOUTH)
    p.add([(54, 70.8, "c"), (57.2, 68.6), (60, 69.4, "c"), (62.8, 68.6), (66, 70.8, "c"), (62.8, 71.2), (60, 70.8, "c"), (57.2, 71.2)], "#E2DED8")


def hijab(p):
    p.sk = sk = "#D9A27C"
    scarf, sd = "#2E7470", dark("#2E7470", .22)
    torso(p, "#3F3552")
    # drape over shoulders with two folds
    p.add([(28, 122, "c"), (27, 101), (35, 89), (46, 82), (60, 86), (74, 82), (85, 89), (93, 101), (92, 122, "c")], scarf)
    p.add([(64, 88), (77, 83.6), (86, 91), (81, 97), (71, 94.6)], sd)
    p.add([(38, 92), (45, 85.6), (52, 91), (46, 99, "c")], sd)
    p.add([(83, 92), (92, 101), (92, 122, "c"), (84, 122, "c"), (85, 106)], sd)
    face(p, sk, OVAL)
    # under-scarf band, then the framing scarf (ring around the face opening)
    p.add([(46.4, 36.4, "c"), (73.6, 36.4, "c"), (74.8, 41.6), (60, 39.6), (45.2, 41.6)], "#F1E6D6")
    outer = [(37.6, 50), (39.6, 35.6), (47, 26.6), (60, 23.2), (73, 26.6), (80.4, 35.6), (82.4, 50), (82.4, 64), (79.4, 76), (72, 86), (60, 90.4), (48, 86), (40.6, 76), (37.6, 64)]
    inner = [(47.6, 40.4), (60, 39), (72.4, 40.4), (75.4, 49), (75, 61), (70.8, 71.4), (64, 78), (60, 79.2), (56, 78), (49.2, 71.4), (45, 61), (44.6, 49)]
    ring(p, outer, inner, scarf)
    p.add([(70, 27.6), (77.6, 32.6), (81.6, 44), (82, 60), (79, 74), (74.6, 80, "c"), (76.4, 66), (77, 50), (75, 38)], sd)
    p.add([(48, 84.6), (56, 88.6), (60, 90.4), (64, 88.6), (72, 84.6), (66, 92), (60, 94), (54, 92)], sd)
    adult_features(p, sk, "#2A1E1A", female=True, smile="#A9505A")


def ponytail(p):
    p.sk = sk = "#E6B490"
    hair, hs, tie = "#9A3E24", "#722C18", "#E8C04A"
    # ponytail swings out behind the right side
    p.add([(74, 33), (79, 28.4), (85.4, 30.4), (89.8, 40), (90, 56), (87.2, 70), (82.6, 82, "c"), (81.4, 70), (82.6, 56), (81.6, 44), (78, 37)], hair)
    p.add([(84, 32), (89, 38), (90.4, 50), (89, 64), (85.4, 74, "c"), (85.6, 60), (86, 46)], hs)
    crew(p, "#EDE3D0", rib="#2F3E66")
    ears(p, sk, y=53, h=10.5)
    face(p, sk, OVAL)
    adult_features(p, sk, hs, female=True, smile="#B4545B")
    # sleek pulled-back cap with a side-swept front
    p.add([(43, 54, "c"), (42, 42), (46, 32), (55, 26), (66, 25.6), (74.6, 31), (78.2, 42), (77, 54, "c"), (75.4, 46), (71, 39.6), (60, 37.8), (49, 39.6), (44.6, 46)], hair)
    p.add([(44.6, 46), (47, 36), (55.6, 30), (66, 29.6), (58, 33.6), (51, 39.4), (47, 45.6, "c")], hs)
    p.add([(75.4, 29.4, "c"), (79.4, 26.6, "c"), (82.2, 30.6, "c"), (78, 33.6, "c")], tie, sharp=True)


PEOPLE = {"driver": gen.dad, "long": long, "cap": cap, "grandma": lambda p: gen.grandma(p, bun=.72),
          "beard": beard, "buns": buns, "bob": gen.mom, "glasses": glasses,
          "phones": phones, "grandpa": grandpa, "hijab": hijab, "ponytail": ponytail}


def build(key):
    p = Pic("F2")
    PEOPLE[key](p)
    body = "\n  ".join(p.parts)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">\n'
            f'<defs><clipPath id="c"><circle cx="60" cy="60" r="60"/></clipPath></defs>\n'
            f'<circle cx="60" cy="60" r="60" fill="{desat(BG[key])}"/>\n'
            f'<g clip-path="url(#c)"><g transform="{gen.ZOOM["F2"]}">\n  {body}\n</g></g>\n</svg>\n')


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for k in PEOPLE:
        (OUT / f"{k}.svg").write_text(build(k), encoding="utf-8")
    print("ok", len(PEOPLE))
