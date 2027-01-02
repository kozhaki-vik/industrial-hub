import { useCallback } from 'react';
import { setConfigKey } from '../../../services/store';
import { getCachedClanSecret } from '../../../services/clanSecret';
import { scrollToAndHighlight } from '../../../utils/formValidation';
import { showConfirm } from '../../../components/ConfirmModal';

export function useClanConfigSync({
  t,
  ws,
  wsStatus,
  config,
  setConfig,
  setGuildId,
  guildIdRef,
  setStatus,
  setLoadingConfig,
  setSaveStatus,
  setError,
  setRosterData,
  setStatsData,
  setDynamicVoiceData,
  setApplicationsData,
  setClanWarnings,
  setDiscordInfo,
  setIsGuildDropdownOpen,
  setDevShowServerGrid,
  setLoadingDevGuilds,
  setShowSetupWizard,
  setAutoSetupModalData,
  setIsResetting,
  resetSections,
  linkCode,
  lastLinkAttempt,
  setLastLinkAttempt,
  inviteStatus,
  setInviteStatus,
  inviteDetails,
  setInviteDetails,
  creatingInvite,
  setCreatingInvite,
  setCheckingInvite,
  recruitmentInviteStatus,
  setRecruitmentInviteStatus,
  recruitmentInviteDetails,
  setRecruitmentInviteDetails,
  creatingRecruitmentInvite,
  setCreatingRecruitmentInvite,
  setCheckingRecruitmentInvite,
  isDevAdminActive,
  isDevAuthenticated,
  activeDevGuildIdRef,
  hasPromptedRef,
  latestConfigRef,
  saveTimerRef,
  lastSaveTimeRef,
  lastSaveDispatchTimeRef,
  lastLocalEditTimeRef,
  pendingConfigRef,
  lastSavedConfigRef,
  lastVerifiedLinkRef,
  lastVerifiedRecruitmentLinkRef,
  saveStatus,
  addLog,
  isReadOnlyRef
}) {
  const fetchConfig = useCallback((overrideGuildId) => {
    if (!ws || wsStatus !== 'online') {
      setError(t('clan_connecting') || 'Подключение к серверу...');
      setLoadingConfig(false);
      return;
    }
    const targetGid = overrideGuildId || (isDevAdminActive ? activeDevGuildIdRef.current : undefined);
    setLoadingConfig(true);
    setError(null);
    addLog('Fetching config via proxy');
    const clanSecret = getCachedClanSecret() || undefined;
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'get_config',
      clan_secret: clanSecret,
      targetGuildId: targetGid,
      payload: { action: 'get_config' }
    }));
  }, [ws, wsStatus, isDevAdminActive, activeDevGuildIdRef, setError, setLoadingConfig, addLog, t]);

  const fetchDiscordInfo = useCallback((overrideGuildId) => {
    if (!ws || wsStatus !== 'online') return;
    const targetGid = overrideGuildId || (isDevAdminActive ? activeDevGuildIdRef.current : undefined);
    const clanSecret = getCachedClanSecret() || undefined;
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'get_discord_info',
      clan_secret: clanSecret,
      targetGuildId: targetGid,
      payload: { action: 'get_discord_info' }
    }));
  }, [ws, wsStatus, isDevAdminActive, activeDevGuildIdRef]);

  const flushSave = useCallback(() => {
    if (isReadOnlyRef?.current) return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const cfgToSend = pendingConfigRef.current || latestConfigRef.current;
    if (!cfgToSend || !ws || wsStatus !== 'online') {
      if (saveStatus === 'saving') setSaveStatus(null);
      return;
    }

    if (lastSavedConfigRef.current && JSON.stringify(cfgToSend) === JSON.stringify(lastSavedConfigRef.current)) {
      pendingConfigRef.current = null;
      if (saveStatus === 'saving') {
        setSaveStatus('success');
        setTimeout(() => setSaveStatus(null), 2500);
      }
      return;
    }

    pendingConfigRef.current = null;
    const nowTime = Date.now();
    lastSaveTimeRef.current = nowTime;
    lastSaveDispatchTimeRef.current = nowTime;
    setSaveStatus('saving');

    const clanSecret = getCachedClanSecret() || undefined;
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'update_config',
      clan_secret: clanSecret,
      targetGuildId: (isDevAdminActive && activeDevGuildIdRef.current) ? activeDevGuildIdRef.current : undefined,
      payload: {
        action: 'update_config',
        updates: cfgToSend
      }
    }));
    addLog('Auto-saving config (batched)...');
  }, [ws, wsStatus, saveStatus, setSaveStatus, isDevAdminActive, activeDevGuildIdRef, saveTimerRef, pendingConfigRef, latestConfigRef, lastSavedConfigRef, lastSaveTimeRef, lastSaveDispatchTimeRef, addLog, isReadOnlyRef]);

  const queueAutoSave = useCallback((newConfig, immediate = false) => {
    if (isReadOnlyRef?.current) return;
    lastLocalEditTimeRef.current = Date.now();
    setConfig(newConfig);
    latestConfigRef.current = newConfig;
    pendingConfigRef.current = newConfig;
    setSaveStatus('saving');

    const now = Date.now();
    const timeSinceLastSave = now - lastSaveTimeRef.current;

    if (immediate) {
      if (timeSinceLastSave >= 600) {
        flushSave();
      } else {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        const delay = Math.max(50, 350 - timeSinceLastSave);
        saveTimerRef.current = setTimeout(() => {
          flushSave();
        }, delay);
      }
    } else {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      const delay = Math.max(500, 1000 - timeSinceLastSave);
      saveTimerRef.current = setTimeout(() => {
        flushSave();
      }, delay);
    }
  }, [lastLocalEditTimeRef, setConfig, latestConfigRef, pendingConfigRef, setSaveStatus, lastSaveTimeRef, saveTimerRef, flushSave, isReadOnlyRef]);

  const autoSaveConfig = useCallback((updatedConfig, immediate = true) => {
    queueAutoSave(updatedConfig, immediate);
  }, [queueAutoSave]);

  const saveConfig = useCallback((e) => {
    if (e && e.preventDefault) e.preventDefault();
    flushSave();
  }, [flushSave]);

  const handleSelectDevGuild = useCallback((guild) => {
    setIsGuildDropdownOpen(false);
    setDevShowServerGrid(false);
    if (!guild) return;
    activeDevGuildIdRef.current = guild.id;
    if (guildIdRef) guildIdRef.current = guild.id;
    setConfigKey('devActiveGuildId', guild.id);
    setGuildId(guild.id);
    setStatus('linked');
    setConfig(null);
    setRosterData(null);
    setStatsData(null);
    setDynamicVoiceData(null);
    setApplicationsData([]);
    setClanWarnings([]);
    setDiscordInfo(null);
    setSaveStatus(null);
    setError(null);
    fetchConfig(guild.id);
    fetchDiscordInfo(guild.id);
  }, [setIsGuildDropdownOpen, setDevShowServerGrid, activeDevGuildIdRef, guildIdRef, setGuildId, setStatus, setConfig, setRosterData, setStatsData, setDynamicVoiceData, setApplicationsData, setClanWarnings, setDiscordInfo, setSaveStatus, setError, fetchConfig, fetchDiscordInfo]);

  const handleRefreshDevGuilds = useCallback(() => {
    if (ws && wsStatus === 'online') {
      setLoadingDevGuilds(true);
      setError(null);
      if (!isDevAuthenticated) {
        addLog('Not dev authenticated yet. Initiating dev handshake...');
        (async () => {
          let deviceId = 'dev_client';
          try {
            if (window.electronAPI?.ipcRenderer) {
              deviceId = await (window.electronAPI.ipcRenderer.invoke('network:get-device-id').catch(() => window.electronAPI.ipcRenderer.invoke('network:get-hwid')));
            } else {
              deviceId = localStorage.getItem('hub_device_id') || localStorage.getItem('hub_hwid') || 'dev_client';
            }
          } catch (err) {
            console.error('[Auto-caught Error]', err);
          }
          ws.send(JSON.stringify({ type: 'clan', action: 'dev_auth_init', deviceId }));
        })();
      } else {
        addLog('Refreshing Discord guilds list...');
        ws.send(JSON.stringify({ type: 'clan', action: 'dev_get_guilds' }));
      }
    }
  }, [ws, wsStatus, setLoadingDevGuilds, setError, isDevAuthenticated, addLog]);

  const handleLink = useCallback((e) => {
    e.preventDefault();
    const cleanedCode = linkCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanedCode || cleanedCode.length < 6 || cleanedCode.length > 10) {
      setError(t('clan_setup_placeholder') || 'Введите 8-значный код (6–10 символов)');
      const inputEl = e?.target?.querySelector('input');
      if (inputEl) scrollToAndHighlight(inputEl);
      return;
    }

    const now = Date.now();
    if (now - lastLinkAttempt < 5000) {
      setError(t('clan_antispam_wait') || 'Please wait 5 seconds before trying again.');
      return;
    }
    setLastLinkAttempt(now);

    setError('');
    hasPromptedRef.current = false;
    addLog(`Sending link code request (${cleanedCode.length} chars)`);
    ws.send(JSON.stringify({ type: 'clan', action: 'link', code: cleanedCode }));
  }, [linkCode, lastLinkAttempt, setLastLinkAttempt, setError, hasPromptedRef, addLog, ws, t]);

  const handleUnlink = useCallback(async () => {
    const confirmed = await showConfirm({
      title: t('clan_unlink_btn', 'Отвязать сервер'),
      message: t('clan_unlink_confirm', 'Вы уверены, что хотите отвязать Clan Manager от текущего Discord сервера?'),
      confirmText: t('clan_unlink_btn', 'Отвязать сервер'),
      danger: true
    });
    if (confirmed) {
      addLog('Sending unlink request');
      hasPromptedRef.current = false;
      const clanSecret = getCachedClanSecret() || undefined;
      ws.send(JSON.stringify({ type: 'clan', action: 'unlink', clan_secret: clanSecret }));
    }
  }, [t, addLog, hasPromptedRef, ws]);

  const verifyInvite = useCallback((link) => {
    const trimmed = (link || '').trim();
    if (!trimmed || !ws || wsStatus !== 'online') {
      setInviteStatus(null);
      setInviteDetails(null);
      lastVerifiedLinkRef.current = '';
      return;
    }
    if (lastVerifiedRecruitmentLinkRef.current === trimmed && recruitmentInviteStatus) {
      setInviteStatus(recruitmentInviteStatus);
      setInviteDetails(recruitmentInviteDetails);
      lastVerifiedLinkRef.current = trimmed;
      return;
    }
    if (lastVerifiedLinkRef.current === trimmed && inviteStatus) {
      return;
    }
    setCheckingInvite(true);
    setInviteStatus('checking');
    lastVerifiedLinkRef.current = trimmed;
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'check_discord_invite',
      payload: {
        action: 'check_discord_invite',
        inviteUrl: trimmed
      }
    }));
  }, [ws, wsStatus, setInviteStatus, setInviteDetails, lastVerifiedLinkRef, lastVerifiedRecruitmentLinkRef, recruitmentInviteStatus, recruitmentInviteDetails, inviteStatus, setCheckingInvite]);

  const handleCreatePermanentInvite = useCallback(() => {
    if (!ws || wsStatus !== 'online' || creatingInvite) return;
    setCreatingInvite(true);
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'create_discord_invite',
      payload: { action: 'create_discord_invite' }
    }));
    addLog('Generating permanent Discord invite...');
  }, [ws, wsStatus, creatingInvite, setCreatingInvite, addLog]);

  const verifyRecruitmentInvite = useCallback((link) => {
    const trimmed = (link || '').trim();
    if (!trimmed || !ws || wsStatus !== 'online') {
      setRecruitmentInviteStatus(null);
      setRecruitmentInviteDetails(null);
      lastVerifiedRecruitmentLinkRef.current = '';
      return;
    }
    if (lastVerifiedLinkRef.current === trimmed && inviteStatus) {
      setRecruitmentInviteStatus(inviteStatus);
      setRecruitmentInviteDetails(inviteDetails);
      lastVerifiedRecruitmentLinkRef.current = trimmed;
      return;
    }
    if (lastVerifiedRecruitmentLinkRef.current === trimmed && recruitmentInviteStatus) {
      return;
    }
    lastVerifiedRecruitmentLinkRef.current = trimmed;
    setCheckingRecruitmentInvite(true);
    setRecruitmentInviteStatus('checking');
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'check_recruitment_invite',
      payload: {
        action: 'check_discord_invite',
        inviteUrl: trimmed
      }
    }));
  }, [ws, wsStatus, setRecruitmentInviteStatus, setRecruitmentInviteDetails, lastVerifiedRecruitmentLinkRef, lastVerifiedLinkRef, inviteStatus, inviteDetails, recruitmentInviteStatus, setCheckingRecruitmentInvite]);

  const handleCreateRecruitmentInvite = useCallback(() => {
    if (!ws || wsStatus !== 'online' || creatingRecruitmentInvite) return;
    setCreatingRecruitmentInvite(true);
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'create_recruitment_invite',
      payload: { action: 'create_discord_invite' }
    }));
    addLog('Generating recruitment Discord invite...');
  }, [ws, wsStatus, creatingRecruitmentInvite, setCreatingRecruitmentInvite, addLog]);

  const handleClanNameChange = useCallback((newName, immediate = false) => {
    let updatedRecruitment = config?.recruitmentConfigJson;
    try {
      let r = {};
      if (config?.recruitmentConfigJson) {
        r = JSON.parse(config.recruitmentConfigJson);
      }
      const oldName = config?.name || '';
      if (!r.title || r.title === t('clan_rec_base', 'Набор в клан') || (oldName && r.title === `${t('clan_recruit_title_prefix', 'Набор в клан')} ${oldName}`) || r.title.includes('GODS')) {
        r.title = newName ? `${t('clan_recruit_title_prefix', 'Набор в клан')} ${newName}` : t('clan_rec_base', 'Набор в клан');
        updatedRecruitment = JSON.stringify(r);
      }
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }

    const updated = {
      ...config,
      name: newName,
      recruitmentConfigJson: updatedRecruitment
    };
    setConfig(updated);
    queueAutoSave(updated, immediate);
  }, [config, t, setConfig, queueAutoSave]);

  const startAutoSetup = useCallback((options) => {
    setShowSetupWizard(false);
    setAutoSetupModalData({
      isOpen: true,
      status: 'loading',
      currentStep: 1,
      clanName: options?.clanName || config?.name || '',
      error: null
    });
    setSaveStatus('saving');
    addLog(t('log_auto_setup_server', 'Запрос автоматической настройки сервера...'));

    const updatedConfig = { ...config };
    if (options?.clanName && options.clanName.trim()) {
      const clanName = options.clanName.trim();
      updatedConfig.name = clanName;
      let r = {};
      try {
        if (updatedConfig.recruitmentConfigJson) r = JSON.parse(updatedConfig.recruitmentConfigJson);
      } catch (e) {
        console.error('[Auto-caught Error]', e);
      }
      if (!r.title || r.title === t('clan_rec_base', 'Набор в клан') || r.title.includes('GODS')) {
        r.title = `${t('clan_recruit_title_prefix', 'Набор в клан')} ${clanName}`;
        updatedConfig.recruitmentConfigJson = JSON.stringify(r);
      }
      setConfig(updatedConfig);
      queueAutoSave(updatedConfig, true);
    }

    const clanSecret = getCachedClanSecret() || undefined;
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'auto_setup',
      clan_secret: clanSecret,
      targetGuildId: (isDevAdminActive && activeDevGuildIdRef.current) ? activeDevGuildIdRef.current : undefined,
      payload: {
        action: 'auto_setup',
        currentConfig: updatedConfig,
        setupOptions: options
      }
    }));
  }, [setShowSetupWizard, setAutoSetupModalData, config, setSaveStatus, addLog, t, setConfig, queueAutoSave, ws, isDevAdminActive, activeDevGuildIdRef]);

  const handleExecuteFactoryReset = useCallback(async () => {
    if (!resetSections || resetSections.length === 0) return;
    const confirmed = await showConfirm({
      title: t('clan_reset_sections_title', 'Сброс разделов настроек'),
      message: t('clan_reset_confirm_prompt') || 'Вы уверены, что хотите сбросить выбранные разделы к заводским настройкам?',
      confirmText: t('confirm_btn', 'Сбросить'),
      danger: true
    });
    if (!confirmed) return;

    setIsResetting(true);
    addLog(`${t('log_reset_start', 'Запуск выборочного сброса к заводским настройкам: ')}${resetSections.join(', ')}`);
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'factory_reset',
      payload: {
        action: 'factory_reset',
        sections: resetSections
      }
    }));
  }, [resetSections, t, setIsResetting, addLog, ws]);

  return {
    fetchConfig,
    fetchDiscordInfo,
    flushSave,
    queueAutoSave,
    autoSaveConfig,
    saveConfig,
    handleSelectDevGuild,
    handleRefreshDevGuilds,
    handleLink,
    handleUnlink,
    verifyInvite,
    handleCreatePermanentInvite,
    verifyRecruitmentInvite,
    handleCreateRecruitmentInvite,
    handleClanNameChange,
    startAutoSetup,
    handleExecuteFactoryReset
  };
}
