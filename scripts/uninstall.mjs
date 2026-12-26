/**
 * Uninstalls agy-sidebar-plus from ~/.gemini/config/plugins/agy-sidebar-plus.
 * Preserves plugin_data/agy-sidebar-plus unless --purge is passed.
 */

import { existsSync, rmSync } from 'node:fs';
import { getPaths } from '../lib/paths.mjs';

function main() {
  const purge = process.argv.includes('--purge');
  const paths = getPaths();

  if (existsSync(paths.installDir)) {
    rmSync(paths.installDir, { recursive: true, force: true });
    process.stdout.write(`Removed plugin directory: ${paths.installDir}\n`);
  } else {
    process.stdout.write(`Plugin directory not found: ${paths.installDir}\n`);
  }

  if (purge) {
    if (existsSync(paths.dataDir)) {
      rmSync(paths.dataDir, { recursive: true, force: true });
      process.stdout.write(`Purged plugin data directory: ${paths.dataDir}\n`);
    } else {
      process.stdout.write(`Plugin data directory not found: ${paths.dataDir}\n`);
    }
  } else {
    process.stdout.write(`Preserved plugin data directory: ${paths.dataDir}\n`);
  }
}

main();
