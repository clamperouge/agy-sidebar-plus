/* global document, aspAdapter, aspTranslate */

/**
 * Tracks right-pane user interactions for passive unread acknowledgement,
 * synchronizes active highlight across native & recent rows, and manages
 * restrained status badges on native conversation rows.
 */
var aspUnreadTracker = (function createAspUnreadTracker() {
  'use strict';

  var attached = false;
  var debounceTimer = null;
  var currentCallbacks = null;
  var currentUnreadItems = {};
  var currentActiveCid = '';
  var currentLang = 'zh-CN';

  function isUnreadAckable(cid) {
    if (!cid || !currentUnreadItems) return false;
    return Boolean(currentUnreadItems[cid]);
  }

  function handleRightPaneEvent(ev) {
    if (!aspAdapter.isRightPaneInteraction(ev)) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      debounceTimer = null;
      var activeCid = aspAdapter.getActiveConversationId() || currentActiveCid;
      if (activeCid && isUnreadAckable(activeCid)) {
        if (currentCallbacks && typeof currentCallbacks.onAck === 'function') {
          currentCallbacks.onAck(activeCid);
        }
      }
    }, 120);
  }

  function attach() {
    if (attached) return;
    attached = true;
    document.addEventListener('pointerdown', handleRightPaneEvent, true);
    document.addEventListener('focusin', handleRightPaneEvent, true);
    document.addEventListener('keydown', handleRightPaneEvent, true);
    document.addEventListener('wheel', handleRightPaneEvent, { capture: true, passive: true });
  }

  function detach() {
    if (!attached) return;
    attached = false;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    document.removeEventListener('pointerdown', handleRightPaneEvent, true);
    document.removeEventListener('focusin', handleRightPaneEvent, true);
    document.removeEventListener('keydown', handleRightPaneEvent, true);
    document.removeEventListener('wheel', handleRightPaneEvent, true);
  }

  function clearNativeBadges(row) {
    if (!row) return;
    var existing = row.querySelectorAll('.asp-badge-native');
    for (var i = 0; i < existing.length; i += 1) {
      if (existing[i].parentElement) {
        existing[i].parentElement.removeChild(existing[i]);
      }
    }
    delete row.dataset.aspBadgeSig;
  }

  function renderNativeBadge(row, cid, runState, isUnreadDone, lang) {
    var stateName = (runState === 'waiting' || runState === 'running')
      ? runState
      : (isUnreadDone ? 'done' : '');
    if (!stateName) {
      if (row.dataset.aspBadgeSig) clearNativeBadges(row);
      return;
    }

    var sig = cid + '|' + stateName + '|' + lang;
    if (row.dataset.aspBadgeSig === sig) return;

    clearNativeBadges(row);
    row.dataset.aspBadgeSig = sig;

    var metaHost = aspAdapter.getConversationMetaContainer(row);
    var anchorHost = metaHost || aspAdapter.getConversationTitleContainer(row) || row;
    if (!anchorHost) return;

    var badge = document.createElement('span');
    badge.className = 'asp-badge asp-badge-native';
    badge.setAttribute('data-asp-injected', 'true');
    badge.setAttribute('data-asp-state', stateName);

    var key = stateName === 'waiting' ? 'stateWaiting' : (stateName === 'running' ? 'stateRunning' : 'stateDone');
    badge.textContent = aspTranslate(lang, key);

    if (stateName === 'done') {
      badge.title = aspTranslate(lang, 'dismissUnreadTitle');
      badge.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var liveCid = aspAdapter.getConversationIdFromRow(row) || cid;
        if (currentCallbacks && typeof currentCallbacks.onAck === 'function') {
          currentCallbacks.onAck(liveCid);
        }
      });
    }

    anchorHost.insertBefore(badge, anchorHost.firstChild);
  }

  function sync(state, callbacks) {
    currentCallbacks = callbacks || null;
    currentUnreadItems = (state.unread && state.unread.items) ? state.unread.items : {};
    currentActiveCid = state.activeConversationId || aspAdapter.getActiveConversationId() || '';
    currentLang = state.lang || 'zh-CN';

    var recentById = {};
    var recentList = Array.isArray(state.recentItems) ? state.recentItems : [];
    for (var ri = 0; ri < recentList.length; ri += 1) {
      var rit = recentList[ri];
      var rkey = rit && (rit.conversationId || rit.cascadeId || rit.id);
      if (rkey) recentById[rkey] = rit;
    }

    // Sync active highlight & status badges on bottom native rows
    var rows = aspAdapter.findConversationRows();
    for (var i = 0; i < rows.length; i += 1) {
      var row = rows[i];
      var cid = aspAdapter.getConversationIdFromRow(row);
      if (!cid) continue;

      if (cid === currentActiveCid) {
        row.setAttribute('data-asp-active', 'true');
      } else {
        row.removeAttribute('data-asp-active');
      }

      var rItem = recentById[cid] || null;
      var runState = rItem ? String(rItem.runState || rItem.state || '') : '';
      var isUnreadDone = Boolean(currentUnreadItems[cid]);
      renderNativeBadge(row, cid, runState, isUnreadDone, currentLang);
    }

    // Sync active highlight on top recent rows
    var recentRows = document.querySelectorAll('[data-asp-recent-id]');
    for (var j = 0; j < recentRows.length; j += 1) {
      var rr = recentRows[j];
      var rcid = rr.getAttribute('data-asp-recent-id') || '';
      if (rcid && rcid === currentActiveCid) {
        rr.setAttribute('data-asp-active', 'true');
      } else {
        rr.removeAttribute('data-asp-active');
      }
    }
  }

  function clearAll() {
    var rows = aspAdapter.findConversationRows();
    for (var i = 0; i < rows.length; i += 1) {
      rows[i].removeAttribute('data-asp-active');
      clearNativeBadges(rows[i]);
    }
    var recentRows = document.querySelectorAll('[data-asp-recent-id]');
    for (var j = 0; j < recentRows.length; j += 1) {
      recentRows[j].removeAttribute('data-asp-active');
    }
  }

  return {
    attach: attach,
    detach: detach,
    sync: sync,
    clearAll: clearAll
  };
})();
