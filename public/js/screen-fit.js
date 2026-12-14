// Fits the car UI to any screen. Loaded as a plain blocking script in <head>, so the first paint is already the right size.
// The mockup is drawn at 1360x826. Landscape screens zoom the whole UI so the smaller side matches that size and the
// other side gets the extra room; portrait screens zoom from a 1080px-wide reference. When the zoomed space is still
// smaller than the mockup, <html> gets data attributes that switch the CSS to a compact layout:
//   data-fit-w = wide (>=1280) | mid (900-1279) | narrow (<900)   logical width after zoom
//   data-fit-h = tall | short (<800)                               logical height after zoom
//   data-fit-o = landscape | portrait
//   data-fit-stack = yes when portrait or narrow: side-by-side panels stack top to bottom
//   data-fit-scroll = yes when stacked or short: the page area may scroll, since the mockup no longer fits
// --app-w / --app-h hold the logical size in px, for heights that must fill the screen under zoom.
(function () {
  var DESIGN_W = 1360;
  var DESIGN_H = 826;
  var PORTRAIT_W = 1080;
  var MIN_ZOOM = 0.85;   // below this, text and 44px targets get too small; use the compact layout instead
  var MAX_ZOOM = 2.5;
  var root = document.documentElement;

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function apply() {
    var w = window.innerWidth;
    var h = window.innerHeight;
    if (!w || !h) return;
    var portrait = h > w;
    var zoom = portrait
      ? clamp(w / PORTRAIT_W, 1, MAX_ZOOM)
      : clamp(Math.min(w / DESIGN_W, h / DESIGN_H), MIN_ZOOM, MAX_ZOOM);
    zoom = Math.round(zoom * 1000) / 1000;
    var lw = w / zoom;
    var lh = h / zoom;
    root.style.zoom = zoom === 1 ? '' : String(zoom);
    root.style.setProperty('--app-w', lw.toFixed(2) + 'px');
    root.style.setProperty('--app-h', lh.toFixed(2) + 'px');
    root.dataset.fitW = lw >= 1280 ? 'wide' : lw >= 900 ? 'mid' : 'narrow';
    root.dataset.fitH = lh < 800 ? 'short' : 'tall';
    root.dataset.fitO = portrait ? 'portrait' : 'landscape';
    var stack = portrait || lw < 900;
    root.dataset.fitStack = stack ? 'yes' : 'no';
    root.dataset.fitScroll = stack || lh < 800 ? 'yes' : 'no';
  }

  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', apply);
})();
