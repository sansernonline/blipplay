"""Playwright QA Suite for BlipPlay Car UI & JSMpeg Stream Player (including Seek-to-End / Error 1005 regression).

Run from blipplay/:
  npm run test:qa
  # or directly:
  python tests/e2e/qa_player_stream.py
  # optional live YouTube + ffmpeg check (requires internet + ffmpeg):
  python tests/e2e/qa_player_stream.py --live
"""
import argparse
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
VIEW = {"width": 1360, "height": 826}
CONSENT = (
    "localStorage.setItem('blipplay_consent_v1', JSON.stringify("
    "{version:'1.0',acceptedAt:new Date().toISOString(),reco:false}));"
)

results = []


def check(name, ok, detail=""):
    tag = "PASS" if ok else "FAIL"
    print(f"{tag}  {name}" + (f"  [{detail}]" if detail and not ok else ""))
    results.append((name, bool(ok), detail))


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def start_server():
    port = free_port()
    data_dir = tempfile.mkdtemp(prefix="blipplay-qa-")
    env = {
        **os.environ,
        "PORT": str(port),
        "DATA_DIR": data_dir,
        "LOG_SILENT": "1",
        "YOUTUBE_API_KEY": "",
        "BRAVE_SEARCH_API_KEY": "",
        "GOOGLE_CLIENT_ID": "",
    }
    proc = subprocess.Popen(
        ["node", "server.js"],
        cwd=CODE,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    base = f"http://127.0.0.1:{port}"
    for _ in range(50):
        try:
            with urllib.request.urlopen(f"{base}/api/health", timeout=1) as r:
                if r.status == 200:
                    return proc, base, data_dir
        except OSError:
            time.sleep(0.2)
    proc.kill()
    shutil.rmtree(data_dir, ignore_errors=True)
    raise RuntimeError("BlipPlay server failed to start for QA")


def launch_browser(p):
    for kwargs in ({"channel": "chrome", "headless": True}, {"headless": True}):
        try:
            return p.chromium.launch(**kwargs)
        except Exception:
            continue
    raise RuntimeError("Could not launch Chromium/Chrome via Playwright")


# Mock JSMpeg global + fake WebSocket so we can deterministically test:
# 1) Normal frame decode
# 2) Seek to 50%, 95%, 99%, 100% (verifying clamped start= param)
# 3) Clean EOF (code 1000) -> triggers onEnded & auto-play next
# 4) Close with code 1005 (No Status Received) -> NEVER shows "code 1005" error
# 5) Genuine server error (code 1011) -> DOES show error overlay
MOCK_JSMPEG_JS = """
window.__qaWsLog = [];
window.__qaSockets = [];
window.JSMpeg = {
  Player: class MockJsmpegPlayer {
    constructor(url, opts) {
      this.url = url;
      this.opts = opts || {};
      this.destroyed = false;
      const listeners = { close: [] };
      const sock = {
        url,
        readyState: 1,
        addEventListener: (ev, fn) => { if (listeners[ev]) listeners[ev].push(fn); },
        close: (code = 1000, reason = '') => {
          if (sock.readyState === 3) return;
          sock.readyState = 3;
          listeners.close.forEach(fn => fn({ code, reason }));
        },
        _emitClose: (code, reason = '') => {
          sock.readyState = 3;
          listeners.close.forEach(fn => fn({ code, reason }));
        }
      };
      this.source = { socket: sock };
      const parsed = new URL(url);
      const entry = {
        url,
        id: parsed.searchParams.get('id'),
        start: Number(parsed.searchParams.get('start') || 0),
        q: Number(parsed.searchParams.get('q') || 480),
        rate: Number(parsed.searchParams.get('rate') || 1),
        sock
      };
      window.__qaWsLog.push(entry);
      window.__qaSockets.push(entry);

      // Paint 2 synthetic frames on the canvas unless test requested immediate close
      const mode = window.__qaNextWsMode || 'normal';
      window.__qaNextWsMode = 'normal';
      if (mode === 'close-1005-immediate') {
        setTimeout(() => { if (!this.destroyed) sock._emitClose(1005, ''); }, 40);
      } else if (mode === 'close-1000-immediate') {
        setTimeout(() => { if (!this.destroyed) sock._emitClose(1000, 'Stream ended'); }, 40);
      } else if (mode === 'close-1011-error') {
        setTimeout(() => { if (!this.destroyed) sock._emitClose(1011, 'Transcoder error'); }, 40);
      } else {
        setTimeout(() => {
          if (this.destroyed) return;
          if (this.opts.canvas) {
            this.opts.canvas.width = 640;
            this.opts.canvas.height = 360;
            const ctx = this.opts.canvas.getContext('2d');
            if (ctx) { ctx.fillStyle = '#223344'; ctx.fillRect(0, 0, 640, 360); }
          }
          this.opts.onVideoDecode?.();
          setTimeout(() => {
            if (!this.destroyed) this.opts.onVideoDecode?.();
          }, 30);
        }, 40);
      }
    }
    destroy() {
      this.destroyed = true;
    }
  }
};
"""


def qa_core_navigation_and_layout(browser, base):
    pg = browser.new_page(viewport=VIEW)
    page_errors = []
    pg.on("pageerror", lambda e: page_errors.append(str(e)))
    pg.add_init_script(CONSENT)

    # Block external third-party hosts in offline QA mode so navigation stays fast & deterministic
    pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base) or r.request.url.startswith("data:") else r.abort())

    pg.goto(f"{base}/#view=home", wait_until="domcontentloaded")
    pg.wait_for_timeout(500)

    for view in ("home", "search", "youtube", "player", "music", "tv", "settings"):
        pg.evaluate(f"StaxOS.openView('{view}')")
        pg.wait_for_timeout(300)
        active = pg.evaluate("document.querySelector('.view.active')?.id")
        doc_overflow = pg.evaluate("document.documentElement.scrollHeight > document.documentElement.clientHeight + 1")
        check(f"UI smoke [{view}]: active & zero page vertical scroll", active == f"v-{view}" and not doc_overflow, f"active={active} overflow={doc_overflow}")

    # Verify YouTube browse cards have "+ Queue" button and Search button stays at exact same position when entering Search
    pg.evaluate("StaxOS.openView('youtube')")
    pg.wait_for_timeout(250)
    yt_q_count = pg.locator("#yt-grid .q-add").count()
    check("YouTube browse: video cards have '+ Queue' button", yt_q_count >= 1, f"count={yt_q_count}")
    yt_btn_box = pg.locator("#yt-head-search-btn").bounding_box()
    pg.fill("#yt-head-search", "EV")
    pg.click("#yt-head-search-btn")
    pg.wait_for_timeout(300)
    sr_btn_box = pg.locator("#search-submit-btn").bounding_box()
    same_pos = (
        yt_btn_box and sr_btn_box
        and abs(yt_btn_box["x"] - sr_btn_box["x"]) <= 2
        and abs(yt_btn_box["y"] - sr_btn_box["y"]) <= 2
    )
    check(
        "Search transition: search button stays in exact same position from YouTube -> Search",
        bool(same_pos),
        f"yt={yt_btn_box} search={sr_btn_box}",
    )

    check("UI smoke: zero uncaught page errors", len(page_errors) == 0, "; ".join(page_errors))
    pg.close()


