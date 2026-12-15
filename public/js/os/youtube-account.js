// Link one YouTube account to this car (owner 2026-12-16), read-only, browser only.
// Google Identity Services token model: the access token lasts about an hour and is kept only in
// this tab's sessionStorage (gone when the tab closes), never sent to our server. Only the channel
// name and picture are remembered in localStorage, to show who is linked.
// simple: one account per car; per-profile accounts come with multi-profile in the next phase.
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
const STORE_KEY = 'blipplay.ytAccount';
const TOKEN_KEY = 'blipplay.ytToken';
const EXPIRY_MARGIN_MS = 60_000;

let { accessToken = '', expiresAtMs = 0 } = readSavedToken();

function readSavedToken() {
  try {
    return JSON.parse(sessionStorage.getItem(TOKEN_KEY) || '{}');
  } catch {
    return {};
  }
}
let gisPromise = null;

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GIS_SRC;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gisPromise = null;
        reject(new Error('โหลดหน้าล็อกอิน Google ไม่ได้ ตรวจเน็ตแล้วลองอีกครั้ง'));
      };
      document.head.appendChild(script);
    });
  }
  return gisPromise;
}

export function getLinkedAccount() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    return saved?.title ? saved : null;
  } catch {
    return null;
  }
}

export function saveLinkedAccount({ title, thumb }) {
  localStorage.setItem(STORE_KEY, JSON.stringify({ title: String(title || '').slice(0, 100), thumb: String(thumb || '') }));
}

/** The access token if it is still valid, else '' (the user must tap to sign in again). */
export function getYoutubeToken() {
  return accessToken && Date.now() < expiresAtMs - EXPIRY_MARGIN_MS ? accessToken : '';
}

export function dropYoutubeToken() {
  accessToken = '';
  expiresAtMs = 0;
  sessionStorage.removeItem(TOKEN_KEY);
}

/** Opens Google's sign-in window; must run from a tap. Resolves with the access token. */
export async function requestYoutubeToken(clientId) {
  if (!clientId) throw new Error('ผู้ดูแลระบบยังไม่ได้เปิดการเชื่อมบัญชี YouTube');
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (res) => {
        if (res.error || !res.access_token) {
          reject(new Error('ยังไม่ได้เชื่อมบัญชี เพราะไม่ได้อนุญาตในหน้าต่างของ Google'));
          return;
        }
        accessToken = res.access_token;
        expiresAtMs = Date.now() + Number(res.expires_in || 3600) * 1000;
        sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ accessToken, expiresAtMs }));
        resolve(accessToken);
      },
      error_callback: () => reject(new Error('ปิดหน้าต่างของ Google ก่อนเชื่อมเสร็จ ลองกดอีกครั้ง'))
    });
    client.requestAccessToken({ prompt: getLinkedAccount() ? '' : 'consent' });
  });
}

/** Revokes Google's permission and forgets the account in this browser. */
export function unlinkYoutube() {
  const token = accessToken;
  dropYoutubeToken();
  localStorage.removeItem(STORE_KEY);
  // after a reload Google's script is not loaded yet, so load it before revoking
  if (token) loadGis().then(() => window.google.accounts.oauth2.revoke(token, () => {})).catch(() => {});
}
