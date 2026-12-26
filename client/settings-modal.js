/* global document, window, FileReader, ASP_PALETTE, ASP_QUICK_EMOJIS, ASP_ICON_MAX_BYTES, ASP_SIDEBAR_NAV_PATHS, ASP_CHEVRON_PATH, ASP_CLOSE_PATH, aspAdapter, aspTranslate, aspCreateStaticSvg, aspCreateIconNode, aspResolveProjectColor, aspQuickPopover */

/**
 * Persistent left-sidebar navigation entry and in-app full settings modal.
 * Works on every Antigravity screen (Home, New Chat, Plugins, Conversations)
 * using safe DOM APIs and the authenticated loopback Bridge API.
 */
var aspNavEntryManager = (function createAspNavEntryManager() {
  'use strict';

  var btnEl = null;
  var labelEl = null;
  var pillEl = null;
  var lastOnOpen = null;

  function ensureButton() {
    if (btnEl) return btnEl;
    btnEl = document.createElement('button');
    btnEl.type = 'button';
    btnEl.className = 'asp-nav-btn';
    btnEl.setAttribute('data-asp-nav-entry', 'true');
    btnEl.setAttribute('data-asp-injected', 'true');

    var main = document.createElement('span');
    main.className = 'asp-nav-btn-main';

    var iconWrap = document.createElement('span');
    iconWrap.className = 'asp-nav-btn-icon';
    iconWrap.appendChild(aspCreateStaticSvg(ASP_SIDEBAR_NAV_PATHS, 15));

    labelEl = document.createElement('span');
    labelEl.className = 'asp-nav-btn-label';

    main.appendChild(iconWrap);
    main.appendChild(labelEl);

    pillEl = document.createElement('span');
    pillEl.className = 'asp-nav-btn-pill';
    pillEl.hidden = true;

    btnEl.appendChild(main);
    btnEl.appendChild(pillEl);

    btnEl.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (typeof lastOnOpen === 'function') {
        lastOnOpen();
      }
    });

    return btnEl;
  }

  function render(state, callbacks) {
    lastOnOpen = callbacks && typeof callbacks.onOpenFullSettings === 'function'
      ? callbacks.onOpenFullSettings
      : null;

    var navGroup = aspAdapter.findSidebarNavGroup();
    if (!navGroup) return;

    var btn = ensureButton();
    var lang = (state && state.lang) || 'zh-CN';
    var paused = Boolean(state && state.config && state.config.enabled === false);
    var title = aspTranslate(lang, 'appTitle');

    if (labelEl && labelEl.textContent !== title) {
      labelEl.textContent = title;
    }
    btn.title = title;
    btn.setAttribute('aria-label', title);

    if (paused) {
      btn.setAttribute('data-asp-paused', 'true');
      if (pillEl) {
        pillEl.textContent = aspTranslate(lang, 'paused');
        pillEl.hidden = false;
      }
    } else {
      btn.removeAttribute('data-asp-paused');
      if (pillEl) {
        pillEl.hidden = true;
      }
    }

    if (btn.parentElement !== navGroup) {
      navGroup.appendChild(btn);
    }
  }

  function unmount() {
    if (btnEl && btnEl.parentElement) {
      btnEl.parentElement.removeChild(btnEl);
    }
    btnEl = null;
    labelEl = null;
    pillEl = null;
    lastOnOpen = null;
  }

  return {
    render: render,
    unmount: unmount
  };
})();

