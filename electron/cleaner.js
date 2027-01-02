import fs from 'fs';
import path from 'path';
import os from 'os';
import child_process from 'child_process';
import { getProcessStatusSnapshot } from './processMonitor.js';

const RUST_APP_ID = '252490';
const TEMP_AGE_MS = 24 * 60 * 60 * 1000;
const appNameCache = new Map();
const ALLOWED_SAFE_CACHE_IDS = [
  'rust_logs_dumps',
  'steam_web_cache',
  'steam_shader_cache',
  'windows_temp_old'
];

const RUST_TOP_LEVEL_LOG_REGEX = /^(output_log.*\.(txt|log)|error\.log|crash\.dmp|.*\.mdmp|.*\.dmp)$/i;
const RUST_LOCALLOW_LOG_REGEX = /^(player\.log|player-prev\.log|output_log.*\.(txt|log))$/i;
const STEAM_HTMLCACHE_SAFE_SUBDIRS = [
  'Cache',
  'Code Cache',
  'GPUCache',
  'DawnCache',
  'DawnGraphiteCache',
  'DawnWebGPUCache',
  'ShaderCache',
  path.join('Service Worker', 'CacheStorage')
];

function execFileAsync(file, args, options = {}) {
  return new Promise((resolve) => {
    child_process.execFile(
      file,
      args,
      { windowsHide: true, timeout: 4000, ...options },
      (error, stdout, stderr) => {
        resolve({ error, stdout: stdout || '', stderr: stderr || '' });
      }
    );
  });
}

async function queryRegistryValue(keyPath, valueName) {
  if (process.platform !== 'win32') return null;
  const { error, stdout } = await execFileAsync('reg.exe', ['query', keyPath, '/v', valueName], { timeout: 3000 });
  if (error || !stdout) return null;
  return stdout;
}

