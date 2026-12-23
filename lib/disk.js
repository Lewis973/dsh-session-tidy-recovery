import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

const MB = 1024 * 1024;
const GB = 1024 * MB;
const TEMP_AGE_MS = 2 * 24 * 60 * 60 * 1000;
const LARGE_FILE_BYTES = 100 * MB;
const MAX_FILES = 60000;

function idFor(prefix, target) {
  return prefix + crypto.createHash('sha1').update(path.resolve(target).toLowerCase()).digest('hex').slice(0, 16);
}

function readDirs(root) {
  try { return fs.readdirSync(root, { withFileTypes: true }); } catch { return []; }
}

export function listDrives() {
  const out = [];
  if (process.platform === 'win32') {
    for (let i = 65; i <= 90; i += 1) {
      const root = String.fromCharCode(i) + ':\\';
      let st;
      try { if (!fs.existsSync(root)) continue; st = fs.statfsSync(root); } catch { continue; }
      const total = Number(st.blocks) * Number(st.bsize);
      const free = Number(st.bavail) * Number(st.bsize);
      if (!(total > 0)) continue;
      const used = Math.max(0, total - free);
      const usedPercent = Math.round((used / total) * 100);
      out.push({ root, label: root.slice(0, 2), totalBytes: total, freeBytes: free, usedBytes: used, usedPercent, low: free < 5 * GB || free / total < 0.1 });
    }
  } else {
    try {
      const st = fs.statfsSync('/');
      const total = Number(st.blocks) * Number(st.bsize);
      const free = Number(st.bavail) * Number(st.bsize);
      if (total > 0) out.push({ root: '/', label: '/', totalBytes: total, freeBytes: free, usedBytes: total - free, usedPercent: Math.round(((total - free) / total) * 100), low: free < 5 * GB || free / total < 0.1 });
    } catch {}
  }
  return out;
}

/** Measure a file or directory without following symlinks or junctions. */
export function measureTree(target, state = { deadline: Date.now() + 5000, partial: false, files: 0, warnings: [] }) {
  const st = fs.lstatSync(target);
  if (st.isSymbolicLink()) throw new Error('符号链接已跳过');
  if (!st.isDirectory()) return { bytes: st.size, files: 1, mtimeMs: st.mtimeMs };
  let bytes = 0;
  let files = 0;
  const stack = [target];
  while (stack.length > 0) {
    if (Date.now() > state.deadline || state.files > MAX_FILES) { state.partial = true; break; }
    const cur = stack.pop();
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch (error) { if (state.warnings.length < 30) state.warnings.push('无法读取 ' + cur + '：' + String(error.message || error)); continue; }
    for (const ent of entries) {
      if (Date.now() > state.deadline) { state.partial = true; break; }
      if (ent.isSymbolicLink()) continue;
      const p = path.join(cur, ent.name);
      let s; try { s = fs.lstatSync(p); } catch { continue; }
      if (s.isDirectory()) stack.push(p);
      else if (s.isFile()) { bytes += s.size; files += 1; state.files += 1; if (state.files > MAX_FILES) { state.partial = true; break; } }
    }
  }
  return { bytes, files, mtimeMs: st.mtimeMs };
}

