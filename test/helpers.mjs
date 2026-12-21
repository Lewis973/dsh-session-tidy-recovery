import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { zstdCompressSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';

export function makeHome() { return fs.mkdtempSync(path.join(os.tmpdir(), 'session-tidy-test-')); }
export function rmHome(home) { try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 12, retryDelay: 60 }); } catch (error) { if (error.code !== 'EPERM' && error.code !== 'EBUSY') throw error; } }
export function newId() { return crypto.randomUUID(); }
export function shaFor(data) { return crypto.createHash('sha256').update(data).digest('hex'); }
export function zstdFrames(lines) { return Buffer.concat(lines.map((line) => zstdCompressSync(Buffer.from(line + '\n')))); }

export function writeLog(home, opts) {
  const { id, parentId, dirName = id, events = [{ type: 'message', text: 'fixture' }], frames = 'lines', project = '--fixture--', compression = 'zstd' } = opts;
  const dir = path.join(home, 'sessions', project, dirName);
  fs.mkdirSync(dir, { recursive: true });
  const header = { type: 'session', version: 4, id, createdAt: 1, cwd: 'C:/fixture', isSeeded: false, delegationDepth: parentId ? 1 : 0, ...(parentId ? { parentSession: parentId } : {}) };
  const rows = [JSON.stringify(header), ...events.map((e) => typeof e === 'string' ? e : JSON.stringify(e))];
  let buf;
  if (compression === 'none') buf = Buffer.from(rows.join('\n') + '\n');
  else if (frames === 'lines') buf = zstdFrames(rows);
  else if (frames === 'single') buf = zstdCompressSync(Buffer.from(rows.join('\n') + '\n'));
  else throw new Error('unknown frames mode');
  const logName = compression === 'none' ? 'session.v4.jsonl' : 'session.v4.jsonl.zstd';
  const logPath = path.join(dir, logName);
  fs.writeFileSync(logPath, buf);
  return { id, dir, logPath, bytes: buf.length };
}

export function attachment(home, sha, data = Buffer.from('attachment'), folder = 'objects') {
  const dir = path.join(home, 'attachments', 'v1', folder, sha.slice(0, 2));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, sha); fs.writeFileSync(file, data); return file;
}

export function writeWorkspace(home, opts = {}) {
  const file = path.join(home, 'storages', 'workspace.json'); fs.mkdirSync(path.dirname(file), { recursive: true });
  const registered = opts.registered || []; const archived = opts.archived || []; const pinned = opts.pinned || [];
  const workspaces = opts.workspaces || { ws1: { path: 'C:/fixture', title: 'fixture', sessionIds: registered, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' } };
  const obj = { unit: { name: 'workspace', version: 2 }, global: { initialized: true, defaultWorkspaceId: 'ws1', workspaceIds: Object.keys(workspaces), archivedSessionIds: archived, pinnedSessionIds: pinned }, tables: { workspaces } };
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n'); return obj;
}

export function writeProjectionCache(home, id, value = { stale: true }) {
  const dir = path.join(home, 'storages', 'session_projcache', 'sessions'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, id + '.json'); fs.writeFileSync(file, JSON.stringify(value)); return file;
}

export function writeSearchDb(home, sessions) {
  const dir = path.join(home, 'cache'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'session-query.sqlite'); const db = new DatabaseSync(file);
  db.exec('PRAGMA application_id = ' + 0x44534851); db.exec('PRAGMA user_version = 8');
  db.exec('CREATE TABLE persisted_sessions (id TEXT PRIMARY KEY, version INTEGER NOT NULL, created_at INTEGER NOT NULL, cwd TEXT, parent_session TEXT, seed_length INTEGER, delegation_depth INTEGER, agent_preset TEXT, revision TEXT NOT NULL, generation INTEGER NOT NULL)');
  db.exec("CREATE VIRTUAL TABLE persisted_docs USING fts5(text, session_id UNINDEXED, seq UNINDEXED, type UNINDEXED, time UNINDEXED, surface UNINDEXED, codepoint_length UNINDEXED, tokenize = 'unicode61')");
  const insS = db.prepare('INSERT INTO persisted_sessions (id,version,created_at,cwd,parent_session,seed_length,delegation_depth,agent_preset,revision,generation) VALUES (?,?,?,?,?,?,?,?,?,?)');
  const insD = db.prepare('INSERT INTO persisted_docs (text,session_id,seq,type,time,surface,codepoint_length) VALUES (?,?,?,?,?,?,?)');
  for (const s of sessions) { insS.run(s.id, 4, 1, 'C:/fixture', null, null, 0, null, 'r1', 0); insD.run(s.text || ('fixture text for ' + s.id), s.id, 1, 'message', 1, 'visible', 10); }
  db.close(); return file;
}

export function writeCostMeter(home, ledger, recent = null) {
  const dir = path.join(home, 'storages', 'cost-meter'); fs.mkdirSync(dir, { recursive: true });
  const ledgerFile = path.join(dir, 'ledger.json'); fs.writeFileSync(ledgerFile, JSON.stringify(ledger, null, 2) + '\n');
  let recentFile = null; if (recent) { const dc = path.join(dir, 'ledger.json.details-cache'); fs.mkdirSync(dc, { recursive: true }); recentFile = path.join(dc, 'recent.json'); fs.writeFileSync(recentFile, JSON.stringify(recent) + '\n'); }
  return { ledgerFile, recentFile, dir };
}

export function writeDshContextShard(home, shard, name = 'shard-0.json') {
  const dir = path.join(home, 'storages', 'dsh-context', 'overview-cache.v3'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name); fs.writeFileSync(file, JSON.stringify(shard, null, 2)); return file;
}

export function writeBiliFixture(home) {
  const root = path.join(home, 'storages', 'billion-context'); fs.mkdirSync(path.join(root, 'openai'), { recursive: true });
  const file = path.join(root, 'openai', 'snap.json'); fs.writeFileSync(file, JSON.stringify({ id: 'placeholder', payload: { id: 'placeholder' } })); return { root, file };
}

export function makeSearchDbFromPath(file) { return new DatabaseSync(file); }
