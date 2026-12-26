/* global document, window, location, fetch, requestAnimationFrame, cancelAnimationFrame, MutationObserver, ASP_BOOT, ASP_ROUTES, aspAdapter, aspBuildCss, aspResolveLang, aspRecentManager, aspStylingEngine, aspUnreadTracker, aspQuickPopover, aspNavEntryManager, aspSettingsModal, aspTranslate, aspResolveProjectColor */

/**
 * Bootstrap & lifecycle coordinator for agy-sidebar-plus.
 * Idempotent re-injection, observer-driven rAF reconciliation, theme sync,
 * 2s client-state heartbeat, server push handling, and residue-free teardown.
 */
(function aspBootstrap() {
  'use strict';

  var SINGLETON_KEY = '__aspSidebarPlus';
  var STYLE_ID = 'asp-style';
  var VERSION = String((typeof ASP_BOOT === 'object' && ASP_BOOT && ASP_BOOT.version) || '0.1.0');

  if (window[SINGLETON_KEY] && typeof window[SINGLETON_KEY].teardown === 'function') {
    try {
      window[SINGLETON_KEY].teardown();
    } catch (_err) {
      // Continue clean mount
    }
  }

  var boot = (typeof ASP_BOOT === 'object' && ASP_BOOT) ? ASP_BOOT : {};
  var bridgeOrigin = String(boot.bridgeOrigin || '').replace(/\/+$/, '');
  var bridgeToken = String(boot.bridgeToken || '');
  var routes = (typeof ASP_ROUTES === 'object' && ASP_ROUTES) ? ASP_ROUTES : {
    snapshot: '/api/snapshot',
    config: '/api/config',
    projectStyle: '/api/style/project',
    conversationStyle: '/api/style/conversation',
    iconUpload: '/api/icon/upload',
    unreadAck: '/api/unread/ack',
    clientState: '/api/client/state'
  };

  var disposed = false;
  var rafId = 0;
  var heartbeatTimer = null;
  var sidebarObserver = null;
  var themeObserver = null;
  var observedSidebarEl = null;
  var lastPathname = String(location.pathname || '');
  var styleEl = null;

  var state = {
    boot: {
      bridgeOrigin: bridgeOrigin,
      bridgeToken: bridgeToken
    },
    config: {
      enabled: true,
      language: 'auto',
      recentPanel: {
        collapsed: false,
        visibleRows: 6,
        maxItems: 20,
        pinActiveOnTop: true
      },
      projects: {},
      conversations: {}
    },
    unread: {
      items: {}
    },
    recentItems: [],
    projects: [],
    convToProject: {},
    liveTitles: {},
    activeConversationId: '',
    lang: 'zh-CN',
    health: { ok: false, missing: [] }
  };

  function apiFetch(path, options) {
    if (!bridgeOrigin) return Promise.reject(new Error('missing_bridge_origin'));
    var opts = options || {};
    var headers = Object.assign({}, opts.headers || {}, {
      'x-asp-token': bridgeToken
    });
    if (opts.body !== undefined && !headers['content-type']) {
      headers['content-type'] = 'application/json';
    }
    return fetch(bridgeOrigin + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (errData) {
          var err = new Error(errData && errData.error ? String(errData.error) : ('http_' + res.status));
          err.status = res.status;
          err.data = errData;
          throw err;
        });
      }
      return res.json().catch(function () { return {}; });
    });
  }

  function mergeSnapshot(raw) {
    if (!raw || typeof raw !== 'object') return;
    if (raw.config && typeof raw.config === 'object') {
      state.config = Object.assign({}, state.config, raw.config);
      if (raw.config.recentPanel && typeof raw.config.recentPanel === 'object') {
        state.config.recentPanel = Object.assign(
          { collapsed: false, visibleRows: 6, maxItems: 20, pinActiveOnTop: true },
          state.config.recentPanel,
          raw.config.recentPanel
        );
      }
      if (!state.config.projects || typeof state.config.projects !== 'object') {
        state.config.projects = {};
      }
      if (!state.config.conversations || typeof state.config.conversations !== 'object') {
        state.config.conversations = {};
      }
    }
    if (raw.unread && typeof raw.unread === 'object') {
      if (raw.unread.items && typeof raw.unread.items === 'object') {
        state.unread = { items: raw.unread.items };
      } else {
        state.unread = { items: raw.unread };
      }
    }
    if (Array.isArray(raw.recentItems)) {
      state.recentItems = raw.recentItems;
    } else if (Array.isArray(raw.recent)) {
      state.recentItems = raw.recent;
    } else if (Array.isArray(raw.conversations)) {
      state.recentItems = raw.conversations;
    }
    if (Array.isArray(state.recentItems)) {
      for (var rmi = 0; rmi < state.recentItems.length; rmi += 1) {
        var rItem = state.recentItems[rmi];
        var rCid = rItem && (rItem.conversationId || rItem.cascadeId || rItem.id);
        var rPid = rItem && rItem.projectId;
        if (rCid && rPid) {
          state.convToProject[rCid] = rPid;
        }
      }
    }
    if (Array.isArray(raw.projects)) {
      state.projects = raw.projects;
    }
    if (raw.convToProject && typeof raw.convToProject === 'object') {
      state.convToProject = Object.assign({}, state.convToProject, raw.convToProject);
    }
  }

  function syncThemeAttribute() {
    var dark = aspAdapter.isDarkTheme();
    document.documentElement.setAttribute('data-asp-theme', dark ? 'dark' : 'light');
  }

  function mountStyles() {
    var existing = document.getElementById(STYLE_ID);
    if (existing && existing.parentElement) {
      existing.parentElement.removeChild(existing);
    }
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.setAttribute('data-asp-injected', 'true');
    styleEl.textContent = aspBuildCss();
    (document.head || document.documentElement).appendChild(styleEl);
    syncThemeAttribute();
  }

  function updateConfig(patch) {
    if (!patch || typeof patch !== 'object') return Promise.resolve();
    if (typeof patch.enabled === 'boolean') state.config.enabled = patch.enabled;
    if (typeof patch.language === 'string') state.config.language = patch.language;
    if (typeof patch.autoProjectColors === 'boolean') state.config.autoProjectColors = patch.autoProjectColors;
    if (patch.recentPanel && typeof patch.recentPanel === 'object') {
      state.config.recentPanel = Object.assign({}, state.config.recentPanel, patch.recentPanel);
    }
    state.lang = aspResolveLang(state.config.language, aspAdapter.detectLanguage());
    scheduleReconcile();
    return apiFetch(routes.config, {
      method: 'POST',
      body: patch
    }).then(function (res) {
      if (res && res.config) mergeSnapshot(res);
      state.lang = aspResolveLang(state.config.language, aspAdapter.detectLanguage());
      scheduleReconcile();
    });
  }

  function uploadIcon(payload) {
    return apiFetch(routes.iconUpload, {
      method: 'POST',
      body: payload
    }).catch(function (err) {
      var code = err && err.data && err.data.error ? String(err.data.error) : '';
      var msg = code === 'TOO_LARGE'
        ? aspTranslate(state.lang, 'uploadTooLarge')
        : aspTranslate(state.lang, 'uploadFailed');
      return { error: msg };
    });
  }

  function saveStyle(payload) {
    var route = payload.kind === 'project' ? routes.projectStyle : routes.conversationStyle;
    var body = payload.kind === 'project'
      ? { projectId: payload.id, color: payload.color, icon: payload.icon, clear: Boolean(payload.clear) }
      : { conversationId: payload.id, color: payload.color, icon: payload.icon, clear: Boolean(payload.clear) };

    return apiFetch(route, {
      method: 'POST',
      body: body
    }).then(function (res) {
      if (res && (res.config || res.unread || res.recent)) {
        mergeSnapshot(res);
      } else {
        var bucketKey = payload.kind === 'project' ? 'projects' : 'conversations';
        var nextBucket = Object.assign({}, state.config[bucketKey] || {});
        if (payload.clear || (!payload.color && !payload.icon)) {
          delete nextBucket[payload.id];
        } else {
          nextBucket[payload.id] = {
            color: payload.color || 'none',
            icon: payload.icon || null
          };
        }
        state.config = Object.assign({}, state.config);
        state.config[bucketKey] = nextBucket;
      }
      scheduleReconcile();
    });
  }

  function markAllRead() {
    state.unread = { items: {} };
    scheduleReconcile();
    apiFetch(routes.unreadAck, {
      method: 'POST',
      body: { all: true }
    }).then(function (res) {
      if (res && res.unread) {
        mergeSnapshot(res);
        scheduleReconcile();
      }
    }).catch(function () {
      // Ignore transient failure
    });
  }

  function buildFullSettingsCallbacks() {
    return {
      onUpdateConfig: updateConfig,
      onUploadIcon: uploadIcon,
      onSaveStyle: saveStyle,
      onMarkAllRead: markAllRead
    };
  }

  function openFullSettings() {
    aspQuickPopover.close();
    var modalCbs = buildFullSettingsCallbacks();
    aspSettingsModal.open(state, modalCbs);
    apiFetch(routes.snapshot).then(function (snap) {
      if (disposed) return;
      mergeSnapshot(snap);
      state.lang = aspResolveLang(state.config.language, aspAdapter.detectLanguage());
      if (aspSettingsModal.isOpen()) {
        aspSettingsModal.update(state, buildFullSettingsCallbacks());
      }
      scheduleReconcile();
    }).catch(function () {
      // Keep modal usable with current in-memory state
    });
  }

  function buildCallbacks() {
    return {
      onSwitch: function (cid, projectId) {
        aspAdapter.switchConversation(cid, projectId);
        state.activeConversationId = cid;
        scheduleReconcile();
        reportClientState();
      },
      onToggleCollapse: function () {
        var nextCollapsed = !(state.config.recentPanel && state.config.recentPanel.collapsed);
        updateConfig({ recentPanel: { collapsed: nextCollapsed } }).catch(function () {
          // Next snapshot will reconcile
        });
      },
      onAck: function (cid) {
        if (!cid) return;
        if (state.unread && state.unread.items && state.unread.items[cid]) {
          var nextItems = Object.assign({}, state.unread.items);
          delete nextItems[cid];
          state.unread = { items: nextItems };
          scheduleReconcile();
        }
        apiFetch(routes.unreadAck, {
          method: 'POST',
          body: { conversationId: cid }
        }).then(function (res) {
          if (res && res.unread) {
            mergeSnapshot(res);
            scheduleReconcile();
          }
        }).catch(function () {
          // Ignore transient failure
        });
      },
      onMarkAllRead: markAllRead,
      onEditProject: function (projectId, label, anchorEl, x, y) {
        openAppearanceEditor('project', projectId, label, anchorEl, x, y);
      },
      onEditConversation: function (cascadeId, label, anchorEl, x, y) {
        openAppearanceEditor('conversation', cascadeId, label, anchorEl, x, y);
      },
      onOpenFullSettings: openFullSettings,
      onOpenSettings: function (anchorEl) {
        var unreadCount = state.unread && state.unread.items ? Object.keys(state.unread.items).length : 0;
        aspQuickPopover.openSettings({
          lang: state.lang,
          detectedLang: aspAdapter.detectLanguage(),
          config: state.config,
          unreadCount: unreadCount,
          anchorEl: anchorEl,
          onUpdateConfig: updateConfig,
          onMarkAllRead: markAllRead,
          onOpenFullSettings: openFullSettings
        });
      }
    };
  }

  function openAppearanceEditor(kind, id, label, anchorEl, x, y) {
    var currentStyle = kind === 'project'
      ? Object.assign({}, (state.config.projects && state.config.projects[id]) || {})
      : Object.assign({}, (state.config.conversations && state.config.conversations[id]) || {});
    if (kind === 'project' && !currentStyle.color && typeof aspResolveProjectColor === 'function') {
      var autoColor = aspResolveProjectColor(id, state.config);
      if (autoColor) currentStyle.color = autoColor;
    }

    aspQuickPopover.open({
      kind: kind,
      id: id,
      label: label,
      lang: state.lang,
      currentStyle: currentStyle,
      boot: state.boot,
      anchorEl: anchorEl,
      x: x,
      y: y,
      onUploadIcon: uploadIcon,
      onSave: saveStyle
    });
  }

  function clearSidebarUi() {
    aspQuickPopover.close();
    aspRecentManager.unmount();
    aspStylingEngine.clearAll();
    aspUnreadTracker.clearAll();
  }

  function attachSidebarObserver() {
    var root = aspAdapter.findSidebarRoot() || aspAdapter.findVirtualList();
    if (!root) return;
    if (observedSidebarEl === root && sidebarObserver) return;
    if (sidebarObserver) {
      sidebarObserver.disconnect();
      sidebarObserver = null;
    }
    observedSidebarEl = root;
    sidebarObserver = new MutationObserver(function (mutations) {
      if (disposed) return;
      var relevant = false;
      for (var i = 0; i < mutations.length; i += 1) {
        var m = mutations[i];
        if (aspAdapter.isInsidePluginUi(m.target)) continue;
        if (m.type === 'attributes') {
          var attr = m.attributeName || '';
          if (attr.indexOf('data-asp-') === 0) continue;
        }
        relevant = true;
        break;
      }
      if (relevant) {
        scheduleReconcile();
      }
    });
    sidebarObserver.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: aspAdapter.observeAttributes || ['class']
    });
  }

  function attachThemeObserver() {
    if (themeObserver) return;
    themeObserver = new MutationObserver(function () {
      if (disposed) return;
      syncThemeAttribute();
    });
    if (document.body) {
      themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'lang'] });
  }

  function reconcile() {
    if (disposed) return;
    rafId = 0;

    syncThemeAttribute();
    var health = aspAdapter.healthCheck();
    state.health = health;

    var detectedLang = aspAdapter.detectLanguage();
    state.lang = aspResolveLang(state.config.language, detectedLang);
    var cbs = buildCallbacks();

    // Keep the left-sidebar entry visible on every screen (including when paused or outside a conversation)
    aspNavEntryManager.render(state, cbs);

    if (!health.ok) {
      clearSidebarUi();
      if (aspSettingsModal.isOpen()) {
        aspSettingsModal.update(state, buildFullSettingsCallbacks());
      }
      return;
    }

    var catalog = aspAdapter.readFiberCatalog();
    if (catalog.projects.length > 0) {
      state.projects = catalog.projects;
    }
    if (catalog.convToProject && Object.keys(catalog.convToProject).length > 0) {
      state.convToProject = Object.assign({}, state.convToProject, catalog.convToProject);
    }

    var liveTitles = aspAdapter.readLiveTitles();
    state.liveTitles = Object.assign({}, state.liveTitles, liveTitles);

    state.activeConversationId = aspAdapter.getActiveConversationId();

    attachSidebarObserver();

    if (state.config.enabled === false) {
      clearSidebarUi();
      if (aspSettingsModal.isOpen()) {
        aspSettingsModal.update(state, buildFullSettingsCallbacks());
      }
      return;
    }

    aspRecentManager.render(state, cbs);
    aspStylingEngine.applyStyles(state, cbs);
    aspUnreadTracker.sync(state, cbs);
    if (aspSettingsModal.isOpen()) {
      aspSettingsModal.update(state, buildFullSettingsCallbacks());
    }
  }

  function scheduleReconcile() {
    if (disposed || rafId) return;
    rafId = requestAnimationFrame(reconcile);
  }

  function reportClientState() {
    if (disposed || !bridgeOrigin) return;
    var health = aspAdapter.healthCheck();
    state.health = health;
    var catalog = health.ok ? aspAdapter.readFiberCatalog() : { projects: [], convToProject: {}, sectionTitle: '' };
    var liveTitles = health.ok ? aspAdapter.readLiveTitles() : {};
    if (catalog.projects.length > 0) state.projects = catalog.projects;
    if (catalog.convToProject && Object.keys(catalog.convToProject).length > 0) {
      state.convToProject = Object.assign({}, state.convToProject, catalog.convToProject);
    }
    if (Object.keys(liveTitles).length > 0) {
      state.liveTitles = Object.assign({}, state.liveTitles, liveTitles);
    }
    var activeCid = aspAdapter.getActiveConversationId();
    state.activeConversationId = activeCid;

    var payload = {
      activeConversationId: activeCid,
      windowFocused: typeof document.hasFocus === 'function' ? document.hasFocus() : true,
      projects: state.projects,
      liveTitles: liveTitles,
      detectedLang: health.ok ? aspAdapter.detectLanguage() : (document.documentElement.lang || 'zh-CN'),
      adapterHealth: health
    };

    apiFetch(routes.clientState, {
      method: 'POST',
      body: payload
    }).catch(function () {
      // Ignore transient bridge disconnect
    });
  }

  function handleFocusOrBlur() {
    if (disposed) return;
    scheduleReconcile();
    reportClientState();
  }

  function handleLocationChange() {
    if (disposed) return;
    var cur = String(location.pathname || '');
    if (cur !== lastPathname) {
      lastPathname = cur;
      scheduleReconcile();
      reportClientState();
    }
  }

  function onServerPush(payload) {
    if (disposed) return;
    if (payload && typeof payload === 'object' && (payload.config || payload.unread || payload.recentItems)) {
      mergeSnapshot(payload);
      scheduleReconcile();
      return;
    }
    apiFetch(routes.snapshot).then(function (snap) {
      if (disposed) return;
      mergeSnapshot(snap);
      scheduleReconcile();
    }).catch(function () {
      scheduleReconcile();
    });
  }

  function removeResidualAttributes() {
    var all = document.querySelectorAll('*');
    for (var i = 0; i < all.length; i += 1) {
      var el = all[i];
      if (!el.attributes) continue;
      for (var j = el.attributes.length - 1; j >= 0; j -= 1) {
        var name = el.attributes[j].name;
        if (name.indexOf('data-asp-') === 0) {
          el.removeAttribute(name);
        }
      }
      if (el.classList && el.classList.contains('asp-list-host')) {
        el.classList.remove('asp-list-host');
      }
    }
    var injected = document.querySelectorAll('[data-asp-injected="true"], [data-asp-nav-entry], [data-asp-settings-modal], .asp-icon-slot, .asp-badge, .asp-edit-btn, .asp-row-edit-btn');
    for (var k = 0; k < injected.length; k += 1) {
      if (injected[k].parentElement) {
        injected[k].parentElement.removeChild(injected[k]);
      }
    }
  }

  function teardown() {
    if (disposed) return;
    disposed = true;

    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (sidebarObserver) {
      sidebarObserver.disconnect();
      sidebarObserver = null;
    }
    if (themeObserver) {
      themeObserver.disconnect();
      themeObserver = null;
    }

    window.removeEventListener('focus', handleFocusOrBlur);
    window.removeEventListener('blur', handleFocusOrBlur);
    window.removeEventListener('popstate', handleLocationChange);
    window.removeEventListener('hashchange', handleLocationChange);

    aspUnreadTracker.detach();
    aspSettingsModal.close();
    aspNavEntryManager.unmount();
    clearSidebarUi();

    if (styleEl && styleEl.parentElement) {
      styleEl.parentElement.removeChild(styleEl);
    }
    var leftoverStyle = document.getElementById(STYLE_ID);
    if (leftoverStyle && leftoverStyle.parentElement) {
      leftoverStyle.parentElement.removeChild(leftoverStyle);
    }

    removeResidualAttributes();

    if (window[SINGLETON_KEY] && window[SINGLETON_KEY].teardown === teardown) {
      delete window[SINGLETON_KEY];
    }
  }

  function getHealth() {
    return Object.assign({}, state.health);
  }

  function getState() {
    return {
      version: VERSION,
      lang: state.lang,
      activeConversationId: state.activeConversationId,
      enabled: state.config.enabled !== false,
      health: getHealth(),
      recentCount: state.recentItems.length,
      unreadCount: state.unread && state.unread.items ? Object.keys(state.unread.items).length : 0
    };
  }

  // Register singleton before async snapshot load
  window[SINGLETON_KEY] = {
    version: VERSION,
    onServerPush: onServerPush,
    teardown: teardown,
    getHealth: getHealth,
    getState: getState
  };

  // Mount CSS & observers
  mountStyles();
  attachThemeObserver();
  aspUnreadTracker.attach();

  window.addEventListener('focus', handleFocusOrBlur);
  window.addEventListener('blur', handleFocusOrBlur);
  window.addEventListener('popstate', handleLocationChange);
  window.addEventListener('hashchange', handleLocationChange);

  heartbeatTimer = setInterval(function () {
    if (disposed) return;
    var cur = String(location.pathname || '');
    if (cur !== lastPathname) {
      lastPathname = cur;
      scheduleReconcile();
    }
    reportClientState();
  }, 2000);

  // Initial snapshot & render
  apiFetch(routes.snapshot).then(function (snap) {
    if (disposed) return;
    mergeSnapshot(snap);
    reconcile();
    reportClientState();
  }).catch(function () {
    if (disposed) return;
    reconcile();
    reportClientState();
  });
})();