function parseAcfFields(content) {
  const fields = {};
  if (!content) return fields;
  const regex = /^\s*"([^"]+)"\s+"([^"]*)"\s*$/gm;
  let match;
  while ((match = regex.exec(content)) !== null) {
    const key = match[1].toLowerCase();
    if (!(key in fields)) {
      fields[key] = match[2];
    }
  }
  return fields;
}

async function findGameNameByAppId(appId, rustPathOverride = null) {
  const idStr = String(appId || '');
  if (!idStr || idStr === '0') return null;
  if (idStr === RUST_APP_ID) return 'Rust';
  if (appNameCache.has(idStr)) return appNameCache.get(idStr);

  try {
    const { libraries } = await getSteamLibraries(rustPathOverride);
    for (const lib of libraries) {
      const manifestPath = path.join(lib, 'steamapps', `appmanifest_${idStr}.acf`);
      if (fs.existsSync(manifestPath)) {
        const content = await fs.promises.readFile(manifestPath, 'utf8');
        const fields = parseAcfFields(content);
        if (fields.name) {
          appNameCache.set(idStr, fields.name);
          return fields.name;
        }
      }
    }
  } catch {
    // Ignore lookup failure
  }
  return null;
}

/**
 * Reusable anti-cheat guard:
 * Checks whether Rust (rustclient.exe / Rust.exe) or ANY Steam game (HKCU\Software\Valve\Steam\RunningAppID != 0)
 * is currently running.
 */
export async function isAnySteamGameRunning(rustPathOverride = null, { forceRefresh = false } = {}) {
  if (process.platform !== 'win32') {
    return {
      running: false,
      rustRunning: false,
      runningAppId: 0,
      runningGameName: null
    };
  }

  const snapshot = await getProcessStatusSnapshot({ forceRefresh });
  const procs = snapshot && snapshot.procs instanceof Set ? snapshot.procs : new Set();
  const rustProcRunning = procs.has('rustclient.exe') || procs.has('rust.exe');
  const runningAppId = snapshot && Number.isFinite(Number(snapshot.runningAppId)) && Number(snapshot.runningAppId) > 0
    ? Math.floor(Number(snapshot.runningAppId))
    : 0;

  const rustRunning = rustProcRunning || runningAppId === Number(RUST_APP_ID);
  const running = rustRunning || runningAppId > 0;

  let runningGameName = null;
  if (rustRunning) {
    runningGameName = 'Rust';
  } else if (runningAppId > 0) {
    runningGameName = await findGameNameByAppId(runningAppId, rustPathOverride);
  }

  return {
    running,
    rustRunning,
    runningAppId,
    runningGameName
  };
}

async function detectSteamPath() {
  if (process.platform !== 'win32') return null;

  const hkcuOut = await queryRegistryValue('HKCU\\Software\\Valve\\Steam', 'SteamPath');
  if (hkcuOut) {
    const match = hkcuOut.match(/SteamPath\s+REG_SZ\s+(.+)/i);
    if (match && match[1]) {
      const candidate = path.normalize(match[1].trim().replace(/\//g, '\\'));
      if (fs.existsSync(candidate)) return candidate;
    }
  }

  const hklmOut = await queryRegistryValue('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath');
  if (hklmOut) {
    const match = hklmOut.match(/InstallPath\s+REG_SZ\s+(.+)/i);
    if (match && match[1]) {
      const candidate = path.normalize(match[1].trim().replace(/\//g, '\\'));
      if (fs.existsSync(candidate)) return candidate;
    }
  }

  const fallback = 'C:\\Program Files (x86)\\Steam';
  if (fs.existsSync(fallback)) return fallback;

  return null;
}

export async function getSteamLibraries(rustPathOverride = null) {
  const steamPath = await detectSteamPath();
  const seen = new Set();
  const libraries = [];

  const addLibrary = (rawPath) => {
    if (!rawPath || typeof rawPath !== 'string') return;
    try {
      const normalized = path.resolve(rawPath.replace(/\\\\/g, '\\').replace(/\//g, '\\'));
      const key = normalized.toLowerCase();
      if (seen.has(key)) return;
      const steamappsDir = path.join(normalized, 'steamapps');
      if (fs.existsSync(steamappsDir) && fs.statSync(steamappsDir).isDirectory()) {
        seen.add(key);
        libraries.push(normalized);
      }
    } catch {
      // Ignore invalid paths
    }
  };

  if (steamPath) {
    addLibrary(steamPath);

    const vdfCandidates = [
      path.join(steamPath, 'steamapps', 'libraryfolders.vdf'),
      path.join(steamPath, 'config', 'libraryfolders.vdf')
    ];

    for (const vdfPath of vdfCandidates) {
      if (!fs.existsSync(vdfPath)) continue;
      try {
        const content = await fs.promises.readFile(vdfPath, 'utf8');
        const pathRegex = /"path"\s+"([^"]+)"/gi;
        let match;
        while ((match = pathRegex.exec(content)) !== null) {
          addLibrary(match[1]);
        }

        // Legacy Steam VDF format: "1" "D:\\SteamLibrary"
        const legacyRegex = /^\s*"\d+"\s+"([A-Za-z]:\\[^"]+)"\s*$/gm;
        while ((match = legacyRegex.exec(content)) !== null) {
          addLibrary(match[1]);
        }
      } catch {
        // Ignore VDF read error
      }
    }
  }

  if (rustPathOverride) {
    try {
      const resolvedRust = path.resolve(rustPathOverride);
      const commonDir = path.dirname(resolvedRust);
      const steamappsDir = path.dirname(commonDir);
      if (path.basename(steamappsDir).toLowerCase() === 'steamapps') {
        addLibrary(path.dirname(steamappsDir));
      }
    } catch {
      // Ignore
    }
  }

  return { steamPath, libraries };
}

function isDriveRoot(targetPath) {
  const resolved = path.resolve(targetPath);
  const parsed = path.parse(resolved);
  return resolved.toLowerCase() === parsed.root.toLowerCase();
}

function canonicalizeWinPath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  try {
    if (typeof fs.realpathSync?.native === 'function') {
      return fs.realpathSync.native(rawPath).replace(/[\\/]+$/, '');
    }
  } catch {
    // Fall back to path.resolve below
  }
  return path.resolve(rawPath).replace(/[\\/]+$/, '');
}

export function getProtectedTempDirs() {
  const dirs = [];
  const pushUnique = (dir) => {
    if (!dir || typeof dir !== 'string') return;
    try {
      const resolved = canonicalizeWinPath(dir);
      if (!resolved) return;
      const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
      if (!dirs.some((d) => (process.platform === 'win32' ? d.toLowerCase() : d) === key)) {
        dirs.push(resolved);
      }
    } catch {
      // Ignore invalid paths
    }
  };
  if (process.execPath) {
    pushUnique(path.dirname(process.execPath));
  }
  if (process.resourcesPath) {
    pushUnique(process.resourcesPath);
  }
  return dirs;
}

export function isPathProtected(candidatePath, protectedDirs = getProtectedTempDirs()) {
  if (!candidatePath || !Array.isArray(protectedDirs) || protectedDirs.length === 0) return false;
  let normCand;
  try {
    normCand = canonicalizeWinPath(candidatePath);
  } catch {
    return false;
  }
  const cmpCand = process.platform === 'win32' ? normCand.toLowerCase() : normCand;
  const sep = path.sep;

  for (let i = 0; i < protectedDirs.length; i++) {
    const rawProt = protectedDirs[i];
    if (!rawProt) continue;
    let normProt;
    try {
      normProt = canonicalizeWinPath(rawProt);
    } catch {
      continue;
    }
    const cmpProt = process.platform === 'win32' ? normProt.toLowerCase() : normProt;
    if (!cmpProt) continue;
    // Equal, inside protected dir, or an ancestor of protected dir
    if (
      cmpCand === cmpProt ||
      cmpCand.startsWith(cmpProt + sep) ||
      cmpProt.startsWith(cmpCand + sep)
    ) {
      return true;
    }
  }
  return false;
}

export function createTempExclusionFilter(protectedDirs = getProtectedTempDirs()) {
  return {
    shouldSkipDir(fullPath, name) {
      if (String(name || '').toLowerCase().startsWith('ih_update_')) return true;
      return isPathProtected(fullPath, protectedDirs);
    },
    shouldIncludeFile(fullPath, name, st, cutoff) {
      if (String(name || '').toLowerCase().startsWith('ih_update_')) return false;
      if (isPathProtected(fullPath, protectedDirs)) return false;
      return st.mtimeMs < cutoff;
    }
  };
}

async function getDirStats(dirPath, filterFn = null, { skipDirFn = null } = {}) {
  const result = { sizeBytes: 0, fileCount: 0, exists: false };
  if (!dirPath) return result;

  try {
    const rootStat = await fs.promises.lstat(dirPath);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) return result;
    result.exists = true;
  } catch {
    return result;
  }

  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = await fs.promises.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (skipDirFn && skipDirFn(fullPath, entry.name)) continue;
        stack.push(fullPath);
      } else if (entry.isFile()) {
        try {
          const st = await fs.promises.lstat(fullPath);
          if (st.isSymbolicLink()) continue;
          if (!filterFn || filterFn(fullPath, entry.name, st)) {
            result.sizeBytes += st.size;
            result.fileCount += 1;
          }
        } catch {
          // Skip inaccessible/disappeared files
        }
      }
    }
  }

  return result;
}

