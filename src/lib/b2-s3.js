// Zero-dependency Backblaze B2 S3-compatible client (AWS Signature V4, HTTPS only).
// Uses Node built-in crypto + fetch; supports GET/PUT JSON objects under a scoped prefix.
// Never sends unsupported B2 S3 headers (no per-object ACL, no x-amz-tagging).
import { createHash, createHmac } from 'node:crypto';
import { createLogger } from './logger.js';

const log = createLogger('b2');
const REQUEST_TIMEOUT_MS = 10000;

function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

function hmac(key, data) {
  return createHmac('sha256', key).update(data).digest();
}

function encodeS3Path(key) {
  return key.split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

/** Extract Backblaze B2 region from endpoint like https://s3.us-east-005.backblazeb2.com */
export function parseB2Region(endpoint, explicitRegion = '') {
  if (explicitRegion && explicitRegion.trim()) return explicitRegion.trim();
  try {
    const host = new URL(endpoint).hostname;
    const match = host.match(/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/i);
    if (match) return match[1];
  } catch {
    // fallback below
  }
  return 'us-east-005';
}

export function getB2Config() {
  const endpoint = (process.env.B2_ENDPOINT || '').trim().replace(/\/+$/, '');
  const bucket = (process.env.B2_BUCKET || '').trim();
  const keyId = (process.env.B2_KEY_ID || '').trim();
  const appKey = (process.env.B2_APPLICATION_KEY || '').trim();
  const rawPrefix = (process.env.B2_KEY_PREFIX || 'blipplay/').trim().replace(/^\/+/, '');
  const prefix = rawPrefix ? (rawPrefix.endsWith('/') ? rawPrefix : `${rawPrefix}/`) : 'blipplay/';
  const objectName = (process.env.B2_STORE_FILE || 'blipplay-store.json').trim().replace(/^\/+/, '');

  const configured = Boolean(endpoint && bucket && keyId && appKey);
  return {
    configured,
    endpoint,
    region: parseB2Region(endpoint, process.env.B2_REGION || ''),
    bucket,
    keyId,
    appKey,
    prefix,
    objectKey: `${prefix}${objectName}`
  };
}

export function isB2Configured() {
  return getB2Config().configured;
}

/** Build AWS Signature V4 signed headers for a path-style S3 GET or PUT request. */
export function signS3Request({ method, endpoint, region, bucket, objectKey, keyId, appKey, body = '', contentType = '', now = new Date() }) {
  const baseUrl = new URL(endpoint);
  const allowInsecureLocal = process.env.B2_ALLOW_INSECURE_LOCAL === '1'
    && (baseUrl.hostname === '127.0.0.1' || baseUrl.hostname === 'localhost');
  if (baseUrl.protocol !== 'https:' && !allowInsecureLocal) {
    throw new Error('Backblaze B2 endpoint must use HTTPS');
  }

  const canonicalUri = `/${encodeURIComponent(bucket)}/${encodeS3Path(objectKey)}`;
  const targetUrl = `${baseUrl.origin}${canonicalUri}`;

  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const dateStamp = iso.slice(0, 8);
  const payloadHash = sha256Hex(body);

  const headerMap = {
    host: baseUrl.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': iso
  };
  if (contentType) headerMap['content-type'] = contentType;

  const sortedNames = Object.keys(headerMap).sort();
  const canonicalHeaders = sortedNames.map((k) => `${k}:${headerMap[k]}\n`).join('');
  const signedHeaders = sortedNames.join(';');

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    iso,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join('\n');

  const kDate = hmac(`AWS4${appKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const headers = {
    'x-amz-date': iso,
    'x-amz-content-sha256': payloadHash,
    Authorization: `AWS4-HMAC-SHA256 Credential=${keyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
  };
  if (contentType) headers['content-type'] = contentType;

  return { url: targetUrl, headers };
}

export async function b2GetJson(config = getB2Config()) {
  if (!config.configured) return { ok: false, notConfigured: true };
  const signed = signS3Request({
    method: 'GET',
    endpoint: config.endpoint,
    region: config.region,
    bucket: config.bucket,
    objectKey: config.objectKey,
    keyId: config.keyId,
    appKey: config.appKey
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(signed.url, { method: 'GET', headers: signed.headers, signal: controller.signal });
    if (res.status === 404) {
      return { ok: true, notFound: true, data: null };
    }
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 200);
      log.warn('B2 GET failed', { status: res.status, bucket: config.bucket, key: config.objectKey });
      return { ok: false, status: res.status, error: detail || `HTTP ${res.status}` };
    }
    const text = await res.text();
    return { ok: true, data: JSON.parse(text) };
  } catch (err) {
    log.error('B2 GET request error', err);
    return { ok: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

export async function b2PutJson(data, config = getB2Config()) {
  if (!config.configured) return { ok: false, notConfigured: true };
  const body = JSON.stringify(data);
  const signed = signS3Request({
    method: 'PUT',
    endpoint: config.endpoint,
    region: config.region,
    bucket: config.bucket,
    objectKey: config.objectKey,
    keyId: config.keyId,
    appKey: config.appKey,
    body,
    contentType: 'application/json; charset=utf-8'
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(signed.url, { method: 'PUT', headers: signed.headers, body, signal: controller.signal });
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 200);
      log.warn('B2 PUT failed', { status: res.status, bucket: config.bucket, key: config.objectKey });
      return { ok: false, status: res.status, error: detail || `HTTP ${res.status}` };
    }
    return { ok: true, bytes: Buffer.byteLength(body, 'utf8') };
  } catch (err) {
    log.error('B2 PUT request error', err);
    return { ok: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}
