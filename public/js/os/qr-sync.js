// QR Code Pairing & Cloud Sync controller (Phone <-> Car).
import { $, showToast, openModal, closeModal } from './ui.js';
import { trackUsage } from './telemetry.js';

export function createQrSync({ getLocalState, onCloudLoaded, onSessionChange }) {
  let pollTimer = null;
  let currentSession = null;

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function refreshAuthStatus() {
    try {
      const res = await fetch('/api/auth/me');
      if (!res.ok) return null;
      const data = await res.json();
      currentSession = data.authenticated ? data : null;
      onSessionChange?.(data);
      updateModalView(data);
      if (data.authenticated) {
        await pullCloudState();
      }
      return data;
    } catch {
      return null;
    }
  }

  function updateModalView(auth) {
    const pairedBox = $('qr-paired-box');
    const pairBox = $('qr-pair-box');
    if (!pairedBox || !pairBox) return;
    const isAuthed = Boolean(auth?.authenticated);
    pairedBox.classList.toggle('hidden', !isAuthed);
    pairBox.classList.toggle('hidden', isAuthed);
    if (isAuthed) {
      $('qr-paired-user').textContent = `${auth.user?.name || auth.user?.accountId} (${auth.isPro ? 'Pro' : 'Free'})`;
      $('qr-paired-device').textContent = `อุปกรณ์: ${auth.user?.deviceLabel || 'จอรถ BlipPlay'}`;
    }
  }

  async function startPairing() {
    stopPolling();
    $('qr-code-digits').textContent = '...';
    $('qr-status-msg').textContent = 'กำลังสร้างรหัสจับคู่...';
    try {
      const res = await fetch('/api/auth/qr/start', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'สร้างรหัส QR ไม่สำเร็จ');

      const formatted = `${data.code.slice(0, 3)} ${data.code.slice(3)}`;
      const pairUrl = `${window.location.origin}${data.pairPath}`;
      $('qr-code-digits').textContent = formatted;
      $('qr-pair-url').textContent = pairUrl;
      const img = $('qr-code-img');
      const fb = $('qr-svg-fallback');
      if (img) {
        img.classList.add('hidden');
        fb?.classList.remove('hidden');
        img.onload = () => {
          img.classList.remove('hidden');
          fb?.classList.add('hidden');
        };
        img.onerror = () => {
          img.classList.add('hidden');
          fb?.classList.remove('hidden');
        };
        img.src = `https://api.qrserver.com/v1/create-qr-code/?size=184x184&margin=6&data=${encodeURIComponent(pairUrl)}`;
      }
      $('qr-status-msg').textContent = 'รอการสแกนจากมือถือ (รหัสมีอายุ 5 นาที)';
      trackUsage('qr_pair_start', 'qr');

      pollTimer = setInterval(async () => {
        try {
          const pRes = await fetch('/api/auth/qr/poll', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pollToken: data.pollToken })
          });
          const pData = await pRes.json();
          if (pData.status === 'claimed') {
            stopPolling();
            trackUsage('qr_pair_success', 'qr');
            showToast(`เชื่อมต่อกับ ${pData.user?.name || 'บัญชีของคุณ'} แล้ว`);
            await refreshAuthStatus();
            await pushCloudState();
            closeModal('modal-qr');
          } else if (pData.status === 'expired' || pRes.status === 410) {
            stopPolling();
            $('qr-status-msg').textContent = 'รหัสหมดอายุแล้ว กด "ขอรหัสใหม่"';
          }
        } catch {
          // transient network drop: keep polling
        }
      }, 2500);
    } catch (err) {
      $('qr-status-msg').textContent = err.message;
    }
  }

  async function pullCloudState() {
    try {
      const res = await fetch('/api/sync/state');
      if (!res.ok) return;
      const data = await res.json();
      if (data.apps || data.items || data.settings) {
        onCloudLoaded?.(data);
      }
    } catch {
      // ignore offline
    }
  }

  async function pushCloudState() {
    if (!currentSession?.authenticated) return;
    try {
      const local = getLocalState();
      await fetch('/api/sync/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(local)
      });
    } catch {
      // ignore offline
    }
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    currentSession = null;
    await refreshAuthStatus();
    showToast('ตัดการเชื่อมต่อบัญชีซิงก์แล้ว');
  }

  async function open() {
    openModal('modal-qr');
    const auth = await refreshAuthStatus();
    if (!auth?.authenticated) await startPairing();
  }

  $('btn-open-qr')?.addEventListener('click', open);
  $('qr-refresh-btn')?.addEventListener('click', startPairing);
  $('qr-sync-now-btn')?.addEventListener('click', async () => {
    await pushCloudState();
    await pullCloudState();
    showToast('ซิงก์ข้อมูลล่าสุดแล้ว');
  });
  $('qr-logout-btn')?.addEventListener('click', logout);
  document.querySelector('[data-close-modal="modal-qr"]')?.addEventListener('click', stopPolling);

  refreshAuthStatus();

  return { open, pushCloudState, pullCloudState, refreshAuthStatus, isPaired: () => Boolean(currentSession?.authenticated) };
}
