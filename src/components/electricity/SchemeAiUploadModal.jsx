import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  Upload,
  Sparkles,
  ImagePlus,
  Loader2,
  AlertCircle,
  Save,
  UploadCloud,
  RotateCcw,
  Cpu,
} from 'lucide-react';
import { analyzeSchemeImage } from '../../services/schemesService';
import { getLocalizedText } from '../../utils/schemeCalculator';
import SchemeCanvas from './SchemeCanvas';

const MAX_DIMENSION = 1600;
const MAX_DECODED_BYTES = 4.5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function formatCountPill(t, key, fallback, count) {
  const txt = t(key, fallback, { count });
  if (/\{\{/.test(txt)) return `${fallback}: ${count}`;
  if (txt.includes(String(count))) return txt;
  return `${txt}: ${count}`;
}

function formatCompressedInfo(t, width, height, sizeKb) {
  const txt = t('elec_schemes_ai_compressed_info', 'Сжато', {
    width,
    height,
    kb: sizeKb,
    sizeKb,
    size: sizeKb,
  });
  if (/\{\{/.test(txt) || !txt.includes(String(width))) {
    const base = /\{\{/.test(txt) ? 'Сжато' : txt;
    return `${base}: ${width}×${height} (${sizeKb} KB)`;
  }
  return txt;
}

function formatProviderBadge(t, providerName) {
  const txt = t('elec_schemes_ai_provider_used', 'Провайдер', {
    provider: providerName,
    name: providerName,
  });
  if (/\{\{/.test(txt) || !txt.includes(providerName)) {
    const base = /\{\{/.test(txt) ? 'Провайдер' : txt;
    return `${base}: ${providerName}`;
  }
  return txt;
}

/**
 * Loads an image File/Blob, scales to <= 1600px on the longest edge,
 * and compresses via Canvas to WebP (with JPEG fallback) under 4.5 MB.
 */
async function compressImageFile(file) {
  if (!file || typeof file.type !== 'string') {
    throw new Error('INVALID_FILE');
  }
  const lowerType = file.type.toLowerCase();
  if (!ALLOWED_TYPES.has(lowerType) && !lowerType.startsWith('image/')) {
    throw new Error('INVALID_FILE');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('INVALID_FILE'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('INVALID_FILE');
    }

    const encodeAt = (maxDim, quality) => {
      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      const targetW = Math.max(1, Math.round(srcW * scale));
      const targetH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('CANVAS_UNAVAILABLE');
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);

      let dataUrl = canvas.toDataURL('image/webp', quality);
      let mimeType = 'image/webp';

      if (!dataUrl.startsWith('data:image/webp;base64,')) {
        dataUrl = canvas.toDataURL('image/jpeg', quality);
        mimeType = 'image/jpeg';
      }

      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
      const approxBytes = Math.ceil((base64.length * 3) / 4);

      return {
        dataUrl,
        base64,
        mimeType,
        width: targetW,
        height: targetH,
        bytes: approxBytes,
        sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
      };
    };

    const attempts = [
      [MAX_DIMENSION, 0.84],
      [MAX_DIMENSION, 0.72],
      [1360, 0.65],
      [1120, 0.58],
    ];

    let result = encodeAt(attempts[0][0], attempts[0][1]);
    for (let i = 1; i < attempts.length && result.bytes > MAX_DECODED_BYTES; i += 1) {
      result = encodeAt(attempts[i][0], attempts[i][1]);
    }

    if (!result.base64) {
      throw new Error('INVALID_FILE');
    }

    return result;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function SchemeAiUploadModal({
  isOpen,
  onClose,
  onSaveScheme,
  onPublishScheme,
  isAdminMode = false,
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || 'ru';
  const fileInputRef = useRef(null);

  const [imageData, setImageData] = useState(null);
  const [hint, setHint] = useState('');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resultData, setResultData] = useState(null);

  const resetAll = useCallback(() => {
    setImageData(null);
    setHint('');
    setIsDraggingOver(false);
    setIsAnalyzing(false);
    setIsPublishing(false);
    setErrorMsg('');
    setResultData(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const handleClose = useCallback(() => {
    if (isAnalyzing || isPublishing) return;
    resetAll();
    onClose();
  }, [isAnalyzing, isPublishing, resetAll, onClose]);

  const handleIncomingFile = useCallback(
    async (file) => {
      if (!file) return;
      setErrorMsg('');
      setResultData(null);
      try {
        const compressed = await compressImageFile(file);
        setImageData(compressed);
      } catch {
        setErrorMsg(
          t('elec_schemes_ai_err_invalid_file', 'Поддерживаются только изображения PNG, JPEG или WebP.')
        );
      }
    },
    [t]
  );

  // Global Ctrl+V clipboard paste listener while modal is open
  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items || items.length === 0) return;

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item && item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleIncomingFile(file);
            return;
          }
        }
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };

    window.addEventListener('paste', handlePaste);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('paste', handlePaste);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, handleIncomingFile, handleClose]);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      handleIncomingFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleIncomingFile(file);
    }
  };

  const handleAnalyze = async () => {
    if (!imageData || isAnalyzing) return;
    setIsAnalyzing(true);
    setErrorMsg('');

    try {
      const res = await analyzeSchemeImage({
        imageBase64: imageData.base64,
        mimeType: imageData.mimeType,
        hint,
        lang,
      });

      if (!res.success || !res.scheme) {
        if (res.code === 'NO_AI_KEYS') {
          setErrorMsg(
            t('elec_schemes_ai_err_no_keys', 'ИИ-провайдеры не настроены на сервере.')
          );
        } else if (res.code === 'RATE_LIMIT') {
          setErrorMsg(
            t(
              'elec_schemes_ai_err_rate_limit',
              'Слишком много запросов (лимит 5 в минуту). Подождите немного и попробуйте снова.'
            )
          );
        } else {
          setErrorMsg(
            res.error ||
              t('elec_schemes_ai_err_generic', 'Не удалось распознать схему по изображению.')
          );
        }
        return;
      }

      setResultData({
        scheme: res.scheme,
        providerName: res.providerName || res.provider || 'Vision AI',
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSave = () => {
    if (!resultData?.scheme) return;
    onSaveScheme(resultData.scheme);
    resetAll();
    onClose();
  };

  const handlePublish = async () => {
    if (!resultData?.scheme || !onPublishScheme || isPublishing) return;
    setIsPublishing(true);
    setErrorMsg('');
    try {
      const ok = await onPublishScheme(resultData.scheme);
      if (ok) {
        resetAll();
        onClose();
      }
    } finally {
      setIsPublishing(false);
    }
  };

  const recognizedScheme = resultData?.scheme || null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 w-full max-w-3xl max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/50 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-500 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 truncate">
                {t('elec_schemes_ai_modal_title', 'Распознавание схемы по фото (ИИ)')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {t(
                  'elec_schemes_ai_modal_subtitle',
                  'Загрузите скриншот из Rustrician или игры — ИИ построит интерактивную схему и расчёт.'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isAnalyzing || isPublishing}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40"
            title={t('elec_schemes_close', 'Закрыть')}
            aria-label={t('elec_schemes_close', 'Закрыть')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-xs sm:text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {/* Hidden File Input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />

          {!recognizedScheme ? (
            <>
              {/* Dropzone / Uploaded Image Preview */}
              {!imageData ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingOver(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setIsDraggingOver(false);
                  }}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center justify-center text-center p-8 sm:p-10 rounded-2xl border-2 border-dashed transition-all cursor-pointer ${
                    isDraggingOver
                      ? 'border-orange-500 bg-orange-500/10'
                      : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 hover:border-orange-400 dark:hover:border-orange-500/70'
                  }`}
                >
                  <div className="w-14 h-14 rounded-2xl bg-orange-500/12 text-orange-500 flex items-center justify-center mb-3">
                    <Upload className="w-7 h-7" />
                  </div>
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    {t(
                      'elec_schemes_ai_dropzone_title',
                      'Перетащите скриншот сюда, выберите файл или нажмите Ctrl+V'
                    )}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {t(
                      'elec_schemes_ai_dropzone_hint',
                      'PNG, JPEG или WebP — изображение автоматически сожмётся перед отправкой'
                    )}
                  </p>
                </div>
              ) : (
                <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                      {formatCompressedInfo(t, imageData.width, imageData.height, imageData.sizeKb)}
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isAnalyzing}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-orange-400 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      {t('elec_schemes_ai_change_image', 'Выбрать другое фото')}
                    </button>
                  </div>

                  <div className="rounded-xl overflow-hidden bg-slate-900/90 border border-slate-200 dark:border-slate-800 flex items-center justify-center max-h-64">
                    <img
                      src={imageData.dataUrl}
                      alt="Scheme preview"
                      className="max-h-64 w-auto object-contain"
                    />
                  </div>
                </div>
              )}

              {/* Optional Hint Textarea */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="scheme-ai-hint"
                    className="text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    {t('elec_schemes_ai_hint_label', 'Подсказка для ИИ (необязательно)')}
                  </label>
                  <span className="text-[11px] font-mono text-slate-400">{hint.length}/500</span>
                </div>
                <textarea
                  id="scheme-ai-hint"
                  value={hint}
                  onChange={(e) => setHint(e.target.value.slice(0, 500))}
                  maxLength={500}
                  disabled={isAnalyzing}
                  rows={3}
                  placeholder={t(
                    'elec_schemes_ai_hint_placeholder',
                    'Например: авто-плавка на 6 электропечей, 2 конвейера и ветряк...'
                  )}
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40 focus:border-orange-500 resize-none disabled:opacity-60"
                />
              </div>

              {/* Analyze Action */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={isAnalyzing}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {t('elec_schemes_close', 'Закрыть')}
                </button>
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={!imageData || isAnalyzing}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t('elec_schemes_ai_analyzing', 'ИИ анализирует схему...')}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>{t('elec_schemes_ai_analyze_btn', 'Распознать схему')}</span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            /* Recognized Scheme Result Preview */
            <div className="space-y-4">
              <div className="bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-orange-500" />
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {t('elec_schemes_ai_preview_title', 'Распознанная схема')}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-500/12 border border-orange-500/25 text-[11px] font-bold text-orange-600 dark:text-orange-400">
                    <Sparkles className="w-3 h-3" />
                    {formatProviderBadge(t, resultData.providerName)}
                  </span>
                </div>

                <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {getLocalizedText(recognizedScheme.title, lang)}
                </h4>

                {recognizedScheme.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {getLocalizedText(recognizedScheme.description, lang)}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {formatCountPill(
                      t,
                      'elec_schemes_nodes_count',
                      'Узлов',
                      recognizedScheme.nodes?.length || 0
                    )}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {formatCountPill(
                      t,
                      'elec_schemes_wires_count',
                      'Связей',
                      recognizedScheme.edges?.length || 0
                    )}
                  </span>
                </div>
              </div>

              {/* Mini Interactive Scheme Preview */}
              <SchemeCanvas scheme={recognizedScheme} lang={lang} compact />

              {/* Result Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setResultData(null);
                    setErrorMsg('');
                  }}
                  disabled={isPublishing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('elec_schemes_ai_retry_btn', 'Попробовать другое фото')}</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  {isAdminMode && onPublishScheme && (
                    <button
                      type="button"
                      onClick={handlePublish}
                      disabled={isPublishing}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isPublishing ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <UploadCloud className="w-4 h-4" />
                      )}
                      <span>{t('elec_schemes_publish_catalog', 'Опубликовать в каталог VPS')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={isPublishing}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>{t('elec_schemes_ai_save_btn', 'Сохранить в Мои схемы')}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
