// Admin overview, tickets, TV channel health & member plan API.
// Protected by ADMIN_TOKEN env var (sent via X-Admin-Token header).
import { createLogger } from '../src/lib/logger.js';
import { getAdminMembers, getAdminOverview, listTickets, updateTicketStatus } from '../src/lib/store.js';
import { THAI_FREE_TV_CHANNELS } from '../public/js/apps/default-config.js';

const log = createLogger('admin');
const VALID_STATUSES = new Set(['open', 'in_progress', 'resolved', 'closed']);

// In-memory channel health cache (populated on demand via POST /api/admin/channels)
const channelHealth = new Map();

function isAuthorized(req) {
  const expected = (process.env.ADMIN_TOKEN || '').trim();
  if (!expected) {
    const host = (req.headers?.host || '').split(':')[0];
    return host === 'localhost' || host === '127.0.0.1';
  }
  const provided = (req.headers?.['x-admin-token'] || '').trim();
  return provided === expected;
}

export async function handleAdminOverview(req, res) {
  if (!isAuthorized(req)) {
    res.status(401).json({ error: 'ต้องระบุรหัสผ่านผู้ดูแล (ADMIN_TOKEN)', code: 'UNAUTHORIZED' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ ok: true, ...getAdminOverview() });
}

export async function handleAdminTickets(req, res) {
  if (!isAuthorized(req)) {
    res.status(401).json({ error: 'ต้องระบุรหัสผ่านผู้ดูแล (ADMIN_TOKEN)', code: 'UNAUTHORIZED' });
    return;
  }

  if (req.method === 'GET') {
    const tickets = listTickets({
      status: req.query?.status || '',
      category: req.query?.category || ''
    });
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ ok: true, tickets });
    return;
  }

  if (req.method === 'PATCH' || req.method === 'POST') {
    const { id, ticketCode, status, adminReply } = req.body || {};
    if (!VALID_STATUSES.has(status)) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    const updated = updateTicketStatus(id || ticketCode, status, adminReply);
    if (!updated) {
      res.status(404).json({ error: 'ไม่พบ Ticket นี้' });
      return;
    }
    log.info('Ticket status updated', { ticketCode: updated.ticketCode, status: updated.status });
    res.status(200).json({ ok: true, ticket: updated });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

export async function handleAdminMembers(req, res) {
  if (!isAuthorized(req)) {
    res.status(401).json({ error: 'ต้องระบุรหัสผ่านผู้ดูแล (ADMIN_TOKEN)', code: 'UNAUTHORIZED' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ ok: true, ...getAdminMembers() });
}

async function probeStream(url) {
  const started = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 3500);
  try {
    const resp = await fetch(url, { method: 'HEAD', signal: ac.signal });
    const ms = Date.now() - started;
    if (resp.ok) {
      const acao = resp.headers.get('access-control-allow-origin') || '';
      return { status: acao === '*' ? 'ok' : 'proxy', httpStatus: resp.status, ms, checkedAt: new Date().toISOString() };
    }
    return { status: 'fail', httpStatus: resp.status, ms, checkedAt: new Date().toISOString() };
  } catch {
    return { status: 'fail', httpStatus: 0, ms: Date.now() - started, checkedAt: new Date().toISOString() };
  } finally {
    clearTimeout(timer);
  }
}

export async function handleAdminChannels(req, res) {
  if (!isAuthorized(req)) {
    res.status(401).json({ error: 'ต้องระบุรหัสผ่านผู้ดูแล (ADMIN_TOKEN)', code: 'UNAUTHORIZED' });
    return;
  }

  const recentTickets = listTickets({ category: 'tv_error', limit: 200 }).filter(
    (t) => Date.now() - Date.parse(t.createdAt) <= 7 * 86400 * 1000
  );

  if (req.method === 'POST') {
    const targetId = req.body?.id || '';
    const targets = targetId
      ? THAI_FREE_TV_CHANNELS.filter((c) => c.id === targetId)
      : THAI_FREE_TV_CHANNELS;
    await Promise.all(targets.map(async (ch) => {
      const result = await probeStream(ch.url);
      channelHealth.set(ch.id, result);
    }));
  }

  const channels = THAI_FREE_TV_CHANNELS.map((ch, idx) => {
    const probe = channelHealth.get(ch.id) || { status: 'unchecked', httpStatus: null, checkedAt: null };
    const reports7d = recentTickets.filter((t) =>
      String(t.message || '').toLowerCase().includes(ch.name.split(' ')[0].toLowerCase())
    ).length;
    const numMatch = ch.name.match(/\((\d+)\)/);
    return {
      id: ch.id,
      num: numMatch ? numMatch[1] : String(idx + 1),
      name: ch.name,
      group: ch.group,
      url: ch.url,
      status: probe.status,
      checkedAt: probe.checkedAt,
      reports7d
    };
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ ok: true, channels });
}
