import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeFileAtomic, writeJsonAtomic, readJsonSafe } from '../lib/atomic-fs.mjs';
import { createStore, sanitizeIcon, sanitizeStyleEntry } from '../lib/store.mjs';
import { getAutoProjectColor, resolveEffectiveProjectColor } from '../lib/radix-palette.mjs';
import { UNREAD_MAX_ITEMS } from '../lib/contracts.mjs';

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors on Windows
  }
}

test('writeFileAtomic writes cleanly and removes temp files', () => {
  const dir = makeTempDir('asp-atomic-');
  try {
    const file = path.join(dir, 'nested', 'data.txt');
    const res = writeFileAtomic(file, 'hello world');
    assert.equal(res.fallback, false);
    assert.equal(fs.readFileSync(file, 'utf8'), 'hello world');
    const files = fs.readdirSync(path.dirname(file));
    assert.deepEqual(files, ['data.txt']);
  } finally {
    cleanup(dir);
  }
});

test('writeFileAtomic retries transient Windows EPERM and falls back to direct write', () => {
  const dir = makeTempDir('asp-atomic-eperm-');
  try {
    const file = path.join(dir, 'config.json');
    let renameAttempts = 0;
    let fallbackCalled = 0;

    // Succeeds on 2nd retry
    const retryRes = writeFileAtomic(file, 'retry-ok', {
      maxRetries: 3,
      retryDelayMs: 1,
      renameFn(src, dst) {
        renameAttempts += 1;
        if (renameAttempts < 3) {
          const err = new Error('locked');
          err.code = 'EPERM';
          throw err;
        }
        fs.renameSync(src, dst);
      }
    });
    assert.equal(retryRes.fallback, false);
    assert.equal(renameAttempts, 3);
    assert.equal(fs.readFileSync(file, 'utf8'), 'retry-ok');

    // Always fails -> direct write fallback
    const fallbackRes = writeFileAtomic(file, 'fallback-ok', {
      maxRetries: 2,
      retryDelayMs: 1,
      renameFn() {
        const err = new Error('busy');
        err.code = 'EBUSY';
        throw err;
      },
      writeFileFn(dst, data) {
        fallbackCalled += 1;
        fs.writeFileSync(dst, data);
      }
    });
    assert.equal(fallbackRes.fallback, true);
    assert.equal(fallbackCalled, 1);
    assert.equal(fs.readFileSync(file, 'utf8'), 'fallback-ok');
    assert.deepEqual(fs.readdirSync(dir), ['config.json']);
  } finally {
    cleanup(dir);
  }
});

test('readJsonSafe handles missing and corrupt files', () => {
  const dir = makeTempDir('asp-readjson-');
  try {
    const missing = path.join(dir, 'missing.json');
    assert.deepEqual(readJsonSafe(missing, () => ({ ok: true })), { ok: true });

    const corrupt = path.join(dir, 'corrupt.json');
    fs.writeFileSync(corrupt, '{bad json', 'utf8');
    assert.deepEqual(readJsonSafe(corrupt, () => ({ recovered: true })), { recovered: true });

    const valid = path.join(dir, 'valid.json');
    writeJsonAtomic(valid, { a: 1 });
    assert.deepEqual(readJsonSafe(valid, () => ({})), { a: 1 });
  } finally {
    cleanup(dir);
  }
});

test('sanitizeIcon and sanitizeStyleEntry enforce strict rules', () => {
  assert.equal(sanitizeIcon(null), null);
  assert.equal(sanitizeIcon(undefined), null);
  assert.deepEqual(sanitizeIcon({ type: 'emoji', value: ' 🚀 ' }), { type: 'emoji', value: '🚀' });
  assert.equal(sanitizeIcon({ type: 'emoji', value: '<script>' }), null);
  assert.equal(sanitizeIcon({ type: 'emoji', value: 'a"b' }), null);
  assert.equal(sanitizeIcon({ type: 'emoji', value: 'a\u0007b' }), null);
  assert.equal(sanitizeIcon({ type: 'emoji', value: '12345678901234567' }), null);
  assert.deepEqual(
    sanitizeIcon({ type: 'asset', value: 'icons/0123456789abcdef.png' }),
    { type: 'asset', value: 'icons/0123456789abcdef.png' }
  );
  assert.equal(sanitizeIcon({ type: 'asset', value: '../evil.png' }), null);

  const noneEntry = sanitizeStyleEntry({ color: 'none', icon: null });
  assert.equal(noneEntry.color, 'none');
  assert.equal(noneEntry.icon, null);
  assert.equal(sanitizeStyleEntry({ color: null, icon: null }), null);
  assert.equal(sanitizeStyleEntry({ color: 'invalid', icon: null }), null);
  const entry = sanitizeStyleEntry({ color: 'teal', icon: { type: 'emoji', value: '🎯' }, updatedAt: 100 });
  assert.deepEqual(entry, { color: 'teal', icon: { type: 'emoji', value: '🎯' }, updatedAt: 100 });
});

