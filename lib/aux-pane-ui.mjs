/**
 * Aux Pane Web UI server for agy-sidebar-plus.
 * Serves a minimal static HTML shell, Radix-derived CSS, and safe DOM-only client script.
 */

import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { API_ROUTES, ICON_ASSET_REGEX, ICON_MAX_BYTES, QUICK_EMOJIS } from './contracts.mjs';
import { MESSAGES } from './i18n.mjs';
import { COLOR_KEYS, NEUTRAL_SCALE, RADIX_SCALES } from './radix-palette.mjs';

const BIND_HOST = '127.0.0.1';
const DEFAULT_BODY_LIMIT = 16384;
const ICON_UPLOAD_BODY_LIMIT = 786432;
const ROW_PRESETS = [4, 6, 8, 10];

function createTimingSafeVerifier(expectedToken) {
  const expectedBuf = Buffer.from(String(expectedToken || ''), 'utf8');
  return (provided) => {
    if (expectedBuf.length === 0 || typeof provided !== 'string' || provided.length === 0) {
      return false;
    }
    const providedBuf = Buffer.from(provided, 'utf8');
    if (providedBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(providedBuf, expectedBuf);
  };
}

function safeJsonLiteral(value) {
  return JSON.stringify(value)
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = DEFAULT_BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        const err = new Error('Payload too large');
        err.statusCode = 413;
        err.code = 'TOO_LARGE';
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('JSON body must be an object');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (aborted) return;
      reject(err);
    });
  });
}

function buildPaletteVars(mode) {
  const s = RADIX_SCALES[NEUTRAL_SCALE][mode];
  const blue = RADIX_SCALES.blue[mode];
  const grass = RADIX_SCALES.grass[mode];
  const amber = RADIX_SCALES.amber[mode];
  const crimson = RADIX_SCALES.crimson[mode];

  const lines = [
    `--asp-bg: ${s[1]};`,
    `--asp-card: ${s[2]};`,
    `--asp-surface: ${s[3]};`,
    `--asp-surface-hover: ${s[4]};`,
    `--asp-surface-active: ${s[5]};`,
    `--asp-border: ${s[6]};`,
    `--asp-border-strong: ${s[7]};`,
    `--asp-text-muted: ${s[11]};`,
    `--asp-text: ${s[12]};`,
    `--asp-accent-bg: ${blue[3]};`,
    `--asp-accent-border: ${blue[7]};`,
    `--asp-accent: ${blue[9]};`,
    `--asp-accent-text: ${blue[11]};`,
    `--asp-ok: ${grass[9]};`,
    `--asp-ok-bg: ${grass[3]};`,
    `--asp-ok-text: ${grass[11]};`,
    `--asp-warn: ${amber[9]};`,
    `--asp-warn-bg: ${amber[3]};`,
    `--asp-warn-border: ${amber[6]};`,
    `--asp-warn-text: ${amber[11]};`,
    `--asp-err: ${crimson[9]};`,
    `--asp-err-bg: ${crimson[3]};`,
    `--asp-err-text: ${crimson[11]};`
  ];

  for (const key of COLOR_KEYS) {
    const scale = RADIX_SCALES[key][mode];
    lines.push(`--asp-c-${key}-bg: ${scale[3]};`);
    lines.push(`--asp-c-${key}-border: ${scale[6]};`);
    lines.push(`--asp-c-${key}-accent: ${scale[9]};`);
    lines.push(`--asp-c-${key}-text: ${scale[11]};`);
  }

  return lines.join('\n  ');
}

