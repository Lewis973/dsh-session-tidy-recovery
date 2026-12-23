import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { decodeZstdLog } from './zstd.js';
import { isSessionId, isPathInside, resolveUnder, relativeToHome, assertNoLinks, measureNoLinks, atomicWriteFile, atomicWriteJson, uniqueBatchId, removeTreeForce } from './safety.js';
import { inspectSearchIndex, backupSqlite, purgeSearchIndex, restoreSearchIndex, inspectBiliIndex, biliHits, purgeBiliIndex, restoreBiliIndex } from './sqlite.js';
import { scanDisk, measureTree as measureDiskTree } from './disk.js';

export const DEFAULT_SETTINGS = Object.freeze({
  version: 1,
  adapters: Object.freeze({ billionContext: true, costMeter: false, dshContext: true, archiveProjcache: true }),
  autoCleanAfterPurge: true,
  autoCleanOrphans: false,
  autoPurgeExpiredTrash: false,
  trashRetentionDays: 30,
  bootDelayMs: 6000,
});

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const boolOr = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

export function normalizeSettings(raw = {}) {
  const r = isPlainObject(raw) ? raw : {};
  const a = isPlainObject(r.adapters) ? r.adapters : {};
  const days = Number.isFinite(r.trashRetentionDays) ? Math.min(3650, Math.max(1, Math.round(r.trashRetentionDays))) : 30;
  const boot = Number.isFinite(r.bootDelayMs) ? Math.min(8000, Math.max(5000, Math.round(r.bootDelayMs))) : 6000;
  return {
    version: 1,
    adapters: {
      billionContext: boolOr(a.billionContext, true),
      costMeter: boolOr(a.costMeter, false),
      dshContext: boolOr(a.dshContext, true),
      archiveProjcache: boolOr(a.archiveProjcache, true),
    },
    autoCleanAfterPurge: boolOr(r.autoCleanAfterPurge, true),
    autoCleanOrphans: boolOr(r.autoCleanOrphans, false),
    autoPurgeExpiredTrash: boolOr(r.autoPurgeExpiredTrash, false),
    trashRetentionDays: days,
    bootDelayMs: boot,
  };
}

function mergeSettings(base, patch) {
  const p = isPlainObject(patch) ? patch : {};
  return normalizeSettings({ ...base, ...p, adapters: { ...base.adapters, ...(isPlainObject(p.adapters) ? p.adapters : {}) } });
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}

