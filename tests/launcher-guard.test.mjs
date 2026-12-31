import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findVerifiedForwardingTarget, findLatestSafeInstalledExeSync } from '../electron/launcherGuard.js';

const APP_VERSION_DIR_RE = /^app-\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/;

function compareSemver(a, b) {
  const pa = a.split('-')[0].split('.').map(Number);
  const pb = b.split('-')[0].split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  }
  return 0;
}

function makeTempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ih-launcher-test-'));
}

test('rejects unsigned newer app-* and falls back to signed version', async () => {
  const root = makeTempRoot();
  try {
    const badDir = path.join(root, 'app-9.9.9');
    const goodDir = path.join(root, 'app-2.25.0');
    fs.mkdirSync(badDir);
    fs.mkdirSync(goodDir);
    const badExe = path.join(badDir, 'Industrial Hub.exe');
    const goodExe = path.join(goodDir, 'Industrial Hub.exe');
    fs.writeFileSync(badExe, 'unsigned');
    fs.writeFileSync(goodExe, 'signed');

    const verified = [];
    const target = await findVerifiedForwardingTarget({
      rootDir: root,
      currentVersion: '2.24.64',
      appVersionDirRe: APP_VERSION_DIR_RE,
      compareSemverFn: compareSemver,
      verifySignatureFn: async (exe) => {
        verified.push(path.basename(path.dirname(exe)));
        return exe === fs.realpathSync(goodExe);
      },
      logger: { warn() {} }
    });

    assert.ok(target);
    assert.equal(target.version, '2.25.0');
    assert.equal(target.exePath, fs.realpathSync(goodExe));
    assert.deepEqual(verified, ['app-9.9.9', 'app-2.25.0']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('ignores non-matching app-* directory names', async () => {
  const root = makeTempRoot();
  try {
    const evilDir = path.join(root, 'app-evil');
    fs.mkdirSync(evilDir);
    fs.writeFileSync(path.join(evilDir, 'Industrial Hub.exe'), 'payload');

    let called = false;
    const target = await findVerifiedForwardingTarget({
      rootDir: root,
      currentVersion: '2.24.64',
      appVersionDirRe: APP_VERSION_DIR_RE,
      compareSemverFn: compareSemver,
      verifySignatureFn: async () => {
        called = true;
        return true;
      },
      logger: { warn() {} }
    });

    assert.equal(target, null);
    assert.equal(called, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('rejects symlink/junction directories and executables escaping rootDir', async () => {
  const root = makeTempRoot();
  const outside = makeTempRoot();
  try {
    const outsideExe = path.join(outside, 'Industrial Hub.exe');
    fs.writeFileSync(outsideExe, 'outside');

    const realVerDir = path.join(root, 'app-3.0.0');
    fs.mkdirSync(realVerDir);
    fs.writeFileSync(path.join(realVerDir, 'Industrial Hub.exe'), 'fake-placeholder');

    const mockFs = {
      ...fs,
      existsSync: (p) => fs.existsSync(p),
      readdirSync: (p) => ['app-4.0.0', 'app-3.0.0'],
      lstatSync: (p) => {
        if (p.endsWith('app-4.0.0')) {
          return { isSymbolicLink: () => true, isDirectory: () => true, isFile: () => false };
        }
        return fs.lstatSync(p);
      },
      realpathSync: (p) => {
        if (p.endsWith(path.join('app-3.0.0', 'Industrial Hub.exe'))) {
          return outsideExe;
        }
        return fs.realpathSync(p);
      }
    };

    const target = await findVerifiedForwardingTarget({
      rootDir: root,
      currentVersion: '2.24.64',
      appVersionDirRe: APP_VERSION_DIR_RE,
      compareSemverFn: compareSemver,
      verifySignatureFn: async () => true,
      fsMod: mockFs,
      logger: { warn() {} }
    });
    assert.equal(target, null);

    const syncTarget = findLatestSafeInstalledExeSync({
      rootDir: root,
      appVersionDirRe: APP_VERSION_DIR_RE,
      compareSemverFn: compareSemver,
      fsMod: mockFs
    });
    assert.equal(syncTarget, null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});
