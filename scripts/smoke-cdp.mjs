/**
 * Read-only CDP diagnostic for live Antigravity windows.
 * Checks sidebar DOM anchors, prints injection status, and supports --screenshot <absPath>.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { getPaths } from '../lib/paths.mjs';

const LOOPBACK_PAGE_REGEX = /^http:\/\/127\.0\.0\.1:\d+\//;

const PROBE_EXPR = `(() => {
  const q = (sel) => document.querySelectorAll(sel).length;
  const sidebar = document.querySelector('[data-testid="conversation-list-sidebar"]');
  const asp = window.__aspSidebarPlus || null;
  return {
    url: location.href,
    title: document.title,
    anchors: {
      'conversation-list-sidebar': q('[data-testid="conversation-list-sidebar"]'),
      'project-header-container': q('[data-testid="project-header-container"]'),
      'project-header': q('[data-testid="project-header"]'),
      'conversation-row-sidebar': q('[data-testid="conversation-row-sidebar"]'),
      'data-sidebar-section-drop-id': q('[data-sidebar-section-drop-id]')
    },
    hasSidebar: Boolean(sidebar),
    injected: asp ? {
      version: asp.version || null,
      hasOnServerPush: typeof asp.onServerPush === 'function',
      hasTeardown: typeof asp.teardown === 'function',
      state: typeof asp.getState === 'function' ? asp.getState() : null
    } : null
  };
})()`;

function parseArgs(argv) {
  let screenshotPath = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--screenshot' && argv[i + 1]) {
      screenshotPath = resolve(argv[i + 1]);
      i += 1;
    }
  }
  return { screenshotPath };
}

function readDebugPort(portPath) {
  if (!existsSync(portPath)) {
    throw new Error(`DevToolsActivePort not found at ${portPath}`);
  }
  const firstLine = readFileSync(portPath, 'utf8').split(/\r?\n/, 1)[0]?.trim() || '';
  const port = Number.parseInt(firstLine, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid DevToolsActivePort value: ${firstLine}`);
  }
  return port;
}

function openCdp(wsUrl) {
  return new Promise((resolvePromise, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();

    const timer = setTimeout(() => {
      try { ws.close(); } catch { /* ignore */ }
      reject(new Error('CDP connect timeout'));
    }, 4000);

    ws.addEventListener('open', () => {
      clearTimeout(timer);
      resolvePromise({
        send(method, params = {}) {
          const id = nextId++;
          return new Promise((res, rej) => {
            const cmdTimer = setTimeout(() => {
              pending.delete(id);
              rej(new Error(`CDP timeout: ${method}`));
            }, 8000);
            pending.set(id, { resolve: res, reject: rej, timer: cmdTimer });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        close() {
          for (const item of pending.values()) {
            clearTimeout(item.timer);
            item.reject(new Error('Socket closed'));
          }
          pending.clear();
          try { ws.close(); } catch { /* ignore */ }
        }
      });
    });

    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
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
      clearTimeout(timer);
      reject(new Error('CDP WebSocket error'));
    });
  });
}

async function main() {
  const { screenshotPath } = parseArgs(process.argv.slice(2));
  const paths = getPaths();
  const port = readDebugPort(paths.devToolsPortPath);

  const resp = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(3000)
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} fetching CDP target list`);
  }
  const allTargets = await resp.json();
  const pageTargets = (Array.isArray(allTargets) ? allTargets : []).filter((t) =>
    t && t.type === 'page' && t.webSocketDebuggerUrl && LOOPBACK_PAGE_REGEX.test(t.url || '')
  );

  process.stdout.write(`DevTools port: ${port}\n`);
  process.stdout.write(`Loopback page targets: ${pageTargets.length}\n`);

  let captured = false;

  for (const target of pageTargets) {
    let client = null;
    try {
      client = await openCdp(target.webSocketDebuggerUrl);
      const evalRes = await client.send('Runtime.evaluate', {
        expression: PROBE_EXPR,
        returnByValue: true
      });
      const info = evalRes?.result?.value;
      process.stdout.write(`\nTarget: ${target.id}\n`);
      process.stdout.write(`  URL: ${info?.url || target.url}\n`);
      process.stdout.write(`  Sidebar present: ${Boolean(info?.hasSidebar)}\n`);
      process.stdout.write(`  Anchors: ${JSON.stringify(info?.anchors || {})}\n`);
      process.stdout.write(`  __aspSidebarPlus: ${JSON.stringify(info?.injected || null)}\n`);

      if (screenshotPath && !captured && info?.hasSidebar) {
        const shot = await client.send('Page.captureScreenshot', { format: 'png' });
        if (shot?.data) {
          mkdirSync(dirname(screenshotPath), { recursive: true });
          writeFileSync(screenshotPath, Buffer.from(shot.data, 'base64'));
          process.stdout.write(`  Screenshot saved: ${screenshotPath}\n`);
          captured = true;
        }
      }
    } catch (err) {
      process.stderr.write(`Target ${target.id} probe failed: ${err.message}\n`);
    } finally {
      client?.close();
    }
  }

  if (screenshotPath && !captured) {
    process.stderr.write(`No sidebar target available to capture screenshot: ${screenshotPath}\n`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  process.stderr.write(`smoke-cdp failed: ${err.message}\n`);
  process.exit(1);
});
