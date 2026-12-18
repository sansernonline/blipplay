// Structured logger following logging-standards:
// Format: YYYY-MM-DD HH:mm:ss.SSS +07:00  LEVEL  [cid] source  message  k=v
// Zero external dependencies; uses Node AsyncLocalStorage for per-request Correlation ID.
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const LEVELS = { TRACE: 10, DEBUG: 20, INFO: 30, WARN: 40, ERROR: 50, FATAL: 60 };
const SECRET_KEY_RE = /(password|passwd|pwd|token|secret|apikey|api_key|key|cookie|authorization|cvv|credit)/i;
const MAX_REDACT_DEPTH = 4;

const als = new AsyncLocalStorage();

function currentMinLevel() {
  const name = (process.env.LOG_LEVEL || 'INFO').toUpperCase();
  return LEVELS[name] ?? LEVELS.INFO;
}

/** Remove CR/LF/TAB to prevent log injection. */
export function sanitizeValue(value) {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim();
}

/** Recursively redact sensitive keys (depth <= 4) without mutating the input. */
export function redactObject(input, depth = 0) {
  if (input === null || input === undefined) return input;
  if (typeof input !== 'object') return typeof input === 'string' ? sanitizeValue(input) : input;
  if (depth >= MAX_REDACT_DEPTH) return '[max-depth]';
  if (Array.isArray(input)) return input.slice(0, 50).map((item) => redactObject(item, depth + 1));

  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (SECRET_KEY_RE.test(k)) {
      out[k] = '***';
    } else {
      out[k] = redactObject(v, depth + 1);
    }
  }
  return out;
}

/** Format timestamp with explicit +07:00 (Asia/Bangkok) offset for human comparison. */
export function formatTimestamp(date = new Date()) {
  const offsetMin = 7 * 60;
  const local = new Date(date.getTime() + offsetMin * 60 * 1000);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())} `
    + `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}.${pad(local.getUTCMilliseconds(), 3)} +07:00`;
}

function formatContext(ctx) {
  if (!ctx || typeof ctx !== 'object') return '';
  const safe = redactObject(ctx);
  const parts = [];
  for (const [k, v] of Object.entries(safe)) {
    if (v === undefined) continue;
    const raw = typeof v === 'object' ? JSON.stringify(v) : String(v);
    const cleaned = sanitizeValue(raw);
    parts.push(/\s/.test(cleaned) ? `${k}="${cleaned.replace(/"/g, '\\"')}"` : `${k}=${cleaned}`);
  }
  return parts.join(' ');
}

export function formatLogLine({ level, cid, source, message, ctx, err, date = new Date() }) {
  const lvl = String(level || 'INFO').toUpperCase().padEnd(5, ' ');
  const id = sanitizeValue(cid || getCorrelationId() || '------').slice(0, 12);
  const src = sanitizeValue(source || 'app');
  const msg = sanitizeValue(message || '');
  const kv = formatContext(ctx);
  let line = `${formatTimestamp(date)}  ${lvl}  [${id}] ${src}  ${msg}${kv ? '  ' + kv : ''}`;
  if (err && err.stack) {
    const stackLines = String(err.stack).split(/\r?\n/).slice(0, 6).map((s) => `    ${s}`).join('\n');
    line += `\n${stackLines}`;
  }
  return line;
}

let lastPrunedDay = '';

export function resolveLogDir() {
  const raw = (process.env.LOG_DIR || '').trim();
  if (/^(off|none|false|0)$/i.test(raw)) return '';
  if (raw) return raw;
  // Default to ./logs on local dev; Render/production uses stdout/stderr unless LOG_DIR is explicitly set
  if (process.env.NODE_ENV !== 'production' && !process.env.RENDER && process.env.LOG_SILENT !== '1') {
    return join(process.cwd(), 'logs');
  }
  return '';
}

function pruneOldLogs(dir, todayStr) {
  if (lastPrunedDay === todayStr) return;
  lastPrunedDay = todayStr;
  const keepDays = Math.max(1, Number(process.env.LOG_RETENTION_DAYS) || 14);
  const cutoffMs = Date.now() - keepDays * 24 * 60 * 60 * 1000;
  try {
    for (const name of readdirSync(dir)) {
      const m = name.match(/^(?:app|error)-(\d{4})(\d{2})(\d{2})\.log$/);
      if (!m) continue;
      const fileMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      if (fileMs < cutoffMs) unlinkSync(join(dir, name));
    }
  } catch { /* ignore */ }
}

function writeLogFile(level, line) {
  const dir = resolveLogDir();
  if (!dir) return;
  try {
    mkdirSync(dir, { recursive: true });
    const day = formatTimestamp().slice(0, 10).replace(/-/g, '');
    pruneOldLogs(dir, day);
    appendFileSync(join(dir, `app-${day}.log`), `${line}\n`, 'utf8');
    if (level === 'ERROR' || level === 'FATAL') {
      appendFileSync(join(dir, `error-${day}.log`), `${line}\n`, 'utf8');
    }
  } catch {
    // Never crash request handling because a log file could not be written
  }
}

export function newCorrelationId(headerVal = '') {
  const clean = sanitizeValue(headerVal).replace(/[^a-zA-Z0-9_-]/g, '');
  return (clean || randomUUID().replace(/-/g, '')).slice(0, 8);
}

export function runWithCorrelation(cid, fn) {
  return als.run({ cid }, fn);
}

export function getCorrelationId() {
  return als.getStore()?.cid || '';
}

export function createLogger(source) {
  function emit(level, message, ctxOrErr) {
    if ((LEVELS[level] ?? 30) < currentMinLevel()) return null;
    const isErr = ctxOrErr instanceof Error;
    const line = formatLogLine({
      level,
      cid: getCorrelationId(),
      source,
      message,
      ctx: isErr ? { error: ctxOrErr.message } : ctxOrErr,
      err: isErr ? ctxOrErr : undefined
    });
    if (process.env.LOG_SILENT !== '1') {
      const stream = level === 'ERROR' || level === 'FATAL' ? process.stderr : process.stdout;
      stream.write(`${line}\n`);
    }
    writeLogFile(level, line);
    return line;
  }

  return {
    debug: (msg, ctx) => emit('DEBUG', msg, ctx),
    info: (msg, ctx) => emit('INFO', msg, ctx),
    warn: (msg, ctx) => emit('WARN', msg, ctx),
    error: (msg, ctxOrErr) => emit('ERROR', msg, ctxOrErr),
    fatal: (msg, ctxOrErr) => emit('FATAL', msg, ctxOrErr)
  };
}