def qa_jsmpeg_seek_and_1005(browser, base):
    pg = browser.new_page(viewport=VIEW)
    page_errors = []
    pg.on("pageerror", lambda e: page_errors.append(str(e)))

    # Pre-enable JSMpeg driving mode + consent + starter queue
    pg.add_init_script(
        CONSENT
        + "localStorage.setItem('drivecast_v1_settings', JSON.stringify({renderMode:'jsmpeg',jsmpegQuality:720,theme:'dark'}));"
    )
    pg.add_init_script(MOCK_JSMPEG_JS)

    # Intercept /api/stream/prepare to return real 5r1BkYT3-lM duration (1777s vs stale 880s)
    pg.route(
        "**/api/stream/prepare*",
        lambda r: r.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps({
                "ok": True,
                "id": "5r1BkYT3-lM",
                "quality": 720,
                "codec": "h264",
                "durationSec": 1777,
                "isLive": False,
                "cachedVideo": True,
                "cachedAudio": True,
            }),
        ),
    )
    pg.route("**/api/stream/audio*", lambda r: r.fulfill(status=200, content_type="audio/mpeg", body=b""))
    pg.route("**/api/stream/prewarm*", lambda r: r.fulfill(status=202, content_type="application/json", body='{"ok":true}'))
    pg.route("https://cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="text/javascript", body=""))

    pg.goto(f"{base}/#view=player", wait_until="domcontentloaded")
    pg.wait_for_timeout(400)

    # Play 5r1BkYT3-lM (which has stale durationSec=880 in starter list) with a known next clip in queue
    pg.evaluate("""() => {
      const target = {
        id: '5r1BkYT3-lM',
        title: 'พาชิมร้านลับริมทางหลวงสายเอเชีย',
        channelTitle: 'BoomTharis',
        duration: '14:40',
        durationSec: 880
      };
      const nextClip = {
        id: 'ssK-5IJ6mrk',
        title: 'รีวิวขับ Tesla Model Y',
        channelTitle: 'Spin9',
        duration: '17:28',
        durationSec: 1048
      };
      StaxOS.setQueue([nextClip]);
      StaxOS.bus.emit('player:playVideo', target);
    }""")
    pg.wait_for_timeout(450)

    # 1. Verify stale durationSec (880 -> 14:40) was updated to real server durationSec (1777 -> 29:37)
    time_text = pg.inner_text("#pv-time").strip()
    check("JSMpeg meta updates stale duration (14:40 -> 29:37)", "29:37" in time_text, time_text)
    check("JSMpeg initial play hides error overlay & loading spinner",
          not pg.is_visible("#player-state") and not pg.is_visible(".bp-loader"))

    # Helper to drag the seek slider #pv-track to a fraction (0.0 .. 1.0)
    def seek_to_ratio(ratio):
        pg.evaluate("document.getElementById('player-stage')?.classList.remove('hud-off')")
        box = pg.locator("#pv-track").bounding_box()
        x = box["x"] + box["width"] * ratio
        y = box["y"] + box["height"] / 2
        pg.mouse.move(x, y)
        pg.mouse.down()
        pg.mouse.up()
        pg.wait_for_timeout(600)

    # 2. Seek to 50%, 95%, 99%, and 100% (far right end!)
    for label, ratio, expected_max in (
        ("50%", 0.50, 1774),
        ("95%", 0.95, 1774),
        ("99%", 0.99, 1774),
        ("100% (far end)", 1.00, 1774),
    ):
        seek_to_ratio(ratio)
        last = pg.evaluate("window.__qaWsLog[window.__qaWsLog.length - 1]")
        err_visible = pg.is_visible("#player-state")
        check(
            f"JSMpeg seek {label}: clamped <= {expected_max}s & no error",
            last["start"] <= expected_max and not err_visible,
            f"start={last['start']} errVisible={err_visible}",
        )

    # 3. Regression test: WS close code 1005 near end must NEVER show "code 1005" error or hang loader
    pg.evaluate("""() => {
      const sw = document.getElementById('sw-autoplay');
      if (sw) sw.setAttribute('aria-checked', 'false');
      window.__qaNextWsMode = 'close-1005-immediate';
    }""")
    seek_to_ratio(0.995)
    err_visible = pg.is_visible("#player-state")
    loader_visible = pg.is_visible(".bp-loader")
    check(
        "Regression (error 1005): WS close 1005 near end shows NO error overlay & clears spinner",
        not err_visible and not loader_visible,
        f"errVisible={err_visible} loaderVisible={loader_visible}",
    )

    # 4a. Verify Repeat 1 (#pv-repeat) & Auto-play (#sw-autoplay) live in HUD and work in Widescreen
    pg.click("#btn-player-wide")
    pg.wait_for_timeout(150)
    pg.evaluate("document.getElementById('player-stage')?.classList.remove('hud-off')")
    check(
        "Player HUD: Repeat & Auto-play buttons stay accessible in Widescreen mode",
        pg.is_visible("#player-hud #pv-repeat") and pg.is_visible("#player-hud #sw-autoplay"),
    )
    pg.click("#btn-player-wide")
    pg.wait_for_timeout(150)

    # 4b. Verify Repeat 1 replays the SAME video from start=0 on EOF (code 1000) instead of advancing queue
    pg.evaluate("""() => {
      StaxOS.setQueue([{
        id: 'nextAutoClip1',
        title: 'Next Auto Clip',
        channelTitle: 'Spin9',
        duration: '10:00',
        durationSec: 600
      }]);
      document.getElementById('player-stage')?.classList.remove('hud-off');
    }""")
    pg.click("#pv-repeat")
    pg.wait_for_timeout(150)
    pg.evaluate("window.__qaNextWsMode = 'close-1000-immediate'")
    seek_to_ratio(0.98)
    pg.wait_for_timeout(450)
    last_after_repeat = pg.evaluate("window.__qaWsLog[window.__qaWsLog.length - 1]")
    title_after_repeat = pg.inner_text("#pv-title").strip()
    check(
        "JSMpeg Repeat 1: EOF (code 1000) replays same clip from 0:00 instead of skipping",
        title_after_repeat != "Next Auto Clip" and last_after_repeat["start"] == 0,
        f"title='{title_after_repeat}' lastWs={last_after_repeat}",
    )
    # Turn Repeat 1 off before testing Auto-play next
    pg.evaluate("document.getElementById('player-stage')?.classList.remove('hud-off')")
    pg.click("#pv-repeat")
    pg.wait_for_timeout(150)

    # 4c. Verify WS close code 1000 ('Stream ended') auto-advances to next clip in queue when Repeat is off
    pg.evaluate("""() => {
      StaxOS.setQueue([{
        id: 'nextAutoClip1',
        title: 'Next Auto Clip',
        channelTitle: 'Spin9',
        duration: '10:00',
        durationSec: 600
      }]);
      const sw = document.getElementById('sw-autoplay');
      if (sw) sw.setAttribute('aria-checked', 'true');
      window.__qaNextWsMode = 'close-1000-immediate';
    }""")
    seek_to_ratio(0.98)
    pg.wait_for_timeout(450)
    now_title = pg.inner_text("#pv-title").strip()
    check(
        "JSMpeg EOF (code 1000): auto-plays next clip in queue cleanly",
        now_title == "Next Auto Clip" and not pg.is_visible("#player-state"),
        f"title='{now_title}'",
    )

    # 5. Verify genuine server error (code 1011) STILL surfaces error overlay (not swallowed!)
    pg.evaluate("window.__qaNextWsMode = 'close-1011-error'")
    seek_to_ratio(0.25)
    pg.wait_for_timeout(450)
    err_text = pg.inner_text("#player-state") if pg.is_visible("#player-state") else ""
    check(
        "JSMpeg real server error (code 1011): still surfaces clear error state",
        pg.is_visible("#player-state") and "Transcoder error" in err_text,
        err_text,
    )

    # 6. Verify speed & quality controls + pause/resume + widescreen
    pg.evaluate("window.__qaNextWsMode = 'normal'")
    pg.click("#player-state [data-state-retry]")
    pg.wait_for_timeout(350)
    pg.click("#pv-speed")
    pg.click('#speed-menu button[data-rate="1.5"]')
    pg.wait_for_timeout(300)
    last_rate = pg.evaluate("window.__qaWsLog[window.__qaWsLog.length - 1].rate")
    check("JSMpeg speed switch to 1.5x updates stream rate", last_rate == 1.5, f"rate={last_rate}")

    pg.click("#pv-quality")
    pg.click('#quality-menu button[data-q="1080"]')
    pg.wait_for_timeout(300)
    last_q = pg.evaluate("window.__qaWsLog[window.__qaWsLog.length - 1].q")
    check("JSMpeg quality switch to 1080p updates stream quality", last_q == 1080, f"q={last_q}")

    pg.click("#pv-quality")
    pg.click('#quality-menu button[data-q="360"]')
    pg.wait_for_timeout(300)
    last_q = pg.evaluate("window.__qaWsLog[window.__qaWsLog.length - 1].q")
    check("JSMpeg quality switch to 360p updates stream quality", last_q == 360, f"q={last_q}")

    # 7. Home Now Hero / Resume continues active playback seamlessly without reloading WebSocket
    ws_before_resume = pg.evaluate("window.__qaWsLog.length")
    pg.evaluate("StaxOS.openView('home')")
    pg.wait_for_timeout(200)
    pg.click("#hero-resume-btn")
    pg.wait_for_timeout(300)
    ws_after_resume = pg.evaluate("window.__qaWsLog.length")
    active_after_resume = pg.evaluate("document.querySelector('.view.active')?.id")
    check(
        "Home Resume button re-opens player seamlessly without restarting stream",
        active_after_resume == "v-player" and ws_after_resume == ws_before_resume,
        f"active={active_after_resume} wsBefore={ws_before_resume} wsAfter={ws_after_resume}",
    )

    check("JSMpeg QA: zero uncaught page errors", len(page_errors) == 0, "; ".join(page_errors))
    pg.close()


def qa_live_youtube_stream(browser, base):
    """Optional --live QA: runs real youtubei.js + ffmpeg + JSMpeg against YouTube 5r1BkYT3-lM."""
    pg = browser.new_page(viewport=VIEW)
    page_errors = []
    pg.on("pageerror", lambda e: page_errors.append(str(e)))
    pg.add_init_script(
        CONSENT
        + "localStorage.setItem('drivecast_v1_settings', JSON.stringify({renderMode:'jsmpeg',jsmpegQuality:480,theme:'dark'}));"
    )
    pg.goto(f"{base}/#view=player", wait_until="domcontentloaded")
    pg.wait_for_timeout(500)
    pg.evaluate("""() => {
      StaxOS.bus.emit('player:playVideo', {
        id: '5r1BkYT3-lM',
        title: 'Live QA Clip',
        channelTitle: 'BoomTharis',
        duration: '14:40',
        durationSec: 880
      });
    }""")
    # Wait up to 20s for real canvas frames
    ready = False
    for _ in range(40):
        if pg.evaluate("document.getElementById('player-canvas')?.width > 0") and not pg.is_visible(".bp-loader"):
            ready = True
            break
        pg.wait_for_timeout(500)
    check("LIVE YouTube JSMpeg: initial stream decoded frames on canvas", ready)

    if ready:
        # Verify /api/stream/prepare?q=1080 succeeds (HTTP 200) and reports honest actual source resolution
        with urllib.request.urlopen(f"{base}/api/stream/prepare?type=yt&id=5r1BkYT3-lM&q=1080", timeout=20) as r:
            prep_1080 = json.loads(r.read().decode("utf-8"))
        check(
            "LIVE YouTube JSMpeg: /api/stream/prepare?q=1080 succeeds & reports real source resolution",
            prep_1080.get("ok") and prep_1080.get("quality") == 1080 and prep_1080.get("actualQuality", 0) > 0 and prep_1080.get("sourceWidth", 0) > 0,
            f"resp={prep_1080}",
        )

        # Pause check: verify latest non-black video frame stays frozen on screen (.stage-freeze)
        pg.evaluate("document.getElementById('player-stage')?.classList.remove('hud-off')")
        pg.click("#hud-play")
        pg.wait_for_timeout(400)
        freeze_info = pg.evaluate("""async () => {
          const img = document.querySelector('#player-stage .stage-freeze');
          if (!img || img.classList.contains('hidden') || !img.src?.startsWith('data:image/')) {
            return { ok: false, reason: 'missing or hidden' };
          }
          await img.decode().catch(() => {});
          const c = document.createElement('canvas');
          c.width = 32; c.height = 18;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, 32, 18);
          const data = ctx.getImageData(0, 0, 32, 18).data;
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
          const avg = sum / (32 * 18 * 3);
          return { ok: avg > 8, avg: Math.round(avg), len: img.src.length };
        }""")
        check("LIVE YouTube JSMpeg: pause freezes latest non-black frame on screen", bool(freeze_info.get("ok")), str(freeze_info))
        # Resume playback
        pg.click("#hud-play")
        pg.wait_for_timeout(1500)

        # Multi-seek check (1st -> 2nd -> 3rd -> 99% near end) ensuring NO error 1005/1006 appears
        for label, ratio in (("1st seek (30%)", 0.30), ("2nd seek (65%)", 0.65), ("3rd seek (99%)", 0.99)):
            pg.evaluate("document.getElementById('player-stage')?.classList.remove('hud-off')")
            box = pg.locator("#pv-track").bounding_box()
            pg.mouse.click(box["x"] + box["width"] * ratio, box["y"] + box["height"] / 2)
            # Wait for loader to finish (up to 8s)
            for _ in range(16):
                if not pg.is_visible(".bp-loader"):
                    break
                pg.wait_for_timeout(500)
            pg.wait_for_timeout(1200)
            err_visible = pg.is_visible("#player-state")
            err_text = pg.inner_text("#player-state") if err_visible else ""
            check(f"LIVE YouTube JSMpeg: {label} produces NO error 1005", not err_visible, err_text)

    check("LIVE YouTube JSMpeg: zero uncaught page errors", len(page_errors) == 0, "; ".join(page_errors))
    pg.close()


def main():
    parser = argparse.ArgumentParser(description="BlipPlay Playwright QA Suite")
    parser.add_argument("--live", action="store_true", help="Also run live YouTube + ffmpeg JSMpeg stream QA")
    args = parser.parse_args()

    proc, base, data_dir = start_server()
    try:
        with sync_playwright() as p:
            browser = launch_browser(p)
            try:
                qa_core_navigation_and_layout(browser, base)
                qa_jsmpeg_seek_and_1005(browser, base)
                if args.live:
                    qa_live_youtube_stream(browser, base)
            finally:
                browser.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        shutil.rmtree(data_dir, ignore_errors=True)

    failed = [r for r in results if not r[1]]
    print(f"\nQA Summary: {len(results) - len(failed)}/{len(results)} passed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
