/**
 * CDP multi-target host for attaching agy-sidebar-plus into Antigravity desktop windows.
 * Uses Node 24 native WebSocket and fetch over loopback only.
 */

import { existsSync, readFileSync } from 'node:fs';

const LOOPBACK_PAGE_REGEX = /^http:\/\/127\.0\.0\.1:\d+\//;
const SIDEBAR_PROBE_EXPR = "Boolean(document.querySelector('[data-testid=\"conversation-list-sidebar\"]'))";
const VERSION_PROBE_EXPR = "(window.__aspSidebarPlus && window.__aspSidebarPlus.version) || ''";

function parseDevToolsPort(portPath) {
  if (!portPath || !existsSync(portPath)) return null;
  try {
    const raw = readFileSync(portPath, 'utf8');
    const firstLine = raw.split(/\r?\n/, 1)[0]?.trim() || '';
    if (!/^\d{1,5}$/.test(firstLine)) return null;
    const port = Number.parseInt(firstLine, 10);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return port;
  } catch {
    return null;
  }
}

function buildInjectExpression(bundleCode, bootMeta) {
  const code = String(bundleCode || '').trim().replace(/;+\s*$/, '');
  return `(${code})(${JSON.stringify(bootMeta)})`;
}

function connectCdpSocket(wsUrl, { connectTimeoutMs = 3000, commandTimeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let open = false;
    let nextId = 1;
    const pending = new Map();
    const ws = new WebSocket(wsUrl);

    const rejectAllPending = (err) => {
      for (const item of pending.values()) {
        clearTimeout(item.timer);
        item.reject(err);
      }
      pending.clear();
    };

    const connectTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { ws.close(); } catch { /* ignore */ }
        reject(new Error('CDP WebSocket connect timeout'));
      }
    }, connectTimeoutMs);

    ws.addEventListener('open', () => {
      open = true;
      if (!settled) {
        settled = true;
        clearTimeout(connectTimer);
        resolve(client);
      }
    });

    ws.addEventListener('message', (event) => {
      let msg;
      try {
        const text = typeof event.data === 'string' ? event.data : String(event.data);
        msg = JSON.parse(text);
      } catch {
        return;
      }
      if (!msg || typeof msg.id !== 'number') return;
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) {
        entry.reject(new Error(msg.error.message || 'CDP error'));
      } else {
        entry.resolve(msg.result);
      }
    });

    ws.addEventListener('error', () => {
      if (!settled) {
        settled = true;
        clearTimeout(connectTimer);
        reject(new Error('CDP WebSocket connection error'));
      }
    });

    ws.addEventListener('close', () => {
      open = false;
      rejectAllPending(new Error('CDP WebSocket closed'));
      if (!settled) {
        settled = true;
        clearTimeout(connectTimer);
        reject(new Error('CDP WebSocket closed before open'));
      }
    });

    const send = (method, params = {}) => {
      if (!open) return Promise.reject(new Error('CDP socket is not open'));
      const id = nextId++;
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          rej(new Error(`CDP timeout: ${method}`));
        }, commandTimeoutMs);
        timer.unref?.();
        pending.set(id, { resolve: res, reject: rej, timer });
        try {
          ws.send(JSON.stringify({ id, method, params }));
        } catch (err) {
          clearTimeout(timer);
          pending.delete(id);
          rej(err);
        }
      });
    };

    const evaluate = async (expression, { timeoutMs = commandTimeoutMs } = {}) => {
      const id = nextId++;
      if (!open) throw new Error('CDP socket is not open');
      const result = await new Promise((res, rej) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          rej(new Error('CDP evaluate timeout'));
        }, timeoutMs);
        timer.unref?.();
        pending.set(id, { resolve: res, reject: rej, timer });
        try {
          ws.send(JSON.stringify({
            id,
            method: 'Runtime.evaluate',
            params: {
              expression,
              returnByValue: true,
              awaitPromise: false
            }
          }));
        } catch (err) {
          clearTimeout(timer);
          pending.delete(id);
          rej(err);
        }
      });
      if (result?.exceptionDetails) {
        const desc = result.exceptionDetails.exception?.description
          || result.exceptionDetails.text
          || 'Runtime evaluation exception';
        throw new Error(desc);
      }
      return result?.result?.value;
    };

    const close = () => {
      open = false;
      rejectAllPending(new Error('CDP socket closed by host'));
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    };

    const client = {
      isOpen: () => open,
      send,
      evaluate,
      close
    };
  });
}

