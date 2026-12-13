// POST /api/telemetry/batch — collects client errors & usage events safely.
import { createLogger, getCorrelationId } from '../src/lib/logger.js';
import { countRecentErrors, recordTelemetryBatch } from '../src/lib/store.js';
import { checkRateLimit, getClientIpHash, getRequestSession } from '../src/lib/http.js';
import { sendAlert } from '../src/lib/notify.js';

const log = createLogger('telemetry');
let lastErrorAlertAt = 0;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const ipHash = getClientIpHash(req);
  const rl = checkRateLimit(`telemetry:${ipHash}`, { max: 30, windowMs: 60 * 1000 });
  if (!rl.allowed) {
    res.status(429).json({ error: 'Telemetry rate limit exceeded', code: 'RATE_LIMITED' });
    return;
  }

  const body = req.body || {};
  const events = Array.isArray(body.events) ? body.events : [];
  if (!events.length) {
    res.status(400).json({ error: 'events array is required', code: 'BAD_REQUEST' });
    return;
  }

  const session = getRequestSession(req);
  const deviceHash = typeof body.deviceHash === 'string' && body.deviceHash ? body.deviceHash : ipHash;
  const accepted = recordTelemetryBatch(events, {
    deviceHash,
    userId: session?.accountId || null,
    requestId: getCorrelationId()
  });

  // Mirror client errors into structured server logs so they are grep-able in Render logs
  for (const ev of events.slice(0, 20)) {
    if (ev.eventType === 'client_error') {
      log.error('Client error reported', {
        eventName: ev.eventName || 'client_error',
        appSection: ev.appSection || 'unknown',
        device: deviceHash.slice(0, 8),
        detail: ev.payload?.message || ev.payload?.code || ''
      });
    }
  }

  // Burst alert: >= 5 errors in 5 minutes (throttled to once every 10 min)
  const recentErrors = countRecentErrors(5 * 60 * 1000);
  if (recentErrors >= 5 && Date.now() - lastErrorAlertAt > 10 * 60 * 1000) {
    lastErrorAlertAt = Date.now();
    sendAlert(`ตรวจพบ Error สะสม ${recentErrors} ครั้งใน 5 นาที`, [
      `ล่าสุด: ${events.find((e) => e.eventType === 'client_error')?.eventName || 'unknown'}`,
      `เปิดดูรายละเอียดที่ /admin`
    ]);
  }

  res.status(200).json({ ok: true, accepted });
}
