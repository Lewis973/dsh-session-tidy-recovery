import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const SESSION_ID_RE = /^(?:session-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isSessionId(value) { return typeof value === 'string' && value.length <= 96 && SESSION_ID_RE.test(value); }

export function isPathInside(root, target) {
  const rel = path.relative(path.resolve(root), path.resolve(target));
  return rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep));
}

export function resolveUnder(root, rel) {
  if (typeof rel !== 'string' || rel.length === 0 || rel.includes('\0')) throw new Error('unsafe relative path');
  if (path.isAbsolute(rel) || /^[A-Za-z]:/.test(rel)) throw new Error('absolute path rejected');
  const parts = rel.replaceAll('\\', '/').split('/');
  if (parts.some((p) => p === '' || p === '.' || p === '..')) throw new Error('path traversal rejected');
  const target = path.resolve(root, ...parts);
  if (!isPathInside(root, target)) throw new Error('path escapes root');
  return target;
}

export function relativeToHome(home, abs) {
  if (!isPathInside(home, abs)) throw new Error('path outside home');
  return path.relative(home, abs).replaceAll('\\', '/');
}

/** Reject symlink/junction in every existing component from home through target. */
export function assertNoLinks(home, target) {
  const base = path.resolve(home);
  const abs = path.resolve(target);
  if (!isPathInside(base, abs)) throw new Error('path escapes DSH_HOME');
  const rel = path.relative(base, abs);
  let cur = base;
  for (const part of rel.split(path.sep).filter(Boolean)) {
    cur = path.join(cur, part);
    let st;
    try { st = fs.lstatSync(cur); } catch (error) { if (error.code === 'ENOENT') break; throw error; }
    if (st.isSymbolicLink()) throw new Error('symbolic link or junction rejected: ' + part);
  }
  if (fs.existsSync(base)) {
    const realBase = fs.realpathSync(base);
    if (fs.existsSync(abs) && !isPathInside(realBase, fs.realpathSync(abs))) throw new Error('real path escapes DSH_HOME');
  }
  return abs;
}

/** Measure a file or directory; symlinks anywhere in the tree are refused. */
export function measureNoLinks(target) {
  const st = fs.lstatSync(target);
  if (st.isSymbolicLink()) throw new Error('symbolic link rejected');
  if (!st.isDirectory()) return { bytes: st.size, files: 1, mtimeMs: st.mtimeMs };
  let bytes = 0; let files = 0;
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const p = path.join(target, entry.name);
    const child = measureNoLinks(p);
    bytes += child.bytes; files += child.files;
  }
  return { bytes, files, mtimeMs: st.mtimeMs };
}

/** Remove a directory tree even when files carry the Windows read-only bit.
 *  Deliberately keeps manifest.json for last: if a child fails, the batch stays readable and retryable. */
export function removeTreeForce(target) {
  const st = fs.lstatSync(target);
  if (st.isSymbolicLink()) throw new Error('symbolic link rejected');
  if (st.isDirectory()) {
    try { fs.chmodSync(target, 0o777); } catch {}
    const entries = fs.readdirSync(target, { withFileTypes: true });
    entries.sort((a, b) => Number(a.name === 'manifest.json') - Number(b.name === 'manifest.json'));
    for (const entry of entries) removeTreeForce(path.join(target, entry.name));
    fs.rmdirSync(target);
  } else {
    try { fs.chmodSync(target, 0o666); } catch {}
    fs.unlinkSync(target);
  }
}

export function sha256File(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    for (;;) { const n = fs.readSync(fd, buf, 0, buf.length, null); if (n === 0) break; h.update(buf.subarray(0, n)); }
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

export function atomicWriteFile(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  } catch (error) {
    try { fs.rmSync(tmp, { force: true }); } catch {}
    throw error;
  }
}

export function atomicWriteJson(file, value) { atomicWriteFile(file, JSON.stringify(value, null, 2) + '\n'); }
export function readJsonFile(file, maxBytes = 64 * 1024 * 1024) {
  const st = fs.statSync(file);
  if (!st.isFile() || st.size > maxBytes) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function uniqueBatchId(now = Date.now()) {
  const d = new Date(now); const pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}-${crypto.randomBytes(3).toString('hex')}`;
}

export function formatBytes(n) {
  if (!Number.isFinite(n) || n < 0) return '0 B';
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(2) + ' GB';
  if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(1) + ' MB';
  if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
  return Math.round(n) + ' B';
}
