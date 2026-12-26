/**
 * Lightweight shared zh-CN / en dictionary.
 * Zero middle-dot (U+00B7) separators allowed in product UI copy.
 */

export const SUPPORTED_LANGUAGES = Object.freeze(['auto', 'zh-CN', 'en']);

export const MESSAGES = Object.freeze({
  'zh-CN': Object.freeze({
    appTitle: '侧栏增强',
    langAuto: '自动',
    langZh: '中文',
    langEn: 'EN',
    enabled: '已启用',
    paused: '已暂停',
    statusConnected: '已连接侧栏',
    statusNoPort: '未检测到本地调试端口',
    statusNoPortHint: '请确认 Antigravity 启动时带有 --remote-debugging-port=0 参数。本插件不会修改已有快捷方式。',
    statusMismatch: '检测到界面锚点变化',
    statusMismatchHint: '客户端版本可能已更新，缺失锚点：{missing}',
    statusWaiting: '正在连接桌面窗口',
    recentTitle: '最近对话',
    openSettings: '侧栏设置',
    settingsTitle: '侧栏设置',
    openFullSettings: '打开完整设置页',
    settingsTip: '悬停项目或对话点铅笔，或 Shift+右键可单独改色换图标',
    recentEmpty: '暂无符合条件的对话',
    markAllRead: '全部已读',
    collapse: '折叠',
    expand: '展开',
    standaloneProject: '独立对话',
    stateWaiting: '待审批',
    stateRunning: '运行中',
    stateDone: '已完成',
    dismissUnreadTitle: '点击标为已读',
    editAppearance: '设置外观',
    popoverProjectTitle: '项目外观',
    popoverConversationTitle: '会话外观',
    colorLabel: '配色',
    colorAuto: '自动',
    colorNone: '无',
    colorBlue: '蓝',
    colorIndigo: '靛',
    colorViolet: '紫',
    colorCrimson: '莓',
    colorAmber: '琥珀',
    colorGrass: '草绿',
    colorTeal: '青',
    colorBronze: '古铜',
    emojiLabel: '图标表情',
    emojiPlaceholder: '输入 Emoji',
    uploadLabel: '上传图标',
    uploadBtn: '选择图片',
    uploadHint: 'PNG / WebP / SVG，不超过 512 KB',
    uploadTooLarge: '图片超过 512 KB 上限',
    uploadFailed: '图标校验未通过或上传失败',
    applyBtn: '应用',
    resetBtn: '清除样式',
    closeBtn: '关闭',
    sectionRecent: '顶部时间流',
    visibleRowsLabel: '默认可见行数',
    autoProjectColorsLabel: '项目默认自动柔和配色',
    pinActiveLabel: '置顶运行中与待审批对话',
    collapsedLabel: '默认折叠时间流',
    sectionProjects: '项目外观',
    projectsEmpty: '暂未同步到项目列表',
    sectionConversations: '单会话覆盖',
    conversationsEmpty: '尚未自定义单会话外观',
    customizedTag: '已自定义',
    recentTag: '最近',
    rowCountUnit: '{n} 行',
    unreadCountLabel: '{n} 未读',
    timeNow: '刚刚',
    timeMin: '{n}分',
    timeHour: '{n}时',
    timeDay: '{n}天',
    saveFailed: '保存失败',
    saved: '已保存'
  }),
  en: Object.freeze({
    appTitle: 'Sidebar Plus',
    langAuto: 'Auto',
    langZh: '中文',
    langEn: 'EN',
    enabled: 'Enabled',
    paused: 'Paused',
    statusConnected: 'Connected to sidebar',
    statusNoPort: 'Local debug port not found',
    statusNoPortHint: 'Ensure Antigravity is launched with --remote-debugging-port=0. This plugin does not modify shortcuts.',
    statusMismatch: 'Sidebar anchor mismatch',
    statusMismatchHint: 'Client layout may have changed. Missing anchors: {missing}',
    statusWaiting: 'Connecting to desktop window',
    recentTitle: 'Recent',
    openSettings: 'Sidebar settings',
    settingsTitle: 'Sidebar Settings',
    openFullSettings: 'Open full settings',
    settingsTip: 'Hover any project or chat or Shift+Right-Click to customize color and icon',
    recentEmpty: 'No conversations yet',
    markAllRead: 'Mark all read',
    collapse: 'Collapse',
    expand: 'Expand',
    standaloneProject: 'Standalone',
    stateWaiting: 'Waiting',
    stateRunning: 'Running',
    stateDone: 'Done',
    dismissUnreadTitle: 'Click to mark read',
    editAppearance: 'Appearance',
    popoverProjectTitle: 'Project Appearance',
    popoverConversationTitle: 'Chat Appearance',
    colorLabel: 'Color',
    colorAuto: 'Auto',
    colorNone: 'None',
    colorBlue: 'Blue',
    colorIndigo: 'Indigo',
    colorViolet: 'Violet',
    colorCrimson: 'Crimson',
    colorAmber: 'Amber',
    colorGrass: 'Grass',
    colorTeal: 'Teal',
    colorBronze: 'Bronze',
    emojiLabel: 'Emoji Icon',
    emojiPlaceholder: 'Enter emoji',
    uploadLabel: 'Custom Icon',
    uploadBtn: 'Choose image',
    uploadHint: 'PNG / WebP / SVG, max 512 KB',
    uploadTooLarge: 'Image exceeds 512 KB limit',
    uploadFailed: 'Icon rejected or upload failed',
    applyBtn: 'Apply',
    resetBtn: 'Reset',
    closeBtn: 'Close',
    sectionRecent: 'Recent Timeline',
    visibleRowsLabel: 'Visible rows',
    autoProjectColorsLabel: 'Auto soft colors for projects',
    pinActiveLabel: 'Pin running and waiting chats',
    collapsedLabel: 'Collapse timeline',
    sectionProjects: 'Projects',
    projectsEmpty: 'No projects synced yet',
    sectionConversations: 'Chat Overrides',
    conversationsEmpty: 'No per-chat overrides yet',
    customizedTag: 'Custom',
    recentTag: 'Recent',
    rowCountUnit: '{n} rows',
    unreadCountLabel: '{n} unread',
    timeNow: 'now',
    timeMin: '{n}m',
    timeHour: '{n}h',
    timeDay: '{n}d',
    saveFailed: 'Save failed',
    saved: 'Saved'
  })
});

export function resolveLanguage(pref, detected) {
  if (pref === 'zh-CN' || pref === 'en') return pref;
  const raw = String(detected || '').toLowerCase();
  if (raw.startsWith('en')) return 'en';
  if (raw.startsWith('zh')) return 'zh-CN';
  return 'zh-CN';
}

export function t(lang, key, vars = null) {
  const dict = MESSAGES[lang === 'en' ? 'en' : 'zh-CN'] || MESSAGES['zh-CN'];
  let text = dict[key] ?? MESSAGES['zh-CN'][key] ?? key;
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export function formatRelativeTime(timestampMs, lang = 'zh-CN', nowMs = Date.now()) {
  const diffSec = Math.max(0, Math.floor((nowMs - Number(timestampMs || 0)) / 1000));
  if (diffSec < 60) return t(lang, 'timeNow');
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return t(lang, 'timeMin', { n: diffMin });
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return t(lang, 'timeHour', { n: diffHour });
  const diffDay = Math.floor(diffHour / 24);
  return t(lang, 'timeDay', { n: diffDay });
}

export function serializeI18nForClient() {
  return JSON.stringify(MESSAGES);
}
