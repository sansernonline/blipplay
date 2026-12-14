// GET / PUT /api/sync/state — cloud sync of pinned apps, channels & settings across phone and car.
import { createLogger } from '../src/lib/logger.js';
import { getRequestSession } from '../src/lib/http.js';
import { getUserState, saveUserState } from '../src/lib/store.js';
import { rejectWhenPhoneOff } from '../src/lib/phase.js';

const log = createLogger('sync');

export default async function handler(req, res) {
  if (rejectWhenPhoneOff(res)) return; // also covers hosts that route api/*.js directly (Vercel)
  const session = getRequestSession(req);
  if (!session) {
    res.status(401).json({ error: 'กรุณาเชื่อมต่อบัญชีก่อนใช้งานซิงก์', code: 'UNAUTHORIZED' });
    return;
  }

  if (req.method === 'GET') {
    const state = getUserState(session.accountId);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ ok: true, accountId: session.accountId, plan: session.plan, ...state });
    return;
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    const body = req.body || {};
    // Strip raw personal API key before persisting to unencrypted JSON sync store
    const safeSettings = body.settings && typeof body.settings === 'object'
      ? { ...body.settings, ytApiKey: undefined }
      : undefined;
    const saved = saveUserState(session.accountId, {
      apps: Array.isArray(body.apps) ? body.apps.slice(0, 100) : undefined,
      items: Array.isArray(body.items) ? body.items.slice(0, 500) : undefined,
      settings: safeSettings
    });
    log.info('Cloud sync saved', {
      accountId: session.accountId,
      items: Array.isArray(saved.items) ? saved.items.length : 0
    });
    res.status(200).json({ ok: true, updatedAt: saved.updatedAt });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}