function buildAppCss() {
  const lightVars = buildPaletteVars('light');
  const darkVars = buildPaletteVars('dark');

  const swatchClasses = COLOR_KEYS.map((key) => [
    `.asp-swatch-${key} { background: var(--asp-c-${key}-accent); border-color: var(--asp-c-${key}-border); }`,
    `.asp-dot-${key} { background: var(--asp-c-${key}-accent); }`,
    `.asp-item-tint-${key} { background: var(--asp-c-${key}-bg); border-color: var(--asp-c-${key}-border); }`
  ].join('\n')).join('\n');

  return `:root,
html[data-asp-theme="light"] {
  color-scheme: light;
  ${lightVars}
}

@media (prefers-color-scheme: dark) {
  :root:not([data-asp-theme="light"]) {
    color-scheme: dark;
    ${darkVars}
  }
}

html[data-asp-theme="dark"],
html.dark,
body.theme-dark {
  color-scheme: dark;
  ${darkVars}
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  padding: 0;
  background: var(--asp-bg);
  color: var(--asp-text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}

#asp-aux-root {
  max-width: 680px;
  margin: 0 auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.asp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  background: var(--asp-card);
  border: 0.5px solid var(--asp-border);
  border-radius: 10px;
  flex-wrap: wrap;
}

.asp-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.asp-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--asp-text);
  white-space: nowrap;
}

.asp-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 12px;
  border: 0.5px solid var(--asp-border);
  background: var(--asp-surface);
  color: var(--asp-text-muted);
  white-space: nowrap;
}

.asp-status-pill-ok {
  background: var(--asp-ok-bg);
  color: var(--asp-ok-text);
  border-color: var(--asp-border);
}

.asp-status-pill-warn {
  background: var(--asp-warn-bg);
  color: var(--asp-warn-text);
  border-color: var(--asp-warn-border);
}

.asp-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--asp-text-muted);
  flex-shrink: 0;
}

.asp-status-dot-ok {
  background: var(--asp-ok);
}

.asp-status-dot-warn {
  background: var(--asp-warn);
}

.asp-header-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.asp-seg {
  display: inline-flex;
  padding: 2px;
  background: var(--asp-surface);
  border: 0.5px solid var(--asp-border);
  border-radius: 8px;
  gap: 2px;
}

.asp-seg-btn {
  appearance: none;
  border: 0.5px solid transparent;
  background: transparent;
  color: var(--asp-text-muted);
  font-size: 12px;
  font-weight: 500;
  padding: 3px 7px;
  border-radius: 6px;
  cursor: pointer;
  line-height: 1.25;
  transition: background-color 120ms ease, color 120ms ease;
}

.asp-seg-btn:hover {
  color: var(--asp-text);
  background: var(--asp-surface-hover);
}

.asp-seg-btn-active {
  background: var(--asp-card);
  color: var(--asp-text);
  border-color: var(--asp-border);
}

.asp-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 6px;
  border: 0.5px solid var(--asp-border);
  background: var(--asp-surface);
  color: var(--asp-text);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  line-height: 1.3;
  transition: background-color 120ms ease, border-color 120ms ease;
}

.asp-btn:hover {
  background: var(--asp-surface-hover);
  border-color: var(--asp-border-strong);
}

.asp-btn:disabled {
  opacity: 0.55;
  cursor: default;
}

.asp-btn-primary {
  background: var(--asp-accent-bg);
  border-color: var(--asp-accent-border);
  color: var(--asp-accent-text);
}

.asp-btn-primary:hover {
  background: var(--asp-accent-bg);
  border-color: var(--asp-accent);
}

.asp-btn-toggle-on {
  background: var(--asp-ok-bg);
  color: var(--asp-ok-text);
  border-color: var(--asp-border);
}

.asp-btn-toggle-off {
  background: var(--asp-surface);
  color: var(--asp-text-muted);
  border-color: var(--asp-border);
}

.asp-notice {
  padding: 8px 10px;
  border-radius: 10px;
  border: 0.5px solid var(--asp-warn-border);
  background: var(--asp-warn-bg);
  color: var(--asp-warn-text);
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.asp-notice-title {
  font-weight: 600;
  font-size: 12px;
}

.asp-section {
  background: var(--asp-card);
  border: 0.5px solid var(--asp-border);
  border-radius: 10px;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.asp-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 6px 4px;
  gap: 8px;
}

.asp-section-title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--asp-text);
}

.asp-control-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 6px;
  background: transparent;
}

.asp-control-row:hover {
  background: var(--asp-surface);
}

.asp-control-label {
  font-size: 13px;
  color: var(--asp-text);
}

.asp-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.asp-item-card {
  border-radius: 6px;
  border: 0.5px solid var(--asp-border);
  background: var(--asp-bg);
  overflow: hidden;
}

.asp-item-row {
  width: 100%;
  appearance: none;
  border: 0;
  background: transparent;
  color: inherit;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 8px;
  text-align: left;
  cursor: pointer;
  font-size: 13px;
}

.asp-item-row:hover {
  background: var(--asp-surface-hover);
}

.asp-item-main {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}

.asp-item-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 500;
  color: var(--asp-text);
}

.asp-item-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.asp-tag {
  font-size: 12px;
  padding: 1px 6px;
  border-radius: 4px;
  border: 0.5px solid var(--asp-border);
  background: var(--asp-surface);
  color: var(--asp-text-muted);
}

.asp-tag-accent {
  background: var(--asp-accent-bg);
  border-color: var(--asp-accent-border);
  color: var(--asp-accent-text);
}

.asp-color-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--asp-border-strong);
}

.asp-icon-slot {
  width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 13px;
  line-height: 1;
}

.asp-icon-img {
  width: 16px;
  height: 16px;
  object-fit: contain;
  border-radius: 3px;
  display: block;
}

.asp-editor {
  padding: 8px;
  border-top: 0.5px solid var(--asp-border);
  background: var(--asp-card);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.asp-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.asp-field-label {
  font-size: 12px;
  color: var(--asp-text-muted);
  font-weight: 500;
}

.asp-swatches {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.asp-swatch-btn {
  appearance: none;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  border: 0.5px solid var(--asp-border);
  background: var(--asp-surface);
  cursor: pointer;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--asp-text-muted);
}

.asp-swatch-btn-active {
  outline: 0.5px solid var(--asp-text);
  outline-offset: 2px;
}

.asp-emoji-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.asp-emoji-btn {
  appearance: none;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 0.5px solid var(--asp-border);
  background: var(--asp-bg);
  cursor: pointer;
  font-size: 13px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.asp-emoji-btn:hover {
  background: var(--asp-surface-hover);
}

.asp-emoji-btn-active {
  background: var(--asp-accent-bg);
  border-color: var(--asp-accent-border);
}

.asp-inline-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.asp-input {
  border: 0.5px solid var(--asp-border);
  border-radius: 6px;
  background: var(--asp-bg);
  color: var(--asp-text);
  font-size: 12px;
  padding: 4px 8px;
  width: 140px;
  outline: none;
}

.asp-input:focus {
  border-color: var(--asp-accent);
}

.asp-file-input {
  display: none;
}

.asp-hint {
  font-size: 12px;
  color: var(--asp-text-muted);
}

.asp-error {
  font-size: 12px;
  color: var(--asp-err-text);
}

.asp-editor-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  padding-top: 2px;
}

.asp-empty {
  padding: 10px 8px;
  font-size: 12px;
  color: var(--asp-text-muted);
}

.asp-toast {
  position: fixed;
  right: 12px;
  bottom: 12px;
  padding: 6px 10px;
  border-radius: 6px;
  border: 0.5px solid var(--asp-border);
  background: var(--asp-card);
  color: var(--asp-text);
  font-size: 12px;
  pointer-events: none;
}

.asp-toast-err {
  background: var(--asp-err-bg);
  color: var(--asp-err-text);
  border-color: var(--asp-err);
}

.asp-toast-ok {
  background: var(--asp-ok-bg);
  color: var(--asp-ok-text);
}

.asp-chevron {
  font-size: 12px;
  color: var(--asp-text-muted);
}

${swatchClasses}
`;
}

