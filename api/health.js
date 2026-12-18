// Health check endpoint for Render & UptimeRobot monitoring.
import { readFileSync } from 'node:fs';
import { getStorageStatus } from '../src/lib/store.js';
import { getStreamStats } from '../src/lib/stream-bridge.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
// Render sets RENDER_GIT_COMMIT, so after a deploy /api/health shows which commit is live.

export default function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    name: 'BlipPlay',
    version,
    commit: (process.env.RENDER_GIT_COMMIT || '').slice(0, 7) || null,
    uptimeSec: Math.floor(process.uptime()),
    storage: getStorageStatus(),
    stream: getStreamStats(),
    timestamp: new Date().toISOString()
  });
}
