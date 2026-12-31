import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isStableVersion } from '../src/utils/semver.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');

function readRel(relPath) {
  return fs.readFileSync(path.join(clientRoot, relPath), 'utf8');
}

test('NetworkContext and SmartPatcher never trigger shell.beep()', () => {
  const networkSrc = readRel('src/contexts/NetworkContext.jsx');
  const patcherSrc = readRel('src/utils/SmartPatcher.js');

  assert.doesNotMatch(networkSrc, /shell\.beep\s*\(/);
  assert.doesNotMatch(networkSrc, /\.beep\s*\(/);
  assert.doesNotMatch(patcherSrc, /shell\.beep\s*\(/);
  assert.doesNotMatch(patcherSrc, /\.beep\s*\(/);
});

test('electron/main.js exposes network:get-deferred-update and guards duplicate updater runs', () => {
  const mainSrc = readRel('electron/main.js');

  assert.match(mainSrc, /let isApplyingExeUpdate = false;/);
  assert.match(mainSrc, /let isApplyingDeferredUpdate = false;/);
  assert.match(mainSrc, /handleSecureIpc\('network:get-deferred-update'/);
  assert.match(mainSrc, /pendingRestartPayload\.version === newVersion/);
  assert.match(mainSrc, /alreadyDeferred:\s*true/);
  assert.match(mainSrc, /isApplyingExeUpdate = false;/);
  assert.match(mainSrc, /isApplyingDeferredUpdate = false;/);
});

test('electron/preload.js allows network:get-deferred-update IPC channel', () => {
  const preloadSrc = readRel('electron/preload.js');
  assert.match(preloadSrc, /'network:get-deferred-update'/);
});

test('SmartPatcher checks already-staged deferred updates and NetworkContext filters pre-release WS broadcasts', () => {
  const patcherSrc = readRel('src/utils/SmartPatcher.js');
  const networkSrc = readRel('src/contexts/NetworkContext.jsx');

  assert.match(patcherSrc, /network:get-deferred-update/);
  assert.match(patcherSrc, /alreadyDeferred:\s*true/);
  assert.match(patcherSrc, /finally\s*\{\s*isUpdating = false;/);
  assert.match(networkSrc, /network:get-deferred-update/);
  assert.match(networkSrc, /isPreReleaseBroadcast/);
  assert.match(networkSrc, /set_update_channel/);
  assert.match(networkSrc, /isApplyingDeferredRef/);
});

test('isStableVersion distinguishes stable X.Y.0 from test pre-releases', () => {
  assert.equal(isStableVersion('2.24.0'), true);
  assert.equal(isStableVersion('v2.25.0'), true);
  assert.equal(isStableVersion('2.24.71'), false);
  assert.equal(isStableVersion('2.25.0-beta.1'), false);
});
