import child_process from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';

const TASKLIST_TIMEOUT_MS = 3500;
const TASKLIST_MAX_BUFFER = 4 * 1024 * 1024;
const SYNAPSE_TAIL_BYTES = 512 * 1024;
const SYNAPSE_MAX_AGE_IDLE_MS = 24 * 60 * 60 * 1000;
const SYNAPSE_MAX_AGE_RUNNING_MS = 72 * 60 * 60 * 1000;

const GHUB_WS_HOST = '127.0.0.1';
const GHUB_WS_PORT = 9010;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const PROVIDER_PRIORITY = {
  logitech_ghub: 100,
  razer_synapse: 100,
  logitech: 80,
  razer: 80,
  steelseries: 80,
  hyperx: 80,
  corsair: 80,
  ble_gatt: 70,
  bluetooth_pnp: 60,
  hid_battery: 40
};

function normalizeId(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9:_-]/g, '')
    .slice(0, 64) || 'unknown';
}

function normalizeNameKey(vendor, name) {
  const v = String(vendor || '').toLowerCase().trim();
  let n = String(name || '').toLowerCase().trim();
  n = n
    .replace(/\b(wireless|gaming|mouse|keyboard|headset|headphones|receiver|dongle|lightspeed|hyperspeed|bluetooth|wired)\b/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (v && n.startsWith(v + ' ')) {
    n = n.slice(v.length + 1).trim();
  }
  return v + '|' + n;
}

function inferTypeFromName(name) {
  const l = String(name || '').toLowerCase();
  if (
    l.includes('mouse') || l.includes('мышь') || l.includes('superlight') || l.includes('aerox') ||
    l.includes('rival') || l.includes('viper') || l.includes('deathadder') || l.includes('basilisk') ||
    l.includes('orochi') || l.includes('naga') || l.includes('cobra') || l.includes('pulsefire') ||
    l.includes('mx master') || l.includes('mx anywhere') || l.includes('g305') || l.includes('g502') ||
    l.includes('g703') || l.includes('g903') || l.includes('g pro') || l.includes('dark core') ||
    l.includes('harpoon') || l.includes('ironclaw') || l.includes('katar') || l.includes('sabre') ||
    l.includes('m65') || l.includes('m75') || l.includes('prime wireless') || l.includes('prime mini')
  ) {
    return 'mouse';
  }
  if (
    l.includes('keyboard') || l.includes('клавиатур') || l.includes('keychron') || l.includes('blackwidow') ||
    l.includes('huntsman') || l.includes('g915') || l.includes('g715') || l.includes('mx keys') ||
    l.includes('mx mechanical') || l.includes('apex') || l.includes('k57') || l.includes('k63') ||
    l.includes('k70') || l.includes('k100') || l.includes('alloy')
  ) {
    return 'keyboard';
  }
  if (
    l.includes('mic') || l.includes('микрофон') || l.includes('quadcast') || l.includes('seiren') ||
    l.includes('yeti') || l.includes('rode') || l.includes('wireless go') || l.includes('dji mic') ||
    l.includes('modmic') || l.includes('solocast')
  ) {
    return 'microphone';
  }
  if (
    l.includes('headset') || l.includes('headphone') || l.includes('наушник') || l.includes('гарнитур') ||
    l.includes('arctis') || l.includes('nova ') || l.includes('cloud') || l.includes('blackshark') ||
    l.includes('barracuda') || l.includes('kraken') || l.includes('virtuoso') || l.includes('hs70') ||
    l.includes('hs80') || l.includes('void') || l.includes('g733') || l.includes('g435') ||
    l.includes('g535') || l.includes('g935') || l.includes('pro x 2') || l.includes('airpods') ||
    l.includes('buds') || l.includes('wh-1000') || l.includes('wf-1000') || l.includes('jbl') ||
    l.includes('bose') || l.includes('sennheiser') || l.includes('beats') || l.includes('sony')
  ) {
    return 'headset';
  }
  return 'other';
}

function mapGHubDeviceType(rawType, name) {
  const t = String(rawType || '').toUpperCase();
  if (t.includes('MOUSE')) return 'mouse';
  if (t.includes('KEYBOARD')) return 'keyboard';
  if (t.includes('HEADSET') || t.includes('HEADPHONE') || t.includes('EARBUD')) return 'headset';
  if (t.includes('MICROPHONE') || t.includes('MIC')) return 'microphone';
  return inferTypeFromName(name);
}

function extractHexPid(raw) {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw <= 0xFFFF) {
    return raw.toString(16).toUpperCase().padStart(4, '0');
  }
  const s = String(raw).trim();
  const hexMatch = s.match(/^(?:0x)?([0-9a-fA-F]{4})$/);
  if (hexMatch) return hexMatch[1].toUpperCase();
  const dec = Number(s);
  if (Number.isInteger(dec) && dec > 0 && dec <= 0xFFFF) {
    return dec.toString(16).toUpperCase().padStart(4, '0');
  }
  return undefined;
}

