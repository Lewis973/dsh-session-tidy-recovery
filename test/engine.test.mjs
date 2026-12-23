import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { zstdCompressSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { TidyEngine, normalizeSettings, DEFAULT_SETTINGS } from '../lib/engine.js';
import { scanZstdFrames, decodeZstdLog } from '../lib/zstd.js';
import { resolveUnder, isPathInside, assertNoLinks } from '../lib/safety.js';
import { makeHome, rmHome, newId, shaFor, writeLog, attachment, writeWorkspace, writeProjectionCache, writeSearchDb, writeCostMeter, writeDshContextShard } from './helpers.mjs';

async function withHome(fn) { const home = makeHome(); try { return await fn(home); } finally { rmHome(home); } }
const has = (report, id) => report.findings.find((f) => f.id === id);

test('zstd: decodes every frame, detects torn and corrupt tails', () => {
  const a = zstdCompressSync(Buffer.from('{"a":1}\n')); const b = zstdCompressSync(Buffer.from('{"b":2}\n'));
  const ok = decodeZstdLog(Buffer.concat([a, b]));
  assert.equal(ok.ok, true); assert.equal(ok.frames, 2); assert.match(ok.text, /"a":1/); assert.match(ok.text, /"b":2/);
  const torn = decodeZstdLog(Buffer.concat([a, b.subarray(0, b.length - 3)]));
  assert.equal(torn.ok, false); assert.equal(torn.torn, true);
  const bad = decodeZstdLog(Buffer.concat([a, Buffer.from('not-zstd')]));
  assert.equal(bad.ok, false);
  assert.throws(() => scanZstdFrames(Buffer.from('xxxx')));
});

test('empty home: scan has zero findings and no errors', () => withHome(async (home) => {
  const engine = new TidyEngine({ home });
  const report = await engine.scan(); const pub = engine.publicReport(report);
  assert.equal(pub.findings.length, 0); assert.equal(pub.summary.availableCount, 0); assert.equal(pub.attachmentsBlocked, false);
  assert.deepEqual(engine.listTrash(), { batches: [], totalBytes: 0, totalItems: 0 });
}));

test('shared attachments stay; only unreferenced objects are cleaned and restored', () => withHome(async (home) => {
  const a = newId(); const b = newId();
  const shared = shaFor('shared'); const orphan = shaFor('orphan');
  writeLog(home, { id: a, events: [{ type: 'message', attachmentId: 'sha256:' + shared }] });
  writeLog(home, { id: b, events: [{ type: 'message', attachmentId: 'sha256:' + shared }] });
  writeWorkspace(home, { registered: [a, b] });
  const sharedFile = attachment(home, shared); const orphanFile = attachment(home, orphan);
  const engine = new TidyEngine({ home });
  const report = await engine.scan(); const pub = engine.publicReport(report);
  const orphans = pub.findings.filter((f) => f.group === 'orphanAttachments' && f.risk === 'safe');
  assert.equal(orphans.length, 1); assert.match(orphans[0].id, new RegExp(orphan));
  assert.equal(has(pub, 'attachment:attachments/v1/objects/' + shared.slice(0, 2) + '/' + shared), undefined);
  const result = await engine.cleanSelected([orphans[0].id]);
  assert.equal(result.movedCount, 1); assert.ok(result.batchId); assert.equal(fs.existsSync(orphanFile), false); assert.equal(fs.existsSync(sharedFile), true);
  const manifest = JSON.parse(fs.readFileSync(path.join(home, 'storages', 'session-tidy', 'trash', result.batchId, 'manifest.json'), 'utf8'));
  assert.equal(manifest.status, 'complete'); assert.equal(manifest.items[0].kind, 'move'); assert.equal(engine.listTrash().batches.length, 1);
  const restored = await engine.restoreBatch(result.batchId); assert.equal(restored.restored, 1); assert.equal(fs.existsSync(orphanFile), true);
  assert.equal(engine.listTrash().batches.length, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'storages', 'session-tidy', 'trash', result.batchId, 'manifest.json'), 'utf8')).status, 'restored');
}));