async function clearDirectoryContents(dirPath, { filterFn = null, removeEmptyDirs = true, minDirAgeMs = 0, skipDirFn = null } = {}) {
  const stats = { freedBytes: 0, deletedCount: 0, skippedCount: 0 };
  if (!dirPath) return stats;

  const resolvedRoot = path.resolve(dirPath);
  if (isDriveRoot(resolvedRoot)) {
    throw new Error('Refusing to clear drive root directory');
  }

  try {
    const rootStat = await fs.promises.lstat(resolvedRoot);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) return stats;
  } catch {
    return stats;
  }

  const now = Date.now();

  const walkAndDelete = async (currentDir, isRoot) => {
    let initialDirMtimeMs = null;
    if (!isRoot && removeEmptyDirs && minDirAgeMs > 0) {
      try {
        const preStat = await fs.promises.lstat(currentDir);
        initialDirMtimeMs = preStat.mtimeMs;
      } catch {
        initialDirMtimeMs = null;
      }
    }

    let entries;
    try {
      entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
    } catch {
      stats.skippedCount += 1;
      return;
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        stats.skippedCount += 1;
        continue;
      }

      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (skipDirFn && skipDirFn(fullPath, entry.name)) {
          stats.skippedCount += 1;
          continue;
        }
        if (!filterFn) {
          // Measure before deleting directory subtree so freedBytes is accurate
          const subStats = await getDirStats(fullPath);
          try {
            await fs.promises.rm(fullPath, { recursive: true, force: true });
            stats.freedBytes += subStats.sizeBytes;
            stats.deletedCount += Math.max(1, subStats.fileCount);
          } catch {
            // Fall back to file-by-file cleanup if something inside is locked
            await walkAndDelete(fullPath, false);
          }
        } else {
          await walkAndDelete(fullPath, false);
        }
      } else if (entry.isFile()) {
        let st;
        try {
          st = await fs.promises.lstat(fullPath);
          if (st.isSymbolicLink()) continue;
        } catch {
          continue;
        }

        if (filterFn && !filterFn(fullPath, entry.name, st)) {
          continue;
        }

        try {
          await fs.promises.unlink(fullPath);
          stats.freedBytes += st.size;
          stats.deletedCount += 1;
        } catch {
          stats.skippedCount += 1;
        }
      }
    }

    if (!isRoot && removeEmptyDirs) {
      try {
        const remaining = await fs.promises.readdir(currentDir);
        if (remaining.length === 0) {
          if (minDirAgeMs > 0) {
            const refMtime = initialDirMtimeMs !== null
              ? initialDirMtimeMs
              : (await fs.promises.lstat(currentDir)).mtimeMs;
            if (now - refMtime < minDirAgeMs) return;
          }
          await fs.promises.rmdir(currentDir);
        }
      } catch {
        // Ignore non-empty or locked dir
      }
    }
  };

  await walkAndDelete(resolvedRoot, true);
  return stats;
}

