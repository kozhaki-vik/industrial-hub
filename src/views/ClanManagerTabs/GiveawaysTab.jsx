import React, { useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { ClanManagerContext } from '../ClanManagerContext';
import {
  Gift, Plus, RefreshCw, Trophy, RotateCcw, Ban, Trash2,
  Clock, Users, Ticket, Upload, Loader2, Check, AlertCircle
} from 'lucide-react';
import { uploadBanner } from '../../services/uploadService';
import { showConfirm } from '../../components/ConfirmModal';

const DURATION_PRESETS = [
  { label: '1 ч', minutes: 60 },
  { label: '6 ч', minutes: 360 },
  { label: '24 ч', minutes: 1440 },
  { label: '3 дн', minutes: 4320 },
  { label: '7 дн', minutes: 10080 }
];

function createEmptyGiveaway() {
  return {
    channelId: '',
    title: 'Розыгрыш призов',
    prize: '',
    description: '',
    imageUrl: '',
    winnerCount: 1,
    durationMinutes: 1440,
    useCustomEndDate: false,
    endsAtLocal: '',
    startsAtLocal: '',
    requiredRoleIds: [],
    excludedRoleIds: [],
    requireAllRoles: false,
    minVoiceHours: 0,
    minMessages: 0,
    minLevel: 0,
    voiceMetric: 'ACTIVE_ALL_TIME',
    ticketMode: 'EQUAL',
    ticketBase: 0,
    ticketStepVoiceHours: 10,
    maxTicketsPerUser: 100
  };
}

export default function GiveawaysTab() {
  const { guildId, discordInfo, sendProxyAction, t } = useContext(ClanManagerContext);
  const [giveaways, setGiveaways] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [form, setForm] = useState(createEmptyGiveaway);
  const fileInputRef = useRef(null);

  const textChannels = useMemo(() => {
    return (discordInfo?.channels || []).filter(c => c.type === 0 || c.type === 5);
  }, [discordInfo?.channels]);

  const selectableRoles = useMemo(() => {
    return (discordInfo?.roles || []).filter(r => r.name !== '@everyone' && !r.managed);
  }, [discordInfo?.roles]);

  const loadGiveaways = useCallback(async () => {
    setLoading(true);
    try {
      const res = await sendProxyAction('get_giveaways');
      if (res?.success && Array.isArray(res.giveaways)) {
        setGiveaways(res.giveaways);
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [sendProxyAction]);

  useEffect(() => {
    loadGiveaways();
  }, [loadGiveaways]);

  const showNotice = (type, text) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(prev => (prev?.text === text ? null : prev)), 4500);
  };

  const toggleRoleInList = (field, roleId) => {
    setForm(prev => {
      const set = new Set(prev[field] || []);
      if (set.has(roleId)) set.delete(roleId);
      else set.add(roleId);
      return { ...prev, [field]: Array.from(set) };
    });
  };

  const handleUploadImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadBanner(file, `giveaway_${Date.now().toString(36)}`, guildId);
      if (res?.success && res.url) {
        setForm(prev => ({ ...prev, imageUrl: res.url }));
        showNotice('success', t('clan_gw_img_uploaded', 'Картинка загружена'));
      } else {
        showNotice('error', res?.error || 'Ошибка загрузки картинки');
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.channelId || !form.prize.trim()) {
      showNotice('error', t('clan_gw_required_err', 'Укажите канал публикации и приз'));
      return;
    }
    setCreating(true);
    try {
      const payload = {
        channelId: form.channelId,
        title: form.title.trim() || `Розыгрыш: ${form.prize.trim()}`,
        prize: form.prize.trim(),
        description: form.description.trim(),
        imageUrl: form.imageUrl.trim(),
        winnerCount: Number(form.winnerCount) || 1,
        requiredRoleIds: form.requiredRoleIds,
        excludedRoleIds: form.excludedRoleIds,
        requireAllRoles: form.requireAllRoles,
        minVoiceSeconds: Math.round((Number(form.minVoiceHours) || 0) * 3600),
        minMessages: Math.max(0, Math.floor(Number(form.minMessages) || 0)),
        minLevel: Math.max(0, Math.floor(Number(form.minLevel) || 0)),
        voiceMetric: form.voiceMetric,
        ticketMode: form.ticketMode,
        ticketBase: form.ticketMode === 'VOICE_STEP' ? Math.max(0, Math.floor(Number(form.ticketBase) || 0)) : 1,
        ticketStepVoiceSeconds: Math.max(600, Math.round((Number(form.ticketStepVoiceHours) || 10) * 3600)),
        maxTicketsPerUser: Math.max(0, Math.floor(Number(form.maxTicketsPerUser) || 0))
      };

      if (form.startsAtLocal) {
        payload.startsAt = new Date(form.startsAtLocal).toISOString();
      }
      if (form.useCustomEndDate && form.endsAtLocal) {
        payload.endsAt = new Date(form.endsAtLocal).toISOString();
      } else {
        payload.durationMinutes = Math.max(1, Number(form.durationMinutes) || 1440);
      }

      const res = await sendProxyAction('create_giveaway', { giveaway: payload });
      if (res?.success && res.giveaway) {
        setGiveaways(prev => [res.giveaway, ...prev]);
        setForm(createEmptyGiveaway());
        setShowForm(false);
        showNotice('success', t('clan_gw_created', 'Розыгрыш создан и опубликован'));
      } else {
        showNotice('error', res?.error || 'Не удалось создать розыгрыш');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleAction = async (action, gw, confirmOpts = null) => {
    if (confirmOpts) {
      const ok = await showConfirm(confirmOpts);
      if (!ok) return;
    }
    const res = await sendProxyAction(action, { giveawayId: gw.id });
    if (res?.success) {
      await loadGiveaways();
      showNotice('success', t('clan_gw_action_ok', 'Действие выполнено'));
    } else {
      showNotice('error', res?.error || 'Ошибка выполнения');
    }
  };

  const statusBadge = (status) => {
    if (status === 'ACTIVE') return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
    if (status === 'SCHEDULED') return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';
    if (status === 'ENDED') return 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700';
    return 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30';
  };

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {t('clan_gw_list_title', 'Розыгрыши с фильтром по ролям и билетами за активный войс')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('clan_gw_list_desc', 'Поддерживается порог часов в войсе, выдача билетов за каждые N часов и автоматическое подведение итогов.')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadGiveaways}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setShowForm(v => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{showForm ? t('cancel', 'Свернуть') : t('clan_gw_create_btn', 'Создать розыгрыш')}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'error'
              ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400'
              : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-400'
          }`}
        >
          {feedback.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleCreate} noValidate className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('clan_gw_channel', 'Канал публикации')} *
              </label>
              <select
                value={form.channelId}
                onChange={e => setForm(prev => ({ ...prev, channelId: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white cursor-pointer"
              >
                <option value="">{t('clan_select_channel_ph', '-- Выберите канал --')}</option>
                {textChannels.map(ch => (
                  <option key={ch.id} value={ch.id}>#{ch.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('clan_gw_prize', 'Приз')} *
              </label>
              <input
                type="text"
                value={form.prize}
                onChange={e => setForm(prev => ({ ...prev, prize: e.target.value }))}
                placeholder={t('clan_gw_prize_ph', 'Например: DLC Sunburn Pack / 3 скина')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('clan_gw_winners_count', 'Победителей')}
              </label>
              <input
                type="number"
                min={1}
                max={25}
                value={form.winnerCount}
                onChange={e => setForm(prev => ({ ...prev, winnerCount: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('clan_gw_title', 'Заголовок')}
              </label>
              <input
                type="text"
                value={form.title}
                onChange={e => setForm(prev => ({ ...prev, title: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('clan_gw_image', 'Картинка приза (URL или загрузка)')}
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={form.imageUrl}
                  onChange={e => setForm(prev => ({ ...prev, imageUrl: e.target.value }))}
                  placeholder="https://..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white"
                />
                <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleUploadImage} className="hidden" />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {t('clan_gw_desc', 'Описание (необязательно)')}
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-white"
            />
          </div>

          {/* Timing */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 space-y-3">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-orange-500" />
              <span>{t('clan_gw_timing', 'Время проведения')}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {DURATION_PRESETS.map(p => (
                <button
                  key={p.minutes}
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, useCustomEndDate: false, durationMinutes: p.minutes }))}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                    !form.useCustomEndDate && Number(form.durationMinutes) === p.minutes
                      ? 'bg-orange-500 text-white border-orange-500'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 ml-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.useCustomEndDate}
                  onChange={e => setForm(prev => ({ ...prev, useCustomEndDate: e.target.checked }))}
                />
                <span>{t('clan_gw_exact_end', 'Точная дата окончания')}</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  {t('clan_gw_start_at', 'Отложенный старт (пусто = сразу)')}
                </label>
                <input
                  type="datetime-local"
                  value={form.startsAtLocal}
                  onChange={e => setForm(prev => ({ ...prev, startsAtLocal: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                />
              </div>
              {form.useCustomEndDate ? (
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    {t('clan_gw_end_at', 'Дата и время окончания')}
                  </label>
                  <input
                    type="datetime-local"
                    value={form.endsAtLocal}
                    onChange={e => setForm(prev => ({ ...prev, endsAtLocal: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    {t('clan_gw_duration_min', 'Длительность (минут)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={129600}
                    value={form.durationMinutes}
                    onChange={e => setForm(prev => ({ ...prev, durationMinutes: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Eligibility & Ticket Weighting */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 space-y-3">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-orange-500" />
                <span>{t('clan_gw_requirements', 'Условия допуска')}</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">{t('clan_gw_min_voice', 'Мин. ч войса')}</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={form.minVoiceHours}
                    onChange={e => setForm(prev => ({ ...prev, minVoiceHours: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">{t('clan_gw_min_msgs', 'Мин. сообщ.')}</label>
                  <input
                    type="number"
                    min={0}
                    value={form.minMessages}
                    onChange={e => setForm(prev => ({ ...prev, minMessages: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">{t('clan_gw_min_lvl', 'Мин. уровень')}</label>
                  <input
                    type="number"
                    min={0}
                    value={form.minLevel}
                    onChange={e => setForm(prev => ({ ...prev, minLevel: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {t('clan_gw_req_roles', 'Требуемые роли (пусто = для всех)')}
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.requireAllRoles}
                      onChange={e => setForm(prev => ({ ...prev, requireAllRoles: e.target.checked }))}
                    />
                    <span>{t('clan_gw_all_roles', 'Все сразу')}</span>
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto custom-scrollbar">
                  {selectableRoles.map(role => {
                    const active = form.requiredRoleIds.includes(role.id);
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => toggleRoleInList('requiredRoleIds', role.id)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer ${
                          active
                            ? 'bg-orange-500 text-white border-orange-500'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        @{role.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 space-y-3">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Ticket className="w-3.5 h-3.5 text-orange-500" />
                <span>{t('clan_gw_ticket_system', 'Билетная система (шансы)')}</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, ticketMode: 'EQUAL' }))}
                  className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                    form.ticketMode === 'EQUAL'
                      ? 'border-orange-500 bg-orange-500/10 text-slate-900 dark:text-white font-bold'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500'
                  }`}
                >
                  {t('clan_gw_mode_equal', 'По 1 билету каждому')}
                </button>
                <button
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, ticketMode: 'VOICE_STEP' }))}
                  className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                    form.ticketMode === 'VOICE_STEP'
                      ? 'border-orange-500 bg-orange-500/10 text-slate-900 dark:text-white font-bold'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500'
                  }`}
                >
                  {t('clan_gw_mode_voice', '1 билет за N ч войса')}
                </button>
              </div>

              {form.ticketMode === 'VOICE_STEP' && (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">{t('clan_gw_step_hours', 'Часов за 1 билет')}</label>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={form.ticketStepVoiceHours}
                      onChange={e => setForm(prev => ({ ...prev, ticketStepVoiceHours: e.target.value }))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">{t('clan_gw_base_tickets', 'Базовых бил.')}</label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={form.ticketBase}
                      onChange={e => setForm(prev => ({ ...prev, ticketBase: e.target.value }))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">{t('clan_gw_max_tickets', 'Макс. билетов')}</label>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={form.maxTicketsPerUser}
                      onChange={e => setForm(prev => ({ ...prev, maxTicketsPerUser: e.target.value }))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              {t('cancel', 'Отмена')}
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gift className="w-3.5 h-3.5" />}
              <span>{t('clan_gw_launch_btn', 'Запустить розыгрыш')}</span>
            </button>
          </div>
        </form>
      )}

      {/* Giveaways List */}
      <div className="space-y-3">
        {giveaways.length === 0 && !loading ? (
          <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
            {t('clan_gw_empty', 'Розыгрышей пока нет. Нажмите «Создать розыгрыш», чтобы запустить первый.')}
          </div>
        ) : (
          giveaways.map(gw => {
            const ch = textChannels.find(c => c.id === gw.channelId);
            return (
              <div key={gw.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono text-slate-400">#{gw.id}</span>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">{gw.title}</h4>
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border ${statusBadge(gw.status)}`}>
                      {gw.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>{t('clan_gw_prize', 'Приз')}:</strong> {gw.prize} • #{ch?.name || gw.channelId} • {t('clan_gw_entries', 'Участников')}: <strong>{gw.entriesCount}</strong>
                    {gw.ticketMode === 'VOICE_STEP' && ` • Билетов: ${gw.totalTickets ?? 0}`}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>Итоги: {new Date(gw.endsAt).toLocaleString('ru-RU')}</span>
                    {gw.minVoiceSeconds > 0 && <span>Мин. войс: {(gw.minVoiceSeconds / 3600).toFixed(1)} ч</span>}
                    {gw.ticketMode === 'VOICE_STEP' && (
                      <span>+1 билет / {(gw.ticketStepVoiceSeconds / 3600).toFixed(1)} ч</span>
                    )}
                    {gw.winners?.length > 0 && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        Победители: {gw.winners.map(w => w.tag || w.userId).join(', ')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {gw.status === 'ACTIVE' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleAction('end_giveaway', gw, {
                          title: 'Завершить розыгрыш досрочно?',
                          message: `Выбрать победителей для «${gw.title}» прямо сейчас?`,
                          confirmText: 'Подвести итоги'
                        })}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Trophy className="w-3.5 h-3.5" />
                        <span>{t('clan_gw_end_now', 'Итоги')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAction('cancel_giveaway', gw, {
                          title: 'Отменить розыгрыш?',
                          message: 'Розыгрыш будет закрыт без выбора победителей.',
                          confirmText: 'Отменить',
                          danger: true
                        })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-red-500 text-xs font-semibold cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {gw.status === 'ENDED' && (
                    <button
                      type="button"
                      onClick={() => handleAction('reroll_giveaway', gw)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:border-orange-500 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('clan_gw_reroll', 'Reroll')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleAction('delete_giveaway', gw, {
                      title: 'Удалить розыгрыш?',
                      message: 'Запись и сообщение розыгрыша в Discord будут удалены.',
                      confirmText: 'Удалить',
                      danger: true
                    })}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