/**
 * Runs a single tasklist.exe call to detect EAC-protected games (Rust / EAC only,
 * ignoring Steam background utilities like Wallpaper Engine) and running vendor apps.
 */
export async function detectProtectedGameAndVendorApps() {
  const defaultFlags = {
    logitechGHub: false,
    razerSynapse4: false,
    razerSynapse3: false,
    hyperxNgenuity: false,
    steelseriesGG: false,
    corsairIcue: false,
    logiOptionsPlus: false
  };

  if (process.platform !== 'win32') {
    return {
      protectedGameRunning: false,
      gameName: null,
      vendorFlags: defaultFlags,
      runningVendorApps: []
    };
  }

  const stdout = await new Promise((resolve) => {
    child_process.execFile(
      'tasklist.exe',
      ['/FO', 'CSV', '/NH'],
      { windowsHide: true, timeout: TASKLIST_TIMEOUT_MS, maxBuffer: TASKLIST_MAX_BUFFER, encoding: 'utf8' },
      (err, out) => {
        if (err && !out) {
          resolve('');
          return;
        }
        resolve(String(out || ''));
      }
    );
  });

  const procs = new Set();
  const lines = stdout.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const match = line.match(/^"([^"]+)"/);
    if (match && match[1]) {
      procs.add(match[1].toLowerCase());
    }
  }

  const rustRunning = procs.has('rustclient.exe') || procs.has('rust.exe');
  const eacRunning = procs.has('easyanticheat.exe') || procs.has('easyanticheat_eos.exe');
  const protectedGameRunning = rustRunning || eacRunning;
  const gameName = rustRunning ? 'Rust' : (eacRunning ? 'EasyAntiCheat' : null);

  const vendorFlags = {
    logitechGHub: procs.has('lghub_agent.exe'),
    razerSynapse4: procs.has('razerappengine.exe'),
    razerSynapse3:
      procs.has('razer synapse 3.exe') ||
      procs.has('rzdeviceengine.exe') ||
      procs.has('razersynapseservice.exe'),
    hyperxNgenuity: procs.has('ngenuity2.exe') || procs.has('ngenuity2helper.exe'),
    steelseriesGG:
      procs.has('steelseriesgg.exe') ||
      procs.has('steelseriesengine.exe') ||
      procs.has('steelseriesprism.exe'),
    corsairIcue: procs.has('icue.exe'),
    logiOptionsPlus: procs.has('logioptionsplus_agent.exe')
  };

  const runningVendorApps = [];
  if (vendorFlags.logitechGHub) runningVendorApps.push('Logitech G HUB');
  if (vendorFlags.razerSynapse4) runningVendorApps.push('Razer Synapse 4');
  if (vendorFlags.razerSynapse3) runningVendorApps.push('Razer Synapse 3');
  if (vendorFlags.hyperxNgenuity) runningVendorApps.push('HyperX NGENUITY');
  if (vendorFlags.steelseriesGG) runningVendorApps.push('SteelSeries GG');
  if (vendorFlags.corsairIcue) runningVendorApps.push('Corsair iCUE');
  if (vendorFlags.logiOptionsPlus) runningVendorApps.push('Logi Options+');

  return {
    protectedGameRunning,
    gameName,
    vendorFlags,
    runningVendorApps
  };
}

