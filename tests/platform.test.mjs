import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Isolate storage & silence stdout logs before importing server/store
const tempDataDir = mkdtempSync(join(tmpdir(), 'blipplay-test-'));
process.env.DATA_DIR = tempDataDir;
process.env.LOG_SILENT = '1';
process.env.ADMIN_TOKEN = 'test-admin-secret-123';
process.env.YOUTUBE_API_KEY = 'AIzaFakeTestKeyForStatusCheckOnly';
process.env.GOOGLE_CLIENT_ID = '12345-test.apps.googleusercontent.com';
// These checks cover the phone system (QR pairing, sessions, sync), which is off in phase 1 and kept for phase 2
process.env.BLIPPLAY_PHASE = '2';

const { createLogger, formatLogLine, redactObject, resolveLogDir, sanitizeValue } = await import('../src/lib/logger.js');
const { parseB2Region, signS3Request } = await import('../src/lib/b2-s3.js');
const {
  createTicket,
  flushStoreToRemote,
  getStorageStatus,
  getUserState,
  initStore,
  listTickets,
  resetStoreCacheForTests,
  saveUserState
} = await import('../src/lib/store.js');
const { createAppServer } = await import('../server.js');

// 1. Logger unit tests (logging-standards)
{
  assert.equal(sanitizeValue('hello\r\nfake=1\tline'), 'hello fake=1 line');

  const redacted = redactObject({
    user: 'alice',
    apiKey: 'secret-123',
    nested: { refreshToken: 'tok-xyz', password: 'pw', safe: 'ok' }
  });
  assert.equal(redacted.apiKey, '***');
  assert.equal(redacted.nested.refreshToken, '***');
  assert.equal(redacted.nested.password, '***');
  assert.equal(redacted.nested.safe, 'ok');

  const line = formatLogLine({
    level: 'WARN',
    cid: 'req12345',
    source: 'api.test',
    message: 'Check line\ninjection',
    ctx: { token: 'should-hide', status: 429 },
    date: new Date('2026-04-19T03:00:00.123Z')
  });
  assert.match(line, /^2026-04-19 10:00:00\.123 \+07:00 {2}WARN {3}\[req12345\] api\.test {2}Check line injection {2}token=\*\*\* status=429$/);
  assert.equal(line.includes('should-hide'), false);

  // Daily log file writing (app-YYYYMMDD.log + error-YYYYMMDD.log)
  const testLogDir = join(tempDataDir, 'dev-logs');
  const prevLogDir = process.env.LOG_DIR;
  process.env.LOG_DIR = testLogDir;
  assert.equal(resolveLogDir(), testLogDir);
  const fileLog = createLogger('test-file-log');
  fileLog.info('hello file log', { apiKey: 'hidden-123' });
  fileLog.error('boom error log', { code: 500 });
  const fsSync = await import('node:fs');
  const files = fsSync.readdirSync(testLogDir);
  const appLogName = files.find((f) => /^app-\d{8}\.log$/.test(f));
  const errLogName = files.find((f) => /^error-\d{8}\.log$/.test(f));
  assert.ok(appLogName, 'app daily log file created');
  assert.ok(errLogName, 'error daily log file created');
  const appBody = fsSync.readFileSync(join(testLogDir, appLogName), 'utf8');
  assert.ok(appBody.includes('hello file log') && !appBody.includes('hidden-123'));
  if (prevLogDir === undefined) delete process.env.LOG_DIR;
  else process.env.LOG_DIR = prevLogDir;
}

// 2. Start HTTP server on ephemeral port for full integration tests
const server = createAppServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

async function reqJson(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { res, json, text };
}

