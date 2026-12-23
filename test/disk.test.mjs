import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanDisk } from '../lib/disk.js';
import { TidyEngine } from '../lib/engine.js';

function mkroot() { return fs.mkdtempSync(path.join(os.tmpdir(), 'session-tidy-disk-test-')); }
function rmroot(root) { try { fs.rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 50 }); } catch {} }

test('disk scan is read-only, whitelisted, classifies caches and large-file hints', () => {
  const root = mkroot();
  try {
    const home = path.join(root, 'home'); fs.mkdirSync(home);
    const local = path.join(home, 'AppData', 'Local'); const roaming = path.join(home, 'AppData', 'Roaming');
    const env = { LOCALAPPDATA: local, APPDATA: roaming };
    const tempDir = path.join(root, 'tmp'); fs.mkdirSync(tempDir);
    const oldTmp = path.join(tempDir, 'old.tmp'); fs.writeFileSync(oldTmp, 'old-temp-file');
    const oldDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000); fs.utimesSync(oldTmp, oldDate, oldDate);
    const newTmp = path.join(tempDir, 'new.tmp'); fs.writeFileSync(newTmp, 'new-temp-file');
    const npm = path.join(local, 'npm-cache', 'cache.bin'); fs.mkdirSync(path.dirname(npm), { recursive: true }); fs.writeFileSync(npm, 'npm-cache-data');
    const chrome = path.join(local, 'Google', 'Chrome', 'User Data', 'Default', 'Cache', 'c.bin'); fs.mkdirSync(path.dirname(chrome), { recursive: true }); fs.writeFileSync(chrome, 'chrome-cache');
    const downloads = path.join(home, 'Downloads'); fs.mkdirSync(downloads); const big = path.join(downloads, 'big.iso'); fs.writeFileSync(big, ''); fs.truncateSync(big, 101 * 1024 * 1024);

    const beforeNpm = fs.statSync(npm).mtimeMs;
    const report = scanDisk({ homeDir: home, tempDir, env, budgetMs: 15000 });
    assert.equal(fs.existsSync(npm), true); assert.equal(fs.statSync(npm).mtimeMs, beforeNpm);
    assert.ok(Array.isArray(report.drives));
    const byPath = new Map(report.candidates.map((c) => [c.path.toLowerCase(), c]));
    assert.equal(byPath.has(oldTmp.toLowerCase()), true);
    assert.equal(byPath.has(newTmp.toLowerCase()), false);
    assert.equal(byPath.get(path.dirname(npm).toLowerCase()).risk, 'safe');
    assert.equal(byPath.get(path.dirname(chrome).toLowerCase()).risk, 'confirm');
    assert.ok(report.summary.safeCount >= 1); assert.ok(report.summary.confirmCount >= 1);
    assert.equal(report.largeFiles.some((f) => f.title === 'big.iso' && f.risk === 'protected'), true);
    assert.equal(report.candidates.some((c) => c.category === 'largeFile'), false);
    assert.ok(report.largeFiles.every((f) => f.risk === 'protected'));
  } finally { rmroot(root); }
});

test('disk clean moves whitelisted caches to restorable trash and refuses changed candidates', async () => {
  const root = mkroot();
  try {
    const home = path.join(root, 'dsh-home'); fs.mkdirSync(home);
    const userHome = path.join(root, 'user'); fs.mkdirSync(userHome);
    const local = path.join(userHome, 'AppData', 'Local'); fs.mkdirSync(local, { recursive: true });
    const cache = path.join(local, 'npm-cache', 'a.bin'); fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, 'cache-bytes');
    const other = path.join(local, 'pip', 'Cache', 'b.bin'); fs.mkdirSync(path.dirname(other), { recursive: true }); fs.writeFileSync(other, 'pip-cache');
    const report = scanDisk({ homeDir: userHome, tempDir: path.join(root, 'empty-tmp'), env: { LOCALAPPDATA: local, APPDATA: path.join(userHome, 'AppData', 'Roaming') }, budgetMs: 15000 });
    const cacheDir = path.dirname(cache); const pipDir = path.dirname(other);
    const a = report.candidates.find((c) => c.path.toLowerCase() === cacheDir.toLowerCase());
    const b = report.candidates.find((c) => c.path.toLowerCase() === pipDir.toLowerCase());
    assert.ok(a && b);
    const engine = new TidyEngine({ home });
    engine.lastDiskScan = report;
    fs.writeFileSync(other, 'changed-content');
    const res = await engine.diskClean([a.id, b.id]);
    assert.equal(res.movedCount, 1); assert.equal(fs.existsSync(cacheDir), false); assert.equal(fs.existsSync(pipDir), true);
    assert.equal(res.skipped, 1);
    const batch = engine.listTrash().batches.find((x) => x.batchId === res.batchId);
    assert.equal(batch.reason, 'disk-cleanup'); assert.equal(batch.restorable, true);
    const restored = await engine.restoreBatch(res.batchId);
    assert.equal(restored.restored, 1); assert.equal(fs.existsSync(cache), true); assert.equal(fs.readFileSync(cache, 'utf8'), 'cache-bytes');
  } finally { rmroot(root); }
});
