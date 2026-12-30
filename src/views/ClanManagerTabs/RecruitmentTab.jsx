import React, { useContext, useState, useMemo, useCallback, lazy, Suspense } from 'react';
import { UserPlus, Layers, ScrollText } from 'lucide-react';
import { ClanManagerContext } from '../ClanManagerContext';
import { cleanDiscordText } from '../../utils/discordValidation';
import StaticTabFallback from '../clanManager/components/StaticTabFallback';

const RecruitmentMessageTab = lazy(() => import('./recruitment/RecruitmentMessageTab'));
const RecruitmentFormTab = lazy(() => import('./recruitment/RecruitmentFormTab'));
const RecruitmentTicketTab = lazy(() => import('./recruitment/RecruitmentTicketTab'));

export { HelpTooltip } from './recruitment/HelpTooltip';

export default function RecruitmentTab() {
  const {
    config, setConfig, discordInfo, rosterData, applicationsData, pendingAppsCount,
    handleCreateRecruitmentInvite, creatingRecruitmentInvite,
    recruitmentInviteStatus, setRecruitmentInviteStatus,
    checkingRecruitmentInvite, verifyRecruitmentInvite,
    isFullScreenWindow, isCompanionWindowVisible, showDiscordLivePreview, setShowDiscordLivePreview,
    queueAutoSave, saveConfig, sendProxyAction, addLog, latestConfigRef,
    openExternalUrl, setActiveTab, t,
    currentActiveGuildId, guildId,
    setAiPreviewOverride,
    recruitmentSubTab, setRecruitmentSubTab
  } = useContext(ClanManagerContext);

  const [localSubTab, setLocalSubTab] = useState('message');
  const activeSubTab = recruitmentSubTab || localSubTab;
  const setActiveSubTab = setRecruitmentSubTab || setLocalSubTab;

  const gridTwoCols = isCompanionWindowVisible
    ? 'grid grid-cols-1 2xl:grid-cols-2 gap-4'
    : 'grid grid-cols-1 md:grid-cols-2 gap-4';

  const effectiveGuildId = currentActiveGuildId || guildId || config?.guildId;

  const defaultRejectMsg = useMemo(() => (
    t('clan_recruitment_reject_msg_ph') || 'Вы не подходите.'
  ), [t]);

  const rConfig = useMemo(() => {
    let rc = {
      link: config?.discordLink || '',
      banner: 'https://i.imgur.com/UaMfYMK.png',
      title: config?.name ? `${t('clan_recruit_title_prefix', 'Набор в клан')} ${config.name}` : t('clan_rec_base', 'Набор в клан'),
      text: t('clan_auto_v2_1023', 'Требования:\n\n**MAIN**\nВозраст: 20+\nЧасы: 5000+\nТребования: 8+ часов онлайна\nНавыки: Желательна универсальность\n\n**Билдер:**\nВозраст: 18+\nЧасы: 3000+\nТребования: 6+ часов онлайна\nНавыки: Умение быстро строить кастомные базы'),
      customLeaderId: '',
      autoRejectEnabled: false,
      minAge: 0,
      minHours: 0,
      rejectBanned: true,
      strictSteamCheck: false,
      silentAutoReject: true,
      autoRejectMessage: defaultRejectMsg,
      steamPrefixCheck: false,
      steamPrefix: '',
      steamPrefixLogChannel: '',
      markdownEnabled: true
    };
    try {
      if (config?.recruitmentConfigJson) {
        rc = { ...rc, ...JSON.parse(config.recruitmentConfigJson) };
      }
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }

    if (rc.autoRejectMessage === undefined) rc.autoRejectMessage = defaultRejectMsg;
    if (config?.name) {
      if (rc.title === undefined || rc.title === t('clan_rec_base', 'Набор в клан')) {
        rc.title = `${t('clan_recruit_title_prefix', 'Набор в клан')} ${config.name}`;
      } else if (rc.title.includes('GODS')) {
        rc.title = rc.title.replace(/\bGODS\b/g, config.name);
      }
    }
    return rc;
  }, [config?.recruitmentConfigJson, config?.discordLink, config?.name, defaultRejectMsg, t]);

  const cConfig = useMemo(() => {
    try {
      if (config?.channelsConfigJson) return JSON.parse(config.channelsConfigJson);
    } catch (e) {
      console.error('[Auto-caught Error]', e);
    }
    return {};
  }, [config?.channelsConfigJson]);

  const ROLE_PRESETS = useMemo(() => ({
    name: { label: t('clan_rec_preset_name_label', 'Ваше имя / Никнейм'), placeholder: t('clan_rec_preset_name_ph', 'Иван / Alex_Rust'), style: 'short' },
    age: { label: t('clan_rec_preset_age_label', 'Ваш возраст'), placeholder: '18', style: 'short' },
    hours: { label: t('clan_rec_preset_hours_label', 'Часы в игре'), placeholder: t('clan_rec_preset_hours_ph', '3500ч'), style: 'short' },
    steam: { label: t('clan_rec_preset_steam_label', 'Ссылка на Steam / Battlemetrics'), placeholder: 'https://steamcommunity.com/id/...', style: 'short' },
    clan_history: { label: t('clan_rec_preset_clans_label', 'Предыдущие кланы / История'), placeholder: t('clan_rec_preset_clans_ph', 'Играл в кланах ..., причины ухода...'), style: 'paragraph' },
    skills: { label: t('clan_rec_preset_skills_label', 'Роль в команде / Навыки'), placeholder: t('clan_rec_preset_skills_ph', 'ПВП, фармер, билдер, электрик...'), style: 'short' },
    device: { label: t('clan_rec_preset_device_label', 'Характеристики ПК / FPS в игре'), placeholder: 'i7 13700k, RTX 4070, 140 fps', style: 'short' },
    activity: { label: t('clan_rec_preset_activity_label', 'Прайм-тайм / Онлайн в день'), placeholder: t('clan_rec_preset_activity_ph', '18:00 - 02:00 МСК (6+ часов)'), style: 'short' },
    timezone: { label: t('clan_rec_preset_tz_label', 'Город / Часовой пояс'), placeholder: t('clan_rec_preset_tz_ph', 'Москва (МСК +0)'), style: 'short' },
    experience: { label: t('clan_rec_preset_exp_label', 'О себе / Дополнительно'), placeholder: t('clan_rec_preset_exp_ph', 'Расскажите немного о себе...'), style: 'paragraph' },
    custom: { label: t('clan_rec_preset_custom_label', 'Вопрос кандидату'), placeholder: t('clan_rec_preset_custom_ph', 'Ваш ответ...'), style: 'short' }
  }), [t]);

  const defaultFormFields = useMemo(() => [
    { id: 'f_name', role: 'name', label: t('clan_rec_def_field_name', 'Ваше имя'), placeholder: t('clan_rec_def_field_name_ph', 'Иван'), required: true, style: 'short' },
    { id: 'f_age', role: 'age', label: t('clan_rec_preset_age_label', 'Ваш возраст'), placeholder: '18', required: true, style: 'short' },
    { id: 'f_hours', role: 'hours', label: t('clan_rec_def_field_hours', 'Часы в Rust (со всех аккаунтов)'), placeholder: t('clan_rec_preset_hours_ph', '3500ч'), required: true, style: 'short' },
    { id: 'f_steam', role: 'steam', label: t('clan_rec_def_field_steam', 'Ссылка на Steam (на котором играете)'), placeholder: 'https://steamcommunity.com/id/...', required: true, style: 'short' },
    { id: 'f_exp', role: 'experience', label: t('clan_rec_def_field_exp', 'Опыт игры / предыдущие кланы'), placeholder: t('clan_rec_def_field_exp_ph', 'Играл в кланах ..., позиция фармер/пвп'), required: false, style: 'paragraph' }
  ], [t]);

  const formConfig = useMemo(() => ({
    title: rConfig.formConfig?.title !== undefined ? rConfig.formConfig.title : t('clan_rec_modal_default_title', 'Подача заявки в клан'),
    fields: (Array.isArray(rConfig.formConfig?.fields) && rConfig.formConfig.fields.length > 0)
      ? rConfig.formConfig.fields
      : defaultFormFields
  }), [rConfig.formConfig, defaultFormFields, t]);

  const defaultTicketCardFields = useMemo(() => [
    { id: 'tcf_1', name: `<:usercircle:1571506569705824367> ${t('clan_rec_tcf_name', 'Имя')}`, value: '{Имя}', inline: true },
    { id: 'tcf_2', name: `<:hourglassempty:1571506480337915914> ${t('clan_rec_tcf_age', 'Возраст')}`, value: `{Возраст} ${t('clan_rec_tcf_years', 'лет')}`, inline: true },
    { id: 'tcf_3', name: `<:devicedesktop:1571506456048566354> ${t('clan_rec_tcf_hours', 'Игровые часы')}`, value: '{Часы}', inline: true },
    { id: 'tcf_4', name: `<:link:1571506483718258850> ${t('clan_rec_tcf_steam', 'Steam профиль')}`, value: '{Steam}', inline: false },
    { id: 'tcf_5', name: `<:filedescription:1571506468723761233> ${t('clan_rec_tcf_info', 'Информация о кандидате')}`, value: '{Опыт}', inline: false }
  ], [t]);

  const ticketCardConfig = useMemo(() => {
    if (Array.isArray(rConfig.ticketCardConfig?.fields) && rConfig.ticketCardConfig.fields.length > 0) {
      const migratedFields = rConfig.ticketCardConfig.fields.map(f => {
        let name = f.name;
        if (name === '<:calendarweek:1571506435991543818> Возраст') name = '<:hourglassempty:1571506480337915914> Возраст';
        else if (name === '<:clock:1571506445999017984> Игровые часы') name = '<:devicedesktop:1571506456048566354> Игровые часы';
        else if (name === '<:listdetails:1571506487929606224> Информация о кандидате') name = '<:filedescription:1571506468723761233> Информация о кандидате';
        return name !== f.name ? { ...f, name } : f;
      });
      return { fields: migratedFields };
    }
    return { fields: defaultTicketCardFields };
  }, [rConfig.ticketCardConfig, defaultTicketCardFields]);

  const availableVariables = useMemo(() => {
    const list = [
      { tag: '{Имя}', label: t('clan_rec_var_name', 'Имя / Ник') },
      { tag: '{Возраст}', label: t('clan_rec_tcf_age', 'Возраст') },
      { tag: '{Часы}', label: t('clan_rec_var_hours', 'Часы Rust') },
      { tag: '{Реальные часы}', label: t('clan_rec_var_real_hours', 'Реальные часы') },
      { tag: '{Steam}', label: t('clan_rec_var_steam', 'Steam ссылка') },
      { tag: '{Кланы}', label: t('clan_rec_var_clans', 'История кланов') },
      { tag: '{Навыки}', label: t('clan_rec_var_skills', 'Навыки / Роль') },
      { tag: '{ПК}', label: t('clan_rec_var_pc', 'Характеристики ПК') },
      { tag: '{Онлайн}', label: t('clan_rec_var_online', 'Прайм-тайм / Онлайн') },
      { tag: '{Город}', label: t('clan_rec_var_city', 'Город / Пояс') },
      { tag: '{Опыт}', label: t('clan_rec_var_exp', 'О себе / Опыт') }
    ];
    (formConfig.fields || []).forEach(f => {
      if (f.label && !list.some(item => item.tag.toLowerCase() === `{${f.label.toLowerCase()}}`)) {
        list.push({ tag: `{${f.label}}`, label: f.label });
      }
    });
    return list;
  }, [formConfig.fields, t]);

  const updateRConfig = useCallback((key, val, immediate = false) => {
    let cleaned = val;
    if (typeof val === 'string' && ['title', 'text', 'footerText', 'buttonText', 'closedButtonText', 'autoRejectMessage'].includes(key)) {
      cleaned = cleanDiscordText(val);
    }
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
    queueAutoSave({ ...baseConfig, recruitmentConfigJson: JSON.stringify({ ...baseRConfig, [key]: cleaned }) }, immediate);
  }, [rConfig, config, queueAutoSave, latestConfigRef]);

  const handlePublishOrMoveRecruitment = useCallback(async (targetChannelId) => {
    if (typeof sendProxyAction === 'function') {
      const res = await sendProxyAction('publish_or_move_panel', {
        panelType: 'recruitment',
        targetChannelId
      });
      if (res?.success) {
        if (res.config && typeof setConfig === 'function') setConfig(res.config);
        else updateRConfig('channelId', targetChannelId, true);
        return { success: true };
      }
      return { success: false, error: res?.error };
    }
    return { success: false, error: 'Proxy action not available' };
  }, [sendProxyAction, setConfig, updateRConfig]);

  const handleSyncRecruitment = useCallback(async () => {
    if (typeof sendProxyAction === 'function') {
      await sendProxyAction('sync_panel', { panelType: 'recruitment' });
    }
  }, [sendProxyAction]);

  const handleDeleteRecruitment = useCallback(async () => {
    if (typeof sendProxyAction === 'function') {
      const res = await sendProxyAction('delete_panel', { panelType: 'recruitment' });
      if (res?.success) {
        if (res.config && typeof setConfig === 'function') {
          setConfig(res.config);
        } else {
          const newRc = { ...rConfig, channelId: null, messageId: null };
          queueAutoSave({ ...config, recruitmentConfigJson: JSON.stringify(newRc) }, true);
        }
      }
    }
  }, [sendProxyAction, setConfig, rConfig, config, queueAutoSave]);

  return (
    <form onSubmit={saveConfig} noValidate className="space-y-6">
      <div className="flex items-center gap-2 p-1.5 bg-slate-100 dark:bg-slate-850/80 rounded-2xl border border-slate-200/80 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => setActiveSubTab('message')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-semibold border transition-colors duration-150 cursor-pointer ${
            activeSubTab === 'message'
              ? 'bg-white dark:bg-slate-800 text-orange-600 dark:text-orange-400 shadow-sm border-slate-200/80 dark:border-slate-700'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-white/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <UserPlus className="w-4 h-4 shrink-0" />
          <span>{t('clan_rec_sub_message', 'Панель набора')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('form')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-semibold border transition-colors duration-150 cursor-pointer ${
            activeSubTab === 'form'
              ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm border-slate-200/80 dark:border-slate-700'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-white/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <span>{t('clan_rec_sub_form', 'Форма заявки')}</span>
          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
            {formConfig.fields.length}/5
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('ticket')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-semibold border transition-colors duration-150 cursor-pointer ${
            activeSubTab === 'ticket'
              ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm border-slate-200/80 dark:border-slate-700'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-white/50 dark:hover:bg-slate-800/50'
          }`}
        >
          <ScrollText className="w-4 h-4 shrink-0" />
          <span>{t('clan_rec_sub_ticket', 'Отправленный тикет')}</span>
        </button>
      </div>

      <Suspense fallback={<StaticTabFallback />}>
        {activeSubTab === 'message' && (
          <RecruitmentMessageTab
            t={t}
            config={config}
            rConfig={rConfig}
            cConfig={cConfig}
            discordInfo={discordInfo}
            rosterData={rosterData}
            applicationsData={applicationsData}
            pendingAppsCount={pendingAppsCount}
            gridTwoCols={gridTwoCols}
            effectiveGuildId={effectiveGuildId}
            isFullScreenWindow={isFullScreenWindow}
            isCompanionWindowVisible={isCompanionWindowVisible}
            showDiscordLivePreview={showDiscordLivePreview}
            setShowDiscordLivePreview={setShowDiscordLivePreview}
            handleCreateRecruitmentInvite={handleCreateRecruitmentInvite}
            creatingRecruitmentInvite={creatingRecruitmentInvite}
            recruitmentInviteStatus={recruitmentInviteStatus}
            setRecruitmentInviteStatus={setRecruitmentInviteStatus}
            checkingRecruitmentInvite={checkingRecruitmentInvite}
            verifyRecruitmentInvite={verifyRecruitmentInvite}
            queueAutoSave={queueAutoSave}
            sendProxyAction={sendProxyAction}
            setActiveTab={setActiveTab}
            setActiveSubTab={setActiveSubTab}
            openExternalUrl={openExternalUrl}
            setAiPreviewOverride={setAiPreviewOverride}
            updateRConfig={updateRConfig}
            handlePublishOrMoveRecruitment={handlePublishOrMoveRecruitment}
            handleSyncRecruitment={handleSyncRecruitment}
            handleDeleteRecruitment={handleDeleteRecruitment}
            latestConfigRef={latestConfigRef}
          />
        )}

        {activeSubTab === 'form' && (
          <RecruitmentFormTab
            t={t}
            formConfig={formConfig}
            defaultFormFields={defaultFormFields}
            ROLE_PRESETS={ROLE_PRESETS}
            updateRConfig={updateRConfig}
            setActiveSubTab={setActiveSubTab}
          />
        )}

        {activeSubTab === 'ticket' && (
          <RecruitmentTicketTab
            t={t}
            config={config}
            rConfig={rConfig}
            cConfig={cConfig}
            discordInfo={discordInfo}
            ticketCardConfig={ticketCardConfig}
            defaultTicketCardFields={defaultTicketCardFields}
            defaultRejectMsg={defaultRejectMsg}
            availableVariables={availableVariables}
            gridTwoCols={gridTwoCols}
            isCompanionWindowVisible={isCompanionWindowVisible}
            sendProxyAction={sendProxyAction}
            addLog={addLog}
            latestConfigRef={latestConfigRef}
            queueAutoSave={queueAutoSave}
            updateRConfig={updateRConfig}
            setActiveSubTab={setActiveSubTab}
            openExternalUrl={openExternalUrl}
          />
        )}
      </Suspense>
    </form>
  );
}
