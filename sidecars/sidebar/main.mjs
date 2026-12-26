/**
 * Entrypoint for the agy-sidebar-plus background sidecar process.
 * Wires config/unread store, read-only SQLite watcher, loopback bridge, Aux Pane UI, and CDP host.
 */

import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildClientBundle } from '../../client/build-bundle.mjs';
import { startAuxPaneServer } from '../../lib/aux-pane-ui.mjs';
import { startBridgeServer } from '../../lib/bridge-server.mjs';
import { createCdpHost } from '../../lib/cdp-host.mjs';
import { gcUnusedIcons, readIcon, saveIcon } from '../../lib/icons.mjs';
import { PLUGIN_ID, PLUGIN_VERSION, getPaths } from '../../lib/paths.mjs';
import { createSqliteReader } from '../../lib/sqlite-reader.mjs';
import { createStore, createUnreadEngine } from '../../lib/store.mjs';

const ACTIVE_POLL_MS = 1500;
const IDLE_POLL_MS = 4000;
const MAX_RECENT_CONVERSATION_ITEMS = 12;

function log(message) {
  process.stderr.write(`[${PLUGIN_ID}] ${message}\n`);
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    const entry = realpathSync(fileURLToPath(import.meta.url));
    const arg = realpathSync(process.argv[1]);
    if (process.platform === 'win32') {
      return entry.toLowerCase() === arg.toLowerCase();
    }
    return entry === arg;
  } catch {
    return false;
  }
}

