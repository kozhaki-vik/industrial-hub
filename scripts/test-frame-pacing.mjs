import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  calculateRecommendedFpsLimit,
  parseClientCfgFrameSettings,
  patchClientCfgFpsLimit,
  parseSteamAcfManifest,
  parseSteamLaunchOptionsFpsLimit,
  detectRustEngine,
  analyzeFramePacing
} from '../electron/framePacing.js';

function createTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFileEnsure(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function runRecommendedTests() {
  const cases = [
    [60, 58],
    [75, 72],
    [100, 97],
    [120, 116],
    [144, 140],
    [165, 160],
    [180, 175],
    [240, 233],
    [360, 350]
  ];
  for (const [hz, expected] of cases) {
    assert.equal(
      calculateRecommendedFpsLimit(hz),
      expected,
      `Expected ${hz} Hz -> ${expected} FPS`
    );
  }
  assert.equal(calculateRecommendedFpsLimit(0), null);
  assert.equal(calculateRecommendedFpsLimit(-10), null);
  assert.equal(calculateRecommendedFpsLimit(Number.NaN), null);
  assert.equal(calculateRecommendedFpsLimit(29), null);
  console.log('PASS: calculateRecommendedFpsLimit');
}

function runCfgParsingAndPatchingTests() {
  // Missing key
  assert.deepEqual(parseClientCfgFrameSettings('graphics.drawdistance "2000"\n'), {
    fpsLimit: null,
    fpsLimitRaw: null,
    vsyncEnabled: false
  });

  // Zero / uncapped
  assert.deepEqual(parseClientCfgFrameSettings('fps.limit "0"\n'), {
    fpsLimit: 0,
    fpsLimitRaw: '0',
    vsyncEnabled: false
  });

  // Unquoted numeric & duplicate lines (last wins) + comment ignored
  assert.deepEqual(
    parseClientCfgFrameSettings(
      'fps.limit 120\n// fps.limit 99\nfps.limit 240\ngraphics.vsync "True"\n'
    ),
    {
      fpsLimit: 240,
      fpsLimitRaw: '240',
      vsyncEnabled: true
    }
  );

  // Duplicate cleanup + CRLF preservation
  const crlfSource = 'a "1"\r\nfps.limit "120"\r\nb "2"\r\nfps.limit 240\r\n';
  const crlfPatched = patchClientCfgFpsLimit(crlfSource, 160);
  assert.equal(crlfPatched, 'a "1"\r\nb "2"\r\nfps.limit "160"\r\n');

  // Append when absent
  const appended = patchClientCfgFpsLimit('graphics.drawdistance "1500"\n', 160);
  assert.equal(appended, 'graphics.drawdistance "1500"\nfps.limit "160"\n');

  // Clean removal when reverting to null
  const removed = patchClientCfgFpsLimit('a "1"\nfps.limit "160"\nb "2"\n', null);
  assert.equal(removed, 'a "1"\nb "2"\n');

  // Exact restore to 240 or 0
  assert.equal(patchClientCfgFpsLimit('fps.limit "160"\n', 240), 'fps.limit "240"\n');
  assert.equal(patchClientCfgFpsLimit('fps.limit "160"\n', 0), 'fps.limit "0"\n');

  // Out-of-range throws
  assert.throws(() => patchClientCfgFpsLimit('', -1), RangeError);

  console.log('PASS: parseClientCfgFrameSettings & patchClientCfgFpsLimit');
}

function runManifestParserTests() {
  const sampleAcf = `"AppState"
{
\t"appid"\t\t"252490"
\t"name"\t\t"Rust"
\t"installdir"\t\t"Rust"
\t"UserConfig"
\t{
\t\t"language"\t\t"russian"
\t\t"BetaKey"\t\t"new-engine"
\t}
\t"MountedConfig"
\t{
\t\t"BetaKey"\t\t"public"
\t}
}
`;
  assert.deepEqual(parseSteamAcfManifest(sampleAcf), {
    appId: '252490',
    name: 'Rust',
    installDir: 'Rust',
    betaKey: 'new-engine'
  });
  console.log('PASS: parseSteamAcfManifest');
}

function createMockSteam({ appId = '252490', installDir = 'Rust', betaKey = null, cfg = '', files = {}, dirs = [], launchOptions = null }) {
  const root = createTempDir('ih-fp-test-');
  const steamapps = path.join(root, 'steamapps');
  const rustPath = path.join(steamapps, 'common', installDir);
  fs.mkdirSync(rustPath, { recursive: true });

  const userCfgBlock = betaKey ? `\n\t"UserConfig"\n\t{\n\t\t"BetaKey"\t\t"${betaKey}"\n\t}` : '';
  writeFileEnsure(
    path.join(steamapps, `appmanifest_${appId}.acf`),
    `"AppState"\n{\n\t"appid"\t\t"${appId}"\n\t"name"\t\t"Rust"\n\t"installdir"\t\t"${installDir}"${userCfgBlock}\n}\n`
  );

  for (const d of dirs) {
    fs.mkdirSync(path.join(rustPath, d), { recursive: true });
  }
  for (const [rel, content] of Object.entries(files)) {
    writeFileEnsure(path.join(rustPath, rel), content);
  }
  if (cfg !== null) {
    writeFileEnsure(path.join(rustPath, 'cfg', 'client.cfg'), cfg);
  }
  if (launchOptions !== null) {
    writeFileEnsure(
      path.join(root, 'userdata', '12345', 'config', 'localconfig.vdf'),
      `"UserLocalConfigStore"\n{\n\t"Software"\n\t{\n\t\t"Valve"\n\t\t{\n\t\t\t"Steam"\n\t\t\t{\n\t\t\t\t"apps"\n\t\t\t\t{\n\t\t\t\t\t"${appId}"\n\t\t\t\t\t{\n\t\t\t\t\t\t"LaunchOptions"\t\t"${launchOptions}"\n\t\t\t\t\t}\n\t\t\t\t}\n\t\t\t}\n\t\t}\n\t}\n}\n`
    );
  }

  return { root, rustPath };
}

function runMockIntegrationTests() {
  const displays165 = [{ id: 1, size: { width: 1920, height: 1080 }, scaleFactor: 1, displayFrequency: 165 }];
  const temps = [];
  const track = (mock) => {
    temps.push(mock.root);
    return mock;
  };

  try {
    // 1. Legacy Unity -> engine legacy, bannerMode none
    {
      const { root, rustPath } = track(createMockSteam({
        files: { 'UnityPlayer.dll': 'stub' },
        dirs: ['RustClient_Data'],
        cfg: 'fps.limit "0"\n'
      }));
      const res = analyzeFramePacing({ rustPath, displays: displays165, primaryDisplayId: 1, steamPath: root });
      assert.equal(res.engineInfo.engine, 'legacy');
      assert.equal(res.hasProblem, false);
      assert.equal(res.bannerMode, 'none');
      console.log('PASS: Legacy Unity mock');
    }

    // 2. Legacy Unity WITH vulkan-1.dll (false positive guard) -> still legacy
    {
      const { root, rustPath } = track(createMockSteam({
        files: { 'UnityPlayer.dll': 'stub', 'vulkan-1.dll': 'stub' },
        dirs: ['RustClient_Data'],
        cfg: 'fps.limit "0"\n'
      }));
      const res = analyzeFramePacing({ rustPath, displays: displays165, primaryDisplayId: 1, steamPath: root });
      assert.equal(res.engineInfo.engine, 'legacy');
      assert.equal(res.bannerMode, 'none');
      console.log('PASS: Legacy Unity + vulkan-1.dll guard');
    }

    // 3. New engine via appmanifest_252490.acf BetaKey + 165 Hz + fps.limit "0"
    {
      const { root, rustPath } = track(createMockSteam({
        betaKey: 'new-engine',
        files: { 'UnityPlayer.dll': 'stub' },
        cfg: 'fps.limit "0"\n'
      }));
      const res = analyzeFramePacing({ rustPath, displays: displays165, primaryDisplayId: 1, steamPath: root });
      assert.equal(res.engineInfo.engine, 'new');
      assert.equal(res.engineInfo.source, 'steam_manifest');
      assert.equal(res.recommendedFpsLimit, 160);
      assert.equal(res.hasProblem, true);
      assert.equal(res.bannerMode, 'optimize');
      console.log('PASS: New engine via appmanifest_252490.acf');
    }

    // 4. Staging branch appmanifest_700580.acf BetaKey = new-engine
    {
      const { root, rustPath } = track(createMockSteam({
        appId: '700580',
        installDir: 'RustStaging',
        betaKey: 'new-engine',
        cfg: 'fps.limit "0"\n'
      }));
      const res = analyzeFramePacing({ rustPath, displays: displays165, primaryDisplayId: 1, steamPath: root });
      assert.equal(res.engineInfo.engine, 'new');
      assert.equal(res.engineInfo.appId, '700580');
      assert.equal(res.bannerMode, 'optimize');
      console.log('PASS: Staging branch appmanifest_700580.acf');
    }

    // 5. Future main release (no BetaKey, no UnityPlayer.dll, vulkan-1.dll + Ferrite log)
    {
      const { root, rustPath } = track(createMockSteam({
        files: {
          'vulkan-1.dll': 'stub',
          'Logs/output.log': '[Init] Starting Ferrite renderer on Vulkan backend\n'
        },
        cfg: 'graphics.drawdistance "2000"\n'
      }));
      const res = analyzeFramePacing({ rustPath, displays: displays165, primaryDisplayId: 1, steamPath: root });
      assert.equal(res.engineInfo.engine, 'new');
      assert.equal(res.engineInfo.source, 'file_markers');
      assert.equal(res.currentFpsLimit, null);
      assert.equal(res.bannerMode, 'optimize');
      console.log('PASS: Future main release file/log markers');
    }

    // 6. Already capped below Hz -> optimal, banner none
    {
      const { root, rustPath } = track(createMockSteam({
        betaKey: 'new-engine',
        cfg: 'fps.limit "160"\n'
      }));
      const res = analyzeFramePacing({ rustPath, displays: displays165, primaryDisplayId: 1, steamPath: root });
      assert.equal(res.isOptimizedNow, true);
      assert.equal(res.hasProblem, false);
      assert.equal(res.bannerMode, 'none');
      console.log('PASS: Already capped below Hz');
    }

    // 7. V-Sync enabled -> no optimize banner
    {
      const { root, rustPath } = track(createMockSteam({
        betaKey: 'new-engine',
        cfg: 'fps.limit "0"\ngraphics.vsync "True"\n'
      }));
      const res = analyzeFramePacing({ rustPath, displays: displays165, primaryDisplayId: 1, steamPath: root });
      assert.equal(res.vsyncEnabled, true);
      assert.equal(res.hasProblem, false);
      assert.equal(res.bannerMode, 'none');
      console.log('PASS: V-Sync enabled suppresses optimize banner');
    }

    // 8. Steam localconfig.vdf LaunchOptions override detection
    {
      const { root, rustPath } = track(createMockSteam({
        betaKey: 'new-engine',
        cfg: 'fps.limit "160"\n',
        launchOptions: '-window-mode exclusive +fps.limit 0'
      }));
      const override = parseSteamLaunchOptionsFpsLimit(root, '252490');
      assert.deepEqual(override, { detected: true, value: 0, raw: '+fps.limit 0' });
      const res = analyzeFramePacing({ rustPath, displays: displays165, primaryDisplayId: 1, steamPath: root });
      assert.equal(res.steamLaunchOverride.detected, true);
      assert.equal(res.effectiveFpsLimit, 0);
      assert.equal(res.hasProblem, true);
      assert.equal(res.bannerMode, 'optimize');
      console.log('PASS: Steam LaunchOptions override detection');
    }

    // 9. Full lifecycle: detect -> apply 160 -> adjust 158 (keep previous=240) -> switch legacy -> revert -> restored
    {
      const { root, rustPath } = track(createMockSteam({
        betaKey: 'new-engine',
        cfg: 'graphics.drawdistance "2000"\nfps.limit "240"\n'
      }));
      const cfgPath = path.join(rustPath, 'cfg', 'client.cfg');
      const acfPath = path.join(root, 'steamapps', 'appmanifest_252490.acf');

      // Step 9a: detect problem (240 >= 165)
      let status = analyzeFramePacing({ rustPath, displays: displays165, primaryDisplayId: 1, steamPath: root });
      assert.equal(status.hasProblem, true);
      assert.equal(status.bannerMode, 'optimize');

      // Step 9b: apply 160
      let cfgText = fs.readFileSync(cfgPath, 'utf8');
      const initialCfg = parseClientCfgFrameSettings(cfgText);
      let state = {
        enabled: true,
        appliedFpsLimit: 160,
        previousFpsLimit: initialCfg.fpsLimit,
        displayId: '1',
        isCustom: false,
        dismissed: false,
        revertDismissed: false
      };
      fs.writeFileSync(cfgPath, patchClientCfgFpsLimit(cfgText, 160), 'utf8');
      const afterApply = fs.readFileSync(cfgPath, 'utf8');
      assert.equal(afterApply, 'graphics.drawdistance "2000"\nfps.limit "160"\n');

      // Step 9c: adjust to 158 while already enabled -> preserve previousFpsLimit (240)
      state = {
        ...state,
        appliedFpsLimit: 158,
        previousFpsLimit: state.enabled ? state.previousFpsLimit : parseClientCfgFrameSettings(afterApply).fpsLimit,
        isCustom: true
      };
      fs.writeFileSync(cfgPath, patchClientCfgFpsLimit(afterApply, 158), 'utf8');
      assert.equal(state.previousFpsLimit, 240);

      // Step 9d: switch mock install back to legacy Unity
      fs.writeFileSync(
        acfPath,
        `"AppState"\n{\n\t"appid"\t\t"252490"\n\t"name"\t\t"Rust"\n\t"installdir"\t\t"Rust"\n}\n`,
        'utf8'
      );
      writeFileEnsure(path.join(rustPath, 'UnityPlayer.dll'), 'stub');
      status = analyzeFramePacing({ rustPath, displays: displays165, primaryDisplayId: 1, savedState: state, steamPath: root });
      assert.equal(status.engineInfo.engine, 'legacy');
      assert.equal(status.needsRevert, true);
      assert.equal(status.bannerMode, 'revert');

      // Step 9e: dismissed revert banner suppresses UI
      const dismissedRevert = analyzeFramePacing({
        rustPath,
        displays: displays165,
        primaryDisplayId: 1,
        savedState: { ...state, revertDismissed: true },
        steamPath: root
      });
      assert.equal(dismissedRevert.bannerMode, 'none');

      // Step 9f: revert restores exact previousFpsLimit (240)
      const currentAfterSwitch = fs.readFileSync(cfgPath, 'utf8');
      fs.writeFileSync(cfgPath, patchClientCfgFpsLimit(currentAfterSwitch, state.previousFpsLimit), 'utf8');
      assert.equal(fs.readFileSync(cfgPath, 'utf8'), 'graphics.drawdistance "2000"\nfps.limit "240"\n');
      state = {
        enabled: false,
        appliedFpsLimit: null,
        previousFpsLimit: null,
        isCustom: false,
        dismissed: false,
        revertDismissed: false,
        displayId: '1'
      };
      status = analyzeFramePacing({ rustPath, displays: displays165, primaryDisplayId: 1, savedState: state, steamPath: root });
      assert.equal(status.needsRevert, false);
      assert.equal(status.bannerMode, 'none');
      console.log('PASS: Full lifecycle (detect -> apply -> adjust -> switch legacy -> revert)');
    }

    // 10. Dismissed optimize banner suppresses UI
    {
      const { root, rustPath } = track(createMockSteam({
        betaKey: 'new-engine',
        cfg: 'fps.limit "0"\n'
      }));
      const res = analyzeFramePacing({
        rustPath,
        displays: displays165,
        primaryDisplayId: 1,
        savedState: { dismissed: true },
        steamPath: root
      });
      assert.equal(res.hasProblem, true);
      assert.equal(res.bannerMode, 'none');
      console.log('PASS: Dismissed optimize banner suppression');
    }
  } finally {
    for (const dir of temps) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

function findRealRustPathReadOnly() {
  if (process.platform !== 'win32') return null;
  try {
    const out = childProcess.execFileSync(
      'reg.exe',
      ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'],
      { encoding: 'utf8', windowsHide: true }
    );
    const match = out.match(/SteamPath\s+REG_SZ\s+(.*)/i);
    if (!match || !match[1]) return null;
    const steamPath = match[1].trim().replace(/\//g, '\\');
    const candidate = path.join(steamPath, 'steamapps', 'common', 'Rust');
    if (fs.existsSync(candidate)) return { steamPath, rustPath: candidate };

    const vdfPath = path.join(steamPath, 'steamapps', 'libraryfolders.vdf');
    if (!fs.existsSync(vdfPath)) return null;
    const vdfContent = fs.readFileSync(vdfPath, 'utf8');
    const re = /"path"\s+"([^"]+)"/g;
    let m;
    while ((m = re.exec(vdfContent)) !== null) {
      const lib = m[1].replace(/\\\\/g, '\\');
      const alt = path.join(lib, 'steamapps', 'common', 'Rust');
      if (fs.existsSync(alt)) return { steamPath, rustPath: alt };
    }
    return null;
  } catch {
    return null;
  }
}

function runReadOnlyLiveCheck() {
  const real = findRealRustPathReadOnly();
  if (!real) {
    console.log('SKIP: Real Rust installation not found via registry');
    return;
  }
  const engine = detectRustEngine(real.rustPath);
  const analysis = analyzeFramePacing({
    rustPath: real.rustPath,
    displays: [{ id: 1, size: { width: 1920, height: 1080 }, scaleFactor: 1, displayFrequency: 165 }],
    primaryDisplayId: 1,
    steamPath: real.steamPath
  });
  console.log('LIVE READ-ONLY CHECK:', JSON.stringify({
    rustPath: real.rustPath,
    engine: engine.engine,
    source: engine.source,
    branch: engine.branch,
    appId: engine.appId,
    markers: engine.markers,
    currentFpsLimit: analysis.currentFpsLimit,
    vsyncEnabled: analysis.vsyncEnabled,
    steamLaunchOverride: analysis.steamLaunchOverride,
    bannerMode: analysis.bannerMode
  }, null, 2));
}

runRecommendedTests();
runCfgParsingAndPatchingTests();
runManifestParserTests();
runMockIntegrationTests();
runReadOnlyLiveCheck();
console.log('ALL FRAME PACING TESTS PASSED');
