import { app, BrowserWindow, ipcMain, dialog, globalShortcut, shell, protocol, screen, safeStorage, Tray, Menu, nativeImage, session } from 'electron';
import path from 'path';
import fs from 'fs';
import child_process from 'child_process';
import { fileURLToPath } from 'url';
import os from 'os';
import crypto from 'crypto';
import http from 'http';
import https from 'https';
import Store from 'electron-store';
import { AssetManager } from './assetManager.js';
import { logger } from './logger.js';
import { OverlayNotificationManager } from './overlayManager.js';
import { PowerOutageMonitor } from './powerOutageMonitor.js';
import { BatteryManager } from './batteryManager.js';
import { SeasonalOverlayManager } from './seasonalOverlay.js';
import { AccountManager } from './accountManager.js';
import { configureProcessMonitor } from './processMonitor.js';
import {
  isAnySteamGameRunning,
  getSteamLibraries,
  scanStorage,
  cleanRustMaps,
  cleanRustWorkshop,
  cleanRecycleBin,
  cleanSafeCache,
  validateSteamGamePath,
  validateSteamAppId
} from './cleaner.js';
import {
  analyzeFramePacing,
  parseClientCfgFrameSettings,
  patchClientCfgFpsLimit
} from './framePacing.js';
import {
  findVerifiedForwardingTarget,
  findLatestSafeInstalledExeSync
} from './launcherGuard.js';
import { resolveAndValidateHost } from './ssrfGuard.js';

// Allow Web Audio API playback in non-focusable seasonal overlay without user gesture
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'hub-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }
]);

const store = new Store({ name: 'industrial-hub-config' });

if (process.argv.includes('--force-main-channel')) {
  console.log("Installer mode detected via argument. Forcing updateChannel to main in electron-store.");
  store.set('updateChannel', 'main');
}

let assetManager = null;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = !app.isPackaged && process.env.NODE_ENV === 'development';

const DIST_DIR = path.resolve(__dirname, '../dist');
const SECRET_STORE_KEYS = new Set([
  'dev_encrypted_key',
  'device_token_encrypted',
  'clan_secret_encrypted'
]);
const PROTECTED_STORE_SET_KEYS = new Set([
  'rustPath',
  'framePacingState',
  'dev_encrypted_key',
  'device_token_encrypted',
  'clan_secret_encrypted'
]);
const ALLOWED_CFG_RELATIVE_RE = /^(?:keys\.cfg|client\.cfg|industrial_hub_backups\/(?:keys|client)_(?:original_backup|backup_\d+)\.cfg)$/i;
const APP_VERSION_DIR_RE = /^app-\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/;
const ADMIN_API_PROD_ORIGIN = 'https://industrial-hub.duckdns.org';
const ADMIN_API_DEV_ORIGIN = 'http://127.0.0.1:8080';

let inMemoryDevKey = null;
let inMemoryDeviceToken = null;
let inMemoryClanSecret = null;
let pendingRestartPayload = null;
let isApplyingExeUpdate = false;
let isApplyingDeferredUpdate = false;
let transcriptSessionConfigured = false;
let defaultSessionPermissionsConfigured = false;
let deviceIdAclHardened = false;
let deviceIdAclHardeningInFlight = false;
let startupSyncTimer = null;
let gammaDisplayChangeTimer = null;
let gammaDisplayListenerAttached = false;

function isUncPath(p) {
  if (typeof p !== 'string') return false;
  return p.startsWith('\\\\') || p.startsWith('//') || /^\\\\\?\\UNC\\/i.test(p);
}

function safeRealpath(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}

function isPathInsideDir(targetPath, baseDir) {
  if (!targetPath || !baseDir) return false;
  const normBase = process.platform === 'win32' ? baseDir.toLowerCase() : baseDir;
  const normTarget = process.platform === 'win32' ? targetPath.toLowerCase() : targetPath;
  const rel = path.relative(normBase, normTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function isSafeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {}
  return null;
}

function isAllowedAppUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (isDev && (parsed.origin === 'http://localhost:5173' || parsed.origin === 'http://127.0.0.1:5173')) {
      return true;
    }
    if (parsed.protocol === 'file:') {
      const filePath = fileURLToPath(parsed);
      const resolvedFile = safeRealpath(filePath) || path.resolve(filePath);
      const resolvedDist = safeRealpath(DIST_DIR) || DIST_DIR;
      return isPathInsideDir(resolvedFile, resolvedDist);
    }
  } catch {}
  return false;
}

function assertTrustedSender(event) {
  const frame = event?.senderFrame;
  const frameUrl = frame ? frame.url : '';
  if (!frame || frame !== event.sender.mainFrame || !isAllowedAppUrl(frameUrl)) {
    logger?.warn?.(`[Security] Blocked IPC from untrusted sender frame: ${frameUrl || '(none)'}`);
    throw new Error('Unauthorized IPC sender');
  }
}

function handleSecureIpc(channel, handler) {
  ipcMain.handle(channel, async (event, ...args) => {
    assertTrustedSender(event);
    return await handler(event, ...args);
  });
}

function isSecretStoreKey(key) {
  if (typeof key !== 'string') return true;
  for (const secretKey of SECRET_STORE_KEYS) {
    if (key === secretKey || key.startsWith(`${secretKey}.`)) return true;
  }
  return false;
}

function isProtectedSetKey(key) {
  if (typeof key !== 'string' || !key.trim()) return true;
  for (const protectedKey of PROTECTED_STORE_SET_KEYS) {
    if (key === protectedKey || key.startsWith(`${protectedKey}.`)) return true;
  }
  return false;
}

function validateRustInstallDir(rawPath) {
  if (!rawPath || typeof rawPath !== 'string' || rawPath.includes('\0')) {
    return { valid: false, error: 'Укажите корректный путь к папке Rust' };
  }
  let cleaned = rawPath.trim().replace(/^["']|["']$/g, '');
  if (!cleaned || isUncPath(cleaned)) {
    return { valid: false, error: 'Сетевые UNC-пути запрещены' };
  }

  const lowerCleaned = cleaned.toLowerCase();
  if (lowerCleaned.endsWith('\\cfg\\client.cfg') || lowerCleaned.endsWith('/cfg/client.cfg')) {
    cleaned = cleaned.slice(0, -15);
  } else if (lowerCleaned.endsWith('\\cfg\\keys.cfg') || lowerCleaned.endsWith('/cfg/keys.cfg')) {
    cleaned = cleaned.slice(0, -13);
  } else if (lowerCleaned.endsWith('\\client.cfg') || lowerCleaned.endsWith('/client.cfg')) {
    cleaned = cleaned.slice(0, -11);
  } else if (lowerCleaned.endsWith('\\keys.cfg') || lowerCleaned.endsWith('/keys.cfg')) {
    cleaned = cleaned.slice(0, -9);
  } else if (lowerCleaned.endsWith('\\cfg') || lowerCleaned.endsWith('/cfg')) {
    cleaned = cleaned.slice(0, -4);
  }

  if (!path.isAbsolute(cleaned) || isUncPath(cleaned)) {
    return { valid: false, error: 'Путь должен быть абсолютным локальным путём' };
  }
  if (process.platform === 'win32' && !/^[a-zA-Z]:\\/.test(path.resolve(cleaned))) {
    return { valid: false, error: 'Путь должен находиться на локальном диске' };
  }

  const resolved = path.resolve(cleaned);
  if (isUncPath(resolved)) {
    return { valid: false, error: 'Сетевые UNC-пути запрещены' };
  }
  const parsedRoot = path.parse(resolved).root;
  if (resolved.toLowerCase() === parsedRoot.toLowerCase()) {
    return { valid: false, error: 'Нельзя выбрать корневой каталог диска' };
  }

  let lstat;
  try {
    lstat = fs.lstatSync(resolved);
  } catch {
    return { valid: false, error: 'Указанная папка не существует' };
  }
  if (lstat.isSymbolicLink() || !lstat.isDirectory()) {
    return { valid: false, error: 'Путь должен указывать на реальную папку (символические ссылки запрещены)' };
  }

  const realDir = safeRealpath(resolved);
  if (!realDir || isUncPath(realDir)) {
    return { valid: false, error: 'Не удалось проверить канонический путь папки' };
  }

  // Reject Windows system / sensitive directories
  if (process.platform === 'win32') {
    const winDir = safeRealpath(process.env.WINDIR || 'C:\\Windows') || path.resolve(process.env.WINDIR || 'C:\\Windows');
    const progData = safeRealpath(process.env.ProgramData || 'C:\\ProgramData') || path.resolve(process.env.ProgramData || 'C:\\ProgramData');
    const appDataDir = safeRealpath(app.getPath('appData')) || path.resolve(app.getPath('appData'));
    const tempDir = safeRealpath(os.tmpdir()) || path.resolve(os.tmpdir());
    const forbiddenSubtrees = [winDir, progData, appDataDir, tempDir].filter(Boolean);
    for (const forbidden of forbiddenSubtrees) {
      if (isPathInsideDir(realDir, forbidden)) {
        return { valid: false, error: 'Системные каталоги запрещены для выбора в качестве папки Rust' };
      }
    }
    const exactForbidden = [
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
      os.homedir(),
      path.dirname(os.homedir())
    ].filter(Boolean).map((d) => (safeRealpath(d) || path.resolve(d)).toLowerCase());
    if (exactForbidden.includes(realDir.toLowerCase())) {
      return { valid: false, error: 'Выберите конкретную папку установки Rust, а не системный каталог' };
    }
  }

  // Verify genuine Rust installation markers
  let hasRustMarker = false;
  try {
    const rustClientExe = path.join(realDir, 'RustClient.exe');
    const rustExe = path.join(realDir, 'Rust.exe');
    const rustDataDir = path.join(realDir, 'RustClient_Data');
    const bundlesDir = path.join(realDir, 'Bundles');
    const cfgDir = path.join(realDir, 'cfg');

    if (fs.existsSync(rustClientExe) || fs.existsSync(rustExe)) {
      hasRustMarker = true;
    } else if (fs.existsSync(rustDataDir) && !fs.lstatSync(rustDataDir).isSymbolicLink() && fs.lstatSync(rustDataDir).isDirectory()) {
      hasRustMarker = true;
    } else if (
      fs.existsSync(bundlesDir) && !fs.lstatSync(bundlesDir).isSymbolicLink() && fs.lstatSync(bundlesDir).isDirectory() &&
      fs.existsSync(cfgDir) && !fs.lstatSync(cfgDir).isSymbolicLink() && fs.lstatSync(cfgDir).isDirectory()
    ) {
      hasRustMarker = true;
    }
  } catch {
    hasRustMarker = false;
  }

  if (!hasRustMarker) {
    return { valid: false, error: 'Выбранная папка не похожа на установку Rust (не найдены RustClient.exe / RustClient_Data)' };
  }

  // Ensure existing cfg subfolder is a real directory inside realDir (not a symlink)
  const existingCfg = path.join(realDir, 'cfg');
  if (fs.existsSync(existingCfg)) {
    try {
      const cfgStat = fs.lstatSync(existingCfg);
      if (cfgStat.isSymbolicLink() || !cfgStat.isDirectory()) {
        return { valid: false, error: 'Подпапка cfg повреждена или является символической ссылкой' };
      }
      const cfgReal = safeRealpath(existingCfg);
      if (!cfgReal || !isPathInsideDir(cfgReal, realDir)) {
        return { valid: false, error: 'Подпапка cfg выходит за пределы папки Rust' };
      }
    } catch {
      return { valid: false, error: 'Не удалось проверить подпапку cfg' };
    }
  }

  return { valid: true, path: realDir };
}

function resolveTrustedRustDir() {
  const stored = store.get('rustPath');
  if (!stored || typeof stored !== 'string') return null;
  const check = validateRustInstallDir(stored);
  return check.valid ? check.path : null;
}

function resolveTrustedCfgTarget(relativeFilename, { createParents = false } = {}) {
  if (!relativeFilename || typeof relativeFilename !== 'string' || relativeFilename.includes('\0')) {
    return null;
  }
  const rustRootReal = resolveTrustedRustDir();
  if (!rustRootReal) return null;

  const trimmed = relativeFilename.trim();
  if (!trimmed || path.isAbsolute(trimmed) || isUncPath(trimmed) || /^[a-zA-Z]:/.test(trimmed)) {
    return null;
  }

  const normRel = trimmed.replace(/\\/g, '/');
  if (normRel.split('/').some((seg) => seg === '..' || seg === '.' || seg === '')) {
    return null;
  }
  if (!ALLOWED_CFG_RELATIVE_RE.test(normRel)) {
    return null;
  }

  const cfgDir = path.join(rustRootReal, 'cfg');
  if (!fs.existsSync(cfgDir)) {
    if (!createParents) return { rustRootReal, cfgDirReal: null, targetPath: null, exists: false };
    fs.mkdirSync(cfgDir, { recursive: true });
  }
  const cfgStat = fs.lstatSync(cfgDir);
  if (cfgStat.isSymbolicLink() || !cfgStat.isDirectory()) return null;
  const cfgDirReal = safeRealpath(cfgDir);
  if (!cfgDirReal || !isPathInsideDir(cfgDirReal, rustRootReal)) return null;

  const segments = normRel.split('/');
  if (segments.length === 2 && segments[0].toLowerCase() === 'industrial_hub_backups') {
    const backupsDir = path.join(cfgDirReal, 'industrial_hub_backups');
    if (!fs.existsSync(backupsDir)) {
      if (!createParents) return { rustRootReal, cfgDirReal, targetPath: null, exists: false };
      fs.mkdirSync(backupsDir, { recursive: true });
    }
    const bStat = fs.lstatSync(backupsDir);
    if (bStat.isSymbolicLink() || !bStat.isDirectory()) return null;
    const bReal = safeRealpath(backupsDir);
    if (!bReal || !isPathInsideDir(bReal, cfgDirReal)) return null;
  }

  const candidatePath = path.join(cfgDirReal, ...segments);
  if (!isPathInsideDir(candidatePath, cfgDirReal)) return null;

  if (fs.existsSync(candidatePath)) {
    const fileStat = fs.lstatSync(candidatePath);
    if (fileStat.isSymbolicLink() || !fileStat.isFile()) return null;
    const fileReal = safeRealpath(candidatePath);
    if (!fileReal || !isPathInsideDir(fileReal, cfgDirReal)) return null;
    return { rustRootReal, cfgDirReal, targetPath: fileReal, exists: true };
  }

  return { rustRootReal, cfgDirReal, targetPath: candidatePath, exists: false };
}

function extractRelativeCfgFromFullPath(inputPath, rustRootReal) {
  if (!inputPath || typeof inputPath !== 'string' || inputPath.includes('\0') || isUncPath(inputPath)) {
    return null;
  }
  const cfgBase = path.resolve(rustRootReal, 'cfg');
  const resolved = path.resolve(inputPath);
  const baseLower = (process.platform === 'win32' ? cfgBase.toLowerCase() : cfgBase) + path.sep;
  const resolvedLower = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  if (!resolvedLower.startsWith(baseLower)) {
    return null;
  }
  return resolved.slice(cfgBase.length + 1);
}

function getDecryptedDevKey() {
  if (inMemoryDevKey) return inMemoryDevKey;
  try {
    const stored = store.get('dev_encrypted_key');
    if (!stored) return null;
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
      return null;
    }
    if (typeof stored === 'object' && stored.enc === 'dpapi' && typeof stored.data === 'string') {
      return safeStorage.decryptString(Buffer.from(stored.data, 'base64')) || null;
    }
    if (typeof stored === 'string') {
      // Attempt strict DPAPI decrypt for existing DPAPI-encrypted strings (no Base64 fallback)
      return safeStorage.decryptString(Buffer.from(stored, 'base64')) || null;
    }
  } catch {
    return null;
  }
  return null;
}

function getDecryptedDeviceToken() {
  if (inMemoryDeviceToken) return inMemoryDeviceToken;
  try {
    const stored = store.get('device_token_encrypted');
    if (!stored) return null;
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
      return null;
    }
    if (typeof stored === 'object' && stored.enc === 'dpapi' && typeof stored.data === 'string') {
      return safeStorage.decryptString(Buffer.from(stored.data, 'base64')) || null;
    }
  } catch {
    return null;
  }
  return null;
}

function getDecryptedClanSecret() {
  if (inMemoryClanSecret) return inMemoryClanSecret;
  try {
    const stored = store.get('clan_secret_encrypted');
    if (!stored) return null;
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
      return null;
    }
    if (typeof stored === 'object' && stored.enc === 'dpapi' && typeof stored.data === 'string') {
      return safeStorage.decryptString(Buffer.from(stored.data, 'base64')) || null;
    }
  } catch {
    return null;
  }
  return null;
}

let mainWindow = null;
let pendingShowOnReady = false;
let mainRendererCrashCount = 0;
let mainRendererStableTimer = null;
let seasonalDeferredStartTimer = null;
let overlayManager = null;
let powerOutageMonitor = null;
let batteryManager = null;
let seasonalOverlayManager = null;
let accountManager = null;
let tray = null;
let isQuitting = false;

function parseSemver(v) {
  if (!v) return null;
  const clean = String(v).trim().replace(/^v/, '');
  const match = clean.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/);
  if (!match) {
    const numMatch = clean.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
    if (!numMatch) return null;
    return {
      major: parseInt(numMatch[1], 10),
      minor: parseInt(numMatch[2] || '0', 10),
      patch: parseInt(numMatch[3] || '0', 10),
      prerelease: null
    };
  }
  return {
    major: parseInt(match[1], 10),
    minor: parseInt(match[2], 10),
    patch: parseInt(match[3], 10),
    prerelease: match[4] || null
  };
}

function compareSemver(v1, v2) {
  const s1 = parseSemver(v1);
  const s2 = parseSemver(v2);
  if (!s1 && !s2) return 0;
  if (!s1) return -1;
  if (!s2) return 1;

  if (s1.major !== s2.major) return s1.major > s2.major ? 1 : -1;
  if (s1.minor !== s2.minor) return s1.minor > s2.minor ? 1 : -1;
  if (s1.patch !== s2.patch) return s1.patch > s2.patch ? 1 : -1;

  if (!s1.prerelease && s2.prerelease) return 1;
  if (s1.prerelease && !s2.prerelease) return -1;
  if (!s1.prerelease && !s2.prerelease) return 0;

  const p1Parts = s1.prerelease.split('.');
  const p2Parts = s2.prerelease.split('.');
  const len = Math.max(p1Parts.length, p2Parts.length);
  for (let i = 0; i < len; i++) {
    const p1 = p1Parts[i];
    const p2 = p2Parts[i];
    if (p1 === undefined) return -1;
    if (p2 === undefined) return 1;
    if (p1 === p2) continue;

    const n1 = parseInt(p1, 10);
    const n2 = parseInt(p2, 10);
    const p1IsNum = !isNaN(n1) && String(n1) === p1;
    const p2IsNum = !isNaN(n2) && String(n2) === p2;

    if (p1IsNum && p2IsNum) return n1 > n2 ? 1 : -1;
    if (p1IsNum && !p2IsNum) return -1;
    if (!p1IsNum && p2IsNum) return 1;

    return p1.localeCompare(p2);
  }
  return 0;
}

const TRUSTED_THUMBPRINTS = [
  'F275C9D48A3325871DB04B0FDFB5701BE34802B7', // Industrial Studio / Kozak 10-year (2026-2036)
  'CF5FD177247FC2EEB561B69BE223EF0757218C08', // Kozhaki / Industrial Systems Studio (2026-2027)
  '4061B8CF1678362998377C36C8F16A505ED8CE34'  // Kozhaki / Industrial Hub Systems 10-year (2026-2036)
];

