// Cinema Coming Soon View (#v-theater) — Phase 1 exact match (car-07-theater.png).
import { loadTheaterNotify, saveTheaterNotify } from '../os/storage.js';
import { trackUsage } from '../os/telemetry.js';
import { $, showToast } from '../os/ui.js';

export function createTheaterApp(os) {
  const btn = $('notify-btn');

  function paintButton() {
    if (!btn) return;
    const subscribed = loadTheaterNotify();
    btn.disabled = subscribed;
    const span = btn.querySelector('span');
    if (span) {
      span.textContent = subscribed
        ? os.t('จะแจ้งเตือนเมื่อพร้อม', "We'll notify you when ready")
        : os.t('แจ้งเตือนเมื่อเปิดใช้', 'Notify me when ready');
    }
  }

  btn?.addEventListener('click', () => {
    saveTheaterNotify(true);
    trackUsage('theater_notify_optin', 'theater', {});
    paintButton();
    showToast(os.t('บันทึกความสนใจแล้ว จะแจ้งเตือนเมื่อพร้อม', "Saved — we'll notify you when ready"));
  });

  os.bus.on('lang:changed', paintButton);
  paintButton();

  return { paintButton };
}