// --- Minimal pure-Node RFC 6455 WebSocket helpers (zero npm dependencies) ---

function encodeWsFrame(opcode, payloadBuf) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(payloadBuf || '');
  const len = payload.length;
  let header;

  if (len < 126) {
    header = Buffer.alloc(6);
    header[0] = 0x80 | (opcode & 0x0F);
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(8);
    header[0] = 0x80 | (opcode & 0x0F);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(14);
    header[0] = 0x80 | (opcode & 0x0F);
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  const maskOffset = header.length - 4;
  const mask = crypto.randomBytes(4);
  mask.copy(header, maskOffset);

  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) {
    masked[i] = payload[i] ^ mask[i & 3];
  }
  return Buffer.concat([header, masked]);
}

function sendWsText(socket, text) {
  if (!socket || socket.destroyed) return;
  try {
    socket.write(encodeWsFrame(0x01, Buffer.from(text, 'utf8')));
  } catch {
    // Ignore write failures on closing sockets
  }
}

function sendWsPong(socket, payload) {
  if (!socket || socket.destroyed) return;
  try {
    socket.write(encodeWsFrame(0x0A, payload || Buffer.alloc(0)));
  } catch {
    // Ignore write failures on closing sockets
  }
}

function sendWsClose(socket) {
  if (!socket || socket.destroyed) return;
  try {
    const closePayload = Buffer.alloc(2);
    closePayload.writeUInt16BE(1000, 0);
    socket.write(encodeWsFrame(0x08, closePayload));
  } catch {
    // Ignore close frame errors
  }
}

function createWsFrameParser(onMessage, onPing, onClose) {
  let buffer = Buffer.alloc(0);
  let fragments = [];
  let fragmentOpcode = 0;

  return (chunk) => {
    buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);

    while (buffer.length >= 2) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0F;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7F;
      let offset = 2;

      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        const bigLen = buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(8 * 1024 * 1024)) {
          onClose();
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      const frameEnd = offset + maskLen + payloadLen;
      if (buffer.length < frameEnd) return;

      let payload = buffer.subarray(offset + maskLen, frameEnd);
      if (masked) {
        const mask = buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.alloc(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = payload[i] ^ mask[i & 3];
        }
        payload = unmasked;
      } else {
        payload = Buffer.from(payload);
      }

      buffer = buffer.subarray(frameEnd);

      if (opcode === 0x08) {
        onClose();
        return;
      }
      if (opcode === 0x09) {
        onPing(payload);
        continue;
      }
      if (opcode === 0x0A) {
        continue;
      }

      if (opcode === 0x01 || opcode === 0x02) {
        if (fin) {
          if (opcode === 0x01) {
            onMessage(payload.toString('utf8'));
          }
        } else {
          fragmentOpcode = opcode;
          fragments = [payload];
        }
      } else if (opcode === 0x00 && fragmentOpcode !== 0) {
        fragments.push(payload);
        if (fin) {
          const full = Buffer.concat(fragments);
          const finishedOpcode = fragmentOpcode;
          fragments = [];
          fragmentOpcode = 0;
          if (finishedOpcode === 0x01) {
            onMessage(full.toString('utf8'));
          }
        }
      }
    }
  };
}

/**
 * Passive zero-HID query to Logitech G HUB local WebSocket API (ws://127.0.0.1:9010).
 * 100% EAC-safe: never touches USB/HID device handles.
 */
