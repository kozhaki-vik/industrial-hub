import fs from 'node:fs';
import path from 'node:path';

export function isUncPath(p) {
  if (!p || typeof p !== 'string') return false;
  return p.startsWith('\\\\') || p.startsWith('//') || /^\\\\\?\\UNC\\/i.test(p);
}

export function safeRealpath(p, fsMod = fs) {
  try {
    return fsMod.realpathSync(p);
  } catch {
    return null;
  }
}

export function isPathInsideDir(targetPath, baseDir) {
  if (!targetPath || !baseDir) return false;
  const normBase = path.resolve(baseDir);
  const normTarget = path.resolve(targetPath);
  const rel = process.platform === 'win32'
    ? path.relative(normBase.toLowerCase(), normTarget.toLowerCase())
    : path.relative(normBase, normTarget);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function isDirectChild(childPath, parentDir) {
  const normParent = path.resolve(parentDir);
  const normChildParent = path.dirname(path.resolve(childPath));
  return process.platform === 'win32'
    ? normChildParent.toLowerCase() === normParent.toLowerCase()
    : normChildParent === normParent;
}

/**
 * Safely scans rootDir for verified, non-symlinked app-<semver>/Industrial Hub.exe targets
 * strictly newer than currentVersion. Rejects UNC paths, junctions/symlinks, escaping paths,
 * non-matching directory names, and unsigned/untrusted executables.
 */
export async function findVerifiedForwardingTarget({
  rootDir,
  currentVersion,
  appVersionDirRe,
  compareSemverFn,
  verifySignatureFn,
  fsMod = fs,
  logger = console
}) {
  if (!rootDir || typeof rootDir !== 'string' || !fsMod.existsSync(rootDir)) {
    return null;
  }
  const rootReal = safeRealpath(rootDir, fsMod);
  if (!rootReal || isUncPath(rootReal)) {
    return null;
  }

  let entries;
  try {
    entries = fsMod.readdirSync(rootReal);
  } catch {
    return null;
  }

  const candidates = entries.filter((d) => appVersionDirRe.test(d));
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => compareSemverFn(b.slice(4), a.slice(4)));

  for (const dirName of candidates) {
    const ver = dirName.slice(4);
    if (compareSemverFn(ver, currentVersion) <= 0) {
      break;
    }

    const candidateDir = path.join(rootReal, dirName);
    let dirStat;
    try {
      dirStat = fsMod.lstatSync(candidateDir);
    } catch {
      continue;
    }
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
      logger?.warn?.(`[Launcher] Ignoring symlink or non-directory candidate: ${candidateDir}`);
      continue;
    }

    const realDir = safeRealpath(candidateDir, fsMod);
    if (!realDir || isUncPath(realDir) || !isPathInsideDir(realDir, rootReal) || !isDirectChild(realDir, rootReal)) {
      logger?.warn?.(`[Launcher] Ignoring escaping or UNC directory candidate: ${candidateDir}`);
      continue;
    }

    const candidateExe = path.join(realDir, 'Industrial Hub.exe');
    let exeStat;
    try {
      exeStat = fsMod.lstatSync(candidateExe);
    } catch {
      continue;
    }
    if (exeStat.isSymbolicLink() || !exeStat.isFile()) {
      logger?.warn?.(`[Launcher] Ignoring symlink or non-file executable candidate: ${candidateExe}`);
      continue;
    }

    const realExe = safeRealpath(candidateExe, fsMod);
    if (!realExe || isUncPath(realExe) || !isPathInsideDir(realExe, realDir) || !isDirectChild(realExe, realDir)) {
      logger?.warn?.(`[Launcher] Ignoring escaping or UNC executable candidate: ${candidateExe}`);
      continue;
    }

    const sigOk = await verifySignatureFn(realExe);
    if (!sigOk) {
      logger?.warn?.(`[Launcher] Refusing to forward to unsigned/untrusted binary: ${realExe}`);
      continue;
    }

    return { version: ver, exePath: realExe, dirPath: realDir };
  }

  return null;
}

/**
 * Sync helper to resolve the latest non-symlinked app-<semver>/Industrial Hub.exe path.
 */
export function findLatestSafeInstalledExeSync({
  rootDir,
  appVersionDirRe,
  compareSemverFn,
  fsMod = fs
}) {
  if (!rootDir || typeof rootDir !== 'string' || !fsMod.existsSync(rootDir)) {
    return null;
  }
  const rootReal = safeRealpath(rootDir, fsMod);
  if (!rootReal || isUncPath(rootReal)) {
    return null;
  }

  let entries;
  try {
    entries = fsMod.readdirSync(rootReal);
  } catch {
    return null;
  }

  const candidates = entries.filter((d) => appVersionDirRe.test(d));
  candidates.sort((a, b) => compareSemverFn(b.slice(4), a.slice(4)));

  for (const dirName of candidates) {
    const candidateDir = path.join(rootReal, dirName);
    let dirStat;
    try {
      dirStat = fsMod.lstatSync(candidateDir);
    } catch {
      continue;
    }
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) continue;

    const realDir = safeRealpath(candidateDir, fsMod);
    if (!realDir || isUncPath(realDir) || !isPathInsideDir(realDir, rootReal) || !isDirectChild(realDir, rootReal)) {
      continue;
    }

    const candidateExe = path.join(realDir, 'Industrial Hub.exe');
    let exeStat;
    try {
      exeStat = fsMod.lstatSync(candidateExe);
    } catch {
      continue;
    }
    if (exeStat.isSymbolicLink() || !exeStat.isFile()) continue;

    const realExe = safeRealpath(candidateExe, fsMod);
    if (!realExe || isUncPath(realExe) || !isPathInsideDir(realExe, realDir) || !isDirectChild(realExe, realDir)) {
      continue;
    }
    return realExe;
  }

  return null;
}
