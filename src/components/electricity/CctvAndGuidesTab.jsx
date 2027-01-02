import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Search,
  X,
  Copy,
  Check,
  PlayCircle,
  ExternalLink,
  AlertTriangle,
  Image as ImageIcon,
  Zap,
  Camera,
} from 'lucide-react';
import {
  MONUMENT_CCTV_CAMERAS,
  SEISMIC_VIBRATION_TIERS,
  USEFUL_VIDEO_GUIDES,
} from '../../data/rustCctvAndGuides';
import { getLocalizedText } from '../../utils/schemeCalculator';
import { useNotification } from '../../contexts/NotificationContext';
import RustItemIcon from '../RustItemIcon';
import cctvPreviewImg from '../../assets/rust/preview-cctv-tutorial.jpg';
import seismicPreviewImg from '../../assets/rust/preview-seismic-levels.jpg';

const TIER_STYLES = {
  emerald: {
    card: 'bg-emerald-500/8 border-emerald-500/30',
    badge: 'bg-emerald-500 text-white',
    text: 'text-emerald-700 dark:text-emerald-300',
  },
  amber: {
    card: 'bg-amber-500/8 border-amber-500/30',
    badge: 'bg-amber-500 text-slate-950',
    text: 'text-amber-700 dark:text-amber-300',
  },
  red: {
    card: 'bg-red-500/8 border-red-500/30',
    badge: 'bg-red-500 text-white',
    text: 'text-red-700 dark:text-red-300',
  },
};