export function scanDisk(options = {}) {
  const started = Date.now();
  const homeDir = options.homeDir || os.homedir();
  const tempDir = options.tempDir || os.tmpdir();
  const env = options.env || process.env;
  const budgetMs = Number.isFinite(options.budgetMs) ? options.budgetMs : 2500;
  const state = { deadline: started + budgetMs, partial: false, files: 0, warnings: [] };
  const candidates = [];
  const seen = new Set();
  const addCandidate = (c) => {
    if (!c || !c.path) return;
    const key = path.resolve(c.path).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(c);
  };
  const addDir = (label, category, dir, risk, why) => {
    if (state.partial) return;
    try {
      if (!fs.existsSync(dir)) return;
      const st = fs.lstatSync(dir);
      if (!st.isDirectory() || st.isSymbolicLink()) return;
      const m = measureTree(dir, state);
      if (m.files === 0) return;
      addCandidate({ id: idFor('disk-', dir), title: label, source: label, category, risk, bytes: m.bytes, files: m.files, path: path.resolve(dir), mtimeMs: m.mtimeMs, why });
    } catch (error) { if (state.warnings.length < 30) state.warnings.push('跳过 ' + dir + '：' + String(error.message || error)); }
  };

  // 1) User temp top-level entries older than 2 days. Locked files are skipped at move time.
  try {
    if (fs.existsSync(tempDir)) {
      const st = fs.lstatSync(tempDir);
      if (st.isDirectory() && !st.isSymbolicLink()) {
        for (const ent of readDirs(tempDir)) {
          if (state.partial) break;
          if (ent.isSymbolicLink()) continue;
          const p = path.join(tempDir, ent.name);
          let s; try { s = fs.lstatSync(p); } catch { continue; }
          if (Date.now() - s.mtimeMs < TEMP_AGE_MS) continue;
          if (!s.isFile() && !s.isDirectory()) continue;
          let m; try { m = measureTree(p, state); } catch { continue; }
          if (m.files === 0) continue;
          addCandidate({ id: idFor('disk-', p), title: '临时文件 · ' + ent.name, source: '用户临时目录', category: 'temp', risk: 'safe', bytes: m.bytes, files: m.files, path: path.resolve(p), mtimeMs: s.mtimeMs, why: '用户临时目录中 2 天未修改的项目；被占用的文件会自动跳过' });
        }
      }
    }
  } catch (error) { state.warnings.push('临时目录扫描失败：' + String(error.message || error)); }

  // 2) Known developer caches. Only whitelisted cache directories, never app config.
  const local = env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local');
  const roaming = env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
  const devCaches = [
    ['npm 缓存', path.join(local, 'npm-cache')],
    ['npm 缓存（~/.npm）', path.join(homeDir, '.npm')],
    ['pnpm store', path.join(local, 'pnpm', 'store')],
    ['pnpm store（home）', path.join(homeDir, '.pnpm-store')],
    ['Yarn 缓存', path.join(local, 'Yarn', 'Cache')],
    ['pip 缓存', path.join(local, 'pip', 'Cache')],
    ['uv 缓存', path.join(local, 'uv', 'cache')],
    ['Cargo registry 缓存', path.join(homeDir, '.cargo', 'registry', 'cache')],
    ['Go build 缓存', path.join(local, 'go-build')],
    ['Gradle 缓存', path.join(homeDir, '.gradle', 'caches')],
    ['Maven 本地仓库', path.join(homeDir, '.m2', 'repository')],
    ['NuGet 缓存', path.join(local, 'NuGet', 'v3-cache')],
    ['Bun 缓存', path.join(homeDir, '.bun', 'install', 'cache')],
    ['通用 ~/.cache', path.join(homeDir, '.cache')],
    ['VS Code 缓存', path.join(roaming, 'Code', 'Cache')],
    ['VS Code CachedData', path.join(roaming, 'Code', 'CachedData')],
  ];
  for (const [label, dir] of devCaches) addDir(label, 'devCache', dir, 'safe', '可再生的开发工具缓存；清理后工具会按需重建');
  addDir('CrashDumps 崩溃转储', 'crash', path.join(local, 'CrashDumps'), 'safe', '崩溃转储文件，可安全清理');
  addDir('Windows 错误报告归档', 'crash', path.join(local, 'Microsoft', 'Windows', 'WER', 'ReportArchive'), 'safe', 'Windows 错误报告归档');

  // 3) Browser caches (close the browser first; locked files are skipped at move time).
  const addBrowserProfileCaches = (base, label) => {
    for (const profile of readDirs(base)) {
      if (!profile.isDirectory() || profile.isSymbolicLink()) continue;
      if (profile.name !== 'Default' && !profile.name.startsWith('Profile ')) continue;
      for (const leaf of ['Cache', 'Code Cache', 'GPUCache']) addDir(label + ' · ' + profile.name + ' · ' + leaf, 'browserCache', path.join(base, profile.name, leaf), 'confirm', '浏览器缓存；清理前请关闭浏览器，占用中的文件会跳过');
    }
  };
  addBrowserProfileCaches(path.join(local, 'Google', 'Chrome', 'User Data'), 'Chrome');
  addBrowserProfileCaches(path.join(local, 'Microsoft', 'Edge', 'User Data'), 'Edge');
  addBrowserProfileCaches(path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data'), 'Brave');
  const firefoxBase = path.join(local, 'Mozilla', 'Firefox', 'Profiles');
  for (const profile of readDirs(firefoxBase)) {
    if (profile.isDirectory() && !profile.isSymbolicLink()) addDir('Firefox 缓存 · ' + profile.name, 'browserCache', path.join(firefoxBase, profile.name, 'cache2'), 'confirm', '浏览器缓存；清理前请关闭浏览器');
  }

  // 4) Large files in common personal folders: read-only hints only, never selectable for cleanup.
  const largeFiles = [];
  if (!state.partial) {
    const walkLarge = (dir, depth) => {
      if (state.partial || depth > 4 || largeFiles.length > 200) return;
      for (const ent of readDirs(dir)) {
        if (state.partial) break;
        if (ent.isSymbolicLink()) continue;
        const p = path.join(dir, ent.name);
        let s; try { s = fs.lstatSync(p); } catch { continue; }
        if (s.isDirectory()) walkLarge(p, depth + 1);
        else if (s.isFile() && s.size >= LARGE_FILE_BYTES) largeFiles.push({ id: idFor('disk-large-', p), title: ent.name, source: '大文件（仅提示）', category: 'largeFile', risk: 'protected', bytes: s.size, files: 1, path: path.resolve(p), mtimeMs: s.mtimeMs, why: '大文件只做提示，不会自动清理；请自行确认用途' });
      }
    };
    for (const root of [path.join(homeDir, 'Downloads'), path.join(homeDir, 'Desktop'), path.join(homeDir, 'Documents')]) walkLarge(root, 0);
  }
  largeFiles.sort((a, b) => b.bytes - a.bytes);
  const topLarge = largeFiles.slice(0, 20);

  candidates.sort((a, b) => b.bytes - a.bytes);
  const safe = candidates.filter((c) => c.risk === 'safe');
  const confirm = candidates.filter((c) => c.risk === 'confirm');
  const sum = (list) => list.reduce((n, c) => n + c.bytes, 0);
  const warnings = [...new Set(state.warnings)].slice(0, 30);
  return {
    at: new Date(started).toISOString(),
    durationMs: Date.now() - started,
    drives: listDrives(),
    candidates,
    largeFiles: topLarge,
    warnings,
    notes: ['只读扫描：不会在扫描时修改任何文件。', '清理只接受当前扫描的候选，并在移动前重新校验文件大小和文件数。', '大文件仅做提示，不提供清理；未扫描系统目录、应用配置和个人文档正文。'],
    partial: state.partial,
    summary: { candidateCount: candidates.length, safeCount: safe.length, safeBytes: sum(safe), confirmCount: confirm.length, confirmBytes: sum(confirm), totalBytes: sum(candidates), largeCount: largeFiles.length, largeBytes: sum(largeFiles) },
  };
}
