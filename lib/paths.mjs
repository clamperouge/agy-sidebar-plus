import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_ID = 'agy-sidebar-plus';
export const PLUGIN_VERSION = '0.1.0';

const DEFAULT_PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function getPaths({
  home = homedir(),
  appData = process.env.APPDATA || join(home, 'AppData', 'Roaming'),
  pluginRoot = DEFAULT_PLUGIN_ROOT,
  env = process.env
} = {}) {
  const antigravityDir = env.ANTIGRAVITY_APP_DATA_DIR || join(home, '.gemini', 'antigravity');
  const installDir = join(home, '.gemini', 'config', 'plugins', PLUGIN_ID);
  const dataDir = join(antigravityDir, 'plugin_data', PLUGIN_ID);
  const devToolsPortPath = process.platform === 'win32'
    ? join(appData, 'Antigravity', 'DevToolsActivePort')
    : process.platform === 'darwin'
      ? join(home, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort')
      : join(env.XDG_CONFIG_HOME || join(home, '.config'), 'Antigravity', 'DevToolsActivePort');

  return {
    pluginId: PLUGIN_ID,
    home,
    pluginRoot,
    installDir,
    antigravityDir,
    dataDir,
    configPath: join(dataDir, 'config.json'),
    unreadPath: join(dataDir, 'unread-state.json'),
    iconsDir: join(dataDir, 'icons'),
    devToolsPortPath,
    summariesDbPath: join(antigravityDir, 'conversation_summaries.db'),
    sidecarPreloadPath: join(antigravityDir, 'lib', 'node_modules', 'sidecar_sdk', 'preload.js')
  };
}
