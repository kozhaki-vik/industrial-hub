import React, { useContext, useEffect, useState, useCallback, useMemo } from 'react';
import {
  Radio, Plus, RefreshCw, Trash2, Send, Save, Edit3, Check, AlertCircle,
  AlertTriangle, ExternalLink, Tv, Play, Rss, Video, Hash, Bell, Clock,
  Gamepad2, ShieldAlert, X, Loader2
} from 'lucide-react';
import { ClanManagerContext } from '../ClanManagerContext';
import { ToggleSwitch } from '../clanManager/components/ToggleSwitch';
import { showConfirm } from '../../components/ConfirmModal';

const DEFAULT_VIDEO_TPL = '🎥 Привет, {author} только что опубликовал видео! Пойди посмотри! {mention}';
const DEFAULT_STREAM_TPL = '🔴 Привет, {author} запустил стрим! Залетай смотреть! {mention}';

const PLATFORM_META = {
  YOUTUBE: { label: 'YouTube', color: '#FF0000', badgeBg: 'bg-red-500/15 text-red-400 border-red-500/30', placeholder: 'https://youtube.com/@handle или UC...' },
  TWITCH: { label: 'Twitch', color: '#9146FF', badgeBg: 'bg-purple-500/15 text-purple-400 border-purple-500/30', placeholder: 'https://twitch.tv/username или login' },
  KICK: { label: 'Kick', color: '#53FC18', badgeBg: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', placeholder: 'https://kick.com/slug или slug' },
  TIKTOK: { label: 'TikTok', color: '#FE2C55', badgeBg: 'bg-rose-500/15 text-rose-400 border-rose-500/30', placeholder: 'URL RSS-бриджа (RSSHub / RSS.app)' },
  TROVO: { label: 'Trovo', color: '#19D66B', badgeBg: 'bg-green-500/15 text-green-400 border-green-500/30', placeholder: 'https://trovo.live/s/username' },
  RSS: { label: 'RSS / Atom', color: '#F97316', badgeBg: 'bg-orange-500/15 text-orange-400 border-orange-500/30', placeholder: 'https://example.com/feed.xml' }
};

const PLATFORM_ORDER = ['YOUTUBE', 'TWITCH', 'KICK', 'TIKTOK', 'TROVO', 'RSS'];
const TEMPLATE_VARS = ['{author}', '{title}', '{url}', '{game}', '{mention}'];

function createEmptyDraft() {
  return {
    id: null,
    platform: 'YOUTUBE',
    channelInput: '',
    displayName: '',
    discordChannelId: '',
    enabled: true,
    notifyVideos: true,
    notifyShorts: false,
    notifyStreams: true,
    renderMode: 'NATIVE',
    mentionType: 'here',
    mentionRoleId: '',
    videoMessageTemplate: DEFAULT_VIDEO_TPL,
    streamMessageTemplate: DEFAULT_STREAM_TPL,
    gameFilter: '',
    cooldownMinutes: 15
  };
}

function PlatformIcon({ platform, className = 'w-4 h-4' }) {
  if (platform === 'YOUTUBE') return <Video className={className} />;
  if (platform === 'RSS') return <Rss className={className} />;
  if (platform === 'TIKTOK') return <Play className={className} />;
  return <Tv className={className} />;
}

function formatShortDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

export default function StreamAlertsTab() {
  const { discordInfo, sendProxyAction, isReadOnly, t, config, openExternalUrl } = useContext(ClanManagerContext);

  const [subscriptions, setSubscriptions] = useState([]);
  const [history, setHistory] = useState([]);
  const [platformStatuses, setPlatformStatuses] = useState({});
  const [maxPerGuild, setMaxPerGuild] = useState(25);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState(createEmptyDraft);
  const [previewKind, setPreviewKind] = useState('VIDEO');
  const [feedback, setFeedback] = useState(null);

  const textChannels = useMemo(() => (
    (discordInfo?.channels || []).filter(c => c.type === 0 || c.type === 5)
  ), [discordInfo?.channels]);

  const selectableRoles = useMemo(() => (
    (discordInfo?.roles || []).filter(r => r.name !== '@everyone' && !r.managed)
  ), [discordInfo?.roles]);

  const showNotice = useCallback((type, text) => {
    setFeedback({ type, text });
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await sendProxyAction('get_stream_alerts');
      if (res?.success) {
        setSubscriptions(Array.isArray(res.subscriptions) ? res.subscriptions : []);
        setHistory(Array.isArray(res.history) ? res.history : []);
        setPlatformStatuses(res.platformStatuses || {});
        if (Number.isFinite(res.maxPerGuild)) setMaxPerGuild(res.maxPerGuild);
      } else if (res?.error) {
        showNotice('error', res.error);
      }
    } catch (err) {
      showNotice('error', err.message || t('sa_load_error', 'Не удалось загрузить уведомления'));
    } finally {
      setLoading(false);
    }
  }, [sendProxyAction, showNotice, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateForm = () => {
    const empty = createEmptyDraft();
    if (textChannels.length > 0) empty.discordChannelId = textChannels[0].id;
    setDraft(empty);
    setPreviewKind('VIDEO');
    setShowForm(true);
  };

  const openEditForm = (sub) => {
    setDraft({
      id: sub.id,
      platform: sub.platform || 'YOUTUBE',
      channelInput: sub.channelUrl || sub.channelIdentifier || '',
      displayName: sub.displayName || '',
      discordChannelId: sub.discordChannelId || '',
      enabled: Boolean(sub.enabled),
      notifyVideos: sub.notifyVideos !== false,
      notifyShorts: Boolean(sub.notifyShorts),
      notifyStreams: sub.notifyStreams !== false,
      renderMode: sub.renderMode === 'EMBED' ? 'EMBED' : 'NATIVE',
      mentionType: sub.mentionType || 'here',
      mentionRoleId: sub.mentionRoleId || '',
      videoMessageTemplate: sub.videoMessageTemplate || DEFAULT_VIDEO_TPL,
      streamMessageTemplate: sub.streamMessageTemplate || DEFAULT_STREAM_TPL,
      gameFilter: sub.gameFilter || '',
      cooldownMinutes: Number(sub.cooldownMinutes) || 15
    });
    setPreviewKind(['TWITCH', 'KICK', 'TROVO'].includes(sub.platform) ? 'STREAM' : 'VIDEO');
    setShowForm(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (!draft.channelInput.trim()) {
      showNotice('error', t('sa_err_channel_required', 'Укажите ссылку, @handle или логин канала'));
      return;
    }
    if (!draft.discordChannelId) {
      showNotice('error', t('sa_err_discord_channel', 'Выберите канал Discord для уведомлений'));
      return;
    }
    if (draft.mentionType === 'role' && !draft.mentionRoleId) {
      showNotice('error', t('sa_err_role_required', 'Выберите роль для пинга'));
      return;
    }

    setSaving(true);
    try {
      const res = await sendProxyAction('save_stream_alert', {
        subscription: {
          ...draft,
          cooldownMinutes: Math.min(Math.max(1, Number(draft.cooldownMinutes) || 15), 1440)
        }
      });
      if (res?.success) {
        const warnText = Array.isArray(res.warnings) && res.warnings.length > 0
          ? ` ${res.warnings.join(' ')}`
          : '';
        showNotice(warnText ? 'warning' : 'success', `${t('sa_saved_ok', 'Подписка сохранена.')}${warnText}`);
        setShowForm(false);
        await loadData();
      } else {
        showNotice('error', res?.error || t('sa_save_error', 'Ошибка сохранения подписки'));
      }
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (sub) => {
    if (isReadOnly) return;
    try {
      const res = await sendProxyAction('toggle_stream_alert', { id: sub.id, enabled: !sub.enabled });
      if (res?.success && res.subscription) {
        setSubscriptions(prev => prev.map(item => (item.id === sub.id ? res.subscription : item)));
      } else if (res?.error) {
        showNotice('error', res.error);
      }
    } catch (err) {
      showNotice('error', err.message);
    }
  };

  const handleTest = async (sub) => {
    if (isReadOnly) return;
    setTestingId(sub.id);
    try {
      const res = await sendProxyAction('test_stream_alert', { id: sub.id });
      if (res?.success) {
        const warnText = Array.isArray(res.warnings) && res.warnings.length > 0
          ? ` ${res.warnings.join(' ')}`
          : '';
        showNotice(warnText ? 'warning' : 'success', `${t('sa_test_sent', 'Тестовое уведомление отправлено в Discord.')}${warnText}`);
      } else {
        showNotice('error', res?.error || t('sa_test_error', 'Не удалось отправить тест'));
      }
    } catch (err) {
      showNotice('error', err.message);
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async (sub) => {
    if (isReadOnly) return;
    const confirmed = await showConfirm({
      title: t('sa_delete_confirm_title', 'Удалить подписку?'),
      message: t('sa_delete_confirm_msg', 'Удалить уведомления для «{{name}}» ({{platform}})?', { name: sub.displayName, platform: sub.platform }),
      confirmText: t('common_delete', 'Удалить'),
      variant: 'danger'
    });
    if (!confirmed) return;
    try {
      const res = await sendProxyAction('delete_stream_alert', { id: sub.id });
      if (res?.success) {
        setSubscriptions(prev => prev.filter(item => item.id !== sub.id));
        showNotice('success', t('sa_deleted_ok', 'Подписка удалена.'));
      } else {
        showNotice('error', res?.error || t('sa_delete_error', 'Ошибка удаления'));
      }
    } catch (err) {
      showNotice('error', err.message);
    }
  };

  const insertVarIntoTemplate = (token) => {
    const field = previewKind === 'STREAM' ? 'streamMessageTemplate' : 'videoMessageTemplate';
    setDraft(prev => ({
      ...prev,
      [field]: `${prev[field] || ''}${prev[field] && !prev[field].endsWith(' ') ? ' ' : ''}${token}`
    }));
  };

  const activePlatformStatus = platformStatuses[draft.platform];
  const activePlatformMeta = PLATFORM_META[draft.platform] || PLATFORM_META.YOUTUBE;
  const isStreamOnly = ['TWITCH', 'KICK', 'TROVO'].includes(draft.platform);
  const isVideoOnly = ['TIKTOK', 'RSS'].includes(draft.platform);

  // Build live Discord preview data
  const previewRole = useMemo(() => (
    selectableRoles.find(r => r.id === draft.mentionRoleId) || null
  ), [selectableRoles, draft.mentionRoleId]);

  const previewData = useMemo(() => {
    const author = draft.displayName.trim() || 'Козак';
    const isStream = previewKind === 'STREAM' && !isVideoOnly;
    const sampleUrl = draft.channelInput.trim().startsWith('http')
      ? draft.channelInput.trim()
      : (draft.platform === 'TWITCH'
        ? 'https://twitch.tv/streamer'
        : draft.platform === 'KICK'
          ? 'https://kick.com/streamer'
          : draft.platform === 'TROVO'
            ? 'https://trovo.live/s/streamer'
            : 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    const sampleTitle = isStream
      ? `${author} — Вайп-день на официальном сервере Rust!`
      : `Топ 5 фишек в новом обновлении Rust!`;
    const sampleGame = draft.gameFilter.trim() || 'Rust';
    const tpl = isStream
      ? (draft.streamMessageTemplate || DEFAULT_STREAM_TPL)
      : (draft.videoMessageTemplate || DEFAULT_VIDEO_TPL);

    let mentionToken = '';
    if (draft.mentionType === 'here') mentionToken = '@here';
    else if (draft.mentionType === 'everyone') mentionToken = '@everyone';
    else if (draft.mentionType === 'role') mentionToken = `@${previewRole?.name || 'Уведомления'}`;

    const rawText = tpl
      .replace(/\{author\}/gi, author)
      .replace(/\{title\}/gi, sampleTitle)
      .replace(/\{game\}/gi, sampleGame)
      .replace(/\{url\}/gi, sampleUrl);

    const parts = rawText.split(/(\{mention\})/gi);

    return {
      author,
      isStream,
      sampleUrl,
      sampleTitle,
      sampleGame,
      mentionToken,
      parts,
      renderMode: draft.renderMode === 'EMBED' ? 'EMBED' : 'NATIVE',
      color: activePlatformMeta.color
    };
  }, [draft, previewKind, isVideoOnly, previewRole, activePlatformMeta.color]);

  const channelNameById = useMemo(() => {
    const map = {};
    for (const c of textChannels) map[c.id] = c.name;
    return map;
  }, [textChannels]);

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-orange-500/15 text-orange-500 border border-orange-500/25 shrink-0">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t('sa_title', 'Уведомления о стримах и видео')}
              </h3>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                {subscriptions.length} / {maxPerGuild}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t('sa_desc', 'Автоматическая отправка анонсов новых видео, Shorts и прямых эфиров с пингом @here и кнопками перехода.')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('common_refresh', 'Обновить')}</span>
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            disabled={isReadOnly || subscriptions.length >= maxPerGuild}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>{t('sa_add_btn', 'Добавить канал')}</span>
          </button>
        </div>
      </div>

      {/* Platform Status Strip */}
      <div className="flex items-center gap-2 flex-wrap">
        {PLATFORM_ORDER.map((key) => {
          const st = platformStatuses[key];
          const meta = PLATFORM_META[key];
          const ready = st ? (st.configured || st.status === 'OK') : (key === 'YOUTUBE' || key === 'RSS');
          const rssOnly = st?.status === 'RSS_ONLY';
          return (
            <span
              key={key}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-default ${
                ready
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                  : rssOnly
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                    : 'bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
              }`}
              title={
                ready
                  ? t('sa_status_ready', 'Готово к работе')
                  : rssOnly
                    ? t('sa_status_rss_only', 'Работает через RSS-бридж')
                    : t('sa_status_need_key', 'Требуются API-ключи в .env бота')
              }
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: ready ? meta.color : (rssOnly ? '#f59e0b' : '#94a3b8') }} />
              <span>{meta.label}</span>
              {!ready && (
                <span className="text-[10px] opacity-80">
                  ({rssOnly ? 'RSS' : t('sa_key_missing_short', 'ключ')})
                </span>
              )}
            </span>
          );
        })}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div className={`p-3.5 rounded-xl border text-xs flex items-start justify-between gap-3 ${
          feedback.type === 'error'
            ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
            : feedback.type === 'warning'
              ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300'
              : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
        }`}>
          <div className="flex items-start gap-2">
            {feedback.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> : feedback.type === 'warning' ? <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> : <Check className="w-4 h-4 shrink-0 mt-0.5" />}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100 cursor-pointer shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Grid: List/Form + Sticky Live Discord Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-5">
          {/* Add / Edit Form */}
          {showForm && (
            <form onSubmit={handleSave} className="p-5 rounded-2xl bg-white dark:bg-slate-900/80 border border-orange-300/60 dark:border-orange-500/30 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Bell className="w-4 h-4 text-orange-500" />
                  <span>{draft.id ? t('sa_form_edit', 'Редактировать подписку') : t('sa_form_new', 'Новая подписка')}</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Platform Picker */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('sa_platform', 'Платформа')}
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {PLATFORM_ORDER.map((key) => {
                    const meta = PLATFORM_META[key];
                    const active = draft.platform === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setDraft(prev => ({
                            ...prev,
                            platform: key,
                            notifyVideos: ['TWITCH', 'KICK', 'TROVO'].includes(key) ? false : prev.notifyVideos || true,
                            notifyStreams: ['TIKTOK', 'RSS'].includes(key) ? false : prev.notifyStreams || true
                          }));
                          setPreviewKind(['TWITCH', 'KICK', 'TROVO'].includes(key) ? 'STREAM' : 'VIDEO');
                        }}
                        className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-orange-500/10 border-orange-500 text-orange-600 dark:text-orange-400'
                            : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <span style={{ color: active ? meta.color : undefined }}>
                          <PlatformIcon platform={key} className="w-4 h-4" />
                        </span>
                        <span className="truncate">{key === 'RSS' ? 'RSS' : meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Platform Key / TikTok Hint */}
              {activePlatformStatus && activePlatformStatus.status === 'NOT_CONFIGURED' && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                  <span>
                    {t('sa_platform_not_configured', 'Для автоматического опроса {{platform}} добавьте ключи ({{keys}}) в .env бота. Подписку можно сохранить уже сейчас.', {
                      platform: activePlatformMeta.label,
                      keys: (activePlatformStatus.missingEnv || []).join(', ')
                    })}
                  </span>
                </div>
              )}
              {draft.platform === 'TIKTOK' && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-800/40 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                  <span>
                    {t('sa_tiktok_hint', 'У TikTok нет бесплатного публичного RSS/API. Вставьте ссылку на RSS-бридж (например, RSSHub или RSS.app) — либо подключите API-ключ в .env бота.')}
                  </span>
                </div>
              )}

              {/* Channel URL & Author Name */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('sa_channel_input', 'Ссылка на канал / @handle / RSS URL')} *
                  </label>
                  <input
                    type="text"
                    value={draft.channelInput}
                    onChange={e => setDraft(prev => ({ ...prev, channelInput: e.target.value }))}
                    placeholder={activePlatformMeta.placeholder}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('sa_display_name', 'Имя автора для {author} (опционально)')}
                  </label>
                  <input
                    type="text"
                    value={draft.displayName}
                    onChange={e => setDraft(prev => ({ ...prev, displayName: e.target.value }))}
                    placeholder={t('sa_display_name_ph', 'Определится автоматически')}
                    maxLength={100}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                  />
                </div>
              </div>

              {/* Discord Channel & Mention */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('sa_discord_channel', 'Канал Discord')} *
                  </label>
                  <select
                    value={draft.discordChannelId}
                    onChange={e => setDraft(prev => ({ ...prev, discordChannelId: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40 cursor-pointer"
                    required
                  >
                    <option value="">{t('select_none', '-- Не выбрано --')}</option>
                    {textChannels.map(c => (
                      <option key={c.id} value={c.id}># {c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('sa_mention_type', 'Кого пинговать')}
                  </label>
                  <select
                    value={draft.mentionType}
                    onChange={e => setDraft(prev => ({ ...prev, mentionType: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40 cursor-pointer"
                  >
                    <option value="here">@here ({t('sa_mention_here', 'только онлайн')})</option>
                    <option value="everyone">@everyone ({t('sa_mention_everyone', 'все участники')})</option>
                    <option value="role">{t('sa_mention_role', 'Конкретная роль')}</option>
                    <option value="none">{t('sa_mention_none', 'Без пинга')}</option>
                  </select>
                </div>
              </div>

              {draft.mentionType === 'role' && (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('sa_mention_role_select', 'Роль для уведомления')} *
                  </label>
                  <select
                    value={draft.mentionRoleId}
                    onChange={e => setDraft(prev => ({ ...prev, mentionRoleId: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40 cursor-pointer"
                    required
                  >
                    <option value="">{t('select_none', '-- Не выбрано --')}</option>
                    {selectableRoles.map(r => (
                      <option key={r.id} value={r.id}>@{r.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {(draft.mentionType === 'here' || draft.mentionType === 'everyone') && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('sa_mention_perm_hint', 'Убедитесь, что у бота есть право «Упоминать @everyone, @here» в выбранном канале Discord.')}
                </p>
              )}

              {/* Content Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {!isStreamOnly && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{t('sa_notify_videos', 'Новые видео')}</span>
                    <ToggleSwitch checked={draft.notifyVideos} onChange={v => setDraft(prev => ({ ...prev, notifyVideos: v }))} />
                  </div>
                )}
                {draft.platform === 'YOUTUBE' && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{t('sa_notify_shorts', 'YouTube Shorts')}</span>
                    <ToggleSwitch checked={draft.notifyShorts} onChange={v => setDraft(prev => ({ ...prev, notifyShorts: v }))} />
                  </div>
                )}
                {!isVideoOnly && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{t('sa_notify_streams', 'Прямые эфиры')}</span>
                    <ToggleSwitch checked={draft.notifyStreams} onChange={v => setDraft(prev => ({ ...prev, notifyStreams: v }))} />
                  </div>
                )}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-200">{t('sa_render_mode', 'Формат сообщения')}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {draft.renderMode === 'EMBED' ? t('sa_mode_embed', 'Карточка Embed') : t('sa_mode_native', 'Нативный плеер')}
                    </div>
                  </div>
                  <select
                    value={draft.renderMode}
                    onChange={e => setDraft(prev => ({ ...prev, renderMode: e.target.value }))}
                    className="px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    <option value="NATIVE">{t('sa_mode_native', 'Нативный плеер')}</option>
                    <option value="EMBED">{t('sa_mode_embed', 'Карточка Embed')}</option>
                  </select>
                </div>
              </div>

              {/* Game Filter & Cooldown */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {!isVideoOnly && (
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Gamepad2 className="w-3.5 h-3.5 text-slate-400" />
                      <span>{t('sa_game_filter', 'Фильтр игр для стримов')}</span>
                    </label>
                    <input
                      type="text"
                      value={draft.gameFilter}
                      onChange={e => setDraft(prev => ({ ...prev, gameFilter: e.target.value }))}
                      placeholder={t('sa_game_filter_ph', 'Например: Rust (пусто = любые)')}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{t('sa_cooldown', 'Кулдаун реконнекта (мин)')}</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={draft.cooldownMinutes}
                    onChange={e => setDraft(prev => ({ ...prev, cooldownMinutes: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                  />
                </div>
              </div>

              {/* Message Templates */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('sa_templates_title', 'Шаблоны текста сообщений')}
                  </label>
                  <div className="flex items-center gap-1 flex-wrap">
                    {TEMPLATE_VARS.map(token => (
                      <button
                        key={token}
                        type="button"
                        onClick={() => insertVarIntoTemplate(token)}
                        className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-orange-600 dark:text-orange-400 border border-slate-200 dark:border-slate-700 hover:border-orange-400 cursor-pointer"
                      >
                        {token}
                      </button>
                    ))}
                  </div>
                </div>

                {!isStreamOnly && (
                  <div className="space-y-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{t('sa_tpl_video', 'Для видео / Shorts')}</span>
                    <textarea
                      rows={2}
                      value={draft.videoMessageTemplate}
                      onFocus={() => setPreviewKind('VIDEO')}
                      onChange={e => setDraft(prev => ({ ...prev, videoMessageTemplate: e.target.value }))}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                    />
                  </div>
                )}

                {!isVideoOnly && (
                  <div className="space-y-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{t('sa_tpl_stream', 'Для прямых эфиров')}</span>
                    <textarea
                      rows={2}
                      value={draft.streamMessageTemplate}
                      onFocus={() => setPreviewKind('STREAM')}
                      onChange={e => setDraft(prev => ({ ...prev, streamMessageTemplate: e.target.value }))}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  {t('common_cancel', 'Отмена')}
                </button>
                <button
                  type="submit"
                  disabled={saving || isReadOnly}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{saving ? t('common_saving', 'Сохранение...') : t('common_save', 'Сохранить')}</span>
                </button>
              </div>
            </form>
          )}

          {/* Subscriptions List */}
          <div className="space-y-3">
            {loading ? (
              <div className="space-y-3">
                <div className="h-20 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
                <div className="h-20 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
              </div>
            ) : subscriptions.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white dark:bg-slate-900/60 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                <Radio className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {t('sa_empty_title', 'Подписок пока нет')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {t('sa_empty_desc', 'Добавьте YouTube-канал, Twitch/Kick/Trovo стримера или RSS-фид, чтобы бот присылал уведомления с @here и кнопками перехода.')}
                </p>
              </div>
            ) : (
              subscriptions.map((sub) => {
                const meta = PLATFORM_META[sub.platform] || PLATFORM_META.RSS;
                const mentionLabel = sub.mentionType === 'role'
                  ? `@${selectableRoles.find(r => r.id === sub.mentionRoleId)?.name || 'роль'}`
                  : (sub.mentionType === 'none' ? t('sa_mention_none', 'Без пинга') : `@${sub.mentionType}`);

                return (
                  <div
                    key={sub.id}
                    className="p-4 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`p-2 rounded-xl border shrink-0 ${meta.badgeBg}`}>
                          <PlatformIcon platform={sub.platform} className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {sub.displayName}
                            </span>
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                              {meta.label}
                            </span>
                            {sub.isCurrentlyLive && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-500/15 text-red-500 border border-red-500/30">
                                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                                LIVE
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex-wrap">
                            <span className="inline-flex items-center gap-1">
                              <Hash className="w-3 h-3" />
                              {channelNameById[sub.discordChannelId] || sub.discordChannelId}
                            </span>
                            <span className="font-mono text-orange-500 dark:text-orange-400">{mentionLabel}</span>
                            <span>{sub.renderMode === 'EMBED' ? 'Embed' : t('sa_mode_native', 'Нативный плеер')}</span>
                            {sub.channelUrl && (
                              <button
                                type="button"
                                onClick={() => openExternalUrl(sub.channelUrl)}
                                className="inline-flex items-center gap-1 text-blue-500 hover:text-blue-400 cursor-pointer"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>{t('sa_open_channel', 'Канал')}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <ToggleSwitch checked={Boolean(sub.enabled)} onChange={() => handleToggle(sub)} disabled={isReadOnly} />
                        <button
                          type="button"
                          onClick={() => handleTest(sub)}
                          disabled={isReadOnly || testingId === sub.id}
                          title={t('sa_test_btn', 'Отправить тест')}
                          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-orange-500 hover:border-orange-400 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {testingId === sub.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(sub)}
                          disabled={isReadOnly}
                          title={t('common_edit', 'Редактировать')}
                          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-blue-500 hover:border-blue-400 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(sub)}
                          disabled={isReadOnly}
                          title={t('common_delete', 'Удалить')}
                          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-500 hover:border-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {sub.lastError && (
                      <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-[11px] text-rose-700 dark:text-rose-300 flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span className="break-all">{sub.lastError}</span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Recent Sent History */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400" />
              <span>{t('sa_history_title', 'Последние отправленные уведомления')}</span>
            </h4>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('sa_history_empty', 'Журнал пока пуст.')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((item) => (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {item.itemType}
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {item.subscription?.displayName || 'Channel'}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 truncate max-w-xs">
                          {item.title}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-400">
                      <span>{formatShortDate(item.sentAt)}</span>
                      {item.url && (
                        <button
                          type="button"
                          onClick={() => openExternalUrl(item.url)}
                          className="text-blue-500 hover:text-blue-400 cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Sticky Live Discord Message Preview */}
        <div className="xl:col-span-5 xl:sticky xl:top-4 space-y-3">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                {t('sa_preview_title', 'Предпросмотр сообщения Discord')}
              </span>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setPreviewKind('VIDEO')}
                  className={`px-2.5 py-1 cursor-pointer ${previewKind === 'VIDEO' ? 'bg-orange-500 text-white' : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                >
                  {t('sa_preview_video', 'Видео')}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewKind('STREAM')}
                  className={`px-2.5 py-1 cursor-pointer ${previewKind === 'STREAM' ? 'bg-orange-500 text-white' : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                >
                  {t('sa_preview_stream', 'Стрим')}
                </button>
              </div>
            </div>

            {/* Discord Dark Container */}
            <div className="rounded-xl bg-[#313338] text-[#DBDEE1] p-4 font-sans text-[13px] leading-relaxed border border-[#1E1F22] space-y-2">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-orange-600 flex items-center justify-center text-white font-bold text-xs shrink-0">
                  IH
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-white text-[13px]">
                      {config?.name ? `${config.name} Bot` : 'Industrial Hub'}
                    </span>
                    <span className="px-1 py-0.2 rounded bg-[#5865F2] text-white text-[9px] font-bold uppercase tracking-wide">
                      APP
                    </span>
                    <span className="text-[10px] text-[#949BA4] ml-1">Сегодня в 18:45</span>
                  </div>

                  {/* Message Content */}
                  <div className="whitespace-pre-wrap break-words text-[#DBDEE1]">
                    {previewData.parts.map((part, idx) => (
                      part.toLowerCase() === '{mention}' && previewData.mentionToken ? (
                        <span key={idx} className="px-1 rounded bg-[#5865F2]/30 text-[#C9CDFB] font-medium">
                          {previewData.mentionToken}
                        </span>
                      ) : (
                        <span key={idx}>{part.replace(/\{mention\}/gi, '')}</span>
                      )
                    ))}
                  </div>

                  {/* NATIVE mode URL + Native Player Card */}
                  {previewData.renderMode === 'NATIVE' ? (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="text-[#00A8FC] text-xs truncate">{previewData.sampleUrl}</div>
                      <div
                        className="rounded-lg bg-[#2B2D31] border-l-4 overflow-hidden max-w-sm"
                        style={{ borderLeftColor: previewData.color }}
                      >
                        <div className="p-2.5 space-y-1">
                          <div className="text-[11px] text-[#949BA4]">{activePlatformMeta.label}</div>
                          <div className="text-[12px] font-semibold text-white">{previewData.author}</div>
                          <div className="text-[12px] font-semibold text-[#00A8FC]">{previewData.sampleTitle}</div>
                        </div>
                        <div className="h-32 bg-[#1E1F22] flex items-center justify-center relative">
                          <div className="w-12 h-8 rounded-lg bg-black/75 border border-white/15 flex items-center justify-center">
                            <Play className="w-4 h-4 text-white fill-white" />
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* EMBED Mode Card (no intrusive Author/Footer branding) */
                    <div
                      className="rounded-lg bg-[#2B2D31] border-l-4 p-3 space-y-2 max-w-sm"
                      style={{ borderLeftColor: previewData.color }}
                    >
                      <div className="text-[13px] font-semibold text-[#00A8FC]">{previewData.sampleTitle}</div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <div className="text-[#949BA4] font-semibold">Категория / Игра</div>
                          <div className="text-[#DBDEE1]">{previewData.sampleGame}</div>
                        </div>
                        {previewData.isStream && (
                          <div>
                            <div className="text-[#949BA4] font-semibold">Зрители</div>
                            <div className="text-[#DBDEE1]">128</div>
                          </div>
                        )}
                      </div>
                      <div className="h-28 rounded bg-[#1E1F22] flex items-center justify-center text-[11px] text-[#949BA4]">
                        {previewData.isStream ? 'Превью стрима (1280×720)' : 'Обложка видео'}
                      </div>
                    </div>
                  )}

                  {/* Discord Link Buttons Row */}
                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#4E5058] text-white text-[12px] font-medium cursor-default">
                      <span>{previewData.isStream ? '🔴' : '▶️'}</span>
                      <span>{previewData.isStream ? t('sa_btn_watch_stream', 'Смотреть стрим') : t('sa_btn_watch_video', 'Перейти к видео')}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#4E5058] text-white text-[12px] font-medium cursor-default">
                      <span>{previewData.isStream ? '📺' : '↗️'}</span>
                      <span>{t('sa_btn_open_channel', 'Перейти на канал')}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
