import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  RefreshCw, Sliders, Hash, UserPlus, UserCheck, Check, AlertTriangle, AlertCircle,
  ScrollText, ShieldCheck, Clock, ExternalLink, Eye, EyeOff, X, ArrowRight, ArrowLeft,
  Upload, Loader2, CheckCircle2, HardDrive, Trash2, FileEdit, Image as ImageIcon,
  Info, ChevronDown, Palette, ArrowUp, ArrowDown, Plus, RotateCcw, Folder, Layers,
  Smile, Undo2, Redo2
} from 'lucide-react';
import { ToggleSwitch } from '../../clanManager/components/ToggleSwitch';
import DiscordPanelChannelBar from '../../../components/DiscordPanelChannelBar';
import { normalizeImageUrl } from '../../../utils/urlHelper';
import { uploadBanner, deleteBanner } from '../../../services/uploadService';
import { proofreadRecruitmentText, getPresetBanners } from '../../../services/aiService';
import {
  validateEmbedTitle,
  validateEmbedDescription,
  validateBannerImageUrl,
  validateDiscordInviteUrl,
  validateDiscordUserId,
  validateEmbedFooter,
  validateButtonLabel,
  DISCORD_LIMITS
} from '../../../utils/discordValidation';
import { HelpTooltip } from './HelpTooltip';

