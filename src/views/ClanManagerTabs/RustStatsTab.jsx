import React, { useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  Pickaxe, Crosshair, Flame, RefreshCw, Plus, Search, X,
  ExternalLink, AlertTriangle, Check, ChevronDown, ChevronUp,
  Users, Server, Clock, ShieldAlert, Loader2, ArrowRight,
  KeyRound, LogOut, QrCode, Pin
} from 'lucide-react';
import { ClanManagerContext } from '../ClanManagerContext';
import DiscordPanelChannelBar from '../../components/DiscordPanelChannelBar';
import { lockBodyScroll, unlockBodyScroll } from '../../utils/scrollLock';
import { useBackdropClose } from '../../utils/useBackdropClose';

function formatNumber(val) {
  const num = Math.round(Number(val) || 0);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 100_000) return `${(num / 1_000).toFixed(1)}k`;
  return num.toLocaleString('ru-RU');
}

function formatPlaytime(seconds) {
  const sec = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}ч ${m}м`;
  return `${m}м`;
}

function formatShortDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function availabilityLabel(availability, t) {
  if (availability === 'PARTIAL') return t('rust_stats_avail_partial', 'Топ-45 PvP');
  if (availability === 'AUTH_REQUIRED') return t('rust_stats_avail_auth', 'нужна сессия');
  if (availability === 'UNAVAILABLE') return t('rust_stats_avail_off', 'временно недоступно');
  return t('rust_stats_avail_ready', 'открыто');
}

function getCategoryColumns(category, t, providerId = 'reddit') {
  if (category === 'pvp') {
    return [
      { key: 'kills', label: t('rust_stats_col_kills', 'Киллы'), fmt: formatNumber, accent: 'text-emerald-600 dark:text-emerald-400' },
      { key: 'deaths', label: t('rust_stats_col_deaths', 'Смерти'), fmt: formatNumber },
      { key: 'kdr', label: 'K/D', fmt: (v) => Number(v || 0).toFixed(2), accent: 'text-blue-600 dark:text-blue-400' },
      { key: 'headshots', label: t('rust_stats_col_hs', 'Хэдшоты'), fmt: formatNumber },
      { key: 'playtimeSec', label: t('rust_stats_col_time', 'Время'), fmt: formatPlaytime }
    ];
  }
  if (category === 'raids') {
    if (providerId === 'pixelrust') {
      return [
        { key: 'raidTC', label: t('rust_stats_col_raid_tc', 'Шкафы'), fmt: formatNumber, accent: 'text-orange-600 dark:text-orange-400' },
        { key: 'raidDoors', label: t('rust_stats_col_raid_doors', 'Двери'), fmt: formatNumber, accent: 'text-rose-600 dark:text-rose-400' },
        { key: 'raidWalls', label: t('rust_stats_col_raid_walls', 'Стены'), fmt: formatNumber },
        { key: 'raidLoot', label: t('rust_stats_col_raid_loot', 'Рейд-лут'), fmt: formatNumber },
        { key: 'playtimeSec', label: t('rust_stats_col_time', 'Время'), fmt: formatPlaytime }
      ];
    }
    return [
      { key: 'rockets', label: t('rust_stats_col_rockets', 'Ракеты'), fmt: formatNumber, accent: 'text-orange-600 dark:text-orange-400' },
      { key: 'c4', label: 'C4', fmt: formatNumber, accent: 'text-rose-600 dark:text-rose-400' },
      { key: 'satchels', label: t('rust_stats_col_satchels', 'Сатчели'), fmt: formatNumber },
      { key: 'hackableCrates', label: t('rust_stats_col_crates', 'Крейты'), fmt: formatNumber },
      { key: 'playtimeSec', label: t('rust_stats_col_time', 'Время'), fmt: formatPlaytime }
    ];
  }
  if (providerId === 'pixelrust') {
    return [
      { key: 'sulfur', label: t('rust_stats_col_sulfur', 'Сера'), fmt: formatNumber, accent: 'text-amber-600 dark:text-amber-400' },
      { key: 'metal', label: t('rust_stats_col_metal', 'Металл'), fmt: formatNumber },
      { key: 'stone', label: t('rust_stats_col_stone', 'Камень'), fmt: formatNumber },
      { key: 'hqm', label: t('rust_stats_col_hqm', 'МВК'), fmt: formatNumber, accent: 'text-cyan-600 dark:text-cyan-400' },
      { key: 'influence', label: t('rust_stats_col_influence', 'Влияние'), fmt: formatNumber, accent: 'text-violet-600 dark:text-violet-400' }
    ];
  }
  return [
    { key: 'sulfur', label: t('rust_stats_col_sulfur', 'Сера'), fmt: formatNumber, accent: 'text-amber-600 dark:text-amber-400' },
    { key: 'metal', label: t('rust_stats_col_metal', 'Металл'), fmt: formatNumber },
    { key: 'stone', label: t('rust_stats_col_stone', 'Камень'), fmt: formatNumber },
    { key: 'wood', label: t('rust_stats_col_wood', 'Дерево'), fmt: formatNumber },
    { key: 'scrap', label: t('rust_stats_col_scrap', 'Скрап'), fmt: formatNumber, accent: 'text-emerald-600 dark:text-emerald-400' }
  ];
}

function defaultSortKey(category, providerId = 'reddit') {
  if (category === 'pvp') return 'kills';
  if (category === 'raids') return providerId === 'pixelrust' ? 'raidTC' : 'rockets';
  return 'sulfur';
}

export default function RustStatsTab() {
  const {
    t,
    config,
    setConfig,
    discordInfo,
    sendProxyAction,
    openExternalUrl,
    isReadOnly,
    dossiersData,
    setSelectedProfileForDossier,
    setActiveTab
  } = useContext(ClanManagerContext);

  const [providers, setProviders] = useState([]);
  const [sessionAuth, setSessionAuth] = useState({
    rustoria: { connected: false, source: null },
    rusticated: { connected: false, source: null }
  });
  const [providerId, setProviderId] = useState('reddit');
  const [serverId, setServerId] = useState('');
  const [wipeId, setWipeId] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [noticeBanner, setNoticeBanner] = useState(null);
  const [cooldownSec, setCooldownSec] = useState(0);

  const [authBusyProvider, setAuthBusyProvider] = useState(null);
  const [savingDefault, setSavingDefault] = useState(false);

  const [category, setCategory] = useState('farm'); // 'farm' | 'pvp' | 'raids'
  const [sortKey, setSortKey] = useState('sulfur');
  const [sortOrder, setSortOrder] = useState('desc');
  const [searchQuery, setSearchQuery] = useState('');
  const [showUnlinked, setShowUnlinked] = useState(false);

  // Suggest Server modal state
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestName, setSuggestName] = useState('');
  const [suggestUrl, setSuggestUrl] = useState('');
  const [suggestNote, setSuggestNote] = useState('');
  const [suggestSubmitting, setSuggestSubmitting] = useState(false);
  const [suggestError, setSuggestError] = useState(null);
  const [suggestSuccess, setSuggestSuccess] = useState(null);

  const suggestBackdropHandlers = useBackdropClose(() => setSuggestOpen(false));

  const rustStatsCfg = useMemo(() => {
    const defaults = {
      defaultProvider: 'reddit',
      defaultServerId: null,
      defaultServerName: null,
      defaultWipeId: 'active',
      defaultWipeLabel: null,
      panelChannelId: null,
      panelMessageId: null
    };
    if (!config?.rustStatsConfigJson) return defaults;
    try {
      const parsed = typeof config.rustStatsConfigJson === 'string'
        ? JSON.parse(config.rustStatsConfigJson)
        : config.rustStatsConfigJson;
      if (!parsed || typeof parsed !== 'object') return defaults;
      return {
        ...defaults,
        ...parsed,
        defaultWipeId: parsed.defaultWipeId || 'active'
      };
    } catch {
      return defaults;
    }
  }, [config?.rustStatsConfigJson]);

  const isCurrentDefault =
    rustStatsCfg.defaultProvider === providerId &&
    (rustStatsCfg.defaultServerId || '') === (serverId || '') &&
    (rustStatsCfg.defaultWipeId || 'active') === (wipeId || 'active');

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = setInterval(() => {
      setCooldownSec(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSec]);

  useEffect(() => {
    if (!suggestOpen) return;
    lockBodyScroll();
    return () => unlockBodyScroll();
  }, [suggestOpen]);

  const fetchCatalog = useCallback(async () => {
    const cat = await sendProxyAction('get_rust_stats_catalog');
    if (Array.isArray(cat?.providers)) setProviders(cat.providers);
    if (cat?.sessionAuth) setSessionAuth(cat.sessionAuth);
    if (Number(cat?.refreshCooldownSec) > 0) setCooldownSec(Number(cat.refreshCooldownSec));
    return cat;
  }, [sendProxyAction]);

  const fetchReport = useCallback(async ({
    nextProviderId,
    nextServerId = null,
    nextWipeId = null,
    forceRefresh = false
  }) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await sendProxyAction('get_rust_clan_stats', {
        providerId: nextProviderId,
        serverId: nextServerId,
        wipeId: nextWipeId,
        forceRefresh
      });
      if (!res || res.success === false) {
        setError(res?.error || t('rust_stats_load_error', 'Не удалось загрузить статистику Rust'));
        return;
      }
      setReport(res);
      setProviderId(res.provider?.id || nextProviderId || 'reddit');
      setServerId(res.selectedServer?.id || '');
      setWipeId(res.selectedWipe?.id || '');
      setCooldownSec(Number(res.refreshCooldownSec) || 0);
    } catch (err) {
      setError(err?.message || t('rust_stats_load_error', 'Не удалось загрузить статистику Rust'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [sendProxyAction, t]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const cat = await fetchCatalog();
        if (cancelled) return;
        const defProvider = cat?.config?.defaultProvider || 'reddit';
        const defServer = cat?.config?.defaultServerId || null;
        const defWipe = cat?.config?.defaultWipeId || 'active';
        setProviderId(defProvider);
        await fetchReport({ nextProviderId: defProvider, nextServerId: defServer, nextWipeId: defWipe });
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || t('rust_stats_load_error', 'Не удалось загрузить статистику Rust'));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchCatalog, fetchReport, t]);

  const getCurrentSelectionMeta = useCallback(() => {
    const srvList = Array.isArray(report?.servers) ? report.servers : [];
    const srvObj = srvList.find(s => s.id === serverId) || report?.selectedServer || null;
    const srvName = srvObj
      ? (srvObj.region ? `[${srvObj.region}] ${srvObj.name}` : srvObj.name)
      : null;

    const wipeList = Array.isArray(report?.wipes) ? report.wipes : [];
    const effectiveWipeId = wipeId || 'active';
    const wipeObj = wipeList.find(w => w.id === effectiveWipeId) || report?.selectedWipe || null;
    const wipeLabel = (effectiveWipeId !== 'active' && wipeObj && !wipeObj.isAutoActive)
      ? wipeObj.label
      : null;

    return {
      defaultProvider: providerId || 'reddit',
      defaultServerId: serverId || null,
      defaultServerName: srvName,
      defaultWipeId: effectiveWipeId,
      defaultWipeLabel: wipeLabel
    };
  }, [report?.servers, report?.selectedServer, report?.wipes, report?.selectedWipe, providerId, serverId, wipeId]);

  const handlePublishPanel = useCallback(async (targetChannelId) => {
    const res = await sendProxyAction('publish_or_move_panel', {
      panelType: 'rust_stats',
      targetChannelId,
      options: getCurrentSelectionMeta()
    });
    if (res?.success) {
      if (res.config && typeof setConfig === 'function') setConfig(res.config);
      return { success: true };
    }
    return { success: false, error: res?.error };
  }, [sendProxyAction, getCurrentSelectionMeta, setConfig]);

  const handleSyncPanel = useCallback(async () => {
    await sendProxyAction('sync_panel', { panelType: 'rust_stats' });
  }, [sendProxyAction]);

  const handleDeletePanel = useCallback(async () => {
    const res = await sendProxyAction('delete_panel', { panelType: 'rust_stats' });
    if (res?.success && res.config && typeof setConfig === 'function') {
      setConfig(res.config);
    }
  }, [sendProxyAction, setConfig]);

  const handleSaveDefaultServer = async () => {
    if (isReadOnly || savingDefault || !providerId) return;
    setSavingDefault(true);
    setNoticeBanner(null);
    try {
      const res = await sendProxyAction('save_rust_stats_defaults', getCurrentSelectionMeta());
      if (res?.success) {
        if (res.config && typeof setConfig === 'function') setConfig(res.config);
        setNoticeBanner({
          type: 'success',
          text: t('rust_stats_default_saved', 'Выбранные сеть, сервер и вайп сохранены как основные для панели и команд в Discord.')
        });
      } else {
        setNoticeBanner({
          type: 'error',
          text: res?.error || t('rust_stats_default_save_err', 'Не удалось сохранить настройки по умолчанию.')
        });
      }
    } catch (err) {
      setNoticeBanner({ type: 'error', text: err?.message || t('rust_stats_default_save_err', 'Ошибка сохранения.') });
    } finally {
      setSavingDefault(false);
    }
  };

  const handleConnectSession = async (targetProvider) => {
    if (isReadOnly || authBusyProvider) return;
    if (!window.electronAPI?.rustStats?.authLogin) {
      setNoticeBanner({
        type: 'error',
        text: t('rust_stats_auth_desktop_only', 'Подключение через окно Steam QR доступно только в настольной версии Industrial Hub.')
      });
      return;
    }

    setAuthBusyProvider(targetProvider);
    setNoticeBanner(null);
    try {
      const authRes = await window.electronAPI.rustStats.authLogin(targetProvider);
      if (!authRes?.success) {
        if (!authRes?.cancelled && authRes?.error) {
          setNoticeBanner({ type: 'error', text: authRes.error });
        }
        return;
      }

      const saveRes = await sendProxyAction('save_rust_stats_session', {
        provider: targetProvider,
        cookie: authRes.cookie
      });
      if (!saveRes?.success) {
        setNoticeBanner({
          type: 'error',
          text: saveRes?.error || t('rust_stats_auth_save_err', 'Не удалось сохранить сессию в боте.')
        });
        return;
      }

      if (saveRes.sessionAuth) setSessionAuth(saveRes.sessionAuth);
      if (Array.isArray(saveRes.providers)) setProviders(saveRes.providers);
      setNoticeBanner({
        type: 'success',
        text: t('rust_stats_auth_connected', 'Сессия {{provider}} успешно подключена и сохранена в зашифрованном виде.', {
          provider: targetProvider === 'rustoria' ? 'Rustoria' : 'Rusticated'
        })
      });

      if (providerId === targetProvider) {
        await fetchReport({ nextProviderId: providerId, nextServerId: serverId || null, nextWipeId: wipeId || null, forceRefresh: true });
      }
    } catch (err) {
      setNoticeBanner({ type: 'error', text: err?.message || t('rust_stats_auth_save_err', 'Ошибка подключения сессии.') });
    } finally {
      setAuthBusyProvider(null);
    }
  };

  const handleDisconnectSession = async (targetProvider) => {
    if (isReadOnly || authBusyProvider) return;
    setAuthBusyProvider(targetProvider);
    setNoticeBanner(null);
    try {
      const res = await sendProxyAction('clear_rust_stats_session', { provider: targetProvider });
      if (res?.success) {
        if (res.sessionAuth) setSessionAuth(res.sessionAuth);
        if (Array.isArray(res.providers)) setProviders(res.providers);
        setNoticeBanner({
          type: 'success',
          text: t('rust_stats_auth_disconnected', 'Сессия {{provider}} отключена.', {
            provider: targetProvider === 'rustoria' ? 'Rustoria' : 'Rusticated'
          })
        });
        if (providerId === targetProvider) {
          await fetchReport({ nextProviderId: providerId, nextServerId: serverId || null, nextWipeId: wipeId || null });
        }
      } else {
        setNoticeBanner({ type: 'error', text: res?.error || t('rust_stats_auth_disconnect_err', 'Ошибка отключения сессии.') });
      }
    } catch (err) {
      setNoticeBanner({ type: 'error', text: err?.message || t('rust_stats_auth_disconnect_err', 'Ошибка отключения сессии.') });
    } finally {
      setAuthBusyProvider(null);
    }
  };

  const activeProviderId = report?.provider?.id || providerId;

  const handleCategoryChange = (nextCat) => {
    setCategory(nextCat);
    setSortKey(defaultSortKey(nextCat, activeProviderId));
    setSortOrder('desc');
  };

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortOrder(key === 'displayName' ? 'asc' : 'desc');
    }
  };

  const handleOpenDossier = useCallback((member) => {
    const existing = Array.isArray(dossiersData)
      ? dossiersData.find(d => d.userId === member.userId)
      : null;
    setSelectedProfileForDossier(existing || {
      userId: member.userId,
      username: member.username || member.displayName,
      realName: member.displayName,
      avatar: member.avatarUrl || null,
      status: 'ACTIVE'
    });
  }, [dossiersData, setSelectedProfileForDossier]);

  const handleSuggestSubmit = async (e) => {
    e.preventDefault();
    if (isReadOnly || suggestSubmitting) return;
    if (!suggestName.trim() || !suggestUrl.trim()) {
      setSuggestError(t('rust_stats_suggest_required', 'Укажите название сервера и ссылку на Leaderboard.'));
      return;
    }
    setSuggestSubmitting(true);
    setSuggestError(null);
    setSuggestSuccess(null);
    try {
      const res = await sendProxyAction('suggest_rust_server', {
        serverName: suggestName.trim(),
        leaderboardUrl: suggestUrl.trim(),
        note: suggestNote.trim()
      });
      if (res?.success) {
        setSuggestSuccess(t('rust_stats_suggest_ok', 'Предложение сохранено и отправлено разработчикам!'));
        setSuggestName('');
        setSuggestUrl('');
        setSuggestNote('');
      } else {
        setSuggestError(res?.error || t('rust_stats_suggest_err', 'Не удалось отправить предложение.'));
      }
    } catch (err) {
      setSuggestError(err?.message || t('rust_stats_suggest_err', 'Не удалось отправить предложение.'));
    } finally {
      setSuggestSubmitting(false);
    }
  };

  const columns = useMemo(() => getCategoryColumns(category, t, activeProviderId), [category, t, activeProviderId]);

  useEffect(() => {
    if (sortKey !== 'displayName' && !columns.some(c => c.key === sortKey)) {
      setSortKey(defaultSortKey(category, activeProviderId));
      setSortOrder('desc');
    }
  }, [columns, sortKey, category, activeProviderId]);
  const totals = report?.totals || {};
  const servers = Array.isArray(report?.servers) ? report.servers : [];
  const wipes = Array.isArray(report?.wipes) ? report.wipes : [];
  const unlinkedMembers = Array.isArray(report?.unlinkedMembers) ? report.unlinkedMembers : [];

  const filteredRows = useMemo(() => {
    const raw = Array.isArray(report?.rows) ? report.rows : [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? raw.filter(r =>
          String(r.displayName || '').toLowerCase().includes(q) ||
          String(r.steamId || '').toLowerCase().includes(q)
        )
      : raw;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'displayName') {
        cmp = String(a.displayName || '').localeCompare(String(b.displayName || ''));
      } else {
        cmp = (Number(a[sortKey]) || 0) - (Number(b[sortKey]) || 0);
      }
      return sortOrder === 'asc' ? cmp : -cmp;
    });
  }, [report?.rows, searchQuery, sortKey, sortOrder]);

  const rustoriaAuth = sessionAuth?.rustoria || {};
  const rusticatedAuth = sessionAuth?.rusticated || {};

  return (
    <div className="w-full space-y-5 animate-main-fade-in">
      {/* Card 1: Discord Channel Panel */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2.5">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Pickaxe className="w-4 h-4 text-orange-500" />
            <span>{t('rust_stats_panel_card_title', 'Панель статистики Rust в Discord')}</span>
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('rust_stats_panel_card_desc', 'Опубликуйте панель в отдельном канале: участники смогут нажать «Моя статистика» (скрытое сообщение с PvP, фармом и рейдами) или «Статистика клана».')}
          </p>
        </div>

        <DiscordPanelChannelBar
          title={t('rust_stats_panel_bar_title', 'Панель «Моя статистика / Клан»')}
          channelId={rustStatsCfg.panelChannelId}
          discordChannels={discordInfo?.channels || []}
          onPublishOrMove={handlePublishPanel}
          onSync={handleSyncPanel}
          onDelete={handleDeletePanel}
          activeDesc={t('rust_stats_panel_active_desc', 'Панель активна в канале. Участники видят кнопки «Моя статистика» и «Статистика клана».')}
          promptText={t('rust_stats_panel_prompt', 'Выберите канал Discord для публикации панели статистики Rust.')}
          deleteConfirmDesc={t('rust_stats_panel_delete_confirm', 'Удалить панель статистики Rust из канала Discord?')}
          icon={Pickaxe}
          accentColor="orange"
        />
      </div>

      {/* Card 2: Per-guild Steam QR Session Connections */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-500" />
              <span>{t('rust_stats_auth_card_title', 'Подключение сессий (Rustoria / Rusticated)')}</span>
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {t('rust_stats_auth_card_hint', 'Откроется окно входа через Steam (QR-код). Рекомендуется запасной Steam-аккаунт: данные Steam не сохраняются, хранится только зашифрованный токен сервиса для вашего клана.')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Rustoria */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-900 dark:text-white">Rustoria</span>
                {rustoriaAuth.connected ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    {t('rust_stats_auth_status_ok', 'Подключено')}
                  </span>
                ) : rustoriaAuth.isExpired ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                    {t('rust_stats_auth_status_expired', 'Истекла')}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                    {t('rust_stats_auth_status_off', 'Не подключено')}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {rustoriaAuth.connected ? (
                  <>
                    {rustoriaAuth.accountName ? `${rustoriaAuth.accountName} • ` : ''}
                    {rustoriaAuth.source === 'env'
                      ? t('rust_stats_auth_source_env', 'из .env бота')
                      : rustoriaAuth.expiresAt
                        ? `${t('rust_stats_auth_until', 'до')} ${formatShortDate(rustoriaAuth.expiresAt)}`
                        : t('rust_stats_auth_source_guild', 'сессия клана')}
                  </>
                ) : (
                  t('rust_stats_auth_rustoria_desc', 'Требуется для лидербордов Rustoria')
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isReadOnly || authBusyProvider !== null}
                onClick={() => handleConnectSession('rustoria')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {authBusyProvider === 'rustoria' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <QrCode className="w-3.5 h-3.5" />}
                <span>{t('rust_stats_auth_login_btn', 'Войти через Steam (QR)')}</span>
              </button>
              {rustoriaAuth.source === 'guild' && (
                <button
                  type="button"
                  disabled={isReadOnly || authBusyProvider !== null}
                  onClick={() => handleDisconnectSession('rustoria')}
                  title={t('rust_stats_auth_disconnect_btn', 'Отключить')}
                  className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-rose-500 hover:border-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Rusticated */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-900 dark:text-white">Rusticated</span>
                {rusticatedAuth.connected ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    {t('rust_stats_auth_full_mode', 'Полный режим')}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                    {t('rust_stats_avail_partial', 'Топ-45 PvP')}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {rusticatedAuth.connected
                  ? (rusticatedAuth.source === 'env'
                      ? t('rust_stats_auth_source_env', 'из .env бота')
                      : t('rust_stats_auth_rusticated_full_desc', 'Фарм, рейды, прошлые вайпы доступны'))
                  : t('rust_stats_auth_rusticated_desc', 'Без входа — только Топ-45 PvP текущего вайпа')}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isReadOnly || authBusyProvider !== null}
                onClick={() => handleConnectSession('rusticated')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {authBusyProvider === 'rusticated' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <QrCode className="w-3.5 h-3.5" />}
                <span>{t('rust_stats_auth_login_btn', 'Войти через Steam (QR)')}</span>
              </button>
              {rusticatedAuth.source === 'guild' && (
                <button
                  type="button"
                  disabled={isReadOnly || authBusyProvider !== null}
                  onClick={() => handleDisconnectSession('rusticated')}
                  title={t('rust_stats_auth_disconnect_btn', 'Отключить')}
                  className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-rose-500 hover:border-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {noticeBanner && (
          <div className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            noticeBanner.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
          }`}>
            <div className="flex items-center gap-2">
              {noticeBanner.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
              <span>{noticeBanner.text}</span>
            </div>
            <button type="button" onClick={() => setNoticeBanner(null)} className="cursor-pointer opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Filters Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Provider */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-orange-500" />
              <span>{t('rust_stats_provider', 'Сеть серверов')}</span>
            </label>
            <select
              value={providerId}
              onChange={(e) => {
                const next = e.target.value;
                setProviderId(next);
                setServerId('');
                setWipeId('active');
                fetchReport({ nextProviderId: next, nextWipeId: 'active' });
              }}
              className="w-full px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40 cursor-pointer"
            >
              {(providers.length > 0 ? providers : [{ id: 'reddit', name: 'Reddit (r/PlayRust)', availability: 'READY' }]).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({availabilityLabel(p.availability, t)})
                </option>
              ))}
            </select>
          </div>

          {/* Server */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {t('rust_stats_server', 'Сервер')}
            </label>
            <select
              value={serverId}
              disabled={servers.length === 0 || loading}
              onChange={(e) => {
                const next = e.target.value;
                setServerId(next);
                setWipeId('active');
                fetchReport({ nextProviderId: providerId, nextServerId: next, nextWipeId: 'active' });
              }}
              className="w-full px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40 cursor-pointer disabled:opacity-50"
            >
              {servers.length === 0 ? (
                <option value="">{t('rust_stats_no_servers', 'Нет доступных серверов')}</option>
              ) : (
                servers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.region ? `[${s.region}] ` : ''}{s.name}{s.players > 0 ? ` (${s.players})` : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Wipe */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-blue-500" />
              <span>{t('rust_stats_wipe', 'Вайп')}</span>
            </label>
            <select
              value={wipeId}
              disabled={wipes.length === 0 || loading}
              onChange={(e) => {
                const next = e.target.value;
                setWipeId(next);
                fetchReport({ nextProviderId: providerId, nextServerId: serverId, nextWipeId: next });
              }}
              className="w-full px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40 cursor-pointer disabled:opacity-50"
            >
              {wipes.length === 0 ? (
                <option value="">{t('rust_stats_no_wipes', 'Нет данных о вайпах')}</option>
              ) : (
                wipes.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          {/* Category Switcher */}
          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 gap-0.5">
            <button
              type="button"
              onClick={() => handleCategoryChange('farm')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                category === 'farm'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Pickaxe className="w-3.5 h-3.5" />
              <span>{t('rust_stats_cat_farm', 'Фарм')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleCategoryChange('pvp')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                category === 'pvp'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>{t('rust_stats_cat_pvp', 'PvP')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleCategoryChange('raids')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                category === 'raids'
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>{t('rust_stats_cat_raids', 'Рейды и время')}</span>
            </button>
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={isReadOnly || savingDefault || isCurrentDefault || !providerId}
              onClick={handleSaveDefaultServer}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              {savingDefault ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : isCurrentDefault ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Pin className="w-3.5 h-3.5 text-blue-500" />}
              <span>
                {isCurrentDefault
                  ? t('rust_stats_default_active', 'Основной для Discord')
                  : t('rust_stats_set_default_btn', 'Сделать основным для Discord')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSuggestError(null);
                setSuggestSuccess(null);
                setSuggestOpen(true);
              }}
              disabled={isReadOnly}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5 text-orange-500" />
              <span>{t('rust_stats_suggest_btn', 'Предложить сервер')}</span>
            </button>
            <button
              type="button"
              onClick={() => fetchReport({ nextProviderId: providerId, nextServerId: serverId || null, nextWipeId: wipeId || null, forceRefresh: true })}
              disabled={loading || refreshing || cooldownSec > 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white shadow-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>
                {cooldownSec > 0
                  ? `${t('common_refresh', 'Обновить')} (${cooldownSec}с)`
                  : t('common_refresh', 'Обновить')}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Error / Provider Notice */}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {report?.notice && (
        <div className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 flex-wrap ${
          report.status === 'ERROR'
            ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
            : report.status === 'AUTH_REQUIRED' || report.status === 'PARTIAL_PUBLIC_ONLY'
              ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200'
              : 'bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
        }`}>
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{String(report.notice).replace(/\*\*/g, '')}</span>
          </div>
          {(report.status === 'AUTH_REQUIRED' || report.status === 'PARTIAL_PUBLIC_ONLY') &&
            (providerId === 'rustoria' || providerId === 'rusticated') && (
              <button
                type="button"
                disabled={isReadOnly || authBusyProvider !== null}
                onClick={() => handleConnectSession(providerId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer shrink-0 disabled:opacity-50"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>{t('rust_stats_auth_login_btn', 'Войти через Steam (QR)')}</span>
              </button>
            )}
        </div>
      )}

      {/* Totals Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {columns.map((col) => (
          <div
            key={col.key}
            className="p-3.5 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 shadow-sm"
          >
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
              {col.label}
            </div>
            <div className={`text-xl font-black font-mono mt-1 ${col.accent || 'text-slate-900 dark:text-white'}`}>
              {loading ? '—' : col.fmt(totals[col.key])}
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
              {t('rust_stats_total_label', 'Итого по клану')}
            </div>
          </div>
        ))}
      </div>

      {/* Table Header & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {report ? (
            <>
              {t('rust_stats_found_summary', 'В статистике')}:{' '}
              <strong className="text-slate-800 dark:text-slate-200">{report.rows?.length || 0}</strong>{' '}
              {t('clan_pagination_of', 'из')}{' '}
              <strong className="text-slate-800 dark:text-slate-200">{report.linkedCount || 0}</strong>{' '}
              {t('rust_stats_linked_label', 'привязанных Steam')}
            </>
          ) : (
            t('rust_stats_loading_hint', 'Загрузка статистики по участникам клана...')
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('rust_stats_search_ph', 'Поиск по нику или SteamID...')}
            className="w-full pl-8 pr-7 py-1.5 rounded-xl text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Main Stats Table */}
      <div className="bg-white dark:bg-slate-900/70 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-2.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600 dark:text-slate-400">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-700 select-none">
                <tr>
                  <th scope="col" className="px-4 py-3 text-center w-12">#</th>
                  <th
                    scope="col"
                    onClick={() => handleSort('displayName')}
                    className="px-4 py-3 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>{t('rust_stats_col_player', 'Игрок')}</span>
                      {sortKey === 'displayName' ? (
                        <span className="text-orange-500 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                      ) : (
                        <span className="text-slate-400/60 text-[10px]">↕</span>
                      )}
                    </div>
                  </th>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      onClick={() => handleSort(col.key)}
                      className="px-4 py-3 text-right cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <span>{col.label}</span>
                        {sortKey === col.key ? (
                          <span className="text-orange-500 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                        ) : (
                          <span className="text-slate-400/60 text-[10px]">↕</span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length + 2} className="px-6 py-10 text-center text-slate-500 dark:text-slate-400">
                      {report?.linkedCount === 0
                        ? t('rust_stats_no_linked', 'Ни у одного участника клана пока не привязан Steam. Перейдите во вкладку «Состав → Пригласить / Без ролей».')
                        : searchQuery
                          ? t('clan_no_search_results', 'По вашему запросу ничего не найдено.')
                          : t('rust_stats_empty_rows', 'По выбранному серверу и вайпу пока нет записей для участников клана.')}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, idx) => (
                    <tr
                      key={`${row.userId}_${row.steamId}`}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <td className="px-4 py-3 text-center font-mono text-slate-400 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {row.avatarUrl ? (
                            <img
                              src={row.avatarUrl}
                              alt=""
                              loading="lazy"
                              className="w-8 h-8 rounded-full object-cover bg-slate-200 dark:bg-slate-800 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-slate-700 text-white flex items-center justify-center font-bold text-[11px] shrink-0">
                              {String(row.displayName || '?').slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openExternalUrl?.(`https://steamcommunity.com/profiles/${row.steamId}`)}
                              className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-100 hover:text-orange-500 transition-colors cursor-pointer truncate max-w-[200px]"
                              title={`https://steamcommunity.com/profiles/${row.steamId}`}
                            >
                              <span className="truncate">{row.displayName || row.steamId}</span>
                              <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                            </button>
                            <div className="text-[10px] font-mono text-slate-400 truncate">
                              {row.steamId}
                            </div>
                          </div>
                        </div>
                      </td>
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={`px-4 py-3 text-right font-mono font-semibold whitespace-nowrap ${col.accent || 'text-slate-800 dark:text-slate-200'}`}
                        >
                          {col.fmt(row[col.key])}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Unlinked Steam Members Collapsible Block */}
      {unlinkedMembers.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setShowUnlinked(prev => !prev)}
              className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Users className="w-4 h-4 text-amber-500" />
              <span>{t('rust_stats_unlinked_title', 'Без привязанного Steam')}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                {unlinkedMembers.length}
              </span>
              {showUnlinked ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('roster')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <span>{t('rust_stats_go_roster', 'Перейти в «Состав»')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {showUnlinked && (
            <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {unlinkedMembers.map((m) => (
                <div
                  key={m.userId}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {m.avatarUrl ? (
                      <img src={m.avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-slate-700 text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                        {String(m.displayName || '?').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {m.displayName}
                      </div>
                      {m.username && (
                        <div className="text-[10px] text-slate-400 font-mono truncate">@{m.username}</div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenDossier(m)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-orange-400 cursor-pointer shrink-0"
                  >
                    {t('clan_roster_dossier_btn', 'Досье')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Suggest Server Modal */}
      {suggestOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/80 p-4"
          {...suggestBackdropHandlers}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('rust_stats_suggest_title', 'Предложить сервер для статистики')}
              </h4>
              <button
                type="button"
                onClick={() => setSuggestOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSuggestSubmit} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('rust_stats_suggest_name', 'Название сервера')} *
                </label>
                <input
                  type="text"
                  maxLength={80}
                  required
                  value={suggestName}
                  onChange={(e) => setSuggestName(e.target.value)}
                  placeholder="Например: Rustoria EU Main"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('rust_stats_suggest_url', 'Ссылка на Leaderboard')} *
                </label>
                <input
                  type="url"
                  maxLength={300}
                  required
                  value={suggestUrl}
                  onChange={(e) => setSuggestUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('rust_stats_suggest_note', 'Комментарий')}
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={suggestNote}
                  onChange={(e) => setSuggestNote(e.target.value)}
                  placeholder={t('rust_stats_suggest_note_ph', 'Какие метрики важны для вашего клана...')}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                />
              </div>

              {suggestError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs">
                  {suggestError}
                </div>
              )}

              {suggestSuccess && (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{suggestSuccess}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSuggestOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  {t('common_cancel', 'Отмена')}
                </button>
                <button
                  type="submit"
                  disabled={suggestSubmitting || isReadOnly}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white cursor-pointer disabled:opacity-50"
                >
                  {suggestSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{t('rust_stats_suggest_submit', 'Отправить')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
