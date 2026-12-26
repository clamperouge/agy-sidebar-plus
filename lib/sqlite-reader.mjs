/**
 * Read-only SQLite reader for Antigravity conversation summaries via built-in node:sqlite.
 */

import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const MAIN_QUERY = `
  SELECT s.conversation_id, s.title, s.preview, s.project_id, s.status, s.not_fully_idle, s.last_modified_time,
         (SELECT f.project FROM conversations_fts f WHERE f.conversation_id = s.conversation_id LIMIT 1) AS fts_project
  FROM conversation_summaries s
  WHERE s.project_id != 'default-cli-project'
    AND s.parent_conversation_id = ''
    AND s.nesting_depth = 0
    AND s.killed = 0
    AND (s.title != '' OR s.preview != '')
    AND NOT EXISTS (
      SELECT 1 FROM conversations_fts f
      WHERE f.conversation_id = s.conversation_id AND f.archived = 1
    )
  ORDER BY s.last_modified_time DESC
  LIMIT 120
`;

const FALLBACK_QUERY = `
  SELECT s.conversation_id, s.title, s.preview, s.project_id, s.status, s.not_fully_idle, s.last_modified_time,
         '' AS fts_project
  FROM conversation_summaries s
  WHERE s.project_id != 'default-cli-project'
    AND s.parent_conversation_id = ''
    AND s.nesting_depth = 0
    AND s.killed = 0
    AND (s.title != '' OR s.preview != '')
  ORDER BY s.last_modified_time DESC
  LIMIT 120
`;

const STATE_RANK = Object.freeze({
  waiting: 0,
  running: 1,
  idle: 2
});

export function deriveRunState(status, notFullyIdle) {
  if (
    status === 'CASCADE_RUN_STATUS_WAITING_FOR_USER' ||
    (status === 'CASCADE_RUN_STATUS_IDLE' && Number(notFullyIdle) === 1)
  ) {
    return 'waiting';
  }
  if (status === 'CASCADE_RUN_STATUS_RUNNING') {
    return 'running';
  }
  return 'idle';
}

export function parseSqliteTimeMs(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return 0;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.floor(raw) : 0;
  }

  const trimmed = String(raw).trim();
  if (!trimmed) {
    return 0;
  }
  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) ? Math.floor(num) : 0;
  }

  // Normalize Go/SQLite timestamp strings such as "2026-12-26 17:41:06.8673459+00:00"
  let iso = trimmed.replace(' ', 'T');
  iso = iso.replace(/(\.\d{3})\d+/, '$1');
  if (!/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso)) {
    iso += 'Z';
  }

  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? Math.floor(parsed) : 0;
}

export function sortConversations(items, { pinActiveOnTop = true } = {}) {
  const list = Array.isArray(items) ? [...items] : [];
  list.sort((a, b) => {
    if (pinActiveOnTop) {
      const rankA = Object.prototype.hasOwnProperty.call(STATE_RANK, a.runState)
        ? STATE_RANK[a.runState]
        : 2;
      const rankB = Object.prototype.hasOwnProperty.call(STATE_RANK, b.runState)
        ? STATE_RANK[b.runState]
        : 2;
      if (rankA !== rankB) {
        return rankA - rankB;
      }
    }
    const timeDiff = Number(b.lastModifiedMs || 0) - Number(a.lastModifiedMs || 0);
    if (timeDiff !== 0) {
      return timeDiff;
    }
    return String(a.conversationId || '').localeCompare(String(b.conversationId || ''));
  });
  return list;
}

function mapRow(row) {
  const status = String(row.status || '');
  const notFullyIdle = Number(row.not_fully_idle || 0);
  return {
    conversationId: String(row.conversation_id || ''),
    title: String(row.title || ''),
    preview: String(row.preview || ''),
    projectId: String(row.project_id || ''),
    project: String(row.fts_project || ''),
    status,
    notFullyIdle,
    runState: deriveRunState(status, notFullyIdle),
    lastModifiedTime: String(row.last_modified_time ?? ''),
    lastModifiedMs: parseSqliteTimeMs(row.last_modified_time)
  };
}

export function createSqliteReader({ dbPath } = {}) {
  let db = null;
  let stmt = null;
  let lastItems = [];

  function close() {
    stmt = null;
    if (db) {
      try {
        db.close();
      } catch {
        // Ignore close errors
      }
      db = null;
    }
  }

  function ensureStatement() {
    if (!db) {
      db = new DatabaseSync(dbPath, { readOnly: true });
      stmt = null;
    }
    if (!stmt) {
      try {
        stmt = db.prepare(MAIN_QUERY);
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        if (/no such table:\s*conversations_fts/i.test(msg)) {
          stmt = db.prepare(FALLBACK_QUERY);
        } else {
          throw err;
        }
      }
    }
    return stmt;
  }

  function read({ pinActiveOnTop = true } = {}) {
    if (!dbPath || !fs.existsSync(dbPath)) {
      close();
      return { ok: false, items: [], error: 'missing' };
    }

    try {
      const prepared = ensureStatement();
      const rows = prepared.all();
      const mapped = rows.map(mapRow);
      const sorted = sortConversations(mapped, { pinActiveOnTop });
      lastItems = sorted;
      return { ok: true, items: sorted, stale: false, error: null };
    } catch (err) {
      close();
      const message = err && err.message ? err.message : String(err);
      return {
        ok: false,
        items: sortConversations(lastItems, { pinActiveOnTop }),
        stale: true,
        error: message
      };
    }
  }

  return {
    read,
    close
  };
}
