import i18n from '../i18n';
import {
  isRustRunning,
  ensureOriginalGraphicsBackup,
  createGraphicsBackup
} from './configManager';

export const getFramePacingStatus = async (options = {}) => {
  if (!window.electronAPI?.framePacing?.getStatus) {
    return { rustFound: false, bannerMode: 'none' };
  }
  return await window.electronAPI.framePacing.getStatus(options);
};

export const applyFramePacingLimit = async ({
  targetFps,
  displayId,
  isCustom = false,
  backupLabel
} = {}) => {
  if (!window.electronAPI?.framePacing?.apply) {
    return { success: false, error: 'unavailable' };
  }

  if (await isRustRunning()) {
    return { success: false, error: 'rust_running' };
  }

  await ensureOriginalGraphicsBackup();
  await createGraphicsBackup(
    backupLabel || i18n.t('fp_backup_before_apply', 'Авто-бэкап перед лимитом FPS')
  );

  return await window.electronAPI.framePacing.apply({
    targetFps,
    displayId,
    isCustom
  });
};

export const revertFramePacingLimit = async (backupLabel) => {
  if (!window.electronAPI?.framePacing?.revert) {
    return { success: false, error: 'unavailable' };
  }

  if (await isRustRunning()) {
    return { success: false, error: 'rust_running' };
  }

  await ensureOriginalGraphicsBackup();
  await createGraphicsBackup(
    backupLabel || i18n.t('fp_backup_before_revert', 'Авто-бэкап перед откатом лимита FPS')
  );

  return await window.electronAPI.framePacing.revert();
};

export const dismissFramePacingBanner = async (mode = 'optimize', dismissed = true) => {
  if (!window.electronAPI?.framePacing?.setDismissed) {
    return { success: false, error: 'unavailable' };
  }
  return await window.electronAPI.framePacing.setDismissed({ mode, dismissed });
};

export const selectFramePacingDisplay = async (displayId) => {
  if (!window.electronAPI?.framePacing?.setDisplay) {
    return { success: false, error: 'unavailable' };
  }
  return await window.electronAPI.framePacing.setDisplay(displayId);
};
