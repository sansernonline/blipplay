"""Browser test for the car UI at 1360x826: flows, no page scroll, and box positions against the mockup.

Run from blipplay/:  python tests/e2e/test_car_ui.py      (needs: pip install playwright, and Google Chrome)
Starts its own server on a free port with a temporary DATA_DIR and no YouTube key, so it uses the starter data.
Mockup checks are skipped when ../mockup/BlipPlay-mockup.html is not next to the code folder.
"""
import json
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


def start_server(extra_env=None):
    port, data = free_port(), tempfile.mkdtemp(prefix="blipplay-e2e-")
    env = {**os.environ, "PORT": str(port), "DATA_DIR": data, "LOG_SILENT": "1", "YOUTUBE_API_KEY": "", "BRAVE_SEARCH_API_KEY": "",
           "GOOGLE_CLIENT_ID": "", **(extra_env or {})}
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
    # owner 2026-12-17: home has no app-tile row and there is no cinema menu
    check("home has no app-tile row", pg.locator("#v-home .apps-row, #v-home .app-tile").count() == 0)
    check("no cinema menu or page", pg.locator(".dock-item[data-app=theater], #v-theater").count() == 0)
    pg.evaluate("StaxOS.openView('theater')")
    check("old cinema link lands on home", pg.evaluate("document.querySelector('#v-home').classList.contains('active')"))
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
    # Letter badges allowed: starter channels with no usable logo (see public/img/logos/CREDITS.md).
    # The music list also holds ~50 stations from the public radio directory, so there only the named ones must have a logo.
    no_logo = {"tv": [], "music": [""], "youtube": ["Roadtrip 4K", "EV Podcast TH"]}
    must_have = {"music": ["MCOT news network"]}
    for view, sel in {"tv": "#channels .ch-logo", "music": "#tracks .trk-av", "youtube": "#yt-grid .ch-av"}.items():
        pg = page(b, base + f"#view={view}")
        pg.wait_for_timeout(1500)
        res = pg.evaluate(f"""() => [...document.querySelectorAll('{sel}')].map(b => {{
          const i = b.querySelector('img');
          return [b.parentElement.textContent.replace(/\\s+/g, ' ').trim(), !!i && i.complete && i.naturalWidth > 0]; }})""")
        bad = [t for t, ok in res if not ok and not any(n in t for n in no_logo[view])]
        bad += [n for n in must_have.get(view, []) if not any(n in t and ok for t, ok in res)]
        check(f"{view}: every channel, station and YouTube channel has a loaded logo ({len(res)} seen)", res and not bad, str(bad))
        pg.close()


def test_no_scroll(b, base):
    for view in ["home", "search", "youtube", "player", "music", "tv", "settings"]:
        p2 = page(b, base + f"#view={view}")
        over = p2.evaluate("""() => [...document.querySelectorAll('.view.active, .view.active *')]
          .filter(e => !['tracks', 'channels', 'yt-grid'].includes(e.id)) // owner 2026-12-15: the 20-item suggestion lists scroll inside; the page itself does not
          .filter(e => !e.classList.contains('rail-list')) // owner 2026-12-18: the player's queue rail scrolls inside too
          .filter(e => { const c = getComputedStyle(e); return /(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 1; })
          .map(e => e.id || e.className).slice(0, 3)""")
        check(f"{view}: the page does not scroll at 1360x826 (suggestion lists may)", not over, str(over))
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


def test_about_and_legal(b, base):
    # owner 2026-12-16: About shows the version big and clear; the policy link lives in the PDPA pane
    pg = page(b, base + "#view=settings")
    pg.click("[data-pane=about]")
    num = pg.inner_text("#pane-about .about-num").strip()
    size = pg.evaluate("parseFloat(getComputedStyle(document.querySelector('#pane-about .about-num')).fontSize)")
    check("About shows version 2.2.0 at 28px or more", num == "2.2.0" and size >= 28, f"{num} {size}")
    check("About has no /legal link of its own", pg.locator("#pane-about a[href='/legal']").count() == 0)
    pg.click("#pane-about [data-goto-pane=privacy]")
    check("policy button opens the PDPA pane with the /legal link", pg.is_visible("#pane-privacy a[href='/legal']")
          and pg.get_attribute("#set-nav [data-pane=privacy]", "aria-selected") == "true")
    pg.goto(base + "legal" if base.endswith("/") else base + "/legal")
    font = pg.evaluate("getComputedStyle(document.body).fontFamily")
    check("/legal uses the app font, not the browser default", font.startswith("Inter"), font)
    pg.close()


