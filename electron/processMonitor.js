import child_process from 'child_process';
import fs from 'fs';

const CACHE_TTL_MS = 4000;
const HELPER_TIMEOUT_MS = 2500;
const HELPER_MAX_BUFFER = 256 * 1024;
const TASKLIST_TIMEOUT_MS = 3500;
const TASKLIST_MAX_BUFFER = 4 * 1024 * 1024;

let helperPathGetter = null;
let cachedSnapshot = null;
let inFlightPromise = null;
let inFlightForced = false;

export function configureProcessMonitor({ getHelperPath } = {}) {
  if (typeof getHelperPath === 'function') {
    helperPathGetter = getHelperPath;
  } else {
    helperPathGetter = null;
  }
}

function execFileAsync(file, args, options = {}) {
  return new Promise((resolve) => {
    child_process.execFile(
      file,
      args,
      { windowsHide: true, ...options },
      (error, stdout, stderr) => {
        resolve({ error, stdout: stdout || '', stderr: stderr || '' });
      }
    );
  });
}

async function fetchViaNativeHelper() {
  const helperPath = helperPathGetter ? helperPathGetter() : null;
  if (!helperPath || !fs.existsSync(helperPath)) {
    return null;
  }

  const res = await execFileAsync(helperPath, ['process-status'], {
    timeout: HELPER_TIMEOUT_MS,
    maxBuffer: HELPER_MAX_BUFFER,
    encoding: 'utf8'
  });

  const text = String(res.stdout || '').trim();
  if (res.error && !text) return null;
  if (!text) return null;

  try {
    const parsed = JSON.parse(text);
    if (!parsed || parsed.ok !== true || !Array.isArray(parsed.matched)) {
      return null;
    }
    const procs = new Set();
    for (let i = 0; i < parsed.matched.length; i++) {
      const name = String(parsed.matched[i] || '').trim().toLowerCase();
      if (name) procs.add(name);
    }
    const rawAppId = Number(parsed.runningAppId);
    const runningAppId = Number.isFinite(rawAppId) && rawAppId > 0 ? Math.floor(rawAppId) : 0;
    return {
      procs,
      runningAppId,
      source: 'native',
      timestamp: Date.now()
    };
  } catch {
    return null;
  }
}

async function fetchViaFallback() {
  const [tasklistRes, regRes] = await Promise.all([
    execFileAsync('tasklist.exe', ['/FO', 'CSV', '/NH'], {
      timeout: TASKLIST_TIMEOUT_MS,
      maxBuffer: TASKLIST_MAX_BUFFER,
      encoding: 'utf8'
    }),
    execFileAsync('reg.exe', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'RunningAppID'], {
      timeout: 3000,
      encoding: 'utf8'
    })
  ]);

  const procs = new Set();
  const stdout = String(tasklistRes.stdout || '');
  if (stdout) {
    const lines = stdout.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const match = line.match(/^"([^"]+)"/);
      if (match && match[1]) {
        procs.add(match[1].toLowerCase());
      }
    }
  }

  let runningAppId = 0;
  const regOut = String(regRes.stdout || '');
  if (regOut) {
    const match = regOut.match(/RunningAppID\s+REG_DWORD\s+(0x[0-9a-fA-F]+|\d+)/i);
    if (match && match[1]) {
      const raw = match[1].trim();
      const parsed = raw.toLowerCase().startsWith('0x') ? parseInt(raw, 16) : parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        runningAppId = Math.floor(parsed);
      }
    }
  }

  return {
    procs,
    runningAppId,
    source: 'fallback',
    failed: Boolean(tasklistRes.error && !stdout),
    timestamp: Date.now()
  };
}

export async function getProcessStatusSnapshot({ forceRefresh = false } = {}) {
  if (process.platform !== 'win32') {
    return {
      procs: new Set(),
      runningAppId: 0,
      source: 'native',
      timestamp: Date.now()
    };
  }

  if (!forceRefresh && cachedSnapshot && !cachedSnapshot.failed && (Date.now() - cachedSnapshot.timestamp) < CACHE_TTL_MS) {
    return cachedSnapshot;
  }

  if (inFlightPromise && (!forceRefresh || inFlightForced)) {
    return await inFlightPromise;
  }
  if (forceRefresh && inFlightPromise) {
    await inFlightPromise.catch(() => {});
  }

  inFlightForced = forceRefresh;
  inFlightPromise = (async () => {
    const nativeSnap = await fetchViaNativeHelper();
    const snap = nativeSnap || await fetchViaFallback();
    if (!snap.failed) {
      cachedSnapshot = snap;
    }
    return snap;
  })().finally(() => {
    inFlightPromise = null;
    inFlightForced = false;
  });

  return await inFlightPromise;
}
