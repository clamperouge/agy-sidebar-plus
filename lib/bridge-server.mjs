/**
 * Loopback-only HTTP bridge server between the CDP-injected sidebar client and the sidecar store.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { API_ROUTES, ICON_ASSET_REGEX } from './contracts.mjs';

const BIND_HOST = '127.0.0.1';
const LOOPBACK_ORIGIN_REGEX = /^http:\/\/127\.0\.0\.1:\d+$/;
const DEFAULT_BODY_LIMIT = 16384;
const ICON_UPLOAD_BODY_LIMIT = 786432;

function createTimingSafeVerifier(expectedToken) {
  const expectedBuf = Buffer.from(String(expectedToken || ''), 'utf8');
  return (provided) => {
    if (expectedBuf.length === 0 || typeof provided !== 'string' || provided.length === 0) {
      return false;
    }
    const providedBuf = Buffer.from(provided, 'utf8');
    if (providedBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(providedBuf, expectedBuf);
  };
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = DEFAULT_BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        const err = new Error('Payload too large');
        err.statusCode = 413;
        err.code = 'TOO_LARGE';
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('JSON body must be an object');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (aborted) return;
      reject(err);
    });
  });
}

function applyCorsHeaders(req, res, getAllowedOrigins) {
  res.setHeader('Vary', 'Origin');
  const origin = req.headers.origin;
  if (!origin) return true;
  if (typeof origin !== 'string' || !LOOPBACK_ORIGIN_REGEX.test(origin)) {
    return false;
  }
  const allowed = getAllowedOrigins?.();
  if (allowed && allowed instanceof Set) {
    if (allowed.size === 0 || !allowed.has(origin)) {
      return false;
    }
  }
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Asp-Token');
  res.setHeader('Access-Control-Max-Age', '600');
  return true;
}

export async function startBridgeServer({
  store,
  iconsDir,
  saveIcon,
  readIcon,
  getSnapshot,
  onClientState,
  getHealth,
  onConfigChanged,
  getAllowedOrigins
}) {
  const token = randomBytes(32).toString('hex');
  const verifyToken = createTimingSafeVerifier(token);

  const server = createServer(async (req, res) => {
    const corsOk = applyCorsHeaders(req, res, getAllowedOrigins);
    const method = (req.method || 'GET').toUpperCase();

    let url;
    try {
      url = new URL(req.url || '/', `http://${BIND_HOST}`);
    } catch {
      sendJson(res, 400, { ok: false, error: 'INVALID_URL' });
      return;
    }

    if (method === 'OPTIONS') {
      res.writeHead(corsOk ? 204 : 403);
      res.end();
      return;
    }

    if (!corsOk) {
      sendJson(res, 403, { ok: false, error: 'ORIGIN_DENIED' });
      return;
    }

    const pathname = url.pathname;
    const isIconGet = method === 'GET' && pathname.startsWith(API_ROUTES.iconPrefix);

    const headerToken = typeof req.headers['x-asp-token'] === 'string'
      ? req.headers['x-asp-token']
      : '';
    const queryToken = isIconGet ? (url.searchParams.get('token') || '') : '';
    const providedToken = headerToken || queryToken;

    if (!verifyToken(providedToken)) {
      sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
      return;
    }

    try {
      if (method === 'GET' && pathname === API_ROUTES.snapshot) {
        const snap = getSnapshot?.() || {};
        sendJson(res, 200, {
          ...snap,
          health: snap.health ?? getHealth?.() ?? null,
          revision: store.getRevision()
        });
        return;
      }

      if (method === 'POST' && pathname === API_ROUTES.config) {
        const body = await readJsonBody(req, DEFAULT_BODY_LIMIT);
        const updated = store.updateConfig(body) ?? store.getConfig();
        onConfigChanged?.('config');
        sendJson(res, 200, {
          ok: true,
          config: updated,
          revision: store.getRevision()
        });
        return;
      }

      if (method === 'POST' && pathname === API_ROUTES.projectStyle) {
        const body = await readJsonBody(req, DEFAULT_BODY_LIMIT);
        if (typeof body.projectId !== 'string' || body.projectId.trim().length === 0) {
          sendJson(res, 400, { ok: false, error: 'INVALID_PROJECT_ID' });
          return;
        }
        const updated = store.setProjectStyle(body.projectId, {
          color: body.color,
          icon: body.icon,
          clear: Boolean(body.clear)
        }) ?? store.getConfig();
        onConfigChanged?.('style');
        sendJson(res, 200, {
          ok: true,
          config: updated,
          revision: store.getRevision()
        });
        return;
      }

      if (method === 'POST' && pathname === API_ROUTES.conversationStyle) {
        const body = await readJsonBody(req, DEFAULT_BODY_LIMIT);
        if (typeof body.conversationId !== 'string' || body.conversationId.trim().length === 0) {
          sendJson(res, 400, { ok: false, error: 'INVALID_CONVERSATION_ID' });
          return;
        }
        const updated = store.setConversationStyle(body.conversationId, {
          color: body.color,
          icon: body.icon,
          clear: Boolean(body.clear)
        }) ?? store.getConfig();
        onConfigChanged?.('style');
        sendJson(res, 200, {
          ok: true,
          config: updated,
          revision: store.getRevision()
        });
        return;
      }

      if (method === 'POST' && pathname === API_ROUTES.iconUpload) {
        const body = await readJsonBody(req, ICON_UPLOAD_BODY_LIMIT);
        try {
          const saved = saveIcon({
            iconsDir,
            base64: body.base64,
            filename: body.filename
          });
          sendJson(res, 200, {
            ok: true,
            icon: saved.icon,
            bytes: saved.bytes,
            mimeType: saved.mimeType
          });
        } catch (err) {
          const status = err?.code === 'TOO_LARGE' ? 413 : 400;
          sendJson(res, status, {
            ok: false,
            error: err?.code || 'UPLOAD_FAILED',
            message: err?.message || 'Icon upload failed'
          });
        }
        return;
      }

      if (isIconGet) {
        let fileName = '';
        try {
          fileName = decodeURIComponent(pathname.slice(API_ROUTES.iconPrefix.length));
        } catch {
          sendJson(res, 400, { ok: false, error: 'INVALID_ICON_PATH' });
          return;
        }
        const assetPath = `icons/${fileName}`;
        if (!ICON_ASSET_REGEX.test(assetPath)) {
          sendJson(res, 400, { ok: false, error: 'INVALID_ICON_PATH' });
          return;
        }
        const iconData = readIcon({ iconsDir, assetPath });
        if (!iconData) {
          sendJson(res, 404, { ok: false, error: 'ICON_NOT_FOUND' });
          return;
        }
        res.writeHead(200, {
          'Content-Type': iconData.mimeType,
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Cache-Control': 'private, max-age=3600'
        });
        res.end(iconData.buffer);
        return;
      }

      if (method === 'POST' && pathname === API_ROUTES.unreadAck) {
        const body = await readJsonBody(req, DEFAULT_BODY_LIMIT);
        if (body.all === true) {
          store.ackAllUnread();
        } else if (typeof body.conversationId === 'string' && body.conversationId.length > 0) {
          store.ackUnread(body.conversationId);
        } else {
          sendJson(res, 400, { ok: false, error: 'INVALID_UNREAD_ACK' });
          return;
        }
        onConfigChanged?.('unread');
        sendJson(res, 200, {
          ok: true,
          unread: store.getUnread(),
          revision: store.getRevision()
        });
        return;
      }

      if (method === 'POST' && pathname === API_ROUTES.clientState) {
        const body = await readJsonBody(req, DEFAULT_BODY_LIMIT);
        const result = onClientState?.(body) || {};
        sendJson(res, 200, {
          ok: true,
          revision: store.getRevision(),
          snapshotChanged: Boolean(result.snapshotChanged)
        });
        return;
      }

      sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
    } catch (err) {
      const status = err?.statusCode || 500;
      sendJson(res, status, {
        ok: false,
        error: err?.code || 'INTERNAL_ERROR',
        message: err?.message || 'Internal error'
      });
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, BIND_HOST, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const origin = `http://${BIND_HOST}:${port}`;

  const close = () => new Promise((resolve) => {
    server.close(() => resolve());
  });

  return { origin, port, token, close };
}
