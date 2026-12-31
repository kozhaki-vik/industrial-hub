import { getCachedClanSecret } from '../../../services/clanSecret';
import { useCallback } from 'react';
import { showConfirm } from '../../../components/ConfirmModal';

export function useClanModerationActions({
  t,
  ws,
  wsStatus,
  config,
  rosterData,
  activeTab,
  setError,
  setSaveStatus,
  sendProxyAction,
  currentActiveGuildId,
  isDevAdminActive,
  activeDevGuildIdRef,
  setLoadingUserWarnings,
  setUserWarningsList,
  setLoadingClanWarnings,
  setClanWarnings,
  selectedUserForWarns,
  setSelectedUserForWarns,
  newWarnReason,
  setNewWarnReason,
  warnModerator,
  setWarnModerator,
  setWarnActionLoading,
  setLoadingActivityStats,
  setLoadingDossiers,
  setDossiersData,
  setSelectedProfileForDossier,
  setLoadingVoice,
  setDynamicVoiceData,
  setVoiceActionLoading,
  latestVoiceConfigRef,
  voiceSaveTimerRef,
  lastVoiceSaveTimeRef,
  pendingVoiceConfigRef,
  setCreatingLogChannel,
  setLoadingApps,
  setApplicationsData,
  setLoadingAdTickets,
  setAdTicketsData,
  setTranscriptModal,
  addLog
}) {
  const fetchUserWarnings = useCallback(async (userId) => {
    if (!userId) return;
    setLoadingUserWarnings(true);
    const res = await sendProxyAction('get_warnings', { userId });
    setLoadingUserWarnings(false);
    if (res && res.success && Array.isArray(res.warnings)) {
      setUserWarningsList(res.warnings);
    }
  }, [sendProxyAction, setLoadingUserWarnings, setUserWarningsList]);

  const fetchClanWarnings = useCallback(async () => {
    setLoadingClanWarnings(true);
    const res = await sendProxyAction('get_warnings', { limit: 100 });
    setLoadingClanWarnings(false);
    if (res && res.success && Array.isArray(res.warnings)) {
      setClanWarnings(res.warnings);
    }
  }, [sendProxyAction, setLoadingClanWarnings, setClanWarnings]);

  const getDefaultModeratorName = useCallback(() => {
    const saved = localStorage.getItem('clan_warn_moderator');
    if (saved && saved.trim()) return saved.trim();
    if (rosterData?.roster && config?.leaderRoleId) {
      const leader = rosterData.roster.find(m => m.roles?.includes(config.leaderRoleId));
      if (leader) return leader.displayName || leader.username;
    }
    return '';
  }, [rosterData?.roster, config?.leaderRoleId]);

  const handleAddWarn = useCallback(async () => {
    if (!selectedUserForWarns || !newWarnReason.trim()) return;
    setWarnActionLoading(true);
    const modTag = (warnModerator || '').trim() || getDefaultModeratorName() || t('clan_mod_admin', 'Администратор');
    localStorage.setItem('clan_warn_moderator', modTag);

    let modMember = null;
    if (rosterData?.roster) {
      modMember = rosterData.roster.find(m =>
        (m.displayName && m.displayName.toLowerCase() === modTag.toLowerCase()) ||
        (m.username && m.username.toLowerCase() === modTag.toLowerCase())
      );
    }

    const res = await sendProxyAction('add_warning', {
      userId: selectedUserForWarns.userId,
      userName: selectedUserForWarns.displayName || selectedUserForWarns.username,
      reason: newWarnReason.trim(),
      moderatorTag: modTag,
      moderatorId: modMember?.userId || modMember?.id || 'DESKTOP_CLIENT'
    });
    setWarnActionLoading(false);
    if (res && res.success) {
      setNewWarnReason('');
      await fetchUserWarnings(selectedUserForWarns.userId);
      ws?.send(JSON.stringify({ type: 'clan', action: 'proxy', reqId: `get_stats_${Date.now()}`, payload: { action: 'get_stats' } }));
      if (activeTab === 'moderation') fetchClanWarnings();
    } else {
      setError(res?.error || t('msg_warn_issue_failed', 'Не удалось выдать предупреждение'));
    }
  }, [selectedUserForWarns, newWarnReason, warnModerator, getDefaultModeratorName, t, rosterData?.roster, sendProxyAction, setWarnActionLoading, setNewWarnReason, fetchUserWarnings, ws, activeTab, fetchClanWarnings, setError]);

  const handleRemoveWarn = useCallback(async (warningId) => {
    if (!warningId) return;
    setWarnActionLoading(true);
    const modTag = (warnModerator || '').trim() || getDefaultModeratorName() || t('clan_mod_admin', 'Администратор');
    const res = await sendProxyAction('remove_warning', {
      warningId,
      moderatorTag: modTag
    });
    setWarnActionLoading(false);
    if (res && res.success) {
      if (selectedUserForWarns) {
        await fetchUserWarnings(selectedUserForWarns.userId);
      }
      ws?.send(JSON.stringify({ type: 'clan', action: 'proxy', reqId: `get_stats_${Date.now()}`, payload: { action: 'get_stats' } }));
      if (activeTab === 'moderation') fetchClanWarnings();
    } else {
      setError(res?.error || t('msg_warn_remove_failed', 'Не удалось снять предупреждение'));
    }
  }, [setWarnActionLoading, warnModerator, getDefaultModeratorName, t, sendProxyAction, selectedUserForWarns, fetchUserWarnings, ws, activeTab, fetchClanWarnings, setError]);

  const handleClearUserWarns = useCallback(async (userId) => {
    if (!userId) return;
    const confirmed = await showConfirm({
      title: t('msg_warn_clear_title', 'Снятие предупреждений'),
      message: t('msg_warn_clear_confirm', 'Снять все активные предупреждения с данного пользователя?'),
      confirmText: t('confirm_btn', 'Снять'),
      danger: true
    });
    if (!confirmed) return;
    setWarnActionLoading(true);
    const modTag = (warnModerator || '').trim() || getDefaultModeratorName() || t('clan_mod_admin', 'Администратор');
    const res = await sendProxyAction('clear_warnings', {
      userId,
      moderatorTag: modTag
    });
    setWarnActionLoading(false);
    if (res && res.success) {
      if (selectedUserForWarns) {
        await fetchUserWarnings(selectedUserForWarns.userId);
      }
      ws?.send(JSON.stringify({ type: 'clan', action: 'proxy', reqId: `get_stats_${Date.now()}`, payload: { action: 'get_stats' } }));
      if (activeTab === 'moderation') fetchClanWarnings();
    } else {
      setError(res?.error || t('msg_warn_clear_failed', 'Не удалось очистить предупреждения'));
    }
  }, [t, setWarnActionLoading, warnModerator, getDefaultModeratorName, sendProxyAction, selectedUserForWarns, fetchUserWarnings, ws, activeTab, fetchClanWarnings, setError]);

  const openUserWarningsModal = useCallback((stat) => {
    setSelectedUserForWarns(stat);
    setUserWarningsList([]);
    setNewWarnReason('');
    const defMod = getDefaultModeratorName();
    if (defMod && !warnModerator) {
      setWarnModerator(defMod);
    }
    fetchUserWarnings(stat.userId);
  }, [setSelectedUserForWarns, setUserWarningsList, setNewWarnReason, getDefaultModeratorName, warnModerator, setWarnModerator, fetchUserWarnings]);

  const fetchActivityStats = useCallback(() => {
    if (!ws || wsStatus !== 'online') return;
    setLoadingActivityStats(true);
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: `get_clan_activity_stats_${Date.now()}`,
      payload: { action: 'get_clan_activity_stats' }
    }));
  }, [ws, wsStatus, setLoadingActivityStats]);

  const getCachedMemberMeta = useCallback((userId) => {
    if (!userId) return null;
    try {
      const stored = localStorage.getItem(`ih_clan_members_meta_${currentActiveGuildId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        return parsed[userId] || null;
      }
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }
    return null;
  }, [currentActiveGuildId]);

  const saveCachedMembersMeta = useCallback((membersList) => {
    if (!Array.isArray(membersList) || membersList.length === 0) return;
    try {
      const key = `ih_clan_members_meta_${currentActiveGuildId}`;
      const existing = JSON.parse(localStorage.getItem(key) || '{}');
      let changed = false;
      membersList.forEach(m => {
        const uid = m.userId || m.id;
        if (uid) {
          const uName = m.username || m.user?.username || m.userName;
          const dName = m.displayName || m.lastSteamName;
          if (!existing[uid] || (uName && existing[uid].username !== uName) || (dName && existing[uid].displayName !== dName)) {
            existing[uid] = {
              userId: uid,
              username: uName || existing[uid]?.username || 'Участник',
              displayName: dName || existing[uid]?.displayName || uName || 'Участник',
              steamId: m.steamId || existing[uid]?.steamId || null,
              lastSeen: m.lastSeen || existing[uid]?.lastSeen || Date.now()
            };
            changed = true;
          }
        }
      });
      if (changed) {
        localStorage.setItem(key, JSON.stringify(existing));
      }
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }
  }, [currentActiveGuildId]);

  const fetchDossiers = useCallback((filterStatus = 'ALL', search = '') => {
    if (!ws || wsStatus !== 'online') return;
    setLoadingDossiers(true);
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'get_member_dossiers',
      payload: {
        action: 'get_member_dossiers',
        status: filterStatus || 'ALL',
        search: search || ''
      }
    }));
  }, [ws, wsStatus, setLoadingDossiers]);

  const handleSaveDossier = useCallback((userId, updates) => {
    return sendProxyAction('update_member_dossier', {
      action: 'update_member_dossier',
      userId,
      updates
    }).then(res => {
      if (res && res.success && res.dossier) {
        setDossiersData(prev => {
          const arr = prev || [];
          const idx = arr.findIndex(d => d.userId === res.dossier.userId);
          if (idx !== -1) {
            const copy = [...arr];
            copy[idx] = res.dossier;
            return copy;
          }
          return [res.dossier, ...arr];
        });
        setSelectedProfileForDossier(res.dossier);
      }
      return res;
    });
  }, [sendProxyAction, setDossiersData, setSelectedProfileForDossier]);

  const handleGlobalSearchDossier = useCallback((query) => {
    return sendProxyAction('search_member_history', {
      action: 'search_member_history',
      query
    });
  }, [sendProxyAction]);

  const handleSendCrossClanMessage = useCallback((targetUserId, toGuildId, content) => {
    return sendProxyAction('send_cross_clan_message', {
      action: 'send_cross_clan_message',
      targetUserId,
      toGuildId,
      content
    });
  }, [sendProxyAction]);

  const fetchDynamicVoice = useCallback(() => {
    if (!ws || wsStatus !== 'online') return;
    setLoadingVoice(true);
    addLog('Fetching dynamic voice config via proxy');
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: `get_dynamic_voice_${Date.now()}`,
      payload: { action: 'get_dynamic_voice' }
    }));
  }, [ws, wsStatus, setLoadingVoice, addLog]);

  const flushVoiceSave = useCallback(() => {
    if (voiceSaveTimerRef.current) {
      clearTimeout(voiceSaveTimerRef.current);
      voiceSaveTimerRef.current = null;
    }

    const cfgToSend = pendingVoiceConfigRef.current || latestVoiceConfigRef.current;
    if (!cfgToSend || !ws || wsStatus !== 'online') return;

    pendingVoiceConfigRef.current = null;
    lastVoiceSaveTimeRef.current = Date.now();
    setSaveStatus('saving');

    const clanSecret = getCachedClanSecret() || undefined;
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'update_dynamic_voice',
      clan_secret: clanSecret,
      targetGuildId: (isDevAdminActive && activeDevGuildIdRef.current) ? activeDevGuildIdRef.current : undefined,
      payload: {
        action: 'update_dynamic_voice',
        config: cfgToSend
      }
    }));
    addLog('Auto-saving dynamic voice config...');
  }, [voiceSaveTimerRef, pendingVoiceConfigRef, latestVoiceConfigRef, ws, wsStatus, lastVoiceSaveTimeRef, setSaveStatus, isDevAdminActive, activeDevGuildIdRef, addLog]);

  const queueAutoSaveVoice = useCallback((newVoiceConfig, immediate = false) => {
    setDynamicVoiceData(prev => ({
      ...prev,
      config: newVoiceConfig
    }));
    latestVoiceConfigRef.current = newVoiceConfig;
    pendingVoiceConfigRef.current = newVoiceConfig;

    const now = Date.now();
    const timeSinceLastSave = now - lastVoiceSaveTimeRef.current;

    if (immediate) {
      if (timeSinceLastSave >= 1000) {
        flushVoiceSave();
      } else {
        if (voiceSaveTimerRef.current) clearTimeout(voiceSaveTimerRef.current);
        const delay = Math.max(50, 1000 - timeSinceLastSave);
        voiceSaveTimerRef.current = setTimeout(() => {
          flushVoiceSave();
        }, delay);
      }
    } else {
      if (voiceSaveTimerRef.current) clearTimeout(voiceSaveTimerRef.current);
      const delay = Math.max(1000, 1000 - timeSinceLastSave);
      voiceSaveTimerRef.current = setTimeout(() => {
        flushVoiceSave();
      }, delay);
    }
  }, [setDynamicVoiceData, latestVoiceConfigRef, pendingVoiceConfigRef, lastVoiceSaveTimeRef, voiceSaveTimerRef, flushVoiceSave]);

  const saveDynamicVoiceConfig = useCallback((e) => {
    if (e && e.preventDefault) e.preventDefault();
    flushVoiceSave();
  }, [flushVoiceSave]);

  const handleAutoSetupDynamicVoice = useCallback(() => {
    setVoiceActionLoading(true);
    addLog(t('log_auto_setup_voices', 'Запрос автоматической настройки динамических войсов...'));
    ws?.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'auto_setup_dynamic_voice',
      payload: { action: 'auto_setup_dynamic_voice' }
    }));
  }, [setVoiceActionLoading, addLog, t, ws]);

  const handleManageDynamicRoom = useCallback((subAction, channelId, options = {}) => {
    setVoiceActionLoading(true);
    ws?.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'manage_dynamic_room',
      payload: {
        action: 'manage_dynamic_room',
        subAction,
        channelId,
        ...options
      }
    }));
    addLog(`Manage dynamic room: ${subAction} on ${channelId}`);
  }, [setVoiceActionLoading, ws, addLog]);

  const handleCreateDiscordLogChannel = useCallback(() => {
    if (!ws || wsStatus !== 'online') return;
    setCreatingLogChannel(true);
    addLog(t('log_create_log_channel', 'Создание канала логов в Discord...'));
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'create_log_channel',
      payload: {
        action: 'create_log_channel',
        name: t('clan_default_log_channel_name', '📜・логи-сервера')
      }
    }));
  }, [ws, wsStatus, setCreatingLogChannel, addLog, t]);

  const fetchApplications = useCallback(() => {
    if (!ws || wsStatus !== 'online') return;
    setLoadingApps(true);
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'get_applications',
      payload: { action: 'get_applications', limit: 100 }
    }));
  }, [ws, wsStatus, setLoadingApps]);

  const fetchRoster = useCallback(() => {
    if (!ws || wsStatus !== 'online') return;
    addLog('Fetching roster via proxy');
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: `get_roster_${Date.now()}`,
      payload: { action: 'get_roster' }
    }));
  }, [ws, wsStatus, addLog]);

  const fetchAdTickets = useCallback(() => {
    if (!ws || wsStatus !== 'online') return;
    setLoadingAdTickets(true);
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'get_ad_tickets',
      payload: { action: 'get_ad_tickets', limit: 100 }
    }));
  }, [ws, wsStatus, setLoadingAdTickets]);

  const handleCloseAdTicket = useCallback((ticketId, channelId) => {
    if (!ws || wsStatus !== 'online') return;
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'close_ad_ticket',
      payload: { action: 'close_ad_ticket', ticketId, channelId }
    }));
    setAdTicketsData(prev => prev.map(item => (item.id === ticketId || item.channelId === channelId) ? { ...item, status: 'CLOSED' } : item));
  }, [ws, wsStatus, setAdTicketsData]);

  const handleClearApplications = useCallback(async () => {
    if (!ws || wsStatus !== 'online') return;
    const confirmed = await showConfirm({
      title: t('clan_recruitment_apps_clear_title', 'Очистка журнала заявок'),
      message: t('clan_recruitment_apps_clear_confirm') || 'Вы действительно хотите полностью очистить весь журнал заявок в клан? Все записи будут безвозвратно удалены.',
      confirmText: t('confirm_btn', 'Очистить'),
      danger: true
    });
    if (!confirmed) return;
    setLoadingApps(true);
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'clear_applications',
      payload: { action: 'clear_applications' }
    }));
  }, [ws, wsStatus, t, setLoadingApps]);

  const handleUpdateAppStatus = useCallback((applicationId, status, rejectReason) => {
    if (!ws || wsStatus !== 'online' || !applicationId) return Promise.resolve(null);
    return sendProxyAction('update_application_status', {
      action: 'update_application_status',
      applicationId,
      status,
      rejectReason
    }).then(res => {
      if (res && res.success) {
        setApplicationsData(prev => prev.map(a => a.id === applicationId ? {
          ...a,
          status,
          rejectReason: rejectReason !== undefined ? rejectReason : a.rejectReason,
          reviewedAt: new Date().toISOString(),
          reviewedBy: 'Manager (App)'
        } : a));
        if (status === 'ACCEPTED') {
          fetchRoster();
        }
      }
      return res;
    });
  }, [ws, wsStatus, sendProxyAction, setApplicationsData, fetchRoster]);

  const handleViewTranscript = useCallback((app) => {
    if (!ws || wsStatus !== 'online' || !app) return;
    setTranscriptModal({
      isOpen: true,
      loading: true,
      html: null,
      app,
      error: null
    });
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId: 'get_ticket_transcript',
      payload: {
        action: 'get_ticket_transcript',
        applicationId: app.id,
        channelId: app.channelId
      }
    }));
  }, [ws, wsStatus, setTranscriptModal]);

  return {
    fetchUserWarnings,
    fetchClanWarnings,
    handleAddWarn,
    handleRemoveWarn,
    handleClearUserWarns,
    openUserWarningsModal,
    fetchActivityStats,
    getCachedMemberMeta,
    saveCachedMembersMeta,
    fetchDossiers,
    handleSaveDossier,
    handleGlobalSearchDossier,
    handleSendCrossClanMessage,
    fetchDynamicVoice,
    queueAutoSaveVoice,
    saveDynamicVoiceConfig,
    handleAutoSetupDynamicVoice,
    handleManageDynamicRoom,
    handleCreateDiscordLogChannel,
    fetchApplications,
    fetchRoster,
    fetchAdTickets,
    handleCloseAdTicket,
    handleClearApplications,
    handleUpdateAppStatus,
    handleViewTranscript
  };
}