const verifyFileSignature = (filePath) => {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(true);
    if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) {
      logger.warn(`Signature verification skipped: file does not exist: ${filePath}`);
      return resolve(false);
    }
    const psScript = [
      '$p = $env:IH_VERIFY_FILE;',
      'if (-not $p -or -not (Test-Path -LiteralPath $p -PathType Leaf)) { exit 1 }',
      '$s = Get-AuthenticodeSignature -LiteralPath $p;',
      '$cert = $s.SignerCertificate;',
      '$ts = $s.TimeStamperCertificate;',
      '$chainStatuses = @();',
      'if ($cert) {',
      '  $ch = New-Object System.Security.Cryptography.X509Certificates.X509Chain;',
      '  $ch.ChainPolicy.RevocationMode = [System.Security.Cryptography.X509Certificates.X509RevocationMode]::NoCheck;',
      '  [void]$ch.Build($cert);',
      '  $chainStatuses = @($ch.ChainStatus | ForEach-Object { [string]$_.Status });',
      '}',
      '@{',
      '  status = [string]$s.Status;',
      '  signatureType = [string]$s.SignatureType;',
      '  thumbprint = $(if ($cert) { [string]$cert.Thumbprint } else { "" });',
      '  subject = $(if ($cert) { [string]$cert.Subject } else { "" });',
      '  issuer = $(if ($cert) { [string]$cert.Issuer } else { "" });',
      '  notBefore = $(if ($cert) { $cert.NotBefore.ToUniversalTime().ToString("o") } else { "" });',
      '  notAfter = $(if ($cert) { $cert.NotAfter.ToUniversalTime().ToString("o") } else { "" });',
      '  hasTimestamp = [bool]$ts;',
      '  chainStatuses = $chainStatuses;',
      '} | ConvertTo-Json -Compress'
    ].join(' ');

    child_process.execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      {
        timeout: 10000,
        windowsHide: true,
        env: { ...process.env, IH_VERIFY_FILE: filePath }
      },
      (error, stdout) => {
        if (error) {
          logger.error(`Signature verification failed for ${filePath}:`, error.message);
          return resolve(false);
        }
        let status = '';
        let signatureType = '';
        let thumbprint = '';
        let subject = '';
        let issuer = '';
        let notBefore = '';
        let notAfter = '';
        let hasTimestamp = false;
        let chainStatuses = [];

        try {
          const parsed = JSON.parse((stdout || '').trim());
          status = String(parsed.status || '').trim();
          signatureType = String(parsed.signatureType || '').trim();
          thumbprint = String(parsed.thumbprint || '').trim().toUpperCase();
          subject = String(parsed.subject || '').trim();
          issuer = String(parsed.issuer || '').trim();
          notBefore = String(parsed.notBefore || '').trim();
          notAfter = String(parsed.notAfter || '').trim();
          hasTimestamp = Boolean(parsed.hasTimestamp);
          if (Array.isArray(parsed.chainStatuses)) {
            chainStatuses = parsed.chainStatuses.map((st) => String(st || '').trim()).filter(Boolean);
          } else if (parsed.chainStatuses) {
            chainStatuses = [String(parsed.chainStatuses).trim()].filter(Boolean);
          }
        } catch {
          const raw = (stdout || '').trim();
          logger.warn(`Failed to parse signature JSON for ${filePath}: ${raw}`);
          return resolve(false);
        }

        // Extract exact CN= attribute from X.500 Subject
        const cnMatch = subject.match(/(?:^|,\s*)CN=("[^"]+"|[^,]+)/i);
        const cnValue = cnMatch ? cnMatch[1].replace(/^"|"$/g, '').trim().toLowerCase() : '';

        const isAuthenticode = signatureType === 'Authenticode';
        const isSignPathCert =
          isAuthenticode &&
          status === 'Valid' &&
          (cnValue === 'signpath foundation' ||
            (subject.toLowerCase().includes('o=signpath foundation') &&
              (cnValue.includes('industrial hub') || cnValue.includes('dmytro kondratenko') || cnValue.includes('kozhaki'))));

        const isKnownThumbprint = Boolean(thumbprint) && TRUSTED_THUMBPRINTS.includes(thumbprint);
        const isValidTrustedLocal = isAuthenticode && status === 'Valid' && isKnownThumbprint;

        // Windows returns UnknownError (CERT_E_UNTRUSTEDROOT) or NotTrusted for self-signed certs
        // not installed in Trusted Root CA store. Allow ONLY when X509Chain reports solely UntrustedRoot
        // (strictly rejecting HashMismatch, NotSigned, Revoked, NotTimeValid, NotSignatureValid, etc.).
        const now = Date.now();
        const notBeforeMs = Date.parse(notBefore);
        const notAfterMs = Date.parse(notAfter);
        const isWithinValidity =
          hasTimestamp ||
          (Number.isFinite(notBeforeMs) && Number.isFinite(notAfterMs) && now >= notBeforeMs && now <= notAfterMs);
        const isOnlyUntrustedRoot =
          chainStatuses.length > 0 && chainStatuses.every((st) => st === 'UntrustedRoot');
        const isTransitionLocalCert =
          isAuthenticode &&
          isKnownThumbprint &&
          (status === 'NotTrusted' || status === 'UnknownError') &&
          isOnlyUntrustedRoot &&
          Boolean(subject) &&
          subject === issuer &&
          isWithinValidity;

        const isTrusted = isSignPathCert || isValidTrustedLocal || isTransitionLocalCert;
        const chainInfo = `chain=[${chainStatuses.join(',')}]`;

        if (!isTrusted) {
          logger.warn(`Untrusted signature for ${filePath}: status=${status}, thumbprint=${thumbprint}, subject=${subject}, ${chainInfo}`);
        } else {
          logger.info(`Verified signature for ${filePath}: status=${status}, thumbprint=${thumbprint}, subject=${subject}, ${chainInfo} (Trusted)`);
        }
        resolve(isTrusted);
      }
    );
  });
};

function getRealAppPath() {
  if (app.isPackaged) {
    if (process.env.PORTABLE_EXECUTABLE_DIR) {
      return process.env.PORTABLE_EXECUTABLE_DIR;
    }
    return path.dirname(process.execPath);
  }
  return process.cwd();
}

function isLaunchedFromArchiveOrTempDir() {
  if (!app.isPackaged || process.platform !== 'win32') return false;
  const realDir = getRealAppPath();
  if (!realDir || typeof realDir !== 'string') return false;

  const resolvedLower = path.resolve(realDir).toLowerCase();
  const tempCandidates = [
    os.tmpdir(),
    process.env.TEMP,
    process.env.TMP,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Temp') : null
  ]
    .filter(Boolean)
    .map(p => path.resolve(String(p)).toLowerCase().replace(/[\\/]+$/, ''));

  for (const tmpDir of tempCandidates) {
    if (resolvedLower === tmpDir || resolvedLower.startsWith(tmpDir + path.sep)) {
      return true;
    }
  }

  return /(?:\.zip(?:\\|$)|\\rar\$|\\7z[oe]|\\temp\d+_|\\peazip-tmp|\\bandizip)/i.test(resolvedLower);
}

function getAppRootDir() {
  const appPath = getRealAppPath();
  return path.basename(appPath).startsWith('app-')
    ? path.resolve(appPath, '..')
    : appPath;
}

function getRealExecutablePath() {
  if (process.env.PORTABLE_EXECUTABLE_FILE && fs.existsSync(process.env.PORTABLE_EXECUTABLE_FILE)) {
    return process.env.PORTABLE_EXECUTABLE_FILE;
  }
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    const candidate = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'Industrial Hub.exe');
    if (fs.existsSync(candidate)) return candidate;
  }

  // If running from an installed or portable unpacked directory
  if (process.execPath && !process.execPath.toLowerCase().includes('\\temp\\') && !process.execPath.toLowerCase().includes('/temp/')) {
    return process.execPath;
  }

  return process.execPath;
}

function getStableLauncherExePath() {
  // 1. Portable executable path
  if (process.env.PORTABLE_EXECUTABLE_FILE && fs.existsSync(process.env.PORTABLE_EXECUTABLE_FILE)) {
    return process.env.PORTABLE_EXECUTABLE_FILE;
  }
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    const candidate = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'Industrial Hub.exe');
    if (fs.existsSync(candidate)) return candidate;
  }

  // 2. Installed root launcher: always point to "$INSTDIR\Industrial Hub.exe",
  // which forwards automatically and NEVER gets deleted during updates or reinstallations!
  const rootDir = getAppRootDir();
  if (rootDir && fs.existsSync(rootDir)) {
    const rootExe = path.join(rootDir, 'Industrial Hub.exe');
    if (fs.existsSync(rootExe)) {
      return rootExe;
    }
  }

  // 3. If running inside an app-* subfolder, point to parent directory root executable
  if (process.execPath && !process.execPath.toLowerCase().includes('\\temp\\') && !process.execPath.toLowerCase().includes('/temp/')) {
    const parentDir = path.dirname(process.execPath);
    if (path.basename(parentDir).startsWith('app-')) {
      const parentRootExe = path.join(path.dirname(parentDir), 'Industrial Hub.exe');
      if (fs.existsSync(parentRootExe)) {
        return parentRootExe;
      }
    }
    return process.execPath;
  }

  return process.execPath;
}

function isDevelopmentOrTestExecutable(exePath) {
  if (!app.isPackaged) return true;
  if (process.env.IH_SKIP_SHORTCUTS === '1' || process.argv.includes('--skip-shortcuts')) return true;
  if (!exePath || typeof exePath !== 'string') return true;
  const lower = exePath.toLowerCase();
  if (path.basename(lower) === 'electron.exe') return true;
  if (lower.includes('\\temp\\') || lower.includes('/temp/')) return true;
  return false;
}

function syncAutoStart(enabled) {
  try {
    const targetExe = getStableLauncherExePath();
    if (isDevelopmentOrTestExecutable(targetExe)) {
      store.set('autoStart', !!enabled);
      console.log(`[AutoStart] Skipping OS autostart registration in dev/test mode (${targetExe || 'none'}).`);
      return true;
    }

    // 1. Electron login item settings
    app.setLoginItemSettings({
      openAtLogin: !!enabled,
      path: targetExe,
      args: enabled ? ['--autostart'] : []
    });

    // 2. Direct Windows Registry synchronization
    if (process.platform === 'win32') {
      const regKeyName = 'electron.app.Industrial Hub';
      if (enabled) {
        const quotedExe = `"${targetExe}" --autostart`;
        try {
          child_process.execFileSync(
            'reg.exe',
            [
              'add',
              'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
              '/v',
              regKeyName,
              '/t',
              'REG_SZ',
              '/d',
              quotedExe,
              '/f'
            ],
            { windowsHide: true }
          );
        } catch (e) {
          console.warn('[AutoStart] Registry write warning:', e.message);
        }
      } else {
        const keysToRemove = [regKeyName, 'Industrial Hub', 'industrial-hub'];
        for (const k of keysToRemove) {
          try {
            child_process.execFileSync(
              'reg.exe',
              [
                'delete',
                'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
                '/v',
                k,
                '/f'
              ],
              { windowsHide: true }
            );
          } catch {}
        }
      }
    }

    store.set('autoStart', !!enabled);
    console.log(`[AutoStart] Autostart successfully ${enabled ? 'enabled' : 'disabled'} for ${targetExe}`);
    return true;
  } catch (err) {
    console.error('[AutoStart] Failed to sync autostart:', err);
    return false;
  }
}

function getLatestInstalledExePath() {
  const currentExec = getRealExecutablePath();
  const rootDir = getAppRootDir();

  try {
    const safeExe = findLatestSafeInstalledExeSync({
      rootDir,
      appVersionDirRe: APP_VERSION_DIR_RE,
      compareSemverFn: compareSemver
    });
    if (safeExe) return safeExe;
  } catch {}

  return currentExec;
}

let cachedInstallationId = null;

function getPrimaryDeviceIdPath() {
  if (process.platform === 'win32') {
    const programData = process.env.ProgramData || 'C:\\ProgramData';
    return path.join(programData, 'IndustrialHub', 'device-id');
  }
  return path.join(app.getPath('userData'), 'device-id');
}

function getFallbackDeviceIdPath() {
  try {
    return path.join(app.getPath('userData'), '..', 'IndustrialHub_DeviceId', 'device-id');
  } catch {
    return path.join(os.homedir(), '.IndustrialHub_DeviceId', 'device-id');
  }
}

function readDeviceIdFromFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const st = fs.lstatSync(filePath);
    if (st.isSymbolicLink() || !st.isFile() || st.size > 256) {
      return null;
    }
    const content = fs.readFileSync(filePath, 'utf8').trim();
    if (content && content.length >= 8 && /^[a-zA-Z0-9_-]+$/.test(content)) {
      return content;
    }
  } catch {}
  return null;
}

function hardenDeviceIdAcl(targetFile) {
  if (process.platform !== 'win32' || !targetFile || deviceIdAclHardened || deviceIdAclHardeningInFlight) return;
  try {
    if (!fs.existsSync(targetFile)) return;
    const st = fs.lstatSync(targetFile);
    if (st.isSymbolicLink() || !st.isFile()) return;

    const dir = path.dirname(targetFile);
    const dirSt = fs.lstatSync(dir);
    if (dirSt.isSymbolicLink() || !dirSt.isDirectory()) return;

    deviceIdAclHardeningInFlight = true;
    child_process.execFile(
      'whoami.exe',
      ['/user', '/fo', 'csv', '/nh'],
      { encoding: 'utf8', windowsHide: true, timeout: 3000 },
      (whoamiErr, whoamiOut) => {
        let userGrant = null;
        if (!whoamiErr && whoamiOut) {
          const sidMatch = String(whoamiOut).trim().match(/S-1-5-[0-9-]+/);
          if (sidMatch && sidMatch[0]) {
            userGrant = `*${sidMatch[0]}`;
          }
        }
        if (!userGrant) {
          try {
            const uname = os.userInfo()?.username;
            if (uname && /^[a-zA-Z0-9._ -]+$/.test(uname)) {
              userGrant = uname;
            }
          } catch {}
        }

        const dirArgs = [dir, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F'];
        const fileArgs = [targetFile, '/inheritance:r', '/grant:r', '*S-1-5-18:F', '*S-1-5-32-544:F'];
        if (userGrant) {
          dirArgs.push(`${userGrant}:(OI)(CI)F`);
          fileArgs.push(`${userGrant}:F`);
        }

        child_process.execFile('icacls.exe', dirArgs, { windowsHide: true, timeout: 4000 }, (dirErr) => {
          if (dirErr) {
            deviceIdAclHardeningInFlight = false;
            return;
          }
          child_process.execFile('icacls.exe', fileArgs, { windowsHide: true, timeout: 4000 }, (fileErr) => {
            deviceIdAclHardeningInFlight = false;
            if (!fileErr) {
              deviceIdAclHardened = true;
            }
          });
        });
      }
    );
  } catch {
    deviceIdAclHardeningInFlight = false;
    // Non-admin accounts may not own ProgramData\IndustrialHub; never block startup
  }
}

function saveDeviceIdToFile(filePath, id) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(filePath)) {
      const st = fs.lstatSync(filePath);
      if (st.isSymbolicLink()) return false;
    }
    fs.writeFileSync(filePath, id, 'utf8');
    if (process.platform === 'win32' && filePath.toLowerCase().includes('\\programdata\\')) {
      hardenDeviceIdAcl(filePath);
    }
    return true;
  } catch {
    return false;
  }
}

function getInstallationId() {
  if (cachedInstallationId) return cachedInstallationId;

  const primaryPath = getPrimaryDeviceIdPath();
  const fallbackPath = getFallbackDeviceIdPath();

  // 1. Check primary file (C:\ProgramData\IndustrialHub\device-id)
  const fromPrimary = readDeviceIdFromFile(primaryPath);
  if (fromPrimary) {
    hardenDeviceIdAcl(primaryPath);
    cachedInstallationId = fromPrimary;
    return cachedInstallationId;
  }

  // 2. Check fallback file
  const fromFallback = readDeviceIdFromFile(fallbackPath);
  if (fromFallback) {
    // Attempt to promote to primary file if write permission is now available
    saveDeviceIdToFile(primaryPath, fromFallback);
    cachedInstallationId = fromFallback;
    return cachedInstallationId;
  }

  // 3. First launch or migration: try reading MachineGuid one time to preserve existing user binding
  let migrationId = null;
  if (process.platform === 'win32') {
    try {
      const out = child_process.execFileSync(
        'reg.exe',
        ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'],
        { windowsHide: true, timeout: 2000 }
      ).toString();
      const match = out.match(/MachineGuid\s+REG_SZ\s+([a-fA-F0-9-]+)/i);
      if (match && match[1]) {
        const hash = crypto.createHash('sha256');
        hash.update(match[1].trim());
        migrationId = hash.digest('hex');
      }
    } catch {}
  }

  if (!migrationId) {
    if (typeof crypto.randomUUID === 'function') {
      migrationId = crypto.randomUUID();
    } else {
      migrationId = crypto.randomBytes(16).toString('hex');
    }
  }

  // Save to primary path, or fallback if writing to ProgramData fails
  const saved = saveDeviceIdToFile(primaryPath, migrationId);
  if (!saved) {
    saveDeviceIdToFile(fallbackPath, migrationId);
  }

  cachedInstallationId = migrationId;
  return cachedInstallationId;
}

function getSystemHWID() {
  return getInstallationId();
}

// --- Single Instance Lock: Close old version -> Open new version ---
let hasInstanceLock = false;

async function acquireSingleInstanceLock(maxAttempts = 10, delayMs = 300) {
  let hasLock = app.requestSingleInstanceLock();
  if (hasLock) return true;

  // Only if this process is an updater replacement (--cleanup-dir), wait for older process to exit
  const isUpdateProcess = process.argv.some(arg => arg.includes('--cleanup-dir'));
  if (isUpdateProcess) {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      hasLock = app.requestSingleInstanceLock();
      if (hasLock) return true;
    }
  }
  return hasLock;
}

async function bootstrapSingleInstance() {
  hasInstanceLock = await acquireSingleInstanceLock(10, 300);
  if (!hasInstanceLock) {
    app.exit(0);
    return;
  }

  // Handle when user launches the shortcut again or updater replaces instance
  app.on('second-instance', (event, commandLine) => {
    // If the second instance is an update replacement process, terminate older instance gracefully
    const isUpdateReplacement = Array.isArray(commandLine) && commandLine.some(arg => arg.includes('--cleanup-dir'));
    if (isUpdateReplacement) {
      try { resetDisplayGamma(); } catch {}
      try { accountManager?.destroy(); } catch {}
      try { batteryManager?.destroy(); } catch {}
      try { seasonalOverlayManager?.destroy(); } catch {}
      try { powerOutageMonitor?.destroy(); } catch {}
      try { overlayManager?.destroy(); } catch {}
      try { if (tray && !tray.isDestroyed()) tray.destroy(); } catch {}
      try {
        const windows = BrowserWindow.getAllWindows();
        for (const win of windows) {
          if (!win.isDestroyed()) win.destroy();
        }
      } catch {}
      app.exit(0);
      return;
    }

    // Normal launch via shortcut while already running:
    // Restore and show mainWindow to foreground
    if (!mainWindow || mainWindow.isDestroyed()) {
      pendingShowOnReady = true;
      return;
    }
    if (mainWindow.webContents && typeof mainWindow.webContents.isCrashed === 'function' && mainWindow.webContents.isCrashed()) {
      logger.warn('[Startup] Main window renderer was crashed on second-instance; reloading.');
      mainWindow.webContents.reload();
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    if (!mainWindow.isVisible()) {
      mainWindow.show();
    }
    mainWindow.focus();
    if (mainWindow.webContents) {
      mainWindow.webContents.focus();
    }
  });
}

const instanceLockPromise = bootstrapSingleInstance();

function getNativeHelperPath() {
  const possiblePaths = [
    path.join(process.resourcesPath, 'resources', 'IndustrialHubDisplay.exe'),
    path.join(process.resourcesPath, 'IndustrialHubDisplay.exe'),
    path.join(getRealAppPath(), 'resources', 'IndustrialHubDisplay.exe'),
    path.join(__dirname, '..', 'resources', 'IndustrialHubDisplay.exe'),
    path.join(process.cwd(), 'resources', 'IndustrialHubDisplay.exe')
  ];
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) return p;
  }
  return path.join(process.resourcesPath, 'resources', 'IndustrialHubDisplay.exe');
}

function getBatteryHelperPath() {
  const possiblePaths = [
    path.join(process.resourcesPath, 'resources', 'IndustrialHubBattery.exe'),
    path.join(process.resourcesPath, 'IndustrialHubBattery.exe'),
    path.join(getRealAppPath(), 'resources', 'IndustrialHubBattery.exe'),
    path.join(__dirname, '..', 'resources', 'IndustrialHubBattery.exe'),
    path.join(process.cwd(), 'resources', 'IndustrialHubBattery.exe')
  ];
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) return p;
  }
  return path.join(process.resourcesPath, 'resources', 'IndustrialHubBattery.exe');
}

function restoreAndShowMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (store.get('isWindowMaximized', false) && !mainWindow.isMaximized()) {
    mainWindow.maximize();
  } else if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function updateApplicationShortcuts(targetExe, workingDir) {
  if (process.platform !== 'win32') return;
  try {
    const target = targetExe || getLatestInstalledExePath();
    if (isDevelopmentOrTestExecutable(target)) {
      console.log('[Shortcut] Skipping shortcut update in dev/test mode:', target);
      return;
    }
    const cwd = workingDir || path.dirname(target);

    // 1. Desktop directories
    const desktopDirs = new Set();
    try {
      const p = app.getPath('desktop');
      if (p) desktopDirs.add(p);
    } catch {}

    if (process.env.USERPROFILE) {
      desktopDirs.add(path.join(process.env.USERPROFILE, 'Desktop'));
      desktopDirs.add(path.join(process.env.USERPROFILE, 'OneDrive', 'Desktop'));
      try {
        const userEntries = fs.readdirSync(process.env.USERPROFILE, { withFileTypes: true });
        for (const entry of userEntries) {
          if (entry.isDirectory() && entry.name.toLowerCase().startsWith('onedrive')) {
            const oneDriveDesktop = path.join(process.env.USERPROFILE, entry.name, 'Desktop');
            if (fs.existsSync(oneDriveDesktop)) {
              desktopDirs.add(oneDriveDesktop);
            }
          }
        }
      } catch {}
    }
    if (process.env.PUBLIC) {
      desktopDirs.add(path.join(process.env.PUBLIC, 'Desktop'));
    }

    for (const dir of desktopDirs) {
      if (fs.existsSync(dir)) {
        const shortcutFile = path.join(dir, 'Industrial Hub.lnk');
        try {
          if (fs.existsSync(shortcutFile)) {
            try { fs.unlinkSync(shortcutFile); } catch {}
          }
          shell.writeShortcutLink(shortcutFile, 'create', {
            target,
            cwd,
            description: 'Industrial Hub - Ultimate Rust Assistant',
            icon: target,
            iconIndex: 0
          });
          console.log(`[Shortcut] Updated desktop shortcut at ${shortcutFile} -> ${target}`);
        } catch (err) {
          console.warn(`[Shortcut] Could not write shortcut to ${shortcutFile}:`, err.message);
        }
      }
    }

    // 2. Start Menu directories
    const startMenuDirs = new Set();
    if (process.env.APPDATA) {
      startMenuDirs.add(path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
    }
    const progData = process.env.ProgramData || 'C:\\ProgramData';
    startMenuDirs.add(path.join(progData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));

    for (const baseDir of startMenuDirs) {
      if (!fs.existsSync(baseDir)) continue;

      const targetLinks = [
        path.join(baseDir, 'Industrial Hub.lnk'),
        path.join(baseDir, 'Industrial Hub', 'Industrial Hub.lnk')
      ];

      for (const shortcutFile of targetLinks) {
        const parentDir = path.dirname(shortcutFile);
        if (!fs.existsSync(parentDir)) {
          try { fs.mkdirSync(parentDir, { recursive: true }); } catch {}
        }
        try {
          if (fs.existsSync(shortcutFile)) {
            try { fs.unlinkSync(shortcutFile); } catch {}
          }
          shell.writeShortcutLink(shortcutFile, 'create', {
            target,
            cwd,
            description: 'Industrial Hub - Ultimate Rust Assistant',
            icon: target,
            iconIndex: 0
          });
          console.log(`[Shortcut] Updated Start Menu shortcut at ${shortcutFile} -> ${target}`);
        } catch (err) {
          console.warn(`[Shortcut] Could not write Start Menu shortcut to ${shortcutFile}:`, err.message);
        }
      }

      // Clean up obsolete lowercase industrial-hub.lnk if present
      const oldLowerLnk = path.join(baseDir, 'industrial-hub.lnk');
      if (fs.existsSync(oldLowerLnk)) {
        try { fs.unlinkSync(oldLowerLnk); } catch {}
      }
    }
  } catch (e) {
    console.error('[Shortcut] Failed to update application shortcuts:', e);
  }
}

function normalizeAppLang(raw) {
  const val = String(raw || 'ru').trim().toLowerCase();
  if (val.startsWith('ua') || val.startsWith('uk')) return 'ua';
  if (val.startsWith('en')) return 'en';
  return 'ru';
}

function getMainTrayLabels(lang) {
  if (lang === 'ua') {
    return { open: 'Відкрити', quit: 'Вихід' };
  }
  if (lang === 'en') {
    return { open: 'Open', quit: 'Quit' };
  }
  return { open: 'Открыть', quit: 'Выход' };
}

function updateMainTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const lang = normalizeAppLang(store.get('language', 'ru'));
  const labels = getMainTrayLabels(lang);
  const contextMenu = Menu.buildFromTemplate([
    {
      label: labels.open,
      click: restoreAndShowMainWindow
    },
    {
      label: labels.quit,
      click: () => { isQuitting = true; app.quit(); }
    }
  ]);
  tray.setContextMenu(contextMenu);
}

