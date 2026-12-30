import fs from 'fs';
import path from 'path';

const MAX_VDF_BYTES = 8 * 1024 * 1024;
const LOG_HEAD_BYTES = 16 * 1024;
const RUST_MAIN_APP_ID = '252490';
const RUST_STAGING_APP_ID = '700580';
const NEW_ENGINE_BETA_RE = /new[-_]?engine|ferrite/i;
const FERRITE_BINARY_RE = /^(ferrite|rustengine).*\.(dll|exe)$/i;
const LOG_NEW_ENGINE_RE = /\bFerrite\b|\bRust\s+Engine\b/i;
const LOG_LEGACY_ENGINE_RE = /Initialize engine version:\s*\d{4}\.|\bUnityEngine\b/i;
const FPS_LIMIT_LINE_RE = /^\s*fps\.limit\s+"?(-?\d+(?:\.\d+)?)"?\s*$/i;
const FPS_LIMIT_ANY_RE = /^\s*fps\.limit(?:\s+.*)?$/i;
const VSYNC_LINE_RE = /^\s*graphics\.vsync\s+"?([^"\s]+)"?\s*$/i;
const LAUNCH_FPS_LIMIT_RE = /[+-]fps\.limit\s+"?(-?\d+)"?/i;

function isRegularFileNoSymlink(filePath) {
  try {
    const stat = fs.lstatSync(filePath);
    return !stat.isSymbolicLink() && stat.isFile();
  } catch {
    return false;
  }
}

function isRealDirNoSymlink(dirPath) {
  try {
    const stat = fs.lstatSync(dirPath);
    return !stat.isSymbolicLink() && stat.isDirectory();
  } catch {
    return false;
  }
}

function readFileHeadUtf8(filePath, maxBytes = LOG_HEAD_BYTES) {
  if (!isRegularFileNoSymlink(filePath)) return null;
  let fd = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(maxBytes);
    const bytesRead = fs.readSync(fd, buffer, 0, maxBytes, 0);
    if (bytesRead <= 0) return '';
    return buffer.subarray(0, bytesRead).toString('utf8');
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close errors
      }
    }
  }
}

/**
 * Computes a recommended FPS cap slightly below the monitor's refresh rate.
 * Examples: 60->58, 75->72, 100->97, 120->116, 144->140, 165->160, 180->175, 240->233, 360->350.
 */
export function calculateRecommendedFpsLimit(refreshRate) {
  const hz = Math.round(Number(refreshRate) || 0);
  if (!Number.isFinite(hz) || hz < 30) return null;
  const margin = hz <= 65 ? 2 : Math.max(3, Math.min(10, Math.round(hz * 0.03)));
  return Math.max(30, hz - margin);
}

/**
 * Parses fps.limit and graphics.vsync from Rust client.cfg text.
 * Last valid occurrence wins, matching Rust ConVar behavior.
 */
export function parseClientCfgFrameSettings(cfgContent) {
  let fpsLimit = null;
  let fpsLimitRaw = null;
  let vsyncEnabled = false;

  if (typeof cfgContent !== 'string' || cfgContent.length === 0) {
    return { fpsLimit, fpsLimitRaw, vsyncEnabled };
  }

  const lines = cfgContent.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//')) continue;

    const fpsMatch = trimmed.match(FPS_LIMIT_LINE_RE);
    if (fpsMatch) {
      const parsed = Number(fpsMatch[1]);
      if (Number.isFinite(parsed)) {
        fpsLimit = Math.round(parsed);
        fpsLimitRaw = fpsMatch[1];
      }
      continue;
    }

    const vsyncMatch = trimmed.match(VSYNC_LINE_RE);
    if (vsyncMatch) {
      const rawVal = vsyncMatch[1].trim().toLowerCase();
      if (rawVal === 'true' || rawVal === '1' || rawVal === '2') {
        vsyncEnabled = true;
      } else if (rawVal === 'false' || rawVal === '0') {
        vsyncEnabled = false;
      }
    }
  }

  return { fpsLimit, fpsLimitRaw, vsyncEnabled };
}

/**
 * Updates or removes fps.limit in client.cfg while preserving dominant line endings
 * and removing duplicate fps.limit entries.
 */
