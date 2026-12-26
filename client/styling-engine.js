/* global document, aspAdapter, aspCreateStaticSvg, aspTranslate, ASP_EDIT_PATH */

/**
 * Applies project and per-conversation colors/icons to native sidebar DOM.
 * Enforces strict <img> rendering for uploaded icons (zero inline user SVG)
 * and safe cleanup when virtual list DOM rows are recycled.
 */
var ASP_ICON_ASSET_RE = /^icons\/[a-f0-9]{16,64}\.(png|webp|svg)$/i;

function aspGetAutoProjectColor(projectId) {
  'use strict';
  var raw = String(projectId || '').trim();
  if (!raw || raw === 'outside-of-project' || raw === 'default-cli-project') return '';
  var keys = (typeof ASP_PALETTE === 'object' && ASP_PALETTE && Array.isArray(ASP_PALETTE.colorKeys))
    ? ASP_PALETTE.colorKeys
    : [];
  if (!keys.length) return '';
  var hash = 0x811c9dc5;
  for (var i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return keys[hash % keys.length];
}

function aspResolveProjectColor(projectId, config) {
  'use strict';
  var pid = String(projectId || '').trim();
  if (!pid) return '';
  var entry = (config && config.projects && config.projects[pid]) || null;
  if (entry && entry.color === 'none') return '';
  if (entry && entry.color) return String(entry.color);
  if (!config || config.autoProjectColors !== false) {
    return aspGetAutoProjectColor(pid);
  }
  return '';
}

function aspBuildAssetIconUrl(iconValue, bridgeOrigin, bridgeToken) {
  'use strict';
  if (!iconValue || !ASP_ICON_ASSET_RE.test(String(iconValue))) return '';
  var origin = String(bridgeOrigin || '').replace(/\/+$/, '');
  if (!origin) return '';
  var fileName = String(iconValue).replace(/^icons\//i, '');
  var prefix = (typeof ASP_ROUTES === 'object' && ASP_ROUTES && ASP_ROUTES.iconPrefix)
    ? ASP_ROUTES.iconPrefix
    : '/api/icon/';
  return origin + prefix + encodeURIComponent(fileName) + '?token=' + encodeURIComponent(String(bridgeToken || ''));
}

function aspCreateIconNode(icon, opts) {
  'use strict';
  if (!icon || typeof icon !== 'object') return null;
  var options = opts || {};
  var kind = String(icon.type || icon.kind || '');
  var value = String(icon.value || '');
  if (!value) return null;

  var slot = document.createElement('span');
  slot.className = options.className || 'asp-icon-slot';
  slot.setAttribute('data-asp-injected', 'true');

  if (kind === 'asset') {
    var src = aspBuildAssetIconUrl(value, options.bridgeOrigin, options.bridgeToken);
    if (!src) return null;
    var img = document.createElement('img');
    img.className = 'asp-icon-img';
    img.src = src;
    img.alt = '';
    img.setAttribute('draggable', 'false');
    img.setAttribute('referrerpolicy', 'no-referrer');
    slot.appendChild(img);
    return slot;
  }

  if (kind === 'emoji') {
    var emojiSpan = document.createElement('span');
    emojiSpan.className = 'asp-icon-emoji';
    emojiSpan.textContent = value;
    slot.appendChild(emojiSpan);
    return slot;
  }

  return null;
}

var aspStylingEngine = (function createAspStylingEngine() {
  'use strict';

  var currentCallbacks = null;
  var currentLang = 'zh-CN';
  var boundProjectListeners = new WeakMap();
  var boundRowListeners = new WeakMap();
  var trackedProjectEls = new Set();
  var trackedRowEls = new Set();

  function makeStyleSig(styleObj) {
    if (!styleObj || typeof styleObj !== 'object') return '';
    var c = styleObj.color && styleObj.color !== 'none' ? String(styleObj.color) : '';
    var ik = styleObj.icon && (styleObj.icon.type || styleObj.icon.kind) ? String(styleObj.icon.type || styleObj.icon.kind) : '';
    var iv = styleObj.icon && styleObj.icon.value ? String(styleObj.icon.value) : '';
    return c + '|' + ik + ':' + iv;
  }

  function removeInjected(parent, selector) {
    if (!parent) return;
    var nodes = parent.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i += 1) {
      if (nodes[i].parentElement) {
        nodes[i].parentElement.removeChild(nodes[i]);
      }
    }
  }

  function clearProjectContainer(container) {
    if (!container) return;
    container.removeAttribute('data-asp-project-styled');
    container.removeAttribute('data-asp-has-icon');
    container.removeAttribute('data-asp-color');
    delete container.dataset.aspPid;
    delete container.dataset.aspSig;
    var listener = boundProjectListeners.get(container);
    if (listener) {
      container.removeEventListener('contextmenu', listener);
      boundProjectListeners.delete(container);
    }
    trackedProjectEls.delete(container);
    delete container.dataset.aspBoundProject;
    removeInjected(container, '.asp-icon-slot, .asp-edit-btn');
  }

  function clearRowStyles(row) {
    if (!row) return;
    row.removeAttribute('data-asp-color');
    row.removeAttribute('data-asp-inherit');
    row.removeAttribute('data-asp-conv-override');
    row.removeAttribute('data-asp-active');
    delete row.dataset.aspStyledCid;
    delete row.dataset.aspStyleSig;
    delete row.dataset.aspBadgeSig;
    if (row.dataset.aspOrigRowBg !== undefined) {
      if (row.dataset.aspOrigRowBg) {
        row.style.setProperty('--row-bg', row.dataset.aspOrigRowBg);
      } else {
        row.style.removeProperty('--row-bg');
      }
      delete row.dataset.aspOrigRowBg;
    }
    removeInjected(row, '.asp-icon-slot, .asp-row-edit-btn, .asp-badge-native');
  }

  function unbindRowListener(row) {
    if (!row) return;
    var listener = boundRowListeners.get(row);
    if (listener) {
      row.removeEventListener('contextmenu', listener);
      boundRowListeners.delete(row);
    }
    trackedRowEls.delete(row);
    delete row.dataset.aspBoundRow;
  }

  function bindProjectInteractions(container) {
    if (boundProjectListeners.has(container)) return;
    var handler = function (ev) {
      if (!ev.shiftKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      var pid = container.dataset.aspPid || aspAdapter.getProjectIdFromContainer(container);
      if (!pid) return;
      var btn = aspAdapter.getProjectHeaderButton(container);
      var label = btn ? (btn.textContent || '').trim() : pid;
      if (currentCallbacks && typeof currentCallbacks.onEditProject === 'function') {
        currentCallbacks.onEditProject(pid, label, container, ev.clientX, ev.clientY);
      }
    };
    boundProjectListeners.set(container, handler);
    trackedProjectEls.add(container);
    container.dataset.aspBoundProject = '1';
    container.addEventListener('contextmenu', handler);
  }

  function ensureProjectEditButton(container) {
    var existing = container.querySelector('.asp-edit-btn');
    if (existing) {
      existing.title = aspTranslate(currentLang, 'editAppearance');
      existing.setAttribute('aria-label', aspTranslate(currentLang, 'editAppearance'));
      return existing;
    }
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'asp-edit-btn';
    btn.setAttribute('data-asp-injected', 'true');
    btn.title = aspTranslate(currentLang, 'editAppearance');
    btn.setAttribute('aria-label', aspTranslate(currentLang, 'editAppearance'));
    btn.appendChild(aspCreateStaticSvg(ASP_EDIT_PATH, 11));
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      var pid = container.dataset.aspPid || aspAdapter.getProjectIdFromContainer(container);
      if (!pid) return;
      var headerBtn = aspAdapter.getProjectHeaderButton(container);
      var label = headerBtn ? (headerBtn.textContent || '').trim() : pid;
      if (currentCallbacks && typeof currentCallbacks.onEditProject === 'function') {
        currentCallbacks.onEditProject(pid, label, btn);
      }
    });
    // Mounted strictly as sibling inside project-header-container (never nested inside native button)
    container.appendChild(btn);
    return btn;
  }

  function bindRowInteractions(row) {
    if (boundRowListeners.has(row)) return;
    var handler = function (ev) {
      if (!ev.shiftKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      var cid = aspAdapter.getConversationIdFromRow(row);
      if (!cid) return;
      var titleHost = aspAdapter.getConversationTitleContainer(row);
      var label = titleHost ? (titleHost.textContent || '').trim() : cid;
      if (currentCallbacks && typeof currentCallbacks.onEditConversation === 'function') {
        currentCallbacks.onEditConversation(cid, label, row, ev.clientX, ev.clientY);
      }
    };
    boundRowListeners.set(row, handler);
    row.dataset.aspBoundRow = '1';
    row.addEventListener('contextmenu', handler);
  }

  function ensureRowEditButton(row) {
    var existing = row.querySelector('.asp-row-edit-btn');
    if (existing) {
      existing.title = aspTranslate(currentLang, 'editAppearance');
      existing.setAttribute('aria-label', aspTranslate(currentLang, 'editAppearance'));
      return existing;
    }
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'asp-row-edit-btn';
    btn.setAttribute('data-asp-injected', 'true');
    btn.title = aspTranslate(currentLang, 'editAppearance');
    btn.setAttribute('aria-label', aspTranslate(currentLang, 'editAppearance'));
    btn.appendChild(aspCreateStaticSvg(ASP_EDIT_PATH, 11));
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      var cid = aspAdapter.getConversationIdFromRow(row);
      if (!cid) return;
      var titleHost = aspAdapter.getConversationTitleContainer(row);
      var label = titleHost ? (titleHost.textContent || '').trim() : cid;
      if (currentCallbacks && typeof currentCallbacks.onEditConversation === 'function') {
        currentCallbacks.onEditConversation(cid, label, btn);
      }
    });
    row.appendChild(btn);
    return btn;
  }

  function applyStyles(state, callbacks) {
    currentCallbacks = callbacks || null;
    currentLang = state.lang || 'zh-CN';

    var config = state.config || {};
    var projectStyles = config.projects || {};
    var convStyles = config.conversations || {};
    var convToProject = state.convToProject || {};
    var bootOpts = state.boot || {};

    // 1. Project headers
    var containers = aspAdapter.findProjectHeaderContainers();
    for (var i = 0; i < containers.length; i += 1) {
      var container = containers[i];
      var pid = aspAdapter.getProjectIdFromContainer(container);
      if (!pid) continue;

      var pStyle = projectStyles[pid] || null;
      var effectiveProjectColor = aspResolveProjectColor(pid, config);
      var pSig = effectiveProjectColor + '|' + makeStyleSig(pStyle);

      bindProjectInteractions(container);
      ensureProjectEditButton(container);

      if (container.dataset.aspPid === pid && container.dataset.aspSig === pSig) {
        continue;
      }

      container.dataset.aspPid = pid;
      container.dataset.aspSig = pSig;

      // Clear old icon inside this project header
      var oldIcons = container.querySelectorAll('.asp-icon-slot');
      for (var oi = 0; oi < oldIcons.length; oi += 1) {
        if (oldIcons[oi].parentElement) oldIcons[oi].parentElement.removeChild(oldIcons[oi]);
      }

      if (effectiveProjectColor) {
        container.setAttribute('data-asp-project-styled', 'true');
        container.setAttribute('data-asp-color', effectiveProjectColor);
      } else {
        container.removeAttribute('data-asp-project-styled');
        container.removeAttribute('data-asp-color');
      }

      var hasAppliedIcon = false;
      if (pStyle && pStyle.icon) {
        var iconNode = aspCreateIconNode(pStyle.icon, {
          bridgeOrigin: bootOpts.bridgeOrigin,
          bridgeToken: bootOpts.bridgeToken,
          className: 'asp-icon-slot'
        });
        if (iconNode) {
          var textHost = aspAdapter.getProjectHeaderTextHost(container);
          if (textHost) {
            textHost.insertBefore(iconNode, textHost.firstChild);
            hasAppliedIcon = true;
          }
        }
      }
      if (hasAppliedIcon) {
        container.setAttribute('data-asp-has-icon', 'true');
      } else {
        container.removeAttribute('data-asp-has-icon');
      }
    }

    // 2. Native conversation rows
    var rows = aspAdapter.findConversationRows();
    for (var r = 0; r < rows.length; r += 1) {
      var row = rows[r];
      var cid = aspAdapter.getConversationIdFromRow(row);
      if (!cid) continue;

      // Clean recycled virtual-list DOM nodes immediately
      if (row.dataset.aspStyledCid && row.dataset.aspStyledCid !== cid) {
        clearRowStyles(row);
      }

      if (row.dataset.aspOrigRowBg === undefined) {
        row.dataset.aspOrigRowBg = row.style.getPropertyValue('--row-bg') || '';
      }

      var rowPid = aspAdapter.getProjectIdFromRow(row, convToProject);
      var effectiveInheritedColor = aspResolveProjectColor(rowPid, config);
      var overrideStyle = convStyles[cid] || null;

      var overrideColor = (overrideStyle && overrideStyle.color && overrideStyle.color !== 'none') ? overrideStyle.color : '';
      var inheritColor = (!overrideColor && effectiveInheritedColor) ? effectiveInheritedColor : '';
      var rowIcon = (overrideStyle && overrideStyle.icon) ? overrideStyle.icon : null;
      var rowSig = rowPid + '|' + overrideColor + '|' + inheritColor + '|' + makeStyleSig(rowIcon ? { icon: rowIcon } : null);

      bindRowInteractions(row);
      ensureRowEditButton(row);

      if (row.dataset.aspStyledCid === cid && row.dataset.aspStyleSig === rowSig) {
        continue;
      }

      row.dataset.aspStyledCid = cid;
      row.dataset.aspStyleSig = rowSig;

      // Remove old icon before re-inserting
      removeInjected(row, '.asp-icon-slot');

      if (overrideColor) {
        row.setAttribute('data-asp-color', overrideColor);
        row.setAttribute('data-asp-conv-override', 'true');
        row.removeAttribute('data-asp-inherit');
      } else if (inheritColor) {
        row.setAttribute('data-asp-color', inheritColor);
        row.setAttribute('data-asp-inherit', 'true');
        row.removeAttribute('data-asp-conv-override');
      } else {
        row.removeAttribute('data-asp-color');
        row.removeAttribute('data-asp-inherit');
        row.removeAttribute('data-asp-conv-override');
      }

      if (rowIcon) {
        var rIconNode = aspCreateIconNode(rowIcon, {
          bridgeOrigin: bootOpts.bridgeOrigin,
          bridgeToken: bootOpts.bridgeToken,
          className: 'asp-icon-slot'
        });
        if (rIconNode) {
          var titleHost = aspAdapter.getConversationTitleContainer(row);
          if (titleHost) {
            titleHost.insertBefore(rIconNode, titleHost.firstChild);
          }
        }
      }
    }
  }

  function clearAll() {
    var containers = aspAdapter.findProjectHeaderContainers();
    for (var i = 0; i < containers.length; i += 1) {
      clearProjectContainer(containers[i]);
    }
    trackedProjectEls.forEach(function (el) {
      var fn = boundProjectListeners.get(el);
      if (fn) el.removeEventListener('contextmenu', fn);
      boundProjectListeners.delete(el);
      if (el.dataset) delete el.dataset.aspBoundProject;
    });
    trackedProjectEls.clear();

    var rows = aspAdapter.findConversationRows();
    for (var j = 0; j < rows.length; j += 1) {
      clearRowStyles(rows[j]);
      unbindRowListener(rows[j]);
    }
    trackedRowEls.forEach(function (el) {
      var fn = boundRowListeners.get(el);
      if (fn) el.removeEventListener('contextmenu', fn);
      boundRowListeners.delete(el);
      if (el.dataset) delete el.dataset.aspBoundRow;
    });
    trackedRowEls.clear();
  }

  return {
    applyStyles: applyStyles,
    clearRowStyles: clearRowStyles,
    clearAll: clearAll
  };
})();
