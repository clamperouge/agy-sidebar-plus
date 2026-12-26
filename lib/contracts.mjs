/**
 * Shared schemas, limits, and API route constants for Sidecar, Aux Pane, and CDP client.
 */

export const SCHEMA_VERSION = 1;
export const ICON_MAX_BYTES = 512 * 1024;
export const ICON_ASSET_REGEX = /^icons\/[a-f0-9]{16,64}\.(png|webp|svg)$/;
export const UNREAD_MAX_ITEMS = 200;

export const RECENT_VISIBLE_ROWS_MIN = 3;
export const RECENT_VISIBLE_ROWS_MAX = 12;
export const RECENT_MAX_ITEMS_MIN = 5;
export const RECENT_MAX_ITEMS_MAX = 40;

export const DEFAULT_CONFIG = Object.freeze({
  schemaVersion: SCHEMA_VERSION,
  enabled: true,
  autoProjectColors: true,
  language: 'auto',
  recentPanel: Object.freeze({
    collapsed: false,
    visibleRows: 6,
    maxItems: 20,
    pinActiveOnTop: true
  }),
  projects: Object.freeze({}),
  conversations: Object.freeze({})
});

export const DEFAULT_UNREAD_STATE = Object.freeze({
  schemaVersion: SCHEMA_VERSION,
  items: Object.freeze({})
});

export const API_ROUTES = Object.freeze({
  snapshot: '/api/snapshot',
  config: '/api/config',
  projectStyle: '/api/style/project',
  conversationStyle: '/api/style/conversation',
  iconUpload: '/api/icon/upload',
  iconPrefix: '/api/icon/',
  unreadAck: '/api/unread/ack',
  clientState: '/api/client/state'
});

export const QUICK_EMOJIS = Object.freeze([
  '🧭', '📁', '⚡', '🛠️', '🎨', '🧪', '📦', '🚀',
  '🧩', '📝', '🔍', '🎯', '🌟', '🌿', '🔒', '💡'
]);

export function createDefaultConfig() {
  return {
    schemaVersion: SCHEMA_VERSION,
    enabled: true,
    autoProjectColors: true,
    language: 'auto',
    recentPanel: { ...DEFAULT_CONFIG.recentPanel },
    projects: {},
    conversations: {}
  };
}

export function createDefaultUnreadState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    items: {}
  };
}