test('running session is protected from deletion', () => withHome(async (home) => {
  const a = newId(); writeLog(home, { id: a }); writeWorkspace(home, { registered: [a] });
  const engine = new TidyEngine({ home, activeSession: (id) => id === a });
  const info = await engine.getDeleteInfo(a); assert.equal(info.allowed, false); assert.equal(info.code, 'ACTIVE_SESSION');
  await assert.rejects(() => engine.deleteSession(a, 'trash'), /受保护/);
  assert.equal(fs.existsSync(path.join(home, 'sessions', '--fixture--', a, 'session.v4.jsonl.zstd')), true);
}));

test('corrupt or truncated logs fail closed for attachment and orphan scans', () => withHome(async (home) => {
  const good = newId(); const bad = newId(); const orphan = shaFor('orphan');
  writeLog(home, { id: good, events: [{ type: 'message', text: 'ok' }] });
  const broken = writeLog(home, { id: bad });
  fs.appendFileSync(broken.logPath, Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0x04]));
  writeWorkspace(home, { registered: [good, bad] }); const orphanFile = attachment(home, orphan);
  const engine = new TidyEngine({ home }); const report = await engine.scan(); const pub = engine.publicReport(report);
  assert.equal(pub.attachmentsBlocked, true); assert.ok(pub.findings.some((f) => f.id === 'blocked:attachments' && f.risk === 'protected'));
  assert.equal(pub.findings.some((f) => f.group === 'orphanAttachments' && f.risk !== 'protected'), false);
  assert.equal(pub.findings.some((f) => f.group === 'orphanSessions' && f.risk !== 'protected'), false);
  const result = await engine.cleanSelected(['blocked:attachments']); assert.equal(result.movedCount, 0); assert.equal(fs.existsSync(orphanFile), true);
}));

test('delete cascades subagent sessions, cleans DSH residuals, and restores everything', () => withHome(async (home) => {
  const parent = newId(); const child = newId();
  writeLog(home, { id: parent }); writeLog(home, { id: child, parentId: parent });
  writeWorkspace(home, { registered: [parent] });
  writeProjectionCache(home, parent); writeProjectionCache(home, child);
  const dbPath = writeSearchDb(home, [{ id: parent }, { id: child }]);
  const engine = new TidyEngine({ home, searchDbPath: dbPath });
  const before = await engine.scan(); assert.equal(before.findings.some((f) => f.group === 'orphanSessions' && f.risk !== 'protected'), false);
  const info = await engine.getDeleteInfo(parent); assert.equal(info.allowed, true); assert.equal(info.sessionCount, 2); assert.equal(info.childCount, 1);
  const result = await engine.deleteSession(parent, 'trash'); assert.equal(result.sessionCount, 2); assert.equal(result.movedCount >= 6, true);
  assert.equal(fs.existsSync(path.join(home, 'sessions', '--fixture--', parent)), false);
  assert.equal(fs.existsSync(path.join(home, 'sessions', '--fixture--', child)), false);
  assert.equal(fs.existsSync(path.join(home, 'storages', 'session_projcache', 'sessions', parent + '.json')), false);
  const wsAfter = JSON.parse(fs.readFileSync(path.join(home, 'storages', 'workspace.json'), 'utf8')); assert.equal(wsAfter.tables.workspaces.ws1.sessionIds.includes(parent), false);
  const dbAfter = new DatabaseSync(dbPath, { readOnly: true }); assert.equal(dbAfter.prepare('SELECT COUNT(*) AS n FROM persisted_sessions').get().n, 0); dbAfter.close();
  await engine.restoreBatch(result.batchId);
  assert.equal(fs.existsSync(path.join(home, 'sessions', '--fixture--', parent, 'session.v4.jsonl.zstd')), true);
  assert.equal(fs.existsSync(path.join(home, 'sessions', '--fixture--', child, 'session.v4.jsonl.zstd')), true);
  assert.equal(fs.existsSync(path.join(home, 'storages', 'session_projcache', 'sessions', child + '.json')), true);
  const wsBack = JSON.parse(fs.readFileSync(path.join(home, 'storages', 'workspace.json'), 'utf8')); assert.equal(wsBack.tables.workspaces.ws1.sessionIds.includes(parent), true);
  const dbBack = new DatabaseSync(dbPath, { readOnly: true }); assert.equal(dbBack.prepare('SELECT COUNT(*) AS n FROM persisted_sessions').get().n, 2); assert.equal(dbBack.prepare('SELECT COUNT(*) AS n FROM persisted_docs').get().n, 2); dbBack.close();
}));

