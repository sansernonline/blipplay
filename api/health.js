// Health check endpoint for Render & UptimeRobot monitoring.
import { getStorageStatus } from '../src/lib/store.js';

export default function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    name: 'BlipPlay',
    version: '2.0.0-mvp',
    uptimeSec: Math.floor(process.uptime()),
    storage: getStorageStatus(),
    timestamp: new Date().toISOString()
  });
}