try {
  // Health check & Correlation ID header
  {
    const { res, json } = await reqJson('/api/health');
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.name, 'BlipPlay');
    assert.match(json.version, /^\d+\.\d+\.\d+/, 'health reports the package.json version');
    assert.ok(res.headers.get('x-request-id'));
  }

  // Clean HTML pages
  for (const page of ['/', '/pair', '/admin', '/legal']) {
    const res = await fetch(baseUrl + page);
    assert.equal(res.status, 200, `${page} should return 200`);
    assert.match(res.headers.get('content-type') || '', /text\/html/);
  }

  // Public config reports capability booleans without leaking secrets
  {
    const { res, json } = await reqJson('/api/config');
    assert.equal(res.status, 200);
    assert.equal(json.hasYoutubeKey, true);
    assert.equal(json.hasGoogleClientId, true);
    assert.equal(json.googleClientId, '12345-test.apps.googleusercontent.com');
    assert.equal(JSON.stringify(json).includes('AIzaFakeTestKeyForStatusCheckOnly'), false);
  }

  // Feedback / Error Ticket creation + secret redaction
  let createdTicketId = '';
  {
    const { res, json } = await reqJson('/api/tickets', {
      method: 'POST',
      body: {
        category: 'video_error',
        message: 'YouTube stream froze on Tesla browser',
        carModel: 'Tesla Model Y',
        contactEmail: 'driver@example.com',
        diagnostics: {
          appSection: 'youtube',
          lastRequestId: 'cid999',
          apiKey: 'must-be-redacted'
        }
      }
    });
    assert.equal(res.status, 201);
    assert.equal(json.ok, true);
    assert.match(json.ticketCode, /^BP-\d{6}-[A-Z0-9]{4}$/);
    createdTicketId = json.ticketCode;
  }

  // Telemetry batch ingestion
  {
    const { res, json } = await reqJson('/api/telemetry/batch', {
      method: 'POST',
      body: {
        deviceHash: 'dev_test_001',
        events: [
          { eventType: 'usage', eventName: 'app_switch', appSection: 'tv', metadata: { from: 'home' } },
          { eventType: 'client_error', eventName: 'hls_fatal', appSection: 'tv', metadata: { code: 500 } }
        ]
      }
    });
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.accepted, 2);
  }

  // QR Pairing -> Durable Session Cookie -> Cloud Sync -> Logout
  {
    const started = await reqJson('/api/auth/qr/start', { method: 'POST', body: {} });
    assert.equal(started.res.status, 201);
    assert.match(started.json.code, /^\d{6}$/);
    assert.ok(started.json.pollToken);

    const pending = await reqJson('/api/auth/qr/poll', {
      method: 'POST',
      body: { pollToken: started.json.pollToken }
    });
    assert.equal(pending.res.status, 200);
    assert.equal(pending.json.status, 'pending');

    const approved = await reqJson('/api/auth/qr/approve', {
      method: 'POST',
      body: { code: started.json.code, email: 'Owner@Example.com', name: 'Owner EV', deviceLabel: 'Model 3' }
    });
    assert.equal(approved.res.status, 200);
    assert.equal(approved.json.ok, true);

    const claimed = await reqJson('/api/auth/qr/poll', {
      method: 'POST',
      body: { pollToken: started.json.pollToken }
    });
    assert.equal(claimed.res.status, 200);
    assert.equal(claimed.json.status, 'claimed');
    const setCookie = claimed.res.headers.get('set-cookie') || '';
    assert.match(setCookie, /blipplay_sid=/);
    assert.match(setCookie, /HttpOnly/i);
    const cookieHeader = setCookie.split(';')[0];

    const me = await reqJson('/api/auth/me', { headers: { Cookie: cookieHeader } });
    assert.equal(me.res.status, 200);
    assert.equal(me.json.authenticated, true);
    assert.equal(me.json.user.accountId, 'email:owner@example.com');
    assert.equal(me.json.isPro, true);

    const putSync = await reqJson('/api/sync/state', {
      method: 'PUT',
      headers: { Cookie: cookieHeader },
      body: {
        items: [{ id: 'ch1', name: 'Thai PBS', url: 'https://example.com/live.m3u8', type: 'hls' }],
        settings: { theme: 'dark', ytApiKey: 'should-not-persist' }
      }
    });
    assert.equal(putSync.res.status, 200);
    assert.equal(putSync.json.ok, true);

    const getSync = await reqJson('/api/sync/state', { headers: { Cookie: cookieHeader } });
    assert.equal(getSync.res.status, 200);
    assert.equal(getSync.json.items.length, 1);
    assert.equal(getSync.json.items[0].name, 'Thai PBS');
    assert.equal(getSync.json.settings.ytApiKey, undefined);

    const logout = await reqJson('/api/auth/logout', { method: 'POST', headers: { Cookie: cookieHeader } });
    assert.equal(logout.res.status, 200);

    const meAfter = await reqJson('/api/auth/me', { headers: { Cookie: cookieHeader } });
    assert.equal(meAfter.json.authenticated, false);
  }

  // Admin overview & ticket status update
  {
    const unauth = await reqJson('/api/admin/overview');
    assert.equal(unauth.res.status, 401);

    const authHeaders = { 'X-Admin-Token': 'test-admin-secret-123' };
    const ov = await reqJson('/api/admin/overview', { headers: authHeaders });
    assert.equal(ov.res.status, 200);
    assert.equal(ov.json.ok, true);
    assert.ok(ov.json.dau24h >= 1);
    assert.ok(ov.json.errorTotal24h >= 1);
    assert.ok(ov.json.openTickets >= 1);

    const list = await reqJson('/api/admin/tickets', { headers: authHeaders });
    assert.equal(list.res.status, 200);
    const ticket = list.json.tickets.find((t) => t.ticketCode === createdTicketId);
    assert.ok(ticket);
    assert.equal(ticket.diagnostics.apiKey, '***');

    const patch = await reqJson('/api/admin/tickets', {
      method: 'PATCH',
      headers: authHeaders,
      body: { id: ticket.id, status: 'resolved' }
    });
    assert.equal(patch.res.status, 200);
    assert.equal(patch.json.ticket.status, 'resolved');
  }

  // Proxy SSRF defense
  {
    const r1 = await reqJson('/api/proxy?url=' + encodeURIComponent('http://127.0.0.1:8080/internal'));
    assert.equal(r1.res.status, 400);
    const r2 = await reqJson('/api/proxy?url=' + encodeURIComponent('http://169.254.169.254/latest/meta-data/'));
    assert.equal(r2.res.status, 400);
  }

  // Backblaze B2 S3 SigV4 signing + Render Free wipe-and-hydrate persistence round-trip
  {
    assert.equal(parseB2Region('https://s3.us-east-005.backblazeb2.com'), 'us-east-005');
    assert.equal(parseB2Region('https://s3.eu-central-003.backblazeb2.com'), 'eu-central-003');

    assert.throws(() => signS3Request({
      method: 'GET',
      endpoint: 'http://s3.us-east-005.backblazeb2.com',
      region: 'us-east-005',
      bucket: 'my-bucket',
      objectKey: 'blipplay/blipplay-store.json',
      keyId: 'kid',
      appKey: 'secret'
    }), /HTTPS/);

    const signed = signS3Request({
      method: 'PUT',
      endpoint: 'https://s3.us-east-005.backblazeb2.com',
      region: 'us-east-005',
      bucket: 'my-bucket',
      objectKey: 'blipplay/blipplay-store.json',
      keyId: '005testkeyid',
      appKey: 'K005testsecret',
      body: '{"ok":true}',
      contentType: 'application/json; charset=utf-8',
      now: new Date('2026-12-13T01:00:00.000Z')
    });
    assert.equal(signed.url, 'https://s3.us-east-005.backblazeb2.com/my-bucket/blipplay/blipplay-store.json');
    assert.match(signed.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=005testkeyid\/20261213\/us-east-005\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
    assert.equal(signed.headers['x-amz-tagging'], undefined);

    // Mock S3-compatible Backblaze B2 server on localhost
    const objects = new Map();
    const seenAuth = [];
    const mockB2 = createServer((req, res) => {
      seenAuth.push({ method: req.method, url: req.url, auth: req.headers.authorization || '' });
      if (req.method === 'GET') {
        if (!objects.has(req.url)) {
          res.writeHead(404).end('NoSuchKey');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(objects.get(req.url));
        return;
      }
      if (req.method === 'PUT') {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          objects.set(req.url, Buffer.concat(chunks).toString('utf8'));
          res.writeHead(200).end();
        });
        return;
      }
      res.writeHead(405).end();
    });
    await new Promise((resolve) => mockB2.listen(0, '127.0.0.1', resolve));
    const b2Port = mockB2.address().port;

    const b2DataDir = mkdtempSync(join(tmpdir(), 'blipplay-b2-'));
    const prevEnv = {
      DATA_DIR: process.env.DATA_DIR,
      B2_ENDPOINT: process.env.B2_ENDPOINT,
      B2_BUCKET: process.env.B2_BUCKET,
      B2_KEY_ID: process.env.B2_KEY_ID,
      B2_APPLICATION_KEY: process.env.B2_APPLICATION_KEY,
      B2_KEY_PREFIX: process.env.B2_KEY_PREFIX,
      B2_ALLOW_INSECURE_LOCAL: process.env.B2_ALLOW_INSECURE_LOCAL,
      B2_SYNC_DEBOUNCE_MS: process.env.B2_SYNC_DEBOUNCE_MS
    };

    try {
      process.env.DATA_DIR = b2DataDir;
      process.env.B2_ENDPOINT = `http://127.0.0.1:${b2Port}`;
      process.env.B2_BUCKET = 'blipplay-private';
      process.env.B2_KEY_ID = '005scopedkey';
      process.env.B2_APPLICATION_KEY = 'K005scopedsecret';
      process.env.B2_KEY_PREFIX = 'blipplay/';
      process.env.B2_ALLOW_INSECURE_LOCAL = '1';
      process.env.B2_SYNC_DEBOUNCE_MS = '5000';
      resetStoreCacheForTests();

      // 1. Cold start with empty bucket -> 404 handled cleanly
      const firstInit = await initStore();
      assert.equal(firstInit.mode, 'backblaze-b2');
      assert.equal(firstInit.hydrated, false);

      // 2. Write ticket & synced user channels -> flush to Backblaze B2
      createTicket({ category: 'feature', message: 'Persist me in B2' });
      saveUserState('email:b2@example.com', {
        items: [{ id: 'b2_1', name: 'Channel B2', url: 'https://example.com/live.m3u8', type: 'hls' }]
      });
      const flushRes = await flushStoreToRemote();
      assert.equal(flushRes.ok, true);
      assert.ok(objects.has('/blipplay-private/blipplay/blipplay-store.json'));
      assert.ok(seenAuth.some((r) => r.method === 'PUT' && r.auth.startsWith('AWS4-HMAC-SHA256 Credential=005scopedkey/')));

      // 3. Simulate Render Free filesystem wipe & cold restart
      rmSync(b2DataDir, { recursive: true, force: true });
      resetStoreCacheForTests();
      const secondInit = await initStore();
      assert.equal(secondInit.mode, 'backblaze-b2');
      assert.equal(secondInit.hydrated, true);

      // 4. Verify data survived the Render wipe!
      assert.equal(listTickets().length, 1);
      assert.equal(listTickets()[0].message, 'Persist me in B2');
      assert.equal(getUserState('email:b2@example.com').items[0].name, 'Channel B2');

      const status = getStorageStatus();
      assert.equal(status.mode, 'backblaze-b2');
      assert.equal(status.bucket, 'blipplay-private');
      assert.ok(status.lastSyncedAt);
      assert.equal(status.lastError, null);
    } finally {
      mockB2.close();
      rmSync(b2DataDir, { recursive: true, force: true });
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      resetStoreCacheForTests();
    }
  }

  console.log('platform tests passed');
} finally {
  server.close();
  rmSync(tempDataDir, { recursive: true, force: true });
}
