/**
 * Reproducible zero-dependency release packager for agy-sidebar-plus.
 * Outputs dist/agy-sidebar-plus-v<version>.zip, .tar.gz, and SHA256SUMS.txt.
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildClientBundle } from '../client/build-bundle.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = dirname(SCRIPT_DIR);
const DIST_DIR = join(PLUGIN_ROOT, 'dist');
const STAGE_NAME = 'agy-sidebar-plus';
const STAGE_DIR = join(DIST_DIR, STAGE_NAME);

const TOP_FILES = ['plugin.json', 'package.json', 'LICENSE', 'README.md'];
const RUNTIME_DIRS = ['assets', 'lib', 'client', 'sidecars'];
const RELEASE_SCRIPTS = ['install.mjs', 'uninstall.mjs', 'smoke-cdp.mjs'];

function readJson(filePath, label) {
  if (!existsSync(filePath)) {
    throw new Error(`Missing required file: ${label} (${filePath})`);
  }
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function sha256Hex(filePath) {
  const hash = createHash('sha256');
  hash.update(readFileSync(filePath));
  return hash.digest('hex');
}

function copyIntoStage(relPath) {
  const src = join(PLUGIN_ROOT, relPath);
  const dest = join(STAGE_DIR, relPath);
  if (!existsSync(src)) {
    throw new Error(`Missing release entry: ${relPath}`);
  }
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest, { recursive: true, force: true });
}

function buildZipArchive(zipPath) {
  if (process.platform === 'win32') {
    try {
      execFileSync('tar', ['-a', '-cf', zipPath, '-C', DIST_DIR, STAGE_NAME], { stdio: 'inherit' });
      return;
    } catch {
      const escapedSrc = STAGE_DIR.replace(/'/g, "''");
      const escapedDest = zipPath.replace(/'/g, "''");
      execFileSync(
        'powershell.exe',
        ['-NoProfile', '-Command', `Compress-Archive -Path '${escapedSrc}' -DestinationPath '${escapedDest}' -Force`],
        { stdio: 'inherit' }
      );
      return;
    }
  }

  try {
    execFileSync('zip', ['-qr', zipPath, STAGE_NAME], { cwd: DIST_DIR, stdio: 'inherit' });
  } catch {
    execFileSync('tar', ['-a', '-cf', zipPath, '-C', DIST_DIR, STAGE_NAME], { stdio: 'inherit' });
  }
}

function main() {
  const pluginManifest = readJson(join(PLUGIN_ROOT, 'plugin.json'), 'plugin.json');
  const pkgManifest = readJson(join(PLUGIN_ROOT, 'package.json'), 'package.json');

  const pluginVer = String(pluginManifest.version || '').trim();
  const pkgVer = String(pkgManifest.version || '').trim();
  if (!pluginVer || !pkgVer) {
    throw new Error('Missing version in plugin.json or package.json');
  }
  if (pluginVer !== pkgVer) {
    throw new Error(`Version mismatch: plugin.json=${pluginVer} vs package.json=${pkgVer}`);
  }

  // Pre-pack safety & syntax gate
  const bundle = buildClientBundle();
  new vm.Script(bundle, { filename: 'bundle.js' });

  rmSync(DIST_DIR, { recursive: true, force: true });
  mkdirSync(STAGE_DIR, { recursive: true });

  for (const file of TOP_FILES) copyIntoStage(file);
  for (const dir of RUNTIME_DIRS) copyIntoStage(dir);
  for (const script of RELEASE_SCRIPTS) copyIntoStage(join('scripts', script));

  const baseName = `${STAGE_NAME}-v${pluginVer}`;
  const tarName = `${baseName}.tar.gz`;
  const zipName = `${baseName}.zip`;
  const tarPath = join(DIST_DIR, tarName);
  const zipPath = join(DIST_DIR, zipName);

  execFileSync('tar', ['-czf', tarPath, '-C', DIST_DIR, STAGE_NAME], { stdio: 'inherit' });
  buildZipArchive(zipPath);

  rmSync(STAGE_DIR, { recursive: true, force: true });

  const tarHash = sha256Hex(tarPath);
  const zipHash = sha256Hex(zipPath);
  const sumsContent = `${zipHash}  ${zipName}\n${tarHash}  ${tarName}\n`;
  const sumsPath = join(DIST_DIR, 'SHA256SUMS.txt');
  writeFileSync(sumsPath, sumsContent, 'utf8');

  const zipBytes = readFileSync(zipPath).length;
  const tarBytes = readFileSync(tarPath).length;

  process.stdout.write(`Packed ${baseName} (bundle ${Buffer.byteLength(bundle, 'utf8')} bytes)\n`);
  process.stdout.write(`  ${zipName} (${zipBytes} bytes) sha256=${zipHash}\n`);
  process.stdout.write(`  ${tarName} (${tarBytes} bytes) sha256=${tarHash}\n`);
  process.stdout.write(`  SHA256SUMS.txt -> ${sumsPath}\n`);
}

main();