test('permanent session delete keeps low-risk residuals in a restorable trash batch', () => withHome(async (home) => {
  const id = newId(); writeLog(home, { id }); writeWorkspace(home, { registered: [id] }); writeProjectionCache(home, id);
  const engine = new TidyEngine({ home });
  await assert.rejects(() => engine.deleteSession(id, 'purge'), /二次确认/);
  const result = await engine.deleteSession(id, 'purge', { confirm: true }); assert.equal(result.permanent, true); assert.ok(result.residualBatchId);
  assert.equal(fs.existsSync(path.join(home, 'sessions', '--fixture--', id)), false);
  assert.equal(fs.existsSync(path.join(home, 'storages', 'session_projcache', 'sessions', id + '.json')), false);
  const batches = engine.listTrash().batches; assert.equal(batches.length, 1); assert.equal(batches[0].batchId, result.residualBatchId);
  await engine.restoreBatch(result.residualBatchId); assert.equal(fs.existsSync(path.join(home, 'storages', 'session_projcache', 'sessions', id + '.json')), true);
  assert.equal(fs.existsSync(path.join(home, 'sessions', '--fixture--', id)), false);
  assert.match(fs.readFileSync(path.join(home, 'storages', 'session-tidy', 'audit.jsonl'), 'utf8'), /session-purge/);
}));

test('cost-meter adapter is opt-in, deletes only dead rows, leaves totals intact, and restores', () => withHome(async (home) => {
  const live = newId(); const dead = newId(); writeLog(home, { id: live }); writeWorkspace(home, { registered: [live] });
  const ledger = { version: 1, totals: { cost: 999, calls: 42 }, days: { '2026-01-01': { cost: 12, calls: 3, byProviderModel: { m: { cost: 12, calls: 3 } }, sessions: [{ id: live, cost: 2, calls: 1 }, { id: dead, cost: 5, calls: 1 }] }, '2026-01-02': { cost: 7, calls: 1, sessions: [{ id: dead, cost: 7, calls: 1 }] } } };
  const recent = { version: 1, sessions: [{ sessionId: live, at: 2 }, { sessionId: dead, at: 1 }] };
  writeCostMeter(home, ledger, recent);
  const engine = new TidyEngine({ home });
  assert.equal(DEFAULT_SETTINGS.adapters.costMeter, false); assert.equal(DEFAULT_SETTINGS.autoPurgeExpiredTrash, false);
  let report = await engine.scan(); let ledgerFinding = report.findings.find((f) => f.id === 'adapter:cost-meter:ledger');
  assert.equal(ledgerFinding.risk, 'protected'); assert.equal(ledgerFinding.op, undefined);
  await engine.saveSettings({ adapters: { costMeter: true } });
  report = await engine.scan(); ledgerFinding = report.findings.find((f) => f.id === 'adapter:cost-meter:ledger');
  assert.equal(ledgerFinding.risk, 'confirm'); assert.ok(ledgerFinding.op);
  const recentFinding = report.findings.find((f) => f.id === 'adapter:cost-meter:recent'); assert.equal(recentFinding.risk, 'confirm');
  const result = await engine.cleanSelected([ledgerFinding.id, recentFinding.id]); assert.equal(result.movedCount, 2);
  const after = JSON.parse(fs.readFileSync(path.join(home, 'storages', 'cost-meter', 'ledger.json'), 'utf8'));
  assert.deepEqual(after.totals, ledger.totals); assert.equal(after.days['2026-01-01'].cost, 12); assert.deepEqual(after.days['2026-01-01'].byProviderModel, ledger.days['2026-01-01'].byProviderModel);
  assert.deepEqual(after.days['2026-01-01'].sessions.map((s) => s.id), [live]); assert.equal(after.days['2026-01-02'].sessions.length, 0);
  const recentAfter = JSON.parse(fs.readFileSync(path.join(home, 'storages', 'cost-meter', 'ledger.json.details-cache', 'recent.json'), 'utf8')); assert.deepEqual(recentAfter.sessions.map((s) => s.sessionId), [live]);
  await engine.restoreBatch(result.batchId);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, 'storages', 'cost-meter', 'ledger.json'), 'utf8')), ledger);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, 'storages', 'cost-meter', 'ledger.json.details-cache', 'recent.json'), 'utf8')), recent);
}));

