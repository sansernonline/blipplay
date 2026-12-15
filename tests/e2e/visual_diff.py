"""Screenshot diff against the mockup: capture each screen of the mockup and of the app at 1360x826, compare pixel by pixel.

Run from blipplay/:  python tests/e2e/visual_diff.py            report + images, fails when a screen got worse than its limit
                     python tests/e2e/visual_diff.py --update   write today's numbers as the new limits (after a deliberate change)
Needs: pip install playwright pillow, and Google Chrome. Uses the starter data (no YouTube key), so clips match run to run.

For every screen it writes ../_to_delete/visual-diff/<screen>.png: mockup | app | differences in red over a dimmed app.
Live areas (clock, video) are painted grey in both shots before comparing, so a playing video does not count as a difference.
The score is the share of pixels whose colour differs by more than TOLERANCE on any channel. Phase 2-3 parts that the app
leaves out on purpose (AGENT-LOOP section 4) still count, which is why each screen has its own limit instead of 0.
"""
import io
import json
import pathlib
import shutil
import sys

from PIL import Image, ImageChops, ImageDraw
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from test_car_ui import CODE, MOCKUP, VIEW, page, start_server  # noqa: E402

TOLERANCE = 40          # per channel, 0-255: ignores anti-aliasing and font hinting, catches real colour or position changes
MARGIN = 1.0            # percentage points a screen may drift above its stored limit before the check fails
LIMITS = pathlib.Path(__file__).with_name("visual-limits.json")
OUT = CODE.parent / "_to_delete" / "visual-diff"
MASK = [".clock", "#v-player .stage", "#v-tv .stage"]
PRIVACY = "document.querySelector('[data-pane=privacy]').click()"
REPORT = "document.querySelector('[data-pane=report]').click()"
# (name, mockup screen, app view, js to run in the app after load, app needs consent)
SCREENS = [
    ("consent", "consent", "home", None, False),
    ("home", "home", "home", None, True),
    ("youtube", "youtube", "youtube", None, True),
    ("player", "player", "player", None, True),
    ("music", "music", "music", None, True),  # owner 2026-12-15: the music page opens on the music apps tab
    ("tv", "tv", "tv", None, True),
    ("theater", "theater", "theater", None, True),
    ("privacy", "privacy", "settings", PRIVACY, True),
    ("report", "report", "settings", REPORT, True),
    # owner 2026-12-14: the mockup shows the full profiles and plans; the app is checked against the phase 1 variants
    ("profiles", "profiles-p1", "profiles", None, True),
    ("plans", "plans-p1", "plans", None, True),
    ("music-radio", "music-radio", "music", "document.querySelector('#music-src [data-src=radio]').click()", True),
]
RECTS = "(sels) => sels.flatMap(s => [...document.querySelectorAll(s)]).map(e => e.getBoundingClientRect()).filter(r => r.width && r.height).map(r => [r.x, r.y, r.right, r.bottom])"


def shoot_mockup(browser, screen):
    pg = browser.new_page(viewport={"width": 1400, "height": 990})
    pg.goto(MOCKUP.as_uri() + "#screen=" + screen)
    pg.wait_for_timeout(900)
    box = pg.locator(".car-display").first.bounding_box()
    # the mockup frame has a 1px border: crop it so both shots are exactly 1360x826
    clip = {"x": box["x"] + 1, "y": box["y"] + 1, "width": VIEW["width"], "height": VIEW["height"]}
    rects = [[x - clip["x"], y - clip["y"], r - clip["x"], b - clip["y"]] for x, y, r, b in pg.evaluate(RECTS, MASK)]
    img = Image.open(io.BytesIO(pg.screenshot(clip=clip))).convert("RGB")
    pg.close()
    return img, rects


def shoot_app(browser, base, view, js, consent):
    pg = page(browser, base + "#view=" + view, consent=consent)
    if js:
        pg.evaluate(js)
        pg.wait_for_timeout(500)
    rects = pg.evaluate(RECTS, MASK)
    img = Image.open(io.BytesIO(pg.screenshot())).convert("RGB")
    pg.close()
    return img, rects


def compare(name, mock, app, rects):
    size = (VIEW["width"], VIEW["height"])
    mock, app = mock.crop((0, 0) + size), app.crop((0, 0) + size)
    for img in (mock, app):
        d = ImageDraw.Draw(img)
        for x, y, r, b in rects:
            d.rectangle([x, y, r, b], fill=(128, 128, 128))
    diff = ImageChops.difference(mock, app)
    per_band = [b.point(lambda v: 255 if v > TOLERANCE else 0) for b in diff.split()]
    hit = ImageChops.lighter(ImageChops.lighter(per_band[0], per_band[1]), per_band[2])
    pct = 100 * hit.histogram()[255] / (hit.width * hit.height)
    over = Image.blend(app, Image.new("RGB", app.size, (0, 0, 0)), 0.6)
    over.paste(Image.new("RGB", app.size, (255, 40, 40)), mask=hit)
    sheet = Image.new("RGB", (app.width * 3 + 32, app.height), (255, 255, 255))
    for i, im in enumerate((mock, app, over)):
        sheet.paste(im, (i * (app.width + 16), 0))
    OUT.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT / f"{name}.png")
    return round(pct, 2)


def main():
    update = "--update" in sys.argv
    if not MOCKUP.exists():
        sys.exit("mockup not found next to the code folder: " + str(MOCKUP))
    limits = json.loads(LIMITS.read_text(encoding="utf-8")) if LIMITS.exists() else {}
    proc, base, data = start_server()
    results = {}
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel="chrome")
            for name, m_screen, view, js, consent in SCREENS:
                mock, m_rects = shoot_mockup(b, m_screen)
                app, a_rects = shoot_app(b, base, view, js, consent)
                results[name] = compare(name, mock, app, m_rects + a_rects)
            b.close()
    finally:
        proc.kill()
        shutil.rmtree(data, ignore_errors=True)
    worse = []
    print(f"{'screen':10} {'differs':>8} {'limit':>7}")
    for name, pct in results.items():
        lim = limits.get(name)
        bad = lim is not None and pct > lim + MARGIN
        worse += [name] if bad else []
        print(f"{name:10} {pct:7.2f}% {('-' if lim is None else f'{lim:.2f}%'):>7} {'WORSE' if bad else ''}")
    print(f"\nimages: {OUT}")
    if update:
        LIMITS.write_text(json.dumps(results, indent=1) + "\n", encoding="utf-8")
        print(f"limits written to {LIMITS.name}")
        return
    if worse:
        print("worse than limit: " + ", ".join(worse))
        sys.exit(1)
    print("visual diff within limits")


if __name__ == "__main__":
    main()
