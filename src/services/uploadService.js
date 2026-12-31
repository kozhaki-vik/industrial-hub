/**
 * Industrial Hub - Upload Service
 * Manages direct user image uploads to the server for clan manager panels (Ads, Recruitment, etc.)
 * Strictly enforces 2 MB max file size and 1-image-per-slot constraint.
 */

import { hydrateClanSecret } from './clanSecret';
import { getConfigKey } from './store';

const UPLOAD_API_BASE = 'https://industrial-hub.duckdns.org';

async function getAuthCredentials() {
  const clanSecret = await hydrateClanSecret();
  let deviceId = localStorage.getItem('hub_device_id') || localStorage.getItem('hub_hwid') || '';

  if (window?.electronAPI?.ipcRenderer) {
    try {
      const liveId = await window.electronAPI.ipcRenderer
        .invoke('network:get-device-id')
        .catch(() => window.electronAPI.ipcRenderer.invoke('network:get-hwid'));
      if (liveId) {
        deviceId = liveId;
      }
    } catch {}
  }

  let shouldRequireDevKey = false;
  if (getConfigKey('devAdminModeEnabled') === true && window?.electronAPI?.dev?.hasKey) {
    try {
      const has = await window.electronAPI.dev.hasKey();
      shouldRequireDevKey = Boolean(has === true || has?.hasKey);
    } catch {}
  }

  return { clanSecret, deviceId, shouldRequireDevKey };
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Не удалось прочитать файл для загрузки'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Uploads an image file to the Industrial Hub Server.
 * 
 * @param {File|Blob} file Image file (PNG, JPG, WebP, GIF)
 * @param {string} slot Slot identifier, e.g. 'ads' or 'recruitment'
 * @param {string} guildId Discord Guild ID
 * @returns {Promise<{ success: boolean, url?: string, fileName?: string, error?: string }>}
 */
export async function uploadBanner(file, slot = 'ads', guildId) {
  if (!file) {
    return { success: false, error: 'Файл не выбран' };
  }

  // 2 MB strict limit check
  const MAX_BYTES = 2 * 1024 * 1024;
  if (file.size > MAX_BYTES) {
    return { 
      success: false, 
      error: `Размер файла ${(file.size / (1024 * 1024)).toFixed(2)} МБ превышает допустимый лимит 2 МБ` 
    };
  }

  if (!guildId) {
    return { success: false, error: 'Сервер Discord не привязан или не выбран' };
  }

  const normalizedGuildId = String(guildId).trim();
  const normalizedSlot = String(slot).trim().toLowerCase();
  const { clanSecret, deviceId, shouldRequireDevKey } = await getAuthCredentials();

  const query = new URLSearchParams({
    guildId: normalizedGuildId,
    slot: normalizedSlot
  });

  // Prefer main-process proxy in Electron so DEV_MASTER_KEY never leaves main process
  if (window?.electronAPI?.dev?.adminFetch) {
    try {
      const bodyBase64 = await blobToBase64(file);
      const res = await window.electronAPI.dev.adminFetch({
        method: 'POST',
        path: `/api/upload/banner?${query.toString()}`,
        requireDevKey: shouldRequireDevKey,
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-Guild-Id': normalizedGuildId,
          'X-Slot': normalizedSlot,
          'X-Clan-Secret': clanSecret
        },
        bodyBase64,
        timeoutMs: 25000
      });

      const data = res?.data;
      if (!res?.ok || !data?.success) {
        return {
          success: false,
          error: data?.error || res?.error || `Ошибка сервера (${res?.status || 0})`
        };
      }

      return {
        success: true,
        url: data.url,
        fileName: data.fileName,
        size: data.size,
        slot: data.slot
      };
    } catch (err) {
      console.error('[UploadService] Upload via IPC failed:', err);
      return {
        success: false,
        error: err.message || 'Ошибка сети при обращении к серверу загрузки'
      };
    }
  }

  const url = `${UPLOAD_API_BASE}/api/upload/banner?${query.toString()}`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'X-Guild-Id': normalizedGuildId,
        'X-Slot': normalizedSlot,
        'X-Clan-Secret': clanSecret,
        'X-Device-Id': deviceId
      },
      body: file
    });

    const data = await response.json();
    if (!response.ok || !data.success) {
      return { 
        success: false, 
        error: data?.error || `Ошибка сервера (${response.status})` 
      };
    }

    return {
      success: true,
      url: data.url,
      fileName: data.fileName,
      size: data.size,
      slot: data.slot
    };
  } catch (err) {
    console.error('[UploadService] Upload failed:', err);
    return { 
      success: false, 
      error: err.message || 'Ошибка сети при обращении к серверу загрузки' 
    };
  }
}

/**
 * Removes the uploaded banner file for a given slot from the server disk.
 * 
 * @param {string} slot Slot identifier
 * @param {string} guildId Discord Guild ID
 * @returns {Promise<{ success: boolean, deletedCount?: number, error?: string }>}
 */
export async function deleteBanner(slot = 'ads', guildId) {
  if (!guildId) {
    return { success: false, error: 'Сервер Discord не выбран' };
  }

  const normalizedGuildId = String(guildId).trim();
  const normalizedSlot = String(slot).trim().toLowerCase();
  const { clanSecret, deviceId, shouldRequireDevKey } = await getAuthCredentials();

  const query = new URLSearchParams({
    guildId: normalizedGuildId,
    slot: normalizedSlot
  });

  if (window?.electronAPI?.dev?.adminFetch) {
    try {
      const res = await window.electronAPI.dev.adminFetch({
        method: 'DELETE',
        path: `/api/upload/banner?${query.toString()}`,
        requireDevKey: shouldRequireDevKey,
        headers: {
          'X-Guild-Id': normalizedGuildId,
          'X-Slot': normalizedSlot,
          'X-Clan-Secret': clanSecret
        },
        timeoutMs: 15000
      });
      if (res?.data && typeof res.data === 'object') {
        return res.data;
      }
      return {
        success: Boolean(res?.ok),
        error: res?.error || undefined
      };
    } catch (err) {
      console.error('[UploadService] Delete via IPC failed:', err);
      return { success: false, error: err.message };
    }
  }

  const url = `${UPLOAD_API_BASE}/api/upload/banner?${query.toString()}`;

  try {
    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        'X-Guild-Id': normalizedGuildId,
        'X-Slot': normalizedSlot,
        'X-Clan-Secret': clanSecret,
        'X-Device-Id': deviceId
      }
    });

    const data = await response.json();
    return data;
  } catch (err) {
    console.error('[UploadService] Delete failed:', err);
    return { success: false, error: err.message };
  }
}