test('path escape is rejected, including apply-time relative paths', () => withHome(async (home) => {
  assert.throws(() => resolveUnder(home, '../outside')); assert.throws(() => resolveUnder(home, '/outside')); assert.throws(() => resolveUnder(home, 'C:/outside'));
  assert.equal(isPathInside(home, path.join(home, 'inside')), true); assert.equal(isPathInside(home, home + '2'), false);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'session-tidy-outside-'));
  try { const link = path.join(home, 'link'); try { fs.symlinkSync(outside, link, 'junction'); assert.throws(() => assertNoLinks(home, path.join(link, 'x.txt')), /symbolic link|junction/); } catch (error) { if (error.code !== 'EPERM') throw error; }
    const engine = new TidyEngine({ home }); const batchDir = path.join(home, 'storages', 'session-tidy', 'trash', 'fake'); fs.mkdirSync(batchDir, { recursive: true });
    await assert.rejects(() => engine._applyItemLocked({ kind: 'move', rel: '../evil.txt', payloadRel: 'payload/evil.txt' }, {}, batchDir), /traversal|escapes/);
  } finally { fs.rmSync(outside, { recursive: true, force: true }); }
}));

test('one writer at a time: a concurrent cleaner gets BUSY and does not steal the lock', () => withHome(async (home) => {
  const e1 = new TidyEngine({ home }); const e2 = new TidyEngine({ home }); let release; const gate = new Promise((r) => { release = r; });
  const held = e1.withWriteLock(async () => { await gate; return 'held'; });
  await new Promise((r) => setTimeout(r, 20));
  try { await assert.rejects(() => e2.withWriteLock(async () => 'no'), (e) => e.code === 'BUSY'); await assert.rejects(() => e2.cleanSelected(['x']), (e) => e.code === 'BUSY'); }
  finally { release(); }
  assert.equal(await held, 'held'); assert.equal(await e2.withWriteLock(async () => 'ok'), 'ok');
}));

test('trash never auto-purges by default; opt-in purge only removes expired batches', () => withHome(async (home) => {
  const orphan = shaFor('old-orphan'); const file = attachment(home, orphan);
  let clock = Date.now() - 31 * 86400000; const engine = new TidyEngine({ home, now: () => clock });
  const report = await engine.scan(); const f = report.findings.find((x) => x.group === 'orphanAttachments' && x.risk === 'safe');
  const result = await engine.cleanSelected([f.id]); assert.ok(result.batchId); assert.equal(fs.existsSync(file), false);
  clock = Date.now(); assert.equal((await engine.purgeExpired()).purged, 0); assert.equal(engine.listTrash().batches.length, 1);
  await engine.saveSettings({ autoPurgeExpiredTrash: true }); const purged = await engine.purgeExpired(); assert.equal(purged.purged, 1); assert.equal(engine.listTrash().batches.length, 0);
  assert.equal(fs.existsSync(file), false);
}));

test('external removal cleanup is scoped to that session only', () => withHome(async (home) => {
  const deadA = newId(); const deadB = newId(); writeProjectionCache(home, deadA); writeProjectionCache(home, deadB);
  const engine = new TidyEngine({ home }); const result = await engine.autoCleanRemoved(deadA);
  assert.equal(result.movedCount, 1); assert.equal(fs.existsSync(path.join(home, 'storages', 'session_projcache', 'sessions', deadA + '.json')), false);
  assert.equal(fs.existsSync(path.join(home, 'storages', 'session_projcache', 'sessions', deadB + '.json')), true);
  await engine.saveSettings({ autoCleanAfterPurge: false }); const skipped = await engine.autoCleanRemoved(deadB); assert.equal(skipped.skipped, true);
}));

test('autoCleanOrphans is off by default and moves only into trash when enabled', () => withHome(async (home) => {
  const orphan = shaFor('orphan-auto'); const file = attachment(home, orphan); const engine = new TidyEngine({ home });
  assert.equal((await engine.autoCleanOrphansNow()).movedCount, 0); assert.equal(fs.existsSync(file), true);
  await engine.saveSettings({ autoCleanOrphans: true }); const result = await engine.autoCleanOrphansNow(); assert.equal(result.movedCount, 1); assert.equal(fs.existsSync(file), false);
  assert.equal(engine.listTrash().batches.length, 1); await engine.restoreBatch(result.batchId); assert.equal(fs.existsSync(file), true);
}));

