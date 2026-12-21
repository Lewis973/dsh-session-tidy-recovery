import fs from 'node:fs';
import path from 'node:path';

export const SEARCH_APP_ID = 0x44534851;
export const SEARCH_SCHEMA_VERSION = 8;

function placeholders(n) { return Array.from({ length: n }, () => '?').join(','); }
function escIdent(name) { return '"' + String(name).replaceAll('"', '""') + '"'; }
function escSqlString(s) { return String(s).replaceAll("'", "''"); }

async function sqlite() { return import('node:sqlite'); }

export async function inspectSearchIndex(dbPath) {
  if (!fs.existsSync(dbPath)) return { ok: false, reason: '索引不存在' };
  let db;
  try {
    const { DatabaseSync } = await sqlite();
    db = new DatabaseSync(dbPath, { readOnly: true });
    db.exec('PRAGMA busy_timeout = 2000');
    const appId = db.prepare('PRAGMA application_id').get()?.application_id;
    const version = db.prepare('PRAGMA user_version').get()?.user_version;
    if (Number(appId) !== SEARCH_APP_ID || Number(version) !== SEARCH_SCHEMA_VERSION) return { ok: false, reason: '格式或版本不识别' };
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name IN ('persisted_sessions','persisted_docs')").all().map(r => String(r.name));
    if (!tables.includes('persisted_sessions') || !tables.includes('persisted_docs')) return { ok: false, reason: '缺少已知表' };
    const ids = db.prepare('SELECT id FROM persisted_sessions').all().map(r => String(r.id));
    const counts = {};
    for (const row of db.prepare('SELECT session_id AS id, COUNT(*) AS n FROM persisted_docs GROUP BY session_id').all()) counts[String(row.id)] = Number(row.n);
    return { ok: true, ids, counts, bytes: fs.statSync(dbPath).size };
  } catch (error) { return { ok: false, reason: String(error.message || error) }; }
  finally { try { db?.close(); } catch {} }
}

export async function backupSqlite(dbPath, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try { fs.rmSync(dest, { force: true }); } catch {}
  const { DatabaseSync } = await sqlite();
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 4000');
    db.exec(`VACUUM INTO '${escSqlString(dest)}'`);
  } finally { db.close(); }
  if (!fs.existsSync(dest)) throw new Error('VACUUM INTO did not create backup');
  return fs.statSync(dest).size;
}

export async function purgeSearchIndex(dbPath, ids) {
  if (!Array.isArray(ids) || ids.length === 0) return 0;
  const { DatabaseSync } = await sqlite();
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 4000');
    const ph = placeholders(ids.length);
    db.exec('BEGIN IMMEDIATE');
    try {
      const docs = db.prepare(`DELETE FROM persisted_docs WHERE session_id IN (${ph})`).run(...ids);
      const sessions = db.prepare(`DELETE FROM persisted_sessions WHERE id IN (${ph})`).run(...ids);
      db.exec('COMMIT');
      return Number(docs.changes || 0) + Number(sessions.changes || 0);
    } catch (error) { try { db.exec('ROLLBACK'); } catch {} throw error; }
  } finally { db.close(); }
}

export async function restoreSearchIndex(dbPath, backupPath, ids) {
  if (!Array.isArray(ids) || ids.length === 0) return;
  const { DatabaseSync } = await sqlite();
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 4000');
    db.exec(`ATTACH DATABASE '${escSqlString(backupPath)}' AS tidy_backup`);
    const ph = placeholders(ids.length);
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`DELETE FROM main.persisted_docs WHERE session_id IN (${ph})`).run(...ids);
      db.prepare(`INSERT INTO main.persisted_docs SELECT * FROM tidy_backup.persisted_docs WHERE session_id IN (${ph})`).run(...ids);
      db.prepare(`INSERT OR REPLACE INTO main.persisted_sessions SELECT * FROM tidy_backup.persisted_sessions WHERE id IN (${ph})`).run(...ids);
      db.exec('COMMIT');
    } catch (error) { try { db.exec('ROLLBACK'); } catch {} throw error; }
  } finally { try { db.exec('DETACH DATABASE tidy_backup'); } catch {} db.close(); }
}

// billion-context's index is a different schema. Only tables with a known session column are touched.
export const BILI_TABLES = [
  ['messages','session_id'], ['message_media','session_id'], ['refs','session_id'], ['blocks','session_id'],
  ['dead_refs','session_id'], ['checkpoints','session_id'], ['ccr_entries','session_id'], ['session_ext','session_id'],
  ['conversations','session_id'], ['sessions','session_id'], ['orphan_blocks','session_id'], ['state_fields','session_id'],
  ['l1_world','ledger_id'], ['egress_usage','session_id'], ['egress_state','session_id'], ['egress_flow','session_id'],
  ['egress_debug','session_id'], ['egress_block_state','session_id'], ['egress_block_flow','session_id'],
];