export function patchClientCfgFpsLimit(cfgContent, nextLimitValue) {
  const source = typeof cfgContent === 'string' ? cfgContent : '';
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.length > 0 ? source.split(/\r?\n/) : [];

  const matchingIndices = [];
  for (let i = 0; i < lines.length; i++) {
    if (FPS_LIMIT_ANY_RE.test(lines[i])) {
      matchingIndices.push(i);
    }
  }

  if (nextLimitValue === null) {
    const filtered = lines.filter((line) => !FPS_LIMIT_ANY_RE.test(line));
    while (filtered.length > 0 && filtered[filtered.length - 1].trim() === '') {
      filtered.pop();
    }
    return filtered.length > 0 ? `${filtered.join(eol)}${eol}` : '';
  }

  const numeric = Number(nextLimitValue);
  if (!Number.isFinite(numeric) || !Number.isInteger(numeric) || numeric < 0) {
    throw new RangeError('FPS limit must be null or a non-negative integer');
  }

  const formattedLine = `fps.limit "${numeric}"`;
  if (matchingIndices.length > 0) {
    const lastIdx = matchingIndices[matchingIndices.length - 1];
    const earlierDupes = new Set(matchingIndices.slice(0, -1));
    const nextLines = [];
    for (let i = 0; i < lines.length; i++) {
      if (earlierDupes.has(i)) continue;
      if (i === lastIdx) {
        nextLines.push(formattedLine);
      } else {
        nextLines.push(lines[i]);
      }
    }
    while (nextLines.length > 0 && nextLines[nextLines.length - 1].trim() === '') {
      nextLines.pop();
    }
    return `${nextLines.join(eol)}${eol}`;
  }

  const nextLines = [...lines];
  while (nextLines.length > 0 && nextLines[nextLines.length - 1].trim() === '') {
    nextLines.pop();
  }
  nextLines.push(formattedLine);
  return `${nextLines.join(eol)}${eol}`;
}

/**
 * Lightweight tokenizer for Valve VDF/ACF text files.
 * Calls onPair(sectionStackLower, keyLower, value) for each key-value entry.
 */
function walkVdfPairs(content, onPair) {
  if (typeof content !== 'string' || content.length === 0) return;

  const len = content.length;
  let i = 0;
  const stack = [];
  let pendingKey = null;

  const skipWhitespaceAndComments = () => {
    while (i < len) {
      const ch = content[i];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        i++;
      } else if (ch === '/' && content[i + 1] === '/') {
        i += 2;
        while (i < len && content[i] !== '\n') i++;
      } else {
        break;
      }
    }
  };

  const readQuoted = () => {
    i++; // opening quote
    let out = '';
    while (i < len) {
      const ch = content[i];
      if (ch === '\\' && i + 1 < len) {
        const next = content[i + 1];
        if (next === '"' || next === '\\') {
          out += next;
          i += 2;
          continue;
        }
        if (next === 'n') {
          out += '\n';
          i += 2;
          continue;
        }
        if (next === 't') {
          out += '\t';
          i += 2;
          continue;
        }
      }
      if (ch === '"') {
        i++;
        return out;
      }
      out += ch;
      i++;
    }
    return out;
  };

  const readBareToken = () => {
    const start = i;
    while (i < len) {
      const ch = content[i];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '{' || ch === '}' || ch === '"') {
        break;
      }
      i++;
    }
    return content.slice(start, i);
  };

  while (i < len) {
    skipWhitespaceAndComments();
    if (i >= len) break;

    const ch = content[i];
    if (ch === '{') {
      stack.push(pendingKey !== null ? pendingKey.toLowerCase() : '');
      pendingKey = null;
      i++;
      continue;
    }
    if (ch === '}') {
      if (stack.length > 0) stack.pop();
      pendingKey = null;
      i++;
      continue;
    }

    const token = ch === '"' ? readQuoted() : readBareToken();
    if (pendingKey === null) {
      pendingKey = token;
    } else {
      onPair(stack, pendingKey.toLowerCase(), token);
      pendingKey = null;
    }
  }
}

/**
 * Extracts key fields from a Steam appmanifest_*.acf file.
 */
