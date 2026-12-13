// In-app Feedback & Error Ticket dialog (1-2 taps from car screen, auto-attaches diagnostics).
import { $, showToast, openModal, closeModal } from './ui.js';
import { getDeviceHash, getDiagnosticsSnapshot, getLastRequestId, trackUsage } from './telemetry.js';

export function createFeedbackView({ getContext = () => ({}) } = {}) {
  let selectedCategory = 'video_error';

  function selectCategory(cat) {
    selectedCategory = cat;
    for (const btn of document.querySelectorAll('#fb-categories .fb-cat-btn')) {
      const active = btn.dataset.cat === cat;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function open(presetCategory = 'video_error', presetNote = '') {
    selectCategory(presetCategory);
    $('fb-message').value = presetNote;
    $('fb-contact').value = '';
    $('fb-result').classList.add('hidden');
    $('fb-form').classList.remove('hidden');
    const snap = getDiagnosticsSnapshot(getContext());
    $('fb-diag-summary').textContent = `แนบข้อมูลอัตโนมัติ: หน้า ${snap.activeSection} · จอ ${snap.screen} · Ref ${snap.lastRequestId || '-'}`;
    openModal('modal-feedback');
  }

  async function submit(e) {
    e.preventDefault();
    const btn = $('fb-submit-btn');
    btn.disabled = true;
    btn.textContent = 'กำลังส่ง...';
    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: selectedCategory,
          message: $('fb-message').value.trim(),
          contact: $('fb-contact').value.trim(),
          deviceHash: getDeviceHash(),
          lastRequestId: getLastRequestId(),
          diagnostics: getDiagnosticsSnapshot(getContext())
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `ส่งไม่สำเร็จ (HTTP ${res.status})`);

      trackUsage('ticket_submitted', 'feedback', { category: selectedCategory, ticketCode: json.ticketCode });
      $('fb-ticket-code').textContent = json.ticketCode;
      $('fb-form').classList.add('hidden');
      $('fb-result').classList.remove('hidden');
      showToast(`ส่งเรื่องแล้ว เลข Ticket: ${json.ticketCode}`);
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'ส่งแจ้งปัญหา / ฟีดแบ็ก';
    }
  }

  $('fb-categories')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.fb-cat-btn');
    if (btn) selectCategory(btn.dataset.cat);
  });
  $('fb-form')?.addEventListener('submit', submit);
  $('fb-done-btn')?.addEventListener('click', () => closeModal('modal-feedback'));
  // Entry point lives in Settings (owner 2026-12-13: no report button on the home top bar).
  $('btn-open-feedback')?.addEventListener('click', () => {
    closeModal('modal-settings');
    open('feature');
  });

  return { open };
}
