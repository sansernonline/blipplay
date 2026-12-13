// Optional alert webhook notifier (Discord / Slack / Telegram / custom JSON).
// Never throws and never blocks API responses.
import { createLogger } from './logger.js';

const log = createLogger('notify');

export async function sendAlert(title, lines = []) {
  const url = (process.env.ALERT_WEBHOOK_URL || '').trim();
  if (!url) return false;
  const text = [`[BlipPlay] ${title}`, ...lines].join('\n');
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Compatible with Discord ("content"), Slack ("text"), and generic webhooks
      body: JSON.stringify({ content: text, text }),
      signal: AbortSignal.timeout(4000)
    });
    if (!res.ok) log.warn('Alert webhook non-2xx', { status: res.status });
    return res.ok;
  } catch (err) {
    log.warn('Alert webhook failed', { error: err.message });
    return false;
  }
}