async function getTopLevelMatchingFilesStats(dirPath, nameRegex) {
  const result = { sizeBytes: 0, fileCount: 0, exists: false };
  if (!dirPath) return result;
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    result.exists = true;
    for (const entry of entries) {
      if (entry.isSymbolicLink() || !entry.isFile()) continue;
      if (!nameRegex.test(entry.name)) continue;
      try {
        const st = await fs.promises.lstat(path.join(dirPath, entry.name));
        result.sizeBytes += st.size;
        result.fileCount += 1;
      } catch {
        // Skip
      }
    }
  } catch {
    // Ignore missing dir
  }
  return result;
}

async function deleteTopLevelMatchingFiles(dirPath, nameRegex) {
  const stats = { freedBytes: 0, deletedCount: 0, skippedCount: 0 };
  if (!dirPath) return stats;
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink() || !entry.isFile()) continue;
      if (!nameRegex.test(entry.name)) continue;
      const fullPath = path.join(dirPath, entry.name);
      try {
        const st = await fs.promises.lstat(fullPath);
        await fs.promises.unlink(fullPath);
        stats.freedBytes += st.size;
        stats.deletedCount += 1;
      } catch {
        stats.skippedCount += 1;
      }
    }
  } catch {
    // Ignore missing dir
  }
  return stats;
}

export async function queryRecycleBin(nativeHelperPath) {
  if (process.platform !== 'win32' || !nativeHelperPath || !fs.existsSync(nativeHelperPath)) {
    return { sizeBytes: 0, itemCount: 0 };
  }

  const { error, stdout } = await execFileAsync(nativeHelperPath, ['recycle-info'], { timeout: 8000 });
  if (error || !stdout) {
    return { sizeBytes: 0, itemCount: 0 };
  }

  try {
    const parsed = JSON.parse(stdout.trim());
    return {
      sizeBytes: Math.max(0, Number(parsed.sizeBytes) || 0),
      itemCount: Math.max(0, Number(parsed.itemCount) || 0)
    };
  } catch {
    return { sizeBytes: 0, itemCount: 0 };
  }
}