test('crash recovery rolls back an applying batch; failed apply also rolls back', () => withHome(async (home) => {
  const file = path.join(home, 'loose.txt'); fs.writeFileSync(file, 'loose'); const batchId = '20260101-000000-abc123';
  const dir = path.join(home, 'storages', 'session-tidy', 'trash', batchId); fs.mkdirSync(path.join(dir, 'payload'), { recursive: true });
  fs.renameSync(file, path.join(dir, 'payload', 'loose.txt'));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ format: 'session-tidy.batch', version: 1, batchId, createdAt: new Date().toISOString(), status: 'applying', items: [{ id: 'x', kind: 'move', rel: 'loose.txt', payloadRel: 'payload/loose.txt', state: 'applied', bytes: 5, title: 'x' }], totals: { moved: 1, bytes: 5, skipped: 0 } }));
  const engine = new TidyEngine({ home }); const recovered = await engine.recoverInterrupted(); assert.equal(recovered.recovered, 1); assert.equal(fs.existsSync(file), true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).status, 'rolled-back');
  const file2 = path.join(home, 'second.txt'); fs.writeFileSync(file2, 'second');
  await assert.rejects(() => engine.withWriteLock(() => engine._applyFindingsLocked([{ id: 'good', group: 'residual', risk: 'safe', bytes: 6, title: 'good', source: 'fixture', why: 'fixture', op: { type: 'move', rel: 'second.txt' } }, { id: 'bad', group: 'residual', risk: 'safe', bytes: 0, title: 'bad', source: 'fixture', why: 'fixture', op: { type: 'move', rel: '../bad.txt' } }], { reason: 'test', trigger: 'test' })));
  assert.equal(fs.existsSync(file2), true);
}));

test('dsh-context and billion-context adapters clean known records and restore', () => withHome(async (home) => {
  const live = newId(); const dead = newId(); writeLog(home, { id: live }); writeWorkspace(home, { registered: [live] });
  const shardFile = writeDshContextShard(home, { format: 3, savedAt: 1, sessions: [ { identity: { path: 'C:/sessions/--p--/' + dead + '/session.v4.jsonl.zstd' }, materialization: { facts: { id: dead } } }, { identity: { path: 'C:/sessions/--p--/' + live + '/session.v4.jsonl.zstd' }, materialization: { facts: { id: live } } } ] });
  const biliRoot = path.join(home, 'storages', 'billion-context'); fs.mkdirSync(path.join(biliRoot, 'openai'), { recursive: true });
  const snap = path.join(biliRoot, 'openai', 'snap.json'); fs.writeFileSync(snap, JSON.stringify({ id: dead, payload: { id: dead } }));
  const dbPath = path.join(biliRoot, 'index.db'); const db = new DatabaseSync(dbPath); db.exec('CREATE TABLE sessions (session_id TEXT PRIMARY KEY)'); db.exec('CREATE TABLE messages (session_id TEXT, content TEXT)'); db.exec('CREATE TABLE checkpoints (session_id TEXT, pinned INTEGER)');
  db.prepare('INSERT INTO sessions VALUES (?)').run(dead); db.prepare('INSERT INTO sessions VALUES (?)').run(live); db.prepare('INSERT INTO messages VALUES (?,?)').run(dead, 'x'); db.prepare('INSERT INTO messages VALUES (?,?)').run(live, 'y'); db.prepare('INSERT INTO checkpoints VALUES (?,?)').run(dead, 1); db.close();
  const engine = new TidyEngine({ home }); const report = await engine.scan();
  const ctxFinding = report.findings.find((f) => f.id.startsWith('adapter:dsh-context:')); assert.ok(ctxFinding); assert.equal(ctxFinding.risk, 'safe');
  const snapFinding = report.findings.find((f) => f.id.startsWith('adapter:billion-context:snapshot:')); assert.ok(snapFinding);
  const idxFinding = report.findings.find((f) => f.id === 'adapter:billion-context:index'); assert.ok(idxFinding); assert.equal(idxFinding.risk, 'confirm');
  const result = await engine.cleanSelected([ctxFinding.id, snapFinding.id, idxFinding.id]); assert.equal(result.movedCount, 3);
  assert.equal(fs.existsSync(snap), false); const shardAfter = JSON.parse(fs.readFileSync(shardFile, 'utf8')); assert.equal(shardAfter.sessions.length, 1);
  const db2 = new DatabaseSync(dbPath, { readOnly: true }); assert.equal(db2.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 1); assert.equal(db2.prepare('SELECT COUNT(*) AS n FROM checkpoints').get().n, 1); db2.close();
  await engine.restoreBatch(result.batchId); assert.equal(fs.existsSync(snap), true); assert.equal(JSON.parse(fs.readFileSync(shardFile, 'utf8')).sessions.length, 2);
  const db3 = new DatabaseSync(dbPath, { readOnly: true }); assert.equal(db3.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 2); assert.equal(db3.prepare('SELECT COUNT(*) AS n FROM messages').get().n, 2); db3.close();
}));

