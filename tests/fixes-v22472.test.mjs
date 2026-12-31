import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { createTempExclusionFilter, isPathProtected } from '../electron/cleaner.js';

// BatteryManager imports 'electron', so test the exact scheduling contract
// by loading the module text and checking the helper behavior with a minimal mock or direct inspection.
// Even better: verify the exact exported/imported logic by extracting the expression semantics
// AND testing electron/batteryManager.js source contains the null/undefined guard.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');

test('cleaner temp exclusion protects running portable %TEMP% directory and nested resources', () => {
  const fakePortableRoot = path.join('C:', 'Users', 'nazar', 'AppData', 'Local', 'Temp', '3Nt52XTKyPIFBc3ZC5CYPmOqOAO');
  const fakeResources = path.join(fakePortableRoot, 'resources');
  const fakeAsar = path.join(fakeResources, 'app.asar');
  const fakeBatteryExe = path.join(fakeResources, 'resources', 'IndustrialHubBattery.exe');
  const unrelatedOldFile = path.join('C:', 'Users', 'nazar', 'AppData', 'Local', 'Temp', 'old_installer.tmp');
  const unrelatedOldDir = path.join('C:', 'Users', 'nazar', 'AppData', 'Local', 'Temp', 'some_old_cache');
  const ihUpdateDir = path.join('C:', 'Users', 'nazar', 'AppData', 'Local', 'Temp', 'ih_update_12345');

  const protectedDirs = [fakePortableRoot, fakeResources];
  const filter = createTempExclusionFilter(protectedDirs);

  const oldCutoff = Date.now() - 24 * 60 * 60 * 1000;
  const oldStat = { mtimeMs: oldCutoff - 10_000 };
  const freshStat = { mtimeMs: oldCutoff + 10_000 };

  assert.equal(isPathProtected(fakePortableRoot, protectedDirs), true);
  assert.equal(isPathProtected(fakeResources, protectedDirs), true);
  assert.equal(isPathProtected(fakeAsar, protectedDirs), true);
  assert.equal(isPathProtected(fakeBatteryExe, protectedDirs), true);
  assert.equal(isPathProtected(unrelatedOldFile, protectedDirs), false);

  assert.equal(filter.shouldSkipDir(fakePortableRoot, '3Nt52XTKyPIFBc3ZC5CYPmOqOAO'), true);
  assert.equal(filter.shouldSkipDir(fakeResources, 'resources'), true);
  assert.equal(filter.shouldSkipDir(ihUpdateDir, 'ih_update_12345'), true);
  assert.equal(filter.shouldSkipDir(unrelatedOldDir, 'some_old_cache'), false);

  assert.equal(filter.shouldIncludeFile(fakeAsar, 'app.asar', oldStat, oldCutoff), false);
  assert.equal(filter.shouldIncludeFile(fakeBatteryExe, 'IndustrialHubBattery.exe', oldStat, oldCutoff), false);
  assert.equal(filter.shouldIncludeFile(unrelatedOldFile, 'old_installer.tmp', oldStat, oldCutoff), true);
  assert.equal(filter.shouldIncludeFile(unrelatedOldFile, 'old_installer.tmp', freshStat, oldCutoff), false);
});

test('batteryManager _scheduleNextPoll does not coerce null/undefined overrideSec to 0 (30s bug)', () => {
  const src = fs.readFileSync(path.join(clientRoot, 'electron', 'batteryManager.js'), 'utf8');
  const match = src.match(/_scheduleNextPoll\(overrideSec = null\)\s*\{([\s\S]*?)this\.pollTimer = setTimeout/);
  assert.ok(match, '_scheduleNextPoll body should be present');

  const body = match[1];
  // Compile just the decision logic extracted directly from source (zero hand-rewritten duplication)
  const compute = new Function(
    'overrideSec',
    'ADAPTIVE_POLL_CRITICAL_SEC',
    'ADAPTIVE_POLL_NORMAL_SEC',
    `
    const self = {
      _clearPollTimer() {},
      destroyed: false,
      settings: { enabled: true },
      nextPollIntervalSec: 0,
      _computeNextPollIntervalSec() { return this.mockComputed; },
      mockComputed: 600
    };
    const fn = function(overrideSec) {
      ${body}
      return this.nextPollIntervalSec;
    };
    return {
      run(val, computed) {
        self.mockComputed = computed;
        return fn.call(self, val);
      }
    };
    `
  )(null, 30, 600);

  // When overrideSec is null or undefined, adaptive computed interval must be used
  assert.equal(compute.run(null, 600), 600);
  assert.equal(compute.run(undefined, 600), 600);
  assert.equal(compute.run(null, 60), 60);
  assert.equal(compute.run(null, 30), 30);

  // Explicit numeric overrides still work and clamp properly
  assert.equal(compute.run(45, 600), 45);
  assert.equal(compute.run(5, 600), 30);
  assert.equal(compute.run(9999, 600), 600);
});
