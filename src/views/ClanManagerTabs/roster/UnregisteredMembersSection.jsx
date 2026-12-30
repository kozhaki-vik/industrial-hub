import React, { useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  UserPlus, Search, X, RefreshCw, Send, Check, AlertTriangle,
  Shield, Loader2, Hash, Calendar, UserCheck, MessageSquareWarning
} from 'lucide-react';
import { ClanManagerContext } from '../../ClanManagerContext';
import FastJoinPanelCard from '../../clanManager/components/FastJoinPanelCard';
import { TELEGRAM_COUNTRIES, normalizeTelegramPhone } from '../../../utils/phoneUtils';
import { lockBodyScroll, unlockBodyScroll } from '../../../utils/scrollLock';
import { useBackdropClose } from '../../../utils/useBackdropClose';

const COUNTRY_KEYS = Object.keys(TELEGRAM_COUNTRIES);

function createEmptyAssignForm(member) {
  return {
    userId: member?.userId || '',
    realName: member?.realName || member?.displayName || '',
    steamInput: member?.steamId ? `https://steamcommunity.com/profiles/${member.steamId}` : '',
    age: member?.age ? String(member.age) : '',
    claimedHours: member?.claimedHours ? String(member.claimedHours) : '',
    experience: member?.experience || '',
    telegramUsername: member?.telegramUsername ? String(member.telegramUsername).replace(/^@/, '') : '',
    telegramPhoneCountry: member?.telegramPhoneCountry || 'UA',
    telegramPhone: member?.telegramPhone || '',
    roleId: ''
  };
}

