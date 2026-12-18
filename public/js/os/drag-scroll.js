// Drag to scroll with a finger, mouse or pen (owner 2026-12-16 "ลากยังไม่ไป", 2026-12-18 "touchscreen ลากไม่ไป").
// Mouse and pen never scroll a list by dragging, so this moves the nearest scrollable box by hand.
// A finger normally scrolls natively: the browser then sends pointercancel and this steps aside.
// Some car browsers never start that native pan, so a finger that keeps moving past TOUCH_START_PX
// with no pointercancel is scrolled by hand as well. After release the box glides on and slows down.
const START_PX = 8; // movement before a mouse press counts as a drag, so taps still click
const TOUCH_START_PX = 20; // above Chromium's touch slop, so a working native pan always wins first
const FRICTION = 0.94; // speed kept per frame while gliding
const SKIP = 'input, textarea, select, .track, .vol-track, .editing, [data-no-drag]';

// Nearest box that can scroll along axis ('x' or 'y'), or along either one when axis is not given
function scrollableAncestor(el, axis) {
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    const cs = getComputedStyle(node);
    const canY = /auto|scroll/.test(cs.overflowY) && node.scrollHeight > node.clientHeight + 1;
    const canX = /auto|scroll/.test(cs.overflowX) && node.scrollWidth > node.clientWidth + 1;
    if (axis === 'x' ? canX : axis === 'y' ? canY : canX || canY) return node;
  }
  return null;
}

export function enableDragScroll(root = document) {
  let box = null;
  let pressed = null; // element under the press, to pick the box once the drag direction is known
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let startLeft = 0;
  let startTop = 0;
  let zoom = 1; // screen-fit.js zooms <html>: pointer moves come in screen px, scroll offsets in page px
  let isDragging = false;
  let shouldSwallowClick = false;
  let last = { x: 0, y: 0, t: 0 };
  let speed = { x: 0, y: 0 }; // px per ms, for the glide
  let glideFrame = 0;

  const stopGlide = () => {
    cancelAnimationFrame(glideFrame);
    glideFrame = 0;
  };

  function glide(el) {
    let prev = performance.now();
    const step = (now) => {
      const dt = Math.min(now - prev, 32);
      prev = now;
      el.scrollLeft -= speed.x * dt;
      el.scrollTop -= speed.y * dt;
      speed = { x: speed.x * FRICTION, y: speed.y * FRICTION };
      if (Math.hypot(speed.x, speed.y) < 0.02) {
        glideFrame = 0;
        el.classList.remove('drag-scrolling');
        return;
      }
      glideFrame = requestAnimationFrame(step);
    };
    glideFrame = requestAnimationFrame(step);
  }

  root.addEventListener('pointerdown', (e) => {
    stopGlide();
    document.querySelectorAll('.drag-scrolling').forEach((el) => el.classList.remove('drag-scrolling'));
    box = null;
    shouldSwallowClick = false;
    if (!e.isPrimary || e.button !== 0 || e.target.closest(SKIP)) return;
    box = scrollableAncestor(e.target);
    if (!box) return;
    pressed = e.target;
    zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    startLeft = box.scrollLeft;
    startTop = box.scrollTop;
    last = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    speed = { x: 0, y: 0 };
    isDragging = false;
  });

  root.addEventListener('pointermove', (e) => {
    if (!box || e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const threshold = e.pointerType === 'touch' ? TOUCH_START_PX : START_PX;
    if (!isDragging && Math.hypot(dx, dy) < threshold) return;
    if (!isDragging) {
      // a sideways row pressed for an up-down drag hands over to the list around it, and the other way round
      const axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      box = scrollableAncestor(pressed, axis) || box;
      // count from here, so the list does not jump by the distance spent reaching the threshold
      startX = e.clientX;
      startY = e.clientY;
      startLeft = box.scrollLeft;
      startTop = box.scrollTop;
    }
    isDragging = true;
    box.classList.add('drag-scrolling');
    box.scrollLeft = startLeft - (e.clientX - startX) / zoom;
    box.scrollTop = startTop - (e.clientY - startY) / zoom;
    const dt = e.timeStamp - last.t;
    if (dt > 0) speed = { x: (e.clientX - last.x) / dt / zoom, y: (e.clientY - last.y) / dt / zoom };
    last = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  });

  const end = (e) => {
    if (!box || e.pointerId !== pointerId) return;
    const el = box;
    box = null;
    pointerId = null;
    if (!isDragging) return;
    isDragging = false;
    if (e.type === 'pointercancel') {
      el.classList.remove('drag-scrolling');
      return;
    }
    shouldSwallowClick = true; // the click that ends a drag must not open the card under it
    const isFresh = e.timeStamp - last.t < 80; // a finger that rested before lifting does not glide
    if (isFresh && Math.hypot(speed.x, speed.y) > 0.1) glide(el);
    else el.classList.remove('drag-scrolling');
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);

  root.addEventListener('click', (e) => {
    if (!shouldSwallowClick) return;
    shouldSwallowClick = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);

  // A pressed thumbnail would otherwise start the browser's own image drag
  root.addEventListener('dragstart', (e) => {
    if (e.target instanceof HTMLImageElement || e.target instanceof HTMLAnchorElement) e.preventDefault();
  });
}
