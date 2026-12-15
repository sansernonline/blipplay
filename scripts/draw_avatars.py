"""Draws the BlipPlay profile pictures into public/img/avatars/. Run: python scripts/draw_avatars.py

Avatar set v4 (owner 2026-12-14 round 4: cuter, flat design, no outlines). Tapered face, soft tone shading."""
import pathlib

INK = "#2F2328"
SW = 1.5
OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "img" / "avatars"


def face_path(cx=50, cy=50, rx=26, ry=25):
    rx *= 0.88
    top, chin = cy - ry, cy + ry * 1.12
    f = lambda v: f"{v:.1f}"
    return (f"M{f(cx-rx)} {f(cy)}C{f(cx-rx)} {f(cy-ry*0.78)} {f(cx-rx*0.56)} {f(top)} {f(cx)} {f(top)}"
            f"S{f(cx+rx)} {f(cy-ry*0.78)} {f(cx+rx)} {f(cy)}"
            f"C{f(cx+rx)} {f(cy+ry*0.45)} {f(cx+rx*0.46)} {f(chin)} {f(cx)} {f(chin)}"
            f"S{f(cx-rx)} {f(cy+ry*0.45)} {f(cx-rx)} {f(cy)}Z")


def ln(d, color=INK, w=SW, fill="none", extra=""):
    return f'<path d="{d}" fill="{fill}" stroke="{color}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"{extra}/>'


def shape(d, fill, extra=""):
    return f'<path d="{d}" fill="{fill}"{extra}/>'


def body(cloth, collar="v", trim="#FFFFFF"):
    s = shape("M13 104C14 87 29 80 50 80S86 87 87 104Z", cloth)
    if collar == "v":
        s += ln("M43 80.5 50 88 57 80.5", trim, 2.2)
    elif collar == "crew":
        s += ln("M41 81Q50 87 59 81", trim, 2.2)
    elif collar == "hood":
        s += shape("M30 84C36 90 44 92 50 92S64 90 70 84C66 80 58 79 50 79S34 80 30 84Z", cloth) + ln("M45 91V99M55 91V99", trim, 1.6)
    elif collar == "cardigan":
        s += ln("M44 80.5 50 96 56 80.5", trim, 2) + '<circle cx="50" cy="99" r="1.3" fill="#FFF"/>'
    elif collar == "polo":
        s += shape("M42 80 50 86 46 90 40 83Z", trim) + shape("M58 80 50 86 54 90 60 83Z", trim)
    return s


def neck(skin, shade):
    return shape("M43.5 70V81Q50 85 56.5 81V70Z", skin) + f'<path d="M43.5 73Q50 78 56.5 73V70H43.5Z" fill="{shade}" opacity=".55"/>'


def ears(skin):
    return "".join(shape(f"M{x} 49.5c-4.2-1.2-6 2.4-5 5.6 0.8 2.6 3 3.6 5.2 3" if x < 50 else f"M{x} 49.5c4.2-1.2 6 2.4 5 5.6-0.8 2.6-3 3.6-5.2 3", skin) for x in (28.5, 71.5))


def eyes(kind="m", iris="#3A2B2E"):
    s = ""
    for x in (41, 59):
        s += (f'<ellipse cx="{x}" cy="54" rx="3.3" ry="4" fill="{iris}"/><circle cx="{x-1.1}" cy="52.5" r="1.3" fill="#FFF"/>'
              f'<circle cx="{x+1.2}" cy="55.6" r=".6" fill="#FFF"/>')
        if kind == "f":
            dx = -1 if x < 50 else 1
            s += ln(f"M{x+2.9*dx} 51.6l{1.8*dx} -1.5", iris, 1.3)
    return s


def brows(color, lift=0):
    return ln(f"M36.5 {47-lift}Q41 {44.8-lift} 45 {46.4-lift}", color, 1.9) + ln(f"M55 {46.4-lift}Q59 {44.8-lift} 63.5 {47-lift}", color, 1.9)


def nose(shade):
    return f'<ellipse cx="50" cy="59.6" rx="1.6" ry="1.1" fill="{shade}" opacity=".8"/>'


def mouth(kind="smile"):
    if kind == "smile":
        return ln("M45.5 64.2Q50 67.8 54.5 64.2", "#8A3B42", 1.6)
    if kind == "grin":
        return shape("M45 63.4Q50 70 55 63.4Z", "#9C3D48") + shape("M47 66.6Q50 68.6 53 66.6Q50 65.4 47 66.6Z", "#F07C88")
    if kind == "lips":
        return f'<path d="M46 63.8Q50 68.4 54 63.8Q50 65.2 46 63.8Z" fill="#D9606C"/>'
    return ""


def blush(op=".35"):
    return f'<ellipse cx="35" cy="61.5" rx="4.4" ry="2.8" fill="#FF7E86" opacity=".5"/><ellipse cx="65" cy="61.5" rx="4.4" ry="2.8" fill="#FF7E86" opacity=".5"/>'