export function queryLogitechGHub({ timeoutMs = 2500 } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    let socketRef = null;
    let reqRef = null;
    let timer = null;

    const pendingByMsgId = new Map(); // msgId -> deviceInfo
    const results = [];
    let listReceived = false;

    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (socketRef && !socketRef.destroyed) {
        sendWsClose(socketRef);
        try {
          socketRef.destroy();
        } catch {
          // Ignore destroy errors
        }
      }
      if (reqRef) {
        try {
          reqRef.destroy();
        } catch {
          // Ignore abort errors
        }
      }
      resolve(outcome);
    };

    timer = setTimeout(() => {
      if (listReceived && results.length > 0) {
        finish({ available: true, devices: results, error: null });
      } else if (socketRef) {
        finish({ available: true, devices: results, error: `G HUB WebSocket timeout after ${timeoutMs}ms` });
      } else {
        finish({ available: false, devices: [], error: `G HUB WebSocket connect timeout after ${timeoutMs}ms` });
      }
    }, Math.max(500, timeoutMs));

    const key = crypto.randomBytes(16).toString('base64');
    const expectedAccept = crypto
      .createHash('sha1')
      .update(key + WS_GUID)
      .digest('base64');

    try {
      reqRef = http.request({
        hostname: GHUB_WS_HOST,
        port: GHUB_WS_PORT,
        path: '/',
        method: 'GET',
        headers: {
          Upgrade: 'websocket',
          Connection: 'Upgrade',
          'Sec-WebSocket-Key': key,
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Protocol': 'json',
          Origin: 'file://',
          Pragma: 'no-cache',
          'Cache-Control': 'no-cache'
        }
      });
    } catch (err) {
      finish({ available: false, devices: [], error: err?.message || String(err) });
      return;
    }

    reqRef.on('upgrade', (res, socket, head) => {
      socketRef = socket;
      const accept = String(res.headers['sec-websocket-accept'] || '').trim();
      if (accept && accept !== expectedAccept) {
        finish({ available: false, devices: [], error: 'Invalid WebSocket handshake response from G HUB' });
        return;
      }

      const handleJsonMessage = (rawText) => {
        let msg;
        try {
          msg = JSON.parse(rawText);
        } catch {
          return;
        }
        if (!msg || typeof msg !== 'object') return;

        if (!listReceived && (msg.msgId === 'ih_list' || msg.path === '/devices/list')) {
          listReceived = true;
          const infos = Array.isArray(msg.payload?.deviceInfos) ? msg.payload.deviceInfos : [];
          const candidates = [];

          for (let i = 0; i < infos.length; i++) {
            const dev = infos[i];
            if (!dev || !dev.id) continue;
            const caps = dev.capabilities;
            if (caps && caps.hasBatteryStatus === false) continue;

            const hasExplicitBattery = Boolean(caps && caps.hasBatteryStatus === true);
            const stateStr = String(dev.state || '').toUpperCase();
            if (stateStr === 'NOT_CONNECTED' && dev.active === false) continue;

            if (hasExplicitBattery || !caps) {
              candidates.push(dev);
            }
          }

          if (candidates.length === 0) {
            finish({ available: true, devices: [], error: null });
            return;
          }

          for (let i = 0; i < candidates.length; i++) {
            const dev = candidates[i];
            const msgId = 'ih_bat_' + i;
            pendingByMsgId.set(msgId, dev);
            sendWsText(socket, JSON.stringify({
              msgId,
              verb: 'GET',
              path: `/battery/${dev.id}/state`
            }));
          }
          return;
        }

        if (msg.msgId && pendingByMsgId.has(msg.msgId)) {
          const dev = pendingByMsgId.get(msg.msgId);
          pendingByMsgId.delete(msg.msgId);

          const p = msg.payload;
          const code = String(msg.result?.code || '').toUpperCase();
          if (p && typeof p === 'object' && (!code || code === 'SUCCESS')) {
            const rawPct = p.percentage ?? p.battery ?? p.level;
            const pctNum = Number(rawPct);
            const chargingVal = p.charging ?? p.isCharging;
            const isCharging =
              chargingVal === true ||
              chargingVal === 1 ||
              String(chargingVal || '').toLowerCase() === 'charging' ||
              String(p.state || '').toLowerCase() === 'charging';
            const stateStr = String(dev.state || '').toUpperCase();

            if (
              Number.isFinite(pctNum) &&
              pctNum >= 0 &&
              pctNum <= 100 &&
              !(pctNum === 0 && !isCharging && stateStr === 'NOT_CONNECTED')
            ) {
              const rawName = String(dev.extendedDisplayName || dev.displayName || dev.modelId || 'Wireless Device').trim();
              const name = /^logitech\b/i.test(rawName) ? rawName : `Logitech ${rawName}`;
              const idSeed = dev.unitId || dev.serialNumber || dev.extendedDisplayName || dev.displayName || dev.id;
              const device = {
                deviceId: `ghub:${normalizeId(idSeed)}`,
                name,
                type: mapGHubDeviceType(dev.deviceType, name),
                batteryLevel: Math.round(pctNum),
                isCharging,
                connectionType: 'companion_ghub',
                provider: 'logitech_ghub',
                vendor: 'Logitech',
                vid: '046D'
              };
              const pid = extractHexPid(dev.pid ?? dev.productId);
              if (pid) device.pid = pid;
              results.push(device);
            }
          }

          if (pendingByMsgId.size === 0) {
            finish({ available: true, devices: results, error: null });
          }
        }
      };

      const parse = createWsFrameParser(
        handleJsonMessage,
        (pingPayload) => sendWsPong(socket, pingPayload),
        () => finish({ available: true, devices: results, error: null })
      );

      socket.on('data', parse);
      socket.on('error', (err) => {
        if (results.length > 0) {
          finish({ available: true, devices: results, error: null });
        } else {
          finish({ available: false, devices: [], error: err?.message || String(err) });
        }
      });
      socket.on('close', () => {
        if (listReceived) {
          finish({ available: true, devices: results, error: null });
        } else {
          finish({ available: false, devices: [], error: null });
        }
      });

      if (head && head.length > 0) {
        parse(head);
      }

      sendWsText(socket, JSON.stringify({
        msgId: 'ih_list',
        verb: 'GET',
        path: '/devices/list'
      }));
    });

    reqRef.on('response', (res) => {
      res.resume();
      finish({ available: false, devices: [], error: `Unexpected HTTP ${res.statusCode} from G HUB` });
    });

    reqRef.on('error', (err) => {
      const code = String(err?.code || '');
      if (code === 'ECONNREFUSED' || code === 'ECONNRESET') {
        finish({ available: false, devices: [], error: null });
      } else {
        finish({ available: false, devices: [], error: err?.message || String(err) });
      }
    });

    reqRef.end();
  });
}

