"""Browser test for the car UI at 1360x826: flows, no page scroll, and box positions against the mockup.

Run from blipplay/:  python tests/e2e/test_car_ui.py      (needs: pip install playwright, and Google Chrome)
Starts its own server on a free port with a temporary DATA_DIR and no YouTube key, so it uses the starter data.
Mockup checks are skipped when ../mockup/BlipPlay-mockup.html is not next to the code folder.
"""
import os
import pathlib
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

from playwright.sync_api import sync_playwright

CODE = pathlib.Path(__file__).resolve().parents[2]
MOCKUP = CODE.parent / "mockup" / "BlipPlay-mockup.html"
VIEW = {"width": 1360, "height": 826}
CONSENT = ("localStorage.setItem('blipplay_consent_v1', JSON.stringify("
           "{version:'1.0',acceptedAt:new Date().toISOString(),reco:false}))")
# One-time reset per tab, so a reload keeps what the test did
FRESH = "if(!sessionStorage.getItem('t')){sessionStorage.setItem('t','1');localStorage.clear();%s}"
failures = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        failures.append(name)


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def start_server():
    port, data = free_port(), tempfile.mkdtemp(prefix="blipplay-e2e-")
    env = {**os.environ, "PORT": str(port), "DATA_DIR": data, "LOG_SILENT": "1", "YOUTUBE_API_KEY": "", "BRAVE_SEARCH_API_KEY": ""}
    proc = subprocess.Popen(["node", "server.js"], cwd=CODE, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    base = f"http://127.0.0.1:{port}/"
    for _ in range(50):
        try:
            urllib.request.urlopen(base + "api/health", timeout=1)
            return proc, base, data
        except OSError:
            time.sleep(0.2)
    proc.kill()
    sys.exit("server did not start")


def page(browser, url, consent=True):
    pg = browser.new_page(viewport=VIEW)
    pg.errors = []
    pg.on("pageerror", lambda e: pg.errors.append(str(e)))
    pg.add_init_script(FRESH % (CONSENT if consent else ""))
    pg.goto(url)
    pg.wait_for_timeout(1200)
    return pg


BOX = """([root, sels]) => { const b = document.querySelector(root).getBoundingClientRect(); const o = {};
  for (const s of sels) { const e = document.querySelector(s); if (!e) { o[s] = null; continue; }
    const r = e.getBoundingClientRect(); o[s] = [r.x - b.x, r.y - b.y, r.width, r.height].map(Math.round); } return o; }"""


def boxes(pg, root, sels):
    return pg.evaluate(BOX, [root, sels])


def test_consent_gate(b, base):
    pg = page(b, base, consent=False)
    check("first visit opens the consent screen", pg.evaluate("document.querySelector('#v-consent').classList.contains('active')"))
    check("terms card has 4 bullets", pg.locator("#v-consent ul").first.locator("li").count() == 4)
    go = pg.locator("#cs-go")
    check("accept is disabled before ticking", go.is_disabled())
    pg.check("#cs-terms")
    check("one box is not enough", go.is_disabled())
    pg.check("#cs-privacy")
    check("accept is enabled after the 2 required boxes", go.is_enabled())
    go.click()
    pg.wait_for_timeout(500)
    check("accept opens home", pg.evaluate("document.querySelector('#v-home').classList.contains('active')"))
    pg.reload()
    pg.wait_for_timeout(1000)
    check("reload does not ask again", pg.evaluate("document.querySelector('#v-home').classList.contains('active')"))
    check("consent: no page errors", not pg.errors, "; ".join(pg.errors))
    pg.close()


def test_logos_and_covers(b, base):
    pg = page(b, base + "#view=home")
    pins = pg.evaluate("[...document.querySelectorAll('#v-home .pin')].map(p => [p.querySelector('.pin-name').textContent, !!p.querySelector('.pin-av.img img')])")
    want = {"Spin9": True, "Lofi Night Drive": False, "Thai PBS": True, "TNN16": True, "Cool 93": True}
    check("pins show real logos like the mockup", {n: i for n, i in pins} == want, str(pins))
    loaded = pg.evaluate("[...document.querySelectorAll('img.logo-img, .mini-art img')].every(i => i.complete && i.naturalWidth > 0)")
    check("every logo and cover image loads", loaded)
    pg.close()


def test_no_scroll(b, base):
    for view in ["home", "search", "youtube", "player", "music", "tv", "theater", "settings"]:
        p2 = page(b, base + f"#view={view}")
        over = p2.evaluate("""() => [...document.querySelectorAll('.view.active, .view.active *')]
          .filter(e => { const c = getComputedStyle(e); return /(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 1; })
          .map(e => e.id || e.className).slice(0, 3)""")
        check(f"{view}: nothing scrolls at 1360x826", not over, str(over))
        check(f"{view}: no page errors", not p2.errors, "; ".join(p2.errors))
        p2.close()


def test_player_controls(b, base):
    pg = page(b, base + "#view=player")
    s = pg.evaluate("""() => { const t = getComputedStyle(document.querySelector('.p-time'));
      const h = getComputedStyle(document.querySelector('.hud-btn:not(.play)'));
      return [t.height, t.backgroundColor, h.borderTopWidth, h.borderTopColor, getComputedStyle(document.querySelector('.progress')).rowGap]; }""")
    check("time sits on a 48px dark chip", s[0] == "48px" and s[1] == "rgba(16, 17, 20, 0.9)", str(s))
    check("round buttons have a 1px border", s[2] == "1px" and s[3] == "rgba(255, 255, 255, 0.26)", str(s))
    check("24px between seek bar and buttons", s[4] == "24px", str(s))
    pg.close()


def test_clear_data(b, base):
    pg = page(b, base + "#view=settings")
    pg.click("[data-pane=privacy]")
    bg = pg.evaluate("getComputedStyle(document.getElementById('btn-clear-data')).backgroundColor")
    check("clear-data button is red", bg == "rgb(229, 34, 34)", bg)
    pg.click("#btn-clear-data")
    go = pg.locator("#btn-clear-go")
    check("confirm starts disabled", go.is_disabled())
    pg.fill("#clear-input", "ลบ")
    check("wrong word keeps it disabled", go.is_disabled())
    pg.fill("#clear-input", "ล้างข้อมูล")
    check("typed word enables it", go.is_enabled())
    go.click()
    pg.wait_for_timeout(800)
    check("clearing removes the consent record", pg.evaluate("localStorage.getItem('blipplay_consent_v1') === null"))
    pg.close()


def test_english(b, base):
    pg = page(b, base + "?lang=en", consent=False)
    text = pg.inner_text("#v-consent")
    check("EN consent shows the liability bullet", "liability is capped" in text)
    pg.close()
    pg = page(b, base + "?lang=en#view=settings")
    pg.click("[data-pane=privacy]")
    pg.click("#btn-clear-data")
    word = pg.inner_text("#clear-word").strip()
    pg.fill("#clear-input", "clear data")
    check("EN word is 'Clear data' and typing it in any case unlocks", word == "Clear data" and pg.locator("#btn-clear-go").is_enabled(), word)
    pg.close()


# Elements that must sit where the mockup puts them (±2 px), per screen: (mockup screen, app view, selectors)
PARITY = [
    ("home", "home", [".home-search", ".now-hero", ".apps-row", ".pin-row", ".dock"]),
    ("youtube", "youtube", [".app-head", ".chips", ".yt-grid"]),
    ("music", "music", [".music-now", ".m-right", ".radio-search", ".m-controls"]),
    # the channel list fills the guide in the app (more channels), so check its first row instead of the list box
    ("tv", "tv", [".guide-head", ".ch", ".tv-stage-col", ".stage", ".zapper", ".lower-third"]),
    ("theater", "theater", [".soon-card", ".soon-logos"]),
    ("player", "player", [".stage", ".pinfo", ".rail-head", ".progress", ".p-row"]),
]


def test_mockup_parity(b, base):
    if not MOCKUP.exists():
        print("SKIP mockup parity (mockup not found)")
        return
    for m_screen, view, sels in PARITY:
        sels = [f"#v-{view} {s}" if not s.startswith(".dock") else s for s in sels]
        mp = b.new_page(viewport={"width": 1400, "height": 990})
        mp.goto(MOCKUP.as_uri() + "#screen=" + m_screen)
        mp.wait_for_timeout(1000)
        want = boxes(mp, ".car-display", sels)
        mp.close()
        ap = page(b, base + "#view=" + view)
        got = boxes(ap, "#car-display", sels)
        ap.close()
        for s in sels:
            w, g = want[s], got[s]
            # the mockup frame has a 1px border (the app view is 2px taller), so allow 2px on position, 3px on size
            ok = w is not None and g is not None and all(abs(x - y) <= (2 if i < 2 else 3) for i, (x, y) in enumerate(zip(w, g)))
            check(f"{view} {s} matches mockup", ok, f"mockup {w} app {g}")


def main():
    proc, base, data = start_server()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel="chrome")
            for t in (test_consent_gate, test_logos_and_covers, test_no_scroll, test_player_controls,
                      test_clear_data, test_english, test_mockup_parity):
                t(b, base)
            b.close()
    finally:
        proc.kill()
        shutil.rmtree(data, ignore_errors=True)
    print(f"\n{len(failures)} failed" if failures else "\ne2e car UI tests passed")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
