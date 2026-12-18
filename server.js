// BlipPlay Node.js HTTP server: serves public/ static UI + all /api/* routes.
// Zero external runtime dependencies; includes Correlation ID (X-Request-Id) & structured logging.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import proxyHandler from './api/proxy.js';
import youtubeHandler from './api/youtube.js';
import radioHandler from './api/radio.js';
import videoSearchHandler from './api/video-search.js';
import configHandler from './api/config.js';
import healthHandler from './api/health.js';
import ticketsHandler from './api/tickets.js';
import telemetryHandler from './api/telemetry.js';
import syncHandler from './api/sync.js';
import { handleAdminChannels, handleAdminMembers, handleAdminOverview, handleAdminTickets } from './api/admin.js';
import {
  handleAccountDelete,
  handleAuthLogout,
  handleAuthMe,
  handleQrApprove,
  handleQrPoll,
  handleQrStart
} from './api/qr-pairing.js';
import { createLogger, newCorrelationId, resolveLogDir, runWithCorrelation } from './src/lib/logger.js';
import { flushStoreToRemote, getStorageStatus, initStore } from './src/lib/store.js';
import { PHONE_ENABLED, isPhonePath } from './src/lib/phase.js';
import { attachVideoWebSocket, cleanTempCacheDir, handleAudioStream, handleStreamPrepare, handleStreamPrewarm } from './src/lib/stream-bridge.js';

const ENV_FILE = fileURLToPath(new URL('./.env', import.meta.url));
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const log = createLogger('server');
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));
const MAX_JSON_BODY = 256 * 1024; // 256 KB

const API_ROUTES = {
  '/api/config': { methods: ['GET'], handler: configHandler },
  '/api/health': { methods: ['GET'], handler: healthHandler },
  '/api/youtube': { methods: ['GET'], handler: youtubeHandler },
  '/api/radio': { methods: ['GET'], handler: radioHandler },
  '/api/video-search': { methods: ['GET'], handler: videoSearchHandler },
  '/api/proxy': { methods: ['GET'], handler: proxyHandler },
  '/api/tickets': { methods: ['POST'], handler: ticketsHandler },
  '/api/telemetry/batch': { methods: ['POST'], handler: telemetryHandler },
  '/api/auth/qr/start': { methods: ['POST'], handler: handleQrStart },
  '/api/auth/qr/approve': { methods: ['POST'], handler: handleQrApprove },
  '/api/auth/qr/poll': { methods: ['POST'], handler: handleQrPoll },
  '/api/auth/me': { methods: ['GET'], handler: handleAuthMe },
  '/api/auth/logout': { methods: ['POST'], handler: handleAuthLogout },
  '/api/account/delete': { methods: ['POST'], handler: handleAccountDelete },
  '/api/sync/state': { methods: ['GET', 'PUT', 'POST'], handler: syncHandler },
  '/api/admin/overview': { methods: ['GET'], handler: handleAdminOverview },
  '/api/admin/tickets': { methods: ['GET', 'PATCH', 'POST'], handler: handleAdminTickets },
  '/api/admin/members': { methods: ['GET'], handler: handleAdminMembers },
  '/api/admin/channels': { methods: ['GET', 'POST'], handler: handleAdminChannels }
};

const CLEAN_PAGES = {
  '/': 'index.html',
  '/pair': 'pair.html',
  '/admin': 'admin.html',
  '/legal': 'legal.html'
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

const SECURITY_HEADERS = {
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff'
};

async function readJsonBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return {};
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_JSON_BODY) {
      const err = new Error('Payload too large');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Invalid JSON body');
    err.statusCode = 400;
    throw err;
  }
}

function withVercelHelpers(req, res, url) {
  req.query = Object.fromEntries(url.searchParams);
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
  };
  res.send = (body) => res.end(body);
}

async function serveStatic(pathname, res) {
  const mapped = CLEAN_PAGES[pathname];
  const relative = mapped || decodeURIComponent(pathname).replace(/^\/+/, '');
  const filePath = normalize(join(PUBLIC_DIR, relative));
  if (!filePath.startsWith(PUBLIC_DIR.endsWith(sep) ? PUBLIC_DIR : PUBLIC_DIR + sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('not a file');
    const body = await readFile(filePath);
    const ext = extname(filePath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': (ext === '.html' || ext === '.js' || ext === '.css') ? 'no-store' : 'public, max-age=3600'
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  }
}

export function createAppServer() {
  return createServer((req, res) => {
    const cid = newCorrelationId(req.headers['x-request-id']);
    runWithCorrelation(cid, async () => {
      const startedAt = Date.now();
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
      res.setHeader('X-Request-Id', cid);

      const url = new URL(req.url || '/', 'http://localhost');
      // Phase 1 has no phone system: its API routes and pages answer 404 as if they did not exist
      if (!PHONE_ENABLED && isPhonePath(url.pathname)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
        return;
      }
      if (url.pathname === '/api/stream/audio' && req.method === 'GET') {
        await handleAudioStream(req, res, url);
        return;
      }
      if (url.pathname === '/api/stream/prepare' && req.method === 'GET') {
        await handleStreamPrepare(req, res, url);
        return;
      }
      if (url.pathname === '/api/stream/prewarm' && req.method === 'POST') {
        try {
          req.body = await readJsonBody(req);
          await handleStreamPrewarm(req, res);
        } catch (err) {
          if (!res.headersSent) res.writeHead(err.statusCode || 400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: false, error: err.message }));
        }
        return;
      }
      const route = API_ROUTES[url.pathname];

      if (route) {
        if (!route.methods.includes(req.method)) {
          res.writeHead(405, { Allow: route.methods.join(', ') }).end();
          return;
        }
        withVercelHelpers(req, res, url);
        try {
          req.body = await readJsonBody(req);
          await route.handler(req, res);
          log.info('API request', { method: req.method, path: url.pathname, status: res.statusCode, ms: Date.now() - startedAt });
        } catch (err) {
          const code = err.statusCode || 500;
          if (code >= 500) log.error('API unhandled error', err);
          else log.warn('API client error', { path: url.pathname, status: code, error: err.message });
          if (!res.headersSent) res.status(code).json({ error: err.message });
        }
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }
      await serveStatic(url.pathname, res);
    });
  });
}

// Start listener only when executed directly (allows tests to import createAppServer cleanly)
const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1]);
if (isDirectRun) {
  await cleanTempCacheDir().catch(() => {});
  await initStore();
  const server = createAppServer();
  attachVideoWebSocket(server);
  server.listen(PORT, () => {
    const logDir = resolveLogDir();
    log.info('BlipPlay server started', {
      port: PORT,
      url: `http://localhost:${PORT}`,
      storage: getStorageStatus().mode,
      ...(logDir ? { logDir } : {})
    });
  });

  // Flush pending Backblaze B2 writes cleanly before Render Free sleeps or redeploys
  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info('Graceful shutdown requested', { signal });
    server.close();
    await cleanTempCacheDir().catch(() => {});
    await flushStoreToRemote().catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