export async function emptyRecycleBin(nativeHelperPath) {
  if (process.platform !== 'win32' || !nativeHelperPath || !fs.existsSync(nativeHelperPath)) {
    return { success: false, freedBytes: 0, error: 'Native helper unavailable' };
  }

  const before = await queryRecycleBin(nativeHelperPath);
  const { error, stdout } = await execFileAsync(nativeHelperPath, ['recycle-empty'], { timeout: 15000 });
  const text = stdout.trim();
  if (error || text !== 'OK') {
    return { success: false, freedBytes: 0, error: text || error?.message || 'Failed to empty Recycle Bin' };
  }

  const after = await queryRecycleBin(nativeHelperPath);
  return {
    success: true,
    freedBytes: Math.max(0, before.sizeBytes - after.sizeBytes),
    deletedCount: Math.max(0, before.itemCount - after.itemCount),
    skippedCount: 0
  };
}

function getSafeTempDir() {
  try {
    const tmp = canonicalizeWinPath(os.tmpdir());
    if (!tmp || isDriveRoot(tmp)) return null;
    const lower = tmp.toLowerCase();
    if (!lower.includes('temp') && !lower.includes('tmp')) return null;
    return tmp;
  } catch {
    return null;
  }
}

function buildSafeCacheTargets(rustPath, steamPath, libraries) {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const localLowFacepunch = path.join(os.homedir(), 'AppData', 'LocalLow', 'Facepunch Studios LTD', 'Rust');
  const tempFacepunch = path.join(localAppData, 'Temp', 'Facepunch Studios LTD', 'Rust');

  const steamWebCacheDirs = [];
  if (steamPath) {
    steamWebCacheDirs.push(path.join(steamPath, 'appcache', 'httpcache'));
    const configHtmlCache = path.join(steamPath, 'config', 'htmlcache');
    for (const sub of STEAM_HTMLCACHE_SAFE_SUBDIRS) {
      steamWebCacheDirs.push(path.join(configHtmlCache, sub));
    }
  }
  const localSteamHtmlCache = path.join(localAppData, 'Steam', 'htmlcache');
  for (const sub of STEAM_HTMLCACHE_SAFE_SUBDIRS) {
    steamWebCacheDirs.push(path.join(localSteamHtmlCache, sub));
  }

  const shaderCacheDirs = libraries.map((lib) => path.join(lib, 'steamapps', 'shadercache'));
  const tempDir = getSafeTempDir();

  return {
    rust_logs_dumps: {
      id: 'rust_logs_dumps',
      hasRecompileNote: false,
      defaultSelected: true,
      scan: async () => {
        const parts = [];
        if (rustPath) {
          parts.push(await getTopLevelMatchingFilesStats(rustPath, RUST_TOP_LEVEL_LOG_REGEX));
        }
        parts.push(await getDirStats(tempFacepunch));
        parts.push(await getTopLevelMatchingFilesStats(localLowFacepunch, RUST_LOCALLOW_LOG_REGEX));
        parts.push(await getDirStats(path.join(localLowFacepunch, 'Crashes')));
        return {
          sizeBytes: parts.reduce((sum, p) => sum + p.sizeBytes, 0),
          fileCount: parts.reduce((sum, p) => sum + p.fileCount, 0),
          exists: parts.some((p) => p.exists)
        };
      },
      clean: async () => {
        const results = [];
        if (rustPath) {
          results.push(await deleteTopLevelMatchingFiles(rustPath, RUST_TOP_LEVEL_LOG_REGEX));
        }
        results.push(await clearDirectoryContents(tempFacepunch));
        results.push(await deleteTopLevelMatchingFiles(localLowFacepunch, RUST_LOCALLOW_LOG_REGEX));
        results.push(await clearDirectoryContents(path.join(localLowFacepunch, 'Crashes')));
        return mergeCleanStats(results);
      }
    },
    steam_web_cache: {
      id: 'steam_web_cache',
      hasRecompileNote: false,
      defaultSelected: true,
      scan: async () => {
        const uniqueDirs = deduplicatePaths(steamWebCacheDirs);
        const parts = await Promise.all(uniqueDirs.map((d) => getDirStats(d)));
        return {
          sizeBytes: parts.reduce((sum, p) => sum + p.sizeBytes, 0),
          fileCount: parts.reduce((sum, p) => sum + p.fileCount, 0),
          exists: parts.some((p) => p.exists)
        };
      },
      clean: async () => {
        const uniqueDirs = deduplicatePaths(steamWebCacheDirs);
        const results = [];
        for (const d of uniqueDirs) {
          results.push(await clearDirectoryContents(d));
        }
        return mergeCleanStats(results);
      }
    },
    steam_shader_cache: {
      id: 'steam_shader_cache',
      hasRecompileNote: true,
      defaultSelected: false,
      scan: async () => {
        const uniqueDirs = deduplicatePaths(shaderCacheDirs);
        const parts = await Promise.all(uniqueDirs.map((d) => getDirStats(d)));
        return {
          sizeBytes: parts.reduce((sum, p) => sum + p.sizeBytes, 0),
          fileCount: parts.reduce((sum, p) => sum + p.fileCount, 0),
          exists: parts.some((p) => p.exists)
        };
      },
      clean: async () => {
        const uniqueDirs = deduplicatePaths(shaderCacheDirs);
        const results = [];
        for (const d of uniqueDirs) {
          results.push(await clearDirectoryContents(d));
        }
        return mergeCleanStats(results);
      }
    },
    windows_temp_old: {
      id: 'windows_temp_old',
      hasRecompileNote: false,
      defaultSelected: true,
      scan: async () => {
        if (!tempDir) return { sizeBytes: 0, fileCount: 0, exists: false };
        const cutoff = Date.now() - TEMP_AGE_MS;
        const exclusion = createTempExclusionFilter();
        return await getDirStats(
          tempDir,
          (fullPath, name, st) => exclusion.shouldIncludeFile(fullPath, name, st, cutoff),
          { skipDirFn: exclusion.shouldSkipDir }
        );
      },
      clean: async () => {
        if (!tempDir) return { freedBytes: 0, deletedCount: 0, skippedCount: 0 };
        const cutoff = Date.now() - TEMP_AGE_MS;
        const exclusion = createTempExclusionFilter();
        return await clearDirectoryContents(tempDir, {
          filterFn: (fullPath, name, st) => exclusion.shouldIncludeFile(fullPath, name, st, cutoff),
          skipDirFn: exclusion.shouldSkipDir,
          removeEmptyDirs: true,
          minDirAgeMs: TEMP_AGE_MS
        });
      }
    }
  };
}