export function parseSteamAcfManifest(acfContent) {
  let appId = null;
  let name = null;
  let installDir = null;
  let userConfigBetaKey = null;
  let mountedConfigBetaKey = null;

  walkVdfPairs(acfContent, (stack, key, value) => {
    if (stack.length === 1 && stack[0] === 'appstate') {
      if (key === 'appid') appId = value.trim();
      else if (key === 'name') name = value;
      else if (key === 'installdir') installDir = value;
    } else if (stack.length === 2 && stack[0] === 'appstate' && key === 'betakey') {
      if (stack[1] === 'userconfig') {
        userConfigBetaKey = value.trim();
      } else if (stack[1] === 'mountedconfig') {
        mountedConfigBetaKey = value.trim();
      }
    }
  });

  const betaKey = userConfigBetaKey || mountedConfigBetaKey || null;
  return { appId, name, installDir, betaKey };
}

/**
 * Scans Steam userdata/<id>/config/localconfig.vdf (read-only) for +fps.limit or -fps.limit LaunchOptions.
 */
export function parseSteamLaunchOptionsFpsLimit(steamPath, appId = RUST_MAIN_APP_ID) {
  const empty = { detected: false, value: null, raw: null };
  if (!steamPath || typeof steamPath !== 'string') return empty;

  const targetAppId = String(appId || RUST_MAIN_APP_ID).toLowerCase();
  const userdataDir = path.join(steamPath, 'userdata');
  if (!isRealDirNoSymlink(userdataDir)) return empty;

  const candidates = [];
  try {
    const entries = fs.readdirSync(userdataDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      const vdfPath = path.join(userdataDir, entry.name, 'config', 'localconfig.vdf');
      if (!isRegularFileNoSymlink(vdfPath)) continue;
      const stat = fs.lstatSync(vdfPath);
      if (stat.size > MAX_VDF_BYTES) continue;
      candidates.push({ vdfPath, mtimeMs: stat.mtimeMs });
    }
  } catch {
    return empty;
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const candidate of candidates) {
    try {
      const content = fs.readFileSync(candidate.vdfPath, 'utf8');
      let launchOptions = null;

      walkVdfPairs(content, (stack, key, value) => {
        if (launchOptions !== null) return;
        if (key !== 'launchoptions') return;
        const len = stack.length;
        if (len >= 2 && stack[len - 1] === targetAppId && stack[len - 2] === 'apps') {
          launchOptions = value;
        }
      });

      if (typeof launchOptions === 'string' && launchOptions.trim().length > 0) {
        const match = launchOptions.match(LAUNCH_FPS_LIMIT_RE);
        if (match) {
          const parsed = Number(match[1]);
          if (Number.isFinite(parsed)) {
            return {
              detected: true,
              value: Math.round(parsed),
              raw: match[0]
            };
          }
        }
      }
    } catch {
      // Ignore unreadable or malformed localconfig.vdf
    }
  }

  return empty;
}

/**
 * Read-only detection of installed Rust engine ('new' | 'legacy' | 'unknown').
 */
