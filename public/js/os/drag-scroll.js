// Drag to scroll with a mouse or pen (owner 2026-12-16: "ลากยังไม่ไป").
// Fingers already scroll natively; some car browsers and desktop testers send mouse events,
// which never scroll a list by dragging, so this moves the nearest scrollable box by hand.
const START_PX = 8; // movement before a press counts as a drag, so taps still click
const SKIP = 'input, textarea, select, .track, .vol-track, .editing, [data-no-drag]';

function scrollableAncestor(el) {
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    const cs = getComputedStyle(node);
    const canY = /auto|scroll/.test(cs.overflowY) && node.scrollHeight > node.clientHeight + 1;
    const canX = /auto|scroll/.test(cs.overflowX) && node.scrollWidth > node.clientWidth + 1;
    if (canY || canX) return node;
  }
  return null;
}

export function enableDragScroll(root = document) {
  let box = null;
  let startX = 0;
  let startY = 0;
  let startLeft = 0;
  let startTop = 0;
  let isDragging = false;
  let shouldSwallowClick = false;

  root.addEventListener('pointerdown', (e) => {
    box = null;
    shouldSwallowClick = false;
    if (e.pointerType === 'touch' || e.button !== 0 || e.target.closest(SKIP)) return;
    box = scrollableAncestor(e.target);
    if (!box) return;
    startX = e.clientX;
    startY = e.clientY;
    startLeft = box.scrollLeft;
    startTop = box.scrollTop;
    isDragging = false;
  });

  root.addEventListener('pointermove', (e) => {
    if (!box) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!isDragging && Math.hypot(dx, dy) < START_PX) return;
    isDragging = true;
    box.classList.add('drag-scrolling');
    box.scrollLeft = startLeft - dx;
    box.scrollTop = startTop - dy;
  });

  const end = () => {
    if (box && isDragging) {
      shouldSwallowClick = true; // the click that ends a drag must not open the card under it
      box.classList.remove('drag-scrolling');
    }
    box = null;
    isDragging = false;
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
