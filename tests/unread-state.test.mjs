import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore, createUnreadEngine } from '../lib/store.mjs';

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

test('unread engine does not mark baseline idle conversations unread', () => {
  const dir = makeTempDir('asp-unread-');
  try {
    const store = createStore({
      configPath: path.join(dir, 'config.json'),
      unreadPath: path.join(dir, 'unread.json')
    });
    const engine = createUnreadEngine(store);

    const res = engine.processSnapshot(
      [
        { conversationId: 'c1', runState: 'idle' },
        { conversationId: 'c2', runState: 'idle' }
      ],
      { activeConversationId: 'c1', windowFocused: true, now: 1000 }
    );
    assert.deepEqual(res.newlyMarked, []);
    assert.equal(store.getUnreadCount(), 0);
  } finally {
    cleanup(dir);
  }
});

test('unread engine transitions mark bg/unfocused and skip active+focused', () => {
  const dir = makeTempDir('asp-unread-trans-');
  try {
    const store = createStore({
      configPath: path.join(dir, 'config.json'),
      unreadPath: path.join(dir, 'unread.json')
    });
    const engine = createUnreadEngine(store);

    // Baseline
    engine.processSnapshot(
      [
        { conversationId: 'c-bg', runState: 'running' },
        { conversationId: 'c-unfocused', runState: 'waiting' },
        { conversationId: 'c-active', runState: 'running' }
      ],
      { activeConversationId: 'c-active', windowFocused: true, now: 1000 }
    );
    assert.equal(store.getUnreadCount(), 0);

    // c-bg finishes while inactive -> 'bg'
    const r1 = engine.processSnapshot(
      [
        { conversationId: 'c-bg', runState: 'idle' },
        { conversationId: 'c-unfocused', runState: 'waiting' },
        { conversationId: 'c-active', runState: 'idle' }
      ],
      { activeConversationId: 'c-active', windowFocused: true, now: 2000 }
    );
    assert.deepEqual(r1.newlyMarked, ['c-bg']);
    assert.equal(store.getUnread().items['c-bg'].reason, 'bg');
    assert.equal(store.getUnread().items['c-active'], undefined);

    // c-unfocused finishes while active but window unfocused -> 'unfocused'
    const r2 = engine.processSnapshot(
      [
        { conversationId: 'c-bg', runState: 'idle' },
        { conversationId: 'c-unfocused', runState: 'idle' },
        { conversationId: 'c-active', runState: 'idle' }
      ],
      { activeConversationId: 'c-unfocused', windowFocused: false, now: 3000 }
    );
    assert.deepEqual(r2.newlyMarked, ['c-unfocused']);
    assert.equal(store.getUnread().items['c-unfocused'].reason, 'unfocused');
    assert.equal(store.getUnreadCount(), 2);

    // ackUnread & ackAllUnread
    assert.equal(store.ackUnread('c-bg'), true);
    assert.equal(store.ackUnread('c-bg'), false);
    assert.equal(store.getUnreadCount(), 1);

    assert.equal(store.ackAllUnread(), true);
    assert.equal(store.ackAllUnread(), false);
    assert.equal(store.getUnreadCount(), 0);
  } finally {
    cleanup(dir);
  }
});

test('pruneUnread preserves valid IDs and drops missing ones without wiping on partial snapshots', () => {
  const dir = makeTempDir('asp-unread-prune-');
  try {
    const store = createStore({
      configPath: path.join(dir, 'config.json'),
      unreadPath: path.join(dir, 'unread.json')
    });
    const engine = createUnreadEngine(store);

    store.markUnread('keep-1', 'bg', 1000);
    store.markUnread('drop-1', 'bg', 1001);
    assert.equal(store.getUnreadCount(), 2);

    // Baseline without pruneMissing must not touch unread
    engine.processSnapshot(
      [{ conversationId: 'keep-1', runState: 'idle' }],
      { pruneMissing: false }
    );
    assert.equal(store.getUnreadCount(), 2);

    // Subsequent snapshot without pruneMissing still keeps drop-1
    engine.processSnapshot(
      [{ conversationId: 'keep-1', runState: 'idle' }],
      { pruneMissing: false }
    );
    assert.equal(store.getUnreadCount(), 2);

    // With pruneMissing: true, drops missing IDs
    engine.processSnapshot(
      [{ conversationId: 'keep-1', runState: 'idle' }],
      { pruneMissing: true }
    );
    assert.equal(store.getUnreadCount(), 1);
    assert.ok(store.getUnread().items['keep-1']);
    assert.equal(store.getUnread().items['drop-1'], undefined);

    // Direct pruneUnread check
    assert.equal(store.pruneUnread(new Set(['keep-1'])), false);
    assert.equal(store.pruneUnread(new Set(['other'])), true);
    assert.equal(store.getUnreadCount(), 0);
  } finally {
    cleanup(dir);
  }
});
