// Small DOM helpers shared by the views.
const SVG_NS = 'http://www.w3.org/2000/svg';

export const $ = (id) => document.getElementById(id);

/** An <svg> that points at a symbol in the icon set in index.html. */
export function icon(name, extraClass = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `ic ${extraClass}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.appendChild(use);
  return svg;
}

export function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function iconButton(name, title, className = 'icon-btn') {
  const btn = el('button', className);
  btn.type = 'button';
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.appendChild(icon(name));
  return btn;
}

const TOAST_MS = 3200;
const MAX_TOASTS = 2;
export function showToast(message) {
  const box = $('toasts');
  while (box.children.length >= MAX_TOASTS) box.firstElementChild.remove();
  const toast = el('div', 'toast', message);
  box.appendChild(toast);
  setTimeout(() => toast.remove(), TOAST_MS);
}

export function openModal(id) {
  $(id).classList.remove('hidden');
}

export function closeModal(id) {
  $(id).classList.add('hidden');
}

export function openInNewTab(url) {
  window.open(url, '_blank', 'noopener');
}
