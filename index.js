import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { TidyEngine, normalizeSettings, DEFAULT_SETTINGS } from './lib/engine.js';

export const name = 'dsh-session-tidy-recovery';
export const inject = [];

const ROUTE = '/api/session-tidy';
const EXTERNAL_DELETE_PACKAGES = ['@michengai/dsh-archive-manager', '@xrn1997/dsh-session-delete', 'dsh-session-trash'];

function resolveSearchDbPath(ctx) {
  const cfg = ctx.get('config');
  if (cfg && typeof cfg.resolveConfigByPackage === 'function') {
    try { const c = cfg.resolveConfigByPackage('@deepseek-ai/dsh-session-query-sqlite'); const p = c?.path ?? (typeof c?.get === 'function' ? c.get('path') : undefined); if (typeof p === 'string' && p.length > 0) return p; } catch {}
  }
  const q = ctx.get('sessionQuery'); const p = q?.config?.path ?? q?.path; return typeof p === 'string' && p.length > 0 ? p : null;
}

function externalDeleteActive(ctx) {
  const cfg = ctx.get('config'); if (!cfg || typeof cfg.resolveConfigByPackage !== 'function') return false;
  for (const pkg of EXTERNAL_DELETE_PACKAGES) { try { if (cfg.resolveConfigByPackage(pkg) !== undefined) return true; } catch {} }
  return false;
}

function isSessionRunning(ctx, id) {
  const agents = ctx.get('agents');
  const hasLiveSession = Boolean(ctx.get('sessions')?.get?.(id));
  if (agents && typeof agents.get === 'function') {
    let agent; try { agent = agents.get(id); } catch { return true; }
    if (!agent) return hasLiveSession;
    if (agent.status !== 'idle') return true;
    try { if ((agent.inbox?.nextTurn?.length || 0) > 0 || (agent.inbox?.nextStep?.length || 0) > 0) return true; } catch { return true; }
    return false;
  }
  return hasLiveSession;
}

/** Remove an idle live session from the in-memory registries after its files are gone. */
function detachLiveSession(ctx, id, logger) {
  let ok = true;
  for (const key of ['sessions', 'agents']) {
    try {
      const svc = ctx.get(key); if (!svc) continue;
      const entry = svc.store?.get?.(id); if (entry === undefined) continue;
      if (typeof svc.detachEntered !== 'function') { ok = false; logger?.warn?.(`session-tidy: ${key} has no detachEntered; cannot detach ${id}`); continue; }
      svc.detachEntered(entry);
    } catch (error) { ok = false; logger?.warn?.(`session-tidy: detach ${key} failed for ${id}: ${String(error?.message || error)}`); }
  }
  return ok;
}
function makeWorkspaceService(ctx) {
  return {
    available() { return Boolean(ctx.get('workspaceRegistry')); },
    async detach(ids) {
      const reg = ctx.get('workspaceRegistry'); if (!reg || typeof reg.list !== 'function') throw new Error('workspaceRegistry unavailable');
      const set = new Set(ids || []);
      for (const w of reg.list()) {
        const current = Array.isArray(w.sessionIds) ? [...w.sessionIds] : [];
        for (const id of current) if (set.has(id) && typeof w.detachSession === 'function') await w.detachSession(id);
      }
      for (const id of set) {
        if (typeof reg.unarchiveSession === 'function') await reg.unarchiveSession(id);
        if (typeof reg.unpinSession === 'function') await reg.unpinSession(id);
      }
    },
    async restore(backup) {
      const reg = ctx.get('workspaceRegistry'); if (!reg || typeof reg.list !== 'function') throw new Error('workspaceRegistry unavailable');
      const tables = backup?.tables?.workspaces || {};
      for (const [wsId, bw] of Object.entries(tables)) {
        const current = reg.list().find((w) => w.id === wsId); if (!current) continue;
        const wanted = Array.isArray(bw?.sessionIds) ? bw.sessionIds : [];
        for (let i = 0; i < wanted.length; i += 1) {
          const id = wanted[i];
          if (current.sessionIds.includes(id)) continue;
          if (typeof current.attachSession === 'function') await current.attachSession(id);
          const after = reg.list().find((w) => w.id === wsId); if (!after) continue;
          const anchor = wanted.slice(i + 1).find((x) => after.sessionIds.includes(x));
          if (typeof after.insertSessionBefore === 'function') { try { await after.insertSessionBefore(id, anchor); } catch {} }
        }
      }
      const snap = engine.readWorkspaceSnapshot();
      const backupArchived = new Set(Array.isArray(backup?.global?.archivedSessionIds) ? backup.global.archivedSessionIds : []);
      const backupPinned = new Set(Array.isArray(backup?.global?.pinnedSessionIds) ? backup.global.pinnedSessionIds : []);
      for (const id of backupArchived) if (!snap.archivedIds.has(id) && typeof reg.archiveSession === 'function') await reg.archiveSession(id);
      for (const id of snap.archivedIds) if (!backupArchived.has(id) && typeof reg.unarchiveSession === 'function') await reg.unarchiveSession(id);
      for (const id of backupPinned) if (!snap.pinnedIds.has(id) && typeof reg.pinSession === 'function') await reg.pinSession(id);
      for (const id of snap.pinnedIds) if (!backupPinned.has(id) && typeof reg.unpinSession === 'function') await reg.unpinSession(id);
    },
  };
}


