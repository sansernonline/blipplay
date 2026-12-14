// First-run Terms & PDPA Consent persistence (localStorage key: blipplay_consent_v1).
// Phase 1 stores consent record locally on the car browser (version, timestamp, optional recommendation consent).

export const TERMS_VERSION = '1.0';
const CONSENT_KEY = 'blipplay_consent_v1';

export function loadConsent() {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== TERMS_VERSION || !parsed.acceptedAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveConsent({ reco = false } = {}) {
  const record = {
    version: TERMS_VERSION,
    acceptedAt: new Date().toISOString(),
    reco: Boolean(reco),
    userAgent: (navigator.userAgent || '').slice(0, 120)
  };
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(record));
  } catch { /* ignore */ }
  return record;
}

export function updateConsentReco(reco) {
  const cur = loadConsent();
  if (!cur) return null;
  const next = { ...cur, reco: Boolean(reco), updatedAt: new Date().toISOString() };
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(next));
  } catch { /* ignore */ }
  return next;
}

export function clearConsent() {
  try {
    localStorage.removeItem(CONSENT_KEY);
  } catch { /* ignore */ }
}

export function formatConsentDate(iso, lang = 'th') {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const datePart = d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'th-TH-u-ca-gregory', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  const timePart = d.toTimeString().slice(0, 5);
  return `${datePart} ${timePart}`;
}