function extractSessionIds(text) {
  const out = new Set();
  const re = /(?:session-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
  for (const m of String(text).matchAll(re)) out.add(m[0]);
  return out;
}

function collectTokens(value, out) {
  if (typeof value === 'string') {
    for (const m of value.matchAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi)) out.add(m[0]);
    for (const m of value.matchAll(/session-[0-9a-zA-Z._-]+/g)) out.add(m[0]);
  } else if (Array.isArray(value)) {
    for (const v of value) collectTokens(v, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectTokens(v, out);
  }
  return out;
}

function arrayFromDir(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
}

export class TidyEngine {
  constructor(options = {}) {
    this.home = path.resolve(options.home || process.env.DSH_HOME || path.join(os.homedir(), '.dsh'));
    this.now = options.now || (() => Date.now());
    this.workspaceService = options.workspaceService || null;
    this.searchDbPath = options.searchDbPath || null;
    this.activeSession = options.activeSession || (() => false);
    this.runningSession = options.runningSession || this.activeSession;
    this.detachSession = options.detachSession || null;
    this.sessionPersistence = options.sessionPersistence || null;
    this.logger = options.logger || console;
    this.biliRoot = options.biliRoot || null;
    this.lastScan = null;
    this.lastDiskScan = null;
    this._logCache = new Map();
    this._writing = false;
  }

  stateDir() { return path.join(this.home, 'storages', 'session-tidy'); }
  trashRoot() { return path.join(this.stateDir(), 'trash'); }
  settingsPath() { return path.join(this.stateDir(), 'settings.json'); }
  lockPath() { return path.join(this.stateDir(), 'write.lock'); }
  auditPath() { return path.join(this.stateDir(), 'audit.jsonl'); }

  readSettings() {
    try { return normalizeSettings(JSON.parse(fs.readFileSync(this.settingsPath(), 'utf8'))); } catch { return normalizeSettings(DEFAULT_SETTINGS); }
  }

  async saveSettings(patch) {
    return this.withWriteLock(async () => {
      const next = mergeSettings(this.readSettings(), patch);
      fs.mkdirSync(this.stateDir(), { recursive: true });
      atomicWriteJson(this.settingsPath(), next);
      this.audit({ type: 'settings-update', settings: next });
      return next;
    });
  }

  audit(entry) {
    try {
      fs.mkdirSync(this.stateDir(), { recursive: true });
      fs.appendFileSync(this.auditPath(), JSON.stringify({ at: new Date(this.now()).toISOString(), ...entry }) + '\n');
    } catch (error) { this.logger?.warn?.('session-tidy audit failed: ' + String(error.message || error)); }
  }

  async withWriteLock(fn) {
    if (this._writing) { const e = new Error('另一个清理操作正在进行，请稍后再试'); e.code = 'BUSY'; throw e; }
    this._writing = true; let fd;
    try {
      fs.mkdirSync(this.stateDir(), { recursive: true });
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          fd = fs.openSync(this.lockPath(), 'wx');
          fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: this.now() }));
          break;
        } catch (error) {
          if (error.code !== 'EEXIST') throw error;
          let stale = false;
          try {
            const info = JSON.parse(fs.readFileSync(this.lockPath(), 'utf8'));
            const age = this.now() - Number(info.startedAt || 0);
            stale = age > 30 * 60 * 1000 || (Number.isInteger(info.pid) && info.pid !== process.pid && !isPidAlive(info.pid));
          } catch { stale = true; }
          if (stale && attempt === 0) { try { fs.rmSync(this.lockPath(), { force: true }); } catch {} continue; }
          const e = new Error('另一个清理操作正在进行，请稍后再试'); e.code = 'BUSY'; throw e;
        }
      }
      if (fd === undefined) { const e = new Error('无法取得写入锁'); e.code = 'BUSY'; throw e; }
      return await fn();
    } finally {
      if (fd !== undefined) {
        try { fs.closeSync(fd); } catch {}
        try { fs.rmSync(this.lockPath(), { force: true }); } catch {}
      }
      this._writing = false;
    }
  }

  readWorkspaceSnapshot() {
    const file = path.join(this.home, 'storages', 'workspace.json');
    let st; try { st = fs.lstatSync(file); } catch (error) {
      if (error.code === 'ENOENT') return { exists: false, readable: true, bytes: 0, registeredIds: new Set(), archivedIds: new Set(), pinnedIds: new Set(), workspaces: [] };
      return { exists: true, readable: false, bytes: 0, registeredIds: new Set(), archivedIds: new Set(), pinnedIds: new Set(), workspaces: [], error: String(error.message || error) };
    }
    try {
      if (st.isSymbolicLink()) throw new Error('workspace.json 是符号链接');
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      const workspaces = []; const registered = new Set(); const archived = new Set(); const pinned = new Set();
      for (const [id, w] of Object.entries(j?.tables?.workspaces || {})) {
        const ids = Array.isArray(w?.sessionIds) ? w.sessionIds.filter((x) => typeof x === 'string') : [];
        workspaces.push({ id, path: typeof w?.path === 'string' ? w.path : '', title: typeof w?.title === 'string' ? w.title : '', sessionIds: ids });
        for (const sid of ids) registered.add(sid);
      }
      for (const sid of j?.global?.archivedSessionIds || []) if (typeof sid === 'string') { archived.add(sid); registered.add(sid); }
      for (const sid of j?.global?.pinnedSessionIds || []) if (typeof sid === 'string') { pinned.add(sid); registered.add(sid); }
      return { exists: true, readable: true, bytes: st.size, registeredIds: registered, archivedIds: archived, pinnedIds: pinned, workspaces, raw: j };
    } catch (error) {
      return { exists: true, readable: false, bytes: st.size, registeredIds: new Set(), archivedIds: new Set(), pinnedIds: new Set(), workspaces: [], error: String(error.message || error) };
    }
  }

  _pickLogName(dir) {
    const candidates = [];
    for (const name of fs.readdirSync(dir)) {
      const m = /^session(?:\.v(\d+))?\.jsonl(\.zstd)?$/.exec(name);
      if (m) candidates.push({ name, version: m[1] === undefined ? 0 : Number(m[1]), compressed: Boolean(m[2]) });
    }
    candidates.sort((a, b) => b.version - a.version || Number(b.compressed) - Number(a.compressed));
    return candidates[0]?.name;
  }

  _listSessionDirs() {
    const root = path.join(this.home, 'sessions');
    let st;
    try { st = fs.lstatSync(root); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    if (st.isSymbolicLink()) throw new Error('sessions 目录是符号链接，已拒绝');
    if (!st.isDirectory()) throw new Error('sessions 不是目录');
    const out = [];
    for (const project of fs.readdirSync(root, { withFileTypes: true })) {
      if (!project.isDirectory() || project.isSymbolicLink()) continue;
      const projectDir = path.join(root, project.name);
      let children; try { children = fs.readdirSync(projectDir, { withFileTypes: true }); } catch { continue; }
      for (const child of children) {
        if (!child.isDirectory() || child.isSymbolicLink()) continue;
        const dir = path.join(projectDir, child.name);
        let logName; try { logName = this._pickLogName(dir); } catch { continue; }
        if (!logName) continue;
        out.push({ dir, name: child.name, logName, logPath: path.join(dir, logName) });
      }
    }
    out.sort((a, b) => a.dir.localeCompare(b.dir));
    return out;
  }

  _readSessionLog(dir, logName) {
    const logPath = path.join(dir, logName);
    try {
      const st = fs.lstatSync(logPath);
      if (st.isSymbolicLink()) return { ok: false, error: '日志是符号链接' };
      if (!st.isFile()) return { ok: false, error: '日志不是普通文件' };
      if (st.size > 128 * 1024 * 1024) return { ok: false, error: '日志超过 128 MB 读取上限' };
      const sig = st.size + ':' + st.mtimeMs + ':' + st.ctimeMs;
      const hit = this._logCache.get(logPath);
      if (hit && hit.sig === sig) { this._logCache.delete(logPath); this._logCache.set(logPath, hit); return hit.value; }
      const buf = fs.readFileSync(logPath);
      let text;
      if (logName.endsWith('.zstd')) { const d = decodeZstdLog(buf); if (!d.ok) return { ok: false, error: d.error }; text = d.text; }
      else text = buf.toString('utf8');
      const rows = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
      const parsed = [];
      for (const line of rows) { try { parsed.push(JSON.parse(line)); } catch { return { ok: false, error: '日志包含非 JSON 行' }; } }
      const header = parsed[0];
      if (!header || header.type !== 'session' || typeof header.id !== 'string' || header.id.length === 0) return { ok: false, error: '缺少有效的会话 header' };
      const refs = new Set();
      for (const m of text.matchAll(/sha256:([0-9a-f]{64})/gi)) refs.add(m[1].toLowerCase());
      const value = { ok: true, header, refs };
      this._logCache.set(logPath, { sig, value });
      if (this._logCache.size > 512) this._logCache.delete(this._logCache.keys().next().value);
      return value;
    } catch (error) { this._logCache.delete(logPath); return { ok: false, error: String(error.message || error) }; }
  }

  _addFinding(findings, finding) { if (finding && typeof finding.id === 'string') findings.push(finding); }

  async scan(options = {}) {
    const started = this.now();
    const settings = this.readSettings();
    const progress = options.onProgress || (() => {});
    const signal = options.signal;
    const tick = (percent, message) => {
      if (signal?.aborted) { const e = new Error('扫描已取消'); e.code = 'SCAN_CANCELLED'; throw e; }
      try { progress({ percent, message }); } catch {}
    };
    tick(2, '读取会话目录');
    const warnings = []; const notes = [];
    const records = []; const logErrors = []; const storedIds = new Set(); const attachmentRefs = new Set();
    const dirs = this._listSessionDirs();
    tick(8, `发现 ${dirs.length} 个会话目录`);
    let index = 0;
    for (const d of dirs) {
      index += 1; tick(8 + Math.round((index / Math.max(1, dirs.length)) * 44), `读取会话日志 ${index}/${dirs.length}`);
      let bytes = 0;
      try { bytes = measureNoLinks(d.dir).bytes; } catch (error) { warnings.push(`会话目录含符号链接或不可读：${d.name}（${String(error.message || error)}）`); }
      const log = this._readSessionLog(d.dir, d.logName);
      const dirRel = relativeToHome(this.home, d.dir);
      const logRel = relativeToHome(this.home, d.logPath);
      if (log.ok) {
        const id = String(log.header.id);
        storedIds.add(id); if (isSessionId(d.name)) storedIds.add(d.name);
        for (const ref of log.refs) attachmentRefs.add(ref);
        records.push({ id, parentId: typeof log.header.parentSession === 'string' ? log.header.parentSession : null, dirName: d.name, dirRel, logRel, bytes, ok: true });
      } else {
        if (isSessionId(d.name)) storedIds.add(d.name);
        records.push({ id: d.name, parentId: null, dirName: d.name, dirRel, logRel, bytes, ok: false, error: log.error });
        logErrors.push({ id: d.name, rel: logRel, error: log.error });
      }
      if (index % 4 === 0) await new Promise((resolve) => setImmediate(resolve));
    }
    const logUnsafe = logErrors.length > 0;
    const liveIds = new Set(storedIds);
    if (options.pretendDeletedIds) for (const id of options.pretendDeletedIds) liveIds.delete(id);
    const isDead = (id) => typeof id === 'string' && isSessionId(id) && !liveIds.has(id);
    const findings = [];
    const ws = this.readWorkspaceSnapshot();
    const registryUsable = ws.readable;
    if (!registryUsable) warnings.push('workspace.json 无法解析：已跳过工作区引用与孤儿会话判断（fail closed）');
    if (!ws.exists) notes.push('未找到 workspace.json：按空注册表处理');
    const registryIds = new Set([...ws.registeredIds, ...ws.archivedIds, ...ws.pinnedIds]);
    const registryDead = [...registryIds].filter(isDead);
    if (registryUsable && registryDead.length > 0) {
      const rel = 'storages/workspace.json';
      this._addFinding(findings, { id: 'workspace-refs', group: 'residual', risk: 'safe', bytes: ws.bytes || 0, title: `工作区注册表悬空引用（${registryDead.length} 个）`, source: '工作区注册表', why: '仍登记已不存在的会话；只移除这些悬空引用', relatedIds: registryDead, op: { type: 'workspace-refs', ids: registryDead, rel } });
    }
    tick(55, '检查投影缓存');
    const pcDir = path.join(this.home, 'storages', 'session_projcache', 'sessions');
    for (const entry of arrayFromDir(pcDir)) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const id = entry.name.slice(0, -5); if (!isDead(id)) continue;
      const abs = path.join(pcDir, entry.name);
      try { assertNoLinks(this.home, abs); const st = fs.lstatSync(abs); if (!st.isFile()) continue;
        const rel = relativeToHome(this.home, abs);
        this._addFinding(findings, { id: 'projcache:' + rel, group: 'residual', risk: 'safe', bytes: st.size, title: '已删会话投影缓存', source: '投影缓存', why: '会话日志已不存在，这份缓存可重建', relatedIds: [id], op: { type: 'move', rel } });
      } catch (error) { notes.push(`跳过投影缓存 ${entry.name}：${String(error.message || error)}`); }
    }
    tick(62, '检查派生搜索索引');
    if (this.searchDbPath) {
      if (!isPathInside(this.home, this.searchDbPath)) notes.push('派生搜索索引不在 DSH_HOME 内，已跳过写入');
      else if (fs.existsSync(this.searchDbPath)) {
        const idx = await inspectSearchIndex(this.searchDbPath);
        if (!idx.ok) notes.push(`派生搜索索引未识别：${idx.reason}`);
        else {
          const dead = idx.ids.filter(isDead);
          if (dead.length > 0) {
            const rel = relativeToHome(this.home, this.searchDbPath);
            const docs = dead.reduce((n, id) => n + (idx.counts?.[id] || 0), 0);
            this._addFinding(findings, { id: 'search-index', group: 'residual', risk: 'safe', bytes: idx.bytes, title: `派生搜索索引残留（${dead.length} 个会话 · ${docs} 条文档）`, source: '派生搜索索引', why: '索引仍含已删会话；删除后 DSH 可重建，备份随回收站保留', relatedIds: dead, op: { type: 'search-index', rel, ids: dead } });
          }
        }
      }
    } else notes.push('未定位到派生搜索索引，已跳过');
    tick(68, '检查孤儿附件与孤儿会话');
    if (!options.skipAttachments) {
      if (logUnsafe) {
        this._addFinding(findings, { id: 'blocked:attachments', group: 'orphanAttachments', risk: 'protected', bytes: 0, title: '孤儿附件检查已暂停', source: '会话日志', why: `${logErrors.length} 份会话日志无法完整读取；按仍被引用处理（fail closed）` });
      } else {
        for (const [folder, label] of [['objects', '图片'], ['file-objects', '文件']]) {
          const root = path.join(this.home, 'attachments', 'v1', folder);
          for (const prefix of arrayFromDir(root)) {
            if (!prefix.isDirectory() || prefix.isSymbolicLink()) continue;
            const pdir = path.join(root, prefix.name);
            for (const obj of arrayFromDir(pdir)) {
              if (!obj.isFile() || !/^[0-9a-f]{64}$/i.test(obj.name)) continue;
              const sha = obj.name.toLowerCase(); if (prefix.name.toLowerCase() !== sha.slice(0, 2)) continue;
              if (attachmentRefs.has(sha)) continue;
              const abs = path.join(pdir, obj.name);
              try { assertNoLinks(this.home, abs); const st = fs.lstatSync(abs); if (!st.isFile()) continue; const rel = relativeToHome(this.home, abs);
                this._addFinding(findings, { id: 'attachment:' + rel, group: 'orphanAttachments', risk: 'safe', bytes: st.size, title: `孤立附件（${label}）${sha.slice(0, 8)}…`, source: `附件对象 · ${label}`, why: '所有存活会话（含归档）都没有引用这个附件', relatedIds: [], op: { type: 'move', rel } });
              } catch (error) { notes.push(`跳过附件 ${obj.name}：${String(error.message || error)}`); }
            }
          }
        }
      }
    }
    if (!options.skipOrphans) {
      if (logUnsafe) {
        this._addFinding(findings, { id: 'blocked:orphans', group: 'orphanSessions', risk: 'protected', bytes: 0, title: '孤儿会话检查已暂停', source: '会话日志', why: '存在无法完整读取的日志，无法确认父子关系（fail closed）' });
      } else if (!registryUsable) {
        this._addFinding(findings, { id: 'blocked:orphans-registry', group: 'orphanSessions', risk: 'protected', bytes: 0, title: '孤儿会话检查已暂停', source: '工作区注册表', why: 'workspace.json 无法解析，无法判断哪些会话未登记（fail closed）' });
      } else {
        for (const rec of records) {
          if (!rec.ok) continue;
          if (this.activeSession(rec.id)) continue;
          if (rec.parentId) {
            if (storedIds.has(rec.parentId)) continue;
            this._addFinding(findings, { id: 'orphan-session:' + rec.id, group: 'orphanSessions', risk: 'confirm', bytes: rec.bytes, title: '孤儿子会话（父会话已不存在）', source: '会话日志', why: '父会话日志已不存在，这个子代理会话无法再从会话树打开', relatedIds: [rec.id], op: { type: 'move', rel: rec.dirRel } });
          } else if (!registryIds.has(rec.id)) {
            this._addFinding(findings, { id: 'orphan-session:' + rec.id, group: 'orphanSessions', risk: 'confirm', bytes: rec.bytes, title: '孤儿会话（未登记）', source: '会话日志', why: '日志还在，但工作区注册表与归档都没有登记它', relatedIds: [rec.id], op: { type: 'move', rel: rec.dirRel } });
          }
        }
      }
    }
    tick(80, '检查第三方插件残留');
    if (!options.skipAdapters) await this._scanAdapters({ settings, isDead, findings, notes, warnings, storedIds });
    tick(100, '体检完成');
    const report = { at: this.now(), durationMs: this.now() - started, settings, findings, records, storedIds: [...storedIds], logErrors, warnings, notes, attachmentsBlocked: logUnsafe, pretendDeletedIds: options.pretendDeletedIds ? [...options.pretendDeletedIds] : null };
    if (!options.pretendDeletedIds && !options.skipAdapters) this.lastScan = report;
    return report;
  }

  async _scanAdapters({ settings, isDead, findings, notes, warnings }) {
    const enabled = settings.adapters;
    const cm = path.join(this.home, 'storages', 'cost-meter');
    const ledgerPath = path.join(cm, 'ledger.json');
    if (fs.existsSync(ledgerPath)) {
      try {
        const st = fs.lstatSync(ledgerPath);
        if (st.size <= 64 * 1024 * 1024) {
          const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
          const ids = new Set();
          for (const bucket of Object.values(ledger.days || {})) if (Array.isArray(bucket?.sessions)) for (const row of bucket.sessions) { const id = row?.id ?? row?.sessionId; if (isDead(id)) ids.add(id); }
          if (Array.isArray(ledger.sessions)) for (const row of ledger.sessions) { const id = row?.id ?? row?.sessionId; if (isDead(id)) ids.add(id); }
          if (ids.size > 0) {
            const rel = relativeToHome(this.home, ledgerPath);
            this._addFinding(findings, { id: 'adapter:cost-meter:ledger', group: 'residual', risk: enabled.costMeter ? 'confirm' : 'protected', bytes: st.size, title: `cost-meter 账本仍含已删会话（${ids.size} 个）`, source: 'cost-meter 账本', why: enabled.costMeter ? '只删除已删会话的行，不重算或改动总额' : '适配默认关闭；在高级设置明确开启后才能处理', relatedIds: [...ids], ...(enabled.costMeter ? { op: { type: 'json-edit', edit: 'cost-meter-ledger', rel, ids: [...ids] } } : {}) });
          }
        } else notes.push('cost-meter 账本超过 64 MB，已跳过');
      } catch (error) { notes.push(`cost-meter 账本无法解析，已跳过：${String(error.message || error)}`); }
    }
    const detailsDir = path.join(cm, 'ledger.json.details-cache');
    for (const entry of arrayFromDir(detailsDir)) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const abs = path.join(detailsDir, entry.name); let st; try { st = fs.lstatSync(abs); } catch { continue; }
      if (st.size > 64 * 1024 * 1024) { notes.push(`cost-meter 明细缓存 ${entry.name} 过大，已跳过`); continue; }
      let text; try { text = fs.readFileSync(abs, 'utf8'); } catch { continue; }
      const found = [...extractSessionIds(text)].filter(isDead);
      if (found.length === 0) continue;
      const rel = relativeToHome(this.home, abs);
      const enabledIt = enabled.costMeter;
      if (entry.name === 'recent.json') {
        try { const parsed = JSON.parse(text); if (!Array.isArray(parsed.sessions)) continue; } catch { continue; }
        this._addFinding(findings, { id: 'adapter:cost-meter:recent', group: 'residual', risk: enabledIt ? 'confirm' : 'protected', bytes: st.size, title: `cost-meter 最近明细含已删会话（${found.length} 个）`, source: 'cost-meter 明细缓存', why: enabledIt ? '只过滤已删会话行，保留其他会话' : '适配默认关闭；在高级设置明确开启后才能处理', relatedIds: found, ...(enabledIt ? { op: { type: 'json-edit', edit: 'cost-meter-recent', rel, ids: found } } : {}) });
      } else {
        this._addFinding(findings, { id: 'adapter:cost-meter:cache:' + rel, group: 'residual', risk: enabledIt ? 'confirm' : 'protected', bytes: st.size, title: 'cost-meter 明细缓存含已删会话', source: 'cost-meter 明细缓存', why: enabledIt ? '整份明细缓存移入回收站，让 cost-meter 按需重算' : '适配默认关闭；在高级设置明确开启后才能处理', relatedIds: found, ...(enabledIt ? { op: { type: 'move', rel } } : {}) });
      }
    }
    const ctxDir = path.join(this.home, 'storages', 'dsh-context', 'overview-cache.v3');
    for (const entry of arrayFromDir(ctxDir)) {
      if (!entry.isFile() || !/^shard-.*\.json$/.test(entry.name)) continue;
      const abs = path.join(ctxDir, entry.name); let parsed; let st;
      try { st = fs.lstatSync(abs); if (st.size > 64 * 1024 * 1024) continue; parsed = JSON.parse(fs.readFileSync(abs, 'utf8')); } catch { notes.push(`dsh-context ${entry.name} 无法解析，已跳过`); continue; }
      if (!Array.isArray(parsed?.sessions)) { notes.push(`dsh-context ${entry.name} 格式不识别，已跳过`); continue; }
      const deadIds = new Set(); let hit = 0;
      for (const record of parsed.sessions) { const tokens = [...collectTokens(record, new Set())]; if (tokens.length > 0 && tokens.every((t) => isDead(t))) { hit += 1; for (const t of tokens) deadIds.add(t); } }
      if (hit === 0) continue;
      const rel = relativeToHome(this.home, abs); const en = enabled.dshContext;
      this._addFinding(findings, { id: 'adapter:dsh-context:' + rel, group: 'residual', risk: en ? 'safe' : 'protected', bytes: st.size, title: `dsh-context 概览缓存（${hit} 条已删会话记录）`, source: 'dsh-context 概览缓存', why: en ? '只移除已删会话的缓存记录，其他会话保留' : '适配已关闭；在高级设置开启后可处理', relatedIds: [...deadIds], ...(en ? { op: { type: 'json-edit', edit: 'dsh-context-shard', rel, ids: [...deadIds] } } : {}) });
    }
    const biliCandidates = [this.biliRoot, process.env.BILI_SESSIONS_DIR, path.join(this.home, 'storages', 'billion-context'), path.join(this.home, 'billion-context')].filter((p) => typeof p === 'string' && p.length > 0).map((p) => path.resolve(p)).filter((p, i, arr) => arr.indexOf(p) === i && isPathInside(this.home, p));
    for (const root of biliCandidates) {
      if (!fs.existsSync(root)) continue;
      for (const protocol of arrayFromDir(root)) {
        if (!protocol.isDirectory() || protocol.isSymbolicLink()) continue;
        for (const snap of arrayFromDir(path.join(root, protocol.name))) {
          if (!snap.isFile() || !snap.name.endsWith('.json')) continue;
          const abs = path.join(root, protocol.name, snap.name); let st; try { st = fs.lstatSync(abs); if (st.size > 64 * 1024 * 1024) continue; } catch { continue; }
          let id; try { const parsed = JSON.parse(fs.readFileSync(abs, 'utf8')); id = parsed?.id ?? parsed?.payload?.id; } catch { continue; }
          if (!isDead(id)) continue;
          const rel = relativeToHome(this.home, abs); const en = enabled.billionContext;
          this._addFinding(findings, { id: 'adapter:billion-context:snapshot:' + rel, group: 'residual', risk: en ? 'safe' : 'protected', bytes: st.size, title: 'billion-context 快照属于已删会话', source: 'billion-context 快照', why: en ? '快照 id 明确对应已删会话；移入回收站可恢复' : '适配已关闭；在高级设置开启后可处理', relatedIds: [id], ...(en ? { op: { type: 'move', rel } } : {}) });
        }
      }
      const dbPath = path.join(root, 'index.db');
      if (fs.existsSync(dbPath)) {
        const info = await inspectBiliIndex(dbPath);
        if (!info.ok) notes.push(`billion-context index.db 未识别，已跳过：${info.reason}`);
        else { const ids = (info.ids || []).filter(isDead); if (ids.length > 0) { const hits = await biliHits(dbPath, ids); if (hits.ok && hits.total > 0) { const rel = relativeToHome(this.home, dbPath); const en = enabled.billionContext; this._addFinding(findings, { id: 'adapter:billion-context:index', group: 'residual', risk: en ? 'confirm' : 'protected', bytes: info.bytes, title: `billion-context index.db 仍含已删会话（${hits.total} 行）`, source: 'billion-context index.db', why: en ? '只删已知 session 键表里属于已删会话的行，先备份整个数据库' : '适配已关闭；在高级设置开启后可处理', relatedIds: ids, ...(en ? { op: { type: 'bili-index', rel, ids } } : {}) }); } } }
      }
    }
    const bcRoot = path.join(cm, 'ledger.json.billion-context');
    for (const sub of ['groups', 'streams', 'calls']) {
      for (const entry of arrayFromDir(path.join(bcRoot, sub))) {
        if (!entry.isFile()) continue;
        const abs = path.join(bcRoot, sub, entry.name); let st; let text;
        try { st = fs.lstatSync(abs); if (st.size > 64 * 1024 * 1024) continue; text = fs.readFileSync(abs, 'utf8'); } catch { continue; }
        const ids = [...extractSessionIds(text)]; if (ids.length === 0 || !ids.every(isDead)) continue;
        const rel = relativeToHome(this.home, abs); const en = enabled.billionContext;
        this._addFinding(findings, { id: 'adapter:billion-context:ledger:' + rel, group: 'residual', risk: en ? 'safe' : 'protected', bytes: st.size, title: 'billion-context 快照分片属于已删会话', source: 'billion-context 分片', why: en ? '分片内所有会话 id 都已不存在' : '适配已关闭；在高级设置开启后可处理', relatedIds: ids, ...(en ? { op: { type: 'move', rel } } : {}) });
      }
    }
    const legacyRoots = [path.join(this.home, 'storages', 'archive-manager', 'projcache', 'sessions'), path.join(this.home, 'storages', 'archive-manager', 'projcache')];
    for (const root of legacyRoots) for (const entry of arrayFromDir(root)) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const id = entry.name.slice(0, -5); if (!isDead(id)) continue;
      const abs = path.join(root, entry.name); let st; try { st = fs.lstatSync(abs); } catch { continue; }
      const rel = relativeToHome(this.home, abs); const en = enabled.archiveProjcache;
      this._addFinding(findings, { id: 'adapter:archive-projcache:' + rel, group: 'residual', risk: en ? 'safe' : 'protected', bytes: st.size, title: 'archive-manager 旧 projcache 属于已删会话', source: 'archive-manager 旧 projcache', why: en ? '旧版缓存文件按会话 id 命名，可移入回收站' : '适配已关闭；在高级设置开启后可处理', relatedIds: [id], ...(en ? { op: { type: 'move', rel } } : {}) });
    }
  }

  publicReport(report) {
    if (!report) return null;
    const pub = report.findings.map((f) => ({ id: f.id, group: f.group, risk: f.risk, bytes: f.bytes, title: f.title, source: f.source, why: f.why }));
    const sum = (list) => list.reduce((n, f) => n + (f.bytes || 0), 0);
    const safe = pub.filter((f) => f.risk === 'safe'); const confirm = pub.filter((f) => f.risk === 'confirm'); const protectedItems = pub.filter((f) => f.risk === 'protected');
    return { version: 1, at: new Date(report.at).toISOString(), durationMs: report.durationMs, findings: pub, warnings: report.warnings, notes: report.notes, attachmentsBlocked: report.attachmentsBlocked, summary: { safeCount: safe.length, safeBytes: sum(safe), confirmCount: confirm.length, confirmBytes: sum(confirm), protectedCount: protectedItems.length, availableCount: safe.length + confirm.length, availableBytes: sum(safe) + sum(confirm), totalCount: pub.length, totalBytes: sum(pub) } };
  }

  _batchDir(batchId) {
    if (typeof batchId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,120}$/.test(batchId)) throw new Error('无效的批次 id');
    return resolveUnder(this.trashRoot(), batchId);
  }

  _readManifest(batchDir) {
    let raw;
    try { raw = fs.readFileSync(path.join(batchDir, 'manifest.json'), 'utf8'); }
    catch (error) { if (error && error.code === 'ENOENT') { const e = new Error('回收站批次的 manifest.json 缺失，无法读取该批次。'); e.code = 'BATCH_MANIFEST_MISSING'; throw e; } throw error; }
    try { return JSON.parse(raw); }
    catch { const e = new Error('回收站批次的 manifest.json 损坏，无法解析。'); e.code = 'BATCH_MANIFEST_INVALID'; throw e; }
  }
  _writeManifest(batchDir, manifest) { atomicWriteJson(path.join(batchDir, 'manifest.json'), manifest); }

  _toItem(finding) {
    const op = finding?.op; if (!op || finding.risk === 'protected') return null;
    const { type, ...rest } = op;
    const item = { id: finding.id, kind: type, group: finding.group, risk: finding.risk, title: finding.title, source: finding.source, why: finding.why, bytes: finding.bytes || 0, state: 'planned', ...rest };
    if (type === 'move') item.payloadRel = 'payload/' + item.rel;
    if (type === 'json-edit') item.backupRel = 'backup/' + item.rel;
    if (type === 'workspace-refs') { item.rel = item.rel || 'storages/workspace.json'; item.backupRel = 'backup/' + item.rel; }
    if (type === 'search-index' || type === 'bili-index') item.backupRel = 'backup/' + item.rel + '.sqlite';
    return item;
  }

  async _movePath(src, dest) {
    if (fs.existsSync(dest)) throw new Error('目标已存在，未覆盖：' + dest);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    try { fs.renameSync(src, dest); }
    catch (error) {
      if (error.code !== 'EXDEV') throw error;
      fs.cpSync(src, dest, { recursive: true, errorOnExist: true, force: false });
      const a = measureNoLinks(src); const b = measureNoLinks(dest);
      if (a.bytes !== b.bytes || a.files !== b.files) throw new Error('跨卷复制校验失败');
      removeTreeForce(src);
    }
  }

  _transformJson(edit, obj, ids) {
    const next = structuredClone(obj); const idSet = new Set(ids); let removed = 0;
    if (edit === 'cost-meter-ledger') {
      for (const bucket of Object.values(next.days || {})) if (Array.isArray(bucket?.sessions)) { const before = bucket.sessions.length; bucket.sessions = bucket.sessions.filter((row) => !idSet.has(row?.id ?? row?.sessionId)); removed += before - bucket.sessions.length; }
      if (Array.isArray(next.sessions)) { const before = next.sessions.length; next.sessions = next.sessions.filter((row) => !idSet.has(row?.id ?? row?.sessionId)); removed += before - next.sessions.length; }
      return { value: next, changed: removed > 0, removed };
    }
    if (edit === 'cost-meter-recent') {
      if (Array.isArray(next.sessions)) { const before = next.sessions.length; next.sessions = next.sessions.filter((row) => !idSet.has(row?.sessionId ?? row?.id)); removed = before - next.sessions.length; }
      return { value: next, changed: removed > 0, removed };
    }
    if (edit === 'dsh-context-shard') {
      if (!Array.isArray(next.sessions)) return { value: next, changed: false, removed: 0 };
      const before = next.sessions.length;
      next.sessions = next.sessions.filter((record) => { const tokens = [...collectTokens(record, new Set())]; return !(tokens.length > 0 && tokens.every((t) => idSet.has(t))); });
      removed = before - next.sessions.length;
      return { value: next, changed: removed > 0, removed };
    }
    throw new Error('未知的 JSON 编辑类型：' + edit);
  }

  _transformWorkspace(obj, ids) {
    const next = structuredClone(obj); const idSet = new Set(ids); let changed = false;
    for (const w of Object.values(next?.tables?.workspaces || {})) if (Array.isArray(w?.sessionIds)) { const before = w.sessionIds.length; w.sessionIds = w.sessionIds.filter((id) => !idSet.has(id)); if (w.sessionIds.length !== before) changed = true; }
    for (const key of ['archivedSessionIds', 'pinnedSessionIds']) if (Array.isArray(next?.global?.[key])) { const before = next.global[key].length; next.global[key] = next.global[key].filter((id) => !idSet.has(id)); if (next.global[key].length !== before) changed = true; }
    return { value: next, changed };
  }

  async _applyItemLocked(item, manifest, batchDir) {
    if (item.kind === 'move') {
      const src = resolveUnder(this.home, item.rel); assertNoLinks(this.home, src);
      if (!fs.existsSync(src)) return 'skipped';
      const dest = resolveUnder(batchDir, item.payloadRel);
      await this._movePath(src, dest);
      return 'applied';
    }
    if (item.kind === 'json-edit') {
      const src = resolveUnder(this.home, item.rel); assertNoLinks(this.home, src);
      const obj = JSON.parse(fs.readFileSync(src, 'utf8'));
      const backupAbs = resolveUnder(batchDir, item.backupRel); fs.mkdirSync(path.dirname(backupAbs), { recursive: true }); fs.copyFileSync(src, backupAbs);
      const result = this._transformJson(item.edit, obj, item.ids || []);
      if (!result.changed) { try { fs.rmSync(backupAbs, { force: true }); } catch {} item.backupRel = null; return 'skipped'; }
      atomicWriteJson(src, result.value); item.removed = result.removed; return 'applied';
    }
    if (item.kind === 'workspace-refs') {
      const src = resolveUnder(this.home, item.rel); assertNoLinks(this.home, src);
      const backupAbs = resolveUnder(batchDir, item.backupRel); fs.mkdirSync(path.dirname(backupAbs), { recursive: true }); fs.copyFileSync(src, backupAbs);
      const useWsService = this.workspaceService && typeof this.workspaceService.detach === 'function' && (typeof this.workspaceService.available !== 'function' || this.workspaceService.available());
      if (useWsService) await this.workspaceService.detach(item.ids || []);
      else { const obj = JSON.parse(fs.readFileSync(src, 'utf8')); const result = this._transformWorkspace(obj, item.ids || []); if (!result.changed) return 'skipped'; atomicWriteJson(src, result.value); }
      return 'applied';
    }
    if (item.kind === 'search-index') {
      const src = resolveUnder(this.home, item.rel); assertNoLinks(this.home, src);
      const backupAbs = resolveUnder(batchDir, item.backupRel); await backupSqlite(src, backupAbs);
      const n = await purgeSearchIndex(src, item.ids || []); item.removed = n; return n > 0 ? 'applied' : 'skipped';
    }
    if (item.kind === 'bili-index') {
      const src = resolveUnder(this.home, item.rel); assertNoLinks(this.home, src);
      const backupAbs = resolveUnder(batchDir, item.backupRel); await backupSqlite(src, backupAbs);
      const n = await purgeBiliIndex(src, item.ids || []); item.removed = n; return n > 0 ? 'applied' : 'skipped';
    }
    throw new Error('未知的清理类型：' + item.kind);
  }

  async _restoreItem(item, batchDir) {
    if (item.kind === 'abs-move') {
      const src = resolveUnder(batchDir, item.payloadRel); const dest = item.absPath;
      if (typeof dest !== 'string' || !path.isAbsolute(dest)) throw new Error('恢复目标路径无效');
      if (!fs.existsSync(src)) return;
      if (fs.existsSync(dest)) throw new Error('恢复目标已存在，未覆盖：' + dest);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      await this._movePath(src, dest); return;
    }
    if (item.kind === 'move') {
      const src = resolveUnder(batchDir, item.payloadRel); const dest = resolveUnder(this.home, item.rel);
      if (!fs.existsSync(src)) return;
      if (fs.existsSync(dest)) {
        // DSH may regenerate a derived cache (for example session_projcache) right after the session log is restored. Keep that fresh copy; never overwrite a primary session directory.
        if (item.group === 'residual') { item.restoredByExisting = true; return; }
        throw new Error('恢复目标已存在，未覆盖：' + item.rel);
      }
      assertNoLinks(this.home, path.dirname(dest)); fs.mkdirSync(path.dirname(dest), { recursive: true });
      await this._movePath(src, dest); return;
    }
    if (item.kind === 'json-edit') {
      if (!item.backupRel) return; const backupAbs = resolveUnder(batchDir, item.backupRel); if (!fs.existsSync(backupAbs)) return;
      const dest = resolveUnder(this.home, item.rel); assertNoLinks(this.home, dest); fs.mkdirSync(path.dirname(dest), { recursive: true }); atomicWriteFile(dest, fs.readFileSync(backupAbs)); return;
    }
    if (item.kind === 'workspace-refs') {
      const backupAbs = resolveUnder(batchDir, item.backupRel); const dest = resolveUnder(this.home, item.rel); assertNoLinks(this.home, dest);
      const useWsRestore = this.workspaceService && typeof this.workspaceService.restore === 'function' && (typeof this.workspaceService.available !== 'function' || this.workspaceService.available());
      if (useWsRestore) await this.workspaceService.restore(JSON.parse(fs.readFileSync(backupAbs, 'utf8')));
      else { fs.mkdirSync(path.dirname(dest), { recursive: true }); atomicWriteFile(dest, fs.readFileSync(backupAbs)); }
      return;
    }
    if (item.kind === 'search-index') { const src = resolveUnder(this.home, item.rel); const backupAbs = resolveUnder(batchDir, item.backupRel); await restoreSearchIndex(src, backupAbs, item.ids || []); return; }
    if (item.kind === 'bili-index') { const src = resolveUnder(this.home, item.rel); const backupAbs = resolveUnder(batchDir, item.backupRel); await restoreBiliIndex(src, backupAbs, item.ids || []); return; }
    throw new Error('未知的恢复类型：' + item.kind);
  }

  _restoreRank(item) { return item.kind === 'move' || item.kind === 'abs-move' ? 0 : item.kind === 'json-edit' ? 1 : item.kind === 'workspace-refs' ? 3 : 2; }

  async _applyFindingsLocked(findings, meta = {}) {
    const items = findings.map((f) => this._toItem(f)).filter(Boolean);
    if (items.length === 0) return { batchId: null, movedCount: 0, bytes: 0, skipped: 0 };
    if (items.some((i) => i.risk === 'protected')) throw new Error('受保护项不能清理');
    const batchId = uniqueBatchId(this.now()); const batchDir = resolveUnder(this.trashRoot(), batchId);
    fs.mkdirSync(batchDir, { recursive: true });
    const manifest = { format: 'session-tidy.batch', version: 1, batchId, createdAt: new Date(this.now()).toISOString(), reason: meta.reason || 'manual', trigger: meta.trigger || 'manual', status: 'applying', items, totals: { moved: 0, bytes: 0, skipped: 0 }, ...(meta.extra || {}) };
    if (meta.deletedSessionIds) manifest.deletedSessionIds = meta.deletedSessionIds;
    if (meta.primarySessionId) manifest.primarySessionId = meta.primarySessionId;
    this._writeManifest(batchDir, manifest);
    const applied = [];
    try {
      for (const item of manifest.items) {
        const outcome = await this._applyItemLocked(item, manifest, batchDir);
        item.state = outcome;
        if (outcome === 'applied') { applied.push(item); manifest.totals.moved += 1; manifest.totals.bytes += item.bytes || 0; }
        else manifest.totals.skipped += 1;
        this._writeManifest(batchDir, manifest);
      }
      manifest.status = 'complete'; manifest.completedAt = new Date(this.now()).toISOString();
      this._writeManifest(batchDir, manifest);
      this.audit({ type: 'batch-complete', batchId, reason: manifest.reason, moved: manifest.totals.moved, bytes: manifest.totals.bytes, items: manifest.items.filter((i) => i.state === 'applied').map((i) => ({ kind: i.kind, title: i.title, bytes: i.bytes, risk: i.risk })) });
      this.lastScan = null;
      return { batchId, movedCount: manifest.totals.moved, bytes: manifest.totals.bytes, skipped: manifest.totals.skipped, items: manifest.items.filter((i) => i.state === 'applied').map((i) => ({ title: i.title, bytes: i.bytes, kind: i.kind })) };
    } catch (error) {
      for (const item of [...applied].sort((a, b) => this._restoreRank(a) - this._restoreRank(b))) {
        try { await this._restoreItem(item, batchDir); item.state = 'rolled-back'; }
        catch (rollbackError) { item.state = 'rollback-failed'; item.error = String(rollbackError.message || rollbackError); (manifest.rollbackErrors ||= []).push({ id: item.id, error: item.error }); }
      }
      manifest.status = (manifest.rollbackErrors && manifest.rollbackErrors.length > 0) ? 'needs-review' : 'rolled-back';
      manifest.failedAt = new Date(this.now()).toISOString(); manifest.error = String(error.message || error);
      this._writeManifest(batchDir, manifest);
      this.audit({ type: 'batch-failed', batchId, reason: manifest.reason, error: manifest.error, rolledBack: manifest.status === 'rolled-back' });
      throw error;
    }
  }

  _narrowFindings(findings, targetIds) {
    const out = [];
    for (const f of findings) {
      if (f.group !== 'residual' || f.risk === 'protected' || !f.op) continue;
      if (!Array.isArray(f.relatedIds) || !f.relatedIds.some((id) => targetIds.has(id))) continue;
      if (Array.isArray(f.op.ids)) { const ids = f.op.ids.filter((id) => targetIds.has(id)); if (ids.length === 0) continue; out.push({ ...f, op: { ...f.op, ids } }); }
      else out.push(f);
    }
    return out;
  }

  async cleanSelected(ids) {
    const wanted = new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string'));
    if (wanted.size === 0) return { batchId: null, movedCount: 0, bytes: 0, skipped: 0 };
    return this.withWriteLock(async () => {
      const report = await this.scan();
      const selected = report.findings.filter((f) => wanted.has(f.id) && f.risk !== 'protected' && f.op);
      if (selected.length === 0) return { batchId: null, movedCount: 0, bytes: 0, skipped: wanted.size };
      const result = await this._applyFindingsLocked(selected, { reason: 'manual', trigger: 'panel' });
      return { ...result, skipped: (result.skipped || 0) + (wanted.size - selected.length) };
    });
  }

  async autoCleanRemoved(sessionId) {
    if (!isSessionId(sessionId)) return { skipped: true, reason: '无效的会话 id' };
    if (!this.readSettings().autoCleanAfterPurge) return { skipped: true, reason: '彻底删除后的自动清理已关闭' };
    return this.withWriteLock(async () => {
      const report = await this.scan({ skipOrphans: true, skipAttachments: true });
      if (report.storedIds.includes(sessionId)) return { skipped: true, reason: '会话仍存在，跳过清理' };
      const selected = this._narrowFindings(report.findings, new Set([sessionId]));
      if (selected.length === 0) return { batchId: null, movedCount: 0, bytes: 0, skipped: 0 };
      return this._applyFindingsLocked(selected, { reason: 'external-removed', trigger: 'api-session/removed', deletedSessionIds: [sessionId], primarySessionId: sessionId });
    });
  }

  async autoCleanOrphansNow() {
    if (!this.readSettings().autoCleanOrphans) return { batchId: null, movedCount: 0, bytes: 0, skipped: 0 };
    return this.withWriteLock(async () => {
      const report = await this.scan();
      const selected = report.findings.filter((f) => (f.group === 'orphanAttachments' || f.group === 'orphanSessions') && f.risk !== 'protected' && f.op);
      if (selected.length === 0) return { batchId: null, movedCount: 0, bytes: 0, skipped: 0 };
      return this._applyFindingsLocked(selected, { reason: 'auto-orphans', trigger: 'boot' });
    });
  }

  async _buildDeletePlan(id) {
    if (this.runningSession(id)) { const e = new Error('正在运行或仍处于活动状态的会话受保护，不能删除'); e.code = 'ACTIVE_SESSION'; throw e; }
    const report = await this.scan({ skipOrphans: true, skipAdapters: true });
    const base = report.records.find((r) => r.id === id && r.ok);
    if (!base) { const e = new Error(report.records.some((r) => r.id === id) ? '会话日志无法完整读取，拒绝删除' : '未找到该会话'); e.code = report.records.some((r) => r.id === id) ? 'LOGS_UNREADABLE' : 'NOT_FOUND'; throw e; }
    if (report.logErrors.length > 0) { const e = new Error('存在无法读取的会话日志，无法确认级联子代理范围（fail closed）'); e.code = 'LOGS_UNREADABLE'; throw e; }
    const closure = new Set([id]); let grew = true;
    while (grew) { grew = false; for (const rec of report.records) if (rec.ok && rec.parentId && closure.has(rec.parentId) && !closure.has(rec.id)) { closure.add(rec.id); grew = true; } }
    for (const cid of closure) if (this.runningSession(cid)) { const e = new Error('要删除的会话或其子代理正在运行，受保护'); e.code = 'ACTIVE_SESSION'; throw e; }
    const dirs = report.records.filter((r) => closure.has(r.id) && r.ok).map((r) => ({ id: r.id, dirRel: r.dirRel, bytes: r.bytes }));
    const future = await this.scan({ pretendDeletedIds: closure, skipOrphans: true, skipAttachments: true });
    const residual = this._narrowFindings(future.findings, closure);
    return { id, closure: [...closure], dirs, residual, dirBytes: dirs.reduce((n, d) => n + d.bytes, 0), residualBytes: residual.reduce((n, f) => n + (f.bytes || 0), 0) };
  }

  async getDeleteInfo(id) {
    try { const p = await this._buildDeletePlan(id); return { allowed: true, sessionId: id, sessionCount: p.closure.length, childCount: p.closure.length - 1, sessionBytes: p.dirBytes, residualCount: p.residual.length, residualBytes: p.residualBytes, totalBytes: p.dirBytes + p.residualBytes }; }
    catch (error) { return { allowed: false, sessionId: id, code: error.code || 'ERROR', message: String(error.message || error) }; }
  }

  _detachAfterDelete(ids) {
    if (typeof this.detachSession !== 'function') return [];
    const failed = [];
    for (const id of ids) {
      try { if (this.detachSession(id) === false) failed.push(id); }
      catch (error) { failed.push(id); this.logger?.warn?.(`session-tidy detach failed for ${id}: ${String(error?.message || error)}`); }
    }
    return failed;
  }
  async deleteSession(id, mode, options = {}) {
    if (mode !== 'trash' && mode !== 'purge') throw new Error('未知的删除方式');
    if (mode === 'purge' && options.confirm !== true) { const e = new Error('彻底删除需要明确二次确认'); e.code = 'CONFIRM_REQUIRED'; throw e; }
    return this.withWriteLock(async () => {
      const plan = await this._buildDeletePlan(id);
      const dirFindings = plan.dirs.map((d) => ({ id: 'delete-session:' + d.id, group: 'deletedSession', risk: 'safe', bytes: d.bytes, title: '会话日志 ' + d.id, source: '会话日志', why: '用户确认删除的会话目录', relatedIds: [d.id], op: { type: 'move', rel: d.dirRel } }));
      if (mode === 'trash') {
        const result = await this._applyFindingsLocked([...dirFindings, ...plan.residual], { reason: 'delete-session', trigger: 'session-menu', deletedSessionIds: plan.closure, primarySessionId: id });
        const detachFailures = this._detachAfterDelete(plan.closure);
        return { ...result, sessionCount: plan.closure.length, permanent: false, restorable: true, detachFailures };
      }
      const stage = path.join(this.stateDir(), 'purge-staging', uniqueBatchId(this.now()));
      fs.mkdirSync(stage, { recursive: true }); const moved = [];
      try { for (const d of plan.dirs) { const src = resolveUnder(this.home, d.dirRel); assertNoLinks(this.home, src); const dest = resolveUnder(stage, d.dirRel); fs.mkdirSync(path.dirname(dest), { recursive: true }); await this._movePath(src, dest); moved.push(d); } }
      catch (error) { for (const d of [...moved].reverse()) { try { const src = resolveUnder(stage, d.dirRel); const dest = resolveUnder(this.home, d.dirRel); fs.mkdirSync(path.dirname(dest), { recursive: true }); await this._movePath(src, dest); } catch {} } throw error; }
      try { removeTreeForce(stage); } catch (error) { throw new Error('彻底删除会话目录失败：' + String(error.message || error)); }
      let residualBatch = null; const settings = this.readSettings();
      if (settings.autoCleanAfterPurge && plan.residual.length > 0) residualBatch = await this._applyFindingsLocked(plan.residual, { reason: 'delete-purge', trigger: 'session-menu', deletedSessionIds: plan.closure, primarySessionId: id });
      this.audit({ type: 'session-purge', sessionIds: plan.closure, dirBytes: plan.dirBytes, residualBatchId: residualBatch?.batchId || null, residualBytes: residualBatch?.bytes || 0 });
      this.lastScan = null;
      const detachFailures = this._detachAfterDelete(plan.closure);
      return { permanent: true, restorable: false, sessionCount: plan.closure.length, deletedSessions: plan.closure, bytes: plan.dirBytes + (residualBatch?.bytes || 0), residualBatchId: residualBatch?.batchId || null, movedCount: residualBatch?.movedCount || 0, detachFailures };
    });
  }

  listTrash() {
    const batches = []; let totalBytes = 0; let totalItems = 0;
    for (const d of arrayFromDir(this.trashRoot())) {
      if (!d.isDirectory()) continue; const dir = path.join(this.trashRoot(), d.name); let m;
      try { m = this._readManifest(dir); } catch (error) {
        if (error.code !== 'BATCH_MANIFEST_MISSING' && error.code !== 'BATCH_MANIFEST_INVALID') continue;
        let measured = { bytes: 0, files: 0 };
        try { const x = measureNoLinks(dir); measured = { bytes: x.bytes, files: x.files }; } catch {}
        const st = fs.statSync(dir);
        batches.push({ batchId: d.name, createdAt: (st.birthtime || st.mtime).toISOString(), reason: 'damaged', trigger: 'damaged', status: 'damaged', itemCount: measured.files, bytes: measured.bytes, restorable: false, deletedSessionIds: null, primarySessionId: null, items: [], damaged: true, damage: error.code === 'BATCH_MANIFEST_MISSING' ? 'manifest-missing' : 'manifest-invalid' });
        totalBytes += measured.bytes; totalItems += measured.files; continue;
      }
      if (!m || m.format !== 'session-tidy.batch' || m.batchId !== d.name) continue;
      if (m.status === 'restored' || m.status === 'rolled-back') continue;
      const items = (m.items || []).filter((i) => i.state === 'applied');
      const bytes = items.reduce((n, i) => n + (i.bytes || 0), 0);
      totalBytes += bytes; totalItems += items.length;
      batches.push({ batchId: m.batchId, createdAt: m.createdAt, reason: m.reason, trigger: m.trigger, status: m.status, itemCount: items.length, bytes, restorable: m.status === 'complete' || m.status === 'restore-incomplete', deletedSessionIds: m.deletedSessionIds || null, primarySessionId: m.primarySessionId || null, items: items.map((i) => ({ title: i.title, source: i.source, why: i.why, bytes: i.bytes, risk: i.risk, kind: i.kind })) });
    }
    batches.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return { batches, totalBytes, totalItems };
  }

  _purgeBatchLocked(batchId) {
    const dir = this._batchDir(batchId); assertNoLinks(this.home, dir);
    if (!fs.existsSync(dir)) { const e = new Error('该回收站批次不存在或已删除。'); e.code = 'BATCH_NOT_FOUND'; throw e; }
    let m = null; let damaged = null;
    try { m = this._readManifest(dir); } catch (error) { if (error.code === 'BATCH_MANIFEST_MISSING' || error.code === 'BATCH_MANIFEST_INVALID') damaged = error.code; else throw error; }
    if (m && m.status === 'applying') throw new Error('批次仍在应用中，不能彻底删除');
    let bytes; let itemCount;
    if (m) { const items = (m.items || []).filter((i) => i.state === 'applied'); bytes = items.reduce((n, i) => n + (i.bytes || 0), 0); itemCount = items.length; }
    else { const measured = measureNoLinks(dir); bytes = measured.bytes; itemCount = measured.files; }
    removeTreeForce(dir);
    this.audit(damaged ? { type: 'batch-purged-damaged', batchId, bytes, itemCount, damage: damaged } : { type: 'batch-purged', batchId, bytes, itemCount });
    this.lastScan = null; return damaged ? { batchId, purged: true, bytes, itemCount, damaged: true } : { batchId, purged: true, bytes, itemCount };
  }

  async purgeBatch(batchId) { return this.withWriteLock(async () => this._purgeBatchLocked(batchId)); }

  async restoreBatch(batchId) {
    return this.withWriteLock(async () => {
      const dir = this._batchDir(batchId); assertNoLinks(this.home, dir); const m = this._readManifest(dir);
      if (m.status !== 'complete' && m.status !== 'restore-incomplete') throw new Error('这个批次当前不可恢复（' + m.status + '）');
      const order = (m.items || []).filter((i) => i.state === 'applied').sort((a, b) => this._restoreRank(a) - this._restoreRank(b));
      const errors = [];
      for (const item of order) {
        try { await this._restoreItem(item, dir); item.state = 'restored'; }
        catch (error) { errors.push({ id: item.id, error: String(error.message || error) }); }
        this._writeManifest(dir, m);
      }
      if (errors.length > 0) { m.status = 'restore-incomplete'; m.restoreErrors = errors; }
      else { m.status = 'restored'; m.restoredAt = new Date(this.now()).toISOString(); delete m.restoreErrors; }
      this._writeManifest(dir, m);
      this.audit({ type: 'batch-restore', batchId, restored: order.filter((i) => i.state === 'restored').length, errors: errors.length });
      this.lastScan = null;
      if (errors.length > 0) { const e = new Error('部分项目无法恢复：' + errors[0].error); e.code = 'RESTORE_PARTIAL'; e.errors = errors; throw e; }
      const restoredSessionIds = m.reason === 'delete-session' ? (m.primarySessionId ? [m.primarySessionId] : (Array.isArray(m.deletedSessionIds) ? m.deletedSessionIds.slice(0, 1) : [])) : [];
      return { batchId, restored: order.length, restoredSessionIds };
    });
  }

  _hasPartialEvidence(item, batchDir) {
    if (item.kind === 'move' || item.kind === 'abs-move') return Boolean(item.payloadRel) && fs.existsSync(resolveUnder(batchDir, item.payloadRel));
    if (item.kind === 'json-edit' || item.kind === 'workspace-refs' || item.kind === 'search-index' || item.kind === 'bili-index') return Boolean(item.backupRel) && fs.existsSync(resolveUnder(batchDir, item.backupRel));
    return false;
  }

  async recoverInterrupted() {
    return this.withWriteLock(async () => {
      let recovered = 0; const issues = [];
      for (const d of arrayFromDir(this.trashRoot())) {
        if (!d.isDirectory()) continue; const dir = path.join(this.trashRoot(), d.name); let m;
        try { m = this._readManifest(dir); } catch { continue; }
        if (m.status !== 'applying') continue;
        const errors = [];
        for (const item of [...(m.items || [])].reverse()) {
          if (item.state !== 'applied' && !(item.state === 'planned' && this._hasPartialEvidence(item, dir))) continue;
          try { await this._restoreItem(item, dir); item.state = 'rolled-back'; } catch (error) { errors.push({ id: item.id, error: String(error.message || error) }); item.state = 'rollback-failed'; }
        }
        m.status = errors.length > 0 ? 'needs-review' : 'rolled-back'; m.recoveredAt = new Date(this.now()).toISOString(); if (errors.length) m.recoveryErrors = errors;
        this._writeManifest(dir, m); recovered += 1; if (errors.length) issues.push({ batchId: m.batchId, errors });
        this.audit({ type: 'batch-recovered', batchId: m.batchId, status: m.status, errors: errors.length });
      }
      return { recovered, issues };
    });
  }

  diskScan() {
    const report = scanDisk({ home: this.home });
    this.lastDiskScan = report;
    return report;
  }

  async diskClean(ids) {
    const wanted = new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string'));
    if (wanted.size === 0) return { batchId: null, movedCount: 0, bytes: 0, skipped: 0 };
    return this.withWriteLock(async () => {
      const scan = this.lastDiskScan;
      if (!scan || !Array.isArray(scan.candidates)) { const e = new Error('请先扫描磁盘空间。'); e.code = 'DISK_SCAN_REQUIRED'; throw e; }
      const chosen = scan.candidates.filter((c) => wanted.has(c.id) && (c.risk === 'safe' || c.risk === 'confirm'));
      if (chosen.length === 0) return { batchId: null, movedCount: 0, bytes: 0, skipped: wanted.size };
      const batchId = uniqueBatchId(this.now()); const batchDir = resolveUnder(this.trashRoot(), batchId); fs.mkdirSync(batchDir, { recursive: true });
      const manifest = { format: 'session-tidy.batch', version: 1, batchId, createdAt: new Date(this.now()).toISOString(), reason: 'disk-cleanup', trigger: 'disk-panel', status: 'applying', items: [], totals: { moved: 0, bytes: 0, skipped: 0 } };
      this._writeManifest(batchDir, manifest);
      let index = 0; const failures = [];
      for (const c of chosen) {
        index += 1;
        const item = { id: c.id, kind: 'abs-move', group: 'diskCleanup', risk: c.risk, title: c.title, source: c.source, why: c.why, bytes: c.bytes, state: 'planned', absPath: c.path, payloadRel: 'payload/' + index, category: c.category };
        try {
          const st = fs.lstatSync(c.path); if (st.isSymbolicLink()) throw new Error('符号链接，已拒绝');
          const state = { deadline: Date.now() + 3000, partial: false, files: 0, warnings: [] };
          const m = measureDiskTree(c.path, state);
          if (state.partial || m.bytes !== c.bytes || m.files !== c.files) throw new Error('文件内容已变化，请重新扫描');
          await this._movePath(c.path, resolveUnder(batchDir, item.payloadRel));
          item.state = 'applied'; manifest.totals.moved += 1; manifest.totals.bytes += c.bytes;
        } catch (error) { item.state = 'skipped'; item.error = String(error.message || error); manifest.totals.skipped += 1; failures.push({ id: c.id, title: c.title, error: item.error }); }
        manifest.items.push(item); this._writeManifest(batchDir, manifest);
      }
      manifest.status = 'complete'; manifest.completedAt = new Date(this.now()).toISOString(); this._writeManifest(batchDir, manifest);
      this.audit({ type: 'batch-complete', batchId, reason: 'disk-cleanup', moved: manifest.totals.moved, bytes: manifest.totals.bytes, items: manifest.items.filter((i) => i.state === 'applied').map((i) => ({ kind: i.kind, title: i.title, bytes: i.bytes, risk: i.risk })) });
      this.lastDiskScan = null;
      const movedItems = manifest.items.filter((i) => i.state === 'applied').map((i) => ({ id: i.id, title: i.title, bytes: i.bytes, path: i.absPath }));
      if (manifest.totals.moved === 0) { removeTreeForce(batchDir); return { batchId: null, movedCount: 0, bytes: 0, skipped: manifest.totals.skipped, failures, movedItems }; }
      return { batchId, movedCount: manifest.totals.moved, bytes: manifest.totals.bytes, skipped: manifest.totals.skipped, failures, movedItems };
    });
  }

  async purgeExpired() {
    return this.withWriteLock(async () => {
      const settings = this.readSettings(); if (!settings.autoPurgeExpiredTrash) return { purged: 0, batchIds: [] };
      const cutoff = this.now() - settings.trashRetentionDays * 86400000; const out = [];
      for (const b of this.listTrash().batches) { if (b.status !== 'complete') continue; const t = Date.parse(b.createdAt); if (Number.isFinite(t) && t <= cutoff) { await this._purgeBatchLocked(b.batchId); out.push(b.batchId); } }
      return { purged: out.length, batchIds: out };
    });
  }

}