# Elements that must sit where the mockup puts them (±2 px), per screen: (mockup screen, app view, selectors)
PARITY = [
    ("home", "home", [".home-search", ".now-hero", ".pin-row", ".dock"]),
    ("youtube", "youtube", [".app-head", ".chips", ".yt-grid"]),
    ("music", "music", [".music-now", ".m-right", ".m-head .head-search", ".m-controls"]),
    # the channel list fills the guide in the app (more channels), so check its first row instead of the list box
    ("tv", "tv", [".guide-head", ".ch", ".tv-stage-col", ".stage", ".zapper", ".lower-third"]),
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


def test_tap_hides_controls(b, base):
    # owner 2026-12-14: touching an empty spot on the YouTube player hides the controls, touching again brings them back
    pg = page(b, base + "#view=player")
    off = "() => document.querySelector('#v-player .stage').classList.contains('hud-off')"
    first = pg.evaluate(off)
    pg.click("#tap-layer", position={"x": 40, "y": 200})
    pg.wait_for_timeout(300)
    hidden = pg.evaluate(off)
    pg.click("#tap-layer", position={"x": 40, "y": 200})
    pg.wait_for_timeout(300)
    check("tap on empty video hides the controls", first is False and hidden is True, f"before={first} after={hidden}")
    check("second tap shows them again", pg.evaluate(off) is False)
    # owner 2026-12-18: a tap low on the YouTube video showed YouTube's own controls; every empty spot must reach the tap layer
    pg.evaluate("document.querySelector('#v-player .stage').classList.add('hud-off')")
    spots = pg.evaluate("""() => { const r = document.querySelector('#v-player .stage').getBoundingClientRect();
      return [[0.5, 0.95], [0.1, 0.95], [0.97, 0.95], [0.97, 0.85], [0.8, 0.9]].map(([fx, fy]) => {
        const e = document.elementFromPoint(r.x + r.width * fx, r.y + r.height * fy); return e ? (e.id || e.tagName) : null; }); }""")
    check("hidden controls: a tap anywhere low on the video lands on the app, never on YouTube",
          all(s == "tap-layer" for s in spots), str(spots))
    pg.click("#tap-layer", position={"x": 20, "y": 20})
    pg.wait_for_timeout(300)
    check("videos block picture-in-picture", pg.evaluate("[...document.querySelectorAll('video')].every(v => v.disablePictureInPicture)"))
    pg.close()


def test_top_bar(b, base):
    pg = page(b, base + "#view=home")
    check("profile in the top bar, no package chip there (package lives in the profile page)", pg.is_visible("#btn-me")
          and pg.locator(".status-right .plan-chip").count() == 0)
    seen = []
    for _ in range(3):
        pg.click("#btn-theme")
        pg.wait_for_timeout(200)
        seen.append(pg.is_visible("#theme-lbl"))
    check("theme button shows Auto in exactly one of its 3 modes", seen.count(True) == 1, str(seen))
    check("Auto mode is a sun with a small A", pg.inner_text("#theme-lbl").strip() == "A"
          and pg.locator("#i-theme-auto circle").count() == 1 and pg.locator("#i-theme-auto path").count() == 1)
    # owner 2026-12-14: the profile and the Free chip open their own pages; phase 1 has one profile and one plan
    pg.click("#btn-me")
    pg.wait_for_timeout(200)
    check("profile page: one profile, no add button", pg.is_visible("#pane-profile")
          and pg.locator("#pane-profile .prof-t").count() == 1 and pg.locator("#pane-profile .add, #prof-add").count() == 0)
    # owner 2026-12-15: profile is the first item of the settings menu, the bell sits right beside the picture, no separate gear
    check("profile is the first settings item and is selected", pg.is_visible("#v-settings")
          and pg.get_attribute("#set-nav .set-link >> nth=0", "data-pane") == "profile"
          and pg.get_attribute("#set-nav [data-pane=profile]", "aria-selected") == "true")
    check("top bar right to left: picture, bell, theme; no gear button", pg.evaluate(
          "[...document.querySelector('#btn-me').parentElement.children].filter(e => e.tagName !== 'SPAN' || e.querySelector('#btn-notif'))"
          ".map(e => e.id || e.querySelector('button').id).join(',')") == "btn-theme,btn-notif,btn-me"
          and pg.locator("#btn-settings").count() == 0)
    pg.goto(base + "#view=profiles")
    pg.reload()
    pg.wait_for_timeout(300)
    check("old #view=profiles link lands on the profile pane", pg.is_visible("#pane-profile"))
    # owner 2026-12-14: tap the profile to pick a drawn picture and a name; the pick shows in the top bar after reload
    pg.click("#prof-me")
    pg.wait_for_timeout(200)
    check("tapping the profile opens a sheet with 12 drawn pictures",
          pg.is_visible("#prof-sheet") and pg.locator("#avatar-grid button").count() == 12)
    pg.click("#avatar-grid [data-av=beard]")
    pg.fill("#pe-name", "แม่")
    pg.click("#pe-save")
    pg.wait_for_timeout(200)
    pg.reload()
    pg.wait_for_timeout(900)
    check("picked picture and name stay after reload", pg.get_attribute("#btn-me img", "src") == "/img/avatars/beard.svg?v=4"
          and pg.get_attribute("#prof-me img", "src") == "/img/avatars/beard.svg?v=4" and pg.inner_text("#prof-me-name") == "แม่")
    pg.click("#btn-me")
    pg.wait_for_timeout(200)
    pg.click("#prof-me")
    pg.wait_for_timeout(200)
    pg.click("#pe-cancel")
    check("cancel closes the sheet without changes", not pg.is_visible("#prof-sheet") and pg.inner_text("#prof-me-name") == "แม่")
    check("profile page shows the current plan: Free, in use, 0 baht", pg.is_visible("#pane-profile .plan-card")
          and pg.inner_text("#pane-profile .plan-now") == "Free" and pg.is_visible("#pane-profile .plan-card .use-pill")
          and "0 บาท" in pg.inner_text("#pane-profile .plan-price"))
    check("profile page lists each linked account: YouTube not linked, music apps later",
          pg.is_visible("#prof-acct-yt") and pg.inner_text("#acct-sum") == "ยังไม่ได้เชื่อม"
          and pg.locator("#pane-profile .prof-acct").count() == 2 and pg.locator("#pane-profile .prof-acct.off").count() == 1)
    pg.click("#btn-accounts")
    pg.wait_for_timeout(200)
    check("linked-accounts pane: menu selected, YouTube row plus 6 music apps not yet linkable",
          pg.is_visible("#pane-accounts") and pg.get_attribute("#set-nav [data-pane=accounts]", "aria-selected") == "true"
          and pg.locator("#pane-accounts .acct-row").count() == 7 and pg.locator("#pane-accounts .acct-row.off").count() == 6)
    check("YouTube linking is off while the server has no Google Client ID", pg.is_disabled("#btn-yt-link"))
    pg.click("[data-pane=profile]")
    pg.wait_for_timeout(200)
    pg.click("#btn-plan")
    pg.wait_for_timeout(200)
    # 386fa3d (2026-12-17) took the package link out of the settings menu, maybe by accident (รอยืนยัน · ผู้ใช้):
    # the pane must open from the profile either way, and the link, when present, is the selected one
    nav_plan = pg.locator("#set-nav [data-pane=plan]")
    check("package pane opens from the profile, Free is the only plan",
          pg.is_visible("#pane-plan") and (nav_plan.count() == 0 or nav_plan.get_attribute("aria-selected") == "true")
          and pg.locator("#pane-plan .pl").count() == 1 and pg.inner_text("#pane-plan .pl-name").startswith("Free"))
    pg.goto(base + "#view=plans")
    pg.reload()
    pg.wait_for_timeout(300)
    check("old #view=plans link lands on the package pane", pg.is_visible("#pane-plan"))
    check("no password field, so Chrome does not fill a saved login into a search box",
          pg.locator("input[type=password]").count() == 0)
    pg.close()


def test_report_and_music(b, base):
    pg = page(b, base + "#view=tv")
    pg.click("#btn-me")
    pg.click("[data-pane=report]")
    pg.wait_for_timeout(200)
    opts = pg.locator("#rp-page option").count()
    check("report: page dropdown lists every page and starts at the page you came from", opts >= 8 and pg.input_value("#rp-page") == "tv",
          f"{opts} options, value {pg.input_value('#rp-page')}")
    check("report: contact takes any text up to 120 characters", pg.get_attribute("#rp-contact", "type") == "text"
          and pg.get_attribute("#rp-contact", "maxlength") == "120")
    pg.click(".dock-item[data-app=music]")
    pg.wait_for_timeout(300)
    # owner 2026-12-18: FM radio opens first by default; music apps tab has real logos, grey and disabled with a notice
    pg.wait_for_timeout(1200)
    check("music: opens on the FM radio tab first",
          pg.get_attribute("#music-src [data-src=radio]", "aria-selected") == "true"
          and pg.is_visible("#tracks") and not pg.is_visible("#music-apps"))
    n = pg.locator("#tracks .trk").count()
    check("music: about 20 suggestions in the list", 6 <= n <= 20, f"{n} rows")
    check("music: compact search with a red button sits on the right of the header",
          pg.is_visible(".m-head .head-search #music-search-input") and pg.is_visible("#music-search-btn"))
    pg.click("#music-src [data-src=apps]")
    pg.wait_for_timeout(300)
    check("music: music apps tab shows 6 tiles and hides radio list",
          pg.get_attribute("#music-src [data-src=apps]", "aria-selected") == "true"
          and pg.locator("#music-apps .m-app:visible").count() == 6 and not pg.is_visible("#tracks"))
    check("music: every app tile has its logo, is disabled and says no account is linked",
          pg.locator("#music-apps .m-app.off[aria-disabled=true] .mark img").count() == 6
          and pg.locator("#music-apps .acct-s").all_inner_texts().count("ยังไม่ได้เชื่อมบัญชี") == 6
          and pg.is_visible("#music-apps .m-note"))
    gray = pg.evaluate("getComputedStyle(document.querySelector('#music-apps .m-app .mark')).filter")
    check("music: app logos are grey", "grayscale" in gray, gray)
    pg.locator("#music-apps .m-app").first.click(force=True)
    pg.wait_for_timeout(300)
    check("music: tapping a disabled app says why and opens no new tab",
          "ยังใช้ไม่ได้" in pg.locator(".toast").first.inner_text() and len(pg.context.pages) == 1)
    # owner 2026-12-15: the dock mini player opens the page of what is playing
    pg.click(".dock-item[data-app=tv]")
    pg.wait_for_timeout(1200)
    pg.click(".dock-item[data-app=home]")
    pg.wait_for_timeout(300)
    pg.click("#mini-t")
    pg.wait_for_timeout(400)
    check("dock mini player: tapping it opens the TV page when TV was the last thing on",
          pg.evaluate("document.querySelector('.view.active').id") == "v-tv")
    # owner 2026-12-15: language moves to settings; the top bar gets a notifications bell
    check("top bar: no language switch, it lives in settings", pg.locator("#btn-lang").count() == 0 and pg.locator("#lang-seg button").count() == 2)
    check("top bar: bell shows the unread count", pg.is_visible("#notif-badge") and int(pg.inner_text("#notif-badge")) >= 2, pg.inner_text("#notif-badge"))
    pg.click("#btn-notif")
    pg.wait_for_timeout(300)
    check("notifications: the panel lists the notices", pg.is_visible("#notif-pop") and pg.locator("#notif-list .notif-row").count() >= 2)
    pg.locator("#notif-list .notif-row", has_text="รูปโปรไฟล์").click()
    pg.wait_for_timeout(400)
    check("notifications: tapping a notice opens its page and marks all read",
          pg.evaluate("document.querySelector('.view.active').id") == "v-settings" and not pg.is_visible("#notif-badge"))
    pg.click(".dock-item[data-app=youtube]")
    pg.wait_for_timeout(500)
    check("YouTube: says which account is in use, and the search has a red button",
          "ไม่ผูกบัญชี YouTube" in pg.inner_text("#yt-acct") and pg.is_visible("#yt-head-search-btn"))
    pg.close()


# A button is reachable when it sits on screen, or inside a box the user can scroll to it in (rows of chips, the view itself).
# Clipped by a fixed box, or past the screen edge with nothing to scroll, it is lost.
UNREACHABLE = """() => { const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight, lost = [];
  const scrolls = (e, axis) => { for (let p = e.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p)[axis === 'x' ? 'overflowX' : 'overflowY'];
      if (/(auto|scroll)/.test(o) && (axis === 'x' ? p.scrollWidth > p.clientWidth : p.scrollHeight > p.clientHeight)) return true; } return false; };
  for (const e of document.querySelectorAll('.view.active button, .view.active a, .view.active input, .topbar button, .dock button')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if ((cx < 0 || cx > W) && !scrolls(e, 'x')) lost.push(e.id || e.className);
    else if ((cy < 0 || cy > H) && !scrolls(e, 'y')) lost.push(e.id || e.className);
    else if (cx >= 0 && cx <= W && cy >= 0 && cy <= H) { const hit = document.elementFromPoint(cx, cy);
      if (hit && !e.contains(hit) && !hit.contains(e) && !scrolls(e, 'y') && !scrolls(e, 'x') && getComputedStyle(e).pointerEvents !== 'none') lost.push('covered ' + (e.id || e.className)); } }
  return [...new Set(lost.map(String))].slice(0, 5); }"""
SIZES = [(1920, 1080), (1280, 720), (1024, 600), (800, 480), (844, 390), (1080, 1920), (768, 1024), (390, 844)]


def test_responsive(b, base):
    for w, h in SIZES:
        for view in ["home", "player", "tv", "settings", "profiles", "plans"]:
            pg = b.new_page(viewport={"width": w, "height": h})
            pg.errors = []
            pg.on("pageerror", lambda e, pg=pg: pg.errors.append(str(e)))
            pg.add_init_script(FRESH % CONSENT)
            pg.goto(base + f"#view={view}")
            pg.wait_for_timeout(700)
            lost = pg.evaluate(UNREACHABLE)
            check(f"{w}x{h} {view}: every button can be reached", not lost, str(lost))
            if pg.errors:
                check(f"{w}x{h} {view}: no page errors", False, "; ".join(pg.errors))
            pg.close()


def test_polish(b, base):
    for theme in ("dark", "light"):
        pg = page(b, base + "#view=home")
        pg.evaluate(f"document.documentElement.setAttribute('data-theme', '{theme}')")
        color = pg.evaluate("getComputedStyle(document.querySelector('.view.active')).scrollbarColor")
        check(f"{theme}: scrollbar-color is set by the theme", color != "auto" and "rgb" in color, color)
        pg.close()
    pg = page(b, base + "#view=home")
    anim = pg.evaluate("getComputedStyle(document.querySelector('.view.active')).animationName")
    check(".view.active has an animation", anim not in ("", "none"), anim)
    pin = pg.locator(".pin").first
    box = pin.bounding_box()
    pg.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    pg.mouse.down()
    pg.wait_for_timeout(900)
    bg = pg.evaluate("getComputedStyle(document.querySelector('.editing .pin-x i')).backgroundColor")
    check("edit mode: the x button is red", bg.startswith("rgb(") and int(bg[4:].split(",")[0]) > 200 and int(bg.split(",")[1]) < 80, bg)
    pg.screenshot(path=os.environ.get("POLISH_SHOT", os.path.join(tempfile.gettempdir(), "blipplay-polish-edit-mode.png")))  # keep the repo clean
    pg.mouse.up()
    pg.close()


def silent_wav(seconds=120, rate=8000):
    """A silent 8-bit mono WAV, so the radio test needs no network."""
    data = b"\x80" * (seconds * rate)
    head = (b"RIFF" + (36 + len(data)).to_bytes(4, "little") + b"WAVEfmt " + (16).to_bytes(4, "little")
            + (1).to_bytes(2, "little") + (1).to_bytes(2, "little") + rate.to_bytes(4, "little") + rate.to_bytes(4, "little")
            + (1).to_bytes(2, "little") + (8).to_bytes(2, "little") + b"data" + len(data).to_bytes(4, "little"))
    return head + data


# owner 2026-12-15: what plays keeps playing on every page, queues are per app, volume only on the video player
def test_background_and_queue(b, base):
    pg = page(b, base)
    pg.route("**/ice1.somafm.com/**", lambda r: r.fulfill(status=200, content_type="audio/wav", body=silent_wav()))
    pg.click(".dock-item[data-app=music]")
    pg.click("#music-src [data-src=radio]")
    pg.click("#music-chips [data-mcat=radio]")
    pg.locator("#tracks .trk").first.click()
    pg.wait_for_timeout(1500)
    name = pg.inner_text("#tracks .trk.on .trk-t")
    check("background: the radio is playing", pg.evaluate("!document.getElementById('bg-audio').paused"))
    for label, go in (("home", lambda: pg.click(".dock-item[data-app=home]")), ("settings", lambda: pg.evaluate("StaxOS.openView('settings')")),
                      ("search", lambda: pg.evaluate("StaxOS.bus.emit('search:open', { query: 'x', scope: 'music' })"))):
        go()
        pg.wait_for_timeout(500)
        check(f"background: radio keeps playing on {label} and the mini player names it",
              pg.evaluate("!document.getElementById('bg-audio').paused") and pg.is_visible("#dock-mini") and pg.inner_text("#mini-t") == name,
              f"mini '{pg.inner_text('#mini-t')}' vs '{name}'")
    check("volume: hidden on settings, the mini player is there", not pg.is_visible("#dock-vol") and pg.is_visible("#dock-mini"))
    pg.click(".dock-item[data-app=home]")
    check("volume: hidden on home", not pg.is_visible("#dock-vol"))
    pg.click(".dock-item[data-app=music]")
    check("volume: hidden on music, the mini player is there", not pg.is_visible("#dock-vol") and pg.is_visible("#dock-mini"))
    pg.evaluate("""() => { StaxOS.queues.clear('youtube'); StaxOS.bus.emit('queue:add', { app: 'youtube', item: { id: 'yt1', title: 'Clip A', sub: 'Chan' } });
      StaxOS.bus.emit('queue:add', { app: 'music', item: { id: 'm1', title: 'Song B', url: 'https://example.com/b.mp3' } });
      StaxOS.bus.emit('queue:add', { app: 'nope', item: { id: 'x', title: 'Bad' } }); }""")
    pg.click("[data-queue-app=music]")
    music_rows = pg.locator("#qs-list .q-title").all_inner_texts()
    pg.click("#qs-close")
    pg.click(".dock-item[data-app=youtube]")
    pg.click("[data-queue-app=youtube]")
    yt_rows = pg.locator("#qs-list .q-title").all_inner_texts()
    pg.click("#qs-close")
    check("queue: music and YouTube keep separate lists, unknown apps are ignored", music_rows == ["Song B"] and yt_rows == ["Clip A"], f"{music_rows} {yt_rows}")
    check("queue: each app has its list icon button", all(pg.locator(f"[data-queue-app={a}]").count() == 1 for a in ("youtube", "music", "tv")))
    pg.evaluate("StaxOS.openView('player')")
    pg.wait_for_timeout(500)
    check("background: opening the player page without a new video keeps the radio playing",
          pg.evaluate("!document.getElementById('bg-audio').paused"))
    rail = pg.locator("#queue .q-title").all_inner_texts()
    check("queue: the player's My Queue shows the same YouTube queue", rail == ["Clip A"], str(rail))
    pg.evaluate("StaxOS.hud.qEdit.enter()")
    pg.click("#queue .q-del")
    pg.click(".dock-item[data-app=youtube]")
    pg.click("[data-queue-app=youtube]")
    check("queue: removing it in the player empties the YouTube queue list too", pg.locator("#qs-list .q-title").count() == 0)
    pg.click("#qs-close")
    pg.evaluate("StaxOS.openView('player')")
    check("volume: visible on the video player and the mini player gives way", pg.is_visible("#dock-vol") and not pg.is_visible("#dock-mini"))
    pg.close()


SEARCH_SECTIONS = "() => [...document.querySelectorAll('#v-search .rs-sec')].filter(e => e.offsetParent).map(e => e.dataset.k).sort().join()"


def test_scoped_search(b, base):
    # owner 2026-12-15: an app's own page searches only that app, home searches every app
    pg = page(b, base + "#view=music")
    pg.fill("#music-search-input", "เพลง")
    pg.press("#music-search-input", "Enter")
    pg.wait_for_timeout(500)
    check("search from music: only music and radio results", pg.evaluate(SEARCH_SECTIONS) == "music",
          pg.evaluate(SEARCH_SECTIONS))
    pg.click(".dock-item[data-app=youtube]")
    pg.wait_for_timeout(400)
    pg.fill("#yt-head-search", "ข่าว")
    pg.press("#yt-head-search", "Enter")
    pg.wait_for_timeout(500)
    check("search from YouTube: only YouTube results", pg.evaluate(SEARCH_SECTIONS) == "yt",
          pg.evaluate(SEARCH_SECTIONS))
    check("YouTube result has a + queue button", pg.locator("#rs-yt .q-add").count() >= 1
          and "คิว" in pg.inner_text("#rs-yt .q-add"))
    pg.evaluate("() => { window.__queued = []; StaxOS.bus.on('queue:add', (e) => window.__queued.push(e)); }")
    pg.locator("#rs-yt .q-add").first.click()
    pg.wait_for_timeout(200)
    got = pg.evaluate("window.__queued")
    check("+ queue emits queue:add with the YouTube clip", len(got) == 1 and got[0]["app"] == "youtube"
          and all(got[0]["item"].get(k) for k in ("id", "title", "url")), str(got))
    check("+ queue shows a toast", pg.locator("#toasts .toast").count() >= 1)
    pg.click(".dock-item[data-app=home]")
    pg.wait_for_timeout(400)
    pg.fill("#home-search-input", "ข่าว")
    pg.press("#home-search-input", "Enter")
    pg.wait_for_timeout(500)
    check("search from home: every app shows results", pg.evaluate(SEARCH_SECTIONS) == "music,tv,yt",
          pg.evaluate(SEARCH_SECTIONS))
    # owner 2026-12-15: each app has its own queue, so a TV result goes to the TV queue only
    pg.evaluate("() => { window.__queued = []; }")
    pg.locator("#rs-tv .q-add.sm").first.click()
    pg.wait_for_timeout(200)
    got = pg.evaluate("window.__queued")
    check("TV result + queue goes to the TV queue", len(got) == 1 and got[0]["app"] == "tv", str(got))
    pg.evaluate("StaxOS.openView('tv')")
    pg.wait_for_timeout(300)
    pg.click("[data-queue-app=tv]")
    pg.wait_for_timeout(300)
    check("the TV queue lists that channel", pg.locator("#qs-list .q-item").count() == 1)
    pg.close()


GIS_MOCK = ("window.google={accounts:{oauth2:{initTokenClient:(o)=>({requestAccessToken:()=>setTimeout(()=>"
            "o.callback({access_token:'tok123',expires_in:3600}),50)}),revoke:(t,cb)=>{window.__revoked=t;cb&&cb()}}}};")
LIKED_MOCK = {"items": [{"id": f"likedvid{i:03d}", "snippet": {"title": f"Liked clip {i}", "channelTitle": "My Channel", "channelId": "UC1",
              "publishedAt": "2026-12-01T00:00:00Z", "thumbnails": {"medium": {"url": ""}}},
              "contentDetails": {"duration": "PT4M2S"}, "status": {"embeddable": True, "privacyStatus": "public"}} for i in range(5)]}
CHANNEL_MOCK = {"items": [{"snippet": {"title": "Somchai Drives", "thumbnails": {"default": {"url": ""}}}}]}


def finger_drag(pg, x0, y0, x1, y1, steps=12):
    """A real touch drag through Chrome's input pipeline (CDP), so native finger scrolling is exercised."""
    cdp = pg.context.new_cdp_session(pg)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x0, "y": y0}]})
    for i in range(1, steps + 1):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [
            {"x": x0 + (x1 - x0) * i / steps, "y": y0 + (y1 - y0) * i / steps}]})
        pg.wait_for_timeout(16)
    pg.wait_for_timeout(120)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    pg.wait_for_timeout(800)