export default function UnregisteredMembersSection({ refreshKey = 0, onMemberAssigned }) {
  const {
    t,
    config,
    setConfig,
    discordInfo,
    queueAutoSave,
    sendProxyAction,
    isReadOnly
  } = useContext(ClanManagerContext);

  const [members, setMembers] = useState([]);
  const [clanRoles, setClanRoles] = useState([]);
  const [fastJoinChannelId, setFastJoinChannelId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState('no_role_no_profile'); // 'no_role_no_profile' | 'no_steam' | 'no_clan_role'

  // Invite feedback map: userId -> { state: 'sending'|'sent'|'dm_closed'|'mentioned'|'error', canMention, channelName, error }
  const [inviteState, setInviteState] = useState({});

  // Assign modal state
  const [assignTarget, setAssignTarget] = useState(null);
  const [assignForm, setAssignForm] = useState(() => createEmptyAssignForm(null));
  const [assignSaving, setAssignSaving] = useState(false);
  const [assignError, setAssignError] = useState(null);
  const [assignNotice, setAssignNotice] = useState(null);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await sendProxyAction('get_unregistered_members', { limit: 200 });
      if (!res || res.success === false) {
        setError(res?.error || t('unreg_load_error', 'Не удалось загрузить список участников'));
        return;
      }
      setMembers(Array.isArray(res.members) ? res.members : []);
      setClanRoles(Array.isArray(res.clanRoles) ? res.clanRoles : []);
      setFastJoinChannelId(res.fastJoinChannelId || null);
    } catch (err) {
      setError(err?.message || t('unreg_load_error', 'Не удалось загрузить список участников'));
    } finally {
      setLoading(false);
    }
  }, [sendProxyAction, t]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers, refreshKey]);

  useEffect(() => {
    if (!assignTarget) return;
    lockBodyScroll();
    return () => unlockBodyScroll();
  }, [assignTarget]);

  const counts = useMemo(() => {
    let noRoleNoProfile = 0;
    let noSteam = 0;
    let noClanRole = 0;
    for (const m of members) {
      if (!m.hasClanRole && !m.hasProfile) noRoleNoProfile++;
      if (!m.hasSteam) noSteam++;
      if (!m.hasClanRole) noClanRole++;
    }
    return { noRoleNoProfile, noSteam, noClanRole };
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (filterMode === 'no_role_no_profile' && (m.hasClanRole || m.hasProfile)) return false;
      if (filterMode === 'no_steam' && m.hasSteam) return false;
      if (filterMode === 'no_clan_role' && m.hasClanRole) return false;

      if (q) {
        const hay = [m.displayName, m.username, m.userId, m.realName]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [members, filterMode, searchQuery]);

  const selectableRoles = useMemo(() => {
    const editableClanRoles = clanRoles.filter(r => r.editable !== false);
    if (editableClanRoles.length > 0) return editableClanRoles;
    return (discordInfo?.roles || []).filter(r => r.name !== '@everyone' && !r.managed && r.editable !== false);
  }, [clanRoles, discordInfo?.roles]);

  const openAssignModal = (member) => {
    setAssignError(null);
    setAssignNotice(null);
    setAssignTarget(member);
    setAssignForm(createEmptyAssignForm(member));
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (isReadOnly || assignSaving || !assignTarget) return;

    if (!assignForm.realName.trim()) {
      setAssignError(t('unreg_err_name', 'Укажите имя участника.'));
      return;
    }
    if (!assignForm.steamInput.trim()) {
      setAssignError(t('unreg_err_steam', 'Укажите ссылку на Steam или SteamID64.'));
      return;
    }

    const phoneCheck = normalizeTelegramPhone(assignForm.telegramPhone, assignForm.telegramPhoneCountry);
    if (!phoneCheck.valid) {
      setAssignError(phoneCheck.error || t('dossier_tg_phone_invalid', 'Некорректный номер телефона Telegram.'));
      return;
    }

    setAssignSaving(true);
    setAssignError(null);
    try {
      const res = await sendProxyAction('assign_clan_member', {
        userId: assignTarget.userId,
        realName: assignForm.realName.trim(),
        steamInput: assignForm.steamInput.trim(),
        age: assignForm.age.trim() || null,
        claimedHours: assignForm.claimedHours.trim() || null,
        experience: assignForm.experience.trim() || '',
        telegramUsername: assignForm.telegramUsername.trim(),
        telegramPhone: phoneCheck.value || '',
        telegramPhoneCountry: phoneCheck.value ? assignForm.telegramPhoneCountry : 'UA',
        roleId: assignForm.roleId || null
      });

      if (!res || res.success === false) {
        setAssignError(res?.error || t('unreg_assign_err', 'Не удалось назначить участника.'));
        return;
      }

      const roleText = res.assignedRole?.name
        ? ` ${t('unreg_assigned_role_note', 'Выдана роль')}: ${res.assignedRole.name}.`
        : '';
      const warnText = res.roleWarning ? ` ${res.roleWarning}` : '';
      setAssignNotice({
        type: res.roleWarning ? 'warning' : 'success',
        text: `${t('unreg_assign_ok', 'Участник добавлен в состав.')}${roleText}${warnText}`
      });
      setAssignTarget(null);
      await loadMembers();
      if (typeof onMemberAssigned === 'function') {
        onMemberAssigned();
      }
    } catch (err) {
      setAssignError(err?.message || t('unreg_assign_err', 'Не удалось назначить участника.'));
    } finally {
      setAssignSaving(false);
    }
  };

  const handleInvite = async (member, mentionInChannel = false) => {
    if (isReadOnly) return;
    const uid = member.userId;
    setInviteState(prev => ({
      ...prev,
      [uid]: { state: 'sending' }
    }));

    try {
      const res = await sendProxyAction('invite_member_fast_join', {
        userId: uid,
        channelId: fastJoinChannelId || undefined,
        mentionInChannel
      });

      if (!res || res.success === false) {
        setInviteState(prev => ({
          ...prev,
          [uid]: { state: 'error', error: res?.error || t('unreg_invite_err', 'Ошибка отправки') }
        }));
        return;
      }

      if (res.mentionedInChannel) {
        setInviteState(prev => ({
          ...prev,
          [uid]: { state: 'mentioned', channelName: res.channelName }
        }));
      } else if (res.dmSent) {
        setInviteState(prev => ({
          ...prev,
          [uid]: { state: 'sent', channelName: res.channelName }
        }));
      } else {
        setInviteState(prev => ({
          ...prev,
          [uid]: {
            state: 'dm_closed',
            canMention: Boolean(res.canMentionInChannel),
            channelName: res.channelName
          }
        }));
      }
    } catch (err) {
      setInviteState(prev => ({
        ...prev,
        [uid]: { state: 'error', error: err?.message || t('unreg_invite_err', 'Ошибка отправки') }
      }));
    }
  };

  const assignBackdropHandlers = useBackdropClose(() => setAssignTarget(null));

  return (
    <div className="space-y-4">
      {/* Embedded Fast Join Panel Card (same component as ChannelsTab) */}
      <FastJoinPanelCard
        t={t}
        config={config}
        setConfig={setConfig}
        discordInfo={discordInfo}
        queueAutoSave={queueAutoSave}
        sendProxyAction={sendProxyAction}
        isReadOnly={isReadOnly}
      />

      {/* Feedback Banner */}
      {assignNotice && (
        <div className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
          assignNotice.type === 'warning'
            ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200'
            : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
        }`}>
          <div className="flex items-center gap-2">
            {assignNotice.type === 'warning' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
            <span>{assignNotice.text}</span>
          </div>
          <button type="button" onClick={() => setAssignNotice(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadMembers}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-900/50 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{t('common_refresh', 'Обновить')}</span>
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-850/60 border border-slate-200/70 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('unreg_search_ph', 'Поиск по нику, имени или Discord ID...')}
            className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {[
            { id: 'no_role_no_profile', label: t('unreg_filter_both', 'Без ролей и анкеты'), count: counts.noRoleNoProfile },
            { id: 'no_steam', label: t('unreg_filter_no_steam', 'Нет Steam'), count: counts.noSteam },
            { id: 'no_clan_role', label: t('unreg_filter_no_role', 'Все без клан-роли'), count: counts.noClanRole }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                filterMode === f.id
                  ? 'bg-emerald-600 text-white shadow-sm font-semibold'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>{f.label}</span>
              <span className={`text-[10px] font-mono ${filterMode === f.id ? 'text-white/90' : 'text-slate-400'}`}>
                {f.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Members List */}
      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800" />
          ))}
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900/60 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-1.5">
          <UserCheck className="w-8 h-8 text-emerald-500 mx-auto" />
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {t('unreg_empty_title', 'Подходящих участников нет')}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {searchQuery
              ? t('clan_filters_no_match', 'Попробуйте изменить параметры поиска или фильтров')
              : t('unreg_empty_desc', 'Все участники в выбранной категории уже имеют клановую роль и профиль.')}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredMembers.map((member) => {
            const st = inviteState[member.userId];
            return (
              <div
                key={member.userId}
                className="p-3.5 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {member.avatarUrl ? (
                    <img
                      src={member.avatarUrl}
                      alt=""
                      loading="lazy"
                      className="w-10 h-10 rounded-full object-cover bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-slate-700 text-white flex items-center justify-center font-bold text-xs shrink-0">
                      {String(member.displayName || '?').slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                        {member.displayName}
                      </span>
                      {member.username && (
                        <span className="text-[11px] font-mono text-slate-400 truncate">
                          @{member.username}
                        </span>
                      )}
                      {member.joinedAt && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 font-mono">
                          <Calendar className="w-3 h-3" />
                          {new Date(member.joinedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {!member.hasClanRole && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                          {t('unreg_badge_no_role', 'Нет клан-роли')}
                        </span>
                      )}
                      {!member.hasProfile && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                          {t('unreg_badge_no_profile', 'Нет анкеты')}
                        </span>
                      )}
                      {!member.hasSteam && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          {t('unreg_badge_no_steam', 'Нет Steam')}
                        </span>
                      )}
                      {member.roles?.slice(0, 3).map((r) => (
                        <span
                          key={r.id}
                          className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 border border-slate-200/70 dark:border-slate-700/70"
                        >
                          {r.name}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => openAssignModal(member)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{t('unreg_btn_assign', 'Назначить в клан')}</span>
                  </button>

                  {st?.state === 'sent' ? (
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/25">
                      <Check className="w-3.5 h-3.5" />
                      <span>{t('unreg_invite_sent', 'Приглашён в ЛС')}</span>
                    </span>
                  ) : st?.state === 'mentioned' ? (
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                      <Hash className="w-3.5 h-3.5" />
                      <span>{t('unreg_invite_mentioned', 'Упомянут в канале')}</span>
                    </span>
                  ) : st?.state === 'dm_closed' ? (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                        <MessageSquareWarning className="w-3.5 h-3.5" />
                        <span>{t('unreg_dm_closed', 'ЛС закрыты')}</span>
                      </span>
                      {st.canMention && (
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => handleInvite(member, true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer disabled:opacity-50"
                        >
                          <Hash className="w-3 h-3" />
                          <span>{t('unreg_mention_btn', 'Позвать в канале')}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isReadOnly || st?.state === 'sending'}
                      onClick={() => handleInvite(member, false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer disabled:opacity-50"
                      title={st?.state === 'error' ? st.error : undefined}
                    >
                      {st?.state === 'sending' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5 text-blue-500" />}
                      <span>{t('unreg_btn_invite', 'Позвать заполнить анкету')}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Assign Member Modal */}
      {assignTarget && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/80 p-4"
          {...assignBackdropHandlers}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto scrollbar-thin"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <Shield className="w-4 h-4 text-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {t('unreg_modal_title', 'Назначить в состав клана')}
                  </h4>
                  <div className="text-[11px] text-slate-400 truncate">
                    {assignTarget.displayName} (@{assignTarget.username})
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAssignSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('unreg_field_name', 'Имя')} *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={32}
                    value={assignForm.realName}
                    onChange={(e) => setAssignForm(prev => ({ ...prev, realName: e.target.value }))}
                    placeholder="Алексей"
                    className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('unreg_field_age', 'Возраст')}
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={99}
                    value={assignForm.age}
                    onChange={(e) => setAssignForm(prev => ({ ...prev, age: e.target.value }))}
                    placeholder="21"
                    className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('unreg_field_steam', 'Ссылка на Steam или SteamID64')} *
                </label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={assignForm.steamInput}
                  onChange={(e) => setAssignForm(prev => ({ ...prev, steamInput: e.target.value }))}
                  placeholder="https://steamcommunity.com/profiles/... или 7656119..."
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('unreg_field_hours', 'Часы в Rust')}
                  </label>
                  <input
                    type="text"
                    maxLength={12}
                    value={assignForm.claimedHours}
                    onChange={(e) => setAssignForm(prev => ({ ...prev, claimedHours: e.target.value }))}
                    placeholder="3500"
                    className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('unreg_field_role', 'Клановая роль Discord')}
                  </label>
                  <select
                    value={assignForm.roleId}
                    onChange={(e) => setAssignForm(prev => ({ ...prev, roleId: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 cursor-pointer"
                  >
                    <option value="">{t('clan_fast_join_default_role_auto', 'По умолчанию (Основной состав / Триал)')}</option>
                    {selectableRoles.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Telegram @username
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={assignForm.telegramUsername}
                    onChange={(e) => setAssignForm(prev => ({ ...prev, telegramUsername: e.target.value }))}
                    placeholder="@username"
                    className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('unreg_field_phone', 'Телефон Telegram')}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={assignForm.telegramPhoneCountry}
                      onChange={(e) => setAssignForm(prev => ({ ...prev, telegramPhoneCountry: e.target.value }))}
                      className="px-2 py-2 text-[11px] rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 cursor-pointer"
                    >
                      {COUNTRY_KEYS.map((code) => (
                        <option key={code} value={code}>
                          {TELEGRAM_COUNTRIES[code].label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      maxLength={25}
                      value={assignForm.telegramPhone}
                      onChange={(e) => setAssignForm(prev => ({ ...prev, telegramPhone: e.target.value }))}
                      placeholder={TELEGRAM_COUNTRIES[assignForm.telegramPhoneCountry]?.example || '+380991234567'}
                      className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('unreg_field_about', 'О себе / роль в клане')}
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={assignForm.experience}
                  onChange={(e) => setAssignForm(prev => ({ ...prev, experience: e.target.value }))}
                  placeholder={t('unreg_field_about_ph', 'Электрик, фермер, билдер, универсал...')}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              {assignError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-xs">
                  {assignError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  {t('common_cancel', 'Отмена')}
                </button>
                <button
                  type="submit"
                  disabled={assignSaving || isReadOnly}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-50"
                >
                  {assignSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>{t('unreg_modal_save', 'Сохранить и добавить')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
