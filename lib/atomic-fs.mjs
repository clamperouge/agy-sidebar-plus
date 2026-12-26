/**
 * Atomic file write helpers with Windows transient lock retry and fallback.
 */

import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const RETRYABLE_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);

function sleepSync(ms) {
  const delay = Math.max(0, Math.floor(Number(ms) || 0));
  if (delay === 0) return;
  try {
    const sab = new SharedArrayBuffer(4);
    const view = new Int32Array(sab);
    Atomics.wait(view, 0, 0, delay);
  } catch {
    const end = Date.now() + delay;
    while (Date.now() < end) {
      // Short synchronous fallback spin
    }
  }
}

export function writeFileAtomic(filePath, data, options = {}) {
  const {
    maxRetries = 4,
    retryDelayMs = 25,
    renameFn = fs.renameSync,
    writeFileFn = fs.writeFileSync
  } = options;

  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const tmpPath = `${filePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  let fallback = false;

  try {
    fs.writeFileSync(tmpPath, data);

    let lastErr = null;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        renameFn(tmpPath, filePath);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        const code = err && err.code;
        if (!RETRYABLE_CODES.has(code) || attempt === maxRetries) {
          break;
        }
        sleepSync(retryDelayMs);
      }
    }

    if (lastErr) {
      writeFileFn(filePath, data);
      fallback = true;
    }

    return { fallback };
  } finally {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // Ignore temp cleanup errors
    }
  }
}

export function writeJsonAtomic(filePath, obj, options) {
  const serialized = JSON.stringify(obj, null, 2) + '\n';
  return writeFileAtomic(filePath, serialized, options);
}

export function readJsonSafe(filePath, fallbackFn) {
  const fallback = () => (typeof fallbackFn === 'function' ? fallbackFn() : fallbackFn);
  try {
    if (!filePath || !fs.existsSync(filePath)) {
      return fallback();
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || !raw.trim()) {
      return fallback();
    }
    return JSON.parse(raw);
  } catch {
    return fallback();
  }
}