FILL_QUEUE = """() => { StaxOS.queues.clear('youtube'); for (let i = 0; i < 20; i++)
  StaxOS.bus.emit('queue:add', { app: 'youtube', item: { id: 'yt' + i, title: 'Clip ' + i, sub: 'Chan' } }); }"""
SCROLL_TOP = "(sel) => document.querySelector(sel).scrollTop"
CENTER = "(sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }"


# owner 2026-12-18: "touchscreen ลากไม่ไป" — a finger drag scrolls every list, natively or by the drag-scroll fallback
def test_touch_scroll(b, base):
    cases = (("player", "#queue-rail .rail-list"), ("youtube", "#yt-grid"), ("music", "#tracks"), ("tv", "#channels"))
    for no_native in (False, True):
        how = "fallback (browser never pans)" if no_native else "native"
        for view, sel in cases:
            pg = b.new_page(viewport=VIEW, has_touch=True)
            pg.add_init_script(FRESH % CONSENT)
            pg.goto(base)
            pg.wait_for_timeout(1200)
            pg.evaluate(FILL_QUEUE)
            if view == "music":
                pg.evaluate("StaxOS.openView('music')")
                pg.click("#music-src [data-src=radio]")
            else:
                pg.evaluate(f"StaxOS.openView('{view}')")
            pg.wait_for_timeout(600)
            try:  # the radio list fills after its station data loads
                pg.wait_for_function("(sel) => { const e = document.querySelector(sel); return e.scrollHeight - e.clientHeight >= 60; }",
                                     arg=sel, timeout=4000)
            except Exception:
                pass
            if no_native:  # like a car browser that sends touch but never scrolls by itself
                pg.add_style_tag(content="* { touch-action: none !important; }")
            room = pg.evaluate("(sel) => { const e = document.querySelector(sel); return e.scrollHeight - e.clientHeight; }", sel)
            if room < 60:
                check(f"touch {how}: {view} list has enough items to scroll", False, f"only {room}px of overflow")
                pg.close()
                continue
            x, y = pg.evaluate(CENTER, sel)
            finger_drag(pg, x, y + 120, x, y - 80)
            moved = pg.evaluate(SCROLL_TOP, sel)
            check(f"touch {how}: a finger drag scrolls the {view} list", moved > 60, f"scrollTop {moved}")
            pg.close()
    # a short tap after a drag still plays the tapped clip (the drag swallows only its own click)
    pg = b.new_page(viewport=VIEW, has_touch=True)
    pg.add_init_script(FRESH % CONSENT)
    pg.goto(base + "#view=player")
    pg.wait_for_timeout(1200)
    pg.evaluate(FILL_QUEUE)
    pg.wait_for_timeout(300)
    x, y = pg.evaluate(CENTER, "#queue-rail .rail-list")
    finger_drag(pg, x, y + 120, x, y - 80)
    first = pg.locator("#queue .q-item").nth(6)
    vid = first.get_attribute("data-vid")
    first.tap()
    pg.wait_for_timeout(500)
    check("touch: tapping a clip after a drag still plays it", vid not in pg.evaluate("StaxOS.state.queue.map(v => v.id)"),
          str(pg.evaluate("StaxOS.state.queue.map(v => v.id)")[:8]))
    pg.close()


