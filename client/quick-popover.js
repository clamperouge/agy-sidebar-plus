/* global document, window, FileReader, ASP_PALETTE, ASP_QUICK_EMOJIS, ASP_ICON_MAX_BYTES, aspTranslate, aspCreateStaticSvg, aspCreateIconNode, ASP_CLOSE_PATH */

/**
 * Floating appearance popover for projects and individual conversations.
 * Viewport-clamped, concentric radii (10px outer / 4px pad / 6px inner),
 * Radix swatches, emoji picker, and validated <= 512 KB custom icon upload.
 */
var aspQuickPopover = (function createAspQuickPopover() {
  'use strict';

  var popoverEl = null;
  var cleanupListeners = null;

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

  function close() {
    if (cleanupListeners) {
      cleanupListeners();
      cleanupListeners = null;
    }
    if (popoverEl && popoverEl.parentElement) {
      popoverEl.parentElement.removeChild(popoverEl);
    }
    popoverEl = null;
  }

  function clampPosition(x, y, el) {
    var margin = 8;
    var rect = el.getBoundingClientRect();
    var maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
    var maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
    var left = Math.max(margin, Math.min(x, maxLeft));
    var top = Math.max(margin, Math.min(y, maxTop));
    el.style.left = String(Math.round(left)) + 'px';
    el.style.top = String(Math.round(top)) + 'px';
  }

  function open(opts) {
    close();
    if (!opts || !opts.id) return;

    var kind = opts.kind === 'project' ? 'project' : 'conversation';
    var targetId = String(opts.id);
    var targetLabel = String(opts.label || targetId);
    var lang = opts.lang || 'zh-CN';
    var currentStyle = opts.currentStyle || {};
    var boot = opts.boot || {};
    var maxBytes = typeof ASP_ICON_MAX_BYTES === 'number' ? ASP_ICON_MAX_BYTES : 512 * 1024;

    var selectedColor = (currentStyle.color === 'none')
      ? 'none'
      : ((currentStyle.color && currentStyle.color !== 'none') ? String(currentStyle.color) : 'none');
    var selectedIcon = (currentStyle.icon && (currentStyle.icon.type || currentStyle.icon.kind) && currentStyle.icon.value)
      ? { type: String(currentStyle.icon.type || currentStyle.icon.kind), value: String(currentStyle.icon.value) }
      : null;

    var outer = document.createElement('div');
    outer.setAttribute('data-asp-popover', 'true');
    outer.setAttribute('data-asp-injected', 'true');
    outer.setAttribute('role', 'dialog');
    outer.setAttribute('aria-label', aspTranslate(lang, kind === 'project' ? 'popoverProjectTitle' : 'popoverConversationTitle'));

    var inner = document.createElement('div');
    inner.className = 'asp-popover-inner';

    // Header
    var head = document.createElement('div');
    head.className = 'asp-popover-head';

    var titleWrap = document.createElement('div');
    titleWrap.className = 'asp-popover-title-wrap';

    var titleEl = document.createElement('div');
    titleEl.className = 'asp-popover-title';
    titleEl.textContent = aspTranslate(lang, kind === 'project' ? 'popoverProjectTitle' : 'popoverConversationTitle');

    var subEl = document.createElement('div');
    subEl.className = 'asp-popover-subtitle';
    subEl.textContent = targetLabel;
    subEl.title = targetLabel;

    titleWrap.appendChild(titleEl);
    titleWrap.appendChild(subEl);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'asp-popover-close';
    closeBtn.title = aspTranslate(lang, 'closeBtn');
    closeBtn.setAttribute('aria-label', aspTranslate(lang, 'closeBtn'));
    closeBtn.appendChild(aspCreateStaticSvg(ASP_CLOSE_PATH, 12));
    closeBtn.addEventListener('click', close);

    head.appendChild(titleWrap);
    head.appendChild(closeBtn);
    inner.appendChild(head);

    // Error banner
    var errorEl = document.createElement('div');
    errorEl.className = 'asp-popover-error';
    errorEl.hidden = true;

    function showError(msg) {
      if (!msg) {
        errorEl.hidden = true;
        errorEl.textContent = '';
      } else {
        errorEl.textContent = String(msg);
        errorEl.hidden = false;
      }
    }

    // Color swatches (None + 8 Radix colors)
    var colorSection = document.createElement('div');
    colorSection.className = 'asp-popover-section';

    var colorLabel = document.createElement('div');
    colorLabel.className = 'asp-popover-label';
    colorLabel.textContent = aspTranslate(lang, 'colorLabel');

    var swatchGrid = document.createElement('div');
    swatchGrid.className = 'asp-swatch-grid';

    var swatchButtons = [];
    function refreshSwatches() {
      for (var si = 0; si < swatchButtons.length; si += 1) {
        var b = swatchButtons[si];
        var val = b.getAttribute('data-asp-swatch') || 'none';
        b.setAttribute('data-asp-selected', val === selectedColor ? 'true' : 'false');
      }
    }

    var noneBtn = document.createElement('button');
    noneBtn.type = 'button';
    noneBtn.className = 'asp-swatch';
    noneBtn.setAttribute('data-asp-swatch', 'none');
    noneBtn.textContent = aspTranslate(lang, 'colorNone');
    noneBtn.addEventListener('click', function () {
      selectedColor = 'none';
      refreshSwatches();
    });
    swatchGrid.appendChild(noneBtn);
    swatchButtons.push(noneBtn);

    var colorKeys = (typeof ASP_PALETTE === 'object' && ASP_PALETTE && Array.isArray(ASP_PALETTE.colorKeys))
      ? ASP_PALETTE.colorKeys
      : [];
    for (var ci = 0; ci < colorKeys.length; ci += 1) {
      (function bindSwatch(key) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'asp-swatch';
        btn.setAttribute('data-asp-swatch', key);
        var labelKey = COLOR_LABEL_KEYS[key];
        var cName = labelKey ? aspTranslate(lang, labelKey) : key;
        btn.title = cName;
        btn.setAttribute('aria-label', cName);
        btn.addEventListener('click', function () {
          selectedColor = key;
          refreshSwatches();
        });
        swatchGrid.appendChild(btn);
        swatchButtons.push(btn);
      })(colorKeys[ci]);
    }
    refreshSwatches();

    colorSection.appendChild(colorLabel);
    colorSection.appendChild(swatchGrid);
    inner.appendChild(colorSection);

    // Emoji section
    var emojiSection = document.createElement('div');
    emojiSection.className = 'asp-popover-section';

    var emojiLabel = document.createElement('div');
    emojiLabel.className = 'asp-popover-label';
    emojiLabel.textContent = aspTranslate(lang, 'emojiLabel');

    var emojiGrid = document.createElement('div');
    emojiGrid.className = 'asp-emoji-grid';

    var emojiInput = document.createElement('input');
    emojiInput.type = 'text';
    emojiInput.className = 'asp-text-input';
    emojiInput.placeholder = aspTranslate(lang, 'emojiPlaceholder');
    emojiInput.maxLength = 16;
    if (selectedIcon && selectedIcon.type === 'emoji') {
      emojiInput.value = selectedIcon.value;
    }

    var uploadPreview = document.createElement('div');
    uploadPreview.className = 'asp-upload-preview';

    var emojiButtons = [];
    function refreshIconSelection() {
      for (var ei = 0; ei < emojiButtons.length; ei += 1) {
        var eb = emojiButtons[ei];
        var em = eb.textContent || '';
        var active = Boolean(selectedIcon && selectedIcon.type === 'emoji' && selectedIcon.value === em);
        eb.setAttribute('data-asp-selected', active ? 'true' : 'false');
      }
      if (selectedIcon) {
        var previewNode = aspCreateIconNode(selectedIcon, {
          bridgeOrigin: boot.bridgeOrigin,
          bridgeToken: boot.bridgeToken,
          className: 'asp-icon-slot'
        });
        if (previewNode) {
          uploadPreview.replaceChildren(previewNode);
        } else {
          uploadPreview.replaceChildren();
        }
      } else {
        uploadPreview.replaceChildren();
      }
    }

    var presets = Array.isArray(ASP_QUICK_EMOJIS) ? ASP_QUICK_EMOJIS : [];
    for (var pi = 0; pi < presets.length; pi += 1) {
      (function bindEmoji(em) {
        var eb = document.createElement('button');
        eb.type = 'button';
        eb.className = 'asp-emoji-btn';
        eb.textContent = em;
        eb.addEventListener('click', function () {
          showError('');
          if (selectedIcon && selectedIcon.type === 'emoji' && selectedIcon.value === em) {
            selectedIcon = null;
            emojiInput.value = '';
          } else {
            selectedIcon = { type: 'emoji', value: em };
            emojiInput.value = em;
          }
          refreshIconSelection();
        });
        emojiGrid.appendChild(eb);
        emojiButtons.push(eb);
      })(presets[pi]);
    }

    emojiInput.addEventListener('input', function () {
      showError('');
      var val = (emojiInput.value || '').trim();
      if (val) {
        selectedIcon = { type: 'emoji', value: val };
      } else if (selectedIcon && selectedIcon.type === 'emoji') {
        selectedIcon = null;
      }
      refreshIconSelection();
    });

    emojiSection.appendChild(emojiLabel);
    emojiSection.appendChild(emojiGrid);
    emojiSection.appendChild(emojiInput);
    inner.appendChild(emojiSection);

    // Custom icon upload section
    var uploadSection = document.createElement('div');
    uploadSection.className = 'asp-popover-section';

    var uploadLabel = document.createElement('div');
    uploadLabel.className = 'asp-popover-label';
    uploadLabel.textContent = aspTranslate(lang, 'uploadLabel');

    var uploadRow = document.createElement('div');
    uploadRow.className = 'asp-upload-row';

    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/png,image/webp,image/svg+xml';
    fileInput.hidden = true;

    var uploadBtn = document.createElement('button');
    uploadBtn.type = 'button';
    uploadBtn.className = 'asp-btn';
    uploadBtn.textContent = aspTranslate(lang, 'uploadBtn');
    uploadBtn.addEventListener('click', function () {
      showError('');
      fileInput.value = '';
      fileInput.click();
    });

    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (file.size > maxBytes) {
        showError(aspTranslate(lang, 'uploadTooLarge'));
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var resultStr = String(reader.result || '');
        var commaIdx = resultStr.indexOf(',');
        var base64Data = commaIdx >= 0 ? resultStr.slice(commaIdx + 1) : resultStr;
        if (!base64Data || typeof opts.onUploadIcon !== 'function') {
          showError(aspTranslate(lang, 'uploadFailed'));
          return;
        }
        uploadBtn.disabled = true;
        Promise.resolve(opts.onUploadIcon({
          filename: file.name || 'icon',
          mimeType: file.type || 'image/png',
          base64: base64Data
        })).then(function (uploaded) {
          uploadBtn.disabled = false;
          var iconObj = uploaded && uploaded.icon ? uploaded.icon : uploaded;
          var iconType = iconObj && (iconObj.type || iconObj.kind);
          if (iconObj && iconType === 'asset' && iconObj.value) {
            selectedIcon = { type: 'asset', value: String(iconObj.value) };
            emojiInput.value = '';
            showError('');
            refreshIconSelection();
          } else {
            showError((uploaded && uploaded.error) || aspTranslate(lang, 'uploadFailed'));
          }
        }).catch(function () {
          uploadBtn.disabled = false;
          showError(aspTranslate(lang, 'uploadFailed'));
        });
      };
      reader.onerror = function () {
        showError(aspTranslate(lang, 'uploadFailed'));
      };
      reader.readAsDataURL(file);
    });

    uploadRow.appendChild(uploadPreview);
    uploadRow.appendChild(uploadBtn);
    uploadRow.appendChild(fileInput);

    var uploadHint = document.createElement('div');
    uploadHint.className = 'asp-popover-hint';
    uploadHint.textContent = aspTranslate(lang, 'uploadHint');

    uploadSection.appendChild(uploadLabel);
    uploadSection.appendChild(uploadRow);
    uploadSection.appendChild(uploadHint);
    inner.appendChild(uploadSection);

    inner.appendChild(errorEl);
    refreshIconSelection();

    // Actions row
    var actions = document.createElement('div');
    actions.className = 'asp-popover-actions';

    var resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'asp-btn';
    resetBtn.textContent = aspTranslate(lang, 'resetBtn');
    resetBtn.addEventListener('click', function () {
      showError('');
      if (typeof opts.onSave === 'function') {
        resetBtn.disabled = true;
        Promise.resolve(opts.onSave({
          kind: kind,
          id: targetId,
          color: null,
          icon: null,
          clear: true
        })).then(function () {
          close();
        }).catch(function () {
          resetBtn.disabled = false;
          showError(aspTranslate(lang, 'saveFailed'));
        });
      } else {
        close();
      }
    });

    var applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'asp-btn asp-btn-primary';
    applyBtn.textContent = aspTranslate(lang, 'applyBtn');
    applyBtn.addEventListener('click', function () {
      showError('');
      if (typeof opts.onSave === 'function') {
        applyBtn.disabled = true;
        Promise.resolve(opts.onSave({
          kind: kind,
          id: targetId,
          color: selectedColor,
          icon: selectedIcon,
          clear: kind === 'conversation' && selectedColor === 'none' && !selectedIcon
        })).then(function () {
          close();
        }).catch(function () {
          applyBtn.disabled = false;
          showError(aspTranslate(lang, 'saveFailed'));
        });
      } else {
        close();
      }
    });

    actions.appendChild(resetBtn);
    actions.appendChild(applyBtn);
    inner.appendChild(actions);

    outer.appendChild(inner);
    document.body.appendChild(outer);
    popoverEl = outer;

    // Position near pointer or anchor element, clamped to viewport
    var targetX = 120;
    var targetY = 120;
    if (typeof opts.x === 'number' && typeof opts.y === 'number') {
      targetX = opts.x;
      targetY = opts.y;
    } else if (opts.anchorEl && typeof opts.anchorEl.getBoundingClientRect === 'function') {
      var ar = opts.anchorEl.getBoundingClientRect();
      targetX = ar.right + 6;
      targetY = ar.top;
    }
    clampPosition(targetX, targetY, outer);

    function onKeyDown(ev) {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        close();
      }
    }

    function onOutsidePointerDown(ev) {
      if (!popoverEl) return;
      if (popoverEl.contains(ev.target)) return;
      close();
    }

    function onWindowResize() {
      if (!popoverEl) return;
      var curRect = popoverEl.getBoundingClientRect();
      clampPosition(curRect.left, curRect.top, popoverEl);
    }

    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    window.addEventListener('resize', onWindowResize);

    cleanupListeners = function () {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onOutsidePointerDown, true);
      window.removeEventListener('resize', onWindowResize);
    };
  }

  function openSettings(opts) {
    close();
    if (!opts) return;

    var curConfig = Object.assign({
      language: 'auto',
      autoProjectColors: true,
      recentPanel: { collapsed: false, visibleRows: 6, maxItems: 20, pinActiveOnTop: true }
    }, opts.config || {});
    curConfig.recentPanel = Object.assign(
      { collapsed: false, visibleRows: 6, maxItems: 20, pinActiveOnTop: true },
      (opts.config && opts.config.recentPanel) || {}
    );
    var curUnread = Number(opts.unreadCount || 0);
    var curLang = opts.lang || 'zh-CN';

    var outer = document.createElement('div');
    outer.setAttribute('data-asp-popover', 'true');
    outer.setAttribute('data-asp-injected', 'true');
    outer.setAttribute('role', 'dialog');

    var inner = document.createElement('div');
    inner.className = 'asp-popover-inner';
    outer.appendChild(inner);

    function applyPatch(patch) {
      if (patch.language) {
        curConfig.language = patch.language;
        curLang = aspResolveLang(patch.language, opts.detectedLang || curLang);
      }
      if (typeof patch.autoProjectColors === 'boolean') {
        curConfig.autoProjectColors = patch.autoProjectColors;
      }
      if (patch.recentPanel) {
        curConfig.recentPanel = Object.assign({}, curConfig.recentPanel, patch.recentPanel);
      }
      renderBody();
      if (typeof opts.onUpdateConfig === 'function') {
        Promise.resolve(opts.onUpdateConfig(patch)).catch(function () {});
      }
    }

    function renderBody() {
      outer.setAttribute('aria-label', aspTranslate(curLang, 'settingsTitle'));
      var head = document.createElement('div');
      head.className = 'asp-popover-head';
      var titleEl = document.createElement('div');
      titleEl.className = 'asp-popover-title';
      titleEl.textContent = aspTranslate(curLang, 'settingsTitle');
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'asp-popover-close';
      closeBtn.title = aspTranslate(curLang, 'closeBtn');
      closeBtn.setAttribute('aria-label', aspTranslate(curLang, 'closeBtn'));
      closeBtn.appendChild(aspCreateStaticSvg(ASP_CLOSE_PATH, 12));
      closeBtn.addEventListener('click', close);
      head.appendChild(titleEl);
      head.appendChild(closeBtn);

      var rows = [head];

      // Row 1: Language
      var langRow = document.createElement('div');
      langRow.className = 'asp-setting-row';
      var langLbl = document.createElement('span');
      langLbl.className = 'asp-popover-label';
      langLbl.textContent = curLang === 'en' ? 'Language' : '界面语言';
      var langSeg = document.createElement('div');
      langSeg.className = 'asp-seg';
      [
        { id: 'auto', key: 'langAuto' },
        { id: 'zh-CN', key: 'langZh' },
        { id: 'en', key: 'langEn' }
      ].forEach(function (it) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'asp-seg-btn' + (curConfig.language === it.id ? ' asp-seg-btn-active' : '');
        b.textContent = aspTranslate(curLang, it.key);
        b.addEventListener('click', function () { applyPatch({ language: it.id }); });
        langSeg.appendChild(b);
      });
      langRow.appendChild(langLbl);
      langRow.appendChild(langSeg);
      rows.push(langRow);

      // Row 2: Auto project colors
      var autoRow = document.createElement('div');
      autoRow.className = 'asp-setting-row';
      var autoLbl = document.createElement('span');
      autoLbl.className = 'asp-popover-label';
      autoLbl.textContent = aspTranslate(curLang, 'autoProjectColorsLabel');
      var autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      var autoOn = curConfig.autoProjectColors !== false;
      autoBtn.className = 'asp-btn ' + (autoOn ? 'asp-btn-toggle-on' : '');
      autoBtn.textContent = aspTranslate(curLang, autoOn ? 'enabled' : 'paused');
      autoBtn.addEventListener('click', function () { applyPatch({ autoProjectColors: !autoOn }); });
      autoRow.appendChild(autoLbl);
      autoRow.appendChild(autoBtn);
      rows.push(autoRow);

      // Row 3: Visible rows
      var vrRow = document.createElement('div');
      vrRow.className = 'asp-setting-row';
      var vrLbl = document.createElement('span');
      vrLbl.className = 'asp-popover-label';
      vrLbl.textContent = aspTranslate(curLang, 'visibleRowsLabel');
      var vrSeg = document.createElement('div');
      vrSeg.className = 'asp-seg';
      [4, 6, 8, 10].forEach(function (n) {
        var b = document.createElement('button');
        b.type = 'button';
        var active = Number(curConfig.recentPanel.visibleRows || 6) === n;
        b.className = 'asp-seg-btn' + (active ? ' asp-seg-btn-active' : '');
        b.textContent = String(n);
        b.addEventListener('click', function () { applyPatch({ recentPanel: { visibleRows: n } }); });
        vrSeg.appendChild(b);
      });
      vrRow.appendChild(vrLbl);
      vrRow.appendChild(vrSeg);
      rows.push(vrRow);

      // Row 4: Pin running & waiting
      var pinRow = document.createElement('div');
      pinRow.className = 'asp-setting-row';
      var pinLbl = document.createElement('span');
      pinLbl.className = 'asp-popover-label';
      pinLbl.textContent = aspTranslate(curLang, 'pinActiveLabel');
      var pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      var pinOn = curConfig.recentPanel.pinActiveOnTop !== false;
      pinBtn.className = 'asp-btn ' + (pinOn ? 'asp-btn-toggle-on' : '');
      pinBtn.textContent = aspTranslate(curLang, pinOn ? 'enabled' : 'paused');
      pinBtn.addEventListener('click', function () { applyPatch({ recentPanel: { pinActiveOnTop: !pinOn } }); });
      pinRow.appendChild(pinLbl);
      pinRow.appendChild(pinBtn);
      rows.push(pinRow);

      var tip = document.createElement('div');
      tip.className = 'asp-popover-hint';
      tip.textContent = aspTranslate(curLang, 'settingsTip');
      rows.push(tip);

      var act = document.createElement('div');
      act.className = 'asp-popover-actions';
      var openFullBtn = document.createElement('button');
      openFullBtn.type = 'button';
      openFullBtn.className = 'asp-btn';
      openFullBtn.textContent = aspTranslate(curLang, 'openFullSettings');
      openFullBtn.addEventListener('click', function () {
        close();
        if (typeof opts.onOpenFullSettings === 'function') opts.onOpenFullSettings();
      });
      act.appendChild(openFullBtn);

      if (curUnread > 0) {
        var markBtn = document.createElement('button');
        markBtn.type = 'button';
        markBtn.className = 'asp-btn asp-btn-primary';
        markBtn.textContent = aspTranslate(curLang, 'markAllRead') + ' (' + String(curUnread) + ')';
        markBtn.addEventListener('click', function () {
          curUnread = 0;
          if (typeof opts.onMarkAllRead === 'function') opts.onMarkAllRead();
          renderBody();
        });
        act.appendChild(markBtn);
      }
      rows.push(act);

      inner.replaceChildren.apply(inner, rows);
    }

    renderBody();
    document.body.appendChild(outer);
    popoverEl = outer;

    var targetX = 120;
    var targetY = 120;
    if (opts.anchorEl && typeof opts.anchorEl.getBoundingClientRect === 'function') {
      var ar = opts.anchorEl.getBoundingClientRect();
      targetX = ar.right + 6;
      targetY = ar.top;
    }
    clampPosition(targetX, targetY, outer);

    function onKeyDown(ev) {
      if (ev.key === 'Escape') { ev.stopPropagation(); close(); }
    }
    function onOutsidePointerDown(ev) {
      if (!popoverEl || popoverEl.contains(ev.target)) return;
      if (opts.anchorEl && opts.anchorEl.contains(ev.target)) return;
      close();
    }
    function onWindowResize() {
      if (!popoverEl) return;
      var curRect = popoverEl.getBoundingClientRect();
      clampPosition(curRect.left, curRect.top, popoverEl);
    }

    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    window.addEventListener('resize', onWindowResize);
    cleanupListeners = function () {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onOutsidePointerDown, true);
      window.removeEventListener('resize', onWindowResize);
    };
  }

  return {
    open: open,
    openSettings: openSettings,
    close: close
  };
})();
