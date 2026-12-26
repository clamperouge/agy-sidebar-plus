import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isValidAssetPath,
  detectImageFormat,
  validateSvgSafe,
  saveIcon,
  readIcon,
  gcUnusedIcons
} from '../lib/icons.mjs';
import { ICON_MAX_BYTES } from '../lib/contracts.mjs';

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors
  }
}

// Minimal valid 1x1 PNG buffer
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82
]);

// Minimal WebP RIFF header
const VALID_WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x10, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
  Buffer.alloc(8, 0)
]);

const HARMLESS_SVG =
  '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
  '<rect x="2" y="2" width="20" height="20" rx="4" fill="#0090ff"/>' +
  '<path d="M7 12h10" stroke="#ffffff" stroke-width="2"/>' +
  '</svg>';

test('detectImageFormat accepts PNG/WebP/SVG and rejects fake/other formats', () => {
  assert.equal(detectImageFormat(VALID_PNG), 'png');
  assert.equal(detectImageFormat(VALID_WEBP), 'webp');
  assert.equal(detectImageFormat(Buffer.from(HARMLESS_SVG, 'utf8')), 'svg');
  assert.equal(detectImageFormat(Buffer.from('<?xml version="1.0"?>\n' + HARMLESS_SVG, 'utf8')), 'svg');

  // JPEG magic rejected
  assert.equal(detectImageFormat(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])), null);
  // GIF magic rejected
  assert.equal(detectImageFormat(Buffer.from('GIF89a......')), null);
  // HTML rejected
  assert.equal(detectImageFormat(Buffer.from('<!DOCTYPE html><html><body>hi</body></html>')), null);
  // Executable rejected
  assert.equal(detectImageFormat(Buffer.from('MZ\x90\x00\x03\x00\x00\x00')), null);
});

test('validateSvgSafe accepts harmless SVG and blocks XSS/XXE/external vectors', () => {
  assert.deepEqual(validateSvgSafe(HARMLESS_SVG), { ok: true });
  assert.deepEqual(
    validateSvgSafe('<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="16" height="16"/>'),
    { ok: true }
  );

  const maliciousVectors = [
    '<svg><script>alert(1)</script></svg>',
    '<svg><foreignObject><div>hi</div></foreignObject></svg>',
    '<svg onload="alert(1)"></svg>',
    '<svg/onload=alert(1)></svg>',
    '<svg><rect onclick="alert(1)"/></svg>',
    '<svg><a href="javascript:alert(1)"></a></svg>',
    '<svg><image href="https://evil.com/a.png"/></svg>',
    '<svg><image xlink:href="https://evil.com/a.png"/></svg>',
    '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg>&xxe;</svg>',
    '<svg><image href="data:text/html,<script>alert(1)</script>"/></svg>',
    '<svg><use href="#other"/></svg>',
    '<svg><iframe src="https://evil.com"></iframe></svg>',
    '<svg><animate attributeName="x" from="0" to="10"/></svg>',
    '<svg><animateTransform attributeName="transform"/></svg>',
    '<svg><set attributeName="x" to="10"/></svg>',
    '<svg><style>@import url("https://evil.com/a.css");</style></svg>',
    '<svg title=">" onload="alert(1)"></svg>',
    '<svg><svg:script>alert(1)</svg:script></svg>',
    '<svg><image href="&#104;ttps://evil.example/x.png"/></svg>',
    '<svg><a href="&#106;avascript:alert(1)"><text>x</text></a></svg>'
  ];

  for (const vec of maliciousVectors) {
    const res = validateSvgSafe(vec);
    assert.equal(res.ok, false, `Expected vector to be rejected: ${vec}`);
    assert.ok(res.reason);
  }

  // Linear-time guard against ReDoS malformed '<' runs
  const t0 = Date.now();
  const nasty = '<svg>' + '<'.repeat(40000) + 'a</svg>';
  validateSvgSafe(nasty);
  assert.ok(Date.now() - t0 < 250, 'SVG validator must stay linear-time on malformed < input');
});

