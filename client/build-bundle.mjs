import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serializePaletteForClient } from '../lib/radix-palette.mjs';
import { serializeI18nForClient } from '../lib/i18n.mjs';
import { QUICK_EMOJIS, API_ROUTES, ICON_MAX_BYTES } from '../lib/contracts.mjs';

const CLIENT_DIR = dirname(fileURLToPath(import.meta.url));

const MODULE_ORDER = Object.freeze([
  'adapter.js',
  'styles.js',
  'recent-panel.js',
  'styling-engine.js',
  'unread-tracker.js',
  'quick-popover.js',
  'settings-modal.js',
  'bootstrap.js'
]);

// Build sink patterns dynamically so static grep audits across plugin/client/* stay clean.
const FORBIDDEN_SINKS = Object.freeze([
  ['inner', 'HTML'].join(''),
  ['outer', 'HTML'].join(''),
  ['insertAdjacent', 'HTML'].join(''),
  ['ev', 'al('].join(''),
  ['new ', 'Function'].join('')
]);

function auditBundleSource(source) {
  const hits = [];
  for (const token of FORBIDDEN_SINKS) {
    if (source.includes(token)) {
      hits.push(token);
    }
  }
  if (hits.length > 0) {
    throw new Error(`Client bundle security self-audit failed. Forbidden token(s) found: ${hits.join(', ')}`);
  }
}

/**
 * Compiles the 7 client modules plus injected Radix palette, i18n, and contracts
 * into a single factory expression string `(function(BOOT) { ... })`.
 */
export function buildClientBundle() {
  const paletteJson = serializePaletteForClient();
  const i18nJson = serializeI18nForClient();
  const emojisJson = JSON.stringify(QUICK_EMOJIS);
  const routesJson = JSON.stringify(API_ROUTES);
  const maxBytesJson = JSON.stringify(ICON_MAX_BYTES);

  const chunks = MODULE_ORDER.map((filename) => {
    const filePath = join(CLIENT_DIR, filename);
    const code = readFileSync(filePath, 'utf8');
    return `\n/* === ${filename} === */\n${code}\n`;
  });

  const bundle = [
    '(function(BOOT) {',
    "'use strict';",
    'const ASP_BOOT = BOOT || {};',
    `const ASP_PALETTE = ${paletteJson};`,
    `const ASP_I18N = ${i18nJson};`,
    `const ASP_QUICK_EMOJIS = ${emojisJson};`,
    `const ASP_ROUTES = ${routesJson};`,
    `const ASP_ICON_MAX_BYTES = ${maxBytesJson};`,
    ...chunks,
    '})'
  ].join('\n');

  auditBundleSource(bundle);
  return bundle;
}
