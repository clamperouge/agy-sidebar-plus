/**
 * Installs runtime files of agy-sidebar-plus into ~/.gemini/config/plugins/agy-sidebar-plus.
 * Never touches plugin_data/, config.json, app.asar, or Windows shortcuts.
 */

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { getPaths } from '../lib/paths.mjs';

const RUNTIME_ENTRIES = [
  'plugin.json',
  'package.json',
  'assets',
  'lib',
  'client',
  'sidecars'
];

function validateJsonFile(filePath, label) {
  if (!existsSync(filePath)) {
    throw new Error(`Missing required manifest: ${label} (${filePath})`);
  }
  const raw = readFileSync(filePath, 'utf8');
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON in ${label}: ${err.message}`);
  }
}

function copyEntryClean(src, dest) {
  const st = statSync(src);
  if (st.isDirectory()) {
    mkdirSync(dest, { recursive: true });
    let count = 0;
    for (const name of readdirSync(src)) {
      count += copyEntryClean(join(src, name), join(dest, name));
    }
    return count;
  }
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest, { force: true });
  return 1;
}

function main() {
  const paths = getPaths();
  const srcRoot = paths.pluginRoot;
  const installDir = paths.installDir;

  validateJsonFile(join(srcRoot, 'plugin.json'), 'plugin.json');
  validateJsonFile(join(srcRoot, 'sidecars', 'sidebar', 'sidecar.json'), 'sidecars/sidebar/sidecar.json');

  try {
    mkdirSync(installDir, { recursive: true });
    let fileCount = 0;

    for (const entry of RUNTIME_ENTRIES) {
      const src = join(srcRoot, entry);
      if (!existsSync(src)) {
        throw new Error(`Missing runtime entry: ${src}`);
      }
      fileCount += copyEntryClean(src, join(installDir, entry));
    }

    process.stdout.write(`Installed agy-sidebar-plus (${fileCount} files)\n`);
    process.stdout.write(`Target: ${installDir}\n`);
    process.stdout.write(`Data preserved: ${paths.dataDir}\n`);
  } catch (err) {
    process.stderr.write(`Install failed: ${err.message}\n`);
    process.exit(1);
  }
}

main();