test('saveIcon validates size, fake extensions, data URL prefixes, and stores content-addressed assets', () => {
  const dir = makeTempDir('asp-icons-');
  try {
    // Valid PNG with data URL prefix
    const savedPng = saveIcon({
      iconsDir: dir,
      base64: `data:image/png;base64,${VALID_PNG.toString('base64')}`,
      filename: 'test.png'
    });
    assert.equal(savedPng.ok, true);
    assert.equal(savedPng.mimeType, 'image/png');
    assert.equal(isValidAssetPath(savedPng.icon.value), true);

    const readPng = readIcon({ iconsDir: dir, assetPath: savedPng.icon.value });
    assert.ok(readPng);
    assert.equal(readPng.mimeType, 'image/png');
    assert.equal(readPng.buffer.equals(VALID_PNG), true);

    // Valid SVG
    const savedSvg = saveIcon({
      iconsDir: dir,
      base64: Buffer.from(HARMLESS_SVG, 'utf8').toString('base64'),
      filename: 'icon.svg'
    });
    assert.equal(savedSvg.ok, true);
    assert.equal(savedSvg.mimeType, 'image/svg+xml');

    // Fake PNG extension holding HTML
    assert.throws(
      () => saveIcon({
        iconsDir: dir,
        base64: Buffer.from('<html>not a png</html>').toString('base64'),
        filename: 'fake.png'
      }),
      (err) => err.code === 'INVALID_FORMAT'
    );

    // Disallowed data URL prefix
    assert.throws(
      () => saveIcon({
        iconsDir: dir,
        base64: `data:text/html;base64,${Buffer.from('<svg></svg>').toString('base64')}`
      }),
      (err) => err.code === 'INVALID_FORMAT'
    );

    // Unsafe SVG throws UNSAFE_SVG
    assert.throws(
      () => saveIcon({
        iconsDir: dir,
        base64: Buffer.from('<svg><script>alert(1)</script></svg>').toString('base64')
      }),
      (err) => err.code === 'UNSAFE_SVG'
    );

    // > 512 KB rejected
    const oversized = Buffer.concat([PNG_HEADER_COPY(), Buffer.alloc(ICON_MAX_BYTES)]);
    assert.throws(
      () => saveIcon({ iconsDir: dir, base64: oversized.toString('base64') }),
      (err) => err.code === 'TOO_LARGE'
    );

    // Path traversal rejected
    assert.equal(readIcon({ iconsDir: dir, assetPath: 'icons/../../package.json' }), null);
    assert.equal(readIcon({ iconsDir: dir, assetPath: '../0123456789abcdef.png' }), null);
    assert.equal(isValidAssetPath('icons/../../evil.svg'), false);
  } finally {
    cleanup(dir);
  }
});

function PNG_HEADER_COPY() {
  return Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
}

test('gcUnusedIcons removes only unreferenced asset files', () => {
  const dir = makeTempDir('asp-icons-gc-');
  try {
    const savedA = saveIcon({ iconsDir: dir, base64: VALID_PNG.toString('base64') });
    const savedB = saveIcon({ iconsDir: dir, base64: VALID_WEBP.toString('base64') });
    const savedC = saveIcon({
      iconsDir: dir,
      base64: Buffer.from(HARMLESS_SVG, 'utf8').toString('base64')
    });

    const keepA = path.posix.basename(savedA.icon.value);
    const keepB = path.posix.basename(savedB.icon.value);
    const dropC = path.posix.basename(savedC.icon.value);

    // Unrelated file should never be touched by GC
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'keep me', 'utf8');

    const gc = gcUnusedIcons({
      iconsDir: dir,
      config: {
        projects: { p1: { color: 'blue', icon: savedA.icon } },
        conversations: { c1: { color: null, icon: savedB.icon } }
      }
    });

    assert.deepEqual(gc.deleted, [dropC]);
    assert.equal(fs.existsSync(path.join(dir, keepA)), true);
    assert.equal(fs.existsSync(path.join(dir, keepB)), true);
    assert.equal(fs.existsSync(path.join(dir, dropC)), false);
    assert.equal(fs.existsSync(path.join(dir, 'notes.txt')), true);
  } finally {
    cleanup(dir);
  }
});
