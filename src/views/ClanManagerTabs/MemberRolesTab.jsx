import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useClanManager } from '../ClanManagerContext';
import {
  UserCheck, Search, RefreshCw, Plus, X, AlertTriangle, Loader2, Filter
} from 'lucide-react';

function getRoleColor(color) {
  if (!color || color === '#000000' || color === '#000') return '#99aab5';
  return color;
}

function getInitials(name) {
  if (!name) return '?';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name).slice(0, 2).toUpperCase();
}

export default function MemberRolesTab() {
  const { sendProxyAction, t } = useClanManager();

  const [members, setMembers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [updatingKeys, setUpdatingKeys] = useState(() => new Set());
  const [openAddForMember, setOpenAddForMember] = useState(null);
  const [popoverSearch, setPopoverSearch] = useState('');

  const popoverRef = useRef(null);

  const fetchGuildMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await sendProxyAction('get_guild_members');
      if (res?.error || res?.success === false) {
        throw new Error(res?.error || res?.message || 'Не удалось загрузить участников сервера');
      }
      const loadedMembers = res?.members || res?.data?.members || [];
      const loadedRoles = res?.roles || res?.data?.roles || [];
      setMembers(Array.isArray(loadedMembers) ? loadedMembers : []);
      setRoles(Array.isArray(loadedRoles) ? loadedRoles : []);
    } catch (err) {
      setError(err?.message || 'Ошибка загрузки участников');
    } finally {
      setLoading(false);
    }
  }, [sendProxyAction]);

  useEffect(() => {
    fetchGuildMembers();
  }, [fetchGuildMembers]);

  useEffect(() => {
    if (!openAddForMember) return;
    const handleClickOutside = (e) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setOpenAddForMember(null);
        setPopoverSearch('');
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenAddForMember(null);
        setPopoverSearch('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openAddForMember]);

  const rolesById = useMemo(() => {
    const map = new Map();
    for (const r of roles) {
      map.set(r.id, r);
    }
    return map;
  }, [roles]);

  const handleUpdateRole = useCallback(async (memberId, roleId, mode) => {
    const key = `${memberId}:${roleId}`;
    setUpdatingKeys(prev => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    setError(null);
    try {
      const res = await sendProxyAction('update_member_role', {
        userId: memberId,
        roleId,
        mode
      });
      if (res?.error || res?.success === false) {
        throw new Error(res?.error || res?.message || 'Не удалось обновить роль');
      }
      setMembers(prev =>
        prev.map(m => {
          if (m.id !== memberId) return m;
          const currentRoles = Array.isArray(m.roles) ? m.roles : [];
          if (mode === 'add') {
            if (currentRoles.includes(roleId)) return m;
            return { ...m, roles: [...currentRoles, roleId] };
          } else {
            return { ...m, roles: currentRoles.filter(id => id !== roleId) };
          }
        })
      );
      if (mode === 'add') {
        setOpenAddForMember(null);
        setPopoverSearch('');
      }
    } catch (err) {
      setError(err?.message || 'Ошибка при обновлении роли игрока');
    } finally {
      setUpdatingKeys(prev => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  }, [sendProxyAction]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter(m => {
      if (roleFilter) {
        const mRoles = Array.isArray(m.roles) ? m.roles : [];
        if (!mRoles.includes(roleFilter)) return false;
      }
      if (q) {
        const displayName = (m.displayName || '').toLowerCase();
        const username = (m.username || '').toLowerCase();
        if (!displayName.includes(q) && !username.includes(q)) return false;
      }
      return true;
    });
  }, [members, search, roleFilter]);

  return (
    <div className="space-y-4">
      {/* Top bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200/60 dark:border-blue-800/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {t('clan_tab_member_roles', 'Роли игроков')}
            </h2>
            <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              {filteredMembers.length === members.length
                ? members.length
                : `${filteredMembers.length} / ${members.length}`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search input */}
          <div className="relative flex-1 min-w-[200px] sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('clan_member_roles_search', 'Поиск игрока...')}
              className="w-full pl-9 pr-8 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Role filter dropdown */}
          <div className="relative min-w-[180px]">
            <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value)}
              className="w-full pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors cursor-pointer"
            >
              <option value="">{t('clan_member_roles_all', 'Все роли')}</option>
              {roles.map(r => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          {/* Refresh button */}
          <button
            type="button"
            onClick={fetchGuildMembers}
            disabled={loading}
            className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('common_refresh', 'Обновить')}</span>
          </button>
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-500" />
            <span className="truncate">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 text-red-400 hover:text-red-600 dark:hover:text-red-200 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Content */}
      {loading && members.length === 0 ? (
        <div className="flex flex-col gap-2.5">
          {[1, 2, 3, 4, 5].map(i => (
            <div
              key={i}
              className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start gap-3 animate-pulse"
            >
              <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="flex gap-1.5">
                  <div className="h-6 w-20 bg-slate-200 dark:bg-slate-800 rounded-full" />
                  <div className="h-6 w-24 bg-slate-200 dark:bg-slate-800 rounded-full" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 p-10 rounded-2xl border border-slate-200 dark:border-slate-800 text-center">
          <UserCheck className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
            {members.length === 0
              ? t('clan_member_roles_empty', 'Участники не найдены')
              : t('clan_member_roles_no_matches', 'По вашему фильтру игроки не найдены')}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filteredMembers.map(member => {
            const memberRoleIds = Array.isArray(member.roles) ? member.roles : [];
            const memberRoles = memberRoleIds
              .map(id => rolesById.get(id))
              .filter(Boolean);

            const assignableRoles = roles.filter(
              r => r.editable !== false && !memberRoleIds.includes(r.id)
            );

            const isPopoverOpen = openAddForMember === member.id;
            const filteredAssignable = popoverSearch.trim()
              ? assignableRoles.filter(r =>
                  r.name.toLowerCase().includes(popoverSearch.trim().toLowerCase())
                )
              : assignableRoles;

            return (
              <div
                key={member.id}
                className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors shadow-sm flex items-start gap-3"
              >
                {/* Left: Avatar */}
                {member.avatarUrl ? (
                  <img
                    src={member.avatarUrl}
                    alt={member.displayName || member.username}
                    className="w-10 h-10 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full shrink-0 bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs font-bold text-slate-600 dark:text-slate-300 select-none">
                    {getInitials(member.displayName || member.username)}
                  </div>
                )}

                {/* Right: Name + Roles */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {member.displayName || member.username}
                    </span>
                    {member.username && (
                      <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        @{member.username}
                      </span>
                    )}
                  </div>

                  {/* Horizontal row of Discord-style role pills */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    {memberRoles.map(role => {
                      const dotColor = getRoleColor(role.color);
                      const isUpdating = updatingKeys.has(`${member.id}:${role.id}`);
                      const canEdit = role.editable !== false;

                      return (
                        <span
                          key={role.id}
                          style={{
                            backgroundColor: `${dotColor}1A`,
                            borderColor: `${dotColor}45`
                          }}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span className="truncate max-w-[180px]">{role.name}</span>
                          {isUpdating ? (
                            <Loader2 className="w-3 h-3 animate-spin text-slate-500 dark:text-slate-400 shrink-0" />
                          ) : canEdit ? (
                            <button
                              type="button"
                              onClick={() => handleUpdateRole(member.id, role.id, 'remove')}
                              className="ml-0.5 p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                              title={t('clan_member_roles_remove', 'Снять роль')}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          ) : null}
                        </span>
                      );
                    })}

                    {/* Add role (+) button + popover */}
                    {assignableRoles.length > 0 && (
                      <div className="relative" ref={isPopoverOpen ? popoverRef : null}>
                        <button
                          type="button"
                          onClick={() => {
                            if (isPopoverOpen) {
                              setOpenAddForMember(null);
                              setPopoverSearch('');
                            } else {
                              setOpenAddForMember(member.id);
                              setPopoverSearch('');
                            }
                          }}
                          className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-700 hover:border-blue-400 dark:hover:border-blue-500 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                          title={t('clan_member_roles_add', 'Выдать роль')}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>

                        {isPopoverOpen && (
                          <div className="absolute left-0 top-full mt-1.5 z-30 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden">
                            {assignableRoles.length > 8 && (
                              <div className="p-2 border-b border-slate-100 dark:border-slate-800">
                                <div className="relative">
                                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  <input
                                    type="text"
                                    autoFocus
                                    value={popoverSearch}
                                    onChange={e => setPopoverSearch(e.target.value)}
                                    placeholder={t('clan_member_roles_filter_role', 'Найти роль...')}
                                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500"
                                  />
                                </div>
                              </div>
                            )}

                            <div className="max-h-56 overflow-y-auto p-1">
                              {filteredAssignable.length === 0 ? (
                                <div className="px-3 py-2 text-xs text-slate-400 text-center">
                                  {t('clan_member_roles_no_roles', 'Нет подходящих ролей')}
                                </div>
                              ) : (
                                filteredAssignable.map(role => {
                                  const dotColor = getRoleColor(role.color);
                                  const isUpdating = updatingKeys.has(`${member.id}:${role.id}`);
                                  return (
                                    <button
                                      key={role.id}
                                      type="button"
                                      disabled={isUpdating}
                                      onClick={() => handleUpdateRole(member.id, role.id, 'add')}
                                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                      <span
                                        className="w-2.5 h-2.5 rounded-full shrink-0"
                                        style={{ backgroundColor: dotColor }}
                                      />
                                      <span className="truncate flex-1">{role.name}</span>
                                      {isUpdating && (
                                        <Loader2 className="w-3 h-3 animate-spin text-slate-400 shrink-0" />
                                      )}
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