export function apply(ctx) {
  const home = path.resolve(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'));
  const logger = ctx.logger || console;
  let engine;
  const workspaceService = makeWorkspaceService(ctx);
  const searchDbPath = resolveSearchDbPath(ctx);
  engine = new TidyEngine({ home, workspaceService, searchDbPath, logger, activeSession: (id) => Boolean(ctx.get('sessions')?.get?.(id) || ctx.get('agents')?.get?.(id)), runningSession: (id) => isSessionRunning(ctx, id), detachSession: (id) => detachLiveSession(ctx, id, logger), sessionPersistence: ctx.get('sessionPersistence') });

  let scanState = { status: 'idle', percent: 0, message: '' };
  let diskReport = null; let diskError = null; let diskBusy = false; let diskLastCleanup = null;
  let scanError = null; let scanAbort = null; let scanRunId = null; let scanTask = null;
  let bootState = { done: false, badge: 0, at: null, error: null };
  let bootTimer = null; let purgeTimer = null; let removedTimer = null;
  const pendingRemoved = new Set(); const recentRemoved = new Map();

  function stateSnapshot() {
    const scan = engine.lastScan ? { ...engine.publicReport(engine.lastScan), runId: scanRunId } : null;
    return { settings: engine.readSettings(), scan, scanState: { ...scanState }, scanError, trash: engine.listTrash(), busy: Boolean(engine._writing) || scanState.status === 'scanning' || diskBusy, boot: { ...bootState }, externalDeleteActive: externalDeleteActive(ctx), trashPathLabel: '$DSH_HOME/storages/session-tidy/trash/', searchIndexConfigured: Boolean(searchDbPath), diskScan: diskReport, diskBusy, diskError, diskLastCleanup };
  }

  async function runScan(opts = {}) {
    if (scanState.status === 'scanning') return;
    scanError = null; scanState = { status: 'scanning', percent: 0, message: '准备体检…' }; scanAbort = new AbortController();
    try {
      const report = await engine.scan({ signal: scanAbort.signal, onProgress: (p) => { scanState = { status: 'scanning', percent: p.percent, message: p.message }; } });
      scanRunId = crypto.randomUUID(); scanState = { status: 'idle', percent: 100, message: '体检完成' };
      bootState.badge = engine.publicReport(report)?.summary.availableCount || 0;
      if (opts.onDone) opts.onDone(report);
    } catch (error) {
      if (error.code === 'SCAN_CANCELLED') scanState = { status: 'idle', percent: 0, message: '已取消' };
      else { scanError = String(error.message || error); scanState = { status: 'idle', percent: 0, message: '' }; logger.warn?.('session-tidy scan failed: ' + scanError); }
    } finally { scanAbort = null; scanTask = null; }
  }

  function startScan() { if (scanState.status === 'scanning') return; scanTask = runScan(); void scanTask; }
  function cancelScan() { try { scanAbort?.abort(); } catch {} }

  async function runBoot() {
    bootTimer = null;
    try { await engine.recoverInterrupted(); } catch (error) { logger.warn?.('session-tidy recovery failed: ' + String(error.message || error)); }
    try {
      const report = await engine.scan(); const pub = engine.publicReport(report);
      scanRunId = crypto.randomUUID();
      bootState = { done: true, badge: pub?.summary.availableCount || 0, at: new Date().toISOString(), error: null };
      const settings = engine.readSettings();
      if (settings.autoCleanOrphans) { try { const res = await engine.autoCleanOrphansNow(); if (res?.movedCount) logger.info?.('session-tidy auto-clean orphans: ' + res.movedCount); const again = await engine.scan(); scanRunId = crypto.randomUUID(); bootState.badge = engine.publicReport(again)?.summary.availableCount || 0; } catch (error) { logger.warn?.('session-tidy auto-clean orphans failed: ' + String(error.message || error)); } }
      if (settings.autoPurgeExpiredTrash) { try { const purged = await engine.purgeExpired(); if (purged.purged) logger.info?.('session-tidy auto-purged: ' + purged.purged); } catch (error) { logger.warn?.('session-tidy auto-purge failed: ' + String(error.message || error)); } }
    } catch (error) { bootState = { done: true, badge: 0, at: new Date().toISOString(), error: String(error.message || error) }; logger.warn?.('session-tidy boot reconcile failed: ' + bootState.error); }
  }

  function scheduleBoot() {
    if (bootTimer) { clearTimeout(bootTimer); bootTimer = null; }
    let delay = 6000; try { delay = engine.readSettings().bootDelayMs; } catch {}
    bootTimer = setTimeout(() => { void runBoot(); }, delay); if (typeof bootTimer.unref === 'function') bootTimer.unref();
  }

  async function processRemoved(ids) {
    for (const id of ids) {
      const prev = recentRemoved.get(id); const now = Date.now();
      if (prev && now - prev < 5000) continue; recentRemoved.set(id, now);
      try { const res = await engine.autoCleanRemoved(id); if (res?.movedCount) logger.info?.(`session-tidy external-removed cleanup ${id}: ${res.movedCount} item(s)`); if (res?.movedCount) bootState.badge = 0; }
      catch (error) { if (error.code === 'BUSY') { const t = setTimeout(() => { void engine.autoCleanRemoved(id).catch((e) => logger.warn?.('session-tidy retry failed: ' + String(e.message || e))); }, 1200); if (typeof t.unref === 'function') t.unref(); } else logger.warn?.('session-tidy external cleanup failed: ' + String(error.message || error)); }
    }
    if (recentRemoved.size > 64) for (const [id, at] of recentRemoved) if (Date.now() - at > 60000) recentRemoved.delete(id);
  }

  function scheduleRemoved(sessionId) {
    if (typeof sessionId !== 'string') return; pendingRemoved.add(sessionId);
    if (removedTimer) clearTimeout(removedTimer);
    removedTimer = setTimeout(() => { removedTimer = null; const ids = [...pendingRemoved]; pendingRemoved.clear(); void processRemoved(ids); }, 650);
    if (typeof removedTimer.unref === 'function') removedTimer.unref();
  }

  const offRemoved = ctx.on?.('api-session/removed', (sessionId) => scheduleRemoved(sessionId));
  ctx.effect(() => () => { if (typeof offRemoved === 'function') { try { offRemoved(); } catch {} } if (bootTimer) clearTimeout(bootTimer); if (removedTimer) clearTimeout(removedTimer); if (purgeTimer) clearInterval(purgeTimer); try { scanAbort?.abort(); } catch {} }, 'session-tidy: timers and events');
  scheduleBoot();
  purgeTimer = setInterval(() => { if (engine.readSettings().autoPurgeExpiredTrash) void engine.purgeExpired().catch((e) => logger.warn?.('session-tidy periodic purge failed: ' + String(e.message || e))); }, 6 * 60 * 60 * 1000);
  if (typeof purgeTimer.unref === 'function') purgeTimer.unref();

  function jsonResponse(value, status = 200) { return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' } }); }
  function sameOrigin(request) {
    const site = request.headers.get('sec-fetch-site'); if (site === 'same-origin') return true; if (site === 'same-site' || site === 'cross-site') return false;
    const host = request.headers.get('host'); if (!host) return true;
    for (const name of ['origin', 'referer']) { const value = request.headers.get(name); if (!value) continue; try { const u = new URL(value); if (u.protocol === 'dsh-app:') continue; if (u.protocol !== 'http:' && u.protocol !== 'https:') return false; if (u.host !== host) return false; } catch { return false; } }
    return true;
  }

  async function reattachRestoredSessions(result) {
    const ids = Array.isArray(result?.restoredSessionIds) ? result.restoredSessionIds : [];
    if (ids.length === 0) return result;
    const controller = ctx.get('sessionController'); const failures = [];
    for (const id of ids) {
      try {
        if (!controller || typeof controller.resolveAgent !== 'function') { failures.push(id); continue; }
        const out = await controller.resolveAgent(id);
        if (out && out.error) failures.push(id);
      } catch (error) { failures.push(id); logger.warn?.(`session-tidy: reattach restored session failed for ${id}: ${String(error?.message || error)}`); }
    }
    return { ...result, reattachFailures: failures };
  }
  async function handleRequest(request) {
    if (request.method !== 'POST') return jsonResponse({ ok: false, error: { code: 'METHOD', message: '仅支持 POST' } }, 405);
    if (!sameOrigin(request)) return jsonResponse({ ok: false, error: { code: 'ORIGIN', message: '来源校验失败' } }, 403);
    const declared = Number(request.headers.get('content-length')); if (Number.isFinite(declared) && declared > 1024 * 1024) return jsonResponse({ ok: false, error: { code: 'TOO_LARGE', message: '请求体过大' } }, 413);
    let body; try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: { code: 'BAD_JSON', message: '请求体不是合法 JSON' } }, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return jsonResponse({ ok: false, error: { code: 'BAD_BODY', message: '请求体需为 JSON 对象' } }, 400);
    try {
      const action = body.action;
      if (action === 'state') return jsonResponse({ ok: true, state: stateSnapshot() });
      if (action === 'scan') { startScan(); return jsonResponse({ ok: true, state: stateSnapshot() }); }
      if (action === 'cancel') { cancelScan(); return jsonResponse({ ok: true, state: stateSnapshot() }); }
      if (action === 'clean') { const result = await engine.cleanSelected(body.ids); bootState.badge = 0; return jsonResponse({ ok: true, result, state: stateSnapshot() }); }
      if (action === 'restore') { const result = await reattachRestoredSessions(await engine.restoreBatch(String(body.batchId || ''))); bootState.badge = 0; return jsonResponse({ ok: true, result, state: stateSnapshot() }); }
      if (action === 'purge') { if (body.confirm !== true) return jsonResponse({ ok: false, error: { code: 'CONFIRM_REQUIRED', message: '彻底删除需要二次确认' } }); const result = await engine.purgeBatch(String(body.batchId || '')); bootState.badge = 0; return jsonResponse({ ok: true, result, state: stateSnapshot() }); }
      if (action === 'sessionInfo') { const info = await engine.getDeleteInfo(String(body.sessionId || '')); return jsonResponse({ ok: true, info }); }
      if (action === 'sessionDelete') { const result = await engine.deleteSession(String(body.sessionId || ''), body.mode === 'purge' ? 'purge' : 'trash', { confirm: body.confirm === true }); bootState.badge = 0; return jsonResponse({ ok: true, result, state: stateSnapshot() }); }
      if (action === 'diskScan') { if (diskBusy) return jsonResponse({ ok: false, error: { code: 'BUSY', message: '正在扫描磁盘空间…' } }, 409); diskBusy = true; diskError = null; try { diskReport = engine.diskScan(); } catch (error) { diskError = String(error.message || error); return jsonResponse({ ok: false, error: { code: 'DISK_SCAN_FAILED', message: diskError }, state: stateSnapshot() }, 500); } finally { diskBusy = false; } return jsonResponse({ ok: true, state: stateSnapshot() }); }
      if (action === 'diskClean') { if (body.confirm !== true) return jsonResponse({ ok: false, error: { code: 'CONFIRM_REQUIRED', message: '移入回收站需要确认' } }); const result = await engine.diskClean(body.ids); diskReport = engine.lastDiskScan; diskLastCleanup = { at: new Date().toISOString(), ...result }; return jsonResponse({ ok: true, result, state: stateSnapshot() }); }
      if (action === 'diskReveal') {
        const target = String(body.path || '');
        const allowed = [...(diskReport?.candidates || []), ...(diskReport?.largeFiles || []), ...(diskReport?.appUsage || [])].some((x) => x.path === target);
        if (!allowed) return jsonResponse({ ok: false, error: { code: 'PATH_NOT_IN_SCAN', message: '该路径不在当前扫描结果中' } }, 400);
        if (process.platform !== 'win32') return jsonResponse({ ok: false, error: { code: 'UNSUPPORTED', message: '仅支持 Windows 打开位置' } }, 400);
        const { spawn } = await import('node:child_process');
        const child = spawn('explorer.exe', ['/select,', target], { detached: true, stdio: 'ignore', windowsHide: false }); child.unref();
        return jsonResponse({ ok: true });
      }
      if (action === 'saveSettings') { const settings = await engine.saveSettings(body.patch || {}); engine.lastScan = null; scanRunId = null; bootState.badge = 0; return jsonResponse({ ok: true, settings, state: stateSnapshot() }); }
      return jsonResponse({ ok: false, error: { code: 'UNKNOWN_ACTION', message: '未知操作' } }, 400);
    } catch (error) { return jsonResponse({ ok: false, error: { code: error.code || 'ERROR', message: String(error.message || error), ...(error.errors ? { errors: error.errors } : {}) } }); }
  }

  const registerRoutes = (hostCtx) => {
    try {
      const connection = hostCtx.get('connection');
      if (!connection || !connection.fetch || typeof connection.fetch.register !== 'function') { console.warn('[dsh-session-tidy-recovery] connection.fetch unavailable'); return; }
      hostCtx.effect(() => { const dispose = connection.fetch.register({ path: ROUTE, methods: ['POST'], requestBody: 'buffered', fetch: handleRequest }); console.info('[dsh-session-tidy-recovery] route registered: ' + ROUTE); return () => { try { const p = dispose?.(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch {} }; }, 'session-tidy: /api route');
    } catch (error) { console.warn('[dsh-session-tidy-recovery] route unavailable: ' + String(error.message || error)); }
  };
  if (typeof ctx.inject === 'function') ctx.inject(['connection'], (child) => registerRoutes(child)); else registerRoutes(ctx);

  const refreshSearchDbPath = (hostCtx) => { try { const p = resolveSearchDbPath(hostCtx); if (p) engine.searchDbPath = p; } catch {} };
  if (typeof ctx.inject === 'function') ctx.inject(['config'], (child) => { try { refreshSearchDbPath(child); } catch {} });
  refreshSearchDbPath(ctx);

  ctx.inject?.(['tools'], (child) => {
    try {
      child.effect(() => {
        const tools = child.get('tools'); if (!tools || typeof tools.register !== 'function') return () => {};
        const dispose = tools.register({
          name: 'session_tidy_scan',
          description: '只读体检 DSH 会话残留、孤儿附件、孤儿会话与可恢复回收站；不会移动或删除任何文件。',
          parameters: { type: 'object', properties: {}, additionalProperties: false },
          output: { schema: { type: 'object', properties: { ok: { type: 'boolean' }, summary: { type: 'object' }, findings: { type: 'array' } }, required: ['ok', 'summary', 'findings'], additionalProperties: true }, render: (_args, value) => [{ type: 'text', text: value.ok ? `体检完成：${value.summary.availableCount} 项可清理，${value.summary.availableBytes} 字节；共 ${value.findings.length} 条候选。` : '体检失败：' + value.error }] },
          async execute() { try { const report = await engine.scan(); const pub = engine.publicReport(report); return { ok: true, summary: pub.summary, findings: pub.findings.slice(0, 80).map((f) => ({ id: f.id, group: f.group, risk: f.risk, bytes: f.bytes, title: f.title, source: f.source, why: f.why })) }; } catch (error) { return { ok: false, error: String(error.message || error), summary: {}, findings: [] }; } },
        }); return () => { try { const p = dispose?.(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch {} };
      }, 'session-tidy: read-only scan tool');
    } catch (error) { logger.warn?.('session-tidy tool unavailable: ' + String(error.message || error)); }
  });

  console.info(`[dsh-session-tidy-recovery] ready (home=${home}, searchIndex=${engine.searchDbPath || 'pending'})`);
  return () => { try { if (bootTimer) clearTimeout(bootTimer); if (removedTimer) clearTimeout(removedTimer); if (purgeTimer) clearInterval(purgeTimer); } catch {} };
}
