import React, { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  RefreshCw, Check, AlertTriangle, Users, Lock, ArrowRightLeft
} from 'lucide-react';
import { ClanManagerContext } from './ClanManagerContext';
import { useNetwork } from '../contexts/NetworkContext';
import { useNotification } from '../contexts/NotificationContext';
import { useDevMode } from './hooks/useDevMode';
import { useClanNetwork } from './hooks/useClanNetwork';
import { getCachedClanSecret } from '../services/clanSecret';
import { RosterSkeleton } from '../components/SkeletonLoader';
import { lockBodyScroll, unlockBodyScroll } from '../utils/scrollLock';
import StaticTabFallback from './clanManager/components/StaticTabFallback';
import ClanOnboardingView from './clanManager/components/ClanOnboardingView';
import ClanDevGuildPicker, { ClanDevGuildFallbackPicker } from './clanManager/components/ClanDevGuildPicker';
import ClanSidebar from './clanManager/components/ClanSidebar';
import ClanSearchResults from './clanManager/components/ClanSearchResults';
import {
  DEFAULT_BAD_WORDS,
  isBotConfigured,
  getLoggingEventGroups,
  getClanTabs,
  getBotConfigGroups,
  getAllTabs,
  getModSubTabs,
  getAdsSubTabs,
  getSteamProfileUrl,
  openExternalUrl
} from './clanManager/utils/clanConfigUtils';
import {
  levenshteinDistance,
  fuzzyMatchScore,
  getBotSettingSearchScore,
  createBotSearchIndex
} from './clanManager/utils/clanSearch';
import { reportClanErrorToTelegram } from './clanManager/utils/clanErrorReporter';
import { buildLivePreviewData } from './clanManager/utils/clanPreviewBuilder';
import { ToggleSwitch } from './clanManager/components/ToggleSwitch';
import { useClanConfigSync } from './clanManager/hooks/useClanConfigSync';
import { useClanRolesActions } from './clanManager/hooks/useClanRolesActions';
import { useClanModerationActions } from './clanManager/hooks/useClanModerationActions';
import { useClanWsHandler } from './clanManager/hooks/useClanWsHandler';

// Lazy-loaded tabs (20 separate JS chunks)
const GeneralTab = lazy(() => import('./ClanManagerTabs/GeneralTab'));
const RolesTab = lazy(() => import('./ClanManagerTabs/RolesTab'));
const MemberRolesTab = lazy(() => import('./ClanManagerTabs/MemberRolesTab'));
const ChannelsTab = lazy(() => import('./ClanManagerTabs/ChannelsTab'));
const PermissionsTab = lazy(() => import('./ClanManagerTabs/PermissionsTab'));
const VoiceTab = lazy(() => import('./ClanManagerTabs/VoiceTab'));
const RecruitmentTab = lazy(() => import('./ClanManagerTabs/RecruitmentTab'));
const VotesTab = lazy(() => import('./ClanManagerTabs/VotesTab'));
const AdsTab = lazy(() => import('./ClanManagerTabs/AdsTab'));
const RosterTab = lazy(() => import('./ClanManagerTabs/RosterTab'));
const StatsTab = lazy(() => import('./ClanManagerTabs/StatsTab'));
const RustStatsTab = lazy(() => import('./ClanManagerTabs/RustStatsTab'));
const LogsTab = lazy(() => import('./ClanManagerTabs/LogsTab'));
const ModerationTab = lazy(() => import('./ClanManagerTabs/ModerationTab'));
const ApplicationsTab = lazy(() => import('./ClanManagerTabs/ApplicationsTab'));
const AdTicketsTab = lazy(() => import('./ClanManagerTabs/AdTicketsTab'));
const SupportTab = lazy(() => import('./ClanManagerTabs/SupportTab'));
const PanelsTab = lazy(() => import('./ClanManagerTabs/PanelsTab'));
const GiveawaysTab = lazy(() => import('./ClanManagerTabs/GiveawaysTab'));
const StreamAlertsTab = lazy(() => import('./ClanManagerTabs/StreamAlertsTab'));
const EconomyShopTab = lazy(() => import('./ClanManagerTabs/EconomyShopTab'));

// Lazy-loaded modals & companion preview panel
const SetupWizard = lazy(() => import('../components/SetupWizard'));
const MemberDossierModal = lazy(() => import('../components/MemberDossierModal'));
const TicketTranscriptModal = lazy(() => import('../components/TicketTranscriptModal'));
const DiscordCompanionPanel = lazy(() => import('./clanManager/components/modals/DiscordCompanionPanel'));
const RoleSyncProgressModal = lazy(() => import('./clanManager/components/modals/RoleSyncProgressModal'));
const AutoSetupProgressModal = lazy(() => import('./clanManager/components/modals/AutoSetupProgressModal'));
const FactoryResetModal = lazy(() => import('./clanManager/components/modals/FactoryResetModal'));
const UserWarningsModal = lazy(() => import('./clanManager/components/modals/UserWarningsModal'));
const VoiceRoomLimitModal = lazy(() => import('./clanManager/components/modals/VoiceRoomLimitModal'));

export {
  DEFAULT_BAD_WORDS,
  isBotConfigured,
  levenshteinDistance,
  fuzzyMatchScore,
  getBotSettingSearchScore,
  reportClanErrorToTelegram,
  ToggleSwitch
};

const ALL_RESET_SECTIONS = [
  'roles', 'channels', 'permissions', 'voice', 'recruitment', 'applications', 'ads', 'logging', 'moderation', 'general'
];

