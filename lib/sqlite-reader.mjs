/**
 * Read-only SQLite reader for Antigravity conversation summaries via built-in node:sqlite.
 */

import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

function buildQuery({ withFts, hasRawSummary }) {
  const rawCol = hasRawSummary ? 's.raw_summary' : 'NULL AS raw_summary';
  const ftsCol = withFts
    ? '(SELECT f.project FROM conversations_fts f WHERE f.conversation_id = s.conversation_id LIMIT 1) AS fts_project'
    : "'' AS fts_project";
  const ftsFilter = withFts
    ? `AND NOT EXISTS (
      SELECT 1 FROM conversations_fts f
      WHERE f.conversation_id = s.conversation_id AND f.archived = 1
    )`
    : '';

  return `
    SELECT s.conversation_id, s.title, s.preview, s.project_id, s.status, s.not_fully_idle, s.last_modified_time,
           ${rawCol},
           ${ftsCol}
    FROM conversation_summaries s
    WHERE s.project_id != 'default-cli-project'
      AND s.parent_conversation_id = ''
      AND s.nesting_depth = 0
      AND s.killed = 0
      AND (s.title != '' OR s.preview != '')
      ${ftsFilter}
    ORDER BY s.last_modified_time DESC
    LIMIT 120
  `;
}

const STATE_RANK = Object.freeze({
  waiting: 0,
  running: 1,
  idle: 2
});

export function parseRawSummaryFlags(rawSummary) {
  const result = {
    hasWaitingSteps: false,
    backgroundTaskCount: 0,
    hasRunningSubagents: false
  };
  if (!rawSummary || typeof rawSummary !== 'object') {
    return result;
  }

  let buf;
  if (Buffer.isBuffer(rawSummary)) {
    buf = rawSummary;
  } else if (rawSummary instanceof Uint8Array) {
    buf = rawSummary;
  } else {
    return result;
  }

  const lenTotal = buf.length;
  if (lenTotal === 0) {
    return result;
  }

  let pos = 0;

  function readVarint() {
    let val = 0;
    let shift = 0;
    for (let i = 0; i < 10; i += 1) {
      if (pos >= lenTotal) {
        return null;
      }
      const byte = buf[pos];
      pos += 1;
      if (shift < 53) {
        val += (byte & 0x7f) * (2 ** shift);
      }
      if ((byte & 0x80) === 0) {
        return val;
      }
      shift += 7;
    }
    return null;
  }

  while (pos < lenTotal) {
    const tag = readVarint();
    if (tag === null || tag <= 0) {
      break;
    }
    const fieldNum = Math.floor(tag / 8);
    const wireType = tag & 7;

    if (wireType === 0) {
      const val = readVarint();
      if (val === null) {
        break;
      }
      if (fieldNum === 29) {
        result.backgroundTaskCount = val;
      } else if (fieldNum === 30) {
        result.hasRunningSubagents = val !== 0;
      }
    } else if (wireType === 2) {
      const fieldLen = readVarint();
      if (fieldLen === null || fieldLen < 0 || pos + fieldLen > lenTotal) {
        break;
      }
      if (fieldNum === 8 && fieldLen > 0) {
        result.hasWaitingSteps = true;
      }
      pos += fieldLen;
    } else if (wireType === 5) {
      if (pos + 4 > lenTotal) {
        break;
      }
      pos += 4;
    } else if (wireType === 1) {
      if (pos + 8 > lenTotal) {
        break;
      }
      pos += 8;
    } else {
      break;
    }
  }

  return result;
}

export function deriveRunState(status, notFullyIdle, flags = null) {
  if (
    status === 'CASCADE_RUN_STATUS_WAITING_FOR_USER' ||
    Boolean(flags && flags.hasWaitingSteps)
  ) {
    return 'waiting';
  }
  if (
    status === 'CASCADE_RUN_STATUS_RUNNING' ||
    status === 'CASCADE_RUN_STATUS_BUSY' ||
    status === 'CASCADE_RUN_STATUS_CANCELING' ||
    (status === 'CASCADE_RUN_STATUS_IDLE' && Number(notFullyIdle) === 1) ||
    Boolean(flags && flags.hasRunningSubagents)
  ) {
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
  const summaryFlags = parseRawSummaryFlags(row.raw_summary);
  return {
    conversationId: String(row.conversation_id || ''),
    title: String(row.title || ''),
    preview: String(row.preview || ''),
    projectId: String(row.project_id || ''),
    project: String(row.fts_project || ''),
    status,
    notFullyIdle,
    hasWaitingSteps: summaryFlags.hasWaitingSteps,
    backgroundTaskCount: summaryFlags.backgroundTaskCount,
    runState: deriveRunState(status, notFullyIdle, summaryFlags),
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
      let hasRawSummary = false;
      try {
        const cols = db.prepare('PRAGMA table_info(conversation_summaries)').all();
        hasRawSummary = cols.some((c) => c && c.name === 'raw_summary');
      } catch {
        hasRawSummary = false;
      }
      try {
        stmt = db.prepare(buildQuery({ withFts: true, hasRawSummary }));
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        if (/no such table:\s*conversations_fts/i.test(msg)) {
          stmt = db.prepare(buildQuery({ withFts: false, hasRawSummary }));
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