test('archive-manager legacy projcache is opt-out-able and restorable', () => withHome(async (home) => {
  const live = newId(); const dead = newId(); writeLog(home, { id: live }); writeWorkspace(home, { registered: [live] });
  const dir = path.join(home, 'storages', 'archive-manager', 'projcache', 'sessions'); fs.mkdirSync(dir, { recursive: true });
  const deadFile = path.join(dir, dead + '.json'); const liveFile = path.join(dir, live + '.json'); fs.writeFileSync(deadFile, '{"summary":"dead"}'); fs.writeFileSync(liveFile, '{"summary":"live"}');
  const engine = new TidyEngine({ home }); let report = await engine.scan();
  let f = report.findings.find((x) => x.id === 'adapter:archive-projcache:storages/archive-manager/projcache/sessions/' + dead + '.json');
  assert.ok(f); assert.equal(f.risk, 'safe'); assert.ok(f.op); assert.equal(fs.existsSync(liveFile), true);
  const result = await engine.cleanSelected([f.id]); assert.equal(result.movedCount, 1); assert.equal(fs.existsSync(deadFile), false); assert.equal(fs.existsSync(liveFile), true);
  await engine.restoreBatch(result.batchId); assert.equal(fs.existsSync(deadFile), true);
  await engine.saveSettings({ adapters: { archiveProjcache: false } }); report = await engine.scan();
  f = report.findings.find((x) => x.id === 'adapter:archive-projcache:storages/archive-manager/projcache/sessions/' + dead + '.json');
  assert.equal(f.risk, 'protected'); assert.equal(f.op, undefined);
}));

test('purgeBatch removes read-only moved files (Windows EPERM regression)', () => withHome(async (home) => {
  const sha = shaFor('readonly-orphan'); const file = attachment(home, sha); const engine = new TidyEngine({ home });
  const report = await engine.scan(); const f = report.findings.find((x) => x.id.includes(sha)); assert.ok(f);
  const result = await engine.cleanSelected([f.id]); assert.equal(result.movedCount, 1);
  const batchDir = path.join(home, 'storages', 'session-tidy', 'trash', result.batchId);
  let n = 0; (function makeRo(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) makeRo(p); else { fs.chmodSync(p, 0o444); n++; } } })(batchDir);
  assert.ok(n > 0);
  const purged = await engine.purgeBatch(result.batchId); assert.equal(purged.purged, true); assert.equal(fs.existsSync(batchDir), false);
}));