export default function RecruitmentMessageTab({
  t,
  config,
  rConfig,
  cConfig,
  discordInfo,
  rosterData,
  applicationsData,
  pendingAppsCount,
  gridTwoCols,
  effectiveGuildId,
  isFullScreenWindow,
  isCompanionWindowVisible,
  showDiscordLivePreview,
  setShowDiscordLivePreview,
  handleCreateRecruitmentInvite,
  creatingRecruitmentInvite,
  recruitmentInviteStatus,
  setRecruitmentInviteStatus,
  checkingRecruitmentInvite,
  verifyRecruitmentInvite,
  queueAutoSave,
  sendProxyAction,
  setActiveTab,
  setActiveSubTab,
  openExternalUrl,
  setAiPreviewOverride,
  updateRConfig,
  handlePublishOrMoveRecruitment,
  handleSyncRecruitment,
  handleDeleteRecruitment,
  latestConfigRef
}) {
  const [userMetaExpanded, setUserMetaExpanded] = useState(false);
  const isMetaExpanded = Boolean(userMetaExpanded);
  const isMetaActive = rConfig.includeMetadataLines !== false;

  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadBannerError, setUploadBannerError] = useState('');
  const bannerFileInputRef = useRef(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState(null);
  const [aiError, setAiError] = useState('');
  const [isAiPreviewing, setIsAiPreviewing] = useState(false);
  const [presetBanners, setPresetBanners] = useState([]);

  useEffect(() => {
    let isMounted = true;
    getPresetBanners().then(data => {
      if (isMounted && Array.isArray(data) && data.length > 0) {
        setPresetBanners(data);
      }
    });
    return () => { isMounted = false; };
  }, []);

  const titleValidation = useMemo(() => validateEmbedTitle(rConfig.title), [rConfig.title]);
  const descValidation = useMemo(() => validateEmbedDescription(rConfig.text, isMetaActive, 80), [rConfig.text, isMetaActive]);
  const bannerValidation = useMemo(() => validateBannerImageUrl(rConfig.banner), [rConfig.banner]);
  const inviteValidation = useMemo(() => validateDiscordInviteUrl(rConfig.link ?? (config?.discordLink ?? '')), [rConfig.link, config?.discordLink]);
  const leaderIdValidation = useMemo(() => validateDiscordUserId(rConfig.customLeaderId), [rConfig.customLeaderId]);
  const footerValidation = useMemo(() => validateEmbedFooter(rConfig.footerText), [rConfig.footerText]);
  const buttonValidation = useMemo(() => validateButtonLabel(rConfig.buttonText), [rConfig.buttonText]);
  const closedButtonValidation = useMemo(() => validateButtonLabel(rConfig.closedButtonText), [rConfig.closedButtonText]);

  const leaders = useMemo(() => (
    rosterData?.roster?.filter(m => m.roles?.includes(config?.leaderRoleId)) || []
  ), [rosterData?.roster, config?.leaderRoleId]);
  const firstLeader = leaders[0];

  const resetRecruitmentMessageConfig = useCallback(() => {
    const defaultTitle = config?.name ? `${t('clan_recruit_title_prefix', 'Набор в клан')} ${config.name}` : t('clan_rec_base', 'Набор в клан');
    const defaultText = t('clan_auto_v2_1023', 'Требования:\n\n**MAIN**\nВозраст: 20+\nЧасы: 5000+\nТребования: 8+ часов онлайна\nНавыки: Желательна универсальность\n\n**Билдер:**\nВозраст: 18+\nЧасы: 3000+\nТребования: 6+ часов онлайна\nНавыки: Умение быстро строить кастомные базы');
    const defaultBanner = 'https://i.imgur.com/UaMfYMK.png';
    const defaultBtn = t('clan_recruit_btn_default', 'Подать заявку');
    const baseConfig = (latestConfigRef && latestConfigRef.current) ? latestConfigRef.current : config;
    let baseRConfig = rConfig;
    try {
      if (baseConfig?.recruitmentConfigJson) {
        baseRConfig = typeof baseConfig.recruitmentConfigJson === 'string'
          ? JSON.parse(baseConfig.recruitmentConfigJson)
          : baseConfig.recruitmentConfigJson;
      }
    } catch {
      baseRConfig = rConfig;
    }
    const newConfig = {
      ...baseRConfig,
      title: defaultTitle,
      text: defaultText,
      banner: defaultBanner,
      buttonText: defaultBtn,
      footerText: ''
    };
    queueAutoSave({ ...baseConfig, recruitmentConfigJson: JSON.stringify(newConfig) }, true);
  }, [config, rConfig, queueAutoSave, latestConfigRef, t]);

  const handleRunProofreading = useCallback(async () => {
    const textToAnalyze = rConfig.text;
    if (!textToAnalyze || !textToAnalyze.trim()) return;
    setIsAnalyzing(true);
    setAiError('');
    setAiSuggestion(null);
    try {
      const currentMd = rConfig.markdownEnabled !== false;
      const res = await proofreadRecruitmentText(textToAnalyze, currentMd);
      if (res.success && res.data) {
        setAiSuggestion({
          improvedText: res.data.improvedText,
          suggestedMarkdown: res.data.suggestedMarkdown,
          hasChanges: res.data.hasChanges,
          summary: res.data.summary,
          providerName: res.providerName || res.provider || ''
        });
      } else {
        setAiError(res.error || t('clan_ai_err_general', 'Не удалось проанализировать текст'));
      }
    } catch (err) {
      setAiError(err.message || t('clan_ai_err_general', 'Не удалось проанализировать текст'));
    } finally {
      setIsAnalyzing(false);
    }
  }, [rConfig.text, rConfig.markdownEnabled, t]);

  const textHistoryRef = useRef([rConfig.text || '']);
  const historyIndexRef = useRef(0);
  const typingTimerRef = useRef(null);
  const isUndoRedoActionRef = useRef(false);
  const [, setHistoryTick] = useState(0);

  useEffect(() => {
    if (textHistoryRef.current.length === 1 && textHistoryRef.current[0] === '' && rConfig.text) {
      textHistoryRef.current = [rConfig.text];
      historyIndexRef.current = 0;
      setHistoryTick(tk => tk + 1);
    }
  }, [rConfig.text]);

  const pushTextHistory = useCallback((newText) => {
    if (isUndoRedoActionRef.current) return;
    const currentHist = textHistoryRef.current;
    const currentIndex = historyIndexRef.current;
    if (currentHist[currentIndex] === newText) return;
    const nextHist = currentHist.slice(0, currentIndex + 1);
    nextHist.push(newText);
    if (nextHist.length > 50) nextHist.shift();
    textHistoryRef.current = nextHist;
    historyIndexRef.current = nextHist.length - 1;
    setHistoryTick(tk => tk + 1);
  }, []);

  const handleUndoText = useCallback(() => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (historyIndexRef.current > 0) {
      historyIndexRef.current -= 1;
      const prevText = textHistoryRef.current[historyIndexRef.current];
      isUndoRedoActionRef.current = true;
      updateRConfig('text', prevText, false);
      setHistoryTick(tk => tk + 1);
      setTimeout(() => { isUndoRedoActionRef.current = false; }, 50);
    }
  }, [updateRConfig]);

  const handleRedoText = useCallback(() => {
    if (historyIndexRef.current < textHistoryRef.current.length - 1) {
      historyIndexRef.current += 1;
      const nextText = textHistoryRef.current[historyIndexRef.current];
      isUndoRedoActionRef.current = true;
      updateRConfig('text', nextText, false);
      setHistoryTick(tk => tk + 1);
      setTimeout(() => { isUndoRedoActionRef.current = false; }, 50);
    }
  }, [updateRConfig]);

  const handleTextChange = useCallback((newVal) => {
    updateRConfig('text', newVal, false);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      pushTextHistory(newVal);
    }, 350);
  }, [updateRConfig, pushTextHistory]);

  const handleTextKeyDown = useCallback((e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ')) {
      if (e.shiftKey) {
        e.preventDefault();
        handleRedoText();
      } else {
        e.preventDefault();
        if (typingTimerRef.current) {
          clearTimeout(typingTimerRef.current);
          typingTimerRef.current = null;
          pushTextHistory(rConfig.text);
        }
        handleUndoText();
      }
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y' || e.code === 'KeyY')) {
      e.preventDefault();
      handleRedoText();
    }
  }, [handleUndoText, handleRedoText, pushTextHistory, rConfig.text]);

  const handleApplyAiSuggestion = useCallback(() => {
    if (!aiSuggestion) return;
    pushTextHistory(rConfig.text);
    pushTextHistory(aiSuggestion.improvedText);
    const newConfig = { ...rConfig, text: aiSuggestion.improvedText };
    if (typeof aiSuggestion.suggestedMarkdown === 'boolean') {
      newConfig.markdownEnabled = aiSuggestion.suggestedMarkdown;
    }
    queueAutoSave({ ...config, recruitmentConfigJson: JSON.stringify(newConfig) }, true);
    setAiSuggestion(null);
    setAiError('');
    setIsAiPreviewing(false);
    if (setAiPreviewOverride) setAiPreviewOverride(null);
  }, [aiSuggestion, rConfig, config, queueAutoSave, setAiPreviewOverride, pushTextHistory]);

  const handleDeclineAiSuggestion = useCallback(() => {
    setAiSuggestion(null);
    setAiError('');
    setIsAiPreviewing(false);
    if (setAiPreviewOverride) setAiPreviewOverride(null);
  }, [setAiPreviewOverride]);

  const handleToggleAiPreview = useCallback(() => {
    if (isAiPreviewing) {
      setIsAiPreviewing(false);
      if (setAiPreviewOverride) setAiPreviewOverride(null);
    } else if (aiSuggestion?.improvedText) {
      setIsAiPreviewing(true);
      if (setAiPreviewOverride) setAiPreviewOverride(aiSuggestion.improvedText);
      if (setShowDiscordLivePreview) setShowDiscordLivePreview(true);
    }
  }, [isAiPreviewing, aiSuggestion, setAiPreviewOverride, setShowDiscordLivePreview]);

  const handleSelectPresetBanner = useCallback((url) => {
    setUploadBannerError('');
    updateRConfig('banner', url, true);
  }, [updateRConfig]);

  const handleBannerFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (file.size > 2 * 1024 * 1024) {
      setUploadBannerError(t('clan_banner_err_size', 'Размер файла превышает лимит 2 МБ'));
      return;
    }
    setUploadingBanner(true);
    setUploadBannerError('');
    try {
      const res = await uploadBanner(file, 'recruitment', effectiveGuildId);
      if (res.success && res.url) {
        await new Promise((resolve, reject) => {
          const img = new Image();
          const timer = setTimeout(() => {
            img.src = '';
            reject(new Error(t('clan_banner_verify_timeout', 'Таймаут проверки загруженного изображения')));
          }, 10000);
          img.onload = () => {
            clearTimeout(timer);
            if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve();
            else reject(new Error(t('clan_banner_verify_corrupt', 'Файл изображения повреждён или пуст')));
          };
          img.onerror = () => {
            clearTimeout(timer);
            reject(new Error(t('clan_banner_verify_failed', 'Не удалось загрузить и подтвердить целостность изображения с сервера')));
          };
          img.src = `${res.url}${res.url.includes('?') ? '&' : '?'}t=${Date.now()}`;
        });
        updateRConfig('banner', res.url, true);
      } else {
        setUploadBannerError(res.error || t('clan_banner_upload_err', 'Ошибка загрузки изображения'));
      }
    } catch (err) {
      setUploadBannerError(err.message || t('clan_banner_upload_err', 'Ошибка загрузки изображения'));
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleRemoveRecruitmentBanner = async () => {
    const cur = rConfig.banner;
    setUploadBannerError('');
    updateRConfig('banner', '', true);
    if (cur && cur.includes('/uploads/banners/')) {
      try {
        await deleteBanner('recruitment', effectiveGuildId);
      } catch (err) {
        console.warn('[RecruitmentMessageTab] Could not delete banner:', err.message);
      }
    }
  };

  return (
        <div className="space-y-6">
          {/* Discord Recruitment Panel Channel Status & Manager */}
          <DiscordPanelChannelBar
            title={t('clan_recruitment_panel_title', 'Панель набора в клан')}
            channelId={rConfig?.channelId}
            messageId={rConfig?.messageId}
            discordChannels={discordInfo?.channels || []}
            onPublishOrMove={handlePublishOrMoveRecruitment}
            onSync={handleSyncRecruitment}
            onDelete={handleDeleteRecruitment}
            activeDesc={t('clan_recruitment_panel_active_desc', 'Кандидаты видят эту панель и нажимают кнопку для подачи заявки в клан.')}
            promptText={t('clan_recruitment_panel_prompt', 'Выберите канал для публикации интерактивной панели набора в клан с кнопкой подачи заявки. При смене канала бот удалит старую панель.')}
            icon={UserPlus}
            accentColor="orange"
          />

          {/* Быстрый переход: Журнал и статус заявок в клан (только если есть активные заявки) */}
          {pendingAppsCount > 0 && (
            <div className="p-4 sm:p-5 border border-orange-200/80 dark:border-orange-900/40 rounded-2xl bg-orange-500/5 dark:bg-orange-950/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center space-x-3.5">
                <div className="p-2.5 rounded-xl bg-orange-500 text-white shrink-0">
                  <ScrollText className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      {t('clan_tab_applications', 'Заявки в клан')}
                    </h4>
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-orange-500 text-white shadow-xs">
                      {pendingAppsCount === 1
                        ? t('clan_rec_active_app_one', '1 активная заявка')
                        : t('clan_rec_active_app_many', '{{count}} активных заявок', { count: pendingAppsCount })}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      {t('clan_rec_awaiting_decision', 'Ожидают решения')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t('clan_recruitment_apps_banner_desc', 'Просмотр анкет кандидатов, оперативное рассмотрение и архив тикетов.')}
                  </p>
                </div>
              </div>
              {setActiveTab && (
                <button
                  type="button"
                  onClick={() => setActiveTab('applications')}
                  className="w-full sm:w-auto px-4 py-2.5 bg-orange-500 hover:bg-orange-600 active:scale-[0.98] text-white rounded-xl text-xs font-bold shadow-md shadow-orange-500/20 transition-[background-color,transform] flex items-center justify-center gap-2 cursor-pointer shrink-0"
                >
                  <span>{t('clan_open_applications_btn', 'Открыть журнал заявок')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

        {/* 1. Основные параметры панели набора */}
        <div className="p-6 border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900/60 shadow-sm space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-orange-500" />
              {t('clan_auto_42', 'Панель набора в Discord')}
            </h4>
            <button
              type="button"
              onClick={resetRecruitmentMessageConfig}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
              title={t('clan_rec_reset_msg_tooltip', 'Сбросить параметры сообщения к значениям по умолчанию')}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('clan_ads_banner_default_btn', 'По умолчанию')}</span>
            </button>
          </div>

          {/* 1.1 Заголовок Embed-сообщения */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('clan_auto_48', 'Заголовок Embed-сообщения *')}
              </label>
              <span className={`text-[11px] font-mono ${titleValidation.isValid ? 'text-slate-400' : 'text-rose-500 font-bold'}`}>
                {titleValidation.length} / {DISCORD_LIMITS.TITLE_MAX}
              </span>
            </div>
            <input 
              type="text" 
              required
              maxLength={DISCORD_LIMITS.TITLE_MAX + 50}
              className={`w-full px-4 py-2 border rounded-xl dark:bg-slate-800/50 dark:text-white focus:ring-2 outline-none transition-shadow text-sm ${
                !titleValidation.isValid
                  ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/40'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-orange-500/50'
              }`}
              value={rConfig.title}
              onChange={e => updateRConfig('title', e.target.value, false)}
              onBlur={e => updateRConfig('title', e.target.value, true)}
              placeholder={config?.name ? `${t('clan_recruit_title_prefix', 'Набор в клан')} ${config.name}` : t('clan_recruit_default_title', "Набор в клан")}
            />
            {!titleValidation.isValid && (
              <p className="mt-1 text-[11px] text-rose-500 flex items-center gap-1.5 font-medium">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{titleValidation.error}</span>
              </p>
            )}
          </div>

          {/* 1.2 Содержимое сообщения (Текст с требованиями) */}
          <div>
            <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('clan_auto_49', 'Текст с требованиями *')}
              </label>
              <div className="flex items-center gap-2">
                {/* Кнопки Отменить (Ctrl+Z) и Повторить (Ctrl+Y) */}
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={handleUndoText}
                    disabled={historyIndexRef.current <= 0}
                    className="p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                    title={t('clan_rec_undo_tooltip', 'Отменить последнее действие (Ctrl+Z)')}
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRedoText}
                    disabled={historyIndexRef.current >= textHistoryRef.current.length - 1}
                    className="p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                    title={t('clan_rec_redo_tooltip', 'Повторить отмененное действие (Ctrl+Y)')}
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Зелёная кнопка «Анализ и исправление» */}
                <button
                  type="button"
                  onClick={handleRunProofreading}
                  disabled={isAnalyzing || !rConfig.text?.trim()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition-colors cursor-pointer"
                  title={t('clan_recruitment_ai_analyze_hint', 'Анализ и исправление текста (грамматика, оформление и Markdown с сохранением игрового сленга Rust)')}
                >
                  {isAnalyzing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileEdit className="w-3.5 h-3.5" />
                  )}
                  <span>{isAnalyzing ? t('clan_recruitment_ai_analyzing', 'Анализ...') : t('clan_recruitment_ai_analyze_btn', 'Анализ и исправление')}</span>
                </button>

                {/* Лимит символов на правом краю */}
                <span className={`text-xs font-mono font-medium ${descValidation.isValid ? 'text-slate-400' : 'text-rose-500 font-bold'}`}>
                  {descValidation.totalLength} / {DISCORD_LIMITS.DESCRIPTION_MAX}
                </span>
              </div>
            </div>

            <textarea 
              required
              className={`w-full px-4 py-2 border rounded-xl dark:bg-slate-800/50 dark:text-white focus:ring-2 outline-none transition-shadow text-xs min-h-[140px] ${
                !descValidation.isValid
                  ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/40'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-orange-500/50'
              }`}
              value={rConfig.text}
              onChange={e => handleTextChange(e.target.value)}
              onKeyDown={handleTextKeyDown}
              onBlur={e => {
                if (typingTimerRef.current) {
                  clearTimeout(typingTimerRef.current);
                  typingTimerRef.current = null;
                }
                pushTextHistory(e.target.value);
                updateRConfig('text', e.target.value, true);
              }}
              placeholder={t('clan_auto_110', 'Опишите требования...')}
            ></textarea>

            {!descValidation.isValid && (
              <div className="mt-1.5 p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{descValidation.error}</span>
              </div>
            )}

            {/* Ошибка анализа */}
            {aiError && (
              <div className="mt-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <span>{aiError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setAiError('')}
                  className="text-rose-400 hover:text-rose-600 dark:hover:text-rose-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Карточка предложения изменений (Анализ и исправление) */}
            {aiSuggestion && (
              <div className="mt-3 p-4 rounded-xl border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs space-y-3 animate-in fade-in duration-200">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>{t('clan_ai_suggestion_title', 'Предложение по исправлению')} ({aiSuggestion.providerName})</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDeclineAiSuggestion}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    title={t('clan_ai_decline', 'Отказаться')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {aiSuggestion.summary && (
                  <div className="text-slate-600 dark:text-slate-300 italic text-[11px] leading-relaxed">
                    💡 {aiSuggestion.summary}
                  </div>
                )}

                {/* Подсказка о Markdown переключателе */}
                {typeof aiSuggestion.suggestedMarkdown === 'boolean' && aiSuggestion.suggestedMarkdown !== (rConfig.markdownEnabled !== false) && (
                  <div className="p-2.5 rounded-lg bg-emerald-100/70 dark:bg-emerald-900/40 text-emerald-950 dark:text-emerald-200 text-[11px] flex items-center gap-2 font-medium border border-emerald-200/60 dark:border-emerald-800/40">
                    <Info className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {aiSuggestion.suggestedMarkdown
                        ? t('clan_ai_suggest_enable_md', 'В тексте обнаружена разметка списков или заголовков. При применении будет включен режим Markdown.')
                        : t('clan_ai_suggest_disable_md', 'Для данного текста разметка Markdown не требуется. При применении режим Markdown будет выключен.')}
                    </span>
                  </div>
                )}

                {/* Превью предложенного текста */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {t('clan_ai_our_variant', 'Наш вариант:')}
                    </span>
                    <span className="text-slate-400 text-[10px]">
                      {aiSuggestion.hasChanges
                        ? t('clan_rec_ai_changes_made', 'Внесены аккуратные правки')
                        : t('clan_rec_ai_no_changes', 'Текст уже выглядит отлично')}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 font-mono text-[11px] whitespace-pre-wrap text-slate-800 dark:text-slate-200 max-h-48 overflow-y-auto leading-relaxed shadow-inner">
                    {aiSuggestion.improvedText}
                  </div>
                </div>

                {/* Кнопки Предпросмотр / Отказаться / Применить */}
                <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    onClick={handleToggleAiPreview}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                      isAiPreviewing
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-400 shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-emerald-400'
                    }`}
                    title={isAiPreviewing
                      ? t('clan_rec_ai_preview_hide_tooltip', 'Скрыть предложенный вариант в превью')
                      : t('clan_rec_ai_preview_show_tooltip', 'Показать предложенный вариант в окне превью Discord')}
                  >
                    {isAiPreviewing ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{isAiPreviewing ? t('clan_ai_preview_active_btn', 'Скрыть предпросмотр') : t('clan_ai_preview_btn', 'Предпросмотр')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDeclineAiSuggestion}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60 font-medium transition-colors cursor-pointer text-xs"
                  >
                    {t('clan_ai_btn_decline', 'Отказаться')}
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyAiSuggestion}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-semibold transition-colors shadow-sm cursor-pointer flex items-center gap-1.5 text-xs"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{t('clan_ai_btn_apply', 'Применить')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 1.3 Контакты лидеров и ссылка на этот сервер */}
          <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-850/40 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 border border-orange-200/60 dark:border-orange-800/40 shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{t('clan_recruitment_include_meta', 'Добавлять в конец описания контакты лидеров и ссылку')}</span>
                    {!isMetaActive && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-500 border border-slate-300 dark:border-slate-700">
                        {t('clan_rec_disabled_badge', 'Отключено')}
                      </span>
                    )}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t('clan_recruitment_include_meta_hint', 'Если выключено, будет отображаться только ваш собственный текст')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setUserMetaExpanded(!isMetaExpanded)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer border border-slate-200 dark:border-slate-700 shadow-2xs"
                >
                  <span>{isMetaExpanded ? t('clan_rec_hide_params', 'Скрыть параметры') : t('clan_rec_meta_params_btn', 'Параметры контактов')}</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isMetaExpanded ? 'rotate-180' : ''}`} />
                </button>

                <ToggleSwitch
                  checked={isMetaActive}
                  onChange={val => {
                    updateRConfig('includeMetadataLines', val, true);
                    if (val && !isMetaExpanded) {
                      setUserMetaExpanded(true);
                    }
                  }}
                  activeColor="orange"
                />
              </div>
            </div>

            {isMetaExpanded && (
              <div className="space-y-4 pt-4 border-t border-slate-200/70 dark:border-slate-800 animate-in fade-in duration-200">
                {!isMetaActive && (
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/40 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <Info className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>{t('clan_rec_meta_disabled_notice', 'Добавление контактов и ссылки отключено. В сообщении Discord будет отображаться только ваш собственный текст выше.')}</span>
                  </div>
                )}

                {/* Ссылка на сервер для набора */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('clan_recruitment_server_link') || 'Ссылка на сервер для набора'}
                    </label>
                    <button
                      type="button"
                      onClick={handleCreateRecruitmentInvite}
                      disabled={creatingRecruitmentInvite}
                      title={t('clan_auto_101', 'Создать новую постоянную ссылку через бота и вставить в поле')}
                      className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 hover:text-orange-700 dark:hover:text-orange-300 flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <RefreshCw className={`w-3 h-3 ${creatingRecruitmentInvite ? 'animate-spin' : ''}`} />
                      <span>{t('clan_recruitment_link_refresh_btn') || 'Сгенерировать ссылку'}</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input 
                      type="text" 
                      className={`w-full px-4 py-2 border rounded-xl dark:bg-slate-800/50 dark:text-white focus:ring-2 outline-none transition-shadow text-sm ${
                        recruitmentInviteStatus === 'invalid'
                          ? 'border-red-400 dark:border-red-500/60 focus:ring-red-500/40'
                          : recruitmentInviteStatus === 'valid'
                          ? 'border-emerald-400 dark:border-emerald-500/60 focus:ring-emerald-500/40'
                          : !inviteValidation.isValid && isMetaActive
                          ? 'border-amber-400 dark:border-amber-500/60 focus:ring-amber-500/40'
                          : 'border-slate-200 dark:border-slate-700 focus:ring-orange-500/50'
                      }`}
                      value={rConfig.link ?? (config?.discordLink ?? '')}
                      onChange={e => updateRConfig('link', e.target.value, false)}
                      onBlur={e => {
                        const val = e.target.value;
                        updateRConfig('link', val, true);
                        if (val.trim()) {
                          verifyRecruitmentInvite(val);
                        } else {
                          setRecruitmentInviteStatus(null);
                        }
                      }}
                      placeholder="https://discord.gg/..."
                    />
                    {checkingRecruitmentInvite && (
                      <div className="absolute right-3 top-2.5 flex items-center gap-1.5 text-xs text-slate-400">
                        <div className="w-3.5 h-3.5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin"></div>
                      </div>
                    )}
                  </div>

                  {recruitmentInviteStatus === 'valid' && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('clan_recruitment_link_valid') || 'Ссылка активна'}</span>
                    </div>
                  )}
                  {recruitmentInviteStatus === 'invalid' && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-red-600 dark:text-red-400 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('clan_recruitment_link_invalid') || 'Ссылка недействительна или была удалена в Discord'}</span>
                    </div>
                  )}
                  {!inviteValidation.isValid && isMetaActive && !recruitmentInviteStatus && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{inviteValidation.error}</span>
                    </div>
                  )}
                </div>

                {/* Лидер клана в embed */}
                <div className="p-4 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-orange-500" />
                      {t('clan_auto_44', 'Лидер клана (в embed-сообщении набора)')}
                    </label>
                    {rConfig.customLeaderId && (
                      <button
                        type="button"
                        onClick={() => updateRConfig('customLeaderId', '', true)}
                        className="text-[11px] text-red-600 dark:text-red-400 hover:underline flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>{t('clan_auto_45', 'Стереть (вернуть авто-определение)')}</span>
                      </button>
                    )}
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {t('clan_leader_auto_desc', 'По умолчанию лидер определяется по назначенной роли Лидера в Discord:')}{' '}
                    {leaders.length > 0 ? (
                      <span className="inline-flex items-center gap-1.5 flex-wrap">
                        {leaders.map((m, idx) => {
                          const leaderId = m.userId || m.id;
                          const leaderName = m.displayName || m.username;
                          return (
                            <span key={leaderId || idx} className="inline-flex items-center gap-1">
                              <strong className="text-slate-800 dark:text-slate-200">{leaderName}</strong>
                              {leaderId && (
                                <button
                                  type="button"
                                  onClick={() => updateRConfig('customLeaderId', leaderId, true)}
                                  className="inline-flex items-center gap-0.5 font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 hover:bg-orange-100 dark:bg-slate-700 dark:hover:bg-orange-950/60 text-slate-700 hover:text-orange-700 dark:text-slate-300 dark:hover:text-orange-300 transition-colors cursor-pointer"
                                  title={t('clan_auto_102', 'Нажмите, чтобы вставить этот ID в поле')}
                                >
                                  <span>(ID: {leaderId})</span>
                                </button>
                              )}
                              {idx < leaders.length - 1 ? ',' : ''}
                            </span>
                          );
                        })}
                      </span>
                    ) : (
                      <strong className="text-slate-700 dark:text-slate-300">{t('clan_auto_46', 'Роль не выдана ни одному участнику')}</strong>
                    )}
                    {t('clan_leader_manual_desc', '. Вы можете принудительно указать Discord ID пользователя:')}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      className={`flex-1 px-3.5 py-2 border rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-orange-500/50 font-mono ${
                        !leaderIdValidation.isValid
                          ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/40'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                      placeholder={
                        firstLeader?.userId || firstLeader?.id
                          ? `${t('clan_leader_id_ex', 'ID лидера (например: ')}${firstLeader.userId || firstLeader.id})`
                          : t('clan_leader_id_placeholder', 'Укажите Discord ID пользователя (например: 718872288000000000)')
                      }
                      value={rConfig.customLeaderId || ''}
                      onChange={e => updateRConfig('customLeaderId', e.target.value, false)}
                      onBlur={e => updateRConfig('customLeaderId', e.target.value, true)}
                    />
                    {firstLeader && (!rConfig.customLeaderId || rConfig.customLeaderId !== (firstLeader.userId || firstLeader.id)) && (
                      <button
                        type="button"
                        onClick={() => updateRConfig('customLeaderId', firstLeader.userId || firstLeader.id, true)}
                        className="px-3 py-2 bg-orange-50 hover:bg-orange-100 dark:bg-orange-950/40 dark:hover:bg-orange-900/50 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800/80 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
                        title={t('clan_auto_103', 'Вставить ID лидера по умолчанию')}
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{t('clan_auto_47', 'Вставить ID')}</span>
                      </button>
                    )}
                    {rConfig.customLeaderId && (
                      <button
                        type="button"
                        onClick={() => updateRConfig('customLeaderId', '', true)}
                        className="px-3 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                        title={t('clan_auto_104', 'Стереть')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {!leaderIdValidation.isValid && (
                    <p className="text-[11px] text-rose-500 flex items-center gap-1 font-medium">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{leaderIdValidation.error}</span>
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 1.4 Ссылка на баннер (Изображение) */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('clan_auto_43', 'Ссылка на баннер (Изображение)')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  ref={bannerFileInputRef}
                  onChange={handleBannerFileSelect}
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => bannerFileInputRef.current?.click()}
                  disabled={uploadingBanner}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors border border-emerald-200 dark:border-emerald-800/40 cursor-pointer disabled:opacity-50"
                  title={t('clan_banner_upload_btn_hint', 'Загрузить изображение напрямую на наш сервер (до 2 МБ, 1 шт)')}
                >
                  {uploadingBanner ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {uploadingBanner
                      ? t('clan_banner_uploading', 'Загрузка и проверка...')
                      : t('clan_banner_upload_btn', 'Загрузить с ПК')}
                  </span>
                </button>
                {rConfig.banner && (
                  <button
                    type="button"
                    onClick={handleRemoveRecruitmentBanner}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors border border-rose-200 dark:border-rose-800/40 cursor-pointer"
                    title={t('clan_ads_banner_clear_hint', 'Убрать баннер')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('clan_ads_banner_clear_btn', 'Убрать баннер')}</span>
                  </button>
                )}
              </div>
            </div>
            <input 
              type="text" 
              className={`w-full px-4 py-2 border rounded-xl dark:bg-slate-800/50 dark:text-white focus:ring-2 outline-none transition-shadow text-sm ${
                bannerValidation.error
                  ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/40'
                  : bannerValidation.warning
                  ? 'border-amber-400 dark:border-amber-500/60 focus:ring-amber-500/40'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-orange-500/50'
              }`}
              value={rConfig.banner}
              onChange={e => updateRConfig('banner', e.target.value, false)}
              onBlur={async e => {
                let normalized = normalizeImageUrl(e.target.value);
                if (normalized && /(?:cdn|media)\.discordapp\.(?:com|net)\/attachments\//i.test(normalized)) {
                  if (typeof sendProxyAction === 'function') {
                    try {
                      const res = await sendProxyAction('refresh_attachment_urls', { urls: [normalized] });
                      if (res?.refreshedUrls && res.refreshedUrls.length > 0 && res.refreshedUrls[0].refreshed) {
                        normalized = res.refreshedUrls[0].refreshed;
                      }
                    } catch (err) {
                      console.warn('[RecruitmentTab] Failed to refresh discord attachment url:', err);
                    }
                  }
                }
                updateRConfig('banner', normalized, true);
              }}
              placeholder="https://..."
            />

            {uploadBannerError && (
              <div className="mt-1.5 p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{uploadBannerError}</span>
              </div>
            )}

            {bannerValidation.error && (
              <div className="mt-1.5 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <span>{bannerValidation.error}</span>
                </div>
              </div>
            )}

            {bannerValidation.warning && !bannerValidation.error && (
              <div className="mt-1.5 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <span>{bannerValidation.warning}</span>
                </div>
              </div>
            )}

            {rConfig.banner && !bannerValidation.error && (
              <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                {rConfig.banner.includes('/uploads/banners/') ? (
                  <div className="flex items-center gap-1.5 text-blue-500 font-medium">
                    <HardDrive className="w-3.5 h-3.5" />
                    <span>{t('clan_banner_uploaded_server', 'Размещено на сервере Industrial Hub')}</span>
                  </div>
                ) : rConfig.banner.includes('/presets/banners/') ? (
                  <div className="flex items-center gap-1.5 text-orange-500 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{t('clan_banner_preset_server', 'Выбран готовый баннер Rust с сервера')}</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-emerald-500 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{t('clan_ads_banner_active', 'Установлен кастомный баннер')}</span>
                  </div>
                )}
              </div>
            )}

            {/* 1.5 Готовые баннеры Rust с сервера */}
            {presetBanners.length > 0 && (
              <div className="mt-4 pt-3.5 border-t border-slate-200/80 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-orange-500" />
                    <span>{t('clan_recruitment_presets_title', 'Готовые баннеры Rust (с сервера):')}</span>
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {t('clan_recruitment_presets_hint', 'Кликните по картинке для применения')}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {presetBanners.map(preset => {
                    const isSelected = rConfig.banner === preset.fullUrl || (preset.fileName && rConfig.banner?.includes(preset.fileName));
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPresetBanner(isSelected ? '' : preset.fullUrl)}
                        className={`group relative rounded-xl overflow-hidden border-2 transition-[border-color,opacity,box-shadow] cursor-pointer text-left bg-slate-900 ${
                          isSelected
                            ? 'border-orange-500 shadow-md ring-2 ring-orange-500/40'
                            : 'border-slate-200 dark:border-slate-700/80 hover:border-orange-400/80 opacity-75 hover:opacity-100'
                        }`}
                        title={`${preset.title}: ${preset.desc}`}
                      >
                        <div className="aspect-[16/9] w-full overflow-hidden relative">
                          <img
                            src={preset.previewUrl || preset.fullUrl}
                            alt={preset.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                            onError={(e) => {
                              if (e.target.src !== preset.fullUrl) {
                                e.target.src = preset.fullUrl;
                              }
                            }}
                          />
                          {isSelected && (
                            <div className="absolute top-1.5 right-1.5 bg-orange-500 text-white p-1 rounded-full shadow-md z-10">
                              <Check className="w-3 h-3 stroke-[3]" />
                            </div>
                          )}
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-1.5 z-0">
                            <div className="text-[10px] font-semibold text-white truncate drop-shadow-sm">
                              {preset.title.split(' (')[0]}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 1.6 Оформление Embed и кнопок Discord (лишь в самом низу) */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850/40 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-orange-500" />
                <span>{t('clan_recruitment_embed_custom_title', 'Оформление Embed и кнопок Discord')}</span>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Embed Color */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                  <span>{t('clan_embed_color', 'Цвет полосы Embed')}</span>
                  <HelpTooltip text={t('clan_rec_help_embed_color', 'Цвет левой полосы карточки набора в Discord.')} />
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={rConfig.embedColor?.startsWith('#') ? rConfig.embedColor : '#5865f2'}
                    onChange={e => updateRConfig('embedColor', e.target.value, true)}
                    className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer p-0.5 bg-white dark:bg-slate-800 shrink-0"
                  />
                  <input
                    type="text"
                    value={rConfig.embedColor || '#5865f2'}
                    onChange={e => updateRConfig('embedColor', e.target.value, false)}
                    onBlur={e => updateRConfig('embedColor', e.target.value, true)}
                    placeholder="#5865f2"
                    className="w-28 px-3 py-1.5 font-mono text-xs border border-slate-200 rounded-xl dark:bg-slate-800/50 dark:border-slate-700 dark:text-white uppercase"
                  />
                  <div className="flex items-center gap-1 flex-wrap">
                    {[
                      { name: 'Blurple', value: '#5865f2' },
                      { name: 'Emerald', value: '#10b981' },
                      { name: 'Amber', value: '#f59e0b' },
                      { name: 'Rose', value: '#ef4444' },
                      { name: 'Blue', value: '#3b82f6' },
                      { name: 'Purple', value: '#8b5cf6' }
                    ].map(sw => (
                      <button
                        key={sw.name}
                        type="button"
                        onClick={() => updateRConfig('embedColor', sw.value, true)}
                        className="w-6 h-6 rounded-lg border border-slate-200 dark:border-slate-700 hover:scale-110 transition-transform cursor-pointer"
                        style={{ backgroundColor: sw.value }}
                        title={sw.name}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Embed Footer Text */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <FileEdit className="w-3.5 h-3.5 text-slate-400" />
                    <span>{t('clan_embed_footer', 'Текст футера Embed (подвал)')}</span>
                    <HelpTooltip text={t('clan_rec_help_embed_footer', 'Нижняя строчка мелким шрифтом в Embed карточке.')} />
                  </label>
                  <span className={`text-[11px] font-mono ${footerValidation.isValid ? 'text-slate-400' : 'text-rose-500 font-bold'}`}>
                    {footerValidation.length} / {DISCORD_LIMITS.FOOTER_MAX}
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={DISCORD_LIMITS.FOOTER_MAX + 10}
                  value={rConfig.footerText || ''}
                  onChange={e => updateRConfig('footerText', e.target.value, false)}
                  onBlur={e => updateRConfig('footerText', e.target.value, true)}
                  placeholder={t('clan_embed_footer_placeholder', 'Например: Присоединяйтесь к сильнейшим!')}
                  className={`w-full px-3 py-1.5 text-xs border rounded-xl dark:bg-slate-800/50 dark:text-white focus:ring-2 outline-none ${
                    !footerValidation.isValid
                      ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/40'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-orange-500/30'
                  }`}
                />
                {!footerValidation.isValid && (
                  <p className="mt-1 text-[11px] text-rose-500 flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{footerValidation.error}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              {/* Button text (Open) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <span>{t('clan_button_label', 'Текст кнопки подачи заявки')}</span>
                    <HelpTooltip text={t('clan_rec_help_btn_open', 'Текст на зеленой кнопке в сообщении набора Discord.')} />
                  </label>
                  <span className={`text-[11px] font-mono ${buttonValidation.isValid ? 'text-slate-400' : 'text-rose-500 font-bold'}`}>
                    {buttonValidation.length} / {DISCORD_LIMITS.BUTTON_LABEL_MAX}
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={DISCORD_LIMITS.BUTTON_LABEL_MAX + 10}
                  value={rConfig.buttonText || ''}
                  onChange={e => updateRConfig('buttonText', e.target.value, false)}
                  onBlur={e => updateRConfig('buttonText', e.target.value, true)}
                  placeholder={t('clan_button_label_placeholder', 'Подать заявку')}
                  className={`w-full px-3 py-1.5 text-xs border rounded-xl dark:bg-slate-800/50 dark:text-white focus:ring-2 outline-none ${
                    !buttonValidation.isValid
                      ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/40'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-orange-500/30'
                  }`}
                />
                {!buttonValidation.isValid && (
                  <p className="mt-1 text-[11px] text-rose-500 flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{buttonValidation.error}</span>
                  </p>
                )}
              </div>

              {/* Button text (Closed) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <span>{t('clan_button_closed_label', 'Текст кнопки при закрытом наборе')}</span>
                    <HelpTooltip text={t('clan_rec_help_btn_closed', 'Текст на неактивной кнопке, когда набор выключен.')} />
                  </label>
                  <span className={`text-[11px] font-mono ${closedButtonValidation.isValid ? 'text-slate-400' : 'text-rose-500 font-bold'}`}>
                    {closedButtonValidation.length} / {DISCORD_LIMITS.BUTTON_LABEL_MAX}
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={DISCORD_LIMITS.BUTTON_LABEL_MAX + 10}
                  value={rConfig.closedButtonText || ''}
                  onChange={e => updateRConfig('closedButtonText', e.target.value, false)}
                  onBlur={e => updateRConfig('closedButtonText', e.target.value, true)}
                  placeholder={t('clan_button_closed_placeholder', 'Набор закрыт')}
                  className={`w-full px-3 py-1.5 text-xs border rounded-xl dark:bg-slate-800/50 dark:text-white focus:ring-2 outline-none ${
                    !closedButtonValidation.isValid
                      ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/40'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-orange-500/30'
                  }`}
                />
                {!closedButtonValidation.isValid && (
                  <p className="mt-1 text-[11px] text-rose-500 flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{closedButtonValidation.error}</span>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Navigation to next step */}
          <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <span>{t('clan_rec_step_1_of_3', 'Шаг 1 из 3:')}</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">{t('clan_rec_step_1_name', 'Панель для набора')}</span>
            </div>
            <button
              type="button"
              onClick={() => setActiveSubTab('form')}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm flex items-center gap-2 cursor-pointer transition-[background-color,transform] active:scale-[0.98]"
            >
              <span>{t('clan_rec_nav_to_form', 'Перейти к форме заявки')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        </div>
  );
}
