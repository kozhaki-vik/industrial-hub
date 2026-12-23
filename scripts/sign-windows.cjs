'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const CERT_SHA1 = 'F275C9D48A3325871DB04B0FDFB5701BE34802B7';
const TIMESTAMP_URL = 'http://timestamp.digicert.com';

let cachedContext = null;

function resolveSigningContext() {
  if (cachedContext) return cachedContext;

  if (process.env.CI || process.env.SKIP_LOCAL_SIGN === '1') {
    console.log('[sign-windows] CI or SKIP_LOCAL_SIGN detected; skipping local code signing.');
    cachedContext = { available: false };
    return cachedContext;
  }

  const localAppData = process.env.LOCALAPPDATA || '';
  const signtoolPath = path.join(
    localAppData,
    'electron-builder',
    'Cache',
    'winCodeSign',
    'winCodeSign-2.6.0',
    'windows-10',
    'x64',
    'signtool.exe'
  );

  if (!fs.existsSync(signtoolPath)) {
    console.log(`[sign-windows] signtool.exe not found at ${signtoolPath}; skipping local code signing.`);
    cachedContext = { available: false };
    return cachedContext;
  }

  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Test-Path -LiteralPath 'Cert:\\CurrentUser\\My\\${CERT_SHA1}'`
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 10000 }
    ).trim();

    if (out.toLowerCase() !== 'true') {
      console.log(`[sign-windows] Certificate ${CERT_SHA1} not present in CurrentUser\\My; skipping local code signing.`);
      cachedContext = { available: false };
      return cachedContext;
    }
  } catch (err) {
    console.log(`[sign-windows] Failed to query certificate store (${err.message}); skipping local code signing.`);
    cachedContext = { available: false };
    return cachedContext;
  }

  cachedContext = { available: true, signtoolPath };
  return cachedContext;
}

function sleepMs(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // brief sync pause for retry on transient timestamp server hiccup
  }
}

async function sign(configuration) {
  const filePath = configuration && configuration.path;
  if (!filePath || typeof filePath !== 'string') return;
  if (!/\.(exe|dll|sys)$/i.test(filePath)) return;
  if (!fs.existsSync(filePath)) return;

  const ctx = resolveSigningContext();
  if (!ctx.available) return;

  const args = [
    'sign',
    '/sha1',
    CERT_SHA1,
    '/fd',
    'sha256',
    '/tr',
    TIMESTAMP_URL,
    '/td',
    'sha256',
    filePath
  ];

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      execFileSync(ctx.signtoolPath, args, {
        stdio: 'pipe',
        windowsHide: true,
        timeout: 60000
      });
      console.log(`[sign-windows] Signed: ${path.basename(filePath)}`);
      return;
    } catch (err) {
      const stderr = err.stderr ? String(err.stderr).trim() : '';
      const stdout = err.stdout ? String(err.stdout).trim() : '';
      if (attempt < maxAttempts) {
        console.warn(`[sign-windows] Sign attempt ${attempt} failed for ${path.basename(filePath)}, retrying in 1.5s...`);
        sleepMs(1500);
        continue;
      }
      throw new Error(`[sign-windows] Failed to sign ${filePath}: ${stderr || stdout || err.message}`);
    }
  }
}

module.exports = sign;
module.exports.sign = sign;
module.exports.default = sign;
