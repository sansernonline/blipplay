// POST /api/tickets — user feedback & in-car error ticket intake.
import { createLogger, getCorrelationId } from '../src/lib/logger.js';
import { createTicket } from '../src/lib/store.js';
import { checkRateLimit, getClientIpHash, getRequestSession } from '../src/lib/http.js';
import { sendAlert } from '../src/lib/notify.js';

const log = createLogger('tickets');
const ALLOWED_CATEGORIES = new Set([
  'play_error', 'av_error', 'tv_error', 'search_error', 'feature',
  'video_error', 'auth_sync', 'other'
]);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const ipHash = getClientIpHash(req);
  const rl = checkRateLimit(`tickets:${ipHash}`, { max: 8, windowMs: 60 * 60 * 1000 });
  if (!rl.allowed) {
    res.status(429).json({ error: 'ส่งแจ้งปัญหาถี่เกินไป ลองใหม่อีกครั้งภายหลัง', code: 'RATE_LIMITED' });
    return;
  }

  const body = req.body || {};
  const category = ALLOWED_CATEGORIES.has(body.category) ? body.category : 'other';
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const contact = typeof body.contact === 'string' ? body.contact.trim() : '';
  const deviceHash = typeof body.deviceHash === 'string' ? body.deviceHash : ipHash;
  const session = getRequestSession(req);
  const requestId = typeof body.lastRequestId === 'string' && body.lastRequestId.trim()
    ? body.lastRequestId.trim()
    : getCorrelationId();

  const ticket = createTicket({
    category,
    message,
    contact,
    deviceHash,
    userId: session?.accountId || null,
    requestId,
    diagnostics: body.diagnostics && typeof body.diagnostics === 'object' ? body.diagnostics : {}
  });

  log.info('Ticket created', {
    ticketCode: ticket.ticketCode,
    category: ticket.category,
    userId: ticket.userId || 'guest',
    reqRef: ticket.requestId
  });

  // Fire-and-forget webhook notification
  sendAlert(`Ticket ใหม่ ${ticket.ticketCode} (${ticket.category})`, [
    ticket.message ? `รายละเอียด: ${ticket.message}` : 'รายละเอียด: (ไม่ได้พิมพ์ข้อความ)',
    ticket.contact ? `ติดต่อกลับ: ${ticket.contact}` : '',
    `Request ID: ${ticket.requestId || '-'}`
  ].filter(Boolean));

  res.status(201).json({
    ok: true,
    ticketCode: ticket.ticketCode,
    status: ticket.status,
    createdAt: ticket.createdAt
  });
}