var aspSettingsModal = (function createAspSettingsModal() {
  'use strict';

  var COLOR_LABEL_KEYS = {
    blue: 'colorBlue',
    indigo: 'colorIndigo',
    violet: 'colorViolet',
    crimson: 'colorCrimson',
    amber: 'colorAmber',
    grass: 'colorGrass',
    teal: 'colorTeal',
    bronze: 'colorBronze'
  };

  var backdropEl = null;
  var dialogEl = null;
  var headEl = null;
  var bodyEl = null;
  var cleanupListeners = null;
  var currentState = null;
  var currentCallbacks = null;
  var expanded = null; // { kind: 'project'|'conversation', id, draftColor, draftIcon, error, busy }

  function isOpen() {
    return Boolean(backdropEl && backdropEl.parentElement);
  }

  function close() {
    if (cleanupListeners) {
      cleanupListeners();
      cleanupListeners = null;
    }
    if (backdropEl && backdropEl.parentElement) {
      backdropEl.parentElement.removeChild(backdropEl);
    }
    backdropEl = null;
    dialogEl = null;
    headEl = null;
    bodyEl = null;
    expanded = null;
  }

  function getMergedProjects(state) {
    var cfgProjects = (state && state.config && state.config.projects) || {};
    var liveProjects = (state && Array.isArray(state.projects)) ? state.projects : [];
    var seen = {};
    var out = [];

    for (var i = 0; i < liveProjects.length; i += 1) {
      var lp = liveProjects[i];
      if (!lp || typeof lp !== 'object') continue;
      var pid = String(lp.projectId || lp.id || '').trim();
      if (!pid || pid === 'default-cli-project' || seen[pid]) continue;
      seen[pid] = true;
      out.push({
        id: pid,
        label: String(lp.label || pid).trim() || pid,
        explicitStyle: cfgProjects[pid] || null
      });
    }

    var cfgKeys = Object.keys(cfgProjects);
    for (var j = 0; j < cfgKeys.length; j += 1) {
      var cpid = String(cfgKeys[j] || '').trim();
      if (!cpid || cpid === 'default-cli-project' || seen[cpid]) continue;
      seen[cpid] = true;
      out.push({
        id: cpid,
        label: cpid,
        explicitStyle: cfgProjects[cpid] || null
      });
    }

    return out;
  }

  function getMergedConversations(state) {
    var cfgConvs = (state && state.config && state.config.conversations) || {};
    var recentItems = (state && Array.isArray(state.recentItems)) ? state.recentItems : [];
    var liveTitles = (state && state.liveTitles) || {};
    var recentById = {};
    var seen = {};
    var out = [];

    for (var r = 0; r < recentItems.length; r += 1) {
      var ri = recentItems[r];
      var rcid = ri && String(ri.conversationId || ri.cascadeId || ri.id || '').trim();
      if (rcid && !recentById[rcid]) {
        recentById[rcid] = ri;
      }
    }

    var customKeys = Object.keys(cfgConvs);
    for (var i = 0; i < customKeys.length; i += 1) {
      var cid = String(customKeys[i] || '').trim();
      if (!cid || seen[cid]) continue;
      seen[cid] = true;
      var rMatch = recentById[cid];
      var title = liveTitles[cid] || (rMatch && rMatch.title) || cid.slice(0, 8);
      out.push({
        id: cid,
        label: String(title),
        explicitStyle: cfgConvs[cid] || null,
        customized: true
      });
    }

    var addedRecent = 0;
    for (var j = 0; j < recentItems.length && addedRecent < 10; j += 1) {
      var item = recentItems[j];
      if (!item || typeof item !== 'object') continue;
      var rId = String(item.conversationId || item.cascadeId || item.id || '').trim();
      if (!rId || seen[rId]) continue;
      seen[rId] = true;
      var rTitle = liveTitles[rId] || item.title || rId.slice(0, 8);
      out.push({
        id: rId,
        label: String(rTitle),
        explicitStyle: cfgConvs[rId] || null,
        customized: false
      });
      addedRecent += 1;
    }

    return out;
  }

  function renderLeadNode(icon, colorKey, boot) {
    if (icon && (icon.type || icon.kind) && icon.value) {
      var node = aspCreateIconNode(icon, {
        bridgeOrigin: boot.bridgeOrigin,
        bridgeToken: boot.bridgeToken,
        className: 'asp-icon-slot'
      });
      if (node) return node;
    }
    var dotWrap = document.createElement('span');
    dotWrap.className = 'asp-recent-lead';
    var dot = document.createElement('span');
    dot.className = 'asp-dot';
    dotWrap.appendChild(dot);
    return dotWrap;
  }

  function buildEditor(kind, itemId, lang, boot) {
    var ed = document.createElement('div');
    ed.className = 'asp-modal-editor';

    var colorKeys = (typeof ASP_PALETTE === 'object' && ASP_PALETTE && Array.isArray(ASP_PALETTE.colorKeys))
      ? ASP_PALETTE.colorKeys
      : [];
    var maxBytes = typeof ASP_ICON_MAX_BYTES === 'number' ? ASP_ICON_MAX_BYTES : 512 * 1024;
    var active = expanded;
    if (!active) return ed;

    // Color field
    var colorField = document.createElement('div');
    colorField.className = 'asp-popover-section';
    var colorLbl = document.createElement('div');
    colorLbl.className = 'asp-popover-label';
    colorLbl.textContent = aspTranslate(lang, 'colorLabel');
    var swatchGrid = document.createElement('div');
    swatchGrid.className = 'asp-swatch-grid';

    var noneBtn = document.createElement('button');
    noneBtn.type = 'button';
    noneBtn.className = 'asp-swatch';
    noneBtn.setAttribute('data-asp-swatch', 'none');
    noneBtn.setAttribute('data-asp-selected', active.draftColor === 'none' ? 'true' : 'false');
    noneBtn.textContent = aspTranslate(lang, 'colorNone');
    noneBtn.addEventListener('click', function () {
      if (!expanded) return;
      expanded.draftColor = 'none';
      expanded.error = '';
      render();
    });
    swatchGrid.appendChild(noneBtn);

    for (var ci = 0; ci < colorKeys.length; ci += 1) {
      (function bindSwatch(ck) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'asp-swatch';
        b.setAttribute('data-asp-swatch', ck);
        b.setAttribute('data-asp-selected', active.draftColor === ck ? 'true' : 'false');
        var lk = COLOR_LABEL_KEYS[ck];
        var cn = lk ? aspTranslate(lang, lk) : ck;
        b.title = cn;
        b.setAttribute('aria-label', cn);
        b.addEventListener('click', function () {
          if (!expanded) return;
          expanded.draftColor = ck;
          expanded.error = '';
          render();
        });
        swatchGrid.appendChild(b);
      })(colorKeys[ci]);
    }
    colorField.appendChild(colorLbl);
    colorField.appendChild(swatchGrid);
    ed.appendChild(colorField);

    // Emoji field
    var emojiField = document.createElement('div');
    emojiField.className = 'asp-popover-section';
    var emojiLbl = document.createElement('div');
    emojiLbl.className = 'asp-popover-label';
    emojiLbl.textContent = aspTranslate(lang, 'emojiLabel');
    var emojiGrid = document.createElement('div');
    emojiGrid.className = 'asp-emoji-grid';
    var presets = Array.isArray(ASP_QUICK_EMOJIS) ? ASP_QUICK_EMOJIS : [];

    var emojiInput = document.createElement('input');
    emojiInput.type = 'text';
    emojiInput.className = 'asp-text-input';
    emojiInput.placeholder = aspTranslate(lang, 'emojiPlaceholder');
    emojiInput.maxLength = 16;
    if (active.draftIcon && active.draftIcon.type === 'emoji') {
      emojiInput.value = active.draftIcon.value;
    }

    for (var pi = 0; pi < presets.length; pi += 1) {
      (function bindEmoji(em) {
        var eb = document.createElement('button');
        eb.type = 'button';
        eb.className = 'asp-emoji-btn';
        eb.textContent = em;
        var sel = Boolean(active.draftIcon && active.draftIcon.type === 'emoji' && active.draftIcon.value === em);
        eb.setAttribute('data-asp-selected', sel ? 'true' : 'false');
        eb.addEventListener('click', function () {
          if (!expanded) return;
          expanded.error = '';
          if (expanded.draftIcon && expanded.draftIcon.type === 'emoji' && expanded.draftIcon.value === em) {
            expanded.draftIcon = null;
          } else {
            expanded.draftIcon = { type: 'emoji', value: em };
          }
          render();
        });
        emojiGrid.appendChild(eb);
      })(presets[pi]);
    }

    emojiInput.addEventListener('input', function () {
      if (!expanded) return;
      expanded.error = '';
      var val = (emojiInput.value || '').trim();
      if (val) {
        expanded.draftIcon = { type: 'emoji', value: val };
      } else if (expanded.draftIcon && expanded.draftIcon.type === 'emoji') {
        expanded.draftIcon = null;
      }
    });

    emojiField.appendChild(emojiLbl);
    emojiField.appendChild(emojiGrid);
    emojiField.appendChild(emojiInput);
    ed.appendChild(emojiField);

    // Custom upload field
    var uploadField = document.createElement('div');
    uploadField.className = 'asp-popover-section';
    var uploadLbl = document.createElement('div');
    uploadLbl.className = 'asp-popover-label';
    uploadLbl.textContent = aspTranslate(lang, 'uploadLabel');

    var uploadRow = document.createElement('div');
    uploadRow.className = 'asp-upload-row';

    var preview = document.createElement('div');
    preview.className = 'asp-upload-preview';
    if (active.draftIcon) {
      var pNode = aspCreateIconNode(active.draftIcon, {
        bridgeOrigin: boot.bridgeOrigin,
        bridgeToken: boot.bridgeToken,
        className: 'asp-icon-slot'
      });
      if (pNode) preview.appendChild(pNode);
    }

    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/png,image/webp,image/svg+xml';
    fileInput.hidden = true;

    var uploadBtn = document.createElement('button');
    uploadBtn.type = 'button';
    uploadBtn.className = 'asp-btn';
    uploadBtn.disabled = Boolean(active.busy);
    uploadBtn.textContent = aspTranslate(lang, 'uploadBtn');
    uploadBtn.addEventListener('click', function () {
      if (!expanded) return;
      expanded.error = '';
      fileInput.value = '';
      fileInput.click();
    });

    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file || !expanded) return;
      if (file.size > maxBytes) {
        expanded.error = aspTranslate(lang, 'uploadTooLarge');
        render();
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        if (!expanded || !currentCallbacks || typeof currentCallbacks.onUploadIcon !== 'function') return;
        var resultStr = String(reader.result || '');
        var commaIdx = resultStr.indexOf(',');
        var base64Data = commaIdx >= 0 ? resultStr.slice(commaIdx + 1) : resultStr;
        expanded.busy = true;
        render();
        Promise.resolve(currentCallbacks.onUploadIcon({
          filename: file.name || 'icon',
          mimeType: file.type || 'image/png',
          base64: base64Data
        })).then(function (uploaded) {
          if (!expanded) return;
          expanded.busy = false;
          var iconObj = uploaded && uploaded.icon ? uploaded.icon : uploaded;
          var iconType = iconObj && (iconObj.type || iconObj.kind);
          if (iconObj && iconType === 'asset' && iconObj.value) {
            expanded.draftIcon = { type: 'asset', value: String(iconObj.value) };
            expanded.error = '';
          } else {
            expanded.error = (uploaded && uploaded.error) || aspTranslate(lang, 'uploadFailed');
          }
          render();
        }).catch(function () {
          if (!expanded) return;
          expanded.busy = false;
          expanded.error = aspTranslate(lang, 'uploadFailed');
          render();
        });
      };
      reader.onerror = function () {
        if (!expanded) return;
        expanded.error = aspTranslate(lang, 'uploadFailed');
        render();
      };
      reader.readAsDataURL(file);
    });

    uploadRow.appendChild(preview);
    uploadRow.appendChild(uploadBtn);
    uploadRow.appendChild(fileInput);

    var hint = document.createElement('div');
    hint.className = 'asp-popover-hint';
    hint.textContent = aspTranslate(lang, 'uploadHint');

    uploadField.appendChild(uploadLbl);
    uploadField.appendChild(uploadRow);
    uploadField.appendChild(hint);
    ed.appendChild(uploadField);

    if (active.error) {
      var errEl = document.createElement('div');
      errEl.className = 'asp-popover-error';
      errEl.textContent = active.error;
      ed.appendChild(errEl);
    }

    var actions = document.createElement('div');
    actions.className = 'asp-modal-editor-actions';

    var resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'asp-btn';
    resetBtn.disabled = Boolean(active.busy);
    resetBtn.textContent = aspTranslate(lang, 'resetBtn');
    resetBtn.addEventListener('click', function () {
      if (!expanded || !currentCallbacks || typeof currentCallbacks.onSaveStyle !== 'function') return;
      expanded.busy = true;
      expanded.error = '';
      render();
      Promise.resolve(currentCallbacks.onSaveStyle({
        kind: kind,
        id: itemId,
        color: null,
        icon: null,
        clear: true
      })).then(function () {
        expanded = null;
        render();
      }).catch(function () {
        if (!expanded) return;
        expanded.busy = false;
        expanded.error = aspTranslate(lang, 'saveFailed');
        render();
      });
    });

    var applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'asp-btn asp-btn-primary';
    applyBtn.disabled = Boolean(active.busy);
    applyBtn.textContent = aspTranslate(lang, 'applyBtn');
    applyBtn.addEventListener('click', function () {
      if (!expanded || !currentCallbacks || typeof currentCallbacks.onSaveStyle !== 'function') return;
      var payloadColor = expanded.draftColor;
      var payloadIcon = expanded.draftIcon;
      expanded.busy = true;
      expanded.error = '';
      render();
      Promise.resolve(currentCallbacks.onSaveStyle({
        kind: kind,
        id: itemId,
        color: payloadColor,
        icon: payloadIcon,
        clear: kind === 'conversation' && payloadColor === 'none' && !payloadIcon
      })).then(function () {
        expanded = null;
        render();
      }).catch(function () {
        if (!expanded) return;
        expanded.busy = false;
        expanded.error = aspTranslate(lang, 'saveFailed');
        render();
      });
    });

    actions.appendChild(resetBtn);
    actions.appendChild(applyBtn);
    ed.appendChild(actions);

    return ed;
  }

  function renderHeader(state, lang) {
    var cfg = (state && state.config) || {};
    var enabled = cfg.enabled !== false;

    var left = document.createElement('div');
    left.className = 'asp-modal-head-left';

    var title = document.createElement('div');
    title.className = 'asp-modal-title';
    title.textContent = aspTranslate(lang, 'appTitle');

    var status = document.createElement('span');
    status.className = 'asp-modal-status';
    status.setAttribute('data-asp-ok', enabled ? 'true' : 'false');
    var sDot = document.createElement('span');
    sDot.className = 'asp-modal-status-dot';
    var sTxt = document.createElement('span');
    sTxt.textContent = aspTranslate(lang, enabled ? 'statusConnected' : 'paused');
    status.appendChild(sDot);
    status.appendChild(sTxt);

    left.appendChild(title);
    left.appendChild(status);

    var right = document.createElement('div');
    right.className = 'asp-modal-head-right';

    var langSeg = document.createElement('div');
    langSeg.className = 'asp-seg';
    [
      { id: 'auto', key: 'langAuto' },
      { id: 'zh-CN', key: 'langZh' },
      { id: 'en', key: 'langEn' }
    ].forEach(function (it) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'asp-seg-btn' + ((cfg.language || 'auto') === it.id ? ' asp-seg-btn-active' : '');
      b.textContent = aspTranslate(lang, it.key);
      b.addEventListener('click', function () {
        if (currentCallbacks && typeof currentCallbacks.onUpdateConfig === 'function') {
          currentCallbacks.onUpdateConfig({ language: it.id });
        }
      });
      langSeg.appendChild(b);
    });

    var toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'asp-btn ' + (enabled ? 'asp-btn-toggle-on' : '');
    toggleBtn.textContent = aspTranslate(lang, enabled ? 'enabled' : 'paused');
    toggleBtn.addEventListener('click', function () {
      if (currentCallbacks && typeof currentCallbacks.onUpdateConfig === 'function') {
        currentCallbacks.onUpdateConfig({ enabled: !enabled });
      }
    });

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'asp-popover-close';
    closeBtn.title = aspTranslate(lang, 'closeBtn');
    closeBtn.setAttribute('aria-label', aspTranslate(lang, 'closeBtn'));
    closeBtn.appendChild(aspCreateStaticSvg(ASP_CLOSE_PATH, 12));
    closeBtn.addEventListener('click', close);

    right.appendChild(langSeg);
    right.appendChild(toggleBtn);
    right.appendChild(closeBtn);

    headEl.replaceChildren(left, right);
  }

  function renderRecentSection(state, lang) {
    var cfg = (state && state.config) || {};
    var recentCfg = Object.assign(
      { collapsed: false, visibleRows: 6, maxItems: 20, pinActiveOnTop: true },
      cfg.recentPanel || {}
    );
    var unreadItems = (state && state.unread && state.unread.items) || {};
    var unreadCount = Object.keys(unreadItems).length;

    var sec = document.createElement('section');
    sec.className = 'asp-modal-section';

    var sHead = document.createElement('div');
    sHead.className = 'asp-modal-section-head';
    var sTitle = document.createElement('h3');
    sTitle.className = 'asp-modal-section-title';
    sTitle.style.margin = '0';
    sTitle.textContent = aspTranslate(lang, 'sectionRecent');
    sHead.appendChild(sTitle);

    if (unreadCount > 0) {
      var markBtn = document.createElement('button');
      markBtn.type = 'button';
      markBtn.className = 'asp-btn asp-btn-primary';
      markBtn.textContent = aspTranslate(lang, 'markAllRead') + ' (' + String(unreadCount) + ')';
      markBtn.addEventListener('click', function () {
        if (currentCallbacks && typeof currentCallbacks.onMarkAllRead === 'function') {
          currentCallbacks.onMarkAllRead();
        }
      });
      sHead.appendChild(markBtn);
    }
    sec.appendChild(sHead);

    // Auto project colors
    var autoOn = cfg.autoProjectColors !== false;
    var autoRow = document.createElement('div');
    autoRow.className = 'asp-modal-row';
    var autoLbl = document.createElement('span');
    autoLbl.textContent = aspTranslate(lang, 'autoProjectColorsLabel');
    var autoBtn = document.createElement('button');
    autoBtn.type = 'button';
    autoBtn.className = 'asp-btn ' + (autoOn ? 'asp-btn-toggle-on' : '');
    autoBtn.textContent = aspTranslate(lang, autoOn ? 'enabled' : 'paused');
    autoBtn.addEventListener('click', function () {
      if (currentCallbacks && typeof currentCallbacks.onUpdateConfig === 'function') {
        currentCallbacks.onUpdateConfig({ autoProjectColors: !autoOn });
      }
    });
    autoRow.appendChild(autoLbl);
    autoRow.appendChild(autoBtn);
    sec.appendChild(autoRow);

    // Visible rows
    var vrRow = document.createElement('div');
    vrRow.className = 'asp-modal-row';
    var vrLbl = document.createElement('span');
    vrLbl.textContent = aspTranslate(lang, 'visibleRowsLabel');
    var vrSeg = document.createElement('div');
    vrSeg.className = 'asp-seg';
    [4, 6, 8, 10].forEach(function (n) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'asp-seg-btn' + (Number(recentCfg.visibleRows || 6) === n ? ' asp-seg-btn-active' : '');
      b.textContent = String(n);
      b.addEventListener('click', function () {
        if (currentCallbacks && typeof currentCallbacks.onUpdateConfig === 'function') {
          currentCallbacks.onUpdateConfig({ recentPanel: { visibleRows: n } });
        }
      });
      vrSeg.appendChild(b);
    });
    vrRow.appendChild(vrLbl);
    vrRow.appendChild(vrSeg);
    sec.appendChild(vrRow);

    // Pin active
    var pinOn = recentCfg.pinActiveOnTop !== false;
    var pinRow = document.createElement('div');
    pinRow.className = 'asp-modal-row';
    var pinLbl = document.createElement('span');
    pinLbl.textContent = aspTranslate(lang, 'pinActiveLabel');
    var pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'asp-btn ' + (pinOn ? 'asp-btn-toggle-on' : '');
    pinBtn.textContent = aspTranslate(lang, pinOn ? 'enabled' : 'paused');
    pinBtn.addEventListener('click', function () {
      if (currentCallbacks && typeof currentCallbacks.onUpdateConfig === 'function') {
        currentCallbacks.onUpdateConfig({ recentPanel: { pinActiveOnTop: !pinOn } });
      }
    });
    pinRow.appendChild(pinLbl);
    pinRow.appendChild(pinBtn);
    sec.appendChild(pinRow);

    // Collapsed
    var colOn = Boolean(recentCfg.collapsed);
    var colRow = document.createElement('div');
    colRow.className = 'asp-modal-row';
    var colLbl = document.createElement('span');
    colLbl.textContent = aspTranslate(lang, 'collapsedLabel');
    var colBtn = document.createElement('button');
    colBtn.type = 'button';
    colBtn.className = 'asp-btn ' + (colOn ? 'asp-btn-toggle-on' : '');
    colBtn.textContent = aspTranslate(lang, colOn ? 'collapse' : 'expand');
    colBtn.addEventListener('click', function () {
      if (currentCallbacks && typeof currentCallbacks.onUpdateConfig === 'function') {
        currentCallbacks.onUpdateConfig({ recentPanel: { collapsed: !colOn } });
      }
    });
    colRow.appendChild(colLbl);
    colRow.appendChild(colBtn);
    sec.appendChild(colRow);

    return sec;
  }

  function renderProjectsSection(state, lang, boot) {
    var sec = document.createElement('section');
    sec.className = 'asp-modal-section';

    var sHead = document.createElement('div');
    sHead.className = 'asp-modal-section-head';
    var sTitle = document.createElement('h3');
    sTitle.className = 'asp-modal-section-title';
    sTitle.style.margin = '0';
    sTitle.textContent = aspTranslate(lang, 'sectionProjects');
    sHead.appendChild(sTitle);
    sec.appendChild(sHead);

    var projects = getMergedProjects(state);
    if (projects.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'asp-modal-empty';
      empty.textContent = aspTranslate(lang, 'projectsEmpty');
      sec.appendChild(empty);
      return sec;
    }

    var list = document.createElement('div');
    list.className = 'asp-modal-list';

    for (var i = 0; i < projects.length; i += 1) {
      (function renderProj(proj) {
        var explicit = proj.explicitStyle;
        var effColor = aspResolveProjectColor(proj.id, state.config);
        var effIcon = (explicit && explicit.icon) ? explicit.icon : null;
        var isExpanded = Boolean(expanded && expanded.kind === 'project' && expanded.id === proj.id);

        var card = document.createElement('div');
        card.className = 'asp-modal-item';
        if (effColor) {
          card.setAttribute('data-asp-color', effColor);
        }

        var trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'asp-modal-item-trigger';
        trigger.addEventListener('click', function () {
          if (isExpanded) {
            expanded = null;
          } else {
            var draftIcon = (explicit && explicit.icon && (explicit.icon.type || explicit.icon.kind) && explicit.icon.value)
              ? { type: String(explicit.icon.type || explicit.icon.kind), value: String(explicit.icon.value) }
              : null;
            expanded = {
              kind: 'project',
              id: proj.id,
              draftColor: (explicit && explicit.color === 'none') ? 'none' : (effColor || 'none'),
              draftIcon: draftIcon,
              error: '',
              busy: false
            };
          }
          render();
        });

        var main = document.createElement('span');
        main.className = 'asp-modal-item-main';
        main.appendChild(renderLeadNode(effIcon, effColor, boot));
        var nameEl = document.createElement('span');
        nameEl.className = 'asp-modal-item-name';
        nameEl.textContent = proj.label;
        main.appendChild(nameEl);

        var meta = document.createElement('span');
        meta.className = 'asp-modal-item-meta';
        if (explicit) {
          var cTag = document.createElement('span');
          cTag.className = 'asp-modal-tag';
          cTag.textContent = aspTranslate(lang, 'customizedTag');
          meta.appendChild(cTag);
        } else if (effColor) {
          var aTag = document.createElement('span');
          aTag.className = 'asp-modal-tag';
          aTag.textContent = aspTranslate(lang, 'colorAuto');
          meta.appendChild(aTag);
        }
        var chev = document.createElement('span');
        chev.className = 'asp-chevron';
        chev.setAttribute('data-asp-collapsed', isExpanded ? 'false' : 'true');
        chev.appendChild(aspCreateStaticSvg(ASP_CHEVRON_PATH, 12));
        meta.appendChild(chev);

        trigger.appendChild(main);
        trigger.appendChild(meta);
        card.appendChild(trigger);

        if (isExpanded) {
          card.appendChild(buildEditor('project', proj.id, lang, boot));
        }

        list.appendChild(card);
      })(projects[i]);
    }

    sec.appendChild(list);
    return sec;
  }

  function renderConversationsSection(state, lang, boot) {
    var sec = document.createElement('section');
    sec.className = 'asp-modal-section';

    var sHead = document.createElement('div');
    sHead.className = 'asp-modal-section-head';
    var sTitle = document.createElement('h3');
    sTitle.className = 'asp-modal-section-title';
    sTitle.style.margin = '0';
    sTitle.textContent = aspTranslate(lang, 'sectionConversations');
    sHead.appendChild(sTitle);
    sec.appendChild(sHead);

    var convs = getMergedConversations(state);
    if (convs.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'asp-modal-empty';
      empty.textContent = aspTranslate(lang, 'conversationsEmpty');
      sec.appendChild(empty);
      return sec;
    }

    var list = document.createElement('div');
    list.className = 'asp-modal-list';

    for (var i = 0; i < convs.length; i += 1) {
      (function renderConv(conv) {
        var explicit = conv.explicitStyle;
        var effColor = (explicit && explicit.color && explicit.color !== 'none') ? String(explicit.color) : '';
        var effIcon = (explicit && explicit.icon) ? explicit.icon : null;
        var isExpanded = Boolean(expanded && expanded.kind === 'conversation' && expanded.id === conv.id);

        var card = document.createElement('div');
        card.className = 'asp-modal-item';
        if (effColor) {
          card.setAttribute('data-asp-color', effColor);
        }

        var trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'asp-modal-item-trigger';
        trigger.addEventListener('click', function () {
          if (isExpanded) {
            expanded = null;
          } else {
            var draftIcon = (explicit && explicit.icon && (explicit.icon.type || explicit.icon.kind) && explicit.icon.value)
              ? { type: String(explicit.icon.type || explicit.icon.kind), value: String(explicit.icon.value) }
              : null;
            expanded = {
              kind: 'conversation',
              id: conv.id,
              draftColor: effColor || 'none',
              draftIcon: draftIcon,
              error: '',
              busy: false
            };
          }
          render();
        });

        var main = document.createElement('span');
        main.className = 'asp-modal-item-main';
        main.appendChild(renderLeadNode(effIcon, effColor, boot));
        var nameEl = document.createElement('span');
        nameEl.className = 'asp-modal-item-name';
        nameEl.textContent = conv.label;
        nameEl.title = conv.label;
        main.appendChild(nameEl);

        var meta = document.createElement('span');
        meta.className = 'asp-modal-item-meta';
        var tag = document.createElement('span');
        tag.className = 'asp-modal-tag';
        tag.textContent = aspTranslate(lang, conv.customized ? 'customizedTag' : 'recentTag');
        meta.appendChild(tag);

        var chev = document.createElement('span');
        chev.className = 'asp-chevron';
        chev.setAttribute('data-asp-collapsed', isExpanded ? 'false' : 'true');
        chev.appendChild(aspCreateStaticSvg(ASP_CHEVRON_PATH, 12));
        meta.appendChild(chev);

        trigger.appendChild(main);
        trigger.appendChild(meta);
        card.appendChild(trigger);

        if (isExpanded) {
          card.appendChild(buildEditor('conversation', conv.id, lang, boot));
        }

        list.appendChild(card);
      })(convs[i]);
    }

    sec.appendChild(list);
    return sec;
  }

  function render() {
    if (!isOpen() || !currentState) return;
    var state = currentState;
    var lang = state.lang || 'zh-CN';
    var boot = state.boot || {};
    var prevScrollTop = bodyEl.scrollTop;

    dialogEl.setAttribute('aria-label', aspTranslate(lang, 'settingsTitle'));
    renderHeader(state, lang);
    bodyEl.replaceChildren(
      renderRecentSection(state, lang),
      renderProjectsSection(state, lang, boot),
      renderConversationsSection(state, lang, boot)
    );
    bodyEl.scrollTop = prevScrollTop;
  }

  function open(state, callbacks) {
    if (typeof aspQuickPopover === 'object' && aspQuickPopover && typeof aspQuickPopover.close === 'function') {
      aspQuickPopover.close();
    }
    close();

    currentState = state;
    currentCallbacks = callbacks || {};

    backdropEl = document.createElement('div');
    backdropEl.setAttribute('data-asp-settings-modal', 'true');
    backdropEl.setAttribute('data-asp-injected', 'true');

    dialogEl = document.createElement('div');
    dialogEl.className = 'asp-modal-dialog';
    dialogEl.setAttribute('role', 'dialog');
    dialogEl.setAttribute('aria-modal', 'true');

    headEl = document.createElement('div');
    headEl.className = 'asp-modal-head';

    bodyEl = document.createElement('div');
    bodyEl.className = 'asp-modal-body';

    dialogEl.appendChild(headEl);
    dialogEl.appendChild(bodyEl);
    backdropEl.appendChild(dialogEl);
    document.body.appendChild(backdropEl);

    function onBackdropPointerDown(ev) {
      if (ev.target === backdropEl) {
        close();
      }
    }

    function onKeyDown(ev) {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        close();
      }
    }

    backdropEl.addEventListener('pointerdown', onBackdropPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    cleanupListeners = function () {
      if (backdropEl) {
        backdropEl.removeEventListener('pointerdown', onBackdropPointerDown);
      }
      document.removeEventListener('keydown', onKeyDown, true);
    };

    render();
  }

  function update(state, callbacks) {
    if (!isOpen()) return;
    currentState = state;
    if (callbacks) currentCallbacks = callbacks;
    // Skip destructive re-render while user is actively typing in an input inside the modal
    var activeEl = document.activeElement;
    if (activeEl && activeEl.tagName === 'INPUT' && dialogEl && dialogEl.contains(activeEl)) {
      return;
    }
    render();
  }

  return {
    open: open,
    update: update,
    close: close,
    isOpen: isOpen
  };
})();