export function SeismicLevelsPanel({ compact = false, onOpenPreview }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || 'ru';

  return (
    <div className={`bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 ${compact ? 'p-3.5' : 'p-4 sm:p-5'} space-y-3.5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className={`${compact ? 'w-8 h-8' : 'w-10 h-10'} rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center shrink-0`}>
            <RustItemIcon shortname="electric.seismicsensor" className={compact ? 'w-5 h-5' : 'w-7 h-7'} />
          </div>
          <div>
            <h3 className={`${compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'} font-bold text-slate-900 dark:text-slate-100`}>
              {t('elec_seismic_title', 'Сейсмодатчик — уровни вибрации (1 / 2 / 3 rW)')}
            </h3>
            {!compact && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('elec_seismic_subtitle', 'Выходной сигнал датчика позволяет отличить гранаты от рейда сачелями, ракетами или C4.')}
              </p>
            )}
          </div>
        </div>

        {onOpenPreview && (
          <button
            type="button"
            onClick={onOpenPreview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-orange-400 dark:hover:border-orange-500 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5 text-orange-500" />
            <span>{t('elec_seismic_open_preview', 'Открыть шпаргалку')}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5">
        {SEISMIC_VIBRATION_TIERS.map((tier) => {
          const styles = TIER_STYLES[tier.color] || TIER_STYLES.emerald;
          return (
            <div
              key={tier.level}
              className={`rounded-xl border p-3 flex flex-col md:flex-row md:items-center gap-3 ${styles.card}`}
            >
              <div className="flex items-center gap-2.5 md:w-56 shrink-0">
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono font-black text-sm shadow-xs ${styles.badge}`}>
                  <Zap className="w-3.5 h-3.5" />
                  {tier.powerRw} rW
                </span>
                <div className="min-w-0">
                  <div className={`text-xs font-black ${styles.text}`}>
                    {getLocalizedText(tier.label, lang)}
                  </div>
                  {!compact && (
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5 line-clamp-2">
                      {getLocalizedText(tier.hint, lang)}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 flex-1">
                {tier.items.map((item) => (
                  <div
                    key={item.shortname}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 text-xs font-semibold text-slate-800 dark:text-slate-100"
                    title={item.shortname}
                  >
                    <RustItemIcon shortname={item.shortname} className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
                    <span>{getLocalizedText(item.label, lang)}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function CctvAndGuidesTab() {
  const { t, i18n } = useTranslation();
  const { addNotification } = useNotification();
  const lang = i18n.language || 'ru';

  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [lightbox, setLightbox] = useState(null); // { src, title }
  const [failedThumbs, setFailedThumbs] = useState({});

  const filteredMonuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return MONUMENT_CCTV_CAMERAS;
    return MONUMENT_CCTV_CAMERAS.filter((m) => {
      const names = [m.name.ru, m.name.ua, m.name.en].join(' ').toLowerCase();
      if (names.includes(q)) return true;
      return m.codes.some((c) => c.toLowerCase().includes(q));
    });
  }, [searchQuery]);

  const totalCodesCount = useMemo(
    () => MONUMENT_CCTV_CAMERAS.reduce((sum, m) => sum + m.codes.length, 0),
    []
  );

  const handleCopy = async (text, key, toastMessage) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1600);
      addNotification(toastMessage, 'success', 2500);
    } catch {
      addNotification(t('elec_cctv_copy_err', 'Не удалось скопировать в буфер обмена'), 'error', 2500);
    }
  };

  const handleOpenExternal = (rawUrl) => {
    if (!rawUrl || typeof rawUrl !== 'string') return;
    if (window.electronAPI?.shell?.openExternal) {
      window.electronAPI.shell.openExternal(rawUrl);
    } else {
      window.open(rawUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className="space-y-6">
      {/* SECTION 1: CCTV Monument Camera Codes */}
      <div className="space-y-4">
        {/* Featured Tutorial Banner */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          <button
            type="button"
            onClick={() =>
              setLightbox({
                src: cctvPreviewImg,
                title: t('elec_cctv_preview_title', 'Компьютерная станция и камеры CCTV в Rust'),
              })
            }
            className="lg:col-span-5 relative group overflow-hidden bg-slate-900 min-h-[180px] cursor-pointer text-left"
          >
            <img
              src={cctvPreviewImg}
              alt="Rust Security Camera Tutorial"
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
            <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950/85 border border-slate-700 text-[11px] font-bold text-white">
              <ImageIcon className="w-3.5 h-3.5 text-orange-400" />
              {t('elec_cctv_zoom_preview', 'Увеличить превью')}
            </span>
          </button>

          <div className="lg:col-span-7 p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/25 flex items-center justify-center shrink-0">
                  <RustItemIcon shortname="computerstation" fallbackIcon={Camera} className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100">
                    {t('elec_cctv_title', 'Коды камер CCTV монументов')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('elec_cctv_subtitle', '{{count}} кодов для {{monuments}} локаций — клик по коду копирует его в буфер.', {
                      count: totalCodesCount,
                      monuments: MONUMENT_CCTV_CAMERAS.length,
                    })}
                  </p>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t(
                  'elec_cctv_howto',
                  'Сядьте за Компьютерную станцию (Computer Station), введите нужный код камеры в поле идентификатора и нажмите «Add». Коды работают без электричества — это встроенные камеры монументов.'
                )}
              </p>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('elec_cctv_search_ph', 'Поиск по монументу или коду камеры (например, OILRIG2HELI)...')}
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/35 focus:border-orange-500 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Clear"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Monument Cards Grid */}
        {filteredMonuments.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('elec_cctv_empty', 'По вашему запросу камеры не найдены.')}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredMonuments.map((monument) => {
              const allKey = `all:${monument.id}`;
              const allText = monument.codes.join(', ');
              const q = searchQuery.trim().toLowerCase();

              return (
                <div
                  key={monument.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 overflow-hidden flex flex-col"
                >
                  {/* Monument Banner Preview */}
                  <div className="relative h-32 bg-slate-900 overflow-hidden">
                    <img
                      src={monument.preview}
                      alt={getLocalizedText(monument.name, lang)}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
                    <div className="absolute inset-x-3 bottom-2.5 flex items-end justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <RustItemIcon shortname="cctv.camera" className="w-6 h-6 shrink-0" />
                        <div className="min-w-0">
                          <h4 className="text-sm sm:text-base font-black text-white truncate">
                            {getLocalizedText(monument.name, lang)}
                          </h4>
                          <span className="text-[10px] font-mono font-bold text-slate-300">
                            {monument.codes.length} {t('elec_cctv_cameras_unit', 'камер')}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            allText,
                            allKey,
                            t('elec_cctv_copied_all', 'Все коды ({{name}}) скопированы', {
                              name: getLocalizedText(monument.name, lang),
                            })
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                      >
                        {copiedId === allKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{t('elec_cctv_copy_all', 'Копировать все')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Clickable Code Chips */}
                  <div className="p-3.5 flex flex-wrap gap-2">
                    {monument.codes.map((code) => {
                      const chipKey = `${monument.id}:${code}`;
                      const isCopied = copiedId === chipKey;
                      const isMatch = q && code.toLowerCase().includes(q);
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() =>
                            handleCopy(
                              code,
                              chipKey,
                              t('elec_cctv_copied_one', 'Код {{code}} скопирован', { code })
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-mono font-bold transition-colors cursor-pointer ${
                            isCopied
                              ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                              : isMatch
                                ? 'bg-orange-500/15 border-orange-500 text-orange-700 dark:text-orange-300'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-orange-400 dark:hover:border-orange-500'
                          }`}
                        >
                          <span>{code}</span>
                          {isCopied ? (
                            <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                          ) : (
                            <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2: Seismic Sensor Vibration Tiers (1 / 2 / 3 rW) */}
      <SeismicLevelsPanel
        onOpenPreview={() =>
          setLightbox({
            src: seismicPreviewImg,
            title: t('elec_seismic_preview_title', 'Шпаргалка уровней вибрации сейсмодатчика (1 / 2 / 3 rW)'),
          })
        }
      />

      {/* SECTION 3: Useful Video Guides */}
      <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/25 flex items-center justify-center shrink-0">
            <RustItemIcon shortname="wiretool" fallbackIcon={PlayCircle} className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              {t('elec_guides_title', 'Полезные видео-гайды (Rust)')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('elec_guides_subtitle', 'Проверенные ролики по автоплавке, основам электричества и системе шкафов.')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {USEFUL_VIDEO_GUIDES.map((guide) => {
            const thumbFailed = Boolean(failedThumbs[guide.id]);
            return (
              <button
                key={guide.id}
                type="button"
                onClick={() => handleOpenExternal(guide.url)}
                className="group text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden hover:border-orange-400 dark:hover:border-orange-500 transition-colors cursor-pointer flex flex-col"
              >
                <div className="relative aspect-video bg-slate-900 overflow-hidden">
                  {!thumbFailed ? (
                    <img
                      src={guide.thumbnailUrl}
                      alt={getLocalizedText(guide.title, lang)}
                      loading="lazy"
                      onError={() => setFailedThumbs((prev) => ({ ...prev, [guide.id]: true }))}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-slate-800">
                      <RustItemIcon shortname={guide.rustIcon} className="w-16 h-16" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />
                  <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/85 border border-slate-700 text-[11px] font-bold text-white">
                    <RustItemIcon shortname={guide.rustIcon} className="w-4 h-4" />
                    <span>{getLocalizedText(guide.tag, lang)}</span>
                  </span>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="w-12 h-12 rounded-full bg-red-600/95 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                      <PlayCircle className="w-7 h-7" />
                    </span>
                  </div>
                </div>

                <div className="p-3.5 space-y-2 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {getLocalizedText(guide.title, lang)}
                    </h4>
                    <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-orange-500 shrink-0 mt-0.5" />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed flex-1">
                    {getLocalizedText(guide.description, lang)}
                  </p>
                  {guide.outdatedNote && (
                    <div className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                      <span>{getLocalizedText(guide.outdatedNote, lang)}</span>
                    </div>
                  )}
                  <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {guide.author}
                    </span>
                    <span className="font-mono text-slate-400 truncate max-w-[180px]">
                      {guide.url}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Shared Lightbox Modal for CCTV / Seismic Preview Images */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-5xl w-full bg-slate-950 rounded-2xl border border-slate-700 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <span className="text-sm font-bold text-slate-100">{lightbox.title}</span>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 max-h-[82vh] overflow-auto flex items-center justify-center">
              <img src={lightbox.src} alt={lightbox.title} className="max-w-full h-auto rounded-lg" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