export async function startSidecar() {
  const paths = getPaths();
  const store = createStore({
    configPath: paths.configPath,
    unreadPath: paths.unreadPath,
    iconsDir: paths.iconsDir
  });
  const unreadEngine = createUnreadEngine(store);
  const sqliteReader = createSqliteReader({ dbPath: paths.summariesDbPath });

  try {
    gcUnusedIcons({ iconsDir: paths.iconsDir, config: store.getConfig() });
  } catch (err) {
    log(`Icon GC skipped: ${err?.message || err}`);
  }

  let cachedBundle = '';
  let cachedBundleVersion = PLUGIN_VERSION;
  const getBundleCode = () => {
    if (!cachedBundle) {
      cachedBundle = buildClientBundle();
      const hash = createHash('sha256').update(cachedBundle).digest('hex').slice(0, 8);
      cachedBundleVersion = `${PLUGIN_VERSION}+${hash}`;
    }
    return cachedBundle;
  };
  try {
    getBundleCode();
  } catch (err) {
    log(`Initial client bundle build failed: ${err?.message || err}`);
  }

  const liveProjectsMap = new Map();
  const liveTitlesMap = new Map();
  let activeConversationId = null;
  let windowFocused = false;
  let detectedLang = '';
  let adapterHealth = { ok: true, missing: [] };
  let lastSqlItems = [];
  let lastSqlOk = true;
  let lastSqlError = null;
  let lastSnapshotSig = '';
  let lastEnabled = store.getConfig().enabled !== false;

  let cdpHost = null;
  let bridge = null;
  let auxPane = null;
  let pollTimer = null;
  let shuttingDown = false;

  const getHealth = () => {
    const cdp = cdpHost ? cdpHost.getHealth() : {
      cdpConnected: false,
      attachedTargets: 0,
      missingPort: false,
      lastError: null
    };
    return {
      ...cdp,
      sqlOk: lastSqlOk,
      sqlError: lastSqlError,
      adapterHealth: { ...adapterHealth }
    };
  };

  const buildSnapshot = () => {
    const config = store.getConfig();
    const unread = store.getUnread();
    const unreadItems = unread?.items || {};

    const recentItems = lastSqlItems.map((item) => {
      const cid = item.conversationId;
      const pid = item.projectId || '';
      const liveProj = pid ? liveProjectsMap.get(pid) : null;
      const unreadEntry = unreadItems[cid] || null;
      return {
        ...item,
        title: liveTitlesMap.get(cid) || item.title || '',
        projectLabel: liveProj?.label || item.project || pid || '',
        isUnread: Boolean(unreadEntry),
        unreadReason: unreadEntry?.reason || null
      };
    });

    const projectMap = new Map();
    for (const [projectId, entry] of liveProjectsMap.entries()) {
      projectMap.set(projectId, {
        projectId,
        label: entry.label || projectId,
        style: config.projects?.[projectId] || null,
        live: true
      });
    }
    for (const [projectId, style] of Object.entries(config.projects || {})) {
      if (!projectMap.has(projectId)) {
        projectMap.set(projectId, {
          projectId,
          label: projectId,
          style: style || null,
          live: false
        });
      }
    }
    const projects = Array.from(projectMap.values());

    const recentById = new Map(recentItems.map((it) => [it.conversationId, it]));
    const convSeen = new Set();
    const conversations = [];

    for (const [conversationId, style] of Object.entries(config.conversations || {})) {
      convSeen.add(conversationId);
      const item = recentById.get(conversationId);
      conversations.push({
        conversationId,
        title: liveTitlesMap.get(conversationId) || item?.title || conversationId.slice(0, 8),
        projectId: item?.projectId || '',
        projectLabel: item?.projectLabel || '',
        runState: item?.runState || 'idle',
        lastModifiedMs: item?.lastModifiedMs || 0,
        style: style || null,
        customized: true,
        isUnread: Boolean(unreadItems[conversationId])
      });
    }

    let addedRecent = 0;
    for (const item of recentItems) {
      if (addedRecent >= MAX_RECENT_CONVERSATION_ITEMS) break;
      if (convSeen.has(item.conversationId)) continue;
      convSeen.add(item.conversationId);
      conversations.push({
        conversationId: item.conversationId,
        title: item.title || item.conversationId.slice(0, 8),
        projectId: item.projectId || '',
        projectLabel: item.projectLabel || '',
        runState: item.runState || 'idle',
        lastModifiedMs: item.lastModifiedMs || 0,
        style: null,
        customized: false,
        isUnread: Boolean(unreadItems[item.conversationId])
      });
      addedRecent += 1;
    }

    return {
      config,
      unread,
      unreadCount: store.getUnreadCount(),
      revision: store.getRevision(),
      recentItems,
      projects,
      conversations,
      detectedLang,
      health: getHealth()
    };
  };

  const computeSnapshotSig = (items) => {
    const unreadCount = store.getUnreadCount();
    const parts = items.map((it) =>
      `${it.conversationId}:${it.runState}:${it.lastModifiedMs}:${liveTitlesMap.get(it.conversationId) || it.title || ''}`
    );
    return `${unreadCount}|${parts.join(';')}`;
  };

  const notifyClients = (reason) => {
    if (!cdpHost || shuttingDown) return;
    if (store.getConfig().enabled === false) return;
    void cdpHost.pushNotify({
      revision: store.getRevision(),
      reason
    });
  };

  const onConfigChanged = (reason) => {
    const nextEnabled = store.getConfig().enabled !== false;
    if (lastEnabled && !nextEnabled) {
      lastEnabled = false;
      void cdpHost?.teardownAll();
      return;
    }
    if (!lastEnabled && nextEnabled) {
      lastEnabled = true;
      void cdpHost?.reconcile();
      return;
    }
    notifyClients(reason || 'config');
  };

  const onClientState = (body) => {
    if (!body || typeof body !== 'object') return { snapshotChanged: false };
    let changed = false;

    if (Array.isArray(body.projects)) {
      for (const proj of body.projects) {
        const id = proj?.id || proj?.projectId;
        if (typeof id !== 'string' || !id) continue;
        const label = typeof proj.label === 'string' && proj.label.trim() ? proj.label.trim() : id;
        const prev = liveProjectsMap.get(id);
        if (!prev || prev.label !== label) {
          liveProjectsMap.set(id, { id, label });
          changed = true;
        }
      }
    }

    const incomingTitles = body.liveTitles || body.titles;
    if (incomingTitles && typeof incomingTitles === 'object') {
      for (const [cid, rawTitle] of Object.entries(incomingTitles)) {
        if (!cid || typeof rawTitle !== 'string') continue;
        const title = rawTitle.trim();
        if (title && liveTitlesMap.get(cid) !== title) {
          liveTitlesMap.set(cid, title);
          changed = true;
        }
      }
    }

    if (Array.isArray(body.conversations)) {
      for (const conv of body.conversations) {
        const cid = conv?.conversationId || conv?.cascadeId || conv?.id;
        const title = typeof conv?.title === 'string' ? conv.title.trim() : '';
        if (cid && title && liveTitlesMap.get(cid) !== title) {
          liveTitlesMap.set(cid, title);
          changed = true;
        }
      }
    }

    let focusChanged = false;
    if ('activeConversationId' in body) {
      const nextActive = typeof body.activeConversationId === 'string' && body.activeConversationId.trim()
        ? body.activeConversationId.trim()
        : null;
      if (nextActive !== activeConversationId) {
        activeConversationId = nextActive;
        focusChanged = true;
        changed = true;
      }
    }

    if (typeof body.windowFocused === 'boolean' && body.windowFocused !== windowFocused) {
      windowFocused = body.windowFocused;
      focusChanged = true;
    }

    if (typeof body.detectedLang === 'string' && body.detectedLang !== detectedLang) {
      detectedLang = body.detectedLang;
      changed = true;
    }

    if (body.adapterHealth && typeof body.adapterHealth === 'object') {
      const nextOk = Boolean(body.adapterHealth.ok);
      const nextMissing = Array.isArray(body.adapterHealth.missing)
        ? body.adapterHealth.missing.filter((s) => typeof s === 'string')
        : [];
      if (
        nextOk !== adapterHealth.ok ||
        JSON.stringify(nextMissing) !== JSON.stringify(adapterHealth.missing)
      ) {
        adapterHealth = { ok: nextOk, missing: nextMissing };
        changed = true;
      }
    }

    if (focusChanged && lastSqlItems.length > 0) {
      try {
        const res = unreadEngine.processSnapshot(lastSqlItems, {
          activeConversationId,
          windowFocused,
          pruneMissing: false,
          now: Date.now()
        });
        if (res?.newlyMarked?.length > 0) {
          changed = true;
          notifyClients('unread');
        }
      } catch (err) {
        log(`Unread focus update error: ${err?.message || err}`);
      }
    }

    return { snapshotChanged: changed };
  };

  bridge = await startBridgeServer({
    store,
    iconsDir: paths.iconsDir,
    saveIcon,
    readIcon,
    getSnapshot: buildSnapshot,
    onClientState,
    getHealth,
    onConfigChanged,
    getAllowedOrigins: () => cdpHost?.getAttachedOrigins() || new Set()
  });

  const auxPort = Number.parseInt(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || '0', 10);
  const auxToken = process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN || '';
  auxPane = await startAuxPaneServer({
    port: auxPort,
    token: auxToken,
    preloadPath: paths.sidecarPreloadPath,
    iconsDir: paths.iconsDir,
    store,
    saveIcon,
    readIcon,
    getSnapshot: buildSnapshot,
    onConfigChanged,
    getHealth
  });

  cdpHost = createCdpHost({
    devToolsPortPath: paths.devToolsPortPath,
    getBundleCode,
    getBridgeMeta: () => ({
      bridgeOrigin: bridge.origin,
      bridgeToken: bridge.token,
      version: `${cachedBundleVersion}-${bridge.port}`
    }),
    isEnabled: () => store.getConfig().enabled !== false,
    onHealthChange: (nextHealth) => {
      if (nextHealth.missingPort) {
        log('DevToolsActivePort not found; waiting for Antigravity debug port');
      } else if (nextHealth.lastError) {
        log(`CDP health notice: ${nextHealth.lastError}`);
      }
    },
    pollMs: 3000
  });

  const runSqlPoll = () => {
    if (shuttingDown) return;
    let hasActiveRun = false;
    try {
      const cfg = store.getConfig();
      const result = sqliteReader.read({
        pinActiveOnTop: cfg.recentPanel?.pinActiveOnTop !== false
      });
      if (result?.ok) {
        lastSqlOk = true;
        lastSqlError = null;
        lastSqlItems = Array.isArray(result.items) ? result.items : [];
        hasActiveRun = lastSqlItems.some((it) => it.runState === 'running' || it.runState === 'waiting');

        const engineRes = unreadEngine.processSnapshot(lastSqlItems, {
          activeConversationId,
          windowFocused,
          pruneMissing: false,
          now: Date.now()
        });
        const newlyMarkedCount = engineRes?.newlyMarked?.length || 0;
        const nextSig = computeSnapshotSig(lastSqlItems);
        if (newlyMarkedCount > 0 || nextSig !== lastSnapshotSig) {
          lastSnapshotSig = nextSig;
          notifyClients(newlyMarkedCount > 0 ? 'unread' : 'snapshot');
        }
      } else {
        lastSqlOk = false;
        lastSqlError = result?.error || 'SQLITE_READ_FAILED';
      }
    } catch (err) {
      lastSqlOk = false;
      lastSqlError = err?.message || 'SQLITE_POLL_ERROR';
    }

    const delay = (hasActiveRun || windowFocused) ? ACTIVE_POLL_MS : IDLE_POLL_MS;
    pollTimer = setTimeout(runSqlPoll, delay);
    pollTimer.unref?.();
  };

  cdpHost.start();
  runSqlPoll();

  log(`bridge listening on ${bridge.origin}`);
  if (auxPane.origin) {
    log(`aux pane listening on ${auxPane.origin}`);
  }

  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    try {
      await cdpHost?.teardownAll();
    } catch { /* ignore */ }
    cdpHost?.stop();
    try {
      await bridge?.close();
    } catch { /* ignore */ }
    try {
      await auxPane?.close();
    } catch { /* ignore */ }
    try {
      sqliteReader?.close();
    } catch { /* ignore */ }
  };

  return { shutdown, bridge, auxPane, cdpHost, store };
}

if (isDirectRun()) {
  let instance = null;
  let exiting = false;

  const handleSignal = async (sig) => {
    if (exiting) return;
    exiting = true;
    log(`received ${sig}, shutting down`);
    try {
      await instance?.shutdown();
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGINT', () => { void handleSignal('SIGINT'); });
  process.on('SIGTERM', () => { void handleSignal('SIGTERM'); });

  startSidecar()
    .then((started) => {
      instance = started;
    })
    .catch((err) => {
      log(`startup failed: ${err?.stack || err?.message || err}`);
      process.exit(1);
    });
}
