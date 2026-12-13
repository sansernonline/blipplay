// QR Code pairing & durable Cookie Session routes:
//   POST /api/auth/qr/start   -> car generates 6-digit code + pollToken (5 min TTL)
//   POST /api/auth/qr/approve -> phone approves code with account identity
//   POST /api/auth/qr/poll    -> car polls & receives HttpOnly session cookie
//   GET  /api/auth/me         -> current paired session + quota status
//   POST /api/auth/logout     -> revokes session cookie
import { createLogger } from '../src/lib/logger.js';
import {
  approveQrSession,
  createDirectSession,
  createQrSession,
  deleteAccountData,
  deleteSessionByToken,
  getSearchQuotaStatus,
  pollQrSession
} from '../src/lib/store.js';
import {
  buildSessionCookie,
  checkRateLimit,
  getClientIpHash,
  getRequestSession,
  parseCookies,
  SESSION_COOKIE
} from '../src/lib/http.js';
import { FREE_DAILY_SEARCHES, PRO_DAILY_SEARCHES } from './config.js';

const log = createLogger('auth');

export async function handleQrStart(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const ipHash = getClientIpHash(req);
  if (!checkRateLimit(`qrstart:${ipHash}`, { max: 15, windowMs: 10 * 60 * 1000 }).allowed) {
    return res.status(429).json({ error: 'ขอรหัส QR บ่อยเกินไป รอสักครู่แล้วลองใหม่' });
  }
  const session = createQrSession();
  log.info('QR pairing started', { code: session.code });
  res.status(201).json({
    code: session.code,
    pollToken: session.pollToken,
    expiresAt: session.expiresAt,
    pairPath: `/pair?code=${session.code}`
  });
}

export async function handleQrApprove(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = req.body || {};
  const existingSession = getRequestSession(req);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const accountId = existingSession?.accountId || (email ? `email:${email}` : '');
  const accountName = existingSession?.accountName || (typeof body.name === 'string' && body.name.trim()) || email || 'เจ้าของรถ BlipPlay';
  const deviceLabel = typeof body.deviceLabel === 'string' && body.deviceLabel.trim() ? body.deviceLabel.trim() : 'จอรถ BlipPlay';

  if (!accountId) {
    return res.status(400).json({ error: 'กรุณากรอกอีเมลของคุณเพื่อผูกบัญชีซิงก์', code: 'ACCOUNT_REQUIRED' });
  }

  const result = approveQrSession({ code: body.code, accountId, accountName, deviceLabel });
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }

  // Also ensure the approving phone has a durable session cookie so it can manage synced channels
  if (!existingSession) {
    const phoneSession = createDirectSession({ accountId, accountName, deviceLabel: 'มือถือ Companion', deviceType: 'phone' });
    res.setHeader('Set-Cookie', buildSessionCookie(phoneSession.sessionToken, req));
  }

  log.info('QR pairing approved', { code: result.code, accountId });
  res.status(200).json({ ok: true, accountId, accountName: result.accountName });
}

export async function handleQrPoll(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const pollToken = req.body?.pollToken || '';
  if (!pollToken) return res.status(400).json({ error: 'pollToken is required' });

  const result = pollQrSession(pollToken);
  if (result.status === 'not_found') return res.status(404).json({ status: 'not_found' });
  if (result.status === 'expired') return res.status(410).json({ status: 'expired', error: 'รหัส QR หมดอายุแล้ว' });
  if (result.status === 'claimed' && result.sessionToken) {
    res.setHeader('Set-Cookie', buildSessionCookie(result.sessionToken, req));
    log.info('Car session claimed via QR', { accountId: result.accountId });
    return res.status(200).json({
      status: 'claimed',
      user: { accountId: result.accountId, name: result.accountName }
    });
  }
  res.status(200).json({ status: result.status });
}

export async function handleAuthMe(req, res) {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE];
  const session = getRequestSession(req);
  if (session && rawToken) {
    // Refresh 90-day sliding cookie so returning drivers never have to re-login
    res.setHeader('Set-Cookie', buildSessionCookie(rawToken, req));
  }
  const isPro = session && ['pro_trial', 'pro_monthly', 'pro_yearly', 'founding'].includes(session.plan);
  const limit = isPro ? PRO_DAILY_SEARCHES : FREE_DAILY_SEARCHES;
  const subjectKey = session ? `user:${session.accountId}` : `ip:${getClientIpHash(req)}`;
  const quota = getSearchQuotaStatus(subjectKey, limit);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    authenticated: Boolean(session),
    user: session
      ? {
          accountId: session.accountId,
          name: session.accountName,
          deviceLabel: session.deviceLabel,
          plan: session.plan
        }
      : null,
    isPro: Boolean(isPro),
    quota
  });
}

export async function handleAuthLogout(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const cookies = parseCookies(req);
  deleteSessionByToken(cookies[SESSION_COOKIE]);
  res.setHeader('Set-Cookie', buildSessionCookie('', req, { clear: true }));
  log.info('Session logged out');
  res.status(200).json({ ok: true });
}

export async function handleAccountDelete(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const session = getRequestSession(req);
  if (session?.accountId) {
    deleteAccountData(session.accountId);
    log.info('Account data deleted per PDPA request', { accountId: session.accountId });
  }
  res.setHeader('Set-Cookie', buildSessionCookie('', req, { clear: true }));
  res.status(200).json({ ok: true });
}