export function detectRustEngine(rustPath) {
  const empty = {
    engine: 'unknown',
    confidence: 'low',
    source: 'none',
    branch: null,
    appId: null,
    markers: {
      hasUnityPlayer: false,
      hasUnityDataDir: false,
      hasVulkanDll: false,
      hasFerriteBinary: false,
      logEngineSignature: null
    }
  };

  if (!rustPath || typeof rustPath !== 'string') return empty;
  if (!isRealDirNoSymlink(rustPath)) return empty;

  const resolvedRust = path.resolve(rustPath);
  const folderName = path.basename(resolvedRust);
  const parentCommon = path.dirname(resolvedRust);
  const steamappsDir = path.dirname(parentCommon);

  // Step A: Inspect Steam appmanifest files when located inside steamapps/common/<folder>
  let matchedManifest = null;
  if (path.basename(steamappsDir).toLowerCase() === 'steamapps' && isRealDirNoSymlink(steamappsDir)) {
    const manifestIds = [RUST_MAIN_APP_ID, RUST_STAGING_APP_ID];
    const parsedManifests = [];

    for (const id of manifestIds) {
      const acfPath = path.join(steamappsDir, `appmanifest_${id}.acf`);
      if (!isRegularFileNoSymlink(acfPath)) continue;
      try {
        const stat = fs.lstatSync(acfPath);
        if (stat.size > MAX_VDF_BYTES) continue;
        const content = fs.readFileSync(acfPath, 'utf8');
        const parsed = parseSteamAcfManifest(content);
        parsedManifests.push({ ...parsed, fileAppId: id });
      } catch {
        // Ignore manifest read failure
      }
    }

    matchedManifest = parsedManifests.find(
      (m) => m.installDir && m.installDir.toLowerCase() === folderName.toLowerCase()
    ) || null;

    if (!matchedManifest && parsedManifests.length > 0) {
      const preferredId = /staging/i.test(folderName) ? RUST_STAGING_APP_ID : RUST_MAIN_APP_ID;
      matchedManifest = parsedManifests.find((m) => m.fileAppId === preferredId) || parsedManifests[0];
    }
  }

  const appId = matchedManifest?.appId || matchedManifest?.fileAppId || null;
  const betaKey = matchedManifest?.betaKey || null;

  // Step B: Inspect read-only file and log-head markers inside the Rust folder
  const hasUnityPlayer = isRegularFileNoSymlink(path.join(resolvedRust, 'UnityPlayer.dll'));
  const hasUnityDataDir = isRealDirNoSymlink(path.join(resolvedRust, 'RustClient_Data'));
  const hasVulkanDll = isRegularFileNoSymlink(path.join(resolvedRust, 'vulkan-1.dll'));

  let hasFerriteBinary = false;
  try {
    const entries = fs.readdirSync(resolvedRust, { withFileTypes: true });
    hasFerriteBinary = entries.some(
      (entry) => entry.isFile() && !entry.isSymbolicLink() && FERRITE_BINARY_RE.test(entry.name)
    );
  } catch {
    hasFerriteBinary = false;
  }

  let logEngineSignature = null;
  const logCandidates = [
    path.join(resolvedRust, 'Logs', 'output.log'),
    path.join(resolvedRust, 'output_log.txt'),
    path.join(resolvedRust, 'output_log.last.txt')
  ];
  for (const logPath of logCandidates) {
    const head = readFileHeadUtf8(logPath, LOG_HEAD_BYTES);
    if (head === null) continue;
    if (LOG_NEW_ENGINE_RE.test(head)) {
      logEngineSignature = 'new';
    } else if (LOG_LEGACY_ENGINE_RE.test(head)) {
      logEngineSignature = 'legacy';
    }
    break;
  }

  const markers = {
    hasUnityPlayer,
    hasUnityDataDir,
    hasVulkanDll,
    hasFerriteBinary,
    logEngineSignature
  };

  // Classification (guards against false positives when Unity runs with Vulkan)
  if (betaKey && NEW_ENGINE_BETA_RE.test(betaKey)) {
    return {
      engine: 'new',
      confidence: 'high',
      source: 'steam_manifest',
      branch: betaKey,
      appId,
      markers
    };
  }

  if (hasFerriteBinary || (!hasUnityPlayer && (hasVulkanDll || logEngineSignature === 'new'))) {
    return {
      engine: 'new',
      confidence: 'high',
      source: 'file_markers',
      branch: betaKey || 'main',
      appId,
      markers
    };
  }

  if (hasUnityPlayer || hasUnityDataDir || logEngineSignature === 'legacy') {
    return {
      engine: 'legacy',
      confidence: 'high',
      source: 'file_markers',
      branch: betaKey || 'main',
      appId,
      markers
    };
  }

  return {
    engine: 'unknown',
    confidence: 'low',
    source: 'none',
    branch: betaKey || null,
    appId,
    markers
  };
}

/**
 * Normalizes Electron Display objects (or plain mock objects) into a renderer-safe array.
 */
export function normalizeDisplays(rawDisplays = [], primaryDisplayId = null) {
  if (!Array.isArray(rawDisplays) || rawDisplays.length === 0) return [];

  const hasExplicitPrimary = primaryDisplayId != null || rawDisplays.some((d) => d && (d.isPrimary || d.primary));

  return rawDisplays.map((d, i) => {
    const id = String(d?.id ?? i + 1);
    const scale = Number(d?.scaleFactor) > 0 ? Number(d.scaleFactor) : 1;
    const rawWidth = Number(d?.size?.width ?? d?.bounds?.width ?? d?.width) || 0;
    const rawHeight = Number(d?.size?.height ?? d?.bounds?.height ?? d?.height) || 0;
    const width = d?.size || d?.bounds ? Math.round(rawWidth * scale) : Math.round(rawWidth);
    const height = d?.size || d?.bounds ? Math.round(rawHeight * scale) : Math.round(rawHeight);
    const refreshRate = Math.round(Number(d?.displayFrequency ?? d?.refreshRate) || 0);
    const isPrimary = primaryDisplayId != null
      ? id === String(primaryDisplayId)
      : hasExplicitPrimary
        ? Boolean(d?.isPrimary || d?.primary)
        : i === 0;
    const label = typeof d?.label === 'string' && d.label.trim().length > 0
      ? d.label.trim()
      : `#${i + 1}`;

    return {
      id,
      index: i + 1,
      label,
      width,
      height,
      refreshRate,
      isPrimary
    };
  });
}