test('damaged trash batch (missing or invalid manifest) is visible, non-restorable, and purgeable without raw ENOENT', () => withHome(async (home) => {
  const root = path.join(home, 'storages', 'session-tidy', 'trash');
  const missing = path.join(root, '20260101-000000-aaaaaa'); fs.mkdirSync(path.join(missing, 'payload'), { recursive: true }); fs.writeFileSync(path.join(missing, 'payload', 'x.bin'), Buffer.alloc(12));
  const invalid = path.join(root, '20260101-000001-bbbbbb'); fs.mkdirSync(path.join(invalid, 'payload'), { recursive: true }); fs.writeFileSync(path.join(invalid, 'manifest.json'), '{not json'); fs.writeFileSync(path.join(invalid, 'payload', 'y.bin'), Buffer.alloc(7));
  const engine = new TidyEngine({ home }); const list = engine.listTrash();
  assert.equal(list.batches.length, 2); const dm = list.batches.filter((x) => x.damaged); assert.equal(dm.length, 2); assert.equal(dm.reduce((n, x) => n + x.bytes, 0), 28);
  const a = list.batches.find((b) => b.batchId === '20260101-000000-aaaaaa'); assert.equal(a.status, 'damaged'); assert.equal(a.damage, 'manifest-missing'); assert.equal(a.restorable, false); assert.equal(a.itemCount, 1); assert.equal(a.bytes, 12);
  const b = list.batches.find((b) => b.batchId === '20260101-000001-bbbbbb'); assert.equal(b.damage, 'manifest-invalid'); assert.equal(b.bytes, 16);
  await assert.rejects(() => engine.restoreBatch(a.batchId), (e) => e.code === 'BATCH_MANIFEST_MISSING' && !/ENOENT/.test(e.message));
  const r = await engine.purgeBatch(a.batchId); assert.equal(r.purged, true); assert.equal(r.damaged, true); assert.equal(fs.existsSync(missing), false);
  const r2 = await engine.purgeBatch(b.batchId); assert.equal(r2.damaged, true); assert.equal(fs.existsSync(invalid), false);
}));

test('session log metadata cache reuses unchanged logs and invalidates when file changes', () => withHome(async (home) => {
  const id = newId(); writeLog(home, { id, compression: 'none' });
  const engine = new TidyEngine({ home }); const dirs = engine._listSessionDirs(); assert.equal(dirs.length, 1);
  const a = engine._readSessionLog(dirs[0].dir, dirs[0].logName); assert.equal(a.ok, true);
  const b = engine._readSessionLog(dirs[0].dir, dirs[0].logName); assert.equal(b, a);
  fs.appendFileSync(dirs[0].logPath, JSON.stringify({ type: 'message', text: 'changed' }) + '\n');
  const c = engine._readSessionLog(dirs[0].dir, dirs[0].logName); assert.equal(c.ok, true); assert.notEqual(c, a); assert.equal(c.header.id, id);
}));

test('restore keeps a regenerated residual cache instead of failing, and restore-incomplete can be retried', () => withHome(async (home) => {
  const id = newId(); writeProjectionCache(home, id);
  const engine = new TidyEngine({ home });
  let report = await engine.scan(); const f = report.findings.find((x) => x.id.startsWith('projcache:') && x.relatedIds.includes(id)); assert.ok(f);
  const cleaned = await engine.cleanSelected([f.id]); assert.equal(cleaned.movedCount, 1);
  const target = path.join(home, 'storages', 'session_projcache', 'sessions', id + '.json'); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, '{"fresh":true}');
  const restored = await engine.restoreBatch(cleaned.batchId); assert.equal(restored.restored, 1); assert.equal(fs.readFileSync(target, 'utf8'), '{"fresh":true}');
  let m = JSON.parse(fs.readFileSync(path.join(home, 'storages', 'session-tidy', 'trash', cleaned.batchId, 'manifest.json'), 'utf8')); assert.equal(m.status, 'restored'); assert.equal(m.items[0].restoredByExisting, true);
  // A legacy restore-incomplete batch with one applied item must be retryable.
  writeProjectionCache(home, id, { retry: true }); report = await engine.scan(); const f2 = report.findings.find((x) => x.id.startsWith('projcache:') && x.relatedIds.includes(id)); assert.ok(f2);
  const cleaned2 = await engine.cleanSelected([f2.id]); const mp = path.join(home, 'storages', 'session-tidy', 'trash', cleaned2.batchId, 'manifest.json'); m = JSON.parse(fs.readFileSync(mp, 'utf8')); m.status = 'restore-incomplete'; m.restoreErrors = [{ id: m.items[0].id, error: 'legacy partial' }]; fs.writeFileSync(mp, JSON.stringify(m));
  const retried = await engine.restoreBatch(cleaned2.batchId); assert.equal(retried.restored, 1); m = JSON.parse(fs.readFileSync(mp, 'utf8')); assert.equal(m.status, 'restored'); assert.equal(m.restoreErrors, undefined); assert.equal(fs.existsSync(target), true);
}));
