import React, { useContext, useMemo, useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ClanManagerContext } from '../ClanManagerContext';
import {
  Vote, Eye, EyeOff, Trash2, Plus, ArrowLeftRight,
  Copy, ExternalLink, Check, Layers, Clock,
  Calendar, Server, Image as ImageIcon, Upload, Loader2,
  AlertCircle, AlertTriangle, CheckCircle2, HardDrive,
  RefreshCw, History, Send, X, Users, Lock, ChevronDown, Pencil
} from 'lucide-react';
import { ToggleSwitch } from '../clanManager/components/ToggleSwitch';
import DiscordPanelChannelBar from '../../components/DiscordPanelChannelBar';
import { renderDiscordMarkdown } from '../../components/DiscordMessagePreview';
import { uploadBanner, deleteBanner } from '../../services/uploadService';
import { normalizeImageUrl } from '../../utils/urlHelper';
import { resolveDiscordEmoji } from '../../utils/discordEmojis';
import { computeNextMskTimestamp, formatDiscordTimestamp } from '../../utils/mskTime';
import { useBackdropClose } from '../../utils/useBackdropClose';
import { lockBodyScroll, unlockBodyScroll } from '../../utils/scrollLock';
import { showConfirm } from '../../components/ConfirmModal';
import { getPresetBanners } from '../../services/aiService';
import { LoadingStatusBadge, SkeletonCard } from '../../components/SkeletonLoader';

function LocalEmoji({ name, fallback, className = "w-4 h-4 inline-block object-contain shrink-0" }) {
  const resolved = resolveDiscordEmoji(name);
  if (resolved && (resolved.type === 'local' || resolved.type === 'cdn')) {
    return <img src={resolved.url} alt={resolved.alt || ''} className={className} onError={(e) => { e.currentTarget.style.display = 'none'; }} />;
  }
  return <span>{resolved?.text || fallback || name}</span>;
}

const WEEKDAY_KEYS = {
  'Понедельник': 'clan_monday',
  'Вторник': 'clan_tuesday',
  'Среда': 'clan_wednesday',
  'Четверг': 'clan_thursday',
  'Пятница': 'clan_friday',
  'Суббота': 'clan_saturday',
  'Воскресенье': 'clan_sunday'
};

function translateDay(day, t) {
  if (!day) return '—';
  const key = WEEKDAY_KEYS[day];
  return key ? t(key, day) : day;
}

