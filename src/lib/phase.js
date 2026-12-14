// Which release phase this server runs (docs/AGENT-LOOP.md section 1). Phase 1 is the free car screen only:
// no phone pairing, no accounts, no cloud sync. Set BLIPPLAY_PHASE=2 to turn the phone system back on.
export const APP_PHASE = Math.max(1, Number.parseInt(process.env.BLIPPLAY_PHASE || '1', 10) || 1);
export const PHONE_ENABLED = APP_PHASE >= 2;

// Routes and pages that belong to the phone system (QR pairing, sessions, cloud sync, account delete)
export const PHONE_API_PATHS = [
  '/api/auth/qr/start', '/api/auth/qr/approve', '/api/auth/qr/poll',
  '/api/auth/me', '/api/auth/logout', '/api/account/delete', '/api/sync/state'
];
export const PHONE_PAGES = ['/pair', '/pair.html', '/js/os/qr-sync.js'];
// On Vercel the static files bypass server.js: vercel.json redirects these pages to / in phase 1. Remove those redirects when phase 2 starts.

/**
 * True when a request path belongs to the phone system. Compares the decoded, lower-case path without a trailing slash,
 * because the static server decodes %-escapes and Windows/macOS disks ignore case (/%70air.html and /Pair.html both reach pair.html).
 * A path that cannot be decoded counts as a phone path, so it is refused rather than served.
 */
export function isPhonePath(pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { return true; }
  p = p.toLowerCase().replace(/\\/g, '/').replace(/\/+$/, '') || '/';
  return PHONE_API_PATHS.includes(p) || PHONE_PAGES.includes(p);
}

/** Answers 404 for a phone-system request while the phone system is off. Returns true when it answered. */
export function rejectWhenPhoneOff(res) {
  if (PHONE_ENABLED) return false;
  res.status(404).json({ error: 'Not available in this phase', code: 'PHASE_DISABLED' });
  return true;
}