function columnsOf(db, table) {
  try { return db.prepare(`PRAGMA table_info(${escIdent(table)})`).all().map(r => String(r.name)); } catch { return []; }
}
function tableExists(db, table) {
  try { return db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name = ?").get(table) !== undefined; } catch { return false; }
}

export async function inspectBiliIndex(dbPath) {
  if (!fs.existsSync(dbPath)) return { ok: false, reason: 'index.db 不存在' };
  let db;
  try {
    const { DatabaseSync } = await sqlite();
    db = new DatabaseSync(dbPath, { readOnly: true });
    db.exec('PRAGMA busy_timeout = 2000');
    const scols = columnsOf(db, 'sessions');
    if (!tableExists(db, 'sessions') || !scols.includes('session_id')) return { ok: false, reason: '不是已知 billion-context 索引结构' };
    const tables = [];
    for (const [table, col] of BILI_TABLES) { if (tableExists(db, table) && columnsOf(db, table).includes(col)) tables.push([table, col]); }
    const ids = db.prepare('SELECT session_id AS id FROM sessions').all().map(r => String(r.id));
    return { ok: true, tables, ids, bytes: fs.statSync(dbPath).size };
  } catch (error) { return { ok: false, reason: String(error.message || error) }; }
  finally { try { db?.close(); } catch {} }
}

export async function biliHits(dbPath, deadIds) {
  if (!Array.isArray(deadIds) || deadIds.length === 0) return { ok: true, counts: {}, total: 0 };
  let db;
  try {
    const { DatabaseSync } = await sqlite();
    db = new DatabaseSync(dbPath, { readOnly: true });
    const scols = columnsOf(db, 'sessions');
    if (!tableExists(db, 'sessions') || !scols.includes('session_id')) return { ok: false, reason: '不是已知 billion-context 索引结构' };
    const counts = {}; let total = 0; const ph = placeholders(deadIds.length);
    for (const [table, col] of BILI_TABLES) {
      if (!tableExists(db, table) || !columnsOf(db, table).includes(col)) continue;
      const pinned = table === 'checkpoints' && columnsOf(db, table).includes('pinned') ? ' AND pinned = 0' : '';
      try { const n = Number(db.prepare(`SELECT COUNT(*) AS n FROM ${escIdent(table)} WHERE ${escIdent(col)} IN (${ph})${pinned}`).get(...deadIds)?.n || 0); if (n > 0) { counts[table] = n; total += n; } } catch {}
    }
    return { ok: true, counts, total };
  } catch (error) { return { ok: false, reason: String(error.message || error) }; }
  finally { try { db?.close(); } catch {} }
}

export async function purgeBiliIndex(dbPath, ids) {
  const { DatabaseSync } = await sqlite();
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 4000');
    db.exec('BEGIN IMMEDIATE');
    try {
      const ph = placeholders(ids.length); let changed = 0;
      for (const [table, col] of BILI_TABLES) {
        if (!tableExists(db, table) || !columnsOf(db, table).includes(col)) continue;
        const pinned = table === 'checkpoints' && columnsOf(db, table).includes('pinned') ? ' AND pinned = 0' : '';
        try { changed += Number(db.prepare(`DELETE FROM ${escIdent(table)} WHERE ${escIdent(col)} IN (${ph})${pinned}`).run(...ids).changes || 0); } catch {}
      }
      db.exec('COMMIT'); return changed;
    } catch (error) { try { db.exec('ROLLBACK'); } catch {} throw error; }
  } finally { db.close(); }
}

export async function restoreBiliIndex(dbPath, backupPath, ids) {
  const { DatabaseSync } = await sqlite();
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout = 4000');
    db.exec(`ATTACH DATABASE '${escSqlString(backupPath)}' AS tidy_backup`);
    db.exec('BEGIN IMMEDIATE');
    try {
      const ph = placeholders(ids.length);
      for (const [table, col] of BILI_TABLES) {
        if (!tableExists(db, table)) continue;
        if (db.prepare("SELECT 1 AS x FROM tidy_backup.sqlite_master WHERE type='table' AND name = ?").get(table) === undefined) continue;
        if (!columnsOf(db, table).includes(col)) continue;
        try { db.prepare(`INSERT OR IGNORE INTO main.${escIdent(table)} SELECT * FROM tidy_backup.${escIdent(table)} WHERE ${escIdent(col)} IN (${ph})`).run(...ids); } catch {}
      }
      db.exec('COMMIT');
    } catch (error) { try { db.exec('ROLLBACK'); } catch {} throw error; }
  } finally { try { db.exec('DETACH DATABASE tidy_backup'); } catch {} db.close(); }
}
