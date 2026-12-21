import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { apply } from '../index.js';
import { makeHome, rmHome, newId, shaFor, attachment, writeProjectionCache } from './helpers.mjs';

function mockContext() {
  const effects = []; const handlers = new Map(); const tools = []; const routes = [];
  const services = {
    connection: { fetch: { register(route) { routes.push(route); return () => {}; } } },
    tools: { register(tool) { tools.push(tool); return () => {}; } },
    sessions: { get() { return undefined; } }, agents: { get() { return undefined; } },
    config: { resolveConfigByPackage() { return undefined; } },
  };
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    effect(fn) { const d = fn(); if (typeof d === 'function') effects.push(d); return d; },
    on(name, fn) { handlers.set(name, fn); return () => handlers.delete(name); },
    get(name) { return services[name]; },
    inject(deps, cb) { if (deps.every((d) => services[d])) cb({ effect: ctx.effect, get: ctx.get }); },
  };
  return { ctx, effects, handlers, tools, routes, dispose() { for (const fn of effects.splice(0)) { try { fn(); } catch {} } } };
}

const request = (action, extra = {}) => new Request('http://localhost/api/session-tidy', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
async function waitFor(fn, ms = 3000) { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } return undefined; }

test('index.js: route, read-only tool, clean/restore, and external api-session/removed pipeline', async () => {
  const home = makeHome(); const oldHome = process.env.DSH_HOME; process.env.DSH_HOME = home;
  const mock = mockContext(); let cleanup;
  try {
    const orphan = shaFor('route-orphan'); const orphanFile = attachment(home, orphan);
    cleanup = apply(mock.ctx);
    assert.equal(mock.routes.length, 1); assert.equal(mock.routes[0].path, '/api/session-tidy'); assert.equal(mock.routes[0].methods[0], 'POST');
    assert.equal(mock.tools.length, 1); assert.equal(mock.tools[0].name, 'session_tidy_scan');
    const route = mock.routes[0];
    let res = await route.fetch(request('state')); let payload = await res.json(); assert.equal(payload.ok, true); assert.equal(payload.state.settings.adapters.costMeter, false); assert.equal(payload.state.trash.totalBytes, 0);
    res = await route.fetch(request('scan')); payload = await res.json(); assert.equal(payload.ok, true);
    const scanned = await waitFor(async () => { const p = await (await route.fetch(request('state'))).json(); return p.state.scan; });
    assert.ok(scanned); const orphanFinding = scanned.findings.find((f) => f.id.includes(orphan)); assert.ok(orphanFinding); assert.equal(orphanFinding.risk, 'safe');
    const toolResult = await mock.tools[0].execute({}); assert.equal(toolResult.ok, true); assert.equal(toolResult.summary.availableCount, 1);
    res = await route.fetch(request('clean', { ids: [orphanFinding.id] })); payload = await res.json(); assert.equal(payload.ok, true); assert.equal(payload.result.movedCount, 1); assert.equal(fs.existsSync(orphanFile), false);
    assert.equal(payload.state.trash.batches.length, 1); const batchId = payload.result.batchId;
    res = await route.fetch(request('purge', { batchId })); payload = await res.json(); assert.equal(payload.ok, false); assert.equal(payload.error.code, 'CONFIRM_REQUIRED');
    res = await route.fetch(request('restore', { batchId })); payload = await res.json(); assert.equal(payload.ok, true); assert.equal(fs.existsSync(orphanFile), true);
    const dead = newId(); writeProjectionCache(home, dead); const handler = mock.handlers.get('api-session/removed'); assert.equal(typeof handler, 'function');
    handler(dead);
    const cleaned = await waitFor(async () => { const dir = path.join(home, 'storages', 'session-tidy', 'trash'); const ids = fs.existsSync(dir) ? fs.readdirSync(dir) : []; for (const id of ids) { try { const m = JSON.parse(fs.readFileSync(path.join(dir, id, 'manifest.json'), 'utf8')); if (m.status === 'complete' && m.reason === 'external-removed') return m; } catch {} } return null; }, 4000);
    assert.ok(cleaned); assert.equal(fs.existsSync(path.join(home, 'storages', 'session_projcache', 'sessions', dead + '.json')), false);
    assert.ok(cleaned.items.some((i) => i.title.includes('投影缓存')));
  } finally {
    try { cleanup?.(); } catch {} mock.dispose();
    if (oldHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = oldHome;
    rmHome(home);
  }
});
