import { useEffect, useRef } from 'react';
import { getConfigKey } from '../../../services/store';
import { hydrateClanSecret, setClanSecret, clearClanSecret } from '../../../services/clanSecret';
import { sanitizeClanConfig } from '../utils/clanConfigUtils';
import { reportClanErrorToTelegram } from '../utils/clanErrorReporter';

export function useClanWsHandler({ ws, wsStatus, isDevAdminActive, ctx }) {
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  useEffect(() => {
    if (!ws || wsStatus !== 'online') {
      ctxRef.current.addLog(ctxRef.current.t('clan_waiting'));
      return;
    }

    const handleMessage = (e) => {
      const c = ctxRef.current;
      const {
        t, addLog, setIsDevAuthenticated, setLoadingDevGuilds, setError,
        setDevGuilds, activeDevGuildIdRef, setGuildId, setStatus, setDevShowServerGrid,
        fetchConfig, fetchDiscordInfo, networkHwidRef, setControllerState, takeoverCountdownRef,
        setConfig, hasPromptedRef, setLoadingConfig, guildId, devGuilds,
        lastSavedConfigRef, lastLocalEditTimeRef, lastSaveDispatchTimeRef,
        latestConfigRef, pendingConfigRef, saveTimerRef, setCheckingInvite, setInviteStatus,
        setInviteDetails, lastVerifiedLinkRef, setSaveStatus, setAutoSetupModalData,
        setRosterData, saveCachedMembersMeta, setDossiersData, setSelectedProfileForDossier,
        setLoadingApps, setApplicationsData, setLoadingAdTickets, setAdTicketsData,
        fetchAdTickets, setTranscriptModal, setStatsData, setActivityStatsData,
        setLoadingActivityStats, setDiscordInfo, setActiveVotes, setLoadingVoice,
        setDynamicVoiceData, discordInfo, setVoiceActionLoading, fetchDynamicVoice,
        createRoleTimeoutRef, setCreatingRoleKey, setIsResetting, setShowResetModal,
        fetchApplications, fetchRoster, fetchDossiers, setMovingRoles, setCreatingLogChannel,
        autoSaveConfig, setCreatingInvite, setRecruitmentInviteStatus, setRecruitmentInviteDetails,
        lastVerifiedRecruitmentLinkRef, setLoadingDossiers, setCreatingRecruitmentInvite,
        setCheckingRecruitmentInvite
      } = c;

      try {
        const data = JSON.parse(e.data);
        if (data.type && data.type.startsWith('clan_') && data.type !== 'clan_proxy_res') {
          const sanitizedLogData = { ...data };
          delete sanitizedLogData.clan_secret;
          delete sanitizedLogData.deviceToken;
          addLog(`Received: ${JSON.stringify(sanitizedLogData)}`);
        }

        if (data.type === 'clan_dev_challenge') {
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

            if (window.electronAPI?.dev) {
              const signRes = await window.electronAPI.dev.signChallenge({
                nonce: data.nonce,
                timestamp: data.timestamp,
                deviceId
              });
              if (signRes && signRes.success && signRes.signature) {
                ws.send(JSON.stringify({
                  type: 'clan',
                  action: 'dev_auth_verify',
                  signature: signRes.signature,
                  timestamp: data.timestamp
                }));
              } else {
                const signErr = signRes?.error || 'Мастер-ключ не сохранен';
                setIsDevAuthenticated(false);
                setLoadingDevGuilds(false);
                setError(`Ошибка подписи ключа разработчика: ${signErr}. Укажите DEV_MASTER_KEY в Настройки -> Разработчик.`);
                addLog(`Dev challenge sign failed: ${signErr}`);
              }
            } else {
              setIsDevAuthenticated(false);
              setLoadingDevGuilds(false);
              setError('Режим разработчика доступен только в настольном приложении Electron.');
            }
          })();
        } else if (data.type === 'clan_dev_auth_res') {
          if (data.success) {
            setIsDevAuthenticated(true);
            setError(null);
            addLog('Developer session authenticated!');
            setLoadingDevGuilds(true);
            ws.send(JSON.stringify({ type: 'clan', action: 'dev_get_guilds' }));
          } else {
            setIsDevAuthenticated(false);
            setLoadingDevGuilds(false);
            const errMsg = data.error || 'Ошибка авторизации';
            setError(`Ошибка авторизации разработчика: ${errMsg}`);
            addLog(`Dev auth rejected: ${errMsg}`);
          }
        } else if (data.type === 'clan_dev_guilds_res') {
          setLoadingDevGuilds(false);
          if (data.success && Array.isArray(data.guilds)) {
            setError(null);
            setDevGuilds(data.guilds);
            const savedGuildId = getConfigKey('devActiveGuildId');
            const target = data.guilds.find(g => g.id === savedGuildId);
            if (target) {
              activeDevGuildIdRef.current = target.id;
              setGuildId(target.id);
              setStatus('linked');
              setDevShowServerGrid(false);
              fetchConfig(target.id);
              fetchDiscordInfo(target.id);
            } else if (data.guilds.length === 1) {
              const onlyGuild = data.guilds[0];
              activeDevGuildIdRef.current = onlyGuild.id;
              setGuildId(onlyGuild.id);
              setStatus('linked');
              setDevShowServerGrid(false);
              fetchConfig(onlyGuild.id);
              fetchDiscordInfo(onlyGuild.id);
            } else {
              setStatus('unlinked');
              setDevShowServerGrid(true);
            }
          } else {
            addLog(`Failed to fetch dev guilds: ${data.error}`);
            setError(data.error || 'Не удалось получить список серверов Discord от бота');
            setStatus('unlinked');
            setDevShowServerGrid(true);
          }
        } else if (data.type === 'clan_status_res') {
          setStatus(data.linked ? 'linked' : 'unlinked');
          if (data.clan_secret) {
            setClanSecret(data.clan_secret);
          } else if (!data.linked) {
            clearClanSecret();
            setError(null);
          }
          if (data.current_controller) {
            const myDeviceId = networkHwidRef.current || localStorage.getItem('hub_device_id') || localStorage.getItem('hub_hwid') || '';
            const ctrlDeviceId = data.current_controller?.deviceId || data.current_controller?.hwid;
            const isMe =
              typeof data.isMe === 'boolean'
                ? data.isMe
                : typeof data.isController === 'boolean'
                  ? data.isController
                  : typeof data.is_controller === 'boolean'
                    ? data.is_controller
                    : typeof data.current_controller?.isMe === 'boolean'
                      ? data.current_controller.isMe
                      : Boolean(myDeviceId && ctrlDeviceId && ctrlDeviceId === myDeviceId);
            setControllerState({
              activeController: data.current_controller,
              isController: isMe,
              isReadOnly: !isMe,
              takeoverWarning: null
            });
          }
          if (data.linked) {
            setGuildId(data.guildId);
            fetchConfig();
            fetchDiscordInfo();
          }
        } else if (data.type === 'clan_controller_takeover_started') {
          if (takeoverCountdownRef.current) clearInterval(takeoverCountdownRef.current);
          const myDeviceId = networkHwidRef.current || localStorage.getItem('hub_device_id') || localStorage.getItem('hub_hwid') || '';
          const newCtrlId = data.newController?.deviceId || data.newController?.hwid;
          const isMe =
            typeof data.isMe === 'boolean'
              ? data.isMe
              : typeof data.newController?.isMe === 'boolean'
                ? data.newController.isMe
                : Boolean(myDeviceId && newCtrlId && newCtrlId === myDeviceId);
          if (!isMe) {
            let remaining = data.countdownSec || 5;
            setControllerState(prev => ({
              ...prev,
              takeoverWarning: { ...data, remaining }
            }));
            takeoverCountdownRef.current = setInterval(() => {
              remaining -= 1;
              if (remaining <= 0) {
                clearInterval(takeoverCountdownRef.current);
                takeoverCountdownRef.current = null;
              } else {
                setControllerState(prev => prev.takeoverWarning ? {
                  ...prev,
                  takeoverWarning: { ...prev.takeoverWarning, remaining }
                } : prev);
              }
            }, 1000);
          }
        } else if (data.type === 'clan_controller_changed') {
          if (takeoverCountdownRef.current) {
            clearInterval(takeoverCountdownRef.current);
            takeoverCountdownRef.current = null;
          }
          const myDeviceId = networkHwidRef.current || localStorage.getItem('hub_device_id') || localStorage.getItem('hub_hwid') || '';
          const activeCtrlId = data.activeController?.deviceId || data.activeController?.hwid;
          const isMe =
            typeof data.isMe === 'boolean'
              ? data.isMe
              : typeof data.isController === 'boolean'
                ? data.isController
                : typeof data.activeController?.isMe === 'boolean'
                  ? data.activeController.isMe
                  : Boolean(myDeviceId && activeCtrlId && activeCtrlId === myDeviceId);
          setControllerState({
            activeController: data.activeController,
            isController: isMe,
            isReadOnly: !isMe,
            takeoverWarning: null
          });
          addLog(`Управление переключено: ${data.activeController?.managerName || 'Администратор'}`);
        } else if (data.type === 'clan_take_control_res') {
          if (data.success && data.activeController) {
            const myDeviceId = networkHwidRef.current || localStorage.getItem('hub_device_id') || localStorage.getItem('hub_hwid') || '';
            const activeCtrlId = data.activeController?.deviceId || data.activeController?.hwid;
            const isMe =
              typeof data.isMe === 'boolean'
                ? data.isMe
                : typeof data.isController === 'boolean'
                  ? data.isController
                  : typeof data.activeController?.isMe === 'boolean'
                    ? data.activeController.isMe
                    : (activeCtrlId ? activeCtrlId === myDeviceId : true);
            setControllerState(prev => ({
              ...prev,
              activeController: data.activeController,
              isController: isMe,
              isReadOnly: !isMe,
              takeoverWarning: null
            }));
          }
        } else if (data.type === 'clan_link_res') {
          if (data.success) {
            if (data.clan_secret) {
              setClanSecret(data.clan_secret);
            }
            setStatus('linked');
            setGuildId(data.guildId);
            fetchConfig();
            fetchDiscordInfo();
          } else {
            setError(data.error || 'Failed to link');
          }
        } else if (data.type === 'clan_unlink_res') {
          clearClanSecret();
          setStatus('unlinked');
          setGuildId(null);
          setConfig(null);
          setError(null);
          hasPromptedRef.current = false;
        } else if (data.type === 'clan_proxy_res' && (
          (typeof data.error === 'string' && (data.error.includes('Unauthorized') || data.error.includes('clan_secret'))) ||
          (typeof data.data?.error === 'string' && (data.data.error.includes('Unauthorized') || data.data.error.includes('clan_secret')))
        )) {
          clearClanSecret();
          setStatus('unlinked');
          setError(null);
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'get_config') {
          setLoadingConfig(false);
          const configError = data.error || (data.data && !data.data.success ? data.data.error : null);
          const fetchedConfig = data.data?.config;

          if (configError || !fetchedConfig) {
            if (isDevAdminActive && guildId) {
              const currentG = devGuilds.find(g => g.id === guildId);
              const fallbackConfig = sanitizeClanConfig({
                guildId,
                name: currentG?.name || 'Discord Server',
                clanTag: '',
                leaderRoleId: null
              });
              setConfig(fallbackConfig);
              lastSavedConfigRef.current = JSON.parse(JSON.stringify(fallbackConfig));
              setError(null);
            } else {
              const err = configError || 'Empty or invalid configuration returned from bot/server';
              setError(err);
              const isExpectedOrOffline =
                err.includes('Слишком много запросов') ||
                err.includes('429') ||
                err.includes('Not linked or bot offline') ||
                err.includes('бот не в сети') ||
                err.includes('Timeout waiting for bot') ||
                err.includes('Unauthorized');
              if (!isExpectedOrOffline) {
                reportClanErrorToTelegram('Failed to load clan configuration', `Error: ${err}\nGuild ID: ${guildId || 'Unknown'}`);
              }
            }
          } else {
            setError(null);
            const sanitized = sanitizeClanConfig(fetchedConfig);
            const hasLocalEditsInFlight = (lastLocalEditTimeRef.current > lastSaveDispatchTimeRef.current);
            const isUserTyping = typeof document !== 'undefined' && document.activeElement &&
              (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA');

            if (latestConfigRef.current && (pendingConfigRef.current || saveTimerRef.current || hasLocalEditsInFlight || isUserTyping)) {
              setConfig(prev => ({
                ...sanitized,
                ...prev,
                configAuditLogJson: sanitized.configAuditLogJson || prev?.configAuditLogJson,
                managerUserId: sanitized.managerUserId || prev?.managerUserId
              }));
            } else {
              setConfig(sanitized);
              lastSavedConfigRef.current = JSON.parse(JSON.stringify(sanitized));
            }
            if (sanitized?.discordLink && sanitized.discordLink.trim()) {
              setCheckingInvite(true);
              setInviteStatus('checking');
              lastVerifiedLinkRef.current = sanitized.discordLink.trim();
              ws.send(JSON.stringify({
                type: 'clan',
                action: 'proxy',
                reqId: 'check_discord_invite',
                payload: {
                  action: 'check_discord_invite',
                  inviteUrl: sanitized.discordLink.trim()
                }
              }));
            }
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'update_config') {
          if (data.error || (data.data && data.data.error)) {
            const err = data.error || data.data.error;
            setError(err);
            setSaveStatus(`error: ${err}`);
            if (latestConfigRef.current) {
              pendingConfigRef.current = latestConfigRef.current;
            }
            setTimeout(() => setSaveStatus(null), 5000);
          } else {
            setSaveStatus('success');
            const sanitized = sanitizeClanConfig(data.data?.config || data.data);
            if (sanitized) {
              lastSavedConfigRef.current = JSON.parse(JSON.stringify(sanitized));
              const hasLocalEditsInFlight = (lastLocalEditTimeRef.current > lastSaveDispatchTimeRef.current);
              const isUserTyping = typeof document !== 'undefined' && document.activeElement &&
                (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA');

              if (!pendingConfigRef.current && !saveTimerRef.current && !hasLocalEditsInFlight && !isUserTyping) {
                setConfig(prev => {
                  if (!prev) return sanitized;
                  return {
                    ...prev,
                    ...sanitized,
                    configAuditLogJson: sanitized.configAuditLogJson || prev.configAuditLogJson,
                    managerUserId: sanitized.managerUserId || prev.managerUserId
                  };
                });
              }
            }
            setTimeout(() => setSaveStatus(null), 3000);
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'auto_setup') {
          if (data.error || (data.data && data.data.error)) {
            const err = data.error || data.data.error;
            setError(err);
            setSaveStatus(`error: ${err}`);
            setAutoSetupModalData(prev => prev ? { ...prev, status: 'error', error: err } : null);
          } else {
            setSaveStatus('success');
            if (data.data.discordInfo) setDiscordInfo(data.data.discordInfo);
            if (data.data.config) {
              const sanitized = sanitizeClanConfig(data.data.config);
              setConfig(sanitized);
              lastSavedConfigRef.current = JSON.parse(JSON.stringify(sanitized));
            }
            setAutoSetupModalData(prev => prev ? { ...prev, status: 'success', currentStep: 4 } : null);
            setTimeout(() => {
              setAutoSetupModalData(null);
              setSaveStatus(null);
            }, 2500);
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'sync_permissions') {
          if (data.error || (data.data && data.data.error)) {
            setError(data.error || data.data.error);
            setSaveStatus(`error: ${data.error || data.data.error}`);
          } else {
            setSaveStatus('success');
            setTimeout(() => setSaveStatus(null), 3000);
          }
        } else if (data.type === 'clan_proxy_res' && (data.reqId === 'get_roster' || (typeof data.reqId === 'string' && data.reqId.startsWith('get_roster_')))) {
          if (!data.error && data.data && data.data.success) {
            setRosterData(data.data);
            if (data.data.roster && Array.isArray(data.data.roster)) {
              saveCachedMembersMeta(data.data.roster);
            }
            if (data.data.dossiers && Array.isArray(data.data.dossiers)) {
              setDossiersData(data.data.dossiers);
              saveCachedMembersMeta(data.data.dossiers);
            }
          } else {
            setRosterData(prev => prev || { roster: [], roleNamesJson: '{}', customRolesJson: '[]' });
            if (data.error || (data.data && data.data.error)) {
              setError(data.error || data.data.error);
            }
          }
        } else if (data.type === 'clan_proxy_res' && (typeof data.reqId === 'string' && data.reqId.startsWith('get_member_dossier_'))) {
          if (!data.error && data.data?.success && data.data?.dossier) {
            const fetchedDos = data.data.dossier;
            saveCachedMembersMeta([fetchedDos]);
            setSelectedProfileForDossier(prev => (prev?.userId === fetchedDos.userId ? { ...prev, ...fetchedDos } : prev));
            setDossiersData(prev => {
              const arr = prev || [];
              const idx = arr.findIndex(d => d.userId === fetchedDos.userId);
              if (idx !== -1) {
                const copy = [...arr];
                copy[idx] = fetchedDos;
                return copy;
              }
              return [fetchedDos, ...arr];
            });
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'get_applications') {
          setLoadingApps(false);
          if (!data.error && data.data && data.data.success) {
            setApplicationsData(data.data.applications || []);
            saveCachedMembersMeta(data.data.applications || []);
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'get_ad_tickets') {
          setLoadingAdTickets(false);
          if (!data.error && data.data && data.data.success) {
            setAdTicketsData(data.data.tickets || []);
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'close_ad_ticket') {
          fetchAdTickets();
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'clear_ad_tickets') {
          setLoadingAdTickets(false);
          if (!data.error && data.data && data.data.success) {
            setAdTicketsData([]);
            addLog(t('clan_ad_tickets_cleared_log') || 'Журнал заявок на рекламу успешно очищен');
          } else {
            setError(data.error || (data.data && data.data.error) || t('msg_ad_tickets_clear_error', 'Ошибка очистки журнала заявок на рекламу'));
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'get_ticket_transcript') {
          setTranscriptModal(prev => ({
            ...prev,
            loading: false,
            html: data.data?.transcriptHtml || null,
            error: data.error || (data.data && !data.data.success ? (data.data.error || t('msg_transcript_error', 'Ошибка загрузки транскрипта')) : (!data.data?.transcriptHtml ? t('msg_transcript_not_found', 'Транскрипт не найден или еще формируется') : null))
          }));
        } else if (data.type === 'clan_proxy_res' && (data.reqId === 'get_stats' || (typeof data.reqId === 'string' && data.reqId.startsWith('get_stats_')))) {
          if (!data.error && data.data && data.data.success) {
            setStatsData(data.data.stats || []);
            saveCachedMembersMeta(data.data.stats || []);
            if (data.data.activityStats) {
              setActivityStatsData(data.data.activityStats);
            }
          } else {
            setStatsData(prev => prev || []);
            if (data.error || (data.data && data.data.error)) {
              setError(data.error || data.data.error);
            }
          }
        } else if (data.type === 'clan_proxy_res' && (data.reqId === 'get_clan_activity_stats' || (typeof data.reqId === 'string' && data.reqId.startsWith('get_clan_activity_stats_')))) {
          setLoadingActivityStats(false);
          if (!data.error && data.data && data.data.success && data.data.activityStats) {
            setActivityStatsData(data.data.activityStats);
          }
        } else if (data.type === 'clan_proxy_res' && (data.reqId === 'get_discord_info' || (typeof data.reqId === 'string' && data.reqId.startsWith('get_discord_info_')))) {
          if (!data.error && data.data && data.data.success) {
            setDiscordInfo({
              roles: data.data.roles,
              channels: data.data.channels,
              botHighestRolePosition: data.data.botHighestRolePosition ?? null,
              botHighestRoleName: data.data.botHighestRoleName ?? null
            });
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'get_active_votes') {
          if (!data.error && data.data && data.data.success) {
            setActiveVotes(data.data.votes);
          }
        } else if (data.type === 'clan_proxy_res' && (data.reqId === 'create_vote' || data.reqId === 'close_vote')) {
          if (!data.error && data.data && data.data.success) {
            addLog('Vote action success');
            ws.send(JSON.stringify({ type: 'clan', action: 'proxy', reqId: 'get_active_votes', payload: { action: 'get_active_votes' } }));
          } else {
            setError(data.error || (data.data && data.data.error));
          }
        } else if (data.type === 'clan_proxy_res' && (data.reqId === 'get_dynamic_voice' || (typeof data.reqId === 'string' && data.reqId.startsWith('get_dynamic_voice')))) {
          setLoadingVoice(false);
          if (!data.error && data.data && data.data.success) {
            setDynamicVoiceData({
              config: data.data.config || { enabled: false, categoryId: '', generatorChannelId: '', template: `🔊 ${t('clan_voice_party_tpl', 'Пати')} {user}`, defaultLimit: 0 },
              activeRooms: data.data.activeRooms || [],
              channels: data.data.channels || []
            });
            if (data.data.channels && data.data.channels.length > 0) {
              setDiscordInfo(prev => ({
                ...(prev || {}),
                roles: prev?.roles || [],
                channels: data.data.channels
              }));
            }
          } else {
            setDynamicVoiceData(prev => prev || {
              config: { enabled: false, categoryId: '', generatorChannelId: '', template: `🔊 ${t('clan_voice_party_tpl', 'Пати')} {user}`, defaultLimit: 0 },
              activeRooms: [],
              channels: discordInfo?.channels || []
            });
            setError(data.error || (data.data && data.data.error));
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'update_dynamic_voice') {
          setSaveStatus(data.error ? `error: ${data.error}` : 'success');
          if (!data.error && data.data && data.data.success) {
            setDynamicVoiceData(prev => ({
              ...prev,
              config: data.data.config
            }));
            setTimeout(() => setSaveStatus(null), 3000);
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'auto_setup_dynamic_voice') {
          setVoiceActionLoading(false);
          setSaveStatus(data.error ? `error: ${data.error}` : 'success');
          if (!data.error && data.data && data.data.success) {
            setDynamicVoiceData(prev => ({
              ...prev,
              config: data.data.config,
              channels: data.data.channels || prev?.channels || []
            }));
            fetchDiscordInfo();
            setTimeout(() => setSaveStatus(null), 3000);
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'manage_dynamic_room') {
          setVoiceActionLoading(false);
          if (data.error || (data.data && data.data.error)) {
            setError(data.error || data.data.error);
          } else {
            fetchDynamicVoice();
          }
        } else if (data.type === 'clan_proxy_res' && (data.reqId === 'rename_discord_role' || data.reqId === 'delete_discord_role')) {
          if (!data.error && data.data && data.data.success && data.data.roles) {
            setDiscordInfo(prev => ({ ...(prev || {}), roles: data.data.roles, channels: prev?.channels || [] }));
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId && (data.reqId === 'create_single_role' || data.reqId.startsWith('create_single_role_'))) {
          if (createRoleTimeoutRef.current) {
            clearTimeout(createRoleTimeoutRef.current);
            createRoleTimeoutRef.current = null;
          }
          setCreatingRoleKey(null);
          if (!data.error && data.data && data.data.success) {
            if (data.data.roles) {
              setDiscordInfo(prev => ({ ...(prev || {}), roles: data.data.roles, channels: prev?.channels || [] }));
            }
            if (data.data.config) {
              setConfig(sanitizeClanConfig(data.data.config));
            }
            setSaveStatus('success');
            setTimeout(() => setSaveStatus(null), 2500);
          } else {
            setError(data.error || (data.data && data.data.error));
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'factory_reset') {
          setIsResetting(false);
          setShowResetModal(false);
          if (!data.error && data.data && data.data.success) {
            if (data.data.config) {
              setConfig(sanitizeClanConfig(data.data.config));
            }
            const resetSecs = data.data.resetSections || [];
            if (resetSecs.length === 0 || resetSecs.includes('recruitment') || resetSecs.includes('applications')) {
              setApplicationsData([]);
              fetchApplications();
            }
            if (resetSecs.length === 0 || resetSecs.includes('roles')) {
              fetchRoster();
              fetchDossiers();
            }
            fetchDiscordInfo();
            setSaveStatus('success');
            setTimeout(() => setSaveStatus(null), 3000);
          } else {
            setError(data.error || (data.data && data.data.error));
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'clear_applications') {
          setLoadingApps(false);
          if (!data.error && data.data && data.data.success) {
            setApplicationsData([]);
            addLog(t('clan_recruitment_apps_cleared_log') || 'Журнал заявок в клан успешно очищен');
          } else {
            setError(data.error || (data.data && data.data.error) || t('msg_logs_clear_error', 'Ошибка очистки журнала заявок'));
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'move_roles_up') {
          setMovingRoles(false);
          if (!data.error && data.data && data.data.success) {
            addLog(`${t('log_roles_moved_success', 'Успешно перемещено ролей вверх в Discord: ')}${data.data.movedCount}`);
            if (data.data.roles) {
              setDiscordInfo(prev => ({ ...(prev || {}), roles: data.data.roles }));
            }
          } else {
            setError(data.error || (data.data && data.data.error) || t('msg_roles_move_error', 'Ошибка перемещения ролей в Discord'));
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'create_log_channel') {
          setCreatingLogChannel(false);
          if (!data.error && data.data && data.data.success) {
            if (data.data.channels) {
              setDiscordInfo(prev => ({ ...(prev || {}), roles: prev?.roles || [], channels: data.data.channels }));
            }
            if (data.data.channel) {
              const newChannelId = data.data.channel.id;
              setConfig(prev => {
                if (!prev) return prev;
                let logCfg = {};
                try {
                  if (prev.loggingConfigJson) {
                    logCfg = typeof prev.loggingConfigJson === 'string' ? JSON.parse(prev.loggingConfigJson) : prev.loggingConfigJson;
                  }
                } catch (e) {
                  console.error('[Auto-caught Error]', e);
                }
                logCfg.defaultChannelId = newChannelId;
                if (logCfg.enabled === undefined) logCfg.enabled = true;
                const updatedConfig = {
                  ...prev,
                  loggingConfigJson: JSON.stringify(logCfg)
                };
                autoSaveConfig(updatedConfig);
                return updatedConfig;
              });
            }
            setSaveStatus('success');
            setTimeout(() => setSaveStatus(null), 3000);
          } else {
            setError(data.error || (data.data && data.data.error));
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'create_discord_invite') {
          setCreatingInvite(false);
          if (!data.error && data.data && data.data.success && data.data.inviteUrl) {
            const newUrl = data.data.inviteUrl;
            const curCfg = latestConfigRef.current;
            let currentRConfig = {};
            try { if (curCfg?.recruitmentConfigJson) currentRConfig = JSON.parse(curCfg.recruitmentConfigJson); } catch (e) { console.error('[Auto-caught Error]', e); }
            const isRecLinkEmpty = !currentRConfig.link || !currentRConfig.link.trim();

            setConfig(prev => {
              if (!prev) return prev;
              let rConf = {};
              try { if (prev.recruitmentConfigJson) rConf = JSON.parse(prev.recruitmentConfigJson); } catch (e) { console.error('[Auto-caught Error]', e); }
              const shouldUpdateRConfig = !rConf.link || !rConf.link.trim();
              const updated = {
                ...prev,
                discordLink: newUrl,
                ...(shouldUpdateRConfig ? { recruitmentConfigJson: JSON.stringify({ ...rConf, link: newUrl }) } : {})
              };
              lastSavedConfigRef.current = JSON.parse(JSON.stringify(updated));
              autoSaveConfig(updated, true);
              return updated;
            });
            setInviteStatus('valid');
            setInviteDetails(data.data.invite || null);
            lastVerifiedLinkRef.current = newUrl;
            if (isRecLinkEmpty) {
              setRecruitmentInviteStatus('valid');
              setRecruitmentInviteDetails(data.data.invite || data.data || null);
              lastVerifiedRecruitmentLinkRef.current = newUrl;
            }
            setSaveStatus('success');
            setTimeout(() => setSaveStatus(null), 3000);
            addLog(`Permanent invite created: ${newUrl}`);
          } else {
            setError(data.error || (data.data && data.data.error) || 'Failed to create invite');
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'check_discord_invite') {
          setCheckingInvite(false);
          if (!data.error && data.data) {
            const isValid = Boolean(data.data.valid);
            const status = isValid ? 'valid' : 'invalid';
            const details = data.data.invite || data.data || null;
            setInviteStatus(status);
            setInviteDetails(isValid ? details : null);

            const curCfg = latestConfigRef.current;
            let rcLink = '';
            try { if (curCfg?.recruitmentConfigJson) rcLink = JSON.parse(curCfg.recruitmentConfigJson)?.link; } catch (e) { console.error('[Auto-caught Error]', e); }
            const currentRecLink = (rcLink || curCfg?.discordLink || '').trim();
            if (currentRecLink && currentRecLink === lastVerifiedLinkRef.current) {
              setRecruitmentInviteStatus(status);
              setRecruitmentInviteDetails(isValid ? details : null);
              lastVerifiedRecruitmentLinkRef.current = lastVerifiedLinkRef.current;
            }
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'get_member_dossiers') {
          setLoadingDossiers(false);
          if (!data.error && data.data && data.data.success) {
            setDossiersData(data.data.dossiers || []);
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'create_recruitment_invite') {
          setCreatingRecruitmentInvite(false);
          if (!data.error && data.data && data.data.success) {
            const newUrl = data.data.inviteUrl;
            const curCfg = latestConfigRef.current;
            const isMainLinkEmpty = !curCfg?.discordLink || !curCfg?.discordLink.trim();

            setConfig(prev => {
              if (!prev) return prev;
              let currentRConfig = {};
              try { if (prev.recruitmentConfigJson) currentRConfig = JSON.parse(prev.recruitmentConfigJson); } catch (e) { console.error('[Auto-caught Error]', e); }
              const newRConfig = { ...currentRConfig, link: newUrl };
              const shouldUpdateMainLink = !prev.discordLink || !prev.discordLink.trim();
              const updated = {
                ...prev,
                recruitmentConfigJson: JSON.stringify(newRConfig),
                ...(shouldUpdateMainLink ? { discordLink: newUrl } : {})
              };
              lastSavedConfigRef.current = JSON.parse(JSON.stringify(updated));
              autoSaveConfig(updated, true);
              return updated;
            });
            setRecruitmentInviteStatus('valid');
            setRecruitmentInviteDetails(data.data.invite || data.data || null);
            lastVerifiedRecruitmentLinkRef.current = newUrl;
            if (isMainLinkEmpty) {
              setInviteStatus('valid');
              setInviteDetails(data.data.invite || null);
              lastVerifiedLinkRef.current = newUrl;
            }
            setSaveStatus('success');
            setTimeout(() => setSaveStatus(null), 3000);
            addLog(`Recruitment invite created: ${newUrl}`);
          } else {
            setError(data.error || (data.data && data.data.error) || 'Failed to create recruitment invite');
          }
        } else if (data.type === 'clan_proxy_res' && data.reqId === 'check_recruitment_invite') {
          setCheckingRecruitmentInvite(false);
          if (!data.error && data.data) {
            const isValid = Boolean(data.data.valid);
            const status = isValid ? 'valid' : 'invalid';
            const details = data.data.invite || data.data || null;
            setRecruitmentInviteStatus(status);
            setRecruitmentInviteDetails(isValid ? details : null);

            const mainLink = (latestConfigRef.current?.discordLink || '').trim();
            if (mainLink && mainLink === lastVerifiedRecruitmentLinkRef.current) {
              setInviteStatus(status);
              setInviteDetails(isValid ? details : null);
              lastVerifiedLinkRef.current = lastVerifiedRecruitmentLinkRef.current;
            }
          }
        } else if (data.type === 'clan_event') {
          if (data.event === 'roles_updated' && data.data?.roles) {
            setDiscordInfo(prev => ({
              ...(prev || {}),
              roles: data.data.roles
            }));
            addLog('Discord roles auto-updated from server');
          } else if (data.event === 'channels_updated' && data.data?.channels) {
            setDiscordInfo(prev => ({
              ...(prev || {}),
              channels: data.data.channels
            }));
            addLog('Discord channels auto-updated from server');
          } else if (data.event === 'ad_price_click') {
            const clicks = data.data?.priceClicks;
            if (typeof clicks === 'number') {
              setConfig(prev => {
                let parsed = {};
                try {
                  if (prev?.adConfigJson) {
                    parsed = typeof prev.adConfigJson === 'string' ? JSON.parse(prev.adConfigJson) : prev.adConfigJson;
                  }
                } catch {}
                return {
                  ...prev,
                  adConfigJson: JSON.stringify({ ...parsed, priceClicks: clicks })
                };
              });
              addLog(`[Реклама] Зафиксирован клик по цене в Discord: всего просмотров ${clicks}`);
            }
          }
        }
      } catch (err) {
        console.error('[Auto-caught Error]', err);
      }
    };

    ws.addEventListener('message', handleMessage);

    if (isDevAdminActive) {
      ctxRef.current.addLog('Initiating developer handshake...');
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
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'clan', action: 'dev_auth_init', deviceId }));
        }
      })();
    } else if (ws.readyState === WebSocket.OPEN) {
      ctxRef.current.addLog('Sending initial get_status request');
      let cancelled = false;
      hydrateClanSecret().then((secret) => {
        if (!cancelled && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'clan', action: 'get_status', clan_secret: secret || undefined }));
        }
      }).catch(() => {
        if (!cancelled && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'clan', action: 'get_status' }));
        }
      });
      return () => {
        cancelled = true;
        ws.removeEventListener('message', handleMessage);
      };
    }

    return () => ws.removeEventListener('message', handleMessage);
  }, [ws, wsStatus, isDevAdminActive]);
}
