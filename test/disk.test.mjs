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


test('extended disk scan reports duplicates, leftovers, app usage, system report, PATH and migration preview', () => {
  const root = mkroot();
  try {
    const home = path.join(root, 'home'); fs.mkdirSync(home);
    const local = path.join(home, 'AppData', 'Local'); const roaming = path.join(home, 'AppData', 'Roaming');
    fs.mkdirSync(local, { recursive: true }); fs.mkdirSync(roaming, { recursive: true });
    const docs = path.join(home, 'Documents'); fs.mkdirSync(docs, { recursive: true });
    const wx = path.join(docs, 'WeChat Files', 'wxid_demo', 'FileStorage'); fs.mkdirSync(wx, { recursive: true }); fs.writeFileSync(path.join(wx, 'chat.dat'), 'wechat-data');
    const win = path.join(root, 'windows'); fs.mkdirSync(path.join(win, 'SoftwareDistribution', 'Download'), { recursive: true }); fs.writeFileSync(path.join(win, 'SoftwareDistribution', 'Download', 'update.bin'), 'wu-cache'); fs.mkdirSync(path.join(win, 'WinSxS'));
    const downloads = path.join(home, 'Downloads'); fs.mkdirSync(downloads, { recursive: true });
    const buf = Buffer.alloc(1024 * 1024 + 7, 7); fs.writeFileSync(path.join(downloads, 'a.bin'), buf); fs.writeFileSync(path.join(downloads, 'b.bin'), buf);
    const oldApp = path.join(local, 'OldApp'); fs.mkdirSync(path.join(oldApp, 'Cache'), { recursive: true }); fs.writeFileSync(path.join(oldApp, 'Cache', 'x.bin'), 'old-cache'); const oldDate = new Date(Date.now() - 200 * 86400000); fs.utimesSync(oldApp, oldDate, oldDate);
    const installed = path.join(local, 'InstalledApp'); fs.mkdirSync(path.join(installed, 'Cache'), { recursive: true }); fs.writeFileSync(path.join(installed, 'Cache', 'x.bin'), 'installed-cache'); fs.utimesSync(installed, oldDate, oldDate);
    const env = { LOCALAPPDATA: local, APPDATA: roaming, SystemRoot: win, Path: 'C:\\no-such-dir-a;' + root + ';C:\\no-such-dir-b' };
    const report = scanDisk({ homeDir: home, tempDir: path.join(root, 'tmp'), env, budgetMs: 20000, installedApps: ['Installed App'] });
    assert.ok(report.duplicateGroups.length >= 1);
    assert.equal(report.candidates.some((c) => c.category === 'duplicate' && c.risk === 'confirm'), true);
    assert.equal(report.summary.duplicateCount >= 1, true);
    assert.equal(report.candidates.some((c) => c.category === 'leftover' && c.title.includes('OldApp')), true);
    assert.equal(report.candidates.some((c) => c.category === 'leftover' && c.title.includes('InstalledApp')), false);
    assert.equal(report.appUsage.some((a) => a.app === '微信' && a.what.includes('聊天记录')), true);
    assert.equal(report.systemReport.some((s) => s.id === 'wu-cache'), true);
    assert.equal(report.envReport.deadPathEntries.some((d) => d.value === 'C:\\no-such-dir-a'), true);
    assert.ok(Array.isArray(report.migrationPlan));
  } finally { rmroot(root); }
});

test('duplicate cleanup keeps the first copy, moves the extra copy and restores it', async () => {
  const root = mkroot();
  try {
    const home = path.join(root, 'dsh-home'); fs.mkdirSync(home);
    const userHome = path.join(root, 'user'); fs.mkdirSync(userHome);
    const local = path.join(userHome, 'AppData', 'Local'); const roaming = path.join(userHome, 'AppData', 'Roaming');
    fs.mkdirSync(local, { recursive: true }); fs.mkdirSync(roaming, { recursive: true });
    const downloads = path.join(userHome, 'Downloads'); fs.mkdirSync(downloads, { recursive: true });
    const buf = Buffer.alloc(1024 * 1024 + 5, 3); const a = path.join(downloads, 'a.bin'); const b = path.join(downloads, 'b.bin'); fs.writeFileSync(a, buf); fs.writeFileSync(b, buf);
    const report = scanDisk({ homeDir: userHome, tempDir: path.join(root, 'tmp'), env: { LOCALAPPDATA: local, APPDATA: roaming }, budgetMs: 20000, installedApps: [] });
    const extra = report.candidates.find((c) => c.category === 'duplicate');
    assert.ok(extra); assert.equal(path.basename(extra.path), 'b.bin');
    const engine = new TidyEngine({ home }); engine.lastDiskScan = report;
    const res = await engine.diskClean([extra.id]);
    assert.equal(res.movedCount, 1); assert.equal(fs.existsSync(a), true); assert.equal(fs.existsSync(b), false);
    const restored = await engine.restoreBatch(res.batchId);
    assert.equal(restored.restored, 1); assert.equal(fs.existsSync(b), true);
  } finally { rmroot(root); }
});