/**
 * Performs passive read-only frame pacing analysis for Rust.
 */
export function analyzeFramePacing({
  rustPath,
  displays = [],
  primaryDisplayId = null,
  savedState = {},
  selectedDisplayId = null,
  steamPath = null
} = {}) {
  if (!rustPath || typeof rustPath !== 'string') {
    return { rustFound: false, bannerMode: 'none' };
  }

  const safeSavedState = savedState && typeof savedState === 'object' ? savedState : {};
  const engineInfo = detectRustEngine(rustPath);
  const normalizedDisplays = normalizeDisplays(displays, primaryDisplayId);

  let cfgContent = '';
  const cfgPath = path.join(rustPath, 'cfg', 'client.cfg');
  if (isRegularFileNoSymlink(cfgPath)) {
    try {
      cfgContent = fs.readFileSync(cfgPath, 'utf8');
    } catch {
      cfgContent = '';
    }
  }

  const cfg = parseClientCfgFrameSettings(cfgContent);
  const steamLaunchOverride = parseSteamLaunchOptionsFpsLimit(steamPath, engineInfo.appId || RUST_MAIN_APP_ID);

  const pickById = (id) => {
    if (id == null || id === '') return null;
    const target = String(id);
    return normalizedDisplays.find((d) => d.id === target) || null;
  };

  const activeDisplay =
    pickById(selectedDisplayId) ||
    pickById(safeSavedState.displayId) ||
    normalizedDisplays.find((d) => d.isPrimary) ||
    normalizedDisplays[0] ||
    null;

  const recommendedFpsLimit = activeDisplay ? calculateRecommendedFpsLimit(activeDisplay.refreshRate) : null;
  const effectiveFpsLimit = steamLaunchOverride.detected ? steamLaunchOverride.value : cfg.fpsLimit;
  const isUncapped = effectiveFpsLimit === null || effectiveFpsLimit <= 0;
  const hasValidHz = Boolean(activeDisplay && activeDisplay.refreshRate >= 30);
  const isLimitAboveOrEqualHz = Boolean(hasValidHz && (isUncapped || effectiveFpsLimit >= activeDisplay.refreshRate));
  const isOptimizedNow = Boolean(
    hasValidHz &&
    effectiveFpsLimit !== null &&
    effectiveFpsLimit > 0 &&
    effectiveFpsLimit < activeDisplay.refreshRate
  );
  const hasProblem = Boolean(engineInfo.engine === 'new' && hasValidHz && isLimitAboveOrEqualHz && !cfg.vsyncEnabled);
  const needsRevert = Boolean(
    safeSavedState.enabled &&
    engineInfo.engine === 'legacy' &&
    Number.isFinite(safeSavedState.appliedFpsLimit) &&
    cfg.fpsLimit === safeSavedState.appliedFpsLimit
  );

  let bannerMode = 'none';
  if (needsRevert && !safeSavedState.revertDismissed) {
    bannerMode = 'revert';
  } else if (hasProblem && !safeSavedState.dismissed) {
    bannerMode = 'optimize';
  }

  return {
    rustFound: true,
    rustPath,
    engineInfo,
    displays: normalizedDisplays,
    activeDisplay,
    currentFpsLimit: cfg.fpsLimit,
    effectiveFpsLimit,
    vsyncEnabled: cfg.vsyncEnabled,
    steamLaunchOverride,
    recommendedFpsLimit,
    isUncapped,
    isLimitAboveOrEqualHz,
    isOptimizedNow,
    hasProblem,
    needsRevert,
    bannerMode,
    savedState: safeSavedState
  };
}