function buildAppJs() {
  const messagesJson = safeJsonLiteral(MESSAGES);
  const colorKeysJson = safeJsonLiteral(COLOR_KEYS);
  const quickEmojisJson = safeJsonLiteral(QUICK_EMOJIS);
  const routesJson = safeJsonLiteral(API_ROUTES);
  const rowPresetsJson = safeJsonLiteral(ROW_PRESETS);

  return `(function () {
  'use strict';

  var MESSAGES = ${messagesJson};
  var COLOR_KEYS = ${colorKeysJson};
  var QUICK_EMOJIS = ${quickEmojisJson};
  var ROUTES = ${routesJson};
  var ROW_PRESETS = ${rowPresetsJson};
  var ICON_MAX_BYTES = ${ICON_MAX_BYTES};

  function getAuthToken() {
    var injected = (typeof window.__ANTIGRAVITY_SIDECAR_CONFIG__ === 'object' && window.__ANTIGRAVITY_SIDECAR_CONFIG__ !== null)
      ? window.__ANTIGRAVITY_SIDECAR_CONFIG__
      : null;
    if (injected && typeof injected.token === 'string' && injected.token) {
      return injected.token;
    }
    var rawSearch = (typeof window.__ANTIGRAVITY_SIDECAR_SEARCH__ === 'string' && window.__ANTIGRAVITY_SIDECAR_SEARCH__)
      ? window.__ANTIGRAVITY_SIDECAR_SEARCH__
      : (window.location.search || '');
    var search = rawSearch && rawSearch.charAt(0) !== '?' ? ('?' + rawSearch) : rawSearch;
    try {
      return new URLSearchParams(search).get('token') || '';
    } catch (e) {
      return '';
    }
  }

  function getAutoProjectColor(projectId) {
    var raw = String(projectId || '').trim();
    if (!raw || raw === 'outside-of-project' || raw === 'default-cli-project') return '';
    var hash = 0x811c9dc5;
    for (var i = 0; i < raw.length; i++) {
      hash ^= raw.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return COLOR_KEYS[hash % COLOR_KEYS.length];
  }

  function resolveEffectiveProjectColor(projectId, cfg, explicitStyle) {
    var st = explicitStyle || (cfg && cfg.projects && cfg.projects[projectId]) || null;
    if (st && st.color === 'none') return '';
    if (st && st.color && COLOR_KEYS.indexOf(st.color) >= 0) return st.color;
    if (!cfg || cfg.autoProjectColors !== false) return getAutoProjectColor(projectId);
    return '';
  }

  var TOKEN = getAuthToken();

  var state = {
    snapshot: null,
    lastSig: '',
    editor: null,
    toast: null,
    toastTimer: null,
    busy: false
  };

  function detectDarkFromColor(value) {
    if (typeof value !== 'string') return null;
    var v = value.trim().toLowerCase();
    var mHex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
    var r, g, b;
    if (mHex) {
      var h = mHex[1];
      if (h.length === 3) {
        r = parseInt(h[0] + h[0], 16);
        g = parseInt(h[1] + h[1], 16);
        b = parseInt(h[2] + h[2], 16);
      } else {
        r = parseInt(h.slice(0, 2), 16);
        g = parseInt(h.slice(2, 4), 16);
        b = parseInt(h.slice(4, 6), 16);
      }
    } else {
      var mRgb = v.match(/^rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
      if (!mRgb) return null;
      r = parseInt(mRgb[1], 10);
      g = parseInt(mRgb[2], 10);
      b = parseInt(mRgb[3], 10);
    }
    var lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return lum < 0.5;
  }

  function applyThemeFromHost(cssVars) {
    if (!cssVars || typeof cssVars !== 'object') return;
    var candidates = [
      cssVars['--vscode-editor-background'],
      cssVars['--vscode-sideBar-background'],
      cssVars['--background'],
      cssVars['--color-background']
    ];
    for (var i = 0; i < candidates.length; i++) {
      var isDark = detectDarkFromColor(candidates[i]);
      if (isDark !== null) {
        document.documentElement.setAttribute('data-asp-theme', isDark ? 'dark' : 'light');
        return;
      }
    }
  }

  window.addEventListener('message', function (event) {
    if (event && event.data && event.data.type === 'theme-change' && event.data.payload) {
      applyThemeFromHost(event.data.payload.cssVariables);
    }
  });

  function resolveLang() {
    var cfg = state.snapshot && state.snapshot.config;
    var pref = (cfg && cfg.language) || 'auto';
    if (pref === 'zh-CN' || pref === 'en') return pref;
    var detected = String((state.snapshot && state.snapshot.detectedLang) || navigator.language || '').toLowerCase();
    if (detected.indexOf('en') === 0) return 'en';
    return 'zh-CN';
  }

  function tr(key, vars) {
    var lang = resolveLang();
    var dict = MESSAGES[lang] || MESSAGES['zh-CN'];
    var text = dict[key];
    if (text === undefined) text = MESSAGES['zh-CN'][key];
    if (text === undefined) text = key;
    if (vars && typeof vars === 'object') {
      var keys = Object.keys(vars);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        text = text.split('{' + k + '}').join(String(vars[k]));
      }
    }
    return text;
  }

  function colorName(key) {
    var map = {
      blue: 'colorBlue',
      indigo: 'colorIndigo',
      violet: 'colorViolet',
      crimson: 'colorCrimson',
      amber: 'colorAmber',
      grass: 'colorGrass',
      teal: 'colorTeal',
      bronze: 'colorBronze'
    };
    return tr(map[key] || 'colorNone');
  }

  function h(tag, props, children) {
    var el = document.createElement(tag);
    if (props) {
      var keys = Object.keys(props);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var v = props[k];
        if (v === undefined || v === null || v === false) continue;
        if (k === 'className') {
          el.className = v;
        } else if (k === 'text') {
          el.textContent = String(v);
        } else if (k === 'value') {
          el.value = String(v);
        } else if (k === 'disabled') {
          el.disabled = Boolean(v);
        } else if (k.indexOf('on') === 0 && typeof v === 'function') {
          el.addEventListener(k.slice(2).toLowerCase(), v);
        } else {
          el.setAttribute(k, v === true ? '' : String(v));
        }
      }
    }
    if (children) {
      var list = Array.isArray(children) ? children : [children];
      for (var j = 0; j < list.length; j++) {
        var child = list[j];
        if (child === null || child === undefined || child === false) continue;
        if (typeof child === 'string' || typeof child === 'number') {
          el.appendChild(document.createTextNode(String(child)));
        } else {
          el.appendChild(child);
        }
      }
    }
    return el;
  }

  function iconUrl(assetPath) {
    if (!assetPath || assetPath.indexOf('icons/') !== 0) return '';
    var file = assetPath.slice('icons/'.length);
    return ROUTES.iconPrefix + encodeURIComponent(file) + '?token=' + encodeURIComponent(TOKEN);
  }

  function showToast(text, isError) {
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toast = { text: text, isError: Boolean(isError) };
    renderToast();
    state.toastTimer = setTimeout(function () {
      state.toast = null;
      renderToast();
    }, 2200);
  }

  function renderToast() {
    var existing = document.getElementById('asp-toast-el');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    if (!state.toast) return;
    var cls = 'asp-toast ' + (state.toast.isError ? 'asp-toast-err' : 'asp-toast-ok');
    document.body.appendChild(h('div', { id: 'asp-toast-el', className: cls, text: state.toast.text }));
  }

  async function apiRequest(path, options) {
    var opts = options || {};
    var headers = { 'X-Sidecar-Token': TOKEN };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    var resp = await fetch(path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    });
    var data = null;
    try {
      data = await resp.json();
    } catch (e) {
      data = null;
    }
    if (!resp.ok) {
      var err = new Error((data && (data.message || data.error)) || ('HTTP ' + resp.status));
      err.code = data && data.error;
      err.status = resp.status;
      throw err;
    }
    return data;
  }

  function computeSig(snap) {
    if (!snap) return '';
    var hInfo = snap.health || {};
    var adapter = hInfo.adapterHealth || {};
    return JSON.stringify({
      rev: snap.revision,
      lang: snap.detectedLang,
      cdp: hInfo.cdpConnected,
      att: hInfo.attachedTargets,
      mp: hInfo.missingPort,
      aOk: adapter.ok,
      aMis: adapter.missing,
      uc: snap.unreadCount,
      pc: (snap.projects || []).length,
      cc: (snap.conversations || []).length
    });
  }

  function isEditorInputFocused() {
    var active = document.activeElement;
    if (!active) return false;
    var tag = (active.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA';
  }

  async function fetchSnapshot(forceRender) {
    try {
      var snap = await apiRequest(ROUTES.snapshot);
      var sig = computeSig(snap);
      state.snapshot = snap;
      if (forceRender || (sig !== state.lastSig && !isEditorInputFocused())) {
        state.lastSig = sig;
        render();
      }
    } catch (e) {
      /* keep last good snapshot on transient errors */
    }
  }

  async function updateConfig(patch) {
    if (state.busy) return;
    state.busy = true;
    try {
      await apiRequest(ROUTES.config, { method: 'POST', body: patch });
      showToast(tr('saved'), false);
      await fetchSnapshot(true);
    } catch (e) {
      showToast(tr('saveFailed'), true);
    } finally {
      state.busy = false;
    }
  }

  async function ackAllUnread() {
    if (state.busy) return;
    state.busy = true;
    try {
      await apiRequest(ROUTES.unreadAck, { method: 'POST', body: { all: true } });
      showToast(tr('saved'), false);
      await fetchSnapshot(true);
    } catch (e) {
      showToast(tr('saveFailed'), true);
    } finally {
      state.busy = false;
    }
  }

  function openEditor(type, id, currentStyle) {
    if (state.editor && state.editor.type === type && state.editor.id === id) {
      state.editor = null;
      render();
      return;
    }
    var style = currentStyle || {};
    var icon = style.icon || null;
    state.editor = {
      type: type,
      id: id,
      color: (style.color && style.color !== 'none') ? style.color : 'none',
      iconType: icon ? icon.type : 'none',
      iconValue: icon ? icon.value : '',
      emojiInput: (icon && icon.type === 'emoji') ? icon.value : '',
      error: '',
      uploading: false
    };
    render();
  }

  async function applyEditor() {
    var ed = state.editor;
    if (!ed || state.busy) return;
    var iconPayload = null;
    if (ed.iconType === 'asset' && ed.iconValue) {
      iconPayload = { type: 'asset', value: ed.iconValue };
    } else if (ed.emojiInput && ed.emojiInput.trim()) {
      iconPayload = { type: 'emoji', value: ed.emojiInput.trim().slice(0, 16) };
    }
    var endpoint = ed.type === 'project' ? ROUTES.projectStyle : ROUTES.conversationStyle;
    var body = ed.type === 'project'
      ? { projectId: ed.id, color: ed.color === 'none' ? 'none' : ed.color, icon: iconPayload }
      : { conversationId: ed.id, color: ed.color === 'none' ? null : ed.color, icon: iconPayload };

    state.busy = true;
    try {
      await apiRequest(endpoint, { method: 'POST', body: body });
      state.editor = null;
      showToast(tr('saved'), false);
      await fetchSnapshot(true);
    } catch (e) {
      ed.error = tr('saveFailed');
      render();
    } finally {
      state.busy = false;
    }
  }

  async function resetEditor() {
    var ed = state.editor;
    if (!ed || state.busy) return;
    var endpoint = ed.type === 'project' ? ROUTES.projectStyle : ROUTES.conversationStyle;
    var body = ed.type === 'project'
      ? { projectId: ed.id, color: null, icon: null, clear: true }
      : { conversationId: ed.id, color: null, icon: null, clear: true };
    state.busy = true;
    try {
      await apiRequest(endpoint, { method: 'POST', body: body });
      state.editor = null;
      showToast(tr('saved'), false);
      await fetchSnapshot(true);
    } catch (e) {
      ed.error = tr('saveFailed');
      render();
    } finally {
      state.busy = false;
    }
  }

  function handleIconFile(file) {
    var ed = state.editor;
    if (!ed || !file) return;
    if (file.size > ICON_MAX_BYTES) {
      ed.error = tr('uploadTooLarge');
      render();
      return;
    }
    ed.error = '';
    ed.uploading = true;
    render();
    var reader = new FileReader();
    reader.onload = async function () {
      try {
        var res = await apiRequest(ROUTES.iconUpload, {
          method: 'POST',
          body: { base64: String(reader.result || ''), filename: file.name || 'icon.png' }
        });
        if (state.editor === ed && res && res.icon) {
          ed.iconType = 'asset';
          ed.iconValue = res.icon.value;
          ed.emojiInput = '';
          ed.error = '';
        }
      } catch (e) {
        if (state.editor === ed) {
          ed.error = e.code === 'TOO_LARGE' ? tr('uploadTooLarge') : tr('uploadFailed');
        }
      } finally {
        if (state.editor === ed) {
          ed.uploading = false;
          render();
        }
      }
    };
    reader.onerror = function () {
      if (state.editor === ed) {
        ed.uploading = false;
        ed.error = tr('uploadFailed');
        render();
      }
    };
    reader.readAsDataURL(file);
  }

  function renderIconPreview(icon) {
    if (!icon) return h('span', { className: 'asp-icon-slot' });
    if (icon.type === 'emoji' && icon.value) {
      return h('span', { className: 'asp-icon-slot', text: icon.value });
    }
    if (icon.type === 'asset' && icon.value) {
      var src = iconUrl(icon.value);
      if (src) {
        return h('span', { className: 'asp-icon-slot' }, [
          h('img', { className: 'asp-icon-img', src: src, alt: '' })
        ]);
      }
    }
    return h('span', { className: 'asp-icon-slot' });
  }

  function renderEditor(ed) {
    var swatchNodes = [
      h('button', {
        type: 'button',
        className: 'asp-swatch-btn' + (ed.color === 'none' ? ' asp-swatch-btn-active' : ''),
        title: tr('colorNone'),
        text: '×',
        onClick: function () { ed.color = 'none'; render(); }
      })
    ];
    for (var i = 0; i < COLOR_KEYS.length; i++) {
      (function (colorKey) {
        swatchNodes.push(h('button', {
          type: 'button',
          className: 'asp-swatch-btn asp-swatch-' + colorKey + (ed.color === colorKey ? ' asp-swatch-btn-active' : ''),
          title: colorName(colorKey),
          onClick: function () { ed.color = colorKey; render(); }
        }));
      })(COLOR_KEYS[i]);
    }

    var emojiNodes = [];
    for (var j = 0; j < QUICK_EMOJIS.length; j++) {
      (function (em) {
        var active = ed.iconType !== 'asset' && ed.emojiInput === em;
        emojiNodes.push(h('button', {
          type: 'button',
          className: 'asp-emoji-btn' + (active ? ' asp-emoji-btn-active' : ''),
          text: em,
          onClick: function () {
            ed.iconType = 'emoji';
            ed.iconValue = em;
            ed.emojiInput = em;
            render();
          }
        }));
      })(QUICK_EMOJIS[j]);
    }

    var fileInput = h('input', {
      type: 'file',
      className: 'asp-file-input',
      accept: '.png,.webp,.svg,image/png,image/webp,image/svg+xml',
      onChange: function (ev) {
        var file = ev.target && ev.target.files && ev.target.files[0];
        if (file) handleIconFile(file);
        ev.target.value = '';
      }
    });

    var previewIcon = ed.iconType === 'asset' && ed.iconValue
      ? { type: 'asset', value: ed.iconValue }
      : (ed.emojiInput ? { type: 'emoji', value: ed.emojiInput } : null);

    return h('div', { className: 'asp-editor' }, [
      h('div', { className: 'asp-field' }, [
        h('span', { className: 'asp-field-label', text: tr('colorLabel') }),
        h('div', { className: 'asp-swatches' }, swatchNodes)
      ]),
      h('div', { className: 'asp-field' }, [
        h('span', { className: 'asp-field-label', text: tr('emojiLabel') }),
        h('div', { className: 'asp-emoji-grid' }, emojiNodes),
        h('div', { className: 'asp-inline-row' }, [
          h('input', {
            type: 'text',
            className: 'asp-input',
            placeholder: tr('emojiPlaceholder'),
            value: ed.emojiInput,
            onInput: function (ev) {
              ed.emojiInput = ev.target.value;
              if (ev.target.value.trim()) {
                ed.iconType = 'emoji';
                ed.iconValue = ev.target.value.trim();
              } else if (ed.iconType === 'emoji') {
                ed.iconType = 'none';
                ed.iconValue = '';
              }
            }
          }),
          previewIcon ? renderIconPreview(previewIcon) : null
        ])
      ]),
      h('div', { className: 'asp-field' }, [
        h('span', { className: 'asp-field-label', text: tr('uploadLabel') }),
        h('div', { className: 'asp-inline-row' }, [
          fileInput,
          h('button', {
            type: 'button',
            className: 'asp-btn',
            disabled: ed.uploading,
            text: tr('uploadBtn'),
            onClick: function () { fileInput.click(); }
          }),
          h('span', { className: 'asp-hint', text: tr('uploadHint') })
        ]),
        ed.error ? h('span', { className: 'asp-error', text: ed.error }) : null
      ]),
      h('div', { className: 'asp-editor-actions' }, [
        h('button', {
          type: 'button',
          className: 'asp-btn',
          text: tr('resetBtn'),
          onClick: resetEditor
        }),
        h('button', {
          type: 'button',
          className: 'asp-btn',
          text: tr('closeBtn'),
          onClick: function () { state.editor = null; render(); }
        }),
        h('button', {
          type: 'button',
          className: 'asp-btn asp-btn-primary',
          text: tr('applyBtn'),
          onClick: applyEditor
        })
      ])
    ]);
  }

  function renderStatusInfo(health) {
    if (!health) {
      return { text: tr('statusWaiting'), ok: false, warn: false, hintTitle: '', hintBody: '' };
    }
    var adapter = health.adapterHealth;
    if (health.missingPort) {
      return {
        text: tr('statusNoPort'),
        ok: false,
        warn: true,
        hintTitle: tr('statusNoPort'),
        hintBody: tr('statusNoPortHint')
      };
    }
    if (!health.cdpConnected) {
      return {
        text: tr('statusWaiting'),
        ok: false,
        warn: true,
        hintTitle: tr('statusWaiting'),
        hintBody: health.lastError || ''
      };
    }
    if (adapter && adapter.ok === false && Array.isArray(adapter.missing) && adapter.missing.length > 0) {
      return {
        text: tr('statusMismatch'),
        ok: false,
        warn: true,
        hintTitle: tr('statusMismatch'),
        hintBody: tr('statusMismatchHint', { missing: adapter.missing.join(', ') })
      };
    }
    if (health.attachedTargets > 0) {
      return { text: tr('statusConnected'), ok: true, warn: false, hintTitle: '', hintBody: '' };
    }
    return { text: tr('statusWaiting'), ok: false, warn: false, hintTitle: '', hintBody: '' };
  }

  function render() {
    var root = document.getElementById('asp-aux-root');
    if (!root) return;
    var snap = state.snapshot;
    if (!snap) {
      root.replaceChildren(h('div', { className: 'asp-empty', text: tr('statusWaiting') }));
      return;
    }

    var cfg = snap.config || {};
    var recent = cfg.recentPanel || {};
    var langPref = cfg.language || 'auto';
    var enabled = cfg.enabled !== false;
    var unreadCount = Number(snap.unreadCount || 0);
    var status = renderStatusInfo(snap.health);

    var langButtons = [
      { id: 'auto', label: tr('langAuto') },
      { id: 'zh-CN', label: tr('langZh') },
      { id: 'en', label: tr('langEn') }
    ].map(function (item) {
      return h('button', {
        type: 'button',
        className: 'asp-seg-btn' + (langPref === item.id ? ' asp-seg-btn-active' : ''),
        text: item.label,
        onClick: function () { updateConfig({ language: item.id }); }
      });
    });

    var header = h('div', { className: 'asp-header' }, [
      h('div', { className: 'asp-header-left' }, [
        h('h1', { className: 'asp-title', text: tr('appTitle') }),
        h('span', {
          className: 'asp-status-pill' + (status.ok ? ' asp-status-pill-ok' : (status.warn ? ' asp-status-pill-warn' : ''))
        }, [
          h('span', { className: 'asp-status-dot' + (status.ok ? ' asp-status-dot-ok' : (status.warn ? ' asp-status-dot-warn' : '')) }),
          status.text
        ])
      ]),
      h('div', { className: 'asp-header-right' }, [
        h('div', { className: 'asp-seg' }, langButtons),
        h('button', {
          type: 'button',
          className: 'asp-btn ' + (enabled ? 'asp-btn-toggle-on' : 'asp-btn-toggle-off'),
          text: enabled ? tr('enabled') : tr('paused'),
          onClick: function () { updateConfig({ enabled: !enabled }); }
        })
      ])
    ]);

    var nodes = [header];

    if (status.warn && (status.hintTitle || status.hintBody)) {
      nodes.push(h('div', { className: 'asp-notice' }, [
        h('span', { className: 'asp-notice-title', text: status.hintTitle }),
        status.hintBody ? h('span', { text: status.hintBody }) : null
      ]));
    }

    var rowButtons = ROW_PRESETS.map(function (n) {
      return h('button', {
        type: 'button',
        className: 'asp-seg-btn' + (Number(recent.visibleRows || 6) === n ? ' asp-seg-btn-active' : ''),
        text: tr('rowCountUnit', { n: n }),
        onClick: function () { updateConfig({ recentPanel: { visibleRows: n } }); }
      });
    });

    var recentSection = h('div', { className: 'asp-section' }, [
      h('div', { className: 'asp-section-head' }, [
        h('h2', { className: 'asp-section-title', text: tr('sectionRecent') }),
        h('button', {
          type: 'button',
          className: 'asp-btn',
          disabled: unreadCount === 0,
          text: unreadCount > 0
            ? (tr('markAllRead') + ' (' + tr('unreadCountLabel', { n: unreadCount }) + ')')
            : tr('markAllRead'),
          onClick: ackAllUnread
        })
      ]),
      h('div', { className: 'asp-control-row' }, [
        h('span', { className: 'asp-control-label', text: tr('collapsedLabel') }),
        h('button', {
          type: 'button',
          className: 'asp-btn ' + (recent.collapsed ? 'asp-btn-primary' : ''),
          text: recent.collapsed ? tr('expand') : tr('collapse'),
          onClick: function () { updateConfig({ recentPanel: { collapsed: !recent.collapsed } }); }
        })
      ]),
      h('div', { className: 'asp-control-row' }, [
        h('span', { className: 'asp-control-label', text: tr('visibleRowsLabel') }),
        h('div', { className: 'asp-seg' }, rowButtons)
      ]),
      h('div', { className: 'asp-control-row' }, [
        h('span', { className: 'asp-control-label', text: tr('pinActiveLabel') }),
        h('button', {
          type: 'button',
          className: 'asp-btn ' + (recent.pinActiveOnTop !== false ? 'asp-btn-toggle-on' : 'asp-btn-toggle-off'),
          text: recent.pinActiveOnTop !== false ? tr('enabled') : tr('paused'),
          onClick: function () { updateConfig({ recentPanel: { pinActiveOnTop: recent.pinActiveOnTop === false } }); }
        })
      ]),
      h('div', { className: 'asp-control-row' }, [
        h('span', { className: 'asp-control-label', text: tr('autoProjectColorsLabel') }),
        h('button', {
          type: 'button',
          className: 'asp-btn ' + (cfg.autoProjectColors !== false ? 'asp-btn-toggle-on' : 'asp-btn-toggle-off'),
          text: cfg.autoProjectColors !== false ? tr('enabled') : tr('paused'),
          onClick: function () { updateConfig({ autoProjectColors: cfg.autoProjectColors === false }); }
        })
      ])
    ]);
    nodes.push(recentSection);

    var projects = Array.isArray(snap.projects) ? snap.projects : [];
    var projectNodes = [];
    if (projects.length === 0) {
      projectNodes.push(h('div', { className: 'asp-empty', text: tr('projectsEmpty') }));
    } else {
      for (var p = 0; p < projects.length; p++) {
        (function (proj) {
          var style = proj.style || (cfg.projects && cfg.projects[proj.projectId]) || null;
          var colorKey = resolveEffectiveProjectColor(proj.projectId, cfg, style) || null;
          var isEditing = state.editor && state.editor.type === 'project' && state.editor.id === proj.projectId;
          var hasStyle = Boolean(style && ((style.color && (style.color === 'none' || COLOR_KEYS.indexOf(style.color) >= 0)) || style.icon));
          projectNodes.push(h('div', {
            className: 'asp-item-card' + (colorKey ? (' asp-item-tint-' + colorKey) : '')
          }, [
            h('button', {
              type: 'button',
              className: 'asp-item-row',
              onClick: function () { openEditor('project', proj.projectId, style); }
            }, [
              h('div', { className: 'asp-item-main' }, [
                h('span', { className: 'asp-color-dot' + (colorKey ? (' asp-dot-' + colorKey) : '') }),
                style && style.icon ? renderIconPreview(style.icon) : null,
                h('span', { className: 'asp-item-name', text: proj.label || proj.projectId })
              ]),
              h('div', { className: 'asp-item-meta' }, [
                hasStyle ? h('span', { className: 'asp-tag asp-tag-accent', text: tr('customizedTag') }) : null,
                h('span', { className: 'asp-chevron', text: isEditing ? '▾' : '▸' })
              ])
            ]),
            isEditing ? renderEditor(state.editor) : null
          ]));
        })(projects[p]);
      }
    }

    nodes.push(h('div', { className: 'asp-section' }, [
      h('div', { className: 'asp-section-head' }, [
        h('h2', { className: 'asp-section-title', text: tr('sectionProjects') })
      ]),
      h('div', { className: 'asp-list' }, projectNodes)
    ]));

    var conversations = Array.isArray(snap.conversations) ? snap.conversations : [];
    var convNodes = [];
    if (conversations.length === 0) {
      convNodes.push(h('div', { className: 'asp-empty', text: tr('conversationsEmpty') }));
    } else {
      for (var c = 0; c < conversations.length; c++) {
        (function (conv) {
          var style = conv.style || (cfg.conversations && cfg.conversations[conv.conversationId]) || null;
          var colorKey = style && style.color && COLOR_KEYS.indexOf(style.color) >= 0 ? style.color : null;
          var isEditing = state.editor && state.editor.type === 'conversation' && state.editor.id === conv.conversationId;
          var isCustom = Boolean(conv.customized || colorKey || (style && style.icon));
          convNodes.push(h('div', {
            className: 'asp-item-card' + (colorKey ? (' asp-item-tint-' + colorKey) : '')
          }, [
            h('button', {
              type: 'button',
              className: 'asp-item-row',
              onClick: function () { openEditor('conversation', conv.conversationId, style); }
            }, [
              h('div', { className: 'asp-item-main' }, [
                h('span', { className: 'asp-color-dot' + (colorKey ? (' asp-dot-' + colorKey) : '') }),
                style && style.icon ? renderIconPreview(style.icon) : null,
                h('span', { className: 'asp-item-name', text: conv.title || conv.conversationId.slice(0, 8) })
              ]),
              h('div', { className: 'asp-item-meta' }, [
                h('span', {
                  className: 'asp-tag' + (isCustom ? ' asp-tag-accent' : ''),
                  text: isCustom ? tr('customizedTag') : tr('recentTag')
                }),
                h('span', { className: 'asp-chevron', text: isEditing ? '▾' : '▸' })
              ])
            ]),
            isEditing ? renderEditor(state.editor) : null
          ]));
        })(conversations[c]);
      }
    }

    nodes.push(h('div', { className: 'asp-section' }, [
      h('div', { className: 'asp-section-head' }, [
        h('h2', { className: 'asp-section-title', text: tr('sectionConversations') })
      ]),
      h('div', { className: 'asp-list' }, convNodes)
    ]));

    root.replaceChildren.apply(root, nodes);
  }

  void fetchSnapshot(true);
  setInterval(function () {
    if (!document.hidden) {
      void fetchSnapshot(false);
    }
  }, 3000);
})();
`;
}