function deduplicatePaths(pathsList) {
  const seen = new Set();
  const out = [];
  for (const p of pathsList) {
    if (!p) continue;
    const resolved = path.resolve(p);
    const key = resolved.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(resolved);
    }
  }
  return out;
}

function mergeCleanStats(results) {
  return results.reduce(
    (acc, r) => ({
      freedBytes: acc.freedBytes + (r?.freedBytes || 0),
      deletedCount: acc.deletedCount + (r?.deletedCount || 0),
      skippedCount: acc.skippedCount + (r?.skippedCount || 0)
    }),
    { freedBytes: 0, deletedCount: 0, skippedCount: 0 }
  );
}

export async function scanSteamGames(libraries) {
  const gamesById = new Map();

  for (const lib of libraries) {
    const steamappsDir = path.join(lib, 'steamapps');
    let entries;
    try {
      entries = await fs.promises.readdir(steamappsDir, { withFileTypes: true });
    } catch {
      continue;
    }

    const drive = path.parse(lib).root.replace(/\\$/, '');

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const m = entry.name.match(/^appmanifest_(\d+)\.acf$/i);
      if (!m) continue;

      const manifestPath = path.join(steamappsDir, entry.name);
      try {
        const content = await fs.promises.readFile(manifestPath, 'utf8');
        const fields = parseAcfFields(content);
        const appid = String(fields.appid || m[1]);
        const name = (fields.name || '').trim();
        if (!name) continue;

        const installdir = (fields.installdir || '').trim();
        const installPath = installdir ? path.join(steamappsDir, 'common', installdir) : null;
        const exists = installPath ? fs.existsSync(installPath) : false;
        const sizeBytes = Number(fields.sizeondisk) || Number(fields.bytesdownloaded) || 0;
        const lastPlayed = Number(fields.lastplayed) || 0;

        if (!exists && sizeBytes <= 0) continue;

        const gameRecord = {
          appid,
          name,
          sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : 0,
          lastPlayed: Number.isFinite(lastPlayed) && lastPlayed > 0 ? lastPlayed : 0,
          installPath,
          libraryPath: lib,
          drive,
          exists
        };

        const existing = gamesById.get(appid);
        if (!existing || (!existing.exists && gameRecord.exists)) {
          gamesById.set(appid, gameRecord);
        }
      } catch {
        // Skip unreadable manifest
      }
    }
  }

  return Array.from(gamesById.values()).sort((a, b) => b.sizeBytes - a.sizeBytes);
}

