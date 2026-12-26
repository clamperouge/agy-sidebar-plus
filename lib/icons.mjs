/**
 * Safe local icon validation, content-addressed storage, reading, and GC.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ICON_ASSET_REGEX, ICON_MAX_BYTES } from './contracts.mjs';
import { writeFileAtomic } from './atomic-fs.mjs';

const ASSET_FILENAME_REGEX = /^[a-f0-9]{16,64}\.(png|webp|svg)$/;
const DATA_URL_REGEX = /^data:([^;,]+);base64,/i;
const ALLOWED_DATA_MIMES = new Set(['image/png', 'image/webp', 'image/svg+xml']);
const BASE64_REGEX = /^[A-Za-z0-9+/]*={0,2}$/;

const MIME_BY_EXT = Object.freeze({
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml'
});

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function makeIconError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function isValidAssetPath(assetPath) {
  return typeof assetPath === 'string' && ICON_ASSET_REGEX.test(assetPath);
}

export function detectImageFormat(buf) {
  if (!buf || typeof buf.length !== 'number' || buf.length === 0) {
    return null;
  }
  const buffer = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);

  // PNG magic: 89 50 4E 47 0D 0A 1A 0A
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_MAGIC)) {
    return 'png';
  }

  // WebP magic: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }

  // Reject binary data containing NUL bytes before attempting UTF-8 SVG detection
  if (buffer.includes(0x00)) {
    return null;
  }

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return null;
  }

  // Strip optional BOM, whitespace, XML prolog, comments
  let cleaned = text.replace(/^\uFEFF/, '');
  while (true) {
    const prev = cleaned;
    cleaned = cleaned.trimStart();
    if (cleaned.startsWith('<?xml')) {
      const end = cleaned.indexOf('?>');
      if (end === -1) return null;
      cleaned = cleaned.slice(end + 2);
      continue;
    }
    if (cleaned.startsWith('<!--')) {
      const end = cleaned.indexOf('-->');
      if (end === -1) return null;
      cleaned = cleaned.slice(end + 3);
      continue;
    }
    if (cleaned === prev) break;
  }

  // Direct <svg root tag
  if (/^<svg(?=[\s/>])/i.test(cleaned)) {
    return 'svg';
  }

  // Allow <!DOCTYPE svg ...><svg ...> to be classified as 'svg' so validateSvgSafe
  // rejects it explicitly with UNSAFE_SVG (while rejecting <!DOCTYPE html>).
  if (/^<!doctype\s+svg\b/i.test(cleaned) && /<svg(?=[\s/>])/i.test(cleaned)) {
    return 'svg';
  }

  return null;
}

function decodeNumericXmlEntities(str) {
  return String(str || '')
    .replace(/&#x([0-9a-fA-F]+);?/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#([0-9]+);?/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function scanSvgTagsAndAttrs(svgText) {
  const forbiddenTags = new Set([
    'script', 'foreignobject', 'iframe', 'object', 'embed',
    'use', 'animate', 'animatetransform', 'animatemotion', 'set',
    'meta', 'link', 'style', 'image', 'a'
  ]);
  const len = svgText.length;
  let i = 0;
  let hasOpenSvg = false;
  let hasCloseSvg = false;
  let hasSelfClosingSvg = false;

  while (i < len) {
    const lt = svgText.indexOf('<', i);
    if (lt === -1) break;
    i = lt + 1;
    if (i >= len) break;

    if (svgText.startsWith('!--', i)) {
      const endComment = svgText.indexOf('-->', i + 3);
      i = endComment === -1 ? len : endComment + 3;
      continue;
    }

    const firstCh = svgText[i];
    if (firstCh === '!' || firstCh === '?') {
      if (firstCh === '!') {
        const decl = svgText.slice(i, i + 10).toLowerCase();
        if (decl.startsWith('!entity')) return { ok: false, reason: 'Forbidden <!ENTITY declaration' };
        if (decl.startsWith('!doctype')) return { ok: false, reason: 'Forbidden <!DOCTYPE declaration' };
      }
      const gt = svgText.indexOf('>', i);
      i = gt === -1 ? len : gt + 1;
      continue;
    }

    const isClose = firstCh === '/';
    if (isClose) i += 1;
    while (i < len && /\s/.test(svgText[i])) i += 1;
    const nameStart = i;
    while (i < len && /[a-zA-Z0-9_.:-]/.test(svgText[i])) i += 1;
    const rawName = svgText.slice(nameStart, i).toLowerCase();
    const localName = rawName.includes(':') ? rawName.split(':').pop() : rawName;
    if (!localName) continue;

    if (forbiddenTags.has(localName)) {
      return { ok: false, reason: `Forbidden SVG tag: <${localName}>` };
    }
    if (isClose && localName === 'svg') {
      hasCloseSvg = true;
    }

    // Quote-aware single-pass attribute scan (O(n), immune to ReDoS and '>' inside quotes)
    let selfClosing = false;
    while (i < len) {
      while (i < len && /\s/.test(svgText[i])) i += 1;
      if (i >= len) break;
      const ch = svgText[i];
      if (ch === '>') {
        i += 1;
        break;
      }
      if (ch === '/' && svgText[i + 1] === '>') {
        selfClosing = true;
        i += 2;
        break;
      }
      if (ch === '/' || ch === '"' || ch === "'") {
        i += 1;
        continue;
      }
      const attrStart = i;
      while (i < len && !/[\s=/>"'`]/.test(svgText[i])) i += 1;
      const rawAttr = svgText.slice(attrStart, i).toLowerCase();
      const attrLocal = rawAttr.includes(':') ? rawAttr.split(':').pop() : rawAttr;
      while (i < len && /\s/.test(svgText[i])) i += 1;
      let attrVal = '';
      if (svgText[i] === '=') {
        i += 1;
        while (i < len && /\s/.test(svgText[i])) i += 1;
        const quote = svgText[i];
        if (quote === '"' || quote === "'") {
          i += 1;
          const valStart = i;
          while (i < len && svgText[i] !== quote) i += 1;
          attrVal = svgText.slice(valStart, i);
          if (i < len) i += 1;
        } else {
          const valStart = i;
          while (i < len && !/[\s>]/.test(svgText[i])) i += 1;
          attrVal = svgText.slice(valStart, i);
        }
      }
      if (/^on[a-z]+$/.test(attrLocal)) {
        return { ok: false, reason: 'Forbidden inline event handler attribute' };
      }
      const decodedVal = decodeNumericXmlEntities(attrVal);
      if (/javascript\s*:|vbscript\s*:|data\s*:\s*(?:text\/html|application\/|image\/svg)/i.test(decodedVal)) {
        return { ok: false, reason: 'Forbidden URI scheme in SVG attribute' };
      }
      if ((attrLocal === 'href' || attrLocal === 'src') && /^\s*(?:https?:|\/\/|file:)/i.test(decodedVal)) {
        return { ok: false, reason: 'Forbidden external href reference' };
      }
      if (/url\(\s*["']?\s*(?:https?:|\/\/|file:)/i.test(decodedVal)) {
        return { ok: false, reason: 'Forbidden external url() reference' };
      }
      if (/@import\b/i.test(decodedVal)) {
        return { ok: false, reason: 'Forbidden @import rule' };
      }
    }

    if (!isClose && localName === 'svg') {
      hasOpenSvg = true;
      if (selfClosing) hasSelfClosingSvg = true;
    }
  }

  if (!hasOpenSvg || (!hasCloseSvg && !hasSelfClosingSvg)) {
    return { ok: false, reason: 'SVG root tag is missing or unclosed' };
  }
  return { ok: true };
}

export function validateSvgSafe(svgText) {
  if (typeof svgText !== 'string' || !svgText.trim()) {
    return { ok: false, reason: 'Empty SVG' };
  }
  if (svgText.includes('\0')) {
    return { ok: false, reason: 'SVG contains NUL byte' };
  }
  const normalizedCheck = decodeNumericXmlEntities(svgText);
  if (/javascript\s*:|vbscript\s*:|data\s*:\s*(?:text\/html|application\/|image\/svg)|@import\b/i.test(normalizedCheck)) {
    return { ok: false, reason: 'Forbidden URI or import in SVG' };
  }
  return scanSvgTagsAndAttrs(svgText);
}

export function saveIcon({ iconsDir, base64, filename = '' } = {}) {
  if (!iconsDir || typeof iconsDir !== 'string') {
    throw makeIconError('INVALID_FORMAT', 'Missing iconsDir');
  }
  if (typeof base64 !== 'string') {
    throw makeIconError('EMPTY', 'Icon data is empty');
  }

  let payload = base64.trim();
  if (!payload) {
    throw makeIconError('EMPTY', 'Icon data is empty');
  }

  if (payload.toLowerCase().startsWith('data:')) {
    const match = payload.match(DATA_URL_REGEX);
    if (!match) {
      throw makeIconError('INVALID_FORMAT', 'Invalid data URL prefix');
    }
    const mime = match[1].toLowerCase();
    if (!ALLOWED_DATA_MIMES.has(mime)) {
      throw makeIconError('INVALID_FORMAT', `Unsupported data URL mime type: ${mime}`);
    }
    payload = payload.slice(match[0].length);
  }

  payload = payload.replace(/\s+/g, '');
  if (!payload) {
    throw makeIconError('EMPTY', 'Icon data is empty');
  }

  // Guard against oversized payloads before decoding
  if (payload.length > Math.ceil((ICON_MAX_BYTES * 4) / 3) + 16) {
    throw makeIconError('TOO_LARGE', `Icon exceeds ${ICON_MAX_BYTES} bytes limit`);
  }

  if (!BASE64_REGEX.test(payload) || payload.length % 4 !== 0) {
    throw makeIconError('INVALID_FORMAT', 'Invalid base64 encoding');
  }

  const buf = Buffer.from(payload, 'base64');
  if (buf.length === 0) {
    throw makeIconError('EMPTY', 'Decoded icon is empty');
  }
  if (buf.length > ICON_MAX_BYTES) {
    throw makeIconError('TOO_LARGE', `Icon exceeds ${ICON_MAX_BYTES} bytes limit`);
  }

  const ext = detectImageFormat(buf);
  if (!ext) {
    const label = filename ? ` (${filename})` : '';
    throw makeIconError('INVALID_FORMAT', `Unsupported or invalid image format${label}`);
  }

  if (ext === 'svg') {
    const svgCheck = validateSvgSafe(buf.toString('utf8'));
    if (!svgCheck.ok) {
      throw makeIconError('UNSAFE_SVG', svgCheck.reason);
    }
  }

  const hash = createHash('sha256').update(buf).digest('hex').slice(0, 16);
  const assetName = `${hash}.${ext}`;
  const assetPath = `icons/${assetName}`;
  const fullPath = path.join(iconsDir, assetName);

  writeFileAtomic(fullPath, buf);

  return {
    ok: true,
    icon: { type: 'asset', value: assetPath },
    bytes: buf.length,
    mimeType: MIME_BY_EXT[ext]
  };
}

export function readIcon({ iconsDir, assetPath } = {}) {
  if (!iconsDir || !isValidAssetPath(assetPath)) {
    return null;
  }

  const filename = path.posix.basename(assetPath);
  if (!ASSET_FILENAME_REGEX.test(filename)) {
    return null;
  }

  const resolvedDir = path.resolve(iconsDir);
  const fullPath = path.resolve(resolvedDir, filename);
  if (path.dirname(fullPath) !== resolvedDir) {
    return null;
  }

  if (!fs.existsSync(fullPath)) {
    return null;
  }

  const ext = path.extname(filename).slice(1).toLowerCase();
  const mimeType = MIME_BY_EXT[ext];
  if (!mimeType) {
    return null;
  }

  const buffer = fs.readFileSync(fullPath);
  return { buffer, mimeType, ext };
}

function collectReferencedIconNames(config) {
  const referenced = new Set();
  if (!config || typeof config !== 'object') {
    return referenced;
  }

  for (const bucket of [config.projects, config.conversations]) {
    if (!bucket || typeof bucket !== 'object') continue;
    for (const entry of Object.values(bucket)) {
      if (
        entry &&
        entry.icon &&
        entry.icon.type === 'asset' &&
        isValidAssetPath(entry.icon.value)
      ) {
        referenced.add(path.posix.basename(entry.icon.value));
      }
    }
  }

  return referenced;
}

export function gcUnusedIcons({ iconsDir, config } = {}) {
  const deleted = [];
  if (!iconsDir || !fs.existsSync(iconsDir)) {
    return { deleted };
  }

  const referenced = collectReferencedIconNames(config);
  const resolvedDir = path.resolve(iconsDir);
  const entries = fs.readdirSync(resolvedDir, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const name = entry.name;
    if (!ASSET_FILENAME_REGEX.test(name)) continue;
    if (referenced.has(name)) continue;

    const fullPath = path.join(resolvedDir, name);
    try {
      fs.unlinkSync(fullPath);
      deleted.push(name);
    } catch {
      // Ignore individual unlink errors
    }
  }

  return { deleted };
}