const INDEX_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sidebar Plus</title>
  <link rel="stylesheet" href="/app.css">
</head>
<body>
  <div id="asp-aux-root"></div>
  <script src="/preload.js"></script>
  <script src="/app.js"></script>
</body>
</html>
`;

export async function startAuxPaneServer({
  port,
  token,
  preloadPath,
  iconsDir,
  store,
  saveIcon,
  readIcon,
  getSnapshot,
  onConfigChanged,
  getHealth
}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { origin: '', port: 0, close: async () => {} };
  }

  const verifyToken = createTimingSafeVerifier(token);
  let preloadJs = '';
  if (preloadPath && existsSync(preloadPath)) {
    try {
      preloadJs = readFileSync(preloadPath, 'utf8');
    } catch {
      preloadJs = '';
    }
  }

  const appCss = buildAppCss();
  const appJs = buildAppJs();

  const server = createServer(async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    let url;
    try {
      url = new URL(req.url || '/', `http://${BIND_HOST}:${port}`);
    } catch {
      sendJson(res, 400, { ok: false, error: 'INVALID_URL' });
      return;
    }

    const pathname = url.pathname;

    if (method === 'GET' && pathname === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'",
        'Cache-Control': 'no-store'
      });
      res.end(INDEX_HTML);
      return;
    }

    if (method === 'GET' && pathname === '/preload.js') {
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store'
      });
      res.end(preloadJs);
      return;
    }

    if (method === 'GET' && pathname === '/app.css') {
      res.writeHead(200, {
        'Content-Type': 'text/css; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store'
      });
      res.end(appCss);
      return;
    }

    if (method === 'GET' && pathname === '/app.js') {
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store'
      });
      res.end(appJs);
      return;
    }

    if (pathname.startsWith('/api/')) {
      const origin = req.headers.origin;
      const expectedOrigin = `http://${BIND_HOST}:${port}`;
      if (origin && origin !== 'null' && origin !== expectedOrigin) {
        sendJson(res, 403, { ok: false, error: 'ORIGIN_DENIED' });
        return;
      }
      const isIconGet = method === 'GET' && pathname.startsWith(API_ROUTES.iconPrefix);
      const headerToken = typeof req.headers['x-sidecar-token'] === 'string'
        ? req.headers['x-sidecar-token']
        : '';
      const queryToken = isIconGet ? (url.searchParams.get('token') || '') : '';
      if (!verifyToken(headerToken || queryToken)) {
        sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
        return;
      }

      try {
        if (method === 'GET' && pathname === API_ROUTES.snapshot) {
          const snap = getSnapshot?.() || {};
          sendJson(res, 200, {
            ...snap,
            health: snap.health ?? getHealth?.() ?? null,
            revision: store.getRevision()
          });
          return;
        }

        if (method === 'POST' && pathname === API_ROUTES.config) {
          const body = await readJsonBody(req, DEFAULT_BODY_LIMIT);
          const updated = store.updateConfig(body) ?? store.getConfig();
          onConfigChanged?.('config');
          sendJson(res, 200, {
            ok: true,
            config: updated,
            revision: store.getRevision()
          });
          return;
        }

        if (method === 'POST' && pathname === API_ROUTES.projectStyle) {
          const body = await readJsonBody(req, DEFAULT_BODY_LIMIT);
          if (typeof body.projectId !== 'string' || body.projectId.trim().length === 0) {
            sendJson(res, 400, { ok: false, error: 'INVALID_PROJECT_ID' });
            return;
          }
          const updated = store.setProjectStyle(body.projectId, {
            color: body.color,
            icon: body.icon,
            clear: Boolean(body.clear)
          }) ?? store.getConfig();
          onConfigChanged?.('style');
          sendJson(res, 200, {
            ok: true,
            config: updated,
            revision: store.getRevision()
          });
          return;
        }

        if (method === 'POST' && pathname === API_ROUTES.conversationStyle) {
          const body = await readJsonBody(req, DEFAULT_BODY_LIMIT);
          if (typeof body.conversationId !== 'string' || body.conversationId.trim().length === 0) {
            sendJson(res, 400, { ok: false, error: 'INVALID_CONVERSATION_ID' });
            return;
          }
          const updated = store.setConversationStyle(body.conversationId, {
            color: body.color,
            icon: body.icon,
            clear: Boolean(body.clear)
          }) ?? store.getConfig();
          onConfigChanged?.('style');
          sendJson(res, 200, {
            ok: true,
            config: updated,
            revision: store.getRevision()
          });
          return;
        }

        if (method === 'POST' && pathname === API_ROUTES.iconUpload) {
          const body = await readJsonBody(req, ICON_UPLOAD_BODY_LIMIT);
          try {
            const saved = saveIcon({
              iconsDir,
              base64: body.base64,
              filename: body.filename
            });
            sendJson(res, 200, {
              ok: true,
              icon: saved.icon,
              bytes: saved.bytes,
              mimeType: saved.mimeType
            });
          } catch (err) {
            const status = err?.code === 'TOO_LARGE' ? 413 : 400;
            sendJson(res, status, {
              ok: false,
              error: err?.code || 'UPLOAD_FAILED',
              message: err?.message || 'Icon upload failed'
            });
          }
          return;
        }

        if (method === 'GET' && pathname.startsWith(API_ROUTES.iconPrefix)) {
          let fileName = '';
          try {
            fileName = decodeURIComponent(pathname.slice(API_ROUTES.iconPrefix.length));
          } catch {
            sendJson(res, 400, { ok: false, error: 'INVALID_ICON_PATH' });
            return;
          }
          const assetPath = `icons/${fileName}`;
          if (!ICON_ASSET_REGEX.test(assetPath)) {
            sendJson(res, 400, { ok: false, error: 'INVALID_ICON_PATH' });
            return;
          }
          const iconData = readIcon({ iconsDir, assetPath });
          if (!iconData) {
            sendJson(res, 404, { ok: false, error: 'ICON_NOT_FOUND' });
            return;
          }
          res.writeHead(200, {
            'Content-Type': iconData.mimeType,
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; sandbox",
            'Cache-Control': 'private, max-age=3600'
          });
          res.end(iconData.buffer);
          return;
        }

        if (method === 'POST' && pathname === API_ROUTES.unreadAck) {
          const body = await readJsonBody(req, DEFAULT_BODY_LIMIT);
          if (body.all === true) {
            store.ackAllUnread();
          } else if (typeof body.conversationId === 'string' && body.conversationId.length > 0) {
            store.ackUnread(body.conversationId);
          } else {
            sendJson(res, 400, { ok: false, error: 'INVALID_UNREAD_ACK' });
            return;
          }
          onConfigChanged?.('unread');
          sendJson(res, 200, {
            ok: true,
            unread: store.getUnread(),
            revision: store.getRevision()
          });
          return;
        }

        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
      } catch (err) {
        const status = err?.statusCode || 500;
        sendJson(res, status, {
          ok: false,
          error: err?.code || 'INTERNAL_ERROR',
          message: err?.message || 'Internal error'
        });
      }
      return;
    }

    sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, BIND_HOST, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const origin = `http://${BIND_HOST}:${port}`;
  const close = () => new Promise((resolve) => {
    server.close(() => resolve());
  });

  return { origin, port, close };
}
