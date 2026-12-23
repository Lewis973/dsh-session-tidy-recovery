import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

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
  const budgetMs = Number.isFinite(options.budgetMs) ? options.budgetMs : 4000;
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

  // 4) Large files and duplicate-file pool in common personal folders (read-only).
  const largeFiles = [];
  const dupPool = [];
  const seenDup = new Set();
  if (!state.partial) {
    const walkLarge = (dir, depth) => {
      if (state.partial || depth > 4 || largeFiles.length > 200) return;
      for (const ent of readDirs(dir)) {
        if (state.partial) break;
        if (ent.isSymbolicLink()) continue;
        const p = path.join(dir, ent.name);
        let s; try { s = fs.lstatSync(p); } catch { continue; }
        if (s.isDirectory()) walkLarge(p, depth + 1);
        else if (s.isFile()) {
          if (s.size >= LARGE_FILE_BYTES) largeFiles.push({ id: idFor('disk-large-', p), title: ent.name, source: '大文件（仅提示）', category: 'largeFile', risk: 'protected', bytes: s.size, files: 1, path: path.resolve(p), mtimeMs: s.mtimeMs, why: '大文件只做提示，不会自动清理；请自行确认用途' });
          if (s.size >= 1 * MB && dupPool.length < 4000) { const k = path.resolve(p).toLowerCase(); if (!seenDup.has(k)) { seenDup.add(k); dupPool.push({ path: path.resolve(p), name: ent.name, size: s.size, mtimeMs: s.mtimeMs }); } }
        }
      }
    };
    for (const root of [path.join(homeDir, 'Downloads'), path.join(homeDir, 'Desktop'), path.join(homeDir, 'Documents')]) walkLarge(root, 0);
  }
  largeFiles.sort((a, b) => b.bytes - a.bytes);
  const topLarge = largeFiles.slice(0, 20);

  // 4.5) Duplicate files: size prefilter, then SHA-256 with a hash budget.
  const duplicateGroups = []; let duplicatesPartial = false;
  if (!state.partial && dupPool.length > 1) {
    const bySize = new Map();
    for (const f of dupPool) { if (!bySize.has(f.size)) bySize.set(f.size, []); bySize.get(f.size).push(f); }
    const dupState = { deadline: Date.now() + Math.min(1500, Math.max(200, state.deadline - Date.now())), bytes: 0, maxBytes: 150 * MB, partial: false };
    for (const [size, files] of bySize) {
      if (files.length < 2) continue;
      if (Date.now() > dupState.deadline || dupState.bytes >= dupState.maxBytes) { duplicatesPartial = true; break; }
      const byHash = new Map();
      for (const f of files) {
        if (Date.now() > dupState.deadline || dupState.bytes >= dupState.maxBytes) { duplicatesPartial = true; break; }
        const h = hashFileLimited(f.path, dupState); if (!h) { duplicatesPartial = true; break; }
        if (!byHash.has(h)) byHash.set(h, []); byHash.get(h).push(f);
      }
      for (const [hash, group] of byHash) {
        if (group.length < 2) continue;
        group.sort((a, b) => a.path.localeCompare(b.path));
        const first = group[0];
        for (const f of group.slice(1)) addCandidate({ id: idFor('disk-dup-', f.path), title: '重复文件 · ' + f.name, source: '重复文件（SHA-256）', category: 'duplicate', risk: 'confirm', bytes: f.size, files: 1, path: f.path, mtimeMs: f.mtimeMs, why: '与 ' + first.path + ' 内容相同（SHA-256 ' + hash.slice(0, 12) + '…）；默认保留第一份，这份可清理' });
        duplicateGroups.push({ hash, bytes: size, count: group.length, files: group.map((f) => f.path) });
      }
    }
  }
  if (duplicatesPartial) state.warnings.push('重复文件哈希达到时间/大小预算，结果可能不完整');

  // 4.6) Suspected uninstall leftovers, compared with the installed-program registry list.
  const installedApps = Array.isArray(options.installedApps) ? options.installedApps : (process.platform === 'win32' ? listInstalledApps() : []);
  const installedNorm = new Set((installedApps || []).map(normalizeAppName).filter(Boolean));
  if (installedNorm.size > 0) {
    const skipNames = new Set(['microsoft','packages','programs','temp','connecteddevicesplatform','comms','publishers','virtualstore','crashdumps','pip','npm-cache','pnpm','yarn','nuget','uv','go-build','microsoft windows','windows','google','mozilla','bravesoftware','nvidia','amd','intel','docker','jetbrains','apple computer','apple','tencent','adobe','steam']);
    for (const [scope, base] of [['Local', local], ['Roaming', roaming]]) {
      for (const ent of readDirs(base)) {
        if (state.partial) break;
        if (!ent.isDirectory() || ent.isSymbolicLink()) continue;
        const n = normalizeAppName(ent.name);
        if (!n || n.length < 3 || skipNames.has(n)) continue;
        let matched = installedNorm.has(n);
        if (!matched) for (const app of installedNorm) { if (app.includes(n) || n.includes(app)) { matched = true; break; } }
        if (matched) continue;
        const p = path.join(base, ent.name);
        if (seen.has(p.toLowerCase())) continue;
        let s; try { s = fs.lstatSync(p); } catch { continue; }
        if (Date.now() - s.mtimeMs < 90 * 86400000) continue;
        let markers = []; try { markers = readDirs(p).filter((e) => /^(cache|cache\s*data|code cache|gpucache|logs?|crashpad|crashreports|updater|update|install|installer)/i.test(e.name)).map((e) => e.name).slice(0, 3); } catch {}
        if (markers.length === 0) continue;
        let m; try { m = measureTree(p, state); } catch { continue; }
        if (m.files === 0) continue;
        addCandidate({ id: idFor('disk-leftover-', p), title: '疑似卸载残留 · ' + ent.name + '（' + markers.join('/') + '）', source: '卸载残留 · ' + scope, category: 'leftover', risk: 'confirm', bytes: m.bytes, files: m.files, path: path.resolve(p), mtimeMs: s.mtimeMs, why: '已安装程序清单中没有匹配项，但目录含 ' + markers.join('、') + '；可能是便携软件或已卸载软件残留，请复核' });
      }
    }
  } else if (state.warnings.length < 30) state.warnings.push('未能读取已安装程序清单，已跳过卸载残留检测');

  // 5) Read-only reports: app usage, Windows maintenance, env PATH, migration preview.
  const appUsage = scanAppUsage({ homeDir, env, local, roaming });
  const systemReport = scanSystemReport(env);
  const envReport = scanEnvReport(env);
  const drives = listDrives();
  const migrationPlan = candidates.filter((c) => c.category === 'devCache').slice(0, 8).map((c) => {
    const srcRoot = path.parse(c.path).root;
    const target = drives.filter((d) => d.root.toLowerCase() !== srcRoot.toLowerCase()).sort((a, b) => b.freeBytes - a.freeBytes)[0];
    if (!target) return { id: c.id, label: c.title, bytes: c.bytes, source: c.path, targetPath: null, targetDrive: null, targetFreeBytes: 0, enough: false };
    const targetPath = path.join(target.root, 'DSH-Cache', path.basename(c.path) || 'cache');
    return { id: c.id, label: c.title, bytes: c.bytes, source: c.path, targetPath, targetDrive: target.label, targetFreeBytes: target.freeBytes, enough: target.freeBytes > c.bytes + 2 * GB, targetExists: fs.existsSync(targetPath) };
  });

  candidates.sort((a, b) => b.bytes - a.bytes);
  const safe = candidates.filter((c) => c.risk === 'safe');
  const confirm = candidates.filter((c) => c.risk === 'confirm');
  const duplicates = candidates.filter((c) => c.category === 'duplicate');
  const leftovers = candidates.filter((c) => c.category === 'leftover');
  const sum = (list) => list.reduce((n, c) => n + c.bytes, 0);
  const warnings = [...new Set(state.warnings)].slice(0, 30);
  return {
    at: new Date(started).toISOString(),
    durationMs: Date.now() - started,
    drives,
    candidates,
    largeFiles: topLarge,
    duplicateGroups,
    duplicatesPartial,
    appUsage,
    systemReport,
    envReport,
    migrationPlan,
    installedAppCount: installedApps.length,
    warnings,
    notes: ['只读扫描：不会在扫描时修改任何文件。', '清理只接受当前扫描的候选，并在移动前重新校验文件大小和文件数。', '大文件、应用占用、系统维护、环境变量、迁移预览均只读，不提供清理。', '未扫描系统目录、应用配置和个人文档正文。'],
    partial: state.partial,
    summary: { candidateCount: candidates.length, safeCount: safe.length, safeBytes: sum(safe), confirmCount: confirm.length, confirmBytes: sum(confirm), totalBytes: sum(candidates), largeCount: largeFiles.length, largeBytes: sum(largeFiles), duplicateCount: duplicates.length, duplicateBytes: sum(duplicates), leftoverCount: leftovers.length, leftoverBytes: sum(leftovers) },
  };
}