// --- Passive zero-HID Razer Synapse 3 & 4 log tail reader ---

function readFileTailUtf8(filePath, maxBytes) {
  let fd = null;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0) {
      return { text: '', mtimeMs: stat.mtimeMs || 0 };
    }
    const readSize = Math.min(stat.size, maxBytes);
    const startPos = Math.max(0, stat.size - readSize);
    const buf = Buffer.alloc(readSize);
    fd = fs.openSync(filePath, 'r');
    const bytesRead = fs.readSync(fd, buf, 0, readSize, startPos);
    return {
      text: buf.subarray(0, bytesRead).toString('utf8'),
      mtimeMs: stat.mtimeMs || 0
    };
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

function findNewestLogCandidate(localAppData) {
  const candidates = [];

  // Synapse 4: pick newest systray_systrayv2*.log
  const s4Dir = path.join(localAppData, 'Razer', 'RazerAppEngine', 'User Data', 'Logs');
  try {
    if (fs.existsSync(s4Dir)) {
      const files = fs.readdirSync(s4Dir);
      let newest = null;
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (!/^systray_systrayv2.*\.log$/i.test(f)) continue;
        const full = path.join(s4Dir, f);
        try {
          const st = fs.statSync(full);
          if (st.isFile() && (!newest || st.mtimeMs > newest.mtimeMs)) {
            newest = {
              fullPath: full,
              mtimeMs: st.mtimeMs,
              version: '4',
              logLabel: `%LOCALAPPDATA%\\Razer\\RazerAppEngine\\User Data\\Logs\\${f}`
            };
          }
        } catch {
          // Skip unreadable log file
        }
      }
      if (newest) candidates.push(newest);
    }
  } catch {
    // Ignore missing directory
  }

  // Synapse 3
  const s3Path = path.join(localAppData, 'Razer', 'Synapse3', 'Log', 'Razer Synapse 3.log');
  try {
    if (fs.existsSync(s3Path)) {
      const st = fs.statSync(s3Path);
      if (st.isFile()) {
        candidates.push({
          fullPath: s3Path,
          mtimeMs: st.mtimeMs,
          version: '3',
          logLabel: '%LOCALAPPDATA%\\Razer\\Synapse3\\Log\\Razer Synapse 3.log'
        });
      }
    }
  } catch {
    // Ignore missing file
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates;
}

