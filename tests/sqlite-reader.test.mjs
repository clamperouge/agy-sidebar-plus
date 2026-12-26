import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  deriveRunState,
  parseSqliteTimeMs,
  sortConversations,
  createSqliteReader
} from '../lib/sqlite-reader.mjs';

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

function createFixtureDb(dbPath, { withFts = true } = {}) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE conversation_summaries (
      conversation_id TEXT PRIMARY KEY,
      title TEXT,
      preview TEXT,
      project_id TEXT,
      parent_conversation_id TEXT,
      nesting_depth INTEGER,
      killed INTEGER,
      status TEXT,
      not_fully_idle INTEGER,
      last_modified_time TEXT
    );
  `);

  if (withFts) {
    db.exec(`
      CREATE TABLE conversations_fts (
        conversation_id TEXT,
        project TEXT,
        archived INTEGER
      );
    `);
  }

  const insertSummary = db.prepare(`
    INSERT INTO conversation_summaries (
      conversation_id, title, preview, project_id, parent_conversation_id,
      nesting_depth, killed, status, not_fully_idle, last_modified_time
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Should be KEPT
  insertSummary.run(
    'c-idle-new', 'Idle New', 'latest idle', 'proj-a', '', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 17:45:00.1234567+00:00'
  );
  insertSummary.run(
    'c-running', 'Running Task', 'working', 'proj-a', '', 0, 0,
    'CASCADE_RUN_STATUS_RUNNING', 0, '2026-12-26 17:30:00.0000000+00:00'
  );
  insertSummary.run(
    'c-waiting-1', 'Waiting Explicit', 'needs input', 'outside-of-project', '', 0, 0,
    'CASCADE_RUN_STATUS_WAITING_FOR_USER', 0, '2026-12-26 17:10:00.0000000+00:00'
  );
  insertSummary.run(
    'c-waiting-2', '', 'preview only waiting', 'proj-b', '', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 1, '2026-12-26 17:20:00.0000000+00:00'
  );

  // Should be FILTERED OUT
  insertSummary.run(
    'c-cli', 'CLI', 'skip', 'default-cli-project', '', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00'
  );
  insertSummary.run(
    'c-sub-parent', 'Subagent parent', 'skip', 'proj-a', 'c-running', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00'
  );
  insertSummary.run(
    'c-sub-depth', 'Subagent depth', 'skip', 'proj-a', '', 1, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00'
  );
  insertSummary.run(
    'c-killed', 'Killed', 'skip', 'proj-a', '', 0, 1,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00'
  );
  insertSummary.run(
    'c-empty', '', '', 'proj-a', '', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00'
  );
  insertSummary.run(
    'c-archived', 'Archived', 'skip', 'proj-a', '', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00'
  );

  if (withFts) {
    const insertFts = db.prepare(
      'INSERT INTO conversations_fts (conversation_id, project, archived) VALUES (?, ?, ?)'
    );
    insertFts.run('c-idle-new', 'Project A', 0);
    insertFts.run('c-running', 'Project A', 0);
    insertFts.run('c-archived', 'Project A', 1);
  }

  db.close();
}

test('deriveRunState maps statuses accurately', () => {
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_WAITING_FOR_USER', 0), 'waiting');
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_IDLE', 1), 'waiting');
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_RUNNING', 0), 'running');
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_IDLE', 0), 'idle');
  assert.equal(deriveRunState('UNKNOWN', 0), 'idle');
});

test('parseSqliteTimeMs parses Go/SQLite nanosecond timestamps cleanly', () => {
  const ms = parseSqliteTimeMs('2026-12-26 17:41:06.8673459+00:00');
  assert.equal(ms, Date.parse('2026-12-26T17:41:06.867+00:00'));
  assert.equal(parseSqliteTimeMs(1700000000000), 1700000000000);
  assert.equal(parseSqliteTimeMs('1700000000123'), 1700000000123);
  assert.equal(parseSqliteTimeMs(''), 0);
  assert.equal(parseSqliteTimeMs('not-a-time'), 0);
});

test('createSqliteReader filters unwanted rows, keeps outside-of-project, and sorts by pinActiveOnTop', () => {
  const dir = makeTempDir('asp-sqlite-');
  try {
    const dbPath = path.join(dir, 'index.db');
    createFixtureDb(dbPath, { withFts: true });

    const reader = createSqliteReader({ dbPath });
    try {
      const pinned = reader.read({ pinActiveOnTop: true });
      assert.equal(pinned.ok, true);
      assert.equal(pinned.stale, false);
      assert.deepEqual(
        pinned.items.map((x) => x.conversationId),
        ['c-waiting-2', 'c-waiting-1', 'c-running', 'c-idle-new']
      );
      assert.equal(pinned.items[0].runState, 'waiting');
      assert.equal(pinned.items[1].projectId, 'outside-of-project');
      assert.equal(pinned.items[3].project, 'Project A');

      const unpinned = reader.read({ pinActiveOnTop: false });
      assert.deepEqual(
        unpinned.items.map((x) => x.conversationId),
        ['c-idle-new', 'c-running', 'c-waiting-2', 'c-waiting-1']
      );

      const reSorted = sortConversations(pinned.items, { pinActiveOnTop: false });
      assert.deepEqual(
        reSorted.map((x) => x.conversationId),
        ['c-idle-new', 'c-running', 'c-waiting-2', 'c-waiting-1']
      );
    } finally {
      reader.close();
    }
  } finally {
    cleanup(dir);
  }
});

test('createSqliteReader falls back when conversations_fts is missing and handles missing DB gracefully', () => {
  const dir = makeTempDir('asp-sqlite-fallback-');
  try {
    const missingReader = createSqliteReader({ dbPath: path.join(dir, 'nope.db') });
    assert.deepEqual(missingReader.read(), { ok: false, items: [], error: 'missing' });

    const dbPath = path.join(dir, 'nofts.db');
    createFixtureDb(dbPath, { withFts: false });
    const reader = createSqliteReader({ dbPath });
    try {
      const res = reader.read({ pinActiveOnTop: true });
      assert.equal(res.ok, true);
      // Without conversations_fts, c-archived is not excluded by FTS
      const ids = res.items.map((x) => x.conversationId);
      assert.ok(ids.includes('c-idle-new'));
      assert.ok(ids.includes('c-waiting-1'));
      assert.ok(!ids.includes('c-cli'));
      assert.ok(!ids.includes('c-killed'));
      assert.ok(!ids.includes('c-sub-depth'));
      assert.ok(!ids.includes('c-sub-parent'));
      assert.ok(!ids.includes('c-empty'));
    } finally {
      reader.close();
    }
  } finally {
    cleanup(dir);
  }
});