def shine(d):
    return ln(d, "#FFFFFF", 2.2, extra=' opacity=".3"')


def face(skin):
    sh = {v[0]: v[1] for v in SK.values()}[skin]
    return shape(face_path(), skin) + shape("M30 47C30 38 38 31 50 31C40 34 34 40 32 50Z", sh, ' opacity=".35"')


def svg(bg, *parts):
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
            f'<rect width="100" height="100" fill="{bg}"/>' + "".join(parts) + "</svg>")


SK = {"light": ("#F6C9A4", "#E0A47E"), "tan": ("#E9B48A", "#C98D63"), "brown": ("#C98B5E", "#A86D45"), "fair": ("#FAD7BD", "#E8B796")}


def common(skin, cloth, collar="v", trim="#FFFFFF"):
    s, sh = SK[skin]
    return [body(cloth, collar, trim), neck(s, sh), ears(s), face(s)]


def features(skin, kind="m", brow="#3B2A24", mth="smile", bl=".35", lift=0):
    s, sh = SK[skin]
    return [brows(brow, lift), eyes(kind), nose(sh), mouth(mth), blush(bl)]


AV = {}
# 1 driver: neat side part, polo
H = "#2B201C"
AV["driver"] = svg("#9CC3F0", *common("light", "#3E7BD6", "polo"),
    shape("M27 50C25 31 36 19 51 19C66 19 76 30 73 50C71 41 67 36 61 34C55 35 47 33 42 29C38 35 32 41 27 50Z", H),
    shine("M55 23C61 23.5 66 26.5 68.5 31"), *features("light"))
# 2 long wavy hair
H = "#6B3A22"
AV["long"] = svg("#A8E0D2",
    shape("M24 50C21 27 37 16 50 16S79 27 76 50C77 64 80 78 82 92L18 92C20 78 23 64 24 50Z", H),
    *common("fair", "#F2B33D", "crew"),
    shape("M27 52C26 33 37 22 50 22S74 33 73 52C71 42 65 34 53 30C47 37 37 43 27 52Z", H),
    shine("M33 33C37 27 43 24 49 23.5"), *features("fair", "f", "#5A3020", "lips", ".45"))
# 3 boy with cap
AV["cap"] = svg("#FFE08A", *common("light", "#F06450", "crew"),
    shape("M27 48C27 44 28 41 30 39L70 39C72 41 73 44 73 48C68 45 32 45 27 48Z", "#3B2A24"),
    shape("M25 42C25 25 36 16 50 16S75 25 75 42Z", "#E84B3C"),
    shape("M60 38.5H86Q89 41 86 43.5H60Z", "#C8372A"), '<circle cx="50" cy="16.5" r="2.2" fill="#C8372A"/>',
    shine("M33 28C37 22 43 19.5 49 19"), *features("light", brow="#3B2A24", mth="grin"))
# 4 grandma with bun and round glasses
H = "#D9DCE3"
AV["grandma"] = svg("#D7C6F5", *common("fair", "#8A63D2", "cardigan"),
    shape("M43 19A7 7 0 1 1 57 19A7 7 0 1 1 43 19Z", H),
    shape("M26 50C24 31 36 21 50 21S76 31 74 50C71 41 64 34 50 33C40 34 31 40 26 50Z", H),
    shine("M36 27C40 24 45 23 50 23"), *features("fair", "f", "#A9AEB8", "smile", ".45"),
    ln("M35.2 53.5a5.8 5.8 0 1 0 11.6 0a5.8 5.8 0 1 0-11.6 0M53.2 53.5a5.8 5.8 0 1 0 11.6 0a5.8 5.8 0 1 0-11.6 0M46.8 53Q50 51 53.2 53", "#7A5A48", 1.4))
# 5 bearded man
H = "#2A1C17"
AV["beard"] = svg("#F8BE98", *common("brown", "#3F7D5C", "crew"),
    shape("M27 47C26 30 37 20 50 20S74 30 73 47C70 39 63 33 50 33S30 39 27 47Z", H),
    shape("M27.5 52C28 70 38 80 50 80S72 70 72.5 52C70 59 67 62 63 64C58 61 42 61 37 64C33 62 30 59 27.5 52Z", H),
    shine("M38 25C42 22.5 47 21.6 52 21.8"), *features("brown", brow=H, mth="grin", bl=".2"))
# 6 girl with two buns
H = "#2B201C"
AV["buns"] = svg("#F7B8D2", *common("fair", "#F2A43A", "crew"),
    shape("M22 27A8.5 8.5 0 1 1 39 27A8.5 8.5 0 1 1 22 27Z", H), shape("M61 27A8.5 8.5 0 1 1 78 27A8.5 8.5 0 1 1 61 27Z", H),
    '<circle cx="36.5" cy="22" r="2" fill="#FF6FA5"/><circle cx="63.5" cy="22" r="2" fill="#FF6FA5"/>',
    shape("M27 50C25 30 37 21 50 21S75 30 73 50V43C66 38.5 58 38 50 39S34 38.5 27 43Z", H),
    *features("fair", "f", H, "smile", ".5", lift=-1))