# owner 2026-12-18: the YouTube player has a widescreen button that hides the queue and is remembered
def test_widescreen(b, base):
    pg = page(b, base + "#view=player")
    stage_w = lambda: pg.evaluate("document.getElementById('player-stage').getBoundingClientRect().width")
    narrow = stage_w()
    btn = pg.locator("#btn-player-wide")
    check("widescreen: the button sits next to Fullscreen", btn.is_visible() and btn.inner_text().strip() == "จอกว้าง", btn.inner_text())
    btn.click()
    pg.wait_for_timeout(400)
    wide = stage_w()
    check("widescreen: the queue rail hides and the video gets wider",
          not pg.is_visible("#queue-rail") and wide > narrow + 300, f"{narrow} -> {wide}")
    check("widescreen: the button reads Show queue and is pressed",
          btn.inner_text().strip() == "แสดงคิว" and btn.get_attribute("aria-pressed") == "true", btn.inner_text())
    check("widescreen: no horizontal page overflow",
          pg.evaluate("document.querySelector('#v-player').scrollWidth <= document.querySelector('#v-player').clientWidth + 1"))
    pg.reload()
    pg.wait_for_timeout(1200)
    check("widescreen: remembered after a reload", not pg.is_visible("#queue-rail")
          and pg.locator("#btn-player-wide").get_attribute("aria-pressed") == "true")
    pg.locator("#btn-player-wide").click()
    pg.wait_for_timeout(300)
    check("widescreen: pressing again brings the queue back", pg.is_visible("#queue-rail") and abs(stage_w() - narrow) < 2)
    check("widescreen: no page errors", not pg.errors, "; ".join(pg.errors))
    pg.close()


