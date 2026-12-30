import React, { useContext, useMemo, useState, lazy, Suspense } from 'react';
import { ClanManagerContext } from '../ClanManagerContext';
import StaticTabFallback from '../clanManager/components/StaticTabFallback';
import {
  Users, RotateCcw, RefreshCw, ArrowUp, Plus, Check, Trash2, Shield, Hash, ArrowUpDown
} from 'lucide-react';

const PermissionsTab = lazy(() => import('./PermissionsTab'));
const RoleHierarchyView = lazy(() => import('./roles/RoleHierarchyView'));

// Memoized Standard Role Row
const StandardRoleRow = React.memo(function StandardRoleRow({
  role,
  currentName,
  boundRoleId,
  isCreatingThis,
  isAnyCreating,
  discordRoles,
  discordLoaded,
  t,
  onNameChange,
  onNameBlur,
  onSelectDiscordRole,
  onCreateRole,
  onDeleteRole
}) {
  return (
    <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-400/40 dark:hover:border-blue-500/40 transition-colors shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
      {/* Role name in bot */}
      <div className="w-full md:w-60 lg:w-72 shrink-0">
        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
          {t('clan_auto_4', 'Название роли (в боте)')}
        </label>
        <input
          type="text"
          className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
          value={currentName}
          onChange={e => onNameChange(role.key, e.target.value, false)}
          onBlur={e => onNameBlur(role.key, role.dbKey, e.target.value, false)}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          placeholder={role.defaultName || role.defaultRu}
        />
      </div>

      {/* Role in Discord (dropdown + create button) */}
      <div className="flex-1 min-w-[220px]">
        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
          {t('clan_auto_5', 'Роль в Discord')}
        </label>
        <div className="flex items-center gap-2">
          {!discordLoaded ? (
            <div className="flex-1 h-9.5 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700" />
          ) : (
            <select
              value={boundRoleId}
              onChange={e => onSelectDiscordRole(role.key, role.dbKey, e.target.value, false)}
              className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl shadow-inner focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-white text-sm transition-colors cursor-pointer truncate"
            >
              <option value="">{t('clan_auto_6', '-- Выберите роль --')}</option>
              {discordRoles.map(dRole => (
                <option key={dRole.id} value={dRole.id}>
                  {dRole.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onCreateRole(role, false, currentName)}
            disabled={isCreatingThis || isAnyCreating}
            className="px-3 py-2 bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-slate-300 dark:border-slate-700 hover:border-blue-400 text-blue-600 dark:text-blue-400 rounded-xl text-xs font-semibold transition-colors shadow-sm shrink-0 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            title={t('clan_roles_create_in_discord') || 'Создать роль на Discord сервере и привязать'}
          >
            {isCreatingThis ? (
              <div className="w-3.5 h-3.5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">{t('clan_auto_7', 'Создать')}</span>
          </button>
        </div>
      </div>

      {/* Status & Unlink/Delete button */}
      <div className="flex items-center justify-between md:justify-end gap-3 pt-2 md:pt-5 border-t md:border-t-0 border-slate-100 dark:border-slate-800 shrink-0">
        <div className="w-28 flex justify-center">
          {boundRoleId ? (
            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200/60 dark:border-emerald-800/60 flex items-center gap-1">
              <Check className="w-3 h-3" />
              {t('clan_auto_8', 'Привязано')}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 rounded-full border border-amber-200/60 dark:border-amber-800/60">
              {t('clan_auto_9', 'Не привязано')}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => onDeleteRole(role.key, role.dbKey)}
          className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-xl transition-colors cursor-pointer"
          title={t('clan_roles_delete_std') || 'Удалить стандартную роль'}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});

// Memoized Custom Role Row
const CustomRoleRow = React.memo(function CustomRoleRow({
  cr,
  isCreatingThis,
  isAnyCreating,
  discordRoles,
  discordLoaded,
  t,
  onNameChange,
  onNameBlur,
  onSelectDiscordRole,
  onCreateRole,
  onDeleteRole
}) {
  return (
    <div className="bg-amber-50/20 dark:bg-amber-950/10 p-3.5 rounded-xl border border-amber-200/50 dark:border-amber-800/40 hover:border-amber-400 dark:hover:border-amber-600 transition-colors shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
      {/* Role name in bot */}
      <div className="w-full md:w-60 lg:w-72 shrink-0">
        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 flex items-center gap-1.5">
          {cr.color && (
            <span className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10" style={{ backgroundColor: cr.color }}></span>
          )}
          <span>{t('clan_auto_12', 'Название роли (в боте)')}</span>
        </label>
        <input
          type="text"
          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 transition-colors"
          value={cr.name || ''}
          onChange={e => onNameChange(cr.key, e.target.value, true, cr.id)}
          onBlur={e => onNameBlur(cr.key, null, e.target.value, true, cr.id)}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          placeholder={t('clan_auto_108', 'Новая роль')}
        />
      </div>

      {/* Role in Discord (dropdown + create button) */}
      <div className="flex-1 min-w-[220px]">
        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
          {t('clan_auto_13', 'Роль в Discord')}
        </label>
        <div className="flex items-center gap-2">
          {!discordLoaded ? (
            <div className="flex-1 h-9.5 rounded-xl bg-slate-200/70 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700" />
          ) : (
            <select
              value={cr.roleId || ''}
              onChange={e => onSelectDiscordRole(cr.key, null, e.target.value, true, cr.id)}
              className="flex-1 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-inner focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900 dark:text-white text-sm transition-colors cursor-pointer truncate"
            >
              <option value="">{t('clan_auto_14', '-- Выберите роль --')}</option>
              {discordRoles.map(dRole => (
                <option key={dRole.id} value={dRole.id}>
                  {dRole.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onCreateRole(cr, true, cr.name)}
            disabled={isCreatingThis || isAnyCreating}
            className="px-3 py-2 bg-white dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/50 border border-slate-300 dark:border-slate-700 hover:border-amber-400 text-amber-600 dark:text-amber-400 rounded-xl text-xs font-semibold transition-colors shadow-sm shrink-0 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            title={t('clan_roles_create_in_discord') || 'Создать роль на Discord сервере и привязать'}
          >
            {isCreatingThis ? (
              <div className="w-3.5 h-3.5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">{t('clan_auto_15', 'Создать')}</span>
          </button>
        </div>
      </div>

      {/* Status & Delete button */}
      <div className="flex items-center justify-between md:justify-end gap-3 pt-2 md:pt-5 border-t md:border-t-0 border-amber-200/50 dark:border-amber-800/40 shrink-0">
        <div className="w-28 flex justify-center">
          {cr.roleId ? (
            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200/60 dark:border-emerald-800/60 flex items-center gap-1">
              <Check className="w-3 h-3" />
              {t('clan_auto_16', 'Привязано')}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 rounded-full border border-amber-200/60 dark:border-amber-800/60">
              {t('clan_auto_17', 'Не привязано')}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => onDeleteRole(cr.id)}
          className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl transition-colors cursor-pointer"
          title={t('clan_roles_delete_template') || 'Удалить шаблон роли'}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});

export default function RolesTab() {
  const {
    t,
    config,
    standardRoles,
    discordInfo,
    creatingRoleKey,
    movingRoles,
    handleRestoreStandardRoles,
    handleSyncDiscordRoles,
    handleMoveRolesUp,
    handleAddCustomRole,
    handleRoleNameChange,
    handleRoleNameBlur,
    handleSelectDiscordRole,
    handleCreateRoleInDiscord,
    handleDeleteStandardRole,
    handleDeleteCustomRole
  } = useContext(ClanManagerContext);

  const roleNames = useMemo(() => {
    try {
      if (config?.roleNamesJson) {
        return typeof config.roleNamesJson === 'string'
          ? JSON.parse(config.roleNamesJson)
          : config.roleNamesJson;
      }
    } catch {}
    return {};
  }, [config?.roleNamesJson]);

  const customRoles = useMemo(() => {
    try {
      if (config?.customRolesJson) {
        return typeof config.customRolesJson === 'string'
          ? JSON.parse(config.customRolesJson)
          : config.customRolesJson;
      }
    } catch {}
    return [];
  }, [config?.customRolesJson]);

  const deletedRoles = useMemo(() => {
    try {
      if (config?.deletedRolesJson) {
        return typeof config.deletedRolesJson === 'string'
          ? JSON.parse(config.deletedRolesJson)
          : config.deletedRolesJson;
      }
    } catch {}
    return [];
  }, [config?.deletedRolesJson]);

  const visibleStandardRoles = useMemo(() => {
    return (standardRoles || []).filter(r => !deletedRoles.includes(r.key));
  }, [standardRoles, deletedRoles]);

  const discordRoles = useMemo(() => {
    return discordInfo?.roles || [];
  }, [discordInfo?.roles]);

  const [activeSubTab, setActiveSubTab] = useState('list');
  const isDiscordLoaded = Boolean(discordInfo);
  const isAnyCreating = creatingRoleKey !== null;

  return (
    <div className="w-full space-y-6">
      {/* Top Segmented Switcher */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="inline-flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700/80">
          <button
            type="button"
            onClick={() => setActiveSubTab('list')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'list'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{t('clan_roles_subtab_list', 'Список ролей')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('hierarchy')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'hierarchy'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{t('clan_roles_subtab_hierarchy', 'Иерархия (высота)')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('role_perms')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'role_perms'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>{t('clan_perms_mode_roles', 'Права ролей')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('channel_perms')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'channel_perms'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Hash className="w-3.5 h-3.5" />
            <span>{t('clan_perms_mode_channels', 'Права на каналы')}</span>
          </button>
        </div>
      </div>

      {activeSubTab === 'hierarchy' ? (
        <Suspense fallback={<StaticTabFallback />}>
          <RoleHierarchyView />
        </Suspense>
      ) : activeSubTab === 'role_perms' ? (
        <Suspense fallback={<StaticTabFallback />}>
          <PermissionsTab initialMode="roles" hideModeSwitcher={true} />
        </Suspense>
      ) : activeSubTab === 'channel_perms' ? (
        <Suspense fallback={<StaticTabFallback />}>
          <PermissionsTab initialMode="channels" hideModeSwitcher={true} />
        </Suspense>
      ) : (
        <>
          {/* Roles Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-500" />
            {t('clan_roles_config') || 'Настройки ролей'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {t('clan_roles_desc') || 'Привязывайте роли из Discord к боту или создавайте их в один клик. Изменения синхронизируются мгновенно.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Restore Standard Roles Button if any deleted */}
          {deletedRoles.length > 0 && (
            <button
              type="button"
              onClick={handleRestoreStandardRoles}
              className="flex items-center gap-1.5 px-3 py-2 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/80 rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
              title={t('clan_roles_restore_std') || 'Восстановить удаленные стандартные роли'}
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
              <span>{t('clan_roles_restore_std') || `Восстановить роли (${deletedRoles.length})`}</span>
            </button>
          )}

          {/* Sync Discord Roles into Custom Roles */}
          <button
            type="button"
            onClick={handleSyncDiscordRoles}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-sm hover:shadow transition-[background-color,box-shadow] cursor-pointer"
            title={t('clan_auto_96', 'Подтянуть все роли из Discord и привязать их как кастомные, сохраняя текущие настройки')}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t('clan_auto_2', 'Синхронизировать с Discord')}</span>
          </button>

          {/* Move Roles Up in Discord Hierarchy */}
          <button
            type="button"
            onClick={handleMoveRolesUp}
            disabled={movingRoles}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            title={t('clan_auto_97', 'Переместить созданные и клановые роли вверх в иерархии Discord (под роль бота)')}
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>{movingRoles ? t('clan_auto_v2_1024', 'Перемещение...') : t('clan_auto_v2_1025', 'Переместить роли вверх')}</span>
          </button>

          {/* Add Custom Role */}
          <button
            type="button"
            onClick={handleAddCustomRole}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-sm hover:shadow transition-[background-color,box-shadow] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('clan_roles_add_custom') || 'Добавить роль'}</span>
          </button>
        </div>
      </div>

      {/* Standard Roles Section */}
      <div>
        <div className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-3">
          {t('clan_standard_roles_count', 'Стандартные роли')} ({visibleStandardRoles.length})
        </div>
        {visibleStandardRoles.length === 0 ? (
          <div className="p-6 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl text-center bg-slate-50/50 dark:bg-slate-950/20">
            <p className="text-xs text-slate-400 dark:text-slate-500 mb-2">
              {t('clan_auto_3', 'Все стандартные роли были скрыты или удалены')}
            </p>
            <button
              type="button"
              onClick={handleRestoreStandardRoles}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('clan_roles_restore_std') || 'Восстановить роли'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleStandardRoles.map(r => {
              const rawName = roleNames[r.key];
              const currentName = (rawName !== undefined && !rawName.toLowerCase().includes('clan manager')) ? rawName : (r.defaultName || r.defaultRu);
              const boundRoleId = config[r.dbKey] || '';
              const isCreatingThis = creatingRoleKey === r.key;

              return (
                <StandardRoleRow
                  key={r.key}
                  role={r}
                  currentName={currentName}
                  boundRoleId={boundRoleId}
                  isCreatingThis={isCreatingThis}
                  isAnyCreating={isAnyCreating}
                  discordRoles={discordRoles}
                  discordLoaded={isDiscordLoaded}
                  t={t}
                  onNameChange={handleRoleNameChange}
                  onNameBlur={handleRoleNameBlur}
                  onSelectDiscordRole={handleSelectDiscordRole}
                  onCreateRole={handleCreateRoleInDiscord}
                  onDeleteRole={handleDeleteStandardRole}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Custom Roles Section */}
      <div className="pt-2">
        <div className="flex items-center justify-between mb-3">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-500">
            {t('clan_custom_roles_count', 'Кастомные роли')} ({customRoles.length})
          </div>
          <button
            type="button"
            onClick={handleAddCustomRole}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('clan_roles_add_custom') || 'Добавить роль'}</span>
          </button>
        </div>

        {customRoles.length === 0 ? (
          <div 
            onClick={handleAddCustomRole}
            className="p-6 border-2 border-dashed border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 rounded-2xl text-center cursor-pointer transition-colors bg-slate-50/50 dark:bg-slate-950/20 group"
          >
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 mb-2 group-hover:scale-110 transition-transform">
              <Plus className="w-5 h-5" />
            </div>
            <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              {t('clan_auto_10', 'Нет дополнительных ролей')}
            </h4>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
              {t('clan_auto_11', 'Нажмите сюда, чтобы добавить кастомную роль (например: Медик, Снайпер, Гость)')}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {customRoles.map(cr => {
              const isCreatingThis = creatingRoleKey === cr.id;
              return (
                <CustomRoleRow
                  key={cr.id}
                  cr={cr}
                  isCreatingThis={isCreatingThis}
                  isAnyCreating={isAnyCreating}
                  discordRoles={discordRoles}
                  discordLoaded={isDiscordLoaded}
                  t={t}
                  onNameChange={handleRoleNameChange}
                  onNameBlur={handleRoleNameBlur}
                  onSelectDiscordRole={handleSelectDiscordRole}
                  onCreateRole={handleCreateRoleInDiscord}
                  onDeleteRole={handleDeleteCustomRole}
                />
              );
            })}
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
}
