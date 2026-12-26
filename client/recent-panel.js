/* global document, ASP_I18N, aspAdapter, aspCreateIconNode, aspOpenPopover */

/**
 * Shared client-side i18n, relative time, static UI SVG, and Recent Panel manager.
 */
function aspResolveLang(pref, detected) {
  'use strict';
  if (pref === 'zh-CN' || pref === 'en') return pref;
  var raw = String(detected || '').toLowerCase();
  if (raw.indexOf('en') === 0) return 'en';
  if (raw.indexOf('zh') === 0) return 'zh-CN';
  return 'zh-CN';
}

function aspTranslate(lang, key, vars) {
  'use strict';
  var dictMap = (typeof ASP_I18N === 'object' && ASP_I18N) ? ASP_I18N : {};
  var langKey = lang === 'en' ? 'en' : 'zh-CN';
  var dict = dictMap[langKey] || dictMap['zh-CN'] || {};
  var fallback = dictMap['zh-CN'] || {};
  var text = Object.prototype.hasOwnProperty.call(dict, key)
    ? dict[key]
    : (Object.prototype.hasOwnProperty.call(fallback, key) ? fallback[key] : key);
  if (vars && typeof vars === 'object') {
    var keys = Object.keys(vars);
    for (var i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      text = String(text).split('{' + k + '}').join(String(vars[k]));
    }
  }
  return text;
}

function aspFormatRelativeTime(timestampMs, lang, nowMs) {
  'use strict';
  var ts = Number(timestampMs || 0);
  if (!ts) return '';
  var now = typeof nowMs === 'number' ? nowMs : Date.now();
  var diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return aspTranslate(lang, 'timeNow');
  var diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return aspTranslate(lang, 'timeMin', { n: diffMin });
  var diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return aspTranslate(lang, 'timeHour', { n: diffHour });
  var diffDay = Math.floor(diffHour / 24);
  return aspTranslate(lang, 'timeDay', { n: diffDay });
}

function aspCreateStaticSvg(pathData, size) {
  'use strict';
  var ns = 'http://www.w3.org/2000/svg';
  var svg = document.createElementNS(ns, 'svg');
  var dim = String(size || 12);
  svg.setAttribute('width', dim);
  svg.setAttribute('height', dim);
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  var paths = Array.isArray(pathData) ? pathData : [pathData];
  for (var i = 0; i < paths.length; i += 1) {
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', paths[i]);
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.4');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
  }
  return svg;
}

var ASP_CHEVRON_PATH = 'M4 6l4 4 4-4';
var ASP_EDIT_PATH = 'M11.5 2.5l2 2L5 13H3v-2l8.5-8.5z';
var ASP_CLOSE_PATH = 'M4 4l8 8M12 4l-8 8';
var ASP_GEAR_PATHS = [
  'M8 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z',
  'M13.2 8a5.2 5.2 0 0 0-.1-.9l1.3-1-1.3-2.2-1.5.6a5 5 0 0 0-1.5-.9L9.8 2H7.2l-.3 1.6a5 5 0 0 0-1.5.9l-1.5-.6-1.3 2.2 1.3 1a5.2 5.2 0 0 0 0 1.8l-1.3 1 1.3 2.2 1.5-.6a5 5 0 0 0 1.5.9l.3 1.6h2.6l.3-1.6a5 5 0 0 0 1.5-.9l1.5.6 1.3-2.2-1.3-1c.1-.3.1-.6.1-.9Z'
];
var ASP_SIDEBAR_NAV_PATHS = [
  'M2.5 3.5h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z',
  'M6 3.5v9',
  'M3.5 6h1.2M3.5 8.2h1.2M3.5 10.4h1.2'
];