# owner 2026-12-18: the YouTube account chip was too long and squeezed the search box; when space is short it shows just the name
HEAD_FIT = """() => { const w = (s) => document.querySelector(s).offsetWidth; // page px, not screen px (the UI is zoomed)
  const head = document.querySelector('#v-youtube .app-head'), span = document.querySelector('#yt-acct span');
  return { search: Math.round(w('#v-youtube .head-search')), overflow: head.scrollWidth - head.clientWidth,
           text: span.textContent.trim(), clipped: span.scrollWidth > span.clientWidth + 1 }; }"""


def test_account_chip(b, base):
    long_name = "ช่องรีวิวรถยนต์ไฟฟ้าและการเดินทางทั่วไทย Somchai Drives Official"
    for linked in (False, True):
        for w, h in [(1360, 826)] + SIZES:
            pg = b.new_page(viewport={"width": w, "height": h})
            seed = f"localStorage.setItem('blipplay.ytAccount', JSON.stringify({{title: '{long_name}', thumb: ''}}));" if linked else ""
            pg.add_init_script(FRESH % (CONSENT + ";" + seed))
            pg.goto(base + "#view=youtube")
            pg.wait_for_timeout(900)
            r = pg.evaluate(HEAD_FIT)
            state = "linked" if linked else "not linked"
            narrow = pg.evaluate("document.documentElement.dataset.fitW") == "narrow"
            check(f"{w}x{h} {state}: the search box keeps at least 300px and the header does not spill",
                  (narrow or r["search"] >= 300) and r["overflow"] <= 1, str(r))
            short = long_name if linked else "ไม่ผูกบัญชี"
            full = f"บัญชี {long_name}" if linked else "ไม่ผูกบัญชี YouTube · ดูแบบสาธารณะ"
            check(f"{w}x{h} {state}: the chip shows its full text, or only the name when short of room",
                  r["text"] == full and not r["clipped"] or r["text"] == short, str(r))
            pg.close()


