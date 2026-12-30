import React, { useState, useMemo, useCallback } from 'react';
import {
  Layers, RotateCcw, Plus, ChevronDown, ArrowUp, ArrowDown, Trash2, ArrowLeft, ArrowRight,
  AlertCircle, Check
} from 'lucide-react';
import { validateModalTitle, validateModalFieldLabel, cleanDiscordText, DISCORD_LIMITS } from '../../../utils/discordValidation';
import { HelpTooltip } from './HelpTooltip';

export default function RecruitmentFormTab({
  t,
  formConfig,
  defaultFormFields,
  ROLE_PRESETS,
  updateRConfig,
  setActiveSubTab
}) {
  const [isFormBuilderExpanded, setIsFormBuilderExpanded] = useState(true);
  const modalTitleValidation = useMemo(() => validateModalTitle(formConfig.title), [formConfig.title]);

  const updateFormField = useCallback((idx, key, val, immediate = false) => {
    const currentFields = [...formConfig.fields];
    if (!currentFields[idx]) return;
    let cleaned = val;
    if (key === 'label') cleaned = String(val).slice(0, 100);
    if (key === 'placeholder') cleaned = String(val).slice(0, 200);
    currentFields[idx] = { ...currentFields[idx], [key]: cleaned };
    updateRConfig('formConfig', { ...formConfig, fields: currentFields }, immediate);
  }, [formConfig, updateRConfig]);

  const handleRoleChange = useCallback((idx, newRole) => {
    const currentFields = [...formConfig.fields];
    const current = currentFields[idx];
    if (!current) return;
    const preset = ROLE_PRESETS[newRole];
    const isPresetLabel = !current.label || Object.values(ROLE_PRESETS).some(p => p.label === current.label);
    currentFields[idx] = {
      ...current,
      role: newRole,
      label: isPresetLabel && preset ? preset.label : current.label,
      placeholder: isPresetLabel && preset ? preset.placeholder : current.placeholder,
      style: isPresetLabel && preset ? preset.style : current.style
    };
    updateRConfig('formConfig', { ...formConfig, fields: currentFields }, true);
  }, [formConfig, updateRConfig, ROLE_PRESETS]);

  const moveFormField = useCallback((idx, delta) => {
    const newIdx = idx + delta;
    if (newIdx < 0 || newIdx >= formConfig.fields.length) return;
    const currentFields = [...formConfig.fields];
    const item = currentFields.splice(idx, 1)[0];
    currentFields.splice(newIdx, 0, item);
    updateRConfig('formConfig', { ...formConfig, fields: currentFields }, true);
  }, [formConfig, updateRConfig]);

  const removeFormField = useCallback((idx) => {
    if (formConfig.fields.length <= 1) return;
    updateRConfig('formConfig', { ...formConfig, fields: formConfig.fields.filter((_, i) => i !== idx) }, true);
  }, [formConfig, updateRConfig]);

  const addFormField = useCallback(() => {
    if (formConfig.fields.length >= 5) return;
    const newField = {
      id: `f_${Date.now()}`,
      role: 'custom',
      label: t('clan_rec_question_num', 'Вопрос {{num}}', { num: formConfig.fields.length + 1 }),
      placeholder: t('clan_rec_preset_custom_ph', 'Ваш ответ...'),
      required: false,
      style: 'short'
    };
    updateRConfig('formConfig', { ...formConfig, fields: [...formConfig.fields, newField] }, true);
  }, [formConfig, updateRConfig, t]);

  const resetFormFields = useCallback(() => {
    updateRConfig('formConfig', {
      title: t('clan_rec_modal_default_title', 'Подача заявки в клан'),
      fields: defaultFormFields
    }, true);
  }, [defaultFormFields, updateRConfig, t]);

  return (
        <div className="space-y-6">
          <div className="p-6 border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900/60 shadow-sm space-y-5">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/40 shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{t('clan_rec_form_builder_title', 'Конструктор формы заявки (Discord Modal)')}</span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 font-mono">
                    {t('clan_rec_form_fields_count', '{{count}} / 5 полей', { count: formConfig.fields.length })}
                  </span>
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('clan_rec_form_builder_desc', 'Настройка всплывающего окна при клике на «Подать заявку». Максимум 5 полей (лимит Discord API).')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={resetFormFields}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
                title={t('clan_rec_form_reset_title', 'Восстановить стандартные 5 полей')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('clan_rec_default_btn', 'По умолчанию')}</span>
              </button>

              <button
                type="button"
                disabled={formConfig.fields.length >= 5}
                onClick={addFormField}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('clan_rec_add_field_count', 'Добавить поле ({{count}}/{{max}})', { count: formConfig.fields.length, max: 5 })}</span>
              </button>
            </div>
          </div>

          {isFormBuilderExpanded && (
            <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800 animate-in fade-in duration-200">
              {/* Modal Window Title */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <span>{t('clan_rec_modal_title_label', 'Заголовок модального окна в Discord')}</span>
                    <HelpTooltip text={t('clan_rec_modal_title_help', 'Отображается в верхней строке всплывающего окна при подаче заявки. Лимит Discord: до 45 символов.')} />
                  </label>
                  <span className={`text-[11px] font-mono ${modalTitleValidation.isValid ? 'text-slate-400' : 'text-rose-500 font-bold'}`}>
                    {modalTitleValidation.length} / {DISCORD_LIMITS.MODAL_TITLE_MAX}
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={DISCORD_LIMITS.MODAL_TITLE_MAX + 50}
                  value={formConfig.title ?? ''}
                  onChange={(e) => {
                    const cleaned = cleanDiscordText(e.target.value);
                    updateRConfig('formConfig', { ...formConfig, title: cleaned }, false);
                  }}
                  onBlur={(e) => {
                    const cleaned = cleanDiscordText(e.target.value);
                    updateRConfig('formConfig', { ...formConfig, title: cleaned }, true);
                  }}
                  placeholder={t('clan_rec_modal_title_placeholder', 'Подача заявки в клан')}
                  className={`w-full px-3.5 py-2 text-xs border rounded-xl dark:bg-slate-800/50 dark:text-white focus:ring-2 outline-none ${
                    !modalTitleValidation.isValid
                      ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/40'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500/30'
                  }`}
                />
              </div>

              {/* Form Fields List */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('clan_rec_form_fields_heading', 'Поля формы (до 5 пунктов)')}
                  </h5>
                  <span className="text-[11px] text-slate-400">
                    {t('clan_rec_form_fields_order_hint', 'Кандидат увидит их в Discord именно в этом порядке')}
                  </span>
                </div>

                {formConfig.fields.map((field, idx) => {
                  const labelLength = (field.label || '').length;
                  const isLabelValid = labelLength <= DISCORD_LIMITS.TEXT_INPUT_LABEL_MAX && labelLength > 0;

                  return (
                    <div
                      key={field.id || idx}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80 space-y-3 transition-colors hover:border-indigo-400/50"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-md bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] flex items-center justify-center">
                            #{idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {field.label || t('clan_rec_field_question_fallback', 'Вопрос')}
                          </span>
                          {field.required !== false ? (
                            <span className="text-[10px] text-rose-500 font-bold">{t('clan_rec_field_required_badge', '*Обязательное')}</span>
                          ) : (
                            <span className="text-[10px] text-slate-400 font-medium">{t('clan_rec_field_optional_badge', 'Необязательное')}</span>
                          )}
                        </div>

                        {/* Order and Delete buttons */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveFormField(idx, -1)}
                            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            title={t('clan_rec_move_up', 'Переместить выше')}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === formConfig.fields.length - 1}
                            onClick={() => moveFormField(idx, 1)}
                            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            title={t('clan_rec_move_down', 'Переместить ниже')}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={formConfig.fields.length <= 1}
                            onClick={() => removeFormField(idx)}
                            className="p-1 rounded-lg text-rose-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer ml-1"
                            title={t('clan_rec_delete_field', 'Удалить поле')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Field config inputs: 1. Название (слева), 2. Назначение, 3. Тип, 4. Обязательно */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        {/* 1. Field Label (слева) */}
                        <div className="sm:col-span-5">
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                              {t('clan_rec_field_label', 'Название поля в форме')}
                            </label>
                            <span className={`text-[10px] font-mono ${isLabelValid ? 'text-slate-400' : 'text-rose-500 font-bold'}`}>
                              {labelLength} / {DISCORD_LIMITS.TEXT_INPUT_LABEL_MAX}
                            </span>
                          </div>
                          <input
                            type="text"
                            maxLength={DISCORD_LIMITS.TEXT_INPUT_LABEL_MAX + 50}
                            value={field.label || ''}
                            onChange={(e) => updateFormField(idx, 'label', e.target.value, false)}
                            onBlur={(e) => updateFormField(idx, 'label', e.target.value, true)}
                            placeholder={t('clan_rec_field_label_placeholder', 'Название поля...')}
                            className={`w-full px-2.5 py-1.5 text-xs border rounded-lg dark:bg-slate-800 dark:text-white focus:ring-2 outline-none ${
                              !isLabelValid
                                ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/40'
                                : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500/40'
                            }`}
                          />
                        </div>

                        {/* 2. Semantic Role (компактная колонка, адаптированная под самый длинный текст) */}
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            {t('clan_rec_field_role_label', 'Назначение поля (роль)')}
                          </label>
                          <select
                            value={field.role || 'custom'}
                            onChange={(e) => handleRoleChange(idx, e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-indigo-500/40 outline-none truncate"
                          >
                            <option value="name">{t('clan_rec_role_name', '👤 Имя игрока / Никнейм')}</option>
                            <option value="age">{t('clan_rec_role_age', '🎂 Возраст')}</option>
                            <option value="hours">{t('clan_rec_role_hours', '⏱️ Часы в игре (Rust)')}</option>
                            <option value="steam">{t('clan_rec_role_steam', '🔗 Ссылка на Steam')}</option>
                            <option value="clan_history">{t('clan_rec_role_clan_history', '🛡️ Предыдущие кланы / История')}</option>
                            <option value="skills">{t('clan_rec_role_skills', '🎯 Роль / Навыки (ПВП, фарм, билдинг)')}</option>
                            <option value="device">{t('clan_rec_role_device', '🖥️ Характеристики ПК / Девайсы')}</option>
                            <option value="activity">{t('clan_rec_role_activity', '🕒 Прайм-тайм / Онлайн в день')}</option>
                            <option value="timezone">{t('clan_rec_role_timezone', '🌍 Город / Часовой пояс')}</option>
                            <option value="experience">{t('clan_rec_role_experience', '📝 О себе / Дополнительно')}</option>
                            <option value="custom">{t('clan_rec_role_custom', '📌 Произвольный вопрос')}</option>
                          </select>
                        </div>

                        {/* 3. Type */}
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            {t('clan_rec_field_type_label', 'Тип поля')}
                          </label>
                          <select
                            value={field.style || 'short'}
                            onChange={(e) => updateFormField(idx, 'style', e.target.value, true)}
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg dark:bg-slate-800 dark:text-white focus:ring-2 focus:ring-indigo-500/40 outline-none"
                          >
                            <option value="short">{t('clan_rec_field_type_short', 'Короткий')}</option>
                            <option value="paragraph">{t('clan_rec_field_type_paragraph', 'Длинный')}</option>
                          </select>
                        </div>

                        {/* 4. Required Toggle */}
                        <div className="sm:col-span-1 pb-2 flex items-center justify-center">
                          <label className="flex items-center gap-1 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300 font-medium select-none" title={t('clan_rec_field_required_tooltip', 'Обязательно ли заполнять это поле при отправке')}>
                            <input
                              type="checkbox"
                              checked={field.required !== false}
                              onChange={(e) => updateFormField(idx, 'required', e.target.checked, true)}
                              className="rounded text-orange-600 focus:ring-orange-500"
                            />
                            <span>{t('clan_rec_field_required_short', 'Обяз.')}</span>
                          </label>
                        </div>
                      </div>

                      {/* Placeholder row */}
                      <div>
                        <div className="flex items-center justify-between mb-0.5">
                          <label className="block text-[10px] font-medium text-slate-500">
                            {t('clan_rec_field_placeholder_label', 'Текст-подсказка (placeholder)')}
                          </label>
                          <span className="text-[10px] font-mono text-slate-400">
                            {(field.placeholder || '').length} / {DISCORD_LIMITS.TEXT_INPUT_PLACEHOLDER_MAX}
                          </span>
                        </div>
                        <input
                          type="text"
                          maxLength={DISCORD_LIMITS.TEXT_INPUT_PLACEHOLDER_MAX + 50}
                          value={field.placeholder || ''}
                          onChange={(e) => updateFormField(idx, 'placeholder', e.target.value, false)}
                          onBlur={(e) => updateFormField(idx, 'placeholder', e.target.value, true)}
                          placeholder={t('clan_rec_field_placeholder_hint', 'Пример ответа, который увидит кандидат...')}
                          className="w-full px-2.5 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded-lg dark:bg-slate-800/60 dark:text-white focus:ring-1 focus:ring-indigo-500 outline-none"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Form Action Buttons Bar */}
              <div className="pt-2 flex items-center justify-end gap-3 flex-wrap">
                <button
                  type="button"
                  disabled={formConfig.fields.length >= 5}
                  onClick={addFormField}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('clan_rec_add_field_count', 'Добавить поле ({{count}}/{{max}})', { count: formConfig.fields.length, max: 5 })}</span>
                </button>
              </div>
            </div>
          )}

          {/* Navigation between steps */}
          <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setActiveSubTab('message')}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-300 shadow-sm flex items-center gap-2 cursor-pointer transition-[background-color,transform] active:scale-[0.98]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('clan_rec_nav_back_to_panel', 'Назад к панели набора')}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('ticket')}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-sm flex items-center gap-2 cursor-pointer transition-[background-color,transform] active:scale-[0.98]"
            >
              <span>{t('clan_rec_nav_to_ticket', 'Перейти к отправленному тикету')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        </div>
  );
}