/**
 * Create a CDP host controller.
 *
 * Injection contract:
 *   The bundle returned by `getBundleCode()` is invoked as:
 *   `(${bundleCode})(${JSON.stringify({ bridgeOrigin, bridgeToken, version })})`
 */
export function createCdpHost({
  devToolsPortPath,
  getBundleCode,
  getBridgeMeta,
  onHealthChange,
  isEnabled = () => true,
  pollMs = 3000
}) {
  const attached = new Map();
  let timer = null;
  let running = false;
  let reconciling = false;

  let health = {
    cdpConnected: false,
    attachedTargets: 0,
    missingPort: false,
    lastError: null
  };
  let lastHealthJson = '';

  const emitHealth = (next) => {
    health = {
      cdpConnected: Boolean(next.cdpConnected),
      attachedTargets: Number(next.attachedTargets || 0),
      missingPort: Boolean(next.missingPort),
      lastError: next.lastError ? String(next.lastError) : null
    };
    const json = JSON.stringify(health);
    if (json !== lastHealthJson) {
      lastHealthJson = json;
      try {
        onHealthChange?.({ ...health });
      } catch {
        /* ignore listener errors */
      }
    }
  };

  const closeEntry = (targetId) => {
    const entry = attached.get(targetId);
    if (!entry) return;
    attached.delete(targetId);
    try {
      entry.close();
    } catch {
      /* ignore */
    }
  };

  const closeAllSockets = () => {
    for (const id of [...attached.keys()]) {
      closeEntry(id);
    }
  };

  const injectTarget = async (entry, bootMeta) => {
    const bundleCode = getBundleCode?.();
    if (!bundleCode || typeof bundleCode !== 'string') {
      throw new Error('Client bundle is empty');
    }
    const expr = buildInjectExpression(bundleCode, bootMeta);
    await entry.evaluate(expr, { timeoutMs: 8000 });
    entry.lastInjectedAt = Date.now();
  };

  const reconcile = async () => {
    if (!running || reconciling) return;
    reconciling = true;
    try {
      const port = parseDevToolsPort(devToolsPortPath);
      if (!port) {
        closeAllSockets();
        emitHealth({
          cdpConnected: false,
          attachedTargets: 0,
          missingPort: true,
          lastError: null
        });
        return;
      }

      let targets;
      try {
        const resp = await fetch(`http://127.0.0.1:${port}/json/list`, {
          signal: AbortSignal.timeout(2000)
        });
        if (!resp.ok) {
          throw new Error(`CDP list HTTP ${resp.status}`);
        }
        const parsed = await resp.json();
        targets = Array.isArray(parsed) ? parsed : [];
      } catch (err) {
        closeAllSockets();
        emitHealth({
          cdpConnected: false,
          attachedTargets: 0,
          missingPort: false,
          lastError: err?.message || 'CDP fetch failed'
        });
        return;
      }

      const pageTargets = targets.filter((t) =>
        t &&
        t.id &&
        t.type === 'page' &&
        typeof t.webSocketDebuggerUrl === 'string' &&
        LOOPBACK_PAGE_REGEX.test(t.url || '')
      );
      const validIds = new Set(pageTargets.map((t) => t.id));

      for (const id of [...attached.keys()]) {
        if (!validIds.has(id) || !attached.get(id)?.isOpen()) {
          closeEntry(id);
        }
      }

      const bridgeMeta = getBridgeMeta?.() || {};
      const bootMeta = {
        bridgeOrigin: bridgeMeta.bridgeOrigin || '',
        bridgeToken: bridgeMeta.bridgeToken || '',
        version: bridgeMeta.version || ''
      };

      const enabled = Boolean(isEnabled?.());
      let lastError = null;

      if (enabled && bootMeta.bridgeOrigin && bootMeta.bridgeToken) {
        for (const target of pageTargets) {
          let origin = '';
          try {
            origin = new URL(target.url).origin;
          } catch {
            continue;
          }

          const existing = attached.get(target.id);
          if (existing && existing.isOpen()) {
            try {
              const hasSidebar = await existing.evaluate(SIDEBAR_PROBE_EXPR);
              if (!hasSidebar) {
                closeEntry(target.id);
                continue;
              }
              const currentVersion = await existing.evaluate(VERSION_PROBE_EXPR);
              if (currentVersion !== bootMeta.version) {
                await injectTarget(existing, bootMeta);
              }
              existing.origin = origin;
              existing.url = target.url;
            } catch (err) {
              lastError = err?.message || 'Target probe failed';
              closeEntry(target.id);
            }
            continue;
          }

          let conn = null;
          try {
            conn = await connectCdpSocket(target.webSocketDebuggerUrl);
            const hasSidebar = await conn.evaluate(SIDEBAR_PROBE_EXPR);
            if (!hasSidebar) {
              conn.close();
              continue;
            }
            const entry = {
              origin,
              url: target.url,
              lastInjectedAt: 0,
              isOpen: conn.isOpen,
              send: conn.send,
              evaluate: conn.evaluate,
              close: conn.close
            };
            // Register origin BEFORE injecting so the client's immediate initial
            // GET /api/snapshot passes strict Bridge CORS origin validation.
            attached.set(target.id, entry);
            const currentVersion = await entry.evaluate(VERSION_PROBE_EXPR);
            if (currentVersion !== bootMeta.version) {
              await injectTarget(entry, bootMeta);
            }
          } catch (err) {
            attached.delete(target.id);
            lastError = err?.message || 'Target attach failed';
            conn?.close();
          }
        }
      }

      emitHealth({
        cdpConnected: true,
        attachedTargets: attached.size,
        missingPort: false,
        lastError
      });
    } finally {
      reconciling = false;
    }
  };

  const pushNotify = async (payload) => {
    const serialized = JSON.stringify(payload ?? {});
    const expr = `window.__aspSidebarPlus && typeof window.__aspSidebarPlus.onServerPush === 'function' && window.__aspSidebarPlus.onServerPush(${serialized})`;
    const tasks = [];
    for (const [id, entry] of attached.entries()) {
      if (!entry.isOpen()) {
        attached.delete(id);
        continue;
      }
      tasks.push(
        entry.evaluate(expr, { timeoutMs: 3000 }).catch(() => {
          /* target may have navigated or closed */
        })
      );
    }
    await Promise.allSettled(tasks);
  };

  const teardownAll = async () => {
    const tasks = [];
    for (const [id, entry] of [...attached.entries()]) {
      if (entry.isOpen()) {
        tasks.push(
          entry.evaluate(
            "window.__aspSidebarPlus && typeof window.__aspSidebarPlus.teardown === 'function' && window.__aspSidebarPlus.teardown()",
            { timeoutMs: 2500 }
          ).catch(() => {
            /* ignore teardown errors on closed target */
          }).finally(() => {
            closeEntry(id);
          })
        );
      } else {
        closeEntry(id);
      }
    }
    await Promise.allSettled(tasks);
    emitHealth({
      cdpConnected: health.cdpConnected,
      attachedTargets: 0,
      missingPort: health.missingPort,
      lastError: null
    });
  };

  const start = () => {
    if (running) return;
    running = true;
    void reconcile();
    timer = setInterval(() => {
      void reconcile();
    }, Math.max(1000, Number(pollMs) || 3000));
    timer.unref?.();
  };

  const stop = () => {
    running = false;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    closeAllSockets();
  };

  const getAttachedOrigins = () => {
    const origins = new Set();
    for (const entry of attached.values()) {
      if (entry.origin) origins.add(entry.origin);
    }
    return origins;
  };

  const getHealth = () => ({ ...health });

  return {
    start,
    stop,
    reconcile,
    pushNotify,
    teardownAll,
    getAttachedOrigins,
    getHealth
  };
}