test('createStore clamps config, bumps revision, persists styles, and notifies listeners', () => {
  const dir = makeTempDir('asp-store-');
  try {
    const configPath = path.join(dir, 'config.json');
    const unreadPath = path.join(dir, 'unread-state.json');
    const iconsDir = path.join(dir, 'icons');

    writeJsonAtomic(configPath, {
      enabled: false,
      language: 'invalid-lang',
      recentPanel: {
        collapsed: true,
        visibleRows: 99,
        maxItems: 1,
        pinActiveOnTop: false
      },
      projects: {
        'proj-1': { color: 'blue', icon: { type: 'emoji', value: '📁' }, updatedAt: 123 }
      }
    });

    const store = createStore({ configPath, unreadPath, iconsDir });
    const events = [];
    const unsubscribe = store.onChange((ev) => events.push(ev));

    assert.equal(store.getRevision(), 1);
    const initial = store.getConfig();
    assert.equal(initial.enabled, false);
    assert.equal(initial.language, 'auto');
    assert.equal(initial.recentPanel.collapsed, true);
    assert.equal(initial.recentPanel.visibleRows, 12);
    assert.equal(initial.recentPanel.maxItems, 5);
    assert.equal(initial.recentPanel.pinActiveOnTop, false);
    assert.equal(initial.projects['proj-1'].color, 'blue');

    store.updateConfig({
      enabled: true,
      language: 'en',
      recentPanel: { visibleRows: 2, maxItems: 100 }
    });
    assert.equal(store.getRevision(), 2);
    assert.equal(store.getConfig().recentPanel.visibleRows, 3);
    assert.equal(store.getConfig().recentPanel.maxItems, 40);
    assert.equal(store.getConfig().language, 'en');

    // Set, explicit opt-out ('none'), & reset (clear: true) project and conversation styles
    store.setProjectStyle('proj-2', { color: 'crimson', icon: { type: 'emoji', value: '🧪' } });
    assert.equal(store.getConfig().projects['proj-2'].color, 'crimson');
    store.setProjectStyle('proj-2', { color: 'none', icon: null });
    assert.equal(store.getConfig().projects['proj-2'].color, 'none');
    assert.equal(resolveEffectiveProjectColor('proj-2', store.getConfig()), '');
    store.setProjectStyle('proj-2', { color: null, icon: null, clear: true });
    assert.equal(store.getConfig().projects['proj-2'], undefined);
    assert.ok(getAutoProjectColor('proj-2'));
    assert.equal(getAutoProjectColor('outside-of-project'), '');
    assert.equal(getAutoProjectColor('proj-2'), getAutoProjectColor('proj-2'));
    assert.equal(resolveEffectiveProjectColor('proj-2', store.getConfig()), getAutoProjectColor('proj-2'));

    store.setConversationStyle('conv-1', { color: 'amber', icon: null });
    assert.equal(store.getConfig().conversations['conv-1'].color, 'amber');
    store.setConversationStyle('conv-1', { color: null, icon: null, clear: true });
    assert.equal(store.getConfig().conversations['conv-1'], undefined);

    assert.equal(events.length, 6);
    assert.equal(events[0].kind, 'config');
    assert.equal(events[1].kind, 'projectStyle');
    assert.equal(events[4].kind, 'conversationStyle');

    unsubscribe();
    store.updateConfig({ enabled: false });
    assert.equal(events.length, 6);

    // Reload from disk confirms persistence
    const reloaded = createStore({ configPath, unreadPath, iconsDir });
    assert.equal(reloaded.getConfig().enabled, false);
    assert.equal(reloaded.getConfig().language, 'en');
    assert.equal(reloaded.getConfig().projects['proj-1'].color, 'blue');
  } finally {
    cleanup(dir);
  }
});

test('createStore persists unread entries and caps at UNREAD_MAX_ITEMS', () => {
  const dir = makeTempDir('asp-store-unread-');
  try {
    const configPath = path.join(dir, 'config.json');
    const unreadPath = path.join(dir, 'unread-state.json');
    const store = createStore({ configPath, unreadPath });

    for (let i = 1; i <= UNREAD_MAX_ITEMS + 15; i += 1) {
      assert.equal(store.markUnread(`conv-${i}`, i % 2 === 0 ? 'unfocused' : 'bg', 1000 + i), true);
    }

    assert.equal(store.getUnreadCount(), UNREAD_MAX_ITEMS);
    const items = store.getUnread().items;
    assert.equal(items['conv-1'], undefined);
    assert.equal(items['conv-15'], undefined);
    assert.ok(items['conv-16']);
    assert.ok(items[`conv-${UNREAD_MAX_ITEMS + 15}`]);

    const reloaded = createStore({ configPath, unreadPath });
    assert.equal(reloaded.getUnreadCount(), UNREAD_MAX_ITEMS);
  } finally {
    cleanup(dir);
  }
});
