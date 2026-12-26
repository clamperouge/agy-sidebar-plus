/* global document, window, location, history, PopStateEvent, CSS, getComputedStyle */

/**
 * Single DOM / React Fiber adapter layer for Antigravity 2.43+.
 * All host-specific selectors and Fiber traversals live exclusively in this file.
 */
var aspAdapter = (function createAspAdapter() {
  'use strict';

  var SEL_VIRTUAL_LIST = '[data-testid="conversation-list-sidebar"]';
  var SEL_SIDEBAR_ROOT = '[role="navigation"]';
  var SEL_PROJECT_CONTAINER = '[data-testid="project-header-container"]';
  var SEL_PROJECT_HEADER_BTN = '[data-testid="project-header"]';
  var SEL_PROJECT_DROP_ID = '[data-sidebar-section-drop-id]';
  var SEL_CONV_ROW = '[data-testid="conversation-row-sidebar"][data-cascade-id]';
  var SEL_CONV_ROW_SELECTED = '[data-testid="conversation-row-sidebar"][data-selected="true"]';
  var SEL_CONV_LINK = 'a[href^="/c/"]';
  var SEL_CONV_TITLE = 'div.grow.min-w-0';
  var SEL_CONV_META = 'div.shrink-0.ml-2';
  var SEL_CONV_ARCHIVE = 'button[data-testid="conversation-archive-button"]';
  var SEL_CONV_KEBAB = 'button[data-testid="conversation-kebab"]';
  var SEL_PLUGIN_POPOVER = '[data-asp-popover]';
  var SEL_PLUGIN_RECENT = '[data-asp-recent-panel]';
  var SEL_PLUGIN_MODAL = '[data-asp-settings-modal]';
  var SEL_PLUGIN_NAV = '[data-asp-nav-entry]';
  var SEL_PLUGINS_BTN = '[data-testid="plugins-button"]';
  var SEL_PLUGIN_INJECTED = '[data-asp-injected="true"], .asp-icon-slot, .asp-badge, .asp-edit-btn, .asp-row-edit-btn';
  var SEL_EDITABLE = '[contenteditable="true"], textarea';

  var MODIFIER_KEYS = {
    Shift: true,
    Control: true,
    Alt: true,
    Meta: true,
    CapsLock: true,
    Tab: true,
    Escape: true
  };

  function getReactFiber(el) {
    if (!el || typeof el !== 'object') return null;
    var keys = Object.keys(el);
    for (var i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      if (k.indexOf('__reactFiber$') === 0 || k.indexOf('__reactInternalInstance$') === 0) {
        return el[k];
      }
    }
    return null;
  }

  function escapeAttrValue(value) {
    var str = String(value || '');
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
      return CSS.escape(str);
    }
    return str.replace(/["\\]/g, '\\$&');
  }

  function findVirtualList() {
    return document.querySelector(SEL_VIRTUAL_LIST);
  }

  function findSidebarRoot() {
    var list = findVirtualList();
    if (!list) return null;
    return list.closest(SEL_SIDEBAR_ROOT);
  }

  function findSidebarNavGroup() {
    var pluginsBtn = document.querySelector(SEL_PLUGINS_BTN);
    if (!pluginsBtn) return null;
    var parent = pluginsBtn.parentElement;
    if (!parent) return null;
    var grandParent = parent.parentElement;
    if (grandParent && grandParent !== document.body && grandParent !== document.documentElement) {
      return grandParent;
    }
    if (parent.classList && parent.classList.contains('flex-col')) {
      return parent;
    }
    if (typeof getComputedStyle === 'function') {
      var cs = getComputedStyle(parent);
      if (cs.display === 'flex' && cs.flexDirection === 'column') {
        return parent;
      }
    }
    return parent;
  }

  function findProjectHeaderContainers() {
    var root = findSidebarRoot() || document;
    return Array.prototype.slice.call(root.querySelectorAll(SEL_PROJECT_CONTAINER));
  }

  function getProjectHeaderButton(container) {
    if (!container) return null;
    return container.querySelector(SEL_PROJECT_HEADER_BTN);
  }

  function getProjectHeaderTextHost(container) {
    var btn = getProjectHeaderButton(container);
    if (!btn) return null;
    var candidates = btn.querySelectorAll('span, div');
    for (var i = 0; i < candidates.length; i += 1) {
      var el = candidates[i];
      if (el.closest(SEL_PLUGIN_INJECTED)) continue;
      if (el.querySelector('svg')) continue;
      var txt = (el.textContent || '').trim();
      if (txt.length > 0 && el.children.length === 0) {
        return el.parentElement && el.parentElement !== btn ? el.parentElement : el;
      }
    }
    return btn;
  }

  function getProjectIdFromContainer(container) {
    if (!container) return '';
    var dropHost = container.closest(SEL_PROJECT_DROP_ID);
    if (dropHost) {
      var dropId = dropHost.getAttribute('data-sidebar-section-drop-id');
      if (dropId && dropId.trim()) return dropId.trim();
    }
    var btn = getProjectHeaderButton(container);
    var startEl = btn || container;
    var fiber = getReactFiber(startEl);
    var depth = 0;
    while (fiber && depth < 8) {
      var p = fiber.memoizedProps;
      if (p && typeof p === 'object') {
        var pid = p.projectId || p.rawId || p.brandedProjectId;
        if (typeof pid === 'string' && pid.trim()) {
          return pid.trim();
        }
      }
      fiber = fiber.return;
      depth += 1;
    }
    return '';
  }

  function findConversationRows() {
    var list = findVirtualList();
    if (!list) return [];
    return Array.prototype.slice.call(list.querySelectorAll(SEL_CONV_ROW));
  }

  function getConversationIdFromRow(row) {
    if (!row) return '';
    return (row.getAttribute('data-cascade-id') || '').trim();
  }

  function getConversationTitleContainer(row) {
    if (!row) return null;
    return row.querySelector(SEL_CONV_TITLE);
  }

  function getConversationMetaContainer(row) {
    if (!row) return null;
    return row.querySelector(SEL_CONV_META);
  }

  function getConversationActionAnchor(row) {
    if (!row) return null;
    return row.querySelector(SEL_CONV_ARCHIVE) || row.querySelector(SEL_CONV_KEBAB);
  }

  function getProjectIdFromRow(row, convMap) {
    var cid = getConversationIdFromRow(row);
    if (cid && convMap) {
      var entry = null;
      if (typeof convMap.get === 'function') {
        entry = convMap.get(cid);
      } else if (typeof convMap === 'object') {
        entry = convMap[cid];
      }
      if (typeof entry === 'string' && entry.trim()) return entry.trim();
      if (entry && typeof entry.projectId === 'string' && entry.projectId.trim()) {
        return entry.projectId.trim();
      }
    }
    var fiber = getReactFiber(row);
    var depth = 0;
    while (fiber && depth < 12) {
      var p = fiber.memoizedProps;
      if (p && typeof p === 'object') {
        if (typeof p.groupId === 'string' && p.groupId.trim()) return p.groupId.trim();
        if (typeof p.projectId === 'string' && p.projectId.trim()) return p.projectId.trim();
        if (p.item && typeof p.item === 'object') {
          if (typeof p.item.groupId === 'string' && p.item.groupId.trim()) return p.item.groupId.trim();
          if (typeof p.item.projectId === 'string' && p.item.projectId.trim()) return p.item.projectId.trim();
        }
      }
      fiber = fiber.return;
      depth += 1;
    }
    return '';
  }

  function readFiberCatalog() {
    var result = {
      projects: [],
      convToProject: {},
      sectionTitle: ''
    };
    var list = findVirtualList();
    if (!list) return result;
    var fiber = getReactFiber(list);
    var depth = 0;
    while (fiber && depth < 60) {
      var p = fiber.memoizedProps;
      if (p && Array.isArray(p.items)) {
        var looksValid = p.items.length === 0 || p.items.some(function (it) {
          return it && typeof it === 'object' && (
            it.type === 'header' || it.type === 'row' || it.type === 'section-header'
          );
        });
        if (looksValid && p.items.length > 0) {
          var seenProjects = {};
          for (var i = 0; i < p.items.length; i += 1) {
            var item = p.items[i];
            if (!item || typeof item !== 'object') continue;
            if (item.type === 'header') {
              var rawId = typeof item.id === 'string' ? item.id : '';
              var cleanId = rawId.indexOf('header-') === 0 ? rawId.slice(7) : rawId;
              if (cleanId && !seenProjects[cleanId]) {
                seenProjects[cleanId] = true;
                result.projects.push({
                  id: cleanId,
                  label: typeof item.label === 'string' ? item.label.trim() : cleanId
                });
              }
            } else if (item.type === 'row') {
              var cid = item.cascadeId || item.id;
              if (typeof cid === 'string' && cid && typeof item.groupId === 'string' && item.groupId) {
                result.convToProject[cid] = item.groupId;
              }
            } else if (item.type === 'section-header') {
              var title = item.title || item.dataTitle || '';
              if (!result.sectionTitle && typeof title === 'string' && title.trim()) {
                result.sectionTitle = title.trim();
              }
            }
          }
          return result;
        }
      }
      fiber = fiber.return;
      depth += 1;
    }
    return result;
  }

  function extractCleanText(root) {
    if (!root) return '';
    var parts = [];
    var walker = document.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */, null);
    var node = walker.nextNode();
    while (node) {
      var parent = node.parentElement;
      if (!parent || !parent.closest(SEL_PLUGIN_INJECTED)) {
        var val = node.nodeValue || '';
        if (val) parts.push(val);
      }
      node = walker.nextNode();
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function readLiveTitles() {
    var titles = {};
    var rows = findConversationRows();
    for (var i = 0; i < rows.length; i += 1) {
      var row = rows[i];
      var cid = getConversationIdFromRow(row);
      if (!cid) continue;
      var titleHost = getConversationTitleContainer(row);
      var text = extractCleanText(titleHost);
      if (text) {
        titles[cid] = text;
      }
    }
    return titles;
  }

  function getActiveConversationId() {
    var match = String(location.pathname || '').match(/^\/c\/([^/?#]+)/);
    if (match && match[1]) {
      try {
        return decodeURIComponent(match[1]);
      } catch (_err) {
        return match[1];
      }
    }
    var selected = document.querySelector(SEL_CONV_ROW_SELECTED);
    if (selected) {
      return getConversationIdFromRow(selected);
    }
    return '';
  }

  function isRouterCandidate(val) {
    return Boolean(
      val &&
      typeof val === 'object' &&
      typeof val.navigate === 'function' &&
      typeof val.parseLocation === 'function'
    );
  }

  function findTanStackRouter() {
    var root = findSidebarRoot() || findVirtualList() || document;
    var startEl = root.querySelector(SEL_CONV_LINK) || findVirtualList() || document.body;
    if (!startEl) return null;
    var fiber = getReactFiber(startEl);
    var depth = 0;
    while (fiber && depth < 280) {
      var p = fiber.memoizedProps;
      if (p && typeof p === 'object') {
        if (isRouterCandidate(p.value)) return p.value;
        if (isRouterCandidate(p.router)) return p.router;
      }
      var pp = fiber.pendingProps;
      if (pp && typeof pp === 'object') {
        if (isRouterCandidate(pp.value)) return pp.value;
        if (isRouterCandidate(pp.router)) return pp.router;
      }
      var st = fiber.memoizedState;
      var stDepth = 0;
      while (st && stDepth < 16) {
        if (isRouterCandidate(st.memoizedState)) return st.memoizedState;
        st = st.next;
        stDepth += 1;
      }
      fiber = fiber.return;
      depth += 1;
    }
    return null;
  }

  function switchConversation(cascadeId, projectId) {
    if (!cascadeId) return false;
    var idStr = String(cascadeId).trim();
    if (!idStr) return false;

    // Path 1: Click real DOM anchor if visible in virtual list
    var sel = '[data-testid="conversation-row-sidebar"][data-cascade-id="' + escapeAttrValue(idStr) + '"] a[href]';
    var anchor = document.querySelector(sel);
    if (anchor && typeof anchor.click === 'function') {
      anchor.click();
      return true;
    }

    // Path 2: TanStack Router instance discovered via Fiber Context
    try {
      var router = findTanStackRouter();
      if (router) {
        var opts = { to: '/c/' + idStr };
        if (projectId && String(projectId).trim()) {
          opts.search = { project: String(projectId).trim() };
        }
        router.navigate(opts);
        return true;
      }
    } catch (_err) {
      // Fallback to History API below
    }

    // Path 3: History API fallback
    try {
      var url = '/c/' + encodeURIComponent(idStr);
      if (projectId && String(projectId).trim()) {
        url += '?project=' + encodeURIComponent(String(projectId).trim());
      }
      history.pushState(null, '', url);
      window.dispatchEvent(new PopStateEvent('popstate'));
      return true;
    } catch (_err2) {
      return false;
    }
  }

  function parseLuminance(colorStr) {
    if (!colorStr) return null;
    var m = String(colorStr).match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/);
    if (!m) return null;
    var alpha = m[4] === undefined ? 1 : parseFloat(m[4]);
    if (alpha === 0) return null;
    var r = parseInt(m[1], 10) / 255;
    var g = parseInt(m[2], 10) / 255;
    var b = parseInt(m[3], 10) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function isDarkTheme() {
    var body = document.body;
    var html = document.documentElement;
    if (body && body.classList.contains('theme-dark')) return true;
    if (html && html.classList.contains('dark')) return true;
    if (body && body.classList.contains('theme-light')) return false;
    if (html && html.classList.contains('light')) return false;
    var root = findSidebarRoot() || body || html;
    if (root && typeof getComputedStyle === 'function') {
      var lum = parseLuminance(getComputedStyle(root).backgroundColor);
      if (lum !== null) return lum < 0.45;
    }
    return false;
  }

  function detectLanguage() {
    var cat = readFiberCatalog();
    if (cat.sectionTitle === '项目') return 'zh-CN';
    if (cat.sectionTitle === 'Projects') return 'en';
    var htmlLang = (document.documentElement && document.documentElement.lang) || '';
    if (htmlLang) return htmlLang;
    return (typeof navigator !== 'undefined' && navigator.language) || 'zh-CN';
  }

  function isInsidePluginUi(node) {
    if (!node) return false;
    var el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || typeof el.closest !== 'function') return false;
    if (
      el.closest(SEL_PLUGIN_RECENT) ||
      el.closest(SEL_PLUGIN_POPOVER) ||
      el.closest(SEL_PLUGIN_MODAL) ||
      el.closest(SEL_PLUGIN_NAV)
    ) {
      return true;
    }
    if (el.getAttribute('data-asp-injected') === 'true') return true;
    if (el.closest('[data-asp-injected="true"]')) return true;
    return false;
  }

  function isRightPaneInteraction(ev) {
    if (!ev) return false;
    var target = ev.target && ev.target.nodeType === 1
      ? ev.target
      : (ev.target && ev.target.parentElement ? ev.target.parentElement : null);

    if (target) {
      if (
        target.closest(SEL_PLUGIN_POPOVER) ||
        target.closest(SEL_PLUGIN_RECENT) ||
        target.closest(SEL_PLUGIN_MODAL) ||
        target.closest(SEL_PLUGIN_NAV)
      ) {
        return false;
      }
      var sidebar = findSidebarRoot();
      if (sidebar && sidebar.contains(target)) {
        return false;
      }
      if (target.matches(SEL_EDITABLE) || target.closest(SEL_EDITABLE)) {
        return true;
      }
    }

    if (ev.type === 'keydown') {
      if (MODIFIER_KEYS[ev.key]) return false;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return false;
      return true;
    }

    if (typeof ev.clientX === 'number') {
      var sb = findSidebarRoot();
      if (sb && typeof sb.getBoundingClientRect === 'function') {
        var rect = sb.getBoundingClientRect();
        if (rect.width > 0 && ev.clientX > rect.right) {
          return true;
        }
      }
    }

    return false;
  }

  function healthCheck() {
    var missing = [];
    if (!findVirtualList()) missing.push('conversation-list-sidebar');
    if (!findSidebarRoot()) missing.push('role-navigation');
    return {
      ok: missing.length === 0,
      missing: missing
    };
  }

  return {
    observeAttributes: ['data-cascade-id', 'data-selected', 'data-sidebar-section-drop-id', 'class'],
    getReactFiber: getReactFiber,
    findVirtualList: findVirtualList,
    findSidebarRoot: findSidebarRoot,
    findSidebarNavGroup: findSidebarNavGroup,
    findProjectHeaderContainers: findProjectHeaderContainers,
    getProjectHeaderButton: getProjectHeaderButton,
    getProjectHeaderTextHost: getProjectHeaderTextHost,
    getProjectIdFromContainer: getProjectIdFromContainer,
    findConversationRows: findConversationRows,
    getConversationIdFromRow: getConversationIdFromRow,
    getConversationTitleContainer: getConversationTitleContainer,
    getConversationMetaContainer: getConversationMetaContainer,
    getConversationActionAnchor: getConversationActionAnchor,
    getProjectIdFromRow: getProjectIdFromRow,
    readFiberCatalog: readFiberCatalog,
    readLiveTitles: readLiveTitles,
    getActiveConversationId: getActiveConversationId,
    switchConversation: switchConversation,
    isDarkTheme: isDarkTheme,
    detectLanguage: detectLanguage,
    isInsidePluginUi: isInsidePluginUi,
    isRightPaneInteraction: isRightPaneInteraction,
    healthCheck: healthCheck
  };
})();