export default function ClanManager() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { addNotification } = useNotification();
  const { ws: rawWs, status: wsStatus, deviceId: networkDeviceId, hwid: networkHwid, reconnect } = useNetwork();

  const networkHwidRef = useRef(networkDeviceId || networkHwid);
  useEffect(() => { networkHwidRef.current = networkDeviceId || networkHwid; }, [networkDeviceId, networkHwid]);

  const [status, setStatus] = useState('checking');
  const [connectTimedOut, setConnectTimedOut] = useState(false);

  useEffect(() => {
    if (status !== 'checking') {
      setConnectTimedOut(false);
      return undefined;
    }
    const timer = setTimeout(() => setConnectTimedOut(true), 12000);
    return () => clearTimeout(timer);
  }, [status]);
  const [guildId, setGuildId] = useState(null);
  const guildIdRef = useRef(guildId);
  useEffect(() => { guildIdRef.current = guildId; }, [guildId]);

  const {
    isDevAdminActive,
    activeDevGuildIdRef,
    isDevAuthenticated,
    setIsDevAuthenticated,
    devGuilds,
    setDevGuilds,
    devShowServerGrid,
    setDevShowServerGrid,
    isGuildDropdownOpen,
    setIsGuildDropdownOpen,
    guildSearchQuery,
    setGuildSearchQuery,
    loadingDevGuilds,
    setLoadingDevGuilds
  } = useDevMode();

  const ws = useClanNetwork(rawWs, isDevAdminActive, activeDevGuildIdRef, guildIdRef);

  const [linkCode, setLinkCode] = useState('');
  const [error, setError] = useState('');
  const [lastLinkAttempt, setLastLinkAttempt] = useState(0);
  const [copiedCommand, setCopiedCommand] = useState(false);

  const [config, setConfig] = useState(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [saveStatus, setSaveStatus] = useState(null);
  const [aiPreviewOverride, setAiPreviewOverride] = useState(null);
  const [viewMode, setViewMode] = useState('clan');
  const [activeTab, setActiveTabRaw] = useState('roster');
  const [modSubTab, setModSubTab] = useState('antiMention');
  const [isModExpanded, setIsModExpanded] = useState(true);
  const [recruitmentSubTab, setRecruitmentSubTab] = useState('message');
  const [adsSubTab, setAdsSubTab] = useState('panel');

  const [rosterData, setRosterData] = useState(null);
  const [statsData, setStatsData] = useState(null);
  const [activityStatsData, setActivityStatsData] = useState(null);
  const [, setLoadingActivityStats] = useState(false);
  const [discordInfo, setDiscordInfo] = useState(null);
  const [activeVotes, setActiveVotes] = useState(null);
  const [showSetupWizard, setShowSetupWizard] = useState(false);
  const hasPromptedRef = useRef(false);

  const [dynamicVoiceData, setDynamicVoiceData] = useState(null);
  const [loadingVoice, setLoadingVoice] = useState(false);
  const [voiceActionLoading, setVoiceActionLoading] = useState(false);
  const [creatingRoleKey, setCreatingRoleKey] = useState(null);
  const createRoleTimeoutRef = useRef(null);
  const [creatingLogChannel, setCreatingLogChannel] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetSections, setResetSections] = useState(ALL_RESET_SECTIONS);
  const [isResetting, setIsResetting] = useState(false);
  const [syncModalData, setSyncModalData] = useState(null);
  const [editingRoomLimit, setEditingRoomLimit] = useState(null);
  const [autoSetupModalData, setAutoSetupModalData] = useState(null);

  const [inviteStatus, setInviteStatus] = useState(null);
  const [inviteDetails, setInviteDetails] = useState(null);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [checkingInvite, setCheckingInvite] = useState(false);
  const lastVerifiedLinkRef = useRef('');
  const lastVerifiedRecruitmentLinkRef = useRef('');
  const lastSavedConfigRef = useRef(null);

  const [recruitmentInviteStatus, setRecruitmentInviteStatus] = useState(null);
  const [recruitmentInviteDetails, setRecruitmentInviteDetails] = useState(null);
  const [creatingRecruitmentInvite, setCreatingRecruitmentInvite] = useState(false);
  const [checkingRecruitmentInvite, setCheckingRecruitmentInvite] = useState(false);
  const [movingRoles, setMovingRoles] = useState(false);

  const [statsSortField, setStatsSortField] = useState('voiceTime');
  const [statsSortOrder, setStatsSortOrder] = useState('desc');
  const [newBadWordInput, setNewBadWordInput] = useState('');

  const [applicationsData, setApplicationsData] = useState([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [appFilter, setAppFilter] = useState('ALL');
  const [appSearch, setAppSearch] = useState('');
  const [transcriptModal, setTranscriptModal] = useState({ isOpen: false, loading: false, html: null, app: null, error: null });

  const [adTicketsData, setAdTicketsData] = useState([]);
  const [loadingAdTickets, setLoadingAdTickets] = useState(false);

  const [selectedUserForWarns, setSelectedUserForWarns] = useState(null);
  const [userWarningsList, setUserWarningsList] = useState([]);
  const [loadingUserWarnings, setLoadingUserWarnings] = useState(false);
  const [newWarnReason, setNewWarnReason] = useState('');
  const [warnModerator, setWarnModerator] = useState(() => localStorage.getItem('clan_warn_moderator') || '');
  const [warnActionLoading, setWarnActionLoading] = useState(false);
  const [clanWarnings, setClanWarnings] = useState([]);
  const [loadingClanWarnings, setLoadingClanWarnings] = useState(false);

  const [dossiersData, setDossiersData] = useState([]);
  const [, setLoadingDossiers] = useState(false);
  const [selectedProfileForDossier, setSelectedProfileForDossier] = useState(null);

  const [showDiscordLivePreview, setShowDiscordLivePreview] = useState(true);
  const [previewVoteIndex, setPreviewVoteIndex] = useState(0);

  const checkIsFullScreen = () => {
    if (typeof window === 'undefined') return false;
    return Boolean(document.fullscreenElement) || Boolean(
      window.innerWidth >= 1200 || (window.screen && window.outerWidth >= (window.screen.availWidth - 40))
    );
  };
  const [isFullScreenWindow, setIsFullScreenWindow] = useState(checkIsFullScreen);
  useEffect(() => {
    const onResize = () => setIsFullScreenWindow(checkIsFullScreen());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const [botSearchQuery, setBotSearchQuery] = useState('');
  const prevTabBeforeSearch = useRef('general');

  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;
  const saveTimerRef = useRef(null);
  const lastSaveTimeRef = useRef(0);
  const lastSaveDispatchTimeRef = useRef(0);
  const lastLocalEditTimeRef = useRef(0);
  const pendingConfigRef = useRef(null);

  const latestVoiceConfigRef = useRef(dynamicVoiceData?.config);
  latestVoiceConfigRef.current = dynamicVoiceData?.config;
  const voiceSaveTimerRef = useRef(null);
  const lastVoiceSaveTimeRef = useRef(0);
  const pendingVoiceConfigRef = useRef(null);

  const [controllerState, setControllerState] = useState({
    activeController: null,
    isController: true,
    isReadOnly: false,
    takeoverWarning: null
  });
  const takeoverCountdownRef = useRef(null);

  const isReadOnlyRef = useRef(false);
  isReadOnlyRef.current = Boolean(controllerState.isReadOnly);
  const warningsFetchedForGuildRef = useRef(null);
  const addLog = useCallback((msg) => {
    if (import.meta.env.DEV) console.log(`[ClanManager] ${msg}`);
  }, []);

  const setActiveTab = useCallback((tab, subCategory) => {
    if (tab !== 'recruitment') setAiPreviewOverride(null);
    if (tab === 'applications' && subCategory === 'ads') {
      setActiveTabRaw('ad_tickets');
      return;
    }
    setActiveTabRaw(tab);
    if (tab === 'recruitment' && subCategory) setRecruitmentSubTab(subCategory);
    if (tab === 'ads' && subCategory) setAdsSubTab(subCategory);
  }, []);

  const handleBotSearchChange = useCallback((query) => {
    setBotSearchQuery(query);
    if (query.trim().length > 0) {
      if (activeTab !== 'search') {
        prevTabBeforeSearch.current = activeTab;
        setActiveTab('search');
      }
    } else if (activeTab === 'search') {
      setActiveTab(prevTabBeforeSearch.current || 'general');
    }
  }, [activeTab, setActiveTab]);

  const handleBotSearchClear = useCallback(() => {
    setBotSearchQuery('');
    if (activeTab === 'search') {
      setActiveTab(prevTabBeforeSearch.current || 'general');
    }
  }, [activeTab, setActiveTab]);

  const handleTakeControl = useCallback(() => {
    if (!ws || wsStatus !== 'online') return;
    const clanSecret = getCachedClanSecret() || undefined;
    ws.send(JSON.stringify({ type: 'clan', action: 'take_control', clan_secret: clanSecret }));
    addLog('Запрос на перехват управления программой отправлен на сервер...');
  }, [ws, wsStatus, addLog]);

  // AFK inactivity tracker (5 min)
  const configSyncRef = useRef(null);
  const lastActivityRef = useRef(Date.now());
  useEffect(() => {
    const updateActivity = () => { lastActivityRef.current = Date.now(); };
    const trackedEvents = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'];
    trackedEvents.forEach(evt => window.addEventListener(evt, updateActivity, { passive: true }));

    const afkTimer = setInterval(() => {
      if (Date.now() - lastActivityRef.current >= 5 * 60 * 1000) {
        try { configSyncRef.current?.flushSave?.(); } catch {}
        if (rawWs && rawWs.readyState === WebSocket.OPEN) {
          try { rawWs.send(JSON.stringify({ type: 'clan', action: 'session_leave' })); } catch {}
        }
        addNotification(
          t('clan_afk_timeout', 'Сессия управления кланом закрыта из-за 5 минут неактивности. Вы перенаправлены на главную страницу.'),
          'info',
          10000,
          'AFK System'
        );
        navigate('/');
      }
    }, 5000);

    return () => {
      trackedEvents.forEach(evt => window.removeEventListener(evt, updateActivity));
      clearInterval(afkTimer);
      if (rawWs && rawWs.readyState === WebSocket.OPEN) {
        try { rawWs.send(JSON.stringify({ type: 'clan', action: 'session_leave' })); } catch {}
      }
    };
  }, [rawWs, navigate, addNotification, t]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (voiceSaveTimerRef.current) clearTimeout(voiceSaveTimerRef.current);
      if (takeoverCountdownRef.current) clearInterval(takeoverCountdownRef.current);
      if (createRoleTimeoutRef.current) clearTimeout(createRoleTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!autoSetupModalData || autoSetupModalData.status !== 'loading') return;
    const interval = setInterval(() => {
      setAutoSetupModalData(prev => {
        if (!prev || prev.status !== 'loading') return prev;
        return { ...prev, currentStep: prev.currentStep < 4 ? prev.currentStep + 1 : 4 };
      });
    }, 1100);
    return () => clearInterval(interval);
  }, [autoSetupModalData?.status]);

  const sendProxyAction = useCallback((action, payload = {}) => {
    return new Promise((resolve) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        resolve({ success: false, error: 'WebSocket not connected' });
        return;
      }
      const reqId = `${action}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const timeout = setTimeout(() => {
        cleanup();
        resolve({ success: false, error: t('msg_timeout_bot', 'Таймаут ожидания ответа бота') });
      }, 25000);

      const onMsg = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'clan_proxy_res' && msg.reqId === reqId) {
            cleanup();
            resolve(msg.data || msg);
          }
        } catch (e) {
          console.error('[Auto-caught Error]', e);
        }
      };

      const cleanup = () => {
        clearTimeout(timeout);
        ws.removeEventListener('message', onMsg);
      };

      ws.addEventListener('message', onMsg);
      const clanSecret = getCachedClanSecret() || undefined;
      ws.send(JSON.stringify({
        type: 'clan',
        action: 'proxy',
        reqId,
        clan_secret: clanSecret,
        targetGuildId: (isDevAdminActive && activeDevGuildIdRef.current) ? activeDevGuildIdRef.current : undefined,
        payload: { action, ...payload }
      }));
    });
  }, [ws, t, isDevAdminActive, activeDevGuildIdRef]);

  const sendClanProxy = useCallback((reqId, payload) => {
    if (!ws || wsStatus !== 'online') return false;
    const clanSecret = getCachedClanSecret() || undefined;
    ws.send(JSON.stringify({
      type: 'clan',
      action: 'proxy',
      reqId,
      clan_secret: clanSecret,
      targetGuildId: (isDevAdminActive && activeDevGuildIdRef.current) ? activeDevGuildIdRef.current : undefined,
      payload
    }));
    return true;
  }, [ws, wsStatus, isDevAdminActive, activeDevGuildIdRef]);

  const currentActiveGuildId = (isDevAdminActive && activeDevGuildIdRef.current) || guildId || 'global';

  const configSync = useClanConfigSync({
    t, ws, wsStatus, config, setConfig, setGuildId, guildIdRef, setStatus, setLoadingConfig,
    setSaveStatus, setError, setRosterData, setStatsData, setDynamicVoiceData, setApplicationsData,
    setClanWarnings, setDiscordInfo, setIsGuildDropdownOpen, setDevShowServerGrid, setLoadingDevGuilds,
    setShowSetupWizard, setAutoSetupModalData, setIsResetting, resetSections, linkCode, lastLinkAttempt,
    setLastLinkAttempt, inviteStatus, setInviteStatus, inviteDetails, setInviteDetails, creatingInvite,
    setCreatingInvite, setCheckingInvite, recruitmentInviteStatus, setRecruitmentInviteStatus,
    recruitmentInviteDetails, setRecruitmentInviteDetails, creatingRecruitmentInvite,
    setCreatingRecruitmentInvite, setCheckingRecruitmentInvite, isDevAdminActive, isDevAuthenticated,
    activeDevGuildIdRef, hasPromptedRef, latestConfigRef, saveTimerRef, lastSaveTimeRef,
    lastSaveDispatchTimeRef, lastLocalEditTimeRef, pendingConfigRef, lastSavedConfigRef,
    lastVerifiedLinkRef, lastVerifiedRecruitmentLinkRef, saveStatus, addLog, isReadOnlyRef
  });

  configSyncRef.current = configSync;
  const rolesActions = useClanRolesActions({
    t, ws, wsStatus, config, setConfig, discordInfo, creatingRoleKey, setCreatingRoleKey,
    createRoleTimeoutRef, setMovingRoles, setSaveStatus, isDevAdminActive, activeDevGuildIdRef,
    autoSaveConfig: configSync.autoSaveConfig, queueAutoSave: configSync.queueAutoSave,
    fetchDiscordInfo: configSync.fetchDiscordInfo, addLog
  });

  const modActions = useClanModerationActions({
    t, ws, wsStatus, config, rosterData, activeTab, setError, setSaveStatus, sendProxyAction,
    currentActiveGuildId, isDevAdminActive, activeDevGuildIdRef, setLoadingUserWarnings,
    setUserWarningsList, setLoadingClanWarnings, setClanWarnings, selectedUserForWarns,
    setSelectedUserForWarns, newWarnReason, setNewWarnReason, warnModerator, setWarnModerator,
    setWarnActionLoading, setLoadingActivityStats, setLoadingDossiers, setDossiersData,
    setSelectedProfileForDossier, setLoadingVoice, setDynamicVoiceData, setVoiceActionLoading,
    latestVoiceConfigRef, voiceSaveTimerRef, lastVoiceSaveTimeRef, pendingVoiceConfigRef,
    setCreatingLogChannel, setLoadingApps, setApplicationsData, setLoadingAdTickets,
    setAdTicketsData, setTranscriptModal, addLog
  });

  useClanWsHandler({
    ws,
    wsStatus,
    isDevAdminActive,
    ctx: {
      t, addLog, setIsDevAuthenticated, setLoadingDevGuilds, setError, setDevGuilds,
      activeDevGuildIdRef, setGuildId, setStatus, setDevShowServerGrid,
      fetchConfig: configSync.fetchConfig, fetchDiscordInfo: configSync.fetchDiscordInfo,
      networkHwidRef, setControllerState, takeoverCountdownRef, setConfig, hasPromptedRef,
      setLoadingConfig, guildId, devGuilds, lastSavedConfigRef, lastLocalEditTimeRef,
      lastSaveDispatchTimeRef, latestConfigRef, pendingConfigRef, saveTimerRef,
      setCheckingInvite, setInviteStatus, setInviteDetails, lastVerifiedLinkRef,
      setSaveStatus, setAutoSetupModalData, setRosterData,
      saveCachedMembersMeta: modActions.saveCachedMembersMeta, setDossiersData,
      setSelectedProfileForDossier, setLoadingApps, setApplicationsData, setLoadingAdTickets,
      setAdTicketsData, fetchAdTickets: modActions.fetchAdTickets, setTranscriptModal,
      setStatsData, setActivityStatsData, setLoadingActivityStats, setDiscordInfo,
      setActiveVotes, setLoadingVoice, setDynamicVoiceData, discordInfo,
      setVoiceActionLoading, fetchDynamicVoice: modActions.fetchDynamicVoice,
      createRoleTimeoutRef, setCreatingRoleKey, setIsResetting, setShowResetModal,
      fetchApplications: modActions.fetchApplications, fetchRoster: modActions.fetchRoster,
      fetchDossiers: modActions.fetchDossiers, setMovingRoles, setCreatingLogChannel,
      autoSaveConfig: configSync.autoSaveConfig, setCreatingInvite, setRecruitmentInviteStatus,
      setRecruitmentInviteDetails, lastVerifiedRecruitmentLinkRef, setLoadingDossiers,
      setCreatingRecruitmentInvite, setCheckingRecruitmentInvite
    }
  });

  // Tab data prefetch
  useEffect(() => {
    if (!ws || wsStatus !== 'online' || ws.readyState !== WebSocket.OPEN || status !== 'linked') return;
    if (activeTab === 'general' && config?.discordLink) {
      if (config.discordLink.trim() && config.discordLink.trim() !== lastVerifiedLinkRef.current) {
        configSync.verifyInvite(config.discordLink);
      }
    } else if (activeTab === 'applications') {
      modActions.fetchApplications();
      modActions.fetchAdTickets();
    } else if (activeTab === 'ads' || activeTab === 'ad_tickets') {
      modActions.fetchAdTickets();
    } else if (activeTab === 'recruitment') {
      modActions.fetchApplications();
      if (config?.recruitmentConfigJson) {
        try {
          const rc = JSON.parse(config.recruitmentConfigJson);
          const linkToCheck = rc.link || config.discordLink;
          if (linkToCheck) configSync.verifyRecruitmentInvite(linkToCheck);
        } catch {}
      } else if (config?.discordLink) {
        configSync.verifyRecruitmentInvite(config.discordLink);
      }
      if (!rosterData) {
        ws.send(JSON.stringify({ type: 'clan', action: 'proxy', reqId: `get_roster_${Date.now()}`, payload: { action: 'get_roster' } }));
      }
    } else if (activeTab === 'roster') {
      if (!rosterData) {
        ws.send(JSON.stringify({ type: 'clan', action: 'proxy', reqId: `get_roster_${Date.now()}`, payload: { action: 'get_roster' } }));
      }
      if (!dossiersData || dossiersData.length === 0) modActions.fetchDossiers();
      if (!statsData) {
        ws.send(JSON.stringify({ type: 'clan', action: 'proxy', reqId: `get_stats_${Date.now()}`, payload: { action: 'get_stats' } }));
      }
      if (!discordInfo) configSync.fetchDiscordInfo();
      if (!dynamicVoiceData) modActions.fetchDynamicVoice();
      if (warningsFetchedForGuildRef.current !== currentActiveGuildId) {
        warningsFetchedForGuildRef.current = currentActiveGuildId;
        modActions.fetchClanWarnings();
      }
    } else if (activeTab === 'stats') {
      if (!statsData) {
        ws.send(JSON.stringify({ type: 'clan', action: 'proxy', reqId: `get_stats_${Date.now()}`, payload: { action: 'get_stats' } }));
      }
      modActions.fetchActivityStats();
    } else if (activeTab === 'voice' && !dynamicVoiceData) {
      modActions.fetchDynamicVoice();
    } else if (activeTab === 'moderation') {
      if (!discordInfo) configSync.fetchDiscordInfo();
      modActions.fetchClanWarnings();
    } else if (
      ['roles', 'member_roles', 'channels', 'permissions', 'logs', 'recruitment', 'applications', 'votes', 'ads', 'panels', 'giveaways', 'stream_alerts', 'economy', 'rust_stats'].includes(activeTab) &&
      !discordInfo
    ) {
      configSync.fetchDiscordInfo();
    }
  }, [activeTab, ws, wsStatus, status, rosterData, statsData, discordInfo, dynamicVoiceData, config?.discordLink]);

  useEffect(() => {
    if (!selectedProfileForDossier?.userId || !ws || wsStatus !== 'online') return;
    if (selectedProfileForDossier.shootingRating === undefined && selectedProfileForDossier.claimedHours === undefined) {
      ws.send(JSON.stringify({
        type: 'clan',
        action: 'proxy',
        reqId: `get_member_dossier_${selectedProfileForDossier.userId}`,
        payload: { action: 'get_member_dossier', userId: selectedProfileForDossier.userId }
      }));
    }
  }, [selectedProfileForDossier?.userId, selectedProfileForDossier?.shootingRating, selectedProfileForDossier?.claimedHours, ws, wsStatus]);

  useEffect(() => {
    if (!selectedUserForWarns && !editingRoomLimit) return;
    lockBodyScroll();
    return () => { unlockBodyScroll(); };
  }, [selectedUserForWarns, editingRoomLimit]);

  const handleCloseDossier = useCallback(() => setSelectedProfileForDossier(null), []);
  const handleCopyCommand = useCallback(() => {
    navigator.clipboard.writeText('/hub_link');
    setCopiedCommand(true);
    setTimeout(() => setCopiedCommand(false), 2500);
  }, []);

  const loggingEventGroups = useMemo(() => getLoggingEventGroups(t), [t]);
  const adsSubTabs = useMemo(() => getAdsSubTabs(t), [t]);
  const modSubTabs = useMemo(() => getModSubTabs(t), [t]);

  const pendingAppsCount = useMemo(() => (
    Array.isArray(applicationsData) ? applicationsData.filter(a => a.status === 'PENDING').length : 0
  ), [applicationsData]);

  const openAdTicketsCount = useMemo(() => (
    Array.isArray(adTicketsData) ? adTicketsData.filter(item => item.status === 'OPEN').length : 0
  ), [adTicketsData]);

  const clanTabs = useMemo(() => getClanTabs(t, { pendingAppsCount, openAdTicketsCount, activeTab }), [t, pendingAppsCount, openAdTicketsCount, activeTab]);
  const botConfigGroups = useMemo(() => getBotConfigGroups(t), [t]);
  const tabs = useMemo(() => getAllTabs(t, { pendingAppsCount, openAdTicketsCount, activeTab }), [t, pendingAppsCount, openAdTicketsCount, activeTab]);
  const botSearchIndex = useMemo(() => createBotSearchIndex(t), [t]);

  const filteredBotSettings = useMemo(() => {
    if (!botSearchQuery.trim()) return botSearchIndex;
    return botSearchIndex
      .map(item => ({ item, score: getBotSettingSearchScore(item, botSearchQuery) }))
      .filter(x => x.score >= 20)
      .sort((a, b) => b.score - a.score)
      .map(x => x.item);
  }, [botSearchIndex, botSearchQuery]);

  const previewData = useMemo(() => buildLivePreviewData({
    activeTab, config, discordInfo, rosterData, recruitmentSubTab,
    adsSubTab, previewVoteIndex, aiPreviewOverride, t
  }), [activeTab, config, discordInfo, rosterData, recruitmentSubTab, adsSubTab, previewVoteIndex, aiPreviewOverride, t]);

  const isCompanionWindowVisible = Boolean(previewData);

  const selectedUserApplications = useMemo(() => {
    if (!selectedProfileForDossier?.userId || !Array.isArray(applicationsData)) return [];
    const uid = selectedProfileForDossier.userId;
    return applicationsData.filter(a => a.userId === uid || a.applicantId === uid);
  }, [applicationsData, selectedProfileForDossier?.userId]);

  const selectedUserVotes = useMemo(() => {
    if (!selectedProfileForDossier?.userId || !Array.isArray(activeVotes)) return [];
    const uid = selectedProfileForDossier.userId;
    return activeVotes.filter(v => {
      try {
        const voters = v.votersJson ? JSON.parse(v.votersJson) : [];
        return voters.some(vt => (typeof vt === 'string' ? vt : vt.userId) === uid);
      } catch {
        return false;
      }
    });
  }, [activeVotes, selectedProfileForDossier?.userId]);

  const selectedUserWarnings = useMemo(() => {
    if (!selectedProfileForDossier?.userId || !Array.isArray(clanWarnings)) return [];
    return clanWarnings.filter(w => w.userId === selectedProfileForDossier.userId);
  }, [clanWarnings, selectedProfileForDossier?.userId]);

  const contextValue = useMemo(() => ({
    t,
    config,
    setConfig,
    guildId,
    currentActiveGuildId,
    discordInfo,
    isDevAdminActive,
    setActiveTab,
    isFullScreenWindow,
    isCompanionWindowVisible,
    showDiscordLivePreview,
    setShowDiscordLivePreview,
    isReadOnly: controllerState.isReadOnly,
    addLog,
    latestConfigRef,
    openExternalUrl,
    getSteamProfileUrl,
    getCachedMemberMeta: modActions.getCachedMemberMeta,
    sendProxyAction,
    sendClanProxy,
    queueAutoSave: configSync.queueAutoSave,
    autoSaveConfig: configSync.autoSaveConfig,
    saveConfig: configSync.saveConfig,
    fetchDiscordInfo: configSync.fetchDiscordInfo,
    handleClanNameChange: configSync.handleClanNameChange,
    setShowSetupWizard,
    handleUnlink: configSync.handleUnlink,
    setShowResetModal,
    handleCreatePermanentInvite: configSync.handleCreatePermanentInvite,
    creatingInvite,
    inviteStatus,
    setInviteStatus,
    inviteDetails,
    setInviteDetails,
    lastVerifiedLinkRef,
    verifyInvite: configSync.verifyInvite,
    checkingInvite,
    standardRoles: rolesActions.standardRoles,
    creatingRoleKey,
    movingRoles,
    handleRestoreStandardRoles: rolesActions.handleRestoreStandardRoles,
    handleSyncDiscordRoles: rolesActions.handleSyncDiscordRoles,
    handleMoveRolesUp: rolesActions.handleMoveRolesUp,
    handleAddCustomRole: rolesActions.handleAddCustomRole,
    handleRoleNameChange: rolesActions.handleRoleNameChange,
    handleRoleNameBlur: rolesActions.handleRoleNameBlur,
    handleSelectDiscordRole: rolesActions.handleSelectDiscordRole,
    handleCreateRoleInDiscord: rolesActions.handleCreateRoleInDiscord,
    handleDeleteStandardRole: rolesActions.handleDeleteStandardRole,
    handleDeleteCustomRole: rolesActions.handleDeleteCustomRole,
    rosterData,
    setRosterData,
    dossiersData,
    fetchDossiers: modActions.fetchDossiers,
    activeVotes,
    statsData,
    setStatsData,
    statsSortField,
    setStatsSortField,
    statsSortOrder,
    setStatsSortOrder,
    activityStatsData,
    fetchActivityStats: modActions.fetchActivityStats,
    setSelectedProfileForDossier,
    openUserWarningsModal: modActions.openUserWarningsModal,
    applicationsData,
    loadingApps,
    appFilter,
    setAppFilter,
    appSearch,
    setAppSearch,
    fetchApplications: modActions.fetchApplications,
    handleClearApplications: modActions.handleClearApplications,
    handleUpdateAppStatus: modActions.handleUpdateAppStatus,
    handleViewTranscript: modActions.handleViewTranscript,
    pendingAppsCount,
    adTicketsData,
    loadingAdTickets,
    fetchAdTickets: modActions.fetchAdTickets,
    openAdTicketsCount,
    handleCloseAdTicket: modActions.handleCloseAdTicket,
    handleCreateRecruitmentInvite: configSync.handleCreateRecruitmentInvite,
    creatingRecruitmentInvite,
    recruitmentInviteStatus,
    setRecruitmentInviteStatus,
    checkingRecruitmentInvite,
    verifyRecruitmentInvite: configSync.verifyRecruitmentInvite,
    aiPreviewOverride,
    setAiPreviewOverride,
    recruitmentSubTab,
    setRecruitmentSubTab,
    adsSubTab,
    setAdsSubTab,
    adsSubTabs,
    creatingLogChannel,
    handleCreateDiscordLogChannel: modActions.handleCreateDiscordLogChannel,
    loggingEventGroups,
    modSubTab,
    clanWarnings,
    loadingClanWarnings,
    fetchClanWarnings: modActions.fetchClanWarnings,
    newBadWordInput,
    setNewBadWordInput,
    handleRemoveWarn: modActions.handleRemoveWarn,
    warnActionLoading,
    dynamicVoiceData,
    loadingVoice,
    voiceActionLoading,
    fetchDynamicVoice: modActions.fetchDynamicVoice,
    saveDynamicVoiceConfig: modActions.saveDynamicVoiceConfig,
    queueAutoSaveVoice: modActions.queueAutoSaveVoice,
    handleAutoSetupDynamicVoice: modActions.handleAutoSetupDynamicVoice,
    handleManageDynamicRoom: modActions.handleManageDynamicRoom,
    setEditingRoomLimit
  }), [
    t, config, guildId, currentActiveGuildId, discordInfo, isDevAdminActive, setActiveTab,
    isFullScreenWindow, isCompanionWindowVisible, showDiscordLivePreview, controllerState.isReadOnly,
    addLog, sendProxyAction, sendClanProxy, configSync, creatingInvite, inviteStatus, inviteDetails,
    checkingInvite, rolesActions, creatingRoleKey, movingRoles, rosterData, dossiersData, activeVotes,
    statsData, statsSortField, statsSortOrder, activityStatsData, modActions, applicationsData,
    loadingApps, appFilter, appSearch, pendingAppsCount, adTicketsData, loadingAdTickets,
    openAdTicketsCount, creatingRecruitmentInvite, recruitmentInviteStatus, checkingRecruitmentInvite,
    aiPreviewOverride, recruitmentSubTab, adsSubTab, adsSubTabs, creatingLogChannel, loggingEventGroups,
    modSubTab, clanWarnings, loadingClanWarnings, newBadWordInput, warnActionLoading,
    dynamicVoiceData, loadingVoice, voiceActionLoading
  ]);

  if (status === 'checking') {
    if (connectTimedOut) {
      return (
        <div className="p-4 md:p-8 max-w-2xl mx-auto space-y-6 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-500 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {t('clan_connect_timeout_title', 'Не удалось подключиться к серверу')}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {wsStatus === 'restarting'
                  ? t('clan_connect_restarting_desc', 'Сервер сейчас обновляется и скоро восстановит соединение. Повторите попытку через минуту.')
                  : t('clan_connect_timeout_desc', 'Соединение с сервером заняло слишком много времени. Проверьте интернет или повторите попытку.')}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setConnectTimedOut(false);
                  reconnect?.();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{t('clan_connect_retry', 'Повторить')}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/developer')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
              >
                <span>{t('clan_connect_diagnostics', 'Диагностика связи')}</span>
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="p-4 md:p-8 max-w-4xl mx-auto space-y-6 animate-in fade-in duration-200">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 flex items-center justify-center space-x-3">
          <div className="animate-spin rounded-full h-5 w-5 border-2 border-blue-600 border-t-transparent"></div>
          <div className="text-slate-700 dark:text-slate-300 font-medium text-sm">{t('clan_connecting')}</div>
        </div>
        <RosterSkeleton count={6} columns="grid-cols-1 md:grid-cols-2" />
      </div>
    );
  }

  if (status === 'unlinked' || (isDevAdminActive && devShowServerGrid)) {
    return isDevAdminActive ? (
      <ClanDevGuildPicker
        t={t}
        devGuilds={devGuilds}
        guildId={guildId}
        guildSearchQuery={guildSearchQuery}
        setGuildSearchQuery={setGuildSearchQuery}
        loadingDevGuilds={loadingDevGuilds}
        isDevAuthenticated={isDevAuthenticated}
        error={error}
        setError={setError}
        setDevShowServerGrid={setDevShowServerGrid}
        setStatus={setStatus}
        handleRefreshDevGuilds={configSync.handleRefreshDevGuilds}
        handleSelectDevGuild={configSync.handleSelectDevGuild}
        openExternalUrl={openExternalUrl}
        navigate={navigate}
        linkCode={linkCode}
        setLinkCode={setLinkCode}
        handleLink={configSync.handleLink}
        copiedCommand={copiedCommand}
        handleCopyCommand={handleCopyCommand}
      />
    ) : (
      <ClanOnboardingView
        t={t}
        linkCode={linkCode}
        setLinkCode={setLinkCode}
        handleLink={configSync.handleLink}
        error={error}
        copiedCommand={copiedCommand}
        handleCopyCommand={handleCopyCommand}
        openExternalUrl={openExternalUrl}
      />
    );
  }

  const currentTabObj = tabs.find(tb => tb.id === activeTab);
  const CurrentTabIcon = currentTabObj?.icon;
  const tabDescMap = {
    roster: t('clan_roster_header_desc', 'Управление активным составом клана, онлайн и голосовая активность'),
    votes: t('clan_votes_header_desc', 'Внутриклановые опросы, выбор сервера и голосования за вайпы'),
    stats: t('clan_stats_header_desc', 'Аналитика активности бойцов, голосовые сессии и рейтинг вайпов'),
    rust_stats: t('clan_rust_stats_header_desc', 'Фарм, PvP, рейды на официальных серверах Rust, подключение сессий Steam QR и панель для Discord'),
    applications: t('clan_apps_header_desc', 'Входящие заявки от кандидатов на вступление в клан'),
    recruitment: t('clan_rec_header_desc', 'Интерактивная панель набора, опросник и тикеты в Discord'),
    ads: t('clan_ads_header_desc', 'Панель платной рекламы, партнерские тикеты и спонсоры'),
    ad_tickets: t('clan_ad_tickets_header_desc', 'Обработка и ведение поступивших заявок на рекламу'),
    general: t('clan_general_header_desc', 'Основные параметры клана, название, тег и ссылки на Discord'),
    roles: t('clan_roles_header_desc', 'Привязка и конфигурация иерархии ролей Discord сервера'),
    member_roles: t('clan_member_roles_header_desc', 'Массовое управление ролями участников сервера'),
    channels: t('clan_channels_header_desc', 'Служебные каналы Discord для уведомлений, логов, тикетов и быстрого вступления'),
    permissions: t('clan_perms_header_desc', 'Разграничение прав доступа офицеров к функциям панели'),
    moderation: t('clan_mod_header_desc', 'Автомодерация, фильтр спама, система предупреждений и варнов'),
    logs: t('clan_logs_header_desc', 'Журнал аудита действий администрации и событий Discord'),
    voice: t('clan_voice_header_desc', 'Автоматическое создание и управление временными войс-комнатами'),
    panels: t('clan_panels_header_desc', 'Конструктор сообщений со ссылками на соцсети, кнопками и картинкой'),
    giveaways: t('clan_giveaways_header_desc', 'Розыгрыши с условиями по ролям, активному войсу, билетам и таймеру'),
    stream_alerts: t('clan_stream_alerts_header_desc', 'Автоматические уведомления о новых видео, Shorts и стримах в Discord'),
    economy: t('clan_economy_header_desc', 'Уровни, Rust Scrap (анти-АФК и анти-спам), лидеры и магазин скинов/DLC'),
    support: t('clan_support_header_desc', 'Связь с разработчиками, предложения новых функций и поддержка')
  };
  const headerDesc = tabDescMap[activeTab] || (activeTab === 'search' ? t('clan_search_sub', 'Быстрый переход к разделам и параметрам бота') : null);

  return (
    <ClanManagerContext.Provider value={contextValue}>
      <div className="flex items-start justify-center gap-4 xl:gap-6 h-full min-h-0 w-full mx-auto animate-main-fade-in max-w-full">
        {loadingConfig ? (
          <div className="w-full flex items-center justify-center p-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-500 shadow-sm">
            <RefreshCw className="w-5 h-5 animate-spin mr-2.5 text-orange-500" />
            <span className="font-medium text-sm">{t('clan_loading')}</span>
          </div>
        ) : config ? (
          <>
            <div className="clan-manager-container bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col md:flex-row flex-1 h-full min-h-0 min-w-0 w-full">
              <ClanSidebar
                t={t}
                isDevAdminActive={isDevAdminActive}
                devGuilds={devGuilds}
                guildId={guildId}
                isGuildDropdownOpen={isGuildDropdownOpen}
                setIsGuildDropdownOpen={setIsGuildDropdownOpen}
                guildSearchQuery={guildSearchQuery}
                setGuildSearchQuery={setGuildSearchQuery}
                loadingDevGuilds={loadingDevGuilds}
                handleSelectDevGuild={configSync.handleSelectDevGuild}
                handleRefreshDevGuilds={configSync.handleRefreshDevGuilds}
                setDevShowServerGrid={setDevShowServerGrid}
                saveStatus={saveStatus}
                botSearchQuery={botSearchQuery}
                handleBotSearchChange={handleBotSearchChange}
                handleBotSearchClear={handleBotSearchClear}
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                prevTabBeforeSearch={prevTabBeforeSearch}
                viewMode={viewMode}
                setViewMode={setViewMode}
                clanTabs={clanTabs}
                botConfigGroups={botConfigGroups}
                modSubTabs={modSubTabs}
                modSubTab={modSubTab}
                setModSubTab={setModSubTab}
                isModExpanded={isModExpanded}
                setIsModExpanded={setIsModExpanded}
                rosterData={rosterData}
                pendingAppsCount={pendingAppsCount}
                openAdTicketsCount={openAdTicketsCount}
                adTicketsData={adTicketsData}
              />

              <div className="flex-1 p-6 md:p-8 overflow-y-auto h-full scrollbar-thin min-h-0">
                {controllerState.takeoverWarning && (
                  <div className="mb-4 p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                      <span className="text-xs font-semibold">
                        Внимание: Администратор <b>{controllerState.takeoverWarning.newController?.managerName || 'Коллега'}</b> перехватывает управление. Переход в режим просмотра через {controllerState.takeoverWarning.remaining} сек...
                      </span>
                    </div>
                  </div>
                )}

                {controllerState.activeController && !controllerState.isController && (
                  <div className="mb-4 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 dark:border-amber-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {controllerState.activeController.managerAvatar ? (
                        <img src={controllerState.activeController.managerAvatar} alt="" className="w-7 h-7 rounded-full shrink-0 border border-amber-500/40" />
                      ) : (
                        <div className="w-7 h-7 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-xs shrink-0">
                          <Users className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">Сейчас программой управляет:</span>
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold font-mono">
                            {controllerState.activeController.managerName || 'Администратор'}
                          </span>
                          <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            (Режим только чтения)
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 dark:text-slate-500">
                          Ваши изменения временно заблокированы для предотвращения конфликтов настроек.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleTakeControl}
                      className="px-3.5 py-1.5 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>Взять управление на себя</span>
                    </button>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3.5 mb-5 border-b border-slate-200/60 dark:border-slate-800/60 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                      {CurrentTabIcon && <CurrentTabIcon className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
                        {activeTab === 'search' ? (t('clan_search_results_title') || 'Поиск настроек') : (currentTabObj?.label || t('clan_tab_general', 'Управление'))}
                      </h2>
                      {headerDesc && (
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">{headerDesc}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {controllerState.activeController && controllerState.isController && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40 shadow-2xs">
                        <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                        <span className="truncate max-w-[140px]">Управление: {controllerState.activeController.managerName || 'Вы'}</span>
                      </span>
                    )}
                    {saveStatus === 'saving' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-blue-200/80 dark:border-blue-800/80 shadow-2xs">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>{t('clan_roles_syncing', 'Синхронизация с ботом...')}</span>
                      </span>
                    ) : saveStatus === 'success' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/80 shadow-2xs">
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>{t('clan_saved_success', 'Настройки сохранены')}</span>
                      </span>
                    ) : saveStatus && typeof saveStatus === 'string' && saveStatus.startsWith('error') ? (
                      <span
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-800/80 shadow-2xs max-w-sm truncate"
                        title={saveStatus}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{saveStatus.replace(/^error:\s*/, '') || t('clan_error_save', 'Ошибка сохранения')}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-100/70 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60">
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{t('clan_all_saved', 'Все изменения сохранены')}</span>
                      </span>
                    )}
                  </div>
                </div>

                {activeTab === 'search' ? (
                  <ClanSearchResults
                    t={t}
                    botSearchQuery={botSearchQuery}
                    filteredBotSettings={filteredBotSettings}
                    handleBotSearchClear={handleBotSearchClear}
                    setViewMode={setViewMode}
                    setIsModExpanded={setIsModExpanded}
                    setModSubTab={setModSubTab}
                    setActiveTab={setActiveTab}
                  />
                ) : (
                  <Suspense fallback={<StaticTabFallback />}>
                    {activeTab === 'general' && <GeneralTab />}
                    {activeTab === 'roles' && <RolesTab />}
                    {activeTab === 'member_roles' && <MemberRolesTab />}
                    {activeTab === 'channels' && <ChannelsTab />}
                    {activeTab === 'permissions' && <PermissionsTab />}
                    {activeTab === 'voice' && <VoiceTab />}
                    {activeTab === 'recruitment' && <RecruitmentTab />}
                    {activeTab === 'applications' && <ApplicationsTab />}
                    {activeTab === 'votes' && <VotesTab />}
                    {activeTab === 'ads' && <AdsTab />}
                    {activeTab === 'ad_tickets' && <AdTicketsTab />}
                    {activeTab === 'roster' && <RosterTab />}
                    {activeTab === 'stats' && <StatsTab />}
                    {activeTab === 'rust_stats' && <RustStatsTab />}
                    {activeTab === 'logs' && <LogsTab />}
                    {activeTab === 'moderation' && <ModerationTab />}
                    {activeTab === 'panels' && <PanelsTab />}
                    {activeTab === 'giveaways' && <GiveawaysTab />}
                    {activeTab === 'stream_alerts' && <StreamAlertsTab />}
                    {activeTab === 'economy' && <EconomyShopTab />}
                    {activeTab === 'support' && <SupportTab />}
                  </Suspense>
                )}
              </div>
            </div>

            {isCompanionWindowVisible && previewData && (
              <Suspense fallback={null}>
                <DiscordCompanionPanel
                  previewData={previewData}
                  config={config}
                  activeTab={activeTab}
                  adsSubTab={adsSubTab}
                  setAdsSubTab={setAdsSubTab}
                  setRecruitmentSubTab={setRecruitmentSubTab}
                  setPreviewVoteIndex={setPreviewVoteIndex}
                />
              </Suspense>
            )}
          </>
        ) : isDevAdminActive && devGuilds.length > 0 ? (
          <ClanDevGuildFallbackPicker
            t={t}
            devGuilds={devGuilds}
            handleSelectDevGuild={configSync.handleSelectDevGuild}
          />
        ) : (
          <div className="bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 p-6 rounded-2xl font-medium border border-red-200 dark:border-red-900/50 flex flex-col items-center justify-center text-center gap-3">
            <AlertTriangle className="w-8 h-8 text-red-500 shrink-0" />
            <div className="space-y-1">
              <h3 className="font-bold text-base text-red-700 dark:text-red-300">{t('clan_failed')}</h3>
              {error && (
                <p className="text-xs text-red-500 dark:text-red-400/80 font-mono max-w-md">
                  {(error === 'Not linked or bot offline' || (typeof error === 'string' && (error.includes('Timeout waiting for bot') || error.includes('бот не в сети'))))
                    ? (t('clan_err_bot_offline') || 'Бот не в сети. Ведутся технические работы.')
                    : error}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setError(null);
                configSync.fetchConfig();
                configSync.fetchDiscordInfo();
              }}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t('clan_retry') || 'Повторить попытку'}</span>
            </button>
          </div>
        )}

        <Suspense fallback={null}>
          {showSetupWizard && (
            <SetupWizard
              initialClanName={config?.name || ''}
              channelCount={(discordInfo?.channels || []).filter(c => c.type === 0 || c.type === 2).length}
              onClose={() => setShowSetupWizard(false)}
              onConfirm={configSync.startAutoSetup}
              onManualSetup={(enteredName) => {
                setShowSetupWizard(false);
                if (enteredName && enteredName.trim()) {
                  configSync.handleClanNameChange(enteredName.trim(), true);
                }
                setActiveTab('roles');
              }}
            />
          )}

          {syncModalData?.isOpen && (
            <RoleSyncProgressModal
              t={t}
              syncModalData={syncModalData}
              onClose={() => setSyncModalData(null)}
            />
          )}

          {autoSetupModalData?.isOpen && (
            <AutoSetupProgressModal
              t={t}
              autoSetupModalData={autoSetupModalData}
              onClose={() => setAutoSetupModalData(null)}
            />
          )}

          {showResetModal && (
            <FactoryResetModal
              t={t}
              showResetModal={showResetModal}
              setShowResetModal={setShowResetModal}
              resetSections={resetSections}
              setResetSections={setResetSections}
              isResetting={isResetting}
              handleExecuteFactoryReset={configSync.handleExecuteFactoryReset}
            />
          )}

          {selectedUserForWarns && (
            <UserWarningsModal
              t={t}
              selectedUserForWarns={selectedUserForWarns}
              onClose={() => setSelectedUserForWarns(null)}
              userWarningsList={userWarningsList}
              loadingUserWarnings={loadingUserWarnings}
              warnModerator={warnModerator}
              setWarnModerator={setWarnModerator}
              rosterData={rosterData}
              config={config}
              newWarnReason={newWarnReason}
              setNewWarnReason={setNewWarnReason}
              warnActionLoading={warnActionLoading}
              handleAddWarn={modActions.handleAddWarn}
              handleRemoveWarn={modActions.handleRemoveWarn}
              handleClearUserWarns={modActions.handleClearUserWarns}
              onGoToModeration={() => {
                setSelectedUserForWarns(null);
                setActiveTab('moderation');
                setModSubTab('warnings');
                setIsModExpanded(true);
              }}
            />
          )}

          {editingRoomLimit && (
            <VoiceRoomLimitModal
              t={t}
              editingRoomLimit={editingRoomLimit}
              setEditingRoomLimit={setEditingRoomLimit}
              handleManageDynamicRoom={modActions.handleManageDynamicRoom}
            />
          )}

          {selectedProfileForDossier && (
            <MemberDossierModal
              isOpen={Boolean(selectedProfileForDossier)}
              onClose={handleCloseDossier}
              profile={selectedProfileForDossier}
              onSave={modActions.handleSaveDossier}
              onSearchGlobal={modActions.handleGlobalSearchDossier}
              onSendCrossClanMessage={modActions.handleSendCrossClanMessage}
              userApplications={selectedUserApplications}
              userVotes={selectedUserVotes}
              userWarnings={selectedUserWarnings}
              onViewTranscript={modActions.handleViewTranscript}
              canEdit={!controllerState.isReadOnly}
            />
          )}

          {transcriptModal.isOpen && (
            <TicketTranscriptModal
              isOpen={transcriptModal.isOpen}
              onClose={() => setTranscriptModal(prev => ({ ...prev, isOpen: false, html: null, app: null, error: null }))}
              loading={transcriptModal.loading}
              html={transcriptModal.html}
              app={transcriptModal.app}
              error={transcriptModal.error}
              onRefresh={() => transcriptModal.app && modActions.handleViewTranscript(transcriptModal.app)}
            />
          )}
        </Suspense>
      </div>
    </ClanManagerContext.Provider>
  );
}
