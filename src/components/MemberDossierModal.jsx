import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotification } from '../contexts/NotificationContext';
import { 
  X, Star, Shield, ShieldAlert, AlertTriangle, Check, Copy, ExternalLink, 
  Search, Save, User, Clock, Calendar, FileText, Crosshair, Plane, 
  Hammer, Pickaxe, Award, CheckCircle2, RefreshCw, RotateCcw, Send, MessageSquare,
  ScrollText, Vote
} from 'lucide-react';
import { DossierModalGlobalSkeleton } from './SkeletonLoader';

import { lockBodyScroll, unlockBodyScroll } from '../utils/scrollLock';
import { normalizeTelegramPhone } from '../utils/phoneUtils';

const isValidHttpUrl = (string) => {
  if (!string || typeof string !== 'string') return false;
  try {
    const url = new URL(string.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};

const openSafeExternalUrl = (rawUrl) => {
  if (!isValidHttpUrl(rawUrl)) return;
  const href = new URL(rawUrl.trim()).href;
  if (window.electronAPI?.shell?.openExternal) {
    window.electronAPI.shell.openExternal(href);
  } else {
    window.open(href, '_blank', 'noopener,noreferrer');
  }
};

const StarRatingRow = React.memo(function StarRatingRow({
  value, onChange, label, icon: Icon, canEdit, t
}) {
  return (
    <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80 gap-2 min-w-0">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {Icon && <Icon className="w-4 h-4 text-orange-500 shrink-0" />}
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate" title={label}>{label}</span>
      </div>
      <div className="flex items-center gap-0.5 shrink-0">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            disabled={!canEdit}
            onClick={() => onChange(value === star ? 0 : star)}
            className={`p-0.5 transition-transform hover:scale-110 cursor-pointer disabled:cursor-default ${
              star <= value ? 'text-amber-400' : 'text-slate-300 dark:text-slate-600 hover:text-amber-200'
            }`}
            title={value === star ? t('dossier_unrate', 'Нажмите, чтобы снять оценку') : `${star}/5`}
          >
            <Star className="w-3.5 h-3.5 fill-current" />
          </button>
        ))}
        <span className="text-xs font-bold text-slate-500 dark:text-slate-400 ml-1 w-6 text-right shrink-0">
          {value > 0 ? `${value}/5` : '0/5'}
        </span>
        {canEdit && value > 0 && (
          <button
            type="button"
            onClick={() => onChange(0)}
            className="ml-1 p-0.5 text-slate-400 hover:text-red-500 rounded hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
            title={t('dossier_reset_rate', 'Убрать оценку (сбросить в 0)')}
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
});

function MemberDossierModal({
  isOpen,
  onClose,
  profile,
  onSave,
  onSearchGlobal,
  onSendCrossClanMessage,
  userApplications = [],
  userVotes = [],
  userWarnings = [],
  onViewTranscript,
  canEdit = true
}) {
  const { t } = useTranslation();
  const { addNotification } = useNotification();

  const [activeTab, setActiveTab] = useState('dossier'); // 'dossier' | 'activity' | 'history'
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLeaderId, setCopiedLeaderId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState(null);

  // Form state
  const [status, setStatus] = useState('ACTIVE');
  const [statusReason, setStatusReason] = useState('');
  const [notes, setNotes] = useState('');
  const [isBlacklisted, setIsBlacklisted] = useState(false);
  const [blacklistReason, setBlacklistReason] = useState('');
  
  // Violation / Fair Play state: 'NONE' | 'SUSPICION' | 'CONFIRMED'
  const [violationStatus, setViolationStatus] = useState('NONE');
  const [violationReason, setViolationReason] = useState('');
  const [violationProofUrl, setViolationProofUrl] = useState('');

  // Ratings
  const [shootingRating, setShootingRating] = useState(0);
  const [flyingRating, setFlyingRating] = useState(0);
  const [buildingRating, setBuildingRating] = useState(0);
  const [farmingRating, setFarmingRating] = useState(0);
  const [overallRating, setOverallRating] = useState(0);

  // Real Name, Telegram & Prefix check state
  const [realName, setRealName] = useState('');
  const [telegramUsername, setTelegramUsername] = useState('');
  const [telegramPhone, setTelegramPhone] = useState('');
  const [telegramPhoneCountry, setTelegramPhoneCountry] = useState('UA');
  const [ignorePrefixChecks, setIgnorePrefixChecks] = useState(false);

  // Global search state
  const [globalData, setGlobalData] = useState(null);
  const [searchingGlobal, setSearchingGlobal] = useState(false);
  const [globalSearchError, setGlobalSearchError] = useState(null);

  // Cross-clan chat state
  const [leaderMessageText, setLeaderMessageText] = useState('');
  const [selectedTargetGuildId, setSelectedTargetGuildId] = useState('');
  const [sendingLeaderMessage, setSendingLeaderMessage] = useState(false);
  const [leaderMessageSuccess, setLeaderMessageSuccess] = useState(false);

  useEffect(() => {
    if (profile) {
      setStatus(profile.status || 'ACTIVE');
      setStatusReason(profile.statusReason || '');
      setNotes(profile.notes || '');
      setIsBlacklisted(Boolean(profile.isBlacklisted || profile.status === 'BLACKLISTED'));
      setBlacklistReason(profile.blacklistReason || '');
      
      const initialViolationStatus = profile.violationStatus || profile.cheaterStatus || ((profile.violationReport || profile.cheaterReport) ? 'CONFIRMED' : 'NONE');
      setViolationStatus(initialViolationStatus);
      setViolationReason(profile.violationReason || profile.cheaterReason || '');
      setViolationProofUrl(profile.violationProofUrl || profile.cheaterProofUrl || '');

      setShootingRating(Number(profile.shootingRating) || 0);
      setFlyingRating(Number(profile.flyingRating) || 0);
      setBuildingRating(Number(profile.buildingRating) || 0);
      setFarmingRating(Number(profile.farmingRating) || 0);
      setOverallRating(Number(profile.overallRating) || 0);

      setRealName(profile.realName || '');
      setTelegramUsername(profile.telegramUsername ? profile.telegramUsername.replace(/^@/, '') : '');
      setTelegramPhone(profile.telegramPhone || '');
      setTelegramPhoneCountry(profile.telegramPhoneCountry || 'UA');
      setIgnorePrefixChecks(Boolean(profile.ignorePrefixChecks));

      setGlobalData(null);
      setGlobalSearchError(null);
      setSelectedTargetGuildId('');
      setLeaderMessageText('');
      setLeaderMessageSuccess(false);
      setSaveSuccess(false);
      setSaveError(null);
      setLeaderMessageText('');
      setLeaderMessageSuccess(false);
    }
  }, [profile]);

  // Lock background scrolling safely when modal is open
  useEffect(() => {
    if (!isOpen) return;
    lockBodyScroll();
    return () => {
      unlockBodyScroll();
    };
  }, [isOpen]);

  const handleCopyUserId = useCallback(() => {
    if (profile?.userId) {
      navigator.clipboard.writeText(profile.userId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  }, [profile?.userId]);

  const handleCopyText = useCallback((text, key) => {
    if (text) {
      navigator.clipboard.writeText(text);
      setCopiedLeaderId(key);
      setTimeout(() => setCopiedLeaderId(null), 2000);
    }
  }, []);

  const handleStatusChange = useCallback((newStatus) => {
    setStatus(newStatus);
    if (newStatus === 'BLACKLISTED') {
      setIsBlacklisted(true);
    } else if (newStatus === 'ACTIVE') {
      setIsBlacklisted(false);
    }
  }, []);

  const handleSave = useCallback(async (e) => {
    if (e) e.preventDefault();
    if (!canEdit || saving) return;

    if (violationStatus !== 'NONE') {
      if (!violationReason.trim()) {
        setSaveError(t('dossier_err_reason', 'Укажите причину отметки нарушителя правил / подозреваемого.'));
        return;
      }
      if (violationProofUrl.trim() && !isValidHttpUrl(violationProofUrl.trim())) {
        setSaveError(t('dossier_err_proof_url', 'Ссылка на доказательства должна быть корректным веб-адресом (начинаться с https:// или http://).'));
        return;
      }
    }

    const phoneResult = normalizeTelegramPhone(telegramPhone, telegramPhoneCountry);
    if (!phoneResult.valid) {
      setSaveError(phoneResult.error || t('dossier_tg_phone_invalid', 'Некорректный номер телефона Telegram (используйте международный формат, например +380991234567).'));
      return;
    }

    setSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    try {
      const updates = {
        status,
        statusReason,
        notes,
        isBlacklisted: status === 'BLACKLISTED' ? true : isBlacklisted,
        blacklistReason: status === 'BLACKLISTED' ? (blacklistReason || statusReason) : blacklistReason,
        violationReport: violationStatus !== 'NONE',
        violationStatus,
        violationReason: violationStatus !== 'NONE' ? violationReason.trim() : null,
        violationProofUrl: violationStatus !== 'NONE' ? violationProofUrl.trim() : null,
        // Backward compatibility with legacy schema/servers
        cheaterReport: violationStatus !== 'NONE',
        cheaterStatus: violationStatus,
        cheaterReason: violationStatus !== 'NONE' ? violationReason.trim() : null,
        cheaterProofUrl: violationStatus !== 'NONE' ? violationProofUrl.trim() : null,
        shootingRating,
        flyingRating,
        buildingRating,
        farmingRating,
        overallRating,
        realName: realName.trim() || null,
        telegramUsername: telegramUsername.trim() ? telegramUsername.trim().replace(/^@/, '') : null,
        telegramPhone: phoneResult.value,
        telegramPhoneCountry: phoneResult.value ? telegramPhoneCountry : null,
        ignorePrefixChecks
      };

      if (onSave) {
        await onSave(profile.userId, updates);
      }
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err) {
      setSaveError(err.message || t('dossier_err_save', 'Ошибка сохранения'));
    } finally {
      setSaving(false);
    }
  }, [
    canEdit, saving, violationStatus, violationReason, violationProofUrl, t, status,
    statusReason, notes, isBlacklisted, blacklistReason, shootingRating,
    flyingRating, buildingRating, farmingRating, overallRating, realName, telegramUsername, telegramPhone, telegramPhoneCountry, ignorePrefixChecks, onSave, profile?.userId
  ]);

  const handleRunGlobalSearch = useCallback(async () => {
    if (!onSearchGlobal || searchingGlobal) return;
    setSearchingGlobal(true);
    setGlobalSearchError(null);
    try {
      const query = profile?.steamId || profile?.userId;
      const res = await onSearchGlobal(query);
      if (res && res.success) {
        setGlobalData(res);
        const otherGuildIds = (res.profiles || [])
          .map(p => p.guildId)
          .filter(gId => gId !== profile?.guildId);
        if (otherGuildIds.length > 0) {
          setSelectedTargetGuildId(otherGuildIds[0]);
        }
      } else {
        setGlobalSearchError(res?.error || t('dossier_err_not_found', 'Ничего не найдено'));
      }
    } catch (err) {
      setGlobalSearchError(err.message || t('dossier_err_global_search', 'Ошибка поиска по глобальной базе'));
    } finally {
      setSearchingGlobal(false);
    }
  }, [onSearchGlobal, searchingGlobal, profile?.steamId, profile?.userId, profile?.guildId, t]);

  const handleSendMessageToLeader = useCallback(async (e) => {
    if (e) e.preventDefault();
    if (!onSendCrossClanMessage || !leaderMessageText.trim() || sendingLeaderMessage) return;

    setSendingLeaderMessage(true);
    setLeaderMessageSuccess(false);
    try {
      const targetUserId = profile?.userId;
      const res = await onSendCrossClanMessage(targetUserId, selectedTargetGuildId, leaderMessageText.trim());
      if (res && res.success) {
        setLeaderMessageText('');
        setLeaderMessageSuccess(true);
        setTimeout(() => setLeaderMessageSuccess(false), 3000);
        if (globalData && res.message) {
          setGlobalData(prev => ({
            ...prev,
            crossClanMessages: [...(prev.crossClanMessages || []), res.message]
          }));
        }
      } else {
        addNotification(res?.error || t('dossier_err_send_msg_fail', 'Не удалось отправить сообщение'), 'error');
      }
    } catch (err) {
      addNotification(err.message || t('dossier_err_send_msg_lead', 'Ошибка отправки сообщения лидеру'), 'error');
    } finally {
      setSendingLeaderMessage(false);
    }
  }, [onSendCrossClanMessage, leaderMessageText, sendingLeaderMessage, profile?.userId, selectedTargetGuildId, globalData, addNotification, t]);

  // Parse steam accounts (memoized)
  const steamAccounts = useMemo(() => {
    let list = [];
    if (profile?.steamAccountsJson) {
      try {
        const parsed = JSON.parse(profile.steamAccountsJson);
        if (Array.isArray(parsed)) list = parsed;
      } catch (e) { console.error('[Auto-caught Error]', e); }
    }
    if (list.length === 0 && profile?.steamId) {
      list.push({
        steamId: profile.steamId,
        name: profile.username || 'Steam Profile',
        rustHours: profile.verifiedHours ?? null,
        steamUrl: `https://steamcommunity.com/profiles/${profile.steamId}`,
        bmUrl: `https://www.battlemetrics.com/players?filter[search]=${profile.steamId}`
      });
    }
    return list;
  }, [profile?.steamAccountsJson, profile?.steamId, profile?.username, profile?.verifiedHours]);

  const renderStarRating = (value, onChange, label, icon) => (
    <StarRatingRow
      value={value}
      onChange={onChange}
      label={label}
      icon={icon}
      canEdit={canEdit}
      t={t}
    />
  );

  const getStatusBadge = (st) => {
    switch (st) {
      case 'ACTIVE':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-700/60">{t('dossier_in_clan', 'В клане')}</span>;
      case 'LEFT':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300/60 dark:border-slate-700/60">{t('dossier_archived', 'Вышел (Архив)')}</span>;
      case 'KICKED':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300/60 dark:border-amber-700/60">{t('dossier_kicked', 'Исключен')}</span>;
      case 'BLACKLISTED':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300 border border-red-300/60 dark:border-red-700/60">{t('dossier_blacklisted', 'Черный список')}</span>;
      default:
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">{st}</span>;
    }
  };

  if (!isOpen || !profile) return null;

  return (
    <div 
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/80 p-3 sm:p-4 md:p-5 animate-in fade-in overflow-hidden"
      onWheel={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
        }
      }}
    >
      <div className="bg-white dark:bg-slate-900 w-[92vw] max-w-[1300px] max-h-[88vh] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-950/40 shrink-0">
          <div className="flex items-center gap-3.5">
            <img
              src={profile.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png'}
              alt="Avatar"
              className="w-12 h-12 rounded-full border-2 border-slate-200 dark:border-slate-700 shadow-sm shrink-0 object-cover"
            />
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="font-bold text-lg text-slate-900 dark:text-white">
                  {profile.username || t('dossier_member', 'Участник клана')}
                </h3>
                {profile.realName && profile.realName.toLowerCase() !== (profile.username || '').toLowerCase() && (
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    ({profile.realName})
                  </span>
                )}
                {getStatusBadge(status)}
                {violationStatus === 'CONFIRMED' && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-600 text-white shadow-sm flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3" />{t('dossier_violator', 'Нарушитель')}</span>
                )}
                {violationStatus === 'SUSPICION' && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500 text-white shadow-sm flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />{t('dossier_suspect', 'Подозрение')}</span>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                <span>ID: {profile.userId}</span>
                <button
                  type="button"
                  onClick={handleCopyUserId}
                  className="hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  title={t('copy_id', 'Скопировать ID')}
                >
                  {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                {profile.joinedAt && (
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {new Date(profile.joinedAt).toLocaleDateString()}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 px-6 bg-white dark:bg-slate-900 shrink-0 gap-6 overflow-x-auto scrollbar-thin">
          <button
            type="button"
            onClick={() => setActiveTab('dossier')}
            className={`py-3 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'dossier'
                ? 'border-orange-500 text-orange-600 dark:text-orange-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >{t('dossier_skills_title', '📋 Личное дело и навыки')}</button>
          <button
            type="button"
            onClick={() => setActiveTab('activity')}
            className={`py-3 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'activity'
                ? 'border-orange-500 text-orange-600 dark:text-orange-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span>{t('clan_dossier_tab_tickets') || 'Тикеты и активность'}</span>
            {(userApplications.length > 0 || userVotes.length > 0) && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                {userApplications.length + userVotes.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`py-3 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'history'
                ? 'border-orange-500 text-orange-600 dark:text-orange-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Search className="w-3.5 h-3.5" />{t('dossier_history_clans', 'История в других кланах')}</button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 md:p-6 overflow-y-auto flex-1 space-y-5 scrollbar-thin overscroll-contain">
          {activeTab === 'dossier' && (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                
                {/* Left Column (7 cols): Steam Accounts + Age/Exp + Skills */}
                <div className="lg:col-span-7 space-y-4">
                  {/* Profile Details (Steam / Age / Hours / Exp) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    
                    {/* Steam Accounts Card */}
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-blue-500" />{t('dossier_steam_accounts', 'Steam Аккаунты кандидата')}</h4>
                      {steamAccounts.length === 0 ? (
                        <div className="text-xs text-slate-400 italic">{t('dossier_steam_unlinked', 'Steam не привязан или не указан в анкете')}</div>
                      ) : (
                        <div className="space-y-2">
                          {steamAccounts.map((acc, idx) => (
                            <div key={idx} className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between text-xs">
                              <div className="min-w-0 mr-2">
                                <div className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[170px]">
                                  {acc.name || acc.steamId}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {t('dossier_rust_hours_label', 'Часы Rust:')} <span className="font-semibold text-orange-600 dark:text-orange-400">{acc.rustHours !== null && acc.rustHours !== undefined ? `${acc.rustHours} ${t('clan_hours_short', 'ч.')}` : t('dossier_hours_hidden', 'Скрыты')}</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {acc.steamUrl && isValidHttpUrl(acc.steamUrl) && (
                                  <button
                                    type="button"
                                    onClick={() => openSafeExternalUrl(acc.steamUrl)}
                                    className="px-2 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                                  >
                                    Steam <ExternalLink className="w-3 h-3" />
                                  </button>
                                )}
                                {acc.bmUrl && isValidHttpUrl(acc.bmUrl) && (
                                  <button
                                    type="button"
                                    onClick={() => openSafeExternalUrl(acc.bmUrl)}
                                    className="px-2 py-1 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-600 dark:text-blue-400 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                                  >
                                    BM <ExternalLink className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Claimed vs Verified hours summary */}
                      <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-xs">
                        <span className="text-slate-500">{t('dossier_claimed_in_app', 'Заявлено в анкете:')}</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{profile.claimedHours ? `${profile.claimedHours} ${t('clan_hours_short', 'ч.')}` : t('dossier_not_specified', 'Не указано')}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">{t('dossier_verified_steam_api', 'Подтверждено Steam API:')}</span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {profile.verifiedHours !== null && profile.verifiedHours !== undefined ? `${profile.verifiedHours} ${t('clan_hours_short', 'ч.')}` : t('dossier_profile_hidden', 'Профиль скрыт')}
                        </span>
                      </div>
                    </div>

                    {/* Age & Experience / Application Card */}
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2.5 flex flex-col">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-orange-500" />
                        {t('dossier_app_data', 'Данные из анкеты')}
                      </h4>
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="text-slate-500 shrink-0">{t('dossier_real_name_label', 'Имя:')}</span>
                        {canEdit ? (
                          <input
                            type="text"
                            maxLength={32}
                            value={realName}
                            onChange={e => setRealName(e.target.value)}
                            placeholder={t('dossier_real_name_ph', 'Не указано')}
                            className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs w-36 outline-none focus:ring-1 focus:ring-orange-500"
                          />
                        ) : (
                          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {realName || t('dossier_not_specified', 'Не указано')}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">{t('dossier_age_label', 'Возраст:')}</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{profile.age ? `${profile.age} ${t('clan_years', 'лет')}` : t('dossier_not_specified_m', 'Не указан')}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 flex items-center gap-1">
                          <Send className="w-3 h-3 text-sky-500" />
                          <span>Telegram:</span>
                        </span>
                        {canEdit ? (
                          <div className="flex items-center gap-1">
                            <span className="text-slate-400 font-mono text-[11px]">@</span>
                            <input
                              type="text"
                              value={telegramUsername}
                              onChange={e => setTelegramUsername(e.target.value)}
                              placeholder="username"
                              className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs w-28 outline-none focus:ring-1 focus:ring-sky-500"
                            />
                          </div>
                        ) : (
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {telegramUsername ? `@${telegramUsername.replace(/^@/, '')}` : t('dossier_not_specified_m', 'Не указан')}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="text-slate-500 shrink-0">{t('dossier_tg_phone_label', 'Телефон TG:')}</span>
                        {canEdit ? (
                          <div className="flex items-center gap-1 min-w-0">
                            <select
                              value={telegramPhoneCountry}
                              onChange={e => setTelegramPhoneCountry(e.target.value)}
                              className="px-1 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                            >
                              <option value="UA">UA +380</option>
                              <option value="RU">RU +7</option>
                              <option value="KZ">KZ +7</option>
                              <option value="BY">BY +375</option>
                              <option value="PL">PL +48</option>
                              <option value="DE">DE +49</option>
                              <option value="OTHER">{t('dossier_tg_country_other', 'Другая')} +</option>
                            </select>
                            <input
                              type="text"
                              maxLength={25}
                              value={telegramPhone}
                              onChange={e => setTelegramPhone(e.target.value)}
                              placeholder={t('dossier_tg_phone_ph', '+380991234567')}
                              className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs w-28 font-mono outline-none focus:ring-1 focus:ring-sky-500"
                            />
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold font-mono text-slate-800 dark:text-slate-200 truncate">
                              {telegramPhone || t('dossier_not_specified_m', 'Не указан')}
                            </span>
                            {telegramPhone && (
                              <button
                                type="button"
                                onClick={() => handleCopyText(telegramPhone, 'tg_phone')}
                                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                                title={t('copy', 'Копировать')}
                              >
                                {copiedLeaderId === 'tg_phone' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-slate-500" title={t('dossier_ignore_prefix_hint', 'Игнорировать отсутствие тега клана в нике Steam')}>
                          {t('dossier_ignore_prefix', 'Игнорировать префикс:')}
                        </span>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={ignorePrefixChecks}
                            onChange={e => setIgnorePrefixChecks(e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-orange-500 focus:ring-orange-400"
                          />
                          <span className="text-[11px] text-slate-600 dark:text-slate-400 font-medium">
                            {ignorePrefixChecks ? t('clan_yes', 'Да') : t('clan_no', 'Нет')}
                          </span>
                        </label>
                      </div>
                      <div className="flex-1 flex flex-col text-xs space-y-1">
                        <span className="text-slate-500 font-medium">{t('dossier_exp_label', 'Опыт / Прайм-тайм / О себе:')}</span>
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 text-xs leading-relaxed flex-1 overflow-y-auto max-h-[110px] whitespace-pre-line">
                          {profile.experience || t('dossier_not_filled', 'Не заполнено')}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Skill Ratings (1-5 stars) in 2 columns */}
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-sm space-y-3">
                    <div className="flex items-center justify-between mb-0.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                        <Award className="w-4 h-4 text-amber-500" />
                        {t('dossier_skill_rating_title', 'Оценка навыков участника (1 – 5 звёзд)')}
                      </h4>
                      <span className="text-[11px] text-slate-400">{t('dossier_click_star_hint', 'Нажмите на звезду для изменения')}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {renderStarRating(shootingRating, setShootingRating, t('dossier_skill_pvp', 'Стрельба (PvP)'), Crosshair)}
                      {renderStarRating(flyingRating, setFlyingRating, t('dossier_skill_pilot', 'Пилотирование (Коптер/Scrap)'), Plane)}
                      {renderStarRating(buildingRating, setBuildingRating, t('dossier_skill_build', 'Строительство (Билдинг)'), Hammer)}
                      {renderStarRating(farmingRating, setFarmingRating, t('dossier_skill_farm', 'Фарм (Ресурсы/Компоненты)'), Pickaxe)}
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                      {renderStarRating(overallRating, setOverallRating, t('dossier_skill_overall', '⭐ Общая оценка бойца'), Star)}
                    </div>
                  </div>
                </div>

                {/* Right Column (5 cols): Officer Notes + Status & Discipline */}
                <div className="lg:col-span-5 space-y-4">
                  {/* Officer Notes / Comments */}
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-sm space-y-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-blue-500" />
                      {t('dossier_officer_notes', 'Заметки офицеров / Личное дело')}
                    </label>
                    <textarea
                      disabled={!canEdit}
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      placeholder={t('dossier_officer_notes_ph', 'Опишите поведение игрока, пунктуальность, участие в рейдах, нарушения или достижения...')}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-orange-500/50 min-h-[90px] max-h-[140px] resize-y"
                    />
                  </div>

                  {/* Status and Discipline */}
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-sm space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-orange-500" />
                      {t('dossier_status_discipline', 'Статус участника и дисциплина')}
                    </h4>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {[
                        { id: 'ACTIVE', label: t('dossier_in_clan', 'В клане'), color: 'emerald' },
                        { id: 'LEFT', label: t('dossier_archived', 'Вышел (Архив)'), color: 'slate' },
                        { id: 'KICKED', label: t('dossier_kicked', 'Исключен'), color: 'amber' },
                        { id: 'BLACKLISTED', label: t('dossier_blacklisted', 'Черный список'), color: 'red' }
                      ].map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!canEdit}
                          onClick={() => handleStatusChange(opt.id)}
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-semibold border transition-colors cursor-pointer text-center ${
                            status === opt.id
                              ? opt.color === 'emerald'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                : opt.color === 'amber'
                                ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                                : opt.color === 'red'
                                ? 'bg-red-600 text-white border-red-600 shadow-sm'
                                : 'bg-slate-700 text-white border-slate-700 shadow-sm'
                              : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {status !== 'ACTIVE' && (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {status === 'BLACKLISTED' ? t('dossier_blacklist_reason_label', 'Причина занесения в Черный Список *') : t('dossier_leave_reason_label', 'Причина выхода / исключения')}
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={status === 'BLACKLISTED' ? blacklistReason : statusReason}
                          onChange={e => {
                            if (status === 'BLACKLISTED') {
                              setBlacklistReason(e.target.value);
                              setStatusReason(e.target.value);
                            } else {
                              setStatusReason(e.target.value);
                            }
                          }}
                          placeholder={status === 'BLACKLISTED' ? t('dossier_blacklist_reason_ph', 'Например: Токсичность, оскорбление клана, слив баз...') : t('dossier_leave_reason_ph', 'Причина...')}
                          className="w-full px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-orange-500/50"
                        />
                      </div>
                    )}

                    {/* Violation / Fair Play Selection Section */}
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ShieldAlert className={`w-4 h-4 shrink-0 ${violationStatus === 'CONFIRMED' ? 'text-red-500' : violationStatus === 'SUSPICION' ? 'text-amber-500' : 'text-slate-400'}`} />
                          <div>
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{t('dossier_fairplay_title', t('dossier_anticheat_title', 'Нарушение правил сообщества / Нечестная игра'))}</div>
                            <div className="text-[10px] text-slate-500">{t('dossier_fairplay_desc', t('dossier_anticheat_desc', 'Подозрение или подтвержденный нарушитель правил'))}</div>
                          </div>
                        </div>
                        
                        {/* 3-State Selector */}
                        <div className="inline-flex rounded-xl p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => setViolationStatus('NONE')}
                            className={`px-2 py-1 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                              violationStatus === 'NONE'
                                ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm'
                                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
                            }`}
                          >
                            {t('dossier_violator_none', 'В норме')}
                          </button>
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => setViolationStatus('SUSPICION')}
                            className={`px-2 py-1 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                              violationStatus === 'SUSPICION'
                                ? 'bg-amber-500 text-white shadow-sm shadow-amber-500/20'
                                : 'text-slate-500 hover:text-amber-600 dark:hover:text-amber-400'
                            }`}
                          >
                            ⚠️ {t('dossier_violator_suspicion', 'Подозрение')}
                          </button>
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => setViolationStatus('CONFIRMED')}
                            className={`px-2 py-1 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                              violationStatus === 'CONFIRMED'
                                ? 'bg-red-600 text-white shadow-sm shadow-red-600/20'
                                : 'text-slate-500 hover:text-red-600 dark:hover:text-red-400'
                            }`}
                          >
                            🚨 {t('dossier_violator_confirmed', 'Нарушитель правил')}
                          </button>
                        </div>
                      </div>

                      {/* Detail fields when SUSPICION or CONFIRMED */}
                      {violationStatus !== 'NONE' && (
                        <div className="p-3 rounded-xl bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 space-y-2.5 animate-in fade-in duration-150">
                          <div>
                            <label className="block text-xs font-semibold text-red-900 dark:text-red-300 mb-1">
                              {t('dossier_why_violator', 'Детали нарушения / Причина *')}
                            </label>
                            <textarea
                              rows={2}
                              disabled={!canEdit}
                              value={violationReason}
                              onChange={e => setViolationReason(e.target.value)}
                              placeholder={t('dossier_why_violator_ph', 'Опишите подробности нарушения правил или нечестной игры...')}
                              className="w-full px-3 py-1.5 border border-red-200 dark:border-red-800 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-red-500/50 resize-none"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-red-900 dark:text-red-300 mb-1">
                              {t('dossier_proof_url_label', 'Ссылка на доказательства (одна ссылка) *')}
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="url"
                                disabled={!canEdit}
                                value={violationProofUrl}
                                onChange={e => {
                                  setViolationProofUrl(e.target.value);
                                  setSaveError(null);
                                }}
                                placeholder={t('dossier_proof_url_ph', 'https://youtu.be/... или https://medal.tv/...')}
                                className="flex-1 px-3 py-1.5 border border-red-200 dark:border-red-800 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-red-500/50 font-mono"
                              />
                              {violationProofUrl && isValidHttpUrl(violationProofUrl) && (
                                <button
                                  type="button"
                                  onClick={() => openSafeExternalUrl(violationProofUrl)}
                                  className="px-2.5 py-1.5 bg-red-100 hover:bg-red-200 dark:bg-red-900/60 text-red-700 dark:text-red-200 rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                                  title={t('dossier_verify_link', 'Проверить ссылку')}
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>{t('common_open', 'Открыть')}</span>
                                </button>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 mt-0.5 block">
                              {t('dossier_proof_url_hint', 'Веб-ссылка на видеозапись или скриншот на хостинге.')}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {saveError && (
                    <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{saveError}</span>
                    </div>
                  )}

                  {saveSuccess && (
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 rounded-xl text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{t('dossier_saved_success', 'Досье успешно обновлено!')}</span>
                    </div>
                  )}
                </div>
              </div>
            </form>
          )}

          {activeTab === 'activity' && (
            <div className="space-y-6">
              {/* Section 1: Tickets & Applications */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                    <ScrollText className="w-3.5 h-3.5 text-blue-500" />
                    <span>{t('dossier_tickets_title', 'Заявки и тикеты в клан')} ({userApplications.length})</span>
                  </h4>
                </div>

                {userApplications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/20 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                    {t('clan_dossier_no_tickets') || 'У пользователя нет поданных заявок или открытых тикетов.'}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {userApplications.map((app) => {
                      const appliedDate = app.appliedAt ? new Date(app.appliedAt).toLocaleString() : '—';
                      const statusColor = app.status === 'ACCEPTED' 
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : app.status === 'REJECTED' || app.status === 'AUTO_REJECTED'
                        ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 border-red-200 dark:border-red-800'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800';
                      
                      return (
                        <div
                          key={app.id}
                          className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-xs text-slate-900 dark:text-white">
                                {t('dossier_app_ticket_prefix', 'Заявка')} #{app.id != null ? (typeof app.id === 'string' ? app.id.slice(0, 8) : app.id) : 'Ticket'}
                              </span>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusColor}`}>
                                {app.status || 'PENDING'}
                              </span>
                              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {appliedDate}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                              {app.age && <span>{t('dossier_age_label', 'Возраст:')} <strong>{app.age}</strong></span>}
                              {app.hours && <span>{t('clan_hours', 'Часы:')} <strong>{app.hours} {t('clan_hours_short', 'ч.')}</strong></span>}
                              {app.exp && <span className="truncate max-w-xs">{t('dossier_exp_short', 'Опыт:')} {app.exp}</span>}
                            </div>
                          </div>

                          <div className="shrink-0 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (onViewTranscript) {
                                  onViewTranscript(app);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-orange-500 hover:text-orange-600 dark:hover:text-orange-400 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                            >
                              <ScrollText className="w-3.5 h-3.5 text-orange-500" />
                              <span>{t('clan_dossier_view_transcript') || 'Транскрипт тикета'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Section 2: Voting Participation */}
              <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                    <Vote className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{t('clan_dossier_votes_history') || 'Участие в голосованиях'} ({userVotes.length})</span>
                  </h4>
                </div>

                {userVotes.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/20 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                    {t('clan_dossier_no_votes') || 'Пользователь не участвовал в недавних голосованиях.'}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {userVotes.map((v, idx) => {
                      let myChoice = null;
                      try {
                        const voters = v.votersJson ? JSON.parse(v.votersJson) : [];
                        const found = voters.find(vt => vt.userId === profile.userId || vt === profile.userId);
                        if (found && typeof found === 'object') myChoice = found.choice || found.option;
                      } catch (e) { console.error('[Auto-caught Error]', e); }

                      return (
                        <div
                          key={v.id || idx}
                          className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-white truncate">
                              {v.title || v.question || t('clan_default_poll_title', 'Клановое голосование')}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {t('clan_status_label', 'Статус:')} <span className={v.active !== false ? 'text-emerald-500' : 'text-slate-400'}>{v.active !== false ? t('clan_poll_active', 'Активно') : t('clan_poll_closed', 'Завершено')}</span>
                              {v.createdAt && ` • ${new Date(v.createdAt).toLocaleDateString()}`}
                            </div>
                          </div>
                          {myChoice !== null && (
                            <span className="px-2 py-1 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold border border-indigo-200 dark:border-indigo-800 text-[11px] shrink-0">
                              {t('dossier_vote_choice', 'Выбор:')} {myChoice}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Section 3: Warnings list */}
              {userWarnings.length > 0 && (
                <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                    <span>{t('dossier_user_warnings', 'Предупреждения пользователя')} ({userWarnings.length})</span>
                  </h4>
                  <div className="space-y-2">
                    {userWarnings.map(w => (
                      <div
                        key={w.id}
                        className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                          w.active
                            ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/60'
                            : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 opacity-70'
                        }`}
                      >
                        <div>
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {w.reason}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {t('clan_moderator', 'Модератор:')} {w.moderatorTag} • {new Date(w.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                          w.active
                            ? 'bg-amber-200 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}>
                          {w.active ? t('clan_warn_active', 'Активен') : t('clan_warn_inactive', 'Снят')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {t('dossier_global_search_title', 'Глобальная проверка по базе всех кланов Industrial Hub')}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    <span>{t('dossier_search_discord_id', 'Поиск по Discord ID:')} <strong className="text-slate-800 dark:text-slate-200">{profile.userId}</strong> {t('dossier_and_steam_id', 'и Steam ID:')} <strong className="text-slate-800 dark:text-slate-200">{profile.steamId || t('dossier_not_specified_m', 'Не указан')}</strong></span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={searchingGlobal}
                  onClick={handleRunGlobalSearch}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {searchingGlobal ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>{t('common_searching', 'Поиск...')}</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-3.5 h-3.5" />
                      <span>{t('dossier_start_search', 'Начать поиск')}</span>
                    </>
                  )}
                </button>
              </div>

              {globalSearchError && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 rounded-xl text-xs text-amber-700 dark:text-amber-300">
                  {globalSearchError}
                </div>
              )}

              {searchingGlobal && (
                <DossierModalGlobalSkeleton />
              )}

              {!searchingGlobal && globalData && (
                <div className="space-y-4">
                  {/* Multi-Clan Warning Banner */}
                  {globalData.isMultiClan && (
                    <div className="p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border-2 border-amber-400 dark:border-amber-700/80 shadow-sm space-y-2.5 animate-in slide-in-from-top-2">
                      <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200 font-bold text-xs uppercase tracking-wide">
                        <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0" />
                        <span>{t('dossier_multiclan_warning_title', '⚠️ ОБНАРУЖЕН МУЛЬТИКЛАН / РАСХОЖДЕНИЯ В ДАННЫХ')}</span>
                      </div>
                      <p className="text-xs text-amber-700 dark:text-amber-300">
                        {t('dossier_multiclan_warning_desc', 'Данный игрок одновременно числится на нескольких серверах кланов или указал противоречивую информацию о себе (часы, возраст). Рекомендуется связаться с лидерами других кланов.')}
                      </p>
                      {globalData.conflicts && globalData.conflicts.length > 0 && (
                        <div className="p-2.5 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-amber-200/80 dark:border-amber-800/60 text-xs space-y-1">
                          {globalData.conflicts.map((c, i) => (
                            <div key={i} className="text-amber-900 dark:text-amber-200 font-medium flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                              <span>{c}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center justify-between">
                    <span>{t('dossier_records_found', 'Найдено записей на серверах:')} {globalData.profiles?.length || 0}</span>
                  </div>

                  {(!globalData.profiles || globalData.profiles.length === 0) ? (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/20 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                      {t('dossier_no_other_clans', 'Записей в других кланах не найдено. Пользователь не состоял в других кланах или у него чистая история.')}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {globalData.profiles.map((rec, idx) => {
                        const guildLeader = globalData.leaders?.[rec.guildId];
                        return (
                          <div
                            key={idx}
                            className={`p-4 rounded-2xl border text-xs space-y-3 ${
                              rec.isBlacklisted || rec.status === 'BLACKLISTED' || rec.violationReport || rec.cheaterReport
                                ? 'bg-red-50/60 dark:bg-red-950/20 border-red-200 dark:border-red-900/60'
                                : 'bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                                <span className="text-sm">{rec.guild?.name || `${t('clan_server_id_prefix', 'Сервер ID:')} ${rec.guildId}`}</span>
                                {getStatusBadge(rec.status)}
                                {(rec.violationStatus === 'CONFIRMED' || rec.cheaterStatus === 'CONFIRMED') && (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-600 text-white">
                                    🚨 {t('dossier_violator', 'НАРУШИТЕЛЬ')}
                                  </span>
                                )}
                                {(rec.violationStatus === 'SUSPICION' || rec.cheaterStatus === 'SUSPICION') && (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500 text-white">
                                    ⚠️ {t('dossier_suspicion_upper', 'ПОДОЗРЕНИЕ')}
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-slate-400">
                                {t('dossier_updated_date', 'Обновлено:')} {new Date(rec.updatedAt).toLocaleDateString()}
                              </span>
                            </div>

                            {/* Stated Data in this Clan */}
                            <div className="flex flex-wrap gap-2 text-[11px]">
                              {rec.age && (
                                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                                  {t('dossier_age_label', 'Возраст:')} {rec.age} {t('clan_years', 'лет')}
                                </span>
                              )}
                              {(rec.claimedHours || rec.verifiedHours) && (
                                <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium">
                                  {t('dossier_rust_hours_label', 'Часы Rust:')} {rec.verifiedHours ? `${rec.verifiedHours} ${t('clan_hours_short', 'ч.')} (${t('dossier_verified', 'проверено')})` : `${rec.claimedHours} ${t('clan_hours_short', 'ч.')} (${t('dossier_claimed', 'заявлено')})`}
                                </span>
                              )}
                            </div>

                            {(rec.violationReason || rec.cheaterReason) && (
                              <div className="p-2 rounded bg-red-100/90 dark:bg-red-900/40 text-red-800 dark:text-red-200 text-[11px] space-y-1">
                                <div><strong>{t('dossier_violator_reason_label', 'Причина отметки нарушителя правил:')}</strong> {rec.violationReason || rec.cheaterReason}</div>
                                {(rec.violationProofUrl || rec.cheaterProofUrl) && isValidHttpUrl(rec.violationProofUrl || rec.cheaterProofUrl) && (
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() => openSafeExternalUrl(rec.violationProofUrl || rec.cheaterProofUrl)}
                                      className="text-red-700 dark:text-red-300 underline font-semibold flex items-center gap-1 text-left cursor-pointer"
                                    >
                                      <span>{t('dossier_proofs_label', 'Доказательства:')} {rec.violationProofUrl || rec.cheaterProofUrl}</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}

                            {rec.blacklistReason && (
                              <div className="p-2 rounded bg-red-100/80 dark:bg-red-900/30 text-red-800 dark:text-red-300 text-[11px]">
                                <strong>{t('dossier_blacklist_reason_short', 'Причина ЧС:')}</strong> {rec.blacklistReason}
                              </div>
                            )}

                            {rec.notes && (
                              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                <strong>{t('dossier_officer_notes_short', 'Заметки офицеров:')}</strong> {rec.notes}
                              </div>
                            )}

                            {/* Clan Leader Contact Card */}
                            {guildLeader && (
                              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 overflow-hidden">
                                  <img
                                    src={guildLeader.leaderAvatar || 'https://cdn.discordapp.com/embed/avatars/0.png'}
                                    alt="Leader Avatar"
                                    className="w-7 h-7 rounded-full object-cover shrink-0 border"
                                  />
                                  <div className="overflow-hidden">
                                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                                      {t('clan_leader_title', 'Лидер:')} {guildLeader.leaderDisplayName || guildLeader.leaderTag}
                                    </div>
                                    <div className="text-[10px] text-slate-400 font-mono truncate">
                                      ID: {guildLeader.leaderId}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleCopyText(guildLeader.leaderId, `leader_${rec.guildId}`)}
                                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                    title={t('dossier_copy_leader_id', 'Скопировать Discord ID лидера')}
                                  >
                                    {copiedLeaderId === `leader_${rec.guildId}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                                    <span>{t('common_copy_id', 'Копировать ID')}</span>
                                  </button>
                                  {guildLeader.leaderId && /^\d{15,22}$/.test(String(guildLeader.leaderId)) && (
                                    <button
                                      type="button"
                                      onClick={() => openSafeExternalUrl(`https://discord.com/users/${guildLeader.leaderId}`)}
                                      className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                      title={t('dossier_open_discord_profile', 'Открыть профиль в Discord')}
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      <span>Discord</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Cross-Clan Leader Messaging Widget */}
                  <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <MessageSquare className="w-4 h-4 text-blue-500" />
                        {t('dossier_leader_chat_title', 'Связь между лидерами кланов по этому игроку')}
                      </h4>
                      <span className="text-[10px] text-slate-400">{t('dossier_direct_hub_chat', 'Прямой чат в Industrial Hub')}</span>
                    </div>

                    {/* Messages Thread */}
                    {globalData.crossClanMessages && globalData.crossClanMessages.length > 0 ? (
                      <div className="space-y-2 max-h-48 overflow-y-auto p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 scrollbar-thin">
                        {globalData.crossClanMessages.map((msg, i) => (
                          <div key={i} className="text-xs p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/50 space-y-0.5">
                            <div className="flex items-center justify-between text-[10px] text-slate-400">
                              <span className="font-bold text-slate-700 dark:text-slate-300">{msg.senderName}</span>
                              <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            </div>
                            <p className="text-slate-800 dark:text-slate-200">{msg.content}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400 italic text-center py-2">
                        {t('dossier_no_leader_messages', 'Сообщений между лидерами по этому игроку пока нет. Напишите, чтобы связаться.')}
                      </div>
                    )}

                    {/* Message input */}
                    <form onSubmit={handleSendMessageToLeader} className="space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={leaderMessageText}
                          onChange={e => setLeaderMessageText(e.target.value)}
                          placeholder={t('dossier_lead_msg_ph', 'Напишите сообщение лидеру другого клана...')}
                          className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-blue-500/50"
                        />
                        <button
                          type="submit"
                          disabled={!leaderMessageText.trim() || sendingLeaderMessage}
                          className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{sendingLeaderMessage ? t('common_sending', 'Отправка...') : t('common_send', 'Отправить')}</span>
                        </button>
                      </div>
                      {leaderMessageSuccess && (
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          <span>{t('dossier_msg_sent_success', 'Сообщение успешно доставлено и сохранено!')}</span>
                        </div>
                      )}
                    </form>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-950/40 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
          >
            {t('common_close', 'Закрыть')}
          </button>

          {canEdit && activeTab === 'dossier' && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-orange-600 hover:bg-orange-700 text-white shadow-sm shadow-orange-500/20 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('common_saving', 'Сохранение...')}</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>{t('common_save_changes', 'Сохранить изменения')}</span>
                </>
              )}
            </button>
          )}
        </div>

      </div>
    </div>
  );
}

export default React.memo(MemberDossierModal);