function getRustWorkshopPaths(libraries) {
  const paths = [];
  for (const lib of libraries) {
    const candidate = path.join(lib, 'steamapps', 'workshop', 'content', RUST_APP_ID);
    if (fs.existsSync(candidate)) {
      paths.push(candidate);
    }
  }
  return deduplicatePaths(paths);
}

export async function scanStorage({ rustPath, nativeHelperPath }) {
  const [gameStatus, steamInfo] = await Promise.all([
    isAnySteamGameRunning(rustPath),
    getSteamLibraries(rustPath)
  ]);

  const { steamPath, libraries } = steamInfo;
  const mapsPath = rustPath ? path.join(path.resolve(rustPath), 'maps') : null;
  const workshopPaths = getRustWorkshopPaths(libraries);
  const safeCacheDefs = buildSafeCacheTargets(rustPath, steamPath, libraries);

  const [mapsStats, workshopStatsList, recycleBin, safeCaches, steamGames] = await Promise.all([
    mapsPath ? getDirStats(mapsPath) : Promise.resolve({ sizeBytes: 0, fileCount: 0, exists: false }),
    Promise.all(workshopPaths.map((p) => getDirStats(p))),
    queryRecycleBin(nativeHelperPath),
    Promise.all(
      ALLOWED_SAFE_CACHE_IDS.map(async (id) => {
        const def = safeCacheDefs[id];
        const st = await def.scan();
        return {
          id: def.id,
          sizeBytes: st.sizeBytes,
          fileCount: st.fileCount,
          exists: st.exists,
          hasRecompileNote: def.hasRecompileNote,
          defaultSelected: def.defaultSelected
        };
      })
    ),
    scanSteamGames(libraries)
  ]);

  const workshopTotal = workshopStatsList.reduce(
    (acc, item) => ({
      sizeBytes: acc.sizeBytes + item.sizeBytes,
      fileCount: acc.fileCount + item.fileCount,
      exists: acc.exists || item.exists
    }),
    { sizeBytes: 0, fileCount: 0, exists: false }
  );

  return {
    gameStatus,
    rustPath: rustPath || null,
    steamPath: steamPath || null,
    libraries,
    rustMaps: {
      exists: mapsStats.exists,
      path: mapsPath,
      sizeBytes: mapsStats.sizeBytes,
      fileCount: mapsStats.fileCount
    },
    rustWorkshop: {
      exists: workshopTotal.exists,
      paths: workshopPaths,
      sizeBytes: workshopTotal.sizeBytes,
      fileCount: workshopTotal.fileCount
    },
    recycleBin,
    safeCaches,
    steamGames,
    scannedAt: Date.now()
  };
}

export async function cleanRustMaps({ rustPath }) {
  const gameStatus = await isAnySteamGameRunning(rustPath, { forceRefresh: true });
  if (gameStatus.running) {
    return { success: false, blockedByGame: true, gameStatus };
  }

  if (!rustPath) {
    return { success: false, error: 'Rust path is not configured' };
  }

  const resolvedRust = path.resolve(rustPath);
  const mapsDir = path.join(resolvedRust, 'maps');
  if (!mapsDir.toLowerCase().startsWith(resolvedRust.toLowerCase() + path.sep)) {
    return { success: false, error: 'Invalid maps path' };
  }

  if (!fs.existsSync(mapsDir)) {
    return { success: true, freedBytes: 0, deletedCount: 0, skippedCount: 0 };
  }

  const result = await clearDirectoryContents(mapsDir);
  return { success: true, ...result };
}