// Single template card with image uploader, live validation, and template settings
const VoteTemplateCard = React.memo(function VoteTemplateCard({
  tpl,
  index,
  t,
  onUpdate,
  onRemove,
  onSelectForPreview,
  isSelectedForPreview,
  effectiveGuildId,
  sendProxyAction,
  isReadOnly
}) {
  const fileInputRef = useRef(null);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [presetBanners, setPresetBanners] = useState([]);

  useEffect(() => {
    let isMounted = true;
    getPresetBanners().then(data => {
      if (isMounted && Array.isArray(data)) {
        setPresetBanners(data);
      }
    }).catch(err => console.warn('[VotesTab] Error loading preset banners:', err.message));
    return () => { isMounted = false; };
  }, []);

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (file.size > 2 * 1024 * 1024) {
      setUploadError(t('clan_banner_err_size', 'Размер файла превышает лимит 2 МБ'));
      return;
    }

    setUploadingBanner(true);
    setUploadError('');

    const slotName = tpl?.id ? `vote_${String(tpl.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}` : `vote_${index}`;
    try {
      const res = await uploadBanner(file, slotName, effectiveGuildId);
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
            reject(new Error(t('clan_banner_verify_failed', 'Не удалось загрузить изображение с сервера')));
          };
          img.src = `${res.url}${res.url.includes('?') ? '&' : '?'}t=${Date.now()}`;
        });

        onUpdate(index, 'banner', res.url, true);
      } else {
        setUploadError(res.error || t('clan_banner_upload_err', 'Ошибка загрузки изображения'));
      }
    } catch (err) {
      setUploadError(err.message || t('clan_banner_upload_err', 'Ошибка загрузки изображения'));
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleRemoveBanner = async () => {
    const cur = tpl.banner;
    setUploadError('');
    onUpdate(index, 'banner', '', true);
    if (cur && cur.includes('/uploads/banners/')) {
      try {
        const match = cur.match(/\/uploads\/banners\/[^/?#]+_([^./?#]+)\./);
        const slotToDelete = match ? match[1] : 'votes';
        await deleteBanner(slotToDelete, effectiveGuildId);
      } catch (err) {
        console.warn('[VotesTab] Could not delete banner from server disk:', err.message);
      }
    }
  };

  return (
    <div
      onClickCapture={() => { if (!isSelectedForPreview) onSelectForPreview(index); }}
      onFocusCapture={() => { if (!isSelectedForPreview) onSelectForPreview(index); }}
      className={`p-5 border rounded-2xl transition-colors relative ${
        isSelectedForPreview
          ? 'border-blue-500 bg-blue-50/30 dark:bg-blue-950/20 ring-2 ring-blue-500/20 shadow-sm'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs hover:border-slate-300 dark:hover:border-slate-700'
      }`}
    >
      <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-bold text-xs flex items-center justify-center">
            {index + 1}
          </span>
          <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
            {tpl.name || `${t('clan_vote_template_title', 'Шаблон')} #${index + 1}`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => onRemove(index)}
            className="text-red-500 hover:text-red-700 dark:hover:text-red-400 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer disabled:opacity-40"
            title={t('clan_remove_template', 'Удалить шаблон')}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
            {t('clan_vote_title_label', 'Заголовок *')}
          </label>
          <input
            type="text"
            required
            disabled={isReadOnly}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 font-medium disabled:opacity-60"
            value={tpl.name || ''}
            onChange={e => onUpdate(index, 'name', e.target.value, false)}
            onBlur={e => onUpdate(index, 'name', e.target.value, true)}
            placeholder={t('clan_vote_title_placeholder', 'Вайп на Растрории')}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
            {t('clan_auto_54', 'День вайпа')}
          </label>
          <select
            disabled={isReadOnly}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer font-medium disabled:opacity-60"
            value={tpl.day || 'Четверг'}
            onChange={e => onUpdate(index, 'day', e.target.value, true)}
          >
            <option value="Понедельник">{t('clan_monday', 'Понедельник')}</option>
            <option value="Вторник">{t('clan_tuesday', 'Вторник')}</option>
            <option value="Среда">{t('clan_wednesday', 'Среда')}</option>
            <option value="Четверг">{t('clan_thursday', 'Четверг')}</option>
            <option value="Пятница">{t('clan_friday', 'Пятница')}</option>
            <option value="Суббота">{t('clan_saturday', 'Суббота')}</option>
            <option value="Воскресенье">{t('clan_sunday', 'Воскресенье')}</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
            {t('clan_auto_62', 'Время (МСК)')}
          </label>
          <input
            type="text"
            disabled={isReadOnly}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 font-medium disabled:opacity-60"
            value={tpl.time || ''}
            onChange={e => onUpdate(index, 'time', e.target.value, false)}
            onBlur={e => onUpdate(index, 'time', e.target.value, true)}
            placeholder="16:00"
          />
          {(() => {
            const wipeUnix = computeNextMskTimestamp(tpl.day || 'Четверг', tpl.time);
            if (!wipeUnix) return null;
            return (
              <p className="text-[10px] text-slate-400 mt-1">
                {t('clan_vote_wipe_time_preview', 'В Discord: {{time}}, {{rel}}', {
                  time: formatDiscordTimestamp(wipeUnix, 't'),
                  rel: formatDiscordTimestamp(wipeUnix, 'R')
                })}
              </p>
            );
          })()}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
            {t('clan_server_ip_label_opt', 'IP (connect ...) (опционально)')}
          </label>
          <input
            type="text"
            disabled={isReadOnly}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 font-mono disabled:opacity-60"
            value={tpl.ip || ''}
            onChange={e => onUpdate(index, 'ip', e.target.value, false)}
            onBlur={e => onUpdate(index, 'ip', e.target.value, true)}
            placeholder="connect 127.0.0.1:28015"
          />
        </div>

        {/* Banner Section with Upload from PC */}
        <div className="md:col-span-2 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
              {t('clan_banner_img_label', 'Баннер голосования (изображение)')}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileSelect}
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                disabled={isReadOnly}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingBanner || isReadOnly}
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
              {tpl.banner && (
                <button
                  type="button"
                  onClick={handleRemoveBanner}
                  disabled={isReadOnly}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors border border-rose-200 dark:border-rose-800/40 cursor-pointer disabled:opacity-50"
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
            disabled={isReadOnly}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 font-mono text-[11px] disabled:opacity-60"
            value={tpl.banner || ''}
            onChange={e => onUpdate(index, 'banner', e.target.value, false)}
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
                    console.warn('[VotesTab] Failed to refresh discord attachment url:', err);
                  }
                }
              }
              onUpdate(index, 'banner', normalized, true);
            }}
            placeholder="https://..."
          />

          {uploadError && (
            <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          {tpl.banner && (
            <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
              {tpl.banner.includes('/uploads/banners/') ? (
                <div className="flex items-center gap-1.5 text-blue-500 font-medium">
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>{t('clan_banner_uploaded_server', 'Размещено на сервере Industrial Hub')}</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-emerald-500 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{t('clan_ads_banner_active', 'Установлен кастомный баннер')}</span>
                </div>
              )}
            </div>
          )}

          {/* Готовые баннеры голосований и серверов Rust с сервера */}
          {presetBanners && presetBanners.length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-blue-500" />
                  <span>{t('clan_recruitment_presets_title', 'Готовые баннеры (с сервера):')}</span>
                </span>
                <span className="text-[11px] text-slate-400">
                  {t('clan_recruitment_presets_hint', 'Кликните по картинке для применения')}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {presetBanners.map(preset => {
                  const isSelected = tpl.banner === preset.fullUrl || (preset.fileName && tpl.banner?.includes(preset.fileName));
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => {
                        setUploadError('');
                        onUpdate(index, 'banner', isSelected ? '' : preset.fullUrl, true);
                      }}
                      className={`group relative rounded-xl overflow-hidden border-2 transition-[border-color,opacity,box-shadow] cursor-pointer text-left bg-slate-900 ${
                        isSelected
                          ? 'border-blue-500 shadow-md ring-2 ring-blue-500/40'
                          : 'border-slate-200 dark:border-slate-700/80 hover:border-blue-400/80 opacity-75 hover:opacity-100'
                      }`}
                      title={preset.name}
                    >
                      <div className="aspect-[16/9] w-full overflow-hidden relative">
                        <img
                          src={preset.fullUrl}
                          alt={preset.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />
                        {isSelected && (
                          <div className="absolute top-1 right-1 bg-blue-500 text-white p-1 rounded-full shadow-md z-10">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        )}
                      </div>
                      <div className="p-1.5 bg-white dark:bg-slate-900">
                        <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200 block truncate">
                          {preset.name}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
            {t('clan_vote_desc_label', 'Описание голосования')}
          </label>
          <textarea
            disabled={isReadOnly}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 resize-none font-medium leading-relaxed disabled:opacity-60"
            rows="2"
            value={tpl.description || ''}
            onChange={e => onUpdate(index, 'description', e.target.value, false)}
            onBlur={e => onUpdate(index, 'description', e.target.value, true)}
            placeholder={t('clan_vote_desc_placeholder', 'Например: Подключаемся на мейн сервер после 16:00. Всем быть в дискорде!')}
          />
          <p className="text-[10px] text-slate-400 mt-1">
            {t('clan_vote_md_link_hint', 'Ссылки: [Текст](https://...) — в Discord отобразится только синий текст.')}
          </p>
        </div>

        <div className="md:col-span-2 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
              {t('clan_vote_anonymous_title', 'Анонимное голосование')}
            </label>
            <p className="text-[11px] text-slate-400">
              {t('clan_vote_anonymous_desc', 'Скрывает список проголосовавших, показывая только количество голосов.')}
            </p>
          </div>
          <ToggleSwitch
            checked={tpl.isAnonymous === true}
            onChange={() => !isReadOnly && onUpdate(index, 'isAnonymous', tpl.isAnonymous !== true, true)}
          />
        </div>
      </div>
    </div>
  );
});

// Side-by-Side Template Comparison Widget
function TemplateComparator({ templates, t }) {
  const [indexA, setIndexA] = useState(0);
  const [indexB, setIndexB] = useState(templates.length > 1 ? 1 : 0);

  const tplA = templates[indexA] || {};
  const tplB = templates[indexB] || {};

  const diffHighlight = (valA, valB) => {
    return String(valA || '').trim() !== String(valB || '').trim();
  };

  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5 shadow-xs">
      <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
        <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <ArrowLeftRight className="w-4 h-4 text-blue-500" />
          <span>{t('clan_vote_compare_title', 'Сравнение шаблонов серверов')}</span>
        </h4>
        <span className="text-[11px] text-slate-400">
          {t('clan_vote_compare_hint', 'Жёлтая рамка подсвечивает отличия')}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1.5">
            {t('clan_vote_compare_select_a', 'Шаблон А:')}
          </label>
          <select
            value={indexA}
            onChange={e => setIndexA(Number(e.target.value))}
            className="w-full px-3 py-2 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            {templates.map((tpl, i) => (
              <option key={i} value={i}>
                #{i + 1}: {tpl.name || t('clan_vote_untitled', 'Без названия')} ({translateDay(tpl.day, t)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1.5">
            {t('clan_vote_compare_select_b', 'Шаблон B:')}
          </label>
          <select
            value={indexB}
            onChange={e => setIndexB(Number(e.target.value))}
            className="w-full px-3 py-2 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            {templates.map((tpl, i) => (
              <option key={i} value={i}>
                #{i + 1}: {tpl.name || t('clan_vote_untitled', 'Без названия')} ({translateDay(tpl.day, t)})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
        {/* Card A */}
        <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-850/60 border border-slate-200 dark:border-slate-750 space-y-3">
          <div className="font-bold text-sm text-blue-600 dark:text-blue-400 pb-2 border-b border-slate-200 dark:border-slate-700">
            {tplA.name || t('clan_vote_template_a', 'Шаблон A')}
          </div>

          <div className={`p-2 rounded-lg text-xs ${diffHighlight(tplA.day, tplB.day) ? 'bg-amber-500/10 border border-amber-500/30 font-semibold' : ''}`}>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">{t('clan_auto_54', 'День вайпа')}</span>
            <span className="text-slate-800 dark:text-slate-200">{translateDay(tplA.day, t)}</span>
          </div>

          <div className={`p-2 rounded-lg text-xs ${diffHighlight(tplA.time, tplB.time) ? 'bg-amber-500/10 border border-amber-500/30 font-semibold' : ''}`}>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">{t('clan_auto_62', 'Время (МСК)')}</span>
            <span className="text-slate-800 dark:text-slate-200">{tplA.time || '—'}</span>
          </div>

          <div className={`p-2 rounded-lg text-xs ${diffHighlight(tplA.ip, tplB.ip) ? 'bg-amber-500/10 border border-amber-500/30 font-semibold' : ''}`}>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">IP</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">{tplA.ip || '—'}</span>
          </div>

          <div className={`p-2 rounded-lg text-xs ${diffHighlight(tplA.isAnonymous, tplB.isAnonymous) ? 'bg-amber-500/10 border border-amber-500/30 font-semibold' : ''}`}>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">{t('clan_vote_anonymous_title', 'Анонимность')}</span>
            <span>{tplA.isAnonymous ? `🔒 ${t('clan_vote_type_anon', 'Анонимное')}` : `👥 ${t('clan_vote_type_open', 'Открытое')}`}</span>
          </div>

          {tplA.banner && (
            <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 max-h-32">
              <img src={tplA.banner} alt="Banner" className="w-full h-full object-cover" />
            </div>
          )}

          <div className={`p-2 rounded-lg text-xs ${diffHighlight(tplA.description, tplB.description) ? 'bg-amber-500/10 border border-amber-500/30' : ''}`}>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">{t('clan_vote_desc_label', 'Описание')}</span>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-[11px] whitespace-pre-wrap">{tplA.description || '—'}</p>
          </div>
        </div>

        {/* Card B */}
        <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-850/60 border border-slate-200 dark:border-slate-750 space-y-3">
          <div className="font-bold text-sm text-purple-600 dark:text-purple-400 pb-2 border-b border-slate-200 dark:border-slate-700">
            {tplB.name || t('clan_vote_template_b', 'Шаблон B')}
          </div>

          <div className={`p-2 rounded-lg text-xs ${diffHighlight(tplA.day, tplB.day) ? 'bg-amber-500/10 border border-amber-500/30 font-semibold' : ''}`}>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">{t('clan_auto_54', 'День вайпа')}</span>
            <span className="text-slate-800 dark:text-slate-200">{translateDay(tplB.day, t)}</span>
          </div>

          <div className={`p-2 rounded-lg text-xs ${diffHighlight(tplA.time, tplB.time) ? 'bg-amber-500/10 border border-amber-500/30 font-semibold' : ''}`}>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">{t('clan_auto_62', 'Время (МСК)')}</span>
            <span className="text-slate-800 dark:text-slate-200">{tplB.time || '—'}</span>
          </div>

          <div className={`p-2 rounded-lg text-xs ${diffHighlight(tplA.ip, tplB.ip) ? 'bg-amber-500/10 border border-amber-500/30 font-semibold' : ''}`}>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">IP</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">{tplB.ip || '—'}</span>
          </div>

          <div className={`p-2 rounded-lg text-xs ${diffHighlight(tplA.isAnonymous, tplB.isAnonymous) ? 'bg-amber-500/10 border border-amber-500/30 font-semibold' : ''}`}>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">{t('clan_vote_anonymous_title', 'Анонимность')}</span>
            <span>{tplB.isAnonymous ? `🔒 ${t('clan_vote_type_anon', 'Анонимное')}` : `👥 ${t('clan_vote_type_open', 'Открытое')}`}</span>
          </div>

          {tplB.banner && (
            <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 max-h-32">
              <img src={tplB.banner} alt="Banner" className="w-full h-full object-cover" />
            </div>
          )}

          <div className={`p-2 rounded-lg text-xs ${diffHighlight(tplA.description, tplB.description) ? 'bg-amber-500/10 border border-amber-500/30' : ''}`}>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">{t('clan_vote_desc_label', 'Описание')}</span>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-[11px] whitespace-pre-wrap">{tplB.description || '—'}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// Live Embed Preview Widget matching exact Discord styling
function LiveDiscordVoteEmbed({ template, clanName, t, onToggleAnonymous }) {
  if (!template) return null;
  const wipeUnix = computeNextMskTimestamp(template.day || 'Четверг', template.time || '16:00');

  return (
    <div className="p-4 bg-[#313338] text-[#dbdee1] rounded-2xl border border-[#1e1f22] space-y-3 font-sans shadow-lg max-w-lg">
      <div className="flex items-center gap-2 pb-2 border-b border-[#3f4147]">
        <div className="w-7 h-7 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs">
          🤖
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-xs text-white">{clanName || 'Industrial Hub Bot'}</span>
            <span className="px-1 py-0.2 bg-[#5865f2] text-white text-[9px] font-bold rounded">BOT</span>
          </div>
          <div className="text-[10px] text-[#949ba4]">{t('clan_vote_preview_today', 'Сегодня, в 12:00')}</div>
        </div>
      </div>

      {/* Embed Box */}
      <div className="border-l-4 border-orange-500 bg-[#2b2d31] p-3.5 rounded-r-xl space-y-2.5">
        <h5 className="font-bold text-sm text-white flex items-center gap-1.5">
          <LocalEmoji name="clipboard-text" fallback="🗳️" className="w-4 h-4 object-contain" />
          <span>{template.name || t('clan_vote_default_poll_name', 'Опрос на вайп')}</span>
        </h5>

        {template.description && (
          <div className="text-xs text-[#dbdee1] leading-relaxed">
            {renderDiscordMarkdown(template.description)}
          </div>
        )}

        <div className="text-xs text-[#dbdee1]">
          {wipeUnix ? (
            renderDiscordMarkdown(`**Вайп в** <t:${wipeUnix}:t>, <t:${wipeUnix}:R>`)
          ) : (
            <span><strong>{t('clan_vote_preview_time', 'Время')}:</strong> {translateDay(template.day || 'Четверг', t)} {template.time || '16:00'}</span>
          )}
        </div>

        {template.ip && (
          <div className="bg-[#1e1f22] p-2 rounded-lg">
            <div className="text-[10px] text-[#949ba4] uppercase font-bold flex items-center gap-1">
              <LocalEmoji name="device-desktop" fallback="🌐" className="w-3.5 h-3.5 object-contain" />
              <span>{t('clan_vote_preview_server', 'Сервер')}</span>
            </div>
            <div className="font-mono text-xs text-emerald-400 mt-0.5">{template.ip}</div>
          </div>
        )}

        {template.banner && (
          <div className="rounded-lg overflow-hidden border border-[#1e1f22] mt-2">
            <img src={template.banner} alt="Banner" className="w-full max-h-40 object-cover" />
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-[#3f4147]">
          <span className="text-[11px] font-medium text-[#949ba4] flex items-center gap-1.5">
            <LocalEmoji name={template.isAnonymous ? "lock" : "users"} fallback={template.isAnonymous ? "🔒" : "👥"} className="w-3.5 h-3.5 object-contain" />
            <span>{template.isAnonymous ? t('clan_vote_anonymous_title', 'Анонимное голосование') : t('clan_vote_public_label', 'Публичное голосование')}</span>
          </span>
          {onToggleAnonymous && (
            <ToggleSwitch
              checked={template.isAnonymous === true}
              onChange={onToggleAnonymous}
            />
          )}
        </div>
      </div>

      {/* Interactive Discord Reaction Buttons */}
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" className="px-3.5 py-1.5 rounded-lg bg-[#248046] hover:bg-[#1a6334] text-white text-xs font-semibold flex items-center gap-1.5 cursor-default transition-colors">
          <span>🟢</span>
          <span>{t('clan_vote_btn_on_time', 'Буду вовремя')} (0)</span>
        </button>
        <button type="button" className="px-3.5 py-1.5 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] text-white text-xs font-semibold flex items-center gap-1.5 cursor-default transition-colors">
          <span>🟡</span>
          <span>{t('clan_vote_btn_late', 'Опоздаю')} (0)</span>
        </button>
        <button type="button" className="px-3.5 py-1.5 rounded-lg bg-[#4e5058] hover:bg-[#3f4147] text-white text-xs font-semibold flex items-center gap-1.5 cursor-default transition-colors">
          <span>🟠</span>
          <span>{t('clan_vote_btn_tomorrow', 'Завтра')} (0)</span>
        </button>
        <button type="button" className="px-3.5 py-1.5 rounded-lg bg-[#da373c] hover:bg-[#a1282c] text-white text-xs font-semibold flex items-center gap-1.5 cursor-default transition-colors">
          <span>🔴</span>
          <span>{t('clan_vote_btn_absent', 'Не буду')} (0)</span>
        </button>
      </div>
    </div>
  );
}

// Modal to edit an already published Discord vote message & metadata
function EditPublishedVoteModal({
  vote,
  t,
  onClose,
  onSave,
  effectiveGuildId,
  sendProxyAction,
  isReadOnly
}) {
  const fileInputRef = useRef(null);
  const backdropHandlers = useBackdropClose(() => {
    if (!saving) onClose();
  });
  const [title, setTitle] = useState(vote.title || '');
  const [description, setDescription] = useState(vote.rawDescription || '');
  const [day, setDay] = useState(vote.day || 'Четверг');
  const [time, setTime] = useState(vote.time || '16:00');
  const [ip, setIp] = useState(vote.ip || '');
  const [banner, setBanner] = useState(vote.banner || '');
  const [isAnonymous, setIsAnonymous] = useState(Boolean(vote.isAnonymous));
  const [expChoice, setExpChoice] = useState('keep'); // 'keep' | '0' | '2'.. | 'custom_msk'
  const [expireDay, setExpireDay] = useState(vote.expireDay || 'Четверг');
  const [expireTime, setExpireTime] = useState(vote.expireTime || '18:00');
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [presetBanners, setPresetBanners] = useState([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    lockBodyScroll();
    return () => unlockBodyScroll();
  }, []);

  useEffect(() => {
    let mounted = true;
    getPresetBanners().then(data => {
      if (mounted && Array.isArray(data)) setPresetBanners(data);
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg(t('clan_banner_err_size', 'Размер файла превышает лимит 2 МБ'));
      return;
    }
    setUploadingBanner(true);
    setErrorMsg('');
    try {
      const res = await uploadBanner(file, 'votes', effectiveGuildId);
      if (res.success && res.url) {
        setBanner(res.url);
      } else {
        setErrorMsg(res.error || t('clan_banner_upload_err', 'Ошибка загрузки изображения'));
      }
    } catch (err) {
      setErrorMsg(err.message || t('clan_banner_upload_err', 'Ошибка загрузки изображения'));
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isReadOnly || saving) return;

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg(t('clan_vote_edit_err_title', 'Укажите заголовок голосования.'));
      return;
    }

    if (expChoice === 'custom_msk' && !computeNextMskTimestamp(expireDay, expireTime)) {
      setErrorMsg(t('clan_vote_edit_err_time', 'Укажите корректное время окончания по МСК (например, 18:00).'));
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        voteId: vote.id,
        title: cleanTitle,
        description: description.trim(),
        day,
        time: time.trim(),
        ip: ip.trim(),
        banner: normalizeImageUrl(banner.trim()),
        isAnonymous,
        keepExpiration: expChoice === 'keep'
      };
      if (expChoice !== 'keep') {
        if (expChoice === 'custom_msk') {
          payload.durationHours = 0;
          payload.expiresConfig = { mode: 'msk_schedule', day: expireDay, time: expireTime };
        } else {
          payload.durationHours = Number(expChoice) || 0;
          payload.expiresConfig = null;
        }
      }
      const res = await onSave(payload);
      if (!res?.success) {
        setErrorMsg(res?.error || t('clan_vote_edit_err', 'Не удалось сохранить изменения голосования'));
      }
    } catch (err) {
      setErrorMsg(err?.message || t('clan_vote_edit_err', 'Не удалось сохранить изменения голосования'));
    } finally {
      setSaving(false);
    }
  };

  const wipeUnix = computeNextMskTimestamp(day, time);
  const endUnix = expChoice === 'custom_msk' ? computeNextMskTimestamp(expireDay, expireTime) : null;

  const modalContent = (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 p-4"
      {...backdropHandlers}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Pencil className="w-4 h-4 text-blue-500" />
            <span>{t('clan_vote_edit_title', 'Редактировать опубликованное голосование')}</span>
          </h4>
          <button
            type="button"
            disabled={saving}
            onClick={() => { if (!saving) onClose(); }}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {t('clan_vote_title_label', 'Заголовок *')}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {t('clan_auto_54', 'День вайпа')}
              </label>
              <select
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
              >
                <option value="Понедельник">{t('clan_monday', 'Понедельник')}</option>
                <option value="Вторник">{t('clan_tuesday', 'Вторник')}</option>
                <option value="Среда">{t('clan_wednesday', 'Среда')}</option>
                <option value="Четверг">{t('clan_thursday', 'Четверг')}</option>
                <option value="Пятница">{t('clan_friday', 'Пятница')}</option>
                <option value="Суббота">{t('clan_saturday', 'Суббота')}</option>
                <option value="Воскресенье">{t('clan_sunday', 'Воскресенье')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {t('clan_auto_62', 'Время (МСК)')}
              </label>
              <input
                type="text"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                placeholder="18:00"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              {wipeUnix && (
                <p className="text-[10px] text-slate-400 mt-1">
                  {t('clan_vote_wipe_time_preview', 'В Discord: {{time}}, {{rel}}', {
                    time: formatDiscordTimestamp(wipeUnix, 't'),
                    rel: formatDiscordTimestamp(wipeUnix, 'R')
                  })}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {t('clan_server_ip_label_opt', 'IP (connect ...) (опционально)')}
              </label>
              <input
                type="text"
                value={ip}
                onChange={(e) => setIp(e.target.value)}
                placeholder="connect 127.0.0.1:28015"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 font-mono"
              />
            </div>

            <div className="md:col-span-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {t('clan_banner_img_label', 'Баннер голосования (изображение)')}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileSelect}
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingBanner}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/40 cursor-pointer disabled:opacity-50"
                  >
                    {uploadingBanner ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>{t('clan_banner_upload_btn', 'Загрузить с ПК')}</span>
                  </button>
                  {banner && (
                    <button
                      type="button"
                      onClick={() => setBanner('')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('clan_ads_banner_clear_btn', 'Убрать баннер')}</span>
                    </button>
                  )}
                </div>
              </div>
              <input
                type="text"
                value={banner}
                onChange={(e) => setBanner(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 font-mono"
              />
              {presetBanners.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {presetBanners.map((preset) => {
                    const isSelected = banner === preset.fullUrl || (preset.fileName && banner?.includes(preset.fileName));
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setBanner(isSelected ? '' : preset.fullUrl)}
                        className={`relative rounded-lg overflow-hidden border-2 cursor-pointer ${
                          isSelected ? 'border-blue-500' : 'border-slate-200 dark:border-slate-700 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img src={preset.fullUrl} alt={preset.name} className="w-full h-12 object-cover" loading="lazy" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {t('clan_vote_desc_label', 'Описание голосования')}
              </label>
              <textarea
                rows="3"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/30 resize-none"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                {t('clan_vote_md_link_hint', 'Ссылки: [Текст](https://...) — в Discord отобразится только синий текст.')}
              </p>
            </div>

            {vote.active && (
              <div className="md:col-span-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-500" />
                    <span>{t('clan_vote_duration_label', 'Срок действия при публикации:')}</span>
                  </label>
                  <select
                    value={expChoice}
                    onChange={(e) => setExpChoice(e.target.value)}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer outline-none"
                  >
                    <option value="keep">{t('clan_vote_edit_keep_exp', 'Оставить текущий срок')}</option>
                    <option value="0">{t('clan_vote_dur_unlimited', 'Бессрочно (до ручного закрытия)')}</option>
                    <option value="2">{t('clan_vote_dur_2h', '2 часа')}</option>
                    <option value="6">{t('clan_vote_dur_6h', '6 часов')}</option>
                    <option value="12">{t('clan_vote_dur_12h', '12 часов')}</option>
                    <option value="24">{t('clan_vote_dur_24h', '24 часа (1 день)')}</option>
                    <option value="48">{t('clan_vote_dur_48h', '48 часов (2 дня)')}</option>
                    <option value="72">{t('clan_vote_dur_72h', '3 дня (72 ч)')}</option>
                    <option value="168">{t('clan_vote_dur_168h', '7 дней (1 неделя)')}</option>
                    <option value="custom_msk">{t('clan_vote_dur_custom_msk', 'Указать день и время (МСК)')}</option>
                  </select>
                </div>

                {expChoice === 'custom_msk' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        {t('clan_vote_end_day_label', 'День окончания')}
                      </label>
                      <select
                        value={expireDay}
                        onChange={(e) => setExpireDay(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
                      >
                        <option value="Понедельник">{t('clan_monday', 'Понедельник')}</option>
                        <option value="Вторник">{t('clan_tuesday', 'Вторник')}</option>
                        <option value="Среда">{t('clan_wednesday', 'Среда')}</option>
                        <option value="Четверг">{t('clan_thursday', 'Четверг')}</option>
                        <option value="Пятница">{t('clan_friday', 'Пятница')}</option>
                        <option value="Суббота">{t('clan_saturday', 'Суббота')}</option>
                        <option value="Воскресенье">{t('clan_sunday', 'Воскресенье')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        {t('clan_vote_end_time_label', 'Время окончания (МСК)')}
                      </label>
                      <input
                        type="text"
                        value={expireTime}
                        onChange={(e) => setExpireTime(e.target.value)}
                        placeholder="18:00"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    {endUnix && (
                      <div className="sm:col-span-2 text-[11px] text-blue-600 dark:text-blue-400">
                        {t('clan_vote_end_preview', 'Закроется: {{date}} ({{rel}})', {
                          date: formatDiscordTimestamp(endUnix, 'f'),
                          rel: formatDiscordTimestamp(endUnix, 'R')
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="md:col-span-2 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {t('clan_vote_anonymous_title', 'Анонимное голосование')}
                </label>
                <p className="text-[11px] text-slate-400">
                  {t('clan_vote_anonymous_desc', 'Скрывает список проголосовавших, показывая только количество голосов.')}
                </p>
              </div>
              <ToggleSwitch
                checked={isAnonymous}
                onChange={() => setIsAnonymous(prev => !prev)}
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={saving}
              onClick={() => { if (!saving) onClose(); }}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
            >
              {t('common_cancel', 'Отмена')}
            </button>
            <button
              type="submit"
              disabled={saving || isReadOnly}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{saving ? t('common_saving', 'Сохранение...') : t('clan_vote_edit_save', 'Сохранить изменения')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

export default function VotesTab() {
  const {
    t,
    config,
    queueAutoSave,
    saveConfig,
    sendProxyAction,
    discordInfo,
    guildId,
    currentActiveGuildId,
    isReadOnly,
    isFullScreenWindow,
    showDiscordLivePreview
  } = useContext(ClanManagerContext);

  const effectiveGuildId = guildId || currentActiveGuildId;

  // Sub-navigation: 'templates' | 'history' | 'schedule' | 'compare'
  const [activeSubTab, setActiveSubTab] = useState('templates');
  const [selectedPreviewIndex, setSelectedPreviewIndex] = useState(0);
  const [publishDuration, setPublishDuration] = useState('24'); // '0' | '2'..'168' | 'custom_msk'
  const [publishEndDay, setPublishEndDay] = useState('Четверг');
  const [publishEndTime, setPublishEndTime] = useState('18:00');

  // History state
  const [voteHistory, setVoteHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [actionInProgressVoteId, setActionInProgressVoteId] = useState(null);
  const [editingVote, setEditingVote] = useState(null);
  const [historyNotice, setHistoryNotice] = useState(null);

  // Parse wipeTemplatesJson
  const wTemplates = useMemo(() => {
    try {
      if (config?.wipeTemplatesJson) {
        return typeof config.wipeTemplatesJson === 'string'
          ? JSON.parse(config.wipeTemplatesJson)
          : config.wipeTemplatesJson;
      }
    } catch {}
    return [];
  }, [config?.wipeTemplatesJson]);

  // Parse votingConfigJson
  const vConfig = useMemo(() => {
    try {
      if (config?.votingConfigJson) {
        return typeof config.votingConfigJson === 'string'
          ? JSON.parse(config.votingConfigJson)
          : config.votingConfigJson;
      }
    } catch {}
    return {};
  }, [config?.votingConfigJson]);

  // Parse channelsConfigJson
  const cConfig = useMemo(() => {
    try {
      if (config?.channelsConfigJson) {
        return typeof config.channelsConfigJson === 'string'
          ? JSON.parse(config.channelsConfigJson)
          : config.channelsConfigJson;
      }
    } catch {}
    return {};
  }, [config?.channelsConfigJson]);

  const activeVotesChannelId = vConfig.targetChannelId || cConfig.votes || '';

  // Auto-schedule rules from vConfig
  const autoScheduleRules = useMemo(() => {
    return Array.isArray(vConfig.autoSchedule) ? vConfig.autoSchedule : [];
  }, [vConfig.autoSchedule]);

  const updateTemplate = useCallback((index, key, val, immediate = false) => {
    const newTemplates = [...wTemplates];
    newTemplates[index] = { ...newTemplates[index], [key]: val };
    const updated = { ...config, wipeTemplatesJson: JSON.stringify(newTemplates) };
    queueAutoSave(updated, immediate);
  }, [wTemplates, config, queueAutoSave]);

  const addTemplate = useCallback(() => {
    const newTemplates = [
      ...wTemplates,
      {
        name: t('clan_vote_title_placeholder', 'Вайп на Растрории'),
        description: t('clan_vote_default_desc', 'Отметьтесь, пожалуйста, о вашем присутствии на вайпе!'),
        isAnonymous: false,
        day: 'Четверг',
        time: '16:00',
        ip: '',
        banner: ''
      }
    ];
    const updated = { ...config, wipeTemplatesJson: JSON.stringify(newTemplates) };
    queueAutoSave(updated, true);
    setSelectedPreviewIndex(newTemplates.length - 1);
  }, [wTemplates, config, queueAutoSave, t]);

  const removeTemplate = useCallback((index) => {
    const newTemplates = wTemplates.filter((_, i) => i !== index);
    const updated = { ...config, wipeTemplatesJson: JSON.stringify(newTemplates) };
    queueAutoSave(updated, true);
    if (selectedPreviewIndex >= newTemplates.length) {
      setSelectedPreviewIndex(Math.max(0, newTemplates.length - 1));
    }
  }, [wTemplates, config, queueAutoSave, selectedPreviewIndex]);

  const sendProxyActionRef = useRef(sendProxyAction);
  useEffect(() => {
    sendProxyActionRef.current = sendProxyAction;
  }, [sendProxyAction]);

  // Fetch Vote History (stable reference to avoid re-triggering effects)
  const fetchVoteHistory = useCallback(async () => {
    if (typeof sendProxyActionRef.current !== 'function') return;
    setLoadingHistory(true);
    try {
      const res = await sendProxyActionRef.current('get_vote_history');
      if (res && res.success && Array.isArray(res.votes)) {
        setVoteHistory(res.votes);
      } else {
        setVoteHistory([]);
      }
    } catch (err) {
      console.warn('[VotesTab] Failed to fetch vote history:', err.message);
      setVoteHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (activeSubTab === 'history') {
      fetchVoteHistory();
    }
  }, [activeSubTab, fetchVoteHistory]);

  // Publication handler via DiscordPanelChannelBar
  const handlePublishOrMoveVotes = useCallback(async (targetChannelId) => {
    if (typeof sendProxyAction !== 'function') {
      return { success: false, error: 'Proxy action not available' };
    }
    const currentTemplate = wTemplates[selectedPreviewIndex] || wTemplates[0];
    if (!currentTemplate) {
      return { success: false, error: t('clan_vote_err_no_template', 'Шаблон не выбран или список пуст') };
    }

    const isCustomMsk = publishDuration === 'custom_msk';
    const res = await sendProxyAction('create_vote', {
      channelId: targetChannelId,
      voteData: currentTemplate,
      durationHours: isCustomMsk ? 0 : (Number(publishDuration) || 0),
      expiresConfig: isCustomMsk
        ? { mode: 'msk_schedule', day: publishEndDay, time: publishEndTime }
        : null,
      templateIndex: selectedPreviewIndex
    });

    if (res?.success) {
      const newVConfig = {
        ...vConfig,
        targetChannelId,
        lastVoteChannelId: targetChannelId
      };
      const newCConfig = {
        ...cConfig,
        votes: targetChannelId
      };
      const updated = {
        ...config,
        votingConfigJson: JSON.stringify(newVConfig),
        channelsConfigJson: JSON.stringify(newCConfig)
      };
      queueAutoSave(updated, true);
      fetchVoteHistory();
      return { success: true };
    }
    return { success: false, error: res?.error || t('clan_vote_err_publish', 'Ошибка публикации голосования') };
  }, [sendProxyAction, wTemplates, selectedPreviewIndex, publishDuration, publishEndDay, publishEndTime, vConfig, cConfig, config, queueAutoSave, fetchVoteHistory, t]);

  const handleSaveEditedVote = useCallback(async (payload) => {
    if (typeof sendProxyAction !== 'function') {
      return { success: false, error: 'Proxy action not available' };
    }
    const res = await sendProxyAction('edit_vote', payload);
    if (res?.success) {
      setEditingVote(null);
      if (res.discordUpdated !== false) {
        setHistoryNotice({
          type: 'success',
          text: t('clan_vote_edit_saved_ok', 'Изменения голосования сохранены и обновлены в Discord.')
        });
      } else {
        setHistoryNotice({
          type: 'warn',
          text: t('clan_vote_edit_saved_no_msg', 'Изменения сохранены в базе, но сообщение в Discord не найдено (возможно, оно было удалено).')
        });
      }
      await fetchVoteHistory();
      return { success: true };
    }
    return { success: false, error: res?.error || t('clan_vote_edit_err', 'Не удалось сохранить изменения голосования') };
  }, [sendProxyAction, fetchVoteHistory, t]);

  // Early close vote handler
  const handleCloseVote = useCallback(async (voteId) => {
    if (typeof sendProxyAction !== 'function') return;
    const confirmed = await showConfirm({
      title: t('clan_vote_close_title', 'Завершение голосования'),
      message: t('clan_vote_close_confirm', 'Вы уверены, что хотите досрочно завершить это голосование? Кнопки будут отключены в Discord.'),
      confirmText: t('clan_vote_close_confirm_btn', 'Завершить голосование'),
      cancelText: t('cancel', 'Отмена'),
      danger: true
    });
    if (!confirmed) return;

    setActionInProgressVoteId(voteId);
    try {
      const res = await sendProxyAction('close_vote', { voteId });
      if (res && res.success) {
        fetchVoteHistory();
      }
    } catch (err) {
      console.error('[VotesTab] Error closing vote:', err);
    } finally {
      setActionInProgressVoteId(null);
    }
  }, [sendProxyAction, fetchVoteHistory, t]);

  // Auto-schedule management
  const updateScheduleRule = useCallback((ruleIdx, fieldOrPatch, val) => {
    const newRules = [...autoScheduleRules];
    const patch = typeof fieldOrPatch === 'object' && fieldOrPatch !== null
      ? fieldOrPatch
      : { [fieldOrPatch]: val };
    newRules[ruleIdx] = { ...newRules[ruleIdx], ...patch };
    const newVConfig = { ...vConfig, autoSchedule: newRules };
    const updated = { ...config, votingConfigJson: JSON.stringify(newVConfig) };
    queueAutoSave(updated, true);
  }, [autoScheduleRules, vConfig, config, queueAutoSave]);

  const addScheduleRule = useCallback(() => {
    const newRule = {
      id: `sched_${Date.now()}`,
      enabled: true,
      days: ['Четверг'],
      time: '12:00',
      templateIndex: 0,
      targetChannelId: activeVotesChannelId || (discordInfo?.channels?.[0]?.id || ''),
      durationHours: 24,
      lastRunDate: null
    };
    const newRules = [...autoScheduleRules, newRule];
    const newVConfig = { ...vConfig, autoSchedule: newRules };
    const updated = { ...config, votingConfigJson: JSON.stringify(newVConfig) };
    queueAutoSave(updated, true);
  }, [autoScheduleRules, activeVotesChannelId, discordInfo, vConfig, config, queueAutoSave]);

  const removeScheduleRule = useCallback((ruleIdx) => {
    const newRules = autoScheduleRules.filter((_, i) => i !== ruleIdx);
    const newVConfig = { ...vConfig, autoSchedule: newRules };
    const updated = { ...config, votingConfigJson: JSON.stringify(newVConfig) };
    queueAutoSave(updated, true);
  }, [autoScheduleRules, vConfig, config, queueAutoSave]);

  const activePreviewTemplate = wTemplates[selectedPreviewIndex] || wTemplates[0];
  const activeVotesCount = useMemo(() => {
    return voteHistory.filter(v => v.active).length;
  }, [voteHistory]);

  const daysOfWeek = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

  return (
    <>
      <form onSubmit={saveConfig} noValidate className="w-full space-y-6 animate-main-fade-in">
      {/* 1. Discord Panel Channel Status & Manager */}
      <div className="space-y-3">
        <DiscordPanelChannelBar
          title={t('clan_votes_panel_title', 'Панель голосования в Discord')}
          channelId={activeVotesChannelId}
          discordChannels={discordInfo?.channels || []}
          onPublishOrMove={handlePublishOrMoveVotes}
          onSync={fetchVoteHistory}
          activeDesc={t('clan_votes_panel_active_desc', 'Опрос публикуется в Discord канале. Участники клана могут голосовать прямо в Discord.')}
          promptText={t('clan_votes_panel_prompt', 'Выберите канал для публикации голосования. Вы также можете настроить срок действия и расписание автопубликации.')}
          icon={Vote}
          accentColor="blue"
        />

        {/* Duration selector directly under channel bar (settings panel only, hidden from Discord embed) */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-500 shrink-0" />
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {t('clan_vote_duration_label', 'Срок действия при публикации:')}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={publishDuration}
                onChange={e => setPublishDuration(e.target.value)}
                disabled={isReadOnly}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold cursor-pointer outline-none focus:ring-2 focus:ring-blue-500/30 text-xs shadow-2xs"
              >
                <option value="0">{t('clan_vote_dur_unlimited', 'Бессрочно (до ручного закрытия)')}</option>
                <option value="2">{t('clan_vote_dur_2h', '2 часа')}</option>
                <option value="6">{t('clan_vote_dur_6h', '6 часов')}</option>
                <option value="12">{t('clan_vote_dur_12h', '12 часов')}</option>
                <option value="24">{t('clan_vote_dur_24h', '24 часа (1 день)')}</option>
                <option value="48">{t('clan_vote_dur_48h', '48 часов (2 дня)')}</option>
                <option value="72">{t('clan_vote_dur_72h', '3 дня (72 ч)')}</option>
                <option value="168">{t('clan_vote_dur_168h', '7 дней (1 неделя)')}</option>
                <option value="custom_msk">{t('clan_vote_dur_custom_msk', 'Указать день и время (МСК)')}</option>
              </select>
            </div>
          </div>

          {publishDuration === 'custom_msk' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {t('clan_vote_end_day_label', 'День окончания')}
                </label>
                <select
                  value={publishEndDay}
                  onChange={e => setPublishEndDay(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-medium cursor-pointer outline-none focus:ring-2 focus:ring-blue-500/30 text-xs"
                >
                  <option value="Понедельник">{t('clan_monday', 'Понедельник')}</option>
                  <option value="Вторник">{t('clan_tuesday', 'Вторник')}</option>
                  <option value="Среда">{t('clan_wednesday', 'Среда')}</option>
                  <option value="Четверг">{t('clan_thursday', 'Четверг')}</option>
                  <option value="Пятница">{t('clan_friday', 'Пятница')}</option>
                  <option value="Суббота">{t('clan_saturday', 'Суббота')}</option>
                  <option value="Воскресенье">{t('clan_sunday', 'Воскресенье')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {t('clan_vote_end_time_label', 'Время окончания (МСК)')}
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={publishEndTime}
                  onChange={e => setPublishEndTime(e.target.value)}
                  placeholder="18:00"
                  className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-medium outline-none focus:ring-2 focus:ring-blue-500/30 text-xs"
                />
              </div>
              {(() => {
                const endUnix = computeNextMskTimestamp(publishEndDay, publishEndTime);
                if (!endUnix) return null;
                return (
                  <div className="sm:col-span-2 text-[11px] text-blue-600 dark:text-blue-400 font-medium">
                    {t('clan_vote_end_preview', 'Закроется: {{date}} ({{rel}})', {
                      date: formatDiscordTimestamp(endUnix, 'f'),
                      rel: formatDiscordTimestamp(endUnix, 'R')
                    })}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {/* 2. Sub-Tabs Navigation */}
      <div className="flex items-center gap-2 p-1.5 bg-slate-100 dark:bg-slate-850/80 rounded-2xl border border-slate-200/80 dark:border-slate-800 shrink-0 flex-wrap">
        <button
          type="button"
          onClick={() => setActiveSubTab('templates')}
          className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
            activeSubTab === 'templates'
              ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm border-slate-200/80 dark:border-slate-700'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <span>{t('clan_vote_sub_templates', 'Шаблоны')} ({wTemplates.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('history')}
          className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
            activeSubTab === 'history'
              ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-sm border-slate-200/80 dark:border-slate-700'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <History className="w-4 h-4 shrink-0" />
          <span>{t('clan_vote_sub_history', 'История')}</span>
          {activeVotesCount > 0 && (
            <span className="px-1.5 py-0.2 text-[10px] font-bold rounded-full bg-emerald-500 text-white">
              {activeVotesCount} {t('clan_vote_active_short', 'акт.')}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('schedule')}
          className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
            activeSubTab === 'schedule'
              ? 'bg-white dark:bg-slate-800 text-purple-600 dark:text-purple-400 shadow-sm border-slate-200/80 dark:border-slate-700'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Calendar className="w-4 h-4 shrink-0" />
          <span>{t('clan_vote_sub_schedule', 'Авторасписание')}</span>
          {autoScheduleRules.filter(r => r.enabled !== false).length > 0 && (
            <span className="px-1.5 py-0.2 text-[10px] font-bold rounded-full bg-purple-500 text-white">
              {autoScheduleRules.filter(r => r.enabled !== false).length}
            </span>
          )}
        </button>

        {wTemplates.length > 1 && (
          <button
            type="button"
            onClick={() => setActiveSubTab('compare')}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
              activeSubTab === 'compare'
                ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm border-slate-200/80 dark:border-slate-700'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ArrowLeftRight className="w-4 h-4 shrink-0" />
            <span>{t('clan_vote_sub_compare', 'Сравнить')}</span>
          </button>
        )}
      </div>

      {/* 3. SUB-TAB: TEMPLATES (EDITOR) */}
      {activeSubTab === 'templates' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('clan_votes_desc', 'Быстрый визуальный конструктор голосований для клана с предпросмотром в реальном времени')}
            </p>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={addTemplate}
              className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('clan_auto_64', 'Добавить шаблон')}</span>
            </button>
          </div>

          {wTemplates.length === 0 ? (
            <div className="py-12 text-center bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
              <Vote className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
              <div className="font-semibold text-sm text-slate-700 dark:text-slate-300">
                {t('clan_vote_no_templates', 'Шаблоны еще не добавлены')}
              </div>
              <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1 mb-4">
                {t('clan_vote_no_templates_desc', 'Создайте готовые шаблоны для четверга, понедельника или других дней, чтобы запускать опросы в один клик.')}
              </p>
              <button
                type="button"
                disabled={isReadOnly}
                onClick={addTemplate}
                className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{t('clan_auto_64', 'Добавить шаблон сервера')}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Template Select Dropdown */}
              {wTemplates.length > 1 && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 shrink-0">
                    {t('clan_vote_select_preview_target', 'Редактируемый шаблон:')}
                  </label>
                  <select
                    value={selectedPreviewIndex}
                    onChange={e => setSelectedPreviewIndex(Number(e.target.value))}
                    className="w-full max-w-md px-3.5 py-2 text-xs font-semibold rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white cursor-pointer shadow-2xs"
                  >
                    {wTemplates.map((tpl, i) => (
                      <option key={i} value={i}>
                        {t('clan_vote_template_title', 'Шаблон')} #{i + 1}: {tpl.name || t('clan_vote_untitled', 'Без названия')} ({translateDay(tpl.day, t)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-col xl:flex-row gap-6 items-start">
                <div className="w-full flex-1 min-w-0 space-y-4">
                  {activePreviewTemplate && (
                    <VoteTemplateCard
                      tpl={activePreviewTemplate}
                      index={selectedPreviewIndex}
                      t={t}
                      onUpdate={updateTemplate}
                      onRemove={removeTemplate}
                      onSelectForPreview={setSelectedPreviewIndex}
                      isSelectedForPreview={true}
                      effectiveGuildId={effectiveGuildId}
                      sendProxyAction={sendProxyAction}
                      isReadOnly={isReadOnly}
                    />
                  )}
                </div>

                {!(isFullScreenWindow && showDiscordLivePreview) && (
                  <div className="w-full flex-1 min-w-0">
                    <div className="sticky top-4">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                        {t('clan_vote_live_embed_title', 'Как это выглядит в Discord канале:')}
                      </h4>
                      <LiveDiscordVoteEmbed
                        template={activePreviewTemplate}
                        clanName={config?.clanName}
                        t={t}
                        onToggleAnonymous={() => !isReadOnly && updateTemplate(selectedPreviewIndex, 'isAnonymous', activePreviewTemplate.isAnonymous !== true, true)}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. SUB-TAB: HISTORY */}
      {activeSubTab === 'history' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-500" />
                <span>{t('clan_vote_history_title', 'История и результаты голосований')}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('clan_vote_history_desc', 'Просматривайте активные опросы, результаты явки и списки проголосовавших участников')}
              </p>
            </div>
            <button
              type="button"
              onClick={fetchVoteHistory}
              disabled={loadingHistory}
              className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
              <span>{t('common_refresh', 'Обновить')}</span>
            </button>
          </div>

          {historyNotice && (
            <div className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
              historyNotice.type === 'warn'
                ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200'
                : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
            }`}>
              <div className="flex items-center gap-2">
                {historyNotice.type === 'warn' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
                <span>{historyNotice.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setHistoryNotice(null)}
                className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {loadingHistory && voteHistory.length === 0 ? (
            <div className="space-y-3 py-2">
              <LoadingStatusBadge text={t('clan_vote_history_loading', 'Загрузка истории голосований...')} />
              <SkeletonCard lines={3} hasFooter />
              <SkeletonCard lines={3} hasFooter />
            </div>
          ) : voteHistory.length === 0 ? (
            <div className="py-12 text-center bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
              <Vote className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
              <div className="font-semibold text-sm text-slate-700 dark:text-slate-300">
                {t('clan_vote_history_empty', 'История голосований пуста')}
              </div>
              <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1 mb-4">
                {t('clan_vote_history_empty_desc', 'Опубликуйте опрос в Discord, чтобы отслеживать явку и результаты голосования здесь.')}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {voteHistory.map((vote) => {
                const isActionLoading = actionInProgressVoteId === vote.id;
                const channel = (discordInfo?.channels || []).find(c => c.id === vote.channelId);

                return (
                  <div
                    key={vote.id}
                    className={`p-5 rounded-2xl border transition-colors ${
                      vote.active
                        ? 'bg-emerald-50/20 dark:bg-emerald-950/15 border-emerald-500/40 shadow-xs'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {vote.title || t('clan_vote_poll_fallback', 'Опрос')}
                        </span>

                        {vote.active ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            {t('clan_vote_status_active', 'Активно')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                            {t('clan_vote_status_finished', 'Завершено')}
                          </span>
                        )}

                        {vote.isAnonymous && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
                            <Lock className="w-3 h-3" />
                            {t('clan_vote_badge_anon', 'Анонимный')}
                          </span>
                        )}

                        <span className="text-xs text-slate-400">
                          {new Date(vote.createdAt).toLocaleString()}
                        </span>
                        {channel && (
                          <span className="text-xs font-mono text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                            #{channel.name}
                          </span>
                        )}
                        {vote.active && vote.expiresAt && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/40">
                            <Clock className="w-3 h-3" />
                            {t('clan_vote_history_closes_at', 'Закроется: {{date}}', {
                              date: new Date(vote.expiresAt).toLocaleString()
                            })}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                        {vote.messageId && (
                          <button
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => setEditingVote(vote)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800/40 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{t('clan_vote_edit_btn', 'Изменить')}</span>
                          </button>
                        )}

                        {vote.active && (
                          <button
                            type="button"
                            disabled={isActionLoading || isReadOnly}
                            onClick={() => handleCloseVote(vote.id)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/40 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {isActionLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <X className="w-3.5 h-3.5" />
                            )}
                            <span>{t('clan_vote_close_early', 'Завершить досрочно')}</span>
                          </button>
                        )}

                        {vote.messageId && vote.channelId && effectiveGuildId && (
                          <button
                            type="button"
                            onClick={() => {
                              const discordUrl = `https://discord.com/channels/${encodeURIComponent(effectiveGuildId)}/${encodeURIComponent(vote.channelId)}/${encodeURIComponent(vote.messageId)}`;
                              if (window.electronAPI?.shell?.openExternal) {
                                window.electronAPI.shell.openExternal(discordUrl);
                              } else {
                                window.open(discordUrl, '_blank', 'noopener,noreferrer');
                              }
                            }}
                            className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Discord</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Results Progress Bars */}
                    <div className="mt-4 space-y-3">
                      <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                        <span>{t('clan_vote_total_votes', 'Всего голосов')}: {vote.totalVotes || 0}</span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {(vote.options || []).map((opt) => (
                          <div
                            key={opt.id}
                            className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-2"
                          >
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span className="text-slate-800 dark:text-slate-200">{opt.label}</span>
                              <span className="text-slate-600 dark:text-slate-400">
                                {opt.votesCount} ({opt.percentage}%)
                              </span>
                            </div>

                            {/* Progress bar */}
                            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                              <div
                                className="h-full bg-blue-500 rounded-full transition-[width] duration-300"
                                style={{ width: `${opt.percentage}%` }}
                              />
                            </div>

                            {/* Voter avatars & names (if non-anonymous) */}
                            {!vote.isAnonymous && opt.voters && opt.voters.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {opt.voters.map((u, ui) => (
                                  <span
                                    key={ui}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-white dark:bg-slate-750 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700"
                                  >
                                    {u.avatar ? (
                                      <img src={u.avatar} alt="" className="w-3.5 h-3.5 rounded-full" />
                                    ) : (
                                      <span className="w-3.5 h-3.5 rounded-full bg-blue-500/20 text-blue-500 flex items-center justify-center text-[9px] font-bold">
                                        @
                                      </span>
                                    )}
                                    <span className="truncate max-w-[110px]">{u.username}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 5. SUB-TAB: AUTO-SCHEDULE */}
      {activeSubTab === 'schedule' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-purple-500" />
                <span>{t('clan_vote_sched_title', 'Авторасписание периодической публикации')}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('clan_vote_sched_desc', 'Настройте точное время и дни недели (МСК) для автоматической публикации опросов на вайп или новости')}
              </p>
            </div>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={addScheduleRule}
              className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-purple-600 hover:bg-purple-700 text-white transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('clan_vote_sched_add_btn', 'Добавить правило')}</span>
            </button>
          </div>

          {autoScheduleRules.length === 0 ? (
            <div className="py-12 text-center bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
              <Calendar className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
              <div className="font-semibold text-sm text-slate-700 dark:text-slate-300">
                {t('clan_vote_sched_empty', 'Авторасписание еще не настроено')}
              </div>
              <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1 mb-4">
                {t('clan_vote_sched_empty_desc', 'Добавьте правила, например: публикация шаблона по четвергам в 10:00 и понедельникам в 12:00.')}
              </p>
              <button
                type="button"
                disabled={isReadOnly}
                onClick={addScheduleRule}
                className="px-4 py-2 text-xs font-semibold bg-purple-600 hover:bg-purple-700 text-white rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{t('clan_vote_sched_create_first', 'Создать первое правило')}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {autoScheduleRules.map((rule, rIdx) => {
                const isEnabled = rule.enabled !== false;
                const selectedDays = Array.isArray(rule.days) ? rule.days : [];

                return (
                  <div
                    key={rule.id || rIdx}
                    className={`p-5 rounded-2xl border transition-colors ${
                      isEnabled
                        ? 'bg-white dark:bg-slate-900 border-purple-200/80 dark:border-purple-900/40 shadow-xs'
                        : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 opacity-70'
                    }`}
                  >
                    <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 font-bold text-xs flex items-center justify-center">
                          {rIdx + 1}
                        </span>
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {t('clan_vote_sched_rule_num', 'Правило #{{num}}', { num: rIdx + 1 })}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-500 font-medium">
                            {isEnabled ? t('clan_vote_status_active', 'Активно') : t('clan_vote_sched_disabled', 'Выключено')}
                          </span>
                          <ToggleSwitch
                            checked={isEnabled}
                            onChange={() => !isReadOnly && updateScheduleRule(rIdx, 'enabled', !isEnabled)}
                          />
                        </div>

                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => removeScheduleRule(rIdx)}
                          className="text-red-500 hover:text-red-700 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer disabled:opacity-40"
                          title={t('clan_vote_sched_delete_rule', 'Удалить правило')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {/* Days of week chips */}
                      <div className="md:col-span-2 lg:col-span-3">
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                          {t('clan_vote_sched_days_label', 'Дни публикации:')}
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {daysOfWeek.map((day) => {
                            const isSelected = selectedDays.includes(day);
                            return (
                              <button
                                key={day}
                                type="button"
                                disabled={isReadOnly}
                                onClick={() => {
                                  if (isReadOnly) return;
                                  const updated = isSelected
                                    ? selectedDays.filter(d => d !== day)
                                    : [...selectedDays, day];
                                  updateScheduleRule(rIdx, 'days', updated);
                                }}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200'
                                }`}
                              >
                                {translateDay(day, t)}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Time (MSK) */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          {t('clan_vote_sched_time_label', 'Время публикации (МСК):')}
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={rule.time || '10:00'}
                          onChange={e => updateScheduleRule(rIdx, 'time', e.target.value)}
                          placeholder="10:00"
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white font-medium outline-none focus:ring-2 focus:ring-purple-500/30"
                        />
                      </div>

                      {/* Template Selector */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          {t('clan_vote_sched_tpl_label', 'Шаблон для публикации:')}
                        </label>
                        <select
                          disabled={isReadOnly}
                          value={rule.templateIndex || 0}
                          onChange={e => updateScheduleRule(rIdx, 'templateIndex', Number(e.target.value))}
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white font-medium cursor-pointer outline-none focus:ring-2 focus:ring-purple-500/30"
                        >
                          {wTemplates.map((tpl, ti) => (
                            <option key={ti} value={ti}>
                              {t('clan_vote_template_title', 'Шаблон')} #{ti + 1}: {tpl.name || t('clan_vote_untitled', 'Без названия')}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Target Channel */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          {t('clan_vote_sched_channel_label', 'Канал Discord:')}
                        </label>
                        <select
                          disabled={isReadOnly}
                          value={rule.targetChannelId || activeVotesChannelId}
                          onChange={e => updateScheduleRule(rIdx, 'targetChannelId', e.target.value)}
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white font-medium cursor-pointer outline-none focus:ring-2 focus:ring-purple-500/30"
                        >
                          <option value="">{t('clan_vote_sched_default_channel', '-- Канал по умолчанию --')}</option>
                          {(discordInfo?.channels || []).filter(c => c.type === 0).map(ch => (
                            <option key={ch.id} value={ch.id}>
                              # {ch.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Auto-Close Duration */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          {t('clan_vote_sched_duration_label', 'Срок действия (Автозавершение):')}
                        </label>
                        <select
                          disabled={isReadOnly}
                          value={rule.expireMode === 'msk_schedule' ? 'custom_msk' : String(rule.durationHours !== undefined ? rule.durationHours : 24)}
                          onChange={e => {
                            const v = e.target.value;
                            if (v === 'custom_msk') {
                              updateScheduleRule(rIdx, {
                                expireMode: 'msk_schedule',
                                expireDay: rule.expireDay || 'Четверг',
                                expireTime: rule.expireTime || '18:00'
                              });
                            } else {
                              updateScheduleRule(rIdx, {
                                expireMode: null,
                                durationHours: Number(v)
                              });
                            }
                          }}
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white font-medium cursor-pointer outline-none focus:ring-2 focus:ring-purple-500/30"
                        >
                          <option value="0">{t('clan_vote_dur_unlimited', 'Бессрочно (до ручного закрытия)')}</option>
                          <option value="2">{t('clan_vote_dur_2h', '2 часа')}</option>
                          <option value="6">{t('clan_vote_dur_6h', '6 часов')}</option>
                          <option value="12">{t('clan_vote_dur_12h', '12 часов')}</option>
                          <option value="24">{t('clan_vote_dur_24h', '24 часа (1 день)')}</option>
                          <option value="48">{t('clan_vote_dur_48h', '48 часов (2 дня)')}</option>
                          <option value="72">{t('clan_vote_dur_72h_short', '3 дня')}</option>
                          <option value="168">{t('clan_vote_dur_168h_short', '7 дней')}</option>
                          <option value="custom_msk">{t('clan_vote_dur_custom_msk', 'Указать день и время (МСК)')}</option>
                        </select>
                      </div>

                      {rule.expireMode === 'msk_schedule' && (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                              {t('clan_vote_end_day_label', 'День окончания')}
                            </label>
                            <select
                              disabled={isReadOnly}
                              value={rule.expireDay || 'Четверг'}
                              onChange={e => updateScheduleRule(rIdx, 'expireDay', e.target.value)}
                              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white font-medium cursor-pointer outline-none focus:ring-2 focus:ring-purple-500/30"
                            >
                              {daysOfWeek.map(d => (
                                <option key={d} value={d}>{translateDay(d, t)}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                              {t('clan_vote_end_time_label', 'Время окончания (МСК)')}
                            </label>
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={rule.expireTime || '18:00'}
                              onChange={e => updateScheduleRule(rIdx, 'expireTime', e.target.value)}
                              placeholder="18:00"
                              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white font-medium outline-none focus:ring-2 focus:ring-purple-500/30"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 6. SUB-TAB: COMPARE */}
      {activeSubTab === 'compare' && wTemplates.length > 1 && (
        <TemplateComparator templates={wTemplates} t={t} />
      )}
      </form>

      {editingVote && (
        <EditPublishedVoteModal
          vote={editingVote}
          t={t}
          onClose={() => setEditingVote(null)}
          onSave={handleSaveEditedVote}
          effectiveGuildId={effectiveGuildId}
          sendProxyAction={sendProxyAction}
          isReadOnly={isReadOnly}
        />
      )}
    </>
  );
}
