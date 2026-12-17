// Consent Gate (#v-consent) + Settings (#v-settings: Profile, Accounts, Package, Display, PDPA, Report Issue, About) — Phase 1 exact match.
import { formatConsentDate, loadConsent, saveConsent, updateConsentReco } from '../os/consent.js';
import { exportBackupPayload } from '../os/storage.js';
import { getDiagnosticsSnapshot, getDeviceHash, getLastRequestId, recordResponseRequestId } from '../os/telemetry.js';
import { getServerConfig } from '../os/server-config.js';
import { $, showToast } from '../os/ui.js';

export function createSettingsApp(os) {
  // ==================== 1. CONSENT GATE (#v-consent) ====================
  const chkTerms = $('cs-terms');
  const chkPrivacy = $('cs-privacy');
  const chkReco = $('cs-reco');
  const btnConsentGo = $('cs-go');

  function paintConsentButton() {
    if (!btnConsentGo) return;
    btnConsentGo.disabled = !(chkTerms?.checked && chkPrivacy?.checked);
  }

  chkTerms?.addEventListener('change', paintConsentButton);
  chkPrivacy?.addEventListener('change', paintConsentButton);
  btnConsentGo?.addEventListener('click', () => {
    if (!chkTerms?.checked || !chkPrivacy?.checked) return;
    saveConsent({ reco: Boolean(chkReco?.checked) });
    paintConsentRecord();
    os.openView('home');
  });

  // ==================== 2. SETTINGS NAVIGATION ====================
  function openPane(paneId) {
    const valid = ['profile', 'accounts', 'plan', 'display', 'privacy', 'report', 'about'].includes(paneId) ? paneId : 'display';
    document.querySelectorAll('#set-nav .set-link').forEach((btn) => {
      btn.setAttribute('aria-selected', String(btn.dataset.pane === valid));
    });
    document.querySelectorAll('#v-settings .set-pane').forEach((pane) => {
      pane.classList.toggle('active', pane.id === `pane-${valid}`);
    });
    if (valid === 'privacy') paintConsentRecord();
    if (valid === 'report') paintReportDiagnostics();
  }

  document.querySelectorAll('#set-nav .set-link').forEach((btn) => {
    btn.addEventListener('click', () => openPane(btn.dataset.pane));
  });
  // About sends people to the PDPA pane, the one home of the policy link
  document.querySelectorAll('[data-goto-pane]').forEach((btn) => {
    btn.addEventListener('click', () => openPane(btn.dataset.gotoPane));
  });

  // ==================== 3. DISPLAY & CONNECTION PANE ====================
  function paintDisplayControls() {
    const s = os.state.settings;
    document.querySelectorAll('#theme-seg button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.themeMode === (s.theme || 'dark')));
    });
    document.querySelectorAll('#lang-seg button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.l === os.getLang()));
    });
    document.querySelectorAll('#font-seg button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.font === (s.fontSize === 'large' ? 'large' : 'normal')));
    });
    $('sw-wakelock')?.setAttribute('aria-checked', String(s.keepScreenAwake !== false));
    document.querySelectorAll('#render-seg button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.renderMode === (s.renderMode || 'auto')));
    });
    $('sw-proxy')?.setAttribute('aria-checked', String(Boolean(s.useCorsProxy)));
    if ($('set-yt-key')) $('set-yt-key').value = s.ytApiKey || '';

    const cfg = getServerConfig();
    const badge = $('server-yt-badge');
    if (badge) {
      badge.className = `tag ${cfg.hasYoutubeKey ? 'ok' : 'warn'}`;
      badge.textContent = cfg.hasYoutubeKey
        ? os.t('พร้อมใช้งาน', 'Ready')
        : os.t('ยังไม่ได้ตั้งค่า', 'Not configured');
    }
  }

  document.querySelectorAll('#theme-seg button').forEach((b) => {
    b.addEventListener('click', () => os.applyTheme(b.dataset.themeMode, { notify: true }));
  });
  document.querySelectorAll('#lang-seg button').forEach((b) => {
    b.addEventListener('click', () => os.setLang(b.dataset.l));
  });
  document.querySelectorAll('#font-seg button').forEach((b) => {
    b.addEventListener('click', () => {
      os.applySettings({ fontSize: b.dataset.font });
      paintDisplayControls();
    });
  });

  // ==================== VIDEO RENDER MODE (DANGER ZONE) ====================
  const RENDER_ACK_KEY = 'blipplay_render_warn_ack_v1';
  let pendingRenderMode = null;

  function applyRenderMode(mode) {
    os.applySettings({ renderMode: mode });
    os.bus.emit('settings:changed');
    paintDisplayControls();
    showToast(os.t(`เปลี่ยนโหมดเรนเดอร์เป็น ${mode}`, `Render mode set to ${mode}`));
  }

  document.querySelectorAll('#render-seg button').forEach((b) => {
    b.addEventListener('click', () => {
      const mode = b.dataset.renderMode || 'auto';
      let ack = false;
      try { ack = localStorage.getItem(RENDER_ACK_KEY) === '1'; } catch { /* ignore */ }
      if (mode !== 'auto' && !ack) {
        pendingRenderMode = mode;
        const m = $('render-warn-modal');
        if (m) m.style.display = 'flex';
        return;
      }
      applyRenderMode(mode);
    });
  });

  $('btn-render-warn-confirm')?.addEventListener('click', () => {
    try { localStorage.setItem(RENDER_ACK_KEY, '1'); } catch { /* ignore */ }
    const m = $('render-warn-modal');
    if (m) m.style.display = 'none';
    if (pendingRenderMode) applyRenderMode(pendingRenderMode);
    pendingRenderMode = null;
  });

  $('btn-render-warn-cancel')?.addEventListener('click', () => {
    const m = $('render-warn-modal');
    if (m) m.style.display = 'none';
    pendingRenderMode = null;
  });

  $('sw-wakelock')?.addEventListener('click', (e) => {
    const next = e.currentTarget.getAttribute('aria-checked') !== 'true';
    os.applySettings({ keepScreenAwake: next });
    paintDisplayControls();
  });
  $('sw-proxy')?.addEventListener('click', (e) => {
    const next = e.currentTarget.getAttribute('aria-checked') !== 'true';
    os.applySettings({ useCorsProxy: next });
    paintDisplayControls();
  });

  $('btn-save-yt-key')?.addEventListener('click', () => {
    const key = $('set-yt-key')?.value.trim() || '';
    os.applySettings({ ytApiKey: key });
    showToast(key ? os.t('บันทึก YouTube API Key แล้ว', 'Saved YouTube API Key') : os.t('ล้างคีย์ส่วนตัวแล้ว', 'Cleared personal API Key'));
  });

  $('btn-reset-defaults')?.addEventListener('click', () => {
    os.applySettings({ theme: 'dark', fontSize: 'normal', keepScreenAwake: true, useCorsProxy: false, ytApiKey: '' });
    paintDisplayControls();
    showToast(os.t('รีเซ็ตค่าหน้าจอแล้ว', 'Reset display preferences'));
  });

  // ==================== 4. PRIVACY (PDPA) PANE ====================
  function paintConsentRecord() {
    const box = $('consent-record-box');
    if (!box) return;
    const rec = loadConsent();
    const lang = os.getLang();
    if (!rec) {
      box.innerHTML = `<div class="acc-row"><span>${os.t('ยังไม่ได้ยอมรับข้อตกลง', 'Terms not accepted yet')}</span></div>`;
      return;
    }
    const whenStr = formatConsentDate(rec.acceptedAt, lang);
    const recoStr = rec.reco ? os.t('ยินยอม', 'on') : os.t('ไม่ยินยอม', 'off');
    box.innerHTML = `
      <div class="acc-row">
        <b>BlipPlay</b>
        <span>${os.t('ฉบับ ', 'v')}${rec.version} · ${whenStr} · ${os.t('แนะนำคลิป: ', 'Suggestions: ')}${recoStr}</span>
        ${rec.reco ? `<button class="acc-off" id="btn-withdraw-reco" type="button">${os.t('ถอน', 'Withdraw')}</button>` : ''}
        <button class="acc-off" id="btn-review-consent" type="button" style="${rec.reco ? 'margin-left:8px' : ''}">${os.t('ดูข้อตกลงอีกครั้ง', 'Review terms again')}</button>
      </div>
    `;
    $('btn-withdraw-reco')?.addEventListener('click', () => {
      updateConsentReco(false);
      paintConsentRecord();
      showToast(os.t('ถอนความยินยอมการแนะนำคลิปแล้ว', 'Withdrew suggestion consent'));
    });
    $('btn-review-consent')?.addEventListener('click', () => {
      if (chkTerms) chkTerms.checked = true;
      if (chkPrivacy) chkPrivacy.checked = true;
      if (chkReco) chkReco.checked = Boolean(rec.reco);
      paintConsentButton();
      os.openView('consent');
    });
  }

  $('btn-export-data')?.addEventListener('click', () => {
    const payload = { ...exportBackupPayload(), consent: loadConsent() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `blipplay-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    showToast(os.t('ดาวน์โหลดไฟล์ข้อมูลแล้ว', 'Downloaded data export'));
  });

  // Irreversible: the red button unlocks only after the user types the word shown in the dialog.
  const clearInput = $('clear-input');
  const clearGo = $('btn-clear-go');
  const clearWordOk = () => clearInput
    && clearInput.value.trim().toLowerCase() === ($('clear-word')?.textContent || '').trim().toLowerCase();
  clearInput?.addEventListener('input', () => { if (clearGo) clearGo.disabled = !clearWordOk(); });
  $('btn-clear-data')?.addEventListener('click', () => {
    if (clearInput) clearInput.value = '';
    if (clearGo) clearGo.disabled = true;
    $('clear-confirm')?.classList.add('open');
    clearInput?.focus();
  });
  $('btn-clear-cancel')?.addEventListener('click', () => $('clear-confirm')?.classList.remove('open'));
  $('clear-confirm')?.addEventListener('click', (e) => {
    if (e.target === $('clear-confirm')) $('clear-confirm').classList.remove('open');
  });
  clearGo?.addEventListener('click', () => {
    if (!clearWordOk()) return;
    $('clear-confirm')?.classList.remove('open');
    if (chkTerms) chkTerms.checked = false;
    if (chkPrivacy) chkPrivacy.checked = false;
    if (chkReco) chkReco.checked = false;
    paintConsentButton();
    os.clearAllLocalData();
  });

  // ==================== 5. REPORT ISSUE PANE ====================
  const reportPane = $('pane-report');
  const rpText = $('rp-text');
  const rpContact = $('rp-contact');
  const rpCount = $('rp-count');
  let selectedCat = 'av_error';

  function paintReportDiagnostics() {
    if ($('rp-att-screen')) {
      $('rp-att-screen').textContent = `${window.innerWidth}×${window.innerHeight} · Chromium`;
    }
    if ($('rp-att-req')) {
      $('rp-att-req').textContent = getLastRequestId() || 'local';
    }
  }

  function selectReportCat(cat) {
    selectedCat = cat || 'av_error';
    document.querySelectorAll('#rp-cats .chip').forEach((c) => {
      c.setAttribute('aria-pressed', String(c.dataset.cat === selectedCat));
    });
  }

  document.querySelectorAll('#rp-cats .chip').forEach((chip) => {
    chip.addEventListener('click', () => selectReportCat(chip.dataset.cat));
  });

  rpText?.addEventListener('input', () => {
    if (rpCount) rpCount.textContent = `${rpText.value.length} / 500`;
  });

  $('rp-cancel')?.addEventListener('click', () => openPane('display'));
  $('rp-back-set')?.addEventListener('click', () => {
    reportPane?.classList.remove('sent');
    openPane('display');
  });
  $('rp-new')?.addEventListener('click', () => {
    reportPane?.classList.remove('sent');
    if (rpText) rpText.value = '';
    if (rpCount) rpCount.textContent = '0 / 500';
  });

  $('rp-submit')?.addEventListener('click', async () => {
    const submitBtn = $('rp-submit');
    if (submitBtn) submitBtn.disabled = true;
    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: selectedCat,
          message: rpText?.value.trim() || '',
          contact: rpContact?.value.trim() || '',
          deviceHash: getDeviceHash(),
          lastRequestId: getLastRequestId(),
          diagnostics: { ...getDiagnosticsSnapshot({ appVersion: '2.2.0-phase1' }), reportedPage: $('rp-page')?.value || 'unsure' }
        })
      });
      recordResponseRequestId(res);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      if ($('rp-ticket-code')) $('rp-ticket-code').textContent = json.ticketCode || 'BP-SENT';
      reportPane?.classList.add('sent');
      if (rpText) rpText.value = '';
      if (rpCount) rpCount.textContent = '0 / 500';
    } catch (err) {
      showToast(err.message || os.t('ส่งไม่สำเร็จ กรุณาลองใหม่', 'Failed to send, please try again'));
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // ==================== OS Subscriptions ====================
  os.bus.on('config:loaded', paintDisplayControls);
  os.bus.on('lang:changed', () => {
    paintDisplayControls();
    paintConsentRecord();
  });
  os.bus.on('view:changed', ({ view, opts }) => {
    if (view === 'settings') {
      paintDisplayControls();
      if (opts?.pane) openPane(opts.pane);
      if (opts?.category) selectReportCat(opts.category);
      // the page the driver came from is the likely place of the problem
      const from = os.state.previousView === 'consent' ? '' : os.state.previousView;
      if ($('rp-page')) $('rp-page').value = [...$('rp-page').options].some((o) => o.value === from) ? from : 'unsure';
      if (opts?.prefill && rpText) {
        reportPane?.classList.remove('sent');
        rpText.value = opts.prefill;
        if (rpCount) rpCount.textContent = `${rpText.value.length} / 500`;
      }
    }
  });

  paintConsentButton();
  paintDisplayControls();
  paintConsentRecord();
  paintReportDiagnostics();

  return { openPane };
}