export async function cleanRustWorkshop({ rustPath }) {
  const gameStatus = await isAnySteamGameRunning(rustPath, { forceRefresh: true });
  if (gameStatus.running) {
    return { success: false, blockedByGame: true, gameStatus };
  }

  const { libraries } = await getSteamLibraries(rustPath);
  const workshopPaths = getRustWorkshopPaths(libraries);
  if (workshopPaths.length === 0) {
    return { success: true, freedBytes: 0, deletedCount: 0, skippedCount: 0 };
  }

  const results = [];
  for (const wPath of workshopPaths) {
    const normalized = path.resolve(wPath);
    if (!normalized.toLowerCase().endsWith(path.join('steamapps', 'workshop', 'content', RUST_APP_ID).toLowerCase())) {
      continue;
    }
    results.push(await clearDirectoryContents(normalized));
  }

  return { success: true, ...mergeCleanStats(results) };
}

export async function cleanRecycleBin({ rustPath, nativeHelperPath }) {
  const gameStatus = await isAnySteamGameRunning(rustPath);
  if (gameStatus.running) {
    return { success: false, blockedByGame: true, gameStatus };
  }

  return await emptyRecycleBin(nativeHelperPath);
}

export async function cleanSafeCache({ rustPath, ids }) {
  const gameStatus = await isAnySteamGameRunning(rustPath, { forceRefresh: true });
  if (gameStatus.running) {
    return { success: false, blockedByGame: true, gameStatus };
  }

  if (!Array.isArray(ids) || ids.length === 0) {
    return { success: false, error: 'No cache targets selected' };
  }

  const validIds = ids.filter((id) => ALLOWED_SAFE_CACHE_IDS.includes(id));
  if (validIds.length === 0) {
    return { success: false, error: 'No valid cache targets selected' };
  }

  const { steamPath, libraries } = await getSteamLibraries(rustPath);
  const defs = buildSafeCacheTargets(rustPath, steamPath, libraries);

  const results = [];
  for (const id of validIds) {
    results.push(await defs[id].clean());
  }

  return { success: true, cleanedIds: validIds, ...mergeCleanStats(results) };
}

export async function validateSteamGamePath(targetPath, rustPathOverride = null) {
  if (!targetPath || typeof targetPath !== 'string') return null;
  if (targetPath.includes('\0') || targetPath.startsWith('\\\\') || targetPath.startsWith('//')) {
    return null;
  }

  const resolvedTarget = path.resolve(targetPath);
  if (resolvedTarget.startsWith('\\\\')) return null;

  let lstat;
  try {
    lstat = fs.lstatSync(resolvedTarget);
  } catch {
    return null;
  }
  if (lstat.isSymbolicLink() || !lstat.isDirectory()) return null;

  let realTarget;
  try {
    realTarget = fs.realpathSync(resolvedTarget);
    if (realTarget.startsWith('\\\\')) return null;
    if (!fs.lstatSync(realTarget).isDirectory()) return null;
  } catch {
    return null;
  }

  const { libraries } = await getSteamLibraries(rustPathOverride);
  const allowedRoots = [];

  for (const lib of libraries) {
    allowedRoots.push(path.resolve(lib, 'steamapps', 'common'));
    allowedRoots.push(path.resolve(lib, 'steamapps', 'workshop', 'content', RUST_APP_ID));
  }
  if (rustPathOverride) {
    allowedRoots.push(path.resolve(rustPathOverride, 'maps'));
  }

  const targetLower = realTarget.toLowerCase();
  const isAllowed = allowedRoots.some((root) => {
    try {
      if (!fs.existsSync(root)) return false;
      const realRoot = fs.realpathSync(root);
      const rel = path.relative(realRoot.toLowerCase(), targetLower);
      return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
    } catch {
      return false;
    }
  });

  return isAllowed ? realTarget : null;
}

export function validateSteamAppId(appid) {
  const str = String(appid ?? '').trim();
  return /^\d+$/.test(str) ? str : null;
}
