// Google-style suggestions under the search bar: the search itself, recent searches and matching apps.
// Arrow keys move, Enter picks, Escape closes. Uses no API, so it costs no search quota.
import { el, icon } from '../os/ui.js';
import { appIcon } from './app-icon.js';

const MAX_RECENT_SHOWN = 4;
const MAX_ENTRIES_SHOWN = 5;

export function createSuggest({ input, box, getEntries, getRecent, isUrl, onSearch, onOpenUrl, onPickEntry, iconFor, labelFor }) {
  let rows = []; // { node, pick }
  let activeIdx = -1;

  function buildRow({ visual, text, hint, pick }) {
    const node = el('div', 'suggest-row');
    node.setAttribute('role', 'option');
    node.append(visual, el('span', 'suggest-text', text));
    if (hint) node.appendChild(el('span', 'suggest-hint', hint));
    // pointerdown + preventDefault keeps focus in the input, so the list does not close before the pick
    node.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pick();
    });
    return { node, pick };
  }

  function iconBox(name) {
    const box = el('span', 'suggest-icon');
    box.appendChild(icon(name));
    return box;
  }

  function render() {
    const q = input.value.trim();
    const qLower = q.toLowerCase();
    rows = [];
    activeIdx = -1;

    if (q) {
      rows.push(isUrl(q)
        ? buildRow({ visual: iconBox('external'), text: q, hint: 'เปิดลิงก์', pick: () => choose(() => onOpenUrl(q)) })
        : buildRow({ visual: iconBox('search'), text: q, hint: 'ค้นหาวิดีโอ', pick: () => choose(() => onSearch(q)) }));
    }

    const recent = getRecent()
      .filter((r) => r.toLowerCase() !== qLower && (!q || r.toLowerCase().includes(qLower)))
      .slice(0, MAX_RECENT_SHOWN);
    for (const r of recent) {
      rows.push(buildRow({
        visual: iconBox('clock'),
        text: r,
        pick: () => choose(() => {
          input.value = r;
          onSearch(r);
        })
      }));
    }

    if (q) {
      const matches = getEntries()
        .filter((entry) => entry.data.name.toLowerCase().includes(qLower))
        .slice(0, MAX_ENTRIES_SHOWN);
      for (const entry of matches) {
        rows.push(buildRow({
          visual: appIcon(entry.data, iconFor(entry.data), 'suggest-icon'),
          text: entry.data.name,
          hint: labelFor(entry.data),
          pick: () => choose(() => onPickEntry(entry))
        }));
      }
    }

    box.innerHTML = '';
    for (const row of rows) box.appendChild(row.node);
    setOpen(rows.length > 0 && document.activeElement === input);
  }

  function choose(action) {
    close();
    action();
  }

  function setOpen(isOpen) {
    box.classList.toggle('hidden', !isOpen);
    input.setAttribute('aria-expanded', String(isOpen));
  }

  function close() {
    setOpen(false);
    activeIdx = -1;
  }

  function move(delta) {
    if (box.classList.contains('hidden') || !rows.length) return;
    rows[activeIdx]?.node.classList.remove('active');
    activeIdx = (activeIdx + delta + rows.length) % rows.length;
    rows[activeIdx].node.classList.add('active');
  }

  input.addEventListener('input', render);
  input.addEventListener('focus', render);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      move(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1);
    } else if (e.key === 'Escape') {
      close();
    } else if (e.key === 'Enter' && activeIdx >= 0) {
      e.preventDefault();
      rows[activeIdx].pick();
    } else if (e.key === 'Enter') {
      close(); // the form submit runs the normal search
    }
  });

  return { close };
}
