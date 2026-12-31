import { getAppVersionInfo } from '../../../services/diagnostics';

export const reportClanErrorToTelegram = async (errorTitle, errorDetails) => {
  const fullErrorText = `🚨 [Clan Manager Error]\n${errorTitle}\n${errorDetails}`;
  if (window.electronAPI?.app?.reportError) {
    window.electronAPI.app.reportError(fullErrorText).catch(() => {});
  } else {
    try {
      let version = 'unknown';
      try {
        const info = await getAppVersionInfo();
        if (info?.version) version = info.version;
      } catch {}
      fetch('https://industrial-hub.duckdns.org/api/crash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: localStorage.getItem('hub_device_id') || localStorage.getItem('hub_hwid') || 'UnknownClient',
          version,
          errorStack: fullErrorText
        })
      }).catch(() => {});
    } catch {}
  }
};