# 7 bob with bangs
H = "#4A2B1E"
AV["bob"] = svg("#A6E3F0",
    shape("M24 50C22 28 37 18 50 18S78 28 76 50L77 72Q70 76 66 71H34Q30 76 23 72Z", H),
    *common("light", "#1F9AA8", "crew"),
    shape("M28 45C30 30 40 24 50 24S70 30 72 45C64 40.5 57 40 50 40S36 40.5 28 45Z", H),
    shine("M35 29C40 25 46 24 51 24"), *features("light", "f", H, "lips", ".4"))
# 8 young man, undercut, square glasses
H = "#1E1A1A"
AV["glasses"] = svg("#C9D3E0", *common("tan", "#2C2F36", "crew", "#9AA3B2"),
    shape("M28 44C27 25 40 16 54 17C66 18 74 26 73 42C66 35 57 32 45 34C38 35 32 39 28 44Z", H),
    shine("M44 20.5C51 19 58 20 63 23"), *features("tan", brow=H),
    ln("M34.8 49.6h11.6v7.6h-11.6zM53.6 49.6h11.6v7.6h-11.6zM46.4 52.4Q50 50.8 53.6 52.4", INK, 1.5))
# 9 teen with headphones
H = "#5B3A26"
AV["phones"] = svg("#B7E4A8", *common("light", "#5867E8", "hood"),
    shape("M26 48L27.5 34L33 30.5L34 22.5L41 26L46.5 17.5L51.5 24.5L58.5 18.5L60 26.5L67 23.5L67 31L72.5 34L74 48C70 40 62 36 50 36S30 40 26 48Z", H),
    ln("M24.5 50C22.5 24 77.5 24 75.5 50", "#2F2328", 3.4), shape("M21 46H28V60H21Z", "#E8EAEE"), shape("M72 46H79V60H72Z", "#E8EAEE"),
    *features("light", brow=H, mth="grin"))
# 10 grandpa, mustache
H = "#E4E6EA"
AV["grandpa"] = svg("#F6D6A8", *common("tan", "#8B6A4E", "cardigan"),
    shape("M27 52C25.5 42 27.5 36 31.5 33.5L34 45Z", H), shape("M73 52C74.5 42 72.5 36 68.5 33.5L66 45Z", H),
    shine("M42 27.5C46 26.5 52 26.5 56 27.5"), *features("tan", brow="#B9BEC6", mth="smile", bl=".25"),
    shape("M42 62.5C45 59.5 48.5 60 50 61.5C51.5 60 55 59.5 58 62.5C54.5 63.5 52 63 50 62C48 63 45.5 63.5 42 62.5Z", H))
# 11 hijab
AV["hijab"] = svg("#F3D1C4", body("#C04E6A", "none"),
    shape("M22 56C20 30 34 15 50 15S80 30 78 56C80 74 75 86 69 94H31C25 86 20 74 22 56Z", "#E26A85"),
    shape(face_path(), SK["light"][0]), ln("M30 40C36 30 44 27 50 27S64 30 70 40", "#C04E6A", 1.4, extra=' opacity=".6"'),
    *features("light", "f", "#3B2A24", "lips", ".45"))
# 12 ponytail, sporty
H = "#3A2418"
AV["ponytail"] = svg("#FFD3A8",
    shape("M69 33C85 33 91 50 84 70C82 59 77 50 70 45Z", H),
    *common("tan", "#E85D3F", "v"),
    shape("M27 50C25 31 37 20 51 20S76 30 73 49C70 39 64 33 56 31C49 31 40 33 34 37C31 40 29 45 27 50Z", H),
    '<rect x="66.5" y="31" width="5" height="4" rx="1.5" fill="#46C2B6" transform="rotate(30 69 33)"/>',
    shine("M38 24.5C43 22 49 21.6 54 22.4"), *features("tan", "f", H, "lips", ".4"))

NAMES = {"driver": "ผู้ชายผมสั้น", "long": "ผู้หญิงผมยาว", "cap": "เด็กใส่หมวก", "grandma": "ยายใส่แว่น", "beard": "ผู้ชายมีหนวด", "buns": "เด็กผู้หญิงผมจุก",
         "bob": "ผู้หญิงผมบ๊อบ", "glasses": "หนุ่มแว่น", "phones": "วัยรุ่นใส่หูฟัง", "grandpa": "ตามีหนวด", "hijab": "ผู้หญิงคลุมฮิญาบ", "ponytail": "ผู้หญิงหางม้า"}

if __name__ == "__main__":
    for k, v in AV.items():
        (OUT / f"{k}.svg").write_text(v, encoding="utf-8")
    print(f"wrote {len(AV)} avatars to {OUT}")
