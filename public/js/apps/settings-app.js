// Unified Full-Viewport Settings, PDPA Privacy & Inline Report App (car-08/12/15/16/17):
// All API keys & credentials stay strictly in server .env; drivers get clean car controls & instant save.
import { $, el, showToast, openModal, closeModal, openInNewTab } from '../os/ui.js';
import { searchYouTube } from './search-client.js';
import { loadServerConfig, getServerConfig } from '../os/server-config.js';
import { getDeviceHash, getLastRequestId, trackUsage } from '../os/telemetry.js';

export const DEFAULT_PROXY = '/api/proxy?url={url}';
export const DEFAULT_YT_ENDPOINT = '/api/youtube';
const YT_LOGIN_URL = 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https://www.youtube.com/';

export function createSettingsApp(os) {
  let activeTab = 'account';
  let inlineReportCat = 'video_error';

  function setStatusPill(id, isReady, readyText, missingText) {
    const node = $(id);
    if (!node) return;
    node.textContent = isReady ? readyText : missingText;
    node.classList.toggle('tag-ok', isReady);
    node.classList.toggle('tag-warn', !isReady);
  }

  function renderServerStatus() {
    const cfg = getServerConfig();
    setStatusPill('status-yt-key', cfg.hasYoutubeKey, 'YouTube (.env) พร้อมใช้', 'ยังไม่ได้ตั้ง YOUTUBE_API_KEY ใน .env');
    setStatusPill('status-brave-key', cfg.hasBraveKey, 'Brave (.env) พร้อมใช้', 'ยังไม่ตั้ง Brave (.env)');
  }

  function renderDiagnostics() {
    const cfg = getServerConfig();
    const isHttps = window.location.protocol === 'https:';
    if ($('diag-https-pill')) {
      $('diag-https-pill').textContent = isHttps ? 'HTTPS' : window.location.protocol.replace(':', '').toUpperCase();
    }
    const rows = [
      ['Origin', window.location.origin],
      ['ขนาดจอ', `${window.innerWidth} × ${window.innerHeight} px`],
      ['HLS.js', window.Hls ? `โหลดแล้ว (รองรับ: ${window.Hls.isSupported() ? 'ใช่' : 'ไม่'})` : 'ยังไม่โหลด'],
      ['YouTube API (.env)', cfg.hasYoutubeKey ? 'ตั้งค่าแล้วบนเซิร์ฟเวอร์' : 'ยังไม่ตั้งค่า'],
      ['Brave Search (.env)', cfg.hasBraveKey ? 'ตั้งค่าแล้วบนเซิร์ฟเวอร์' : 'ยังไม่ตั้งค่า']
    ];
    const list = $('diag-kv-list');
    if (list) {
      list.innerHTML = '';
      for (const [key, value] of rows) {
        const row = el('div', 'kv-row');
        row.append(el('span', 'kv-key', key), el('span', 'kv-val', value));
        list.appendChild(row);
      }
    }

    // Populate Inline Report auto-attached diagnostics (car-12-report.png)
    const rDiag = $('inline-report-diag');
    if (rDiag) {
      const ua = navigator.userAgent || '';
      const carLabel = /tesla/i.test(ua) ? 'Tesla Browser' : (/byd|dilink/i.test(ua) ? 'BYD DiLink' : `${window.innerWidth}×${window.innerHeight} Browser`);
      const rRows = [
        ['รุ่นรถและเบราว์เซอร์', carLabel],
        ['รุ่นแอป', os.version || '2.0.0-mvp'],
        ['รหัสคำขอล่าสุด', getLastRequestId() || '—']
      ];
      rDiag.innerHTML = '';
      for (const [k, v] of rRows) {
        const row = el('div', 'kv-row');
        row.append(el('span', 'kv-key', k), el('span', 'kv-val', v));
        rDiag.appendChild(row);
      }
    }
  }

  function switchTab(tab) {
    activeTab = tab || 'account';
    for (const link of document.querySelectorAll('#settings-nav [data-set-tab]')) {
      link.setAttribute('aria-selected', String(link.dataset.setTab === activeTab));
    }
    for (const card of document.querySelectorAll('#settings-cards [data-set-panels]')) {
      const groups = String(card.dataset.setPanels || '').split(/\s+/);
      card.classList.toggle('hidden', !groups.includes(activeTab));
    }
    if (activeTab === 'report') renderDiagnostics();
  }

  function syncAppearanceControls() {
    const s = os.state.settings;
    for (const btn of document.querySelectorAll('#set-theme-seg [data-set-theme]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.setTheme === (s.theme || 'auto')));
    }
    for (const btn of document.querySelectorAll('#set-accent-seg [data-set-accent]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.setAccent === (s.accent || 'red')));
    }
    for (const btn of document.querySelectorAll('#set-font-seg [data-set-font]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.setFont === (s.fontSize || 'normal')));
    }
  }

  function syncControls() {
    const settings = os.state.settings;
    if ($('set-autoplay')) $('set-autoplay').checked = settings.autoplay !== false;
    if ($('set-wake')) $('set-wake').checked = settings.keepScreenAwake !== false;
    if ($('set-nocookie')) $('set-nocookie').checked = Boolean(settings.useNoCookie);
    if ($('set-cors-proxy')) $('set-cors-proxy').checked = Boolean(settings.useCorsProxy);
    syncAppearanceControls();
  }

  function saveSettingsPatch(patch = {}) {
    os.system.applySettings({
      ...os.state.settings,
      ...patch,
      ytApiKey: '',
      googleClientId: '',
      ytEndpoint: DEFAULT_YT_ENDPOINT,
      proxyTemplate: DEFAULT_PROXY,
      autoplay: $('set-autoplay')?.checked ?? true,
      useNoCookie: $('set-nocookie')?.checked ?? false,
      useCorsProxy: $('set-cors-proxy')?.checked ?? false,
      keepScreenAwake: $('set-wake')?.checked ?? true
    });
    os.system.applyAppearance?.();
    syncAppearanceControls();
  }

  async function onEnter(opts = {}) {
    await loadServerConfig();
    if ($('test-search-result')) $('test-search-result').textContent = '';
    syncControls();
    renderServerStatus();
    renderDiagnostics();
    switchTab(opts?.tab || 'account');
  }

  function open(tab = 'account') {
    os.apps.open('settings', { tab });
  }

  async function testSearch() {
    const out = $('test-search-result');
    if (!out) return;
    out.textContent = 'กำลังทดสอบ...';
    try {
      const page = await searchYouTube({ q: 'lofi', type: 'video' }, {
        ...os.state.settings,
        ytApiKey: '',
        ytEndpoint: DEFAULT_YT_ENDPOINT
      });
      out.textContent = `ใช้ได้ พบ ${page.items.length} คลิป`;
    } catch (err) {
      out.textContent = err.message;
    }
  }

  // Sidebar navigation
  for (const link of document.querySelectorAll('#settings-nav [data-set-tab]')) {
    link.addEventListener('click', () => switchTab(link.dataset.setTab));
  }

  // Theme / Accent / Font Size segmented controls
  for (const btn of document.querySelectorAll('#set-theme-seg [data-set-theme]')) {
    btn.addEventListener('click', () => {
      os.system.applyTheme(btn.dataset.setTheme, { notify: true });
      syncAppearanceControls();
    });
  }
  for (const btn of document.querySelectorAll('#set-accent-seg [data-set-accent]')) {
    btn.addEventListener('click', () => {
      saveSettingsPatch({ accent: btn.dataset.setAccent });
      showToast('เปลี่ยนสีปุ่มหลักแล้ว');
    });
  }
  for (const btn of document.querySelectorAll('#set-font-seg [data-set-font]')) {
    btn.addEventListener('click', () => {
      saveSettingsPatch({ fontSize: btn.dataset.setFont });
      showToast(btn.dataset.setFont === 'large' ? 'ปรับตัวอักษรขนาดใหญ่แล้ว' : 'ปรับตัวอักษรขนาดปกติแล้ว');
    });
  }
  os.bus.on('system:theme', syncAppearanceControls);

  // Instant-save switches
  for (const id of ['set-autoplay', 'set-wake', 'set-nocookie', 'set-cors-proxy']) {
    $(id)?.addEventListener('change', () => {
      saveSettingsPatch();
      showToast('บันทึกการตั้งค่าแล้ว');
    });
  }

  // PDPA Export & Account Delete (car-15-privacy.png & car-17-privacy-confirm.png)
  $('btn-pdpa-export')?.addEventListener('click', () => {
    const payload = os.system.exportBackupPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = `blipplay-my-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('ดาวน์โหลดข้อมูลของคุณแล้ว');
  });

  $('btn-pdpa-delete-open')?.addEventListener('click', () => {
    if ($('input-confirm-delete')) $('input-confirm-delete').value = '';
    if ($('btn-confirm-delete-account')) $('btn-confirm-delete-account').disabled = true;
    openModal('modal-delete-account');
    $('input-confirm-delete')?.focus();
  });

  $('input-confirm-delete')?.addEventListener('input', (e) => {
    const ok = e.target.value.trim() === 'ลบบัญชี';
    if ($('btn-confirm-delete-account')) $('btn-confirm-delete-account').disabled = !ok;
  });

  $('btn-confirm-delete-account')?.addEventListener('click', async () => {
    const btn = $('btn-confirm-delete-account');
    btn.disabled = true;
    try {
      await fetch('/api/account/delete', { method: 'POST', credentials: 'same-origin' });
    } catch { /* ignore offline */ }
    os.system.resetAllData();
    os.system.reloadFromStorage();
    await os.system.qrSync.refreshAuthStatus();
    closeModal('modal-delete-account');
    showToast('ลบบัญชีและข้อมูลทั้งหมดออกจากระบบแล้ว');
    os.apps.open('home');
  });

  // Inline Report Form & Sent State (car-12-report.png & car-16-report-sent.png)
  for (const chip of document.querySelectorAll('#inline-report-cats .chip')) {
    chip.addEventListener('click', () => {
      inlineReportCat = chip.dataset.cat || 'other';
      for (const c of document.querySelectorAll('#inline-report-cats .chip')) {
        const on = c === chip;
        c.classList.toggle('active', on);
        c.setAttribute('aria-pressed', String(on));
      }
    });
  }

  $('inline-report-msg')?.addEventListener('input', (e) => {
    if ($('inline-report-count')) $('inline-report-count').textContent = `${e.target.value.length} / 500`;
  });

  $('btn-inline-report-cancel')?.addEventListener('click', () => switchTab('account'));
  $('btn-inline-report-back')?.addEventListener('click', () => {
    $('inline-report-sent-wrap')?.classList.add('hidden');
    $('inline-report-form-wrap')?.classList.remove('hidden');
    switchTab('account');
  });
  $('btn-inline-report-new')?.addEventListener('click', () => {
    if ($('inline-report-msg')) $('inline-report-msg').value = '';
    if ($('inline-report-count')) $('inline-report-count').textContent = '0 / 500';
    $('inline-report-sent-wrap')?.classList.add('hidden');
    $('inline-report-form-wrap')?.classList.remove('hidden');
  });

  $('btn-inline-report-submit')?.addEventListener('click', async () => {
    const btn = $('btn-inline-report-submit');
    btn.disabled = true;
    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: inlineReportCat,
          message: $('inline-report-msg')?.value.trim() || '',
          contact: $('inline-report-contact')?.value.trim() || '',
          deviceHash: getDeviceHash(),
          requestId: getLastRequestId(),
          diagnostics: {
            appSection: 'settings_report',
            screen: `${window.innerWidth}x${window.innerHeight}`,
            version: os.version
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ส่งไม่สำเร็จ');
      trackUsage('ticket_submitted', 'settings', { category: inlineReportCat });
      if ($('inline-report-ticket-code')) $('inline-report-ticket-code').textContent = data.ticketCode || 'BP-OK';
      $('inline-report-form-wrap')?.classList.add('hidden');
      $('inline-report-sent-wrap')?.classList.remove('hidden');
    } catch (err) {
      showToast(err.message || 'ส่งแจ้งปัญหาไม่สำเร็จ');
    } finally {
      btn.disabled = false;
    }
  });

  $('btn-open-settings')?.addEventListener('click', () => {
    if (os.state.activeApp === 'settings') os.apps.open('home');
    else open('account');
  });
  $('btn-show-welcome')?.addEventListener('click', () => os.apps.open('welcome'));
  $('btn-test-search')?.addEventListener('click', testSearch);
  $('btn-settings-qr')?.addEventListener('click', () => os.system.qrSync.open());
  $('btn-settings-qr-2')?.addEventListener('click', () => os.system.qrSync.open());
  $('btn-yt-browser-login')?.addEventListener('click', () => {
    if (os.state.settings.useNoCookie) {
      saveSettingsPatch({ useNoCookie: false });
      if ($('set-nocookie')) $('set-nocookie').checked = false;
    }
    openInNewTab(YT_LOGIN_URL);
    showToast('เปิดหน้าเข้าสู่ระบบ YouTube แล้ว — เข้าเสร็จแล้วกลับมาหน้านี้ได้เลย');
  });
  $('btn-copy-url')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('คัดลอกลิงก์แล้ว');
    } catch {
      showToast(window.location.href);
    }
  });

  const controller = { onEnter, open, switchTab };
  os.apps.register('settings', controller);
  return controller;
}
