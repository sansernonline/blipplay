// Shared Hold-to-Edit pattern (550ms long-press -> dashed edit mode + drag reorder + 6s idle exit).
// Exact behavior from mockup/BlipPlay-mockup.html for Home Pins and Player Queue.

export function createHoldEdit(box, itemSel, { onChange, onReorder, onEditTap } = {}) {
  if (!box) return { enter() {}, exit() {}, bump() {}, isEditing: () => false };

  let holdTimer = null;
  let idleTimer = null;
  let startX = 0;
  let startY = 0;
  let held = false;

  const isEditing = () => box.classList.contains('editing');
  const onOutside = (e) => {
    if (!box.contains(e.target)) exit();
  };

  function bump() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(exit, 6000);
  }

  function enter() {
    if (isEditing()) {
      bump();
      return;
    }
    box.classList.add('editing');
    bump();
    document.addEventListener('pointerdown', onOutside, true);
    navigator.vibrate?.(20);
    onChange?.(true);
  }

  function exit() {
    if (!isEditing()) return;
    box.classList.remove('editing');
    clearTimeout(idleTimer);
    document.removeEventListener('pointerdown', onOutside, true);
    onChange?.(false);
  }

  box.addEventListener('pointerdown', (e) => {
    held = false;
    if (isEditing()) {
      bump();
      return;
    }
    if (!e.target.closest(itemSel)) return;
    startX = e.clientX;
    startY = e.clientY;
    holdTimer = setTimeout(() => {
      held = true;
      enter();
    }, 550);
  });

  box.addEventListener('pointermove', (e) => {
    if (holdTimer && Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  });

  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
    box.addEventListener(ev, () => {
      clearTimeout(holdTimer);
      holdTimer = null;
    });
  }

  // Swallow the click ending a hold, and prevent accidental opens while editing
  box.addEventListener('click', (e) => {
    if (held) {
      held = false;
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (isEditing() && e.target.closest(itemSel) && !e.target.closest('.q-del, .pin-x')) {
      e.stopPropagation();
      e.preventDefault();
      onEditTap?.(e.target.closest(itemSel));
    }
  }, true);

  box.addEventListener('contextmenu', (e) => e.preventDefault());

  // Pointer drag-to-reorder while editing (starts after 8px movement)
  let dragEl = null;
  let candidate = null;
  let dStartX = 0;
  let dStartY = 0;
  let moved = false;

  box.addEventListener('pointerdown', (e) => {
    candidate = null;
    moved = false;
    if (!isEditing() || e.target.closest('.q-del, .pin-x')) return;
    const item = e.target.closest(itemSel);
    if (!item) return;
    candidate = item;
    dStartX = e.clientX;
    dStartY = e.clientY;
  });

  box.addEventListener('pointermove', (e) => {
    if (!dragEl && candidate && Math.hypot(e.clientX - dStartX, e.clientY - dStartY) > 8) {
      dragEl = candidate;
      dragEl.classList.add('dragging');
      try { box.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
    }
    if (!dragEl) return;
    bump();
    const target = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((x) => x.closest?.(itemSel))
      .find((x) => x && x !== dragEl && box.contains(x));
    if (!target || target.parentNode !== dragEl.parentNode) return;
    const r = target.getBoundingClientRect();
    const isVertical = getComputedStyle(target.parentNode).display !== 'grid';
    const after = isVertical ? e.clientY > r.top + r.height / 2 : e.clientX > r.left + r.width / 2;
    target.parentNode.insertBefore(dragEl, after ? target.nextSibling : target);
    moved = true;
  });

  const finishDrag = () => {
    candidate = null;
    if (dragEl) {
      dragEl.classList.remove('dragging');
      dragEl = null;
      if (moved) onReorder?.();
    }
  };
  box.addEventListener('pointerup', finishDrag);
  box.addEventListener('pointercancel', finishDrag);

  return { enter, exit, bump, isEditing };
}