def test_youtube_link(b, _base):
    """Link flow with Google's sign-in window and API mocked (owner 2026-12-16)."""
    proc, base, data = start_server({"GOOGLE_CLIENT_ID": "e2e-client.apps.googleusercontent.com"})
    try:
        pg = b.new_page(viewport=VIEW)
        pg.add_init_script(FRESH % CONSENT)
        auth = []
        pg.route("https://accounts.google.com/gsi/client", lambda r: r.fulfill(body=GIS_MOCK, content_type="text/javascript"))

        def api(route):
            auth.append(route.request.headers.get("authorization", ""))
            body = CHANNEL_MOCK if "mine=true" in route.request.url else LIKED_MOCK
            route.fulfill(body=json.dumps(body), content_type="application/json")
        pg.route("https://www.googleapis.com/youtube/v3/**", api)
        pg.goto(base + "#view=accounts")
        pg.wait_for_timeout(1200)
        pg.click("#btn-yt-link")
        pg.wait_for_timeout(1200)
        check("linking sends the Google token and shows the channel name",
              "Bearer tok123" in auth and pg.inner_text("#btn-yt-link") == "ยกเลิกการเชื่อม" and "Somchai Drives" in pg.inner_text("#yt-link-hint"))
        check("profile summary names the linked channel", "Somchai Drives" in pg.evaluate("document.getElementById('acct-sum').textContent"))
        pg.goto(base + "?reload=1#view=youtube")
        pg.wait_for_timeout(1200)
        pg.click('#yt-tabs [data-yttab="liked"]')
        pg.wait_for_timeout(1200)
        check("liked tab lists the account's liked clips after a page reload", pg.locator("#yt-grid").inner_text().count("Liked clip") == 5)
        pg.goto(base + "?reload=2#view=accounts")
        pg.wait_for_timeout(1200)
        pg.click("#btn-yt-link")
        pg.wait_for_timeout(300)
        check("unlink revokes the token and forgets the account",
              pg.evaluate("window.__revoked") == "tok123" and pg.evaluate("localStorage.getItem('blipplay.ytAccount')") is None)
        pg.close()
    finally:
        proc.kill()
        shutil.rmtree(data, ignore_errors=True)


def main():
    proc, base, data = start_server()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel="chrome")
            for t in (test_consent_gate, test_logos_and_covers, test_no_scroll, test_player_controls,
                      test_clear_data, test_english, test_about_and_legal, test_mockup_parity, test_tap_hides_controls, test_top_bar, test_report_and_music,
                      test_background_and_queue, test_scoped_search, test_responsive, test_polish, test_youtube_link,
                      test_touch_scroll, test_widescreen, test_account_chip):
                t(b, base)
            b.close()
    finally:
        proc.kill()
        shutil.rmtree(data, ignore_errors=True)
    print(f"\n{len(failures)} failed" if failures else "\ne2e car UI tests passed")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