// --- Gamma & Shortcut Native Logic ---

let currentRegisteredAccelerator = null;
let gammaResetDone = false;
let gammaExecQueue = Promise.resolve();

function resetDisplayGamma() {
  if (process.platform !== 'win32') return;
  try {
    if (currentRegisteredAccelerator) {
      try { globalShortcut.unregister(currentRegisteredAccelerator); } catch {}
      currentRegisteredAccelerator = null;
    }
    if (gammaResetDone) return;
    const helperPath = getNativeHelperPath();
    if (helperPath && fs.existsSync(helperPath)) {
      child_process.execFileSync(helperPath, ['reset', 'all'], { windowsHide: true, timeout: 3000 });
      gammaResetDone = true;
      if (logger && logger.info) {
        logger.info('Display gamma calibration restored to Windows defaults across all displays.');
      }
    }
  } catch (err) {
    if (logger && logger.error) {
      logger.error('Failed to reset display gamma on shutdown:', err?.message || err);
    }
  }
}

// Hardware acceleration: rely on Chromium's native Windows DirectComposition/ANGLE defaults.
// Avoid forcing enable-zero-copy / ignore-gpu-blocklist, which can disable driver workarounds
// and cause DWM window-drag stutters on both RTX 50-series and older GTX 1050/1060 GPUs.
try {
  app.commandLine.appendSwitch('enable-gpu-rasterization');
} catch (e) {
  logger.warn('Could not set GPU optimization switches:', e);
}

function getAdaptiveWindowBounds() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenWidth, height: screenHeight } = primaryDisplay.workAreaSize;

  let targetWidth;
  let targetHeight;
  let minWidth = 960;
  let minHeight = 600;

  // 1. Ноутбуки и маленькие экраны (высота <= 800px или ширина <= 1366px)
  if (screenHeight <= 800 || screenWidth <= 1366) {
    targetWidth = 1080;
    targetHeight = 680;
    minWidth = 960;
    minHeight = 600;
  }
  // 3. Большие мониторы 27"+ (2K 2560x1440, 4K 3840x2160: высота > 1100px и ширина >= 2000px)
  else if (screenHeight > 1100 && screenWidth >= 2000) {
    targetWidth = Math.min(1800, Math.round(screenWidth * 0.75));
    targetHeight = Math.min(1100, Math.round(screenHeight * 0.82));
    minWidth = 1080;
    minHeight = 700;
  }
  // 2. Стандартный ПК (Full HD 1920x1080)
  else {
    targetWidth = Math.min(1480, Math.round(screenWidth * 0.8));
    targetHeight = Math.min(920, Math.round(screenHeight * 0.85));
    minWidth = 1000;
    minHeight = 650;
  }

  // Защита: размер окна и его минимальные границы никогда не должны превышать доступную рабочую область экрана
  const maxSafeWidth = Math.max(800, screenWidth - 30);
  const maxSafeHeight = Math.max(500, screenHeight - 30);
  
  minWidth = Math.min(minWidth, maxSafeWidth);
  minHeight = Math.min(minHeight, maxSafeHeight);
  
  targetWidth = Math.min(targetWidth, Math.max(minWidth, maxSafeWidth));
  targetHeight = Math.min(targetHeight, Math.max(minHeight, maxSafeHeight));

  return {
    width: targetWidth,
    height: targetHeight,
    minWidth,
    minHeight,
  };
}

function getInitialWindowBounds() {
  const savedBounds = store.get('windowBounds');
  const isMaximized = store.get('isWindowMaximized');

  const adaptive = getAdaptiveWindowBounds();

  if (savedBounds && typeof savedBounds === 'object') {
    const { width, height, x, y } = savedBounds;
    const displays = screen.getAllDisplays();
    const isVisible = displays.some(display => {
      const b = display.bounds;
      return (
        x >= b.x - 100 &&
        x < b.x + b.width &&
        y >= b.y - 100 &&
        y < b.y + b.height
      );
    });

    if (isVisible && width >= adaptive.minWidth && height >= adaptive.minHeight) {
      return {
        width,
        height,
        x,
        y,
        minWidth: adaptive.minWidth,
        minHeight: adaptive.minHeight,
        isMaximized: !!isMaximized,
        isCustom: true
      };
    }
  }

  return {
    ...adaptive,
    x: undefined,
    y: undefined,
    isMaximized: false,
    isCustom: false
  };
}

function createWindow() {
  const windowConfig = getInitialWindowBounds();

  mainWindow = new BrowserWindow({
    width: windowConfig.width,
    height: windowConfig.height,
    minWidth: windowConfig.minWidth,
    minHeight: windowConfig.minHeight,
    x: windowConfig.x,
    y: windowConfig.y,
    show: false, // Don't show until centered or positioned to prevent visual jumping
    backgroundColor: '#0f172a', // Match slate-950
    autoHideMenuBar: true, // Remove the top menu (File, Edit, View, Window)
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webviewTag: false,
    },
  });
  mainWindow.setMenu(null); // Completely removes the top menu

  // Window isolation & external URL guard
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const safeUrl = isSafeHttpUrl(url);
    if (safeUrl) {
      shell.openExternal(safeUrl).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (!isAllowedAppUrl(navigationUrl)) {
      logger.warn('[Security] Blocked navigation in mainWindow:', navigationUrl);
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('will-attach-webview', (event) => {
    logger.warn('[Security] Blocked webview attachment in mainWindow');
    event.preventDefault();
  });

  const isAutoStarted = process.argv.includes('--autostart');
  const isExplicitMinimized = process.argv.includes('--minimized');
  const startMinimized = store.get('startMinimizedToTray', true);
  // Manual launch via shortcut always shows the window once so the user can interact.
  // Starting hidden in tray only applies to Windows autostart or explicit --minimized argument.
  const shouldStartHidden = Boolean((isAutoStarted && startMinimized) || isExplicitMinimized);
  const effectiveStartHidden = shouldStartHidden && !pendingShowOnReady;
  let didShowOrReady = false;
  let didRetryMainLoad = false;
  let readyShowFallbackTimer = null;
  let mainRendererReloadTimer = null;

  const scheduleDeferredSeasonalStart = () => {
    if (seasonalDeferredStartTimer || !seasonalOverlayManager) return;
    seasonalDeferredStartTimer = setTimeout(() => {
      seasonalDeferredStartTimer = null;
      if (!isQuitting && seasonalOverlayManager) {
        seasonalOverlayManager.start();
      }
    }, 2000);
  };

  if (!effectiveStartHidden) {
    if (windowConfig.isMaximized) {
      mainWindow.maximize();
    } else if (!windowConfig.isCustom) {
      mainWindow.center();
    }
  } else {
    if (!windowConfig.isCustom) {
      mainWindow.center();
    }
  }

  let saveBoundsTimeout = null;
  let interactionDebounceTimer = null;
  let isWindowInteracting = false;

  const emitWindowPerfState = () => {
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.webContents || mainWindow.webContents.isDestroyed()) return;
    try {
      mainWindow.webContents.send('window:perf-state', {
        interacting: isWindowInteracting,
        visible: mainWindow.isVisible(),
        minimized: mainWindow.isMinimized(),
        focused: mainWindow.isFocused()
      });
    } catch {}
  };

  const notifyWindowInteraction = () => {
    if (!isWindowInteracting) {
      isWindowInteracting = true;
      emitWindowPerfState();
    }
    seasonalOverlayManager?.notifyHostWindowInteraction(180);
    if (interactionDebounceTimer) {
      clearTimeout(interactionDebounceTimer);
    }
    interactionDebounceTimer = setTimeout(() => {
      interactionDebounceTimer = null;
      isWindowInteracting = false;
      emitWindowPerfState();
    }, 180);
  };

  const saveBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized()) return;
    if (mainWindow.isMaximized()) {
      store.set('isWindowMaximized', true);
    } else {
      store.set({
        isWindowMaximized: false,
        windowBounds: mainWindow.getBounds()
      });
    }
  };

  mainWindow.on('will-resize', () => {
    notifyWindowInteraction();
  });

  mainWindow.on('resize', () => {
    notifyWindowInteraction();
    clearTimeout(saveBoundsTimeout);
    saveBoundsTimeout = setTimeout(saveBounds, 300);
  });

  mainWindow.on('will-move', () => {
    notifyWindowInteraction();
  });

  mainWindow.on('move', () => {
    notifyWindowInteraction();
    clearTimeout(saveBoundsTimeout);
    saveBoundsTimeout = setTimeout(saveBounds, 300);
  });

  mainWindow.on('minimize', emitWindowPerfState);
  mainWindow.on('restore', emitWindowPerfState);
  mainWindow.on('hide', emitWindowPerfState);
  mainWindow.on('show', emitWindowPerfState);
  mainWindow.on('blur', emitWindowPerfState);
  mainWindow.on('focus', emitWindowPerfState);

  mainWindow.on('maximize', () => {
    store.set('isWindowMaximized', true);
  });

  mainWindow.on('unmaximize', () => {
    store.set('isWindowMaximized', false);
    saveBounds();
  });

  // Focus both window and webContents on ready-to-show
  mainWindow.once('ready-to-show', () => {
    didShowOrReady = true;
    if (readyShowFallbackTimer) {
      clearTimeout(readyShowFallbackTimer);
      readyShowFallbackTimer = null;
    }
    const hideNow = shouldStartHidden && !pendingShowOnReady;
    pendingShowOnReady = false;
    if (hideNow) {
      console.log('[Startup] App started minimized to tray, window remains hidden.');
      mainWindow.hide();
      emitWindowPerfState();
    } else {
      if (windowConfig.isMaximized) {
        mainWindow.maximize();
      }
      mainWindow.show();
      mainWindow.focus();
      if (mainWindow.webContents) {
        mainWindow.webContents.focus();
      }
      emitWindowPerfState();
    }
  });

  if (!effectiveStartHidden) {
    readyShowFallbackTimer = setTimeout(() => {
      readyShowFallbackTimer = null;
      if (!didShowOrReady && mainWindow && !mainWindow.isDestroyed() && !(shouldStartHidden && !pendingShowOnReady)) {
        logger.warn('[Startup] ready-to-show timeout fallback triggered; forcing window visible.');
        if (windowConfig.isMaximized && !mainWindow.isMaximized()) {
          mainWindow.maximize();
        }
        mainWindow.show();
        mainWindow.focus();
        emitWindowPerfState();
      }
    }, 6000);
  }

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    if (isQuitting || !mainWindow || mainWindow.isDestroyed()) return;
    if (details?.reason === 'clean-exit') return;
    if (mainRendererStableTimer) {
      clearTimeout(mainRendererStableTimer);
      mainRendererStableTimer = null;
    }
    if (mainRendererCrashCount < 2) {
      mainRendererCrashCount += 1;
      logger.warn(`[Startup] Main renderer crashed (${details?.reason}, exit=${details?.exitCode}); attempting auto-recovery #${mainRendererCrashCount}...`);
      if (mainRendererReloadTimer) clearTimeout(mainRendererReloadTimer);
      mainRendererReloadTimer = setTimeout(() => {
        mainRendererReloadTimer = null;
        if (!isQuitting && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.reload();
          if (!(shouldStartHidden && !pendingShowOnReady)) {
            mainWindow.show();
          }
        }
      }, 800);
    } else {
      logger.error(`[Startup] Main renderer crashed repeatedly (${details?.reason}); auto-recovery exhausted.`);
    }
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, _url, isMainFrame) => {
    if (!isMainFrame || code === -3 || isQuitting || !mainWindow || mainWindow.isDestroyed()) return;
    if (!didRetryMainLoad) {
      didRetryMainLoad = true;
      logger.warn(`[Startup] Main frame failed to load (${code}: ${desc}); retrying once...`);
      setTimeout(() => {
        if (!isQuitting && mainWindow && !mainWindow.isDestroyed()) {
          if (isDev) {
            mainWindow.loadURL('http://localhost:5173').catch(() => {});
          } else {
            mainWindow.loadFile(path.join(__dirname, '../dist/index.html')).catch(() => {});
          }
        }
      }, 1000);
    } else {
      logger.error(`[Startup] Main frame failed to load after retry (${code}: ${desc}).`);
    }
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting && store.get('minimizeToTray', true)) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    if (readyShowFallbackTimer) {
      clearTimeout(readyShowFallbackTimer);
      readyShowFallbackTimer = null;
    }
    if (mainRendererReloadTimer) {
      clearTimeout(mainRendererReloadTimer);
      mainRendererReloadTimer = null;
    }
    if (mainRendererStableTimer) {
      clearTimeout(mainRendererStableTimer);
      mainRendererStableTimer = null;
    }
    if (saveBoundsTimeout) {
      clearTimeout(saveBoundsTimeout);
      saveBoundsTimeout = null;
    }
    if (interactionDebounceTimer) {
      clearTimeout(interactionDebounceTimer);
      interactionDebounceTimer = null;
    }
    mainWindow = null;
    if (!isQuitting && !store.get('minimizeToTray', true)) {
      isQuitting = true;
      app.quit();
    }
  });

  if (!tray) {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')));
    tray.setToolTip('Industrial Hub');
    updateMainTrayMenu();
    tray.on('click', restoreAndShowMainWindow);
  }

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    // mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Fallback timer to start seasonal overlay even when started hidden/minimized
  if (!seasonalDeferredStartTimer && seasonalOverlayManager) {
    seasonalDeferredStartTimer = setTimeout(() => {
      seasonalDeferredStartTimer = null;
      if (!isQuitting && seasonalOverlayManager) {
        seasonalOverlayManager.start();
      }
    }, 5000);
  }

  // --- Installer Mode ---
  mainWindow.webContents.on('did-finish-load', () => {
    if (mainRendererStableTimer) clearTimeout(mainRendererStableTimer);
    mainRendererStableTimer = setTimeout(() => {
      mainRendererStableTimer = null;
      mainRendererCrashCount = 0;
    }, 30000);
    if (seasonalDeferredStartTimer) {
      clearTimeout(seasonalDeferredStartTimer);
      seasonalDeferredStartTimer = null;
    }
    scheduleDeferredSeasonalStart();
    if (process.argv.includes('--force-main-channel')) {
      console.log("Installer mode detected via argument. Forcing updateChannel to main.");
      mainWindow.webContents.executeJavaScript(`
        try {
          let cfg = JSON.parse(localStorage.getItem('industrial-hub-config') || '{}');
          if (cfg.updateChannel !== 'main') {
            cfg.updateChannel = 'main';
            localStorage.setItem('industrial-hub-config', JSON.stringify(cfg));
            console.log("Channel forcefully set to main by installer");
          }
        } catch (e) { console.error('[Auto-caught Error]', e); }
      `);
    }
  });
}

const CRASH_QUEUE_FILE = path.join(app.getPath('userData'), 'crash_queue.json');

function saveToCrashQueue(crashData) {
  try {
    let queue = [];
    if (fs.existsSync(CRASH_QUEUE_FILE)) {
      const data = fs.readFileSync(CRASH_QUEUE_FILE, 'utf8');
      queue = JSON.parse(data);
      if (!Array.isArray(queue)) queue = [];
    }
    queue.push({ ...crashData, timestamp: Date.now() });
    if (queue.length > 50) queue = queue.slice(-50);
    fs.writeFileSync(CRASH_QUEUE_FILE, JSON.stringify(queue), 'utf8');
  } catch (e) {
    console.error('Failed to save crash to queue:', e);
  }
}

let isFlushingCrashQueue = false;

function flushCrashQueue() {
  if (isFlushingCrashQueue) return;
  try {
    if (!fs.existsSync(CRASH_QUEUE_FILE)) return;

    const data = fs.readFileSync(CRASH_QUEUE_FILE, 'utf8');
    let queue = JSON.parse(data);

    if (!Array.isArray(queue) || queue.length === 0) return;
    isFlushingCrashQueue = true;

    const sendNext = () => {
      if (queue.length === 0) {
        try {
          if (fs.existsSync(CRASH_QUEUE_FILE)) fs.unlinkSync(CRASH_QUEUE_FILE);
        } catch {}
        isFlushingCrashQueue = false;
        return;
      }

      const crashData = queue[0];
      const postData = JSON.stringify({
        hwid: crashData.hwid,
        version: crashData.version,
        errorStack: crashData.errorStack
      });

      const options = {
        hostname: 'industrial-hub.duckdns.org',
        port: 443,
        path: '/api/crash',
        method: 'POST',
        timeout: 5000,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData)
        }
      };

      const req = https.request(options, (res) => {
        res.resume();
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            queue.shift();
            fs.writeFileSync(CRASH_QUEUE_FILE, JSON.stringify(queue), 'utf8');
          } catch {
            isFlushingCrashQueue = false;
            return;
          }
          sendNext();
        } else {
          isFlushingCrashQueue = false;
        }
      });
      req.on('timeout', () => {
        req.destroy();
        isFlushingCrashQueue = false;
      });
      req.on('error', () => {
        isFlushingCrashQueue = false;
      });
      req.write(postData);
      req.end();
    };

    sendNext();
  } catch (e) {
    isFlushingCrashQueue = false;
    console.error('Failed to flush crash queue:', e);
  }
}

function sendCrashReport(errorStack) {
  try {
    const hwid = getSystemHWID();
    const version = app.getVersion();
    
    const crashData = {
      hwid,
      version,
      errorStack
    };
    
    const postData = JSON.stringify(crashData);

    const options = {
      hostname: 'industrial-hub.duckdns.org',
      port: 443,
      path: '/api/crash',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      },
      timeout: 5000
    };

    let queued = false;
    const enqueueOnFailure = () => {
      if (queued) return;
      queued = true;
      saveToCrashQueue(crashData);
    };

    const req = https.request(options, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        enqueueOnFailure();
      }
      res.resume();
    });
    req.on('timeout', () => {
      req.destroy();
      enqueueOnFailure();
    });
    req.on('error', () => enqueueOnFailure());
    req.write(postData);
    req.end();
  } catch {
  }
}

process.on('uncaughtException', (err) => {
  resetDisplayGamma();
  console.error('Uncaught Exception:', err);
  logger.error('Uncaught Exception:', err);
  sendCrashReport(err.stack || err.message);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  logger.error('Unhandled Rejection:', reason);
  sendCrashReport(reason instanceof Error ? reason.stack : String(reason));
});

process.on('SIGTERM', () => {
  resetDisplayGamma();
  app.quit();
});

process.on('SIGINT', () => {
  resetDisplayGamma();
  app.quit();
});

app.on('render-process-gone', (event, webContents, details) => {
  if (mainWindow && !mainWindow.isDestroyed() && webContents === mainWindow.webContents) {
    resetDisplayGamma();
  }
  const msg = `Renderer process gone! Reason: ${details.reason}, Exit code: ${details.exitCode}`;
  logger.error(msg);
  sendCrashReport(msg);
});