function cleanRazerName(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  s = s.replace(/\s+/g, ' ').replace(/["',;}\]]+$/, '').trim();
  if (!s) return '';
  if (!/^razer\b/i.test(s) && /(viper|deathadder|basilisk|blackshark|barracuda|blackwidow|orochi|naga|cobra|kraken|huntsman|pro\s*click|mamba|lancehead|atheris)/i.test(s)) {
    s = 'Razer ' + s;
  }
  return s;
}

function extractBatteryObjectsFromJson(node, outList, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      extractBatteryObjectsFromJson(node[i], outList, depth + 1);
    }
    return;
  }

  const keys = Object.keys(node);
  let batteryVal = undefined;
  let chargingVal = undefined;
  let connectedVal = undefined;
  let nameVal = undefined;
  let pidVal = undefined;

  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const lk = k.toLowerCase();
    const v = node[k];

    if (batteryVal === undefined && (lk === 'batterypercentage' || lk === 'batterylevel' || lk === 'powerlevel' || lk === 'battery' || lk === 'percentage' || lk === 'chargelevel')) {
      if (typeof v === 'number' || (typeof v === 'string' && /^\d{1,3}$/.test(v.trim()))) {
        batteryVal = Number(v);
      } else if (v && typeof v === 'object') {
        const nestedPct = v.percentage ?? v.level ?? v.batteryLevel ?? v.batteryPercentage ?? v.value;
        if (nestedPct !== undefined && Number.isFinite(Number(nestedPct))) {
          batteryVal = Number(nestedPct);
        }
        if (chargingVal === undefined && (v.charging !== undefined || v.isCharging !== undefined || v.status !== undefined)) {
          chargingVal = v.charging ?? v.isCharging ?? v.status;
        }
      }
    } else if (chargingVal === undefined && (lk === 'ischarging' || lk === 'charging' || lk === 'chargingstatus' || lk === 'batterystate')) {
      chargingVal = v;
    } else if (connectedVal === undefined && (lk === 'isconnected' || lk === 'connected')) {
      if (typeof v === 'boolean') connectedVal = v;
    } else if (nameVal === undefined && (lk === 'devicename' || lk === 'productname' || lk === 'displayname' || lk === 'name' || lk === 'modelname')) {
      if (typeof v === 'string' && v.trim().length >= 3) nameVal = v.trim();
    } else if (pidVal === undefined && (lk === 'pid' || lk === 'productid')) {
      pidVal = extractHexPid(v);
    }
  }

  if ((batteryVal !== undefined || connectedVal === false) && (nameVal || pidVal)) {
    outList.push({
      name: cleanRazerName(nameVal || ''),
      pid: pidVal,
      battery: batteryVal,
      charging: chargingVal,
      connected: connectedVal
    });
  }

  for (let i = 0; i < keys.length; i++) {
    const child = node[keys[i]];
    if (child && typeof child === 'object') {
      extractBatteryObjectsFromJson(child, outList, depth + 1);
    }
  }
}

function parseChargingValue(val) {
  if (val === true || val === 1) return true;
  if (val === false || val === 0 || val === null || val === undefined) return false;
  const s = String(val).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'charging' || s === 'recharging' || s === 'charged';
}

