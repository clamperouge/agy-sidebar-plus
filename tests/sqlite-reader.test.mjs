import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  deriveRunState,
  parseRawSummaryFlags,
  parseSqliteTimeMs,
  sortConversations,
  createSqliteReader
} from '../lib/sqlite-reader.mjs';

function encodeVarint(num) {
  const bytes = [];
  let n = num >>> 0;
  while (n >= 0x80) {
    bytes.push((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  bytes.push(n);
  return Buffer.from(bytes);
}

function encodeProtoFieldVarint(fieldNum, value) {
  return Buffer.concat([encodeVarint((fieldNum << 3) | 0), encodeVarint(value)]);
}

function encodeProtoFieldBytes(fieldNum, payload) {
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  return Buffer.concat([encodeVarint((fieldNum << 3) | 2), encodeVarint(buf.length), buf]);
}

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

function createFixtureDb(dbPath, { withFts = true, withRawSummary = true } = {}) {
  const db = new DatabaseSync(dbPath);
  const rawSummaryCol = withRawSummary ? ',\n      raw_summary BLOB' : '';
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
      last_modified_time TEXT${rawSummaryCol}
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

  const insertSummary = withRawSummary
    ? db.prepare(`
        INSERT INTO conversation_summaries (
          conversation_id, title, preview, project_id, parent_conversation_id,
          nesting_depth, killed, status, not_fully_idle, last_modified_time, raw_summary
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
    : db.prepare(`
        INSERT INTO conversation_summaries (
          conversation_id, title, preview, project_id, parent_conversation_id,
          nesting_depth, killed, status, not_fully_idle, last_modified_time
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

  const addRow = (
    cid, title, preview, projectId, parentId, depth, killed, status, notFullyIdle, lastModified, rawSummary = null
  ) => {
    if (withRawSummary) {
      insertSummary.run(cid, title, preview, projectId, parentId, depth, killed, status, notFullyIdle, lastModified, rawSummary);
    } else {
      insertSummary.run(cid, title, preview, projectId, parentId, depth, killed, status, notFullyIdle, lastModified);
    }
  };

  // Waiting step (field 8, length-delimited)
  const waitingBlob = encodeProtoFieldBytes(8, Buffer.from([0x08, 0x05]));
  // Background task only (field 29 = 1, no field 8)
  const bgTaskBlob = Buffer.concat([
    encodeProtoFieldBytes(1, Buffer.from('NetQuality')),
    encodeProtoFieldVarint(29, 1)
  ]);

  // Should be KEPT
  addRow(
    'c-idle-new', 'Idle New', 'latest idle', 'proj-a', '', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 17:45:00.1234567+00:00', null
  );
  addRow(
    'c-running', 'Running Task', 'working', 'proj-a', '', 0, 0,
    'CASCADE_RUN_STATUS_RUNNING', 0, '2026-12-26 17:30:00.0000000+00:00', null
  );
  addRow(
    'c-bg-task', 'Background Task', 'running bg command', 'proj-b', '', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 1, '2026-12-26 17:35:00.0000000+00:00', bgTaskBlob
  );
  addRow(
    'c-waiting-1', 'Waiting Explicit', 'needs input', 'outside-of-project', '', 0, 0,
    'CASCADE_RUN_STATUS_WAITING_FOR_USER', 0, '2026-12-26 17:10:00.0000000+00:00', null
  );
  addRow(
    'c-waiting-2', '', 'preview only waiting', 'proj-b', '', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 1, '2026-12-26 17:20:00.0000000+00:00', waitingBlob
  );

  // Should be FILTERED OUT
  addRow(
    'c-cli', 'CLI', 'skip', 'default-cli-project', '', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00', null
  );
  addRow(
    'c-sub-parent', 'Subagent parent', 'skip', 'proj-a', 'c-running', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00', null
  );
  addRow(
    'c-sub-depth', 'Subagent depth', 'skip', 'proj-a', '', 1, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00', null
  );
  addRow(
    'c-killed', 'Killed', 'skip', 'proj-a', '', 0, 1,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00', null
  );
  addRow(
    'c-empty', '', '', 'proj-a', '', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00', null
  );
  addRow(
    'c-archived', 'Archived', 'skip', 'proj-a', '', 0, 0,
    'CASCADE_RUN_STATUS_IDLE', 0, '2026-12-26 18:00:00+00:00', null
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

test('parseRawSummaryFlags parses waiting_steps, background_task_count, and subagents safely', () => {
  assert.deepEqual(parseRawSummaryFlags(null), {
    hasWaitingSteps: false,
    backgroundTaskCount: 0,
    hasRunningSubagents: false
  });
  assert.deepEqual(parseRawSummaryFlags(Buffer.alloc(0)), {
    hasWaitingSteps: false,
    backgroundTaskCount: 0,
    hasRunningSubagents: false
  });

  const combined = Buffer.concat([
    encodeProtoFieldBytes(1, Buffer.from('Test')),
    encodeProtoFieldVarint(5, 1),
    encodeProtoFieldBytes(8, Buffer.from([0x08, 0x0a])),
    encodeProtoFieldVarint(29, 2),
    encodeProtoFieldVarint(30, 1)
  ]);
  assert.deepEqual(parseRawSummaryFlags(combined), {
    hasWaitingSteps: true,
    backgroundTaskCount: 2,
    hasRunningSubagents: true
  });

  // Background task only: must NOT mark hasWaitingSteps
  const bgOnly = Buffer.concat([
    encodeProtoFieldBytes(1, Buffer.from('BgTask')),
    encodeProtoFieldVarint(21, 1),
    encodeProtoFieldVarint(29, 1)
  ]);
  assert.deepEqual(parseRawSummaryFlags(bgOnly), {
    hasWaitingSteps: false,
    backgroundTaskCount: 1,
    hasRunningSubagents: false
  });

  // Truncated / corrupt buffers must not throw
  assert.deepEqual(parseRawSummaryFlags(Buffer.from([0x42, 0x7f, 0x01])), {
    hasWaitingSteps: false,
    backgroundTaskCount: 0,
    hasRunningSubagents: false
  });
  assert.deepEqual(parseRawSummaryFlags(Buffer.from([0xe8, 0x01])), {
    hasWaitingSteps: false,
    backgroundTaskCount: 0,
    hasRunningSubagents: false
  });
});

test('deriveRunState distinguishes background tasks from user approval waiting', () => {
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_WAITING_FOR_USER', 0), 'waiting');
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_IDLE', 1, { hasWaitingSteps: true }), 'waiting');
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_RUNNING', 1, { hasWaitingSteps: true }), 'waiting');

  // Regression: IDLE + not_fully_idle=1 without waiting_steps is running (background task), NOT waiting
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_IDLE', 1), 'running');
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_IDLE', 1, { hasWaitingSteps: false, backgroundTaskCount: 1 }), 'running');
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_IDLE', 0, { hasWaitingSteps: false, backgroundTaskCount: 1 }), 'idle');
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_IDLE', 0, { hasWaitingSteps: false, hasRunningSubagents: true }), 'running');

  assert.equal(deriveRunState('CASCADE_RUN_STATUS_RUNNING', 0), 'running');
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_BUSY', 0), 'running');
  assert.equal(deriveRunState('CASCADE_RUN_STATUS_CANCELING', 0), 'running');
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
        ['c-waiting-2', 'c-waiting-1', 'c-bg-task', 'c-running', 'c-idle-new']
      );
      assert.equal(pinned.items[0].runState, 'waiting');
      assert.equal(pinned.items[0].hasWaitingSteps, true);
      assert.equal(pinned.items[1].projectId, 'outside-of-project');
      assert.equal(pinned.items[2].runState, 'running');
      assert.equal(pinned.items[2].hasWaitingSteps, false);
      assert.equal(pinned.items[2].backgroundTaskCount, 1);
      assert.equal(pinned.items[4].project, 'Project A');

      const unpinned = reader.read({ pinActiveOnTop: false });
      assert.deepEqual(
        unpinned.items.map((x) => x.conversationId),
        ['c-idle-new', 'c-bg-task', 'c-running', 'c-waiting-2', 'c-waiting-1']
      );

      const reSorted = sortConversations(pinned.items, { pinActiveOnTop: false });
      assert.deepEqual(
        reSorted.map((x) => x.conversationId),
        ['c-idle-new', 'c-bg-task', 'c-running', 'c-waiting-2', 'c-waiting-1']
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
    createFixtureDb(dbPath, { withFts: false, withRawSummary: false });
    const reader = createSqliteReader({ dbPath });
    try {
      const res = reader.read({ pinActiveOnTop: true });
      assert.equal(res.ok, true);
      // Without conversations_fts, c-archived is not excluded by FTS
      const ids = res.items.map((x) => x.conversationId);
      assert.ok(ids.includes('c-idle-new'));
      assert.ok(ids.includes('c-waiting-1'));
      assert.ok(ids.includes('c-bg-task'));
      assert.equal(res.items.find((x) => x.conversationId === 'c-bg-task').runState, 'running');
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