instanceLockPromise.then(() => {
  if (!hasInstanceLock) return;

  app.whenReady().then(async () => {
  logger.init();
  configureProcessMonitor({ getHelperPath: getNativeHelperPath });

  if (isLaunchedFromArchiveOrTempDir()) {
    logger.warn(`[Startup] Blocked launch directly from archive/temp directory: ${getRealAppPath()}`);
    dialog.showMessageBoxSync({
      type: 'warning',
      title: 'Industrial Hub — Распакуйте архив',
      message: 'Запуск напрямую из ZIP-архива не поддерживается',
      detail: 'Сначала распакуйте архив, чтобы запустить Industrial Hub.\n\nДля распаковки просто перетащите файл из ZIP-папки на Рабочий стол или в папку «Загрузки» (либо нажмите «Извлечь все...»), а затем запустите его оттуда.',
      buttons: ['Понятно']
    });
    app.exit(0);
    return;
  }

  // Item icons cache directory: ALWAYS unified in app.getPath('userData')/items
  const itemsDir = path.join(app.getPath('userData'), 'items');

  // Auto-migrate from legacy cache locations if present and target has no icons
  try {
    if (!fs.existsSync(itemsDir)) {
      fs.mkdirSync(itemsDir, { recursive: true });
    }

    const currentCount = fs.readdirSync(itemsDir).filter(f => /\.(png|jpg|webp)$/i.test(f)).length;
    if (currentCount === 0) {
      const candidateLegacyDirs = [
        path.join(process.env.APPDATA || (process.platform === 'win32' ? path.join(os.homedir(), 'AppData', 'Roaming') : app.getPath('userData')), 'IndustrialHubClient', 'client', 'items'),
        path.join(app.getPath('userData'), 'cache', 'items')
      ];

      for (const legacyDir of candidateLegacyDirs) {
        if (fs.existsSync(legacyDir) && legacyDir !== itemsDir) {
          const legacyFiles = fs.readdirSync(legacyDir).filter(f => /\.(png|jpg|webp)$/i.test(f));
          if (legacyFiles.length > 0) {
            for (const f of legacyFiles) {
              const srcFile = path.join(legacyDir, f);
              const destFile = path.join(itemsDir, f);
              if (!fs.existsSync(destFile)) {
                try { fs.copyFileSync(srcFile, destFile); } catch {}
              }
            }
            console.log(`[AssetManager] Migrated ${legacyFiles.length} items from ${legacyDir} to ${itemsDir}`);
            break;
          }
        }
      }
    }

    // Clean up old legacy app-* binaries in IndustrialHubClient to free up disk space (never delete active app)
    try {
      const oldClientDir = path.join(process.env.APPDATA || '', 'IndustrialHubClient', 'client');
      if (fs.existsSync(oldClientDir)) {
        const activeCandidates = [
          getRealAppPath(),
          path.dirname(getRealExecutablePath()),
          process.env.PORTABLE_EXECUTABLE_FILE ? path.dirname(process.env.PORTABLE_EXECUTABLE_FILE) : null
        ]
          .filter(Boolean)
          .map((p) => {
            try { return (safeRealpath(p) || path.resolve(p)).replace(/[\\/]+$/, '').toLowerCase(); }
            catch { return path.resolve(p).replace(/[\\/]+$/, '').toLowerCase(); }
          });

        const oldAppFolders = fs.readdirSync(oldClientDir).filter(f => f.startsWith('app-'));
        for (const oldFolder of oldAppFolders) {
          const fullOldPath = path.join(oldClientDir, oldFolder);
          const normOld = (safeRealpath(fullOldPath) || path.resolve(fullOldPath)).replace(/[\\/]+$/, '').toLowerCase();
          const isActiveFolder = activeCandidates.some((active) => active === normOld || active.startsWith(normOld + path.sep));
          if (isActiveFolder) {
            console.log(`[AssetManager] Skipping active folder during legacy cleanup: ${oldFolder}`);
            continue;
          }
          try {
            fs.rmSync(fullOldPath, { recursive: true, force: true });
            console.log(`[AssetManager] Cleaned up obsolete legacy folder: ${oldFolder}`);
          } catch {}
        }
      }
    } catch {}
  } catch (e) {
    console.error('[AssetManager] Pre-seed / Migration error:', e);
  }

  assetManager = new AssetManager(itemsDir);
  protocol.handle('hub-asset', (req) => assetManager.handleProtocolRequest(req));

  if (!defaultSessionPermissionsConfigured) {
    defaultSessionPermissionsConfigured = true;
    const isClipboardPermission = (p) => p === 'clipboard-sanitized-write' || p === 'clipboard-write';
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
      const requestingUrl = details?.requestingUrl || webContents?.getURL?.() || '';
      const allowed = isClipboardPermission(permission) && isAllowedAppUrl(requestingUrl);
      callback(allowed);
    });
    session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
      if (!isClipboardPermission(permission)) return false;
      const wcUrl = webContents?.getURL?.() || '';
      return isAllowedAppUrl(wcUrl) || isAllowedAppUrl(requestingOrigin || '');
    });
    if (typeof session.defaultSession.setDevicePermissionHandler === 'function') {
      session.defaultSession.setDevicePermissionHandler(() => false);
    }
  }

  ipcMain.handle('assets:sync', async (event) => {
    assertTrustedSender(event);
    return await assetManager.syncAssets();
  });

  flushCrashQueue();
  setInterval(flushCrashQueue, 60000);

  // If running from root installation directory and a newer verified app-* folder exists, forward execution
  const currentAppPath = getRealAppPath();
  if (app.isPackaged && !path.basename(currentAppPath).startsWith('app-')) {
    try {
      const target = await findVerifiedForwardingTarget({
        rootDir: currentAppPath,
        currentVersion: app.getVersion(),
        appVersionDirRe: APP_VERSION_DIR_RE,
        compareSemverFn: compareSemver,
        verifySignatureFn: verifyFileSignature,
        logger
      });
      if (target) {
        console.log(`[Launcher] Newer verified version ${target.version} exists. Forwarding to ${target.exePath}`);
        updateApplicationShortcuts(target.exePath, target.dirPath);
        const child = child_process.spawn(target.exePath, process.argv.slice(1), {
          detached: true,
          stdio: 'ignore',
          cwd: target.dirPath
        });
        child.unref();
        app.exit(0);
        return;
      }
    } catch (e) {
      console.error('[Launcher] Forwarding check error:', e);
    }
  }

  // Handle auto-update cleanup args from the new process
  let cleanupPid = null;
  let cleanupDir = null;
  for (const arg of process.argv) {
    if (arg.startsWith('--cleanup-pid=')) cleanupPid = parseInt(arg.slice('--cleanup-pid='.length), 10);
    if (arg.startsWith('--cleanup-dir=')) cleanupDir = arg.slice('--cleanup-dir='.length);
  }

  if (cleanupPid && cleanupDir) {
    console.log(`Waiting for old process ${cleanupPid} to exit...`);
    const waitForPid = (pid, maxRetries = 20) => {
      return new Promise((resolve) => {
        let attempts = 0;
        const check = setInterval(() => {
          try {
            process.kill(pid, 0); // Throws if process doesn't exist
            attempts++;
            if (attempts >= maxRetries) {
              clearInterval(check);
              resolve(false);
            }
          } catch {
            clearInterval(check);
            resolve(true); // Process is gone
          }
        }, 500);
      });
    };
    
    await waitForPid(cleanupPid);
    
    try {
      const appRootReal = safeRealpath(getAppRootDir());
      if (appRootReal && cleanupDir && !isUncPath(cleanupDir)) {
        const resolvedCleanup = path.resolve(cleanupDir);
        const folderName = path.basename(resolvedCleanup);
        const parentDir = path.dirname(resolvedCleanup);
        const parentReal = safeRealpath(parentDir);
        if (
          APP_VERSION_DIR_RE.test(folderName) &&
          parentReal &&
          parentReal.toLowerCase() === appRootReal.toLowerCase() &&
          fs.existsSync(resolvedCleanup)
        ) {
          const stat = fs.lstatSync(resolvedCleanup);
          if (!stat.isSymbolicLink() && stat.isDirectory()) {
            const realCleanup = safeRealpath(resolvedCleanup);
            if (realCleanup && isPathInsideDir(realCleanup, appRootReal) && realCleanup.toLowerCase() !== appRootReal.toLowerCase()) {
              fs.rmSync(realCleanup, { recursive: true, force: true });
              console.log(`Cleaned up old version directory: ${realCleanup}`);
            }
          }
        }
      }
    } catch (e) {
      console.error(`Failed to clean up old directory ${cleanupDir}:`, e);
    }
  }

  // Cleanup old app-* folders (keep newest 3, delete older ones; never delete running dir or symlinks)
  try {
    const rootDir = getAppRootDir();
    const currentAppDirReal = safeRealpath(appPath);
    if (fs.existsSync(rootDir)) {
      const folders = fs.readdirSync(rootDir).filter(f => {
        if (!APP_VERSION_DIR_RE.test(f)) return false;
        try {
          const st = fs.lstatSync(path.join(rootDir, f));
          return !st.isSymbolicLink() && st.isDirectory();
        } catch {
          return false;
        }
      });
      if (folders.length > 3) {
        folders.sort((a, b) => compareSemver(b.replace(/^app-/, ''), a.replace(/^app-/, '')));
        for (let i = 3; i < folders.length; i++) {
          const folder = folders[i];
          const fullPath = path.join(rootDir, folder);
          const fullReal = safeRealpath(fullPath);
          if (currentAppDirReal && fullReal && fullReal.toLowerCase() === currentAppDirReal.toLowerCase()) {
            continue;
          }
          try {
            fs.rmSync(fullPath, { recursive: true, force: true });
            console.log('Deleted old version folder:', folder);
          } catch (e) {
            console.error('Failed to delete old folder:', folder, e);
          }
        }
      }
    }
  } catch (e) {
    console.error('Cleanup error:', e);
  }

  // Self-heal application shortcuts & sync auto-start after initial window paint (packaged builds only)
  if (app.isPackaged && process.env.IH_SKIP_SHORTCUTS !== '1' && !process.argv.includes('--skip-shortcuts')) {
    if (startupSyncTimer) clearTimeout(startupSyncTimer);
    startupSyncTimer = setTimeout(() => {
      startupSyncTimer = null;
      if (isQuitting) return;
      try {
        const stableExe = getStableLauncherExePath();
        if (!isDevelopmentOrTestExecutable(stableExe)) {
          updateApplicationShortcuts(stableExe);

          const isAutoStartConfigured = store.get('autoStart');
          const shouldAutoStart = isAutoStartConfigured ?? true;

          if (shouldAutoStart) {
            syncAutoStart(true);
          } else if (isAutoStartConfigured === false) {
            syncAutoStart(false);
          }
        }
      } catch (e) {
        console.error('Failed to self-heal shortcut or auto-start on startup:', e);
      }
    }, 1500);
  }

  
  handleSecureIpc('store:get', (_event, key) => {
    if (isSecretStoreKey(key)) return undefined;
    return store.get(key);
  });
  handleSecureIpc('store:set', (_event, key, val) => {
    if (isProtectedSetKey(key)) {
      logger.warn(`[Security] Blocked direct store:set for protected key: ${String(key)}`);
      return false;
    }
    store.set(key, val);
    if (key === 'language') {
      updateMainTrayMenu();
      batteryManager?.syncTrays();
    }
    return true;
  });
  handleSecureIpc('store:clear', () => {
    accountManager?.clearStoredSession();
    inMemoryDevKey = null;
    inMemoryDeviceToken = null;
    inMemoryClanSecret = null;
    const res = store.clear();
    updateMainTrayMenu();
    return res;
  });
  handleSecureIpc('store:getAll', () => {
    const raw = { ...store.store };
    for (const secretKey of SECRET_STORE_KEYS) {
      delete raw[secretKey];
    }
    return raw;
  });

  handleSecureIpc('dev:saveKey', (_event, rawKey) => {
    try {
      if (!rawKey || typeof rawKey !== 'string') return { success: false, error: 'Empty key' };
      const trimmed = rawKey.trim();
      if (!trimmed) return { success: false, error: 'Empty key' };
      if (safeStorage && safeStorage.isEncryptionAvailable()) {
        const encrypted = safeStorage.encryptString(trimmed).toString('base64');
        store.set('dev_encrypted_key', { v: 2, enc: 'dpapi', data: encrypted });
        inMemoryDevKey = null;
        return { success: true, method: 'dpapi' };
      } else {
        // Never persist unencrypted/base64 secrets to disk; keep in main-process memory only
        inMemoryDevKey = trimmed;
        store.delete('dev_encrypted_key');
        logger.warn('[Security] safeStorage unavailable; keeping dev key in memory only');
        return { success: true, method: 'memory' };
      }
    } catch (e) {
      console.error('Failed to save dev key:', e);
      return { success: false, error: e.message };
    }
  });

  handleSecureIpc('dev:hasKey', () => {
    return Boolean(getDecryptedDevKey());
  });

  handleSecureIpc('dev:removeKey', () => {
    inMemoryDevKey = null;
    store.delete('dev_encrypted_key');
    return true;
  });

  handleSecureIpc('dev:signChallenge', (_event, payload) => {
    try {
      const rawKey = getDecryptedDevKey();
      if (!rawKey) return { success: false, error: 'No key stored' };
      const nonce = typeof payload?.nonce === 'string' ? payload.nonce.trim() : '';
      if (!/^[a-fA-F0-9]{32,128}$/.test(nonce)) {
        return { success: false, error: 'Invalid challenge nonce' };
      }
      const ts = Number(payload?.timestamp);
      if (!Number.isSafeInteger(ts) || Math.abs(Date.now() - ts) > 5 * 60 * 1000) {
        return { success: false, error: 'Expired or invalid challenge timestamp' };
      }
      const deviceId = getInstallationId();
      const messageToSign = `${nonce}:${ts}:${deviceId}`;
      const signature = crypto.createHmac('sha256', rawKey).update(messageToSign).digest('hex');
      return { success: true, signature };
    } catch (e) {
      console.error('Failed to sign dev challenge:', e);
      return { success: false, error: e.message };
    }
  });

  handleSecureIpc('dev:adminFetch', async (_event, req) => {
    try {
      if (!req || typeof req !== 'object') {
        return { ok: false, status: 400, error: 'Invalid request' };
      }
      const method = String(req.method || 'GET').toUpperCase();
      if (!['POST', 'DELETE'].includes(method)) {
        return { ok: false, status: 405, error: 'Method not allowed' };
      }
      const reqPath = typeof req.path === 'string' ? req.path.trim() : '';
      const isAllowedPath =
        reqPath === '/api/schemes' ||
        /^\/api\/schemes\/[a-zA-Z0-9._~%-]+$/.test(reqPath) ||
        reqPath === '/api/upload/banner' ||
        reqPath.startsWith('/api/upload/banner?');

      if (!isAllowedPath || reqPath.includes('..') || reqPath.includes('\\')) {
        logger.warn('[Security] Blocked dev:adminFetch to disallowed path:', reqPath);
        return { ok: false, status: 403, error: 'Disallowed admin endpoint' };
      }

      const targetBase = isDev && req.useLocal === true ? ADMIN_API_DEV_ORIGIN : ADMIN_API_PROD_ORIGIN;
      const targetUrl = new URL(reqPath, targetBase);
      if (targetUrl.origin !== ADMIN_API_PROD_ORIGIN && !(isDev && targetUrl.origin === ADMIN_API_DEV_ORIGIN)) {
        return { ok: false, status: 403, error: 'Disallowed admin origin' };
      }

      // Strip any accidental credential query params on banner endpoints
      if (targetUrl.pathname === '/api/upload/banner') {
        targetUrl.searchParams.delete('clanSecret');
        targetUrl.searchParams.delete('devMasterKey');
        targetUrl.searchParams.delete('hwid');
        targetUrl.searchParams.delete('deviceId');
      }

      const devKey = getDecryptedDevKey();
      const requireDevKey = req.requireDevKey === true;
      if (requireDevKey && !devKey) {
        return { ok: false, status: 401, error: 'Ключ разработчика (X-Dev-Master-Key) не найден.' };
      }

      const headers = {
        Accept: 'application/json',
        'X-Client-Type': 'desktop'
      };
      if (requireDevKey && devKey) {
        headers['X-Dev-Master-Key'] = devKey;
      }

      const HEADER_CANONICAL_MAP = {
        'content-type': 'Content-Type',
        'x-guild-id': 'X-Guild-Id',
        'x-slot': 'X-Slot',
        'x-clan-secret': 'X-Clan-Secret'
      };
      if (req.headers && typeof req.headers === 'object') {
        for (const [k, v] of Object.entries(req.headers)) {
          const canonical = HEADER_CANONICAL_MAP[String(k).toLowerCase()];
          if (canonical && typeof v === 'string' && v.trim()) {
            headers[canonical] = v;
          }
        }
      }
      if (targetUrl.pathname === '/api/upload/banner') {
        const deviceId = getInstallationId();
        headers['X-Device-Id'] = deviceId;
        headers['X-HWID'] = deviceId;
        if (!headers['X-Clan-Secret']) {
          const storedClanSecret = getDecryptedClanSecret();
          if (storedClanSecret) {
            headers['X-Clan-Secret'] = storedClanSecret;
          }
        }
      }

      let bodyPayload = undefined;
      if (method === 'POST') {
        if (typeof req.bodyBase64 === 'string') {
          const buf = Buffer.from(req.bodyBase64, 'base64');
          if (buf.length > 2 * 1024 * 1024) {
            return { ok: false, status: 413, error: 'Размер файла превышает лимит 2 МБ' };
          }
          bodyPayload = buf;
        } else if (req.bodyJson !== undefined) {
          headers['Content-Type'] = 'application/json';
          bodyPayload = JSON.stringify(req.bodyJson);
        }
      }

      const timeoutMs = Number.isFinite(Number(req.timeoutMs))
        ? Math.max(2000, Math.min(30000, Number(req.timeoutMs)))
        : 15000;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch(targetUrl.href, {
          method,
          headers,
          body: bodyPayload,
          redirect: 'error',
          signal: controller.signal
        });
        const text = await resp.text().catch(() => '');
        let json = null;
        if (text) {
          try { json = JSON.parse(text); } catch { json = null; }
        }
        return {
          ok: resp.ok,
          status: resp.status,
          data: json,
          error: (json && json.error) || (!resp.ok ? `HTTP ${resp.status}` : null)
        };
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      return {
        ok: false,
        status: 0,
        data: null,
        error: err?.name === 'AbortError' ? 'Request timed out' : (err?.message || 'Network error')
      };
    }
  });

  function autoDetectRustPathInternal() {
    try {
      if (process.platform !== 'win32') return null;

      const regResult = child_process.execFileSync(
        'reg.exe',
        ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'],
        { windowsHide: true }
      ).toString();
      const match = regResult.match(/SteamPath\s+REG_SZ\s+(.*)/i);
      if (!match || !match[1]) return null;

      let steamPath = match[1].trim();
      steamPath = steamPath.replace(/\//g, '\\');

      const defaultRustPath = path.join(steamPath, 'steamapps', 'common', 'Rust');
      const defaultCheck = validateRustInstallDir(defaultRustPath);
      if (defaultCheck.valid) {
        return defaultCheck.path;
      }

      const vdfPath = path.join(steamPath, 'steamapps', 'libraryfolders.vdf');
      if (!fs.existsSync(vdfPath)) return null;

      const vdfContent = fs.readFileSync(vdfPath, 'utf8');
      const pathRegex = /"path"\s+"([^"]+)"/g;
      let libMatch;

      while ((libMatch = pathRegex.exec(vdfContent)) !== null) {
        let libPath = libMatch[1];
        libPath = libPath.replace(/\\\\/g, '\\');

        const possibleRustPath = path.join(libPath, 'steamapps', 'common', 'Rust');
        const check = validateRustInstallDir(possibleRustPath);
        if (check.valid) {
          return check.path;
        }
      }
      return null;
    } catch (error) {
      console.error('Error detecting Rust path in main:', error);
      return null;
    }
  }

  handleSecureIpc('autoDetectRustPath', () => {
    const detected = autoDetectRustPathInternal();
    if (detected) {
      store.set('rustPath', detected);
    }
    return detected;
  });

  handleSecureIpc('browseForRustPath', async () => {
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory'],
      title: 'Select Rust Folder'
    });
    if (!result.canceled && result.filePaths.length > 0) {
      const check = validateRustInstallDir(result.filePaths[0]);
      if (check.valid) {
        store.set('rustPath', check.path);
        return check.path;
      }
      logger.warn('[Security] Rejected invalid Rust directory chosen via dialog:', result.filePaths[0], check.error);
      return null;
    }
    return null;
  });

  handleSecureIpc('rustPath:setValidated', (_event, rawPath) => {
    const check = validateRustInstallDir(rawPath);
    if (!check.valid) {
      logger.warn('[Security] Rejected invalid manual rustPath:', rawPath, check.error);
      return { success: false, error: check.error };
    }
    store.set('rustPath', check.path);
    return { success: true, path: check.path };
  });

  handleSecureIpc('diagnostics:pingUrl', async (event, urlStr) => {
    return new Promise((resolve) => {
      const start = Date.now();

      const fetchWithRedirects = async (currentUrlStr, redirectsLeft = 5) => {
        try {
          const url = new URL(currentUrlStr);
          if (url.protocol !== 'http:' && url.protocol !== 'https:') {
            return resolve({ status: 'error', time: 0, msg: 'Invalid protocol' });
          }
          if (url.username || url.password) {
            return resolve({ status: 'error', time: 0, msg: 'Credentials in URL blocked' });
          }

          let pinned;
          try {
            pinned = await resolveAndValidateHost(url.hostname);
          } catch (dnsErr) {
            return resolve({ status: 'error', time: 0, msg: dnsErr?.message || 'Private address blocked' });
          }

          const protocol = url.protocol === 'https:' ? https : http;
          const pinnedLookup = (_host, opts, cb) => {
            if (typeof opts === 'function') {
              return opts(null, pinned.address, pinned.family);
            }
            if (opts && opts.all) {
              return cb(null, [{ address: pinned.address, family: pinned.family }]);
            }
            return cb(null, pinned.address, pinned.family);
          };

          const reqOpts = {
            timeout: 4000,
            lookup: pinnedLookup,
            headers: {
              'User-Agent': 'Industrial-Hub/2.0 (Windows NT 10.0; Win64; x64)',
              'Accept': 'application/vnd.github.v3+json, application/json, text/plain, */*'
            }
          };
          if (url.protocol === 'https:') {
            reqOpts.servername = url.hostname.replace(/^\[|\]$/g, '');
          }

          const req = protocol.get(currentUrlStr, reqOpts, (res) => {
            res.resume();

            // Follow HTTP redirects (301, 302, 307, 308)
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
              if (redirectsLeft > 0) {
                try {
                  const redirectUrl = new URL(res.headers.location, currentUrlStr).href;
                  return fetchWithRedirects(redirectUrl, redirectsLeft - 1);
                } catch {
                  // If parsing redirect URL fails, proceed to report status
                }
              } else {
                return resolve({ status: 'warning', time: Date.now() - start, msg: 'Too many redirects' });
              }
            }

            const time = Date.now() - start;
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve({ status: 'ok', time, msg: res.statusCode === 200 ? '200 OK' : `${res.statusCode} ${res.statusMessage || 'OK'}` });
            } else if (res.statusCode >= 300 && res.statusCode < 400) {
              resolve({ status: 'warning', time, msg: `${res.statusCode} ${res.statusMessage || 'Redirect'}` });
            } else {
              resolve({ status: 'warning', time, msg: `HTTP ${res.statusCode}` });
            }
          });
          
          req.on('timeout', () => {
            req.destroy();
            resolve({ status: 'error', time: Date.now() - start, msg: 'Timeout' });
          });
          
          req.on('error', (err) => {
            resolve({ status: 'error', time: Date.now() - start, msg: err.message });
          });
        } catch (e) {
          console.error(e);
          resolve({ status: 'error', time: 0, msg: 'Invalid URL' });
        }
      };

      fetchWithRedirects(urlStr);
    });
  });

  let totalUptimeBase = 0;
  try {
    const uptimeFile = path.join(app.getPath('userData'), 'total_uptime.json');
    if (fs.existsSync(uptimeFile)) {
      const uData = JSON.parse(fs.readFileSync(uptimeFile, 'utf8'));
      totalUptimeBase = uData.totalSeconds || 0;
    }
  } catch (e) {
    console.error('Failed to read total_uptime:', e);
  }

  const sessionStartTime = Date.now();
  setInterval(() => {
    try {
      const currentSessionSec = Math.floor((Date.now() - sessionStartTime) / 1000);
      const uptimeFile = path.join(app.getPath('userData'), 'total_uptime.json');
      fs.promises.writeFile(uptimeFile, JSON.stringify({ totalSeconds: totalUptimeBase + currentSessionSec }), 'utf8').catch(()=>{});
    } catch {}
  }, 300000); // 5 minutes

  app.on('before-quit', () => {
    resetDisplayGamma();
    try {
      const currentSessionSec = Math.floor((Date.now() - sessionStartTime) / 1000);
      const uptimeFile = path.join(app.getPath('userData'), 'total_uptime.json');
      fs.writeFileSync(uptimeFile, JSON.stringify({ totalSeconds: totalUptimeBase + currentSessionSec }), 'utf8');
    } catch {}
  });


  let cachedHardwareInfo = null;

  handleSecureIpc('diagnostics:getHardwareInfo', async () => {
    const currentSessionSec = Math.floor((Date.now() - sessionStartTime) / 1000);

    if (!cachedHardwareInfo) {
      const cpus = os.cpus();
      let osName = '';
      if (process.platform === 'win32') {
        const build = parseInt((os.release() || '').split('.')[2], 10);
        if (!isNaN(build)) {
          if (build >= 22000) osName = 'Windows 11';
          else if (build >= 10240) osName = 'Windows 10';
          else if (build >= 9600) osName = 'Windows 8.1';
          else if (build >= 9200) osName = 'Windows 8';
          else if (build >= 7600) osName = 'Windows 7';
          else osName = 'Windows';
        } else {
          osName = 'Windows';
        }
      } else if (process.platform === 'darwin') {
        osName = 'macOS';
      } else if (process.platform === 'linux') {
        osName = 'Linux';
      } else {
        osName = os.platform();
      }

      let gpuName = 'Unknown';
      if (process.platform === 'win32') {
        try {
          const stdout = await new Promise((resolve, reject) => {
            child_process.execFile('powershell.exe', [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              '(Get-CimInstance Win32_VideoController).Name'
            ], { encoding: 'utf8', windowsHide: true, timeout: 4000 }, (err, out) => {
              if (err && !out) return reject(err);
              resolve(String(out || ''));
            });
          });
          const lines = stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
          if (lines.length > 0) {
            lines.sort((a, b) => {
              const isDiscrete = (n) => /geforce|rtx|gtx|radeon\s*rx|arc/i.test(n) ? 1 : 0;
              return isDiscrete(b) - isDiscrete(a);
            });
            gpuName = lines.join(' / ');
          }
        } catch (err) {
          console.warn('[diagnostics] Failed to query GPU:', err.message);
        }
      }

      cachedHardwareInfo = {
        pcName: os.hostname() || 'Desktop PC',
        platform: os.platform(),
        osName,
        release: os.release(),
        arch: os.arch(),
        cpu: cpus.length > 0 ? cpus[0].model.trim() : 'Unknown',
        gpu: gpuName,
        cores: cpus.length,
        ramTotal: Math.round(os.totalmem() / (1024 * 1024 * 1024))
      };
    }

    return {
      ...cachedHardwareInfo,
      ramFree: Math.round(os.freemem() / (1024 * 1024 * 1024)),
      appUptime: Math.floor(process.uptime()),
      totalAppUptime: totalUptimeBase + currentSessionSec,
      systemUptime: os.uptime()
    };
  });

  handleSecureIpc('diagnostics:getAppPath', () => {
    return getRealAppPath();
  });

  handleSecureIpc('diagnostics:getAppDataPath', () => {
    return app.getPath('userData');
  });

  handleSecureIpc('diagnostics:getAppVersionInfo', () => {
    let version = app.getVersion();
    let lastUpdated = null;
    try {
      const lastUpdateFile = path.join(app.getPath('userData'), 'last_update.json');
      if (fs.existsSync(lastUpdateFile)) {
        const uData = JSON.parse(fs.readFileSync(lastUpdateFile, 'utf8'));
        if (uData && uData.lastUpdated) {
          lastUpdated = uData.lastUpdated;
        }
      }
    } catch (e) {
      console.error(e);
    }
    return { version, lastUpdated };
  });

  handleSecureIpc('diagnostics:checkAppIntegrity', () => {
    const appPath = getRealAppPath();
    const isPackaged = app.isPackaged || !fs.existsSync(path.join(process.cwd(), 'src'));

    const checks = isPackaged
      ? [
          { name: 'Executable (Binary)', relative: path.basename(process.execPath), checkPath: process.execPath },
          { name: 'App Data Directory', relative: 'industrial-hub', checkPath: app.getPath('userData') }
        ]
      : [
          { name: 'package.json (Config)', relative: 'package.json', checkPath: path.join(appPath, 'package.json') },
          { name: 'src/assets (Images/Icons)', relative: 'src/assets', checkPath: path.join(appPath, 'src', 'assets') },
          { name: 'electron/main.js (Core DLL/Main)', relative: 'electron/main.js', checkPath: path.join(appPath, 'electron', 'main.js') },
          { name: 'index.html (Entry)', relative: 'index.html', checkPath: path.join(appPath, 'index.html') }
        ];
    
    const results = checks.map(item => {
      let exists = false;
      let type = 'missing';
      try {
        if (fs.existsSync(item.checkPath)) {
          exists = true;
          const stat = fs.statSync(item.checkPath);
          type = stat.isDirectory() ? 'folder' : 'file';
        }
      } catch (e) {
        console.error(e);
      }
      return { name: item.name, relative: item.relative, fullPath: item.checkPath, exists, type };
    });
    
    const allExist = results.every(r => r.exists);
    return { status: allExist ? 'ok' : 'warning', details: results };
  });

  handleSecureIpc('diagnostics:checkRustIntegrity', () => {
    const trustedRustPath = resolveTrustedRustDir();
    if (!trustedRustPath) {
      return { status: 'error', details: [] };
    }

    const checks = [
      { name: 'keys.cfg', relative: path.join('cfg', 'keys.cfg') },
      { name: 'client.cfg', relative: path.join('cfg', 'client.cfg') }
    ];

    const results = checks.map(item => {
      const target = resolveTrustedCfgTarget(item.name, { createParents: false });
      let checkPath = path.join(trustedRustPath, item.relative);
      let exists = false;
      let type = 'missing';
      try {
        if (target && target.exists && target.targetPath) {
          checkPath = target.targetPath;
          exists = true;
          type = 'file';
        }
      } catch (e) {
        console.error(e);
      }
      return { name: item.name, relative: item.relative, fullPath: checkPath, exists, type };
    });

    const allExist = results.every(r => r.exists);
    return { status: allExist ? 'ok' : 'warning', details: results };
  });

  handleSecureIpc('config:readConfig', (_event, _clientRustPath, filename) => {
    if (!filename || typeof filename !== 'string') return null;
    try {
      const target = resolveTrustedCfgTarget(filename, { createParents: false });
      if (!target) {
        logger.warn('[Security] Blocked config:readConfig for disallowed filename:', filename);
        return '';
      }
      if (!target.exists || !target.targetPath) {
        return '';
      }
      return fs.readFileSync(target.targetPath, 'utf8');
    } catch (err) {
      console.error(`Failed to read config ${filename}:`, err);
      return '';
    }
  });

  handleSecureIpc('config:writeConfig', (_event, _clientRustPath, filename, content) => {
    if (!filename || typeof filename !== 'string' || typeof content !== 'string') return false;
    try {
      const target = resolveTrustedCfgTarget(filename, { createParents: true });
      if (!target || !target.targetPath) {
        logger.warn('[Security] Blocked config:writeConfig for disallowed filename:', filename);
        return false;
      }
      fs.writeFileSync(target.targetPath, content, 'utf8');
      return true;
    } catch (e) {
      const isPerm = e.code === 'EPERM' || e.code === 'EACCES';
      const msg = `Failed to write config ${filename}: ${e.message}${isPerm ? ' (PERMISSION DENIED: Run app as administrator if directory is protected)' : ''}`;
      console.error(msg);
      logger.error(msg);
      return false;
    }
  });

  // --- Reusable Anti-Cheat Guard & Storage Cleaner IPC ---
  const resolveEffectiveRustPath = () => resolveTrustedRustDir() || autoDetectRustPathInternal() || null;

  handleSecureIpc('config:isRustRunning', async () => {
    try {
      const status = await isAnySteamGameRunning(resolveEffectiveRustPath());
      return Boolean(status?.rustRunning);
    } catch (err) {
      logger.error('[AntiCheat] Failed to check if Rust is running:', err?.message || err);
      return false;
    }
  });

  handleSecureIpc('system:isAnyGameRunning', async () => {
    try {
      return await isAnySteamGameRunning(resolveEffectiveRustPath());
    } catch (err) {
      logger.error('[AntiCheat] Failed to check running Steam/Rust games:', err?.message || err);
      return { running: false, rustRunning: false, runningAppId: 0, runningGameName: null };
    }
  });

  handleSecureIpc('cleaner:scan', async () => {
    try {
      const rustPath = resolveEffectiveRustPath();
      return await scanStorage({
        rustPath,
        nativeHelperPath: getNativeHelperPath()
      });
    } catch (err) {
      logger.error('[Cleaner] Scan failed:', err?.message || err);
      return { error: err?.message || 'Scan failed' };
    }
  });

  handleSecureIpc('cleaner:cleanRustMaps', async () => {
    try {
      const rustPath = resolveEffectiveRustPath();
      const res = await cleanRustMaps({ rustPath });
      if (res.success) {
        logger.info(`[Cleaner] Cleaned Rust maps: freed=${res.freedBytes} bytes, deleted=${res.deletedCount}, skipped=${res.skippedCount}`);
      } else if (res.blockedByGame) {
        logger.warn('[Cleaner] Blocked Rust maps cleanup: game is currently running');
      }
      return res;
    } catch (err) {
      logger.error('[Cleaner] cleanRustMaps error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to clean Rust maps' };
    }
  });

  handleSecureIpc('cleaner:cleanRustWorkshop', async () => {
    try {
      const rustPath = resolveEffectiveRustPath();
      const res = await cleanRustWorkshop({ rustPath });
      if (res.success) {
        logger.info(`[Cleaner] Cleaned Rust workshop (252490): freed=${res.freedBytes} bytes, deleted=${res.deletedCount}, skipped=${res.skippedCount}`);
      } else if (res.blockedByGame) {
        logger.warn('[Cleaner] Blocked Rust workshop cleanup: game is currently running');
      }
      return res;
    } catch (err) {
      logger.error('[Cleaner] cleanRustWorkshop error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to clean Rust workshop' };
    }
  });

  handleSecureIpc('cleaner:cleanRecycleBin', async () => {
    try {
      const rustPath = resolveEffectiveRustPath();
      const res = await cleanRecycleBin({
        rustPath,
        nativeHelperPath: getNativeHelperPath()
      });
      if (res.success) {
        logger.info(`[Cleaner] Emptied Windows Recycle Bin: freed=${res.freedBytes} bytes, deleted=${res.deletedCount}`);
      } else if (res.blockedByGame) {
        logger.warn('[Cleaner] Blocked Recycle Bin cleanup: game is currently running');
      }
      return res;
    } catch (err) {
      logger.error('[Cleaner] cleanRecycleBin error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to empty Recycle Bin' };
    }
  });

  handleSecureIpc('cleaner:cleanSafeCache', async (_event, ids) => {
    try {
      const rustPath = resolveEffectiveRustPath();
      const res = await cleanSafeCache({ rustPath, ids });
      if (res.success) {
        logger.info(`[Cleaner] Cleaned safe caches [${(res.cleanedIds || []).join(', ')}]: freed=${res.freedBytes} bytes, deleted=${res.deletedCount}, skipped=${res.skippedCount}`);
      } else if (res.blockedByGame) {
        logger.warn('[Cleaner] Blocked safe cache cleanup: game is currently running');
      }
      return res;
    } catch (err) {
      logger.error('[Cleaner] cleanSafeCache error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to clean safe cache' };
    }
  });

  handleSecureIpc('cleaner:openGameFolder', async (_event, targetPath) => {
    try {
      const rustPath = resolveEffectiveRustPath();
      const validated = await validateSteamGamePath(targetPath, rustPath);
      if (!validated) {
        logger.warn('[Cleaner] Blocked openGameFolder for unauthorized or missing path:', targetPath);
        return false;
      }
      const errMsg = await shell.openPath(validated);
      return !errMsg;
    } catch (err) {
      logger.error('[Cleaner] openGameFolder error:', err?.message || err);
      return false;
    }
  });

  handleSecureIpc('cleaner:uninstallSteamApp', async (_event, appid) => {
    try {
      const validId = validateSteamAppId(appid);
      if (!validId) {
        logger.warn('[Cleaner] Blocked uninstallSteamApp for invalid appid:', appid);
        return false;
      }
      await shell.openExternal(`steam://uninstall/${validId}`);
      return true;
    } catch (err) {
      logger.error('[Cleaner] uninstallSteamApp error:', err?.message || err);
      return false;
    }
  });

  handleSecureIpc('config:fileExists', (_event, fullPath) => {
    try {
      const rustRootReal = resolveTrustedRustDir();
      if (!rustRootReal) return false;
      const rel = extractRelativeCfgFromFullPath(fullPath, rustRootReal);
      if (!rel) return false;
      const target = resolveTrustedCfgTarget(rel, { createParents: false });
      return Boolean(target && target.exists);
    } catch {
      return false;
    }
  });

  handleSecureIpc('config:copyFile', (_event, srcPath, destPath) => {
    try {
      const rustRootReal = resolveTrustedRustDir();
      if (!rustRootReal) return false;
      const srcRel = extractRelativeCfgFromFullPath(srcPath, rustRootReal);
      const destRel = extractRelativeCfgFromFullPath(destPath, rustRootReal);
      if (!srcRel || !destRel) {
        logger.warn('[Security] Blocked config:copyFile outside allowed cfg whitelist');
        return false;
      }
      const srcTarget = resolveTrustedCfgTarget(srcRel, { createParents: false });
      if (!srcTarget || !srcTarget.exists || !srcTarget.targetPath) return false;
      const destTarget = resolveTrustedCfgTarget(destRel, { createParents: true });
      if (!destTarget || !destTarget.targetPath) return false;
      fs.copyFileSync(srcTarget.targetPath, destTarget.targetPath);
      return true;
    } catch (e) {
      console.error('Failed to copy file:', e);
      return false;
    }
  });

  handleSecureIpc('config:ensureDir', (_event, dirPath) => {
    try {
      const rustRootReal = resolveTrustedRustDir();
      if (!rustRootReal || !dirPath || typeof dirPath !== 'string' || dirPath.includes('\0') || isUncPath(dirPath)) {
        return false;
      }
      const cfgDir = path.join(rustRootReal, 'cfg');
      const backupsDir = path.join(cfgDir, 'industrial_hub_backups');
      const resolvedDir = path.resolve(dirPath);
      const normTarget = process.platform === 'win32' ? resolvedDir.toLowerCase() : resolvedDir;
      const normCfg = process.platform === 'win32' ? cfgDir.toLowerCase() : cfgDir;
      const normBackups = process.platform === 'win32' ? backupsDir.toLowerCase() : backupsDir;

      if (normTarget !== normCfg && normTarget !== normBackups) {
        logger.warn('[Security] Blocked config:ensureDir for disallowed directory:', dirPath);
        return false;
      }

      if (!fs.existsSync(cfgDir)) {
        fs.mkdirSync(cfgDir, { recursive: true });
      }
      const cfgStat = fs.lstatSync(cfgDir);
      if (cfgStat.isSymbolicLink() || !cfgStat.isDirectory()) return false;
      const cfgReal = safeRealpath(cfgDir);
      if (!cfgReal || !isPathInsideDir(cfgReal, rustRootReal)) return false;

      if (normTarget === normBackups) {
        const realBackupsCandidate = path.join(cfgReal, 'industrial_hub_backups');
        if (!fs.existsSync(realBackupsCandidate)) {
          fs.mkdirSync(realBackupsCandidate, { recursive: true });
        }
        const bStat = fs.lstatSync(realBackupsCandidate);
        if (bStat.isSymbolicLink() || !bStat.isDirectory()) return false;
        const bReal = safeRealpath(realBackupsCandidate);
        if (!bReal || !isPathInsideDir(bReal, cfgReal)) return false;
      }
      return true;
    } catch (e) {
      console.error('Failed to create directory:', e);
      return false;
    }
  });

  async function buildFramePacingStatus(options = {}) {
    let rustPath = resolveTrustedRustDir();
    if (!rustPath) {
      const detected = autoDetectRustPathInternal();
      if (detected) {
        store.set('rustPath', detected);
        rustPath = detected;
      }
    }
    if (!rustPath) {
      return { rustFound: false, bannerMode: 'none' };
    }

    const allDisplays = screen.getAllDisplays();
    const primaryDisplay = screen.getPrimaryDisplay();
    const { steamPath } = await getSteamLibraries(rustPath).catch(() => ({ steamPath: null }));
    const savedState = store.get('framePacingState', {}) || {};

    return analyzeFramePacing({
      rustPath,
      displays: allDisplays,
      primaryDisplayId: primaryDisplay?.id ?? null,
      savedState,
      selectedDisplayId: options?.selectedDisplayId ?? null,
      steamPath
    });
  }

  handleSecureIpc('framePacing:getStatus', async (_event, options = {}) => {
    try {
      return await buildFramePacingStatus(options);
    } catch (err) {
      logger.error('[FramePacing] Failed to analyze frame pacing:', err?.message || err);
      return { rustFound: false, bannerMode: 'none', error: 'analysis_failed' };
    }
  });

  handleSecureIpc('framePacing:apply', async (_event, payload = {}) => {
    try {
      let rustPath = resolveTrustedRustDir();
      if (!rustPath) {
        const detected = autoDetectRustPathInternal();
        if (detected) {
          store.set('rustPath', detected);
          rustPath = detected;
        }
      }
      if (!rustPath) {
        return { success: false, error: 'rust_not_found' };
      }

      const gameStatus = await isAnySteamGameRunning(rustPath);
      if (gameStatus?.rustRunning) {
        return { success: false, error: 'rust_running' };
      }

      const status = await buildFramePacingStatus({ selectedDisplayId: payload?.displayId });
      let targetFps;
      if (payload?.targetFps != null && payload?.targetFps !== '') {
        const parsed = Number(payload.targetFps);
        if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 30 || parsed > 500) {
          return { success: false, error: 'invalid_limit' };
        }
        targetFps = parsed;
      } else {
        targetFps = status.recommendedFpsLimit;
        if (!Number.isFinite(targetFps) || targetFps < 30 || targetFps > 500) {
          return { success: false, error: 'invalid_limit' };
        }
      }

      const target = resolveTrustedCfgTarget('client.cfg', { createParents: true });
      if (!target || !target.targetPath) {
        return { success: false, error: 'cfg_blocked' };
      }

      const currentContent = target.exists ? fs.readFileSync(target.targetPath, 'utf8') : '';
      const currentCfg = parseClientCfgFrameSettings(currentContent);
      const prevState = store.get('framePacingState', {}) || {};
      const previousFpsLimit = prevState.enabled === true
        ? (Object.prototype.hasOwnProperty.call(prevState, 'previousFpsLimit') ? prevState.previousFpsLimit : null)
        : currentCfg.fpsLimit;

      const patchedContent = patchClientCfgFpsLimit(currentContent, targetFps);
      fs.writeFileSync(target.targetPath, patchedContent, 'utf8');

      const activeDisplayId = status.activeDisplay?.id ?? prevState.displayId ?? null;
      store.set('framePacingState', {
        enabled: true,
        appliedFpsLimit: targetFps,
        previousFpsLimit,
        displayId: activeDisplayId,
        isCustom: Boolean(payload?.isCustom),
        dismissed: false,
        revertDismissed: false,
        appliedAt: Date.now()
      });

      const nextStatus = await buildFramePacingStatus({ selectedDisplayId: activeDisplayId });
      return { success: true, appliedFpsLimit: targetFps, status: nextStatus };
    } catch (err) {
      logger.error('[FramePacing] Failed to apply FPS limit:', err?.message || err);
      return { success: false, error: err?.code === 'EPERM' || err?.code === 'EACCES' ? 'permission_denied' : 'write_failed' };
    }
  });

  handleSecureIpc('framePacing:revert', async () => {
    try {
      let rustPath = resolveTrustedRustDir();
      if (!rustPath) {
        const detected = autoDetectRustPathInternal();
        if (detected) {
          store.set('rustPath', detected);
          rustPath = detected;
        }
      }
      if (!rustPath) {
        return { success: false, error: 'rust_not_found' };
      }

      const gameStatus = await isAnySteamGameRunning(rustPath);
      if (gameStatus?.rustRunning) {
        return { success: false, error: 'rust_running' };
      }

      const prevState = store.get('framePacingState', {}) || {};
      const target = resolveTrustedCfgTarget('client.cfg', { createParents: true });
      if (!target || !target.targetPath) {
        return { success: false, error: 'cfg_blocked' };
      }

      const currentContent = target.exists ? fs.readFileSync(target.targetPath, 'utf8') : '';
      const rawPrevious = Object.prototype.hasOwnProperty.call(prevState, 'previousFpsLimit')
        ? prevState.previousFpsLimit
        : null;
      const restoreLimit = Number.isFinite(rawPrevious) && rawPrevious >= 0 ? Math.round(rawPrevious) : null;
      const patchedContent = patchClientCfgFpsLimit(currentContent, restoreLimit);
      fs.writeFileSync(target.targetPath, patchedContent, 'utf8');

      const displayId = prevState.displayId ?? null;
      store.set('framePacingState', {
        enabled: false,
        appliedFpsLimit: null,
        previousFpsLimit: null,
        isCustom: false,
        dismissed: Boolean(prevState.dismissed),
        revertDismissed: false,
        displayId
      });

      const nextStatus = await buildFramePacingStatus({ selectedDisplayId: displayId });
      return { success: true, restoredFpsLimit: restoreLimit, status: nextStatus };
    } catch (err) {
      logger.error('[FramePacing] Failed to revert FPS limit:', err?.message || err);
      return { success: false, error: err?.code === 'EPERM' || err?.code === 'EACCES' ? 'permission_denied' : 'write_failed' };
    }
  });

  handleSecureIpc('framePacing:setDismissed', async (_event, payload = {}) => {
    try {
      const mode = payload?.mode === 'revert' ? 'revert' : 'optimize';
      const dismissed = payload?.dismissed !== false;
      const prevState = store.get('framePacingState', {}) || {};
      const nextState = mode === 'revert'
        ? { ...prevState, revertDismissed: dismissed }
        : { ...prevState, dismissed };
      store.set('framePacingState', nextState);
      return { success: true, status: await buildFramePacingStatus() };
    } catch (err) {
      logger.error('[FramePacing] Failed to update dismissed state:', err?.message || err);
      return { success: false, error: 'store_failed' };
    }
  });

  handleSecureIpc('framePacing:setDisplay', async (_event, displayId) => {
    try {
      const prevState = store.get('framePacingState', {}) || {};
      const nextDisplayId = displayId != null && String(displayId).trim().length > 0
        ? String(displayId).trim()
        : null;
      store.set('framePacingState', { ...prevState, displayId: nextDisplayId });
      return { success: true, status: await buildFramePacingStatus({ selectedDisplayId: nextDisplayId }) };
    } catch (err) {
      logger.error('[FramePacing] Failed to save selected display:', err?.message || err);
      return { success: false, error: 'store_failed' };
    }
  });

  const notifyGammaDisplaysChanged = () => {
    if (gammaDisplayChangeTimer) clearTimeout(gammaDisplayChangeTimer);
    gammaDisplayChangeTimer = setTimeout(() => {
      gammaDisplayChangeTimer = null;
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
        try {
          mainWindow.webContents.send('gamma:displays_changed');
        } catch {}
      }
    }, 400);
  };

  if (!gammaDisplayListenerAttached) {
    gammaDisplayListenerAttached = true;
    screen.on('display-added', notifyGammaDisplaysChanged);
    screen.on('display-removed', notifyGammaDisplaysChanged);
    screen.on('display-metrics-changed', (_event, _display, changedMetrics) => {
      if (Array.isArray(changedMetrics) && changedMetrics.length === 1 && changedMetrics[0] === 'workArea') {
        return;
      }
      notifyGammaDisplaysChanged();
    });
  }

  const isGenericDisplayName = (name) => {
    if (!name || typeof name !== 'string') return true;
    const trimmed = name.trim();
    if (!trimmed) return true;
    return /generic\s+(?:pnp|non-pnp)|универсальный|стандартный|монитор по умолчанию/i.test(trimmed);
  };

  async function getGammaDisplaysList() {
    if (process.platform !== 'win32') return [];
    let electronDisplays = [];
    try {
      electronDisplays = screen.getAllDisplays() || [];
    } catch {
      electronDisplays = [];
    }
    let primaryElectronId = null;
    try {
      primaryElectronId = screen.getPrimaryDisplay()?.id ?? null;
    } catch {}

    let gdiDisplays = [];
    const helperPath = getNativeHelperPath();
    if (helperPath && fs.existsSync(helperPath)) {
      gdiDisplays = await new Promise((resolve) => {
        child_process.execFile(
          helperPath,
          ['displays'],
          { windowsHide: true, timeout: 4000, maxBuffer: 256 * 1024, encoding: 'utf8' },
          (error, stdout) => {
            try {
              const text = String(stdout || '').trim();
              if (!text) return resolve([]);
              const parsed = JSON.parse(text);
              const rawList = Array.isArray(parsed) ? parsed : (parsed && parsed.DeviceName ? [parsed] : []);
              const seen = new Set();
              const valid = [];
              for (const item of rawList) {
                const rawName = String(item?.DeviceName || '').replaceAll('\0', '').trim();
                if (!/^\\\\\.\\DISPLAY\d+$/i.test(rawName)) continue;
                const key = rawName.toLowerCase();
                if (seen.has(key)) continue;
                seen.add(key);
                valid.push({
                  DeviceName: rawName,
                  Primary: Boolean(item?.Primary),
                  MonitorName: String(item?.MonitorName || '').replaceAll('\0', '').trim(),
                  AdapterName: String(item?.AdapterName || '').replaceAll('\0', '').trim(),
                  Width: Number.isFinite(Number(item?.Width)) ? Math.round(Number(item.Width)) : 0,
                  Height: Number.isFinite(Number(item?.Height)) ? Math.round(Number(item.Height)) : 0,
                  Left: Number.isFinite(Number(item?.Left)) ? Math.round(Number(item.Left)) : 0,
                  Top: Number.isFinite(Number(item?.Top)) ? Math.round(Number(item.Top)) : 0
                });
              }
              resolve(valid);
            } catch {
              resolve([]);
            }
          }
        );
      });
    }

    if (gdiDisplays.length === 0) {
      return electronDisplays
        .map((d, idx) => ({
          deviceName: `\\\\.\\DISPLAY${idx + 1}`,
          primary: primaryElectronId !== null ? d.id === primaryElectronId : idx === 0,
          friendlyName: typeof d.label === 'string' ? d.label.trim() : '',
          width: Math.round((d.size?.width || d.bounds?.width || 0) * (d.scaleFactor || 1)),
          height: Math.round((d.size?.height || d.bounds?.height || 0) * (d.scaleFactor || 1)),
          refreshRate: Number.isFinite(Number(d.displayFrequency)) ? Math.round(Number(d.displayFrequency)) : 0
        }))
        .sort((a, b) => a.deviceName.localeCompare(b.deviceName, undefined, { numeric: true }));
    }

    const usedElectronIds = new Set();
    const pickElectronMatch = (g, idx) => {
      // 1. Physical origin + size match (prefer dipToScreenRect for mixed-DPI multi-monitor setups)
      for (const ed of electronDisplays) {
        if (usedElectronIds.has(ed.id)) continue;
        let px, py, pw, ph;
        try {
          if (typeof screen.dipToScreenRect === 'function' && ed.bounds) {
            const phys = screen.dipToScreenRect(null, ed.bounds);
            px = Math.round(phys.x);
            py = Math.round(phys.y);
            pw = Math.round(phys.width);
            ph = Math.round(phys.height);
          } else {
            throw new Error('dipToScreenRect unavailable');
          }
        } catch {
          const sf = ed.scaleFactor || 1;
          px = Math.round((ed.bounds?.x || 0) * sf);
          py = Math.round((ed.bounds?.y || 0) * sf);
          pw = Math.round((ed.bounds?.width || 0) * sf);
          ph = Math.round((ed.bounds?.height || 0) * sf);
        }
        if (g.Width > 0 && Math.abs(px - g.Left) <= 2 && Math.abs(py - g.Top) <= 2 && Math.abs(pw - g.Width) <= 2 && Math.abs(ph - g.Height) <= 2) {
          usedElectronIds.add(ed.id);
          return ed;
        }
      }
      // 2. Logical origin match
      for (const ed of electronDisplays) {
        if (usedElectronIds.has(ed.id)) continue;
        if (g.Width > 0 && Math.abs((ed.bounds?.x || 0) - g.Left) <= 2 && Math.abs((ed.bounds?.y || 0) - g.Top) <= 2) {
          usedElectronIds.add(ed.id);
          return ed;
        }
      }
      // 3. Primary flag match
      if (g.Primary && primaryElectronId !== null) {
        const prim = electronDisplays.find((ed) => ed.id === primaryElectronId && !usedElectronIds.has(ed.id));
        if (prim) {
          usedElectronIds.add(prim.id);
          return prim;
        }
      }
      // 4. Index fallback
      const byIdx = electronDisplays[idx];
      if (byIdx && !usedElectronIds.has(byIdx.id)) {
        usedElectronIds.add(byIdx.id);
        return byIdx;
      }
      return null;
    };

    const enriched = gdiDisplays.map((g, idx) => {
      const ed = pickElectronMatch(g, idx);
      const edLabel = typeof ed?.label === 'string' ? ed.label.trim() : '';
      const gName = g.MonitorName || '';
      const friendlyName = !isGenericDisplayName(edLabel)
        ? edLabel
        : (!isGenericDisplayName(gName) ? gName : (edLabel || gName || ''));
      const width = g.Width > 0 ? g.Width : Math.round((ed?.size?.width || ed?.bounds?.width || 0) * (ed?.scaleFactor || 1));
      const height = g.Height > 0 ? g.Height : Math.round((ed?.size?.height || ed?.bounds?.height || 0) * (ed?.scaleFactor || 1));
      const refreshRate = Number.isFinite(Number(ed?.displayFrequency)) ? Math.round(Number(ed.displayFrequency)) : 0;
      return {
        deviceName: g.DeviceName,
        primary: g.Primary,
        friendlyName,
        width,
        height,
        refreshRate
      };
    });

    enriched.sort((a, b) => a.deviceName.localeCompare(b.deviceName, undefined, { numeric: true }));
    return enriched;
  }

  handleSecureIpc('gamma:getDisplays', async () => {
    return await getGammaDisplaysList();
  });

  handleSecureIpc('gamma:setDisplayGamma', (_event, brightnessLevel, deviceName) => {
    if (process.platform !== 'win32') return Promise.resolve({ ok: false, error: 'unsupported_platform' });
    const numericLevel = Number(brightnessLevel);
    if (!Number.isFinite(numericLevel) || numericLevel < 0 || numericLevel > 100) {
      logger.warn('[Security] Rejected out-of-range gamma level:', brightnessLevel);
      return Promise.resolve({ ok: false, error: 'out_of_range' });
    }
    const targetDevice = (typeof deviceName === 'string' && deviceName.trim().length > 0 && deviceName.length <= 64 && /^(\\\\\.\\DISPLAY\d+|default|all)$/i.test(deviceName.trim()))
      ? deviceName.trim()
      : 'default';

    // Serialize native gamma invocations so concurrent resets/applies never race out of order
    const run = () => new Promise((resolve) => {
      try {
        const helperPath = getNativeHelperPath();
        child_process.execFile(
          helperPath,
          ['gamma', String(numericLevel), targetDevice],
          { windowsHide: true, timeout: 4000, encoding: 'utf8' },
          (err, stdout) => {
            const output = String(stdout || '').trim();
            if (err || output !== 'OK') {
              const reason = output || err?.message || 'gamma_failed';
              logger.warn(`[Gamma] Failed to set gamma (level=${numericLevel}, device=${targetDevice}): ${reason}`);
              resolve({ ok: false, error: reason });
              return;
            }
            if (numericLevel > 0) {
              gammaResetDone = false;
            }
            resolve({ ok: true });
          }
        );
      } catch (err) {
        logger.error('[Gamma] Exception setting gamma:', err?.message || err);
        resolve({ ok: false, error: err?.message || 'gamma_exception' });
      }
    });

    const nextTask = gammaExecQueue.then(run, run);
    gammaExecQueue = nextTask.catch(() => {});
    return nextTask;
  });

  // Virtual-Key codes mapping to standard Electron accelerators for backward compatibility
  const VK_TO_ACCELERATOR = {
    27: 'Escape',
    112: 'F1', 113: 'F2', 114: 'F3', 115: 'F4',
    116: 'F5', 117: 'F6', 118: 'F7', 119: 'F8',
    120: 'F9', 121: 'F10', 122: 'F11', 123: 'F12',
    44: 'PrintScreen', 145: 'ScrollLock', 19: 'Pause',
    192: '`', 189: '-', 187: '=', 8: 'Backspace', 9: 'Tab',
    219: '[', 221: ']', 220: '\\', 20: 'Capslock',
    186: ';', 222: "'", 13: 'Return', 188: ',', 190: '.', 191: '/',
    32: 'Space', 45: 'Insert', 36: 'Home', 33: 'PageUp',
    46: 'Delete', 35: 'End', 34: 'PageDown',
    38: 'Up', 40: 'Down', 37: 'Left', 39: 'Right',
    144: 'Numlock', 111: 'numdiv', 106: 'nummult', 109: 'numsub',
    107: 'numadd', 110: 'numdec',
    96: 'num0', 97: 'num1', 98: 'num2', 99: 'num3', 100: 'num4',
    101: 'num5', 102: 'num6', 103: 'num7', 104: 'num8', 105: 'num9'
  };

  const KEY_NAME_ALIASES = {
    'ESC': 'Escape', 'ESCAPE': 'Escape',
    'PRINTSCREEN': 'PrintScreen', 'PRTSC': 'PrintScreen',
    'SCROLLLOCK': 'ScrollLock', 'SCRLK': 'ScrollLock',
    'PAUSE': 'Pause', 'BREAK': 'Pause', 'PAUSE/BREAK': 'Pause',
    'BACKQUOTE': '`', 'MINUS': '-', 'EQUALS': '=',
    'BACKSPACE': 'Backspace', 'TAB': 'Tab',
    'LEFTBRACKET': '[', 'RIGHTBRACKET': ']', 'BACKSLASH': '\\',
    'CAPSLOCK': 'Capslock', 'SEMICOLON': ';', 'QUOTE': "'",
    'RETURN': 'Return', 'ENTER': 'Return', 'SPACE': 'Space',
    'INSERT': 'Insert', 'INS': 'Insert', 'HOME': 'Home',
    'PAGEUP': 'PageUp', 'PGUP': 'PageUp', 'DELETE': 'Delete', 'DEL': 'Delete',
    'END': 'End', 'PAGEDOWN': 'PageDown', 'PGDN': 'PageDown',
    'UP': 'Up', 'UPARROW': 'Up', 'DOWN': 'Down', 'DOWNARROW': 'Down',
    'LEFT': 'Left', 'LEFTARROW': 'Left', 'RIGHT': 'Right', 'RIGHTARROW': 'Right',
    'NUMLOCK': 'Numlock',
    'COMMA': ',', 'PERIOD': '.', 'SLASH': '/', 'PLUS': 'Plus',
    'NUMPADADD': 'numadd', 'KEYPADPLUS': 'numadd',
    'NUMPADSUBTRACT': 'numsub', 'KEYPADMINUS': 'numsub',
    'NUMPADMULTIPLY': 'nummult', 'KEYPADMULTIPLY': 'nummult',
    'NUMPADDIVIDE': 'numdiv', 'KEYPADDIVIDE': 'numdiv',
    'NUMPADDECIMAL': 'numdec', 'KEYPADPERIOD': 'numdec',
    'NUMPADENTER': 'Return', 'KEYPADENTER': 'Return',
    'KEYPAD0': 'num0', 'KEYPAD1': 'num1', 'KEYPAD2': 'num2', 'KEYPAD3': 'num3', 'KEYPAD4': 'num4',
    'KEYPAD5': 'num5', 'KEYPAD6': 'num6', 'KEYPAD7': 'num7', 'KEYPAD8': 'num8', 'KEYPAD9': 'num9',
    'NUM0': 'num0', 'NUM1': 'num1', 'NUM2': 'num2', 'NUM3': 'num3', 'NUM4': 'num4',
    'NUM5': 'num5', 'NUM6': 'num6', 'NUM7': 'num7', 'NUM8': 'num8', 'NUM9': 'num9',
    'NUMDIV': 'numdiv', 'NUMMULT': 'nummult', 'NUMSUB': 'numsub', 'NUMADD': 'numadd', 'NUMDEC': 'numdec'
  };

  function normalizeToElectronAccelerator(raw) {
    if (!raw) return null;

    if (typeof raw === 'number') {
      if (VK_TO_ACCELERATOR[raw]) return VK_TO_ACCELERATOR[raw];
      if (raw >= 65 && raw <= 90) return String.fromCharCode(raw);
      if (raw >= 48 && raw <= 57) return String.fromCharCode(raw);
      return null;
    }

    if (typeof raw !== 'string') return null;
    const str = raw.trim();
    if (!str) return null;

    if (/^\d{2,3}$/.test(str)) {
      return normalizeToElectronAccelerator(parseInt(str, 10));
    }

    const normalizedPlus = str.endsWith('++') ? `${str.slice(0, -1)}Plus` : str;
    const parts = normalizedPlus.split('+').map(p => p.trim()).filter(Boolean);
    if (parts.length > 1) {
      const modifiers = [];
      let mainKey = '';

      for (const part of parts) {
        const lower = part.toLowerCase();
        if (lower === 'ctrl' || lower === 'control') {
          if (!modifiers.includes('CommandOrControl')) modifiers.push('CommandOrControl');
        } else if (lower === 'alt') {
          if (!modifiers.includes('Alt')) modifiers.push('Alt');
        } else if (lower === 'shift') {
          if (!modifiers.includes('Shift')) modifiers.push('Shift');
        } else if (lower === 'win' || lower === 'super' || lower === 'meta') {
          if (!modifiers.includes('Super')) modifiers.push('Super');
        } else {
          const upper = part.toUpperCase();
          mainKey = KEY_NAME_ALIASES[upper] || part;
          if (/^f\d{1,2}$/i.test(mainKey)) {
            mainKey = mainKey.toUpperCase();
          } else if (mainKey.length === 1) {
            mainKey = mainKey.toUpperCase();
          }
        }
      }

      if (!mainKey) return null;
      return [...modifiers, mainKey].join('+');
    }

    const upper = str.toUpperCase();
    if (KEY_NAME_ALIASES[upper]) return KEY_NAME_ALIASES[upper];
    if (/^F\d{1,2}$/i.test(str)) return str.toUpperCase();

    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  const handleRegisterShortcut = async (event, shortcutInput) => {
    if (process.platform !== 'win32') return false;

    // Unregister previously active shortcut to prevent overlaps
    if (currentRegisteredAccelerator) {
      try {
        globalShortcut.unregister(currentRegisteredAccelerator);
      } catch (err) {
        console.error('[Gamma Shortcut] Unregister error:', err);
      }
      currentRegisteredAccelerator = null;
    }

    if (!shortcutInput) return false;

    const accelerator = normalizeToElectronAccelerator(shortcutInput);
    if (!accelerator) {
      console.warn('[Gamma Shortcut] Invalid shortcut representation:', shortcutInput);
      return false;
    }

    try {
      // Register global shortcut via Windows RegisterHotKey API (safe, certified, no keylogger hooks)
      let lastHotkeySent = 0;
      const success = globalShortcut.register(accelerator, () => {
        const now = Date.now();
        if (now - lastHotkeySent < 250) return;
        lastHotkeySent = now;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('gamma:hotkey_pressed');
        }
      });

      if (success) {
        currentRegisteredAccelerator = accelerator;
        if (logger && logger.info) {
          logger.info(`[Gamma Shortcut] Registered safe OS hotkey via RegisterHotKey: ${accelerator}`);
        }
        return true;
      } else {
        const msg = `[Gamma Shortcut] Windows failed to register '${accelerator}'. Key may be reserved by system or requires a modifier.`;
        console.warn(msg);
        if (logger && logger.warn) logger.warn(msg);
        return false;
      }
    } catch (e) {
      console.error('[Gamma Shortcut] Registration error:', e);
      return false;
    }
  };

  const handleUnregisterShortcut = () => {
    if (currentRegisteredAccelerator) {
      try {
        globalShortcut.unregister(currentRegisteredAccelerator);
      } catch (err) {
        console.error('[Gamma Shortcut] Unregister error:', err);
      }
      currentRegisteredAccelerator = null;
    }
    return true;
  };

  handleSecureIpc('gamma:registerShortcut', handleRegisterShortcut);

  handleSecureIpc('gamma:unregisterShortcut', handleUnregisterShortcut);

  // NETWORK HANDLERS
  handleSecureIpc('network:get-device-id', () => {
    return getInstallationId();
  });

  handleSecureIpc('network:get-hwid', () => {
    return getInstallationId();
  });

  handleSecureIpc('network:get-device-token', () => {
    return getDecryptedDeviceToken();
  });

  handleSecureIpc('network:save-device-token', (_event, rawToken) => {
    try {
      if (!rawToken || typeof rawToken !== 'string') {
        return { success: false, error: 'Invalid deviceToken' };
      }
      const trimmed = rawToken.trim();
      if (!trimmed || trimmed.length > 2048) {
        return { success: false, error: 'Invalid deviceToken length' };
      }
      if (safeStorage && safeStorage.isEncryptionAvailable()) {
        const encrypted = safeStorage.encryptString(trimmed).toString('base64');
        store.set('device_token_encrypted', { v: 1, enc: 'dpapi', data: encrypted });
        inMemoryDeviceToken = null;
        return { success: true, method: 'dpapi' };
      }
      // Never fall back to Base64 on disk; keep in process memory only
      inMemoryDeviceToken = trimmed;
      store.delete('device_token_encrypted');
      logger.warn('[Security] safeStorage unavailable; keeping WS deviceToken in memory only');
      return { success: true, method: 'memory' };
    } catch (e) {
      logger.error('Failed to save deviceToken:', e?.message || e);
      return { success: false, error: e?.message || 'Failed to save deviceToken' };
    }
  });

  handleSecureIpc('network:get-clan-secret', () => {
    return getDecryptedClanSecret() || '';
  });

  handleSecureIpc('network:save-clan-secret', (_event, rawSecret) => {
    try {
      if (!rawSecret || typeof rawSecret !== 'string') {
        return { success: false, error: 'Invalid clanSecret' };
      }
      const trimmed = rawSecret.trim();
      if (!trimmed || trimmed.length > 256) {
        return { success: false, error: 'Invalid clanSecret length' };
      }
      if (safeStorage && safeStorage.isEncryptionAvailable()) {
        const encrypted = safeStorage.encryptString(trimmed).toString('base64');
        store.set('clan_secret_encrypted', { v: 1, enc: 'dpapi', data: encrypted });
        inMemoryClanSecret = null;
        return { success: true, method: 'dpapi' };
      }
      inMemoryClanSecret = trimmed;
      store.delete('clan_secret_encrypted');
      logger.warn('[Security] safeStorage unavailable; keeping clan_secret in memory only');
      return { success: true, method: 'memory' };
    } catch (e) {
      logger.error('Failed to save clan_secret:', e?.message || e);
      return { success: false, error: e?.message || 'Failed to save clan_secret' };
    }
  });

  handleSecureIpc('network:clear-clan-secret', () => {
    inMemoryClanSecret = null;
    store.delete('clan_secret_encrypted');
    return { success: true };
  });

  handleSecureIpc('app:relaunch', () => {
    isQuitting = true;
    const options = {};
    if (process.env.PORTABLE_EXECUTABLE_FILE) {
      options.execPath = process.env.PORTABLE_EXECUTABLE_FILE;
    }
    app.relaunch(options);
    app.quit();
  });

  handleSecureIpc('shell:beep', () => {
    shell.beep();
    return true;
  });

  handleSecureIpc('shell:openExternal', async (_event, url) => {
    const safeUrl = isSafeHttpUrl(url);
    if (!safeUrl) {
      logger.warn('[Security] Blocked shell:openExternal for invalid/disallowed URL:', url);
      return false;
    }
    try {
      await shell.openExternal(safeUrl);
      return true;
    } catch (err) {
      console.error('shell:openExternal error:', err);
      return false;
    }
  });

  handleSecureIpc('shell:openSanitizedTranscript', async (_event, rawHtml, rawTitle) => {
    if (!rawHtml || typeof rawHtml !== 'string') return false;
    try {
      const safeTitle = String(rawTitle || 'Discord Ticket Transcript').replace(/[\r\n<>]/g, ' ').trim().slice(0, 120) || 'Discord Ticket Transcript';
      // Defense-in-depth: strip any script/iframe/object/embed tags and inline event handlers even if renderer already sanitized
      const cleanedHtml = rawHtml
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<(?:iframe|object|embed|applet|base|meta\s+http-equiv\s*=\s*["']?refresh)\b[^>]*>[\s\S]*?(?:<\/(?:iframe|object|embed|applet)>)?/gi, '')
        .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

      const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'none'; font-src https: data:; frame-src 'none'; object-src 'none'; base-uri 'none';">`;
      let finalHtml = cleanedHtml;
      if (/<head\b[^>]*>/i.test(finalHtml)) {
        finalHtml = finalHtml.replace(/<head\b[^>]*>/i, (m) => `${m}\n${cspMeta}`);
      } else {
        finalHtml = `<!DOCTYPE html><html><head><meta charset="utf-8">${cspMeta}</head><body>${finalHtml}</body></html>`;
      }

      const tempDir = path.join(app.getPath('userData'), 'temp');
      fs.mkdirSync(tempDir, { recursive: true });
      const fileName = `transcript_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.html`;
      const tempFile = path.join(tempDir, fileName);
      fs.writeFileSync(tempFile, finalHtml, { encoding: 'utf8', mode: 0o600 });

      const viewerWin = new BrowserWindow({
        width: 1120,
        height: 820,
        title: safeTitle,
        backgroundColor: '#313338',
        autoHideMenuBar: true,
        webPreferences: {
          preload: undefined,
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          javascript: false,
          webviewTag: false,
          partition: 'transcript-sandbox'
        }
      });
      viewerWin.setMenu(null);

      if (!transcriptSessionConfigured) {
        transcriptSessionConfigured = true;
        const transcriptSession = viewerWin.webContents.session;
        transcriptSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
        transcriptSession.setPermissionCheckHandler(() => false);
        if (typeof transcriptSession.setDevicePermissionHandler === 'function') {
          transcriptSession.setDevicePermissionHandler(() => false);
        }
        transcriptSession.webRequest.onHeadersReceived((details, callback) => {
          callback({
            responseHeaders: {
              ...details.responseHeaders,
              'Content-Security-Policy': [
                "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'none'; font-src https: data:; frame-src 'none'; object-src 'none'; base-uri 'none';"
              ]
            }
          });
        });
      }

      const resolvedTemp = safeRealpath(tempFile) || path.resolve(tempFile);
      viewerWin.webContents.setWindowOpenHandler(({ url }) => {
        const safeUrl = isSafeHttpUrl(url);
        if (safeUrl) shell.openExternal(safeUrl).catch(() => {});
        return { action: 'deny' };
      });
      viewerWin.webContents.on('will-navigate', (navEvent, navigationUrl) => {
        try {
          const parsed = new URL(navigationUrl);
          if (parsed.protocol === 'file:') {
            const navFile = safeRealpath(fileURLToPath(parsed)) || path.resolve(fileURLToPath(parsed));
            if (navFile.toLowerCase() === resolvedTemp.toLowerCase()) {
              return;
            }
          } else {
            const safeUrl = isSafeHttpUrl(navigationUrl);
            if (safeUrl) shell.openExternal(safeUrl).catch(() => {});
          }
        } catch {}
        navEvent.preventDefault();
      });
      viewerWin.webContents.on('will-attach-webview', (attachEvent) => {
        attachEvent.preventDefault();
      });
      viewerWin.on('closed', () => {
        try { if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile); } catch {}
      });

      await viewerWin.loadFile(tempFile);
      return true;
    } catch (err) {
      logger.error('[Transcript] Failed to open isolated transcript viewer:', err?.message || err);
      return false;
    }
  });

  handleSecureIpc('shell:openPath', async (_event, filePath) => {
    if (!filePath || typeof filePath !== 'string' || filePath.includes('\0') || isUncPath(filePath)) {
      logger.warn('[Security] Blocked shell:openPath for invalid/UNC path:', filePath);
      return false;
    }
    try {
      const rustP = resolveTrustedRustDir();
      const rawRoots = [
        app.getPath('userData'),
        app.getPath('logs'),
        app.getAppPath(),
        path.dirname(process.execPath),
        rustP
      ].filter(Boolean);

      const resolvedTarget = path.resolve(filePath);
      if (isUncPath(resolvedTarget) || !fs.existsSync(resolvedTarget)) {
        logger.warn('[Security] Blocked shell:openPath for missing/UNC target:', filePath);
        return false;
      }

      const targetLstat = fs.lstatSync(resolvedTarget);
      if (targetLstat.isSymbolicLink()) {
        logger.warn('[Security] Blocked shell:openPath for symlink target:', filePath);
        return false;
      }

      const realTarget = safeRealpath(resolvedTarget);
      if (!realTarget || isUncPath(realTarget)) {
        return false;
      }

      const isAllowed = rawRoots.some((root) => {
        const realRoot = safeRealpath(root);
        if (!realRoot) return false;
        return isPathInsideDir(realTarget, realRoot);
      });

      if (!isAllowed) {
        logger.warn('[Security] Blocked shell:openPath to unauthorized path:', filePath);
        return false;
      }

      if (targetLstat.isFile()) {
        shell.showItemInFolder(realTarget);
        return true;
      }
      if (targetLstat.isDirectory()) {
        const errMsg = await shell.openPath(realTarget);
        return !errMsg;
      }
      return false;
    } catch (err) {
      console.error('shell:openPath error:', err);
      return false;
    }
  });

  const TRUSTED_RELEASE_URL_PREFIXES = [
    'https://github.com/kozhaki-vik/industrial-hub/releases/',
    'https://github.com/kozhaki-vik/industrial-hub-releases/releases/'
  ];
  const TRUSTED_REDIRECT_HOSTS = new Set([
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'github-releases.githubusercontent.com'
  ]);

  function isAllowedInitialUpdateUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return false;
      if (TRUSTED_RELEASE_URL_PREFIXES.some((prefix) => parsed.href.startsWith(prefix))) {
        return true;
      }
      if (
        parsed.hostname === 'api.github.com' &&
        (parsed.pathname.startsWith('/repos/kozhaki-vik/industrial-hub/releases/') ||
          parsed.pathname.startsWith('/repos/kozhaki-vik/industrial-hub-releases/releases/'))
      ) {
        return true;
      }
    } catch {}
    return false;
  }

  function isAllowedRedirectUpdateUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      if (host === 'github.com') {
        return TRUSTED_RELEASE_URL_PREFIXES.some((prefix) => parsed.href.startsWith(prefix));
      }
      return TRUSTED_REDIRECT_HOSTS.has(host);
    } catch {}
    return false;
  }

  function getVerifiedPendingDeferredInfo() {
    if (!pendingRestartPayload) return null;
    if (
      pendingRestartPayload.version &&
      pendingRestartPayload.targetExePath &&
      fs.existsSync(pendingRestartPayload.targetExePath)
    ) {
      return { version: pendingRestartPayload.version, ready: true };
    }
    pendingRestartPayload = null;
    return null;
  }

  handleSecureIpc('network:get-deferred-update', () => {
    return getVerifiedPendingDeferredInfo();
  });

  handleSecureIpc('network:apply-exe-update', async (event, exeUrl, newVersion, applyImmediately = true, force = false) => {
    if (!app.isPackaged) {
      logger.info('[Updater] Skipping in-place EXE auto-update in development mode (!app.isPackaged).');
      return { success: false, skipped: true, error: 'Автообновление отключено в режиме разработки.' };
    }

    if (!newVersion || !/^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/.test(newVersion)) {
      throw new Error('Некорректный формат версии');
    }

    if (!isAllowedInitialUpdateUrl(exeUrl)) {
      logger.warn('[Updater] Blocked untrusted update source URL:', exeUrl);
      throw new Error('Недоверенный источник обновления');
    }

    if (isApplyingExeUpdate) {
      logger.info('[Updater] Update download already in progress; skipping duplicate request.');
      return { success: false, inProgress: true, error: 'Обновление уже загружается' };
    }

    if (
      !force &&
      !applyImmediately &&
      pendingRestartPayload &&
      pendingRestartPayload.version === newVersion &&
      pendingRestartPayload.targetExePath &&
      fs.existsSync(pendingRestartPayload.targetExePath)
    ) {
      logger.info(`[Updater] Deferred update v${newVersion} is already staged; skipping duplicate download.`);
      return {
        success: true,
        updated: 0,
        total: 1,
        alreadyDeferred: true,
        requiresRestart: true,
        deferredRestart: true,
        restartPayload: { version: newVersion, ready: true }
      };
    }

    isApplyingExeUpdate = true;
    const appPath = getRealAppPath();
    const appRootDir = getAppRootDir();
    const stagingDir = path.join(appRootDir, '.staging');
    let stagingExePath = null;
    try {
      fs.mkdirSync(stagingDir, { recursive: true });
      const stagingReal = safeRealpath(stagingDir);
      const rootReal = safeRealpath(appRootDir);
      if (!stagingReal || !rootReal || !isPathInsideDir(stagingReal, rootReal)) {
        throw new Error('Некорректный каталог загрузки обновлений');
      }
      stagingExePath = path.join(stagingReal, `ih_update_${newVersion}_${crypto.randomBytes(8).toString('hex')}.exe`);

      const downloadWithRedirects = (targetUrl, destPath, onProgress, maxRedirects = 5, isInitial = true) => {
        return new Promise((resolve, reject) => {
          if (maxRedirects <= 0) return reject(new Error('Too many HTTP redirects'));

          const urlOk = isInitial ? isAllowedInitialUpdateUrl(targetUrl) : isAllowedRedirectUpdateUrl(targetUrl);
          if (!urlOk) {
            return reject(new Error('Недоверенный URL редиректа обновления'));
          }

          const parsed = new URL(targetUrl);
          if (parsed.protocol !== 'https:') {
            return reject(new Error('Разрешены только HTTPS-источники обновлений'));
          }

          const options = {
            rejectUnauthorized: true,
            headers: {
              'User-Agent': 'Industrial-Hub-Updater/1.0'
            }
          };

          const req = https.get(parsed.href, options, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
              res.resume();
              let redirectUrl;
              try {
                redirectUrl = new URL(res.headers.location, parsed.href).href;
              } catch {
                return reject(new Error('Некорректный URL редиректа'));
              }
              return downloadWithRedirects(redirectUrl, destPath, onProgress, maxRedirects - 1, false).then(resolve).catch(reject);
            }

            if (res.statusCode !== 200) {
              res.resume();
              return reject(new Error(`HTTP Error: ${res.statusCode}`));
            }

            const totalBytes = parseInt(res.headers['content-length'] || '0', 10);
            let downloadedBytes = 0;
            let settled = false;
            const fileStream = fs.createWriteStream(destPath, { flags: 'wx', mode: 0o600 });

            const failDownload = (err) => {
              if (settled) return;
              settled = true;
              try { fileStream.destroy(); } catch {}
              try { res.destroy(); } catch {}
              reject(err);
            };

            res.on('data', (chunk) => {
              downloadedBytes += chunk.length;
              if (onProgress) onProgress(downloadedBytes, totalBytes);
            });
            res.on('error', failDownload);
            res.on('aborted', () => failDownload(new Error('Соединение прервано во время загрузки обновления')));

            res.pipe(fileStream);
            fileStream.on('finish', () => {
              fileStream.close(() => {
                if (settled) return;
                if (totalBytes > 0 && downloadedBytes < totalBytes) {
                  settled = true;
                  return reject(new Error(`Неполная загрузка обновления (${downloadedBytes}/${totalBytes} байт)`));
                }
                settled = true;
                resolve();
              });
            });
            fileStream.on('error', failDownload);
          });

          req.setTimeout(60000, () => {
            req.destroy(new Error('Download timeout'));
          });

          req.on('error', reject);
        });
      };

      event.sender.send('update-progress', {
        status: 'downloading',
        downloadedBytes: 0,
        totalBytes: 1,
        currentFile: 'app.exe'
      });

      let lastProgressEmitAt = 0;
      await downloadWithRedirects(exeUrl, stagingExePath, (downloadedBytes, totalBytes) => {
        const nowTs = Date.now();
        const isDone = totalBytes > 0 && downloadedBytes >= totalBytes;
        if (!isDone && (nowTs - lastProgressEmitAt) < 100) return;
        lastProgressEmitAt = nowTs;
        if (!event.sender.isDestroyed()) {
          event.sender.send('update-progress', {
            status: 'downloading',
            downloadedBytes,
            totalBytes,
            currentFile: 'app.exe'
          });
        }
      });

      event.sender.send('update-progress', {
        status: 'extracting',
        downloadedBytes: 100,
        totalBytes: 100,
        currentFile: 'Проверка подписи и применение обновления...'
      });

      if (!force && newVersion === app.getVersion()) {
        try { if (fs.existsSync(stagingExePath)) fs.unlinkSync(stagingExePath); } catch {}
        throw new Error(`Скачанный файл имеет ту же версию (${newVersion}), что и запущена.`);
      }

      const sameDir = path.resolve(rootReal, `app-${newVersion}`) === path.resolve(appPath);
      const baseAppDirName = sameDir
        ? `app-${newVersion}-reinstall-${Date.now()}`
        : `app-${newVersion}`;
      let newAppDirName = baseAppDirName;
      let newAppDir = path.join(rootReal, newAppDirName);

      if (fs.existsSync(newAppDir) && !sameDir) {
        const existingStat = fs.lstatSync(newAppDir);
        if (!existingStat.isSymbolicLink() && isPathInsideDir(newAppDir, rootReal)) {
          try {
            fs.rmSync(newAppDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
          } catch (rmErr) {
            logger.warn(`[Updater] Could not remove existing ${newAppDirName} (${rmErr.code || rmErr.message}); will use unique fallback folder.`);
          }
        }
      }

      try {
        fs.mkdirSync(newAppDir, { recursive: true });
      } catch (mkdirErr) {
        if (mkdirErr && (mkdirErr.code === 'EPERM' || mkdirErr.code === 'EBUSY' || mkdirErr.code === 'EEXIST')) {
          newAppDirName = `app-${newVersion}-${Date.now()}`;
          newAppDir = path.join(rootReal, newAppDirName);
          logger.warn(`[Updater] Fallback directory due to ${mkdirErr.code}: ${newAppDirName}`);
          fs.mkdirSync(newAppDir, { recursive: true });
        } else {
          throw mkdirErr;
        }
      }
      const exeName = 'Industrial Hub.exe';
      const targetExePath = path.join(newAppDir, exeName);

      try {
        fs.renameSync(stagingExePath, targetExePath);
      } catch {
        fs.copyFileSync(stagingExePath, targetExePath);
        try { fs.unlinkSync(stagingExePath); } catch {}
      }

      // Verify Authenticode signature directly on the final targetExePath immediately before execution / deferral
      const isValidSignature = await verifyFileSignature(targetExePath);
      if (!isValidSignature) {
        try { if (fs.existsSync(targetExePath)) fs.unlinkSync(targetExePath); } catch {}
        try { if (fs.existsSync(newAppDir)) fs.rmSync(newAppDir, { recursive: true, force: true }); } catch {}
        throw new Error('Невалидная подпись исполняемого файла');
      }

      try {
        const lastUpdateFile = path.join(app.getPath('userData'), 'last_update.json');
        fs.writeFileSync(lastUpdateFile, JSON.stringify({ lastUpdated: new Date().toISOString(), version: newVersion }), 'utf8');
      } catch (e) {
        console.error('Failed to save last_update.json:', e);
      }

      // Robustly update desktop and Start Menu shortcuts to point to new version
      updateApplicationShortcuts(targetExePath, newAppDir);

      // If auto-start was enabled, maintain autostart pointing to stable launcher
      try {
        const isAutoStartEnabled = store.get('autoStart');
        if (isAutoStartEnabled) {
          syncAutoStart(true);
        }
      } catch (e) {
        console.error('Failed to update login item settings on update:', e);
      }

      if (!applyImmediately) {
        // Store pending restart payload strictly inside main-process memory (never trust renderer paths)
        pendingRestartPayload = {
          targetExePath,
          newAppDir,
          appPath,
          version: newVersion
        };
        if (event?.sender && !event.sender.isDestroyed()) {
          event.sender.send('update-progress', {
            status: 'deferred',
            version: newVersion,
            ready: true
          });
        }
        return { success: true, updated: 1, total: 1, requiresRestart: true, deferredRestart: true, restartPayload: { version: newVersion, ready: true } };
      }

      try { accountManager?.destroy(); } catch {}
      try { batteryManager?.destroy(); } catch {}
      try { seasonalOverlayManager?.destroy(); } catch {}
      try { powerOutageMonitor?.destroy(); } catch {}
      try { overlayManager?.destroy(); } catch {}
      try { if (tray && !tray.isDestroyed()) tray.destroy(); } catch {}
      resetDisplayGamma();

      const child = child_process.spawn(targetExePath, [
        `--cleanup-pid=${process.pid}`,
        `--cleanup-dir=${appPath}`
      ], {
        detached: true,
        stdio: 'ignore',
        cwd: newAppDir
      });
      child.unref();

      app.exit(0);

      return { success: true, updated: 1, total: 1, requiresRestart: true };
    } catch (err) {
      console.error('Failed to apply EXE update in main:', err);
      if (!event.sender.isDestroyed()) {
        event.sender.send('update-progress', { status: 'error', error: err.message });
      }
      return { success: false, error: err.message };
    } finally {
      isApplyingExeUpdate = false;
      try {
        if (stagingExePath && fs.existsSync(stagingExePath)) {
          fs.unlinkSync(stagingExePath);
        }
      } catch {}
    }
  });

  handleSecureIpc('network:apply-deferred-update', async () => {
    if (isApplyingDeferredUpdate) {
      logger.info('[Updater] Deferred update apply already in progress; skipping duplicate request.');
      return false;
    }

    // Strictly use main-process in-memory pendingRestartPayload; ignore any paths supplied by renderer
    const payload = pendingRestartPayload;
    if (!payload || !payload.targetExePath || !payload.newAppDir) {
      logger.warn('[Updater] apply-deferred-update called with no trusted pending update in memory');
      return false;
    }

    const rootReal = safeRealpath(getAppRootDir());
    const targetReal = safeRealpath(payload.targetExePath);
    const dirReal = safeRealpath(payload.newAppDir);

    if (
      !rootReal ||
      !targetReal ||
      !dirReal ||
      !targetReal.toLowerCase().endsWith('.exe') ||
      !isPathInsideDir(dirReal, rootReal) ||
      !isPathInsideDir(targetReal, dirReal) ||
      !APP_VERSION_DIR_RE.test(path.basename(dirReal))
    ) {
      logger.error('[Updater] Blocked invalid deferred update paths outside app root');
      pendingRestartPayload = null;
      return false;
    }

    isApplyingDeferredUpdate = true;
    try {
      const isSigValid = await verifyFileSignature(targetReal);
      if (!isSigValid) {
        logger.error('Blocked deferred execution of unverified update binary:', targetReal);
        pendingRestartPayload = null;
        return false;
      }

      pendingRestartPayload = null;
      updateApplicationShortcuts(targetReal, dirReal);
      try { accountManager?.destroy(); } catch {}
      try { batteryManager?.destroy(); } catch {}
      try { seasonalOverlayManager?.destroy(); } catch {}
      try { powerOutageMonitor?.destroy(); } catch {}
      try { overlayManager?.destroy(); } catch {}
      try { if (tray && !tray.isDestroyed()) tray.destroy(); } catch {}
      resetDisplayGamma();

      const child = child_process.spawn(targetReal, [
        `--cleanup-pid=${process.pid}`,
        `--cleanup-dir=${payload.appPath}`
      ], {
        detached: true,
        stdio: 'ignore',
        cwd: dirReal
      });
      child.unref();

      app.exit(0);
      return true;
    } catch (err) {
      console.error('Failed to apply deferred update:', err);
      return false;
    } finally {
      isApplyingDeferredUpdate = false;
    }
  });

  handleSecureIpc('app:reportError', (_event, errorDetails) => {
    logger.error('Reported from renderer:', errorDetails);
    sendCrashReport(errorDetails);
  });

  handleSecureIpc('app:getAutoStart', () => {
    try {
      const stableExe = getStableLauncherExePath();
      const settings = app.getLoginItemSettings({ path: stableExe, args: ['--autostart'] });
      const stored = store.get('autoStart');
      if (typeof stored === 'boolean') {
        return stored;
      }
      return settings.openAtLogin ?? true;
    } catch (e) {
      console.error('Failed to get auto-start setting:', e);
      return true;
    }
  });

  handleSecureIpc('app:setAutoStart', (_event, enabled) => {
    try {
      const stableExe = getStableLauncherExePath();
      if (!stableExe || stableExe.toLowerCase().includes('\\temp\\') || stableExe.toLowerCase().includes('/temp/')) {
        throw new Error('Недопустимый путь к исполняемому файлу (Temp)');
      }
      const success = syncAutoStart(!!enabled);
      return { success, enabled: !!enabled };
    } catch (e) {
      console.error('Failed to set auto-start setting:', e);
      return { success: false, error: e.message };
    }
  });

  handleSecureIpc('app:getStartMinimizedToTray', () => store.get('startMinimizedToTray', true));
  handleSecureIpc('app:setStartMinimizedToTray', (_e, val) => {
    store.set('startMinimizedToTray', !!val);
    return true;
  });

  handleSecureIpc('logs:openFolder', async () => {
    try {
      const { logDir } = logger.getLogPaths();
      if (fs.existsSync(logDir)) {
        await shell.openPath(logDir);
        return true;
      }
    } catch (e) {
      logger.error('Failed to open log folder:', e.message);
    }
    return false;
  });

  handleSecureIpc('logs:getRecent', () => {
    return logger.getRecentLogs(150);
  });

  // --- Overlay Notification Manager ---
  overlayManager = new OverlayNotificationManager({
    store,
    logger,
    iconPath: path.join(__dirname, 'icon.png')
  });

  handleSecureIpc('overlay:showNotification', async (_event, payload) => {
    try {
      if (!overlayManager) {
        return { success: false, error: 'Overlay manager is not initialized' };
      }
      return overlayManager.show(payload);
    } catch (err) {
      logger.error('[Overlay] showNotification error:', err?.message || err);
      return { success: false, error: err?.message || 'Overlay error' };
    }
  });

  handleSecureIpc('overlay:test', async (_event, options) => {
    try {
      if (!overlayManager) {
        return { success: false, error: 'Overlay manager is not initialized' };
      }
      return overlayManager.test(options || {});
    } catch (err) {
      logger.error('[Overlay] test error:', err?.message || err);
      return { success: false, error: err?.message || 'Overlay test error' };
    }
  });

  // --- Background Power Outages Monitor (runs even when minimized to tray) ---
  powerOutageMonitor = new PowerOutageMonitor({
    store,
    overlayManager,
    logger,
    getMainWindow: () => mainWindow
  });
  powerOutageMonitor.start();

  handleSecureIpc('powerOutages:getConfig', () => {
    return powerOutageMonitor ? powerOutageMonitor.getConfig() : null;
  });

  handleSecureIpc('powerOutages:updateConfig', (_event, patch) => {
    try {
      if (!powerOutageMonitor) {
        return { success: false, error: 'PowerOutageMonitor is not initialized' };
      }
      const config = powerOutageMonitor.updateConfig(patch || {});
      return { success: true, config };
    } catch (err) {
      logger.error('[PowerOutages] updateConfig error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to update power outages config' };
    }
  });

  handleSecureIpc('powerOutages:getStatus', () => {
    return powerOutageMonitor ? powerOutageMonitor.getStatus() : { running: false };
  });

  handleSecureIpc('powerOutages:checkNow', async () => {
    if (!powerOutageMonitor) {
      return { success: false, error: 'PowerOutageMonitor is not initialized' };
    }
    return await powerOutageMonitor.pollNow({ force: true });
  });

  handleSecureIpc('powerOutages:testOverlay', () => {
    try {
      if (!powerOutageMonitor) {
        return { success: false, error: 'PowerOutageMonitor is not initialized' };
      }
      return powerOutageMonitor.testOverlay();
    } catch (err) {
      logger.error('[PowerOutages] testOverlay error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to test overlay' };
    }
  });

  // --- Wireless Device Battery Monitor & Per-Device Tray Icons ---
  batteryManager = new BatteryManager({
    store,
    logger,
    overlayManager,
    getMainWindow: () => mainWindow,
    getHelperPath: getBatteryHelperPath,
    getRustPath: resolveEffectiveRustPath,
    openBatteryTab: (deviceId) => {
      restoreAndShowMainWindow();
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
        mainWindow.webContents.send('battery:openTab', { deviceId: deviceId || null });
      }
    }
  });
  batteryManager.start();

  handleSecureIpc('battery:getDevices', () => {
    return batteryManager
      ? batteryManager.getDevices()
      : { devices: [], lastUpdatedAt: null, isScanning: false, lastError: null };
  });

  handleSecureIpc('battery:refresh', async () => {
    if (!batteryManager) {
      return { devices: [], lastUpdatedAt: null, isScanning: false, lastError: 'BatteryManager is not initialized' };
    }
    return await batteryManager.refresh();
  });

  handleSecureIpc('battery:getSettings', () => {
    return batteryManager ? batteryManager.getSettings() : null;
  });

  handleSecureIpc('battery:updateSettings', (_event, patch) => {
    try {
      if (!batteryManager) {
        return { success: false, error: 'BatteryManager is not initialized' };
      }
      const settings = batteryManager.updateSettings(patch || {});
      return { success: true, settings };
    } catch (err) {
      logger.error('[Battery] updateSettings error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to update battery settings' };
    }
  });

  handleSecureIpc('battery:testOverlay', (_event, options) => {
    try {
      if (!batteryManager) {
        return { success: false, error: 'BatteryManager is not initialized' };
      }
      return batteryManager.testOverlay(options || {});
    } catch (err) {
      logger.error('[Battery] testOverlay error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to show test battery overlay' };
    }
  });

  handleSecureIpc('battery:getDiagnostics', async () => {
    try {
      if (!batteryManager) {
        return { success: false, error: 'BatteryManager is not initialized' };
      }
      return await batteryManager.getDiagnostics();
    } catch (err) {
      logger.error('[Battery] getDiagnostics error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to collect battery diagnostics' };
    }
  });

  // --- Seasonal Effects Overlay Manager (Snow, Autumn Leaves, New Year Fireworks) ---
  seasonalOverlayManager = new SeasonalOverlayManager({
    store,
    logger,
    getNativeHelperPath,
    checkGameRunning: () => isAnySteamGameRunning(store.get('rustPath') || null),
    getMainWindow: () => mainWindow
  });
  // Deferred until after mainWindow finishes loading to prevent startup GPU contention

  handleSecureIpc('seasonal:getSettings', () => {
    return seasonalOverlayManager ? seasonalOverlayManager.getSettings() : null;
  });

  handleSecureIpc('seasonal:updateSettings', (_event, patch) => {
    try {
      if (!seasonalOverlayManager) {
        return { success: false, error: 'SeasonalOverlayManager is not initialized' };
      }
      const settings = seasonalOverlayManager.updateSettings(patch || {});
      return { success: true, settings, status: seasonalOverlayManager.getStatus() };
    } catch (err) {
      logger.error('[Seasonal] updateSettings error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to update seasonal settings' };
    }
  });

  handleSecureIpc('seasonal:getStatus', () => {
    return seasonalOverlayManager ? seasonalOverlayManager.getStatus() : null;
  });

  handleSecureIpc('seasonal:clearSnowdrifts', () => {
    return seasonalOverlayManager
      ? seasonalOverlayManager.clearSnowdrifts()
      : { success: false, error: 'SeasonalOverlayManager is not initialized' };
  });

  handleSecureIpc('seasonal:testFireworks', async () => {
    try {
      if (!seasonalOverlayManager) {
        return { success: false, error: 'SeasonalOverlayManager is not initialized' };
      }
      return await seasonalOverlayManager.testFireworks();
    } catch (err) {
      logger.error('[Seasonal] testFireworks error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to start fireworks test' };
    }
  });

  handleSecureIpc('seasonal:stopFireworks', () => {
    return seasonalOverlayManager
      ? seasonalOverlayManager.stopFireworks()
      : { success: false, error: 'SeasonalOverlayManager is not initialized' };
  });

  handleSecureIpc('seasonal:startPreview', async (_event, effect) => {
    try {
      if (!seasonalOverlayManager) {
        return { success: false, error: 'SeasonalOverlayManager is not initialized' };
      }
      return await seasonalOverlayManager.startPreview(effect);
    } catch (err) {
      logger.error('[Seasonal] startPreview error:', err?.message || err);
      return { success: false, error: err?.message || 'Failed to start seasonal preview' };
    }
  });

  handleSecureIpc('seasonal:stopPreview', () => {
    return seasonalOverlayManager
      ? seasonalOverlayManager.stopPreview()
      : { success: false, error: 'SeasonalOverlayManager is not initialized' };
  });

  // --- Optional Website Account & Cloud Sync ---
  accountManager = new AccountManager({
    app,
    safeStorage,
    shell,
    logger,
    getMainWindow: () => mainWindow,
    restoreAndShowMainWindow
  });

  handleSecureIpc('account:getSession', async () => {
    return accountManager ? await accountManager.getSession() : { success: true, authenticated: false, user: null };
  });

  handleSecureIpc('account:getProviders', async () => {
    return accountManager ? await accountManager.getProviders() : { success: false, providers: { local: true, google: { enabled: false }, discord: { enabled: false } } };
  });

  handleSecureIpc('account:login', async (_event, payload) => {
    return accountManager ? await accountManager.login(payload || {}) : { success: false, error: 'AccountManager not initialized' };
  });

  handleSecureIpc('account:register', async (_event, payload) => {
    return accountManager ? await accountManager.register(payload || {}) : { success: false, error: 'AccountManager not initialized' };
  });

  handleSecureIpc('account:startOAuth', async (_event, provider) => {
    return accountManager ? await accountManager.startOAuth(provider) : { success: false, error: 'AccountManager not initialized' };
  });

  handleSecureIpc('account:cancelOAuth', () => {
    return accountManager ? accountManager.cancelOAuth() : { success: true };
  });

  handleSecureIpc('account:logout', async () => {
    return accountManager ? await accountManager.logout() : { success: true };
  });

  handleSecureIpc('account:getCloudConveyors', async () => {
    return accountManager ? await accountManager.getCloudConveyors() : { success: false, error: 'AccountManager not initialized' };
  });

  handleSecureIpc('account:saveCloudConveyors', async (_event, payload) => {
    return accountManager ? await accountManager.saveCloudConveyors(payload || {}) : { success: false, error: 'AccountManager not initialized' };
  });

  handleSecureIpc('account:openWebCabinet', async () => {
    return accountManager ? await accountManager.openWebCabinet() : { success: false, error: 'AccountManager not initialized' };
  });

  // Ephemeral Steam QR / OAuth login window for per-guild Rust stats providers (Rustoria / Rusticated)
  let activeRustStatsAuthWin = null;
  let activeRustStatsAuthCleanup = null;

  handleSecureIpc('rustStats:cancelAuth', async () => {
    try {
      if (typeof activeRustStatsAuthCleanup === 'function') {
        await activeRustStatsAuthCleanup({ success: false, cancelled: true });
      }
    } catch {}
    return { success: true };
  });

  handleSecureIpc('rustStats:authLogin', async (_event, rawProvider, rawOptions = {}) => {
    const provider = String(rawProvider || '').trim().toLowerCase();
    if (provider !== 'rustoria' && provider !== 'rusticated') {
      return { success: false, error: 'Неподдерживаемый провайдер авторизации.' };
    }

    const guildId = String(rawOptions?.guildId || '').trim();
    if (!/^\d{16,22}$/.test(guildId)) {
      return { success: false, error: 'Не выбран Discord-сервер для сохранения сессии.' };
    }
    const useDevKey = rawOptions?.useDevKey === true;
    const useLocalApi = isDev && rawOptions?.useLocal === true;

    if (activeRustStatsAuthWin && !activeRustStatsAuthWin.isDestroyed()) {
      activeRustStatsAuthWin.focus();
      return { success: false, error: 'Окно авторизации уже открыто.' };
    }

    const startUrl = provider === 'rustoria'
      ? 'https://rustoria.co/leaderboards'
      : 'https://rusticated.com/leaderboards';
    const allowExactHosts = provider === 'rustoria'
      ? new Set(['rustoria.co', 'www.rustoria.co', 'api.rustoria.co', 'steamcommunity.com', 'steampowered.com', 'store.steampowered.com', 'login.steampowered.com'])
      : new Set(['rusticated.com', 'www.rusticated.com', 'steamcommunity.com', 'steampowered.com', 'store.steampowered.com', 'login.steampowered.com']);
    const targetCookieHosts = provider === 'rustoria'
      ? new Set(['rustoria.co', 'www.rustoria.co', 'api.rustoria.co'])
      : new Set(['rusticated.com', 'www.rusticated.com']);
    const RUSTICATED_ALLOWED_COOKIES = new Set([
      '__Secure-next-auth.session-token',
      'next-auth.session-token',
      '__Secure-authjs.session-token',
      'authjs.session-token',
      'connect.sid',
      'session',
      'rusticated_session',
      'access_token',
      'auth_token'
    ]);
    const RUSTICATED_CHUNK_RE = /^(?:__Secure-)?(?:next-auth|authjs)\.session-token\.\d+$/;
    const targetDomain = provider === 'rustoria' ? 'rustoria.co' : 'rusticated.com';

    const isAllowedUrl = (candidate) => {
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol !== 'https:') return false;
        return allowExactHosts.has(parsed.hostname.toLowerCase());
      } catch {
        return false;
      }
    };

    const uploadCapturedCookieToServer = async (cookieStr) => {
      const targetBase = useLocalApi ? ADMIN_API_DEV_ORIGIN : ADMIN_API_PROD_ORIGIN;
      const endpoint = `${targetBase}/api/bot/rust-stats-session`;
      const deviceId = getInstallationId();
      const headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Client-Type': 'desktop',
        'X-Guild-Id': guildId,
        'X-Device-Id': deviceId,
        'X-HWID': deviceId
      };

      const devKey = useDevKey && store.get('devAdminModeEnabled') === true ? getDecryptedDevKey() : null;
      if (devKey) {
        headers['X-Dev-Master-Key'] = devKey;
      } else {
        const clanSecret = getDecryptedClanSecret();
        if (clanSecret) {
          headers['X-Clan-Secret'] = clanSecret;
        }
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({ guildId, provider, cookie: cookieStr }),
          redirect: 'error',
          signal: controller.signal
        });
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data?.success) {
          return {
            success: false,
            error: data?.error || `Не удалось сохранить сессию (HTTP ${resp.status}).`
          };
        }
        return {
          success: true,
          provider: data.provider || provider,
          sessionAuth: data.sessionAuth || null,
          providers: Array.isArray(data.providers) ? data.providers : []
        };
      } catch (err) {
        return {
          success: false,
          error: err?.name === 'AbortError' ? 'Таймаут сохранения сессии на сервере.' : 'Ошибка сети при сохранении сессии.'
        };
      } finally {
        clearTimeout(timer);
      }
    };

    const partitionName = `rust-stats-auth-${provider}-${Date.now()}`;
    const authSession = session.fromPartition(partitionName);
    authSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    authSession.setPermissionCheckHandler(() => false);
    if (typeof authSession.setDevicePermissionHandler === 'function') {
      authSession.setDevicePermissionHandler(() => false);
    }

    const win = new BrowserWindow({
      width: 980,
      height: 760,
      parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
      modal: false,
      autoHideMenuBar: true,
      title: provider === 'rustoria'
        ? 'Подключение Rustoria — войдите через Steam (QR)'
        : 'Подключение Rusticated — войдите через Steam (QR)',
      backgroundColor: '#0f172a',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webviewTag: false,
        partition: partitionName
      }
    });
    win.setMenu(null);
    activeRustStatsAuthWin = win;

    return await new Promise((resolve) => {
      let settled = false;
      let capturingUpload = false;
      let visitedSteam = false;
      let timeoutTimer = null;

      const finish = async (result) => {
        if (settled) return;
        settled = true;
        if (timeoutTimer) {
          clearTimeout(timeoutTimer);
          timeoutTimer = null;
        }
        try {
          authSession.cookies.removeListener('changed', onCookieChanged);
        } catch {}
        activeRustStatsAuthCleanup = null;
        if (activeRustStatsAuthWin === win) {
          activeRustStatsAuthWin = null;
        }
        try {
          await authSession.clearStorageData();
          await authSession.clearCache();
        } catch {}
        try {
          if (!win.isDestroyed()) win.destroy();
        } catch {}
        resolve(result);
      };

      activeRustStatsAuthCleanup = finish;

      const isExactCookieHost = (cookieDomain) => {
        const d = String(cookieDomain || '').toLowerCase().replace(/^\./, '');
        return targetCookieHosts.has(d);
      };

      const tryCaptureCookies = async () => {
        if (settled || capturingUpload || win.isDestroyed()) return;
        try {
          if (provider === 'rustoria') {
            const cookies = await authSession.cookies.get({ name: 'access_token' });
            const hit = cookies.find((c) => c && c.secure === true && isExactCookieHost(c.domain) && typeof c.value === 'string' && c.value.length >= 20);
            if (hit) {
              capturingUpload = true;
              const uploadRes = await uploadCapturedCookieToServer(`access_token=${hit.value}`);
              await finish(uploadRes);
            }
          } else {
            const currentUrl = win.webContents.getURL() || '';
            let host = '';
            try { host = new URL(currentUrl).hostname.toLowerCase(); } catch {}
            if (!visitedSteam || !targetCookieHosts.has(host)) return;
            const cookies = await authSession.cookies.get({});
            const validPairs = cookies.filter((c) =>
              c &&
              c.secure === true &&
              isExactCookieHost(c.domain) &&
              c.name &&
              (RUSTICATED_ALLOWED_COOKIES.has(c.name) || RUSTICATED_CHUNK_RE.test(c.name)) &&
              typeof c.value === 'string' &&
              c.value.length >= 16
            );
            if (validPairs.length > 0) {
              capturingUpload = true;
              const serialized = validPairs.map((c) => `${c.name}=${c.value}`).join('; ');
              const uploadRes = await uploadCapturedCookieToServer(serialized);
              await finish(uploadRes);
            }
          }
        } catch {
          capturingUpload = false;
        }
      };

      const onCookieChanged = (_evt, cookie, _cause, removed) => {
        if (removed || settled || capturingUpload) return;
        const dom = String(cookie?.domain || '').toLowerCase().replace(/^\./, '');
        if (targetCookieHosts.has(dom) || dom === targetDomain) {
          tryCaptureCookies();
        }
      };

      authSession.cookies.on('changed', onCookieChanged);

      win.webContents.setWindowOpenHandler(({ url }) => {
        if (isAllowedUrl(url)) {
          try {
            const h = new URL(url).hostname.toLowerCase();
            if (h === 'steamcommunity.com' || h === 'steampowered.com' || h === 'store.steampowered.com' || h === 'login.steampowered.com') {
              visitedSteam = true;
            }
          } catch {}
          win.loadURL(url).catch(() => {});
        }
        return { action: 'deny' };
      });

      win.webContents.on('will-navigate', (navEvt, navUrl) => {
        if (!isAllowedUrl(navUrl)) {
          navEvt.preventDefault();
          return;
        }
        try {
          const h = new URL(navUrl).hostname.toLowerCase();
          if (h === 'steamcommunity.com' || h === 'steampowered.com' || h === 'store.steampowered.com' || h === 'login.steampowered.com') {
            visitedSteam = true;
          }
        } catch {}
      });

      win.webContents.on('will-redirect', (navEvt, navUrl) => {
        if (!isAllowedUrl(navUrl)) {
          navEvt.preventDefault();
          return;
        }
        try {
          const h = new URL(navUrl).hostname.toLowerCase();
          if (h === 'steamcommunity.com' || h === 'steampowered.com' || h === 'store.steampowered.com' || h === 'login.steampowered.com') {
            visitedSteam = true;
          }
        } catch {}
      });

      win.webContents.on('did-navigate', (_evt, navUrl) => {
        try {
          const h = new URL(navUrl).hostname.toLowerCase();
          if (h === 'steamcommunity.com' || h === 'steampowered.com' || h === 'store.steampowered.com' || h === 'login.steampowered.com') {
            visitedSteam = true;
          }
        } catch {}
        setTimeout(() => tryCaptureCookies(), 400);
      });

      win.webContents.on('did-finish-load', () => {
        setTimeout(() => tryCaptureCookies(), 600);
      });

      win.webContents.on('will-attach-webview', (e) => {
        e.preventDefault();
      });

      win.on('closed', () => {
        finish({ success: false, cancelled: true });
      });

      timeoutTimer = setTimeout(() => {
        finish({ success: false, error: 'Время ожидания авторизации истекло (5 мин).' });
      }, 5 * 60 * 1000);

      win.loadURL(startUrl).catch((err) => {
        finish({ success: false, error: `Не удалось открыть страницу входа: ${err.message}` });
      });
    });
  });

  createWindow();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
});