function parseRazerLogContent(text) {
  const byKey = new Map(); // normalized key -> device state
  const lines = String(text || '').split(/\r?\n/);

  const razerNameRe = /(Razer\s+[A-Za-z0-9][A-Za-z0-9\s\-+()./]{2,48}?)(?=\s*(?:["',;\]]|}|battery|power|charging|level|status|connected|disconnected|is\s*charging|\bPID\b|\bVID\b|\s+-\s+|\s+:|$))/i;
  const pidRe = /(?:pid|productid)["'\s:=]+(?:0x)?([0-9a-fA-F]{4})\b/i;
  const batteryRe = /(?:batteryPercentage|batteryLevel|powerLevel|battery\s*(?:level|percentage|status)?|level)["'\s:=]+(-?\d{1,3})\s*%?/i;
  const chargingRe = /(?:isCharging|chargingStatus|charging)["'\s:=]+(true|false|1|0|charging|discharging|notcharging|charged)/i;
  const disconnectRe = /\b(disconnected|removed|offline|unplugged\s+receiver)\b|(?:"?(?:isConnected|connected)"?\s*[:=]\s*false)/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.length < 10) continue;
    if (!/(battery|charging|powerlevel|disconnected|isconnected|connectingdevicedata)/i.test(line)) {
      continue;
    }

    // 1. Try JSON extraction first (covers Synapse 4 systray_systrayv2.log and JSON lines in Synapse 3)
    let handledJson = false;
    const jsonStart = line.indexOf('{');
    const jsonEnd = line.lastIndexOf('}');
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      const candidateJson = line.slice(jsonStart, jsonEnd + 1);
      try {
        const parsed = JSON.parse(candidateJson);
        const extracted = [];
        extractBatteryObjectsFromJson(parsed, extracted);
        if (extracted.length > 0) {
          handledJson = true;
          for (let j = 0; j < extracted.length; j++) {
            const ev = extracted[j];
            const key = normalizeId(ev.pid || ev.name);
            if (!key || key === 'unknown') continue;

            if (ev.connected === false) {
              byKey.delete(key);
              continue;
            }
            if (ev.battery === undefined || !Number.isFinite(ev.battery)) continue;
            const pct = Math.round(ev.battery);
            if (pct < 0 || pct > 100) continue;

            const prev = byKey.get(key);
            const finalName = ev.name || prev?.name || (ev.pid ? `Razer Wireless (${ev.pid})` : 'Razer Wireless Device');
            const isChg = ev.charging !== undefined ? parseChargingValue(ev.charging) : Boolean(prev?.isCharging);

            byKey.set(key, {
              deviceId: `synapse:${key}`,
              name: finalName,
              type: inferTypeFromName(finalName),
              batteryLevel: pct,
              isCharging: isChg,
              connectionType: 'companion_synapse',
              provider: 'razer_synapse',
              vendor: 'Razer',
              vid: '1532',
              ...(ev.pid ? { pid: ev.pid } : (prev?.pid ? { pid: prev.pid } : {}))
            });
          }
        }
      } catch {
        // Fall through to regex parsing
      }
    }

    if (handledJson) continue;

    // 2. Structured text line fallback (Synapse 3 / plain text events)
    const nameMatch = line.match(razerNameRe);
    const pidMatch = line.match(pidRe);
    const rawName = nameMatch ? cleanRazerName(nameMatch[1]) : '';
    const pid = pidMatch ? pidMatch[1].toUpperCase() : undefined;
    if (!rawName && !pid) continue;

    const key = normalizeId(pid || rawName);
    if (!key || key === 'unknown') continue;

    if (disconnectRe.test(line) && !batteryRe.test(line)) {
      byKey.delete(key);
      continue;
    }

    const battMatch = line.match(batteryRe);
    if (!battMatch) continue;
    const pct = parseInt(battMatch[1], 10);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) continue;

    const chgMatch = line.match(chargingRe);
    const prev = byKey.get(key);
    const finalName = rawName || prev?.name || (pid ? `Razer Wireless (${pid})` : 'Razer Wireless Device');
    const isChg = chgMatch ? parseChargingValue(chgMatch[1]) : Boolean(prev?.isCharging);

    byKey.set(key, {
      deviceId: `synapse:${key}`,
      name: finalName,
      type: inferTypeFromName(finalName),
      batteryLevel: pct,
      isCharging: isChg,
      connectionType: 'companion_synapse',
      provider: 'razer_synapse',
      vendor: 'Razer',
      vid: '1532',
      ...(pid ? { pid } : (prev?.pid ? { pid: prev.pid } : {}))
    });
  }

  return Array.from(byKey.values());
}

/**
 * Passive zero-HID reader for Razer Synapse 3 / 4 local logs (tail only, max 512 KB).
 * Never emits user's Windows username in logLabel.
 */
export function queryRazerSynapseLogs({ synapseRunning = false } = {}) {
  const localAppData = process.env.LOCALAPPDATA;
  if (process.platform !== 'win32' || !localAppData) {
    return {
      available: false,
      synapseVersion: null,
      logLabel: null,
      devices: [],
      error: null
    };
  }

  const candidates = findNewestLogCandidate(localAppData);
  if (candidates.length === 0) {
    return {
      available: false,
      synapseVersion: null,
      logLabel: null,
      devices: [],
      error: null
    };
  }

  const maxAgeMs = synapseRunning ? SYNAPSE_MAX_AGE_RUNNING_MS : SYNAPSE_MAX_AGE_IDLE_MS;
  const now = Date.now();

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (now - c.mtimeMs > maxAgeMs) continue;
    try {
      const { text } = readFileTailUtf8(c.fullPath, SYNAPSE_TAIL_BYTES);
      const devices = parseRazerLogContent(text);
      if (devices.length > 0 || i === 0) {
        return {
          available: true,
          synapseVersion: c.version,
          logLabel: c.logLabel,
          devices,
          error: null
        };
      }
    } catch (err) {
      return {
        available: false,
        synapseVersion: c.version,
        logLabel: c.logLabel,
        devices: [],
        error: err?.message || String(err)
      };
    }
  }

  return {
    available: false,
    synapseVersion: null,
    logLabel: null,
    devices: [],
    error: null
  };
}

/**
 * Merges and deduplicates battery devices across companion providers and direct HID providers.
 * Priority: logitech_ghub > logitech, razer_synapse > razer, ble_gatt > bluetooth_pnp, vendor HID > hid_battery.
 */
export function mergeBatteryDevices(passiveDevices = [], hidDevices = []) {
  const all = [];
  if (Array.isArray(passiveDevices)) all.push(...passiveDevices);
  if (Array.isArray(hidDevices)) all.push(...hidDevices);

  const byId = new Map();
  const nameKeyToId = new Map();

  for (let i = 0; i < all.length; i++) {
    const item = all[i];
    if (!item || !item.deviceId || !Number.isFinite(Number(item.batteryLevel))) continue;

    const clean = {
      ...item,
      deviceId: String(item.deviceId),
      name: String(item.name || 'Wireless Device'),
      type: String(item.type || 'other'),
      batteryLevel: Math.max(0, Math.min(100, Math.round(Number(item.batteryLevel)))),
      isCharging: Boolean(item.isCharging),
      connectionType: String(item.connectionType || 'wireless_hid'),
      provider: String(item.provider || 'unknown'),
      vendor: String(item.vendor || '')
    };

    const incomingPrio = PROVIDER_PRIORITY[clean.provider] || 10;

    // 1. Exact deviceId match
    const existingById = byId.get(clean.deviceId);
    if (existingById) {
      const existingPrio = PROVIDER_PRIORITY[existingById.provider] || 10;
      if (incomingPrio > existingPrio) {
        byId.set(clean.deviceId, clean);
      } else if (existingById.provider === 'bluetooth_pnp' && clean.provider === 'ble_gatt') {
        existingById.batteryLevel = clean.batteryLevel;
      }
      continue;
    }

    // 2. Cross-provider match by normalized (vendor + clean model name)
    const nameKey = normalizeNameKey(clean.vendor, clean.name);
    const hasUsefulNameKey = nameKey.length > 4 && !nameKey.endsWith('|');
    if (hasUsefulNameKey && nameKeyToId.has(nameKey)) {
      const mappedId = nameKeyToId.get(nameKey);
      const existingByName = byId.get(mappedId);
      if (existingByName) {
        const existingPrio = PROVIDER_PRIORITY[existingByName.provider] || 10;
        // Prefer higher-priority source (e.g. G HUB over direct HID, Synapse over direct HID)
        if (incomingPrio > existingPrio) {
          byId.delete(mappedId);
          byId.set(clean.deviceId, clean);
          nameKeyToId.set(nameKey, clean.deviceId);
        }
        continue;
      }
    }

    byId.set(clean.deviceId, clean);
    if (hasUsefulNameKey) {
      nameKeyToId.set(nameKey, clean.deviceId);
    }
  }

  return Array.from(byId.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );
}
