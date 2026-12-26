/**
 * Persistent configuration, appearance style store, and unread state engine.
 */

import {
  ICON_ASSET_REGEX,
  UNREAD_MAX_ITEMS,
  RECENT_VISIBLE_ROWS_MIN,
  RECENT_VISIBLE_ROWS_MAX,
  RECENT_MAX_ITEMS_MIN,
  RECENT_MAX_ITEMS_MAX,
  SCHEMA_VERSION,
  createDefaultConfig,
  createDefaultUnreadState
} from './contracts.mjs';
import { COLOR_KEYS } from './radix-palette.mjs';
import { SUPPORTED_LANGUAGES } from './i18n.mjs';
import { readJsonSafe, writeJsonAtomic } from './atomic-fs.mjs';
import { gcUnusedIcons } from './icons.mjs';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f-\u009f]/;
const UNSAFE_EMOJI_CHARS_REGEX = /[<>"']/;

function isValidEntityId(id) {
  return (
    typeof id === 'string' &&
    id.trim().length > 0 &&
    id.length <= 200 &&
    !FORBIDDEN_KEYS.has(id)
  );
}

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function sanitizeIcon(icon) {
  if (icon === null || icon === undefined) {
    return null;
  }
  if (typeof icon !== 'object' || Array.isArray(icon)) {
    return null;
  }

  if (icon.type === 'emoji') {
    if (typeof icon.value !== 'string') return null;
    const trimmed = icon.value.trim();
    if (
      !trimmed ||
      trimmed.length > 16 ||
      UNSAFE_EMOJI_CHARS_REGEX.test(trimmed) ||
      CONTROL_CHAR_REGEX.test(trimmed)
    ) {
      return null;
    }
    return { type: 'emoji', value: trimmed };
  }

  if (icon.type === 'asset') {
    if (typeof icon.value !== 'string') return null;
    if (!ICON_ASSET_REGEX.test(icon.value)) return null;
    return { type: 'asset', value: icon.value };
  }

  return null;
}

export function sanitizeStyleEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return null;
  }

  let color = null;
  if (entry.color === 'none') {
    color = 'none';
  } else if (typeof entry.color === 'string' && COLOR_KEYS.includes(entry.color)) {
    color = entry.color;
  }
  const icon = sanitizeIcon(entry.icon);

  if (!color && !icon) {
    return null;
  }

  const updatedAt =
    Number.isFinite(Number(entry.updatedAt)) && Number(entry.updatedAt) > 0
      ? Math.floor(Number(entry.updatedAt))
      : Date.now();

  return { color, icon, updatedAt };
}

function sanitizeStyleMap(rawMap) {
  const out = {};
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) {
    return out;
  }
  for (const [key, value] of Object.entries(rawMap)) {
    if (!isValidEntityId(key)) continue;
    const entry = sanitizeStyleEntry(value);
    if (entry) {
      out[key] = entry;
    }
  }
  return out;
}

function sanitizeConfig(raw) {
  const defaults = createDefaultConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }

  const rpRaw =
    raw.recentPanel && typeof raw.recentPanel === 'object' && !Array.isArray(raw.recentPanel)
      ? raw.recentPanel
      : {};

  return {
    schemaVersion: SCHEMA_VERSION,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : defaults.enabled,
    autoProjectColors:
      typeof raw.autoProjectColors === 'boolean'
        ? raw.autoProjectColors
        : defaults.autoProjectColors,
    language: SUPPORTED_LANGUAGES.includes(raw.language) ? raw.language : defaults.language,
    recentPanel: {
      collapsed: typeof rpRaw.collapsed === 'boolean' ? rpRaw.collapsed : defaults.recentPanel.collapsed,
      visibleRows: clampInt(
        rpRaw.visibleRows,
        RECENT_VISIBLE_ROWS_MIN,
        RECENT_VISIBLE_ROWS_MAX,
        defaults.recentPanel.visibleRows
      ),
      maxItems: clampInt(
        rpRaw.maxItems,
        RECENT_MAX_ITEMS_MIN,
        RECENT_MAX_ITEMS_MAX,
        defaults.recentPanel.maxItems
      ),
      pinActiveOnTop:
        typeof rpRaw.pinActiveOnTop === 'boolean'
          ? rpRaw.pinActiveOnTop
          : defaults.recentPanel.pinActiveOnTop
    },
    projects: sanitizeStyleMap(raw.projects),
    conversations: sanitizeStyleMap(raw.conversations)
  };
}

