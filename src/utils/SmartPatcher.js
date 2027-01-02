const electron = window.electronAPI ? window.electronAPI : null;

import { getConfigKey } from '../services/store';
import { compareSemver, isStableVersion } from './semver';

let isUpdating = false;
let inFlightCheckPromise = null;
let isFirstCheck = true;
let deferredVersion = null;

const FETCH_TIMEOUT_MS = 6000;

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function resolveUpdateChannel() {
  let channel = getConfigKey('updateChannel');
  if (channel !== 'main' && channel !== 'test' && electron?.store?.get) {
    try {
      channel = await electron.store.get('updateChannel');
    } catch {}
  }
  return channel === 'test' ? 'test' : 'main';
}

export async function checkUpdates(addLog = () => {}, force = false, onServerVersion = null) {
  if (isUpdating) {
    if (!force) return null;
    if (inFlightCheckPromise) {
      try { await inFlightCheckPromise; } catch {}
    }
  }
  
  if (!electron) {
    console.warn("SmartPatcher: Not running in Electron, updates disabled.");
    addLog("Not running in Electron, updates disabled.");
    isFirstCheck = false;
    return null;
  }

  isUpdating = true;
  const runPromise = (async () => {
    addLog("Getting local app version...");
    let localVersion = '1.0.0';
    try {
      const versionInfo = await electron.ipcRenderer.invoke('diagnostics:getAppVersionInfo');
      if (versionInfo && versionInfo.version) {
        localVersion = versionInfo.version;
      }
      addLog(`Local version is ${localVersion}`);
    } catch (e) {
      addLog(`Failed to get local version: ${e.message}`);
      console.warn('SmartPatcher: failed to get local version', e);
    }

    const channel = await resolveUpdateChannel();
    addLog(`Update channel is set to: ${channel}`);

    let serverData = null;

    try {
      const repos = ['kozhaki-vik/industrial-hub', 'kozhaki-vik/industrial-hub-releases'];

      const pickPortableAsset = (release) => {
        if (!release || !release.tag_name) return null;
        const tagVersion = release.tag_name.replace(/^v/, '');
        // STRICTLY pick the standalone/portable executable for in-place auto-update.
        // NEVER select Setup or installer binaries for background in-place updates!
        const asset = release.assets
          ? release.assets.find(a => a.name.endsWith('.exe') && !a.name.toLowerCase().includes('setup') && !a.name.toLowerCase().includes('unins'))
          : null;
        if (tagVersion && asset && asset.browser_download_url) {
          return {
            version: tagVersion,
            clientUrl: asset.browser_download_url,
            isPreRelease: !!release.prerelease
          };
        }
        return null;
      };

      for (const repo of repos) {
        try {
          if (channel === 'main') {
            // Stable branch: first query /releases/latest so stable X.Y.0 is found even when >15 pre-releases exist above it
            try {
              const latestRes = await fetchWithTimeout(`https://api.github.com/repos/${repo}/releases/latest?t=${Date.now()}`, { cache: 'no-store' });
              if (latestRes.ok) {
                const rel = await latestRes.json();
                if (rel && !rel.draft && !rel.prerelease && isStableVersion(rel.tag_name)) {
                  const picked = pickPortableAsset(rel);
                  if (picked) {
                    serverData = picked;
                    addLog(`GitHub API (/releases/latest) success! Found stable version ${picked.version} from ${repo}`);
                    break;
                  }
                }
              } else {
                addLog(`GitHub API (${repo}/releases/latest) returned ${latestRes.status}`);
              }
            } catch (latestErr) {
              addLog(`GitHub /releases/latest failed for ${repo}: ${latestErr.message}`);
            }
          }

          const perPage = channel === 'main' ? 100 : 30;
          const ghApiUrl = `https://api.github.com/repos/${repo}/releases?per_page=${perPage}&t=${Date.now()}`;
          const ghRes = await fetchWithTimeout(ghApiUrl, { cache: 'no-store' });
          if (ghRes.ok) {
            let ghData = await ghRes.json();
            let candidateReleases = [];

            if (Array.isArray(ghData)) {
              const nonDrafts = ghData.filter(r => r && !r.draft);
              if (channel === 'main') {
                // Stable branch: ONLY stable (non-prerelease X.Y.0) releases are allowed. Never download test pre-releases.
                const stables = nonDrafts.filter(r => !r.prerelease && isStableVersion(r.tag_name));
                stables.sort((a, b) => compareSemver((b.tag_name || '').replace(/^v/, ''), (a.tag_name || '').replace(/^v/, '')));
                candidateReleases = stables;
              } else {
                // Test branch: accepts both stable and test (pre-release) releases, picking the highest version
                nonDrafts.sort((a, b) => compareSemver((b.tag_name || '').replace(/^v/, ''), (a.tag_name || '').replace(/^v/, '')));
                candidateReleases = nonDrafts;
              }
            }

            for (const release of candidateReleases) {
              const picked = pickPortableAsset(release);
              if (picked) {
                serverData = picked;
                addLog(`GitHub API success! Found version ${picked.version}${picked.isPreRelease ? ' (Pre-release)' : ''} from ${repo}`);
                break;
              }
            }

            if (serverData) break;
          } else {
            addLog(`GitHub API (${repo}) returned ${ghRes.status}`);
          }
        } catch (repoErr) {
          addLog(`GitHub check failed for ${repo}: ${repoErr.message}`);
        }
      }
    } catch (e) {
      addLog(`Update check loop failed: ${e.message}`);
    }

    if (!serverData) {
      addLog("Could not fetch version metadata from GitHub.");
      console.warn("SmartPatcher: Could not fetch version metadata from GitHub.");
      return null;
    }

    if (typeof onServerVersion === 'function' && serverData.version) {
      try { onServerVersion(serverData.version); } catch {}
    }

    addLog(`Local version = ${localVersion}, Server version = ${serverData.version}`);
    console.log(`SmartPatcher: Local version = ${localVersion}, Server version = ${serverData.version}`);

    if (import.meta.env.DEV && !force) {
      addLog('Development mode detected; skipping background auto-update.');
      return null;
    }

    const shouldUpdate = force || (serverData.version && compareSemver(serverData.version, localVersion) > 0);

    if (shouldUpdate) {
      if (!force) {
        let staged = null;
        try {
          staged = await electron.ipcRenderer.invoke('network:get-deferred-update');
        } catch {}
        const stagedVersion = staged?.version || deferredVersion;
        if (stagedVersion && compareSemver(stagedVersion, serverData.version) >= 0) {
          const isRustOpen = electron?.config?.isRustRunning ? await electron.config.isRustRunning() : false;
          if (isRustOpen) {
            addLog(`Update v${stagedVersion} is already downloaded and awaiting Rust exit; skipping re-download.`);
            return {
              success: true,
              updated: 0,
              total: 1,
              alreadyDeferred: true,
              requiresRestart: true,
              deferredRestart: true,
              restartPayload: { version: stagedVersion, ready: true }
            };
          }
          addLog(`Update v${stagedVersion} is already downloaded and Rust is closed; applying deferred update...`);
          const applied = await electron.ipcRenderer.invoke('network:apply-deferred-update');
          if (applied) {
            return { success: true, updated: 1, total: 1, requiresRestart: true };
          }
          deferredVersion = null;
        }
      }

      let applyImmediately = true;
      if (!force && electron?.config?.isRustRunning) {
        const isRustOpen = await electron.config.isRustRunning();
        if (isRustOpen) {
          applyImmediately = false;
          addLog("Rust is running. Update will be downloaded but not applied immediately.");
        }
      }
      
      if (force) {
        addLog(`[Force Update] Force reinstalling version ${serverData.version} (channel: ${channel})`);
      } else {
        addLog(`Versions differ! Will apply EXE auto-update from ${localVersion} to ${serverData.version}`);
      }
      console.log(`SmartPatcher: Updating from ${localVersion} to ${serverData.version} (force=${force})...`);
      
      const exeUrl = serverData.clientUrl;
      
      addLog(`Invoking network:apply-exe-update with ${exeUrl} (force=${force})...`);
      try {
        const result = await electron.ipcRenderer.invoke('network:apply-exe-update', exeUrl, serverData.version, applyImmediately, force);
        addLog(`Invoke returned: ${JSON.stringify(result)}`);
        console.log("SmartPatcher EXE Update Result:", result);
        if (result && result.success && result.deferredRestart) {
          deferredVersion = result.restartPayload?.version || serverData.version;
        }
        return result;
      } catch (err) {
        addLog(`Invoke threw error: ${err.message}`);
        return { success: false, error: err.message };
      }
    } else {
      addLog("Versions match, no update needed.");
    }

    return null;
  })();
  inFlightCheckPromise = runPromise;
  try {
    return await runPromise;
  } finally {
    isUpdating = false;
    isFirstCheck = false;
    if (inFlightCheckPromise === runPromise) {
      inFlightCheckPromise = null;
    }
  }
}