app.on('before-quit', () => {
  isQuitting = true;
  if (startupSyncTimer) {
    clearTimeout(startupSyncTimer);
    startupSyncTimer = null;
  }
  if (gammaDisplayChangeTimer) {
    clearTimeout(gammaDisplayChangeTimer);
    gammaDisplayChangeTimer = null;
  }
  if (seasonalDeferredStartTimer) {
    clearTimeout(seasonalDeferredStartTimer);
    seasonalDeferredStartTimer = null;
  }
  accountManager?.destroy();
  seasonalOverlayManager?.destroy();
  batteryManager?.destroy();
  powerOutageMonitor?.destroy();
  overlayManager?.destroy();
  try { if (tray && !tray.isDestroyed()) tray.destroy(); } catch {}
});

app.on('window-all-closed', function () {
  if (startupSyncTimer) {
    clearTimeout(startupSyncTimer);
    startupSyncTimer = null;
  }
  if (gammaDisplayChangeTimer) {
    clearTimeout(gammaDisplayChangeTimer);
    gammaDisplayChangeTimer = null;
  }
  accountManager?.destroy();
  seasonalOverlayManager?.destroy();
  batteryManager?.destroy();
  powerOutageMonitor?.destroy();
  overlayManager?.destroy();
  try { if (tray && !tray.isDestroyed()) tray.destroy(); } catch {}
  resetDisplayGamma();
  if (process.platform !== 'darwin') app.quit();
});


