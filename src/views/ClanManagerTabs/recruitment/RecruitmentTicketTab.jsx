import React, { useState, useMemo, useCallback } from 'react';
import {
  ScrollText, Layers, RotateCcw, Plus, ArrowUp, ArrowDown, Trash2, Smile,
  ChevronDown, ShieldCheck, AlertTriangle, AlertCircle, RefreshCw, ArrowLeft,
  Folder, Hash, Check, Info, UserCheck, Clock, ExternalLink, X
} from 'lucide-react';
import ChannelSelect from '../../../components/ChannelSelect';
import EmojiSuggestModal from '../../../components/EmojiSuggestModal';
import EmojiPickerModal from '../../../components/EmojiPickerModal';
import { resolveDiscordEmoji, parseEmojiAndText, combineEmojiAndText, renderTextWithDiscordEmojis } from '../../../utils/discordEmojis';
import { ToggleSwitch } from '../../clanManager/components/ToggleSwitch';
import { validateAutoRejectMessage, DISCORD_LIMITS } from '../../../utils/discordValidation';
import { HelpTooltip } from './HelpTooltip';

export default function RecruitmentTicketTab({
  t,
  config,
  rConfig,
  cConfig,
  discordInfo,
  ticketCardConfig,
  defaultTicketCardFields,
  defaultRejectMsg,
  availableVariables,
  gridTwoCols,
  isCompanionWindowVisible,
  sendProxyAction,
  addLog,
  latestConfigRef,
  queueAutoSave,
  updateRConfig,
  setActiveSubTab,
  openExternalUrl
}) {
  const [userAutoRejectExpanded, setUserAutoRejectExpanded] = useState(false);
  const isAutoRejectExpanded = Boolean(userAutoRejectExpanded);

  const [userSteamPrefixExpanded, setUserSteamPrefixExpanded] = useState(false);
  const isSteamPrefixExpanded = Boolean(userSteamPrefixExpanded);

  const [isEmojiSuggestOpen, setIsEmojiSuggestOpen] = useState(false);
  const [emojiPickerTarget, setEmojiPickerTarget] = useState(null);
  const [activeVarPickerIdx, setActiveVarPickerIdx] = useState(null);

  const [checkingPrefix, setCheckingPrefix] = useState(false);
  const [missingPrefixes, setMissingPrefixes] = useState([]);

  const autoRejectMsgValidation = useMemo(
    () => validateAutoRejectMessage(rConfig.autoRejectMessage),
    [rConfig.autoRejectMessage]
  );

  const categoryChannels = useMemo(() => (
    discordInfo?.channels ? discordInfo.channels.filter(c => c.type === 4) : []
  ), [discordInfo?.channels]);

  const updateChannelConfig = useCallback((key, val) => {
    const baseConfig = (latestConfigRef && latestConfigRef.current) ? latestConfigRef.current : config;
    let baseCConfig = cConfig;
    try {
      if (baseConfig?.channelsConfigJson) {
        baseCConfig = typeof baseConfig.channelsConfigJson === 'string'
          ? JSON.parse(baseConfig.channelsConfigJson)
          : baseConfig.channelsConfigJson;
      }
    } catch {
      baseCConfig = cConfig;
    }
    queueAutoSave({ ...baseConfig, channelsConfigJson: JSON.stringify({ ...baseCConfig, [key]: val }) }, true);
  }, [cConfig, config, queueAutoSave, latestConfigRef]);

  const updateTicketCardField = useCallback((idx, key, val, immediate = false) => {
    const currentFields = [...ticketCardConfig.fields];
    if (!currentFields[idx]) return;
    let cleaned = val;
    if (key === 'name') cleaned = String(val).slice(0, 256);
    if (key === 'value') cleaned = String(val).slice(0, 1024);
    currentFields[idx] = { ...currentFields[idx], [key]: cleaned };
    updateRConfig('ticketCardConfig', { ...ticketCardConfig, fields: currentFields }, immediate);
  }, [ticketCardConfig, updateRConfig]);

  const addTicketCardField = useCallback(() => {
    if (ticketCardConfig.fields.length >= 10) return;
    const newField = {
      id: `tcf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: t('clan_rec_new_field', 'Новое поле'),
      value: '{Имя}',
      inline: false
    };
    updateRConfig('ticketCardConfig', { ...ticketCardConfig, fields: [...ticketCardConfig.fields, newField] }, true);
  }, [ticketCardConfig, updateRConfig, t]);

  const removeTicketCardField = useCallback((idx) => {
    if (ticketCardConfig.fields.length <= 1) return;
    updateRConfig('ticketCardConfig', { ...ticketCardConfig, fields: ticketCardConfig.fields.filter((_, i) => i !== idx) }, true);
  }, [ticketCardConfig, updateRConfig]);

  const moveTicketCardField = useCallback((idx, delta) => {
    const newIdx = idx + delta;
    if (newIdx < 0 || newIdx >= ticketCardConfig.fields.length) return;
    const newFields = [...ticketCardConfig.fields];
    const item = newFields.splice(idx, 1)[0];
    newFields.splice(newIdx, 0, item);
    updateRConfig('ticketCardConfig', { ...ticketCardConfig, fields: newFields }, true);
  }, [ticketCardConfig, updateRConfig]);

  const resetTicketCardConfig = useCallback(() => {
    updateRConfig('ticketCardConfig', { fields: defaultTicketCardFields }, true);
  }, [defaultTicketCardFields, updateRConfig]);

  const handleSelectTicketCardEmoji = useCallback((emojiTag) => {
    if (!emojiPickerTarget) return;
    const { idx, fieldKey } = emojiPickerTarget;
    const field = ticketCardConfig.fields[idx];
    if (!field) return;
    if (fieldKey === 'name') {
      const { cleanText } = parseEmojiAndText(field.name || '');
      updateTicketCardField(idx, 'name', combineEmojiAndText(emojiTag, cleanText || t('clan_rec_field_num', 'Поле #{{num}}', { num: idx + 1 })), true);
    } else if (fieldKey === 'value') {
      const { cleanText } = parseEmojiAndText(field.value || '');
      updateTicketCardField(idx, 'value', combineEmojiAndText(emojiTag, cleanText), true);
    }
    setEmojiPickerTarget(null);
  }, [emojiPickerTarget, ticketCardConfig.fields, updateTicketCardField, t]);

  return (
    <>
        <div className="space-y-6">
          {/* Информационный баннер о жизненном цикле тикета в Discord */}
          <div className="p-4 sm:p-5 border border-slate-200 dark:border-slate-800 rounded-2xl bg-slate-50 dark:bg-slate-800/50 flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-orange-500/15 text-orange-500 border border-orange-500/25 shrink-0">
              <ScrollText className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                {t('clan_rec_ticket_lifecycle_title', 'Обработка отправленного тикета в Discord')}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {t('clan_rec_ticket_lifecycle_desc', 'После заполнения формы бот создаёт приватный текстовый канал тикета в Discord. Если кандидат не проходит минимальные требования (возраст, часы), бот публикует причину отказа и автоматически удаляет канал через 10 минут. Если анкета одобрена, рекрутеры принимают решение кнопками в тикете.')}
              </p>
            </div>
          </div>

          {/* Конструктор карточки заявки в созданном тикете */}
          <div className="p-6 border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900/60 shadow-sm space-y-5">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/40 shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{t('clan_rec_ticket_card_title', 'Конструктор карточки заявки в тикете')}</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      Discord Embed
                    </span>
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t('clan_rec_ticket_card_desc_prefix', 'Настройте вид и структуру карточки: объединяйте поля через переменные')} <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded font-mono text-[11px] text-indigo-600 dark:text-indigo-400">{'{Имя}'}</code>, <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded font-mono text-[11px] text-indigo-600 dark:text-indigo-400">{'{Возраст}'}</code>{t('clan_rec_ticket_card_desc_suffix', ', настраивайте до 3 полей в одной строке и меняйте порядок')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetTicketCardConfig}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
                  title={t('clan_rec_ticket_card_reset_title', 'Восстановить стандартное расположение')}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('clan_rec_default_btn', 'По умолчанию')}</span>
                </button>
                <button
                  type="button"
                  disabled={ticketCardConfig.fields.length >= 10}
                  onClick={addTicketCardField}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('clan_rec_add_field_count', 'Добавить поле ({{count}}/{{max}})', { count: ticketCardConfig.fields.length, max: 10 })}</span>
                </button>
              </div>
            </div>

            {/* Fields List */}
            <div className="space-y-3.5 pt-1">
              {ticketCardConfig.fields.map((field, idx) => {
                const nameParsed = parseEmojiAndText(field.name || '');
                const nameResolvedEmoji = resolveDiscordEmoji(nameParsed.emojiTag);
                const valParsed = parseEmojiAndText(field.value || '');
                const valResolvedEmoji = resolveDiscordEmoji(valParsed.emojiTag);

                return (
                  <div
                    key={field.id || idx}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80 space-y-3 transition-colors hover:border-indigo-400/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-md bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                          #{idx + 1}
                        </span>
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          {nameResolvedEmoji && (nameResolvedEmoji.type === 'local' || nameResolvedEmoji.type === 'cdn') ? (
                            <img
                              src={nameResolvedEmoji.url}
                              alt="emoji"
                              className="w-3.5 h-3.5 object-contain inline-block"
                            />
                          ) : null}
                          <span>{nameParsed.cleanText || t('clan_rec_ticket_field_fallback', 'Поле #{{num}}', { num: idx + 1 })}</span>
                        </span>
                        {field.inline ? (
                          <span className="text-[10px] text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-900/50">{t('clan_rec_inline_badge', 'В одну строку')}</span>
                        ) : (
                          <span className="text-[10px] text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{t('clan_rec_fullwidth_badge', 'На всю ширину')}</span>
                        )}
                      </div>

                      {/* Reorder and Delete */}
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveTicketCardField(idx, -1)}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                          title={t('clan_rec_move_up', 'Переместить выше')}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === ticketCardConfig.fields.length - 1}
                          onClick={() => moveTicketCardField(idx, 1)}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                          title={t('clan_rec_move_down', 'Переместить ниже')}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={ticketCardConfig.fields.length <= 1}
                          onClick={() => removeTicketCardField(idx)}
                          className="p-1 rounded-lg text-rose-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer ml-1"
                          title={t('clan_rec_delete_field', 'Удалить поле')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                      {/* 1. Header Name */}
                      <div className="sm:col-span-5">
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                          {t('clan_rec_ticket_field_header_label', 'Заголовок блока в тикете')}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEmojiPickerTarget({ idx, fieldKey: 'name' })}
                            className="h-8 w-8 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 flex items-center justify-center transition-colors cursor-pointer group shadow-2xs"
                            title={nameResolvedEmoji ? t('clan_rec_change_emoji', 'Сменить эмодзи ({{tag}})', { tag: nameParsed.emojiTag }) : t('clan_rec_pick_emoji', 'Выбрать эмодзи')}
                          >
                            {nameResolvedEmoji && (nameResolvedEmoji.type === 'local' || nameResolvedEmoji.type === 'cdn') ? (
                              <img
                                src={nameResolvedEmoji.url}
                                alt="emoji"
                                className="w-4 h-4 object-contain filter drop-shadow group-hover:scale-110 transition-transform"
                              />
                            ) : (
                              <Smile className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-colors" />
                            )}
                          </button>
                          <div className="relative flex-1">
                            <input
                              type="text"
                              maxLength={256}
                              value={nameParsed.cleanText}
                              onChange={(e) => {
                                const updated = combineEmojiAndText(nameParsed.emojiTag, e.target.value);
                                updateTicketCardField(idx, 'name', updated, false);
                              }}
                              onBlur={(e) => {
                                const updated = combineEmojiAndText(nameParsed.emojiTag, e.target.value);
                                updateTicketCardField(idx, 'name', updated, true);
                              }}
                              placeholder={t('clan_rec_ticket_field_header_placeholder', 'Например: Имя')}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-indigo-500/40 outline-none font-medium"
                            />
                          </div>
                        </div>
                      </div>

                      {/* 2. Value Template */}
                      <div className="sm:col-span-5">
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            {t('clan_rec_ticket_field_value_label', 'Шаблон содержимого')}
                          </label>
                          <button
                            type="button"
                            onClick={() => setActiveVarPickerIdx(activeVarPickerIdx === idx ? null : idx)}
                            className={`inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                              activeVarPickerIdx === idx
                                ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60'
                                : 'text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                            title={t('clan_rec_vars_toggle_title', 'Показать / скрыть переменные данных')}
                          >
                            <span className="font-mono text-[10px]">{'{ }'}</span>
                            <span>{t('clan_rec_vars_btn', 'Переменные')}</span>
                            <ChevronDown className={`w-3 h-3 transition-transform ${activeVarPickerIdx === idx ? 'rotate-180' : ''}`} />
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEmojiPickerTarget({ idx, fieldKey: 'value' })}
                            className="h-8 w-8 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 flex items-center justify-center transition-colors cursor-pointer group shadow-2xs"
                            title={valResolvedEmoji ? t('clan_rec_change_emoji', 'Сменить эмодзи ({{tag}})', { tag: valParsed.emojiTag }) : t('clan_rec_pick_emoji', 'Выбрать эмодзи')}
                          >
                            {valResolvedEmoji && (valResolvedEmoji.type === 'local' || valResolvedEmoji.type === 'cdn') ? (
                              <img
                                src={valResolvedEmoji.url}
                                alt="emoji"
                                className="w-4 h-4 object-contain filter drop-shadow group-hover:scale-110 transition-transform"
                              />
                            ) : (
                              <Smile className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-colors" />
                            )}
                          </button>
                          <div className="relative flex-1">
                            <input
                              type="text"
                              maxLength={1024}
                              value={valParsed.cleanText}
                              onChange={(e) => {
                                const updated = combineEmojiAndText(valParsed.emojiTag, e.target.value);
                                updateTicketCardField(idx, 'value', updated, false);
                              }}
                              onBlur={(e) => {
                                const updated = combineEmojiAndText(valParsed.emojiTag, e.target.value);
                                updateTicketCardField(idx, 'value', updated, true);
                              }}
                              placeholder={t('clan_rec_ticket_field_value_placeholder', 'Например: {Имя}, {Возраст} лет')}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-indigo-500/40 outline-none font-mono"
                            />
                          </div>
                        </div>
                      </div>

                      {/* 3. Inline Toggle */}
                      <div className="sm:col-span-2 pt-6 flex items-center justify-end">
                        <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300 font-medium select-none" title={t('clan_rec_inline_tooltip', 'Отображать в одну строку (Discord размещает до 3 полей в ряд)')}>
                          <input
                            type="checkbox"
                            checked={field.inline !== false}
                            onChange={(e) => updateTicketCardField(idx, 'inline', e.target.checked, true)}
                            className="rounded text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>{t('clan_rec_inline_short', 'В 1 строку')}</span>
                        </label>
                      </div>
                    </div>

                    {/* Expandable Variable Chips (only shown when user clicks '{ } Переменные') */}
                    {activeVarPickerIdx === idx && (
                      <div className="flex items-center gap-1.5 flex-wrap pt-1.5 pb-1 px-2.5 bg-indigo-50/60 dark:bg-indigo-950/30 rounded-lg border border-indigo-200/60 dark:border-indigo-900/50 animate-in fade-in duration-100">
                        <span className="text-[10px] text-indigo-700 dark:text-indigo-300 font-semibold mr-1">{t('clan_rec_vars_prefix', 'Переменные:')}</span>
                        {availableVariables.map(v => (
                          <button
                            key={v.tag}
                            type="button"
                            onClick={() => {
                              const curVal = valParsed.cleanText || '';
                              const separator = (curVal.length > 0 && !curVal.endsWith(' ') && !curVal.endsWith(',')) ? ' ' : '';
                              const updatedClean = `${curVal}${separator}${v.tag}`;
                              const updated = combineEmojiAndText(valParsed.emojiTag, updatedClean);
                              updateTicketCardField(idx, 'value', updated, true);
                            }}
                            className="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-white dark:bg-slate-800 hover:bg-indigo-600 hover:text-white dark:hover:bg-indigo-600 dark:hover:text-white text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer shadow-2xs"
                            title={t('clan_rec_insert_var', 'Вставить {{label}}', { label: v.label })}
                          >
                            {v.tag}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. Автоматическое отклонение заявок (Auto-Reject) */}
          <div className="p-6 border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900/60 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 border border-orange-200/60 dark:border-orange-800/40 shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{t('clan_recruitment_auto_reject_title') || 'Автоматическое отклонение заявок'}</span>
                  {!rConfig.autoRejectEnabled && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700">
                      {t('clan_rec_disabled_badge', 'Отключено')}
                    </span>
                  )}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('clan_recruitment_auto_reject_desc', 'Бот автоматически отклоняет неподходящие анкеты кандидатов')}
                </p>
              </div>
            </div>
            
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setUserAutoRejectExpanded(!isAutoRejectExpanded)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer border border-slate-200/60 dark:border-slate-700/60"
              >
                <span>{isAutoRejectExpanded ? t('clan_rec_hide_params', 'Скрыть параметры') : t('clan_rec_filter_params_btn', 'Параметры фильтра')}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isAutoRejectExpanded ? 'rotate-180' : ''}`} />
              </button>

              <ToggleSwitch 
                checked={Boolean(rConfig.autoRejectEnabled)}
                onChange={val => updateRConfig('autoRejectEnabled', val, true)}
                activeColor="orange"
              />
            </div>
          </div>

          {isAutoRejectExpanded && (
            <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800 animate-in fade-in duration-200">
              {!rConfig.autoRejectEnabled && (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/40 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
                  <Info className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>{t('clan_rec_autoreject_disabled_notice', 'Авто-отклонение выключено. Параметры ниже сохранены и начнут действовать после включения тумблера.')}</span>
                </div>
              )}

              <div className={gridTwoCols}>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-blue-500" />
                    <span>{t('clan_recruitment_min_age') || 'Минимальный возраст кандидата'}</span>
                    <HelpTooltip text={t('clan_auto_50', 'Кандидаты младше этого возраста будут автоматически отклонены ботом при подаче анкеты.')} />
                  </label>
                  <input 
                    type="number" 
                    min="0" 
                    max="99"
                    className="w-full px-4 py-2 border border-slate-200 rounded-xl dark:bg-slate-800/50 dark:border-slate-700 dark:text-white focus:ring-2 focus:ring-orange-500/50 outline-none transition-shadow text-sm"
                    value={rConfig.minAge || ''}
                    onChange={e => updateRConfig('minAge', e.target.value ? parseInt(e.target.value, 10) : 0, false)}
                    onBlur={e => updateRConfig('minAge', e.target.value ? parseInt(e.target.value, 10) : 0, true)}
                    placeholder={t('clan_recruitment_min_age_ph') || 'Например: 18 (0 — без ограничений)'}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-orange-500" />
                    <span>{t('clan_recruitment_min_hours') || 'Минимальное количество часов в игре'}</span>
                    <HelpTooltip text={t('clan_recruitment_min_hours_hint', 'Проверяется строго по анкете. В карточке суммируются реальные часы всех указанных Steam аккаунтов.')} />
                  </label>
                  <input 
                    type="number" 
                    min="0" 
                    step="100"
                    className="w-full px-4 py-2 border border-slate-200 rounded-xl dark:bg-slate-800/50 dark:border-slate-700 dark:text-white focus:ring-2 focus:ring-orange-500/50 outline-none transition-shadow text-sm"
                    value={rConfig.minHours || ''}
                    onChange={e => updateRConfig('minHours', e.target.value ? parseInt(e.target.value, 10) : 0, false)}
                    onBlur={e => updateRConfig('minHours', e.target.value ? parseInt(e.target.value, 10) : 0, true)}
                    placeholder={t('clan_recruitment_min_hours_ph') || 'Например: 2000 (0 — без ограничений)'}
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/30 border border-slate-200/60 dark:border-slate-700/60 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 select-none flex items-center">
                    <span>{t('clan_recruitment_strict_steam') || 'Строгая проверка Steam'}</span>
                    <HelpTooltip text={t('clan_rec_help_strict_steam', 'Профиль Steam кандидата должен быть открыт в настройках приватности для сверки реальных игровых часов.')} />
                  </span>
                  <ToggleSwitch
                    checked={Boolean(rConfig.strictSteamCheck)}
                    onChange={val => updateRConfig('strictSteamCheck', val, true)}
                    activeColor="orange"
                    size="sm"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 select-none flex items-center">
                    <span>{t('clan_recruitment_notify_reject_reason') || 'Сообщать кандидату причину отказа'}</span>
                    <HelpTooltip text={t('clan_rec_help_notify_reject', 'Если включено, бот укажет кандидату в тикете, почему анкета была отклонена. Если выключено — кандидат увидит лишь общий статус отклонения, но в логах администраторов полная причина отказа будет сохранена всегда.')} />
                  </span>
                  <ToggleSwitch
                    checked={rConfig.notifyRejectReason !== false}
                    onChange={val => updateRConfig('notifyRejectReason', val, true)}
                    activeColor="orange"
                    size="sm"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <span>{t('clan_recruitment_reject_msg') || 'Сообщение кандидату при автоматическом отклонении'}</span>
                    <HelpTooltip text={t('clan_rec_help_reject_msg', 'Текст, который кандидат увидит в личном уведомлении при несоответствии минимальным требованиям клана.')} />
                  </label>
                  <span className={`text-[11px] font-mono ${autoRejectMsgValidation.isValid ? 'text-slate-400' : 'text-rose-500 font-bold'}`}>
                    {autoRejectMsgValidation.length} / {DISCORD_LIMITS.DM_MESSAGE_MAX}
                  </span>
                </div>
                <textarea 
                  className={`w-full px-4 py-2 border rounded-xl dark:bg-slate-800/50 dark:text-white focus:ring-2 outline-none transition-shadow text-xs min-h-[60px] ${
                    !autoRejectMsgValidation.isValid
                      ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/40'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-orange-500/50'
                  }`}
                  value={rConfig.autoRejectMessage ?? defaultRejectMsg}
                  onChange={e => updateRConfig('autoRejectMessage', e.target.value, false)}
                  onBlur={e => updateRConfig('autoRejectMessage', e.target.value, true)}
                  placeholder={defaultRejectMsg}
                ></textarea>
                {!autoRejectMsgValidation.isValid && (
                  <p className="mt-1 text-[11px] text-rose-500 flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{autoRejectMsgValidation.error}</span>
                  </p>
                )}
              </div>

              {/* Категория для создания тикетов заявок в Discord */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-700/60 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Folder className="w-3.5 h-3.5 text-orange-500" />
                    <span>{t('clan_rec_ticket_cat_label', 'Куда создавать каналы тикетов заявок')}</span>
                    <HelpTooltip text={t('clan_rec_ticket_cat_help', 'Укажите, в какую категорию каналов бот будет открывать текстовые каналы тикетов (заявка-xxx / отказ-xxx). Если выбрано «Сверху сервера», тикеты создаются вне категорий в самом верху списка каналов.')} />
                  </label>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {rConfig.ticketCategory === 'top' || !rConfig.ticketCategory
                      ? t('clan_rec_ticket_cat_top_status', 'Вверху сервера')
                      : t('clan_rec_ticket_cat_selected_status', 'В выбранной категории')}
                  </span>
                </div>
                <select
                  value={rConfig.ticketCategory || 'top'}
                  onChange={(e) => updateRConfig('ticketCategory', e.target.value, true)}
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-orange-500/40 outline-none cursor-pointer"
                >
                  <option value="top">📌 {t('clan_rec_ticket_cat_top_opt', 'Сверху Discord (без категории — в самом верху сервера)')}</option>
                  {categoryChannels.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      📁 {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Выбор каналов для отправки результатов заявок */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/30 border border-slate-200/60 dark:border-slate-700/60 space-y-3">
                <div className="flex items-center gap-1.5">
                  <h5 className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Hash className="w-3.5 h-3.5 text-orange-500" />
                    <span>{t('clan_recruitment_channels_title') || 'Куда отсылать результаты заявок'}</span>
                  </h5>
                  <HelpTooltip text={t('clan_rec_channels_help', 'Каналы Discord, в которые бот отправляет информационные карточки по итогам рассмотрения анкет (принятые, отклоненные и закрытые при выходе с сервера).')} />
                </div>

                <div className={isCompanionWindowVisible ? "grid grid-cols-1 2xl:grid-cols-2 gap-3 pt-1" : "grid grid-cols-1 md:grid-cols-2 gap-3 pt-1"}>
                  <div>
                    <ChannelSelect
                      label={t('clan_recruitment_channel_accepted') || 'Принятые заявки'}
                      description={t('clan_recruitment_channel_accepted_desc') || 'Канал для карточек одобренных анкет и принятых кандидатов'}
                      value={cConfig.acceptedApplications || cConfig.applications || ''}
                      onChange={val => {
                        updateChannelConfig('acceptedApplications', val);
                        updateChannelConfig('applications', val);
                      }}
                      discordChannels={discordInfo?.channels || []}
                      typeFilter={[0, 2]}
                      isLoading={!discordInfo}
                    />
                  </div>
                  <div>
                    <ChannelSelect
                      label={t('clan_recruitment_channel_abandoned') || 'Закрытые без решения (вышел с сервера)'}
                      description={t('clan_recruitment_channel_abandoned_desc') || 'Канал для карточек анкет, закрытых из-за того, что кандидат покинул сервер'}
                      value={cConfig.abandonedApplications || ''}
                      onChange={val => updateChannelConfig('abandonedApplications', val)}
                      discordChannels={discordInfo?.channels || []}
                      typeFilter={[0, 2]}
                      isLoading={!discordInfo}
                    />
                  </div>
                  <div>
                    <ChannelSelect
                      label={t('clan_recruitment_channel_auto') || 'Отклоненные ботом заявки'}
                      description={t('clan_auto_113', 'Канал для карточек авто-отказа (нехватка часов, возраст)')}
                      value={cConfig.autoRejectedApplications || ''}
                      onChange={val => updateChannelConfig('autoRejectedApplications', val)}
                      discordChannels={discordInfo?.channels || []}
                      typeFilter={[0, 2]}
                      isLoading={!discordInfo}
                    />
                  </div>
                  <div>
                    <ChannelSelect
                      label={t('clan_recruitment_channel_admin') || 'Отклоненные админами заявки'}
                      description={t('clan_auto_114', 'Канал для карточек заявок, отклоненных рекрутерами вручную')}
                      value={cConfig.rejectedApplications || ''}
                      onChange={val => updateChannelConfig('rejectedApplications', val)}
                      discordChannels={discordInfo?.channels || []}
                      typeFilter={[0, 2]}
                      isLoading={!discordInfo}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3. Steam Приписки (Tag Verification) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 gap-4 flex-wrap">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200/60 dark:border-blue-800/40 shrink-0">
                <svg className="w-5 h-5 text-blue-500" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.5 14H8c-1.66 0-3-1.34-3-3s1.34-3 3-3l.14.01C8.58 8.28 10.13 7 12 7c2.21 0 4 1.79 4 4h.5c1.38 0 2.5 1.12 2.5 2.5S17.88 16 16.5 16z"/></svg>
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-800 dark:text-white flex items-center gap-2">
                  <span>{t('clan_steam_prefix_title', 'Steam Приписки')}</span>
                  {!rConfig.steamPrefixCheck && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700">
                      {t('clan_rec_disabled_badge', 'Отключено')}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('clan_steam_prefix_desc', 'Проверка наличия кланового тега в Steam нике участников')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setUserSteamPrefixExpanded(!isSteamPrefixExpanded)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer border border-slate-200/60 dark:border-slate-700/60"
              >
                <span>{isSteamPrefixExpanded ? t('clan_rec_hide_params', 'Скрыть параметры') : t('clan_rec_steam_check_params_btn', 'Параметры проверки')}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isSteamPrefixExpanded ? 'rotate-180' : ''}`} />
              </button>

              <ToggleSwitch
                checked={Boolean(rConfig.steamPrefixCheck)}
                onChange={(val) => updateRConfig('steamPrefixCheck', val, true)}
                activeColor="blue"
              />
            </div>
          </div>
          
          {isSteamPrefixExpanded && (
            <div className="space-y-5 pt-2 animate-in fade-in duration-200">
              {!rConfig.steamPrefixCheck && (
                <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-800/40 text-[11px] text-blue-800 dark:text-blue-300 flex items-center gap-2">
                  <Info className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>{t('clan_rec_steam_disabled_notice', 'Проверка приписок выключена. Настройки сохранены и активируются при включении тумблера.')}</span>
                </div>
              )}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                  <span>{t('clan_steam_prefix_label', 'Требуемая приписка')}</span>
                  <HelpTooltip text={t('clan_rec_steam_prefix_help', 'Клановый тег, который бот проверяет в никах Steam участников (например: [CLAN]).')} />
                </label>
                <input
                  type="text"
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder={t('clan_recruitment_steam_prefix_placeholder', 'Например: [CLAN]')}
                  value={rConfig.steamPrefix || ''}
                  onChange={e => updateRConfig('steamPrefix', e.target.value, false)}
                  onBlur={e => updateRConfig('steamPrefix', e.target.value, true)}
                />
              </div>
              <div>
                <ChannelSelect
                  label={t('clan_steam_prefix_log_label', 'Канал для логов снятия')}
                  description={t('clan_steam_prefix_log_desc', 'Куда отправлять оповещения при смене ника')}
                  discordChannels={discordInfo?.channels || []}
                  value={rConfig.steamPrefixLogChannel || ''}
                  onChange={(val) => updateRConfig('steamPrefixLogChannel', val)}
                  typeFilter={[0, 2]}
                  isLoading={!discordInfo}
                />
              </div>
            </div>

            <div className="pt-2">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t('clan_steam_prefix_missing_title', 'Участники без приписки')}
                  {missingPrefixes.length > 0 && ` (${missingPrefixes.length})`}
                </h4>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={checkingPrefix}
                    onClick={async () => {
                      setCheckingPrefix(true);
                      try {
                        const res = await sendProxyAction('get_missing_steam_prefix');
                        if (res && res.success) {
                          setMissingPrefixes(res.missing || []);
                        }
                      } finally {
                        setCheckingPrefix(false);
                      }
                    }}
                    className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingPrefix ? 'animate-spin' : ''}`} />
                    <span>{t('clan_auto_81', 'Обновить')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={missingPrefixes.length === 0}
                    onClick={async () => {
                      const res = await sendProxyAction('remind_steam_prefix', { userIds: missingPrefixes?.map(m => m.userId) || [] });
                      if (res && res.success) addLog(t('clan_rec_remind_all_log', 'Отправлено {{count}} напоминаний в ЛС!', { count: res.sentCount }));
                    }}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {t('clan_steam_prefix_remind_all', 'Напомнить всем')}
                  </button>
                </div>
              </div>
              
              <div className="bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700/80 max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400 uppercase select-none sticky top-0 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="px-4 py-2.5">Discord</th>
                      <th className="px-4 py-2.5">Steam</th>
                      <th className="px-4 py-2.5 text-right">{t('clan_auto_88', 'Действие')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-700/50">
                    {(missingPrefixes || []).length > 0 ? (
                      missingPrefixes.map(m => (
                        <tr key={m.userId} className="hover:bg-slate-100/40 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="px-4 py-2 font-medium text-slate-900 dark:text-white">{m.username}</td>
                          <td className="px-4 py-2 text-slate-500 dark:text-slate-400">
                            {(() => {
                              let safeSteamHref = null;
                              try {
                                const parsed = new URL(String(m.steamUrl || '').trim());
                                if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                                  safeSteamHref = parsed.href;
                                }
                              } catch {}
                              return safeSteamHref ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (window.electronAPI?.shell?.openExternal) {
                                      window.electronAPI.shell.openExternal(safeSteamHref);
                                    } else {
                                      window.open(safeSteamHref, '_blank', 'noopener,noreferrer');
                                    }
                                  }}
                                  className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer text-left"
                                >
                                  {m.steamName}
                                </button>
                              ) : (
                                <span>{m.steamName}</span>
                              );
                            })()}
                          </td>
                          <td className="px-4 py-2 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await sendProxyAction('remind_steam_prefix', { userId: m.userId });
                                if (res && res.success) addLog(t('clan_rec_remind_one_log', 'Напоминание отправлено {{username}} в ЛС!', { username: m.username }));
                              }}
                              className="px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              {t('clan_steam_prefix_remind_btn', 'Напомнить')}
                            </button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="3" className="px-4 py-6 text-center text-slate-400 italic">
                          {t('clan_steam_prefix_empty', 'Нажмите "Обновить" для проверки ников участников')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Navigation back */}
        <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveSubTab('form')}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-300 shadow-sm flex items-center gap-2 cursor-pointer transition-[background-color,transform] active:scale-[0.98]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('clan_rec_nav_back_form', 'Назад к форме заявки')}</span>
          </button>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <span>{t('clan_rec_step_3_of_3', 'Шаг 3 из 3:')}</span>
            <span className="font-semibold text-slate-700 dark:text-slate-300">{t('clan_rec_sub_ticket', 'Отправленный тикет')}</span>
          </div>
        </div>
      </div>
      </div>
      <EmojiSuggestModal isOpen={isEmojiSuggestOpen} onClose={() => setIsEmojiSuggestOpen(false)} />
      <EmojiPickerModal
        isOpen={Boolean(emojiPickerTarget)}
        onClose={() => setEmojiPickerTarget(null)}
        onSelect={handleSelectTicketCardEmoji}
        currentEmoji={emojiPickerTarget ? (emojiPickerTarget.fieldKey === 'name' ? parseEmojiAndText(ticketCardConfig.fields[emojiPickerTarget.idx]?.name || '').emojiTag : parseEmojiAndText(ticketCardConfig.fields[emojiPickerTarget.idx]?.value || '').emojiTag) : ''}
        mode="discord_tag"
        title={emojiPickerTarget?.fieldKey === 'name'
          ? t('clan_rec_emoji_picker_header_title', 'Выбор иконки Discord для заголовка')
          : t('clan_rec_emoji_picker_default_title', 'Выбор эмодзи Discord')}
      />
    </>
  );
}