var aspRecentManager = (function createAspRecentManager() {
  'use strict';

  var hostEl = null;
  var panelEl = null;
  var chevronWrap = null;
  var titleTextEl = null;
  var unreadPillEl = null;
  var markAllBtnEl = null;
  var settingsBtnEl = null;
  var bodyEl = null;
  var emptyEl = null;
  var rowMap = new Map();
  var lastRenderCallbacks = null;
  var listHostAdded = false;

  function ensureMounted() {
    var list = aspAdapter.findVirtualList();
    if (!list || !list.parentElement) return null;
    var parent = list.parentElement;

    if (hostEl !== parent) {
      if (hostEl && listHostAdded) {
        hostEl.classList.remove('asp-list-host');
        listHostAdded = false;
      }
      hostEl = parent;
    }
    if (!hostEl.classList.contains('asp-list-host')) {
      hostEl.classList.add('asp-list-host');
      listHostAdded = true;
    }

    if (!panelEl) {
      panelEl = document.createElement('section');
      panelEl.setAttribute('data-asp-recent-panel', 'true');
      panelEl.setAttribute('data-asp-injected', 'true');

      var header = document.createElement('div');
      header.className = 'asp-recent-header';

      var toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'asp-recent-toggle';
      toggleBtn.addEventListener('click', function () {
        if (lastRenderCallbacks && typeof lastRenderCallbacks.onToggleCollapse === 'function') {
          lastRenderCallbacks.onToggleCollapse();
        }
      });

      chevronWrap = document.createElement('span');
      chevronWrap.className = 'asp-chevron';
      chevronWrap.appendChild(aspCreateStaticSvg(ASP_CHEVRON_PATH, 12));

      titleTextEl = document.createElement('span');
      toggleBtn.appendChild(chevronWrap);
      toggleBtn.appendChild(titleTextEl);

      var actions = document.createElement('div');
      actions.className = 'asp-recent-header-actions';

      unreadPillEl = document.createElement('span');
      unreadPillEl.className = 'asp-unread-pill';
      unreadPillEl.hidden = true;

      markAllBtnEl = document.createElement('button');
      markAllBtnEl.type = 'button';
      markAllBtnEl.className = 'asp-mark-all-btn';
      markAllBtnEl.hidden = true;
      markAllBtnEl.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (lastRenderCallbacks && typeof lastRenderCallbacks.onMarkAllRead === 'function') {
          lastRenderCallbacks.onMarkAllRead();
        }
      });

      settingsBtnEl = document.createElement('button');
      settingsBtnEl.type = 'button';
      settingsBtnEl.className = 'asp-settings-btn';
      settingsBtnEl.setAttribute('data-asp-injected', 'true');
      settingsBtnEl.appendChild(aspCreateStaticSvg(ASP_GEAR_PATHS, 12));
      settingsBtnEl.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (lastRenderCallbacks && typeof lastRenderCallbacks.onOpenSettings === 'function') {
          lastRenderCallbacks.onOpenSettings(settingsBtnEl);
        }
      });

      actions.appendChild(unreadPillEl);
      actions.appendChild(markAllBtnEl);
      actions.appendChild(settingsBtnEl);

      header.appendChild(toggleBtn);
      header.appendChild(actions);

      bodyEl = document.createElement('div');
      bodyEl.className = 'asp-recent-body';

      emptyEl = document.createElement('div');
      emptyEl.className = 'asp-recent-empty';
      emptyEl.hidden = true;

      panelEl.appendChild(header);
      panelEl.appendChild(bodyEl);
      panelEl.appendChild(emptyEl);
    }

    if (panelEl.parentElement !== parent || panelEl.nextElementSibling !== list) {
      parent.insertBefore(panelEl, list);
    }

    return panelEl;
  }

  function createRowRecord(cid) {
    var row = document.createElement('div');
    row.className = 'asp-recent-row';
    row.setAttribute('data-asp-recent-id', cid);
    row.setAttribute('role', 'button');
    row.tabIndex = 0;

    var lead = document.createElement('span');
    lead.className = 'asp-recent-lead';

    var title = document.createElement('span');
    title.className = 'asp-recent-title';

    var tail = document.createElement('span');
    tail.className = 'asp-recent-tail';

    var editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'asp-row-edit-btn';
    editBtn.appendChild(aspCreateStaticSvg(ASP_EDIT_PATH, 11));

    var rec = {
      cid: cid,
      row: row,
      lead: lead,
      title: title,
      tail: tail,
      editBtn: editBtn,
      leadSig: '',
      tailSig: '',
      projectId: '',
      label: ''
    };

    row.addEventListener('click', function () {
      if (lastRenderCallbacks && typeof lastRenderCallbacks.onSwitch === 'function') {
        lastRenderCallbacks.onSwitch(rec.cid, rec.projectId);
      } else {
        aspAdapter.switchConversation(rec.cid, rec.projectId);
      }
    });

    row.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        if (lastRenderCallbacks && typeof lastRenderCallbacks.onSwitch === 'function') {
          lastRenderCallbacks.onSwitch(rec.cid, rec.projectId);
        } else {
          aspAdapter.switchConversation(rec.cid, rec.projectId);
        }
      }
    });

    row.addEventListener('contextmenu', function (ev) {
      if (!ev.shiftKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (lastRenderCallbacks && typeof lastRenderCallbacks.onEditConversation === 'function') {
        lastRenderCallbacks.onEditConversation(rec.cid, rec.label, row, ev.clientX, ev.clientY);
      }
    });

    editBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (lastRenderCallbacks && typeof lastRenderCallbacks.onEditConversation === 'function') {
        lastRenderCallbacks.onEditConversation(rec.cid, rec.label, editBtn);
      }
    });

    row.appendChild(lead);
    row.appendChild(title);
    row.appendChild(tail);
    row.appendChild(editBtn);

    return rec;
  }

  function makeIconSignature(icon) {
    if (!icon || typeof icon !== 'object') return 'none';
    return String(icon.type || icon.kind || '') + ':' + String(icon.value || '');
  }

  function renderLead(rec, icon, colorKey, bootOpts) {
    var sig = makeIconSignature(icon) + '|' + String(colorKey || '');
    if (rec.leadSig === sig) return;
    rec.leadSig = sig;
    var node = icon ? aspCreateIconNode(icon, {
      bridgeOrigin: bootOpts.bridgeOrigin,
      bridgeToken: bootOpts.bridgeToken,
      className: 'asp-icon-slot'
    }) : null;
    if (node) {
      rec.lead.replaceChildren(node);
    } else {
      var dot = document.createElement('span');
      dot.className = 'asp-dot';
      rec.lead.replaceChildren(dot);
    }
  }

  function renderTail(rec, stateName, updatedAt, lang, isUnreadDone) {
    var timeLabel = aspFormatRelativeTime(updatedAt, lang);
    var sig = String(stateName || '') + '|' + String(timeLabel) + '|' + String(lang) + '|' + String(Boolean(isUnreadDone));
    if (rec.tailSig === sig) return;
    rec.tailSig = sig;

    if (stateName === 'waiting' || stateName === 'running' || isUnreadDone) {
      var badge = document.createElement('span');
      badge.className = 'asp-badge';
      badge.setAttribute('data-asp-state', stateName === 'waiting' ? 'waiting' : (stateName === 'running' ? 'running' : 'done'));
      var key = stateName === 'waiting' ? 'stateWaiting' : (stateName === 'running' ? 'stateRunning' : 'stateDone');
      badge.textContent = aspTranslate(lang, key);
      if (isUnreadDone && stateName !== 'waiting' && stateName !== 'running') {
        badge.title = aspTranslate(lang, 'dismissUnreadTitle');
        badge.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          if (lastRenderCallbacks && typeof lastRenderCallbacks.onAck === 'function') {
            lastRenderCallbacks.onAck(rec.cid);
          }
        });
      }
      rec.tail.replaceChildren(badge);
    } else {
      var tm = document.createElement('span');
      tm.className = 'asp-time';
      tm.textContent = timeLabel;
      rec.tail.replaceChildren(tm);
    }
  }

  function render(state, callbacks) {
    lastRenderCallbacks = callbacks || null;
    if (!ensureMounted()) return;

    var config = state.config || {};
    var recentCfg = config.recentPanel || {};
    var collapsed = Boolean(recentCfg.collapsed);
    var visibleRows = Math.max(3, Math.min(12, Number(recentCfg.visibleRows || 6)));
    var maxItems = Math.max(5, Math.min(40, Number(recentCfg.maxItems || 20)));
    var lang = state.lang || 'zh-CN';
    var bootOpts = state.boot || {};

    chevronWrap.setAttribute('data-asp-collapsed', collapsed ? 'true' : 'false');
    titleTextEl.textContent = aspTranslate(lang, 'recentTitle');
    markAllBtnEl.textContent = aspTranslate(lang, 'markAllRead');
    if (settingsBtnEl) {
      var settingsLabel = aspTranslate(lang, 'openSettings');
      settingsBtnEl.title = settingsLabel;
      settingsBtnEl.setAttribute('aria-label', settingsLabel);
    }

    var unreadItems = (state.unread && state.unread.items) ? state.unread.items : {};
    var unreadKeys = Object.keys(unreadItems);
    var doneCount = 0;
    for (var ui = 0; ui < unreadKeys.length; ui += 1) {
      var ue = unreadItems[unreadKeys[ui]];
      if (ue) {
        doneCount += 1;
      }
    }

    unreadPillEl.textContent = String(doneCount);
    unreadPillEl.hidden = doneCount <= 0;
    markAllBtnEl.hidden = doneCount <= 0;

    bodyEl.style.setProperty('--asp-recent-max-h', String(visibleRows * 32) + 'px');

    var rawItems = Array.isArray(state.recentItems) ? state.recentItems : [];
    var items = rawItems.slice(0, maxItems);

    if (collapsed) {
      bodyEl.hidden = true;
      emptyEl.hidden = true;
      return;
    }

    if (items.length === 0) {
      bodyEl.hidden = true;
      emptyEl.textContent = aspTranslate(lang, 'recentEmpty');
      emptyEl.hidden = false;
      return;
    }

    emptyEl.hidden = true;
    bodyEl.hidden = false;

    var prevScrollTop = bodyEl.scrollTop;
    var projectStyles = config.projects || {};
    var convStyles = config.conversations || {};
    var liveTitles = state.liveTitles || {};
    var activeCid = state.activeConversationId || '';

    var nextIds = new Set();
    var desiredOrder = [];

    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      if (!item || typeof item !== 'object') continue;
      var cid = String(item.conversationId || item.cascadeId || item.id || '').trim();
      if (!cid || nextIds.has(cid)) continue;
      nextIds.add(cid);

      var rec = rowMap.get(cid);
      if (!rec) {
        rec = createRowRecord(cid);
        rowMap.set(cid, rec);
      }

      var pid = String(item.projectId || (state.convToProject && state.convToProject[cid]) || '').trim();
      rec.projectId = pid;

      var displayTitle = liveTitles[cid] || item.title || cid.slice(0, 8);
      rec.label = displayTitle;
      if (rec.title.textContent !== displayTitle) {
        rec.title.textContent = displayTitle;
      }
      rec.row.title = displayTitle;
      rec.editBtn.title = aspTranslate(lang, 'editAppearance');
      rec.editBtn.setAttribute('aria-label', aspTranslate(lang, 'editAppearance'));

      var pStyle = (pid && projectStyles[pid]) ? projectStyles[pid] : null;
      var cStyle = convStyles[cid] ? convStyles[cid] : null;
      var projectColor = aspResolveProjectColor(pid, config);

      var effectiveColor = (cStyle && cStyle.color && cStyle.color !== 'none')
        ? cStyle.color
        : projectColor;
      var isOverride = Boolean(cStyle && cStyle.color && cStyle.color !== 'none');

      if (effectiveColor) {
        rec.row.setAttribute('data-asp-color', effectiveColor);
      } else {
        rec.row.removeAttribute('data-asp-color');
      }

      if (isOverride) {
        rec.row.setAttribute('data-asp-conv-override', 'true');
      } else {
        rec.row.removeAttribute('data-asp-conv-override');
      }

      if (cid === activeCid) {
        rec.row.setAttribute('data-asp-active', 'true');
      } else {
        rec.row.removeAttribute('data-asp-active');
      }

      var effectiveIcon = (cStyle && cStyle.icon) ? cStyle.icon : ((pStyle && pStyle.icon) ? pStyle.icon : null);
      renderLead(rec, effectiveIcon, effectiveColor, bootOpts);

      var uEntry = unreadItems[cid] || null;
      var stateName = String(item.runState || item.state || '');
      if (stateName === 'idle') stateName = '';
      var isUnreadDone = Boolean(uEntry || item.isUnread);
      var itemTs = Number(item.lastModifiedMs || item.updatedAt || (uEntry && uEntry.finishedAt) || 0);
      renderTail(rec, stateName, itemTs, lang, isUnreadDone);

      desiredOrder.push(rec.row);
    }

    // Prune stale rows
    rowMap.forEach(function (val, key) {
      if (!nextIds.has(key)) {
        if (val.row.parentElement === bodyEl) {
          bodyEl.removeChild(val.row);
        }
        rowMap.delete(key);
      }
    });

    // Reorder in place without wiping DOM when sequence already matches
    var cursor = bodyEl.firstElementChild;
    for (var j = 0; j < desiredOrder.length; j += 1) {
      var targetRow = desiredOrder[j];
      if (targetRow === cursor) {
        cursor = cursor.nextElementSibling;
      } else {
        bodyEl.insertBefore(targetRow, cursor);
      }
    }

    if (bodyEl.scrollTop !== prevScrollTop) {
      bodyEl.scrollTop = prevScrollTop;
    }
  }

  function unmount() {
    if (panelEl && panelEl.parentElement) {
      panelEl.parentElement.removeChild(panelEl);
    }
    if (hostEl && listHostAdded) {
      hostEl.classList.remove('asp-list-host');
    }
    rowMap.clear();
    panelEl = null;
    hostEl = null;
    chevronWrap = null;
    titleTextEl = null;
    unreadPillEl = null;
    markAllBtnEl = null;
    settingsBtnEl = null;
    bodyEl = null;
    emptyEl = null;
    listHostAdded = false;
    lastRenderCallbacks = null;
  }

  return {
    render: render,
    unmount: unmount
  };
})();