function capUnreadItems(items) {
  const entries = Object.entries(items);
  if (entries.length <= UNREAD_MAX_ITEMS) {
    return items;
  }
  entries.sort((a, b) => b[1].finishedAt - a[1].finishedAt);
  const capped = {};
  for (let i = 0; i < UNREAD_MAX_ITEMS; i += 1) {
    const [k, v] = entries[i];
    capped[k] = v;
  }
  return capped;
}

function sanitizeUnread(raw) {
  const defaults = createDefaultUnreadState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const itemsRaw = raw.items && typeof raw.items === 'object' && !Array.isArray(raw.items)
    ? raw.items
    : {};
  const items = {};
  for (const [key, value] of Object.entries(itemsRaw)) {
    if (!isValidEntityId(key)) continue;
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const finishedAt = Number(value.finishedAt);
    if (!Number.isFinite(finishedAt) || finishedAt <= 0) continue;
    items[key] = {
      finishedAt: Math.floor(finishedAt),
      reason: value.reason === 'unfocused' ? 'unfocused' : 'bg'
    };
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    items: capUnreadItems(items)
  };
}

export function createStore({ configPath, unreadPath, iconsDir } = {}) {
  let config = sanitizeConfig(readJsonSafe(configPath, createDefaultConfig));
  let unread = sanitizeUnread(readJsonSafe(unreadPath, createDefaultUnreadState));
  let revision = 1;
  const listeners = new Set();

  function cloneConfig() {
    return structuredClone(config);
  }

  function cloneUnread() {
    return structuredClone(unread);
  }

  function notify(kind) {
    revision += 1;
    const payload = {
      revision,
      kind,
      config: cloneConfig(),
      unread: cloneUnread()
    };
    for (const listener of listeners) {
      try {
        listener(payload);
      } catch {
        // Isolate listener failures
      }
    }
  }

  function persistConfig() {
    if (configPath) {
      writeJsonAtomic(configPath, config);
    }
  }

  function persistUnread() {
    if (unreadPath) {
      writeJsonAtomic(unreadPath, unread);
    }
  }

  function safeGcIcons() {
    if (!iconsDir) return;
    try {
      gcUnusedIcons({ iconsDir, config });
    } catch {
      // Lazy GC must never fail style writes
    }
  }

  function setStyle(bucketName, entityId, styleInput) {
    if (!isValidEntityId(entityId)) {
      throw new Error(`Invalid ${bucketName} id`);
    }
    const shouldClear = Boolean(styleInput && styleInput.clear === true);
    const sanitized = shouldClear ? null : sanitizeStyleEntry(styleInput);
    const bucket = config[bucketName];

    if (sanitized) {
      bucket[entityId] = sanitized;
    } else if (Object.prototype.hasOwnProperty.call(bucket, entityId)) {
      delete bucket[entityId];
    }

    persistConfig();
    safeGcIcons();
    notify(bucketName === 'projects' ? 'projectStyle' : 'conversationStyle');
    return cloneConfig();
  }

  return {
    getConfig: cloneConfig,
    getUnread: cloneUnread,
    getRevision() {
      return revision;
    },
    getUnreadCount() {
      return Object.keys(unread.items).length;
    },
    onChange(listener) {
      if (typeof listener !== 'function') {
        return () => {};
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    updateConfig(patch) {
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
        return cloneConfig();
      }
      const next = {
        ...config,
        recentPanel: { ...config.recentPanel }
      };

      if (typeof patch.enabled === 'boolean') {
        next.enabled = patch.enabled;
      }
      if (typeof patch.autoProjectColors === 'boolean') {
        next.autoProjectColors = patch.autoProjectColors;
      }
      if (typeof patch.language === 'string' && SUPPORTED_LANGUAGES.includes(patch.language)) {
        next.language = patch.language;
      }
      if (patch.recentPanel && typeof patch.recentPanel === 'object' && !Array.isArray(patch.recentPanel)) {
        const rp = patch.recentPanel;
        if (typeof rp.collapsed === 'boolean') {
          next.recentPanel.collapsed = rp.collapsed;
        }
        if (rp.visibleRows !== undefined) {
          next.recentPanel.visibleRows = clampInt(
            rp.visibleRows,
            RECENT_VISIBLE_ROWS_MIN,
            RECENT_VISIBLE_ROWS_MAX,
            next.recentPanel.visibleRows
          );
        }
        if (rp.maxItems !== undefined) {
          next.recentPanel.maxItems = clampInt(
            rp.maxItems,
            RECENT_MAX_ITEMS_MIN,
            RECENT_MAX_ITEMS_MAX,
            next.recentPanel.maxItems
          );
        }
        if (typeof rp.pinActiveOnTop === 'boolean') {
          next.recentPanel.pinActiveOnTop = rp.pinActiveOnTop;
        }
      }

      config = next;
      persistConfig();
      notify('config');
      return cloneConfig();
    },
    setProjectStyle(projectId, styleInput) {
      return setStyle('projects', projectId, styleInput);
    },
    setConversationStyle(conversationId, styleInput) {
      return setStyle('conversations', conversationId, styleInput);
    },
    markUnread(conversationId, reason = 'bg', finishedAt = Date.now()) {
      if (!isValidEntityId(conversationId)) {
        return false;
      }
      const normalizedReason = reason === 'unfocused' ? 'unfocused' : 'bg';
      const ts = Number.isFinite(Number(finishedAt)) && Number(finishedAt) > 0
        ? Math.floor(Number(finishedAt))
        : Date.now();

      const existing = unread.items[conversationId];
      if (existing && existing.finishedAt === ts && existing.reason === normalizedReason) {
        return false;
      }

      unread.items[conversationId] = {
        finishedAt: ts,
        reason: normalizedReason
      };
      unread.items = capUnreadItems(unread.items);
      persistUnread();
      notify('unread');
      return true;
    },
    ackUnread(conversationId) {
      if (!isValidEntityId(conversationId)) {
        return false;
      }
      if (!Object.prototype.hasOwnProperty.call(unread.items, conversationId)) {
        return false;
      }
      delete unread.items[conversationId];
      persistUnread();
      notify('unread');
      return true;
    },
    ackAllUnread() {
      if (Object.keys(unread.items).length === 0) {
        return false;
      }
      unread.items = {};
      persistUnread();
      notify('unread');
      return true;
    },
    pruneUnread(validIdsSet) {
      if (!(validIdsSet instanceof Set)) {
        return false;
      }
      let changed = false;
      for (const id of Object.keys(unread.items)) {
        if (!validIdsSet.has(id)) {
          delete unread.items[id];
          changed = true;
        }
      }
      if (changed) {
        persistUnread();
        notify('unread');
      }
      return changed;
    }
  };
}

export function createUnreadEngine(store) {
  const prevStates = new Map();
  let initialized = false;

  return {
    processSnapshot(
      conversations,
      { activeConversationId = '', windowFocused = true, now = Date.now(), pruneMissing = false } = {}
    ) {
      const list = Array.isArray(conversations) ? conversations : [];
      const newlyMarked = [];

      if (!initialized) {
        for (const item of list) {
          if (!item || !item.conversationId) continue;
          prevStates.set(item.conversationId, item.runState || 'idle');
        }
        initialized = true;
        return { newlyMarked };
      }

      const validIds = new Set();
      for (const item of list) {
        if (!item || !item.conversationId) continue;
        const id = item.conversationId;
        const nextState = item.runState || 'idle';
        validIds.add(id);

        const prevState = prevStates.get(id);
        if ((prevState === 'running' || prevState === 'waiting') && nextState === 'idle') {
          if (id !== activeConversationId || !windowFocused) {
            const reason = id !== activeConversationId ? 'bg' : 'unfocused';
            if (store.markUnread(id, reason, now)) {
              newlyMarked.push(id);
            }
          }
        }

        prevStates.set(id, nextState);
      }

      if (pruneMissing && validIds.size > 0) {
        store.pruneUnread(validIds);
      }

      return { newlyMarked };
    }
  };
}