function hashFileLimited(file, state) {
  const fd = fs.openSync(file, 'r'); const h = crypto.createHash('sha256'); const buf = Buffer.allocUnsafe(1024 * 1024);
  try {
    for (;;) {
      if (Date.now() > state.deadline || state.bytes >= state.maxBytes) { state.partial = true; return null; }
      const n = fs.readSync(fd, buf, 0, buf.length, null); if (!n) break;
      state.bytes += n; h.update(buf.subarray(0, n));
    }
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

function normalizeAppName(value) { return String(value || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ''); }

let installedAppsCache = { at: 0, names: [] };
export function listInstalledApps() {
  if (process.platform !== 'win32') return [];
  if (Date.now() - installedAppsCache.at < 5 * 60 * 1000) return installedAppsCache.names;
  try {
    const script = "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $paths=@('HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'); Get-ItemProperty $paths -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | Select-Object -ExpandProperty DisplayName";
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', timeout: 4000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
    const names = [...new Set(String(out).split(/\r?\n/).map((s) => s.trim()).filter(Boolean))];
    installedAppsCache = { at: Date.now(), names }; return names;
  } catch { return []; }
}

export function scanAppUsage({ homeDir, env = process.env, local, roaming, budgetMs = 800 }) {
  const docs = path.join(homeDir, 'Documents');
  const pf = env.ProgramFiles || 'C:\\Program Files'; const pfx = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const defs = [
    ['微信', '微信聊天文件（WeChat Files）', '聊天记录与文件', path.join(docs, 'WeChat Files')],
    ['微信', '微信新版聊天文件（xwechat_files）', '聊天记录与文件', path.join(docs, 'xwechat_files')],
    ['微信', '微信程序数据（WeChat）', '程序数据/缓存', path.join(roaming, 'Tencent', 'WeChat')],
    ['企业微信', '企业微信文件（WXWork）', '聊天记录与文件', path.join(docs, 'WXWork')],
    ['QQ', 'QQ 聊天文件（Tencent Files）', '聊天记录与文件', path.join(docs, 'Tencent Files')],
    ['QQ', 'QQ 程序数据（QQ）', '程序数据/缓存', path.join(roaming, 'Tencent', 'QQ')],
    ['钉钉', '钉钉数据与缓存', '程序数据/缓存', path.join(local, 'DingTalk')],
    ['飞书', '飞书数据与缓存', '程序数据/缓存', path.join(local, 'Feishu')],
    ['Microsoft Teams', 'Teams 数据与缓存', '程序数据/缓存', path.join(roaming, 'Microsoft', 'Teams')],
    ['Steam', 'Steam 游戏库与下载缓存', '游戏文件', path.join(pfx, 'Steam', 'steamapps')],
    ['Steam', 'Steam 用户数据', '游戏文件', path.join(pfx, 'Steam', 'userdata')],
    ['OneDrive', 'OneDrive 本地同步文件', '同步文件', path.join(homeDir, 'OneDrive')],
    ['iPhone 备份', 'Apple 设备本地备份', '手机备份', path.join(roaming, 'Apple Computer', 'MobileSync', 'Backup')],
    ['Discord', 'Discord 缓存', '缓存', path.join(roaming, 'discord', 'Cache')],
    ['Telegram', 'Telegram Desktop 数据', '程序数据/缓存', path.join(roaming, 'Telegram Desktop', 'tdata')],
    ['百度网盘', '百度网盘下载文件', '下载/同步文件', path.join(homeDir, 'BaiduNetdiskDownload')],
  ];
  const state = { deadline: Date.now() + budgetMs, partial: false, files: 0, warnings: [] };
  const out = [];
  for (const [app, label, what, p] of defs) {
    if (state.partial) break;
    try {
      if (!fs.existsSync(p)) continue;
      const st = fs.lstatSync(p); if (st.isSymbolicLink()) continue;
      if (!st.isDirectory()) continue;
      const m = measureTree(p, state); if (m.files === 0) continue;
      out.push({ id: idFor('app-', p), app, label, what, path: path.resolve(p), bytes: m.bytes, files: m.files, mtimeMs: st.mtimeMs });
    } catch {}
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}

export function scanSystemReport(env = process.env) {
  const win = env.SystemRoot || env.WINDIR || 'C:\\Windows';
  const root = path.parse(win).root;
  const items = [];
  for (const [id, label, p, detail] of [
    ['hiberfil', '休眠文件 hiberfil.sys', path.join(root, 'hiberfil.sys'), '关闭休眠可释放（powercfg /h off，需管理员）；本插件只报告'],
    ['pagefile', '分页文件 pagefile.sys', path.join(root, 'pagefile.sys'), '系统管理；不要手动删除；本插件只报告'],
  ]) { try { const st = fs.statSync(p); if (st.isFile()) items.push({ id, label, kind: 'file', bytes: st.size, path: p, detail, available: true }); } catch {} }
  for (const [id, label, p, detail] of [
    ['windows.old', 'Windows.old 旧系统文件', path.join(root, 'Windows.old'), '旧版本 Windows 备份；需管理员清理；本插件只报告'],
    ['wu-cache', 'Windows Update 缓存', path.join(win, 'SoftwareDistribution', 'Download'), 'Windows 更新下载缓存；需管理员；本插件只报告'],
  ]) {
    if (!fs.existsSync(p)) continue;
    const st = { deadline: Date.now() + 700, partial: false, files: 0, warnings: [] };
    try { const m = measureTree(p, st); items.push({ id, label, kind: 'dir', bytes: m.bytes, partial: st.partial, path: p, detail, available: true }); }
    catch { items.push({ id, label, kind: 'dir', bytes: null, path: p, detail: detail + '（读取失败）', available: false }); }
  }
  try { if (fs.existsSync(path.join(win, 'WinSxS'))) items.push({ id: 'winsxs', label: 'WinSxS 组件存储', kind: 'dir', bytes: null, path: path.join(win, 'WinSxS'), detail: '系统组件存储；精确可回收空间需管理员 DISM /Online /Cleanup-Image /AnalyzeComponentStore', available: true }); } catch {}
  items.push({ id: 'restore-points', label: '系统还原点', kind: 'info', bytes: null, detail: '需要管理员查看（Get-ComputerRestorePoint）；本插件不执行清理', available: false });
  return items;
}

export function scanEnvReport(env = process.env) {
  const raw = env.PATH || env.Path || '';
  const entries = String(raw).split(';').map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
  const seen = new Set(); const deadPathEntries = [];
  for (const value of entries) { const k = value.toLowerCase(); if (seen.has(k)) continue; seen.add(k); if (!fs.existsSync(value)) deadPathEntries.push({ kind: 'PATH', name: 'PATH', value, reason: '目录不存在' }); }
  const deadVars = [];
  for (const [name, value] of Object.entries(env)) {
    if (name.toUpperCase() === 'PATH' || typeof value !== 'string') continue;
    const v = value.trim().replace(/^"|"$/g, '');
    if (!/^[A-Za-z]:\\/.test(v) || v.includes(';')) continue;
    if (!fs.existsSync(v)) deadVars.push({ kind: 'VAR', name, value: v, reason: '路径不存在' });
  }
  return { checkedPathEntries: entries.length, deadPathEntries, deadVars, at: new Date().toISOString() };
}
